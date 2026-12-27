// Chấm một hồ sơ nháp GoLogin (Orbita) trên anti.bot. Token đọc từ file, chỉ gửi tới api.gologin.com, không in ra.
// Cần app GoLogin đang mở. node tests/lab/antibot-gologin.ts .data/gologin-token.txt [giây] [id hồ sơ có sẵn]
import { readFileSync, writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core';
const token = readFileSync(process.argv[2]!, 'utf8').trim(), secs = Number(process.argv[3] ?? 60), cloud = 'https://api.gologin.com', local = 'http://127.0.0.1:36912';
if (!token || /DAN-TOKEN/.test(token)) { console.log('Chưa có token trong file'); process.exit(1); }
const call = async (base: string, m: string, p: string, b?: unknown) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined, signal: AbortSignal.timeout(120000) }), t = await r.text(); let d: any; try { d = JSON.parse(t); } catch { d = t; } if (!r.ok) throw new Error(`${m} ${p} -> ${r.status} ${t.slice(0, 300)}`); return d; };
let id = process.argv[4] ?? '', made = false;
try {
  if (!id) { const p = await call(cloud, 'POST', '/browser/quick', { os: 'win', name: 'Nhap anti.bot (Claude)' }); id = p.id ?? p._id; made = true; console.log('tạo hồ sơ nháp:', id ? 'xong' : JSON.stringify(p).slice(0, 200)); if (!id) throw new Error('Không thấy id'); }
  let run = await call(local, 'POST', '/browser/start-profile', { profileId: id, sync: true }); for (let k = 0; k < 3 && !run.wsUrl; k++) { await new Promise((x) => setTimeout(x, 8000)); run = await call(local, 'POST', '/browser/start-profile', { profileId: id, sync: true }); } if (!run.wsUrl) throw new Error('GoLogin không trả wsUrl: ' + JSON.stringify(run).slice(0, 200));
  const host = new URL(run.wsUrl).host.replace('localhost', '127.0.0.1'), tab = await fetch(`http://${host}/json/new?https://anti.bot/`, { method: 'PUT' }); const tid = (await tab.json().catch(() => ({})) as any).id; if (tid) await fetch(`http://${host}/json/activate/${tid}`).catch(() => {}); console.log('mở tab:', tab.status, tid ? 'đã đưa lên trước' : ''); await new Promise((x) => setTimeout(x, secs * 1000));
  const b = await chromium.connectOverCDP('http://' + host), page = b.contexts()[0]!.pages().find((x) => x.url().includes('anti.bot'))!, text: string = await page.evaluate(() => document.body.innerText);
  writeFileSync(`.data/antibot-gologin-${id.slice(-4)}.txt`, text, 'utf8'); await page.screenshot({ path: `.data/antibot-gologin-${id.slice(-4)}.png` }).catch(() => {});
  const pick = (re: RegExp) => text.match(re)?.[0]?.replace(/\n/g, ' / ') ?? '-';
  console.log(JSON.stringify({ kyTu: text.length, ruiRo: pick(/(RỦI RO PHIÊN|SESSION RISK)\n.*\n.*/), timThay: pick(/(CHÚNG TÔI TÌM THẤY GÌ|WHAT WE FOUND)(\n.*){1,5}?(?=\n(TÓM TẮT|SUMMARY))/), chongPhatHien: pick(/(Chống phát hiện|Antidetect)\n.*\n.*\n.*/), tuDong: pick(/(Tự động hóa|Automation)\n.*\n.*\n.*/), toanVen: pick(/(Tính toàn vẹn của dấu vân tay|Fingerprint Integrity)\n.*\n.*/), doHoa: pick(/(Tính toàn vẹn đồ họa|Graphics Integrity)\n.*\n.*\n.*/), beMat: pick(/(Bề mặt trình duyệt|Browser Surface)\n.*\n.*\n.*/), card: pick(/ANGLE \([^)]{0,120}\)/), ua: pick(/Mozilla\/5\.0[^|\n]{0,140}/) }, null, 1));
  await b.close().catch(() => {});
} catch (e) { console.log('LỖI:', (e as Error).message.replace(token, '<ẩn>').slice(0, 400)); }
finally { if (id) { await call(local, 'POST', '/browser/stop-profile', { profileId: id }).catch(() => {}); if (made) { await new Promise((x) => setTimeout(x, 4000)); console.log('xóa hồ sơ nháp:', await call(cloud, 'DELETE', '/browser/' + id).then(() => 'xong', (e) => 'chưa xóa được: ' + e.message.slice(0, 150))); } } }
process.exit(0);
