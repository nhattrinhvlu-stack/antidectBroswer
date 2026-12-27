import assert from 'node:assert/strict'; import { test } from 'node:test'; import { execFile } from 'node:child_process'; import { mkdirSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { promisify } from 'node:util';
import { startApi } from '../src/core/api.ts'; import { attach, httpProxy, site, tempService } from './helpers.ts';
async function setup() {
  const web = await site(), t = tempService([web.url + '/geo']), api = await startApi(t.svc, 0, 'tok'), base = `http://127.0.0.1:${(api.address() as any).port}/v1`;
  const call = async (method: string, path: string, body?: unknown, want = 200): Promise<any> => { const r = await fetch(base + path, { method, headers: { authorization: 'Bearer tok', 'sec-fetch-mode': 'cors' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), d = await r.json(); assert.equal(r.status, want, `${method} ${path}: ${JSON.stringify(d).slice(0, 300)}`); return d; };
  return { ...t, web, base, call, async close() { api.closeAllConnections(); api.close(); await t.dispose(); web.close(); } };
}
test('API quản lý: hồ sơ, lọc, thùng rác, proxy, báo lỗi rõ', async () => {
  const x = await setup(), { call } = x;
  try {
    const px = (await call('POST', '/proxies', { text: 'a.vn:1:u:matkhau\nb.vn:2\nhỏng', kind: 'socks5' })); assert.equal(px.ids.length, 2); assert.equal(px.errors.length, 1);
    const ps = await call('POST', '/profiles', { name: 'Shop', count: 3, folder: 'Bán hàng', tags: 'vip, áo', proxyIds: px.ids }, 201); assert.deepEqual(ps.map((p: any) => p.proxyId), [px.ids[0], px.ids[1], px.ids[0]]);
    await call('POST', '/profiles', { name: 'Khác' }, 201);
    const n = async (q: string) => (await call('GET', '/profiles' + q)).length;
    assert.equal(await n(''), 4); assert.equal(await n('?folder=' + encodeURIComponent('Bán hàng')), 3); assert.equal(await n('?tag=VIP'), 3); assert.equal(await n('?tag=vi'), 0); assert.equal(await n('?search=shop%203'), 1); assert.equal(await n('?limit=2&offset=3'), 1); assert.equal(await n('?state=running'), 0); assert.equal(await n('?proxyId=' + px.ids[0]), 2); assert.equal(await n('?proxyId='), 1);
    await call('GET', '/profiles?limit=-1', undefined, 400); await call('GET', '/profiles?ten=a', undefined, 400);
    // Gõ sai tên trường phải báo lỗi, không được lờ đi rồi mở bằng IP thật
    assert.match((await call('POST', '/profiles', { proxy_id: px.ids[0] }, 400)).error, /proxy_id/); await call('PATCH', `/profiles/${ps[0].id}`, { proxyID: 'x' }, 400); await call('POST', '/profiles', { proxyId: 'khong-co' }, 404); await call('POST', '/profiles', { proxyIds: [] }, 400); await call('POST', '/profiles', { count: 0 }, 400); await call('POST', '/profiles', { name: 5 }, 400); await call('POST', '/profiles', { engine: '1.2.3.4' }, 400); await call('POST', '/profiles', { extensions: ['C:/khong-co'] }, 400); await call('POST', '/profiles', '{hỏng', 400); await call('POST', '/profiles', '[]', 400); assert.equal(await n(''), 4);
    assert.equal((await call('PATCH', `/profiles/${ps[0].id}`, { proxyId: null, notes: 'ghi' })).proxyId, null); const c = await call('POST', `/profiles/${ps[1].id}/clone`, undefined, 201); assert.notEqual(c.seed, ps[1].seed); assert.equal(c.proxyId, px.ids[1]);
    await call('DELETE', `/trash/${c.id}`, undefined, 400); await call('DELETE', `/profiles/${c.id}`); assert.equal((await call('GET', '/trash')).length, 1); await call('POST', `/trash/${c.id}/restore`); assert.equal(await n(''), 5); await call('DELETE', `/profiles/${c.id}`); await call('DELETE', `/trash/${c.id}`); await call('GET', `/profiles/${c.id}`, undefined, 404);
    assert.ok(!JSON.stringify([await call('GET', '/proxies'), await call('GET', '/proxies/' + px.ids[0])]).includes('matkhau')); assert.match((await call('DELETE', '/proxies/' + px.ids[1], undefined, 400)).error, /1 hồ sơ/); await call('PATCH', `/profiles/${ps[1].id}`, { proxyId: null }); await call('DELETE', '/proxies/' + px.ids[1]); await call('GET', '/proxies/' + px.ids[1], undefined, 404); await call('DELETE', '/proxies/' + px.ids[1], undefined, 404);
    for (const [m, p] of [['GET', '/profiles/x'], ['DELETE', '/profiles/x'], ['POST', '/profiles/x/start'], ['POST', '/profiles/x/stop'], ['POST', '/profiles/x/clone'], ['GET', '/profiles/x/cookies'], ['POST', '/trash/x/restore'], ['GET', '/la'], ['PUT', '/profiles']] as const) await call(m, p, undefined, 404);
    await call('POST', '/backup', { ids: [ps[0].id], password: 'ngan' }, 400); await call('POST', '/backup', { ids: [ps[0].id] }, 400); await call('POST', '/restore', { data: 'xx', password: 'matkhau123' }, 400);
    const s = await call('GET', ''); assert.equal(s.profiles, 4); assert.equal(s.running, 0); assert.deepEqual(await call('GET', '/engines'), s.engines);
  } finally { await x.close(); }
});
test('API với trình duyệt: mở, cookie, tiện ích, sao lưu, đóng hết', async () => {
  const x = await setup(), { call } = x, px = await httpProxy(x.web.port);
  try {
    const e = join(x.dir, 'tiện ích'); mkdirSync(e); writeFileSync(join(e, 'manifest.json'), '{"manifest_version":3,"name":"t","version":"1","content_scripts":[{"matches":["<all_urls>"],"js":["c.js"]}]}'); writeFileSync(join(e, 'c.js'), "document.documentElement.dataset.ext='1'");
    const [proxyId] = (await call('POST', '/proxies', { text: `127.0.0.1:${px.port}:u:p@:s/s` })).ids, [a, b] = await call('POST', '/profiles', { count: 2, extensions: [e] }, 201);
    const cookies = [{ name: 'k', value: 'giá trị'.normalize('NFD').length + '', domain: '127.0.0.1', path: '/', expires: 4e9 }]; assert.equal((await call('POST', `/profiles/${a.id}/cookies`, cookies)).imported, 1); assert.equal((await call('POST', `/profiles/${b.id}/cookies`, { text: '127.0.0.1\tFALSE\t/\tFALSE\t4000000000\tn\tv' })).imported, 1); await call('POST', `/profiles/${a.id}/cookies`, [], 400);
    assert.deepEqual((await call('GET', `/profiles/${a.id}/cookies`)).map((c: any) => c.name), ['k']);
    const [ra] = await Promise.all([call('POST', `/profiles/${a.id}/start`), call('POST', `/profiles/${b.id}/start`)]); assert.ok(ra.warnings.length); assert.equal((await call('GET', `/profiles/${a.id}`)).wsEndpoint, ra.wsEndpoint); assert.equal((await call('GET', '/profiles?state=running')).length, 2); await call('POST', `/profiles/${a.id}/start`, undefined, 400); await call('DELETE', `/profiles/${a.id}`, undefined, 400);
    const c = await attach(ra.wsEndpoint); await c.page.goto(x.web.url); assert.equal(await c.page.evaluate('document.cookie+document.documentElement.dataset.ext'), `k=${cookies[0]!.value}1`); await c.b.close();
    assert.equal((await call('GET', `/profiles/${a.id}/cookies`)).length, 1); await call('POST', '/stop-all'); for (let i = 0; i < 40 && (await call('GET', '')).running; i++) await new Promise((r) => setTimeout(r, 100)); assert.equal((await call('GET', '')).running, 0);
    await call('PATCH', `/profiles/${a.id}`, { proxyId }); assert.equal((await call('POST', `/proxies/${proxyId}/check`)).ip, '203.0.113.7');
    const { data } = await call('POST', '/backup', { ids: [a.id], password: 'matkhau123' }); await call('POST', '/restore', { data, password: 'sai-mat-khau' }, 400); const [r] = await call('POST', '/restore', { data, password: 'matkhau123' }, 201); assert.notEqual(r.id, a.id); assert.equal(r.gpu, a.gpu); assert.equal(r.proxyId, proxyId); assert.equal((await call('GET', `/profiles/${r.id}/cookies`))[0].name, 'k');
  } finally { await px.close(); await x.close(); }
});
test('ví dụ Python và Node chạy được', async () => {
  const x = await setup(), env = { ...process.env, ANTIDETECT_TOKEN: 'tok', ANTIDETECT_API: x.base, ANTIDETECT_URL: x.web.url, PYTHONIOENCODING: 'utf-8' }, run = promisify(execFile);
  try { for (const { stdout } of await Promise.all([run('python', ['examples/antidetect.py'], { env, timeout: 60000 }), run(process.execPath, ['examples/antidetect.mjs'], { env, timeout: 60000 })])) { assert.match(stdout, /Tiêu đề: ok/); assert.match(stdout, /Số cookie: 0/); } assert.equal((await x.call('GET', '/trash')).length, 2); } finally { await x.close(); }
});
