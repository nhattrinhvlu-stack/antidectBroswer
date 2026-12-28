// So hai kiểu WebRTC trên anti.bot qua cùng một máy chủ Nord: khai IP của proxy (mặc định) và không khai IP công khai nào. node tests/lab/antibot-rtc.ts <file đăng nhập> [nước=US] [giây chờ=80] [kiểu=ip,proxy]
import { readFileSync, writeFileSync } from 'node:fs'; import { GEO_URLS, parseProxy } from '../../src/core/proxy.ts'; import { tempService } from '../helpers.ts';
const [file, code = 'US', secs = '80', modes = 'ip,proxy'] = process.argv.slice(2), login = parseProxy(readFileSync(file!, 'utf8').split(/\r?\n/).find((l) => l.trim())!.trim(), 'socks5') as any, t = tempService(GEO_URLS);
try { t.svc.addNord(login.username, login.password); await t.svc.createNord({ name: 'RTC', language: 'en-US', startUrl: 'https://anti.bot/' }, 1, code); const p = t.svc.store.profiles()[0]!;
  for (const mode of modes.split(',')) { t.svc.setRtcIp(mode === 'ip');
    const run = await t.svc.start(p.id, { automation: true }); await new Promise((r) => setTimeout(r, Number(secs) * 1000)); // chưa nối CDP trong lúc trang đang chấm
    // Đọc bằng CDP thô, không bật Runtime.enable: Playwright bật nó và trang đang chấm trực tiếp sẽ ghi là trình duyệt tự động.
    const text: string = await new Promise((ok, fail) => { const ws = new WebSocket(run.wsEndpoint!); let n = 0; const send = (method: string, params: any = {}, sessionId?: string) => ws.send(JSON.stringify({ id: ++n, method, params, sessionId })); setTimeout(() => fail(new Error('CDP quá giờ')), 20000);
      ws.onopen = () => send('Target.getTargets'); ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id === 1) send('Target.attachToTarget', { targetId: m.result.targetInfos.find((x: any) => x.type === 'page' && x.url.includes('anti.bot')).targetId, flatten: true }); else if (m.id === 2) send('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true }, m.result.sessionId); else if (m.id === 3) { ws.close(); ok(m.result.result.value); } }; });
    writeFileSync(`.data/antibot-rtc-${mode}.txt`, text, 'utf8');
    const L = text.split('\n').map((x) => x.trim()).filter(Boolean), after = (k: string, n = 3) => { const i = L.findIndex((x) => x === k); return i < 0 ? '-' : L.slice(i + 1, i + 1 + n).join(' / '); };
    console.log(JSON.stringify({ mode, risk: after('SESSION RISK', 2), antidetect: after('Antidetect', 3), webrtc: after('WebRTC Consistency', 3), udpTcp: after('UDP ↔ TCP Egress', 3), origin: after('Network Origin', 3), vpn: after('VPN / Proxy', 3), proto: after('Protocol Integrity', 3), surface: after('Browser Surface', 3), integrity: after('Fingerprint Integrity', 2), automation: after('Automation', 2), found: after('What we found', 6), rtcAddr: after('WebRTC address', 1) }, null, 1).replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.(\d{1,3})\b/g, 'x.x.x.$1'));
    await t.svc.stop(p.id); await new Promise((r) => setTimeout(r, 8000)); }
} finally { await t.dispose(); }
process.exit(0);
