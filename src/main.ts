import { Extensions } from './core/extensions.ts';
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, powerSaveBlocker, safeStorage, screen, session, shell, utilityProcess } from 'electron';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import GUIDE from '../docs/HUONG-DAN-AI.md';
import { startApi, type McpHost } from './core/api.ts';
import { Auto, type RunOptions } from './core/auto.ts';
import { compareVersions, PINNED, type EngineRelease } from './core/engine.ts';
import { Google } from './core/google.ts';
import { Hub } from './core/hub.ts';
import { refText } from './core/ref.ts';
import { Scheduler, type Limits, type ScheduleEdit, type TaskEdit } from './core/schedule.ts';
import { Service } from './core/service.ts';
import { vendorOf } from './core/gpus.ts';
// @ts-ignore lõi MCP viết bằng JavaScript thuần để tools/mcp.mjs chạy thẳng bằng Node
import { createMcp } from '../tools/mcp-core.mjs';
import { checkUpdate, keepArgs, stageUpdate, swapCommand, type AppRelease } from './core/update.ts'; import { spawn } from 'node:child_process';

// Dữ liệu nằm cạnh dự án khi chạy từ release/win-unpacked, vì ổ C có thể rất ít chỗ.
function dataDir(): string {
  if (process.env.ANTIDETECT_DATA) return resolve(process.env.ANTIDETECT_DATA);
  // Bản mang đi: có thư mục data cạnh Antidetect.exe thì mọi thứ nằm trong đó, không ghi gì ra ngoài.
  const portable = join(dirname(app.getPath('exe')), 'data');
  if (app.isPackaged && existsSync(portable)) return portable;
  const pointer = join(app.getPath('appData'), 'Antidetect', 'location.json');
  try { const d = JSON.parse(readFileSync(pointer, 'utf8')).dataDir; if (typeof d === 'string' && existsSync(d)) return d; } catch { /* lần chạy đầu */ }
  const exeDir = dirname(app.getPath('exe')), m = exeDir.match(/^(.*)[\\/]release[\\/]win-unpacked$/i);
  const d = !app.isPackaged ? join(app.getAppPath(), 'userdata') : m ? join(m[1]!, 'userdata') : join(app.getPath('appData'), 'Antidetect', 'data');
  mkdirSync(d, { recursive: true }); mkdirSync(dirname(pointer), { recursive: true }); if (app.isPackaged) writeFileSync(pointer, JSON.stringify({ dataDir: d }));
  return d;
}
/** Chỉ để thử giao diện ở bản phát triển; bản đóng gói luôn dùng Google thật. */
const FAKE_GOOGLE = !app.isPackaged && process.env.ANTIDETECT_FAKE_GOOGLE ? JSON.parse(process.env.ANTIDETECT_FAKE_GOOGLE) : null;
const DATA = dataDir(); mkdirSync(join(DATA, 'app'), { recursive: true }); app.setPath('userData', join(DATA, 'app'));
if (!app.requestSingleInstanceLock()) app.exit(0);

let mcp: McpHost | null = null;
let win: BrowserWindow | null = null, svc: Service, auto: Auto, sched: Scheduler, hub: Hub, exts: Extensions, api: Server | null = null, apiError = '', installing: { version: string; ratio: number } | null = null, quitting = false;
const push = (() => { let t: NodeJS.Timeout | null = null; return () => { t ??= setTimeout(() => { t = null; win?.webContents.send('changed'); }, 60); }; })();

async function setApi(on: boolean) {
  if (api) { api.closeAllConnections(); await new Promise((r) => api!.close(r)); api = null; await mcp?.close().catch(() => {}); mcp = null; }
  apiError = ''; svc.store.setSetting('api', on ? '1' : '');
  if (on) try { if (!svc.store.setting('apiToken')) svc.store.setSetting('apiToken', safeStorage.encryptString(randomBytes(24).toString('base64url')).toString('base64')); mcp = createMcp({ api: 'http://127.0.0.1:35111/v1', token, only: [], scripts: !!svc.store.setting('mcpScripts') }) as McpHost; api = await startApi(svc, 35111, token(), { auto, guide: GUIDE, mcp, sched }); } catch (e) { apiError = (e as Error).message; }
  // Máy chủ MCP (tools/mcp.mjs) đọc token từ file này qua ANTIDETECT_TOKEN_FILE. Tắt API thì xóa file.
  try { if (api) writeFileSync(join(DATA, 'api-token.txt'), token()); else rmSync(join(DATA, 'api-token.txt'), { force: true }); } catch { /* không ghi được thì MCP báo thiếu token */ }
  push();
}
const token = () => { const t = svc.store.setting('apiToken'); return t ? safeStorage.decryptString(Buffer.from(t, 'base64')) : ''; };
async function install(rel: EngineRelease) {
  if (installing) throw new Error('Đang tải lõi khác'); installing = { version: rel.version, ratio: 0 }; push();
  try { await svc.engines.install(rel, (ratio) => { installing!.ratio = ratio; push(); }); } finally { installing = null; push(); }
}
const open = async (name: string, ext: string[]) => { const r = await dialog.showOpenDialog(win!, { filters: [{ name, extensions: ext }], properties: ['openFile'] }); return r.canceled ? null : readFileSync(r.filePaths[0]!, 'utf8'); };
const save = async (defaultPath: string, text: string) => { const r = await dialog.showSaveDialog(win!, { defaultPath }); if (r.canceled || !r.filePath) return false; writeFileSync(r.filePath, text); return true; };
const safe = (s: string) => s.replace(/[^\p{L}\p{N} _-]/gu, '_').slice(0, 60);

let latest: EngineRelease | null = null;
// Cập nhật app: chỉ cho bản mang đi, nơi app và data cùng một thư mục mà app được phép ghi.
const APP_DIR = dirname(app.getPath('exe')), UPDATE_DIR = join(DATA, 'update'), PORTABLE = app.isPackaged && resolve(DATA) === resolve(APP_DIR, 'data');
let found: AppRelease | null = null, updating: { ratio: number } | null = null, updated: { ok: boolean; text: string } | null = null;
try { const r = JSON.parse(readFileSync(join(UPDATE_DIR, 'ket-qua.json'), 'utf8')); updated = r.ok ? { ok: true, text: `Đã cập nhật lên bản ${app.getVersion()}.` } : { ok: false, text: r.error === 'start' ? 'Bản mới không khởi động được nên app đã quay về bản cũ.' : `Chưa cập nhật được, app giữ nguyên bản cũ. Hãy đóng mọi cửa sổ đang mở trong thư mục app rồi thử lại. (${String(r.error).slice(0, 200)})` }; } catch { /* không có lần cập nhật nào vừa chạy */ }
const tidy = setTimeout(() => rmSync(UPDATE_DIR, { recursive: true, force: true, maxRetries: 3 }), 45_000).unref(); // dọn bản dự phòng sau khi app đã chạy ổn
async function installUpdate() {
  if (!PORTABLE) throw new Error('Bản này chạy từ thư mục mã nguồn nên không tự cập nhật. Đóng gói lại bằng npm run portable.');
  if (updating) throw new Error('Đang cập nhật'); if (!found) throw new Error('Hãy bấm Kiểm tra cập nhật trước');
  if (Object.keys(svc.states()).length || auto.busy() || sched.busy()) throw new Error('Hãy đóng hết hồ sơ và dừng kịch bản đang chạy trước khi cập nhật');
  updating = { ratio: 0 }; clearTimeout(tidy); push();
  try {
    const staged = await stageUpdate(found, UPDATE_DIR, (r) => { if (r - updating!.ratio > 0.01 || r === 1) { updating!.ratio = r; push(); } });
    if (Object.keys(svc.states()).length) throw new Error('Có hồ sơ vừa được mở. Đóng lại rồi bấm cập nhật lần nữa.');
    const c = swapCommand({ appDir: APP_DIR, staged, workDir: UPDATE_DIR, pid: process.pid, version: found.version, argLine: keepArgs(process.argv.slice(1)) });
    // Chỉ đóng app khi script đổi file đã thật sự chạy; không thì app đóng rồi nằm im, người dùng không biết vì sao.
    let failed = ''; const ch = spawn(c.detached.file, c.detached.args, c.detached.options); ch.once('error', (e) => { failed = e.message; }); ch.unref();
    for (let i = 0; i < 100 && !failed && !existsSync(join(UPDATE_DIR, 'bat-dau.txt')); i++) await new Promise((r) => setTimeout(r, 200));
    if (failed || !existsSync(join(UPDATE_DIR, 'bat-dau.txt'))) throw new Error('Không khởi động được bước thay bản mới' + (failed ? ` (${failed})` : '') + '. App giữ nguyên bản cũ.');
    app.quit();
  } catch (e) { updating = null; push(); throw e; }
}
const methods = {
  state: () => ({ profiles: svc.store.profiles(), trash: svc.store.profiles(true), proxies: svc.store.proxies(), nord: svc.nordSaved(), kiot: svc.kiotMap(), rtcIp: svc.rtcIp(), states: svc.states(), engines: svc.engines.installed(), pinned: PINNED.version, app: { version: app.getVersion(), portable: PORTABLE, found: found && { version: found.version, size: found.size, notes: found.notes }, updating, updated }, installing, exts: exts.list(), api: { on: !!api, error: apiError, port: 35111, mcpScripts: !!svc.store.setting('mcpScripts') }, dataDir: DATA, version: app.getVersion(), auto: { scripts: auto.list(), run: ((r) => r && { ...r, items: r.items.map((i) => ({ ...i, logs: i.logs.slice(-4), result: i.result.slice(0, 300) })) })(auto.current()) }, sched: { list: sched.list(), jobs: sched.jobs(100).map(({ id, key, scheduleId, sheetId, profileId, script, state, note, startedAt, endedAt, input, chat }) => ({ chat: sheetId ? chat : '', task: sheetId ? String(JSON.parse(input).viec ?? '').slice(0, 160) : '', id, scheduleId, sheet: !!sheetId, hub: key.startsWith('noi|'), profileId, script, state, note: note.slice(0, 300), startedAt, endedAt })), counts: sched.counts(), limits: sched.limits(), paused: sched.paused(), sheet: { on: sched.sheetOn(), google: (({ g }) => g ? { title: g.title, email: g.email } : null)(sched.sheet()), client: !!sched.google.client, waiting: sched.google.waiting, machine: sched.machine, error: sched.sheetError, at: sched.sheetAt, old: sched.sheetOld, dated: sched.dated(), part: sched.sheetPart }, drafts: sched.drafts(), hub: { on: hub.on(), url: hub.url(), error: hub.error, at: hub.at, machine: sched.machine } } }),
  create: (edit: any, count: number, proxyIds?: string[], nord?: string, kiot?: { key: string; region: string }): number | Promise<{ created: number }> | Promise<{ ip: string }> => { if (kiot) return svc.createKiot(edit, kiot.key, kiot.region); if (nord) return svc.createNord(edit, count, nord); if (!proxyIds?.length) return svc.create(edit, count).length; const ps = svc.create(edit, count); ps.forEach((p, i) => svc.update(p.id, { proxyId: proxyIds[i % proxyIds.length]! })); return ps.length; },
  update: async (id: string, edit: any, nord?: string, kiot?: { key: string; region: string }) => { if (kiot) return svc.updateKiot(id, edit, kiot.key, kiot.region); if (nord) return svc.updateNord(id, edit, nord); svc.update(id, edit); return { ip: '' }; }, spreadProxies: (ids: string[]) => svc.spreadProxies(ids), clone: (id: string) => { svc.clone(id); }, trash: (id: string) => svc.trash(id), restore: (id: string) => svc.restore(id),
  purge: async (ids: string[]) => { const r = await dialog.showMessageBox(win!, { type: 'warning', message: `Xóa hẳn ${ids.length} hồ sơ?`, detail: 'Cookie và dữ liệu đăng nhập sẽ mất và không khôi phục được.', buttons: ['Hủy', 'Xóa hẳn'], defaultId: 0, cancelId: 0 }); if (r.response === 1) for (const id of ids) svc.purge(id); },
  start: async (id: string) => { const { warnings, geo } = await svc.start(id); return { warnings, geo }; }, stop: (id: string) => svc.stop(id),
  check: async (id: string) => { const s = svc.session(id); if (!s) throw new Error('Hãy mở hồ sơ trước'); for (const url of ['https://abrahamjuliot.github.io/creepjs/', 'https://www.browserscan.net/', 'https://pixelscan.net/fingerprint-check', 'https://iphey.com/']) await s.cdp.send('Target.createTarget', { url }); },
  importProxies: (text: string, kind: any) => svc.importProxies(text, kind), addNord: (u: string, pw: string) => svc.addNord(u, pw), kiotSwitch: (id: string) => svc.kiotSwitch(id), nordCountries: () => svc.nordCountries(), nordSwitch: (id: string, code: string, lang: string) => svc.nordSwitch(id, code, lang || undefined), nordAssign: (ids: string[], code: string, lang: string, force: boolean) => svc.nordAssign(ids, code, { language: lang || undefined, force }), checkProxy: (id: string) => svc.checkProxy(id), deleteProxy: (id: string) => { svc.store.deleteProxy(id); push(); },
  exportCookies: async (id: string) => save(`cookie-${safe(svc.store.profile(id).name)}.json`, JSON.stringify(await svc.exportCookies(id), null, 1)),
  importCookies: async (id: string) => { const t = await open('Cookie', ['json', 'txt']); return t === null ? null : svc.importCookies(id, t); },
  exportBackup: async (ids: string[], pw: string) => save(`sao-luu-${new Date().toISOString().slice(0, 10)}.adbk`, await svc.exportBackup(ids, pw)),
  importBackup: async (pw: string) => { const t = await open('Sao lưu', ['adbk']); return t === null ? null : (await svc.importBackup(t, pw)).length; },
  installPinned: () => install(PINNED),
  checkUpdate: async () => { found = await checkUpdate(app.getVersion()); push(); return found ? { version: found.version, size: found.size } : null; }, installUpdate, seenUpdate: () => { updated = null; push(); },
  checkEngine: async () => { latest = await svc.engines.latest(); return { version: latest.version, newer: compareVersions(latest.version, svc.defaultEngine() || '0.0.0.0') > 0 }; }, installLatest: () => { if (!latest) throw new Error('Hãy kiểm tra bản mới trước'); return install(latest); },
  setRtcIp: (on: boolean) => svc.setRtcIp(on), setApi: (on: boolean) => setApi(on), setMcpScripts: async (on: boolean) => { svc.store.setSetting('mcpScripts', on ? '1' : ''); if (api) await setApi(true); else push(); },
  mcpConfig: () => { if (!api) throw new Error('Hãy bật API trước'); clipboard.writeText(JSON.stringify({ mcpServers: { antidetect: { serverUrl: 'http://127.0.0.1:35111/mcp', headers: { Authorization: 'Bearer ' + token() } } } }, null, 2)); }, apiToken: () => token(), openData: () => shell.openPath(DATA),
  // Tự động hóa: kịch bản .mjs trong thư mục scripts, mỗi hồ sơ chạy trong một tiến trình riêng.
  autoGuide: () => { clipboard.writeText(GUIDE); }, autoSave: (name: string, code: string, overwrite: boolean) => auto.saveScript(name, code, overwrite),
  autoRun: (file: string, ids: string[], input: Record<string, string>, o: RunOptions) => { auto.run(file, ids, input, o); }, autoStop: () => auto.stop(),
  autoOpen: (what: 'scripts' | 'out') => shell.openPath(what === 'out' && auto.current() ? auto.current()!.outDir : auto.dir),
  autoDelete: async (file: string) => { await shell.trashItem(auto.path(file)); push(); }, /* vào Thùng rác của Windows, còn lấy lại được */
  // Lịch: tự mở hồ sơ theo khung giờ hoặc theo Google Sheet.
  schedSave: (e: ScheduleEdit, id?: string) => { sched.save(e, id); }, schedDelete: (id: string) => sched.remove(id), schedNow: (id: string) => sched.runNow(id), schedPause: (on: boolean) => sched.setPaused(on), schedLimits: (l: Limits) => sched.setLimits(l), schedClear: () => sched.clearWaiting(),
  taskGive: (e: TaskEdit, now: boolean, id?: string) => sched.giveTask(e, now, id), taskRun: () => sched.runDrafts(), taskDelete: (id: string) => sched.removeDraft(id),
  copyIds: (ids: string[]) => { const all = new Map(svc.store.profiles().map((p) => [p.id, p])); clipboard.writeText(ids.flatMap((i) => all.get(i) ?? []).map(refText).join('\n')); },
  googleClient: async () => { const t = FAKE_GOOGLE ? FAKE_GOOGLE.file : await open('Mã ứng dụng Google', ['json']); if (t === null) return false; sched.setGoogleClient(t); return true; }, googleConnect: (pick: boolean) => sched.googleConnect(pick, (u) => (FAKE_GOOGLE ? void fetch(u) : shell.openExternal(u))), googleCancel: () => sched.google.cancel(), sheetOpen: () => { const g = sched.sheet().g; if (g) return shell.openExternal('https://docs.google.com/spreadsheets/d/' + g.id + '/edit'); },
  hubSet: (link: string) => hub.set(link), hubOpen: () => { const u = hub.url(); if (u) void shell.openExternal(u); },
  sheetScript: () => { clipboard.writeText(sched.sheetScript()); }, sheetSet: (url: string) => sched.setSheet(url), sheetSync: () => sched.sync(), schedOut: () => { const d = join(DATA, 'automation', 'lich'); mkdirSync(d, { recursive: true }); return shell.openPath(d); },
  // Tiện ích tải từ cửa hàng Chrome.
  extAdd: (link: string) => exts.add(link), extCheck: (id: string) => exts.check(id), extUpdate: (id: string, accept: boolean) => exts.update(id, accept), extAssign: (id: string, ids: string[]) => exts.assign(id, ids),
  extDelete: async (id: string) => { const x = exts.one(id), r = await dialog.showMessageBox(win!, { type: 'warning', message: `Xóa tiện ích ${x.name}?`, detail: `Tiện ích bị gỡ khỏi ${x.profiles} hồ sơ và thư mục của nó vào Thùng rác của Windows.`, buttons: ['Hủy', 'Xóa'], defaultId: 0, cancelId: 0 }); if (r.response === 1) { await shell.trashItem(exts.detach(id)); push(); } },
  pickFolder: async () => { const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
};
export type Methods = typeof methods;

app.whenReady().then(async () => {
  svc = new Service(DATA, { seal: (s) => safeStorage.encryptString(s).toString('base64'), open: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')) }, { onChange: push, phoneFonts: app.isPackaged ? join(process.resourcesPath, 'android-fonts') : join(app.getAppPath(), 'assets', 'android-fonts') });
  auto = new Auto(svc, DATA, (arg) => { const c = utilityProcess.fork(join(__dirname, 'runner.cjs'), [arg], { stdio: 'ignore', serviceName: 'Kịch bản Antidetect' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => { c.kill(); } }; }, push);
  exts = new Extensions(svc, DATA);
  // Có lịch đang bật thì giữ máy khỏi ngủ (màn hình vẫn tắt được); hết lịch thì thả ra.
  let awake = -1; const keepAwake = () => { const want = sched.active(); if (want && awake < 0) awake = powerSaveBlocker.start('prevent-app-suspension'); else if (!want && awake >= 0) { powerSaveBlocker.stop(awake); awake = -1; } };
  sched = new Scheduler(svc, auto, { google: FAKE_GOOGLE ? new Google(FAKE_GOOGLE) : undefined, onChange: () => { push(); keepAwake(); } }); hub = new Hub(svc, sched, () => { push(); keepAwake(); }); keepAwake();
  // Card khai trong hồ sơ mới phải cùng hãng với card thật, vì ảnh WebGL vẫn do card thật vẽ.
  { const d = screen.getPrimaryDisplay(); svc.store.display = { width: d.size.width, height: d.size.height, scale: d.scaleFactor }; } // màn hình thật: hồ sơ máy tính mới chỉ khai màn hình không lớn hơn nó
  app.getGPUInfo('basic').then((i: any) => { const d = (i.gpuDevice ?? []).find((x: any) => x.active) ?? i.gpuDevice?.[0]; svc.store.gpuVendor = vendorOf(d?.vendorId ?? 0); }).catch(() => {});
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(p === 'clipboard-sanitized-write'));
  const page = pathToFileURL(join(import.meta.dirname ?? __dirname, 'index.html')).href;
  ipcMain.handle('call', async (e, name: string, args: unknown[]) => {
    if (e.senderFrame?.url !== page || !Object.hasOwn(methods, name)) throw new Error('Yêu cầu không hợp lệ');
    try { return { ok: await (methods as any)[name](...args) }; } catch (err) { return { error: (err as Error).message }; }
  });
  win = new BrowserWindow({ width: 1240, height: 780, minWidth: 900, minHeight: 560, show: false, title: 'Antidetect', webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.on('will-navigate', (e) => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => win!.show()); win.on('closed', () => { win = null; }); await win.loadURL(page);
  if (svc.store.setting('api')) await setApi(true);
  sched.start(); hub.start();
});
app.on('second-instance', () => { win?.restore(); win?.focus(); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => { if (quitting || !svc) return; e.preventDefault(); quitting = true; auto?.stop(); Promise.resolve(hub?.close()).then(() => sched?.close()).then(() => svc.stopAll()).finally(() => { svc.close(); app.quit(); }); });
