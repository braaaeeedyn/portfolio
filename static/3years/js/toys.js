// toys.js: three things to play with, each made of photos. A year section hands each one an empty
// element, some photos from the manifest and the page's api; the toy fills the element and sizes it.
//
//   pile(host, photos, api)     a messy stack of instant-camera prints. Drag the top one aside and let go
//                               to flick it to the back of the stack; press it to open the photo. Under
//                               it: Shuffle, a count of the way through, and Next (the flick).
//   reel(host, photos, api)     a film strip that drifts sideways until touched, drags with momentum and
//                               goes round for ever. Press a frame to open it. Under it: Back and Next,
//                               one frame each way, and the number of the frame in the middle.
//   scratch(host, photos, api)  heart cards under pink foil. Rub the foil away to find the photo; past
//                               half way the rest falls off and the heart opens the photo when pressed.
//                               A Reveal button under each does the same, then opens the photo.
//
// The photos are painted as characters only while a toy is near the screen, and a toy moves only while
// it is on the screen and has something to move. When the visitor asked for less motion nothing drifts
// or flourishes, and flicks and reveals happen at once. A toy given no photos leaves its element empty.

const DRAG = 6;        // how far a press may wander, in px, and still be a press
const SWALLOW = 400;   // ms after a drag in which the click it leaves behind is ignored

const label = (photo) => `Open photo ${photo.n}`;
const two = (k) => String(k).padStart(2, '0');

function written(date) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// Tells `fn` true or false as `node` comes within `margin` of the screen and leaves again.
function watch(node, margin, fn) {
  const io = new IntersectionObserver((entries) => fn(entries[entries.length - 1].isIntersecting), { rootMargin: margin });
  io.observe(node);
  return io;
}

// Follows one pointer on `node`, the same for a finger and a mouse.
//   on.start(e)             a press began; return false to leave it alone
//   on.move(dx, dy)         it has wandered past DRAG: how far it is from where it went down
//   on.end(dx, dy, vx, vy)  let go after a drag. The speed is in px per ms, and is 0 when the finger
//                           had stopped or the browser took the touch away to scroll the page.
//   on.press(target, e)     a press that was not a drag, or Enter on a button inside
function follow(node, on) {
  let id = null, from = null, x0 = 0, y0 = 0, moved = false, trail = [], dragEnd = -SWALLOW;
  node.addEventListener('pointerdown', (e) => {
    from = null;
    if (id !== null || e.button > 0 || on.start(e) === false) return;
    id = e.pointerId; from = e.target; x0 = e.clientX; y0 = e.clientY; moved = false; trail = [];
    node.setPointerCapture(id);
  });
  node.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!moved && Math.hypot(dx, dy) < DRAG) return;
    moved = true;
    trail.push({ t: e.timeStamp, dx, dy });
    if (trail.length > 5) trail.shift();
    on.move(dx, dy);
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (!moved) return;
    dragEnd = e.timeStamp;
    const a = trail[0], b = trail[trail.length - 1], dt = b.t - a.t;
    const live = e.type === 'pointerup' && dt > 0 && e.timeStamp - b.t < 80;
    on.end(b.dx, b.dy, live ? (b.dx - a.dx) / dt : 0, live ? (b.dy - a.dy) / dt : 0);
  };
  // Losing the capture is listened for too, so a press whose ending never arrives cannot block the next.
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, end);
  // The pointer is captured by `node`, so a click may arrive on `node` itself: go by where the press
  // began. A click with no press before it comes from the keyboard or a screen reader.
  node.addEventListener('click', (e) => {
    const target = (e.detail && from) || e.target;
    from = null;
    if (e.timeStamp - dragEnd >= SWALLOW) on.press(target, e);
  });
}

// ---------------------------------------------------------------- the pile of prints

const LEANS = [[-3, 0, 0], [5, 13, 5], [-7, -14, 3], [9, 6, -8]];   // tilt in degrees, then x and y in px
const lean = () => [(Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 6), Math.random() * 28 - 14, Math.random() * 14 - 7];

export function pile(host, photos, api) {
  const { Ascii, Vault, Viewer, el } = api;
  const n = photos.length, count = Math.min(n, LEANS.length);
  if (!n) return;
  const AIR = Ascii.reduced ? 0 : 240;   // ms a flicked print is away before it lands at the back
  const FAN = Ascii.reduced ? 0 : 300;   // ms the prints stay fanned out during a shuffle
  const order = photos.map((_, i) => i); // the photo at each depth of the stack; order[0] is on top
  let busy = false, touched = false, near = false, held = null, turn = 0;

  host.classList.add('toy', 'toy-pile');
  const stack = el('div', { class: 'stack' }), tally = el('span', { class: 'toy-count' });
  host.append(stack);

  // Only the top few prints exist. prints[d] is the one at depth d and shows photo order[d].
  const prints = order.slice(0, count).map((_, d) => {
    const art = el('span', { class: 'art' }), words = el('span');
    const node = el('button', { class: 'print', type: 'button' }, art, el('span', { class: 'note' }, words));
    const p = { node, art, words, i: -1, lean: LEANS[d], timer: 0, away: false };
    p.source = () => Vault.image(photos[p.i].t);
    p.paint = Ascii.mount(art, p.source, { manual: true });
    stack.append(node);
    return p;
  });

  function show(p, i) {
    if (p.i === i) return;
    p.i = i;
    p.words.textContent = written(photos[i].date);
    p.node.setAttribute('aria-label', label(photos[i]));
    p.art.classList.remove('is-painted');
    p.paint.setSource(p.source);
    if (near) p.paint.wake();   // a painter whose last picture failed to load is asleep: start it again
  }

  // A print's place in the stack. The top one sits straighter so its photo reads.
  function rest(p, d) {
    const [r, x, y] = p.lean, k = d ? 1 : 0.4;
    p.node.style.zIndex = count - d;
    p.node.style.opacity = 1;
    p.node.style.transform = `translate(${x * k}px, ${y * k}px) rotate(${r * k}deg)`;
  }

  function settle() {
    prints.forEach((p, d) => {
      if (!p.away) rest(p, d);
      p.node.tabIndex = d ? -1 : 0;
      p.node.setAttribute('aria-hidden', d > 0);
    });
    tally.textContent = `${two(turn + 1)} / ${two(n)}`;
  }

  // Throws the top print off to one side. It comes back in at the bottom, carrying the next photo
  // when there are more photos than prints.
  function flick(dir, y = 0) {
    const p = prints[0];
    if (busy || p.away) return;
    touched = true;
    prints.push(prints.shift());
    order.push(order.shift());
    turn = (turn + 1) % n;
    p.away = true;
    p.node.style.opacity = 0;
    p.node.style.transform = `translate(${dir * (p.node.offsetWidth * 0.9 + 90)}px, ${y}px) rotate(${dir * 14}deg)`;
    p.timer = setTimeout(() => {
      const d = prints.indexOf(p);
      show(p, order[d]);
      p.lean = lean();
      p.away = false;
      // Start just outside the stack on the side it left by, without sliding all the way back.
      p.node.style.transition = 'none';
      p.node.style.zIndex = count - d;
      p.node.style.transform = `translate(${dir * 80}px, 0) rotate(${dir * 8}deg)`;
      p.node.offsetWidth;
      p.node.style.transition = '';
      rest(p, d);
    }, AIR);
    settle();
  }

  function shuffle() {
    if (busy) return;
    busy = touched = true;
    const w = prints[0].node.offsetWidth, room = Math.min(w * 0.5, (stack.clientWidth - w) / Math.max(1, count - 1));
    prints.forEach((p, d) => {
      clearTimeout(p.timer);
      p.away = false;
      const k = d - (count - 1) / 2;
      p.node.style.opacity = 1;
      p.node.style.transform = `translate(${k * room}px, ${k * k * 7 - 10}px) rotate(${k * 8}deg)`;
    });
    setTimeout(() => {
      const top = order[0];
      do {
        for (let i = n - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      } while (order[0] === top);
      prints.forEach((p, d) => { show(p, order[d]); p.lean = lean(); });
      turn = 0;
      busy = false;
      settle();
    }, FAN);
  }

  follow(stack, {
    start(e) {
      if (busy || prints[0].away || e.target.closest('.print') !== prints[0].node) return false;
      held = prints[0];
    },
    move(dx, dy) {
      const [r, x, y] = held.lean;
      touched = true;
      held.node.classList.add('is-held');
      held.node.style.transform = `translate(${x * 0.4 + dx}px, ${y * 0.4 + dy}px) rotate(${r * 0.4 + dx * 0.05}deg)`;
    },
    end(dx, dy, vx, vy) {
      held.node.classList.remove('is-held');
      const far = Math.abs(dx) > held.node.offsetWidth * 0.3, fast = Math.abs(vx) > 0.4 && Math.abs(dx) > 12;
      if (far || fast) flick(Math.sign(fast ? vx : dx), dy + vy * 120);
      else rest(held, 0);
    },
    press(target) {
      const top = prints[0];
      if (target.closest('.print') === top.node) Viewer.open(photos, top.i, top.node);
    },
  });

  prints.forEach((p, d) => show(p, order[d]));
  settle();

  if (n > 1) {
    host.append(el('div', { class: 'toy-bar' },
      el('button', { class: 'toy-btn', type: 'button', text: 'Shuffle', onclick: shuffle }),
      tally,
      el('button', { class: 'toy-btn', type: 'button', text: 'Next', onclick: () => flick(1) })));
  }

  watch(host, '100% 0px', (on) => { near = on; for (const p of prints) (on ? p.paint.wake() : p.paint.sleep()); });

  // The first time it is properly in view, the top print leans out and back, to show it comes loose.
  if (!Ascii.reduced) {
    const peek = watch(stack, '-30% 0px', (seen) => {
      if (!seen) return;
      peek.disconnect();
      if (touched) return;
      prints[0].node.style.transform = 'translate(38px, -6px) rotate(7deg)';
      setTimeout(() => { if (!touched) rest(prints[0], 0); }, 420);
    });
  }
}

// ---------------------------------------------------------------- the film strip

export function reel(host, photos, api) {
  const { Ascii, Vault, Viewer, theme, el } = api;
  const n = photos.length;
  if (!n) return;
  const DRIFT = Ascii.reduced ? 0 : 16;   // px per second while nobody has touched it
  const frames = [];
  let span = 0, pitch = 0, hole = 0, pad = 0, x = 0, v = DRIFT, target = null;
  let raf = 0, last = 0, near = false, seen = false, touched = false, first = null, grabbed = 0, caught = false, shown = -1;

  host.classList.add('toy', 'toy-reel');
  const edges = [el('div', { class: 'holes' }), el('div', { class: 'holes' })];
  const film = el('div', { class: 'film' }, edges), tally = el('span', { class: 'toy-count' });
  host.append(film, el('div', { class: 'toy-bar' },
    el('button', { class: 'toy-btn', type: 'button', text: '<- Back', 'aria-label': 'Back one frame', onclick: () => step(-1) }),
    tally,
    el('button', { class: 'toy-btn', type: 'button', text: 'Next ->', 'aria-label': 'Next one frame', onclick: () => step(1) })));

  // The sprocket holes: one long row of them along each edge, slid along with the frames.
  const punched = edges.map((edge) => Ascii.scene(edge, (ctx, w, h) => {
    if (!hole) return;
    const { dpr, cw, ch } = Ascii.metrics();
    const wide = Math.round(hole * 0.5 / (cw / dpr)) * cw / dpr, inset = (h > 5.5 * ch / dpr ? 2 : 1) * ch / dpr;
    ctx.fillStyle = theme.blush;
    for (let hx = (hole - wide) / 2; hx < w; hx += hole) ctx.fillRect(hx, inset, wide, h - 2 * inset);
  }, { still: 0, manual: true }));

  function frame() {
    const node = el('button', { class: 'frame', type: 'button' });
    const f = { node, slot: null, i: -1 };
    f.source = () => Vault.image(photos[f.i].t);
    f.paint = Ascii.mount(node, f.source, { manual: true });
    film.append(node);
    return f;
  }

  // The strip is a row of numbered places, `pitch` apart, going on for ever both ways; place s holds
  // photo s mod n. Only the places on screen (and one either side) have a frame, and a frame that
  // slides off one end is given the next place at the other.
  function render() {
    const first = Math.floor(x / pitch) - 1, m = frames.length;
    for (let k = 0; k < m; k++) {
      const s = first + k, f = frames[((s % m) + m) % m];
      if (f.slot !== s) {
        f.slot = s;
        const i = ((s % n) + n) % n;
        if (f.i !== i) {
          f.i = i;
          f.node.setAttribute('aria-label', label(photos[i]));
          f.node.classList.remove('is-painted');
          f.paint.setSource(f.source);
          if (near) f.paint.wake();   // a painter whose last picture failed to load is asleep
        }
      }
      f.node.style.transform = `translate3d(${s * pitch - x + pad}px,0,0)`;
    }
    const shift = -(((x % hole) + hole) % hole);
    for (const edge of edges) edge.style.transform = `translate3d(${shift}px,0,0)`;
    // The counter names the frame crossing the middle of the strip.
    const mid = Math.floor((x + span / 2) / pitch), i = ((mid % n) + n) % n;
    if (i !== shown) { shown = i; tally.textContent = `${two(i + 1)} / ${two(n)}`; }
  }

  // Where the strip has to be for place s to sit in its middle.
  const middle = (s) => (s + 0.5) * pitch - span / 2;

  // Sizes come from the strip's height. Everything is rounded to whole characters, so each hole is
  // painted the same as the next.
  function layout() {
    const H = film.clientHeight, first = !pitch;
    if (!film.clientWidth || !H) return;
    span = film.clientWidth;
    const { dpr, cw, ch } = Ascii.metrics();
    const band = Math.max(3, Math.round(H * 0.1 / (ch / dpr))) * ch / dpr;
    const wide = (H - 2 * band) * 0.75;
    hole = Math.round(wide * 1.07 / 4 / (cw / dpr)) * cw / dpr;   // four holes to a frame
    pitch = hole * 4;
    pad = (pitch - wide) / 2;
    if (first) x = middle(0);
    film.style.setProperty('--band', band + 'px');
    film.style.setProperty('--frame', wide + 'px');
    for (const edge of edges) edge.style.width = (Math.ceil(span / hole) + 1) * hole + 'px';
    const count = Math.ceil(span / pitch) + 2;
    while (frames.length < count) frames.push(frame());
    while (frames.length > count) { const f = frames.pop(); f.paint.destroy(); f.node.remove(); }
    for (const f of frames) f.slot = null;
    render();
    for (const p of punched) p.repaint();
  }

  function wake(on) {
    near = on;
    for (const p of [...punched, ...frames.map((f) => f.paint)]) (on ? p.wake() : p.sleep());
  }

  function go() {
    if (raf || !seen || !pitch || (!v && target === null)) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    const dt = Math.min(now - last, 60) / 1000;
    raf = 0;
    if (target !== null) {
      x += (target - x) * (1 - Math.exp(-dt * 9));
      if (Math.abs(target - x) < 0.4) { x = target; target = null; }
    } else {
      x += v * dt;
      if (touched) { v *= Math.exp(-dt / 0.45); if (Math.abs(v) < 6) v = 0; }
    }
    render();
    go();
  }

  function glide(to) {
    touched = true;
    v = 0;
    if (Ascii.reduced) { x = to; render(); } else { target = to; go(); }
  }

  function step(dir) {
    if (pitch) glide(middle(Math.round(((target ?? x) + span / 2) / pitch - 0.5) + dir));
  }

  follow(film, {
    start(e) {
      caught = Math.abs(v) > 50;   // a press that stops a spinning strip is a catch, not a press
      first = touched ? null : e.pointerId;
      touched = true;
      v = 0; target = null; grabbed = x;
    },
    move(dx) { x = grabbed - dx; render(); },
    end(dx, dy, vx) { if (!Ascii.reduced) { v = -vx * 1000; go(); } },
    press(node, e) {
      const f = frames.find((one) => one.node === node.closest('.frame'));
      if (f && !(caught && e.detail)) Viewer.open(photos, f.i, f.node);
    },
  });

  // A thumb scrolling the page lands on the strip all the time. When the browser takes such a touch
  // over, it was not meant for the strip, which goes on drifting as if it had not been touched.
  film.addEventListener('pointerup', () => { first = null; });
  film.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== first) return;
    first = null;
    touched = false;
    v = DRIFT;
    go();
  });

  // A frame reached with the Tab key may be off the end of the strip: bring it to the middle.
  film.addEventListener('focusin', (e) => {
    const f = frames.find((one) => one.node === e.target);
    if (f && e.target.matches(':focus-visible')) glide(middle(f.slot));
  });

  new ResizeObserver(layout).observe(film);
  watch(host, '100% 0px', wake);
  watch(host, '0px', (on) => { seen = on; go(); });
}

// ---------------------------------------------------------------- the scratch-off hearts

const MASK = 64;                      // the foil remembers what is still covered on a canvas this many px square
const INNER = 0.9;                    // the photo fills this much of the heart; the rest is its red edge
const FOIL = 0.94;                    // the foil laps a little over that edge, so no photo shows round it
const TILTS = [-5, 4, -2, 6, -4, 2];  // degrees, card by card

// A heart filling the box w by h, shrunk towards its middle by k.
function heart(ctx, w, h, k = 1) {
  const X = (u) => w * (0.5 + (u - 0.5) * k), Y = (t) => h * (0.5 + (t - 0.5) * k);
  ctx.beginPath();
  ctx.moveTo(X(0.5), Y(0.97));
  ctx.bezierCurveTo(X(0.12), Y(0.7), X(-0.06), Y(0.4), X(0.05), Y(0.2));
  ctx.bezierCurveTo(X(0.15), Y(-0.02), X(0.43), Y(-0.02), X(0.5), Y(0.24));
  ctx.bezierCurveTo(X(0.57), Y(-0.02), X(0.85), Y(-0.02), X(0.95), Y(0.2));
  ctx.bezierCurveTo(X(1.06), Y(0.4), X(0.88), Y(0.7), X(0.5), Y(0.97));
  ctx.closePath();
}

export function scratch(host, photos, api) {
  const { Ascii, Vault, Viewer, theme, el } = api;
  const n = photos.length;
  if (!n) return;
  const GLINT = 0.8;                             // seconds a glint takes to cross one heart
  const EVERY = Math.max(4.5, n * 0.22 + 2.5);   // seconds from one wave of glints to the next
  const foils = [];                              // the hearts still covered
  let raf = 0, seen = false, drawn = 0;

  host.classList.add('toy', 'toy-scratch');
  host.style.setProperty('--narrow', n > 4 ? 3 : Math.min(n, 2));
  host.style.setProperty('--wide', Math.min(n, 6));

  photos.forEach((photo, i) => {
    const tilt = TILTS[i % TILTS.length];
    // The photo can take focus (not by Tab) so the viewer has somewhere to hand focus back to.
    const picture = el('div', { class: 'photo', tabindex: -1 }), foil = el('div', { class: 'foil' });
    const tag = i ? null : el('span', { class: 'tag', text: 'scratch me' });
    const box = el('div', { class: 'heart' }, picture, foil, tag);
    const button = el('button', { class: 'toy-btn', type: 'button', text: 'Reveal', 'aria-label': `Reveal photo ${photo.n}` });
    const card = el('div', { class: 'card' }, box, button);
    box.style.setProperty('--tilt', tilt + 'deg');
    host.append(card);
    let id = null, last = null, open = false, down = null, spent = -SWALLOW, stale = false;

    // The photo: its middle cut to a heart with a red edge, at the picture's own size. The painter
    // shrinks it to characters and leaves the cells outside the heart empty.
    Ascii.mount(picture, async () => {
      const bmp = await Vault.image(photo.t);
      const c = document.createElement('canvas'), side = Math.min(bmp.width, bmp.height);
      c.width = c.height = side;
      const g = c.getContext('2d');
      g.fillStyle = theme.red;
      heart(g, side, side);
      g.fill();
      heart(g, side, side, INNER);
      g.clip();
      g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) * 0.4, side, side, 0, 0, side, side);
      return c;
    });

    // The foil: what is left of it is kept small in `mask`, which also says how much has gone.
    const mask = document.createElement('canvas');
    mask.width = mask.height = MASK;
    const m = mask.getContext('2d', { willReadFrequently: true });
    heart(m, MASK, MASK, FOIL);
    m.fill();
    const covered = () => {
      const d = m.getImageData(0, 0, MASK, MASK).data;
      let sum = 0;
      for (let k = 3; k < d.length; k += 4) sum += d[k];
      return sum;
    };
    const whole = covered();

    // Painted when something changes, not on a clock: `shine` is how far a glint has got, or -1.
    const f = { i, shine: -1 };
    f.sheet = Ascii.scene(foil, (ctx, w, h) => {
      const stripe = (s, width, colour) => {
        ctx.lineWidth = width; ctx.strokeStyle = colour;
        ctx.beginPath(); ctx.moveTo(s, h); ctx.lineTo(s + h, 0); ctx.stroke();
      };
      ctx.save();
      ctx.fillStyle = theme.pink;
      ctx.fillRect(0, 0, w, h);
      for (let s = -h; s < w; s += w * 0.17) stripe(s, w * 0.06, theme.petal);
      if (f.shine >= 0) stripe(-h - w * 0.2 + f.shine * (w * 1.4 + h), w * 0.16, theme.paper);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0, w, h);
      ctx.restore();
    }, { mode: 'photo', ink: 0.6, still: 0 });
    foils.push(f);

    function reveal() {
      if (open) return;
      open = true;
      id = null;
      foils.splice(foils.indexOf(f), 1);
      card.classList.add('is-open');
      tag?.remove();
      button.textContent = 'Open';
      button.setAttribute('aria-label', `Open photo ${photo.n}`);
      setTimeout(() => { f.sheet.destroy(); foil.remove(); }, Ascii.reduced ? 0 : 700);
    }

    // Where a pointer is on the mask. The card is tilted, so turn the point back first.
    function where(e) {
      const r = foil.getBoundingClientRect(), a = -tilt * Math.PI / 180;
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      return [
        (0.5 + (dx * Math.cos(a) - dy * Math.sin(a)) / foil.offsetWidth) * MASK,
        (0.5 + (dx * Math.sin(a) + dy * Math.cos(a)) / foil.offsetHeight) * MASK,
      ];
    }

    function rub(to) {
      m.globalCompositeOperation = 'destination-out';
      m.lineCap = 'round';
      m.lineWidth = Math.min(30, Math.max(17, foil.offsetWidth * 0.16)) / foil.offsetWidth * MASK;
      m.beginPath();
      m.moveTo(last[0], last[1]);
      m.lineTo(to[0], to[1] + 0.01);   // never quite no length, so a press alone leaves a dot
      m.stroke();
      last = to;
      tag?.remove();
      if (covered() < whole * 0.45) reveal();
      // A fast finger sends several moves in one frame; one painting shows them all.
      if (stale) return;
      stale = true;
      requestAnimationFrame(() => { stale = false; f.sheet.repaint(); });
    }

    foil.addEventListener('pointerdown', (e) => {
      if (open || id !== null || e.button > 0) return;
      id = e.pointerId;
      foil.setPointerCapture(id);
      last = where(e);
      rub(last);
    });
    foil.addEventListener('pointermove', (e) => { if (e.pointerId === id) rub(where(e)); });
    const lift = (e) => { if (e.pointerId === id) id = null; };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) foil.addEventListener(type, lift);

    // A press on the uncovered photo opens it, but not the click left behind by the scratch that
    // uncovered it, nor by a rub that carries on after the foil has gone.
    box.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, scratch: !open }; });
    const done = (e) => {
      if (down && (down.scratch || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= DRAG)) spent = e.timeStamp;
      down = null;
    };
    box.addEventListener('pointerup', done);
    box.addEventListener('pointercancel', done);
    box.addEventListener('click', (e) => { if (open && e.timeStamp - spent >= SWALLOW) Viewer.open(photos, i, picture); });
    button.addEventListener('click', () => (open ? Viewer.open(photos, i, picture) : reveal()));
  });

  // Glints run along the covered hearts one after another, then rest. Only a heart whose glint has
  // moved is painted again.
  function glint(now) {
    raf = seen && foils.length ? requestAnimationFrame(glint) : 0;
    if (now - drawn < 45) return;
    drawn = now;
    for (const f of foils) {
      const at = (((now / 1000 - f.i * 0.22) % EVERY) + EVERY) % EVERY;
      const shine = at < GLINT ? at / GLINT : -1;
      if (shine !== f.shine) { f.shine = shine; f.sheet.repaint(); }
    }
  }
  if (!Ascii.reduced) watch(host, '0px', (on) => { seen = on; if (on && !raf) raf = requestAnimationFrame(glint); });
}
