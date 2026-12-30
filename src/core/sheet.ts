// Nối Google Sheet qua một Apps Script do người dùng gắn vào chính bảng tính của họ. App không cần đăng nhập Google.
export type SheetStatus = 'Đã nhận' | 'Đang chạy' | 'Đã xong' | 'Lỗi' | 'Cần xem lại';
export interface SheetRow { id: string; profile: string; script: string; task: string; from: string; to: string }
export interface SheetUpdate { id: string; status: SheetStatus; startedAt?: string; endedAt?: string; note?: string }
export const SHEET_URL = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;

export const appsScript = (key: string) => `// Dán toàn bộ đoạn này vào Tiện ích mở rộng > Apps Script của bảng tính, bấm Lưu,
// rồi Triển khai > Tùy chọn triển khai mới > Ứng dụng web. Thực thi: Tôi. Ai có quyền truy cập: Bất kỳ ai.
// KEY là mật khẩu giữa app và bảng tính, đừng gửi cho ai.
const KEY = '${key}';
const TAB = 'Lịch';
const COLS = ['Mã', 'Hồ sơ', 'Kịch bản', 'Việc', 'Từ giờ', 'Đến giờ', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Ghi chú'];

function tab_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(TAB);
  if (!s) {
    s = ss.insertSheet(TAB);
    s.getRange(1, 1, s.getMaxRows(), COLS.length).setNumberFormat('@');
    s.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
    s.setFrozenRows(1);
  }
  return s;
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
    (q.updates || []).forEach((u) => {
      const i = byId[u.id];
      if (i === undefined) return;
      // Dấu nháy đầu ô: chữ do trang web trả về không bao giờ thành công thức.
      const t = (v) => (v ? "'" + v : '');
      s.getRange(i + 2, 7, 1, 4).setValues([[u.status, t(u.startedAt), t(u.endedAt), t(u.note)]]);
      rows[i][6] = u.status;
    });
    const list = [], seen = {};
    rows.forEach((r, i) => {
      if (!r[1].trim() || r[6].trim()) return;
      // Dòng chép từ dòng khác thì trùng mã: cấp mã mới.
      if (!r[0] || seen[r[0]] || byId[r[0]] !== i) { r[0] = Utilities.getUuid(); s.getRange(i + 2, 1).setValue(r[0]); }
      seen[r[0]] = true;
      if (list.length < 500) list.push({ id: r[0], profile: r[1].trim(), script: r[2].trim(), task: r[3], from: r[4].trim(), to: r[5].trim() });
    });
    return out({ rows: list });
  } catch (err) {
    return out({ error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}
`;

/** Gửi các trạng thái mới lên bảng, nhận về những dòng còn trống trạng thái. */
export async function syncSheet(url: string, key: string, updates: SheetUpdate[]): Promise<SheetRow[]> {
  let r: Response, text: string;
  try { r = await fetch(url, { method: 'POST', body: JSON.stringify({ key, updates }), headers: { 'content-type': 'text/plain' }, signal: AbortSignal.timeout(45_000) }); text = await r.text(); }
  catch (e) { throw new Error('Không kết nối được Google Sheet: ' + ((e as Error).name === 'TimeoutError' ? 'quá 45 giây không trả lời' : (e as Error).message)); }
  let j: any; try { j = JSON.parse(text); } catch { throw new Error(`Google Sheet không trả đúng dữ liệu (mã ${r.status}). Kiểm tra lại bước Triển khai: Ai có quyền truy cập phải là Bất kỳ ai.`); }
  if (j.error === 'Sai khóa') throw new Error('Sai khóa. Chép lại Apps Script từ app, dán đè rồi triển khai phiên bản mới.');
  if (j.error) throw new Error('Google Sheet báo lỗi: ' + String(j.error).slice(0, 200));
  if (!Array.isArray(j.rows)) throw new Error('Google Sheet không trả danh sách việc');
  return j.rows.filter((x: any) => x && typeof x.id === 'string' && x.id).map((x: any) => ({ id: x.id, profile: String(x.profile ?? ''), script: String(x.script ?? ''), task: String(x.task ?? ''), from: String(x.from ?? ''), to: String(x.to ?? '') }));
}
