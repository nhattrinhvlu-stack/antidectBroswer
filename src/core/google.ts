// Nối thẳng tới Google Sheets bằng tài khoản Google của người dùng, không cần Apps Script.
// Chỉ xin quyền drive.file: app thấy đúng những bảng người dùng chọn hoặc do app tạo.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SheetLog, SheetReply, SheetRow, SheetUpdate } from './sheet.ts';

export interface GoogleClient { id: string; secret: string }
export interface GoogleLink { refresh: string; email: string; id: string; title: string }
export interface SyncOpts { logs?: SheetLog[]; want?: string[]; /** Dòng giao từ app, thêm vào cuối trang Lịch. Mã đã có trên bảng thì bỏ qua. */ add?: SheetRow[]; own: (profile: string) => boolean; machine: string }
export const HOSTS = { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', sheets: 'https://sheets.googleapis.com/v4/spreadsheets', drive: 'https://www.googleapis.com/drive/v3' };
const SCOPE = 'https://www.googleapis.com/auth/drive.file', TAB = 'Lịch', LOG = 'Nhật ký';
const COLS = ['Mã', 'Hồ sơ', 'Kịch bản', 'Việc', 'Ngày', 'Từ giờ', 'Đến giờ', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Ghi chú', 'Lần kế tiếp', 'Máy', 'Cuộc trò chuyện'], LOGS = ['Mã lượt', 'Hồ sơ', 'Kịch bản', 'Việc', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Kết quả'];
const ACTIVE = ['Đã nhận', 'Đang chạy', 'Đã hẹn', 'Đang lặp'], b64 = (b: Buffer) => b.toString('base64url'), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Đọc file JSON tải từ Google Cloud (loại Ứng dụng dành cho máy tính). */
export function parseClient(text: string): GoogleClient {
  let j: any; try { j = JSON.parse(text.replace(/^\ufeff/, '')); } catch { throw new Error('File này không phải JSON. Hãy tải lại file mã ứng dụng từ Google Cloud.'); }
  if (j?.web) throw new Error('Mã này thuộc loại Ứng dụng web. Hãy tạo lại với loại Ứng dụng dành cho máy tính (Desktop app).');
  const c = j?.installed; if (!c || !/^[\w-]+\.apps\.googleusercontent\.com$/.test(String(c.client_id))) throw new Error('File này không có mã ứng dụng Google. Hãy tải file JSON của mã loại Desktop app.');
  return { id: c.client_id, secret: String(c.client_secret ?? '') };
}
/** Giống hệt hash_ trong Apps Script: đổi cách nối thì việc cũ không bị coi là dòng mới. Có link cuộc trò chuyện mới tính thêm cột đó. */
export const hash = (r: string[]) => { const t = [r[1]!.trim(), r[2]!.trim(), r[3], r[4]!.trim(), r[5]!.trim(), r[6]!.trim(), ...(r[13]?.trim() ? [r[13].trim()] : [])].join('\u0001'); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + '.' + t.length; };
class ApiError extends Error { code: number; constructor(m: string, code: number) { super(m); this.code = code; } }
const page = (title: string, text: string) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:18px system-ui;max-width:32em;margin:18vh auto;padding:0 1em"><h1 style="font-size:1.4em">${title}</h1><p>${text}</p>`;

export class Google {
  hosts: typeof HOSTS; client: GoogleClient | null = null;
  #access = new Map<string, { token: string; until: number }>(); #cancel: (() => void) | null = null; #ready = ''; #tab = 0; #unsure = true;
  constructor(hosts = HOSTS) { this.hosts = hosts; }
  get waiting() { return !!this.#cancel; }
  cancel() { this.#cancel?.(); }

  /** Mở trang Google trong trình duyệt thường của người dùng, chờ họ đăng nhập (và chọn bảng nếu pick). */
  async login(pick: boolean, openUrl: (url: string) => unknown, hint = '', ms = 5 * 60_000): Promise<{ refresh: string; ids: string[] }> {
    const c = this.client; if (!c) throw new Error('Chưa có mã ứng dụng Google'); this.cancel();
    const verifier = b64(randomBytes(48)), state = b64(randomBytes(24)); let done!: (q: URLSearchParams) => void, fail!: (e: Error) => void; const got = new Promise<URLSearchParams>((ok, no) => { done = ok; fail = no; }); got.catch(() => {});
    const srv = createServer((q, r) => {
      const u = new URL(q.url!, 'http://127.0.0.1'); r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('connection', 'close');
      if (u.pathname !== '/' || u.searchParams.get('state') !== state) { r.statusCode = 404; return r.end(page('Không tìm thấy trang', 'Hãy quay lại app Antidetect và bấm nối lại.')); }
      const bad = u.searchParams.get('error'); r.end(bad ? page('Chưa nối được', 'Bạn chưa cho phép app. Quay lại app Antidetect để thử lại.') : page('Đã xong', 'Bạn đóng tab này và quay lại app Antidetect.'));
      if (bad) fail(new Error(bad === 'access_denied' ? 'Bạn chưa cho phép app dùng Google Sheet' : 'Google báo lỗi đăng nhập: ' + bad.slice(0, 80))); else done(u.searchParams);
    });
    await new Promise<void>((ok, no) => { srv.once('error', no); srv.listen(0, '127.0.0.1', ok); });
    const cancel = () => fail(new Error('Đã hủy đăng nhập Google')); this.#cancel = cancel; const timer = setTimeout(() => fail(new Error('Quá 5 phút chưa đăng nhập xong. Hãy bấm nối lại.')), ms);
    try {
      const redirect = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, q = new URLSearchParams({ client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state, code_challenge: b64(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256' });
      if (hint) q.set('login_hint', hint); if (pick) { q.set('trigger_onepick', 'true'); q.set('mimetypes', 'application/vnd.google-apps.spreadsheet'); }
      await openUrl(this.hosts.auth + '?' + q); const back = await got;
      const t = await this.#token({ grant_type: 'authorization_code', code: back.get('code') ?? '', redirect_uri: redirect, code_verifier: verifier }); if (!t.refresh_token) throw new Error('Google không trả mã đăng nhập lâu dài. Hãy bấm nối lại.');
      this.#access.set(t.refresh_token, { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 });
      const ids = (back.get('picked_file_ids') ?? '').split(',').map((s) => s.trim()).filter((s) => /^[\w-]+$/.test(s)); if (pick && !ids.length) throw new Error('Bạn chưa chọn bảng nào');
      return { refresh: t.refresh_token, ids };
    } finally { clearTimeout(timer); if (this.#cancel === cancel) this.#cancel = null; srv.close(); srv.closeIdleConnections(); }
  }
  async #token(p: Record<string, string>): Promise<any> {
    const c = this.client; if (!c) throw new Error('Chưa có mã ứng dụng Google'); let r: Response, j: any;
    try { r = await fetch(this.hosts.token, { method: 'POST', body: new URLSearchParams({ client_id: c.id, ...(c.secret ? { client_secret: c.secret } : {}), ...p }), signal: AbortSignal.timeout(30_000) }); j = await r.json(); } catch { throw new Error('Không kết nối được Google'); }
    if (r.ok && j.access_token) return j;
    if (j.error === 'invalid_grant') throw new Error('Phiên đăng nhập Google đã hết hạn hoặc bị thu hồi. Bấm Đổi bảng để đăng nhập lại.');
    if (j.error === 'invalid_client') throw new Error('Google không nhận mã ứng dụng này. Hãy tải lại file JSON từ Google Cloud.'); throw new Error('Google không cho đăng nhập: ' + String(j.error_description ?? j.error ?? r.status).slice(0, 200));
  }
  /** once: thao tác ghi thêm dòng, gửi lại có thể thành hai lần nên không tự thử lại. */
  async #api(refresh: string, method: string, url: string, body?: unknown, once = false): Promise<any> {
    for (let n = 0; ; n++) {
      let a = this.#access.get(refresh); if (!a || a.until < Date.now()) { const t = await this.#token({ grant_type: 'refresh_token', refresh_token: refresh }); this.#access.set(refresh, (a = { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 })); }
      let r: Response, text: string; try { r = await fetch(url, { method, headers: { authorization: 'Bearer ' + a.token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45_000) }); text = await r.text(); }
      catch (e) { if (n < 1 && !once) { await wait(1000); continue; } throw new Error('Không kết nối được Google Sheet: ' + ((e as Error).name === 'TimeoutError' ? 'quá 45 giây không trả lời' : (e as Error).message)); }
      let j: any = {}; try { j = text ? JSON.parse(text) : {}; } catch { /* báo theo mã trạng thái */ } if (r.ok) return j;
      if (r.status === 401 && n < 1) { this.#access.delete(refresh); continue; }
      if (r.status === 429 && n < 3) { await wait(2000 * 2 ** n); continue; } if (r.status >= 500 && !once && n < 2) { await wait(1000 * 2 ** n); continue; }
      const m = String(j.error?.message ?? ''); throw new ApiError(r.status === 404 ? 'Không thấy bảng này nữa: đã bị xóa hoặc tài khoản không còn quyền. Bấm Đổi bảng để chọn lại.' : /has not been used|is disabled/i.test(m) ? 'Chưa bật Google Sheets API hoặc Google Drive API trong dự án Google Cloud của mã ứng dụng.' : r.status === 403 ? 'Google không cho sửa bảng này. Tài khoản cần quyền chỉnh sửa, hoặc bấm Đổi bảng để chọn lại.' : r.status === 429 ? 'Google báo gửi quá nhanh, app sẽ thử lại ở lượt sau.' : `Google Sheet báo lỗi ${r.status}: ${m.slice(0, 200)}`, r.status);
    }
  }
  /** Nối vào bảng đã chọn, hoặc tạo bảng mới khi không có id. */
  async open(refresh: string, id?: string): Promise<GoogleLink> {
    id ??= (await this.#api(refresh, 'POST', this.hosts.sheets, { properties: { title: 'Antidetect - Giao việc' }, sheets: [{ properties: { title: TAB } }] }, true)).spreadsheetId as string;
    const title = await this.#ensure(refresh, id); let email = ''; try { email = String((await this.#api(refresh, 'GET', this.hosts.drive + '/about?fields=user(emailAddress)')).user?.emailAddress ?? ''); } catch { /* chỉ để hiển thị */ }
    return { refresh, email, id, title };
  }
  /** Tạo trang Lịch và Nhật ký nếu thiếu, thêm cột còn thiếu. Không đụng dữ liệu đã có. */
  async #ensure(refresh: string, id: string): Promise<string> {
    const base = `${this.hosts.sheets}/${id}`, meta = () => this.#api(refresh, 'GET', base + '?fields=' + encodeURIComponent('properties.title,sheets.properties(sheetId,title,gridProperties(columnCount))'));
    const find = (m: any, t: string) => (m.sheets ?? []).map((s: any) => s.properties).find((s: any) => s.title === t); let m = await meta();
    const miss = [TAB, LOG].filter((t) => !find(m, t)); if (miss.length) { await this.#api(refresh, 'POST', base + ':batchUpdate', { requests: miss.map((title) => ({ addSheet: { properties: { title } } })) }, true); m = await meta(); }
    const tab = find(m, TAB), log = find(m, LOG), wide = Math.min(tab.gridProperties?.columnCount ?? 26, COLS.length), head = await this.#api(refresh, 'GET', `${base}/values:batchGet?ranges=${encodeURIComponent(`'${TAB}'!A1:${String.fromCharCode(64 + wide)}1`)}&ranges=${encodeURIComponent(`'${LOG}'!A1:H1`)}`), h: string[] = head.valueRanges?.[0]?.values?.[0] ?? [], g: string[] = head.valueRanges?.[1]?.values?.[0] ?? [];
    if (h.length && h[1] !== COLS[1]) throw new Error(`Trang ${TAB} của bảng này đang chứa dữ liệu khác. Hãy đổi tên trang đó rồi nối lại.`);
    const req: any[] = [], data: any[] = [], text = (sheetId: number, from: number, to: number) => ({ repeatCell: { range: { sheetId, startColumnIndex: from, endColumnIndex: to }, cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }, fields: 'userEnteredFormat.numberFormat' } });
    const look = (sheetId: number, n: number) => [{ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: n }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } }, { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } }];
    const old = h[4] === 'Từ giờ', cols = (tab.gridProperties?.columnCount ?? 26) + (old ? 1 : 0); if (old) req.push({ insertDimension: { range: { sheetId: tab.sheetId, dimension: 'COLUMNS', startIndex: 4, endIndex: 5 }, inheritFromBefore: true } });
    if (cols < COLS.length) req.push({ appendDimension: { sheetId: tab.sheetId, dimension: 'COLUMNS', length: COLS.length - cols } }); if (!h.length) req.push(text(tab.sheetId, 0, COLS.length), ...look(tab.sheetId, COLS.length)); else if (old) req.push(text(tab.sheetId, 4, 5)); if (!g.length) req.push(text(log.sheetId, 0, LOGS.length), ...look(log.sheetId, LOGS.length));
    if (req.length) await this.#api(refresh, 'POST', base + ':batchUpdate', { requests: req }, true);
    const last = h[old ? 11 : 12] ?? '', chat = h[old ? 12 : 13] ?? ''; if (!h.length || old) data.push({ range: `'${TAB}'!A1:L1`, values: [COLS.slice(0, 12)] }); if (!last) data.push({ range: `'${TAB}'!M1`, values: [[COLS[12]]] }); if (!chat) data.push({ range: `'${TAB}'!N1`, values: [[COLS[13]]] }); if (!g.length) data.push({ range: `'${LOG}'!A1:H1`, values: [LOGS] });
    if (data.length) await this.#write(refresh, base, data); this.#ready = id; this.#tab = tab.sheetId; this.#unsure = true; return String(m.properties?.title ?? 'Bảng tính');
  }
  #write(refresh: string, base: string, data: unknown[]) { return this.#api(refresh, 'POST', base + '/values:batchUpdate', { valueInputOption: 'RAW', data }); }

  /** Cùng luật với doPost trong Apps Script, thêm: dòng chưa có mã mà hồ sơ không ở máy này thì không đánh mã, để máy có hồ sơ nhận. */
  async sync(l: GoogleLink, updates: SheetUpdate[], o: SyncOpts, again = false): Promise<SheetReply> {
    const base = `${this.hosts.sheets}/${l.id}`; if (this.#ready !== l.id) await this.#ensure(l.refresh, l.id);
    const get = async (range: string): Promise<string[][]> => ((await this.#api(l.refresh, 'GET', `${base}/values/${encodeURIComponent(range)}`)).values ?? []).map((r: unknown[]) => r.map((v) => String(v ?? '')));
    try {
      if (o.logs?.length) {
        const have = new Set(this.#unsure ? (await get(`'${LOG}'!A2:A`)).map((r) => r[0]) : []), add = o.logs.filter((x) => !have.has(x.id)); this.#unsure = true;
        if (add.length) await this.#api(l.refresh, 'POST', `${base}/values/${encodeURIComponent(`'${LOG}'!A1:H1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: add.map((x) => [x.id, x.profile, x.script, x.task, x.status, x.startedAt, x.endedAt, x.note]) }, true);
      }
      if (o.add?.length) {
        // appendCells ghi sau dòng cuối có chữ và không đẩy dòng nào, nên máy khác đang ghi theo số dòng vẫn đúng chỗ.
        const have = new Set((await get(`'${TAB}'!A2:A`)).map((r) => r[0])), cell = (v: string) => ({ userEnteredFormat: { numberFormat: { type: 'TEXT' } }, ...(v ? { userEnteredValue: { stringValue: v } } : {}) });
        const rows = o.add.filter((r) => !have.has(r.id)).map((r) => ({ values: [r.id, r.profile, r.script, r.task, r.date, r.from, r.to, 'Đã nhận', '', '', '', '', o.machine, r.chat ?? ''].map(cell) }));
        if (rows.length) await this.#api(l.refresh, 'POST', base + ':batchUpdate', { requests: [{ appendCells: { sheetId: this.#tab, rows, fields: 'userEnteredValue,userEnteredFormat.numberFormat' } }] }, true);
      }
      const [head = [], ...body] = await get(`'${TAB}'!A1:N`); if (head[1] !== COLS[1] || head[4] !== COLS[4]) { if (again) throw new Error(`Dòng tiêu đề của trang ${TAB} đã bị sửa. Hãy trả lại tên cột: ${COLS.slice(0, 12).join(', ')}.`); await this.#ensure(l.refresh, l.id); return await this.sync(l, updates, { ...o, logs: [] }, true); }
      const rows = body.map((r) => Array.from({ length: 14 }, (_, i) => (i === 13 && head[13] !== COLS[13] ? '' : r[i] ?? ''))), byId = new Map<string, number>(), data: any[] = [], where = head[12] === COLS[12]; rows.forEach((r, i) => { if (r[0] && !byId.has(r[0])) byId.set(r[0], i); });
      const stopped = (r: string[]) => /^dừng$/i.test(r[7]!.normalize('NFC').trim()), noId = (r: string[], i: number) => !r[0] || byId.get(r[0]) !== i, setId = (r: string[], i: number) => { r[0] = randomUUID(); byId.set(r[0], i); data.push({ range: `'${TAB}'!A${i + 2}`, values: [[r[0]]] }); };
      for (const u of updates) {
        let i = byId.get(u.id); if (i === undefined && u.id.startsWith('tam:')) { i = rows.findIndex((r, k) => r[1]!.trim() && !r[7]!.trim() && noId(r, k) && 'tam:' + hash(r) === u.id); if (i < 0) continue; setId(rows[i]!, i); } if (i === undefined) continue;
        const r = rows[i]!; if (stopped(r) && ACTIVE.includes(u.status)) continue; r[7] = u.status; const v = (s: string | undefined) => s ?? null; // null: Google giữ nguyên ô đó
        data.push({ range: `'${TAB}'!H${i + 2}:${where ? 'M' : 'L'}${i + 2}`, values: [[u.status, v(u.startedAt), v(u.endedAt), v(u.note), v(u.next), ...(where ? [o.machine] : [])]] }); if (u.chat && head[13] === COLS[13] && r[13] !== u.chat) data.push({ range: `'${TAB}'!N${i + 2}`, values: [[r[13] = u.chat]] });
      }
      const list: SheetRow[] = [], live: [string, string][] = [], stop: string[] = [], want = new Set(o.want ?? []), full = (r: string[], id = r[0]!): SheetRow => ({ id, h: hash(r), profile: r[1]!.trim(), script: r[2]!.trim(), task: r[3]!, date: r[4]!.trim(), from: r[5]!.trim(), to: r[6]!.trim(), chat: r[13]!.trim() });
      rows.forEach((r, i) => {
        if (!r[1]!.trim()) return;
        if (r[7]!.trim()) { if (noId(r, i)) return; if (stopped(r)) stop.push(r[0]!); else if (ACTIVE.includes(r[7]!.trim())) { live.push([r[0]!, hash(r)]); if (want.has(r[0]!)) list.push(full(r)); } return; }
        if (list.length >= 500) return; if (!noId(r, i)) list.push(full(r)); else if (o.own(r[1]!)) { setId(r, i); list.push(full(r)); } else list.push(full(r, 'tam:' + hash(r)));
      });
      if (data.length) await this.#write(l.refresh, base, data); this.#unsure = false; return { rows: list, live, stop, old: false };
    } catch (e) { if (again || !(e instanceof ApiError) || e.code !== 400 || !/Unable to parse range|No grid with id/i.test(e.message)) throw e; await this.#ensure(l.refresh, l.id); return this.sync(l, updates, o, true); }
  }
}
