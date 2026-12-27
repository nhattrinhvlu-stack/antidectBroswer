import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { mkdirSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { test } from 'node:test'; import { dirInUse } from '../src/core/launcher.ts'; import { attach, site, tempService } from './helpers.ts';
const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
test('cookie: giữ qua lần mở lại, chuyển hồ sơ, sao lưu, tách biệt', async () => {
  const web = await site(), t = tempService([web.url + '/geo']);
  try {
    const [a, b2] = t.svc.create({ name: 'C' }, 2); let r = await t.svc.start(a!.id, { automation: true }); let x = await attach(r.wsEndpoint!); await page(x, web.url); await x.page.evaluate("document.cookie='giu=1;max-age=99999';document.cookie='phien=2';localStorage.k='v'"); await x.b.close(); await t.svc.stop(a!.id);
    r = await t.svc.start(a!.id, { automation: true }); x = await attach(r.wsEndpoint!); await page(x, web.url); const c = await x.page.evaluate('document.cookie'); assert.match(c as string, /giu=1/); assert.match(c as string, /phien=2/, 'cookie phiên phải còn để không mất đăng nhập'); assert.equal(await x.page.evaluate('localStorage.k'), 'v'); await x.b.close(); await t.svc.stop(a!.id);
    const cookies = await t.svc.exportCookies(a!.id); assert.equal(cookies.length, 2); assert.equal((await t.svc.exportCookies(b2!.id)).length, 0, 'hồ sơ khác không được thấy cookie');
    await t.svc.importCookies(b2!.id, JSON.stringify(cookies.filter((k) => k.name === 'giu'))); assert.equal((await t.svc.exportCookies(b2!.id))[0]?.value, '1');
    const n = web.hits.length, bak = await t.svc.exportBackup([a!.id], 'matkhau123'), [re] = await t.svc.importBackup(bak, 'matkhau123'); assert.notEqual(re!.id, a!.id); assert.ok((await t.svc.exportCookies(re!.id)).some((k) => k.name === 'giu')); assert.equal(web.hits.length, n, 'sao lưu không được tạo truy cập mạng');
  } finally { web.close(); await t.dispose(); }
});
const page = (x: any, u: string) => x.page.goto(u + '/');
test('trình duyệt bị tắt đột ngột rồi mở lại được', async () => {
  const web = await site(), t = tempService([web.url + '/geo']);
  try { const p = t.svc.create({})[0]!; const r = await t.svc.start(p.id, { automation: true }), x = await attach(r.wsEndpoint!); await page(x, web.url); await x.page.evaluate("document.cookie='k=1;max-age=9999'"); await assert.rejects(t.svc.start(p.id), /đang mở/); await sleep(31_000); spawn('taskkill', ['/PID', String(t.svc.session(p.id)!.child.pid), '/T', '/F']); await t.svc.session(p.id)!.exited; await sleep(300); assert.deepEqual(t.svc.states(), {}); assert.ok((await t.svc.exportCookies(p.id)).some((c) => c.name === 'k'), 'cookie đã ghi đĩa phải còn'); } finally { web.close(); await t.dispose(); }
});
test('app quản lý chết thì trình duyệt không bị bỏ rơi', async () => {
  const t = tempService([]); try { const p = t.svc.create({})[0]!; const code = `import{launch}from'./src/core/launcher.ts';const s=await launch(${JSON.stringify({ exe: t.svc.engines.exe(p.engine), dir: t.svc.dir(p.id), profile: p, geo: null, proxy: null })});console.log('ok');setInterval(()=>{},999)`; const k = spawn(process.execPath, ['--input-type=module-typescript', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => k.stdout.once('data', r)); assert.equal(dirInUse(t.svc.dir(p.id)), true, 'phải nhận ra hồ sơ đang mở'); k.kill('SIGKILL'); let free = false; for (let i = 0; i < 40 && !free; i++) { await sleep(250); free = !dirInUse(t.svc.dir(p.id)); } assert.ok(free, 'trình duyệt phải tự đóng'); } finally { await t.dispose(); }
});
test('nạp tiện ích từ thư mục', async () => {
  const web = await site(), t = tempService([web.url + '/geo']); try { const e = join(t.dir, 'ext'); mkdirSync(e); writeFileSync(join(e, 'manifest.json'), '{"manifest_version":3,"name":"t","version":"1","content_scripts":[{"matches":["<all_urls>"],"js":["c.js"]}]}'); writeFileSync(join(e, 'c.js'), "document.documentElement.dataset.ext='1'"); const p = t.svc.create({ extensions: e })[0]!, x = await attach((await t.svc.start(p.id, { automation: true })).wsEndpoint!); await page(x, web.url); assert.equal(await x.page.evaluate('document.documentElement.dataset.ext'), '1'); await x.b.close(); } finally { web.close(); await t.dispose(); }
});
