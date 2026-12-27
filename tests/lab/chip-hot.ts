// Phép thử loại chip khi mã chạy nóng (đã qua bộ tối ưu của V8) và qua DataView, WebAssembly. Dùng: ENGINES=<thư mục> node tests/lab/chip-hot.ts
import { chromium } from 'playwright-core'; import { tempService } from '../helpers.ts';
const t = tempService([]);
try { const p = t.svc.store.createProfile({ name: 'C', device: 'android', engine: t.svc.defaultEngine() }), run = await t.svc.start(p.id, { automation: true }), b = await chromium.connectOverCDP(run.wsEndpoint!), page = b.contexts()[0]!.pages()[0]!; await page.goto('data:text/html,<p>x');
  console.log(await page.evaluate(`(() => { const probe = () => { const f = new Float32Array(1), u = new Uint8Array(f.buffer); f[0] = Infinity; f[0] = f[0] - f[0]; return u[3]; };
    const cold = probe(); const seen = {}; for (let i = 0; i < 300000; i++) { const v = probe(); seen[v] = (seen[v] || 0) + 1; }
    const dv = new DataView(new ArrayBuffer(8)); const inf = [Infinity][0]; dv.setFloat32(0, inf - inf); const dv32 = dv.getUint8(0); dv.setFloat64(0, inf - inf); const dv64 = dv.getUint8(0);
    const wasm = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0,1,6,1,96,1,125,1,127,3,2,1,0,7,5,1,1,102,0,0,10,10,1,8,0,32,0,32,0,147,188,11]))).exports.f(Infinity) >>> 24;
    return { cold, hot: seen, dv32, dv64, wasm }; })()`)); await b.close(); } finally { await t.dispose(); }
process.exit(0);
