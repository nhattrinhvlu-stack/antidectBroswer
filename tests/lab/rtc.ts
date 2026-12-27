// So ứng viên ICE của lõi mình (không proxy) với Chrome thật. Địa chỉ được che, chỉ in loại và họ địa chỉ.
// node tests/lab/rtc.ts <minh|chrome>
import { spawn } from 'node:child_process'; import { mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { resolve } from 'node:path'; import { chromium } from 'playwright-core';
import { tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts';
const who = process.argv[2] ?? 'minh', sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const probe = async () => { const out: string[] = [];
  for (const urls of [['stun:stun.l.google.com:19302'], ['stun:stun.cloudflare.com:3478'], ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302']]) {
    const pc = new RTCPeerConnection({ iceServers: [{ urls }] }); pc.createDataChannel('x'); const got: string[] = [];
    pc.onicecandidate = (e) => { if (e.candidate) { const c = e.candidate, a = c.address ?? ''; got.push(`${c.type}/${c.protocol}/${a.endsWith('.local') ? 'mdns' : a.includes(':') ? 'v6' : a ? 'v4' : 'none'}`); } };
    const errs: string[] = []; (pc as any).onicecandidateerror = (e: any) => errs.push(`${e.errorCode}:${String(e.url).slice(0, 30)}:${String(e.address).includes(':') ? 'v6' : 'v4'}`);
    await pc.setLocalDescription(await pc.createOffer()); await new Promise<void>((r) => { pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); setTimeout(r, 12000); });
    out.push(urls[0] + ' → ' + got.sort().join(' ') + (errs.length ? '  LỖI ' + errs.join(' ') : '')); pc.close(); }
  const fam = async (u: string) => { try { const t = (await (await fetch(u)).text()).trim(); return t.includes(':') ? 'v6' : 'v4'; } catch { return 'lỗi'; } };
  out.push('web ip: ' + await fam('https://api64.ipify.org') + ' | chỉ v4: ' + await fam('https://api.ipify.org') + ' | chỉ v6: ' + await fam('https://api6.ipify.org')); return out; };
async function run(ws: string) { const b = await chromium.connectOverCDP(ws), page = await b.contexts()[0]!.newPage(); await page.goto('https://api.ipify.org'); if (process.env.PROXY) { const cl = await (await b.newBrowserCDPSession()).send('Browser.getBrowserCommandLine').catch(() => null) as any; console.log('  cờ webrtc:', String((cl?.arguments ?? []).find((a: string) => a.startsWith('--fingerprint-webrtc')) ?? '?').replace(/\d+\.\d+\.\d+\.\d+/, '<ipv4>')); } console.log(who + '\n  ' + (await page.evaluate(probe)).join('\n  ')); return b; }
if (who === 'minh') { const t = tempService(GEO_URLS); try { const px = process.env.PROXY ? t.svc.importProxies(readFileSync(process.env.PROXY, 'utf8').split(/\r?\n/)[0]!).ids[0] : undefined; const p = t.svc.store.createProfile({ name: 'R', proxyId: px, engine: t.svc.defaultEngine() }), r = await t.svc.start(p.id, { automation: true }); await run(r.wsEndpoint!); } finally { await t.dispose(); } }
else { const ud = mkdtempSync(resolve('.data/test/chrome-')); spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [`--user-data-dir=${ud}`, '--remote-debugging-port=47890', '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  await sleep(4000); const b = await run('http://127.0.0.1:47890'); try { await (await b.newBrowserCDPSession()).send('Browser.close'); } catch {} await sleep(2500); try { rmSync(ud, { recursive: true, force: true }); } catch {} }
process.exit(0);
