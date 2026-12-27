import { randomInt } from 'node:crypto';

/**
 * Điện thoại Android có thật, cho hồ sơ điện thoại. Kích thước màn hình tính bằng điểm CSS như Chrome trên máy đó báo.
 * Chiều cao vùng xem (màn hình trừ thanh trạng thái, thanh địa chỉ, thanh điều hướng) là ước lượng, chưa đo trên máy thật.
 * Thêm máy ở đây là đủ, không phải build lại lõi. Hồ sơ lưu nguyên máy của nó nên sửa danh sách không đổi hồ sơ đã tạo.
 * [mã máy, tên, các đời Android, rộng, cao, tỉ lệ điểm ảnh, cao vùng xem, RAM navigator báo, số nhân, hãng GPU, tên GPU, độ phổ biến]
 */
type Phone = [model: string, name: string, android: number[], width: number, height: number, dpr: number, viewHeight: number, ram: number, cores: number, glVendor: string, glRenderer: string, weight: number];
export const PHONES: Phone[] = [
  ['SM-S911B', 'Samsung Galaxy S23', [14, 15, 16], 360, 780, 3, 652, 8, 8, 'Qualcomm', 'Adreno (TM) 740', 3],
  ['SM-S921U', 'Samsung Galaxy S24', [14, 15, 16], 360, 780, 3, 652, 8, 8, 'Qualcomm', 'Adreno (TM) 750', 3],
  ['SM-A546B', 'Samsung Galaxy A54', [14, 15, 16], 360, 780, 3, 652, 8, 8, 'ARM', 'Mali-G68', 4],
  ['Pixel 7', 'Google Pixel 7', [14, 15, 16], 412, 915, 2.625, 785, 8, 8, 'ARM', 'Mali-G710', 2],
  ['Pixel 8', 'Google Pixel 8', [14, 15, 16], 412, 915, 2.625, 785, 8, 9, 'ARM', 'Mali-G715', 2],
  ['2211133G', 'Xiaomi 13', [14, 15], 393, 873, 2.75, 743, 8, 8, 'Qualcomm', 'Adreno (TM) 740', 2],
  ['23021RAAEG', 'Xiaomi Redmi Note 12', [13, 14], 393, 873, 2.75, 743, 4, 8, 'Qualcomm', 'Adreno (TM) 610', 4],
  ['CPH2531', 'OPPO Reno10 5G', [14, 15], 360, 800, 3, 672, 8, 8, 'ARM', 'Mali-G68', 2],
];

/** Chuỗi lưu trong hồ sơ: <phần truyền cho lõi>;<số nhân>;<tên máy>. Phần cho lõi: model,android,rộng,cao,dpr,cao vùng xem,RAM,hãng GPU,tên GPU. */
export const PHONE_FORMAT = /^(([\w -]{2,24}),(\d{2}),(\d{3}),(\d{3,4}),(\d(?:\.\d{1,3})?),(\d{3,4}),(\d{1,2}),([\w .()-]{0,40}),([\w .()-]{0,60}));(\d{1,2});([\w .()-]{2,60})$/;
export function parsePhone(s: string) {
  const m = PHONE_FORMAT.exec(s);
  return m ? { arg: m[1]!, model: m[2]!, android: Number(m[3]), width: Number(m[4]), height: Number(m[5]), dpr: Number(m[6]), viewHeight: Number(m[7]), ram: Number(m[8]), glVendor: m[9]!, glRenderer: m[10]!, cores: Number(m[11]), name: m[12]! } : null;
}

/** Chọn ngẫu nhiên theo độ phổ biến, ưu tiên máy mà ít hồ sơ dùng nhất. used: cột phone của các hồ sơ đã có. */
export function pickPhone(used: string[]): string {
  const count = new Map<string, number>(); for (const u of used) { const k = u.split(',')[0] ?? ''; if (k) count.set(k, (count.get(k) ?? 0) + 1); }
  const per = (p: Phone) => (count.get(p[0]) ?? 0) / p[11], low = Math.min(...PHONES.map(per)), pool = PHONES.filter((p) => per(p) === low);
  let n = randomInt(pool.reduce((a, p) => a + p[11], 0)); const p = pool.find((x) => (n -= x[11]) < 0)!;
  return `${p[0]},${p[2][randomInt(p[2].length)]},${p[3]},${p[4]},${p[5]},${p[6]},${p[7]},${p[9]},${p[10]};${p[8]};${p[1]}`;
}
