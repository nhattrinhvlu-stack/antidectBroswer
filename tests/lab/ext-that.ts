// Tải tiện ích thật từ cửa hàng Chrome rồi mở bằng hồ sơ nháp. Dùng: node tests/lab/ext-that.ts <link hoặc mã>...
import { chromium } from 'playwright-core'; import { Extensions } from '../../src/core/extensions.ts'; import { site, tempService } from '../helpers.ts';
const web = await site(), t = tempService([web.url + '/geo']), x = new Extensions(t.svc, t.dir); try { const id = t.svc.store.createProfile({ name: 'nháp', engine: t.svc.defaultEngine() }).id;
  for (const l of process.argv.slice(2)) try { const t0 = Date.now(), e = await x.add(l); x.assign(e.id, [id]); console.log(`${e.name} ${e.version}, ${Date.now() - t0} ms, bản mới: "${await x.check(e.id)}"`, e.warnings); } catch (e) { console.log('LỖI', l, (e as Error).message); }
  const s = await t.svc.start(id, { automation: true }), b = await chromium.connectOverCDP(s.wsEndpoint!), c = b.contexts()[0]!; await new Promise((r) => setTimeout(r, 4000)); console.log('đang chạy trong hồ sơ:', c.serviceWorkers().map((w) => new URL(w.url()).host)); await b.close();
} finally { await t.dispose(); web.close(); }
