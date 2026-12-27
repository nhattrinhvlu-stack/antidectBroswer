// Hồ sơ điện thoại: click() ngay sau khi trang vừa tải (chưa chờ gì) có bị treo không. Dùng: node tests/lab/phone-click2.ts [desktop]
import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts';
const t = tempService([]);
try { const p = t.svc.store.createProfile({ name: 'C', device: process.argv[2] === 'desktop' ? undefined : 'android', engine: t.svc.defaultEngine() } as any), run = await t.svc.start(p.id, { automation: true }), b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages()[0]!;
  if (process.env.MIN) { const c = await b.newBrowserCDPSession(), w = await c.send('Browser.getWindowForTarget', { targetId: (await (await page.context().newCDPSession(page)).send('Target.getTargetInfo')).targetInfo.targetId } as any); await c.send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'minimized' } }); await page.waitForTimeout(1500); console.log('đã thu nhỏ cửa sổ; visibility =', await page.evaluate('document.visibilityState')); }
  for (let i = 0; i < 3; i++) { await page.goto('https://quotes.toscrape.com/tag/love/', { waitUntil: 'domcontentloaded' }); const next = page.getByRole('link', { name: /next/i }).first(), before = page.url(), t0 = Date.now(); let err = '';
    if (i % 2) await next.scrollIntoViewIfNeeded().catch(() => {});
    try { await next.click({ timeout: 6000 }); } catch (e) { err = String(e).split('\n').slice(0, 12).join(' / ').slice(0, 700); }
    const dt = Date.now() - t0; await page.waitForTimeout(1200); console.log(i, i % 2 ? 'scroll+click' : 'click', page.url() !== before ? 'CHUYỂN TRANG' : 'KHÔNG CHUYỂN', dt + 'ms', err); }
  await b.close(); } finally { await t.dispose(); }
process.exit(0);
