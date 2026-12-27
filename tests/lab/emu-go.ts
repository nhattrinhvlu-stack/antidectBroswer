// Mở một trang trong Chrome của máy ảo Android và chờ tới khi có chuỗi cần thấy. Dùng: node tests/lab/emu-go.ts <url> <chuỗi chờ> <giây> <file ra>
import { writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core';
const [url, want, secs, out] = process.argv.slice(2), b = await chromium.connectOverCDP('http://127.0.0.1:9333'), page = b.contexts()[0]!.pages()[0]!;
await page.goto(url!, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => console.log('goto', String(e).slice(0, 100)));
let text = ''; for (let i = 0; i < Number(secs) / 3; i++) { await new Promise((r) => setTimeout(r, 3000)); text = await page.evaluate(() => document.body.innerText).catch(() => ''); if (text.includes(want!)) break; }
writeFileSync(out!, page.url() + '\n' + text, 'utf8'); console.log(text.includes(want!) ? 'ok' : 'CHƯA THẤY', text.length, text.slice(0, 120).replace(/\n/g, ' ')); process.exit(0);
