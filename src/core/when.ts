// Đọc cột Ngày của Google Sheet: ngày cụ thể, khoảng ngày, mỗi ngày, thứ trong tuần, ngày trong tháng.
export interface When { /** Lặp lại nhiều ngày hay chỉ một ngày. */ repeat: boolean; match(d: Date): boolean; /** Ngày đầu và ngày cuối có thể chạy (0 giờ); null là không giới hạn. */ first: number | null; last: number | null }
const DATE = String.raw`(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})`, SEP = /\s*(?:,|;|\+| và |&)\s*/;
const HELP = 'Viết như: 05/01/2027 · 05/01/2027 - 10/01/2027 · Mỗi ngày · T2, T4, T6 · Mùng 1, 15 hằng tháng';
const midnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

function date(s: string): number {
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), m = iso ? [s, iso[3], iso[2], iso[1]] : s.match(new RegExp(`^${DATE}$`));
  if (!m) throw new Error(/^\d{1,2}\s*[/.-]\s*\d{1,2}$/.test(s) ? `Cột Ngày "${s}" thiếu năm. Ghi đủ, ví dụ 05/01/2027` : `Không hiểu cột Ngày "${s}". ${HELP}`);
  const d = new Date(+m[3]!, +m[2]! - 1, +m[1]!); if (d.getDate() !== +m[1]! || d.getMonth() !== +m[2]! - 1) throw new Error(`Không có ngày ${s}. App đọc theo thứ tự ngày/tháng/năm`); return d.getTime();
}
function weekday(s: string): number | null { if (/^(cn|chủ nhật|chủ nhựt)$/.test(s)) return 0; const m = s.match(/^(?:t|thứ)\s*([2-7])$/); return m ? +m[1]! - 1 : null; }

export function parseWhen(text: string): When {
  const s = text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(), of = (days: number[], repeat: boolean): When => ({ repeat, match: (d) => days.includes(midnight(d.getFullYear(), d.getMonth(), d.getDate())), first: Math.min(...days), last: Math.max(...days) });
  if (/^(mỗi|hằng|hàng) ngày$|^ngày nào cũng( làm)?$/.test(s)) return { repeat: true, match: () => true, first: null, last: null };
  const span = s.match(new RegExp(`^(?:từ )?${DATE}\\s*(?:-|–|—|đến|tới)\\s*${DATE}$`));
  if (span) { const a = date(`${span[1]}/${span[2]}/${span[3]}`), b = date(`${span[4]}/${span[5]}/${span[6]}`); if (b < a) throw new Error(`Cột Ngày "${text}": ngày cuối trước ngày đầu`); return { repeat: a !== b, match: (d) => { const t = midnight(d.getFullYear(), d.getMonth(), d.getDate()); return t >= a && t <= b; }, first: a, last: b }; }
  if (/(mỗi|hằng|hàng) tháng/.test(s)) {
    const days = new Set<number>(); let end = false;
    for (const x of s.replace(/(mỗi|hằng|hàng) tháng/, ' ').trim().split(SEP).map((v) => v.replace(/^(ngày|mùng|mồng)\s*/g, '').replace(/^(ngày|mùng|mồng)\s*/g, '').trim())) {
      if (/^(cuối|cuối tháng)$/.test(x)) end = true; else if (/^\d{1,2}$/.test(x) && +x >= 1 && +x <= 31) days.add(+x); else throw new Error(`Không hiểu cột Ngày "${text}". Ghi như: Mùng 1, 15 hằng tháng`);
    }
    return { repeat: true, match: (d) => days.has(d.getDate()) || (end && new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getDate() === 1), first: null, last: null };
  }
  const parts = s.split(SEP).filter(Boolean), week = new Set<number>(); if (!parts.length) throw new Error('Cột Ngày trống');
  for (const x of parts) { const r = x.split(/\s*(?:-|–|đến|tới)\s*/), a = weekday(r[0]!), b = r.length === 2 ? weekday(r[1]!) : a; if (a === null || b === null || r.length > 2) { week.clear(); break; } for (let i = a; ; i = (i + 1) % 7) { week.add(i); if (i === b) break; } }
  if (week.size) return { repeat: true, match: (d) => week.has(d.getDay()), first: null, last: null };
  const days = [...new Set(parts.map(date))]; return of(days, days.length > 1);
}
