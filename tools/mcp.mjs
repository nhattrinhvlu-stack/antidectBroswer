#!/usr/bin/env node
// Máy chủ MCP (stdio) cho app Antidetect: để một AI (Claude, ChatGPT qua tunnel-client...) mở hồ sơ và thao tác trang.
// Cần bật API trong Cài đặt của app. Biến môi trường:
//   ANTIDETECT_TOKEN_FILE  file chứa token API (nên dùng), hoặc ANTIDETECT_TOKEN
//   ANTIDETECT_API         mặc định http://127.0.0.1:35111/v1
//   ANTIDETECT_ONLY        tên các hồ sơ được phép, cách nhau dấu phẩy; bỏ trống là mọi hồ sơ
//   ANTIDETECT_SCRIPTS     đặt là 1 để AI được lưu và chạy kịch bản trong tab Tự động. Kịch bản là mã chạy với toàn quyền trên máy này, nên mặc định tắt.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createMcp } from './mcp-core.mjs';

const TOKEN = (process.env.ANTIDETECT_TOKEN_FILE ? readFileSync(process.env.ANTIDETECT_TOKEN_FILE, 'utf8') : process.env.ANTIDETECT_TOKEN ?? '').trim();
const mcp = createMcp({ api: process.env.ANTIDETECT_API ?? 'http://127.0.0.1:35111/v1', token: () => TOKEN, only: (process.env.ANTIDETECT_ONLY ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean), scripts: process.env.ANTIDETECT_SCRIPTS === '1' });
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
createInterface({ input: process.stdin }).on('line', (line) => {
  let m; try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON không hợp lệ' } }); }
  mcp.message(m).then((r) => { if (r) send(r); });
}).on('close', async () => { await mcp.close(); process.exit(0); });
