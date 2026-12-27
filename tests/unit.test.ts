import { DatabaseSync } from 'node:sqlite'; import { rmSync } from 'node:fs'; import { CARDS, parseGpu, ramOf, vendorOf } from '../src/core/gpus.ts'; import { Store } from '../src/core/store.ts';
import assert from 'node:assert/strict'; import { test } from 'node:test'; import { resolve } from 'node:path';
import { parseProxy, proxyUrl } from '../src/core/proxy.ts'; import { parseCookies } from '../src/core/service.ts'; import { decryptBackup, encryptBackup } from '../src/core/backup.ts'; import { engineArgs, resolveLocale } from '../src/core/identity.ts'; import { compareVersions, Engines } from '../src/core/engine.ts'; import { startApi } from '../src/core/api.ts'; import { tempService } from './helpers.ts';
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
  const rtc = (e: string, g: any, port: number | null) => engineArgs({ ...p, engine: e }, g, 'D', port).find((x) => x.startsWith('--fingerprint-webrtc')), v4 = { ...geo, ip: '203.0.113.7' };
  assert.equal(rtc('159.0.1.1', v4, 99), '--fingerprint-webrtc=203.0.113.7'); assert.equal(rtc('159.0.1.1', { ...geo, ip: '2001:db8::1' }, 99), '--fingerprint-webrtc=proxy'); assert.equal(rtc('159.0.1.1', null, 99), '--fingerprint-webrtc=proxy'); assert.equal(rtc('159.0.1.1', v4, null), '--fingerprint-webrtc=direct'); assert.equal(rtc('150.0.1.1', v4, 99), undefined);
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
    const n = svc.addNord(' svcuser ', 'svcpass'); assert.equal(n.ids.length, 8); assert.equal(n.skipped, 0); const np = svc.store.proxyWithSecret(n.ids[0]!); assert.deepEqual([np.kind, np.host, np.port, np.username, np.password], ['socks5', 'new-york.us.socks.nordhold.net', 1080, 'svcuser', 'svcpass']);
    assert.deepEqual(svc.addNord('svcuser', 'khac'), { ids: [], skipped: 8 }); assert.equal(svc.addNord('nguoi2', 'x').ids.length, 8); assert.throws(() => svc.addNord('a@b.vn', 'x'), /email/); assert.throws(() => svc.addNord('', 'x')); assert.ok(svc.nordSaved()); svc.nordApi = 'http://127.0.0.1:9'; await assert.rejects(svc.nordSwitch(ps[1]!.id, 'BR'), /danh sách máy chủ NordVPN/); assert.ok(!JSON.stringify(svc.store.proxies()).includes('svcpass'));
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
