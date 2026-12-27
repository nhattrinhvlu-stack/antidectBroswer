// Tách nguyên nhân anti.bot bắt đồ họa: mỗi hồ sơ nháp một tổ hợp card khai + độ lệch ảnh WebGL. Mở như mở tay, chấm xong mới nối vào đọc.
// node tests/lab/antibot-matrix.ts [giây] "<tên>=<gpu>|<ảnh>" ...   (gpu rỗng + chế độ real: tên bắt đầu bằng "real")
import { writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts';
const t = tempService(GEO_URLS), secs = Number(process.argv[2] ?? 60), specs = process.argv.slice(3).map((s) => { const [name, rest = ''] = s.split('='), [gpu = '', image = ''] = rest.split('|'); return { name: name!, gpu, image }; });
try { const rows = await Promise.all(specs.map(async (s, i) => { await new Promise((r) => setTimeout(r, i * 2500));
  const p = t.svc.store.createProfile({ name: s.name, gpuMode: s.name.startsWith('real') ? 'real' : 'varied', ...(s.name.startsWith('real') ? {} : { gpu: s.gpu, webglImage: s.image }), startUrl: 'https://anti.bot/', engine: t.svc.defaultEngine() } as any), run = await t.svc.start(p.id, { automation: true });
  await new Promise((r) => setTimeout(r, secs * 1000));
  const b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages().find((x) => x.url().includes('anti.bot'))!; const text: string = await page.evaluate(() => document.body.innerText);
  writeFileSync(`.data/ab-${s.name}.txt`, text, 'utf8'); await b.close();
  const pick = (re: RegExp, n = 1) => (text.match(re)?.[0] ?? '-').split('\n').slice(1, 1 + n).join(' ').slice(0, 70);
  return { name: s.name, gpu: t.svc.store.profile(p.id).gpu.split(',').pop(), anh: t.svc.store.profile(p.id).webglImage, chong: pick(/(Chống phát hiện|Antidetect)\n.*\n.*/, 2), doHoa: pick(/(Tính toàn vẹn đồ họa|Graphics Integrity)\n.*\n.*/, 2), gia: pick(/(Tính toàn vẹn của dấu vân tay|Fingerprint Integrity)\n.*/), beMat: pick(/(Bề mặt trình duyệt|Browser Surface)\n.*\n.*/, 2), thay: (text.match(/(CHÚNG TÔI TÌM THẤY GÌ|WHAT WE FOUND)\n([\s\S]*?)\n(TÓM TẮT|SUMMARY)/)?.[2] ?? '-').replace(/\n/g, ' / ').slice(0, 200) }; }));
  for (const r of rows) console.log(JSON.stringify(r)); } finally { await t.dispose(); } process.exit(0);
