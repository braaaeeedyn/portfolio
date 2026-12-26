// xmas.js: the Christmas part of the page. A band of night between a bank of cloud and drifts of snow,
// with the title, a tree in tiny characters whose ornaments are photos, presents under it that unwrap
// into more photos, a star that works the tree's lights, and snow that swirls away from a finger.
//
// Exports init(root, manifest, api). root is <section id="xmas">; manifest.xmas gives the title and
// the blurb. The photos are a fresh pick on every visit from all three years, dealt from the years in
// turn so each gets its share: as many as the tree holds (8 on a phone, 14 on a wide screen) and up to
// 8 presents. With fewer photos than that, about four in ten are wrapped so there is always something
// to open, and hooks left empty get plain ornaments drawn on the tree. With no photos at all the tree,
// its lights, the star and the snow still stand.

const GIFTS = 8;
// The tree, in shares of its box's height: where the first bough starts, how far apart boughs start,
// and how far each one hangs.
const TIERS = 5, APEX = 0.125, STEP = 0.13, DROP = 0.215;
// Where ornaments hang, as [x, y] shares of the tree's box, from the top down.
const HOOKS = {
  narrow: [[0.47, 0.285], [0.62, 0.41], [0.35, 0.50], [0.69, 0.565], [0.47, 0.635], [0.22, 0.70], [0.76, 0.75], [0.50, 0.80]],
  wide: [[0.52, 0.275], [0.40, 0.39], [0.62, 0.43], [0.30, 0.535], [0.50, 0.51], [0.69, 0.56], [0.23, 0.70], [0.41, 0.645],
    [0.59, 0.68], [0.77, 0.705], [0.22, 0.82], [0.41, 0.78], [0.60, 0.815], [0.80, 0.82]],
};
// Wrapping paper and ribbon for the presents, by the names of the page's colours.
const LOOKS = [['red', 'paper'], ['petal', 'hot'], ['hot', 'paper'], ['paper', 'red'], ['pink', 'deep']];

const clamp = (v) => Math.min(1, Math.max(0, v));
const around = (v, span) => ((v % span) + span) % span;
// The same number from 0 to 1 for the same n: random-looking, but still from one frame to the next.
const hash = (n) => { const s = Math.sin(n * 127.1 + 31.7) * 43758.5453; return s - Math.floor(s); };
// A colour of the page (always written #rrggbb in base.css) at a given strength.
const tint = (hex, a) => hex + Math.round(clamp(a) * 255).toString(16).padStart(2, '0');

// How many rows of characters the pale page reaches into an edge strip at x (CSS pixels): lobes of
// cloud hanging into the top of the night, drifts of snow rising into the bottom of it.
const skyLine = (x, rows) => Math.round(rows * (0.2 + 0.48 * Math.sqrt(Math.sin(x / 44 + 0.6 + 0.9 * Math.sin(x / 150)) ** 2 + 0.04) + 0.12 * Math.sin(x / 97)));
const driftLine = (x, rows) => Math.round(rows * (0.5 - 0.22 * Math.sin(x / 74) - 0.12 * Math.sin(x / 29 + 1)));

// A fresh pick of up to `want` photos, dealt from the years in turn.
function choose(years, want) {
  const piles = years.filter((photos) => photos.length).map((photos) => {
    const pile = [...photos];
    for (let i = pile.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pile[i], pile[j]] = [pile[j], pile[i]];
    }
    return pile;
  });
  const out = [];
  while (out.length < want && piles.some((pile) => pile.length)) {
    for (const pile of piles) if (pile.length && out.length < want) out.push(pile.pop());
  }
  return out;
}

// The parts of the tree that never move: trunk, snow at its foot, boughs, and a plain ornament on
// every hook in `bare`. `c` draws in the tree box's own pixels (w by h).
function paintTree(c, w, h, T, bare, size) {
  const cx = w / 2;
  c.fillStyle = T.deep; c.fillRect(cx - w * 0.05, h * 0.84, w * 0.1, h * 0.11);
  c.fillStyle = T.red; c.fillRect(cx - w * 0.05, h * 0.84, w * 0.035, h * 0.11);
  const mound = c.createLinearGradient(0, h * 0.915, 0, h * 0.98);
  mound.addColorStop(0, T.paper); mound.addColorStop(1, tint(T.petal, 0.3));
  c.fillStyle = mound;
  c.beginPath(); c.ellipse(cx, h * 0.98, w * 0.3, h * 0.065, 0, Math.PI, 0); c.fill();

  // From the lowest bough up, so each one lies over the dark top of the one below. The hem of a bough
  // is a row of points hanging down, the ones in the middle a little higher so it sweeps outward.
  const boughs = (each) => {
    for (let k = TIERS - 1; k >= 0; k--) {
      const top = h * (APEX + k * STEP), drop = h * DROP, bot = top + drop, hw = w * (0.17 + 0.075 * k), tips = 3 + k;
      const tipY = (i) => bot - drop * 0.13 * (1 - (2 * i / tips - 1) ** 2);
      const hem = () => {
        for (let i = tips; i > 0; i--) {
          const x = cx + hw * (2 * (i - 1) / tips - 1);
          c.quadraticCurveTo(x + hw / tips, tipY(i - 0.5) - drop * 0.15, x, tipY(i - 1));
        }
      };
      c.beginPath();
      each(top, drop, bot, hw, hem, k);
    }
  };
  boughs((top, drop, bot, hw, hem, k) => {
    const shade = c.createLinearGradient(0, top, 0, bot);
    shade.addColorStop(k ? 0.36 : 0, tint(T.deep, 0.75));      // dark where the bough above shades it
    shade.addColorStop(0.58, T.red); shade.addColorStop(0.84, T.hot); shade.addColorStop(1, T.pink);
    c.fillStyle = shade;
    c.moveTo(cx, top);
    c.quadraticCurveTo(cx + hw * 0.7, top + drop * 0.42, cx + hw, bot);
    hem();
    c.quadraticCurveTo(cx - hw * 0.7, top + drop * 0.42, cx, top);
    c.fill();
  });

  // Needles: thin every character by a different amount, so the boughs are not walls of one letter.
  const img = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
  for (let i = 3, n = 0; i < img.data.length; i += 4, n++) img.data[i] *= 0.6 + 0.4 * hash(n);
  c.putImageData(img, 0, 0);

  // Snow along every hem, left whole so the layers read.
  c.strokeStyle = T.paper; c.lineWidth = w * 0.02; c.lineJoin = 'round';
  boughs((top, drop, bot, hw, hem) => { c.moveTo(cx + hw, bot); hem(); c.stroke(); });

  bare.forEach(([x, y]) => {
    const r = w * size * 0.4, bx = x * w, by = y * h;
    const pearl = c.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.1, bx, by, r);
    pearl.addColorStop(0, T.paper); pearl.addColorStop(0.6, T.petal); pearl.addColorStop(1, T.pink);
    c.fillStyle = pearl; c.beginPath(); c.arc(bx, by, r, 0, 7); c.fill();
    c.fillStyle = T.paper; c.fillRect(bx - r * 0.3, by - r * 1.3, r * 0.6, r * 0.4);
  });
}

// One wrapped present in a box w by h. g picks its paper, ribbon and size; p runs from 0 (wrapped) to
// 1 (gone) as it opens: light comes out, the ribbon falls, the lid flies off and the box fades.
function drawGift(ctx, w, h, T, g, p) {
  const [paper, ribbon] = LOOKS[g % LOOKS.length].map((name) => T[name]);
  const cw = w / ctx.canvas.width, ch = h / ctx.canvas.height;      // one character
  const bw = w * (0.68 + 0.26 * hash(g + 2)), bh = Math.round(h * (0.44 + 0.24 * hash(g + 9)) / ch) * ch;
  const x = (w - bw) / 2, y = h - bh, lid = 3 * ch, band = bw * 0.17;
  const left = (from, to) => 1 - clamp((p - from) / (to - from));
  if (p) {
    const glow = ctx.createRadialGradient(w / 2, y, 0, w / 2, y, w * (0.25 + 0.5 * p));
    glow.addColorStop(0, T.gold); glow.addColorStop(1, tint(T.gold, 0));
    ctx.globalAlpha = Math.sin(Math.PI * clamp(p / 0.9));
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  }
  ctx.globalAlpha = 0.8 * left(0.3, 0.85);
  ctx.fillStyle = paper; ctx.fillRect(x, y, bw, bh);
  ctx.globalAlpha = 0.55 * left(0.3, 0.85);
  ctx.fillStyle = ribbon;
  if (g % 3 === 1) for (let s = y + ch; s < h - ch; s += 2 * ch) ctx.fillRect(x, s, bw, ch);
  if (g % 3 === 2) {
    for (let r = 1; y + r * ch < h - ch; r += 2) {
      for (let d = (r % 4 === 1 ? 1 : 3.5) * cw; d < bw - 2 * cw; d += 5 * cw) ctx.fillRect(x + d, y + r * ch, 2 * cw, ch);
    }
  }
  ctx.globalAlpha = left(0.05, 0.6);
  ctx.fillRect(w / 2 - band / 2, y + p * h * 0.5, band, bh);
  ctx.translate(w / 2, y - Math.sin(clamp(p * 1.2) * Math.PI / 2) * h * 0.5);
  ctx.rotate((g % 2 ? 1 : -1) * p * 0.9);
  ctx.globalAlpha = left(0.4, 0.8);
  ctx.fillStyle = paper; ctx.fillRect(-bw / 2 - 1.5 * cw, -lid, bw + 3 * cw, lid);
  ctx.fillStyle = ribbon; ctx.fillRect(-band / 2, -lid, band, lid);
  ctx.beginPath();
  ctx.ellipse(-band * 0.85, -lid - band * 0.45, band * 0.9, band * 0.55, -0.5, 0, 7);
  ctx.ellipse(band * 0.85, -lid - band * 0.45, band * 0.9, band * 0.55, 0.5, 0, 7);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function init(root, manifest, api) {
  const { Ascii, Vault, Viewer, theme: T, el, mountPhoto } = api;
  const { title, blurb } = manifest.xmas;
  const wide = matchMedia('(min-width: 760px) and (min-height: 600px)');      // the same as in xmas.css
  const still = Ascii.reduced || Ascii.freeze.at != null;
  const pick = choose(manifest.years.map((year) => year.photos), HOOKS.wide.length + GIFTS);
  const finger = { x: 0, y: 0, on: false };
  let lit = true, flipAt = -Infinity, clock = 0, near = false, made = [], tree = null;

  const night = el('div', { class: 'x-night' });
  const sky = el('div', { class: 'x-edge x-sky' }), drift = el('div', { class: 'x-edge x-drift' });
  const win = el('div', { class: 'x-snow-win' });
  const band = el('div', { class: 'x-band wrap' });
  root.replaceChildren(night, sky, drift, band, el('div', { class: 'x-snow' }, win));

  // ---- the edges of the night

  // Loose characters either side of an edge: snow dust on the night side, a blush of shade on the pale.
  const edge = (host, line, dir) => Ascii.scene(host, (ctx, w) => {
    const { width: cols, height: rows } = ctx.canvas;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);      // one pixel of this drawing is one character
    for (let i = 0; i < cols; i++) {
      const at = line((i + 0.5) * w / cols, rows);
      for (let j = 0; j < rows; j++) {
        const d = (j + 0.5 - at) * dir, r = hash(i * 7.31 + j * 131.7);
        const a = (d > 0 ? clamp(1 - d / 7) ** 1.7 : 0.55 * clamp(1 + d / 5) ** 1.5) * (0.75 + 0.25 * r);
        if (a < 0.03) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = d > 0 ? T.paper : T.pink;
        ctx.fillRect(i, j, 1, 1);
      }
    }
    ctx.restore();
  }, { still: 0 });
  edge(sky, skyLine, 1);
  edge(drift, driftLine, -1);

  // The night is cut to the same two lines, in steps one character wide, so its edges are ragged rows
  // of characters and the pale page itself is the cloud and the snow.
  const shape = () => {
    const w = root.clientWidth, { dpr, cw, ch } = Ascii.metrics();
    const cols = Math.max(1, Math.round(w * dpr / cw));
    const steps = (host, line, from) => {
      const rows = Math.max(1, Math.round(host.clientHeight * dpr / ch)), out = [];
      for (let i = 0; i < cols; i++) {
        const y = (from + line((i + 0.5) * w / cols, rows) * host.clientHeight / rows).toFixed(2);
        out.push(`${(i * w / cols).toFixed(2)}px ${y}px`, `${((i + 1) * w / cols).toFixed(2)}px ${y}px`);
      }
      return out;
    };
    const cut = [...steps(sky, skyLine, 0), ...steps(drift, driftLine, root.clientHeight - drift.clientHeight).reverse()];
    night.style.clipPath = `polygon(${cut.join(',')})`;
  };
  new ResizeObserver(shape).observe(root);

  // ---- the snow

  // The snow's own layer takes no touches (they belong to the ornaments), so the finger is read here.
  const touch = (e) => {
    const p = e.touches ? e.touches[0] : e;
    finger.x = p.clientX; finger.y = p.clientY; finger.on = true;
  };
  const lift = () => { finger.on = false; };
  // touchmove as well as the pointer: it keeps coming while her finger is scrolling the page.
  for (const type of ['pointerdown', 'pointermove', 'touchmove']) root.addEventListener(type, touch, { passive: true });
  for (const type of ['pointerleave', 'touchend', 'touchcancel']) root.addEventListener(type, lift);

  const flakes = Array.from({ length: 220 }, (_, i) => ({ x: hash(i + 0.1), y: hash(i + 0.4), z: hash(i + 0.7), ox: 0, oy: 0 }));
  let last = 0;
  const snow = Ascii.scene(win, (ctx, w, h, t) => {
    const dt = clamp((t - last) * 10) / 10, calm = Math.exp(-dt), box = finger.on && win.getBoundingClientRect();
    last = t;
    const count = Math.min(flakes.length, Math.round(w * h / 3800));
    const cw = w / ctx.canvas.width, ch = h / ctx.canvas.height;      // one character
    ctx.fillStyle = T.paper;
    for (let i = 0; i < count; i++) {
      const f = flakes[i];
      const x = around(f.x * w + Math.sin(t * (0.4 + f.z) + i) * (6 + 16 * f.z) + t * 5, w + 12) - 6 + f.ox;
      const y = around(f.y * h + t * (14 + 42 * f.z), h + 12) - 6 + f.oy;
      if (box) {
        const dx = x - (finger.x - box.left), dy = y - (finger.y - box.top), d = Math.hypot(dx, dy) || 1;
        if (d < 120) {
          const push = (1 - d / 120) * 700 * dt / d;      // away from the finger, and round it
          f.ox += (dx - dy * 0.8) * push;
          f.oy += (dy + dx * 0.8) * push;
        }
      }
      f.ox *= calm; f.oy *= calm;
      // A flake fills whole characters. A far one is a faint dot or tick; a near one is brighter and
      // faster, with a glint either side of it.
      const col = Math.round(x / cw) * cw, row = Math.round(y / ch) * ch;
      if (f.z > 0.75) { ctx.globalAlpha = 0.2; ctx.fillRect(col - cw, row, 3 * cw, ch); }
      ctx.globalAlpha = f.z > 0.75 ? 1 : 0.12 + 0.3 * f.z;
      ctx.fillRect(col, row, cw, ch);
    }
    ctx.globalAlpha = 1;
  }, { manual: true, fps: 24 });

  // The snow and the tree's lights run only while the section is on screen, and so do the presents'
  // wiggles (the class).
  new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    root.classList.toggle('is-near', near);
    for (const s of [snow, tree]) if (near) s.wake(); else s.sleep();
  }, { rootMargin: '25% 0px' }).observe(root);

  // ---- everything in the band; built again when the screen crosses between narrow and wide

  function build() {
    made.forEach((handle) => handle.destroy());
    made = [];
    band.replaceChildren();
    // size: an ornament's width as a share of the tree's, as xmas.css has it.
    const hooks = wide.matches ? HOOKS.wide : HOOKS.narrow, size = wide.matches ? 0.115 : 0.145;
    const shown = pick.slice(0, hooks.length + GIFTS);
    const hung = Math.min(hooks.length, shown.length - Math.min(GIFTS, Math.round(shown.length * 0.4)));
    const taken = Array.from({ length: hung }, (_, i) => Math.floor((i + 0.5) * hooks.length / hung));
    const bare = hooks.filter((_, i) => !taken.includes(i));

    if (title) {
      // On a narrow screen a long title is set on two lines, so its characters stay chunky.
      const words = title.split(' ');
      let lines = [title];
      if (!wide.matches && title.length > 10) {
        for (let i = 1; i < words.length; i++) {
          const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
          if (Math.max(two[0].length, two[1].length) < Math.max(...lines.map((l) => l.length))) lines = two;
        }
      }
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = `900 100px ${T.round}`;
      const ratio = Math.max(...lines.map((l) => pen.measureText(l).width)) / (100 * lines.length);
      const host = el('div', { class: 'x-title-art', style: { aspectRatio: String(ratio) } });
      band.append(el('h2', { class: 'x-title' }, host));
      made.push(Ascii.text(host, lines.join('\n'), { colors: [T.paper, T.petal] }));
    }
    const hint = ['press the star', hung && 'press an ornament', shown.length > hung && 'unwrap a present'];
    band.append(el('p', { class: 'x-hint' }, hint.filter(Boolean).map((words) => el('span', { text: words }))));
    if (blurb) band.append(el('p', { class: 'x-blurb cap', text: blurb }));

    // The tree: boughs kept as a finished drawing, with the lights and the star drawn over it live.
    const art = el('div', { class: 'x-tree-art' });
    const star = el('button', { class: 'x-star', type: 'button', 'aria-label': 'Tree lights', 'aria-pressed': String(lit) });
    const box = el('div', { class: 'x-tree', role: 'group', 'aria-label': 'Christmas tree' }, art, star);
    let kept = null;
    tree = Ascii.scene(art, (ctx, w, h, t) => {
      const { width, height } = ctx.canvas, cx = w / 2;
      if (!kept || kept.width !== width || kept.height !== height) {
        kept = document.createElement('canvas');
        kept.width = width; kept.height = height;
        const c = kept.getContext('2d', { willReadFrequently: true });
        c.scale(width / w, height / h);
        paintTree(c, w, h, T, bare, size);
      }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(kept, 0, 0); ctx.restore();
      clock = t;
      const dot = (x, y, r, colour) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };

      // A string of bulbs slung across each bough, one way then the other. Switching runs down the tree.
      for (let k = 0, id = 0; k < TIERS; k++) {
        const top = h * (APEX + k * STEP), hw = w * (0.17 + 0.075 * k) * (k % 2 ? -1 : 1), bulbs = 4 + 2 * k;
        for (let b = 0; b < bulbs; b++, id++) {
          const u = (b + 0.5) / bulbs, x = cx + hw * (1.33 * u - 0.55), y = top + h * DROP * (0.62 + 0.18 * u + 0.5 * u * (1 - u));
          const on = (t - flipAt) * 70 > id ? lit : !lit;
          const glow = Ascii.reduced ? 1 : 0.6 + 0.4 * Math.sin(t * (1.5 + 2.5 * hash(id)) + 40 * hash(id + 0.5));
          if (on) dot(x, y, w * 0.03, tint(T.gold, 0.4 * glow));
          dot(x, y, w * 0.013, on ? tint(T.gold, 0.5 + 0.5 * glow) : T.deep);
        }
      }

      const R = w * 0.095, kick = Math.exp(-Math.max(0, t - flipAt) * 5);      // the star jumps when pressed
      ctx.translate(cx, h * 0.088);
      if (lit) {
        // Rays between the points, breathing a little.
        const reach = R * (1.7 + (Ascii.reduced ? 0 : 0.18 * Math.sin(t * 2.4)));
        ctx.strokeStyle = tint(T.gold, 0.55); ctx.lineWidth = R * 0.13;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = Math.PI / 2 + i * Math.PI * 0.4;
          ctx.moveTo(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85);
          ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
        }
        ctx.stroke();
      }
      ctx.rotate(kick * 0.7);
      ctx.scale(1 + kick * 0.3, 1 + kick * 0.3);
      ctx.fillStyle = lit ? T.gold : tint(T.petal, 0.45);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * 0.46 : R;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.fill();
    }, { manual: true, fps: 15 });
    made.push(tree);
    star.addEventListener('click', () => {
      lit = !lit;
      flipAt = still ? -Infinity : clock;
      star.setAttribute('aria-pressed', String(lit));
      tree.repaint();
    });

    shown.slice(0, hung).forEach((photo, i) => {
      const [x, y] = hooks[taken[i]];
      const cap = el('span', { class: 'x-cap' }), ball = el('span', { class: 'x-ball' });
      const orn = el('button', {
        class: 'x-orn', type: 'button', 'aria-label': `Open photo ${i + 1}`,
        style: { left: `${x * 100}%`, top: `${y * 100}%` },
      }, cap, ball);
      // It swings first; the photo opens when the swing is over.
      orn.addEventListener('click', () => orn.classList.add('is-swinging'));
      orn.addEventListener('animationend', () => { orn.classList.remove('is-swinging'); Viewer.open(shown, i, orn); });
      box.append(orn);
      made.push(
        Ascii.scene(cap, (ctx, w, h) => {
          ctx.fillStyle = tint(T.paper, 0.6); ctx.fillRect(w * 0.3, 0, w * 0.4, h * 0.5);
          ctx.fillStyle = T.paper; ctx.fillRect(0, h * 0.4, w, h * 0.6);
        }, { still: 0, cell: 3 }),
        // Finer characters than the rest of the page: an ornament is too small a picture otherwise.
        Ascii.mount(ball, () => Vault.image(photo.t), { cell: 3 }),
      );
    });
    band.append(box);

    if (shown.length > hung) {
      const row = el('div', { class: 'x-gifts', role: 'group', 'aria-label': 'Presents' });
      shown.slice(hung).forEach((photo, g) => {
        const inside = el('div', { class: 'x-inside' });
        const paper = el('button', { class: 'x-wrap', type: 'button', 'aria-label': `Unwrap present ${g + 1}` });
        const gift = el('div', { class: 'x-gift' }, inside, paper);
        let p = 0;
        const wrapping = Ascii.scene(paper, (ctx, w, h) => drawGift(ctx, w, h, T, g, p), { still: 0 });
        made.push(wrapping);
        paper.addEventListener('click', () => {
          if (p) return;
          made.push(mountPhoto(inside, photo, { keepShape: true, list: shown, index: hung + g }));
          inside.setAttribute('aria-label', `Open photo ${hung + g + 1}`);
          gift.classList.add('is-open');
          const began = performance.now();
          const step = () => {
            p = Ascii.reduced ? 1 : clamp(Math.max(0.001, (performance.now() - began) / 950));
            if (p < 1) { wrapping.repaint(); requestAnimationFrame(step); return; }
            // Keep the keyboard's place: the wrapping is gone, the photo is what can be pressed now.
            const focused = document.activeElement === paper;
            wrapping.destroy();
            paper.remove();
            if (focused) inside.focus({ preventScroll: true });
          };
          step();
        });
        row.append(gift);
      });
      band.append(row);
    }
    if (near) tree.wake();
  }

  wide.addEventListener('change', build);
  build();
}
