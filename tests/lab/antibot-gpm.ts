// Chấm một hồ sơ nháp GPMLogin trên anti.bot: mở tab bằng /json/new (không gắn trình gỡ lỗi), chờ trang chấm xong mới nối vào đọc. node tests/lab/antibot-gpm.ts <id hồ sơ nháp> [giây]
import { writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core';
const id = process.argv[2]!, secs = Number(process.argv[3] ?? 55), api = 'http://127.0.0.1:9495/api/v1', get = async (p: string) => (await fetch(api + p)).json() as any;
try { const r = await get('/profiles/start/' + id); if (!r.data?.remote_debugging_address && !r.data?.websocket_debugging_url) throw new Error('GPM: ' + JSON.stringify(r).slice(0, 300));
  const host = (r.data.remote_debugging_address ?? new URL(r.data.websocket_debugging_url).host).replace('localhost', '127.0.0.1'); console.log('lõi:', r.data.browser_version ?? r.data.browser?.version ?? '?');
  const tab = await fetch(`http://${host}/json/new?https://anti.bot/`, { method: 'PUT' }); console.log('mở tab:', tab.status); await new Promise((x) => setTimeout(x, secs * 1000));
  const b = await chromium.connectOverCDP('http://' + host), page = b.contexts()[0]!.pages().find((x) => x.url().includes('anti.bot'))!, text: string = await page.evaluate(() => document.body.innerText);
  writeFileSync('.data/antibot-gpm.txt', text, 'utf8'); await page.screenshot({ path: '.data/antibot-gpm.png' }).catch(() => {});
  const pick = (re: RegExp) => text.match(re)?.[0]?.replace(/\n/g, ' / ') ?? '-';
  console.log(JSON.stringify({ kyTu: text.length, ruiRo: pick(/(RỦI RO PHIÊN|SESSION RISK)\n.*\n.*/), timThay: pick(/(CHÚNG TÔI TÌM THẤY GÌ|WHAT WE FOUND)(\n.*){1,5}?(?=\n(TÓM TẮT|SUMMARY))/), chongPhatHien: pick(/(Chống phát hiện|Antidetect)\n.*\n.*\n.*/), tuDong: pick(/(Tự động hóa|Automation)\n.*\n.*\n.*/), toanVen: pick(/(Tính toàn vẹn của dấu vân tay|Fingerprint Integrity)\n.*\n.*/), doHoa: pick(/(Tính toàn vẹn đồ họa|Graphics Integrity)\n.*\n.*\n.*/), beMat: pick(/(Bề mặt trình duyệt|Browser Surface)\n.*\n.*\n.*/), card: pick(/ANGLE \([^)]{0,120}\)/), ua: pick(/Mozilla\/5\.0[^|\n]{0,140}/) }, null, 1));
  const s = await b.newBrowserCDPSession(); await s.send('Browser.close').catch(() => {});
} catch (e) { console.log('LỖI:', (e as Error).message.slice(0, 300)); } finally { await get('/profiles/stop/' + id).catch(() => {}); } process.exit(0);
