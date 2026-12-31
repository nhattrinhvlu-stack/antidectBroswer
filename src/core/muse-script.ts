// Kịch bản có sẵn: giao một việc bằng chữ cho muse.ai rồi đọc câu trả lời. Việc nằm ở input.viec (cột Việc của Google Sheet).
export const MUSE_FILE = 'giao-viec-muse.mjs';
/** Mã băm các bản đã phát hành: file trong máy còn y nguyên một bản cũ thì app thay bằng bản mới, đã sửa thì để yên. */
export const MUSE_OLD = ['fc0c8d12a54d3e5ef9ce676655dd7bc48c18e58019a11235fd851f3a72753095', 'cfabe7f8d02d055ee39f5d7cdc5c6b231408aa900b481b4cf3845de93a1ff6be', '31534a274d133d23becf6630579e8bf8227cf8b48f2ee3c9e62b969aad4757a8'];
export const MUSE_SCRIPT = String.raw`// @name Giao việc cho Muse
// @description Mở muse.ai bằng acc đã đăng nhập trong hồ sơ, gửi nội dung việc, dặn Muse báo HOÀN TẤT, CHƯA XONG hoặc CẦN BẠN ở cuối, rồi lấy câu trả lời.
// @input viec | Việc cần Muse làm |
// @input phut | Chờ tối đa (phút) | 20
// @input duyet | Muse hỏi quyền thì chờ bạn bấm (phút) | 3
// @input chat | Link cuộc trò chuyện cũ để nhắn tiếp (trống là chat mới) |
// @input cho_phep | Tự bấm cho phép khi Muse hỏi (co / khong) | co
// @input im | Muse im mà không báo xong hay chưa thì chờ thêm (phút) | 3

const USER = '.hatch-chat-groupable-bubble.bg-chat-user-bubble', BODY = '[data-hatch-assistant-message-body]', ROOT = '[data-hatch-composer-root]';
// Khung Muse hỏi quyền (Allow / Deny). cho_phep = co thì tự bấm cho phép, trừ các việc trong PHAI_HOI; không bao giờ chọn Always allow.
const DUYET = '[data-hatch-composer-approval-stack] [data-hatch-approval-surface], [data-hatch-background-approval-surface]';
const PHAI_HOI = /\b(pay|payment|purchase|buy|checkout|place (an |your |the )?order|subscribe|transfer|bank|(credit|debit) card|password|passcode|delete|remove)\b|mua|thanh toán|trả tiền|đặt hàng|chuyển (tiền|khoản)|thẻ tín dụng|ngân hàng|mật khẩu|xóa|xoá/i;
const DANG_LAM = /(đang (mở|tìm|tạo|làm|dựng|xử lý|kiểm tra|đọc|vào)|xong (mình|tôi|em)|chờ (mình|tôi|em|chút)|I'?ll |I'?m |one moment|working on)/i;
const HET_LUOT = /(hết lượt|hạn mức|giới hạn sử dụng|usage limit|reached (your|the) (\w+ )?limit|out of credits|quota)/i;

// App tự dặn thêm câu này sau mỗi việc, để Muse nói rõ đã xong hay chưa thay vì app phải đoán.
const DAN = '\n\n---\nKhi dừng lại, hãy ghi dòng cuối cùng theo đúng một trong ba mẫu sau (giữ nguyên chữ trong ngoặc vuông):\n[HOÀN TẤT] nếu đã làm xong toàn bộ, kèm một câu tóm tắt\n[CHƯA XONG] nếu còn phần chưa làm được hoặc bị lỗi, ghi rõ phần nào và vì sao\n[CẦN BẠN] nếu phải chờ tôi làm gì đó như đăng nhập, xác minh, cho phép, chọn, ghi rõ tôi cần làm gì\nChỉ ghi [HOÀN TẤT] khi đã làm xong thật và đã kiểm tra lại, không ghi khi mới lên kế hoạch hay còn đang làm.';
const DAU = /^[\s*_>#-]*(?:\[\s*(HOÀN TẤT|CHƯA XONG|CẦN BẠN)\s*\]|(HOÀN TẤT|CHƯA XONG|CẦN BẠN)(?=[\s*_]*(?:[:.–-]|$)))[\s*_:.–-]*(.*)$/iu;
/** Lời báo cuối cùng của Muse: { loai, y }. Không có thì null. */
const baoCao = (chu) => { const l = chu.join('\n').normalize('NFC').split('\n'); for (let i = l.length - 1; i >= 0; i--) { const m = DAU.exec(l[i]); if (m) return { loai: (m[1] || m[2]).toUpperCase(), y: m[3].replace(/[*_\s]+$/, '') || (l[i + 1] || '').trim() }; } return null; };

export default async function ({ page, input, log, save, sleep }) {
  const viec = String(input.viec || '').trim(), phut = Math.min(Math.max(Number(input.phut) || 20, 1), 700), cho = Math.max(Number(input.duyet) || 3, 0) * 60000, im = Math.max(Number(input.im) || 3, 0) * 60000, tuBam = !/^(khong|không|no|0)$/i.test(String(input.cho_phep || 'co').trim());
  if (!viec) throw new Error('Chưa gửi việc: cột Việc đang trống');
  const cu = String(input.chat || '').trim(), ma = (u) => (/^https:\/\/(?:www\.)?muse\.ai\/thread\/([\w-]+)/.exec(u) || [])[1] || '';
  if (cu && (!ma(cu) || ma(cu) === 'new')) throw new Error('Chưa gửi việc: link cuộc trò chuyện phải có dạng https://muse.ai/thread/...');
  await page.goto(cu ? 'https://muse.ai/thread/' + ma(cu) : 'https://muse.ai/thread/new', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const phien = await page.evaluate(async () => { try { const r = await fetch('/api/session', { credentials: 'include' }); return { http: r.status, status: (await r.json()).status || 'none' }; } catch (e) { return { http: 0, status: String(e) }; } });
  if (phien.status === 'none' || phien.http === 401 || /^\/(access|login|signup|auth)/.test(new URL(page.url()).pathname)) throw new Error('Chưa gửi việc: hồ sơ này chưa đăng nhập Muse');
  const ngat = () => page.evaluate(() => /Muse is disconnected|We disconnected Muse/i.test(document.body.innerText)).catch(() => false);
  const box = page.locator(ROOT + ' textarea, textarea[aria-label="Message"]').first();
  await box.waitFor({ state: 'visible', timeout: 60000 }).catch(async () => { if (await ngat()) throw new Error('Chưa gửi việc: Muse đã ngắt acc này để bảo vệ thông tin. Hãy mở hồ sơ và xem thông báo của Muse'); throw new Error('Chưa gửi việc: không thấy ô nhập của Muse'); });
  let san = false;
  for (let i = 0; i < 60 && !san; i++) { san = await page.evaluate(() => !!document.querySelector('[data-hatch-shell-hydration-state="hydrated"]') && !document.body.innerText.includes('Connecting...')); if (!san) await sleep(1000); }
  if (!san) throw new Error('Chưa gửi việc: Muse không kết nối được');
  const xem = () => page.evaluate(([user, body, root, duyet]) => {
    const u = [...document.querySelectorAll(user)].pop(), sau = (e) => !!u && !!(u.compareDocumentPosition(e) & 4);
    const a = [...document.querySelectorAll(body)].filter(sau);
    const ban = a.some((x) => x.querySelector('[data-hatch-markdown-streaming="true"]')) || !!document.querySelector(root + ' button[aria-label="Stop"], ' + root + ' button[aria-label="Dừng"]')
      || [...document.querySelectorAll('span,p,div')].some((x) => !x.children.length && /^(Working|Đang làm việc|Đang hoạt động)$/.test((x.textContent || '').trim()) && sau(x));
    const thay = (e) => !!e && e.getClientRects().length > 0, nut = [...document.querySelectorAll('button')].filter(thay), ten = (b) => (b.innerText || '').trim();
    let hoi = [...document.querySelectorAll(duyet)].find((e) => thay(e) && e.querySelector('button'));
    // Muse đổi giao diện thì vẫn nhận ra nhờ cặp nút cho phép và từ chối.
    if (!hoi && nut.some((b) => /^(Allow once|Allow for this (task|site)|Always allow|Allow|Cho phép.{0,20}|Luôn cho phép)$/i.test(ten(b)))) { const n = nut.find((b) => /^(Deny|Don't allow|Từ chối|Không cho phép)$/i.test(ten(b))); if (n) { hoi = n; for (let i = 0; i < 4 && hoi.parentElement && !(u && hoi.parentElement.contains(u)) && hoi.innerText.trim().length < 60; i++) hoi = hoi.parentElement; } }
    window.__hoi = hoi || null;
    return { hoi: hoi ? hoi.innerText.replace(/\s+/g, ' ').trim().slice(0, 300) || 'không đọc được nội dung' : '', chu: a.map((x) => x.innerText.trim()).filter(Boolean), ban, anh: [...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-image"] img')].filter(sau).map((x) => x.currentSrc || x.src), phim: [...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-video"]')].filter(sau).length,
      // Muse để đường link trong thẻ riêng, không nằm trong chữ của câu trả lời.
      link: [...new Set([...document.querySelectorAll('a[href^="http"]')].filter(sau).map((x) => { try { const q = new URL(x.href); return q.hostname === 'l.meta.ai' ? q.searchParams.get('u') || x.href : x.href; } catch { return x.href; } }).filter((h) => !/^https:\/\/([\w-]+\.)*muse\.ai\//.test(h)))].slice(0, 30) };
  }, [USER, BODY, ROOT, DUYET]);
  // Bấm cho phép ở mức hẹp nhất Muse đưa ra. Trả về false khi việc này phải để bạn tự quyết hoặc không bấm được.
  const daCho = []; let lan = 0;
  const choPhep = async (h) => {
    if (!tuBam || PHAI_HOI.test(h.normalize('NFC')) || ++lan > 3 || daCho.length >= 30) return false;
    const nut = (await page.evaluateHandle(() => {
      const ds = [window.__hoi, window.__hoi?.parentElement].filter(Boolean);
      for (const k of ds) for (const re of [/^(Allow for this task|Cho phép (cho|trong) (việc|tác vụ) này)/i, /^(Allow once|Cho phép (một|1) lần)/i, /^(Allow for this site|Cho phép (cho|trên) trang này)/i, /^(Allow|Cho phép)$/i]) { const b = [...k.querySelectorAll('button')].find((x) => !x.disabled && x.getClientRects().length && re.test((x.innerText || '').trim())); if (b) return b; }
      return null;
    })).asElement();
    if (!nut || !(await nut.click({ timeout: 5000 }).then(() => true, () => false))) return false;
    if (daCho[daCho.length - 1] !== h) daCho.push(h); log('Đã tự bấm cho phép: ' + h); await sleep(1000); return true;
  };
  if (cu) {
    // Chờ lịch sử tải xong rồi mới nhắn: phải thấy tin nhắn cũ, đứng yên 3 giây, Muse không đang làm dở.
    const dem = () => page.locator(USER).count(), hen = Date.now() + 60000, bat = Date.now(); let so = -1, tu0 = Date.now(), bao = false;
    for (;;) {
      if (ma(page.url()) !== ma(cu)) throw new Error('Chưa gửi việc: không mở được cuộc trò chuyện này. Link phải là của đúng acc Muse trong hồ sơ');
      const s = await xem(), n = await dem();
      if (s.hoi && await choPhep(s.hoi)) { tu0 = Date.now(); continue; }
      if (!s.hoi) lan = 0;
      if (s.hoi) throw new Error('Chưa gửi việc: Muse đang chờ bạn cho phép ở việc trước. Mở ' + page.url() + ' rồi bấm chọn. Muse hỏi: ' + s.hoi);
      if (n !== so || s.ban) { so = n; tu0 = Date.now(); if (s.ban && !bao) { bao = true; log('Muse còn đang làm việc trước, chờ xong rồi nhắn tiếp'); } }
      else if (n > 0 && Date.now() - tu0 >= 3000) break;
      if (!n && Date.now() > hen) throw new Error('Chưa gửi việc: không thấy tin nhắn cũ trong cuộc trò chuyện này. Link phải là của đúng acc Muse trong hồ sơ');
      if (Date.now() - bat > phut * 60000) throw new Error('Chưa gửi việc: Muse vẫn đang làm việc trước');
      await sleep(500);
    }
    await page.evaluate((user) => { const l = [...document.querySelectorAll(user)]; window.__tinCu = { cuoi: l.pop(), so: l.length + 1 }; }, USER);
  }
  await box.fill(viec + DAN);
  await page.locator(ROOT + ' button[aria-label="Send"], ' + ROOT + ' button[aria-label="Gửi"]').first().click({ timeout: 15000 }).catch(() => { throw new Error('Chưa gửi việc: không bấm được nút Gửi'); });
  if (cu) {
    // Chỉ đọc câu trả lời khi tin nhắn mới đã nằm cuối cuộc trò chuyện, nếu không sẽ lấy nhầm câu trả lời cũ.
    const co = await page.waitForFunction(([user, viec]) => { const l = [...document.querySelectorAll(user)], c = l[l.length - 1], g = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 40); return !!c && c !== window.__tinCu.cuoi && (l.length > window.__tinCu.so || g(c.innerText).startsWith(g(viec))); }, [USER, viec], { timeout: 60000 }).then(() => true, () => false);
    if (!co) throw new Error('Đã bấm Gửi nhưng không thấy tin nhắn mới trong cuộc trò chuyện. Xem tại ' + page.url());
  }
  log(cu ? 'Đã nhắn tiếp, chờ Muse' : 'Đã gửi việc, chờ Muse');

  const het = Date.now() + phut * 60000; let dau = Date.now(), hoi = '', tu = 0, truoc = '', yen = Date.now(), kq = null;
  while (Date.now() < het) {
    await sleep(1500);
    const s = await xem(), dau_vet = JSON.stringify([s.chu, s.anh, s.phim]), co = s.chu.length + s.anh.length + s.phim > 0;
    if (s.hoi && await choPhep(s.hoi)) { hoi = ''; dau = yen = Date.now(); continue; }
    if (!s.hoi) lan = 0;
    if (s.hoi) {
      if (s.hoi !== hoi) { hoi = s.hoi; tu = Date.now(); log('Muse đang chờ bạn cho phép: ' + hoi); }
      if (Date.now() - tu >= cho) break;
      continue;
    }
    if (hoi) { hoi = ''; dau = yen = Date.now(); log('Bạn đã trả lời, Muse làm tiếp'); }
    if (dau_vet !== truoc || s.ban) { truoc = dau_vet; yen = Date.now(); continue; }
    if (!co) { if (Date.now() - dau > 180000) throw new Error('Đã gửi việc nhưng 3 phút Muse chưa trả lời. Xem tại ' + page.url()); continue; }
    // Có lời báo cuối thì chỉ chờ chữ đứng yên một chút; chưa có thì có thể Muse còn làm tiếp, chờ lâu hơn.
    if (Date.now() - yen > (baoCao(s.chu) ? 6000 : im)) { kq = s; break; }
  }
  const link = page.url(), bao = kq && baoCao(kq.chu);
  if (hoi) throw new Error('Muse đang chờ bạn cho phép, việc CHƯA xong. Mở hồ sơ này, vào ' + link + ' rồi bấm chọn. Muse hỏi: ' + hoi);
  if (!kq) throw new Error('Đã gửi việc nhưng quá ' + phut + ' phút Muse chưa xong. Xem tại ' + link);
  const chu = kq.chu.length > 1 && kq.chu[0].length < 250 && DANG_LAM.test(kq.chu[0]) ? kq.chu.slice(1).join('\n\n') : kq.chu.join('\n\n');
  if (chu.length < 400 && HET_LUOT.test(chu)) throw new Error('Muse báo hết lượt: ' + chu.replace(/\s+/g, ' ') + '\nCuộc trò chuyện: ' + link);
  let n = 0;
  for (const src of kq.anh) {
    const b64 = await page.evaluate(async (s) => { try { const b = new Uint8Array(await (await fetch(s)).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(t); } catch { return ''; } }, src);
    if (b64) await save('anh-' + ++n + '.png', Buffer.from(b64, 'base64'));
  }
  const ra = [chu, kq.link.length ? 'Đường link: ' + kq.link.map((h) => { try { return decodeURI(h); } catch { return h; } }).join('\n') : '', kq.anh.length ? 'Ảnh: ' + kq.anh.length + ' (đã lưu ' + n + ')' : '', kq.phim ? 'Video: ' + kq.phim + ' (xem trong Muse)' : '', daCho.length ? 'App đã tự cho phép: ' + daCho.join('; ') : '', 'Cuộc trò chuyện: ' + link].filter(Boolean).join('\n\n');
  await save('tra-loi.txt', viec + '\n\n---\n\n' + ra);
  if (!bao) throw new Error('Muse dừng lại mà không báo đã xong hay chưa, bạn xem lại giúp.\n\n' + ra);
  if (bao.loai === 'CẦN BẠN') throw new Error('Muse cần bạn làm: ' + (bao.y || 'xem trong câu trả lời') + '\n\n' + ra);
  if (bao.loai === 'CHƯA XONG') throw new Error('Muse báo chưa xong: ' + (bao.y || 'xem trong câu trả lời') + '\n\n' + ra);
  return ra;
}
`;
