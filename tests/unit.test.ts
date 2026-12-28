import { DatabaseSync } from 'node:sqlite'; import { rmSync } from 'node:fs'; import { CARDS, parseGpu, ramOf, vendorOf } from '../src/core/gpus.ts'; import { Store } from '../src/core/store.ts';
import { checkUpdate, keepArgs, parseRelease, stageUpdate, swapCommand, updateApi, UPDATE_API } from '../src/core/update.ts'; import { execFileSync, spawn } from 'node:child_process'; import { createHash } from 'node:crypto'; import { createServer } from 'node:http'; import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import assert from 'node:assert/strict'; import { test } from 'node:test'; import { resolve } from 'node:path';
import { parseProxy, proxyUrl } from '../src/core/proxy.ts'; import { parseCookies } from '../src/core/service.ts'; import { decryptBackup, encryptBackup } from '../src/core/backup.ts'; import { engineArgs, pickScreen, resolveLocale, textRendering } from '../src/core/identity.ts'; import { compareVersions, Engines } from '../src/core/engine.ts'; import { startApi } from '../src/core/api.ts'; import { tempService } from './helpers.ts';
test('đọc các kiểu proxy', () => {
  assert.deepEqual(parseProxy('1.2.3.4:80'), { kind: 'http', host: '1.2.3.4', port: 80, username: '', password: '' });
  assert.deepEqual(parseProxy('h.vn:80:u:p:x'), { kind: 'http', host: 'h.vn', port: 80, username: 'u', password: 'p:x' });
  assert.deepEqual(parseProxy('socks5://u:p%40@h.vn:1080'), { kind: 'socks5', host: 'h.vn', port: 1080, username: 'u', password: 'p@' });
  assert.equal(parseProxy('a@b:c@h:1').username, 'a@b'); assert.equal(proxyUrl(parseProxy('h.vn:1:u:p@/')), 'http://u:p%40%2F@h.vn:1'); assert.deepEqual(parseProxy('user:12:34@h:1').username, 'user');
  for (const bad of ['', 'h', 'h:0', 'h:70000', 'ftp://h:1', 'h h:1']) assert.throws(() => parseProxy(bad), /./, bad);
});
test('đọc cookie JSON và Netscape', () => {
  const c = parseCookies('[{"name":"a","value":"1","domain":".x.vn","expirationDate":4e9,"sameSite":"no_restriction","secure":true},{"name":"old","value":"1","domain":"x.vn","expirationDate":5}]');
  assert.equal(c.length, 1); assert.equal(c[0]!.sameSite, 'None'); assert.equal(c[0]!.expires, 4e9);
  const n = parseCookies('# Netscape\n#HttpOnly_.x.vn\tTRUE\t/\tTRUE\t4000000000\tk\tv'); assert.equal(n[0]!.httpOnly, true); assert.equal(n[0]!.value, 'v');
});
test('sao lưu mã hóa', async () => { const t = await encryptBackup([{ a: 'bí mật' }], 'matkhau123'); assert.ok(!t.includes('bí mật')); assert.deepEqual(await decryptBackup(t, 'matkhau123'), [{ a: 'bí mật' }]); await assert.rejects(decryptBackup(t, 'saimatkhau')); await assert.rejects(encryptBackup([], 'ngan')); });
test('danh tính và tham số lõi', () => {
  const p: any = { seed: 5, engine: '150.0.1.1', gpuMode: 'varied', timezone: 'auto', language: 'auto', extensions: '' }, geo = { ip: '1', country: 'VN', timezone: 'Asia/Ho_Chi_Minh', ms: 1 };
  assert.deepEqual(resolveLocale(p, geo), { lang: 'vi-VN', acceptLang: 'vi-VN,vi,en-US,en', timezone: 'Asia/Ho_Chi_Minh' });
  const a = engineArgs(p, geo, 'D', 99); assert.ok(a.includes('--disable-spoofing=canvas,font,audio')); assert.ok(a.includes('--proxy-server=http://127.0.0.1:99')); assert.ok(a.some((x) => x.startsWith('--host-resolver-rules=MAP * ~NOTFOUND')));
  const rtc = (e: string, g: any, port: number | null, ip = true) => engineArgs({ ...p, engine: e }, g, 'D', port, '', ip).find((x) => x.startsWith('--fingerprint-webrtc')), v4 = { ...geo, ip: '203.0.113.7' };
  assert.equal(rtc('159.0.1.1', v4, 99), '--fingerprint-webrtc=203.0.113.7'); assert.equal(rtc('159.0.1.1', v4, 99, false), '--fingerprint-webrtc=proxy', 'mặc định không khai IP proxy'); assert.equal(engineArgs({ ...p, engine: '159.0.1.1' }, v4, 'D', 99, '', false, 4567).find((x) => x.startsWith('--fingerprint-webrtc')), '--fingerprint-webrtc=udp:4567', 'có relay UDP thì WebRTC đi UDP qua relay'); assert.equal(engineArgs({ ...p, engine: '159.0.1.1' }, v4, 'D', null, '', false, 4567).find((x) => x.startsWith('--fingerprint-webrtc')), '--fingerprint-webrtc=direct'); assert.equal(engineArgs({ ...p, engine: '159.0.1.1' }, v4, 'D', 99).find((x) => x.startsWith('--fingerprint-webrtc')), '--fingerprint-webrtc=proxy'); assert.equal(rtc('159.0.1.1', v4, null, false), '--fingerprint-webrtc=direct'); assert.equal(rtc('159.0.1.1', { ...geo, ip: '2001:db8::1' }, 99), '--fingerprint-webrtc=proxy'); assert.equal(rtc('159.0.1.1', null, 99), '--fingerprint-webrtc=proxy'); assert.equal(rtc('159.0.1.1', v4, null), '--fingerprint-webrtc=direct'); assert.equal(rtc('150.0.1.1', v4, 99), undefined);
  assert.ok(a.some((x) => x.includes('WebGPU')), 'lõi cũ phải chặn WebGPU'); assert.ok(!engineArgs({ ...p, engine: '159.0.1.1' }, geo, 'D', null).some((x) => x.includes('WebGPU')));
  assert.ok(engineArgs({ ...p, gpuMode: 'real' }, geo, 'D', null).includes('--disable-spoofing=canvas,font,audio,gpu')); assert.ok(compareVersions('150.0.1.2', '99.9.9.9') > 0);
});
test('card đồ họa: hợp lý, ít trùng, hồ sơ cũ giữ nguyên', async () => {
  assert.equal(new Set(CARDS.map((c) => c[1])).size, CARDS.length); for (const c of CARDS) for (const n of c[6]) assert.ok(parseGpu(`${n};${c.slice(0, 6).join(',')}`), c[5]);
  const { svc, dispose } = tempService([]);
  try {
    const ps = svc.create({ name: 'G' }, 60); for (const p of ps) { const g = parseGpu(p.gpu)!, c = CARDS.find((x) => g.arg === x.slice(0, 6).join(','))!; assert.ok(c[6].includes(g.cores)); assert.ok(ramOf(p.seed) >= c[7], c[5]); const a = engineArgs({ ...p, engine: '159.0.1.1' }, null, 'D', null); assert.ok(a.includes('--fingerprint-gpu=' + g.arg)); assert.equal(p.webglImage, ''); assert.ok(!a.some((x) => x.startsWith('--fingerprint-webgl-image')), 'không còn lệch ảnh WebGL'); assert.ok(!engineArgs({ ...p, webglImage: '3,5', engine: '159.0.1.1' }, null, 'D', null).some((x) => x.startsWith('--fingerprint-webgl-image')), 'hồ sơ cũ có độ lệch cũng không dùng nữa'); assert.ok(a.includes('--fingerprint-hardware-concurrency=' + g.cores)); assert.ok(!engineArgs({ ...p, engine: '159.0.1.1', gpuMode: 'real' }, null, 'D', null).some((x) => /^--fingerprint-(gpu|webgl)/.test(x))); }
    svc.store.gpuVendor = vendorOf(0x10de); assert.equal(vendorOf(0x8086), 'intel'); assert.equal(vendorOf(0x1234), ''); for (const p of svc.create({ name: 'N' }, 40)) assert.match(p.gpu, /^\d+;nvidia,/, 'biết hãng card thật thì chỉ chọn card cùng hãng'); svc.store.gpuVendor = '';
    assert.throws(() => svc.store.createProfile({ webglImage: '16,0' })); assert.throws(() => svc.store.createProfile({ webglImage: '-1,0' }));
    assert.ok(new Set(ps.slice(-20).map((p) => p.gpu.split(',')[1])).size >= 15, 'hồ sơ phải ít trùng card'); assert.notEqual(svc.clone(ps[0]!.id).seed, ps[0]!.seed);
    const [re] = await svc.importBackup(await svc.exportBackup([ps[0]!.id], 'matkhau123'), 'matkhau123'); assert.equal(re!.gpu, ps[0]!.gpu); assert.equal(re!.webglImage, ps[0]!.webglImage); assert.throws(() => svc.store.createProfile({ gpu: '8;nvidia,2504,x,1,1,A --bad=1"' })); assert.equal(svc.store.createProfile({ gpu: '' }).gpu, '');
  } finally { await dispose(); }
  // Kho dữ liệu của bản trước chưa có cột gpu
  const f = resolve('.data/test/cu.db'); rmSync(f, { force: true }); const old = new DatabaseSync(f); old.exec("CREATE TABLE profiles(id TEXT PRIMARY KEY, name TEXT, seed INTEGER, createdAt INTEGER, deletedAt INTEGER); INSERT INTO profiles VALUES('a','cũ',5,1,NULL)"); old.close();
  const s = new Store(f, { seal: (x) => x, open: (x) => x }); assert.equal(s.profile('a').gpu, ''); assert.equal(s.profile('a').webglImage, ''); s.close(); for (const x of ['', '-wal', '-shm']) rmSync(f + x, { force: true });
});
test('kho hồ sơ', async () => {
  const { svc, dispose } = tempService([]);
  try {
    const ps = svc.create({ name: 'A' }, 50); assert.equal(new Set(ps.map((p) => p.seed)).size, 50); assert.equal(ps[0]!.name, 'A 01');
    const { ids, errors } = svc.importProxies('h.vn:1:u:mk\nxx\nsocks5://h:2'); assert.equal(ids.length, 2); assert.equal(errors.length, 1); assert.ok(!JSON.stringify(svc.store.proxies()).includes('secret'));
    const q = svc.update(ps[0]!.id, { proxyId: ids[0]!, tags: 'x' }); assert.equal(q.proxyId, ids[0]); assert.throws(() => svc.store.deleteProxy(ids[0]!)); assert.equal(svc.update(q.id, { proxyId: null }).proxyId, null); svc.store.deleteProxy(ids[0]!);
    const c = svc.clone(q.id); assert.notEqual(c.seed, q.seed); assert.equal(c.tags, 'x');
    assert.ok(!svc.nordSaved()); const [oldNord] = svc.importProxies('socks5://cu:mkcu@us.socks.nordhold.net:1080').ids; assert.ok(svc.nordSaved()); svc.store.deleteProxy(oldNord!); assert.ok(!svc.nordSaved());
    const nBefore = svc.store.proxies().length; assert.deepEqual(svc.addNord(' svcuser ', 'svcpass'), { saved: true }); assert.equal(svc.store.proxies().length, nBefore, 'lưu đăng nhập không tạo sẵn proxy nào');
    assert.throws(() => svc.addNord('a@b.vn', 'x'), /email/); assert.throws(() => svc.addNord('', 'x')); assert.ok(svc.nordSaved()); svc.nordApi = 'http://127.0.0.1:9'; await assert.rejects(svc.nordSwitch(ps[1]!.id, 'BR'), /danh sách máy chủ NordVPN/); assert.ok(!JSON.stringify(svc.store.proxies()).includes('svcpass'));
    assert.throws(() => svc.update(q.id, { timezone: 'Sao/Hoa' })); assert.throws(() => svc.update(q.id, { name: ' ' })); assert.throws(() => svc.create({}, 0)); assert.throws(() => svc.update(q.id, { startUrl: 'file:///c:/' }));
    assert.throws(() => svc.purge(q.id)); svc.trash(q.id); assert.equal(svc.store.profiles(true).length, 1); svc.restore(q.id); svc.trash(q.id); svc.purge(q.id); assert.throws(() => svc.store.profile(q.id));
  } finally { return dispose(); }
});
test('từ chối lõi sai mã băm', async () => { const e = new Engines(resolve('.data/test/eng')); const { createServer } = await import('node:http'); const s = createServer((_, r) => r.end('gia mao')); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); try { await assert.rejects(e.install({ version: '1.2.3.4', url: `http://127.0.0.1:${(s.address() as any).port}/`, sha256: '0'.repeat(64), size: 7 }), /không khớp/); assert.deepEqual(e.installed(), []); } finally { s.closeAllConnections(); s.close(); } });
test('API chặn khi thiếu token hoặc gọi từ web', async () => {
  const { svc, dispose } = tempService([]), api = await startApi(svc, 0, 'tok'), u = `http://127.0.0.1:${(api.address() as any).port}/v1/profiles`, auth = { authorization: 'Bearer tok' };
  const raw = (headers: Record<string, string>) => import('node:http').then(({ get }) => new Promise<number>((r) => get(u, { headers }, (x) => { x.resume(); r(x.statusCode!); })));
  try { assert.equal(await raw({}), 401); assert.equal(await raw({ authorization: 'Bearer sai' }), 401); assert.equal(await raw({ ...auth, origin: 'https://evil.test' }), 403); assert.equal(await raw({ ...auth, host: 'evil.test' }), 403); assert.equal(await raw(auth), 200);
    const { request } = await import('node:http'); const made: any = await new Promise((r) => { const q = request(u, { method: 'POST', headers: auth }, (x) => { let b = ''; x.on('data', (d) => (b += d)).on('end', () => r(JSON.parse(b))); }); q.end('{"name":"api","count":2}'); }); assert.equal(made.length, 2); assert.equal(made[0].state, 'stopped');
  } finally { api.closeAllConnections(); api.close(); await dispose(); }
});

test('màn hình riêng và kiểu canvas: hồ sơ mới đa dạng, hồ sơ cũ giữ nguyên, không bao giờ lớn hơn màn hình thật', () => {
  const big = { width: 2560, height: 1600, scale: 1 }, fhd = { width: 1920, height: 1080, scale: 1 }, lap = { width: 1536, height: 864, scale: 1.25 };
  assert.equal(pickScreen(5, 'auto', null), 'auto', 'chưa biết màn hình thật thì chưa chọn'); assert.equal(pickScreen(5, '1366,768', null), '1366,768');
  const seeds = Array.from({ length: 400 }, (_, i) => 1000 + i * 7919), picks = seeds.map((s) => pickScreen(s, 'auto', big));
  for (const x of picks) { const [w, h] = x.split(',').map(Number); assert.ok(w! <= 2560 && h! <= 1600, x); }
  const count = new Map<string, number>(); for (const x of picks) count.set(x, (count.get(x) ?? 0) + 1);
  assert.ok(count.size >= 8, 'phải có nhiều cỡ màn hình: ' + count.size); assert.ok(Math.max(...count.values()) === count.get('1920,1080'), '1920x1080 phải phổ biến nhất'); assert.ok(!count.has('3840,2160'));
  assert.deepEqual(seeds.map((s) => pickScreen(s, 'auto', big)), picks, 'cùng seed thì cùng màn hình');
  for (const s of seeds.slice(0, 50)) { const x = pickScreen(s, 'auto', fhd), [w, h] = x.split(',').map(Number); assert.ok(w! <= 1920 && h! <= 1080, x); const y = pickScreen(s, 'auto', lap), [w2, h2] = y.split(',').map(Number); assert.ok(w2! <= 1536 && h2! <= 864, y); }
  assert.equal(pickScreen(9, '1366,768', big), '1366,768', 'đã chọn mà còn vừa thì giữ'); assert.notEqual(pickScreen(9, '2560,1440', fhd), '2560,1440', 'sang máy màn hình nhỏ hơn thì chọn lại');
  assert.equal(pickScreen(9, 'auto', { width: 800, height: 600, scale: 1 }), '800,600', 'màn hình thật quá nhỏ thì dùng chính nó');
  { const o = textRendering(5); assert.equal(o.contrast.toFixed(2) + ' ' + o.gamma.toFixed(2), '1.00 1.60', 'hồ sơ cũ: kiểu canvas không đổi'); }
  const kinds = (fine: boolean) => new Set(Array.from({ length: 2000 }, (_, i) => JSON.stringify(textRendering(1 + i * 104729, fine)))).size; assert.ok(kinds(false) <= 357); assert.ok(kinds(true) > 1600, 'kiểu canvas mới phải hiếm khi trùng: ' + kinds(true));
  const base: any = { seed: 5, engine: '159.0.1.1', gpuMode: 'varied', timezone: 'auto', language: 'auto', extensions: '', gpu: '', phone: '' };
  const old = engineArgs({ ...base, screen: '' }, null, 'D', null); assert.ok(!old.some((x) => /fingerprint-screen|window-size/.test(x)), 'hồ sơ cũ giữ màn hình thật'); assert.ok(old.includes('--text-contrast=1.00') && old.includes('--text-gamma=1.60'));
  const neu = engineArgs({ ...base, screen: '1366,768' }, null, 'D', null); assert.ok(neu.some((x) => /^--fingerprint-screen=1366,768,(40|48)$/.test(x))); assert.ok(neu.some((x) => /^--window-size=1200,(708|700)$/.test(x))); assert.ok(neu.some((x) => /^--text-contrast=\d\.\d{3}$/.test(x)));
  assert.ok(!engineArgs({ ...base, screen: 'auto' }, null, 'D', null).some((x) => /fingerprint-screen/.test(x)), 'chưa chọn thì chưa khai'); assert.ok(!engineArgs({ ...base, engine: '150.0.1.1', screen: '1366,768' }, null, 'D', null).some((x) => /fingerprint-screen/.test(x)), 'lõi cũ không hiểu tham số này');
});

test('chia proxy: chỉ gán cho hồ sơ chưa có, chia đều, báo khi phải dùng chung', () => {
  const { svc, dispose } = tempService([]);
  try {
    assert.throws(() => svc.spreadProxies([]), /Chưa có proxy/);
    const px = svc.importProxies('http://u:p@a.test:1\nhttp://u:p@b.test:1\nhttp://u:p@c.test:1', 'http').ids, ps = svc.create({ name: 'P' }, 7); svc.update(ps[0]!.id, { proxyId: px[2]! });
    const r = svc.spreadProxies(ps.map((p) => p.id)); assert.deepEqual(r, { assigned: 6, kept: 1, maxShare: 3 }); assert.equal(svc.store.profile(ps[0]!.id).proxyId, px[2], 'hồ sơ đã có proxy thì giữ');
    const use = new Map<string, number>(); for (const p of svc.store.profiles()) use.set(p.proxyId!, (use.get(p.proxyId!) ?? 0) + 1); assert.deepEqual([...use.values()].sort(), [2, 2, 3]);
    assert.equal(svc.create({ name: 'Mới' })[0]!.screen, 'auto'); assert.equal(svc.clone(ps[0]!.id).screen, 'auto');
  } finally { void dispose(); }
});

const REL = (o: any = {}) => ({ tag_name: 'v0.2.0', body: 'ghi chú', assets: [{ name: 'Antidetect-0.2.0-loi-159.zip', size: 10, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://github.com/nhattrinhvlu-stack/antidectBroswer/releases/download/v0.2.0/Antidetect-0.2.0-loi-159.zip' }], ...o });
test('cập nhật app: đọc bản phát hành, từ chối gói lạ hoặc thiếu mã băm', () => {
  assert.equal(parseRelease(REL(), '0.1.0')!.version, '0.2.0'); assert.equal(parseRelease(REL(), '0.2.0'), null, 'cùng bản thì thôi'); assert.equal(parseRelease(REL(), '0.3.0'), null);
  assert.equal(parseRelease(REL({ tag_name: 'v0.1.0-loi-159' }), '0.0.1'), null, 'nhãn không đúng dạng thì bỏ qua'); assert.equal(parseRelease(REL({ prerelease: true }), '0.1.0'), null); assert.equal(parseRelease({}, '0.1.0'), null);
  assert.throws(() => parseRelease(REL({ assets: [] }), '0.1.0'), /chưa có file/);
  assert.throws(() => parseRelease(REL({ assets: [{ ...REL().assets[0], browser_download_url: 'https://evil.test/Antidetect-0.2.0.zip' }] }), '0.1.0'), /không thuộc kho/);
  assert.throws(() => parseRelease(REL({ assets: [{ ...REL().assets[0], browser_download_url: 'https://github.com/nguoi-khac/repo/releases/download/v1/Antidetect-0.2.0.zip' }] }), '0.1.0'), /không thuộc kho/);
  assert.throws(() => parseRelease(REL({ assets: [{ ...REL().assets[0], digest: null }] }), '0.1.0'), /thiếu mã băm/);
  assert.equal(updateApi('https://evil.test/latest'), UPDATE_API, 'không nhận máy chủ lạ'); assert.equal(updateApi('http://127.0.0.1:99/latest'), 'http://127.0.0.1:99/latest'); assert.equal(updateApi('http://127.0.0.1.evil.test:99/x'), UPDATE_API);
  assert.equal(keepArgs(['--remote-debugging-port=9901', 'C:\\x y\\z', '--a; rm', '--ok', '--x="1 2"']), '--remote-debugging-port=9901 --ok');
});

test('cập nhật app: tải, so mã băm, giải nén; sai mã băm hoặc sai cấu trúc thì không cài', async () => {
  const base = mkdtempSync(join(tmpdir(), 'cập nhật ')), pkg = join(base, 'goi', 'Antidetect'); mkdirSync(join(pkg, 'resources'), { recursive: true }); mkdirSync(join(pkg, 'data', 'engines', '1.2.3.4'), { recursive: true });
  writeFileSync(join(pkg, 'Antidetect.exe'), 'moi'); writeFileSync(join(pkg, 'resources', 'app.asar'), 'asar'); writeFileSync(join(pkg, 'data', 'engines', '1.2.3.4', 'chrome.exe'), 'loi');
  const tar = join(process.env.SystemRoot!, 'System32', 'tar.exe'), zip = join(base, 'a.zip'); execFileSync(tar, ['-a', '-cf', '../a.zip', 'Antidetect'], { cwd: join(base, 'goi') });
  mkdirSync(join(pkg, 'data', 'profiles')); const bad = join(base, 'b.zip'); execFileSync(tar, ['-a', '-cf', '../b.zip', 'Antidetect'], { cwd: join(base, 'goi') });
  const srv = createServer((q, r) => { if (q.url === '/latest') return r.end(JSON.stringify(mk(zip, 'a.zip'))); r.end(readFileSync(q.url === '/b.zip' ? bad : zip)); }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  const o = `http://127.0.0.1:${(srv.address() as any).port}`, mk = (f: string, n: string) => { const b = readFileSync(f); return REL({ assets: [{ name: 'Antidetect-0.2.0-loi-1.zip', size: b.length, digest: 'sha256:' + createHash('sha256').update(b).digest('hex'), browser_download_url: `${o}/${n}` }] }); };
  try {
    const rel = (await checkUpdate('0.1.0', o + '/latest'))!; assert.equal(rel.version, '0.2.0'); let last = 0;
    const root = await stageUpdate(rel, join(base, 'up'), (r) => { last = r; }); assert.equal(last, 1); assert.equal(readFileSync(join(root, 'Antidetect.exe'), 'utf8'), 'moi'); assert.ok(existsSync(join(root, 'data', 'engines', '1.2.3.4', 'chrome.exe'))); assert.ok(!existsSync(join(base, 'up', 'ban-moi.zip')));
    await assert.rejects(stageUpdate({ ...rel, sha256: 'b'.repeat(64) }, join(base, 'up2'), () => {}), /không khớp mã băm/); assert.ok(!existsSync(join(base, 'up2')), 'tải hỏng thì dọn sạch');
    await assert.rejects(stageUpdate({ ...rel, size: rel.size - 1 }, join(base, 'up3'), () => {}), /lớn hơn kích thước/);
    await assert.rejects(stageUpdate({ ...parseRelease(mk(bad, 'b.zip'), '0.1.0', o + '/latest')! }, join(base, 'up4'), () => {}), /không đúng cấu trúc/, 'gói kèm dữ liệu hồ sơ thì từ chối');
  } finally { srv.close(); rmSync(base, { recursive: true, force: true, maxRetries: 5 }); }
});

test('cập nhật app: script đổi file giữ nguyên data; file bị khóa hoặc bản mới chết ngay thì trả bản cũ về', { timeout: 120_000 }, async () => {
  const base = mkdtempSync(join(tmpdir(), 'đổi bản ')), node = process.execPath, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // "App" giả: bản sao node.exe. Chạy không tham số thì thoát ngay (bản mới hỏng); có --input-type... thì không dùng được, nên bản tốt chạy qua tham số --eval giữ tiến trình sống.
  const make = (name: string, tag: string) => { const app = join(base, name), nw = join(app, 'data', 'update', 'moi', 'Antidetect');
    mkdirSync(join(app, 'resources'), { recursive: true }); mkdirSync(join(app, 'data', 'engines', '1.0.0.0'), { recursive: true }); mkdirSync(join(app, 'data', 'profiles', 'p1'), { recursive: true }); mkdirSync(join(nw, 'resources'), { recursive: true }); mkdirSync(join(nw, 'data', 'engines', '1.0.0.0'), { recursive: true }); mkdirSync(join(nw, 'data', 'engines', '2.0.0.0'), { recursive: true });
    cpSync(node, join(app, 'App.exe')); cpSync(node, join(nw, 'App.exe')); writeFileSync(join(app, 'resources', 'v.txt'), 'cũ'); writeFileSync(join(nw, 'resources', 'v.txt'), 'mới'); writeFileSync(join(app, 'ghi-chu-cua-toi.txt'), 'riêng'); writeFileSync(join(app, 'data', 'profiles', 'p1', 'Cookies'), 'cookie ' + tag);
    writeFileSync(join(app, 'data', 'engines', '1.0.0.0', 'chrome.dll'), 'lõi cũ'); writeFileSync(join(nw, 'data', 'engines', '1.0.0.0', 'chrome.dll'), 'lõi mới'); writeFileSync(join(nw, 'data', 'engines', '2.0.0.0', 'chrome.dll'), 'lõi 2'); return { app, nw, work: join(app, 'data', 'update') }; };
  const swap = (x: { app: string; nw: string; work: string }, argLine: string) => { const c = swapCommand({ appDir: x.app, staged: x.nw, workDir: x.work, pid: 999_999, version: '9.9.9', argLine, exe: 'App.exe', wait: 3 }); try { execFileSync(c.direct.file, c.direct.args, { stdio: 'ignore', env: c.direct.env }); return 0; } catch (e: any) { return e.status as number; } };
  const read = (x: { app: string; work: string }) => ({ v: readFileSync(join(x.app, 'resources', 'v.txt'), 'utf8'), dll: readFileSync(join(x.app, 'data', 'engines', '1.0.0.0', 'chrome.dll'), 'utf8'), e2: existsSync(join(x.app, 'data', 'engines', '2.0.0.0')), mine: readFileSync(join(x.app, 'ghi-chu-cua-toi.txt'), 'utf8'), ck: readFileSync(join(x.app, 'data', 'profiles', 'p1', 'Cookies'), 'utf8'), res: JSON.parse(readFileSync(join(x.work, 'ket-qua.json'), 'utf8')) });
  const killIn = (dir: string) => { try { execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='App.exe'" | Where-Object { $_.ExecutablePath -like '${dir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'ignore' }); } catch { /* không còn tiến trình */ } };
  try {
    // 1. Đổi thành công: bản mới sống (chờ 60 giây rồi tự thoát)
    const a = make('Thành công', 'a'); assert.equal(swap(a, '--eval=setTimeout(Object,60000)'), 0); const ra = read(a);
    assert.deepEqual({ ...ra, res: ra.res.ok }, { v: 'mới', dll: 'lõi mới', e2: true, mine: 'riêng', ck: 'cookie a', res: true }); assert.equal(ra.res.version, '9.9.9'); assert.equal(readFileSync(join(a.work, 'cu', 'resources', 'v.txt'), 'utf8'), 'cũ', 'bản cũ còn trong thư mục dự phòng');
    // 2. Bản mới thoát ngay sau khi mở: trả bản cũ về
    const b = make('Chết ngay', 'b'); assert.equal(swap(b, '--version'), 1); const rb = read(b);
    assert.deepEqual({ ...rb, res: rb.res }, { v: 'cũ', dll: 'lõi cũ', e2: false, mine: 'riêng', ck: 'cookie b', res: { ok: false, error: 'start' } });
    // 3. Một file của bản cũ đang bị chương trình khác khóa: không đổi được gì thì giữ nguyên bản cũ
    const c = make('Bị khóa', 'c'), lock = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${join(c.app, 'resources', 'v.txt').replace(/'/g, "''")}','Open','Read','None'); 'ok'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise((r) => lock.stdout.once('data', r));
    const code = swap(c, '--eval=setTimeout(Object,60000)'); lock.kill(); await wait(300); assert.equal(code, 1); const rc = read(c); assert.equal(rc.res.ok, false); assert.deepEqual([rc.v, rc.dll, rc.e2, rc.mine, rc.ck], ['cũ', 'lõi cũ', false, 'riêng', 'cookie c']); assert.ok(existsSync(join(c.app, 'App.exe')));
  } finally { killIn(base); await wait(500); rmSync(base, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); }
});

test('NordVPN: mỗi hồ sơ một máy chủ riêng, không trùng máy chủ, không trùng IP, hồ sơ đã có thì giữ', async () => {
  const { svc, dispose } = tempService([]), hostsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ hostname: `us${100 + i}.nordvpn.com`, status: 'online' }));
  let avail = hostsOf(12); const ipOf = (h: string) => { const n = Number(/us(\d+)/.exec(h)![1]); return n === 101 ? '9.9.9.100' /* máy chủ 101 ra cùng IP với 100 */ : n === 103 ? '' : `9.9.9.${n}`; }, probed: string[] = [];
  const nord = createServer((q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(q.url!.includes('/countries') ? [{ id: 228, code: 'US', name: 'United States' }, { id: 30, code: 'BR', name: 'Brazil' }] : q.url!.includes('country_id%5D=30') || q.url!.includes('country_id]=30') ? [] : avail)); }); await new Promise<void>((ok) => nord.listen(0, '127.0.0.1', ok));
  try {
    svc.nordApi = `http://127.0.0.1:${(nord.address() as any).port}`; svc.addNord('svcuser', 'svcpass'); svc.nordProbe = async (px) => { probed.push(px.host); assert.equal(px.port, 89); assert.equal(px.username, 'svcuser'); const ip = ipOf(px.host); if (!ip) throw new Error('máy chủ từ chối'); return { ip, country: 'US', timezone: 'America/New_York', ms: 5 }; };
    const ps = svc.create({ name: 'N' }, 9), ids = ps.map((p) => p.id), r1 = await svc.nordAssign(ids, 'us', { language: 'en-US' });
    assert.equal(r1.assigned.length, 9, JSON.stringify(r1.failed)); assert.equal(r1.kept, 0); const now = () => ids.map((i) => svc.store.proxies().find((x) => x.id === svc.store.profile(i).proxyId)!);
    assert.equal(new Set(now().map((x) => x.host)).size, 9, 'mỗi hồ sơ một máy chủ'); assert.ok(now().every((x) => x.kind === 'https' && x.port === 89 && x.host.endsWith('.proxy.nordvpn.com'))); assert.equal(now().filter((x) => x.lastIp).length, 1, 'chỉ hồ sơ đầu được nối thử'); assert.ok(probed.length <= 6, 'gán hàng loạt không được ăn hết suất kết nối: ' + probed.length); assert.ok(ids.every((i) => svc.nordOwn(i) && svc.store.profile(i).language === 'en-US'));
    const before = now().map((x) => x.host), r2 = await svc.nordAssign(ids, 'US'); assert.deepEqual([r2.assigned.length, r2.kept], [0, 9], 'đã có IP riêng thì giữ nguyên'); assert.deepEqual(now().map((x) => x.host), before);
    // Hết máy chủ chưa dùng: báo rõ, không gán trùng
    const more = svc.create({ name: 'Thêm' }, 4).map((p) => p.id), r3 = await svc.nordAssign(more, 'US'); assert.ok(r3.assigned.length <= 3 && r3.failed.length >= 1, JSON.stringify([r3.assigned.length, r3.failed.length])); assert.match(r3.failed.at(-1)!.error, /không còn máy chủ/);
    const used = svc.store.proxies().filter((x) => x.host.endsWith('.proxy.nordvpn.com')); assert.equal(new Set(used.map((x) => x.host)).size, used.length); { const ips = used.map((x) => x.lastIp).filter(Boolean); assert.equal(new Set(ips).size, ips.length, 'không bao giờ hai hồ sơ chung IP đã biết'); }
    // Đổi IP một hồ sơ: ra máy chủ khác, IP khác, proxy cũ được xóa
    avail = hostsOf(40); const oldHost = now()[0]!.host, oldIp = now()[0]!.lastIp, sw = await svc.nordSwitch(ids[0]!, 'US'); assert.notEqual(sw.host, oldHost); assert.notEqual(sw.geo.ip, oldIp); assert.ok(!svc.store.proxies().some((x) => x.host === oldHost));
    const f = await svc.nordAssign([ids[1]!], 'US', { force: true }); assert.equal(f.assigned.length, 1); assert.notEqual(f.assigned[0]!.host, before[1]);
    await assert.rejects(svc.nordSwitch(ids[2]!, 'BR'), /không còn máy chủ proxy nào chưa dùng ở Brazil/); await assert.rejects(svc.nordAssign(ids, 'XX', { force: true }), /không có nước/); assert.ok(!JSON.stringify(svc.store.proxies()).includes('svcpass'));
    // Hồ sơ dùng chung một proxy SOCKS của Nord thì chưa tính là có IP riêng
    const [a, b] = svc.create({ name: 'Chung' }, 2), shared = svc.importProxies('socks5://svcuser:svcpass@us.socks.nordhold.net:1080').ids[0]!; svc.update(a!.id, { proxyId: shared }); svc.update(b!.id, { proxyId: shared }); assert.equal(svc.nordOwn(a!.id), false); assert.equal((await svc.nordAssign([a!.id, b!.id], 'US')).assigned.length, 2);
    // Tạo hồ sơ chọn thẳng NordVPN + nước: mỗi cái một máy chủ riêng; sửa cùng nước thì giữ, khác nước thì đổi
    avail = hostsOf(80); const n0 = svc.store.profiles().length, c = await svc.createNord({ name: 'Mới', language: 'en-US' }, 3, 'us'); assert.equal(c.created, 3); const made = svc.store.profiles().filter((x) => x.name.startsWith('Mới')); assert.equal(made.length, 3); assert.ok(made.every((x) => svc.nordOwn(x.id) && svc.nordCountry(x.id) === 'US' && x.language === 'en-US')); assert.equal(new Set(made.map((x) => x.proxyId)).size, 3);
    const m = made[0]!, keepProxy = m.proxyId; assert.deepEqual(await svc.updateNord(m.id, { name: 'Đổi tên', proxyId: null }, 'US'), { ip: '' }); assert.equal(svc.store.profile(m.id).proxyId, keepProxy, 'cùng nước thì giữ máy chủ'); assert.equal(svc.store.profile(m.id).name, 'Đổi tên');
    await assert.rejects(svc.updateNord(m.id, {}, 'BR'), /Brazil/); assert.equal(svc.store.profile(m.id).proxyId, keepProxy, 'đổi nước hỏng thì vẫn giữ máy chủ cũ');
    // Không lấy được máy chủ nào: không để lại hồ sơ trống proxy
    const n1 = svc.store.profiles().length; await assert.rejects(svc.createNord({ name: 'Hỏng' }, 2, 'BR'), /Brazil/); await assert.rejects(svc.createNord({ name: 'Hỏng' }, 2, 'XX'), /không có nước/); assert.equal(svc.store.profiles().length, n1); assert.ok(n1 > n0); assert.ok(![...svc.store.profiles(), ...svc.store.profiles(true)].some((x) => x.name.startsWith('Hỏng')));
    // Hết máy chủ giữa chừng: chỉ giữ các hồ sơ đã có máy chủ
    avail = hostsOf(80).slice(0, 0).concat(Array.from({ length: 2 }, (_, i) => ({ hostname: `us${900 + i}.nordvpn.com`, status: 'online' }))); const part = await svc.createNord({ name: 'Thiếu' }, 4, 'US'); assert.equal(part.created, 2); assert.equal(svc.store.profiles().filter((x) => x.name.startsWith('Thiếu')).length, 2); assert.ok(svc.store.profiles().filter((x) => x.name.startsWith('Thiếu')).every((x) => svc.nordOwn(x.id)));
  } finally { nord.close(); await dispose(); }
});


test('KiotProxy: mỗi hồ sơ một key, giữ IP còn sống, không gọi API dồn dập, đổi IP, key trùng và key sai bị từ chối', async () => {
  const { svc, dispose } = tempService([]), calls: string[] = []; let n = 0, cur: any = null, life = 1800_000;
  const mk = () => ({ host: `10.0.0.${++n}`, socks5Port: 30000 + n, httpPort: 30000 + n, proxyUser: 'u' + n, proxyPass: 'p' + n, realIpAddress: `10.0.0.${n}`, ispName: 'Viettel', locationName: 'Hà Nội', expirationAt: Date.now() + life, nextRequestAt: Date.now() + 120_000 });
  const kiot = createServer((q, r) => { const u = new URL(q.url!, 'http://x'), key = u.searchParams.get('key'), which = u.pathname.split('/').pop()!; calls.push(`${which}:${u.searchParams.get('region') ?? ''}:${u.searchParams.get('authMode')}`); r.setHeader('content-type', 'application/json');
    if (key !== 'Kgoodkey0123456789abcdef') return r.end(JSON.stringify({ success: false, code: 40001000, message: `Không tìm thấy key ${key}`, error: 'KEY_NOT_FOUND' }));
    if (which === 'new') cur = mk(); r.end(JSON.stringify(cur ? { success: true, data: cur } : { success: false, code: 40001050, message: 'x', error: 'PROXY_NOT_FOUND_BY_KEY' })); }); await new Promise<void>((ok) => kiot.listen(0, '127.0.0.1', ok));
  try {
    svc.kiotApi = `http://127.0.0.1:${(kiot.address() as any).port}`; svc.nordProbe = async (px) => ({ ip: px.host, country: 'VN', timezone: 'Asia/Ho_Chi_Minh', ms: 5 });
    await assert.rejects(svc.createKiot({ name: 'X' }, 'ngắn'), /không đúng dạng/); await assert.rejects(svc.createKiot({ name: 'X' }, 'Kbadkey00123456789abcdef'), /KiotProxy báo: Không tìm thấy key key này/); assert.equal(svc.store.profiles().length, 0, 'key hỏng thì không để lại hồ sơ');
    calls.length = 0; const r = await svc.createKiot({ name: 'K' }, ' Kgoodkey0123456789abcdef ', 'bac'), p = svc.store.profiles()[0]!, px = () => svc.store.proxyWithSecret(svc.store.profile(p.id).proxyId!);
    assert.equal(r.ip, '10.0.0.1'); assert.deepEqual(calls, ['current::password', 'new:bac:password'], 'chưa có proxy thì xin mới, kèm miền'); assert.deepEqual([px().kind, px().host, px().port, px().username, px().password], ['socks5', '10.0.0.1', 30001, 'u1', 'p1']);
    assert.ok(svc.kiotOwn(p.id)); assert.deepEqual(svc.kiotMap(), { [p.proxyId ?? svc.store.profile(p.id).proxyId!]: 'bac' }); assert.ok(!svc.store.setting('kiot:' + px().id).includes('Kgoodkey'), 'key phải được mã hóa khi lưu');
    await assert.rejects(svc.createKiot({ name: 'Trùng' }, 'Kgoodkey0123456789abcdef'), /đang gắn với hồ sơ "K"/); assert.equal(svc.store.profiles().length, 1);
    calls.length = 0; assert.equal((await svc.updateKiot(p.id, { notes: 'n' }, '', 'nam')).ip, ''); assert.deepEqual(calls, [], 'sửa không dán key thì không gọi API'); assert.equal(Object.values(svc.kiotMap())[0], 'nam'); assert.equal(svc.store.profile(p.id).notes, 'n');
    const sw = await svc.kiotSwitch(p.id); assert.equal(sw.geo.ip, '10.0.0.2'); assert.deepEqual(calls, ['new:nam:password']); assert.equal(px().host, '10.0.0.2'); assert.equal(px().password, 'p2'); assert.equal(sw.info.place, 'Viettel · Hà Nội');
    await assert.rejects(svc.kiotSwitch(svc.create({ name: 'Thường' })[0]!.id), /không dùng KiotProxy/); await assert.rejects(svc.kiotSwitch(p.id, 'tay'), /Miền/);
    const pid = px().id; svc.update(p.id, { proxyId: null }); svc.store.deleteProxy(pid); assert.equal(svc.store.setting('kiot:' + pid), '', 'xóa proxy thì xóa luôn key đã lưu');
  } finally { kiot.close(); dispose(); }
});

test('relay: đổi proxy phía sau khi đang chạy, kết nối mới đi qua proxy mới', async () => {
  const { Server } = await import('proxy-chain'), http = await import('node:http'), hit = [0, 0];
  const ups = await Promise.all([0, 1].map(async (i) => { const s = new Server({ port: 0, host: '127.0.0.1', prepareRequestFunction: () => { hit[i]!++; return {}; } }); await s.listen(); return s; }));
  const web = http.createServer((_q, r) => r.end('ok')); await new Promise<void>((ok) => web.listen(0, '127.0.0.1', ok));
  const { startRelay } = await import('../src/core/proxy.ts'), px = (i: number) => ({ kind: 'http' as const, host: '127.0.0.1', port: ups[i]!.port, username: '', password: '' }), relay = await startRelay(px(0));
  const get = () => new Promise<string>((ok, bad) => http.get({ host: '127.0.0.1', port: relay.port, path: `http://127.0.0.1:${(web.address() as any).port}/`, agent: false }, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => ok(b)); }).on('error', bad));
  try { assert.equal(await get(), 'ok'); assert.deepEqual(hit, [1, 0]); relay.swap!(px(1)); assert.equal(await get(), 'ok'); assert.deepEqual(hit, [1, 1]); assert.throws(() => relay.swap!({ ...px(1), kind: 'https' }), /HTTPS/); }
  finally { await relay.close(); await Promise.all(ups.map((s) => s.close(true))); web.close(); }
});

test('relay UDP cho WebRTC: bọc gói, đi qua SOCKS5 UDP, tên máy chủ do proxy phân giải, trả lời về đúng địa chỉ giữ chỗ, giới hạn số phiên', async () => {
  const net = await import('node:net'), dgram = await import('node:dgram'), { startUdpRelay } = await import('../src/core/udp-relay.ts');
  const seen: string[] = [], logins: string[] = [], udps = new Set<any>(), tcps = new Set<any>();
  // Proxy SOCKS5 giả: UDP ASSOCIATE thật; gói gửi theo tên thì trả lời từ 9.9.9.9, gói gửi theo IP thì vọng lại từ đúng IP đó.
  const socks = net.createServer((c) => { tcps.add(c); let st = 0, b = Buffer.alloc(0); c.on('error', () => {}); c.on('data', (d: Buffer) => { b = Buffer.concat([b, d]);
    if (st === 0 && b.length >= 2 + b[1]!) { b = b.subarray(2 + b[1]!); st = 1; c.write(Buffer.from([5, 2])); }
    if (st === 1 && b.length >= 2 && b.length >= 3 + b[1]! + b[2 + b[1]!]!) { const ul = b[1]!, pl = b[2 + ul]!; logins.push(b.subarray(2, 2 + ul) + ':' + b.subarray(3 + ul, 3 + ul + pl)); b = b.subarray(3 + ul + pl); st = 2; c.write(Buffer.from([1, 0])); }
    if (st === 2 && b.length >= 10) { st = 3; const u = dgram.createSocket('udp4'); udps.add(u); c.on('close', () => { udps.delete(u); try { u.close(); } catch { /* đã đóng */ } });
      u.on('message', (m: Buffer, r: any) => { const named = m[3] === 3, off = named ? 5 + m[4]! : 8, name = named ? m.subarray(5, off).toString() : [...m.subarray(4, 8)].join('.'), port = m.readUInt16BE(off), data = m.subarray(off + 2); seen.push(`${name}:${port}`);
        u.send(Buffer.concat([Buffer.from([0, 0, 0, 1]), named ? Buffer.from([9, 9, 9, 9]) : m.subarray(4, 8), m.subarray(off, off + 2), data]), r.port, r.address); });
      u.bind(0, '127.0.0.1', () => c.write(Buffer.concat([Buffer.from([5, 0, 0, 1, 0, 0, 0, 0]), Buffer.from([u.address().port >> 8, u.address().port & 255])]))); } }); });
  await new Promise<void>((ok) => socks.listen(0, '127.0.0.1', ok));
  const relay = await startUdpRelay({ kind: 'socks5', host: '127.0.0.1', port: (socks.address() as any).port, username: 'su', password: 'sp' }, { maxSessions: 2 });
  const TAG = Buffer.from('adudprelay\0\x01', 'latin1'), CK = Buffer.from([0x21, 0x12, 0xa4, 0x42]), wrap = (ip: number[], port: number, name: string, data: Buffer) => { const nm = Buffer.from(name), body = 7 + nm.length + data.length; return Buffer.concat([Buffer.from([0, 1, body >> 8, body & 255]), CK, TAG, Buffer.from([...ip, port >> 8, port & 255, nm.length]), nm, data]); };
  const client = () => { const s = dgram.createSocket('udp4'), got: Buffer[] = []; s.on('message', (m: Buffer) => got.push(m)); return new Promise<{ s: any; got: Buffer[]; send(b: Buffer): void }>((ok) => s.bind(0, '127.0.0.1', () => ok({ s, got, send: (b) => s.send(b, relay.port, '127.0.0.1') }))); };
  const wait = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((ok) => setTimeout(ok, 30)); return f(); };
  const a = await client(), b = await client(), c = await client(), stun = Buffer.concat([Buffer.from([0, 1, 0, 0]), CK, Buffer.from('abcdefghijkl')]);
  try {
    a.send(wrap([74, 125, 1, 2], 3478, 'stun.test', stun)); assert.ok(await wait(() => a.got.length === 1), 'phải có trả lời'); const r = a.got[0]!;
    assert.deepEqual([r[0], r[1], r.readUInt16BE(2)], [1, 1, r.length - 20], 'khung trả về phải mang dáng STUN response'); assert.ok(r.subarray(8, 20).equals(TAG));
    assert.equal([...r.subarray(20, 24)].join('.') + ':' + r.readUInt16BE(24), '74.125.1.2:3478', 'trả lời phải quay về địa chỉ giữ chỗ của tên'); assert.ok(r.subarray(27).equals(stun)); assert.deepEqual(seen, ['stun.test:3478'], 'tên máy chủ phải tới proxy, không phải IP giữ chỗ'); assert.deepEqual(logins, ['su:sp']);
    a.send(wrap([74, 125, 1, 2], 3478, 'stun.test', Buffer.from('không phải STUN'))); assert.ok(await wait(() => a.got.length === 2)); assert.equal([...a.got[1]!.subarray(20, 24)].join('.'), '74.125.1.2', 'gói sau từ cùng máy chủ vẫn về địa chỉ giữ chỗ');
    b.send(wrap([1, 2, 3, 4], 5000, '', Buffer.from('chào'))); assert.ok(await wait(() => b.got.length === 1)); assert.equal([...b.got[0]!.subarray(20, 24)].join('.') + ':' + b.got[0]!.readUInt16BE(24), '1.2.3.4:5000'); assert.equal(b.got[0]!.subarray(27).toString(), 'chào'); assert.equal(seen.at(-1), '1.2.3.4:5000');
    assert.equal(relay.stats().sessions, 2, 'mỗi ổ cắm một phiên'); c.send(wrap([1, 2, 3, 4], 5000, '', Buffer.from('x'))); await new Promise((ok) => setTimeout(ok, 300)); assert.equal(c.got.length, 0, 'hết chỗ thì gói bị bỏ, không đi đường khác'); assert.equal(relay.stats().refused, 1);
    a.s.send(Buffer.from('rác'), relay.port, '127.0.0.1'); await new Promise((ok) => setTimeout(ok, 100)); assert.equal(relay.stats().out, 3, 'gói không có khung bọc và gói bị từ chối không được tính là đã chuyển');
    relay.swap({ kind: 'socks5', host: '127.0.0.1', port: (socks.address() as any).port, username: 'su', password: 'sp' }); assert.equal(relay.stats().sessions, 0, 'đổi proxy thì đóng hết phiên cũ'); c.send(wrap([5, 6, 7, 8], 9, '', Buffer.from('y'))); assert.ok(await wait(() => c.got.length === 1), 'sau khi đổi proxy, phiên mới mở lại được');
  } finally { await relay.close(); for (const x of [a, b, c]) x.s.close(); for (const t of tcps) t.destroy(); for (const u of udps) try { u.close(); } catch { /* đã đóng */ } socks.close(); }
});
