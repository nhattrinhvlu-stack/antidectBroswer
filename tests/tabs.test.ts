// Việc Muse mở hồ sơ với một tab trống, xong thì không để lại tab; đăng nhập (kể cả cookie phiên) vẫn còn.
import assert from 'node:assert/strict'; import { fork } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { test } from 'node:test';
import { Auto, type Child } from '../src/core/auto.ts'; import { MUSE_CHROME_FILE } from '../src/core/muse-script.ts'; import { attach, site, tempService } from './helpers.ts';
const child = (arg: string): Child => { const c = fork(resolve('src/runner.ts'), [arg], { stdio: 'ignore' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; }, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
test('dọn tab khi Muse nhận việc và khi làm xong', async () => {
  const web = await site(), t = tempService([web.url + '/geo']); try {
    const auto = new Auto(t.svc, t.dir, child), p = t.svc.store.createProfile({ name: 'A', engine: t.svc.defaultEngine() });
    const urls = async (mo: string[] = []) => { const r = await t.svc.start(p.id, { automation: true }), a = await attach(r.wsEndpoint!); await sleep(1500); const u = a.ctx.pages().map((x) => x.url()).filter((x) => x.startsWith(web.url)).map((x) => x.slice(web.url.length)).sort(); for (const m of mo) { const q = await a.ctx.newPage(); await q.goto(web.url + m); await q.evaluate(() => { document.cookie = 'phien=con'; }); } if (mo.length) await sleep(2500); await a.b.close(); await t.svc.stop(p.id); return u; };
    const viet = (file: string, sau = '') => writeFileSync(join(auto.dir, file), `export default async function ({ page, context, sleep }) { await sleep(1500); const tab = context.pages().map((x) => x.url()).filter((x) => x.startsWith('${web.url}')).length; const q = await context.newPage(); await q.goto('${web.url}/muse'); const ck = await q.evaluate(() => document.cookie); await sleep(2500); ${sau} return { tab, ck }; }`);
    const chay = async (file: string) => { auto.run(file, [p.id], {}, {}); return (await auto.done()).items[0]!; };
    await urls(['/a', '/b']); assert.deepEqual(await urls(), ['/a', '/b'], 'mở bằng tay vẫn có lại tab cũ');
    viet(MUSE_CHROME_FILE); const r = await chay(MUSE_CHROME_FILE); assert.equal(r.state, 'done', r.error); assert.deepEqual(JSON.parse(r.result), { tab: 0, ck: 'phien=con' }); assert.deepEqual(await urls(), [], 'làm xong thì không để lại tab');
    viet(MUSE_CHROME_FILE, "throw new Error('Muse cần bạn làm: đăng nhập');"); assert.equal((await chay(MUSE_CHROME_FILE)).state, 'error'); assert.deepEqual(await urls(), ['/muse'], 'cần bạn xử lý thì giữ tab');
    viet('khac.mjs'); const k = await chay('khac.mjs'); assert.equal(JSON.parse(k.result).tab, 1, 'kịch bản khác không bị dọn tab');
  } finally { await t.dispose(); web.close(); }
});
