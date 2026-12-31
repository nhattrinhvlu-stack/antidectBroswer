// Nối Google Sheet qua một Apps Script do người dùng gắn vào chính bảng tính của họ. App không cần đăng nhập Google.
export type SheetStatus = 'Đã nhận' | 'Đang chạy' | 'Đã xong' | 'Lỗi' | 'Cần xem lại' | 'Lỡ hẹn' | 'Đã hẹn' | 'Đang lặp' | 'Đã dừng';
export interface SheetRow { id: string; h: string; profile: string; script: string; task: string; date: string; from: string; to: string; /** Link cuộc trò chuyện để nhắn tiếp. Chỉ có khi nối bằng đăng nhập Google. */ chat?: string }
/** Ô nào không gửi thì bảng giữ nguyên chữ cũ. */
export interface SheetUpdate { id: string; status: SheetStatus; startedAt?: string; endedAt?: string; note?: string; next?: string; chat?: string }
/** Một lượt đã kết thúc, ghi thêm vào trang Nhật ký. id trùng thì bảng bỏ qua. */
export interface SheetLog { id: string; profile: string; script: string; task: string; status: SheetStatus; startedAt: string; endedAt: string; note: string }
/** live: các dòng app đang giữ (mã và dấu nội dung); stop: các dòng người dùng ghi Dừng. old: bảng còn dùng Apps Script bản cũ. */
export interface SheetReply { rows: SheetRow[]; live: [string, string][]; stop: string[]; old: boolean }
export const SHEET_URL = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;

export const appsScript = (key: string) => `// Dán toàn bộ đoạn này vào Tiện ích mở rộng > Apps Script của bảng tính, bấm Lưu,
// rồi Triển khai > Tùy chọn triển khai mới > Ứng dụng web. Thực thi: Tôi. Ai có quyền truy cập: Bất kỳ ai.
// KEY là mật khẩu giữa app và bảng tính, đừng gửi cho ai.
const KEY = '${key}';
const TAB = 'Lịch';
const COLS = ['Mã', 'Hồ sơ', 'Kịch bản', 'Việc', 'Ngày', 'Từ giờ', 'Đến giờ', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Ghi chú', 'Lần kế tiếp'];
const LOG = 'Nhật ký';
const LOGS = ['Mã lượt', 'Hồ sơ', 'Kịch bản', 'Việc', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Kết quả'];
const ACTIVE = ['Đã nhận', 'Đang chạy', 'Đã hẹn', 'Đang lặp'];

function make_(name, cols) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.getRange(1, 1, s.getMaxRows(), cols.length).setNumberFormat('@');
    s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    s.setFrozenRows(1);
  }
  return s;
}
function tab_() {
  const s = make_(TAB, COLS);
  // Bảng tạo từ bản cũ chưa có cột Ngày: chèn thêm, không đụng dữ liệu đã ghi.
  if (s.getRange(1, 5).getDisplayValues()[0][0] === 'Từ giờ') {
    s.insertColumnBefore(5);
    s.getRange(1, 5, s.getMaxRows(), 1).setNumberFormat('@');
    s.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
  }
  return s;
}
function hash_(r) {
  const t = [r[1].trim(), r[2].trim(), r[3], r[4].trim(), r[5].trim(), r[6].trim()].join('\\u0001');
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36) + '.' + t.length;
}
function doPost(e) {
  const out = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    const q = JSON.parse(e.postData.contents);
    if (q.key !== KEY) return out({ error: 'Sai khóa' });
    lock.waitLock(20000);
    const s = tab_(), n = s.getLastRow() - 1, w = COLS.length;
    const rows = n > 0 ? s.getRange(2, 1, n, w).getDisplayValues() : [];
    const byId = {};
    rows.forEach((r, i) => { if (r[0] && byId[r[0]] === undefined) byId[r[0]] = i; });
    const stopped = (r) => /^dừng$/i.test(r[7].normalize('NFC').trim());
    // Dấu nháy đầu ô: chữ do trang web trả về không bao giờ thành công thức.
    const t = (v) => (v ? "'" + v : '');
    // Ghi gộp các dòng liền nhau: cả nghìn dòng mà ghi từng ô thì Google quá giờ.
    const put = (cells, col) => {
      cells.sort((a, b) => a.i - b.i);
      for (let k = 0; k < cells.length; ) {
        let m = k + 1;
        while (m < cells.length && cells[m].i === cells[m - 1].i + 1) m++;
        s.getRange(cells[k].i + 2, col, m - k, cells[k].v.length).setValues(cells.slice(k, m).map((c) => c.v));
        k = m;
      }
    };
    // Nhật ký ghi trước: nếu mất mạng giữa chừng app gửi lại, mã lượt đã có thì bỏ qua.
    if ((q.logs || []).length) {
      const g = make_(LOG, LOGS), last = g.getLastRow(), from = Math.max(2, last - 3000), have = {};
      if (last >= 2) g.getRange(from, 1, last - from + 1, 1).getDisplayValues().forEach((r) => { have[r[0]] = true; });
      const add = q.logs.filter((l) => !have[l.id]).map((l) => [l.id, l.profile, l.script, l.task, l.status, l.startedAt, l.endedAt, l.note].map(t));
      if (add.length) {
        if (last + add.length > g.getMaxRows()) g.insertRowsAfter(g.getMaxRows(), Math.max(500, add.length));
        g.getRange(last + 1, 1, add.length, LOGS.length).setValues(add);
      }
    }
    const st = {}, ids = [];
    (q.updates || []).forEach((u) => {
      const i = byId[u.id];
      if (i === undefined) return;
      // Người dùng vừa ghi Dừng mà app chưa biết: đừng ghi đè.
      if (stopped(rows[i]) && ACTIVE.indexOf(u.status) >= 0) return;
      const r = rows[i], keep = (v, old) => (v === undefined ? old : v);
      r[7] = u.status; r[8] = keep(u.startedAt, r[8]); r[9] = keep(u.endedAt, r[9]); r[10] = keep(u.note, r[10]); r[11] = keep(u.next, r[11]);
      st[i] = { i: i, v: [r[7], t(r[8]), t(r[9]), t(r[10]), t(r[11])] };
    });
    put(Object.keys(st).map((k) => st[k]), 8);
    const list = [], live = [], stop = [], seen = {}, want = {};
    (q.want || []).forEach((id) => { want[id] = true; });
    const full = (r) => ({ id: r[0], h: hash_(r), profile: r[1].trim(), script: r[2].trim(), task: r[3], date: r[4].trim(), from: r[5].trim(), to: r[6].trim() });
    rows.forEach((r, i) => {
      if (!r[1].trim()) return;
      if (r[7].trim()) {
        if (!r[0] || byId[r[0]] !== i) return;
        if (stopped(r)) stop.push(r[0]);
        else if (ACTIVE.indexOf(r[7].trim()) >= 0) { live.push([r[0], hash_(r)]); if (want[r[0]]) list.push(full(r)); }
        return;
      }
      // Dòng chép từ dòng khác thì trùng mã: cấp mã mới.
      if (!r[0] || seen[r[0]] || byId[r[0]] !== i) { r[0] = Utilities.getUuid(); ids.push({ i: i, v: [r[0]] }); }
      seen[r[0]] = true;
      if (list.length < 500) list.push(full(r));
    });
    put(ids, 1);
    return out({ v: 2, rows: list, live: live, stop: stop });
  } catch (err) {
    return out({ error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}
`;

/** Gửi các trạng thái mới lên bảng, nhận về những dòng còn trống trạng thái. */
export async function syncSheet(url: string, key: string, updates: SheetUpdate[], o: { logs?: SheetLog[]; want?: string[] } = {}): Promise<SheetReply> {
  let r: Response, text: string;
  try { r = await fetch(url, { method: 'POST', body: JSON.stringify({ key, updates, logs: o.logs ?? [], want: o.want ?? [] }), headers: { 'content-type': 'text/plain' }, signal: AbortSignal.timeout(45_000) }); text = await r.text(); }
  catch (e) { throw new Error('Không kết nối được Google Sheet: ' + ((e as Error).name === 'TimeoutError' ? 'quá 45 giây không trả lời' : (e as Error).message)); }
  let j: any; try { j = JSON.parse(text); } catch { throw new Error(`Google Sheet không trả đúng dữ liệu (mã ${r.status}). Kiểm tra lại bước Triển khai: Ai có quyền truy cập phải là Bất kỳ ai.`); }
  if (j.error === 'Sai khóa') throw new Error('Sai khóa. Chép lại Apps Script từ app, dán đè rồi triển khai phiên bản mới.');
  if (j.error) throw new Error('Google Sheet báo lỗi: ' + String(j.error).slice(0, 200));
  if (!Array.isArray(j.rows)) throw new Error('Google Sheet không trả danh sách việc');
  const str = (v: unknown) => String(v ?? '');
  return { old: j.v !== 2, stop: (j.stop ?? []).map(str), live: (j.live ?? []).map((x: any) => [str(x[0]), str(x[1])]),
    rows: j.rows.filter((x: any) => x && typeof x.id === 'string' && x.id).map((x: any) => ({ id: x.id, h: str(x.h), profile: str(x.profile), script: str(x.script), task: str(x.task), date: str(x.date), from: str(x.from), to: str(x.to) })) };
}
