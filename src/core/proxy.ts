import http from 'node:http';
import https from 'node:https'; import net from 'node:net';
import tls from 'node:tls';
import { Server } from 'proxy-chain';
import type { Geo, ProxyInput, ProxyKind } from './types.ts';

/** Nhận: scheme://user:pass@host:port, host:port, host:port:user:pass, user:pass@host:port, scheme://host:port:user:pass */
export function parseProxy(line: string, fallback: ProxyKind = 'http'): ProxyInput {
  let s = line.trim(), kind = fallback;
  const m = s.match(/^(\w+):\/\//);
  if (m) {
    const k = m[1]!.toLowerCase().replace('socks5h', 'socks5');
    if (!['http', 'https', 'socks5'].includes(k)) throw new Error(`Loại proxy không hỗ trợ: ${m[1]}`);
    kind = k as ProxyKind; s = s.slice(m[0].length);
  }
  let username = '', password = '', addr = m ? s.replace(/\/$/, '') : s;
  // host:port:user:pass được ưu tiên, vì mật khẩu có thể chứa ký tự @
  const colon = addr.match(/^((?:[a-zA-Z0-9_-]+\.[a-zA-Z0-9._-]+|localhost):\d{1,5}):([^:]*):(.*)$/), at = colon ? -1 : addr.lastIndexOf('@');
  if (at >= 0) {
    const cred = addr.slice(0, at), i = cred.indexOf(':');
    const dec = (v: string) => { try { return m ? decodeURIComponent(v) : v; } catch { return v; } };
    username = dec(i < 0 ? cred : cred.slice(0, i)); password = i < 0 ? '' : dec(cred.slice(i + 1)); addr = addr.slice(at + 1);
  } else {
    if (colon) { addr = colon[1]!; username = colon[2]!; password = colon[3]!; }
  }
  const h = addr.match(/^([a-zA-Z0-9._-]+):(\d{1,5})$/), port = Number(h?.[2]);
  if (!h || port < 1 || port > 65535) throw new Error('Proxy sai định dạng (cần host:port hoặc host:port:user:pass)');
  return { kind, host: h[1]!, port, username, password };
}

/** 'socks5h' buộc proxy phân giải tên miền; 'socks5' sẽ phân giải trên máy này và lộ DNS. */
export const proxyUrl = (p: ProxyInput) => `${p.kind === 'socks5' ? 'socks5h' : p.kind}://${p.username ? `${encodeURIComponent(p.username)}:${encodeURIComponent(p.password)}@` : ''}${p.host}:${p.port}`;

/** Máy chủ SOCKS5 của NordVPN. Chỉ dùng tên có thành phố: tên chung (us, nl, se) đổi IP giữa các lần kết nối. */
export const NORD_HOSTS = ['new-york.us', 'los-angeles.us', 'chicago.us', 'dallas.us', 'atlanta.us', 'phoenix.us', 'amsterdam.nl', 'stockholm.se'].map((c) => `${c}.socks.nordhold.net`);
export const isNord = (host: string) => /\.nord(hold\.net|vpn\.com)$/.test(host);
export interface Relay { port: number; /** Cổng relay UDP cho WebRTC trên máy này, nếu proxy có UDP. */ udpPort?: number; close(): Promise<void>; /** Đổi proxy phía sau khi relay đang chạy (proxy xoay). Kết nối mới đi qua proxy mới. */ swap?(p: ProxyInput): void }
/** Relay chỉ nghe trên máy này. Chromium không nhận mật khẩu proxy, nên relay đăng nhập thay. Proxy hỏng thì kết nối lỗi, không đi thẳng. */
export async function startRelay(p: ProxyInput): Promise<Relay> {
  // Proxy HTTPS: proxy-chain không nói TLS với proxy, nên một cầu nối trên máy này bọc TLS (có kiểm tra chứng chỉ) rồi relay đi qua nó như proxy HTTP.
  let bridge: net.Server | null = null; const socks = new Set<net.Socket>();
  if (p.kind === 'https') {
    bridge = net.createServer((c) => { const u = tls.connect({ host: p.host, port: p.port, servername: p.host }); socks.add(c); socks.add(u); const end = () => { c.destroy(); u.destroy(); socks.delete(c); socks.delete(u); }; c.on('error', end); u.on('error', end); c.on('close', end); u.on('close', end); c.pipe(u); u.pipe(c); });
    await new Promise<void>((ok, bad) => { bridge!.once('error', bad); bridge!.listen(0, '127.0.0.1', ok); });
  }
  let upstreamProxyUrl = bridge ? proxyUrl({ ...p, kind: 'http', host: '127.0.0.1', port: (bridge.address() as net.AddressInfo).port }) : proxyUrl(p);
  const server = new Server({ port: 0, host: '127.0.0.1', verbose: false, prepareRequestFunction: () => ({ upstreamProxyUrl }) });
  server.on('requestFailed', () => {});
  await server.listen();
  return { port: server.port, swap: (q) => { if (bridge || q.kind === 'https') throw new Error('Không đổi được proxy HTTPS khi đang chạy'); upstreamProxyUrl = proxyUrl(q); server.closeConnections(); /* ngắt kết nối đang mở: trình duyệt giữ đường hầm cũ rất lâu, không ngắt thì trang vẫn thấy IP cũ (đo 28/12/2026: 36 phút) */ }, close: async () => { await server.close(true); for (const x of socks) x.destroy(); await new Promise<void>((ok) => (bridge ? bridge.close(() => ok()) : ok())); } };
}

function getVia(url: string, relayPort: number | null, timeout: number): Promise<string> {
  const u = new URL(url), secure = u.protocol === 'https:', port = Number(u.port) || (secure ? 443 : 80);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error('Quá thời gian chờ')), timeout);
    let req: http.ClientRequest | undefined, tunnel: http.ClientRequest | undefined;
    const done = (e: Error | null, body = '') => { clearTimeout(timer); if (e) { req?.destroy(); tunnel?.destroy(); reject(e); } else resolve(body); };
    const send = (extra: http.RequestOptions) => {
      req = (secure ? https : http).get(u, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' }, ...extra }, (r) => {
        let b = ''; r.setEncoding('utf8'); r.on('data', (d) => { b += d; if (b.length > 1e5) done(new Error('Phản hồi quá lớn')); });
        r.on('end', () => (r.statusCode === 200 ? done(null, b) : done(new Error('HTTP ' + r.statusCode)))); r.on('error', done);
      }).on('error', done);
    };
    if (relayPort === null) return send({ agent: false });
    // Không truyền 'agent' ở nhánh proxy: Node sẽ bỏ qua createConnection và kết nối thẳng, làm lộ IP thật.
    tunnel = http.request({ host: '127.0.0.1', port: relayPort, method: 'CONNECT', path: `${u.hostname}:${port}`, agent: false });
    tunnel.on('error', done).on('response', (r) => done(new Error('Proxy trả lời ' + r.statusCode))).on('connect', (r, socket) => {
      if (r.statusCode !== 200) return done(new Error(r.statusCode === 597 || r.statusCode === 407 ? 'Sai tên đăng nhập hoặc mật khẩu proxy' : `Proxy không kết nối được (mã ${r.statusCode})`));
      socket.on('error', done);
      if (secure) { const t = tls.connect({ socket, servername: u.hostname }); t.on('error', done); send({ createConnection: () => t }); } else send({ createConnection: () => socket });
    });
    tunnel.end();
  });
}

export const GEO_URLS = ['https://ipwho.is/', 'https://ipapi.co/json/', 'https://ipinfo.io/json'];
export async function lookupGeo(relayPort: number | null, urls = GEO_URLS, timeout = 12_000): Promise<Geo> {
  let last: unknown = new Error('Không có dịch vụ tra IP');
  for (const url of urls) try {
    const t0 = Date.now(), j = JSON.parse(await getVia(url, relayPort, timeout));
    const timezone = typeof j.timezone === 'string' ? j.timezone : j.timezone?.id, country = j.country_code ?? j.country;
    if (!j.ip || !timezone || !/^[A-Z]{2}$/.test(country)) throw new Error('Dịch vụ tra IP trả dữ liệu thiếu');
    new Intl.DateTimeFormat('en', { timeZone: timezone });
    return { ip: j.ip, country, timezone, ms: Date.now() - t0 };
  } catch (e) { last = e; if (/mật khẩu proxy/.test(String(e))) break; }
  throw last;
}
