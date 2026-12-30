import assert from 'node:assert/strict'; import { fork } from 'node:child_process'; import { createServer } from 'node:http'; import type { AddressInfo } from 'node:net'; import { resolve } from 'node:path'; import { test } from 'node:test'; import vm from 'node:vm';
import { Auto, type Child, type ExecJob } from '../src/core/auto.ts'; import { Scheduler, windowAt, type ScheduleEdit } from '../src/core/schedule.ts'; import { appsScript, SHEET_URL, syncSheet } from '../src/core/sheet.ts'; import { site, tempService } from './helpers.ts';
const ALL = [0, 1, 2, 3, 4, 5, 6], at = (h: number, m = 0, d = 30) => new Date(2026, 11, d, h, m).getTime(), wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 40000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('chờ quá lâu'); await wait(50); } };
const forkRunner = (arg: string): Child => { const c = fork(resolve(process.env.RUNNER ?? 'src/runner.ts'), [arg], { stdio: 'ignore' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; };

/** Bộ lịch thật, chỉ thay phần mở trình duyệt bằng đồ giả để điều khiển được giờ và kết quả. */
function rig(sync?: typeof syncSheet) {
  const t = tempService([]), open = new Map<string, (end: 'ok' | 'chua-chay' | 'do-dang') => void>(), log: string[] = []; let now = at(9);
  const auto = new Auto(t.svc, t.dir, () => { throw new Error('không dùng'); }); (t.svc as any).states = () => Object.fromEntries([...open.keys()].map((k) => [k, 'running']));
  auto.exec = async (x: ExecJob) => { log.push(x.profile.name); const r = await new Promise<string>((ok) => open.set(x.profile.id, ok)); open.delete(x.profile.id); if (r === 'ok') { x.it.state = 'done'; x.it.result = 'kq'; return true; } x.it.state = 'error'; x.it.error = r; return r === 'do-dang'; };
  const make = () => new Scheduler(t.svc, auto, { now: () => now, sync });
  const edit = (o: Partial<ScheduleEdit>): ScheduleEdit => ({ name: 'L', script: 'mau-lay-tieu-de.mjs', profiles: [], input: {}, from: '08:00', to: '11:00', days: ALL, everyMin: 0, timeoutMin: 30, enabled: true, ...o });
  const profile = (name: string, host = '') => t.svc.store.createProfile({ name, proxyId: host ? t.svc.store.addProxy({ kind: 'http', host, port: 80, username: 'u', password: 'p' }) : null }).id;
  return { t, auto, make, edit, profile, open, log, set: (n: number) => { now = n; }, end: async (id: string, how: 'ok' | 'chua-chay' | 'do-dang' = 'ok') => { open.get(id)!(how); await wait(); }, state: (s: Scheduler) => Object.fromEntries(s.jobs().map((j) => [t.svc.store.profile(j.profileId).name, j.state])) };
}

test('khung giờ: trong ngày, qua đêm, đúng thứ, cả ngày', () => {
  assert.equal(windowAt('08:00', '11:00', ALL, at(7, 59)), null); assert.ok(windowAt('08:00', '11:00', ALL, at(8))); assert.equal(windowAt('08:00', '11:00', ALL, at(11)), null);
  assert.equal(windowAt('22:00', '02:00', ALL, at(1))!.date, '2026-12-29'); assert.equal(windowAt('22:00', '02:00', ALL, at(23))!.date, '2026-12-30'); assert.equal(windowAt('22:00', '02:00', ALL, at(3)), null);
  assert.equal(windowAt('22:00', '02:00', [3], at(1)), null, '30/12/2026 là thứ Tư: 1 giờ sáng thuộc khung của thứ Ba'); assert.ok(windowAt('22:00', '02:00', [2], at(1))); assert.ok(windowAt('00:00', '00:00', ALL, at(15)));
  assert.throws(() => windowAt('25:00', '08:00', ALL, at(1)), /Giờ không hợp lệ/);
});
test('mỗi khung chạy một lần, giới hạn số mở, khởi động lại không chạy lặp, hôm sau chạy tiếp, hết giờ thì bỏ lỡ', async () => {
  const r = rig(); try {
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => r.profile(n, `p${i}.test`)); let s = r.make(); s.setLimits({ maxOpen: 2, maxNord: 2, shareIp: false }); s.save(r.edit({ profiles: ids }));
    r.set(at(7)); s.tick(); assert.equal(s.jobs().length, 0, 'chưa tới giờ'); r.set(at(8));
    s.tick(); assert.deepEqual(r.log, ['A'], 'mỗi nhịp mở một hồ sơ'); s.tick(); s.tick(); s.tick(); assert.deepEqual(r.log, ['A', 'B'], 'không quá 2 cùng lúc');
    await r.end(ids[0]!); s.tick(); assert.deepEqual(r.log, ['A', 'B', 'C']); await r.end(ids[1]!); await r.end(ids[2]!);
    s = r.make(); r.set(at(11)); s.tick(); assert.deepEqual(r.state(s), { A: 'done', B: 'done', C: 'done', D: 'missed' }); assert.equal(r.log.length, 3);
    r.set(at(8, 0, 31)); s = r.make(); s.tick(); assert.deepEqual(r.log.slice(3), ['A']); await r.end(ids[0]!); s = r.make(); r.set(at(8, 5, 31)); s.tick(); assert.deepEqual(r.log.slice(3), ['A', 'B'], 'A không chạy lại'); await r.end(ids[1]!);
  } finally { r.open.clear(); await r.t.dispose(); }
});
test('NordVPN không vượt số chỗ, hồ sơ chung IP chờ nhau, hồ sơ mở tay cũng được đếm', async () => {
  const r = rig(); try {
    const n = [1, 2, 3].map((i) => r.profile('N' + i, `us${i}.proxy.nordvpn.com`)), same = [r.profile('X', 'cung.test'), r.profile('Y', 'cung.test')], s = r.make(); s.setLimits({ maxOpen: 9, maxNord: 2, shareIp: false });
    r.open.set(n[0]!, () => {}); /* mở bằng tay */ s.save(r.edit({ profiles: [n[1]!, n[2]!, ...same] })); for (let i = 0; i < 6; i++) s.tick();
    assert.deepEqual(r.log, ['N2', 'X']); const note = Object.fromEntries(s.jobs().map((j) => [r.t.svc.store.profile(j.profileId).name, j.note])); assert.match(note.N3!, /Chờ chỗ NordVPN/); assert.match(note.Y!, /Chờ "X" đóng vì chung IP/);
    r.open.delete(n[0]!); s.tick(); await r.end(same[0]!); s.tick(); assert.deepEqual(r.log, ['N2', 'X', 'N3', 'Y']); for (const i of [n[1]!, n[2]!, same[1]!]) await r.end(i);
    const home = [r.profile('H1'), r.profile('H2')]; s.runNow(s.save(r.edit({ name: 'nhà', profiles: home, enabled: false })).id); s.tick(); s.tick(); assert.deepEqual(r.log.slice(4), ['H1'], 'không proxy là chung IP nhà'); s.setLimits({ maxOpen: 9, maxNord: 2, shareIp: true }); s.tick(); assert.deepEqual(r.log.slice(4), ['H1', 'H2']); for (const i of home) await r.end(i);
  } finally { r.open.clear(); await r.t.dispose(); }
});
test('lỗi trước khi chạy thì thử lại tối đa 3 lần; chạy dở thì cần xem lại; tạm dừng; lặp lại; app tắt ngang', async () => {
  const r = rig(); try {
    const [a, b] = [r.profile('A', 'a.test'), r.profile('B', 'b.test')], s = r.make(), id = s.save(r.edit({ profiles: [a, b] })).id; let m = at(9); s.tick(); s.tick(); await r.end(b, 'do-dang'); assert.equal(r.state(s).B, 'review');
    for (let i = 1; i < 3; i++) { await r.end(a, 'chua-chay'); assert.equal(r.state(s).A, 'waiting'); s.tick(); assert.equal(r.open.size, 0, 'phải chờ 2 phút'); r.set((m += 121e3)); s.tick(); assert.equal(r.open.size, 1); } await r.end(a, 'chua-chay'); assert.equal(r.state(s).A, 'error'); s.tick(); assert.deepEqual(r.log, ['A', 'B', 'A', 'A']);
    s.remove(id); r.set(at(8, 0, 31)); s.setPaused(true); s.save(r.edit({ profiles: [a], everyMin: 30 })); s.tick(); assert.equal(r.log.length, 4, 'tạm dừng'); s.setPaused(false); s.tick(); await r.end(a); s.tick(); assert.equal(r.log.length, 5); r.set(at(8, 31, 31)); s.tick(); assert.equal(r.log.length, 6, 'lượt sau 30 phút');
    const s2 = r.make(); assert.ok(s2.jobs().some((j) => j.state === 'review' && /App bị tắt/.test(j.note))); r.open.clear(); s2.tick(); assert.equal(r.log.length, 6, 'không tự chạy lại');
    assert.throws(() => s.save(r.edit({ profiles: [] })), /ít nhất một hồ sơ/); assert.throws(() => s.save(r.edit({ profiles: [a], everyMin: 2 })), /từ 5 phút/); assert.throws(() => s.save(r.edit({ profiles: [a], script: 'khong.mjs' })), /Không có kịch bản/);
  } finally { r.open.clear(); await r.t.dispose(); }
});

/** Chạy đúng đoạn Apps Script mà người dùng dán vào bảng tính, trên một bảng tính giả. */
async function fakeSheet(key: string) {
  const g: string[][] = []; let sheet: any = null, uid = 0; const cell = (r: number, c: number) => (g[r - 1] ??= [])[c - 1] ?? '';
  const range = (r: number, c: number, h = 1, w = 1) => { const x: any = { setValues: (v: string[][]) => { v.forEach((row, i) => row.forEach((s, j) => { (g[r - 1 + i] ??= [])[c - 1 + j] = String(s).replace(/^'/, ''); })); return x; }, setValue: (v: string) => x.setValues([[v]]), setNumberFormat: () => x, setFontWeight: () => x, getDisplayValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cell(r + i, c + j))) }; return x; };
  const ctx: any = vm.createContext({ SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, insertSheet: () => (sheet = { getRange: range, getMaxRows: () => 1000, setFrozenRows() {}, getLastRow: () => g.length }) }) }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s: string) => ({ setMimeType: () => s }) }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, Utilities: { getUuid: () => 'ma-' + ++uid } });
  vm.runInContext(appsScript(key), ctx);
  // Google trả lời POST bằng một lần chuyển hướng sang địa chỉ khác rồi mới có nội dung.
  let last = ''; const srv = createServer(async (q, res) => { if (q.method === 'GET') return res.end(last); let b = ''; for await (const c of q) b += c; last = ctx.doPost({ postData: { contents: b } }); res.writeHead(302, { location: '/kq' }).end(); }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  return { g, url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/exec`, add: (...r: string[]) => { g.push(['', ...r]); return g.length - 1; }, close: () => { srv.closeAllConnections(); srv.close(); } };
}
test('Google Sheet: nhận việc, ghi trạng thái, báo dòng sai, xóa trạng thái thì chạy lại, mất mạng thì ghi bù', async () => {
  let down = false; const r = rig((u, k, up) => { if (down) throw new Error('mất mạng'); return syncSheet(u, k, up); }); let f: Awaited<ReturnType<typeof fakeSheet>> | null = null; try {
    const a = r.profile('Shop 1', 'a.test'), b = r.profile('Shop 2', 'b.test'), s = r.make(), key = s.sheetScript().match(/KEY = '([\w-]+)'/)![1]!; assert.equal(s.sheetScript(), appsScript(key), 'khóa giữ nguyên giữa các lần chép'); f = await fakeSheet(key); await s.setSheet(f.url); assert.deepEqual(f.g[0]!.slice(1, 4), ['Hồ sơ', 'Kịch bản', 'Việc']);
    const i1 = f.add('shop 1', 'mau-lay-tieu-de', 'Viết bài', '', ''), i2 = f.add('Shop 2', 'Mẫu: lấy tiêu đề trang', 'x', '14:00', '15:00'), i3 = f.add('Không có', 'mau-lay-tieu-de', '', '', ''), i4 = f.add('Shop 1', 'la', '', '', '');
    await s.sync(); assert.match(f.g[i3]![9]!, /Không có hồ sơ tên/); assert.match(f.g[i4]![9]!, /Không có kịch bản/); await s.sync(); assert.equal(f.g[i1]![6], 'Đã nhận'); assert.equal(f.g[i2]![6], 'Đã nhận');
    s.tick(); s.tick(); assert.deepEqual(r.log, ['Shop 1'], 'Shop 2 chưa tới giờ'); assert.equal(JSON.parse(s.jobs().find((j) => j.profileId === a)!.input).viec, 'Viết bài'); await s.sync(); assert.equal(f.g[i1]![6], 'Đang chạy');
    down = true; await r.end(a); await assert.rejects(s.sync(), /mất mạng/); assert.equal(s.sheetError, 'mất mạng'); down = false; await s.sync(); assert.equal(f.g[i1]![6], 'Đã xong'); assert.equal(f.g[i1]![9], 'kq'); assert.equal(f.g[i1]![7], '2026-12-30 09:00');
    r.set(at(14, 1)); s.tick(); await r.end(b, 'do-dang'); await s.sync(); assert.equal(f.g[i2]![6], 'Cần xem lại');
    f.g[i1]![6] = ''; await s.sync(); s.tick(); assert.deepEqual(r.log, ['Shop 1', 'Shop 2', 'Shop 1']); await r.end(a); await s.sync(); await s.sync(); assert.equal(f.g[i1]![6], 'Đã xong'); assert.equal(r.log.length, 3);
    f.g.push([f.g[i1]![0]!, 'Shop 2', 'mau-lay-tieu-de', 'chép dòng', '', '', '']); await s.sync(); assert.notEqual(f.g.at(-1)![0], f.g[i1]![0], 'dòng chép phải có mã mới'); s.tick(); assert.equal(r.log.at(-1), 'Shop 2'); await r.end(b);
    await assert.rejects(syncSheet(f.url, 'sai', []), /Sai khóa/); assert.ok(SHEET_URL.test('https://script.google.com/macros/s/AKfy_c-1/exec')); assert.ok(!SHEET_URL.test('https://script.google.com.evil.test/macros/s/a/exec'));
  } finally { r.open.clear(); f?.close(); await wait(700); await r.t.dispose(); }
});
test('trình duyệt thật: lịch mở lần lượt 3 hồ sơ, chạy kịch bản, đóng hết', { timeout: 120000 }, async () => {
  const web = await site(), t = tempService([web.url + '/geo']); const auto = new Auto(t.svc, t.dir, forkRunner), s = new Scheduler(t.svc, auto); try {
    auto.saveScript('that', `export default async function ({ page, profile, input, log }) { await page.goto('${web.url}/x'); log('vào rồi'); if (profile.name === 'C') throw new Error('hỏng giữa chừng'); return { ten: profile.name, viec: input.viec }; }`);
    const ids = ['A', 'B', 'C'].map((name) => t.svc.store.createProfile({ name, engine: t.svc.defaultEngine() }).id); let most = 0; s.onChange = () => { most = Math.max(most, Object.keys(t.svc.states()).length); };
    s.setLimits({ maxOpen: 2, maxNord: 2, shareIp: true }); s.save({ name: 'x', script: 'that.mjs', profiles: ids, input: { viec: 'v' }, from: '00:00', to: '00:00', days: ALL, everyMin: 0, timeoutMin: 2, enabled: true });
    const timer = setInterval(() => s.tick(), 300); try { await until(() => { const c = s.counts(); return c.done + c.review + c.error === 3; }, 100000); } finally { clearInterval(timer); }
    const by = Object.fromEntries(s.jobs().map((j) => [t.svc.store.profile(j.profileId).name, j])); assert.deepEqual(JSON.parse(by.A!.note), { ten: 'A', viec: 'v' }); assert.equal(by.B!.state, 'done', by.B!.note); assert.equal(by.C!.state, 'review'); assert.match(by.C!.note, /hỏng giữa chừng/); assert.equal(most, 2); assert.deepEqual(t.svc.states(), {});
  } finally { await s.close(); await t.dispose(); web.close(); }
});
