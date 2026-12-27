// Chạy thử kịch bản do AI viết như app làm: lưu qua saveScript (đường "Thêm kịch bản"), chạy trên N hồ sơ nháp với giá trị mặc định của các ô nhập.
// node tests/lab/auto-run.ts <file.mjs> [file.mjs...]   (N=2 hồ sơ; kết quả chép ra .data/ai-thu/out/<tên>/)
import { fork } from 'node:child_process'; import { cpSync, readFileSync, readdirSync, statSync } from 'node:fs'; import { basename, join, resolve } from 'node:path';
import { Auto } from '../../src/core/auto.ts'; import { GEO_URLS } from '../../src/core/proxy.ts'; import { tempService } from '../helpers.ts';
const t = tempService(GEO_URLS), auto = new Auto(t.svc, t.dir, (arg) => { const c = fork(resolve('src/runner.ts'), [arg], { stdio: 'ignore' }); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; });
try { const ps = [1, 2].map((i) => t.svc.store.createProfile({ name: 'Nháp ' + i, engine: t.svc.defaultEngine() }));
  for (const src of process.argv.slice(2)) { const file = auto.saveScript(basename(src, '.mjs'), readFileSync(src, 'utf8')), info = auto.list().find((s) => s.file === file)!;
    console.log(`\n== ${src} → ${file} | tên: ${info.name} | ô nhập: ${info.inputs.map((i) => `${i.key}=${i.value}`).join('; ')}`);
    const t0 = Date.now(); auto.run(file, ps.map((p) => p.id), Object.fromEntries(info.inputs.map((i) => [i.key, i.value])), { parallel: 2 }); const r = await auto.done();
    for (const it of r.items) console.log(`  ${it.name}: ${it.state}${it.error ? ' | ' + it.error.split('\n')[0] : ''} | ${it.result.replaceAll(t.dir, '<dữ liệu>').slice(0, 260)}`);
    console.log('  thời gian', Math.round((Date.now() - t0) / 1000) + 's; file:', readdirSync(r.outDir).map((f) => `${f} (${statSync(join(r.outDir, f)).size})`).join(', '));
    const csv = readdirSync(r.outDir).find((f) => f.endsWith('.csv')); if (csv) { const lines = readFileSync(join(r.outDir, csv), 'utf8').trim().split('\r\n'); console.log(`  ${csv}: ${lines.length - 1} dòng dữ liệu\n   ${lines.slice(0, 3).join('\n   ').slice(0, 420)}`); }
    cpSync(r.outDir, resolve('.data/ai-thu/out', basename(src, '.mjs')), { recursive: true }); }
} finally { await t.dispose(); } process.exit(0);
