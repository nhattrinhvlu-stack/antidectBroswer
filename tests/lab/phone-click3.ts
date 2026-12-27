// Hồ sơ điện thoại: mở cùng một địa chỉ hai lần rồi click. Dùng: node tests/lab/phone-click3.ts [desktop]
import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts';
const t = tempService([]);
try { const p = t.svc.store.createProfile({ name: 'C', device: process.argv[2] === 'desktop' ? undefined : 'android', engine: t.svc.defaultEngine() } as any), run = await t.svc.start(p.id, { automation: true }), b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages()[0]!;
  const vv = () => page.evaluate('JSON.stringify({ scale: +visualViewport.scale.toFixed(3), vw: Math.round(visualViewport.width), vh: Math.round(visualViewport.height), offT: Math.round(visualViewport.offsetTop), pageT: Math.round(visualViewport.pageTop), scrollY: Math.round(scrollY), inner: [innerWidth, innerHeight] })');
  const U = 'https://quotes.toscrape.com/tag/love/';
  for (const step of ['lần đầu', 'cùng địa chỉ lần 2', 'cùng địa chỉ lần 3', 'sau khi sang trang khác rồi quay lại']) { if (step.startsWith('sau')) await page.goto('https://quotes.toscrape.com/tag/life/', { waitUntil: 'domcontentloaded' });
    await page.goto(U, { waitUntil: 'domcontentloaded' }); const next = page.getByRole('link', { name: /next/i }).first(), t0 = Date.now(); let err = ''; const v0 = await vv();
    try { await next.click({ timeout: 5000 }); } catch (e) { err = String(e).split('\n').filter((l) => /intercepts|Timeout/.test(l)).slice(0, 2).join(' / ').slice(0, 200); }
    await page.waitForTimeout(1500); const moved = page.url() !== U; const v1 = moved ? '' : await vv(); console.log(step.padEnd(36), moved ? 'CHUYỂN TRANG' : 'KHÔNG CHUYỂN', Date.now() - t0 + 'ms', '\n   trước:', v0, '\n   sau:  ', v1, err); if (moved) await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {}); }
  await b.close(); } finally { await t.dispose(); }
process.exit(0);
