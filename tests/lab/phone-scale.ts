// Hồ sơ điện thoại: tỉ lệ thu phóng trang sau khi tải lại. Dùng: node tests/lab/phone-scale.ts
import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts'; import { parsePhone } from '../../src/core/phones.ts';
const t = tempService([]);
try { const p = t.svc.store.createProfile({ name: 'C', device: 'android', engine: t.svc.defaultEngine() } as any), run = await t.svc.start(p.id, { automation: true }), b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages()[0]!;
  const vv = async (tag: string) => console.log(tag.padEnd(34), await page.evaluate('JSON.stringify({ scale: +visualViewport.scale.toFixed(3), vw: Math.round(visualViewport.width), inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], screen: [screen.width, screen.height], docW: document.documentElement.clientWidth })'));
  console.log('máy mẫu rộng', parsePhone(p.phone!)!.width);
  for (const U of ['https://quotes.toscrape.com/tag/love/', 'https://vi.wikipedia.org/wiki/Hà_Nội']) { console.log(U);
    await page.goto(U, { waitUntil: 'load' }); await vv('  mở lần đầu'); await page.reload({ waitUntil: 'load' }); await vv('  reload'); await page.goto(U, { waitUntil: 'load' }); await vv('  goto cùng địa chỉ');
    await page.evaluate('location.reload()'); await page.waitForTimeout(2500); await vv('  location.reload()'); await page.goto('about:blank'); await page.goto(U, { waitUntil: 'load' }); await vv('  sau about:blank'); await page.goBack({ waitUntil: 'load' }); await page.goForward({ waitUntil: 'load' }); await vv('  lùi rồi tiến'); }
  await b.close(); } finally { await t.dispose(); }
process.exit(0);
