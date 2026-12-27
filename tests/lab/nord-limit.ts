// Sau khi chạm giới hạn kết nối, bao lâu thì Nord nhận máy chủ mới. node tests/lab/nord-limit.ts <file đăng nhập> [phút tối đa=8]
import { readFileSync } from 'node:fs'; import { GEO_URLS, lookupGeo, parseProxy, startRelay } from '../../src/core/proxy.ts';
const [file, mins = '8'] = process.argv.slice(2), base = parseProxy(readFileSync(file!, 'utf8').split(/\r?\n/).find((l) => l.trim())!.trim(), 'socks5') as any;
const all = (await (await fetch('https://api.nordvpn.com/v1/servers/recommendations?filters[country_id]=228&filters[servers_technologies][identifier]=proxy_ssl&limit=100')).json() as any[]).map((s) => s.hostname.replace(/\.nordvpn\.com$/, '.proxy.nordvpn.com')).reverse();
const t0 = Date.now(); let ok = 0;
for (let i = 0; Date.now() - t0 < Number(mins) * 6e4 && ok < 3; i++) { const host = all[i]!, relay = await startRelay({ kind: 'https', host, port: 89, username: base.username, password: base.password } as any); let res = ''; try { res = 'ĐƯỢC ' + (await lookupGeo(relay.port, GEO_URLS)).ip; ok++; } catch (e) { res = 'từ chối: ' + String((e as Error).message).slice(0, 50); } finally { await relay.close(); } console.log(`${Math.round((Date.now() - t0) / 1000)}s`, host, res); if (!res.startsWith('ĐƯỢC')) await new Promise((r) => setTimeout(r, 30000)); }
process.exit(0);
