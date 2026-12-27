// Thử sửa hai điểm lệch với Chrome thật: hrefTranslate (dịch vụ dịch) và Widevine. node tests/lab/surface-fix.ts
import { spawn } from 'node:child_process'; import { cpSync, symlinkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { chromium } from 'playwright-core'; import { site } from '../helpers.ts'; const W = await site(), URL0 = W.url + '/';
const exe = resolve('.data/engines/159.0.8154.112/chrome.exe'), wv = 'C:/Program Files/Google/Chrome/Application/159.0.8154.113/WidevineCdm', sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function run(name: string, port: number, fix: boolean, where: 'none' | 'userdata' | 'hint') { const ud = mkdtempSync(resolve('.data/test/fix-')); mkdirSync(join(ud, 'Default'), { recursive: true });
  if (fix) writeFileSync(join(ud, 'Default', 'Preferences'), JSON.stringify({ translate: { enabled: true } }));
  const ver = JSON.parse(readFileSync(join(wv, 'manifest.json'), 'utf8')).version;
  if (where !== 'none') cpSync(wv, join(ud, 'WidevineCdm', ver), { recursive: true });
  if (where === 'hint') { rmSync(join(ud, 'WidevineCdm'), { recursive: true }); mkdirSync(join(ud, 'WidevineCdm')); symlinkSync(wv, join(ud, 'WidevineCdm', ver), 'junction'); }
  const c = spawn(exe, [`--user-data-dir=${ud}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--fingerprint=1234', '--fingerprint-platform=windows', '--fingerprint-brand=Chrome', URL0], { stdio: 'ignore', env: fix ? { ...process.env, GOOGLE_API_KEY: 'x' } : process.env });
  try { await sleep(9000); const b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`), pg = b.contexts()[0]!.pages().find((x) => x.url().startsWith(URL0)) ?? b.contexts()[0]!.pages()[0]!; if (!pg.url().startsWith(URL0)) await pg.goto(URL0);
    const r = await pg.evaluate(async () => { const q = (k: string) => (navigator as any).requestMediaKeySystemAccess(k, [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => 'có', (e: any) => e.name);
      return { hrefTranslate: 'hrefTranslate' in HTMLAnchorElement.prototype, widevine: await q('com.widevine.alpha'), url: location.href }; });
    console.log(name.padEnd(26), JSON.stringify(r)); const s = await b.newBrowserCDPSession(); await s.send('Browser.close').catch(() => {}); } catch (e) { console.log(name, 'LỖI', (e as Error).message.slice(0, 200)); }
  finally { await sleep(2500); c.kill(); for (let i = 0; i < 20; i++) try { rmSync(ud, { recursive: true, force: true }); break; } catch { await sleep(400); } } }
await Promise.all([run('gốc', 47821, false, 'none'), run('dịch + wv trong hồ sơ', 47822, true, 'userdata'), run('dịch + wv có file chỉ', 47823, true, 'hint')]); W.close(); process.exit(0);
