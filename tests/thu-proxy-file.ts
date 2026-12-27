// Thử proxy ghi trong một file mà không in tên đăng nhập hay mật khẩu. Dùng: node tests/thu-proxy-file.ts <file> [máy chủ khác...]
import { readFileSync } from 'node:fs';
import { parseProxy, startRelay, lookupGeo } from '../src/core/proxy.ts';
const line = readFileSync(process.argv[2]!, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? '';
const base = parseProxy(line);
if (base.username === 'TEN' || !base.username) { console.log('File vẫn là mẫu, chưa có tên đăng nhập'); process.exit(1); }
const clean = (s: string) => [base.username, base.password].filter((x) => x.length > 2).reduce((a, x) => a.split(x).join('***'), s);
console.log(`loại ${base.kind}, tên dài ${base.username.length} ký tự, mật khẩu dài ${base.password.length} ký tự`);
const hosts = [base.host, ...process.argv.slice(3)];
await Promise.all(hosts.map(async (host) => {
  let relay;
  try {
    relay = await startRelay({ ...base, host });
    const g = await lookupGeo(relay.port, undefined, 15_000);
    console.log(`ĐẠT  ${host}  IP ${g.ip}  ${g.country}  ${g.timezone}  ${g.ms} ms`);
  } catch (e) { console.log(`LỖI  ${host}  ${clean(String((e as Error).message ?? e)).slice(0, 160)}`); }
  finally { await relay?.close().catch(() => {}); }
}));
process.exit(0);
