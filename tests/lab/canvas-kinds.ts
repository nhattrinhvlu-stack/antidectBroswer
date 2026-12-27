// Đếm số ảnh canvas khác nhau trên N hồ sơ máy tính mới (kiểu chữ mịn). node tests/lab/canvas-kinds.ts [N=60]
import { readFileSync } from 'node:fs'; import { createServer } from 'node:http'; import type { AddressInfo } from 'node:net';
import { textRendering } from '../../src/core/identity.ts'; import { attach, tempService } from '../helpers.ts';
const N = Number(process.argv[2] ?? 60), js = readFileSync('tests/lab/probe.js', 'utf8'), srv = createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><script>${js}</script><body>x`); }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
const t = tempService([]), url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`;
try { const ps = t.svc.create({ name: 'C' }, N), q = [...ps], out: { seed: number; canvas: string; kind: string }[] = [];
  await Promise.all(Array.from({ length: 5 }, async () => { for (let p; (p = q.shift()); ) { const r = await t.svc.start(p.id, { automation: true }), { b, page } = await attach(r.wsEndpoint!); await page.goto(url); const c: any = await page.evaluate('probeCommon()'); out.push({ seed: p.seed, canvas: c.canvas, kind: JSON.stringify(textRendering(p.seed, true)) }); await b.close(); await t.svc.stop(p.id); } }));
  const kinds = new Set(out.map((o) => o.kind)).size, imgs = new Set(out.map((o) => o.canvas)).size; console.log(`${out.length} hồ sơ: ${kinds} kiểu chữ khác nhau -> ${imgs} ảnh canvas khác nhau`);
  const by = new Map<string, string[]>(); for (const o of out) by.set(o.canvas, [...(by.get(o.canvas) ?? []), o.kind]); for (const [c, k] of by) if (k.length > 1) console.log('  trùng ảnh', c, k.join(' | '));
} finally { await t.dispose(); srv.close(); }
process.exit(0);
