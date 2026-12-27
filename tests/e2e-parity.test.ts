// Những thứ Chrome thật có mà lõi tự build dễ thiếu; trang kiểm tra hỏi ra được.
import assert from 'node:assert/strict'; import test from 'node:test'; import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { attach, site, tempService } from './helpers.ts'; import { GEO_URLS } from '../src/core/proxy.ts';
test('có hrefTranslate và giọng đọc như Chrome thật; không nạp Widevine mượn', async () => { const w = await site(), t = tempService(GEO_URLS);
  try { const p = t.svc.store.createProfile({ name: 'Parity', engine: t.svc.defaultEngine() }), { b, page } = await attach((await t.svc.start(p.id, { automation: true })).wsEndpoint!); await page.goto(w.url + '/');
    const r = await page.evaluate(async () => { for (let i = 0; i < 20 && speechSynthesis.getVoices().length < 22; i++) await new Promise((x) => setTimeout(x, 300)); const v = speechSynthesis.getVoices();
      return { href: 'hrefTranslate' in HTMLAnchorElement.prototype, wv: await (navigator as any).requestMediaKeySystemAccess('com.widevine.alpha', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => true, () => false), google: v.filter((x) => !x.localService).length, local: v.filter((x) => x.localService).length }; });
    await b.close(); console.log('  ', JSON.stringify(r)); assert.equal(r.href, true, 'thiếu hrefTranslate');
    assert.equal(r.wv, false, 'hồ sơ không được nạp Widevine mượn của Chrome: chạy trong lõi tự build nó bị Fingerprint.com gắn cờ anti-detect');
    if (/^159\./.test(t.svc.defaultEngine())) { assert.equal(r.google, 19, 'thiếu giọng Google'); assert.ok(r.local >= 1, 'mất giọng của Windows'); }
  } finally { w.close(); await t.dispose(); } });
test('hồ sơ cũ còn liên kết Widevine: mở lên thì gỡ liên kết, không xóa gì ở thư mục đích', async () => { const t = tempService(GEO_URLS), target = mkdtempSync(resolve('.data/test/wv-'));
  try { writeFileSync(join(target, 'manifest.json'), '{"version":"1.2.3"}'); const p = t.svc.store.createProfile({ name: 'Cu', engine: t.svc.defaultEngine() }), dir = t.svc.dir(p.id);
    mkdirSync(join(dir, 'WidevineCdm'), { recursive: true }); symlinkSync(target, join(dir, 'WidevineCdm', '1.2.3'), 'junction');
    await t.svc.start(p.id, { automation: true }); assert.equal(existsSync(join(dir, 'WidevineCdm', '1.2.3')), false, 'liên kết Widevine cũ chưa được gỡ'); assert.equal(existsSync(join(target, 'manifest.json')), true, 'thư mục đích bị xóa mất file');
  } finally { await t.dispose(); rmSync(target, { recursive: true, force: true }); } });
