// Vòng "AI tự viết, tự lưu vào app, tự chạy thử, tự sửa" qua MCP. node --test tests/mcp-script.test.ts
import assert from 'node:assert/strict'; import { fork, spawn } from 'node:child_process'; import { existsSync, readFileSync } from 'node:fs'; import { createServer } from 'node:http'; import { join, resolve } from 'node:path'; import { createInterface } from 'node:readline'; import test from 'node:test';
import { startApi } from '../src/core/api.ts'; import { Auto } from '../src/core/auto.ts'; import { site, tempService } from './helpers.ts';

test('MCP kịch bản: đọc hướng dẫn, lưu, chạy thử thấy sai, sửa và lưu đè, chạy lại đạt; app thấy ngay kịch bản', { timeout: 200000 }, async () => {
  const geo = await site({ ip: '203.0.113.7', country: 'VN', timezone: 'Asia/Ho_Chi_Minh' }), t = tempService([geo.url + '/geo']);
  const auto = new Auto(t.svc, t.dir, (arg) => { const c = fork(resolve('src/runner.ts'), [arg], { stdio: 'ignore' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; });
  const api = await startApi(t.svc, 0, 'tok', { auto, guide: readFileSync('docs/HUONG-DAN-AI.md', 'utf8') });
  const page = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/2' ? '<title>Hai</title><ul><li>c</li></ul>' : '<title>Một</title><ul><li>a</li><li>b</li></ul><a href=/2>Next →</a>'); });
  await new Promise<void>((r) => page.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${(page.address() as any).port}/`;
  const start = (env: object) => { const mcp = spawn(process.execPath, ['tools/mcp.mjs'], { env: { ...process.env, ANTIDETECT_API: `http://127.0.0.1:${(api.address() as any).port}/v1`, ANTIDETECT_TOKEN: 'tok', ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
    const wait = new Map<number, (v: any) => void>(); createInterface({ input: mcp.stdout }).on('line', (l) => { const m = JSON.parse(l); wait.get(m.id)?.(m); }); let id = 0;
    const rpc = (method: string, params?: unknown) => new Promise<any>((res) => { wait.set(++id, res); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
    return { mcp, rpc, call: async (name: string, args: object = {}) => { const m = await rpc('tools/call', { name, arguments: args }); return { ...m.result, text: m.result.content[0].text as string }; }, end: async () => { mcp.stdin.end(); await new Promise((r) => mcp.on('exit', r)); } }; };
  const off = start({}), on = start({ ANTIDETECT_SCRIPTS: '1' });
  const code = (next: string) => `// @name Đếm mục\n// @input url | Trang | ${url}\nexport default async function ({ page, input, log, save }) {\n  await page.goto(input.url); let n = await page.locator('li').count();\n  const next = page.getByRole('link', { name: ${next} });\n  if (await next.count()) { await next.click(); await page.waitForURL(/\\/2$/); n += await page.locator('li').count(); } else log('không thấy nút Next');\n  save('dem.txt', 'số mục: ' + n);\n  return { soMuc: n };\n}\n`;
  t.svc.create({ name: 'Nháp' }); t.svc.create({ name: 'Điện thoại', device: 'android' } as any);
  assert.equal((await off.rpc('tools/list')).result.tools.length, 10, 'chưa bật ANTIDETECT_SCRIPTS thì không có công cụ kịch bản'); assert.equal((await off.rpc('tools/call', { name: 'script_save', arguments: { name: 'x', code: 'x' } })).error.code, -32602);
  try {
    const tools = (await on.rpc('tools/list')).result.tools.map((x: any) => x.name); assert.equal(tools.length, 17); for (const n of ['script_guide', 'script_save', 'script_test', 'script_read', 'script_list', 'script_status', 'script_stop']) assert.ok(tools.includes(n), n);
    assert.match((await on.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } })).result.instructions, /script_guide/);
    assert.match((await on.call('script_guide')).text, /export default async function/);
    const bad = await on.call('script_save', { name: 'dem-muc', code: 'console.log(1)' }); assert.equal(bad.isError, true); assert.match(bad.text, /export default/);
    assert.match((await on.call('script_save', { name: 'dem-muc', code: code("'Next »'") })).text, /Đã lưu dem-muc\.mjs/); assert.ok(existsSync(join(auto.dir, 'dem-muc.mjs')), 'app phải có file ngay');
    const t1 = await on.call('script_test', { script: 'dem-muc.mjs', profile: 'Nháp' }); assert.match(t1.text, /ĐẠT/); assert.match(t1.text, /"soMuc":2/); assert.match(t1.text, /không thấy nút Next/, 'AI phải thấy nhật ký để biết kết quả thiếu');
    assert.match((await on.call('script_read', { script: 'dem-muc.mjs' })).text, /Next »/);
    assert.match((await on.call('script_save', { name: 'dem-muc', code: code('/next/i') })).text, /Đã lưu dem-muc\.mjs/);
    const t2 = await on.call('script_test', { script: 'dem-muc.mjs', profile: 'Nháp', input: { url } }); assert.match(t2.text, /Kịch bản dem-muc\.mjs: ĐẠT/); assert.match(t2.text, /"soMuc":3/); assert.match(t2.text, /Nội dung Nháp-dem\.txt \(9 ký tự\), hãy kiểm tra có đúng yêu cầu không:\nsố mục: 3/, 'AI phải thấy nội dung file đã lưu');
    assert.match((await on.call('script_save', { name: 'loi', code: "export default async function ({ page }) { await page.goto('" + url + "'); await page.getByRole('button', { name: 'Không có' }).click({ timeout: 1500 }); }" })).text, /Đã lưu loi\.mjs/);
    const t3 = await on.call('script_test', { script: 'loi.mjs', profile: 'Nháp' }); assert.match(t3.text, /CHƯA ĐẠT/); assert.match(t3.text, /Lỗi: .*Timeout 1500ms/s);
    assert.match((await on.call('script_list')).text, /dem-muc\.mjs \| Đếm mục \| ô nhập: url=/); assert.match((await on.call('script_status')).text, /loi\.mjs/); assert.equal((await on.call('script_test', { script: 'khong-co.mjs', profile: 'Nháp' })).isError, true);
    const t4 = await on.call('script_test', { script: 'dem-muc.mjs', profiles: ['Nháp', 'Điện thoại'], input: { url } }); assert.match(t4.text, /Kịch bản dem-muc\.mjs: ĐẠT/); assert.match(t4.text, /Hồ sơ "Nháp": done/); assert.match(t4.text, /Hồ sơ "Điện thoại": done/, 'chạy cùng lúc trên hồ sơ máy tính và điện thoại'); assert.equal((await on.call('script_test', { script: 'dem-muc.mjs' })).isError, true, 'thiếu hồ sơ thì báo lỗi');
    assert.deepEqual(t.svc.states(), {}, 'chạy thử xong phải đóng hồ sơ'); assert.deepEqual(auto.list().map((s) => s.file).sort(), ['dem-muc.mjs', 'giao-viec-muse-chrome.mjs', 'giao-viec-muse.mjs', 'loi.mjs', 'mau-lay-tieu-de.mjs']);
    const r = await fetch(`http://127.0.0.1:${(api.address() as any).port}/v1/scripts/dem-muc.mjs/run`, { method: 'POST', headers: { authorization: 'Bearer tok' }, body: JSON.stringify({ profiles: ['khong-co'] }) }); assert.equal(r.status, 404);
  } finally { await off.end(); await on.end(); page.close(); api.closeAllConnections(); api.close(); await t.dispose(); geo.close(); }
});
