// viewer.js: the carousel, and the one place on the page where the real photograph is shown.
//
// Pressing a photo or a clip anywhere on the page opens this full-screen dialog on the dark stage. A
// photo arrives as coarse characters and develops into the real picture; a clip plays as real video.
// Swiping, the arrow keys and the side buttons step through the list, which goes round at its ends.
// Holding a finger on a photo shows it in characters for as long as it is held.
//
//   Viewer.init(root, manifest, api)   builds the dialog in <div id="viewer">. lib.js imports this file,
//                                      so this file must not import lib.js: the painter, the vault and
//                                      el() are taken from api here.
//   Viewer.open(list, index, origin)   opens on list[index]. list holds photos and clips from the
//                                      manifest (a clip is the one with `v`). origin is the element that
//                                      was pressed: the picture grows out of it, shrinks back into it,
//                                      and focus returns to it on closing.
//
// For testing, after '#': open=y1:3 (or booth:0) opens that list at that place once the page is
// built; look=chars starts in the character look and stays in it.

const GAP = 24;         // CSS pixels of dark between one picture and the next
const REVEAL = 620;     // ms for a photo to develop
const FLIP = 220;       // ms to change between the two looks
const HOLD = 220;       // ms a press must rest on a photo before it counts as holding
const STAY = 4000;      // ms each picture stays up in the slideshow

let Ascii, Vault, el, root, stage, track, strip, count, lookBtn, pauseBtn, showBtn, ease;
let list = null, index = 0, first = 0, origin = null, opener = null;
let slides = {};                           // the pictures in the row, by place: -1, 0 (on show), 1
let thumbs = [];                           // the painter's handles for the strip
let look = 'photo', startLook = 'photo';   // the look photos rest in: 'photo' or 'chars'
let dpr = 1, fine = 5, chars = 9, coarse = 20;   // character heights, in device pixels
let pad = 0, pos = 0, gliding = null, press = null, tap = null, leaving = null;
let playing = false, quiet = false, timer = 0;
const seen = new WeakSet();                // photos that have developed once already
const wide = matchMedia('(min-width: 900px) and (min-height: 600px)');

const mod = (i) => ((i % list.length) + list.length) % list.length;
const other = () => (look === 'photo' ? 'chars' : 'photo');
const all = () => Object.values(slides);

// Built from the three numbers: new Date('2024-03-02') means midnight in Greenwich, which is the day
// before in the Americas.
function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// A file is asked for three times before giving up: a phone on a weak signal drops requests.
async function fetched(get) {
  for (let tries = 1; ; tries++) {
    try { return await get(); } catch (err) {
      if (tries === 3) throw err;
      await new Promise((again) => setTimeout(again, 1000 * tries));
    }
  }
}

// ---------------------------------------------------------------- one picture

// Paints a slide's picture in characters `ch` device pixels tall. The height is remembered, so a
// picture still on its way is painted the moment it lands.
function paint(s, ch) {
  s.ch = ch;
  const src = s.big || s.small;
  if (src) Ascii.paint(s.canvas, src, { cell: ch / dpr, width: s.w, height: s.h, fit: 'fill' });
}

// Steps the character height to `to`, by equal ratios so it reads as one steady pull into focus.
function develop(s, to, ms, then) {
  cancelAnimationFrame(s.raf);
  const from = s.ch;
  if (Ascii.reduced || from === to) { paint(s, to); then?.(); return; }
  let t0 = null;
  const tick = (now) => {
    t0 ??= now;
    const k = Math.min(1, (now - t0) / ms);
    const ch = Math.round(from * (to / from) ** k);
    if (ch !== s.ch) paint(s, ch);
    if (k < 1) s.raf = requestAnimationFrame(tick); else then?.();
  };
  s.raf = requestAnimationFrame(tick);
}

// Brings a photo to one of its two looks. The photo look needs the large file, so it waits for it.
function showAs(s, want, ms) {
  s.want = want;
  if (want === 'chars') {
    s.frame.classList.remove('is-real');
    develop(s, chars, ms);
  } else {
    s.ready.then(() => {
      if (s.want === 'photo' && !s.dead) develop(s, fine, ms, () => s.frame.classList.add('is-real'));
    }, () => {});
  }
}

// How a picture waits beside the one on show: as it was left if it has been seen, coarse if not.
function rest(s) {
  cancelAnimationFrame(s.raf);
  if (s.video) { paint(s, chars); return; }
  const done = seen.has(s.item);
  s.want = look;
  s.frame.classList.toggle('is-real', done && look === 'photo');
  paint(s, !done ? coarse : look === 'photo' ? fine : chars);
}

// The picture going on show. A photo develops the first time it is seen, and every time (`fresh`) in
// the slideshow. A clip starts playing.
function arrive(s, fresh) {
  s.live = true;
  if (s.video) {
    s.ready.then(() => { if (s.live) s.video.play().catch(() => {}); }, () => {});
    return;
  }
  if (!fresh && seen.has(s.item)) return;
  seen.add(s.item);
  cancelAnimationFrame(s.raf);
  s.frame.classList.remove('is-real');
  paint(s, coarse);
  showAs(s, look, REVEAL);
}

function leave(s) {
  s.live = false;
  s.video?.pause();
}

function makeSlide(i) {
  const item = list[mod(i)];
  const canvas = el('canvas', { class: 'v-chars', 'aria-hidden': 'true' });
  const frame = el('div', { class: 'v-frame' }, canvas);
  const cap = item.date ? el('figcaption', { class: 'v-cap' }, el('p', { class: 'v-date', text: longDate(item.date) })) : null;
  const s = { item, frame, canvas, cap, el: el('figure', { class: 'v-slide' }, frame, cap), ch: 0, raf: 0 };
  fetched(() => Vault.image(item.t ?? item.p)).then((bitmap) => {
    s.small = bitmap;
    if (!s.dead && !s.big) paint(s, s.ch);
  }, () => {});
  if (item.v) {
    const video = s.video = el('video', { class: 'v-real', muted: true, loop: true, playsinline: true, 'aria-label': `Clip ${item.n}` });
    video.muted = true;               // the attribute alone does not mute a video made in script
    frame.append(video);
    video.addEventListener('playing', () => frame.classList.add('is-real'), { once: true });
    for (const type of ['play', 'pause']) video.addEventListener(type, () => { if (s.live) words(); });
    s.ready = fetched(() => Vault.url(item.v, 'video/mp4')).then((url) => { video.src = url; });
  } else {
    const img = el('img', { class: 'v-real', alt: `Photo ${item.n}`, draggable: 'false' });
    s.ready = fetched(() => Vault.url(item.f))
      .then((url) => new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url; }))
      .then(() => img.decode().catch(() => {}))   // decoded now, so the first painting does not stall
      .then(() => {
        s.big = img;
        frame.append(img);
        if (!s.dead && !frame.classList.contains('is-real')) paint(s, s.ch);
      });
  }
  s.ready.catch(() => frame.classList.add('is-lost'));   // the characters stay up, with a line saying so
  return s;
}

function add(i) {
  const s = makeSlide(i);
  track.append(s.el);
  size(s);
  rest(s);
  return s;
}

function kill(s) {
  s.dead = true;
  leave(s);
  cancelAnimationFrame(s.raf);
  if (s.video) { s.video.removeAttribute('src'); s.video.load(); }   // gives the decoder back
  s.el.remove();
}

// The largest size at which the whole picture fits in the stage, above its own date.
function size(s) {
  const room = stage.clientHeight - (s.cap ? s.cap.offsetHeight : 0);
  const shape = s.item.w / s.item.h;
  const h = Math.max(1, Math.min(room, (stage.clientWidth - 2 * pad) / shape)), w = h * shape;
  if (w === s.w && h === s.h) return;
  s.w = w; s.h = h;
  s.frame.style.width = `${w}px`;
  s.frame.style.height = `${h}px`;
  if (s.ch) paint(s, s.ch);
}

// ---------------------------------------------------------------- the row of pictures

function seat() {
  const stride = root.clientWidth + GAP;
  for (const at of [-1, 0, 1]) {
    const s = slides[at];
    if (!s) continue;
    s.el.style.transform = at ? `translate3d(${at * stride}px,0,0)` : '';
    if (at) s.el.setAttribute('aria-hidden', 'true'); else s.el.removeAttribute('aria-hidden');
  }
}

function fit() {
  pad = parseFloat(getComputedStyle(stage).getPropertyValue('--pad')) || 0;
  all().forEach(size);
  seat();
}

function place(x) {
  pos = x;
  track.style.transform = x ? `translate3d(${x}px,0,0)` : '';
}

// Stops a glide where it has got to and says where that is, so a new press or step carries straight on
// from there and quick swipes run into one another.
function grab() {
  if (!gliding) return pos;
  const x = new DOMMatrix(getComputedStyle(track).transform).m41;
  gliding.cancel();
  gliding = null;
  place(x);
  return x;
}

function glide(x) {
  const from = grab();
  place(x);
  if (Ascii.reduced || from === x) return;
  const anim = gliding = track.animate({ transform: [`translate3d(${from}px,0,0)`, `translate3d(${x}px,0,0)`] }, { duration: 460, easing: ease });
  anim.onfinish = () => { if (gliding === anim) gliding = null; };
}

// The row is rearranged around the new picture at once and shifted so that nothing is seen to jump;
// the glide that follows only brings it to rest.
function step(dir, fresh) {
  if (list.length < 2) { glide(0); return; }
  const x = grab();
  leave(slides[0]);
  kill(slides[-dir]);
  slides[-dir] = slides[0];
  slides[0] = slides[dir];
  slides[dir] = add(index + 2 * dir);
  index = mod(index + dir);
  seat();
  place(x + dir * (root.clientWidth + GAP));
  arrive(slides[0], fresh);
  words();
  mark();
  glide(0);
}

// Starts the row again around list[i]: on opening, and when a thumbnail is pressed.
function show(i) {
  grab();
  all().forEach(kill);
  index = i;
  slides = {};
  for (const at of list.length > 1 ? [-1, 0, 1] : [0]) slides[at] = add(i + at);
  place(0);
  seat();
  arrive(slides[0]);
  words();
  mark(true);
}

// ---------------------------------------------------------------- the words and buttons around it

function words() {
  const video = slides[0].video;
  count.textContent = `${index + 1} / ${list.length}`;
  lookBtn.hidden = !!video;
  pauseBtn.hidden = !video;
  lookBtn.textContent = other() === 'chars' ? 'characters' : 'photo';
  pauseBtn.textContent = video?.paused ? 'play' : 'pause';
  showBtn.textContent = playing ? 'stop' : 'slideshow';
}

function flip() {
  look = other();
  for (const at of [-1, 1]) if (slides[at]) rest(slides[at]);
  showAs(slides[0], look, FLIP);
  words();
}

function toggleClip() {
  const video = slides[0].video;
  if (video.paused) video.play().catch(() => {}); else video.pause();
}

function startShow() {
  playing = true;
  arrive(slides[0], true);
  wait();
  words();
}

function wait() {
  const { item } = slides[0];
  clearTimeout(timer);
  timer = setTimeout(() => { step(1, true); wait(); }, item.v ? Math.max(STAY, item.dur * 1000) : STAY);
}

function stopShow() {
  playing = false;
  clearTimeout(timer);
  words();
}

function buildStrip() {
  for (const t of thumbs) t.destroy();
  strip.replaceChildren();
  thumbs = [];
  strip.hidden = !wide.matches || list.length < 2;
  if (strip.hidden) return;
  list.forEach((item, i) => {
    const thumb = el('button', {
      class: 'v-thumb', type: 'button', tabindex: '-1', 'aria-label': `${item.v ? 'Clip' : 'Photo'} ${i + 1}`,
      onclick: () => { if (i !== index) show(i); },
    });
    strip.append(thumb);
    thumbs.push(Ascii.mount(thumb, () => Vault.image(item.t ?? item.p), { cell: fine / dpr }));
  });
}

function mark(atOnce) {
  const kids = strip.children;
  for (let i = 0; i < kids.length; i++) {
    if (i === index) kids[i].setAttribute('aria-current', 'true'); else kids[i].removeAttribute('aria-current');
  }
  const now = kids[index];
  if (now) strip.scrollTo({ left: now.offsetLeft - (strip.clientWidth - now.offsetWidth) / 2, behavior: atOnce || Ascii.reduced ? 'auto' : 'smooth' });
}

// ---------------------------------------------------------------- fingers and keys

function down(e) {
  if (press || e.button) return;
  tap = null;
  stage.setPointerCapture(e.pointerId);
  const pic = e.target.closest('.v-frame');
  press = {
    id: e.pointerId, x: e.clientX, y: e.clientY, base: grab(), on: pic || e.target.closest('.v-cap'),
    touch: e.pointerType !== 'mouse', axis: null, held: false, hold: 0, v: 0, last: 0, when: e.timeStamp,
  };
  if (pic && pic === slides[0].frame && !slides[0].video) {
    press.hold = setTimeout(() => { press.held = true; showAs(slides[0], other(), FLIP); }, HOLD);
  }
}

function move(e) {
  const p = press;
  if (!p || e.pointerId !== p.id || p.held) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  const here = () => (p.axis === 'x' ? e.clientX : e.clientY);
  if (!p.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    clearTimeout(p.hold);
    // Sideways steps; downward closes, on touch only (a mouse has the button and Esc).
    p.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : dy > 0 && p.touch ? 'y' : 'none';
    p.last = here();
    p.when = e.timeStamp;
  }
  if (e.timeStamp > p.when) p.v = 0.7 * (here() - p.last) / (e.timeStamp - p.when) + 0.3 * p.v;
  p.last = here();
  p.when = e.timeStamp;
  if (p.axis === 'x') place(p.base + (list.length > 1 ? dx : dx * 0.3));
  else if (p.axis === 'y') pull(Math.max(0, dy));
}

function up(e) {
  const p = press;
  if (!p || e.pointerId !== p.id) return;
  press = null;
  clearTimeout(p.hold);
  const lifted = e.type === 'pointerup';
  const thrown = e.timeStamp - p.when > 100 ? 0 : p.v * 200;   // a finger that stopped first throws nothing
  if (p.held) showAs(slides[0], look, FLIP);
  else if (p.axis === 'x') {
    if (lifted && list.length > 1 && Math.abs(pos + thrown) > stage.clientWidth * 0.28) { step(pos + thrown < 0 ? 1 : -1); return; }
  } else if (p.axis === 'y') {
    if (lifted && e.clientY - p.y + thrown > stage.clientHeight * 0.22) { close(); return; }
    drop();
  } else if (lifted && !quiet) tap = p;
  glide(0);
}

// A plain tap is acted on at its click, the last event a tap makes, so that nothing is left over to
// land on the page once the dialog has gone.
function tapped() {
  if (!tap) return;
  const { on } = tap;
  tap = null;
  if (!on) close();
  else if (slides[0].video && on === slides[0].frame) toggleClip();
}

// A drag downward carries the picture with it and thins the dark behind it.
function pull(dy) {
  const k = Math.min(1, dy / stage.clientHeight);
  root.classList.toggle('is-pulling', dy > 0);
  root.style.setProperty('--pull', k);
  slides[0].el.style.transform = dy ? `translate3d(0,${dy}px,0) scale(${1 - k * 0.4})` : '';
}

function drop() {
  const figure = slides[0].el, from = figure.style.transform;
  pull(0);
  if (from && !Ascii.reduced) figure.animate({ transform: [from, 'none'] }, { duration: 350, easing: ease });
}

function onKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (playing && !showBtn.contains(e.target)) stopShow();
  if (e.key === 'Escape') close();
  else if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'Tab') {
    // Focus stays in the dialog: Tab goes round its buttons.
    const stops = [...root.querySelectorAll('button:not([tabindex])')].filter((b) => b.offsetParent);
    const at = stops.indexOf(document.activeElement);
    e.preventDefault();
    stops[e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at + 1) % stops.length].focus();
  } else if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key) || (e.key === ' ' && e.target.tagName !== 'BUTTON')) {
    e.preventDefault();   // these would scroll the page behind
  }
}

// ---------------------------------------------------------------- opening and closing

function visible(node) {
  const r = node?.isConnected && node.getBoundingClientRect();
  return r && r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? r : null;
}

// The transform that lays a frame over the rectangle `to`, wherever a pull has carried the frame.
function toward(frame, to) {
  const r = frame.getBoundingClientRect(), k = r.width / frame.offsetWidth || 1;
  const dx = to.left + to.width / 2 - r.left - r.width / 2, dy = to.top + to.height / 2 - r.top - r.height / 2;
  return `translate(${dx / k}px,${dy / k}px) scale(${Math.max(to.width / r.width, to.height / r.height)})`;
}

function open(items, at = 0, from) {
  if (!root || !items?.length) return;
  if (list) shut();
  list = items;
  origin = from;
  opener = from ?? document.activeElement;
  first = Math.min(Math.max(at | 0, 0), items.length - 1);
  look = startLook;
  ({ dpr, ch: chars } = Ascii.metrics());
  fine = Ascii.metrics(1).ch;             // the smallest character the painter has
  root.hidden = false;
  root.classList.toggle('is-single', list.length < 2);
  buildStrip();
  fit();
  // Start as coarse as the tile looks once it is blown up to this size, so the tile seems to be the
  // thing that grows.
  const tile = visible(origin), shape = items[first].w / items[first].h;
  const across = Math.min(stage.clientWidth - 2 * pad, stage.clientHeight * shape);
  coarse = tile ? Math.min(24, Math.max(12, Math.round(chars * across / tile.width))) : 4 * fine;
  show(first);
  if (!Ascii.reduced) {
    const frame = slides[0].frame;
    frame.animate({ transform: [tile ? toward(frame, tile) : 'scale(.94)', 'none'], opacity: [tile ? 1 : 0, 1] }, { duration: 340, easing: ease });
  }
  root.getBoundingClientRect();           // the closed state is laid out, so the fade has a start
  root.classList.add('is-open');
  root.focus({ preventScroll: true });
  document.addEventListener('keydown', onKey);
}

// Stops whatever could still act on the dialog: the slideshow, a finger on the glass, the keys, a glide.
function halt() {
  clearTimeout(timer);
  playing = false;
  clearTimeout(press?.hold);
  press = tap = null;
  document.removeEventListener('keydown', onKey);
  grab();
  place(0);
}

function close() {
  if (!list || leaving) return;
  halt();
  const s = slides[0], tile = index === first && visible(origin);
  leave(s);
  s.want = null;
  root.classList.remove('is-open', 'is-pulling');
  opener?.focus?.({ preventScroll: true });
  if (Ascii.reduced) { shut(); return; }
  // Going back into its tile, a photo turns back into the tile's characters on the way.
  if (tile && !s.video) { cancelAnimationFrame(s.raf); s.frame.classList.remove('is-real'); paint(s, coarse); }
  leaving = s.frame.animate({ transform: ['none', tile ? toward(s.frame, tile) : 'scale(.94)'], opacity: [1, tile ? 1 : 0] }, { duration: 280, easing: ease, fill: 'forwards' });
  leaving.onfinish = shut;
}

function shut() {
  halt();
  leaving?.cancel();
  leaving = null;
  all().forEach(kill);
  slides = {};
  for (const t of thumbs) t.destroy();
  thumbs = [];
  strip.replaceChildren();
  root.hidden = true;
  root.classList.remove('is-open', 'is-pulling');
  root.style.removeProperty('--pull');
  list = origin = opener = null;
}

function init(node, manifest, api) {
  ({ Ascii, Vault, el } = api);
  root = node;
  root.hidden = true;
  root.tabIndex = -1;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Photos');
  ease = getComputedStyle(root).getPropertyValue('--ease').trim();

  const button = (cls, text, onclick, label) => el('button', { class: cls, type: 'button', text, onclick, 'aria-label': label });
  count = el('p', { class: 'v-count', 'aria-live': 'polite' });
  track = el('div', { class: 'v-track' });
  stage = el('div', { class: 'v-stage' }, track);
  lookBtn = button('v-look', '', flip);
  pauseBtn = button('v-pause', '', toggleClip);
  showBtn = button('v-show', '', () => (playing ? stopShow() : startShow()));
  strip = el('div', { class: 'v-strip' });
  root.append(
    el('div', { class: 'v-back' }), count, button('v-close', 'close', close), stage,
    button('v-prev', '<', () => step(-1), 'Previous'), button('v-next', '>', () => step(1), 'Next'),
    el('div', { class: 'v-tools' }, lookBtn, pauseBtn, showBtn), strip);

  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('click', tapped);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());   // a long press is ours
  // Any press stops the slideshow. `quiet` says this press has done its job, so that stopping the show
  // with a tap beside the picture does not close the dialog as well.
  root.addEventListener('pointerdown', (e) => {
    quiet = playing && !showBtn.contains(e.target);
    if (quiet) stopShow();
  }, true);
  // The page behind must not scroll. Over the strip the wheel moves the strip instead, and a finger
  // may slide it. (CSS touch-action already keeps a finger from scrolling the page; the touchmove
  // listener is for any iPhone that does not heed it.)
  root.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (strip.contains(e.target)) strip.scrollLeft += e.deltaX + e.deltaY;
  }, { passive: false });
  root.addEventListener('touchmove', (e) => { if (!strip.contains(e.target)) e.preventDefault(); }, { passive: false });
  new ResizeObserver(() => { if (list) fit(); }).observe(stage);
  wide.addEventListener('change', () => { if (list) { buildStrip(); mark(true); } });

  if (api.dev.get('look') === 'chars') startLook = 'chars';
  const [key, at] = (api.dev.get('open') || '').split(':');
  const part = manifest.years.find((y) => y.key === key) ?? manifest[key];
  const items = part?.photos ?? part?.clips;
  if (items) setTimeout(() => open(items, Number(at) || 0));
}

export const Viewer = { init, open };
