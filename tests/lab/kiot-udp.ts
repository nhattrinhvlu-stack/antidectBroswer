// Thử relay UDP với KiotProxy thật: đóng vai lõi, gửi STUN đã bọc qua relay, xem địa chỉ ánh xạ. node tests/lab/kiot-udp.ts <file key> [số ổ cắm=2]
import { readFileSync } from 'node:fs'; import dgram from 'node:dgram'; import { randomBytes } from 'node:crypto'; import { startUdpRelay } from '../../src/core/udp-relay.ts';
const key = readFileSync(process.argv[2]!, 'utf8').trim(), m = (s: string) => String(s).replace(/\b(\d{1,3})\.(\d{1,3})\.\d{1,3}\.(\d{1,3})\b/g, '$1.$2.x.$3');
const call = async (w: string) => (await (await fetch(`https://api.kiotproxy.com/api/v1/proxies/${w}?key=${key}&authMode=password&udp=true`)).json()) as any;
let j = await call('current'); if (!j.data) j = await call('new'); const d = j.data; if (!d) { console.log('API:', String(j.message).replaceAll(key, 'KEY')); process.exit(0); }
console.log(`proxy ${m(d.host)} udp=${d.udp} ${d.udpUnavailable ?? ''}`);
const relay = await startUdpRelay({ kind: 'socks5', host: d.host, port: d.socks5Port, username: d.proxyUser, password: d.proxyPass }), TAG = Buffer.from('adudprelay\0\x01', 'latin1'), CK = Buffer.from([0x21, 0x12, 0xa4, 0x42]);
const ask = (name: string, ip: number[], port: number) => new Promise<string>((ok) => { const s = dgram.createSocket('udp4'), tid = randomBytes(12), t0 = Date.now(), to = setTimeout(() => { s.close(); ok('hết giờ'); }, 7000);
  s.on('message', (x) => { const from = [...x.subarray(20, 24)].join('.') + ':' + x.readUInt16BE(24), p = x.subarray(27 + x[26]!); if (!p.subarray(8, 20).equals(tid)) return; let i = 20; while (i < p.length) { const t = p.readUInt16BE(i), l = p.readUInt16BE(i + 2); if (t === 0x20) { clearTimeout(to); s.close(); return ok(`từ ${from} ánh xạ ${[p[i + 8]! ^ 0x21, p[i + 9]! ^ 0x12, p[i + 10]! ^ 0xa4, p[i + 11]! ^ 0x42].join('.')}:${p.readUInt16BE(i + 6) ^ 0x2112} sau ${Date.now() - t0} ms`); } i += 4 + l + ((4 - (l % 4)) % 4); } });
  const req = Buffer.concat([Buffer.from([0, 1, 0, 0]), CK, tid]), nm = Buffer.from(name), body = 7 + nm.length + req.length, pk = Buffer.concat([Buffer.from([0, 1, body >> 8, body & 255]), CK, TAG, Buffer.from([...ip, port >> 8, port & 255, nm.length]), nm, req]);
  s.bind(0, '0.0.0.0', () => { s.send(pk, relay.port, '127.0.0.1'); setTimeout(() => { try { s.send(pk, relay.port, '127.0.0.1'); } catch { /* đã đóng */ } }, 1200); }); });
for (let i = 0; i < Number(process.argv[3] ?? 2); i++) console.log(`ổ cắm ${i + 1}: theo tên: ${m(await ask('stun.l.google.com', [74, 125, 9, 9], 19302))}`);
console.log('thống kê:', JSON.stringify(relay.stats())); await relay.close(); process.exit(0);
