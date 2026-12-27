import { chromium } from 'playwright-core'; import { createServer } from 'node:http'; import { readFileSync, rmSync, writeFileSync } from 'node:fs'; import { resolve } from 'node:path';
const js = readFileSync('tests/lab/probe.js', 'utf8');
const srv = createServer((q, r) => { if (q.url === '/w.js') { r.setHeader('content-type', 'text/javascript'); return r.end(js + ';probeCommon().then(postMessage)'); } r.setHeader('content-type', 'text/html'); r.end('<!doctype html><script>' + js + '</script><body>' + (q.url === '/f' ? '' : '<iframe src=/f></iframe>')); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/`;
const FP = resolve('.data/engines/150.0.7871.186/ungoogled-chromium_150.0.7871.186-1.1_windows_x64/chrome.exe'), GC = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const base = ['--fingerprint-brand=Chrome', '--fingerprint-platform=windows'];
const REAL = ['--disable-spoofing=canvas,gpu', ...base], MIX = ['--disable-spoofing=canvas', '--disable-features=WebGPUService,WebGPU', '--disable-blink-features=WebGPU', ...base];
const runs = [['chrome', GC, []], ['real1', FP, ['--fingerprint=111111', ...REAL]], ['real1b', FP, ['--fingerprint=111111', ...REAL]], ['real2', FP, ['--fingerprint=987654321', ...REAL, '--timezone=America/New_York', '--lang=en-US', '--accept-lang=en-US,en']], ['mix1', FP, ['--fingerprint=111111', ...MIX]], ['mix2', FP, ['--fingerprint=987654321', ...MIX]], ['mix3', FP, ['--fingerprint=55555', ...MIX]]];
const out = {};
await Promise.all(runs.map(async ([name, exe, args]) => {
  const dir = resolve('.data/lab/' + name); rmSync(dir, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: exe, headless: false, viewport: null, args, ignoreDefaultArgs: ['--enable-automation', '--force-color-profile=srgb', '--hide-scrollbars', '--mute-audio'] });
  try { const p = await ctx.newPage(); await p.goto(url); await p.waitForTimeout(800); const main = await p.evaluate(() => probePage()); main.webgpu = await p.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? a.info.vendor + '/' + a.info.architecture : navigator.gpu ? 'no adapter' : 'no api'; }); main.codecs = await p.evaluate(() => ['video/mp4; codecs="avc1.42E01E"', 'audio/mp4; codecs="mp4a.40.2"', 'video/webm; codecs="vp9"'].map((c) => document.createElement('video').canPlayType(c) || 'no').join()); main.drm = await p.evaluate(() => navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]).then(() => 'yes', () => 'no')); const frame = await p.frames()[1].evaluate(() => probeCommon()); const worker = await p.evaluate(() => new Promise((r, j) => { const w = new Worker('/w.js'); w.onmessage = (e) => r(e.data); w.onerror = j; }));
    const diff = {}; for (const k in frame) { if (frame[k] !== main[k]) diff['frame.' + k] = frame[k]; if (worker[k] !== main[k]) diff['worker.' + k] = worker[k]; } out[name] = { ...main, _mismatch: diff }; } catch (e) { out[name] = { error: String(e) }; } finally { await ctx.close(); }
}));
srv.close(); writeFileSync('.data/lab/explore.json', JSON.stringify(out, null, 1));
for (const k of Object.keys(out.real1)) { console.log('## ' + k); for (const n of runs.map((r) => r[0])) console.log('  ' + n.padEnd(7), typeof out[n]?.[k] === 'object' ? JSON.stringify(out[n][k]) : out[n]?.[k]); }
for (const n in out) if (out[n].error) console.log(n, out[n].error);
