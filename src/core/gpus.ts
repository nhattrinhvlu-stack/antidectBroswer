import { randomInt } from 'node:crypto';

/**
 * Card có thật. Mã và tên đã đối chiếu với danh sách PCI ID (bản 20/12/2026), kiến trúc với bảng gpu_info.json của Dawn trong Chromium 159.
 * Số luồng CPU và RAM tối thiểu là bộ hay đi cùng card đó, để hồ sơ không khai một cấu hình vô lý.
 * Thêm card ở đây là đủ, không phải build lại lõi. Sửa hay xóa dòng cũ không ảnh hưởng hồ sơ đã tạo, vì hồ sơ lưu nguyên card của nó.
 * [hãng, mã, kiến trúc, subgroup nhỏ nhất, lớn nhất, tên, số luồng CPU, RAM tối thiểu, trọng số phổ biến]
 */
type Card = [vendor: 'nvidia' | 'intel' | 'amd', id: string, arch: string, sgMin: number, sgMax: number, name: string, cores: number[], minRam: number, weight: number];
export const CARDS: Card[] = [
  ["nvidia", "1c81", "pascal", 32, 32, "NVIDIA GeForce GTX 1050", [4, 8, 12], 8, 1],
  ["nvidia", "1c02", "pascal", 32, 32, "NVIDIA GeForce GTX 1060 3GB", [8, 12], 8, 1],
  ["nvidia", "1c03", "pascal", 32, 32, "NVIDIA GeForce GTX 1060 6GB", [8, 12, 16], 8, 3],
  ["nvidia", "1b81", "pascal", 32, 32, "NVIDIA GeForce GTX 1070", [8, 12, 16], 16, 1],
  ["nvidia", "1b80", "pascal", 32, 32, "NVIDIA GeForce GTX 1080", [8, 12, 16], 16, 1],
  ["nvidia", "1f82", "turing", 32, 32, "NVIDIA GeForce GTX 1650", [8, 12, 16], 8, 3],
  ["nvidia", "2187", "turing", 32, 32, "NVIDIA GeForce GTX 1650 SUPER", [8, 12], 8, 1],
  ["nvidia", "2184", "turing", 32, 32, "NVIDIA GeForce GTX 1660", [12, 16], 8, 1],
  ["nvidia", "21c4", "turing", 32, 32, "NVIDIA GeForce GTX 1660 SUPER", [12, 16], 16, 3],
  ["nvidia", "2182", "turing", 32, 32, "NVIDIA GeForce GTX 1660 Ti", [12, 16], 16, 2],
  ["nvidia", "1f08", "turing", 32, 32, "NVIDIA GeForce RTX 2060", [12, 16], 16, 2],
  ["nvidia", "1f06", "turing", 32, 32, "NVIDIA GeForce RTX 2060 SUPER", [12, 16], 16, 1],
  ["nvidia", "1e84", "turing", 32, 32, "NVIDIA GeForce RTX 2070 SUPER", [12, 16], 16, 1],
  ["nvidia", "2507", "ampere", 32, 32, "NVIDIA GeForce RTX 3050", [12, 16], 16, 2],
  ["nvidia", "2504", "ampere", 32, 32, "NVIDIA GeForce RTX 3060", [12, 16, 20], 16, 4],
  ["nvidia", "2489", "ampere", 32, 32, "NVIDIA GeForce RTX 3060 Ti", [12, 16, 20], 16, 3],
  ["nvidia", "2484", "ampere", 32, 32, "NVIDIA GeForce RTX 3070", [12, 16, 20], 16, 2],
  ["nvidia", "2206", "ampere", 32, 32, "NVIDIA GeForce RTX 3080", [16, 20, 24], 16, 2],
  ["nvidia", "2882", "lovelace", 32, 32, "NVIDIA GeForce RTX 4060", [12, 16, 20], 16, 4],
  ["nvidia", "2803", "lovelace", 32, 32, "NVIDIA GeForce RTX 4060 Ti", [12, 16, 20], 16, 3],
  ["nvidia", "2786", "lovelace", 32, 32, "NVIDIA GeForce RTX 4070", [16, 20, 24], 32, 2],
  ["nvidia", "2783", "lovelace", 32, 32, "NVIDIA GeForce RTX 4070 SUPER", [16, 20, 24], 32, 2],
  ["nvidia", "2782", "lovelace", 32, 32, "NVIDIA GeForce RTX 4070 Ti", [16, 20, 24], 32, 1],
  ["nvidia", "2704", "lovelace", 32, 32, "NVIDIA GeForce RTX 4080", [16, 24, 32], 32, 1],
  ["nvidia", "25a2", "ampere", 32, 32, "NVIDIA GeForce RTX 3050 Laptop GPU", [8, 12, 16], 8, 2],
  ["nvidia", "2520", "ampere", 32, 32, "NVIDIA GeForce RTX 3060 Laptop GPU", [12, 16], 16, 2],
  ["nvidia", "28a1", "lovelace", 32, 32, "NVIDIA GeForce RTX 4050 Laptop GPU", [12, 16], 16, 2],
  ["nvidia", "28e0", "lovelace", 32, 32, "NVIDIA GeForce RTX 4060 Laptop GPU", [16, 20, 24], 16, 2],
  ["intel", "5912", "gen-9", 8, 32, "Intel(R) HD Graphics 630", [4, 8], 8, 1],
  ["intel", "5916", "gen-9", 8, 32, "Intel(R) HD Graphics 620", [4], 8, 1],
  ["intel", "3e92", "gen-9", 8, 32, "Intel(R) UHD Graphics 630", [6, 12], 8, 2],
  ["intel", "3e98", "gen-9", 8, 32, "Intel(R) UHD Graphics 630", [8, 16], 8, 1],
  ["intel", "9bc5", "gen-9", 8, 32, "Intel(R) UHD Graphics 630", [12, 16, 20], 8, 2],
  ["intel", "9bc8", "gen-9", 8, 32, "Intel(R) UHD Graphics 630", [8, 12], 8, 2],
  ["intel", "4c8a", "gen-12lp", 8, 32, "Intel(R) UHD Graphics 750", [12, 16], 8, 1],
  ["intel", "4692", "gen-12lp", 8, 32, "Intel(R) UHD Graphics 730", [8, 12], 8, 2],
  ["intel", "4680", "gen-12lp", 8, 32, "Intel(R) UHD Graphics 770", [16, 20, 24], 16, 2],
  ["intel", "a780", "gen-12lp", 8, 32, "Intel(R) UHD Graphics 770", [20, 24, 32], 16, 2],
  ["intel", "9b41", "gen-9", 8, 32, "Intel(R) UHD Graphics", [8], 8, 1],
  ["intel", "9a49", "gen-12lp", 8, 32, "Intel(R) Iris(R) Xe Graphics", [8], 8, 2],
  ["intel", "46a6", "gen-12lp", 8, 32, "Intel(R) Iris(R) Xe Graphics", [12, 16, 20], 16, 2],
  ["intel", "a7a0", "gen-12lp", 8, 32, "Intel(R) Iris(R) Xe Graphics", [12, 16, 20], 16, 2],
  ["intel", "7d55", "xe-lpg", 8, 32, "Intel(R) Arc(TM) Graphics", [18, 22], 16, 1],
  ["amd", "67df", "gcn-4", 64, 64, "Radeon RX 580 Series", [8, 12, 16], 8, 2],
  ["amd", "731f", "rdna-1", 32, 64, "AMD Radeon RX 5700 XT", [12, 16], 16, 1],
  ["amd", "73ff", "rdna-2", 32, 64, "AMD Radeon RX 6600", [12, 16], 16, 2],
  ["amd", "73df", "rdna-2", 32, 64, "AMD Radeon RX 6700 XT", [12, 16], 16, 1],
  ["amd", "7480", "rdna-3", 32, 64, "AMD Radeon RX 7600", [12, 16], 16, 1],
  ["amd", "747e", "rdna-3", 32, 64, "AMD Radeon RX 7800 XT", [16, 24], 32, 1],
  ["amd", "164e", "rdna-2", 32, 64, "AMD Radeon(TM) Graphics", [12, 16, 24, 32], 16, 1],
  ["amd", "1638", "gcn-5", 64, 64, "AMD Radeon(TM) Graphics", [12, 16], 8, 1],
];

/** RAM mà lõi khai theo seed (approximated_device_memory.cc trong engine/port.py). */
export const ramOf = (seed: number) => [8, 16, 32][seed % 3]!;

/** Dạng lưu trong hồ sơ: số luồng CPU, rồi đúng chuỗi truyền cho --fingerprint-gpu. */
export const GPU_FORMAT = /^(\d{1,2});((?:nvidia|intel|amd),[0-9a-f]{4},[a-z0-9-]*,\d{1,3},\d{1,3},([\w() .-]{3,60}))$/;
export function parseGpu(s: string) { const m = GPU_FORMAT.exec(s); return m ? { cores: Number(m[1]), arg: m[2]!, name: m[3]! } : null; }

/** Độ lệch ảnh WebGL của hồ sơ tạo trước 25/12/2026. Không còn dùng: anti.bot bắt được ảnh bị lệch (docs/KIEM-TRA.md). Giữ để đọc được sao lưu cũ. */
export const IMAGE_FORMAT = /^(\d|1[0-5]),(\d|1[0-5])$/;

export type Vendor = 'nvidia' | 'intel' | 'amd';
/** Mã hãng PCI của card thật -> hãng. Card khác hãng với card thật bị anti.bot ghi "đồ họa không nhất quán", vì ảnh vẽ ra vẫn là của card thật. */
export const vendorOf = (pciVendorId: number): Vendor | '' => ({ 0x10de: 'nvidia', 0x8086: 'intel', 0x1002: 'amd' } as Record<number, Vendor>)[pciVendorId] ?? '';

/** Chọn ngẫu nhiên theo độ phổ biến, ưu tiên card mà ít hồ sơ dùng nhất. used: cột gpu của các hồ sơ đã có. vendor: hãng card thật của máy, rỗng là chưa biết (chọn mọi hãng). */
export function pickGpu(seed: number, used: string[], vendor: Vendor | '' = ''): string {
  const count = new Map<string, number>(); for (const u of used) { const k = u.split(',')[1] ?? ''; count.set(k, (count.get(k) ?? 0) + 1); }
  const fit = CARDS.filter((c) => c[7] <= ramOf(seed) && (!vendor || c[0] === vendor)), per = (c: Card) => (count.get(c[1]) ?? 0) / c[8], low = Math.min(...fit.map(per)), pool = fit.filter((c) => per(c) === low);
  let n = randomInt(pool.reduce((a, c) => a + c[8], 0)); const c = pool.find((x) => (n -= x[8]) < 0)!;
  return `${c[6][randomInt(c[6].length)]};${c.slice(0, 6).join(',')}`;
}
