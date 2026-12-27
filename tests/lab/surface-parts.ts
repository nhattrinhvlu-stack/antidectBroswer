// Đo riêng từng phần mà script bề mặt của anti.bot hỏi, trong một hồ sơ nháp. node tests/lab/surface-parts.ts
import { attach, site, tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts';
const w = await site(), t = tempService(GEO_URLS);
try { t.svc.store.gpuVendor = 'nvidia'; const p = t.svc.store.createProfile({ name: 'P', gpuMode: 'varied', engine: t.svc.defaultEngine() }), { b, page } = await attach((await t.svc.start(p.id, { automation: true })).wsEndpoint!);
  await page.goto(w.url + '/'); const r = await page.evaluate(async () => { const race = (p: Promise<any>, ms = 3000) => Promise.race([p.then((v) => v, (e) => 'LỖI ' + e), new Promise((x) => setTimeout(() => x('TREO >' + ms + 'ms'), ms))]), o: any = {};
    o.hrefTranslate = 'hrefTranslate' in HTMLAnchorElement.prototype;
    o.highEntropy = await race((navigator as any).userAgentData.getHighEntropyValues(['fullVersionList', 'uaFullVersion', 'platformVersion']).then((a: any) => JSON.stringify(a)));
    for (const n of ['accelerometer', 'gyroscope', 'magnetometer', 'background-sync']) o['perm ' + n] = await race(navigator.permissions.query({ name: n as any }).then((s) => s.state));
    o.storage = await race(navigator.storage.estimate().then((s) => Math.round(s.quota! / 1048576) + ' MB'));
    await new Promise((x) => { speechSynthesis.getVoices(); speechSynthesis.addEventListener('voiceschanged', x, { once: true }); setTimeout(x, 2500); }); o.voices = speechSynthesis.getVoices().map((v) => v.name + (v.localService ? '' : ' (mạng)')).join('; ');
    return o; });
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(22), String(v).slice(0, 330)); await b.close(); } finally { w.close(); await t.dispose(); } process.exit(0);
