// Thử máy chủ MCP qua stdio với một hồ sơ nháp và một trang thử trên máy. node --test tests/mcp.test.ts
import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import { createServer } from 'node:http'; import { createInterface } from 'node:readline'; import test from 'node:test';
import { startApi } from '../src/core/api.ts'; import { site, tempService } from './helpers.ts';

test('MCP: liệt kê, mở hồ sơ, đọc trang, gõ, bấm, chụp, đóng', { timeout: 150000 }, async () => {
  const geo = await site({ ip: '203.0.113.7', country: 'VN', timezone: 'Asia/Ho_Chi_Minh' }), t = tempService([geo.url + '/geo']), api = await startApi(t.svc, 0, 'tok');
  const page = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/hai' ? '<title>Trang hai</title><p>Đã sang trang hai</p>' : '<title>Trang thử</title><p>Xin chào MCP</p><input name=q placeholder="Ô tìm"><input type=password name=pw value="bi-mat"><button onclick="document.querySelector(\'#kq\').textContent=\'Bạn gõ: \'+document.querySelector(\'[name=q]\').value">Gửi</button><div id=kq></div><a href=/hai>Sang trang hai</a><button style="display:none">Ẩn</button>'); });
  await new Promise<void>((r) => page.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${(page.address() as any).port}/`;
  const mcp = spawn(process.execPath, ['tools/mcp.mjs'], { env: { ...process.env, ANTIDETECT_API: `http://127.0.0.1:${(api.address() as any).port}/v1`, ANTIDETECT_TOKEN: 'tok', ANTIDETECT_ONLY: 'Nháp MCP' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const wait = new Map<number, (v: any) => void>(); createInterface({ input: mcp.stdout }).on('line', (l) => { const m = JSON.parse(l); wait.get(m.id)?.(m); });
  let id = 0; const rpc = (method: string, params?: unknown) => new Promise<any>((res) => { wait.set(++id, res); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const call = async (name: string, args: object = {}) => { const m = await rpc('tools/call', { name, arguments: args }); return { ...m.result, text: m.result.content[0].text as string }; };
  try {
    t.svc.create({ name: 'Nháp MCP' }); t.svc.create({ name: 'Hồ sơ khác' });
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } }); assert.equal(init.result.serverInfo.name, 'antidetect'); mcp.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const tools = (await rpc('tools/list')).result.tools; assert.equal(tools.length, 10); assert.equal(tools.find((x: any) => x.name === 'page_read').annotations.readOnlyHint, true); assert.equal(tools.find((x: any) => x.name === 'page_click').annotations.readOnlyHint, false);
    assert.equal((await rpc('khong/co')).error.code, -32601);
    const list = await call('profiles_list'); assert.match(list.text, /Nháp MCP/); assert.doesNotMatch(list.text, /Hồ sơ khác/, 'ANTIDETECT_ONLY phải giấu hồ sơ khác');
    assert.equal((await call('profile_open', { profile: 'Hồ sơ khác' })).isError, true);
    const early = await call('page_read', { profile: 'Nháp MCP' }); assert.equal(early.isError, true); assert.match(early.text, /profile_open/);
    assert.match((await call('profile_open', { profile: 'nháp mcp' })).text, /Đã mở hồ sơ/);
    assert.equal((await call('page_goto', { profile: 'Nháp MCP', url: 'file:///C:/' })).isError, true);
    assert.match((await call('page_goto', { profile: 'Nháp MCP', url })).text, /Trang thử/);
    const read = await call('page_read', { profile: 'Nháp MCP' }); assert.match(read.text, /Xin chào MCP/); assert.doesNotMatch(read.text, /bi-mat/, 'không được lộ giá trị ô mật khẩu'); assert.doesNotMatch(read.text, /"Ẩn"/);
    const ref = (label: string) => Number(read.text.match(new RegExp(`\\[(\\d+)\\] \\S+ "${label}"`))![1]);
    assert.match((await call('page_type', { profile: 'Nháp MCP', ref: ref('Ô tìm'), text: 'xin chào' })).text, /8 ký tự/);
    await call('page_click', { profile: 'Nháp MCP', ref: ref('Gửi') }); assert.match((await call('page_read', { profile: 'Nháp MCP' })).text, /Bạn gõ: xin chào/);
    const again = await call('page_read', { profile: 'Nháp MCP' }), link = Number(again.text.match(/\[(\d+)\] a "Sang trang hai"/)![1]);
    assert.match((await call('page_click', { profile: 'Nháp MCP', ref: link })).text, /Trang hai/);
    assert.match((await call('page_back', { profile: 'Nháp MCP' })).text, /Trang thử/);
    assert.equal((await call('page_click', { profile: 'Nháp MCP', ref: 999 })).isError, true);
    const shot = await rpc('tools/call', { name: 'page_screenshot', arguments: { profile: 'Nháp MCP' } }); assert.equal(shot.result.content[0].type, 'image'); assert.ok(shot.result.content[0].data.length > 1000);
    assert.match((await call('profile_close', { profile: 'Nháp MCP' })).text, /Đã đóng/); assert.deepEqual(t.svc.states(), {});
  } finally { mcp.stdin.end(); await new Promise((r) => mcp.on('exit', r)); page.close(); api.closeAllConnections(); api.close(); await t.dispose(); geo.close(); }
});

test('MCP qua HTTP ngay trên cổng API: cần token, chặn trang web, mở hồ sơ và đọc trang', { timeout: 150000 }, async () => {
  // @ts-ignore lõi MCP là JavaScript thuần
  const { createMcp } = await import('../tools/mcp-core.mjs');
  const geo = await site({ ip: '203.0.113.7', country: 'VN', timezone: 'Asia/Ho_Chi_Minh' }), t = tempService([geo.url + '/geo']); let port = 0;
  const host = createMcp({ api: 'http://127.0.0.1:0/v1', token: () => 'tok', only: [], scripts: false }), late = { message: (m: unknown) => real.message(m), close: () => real.close() };
  const api = await startApi(t.svc, 0, 'tok', { auto: null as any, guide: '', mcp: late }); port = (api.address() as any).port; const real = createMcp({ api: `http://127.0.0.1:${port}/v1`, token: () => 'tok', only: [], scripts: false }); void host;
  const page = createServer((_q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<title>Trang HTTP</title><p>Xin chào qua HTTP</p>'); }); await new Promise<void>((r) => page.listen(0, '127.0.0.1', r));
  const post = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer tok' }, method = 'POST') => fetch(`http://127.0.0.1:${port}/mcp`, { method, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
  let n = 0; const rpc = async (method: string, params?: unknown) => (await (await post({ jsonrpc: '2.0', id: ++n, method, params })).json()) as any, call = async (name: string, args: object) => (await rpc('tools/call', { name, arguments: args })).result;
  try {
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, {})).status, 401, 'thiếu token'); assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { authorization: 'Bearer sai' })).status, 401);
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { authorization: 'Bearer tok', origin: 'https://evil.test' })).status, 403, 'trang web không được gọi');
    assert.equal((await post(null, undefined, 'GET')).status, 405); assert.equal((await post('{hỏng')).status, 400);
    const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'thử', version: '1' } }); assert.equal(init.result.serverInfo.name, 'antidetect'); assert.equal(init.result.protocolVersion, '2025-03-26');
    assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202, 'thông báo thì không có nội dung trả về');
    const tools = (await rpc('tools/list')).result.tools.map((x: any) => x.name); assert.ok(tools.includes('profiles_list') && tools.includes('page_read')); assert.ok(!tools.includes('script_save'), 'chưa cho phép thì không có lệnh kịch bản');
    const batch = await (await post([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 'b', method: 'không-có' }])).json() as any[]; assert.deepEqual(batch.map((x) => [x.id, x.error?.code ?? 'ok']), [['a', 'ok'], ['b', -32601]]);
    t.svc.create({ name: 'Nháp HTTP' }); assert.match((await call('profiles_list', {})).content[0].text, /Nháp HTTP/);
    assert.ok(!(await call('profile_open', { profile: 'Nháp HTTP' })).isError); await call('page_goto', { profile: 'Nháp HTTP', url: `http://127.0.0.1:${(page.address() as any).port}/` });
    assert.match((await call('page_read', { profile: 'Nháp HTTP' })).content[0].text, /Xin chào qua HTTP/); assert.match((await call('profile_close', { profile: 'Nháp HTTP' })).content[0].text, /Đã đóng/); assert.deepEqual(t.svc.states(), {});
  } finally { await real.close(); page.close(); api.closeAllConnections(); api.close(); await t.dispose(); geo.close(); }
});
