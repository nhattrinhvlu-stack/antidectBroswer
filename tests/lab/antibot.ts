// Chấm hồ sơ nháp trên anti.bot như khi mở tay: trang tự chạy xong rồi mới nối vào đọc kết quả. node tests/lab/antibot.ts [gpuMode,gpuMode...] [giây chờ]
import { writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts';
const t = tempService(GEO_URLS); t.svc.store.gpuVendor = (process.argv[4] ?? '') as any; const modes = (process.argv[2] ?? 'varied').split(','), secs = Number(process.argv[3] ?? 50);
try { await Promise.all(modes.map(async (gpuMode: any, i) => { await new Promise((r) => setTimeout(r, i * 1500));
  const p = t.svc.store.createProfile({ name: 'AB' + i, gpuMode, device: (process.env.DEVICE ?? 'desktop') as any /* DEVICE=android: hồ sơ điện thoại */, startUrl: 'https://anti.bot/', engine: t.svc.defaultEngine() }), run = await t.svc.start(p.id, { automation: true });
  await new Promise((r) => setTimeout(r, secs * 1000)); // chưa nối CDP trong lúc trang đang chấm
  const b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages().find((x) => x.url().includes('anti.bot'))!; const text: string = await page.evaluate(() => document.body.innerText);
  writeFileSync(`.data/antibot-${i}.txt`, text, 'utf8'); await page.screenshot({ path: `.data/antibot-${i}.png` }).catch(() => {});
  const pick = (re: RegExp) => text.match(re)?.[0]?.replace(/\n/g, ' / ') ?? '-';
  console.log(JSON.stringify({ i, gpuMode, ruiRo: pick(/RỦI RO PHIÊN\n.*\n.*/), tuDong: pick(/Tự động hóa\n.*\n.*\n.*/), chongPhatHien: pick(/Chống phát hiện\n.*\n.*\n.*/), toanVen: pick(/Tính toàn vẹn của dấu vân tay\n.*\n.*/), danhTinh: pick(/Danh tính trình duyệt\n.*/), beMat: pick(/Bề mặt trình duyệt\n.*\n.*\n.*/), doHoa: pick(/Tính toàn vẹn đồ họa\n.*\n.*\n.*/) }, null, 1)); await b.close(); })); } finally { await t.dispose(); } process.exit(0);
