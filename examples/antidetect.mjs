// Ví dụ Node: tạo hồ sơ, mở, điều khiển bằng Playwright, đóng lại.
// Cài: npm install playwright-core
// Chạy (PowerShell): $env:ANTIDETECT_TOKEN = "token trong Cài đặt"; node antidetect.mjs
import { chromium } from 'playwright-core';
const base = process.env.ANTIDETECT_API ?? 'http://127.0.0.1:35111/v1', token = process.env.ANTIDETECT_TOKEN;
async function call(method, path, body) {
  const r = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), data = await r.json();
  if (!r.ok) throw new Error(`${r.status}: ${data.error}`);
  return data;
}
// Có proxy thì thêm vào rồi gắn cho hồ sơ:
// const [proxyId] = (await call('POST', '/proxies', { text: 'host:port:user:pass', kind: 'http' })).ids;
const [profile] = await call('POST', '/profiles', { name: 'Thử Node', folder: 'Thử' });
const run = await call('POST', `/profiles/${profile.id}/start`);
console.log('Cảnh báo:', run.warnings);
try {
  const browser = await chromium.connectOverCDP(run.wsEndpoint);
  const page = await browser.contexts()[0].newPage(); // dùng context có sẵn, đừng tạo context mới: nó không có cookie của hồ sơ
  await page.goto(process.env.ANTIDETECT_URL ?? 'https://example.com');
  console.log('Tiêu đề:', await page.title());
  await browser.close(); // chỉ ngắt điều khiển
} finally { await call('POST', `/profiles/${profile.id}/stop`); }
console.log('Số cookie:', (await call('GET', `/profiles/${profile.id}/cookies`)).length);
await call('DELETE', `/profiles/${profile.id}`); // vào thùng rác, còn khôi phục được
