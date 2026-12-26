// booth.js: the photobooth. A little machine drawn in characters whose button prints the short clips one
// at a time: each comes out of the slot as a paper strip and hangs at the front of the line underneath,
// newest first. A strip plays its clip in characters and opens the real clip in the viewer when pressed.
//
// Exports init(root, manifest, api). The section hides itself when there are no clips.
//
// The clips are never put on the page as <video>: each is a loose element handed to the painter. A strip
// has one only while it is on screen, and only a few play at once, so a phone never decodes twenty.

const SLOT = 280 / 330;                                  // how far down the machine the slot is
const TILTS = [-1.6, 1.1, -0.7, 1.7, -1.2, 0.6];        // degrees, in turn
const SPRING = 'cubic-bezier(.3, 1.45, .5, 1)';          // overshoots a little, then settles

export function init(root, manifest, { Ascii, Vault, Viewer, theme, el, dev }) {
  let clips = manifest.booth.clips;
  if (!clips.length) { root.hidden = true; return; }
  const many = Number(dev.get('clips'));                 // test switch: #clips=20 repeats the clips to that many
  if (many) clips = Array.from({ length: many }, (_, i) => clips[i % clips.length]);

  const { title: heading, blurb } = manifest.booth;
  const title = el('h2', { class: 'booth-title', 'aria-label': heading });   // a real heading; the painter leaves a labelled host alone
  const art = el('div', { class: 'booth-art' });
  const go = clips.length > 1 ? el('button', { class: 'booth-go', type: 'button', text: 'print', onclick: print }) : null;
  const tray = el('ul', { class: 'booth-tray', 'aria-label': 'Printed strips' });
  const note = el('p', { class: 'booth-note', 'aria-live': 'polite' });
  root.append(el('div', { class: 'wrap' },
    el('header', { class: 'booth-head' }, title, blurb ? el('p', { class: 'cap', text: blurb }) : null),
    el('div', { class: 'booth-machine' }, art, go),
    tray, note));
  Ascii.text(title, heading, { colors: [theme.hot, theme.red] });

  // ---------------------------------------------------------------- the machine

  let clock = 0, flash = -9, tug = -9;                   // scene time now, and when the flash and the curtain last went
  if (!Ascii.reduced) {
    art.addEventListener('pointerdown', (e) => {
      const r = art.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (x > 0.12 && x < 0.54 && y > 0.2 && y < 0.8) tug = clock;
    });
  }

  Ascii.scene(art, (ctx, w, h, t) => {
    clock = t;
    ctx.scale(w / 300, w / 300);                         // drawn on a sheet 300 wide and 330 tall
    const lit = Math.max(0, 1 - (t - flash) / 0.5);
    const swish = Math.max(0, 1 - (t - tug) / 1.1);
    const ink = (color, a = 1) => { ctx.fillStyle = color; ctx.globalAlpha = a; };
    const box = (x, y, bw, bh, r) => { ctx.beginPath(); ctx.roundRect(x, y, bw, bh, r); ctx.fill(); };
    const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
    const star = (x, y, r, points, waist) => {
      ctx.beginPath();
      for (let k = 0; k < points * 2; k++) {
        const d = k % 2 ? r * waist : r, a = k * Math.PI / points;
        ctx.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
      }
      ctx.fill();
    };

    // The sign, its letters cut out so the page shows through them, and a sparkle either side.
    ink(theme.red); box(56, 2, 188, 50, 14);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.font = `900 34px ${theme.round}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('PHOTOS', 150, 28);
    ctx.globalCompositeOperation = 'source-over';
    ink(theme.hot);
    star(30, 26, 11 + 4 * Math.sin(t * 3), 4, 0.3);
    star(270, 26, 11 - 4 * Math.sin(t * 3), 4, 0.3);

    ink(theme.deep); box(8, 302, 284, 24, 7);
    ink(theme.petal, 0.6); box(22, 46, 256, 262, 14);
    ctx.strokeStyle = theme.red; ctx.lineWidth = 7; ctx.globalAlpha = 1; ctx.stroke();

    // The doorway: dark inside (lit for a moment by the flash), a stool, and the curtain over it.
    ink(theme.wine, 0.92); box(38, 68, 124, 196, 6);
    if (lit) { ink(theme.gold, lit); box(38, 68, 124, 196, 6); }
    ink(theme.pink); box(76, 234, 48, 9, 4); ctx.fillRect(83, 241, 6, 23); ctx.fillRect(111, 241, 6, 23);
    ctx.save();
    ctx.beginPath(); ctx.rect(38, 68, 124, 196); ctx.clip();
    for (let i = 0; i < 8; i++) {
      const shake = Math.sin(t * 15 - i) * swish;
      const x = 38 + i * 15.5 + shake * 7;
      const hem = 212 + Math.sin(t * 1.3 + i * 2.2) * 3 - Math.abs(shake) * 14;
      ink(i % 2 ? theme.hot : theme.red, i % 2 ? 0.7 : 1);
      ctx.fillRect(x, 68, 16, hem - 68); dot(x + 8, hem, 8);
    }
    ctx.restore();
    ink(theme.deep); box(32, 62, 136, 9, 4);

    // The lens, the flash bursting out of it, and a grille.
    ink(theme.deep); dot(223, 104, 24);
    ink(theme.wine); dot(223, 104, 14);
    ink(theme.petal); dot(216, 97, 5);
    if (lit) { ink(theme.gold, lit); star(223, 104, 30 + 44 * (1 - lit), 8, 0.42); }
    ink(theme.pink);
    for (let i = 0; i < 3; i++) box(196, 232 + i * 12, 54, 6, 3);

    // With one clip there is nothing to print, so a heart sits where the button would be.
    if (!go) {
      const s = 1.5 + 0.1 * Math.sin(t * 3);
      ink(theme.hot);
      ctx.beginPath();
      for (let a = 0; a < 6.3; a += 0.2) {
        ctx.lineTo(223 + 16 * Math.sin(a) ** 3 * s,
          180 - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * s);
      }
      ctx.fill();
    }

    ink(theme.wine); box(62, 274, 176, 12, 6);           // the slot
  }, { fps: 24 });

  // ---------------------------------------------------------------- the clips

  const most = matchMedia('(pointer: coarse)').matches ? 4 : 8;
  const films = [];                                      // one per printed strip, newest first, as they hang

  // Decides what runs. A strip touching the screen gets its clip; one that has left gives it back; of
  // the clips well on screen the first few play and the rest hold a frame, repainted once a second.
  function direct() {
    let n = 0;
    for (const f of films) {
      if (f.near && !f.video && !Ascii.reduced) roll(f);
      if (!f.near && f.video) cut(f);
      if (!f.live) continue;
      const on = f.seen && n < most;
      if (on) n++;
      if (on && f.video.paused) f.video.play().catch(() => {});
      if (!on && !f.video.paused) f.video.pause();
      if (f.on !== on) f.handle.update({ fps: (f.on = on) ? 24 : 1 });
    }
  }

  async function roll(f) {
    const v = f.video = document.createElement('video');
    // Silent and in place, said both ways before the clip is named, or an iPhone will not start it untouched.
    v.muted = v.loop = v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.preload = 'auto';
    // The painter starts a clip whenever it comes near the screen; direct() has the last word.
    v.addEventListener('play', direct);
    v.addEventListener('loadeddata', () => {
      if (f.video !== v) return;
      f.live = true;
      f.handle.setSource(v);
      direct();
    }, { once: true });
    // If the clip cannot be fetched the still stays, and it is tried again next time the strip comes by.
    const url = await Vault.url(f.clip.v, 'video/mp4').catch(() => null);
    if (f.video !== v || !url) return;
    v.src = url;
    v.play().catch(() => {});                            // an iPhone loads no frames until a clip is asked to play
  }

  // Gives a clip's decoder back; the still stands in, and need not be repainted like a film.
  function cut(f) {
    f.video.pause(); f.video.removeAttribute('src'); f.video.load();
    f.video = null; f.live = false; f.on = null;
    f.handle.setSource(f.still);
    f.handle.update({ fps: 1 });
  }

  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const f = films.find((x) => x.li === e.target);
      f.near = e.isIntersecting;
      f.seen = e.intersectionRatio >= 0.4;
    }
    direct();
  }, { threshold: [0, 0.4] });
  // A phone pauses every clip when the page is put away; start them again when she comes back.
  document.addEventListener('visibilitychange', direct);

  // ---------------------------------------------------------------- the strips

  function hang(i) {
    const clip = clips[i], secs = Math.round(clip.dur);
    const shot = el('span', { class: 'booth-shot' });
    const strip = el('button', { class: 'booth-strip', type: 'button', 'aria-label': `Play clip ${i + 1}`,
      onclick: () => Viewer.open(films.map((x) => x.clip), films.indexOf(f), strip) }, shot,
      el('span', { class: 'booth-stamp' },
        el('span', { text: '#' + String(i + 1).padStart(2, '0') }),
        el('span', { text: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` })));
    const li = el('li', {}, strip);
    li.style.setProperty('--ar', clip.w / clip.h);
    li.style.setProperty('--tilt', TILTS[i % TILTS.length] + 'deg');
    tray.prepend(li);
    const still = () => Vault.image(clip.p);
    const f = { clip, li, still, handle: Ascii.mount(shot, still), video: null, live: false, near: false, seen: false, on: null };
    films.unshift(f);
    watch.observe(li);
    return li;
  }

  let busy = false;
  const tell = () => {
    const n = films.length, all = clips.length;
    note.textContent = all === 1 ? 'press the strip to watch it for real'
      : n < all ? `${n} of ${all} printed`
      : `all ${all} printed. press a strip to watch it for real`;
    if (go && n === all && !busy) {
      // A disabled button drops the keyboard's place on the page, so hand it to the newest strip.
      if (document.activeElement === go) tray.firstChild.firstChild.focus({ preventScroll: true });
      go.disabled = true;
      go.textContent = 'all out';
    }
  };

  function print() {
    if (busy || films.length === clips.length) return;
    const before = [...tray.children].map((li) => [li, li.getBoundingClientRect()]);
    const li = hang(films.length), strip = li.firstChild;
    tray.scrollLeft = 0;                                 // a phone's row goes back to its front, where the new strip lands
    if (Ascii.reduced) { tell(); return; }

    busy = true;
    flash = clock;
    go.classList.add('is-busy');
    li.classList.add('is-printing');
    tell();
    // Hidden above the slot the new strip counts as off screen, and the painter would not paint it.
    const paper = films[0].handle;
    paper.update({ manual: true });
    paper.wake();
    // The strips already hanging glide along to make room at the front.
    for (const [old, was] of before) {
      const now = old.getBoundingClientRect(), dx = was.left - now.left, dy = was.top - now.top;
      if (dx || dy) old.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
    // The new one feeds out of the slot in three jerks, hidden above the slot's edge, then drops into place.
    const m = art.getBoundingClientRect(), r = li.getBoundingClientRect(), h = strip.offsetHeight;
    const dx = m.left + m.width / 2 - (r.left + r.width / 2), dy = m.top + m.height * SLOT - r.top;
    const fed = (k, offset, easing = 'ease-out') => ({ offset, easing,
      transform: `translate(${dx}px, ${dy - h * (1 - k)}px)`, clipPath: `inset(${h * (1 - k)}px -12px -12px -12px)` });
    strip.animate([
      fed(0, 0), fed(0, 0.2),
      fed(0.36, 0.3), fed(0.36, 0.35),
      fed(0.7, 0.45), fed(0.7, 0.5),
      fed(1, 0.6), fed(1, 0.66, SPRING),
      { transform: `translate(0px, 0px) rotate(${li.style.getPropertyValue('--tilt')})`, clipPath: 'inset(-12px -12px -12px -12px)' },
    ], 1500).onfinish = () => {
      busy = false;
      go.classList.remove('is-busy');
      li.classList.remove('is-printing');
      paper.update({ manual: false });
      tell();
    };
  }

  hang(0);
  tell();
}
