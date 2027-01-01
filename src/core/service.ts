import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { compareVersions, Engines } from './engine.ts';
import { pickScreen } from './identity.ts';
import { launch, dirInUse, dropTabs, stop, type Session } from './launcher.ts';
import { GEO_URLS, isNord, lookupGeo, parseProxy, startRelay, type Relay } from './proxy.ts';
import { Store } from './store.ts';
import { startUdpRelay } from './udp-relay.ts';
import type { Cookie, Geo, Profile, ProfileCreate, ProfileEdit, ProxyInput, ProxyKind, Secrets } from './types.ts';
import { decryptBackup, encryptBackup } from './backup.ts';

export interface NordCountry { id: number; code: string; name: string }
export const KIOT_REGIONS = ['', 'bac', 'trung', 'nam'];
export interface KiotInfo { ip: string; place: string; expiresAt: number; nextChangeAt: number; /** Proxy này có UDP (SOCKS5 UDP ASSOCIATE): WebRTC đi UDP thật qua proxy. */ udp: boolean }
export type RunState = 'starting' | 'running' | 'stopping';
export const TRASH_DAYS = 7;

export class Service {
  store: Store; engines: Engines; dataDir: string; geoUrls: string[]; onChange: () => void;
  #sessions = new Map<string, Session>(); #state = new Map<string, RunState>(); #direct: { geo: Geo; at: number } | null = null;
  /** Thư mục phông Android cho hồ sơ điện thoại; rỗng nếu không có. */ readonly phoneFonts: string;
  constructor(dataDir: string, secrets: Secrets, o: { geoUrls?: string[]; onChange?: () => void; phoneFonts?: string } = {}) {
    const fonts = resolve(o.phoneFonts ?? 'assets/android-fonts'); this.phoneFonts = existsSync(join(fonts, 'Roboto-Regular.ttf')) ? fonts : '';
    this.dataDir = dataDir; mkdirSync(join(dataDir, 'profiles'), { recursive: true });
    this.store = new Store(join(dataDir, 'app.db'), secrets); this.engines = new Engines(join(dataDir, 'engines'));
    this.geoUrls = o.geoUrls ?? GEO_URLS; this.onChange = o.onChange ?? (() => {});
    for (const p of this.store.profiles(true)) if (p.deletedAt! < Date.now() - TRASH_DAYS * 864e5) try { this.purge(p.id); } catch { /* thử lại lần sau */ }
  }
  dir(id: string) { return join(this.dataDir, 'profiles', id); }
  states(): Record<string, RunState> { return Object.fromEntries(this.#state); }
  session(id: string) { return this.#sessions.get(id); }
  /** Hồ sơ có proxy khai IP của proxy qua WebRTC (kiểu cũ) thay vì không khai IP công khai nào. */
  rtcIp() { return this.store.setting('rtcMode') === 'ip'; }
  setRtcIp(on: boolean) { this.store.setSetting('rtcMode', on ? 'ip' : ''); this.onChange(); }
  defaultEngine() { return this.engines.installed()[0] ?? ''; }

  create(edit: ProfileCreate, count = 1): Profile[] {
    if (!Number.isInteger(count) || count < 1 || count > 500) throw new Error('Số lượng phải từ 1 đến 500');
    const base = edit.name?.trim() || 'Hồ sơ', w = String(count).length;
    const out = Array.from({ length: count }, (_, i) => this.store.createProfile({ engine: this.defaultEngine(), ...edit, name: count === 1 ? base : `${base} ${String(i + 1).padStart(w, '0')}` }));
    this.onChange(); return out;
  }
  /** Chia proxy cho các hồ sơ chưa có proxy, ưu tiên proxy đang ít hồ sơ dùng nhất. Hồ sơ đã có proxy thì giữ nguyên, vì đổi proxy là đổi IP của tài khoản đang đăng nhập. */
  spreadProxies(ids: string[]): { assigned: number; kept: number; maxShare: number } {
    const proxies = this.store.proxies(); if (!proxies.length) throw new Error('Chưa có proxy nào. Vào mục Proxy để thêm trước.');
    const use = new Map(proxies.map((x) => [x.id, 0])); for (const p of this.store.profiles()) if (p.proxyId && use.has(p.proxyId)) use.set(p.proxyId, use.get(p.proxyId)! + 1);
    let assigned = 0, kept = 0;
    for (const id of ids) { const p = this.store.profile(id); if (p.proxyId) { kept++; continue; } const [best] = [...use.entries()].sort((a, b) => a[1] - b[1])[0]!; this.store.updateProfile(id, { proxyId: best }); use.set(best, use.get(best)! + 1); assigned++; }
    this.onChange(); return { assigned, kept, maxShare: Math.max(...use.values()) };
  }
  clone(id: string) { const { seed: _s, gpu: _g, webglImage: _w, screen: _sc, phone, id: _i, createdAt: _c, name, ...rest } = this.store.profile(id); return this.create({ ...rest, device: phone ? 'android' : 'desktop', name: name + ' (bản sao)' })[0]!; }
  update(id: string, edit: ProfileEdit) {
    if (edit.engine) { const cur = this.store.profile(id).engine; if (!this.engines.exe(edit.engine)) throw new Error('Lõi này chưa được cài'); if (cur && compareVersions(edit.engine, cur) < 0 && existsSync(this.dir(id))) throw new Error('Không thể hạ lõi: dữ liệu hồ sơ có thể hỏng'); }
    const p = this.store.updateProfile(id, edit); this.onChange(); return p;
  }
  trash(id: string) { if (this.#state.has(id)) throw new Error('Hãy đóng hồ sơ trước khi xóa'); this.store.trash(id); this.onChange(); }
  restore(id: string) { this.store.restore(id); this.onChange(); }
  purge(id: string) {
    const p = this.store.profile(id); if (!p.deletedAt) throw new Error('Chỉ xóa hẳn được hồ sơ trong thùng rác');
    const root = resolve(this.dataDir, 'profiles') + sep, dir = resolve(this.dir(id));
    if (!dir.startsWith(root) || dir === root) throw new Error('Đường dẫn hồ sơ không hợp lệ');
    if (dirInUse(dir)) throw new Error('Hồ sơ đang mở');
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); this.store.purge(id); this.onChange();
  }

  importProxies(text: string, kind: ProxyKind = 'http') {
    const ids: string[] = [], errors: string[] = [];
    text.split(/\r?\n/).forEach((l, i) => { if (l.trim()) try { ids.push(this.store.addProxy(parseProxy(l, kind))); } catch (e) { errors.push(`Dòng ${i + 1}: ${(e as Error).message}`); } });
    this.onChange(); return { ids, errors };
  }
  /** Lưu đăng nhập NordVPN (service credentials). Máy chủ được lấy riêng cho từng hồ sơ lúc tạo hoặc sửa hồ sơ. */
  addNord(username: string, password: string) {
    username = username.trim(); password = password.trim();
    if (!username || !password) throw new Error('Hãy nhập cả username và password của service credentials');
    if (username.includes('@')) throw new Error('Đây là email đăng nhập Nord. Hãy dùng username trong mục service credentials (thiết lập thủ công) của tài khoản Nord');
    this.store.setSetting('nordUser', this.store.secrets.seal(username)); this.store.setSetting('nordPass', this.store.secrets.seal(password));
    this.onChange(); return { saved: true };
  }
  /** Nước của máy chủ Nord riêng mà hồ sơ đang dùng, '' nếu không có. Nord đặt tên máy chủ ở Anh là uk. */
  nordCountry(id: string): string { if (!this.nordOwn(id)) return ''; const x = this.store.proxies().find((q) => q.id === this.store.profile(id).proxyId)!, c = x.host.slice(0, 2).toUpperCase(); return c === 'UK' ? 'GB' : c; }
  /** Tạo hồ sơ, mỗi cái một máy chủ Nord riêng ở nước đã chọn. Hồ sơ nào không nhận được máy chủ thì bỏ, để không hồ sơ nào lỡ mở bằng IP thật. */
  async createNord(edit: ProfileCreate, count: number, code: string): Promise<{ created: number }> {
    if (!this.nordSaved()) throw new Error('Chưa lưu đăng nhập NordVPN. Vào mục Proxy và nhập vào khung NordVPN trước');
    if (!(await this.nordCountries()).some((x) => x.code === String(code).toUpperCase())) throw new Error(`NordVPN không có nước ${code}`);
    const ids = this.create({ ...edit, proxyId: null }, count).map((p) => p.id), drop = (id: string) => { try { this.trash(id); this.purge(id); } catch { /* còn trong thùng rác */ } };
    try { await this.nordAssign(ids, code); } catch (e) { ids.forEach(drop); throw e; }
    const lost = ids.filter((id) => !this.nordOwn(id)); lost.forEach(drop); return { created: ids.length - lost.length };
  }
  /** Lưu hồ sơ dùng NordVPN: giữ máy chủ đang có nếu cùng nước, khác nước (hoặc chưa có) thì lấy máy chủ riêng mới. */
  async updateNord(id: string, edit: ProfileEdit, code: string): Promise<{ ip: string }> {
    const { proxyId: _, ...rest } = edit; this.update(id, rest);
    if (this.nordCountry(id) === String(code).toUpperCase()) return { ip: '' };
    return { ip: (await this.nordSwitch(id, code)).geo.ip };
  }
  // KiotProxy: proxy xoay dân cư Việt Nam. Mỗi hồ sơ giữ một key riêng; địa chỉ proxy đổi theo từng IP nên app hỏi lại API mỗi lần mở.
  kiotApi = 'https://api.kiotproxy.com/api/v1/proxies';
  #kiot(proxyId: string | null): { key: string; region: string; expiresAt?: number; udp?: boolean } | null { const v = proxyId ? this.store.setting('kiot:' + proxyId) : ''; if (!v) return null; try { return JSON.parse(this.store.secrets.open(v)); } catch { return null; } }
  #kiotSave(proxyId: string, k: { key: string; region: string; expiresAt?: number; udp?: boolean }) { this.store.setSetting('kiot:' + proxyId, this.store.secrets.seal(JSON.stringify(k))); }
  /** Miền của từng proxy KiotProxy ('' là để KiotProxy tự chọn), theo id proxy. */
  kiotMap(): Record<string, string> { return Object.fromEntries(this.store.proxies().flatMap((x) => { const k = this.#kiot(x.id); return k ? [[x.id, k.region]] : []; })); }
  kiotOwn(id: string): boolean { return !!this.#kiot(this.store.profile(id).proxyId); }
  async #kiotCall(which: 'current' | 'new', key: string, region: string, udp = true): Promise<any | null> {
    let j: any; try { j = await (await fetch(`${this.kiotApi}/${which}?key=${encodeURIComponent(key)}&authMode=password${udp ? '&udp=true' : ''}${which === 'new' && region ? '&region=' + region : ''}`, { signal: AbortSignal.timeout(20_000) })).json(); } catch { throw new Error('Không gọi được KiotProxy. Hãy kiểm tra mạng'); }
    if (j?.success && j.data?.host && j.data.socks5Port) return j.data;
    if (j?.error === 'PROXY_NOT_FOUND_BY_KEY') return null;
    // Xin kèm UDP (đo 28/12/2026: chỉ udp=true mới bật UDP, udpIfAllowed một mình thì không). Gói không cho UDP, hết chỗ UDP hoặc proxy đang giữ không bật được: lấy proxy chỉ TCP.
    if (udp && [40001193, 40001194, 40001195].includes(j?.code)) return this.#kiotCall(which, key, region, false);
    throw new Error('KiotProxy báo: ' + String(j?.message || j?.error || 'trả lời lạ').replaceAll(key, 'key này'));
  }
  /** Lấy proxy của key: giữ IP đang có nếu còn sống trên một phút, không thì (hoặc khi fresh) xin IP mới. */
  async #kiotGet(key: string, region: string, fresh: boolean): Promise<{ px: ProxyInput; info: KiotInfo }> {
    let d = fresh ? null : await this.#kiotCall('current', key, region);
    if (!d || new Date(d.expirationAt).getTime() - Date.now() < 60_000) d = await this.#kiotCall('new', key, region);
    if (!d) throw new Error('KiotProxy không cấp được proxy cho key này');
    return { px: { kind: 'socks5', host: String(d.host), port: Number(d.socks5Port), username: String(d.proxyUser ?? ''), password: String(d.proxyPass ?? ''), name: 'KiotProxy' },
      info: { ip: String(d.realIpAddress ?? d.host), place: [d.ispName, d.locationName].filter(Boolean).join(' · '), expiresAt: new Date(d.expirationAt).getTime() || 0, nextChangeAt: new Date(d.nextRequestAt).getTime() || 0, udp: d.udp === true } };
  }
  #kiotTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Proxy KiotProxy chết hẳn khi IP hết hạn (đo 28/12/2026: sau 30 phút, API báo không còn proxy và cổng cũ từ chối). Nên khi hồ sơ đang mở, app xin IP mới trước lúc hết hạn 20 giây và chuyển relay sang nó. */
  #kiotWatch(id: string, pid: string, relay: Relay, end: number) {
    clearTimeout(this.#kiotTimers.get(id));
    const arm = (ms: number) => { const t = setTimeout(run, Math.max(5_000, ms)); t.unref?.(); this.#kiotTimers.set(id, t); };
    const run = async () => { if (this.#sessions.get(id)?.relay !== relay) return; const k = this.#kiot(pid); if (!k) return;
      try { const r = await this.#kiotGet(k.key, k.region, true); if (this.#sessions.get(id)?.relay !== relay) return; this.store.setProxy(pid, r.px); this.#kiotSave(pid, { ...k, expiresAt: r.info.expiresAt, udp: r.info.udp }); relay.swap!(r.px); this.onChange(); arm(r.info.expiresAt - Date.now() - 20_000); }
      catch { arm(30_000); } };
    arm(end - Date.now() - 20_000);
  }
  /** Gắn một key KiotProxy cho hồ sơ. Mỗi key chỉ gắn cho một hồ sơ, vì một key chỉ có một IP tại một thời điểm. */
  async kiotSet(id: string, key: string, region = ''): Promise<{ geo: Geo; info: KiotInfo }> {
    if (this.#state.has(id)) throw new Error('Hãy đóng hồ sơ trước khi đổi proxy');
    key = String(key).trim(); if (!/^[A-Za-z0-9]{16,80}$/.test(key)) throw new Error('Key KiotProxy không đúng dạng. Hãy dán nguyên key lấy ở trang KiotProxy');
    if (!KIOT_REGIONS.includes(region)) throw new Error('Miền phải là bac, trung, nam hoặc để trống');
    const p = this.store.profile(id), mine = this.#kiot(p.proxyId);
    for (const x of this.store.proxies()) if (x.id !== p.proxyId && this.#kiot(x.id)?.key === key) { const who = [...this.store.profiles(), ...this.store.profiles(true)].find((q) => q.proxyId === x.id); if (who) throw new Error(`Key này đang gắn với hồ sơ "${who.name}". Mỗi key chỉ dùng cho một hồ sơ, nếu không hai hồ sơ sẽ chung một IP`); this.store.deleteProxy(x.id); }
    const r = await this.#kiotGet(key, region, false), geo = await this.nordProbe(r.px);
    const pid = mine ? p.proxyId! : this.store.addProxy(r.px); if (mine) this.store.setProxy(pid, r.px);
    this.#kiotSave(pid, { key, region, expiresAt: r.info.expiresAt, udp: r.info.udp }); this.store.proxyChecked(pid, geo);
    if (!mine) { this.update(id, { proxyId: pid }); if (p.proxyId && this.store.proxies().find((x) => x.id === p.proxyId)?.host.endsWith('.proxy.nordvpn.com')) try { this.store.deleteProxy(p.proxyId); } catch { /* hồ sơ khác còn dùng */ } }
    this.onChange(); return { geo, info: r.info };
  }
  /** Đổi IP cho hồ sơ dùng KiotProxy, kể cả khi hồ sơ đang mở. KiotProxy chỉ cho đổi sau một khoảng chờ tùy gói; chưa tới giờ thì họ báo lỗi và IP giữ nguyên. */
  async kiotSwitch(id: string, region?: string): Promise<{ geo: Geo; info: KiotInfo }> {
    if (this.#state.has(id) && this.#state.get(id) !== 'running') throw new Error('Hồ sơ đang bận, hãy thử lại sau giây lát');
    const pid = this.store.profile(id).proxyId, k = this.#kiot(pid); if (!k) throw new Error('Hồ sơ này không dùng KiotProxy');
    if (region !== undefined) { if (!KIOT_REGIONS.includes(region)) throw new Error('Miền phải là bac, trung, nam hoặc để trống'); k.region = region; this.#kiotSave(pid!, k); }
    const r = await this.#kiotGet(k.key, k.region, true); this.store.setProxy(pid!, r.px); this.#kiotSave(pid!, { ...k, expiresAt: r.info.expiresAt, udp: r.info.udp });
    const live = this.#sessions.get(id)?.relay; if (live?.swap) { live.swap(r.px); this.#kiotWatch(id, pid!, live, r.info.expiresAt); }
    const geo = await this.nordProbe(r.px); this.store.proxyChecked(pid!, geo); this.onChange(); return { geo, info: r.info };
  }
  /** Tạo một hồ sơ dùng key KiotProxy. Key không dùng được thì bỏ hồ sơ, để nó không lỡ mở bằng IP thật. */
  async createKiot(edit: ProfileCreate, key: string, region = ''): Promise<{ ip: string }> {
    const id = this.create({ ...edit, proxyId: null }, 1)[0]!.id;
    try { return { ip: (await this.kiotSet(id, key, region)).geo.ip }; } catch (e) { try { this.trash(id); this.purge(id); } catch { /* còn trong thùng rác */ } throw e; }
  }
  /** Lưu hồ sơ dùng KiotProxy: không dán key mới thì giữ key và IP đang có, chỉ ghi lại miền cho lần đổi IP sau. */
  async updateKiot(id: string, edit: ProfileEdit, key: string, region = ''): Promise<{ ip: string }> {
    const { proxyId: _, ...rest } = edit; this.update(id, rest);
    const pid = this.store.profile(id).proxyId, k = this.#kiot(pid);
    if (!String(key).trim() && k) { if (!KIOT_REGIONS.includes(region)) throw new Error('Miền phải là bac, trung, nam hoặc để trống'); this.#kiotSave(pid!, { ...k, region }); this.onChange(); return { ip: '' }; }
    return { ip: (await this.kiotSet(id, key, region)).geo.ip };
  }

  nordApi = 'https://api.nordvpn.com/v1'; #nordCountries: NordCountry[] | null = null;
  /** Đăng nhập Nord đã lưu; bản cũ chưa lưu riêng thì lấy từ một proxy Nord đã nhập. */
  #nordLogin(): { username: string; password: string } | null {
    const su = this.store.setting('nordUser'), sp = this.store.setting('nordPass'); if (su && sp) return { username: this.store.secrets.open(su), password: this.store.secrets.open(sp) };
    const old = this.store.proxies().find((x) => isNord(x.host) && x.username && x.hasPassword); if (!old) return null;
    const { username, password } = this.store.proxyWithSecret(old.id); return { username, password };
  }
  nordSaved() { return !!this.#nordLogin(); }
  async #nordJson(path: string): Promise<any[]> {
    let r: Response; try { r = await fetch(this.nordApi + path, { signal: AbortSignal.timeout(15_000) }); } catch { throw new Error('Không lấy được danh sách máy chủ NordVPN. Hãy kiểm tra mạng'); }
    const j = r.ok ? await r.json().catch(() => null) : null; if (!Array.isArray(j)) throw new Error(`NordVPN trả lời lạ khi lấy danh sách máy chủ (mã ${r.status})`); return j;
  }
  /** Các nước NordVPN có máy chủ. */
  async nordCountries(): Promise<NordCountry[]> {
    this.#nordCountries ??= (await this.#nordJson('/servers/countries')).filter((c) => typeof c.id === 'number' && /^[A-Z]{2}$/.test(c.code)).map((c) => ({ id: c.id, code: c.code, name: String(c.name) })).sort((a, b) => a.name.localeCompare(b.name));
    return this.#nordCountries;
  }
  /** Nord báo sai đăng nhập cả khi tài khoản đã đủ số kết nối cùng lúc; nói rõ để người dùng không đi đổi mật khẩu. */
  #nordHint(proxyId: string, e: unknown): string { const x = this.store.proxies().find((q) => q.id === proxyId); return x && isNord(x.host) && /Sai tên đăng nhập/.test((e as Error).message) ? '. Nếu đăng nhập NordVPN vẫn đúng thì tài khoản đang đủ số kết nối cùng lúc (khoảng 10): đóng bớt hồ sơ NordVPN, chờ vài phút rồi mở lại.' : ''; }
  /** Nối thử qua một máy chủ Nord và tra IP ra. Tách riêng để test thay được. */
  nordProbe = async (px: ProxyInput): Promise<Geo> => { const relay = await startRelay(px); try { return await lookupGeo(relay.port, this.geoUrls); } finally { await relay.close(); } };
  /** Hồ sơ đã có máy chủ Nord của riêng nó: proxy HTTPS của Nord mà không hồ sơ nào khác dùng chung. */
  nordOwn(id: string): boolean { const p = this.store.profile(id), x = this.store.proxies().find((q) => q.id === p.proxyId); return !!x && x.host.endsWith('.proxy.nordvpn.com') && [...this.store.profiles(), ...this.store.profiles(true)].filter((o) => o.proxyId === x.id).length === 1; }
  /**
   * Gán cho hồ sơ một máy chủ proxy NordVPN của riêng nó ở nước đã chọn (proxy HTTPS cổng 89), chỉ nhận khi máy chủ đăng nhập được.
   * Mỗi máy chủ Nord ra một IP cố định (đo 27/12/2026: 8/8 máy chủ giữ nguyên IP qua 3 lần nối, không máy chủ nào chung IP), nên
   * hồ sơ giữ nguyên máy chủ thì giữ nguyên IP. Không lấy máy chủ đã có hồ sơ khác dùng, và không nhận IP trùng với hồ sơ khác.
   */
  async nordSwitch(id: string, code: string, language?: string): Promise<{ host: string; geo: Geo }> {
    const p = this.store.profile(id); if (this.#state.has(id)) throw new Error('Hãy đóng hồ sơ trước khi đổi IP');
    const login = this.#nordLogin(); if (!login) throw new Error('Chưa lưu đăng nhập NordVPN. Vào mục Proxy và nhập vào khung NordVPN trước');
    const c = (await this.nordCountries()).find((x) => x.code === String(code).toUpperCase()); if (!c) throw new Error(`NordVPN không có nước ${code}`);
    const all = this.store.proxies(), old = all.find((x) => x.id === p.proxyId), takenHosts = new Set(all.map((x) => x.host));
    const takenIps = new Set([...all.filter((x) => x.id !== old?.id).map((x) => x.lastIp), ...[...this.store.profiles(), ...this.store.profiles(true)].filter((x) => x.id !== id).map((x) => x.lastIp), old?.lastIp ?? '', p.lastIp].filter(Boolean));
    const hosts = (await this.#nordJson(`/servers/recommendations?filters[country_id]=${c.id}&filters[servers_technologies][identifier]=proxy_ssl&limit=100`)).filter((s) => s.status === 'online' && /^[a-z0-9-]+\.nordvpn\.com$/.test(s.hostname)).map((s) => (s.hostname as string).replace(/\.nordvpn\.com$/, '.proxy.nordvpn.com')).filter((h) => !takenHosts.has(h));
    if (!hosts.length) throw new Error(`NordVPN không còn máy chủ proxy nào chưa dùng ở ${c.name}`);
    for (let i = hosts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [hosts[i], hosts[j]] = [hosts[j]!, hosts[i]!]; }
    let last: unknown = new Error('không có máy chủ nào dùng được');
    for (const host of hosts.slice(0, 6)) {
      const px = { kind: 'https' as const, host, port: 89, ...login };
      try {
        const geo = await this.nordProbe(px); if (takenIps.has(geo.ip)) { last = new Error(`máy chủ ${host} ra IP ${geo.ip} đã có hồ sơ khác dùng`); continue; }
        const pid = this.store.addProxy(px); this.store.proxyChecked(pid, geo);
        this.update(id, { proxyId: pid, ...(language ? { language } : {}) });
        if (old && old.host.endsWith('.proxy.nordvpn.com')) try { this.store.deleteProxy(old.id); } catch { /* hồ sơ khác còn dùng */ }
        this.onChange(); return { host, geo };
      } catch (e) { last = e; }
    }
    throw new Error(`Không đổi được IP sang ${c.name}: ${(last as Error).message}` + (/Sai tên đăng nhập/.test((last as Error).message) ? '. Nếu đăng nhập NordVPN vẫn đúng thì tài khoản đang đủ số kết nối cùng lúc (khoảng 10): đóng bớt hồ sơ NordVPN, chờ vài phút rồi thử lại.' : ''));
  }
  /**
   * Cho nhiều hồ sơ, mỗi hồ sơ một máy chủ Nord riêng ở nước đã chọn. Hồ sơ đã có máy chủ riêng thì giữ nguyên (đổi IP của tài khoản đang đăng nhập là rủi ro), trừ khi force.
   * Chỉ hồ sơ đầu được nối thử (xác nhận đăng nhập và nước). Các hồ sơ sau nhận máy chủ mà không nối thử: tài khoản Nord chỉ cho khoảng 10 kết nối
   * cùng lúc và mỗi lần nối thử chiếm một suất trong vài phút (đo 27/12/2026), nên nối thử hết thì gán 10 hồ sơ xong là không mở được hồ sơ nào nữa.
   * IP của các hồ sơ đó được tra ở lần mở đầu; trùng IP với hồ sơ khác thì lần mở đó cảnh báo.
   */
  async nordAssign(ids: string[], code: string, o: { language?: string; force?: boolean } = {}): Promise<{ assigned: { id: string; name: string; ip: string; host: string }[]; kept: number; failed: { name: string; error: string }[] }> {
    const out = { assigned: [] as { id: string; name: string; ip: string; host: string }[], kept: 0, failed: [] as { name: string; error: string }[] }, todo: string[] = [];
    for (const id of ids) { this.store.profile(id); if (!o.force && this.nordOwn(id)) out.kept++; else todo.push(id); }
    if (!todo.length) return out;
    const first = todo.shift()!, r = await this.nordSwitch(first, code, o.language); out.assigned.push({ id: first, name: this.store.profile(first).name, ip: r.geo.ip, host: r.host });
    if (!todo.length) return out;
    const login = this.#nordLogin()!, c = (await this.nordCountries()).find((x) => x.code === String(code).toUpperCase())!, taken = new Set(this.store.proxies().map((x) => x.host));
    const hosts = (await this.#nordJson(`/servers/recommendations?filters[country_id]=${c.id}&filters[servers_technologies][identifier]=proxy_ssl&limit=100`)).filter((s) => s.status === 'online' && /^[a-z0-9-]+\.nordvpn\.com$/.test(s.hostname)).map((s) => (s.hostname as string).replace(/\.nordvpn\.com$/, '.proxy.nordvpn.com')).filter((h) => !taken.has(h));
    for (let i = hosts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [hosts[i], hosts[j]] = [hosts[j]!, hosts[i]!]; }
    for (const id of todo) { const p = this.store.profile(id);
      if (this.#state.has(id)) { out.failed.push({ name: p.name, error: 'Hồ sơ đang mở' }); continue; }
      const host = hosts.pop(); if (!host) { out.failed.push({ name: p.name, error: `NordVPN không còn máy chủ proxy nào chưa dùng ở ${c.name}` }); continue; }
      const old = this.store.proxies().find((x) => x.id === p.proxyId), pid = this.store.addProxy({ kind: 'https', host, port: 89, ...login });
      this.update(id, { proxyId: pid, ...(o.language ? { language: o.language } : {}) }); if (old && old.host.endsWith('.proxy.nordvpn.com')) try { this.store.deleteProxy(old.id); } catch { /* hồ sơ khác còn dùng */ }
      out.assigned.push({ id, name: p.name, ip: '', host }); }
    this.onChange(); return out;
  }
  async checkProxy(id: string): Promise<Geo> {
    const relay = await startRelay(this.store.proxyWithSecret(id));
    try { const g = await lookupGeo(relay.port, this.geoUrls); this.store.proxyChecked(id, g); return g; }
    catch (e) { this.store.proxyChecked(id, null, (e as Error).message); throw e; } finally { await relay.close(); this.onChange(); }
  }
  async #directGeo(): Promise<Geo | null> {
    if (this.#direct && Date.now() - this.#direct.at < 6e5) return this.#direct.geo;
    try { this.#direct = { geo: await lookupGeo(null, this.geoUrls, 6000), at: Date.now() }; return this.#direct.geo; } catch { return null; }
  }

  async start(id: string, o: { automation?: boolean; freshTabs?: boolean } = {}): Promise<{ warnings: string[]; wsEndpoint: string | null; geo: Geo | null }> {
    if (this.#state.has(id)) throw new Error('Hồ sơ đang mở');
    const p = this.store.profile(id); if (p.deletedAt) throw new Error('Hồ sơ đang ở thùng rác');
    this.#state.set(id, 'starting'); this.onChange();
    let relay: Relay | null = null, kiotEnd = 0;
    try {
      const engine = p.engine || this.defaultEngine(), exe = this.engines.exe(engine);
      if (!exe) throw new Error('Chưa cài lõi trình duyệt. Vào Cài đặt để tải lõi.');
      if (engine !== p.engine) this.store.updateProfile(id, { engine });
      const warnings: string[] = []; let geo: Geo | null;
      if (p.screen && !p.phone) { const sc = pickScreen(p.seed, p.screen, this.store.display); if (sc !== p.screen) { if (p.screen !== 'auto') warnings.push(`Màn hình máy này nhỏ hơn màn hình hồ sơ đã khai (${p.screen.replace(',', 'x')}), nên hồ sơ đổi sang ${sc.replace(',', 'x')}.`); this.store.setScreen(id, sc); p.screen = sc; } }
      if (p.proxyId) {
        const kiot = this.#kiot(p.proxyId);
        // IP đã lưu còn sống thì dùng luôn, không hỏi lại: KiotProxy chặn key gọi API dồn dập.
        if (kiot) { let end = kiot.expiresAt ?? 0; if (end - Date.now() < 60_000) { let r; try { r = await this.#kiotGet(kiot.key, kiot.region, false); } catch (e) { throw new Error('Không lấy được proxy từ KiotProxy nên hồ sơ không được mở: ' + (e as Error).message); } this.store.setProxy(p.proxyId, r.px); end = r.info.expiresAt; kiot.udp = r.info.udp; this.#kiotSave(p.proxyId, { ...kiot, expiresAt: end }); } kiotEnd = end; if (end) warnings.push(`KiotProxy: IP này còn dùng được khoảng ${Math.max(1, Math.round((end - Date.now()) / 60_000))} phút. KiotProxy là proxy xoay: hết giờ app tự lấy IP mới, trang web sẽ thấy IP đổi.`); }
        relay = await startRelay(this.store.proxyWithSecret(p.proxyId));
        // Proxy KiotProxy có UDP: WebRTC đi UDP thật qua proxy thay vì bị chặn. Bật "khai IP proxy (kiểu cũ)" trong Cài đặt thì giữ kiểu cũ.
        if (kiot?.udp && !this.rtcIp()) { const tcp = relay, udp = await startUdpRelay(this.store.proxyWithSecret(p.proxyId)); relay = { port: tcp.port, udpPort: udp.port, close: async () => { await udp.close(); await tcp.close(); }, swap: (q) => { tcp.swap!(q); udp.swap(q); } }; }
        const before = this.store.proxies().find((x) => x.id === p.proxyId)?.lastIp ?? '';
        try { geo = await lookupGeo(relay.port, this.geoUrls); this.store.proxyChecked(p.proxyId, geo); if (!kiot && before && before !== geo.ip) warnings.push(`IP của proxy này đã đổi từ ${before} sang ${geo.ip} so với lần trước. Trang web sẽ thấy tài khoản đăng nhập từ IP mới.`); }
        catch (e) { this.store.proxyChecked(p.proxyId, null, (e as Error).message); throw new Error('Proxy không dùng được nên hồ sơ không được mở: ' + (e as Error).message + this.#nordHint(p.proxyId, e)); }
      } else { geo = await this.#directGeo(); warnings.push('Hồ sơ không có proxy, trang web sẽ thấy IP thật của bạn.'); if (p.phone) warnings.push('Hồ sơ điện thoại nên đi qua proxy: không có proxy, tầng mạng của Windows lộ ra là máy tính.'); if (!geo && p.timezone === 'auto') warnings.push('Không tra được IP nên dùng múi giờ của máy.'); }
      if (geo) {
        const same = this.store.profiles().filter((x) => x.id !== id && x.lastIp === geo.ip); if (same.length) warnings.push(`IP ${geo.ip} trùng với ${same.length} hồ sơ khác.`);
        if (p.lastCountry && p.lastCountry !== geo.country) warnings.push(`Quốc gia của IP đã đổi từ ${p.lastCountry} sang ${geo.country}.`);
        if (p.timezone !== 'auto' && offset(p.timezone) !== offset(geo.timezone)) warnings.push(`Múi giờ ${p.timezone} không khớp với IP (${geo.timezone}).`);
      }
      const s = await launch({ exe, dir: this.dir(id), profile: { ...p, engine }, geo, proxy: null, relay, debugPort: o.automation, freshTabs: o.freshTabs, fontsDir: this.phoneFonts, rtcIp: this.rtcIp() });
      this.#sessions.set(id, s); this.#state.set(id, 'running'); this.store.markOpened(id, geo);
      if (kiotEnd && relay?.swap) this.#kiotWatch(id, p.proxyId!, relay, kiotEnd);
      s.exited.then(() => { clearTimeout(this.#kiotTimers.get(id)); this.#kiotTimers.delete(id); this.#sessions.delete(id); this.#state.delete(id); this.onChange(); });
      this.onChange(); return { warnings, wsEndpoint: s.wsEndpoint, geo };
    } catch (e) { await relay?.close().catch(() => {}); this.#state.delete(id); this.onChange(); throw e; }
  }
  async stop(id: string) { const s = this.#sessions.get(id); if (!s) return; this.#state.set(id, 'stopping'); this.onChange(); await stop(s); }
  /** Hồ sơ đã đóng: bỏ danh sách tab để lần sau không mở lại. */
  dropTabs(id: string) { if (!this.#state.has(id)) dropTabs(this.dir(id)); }
  async stopAll() { await Promise.all([...this.#sessions.keys()].map((id) => this.stop(id))); }

  /** Chạy fn trên hồ sơ đang mở, hoặc mở ẩn trong chốc lát. Khi mở ẩn thì chặn hẳn mạng. */
  async #withBrowser<T>(id: string, fn: (s: Session) => Promise<T>): Promise<T> {
    const live = this.#sessions.get(id); if (live) return fn(live);
    if (this.#state.has(id)) throw new Error('Hồ sơ đang bận');
    const p = this.store.profile(id), exe = this.engines.exe(p.engine || this.defaultEngine()); if (!exe) throw new Error('Chưa cài lõi trình duyệt');
    this.#state.set(id, 'starting'); this.onChange();
    try { const s = await launch({ exe, dir: this.dir(id), profile: { ...p, extensions: '' }, geo: null, proxy: null, relay: { port: 9, close: async () => {} }, headless: true }); try { return await fn(s); } finally { await stop(s); } }
    finally { this.#state.delete(id); this.onChange(); }
  }
  exportCookies(id: string): Promise<Cookie[]> {
    return this.#withBrowser(id, async (s) => (await s.cdp.send('Storage.getCookies')).cookies.map((c: any) => ({ name: c.name, value: c.value, domain: c.domain, path: c.path, expires: c.session ? undefined : c.expires, httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite })));
  }
  async importCookies(id: string, text: string): Promise<number> {
    const cookies = parseCookies(text); if (!cookies.length) throw new Error('Không tìm thấy cookie nào còn hạn');
    await this.#withBrowser(id, (s) => s.cdp.send('Storage.setCookies', { cookies })); return cookies.length;
  }

  async exportBackup(ids: string[], password: string): Promise<string> {
    const items = [];
    for (const id of ids) { const p = this.store.profile(id), proxy = p.proxyId ? this.store.proxyWithSecret(p.proxyId) : null; items.push({ profile: p, proxy: proxy && { kind: proxy.kind, host: proxy.host, port: proxy.port, username: proxy.username, password: proxy.password, name: proxy.name }, cookies: existsSync(this.dir(id)) ? await this.exportCookies(id) : [] }); }
    return encryptBackup(items, password);
  }
  async importBackup(text: string, password: string): Promise<Profile[]> {
    const items = await decryptBackup(text, password), out: Profile[] = [];
    for (const it of items) {
      const { name, folder, tags, notes, seed, gpuMode, timezone, language, startUrl, gpu = '', webglImage = '', phone = '', screen = '' } = it.profile;
      const p = this.store.createProfile({ name, folder, tags, notes, seed, gpu, webglImage, phone, screen, gpuMode, timezone, language, startUrl, engine: this.defaultEngine(), proxyId: it.proxy ? this.store.addProxy(it.proxy) : null });
      if (it.cookies?.length) await this.importCookies(p.id, JSON.stringify(it.cookies)); out.push(p);
    }
    this.onChange(); return out;
  }
  close() { this.store.close(); }
}

const offset = (tz: string) => new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts().find((x) => x.type === 'timeZoneName')!.value;

/** Nhận JSON (Cookie-Editor, EditThisCookie, bản xuất của app) hoặc cookies.txt kiểu Netscape. */
export function parseCookies(text: string): Cookie[] {
  const t = text.trim(); let raw: any[];
  if (/^[[{]/.test(t)) { const j = JSON.parse(t); raw = Array.isArray(j) ? j : j.cookies; if (!Array.isArray(raw)) throw new Error('JSON không chứa danh sách cookie'); }
  else raw = t.split(/\r?\n/).map((l) => l.replace(/^#HttpOnly_/, '\u0001')).filter((l) => l && !l.startsWith('#')).map((l) => { const http = l.startsWith('\u0001'), f = l.replace('\u0001', '').split('\t'); if (f.length < 7) throw new Error('File cookie sai định dạng'); return { domain: f[0], path: f[2], secure: f[3] === 'TRUE', expires: Number(f[4]) || undefined, name: f[5], value: f.slice(6).join('\t'), httpOnly: http }; });
  const same: Record<string, Cookie['sameSite']> = { strict: 'Strict', lax: 'Lax', none: 'None', no_restriction: 'None' }, now = Date.now() / 1000;
  return raw.filter((c) => c?.name !== undefined && c.domain).map((c) => { const e = c.expires ?? c.expirationDate, sameSite = same[String(c.sameSite).toLowerCase()]; return { name: String(c.name), value: String(c.value ?? ''), domain: c.domain, path: c.path || '/', httpOnly: !!c.httpOnly, secure: !!c.secure, ...(typeof e === 'number' && e > 0 ? { expires: e > 1e11 ? e / 1000 : e } : {}), ...(sameSite && !(sameSite === 'None' && !c.secure) ? { sameSite } : {}) } as Cookie; }).filter((c) => !c.expires || c.expires > now);
}
