// Máy chủ thử cho AI thật (Codex CLI, Gemini CLI...) nối MCP vào: dữ liệu nháp, một hồ sơ "Nháp", API ở cổng riêng, không đụng app đang mở.
// node tests/lab/mcp-serve.ts [cổng] [phút]  → ghi token vào .data/ai-thu/lab-token.txt; dừng khi có file .data/ai-thu/stop hoặc hết giờ; chép kịch bản và kết quả ra .data/ai-thu/lab/
import { fork } from 'node:child_process'; import { randomBytes } from 'node:crypto'; import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { join, resolve } from 'node:path';
import { startApi } from '../../src/core/api.ts'; import { Auto } from '../../src/core/auto.ts'; import { GEO_URLS } from '../../src/core/proxy.ts'; import { tempService } from '../helpers.ts';
const port = Number(process.argv[2] ?? 35199), mins = Number(process.argv[3] ?? 15), out = resolve('.data/ai-thu'); mkdirSync(out, { recursive: true }); rmSync(join(out, 'stop'), { force: true });
const t = tempService(GEO_URLS), auto = new Auto(t.svc, t.dir, (arg) => { const c = fork(resolve('src/runner.ts'), [arg], { stdio: 'ignore' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; });
const token = randomBytes(18).toString('base64url'); writeFileSync(join(out, 'lab-token.txt'), token); t.svc.create({ name: 'Nháp' }); t.svc.create({ name: 'Nháp 2' }); t.svc.create({ name: 'Điện thoại', device: 'android' } as any);
// @ts-ignore lõi MCP là JavaScript thuần
const { createMcp } = await import('../../tools/mcp-core.mjs'); const mcp = createMcp({ api: `http://127.0.0.1:${port}/v1`, token: () => token, only: [], scripts: process.env.LAB_SCRIPTS === '1' }); // MCP qua HTTP ở /mcp, như trong app
const api = await startApi(t.svc, port, token, { auto, guide: readFileSync('docs/HUONG-DAN-AI.md', 'utf8'), mcp }); console.log('sẵn sàng ở cổng', port);
const until = Date.now() + mins * 6e4; while (Date.now() < until && !existsSync(join(out, 'stop'))) await new Promise((r) => setTimeout(r, 1000));
auto.stop(); rmSync(join(out, 'lab'), { recursive: true, force: true }); cpSync(auto.dir, join(out, 'lab', 'scripts'), { recursive: true }); if (existsSync(join(t.dir, 'automation'))) cpSync(join(t.dir, 'automation'), join(out, 'lab', 'automation'), { recursive: true });
api.closeAllConnections(); api.close(); await t.dispose(); rmSync(join(out, 'lab-token.txt'), { force: true }); console.log('đã dừng'); process.exit(0);
