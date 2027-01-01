// Chạy một kịch bản của người dùng trên một hồ sơ đã mở. Là tiến trình riêng: kịch bản treo hay lỗi không kéo app theo, và Dừng chỉ cần tắt tiến trình này.
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

interface Job { script: string; ws: string; profile: { id: string; name: string; folder: string; tags: string; notes: string; phone: string }; input: Record<string, string>; outDir: string; index: number; total: number }
const job: Job = JSON.parse(Buffer.from(process.argv[2]!, 'base64').toString('utf8'));
const port = (process as any).parentPort, send = (m: unknown) => { if (port) port.postMessage(m); else process.send?.(m); };
/* Tin cuối (kết quả hoặc lỗi) phải tới nơi trước khi tiến trình thoát: ghi thêm ra file để app đọc nếu tin bị rơi (đã gặp khi chạy 10 hồ sơ cùng lúc), rồi chờ đường truyền nhận xong. */
const last = (m: unknown) => new Promise<void>((ok) => { try { mkdirSync(job.outDir, { recursive: true }); writeFileSync(join(job.outDir, `.xong-${job.index}.json`), JSON.stringify(m)); } catch { /* ổ đầy: vẫn còn đường tin nhắn */ } if (port) { port.postMessage(m); ok(); } else if (process.send) process.send(m, () => ok()); else ok(); setTimeout(ok, 2000); });
const text = (v: unknown) => (typeof v === 'string' ? v : v instanceof Error ? v.message : JSON.stringify(v));
const safe = (s: string) => s.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 80);
const cell = (v: unknown) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s; };
function csv(rows: Record<string, unknown>[]) { const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))]; return '\ufeff' + [keys.map(cell).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n') + '\r\n'; }
/* Ghi một file kết quả vào thư mục của lần chạy, tên file có kèm tên hồ sơ. Mảng object + đuôi .csv thì ra bảng mở được bằng Excel. */
function save(name: string, data: unknown): string {
  mkdirSync(job.outDir, { recursive: true }); const file = join(job.outDir, `${safe(job.profile.name)}-${safe(String(name))}`);
  const body = typeof data === 'string' || Buffer.isBuffer(data) || data instanceof Uint8Array ? data : /\.csv$/i.test(name) && Array.isArray(data) ? csv(data as Record<string, unknown>[]) : JSON.stringify(data, null, 1);
  writeFileSync(file, body as string); send({ log: 'Đã lưu ' + file }); return file;
}
async function main() {
  const mod = await import(pathToFileURL(job.script).href + '?v=' + statSync(job.script).mtimeMs);
  if (typeof mod.default !== 'function') throw new Error('Kịch bản phải có "export default async function ({ page, ... }) { ... }"');
  const browser = await chromium.connectOverCDP(job.ws), context = browser.contexts()[0]!, page = context.pages().find((p) => !p.url().startsWith('devtools://')) ?? (await context.newPage());
  page.setDefaultTimeout(30000);
  try {
    const result = await mod.default({ page, context, profile: job.profile, input: job.input, index: job.index, total: job.total, outDir: job.outDir, save,
      log: (...a: unknown[]) => send({ log: a.map(text).join(' ').slice(0, 2000) }), sleep: (ms: number) => new Promise((r) => setTimeout(r, ms)), report: (t: unknown) => send({ draft: text(t).slice(0, 8000) }) });
    let out = ''; try { out = result === undefined ? '' : JSON.stringify(result); } catch { out = String(result); }
    await last({ done: out.slice(0, 200000) });
  } finally { await browser.close().catch(() => {}); /* chỉ ngắt điều khiển, không đóng trình duyệt */ }
}
process.on('unhandledRejection', (e) => send({ log: 'Lỗi chưa bắt: ' + text(e) }));
main().then(() => 0, async (e) => { await last({ error: String((e as Error)?.stack ?? e).split('\n').slice(0, 6).join('\n') }); return 1; }).then((code) => setTimeout(() => process.exit(code), 150));
