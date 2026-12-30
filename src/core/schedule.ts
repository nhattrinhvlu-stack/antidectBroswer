// Lịch: tự mở hồ sơ theo khung giờ, chạy kịch bản, đóng rồi mở hồ sơ kế tiếp. Việc lấy từ lịch trong app hoặc từ Google Sheet.
import { appendFileSync, mkdirSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Auto, Child, RunItem } from './auto.ts';
import { isNord } from './proxy.ts';
import type { Service } from './service.ts';
import { appsScript, SHEET_URL, syncSheet, type SheetRow, type SheetUpdate } from './sheet.ts';
import type { Profile } from './types.ts';

export interface ScheduleEdit { name: string; script: string; profiles: string[]; input: Record<string, string>; from: string; to: string; days: number[]; everyMin: number; timeoutMin: number; enabled: boolean }
export interface Schedule extends ScheduleEdit { id: string; updatedAt: number }
/** review: kịch bản đã chạy dở rồi hỏng, không tự chạy lại vì có thể làm trùng việc. missed: hết khung giờ mà chưa tới lượt. */
export type JobState = 'waiting' | 'running' | 'done' | 'error' | 'review' | 'missed';
export interface Job { id: number; key: string; scheduleId: string; sheetId: string; profileId: string; script: string; input: string; state: JobState; dueAt: number; until: number | null; tries: number; startedAt: number | null; endedAt: number | null; note: string; sent: string; fromT: string; toT: string }
export interface Limits { maxOpen: number; maxNord: number; shareIp: boolean }

const HM = /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/, MIN = 6e4, TRIES = 3;
const mins = (s: string) => { const m = s.match(HM); if (!m) throw new Error(`Giờ không hợp lệ: ${s || '(trống)'}. Viết dạng 08:00`); return +m[1]! * 60 + +m[2]!; };
const pad = (n: number) => String(n).padStart(2, '0'), day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = (t: number | null) => { if (!t) return ''; const d = new Date(t); return `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Khung giờ đang mở tại thời điểm now, hoặc null. Khung qua đêm (22:00 đến 02:00) tính theo ngày bắt đầu; hai giờ bằng nhau là cả ngày. */
export function windowAt(from: string, to: string, days: number[], now: number): { start: number; end: number; date: string } | null {
  const a = mins(from), b = mins(to);
  for (const back of [0, 1]) {
    const d = new Date(now), at = (m: number, plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back + plus, 0, m).getTime();
    const start = at(a), end = at(b, b <= a ? 1 : 0), s = new Date(start);
    if (now >= start && now < end && days.includes(s.getDay())) return { start, end, date: day(s) };
  }
  return null;
}

export class Scheduler {
  svc: Service; auto: Auto; now: () => number; onChange: () => void; sheetError = ''; sheetAt: number | null = null;
  #children = new Set<Child>(); #running = new Map<number, { job: Job; profile: Profile }>(); #stopping = false; #ticking = false; #syncing: Promise<void> | null = null; #planned = new Map<string, string>(); #timers: NodeJS.Timeout[] = []; #outDir: string; #sync: typeof syncSheet;
  constructor(svc: Service, auto: Auto, o: { now?: () => number; onChange?: () => void; sync?: typeof syncSheet } = {}) {
    this.svc = svc; this.auto = auto; this.now = o.now ?? Date.now; this.onChange = o.onChange ?? (() => {}); this.#sync = o.sync ?? syncSheet; this.#outDir = join(auto.dataDir, 'automation', 'lich');
    this.#db.exec(`CREATE TABLE IF NOT EXISTS schedules(id TEXT PRIMARY KEY, data TEXT NOT NULL, updatedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, scheduleId TEXT NOT NULL DEFAULT '', sheetId TEXT NOT NULL DEFAULT '', profileId TEXT NOT NULL, script TEXT NOT NULL, input TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'waiting', dueAt INTEGER NOT NULL, until INTEGER, tries INTEGER NOT NULL DEFAULT 0, startedAt INTEGER, endedAt INTEGER, note TEXT NOT NULL DEFAULT '', sent TEXT NOT NULL DEFAULT '', fromT TEXT NOT NULL DEFAULT '', toT TEXT NOT NULL DEFAULT '');
      CREATE INDEX IF NOT EXISTS jobs_state ON jobs(state, dueAt); CREATE INDEX IF NOT EXISTS jobs_sheet ON jobs(sheetId);`);
    // App bị tắt ngang: không biết việc đã làm tới đâu nên không tự chạy lại.
    this.#db.prepare("UPDATE jobs SET state='review', endedAt=?, note='App bị tắt khi đang chạy, hãy xem việc đã làm tới đâu' WHERE state='running'").run(this.now());
    this.#db.prepare("DELETE FROM jobs WHERE endedAt < ? AND sent IN ('', state)").run(this.now() - 30 * 864e5);
  }
  get #db() { return this.svc.store.db; }

  /** Bắt đầu chạy nền: 3 giây xét một lượt mở, 60 giây đồng bộ bảng một lần. */
  start() { this.#timers = [setInterval(() => this.tick(), 3000), setInterval(() => { void this.sync().catch(() => {}); }, 60_000)]; void this.sync().catch(() => {}); }
  /** Dừng hẳn, dùng khi thoát app. */
  async close() { for (const t of this.#timers) clearInterval(t); this.#stopping = true; for (const c of this.#children) c.kill(); while (this.#running.size) await new Promise((r) => setTimeout(r, 50)); await this.#syncing?.catch(() => {}); }
  busy() { return this.#running.size > 0; }
  /** Có việc nào có thể tới giờ chạy không: app dùng để giữ máy khỏi ngủ. */
  active() { return !this.paused() && (this.busy() || !!this.sheet().url || this.list().some((s) => s.enabled)); }

  limits(): Limits { const n = (k: string, d: number) => Number(this.svc.store.setting(k)) || d; return { maxOpen: n('schedMax', 8), maxNord: n('schedNord', 8), shareIp: !!this.svc.store.setting('schedShareIp') }; }
  setLimits(l: Limits) {
    if (!Number.isInteger(l.maxOpen) || l.maxOpen < 1 || l.maxOpen > 50) throw new Error('Số hồ sơ mở cùng lúc phải từ 1 đến 50');
    if (!Number.isInteger(l.maxNord) || l.maxNord < 1 || l.maxNord > 10) throw new Error('Số hồ sơ NordVPN mở cùng lúc phải từ 1 đến 10');
    this.svc.store.setSetting('schedMax', String(l.maxOpen)); this.svc.store.setSetting('schedNord', String(l.maxNord)); this.svc.store.setSetting('schedShareIp', l.shareIp ? '1' : ''); this.onChange();
  }
  paused() { return !!this.svc.store.setting('schedPaused'); }
  /** Tạm dừng: không mở thêm hồ sơ mới; việc đang chạy vẫn chạy nốt. */
  setPaused(on: boolean) { this.svc.store.setSetting('schedPaused', on ? '1' : ''); this.onChange(); }

  list(): Schedule[] { return (this.#db.prepare('SELECT * FROM schedules ORDER BY rowid').all() as any[]).map((r) => ({ ...JSON.parse(r.data), id: r.id, updatedAt: r.updatedAt })); }
  save(e: ScheduleEdit, id?: string): Schedule {
    const cur = id ? this.list().find((s) => s.id === id) : null; if (id && !cur) throw new Error('Không tìm thấy lịch');
    if (!e.name?.trim()) throw new Error('Hãy đặt tên cho lịch');
    this.auto.path(e.script); mins(e.from); mins(e.to);
    if (!Array.isArray(e.profiles) || !e.profiles.length) throw new Error('Hãy chọn ít nhất một hồ sơ'); for (const p of e.profiles) this.svc.store.profile(p);
    if (!Array.isArray(e.days) || !e.days.length || e.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error('Hãy chọn ít nhất một ngày trong tuần');
    if (!Number.isInteger(e.everyMin) || e.everyMin < 0 || (e.everyMin > 0 && e.everyMin < 5)) throw new Error('Khoảng lặp phải là 0 (một lần mỗi khung giờ) hoặc từ 5 phút');
    if (!Number.isInteger(e.timeoutMin) || e.timeoutMin < 1 || e.timeoutMin > 720) throw new Error('Thời gian tối đa phải từ 1 đến 720 phút');
    const input = e.input ?? {}; if (typeof input !== 'object' || Array.isArray(input) || Object.values(input).some((v) => typeof v !== 'string')) throw new Error('input phải gồm các chuỗi');
    const data: ScheduleEdit = { name: e.name.trim().slice(0, 80), script: e.script, profiles: [...new Set(e.profiles)], input, from: e.from, to: e.to, days: [...new Set(e.days)].sort(), everyMin: e.everyMin, timeoutMin: e.timeoutMin, enabled: e.enabled !== false }, sid = id ?? randomUUID(), at = this.now();
    this.svc.store.tx(() => {
      this.#db.prepare('INSERT INTO schedules VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updatedAt=excluded.updatedAt').run(sid, JSON.stringify(data), at);
      this.#db.prepare("DELETE FROM jobs WHERE scheduleId=? AND state='waiting'").run(sid); // việc đang chờ được xếp lại theo lịch mới
    });
    this.#planned.delete(sid); this.onChange(); return { ...data, id: sid, updatedAt: at };
  }
  remove(id: string) { if (!this.#db.prepare('DELETE FROM schedules WHERE id=?').run(id).changes) throw new Error('Không tìm thấy lịch'); this.#db.prepare("DELETE FROM jobs WHERE scheduleId=? AND state='waiting'").run(id); this.#planned.delete(id); this.onChange(); }
  /** Chạy ngay một lượt, không cần đúng khung giờ. */
  runNow(id: string): number {
    const s = this.list().find((x) => x.id === id); if (!s) throw new Error('Không tìm thấy lịch'); let n = 0;
    this.svc.store.tx(() => { for (const p of s.profiles) if (!this.#db.prepare("SELECT 1 FROM jobs WHERE scheduleId=? AND profileId=? AND state IN ('waiting','running')").get(id, p)) { this.#add(`${id}|ngay|${this.now()}|${p}`, s, p, null); n++; } });
    this.onChange(); return n;
  }
  #add(key: string, s: Schedule, profileId: string, until: number | null) { this.#db.prepare('INSERT OR IGNORE INTO jobs(key,scheduleId,profileId,script,input,dueAt,until) VALUES(?,?,?,?,?,?,?)').run(key, s.id, profileId, s.script, JSON.stringify(s.input), this.now(), until); }
  jobs(limit = 200): Job[] { return this.#db.prepare("SELECT * FROM jobs ORDER BY CASE state WHEN 'running' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END, COALESCE(endedAt, 0) DESC, dueAt, id LIMIT ?").all(limit) as unknown as Job[]; }
  counts(): Record<JobState, number> { const midnight = new Date(this.now()).setHours(0, 0, 0, 0), c = { waiting: 0, running: 0, done: 0, error: 0, review: 0, missed: 0 }; for (const r of this.#db.prepare('SELECT state, count(*) n FROM jobs WHERE endedAt IS NULL OR endedAt >= ? GROUP BY state').all(midnight) as any[]) c[r.state as JobState] = r.n; return c; }
  /** Bỏ các việc đang chờ (không đụng việc đang chạy). */
  clearWaiting() { this.#db.prepare("UPDATE jobs SET state='missed', endedAt=?, note='Bạn đã bỏ khỏi hàng đợi' WHERE state='waiting'").run(this.now()); this.onChange(); }

  /** Xếp việc của các khung giờ đang mở vào hàng đợi. Mỗi lượt chỉ xếp một lần, kể cả khi app khởi động lại. */
  #plan() {
    const now = this.now();
    if (this.#db.prepare("UPDATE jobs SET state='missed', endedAt=?, note=CASE note WHEN '' THEN 'Hết khung giờ mà chưa tới lượt' ELSE 'Hết khung giờ. ' || note END WHERE state='waiting' AND until IS NOT NULL AND until<=?").run(now, now).changes) this.onChange();
    for (const s of this.list()) {
      if (!s.enabled) continue; const w = windowAt(s.from, s.to, s.days, now); if (!w) continue;
      const slot = s.everyMin ? Math.floor((now - w.start) / (s.everyMin * MIN)) : 0, mark = `${w.date}|${slot}`; if (this.#planned.get(s.id) === mark) continue;
      this.svc.store.tx(() => {
        if (s.everyMin) this.#db.prepare("UPDATE jobs SET state='missed', endedAt=?, note='Lượt sau đã tới mà lượt này chưa chạy được' WHERE state='waiting' AND scheduleId=? AND key LIKE ? AND key NOT LIKE ?").run(now, s.id, `${s.id}|${w.date}|%`, `${s.id}|${mark}|%`);
        for (const p of s.profiles) this.#add(`${s.id}|${mark}|${p}`, s, p, w.end);
      });
      this.#planned.set(s.id, mark); this.onChange();
    }
  }
  /** Lý do chưa mở được hồ sơ này lúc này; rỗng là mở được. */
  #blocked(p: Profile, open: Profile[], l: Limits, px: Map<string, { host: string; kind: string; port: number; lastIp: string }>): string {
    if (this.svc.states()[p.id]) return 'Hồ sơ đang mở';
    const x = p.proxyId ? px.get(p.proxyId) : null, nord = (q: Profile) => { const y = q.proxyId ? px.get(q.proxyId) : null; return !!y && isNord(y.host); };
    if (nord(p) && open.filter(nord).length >= l.maxNord) return `Chờ chỗ NordVPN (tối đa ${l.maxNord})`;
    if (!l.shareIp) for (const q of open) { const y = q.proxyId ? px.get(q.proxyId) : null; if (q.proxyId === p.proxyId || (x && y && ((x.host === y.host && x.port === y.port) || (x.lastIp && x.lastIp === y.lastIp)))) return `Chờ "${q.name}" đóng vì chung IP`; }
    return '';
  }
  /** Một nhịp: xếp việc mới rồi mở nhiều nhất một hồ sơ, để các hồ sơ không bật lên cùng một giây. */
  tick() {
    if (this.#ticking || this.#stopping) return; this.#ticking = true;
    try {
      if (this.paused()) return; this.#plan();
      const l = this.limits(), openIds = new Set([...Object.keys(this.svc.states()), ...[...this.#running.values()].map((r) => r.profile.id)]); if (openIds.size >= l.maxOpen) return;
      const all = new Map([...this.svc.store.profiles(), ...this.svc.store.profiles(true)].map((p) => [p.id, p])), open = [...openIds].flatMap((i) => all.get(i) ?? []), px = new Map(this.svc.store.proxies().map((x) => [x.id, x])), now = this.now(), notes: [number, string][] = []; let pick: (() => void) | null = null;
      for (const j of this.#db.prepare("SELECT * FROM jobs WHERE state='waiting' AND dueAt<=? ORDER BY dueAt, id").iterate(now) as Iterable<any> as Iterable<Job>) {
        const p = all.get(j.profileId);
        if (!p || p.deletedAt) { pick = () => this.#end(j.id, 'error', p ? 'Hồ sơ đang ở trong thùng rác' : 'Hồ sơ đã bị xóa'); break; }
        if (openIds.has(p.id)) continue;
        if (j.fromT && !windowAt(j.fromT, j.toT, [0, 1, 2, 3, 4, 5, 6], now)) continue;
        const why = this.#blocked(p, open, l, px); if (why) { if (j.note !== why && notes.length < 100) notes.push([j.id, why]); continue; }
        pick = () => { void this.#run(j, p); }; break;
      }
      for (const [id, why] of notes) this.#note(id, why);
      pick?.();
    } finally { this.#ticking = false; }
  }
  #note(id: number, note: string) { this.#db.prepare('UPDATE jobs SET note=? WHERE id=?').run(note, id); this.onChange(); }
  #end(id: number, state: JobState, note: string) { this.#db.prepare('UPDATE jobs SET state=?, endedAt=?, note=? WHERE id=?').run(state, this.now(), note.slice(0, 2000), id); this.onChange(); }
  async #run(j: Job, p: Profile) {
    this.#running.set(j.id, { job: j, profile: p }); this.#db.prepare("UPDATE jobs SET state='running', startedAt=?, tries=tries+1, note='' WHERE id=?").run(this.now(), j.id); this.onChange();
    const it: RunItem = { id: p.id, name: p.name, state: 'waiting', logs: [], result: '', error: '' }; let began = false;
    try {
      const script = this.auto.path(j.script), outDir = join(this.#outDir, day(new Date(this.now())), String(j.id)); mkdirSync(outDir, { recursive: true });
      const timeoutMin = this.list().find((s) => s.id === j.scheduleId)?.timeoutMin ?? 30;
      const note = (line: string) => { try { appendFileSync(join(outDir, 'nhat-ky.txt'), `${new Date().toLocaleTimeString('vi-VN')} [${p.name}] ${line}\n`); } catch { /* ổ đầy: vẫn chạy tiếp */ } if (this.#running.has(j.id) && !line.startsWith('Lỗi: ')) this.#note(j.id, line.slice(0, 300)); };
      began = await this.auto.exec({ script, profile: p, input: JSON.parse(j.input), outDir, index: 0, total: 1, it, note, children: this.#children, stopped: () => this.#stopping, timeoutMin });
    } catch (e) { it.state = 'error'; it.error = (e as Error).message; }
    if (it.state === 'done') this.#end(j.id, 'done', it.result);
    else if (began) this.#end(j.id, 'review', it.error);
    // Chưa chạy được dòng nào của kịch bản (proxy lỗi, hồ sơ không mở được): thử lại vẫn an toàn.
    else if (this.#stopping) this.#db.prepare("UPDATE jobs SET state='waiting', startedAt=NULL, tries=tries-1, note='' WHERE id=?").run(j.id);
    else if (j.tries + 1 < TRIES) this.#db.prepare("UPDATE jobs SET state='waiting', startedAt=NULL, dueAt=?, note=? WHERE id=?").run(this.now() + 2 * MIN, `Thử lại sau 2 phút (lần ${j.tries + 1}/${TRIES}): ${it.error}`.slice(0, 500), j.id);
    else this.#end(j.id, 'error', it.error);
    this.#running.delete(j.id); this.onChange();
  }

  sheet(): { url: string; key: string } { const v = this.svc.store.setting('sheet'); return v ? JSON.parse(this.svc.store.secrets.open(v)) : { url: '', key: '' }; }
  #sheetSave(v: { url: string; key: string }) { this.svc.store.setSetting('sheet', this.svc.store.secrets.seal(JSON.stringify(v))); }
  /** Đoạn Apps Script có sẵn khóa riêng của app này để dán vào bảng tính. */
  sheetScript(): string { const s = this.sheet(); if (!s.key) { s.key = randomBytes(18).toString('base64url'); this.#sheetSave(s); } return appsScript(s.key); }
  async setSheet(url: string) {
    url = url.trim(); const s = this.sheet();
    if (!url) { this.#sheetSave({ ...s, url: '' }); this.sheetError = ''; this.sheetAt = null; this.onChange(); return; }
    if (this.#sync === syncSheet && !SHEET_URL.test(url)) throw new Error('Địa chỉ phải có dạng https://script.google.com/macros/s/.../exec, lấy ở bước Triển khai trong Apps Script');
    if (!s.key) throw new Error('Hãy bấm Chép Apps Script và dán vào bảng tính trước');
    this.#sheetSave({ ...s, url }); try { await this.sync(); } catch (e) { this.#sheetSave({ ...s, url: '' }); this.sheetError = ''; this.onChange(); throw e; }
  }
  sync(): Promise<void> { return (this.#syncing ??= this.#doSync().finally(() => { this.#syncing = null; })); }
  async #doSync() {
    const { url, key } = this.sheet(); if (!url || this.#stopping) return;
    const LABEL: Record<JobState, SheetUpdate['status']> = { waiting: 'Đã nhận', running: 'Đang chạy', done: 'Đã xong', error: 'Lỗi', missed: 'Lỗi', review: 'Cần xem lại' };
    try {
      const out = this.#db.prepare("SELECT * FROM jobs WHERE sheetId<>'' AND sent<>state ORDER BY id LIMIT 200").all() as unknown as Job[];
      const rows = await this.#sync(url, key, out.map((j) => ({ id: j.sheetId, status: LABEL[j.state], startedAt: clock(j.startedAt), endedAt: clock(j.endedAt), note: j.state === 'waiting' ? '' : j.note.slice(0, 1000) })));
      const mark = this.#db.prepare('UPDATE jobs SET sent=? WHERE id=?'); for (const j of out) mark.run(j.state, j.id);
      const sentNow = new Set(out.map((j) => j.sheetId)), bad: SheetUpdate[] = []; let took = 0;
      this.svc.store.tx(() => { for (const r of rows) { if (sentNow.has(r.id)) continue; const e = this.#take(r); if (e) bad.push({ id: r.id, status: 'Lỗi', note: e }); else took++; } });
      if (bad.length) await this.#sync(url, key, bad);
      this.sheetError = ''; this.sheetAt = this.now(); if (took) this.#soon();
    } catch (e) { this.sheetError = (e as Error).message; throw e; } finally { this.onChange(); }
  }
  /** Ghi "Đã nhận" sớm thay vì chờ 60 giây. */
  #soon() { setTimeout(() => { void this.sync().catch(() => {}); }, 500).unref(); }
  /** Nhận một dòng của bảng. Trả về lỗi nếu dòng viết sai. */
  #take(r: SheetRow): string {
    const last = this.#db.prepare('SELECT * FROM jobs WHERE sheetId=? ORDER BY id DESC LIMIT 1').get(r.id) as unknown as Job | undefined;
    if (last && (last.state === 'waiting' || last.state === 'running')) { this.#db.prepare("UPDATE jobs SET sent='' WHERE id=?").run(last.id); return ''; }
    // Đã xong mà ô trạng thái lại trống: người dùng xóa trạng thái để chạy lại.
    const same = this.svc.store.profiles().filter((p) => p.name.trim().toLowerCase() === r.profile.toLowerCase() || p.id === r.profile);
    if (!same.length) return `Không có hồ sơ tên "${r.profile}"`; if (same.length > 1) return `Có ${same.length} hồ sơ cùng tên "${r.profile}". Hãy đổi tên cho khác nhau`;
    if (!r.script) return 'Chưa ghi kịch bản'; const low = r.script.toLowerCase(), sc = this.auto.list().filter((s) => [s.file, s.file.replace(/\.mjs$/i, ''), s.name].some((n) => n.toLowerCase() === low));
    if (sc.length !== 1) return sc.length ? `Có ${sc.length} kịch bản cùng tên "${r.script}". Hãy ghi tên file` : `Không có kịch bản "${r.script}"`;
    if (!!r.from !== !!r.to) return 'Phải ghi cả Từ giờ và Đến giờ, hoặc bỏ trống cả hai'; if (r.from) try { mins(r.from); mins(r.to); } catch (e) { return (e as Error).message; }
    const input = { ...Object.fromEntries(sc[0]!.inputs.map((i) => [i.key, i.value])), viec: r.task };
    this.#db.prepare('INSERT INTO jobs(key,sheetId,profileId,script,input,dueAt,fromT,toT) VALUES(?,?,?,?,?,?,?,?)').run(`sheet|${r.id}|${last ? last.id : 0}`, r.id, same[0]!.id, sc[0]!.file, JSON.stringify(input), this.now(), r.from, r.to); return '';
  }
}
