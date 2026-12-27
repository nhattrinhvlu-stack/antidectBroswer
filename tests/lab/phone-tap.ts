// Hồ sơ điện thoại nháp: bấm chuột và chạm qua công cụ tự động, in ra các sự kiện trang nhận được. node tests/lab/phone-tap.ts
import { createServer } from 'node:http'; import type { AddressInfo } from 'node:net'; import { attach, tempService } from '../helpers.ts';
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><button id="b" style="width:200px;height:120px">Chạm</button><div style="height:3000px"></div><script>window.ev = []; for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'mousemove', 'click', 'wheel', 'scroll']) document.addEventListener(t, (e) => ev.push(t + (e.pointerType ? ':' + e.pointerType : '')), true);</script>`); });
await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t = tempService([]); try { const p = t.svc.store.createProfile({ name: 'M', seed: 11, device: 'android', engine: t.svc.defaultEngine() }), r = await t.svc.start(p.id, { automation: true }), { b, ctx, page } = await attach(r.wsEndpoint!); await page.goto(url);
  const take = async (what: string) => { await sleep(700); console.log(what, '->', (await page.evaluate('window.ev.splice(0).join(" ")')) || '(không có gì)'); };
  await page.mouse.click(60, 50); await take('mouse.click');
  await page.mouse.move(60, 50); await page.mouse.down(); await sleep(120); await page.mouse.up(); await take('mouse down, chờ, up');
  await page.locator('#b').click(); await take('locator.click');
  await page.locator('#b').tap().then(() => take('locator.tap'), (e) => console.log('locator.tap LỖI', String(e).split('\n')[0]));
  const cdp = await ctx.newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y: 50 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await take('CDP touch');
  await page.mouse.wheel(0, 600); await take('mouse.wheel'); console.log('scrollY', await page.evaluate('scrollY'));
  await b.close(); } finally { srv.close(); await t.dispose(); }
process.exit(0);
