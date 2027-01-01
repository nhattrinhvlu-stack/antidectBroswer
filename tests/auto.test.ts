import assert from 'node:assert/strict'; import { fork } from 'node:child_process'; import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { test } from 'node:test';
import { Auto, parseHeader, type Child } from '../src/core/auto.ts'; import { site, tempService } from './helpers.ts';
// RUNNER=<file .cjs đã đóng gói> để thử đúng bản nằm trong app; mặc định chạy thẳng src/runner.ts.
const runner = resolve(process.env.RUNNER ?? 'src/runner.ts');
const child = (arg: string): Child => { const c = fork(runner, [arg], { stdio: 'ignore' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; };

test('đọc phần đầu kịch bản: tên, mô tả, ô nhập; bỏ ô sai tên và ô lặp', () => {
  const i = parseHeader('a.mjs', '// @name Việc A\n//@description Mô tả\n// @input url | Địa chỉ | https://x.test/a|b\n// @input 1sai | x | y\n// @input url | lặp | z\n// @input so\nexport default async function () {}');
  assert.deepEqual(i, { file: 'a.mjs', name: 'Việc A', description: 'Mô tả', inputs: [{ key: 'url', label: 'Địa chỉ', value: 'https://x.test/a|b' }, { key: 'so', label: 'so', value: '' }] });
  assert.equal(parseHeader('khong-dau.mjs', 'export default async function () {}').name, 'khong-dau');
});

test('chạy kịch bản trên 3 hồ sơ: kết quả, file lưu, nhật ký, lỗi của một hồ sơ không chặn hồ sơ khác; Dừng thì tắt hẳn', async () => {
  const web = await site(), t = tempService([web.url + '/geo']); try {
    const auto = new Auto(t.svc, t.dir, child); assert.deepEqual(auto.list().map((s) => s.file), ['giao-viec-muse-chrome.mjs', 'giao-viec-muse.mjs', 'mau-lay-tieu-de.mjs']);
    assert.throws(() => auto.saveScript('x', 'console.log(1)'), /export default/);
    const file = auto.saveScript('Thử Chạy', '```js\n// @name Thử chạy\n// @input url | Địa chỉ | ' + web.url + "/x\nimport { basename } from 'node:path';\nexport default async function ({ page, profile, input, index, total, log, save, sleep }) {\n  if (profile.name === 'B') throw new Error('cố ý lỗi');\n  await page.goto(input.url); await sleep(50); log('đã vào', { i: index, n: total });\n  const f = save('bang.csv', [{ ten: profile.name, 'ghi chú': 'a,\"b\"' }]); save('anh.png', await page.screenshot());\n  return { title: await page.title(), file: basename(f) };\n}\n```");
    assert.equal(file, 'thử-chạy.mjs'); assert.throws(() => auto.saveScript('Thử Chạy', 'export default async function () {}'), /Đã có kịch bản/);
    const info = auto.list().find((s) => s.file === file)!; assert.equal(info.name, 'Thử chạy'); assert.equal(info.inputs[0]!.value, web.url + '/x');
    const ps = ['A', 'B', 'C'].map((name) => t.svc.store.createProfile({ name, engine: t.svc.defaultEngine() }));
    auto.run(file, ps.map((p) => p.id), { url: web.url + '/x' }, { parallel: 3 }); assert.throws(() => auto.run(file, [ps[0]!.id], {}), /Đang chạy/);
    const r = await auto.done(), by = Object.fromEntries(r.items.map((i) => [i.name, i]));
    assert.equal(by.A!.state, 'done', by.A!.error); assert.equal(by.C!.state, 'done', by.C!.error); assert.equal(by.B!.state, 'error'); assert.match(by.B!.error, /cố ý lỗi/);
    assert.deepEqual(JSON.parse(by.A!.result), { title: 'ok', file: 'A-bang.csv' }); assert.ok(by.A!.logs.some((l) => l === 'đã vào {"i":0,"n":3}'), by.A!.logs.join('|'));
    assert.equal(readFileSync(join(r.outDir, 'A-bang.csv'), 'utf8'), '\ufefften,ghi chú\r\nA,"a,""b"""\r\n'); assert.ok(readFileSync(join(r.outDir, 'C-anh.png')).length > 500);
    const rows = JSON.parse(readFileSync(join(r.outDir, 'ket-qua.json'), 'utf8')); assert.deepEqual(rows.map((x: any) => [x.profile, x.state]), [['A', 'done'], ['B', 'error'], ['C', 'done']]); assert.equal(rows[0].result.title, 'ok');
    assert.match(readFileSync(join(r.outDir, 'nhat-ky.txt'), 'utf8'), /\[B\] Lỗi: .*cố ý lỗi/); assert.deepEqual(t.svc.states(), {}, 'hồ sơ phải được đóng khi xong');

    writeFileSync(join(auto.dir, 'treo.mjs'), "export default async function ({ page, log }) { await page.goto('" + web.url + "/x'); log('bắt đầu treo'); await new Promise(() => {}); }");
    const run2 = auto.run('treo.mjs', [ps[0]!.id, ps[2]!.id], {}, { parallel: 1 }); for (let i = 0; i < 300 && !run2.items[0]!.logs.includes('bắt đầu treo'); i++) await new Promise((ok) => setTimeout(ok, 100));
    auto.stop(); const r2 = await auto.done(); assert.deepEqual(r2.items.map((i) => i.state), ['stopped', 'stopped']); assert.deepEqual(t.svc.states(), {});

    await t.svc.start(ps[0]!.id); auto.run(file, [ps[0]!.id], { url: web.url + '/x' }); const r3 = await auto.done();
    assert.match(r3.items[0]!.error, /đang mở bằng tay/); assert.equal(t.svc.states()[ps[0]!.id], 'running', 'không được đóng hồ sơ người dùng tự mở'); assert.ok(existsSync(auto.dir) && readdirSync(auto.dir).length === 5);
  } finally { await t.dispose(); web.close(); }
});
