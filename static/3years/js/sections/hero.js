// hero.js: the first screen once the present has opened. "Happy 3 Years" in characters with the 3
// beating like a heart, the two names and the dates, a clock of how long it has been, a heart that
// holds a photo and changes through the moments of the three years (press it to open the photo), and
// tiny hearts drifting up behind it all that move away from a finger and burst where the screen is
// tapped.
//
// Exports init(root, manifest, api), and three things closing.js shares:
//   heart(ctx, x, y, r, turn)  traces a heart 2r wide around x, y; the caller fills, strokes or clips.
//   beat(t)                    0 to 1: the double thump of a heartbeat at time t (seconds).
//   longDate(iso, years)       '2023-12-22' -> 'December 22, 2023', moved on by `years` if given.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WIDE = '(min-width: 900px), (orientation: landscape) and (min-width: 640px)';     // as in css/hero.css
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

// The date is read as its three numbers: new Date('2023-12-22') means midnight in Greenwich, which is
// the day before in the Americas.
const parts = (iso) => iso.split('-').map(Number);

export function longDate(iso, years = 0) {
  const [y, m, d] = parts(iso);
  return `${MONTHS[m - 1]} ${d}, ${y + years}`;
}

const SHAPE = Array.from({ length: 48 }, (_, i) => {
  const a = i / 48 * Math.PI * 2;
  return [Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 16];
});

export function heart(ctx, x, y, r, turn = 0) {
  const c = Math.cos(turn) * r, s = Math.sin(turn) * r;
  ctx.beginPath();
  for (const [px, py] of SHAPE) ctx.lineTo(x + px * c - py * s, y + px * s + py * c);
  ctx.closePath();
}

export function beat(t) {
  const thump = (at) => Math.max(0, Math.sin((t - at) * Math.PI * 2 / 1.5)) ** 8;
  return thump(0) + 0.55 * thump(0.27);
}

export function init(root, m, api) {
  const { el } = api;
  // A heart cuts the sides off a wide photo, and often the people with them, so it is given the
  // upright and square moments as long as there are a few of those.
  const all = m.years.flatMap((y) => y.photos.filter((p) => p.moment));
  const upright = all.filter((p) => p.w <= p.h * 1.15);
  const moments = upright.length >= 3 ? upright : all;
  const title = el('h1', { class: 'hero-title hero-rise' }, el('span', { class: 'sr', text: 'Happy 3 Years' }));
  const photo = moments.length ? el('button', { class: 'hero-heart hero-rise', type: 'button', 'aria-label': 'Open this photo' }) : null;
  const clock = el('div', { class: 'hero-clock hero-rise', role: 'timer', 'aria-label': 'Together for' });
  root.append(
    el('div', { class: 'hero-in' },
      el('header', { class: 'hero-head' },
        el('p', { class: 'hero-names kicker hero-rise', text: `${m.to} + ${m.from}` }),
        title,
        el('p', { class: 'hero-dates hero-rise' },
          longDate(m.start), el('span', { class: 'hero-to', 'aria-hidden': 'true', text: '->' }), el('span', { class: 'sr', text: ' to ' }), longDate(m.start, 3))),
      photo, clock),
    el('button', {
      class: 'hero-cue hero-rise', type: 'button', 'aria-label': 'this way: scroll down',
      onclick: () => root.nextElementSibling?.scrollIntoView({ behavior: api.Ascii.reduced ? 'auto' : 'smooth' }),
    }, 'this way', el('span', { 'aria-hidden': 'true', text: 'v' })));
  drift(root, api);
  heading(title, api);
  if (photo) photoHeart(photo, moments, api);
  runClock(root, clock, m.start, el);
}

// "Happy" over "3 Years". The 3 is set larger so its top tucks under "Ha", in the darker reds, and
// swells with each beat. The lines are centred on a phone and set from the left on a wide screen.
function heading(host, { Ascii, theme }) {
  const BIG = 1.42, GAP = 0.2;
  const font = (px) => `900 ${px}px ${theme.round}`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font(100);
  const wide = (s) => probe.measureText(s).width / 100;
  const cap = probe.measureText('H').actualBoundingBoxAscent / 100;
  const three = wide('3') * BIG, low = three + GAP + wide('Years'), top = wide('Happy');
  const width = Math.max(top, low), drop = cap * BIG + 0.1, height = cap + drop + 0.04;
  host.style.aspectRatio = `${width} / ${height}`;
  const wideScreen = matchMedia(WIDE);
  Ascii.scene(host, (ctx, w, h, t) => {
    const s = w / width, left = wideScreen.matches ? 0 : (width - low) / 2 * s;
    const ink = (a, b) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, a); g.addColorStop(1, b);
      ctx.fillStyle = g;
    };
    ctx.textBaseline = 'alphabetic';
    ctx.font = font(s);
    ink(theme.hot, theme.red);
    ctx.fillText('Happy', wideScreen.matches ? 0 : (width - top) / 2 * s, cap * s);
    ctx.fillText('Years', left + (three + GAP) * s, (cap + drop) * s);
    const swell = 1 + 0.05 * beat(t);
    ctx.font = font(s * BIG * swell);
    ink(theme.red, theme.deep);
    ctx.fillText('3', left - three * s * (swell - 1) / 2, (cap + drop) * s);
  }, { fps: 24 });
}

// The photo in a heart. Which photo shows is a matter of the scene's time alone, so a frozen page
// (#freeze=13) shows the photo of that moment.
function photoHeart(btn, list, { Ascii, Vault, Viewer, theme }) {
  const HOLD = 4.4, FADE = 0.9;
  const small = new Map();          // photo index -> the photo shrunk to one pixel per character
  let grid = '', shown = 0;

  // Cut to the heart's shape and shrunk, in halves first: one big jump down skips most of the pixels
  // in some browsers. Faces sit in the upper middle of most photos, so an upright photo keeps the part
  // 30% of the way down; a very tall one (a screenshot) keeps a part nearer its middle.
  const shrink = (img, cols, rows, aspect) => {
    let w = img.width, h = img.height, x = 0, y = 0, from = img;
    if (w / h > aspect) { x = (w - h * aspect) / 2; w = h * aspect; } else {
      y = (h - w / aspect) * (0.3 + 0.15 * clamp((h / w - 1.4) / 0.8));
      h = w / aspect;
    }
    const step = (cw, ch) => {
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(from, x, y, w, h, 0, 0, cw, ch);
      from = c; x = 0; y = 0; w = cw; h = ch;
    };
    while (w / cols > 2.5 && h / rows > 2.5) step(Math.ceil(w / 2), Math.ceil(h / 2));
    step(cols, rows);
    return from;
  };

  const get = (i, cols, rows, aspect) => {
    if (!small.has(i)) {
      small.set(i, null);
      const size = grid;
      Vault.image(list[i].t).then((img) => {
        if (size !== grid) return;
        small.set(i, shrink(img, cols, rows, aspect));
        scene.repaint();
      }, () => setTimeout(() => small.delete(i), 3000));      // could not load: plain for now, asked for again later
    }
    return small.get(i);
  };

  const scene = Ascii.scene(btn, (ctx, w, h, t) => {
    const { width: cols, height: rows } = ctx.canvas;
    if (grid !== `${cols}x${rows}`) { grid = `${cols}x${rows}`; small.clear(); }
    const turn = Math.floor(t / HOLD), mix = clamp((t - turn * HOLD - (HOLD - FADE)) / FADE);
    const a = turn % list.length, b = (turn + 1) % list.length;
    const now = get(a, cols, rows, w / h), next = get(b, cols, rows, w / h);
    shown = mix > 0.5 ? b : a;
    const r = Math.min(w / 2, h / 1.82) * (0.95 + 0.03 * beat(t));
    ctx.save();
    ctx.fillStyle = theme.red;
    heart(ctx, w / 2, h / 2, r);
    ctx.fill();
    heart(ctx, w / 2, h / 2, r * 0.93);
    ctx.clip();
    ctx.fillStyle = theme.pink;
    ctx.fillRect(0, 0, w, h);
    if (now) ctx.drawImage(now, 0, 0, w, h);
    if (next && mix) { ctx.globalAlpha = mix; ctx.drawImage(next, 0, 0, w, h); }
    ctx.restore();
  }, { mode: 'photo', fps: 24 });

  btn.addEventListener('click', () => Viewer.open(list, shown, btn));
}

// The hearts behind everything. Each one's place is a matter of time alone, so a still page draws
// them too; being pushed aside by the pointer is added on top and springs back. A tap throws out a
// few brighter ones, and so does the moment the gate lifts.
function drift(root, { Ascii, theme }) {
  const REACH = 110, MOST = 64, SPARKS = 90;
  const rnd = (lo, hi) => lo + Math.random() * (hi - lo);
  const flock = Array.from({ length: MOST }, () => ({
    x: Math.random(), lane: Math.random(), r: rnd(7, 17), speed: rnd(12, 34), sway: rnd(0.4, 1.1), phase: rnd(0, 6.3),
    tone: Math.random() < 0.3 ? theme.pink : theme.petal, ox: 0, oy: 0, vx: 0, vy: 0,
  }));
  const sparks = [];
  let last = 0, big = 1;

  Ascii.scene(root, (ctx, w, h, t, p) => {
    const dt = clamp(t - last, 0, 0.05);
    last = t;
    big = clamp(Math.sqrt(w * h) / 640, 1, 1.6);      // a wide screen gets larger hearts, and more of them
    const count = clamp(Math.round(w * h / 11000), 22, MOST);
    for (let i = 0; i < count; i++) {
      const f = flock[i], r = f.r * big, span = h + 4 * r;
      const x = f.x * w + Math.sin(t * f.sway + f.phase) * 16;
      const y = h + 2 * r - (t * f.speed + f.lane * span) % span;
      if (p.inside) {
        const dx = x + f.ox - p.x, dy = y + f.oy - p.y, d = Math.hypot(dx, dy) || 1;
        if (d < REACH) { const push = (1 - d / REACH) * 2400 * dt / d; f.vx += dx * push; f.vy += dy * push; }
      }
      const drag = Math.exp(-3.5 * dt);
      f.vx = (f.vx - f.ox * 7 * dt) * drag; f.vy = (f.vy - f.oy * 7 * dt) * drag;
      f.ox += f.vx * dt; f.oy += f.vy * dt;
      ctx.fillStyle = f.tone;
      heart(ctx, x + f.ox, y + f.oy, r, Math.sin(t * f.sway + f.phase) * 0.3);
      ctx.fill();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i], age = (t - s.born) / s.life;
      if (age >= 1) { sparks.splice(i, 1); continue; }
      const out = (1 - (1 - age) ** 3) * s.far;
      ctx.fillStyle = s.tone;
      heart(ctx, s.x + Math.cos(s.dir) * out, s.y + Math.sin(s.dir) * out - 46 * age * age, s.r * Math.min(1, age * 9, 2.6 * (1 - age)), s.turn);
      ctx.fill();
    }
  });

  if (Ascii.reduced || Ascii.freeze.at != null) return;      // a still page has nothing to burst
  const burst = (x, y, n, reach) => {
    for (let i = 0; i < n; i++) {
      sparks.push({
        x, y, dir: rnd(0, 6.3), turn: rnd(-0.6, 0.6), far: rnd(40, 130) * reach * big, r: rnd(9, 16) * big,
        born: last, life: rnd(0.8, 1.5) * Math.sqrt(reach), tone: [theme.hot, theme.red, theme.pink][i % 3],
      });
    }
    sparks.splice(0, sparks.length - SPARKS);
  };
  root.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const box = root.getBoundingClientRect();
    burst(e.clientX - box.left, e.clientY - box.top, 12, 1);
  });
  new MutationObserver((_, watch) => {
    if (document.body.classList.contains('locked')) return;
    watch.disconnect();
    burst(root.clientWidth / 2, root.clientHeight * 0.45, 30, 3.2);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

// The clock counts by the calendar: whole days since the start date, then the time of day, which is
// the time since local midnight on that date and does not slip an hour when the clocks change.
function runClock(root, host, start, el) {
  const [y, mo, d] = parts(start);
  const cell = (unit) => {
    const n = el('b');
    host.lastChild.append(el('span', { class: `hero-${unit}` }, n, el('i', { text: unit })));
    return n;
  };
  const ymd = el('p', { class: 'hero-ymd' });
  host.append(el('p', { class: 'hero-label', text: 'together for' }), el('div', { class: 'hero-count' }));
  const days = cell('days'), hours = cell('hours'), mins = cell('min'), secs = cell('sec');
  host.append(ymd);
  const two = (n) => String(n).padStart(2, '0');
  const some = (n, unit) => (n ? [`${n} ${unit}${n === 1 ? '' : 's'}`] : []);
  let timer = 0;
  const tick = () => {
    const now = new Date();
    days.textContent = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, mo - 1, d)) / 864e5).toLocaleString('en-US');
    hours.textContent = two(now.getHours());
    mins.textContent = two(now.getMinutes());
    secs.textContent = two(now.getSeconds());
    let yy = now.getFullYear() - y, mm = now.getMonth() + 1 - mo, dd = now.getDate() - d;
    if (dd < 0) { mm--; dd += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
    if (mm < 0) { yy--; mm += 12; }
    ymd.textContent = [...some(yy, 'year'), ...some(mm, 'month'), ...some(dd, 'day'), 'and counting'].join(' · ');
    timer = setTimeout(tick, 1000 - now.getMilliseconds());
  };
  // Ticks only while the section is on screen.
  new IntersectionObserver(([entry]) => {
    clearTimeout(timer);
    if (entry.isIntersecting) tick();
  }).observe(root);
}
