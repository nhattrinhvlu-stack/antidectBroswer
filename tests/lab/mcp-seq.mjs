// Gọi lần lượt các công cụ MCP vào máy chủ thử, như một AI làm. Dùng: node tests/lab/mcp-seq.mjs '<json mảng [tên, tham số]>'
import { spawn } from 'node:child_process'; import { createInterface } from 'node:readline';
const mcp = spawn(process.execPath, ['tools/mcp.mjs'], { env: { ...process.env, ANTIDETECT_SCRIPTS: '1', ANTIDETECT_API: 'http://127.0.0.1:35199/v1', ANTIDETECT_TOKEN_FILE: '.data/ai-thu/lab-token.txt' }, stdio: ['pipe', 'pipe', 'inherit'] });
const wait = new Map(); createInterface({ input: mcp.stdout }).on('line', (l) => { const m = JSON.parse(l); wait.get(m.id)?.(m); }); let id = 0;
const rpc = (method, params) => new Promise((res) => { wait.set(++id, res); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'thu', version: '1' } });
for (const [name, args] of JSON.parse(process.argv[2])) { const t0 = Date.now(), m = await rpc('tools/call', { name, arguments: args ?? {} }), text = m.result?.content?.find((c) => c.type === 'text')?.text ?? JSON.stringify(m.error ?? m.result).slice(0, 300);
  console.log(`\n## ${name} ${JSON.stringify(args ?? {}).slice(0, 80)} (${Date.now() - t0}ms)${m.result?.isError ? ' LỖI' : ''}\n` + (name === 'script_test' ? text.split('\n').filter((l) => /ĐẠT|Hồ sơ|CHUY|Lỗi|Timeout/.test(l)).join('\n').slice(0, 1200) : text.slice(0, Number(process.env.MAX ?? 160)))); }
mcp.stdin.end(); process.exit(0);
