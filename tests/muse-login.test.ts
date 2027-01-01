// Nhận ra hồ sơ đã đăng nhập Muse bằng trình duyệt thật, cookie giả, không ra mạng.
import assert from 'node:assert/strict'; import { test } from 'node:test';
import { MuseLogin } from '../src/core/muse-login.ts'; import { site, tempService } from './helpers.ts';
test('hồ sơ đã đăng nhập Muse: nhận ra lúc đang mở và lúc đã đóng, hết hạn thì thôi', async () => {
  const w = await site(), t = tempService([w.url + '/geo']), set = (id: string, name: string, domain: string, d: number) => t.svc.session(id)!.cdp.send('Storage.setCookies', { cookies: [{ name, value: 'gia', domain, path: '/', secure: true, httpOnly: true, expires: Date.now() / 1000 + d * 86400 }] });
  try {
    const [a, b, c] = ['co', 'khong', 'moi'].map((name) => t.svc.store.createProfile({ name, proxyId: null, engine: t.svc.defaultEngine() }).id) as [string, string, string], ids = [a, b, c], m = new MuseLogin(t.svc), xem = async (x = m) => ids.map((id) => x.all(ids).then((r) => r.get(id))).reduce(async (p, q) => [...await p, await q], Promise.resolve([] as (boolean | undefined)[]));
    assert.deepEqual(await xem(), [false, false, false]);
    await Promise.all([a, b].map((id) => t.svc.start(id))); await set(a, 'hatch_sess', '.muse.ai', 30); await set(b, 'hatch_sess', '.muse.ai.vd.test', 30); await set(b, 'datr', '.muse.ai', 30);
    assert.deepEqual(await xem(), [true, false, false], 'đang mở'); await Promise.all([t.svc.stop(a), t.svc.stop(b)]); for (let i = 0; i < 100 && Object.keys(t.svc.states()).length; i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(await xem(), [true, false, false], 'đã đóng'); assert.deepEqual(await xem(new MuseLogin(t.svc)), [true, false, false], 'app vừa mở lại');
    await t.svc.start(a); await set(a, 'hatch_sess', '.muse.ai', -1); assert.deepEqual(await xem(new MuseLogin(t.svc)), [false, false, false], 'đã đăng xuất');
  } finally { await t.dispose(); await w.close(); }
});
