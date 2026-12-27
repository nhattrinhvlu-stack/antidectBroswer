// Hồ sơ nháp không proxy có vào được mạng thật không. node tests/lab/net-check.ts
import { GEO_URLS } from '../../src/core/proxy.ts'; import { attach, tempService } from '../helpers.ts';
const t = tempService(GEO_URLS);
try { for (const dev of ['desktop']) { const [p] = t.svc.create({ name: 'N ' + dev, device: dev } as any), r = await t.svc.start(p!.id, { automation: true }), { b, page } = await attach(r.wsEndpoint!);
  for (const u of ['https://www.wikipedia.org/', 'https://github.com/', 'https://example.com/']) { try { await page.goto(u, { timeout: 30000 }); console.log(dev, u, '->', await page.title()); } catch (e) { console.log(dev, u, 'LỖI', String((e as Error).message).split('\n')[0]!.slice(0, 120)); } }
  console.log(dev, 'cảnh báo:', r.warnings.join(' | ').slice(0, 200)); await b.close(); await t.svc.stop(p!.id); } } finally { await t.dispose(); }
process.exit(0);
