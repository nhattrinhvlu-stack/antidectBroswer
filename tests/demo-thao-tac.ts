// Chạy thử: mở một hồ sơ nháp bằng API rồi thao tác như người dùng script sẽ làm. node tests/demo-thao-tac.ts
import { chromium } from 'playwright-core'; import { startApi } from '../src/core/api.ts'; import { site, tempService } from './helpers.ts';
const web = await site({ ip: '203.0.113.7', country: 'VN', timezone: 'Asia/Ho_Chi_Minh' }), t = tempService([web.url + '/geo']), api = await startApi(t.svc, 0, 'tok'), base = `http://127.0.0.1:${(api.address() as any).port}/v1`;
const call = async (m: string, p: string, b?: unknown) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer tok' }, body: b ? JSON.stringify(b) : undefined }), d: any = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
try {
  const [p] = await call('POST', '/profiles', { name: 'Nháp thao tác' }), run = await call('POST', `/profiles/${p.id}/start`); console.log('cảnh báo:', run.warnings);
  const b = await chromium.connectOverCDP(run.wsEndpoint), page = await b.contexts()[0].newPage();
  await page.goto('https://vi.wikipedia.org/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  const box = page.locator('input[name=search]:visible').first(); if (!(await box.isVisible().catch(() => false))) await page.locator('a.search-toggle:visible, #p-search a:visible').first().click({ timeout: 8000 }); await box.click({ timeout: 8000 }); await box.pressSequentially('Trình duyệt web', { delay: 60 }); await page.keyboard.press('Enter');
  await page.waitForLoadState('domcontentloaded'); await page.waitForTimeout(1500);
  console.log('tiêu đề:', await page.title()); console.log('đoạn đầu:', (await page.locator('#mw-content-text p').filter({ hasText: /\S{20}/ }).first().innerText()).slice(0, 220));
  console.log('trình duyệt tự khai:', await page.evaluate(() => ({ webdriver: navigator.webdriver, ua: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0], ngonNgu: navigator.language, muiGio: Intl.DateTimeFormat().resolvedOptions().timeZone })));
  await page.screenshot({ path: process.argv[2] ?? 'demo.png' }); await b.close(); await call('POST', `/profiles/${p.id}/stop`);
} finally { api.closeAllConnections(); api.close(); await t.dispose(); web.close(); }
