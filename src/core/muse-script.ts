// Kịch bản có sẵn: giao một việc bằng chữ cho muse.ai rồi đọc câu trả lời. Việc nằm ở input.viec (cột Việc của Google Sheet).
export const MUSE_FILE = 'giao-viec-muse.mjs';
export const MUSE_SCRIPT = String.raw`// @name Giao việc cho Muse
// @description Mở muse.ai bằng acc đã đăng nhập trong hồ sơ, gửi nội dung việc, chờ Muse làm xong rồi lấy câu trả lời.
// @input viec | Việc cần Muse làm |
// @input phut | Chờ tối đa (phút) | 20

const USER = '.hatch-chat-groupable-bubble.bg-chat-user-bubble', BODY = '[data-hatch-assistant-message-body]', ROOT = '[data-hatch-composer-root]';
const DANG_LAM = /(đang (mở|tìm|tạo|làm|dựng|xử lý|kiểm tra|đọc|vào)|xong (mình|tôi|em)|chờ (mình|tôi|em|chút)|I'?ll |I'?m |one moment|working on)/i;
const HET_LUOT = /(hết lượt|hạn mức|giới hạn sử dụng|usage limit|reached (your|the) (\w+ )?limit|out of credits|quota)/i;

export default async function ({ page, input, log, save, sleep }) {
  const viec = String(input.viec || '').trim(), phut = Math.min(Math.max(Number(input.phut) || 20, 1), 700);
  if (!viec) throw new Error('Chưa gửi việc: cột Việc đang trống');
  await page.goto('https://muse.ai/thread/new', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const phien = await page.evaluate(async () => { try { const r = await fetch('/api/session', { credentials: 'include' }); return { http: r.status, status: (await r.json()).status || 'none' }; } catch (e) { return { http: 0, status: String(e) }; } });
  if (phien.status === 'none' || phien.http === 401 || /^\/(access|login|signup|auth)/.test(new URL(page.url()).pathname)) throw new Error('Chưa gửi việc: hồ sơ này chưa đăng nhập Muse');
  const ngat = () => page.evaluate(() => /Muse is disconnected|We disconnected Muse/i.test(document.body.innerText)).catch(() => false);
  const box = page.locator(ROOT + ' textarea, textarea[aria-label="Message"]').first();
  await box.waitFor({ state: 'visible', timeout: 60000 }).catch(async () => { if (await ngat()) throw new Error('Chưa gửi việc: Muse đã ngắt acc này để bảo vệ thông tin. Hãy mở hồ sơ và xem thông báo của Muse'); throw new Error('Chưa gửi việc: không thấy ô nhập của Muse'); });
  let san = false;
  for (let i = 0; i < 60 && !san; i++) { san = await page.evaluate(() => !!document.querySelector('[data-hatch-shell-hydration-state="hydrated"]') && !document.body.innerText.includes('Connecting...')); if (!san) await sleep(1000); }
  if (!san) throw new Error('Chưa gửi việc: Muse không kết nối được');
  await box.fill(viec);
  await page.locator(ROOT + ' button[aria-label="Send"], ' + ROOT + ' button[aria-label="Gửi"]').first().click({ timeout: 15000 }).catch(() => { throw new Error('Chưa gửi việc: không bấm được nút Gửi'); });
  log('Đã gửi việc, chờ Muse');

  const xem = () => page.evaluate(([user, body, root]) => {
    const u = [...document.querySelectorAll(user)].pop(), sau = (e) => !!u && !!(u.compareDocumentPosition(e) & 4);
    const a = [...document.querySelectorAll(body)].filter(sau);
    const ban = a.some((x) => x.querySelector('[data-hatch-markdown-streaming="true"]')) || !!document.querySelector(root + ' button[aria-label="Stop"], ' + root + ' button[aria-label="Dừng"]')
      || [...document.querySelectorAll('span,p,div')].some((x) => !x.children.length && /^(Working|Đang làm việc|Đang hoạt động)$/.test((x.textContent || '').trim()) && sau(x));
    return { chu: a.map((x) => x.innerText.trim()).filter(Boolean), ban, anh: [...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-image"] img')].filter(sau).map((x) => x.currentSrc || x.src), phim: [...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-video"]')].filter(sau).length,
      // Muse để đường link trong thẻ riêng, không nằm trong chữ của câu trả lời.
      link: [...new Set([...document.querySelectorAll('a[href^="http"]')].filter(sau).map((x) => { try { const q = new URL(x.href); return q.hostname === 'l.meta.ai' ? q.searchParams.get('u') || x.href : x.href; } catch { return x.href; } }).filter((h) => !/^https:\/\/([\w-]+\.)*muse\.ai\//.test(h)))].slice(0, 30) };
  }, [USER, BODY, ROOT]);
  const het = Date.now() + phut * 60000, dau = Date.now(); let truoc = '', yen = Date.now(), kq = null;
  while (Date.now() < het) {
    await sleep(1500);
    const s = await xem(), dau_vet = JSON.stringify([s.chu, s.anh, s.phim]), co = s.chu.length + s.anh.length + s.phim > 0;
    if (dau_vet !== truoc || s.ban) { truoc = dau_vet; yen = Date.now(); continue; }
    if (!co) { if (Date.now() - dau > 180000) throw new Error('Đã gửi việc nhưng 3 phút Muse chưa trả lời'); continue; }
    // Muse hay gửi trước một câu "Mình đang mở…": gặp câu như vậy mà chưa có gì thêm thì chờ lâu hơn.
    const mo_dau = s.chu.length <= 1 && !s.anh.length && !s.phim && (s.chu[0] || '').length < 250 && DANG_LAM.test(s.chu[0] || '');
    if (Date.now() - yen > (mo_dau ? 90000 : 20000)) { kq = s; break; }
  }
  const link = page.url();
  if (!kq) throw new Error('Đã gửi việc nhưng quá ' + phut + ' phút Muse chưa xong. Xem tại ' + link);
  const chu = kq.chu.length > 1 && kq.chu[0].length < 250 && DANG_LAM.test(kq.chu[0]) ? kq.chu.slice(1).join('\n\n') : kq.chu.join('\n\n');
  if (chu.length < 400 && HET_LUOT.test(chu)) throw new Error('Muse báo hết lượt: ' + chu.replace(/\s+/g, ' '));
  let n = 0;
  for (const src of kq.anh) {
    const b64 = await page.evaluate(async (s) => { try { const b = new Uint8Array(await (await fetch(s)).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(t); } catch { return ''; } }, src);
    if (b64) await save('anh-' + ++n + '.png', Buffer.from(b64, 'base64'));
  }
  const ra = [chu, kq.link.length ? 'Đường link: ' + kq.link.map((h) => { try { return decodeURI(h); } catch { return h; } }).join('\n') : '', kq.anh.length ? 'Ảnh: ' + kq.anh.length + ' (đã lưu ' + n + ')' : '', kq.phim ? 'Video: ' + kq.phim + ' (xem trong Muse)' : '', 'Cuộc trò chuyện: ' + link].filter(Boolean).join('\n\n');
  await save('tra-loi.txt', viec + '\n\n---\n\n' + ra);
  return ra;
}
`;
