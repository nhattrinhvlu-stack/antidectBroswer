import dgram from 'node:dgram';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import net, { type AddressInfo, type Socket } from 'node:net';
import { join, resolve } from 'node:path';
import { Server } from 'proxy-chain';
import { chromium } from 'playwright-core';
import { Service } from '../src/core/service.ts';

export const fakeSecrets = { seal: (s: string) => 'x' + Buffer.from(s).toString('base64'), open: (s: string) => Buffer.from(s.slice(1), 'base64').toString() };
export function tempService(geoUrls: string[]) {
  mkdirSync('.data/test', { recursive: true });
  const dir = resolve(mkdtempSync('.data/test/t-')); symlinkSync(resolve(process.env.ENGINES ?? '.data/engines'), join(dir, 'engines'), 'junction'); /* ENGINES=<thư mục> để thử một lõi khác */
  const svc = new Service(dir, fakeSecrets, { geoUrls });
  return { svc, dir, async dispose() { await svc.stopAll(); svc.close(); rmSync(join(dir, 'engines')); for (let i = 0; ; i++) try { rmSync(dir, { recursive: true, force: true }); break; } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 300)); } /* tiến trình con của trình duyệt nhả file chậm */; } };
}
/** Trang thử + dịch vụ tra IP giả. hits ghi lại mọi yêu cầu tới được máy chủ. */
export async function site(geo = { ip: '203.0.113.7', country: 'US', timezone: 'America/New_York' }) {
  const js = readFileSync('tests/lab/probe.js', 'utf8'), hits: string[] = [];
  const srv = createServer((q, r) => { hits.push(q.url!); const p = q.url!.replace(/^http:\/\/[^/]+/, '');
    if (p === '/geo') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify(geo)); }
    if (p === '/w.js') { r.setHeader('content-type', 'text/javascript'); return r.end(js + ';probeCommon().then(postMessage)'); }
    if (p === '/f') return r.end('<!doctype html><script>' + js + '</script>');
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><title>ok</title><script>${js}</script><body>${p === '/probe' ? '<iframe src=/f></iframe>' : 'ok'}`); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); const port = (srv.address() as AddressInfo).port;
  return { port, hits, url: `http://127.0.0.1:${port}`, close: () => { srv.closeAllConnections(); srv.close(); } };
}
/** Proxy HTTP có mật khẩu; mọi tên miền *.test đều dẫn về trang thử, nên chỉ tới được khi đi qua proxy. */
export async function httpProxy(sitePort: number, user = 'u', pass = 'p@:s/s') {
  const seen: string[] = [];
  const s = new Server({ port: 0, host: '127.0.0.1', prepareRequestFunction: ({ username, password, hostname }) => { seen.push(hostname); return { requestAuthentication: username !== user || password !== pass, upstreamProxyUrl: hostname.endsWith('.test') ? `http://127.0.0.1:${inner.port}` : null }; } });
  const inner = await forwarder(sitePort); s.on('requestFailed', () => {}); await s.listen();
  return { port: s.port, seen, close: async () => { await s.close(true); inner.close(); } };
}
async function forwarder(sitePort: number) {
  const socks = new Set<Socket>(), srv = createServer((q, r) => { const u = new URL(q.url!); fetch(`http://127.0.0.1:${sitePort}${u.pathname}`).then(async (x) => { r.writeHead(x.status, { 'content-type': x.headers.get('content-type') ?? 'text/html' }); r.end(Buffer.from(await x.arrayBuffer())); }).catch(() => r.destroy()); });
  srv.on('connect', (_q, c: Socket, head) => { const up = net.connect(sitePort, '127.0.0.1', () => { c.write('HTTP/1.1 200 OK\r\n\r\n'); if (head.length) up.write(head); up.pipe(c).pipe(up); }); up.on('error', () => c.destroy()); c.on('error', () => up.destroy()); });
  srv.on('connection', (c) => { socks.add(c); c.on('close', () => socks.delete(c)); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return { port: (srv.address() as AddressInfo).port, close: () => { for (const c of socks) c.destroy(); srv.close(); } };
}
export async function socksProxy(sitePort: number, user = 'su', pass = 'sp') {
  const seen: string[] = [], udpSeen: string[] = [], socks = new Set<Socket>();
  const srv = net.createServer((c) => { socks.add(c); c.on('close', () => socks.delete(c)).on('error', () => {}); let st = 0, b = Buffer.alloc(0);
    c.on('data', function on(d: Buffer) { b = Buffer.concat([b, d]);
      if (st === 0 && b.length >= 2 && b.length >= 2 + b[1]!) { b = b.subarray(2 + b[1]!); c.write(Buffer.from([5, 2])); st = 1; }
      if (st === 1 && b.length > 2) { const ul = b[1]!, pl = b[2 + ul]; if (pl === undefined || b.length < 3 + ul + pl) return; const ok = b.subarray(2, 2 + ul).toString() === user && b.subarray(3 + ul, 3 + ul + pl).toString() === pass; b = b.subarray(3 + ul + pl); c.write(Buffer.from([1, ok ? 0 : 1])); if (!ok) return void c.end(); st = 2; }
      // UDP ASSOCIATE: proxy giả kiêm luôn máy chủ STUN, trả lời mọi yêu cầu binding với địa chỉ ngoài 198.51.100.77.
      if (st === 2 && b.length >= 10 && b[1] === 3) { st = 3; c.off('data', on); const u = dgram.createSocket('udp4'); c.on('close', () => { try { u.close(); } catch { /* đã đóng */ } }); u.on('error', () => {});
        u.on('message', (m, r) => { const named = m[3] === 3, off = named ? 5 + m[4]! : 8, port = m.readUInt16BE(off), data = m.subarray(off + 2); udpSeen.push(`${named ? m.subarray(5, off).toString() : [...m.subarray(4, 8)].join('.')}:${port}`);
          if (data.length < 20 || data[0] !== 0 || data[1] !== 1) return; const xp = 45000 ^ 0x2112, ans = Buffer.concat([Buffer.from([1, 1, 0, 12]), data.subarray(4, 20), Buffer.from([0, 0x20, 0, 8, 0, 1, xp >> 8, xp & 255, 198 ^ 0x21, 51 ^ 0x12, 100 ^ 0xa4, 77 ^ 0x42])]);
          u.send(Buffer.concat([Buffer.from([0, 0, 0, 1]), named ? Buffer.from([8, 8, 4, 4]) : m.subarray(4, 8), m.subarray(off, off + 2), ans]), r.port, r.address); });
        u.bind(0, '127.0.0.1', () => { const pt = (u.address() as AddressInfo).port; c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, pt >> 8, pt & 255])); }); return; }
      if (st === 2 && b.length > 6) { const t = b[3]; let host: string, n: number; if (t === 3) { n = 5 + b[4]!; host = b.subarray(5, n).toString(); } else { n = 8; host = 'ip:' + [...b.subarray(4, 8)].join('.'); } if (b.length < n + 2) return; seen.push(host); b = b.subarray(n + 2); st = 3; c.off('data', on);
        const up = net.connect(sitePort, '127.0.0.1', () => { c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); if (b.length) up.write(b); up.pipe(c).pipe(up); }); up.on('error', () => c.destroy()); c.on('close', () => up.destroy()); } }); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  return { port: (srv.address() as AddressInfo).port, seen, udpSeen, close: () => { for (const c of socks) c.destroy(); srv.close(); } };
}
export async function attach(ws: string) { const b = await chromium.connectOverCDP(ws), ctx = b.contexts()[0]!; return { b, ctx, page: await ctx.newPage() }; }
