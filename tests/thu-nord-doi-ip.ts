// Thử thật: lưu đăng nhập Nord từ file, đổi IP một hồ sơ nháp qua vài nước, mở hồ sơ xem trang web thấy gì. Không in đăng nhập. node tests/thu-nord-doi-ip.ts <file> BR BR JP
import { readFileSync } from 'node:fs';
import { parseProxy, GEO_URLS } from '../src/core/proxy.ts'; import { attach, tempService } from './helpers.ts';
const base = parseProxy(readFileSync(process.argv[2]!, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)!), clean = (s: string) => [base.username, base.password].reduce((a, x) => a.split(x).join('***'), s);
const t = tempService(GEO_URLS);
try {
  console.log('số nước:', (await t.svc.nordCountries()).length);
  const [p] = t.svc.create({ name: 'Nháp đổi IP' }); await t.svc.nordSwitch(p!.id, 'US').then(() => console.log('SAI: chưa lưu đăng nhập mà vẫn đổi được'), (e) => console.log('chưa lưu đăng nhập →', e.message));
  t.svc.addNord(base.username, base.password); let last = '';
  for (const code of process.argv.slice(3)) {
    try { const r = await t.svc.nordSwitch(p!.id, code, 'en-US'); console.log(`đổi sang ${code}: ${r.host}  IP ${r.geo.ip} ${r.geo.country} ${r.geo.timezone} ${r.geo.ms} ms`, r.geo.ip === last ? '(TRÙNG IP cũ)' : ''); last = r.geo.ip; } catch (e) { console.log(`đổi sang ${code}: LỖI ${clean(String((e as Error).message))}`); }
    await new Promise((ok) => setTimeout(ok, 4000));
  }
  console.log('proxy còn lại do đổi IP tạo:', t.svc.store.proxies().filter((x) => x.host.endsWith('.proxy.nordvpn.com')).length, '| ngôn ngữ hồ sơ:', t.svc.store.profile(p!.id).language);
  const run = await t.svc.start(p!.id, { automation: true }), { b, page } = await attach(run.wsEndpoint!);
  const seen = await page.goto('https://api.ipify.org/?format=json', { timeout: 30000 }).then(async () => JSON.parse(await page.innerText('body')).ip).catch((e) => 'lỗi ' + String(e.message).slice(0, 80));
  console.log('trang web thấy IP:', seen, seen === last ? '(khớp)' : '(KHÁC)', await page.evaluate(() => ({ lang: navigator.language, langs: navigator.languages.join(','), tz: Intl.DateTimeFormat().resolvedOptions().timeZone })));
  const r = await page.goto('https://www.wikipedia.org/', { waitUntil: 'domcontentloaded', timeout: 30000 }).then((x) => x?.status(), (e) => String(e.message).slice(0, 60)); console.log('wikipedia:', r);
  await b.close();
} catch (e) { console.log('LỖI', clean(String((e as Error).message)).slice(0, 200)); } finally { await t.svc.stopAll().catch(() => {}); await t.dispose(); }
process.exit(0);
