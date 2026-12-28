// Thử thật: tạo N hồ sơ chọn thẳng NordVPN + nước (như form Tạo hồ sơ), mở mỗi hồ sơ 2 lần xem IP riêng và giữ nguyên; rồi sửa 1 hồ sơ sang nước khác. node tests/lab/nord-create.ts <file đăng nhập> [nước=US] [N=3] [nước đổi=JP]
import { readFileSync } from 'node:fs'; import { GEO_URLS, parseProxy } from '../../src/core/proxy.ts'; import { attach, tempService } from '../helpers.ts';
const [file, code = 'US', n = '3', code2 = 'JP'] = process.argv.slice(2), login = parseProxy(readFileSync(file!, 'utf8').split(/\r?\n/).find((l) => l.trim())!.trim(), 'socks5') as any, t = tempService(GEO_URLS);
const ipOf = async (id: string) => { const s = await t.svc.start(id, { automation: true }), { b, page } = await attach(s.wsEndpoint!); let ip = '?'; try { await page.goto('https://api.ipify.org/?format=json', { timeout: 30000 }); ip = JSON.parse(await page.innerText('body')).ip; } catch (e) { ip = 'LỖI ' + String((e as Error).message).split('\n')[0]!.slice(0, 50); } await b.close(); await t.svc.stop(id); return ip; };
try { t.svc.addNord(login.username, login.password); console.log('proxy tạo sẵn sau khi lưu đăng nhập:', t.svc.store.proxies().length);
  const r = await t.svc.createNord({ name: 'Nord', language: 'en-US' }, Number(n), code), ps = t.svc.store.profiles(); console.log(`tạo: ${r.created}/${n}; nước: ${ps.map((p) => t.svc.nordCountry(p.id)).join(' ')}`);
  const seen: Record<string, string[]> = {}; for (let round = 0; round < 2; round++) for (const p of ps) (seen[p.name] ??= []).push(await ipOf(p.id));
  for (const [k, v] of Object.entries(seen)) console.log(' ', k, v.join(' | ')); const rows = Object.values(seen);
  console.log(`IP giữ nguyên qua 2 lần mở: ${rows.filter((v) => new Set(v).size === 1 && !v[0]!.startsWith('LỖI')).length}/${rows.length}; IP khác nhau: ${new Set(rows.map((v) => v[0])).size}/${rows.length}`);
  const p = ps[0]!, same = await t.svc.updateNord(p.id, { notes: 'x' }, code); console.log('sửa cùng nước, IP mới:', same.ip || 'không đổi');
  const sw = await t.svc.updateNord(p.id, {}, code2), after = await ipOf(p.id); console.log(`sửa sang ${code2}: nước ${t.svc.nordCountry(p.id)}, IP lúc đổi ${sw.ip}, IP lúc mở ${after}, khác IP cũ: ${after !== seen[p.name]![0]}`);
} finally { await t.dispose(); }
process.exit(0);
