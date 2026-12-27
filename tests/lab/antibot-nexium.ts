// Chấm một hồ sơ nháp của Nexium trên anti.bot qua Local API của nó, rồi xóa hồ sơ nháp. Khóa API đọc từ file, không in ra.
// node tests/lab/antibot-nexium.ts .data/nexium-key.txt [giây chờ]
import { readFileSync, writeFileSync } from 'node:fs'; import { request } from 'node:http';
const key = readFileSync(process.argv[2]!, 'utf8').trim(), secs = Number(process.argv[3] ?? 55), base = 'http://127.0.0.1:19996';
if (!key || /DAN-KHOA/.test(key)) { console.log('Chưa có khóa trong file'); process.exit(1); }
const call = (m: string, p: string, b?: unknown) => new Promise<any>((res, rej) => { const body = b ? JSON.stringify(b) : ''; /* fetch của Node gửi sec-fetch-mode, Nexium từ chối 403 */ const q = request(base + p, { method: m, headers: { 'X-Nexium-Token': key, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'user-agent': 'curl/8.0', accept: '*/*' }, timeout: 90000 }, (r) => { let t = ''; r.setEncoding('utf8').on('data', (c) => (t += c)).on('end', () => { let d: any; try { d = JSON.parse(t); } catch { d = t; } r.statusCode! < 300 ? res(d) : rej(new Error(`${m} ${p} -> ${r.statusCode} ${t.slice(0, 300)}`)); }); }); q.on('error', rej).on('timeout', () => q.destroy(new Error('hết giờ'))); q.end(body); });
const show = (x: unknown) => JSON.stringify(x).replace(/[A-Za-z0-9_\-]{28,}/g, '<ẩn>').slice(0, 700);
let id = '';
try {
  id = process.argv[4] ?? ''; if (!id) { const made = await call('POST', '/api/v1/profiles', { name: 'Nhap anti.bot (Claude)', start_url: 'https://anti.bot/' }); console.log('tạo:', show(made)); id = made.id ?? made.profile_id ?? made.data?.id ?? made.profile?.id ?? made.data?.profile_id; } if (!id) throw new Error('Không thấy id hồ sơ trong câu trả lời');
  console.log('mở:', show(await call('POST', `/api/v1/profiles/${id}/start`, { enable_cdp: true })));
  await new Promise((r) => setTimeout(r, secs * 1000));
  const ev = async (expression: string) => call('POST', `/api/v1/cdp/${id}/eval_isolated`, { expression });
  const loc = await ev('location.href'); console.log('đang ở:', show(loc));
  if (!JSON.stringify(loc).includes('anti.bot')) { console.log('chuyển trang:', show(await call('POST', `/api/v1/cdp/${id}/navigate`, { url: 'https://anti.bot/' }))); await new Promise((r) => setTimeout(r, secs * 1000)); }
  const res = await ev('document.body.innerText'), text: string = [res, res?.result, res?.value, res?.data, res?.result?.value, res?.data?.result, res?.data?.value].find((x) => typeof x === 'string' && x.length > 500) ?? JSON.stringify(res);
  writeFileSync('.data/antibot-nexium.txt', text, 'utf8'); const pick = (re: RegExp) => text.match(re)?.[0]?.replace(/\\n|\n/g, ' / ') ?? '-', nl = '(?:\\\\n|\\n)';
  console.log(JSON.stringify({ kyTu: text.length, ruiRo: pick(new RegExp(`(RỦI RO PHIÊN|SESSION RISK)${nl}.*?${nl}.*?(?=${nl})`)), timThay: pick(new RegExp(`(CHÚNG TÔI TÌM THẤY GÌ|WHAT WE FOUND)(${nl}.*?){1,4}(?=${nl}(TÓM TẮT|SUMMARY))`)), chongPhatHien: pick(new RegExp(`(Chống phát hiện|Antidetect)${nl}.*?${nl}.*?${nl}.*?(?=${nl})`)), tuDong: pick(new RegExp(`(Tự động hóa|Automation)${nl}.*?${nl}.*?${nl}.*?(?=${nl})`)), toanVen: pick(new RegExp(`(Tính toàn vẹn của dấu vân tay|Fingerprint Integrity)${nl}.*?${nl}.*?(?=${nl})`)), doHoa: pick(new RegExp(`(Tính toàn vẹn đồ họa|Graphics Integrity)${nl}.*?${nl}.*?${nl}.*?(?=${nl})`)), beMat: pick(new RegExp(`(Bề mặt trình duyệt|Browser Surface)${nl}.*?${nl}.*?${nl}.*?(?=${nl})`)), card: pick(/ANGLE \([^)]{0,120}\)/), ua: pick(/Mozilla\/5\.0[^|\n\\]{0,140}/) }, null, 1));
} catch (e) { console.log('LỖI:', (e as Error).message.replace(key, '<ẩn>')); }
finally { if (id) { await call('POST', `/api/v1/profiles/${id}/stop`).catch(() => {}); await new Promise((r) => setTimeout(r, 2500)); console.log('xóa hồ sơ nháp:', await call('DELETE', `/api/v1/profiles/${id}`).then(() => 'xong', (e) => 'chưa xóa được: ' + e.message.slice(0, 120))); } }
