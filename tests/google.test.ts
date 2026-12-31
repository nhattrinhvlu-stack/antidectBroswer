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
    const p = r.profile('Shop 1'); let s = r.s; await assert.rejects(s.googleConnect(false, f.browser), /Chưa có mã/); s.setGoogleClient(JSON.stringify(CLIENT)); assert.equal(await s.googleConnect(false, f.browser), 'Antidetect - Giao việc'); const l = s.sheet().g!, g = f.tab(l.id, 'Lịch'); assert.equal(l.email, 'toi@example.test'); assert.equal(g[0]!.length, 14); assert.equal(g[0]![12], 'Máy'); assert.equal(f.tab(l.id, 'Nhật ký')[0]!.length, 8);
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
test('giao việc từ app: chạy ngay không chờ mạng, ghi đúng một dòng cuối bảng, nháp, việc hẹn ngày', async () => {
  const f = await fakeGoogle(), r = rig(f, 'MAY-A'); try {
    const a = r.profile('A'), b = r.profile('B b'), s = r.s, e = (o: object = {}) => ({ profiles: [a.id], script: 'giao-viec-muse.mjs', task: ' việc 1\nxuống dòng ', date: '', from: '', to: '', ...o });
    assert.throws(() => s.giveTask(e(), true), /đăng nhập Google/); f.book('b', 'Bảng'); f.st.pick = 'b'; s.setGoogleClient(JSON.stringify(CLIENT)); await s.googleConnect(true, f.browser); const g = f.tab('b', 'Lịch');
    g.push([]); add(g, 'x', 'y', 'z', '', '', '', 'Nháp'); const n0 = g.length; // dòng trống ở giữa và dòng nháp ghi tay: không được đụng
    assert.throws(() => s.giveTask(e({ profiles: [] }), true), /ít nhất một hồ sơ/); assert.throws(() => s.giveTask(e({ task: '  ' }), false), /ghi việc/); assert.throws(() => s.giveTask(e({ date: '01/01/2020' }), false), /đã qua/); assert.throws(() => s.giveTask(e({ profiles: [a.id, b.id], from: '08:00' }), true), /cả Từ giờ/); assert.equal(s.drafts().length, 0, 'sai thì không lưu dòng nào'); assert.equal(s.jobs().length, 0);
    // Giao lúc đứt mạng: vẫn chạy, có mạng lại thì ghi bù đúng một dòng dù Google đã nhận mà app không biết.
    let cut = true;
    f.st.fail.push((m, u) => (cut && m === 'GET' && u.endsWith('A1:N') ? [400, { error: { message: 'đứt' } }] : null)); assert.equal(s.giveTask(e(), true), 1); s.tick(); assert.deepEqual(r.log, ['việc 1\nxuống dòng']); await assert.rejects(s.sync(), /đứt/); assert.equal(g.length, n0 + 1); cut = false; await s.sync(); assert.equal(g.length, n0 + 1, 'không ghi trùng');
    const row = g[n0]!; assert.equal(row[1], refText(a)); assert.equal(row[2], 'giao-viec-muse'); assert.equal(row[7], 'Đang chạy'); assert.equal(row[12], 'MAY-A');
    // Cùng hồ sơ thì xếp hàng, đúng thứ tự giao.
    s.giveTask(e({ task: 'việc 2' }), true); s.giveTask(e({ task: 'việc 3' }), true); await s.sync(); s.tick(); assert.equal(r.log.length, 1); await r.end(a.id); s.tick(); await wait(); assert.equal(r.log[1], 'việc 2'); await r.end(a.id); s.tick(); await wait(); assert.equal(r.log[2], 'việc 3'); await r.end(a.id); await s.sync(); assert.deepEqual(g.slice(n0).map((x) => x[7]), ['Đã xong', 'Đã xong', 'Đã xong']); assert.equal(g[n0]![10], '=kq'); assert.equal(f.tab('b', 'Nhật ký').length, 4);
    // Nháp: không chạy, không lên bảng; sửa, xóa, rồi chạy tất cả.
    assert.equal(s.giveTask(e({ profiles: [a.id, b.id], task: 'nháp' }), false), 2); s.giveTask(e({ task: 'bỏ' }), false); s.giveTask(e({ task: 'hẹn', date: '31/12/2026', from: '08:00', to: '10:00' }), false); await s.sync(); s.tick(); assert.equal(r.log.length, 3); assert.equal(g.length, n0 + 3);
    let d = s.drafts(); assert.equal(d.length, 4); s.giveTask(e({ profiles: [b.id], task: 'nháp đã sửa' }), false, d[1]!.id); s.removeDraft(d[2]!.id); s.giveTask(e({ task: 'sắp qua', date: '30/12/2026', from: '08:00', to: '10:00' }), false); r.set(at(11)); const run = s.runDrafts(); assert.equal(run.n, 3); assert.match(run.errors[0]!, /đã qua/); assert.equal(s.drafts()[0]!.task, 'sắp qua');
    assert.throws(() => s.giveTask(e(), false, d[1]!.id), /đã được chạy/); await s.sync(); await s.sync(); assert.equal(g.length, n0 + 6); assert.deepEqual(g.slice(n0 + 3).map((x) => [x[3], x[7]]), [['nháp', 'Đã nhận'], ['nháp đã sửa', 'Đã nhận'], ['hẹn', 'Đã hẹn']]); assert.equal(g.at(-1)![11], '2026-12-31 08:00');
    // Dừng trên bảng vẫn có tác dụng với việc giao từ app; khởi động lại không giao lại.
    g[n0 + 4]![7] = 'Dừng'; await s.sync(); await s.sync(); assert.equal(g[n0 + 4]![7], 'Đã dừng'); const s2 = r.make(); await s2.sync(); assert.equal(g.length, n0 + 6); s2.tick(); await wait(); assert.equal(r.log[3], 'nháp'); await r.end(a.id); s2.tick(); await wait(); assert.equal(r.log.length, 4); r.set(at(8, 1, 31)); s2.tick(); await wait(); assert.equal(r.log[4], 'hẹn'); await r.end(a.id);
    assert.deepEqual(g[n0 - 1], ['', 'x', 'y', 'z', '', '', '', 'Nháp']); assert.deepEqual(f.bad, []);
  } finally { await r.done(); f.close(); }
});
test('dòng ghi tay chưa xong thì chờ: thiếu ô, vừa sửa; xóa Trạng thái hoặc bấm Đồng bộ ngay thì không chờ', async () => {
  const f = await fakeGoogle(), r = rig(f, 'M'); try {
    r.profile('A'); const s = r.s; f.book('b', 'Bảng'); f.st.pick = 'b'; s.setGoogleClient(JSON.stringify(CLIENT)); await s.googleConnect(true, f.browser); const g = f.tab('b', 'Lịch'); let m = 0; const minute = async () => { r.set(at(9, ++m)); await s.sync(false); };
    const i = add(g, 'A', '', '', '', '', '', ''); await minute(); await minute(); await minute(); assert.equal(g[i]![7], '', 'thiếu kịch bản: chờ, không báo lỗi'); assert.equal(s.sheetPart, 1); g[i]![2] = 'giao-viec-muse'; await minute(); await minute(); await s.sync(); assert.equal(g[i]![7], '', 'thiếu việc: chờ, kể cả khi bấm đồng bộ'); assert.equal(s.jobs().length, 0);
    g[i]![3] = 'viết nửa'; await minute(); assert.equal(g[i]![7], ''); assert.equal(s.sheetPart, 0); g[i]![3] = 'viết nửa câu còn lại'; await minute(); assert.equal(g[i]![7], '', 'còn đang sửa'); assert.equal(s.jobs().length, 0); await minute(); await s.sync(false); assert.equal(g[i]![7], 'Đã nhận'); s.tick(); await wait(); assert.deepEqual(r.log, ['viết nửa câu còn lại']); await r.end([...r.open.keys()][0]!); await s.sync(false); assert.equal(g[i]![7], 'Đã xong');
    g[i]![7] = ''; await s.sync(false); await s.sync(false); assert.equal(g[i]![7], 'Đã nhận', 'chạy lại việc cũ thì không chờ');
    g[i]![7] = ''; g[i]![3] = 'đang viết lại'; await s.sync(false); assert.equal(s.jobs().filter((j) => j.state === 'waiting').length, 0, 'không được chạy nội dung cũ khi đang sửa'); await s.sync(); await s.sync(); assert.equal(g[i]![7], 'Đã nhận', 'Đồng bộ ngay thì nhận luôn'); s.tick(); await wait(); assert.equal(r.log[1], 'đang viết lại'); await r.end([...r.open.keys()][0]!); assert.deepEqual(f.bad, []);
  } finally { await r.done(); f.close(); }
});
test('cột Cuộc trò chuyện: app ghi link, chạy lại thì nhắn tiếp đúng chat, xóa link thì chat mới, link của hồ sơ khác bị từ chối', async () => {
  const f = await fakeGoogle(), r = rig(f, 'M'); try {
    const a = r.profile('A'), b = r.profile('B b'), s = r.s, L1 = 'https://muse.ai/thread/chat-0001', L2 = 'https://muse.ai/thread/chat-0002', seen: string[] = []; let res = '', bad = ''; s.auto.exec = async (x: ExecJob) => { seen.push(`${x.input.viec}|${x.input.chat ?? ''}`); if (bad) { x.it.error = bad; x.it.state = 'error'; } else { x.it.state = 'done'; x.it.result = JSON.stringify(res); } return true; };
    // Bảng bản 0.1.13: chỉ có 13 cột và trang tính cũng chỉ rộng 13 cột.
    f.book('b', 'Bảng', { 'Lịch': [['Mã', 'Hồ sơ', 'Kịch bản', 'Việc', 'Ngày', 'Từ giờ', 'Đến giờ', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Ghi chú', 'Lần kế tiếp', 'Máy'], ['m1', 'A', 'giao-viec-muse', 'cũ', '', '', '', 'Đã xong', '', '', 'kq', '', 'M']] }); f.books.get('b')!.tabs[0]!.cols = 13; f.st.pick = 'b'; s.setGoogleClient(JSON.stringify(CLIENT)); await s.googleConnect(true, f.browser); const g = f.tab('b', 'Lịch'), go = async () => { await s.sync(); s.tick(); await wait(); await s.sync(); }; assert.equal(g[0]![13], 'Cuộc trò chuyện'); assert.equal(g[1]![7], 'Đã xong');
    res = 'trả lời\n\nCuộc trò chuyện: ' + L1; const i = add(g, 'A', 'giao-viec-muse', 'viết bài'); await go(); assert.equal(g[i]![7], 'Đã xong'); assert.equal(g[i]![13], L1); await go(); assert.equal(seen.length, 1, 'app tự ghi link thì không được tính là dòng mới');
    g[i]![3] = 'thêm nguồn'; g[i]![7] = ''; await go(); g[i]![13] = ''; g[i]![7] = ''; res = 'x\nCuộc trò chuyện: ' + L2; await go(); assert.deepEqual(seen, ['viết bài|', `thêm nguồn|${L1}`, 'thêm nguồn|']); assert.equal(g[i]![13], L2);
    const w = add(g, 'B b', 'giao-viec-muse', 'nhầm', '', '', '', '', '', '', '', '', '', L1), k = add(g, 'A', 'mau-lay-tieu-de', 'q', '', '', '', '', '', '', '', '', '', L1), q = add(g, 'A', 'giao-viec-muse', 'q', '', '', '', '', '', '', '', '', '', 'ghi bậy'); await go(); await s.sync(); assert.match(g[w]![10]!, /thuộc hồ sơ "A", không phải "B b"/); assert.match(g[k]![10]!, /không nhắn tiếp được/); assert.match(g[q]![10]!, /phải là link/); assert.equal(seen.length, 3);
    // Hỏng sau khi đã gửi: vẫn có link để nhắn tiếp. Việc lặp lại mỗi ngày: không ghi link, lần sau là chat mới.
    bad = 'Muse đang chờ bạn cho phép. Mở ' + L1 + ' rồi bấm'; const e = add(g, 'A', 'giao-viec-muse', 'hỏng'); await go(); assert.equal(g[e]![7], 'Cần xem lại'); assert.equal(g[e]![13], L1); bad = ''; const d = add(g, 'A', 'giao-viec-muse', 'hằng ngày', 'Mỗi ngày', '08:00', '11:00'); await go(); await go(); assert.equal(g[d]![7], 'Đang lặp'); assert.equal(g[d]![13] ?? '', '');
    // Nút Nhắn tiếp trong app: thêm dòng mới có sẵn link; nháp cũng giữ link.
    const t = { script: 'giao-viec-muse.mjs', task: 'nhắn từ app', date: '', from: '', to: '', chat: L2 }; assert.throws(() => s.giveTask({ ...t, profiles: [b.id] }, true), /thuộc hồ sơ/); s.giveTask({ ...t, profiles: [a.id] }, false); assert.equal(s.drafts()[0]!.chat, L2); assert.equal(s.runDrafts().n, 1); await go(); assert.equal(seen.at(-1), `nhắn từ app|${L2}`); assert.equal(g.at(-1)![13], L2); assert.equal(g.at(-1)![7], 'Đã xong'); const n = seen.length; await go(); assert.equal(seen.length, n); assert.deepEqual(f.bad, []);
  } finally { await r.done(); f.close(); }
});
