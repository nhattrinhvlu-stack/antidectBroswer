// Mỗi máy chủ proxy NordVPN có ra cùng một IP ở mọi lần nối không, và hai máy chủ có chung IP không. node tests/lab/nord-stable.ts <file đăng nhập> [mã nước=US] [số máy chủ=8] [số lượt=3] [giây nghỉ=20]
import { readFileSync } from 'node:fs'; import { GEO_URLS, lookupGeo, parseProxy, startRelay } from '../../src/core/proxy.ts';
const [file, code = 'US', nHosts = '8', rounds = '3', gap = '20'] = process.argv.slice(2), base = parseProxy(readFileSync(file!, 'utf8').split(/\r?\n/).find((l) => l.trim())!.trim(), 'socks5') as any;
const j = async (p: string) => (await fetch('https://api.nordvpn.com/v1' + p, { signal: AbortSignal.timeout(15000) })).json() as Promise<any[]>;
const c = (await j('/servers/countries')).find((x) => x.code === code.toUpperCase()); if (!c) throw new Error('không có nước ' + code);
const all = (await j(`/servers/recommendations?filters[country_id]=${c.id}&filters[servers_technologies][identifier]=proxy_ssl&limit=100`)).filter((s) => s.status === 'online'); console.log(c.name, ': API trả', all.length, 'máy chủ; IP "station" khác nhau:', new Set(all.map((s) => s.station)).size, '; thành phố:', [...new Set(all.map((s) => s.locations?.[0]?.country?.city?.name))].join(', '));
const hosts = all.slice(0, Number(nHosts)), seen = new Map<string, string[]>();
for (let r = 0; r < Number(rounds); r++) { if (r) await new Promise((ok) => setTimeout(ok, Number(gap) * 1000));
  await Promise.all(hosts.map(async (s) => { const host = (s.hostname as string).replace(/\.nordvpn\.com$/, '.proxy.nordvpn.com'), relay = await startRelay({ kind: 'https', host, port: 89, username: base.username, password: base.password } as any); let ip = 'LỖI'; try { ip = (await lookupGeo(relay.port, GEO_URLS)).ip; } catch (e) { ip = 'LỖI ' + String((e as Error).message).slice(0, 40); } finally { await relay.close(); } seen.set(s.hostname, [...(seen.get(s.hostname) ?? []), ip]); })); }
let stable = 0, sameAsStation = 0; const ips = new Map<string, string[]>();
for (const s of hosts) { const got = seen.get(s.hostname)!, one = new Set(got).size === 1 && !got[0]!.startsWith('LỖI'); if (one) { stable++; ips.set(got[0]!, [...(ips.get(got[0]!) ?? []), s.hostname]); if (got[0] === s.station) sameAsStation++; } console.log(' ', s.hostname.padEnd(22), 'station', String(s.station).padEnd(16), '->', got.join(' | '), one ? '' : '  <-- KHÔNG ỔN ĐỊNH'); }
console.log(`ổn định: ${stable}/${hosts.length}; IP ra trùng IP "station" của API: ${sameAsStation}/${stable}; IP bị hai máy chủ dùng chung: ${[...ips.values()].filter((v) => v.length > 1).length}`);
process.exit(0);
