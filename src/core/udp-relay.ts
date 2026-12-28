import dgram from 'node:dgram';
import net from 'node:net';
import type { ProxyInput } from './types.ts';

/**
 * Relay UDP cho WebRTC: lõi (--fingerprint-webrtc=udp:<cổng>) bọc mỗi gói UDP của trang rồi gửi tới đây; relay chuyển qua
 * SOCKS5 UDP ASSOCIATE của proxy, nên máy chủ STUN thấy IP của proxy và không gói UDP nào đi thẳng từ máy này ra ngoài.
 * Khung bọc (xem engine/port_rtc_udp.py): đầu STUN 20 byte (loại, độ dài thân, cookie, nhãn 12 byte), thân: IPv4(4) cổng(2)
 * độ dài tên(1) tên, rồi gói gốc. Máy chủ gọi bằng tên thì gửi tên cho proxy tự phân giải; lõi chỉ biết một địa chỉ giữ chỗ
 * cho tên đó, nên relay nhớ mã giao dịch STUN để trả lời quay về đúng địa chỉ giữ chỗ.
 * Mỗi ổ cắm của trình duyệt dùng một phiên UDP riêng trên proxy (như một máy thật: mỗi ổ cắm một cổng ngoài).
 */
export interface UdpRelay { port: number; close(): Promise<void>; swap(p: ProxyInput): void; stats(): { sessions: number; out: number; in: number; refused: number } }

const TAG = Buffer.from([0x61, 0x64, 0x75, 0x64, 0x70, 0x72, 0x65, 0x6c, 0x61, 0x79, 0, 1]), COOKIE = Buffer.from([0x21, 0x12, 0xa4, 0x42]);
const isStun = (b: Buffer) => b.length >= 20 && b[0]! < 4 && b.subarray(4, 8).equals(COOKIE);
interface Assoc { tcp: net.Socket; out: dgram.Socket; to: { host: string; port: number } | null; queue: Buffer[]; last: number; names: Map<string, Buffer>; tids: Map<string, Buffer>; dead: boolean }

/** Mở phiên SOCKS5 UDP ASSOCIATE; trả về địa chỉ UDP của proxy. Kết nối TCP phải giữ mở suốt thời gian dùng phiên. */
export function socksUdpAssociate(p: ProxyInput, timeout = 10_000): Promise<{ tcp: net.Socket; host: string; port: number }> {
  return new Promise((ok, bad) => {
    const tcp = net.connect(p.port, p.host); let st = 0, b = Buffer.alloc(0), done = false;
    const fail = (m: string) => { if (done) return; done = true; tcp.destroy(); bad(new Error(m)); };
    tcp.setTimeout(timeout, () => fail('Proxy không trả lời khi mở phiên UDP')); tcp.on('error', (e) => fail('Không nối được proxy để mở phiên UDP: ' + e.message)); tcp.on('close', () => fail('Proxy đóng kết nối khi mở phiên UDP'));
    tcp.on('connect', () => tcp.write(Buffer.from(p.username ? [5, 2, 0, 2] : [5, 1, 0])));
    tcp.on('data', (d: Buffer) => {
      b = Buffer.concat([b, d]);
      if (st === 0 && b.length >= 2) { const m = b[1]; b = b.subarray(2); if (m === 2 && p.username) { st = 1; const u = Buffer.from(p.username), w = Buffer.from(p.password); tcp.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([w.length]), w])); } else if (m === 0) { st = 2; tcp.write(Buffer.from([5, 3, 0, 1, 0, 0, 0, 0, 0, 0])); } else return fail('Proxy không nhận kiểu đăng nhập SOCKS5'); }
      if (st === 1 && b.length >= 2) { if (b[1] !== 0) return fail('Sai tên đăng nhập hoặc mật khẩu proxy'); b = b.subarray(2); st = 2; tcp.write(Buffer.from([5, 3, 0, 1, 0, 0, 0, 0, 0, 0])); }
      if (st === 2 && b.length >= 10) {
        if (b[1] !== 0) return fail(`Proxy từ chối phiên UDP (mã ${b[1]})`); if (b[3] !== 1) return fail('Proxy trả địa chỉ UDP không phải IPv4');
        const ip = [...b.subarray(4, 8)].join('.'); st = 3; done = true; tcp.setTimeout(0); ok({ tcp, host: ip === '0.0.0.0' ? p.host : ip, port: b.readUInt16BE(8) });
      }
    });
  });
}

export async function startUdpRelay(proxy: ProxyInput, o: { maxSessions?: number; idleMs?: number } = {}): Promise<UdpRelay> {
  const max = o.maxSessions ?? 4, idle = o.idleMs ?? 90_000, assocs = new Map<number, Assoc>(), n = { out: 0, in: 0, refused: 0 };
  let px = proxy, closed = false;
  const listen = dgram.createSocket('udp4');
  const drop = (client: number) => { const a = assocs.get(client); if (!a) return; a.dead = true; assocs.delete(client); a.tcp?.destroy(); try { a.out.close(); } catch { /* đã đóng */ } };
  const flush = (a: Assoc) => { if (!a.to || a.dead) return; for (const m of a.queue.splice(0)) a.out.send(m, a.to.port, a.to.host, () => {}); };
  const open = (client: number): Assoc | null => {
    if (assocs.size >= max) { // hết chỗ: nhường phiên đã im lặng lâu nhất, nếu nó im trên 10 giây
      const [oldest] = [...assocs.entries()].sort((x, y) => x[1].last - y[1].last)[0]!; if (Date.now() - assocs.get(oldest)!.last < 10_000) { n.refused++; return null; } drop(oldest);
    }
    const a: Assoc = { tcp: null as unknown as net.Socket, out: dgram.createSocket('udp4'), to: null, queue: [], last: Date.now(), names: new Map(), tids: new Map(), dead: false }; assocs.set(client, a);
    a.out.on('error', () => drop(client));
    a.out.on('message', (m, r) => { // từ proxy: 00 00 frag atyp địa-chỉ cổng dữ-liệu
      if (!a.to || r.port !== a.to.port || m.length < 11 || m[2] !== 0 || m[3] !== 1) return;
      const src = m.subarray(4, 10), data = m.subarray(10), key = src.toString('hex'); let shown = a.names.get(key);
      if (!shown && isStun(data)) { const t = data.subarray(8, 20).toString('hex'), ph = a.tids.get(t); if (ph) { a.names.set(key, ph); a.tids.delete(t); shown = ph; } }
      const body = 7 + data.length; if (body > 0xffff) return; a.last = Date.now(); n.in++;
      listen.send(Buffer.concat([Buffer.from([1, 1, body >> 8, body & 255]), COOKIE, TAG, shown ?? src, Buffer.from([0]), data]), client, '127.0.0.1', () => {});
    });
    const mine = px; socksUdpAssociate(mine).then((s) => { if (a.dead || mine !== px) return s.tcp.destroy(); a.tcp = s.tcp; a.to = { host: s.host, port: s.port }; s.tcp.on('close', () => drop(client)); s.tcp.on('error', () => drop(client)); flush(a); }, () => { n.refused++; drop(client); });
    return a;
  };
  listen.on('message', (m, r) => {
    if (closed || r.address !== '127.0.0.1' || m.length < 27 || !m.subarray(4, 8).equals(COOKIE) || !m.subarray(8, 20).equals(TAG)) return;
    const nlen = m[26]!; if (m.length <= 27 + nlen) return;
    const addr = m.subarray(20, 26), name = m.subarray(27, 27 + nlen), data = m.subarray(27 + nlen), a = assocs.get(r.port) ?? open(r.port); if (!a) return;
    a.last = Date.now(); n.out++;
    if (nlen && isStun(data)) { if (a.tids.size > 64) a.tids.delete(a.tids.keys().next().value!); a.tids.set(data.subarray(8, 20).toString('hex'), Buffer.from(addr)); }
    const pkt = nlen ? Buffer.concat([Buffer.from([0, 0, 0, 3, nlen]), name, addr.subarray(4, 6), data]) : Buffer.concat([Buffer.from([0, 0, 0, 1]), addr, data]);
    if (a.to) a.out.send(pkt, a.to.port, a.to.host, () => {}); else if (a.queue.length < 32) a.queue.push(pkt);
  });
  listen.on('error', () => {});
  await new Promise<void>((ok, bad) => { listen.once('error', bad); listen.bind(0, '127.0.0.1', ok); });
  const sweep = setInterval(() => { for (const [c, a] of assocs) if (Date.now() - a.last > idle) drop(c); }, 15_000); sweep.unref();
  return {
    port: listen.address().port, stats: () => ({ sessions: assocs.size, ...n }),
    swap: (q) => { px = q; for (const c of [...assocs.keys()]) drop(c); }, // proxy mới: phiên cũ không còn dùng được
    close: async () => { closed = true; clearInterval(sweep); for (const c of [...assocs.keys()]) drop(c); await new Promise<void>((ok) => listen.close(() => ok())); },
  };
}
