import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { CdpPipe } from './cdp.ts';
import { engineArgs } from './identity.ts';
import { startRelay, type Relay } from './proxy.ts';
import type { Geo, Profile, ProxyInput } from './types.ts';

export interface Session { child: ChildProcess; cdp: CdpPipe; relay: Relay | null; exited: Promise<void>; wsEndpoint: string | null; startedAt: number }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Không mượn Widevine của Chrome nữa. Lõi tự build không có chữ ký của Google nên Widevine chạy ở chế độ "máy chủ chưa xác thực":
// yêu cầu giấy phép dài 1710 byte thay vì 2 byte như Chrome thật, và Fingerprint.com gắn cờ anti-detect 6/6 lần (xem docs/KIEM-TRA.md).
// Không có Widevine thì trang đó sạch. Hồ sơ cũ còn liên kết thì gỡ khi mở; chỉ gỡ liên kết, không đụng tới thư mục của Chrome.
function unlinkWidevine(dir: string) {
  const at = join(dir, 'WidevineCdm');
  try { for (const v of readdirSync(at)) if (lstatSync(join(at, v)).isSymbolicLink()) rmSync(join(at, v)); rmdirSync(at); } catch { /* không có liên kết, hoặc thư mục có thứ khác: để yên */ }
}

/** Chromium giữ khóa file 'lockfile' khi đang chạy, kể cả khi app quản lý đã tắt. */
export function dirInUse(dir: string): boolean {
  const f = join(dir, 'lockfile');
  if (!existsSync(f)) return false;
  try { unlinkSync(f); return false; } catch { return true; }
}

/** Bỏ danh sách tab của phiên trước, để lần mở sau bắt đầu bằng một tab trống. Cookie, đăng nhập và lịch sử giữ nguyên. Chỉ gọi khi trình duyệt đã tắt. */
export function dropTabs(dir: string): void {
  const d = join(dir, 'Default', 'Sessions'); if (dirInUse(dir) || !existsSync(d)) return;
  for (const f of readdirSync(d)) if (/^Session_\d+$/.test(f)) try { rmSync(join(d, f), { force: true }); } catch { /* còn bị giữ: lần sau xóa tiếp */ }
}
export async function launch(o: { exe: string; dir: string; profile: Profile; geo: Geo | null; proxy: ProxyInput | null; relay?: Relay | null; headless?: boolean; debugPort?: boolean; fontsDir?: string; rtcIp?: boolean; freshTabs?: boolean }): Promise<Session> {
  if (dirInUse(o.dir)) throw new Error('Hồ sơ này đang mở ở một cửa sổ khác');
  mkdirSync(join(o.dir, 'Default'), { recursive: true }); if (o.freshTabs) dropTabs(o.dir);
  const prefs = join(o.dir, 'Default', 'Preferences');
  try { const p = existsSync(prefs) ? JSON.parse(readFileSync(prefs, 'utf8')) : {}; p.profile = { ...p.profile, name: o.profile.name }; p.translate = { enabled: true, ...p.translate }; /* Chrome trên Android không có trình xem PDF: navigator.plugins rỗng */ if (o.profile.phone) { p.plugins = { ...p.plugins, always_open_pdf_externally: true }; /* phông mặc định của Android thay cho Times New Roman, Arial, Consolas */ if (o.fontsDir) { const f = { standard: 'Times New Roman' /* như Chrome trên Android: tên mặc định là Times New Roman, bảng tên thay thế đưa về Noto Serif */, sansserif: 'Roboto', serif: 'Noto Serif', fixed: 'Droid Sans Mono', cursive: 'Dancing Script', fantasy: 'Noto Serif' }; p.webkit = { ...p.webkit, webprefs: { ...p.webkit?.webprefs, fonts: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { Zyyy: v }])) } }; } } writeFileSync(prefs, JSON.stringify(p)); } catch { /* tên hiển thị không quan trọng bằng việc mở được hồ sơ */ }
  unlinkWidevine(o.dir);
  const relay = o.relay !== undefined ? o.relay : o.proxy ? await startRelay(o.proxy) : null;
  const args = [...engineArgs(o.profile, o.geo, o.dir, relay?.port ?? null, o.fontsDir, o.rtcIp, relay?.udpPort), '--remote-debugging-pipe'];
  if (o.headless) args.push('--headless=new');
  const portFile = join(o.dir, 'DevToolsActivePort'); rmSync(portFile, { force: true });
  if (o.debugPort) args.push('--remote-debugging-port=0');
  if (!o.headless && o.profile.startUrl && !existsSync(join(o.dir, 'Default', 'Sessions'))) args.push(o.profile.startUrl);
  const child = spawn(o.exe, args, { cwd: dirname(o.exe), stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: false, env: { ...process.env, GOOGLE_API_KEY: 'x' } }); // có khóa (giả, không gửi đi đâu được vì lõi đã chặn tên miền Google) thì dịch vụ dịch mới được tính là có, như Chrome thật
  const exited = new Promise<void>((r) => { child.once('exit', () => r()); child.once('error', () => r()); }).then(async () => { await relay?.close().catch(() => {}); });
  const cdp = new CdpPipe(child.stdio[3] as Writable, child.stdio[4] as Readable);
  const session: Session = { child, cdp, relay, exited, wsEndpoint: null, startedAt: Date.now() };
  try {
    await cdp.send('Browser.getVersion', {}, undefined, 30_000);
    if (o.debugPort) for (let i = 0; i < 100 && !session.wsEndpoint; i++) { try { const [port, path] = readFileSync(portFile, 'utf8').split('\n'); if (path) session.wsEndpoint = `ws://127.0.0.1:${port}${path}`; } catch { /* chưa ghi */ } if (!session.wsEndpoint) await sleep(100); }
    if (o.debugPort && !session.wsEndpoint) throw new Error('Không mở được cổng tự động hóa');
  } catch (e) { await stop(session, 0); throw new Error('Không mở được trình duyệt: ' + (e as Error).message); }
  return session;
}

/** Đóng tử tế để cookie được ghi xuống đĩa; chỉ buộc tắt đúng tiến trình của hồ sơ này khi hết thời gian chờ. */
export async function stop(s: Session, graceMs = 10_000): Promise<void> {
  if (graceMs) { s.cdp.send('Browser.close').catch(() => {}); if (await Promise.race([s.exited.then(() => true), sleep(graceMs).then(() => false)])) return; }
  if (s.child.pid && s.child.exitCode === null) await new Promise<void>((r) => execFile('taskkill', ['/PID', String(s.child.pid), '/T', '/F'], { windowsHide: true }, () => r()));
  await Promise.race([s.exited, sleep(5000)]);
}
