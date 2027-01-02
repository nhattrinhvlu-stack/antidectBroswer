// Kịch bản có sẵn: giao một việc bằng chữ cho muse.ai rồi đọc câu trả lời. Việc nằm ở input.viec (cột Việc của Google Sheet).
export const MUSE_FILE = 'giao-viec-muse.mjs';
/** Mã băm các bản đã phát hành: file trong máy còn y nguyên một bản cũ thì app thay bằng bản mới, đã sửa thì để yên. */
export const MUSE_OLD = ['56a784d2a98f00e8f6472bc079fc37b3feb63d1baf229a817121a069c403a74c', 'fc0c8d12a54d3e5ef9ce676655dd7bc48c18e58019a11235fd851f3a72753095', 'cfabe7f8d02d055ee39f5d7cdc5c6b231408aa900b481b4cf3845de93a1ff6be', '31534a274d133d23becf6630579e8bf8227cf8b48f2ee3c9e62b969aad4757a8', '7adf1dfcd46912cc425bd9abb3a7d0386460077b16ee7b12849b4f1a61a865ef', '2f96b89a109723f0ffe539df59ebf7655d288c354ef5e24d1361920c4a124871', 'deb33a9bd54af6efabbef0072094fd10cb9853260734291ba3111132887b3516', '7848ba58b62da21c226c80ba4e08b3ae568cc6d0e13752a40080d77295387cf2'];
export const MUSE_SCRIPT = String.raw`// @name Giao việc cho Muse
// @description Mở muse.ai bằng acc đã đăng nhập trong hồ sơ, gửi nội dung việc, dặn Muse báo HOÀN TẤT, CHƯA XONG hoặc CẦN BẠN ở cuối, rồi lấy câu trả lời.
// @input viec | Việc cần Muse làm |
// @input phut | Chờ tối đa (phút) | 20
// @input duyet | Muse hỏi quyền thì chờ bạn bấm (phút) | 3
// @input chat | Link cuộc trò chuyện cũ để nhắn tiếp (trống là chat mới) |
// @input cho_phep | Tự bấm cho phép khi Muse hỏi (co: mọi thứ / tru: trừ mua, mật khẩu, xóa / khong) | co
// @input im | Muse im mà không báo xong hay chưa thì chờ thêm (phút) | 3
// @input noi | Làm ở đâu (cloud: máy của Muse / chrome: trình duyệt của hồ sơ này, cần tiện ích Muse) | cloud
// @input canh | Xong rồi ở lại chờ lịch của Muse xin phép để cho phép luôn (phút) | 0

const USER = '.hatch-chat-groupable-bubble.bg-chat-user-bubble', BODY = '[data-hatch-assistant-message-body]', ROOT = '[data-hatch-composer-root]';
// Khung Muse hỏi quyền (Allow / Deny). cho_phep = co thì cho phép mọi thứ, tru thì chừa các việc trong PHAI_HOI.
// Mỗi lần chọn mức hẹp nhất; riêng việc đã lên lịch thì chọn "Luôn cho phép nhiệm vụ đã lên lịch này", vì lúc nó chạy không có ai bấm.
const DUYET = '[data-hatch-composer-approval-stack] [data-hatch-approval-surface], [data-hatch-background-approval-surface]';
const EXT = 'jnakhhjmpmoohbjgfccbccfoifnmbdjd';
const LICH = /đã lên lịch|scheduled/i, LUON_LICH = /^(Luôn cho phép|Always allow).*(lên lịch|scheduled)/i, XET = /^(Xem xét|Review)$/i;
const PHAI_HOI = /\b(pay|payment|purchase|buy|checkout|place (an |your |the )?order|subscribe|transfer|bank|(credit|debit) card|password|passcode|delete|remove)\b|mua|thanh toán|trả tiền|đặt hàng|chuyển (tiền|khoản)|thẻ tín dụng|ngân hàng|mật khẩu|xóa|xoá/i;
const DANG_LAM = /(đang (mở|tìm|tạo|làm|dựng|xử lý|kiểm tra|đọc|vào)|xong (mình|tôi|em)|chờ (mình|tôi|em|chút)|I'?ll |I'?m |one moment|working on)/i;
const HET_LUOT = /(hết lượt|hạn mức|giới hạn sử dụng|usage limit|reached (your|the) (\w+ )?limit|out of credits|quota)/i;

// App tự dặn thêm câu này sau mỗi việc, để Muse nói rõ đã xong hay chưa thay vì app phải đoán.
const DAN = 'Khi dừng lại, hãy ghi dòng cuối cùng theo đúng một trong ba mẫu sau (giữ nguyên chữ trong ngoặc vuông):\n[HOÀN TẤT] nếu đã làm xong toàn bộ, kèm một câu tóm tắt\n[CHƯA XONG] nếu còn phần chưa làm được hoặc bị lỗi, ghi rõ phần nào và vì sao\n[CẦN BẠN] nếu phải chờ tôi làm gì đó như đăng nhập, xác minh, cho phép, chọn, ghi rõ tôi cần làm gì\nChỉ ghi [HOÀN TẤT] khi đã làm xong thật và đã kiểm tra lại, không ghi khi mới lên kế hoạch hay còn đang làm.';
// Link tệp đính kèm từ trang giao việc. Tải về rồi gắn thẳng vào tin nhắn để Muse thấy ngay.
const TEP = /(?:https:\/\/[\w.-]+(?::\d+)?|http:\/\/127\.0\.0\.1:\d+)\/tep\/[\w-]{32}\/[\w.-]+/g, GO = ROOT + ' button[aria-label="Remove attachment"], ' + ROOT + ' button[aria-label="Remove file"], ' + ROOT + ' button[aria-label="Gỡ file đính kèm"]';
// Muse báo chưa xong nhưng còn đang làm hoặc đang chờ trang: chưa phải là dừng.
const CON_LAM = /(đang|(?<!(?:phải|cần|còn) )chờ|sẽ|tiếp tục|still|waiting|in progress|working)/i;
const DAU = /^[\s*_>#-]*(?:\[\s*(HOÀN TẤT|CHƯA XONG|CẦN BẠN)\s*\]|(HOÀN TẤT|CHƯA XONG|CẦN BẠN)(?=[\s*_]*(?:[:.–-]|$)))[\s*_:.–-]*(.*)$/iu;
/** Lời báo cuối cùng của Muse: { loai, y }. Không có thì null. */
const baoCao = (chu) => { const l = chu.join('\n').normalize('NFC').split('\n'); for (let i = l.length - 1; i >= 0; i--) { const m = DAU.exec(l[i]); if (m) return { loai: (m[1] || m[2]).toUpperCase(), y: m[3].replace(/[*_\s]+$/, '') || (l[i + 1] || '').trim() }; } return null; };

export default async function ({ page, input, log, save, sleep, report }) {
  const viec = String(input.viec || '').trim(), phut = Math.min(Math.max(Number(input.phut) || 20, 1), 700), cho = Math.max(Number(input.duyet) || 3, 0) * 60000, im = Math.max(Number(input.im) || 3, 0) * 60000, canh = Math.min(Math.max(Number(input.canh) || 0, 0), 30) * 60000, muc = String(input.cho_phep || 'co').normalize('NFC').trim().toLowerCase(), tuBam = !/^(khong|không|no|0)$/.test(muc), tru = /^(tru|trừ)$/.test(muc);
  const chrome = /^(chrome|may|máy)$/i.test(String(input.noi || '').normalize('NFC').trim()), san_co = new Set(page.context().pages()), chat = !!input.tro_chuyen;
  // Tin nhắn chat có thể chỉ là một câu hỏi, không nhất thiết phải mở trang.
  const gui = !chrome ? viec : chat ? viec + '\n\n(Nếu cần mở trang web thì dùng trình duyệt Chrome của tôi qua tiện ích Muse, không dùng trình duyệt trên cloud.)' : 'Hãy làm việc này bằng trình duyệt Chrome của tôi (tiện ích Muse), không dùng trình duyệt trên cloud.\n\n' + viec;
  // Mã riêng của lượt này, để nhận ra đúng tin nhắn vừa gửi dù Muse vẽ lại khung chat.
  const maViec = Math.random().toString(36).slice(2, 8).padEnd(6, '0'); let daGui = false, daThay = false, chuCu = [];
  if (!viec) throw new Error('Chưa gửi việc: cột Việc đang trống');
  const cu = String(input.chat || '').trim(), ma = (u) => (/^https:\/\/(?:www\.)?muse\.ai\/thread\/([\w-]+)/.exec(u) || [])[1] || '';
  if (cu && (!ma(cu) || ma(cu) === 'new')) throw new Error('Chưa gửi việc: link cuộc trò chuyện phải có dạng https://muse.ai/thread/...');
  let m = page;
  // Bảng bên cạnh của tiện ích Muse, mở thành một tab thường. Muse điều khiển được Chrome khi bảng này đang mở.
  const ngoai = (re) => chrome ? page.evaluate((t) => new RegExp(t, 'i').test(document.body.innerText), re).catch(() => false) : false;
  const BANG = 'chrome-extension://' + EXT + '/panel/index.html', museCua = (p) => p.frames().find((x) => /^https:\/\/(www\.)?muse\.ai\//.test(x.url()));
  // Hồ sơ còn mở từ tin trước thì dùng lại bảng Muse đang có, khỏi tải lại.
  const bangCu = chrome && page.context().pages().find((p) => p.url().startsWith(BANG)); if (bangCu) page = bangCu;
  if (chrome && !(bangCu && chat && (m = museCua(page)) && await m.locator(ROOT + ' textarea').first().isVisible().catch(() => false) && !await m.evaluate(() => document.body.innerText.includes('Connecting...')).catch(() => true))) {
    m = page; await page.goto(BANG, { timeout: 30000 }).catch(() => { throw new Error('Chưa gửi việc: hồ sơ này chưa có tiện ích Muse. Vào mục Tiện ích của app, dán link https://chromewebstore.google.com/detail/' + EXT + ' rồi gắn cho hồ sơ này'); });
    const batDau = page.getByRole('button', { name: /^(Start chatting|Bắt đầu chat)$/ });
    for (let i = 0; i < 60; i++) { if (await batDau.isVisible().catch(() => false)) await batDau.click({ timeout: 5000 }).catch(() => {}); m = page.frames().find((x) => /^https:\/\/(www\.)?muse\.ai\//.test(x.url())); if (m && !await batDau.isVisible().catch(() => false)) break; m = null; await sleep(500); }
    if (!m) throw new Error(await ngoai('^(Sign in|Đăng nhập)$|Sign in to Muse|Đăng nhập vào Muse') ? 'Chưa gửi việc: hồ sơ này chưa đăng nhập Muse' : 'Chưa gửi việc: tiện ích Muse không mở được khung chat');
    if (cu) await m.goto('https://muse.ai/thread/' + ma(cu), { waitUntil: 'domcontentloaded', timeout: 90000 });
  } else if (!chrome) await page.goto(cu ? 'https://muse.ai/thread/' + ma(cu) : 'https://muse.ai/thread/new', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const phien = await m.evaluate(async () => { try { const r = await fetch('/api/session', { credentials: 'include' }); return { http: r.status, status: (await r.json()).status || 'none' }; } catch (e) { return { http: 0, status: String(e) }; } });
  if (phien.status === 'none' || phien.http === 401 || /^\/(access|login|signup|auth)/.test(new URL(m.url()).pathname)) throw new Error('Chưa gửi việc: hồ sơ này chưa đăng nhập Muse');
  const ngat = () => m.evaluate(() => /Muse is disconnected|We disconnected Muse/i.test(document.body.innerText)).catch(() => false);
  const box = m.locator(ROOT + ' textarea, textarea[aria-label="Message"]').first();
  await box.waitFor({ state: 'visible', timeout: 60000 }).catch(async () => { if (await ngat()) throw new Error('Chưa gửi việc: Muse đã ngắt acc này để bảo vệ thông tin. Hãy mở hồ sơ và xem thông báo của Muse'); throw new Error('Chưa gửi việc: không thấy ô nhập của Muse'); });
  let san = false;
  for (let i = 0; i < 60 && !san; i++) { san = await m.evaluate(() => !!document.querySelector('[data-hatch-shell-hydration-state="hydrated"]') && !document.body.innerText.includes('Connecting...')); if (!san) await sleep(1000); }
  if (!san) throw new Error('Chưa gửi việc: Muse không kết nối được');
  for (let i = 0; i < 30 && await ngoai('Connecting to |Đang kết nối với '); i++) await sleep(1000);
  if (await ngoai("can't use this browser|không thể dùng trình duyệt này|Browser use disabled|Đã vô hiệu hóa việc sử dụng trình duyệt|is blocking |đang chặn ")) throw new Error('Chưa gửi việc: tiện ích Muse không dùng được trình duyệt này. Mở hồ sơ và xem bảng Muse báo gì');
  const xemTrang = () => m.evaluate(([user, body, root, duyet, ma, daThay, cu]) => {
    const bong = [...document.querySelectorAll(user)], tin = ma ? bong.filter((x) => x.textContent.includes(ma)).pop() : null, u = tin || (!ma || daThay ? bong.pop() : null);
    // Chat dài thì tin vừa gửi có thể không còn trong trang; khi đó mọi thứ đang hiện đều nằm sau nó. Chưa từng thấy nó thì chỉ tính những gì mới.
    const sau = (e) => u ? !u.contains(e) && !!(u.compareDocumentPosition(e) & 4) : !!ma, moi = (x) => !ma || tin || daThay || !cu.includes(x);
    const a = [...document.querySelectorAll(body)].filter(sau).filter((x) => moi(x.innerText.trim()));
    const ban = a.some((x) => x.querySelector('[data-hatch-markdown-streaming="true"]')) || !!document.querySelector(root + ' button[aria-label="Stop"], ' + root + ' button[aria-label="Dừng"]')
      || [...document.querySelectorAll('span,p,div')].some((x) => !x.children.length && /^(Working|Running|In progress|Đang làm việc|Đang hoạt động|Đang chạy|Đang thực hiện)(\s*·.*)?$/.test((x.textContent || '').trim()) && !x.closest(body) && sau(x));
    const thay = (e) => !!e && e.getClientRects().length > 0, nut = [...document.querySelectorAll('button')].filter(thay), ten = (b) => (b.innerText || '').trim();
    let hoi = [...document.querySelectorAll(duyet)].find((e) => thay(e) && e.querySelector('button'));
    // Việc theo lịch xin phép ở khung bên phải, hoặc nằm sau nút Xem xét.
    const chinh = nut.find((b) => b.hasAttribute('data-hatch-approval-primary-action'));
    if (!hoi && chinh) { hoi = chinh; while (hoi.parentElement && hoi.parentElement !== document.body && !hoi.querySelector('[data-testid="approval-panel-header"]') && hoi.innerText.trim().length < 120) hoi = hoi.parentElement; }
    // Muse đổi giao diện thì vẫn nhận ra nhờ cặp nút cho phép và từ chối.
    if (!hoi && nut.some((b) => /^(Allow once|Allow for this (task|site)|Always allow|Allow|Cho phép.{0,20}|Luôn cho phép)$/i.test(ten(b)))) { const n = nut.find((b) => /^(Deny|Don't allow|Từ chối|Không cho phép)$/i.test(ten(b))); if (n) { hoi = n; for (let i = 0; i < 4 && hoi.parentElement && !(u && hoi.parentElement.contains(u)) && hoi.innerText.trim().length < 60; i++) hoi = hoi.parentElement; } }
    if (!hoi) hoi = nut.find((b) => /^(Xem xét|Review)$/i.test(ten(b)) && !b.closest(body) && !b.closest(user));
    window.__hoi = hoi || null;
    return { thay: !!tin, hoi: hoi ? hoi.innerText.replace(/\s+/g, ' ').trim().slice(0, 300) || 'không đọc được nội dung' : '', chu: a.map((x) => x.innerText.trim()).filter(Boolean), ban, anh: [...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-image"] img')].filter(sau).map((x) => x.currentSrc || x.src).filter(moi), phim: [...document.querySelectorAll('[data-testid="hatch-chat-attachment-presentation-video"]')].filter(sau).length,
      // Muse để đường link trong thẻ riêng, không nằm trong chữ của câu trả lời.
      link: [...new Set([...document.querySelectorAll('a[href^="http"]')].filter(sau).map((x) => { try { const q = new URL(x.href); return q.hostname === 'l.meta.ai' ? q.searchParams.get('u') || x.href : x.href; } catch { return x.href; } }).filter((h) => !/^https:\/\/([\w-]+\.)*muse\.ai\//.test(h) && !/\/tep\/[\w-]{32}\//.test(h) && moi(h)))].slice(0, 30) };
  }, [USER, BODY, ROOT, DUYET, daGui ? maViec : '', daThay, chuCu]);
  // Muse còn điều khiển tab nào trong Chrome thì coi như đang làm.
  const xem = async () => {
    let s; for (let i = 0; !s; i++) try { s = await xemTrang(); } catch (e) { // Muse tải lại khung chat thì chờ rồi đọc tiếp
      if (i >= 20 || page.isClosed() || !/context was destroyed|navigat|detached|Cannot find context/i.test(String(e))) throw e;
      await sleep(1000); if (chrome && m.isDetached()) m = page.frames().find((x) => /^https:\/\/(www\.)?muse\.ai\//.test(x.url())) || m; }
    daThay ||= s.thay; if (!s.ban && await ngoai('is working in \\d+ tab|đang hoạt động trong \\d+ tab')) s.ban = true; return s; };
  // Tiện ích Muse tự ghi tình trạng từng việc trên Chrome: working, waiting, rồi completed, failed hoặc stopped khi đã dừng.
  const viecMuse = () => chrome ? page.evaluate(async () => { const k = (await chrome.storage.session.get('muse.nodeRuntime'))['muse.nodeRuntime']; return (k && Array.isArray(k.tasks) ? k.tasks : []).map((x) => ({ id: String(x.browserTaskId), tt: x.displayState })); }).catch(() => []) : [];
  let viecCu = new Set(); const TAN = /^(completed|failed|stopped)$/;
  // Chỉ tin khi lượt này có việc trên Chrome và mọi việc đều đã dừng.
  const daDung = (ds) => ds.some((x) => !viecCu.has(x.id)) && ds.every((x) => TAN.test(x.tt));
  // Trả về false khi việc này phải để bạn tự quyết hoặc không bấm được.
  const daCho = []; let lan = 0, truocHoi = '', choLich = false;
  const choPhep = async (h) => {
    if (h !== truocHoi) { truocHoi = h; lan = 0; }
    if (!tuBam || (tru && PHAI_HOI.test(h.normalize('NFC'))) || ++lan > 6 || daCho.length >= 200) return false;
    const ghi = (x) => { if (daCho[daCho.length - 1] !== x) daCho.push(x); log('Đã tự bấm cho phép: ' + x); };
    if (XET.test(h)) { const x = (await m.evaluateHandle(() => window.__hoi)).asElement(); if (!x || !(await x.click({ timeout: 5000 }).then(() => true, () => false))) return false; await sleep(1500); return true; }
    if (LICH.test(h)) {
      const mo = (await m.evaluateHandle(() => [...(window.__hoi?.querySelectorAll('button[aria-haspopup="menu"]') || [])].find((x) => !x.disabled && x.getClientRects().length) || null)).asElement();
      if (mo && await mo.click({ timeout: 5000 }).then(() => true, () => false)) {
        const muc1 = m.locator('[role="menuitem"]').filter({ hasText: LUON_LICH }).first();
        if (await muc1.click({ timeout: 4000 }).then(() => true, () => false)) { choLich = true; ghi(h + ' (luôn cho phép lịch này)'); await sleep(1500); return true; }
        await page.keyboard.press('Escape').catch(() => {});
      }
    }
    const nut = (await m.evaluateHandle(() => {
      const ds = [window.__hoi, window.__hoi?.parentElement].filter(Boolean);
      for (const k of ds) for (const re of [/^(Allow for this task|Cho phép (cho|trong) (việc|tác vụ) này)/i, /^(Allow once|Cho phép (một|1) lần)/i, /^(Allow for this site|Cho phép (cho|trên) trang này)/i, /^(Allow|Cho phép|Approve|Phê duyệt|Confirm|Xác nhận|Đồng ý|Continue|Tiếp tục)$/i, /^(Always allow|Luôn cho phép)/i]) { const b = [...k.querySelectorAll('button')].find((x) => !x.disabled && x.getClientRects().length && re.test((x.innerText || '').trim())); if (b) return b; }
      return null;
    })).asElement();
    if (!nut || !(await nut.click({ timeout: 5000 }).then(() => true, () => false))) return false;
    ghi(h); await sleep(1000); return true;
  };
  if (cu || chrome) {
    // Chờ lịch sử tải xong rồi mới nhắn: phải thấy tin nhắn cũ, đứng yên 3 giây, Muse không đang làm dở.
    // Chat dài thì Muse chỉ dựng phần cuối, có khi toàn câu trả lời của Muse, nên đếm cả hai loại.
    const dem = () => m.locator(USER + ', ' + BODY).count(), hen = Date.now() + 60000, bat = Date.now(); let so = -1, tu0 = Date.now(), bao = false;
    for (;;) {
      if (cu && ma(m.url()) !== ma(cu)) throw new Error('Chưa gửi việc: không mở được cuộc trò chuyện này. Link phải là của đúng acc Muse trong hồ sơ');
      const s = await xem(), n = await dem();
      if (s.hoi && await choPhep(s.hoi)) { tu0 = Date.now(); continue; }
      if (!s.hoi) lan = 0;
      if (s.hoi) throw new Error('Chưa gửi việc: Muse đang chờ bạn cho phép ở việc trước. Mở ' + m.url() + ' rồi bấm chọn. Muse hỏi: ' + s.hoi);
      if (n !== so || s.ban) { so = n; tu0 = Date.now(); if (s.ban && !bao) { bao = true; log('Muse còn đang làm việc trước, chờ xong rồi nhắn tiếp'); } }
      else if ((n > 0 || !cu) && Date.now() - tu0 >= 3000) break;
      if (cu && !n && Date.now() > hen) throw new Error('Chưa gửi việc: không thấy tin nhắn cũ trong cuộc trò chuyện này. Link phải là của đúng acc Muse trong hồ sơ');
      if (Date.now() - bat > phut * 60000) throw new Error('Chưa gửi việc: Muse vẫn đang làm việc trước');
      await sleep(500);
    }
  }
  chuCu = await m.evaluate((body) => [...document.querySelectorAll(body)].map((x) => x.innerText.trim()).concat([...document.querySelectorAll('img')].map((x) => x.currentSrc || x.src), [...document.querySelectorAll('a[href^="http"]')].map((x) => x.href)), BODY).catch(() => []);
  viecCu = new Set((await viecMuse()).map((x) => x.id));
  // Gắn tệp không được thì vẫn gửi: trong việc đã có link để Muse tự tải.
  const link0 = [...new Set(viec.match(TEP) || [])].slice(0, 10); let soTep = 0;
  if (link0.length) try {
    const tep = []; let tong = 0;
    for (const l of link0) { const r = await fetch(l, { redirect: 'error', signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error('máy chủ báo ' + r.status); const d = Buffer.from(await r.arrayBuffer()); if ((tong += d.length) > 48e6) throw new Error('các tệp quá lớn'); tep.push({ name: l.split('/').pop(), mimeType: (r.headers.get('content-type') || 'application/octet-stream').split(';')[0], buffer: d }); }
    const o = m.locator(ROOT + ' input[type="file"]').first(); await o.waitFor({ state: 'attached', timeout: 10000 });
    for (let i = 0; i < 20 && await m.locator(GO).count(); i++) { await m.locator(GO).first().click({ timeout: 3000 }); await sleep(200); } // tệp còn sót từ lần trước
    await box.fill(gui); const truocTep = await m.locator(ROOT + ' button').count(); await o.setInputFiles(tep, { timeout: 60000 });
    for (let i = 0; i < 40 && await m.locator(ROOT + ' button').count() < truocTep + tep.length; i++) await sleep(250);
    if (await m.locator(ROOT + ' button').count() < truocTep + tep.length) throw new Error('Muse không nhận hết tệp');
    soTep = tep.length; log('Đã đính kèm ' + soTep + ' tệp');
  } catch (e) { log('Không gắn thẳng được tệp (' + String(e.message || e).split('\n')[0].slice(0, 120) + '), Muse sẽ tải từ link'); }
  await box.fill(gui + (soTep ? '\n(Các tệp này tôi cũng đã đính kèm ngay trong tin nhắn.)' : '') + '\n\n---\nMã việc: ' + maViec + '. ' + DAN);
  await m.locator(ROOT + ' button[aria-label="Send"], ' + ROOT + ' button[aria-label="Gửi"]').first().click({ timeout: soTep ? 120000 : 15000 }).catch(() => { throw new Error('Chưa gửi việc: không bấm được nút Gửi'); });
  daGui = true;
  // Muse có thể nhảy sang tab khác ngay khi nhận việc, làm khung chat nằm khuất. Không thấy tin nhắn thì vẫn chờ: đóng hồ sơ lúc này là cắt ngang việc.
  for (const toi = Date.now() + (soTep ? 150000 : 40000); Date.now() < toi;) { const s = await xem(); if (s.thay || s.chu.length || s.hoi || (s.ban && Date.now() > toi - 30000)) break; await sleep(500); }
  if (!daThay) { if ((await box.inputValue({ timeout: 3000 }).catch(() => '')).includes(maViec)) throw new Error('Chưa gửi việc: đã bấm Gửi nhưng tin nhắn vẫn nằm trong ô nhập của Muse'); log('Chưa thấy tin nhắn vừa gửi trong khung chat, vẫn chờ Muse làm'); }
  log(cu ? 'Đã nhắn tiếp, chờ Muse' : 'Đã gửi việc, chờ Muse');

  const het = Date.now() + phut * 60000; let dau = Date.now(), hoi = '', tu = 0, truoc = '', yen = Date.now(), kq = null, daBao = '', trangDang = '';
  while (Date.now() < het) {
    await sleep(1500);
    const ds = await viecMuse(); for (const x of ds) if (!TAN.test(x.tt)) viecCu.delete(x.id); // việc cũ được làm tiếp thì cũng là việc của lượt này
    const s = await xem(), dau_vet = JSON.stringify([s.chu, s.anh, s.phim]), co = s.chu.length + s.anh.length + s.phim > 0;
    // Cho trang Chat thấy Muse đang trả lời tới đâu và đang ở trang nào.
    if (report && s.chu.join('\n\n') !== daBao) report(daBao = s.chu.join('\n\n'));
    if (chrome) { const t = page.context().pages().filter((x) => x !== page && !san_co.has(x) && /^https?:/.test(x.url())).pop(), h = t ? new URL(t.url()).hostname.replace(/^www\./, '') : ''; if (h && h !== trangDang) log('Đang mở ' + (trangDang = h)); }
    if (s.hoi && await choPhep(s.hoi)) { hoi = ''; dau = yen = Date.now(); continue; }
    if (!s.hoi) lan = 0;
    if (s.hoi) {
      if (s.hoi !== hoi) { hoi = s.hoi; tu = Date.now(); log('Muse đang chờ bạn cho phép: ' + hoi); }
      if (Date.now() - tu >= cho) break;
      continue;
    }
    if (hoi) { hoi = ''; dau = yen = Date.now(); log('Bạn đã trả lời, Muse làm tiếp'); }
    if (dau_vet !== truoc || s.ban) { truoc = dau_vet; yen = Date.now(); continue; }
    if (!co) { if (Date.now() - dau > (chrome ? 300000 : 180000)) throw new Error('Đã gửi việc nhưng ' + (chrome ? 5 : 3) + ' phút Muse chưa trả lời. Xem tại ' + m.url()); continue; }
    // Có lời báo cuối thì chỉ chờ chữ đứng yên một chút; chưa có thì có thể Muse còn làm tiếp, chờ lâu hơn.
    // Trên Chrome, Muse hay nhắn "chưa xong, đang chờ trang xử lý" giữa chừng rồi làm tiếp, nên chờ thêm rồi mới tin.
    const b = baoCao(s.chu), nghi = Date.now() - yen;
    // Tiện ích báo Muse đã dừng thì khỏi đoán theo chữ. Vẫn chờ 20 giây phòng khi Muse làm tiếp.
    if (chrome && nghi > Math.min(im, b ? 20000 : 60000) && (!b || b.loai === 'CHƯA XONG') && daDung(ds)) { kq = s; break; }
    if (Date.now() - yen > (!b ? im : chrome && b.loai === 'CHƯA XONG' ? (CON_LAM.test(b.y) ? im : Math.min(im, 45000)) : 6000)) { kq = s; break; }
  }
  const link = m.url(); let bao = kq && baoCao(kq.chu);
  if (hoi) throw new Error('Muse đang chờ bạn cho phép, việc CHƯA xong. Mở hồ sơ này, vào ' + link + ' rồi bấm chọn. Muse hỏi: ' + hoi);
  if (kq && canh && tuBam) {
    // Lịch của Muse chạy thử sau khi trả lời và xin phép riêng. Cho phép xong, 45 giây không hỏi thêm gì thì thôi.
    log('Chờ lịch của Muse xin phép'); let cuoi = Date.now(); const toi = Date.now() + canh;
    while (Date.now() < toi && !(choLich && Date.now() - cuoi > 45000)) { const s = await xem(); if (!s.hoi) lan = 0; if (s.hoi && await choPhep(s.hoi)) { cuoi = Date.now(); continue; } await sleep(1500); }
    if (choLich) { log('Lịch của Muse đã được cho phép'); bao = { loai: 'HOÀN TẤT', y: '' }; }
  }
  if (!kq) throw new Error('Đã gửi việc nhưng quá ' + phut + ' phút Muse chưa xong. Xem tại ' + link);
  if (bao && bao.loai === 'HOÀN TẤT') { const het = kq.chu.length - 1; kq.chu = kq.chu.filter((x, i) => i === het || (baoCao([x]) || {}).loai !== 'CHƯA XONG'); } // bỏ lời nhắn giữa chừng
  const chu = kq.chu.length > 1 && kq.chu[0].length < 250 && DANG_LAM.test(kq.chu[0]) ? kq.chu.slice(1).join('\n\n') : kq.chu.join('\n\n');
  if (chu.length < 400 && HET_LUOT.test(chu)) throw new Error('Muse báo hết lượt: ' + chu.replace(/\s+/g, ' ') + '\nCuộc trò chuyện: ' + link);
  let n = 0;
  for (const src of kq.anh) {
    const b64 = await m.evaluate(async (s) => { try { const b = new Uint8Array(await (await fetch(s)).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(t); } catch { return ''; } }, src);
    if (b64) await save('anh-' + ++n + '.png', Buffer.from(b64, 'base64'));
  }
  // Việc làm trên Chrome: ghi lại trang Muse dừng ở đó, làm bằng chứng nó có mở thật.
  let cuoi = '';
  if (chrome) { const t = page.context().pages().filter((x) => x !== page && !san_co.has(x) && /^https?:/.test(x.url())); const x = t[t.length - 1]; cuoi = x ? 'Trang cuối trên Chrome: ' + x.url() : chat ? '' : 'Muse không để lại tab nào trên Chrome';
    if (x) { await x.bringToFront().catch(() => {}); const a = await x.screenshot({ timeout: 10000 }).catch(() => null); if (a) await save('trang-cuoi.png', a); }
    if (bao && bao.loai === 'HOÀN TẤT') for (const y of t) await y.close().catch(() => {}); // còn dở thì để tab lại cho bạn xem
    await page.bringToFront().catch(() => {}); }
  const ra = [chu, cuoi, kq.link.length ? 'Đường link: ' + kq.link.map((h) => { try { return decodeURI(h); } catch { return h; } }).join('\n') : '', kq.anh.length ? 'Ảnh: ' + kq.anh.length + ' (đã lưu ' + n + ')' : '', kq.phim ? 'Video: ' + kq.phim + ' (xem trong Muse)' : '', daCho.length ? 'App đã tự cho phép: ' + daCho.join('; ') : '', 'Cuộc trò chuyện: ' + link].filter(Boolean).join('\n\n');
  await save('tra-loi.txt', viec + '\n\n---\n\n' + ra);
  if (!bao) throw new Error('Muse dừng lại mà không báo đã xong hay chưa, bạn xem lại giúp.\n\n' + ra);
  if (bao.loai === 'CẦN BẠN') throw new Error('Muse cần bạn làm: ' + (bao.y || 'xem trong câu trả lời') + '\n\n' + ra);
  if (bao.loai === 'CHƯA XONG') throw new Error('Muse báo chưa xong: ' + (bao.y || 'xem trong câu trả lời') + '\n\n' + ra);
  return ra;
}
`;

/** Cùng kịch bản, mặc định làm trên trình duyệt của hồ sơ. Là file riêng để chọn được ở cột Kịch bản của Google Sheet. */
export const MUSE_CHROME_FILE = 'giao-viec-muse-chrome.mjs';
export const MUSE_CHROME_OLD: string[] = ['bd3d74294a5bf773cbcf00484439a7707df774639540776f37cda27fc5ea4cbf', 'f8c8839467b3c4091df1723dcdfb4c5e45c899f1b614ef6ec2060ef12abb535e', '233293de67c291720b3f8d520572f2f34543cca24ccec0c54ba59539f0f4bae4', '3d19c2d0e76557723f2841bf91e42e6eeaeb86aa780b59f193127425a32ad30c'];
export const MUSE_CHROME_SCRIPT = MUSE_SCRIPT.replace('// @name Giao việc cho Muse\n', '// @name Giao việc cho Muse, làm trên Chrome của hồ sơ\n')
  .replace(/(\/\/ @description ).*/, '$1Muse tự điều khiển trình duyệt của hồ sơ này bằng tiện ích Muse, dùng IP và các tài khoản đã đăng nhập trong hồ sơ. Hồ sơ phải gắn tiện ích Muse.')
  .replace(/(\/\/ @input phut \|.*\| )20/, (_, a) => a + '60').replace(/(\/\/ @input noi \|.*\| )cloud/, '$1chrome');
