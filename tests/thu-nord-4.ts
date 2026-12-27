// Mở 4 hồ sơ nháp cùng lúc, mỗi hồ sơ một máy chủ SOCKS5 lấy đăng nhập từ file; không in đăng nhập. node tests/thu-nord-4.ts <file> <thư mục ảnh>
import { readFileSync } from 'node:fs';
import { parseProxy, proxyUrl, GEO_URLS } from '../src/core/proxy.ts'; import { attach, tempService } from './helpers.ts';
const base = parseProxy(readFileSync(process.argv[2]!, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((s) => s.trim()).find(Boolean)!);
const clean = (s: string) => [base.username, base.password].reduce((a, x) => a.split(x).join('***'), s);
const cities = ['new-york.us', 'los-angeles.us', 'amsterdam.nl', 'stockholm.se'], t = tempService(GEO_URLS);
const pages = ['https://vi.wikipedia.org/wiki/Internet', 'https://www.bing.com/', 'https://github.com/', 'https://www.mozilla.org/', 'https://en.wikipedia.org/wiki/Web_browser', 'https://duckduckgo.com/'];
try {
  const { ids, errors } = t.svc.importProxies(cities.map((c) => proxyUrl({ ...base, host: `${c}.socks.nordhold.net` })).join('\n'), 'socks5'); if (errors.length) throw new Error(clean(errors.join('; ')));
  const profs = cities.map((c, i) => t.svc.create({ name: `Nháp ${c}`, proxyId: ids[i]! })[0]!);
  const t0 = Date.now();
  const out = await Promise.all(profs.map(async (p, i) => {
    const r: any = { city: cities[i], ok: 0, fail: [] as string[] };
    try {
      await new Promise((ok) => setTimeout(ok, i * 8000)); const run = await t.svc.start(p.id, { automation: true }); r.geo = run.geo && `${run.geo.ip} ${run.geo.country}`; r.warn = run.warnings; r.startMs = Date.now() - t0;
      const { b, page } = await attach(run.wsEndpoint!);
      r.seen = await page.goto('https://api.ipify.org/?format=json', { timeout: 30000 }).then(async () => JSON.parse(await page.innerText('body')).ip).catch((e) => 'lỗi ' + String(e.message).slice(0, 60));
      r.self = await page.evaluate(() => ({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, wd: navigator.webdriver }));
      for (let round = 0; round < 2; round++) for (const u of pages) { const s = Date.now(); try { const resp = await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 30000 }); if (resp && resp.status() < 400) r.ok++; else r.fail.push(`${new URL(u).host} ${resp?.status()}`); } catch (e) { r.fail.push(`${new URL(u).host} ${String((e as Error).message).split('\n')[0]!.slice(0, 50)}`); } r.maxMs = Math.max(r.maxMs ?? 0, Date.now() - s); }
      r.seenEnd = await page.goto('https://api.ipify.org/?format=json', { timeout: 30000 }).then(async () => JSON.parse(await page.innerText('body')).ip).catch(() => 'lỗi');
      await page.goto(pages[0]!, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}); await page.screenshot({ path: `${process.argv[3]}/nord-${i}.png` }).catch(() => {}); await b.close();
    } catch (e) { r.err = clean(String((e as Error).message)).slice(0, 160); }
    r.totalS = Math.round((Date.now() - t0) / 1000); return r;
  }));
  for (const r of out) console.log(JSON.stringify(r));
} finally { await t.svc.stopAll().catch(() => {}); await t.dispose(); }
process.exit(0);
