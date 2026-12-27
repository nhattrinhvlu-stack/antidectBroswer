// Đo thời gian từng phép hỏi trong nhóm En() của script bề mặt, ngay khi trang vừa tải. node tests/lab/surface-time.ts
import { attach, site, tempService } from '../helpers.ts'; import { GEO_URLS } from '../../src/core/proxy.ts';
const w = await site(), t = tempService(GEO_URLS);
try { t.svc.store.gpuVendor = 'nvidia'; const p = t.svc.store.createProfile({ name: 'T', gpuMode: 'varied', engine: t.svc.defaultEngine() }), { b, page } = await attach((await t.svc.start(p.id, { automation: true })).wsEndpoint!);
  await page.goto(w.url + '/'); const r = await page.evaluate(async () => { const t0 = performance.now(), o: any = {}, n: any = navigator;
    const timed = (k: string, f: () => Promise<any>) => Promise.race([f().then((v) => v, (e) => 'LỖI ' + (e?.name ?? e)), new Promise((x) => setTimeout(() => x('TREO'), 8000))]).then((v) => { o[k] = Math.round(performance.now() - t0) + ' ms → ' + String(v).slice(0, 90); });
    await Promise.all([ timed('highEntropy', () => n.userAgentData.getHighEntropyValues(['fullVersionList', 'uaFullVersion', 'platformVersion']).then((a: any) => a.uaFullVersion + ' / ' + a.platformVersion)),
      ...['accelerometer', 'gyroscope', 'magnetometer', 'background-sync'].map((x) => timed('perm ' + x, () => n.permissions.query({ name: x }).then((s: any) => s.state))),
      timed('storage', () => n.storage.estimate().then((s: any) => Math.round(s.quota / 1048576))),
      timed('widevine', () => n.requestMediaKeySystemAccess('com.widevine.alpha', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => 'có')),
      timed('playready', () => n.requestMediaKeySystemAccess('com.microsoft.playready.recommendation', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => 'có')) ]);
    o.hrefTranslate = 'hrefTranslate' in HTMLAnchorElement.prototype; return o; });
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(20), v); await b.close(); } finally { w.close(); await t.dispose(); } process.exit(0);
