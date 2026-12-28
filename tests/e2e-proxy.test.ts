import assert from 'node:assert/strict'; import { createSocket } from 'node:dgram'; import { networkInterfaces } from 'node:os'; import { test } from 'node:test'; import { attach, httpProxy, site, socksProxy, tempService } from './helpers.ts';
const RTC = `(async(urls)=>{const s=[],p=new RTCPeerConnection({iceServers:[{urls}]});p.createDataChannel('x');p.onicecandidate=e=>e.candidate&&s.push(e.candidate.candidate);await p.setLocalDescription(await p.createOffer());await new Promise(r=>setTimeout(r,3500));const st=[...(await p.getStats()).values()];return {s,sdp:p.localDescription.sdp,stats:JSON.stringify(st)}})`;
/** Hai đầu trong cùng một trang: gọi video nội bộ vẫn phải nối được. */
const LOOP = `(async()=>{const a=new RTCPeerConnection(),b=new RTCPeerConnection(),qa=[],qb=[];let ready=false;a.onicecandidate=e=>ready?b.addIceCandidate(e.candidate):qb.push(e.candidate);b.onicecandidate=e=>ready?a.addIceCandidate(e.candidate):qa.push(e.candidate);const c=a.createDataChannel('x'),got=new Promise(r=>b.ondatachannel=e=>e.channel.onmessage=m=>r(m.data));c.onopen=()=>c.send('chào');await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription);await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);ready=true;qa.forEach(x=>a.addIceCandidate(x));qb.forEach(x=>b.addIceCandidate(x));return Promise.race([got,new Promise(r=>setTimeout(()=>r('hết giờ '+a.iceConnectionState),9000))])})()`;
/** Máy chủ STUN thật trên địa chỉ LAN của máy: nhận được gói nào là lộ. */
const lanIps = Object.values(networkInterfaces()).flat().filter((x) => x && !x.internal).map((x) => x!.address.split('%')[0]!);
for (const kind of ['http', 'socks5'] as const) test(`proxy ${kind} có mật khẩu: đi qua proxy, ngắt thì chặn`, async () => {
  const web = await site(), px = kind === 'http' ? await httpProxy(web.port) : await socksProxy(web.port), t = tempService([kind === 'http' ? 'http://geo.test/geo' : 'http://geo.test/geo']);
  try {
    const [id] = t.svc.importProxies(kind === 'http' ? `127.0.0.1:${px.port}:u:p@:s/s` : `socks5://su:sp@127.0.0.1:${px.port}`).ids, p = t.svc.create({ name: 'P', proxyId: id! })[0]!, rtcIp = kind === 'http'; /* http: kiểu cũ khai IP proxy; socks5: mặc định không khai IP */ t.svc.setRtcIp(rtcIp);
    const r = await t.svc.start(p.id, { automation: true }); assert.equal(r.geo?.country, 'US'); assert.ok(px.seen.includes('geo.test'), 'tra IP phải đi qua proxy'); const { b, page } = await attach(r.wsEndpoint!);
    await page.goto('http://only-proxy.test/probe'); assert.equal(await page.title(), 'ok'); assert.ok(px.seen.includes('only-proxy.test'), 'tên miền phải do proxy phân giải');
    assert.equal(await page.evaluate('Intl.DateTimeFormat().resolvedOptions().timeZone'), 'America/New_York'); assert.equal(await page.evaluate('navigator.language'), 'en-US');
    // Máy chủ STUN giả trên loopback và tên miền ngoài: không được có gói UDP nào, cũng không tra DNS ngoài proxy
    const udp = createSocket('udp4'); let packets = 0; udp.on('message', () => packets++); await new Promise<void>((r) => udp.bind(0, '127.0.0.1', r));
    const rtc: any = await page.evaluate(`${RTC}(['stun:stun.l.google.com:19302','stun:127.0.0.1:${udp.address().port}'])`); udp.close(); assert.equal(packets, 0, 'không được gửi UDP');
    assert.ok(rtc.s.some((c: string) => /\.local \d+ typ host/.test(c)), 'phải có ứng viên host dạng mDNS như Chrome'); assert.equal(rtc.s.filter((c: string) => c.includes('typ host')).length, 1, 'sau proxy IPv4 chỉ được có một ứng viên host (không mở ổ cắm IPv6)'); const srflx = rtc.s.filter((c: string) => c.includes('typ srflx')); if (rtcIp) assert.ok(srflx.length > 0 && srflx.every((c: string) => c.includes(' 203.0.113.7 ')), 'srflx phải là IP proxy'); else { assert.equal(srflx.length, 0, 'mặc định không khai IP công khai nào'); assert.ok(!JSON.stringify(rtc).includes('203.0.113.7'), 'mặc định không khai IP proxy'); }
    const all = JSON.stringify(rtc); for (const ip of lanIps) assert.ok(!all.includes(ip), 'lộ địa chỉ thật của máy'); assert.deepEqual([...new Set(all.match(/\b\d+\.\d+\.\d+\.\d+\b/g))].filter((x) => !['0.0.0.0', '127.0.0.1', '203.0.113.7'].includes(x)), [], 'có IP lạ');
    assert.equal(await page.evaluate(LOOP), 'chào', 'WebRTC trong cùng trang phải nối được');
    await px.close(); const n = web.hits.length;
    for (const u of ['http://only-proxy.test/sau-khi-ngat', 'http://example.com/', 'https://example.com/']) await assert.rejects(page.goto(u, { timeout: 8000 }).then((x) => { if (x && x.status() >= 500) throw new Error('proxy ' + x.status()); return x; }), /./, u); assert.equal(web.hits.length, n);
    await b.close(); await t.svc.stop(p.id); await assert.rejects(t.svc.start(p.id), /Proxy không dùng được/); assert.deepEqual(t.svc.states(), {});
  } finally { await px.close(); web.close(); await t.dispose(); }
});
test('sai mật khẩu proxy thì không mở', async () => { const web = await site(), px = await httpProxy(web.port), t = tempService(['http://geo.test/geo']); try { const [id] = t.svc.importProxies(`127.0.0.1:${px.port}:u:sai`).ids, p = t.svc.create({ proxyId: id })[0]!; await assert.rejects(t.svc.start(p.id), /Proxy không dùng được/); assert.equal(web.hits.length, 0); } finally { await px.close(); web.close(); await t.dispose(); } });

test('KiotProxy: hồ sơ đang mở, IP sắp hết hạn thì app tự lấy proxy mới và trang đi qua proxy mới', async () => {
  const { createServer } = await import('node:http'), web = await site(), a = await socksProxy(web.port), b2 = await socksProxy(web.port), t = tempService(['http://geo.test/geo']), calls: string[] = [];
  const data = (px: { port: number }, life: number) => ({ host: '127.0.0.1', socks5Port: px.port, proxyUser: 'su', proxyPass: 'sp', realIpAddress: '127.0.0.1', expirationAt: Date.now() + life, nextRequestAt: Date.now() });
  const first = data(a, 70_000), api = createServer((q, r) => { const which = new URL(q.url!, 'http://x').pathname.split('/').pop()!; calls.push(which); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ success: true, data: which === 'new' ? data(b2, 1800_000) : first })); }); await new Promise<void>((ok) => api.listen(0, '127.0.0.1', ok));
  try {
    t.svc.kiotApi = `http://127.0.0.1:${(api.address() as any).port}`; await t.svc.createKiot({ name: 'K' }, 'Kgoodkey0123456789abcdef'); const p = t.svc.store.profiles()[0]!;
    const r = await t.svc.start(p.id, { automation: true }); assert.deepEqual(calls, ['current'], 'IP còn sống thì lúc mở không hỏi lại API'); assert.ok(r.warnings.some((w) => /KiotProxy/.test(w)));
    const { b, page } = await attach(r.wsEndpoint!); await page.goto('http://only-proxy.test/probe'); assert.equal(await page.title(), 'ok'); assert.ok(a.seen.includes('only-proxy.test')); assert.ok(!b2.seen.includes('only-proxy.test'));
    for (let i = 0; i < 70 && !calls.includes('new'); i++) await new Promise((ok) => setTimeout(ok, 1000)); assert.ok(calls.includes('new'), 'trước lúc hết hạn app phải xin proxy mới'); await new Promise((ok) => setTimeout(ok, 1500));
    const before = a.seen.length; await page.goto('http://only-proxy.test/probe?2'); assert.equal(await page.title(), 'ok'); assert.ok(b2.seen.includes('only-proxy.test'), 'trang phải đi qua proxy mới'); assert.equal(a.seen.length, before, 'không còn gì đi qua proxy cũ');
    assert.equal(t.svc.store.proxyWithSecret(t.svc.store.profile(p.id).proxyId!).port, b2.port, 'proxy lưu lại phải là proxy mới');
    await b.close(); await t.svc.stop(p.id);
  } finally { api.close(); await t.dispose(); a.close(); b2.close(); web.close(); }
});

test('KiotProxy có UDP: WebRTC đi UDP thật qua proxy, srflx là địa chỉ máy chủ STUN trả về, không gói nào đi thẳng', async () => {
  const { createServer } = await import('node:http'), web = await site(), a = await socksProxy(web.port), t = tempService(['http://geo.test/geo']);
  const api = createServer((q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ success: true, data: { host: '127.0.0.1', socks5Port: a.port, proxyUser: 'su', proxyPass: 'sp', realIpAddress: '198.51.100.77', expirationAt: Date.now() + 1800_000, nextRequestAt: Date.now(), udp: new URL(q.url!, 'http://x').searchParams.get('udp') === 'true' } })); }); await new Promise<void>((ok) => api.listen(0, '127.0.0.1', ok));
  try {
    t.svc.kiotApi = `http://127.0.0.1:${(api.address() as any).port}`; await t.svc.createKiot({ name: 'K' }, 'Kgoodkey0123456789abcdef'); const p = t.svc.store.profiles()[0]!, r = await t.svc.start(p.id, { automation: true }), { b, page } = await attach(r.wsEndpoint!);
    await page.goto('http://only-proxy.test/probe'); const udp = createSocket('udp4'); let direct = 0; udp.on('message', () => direct++); await new Promise<void>((ok) => udp.bind(0, '127.0.0.1', ok));
    const rtc: any = await page.evaluate(`${RTC}(['stun:stun.l.google.com:19302','stun:127.0.0.1:${udp.address().port}'])`); udp.close();
    const srflx = rtc.s.filter((c: string) => c.includes('typ srflx')); assert.ok(srflx.length > 0, 'phải có ứng viên srflx: ' + JSON.stringify(rtc.s)); assert.ok(srflx.every((c: string) => c.includes(' 198.51.100.77 45000 ')), 'srflx phải là địa chỉ máy chủ STUN thấy qua proxy: ' + srflx.join(' | '));
    assert.ok(a.udpSeen.includes('stun.l.google.com:19302'), 'tên máy chủ STUN phải tới proxy để proxy phân giải: ' + a.udpSeen.join(',')); assert.equal(direct, 0, 'không gói UDP nào được đi thẳng, kể cả tới máy này');
    assert.equal(rtc.s.filter((c: string) => c.includes('typ host')).length, 1); const all = JSON.stringify(rtc); for (const ip of lanIps) assert.ok(!all.includes(ip), 'lộ địa chỉ thật của máy');
    assert.equal(await page.evaluate(LOOP), 'chào', 'WebRTC trong cùng trang vẫn phải nối được');
    await b.close(); await t.svc.stop(p.id);
  } finally { api.close(); await t.dispose(); a.close(); web.close(); }
});
