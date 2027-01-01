// Lịch: tự mở hồ sơ theo khung giờ, chạy kịch bản, đóng rồi mở hồ sơ kế tiếp. Việc lấy từ lịch trong app hoặc từ Google Sheet.
import { appendFileSync, mkdirSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { join } from 'node:path';
import type { Auto, Child, RunItem } from './auto.ts';
import { isNord } from './proxy.ts';
import { Google, hash, parseClient, type GoogleLink } from './google.ts';
import { MUSE_CHROME_FILE, MUSE_FILE } from './muse-script.ts';
import { findProfiles, refText } from './ref.ts';
import type { Service } from './service.ts';
import { appsScript, SHEET_URL, syncSheet, type SheetLog, type SheetRow, type SheetStatus, type SheetUpdate } from './sheet.ts';
import type { Profile } from './types.ts';
import { parseWhen } from './when.ts';

export interface ScheduleEdit { name: string; script: string; profiles: string[]; input: Record<string, string>; from: string; to: string; days: number[]; everyMin: number; timeoutMin: number; enabled: boolean }
export interface Schedule extends ScheduleEdit { id: string; updatedAt: number }
/** review: kịch bản đã chạy dở rồi hỏng, không tự chạy lại vì có thể làm trùng việc. missed: hết khung giờ mà chưa tới lượt. */
export type JobState = 'waiting' | 'running' | 'done' | 'error' | 'review' | 'missed';
export interface Job { id: number; key: string; scheduleId: string; sheetId: string; profileId: string; script: string; input: string; state: JobState; dueAt: number; until: number | null; tries: number; startedAt: number | null; endedAt: number | null; note: string; sent: string; fromT: string; toT: string; h: string; chat: string }
/** Một dòng của bảng có cột Ngày: app giữ lại và tới ngày thì xếp việc. nextAt là lúc mở khung giờ kế tiếp; null là không còn lần nào. */
interface Dated { id: string; h: string; profileId: string; script: string; input: string; date: string; fromT: string; toT: string; repeat: number; nextAt: number | null; rev: number; sent: number }
/** Mỗi máy đồng bộ 60 giây một lần: hai lượt rưỡi là đủ cho máy có hồ sơ nhận dòng. */
const FOREIGN_MS = 150_000;
/** Dòng ghi tay trên bảng phải đứng yên qua một lượt đồng bộ mới được nhận: người dùng có thể còn đang ghi dở. */
const SETTLE_MS = 45_000;
/** Việc giao từ khung Giao việc trong app. date viết như cột Ngày; trống là làm ngay. */
export interface TaskEdit { profiles: string[]; script: string; task: string; date: string; from: string; to: string; /** Link cuộc trò chuyện cũ để nhắn tiếp. */ chat?: string }
export interface Draft { id: string; profileId: string; script: string; task: string; date: string; fromT: string; toT: string; chat: string }
export interface Limits { maxOpen: number; maxNord: number; shareIp: boolean }

const HM = /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/, MIN = 6e4, TRIES = 3;
const mins = (s: string) => { const m = s.match(HM); if (!m) throw new Error(`Giờ không hợp lệ: ${s || '(trống)'}. Viết dạng 08:00`); return +m[1]! * 60 + +m[2]!; };
const pad = (n: number) => String(n).padStart(2, '0'), day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = (t: number | null) => { if (!t) return ''; const d = new Date(t); return `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Link cuộc trò chuyện kịch bản báo về, luôn nằm cuối câu trả lời hoặc trong câu báo lỗi. */
/** Việc do trang giao việc gửi tới: noi| là nối Muse, viec| là việc làm trên Chrome, chat| là tin nhắn ở trang Chat. */
const HUB = /^(noi|viec|chat)\|/;
/** Trả lời xong một tin chat thì giữ hồ sơ mở chờ tin tiếp; Muse cần bạn làm gì đó thì chờ lâu hơn. */
const HOLD = 5 * 6e4, HOLD_NEED = 15 * 6e4;
const chatOf = (s: string) => [...s.matchAll(/https:\/\/muse\.ai\/thread\/(?!new\b)[\w-]{6,}/g)].at(-1)?.[0] ?? '';
/** Kịch bản trả về một chuỗi thì ghi đúng chuỗi đó, không kèm dấu ngoặc của JSON. */
const plain = (s: string) => { try { const v = JSON.parse(s); return typeof v === 'string' ? v : s; } catch { return s; } };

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

/** Khung giờ đầu tiên kết thúc sau thời điểm t, tính cả khung đang mở. */
export function nextWindow(date: string, from: string, to: string, t: number): { start: number; end: number } | null {
  const w = parseWhen(date), a = mins(from), b = mins(to), n = new Date(t), d = new Date(Math.max(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime(), w.first ?? 0));
  for (let i = 0; i < 800 && (w.last === null || d.getTime() <= w.last); i++, d.setDate(d.getDate() + 1)) {
    if (!w.match(d)) continue; const at = (m: number, plus = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus, 0, m).getTime(), end = at(b, b <= a ? 1 : 0); if (end > t) return { start: at(a), end };
  }
  return null;
}

export class Scheduler {
  svc: Service; auto: Auto; now: () => number; onChange: () => void; sheetError = ''; sheetAt: number | null = null; /** Bảng còn dùng Apps Script bản cũ, chưa có cột Ngày. */ sheetOld = false; /** Số dòng của bảng còn thiếu Kịch bản hoặc Việc. */ sheetPart = 0;
  #children = new Set<Child>(); #running = new Map<number, { job: Job; profile: Profile }>(); #kept = new Map<string, { until: number; clean: boolean }>(); #drafts = new Map<number, string>(); #stopping = false; #ticking = false; #syncing: Promise<void> | null = null; #planned = new Map<string, string>(); #timers: NodeJS.Timeout[] = []; #outDir: string; #sync: typeof syncSheet; google: Google; machine: string;
  constructor(svc: Service, auto: Auto, o: { now?: () => number; onChange?: () => void; sync?: typeof syncSheet; google?: Google; machine?: string } = {}) {
    this.google = o.google ?? new Google(); this.machine = o.machine ?? hostname(); const c = svc.store.setting('googleClient'); if (c) this.google.client = JSON.parse(svc.store.secrets.open(c));
    this.svc = svc; this.auto = auto; this.now = o.now ?? Date.now; this.onChange = o.onChange ?? (() => {}); this.#sync = o.sync ?? syncSheet; this.#outDir = join(auto.dataDir, 'automation', 'lich');
    this.#db.exec(`CREATE TABLE IF NOT EXISTS schedules(id TEXT PRIMARY KEY, data TEXT NOT NULL, updatedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, scheduleId TEXT NOT NULL DEFAULT '', sheetId TEXT NOT NULL DEFAULT '', profileId TEXT NOT NULL, script TEXT NOT NULL, input TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'waiting', dueAt INTEGER NOT NULL, until INTEGER, tries INTEGER NOT NULL DEFAULT 0, startedAt INTEGER, endedAt INTEGER, note TEXT NOT NULL DEFAULT '', sent TEXT NOT NULL DEFAULT '', fromT TEXT NOT NULL DEFAULT '', toT TEXT NOT NULL DEFAULT '');
      CREATE INDEX IF NOT EXISTS jobs_state ON jobs(state, dueAt); CREATE INDEX IF NOT EXISTS jobs_sheet ON jobs(sheetId);`);
    const column = (t: string, n: string) => { if (!(this.#db.prepare(`PRAGMA table_info(${t})`).all() as any[]).some((c) => c.name === n)) this.#db.exec(`ALTER TABLE ${t} ADD COLUMN ${n} TEXT NOT NULL DEFAULT ''`); };
    column('jobs', 'h'); column('jobs', 'chat');
    this.#db.exec('CREATE TABLE IF NOT EXISTS sheetrows(id TEXT PRIMARY KEY, h TEXT NOT NULL, profileId TEXT NOT NULL, script TEXT NOT NULL, input TEXT NOT NULL, date TEXT NOT NULL, fromT TEXT NOT NULL, toT TEXT NOT NULL, repeat INTEGER NOT NULL, nextAt INTEGER, rev INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0); CREATE INDEX IF NOT EXISTS sheetrows_next ON sheetrows(nextAt)');
    // send=0: nháp; send=1: đã giao, chờ ghi dòng lên bảng. id cũng là cột Mã của dòng đó.
    this.#db.exec('CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, profileId TEXT NOT NULL, script TEXT NOT NULL, task TEXT NOT NULL, date TEXT NOT NULL, fromT TEXT NOT NULL, toT TEXT NOT NULL, send INTEGER NOT NULL DEFAULT 0)'); column('tasks', 'chat');
    // App bị tắt ngang: không biết việc đã làm tới đâu nên không tự chạy lại.
    this.#db.prepare("UPDATE jobs SET state='review', endedAt=?, note='App bị tắt khi đang chạy, hãy xem việc đã làm tới đâu' WHERE state='running'").run(this.now());
    this.#db.prepare("DELETE FROM jobs WHERE endedAt < ? AND sent IN ('', state)").run(this.now() - 30 * 864e5);
  }
  get #db() { return this.svc.store.db; }

  /** Bắt đầu chạy nền: 3 giây xét một lượt mở, 60 giây đồng bộ bảng một lần. */
  start() { this.#timers = [setInterval(() => this.tick(), 3000), setInterval(() => { void this.sync(false).catch(() => {}); }, 60_000)]; void this.sync(false).catch(() => {}); }
  /** Dừng hẳn, dùng khi thoát app. */
  async close() { for (const t of this.#timers) clearInterval(t); this.#stopping = true; for (const c of this.#children) c.kill(); while (this.#running.size) await new Promise((r) => setTimeout(r, 50)); await Promise.all([...this.#kept.keys()].map((id) => this.#release(id))); await this.#syncing?.catch(() => {}); }
  busy() { return this.#running.size > 0; }
  /** Có việc nào có thể tới giờ chạy không: app dùng để giữ máy khỏi ngủ. */
  active() { return !this.paused() && (this.busy() || this.sheetOn() || !!this.svc.store.setting('hub') || this.list().some((s) => s.enabled)); }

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
    this.#planSheet(now);
  }
  /** Dòng của bảng đã tới ngày: xếp một việc rồi tính lần kế tiếp. App tắt suốt khung giờ thì ghi bỏ lỡ, không làm bù. */
  #planSheet(now: number) {
    const due = this.#db.prepare('SELECT * FROM sheetrows WHERE nextAt<=? ORDER BY rowid').all(now) as unknown as Dated[]; if (!due.length) return;
    const add = this.#db.prepare('INSERT OR IGNORE INTO jobs(key,sheetId,profileId,script,input,state,dueAt,until,endedAt,note,h) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
    this.svc.store.tx(() => { for (const r of due) {
      const w = nextWindow(r.date, r.fromT, r.toT, r.nextAt!)!, late = w.end <= now;
      add.run(r.repeat ? `lap|${r.id}|${w.start}` : `ngay|${r.id}|${w.start}|${r.rev}`, r.id, r.profileId, r.script, r.input, late ? 'missed' : 'waiting', now, w.end, late ? now : null, late ? `App không chạy trong khung giờ ${clock(w.start)}` : '', r.h);
      if (r.repeat) this.#db.prepare('UPDATE sheetrows SET nextAt=?, sent=0 WHERE id=?').run(nextWindow(r.date, r.fromT, r.toT, Math.max(w.end, late ? now : 0))?.start ?? null, r.id); else this.#db.prepare('DELETE FROM sheetrows WHERE id=?').run(r.id);
    } });
    this.onChange();
  }
  /** Số dòng của bảng đang hẹn ngày hoặc lặp lại. */
  dated(): number { return (this.#db.prepare('SELECT count(*) n FROM sheetrows').get() as any).n; }
  /** Lý do chưa mở được hồ sơ này lúc này; rỗng là mở được. */
  #blocked(p: Profile, open: Profile[], l: Limits, px: Map<string, { host: string; kind: string; port: number; lastIp: string }>): string {
    if (this.svc.states()[p.id]) return 'Hồ sơ đang mở';
    const x = p.proxyId ? px.get(p.proxyId) : null, nord = (q: Profile) => { const y = q.proxyId ? px.get(q.proxyId) : null; return !!y && isNord(y.host); };
    if (nord(p) && open.filter(nord).length >= l.maxNord) return `Chờ chỗ NordVPN (tối đa ${l.maxNord})`;
    if (!l.shareIp) for (const q of open) { const y = q.proxyId ? px.get(q.proxyId) : null; if (q.proxyId === p.proxyId || (x && y && ((x.host === y.host && x.port === y.port) || (x.lastIp && x.lastIp === y.lastIp)))) return `Chờ "${q.name}" đóng vì chung IP`; }
    return '';
  }
  /** Đóng hồ sơ đang giữ mở chờ tin chat. */
  async #release(id: string) { const h = this.#kept.get(id); if (!h) return; this.#kept.delete(id); await this.svc.stop(id).catch(() => {}); if (h.clean) this.svc.dropTabs(id); this.onChange(); }
  /** Một nhịp: xếp việc mới rồi mở nhiều nhất một hồ sơ, để các hồ sơ không bật lên cùng một giây. */
  tick() {
    if (this.#ticking || this.#stopping) return; this.#ticking = true;
    try {
      for (const [id, h] of this.#kept) if (!this.svc.states()[id]) this.#kept.delete(id); /* bạn đã tự đóng */ else if (this.now() >= h.until) void this.#release(id);
      if (this.paused()) return; this.#plan();
      const l = this.limits(), openIds = new Set([...Object.keys(this.svc.states()), ...[...this.#running.values()].map((r) => r.profile.id)]); const full = openIds.size >= l.maxOpen; if (full && !this.#kept.size) return; let starved = false;
      const all = new Map([...this.svc.store.profiles(), ...this.svc.store.profiles(true)].map((p) => [p.id, p])), open = [...openIds].flatMap((i) => all.get(i) ?? []), px = new Map(this.svc.store.proxies().map((x) => [x.id, x])), now = this.now(), notes: [number, string][] = []; let pick: (() => void) | null = null;
      for (const j of this.#db.prepare("SELECT * FROM jobs WHERE state='waiting' AND dueAt<=? ORDER BY key LIKE 'chat|%' DESC, dueAt, id").iterate(now) as Iterable<any> as Iterable<Job>) {
        const p = all.get(j.profileId);
        if (!p || p.deletedAt) { pick = () => this.#end(j.id, 'error', p ? 'Hồ sơ đang ở trong thùng rác' : 'Hồ sơ đã bị xóa'); break; }
        const held = this.#kept.has(p.id), reuse = held && j.script === MUSE_CHROME_FILE; if (openIds.has(p.id) && !reuse) { if (held) { void this.#release(p.id); return; } const by = 'Hồ sơ đang mở bằng tay. Hãy đóng lại để app làm việc này'; if (HUB.test(j.key) && j.note !== by && notes.length < 100 && ![...this.#running.values()].some((x) => x.profile.id === p.id)) notes.push([j.id, by]); continue; }
        if (j.fromT && !windowAt(j.fromT, j.toT, [0, 1, 2, 3, 4, 5, 6], now)) continue;
        if (full && !reuse) { starved = true; continue; }
        const why = reuse ? '' : this.#blocked(p, open, l, px); if (why) { starved = true; if (j.note !== why && notes.length < 100) notes.push([j.id, why]); continue; }
        pick = () => { void this.#run(j, p); }; break;
      }
      for (const [id, why] of notes) this.#note(id, why);
      // Hồ sơ giữ mở chờ chat không được chiếm chỗ của việc khác.
      if (!pick && starved && this.#kept.size) void this.#release([...this.#kept].sort((a, b) => a[1].until - b[1].until)[0]![0]);
      pick?.();
    } finally { this.#ticking = false; }
  }
  #note(id: number, note: string) { this.#db.prepare('UPDATE jobs SET note=? WHERE id=?').run(note, id); this.onChange(); }
  #end(id: number, state: JobState, note: string) { this.#db.prepare('UPDATE jobs SET state=?, endedAt=?, note=?, chat=? WHERE id=?').run(state, this.now(), note.slice(0, 40000), chatOf(note), id); this.onChange(); }
  async #run(j: Job, p: Profile) {
    const chat = j.key.startsWith('chat|'), held = this.#kept.delete(p.id);
    this.#running.set(j.id, { job: j, profile: p }); this.#db.prepare("UPDATE jobs SET state='running', startedAt=?, tries=tries+1, note='' WHERE id=?").run(this.now(), j.id); this.onChange(); if (HUB.test(j.key)) this.onHub();
    const it: RunItem = { id: p.id, name: p.name, state: 'waiting', logs: [], result: '', error: '' }; let began = false;
    try {
      const script = this.auto.path(j.script), outDir = join(this.#outDir, day(new Date(this.now())), String(j.id)); mkdirSync(outDir, { recursive: true });
      const input = JSON.parse(j.input) as Record<string, string>, muse = j.script === MUSE_CHROME_FILE ? 60 : j.script === MUSE_FILE ? 20 : 0;
      // Kịch bản Muse tự canh giờ của nó; app chỉ dừng khi nó quá giờ đó 15 phút, để không đóng hồ sơ lúc Muse còn làm.
      const timeoutMin = this.list().find((s) => s.id === j.scheduleId)?.timeoutMin ?? Math.max(30, muse && Math.min(Number(input.phut) || muse, 700) + (Number(input.canh) || 0) + 15);
      const note = (line: string) => { try { appendFileSync(join(outDir, 'nhat-ky.txt'), `${new Date().toLocaleTimeString('vi-VN')} [${p.name}] ${line}\n`); } catch { /* ổ đầy: vẫn chạy tiếp */ } if (this.#running.has(j.id) && !line.startsWith('Lỗi: ')) this.#note(j.id, line.slice(0, 300)); };
      began = await this.auto.exec({ script, profile: p, input, outDir, index: 0, total: 1, it, note, children: this.#children, stopped: () => this.#stopping, timeoutMin, closeAfter: !chat, draft: (t) => { if (this.#running.has(j.id)) this.#drafts.set(j.id, t); } });
    } catch (e) { it.state = 'error'; it.error = (e as Error).message; }
    if (it.state === 'done') this.#end(j.id, 'done', plain(it.result));
    else if (began) this.#end(j.id, 'review', /Target page, context or browser has been closed|Target closed/.test(it.error) ? 'Trình duyệt của hồ sơ bị đóng khi việc đang chạy. Việc có thể đã làm một phần, hãy xem lại trước khi chạy lại.' : it.error.split('\n    at ')[0]!.replace(/^Error: /, ''));
    // Chưa chạy được dòng nào của kịch bản (proxy lỗi, hồ sơ không mở được): thử lại vẫn an toàn.
    else if (this.#stopping) this.#db.prepare("UPDATE jobs SET state='waiting', startedAt=NULL, tries=tries-1, note='' WHERE id=?").run(j.id);
    else if (j.tries + 1 < TRIES) this.#db.prepare("UPDATE jobs SET state='waiting', startedAt=NULL, dueAt=?, note=? WHERE id=?").run(this.now() + 2 * MIN, `Thử lại sau 2 phút (lần ${j.tries + 1}/${TRIES}): ${it.error}`.slice(0, 500), j.id);
    else this.#end(j.id, 'error', it.error);
    if ((chat || held) && this.svc.states()[p.id]) { this.#kept.set(p.id, { until: this.now() + (/^(Error: )?Muse (cần bạn|đang chờ bạn)/.test(it.error) ? HOLD_NEED : HOLD), clean: it.state === 'done' }); if (!chat || this.#stopping) await this.#release(p.id); }
    this.#drafts.delete(j.id); this.#running.delete(j.id); this.onChange(); if (HUB.test(j.key)) this.onHub();
  }
  /** Đoạn Muse đã trả lời của một việc còn đang chạy. */
  draft(id: number) { return this.#drafts.get(id) ?? ''; }

  /** Việc trang giao việc yêu cầu: khóa là "noi|<mã lệnh>" hoặc "viec|<mã lệnh>". */
  onHub: () => void = () => {};
  /** Có tin chat mới: xét mở ngay, khỏi đợi nhịp sau. */
  onChat: () => void = () => {};
  /** Các lệnh nối còn phải báo: đang chờ, đang chạy, hoặc đã xong mà trang chưa biết. */
  hubJobs(): Job[] { return this.#db.prepare("SELECT * FROM jobs WHERE (key LIKE 'noi|%' OR key LIKE 'viec|%' OR key LIKE 'chat|%') AND (state IN ('waiting','running') OR sent<>state) ORDER BY id LIMIT 500").all() as unknown as Job[]; }
  /** Trang đã nhận báo cáo. Việc xong thì bỏ luôn câu nối vì trong đó có mã. */
  hubSent(jobs: Job[]) { for (const j of jobs) if (j.state !== 'waiting' && j.state !== 'running') this.#db.prepare("UPDATE jobs SET sent=state, input=CASE WHEN key LIKE 'noi|%' THEN '{}' ELSE input END WHERE id=? AND state=?").run(j.id, j.state); } // câu nối có mã, không giữ lại
  /** Trang đã xóa hoặc giao lại việc này: bỏ nếu chưa chạy. Việc đang chạy thì để chạy nốt. */
  hubDrop(ids: string[]) { for (const id of ids) this.#db.prepare("UPDATE jobs SET state='missed', endedAt=?, note='Đã bỏ trên trang giao việc', sent='missed' WHERE key IN (?,?,?) AND state='waiting'").run(this.now(), 'noi|' + id, 'viec|' + id, 'chat|' + id); for (const id of ids) this.#db.prepare("UPDATE jobs SET sent=state WHERE key IN (?,?,?) AND state NOT IN ('waiting','running')").run('noi|' + id, 'viec|' + id, 'chat|' + id); if (ids.length) this.onChange(); }
  hubTake(id: string, profileId: string, text: string, chrome = false, chat = false) {
    const file = chrome ? MUSE_CHROME_FILE : MUSE_FILE, sc = this.auto.list().find((s) => s.file === file), ok = !!sc && this.svc.store.profiles().some((p) => p.id === profileId), input = JSON.stringify({ ...Object.fromEntries((sc?.inputs ?? []).map((i) => [i.key, i.value])), viec: text, ...(chat ? { tro_chuyen: '1' } : {}), ...(chrome ? {} : { canh: '6' }) }), now = this.now();
    this.#db.prepare('INSERT OR IGNORE INTO jobs(key,profileId,script,input,state,dueAt,endedAt,note) VALUES(?,?,?,?,?,?,?,?)').run((chat ? 'chat|' : chrome ? 'viec|' : 'noi|') + id, profileId, file, input, ok ? 'waiting' : 'error', now, ok ? null : now, ok ? '' : sc ? 'Hồ sơ không còn trên máy này' : `App thiếu kịch bản ${file}`); this.onChange(); this.onHub(); if (chat) this.onChat();
  }

  sheetOn() { const s = this.sheet(); return !!(s.url || s.g); }
  sheet(): { url: string; key: string; g?: GoogleLink } { const v = this.svc.store.setting('sheet'); return v ? JSON.parse(this.svc.store.secrets.open(v)) : { url: '', key: '' }; }
  #sheetSave(v: { url: string; key: string; g?: GoogleLink }) { this.svc.store.setSetting('sheet', this.svc.store.secrets.seal(JSON.stringify(v))); }
  /** Đoạn Apps Script có sẵn khóa riêng của app này để dán vào bảng tính. */
  sheetScript(): string { const s = this.sheet(); if (!s.key) { s.key = randomBytes(18).toString('base64url'); this.#sheetSave(s); } return appsScript(s.key); }
  async setSheet(url: string) {
    url = url.trim(); const s = this.sheet();
    if (!url) { this.google.cancel(); this.#sheetSave({ url: '', key: s.key }); this.sheetError = ''; this.sheetAt = null; this.onChange(); return; }
    if (this.#sync === syncSheet && !SHEET_URL.test(url)) throw new Error('Địa chỉ phải có dạng https://script.google.com/macros/s/.../exec, lấy ở bước Triển khai trong Apps Script');
    if (!s.key) throw new Error('Hãy bấm Chép Apps Script và dán vào bảng tính trước');
    this.#sheetSave({ url, key: s.key }); try { await this.sync(); } catch (e) { this.#sheetSave({ ...s, url: '' }); this.sheetError = ''; this.onChange(); throw e; }
  }
  /** Lưu mã ứng dụng Google từ file JSON tải ở Google Cloud. */
  setGoogleClient(text: string) { const c = parseClient(text); this.svc.store.setSetting('googleClient', this.svc.store.secrets.seal(JSON.stringify(c))); this.google.client = c; this.onChange(); }
  /** Đăng nhập Google trong trình duyệt của người dùng rồi nối bảng họ chọn, hoặc tạo bảng mới. Hỏng giữa chừng thì giữ bảng đang nối. */
  async googleConnect(pick: boolean, openUrl: (url: string) => unknown): Promise<string> {
    const wait = this.google.login(pick, openUrl, this.sheet().g?.email); this.onChange(); let t: Awaited<typeof wait>; try { t = await wait; } finally { this.onChange(); }
    const g = await this.google.open(t.refresh, pick ? t.ids[0] : undefined); await this.#syncing?.catch(() => {}); const old = this.sheet(); this.#sheetSave({ url: '', key: old.key, g });
    try { await this.sync(); } catch (e) { this.#sheetSave(old); this.sheetError = ''; this.onChange(); throw e; } return g.title;
  }
  /** now: người dùng bấm Đồng bộ ngay, nhận luôn các dòng đã ghi đủ mà không chờ thêm một lượt. */
  sync(now = true): Promise<void> {
    if (this.#syncing) return now && !this.#syncNow ? this.#syncing.catch(() => {}).then(() => this.sync(true)) : this.#syncing;
    this.#syncNow = now; return (this.#syncing = this.#doSync(now).finally(() => { this.#syncing = null; }));
  }
  #syncNow = false;
  async #doSync(now: boolean) {
    const { url, key, g } = this.sheet(); if (!(url || g) || this.#stopping) return;
    const mineOf = () => { const own = this.svc.store.profiles(), known = new Map<string, boolean>(); return (p: string) => known.get(p) ?? (known.set(p, findProfiles(own, p).length > 0), known.get(p)!); };
    const send = (ups: SheetUpdate[], o: { logs?: SheetLog[]; want?: string[]; add?: SheetRow[] } = {}) => (g ? this.google.sync(g, ups, { ...o, own: mineOf(), machine: this.machine }) : this.#sync(url, key, ups, o));
    const LABEL: Record<JobState, SheetStatus> = { waiting: 'Đã nhận', running: 'Đang chạy', done: 'Đã xong', error: 'Lỗi', missed: 'Lỡ hẹn', review: 'Cần xem lại' }, db = this.#db;
    try {
      const out = db.prepare("SELECT * FROM jobs WHERE sheetId<>'' AND sent<>state ORDER BY id LIMIT 500").all() as unknown as Job[], rowOf = db.prepare('SELECT * FROM sheetrows WHERE id=?'), names = new Map([...this.svc.store.profiles(), ...this.svc.store.profiles(true)].map((p) => [p.id, p.name]));
      const ups = new Map<string, SheetUpdate>(), logs: SheetLog[] = [], over: string[] = [], told: Dated[] = db.prepare('SELECT * FROM sheetrows WHERE sent=0 ORDER BY rowid LIMIT 500').all() as unknown as Dated[];
      const left = db.prepare("SELECT state FROM jobs WHERE sheetId=? AND state IN ('waiting','running') ORDER BY state LIMIT 1");
      const base = (r: Dated): SheetUpdate => { const l = left.get(r.id) as { state: JobState } | undefined; return { id: r.id, status: l?.state === 'running' ? 'Đang chạy' : r.repeat ? 'Đang lặp' : 'Đã hẹn', next: clock(r.nextAt) }; };
      for (const r of told) ups.set(r.id, base(r));
      const talks = new Set(this.auto.list().filter((s) => s.inputs.some((i) => i.key === 'chat')).map((s) => s.file)); // việc lặp lại thì không ghi: lần sau phải là chat mới
      for (const j of out) {
        const r = rowOf.get(j.sheetId) as unknown as Dated | undefined, end = j.state !== 'waiting' && j.state !== 'running', note = j.note.slice(0, 40000);
        if (end) logs.push({ id: `${j.sheetId}#${j.id}`, profile: names.get(j.profileId) ?? 'Hồ sơ đã xóa', script: j.script.replace(/\.mjs$/i, ''), task: String(JSON.parse(j.input).viec ?? ''), status: LABEL[j.state], startedAt: clock(j.startedAt), endedAt: clock(j.endedAt), note });
        if (!j.key.startsWith('lap|')) { ups.set(j.sheetId, { id: j.sheetId, status: LABEL[j.state], startedAt: clock(j.startedAt), endedAt: clock(j.endedAt), note: j.state === 'waiting' ? '' : note, next: '', ...(end && j.chat && talks.has(j.script) ? { chat: j.chat } : {}) }); continue; }
        if (!r) continue; // dòng lặp đã bị dừng hay xóa: kết quả lượt cuối chỉ vào Nhật ký
        const u = base(r); if (end) { Object.assign(u, { startedAt: clock(j.startedAt), endedAt: clock(j.endedAt), note }); if (r.nextAt === null && !left.get(r.id)) { u.status = LABEL[j.state]; over.push(r.id); } } else if (j.state === 'running') Object.assign(u, { startedAt: clock(j.startedAt), endedAt: '' });
        ups.set(r.id, { ...ups.get(r.id), ...u });
      }
      const give = g ? (db.prepare('SELECT * FROM tasks WHERE send=1 ORDER BY rowid LIMIT 500').all() as unknown as Draft[]) : [], a = await send([...ups.values()], { logs, add: give.map((t) => this.#rowOf(t, names.get(t.profileId) ?? '')) }), more: SheetUpdate[] = []; let took = 0;
      const mark = db.prepare('UPDATE jobs SET sent=? WHERE id=?'), changed: string[] = [];
      this.svc.store.tx(() => {
        for (const j of out) mark.run(j.state, j.id); for (const t of give) db.prepare('DELETE FROM tasks WHERE id=? AND send=1').run(t.id); for (const r of told) db.prepare('UPDATE sheetrows SET sent=1 WHERE id=? AND nextAt IS ?').run(r.id, r.nextAt); for (const id of over) db.prepare('DELETE FROM sheetrows WHERE id=? AND nextAt IS NULL').run(id);
        if (!a.old) {
          for (const id of a.stop) { this.#drop(id); more.push({ id, status: 'Đã dừng', next: '' }); }
          // Dòng bị xóa khỏi bảng thì bỏ việc chưa chạy; dòng bị sửa thì hỏi lại nội dung mới.
          const live = new Map(a.live), skip = new Set([...a.stop, ...a.rows.map((r) => r.id)]);
          for (const k of db.prepare("SELECT id, h, 1 row FROM sheetrows WHERE sent=1 UNION ALL SELECT sheetId, h, 0 FROM jobs WHERE sheetId<>'' AND state='waiting' AND sent='waiting' AND key NOT LIKE 'lap|%'").all() as { id: string; h: string; row: number }[]) {
            if (skip.has(k.id)) continue; const h = live.get(k.id); if (h === undefined) this.#drop(k.id); else if (!k.h && !k.row) db.prepare("UPDATE jobs SET h=? WHERE sheetId=? AND state='waiting'").run(h, k.id); else if (k.h !== h) changed.push(k.id);
          }
        }
      });
      const rows = a.rows.filter((r) => !ups.has(r.id)); if (changed.length) { const want = new Set(changed.slice(0, 500)), b = await send([], { want: [...want] }); rows.push(...b.rows.filter((r) => want.has(r.id))); }
      // Nhiều máy có thể đọc chung một bảng: hồ sơ không có ở đây thì chờ máy khác nhận trước, quá hạn mới báo lỗi.
      const own = this.svc.store.profiles(), fresh = new Set(a.rows.map((r) => r.id)), seen = this.#foreign, held = this.#held; this.#foreign = new Map(); this.#held = new Map(); let part = 0;
      const ran = db.prepare('SELECT 1 FROM jobs WHERE sheetId=? AND h=?'), needs = new Map(this.auto.list().flatMap((s) => (s.inputs.some((i) => i.key === 'viec') ? [s.file, s.file.replace(/\.mjs$/i, ''), s.name].map((n) => [n.toLowerCase(), true] as const) : [])));
      /** Dòng chưa nên nhận: còn thiếu ô, hoặc vừa mới ghi. Việc cũ của dòng đang được sửa thì bỏ để không chạy nội dung cũ. */
      const hold = (r: SheetRow): boolean => {
        if (!r.script || (needs.has(r.script.toLowerCase()) && !r.task.trim())) part++;
        else { if (now || ran.get(r.id, r.h)) return false; const o = held.get(r.id), t = o?.h === r.h ? o.t : this.now(); if (this.now() - t >= SETTLE_MS) return false; this.#held.set(r.id, { h: r.h, t }); }
        if (!ran.get(r.id, r.h)) this.#drop(r.id); return true;
      };
      const mine = rows.filter((r) => { if (!fresh.has(r.id) || findProfiles(own, r.profile).length) return !fresh.has(r.id) || !(r.id.startsWith('tam:') /* hồ sơ vừa được tạo, lượt sau dòng sẽ có mã thật */ || hold(r)); if (!r.script) return false; const k = r.id + '|' + r.h, t = seen.get(k) ?? this.now(); if (this.now() - t >= FOREIGN_MS) return true; this.#foreign.set(k, t); return false; });
      this.svc.store.tx(() => { for (const r of mine) { const e = this.#take(r); if (e) more.push({ id: r.id, status: 'Lỗi', note: e, next: '' }); else took++; } });
      if (more.length) await send(more);
      this.sheetOld = a.old; this.sheetPart = part; this.sheetError = ''; this.sheetAt = this.now(); if (took) this.#soon();
    } catch (e) { this.sheetError = (e as Error).message; throw e; } finally { this.onChange(); }
  }
  #foreign = new Map<string, number>(); #held = new Map<string, { h: string; t: number }>();
  drafts(): Draft[] { return this.#db.prepare('SELECT id, profileId, script, task, date, fromT, toT, chat FROM tasks WHERE send=0 ORDER BY rowid').all() as unknown as Draft[]; }
  /** Giao việc từ app: mỗi hồ sơ một dòng. run=false thì chỉ lưu nháp. id: sửa một nháp có sẵn. Có dòng sai thì không lưu dòng nào. */
  giveTask(e: TaskEdit, run: boolean, id?: string): number {
    if (!Array.isArray(e.profiles) || !e.profiles.length) throw new Error('Hãy chọn ít nhất một hồ sơ'); const task = String(e.task ?? '').trim(); if (task.length > 20000) throw new Error('Việc dài quá 20.000 chữ');
    const sc = this.auto.list().find((s) => s.file === e.script); if (!sc) throw new Error('Hãy chọn kịch bản'); if (!task && sc.inputs.some((i) => i.key === 'viec')) throw new Error('Hãy ghi việc cần làm');
    if (run) this.#needGoogle(); const all = [...new Set(e.profiles)];
    this.svc.store.tx(() => { all.forEach((p, i) => {
      const t: Draft = { id: (i === 0 && id) || randomUUID(), profileId: this.svc.store.profile(p).id, script: sc.file, task, date: String(e.date ?? '').trim(), fromT: e.from ?? '', toT: e.to ?? '', chat: String(e.chat ?? '').trim() };
      if (i === 0 && id) { if (!this.#db.prepare('UPDATE tasks SET profileId=?, script=?, task=?, date=?, fromT=?, toT=?, chat=? WHERE id=? AND send=0').run(t.profileId, t.script, t.task, t.date, t.fromT, t.toT, t.chat, id).changes) throw new Error('Việc nháp này đã được chạy hoặc đã xóa'); }
      else this.#db.prepare('INSERT INTO tasks(id,profileId,script,task,date,fromT,toT,chat) VALUES(?,?,?,?,?,?,?,?)').run(t.id, t.profileId, t.script, t.task, t.date, t.fromT, t.toT, t.chat);
      const bad = run ? this.#give(t) : this.#check(this.#rowOf(t)).error; if (bad) throw new Error(bad);
    }); });
    this.onChange(); if (run) this.#soon(); return all.length;
  }
  /** Chạy các việc nháp theo thứ tự đã lưu. Việc nào sai (ví dụ ngày đã qua) thì giữ lại ở nháp. */
  runDrafts(ids?: string[]): { n: number; errors: string[] } {
    this.#needGoogle(); let n = 0; const errors: string[] = [];
    for (const t of this.drafts()) if (!ids || ids.includes(t.id)) { let bad = ''; this.svc.store.tx(() => { bad = this.#give(t); }); if (bad) errors.push(bad); else n++; }
    this.onChange(); if (n) this.#soon(); return { n, errors };
  }
  removeDraft(id: string) { this.#db.prepare('DELETE FROM tasks WHERE id=? AND send=0').run(id); this.onChange(); }
  #needGoogle() { if (!this.sheet().g) throw new Error('Hãy đăng nhập Google và chọn bảng ở khung Google Sheet trước'); }
  #give(t: Draft): string { const bad = this.#take(this.#rowOf(t)); if (!bad) this.#db.prepare('UPDATE tasks SET send=1 WHERE id=?').run(t.id); return bad; }
  #rowOf(t: Draft, name = this.svc.store.profiles().find((p) => p.id === t.profileId)?.name ?? ''): SheetRow { const r = { id: t.id, profile: refText({ id: t.profileId, name }), script: t.script.replace(/\.mjs$/i, ''), task: t.task, date: t.date, from: t.fromT, to: t.toT, chat: t.chat }; return { ...r, h: hash(['', r.profile, r.script, r.task, r.date, r.from, r.to, '', '', '', '', '', '', r.chat]) }; }
  /** Quên một dòng của bảng cùng các việc chưa chạy của nó. Việc đang chạy vẫn chạy nốt. */
  #drop(id: string) { this.#db.prepare('DELETE FROM sheetrows WHERE id=?').run(id); this.#db.prepare("DELETE FROM jobs WHERE sheetId=? AND state='waiting'").run(id); }
  /** Ghi "Đã nhận" sớm thay vì chờ 60 giây. */
  #soon() { setTimeout(() => { void this.sync(false).catch(() => {}); }, 500).unref(); }
  /** Nhận một dòng mới, dòng vừa sửa, hoặc dòng được xóa ô trạng thái để chạy lại. Trả về lỗi nếu dòng viết sai. */
  #take(r: SheetRow): string {
    const db = this.#db, last = db.prepare("SELECT * FROM jobs WHERE sheetId=? AND key NOT LIKE 'lap|%' ORDER BY id DESC LIMIT 1").get(r.id) as unknown as Job | undefined, row = db.prepare('SELECT * FROM sheetrows WHERE id=?').get(r.id) as unknown as Dated | undefined;
    if (row && row.h === r.h) { db.prepare('UPDATE sheetrows SET sent=0 WHERE id=?').run(r.id); return ''; }
    if (last && (last.state === 'running' || (last.state === 'waiting' && last.h === r.h))) { db.prepare("UPDATE jobs SET sent='', h=? WHERE id=?").run(r.h, last.id); return ''; }
    this.#drop(r.id); const c = this.#check(r); if (c.error !== undefined) return c.error; const rev = last?.id ?? 0;
    if (c.next) db.prepare('INSERT INTO sheetrows(id,h,profileId,script,input,date,fromT,toT,repeat,nextAt,rev) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(r.id, r.h, c.profile.id, c.file, c.input, r.date, r.from || '00:00', r.to || '00:00', c.next.repeat ? 1 : 0, c.next.start, rev);
    else db.prepare('INSERT INTO jobs(key,sheetId,profileId,script,input,dueAt,fromT,toT,h) VALUES(?,?,?,?,?,?,?,?,?)').run(`sheet|${r.id}|${rev}|${r.h}`, r.id, c.profile.id, c.file, c.input, this.now(), r.from, r.to, r.h); return '';
  }
  /** Đọc một dòng: lỗi viết sai, hoặc những gì cần để xếp việc. */
  #check(r: SheetRow): { error: string } | { error?: undefined; profile: Profile; file: string; input: string; next: { start: number; repeat: boolean } | null } {
    const no = (error: string) => ({ error });
    const same = findProfiles(this.svc.store.profiles(), r.profile);
    if (!same.length) return no(`Không có hồ sơ "${r.profile}" trên máy này. Nếu hồ sơ nằm ở máy khác, hãy mở app trên máy đó rồi xóa ô Trạng thái`); if (same.length > 1) return no(`Có ${same.length} hồ sơ khớp "${r.profile}". Hãy bấm Chép ID trong app rồi dán ID vào ô Hồ sơ`);
    if (!r.script) return no('Chưa ghi kịch bản'); const low = r.script.toLowerCase(), sc = this.auto.list().filter((s) => [s.file, s.file.replace(/\.mjs$/i, ''), s.name].some((n) => n.toLowerCase() === low));
    if (sc.length !== 1) return no(sc.length ? `Có ${sc.length} kịch bản cùng tên "${r.script}". Hãy ghi tên file` : `Không có kịch bản "${r.script}"`);
    if (!!r.from !== !!r.to) return no('Phải ghi cả Từ giờ và Đến giờ, hoặc bỏ trống cả hai');
    const chat = r.chat ?? '';
    if (chat) {
      if (!chatOf(chat)) return no('Cột Cuộc trò chuyện phải là link dạng https://muse.ai/thread/... Để trống là mở chat mới');
      if (!sc[0]!.inputs.some((i) => i.key === 'chat')) return no(`Kịch bản "${sc[0]!.name}" không nhắn tiếp được trong chat cũ. Hãy xóa ô Cuộc trò chuyện`);
      const owner = this.#db.prepare('SELECT profileId FROM jobs WHERE chat=? ORDER BY id DESC LIMIT 1').get(chatOf(chat)) as { profileId: string } | undefined;
      if (owner && owner.profileId !== same[0]!.id) return no(`Cuộc trò chuyện này thuộc hồ sơ "${this.svc.store.profiles().find((p) => p.id === owner.profileId)?.name ?? 'đã xóa'}", không phải "${same[0]!.name}"`);
    }
    const got = { profile: same[0]!, file: sc[0]!.file, input: JSON.stringify({ ...Object.fromEntries(sc[0]!.inputs.map((i) => [i.key, i.value])), viec: r.task, ...(chat ? { chat: chatOf(chat) } : {}) }) };
    try {
      if (r.from) { mins(r.from); mins(r.to); } if (!r.date) return { ...got, next: null };
      const w = parseWhen(r.date), next = nextWindow(r.date, r.from || '00:00', r.to || '00:00', this.now()); return next ? { ...got, next: { start: next.start, repeat: w.repeat } } : no('Ngày giờ này đã qua');
    } catch (e) { return no((e as Error).message); }
  }
}
