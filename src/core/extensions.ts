// Tiện ích lấy từ cửa hàng Chrome: tải file CRX, kiểm tra chữ ký như Chromium làm, giải nén vào <dữ liệu>/extensions/<mã> rồi gắn cho hồ sơ.
import { execFile } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Service } from './service.ts';

export interface ExtInfo { id: string; dir: string; name: string; version: string; warnings: string[]; profiles: number }
const MAX = 200e6, ID = /^[a-p]{32}$/, HOSTS = /^(chrome\.google\.com|chromewebstore\.google\.com)$/;
/** Dấu SHA-256 của khóa mà cửa hàng Chrome ký vào mọi tiện ích (kPublisherKeyHash trong crx_verifier.cc của Chromium). */
const STORE_KEY = '61f7f2a6bfcf74cd0bc1fe2497cc9b04254c658f79f2145392867ea8366367cf';
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
/** Mã tiện ích: 16 byte đầu của SHA-256 khóa công khai, viết bằng chữ a đến p. */
const idOf = (hex: string) => hex.slice(0, 32).replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

export function parseStoreLink(text: string): string {
  const s = text.trim(); if (ID.test(s)) return s;
  let u: URL; try { u = new URL(s); } catch { throw new Error('Hãy dán link tiện ích trên cửa hàng Chrome, dạng https://chromewebstore.google.com/detail/...'); }
  const id = u.pathname.split('/').findLast((x) => ID.test(x)); if (u.protocol !== 'https:' || !HOSTS.test(u.hostname) || !id) throw new Error('Link này không phải trang của một tiện ích trên cửa hàng Chrome (chromewebstore.google.com)'); return id;
}

/** Đọc các trường của một gói protobuf; chỉ cần loại số nguyên và loại có độ dài. */
function fields(b: Buffer): [number, Buffer][] {
  const out: [number, Buffer][] = []; let i = 0; const int = () => { let v = 0, m = 1; for (;;) { const c = b[i++]; if (c === undefined || m > 2 ** 42) throw new Error('File CRX hỏng'); v += (c & 127) * m; if (c < 128) return v; m *= 128; } };
  while (i < b.length) { const t = int(), n = Math.floor(t / 8); if (t % 8 === 0) { int(); continue; } if (t % 8 !== 2) throw new Error('File CRX hỏng'); const l = int(); if (i + l > b.length) throw new Error('File CRX hỏng'); out.push([n, b.subarray(i, i + l)]); i += l; }
  return out;
}
/** Kiểm tra chữ ký CRX3: phải có chữ ký của tác giả (khóa ứng đúng mã tiện ích) và của cửa hàng, mọi chữ ký đều đúng. Trả về khóa tác giả và phần ZIP. */
export function verifyCrx(crx: Buffer, id: string, storeKey = STORE_KEY): { key: string; zip: Buffer } {
  if (crx.length < 12 || crx.toString('latin1', 0, 4) !== 'Cr24' || crx.readUInt32LE(4) !== 3) throw new Error('File tải về không phải tiện ích Chrome (CRX3)');
  const end = 12 + crx.readUInt32LE(8); if (end > crx.length) throw new Error('File CRX hỏng'); const head = fields(crx.subarray(12, end)), zip = crx.subarray(end), signed = head.find(([n]) => n === 10000)?.[1];
  if (!signed || idOf(fields(signed).find(([n]) => n === 1)?.[1].toString('hex') ?? '') !== id) throw new Error('File tải về không đúng mã tiện ích');
  const size = Buffer.alloc(4); size.writeUInt32LE(signed.length); const data = Buffer.concat([Buffer.from('CRX3 SignedData\0', 'latin1'), size, signed, zip]); let key = '', store = false;
  for (const [n, p] of head) {
    if (n !== 2 && n !== 3) continue; const f = fields(p), pub = f.find(([k]) => k === 1)?.[1], sig = f.find(([k]) => k === 2)?.[1]; if (!pub || !sig) throw new Error('File CRX hỏng');
    if (!verify('sha256', data, createPublicKey({ key: pub, format: 'der', type: 'spki' }), sig)) throw new Error('Chữ ký của tiện ích không đúng. File đã bị từ chối.');
    const h = sha(pub); if (idOf(h) === id) key = pub.toString('base64'); if (h === storeKey) store = true;
  }
  if (!key) throw new Error('Tiện ích thiếu chữ ký của tác giả. File đã bị từ chối.'); if (!store) throw new Error('Tiện ích thiếu chữ ký của cửa hàng Chrome. File đã bị từ chối.');
  return { key, zip };
}

const PERM: Record<string, string> = { debugger: 'Điều khiển toàn bộ trình duyệt (debugger)', tabs: 'Xem các tab và địa chỉ đang mở', history: 'Đọc và sửa lịch sử duyệt web', cookies: 'Đọc và sửa cookie', downloads: 'Quản lý file tải về', nativeMessaging: 'Nói chuyện với phần mềm khác trên máy', proxy: 'Đổi proxy của trình duyệt', management: 'Quản lý các tiện ích khác', bookmarks: 'Đọc và sửa dấu trang', clipboardRead: 'Đọc bộ nhớ tạm', geolocation: 'Xem vị trí', privacy: 'Đổi cài đặt riêng tư', webRequest: 'Theo dõi các yêu cầu mạng', desktopCapture: 'Chụp màn hình', tabCapture: 'Ghi hình tab', contentSettings: 'Đổi quyền của trang web', browsingData: 'Xóa dữ liệu duyệt web', declarativeNetRequest: 'Chặn yêu cầu mạng' };
export function warningsOf(m: any): string[] {
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []), perms = [...arr(m.permissions), ...arr(m.optional_permissions)], hosts = [...arr(m.host_permissions), ...arr(m.optional_host_permissions), ...perms.filter((p) => /:\/\/|<all_urls>/.test(p)), ...(Array.isArray(m.content_scripts) ? m.content_scripts : []).flatMap((c: any) => arr(c?.matches))];
  const all = hosts.some((h) => h === '<all_urls>' || /^(\*|https?):\/\/\*\/|^\*:\/\/\*$/.test(h)), names = [...new Set(hosts.map((h) => h.replace(/^[^/]*:\/\//, '').replace(/\/.*$/, '')))].filter(Boolean);
  return [...(all ? ['Đọc và sửa dữ liệu trên MỌI trang web, kể cả trang đang đăng nhập'] : names.length ? [`Đọc và sửa dữ liệu trên: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` và ${names.length - 5} trang khác` : ''}`] : []), ...new Set(perms.flatMap((p) => (Object.hasOwn(PERM, p) ? [PERM[p]!] : [])))];
}
const json = (f: string) => JSON.parse(readFileSync(f, 'utf8').replace(/^\ufeff/, ''));
function nameOf(dir: string, m: any): string {
  const k = /^__MSG_(.+)__$/.exec(String(m.name ?? ''))?.[1]?.toLowerCase(); if (!k) return String(m.name ?? '').slice(0, 100);
  for (const l of ['vi', m.default_locale, 'en']) try { const t = json(join(dir, '_locales', String(l).replace(/[^\w-]/g, ''), 'messages.json')), hit = Object.keys(t).find((x) => x.toLowerCase() === k); if (hit) return String(t[hit].message).slice(0, 100); } catch { /* không có ngôn ngữ này */ }
  return k;
}
const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
const lines = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), same = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

export class Extensions {
  svc: Service; root: string; #get: typeof fetch; #storeKey: string; #busy = new Set<string>(); #cache = new Map<string, { at: number; info: Omit<ExtInfo, 'profiles'> | null }>();
  constructor(svc: Service, dataDir: string, o: { fetch?: typeof fetch; storeKey?: string } = {}) { this.svc = svc; this.root = join(dataDir, 'extensions'); this.#get = o.fetch ?? fetch; this.#storeKey = o.storeKey ?? STORE_KEY; }
  #read(dir: string): Omit<ExtInfo, 'profiles'> | null {
    const f = join(dir, 'manifest.json'); try { const at = lstatSync(f).mtimeMs, c = this.#cache.get(dir); if (c?.at === at) return c.info; const m = json(f), info = typeof m.key === 'string' ? { id: idOf(sha(Buffer.from(m.key, 'base64'))), dir, name: nameOf(dir, m), version: String(m.version), warnings: warningsOf(m) } : null; this.#cache.set(dir, { at, info }); return info; } catch { return null; }
  }
  #uses(dir: string) { return [...this.svc.store.profiles(), ...this.svc.store.profiles(true)].filter((p) => p.extensions && lines(p.extensions).some((x) => same(x, dir))); }
  list(): ExtInfo[] { if (!existsSync(this.root)) return []; return readdirSync(this.root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).flatMap((e) => { const i = this.#read(join(this.root, e.name)); return i ? [{ ...i, profiles: this.#uses(i.dir).filter((p) => !p.deletedAt).length }] : []; }).sort((a, b) => a.name.localeCompare(b.name, 'vi')); }
  one(id: string): ExtInfo { const x = this.list().find((e) => e.id === id); if (!x) throw new Error('Không tìm thấy tiện ích'); return x; }
  async #ask(kind: 'redirect' | 'updatecheck', id: string) {
    const v = this.svc.defaultEngine() || '159.0.0.0', url = `https://clients2.google.com/service/update2/crx?response=${kind}&os=win&arch=x64&os_arch=x86_64&prod=chromiumcrx&prodchannel=&prodversion=${v}&lang=en-US&acceptformat=crx3&x=${encodeURIComponent(`id=${id}&uc`)}`;
    const r = await this.#get(url, { signal: AbortSignal.timeout(kind === 'redirect' ? 180_000 : 20_000) }).catch((e) => { throw new Error('Không kết nối được cửa hàng Chrome: ' + (e as Error).message); });
    if (r.status === 204 || r.status === 404) throw new Error('Cửa hàng Chrome không có tiện ích này, hoặc nó không hỗ trợ bản Chromium đang dùng'); if (!r.ok) throw new Error('Cửa hàng Chrome trả lỗi: mã ' + r.status); return r;
  }
  /** Tải và giải nén vào thư mục tạm rồi trả về đường dẫn. Chưa có gì được gắn vào hồ sơ. */
  async #stage(id: string): Promise<string> {
    const r = await this.#ask('redirect', id); if (Number(r.headers.get('content-length')) > MAX) throw new Error('Tiện ích lớn hơn 200 MB'); const crx = Buffer.from(await r.arrayBuffer()); if (crx.length > MAX) throw new Error('Tiện ích lớn hơn 200 MB');
    const { key, zip } = verifyCrx(crx, id, this.#storeKey), tmp = `.${id}.tmp`, file = `.${id}.zip`, dir = join(this.root, tmp); mkdirSync(this.root, { recursive: true }); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
    try {
      writeFileSync(join(this.root, file), zip);
      await promisify(execFile)(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', file, '-C', tmp], { windowsHide: true, cwd: this.root }).catch(() => { throw new Error('Không giải nén được tiện ích'); });
      const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.isSymbolicLink()) throw new Error('Tiện ích có đường dẫn không an toàn'); if (e.isDirectory()) walk(join(d, e.name)); } }; walk(dir);
      const m = json(join(dir, 'manifest.json')); if (m.manifest_version !== 3) throw new Error('Tiện ích này viết theo chuẩn cũ (Manifest V2), Chromium mới không chạy được nữa');
      // Giữ khóa để mã tiện ích không đổi; bỏ _metadata vì Chromium không nhận thư mục này ở tiện ích giải nén.
      writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...m, key }, null, 2)); rmSync(join(dir, '_metadata'), { recursive: true, force: true }); return dir;
    } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; } finally { rmSync(join(this.root, file), { force: true }); }
  }
  async #lock<T>(id: string, fn: () => Promise<T>): Promise<T> { if (this.#busy.has(id)) throw new Error('Đang tải tiện ích này'); this.#busy.add(id); try { return await fn(); } finally { this.#busy.delete(id); this.svc.onChange(); } }
  async add(link: string): Promise<ExtInfo> {
    const id = parseStoreLink(link); if (this.list().some((x) => x.id === id)) throw new Error('Tiện ích này đã có trong danh sách. Bấm Gắn vào hồ sơ để dùng.');
    return this.#lock(id, async () => { const tmp = await this.#stage(id), dir = join(this.root, id); if (existsSync(dir)) { rmSync(tmp, { recursive: true, force: true }); throw new Error('Thư mục tiện ích đã tồn tại: ' + dir); } renameSync(tmp, dir); return this.one(id); });
  }
  /** Bản mới nhất trên cửa hàng, rỗng nếu đang dùng bản mới nhất. */
  async check(id: string): Promise<string> { const cur = this.one(id), v = /<updatecheck[^>]*\sversion="([\d.]+)"/.exec(await (await this.#ask('updatecheck', id)).text())?.[1]; if (!v) throw new Error('Cửa hàng Chrome không còn tiện ích này'); return newer(v, cur.version) ? v : ''; }
  #free(dir: string) { const open = this.svc.states(), busy = this.#uses(dir).filter((p) => open[p.id]); if (busy.length) throw new Error(`Hãy đóng hồ sơ đang dùng tiện ích này trước: ${busy.slice(0, 3).map((p) => p.name).join(', ')}`); }
  /** Cập nhật. Bản mới đòi thêm quyền thì chưa cập nhật mà trả về các quyền đó để hỏi người dùng. */
  async update(id: string, accept = false): Promise<{ version: string; added: string[] }> {
    const cur = this.one(id); this.#free(cur.dir);
    return this.#lock(id, async () => {
      const tmp = await this.#stage(id), old = join(this.root, `.${id}.cu`); try {
        const m = json(join(tmp, 'manifest.json')), added = warningsOf(m).filter((w) => !cur.warnings.includes(w)); if (added.length && !accept) return { version: String(m.version), added };
        this.#free(cur.dir); rmSync(old, { recursive: true, force: true }); renameSync(cur.dir, old); try { renameSync(tmp, cur.dir); } catch (e) { renameSync(old, cur.dir); throw e; } rmSync(old, { recursive: true, force: true }); return { version: String(m.version), added: [] };
      } finally { rmSync(tmp, { recursive: true, force: true }); }
    });
  }
  /** Đặt đúng danh sách hồ sơ dùng tiện ích này. Hồ sơ đang mở thì có tác dụng từ lần mở sau. */
  assign(id: string, ids: string[]): { added: number; removed: number } {
    const { dir } = this.one(id), want = new Set(ids); let added = 0, removed = 0;
    for (const i of want) if (this.svc.store.profile(i).phone) throw new Error('Chrome trên điện thoại không có tiện ích, nên không gắn vào hồ sơ điện thoại');
    this.svc.store.tx(() => { for (const p of this.svc.store.profiles()) { const l = lines(p.extensions), has = l.some((x) => same(x, dir)); if (has === want.has(p.id)) continue; if (has) removed++; else added++; this.svc.store.updateProfile(p.id, { extensions: (has ? l.filter((x) => !same(x, dir)) : [...l, dir]).join('\n') }); } });
    this.svc.onChange(); return { added, removed };
  }
  /** Gỡ khỏi mọi hồ sơ rồi giao thư mục cho nơi gọi để bỏ vào Thùng rác. */
  detach(id: string): string { const { dir } = this.one(id); this.#free(dir); this.svc.store.tx(() => { for (const p of this.#uses(dir)) this.svc.store.updateProfile(p.id, { extensions: lines(p.extensions).filter((x) => !same(x, dir)).join('\n') }); }); this.#cache.delete(dir); return dir; }
}
