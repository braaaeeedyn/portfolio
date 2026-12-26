// ascii.js: the tiny-character painter. Everything on the page that looks like a picture is drawn by this.
//
// It turns any picture (an image, a video frame, another canvas) into a grid of very small coloured
// characters. One hidden WebGL canvas does the work and the result is copied onto ordinary 2D canvases,
// so any number of them can be on the page.
//
// Two looks ("mode"):
//   photo  the picture keeps its own colours. Every cell is filled with a darker shade of its colour and
//          carries a brighter character; brighter cells get denser characters. Cells where the source
//          is transparent stay empty, so a scene in photo mode can clip a photo to a shape.
//   ink    for drawings. The source's alpha is the ink: alpha 0 leaves the cell empty so the page shows
//          through, alpha 1 gives the densest character. The source's colour is the colour of the ink.
//
// What you call:
//   mount(host, source, opts)  keeps a picture painted in `host` (a positioned element with a real size).
//                              `source` is an image, ImageBitmap, canvas, video, or a function returning
//                              one (or a promise of one). It is painted when it comes near the screen,
//                              repainted when the host changes size, and let go when it is far away.
//                              A video is painted every frame while it is near, and played and paused
//                              with it. Returns { canvas, update(opts), setSource(src), repaint(),
//                              wake(), sleep(), destroy() }.
//   scene(host, draw, opts)    an animated drawing. `draw(ctx, w, h, t, pointer)` is given a 2D context
//                              to draw on with ordinary canvas calls, in the host's own CSS pixels
//                              (w by h), the time in seconds, and the pointer { x, y, down, inside } in
//                              the same pixels. The drawing is cleared before every call. It is shown as
//                              characters, in ink mode unless opts.mode says otherwise. Anything thinner
//                              than a character disappears, so draw chunky. opts.fps (default 30),
//                              opts.still (a time: draw that one moment and stop). Returns the same
//                              handle as mount.
//   text(host, string, opts)   a big heading made of characters, fitted to the host. opts.colors is the
//                              top-to-bottom gradient, opts.font, opts.weight, opts.align.
//   paint(canvas, source, opts) one painting, now, with no bookkeeping. Returns { cols, rows, cw, ch }.
//   metrics(cell)              { dpr, cw, ch }: the size of one character in canvas pixels.
//
// opts everywhere: mode ('photo' | 'ink'), cell (character height in CSS pixels, default `cell`),
// fit ('cover' | 'fill'), focus ([x, y] from 0 to 1: the part a cover crop keeps), ink (photo mode: how
// strongly the characters stand out, 0 to 1), gamma, duo ([dark, light] CSS colours: recolour by
// brightness), manual (true: never woken or put to sleep by scrolling; call wake() yourself).
//
// `reduced` is true when the visitor asked for less motion: scenes then draw one moment (opts.still, or
// 1 s) and stop. Setting `freeze.at` to a number does the same for every scene, at that time.

export const FONT = 'ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace';
const ROUND = 'ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Segoe UI",system-ui,sans-serif';
const CANDIDATES = " .'`,:;-~_!^\"+<>i|/\\()1{}[]?lIrtfjcvxzunoesyTLJCYFkhaqpbdwmAXUOZQ0GHKSEPRDNB8%&WM#@$";
const LEVELS = 22;
const MAX_DPR = 2;

export let cell = 4.5;
export function setCell(px) { if (px > 1 && px < 40) cell = px; }
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const freeze = { at: null };

export function metrics(c = cell) {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const ch = Math.max(5, Math.round(c * dpr));
  const cw = Math.max(3, Math.round(ch * 0.6));
  return { dpr, cw, ch };
}

// ---------------------------------------------------------------- the WebGL painter

const VERT = `attribute vec2 p; varying vec2 v;
void main() { v = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `precision highp float;
varying vec2 v;
uniform sampler2D uSrc, uAtlas;
uniform vec2 uGrid;
uniform float uN, uMode, uInk, uGamma, uDuo;
uniform vec3 uLo, uHi;
void main() {
  vec2 g = v * uGrid;
  vec2 f = fract(g);
  vec4 s = texture2D(uSrc, (floor(g) + .5) / uGrid);
  vec3 col = s.rgb;
  float lum = dot(col, vec3(.299, .587, .114));
  col = mix(col, mix(uLo, uHi, lum), uDuo);
  float d = uMode < .5 ? pow(lum, uGamma) : s.a;
  float gi = floor(clamp(d, 0., 1.) * (uN - 1.) + .5);
  float cov = texture2D(uAtlas, vec2((gi + f.x) / uN, f.y)).r;
  if (uMode < .5) {
    vec3 bg = col * (1. - .40 * uInk);
    vec3 fg = min(col * (1. + .32 * uInk) + .06 * uInk, vec3(1.));
    float a = step(.5, s.a);
    gl_FragColor = vec4(mix(bg, fg, cov) * a, a);
  } else {
    float a = cov * step(.02, s.a);
    gl_FragColor = vec4(col * a, a);
  }
}`;

let gl = null, glc = null, U = null, srcTex = null, glBroken = false;
const atlases = new Map();

function initGL() {
  if (gl || glBroken) return gl;
  glc = document.createElement('canvas');
  glc.width = glc.height = 64;
  const g = glc.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!g) { glBroken = true; return null; }
  const compile = (type, text) => {
    const sh = g.createShader(type);
    g.shaderSource(sh, text); g.compileShader(sh);
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(sh));
    return sh;
  };
  const prog = g.createProgram();
  g.attachShader(prog, compile(g.VERTEX_SHADER, VERT));
  g.attachShader(prog, compile(g.FRAGMENT_SHADER, FRAG));
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog));
  g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(prog, 'p');
  g.enableVertexAttribArray(loc);
  g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  g.disable(g.BLEND);
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  U = {};
  for (const n of ['uSrc', 'uAtlas', 'uGrid', 'uN', 'uMode', 'uInk', 'uGamma', 'uDuo', 'uLo', 'uHi']) U[n] = g.getUniformLocation(prog, n);
  g.uniform1i(U.uSrc, 0);
  g.uniform1i(U.uAtlas, 1);
  gl = g;
  srcTex = makeTex();
  atlases.clear();
  glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; atlases.clear(); });
  return gl;
}

function makeTex() {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

// The characters, measured for how much of a cell each one fills, thinned to LEVELS even steps
// and drawn side by side at exactly the size they are shown.
function atlas(cw, ch) {
  const key = cw + 'x' + ch;
  if (atlases.has(key)) return atlases.get(key);
  const probe = document.createElement('canvas');
  probe.width = cw; probe.height = ch;
  const px = probe.getContext('2d', { willReadFrequently: true });
  px.font = `bold 100px ${FONT}`;
  const advance = px.measureText('M').width / 100 || 0.6;
  // Taller than the cell is wide for, then squeezed sideways: capitals fill the cell's height, so rows
  // of characters do not leave empty stripes between them.
  const TALL = 1.22;
  const size = Math.min(ch, cw / advance) * TALL;
  const font = `bold ${size}px ${FONT}`;
  const put = (ctx, chr, x) => {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, 0, cw, ch); ctx.clip();
    ctx.font = font; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.translate(x + cw / 2, ch * 0.87);
    ctx.scale(1 / TALL, 1);
    ctx.fillText(chr, 0, 0);
    ctx.restore();
  };
  const measured = [...new Set(CANDIDATES)].map((chr) => {
    px.clearRect(0, 0, cw, ch);
    put(px, chr, 0);
    const d = px.getImageData(0, 0, cw, ch).data;
    let sum = 0;
    for (let i = 3; i < d.length; i += 4) sum += d[i];
    return { chr, fill: sum / (255 * cw * ch) };
  }).sort((a, b) => a.fill - b.fill);
  const top = measured[measured.length - 1].fill;
  const picks = [];
  for (let i = 0; i < LEVELS; i++) {
    const want = top * i / (LEVELS - 1);
    let best = measured[0];
    for (const m of measured) if (Math.abs(m.fill - want) < Math.abs(best.fill - want)) best = m;
    if (!picks.includes(best)) picks.push(best);
  }
  const sheet = document.createElement('canvas');
  sheet.width = picks.length * cw; sheet.height = ch;
  const sx = sheet.getContext('2d');
  sx.fillStyle = '#000'; sx.fillRect(0, 0, sheet.width, ch);
  picks.forEach((p, i) => put(sx, p.chr, i * cw));
  gl.activeTexture(gl.TEXTURE1);
  const tex = makeTex();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  gl.activeTexture(gl.TEXTURE0);
  const a = { tex, n: picks.length, chars: picks.map((p) => p.chr).join('') };
  atlases.set(key, a);
  return a;
}

const rgbCache = new Map();
function rgb(color) {
  if (rgbCache.has(color)) return rgbCache.get(color);
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = color; x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  const out = [d[0] / 255, d[1] / 255, d[2] / 255];
  rgbCache.set(color, out);
  return out;
}

// ---------------------------------------------------------------- shrinking a picture to one pixel per character

const small = document.createElement('canvas');
const smallCtx = small.getContext('2d');
const halves = [document.createElement('canvas'), document.createElement('canvas')];

function sizeOf(src) {
  return [src.videoWidth || src.naturalWidth || src.width || 0, src.videoHeight || src.naturalHeight || src.height || 0];
}

function shrink(src, cols, rows, aspect, fit, focus) {
  const [iw, ih] = sizeOf(src);
  if (!iw || !ih) return null;
  if (fit === 'fill' && iw === cols && ih === rows && src instanceof HTMLCanvasElement) return src;
  let x = 0, y = 0, w = iw, h = ih;
  if (fit !== 'fill') {
    const [fx, fy] = focus || [0.5, 0.4];
    if (iw / ih > aspect) { w = ih * aspect; x = (iw - w) * fx; } else { h = iw / aspect; y = (ih - h) * fy; }
  }
  // Halve in steps first: one big jump down skips most of the pixels in some browsers.
  let from = src, turn = 0;
  while (w / cols > 2.5 && h / rows > 2.5) {
    const c = halves[turn++ % 2];
    const nw = Math.ceil(w / 2), nh = Math.ceil(h / 2);
    c.width = nw; c.height = nh;
    c.getContext('2d').drawImage(from, x, y, w, h, 0, 0, nw, nh);
    from = c; x = 0; y = 0; w = nw; h = nh;
  }
  small.width = cols; small.height = rows;
  smallCtx.imageSmoothingQuality = 'high';
  smallCtx.drawImage(from, x, y, w, h, 0, 0, cols, rows);
  return small;
}

// ---------------------------------------------------------------- painting

function layout(cssW, cssH, c) {
  const { dpr, cw, ch } = metrics(c);
  const cols = Math.max(1, Math.round(cssW * dpr / cw));
  const rows = Math.max(1, Math.round(cssH * dpr / ch));
  return { dpr, cw, ch, cols, rows, W: cols * cw, H: rows * ch };
}

export function paint(canvas, source, o = {}) {
  const cssW = o.width ?? canvas.clientWidth, cssH = o.height ?? canvas.clientHeight;
  if (!cssW || !cssH || !source) return null;
  const L = layout(cssW, cssH, o.cell);
  const mode = o.mode === 'ink' ? 1 : 0;
  const tiny = shrink(source, L.cols, L.rows, L.W / L.H, o.fit ?? (mode ? 'fill' : 'cover'), o.focus);
  if (!tiny) return null;
  if (canvas.width !== L.W || canvas.height !== L.H) { canvas.width = L.W; canvas.height = L.H; }
  const ctx = canvas.getContext('2d');
  if (!initGL()) {
    // No WebGL: show the picture as plain blocks, one per character.
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, L.W, L.H);
    ctx.drawImage(tiny, 0, 0, L.cols, L.rows, 0, 0, L.W, L.H);
    return L;
  }
  if (glc.width < L.W || glc.height < L.H) {
    glc.width = Math.max(glc.width, L.W);
    glc.height = Math.max(glc.height, L.H);
  }
  const a = atlas(L.cw, L.ch);
  gl.viewport(0, 0, L.W, L.H);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, a.tex);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tiny);
  gl.uniform2f(U.uGrid, L.cols, L.rows);
  gl.uniform1f(U.uN, a.n);
  gl.uniform1f(U.uMode, mode);
  gl.uniform1f(U.uInk, o.ink ?? 0.85);
  gl.uniform1f(U.uGamma, o.gamma ?? 0.9);
  gl.uniform1f(U.uDuo, o.duo ? 1 : 0);
  if (o.duo) { gl.uniform3fv(U.uLo, rgb(o.duo[0])); gl.uniform3fv(U.uHi, rgb(o.duo[1])); }
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  // The painting sits in the bottom-left corner of the WebGL canvas; copy it out before the frame ends.
  ctx.globalCompositeOperation = 'copy';
  ctx.drawImage(glc, 0, glc.height - L.H, L.W, L.H, 0, 0, L.W, L.H);
  ctx.globalCompositeOperation = 'source-over';
  return L;
}

// ---------------------------------------------------------------- pictures that look after themselves

const live = new Map();
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const s = live.get(e.target);
    if (s && !s.o.manual) (e.isIntersecting ? wake : sleep)(s);
  }
}, { rootMargin: '120% 0px 120% 0px' });
const ro = new ResizeObserver((entries) => {
  for (const e of entries) {
    const s = live.get(e.target);
    if (s && s.awake && s.src) requestAnimationFrame(() => s.awake && s.src && draw(s, performance.now()));
  }
});

function wake(s) {
  if (s.awake || s.dead) return;
  s.awake = true;
  const ready = (src) => {
    if (!s.awake || s.dead) return;
    s.src = src;
    const video = !s.draw && src instanceof HTMLVideoElement;
    if (!s.draw) s.loop = video;
    if (video && !reduced) src.play().catch(() => {});
    s.t0 ??= performance.now();
    s.seen = null;
    cancelAnimationFrame(s.raf);
    draw(s, performance.now());
    if (s.loop) s.raf = requestAnimationFrame((n) => tick(s, n));
  };
  if (s.src) ready(s.src);
  else {
    Promise.resolve(typeof s.source === 'function' ? s.source() : s.source)
      .then(ready, (err) => { s.awake = false; s.host.classList.add('is-broken'); console.error('ascii: could not load a picture', err); });
  }
}

function sleep(s) {
  if (!s.awake) return;
  s.awake = false;
  cancelAnimationFrame(s.raf);
  if (s.src instanceof HTMLVideoElement) s.src.pause();
  if (typeof s.source === 'function') s.src = null;
  s.canvas.width = s.canvas.height = 0;
  s.host.classList.remove('is-painted');
}

function tick(s, now) {
  if (!s.awake || s.dead || !s.loop) return;
  s.raf = requestAnimationFrame((n) => tick(s, n));
  const gap = 1000 / (s.o.fps || 30);
  if (now - s.last < gap - 3) return;
  if (!s.draw) {
    // A video that has not moved on (paused, or between its own frames) is already painted.
    if (s.src.currentTime === s.seen) return;
    s.seen = s.src.currentTime;
  }
  draw(s, now);
}

function draw(s, now) {
  s.last = now;
  const w = s.host.clientWidth, h = s.host.clientHeight;
  if (!w || !h) return;
  let src = s.src;
  if (s.draw) {
    const L = layout(w, h, s.o.cell);
    if (src.width !== L.cols || src.height !== L.rows) { src.width = L.cols; src.height = L.rows; }
    const ctx = src.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, L.cols, L.rows);
    ctx.setTransform(L.cols / w, 0, 0, L.rows / h, 0, 0);
    const still = freeze.at ?? (reduced || s.o.still != null ? (s.o.still ?? 1) : null);
    s.draw(ctx, w, h, still ?? (now - s.t0) / 1000, s.pointer);
  } else if (src instanceof HTMLVideoElement && src.readyState < 2) return;
  if (paint(s.canvas, src, { ...s.o, width: w, height: h, fit: s.draw ? 'fill' : s.o.fit })) s.host.classList.add('is-painted');
}

function handle(s) {
  return {
    canvas: s.canvas,
    update(o) { Object.assign(s.o, o); if (s.awake && s.src) draw(s, performance.now()); },
    setSource(src) { s.source = src; s.src = null; if (s.awake) { s.awake = false; wake(s); } },
    repaint() { if (s.awake && s.src) draw(s, performance.now()); },
    wake() { wake(s); },
    sleep() { sleep(s); },
    destroy() { sleep(s); s.dead = true; io.unobserve(s.host); ro.unobserve(s.host); live.delete(s.host); s.canvas.remove(); },
  };
}

function register(host, s) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ascii';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  Object.assign(s, { host, canvas, awake: false, dead: false, src: null, raf: 0, last: 0, t0: null });
  live.set(host, s);
  io.observe(host);
  ro.observe(host);
  return handle(s);
}

export function mount(host, source, opts = {}) {
  return register(host, { source, o: { mode: 'photo', ...opts }, draw: null, loop: false });
}

export function scene(host, drawFn, opts = {}) {
  const o = { mode: 'ink', ...opts };
  const s = { source: document.createElement('canvas'), o, draw: drawFn, pointer: { x: 0, y: 0, down: false, inside: false } };
  s.loop = !(reduced || o.still != null || freeze.at != null);
  const move = (e) => {
    const r = host.getBoundingClientRect();
    s.pointer.x = e.clientX - r.left; s.pointer.y = e.clientY - r.top; s.pointer.inside = true;
  };
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerdown', (e) => { move(e); s.pointer.down = true; });
  host.addEventListener('pointerup', () => { s.pointer.down = false; });
  host.addEventListener('pointerleave', () => { s.pointer.inside = false; s.pointer.down = false; });
  return register(host, s);
}

export function text(host, string, opts = {}) {
  const lines = String(string).split('\n');
  if (!host.hasAttribute('aria-label')) { host.setAttribute('role', 'img'); host.setAttribute('aria-label', lines.join(' ')); }
  return scene(host, (ctx, w, h) => {
    const family = opts.font ?? ROUND, weight = opts.weight ?? 900, lh = opts.lineHeight ?? 1;
    ctx.font = `${weight} 100px ${family}`;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width)) / 100;
    const size = Math.min(w / widest * 0.98, h / (lines.length * lh) * 0.98);
    ctx.font = `${weight} ${size}px ${family}`;
    const align = opts.align ?? 'center';
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    const colors = opts.colors ?? ['#ff3d7f', '#e0193f'];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    colors.forEach((c, i) => grad.addColorStop(colors.length > 1 ? i / (colors.length - 1) : 0, c));
    ctx.fillStyle = grad;
    const x = align === 'left' ? 0 : align === 'right' ? w : w / 2;
    lines.forEach((l, i) => ctx.fillText(l, x, h / 2 + (i - (lines.length - 1) / 2) * size * lh));
  }, { still: 0, ...opts });
}
