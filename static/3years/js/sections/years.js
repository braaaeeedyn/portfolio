// years.js: the three year sections (Year One, Year Two, Year Three). main.js calls init() once for each.
//
// A year is a header (its numeral and title in characters, its dates, how many photos it holds), then
// its photos in the order of the manifest. The photos marked as moments stand alone, large, with their
// date beside them when they have one. The photos between two moments are set in runs, and
// four kinds of run take turns so that a year does not read as one grid:
//   rows     justified rows of mixed shapes: one or two to a row on a phone, more on a wide screen
//   strip    one tall row that scrolls sideways
//   scatter  a few tilted prints
//   mosaic   one photo large with two small beside it
// Every tile keeps its photo's own shape; nothing is cropped.
// About a third of the way down sits the year's toy from toys.js, with a few photos of its own that are
// shown nowhere else in the year. A slim marker sticks to the top edge while a year is on screen and
// counts the way through it in kisses.
//
// Exports init(root, manifest, api).

import { pile, reel, scratch } from '../toys.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TAU = Math.PI * 2;

// What sets the years apart: the toy, the words above it and how many photos it takes; the order in
// which the kinds of run take turns; the side the header and the first moment lean to; the colours.
const LOOKS = [
  { toy: pile, ask: 'Flick through these', take: [8, 12], kinds: ['rows', 'strip', 'scatter', 'mosaic'], lean: 'left', ink: ['hot', 'red'], acc: 'hot' },
  { toy: reel, ask: 'Give the reel a spin', take: [8, 12], kinds: ['scatter', 'mosaic', 'strip', 'rows'], lean: 'right', ink: ['red', 'deep'], acc: 'red' },
  { toy: scratch, ask: 'Scratch the hearts', take: [4, 6], kinds: ['strip', 'rows', 'mosaic', 'scatter'], lean: 'center', ink: ['hot', 'deep'], acc: 'deep' },
];

// The fewest and the most photos each kind of run takes.
const CAN = { rows: [1, 5], strip: [4, 8], scatter: [3, 5], mosaic: [3, 3] };
const TILT = [-2.6, 1.8, -1.2, 3, -3.2];   // degrees, for the prints of a scatter
const DROP = [0, 14, -6, 10, -10];         // px down, likewise
const SLIM = 0.5;                          // a photo narrower than this for its height (a photobooth strip) is very tall

const ar = (photo) => photo.w / photo.h;
const sum = (list) => list.reduce((a, b) => a + b, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 'YYYY-MM-DD' is read by its parts: new Date() would move the day in some time zones.
function day(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

// ---------------------------------------------------------------- what goes where

// How many of the photos left in a gap this kind of run takes; none when it does not suit them.
function fit(kind, rest) {
  const [min, max] = CAN[kind];
  for (let n = Math.min(max, rest.length); n >= min; n--) {
    if (rest.length - n === 1) continue;                          // one photo left over would have to stand alone
    const shapes = rest.slice(0, n).map(ar);
    if (kind !== 'rows' && Math.min(...shapes) < SLIM) continue;  // only rows keep a very tall photo big enough to read
    if (kind === 'strip' && sum(shapes) < 3) return 0;            // too short a row to need scrolling
    return n;
  }
  return 0;
}

// The photos the toy gets: not moments, no extreme shapes if that can be helped, and taken in
// neighbouring pairs spread through the year, so that the gaps they leave differ and the runs vary.
// Never more than two in five of what is free, so a small year keeps enough photos for its runs.
function forToy(free, [min, max]) {
  const want = Math.min(clamp(Math.round(free.length / 5), min, max), Math.max(3, Math.floor(free.length * 0.4)), free.length);
  const calm = free.filter((p) => ar(p) > 0.6 && ar(p) < 1.7);
  const pool = calm.length >= want ? calm : free;
  if (want >= pool.length) return new Set(pool);
  const picked = new Set();
  const pairs = Math.ceil(want / 2);
  for (let j = 0; j < pairs; j++) {
    const at = Math.floor((j + 0.5) * pool.length / pairs);
    for (const p of [pool[at], pool[at + 1] ?? pool[at - 1]]) if (picked.size < want) picked.add(p);
  }
  return picked;
}

// The year as a list of blocks, top to bottom: { kind, photos }.
function plan(year, look) {
  const toy = forToy(year.photos.filter((p) => !p.moment), look.take);
  const kinds = [...look.kinds];
  const blocks = [];
  const gap = [];
  const runs = () => {
    while (gap.length) {
      // The first kind in the queue that suits what is left, then it goes to the back: a kind that
      // was passed over keeps its place at the front.
      const kind = kinds.find((k) => fit(k, gap));
      kinds.push(...kinds.splice(kinds.indexOf(kind), 1));
      blocks.push({ kind, photos: gap.splice(0, fit(kind, gap)) });
    }
  };
  for (const p of year.photos) {
    if (p.moment) { runs(); blocks.push({ kind: 'moment', photos: [p] }); } else if (!toy.has(p)) gap.push(p);
  }
  runs();
  if (toy.size) {
    // A third of the way down, before a moment if one comes, so the toy follows a run.
    const third = (year.photos.length - toy.size) / 3;
    const after = (test) => {
      let shown = 0;
      return blocks.findIndex((b) => { const here = shown >= third && test(b); shown += b.photos.length; return here; });
    };
    let at = after((b) => b.kind === 'moment');
    if (at < 0) at = after(() => true);
    blocks.splice(at < 0 ? blocks.length : at, 0, { kind: 'toy', photos: [...toy] });
  }
  return blocks;
}

// The rows of a justified run, each a list of its photos' shapes. On a phone a row holds one photo
// or two, never more, and two only when neither would get less than a third of the row, so a tile
// stays big enough to read. `lead` starts with a single one.
function phoneRows(shapes, lead) {
  const rows = [];
  let i = 0;
  while (i < shapes.length) {
    const [a, b] = [shapes[i], shapes[i + 1]];
    const two = !(lead && i === 0) && i + 1 < shapes.length && a + b <= 2.05 && Math.min(a, b) / (a + b) >= 0.34;
    rows.push(shapes.slice(i, i + (two ? 2 : 1)));
    i += two ? 2 : 1;
  }
  return rows;
}

// On a wide screen: as many rows as bring each near `target` (the sum of its shapes, so a higher
// target is a lower row), cut where the rows come out most even.
function wideRows(shapes, target) {
  const total = sum(shapes);
  const count = Math.max(1, Math.round(total / target));
  const rows = [[]];
  let run = 0;
  for (const shape of shapes) {
    if (rows.length < count && rows.at(-1).length && run + shape / 2 > rows.length * total / count) rows.push([]);
    rows.at(-1).push(shape);
    run += shape;
  }
  return rows;
}

// ---------------------------------------------------------------- little drawings

function heart(ctx, x = 0, y = 0, s = 1) {
  ctx.beginPath();
  for (let a = 0; a < TAU; a += 0.12) {
    ctx.lineTo(x + s * Math.sin(a) ** 3, y - s * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5) / 16);
  }
  ctx.fill();
}

function sparkle(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x + s, y);
  for (let i = 1; i <= 4; i++) {
    const a = i * TAU / 4, mid = a - TAU / 8;
    ctx.quadraticCurveTo(x + 0.22 * s * Math.cos(mid), y + 0.22 * s * Math.sin(mid), x + s * Math.cos(a), y + s * Math.sin(a));
  }
  ctx.fill();
}

function bow(ctx) {
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, -0.1); ctx.lineTo(d, -0.72); ctx.lineTo(d, 0.5); ctx.closePath();
    ctx.moveTo(0, -0.1); ctx.lineTo(d * 0.62, 0.95); ctx.lineTo(d * 0.2, 0.95); ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, -0.1, 0.26, 0, TAU); ctx.fill();
}

// The stickers beside the moments, each drawn about (0, 0) and about two units across.
const STICKERS = [
  (ctx) => heart(ctx),
  (ctx) => { sparkle(ctx, -0.12, 0.12, 0.86); sparkle(ctx, 0.68, -0.66, 0.32); },
  (ctx) => { heart(ctx, -0.28, 0.2, 0.7); heart(ctx, 0.58, -0.5, 0.4); },
  bow,
];

// A sticker breathes a little and wobbles when it is pressed. Its ink thins towards the edge, so it is
// drawn in more than one kind of character.
function sticker(shape, color) {
  let hit = -9, was = false;
  return (ctx, w, h, t, pointer) => {
    if (pointer.down && !was) hit = t;
    was = pointer.down;
    const pop = Math.max(0, 1 - (t - hit) / 0.7);
    const u = Math.min(w, h) * 0.4 * (1 + 0.04 * Math.sin(t * 2.2) + 0.2 * pop * Math.cos((t - hit) * 16));
    ctx.translate(w / 2, h / 2);
    ctx.scale(u, u);
    const ink = ctx.createRadialGradient(-0.3, -0.4, 0.1, 0, 0, 1.3);
    ink.addColorStop(0, color);
    ink.addColorStop(1, color + '59');
    ctx.fillStyle = ink;
    shape(ctx);
  };
}

// A dotted rule with a heart in the middle.
function rule(dots, color) {
  return (ctx, w, h) => {
    ctx.fillStyle = dots;
    for (let x = 30; x < w / 2; x += 14) {
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(w / 2 + d * x, h / 2, 2.6, 0, TAU); ctx.fill(); }
    }
    ctx.fillStyle = color;
    heart(ctx, w / 2, h / 2, h * 0.46);
  };
}

// ---------------------------------------------------------------- the page

// One observer lets every tile of all three years rise as it scrolls in.
const arrivals = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) { e.target.classList.add('is-in'); arrivals.unobserve(e.target); }
  }
}, { rootMargin: '0px 0px -6% 0px' });

export function init(root, manifest, api) {
  const { el, Ascii, theme, mountPhoto } = api;
  const year = manifest.years.find((y) => y.key === root.id);
  const look = LOOKS[(year.n - 1) % LOOKS.length];
  const color = theme[look.acc];
  const place = new Map(year.photos.map((p, i) => [p, i]));
  const numeral = String(year.n).padStart(2, '0');
  root.dataset.lean = look.lean;
  root.style.setProperty('--acc', color);

  const vars = (node, values) => {
    for (const [k, v] of Object.entries(values)) node.style.setProperty('--' + k, v);
    return node;
  };
  const rise = (node, nth = 0) => {
    if (Ascii.reduced) return node;
    node.classList.add('yr-rise');
    arrivals.observe(node);
    return vars(node, { d: `${nth * 70}ms` });
  };
  // --ar is the tile's shape. --grow is its share of a justified row: its shape times 100, because
  // growth factors that add up to less than 1 would not fill the row.
  const tile = (photo) => {
    const host = vars(el('div', { class: 'yr-tile' }), { ar: ar(photo), grow: 100 * ar(photo) });
    mountPhoto(host, photo, { list: year.photos, index: place.get(photo) });
    return host;
  };

  let flip = look.lean === 'right';   // which side the next moment leads with
  let mirror = !flip;                 // and the next mosaic
  let stickers = year.n;              // each year starts on a different sticker
  let play = null;                    // starts the toy; set by its block
  const make = {
    moment([photo]) {
      const print = vars(el('div', { class: 'yr-print' }, tile(photo)), { tilt: flip ? '1deg' : '-1.2deg' });
      const charm = el('div', { class: 'yr-sticker', 'aria-hidden': 'true' });
      Ascii.scene(charm, sticker(STICKERS[stickers++ % STICKERS.length], color), { fps: 24 });
      const words = photo.date ? el('div', { class: 'yr-words' }, el('p', { class: 'kicker', text: day(photo.date) })) : null;
      const box = vars(el('div', { class: `wrap yr-moment${flip ? ' is-flip' : ''}` },
        rise(print), el('div', { class: 'yr-note' }, rise(charm, 2), words && rise(words, 3))), { ar: ar(photo) });
      flip = !flip;
      return box;
    },

    rows(photos) {
      const shapes = photos.map(ar);
      const tiles = photos.map((p, i) => rise(tile(p), i));
      const box = el('div', { class: 'wrap yr-rows' }, tiles);
      // `least` is the lowest sum of shapes a row is stretched across the column for. A row with less
      // would come out too tall, so its tiles are held narrower and the row sits centred; a row only
      // just short is stretched all the same, so it does not look like a row that missed the edge.
      // On a phone every other run starts with a single photo, where that costs no extra row.
      const pairs = phoneRows(shapes, false), led = phoneRows(shapes, true);
      const layouts = { phone: [flip && led.length === pairs.length ? led : pairs, 0.62], wide: [wideRows(shapes, 3.2), 2] };
      for (const [name, [rows, least]] of Object.entries(layouts)) {
        let i = 0;
        for (const row of rows) {
          const stretch = sum(row) >= 0.88 * least;
          for (const shape of row) vars(tiles[i++], { [`fit-${name}`]: stretch ? '100%' : `${100 * shape / least}%` });
          if (i < tiles.length) tiles[i - 1].after(el('i', { class: `yr-br is-${name}` }));
        }
      }
      return box;
    },

    strip(photos) {
      const track = el('div', { class: 'yr-track' }, photos.map((p, i) => rise(tile(p), i % 3)));
      const go = (dir) => track.scrollBy({ left: dir * track.clientWidth * 0.7, behavior: Ascii.reduced ? 'auto' : 'smooth' });
      const back = el('button', { type: 'button', 'aria-label': 'Earlier photos in this row', text: '<-', onclick: () => go(-1) });
      const on = el('button', { type: 'button', 'aria-label': 'More photos in this row', text: '->', onclick: () => go(1) });
      const nav = el('div', { class: 'wrap yr-nav' }, back, on);
      const sync = () => {
        const room = track.scrollWidth - track.clientWidth;
        nav.hidden = room < 8;
        back.disabled = track.scrollLeft < 8;
        on.disabled = track.scrollLeft > room - 8;
      };
      track.addEventListener('scroll', sync, { passive: true });
      new ResizeObserver(sync).observe(track);
      return el('div', { class: 'yr-strip' }, track, nav);
    },

    scatter(photos) {
      const box = vars(el('div', { class: 'wrap yr-scatter' }), { n: photos.length });
      photos.forEach((p, i) => {
        const print = vars(el('div', { class: 'yr-print' }, tile(p)), {
          k: Math.min(1.08, ar(p) / 0.75),   // of its cell's width: tall photos narrower, so the prints are about one height
          tilt: `${TILT[(i + year.n) % TILT.length]}deg`,
          drop: `${DROP[i % DROP.length]}px`,
        });
        box.append(rise(print, i));
      });
      return box;
    },

    mosaic(photos) {
      const big = photos[mirror ? 2 : 0];
      const small = photos.filter((p) => p !== big);
      // The width that makes the two small photos, stacked, exactly as tall as the large one.
      const stack = sum(small.map((p) => 1 / ar(p)));
      const side = vars(el('div', { class: 'yr-side' }, small.map((p, i) => rise(tile(p), i + 1))), {
        f: 1 / (1 + ar(big) * stack),
        g: 1 + ar(big),
      });
      const large = rise(tile(big));
      const box = vars(el('div', { class: 'wrap yr-mosaic' }, mirror ? [side, large] : [large, side]), { a: ar(big) + 1 / stack });
      mirror = !mirror;
      return box;
    },

    toy(photos) {
      const host = el('div', { class: 'yr-toy-host' });
      play = () => look.toy(host, photos, api);
      return el('div', { class: 'wrap yr-toy' }, el('h3', { class: 'yr-ask', text: look.ask }), host);
    },
  };

  // ---- the header
  const num = el('div', { class: 'yr-num', 'aria-hidden': 'true' });
  const title = el('h2', { class: 'yr-title', 'aria-label': year.title });
  const line = el('div', { class: 'yr-rule', 'aria-hidden': 'true' });
  const count = year.photos.length;
  const head = el('header', { class: 'wrap yr-head' }, num, title,
    el('div', { class: 'yr-meta' },
      el('p', { class: 'kicker', text: `${day(year.from)} – ${day(year.to)}` }),
      el('p', { class: 'yr-count', text: `${count} photo${count === 1 ? '' : 's'}` }),
      year.blurb ? el('p', { class: 'cap', text: year.blurb }) : null),
    line);
  Ascii.text(num, numeral, { align: look.lean, font: theme.mono, weight: 700, colors: [theme.pink] });
  Ascii.text(title, year.title, { align: look.lean, colors: look.ink.map((name) => theme[name]) });
  Ascii.scene(line, rule(theme.pink, color), { still: 0 });

  // ---- the marker: shown once the header has scrolled away, gone again with the end of the section
  const kisses = el('b');
  const rest = el('span');
  const mark = el('div', { class: 'yr-mark', 'aria-hidden': 'true' }, el('p', {}, `${numeral} ${year.title} `, kisses, rest));
  let on = false, waiting = false, done = -1;
  const step = () => {
    waiting = false;
    const box = root.getBoundingClientRect();
    const now = Math.round(10 * clamp(-box.top / Math.max(1, box.height - innerHeight), 0, 1));
    if (now === done) return;
    done = now;
    kisses.textContent = 'x'.repeat(now);
    rest.textContent = '·'.repeat(10 - now);
  };
  new IntersectionObserver(([e]) => {
    on = !e.isIntersecting && e.boundingClientRect.top < 0;
    mark.classList.toggle('is-on', on);
    if (on) step();
  }).observe(head);
  addEventListener('scroll', () => {
    if (on && !waiting) { waiting = true; requestAnimationFrame(step); }
  }, { passive: true });

  root.append(mark, head, ...plan(year, look).map((block) => make[block.kind](block.photos)));

  // The toy is started once its element is on the page and has a width. If it fails it must not take
  // the year down with it: its block stays hidden for as long as it is empty.
  try { play?.(); } catch (err) { console.error(`[${year.key} toy]`, err); }
}
