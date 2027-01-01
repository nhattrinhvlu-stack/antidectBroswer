// Trang giao việc cho Muse (máy chủ riêng của người dùng): app báo hồ sơ đang có, nhận lệnh nối Muse và việc làm trên Chrome rồi báo lại tình trạng.
import type { Scheduler } from './schedule.ts';
import { MuseLogin } from './muse-login.ts';
import type { Service } from './service.ts';

const LINK = /^(https:\/\/[\w.-]+(?::\d+)?|http:\/\/127\.0\.0\.1:\d+)\/may\/(mm_[\w-]{20,100})\/?$/, EVERY = 15_000, FAST = 3_000;
/** Mã trong câu nối không được đi ngược lên trang trong phần ghi chú. */
const hide = (s: string) => s.replace(/mv_[\w-]{10,}/g, 'mv_…');

export class Hub {
  svc: Service; sched: Scheduler; #login: MuseLogin; onChange: () => void; error = ''; at: number | null = null; #busy: Promise<void> | null = null; #timer: NodeJS.Timeout | null = null; #again = false; /** Trang đang mở một cuộc chat của máy này: hỏi dồn hơn. */ #fast = false; #last = 0;
  constructor(svc: Service, sched: Scheduler, onChange: () => void = () => {}) { this.svc = svc; this.sched = sched; this.#login = new MuseLogin(svc); this.onChange = onChange; sched.onHub = () => this.#soon(); }
  #link(): { url: string; key: string } | null { const v = this.svc.store.setting('hub'); return v ? JSON.parse(this.svc.store.secrets.open(v)) : null; }
  on() { return !!this.svc.store.setting('hub'); }
  url() { return this.#link()?.url ?? ''; }
  start() { this.#timer = setInterval(() => { if (Date.now() - this.#last >= (this.#fast ? FAST : EVERY) - 200) void this.sync().catch(() => {}); }, FAST); this.sched.onChat = () => this.sched.tick(); void this.sync().catch(() => {}); }
  async close() { if (this.#timer) clearInterval(this.#timer); this.#timer = null; await this.#busy?.catch(() => {}); }
  /** Dán địa chỉ lấy ở nút Thêm máy; trống là ngắt. Địa chỉ sai thì giữ nguyên trang đang nối. */
  async set(link: string) {
    link = link.trim(); await this.#busy?.catch(() => {}); const old = this.svc.store.setting('hub'), put = (v: string) => { this.svc.store.setSetting('hub', v); this.error = ''; this.at = null; };
    if (!link) { put(''); this.onChange(); return; }
    const m = LINK.exec(link); if (!m) throw new Error('Địa chỉ chưa đúng. Trên trang giao việc, bấm Thêm máy rồi chép nguyên địa chỉ có dạng https://.../may/mm_...');
    put(this.svc.store.secrets.seal(JSON.stringify({ url: m[1], key: m[2] }))); try { await this.sync(); } catch (e) { put(old ?? ''); this.onChange(); throw e; } this.onChange();
  }
  #soon() { if (this.on()) setTimeout(() => { void this.sync().catch(() => {}); }, 300).unref(); }
  sync(): Promise<void> {
    if (this.#busy) { this.#again = true; return this.#busy; }
    return (this.#busy = this.#do().finally(() => { this.#busy = null; if (this.#again) { this.#again = false; this.#soon(); } }));
  }
  async #do() {
    const l = this.#link(); if (!l) return; const before = this.error; this.#last = Date.now();
    try {
      const ps = this.svc.store.profiles(), muse = await this.#login.all(ps.map((p) => p.id));
      let room = 1_500_000; const jobs = this.sched.hubJobs().filter((j) => (room -= Math.min(j.note.length, 20000) * 3 + 100) > 0), TT = { waiting: 'nhan', running: 'mo', done: 'xong', review: 'xem', error: 'loi', missed: 'loi' } as const; let r: Response;
      const body = JSON.stringify({ may: this.sched.machine, lam: ['chrome'], dung: this.sched.paused(), hoSo: ps.map((p) => ({ id: p.id, ten: p.name, ...(muse.has(p.id) ? { muse: muse.get(p.id) ? 1 : 0 } : {}) })), bao: jobs.map((j) => ({ id: j.key.slice(j.key.indexOf('|') + 1), tt: TT[j.state], ghi: hide(j.note).slice(0, 20000), ...(j.state === 'running' && this.sched.draft(j.id) ? { nhap: hide(this.sched.draft(j.id)) } : {}) })) });
      try { r = await fetch(l.url + '/may', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + l.key }, body, redirect: 'error', signal: AbortSignal.timeout(20000) }); } catch { throw new Error('Không gọi được trang giao việc. App sẽ tự thử lại'); }
      const d: any = await r.json().catch(() => ({}));
      if (r.status === 401) { if (this.svc.store.setting('hub')) this.svc.store.setSetting('hub', ''); throw new Error('Trang giao việc đã gỡ máy này. Hãy bấm Thêm máy trên trang rồi dán địa chỉ mới'); } // không hỏi tiếp, để máy chủ khỏi chặn
      if (!r.ok || !Array.isArray(d.noi)) throw new Error(`Trang giao việc báo lỗi: ${String(d.error ?? r.status).slice(0, 200)}`);
      this.sched.hubSent(jobs); let bad = 0; for (const n of d.noi) if (typeof n?.id === 'string' && /^[\w-]{6,40}$/.test(n.id) && typeof n.hoSo === 'string' && typeof n.cau === 'string' && n.cau.length <= 5000) this.sched.hubTake(n.id, n.hoSo, n.cau); else bad++;
      for (const v of Array.isArray(d.viec) ? d.viec : []) if (typeof v?.id === 'string' && /^[\w-]{6,40}$/.test(v.id) && typeof v.hoSo === 'string' && typeof v.noi === 'string' && v.noi.trim() && v.noi.length <= 20000) this.sched.hubTake(v.id, v.hoSo, v.noi, true, v.chat === 1); else bad++; this.#fast = d.nhanh === 1;
      if (Array.isArray(d.bo)) this.sched.hubDrop(d.bo.filter((x: unknown) => typeof x === 'string').slice(0, 2000));
      this.error = bad ? 'Trang giao việc gửi lệnh không đọc được' : ''; this.at = Date.now();
    } catch (e) { this.error = (e as Error).message; throw e; } finally { if (before !== this.error) this.onChange(); }
  }
}
