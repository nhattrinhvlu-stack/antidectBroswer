// Runs in the page, an iframe and a worker; returns what a site can read.
async function probeCommon() {
  const h = async (d) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
  const n = navigator, o = {};
  o.ua = n.userAgent; o.platform = n.platform; o.langs = n.languages.join(); o.cores = n.hardwareConcurrency; o.mem = n.deviceMemory;
  o.webdriver = n.webdriver; o.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; o.offset = new Date().getTimezoneOffset();
  o.locale = Intl.DateTimeFormat().resolvedOptions().locale;
  if (n.userAgentData) { const u = await n.userAgentData.getHighEntropyValues(['platformVersion', 'fullVersionList', 'architecture']); o.brands = u.fullVersionList.map((b) => b.brand + ' ' + b.version).join('|'); o.uaPlatform = u.platform + ' ' + u.platformVersion + ' ' + u.architecture; }
  const c = new OffscreenCanvas(240, 60), x = c.getContext('2d');
  x.fillStyle = '#f60'; x.fillRect(100, 1, 62, 20); x.fillStyle = '#069'; x.font = '16px Arial'; x.fillText('Cwm fjord ạ 😃', 2, 20);
  const px = () => h(x.getImageData(0, 0, 240, 60).data);
  o.canvas = await px(); o.canvasRepeat = (await px()) === o.canvas; o.textWidth = x.measureText('mmmwwwlli').width;
  const g = new OffscreenCanvas(64, 64).getContext('webgl');
  if (g) {
    const e = g.getExtension('WEBGL_debug_renderer_info'); o.gpu = e && g.getParameter(e.UNMASKED_VENDOR_WEBGL) + ' / ' + g.getParameter(e.UNMASKED_RENDERER_WEBGL);
    const s = (t, src) => { const q = g.createShader(t); g.shaderSource(q, src); g.compileShader(q); return q; };
    const p = g.createProgram(); g.attachShader(p, s(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0,1);}')); g.attachShader(p, s(g.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;void main(){gl_FragColor=vec4(v*.5+.5,.3,1);}'));
    g.linkProgram(p); g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 0, 1]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); g.drawArrays(g.TRIANGLES, 0, 3);
    const b = new Uint8Array(16384); g.readPixels(0, 0, 64, 64, g.RGBA, g.UNSIGNED_BYTE, b); o.webgl = await h(b);
  }
  return o;
}
async function probePage(rtcMs = 2500) {
  const o = await probeCommon();
  const h = async (d) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
  o.screen = [screen.width, screen.height, screen.availWidth, screen.availHeight, screen.colorDepth, devicePixelRatio].join('x');
  o.window = [outerWidth, outerHeight, innerWidth, innerHeight].join('x'); o.plugins = navigator.plugins.length; o.touch = navigator.maxTouchPoints; o.chromeObj = typeof window.chrome;
  const a = new OfflineAudioContext(1, 5000, 44100); o.sampleRate = a.sampleRate; const os = a.createOscillator(), cp = a.createDynamicsCompressor(); os.type = 'triangle'; os.frequency.value = 1e4; os.connect(cp); cp.connect(a.destination); os.start(); o.audio = await h((await a.startRendering()).getChannelData(0));
  const el = document.createElement('span'); el.textContent = 'mmmMMMwwwlli'; el.style.cssText = 'position:absolute;font-size:72.3px;font-family:Arial'; document.body.append(el); const r = el.getBoundingClientRect(); o.rects = r.width + 'x' + r.height;
  const base = {}; const w = (f) => { el.style.fontFamily = f; return el.offsetWidth + ',' + el.offsetHeight; }; const bs = ['monospace', 'serif']; bs.forEach((b) => (base[b] = w(b)));
  o.fonts = ['Arial', 'Calibri', 'Cambria', 'Consolas', 'Segoe UI', 'Tahoma', 'Verdana', 'Georgia', 'Comic Sans MS', 'Impact', 'Ebrima', 'Gabriola', 'Bahnschrift', 'Segoe UI Emoji', 'Helvetica Neue', 'Ubuntu', 'Menlo', 'Marlett', 'Constantia', 'Corbel', 'Candara', 'MS Gothic', 'SimSun', 'Malgun Gothic', 'Sylfaen'].filter((f) => bs.some((b) => w(`"${f}",${b}`) !== base[b])).join(); el.remove();
  o.voices = speechSynthesis.getVoices().length;
  o.rtc = await new Promise((res) => { const out = new Set(), pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }); pc.createDataChannel('x'); pc.onicecandidate = (e) => { if (e.candidate) out.add(e.candidate.candidate.split(' ').slice(4, 8).join(' ')); }; pc.createOffer().then((d) => pc.setLocalDescription(d)); setTimeout(() => { pc.close(); res([...out].join(';')); }, rtcMs); });
  return o;
}
