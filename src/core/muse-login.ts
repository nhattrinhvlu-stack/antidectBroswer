// Hồ sơ nào đã đăng nhập Muse: chỉ xem cookie phiên của muse.ai có còn hạn không, không đọc giá trị.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Service } from './service.ts';

const COOKIE = 'hatch_sess', HOST = /^\.?(www\.)?muse\.ai$/, AGAIN = 600_000, AGAIN_LIVE = 20_000, BUDGET = 120;

/** Hạn (giây) của phiên Muse trong hồ sơ đang đóng; 0 là chưa đăng nhập. */
function fromFile(dir: string): number {
  const f = join(dir, 'Default', 'Network', 'Cookies'); if (!existsSync(f)) return 0;
  const db = new DatabaseSync(f, { readOnly: true });
  try { return (db.prepare('SELECT host_key h, expires_utc/1000000-11644473600 e FROM cookies WHERE name=?').all(COOKIE) as { h: string; e: number }[]).reduce((m, c) => HOST.test(c.h) ? Math.max(m, c.e) : m, 0); } finally { db.close(); }
}

export class MuseLogin {
  svc: Service; #seen = new Map<string, { until: number; at: number; live: boolean }>();
  constructor(svc: Service) { this.svc = svc; }
  /** true / false, hoặc không có trong danh sách nếu chưa xem được. Mỗi lần chỉ đọc đĩa trong chốc lát, máy nhiều hồ sơ thì các lần sau xem tiếp. */
  async all(ids: string[]): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>(), states = this.svc.states(), stop = Date.now() + BUDGET, now = Date.now();
    for (const id of ids) {
      const s = this.svc.session(id), busy = !!states[id], old = this.#seen.get(id);
      try {
        if (s && states[id] === 'running') { if (!old?.live || now - old.at > AGAIN_LIVE) { const r = await Promise.race([s.cdp.send('Storage.getCookies'), new Promise<never>((_, no) => setTimeout(() => no(new Error('chậm')), 3000).unref())]); this.#seen.set(id, { until: r.cookies.reduce((m: number, c: any) => c.name === COOKIE && HOST.test(c.domain) ? Math.max(m, c.expires) : m, 0), at: now, live: true }); } }
        // đọc liền một mạch lúc hồ sơ chắc chắn đang đóng, để không giữ file đúng lúc trình duyệt mở
        else if (!busy && !this.svc.states()[id] && (!old || old.live || now - old.at > AGAIN) && Date.now() < stop) this.#seen.set(id, { until: fromFile(this.svc.dir(id)), at: now, live: false });
      } catch { /* giữ kết quả cũ, lần sau xem lại */ }
      const k = this.#seen.get(id); if (k) out.set(id, k.until > now / 1000);
    }
    return out;
  }
}
