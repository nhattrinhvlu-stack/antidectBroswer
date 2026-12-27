import assert from 'node:assert/strict'; import { test } from 'node:test';
import { ANDROID_OFF, ANDROID_ON } from '../src/core/android-features.ts'; import { engineArgs } from '../src/core/identity.ts'; import { PHONES, parsePhone, pickPhone } from '../src/core/phones.ts'; import { startApi } from '../src/core/api.ts'; import { tempService } from './helpers.ts';

test('máy mẫu: chuỗi lưu đọc lại được, chia đều giữa các máy', () => {
  const used: string[] = []; for (let i = 0; i < PHONES.reduce((a, p) => a + p[11], 0) * 3; i++) used.push(pickPhone(used));
  for (const u of used) { const p = parsePhone(u); assert.ok(p, u); const m = PHONES.find((x) => x[0] === p.model)!; assert.deepEqual([p.name, p.width, p.height, p.dpr, p.viewHeight, p.ram, p.cores, p.glVendor, p.glRenderer], [m[1], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10]]); assert.ok(m[2].includes(p.android)); assert.ok(p.viewHeight < p.height); }
  for (const m of PHONES) assert.equal(used.filter((u) => u.startsWith(m[0] + ',')).length, m[11] * 3, m[1] + ' phải được chọn đúng theo độ phổ biến');
  for (const bad of ['', 'x', 'SM-S911B,14,360,780,3,652,8;8;Tên', 'SM-S911B,14,360,780,3,652,8,Qualcomm,Adreno;8;<script>', 'a,14,360,780,3,652,8,Q,A;8;Tên máy']) assert.equal(parsePhone(bad), null, bad);
});

test('hồ sơ điện thoại: tạo, tham số mở, nhân bản; hồ sơ máy tính không đổi', async () => {
  const t = tempService([]); try {
    const [d] = t.svc.create({ name: 'PC' }), [a] = t.svc.create({ name: 'Phone', device: 'android' });
    assert.equal(d!.phone, ''); const ph = parsePhone(a!.phone)!; assert.ok(ph, a!.phone);
    const da = engineArgs({ ...d!, engine: '159.0.8154.112' }, null, 'X', null), aa = engineArgs({ ...a!, engine: '159.0.8154.112' }, null, 'X', null), get = (args: string[], k: string) => args.find((x) => x.startsWith(k + '='))?.slice(k.length + 1);
    assert.ok(!da.some((x) => /phone|blink-features|window-size|OverlayScrollbar/.test(x)), 'hồ sơ máy tính không có tham số điện thoại'); assert.ok(get(da, '--fingerprint-gpu'));
    assert.equal(get(aa, '--fingerprint-phone'), ph.arg); assert.equal(get(aa, '--fingerprint-hardware-concurrency'), String(ph.cores)); assert.equal(get(aa, '--fingerprint-gpu'), undefined, 'điện thoại không khai card máy tính');
    assert.equal(get(aa, '--enable-blink-features'), ANDROID_ON.join(',')); const off = get(aa, '--disable-blink-features')!.split(','); assert.ok(off.includes('GetDisplayMedia') && !off.includes('PagePopup') && off.every((f) => ANDROID_OFF.includes(f)));
    const [w, h] = get(aa, '--window-size')!.split(',').map(Number); assert.ok(w! >= ph.width && h! > ph.viewHeight);
    assert.ok(!aa.includes('--fingerprint-platform-version=10.0.0'));
    assert.throws(() => engineArgs({ ...a!, engine: '148.0.7778.96' }, null, 'X', null), /lõi 159/);
    const c = t.svc.clone(a!.id); assert.ok(parsePhone(c.phone)); assert.notEqual(c.seed, a!.seed); assert.equal(t.svc.clone(d!.id).phone, '');
    assert.throws(() => t.svc.create({ name: 'x', device: 'ios' as any }), /desktop hoặc android/);
    assert.throws(() => t.svc.store.createProfile({ name: 'x', phone: 'hỏng' }), /điện thoại/);
    assert.equal((t.svc.update(a!.id, { name: 'Đổi tên' }), t.svc.store.profile(a!.id).phone), a!.phone, 'sửa hồ sơ không đổi máy');
  } finally { await t.dispose(); }
});

test('sao lưu và khôi phục giữ nguyên máy; API tạo được hồ sơ điện thoại', async () => {
  const t = tempService([]), u = tempService([]); let api: Awaited<ReturnType<typeof startApi>> | undefined; try {
    const [a] = t.svc.create({ name: 'Phone', device: 'android' }), [b] = await u.svc.importBackup(await t.svc.exportBackup([a!.id], 'mat-khau-thu'), 'mat-khau-thu');
    assert.equal(b!.phone, a!.phone); assert.equal(b!.seed, a!.seed);
    api = await startApi(t.svc, 0, 'tok'); const port = (api.address() as any).port, call = async (m: string, p: string, body?: unknown) => { const r = await fetch(`http://127.0.0.1:${port}/v1/${p}`, { method: m, headers: { authorization: 'Bearer tok', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json() as any }; };
    const made = await call('POST', 'profiles', { name: 'Qua API', device: 'android', count: 2 }); assert.equal(made.status, 201, JSON.stringify(made.json)); assert.equal(made.json.length, 2); for (const p of made.json) assert.ok(parsePhone(p.phone), p.phone);
    assert.equal((await call('POST', 'profiles', { name: 'x', device: 'ios' })).status, 400);
    assert.equal((await call('POST', 'profiles', { name: 'PC' })).json[0].phone, '');
  } finally { api?.close(); await t.dispose(); await u.dispose(); }
});
