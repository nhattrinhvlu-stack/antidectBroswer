import assert from 'node:assert/strict'; import { test } from 'node:test'; import vm from 'node:vm';
import { Auto, type ExecJob } from '../src/core/auto.ts'; import { Google, parseClient } from '../src/core/google.ts'; import { refText } from '../src/core/ref.ts'; import { Scheduler } from '../src/core/schedule.ts'; import { appsScript } from '../src/core/sheet.ts'; import { CLIENT, fakeGoogle } from './fake-google.ts'; import { tempService } from './helpers.ts';
const at = (h: number, m = 0, d = 30) => new Date(2026, 11, d, h, m).getTime(), wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
type G = Awaited<ReturnType<typeof fakeGoogle>>;
function rig(f: G, machine: string) {
  const t = tempService([]), open = new Map<string, (ok: boolean) => void>(), log: string[] = []; let now = at(9); const auto = new Auto(t.svc, t.dir, () => { throw new Error('không dùng'); }); (t.svc as any).states = () => Object.fromEntries([...open.keys()].map((k) => [k, 'running']));
  auto.exec = async (x: ExecJob) => { log.push(JSON.parse(JSON.stringify(x.input)).viec); await new Promise<boolean>((ok) => open.set(x.profile.id, ok)); open.delete(x.profile.id); x.it.state = 'done'; x.it.result = '=kq'; return true; };
  const make = () => new Scheduler(t.svc, auto, { now: () => now, google: new Google(f.hosts), machine }), s = make();
  return { t, s, make, log, open, set: (n: number) => { now = n; }, profile: (name: string) => t.svc.store.createProfile({ name, proxyId: t.svc.store.addProxy({ kind: 'http', host: name.length + 'a.test', port: 80, username: 'u' + Math.random(), password: 'p' }) }), end: async (id: string) => { open.get(id)!(true); await wait(); }, done: async () => { open.clear(); await wait(700); await t.dispose(); } };
}
const add = (g: string[][], ...r: string[]) => { g.push(['', ...r]); return g.length - 1; };

test('file mã ứng dụng: nhận loại Desktop, từ chối loại khác', () => {
  assert.deepEqual(parseClient('\ufeff' + JSON.stringify(CLIENT)), { id: CLIENT.installed.client_id, secret: 'thu' }); assert.throws(() => parseClient(JSON.stringify({ web: CLIENT.installed })), /Desktop app/); assert.throws(() => parseClient('{}'), /không có mã/); assert.throws(() => parseClient('x'), /không phải JSON/);
});
test('đăng nhập: từ chối, không chọn bảng, hủy, trang lạ gọi vào, mã hết hạn', async () => {
  const f = await fakeGoogle(); try {
    const g = new Google(f.hosts); await assert.rejects(g.login(true, f.browser), /Chưa có mã ứng dụng/); g.client = parseClient(JSON.stringify(CLIENT));
    await assert.rejects(g.login(true, f.browser), /chưa chọn bảng/); f.st.deny = true; await assert.rejects(g.login(true, f.browser), /chưa cho phép/); f.st.deny = false; assert.equal(g.waiting, false);
    let seen = ''; const p = g.login(true, (u) => { seen = u; }); p.catch(() => {}); await wait(50); assert.equal(g.waiting, true); const back = new URL(seen).searchParams.get('redirect_uri')!; assert.match(back, /^http:\/\/127\.0\.0\.1:\d+$/); assert.equal((await fetch(back + '/?code=gia&state=sai')).status, 404, 'sai state thì bỏ qua'); assert.equal(g.waiting, true); g.cancel(); await assert.rejects(p, /Đã hủy/); assert.equal(g.waiting, false); await assert.rejects(fetch(back), 'cổng chờ phải đóng');
    await assert.rejects(g.login(true, () => {}, '', 60), /Quá 5 phút/); f.st.pick = 'b1'; const r = await g.login(true, f.browser); assert.deepEqual(r.ids, ['b1']); f.st.revoked = true; await assert.rejects(new Google(f.hosts).open('r1', 'b1'), /mã ứng dụng/); const h = new Google(f.hosts); h.client = g.client; await assert.rejects(h.open('r1', 'b1'), /hết hạn hoặc bị thu hồi/); assert.deepEqual(f.bad, []);
  } finally { f.close(); }
});
test('tạo bảng mới, chạy việc, ghi kết quả, máy, nhật ký; khởi động lại vẫn nối; đổi bảng; ngắt', async () => {
  const f = await fakeGoogle(), r = rig(f, 'MAY-A'); try {
    const p = r.profile('Shop 1'); let s = r.s; await assert.rejects(s.googleConnect(false, f.browser), /Chưa có mã/); s.setGoogleClient(JSON.stringify(CLIENT)); assert.equal(await s.googleConnect(false, f.browser), 'Antidetect - Giao việc'); const l = s.sheet().g!, g = f.tab(l.id, 'Lịch'); assert.equal(l.email, 'toi@example.test'); assert.equal(g[0]!.length, 13); assert.equal(g[0]![12], 'Máy'); assert.equal(f.tab(l.id, 'Nhật ký')[0]!.length, 8);
    assert.ok(!r.t.svc.store.setting('sheet').includes(l.refresh) && !r.t.svc.store.setting('googleClient').includes('123-abc'), 'phải mã hóa khi lưu');
    const i = add(g, refText(p), 'mau-lay-tieu-de', 'v1'), sai = add(g, 'Shop 1', 'la', 'x'), rep = add(g, 'shop  1', 'mau-lay-tieu-de', 'v2', 'Mỗi ngày', '08:00', '11:00'); await s.sync(); await s.sync(); assert.equal(g[i]![7], 'Đã nhận'); assert.equal(g[i]![12], 'MAY-A'); assert.match(g[sai]![10]!, /Không có kịch bản/); assert.equal(g[rep]![7], 'Đang lặp');
    s.tick(); await s.sync(); assert.equal(g[i]![7], 'Đang chạy'); await r.end(p.id); await s.sync(); assert.equal(g[i]![7], 'Đã xong'); assert.equal(g[i]![10], '=kq'); assert.equal(f.tab(l.id, 'Nhật ký').length, 2);
    s = r.make(); assert.ok(s.sheetOn(), 'mở lại app vẫn nối'); s.tick(); assert.deepEqual(r.log, ['v1', 'v2']); await r.end(p.id);
    // Mất mạng sau khi đã ghi Nhật ký: gửi lại không được thành hai dòng.
    f.st.fail.push((m, u) => (m === 'POST' && u.endsWith('/values:batchUpdate') ? [400, { error: { message: 'hỏng' } }] : null)); await assert.rejects(s.sync(), /hỏng/); assert.match(s.sheetError, /hỏng/); f.st.fail.length = 0; await s.sync(); assert.equal(f.tab(l.id, 'Nhật ký').length, 3); assert.equal(s.sheetError, '');
    g[rep]![7] = 'Dừng'; await s.sync(); await s.sync(); assert.equal(g[rep]![7], 'Đã dừng'); g[i]![7] = ''; await s.sync(); s.tick(); assert.equal(r.log.length, 3, 'xóa Trạng thái thì chạy lại'); await r.end(p.id); await s.sync();
    f.book('b2', 'Bảng 2', { 'Lịch': [['Tên', 'Điện thoại']] }); f.st.pick = 'b2'; await assert.rejects(s.googleConnect(true, f.browser), /dữ liệu khác/); assert.equal(s.sheet().g!.id, l.id, 'hỏng thì giữ bảng cũ'); assert.deepEqual(f.tab('b2', 'Lịch'), [['Tên', 'Điện thoại']]); f.book('b3', 'Bảng 3', { 'Trang tính1': [['của tôi']] }); f.st.pick = 'b3'; assert.equal(await s.googleConnect(true, f.browser), 'Bảng 3'); assert.deepEqual(f.tab('b3', 'Trang tính1'), [['của tôi']]);
    f.books.get('b3')!.tabs = f.books.get('b3')!.tabs.filter((t) => t.title !== 'Lịch'); await s.sync(); assert.equal(f.tab('b3', 'Lịch')[0]![1], 'Hồ sơ', 'lỡ xóa trang Lịch thì tạo lại'); f.books.delete('b3'); await assert.rejects(s.sync(), /Không thấy bảng/); await s.setSheet(''); assert.equal(s.sheetOn(), false); await s.sync(); assert.deepEqual(f.bad, []);
  } finally { await r.done(); f.close(); }
});
test('chuyển từ Apps Script: giữ mã dòng, không chạy lại việc đã xong; bảng bản cũ được thêm cột', async () => {
  const f = await fakeGoogle(), r = rig(f, 'M'); try {
    r.profile('A'); const hash = vm.runInNewContext(appsScript('k') + ';hash_'), g = [['Mã', 'Hồ sơ', 'Kịch bản', 'Việc', 'Từ giờ', 'Đến giờ', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Ghi chú', 'Lần kế tiếp'], ['ma-1', 'A', 'mau-lay-tieu-de', 'cũ', '', '', 'Đã xong', 'x', 'y', 'z'], ['ma-2', 'A', 'mau-lay-tieu-de', 'mới', '', '']]; f.book('b1', 'Cũ', { 'Lịch': g }); f.st.pick = 'b1'; r.s.setGoogleClient(JSON.stringify(CLIENT)); await r.s.googleConnect(true, f.browser); await r.s.sync();
    assert.equal(g[0]![4], 'Ngày'); assert.equal(g[0]![12], 'Máy'); assert.equal(g[1]![0], 'ma-1'); assert.equal(g[1]![7], 'Đã xong'); assert.equal(g[1]![10], 'z'); assert.equal(g[2]![0], 'ma-2'); assert.equal(g[2]![7], 'Đã nhận'); assert.equal(r.s.jobs().length, 1); assert.equal(r.s.jobs()[0]!.h ?? '', hash(g[2]), 'dấu nội dung phải giống Apps Script'); assert.deepEqual(f.bad, []);
  } finally { await r.done(); f.close(); }
});
test('hai máy đồng bộ đúng cùng lúc: mỗi việc chạy đúng một lần, đúng máy; dòng không máy nào có thì báo lỗi', async () => {
  const f = await fakeGoogle(), x = rig(f, 'X'), y = rig(f, 'Y'); try {
    f.book('b', 'Chung'); f.st.pick = 'b'; const px = [1, 2, 3].map((i) => x.profile('m' + i)), py = [1, 2, 3].map((i) => y.profile('m' + i)); for (const r of [x, y]) { r.s.setGoogleClient(JSON.stringify(CLIENT)); await r.s.googleConnect(true, f.browser); }
    const g = f.tab('b', 'Lịch'), ix = px.map((p, i) => add(g, refText(p), 'mau-lay-tieu-de', 'x' + i)), iy = py.map((p, i) => add(g, refText(p), 'mau-lay-tieu-de', 'y' + i)), z = add(g, 'không có', 'mau-lay-tieu-de', 'z'), z2 = add(g, 'không có', 'mau-lay-tieu-de', 'z');
    f.st.before = async () => { await wait(Math.random() * 15); }; for (let i = 0; i < 4; i++) await Promise.all([x.s.sync(), y.s.sync()]); assert.ok(ix.every((i) => g[i]![7] === 'Đã nhận' && g[i]![12] === 'X')); assert.ok(iy.every((i) => g[i]![7] === 'Đã nhận' && g[i]![12] === 'Y')); assert.equal(g[z]![0], '', 'chưa đánh mã dòng không có hồ sơ'); assert.equal(g[z]![7] ?? '', '');
    for (const r of [x, y]) for (let i = 0; i < 4; i++) { r.s.tick(); await wait(); for (const id of [...r.open.keys()]) await r.end(id); } for (let i = 0; i < 3; i++) await Promise.all([x.s.sync(), y.s.sync()]); assert.deepEqual(x.log.sort(), ['x0', 'x1', 'x2']); assert.deepEqual(y.log.sort(), ['y0', 'y1', 'y2']); assert.equal(f.tab('b', 'Nhật ký').length, 7);
    x.set(at(9, 4)); for (let i = 0; i < 4; i++) await x.s.sync(); assert.equal(g[z]![7], 'Lỗi'); assert.match(g[z]![10]!, /trên máy này/); await wait(); x.set(at(9, 8)); for (let i = 0; i < 4; i++) await x.s.sync(); assert.equal(g[z2]![7], 'Lỗi'); assert.notEqual(g[z]![0], g[z2]![0]); assert.deepEqual(f.bad, []);
  } finally { await x.done(); await y.done(); f.close(); }
});
test('Google bận hoặc hết hạn mã: thử lại, không làm mất hay trùng', async () => {
  const f = await fakeGoogle(), r = rig(f, 'M'); try {
    r.profile('A'); r.s.setGoogleClient(JSON.stringify(CLIENT)); await r.s.googleConnect(false, f.browser); let n = 0; f.st.fail.push((m, u) => (m === 'GET' && u.includes('/values/') && n++ < 1 ? [429, { error: { message: 'Quota' } }] : null)); await r.s.sync(); assert.equal(n, 2); f.st.fail[0] = (() => { let k = 0; return () => (k++ < 1 ? [401, { error: { message: 'hết hạn' } }] : null); })(); await r.s.sync(); f.st.fail[0] = () => [403, { error: { message: 'Google Sheets API has not been used in project 1 before or it is disabled' } }]; await assert.rejects(r.s.sync(), /Chưa bật Google Sheets API/);
  } finally { await r.done(); f.close(); }
});
