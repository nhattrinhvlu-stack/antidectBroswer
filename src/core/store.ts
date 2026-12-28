import { DatabaseSync } from 'node:sqlite';
import { IMAGE_FORMAT, parseGpu, pickGpu, type Vendor } from './gpus.ts';
import { parsePhone, pickPhone } from './phones.ts';
import { randomInt, randomUUID } from 'node:crypto';
import type { Geo, Profile, ProfileEdit, Proxy, ProxyInput, Secrets } from './types.ts';

type Row = Record<string, any>;
const EDITABLE = ['name', 'folder', 'tags', 'notes', 'gpuMode', 'timezone', 'language', 'proxyId', 'extensions', 'startUrl', 'engine'] as const;

export class Store {
  db: DatabaseSync;
  secrets: Secrets;
  constructor(file: string, secrets: Secrets) {
    this.secrets = secrets;
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS proxies(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL, username TEXT NOT NULL, secret TEXT NOT NULL,
        lastIp TEXT NOT NULL DEFAULT '', lastCountry TEXT NOT NULL DEFAULT '', lastTimezone TEXT NOT NULL DEFAULT '', lastMs INTEGER, lastError TEXT NOT NULL DEFAULT '', checkedAt INTEGER);
      CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
        seed INTEGER NOT NULL UNIQUE, gpuMode TEXT NOT NULL DEFAULT 'varied', timezone TEXT NOT NULL DEFAULT 'auto', language TEXT NOT NULL DEFAULT 'auto',
        proxyId TEXT REFERENCES proxies(id) ON DELETE RESTRICT, engine TEXT NOT NULL DEFAULT '', extensions TEXT NOT NULL DEFAULT '', startUrl TEXT NOT NULL DEFAULT '',
        lastIp TEXT NOT NULL DEFAULT '', lastCountry TEXT NOT NULL DEFAULT '', lastTimezone TEXT NOT NULL DEFAULT '', lastOpened INTEGER, createdAt INTEGER NOT NULL, deletedAt INTEGER);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    for (const c of ['gpu', 'webglImage', 'phone', 'screen']) if (!this.db.prepare("SELECT 1 FROM pragma_table_info('profiles') WHERE name=?").get(c)) this.db.exec(`ALTER TABLE profiles ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`);
  }
  close() { this.db.close(); }

  setting(key: string, fallback = ''): string { return (this.db.prepare('SELECT value FROM settings WHERE key=?').get(key) as Row | undefined)?.value ?? fallback; }
  setSetting(key: string, value: string) { this.db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value); }

  profiles(trash = false): Profile[] { return this.db.prepare(`SELECT * FROM profiles WHERE deletedAt IS ${trash ? 'NOT ' : ''}NULL ORDER BY createdAt DESC, rowid DESC`).all() as unknown as Profile[]; }
  profile(id: string): Profile {
    const p = this.db.prepare('SELECT * FROM profiles WHERE id=?').get(id) as unknown as Profile | undefined;
    if (!p) throw new Error('Không tìm thấy hồ sơ');
    return p;
  }
  /** Hãng card thật của máy, app đặt lúc khởi động. Rỗng: chưa biết. */
  gpuVendor: Vendor | '' = '';
  /** Màn hình thật của máy (điểm CSS) và tỉ lệ phóng, app đặt lúc khởi động. null: chưa biết, hồ sơ giữ màn hình thật. */
  display: { width: number; height: number; scale: number } | null = null;
  setScreen(id: string, screen: string) { this.db.prepare('UPDATE profiles SET screen=? WHERE id=?').run(screen, id); }
  createProfile(edit: ProfileEdit & { seed?: number; gpu?: string; webglImage?: string; phone?: string; device?: string; screen?: string }): Profile {
    const id = randomUUID();
    let seed = edit.seed ?? 0;
    const used = this.db.prepare('SELECT 1 FROM profiles WHERE seed=?');
    while (!seed || used.get(seed)) seed = randomInt(1, 2 ** 31 - 1);
    // gpu, webglImage truyền vào chỉ có khi khôi phục sao lưu; chuỗi rỗng nghĩa là hồ sơ cũ, giữ cách chọn theo seed
    if (edit.gpu && !parseGpu(edit.gpu)) throw new Error('Thông tin card trong hồ sơ không hợp lệ');
    if (edit.webglImage && !IMAGE_FORMAT.test(edit.webglImage)) throw new Error('Thông tin ảnh WebGL trong hồ sơ không hợp lệ');
    if (edit.device !== undefined && edit.device !== 'desktop' && edit.device !== 'android') throw new Error('Loại hồ sơ phải là desktop hoặc android');
    if (edit.screen && !/^(auto|\d{3,4},\d{3,4})$/.test(edit.screen)) throw new Error('Thông tin màn hình trong hồ sơ không hợp lệ');
    if (edit.phone && !parsePhone(edit.phone)) throw new Error('Thông tin điện thoại trong hồ sơ không hợp lệ');
    // phone truyền vào chỉ có khi khôi phục sao lưu; tạo mới thì chọn máy mà ít hồ sơ dùng nhất
    const phone = edit.phone ?? (edit.device === 'android' ? pickPhone((this.db.prepare('SELECT phone FROM profiles').all() as Row[]).map((r) => r.phone)) : '');
    const image = edit.webglImage ?? ''; // không còn lệch ảnh WebGL, xem gpus.ts
    const gpu = edit.gpu ?? pickGpu(seed, (this.db.prepare('SELECT gpu FROM profiles').all() as Row[]).map((r) => r.gpu), this.gpuVendor);
    this.tx(() => {
      this.db.prepare('INSERT INTO profiles(id,name,seed,gpu,webglImage,phone,screen,createdAt) VALUES(?,?,?,?,?,?,?,?)').run(id, edit.name?.trim() || 'Hồ sơ mới', seed, gpu, image, phone, edit.screen ?? 'auto' /* chỉ khôi phục sao lưu mới truyền vào; rỗng là hồ sơ cũ */, Date.now());
      this.updateProfile(id, edit);
    });
    return this.profile(id);
  }
  updateProfile(id: string, edit: ProfileEdit): Profile {
    this.profile(id);
    if (edit.name !== undefined && !edit.name.trim()) throw new Error('Tên hồ sơ không được để trống');
    if (edit.gpuMode && !['varied', 'real'].includes(edit.gpuMode)) throw new Error('Chế độ GPU không hợp lệ');
    if (edit.timezone && edit.timezone !== 'auto') try { new Intl.DateTimeFormat('en', { timeZone: edit.timezone }); } catch { throw new Error('Múi giờ không hợp lệ: ' + edit.timezone); }
    if (edit.language && edit.language !== 'auto' && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(edit.language)) throw new Error('Ngôn ngữ không hợp lệ: ' + edit.language);
    if (edit.startUrl && !/^https?:\/\//i.test(edit.startUrl)) throw new Error('Trang mở đầu phải bắt đầu bằng http:// hoặc https://');
    for (const k of EDITABLE) if (edit[k] !== undefined) this.db.prepare(`UPDATE profiles SET ${k}=? WHERE id=?`).run(typeof edit[k] === 'string' ? (edit[k] as string).trim() || (k === 'timezone' || k === 'language' ? 'auto' : k === 'proxyId' ? null : '') : null, id);
    return this.profile(id);
  }
  markOpened(id: string, geo: Geo | null) {
    this.db.prepare('UPDATE profiles SET lastOpened=? WHERE id=?').run(Date.now(), id);
    if (geo) this.db.prepare('UPDATE profiles SET lastIp=?, lastCountry=?, lastTimezone=? WHERE id=?').run(geo.ip, geo.country, geo.timezone, id);
  }
  trash(id: string) { this.db.prepare('UPDATE profiles SET deletedAt=? WHERE id=?').run(Date.now(), id); }
  restore(id: string) { this.db.prepare('UPDATE profiles SET deletedAt=NULL WHERE id=?').run(id); }
  purge(id: string) { this.db.prepare('DELETE FROM profiles WHERE id=? AND deletedAt IS NOT NULL').run(id); }

  proxies(): Proxy[] { return (this.db.prepare('SELECT * FROM proxies ORDER BY rowid DESC').all() as Row[]).map(({ secret, ...r }) => ({ ...r, hasPassword: !!secret }) as Proxy); }
  proxyWithSecret(id: string): Proxy & { password: string } {
    const r = this.db.prepare('SELECT * FROM proxies WHERE id=?').get(id) as Row | undefined;
    if (!r) throw new Error('Không tìm thấy proxy');
    const { secret, ...rest } = r;
    return { ...rest, hasPassword: !!secret, password: secret ? this.secrets.open(secret) : '' } as Proxy & { password: string };
  }
  /** Trả về proxy đã có nếu trùng máy chủ, cổng và tên đăng nhập; mật khẩu mới sẽ thay mật khẩu cũ. */
  addProxy(p: ProxyInput): string {
    const secret = p.password ? this.secrets.seal(p.password) : '';
    const old = this.db.prepare('SELECT id FROM proxies WHERE kind=? AND host=? AND port=? AND username=?').get(p.kind, p.host, p.port, p.username) as Row | undefined;
    if (old) { this.db.prepare('UPDATE proxies SET secret=? WHERE id=?').run(secret, old.id); return old.id; }
    const id = randomUUID();
    this.db.prepare('INSERT INTO proxies(id,name,kind,host,port,username,secret) VALUES(?,?,?,?,?,?,?)').run(id, p.name || `${p.host}:${p.port}`, p.kind, p.host, p.port, p.username, secret);
    return id;
  }
  /** Thay địa chỉ và đăng nhập của một proxy đã có (proxy xoay: mỗi lần lấy IP mới là một địa chỉ mới). */
  setProxy(id: string, p: ProxyInput) { this.db.prepare('UPDATE proxies SET kind=?,host=?,port=?,username=?,secret=? WHERE id=?').run(p.kind, p.host, p.port, p.username, p.password ? this.secrets.seal(p.password) : '', id); }
  delSetting(key: string) { this.db.prepare('DELETE FROM settings WHERE key=?').run(key); }
  proxyChecked(id: string, geo: Geo | null, error = '') {
    if (geo) this.db.prepare("UPDATE proxies SET lastIp=?,lastCountry=?,lastTimezone=?,lastMs=?,lastError='',checkedAt=? WHERE id=?").run(geo.ip, geo.country, geo.timezone, geo.ms, Date.now(), id);
    else this.db.prepare('UPDATE proxies SET lastError=?,checkedAt=? WHERE id=?').run(error, Date.now(), id);
  }
  deleteProxy(id: string) {
    const n = (this.db.prepare('SELECT count(*) n FROM profiles WHERE proxyId=?').get(id) as Row).n;
    if (n) throw new Error(`Proxy đang được ${n} hồ sơ dùng (kể cả trong thùng rác)`);
    this.db.prepare('DELETE FROM proxies WHERE id=?').run(id); this.delSetting('kiot:' + id);
  }
  tx(fn: () => void) { this.db.exec('BEGIN'); try { fn(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
}
