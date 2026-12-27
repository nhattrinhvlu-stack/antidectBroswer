#!/usr/bin/env node
// Máy chủ MCP (stdio) cho app Antidetect: để một AI (Claude, ChatGPT qua tunnel-client...) mở hồ sơ và thao tác trang.
// Cần bật API trong Cài đặt của app. Biến môi trường:
//   ANTIDETECT_TOKEN_FILE  file chứa token API (nên dùng), hoặc ANTIDETECT_TOKEN
//   ANTIDETECT_API         mặc định http://127.0.0.1:35111/v1
//   ANTIDETECT_ONLY        tên các hồ sơ được phép, cách nhau dấu phẩy; bỏ trống là mọi hồ sơ
//   ANTIDETECT_SCRIPTS     đặt là 1 để AI được lưu và chạy kịch bản trong tab Tự động. Kịch bản là mã chạy với toàn quyền trên máy này, nên mặc định tắt.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright-core';

const API = (process.env.ANTIDETECT_API ?? 'http://127.0.0.1:35111/v1').replace(/\/+$/, '');
const TOKEN = (process.env.ANTIDETECT_TOKEN_FILE ? readFileSync(process.env.ANTIDETECT_TOKEN_FILE, 'utf8') : process.env.ANTIDETECT_TOKEN ?? '').trim();
const ONLY = (process.env.ANTIDETECT_ONLY ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const SCRIPTS = process.env.ANTIDETECT_SCRIPTS === '1';
const open = new Map(); // id hồ sơ -> { browser, page }

async function api(method, path, body) {
  let r; try { r = await fetch(API + path, { method, headers: { authorization: 'Bearer ' + TOKEN }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(90000) }); }
  catch { throw new Error('Không gọi được app Antidetect. Hãy mở app và bật API trong Cài đặt.'); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? `API trả mã ${r.status}`); return d;
}
const allowed = (p) => !ONLY.length || ONLY.includes(p.name.toLowerCase());
async function find(ref) {
  if (typeof ref !== 'string' || !ref.trim()) throw new Error('Thiếu profile (tên hoặc id hồ sơ)');
  const all = (await api('GET', '/profiles')).filter(allowed), k = ref.trim().toLowerCase(), hit = all.filter((p) => p.id === ref.trim() || p.name.toLowerCase() === k);
  if (hit.length !== 1) throw new Error(hit.length ? `Có ${hit.length} hồ sơ trùng tên "${ref}", hãy dùng id` : `Không có hồ sơ "${ref}". Gọi profiles_list để xem danh sách.`);
  return hit[0];
}
async function session(ref) {
  const p = await find(ref), s = open.get(p.id); if (s?.browser.isConnected()) { if (s.page.isClosed()) s.page = s.browser.contexts()[0].pages().at(-1) ?? await s.browser.contexts()[0].newPage(); return s; }
  open.delete(p.id); throw new Error(`Hồ sơ "${p.name}" chưa được mở qua MCP. Gọi profile_open trước.`);
}
const settle = async (page) => { await page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(600); };
const where = async (page) => `Đang ở: ${page.url()}\nTiêu đề: ${await page.title().catch(() => '')}`;
const el = (page, n) => { if (!Number.isInteger(n) || n < 1) throw new Error('ref phải là số lấy từ page_read'); return page.locator(`[data-mcp="${n}"]`).first(); };

/* Chạy trong trang: đánh số các phần tử bấm/gõ được đang hiện, trả về chữ của trang. Không trả giá trị đã gõ trong ô nhập. */
function scan({ maxChars, maxItems }) {
  document.querySelectorAll('[data-mcp]').forEach((e) => e.removeAttribute('data-mcp'));
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const items = []; let n = 0, more = 0;
  for (const e of document.querySelectorAll('a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=textbox],[role=tab],[role=menuitem],[role=checkbox],[role=option],[contenteditable=true]')) {
    if (e.type === 'hidden' || e.disabled || !vis(e)) continue; if (n >= maxItems) { more++; continue; }
    const tag = e.tagName.toLowerCase(), isBtn = tag === 'input' && ['submit', 'button', 'reset'].includes(e.type);
    const label = (e.getAttribute('aria-label') || (isBtn ? e.value : '') || e.innerText || e.placeholder || e.name || e.title || e.querySelector?.('img')?.alt || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    e.setAttribute('data-mcp', String(++n)); items.push(`[${n}] ${e.getAttribute('role') || tag}${tag === 'input' ? ':' + e.type : ''} "${label}"`);
  }
  const text = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n');
  return { items, more, text: text.slice(0, maxChars), cut: Math.max(0, text.length - maxChars) };
}

const P = { profile: { type: 'string', description: 'Tên hoặc id hồ sơ, lấy từ profiles_list' } };
const TOOLS = [
  { name: 'profiles_list', ro: true, description: 'Use this first. Lists the antidetect browser profiles (name, id, running state, proxy country, and whether it is a phone profile) that can be opened.', props: {}, run: async () => {
    const ps = (await api('GET', '/profiles')).filter(allowed); return ps.length ? ps.map((p) => `- ${p.name} | id ${p.id} | ${open.has(p.id) ? 'đang điều khiển qua MCP' : p.state}${p.geo?.country ? ' | IP ' + p.geo.country : ''}${p.phone ? ' | điện thoại ' + p.phone.split(';').at(-1) + ' (trang hiện bản di động)' : ''}`).join('\n') : 'Chưa có hồ sơ nào.'; } },
  { name: 'profile_open', description: 'Use this to start a profile\'s browser window and take control of it. Must be called before any page_* tool. The profile must not already be open by hand.', props: P, req: ['profile'], run: async ({ profile }) => {
    const p = await find(profile); if (open.get(p.id)?.browser.isConnected()) return 'Hồ sơ này đã mở sẵn.';
    let ws = p.wsEndpoint, warn = []; if (p.state !== 'stopped' && !ws) throw new Error(`Hồ sơ "${p.name}" đang mở bằng tay. Hãy đóng cửa sổ đó rồi gọi lại.`);
    if (!ws) { const r = await api('POST', `/profiles/${p.id}/start`); ws = r.wsEndpoint; warn = r.warnings ?? []; }
    const browser = await chromium.connectOverCDP(ws), ctx = browser.contexts()[0], s = { browser, page: ctx.pages().at(-1) ?? await ctx.newPage() };
    ctx.on('page', (pg) => { s.page = pg; }); open.set(p.id, s);
    return `Đã mở hồ sơ "${p.name}".${warn.length ? '\nCảnh báo: ' + warn.join('; ') : ''}\n${await where(s.page)}`; } },
  { name: 'profile_close', description: 'Use this when the task is finished: closes the profile\'s browser window. Cookies and logins are kept.', props: P, req: ['profile'], run: async ({ profile }) => {
    const p = await find(profile), s = open.get(p.id); open.delete(p.id); await s?.browser.close().catch(() => {}); await api('POST', `/profiles/${p.id}/stop`); return `Đã đóng hồ sơ "${p.name}".`; } },
  { name: 'page_goto', description: 'Use this to load a web address (http or https) in the opened profile.', props: { ...P, url: { type: 'string', description: 'Địa chỉ đầy đủ, ví dụ https://example.com' } }, req: ['profile', 'url'], run: async ({ profile, url }) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new Error('url phải bắt đầu bằng http:// hoặc https://');
    const { page } = await session(profile); await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); await settle(page); return where(page); } },
  { name: 'page_read', ro: true, description: 'Use this to see the current page: its visible text and a numbered list of clickable/typable elements. Call it again after every navigation or click, because the numbers change.', props: { ...P, max_chars: { type: 'integer', description: 'Số ký tự chữ tối đa, mặc định 6000' } }, req: ['profile'], run: async ({ profile, max_chars }) => {
    const { page } = await session(profile), r = await page.evaluate(scan, { maxChars: Math.min(Math.max(Number(max_chars) || 6000, 500), 30000), maxItems: 150 });
    return `${await where(page)}\n\nPhần tử thao tác được (dùng số trong ngoặc làm ref):\n${r.items.join('\n') || '(không có)'}${r.more ? `\n(còn ${r.more} phần tử nữa không liệt kê)` : ''}\n\nChữ trên trang:\n${r.text}${r.cut ? `\n(còn ${r.cut} ký tự chưa hiện, tăng max_chars để xem)` : ''}`; } },
  { name: 'page_click', description: 'Use this to click an element by its number from the latest page_read.', props: { ...P, ref: { type: 'integer', description: 'Số của phần tử trong page_read' } }, req: ['profile', 'ref'], run: async ({ profile, ref }) => {
    const s = await session(profile); await el(s.page, ref).click({ timeout: 8000 }); await settle(s.page); return where(s.page); } },
  { name: 'page_type', description: 'Use this to put text into an input, textarea or editable box by its number from the latest page_read. Replaces what was there. Set enter=true to submit.', props: { ...P, ref: { type: 'integer', description: 'Số của ô nhập trong page_read' }, text: { type: 'string' }, enter: { type: 'boolean', description: 'Nhấn Enter sau khi gõ' } }, req: ['profile', 'ref', 'text'], run: async ({ profile, ref, text, enter }) => {
    if (typeof text !== 'string') throw new Error('text phải là chuỗi'); const s = await session(profile), l = el(s.page, ref);
    await l.fill(text, { timeout: 8000 }); if (enter) { await l.press('Enter'); await settle(s.page); } return `Đã gõ ${text.length} ký tự.\n${await where(s.page)}`; } },
  { name: 'page_key', description: 'Use this to press one keyboard key on the page, e.g. Enter, Escape, Tab, PageDown, ArrowDown.', props: { ...P, key: { type: 'string' } }, req: ['profile', 'key'], run: async ({ profile, key }) => {
    if (typeof key !== 'string' || !/^[A-Za-z0-9+]{1,30}$/.test(key)) throw new Error('key không hợp lệ'); const { page } = await session(profile); await page.keyboard.press(key); await settle(page); return where(page); } },
  { name: 'page_back', description: 'Use this to go back one page in the profile\'s history.', props: P, req: ['profile'], run: async ({ profile }) => { const { page } = await session(profile); const from = page.url(); await page.evaluate(() => history.back()).catch(() => {}); await page.waitForURL((u) => u.href !== from, { timeout: 8000 }).catch(() => {}); await settle(page); return where(page); /* goBack của Playwright treo khi trang được lấy lại từ bộ nhớ đệm */ } },
  { name: 'page_screenshot', ro: true, description: 'Use this only when page_read is not enough (images, layout, charts): returns a picture of the visible part of the page.', props: P, req: ['profile'], run: async ({ profile }) => {
    const { page } = await session(profile); return { image: (await page.screenshot({ type: 'jpeg', quality: 55, timeout: 20000 })).toString('base64') }; } },
];
const S = { script: { type: 'string', description: 'Tên file kịch bản, ví dụ lay-gia.mjs, lấy từ script_list hoặc script_save' } };
/* Cho AI xem đúng nội dung file kịch bản đã lưu, để nó tự thấy kết quả sai (MCP chạy cùng máy với app nên đọc thẳng được). */
const preview = (r) => r.files.filter((f) => /\.(txt|csv|json|md|html)$/i.test(f) && !['nhat-ky.txt', 'ket-qua.json'].includes(f)).slice(0, 4).map((f) => { try { const t = readFileSync(join(r.outDir, f), 'utf8'); return `\n\nNội dung ${f} (${t.length} ký tự${t.length > 900 ? ', 900 ký tự đầu' : ''}), hãy kiểm tra có đúng yêu cầu không:\n${t.slice(0, 900)}`; } catch { return ''; } }).join('');
const showRun = (r, sec) => { if (!r) return 'Chưa có lần chạy nào.'; const head = r.running ? `CÒN ĐANG CHẠY${sec ? ` sau ${sec} giây` : ''}. Gọi script_status để xem tiếp, hoặc script_stop để dừng.` : r.items.every((i) => i.state === 'done') ? 'ĐẠT' : 'CHƯA ĐẠT';
  return `Kịch bản ${r.script}: ${head}\n` + r.items.map((i) => `\nHồ sơ "${i.profile}": ${i.state}${i.error ? '\nLỗi: ' + i.error : ''}${i.result ? '\nGiá trị trả về: ' + i.result : ''}\nNhật ký:\n${i.logs.map((l) => '  ' + l).join('\n') || '  (trống)'}`).join('\n') + `\n\nFile trong thư mục kết quả: ${r.files.join(', ') || '(chưa có)'}` + preview(r); };
const SCRIPT_TOOLS = [
  { name: 'script_guide', ro: true, description: 'Use this before writing any automation script. Returns the required file format and rules for scripts that the Antidetect app can run on its profiles.', props: {}, run: async () => (await api('GET', '/scripts/guide')).text },
  { name: 'script_list', ro: true, description: 'Use this to see the automation scripts already saved in the app (file, name, inputs).', props: {}, run: async () => { const l = await api('GET', '/scripts'); return l.length ? l.map((s) => `- ${s.file} | ${s.name}${s.inputs.length ? ' | ô nhập: ' + s.inputs.map((i) => `${i.key}="${i.value}"`).join(', ') : ''}`).join('\n') : 'Chưa có kịch bản nào.'; } },
  { name: 'script_read', ro: true, description: 'Use this to read the full code of a saved script before changing it.', props: S, req: ['script'], run: async ({ script }) => (await api('GET', '/scripts/' + encodeURIComponent(String(script)))).code },
  { name: 'script_save', description: 'Use this to save a script into the app (it appears in the Tự động tab at once). Saving under an existing name replaces that script. Always follow script_guide, and run script_test afterwards.', props: { name: { type: 'string', description: 'Tên ngắn không dấu, ví dụ lay-gia-san-pham' }, code: { type: 'string', description: 'Toàn bộ nội dung file .mjs' } }, req: ['name', 'code'], run: async ({ name, code }) => {
    const s = await api('POST', '/scripts', { name: String(name).replace(/\.mjs$/i, ''), code, overwrite: true }); return `Đã lưu ${s.file} ("${s.name}"). Ô nhập: ${s.inputs.map((i) => `${i.key}="${i.value}"`).join(', ') || 'không có'}. Hãy gọi script_test để chạy thử.`; } },
  { name: 'script_test', description: 'Use this after script_save to run the script on ONE profile (or, with `profiles`, on up to 4 profiles at the same time, for example a desktop and a phone profile) and get its log, return value, error and saved files. The answer includes the content of saved text files: read it and compare with what the user asked for, a run without errors can still be wrong. Fix the script and test again until the result is correct. Waits up to about 80 seconds.', props: { ...S, ...P, input: { type: 'object', description: 'Giá trị các ô @input, dạng { khóa: "chuỗi" }. Bỏ trống để dùng giá trị mặc định trong kịch bản.', additionalProperties: { type: 'string' } }, profiles: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Tên hoặc id của nhiều hồ sơ để chạy cùng lúc (tối đa 4). Dùng thay cho profile.' } }, req: ['script'], run: async ({ script, profile, profiles, input }) => {
    const names = Array.isArray(profiles) && profiles.length ? profiles : profile ? [profile] : []; if (!names.length || names.length > 4) throw new Error('Cần profile (một hồ sơ) hoặc profiles (1 đến 4 hồ sơ).'); const ps = []; for (const n of names) ps.push(await find(n)); const info = (await api('GET', '/scripts')).find((s) => s.file === script); if (!info) throw new Error(`Không có kịch bản ${script}. Gọi script_list để xem danh sách.`);
    await api('POST', `/scripts/${encodeURIComponent(script)}/run`, { profiles: [...new Set(ps.map((p) => p.id))], input: { ...Object.fromEntries(info.inputs.map((i) => [i.key, i.value])), ...(input ?? {}) }, parallel: ps.length });
    const t0 = Date.now(); let r; do { await new Promise((ok) => setTimeout(ok, 1000)); r = await api('GET', '/run'); } while (r?.running && Date.now() - t0 < 80000);
    return showRun(r, Math.round((Date.now() - t0) / 1000)); } },
  { name: 'script_status', ro: true, description: 'Use this to see the current or most recent script run: state, logs, return values and saved files.', props: {}, run: async () => showRun(await api('GET', '/run')) },
  { name: 'script_stop', description: 'Use this to stop the script run that is in progress.', props: {}, run: async () => { await api('POST', '/stop-run'); return 'Đã yêu cầu dừng.'; } },
];
if (SCRIPTS) TOOLS.push(...SCRIPT_TOOLS);
const INSTRUCTIONS = 'Điều khiển các hồ sơ trình duyệt Antidetect trên máy người dùng. Trình tự: profiles_list -> profile_open -> page_goto -> page_read -> page_click / page_type -> page_read lại -> profile_close khi xong. Số ref chỉ đúng với lần page_read gần nhất. Không nhập mật khẩu hay mã xác minh; hãy nhờ người dùng tự nhập trong cửa sổ trình duyệt.' + (SCRIPTS ? ' Khi người dùng nhờ làm một việc lặp lại (tool auto, kịch bản): gọi script_guide, mở trang thật bằng profile_open + page_goto + page_read để xem đúng chữ trên nút và cấu trúc trang, viết kịch bản, script_save, rồi script_test trên một hồ sơ; đọc nhật ký, sửa và thử lại tới khi kết quả đúng với yêu cầu, sau đó báo người dùng tên kịch bản để họ bấm Chạy trong tab Tự động. Khi người dùng báo kịch bản sai: script_read, sửa, script_save cùng tên, script_test lại.' : '');

async function handle(m) {
  switch (m.method) {
    case 'initialize': return { protocolVersion: ['2025-06-18', '2025-03-26', '2024-11-05'].includes(m.params?.protocolVersion) ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'antidetect', version: '0.1.0' }, instructions: INSTRUCTIONS };
    case 'ping': return {};
    case 'tools/list': return { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: { type: 'object', properties: t.props, required: t.req ?? [], additionalProperties: false }, annotations: { readOnlyHint: !!t.ro, openWorldHint: true } })) };
    case 'tools/call': {
      const t = TOOLS.find((x) => x.name === m.params?.name); if (!t) throw Object.assign(new Error('Không có công cụ này'), { code: -32602 });
      try { const r = await t.run(m.params.arguments ?? {}); return { content: [typeof r === 'string' ? { type: 'text', text: r } : { type: 'image', data: r.image, mimeType: 'image/jpeg' }] }; }
      catch (e) { return { content: [{ type: 'text', text: 'Lỗi: ' + String(e?.message ?? e).split('\n')[0].slice(0, 400) }], isError: true }; }
    }
    default: throw Object.assign(new Error('Không hỗ trợ: ' + m.method), { code: -32601 });
  }
}
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
let chain = Promise.resolve(); // xử lý lần lượt: hai thao tác trên một trang không chạy chồng nhau
createInterface({ input: process.stdin }).on('line', (line) => {
  let m; try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON không hợp lệ' } }); }
  if (m.id === undefined || m.id === null) return; // thông báo, không cần trả lời
  chain = chain.then(() => handle(m)).then((result) => send({ jsonrpc: '2.0', id: m.id, result }), (e) => send({ jsonrpc: '2.0', id: m.id, error: { code: e.code ?? -32603, message: e.message } }));
}).on('close', async () => { await chain; for (const s of open.values()) await s.browser.close().catch(() => {}); process.exit(0); }); // chỉ ngắt kết nối, không tự đóng hồ sơ
