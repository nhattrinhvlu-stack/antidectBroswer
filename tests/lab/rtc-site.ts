// Ghi lại cấu hình RTCPeerConnection mà một trang kiểm tra dùng, và ứng viên nó nhận được (địa chỉ được che).
// [PROXY=<file>] node tests/lab/rtc-site.ts <url> [giây]
import { readFileSync } from 'node:fs'; import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts';
const url = process.argv[2]!, secs = Number(process.argv[3] ?? 40), t = tempService(GEO_URLS);
try { const px = process.env.PROXY ? t.svc.importProxies(readFileSync(process.env.PROXY, 'utf8').split(/\r?\n/)[0]!).ids[0] : undefined;
  const p = t.svc.store.createProfile({ name: 'R', proxyId: px, engine: t.svc.defaultEngine() }), r = await t.svc.start(p.id, { automation: true });
  const b = await chromium.connectOverCDP(r.wsEndpoint!), ctx = b.contexts()[0]!;
  await ctx.addInitScript(`window.__hide=${JSON.stringify(process.env.HIDE ?? '')};window.__n6=0`); await ctx.addInitScript(() => { const O = RTCPeerConnection, log: string[] = ((window as any).__rtc = []);
    (window as any).RTCPeerConnection = function (cfg: any, ...a: any[]) { log.push('cfg ' + JSON.stringify(cfg, (k, v) => (k === 'credential' || k === 'username' ? '***' : v))); const pc = new O(cfg, ...a);
      pc.addEventListener('icecandidate', (e: any) => { if (e.candidate) { const c = e.candidate, ad = c.address ?? ''; if ((window as any).__hide.includes('v6host') && c.type === 'host' && (window as any).__n6++ % 2) { e.stopImmediatePropagation(); return; } if (c.type === 'srflx') ((window as any).__ip ??= []).push(ad); log.push(`cand ${c.type}/${c.protocol}/${ad.endsWith('.local') ? 'mdns' : ad.includes(':') ? 'v6' : ad ? 'v4' : 'none'}`); } else log.push('cand hết'); });
      pc.addEventListener('icecandidateerror', (e: any) => { log.push(`err ${e.errorCode} ${e.url} ${e.errorText}`); if ((window as any).__hide.includes('err')) e.stopImmediatePropagation(); }); return pc; } as any; (window as any).RTCPeerConnection.prototype = O.prototype; });
  const page = await ctx.newPage(); await page.goto(url, { waitUntil: 'domcontentloaded' }); await new Promise((r) => setTimeout(r, secs * 1000));
  for (const f of page.frames()) { const l = await f.evaluate(() => (window as any).__rtc ?? []).catch(() => []); if (l.length) console.log(new URL(f.url()).host + '\n  ' + l.join('\n  ')); }
  const rows: string[] = await page.evaluate(() => { const l = document.body.innerText.split('\n'), i = l.indexOf('WebRTC leak Test'); return i < 0 ? [] : l.slice(i + 1, i + 9); }), ips: string[] = await page.evaluate(() => (window as any).__ip ?? []);
  const web = (rows.find((x) => /^[0-9a-f:.]+\(/.test(x)) ?? '').replace(/\(.*/, ''); console.log('hàng WebRTC:', rows.map((x) => x.replace(/^[0-9a-f:.]+\(/, '<ip>(')).join('|')); console.log('srflx trùng IP web:', ips.length ? ips.every((x) => x === web) : 'không có srflx');
} finally { await t.dispose(); } process.exit(0);
