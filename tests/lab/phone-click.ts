// Hồ sơ điện thoại: click() của Playwright vào một liên kết ở cuối trang có chuyển trang không. Dùng: node tests/lab/phone-click.ts [desktop]
import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts';
const t = tempService([]);
try { const p = t.svc.store.createProfile({ name: 'C', device: process.argv[2] === 'desktop' ? undefined : 'android', engine: t.svc.defaultEngine() } as any), run = await t.svc.start(p.id, { automation: true }), b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages()[0]!;
  if (process.env.COVER) { const d = t.svc.store.createProfile({ name: 'D', engine: t.svc.defaultEngine() } as any); await t.svc.start(d.id, { automation: true }); await new Promise((r) => setTimeout(r, 2500)); console.log('đã mở cửa sổ khác đè lên; visibility =', await page.evaluate('document.visibilityState')); }
  for (const how of ['click', 'scroll+click', 'tap-giữa']) { await page.goto('https://quotes.toscrape.com/tag/love/', { waitUntil: 'domcontentloaded' }); const next = page.getByRole('link', { name: /next/i }).first(), before = page.url(), box0 = await next.boundingBox();
    await page.evaluate(`window.__ev = []; for (const t of ['pointerdown','touchstart','touchend','touchcancel','pointercancel','mousedown','click','scroll']) addEventListener(t, (e) => __ev.push(t + (e.pointerType ? ':' + e.pointerType : '')), true)`);
    const t0 = Date.now(); let err = '';
    try { if (how === 'scroll+click') await next.scrollIntoViewIfNeeded(); if (how === 'tap-giữa') { await next.scrollIntoViewIfNeeded(); await page.waitForTimeout(600); } await next.click({ timeout: 6000 }); } catch (e) { err = String(e).split('\n')[0]!.slice(0, 90); }
    const ev = await page.evaluate('window.__ev && __ev.join(" ")').catch(() => '(trang đã chuyển)'); await page.waitForTimeout(2500);
    console.log(how.padEnd(13), page.url() !== before ? 'CHUYỂN TRANG' : 'KHÔNG CHUYỂN', Date.now() - t0 + 'ms', '| hộp ban đầu', JSON.stringify(box0 && { y: Math.round(box0.y), h: Math.round(box0.height) }), '| khung nhìn', JSON.stringify(page.viewportSize()), await page.evaluate('innerHeight').catch(() => '?'), '| sự kiện:', ev, err); }
  await b.close(); } finally { await t.dispose(); }
process.exit(0);
