// closing.js: the end of the page. The last moment of Year Three as a snapshot, "Here's to year four"
// in characters, a heart to press and hold until it fills and bursts into a shower of hearts across
// the screen, the two names, and a way back to the top.
//
// Exports init(root, manifest, api).

import { heart, beat, longDate } from './hero.js';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const rnd = (lo, hi) => lo + Math.random() * (hi - lo);

export function init(root, m, api) {
  const { Ascii, el, theme, mountPhoto } = api;
  // A scene that is not running (less motion was asked for, or the page is frozen) is drawn once, so
  // a change of state has to be finished at once and painted by hand.
  const still = Ascii.reduced || Ascii.freeze.at != null;

  const art = el('div', { class: 'closing-art' });
  const hint = el('p', { class: 'closing-hint', 'aria-live': 'polite', text: 'press and hold' });
  const hold = el('button', { class: 'closing-hold', type: 'button', 'aria-label': 'Press and hold to fill the heart' });
  const year = m.years[2].photos;
  const snap = year.filter((p) => p.moment).pop() ?? year[year.length - 1];
  const frame = snap && el('figure', { class: 'closing-snap' }, el('div'));

  root.append(el('div', { class: 'wrap' },
    el('div', { class: 'closing-end' },
      frame,
      el('div', { class: 'closing-toast' }, el('h2', { class: 'closing-title' }, art), hold, hint)),
    el('footer', { class: 'closing-last' },
      el('p', { class: 'closing-names', text: `${m.to} + ${m.from}` }),
      el('p', { text: `since ${longDate(m.start)}` }),
      el('button', {
        class: 'closing-top', type: 'button',
        onclick: () => window.scrollTo({ top: 0, behavior: Ascii.reduced ? 'auto' : 'smooth' }),
      }, el('span', { 'aria-hidden': 'true', text: '^' }), 'back to the top'))));

  if (frame) mountPhoto(frame.firstChild, snap);

  // The heading's box takes the shape of its words, so the characters fill it at any width.
  const lines = ['Here\u2019s to', 'year four'];
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `900 100px ${theme.round}`;
  art.style.aspectRatio = `${Math.max(...lines.map((l) => probe.measureText(l).width))} / ${lines.length * 100}`;
  Ascii.text(art, lines.join('\n'), { colors: [theme.hot, theme.red] });

  holdHeart(root, hold, hint, api, still);
}

// The heart fills while it is held and drains when let go. Once full it stays full, and every press
// after that sends up another shower.
function holdHeart(root, btn, hint, api, still) {
  const { Ascii, theme } = api;
  const FILL = 1.7, DRAIN = 0.6;
  let held = false, full = false, level = 0, last = 0;

  const shower = showerOf(root, btn, api);
  const finish = () => {
    full = true;
    hint.textContent = still ? 'full' : 'again?';
    if (!still) shower();
  };

  const scene = Ascii.scene(btn, (ctx, w, h, t) => {
    const dt = clamp(t - last, 0, 0.05);
    last = t;
    if (!full) {
      level = clamp(level + (held ? dt / FILL : -dt / DRAIN));
      if (level === 1) finish();
    }
    const r = Math.min(w / 2, h / 1.82) * (full ? 0.88 + 0.06 * beat(t) : 0.86 + 0.03 * level);
    const cx = w / 2, cy = h / 2, top = cy + r * (0.95 - 1.9 * level);
    ctx.save();
    heart(ctx, cx, cy, r);
    ctx.clip();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = theme.pink;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    const wine = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    wine.addColorStop(0, theme.hot); wine.addColorStop(1, theme.red);
    ctx.fillStyle = wine;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, top + (full ? 0 : Math.sin(x / 13 + t * 5) * 3.5));
    ctx.lineTo(w, h);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = theme.red;
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    heart(ctx, cx, cy, r);
    ctx.stroke();
  });

  const press = () => {
    if (full) { if (!still) shower(); return; }
    if (still) { level = 1; finish(); scene.repaint(); } else held = true;
  };
  const release = () => { held = false; };

  btn.addEventListener('pointerdown', press);
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'keyup', 'blur']) btn.addEventListener(type, release);
  btn.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) press();
  });
  // A long press must not bring up the browser's own menu.
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Hearts thrown up from the button and more falling from the top, on a layer over the whole screen
// that exists only while they are in the air. Returns the function that throws one shower.
function showerOf(root, from, { Ascii, el, theme }) {
  const MOST = 220, LAST = 4.2, PULL = 1500;
  const tones = [theme.hot, theme.red, theme.pink, theme.deep];
  let layer = null, bits = [], now = 0, end = 0;

  const clear = () => { layer.scene.destroy(); layer.host.remove(); layer = null; bits = []; };

  return () => {
    if (!layer) {
      const host = el('div', { class: 'closing-shower', 'aria-hidden': 'true' });
      root.append(host);
      now = 0;
      const scene = Ascii.scene(host, (ctx, w, h, t) => {
        now = t;
        for (const b of bits) {
          const age = t - b.born;
          if (age < 0 || age > LAST) continue;
          ctx.globalAlpha = clamp((LAST - age) * 2);
          ctx.fillStyle = b.tone;
          heart(ctx, b.x + b.vx * age, b.y + b.vy * age + b.pull * age * age / 2, b.r, b.turn + b.spin * age);
          ctx.fill();
        }
      }, { manual: true });
      layer = { host, scene };
      scene.wake();
    }
    const box = from.getBoundingClientRect(), w = innerWidth, h = innerHeight;
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    for (let i = 0; i < 90; i++) {
      const up = i < 60;       // thrown from the heart, high enough to reach the top; the rest fall from above
      const dir = rnd(-1.15, 1.15), go = Math.sqrt(2 * PULL * Math.max(y, 200)) * rnd(0.45, 1.05);
      bits.push({
        x: up ? x : rnd(0, w), y: up ? y : rnd(-0.5, 0) * h - 20,
        vx: up ? Math.sin(dir) * go * 0.6 : rnd(-30, 30), vy: up ? -Math.cos(dir) * go : rnd(0.28, 0.6) * h,
        pull: up ? PULL : 0, born: now + (up ? rnd(0, 0.25) : rnd(0.2, 1.6)),
        r: rnd(8, 21), turn: rnd(-0.5, 0.5), spin: rnd(-2.4, 2.4), tone: tones[i % tones.length],
      });
    }
    bits.splice(0, bits.length - MOST);
    clearTimeout(end);
    end = setTimeout(clear, (LAST + 1.7) * 1000);
  };
}
