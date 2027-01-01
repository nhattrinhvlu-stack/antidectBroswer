// Tự động hóa: thư mục kịch bản (.mjs do người dùng hoặc AI viết) và việc chạy một kịch bản trên nhiều hồ sơ.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { MUSE_CHROME_FILE, MUSE_CHROME_OLD, MUSE_CHROME_SCRIPT, MUSE_FILE, MUSE_OLD, MUSE_SCRIPT } from './muse-script.ts';
import type { Service } from './service.ts';
import type { Profile } from './types.ts';

export interface ScriptInfo { file: string; name: string; description: string; inputs: { key: string; label: string; value: string }[] }
export type ItemState = 'waiting' | 'starting' | 'running' | 'done' | 'error' | 'stopped';
export interface RunItem { id: string; name: string; state: ItemState; logs: string[]; result: string; error: string }
export interface RunInfo { script: string; startedAt: number; endedAt: number | null; outDir: string; items: RunItem[] }
export interface RunOptions { parallel?: number; closeAfter?: boolean; timeoutMin?: number }
/** Tiến trình con chạy runner; app dùng utilityProcess, test dùng child_process. */
export interface Child { onMessage(fn: (m: any) => void): void; onExit(fn: (code: number | null) => void): void; kill(): void }

export interface ExecJob { script: string; profile: Profile; input: Record<string, string>; outDir: string; index: number; total: number; it: RunItem; note(line: string): void; children: Set<Child>; stopped(): boolean; closeAfter?: boolean; timeoutMin?: number; /** Đoạn kết quả có được khi kịch bản còn đang chạy. */ draft?(text: string): void }

const SAMPLE = `// @name Mẫu: lấy tiêu đề trang
// @description Vào một địa chỉ, đọc tiêu đề, chụp ảnh màn hình. Dùng để thử bộ chạy.
// @input url | Địa chỉ trang | https://api.ipify.org

export default async function ({ page, profile, input, log, save }) {
  log('Mở', input.url, 'bằng hồ sơ', profile.name);
  await page.goto(input.url, { waitUntil: 'domcontentloaded' });
  const title = await page.title();
  const text = (await page.locator('body').innerText()).slice(0, 200);
  await save('man-hinh.png', await page.screenshot());
  return { title, text };
}
`;
const safe = (s: string) => s.replace(/[^\p{L}\p{N} _-]/gu, '_').trim().slice(0, 60);

export function parseHeader(file: string, code: string): ScriptInfo {
  const info: ScriptInfo = { file, name: file.replace(/\.mjs$/i, ''), description: '', inputs: [] };
  for (const m of code.matchAll(/^\/\/\s*@(name|description|input)\s+(.+)$/gm)) {
    const v = m[2]!.trim();
    if (m[1] === 'name') info.name = v.slice(0, 80); else if (m[1] === 'description') info.description = v.slice(0, 300);
    else { const [key, label, ...rest] = v.split('|').map((x) => x.trim()); if (key && /^[A-Za-z_]\w*$/.test(key) && !info.inputs.some((i) => i.key === key)) info.inputs.push({ key, label: label || key, value: rest.join('|') }); }
  }
  return info;
}

export class Auto {
  dir: string; svc: Service; dataDir: string; fork: (arg: string) => Child; onChange: () => void; #run: RunInfo | null = null; #children = new Set<Child>(); #stopped = false;
  constructor(svc: Service, dataDir: string, fork: (arg: string) => Child, onChange: () => void = () => {}) {
    this.svc = svc; this.dataDir = dataDir; this.fork = fork; this.onChange = onChange; this.dir = join(dataDir, 'scripts');
    if (!existsSync(this.dir)) { mkdirSync(this.dir, { recursive: true }); writeFileSync(join(this.dir, 'mau-lay-tieu-de.mjs'), SAMPLE); }
    // Chỉ thêm một lần: người dùng sửa hay xóa file này thì app không ghi đè.
    for (const [key, file, body, old] of [['museScript', MUSE_FILE, MUSE_SCRIPT, MUSE_OLD], ['museChromeScript', MUSE_CHROME_FILE, MUSE_CHROME_SCRIPT, MUSE_CHROME_OLD]] as const) {
      const f = join(this.dir, file);
      if (!svc.store.setting(key)) { if (!existsSync(f)) writeFileSync(f, body); svc.store.setSetting(key, '1'); }
      else try { if (old.includes(createHash('sha256').update(readFileSync(f)).digest('hex'))) writeFileSync(f, body); } catch { /* người dùng đã xóa file */ }
    }
  }
  list(): ScriptInfo[] { return readdirSync(this.dir).filter((f) => /\.mjs$/i.test(f)).sort((a, b) => a.localeCompare(b, 'vi')).map((f) => { try { return parseHeader(f, readFileSync(join(this.dir, f), 'utf8')); } catch { return parseHeader(f, ''); } }); }
  path(file: string) { if (!/^[^\\/:*?"<>|]+\.mjs$/i.test(file) || !existsSync(join(this.dir, file))) throw new Error('Không có kịch bản ' + file); return join(this.dir, file); }
  /** Lưu mã dán từ AI thành một file kịch bản. Bỏ hàng rào ``` nếu có. */
  saveScript(name: string, code: string, overwrite = false): string {
    const body = code.replace(/^\s*```[a-z]*\s*\n/i, '').replace(/\n```\s*$/, '\n').trim() + '\n';
    if (!/export\s+default\s+(async\s+)?function|export\s+default\s+async\s*\(/.test(body)) throw new Error('Mã chưa đúng dạng: thiếu "export default async function". Hãy đưa file hướng dẫn cho AI rồi nhờ viết lại.');
    const file = (safe(name || parseHeader('', body).name) || 'kich-ban').replace(/ +/g, '-').toLowerCase() + '.mjs';
    if (existsSync(join(this.dir, file)) && !overwrite) throw new Error(`Đã có kịch bản ${file}. Đổi tên khác, hoặc chọn ghi đè.`);
    writeFileSync(join(this.dir, file), body); this.onChange(); return file;
  }
  current() { return this.#run; }
  busy() { return !!this.#run && this.#run.endedAt === null; }

  run(file: string, ids: string[], input: Record<string, string>, o: RunOptions = {}): RunInfo {
    if (this.busy()) throw new Error('Đang chạy một kịch bản khác. Hãy chờ xong hoặc bấm Dừng.');
    const script = this.path(file); if (!ids.length) throw new Error('Hãy chọn ít nhất một hồ sơ');
    const profiles = ids.map((id) => this.svc.store.profile(id)), parallel = Math.min(Math.max(Math.trunc(o.parallel ?? 3) || 1, 1), 10), stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19).replace(/[T:]/g, '-');
    const outDir = join(this.dataDir, 'automation', file.replace(/\.mjs$/i, ''), stamp); mkdirSync(outDir, { recursive: true });
    const run: RunInfo = { script: file, startedAt: Date.now(), endedAt: null, outDir, items: profiles.map((p) => ({ id: p.id, name: p.name, state: 'waiting', logs: [], result: '', error: '' })) };
    this.#run = run; this.#stopped = false; this.onChange();
    const note = (it: RunItem, line: string) => { it.logs.push(line); if (it.logs.length > 200) it.logs.shift(); try { appendFileSync(join(outDir, 'nhat-ky.txt'), `${new Date().toLocaleTimeString('vi-VN')} [${it.name}] ${line}\n`); } catch { /* ổ đầy: vẫn chạy tiếp */ } this.onChange(); };
    const one = (it: RunItem, index: number) => this.exec({ script, profile: profiles[index]!, input, outDir, index, total: profiles.length, it, note: (line) => note(it, line), children: this.#children, stopped: () => this.#stopped, closeAfter: o.closeAfter, timeoutMin: o.timeoutMin });
    const queue = run.items.map((it, i) => [it, i] as const);
    void Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, async (_, w) => { await new Promise((r) => setTimeout(r, w * 1500)); for (let job; !this.#stopped && (job = queue.shift()); ) await one(job[0], job[1]); })).then(() => {
      for (const it of run.items) if (it.state === 'waiting') it.state = 'stopped';
      const rows = run.items.map((it) => { let result: unknown = it.result; try { result = it.result ? JSON.parse(it.result) : null; } catch { /* để nguyên chữ */ } return { profile: it.name, state: it.state, error: it.error, result }; });
      try { writeFileSync(join(outDir, 'ket-qua.json'), JSON.stringify(rows, null, 1)); } catch { /* ổ đầy */ }
      run.endedAt = Date.now(); this.onChange();
    });
    return run;
  }
  /** Mở một hồ sơ, chạy kịch bản trên nó rồi đóng. Không ném lỗi: kết quả nằm trong it. Trả về true nếu kịch bản đã bắt đầu chạy (khi đó chạy lại có thể làm trùng việc). */
  async exec(x: ExecJob): Promise<boolean> {
      const { script, profile: p, input, outDir, index, it, note } = x; let opened = false, began = false;
      // Việc Muse: mở hồ sơ với một tab trống và xong thì không để lại tab, để máy khỏi tải lại cả đống tab cũ.
      const freshTabs = [MUSE_FILE, MUSE_CHROME_FILE].includes(basename(script));
      try {
        it.state = 'starting'; this.onChange();
        let ws = this.svc.session(p.id)?.wsEndpoint ?? null;
        if (!ws) {
          if (this.svc.states()[p.id]) throw new Error('Hồ sơ đang mở bằng tay. Hãy đóng nó lại để kịch bản tự mở.');
          const r = await this.svc.start(p.id, { automation: true, freshTabs }); opened = true; ws = r.wsEndpoint; for (const w of r.warnings) note('Lưu ý: ' + w);
        }
        if (x.stopped()) throw new Error('Đã dừng');
        it.state = 'running'; began = true; this.onChange();
        await new Promise<void>((ok, fail) => {
          const arg = Buffer.from(JSON.stringify({ script, ws, profile: { id: p.id, name: p.name, folder: p.folder, tags: p.tags, notes: p.notes, phone: p.phone }, input, outDir, index, total: x.total })).toString('base64');
          const c = this.fork(arg); x.children.add(c); let settled = false;
          const timer = setTimeout(() => { it.error = `Quá ${x.timeoutMin ?? 30} phút nên bị dừng`; c.kill(); }, (x.timeoutMin ?? 30) * 6e4);
          c.onMessage((m) => { if (typeof m?.log === 'string') note(m.log); else if (typeof m?.draft === 'string') x.draft?.(m.draft); else if (typeof m?.done === 'string') { it.result = m.done; settled = true; } else if (typeof m?.error === 'string') it.error = m.error; });
          /* Tin báo kết quả có thể tới sau sự kiện thoát vài mili giây (đã gặp khi chạy 2 hồ sơ cùng lúc): thoát êm mà chưa có kết quả thì chờ thêm một nhịp rồi mới kết luận. */
          c.onExit((code) => { clearTimeout(timer); x.children.delete(c); const end = () => { const mark = join(outDir, `.xong-${index}.json`); if (!settled && !it.error && !x.stopped()) try { const m = JSON.parse(readFileSync(mark, 'utf8')); if (typeof m?.done === 'string') { it.result = m.done; settled = true; } else if (typeof m?.error === 'string') it.error = m.error; } catch { /* không có file: kịch bản thoát thật */ } try { rmSync(mark, { force: true }); } catch { /* kệ */ } if (settled && !it.error) ok(); else fail(new Error(it.error || (x.stopped() ? 'Đã dừng' : `Kịch bản thoát giữa chừng (mã ${code})`))); };
            if (code === 0 && !settled && !it.error && !x.stopped()) setTimeout(end, 800); else end(); });
        });
        it.state = 'done'; note('Xong' + (it.result ? ': ' + it.result.slice(0, 300) : ''));
      } catch (e) { it.error = (e as Error).message; it.state = x.stopped() ? 'stopped' : 'error'; note('Lỗi: ' + it.error); }
      finally { if (opened && x.closeAfter !== false) { await this.svc.stop(p.id).catch(() => {}); if (freshTabs && it.state === 'done') this.svc.dropTabs(p.id); } this.onChange(); }
      return began;
  }
  stop() { this.#stopped = true; for (const c of this.#children) c.kill(); this.onChange(); }
  async done() { while (this.busy()) await new Promise((r) => setTimeout(r, 100)); return this.#run!; }
}
