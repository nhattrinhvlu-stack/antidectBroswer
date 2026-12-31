// Cách gọi một hồ sơ trong Google Sheet: ID ngắn "#a1b2c3d4" (phía sau ghi gì cũng được), ID đầy đủ, hoặc tên.
/** Có dấu # để Google Sheet luôn coi là chữ: "12345678" hay "1234e567" sẽ bị đổi thành số. */
export const shortId = (id: string) => '#' + id.slice(0, 8);
/** Chữ để chép vào cột Hồ sơ: ID để app nhận, tên để người đọc. */
export const refText = (p: { id: string; name: string }) => `${shortId(p.id)} ${p.name.replace(/\s+/g, ' ').trim()}`;
/** Bỏ qua khác biệt không nhìn thấy: khoảng trắng thừa, ký tự ẩn, hoa thường, kiểu gõ dấu (hoà và hòa). */
export const nameKey = (s: string) => s.normalize('NFD').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').toLowerCase().split(/\s+/).filter(Boolean).map((w) => w.replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '') + (w.match(/[\u0300\u0301\u0303\u0309\u0323]/g) ?? []).join('')).join(' ').normalize('NFC');
export function findProfiles<T extends { id: string; name: string }>(list: T[], ref: string): T[] {
  const s = ref.trim(), full = list.filter((p) => p.id === s.toLowerCase()); if (full.length) return full;
  const m = /^#([0-9a-f]{8})(?![0-9a-z])/i.exec(s), k = nameKey(s); if (m) { const hit = list.filter((p) => p.id.startsWith(m[1]!.toLowerCase())); if (hit.length) return hit; }
  return k ? list.filter((p) => nameKey(p.name) === k) : [];
}
