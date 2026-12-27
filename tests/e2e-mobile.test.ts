// Hồ sơ điện thoại nhìn từ phía trang web: trang chính, iframe khác nguồn, worker, header HTTP, cảm ứng.
// Mốc so sánh là giá trị Chrome trên Android báo (docs/PLAN.md mục 13.3); chưa đo trên điện thoại thật.
import assert from 'node:assert/strict'; import { createServer } from 'node:http'; import type { AddressInfo } from 'node:net'; import { test } from 'node:test';
import { parsePhone } from '../src/core/phones.ts'; import { attach, tempService } from './helpers.ts';

const READ = `(async () => { const n = navigator, u = await n.userAgentData.getHighEntropyValues(['platformVersion', 'architecture', 'bitness', 'model', 'wow64', 'formFactors', 'fullVersionList']), mq = (q) => matchMedia(q).matches;
  const g = document.createElement('canvas').getContext('webgl'), e = g && g.getExtension('WEBGL_debug_renderer_info');
  return { ua: n.userAgent, appVersion: n.appVersion, platform: n.platform, cores: n.hardwareConcurrency, mem: n.deviceMemory, touch: n.maxTouchPoints, mobile: n.userAgentData.mobile, uaPlatform: n.userAgentData.platform, platformVersion: u.platformVersion, architecture: u.architecture, bitness: u.bitness, model: u.model, wow64: u.wow64, formFactors: (u.formFactors || []).join(), brand: u.fullVersionList.some((b) => b.brand === 'Google Chrome'),
    screen: [screen.width, screen.height, screen.availWidth, screen.availHeight].join('x'), dpr: devicePixelRatio, dprMedia: mq('(resolution: ' + devicePixelRatio + 'dppx)'), inner: innerWidth + 'x' + innerHeight, outer: outerWidth + 'x' + outerHeight, vv: Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height), screenXY: screenX + ',' + screenY,
    orientation: screen.orientation.type + ' ' + screen.orientation.angle, windowOrientation: window.orientation, onorientationchange: 'onorientationchange' in window, portrait: mq('(orientation: portrait)'),
    ontouchstart: 'ontouchstart' in window, touchEvent: typeof TouchEvent, coarse: mq('(pointer: coarse)'), fine: mq('(any-pointer: fine)'), hoverNone: mq('(hover: none)'), anyHover: mq('(any-hover: hover)'),
    plugins: n.plugins.length, mimeTypes: n.mimeTypes.length, pdf: n.pdfViewerEnabled, connection: n.connection && n.connection.type, contacts: 'contacts' in n, getDisplayMedia: !!(n.mediaDevices && n.mediaDevices.getDisplayMedia), webdriver: n.webdriver,
    gpu: e ? g.getParameter(e.UNMASKED_VENDOR_WEBGL) + ' / ' + g.getParameter(e.UNMASKED_RENDERER_WEBGL) : null }; })()`;
const WORKER = `onmessage = async () => { const n = navigator, u = await n.userAgentData.getHighEntropyValues(['platformVersion', 'model', 'architecture']); postMessage({ ua: n.userAgent, platform: n.platform, cores: n.hardwareConcurrency, mem: n.deviceMemory, mobile: n.userAgentData.mobile, uaPlatform: n.userAgentData.platform, platformVersion: u.platformVersion, model: u.model, architecture: u.architecture }); }`;
const say = (...a: unknown[]) => { if (process.env.STEPS) console.log(...a); }; /* STEPS=1: in ra từng bước, để biết kẹt ở đâu */
// Phông mà trang dò ra được: đo bề ngang chữ với phông cần hỏi đặt trước một phông chuẩn; khác bề ngang nghĩa là phông đó có mặt
// Phép thử loại chip: NaN sinh ra từ phép tính có bit dấu = 1 trên Intel/AMD (byte cao 255), = 0 trên ARM (127)
const CHIP = `(() => { const hi4 = (f) => new Uint8Array(f.buffer)[3], hi8 = (f) => new Uint8Array(f.buffer)[7]; const f = new Float32Array(1); f[0] = Infinity; f[0] = f[0] - f[0];
  const d = new Float64Array(1); d[0] = Infinity; d[0] = d[0] - d[0]; const inf = [Infinity][0], n = inf - inf, g = new Float32Array(2); g.fill(n); const l = new Float32Array(1); l[0] = NaN;
  return { cold: hi4(f), f64: hi8(d), ctor: hi4(new Float32Array([n])), fill: hi4(g), literal: hi4(l) }; })()`;
const FONTS = `(() => { const w = (f) => { const s = document.createElement('span'); s.textContent = 'mmmmmmmmmmlliWW@#'; s.style.cssText = 'position:absolute;font-size:72px;font-family:' + f; document.body.append(s); const x = s.offsetWidth; s.remove(); return x; }; const mono = w('monospace'), serif = w('serif'), has = (f) => w('"' + f + '", monospace') !== mono || w('"' + f + '", serif') !== serif;
  return { android: ['Roboto', 'Noto Serif', 'Droid Sans Mono', 'Cutive Mono', 'Dancing Script', 'Coming Soon', 'Carrois Gothic SC'].filter((f) => !has(f)), alias: ['Arial', 'Helvetica', 'Tahoma', 'Verdana', 'Times New Roman', 'Georgia', 'Courier New'].filter((f) => !has(f)), windows: ['Segoe UI', 'Calibri', 'Cambria', 'Consolas', 'Impact', 'Comic Sans MS', 'MS Gothic', 'Microsoft YaHei', 'Segoe UI Emoji', 'Lucida Console', 'Trebuchet MS'].filter(has),
    same: [w('Arial') === w('Roboto'), w('"Times New Roman"') === w('"Noto Serif"'), w('system-ui') === w('Roboto'), w('sans-serif') === w('Roboto'), w('serif') === w('"Noto Serif"'), mono === w('"Droid Sans Mono"'), w('"Segoe UI", serif') === serif].join(), local: w('"khong-co-phong-nay"') }; })()`;
const UA = /^Mozilla\/5\.0 \(Linux; Android 10; K\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d+\.0\.0\.0 Mobile Safari\/537\.36$/;

async function server() {
  const headers: Record<string, any> = {};
  const srv = createServer((q, r) => { const p = q.url!.split('?')[0]!; headers[q.url!] = q.headers; /* khóa theo cả ?tên để các hồ sơ chạy song song không ghi đè nhau */
    if (p === '/w.js') { r.setHeader('content-type', 'text/javascript'); return r.end(WORKER); }
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('accept-ch', 'Sec-CH-UA-Model, Sec-CH-UA-Platform-Version, Sec-CH-UA-Form-Factors, Sec-CH-UA-Arch, Sec-CH-UA-Bitness');
    if (p === '/frame') return r.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script>${READ}.then((v) => parent.postMessage(v, '*'))</script>`);
    if (p === '/wide') return r.end('<!doctype html><title>wide</title><body>không có thẻ viewport<div style="height:3000px"></div><a id="cuoi" href="/?cuoi">Trang sau</a>');
    r.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>m</title><body style="margin:0"><button id="b" style="width:200px;height:120px">Chạm</button><script>window.ev = []; for (const t of ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click']) document.addEventListener(t, (e) => ev.push(t + (e.pointerType ? ':' + e.pointerType : '')), true); addEventListener('message', (e) => (window.frameResult = e.data));</script>`); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); const port = (srv.address() as AddressInfo).port;
  return { port, headers, close: () => { srv.closeAllConnections(); srv.close(); } };
}

test('hồ sơ điện thoại: trang web thấy Chrome trên Android ở mọi nơi nó đọc được', async () => {
  const web = await server(), t = tempService([]); try {
    const ps = [11, 2222, 333333].map((seed) => t.svc.store.createProfile({ name: 'M' + seed, seed, device: 'android', engine: t.svc.defaultEngine() }));
    assert.equal(new Set(ps.map((p) => p.phone.split(',')[0])).size, 3, 'ba hồ sơ phải nhận ba máy khác nhau');
    await Promise.all(ps.map(async (p) => {
      const ph = parsePhone(p.phone)!, r = await t.svc.start(p.id, { automation: true }), { b, ctx, page } = await attach(r.wsEndpoint!), base = `http://127.0.0.1:${web.port}`, tag = ph.name + ': ';
      say(tag, 'mở trang'); await page.goto(base + '/'); const m: any = await page.evaluate(READ);
      assert.match(m.ua, UA, tag + m.ua); assert.ok(m.appVersion.includes('Android 10; K') && m.appVersion.includes('Mobile Safari'));
      assert.deepEqual({ platform: m.platform, cores: m.cores, mem: m.mem, touch: m.touch, mobile: m.mobile, uaPlatform: m.uaPlatform, platformVersion: m.platformVersion, architecture: m.architecture, bitness: m.bitness, model: m.model, wow64: m.wow64, formFactors: m.formFactors, brand: m.brand, webdriver: m.webdriver },
        { platform: 'Linux armv81', cores: ph.cores, mem: ph.ram, touch: 5, mobile: true, uaPlatform: 'Android', platformVersion: ph.android + '.0.0', architecture: '', bitness: '', model: ph.model, wow64: false, formFactors: 'Mobile', brand: true, webdriver: false }, tag + 'navigator');
      assert.deepEqual({ screen: m.screen, dpr: m.dpr, dprMedia: m.dprMedia, inner: m.inner, outer: m.outer, vv: m.vv, screenXY: m.screenXY, orientation: m.orientation, windowOrientation: m.windowOrientation, onorientationchange: m.onorientationchange, portrait: m.portrait },
        { screen: [ph.width, ph.height, ph.width, ph.height].join('x'), dpr: ph.dpr, dprMedia: true, inner: ph.width + 'x' + ph.viewHeight, outer: ph.width + 'x' + ph.viewHeight, vv: ph.width + 'x' + ph.viewHeight, screenXY: '0,0', orientation: 'portrait-primary 0', windowOrientation: 0, onorientationchange: true, portrait: true }, tag + 'màn hình');
      assert.deepEqual({ ontouchstart: m.ontouchstart, touchEvent: m.touchEvent, coarse: m.coarse, fine: m.fine, hoverNone: m.hoverNone, anyHover: m.anyHover }, { ontouchstart: true, touchEvent: 'function', coarse: true, fine: false, hoverNone: true, anyHover: false }, tag + 'cảm ứng');
      assert.deepEqual({ plugins: m.plugins, mimeTypes: m.mimeTypes, pdf: m.pdf, connection: m.connection, contacts: m.contacts, getDisplayMedia: m.getDisplayMedia, gpu: m.gpu }, { plugins: 0, mimeTypes: 0, pdf: false, connection: 'wifi', contacts: true, getDisplayMedia: false, gpu: `${ph.glVendor} / ${ph.glRenderer}` }, tag + 'tính năng');
      assert.equal(await page.evaluate('navigator.keyboard.getLayoutMap().then((m) => m.size)'), 0, tag + 'điện thoại không có bố cục bàn phím');
      assert.equal(await page.evaluate('getComputedStyle(document.documentElement).fontFamily'), '"Times New Roman"', tag + 'tên phông mặc định phải như Chrome trên Android');
      say(tag, 'phông'); const fo: any = await page.evaluate(FONTS); assert.deepEqual({ android: fo.android, alias: fo.alias, windows: fo.windows, same: fo.same }, { android: [], alias: [], windows: [], same: 'true,true,true,true,true,true,true' }, tag + 'phông: thiếu phông Android / thiếu tên Android ánh xạ / lộ phông Windows');
      // local() của CSS và document.fonts.check: chỉ phông Android trả lời có
      const loc: any = await page.evaluate(`(async () => { const ok = (n) => new FontFace('thu-' + n.replace(/ /g, ''), 'local("' + n + '")').load().then(() => true, () => false); const names = ['Roboto', 'Roboto Bold', 'Noto Serif', 'Droid Sans Mono', 'Segoe UI', 'Calibri', 'Arial', 'Cambria Math', 'Lucida Console', 'Ink Free', 'Nirmala UI', 'MS Outlook']; const r = {}; for (const n of names) r[n] = await ok(n); return r; })()`);
      assert.deepEqual(loc, { Roboto: true, 'Roboto Bold': true, 'Noto Serif': true, 'Droid Sans Mono': true, 'Segoe UI': false, Calibri: false, Arial: false, 'Cambria Math': false, 'Lucida Console': false, 'Ink Free': false, 'Nirmala UI': false, 'MS Outlook': false }, tag + 'phông qua local()');
      say(tag, 'worker'); // Worker và iframe khác nguồn (localhost so với 127.0.0.1: tiến trình riêng) phải khai cùng một máy
      const w: any = await page.evaluate(`new Promise((res) => { const w = new Worker('/w.js'); w.onmessage = (e) => res(e.data); w.postMessage(0); })`);
      assert.deepEqual(w, { ua: m.ua, platform: 'Linux armv81', cores: ph.cores, mem: ph.ram, mobile: true, uaPlatform: 'Android', platformVersion: ph.android + '.0.0', model: ph.model, architecture: '' }, tag + 'worker');
      say(tag, 'iframe'); await page.evaluate(`(() => { const f = document.createElement('iframe'); f.src = 'http://localhost:${web.port}/frame?${p.seed}'; f.style.cssText = 'width:300px;height:200px;border:0'; document.body.append(f); })()`); await page.waitForFunction('window.frameResult');
      const f: any = await page.evaluate('window.frameResult'); for (const k of ['ua', 'platform', 'cores', 'mem', 'touch', 'mobile', 'model', 'screen', 'dpr', 'ontouchstart', 'coarse', 'fine', 'hoverNone', 'orientation', 'plugins', 'connection', 'gpu']) assert.deepEqual(f[k], m[k], tag + 'iframe khác nguồn: ' + k);
      say(tag, 'header'); // Header HTTP
      const h = web.headers['/frame?' + p.seed]; assert.match(h['user-agent'], UA); assert.equal(h['sec-ch-ua-mobile'], '?1'); assert.equal(h['sec-ch-ua-platform'], '"Android"'); assert.ok(h['sec-ch-ua'].includes('"Google Chrome"'));
      await page.goto(base + '/?2' + p.seed); const h2 = web.headers['/?2' + p.seed]; assert.equal(h2['sec-ch-ua-model'], `"${ph.model}"`, tag + 'header model'); assert.equal(h2['sec-ch-ua-platform-version'], `"${ph.android}.0.0"`); assert.equal(h2['sec-ch-ua-arch'], '""'); assert.equal(h2['sec-ch-ua-form-factors'], '"Mobile"');
      say(tag, 'bấm'); // Bấm chuột thành chạm
      await page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))'); /* trang phải vẽ xong một khung thì mới nhận chạm đầy đủ */ await page.mouse.move(60, 50); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForFunction('window.ev.some((x) => x.startsWith("click"))'); const ev: string[] = await page.evaluate('window.ev');
      assert.ok(ev.includes('touchstart') && ev.includes('touchend') && ev.includes('pointerdown:touch') && ev.includes('click:touch'), tag + 'sự kiện khi bấm: ' + ev.join()); assert.ok(!ev.some((x) => x.endsWith(':mouse')), tag + 'không được có con trỏ chuột: ' + ev.join());
      say(tag, 'trang rộng'); // Trang không có thẻ viewport: bố cục rộng 980 như trên điện thoại
      await page.goto(base + '/wide'); const wide = await page.evaluate('innerWidth') as number; assert.ok(wide === 980 || wide === 981, tag + 'trang không có thẻ viewport phải rộng 980 (981 khi tỉ lệ điểm ảnh lẻ như 2.625 làm tròn lên): ' + wide);
      /* Mở lại đúng địa chỉ đang xem: tỉ lệ thu phóng phải như lần đầu, nếu không khung nhìn lệch và cú bấm của kịch bản rơi sai chỗ. */
      const scale = () => page.evaluate('+visualViewport.scale.toFixed(3)'), s1 = await scale(); await page.goto(base + '/wide'); assert.equal(await scale(), s1, tag + 'mở lại cùng địa chỉ phải giữ tỉ lệ thu phóng của lần đầu'); await page.locator('#cuoi').click({ timeout: 5000 }); await page.waitForURL(/\?cuoi$/, { timeout: 5000 });
      say(tag, 'tắt giả lập'); // Công cụ điều khiển bảo tắt giả lập: hồ sơ vẫn là điện thoại
      await page.goto(base + '/?3'); const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }); await cdp.send('Emulation.clearDeviceMetricsOverride'); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: false }); await cdp.detach();
      await page.goto(base + '/?4'); const again: any = await page.evaluate(READ); for (const k of ['screen', 'dpr', 'inner', 'outer', 'touch', 'ontouchstart', 'coarse', 'hoverNone', 'orientation']) assert.deepEqual(again[k], m[k], tag + 'sau khi tắt giả lập: ' + k);
      await page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))'); await page.mouse.move(60, 50); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForFunction('window.ev.some((x) => x.startsWith("click"))'); assert.ok((await page.evaluate('window.ev') as string[]).includes('pointerdown:touch'), tag + 'vẫn là chạm sau khi tắt giả lập');
      say(tag, 'cửa sổ mới'); // Cửa sổ mới do trang mở cũng là điện thoại, kể cả trang trống ban đầu
      const pop: any = await page.evaluate(`(() => { const w = open('about:blank'); const v = [w.screen.width, w.screen.height, w.devicePixelRatio, w.navigator.maxTouchPoints, w.navigator.platform].join(); w.close(); return v; })()`).catch((e) => String(e)); assert.equal(pop, [ph.width, ph.height, ph.dpr, 5, 'Linux armv81'].join(), tag + 'cửa sổ mới');
      say(tag, 'đóng'); await b.close(); await t.svc.stop(p.id);
    }));
    // Mở lại: vẫn đúng máy đó
    const p = ps[0]!, ph = parsePhone(p.phone)!, r = await t.svc.start(p.id, { automation: true }), { b, page } = await attach(r.wsEndpoint!); await page.goto(`http://127.0.0.1:${web.port}/`); const m: any = await page.evaluate(READ);
    assert.deepEqual([m.model, m.screen, m.dpr, m.cores, m.mem, m.gpu], [ph.model, [ph.width, ph.height, ph.width, ph.height].join('x'), ph.dpr, ph.cores, ph.ram, `${ph.glVendor} / ${ph.glRenderer}`]); await b.close();
  } finally { web.close(); await t.dispose(); }
});

test('hồ sơ máy tính cạnh hồ sơ điện thoại: vẫn là Windows, không dính gì của điện thoại', async () => {
  const web = await server(), t = tempService([]); try {
    const d = t.svc.store.createProfile({ name: 'PC', seed: 4242, engine: t.svc.defaultEngine() }), a = t.svc.store.createProfile({ name: 'P', seed: 4243, device: 'android', engine: t.svc.defaultEngine() });
    const [rd] = await Promise.all([t.svc.start(d.id, { automation: true }), t.svc.start(a.id, { automation: true })]), { b, page } = await attach(rd.wsEndpoint!); await page.goto(`http://127.0.0.1:${web.port}/`); const m: any = await page.evaluate(READ);
    assert.ok(/Windows NT 10\.0; Win64; x64/.test(m.ua) && !/Mobile|Android/.test(m.ua), m.ua);
    assert.deepEqual({ platform: m.platform, touch: m.touch, mobile: m.mobile, uaPlatform: m.uaPlatform, architecture: m.architecture, bitness: m.bitness, model: m.model, formFactors: m.formFactors, ontouchstart: m.ontouchstart, coarse: m.coarse, fine: m.fine, windowOrientation: m.windowOrientation, connection: m.connection, contacts: m.contacts, getDisplayMedia: m.getDisplayMedia, pdf: m.pdf },
      { platform: 'Win32', touch: 0, mobile: false, uaPlatform: 'Windows', architecture: 'x86', bitness: '64', model: '', formFactors: 'Desktop', ontouchstart: false, coarse: false, fine: true, windowOrientation: undefined, connection: undefined, contacts: false, getDisplayMedia: true, pdf: true });
    assert.ok(await page.evaluate('navigator.keyboard.getLayoutMap().then((m) => m.size)') as number > 0, 'hồ sơ máy tính phải còn bố cục bàn phím');
    assert.deepEqual(await page.evaluate(CHIP), { cold: 255, f64: 255, ctor: 255, fill: 255, literal: 127 }, 'hồ sơ máy tính phải giữ kết quả của chip Intel');
    const fo: any = await page.evaluate(FONTS); assert.ok(!fo.windows.includes('Segoe UI') === false && fo.windows.includes('Calibri'), 'hồ sơ máy tính phải còn phông Windows: ' + fo.windows); assert.ok(/ANGLE \(/.test(m.gpu), m.gpu); assert.ok(m.dpr === 1 || m.dpr > 0); assert.equal(web.headers['/']['sec-ch-ua-mobile'], '?0'); await b.close();
  } finally { web.close(); await t.dispose(); }
});
