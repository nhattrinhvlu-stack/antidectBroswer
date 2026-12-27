// Đọc trang đang mở trong Chrome của máy ảo Android (adb forward tcp:9333 localabstract:chrome_devtools_remote). Dùng: node tests/lab/emu-read.ts <file ra> [biểu thức JS]
import { writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core';
const b = await chromium.connectOverCDP('http://127.0.0.1:9333'), page = b.contexts()[0]!.pages()[0]!;
const out = process.argv[3] ? JSON.stringify(await page.evaluate(process.argv[3]), null, 1) : page.url() + '\n' + await page.evaluate(() => document.body.innerText);
writeFileSync(process.argv[2]!, out, 'utf8'); console.log('ok', out.length); process.exit(0);
