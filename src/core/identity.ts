import { isIPv4 } from 'node:net';
import { release } from 'node:os';
import { ANDROID_OFF, ANDROID_ON } from './android-features.ts';
import { parsePhone } from './phones.ts';
import { parseGpu } from './gpus.ts';
import type { Geo, Profile } from './types.ts';

const LANG: Record<string, string> = { VN: 'vi-VN', US: 'en-US', GB: 'en-GB', AU: 'en-AU', CA: 'en-CA', DE: 'de-DE', AT: 'de-DE', FR: 'fr-FR', ES: 'es-ES', MX: 'es-MX', IT: 'it-IT', PT: 'pt-PT', BR: 'pt-BR', NL: 'nl-NL', PL: 'pl-PL', JP: 'ja-JP', KR: 'ko-KR', TW: 'zh-TW', CN: 'zh-CN', TH: 'th-TH', ID: 'id-ID', TR: 'tr-TR', UA: 'uk-UA', SE: 'sv-SE', DK: 'da-DK', FI: 'fi-FI', CZ: 'cs-CZ', RO: 'ro-RO', HU: 'hu-HU', GR: 'el-GR' };

export function resolveLocale(p: Pick<Profile, 'timezone' | 'language'>, geo: Geo | null) {
  const lang = p.language !== 'auto' ? p.language : (geo && LANG[geo.country]) || 'en-US';
  const parts = [lang, lang.split('-')[0]!, ...(lang.startsWith('en') ? [] : ['en-US', 'en'])];
  return { lang, acceptLang: [...new Set(parts)].join(','), timezone: p.timezone !== 'auto' ? p.timezone : geo?.timezone ?? null };
}

/**
 * Kết quả đo ngày 23/12/2026 (docs/KIEM-TRA.md): phần giả canvas của lõi 150 làm sập trang và trả sai độ rộng chữ, nên luôn tắt.
 * Phần giả font cũng tắt: nó giấu ngẫu nhiên font có sẵn của Windows và làm một số hồ sơ bị Pixelscan báo 'Masking detected'.
 * Phần giả âm thanh cũng tắt: nó làm sampleRate thành 44099.99 thay vì 44100, trang web nhìn là biết.
 * Chế độ 'varied' đổi thông số WebGL theo seed. Lõi 159 tự build khai WebGPU cùng card với WebGL; lõi cũ không giả WebGPU nên phải chặn, nếu không sẽ lộ card thật.
 */
/** Số nhân phổ biến trên máy thật; lõi tự chọn cả những số hiếm như 26 hay 30. */
const CORES = [8, 8, 12, 12, 16, 16, 20, 24];
/**
 * Tương phản và gamma chữ (ClearType) vốn khác nhau giữa các máy Windows. Đổi theo seed thì ảnh Canvas có chữ khác nhau giữa các hồ sơ
 * mà không phải sửa điểm ảnh nào, nên phép thử vẽ rồi đọc lại vẫn đúng.
 */
export function textRendering(seed: number) {
  const n = Math.imul(seed ^ (seed >>> 15), 0x9e3779b1) >>> 0;
  return { contrast: (n % 21) / 20, gamma: 1.4 + (Math.floor(n / 21) % 17) / 20 };
}
/** Font lấy từ máy này, nên phiên bản Windows phải khai đúng loại. */
const isWindows10 = Number(release().split('.')[2]) < 22000;

/** Lõi tự build (từ 159) hiểu --fingerprint-webrtc và khai WebGPU khớp WebGL. */
const ownEngine = (v: string) => Number(v.split('.')[0]) >= 159;

/** Tính năng trong danh sách tắt mà giữ lại, vì tắt đi thì ô chọn ngày và danh sách thả xuống không dùng được trên máy tính. */
const KEEP_ON = ['PagePopup', 'InputMultipleFieldsUI'];
/** Viền cửa sổ và thanh tab, thanh địa chỉ của Chromium trên Windows; cửa sổ hẹp hơn 500 thì Chromium tự nới ra. */
const FRAME = { width: 16, height: 96, minWidth: 500 };

/** fontsDir: thư mục phông Android cho hồ sơ điện thoại; rỗng thì hồ sơ điện thoại lộ phông của Windows. */
export function engineArgs(p: Profile, geo: Geo | null, dir: string, relayPort: number | null, fontsDir = ''): string[] {
  const l = resolveLocale(p, geo), own = ownEngine(p.engine), phone = own ? parsePhone(p.phone ?? '') : null, varied = p.gpuMode === 'varied', card = varied && own && !phone ? parseGpu(p.gpu ?? '') : null;
  if (p.phone && !phone) throw new Error(own ? 'Thông tin điện thoại của hồ sơ không hợp lệ' : 'Hồ sơ điện thoại cần lõi 159 trở lên');
  const args = [
    `--user-data-dir=${dir}`, `--fingerprint=${p.seed}`, '--fingerprint-platform=windows', '--fingerprint-brand=Chrome',
    `--disable-spoofing=${varied ? 'canvas,font,audio' : 'canvas,font,audio,gpu'}`, `--fingerprint-hardware-concurrency=${phone?.cores ?? card?.cores ?? CORES[Math.floor(p.seed / 7) % CORES.length]}`, `--lang=${l.lang}`, `--accept-lang=${l.acceptLang}`,
    '--no-first-run', '--no-default-browser-check', '--restore-last-session', '--hide-crash-restore-bubble',
  ];
  if (card) args.push(`--fingerprint-gpu=${card.arg}`);
  // Điện thoại: lõi khai User-Agent, màn hình, cảm ứng của máy mẫu; app bật/tắt tính năng như Chrome trên Android và mở cửa sổ vừa vùng xem
  if (phone) args.push(`--fingerprint-phone=${phone.arg}`, `--enable-blink-features=${ANDROID_ON.join(',')}`, `--disable-blink-features=${ANDROID_OFF.filter((f) => !KEEP_ON.includes(f)).join(',')}`, /* FontDataServiceForCSSLocalFonts: phông gọi bằng local() của CSS cũng đi qua bộ lọc phông Android của lõi */ `--enable-features=OverlayScrollbar${fontsDir ? ',FontDataServiceForCSSLocalFonts' : ''}`,
    `--window-size=${Math.max(phone.width, FRAME.minWidth) + FRAME.width},${phone.viewHeight + FRAME.height}`, ...(fontsDir ? [`--fingerprint-fonts=${fontsDir}`] : []));
  // Không truyền --fingerprint-webgl-image nữa: ảnh WebGL bị lệch là thứ anti.bot bắt được. Mọi hồ sơ giữ ảnh của card thật.
  const text = textRendering(p.seed);
  args.push(`--text-contrast=${text.contrast.toFixed(2)}`, `--text-gamma=${text.gamma.toFixed(2)}`);
  if (isWindows10 && !phone) args.push('--fingerprint-platform-version=10.0.0');
  if (varied && !own) args.push('--disable-features=WebGPUService,WebGPU', '--disable-blink-features=WebGPU');
  if (l.timezone) args.push(`--timezone=${l.timezone}`);
  // Có proxy: lõi không cho gói UDP nào ra khỏi máy, chỉ khai IP của proxy. Lõi cũ không hiểu tham số này và mặc định không đưa ra ứng viên nào.
  if (own) args.push(`--fingerprint-webrtc=${relayPort === null ? 'direct' : geo && isIPv4(geo.ip) ? geo.ip : 'proxy'}`);
  if (relayPort !== null) args.push(`--proxy-server=http://127.0.0.1:${relayPort}`, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.local', '--disable-quic');
  const ext = p.extensions.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (ext.length) args.push(`--load-extension=${ext.join(',')}`);
  return args;
}
