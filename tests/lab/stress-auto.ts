// Thử tải phần tự động: N hồ sơ nháp (máy tính + điện thoại) chạy một kịch bản nhiều bước, song song. node tests/lab/stress-auto.ts [số hồ sơ=40] [song song=10]
import { execFileSync, fork } from 'node:child_process'; import { createServer } from 'node:http'; import type { AddressInfo } from 'node:net'; import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { freemem } from 'node:os'; import { join, resolve } from 'node:path';
import { Auto, type Child } from '../../src/core/auto.ts'; import { tempService } from '../helpers.ts';
const N = Number(process.argv[2] ?? 40), PAR = Number(process.argv[3] ?? 10), runner = resolve(process.env.RUNNER ?? 'src/runner.ts'); let kids = 0, kidsLive = 0;
const child = (arg: string): Child => { const c = fork(runner, [arg], { stdio: 'ignore' }); kids++; kidsLive++; c.on('exit', () => kidsLive--); return { onMessage: (f) => c.on('message', f), onExit: (f) => c.on('exit', f), kill: () => c.kill() }; };
const probeJs = readFileSync('tests/lab/probe.js', 'utf8'); const hits: Record<string, number> = {}; const srv = createServer((q, r) => { const u = new URL(q.url!, 'http://x'), who = u.searchParams.get('who') ?? '?'; hits[who] = (hits[who] ?? 0) + 1; r.setHeader('content-type', 'text/html; charset=utf-8');
  const head = '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>thử tải</title>';
  if (u.pathname === '/list') { const pg = Number(u.searchParams.get('page') ?? 1); return r.end(head + `<h1>Trang ${pg}</h1><ul>${Array.from({ length: 10 }, (_, i) => `<li class=item><b>Món ${(pg - 1) * 10 + i + 1}</b> <span class=gia>${(pg * 7 + i) * 1000}</span></li>`).join('')}</ul><div style="height:1800px"></div>${pg < 3 ? `<a href="/list?page=${pg + 1}&who=${encodeURIComponent(who)}">Next</a>` : ''}`); }
  if (u.pathname === '/form') return r.end(head + '<label>Tên <input name=ten></label><button onclick="document.querySelector(\'#kq\').textContent=\'Chào \'+document.querySelector(\'[name=ten]\').value">Gửi</button><p id=kq></p>');
  if (u.pathname === '/probe') { if (!/sid=/.test(q.headers.cookie ?? '')) r.setHeader('set-cookie', `sid=${Math.random().toString(36).slice(2)}; Max-Age=86400; Path=/`); return r.end(head + `<script>${probeJs}</script><body>probe`); }
  r.end(head + 'ok'); }); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
const SCRIPT = `// @name Thử tải
// @input base | Địa chỉ | ${base}
// @input fail | Tên hồ sơ cần lỗi (cách nhau dấu phẩy) |
// @input ngu | Số giây ngủ |
export default async function ({ page, profile, input, log, save, sleep, index, total }) {
  if (input.fail.split(',').includes(profile.name)) throw new Error('lỗi cố ý ở ' + profile.name);
  await page.goto(input.base + '/list?who=' + encodeURIComponent(profile.name)); const rows = [];
  for (let i = 0; i < 5; i++) { rows.push(...await page.locator('li.item').evaluateAll((els) => els.map((e) => ({ ten: e.querySelector('b').textContent, gia: e.querySelector('.gia').textContent }))));
    const next = page.getByRole('link', { name: 'Next' }); if (!(await next.count())) break; await next.click(); await page.waitForURL(/page=\\d/); }
  await page.goto(input.base + '/form?who=' + encodeURIComponent(profile.name)); await page.locator('[name=ten]').fill(profile.name); await page.getByRole('button', { name: 'Gửi' }).click(); const echo = await page.locator('#kq').innerText();
  await page.goto(input.base + '/probe?who=' + encodeURIComponent(profile.name)); await page.reload();
  const fp = await page.evaluate(async () => { const o = await probePage(1500); o.sid = (document.cookie.match(/sid=([a-z0-9]+)/) || [])[1] || ''; o.ls = localStorage.getItem('mark') || (localStorage.setItem('mark', Math.random().toString(36).slice(2)), localStorage.getItem('mark')); return o; });
  if (input.ngu) await sleep(Number(input.ngu) * 1000);
  save('mon.csv', rows); save('anh.png', await page.screenshot());
  log('xong ' + (index + 1) + '/' + total); return { n: rows.length, echo, fp, phone: !!profile.phone };
}
`;
const t = tempService([]); t.svc.store.display = { width: Number(process.env.SW ?? 2560), height: Number(process.env.SH ?? 1600), scale: 1 }; const auto = new Auto(t.svc, t.dir, child); writeFileSync(join(auto.dir, 'thu-tai.mjs'), SCRIPT);
const engineProcs = () => { try { return Number(execFileSync('powershell', ['-NoProfile', '-Command', "@(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.ExecutablePath -like '*\\.data\\engines\\*' }).Count"], { encoding: 'utf8' }).trim()); } catch { return -1; } };
const problems: string[] = [], bad = (s: string) => { problems.push(s); console.log('  ✖', s); };
async function phase(name: string, ids: string[], input: Record<string, string>, o: object, during?: () => Promise<void>) {
  const t0 = Date.now(); let peakOpen = 0, minFree = Infinity; const tick = setInterval(() => { peakOpen = Math.max(peakOpen, Object.keys(t.svc.states()).length); minFree = Math.min(minFree, freemem()); }, 500);
  const run0 = auto.run('thu-tai.mjs', ids, { base, fail: '', ngu: '', ...input }, { parallel: PAR, ...o }); if (during) await during(); const run = await auto.done(); clearInterval(tick); void run0;
  const by: Record<string, number> = {}; for (const it of run.items) by[it.state] = (by[it.state] ?? 0) + 1;
  console.log(`\n== ${name}: ${JSON.stringify(by)} | ${((Date.now() - t0) / 1000).toFixed(0)} giây | mở cùng lúc nhiều nhất ${peakOpen} | RAM trống thấp nhất ${(minFree / 2 ** 30).toFixed(1)} GB`);
  await new Promise((r) => setTimeout(r, 1500)); const open = Object.keys(t.svc.states()).length; if (open) bad(`${name}: còn ${open} hồ sơ chưa đóng sau khi chạy xong`); if (kidsLive) bad(`${name}: còn ${kidsLive} tiến trình kịch bản chưa thoát`);
  return run; }
try {
  const nPhone = Math.round(N * 0.3), profs = Array.from({ length: N }, (_, i) => t.svc.create({ name: (i < N - nPhone ? 'MT ' : 'DT ') + String(i + 1).padStart(2, '0'), ...(i < N - nPhone ? {} : { device: 'android' }) } as any)[0]!), ids = profs.map((p) => p.id);
  console.log(`${N} hồ sơ nháp: ${N - nPhone} máy tính, ${nPhone} điện thoại; song song ${PAR}; RAM trống ${(freemem() / 2 ** 30).toFixed(1)} GB`);
  // A. Chạy đủ
  const a = await phase('A. chạy đủ', ids, {}, {}); const res = (run: any) => Object.fromEntries(run.items.map((it: any) => [it.name, it.result ? JSON.parse(it.result) : null]));
  const ra = res(a); for (const it of a.items) { const r = ra[it.name]; if (it.state !== 'done') { bad(`A: ${it.name} ${it.state}: ${it.error.split('\n')[0]}`); continue; } if (r.n !== 30) bad(`A: ${it.name} lấy ${r.n}/30 món`); if (r.echo !== 'Chào ' + it.name) bad(`A: ${it.name} gõ sai: ${r.echo}`); if (r.fp.webdriver) bad(`A: ${it.name} lộ webdriver`); if (r.phone !== /Android/.test(r.fp.ua)) bad(`A: ${it.name} loại máy không khớp UA`); if (hits[it.name] !== 6) bad(`A: ${it.name} gọi máy chủ ${hits[it.name]} lần, phải là 6`); }
  const files = readdirSync(a.outDir); for (const ext of ['mon.csv', 'anh.png']) { const n = files.filter((f) => f.endsWith(ext)).length; if (n !== a.items.filter((i) => i.state === 'done').length) bad(`A: có ${n} file ${ext}`); }
  const csv = files.find((f) => f.endsWith('mon.csv')); if (csv && readFileSync(join(a.outDir, csv), 'utf8').trim().split(/\r?\n/).length !== 31) bad('A: CSV không đủ 31 dòng'); if (!existsSync(join(a.outDir, 'ket-qua.json'))) bad('A: thiếu ket-qua.json');
  const isPhone = (f: any) => /Android/.test(f.ua), all = Object.entries(ra).filter(([, r]) => r).map(([name, r]: any) => ({ name, ...r.fp })), groups = { 'máy tính': all.filter((f) => !isPhone(f)), 'điện thoại': all.filter(isPhone) };
  const HIDE = new Set(['rtc']), table: Record<string, any> = {};
  for (const [g, list] of Object.entries(groups)) { console.log(`\n  -- ${g}: ${list.length} hồ sơ; số giá trị khác nhau của từng dấu hiệu --`); const keys = Object.keys(list[0] ?? {}).filter((k) => k !== 'name');
    for (const k of keys) { const vals = new Map<string, number>(); for (const f of list) vals.set(String(f[k]), (vals.get(String(f[k])) ?? 0) + 1); const top = [...vals.entries()].sort((x, y) => y[1] - x[1])[0]!; table[g + '/' + k] = vals.size;
      console.log(`  ${k.padEnd(13)} ${String(vals.size).padStart(3)} | nhiều nhất ${top[1]} hồ sơ chung${HIDE.has(k) ? '' : ': ' + top[0].slice(0, 70)}`); }
    for (const k of ['canvas', 'webgl', 'audio', 'sid', 'ls']) if (table[g + '/' + k] !== list.length) (k === 'sid' || k === 'ls' ? bad : (x: string) => console.log('  (lưu ý) ' + x))(`A: ${g}: ${k} chỉ có ${table[g + '/' + k]}/${list.length} giá trị riêng`);
    const combo = new Set(list.map((f) => [f.ua, f.screen, f.cores, f.mem, f.gpu, f.fonts, f.voices].join('|'))).size; console.log(`  tổ hợp máy (UA+màn hình+cpu+ram+card+phông+giọng) khác nhau: ${combo}/${list.length}`);
    const rtcPublic = list.filter((f) => /typ srflx/.test(f.rtc)).length, rtcSame = new Set(list.map((f) => f.rtc.replace(/[0-9a-f-]{36}\.local \d+/g, 'L').replace(/ \d+ typ/g, ' typ'))).size; console.log(`  WebRTC: ${rtcPublic}/${list.length} hồ sơ để lộ IP công khai (không gắn proxy thì là IP nhà); số dạng khác nhau ${rtcSame}`); }
  // B. Chạy lại: danh tính phải y nguyên
  const b = await phase('B. chạy lại', ids, {}, {}), rb = res(b); let drift = 0; for (const p of profs) { const x = ra[p.name]?.fp, y = rb[p.name]?.fp; if (!x || !y) { bad(`B: ${p.name} không có kết quả`); continue; } const diff = Object.keys(x).filter((k) => k !== 'rtc' && x[k] !== y[k]); if (diff.length) { drift++; bad(`B: ${p.name} đổi giữa hai lần: ${diff}`); } } console.log(`  hồ sơ đổi danh tính giữa hai lần chạy: ${drift}`);
  // C. Vài hồ sơ lỗi: không chặn hồ sơ khác
  const failing = [profs[1]!, profs[7]!, profs[N - 1]!, profs[N - 2]!, profs[Math.floor(N / 2)]!].filter(Boolean).map((p) => p.name).filter((n, i, l) => l.indexOf(n) === i), c = await phase(`C. ${failing.length} hồ sơ lỗi cố ý`, ids, { fail: failing.join(',') }, {});
  for (const it of c.items) { const want = failing.includes(it.name) ? 'error' : 'done'; if (it.state !== want) bad(`C: ${it.name} là ${it.state}, phải là ${want}: ${it.error.split('\n')[0]}`); if (want === 'error' && !/lỗi cố ý/.test(it.error)) bad(`C: ${it.name} báo lỗi không rõ: ${it.error.slice(0, 80)}`); }
  // D. Dừng giữa chừng + gọi chạy khi đang bận
  let busyErr = ''; const dd = await phase('D. dừng giữa chừng', ids, { ngu: '40' }, {}, async () => { await new Promise((r) => setTimeout(r, 15000)); try { auto.run('thu-tai.mjs', ids.slice(0, 1), { base, fail: '', ngu: '' }); } catch (e) { busyErr = (e as Error).message; } const s = Date.now(); auto.stop(); await auto.done(); console.log(`  từ lúc bấm Dừng tới lúc dừng hẳn: ${((Date.now() - s) / 1000).toFixed(1)} giây`); });
  if (!/Đang chạy/.test(busyErr)) bad('D: gọi chạy khi đang bận không bị từ chối'); const st = dd.items.map((i) => i.state); if (st.some((s) => s === 'done' || s === 'running' || s === 'starting' || s === 'waiting')) bad('D: sau khi Dừng vẫn còn trạng thái ' + [...new Set(st)]);
  // E. Chạy lại ngay sau khi Dừng
  const e = await phase('E. chạy lại sau khi dừng', ids.slice(0, 12), {}, {}); for (const it of e.items) if (it.state !== 'done') bad(`E: ${it.name} ${it.state}: ${it.error.split('\n')[0]}`);
  console.log(`\ntiến trình kịch bản đã tạo: ${kids}, còn sống: ${kidsLive}`);
} finally { await t.svc.stopAll().catch(() => {}); await new Promise((r) => setTimeout(r, 2500)); const left = engineProcs(); console.log('tiến trình trình duyệt còn sót:', left); if (left > 0) problems.push(`còn ${left} tiến trình trình duyệt sót lại`); await t.dispose().catch((e) => { problems.push('không dọn được thư mục nháp: ' + String(e).slice(0, 80)); }); srv.closeAllConnections(); srv.close(); }
console.log(problems.length ? `\nKẾT QUẢ: ${problems.length} VẤN ĐỀ\n- ` + problems.join('\n- ') : '\nKẾT QUẢ: KHÔNG CÓ VẤN ĐỀ'); process.exit(0);
