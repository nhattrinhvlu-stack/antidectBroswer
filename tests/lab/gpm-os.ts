// GPMLogin có làm hồ sơ điện thoại không? Tạo hồ sơ nháp với os khác nhau, mở, đọc trình duyệt khai gì, rồi xóa. node tests/lab/gpm-os.ts android,ios
import { chromium } from 'playwright-core';
const api = 'http://127.0.0.1:9495/api/v1', j = async (p: string, init?: RequestInit) => (await fetch(api + p, init)).json() as any, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
for (const os of (process.argv[2] ?? 'android').split(',')) { let id = '';
  try { const made = await j('/profiles/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile_name: `Nhap ${os} (Claude)`, browser_core: 'chromium', browser_name: 'Chrome', browser_version: '159.0.8154.59', os }) }); id = made.data?.id ?? '';
    console.log(os, 'tạo:', JSON.stringify({ success: made.success, message: made.message, os: made.data?.os }).slice(0, 200)); if (!id) continue;
    const r = await j('/profiles/start/' + id), host = r.data?.remote_debugging_port ? '127.0.0.1:' + r.data.remote_debugging_port : (r.data?.remote_debugging_address ?? '').replace('localhost', '127.0.0.1'); if (!host) { console.log(os, 'không mở được:', JSON.stringify(r).slice(0, 200)); continue; }
    await sleep(4000); const b = await chromium.connectOverCDP('http://' + host), page = b.contexts()[0]!.pages()[0]!; await page.goto('https://example.com/');
    console.log(os, 'khai:', await page.evaluate(`(async () => { const n = navigator, u = n.userAgentData ? await n.userAgentData.getHighEntropyValues(['model', 'platformVersion']) : {}; const g = document.createElement('canvas').getContext('webgl'), e = g && g.getExtension('WEBGL_debug_renderer_info');
      return JSON.stringify({ ua: n.userAgent, platform: n.platform, touch: n.maxTouchPoints, mobile: n.userAgentData && n.userAgentData.mobile, uaPlatform: u.platform, model: u.model, screen: [screen.width, screen.height, devicePixelRatio].join('x'), inner: innerWidth + 'x' + innerHeight, coarse: matchMedia('(pointer: coarse)').matches, ontouchstart: 'ontouchstart' in window, plugins: n.plugins.length, gpu: e && g.getParameter(e.UNMASKED_RENDERER_WEBGL) }); })()`));
    await b.close().catch(() => {}); } catch (e) { console.log(os, 'LỖI', String(e).slice(0, 200)); }
  finally { if (id) { await j('/profiles/stop/' + id).catch(() => {}); await sleep(3500); console.log(os, 'xóa nháp:', JSON.stringify(await j(`/profiles/delete/${id}?mode=2`, { method: 'DELETE' }).catch((e) => String(e))).slice(0, 80)); } } }
process.exit(0);
