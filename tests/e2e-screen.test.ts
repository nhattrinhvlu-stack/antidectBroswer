// Hồ sơ máy tính có màn hình riêng: trang web thấy đúng màn hình đó ở mọi nơi, cửa sổ không bao giờ lớn hơn nó.
import assert from 'node:assert/strict'; import { test } from 'node:test';
import { attach, site, tempService } from './helpers.ts';
const READ = `(() => ({ s: [screen.width, screen.height, screen.availWidth, screen.availHeight, screen.availLeft, screen.availTop], ext: screen.isExtended, dpr: devicePixelRatio, inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], pos: [screenX, screenY],
  mq: (w, h) => matchMedia('(device-width: ' + w + 'px) and (device-height: ' + h + 'px)').matches }))()`;
test('màn hình riêng: screen, vùng làm việc, media query, khung con, cửa sổ mới, phóng to đều khớp', async () => {
  const web = await site(), t = tempService([web.url + '/geo']); t.svc.store.display = { width: 2560, height: 1600, scale: 1 };
  try {
    const ps = t.svc.create({ name: 'M' }, 6), seen = new Set<string>();
    for (const p0 of ps.slice(0, 3)) {
      const r = await t.svc.start(p0.id, { automation: true }), p = t.svc.store.profile(p0.id), [w, h] = p.screen.split(',').map(Number) as [number, number], tag = `${p.name} ${w}x${h}: `; assert.match(p.screen, /^\d+,\d+$/, 'lần mở đầu phải chọn và lưu màn hình'); assert.ok(w <= 2560 && h <= 1600); seen.add(p.screen);
      const { b, ctx, page } = await attach(r.wsEndpoint!); await page.goto(web.url + '/probe'); const m: any = await page.evaluate(READ);
      assert.deepEqual(m.s.slice(0, 3), [w, h, w], tag + 'screen'); assert.ok([40, 48].includes(h - m.s[3]), tag + 'thanh tác vụ: ' + (h - m.s[3])); assert.deepEqual(m.s.slice(4), [0, 0]); assert.equal(m.ext, false, tag + 'không khai màn hình phụ');
      assert.ok(await page.evaluate(`matchMedia('(device-width: ${w}px) and (device-height: ${h}px)').matches`), tag + 'media query');
      assert.ok(m.outer[0] <= w && m.outer[1] <= m.s[3] && m.inner[0] <= m.outer[0] && m.inner[1] < m.outer[1], tag + 'cửa sổ nằm gọn trong màn hình: ' + JSON.stringify(m)); assert.ok(m.pos[0] >= 0 && m.pos[0] + m.outer[0] <= w + 16, tag + 'vị trí cửa sổ ' + m.pos);
      const fr: any = await page.frames()[1]!.evaluate('[screen.width, screen.height, screen.availHeight]'); assert.deepEqual(fr, [w, h, m.s[3]], tag + 'khung con');
      const [pop] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(`void window.open('${web.url}/', '_blank', 'popup,width=400,height=300')`)]); await pop.waitForLoadState(); assert.deepEqual(await pop.evaluate('[screen.width, screen.height, screen.availHeight]'), [w, h, m.s[3]], tag + 'cửa sổ mới'); await pop.close();
      // Phóng to: vẫn không vượt màn hình đã khai
      const cdp = await b.newBrowserCDPSession(), { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId: (await (await ctx.newCDPSession(page)).send('Target.getTargetInfo')).targetInfo.targetId } as any);
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'maximized' } }); await page.waitForTimeout(1200); const mx: any = await page.evaluate(READ);
      assert.ok(mx.inner[0] <= w && mx.inner[1] <= mx.s[3], tag + 'phóng to mà trang rộng hơn màn hình: ' + JSON.stringify(mx)); assert.ok(mx.inner[0] >= w - 2, tag + 'phóng to phải lấp đầy chiều rộng: ' + JSON.stringify(mx)); assert.deepEqual(mx.s, m.s);
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }); await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: 3000, height: 2500 } }).catch(() => {}); await page.waitForTimeout(800); const big: any = await page.evaluate(READ);
      assert.ok(big.inner[0] <= w && big.inner[1] <= big.s[3], tag + 'kéo to tay mà vượt màn hình: ' + JSON.stringify(big));
      await b.close(); await t.svc.stop(p.id);
      const again = await t.svc.start(p.id, { automation: true }), a2 = await attach(again.wsEndpoint!); await a2.page.goto(web.url + '/'); assert.deepEqual((await a2.page.evaluate(READ) as any).s, m.s, tag + 'mở lại vẫn cùng màn hình'); await a2.b.close(); await t.svc.stop(p.id);
    }
    // Hồ sơ cũ (screen rỗng) và hồ sơ điện thoại không bị ảnh hưởng
    const old = ps[5]!; t.svc.store.setScreen(old.id, ''); const ro = await t.svc.start(old.id, { automation: true }), ao = await attach(ro.wsEndpoint!); await ao.page.goto(web.url + '/'); const mo: any = await ao.page.evaluate(READ); assert.equal(t.svc.store.profile(old.id).screen, '', 'hồ sơ cũ không bị gán màn hình'); await ao.b.close(); await t.svc.stop(old.id);
    console.log('  màn hình đã gặp:', [...seen].join(' | '), '| hồ sơ cũ thấy', mo.s.slice(0, 2).join('x'));
    // Sang máy có màn hình nhỏ hơn: chọn lại và cảnh báo
    const mv = ps[4]!; t.svc.store.setScreen(mv.id, '2560,1440'); t.svc.store.display = { width: 1920, height: 1080, scale: 1 }; const rm = await t.svc.start(mv.id, { automation: true }); assert.ok(rm.warnings.some((x) => /Màn hình máy này nhỏ hơn/.test(x)), 'phải cảnh báo: ' + rm.warnings); const [w2, h2] = t.svc.store.profile(mv.id).screen.split(',').map(Number) as [number, number]; assert.ok(w2 <= 1920 && h2 <= 1080); await t.svc.stop(mv.id);
  } finally { await t.dispose(); web.close(); }
});
