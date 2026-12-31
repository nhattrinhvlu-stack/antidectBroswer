import assert from 'node:assert/strict'; import { findProfiles, refText } from '../src/core/ref.ts';
import { fork } from 'node:child_process'; import { createServer } from 'node:http'; import type { AddressInfo } from 'node:net'; import { resolve } from 'node:path'; import { test } from 'node:test'; import vm from 'node:vm';
import { Auto, type Child, type ExecJob } from '../src/core/auto.ts'; import { nextWindow, Scheduler, windowAt, type ScheduleEdit } from '../src/core/schedule.ts'; import { appsScript, SHEET_URL, syncSheet } from '../src/core/sheet.ts'; import { parseWhen } from '../src/core/when.ts'; import { site, tempService } from './helpers.ts';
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
async function fakeSheet(key: string, old?: string[][]) {
  let first: (() => any) | null = null;
  let uid = 0, writes = 0; const tabs: Record<string, { g: string[][]; api: any }> = {};
  const tab = (name: string, g: string[][] = []) => {
    const cell = (r: number, c: number) => (g[r - 1] ??= [])[c - 1] ?? '';
    const range = (r: number, c: number, h = 1, w = 1) => { const x: any = { setValues: (v: string[][]) => { writes++; assert.ok(v.length === h && v.every((q) => q.length === w), 'setValues sai kích thước'); v.forEach((row, i) => row.forEach((s, j) => { (g[r - 1 + i] ??= [])[c - 1 + j] = String(s).replace(/^'/, ''); })); return x; }, setNumberFormat: () => x, setFontWeight: () => x, getDisplayValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cell(r + i, c + j))) }; return x; };
    return (tabs[name] = { g, api: { getRange: range, getMaxRows: () => 1000, insertRowsAfter() {}, insertColumnBefore: (c: number) => g.forEach((r) => r.splice(c - 1, 0, '')), setFrozenRows() {}, getLastRow: () => g.length } }).api;
  };
  if (old) tab('Lịch', old); const g = (tabs['Lịch'] ?? (tab('Lịch'), tabs['Lịch']!)).g; if (!old) { const x = tabs['Lịch']!; delete tabs['Lịch']; first = () => (tabs['Lịch'] = x).api; }
  const ctx: any = vm.createContext({ SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n: string) => tabs[n]?.api ?? null, insertSheet: (n: string) => (n === 'Lịch' && first ? first() : tab(n)) }) }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s: string) => ({ setMimeType: () => s }) }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, Utilities: { getUuid: () => 'ma-' + ++uid } });
  vm.runInContext(appsScript(key), ctx);
  // Google trả lời POST bằng một lần chuyển hướng sang địa chỉ khác rồi mới có nội dung.
  const outs: string[] = []; const srv = createServer(async (q, res) => { if (q.method === 'GET') return res.end(outs[+q.url!.slice(4)]); let b = ''; for await (const c of q) b += c; const k = outs.push(ctx.doPost({ postData: { contents: b } })) - 1; res.writeHead(302, { location: '/kq/' + k }).end(); }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  return { g, log: () => (tabs['Nhật ký']?.g ?? []).slice(1), writes: () => { const n = writes; writes = 0; return n; }, url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/exec`, add: (...r: string[]) => { g.push(['', ...r]); return g.length - 1; }, close: () => { srv.closeAllConnections(); srv.close(); } };
}
test('Google Sheet: nhận việc, ghi trạng thái, báo dòng sai, xóa trạng thái thì chạy lại, mất mạng thì ghi bù', async () => {
  let down = false; const r = rig((...a) => { if (down) throw new Error('mất mạng'); return syncSheet(...a); }); let f: Awaited<ReturnType<typeof fakeSheet>> | null = null; try {
    const a = r.profile('Shop 1', 'a.test'), b = r.profile('Shop 2', 'b.test'), s = r.make(), key = s.sheetScript().match(/KEY = '([\w-]+)'/)![1]!; assert.equal(s.sheetScript(), appsScript(key), 'khóa giữ nguyên giữa các lần chép'); f = await fakeSheet(key); await s.setSheet(f.url); assert.deepEqual(f.g[0]!.slice(1, 4), ['Hồ sơ', 'Kịch bản', 'Việc']);
    const i1 = f.add('shop 1', 'mau-lay-tieu-de', 'Viết bài', '', '', ''), i2 = f.add('Shop 2', 'Mẫu: lấy tiêu đề trang', 'x', '', '14:00', '15:00'), i3 = f.add('Không có', 'mau-lay-tieu-de', '', '', ''), i4 = f.add('Shop 1', 'la', '', '', '');
    await s.sync(); assert.equal(f.g[i3]![7] ?? '', '', 'hồ sơ có thể ở máy khác: chưa báo lỗi vội'); assert.match(f.g[i4]![10]!, /Không có kịch bản/); await s.sync(); assert.equal(f.g[i1]![7], 'Đã nhận'); assert.equal(f.g[i2]![7], 'Đã nhận');
    s.tick(); s.tick(); assert.deepEqual(r.log, ['Shop 1'], 'Shop 2 chưa tới giờ'); assert.equal(JSON.parse(s.jobs().find((j) => j.profileId === a)!.input).viec, 'Viết bài'); await s.sync(); assert.equal(f.g[i1]![7], 'Đang chạy');
    down = true; await r.end(a); await assert.rejects(s.sync(), /mất mạng/); assert.equal(s.sheetError, 'mất mạng'); down = false; await s.sync(); assert.equal(f.g[i1]![7], 'Đã xong'); assert.equal(f.g[i1]![10], 'kq'); assert.equal(f.g[i1]![8], '2026-12-30 09:00');
    r.set(at(14, 1)); s.tick(); await r.end(b, 'do-dang'); await s.sync(); assert.equal(f.g[i2]![7], 'Cần xem lại');
    f.g[i1]![7] = ''; await s.sync(); s.tick(); assert.deepEqual(r.log, ['Shop 1', 'Shop 2', 'Shop 1']); await r.end(a); await s.sync(); await s.sync(); assert.equal(f.g[i1]![7], 'Đã xong'); assert.equal(r.log.length, 3);
    f.g.push([f.g[i1]![0]!, 'Shop 2', 'mau-lay-tieu-de', 'chép dòng', '', '', '', '']); await s.sync(); assert.notEqual(f.g.at(-1)![0], f.g[i1]![0], 'dòng chép phải có mã mới'); s.tick(); assert.equal(r.log.at(-1), 'Shop 2'); await r.end(b);
    await assert.rejects(syncSheet(f.url, 'sai', []), /Sai khóa/); assert.ok(SHEET_URL.test('https://script.google.com/macros/s/AKfy_c-1/exec')); assert.ok(!SHEET_URL.test('https://script.google.com.evil.test/macros/s/a/exec'));
  } finally { r.open.clear(); f?.close(); await wait(700); await r.t.dispose(); }
});
test('cột Ngày: đọc đúng các cách ghi, tính đúng lần kế tiếp', () => {
  const on = (s: string, y: number, m: number, d: number) => parseWhen(s).match(new Date(y, m - 1, d)), next = (s: string, t: number) => { const w = nextWindow(s, '09:00', '11:00', t); return w && new Date(w.start).toLocaleDateString('en-CA'); };
  assert.ok(on('05/01/2027', 2027, 1, 5)); assert.ok(!on('05/01/2027', 2027, 5, 1), 'ngày trước, tháng sau'); assert.ok(on('2027-01-05', 2027, 1, 5)); assert.ok(on('5/1/2027 đến 10/1/2027', 2027, 1, 10)); assert.ok(!on('05/01/2027 - 10/01/2027', 2027, 1, 11));
  for (const s of ['Mỗi ngày', 'hằng ngày', 'HÀNG NGÀY', 'Mỗi ngày'.normalize('NFD')]) assert.ok(on(s, 2027, 3, 3), s);
  assert.ok(on('T2, T4, T6', 2027, 1, 4)); assert.ok(!on('T2, T4, T6', 2027, 1, 5)); assert.ok(on('T7 và CN', 2027, 1, 3)); assert.ok(on('T2 - T6', 2027, 1, 7)); assert.ok(!on('T2-T6', 2027, 1, 9)); assert.ok(on('Thứ 6-T2', 2027, 1, 3)); assert.ok(on('chủ nhật', 2027, 1, 3));
  for (const s of ['Mùng 1, 15 hằng tháng', 'mùng 1 và 15 hàng tháng', 'Mỗi tháng ngày 1, ngày 15']) { assert.ok(on(s, 2027, 2, 15), s); assert.ok(on(s, 2027, 2, 1), s); assert.ok(!on(s, 2027, 2, 2), s); } assert.ok(on('cuối tháng hằng tháng', 2027, 2, 28));
  assert.equal(next('31 hằng tháng', at(12, 0, 31)), '2027-01-31'); assert.equal(next('31 hằng tháng', new Date(2027, 1, 1).getTime()), '2027-03-31', 'tháng 2 không có ngày 31'); assert.equal(next('Mỗi ngày', at(10)), '2026-12-30', 'khung đang mở'); assert.equal(next('Mỗi ngày', at(11)), '2026-12-31'); assert.equal(next('05/01/2030', at(9)), '2030-01-05'); assert.equal(next('29/12/2026', at(9)), null);
  assert.equal(parseWhen('05/01/2027').repeat, false); assert.equal(parseWhen('05/01/2027, 08/01/2027').repeat, true);
  for (const [s, e] of [['05/01', /thiếu năm/], ['31/02/2027', /Không có ngày/], ['01/13/2027', /Không có ngày/], ['mai', /Không hiểu/], ['10/01/2027 - 05/01/2027', /ngày cuối trước/], ['T8', /Không hiểu/], ['40 hằng tháng', /Không hiểu/], ['hằng tháng', /Không hiểu/]] as const) assert.throws(() => parseWhen(s), e, s);
});
test('bảng có ngày: hẹn ngày, lặp lại, nhiều việc một hồ sơ, lỡ hẹn, sửa dòng, xóa dòng, ghi Dừng, Nhật ký', async () => {
  let twice = false; const r = rig(async (u, k, up, o) => { const x = await syncSheet(u, k, up, o); if (twice && o?.logs?.length) { twice = false; throw new Error('đứt mạng sau khi bảng đã ghi'); } return x; }); let f: Awaited<ReturnType<typeof fakeSheet>> | null = null; try {
    const a = r.profile('A', 'a.test'), b = r.profile('B', 'b.test'), c = r.profile('C', 'c.test'); let s = r.make(); f = await fakeSheet(s.sheetScript().match(/KEY = '([\w-]+)'/)![1]!); await s.setSheet(f.url); r.set(at(6)); /* lượt đồng bộ nền có thể đang chạy dở và đã đọc bảng trước khi test ghi: gọi hai lần */ const both = async () => { await s.sync(); await s.sync(); }, K = 'mau-lay-tieu-de', g = f.g, tick = () => { for (let i = 0; i < 4; i++) s.tick(); }, st = (i: number) => g[i]![7];
    const chieu = f.add('A', K, 'chiều', 'Mỗi ngày', '16:00', '20:00'), sang = f.add('A', K, 'sáng', 'Mỗi ngày', '07:00', '08:00'), hen = f.add('B', K, 'tết', '05/01/2027', '09:00', '10:00'), sai = f.add('B', K, 'x', '05/01', '', ''), cu = f.add('B', K, 'x', '01/01/2020', '', ''), xoa = f.add('C', K, 'sẽ xóa', '31/12/2026', '09:00', '10:00');
    await both(); await both(); assert.deepEqual([chieu, sang, hen, sai, cu, xoa].map(st), ['Đang lặp', 'Đang lặp', 'Đã hẹn', 'Lỗi', 'Lỗi', 'Đã hẹn']); assert.match(g[sai]![10]!, /thiếu năm/); assert.match(g[cu]![10]!, /đã qua/); assert.equal(g[hen]![11], '2027-01-05 09:00'); assert.equal(g[sang]![11], '2026-12-30 07:00');
    tick(); assert.deepEqual(r.log, [], 'chưa tới giờ'); r.set(at(7)); tick(); assert.deepEqual(r.log, ['A'], 'chỉ việc sáng'); assert.equal(JSON.parse(s.jobs().find((j) => j.state === 'running')!.input).viec, 'sáng'); await both(); assert.equal(st(sang), 'Đang chạy');
    await r.end(a); twice = true; await assert.rejects(s.sync(), /đứt mạng/); await both(); assert.equal(f.log().length, 1, 'gửi lại không ghi trùng Nhật ký'); assert.deepEqual(f.log()[0]!.slice(1), ['A', K, 'sáng', 'Đã xong', '2026-12-30 07:00', '2026-12-30 07:00', 'kq']); assert.deepEqual([g[sang]![7], g[sang]![10], g[sang]![11]], ['Đang lặp', 'kq', '2026-12-31 07:00']);
    tick(); assert.equal(r.log.length, 1, 'trong khung không chạy lại'); s = r.make(); r.set(at(16)); tick(); assert.equal(r.log.length, 2, 'việc chiều, sau khi app khởi động lại'); await r.end(a, 'do-dang'); await both(); assert.equal(f.log()[1]![4], 'Cần xem lại'); assert.equal(st(chieu), 'Đang lặp');
    // Sửa giờ và nội dung, xóa một dòng, ghi Dừng một dòng.
    g[hen]![3] = 'tết mới'; g[hen]![4] = '31/12/2026'; g[chieu]![7] = 'dừng'; g.splice(xoa, 1); await both(); await both(); assert.equal(st(chieu), 'Đã dừng'); assert.equal(g[hen]![11], '2026-12-31 09:00'); assert.equal(s.dated(), 2);
    r.set(at(9, 0, 31)); tick(); assert.deepEqual(r.log.slice(2), ['B'], 'C đã bị xóa khỏi bảng'); assert.equal(JSON.parse(s.jobs().find((j) => j.state === 'running')!.input).viec, 'tết mới'); await r.end(b); await both(); assert.equal(st(hen), 'Đã xong'); assert.equal(g[hen]![11], '');
    assert.equal(f.log().find((x) => x[3] === 'sáng' && x[4] === 'Lỡ hẹn')?.[1], 'A', 'app không chạy lúc 7 giờ ngày 31'); r.set(at(16, 5, 31)); tick(); assert.equal(r.log.length, 3, 'việc chiều đã dừng');
    r.set(at(6, 0, 32)); s.tick(); await both(); assert.equal(g[sang]![11], '2027-01-01 07:00'); g[sang]![7] = 'Dừng'; r.set(at(7, 0, 32)); tick(); assert.equal(r.open.size, 1); await both(); assert.equal(st(sang), 'Đã dừng'); await r.end(a); await both(); assert.equal(st(sang), 'Đã dừng', 'lượt đang chạy xong vẫn giữ Đã dừng'); assert.equal(s.dated(), 0);
    const kh = f.add('C', K, 'khoảng', '02/01/2027 - 03/01/2027', '', ''); await both(); for (const d of [33, 34]) { r.set(at(5, 0, d)); tick(); await r.end(c); await both(); assert.equal(st(kh), d === 33 ? 'Đang lặp' : 'Đã xong'); } assert.equal(s.dated(), 0); assert.equal(f.log().filter((x) => x[3] === 'khoảng').length, 2);
    // Khung đang mở sẵn: việc lặp không chen trước việc thường nằm trên nó.
    r.set(at(12, 0, 35)); f.add('A', K, 'trên', '', '', ''); const duoi = f.add('A', K, 'dưới', 'Mỗi ngày', '00:00', '23:59'); await both(); s.tick(); assert.equal(JSON.parse(s.jobs().find((j) => j.state === 'running')!.input).viec, 'trên'); await r.end(a); s.tick(); await r.end(a); g[duoi]![7] = 'Dừng'; await both(); assert.equal(s.dated(), 0);
    // Lỡ ngày hẹn khi app tắt.
    const lo = f.add('C', K, 'lỡ', '05/01/2027', '09:00', '10:00'); await both(); s = r.make(); r.set(at(9, 0, 37)); tick(); await both(); assert.equal(st(lo), 'Lỡ hẹn'); assert.match(g[lo]![10]!, /App không chạy/); assert.equal(r.log.at(-1), 'A', 'việc lỡ hẹn của C không được chạy'); assert.equal(r.open.size, 0);
  } finally { r.open.clear(); f?.close(); await wait(700); await r.t.dispose(); }
});
test('bảng tạo từ bản cũ: tự thêm cột Ngày, giữ nguyên dữ liệu', async () => {
  const r = rig((...a) => syncSheet(...a)); let f: Awaited<ReturnType<typeof fakeSheet>> | null = null; try {
    r.profile('A', 'a.test'); const s = r.make(); f = await fakeSheet(s.sheetScript().match(/KEY = '([\w-]+)'/)![1]!, [['Mã', 'Hồ sơ', 'Kịch bản', 'Việc', 'Từ giờ', 'Đến giờ', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Ghi chú'], ['m1', 'A', 'mau-lay-tieu-de', 'cũ', '08:00', '09:00', 'Đã xong', 'x', 'y', 'kết quả'], ['m2', 'A', 'mau-lay-tieu-de', 'mới', '14:00', '15:00', '']]);
    await s.setSheet(f.url); assert.equal(f.g[0]![4], 'Ngày'); assert.deepEqual(f.g[1], ['m1', 'A', 'mau-lay-tieu-de', 'cũ', '', '08:00', '09:00', 'Đã xong', 'x', 'y', 'kết quả']); await s.sync(); assert.equal(f.g[2]![7], 'Đã nhận'); assert.equal(s.jobs()[0]!.fromT, '14:00'); await s.sync(); assert.equal(f.g[0]!.filter((x) => x === 'Ngày').length, 1);
  } finally { f?.close(); await wait(700); await r.t.dispose(); }
});
test('1.000 dòng trên 1.000 hồ sơ NordVPN: mỗi việc chạy đúng một lần, không quá 8 hồ sơ, kết quả về đủ', { timeout: 100000 }, async () => {
  const N = 1000, r = rig((...a) => syncSheet(...a)); let f: Awaited<ReturnType<typeof fakeSheet>> | null = null; try {
    const ids: string[] = []; for (let i = 0; i < N; i++) ids.push(r.profile(`muse ${i + 1}`, `us${i}.proxy.nordvpn.com`));
    const s = r.make(); s.setLimits({ maxOpen: 8, maxNord: 8, shareIp: false }); f = await fakeSheet(s.sheetScript().match(/KEY = '([\w-]+)'/)![1]!); await s.setSheet(f.url);
    for (let i = 0; i < N; i++) f.add(`muse ${i + 1}`, 'giao-viec-muse', `việc ${i + 1}`, '', '', '', '', '', '', '');
    f.writes(); for (let i = 0; i < 6; i++) await s.sync(); assert.equal(s.counts().waiting, N); assert.ok(f.g.slice(1).every((x) => x[7] === 'Đã nhận')); const w = f.writes(); assert.ok(w <= 12, `ghi gộp, không ghi từng dòng (${w} lần)`);
    let most = 0, slow = 0; while (s.counts().waiting) { for (let k = 0; k < 8; k++) { const t0 = performance.now(); s.tick(); slow = Math.max(slow, performance.now() - t0); } most = Math.max(most, r.open.size); for (const go of [...r.open.values()]) go('ok'); await wait(1); }
    while (s.busy()) await wait(); for (let i = 0; i < 4; i++) await s.sync();
    assert.equal(most, 8); assert.equal(r.log.length, N); assert.equal(new Set(r.log).size, N); assert.ok(f.g.slice(1).every((x) => x[7] === 'Đã xong' && x[10] === 'kq')); assert.equal(f.log().length, N); assert.equal(new Set(f.log().map((x) => x[0])).size, N, 'mỗi lượt một dòng Nhật ký'); console.log(`# ghi bảng ${w} lần khi nhận, nhịp chậm nhất ${Math.round(slow)} ms`);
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

test('cột Hồ sơ: ID ngắn, tên có khoảng trắng thừa, kiểu gõ dấu', () => {
  const l = [{ id: 'a1b2c3d4-0000-4000-8000-000000000001', name: 'Cửa  hoà 1' }, { id: '12345678-0000-4000-8000-000000000002', name: 'muse 001' }, { id: 'ffffffff-0000-4000-8000-000000000003', name: 'muse 01' }, { id: 'eeeeeeee-0000-4000-8000-000000000004', name: 'má' }], f = (s: string) => findProfiles(l, s).map((p) => p.name).join('|');
  assert.equal(refText(l[0]!), '#a1b2c3d4 Cửa hoà 1'); for (const p of l) assert.deepEqual(findProfiles(l, refText(p)), [p]);
  assert.equal(f('#12345678'), 'muse 001'); assert.equal(f('#12345678 tên đã đổi'), 'muse 001'); assert.equal(f(l[1]!.id), 'muse 001'); assert.equal(f(' MUSE\u00a0 001\u200b '), 'muse 001');
  assert.equal(f('cửa hòa 1'.normalize('NFD')), 'Cửa  hoà 1'); assert.equal(f('ma'), ''); assert.equal(f('mà'), ''); assert.equal(f('muse 1'), ''); assert.equal(f('#123456789'), ''); assert.equal(f('#99999999 muse 001'), ''); assert.equal(f(''), '');
});
test('hai máy đọc chung một bảng: máy không có hồ sơ nhường dòng, không máy nào nhận thì mới báo lỗi', async () => {
  const via: typeof syncSheet = (...q) => syncSheet(...q), x = rig(via), y = rig(via); let f: Awaited<ReturnType<typeof fakeSheet>> | null = null; try {
    const a = x.profile('chỉ ở X', 'a.test'), s = x.make(), k = s.sheetScript().match(/KEY = '([\w-]+)'/)![1]!; y.profile('chỉ ở Y', 'b.test'); const t = y.make(); f = await fakeSheet(k);
    y.t.svc.store.setSetting('sheet', y.t.svc.store.secrets.seal(JSON.stringify({ url: '', key: k }))); await s.setSheet(f.url); await t.setSheet(f.url);
    const i = f.add(refText(x.t.svc.store.profile(a)!), 'mau-lay-tieu-de', 'v', '', '', ''), z = f.add('không đâu có', 'mau-lay-tieu-de', 'v', '', '', '');
    await t.sync(); await t.sync(); assert.equal(f.g[i]![7] ?? '', '', 'Y không được giành dòng của X'); await s.sync(); await s.sync(); assert.equal(f.g[i]![7], 'Đã nhận'); assert.equal(f.g[z]![7] ?? '', '');
    y.set(at(9, 4)); await t.sync(); await t.sync(); assert.equal(f.g[z]![7], 'Lỗi'); assert.match(f.g[z]![10]!, /trên máy này/); assert.equal(f.g[i]![7], 'Đã nhận'); s.tick(); assert.deepEqual(x.log, ['chỉ ở X']); assert.equal(y.log.length, 0); await x.end(a);
  } finally { x.open.clear(); f?.close(); await wait(700); await x.t.dispose(); await y.t.dispose(); }
});
