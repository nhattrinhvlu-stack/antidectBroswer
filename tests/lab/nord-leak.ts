// Hồ sơ nháp qua NordVPN: trang web có thấy IP nhà không (HTTP v4/v6, WebRTC, DNS) và IP Nord bị xếp loại gì. Không in đăng nhập, IP nhà chỉ in dạng che. node tests/lab/nord-leak.ts <file nord>
import { readFileSync } from 'node:fs'; import { networkInterfaces } from 'node:os';
import { parseProxy, proxyUrl, GEO_URLS } from '../../src/core/proxy.ts'; import { attach, tempService } from '../helpers.ts';
const base = parseProxy(readFileSync(process.argv[2]!, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)!);
const get = (u: string) => fetch(u, { signal: AbortSignal.timeout(10000) }).then((r) => r.text()).then((s) => s.trim()).catch(() => '');
const home4 = await get('https://api.ipify.org'), home6 = await get('https://api6.ipify.org'), lan = Object.values(networkInterfaces()).flat().filter((a) => a && !a.internal).map((a) => a!.address);
const mask = (ip: string) => ip.includes(':') ? ip.split(':').slice(0, 2).join(':') + ':…' : ip.split('.').slice(0, 2).join('.') + '.x.x';
const mine = [home4, home6, ...lan].filter(Boolean), leak = (s: string) => mine.filter((ip) => s.includes(ip)).map(mask);
console.log('IP nhà:', home4 ? mask(home4) : '(không có v4)', home6 ? mask(home6) : '(không có v6)', '| địa chỉ trong máy:', lan.length);
const t = tempService(GEO_URLS);
try {
  const { ids } = t.svc.importProxies(proxyUrl({ ...base, host: (process.argv[3] ?? 'new-york.us') + '.socks.nordhold.net' }), 'socks5'), p = t.svc.create({ name: 'Nháp Nord', proxyId: ids[0]! })[0]!;
  const run = await t.svc.start(p.id, { automation: true }), { b, page } = await attach(run.wsEndpoint!); console.log('app báo:', run.geo && `${run.geo.ip} ${run.geo.country}`, '| cảnh báo:', run.warnings.length ? run.warnings : 'không');
  const body = (u: string) => page.goto(u, { timeout: 30000 }).then(() => page.innerText('body')).catch((e) => 'lỗi ' + String(e.message).split('\n')[0]!.slice(0, 70));
  const v4 = await body('https://api.ipify.org'), v6 = await body('https://api6.ipify.org'), v64 = ''; await page.waitForTimeout(1500);
  console.log('HTTP v4:', v4, leak(v4).length ? 'LỘ' : 'không lộ', '| v6:', v6.slice(0, 60), leak(v6).length ? 'LỘ' : 'không lộ', '| v4/v6 tự chọn:', v64.slice(0, 45), leak(v64).length ? 'LỘ' : 'không lộ');
  await page.goto('https://example.com/', { timeout: 30000 }).catch(() => page.goto('https://example.com/', { timeout: 30000 }));
  const rtc: string[] = await page.evaluate(() => new Promise<string[]>((ok) => { const out: string[] = [], pc = new RTCPeerConnection({ iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] }); pc.createDataChannel('x'); pc.onicecandidate = (e) => { if (e.candidate) out.push(e.candidate.candidate); else ok(out); }; pc.createOffer().then((o) => pc.setLocalDescription(o)); setTimeout(() => ok(out), 8000); }));
  console.log('WebRTC: ' + rtc.length + ' ứng viên;', rtc.map((c) => c.split(' ').slice(4, 8).join(' ').replace(/[0-9a-f-]{36}\.local/, 'xxx.local')).join(' | ') || '(trống)', '=>', leak(rtc.join(' ')).length ? 'LỘ ' + leak(rtc.join(' ')) : 'không lộ IP nhà hay IP trong máy');
  const id = (await body('https://bash.ws/id')).trim(); if (/^[0-9a-f]{6,}$/.test(id)) { await page.evaluate((id) => Promise.all(Array.from({ length: 10 }, (_, i) => fetch(`https://${i + 1}.${id}.bash.ws/`, { mode: 'no-cors' }).catch(() => 0))), id);
    const dns = JSON.parse(await body(`https://bash.ws/dnsleak/test/${id}?json`)); const srv = dns.filter((d: any) => d.type === 'dns'); console.log('DNS: ' + srv.length + ' máy phân giải;', srv.map((d: any) => `${d.country_name} / ${d.asn}`).join(' | '), '=>', leak(JSON.stringify(dns)).length ? 'LỘ IP nhà' : 'không có IP nhà'); } else console.log('DNS: không đo được', id.slice(0, 60));
  const rep = await body('https://api.ipapi.is/?q=' + v4.trim()); try { const j = JSON.parse(rep); console.log('Xếp loại IP Nord (ipapi.is):', JSON.stringify({ datacenter: j.is_datacenter, vpn: j.is_vpn, proxy: j.is_proxy, abuser: j.is_abuser, company: j.company?.name, type: j.company?.type, asn: j.asn?.org, asnType: j.asn?.type, vpnService: j.vpn?.service, country: j.location?.country })); } catch { console.log('ipapi.is:', rep.slice(0, 200)); }
  const rep2 = await body('http://ip-api.com/json/?fields=status,country,isp,org,as,proxy,hosting,mobile,query'); console.log('Xếp loại IP Nord (ip-api.com):', rep2.replace(/\s+/g, ' ').slice(0, 300));
  await b.close();
} finally { await t.svc.stopAll().catch(() => {}); await t.dispose(); }
process.exit(0);
