// gate.js: the love lock that asks for the password, then the film of the present opening.
//
//   runGate(root, api)   shows the lock in `root` (the #gate element), checks what is typed against the
//                        vault, calls api.onUnlock(manifest) the moment it is right so the page builds
//                        underneath, plays the film and resolves once the gate has faded and been removed.
//                        A reload in the same tab goes straight through.
//
// The lock and the film are one full-screen drawing in tiny characters. The words, the input and the
// buttons are real elements laid over it. The film is a pure function of its time `t` (see film()).
//
// Switches after '#', for testing: pw=<password> plays the film without the lock, skip leaves the film
// out, lock shows the lock even when pw is given, t=<seconds> holds the film at that moment.

const T_SETTLE = 2.4;   // the present stops turning and lands
const T_POP = 3.0;      // the lid comes off
const T_RISE = 3.45;    // the heart starts up out of the box
const T_FLOOD = 6.25;   // the light starts to take the whole screen
const T_FADE = 7.15;    // the screen is all blush and the gate starts to fade
const FADE = 0.6;
const T_STILL = 5.8;    // the finished moment, shown on its own when less motion is asked for
const STILL_HOLD = 1.5;
const LOCK_POP = 0.55;  // the shackle springs open before the film starts
const LOCK_OUT = 0.6;   // the open lock drifts away during the film's first moments
const SKIP_AFTER = 1;
const INK = 0.85;       // how strongly the characters stand out of the drawing
const YAW_END = -0.62;  // how the present stands once it has stopped turning

const TAU = Math.PI * 2;
const WHITE = [255, 255, 255];
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const span = (t, a, b) => clamp((t - a) / (b - a));
const easeIn = (x) => x * x * x;
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (2 - 2 * x) ** 3 / 2);
// Goes a little past 1 and comes back. Never below 0, so sizes made with it are safe to draw.
const back = (x) => Math.max(0, 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
// A wobble that starts at `at` and dies away.
const ring = (t, at, freq, decay) => (at == null || t < at ? 0 : Math.exp(-decay * (t - at)) * Math.sin(freq * (t - at)));
// The same "random" number every time for the same i and k, so the film never changes between frames.
const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

const mix = (a, b, x) => a.map((v, i) => v + (b[i] - v) * x);
const ink = (c, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;
// A colour picked along a list of colours, s from 0 (first) to 1 (last).
function ramp(stops, s, alpha = 1) {
  const x = clamp(s) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x));
  return ink(mix(stops[i], stops[i + 1], x - i), alpha);
}

function trace(ctx, pts) {
  ctx.beginPath();
  for (const p of pts) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
}
function fill(ctx, pts, style) {
  trace(ctx, pts);
  ctx.fillStyle = style;
  ctx.fill();
}

// The heart curve, 32 units wide and 29 tall, k pixels to the unit. (x, y) is a little above its middle.
function heart(ctx, x, y, k, style) {
  ctx.beginPath();
  for (let a = 0; a < TAU; a += 0.1) {
    ctx.lineTo(x + 16 * Math.sin(a) ** 3 * k,
      y - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * k);
  }
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
}

// A spark: a diamond r wide, taller than it is wide.
const spark = (ctx, x, y, r, style) => fill(ctx, [[x, y - r * 1.6], [x + r, y], [x, y + r * 1.6], [x - r, y]], style);

// ---------------------------------------------------------------- the dark stage

function backdrop(ctx, w, h, n, C) {
  ctx.fillStyle = ink(C.night);
  ctx.fillRect(0, 0, w, h);
  const count = Math.round(w * h / 19000), tall = h + 60;
  for (let i = 0; i < count; i++) {
    const y = h + 30 - ((n * (7 + rnd(i, 1) * 12) + rnd(i, 2) * tall) % tall);
    const x = rnd(i, 3) * w + Math.sin(n * 0.6 + i) * 10;
    heart(ctx, x, y, (5 + rnd(i, 4) * 7) / 16, ink(mix(C.night, C.deep, 0.4 + rnd(i, 5) * 0.5)));
  }
}

// ---------------------------------------------------------------- the love lock

// r is the spot it is drawn in. st: tilt (radians), scale, lift (the shackle's jiggle, pixels), open
// (0 shut to 1 sprung), glow (light in the keyhole, 0 to 1), burst (seconds since it opened, or null),
// away (0 to 1: drifting off as the film starts).
function lock(ctx, r, st, C) {
  const hw = Math.min(r.w * 0.42, r.h / 2.95), k = hw / 16;
  const rs = hw * 0.5, lw = hw * 0.3;
  ctx.save();
  ctx.globalAlpha = 1 - st.away;
  ctx.translate(r.x + r.w / 2, r.y + r.h - 18.5 * k - st.away * hw * 0.5);
  ctx.rotate(st.tilt);
  ctx.scale(st.scale, st.scale);

  if (st.burst != null) {
    const x = span(st.burst, 0, 0.9);
    for (let i = 0; i < 12; i++) {
      const a = (i + rnd(i, 7)) / 12 * TAU, d = hw * (0.7 + (1.3 + rnd(i, 8)) * easeOut(x));
      heart(ctx, Math.cos(a) * d, Math.sin(a) * d - 3 * k + hw * 0.6 * x * x, hw * 0.012 * (1 - x) * (1 + rnd(i, 9)),
        ink([C.pink, C.hot, C.petal][i % 3]));
    }
  }

  // The shackle: it lifts along the leg that stays in the body and swings about it.
  ctx.save();
  ctx.translate(-rs, -6 * k - st.lift - st.open * hw * 0.34);
  ctx.rotate(-0.34 * st.open);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -6 * k - hw * 0.3);
  ctx.arc(rs, -6 * k - hw * 0.3, rs, Math.PI, 0);
  ctx.lineTo(rs * 2, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ink(C.pink); ctx.lineWidth = lw; ctx.stroke();
  ctx.translate(-lw * 0.14, -lw * 0.14);
  ctx.strokeStyle = ink(C.petal); ctx.lineWidth = lw * 0.36; ctx.stroke();
  ctx.restore();

  // The body: a heart with a little thickness, a shine and a keyhole.
  heart(ctx, 0, hw * 0.1, k, ink(C.deep));
  const g = ctx.createLinearGradient(0, -12 * k, 0, 17 * k);
  g.addColorStop(0, ink(C.hot)); g.addColorStop(0.7, ink(C.red));
  heart(ctx, 0, 0, k, g);
  ctx.beginPath();
  ctx.ellipse(-8.6 * k, -6.2 * k, 3.4 * k, 1.9 * k, -0.6, 0, TAU);
  ctx.fillStyle = ink(C.petal, 0.85); ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -1.5 * k, 2.7 * k, 0, TAU);
  ctx.moveTo(-1.3 * k, -0.5 * k); ctx.lineTo(1.3 * k, -0.5 * k); ctx.lineTo(2.1 * k, 6.5 * k); ctx.lineTo(-2.1 * k, 6.5 * k);
  ctx.fillStyle = ink(mix(C.night, C.gold, st.glow)); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- the present, in three dimensions

// The camera looks a little down on the box. Units are box half-widths; y is up, z is towards the viewer.
const PITCH = 0.44, CP = Math.cos(PITCH), SP = Math.sin(PITCH), DIST = 7.5;
const LIGHT = [-0.47, 0.72, 0.51];

// Where a piece stands: turned by yaw, then tumbled (tilt, roll) about its own middle, moved to `at`,
// squashed (stretch) against the floor, and seen from the camera. (cx, cy) is the floor under the box.
function pose({ cx, cy, unit, yaw, tilt = 0, roll = 0, at = [0, 0, 0], stretch = 1 }) {
  const cw = Math.cos(yaw), sw = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll);
  const wide = 1 / Math.sqrt(stretch);
  const turn = ([x, y, z]) => {
    const x1 = x * cw + z * sw, z1 = z * cw - x * sw;
    const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
    return [x1 * cr - y2 * sr, x1 * sr + y2 * cr, z2];
  };
  const seen = ([x, y, z]) => [x, y * CP - z * SP, y * SP + z * CP];
  return {
    unit,
    // A point of the piece on the screen, with its depth (bigger is nearer).
    pt(p) {
      const q = turn(p);
      const [x, y, z] = seen([(q[0] + at[0]) * wide, (q[1] + at[1]) * stretch, (q[2] + at[2]) * wide]);
      const s = DIST / (DIST - z) * unit;
      return [cx + x * s, cy - y * s, z];
    },
    // How much light a face with this normal catches, 0 to 1.
    lit(n) {
      const [x, y, z] = seen(turn(n));
      return clamp(0.5 + 0.62 * (x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]));
    },
  };
}

// Twice the signed area of a polygon on the screen: negative when the face looks at the camera.
function facing(q) {
  let a = 0;
  for (let i = 0; i < q.length; i++) { const p = q[i], n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; }
  return a;
}

// The outline around a scatter of points on the screen.
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const bend = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const side = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && bend(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...side(p), ...side(p.reverse())];
}

// Each face of a box: the direction of its middle, and the two directions along its edges.
const FACES = [
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
];

// A wrapped box: half sizes `half`, its middle `mid` up the piece's axis. Faces turned away are
// skipped, which is all the sorting a box needs. A ribbon runs up the middle of every side and crosses
// on the top. With `open` the top is left off and its outline returned instead, with the same outline
// a little way down inside the box (null while the box has no size yet).
function box(ctx, P, half, mid, C, open) {
  let mouth = null;
  for (const [n, u, v] of FACES) {
    const quad = (fu, fv, drop = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => P.pt([0, 1, 2].map((a) =>
      (n[a] + u[a] * fu * i + v[a] * fv * j) * half[a] + (a === 1 ? mid - drop : 0))));
    const q = quad(1, 1);
    if (facing(q) >= 0) continue;
    if (open && n[1] > 0) { mouth = { rim: q, inside: quad(1, 1, 0.3) }; continue; }
    if (n[1] < 0) { fill(ctx, q, ink(C.wine)); continue; }
    const lit = P.lit(n), band = ramp([C.hot, C.pink, C.petal], lit);
    fill(ctx, q, ramp([mix(C.wine, C.deep, 0.55), C.deep, C.red, mix(C.red, C.hot, 0.6)], lit));
    // The ribbon is 0.4 wide whatever the size of the face.
    fill(ctx, quad(0.2 / Math.hypot(...u.map((x, a) => x * half[a])), 1), band);
    if (n[1] > 0) fill(ctx, quad(1, 0.2 / Math.hypot(...v.map((x, a) => x * half[a]))), band);
  }
  return mouth;
}

// The bow: two big loops and two small ones in a cross on the lid, and a knot. Each loop is a flat
// teardrop set four ways around its own axis with one outline drawn around them all, so it is plump
// from every side and never thins to a line as the box turns. The hole goes on whichever of the four
// faces the camera most. The bow sits askew so the big loops spread sideways once the box has settled.
// `y` is the top of the lid in the piece's frame.
function bow(ctx, P, y, C) {
  const loops = [0, 1, 2, 3].map((i) => {
    const b = i * Math.PI / 2 + YAW_END, len = i % 2 ? 0.66 : 1.02, e = i % 2 ? 0.5 : 0.36;
    const out = [Math.cos(e) * Math.cos(b), Math.sin(e), Math.cos(e) * Math.sin(b)];
    const up = [-Math.sin(e) * Math.cos(b), Math.cos(e), -Math.sin(e) * Math.sin(b)], side = [-Math.sin(b), 0, Math.cos(b)];
    const shape = (j, size) => {
      const wide = up.map((v, a) => v * Math.cos(j * Math.PI / 4) + side[a] * Math.sin(j * Math.PI / 4)), pts = [];
      for (let s = 0; s < TAU; s += 0.3) {
        const along = len * (0.62 + (Math.sin(s / 2) - 0.62) * size), across = len * 0.36 * Math.sin(s) * size;
        pts.push(P.pt([0, 1, 2].map((a) => out[a] * along + wide[a] * across + (a === 1 ? y : 0))));
      }
      return pts;
    };
    const ways = [0, 1, 2, 3].map((j) => shape(j, 1)), flat = ways.map((q) => Math.abs(facing(q)));
    return {
      outline: hull(ways.flat()), hole: shape(flat.indexOf(Math.max(...flat)), 0.42),
      lit: P.lit([Math.cos(b), 0.4, Math.sin(b)]), z: P.pt([out[0] * len, y, out[2] * len])[2],
    };
  }).sort((a, b) => a.z - b.z);
  for (const l of loops) {
    fill(ctx, l.outline, ramp([C.hot, C.pink, C.petal], 0.2 + l.lit * 0.6));
    fill(ctx, l.hole, ramp([C.deep, C.red, C.hot], l.lit));
  }
  const k = P.pt([0, y + 0.12, 0]);
  ctx.beginPath();
  ctx.arc(k[0], k[1], P.unit * 0.22, 0, TAU);
  ctx.fillStyle = ink(C.petal); ctx.fill();
}

// ---------------------------------------------------------------- the film

// A fan of light standing on the mouth of the box: white at the heart of it, then gold, then pink
// where it thins out. `spread` is half its angle; it always leaves through the whole mouth.
function rays(ctx, mouth, half, reach, spread, power, t, C) {
  const tip = [mouth[0], mouth[1] + half / Math.tan(spread)];
  const glow = [C.deep, C.hot, C.gold, mix(C.gold, WHITE, 0.6), WHITE];
  const far = (a) => [tip[0] + Math.sin(a) * reach * 3, tip[1] - Math.cos(a) * reach * 3];
  const N = 34;
  for (let i = 0; i < N; i++) {
    const a = spread * (2 * (i + 0.5) / N - 1), da = spread / N * 1.15;
    const streak = 0.66 + 0.34 * Math.sin(a / spread * 7 + t * 1.3) * Math.sin(a / spread * 3.1 - t * 0.8 + 1);
    const b = power * (1 - (a / spread) ** 2) ** 0.7 * streak;
    const g = ctx.createRadialGradient(mouth[0], mouth[1], 0, mouth[0], mouth[1], reach);
    for (const [at, dim] of [[0, 1], [0.4, 0.78], [1, 0.36]]) g.addColorStop(at, ramp(glow, b * dim, clamp(b * dim * 2.2)));
    fill(ctx, [tip, far(a - da), far(a + da)], g);
  }
}

// Everything the film shows at second t: the present spins in and settles, rattles, loses its lid,
// light pours up, the heart rises with the words on it, and the light takes the whole screen.
function film(ctx, w, h, t, words, C) {
  const size = Math.min(w * 0.9, h * 0.48), U = size * 0.25;
  const cx = w / 2, floor = h * 0.75;

  // How the box stands.
  const rattle = t < T_POP ? span(t, T_SETTLE + 0.15, T_POP) ** 2 : 0, hop = rattle * Math.abs(Math.sin(t * 23));
  const yaw = YAW_END - 2.25 * TAU * (1 - span(t, 0, T_SETTLE)) ** 3 + 0.07 * rattle * Math.sin(t * 46);
  const hover = 0.45 * (1 - easeIn(span(t, T_SETTLE - 0.5, T_SETTLE))) * (1 + 0.12 * Math.sin(t * 5));
  const stretch = 1 - 0.13 * ring(t, T_SETTLE, 21, 7) - 0.1 * ring(t, T_POP, 24, 8);
  const grow = back(span(t, 0.05, 0.85));
  const body = pose({ cx, cy: floor, unit: U * grow, yaw, at: [0, hover, 0], stretch });
  // The lid is thrown up and to the right, tumbling and shrinking away.
  const off = Math.max(0, t - T_POP);
  const lid = pose({
    cx, cy: floor, unit: U * grow * (1 - 0.3 * span(off, 0, 1.3)), yaw: yaw + off * 1.5, tilt: off * 2.4, roll: -off * 3.1, stretch,
    at: [off * 2.7, hover + 1.5 + 0.5 * hop + 9 * off - 7 * off * off, 0],
  });
  const mouthAt = body.pt([0, 1.5, 0]);

  // The light: it leaks while the box rattles, then pours out when the lid goes.
  const leak = span(t, T_SETTLE + 0.15, T_POP) * (0.35 + 0.5 * hop), beam = easeOut(span(t, T_POP, T_POP + 0.7));
  const light = Math.max(leak, beam);
  const halo = (x, y, r, stops) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, colour, alpha] of stops) g.addColorStop(at, ink(colour, alpha));
    ctx.fillStyle = g;
    const far = Math.max(r, w + h);   // past the glow's own edge and past every edge of the screen
    ctx.fillRect(x - far, y - far, far * 2, far * 2);
  };
  // The pool of light the box stands in, squashed flat on the floor.
  ctx.save();
  ctx.translate(0, floor); ctx.scale(1, 0.3); ctx.translate(0, -floor);
  halo(cx, floor, U * 3.2, [[0, mix(C.wine, C.deep, light), 0.9 * Math.min(1, grow)], [1, C.wine, 0]]);
  ctx.restore();
  if (light > 0) halo(mouthAt[0], mouthAt[1], h * 0.95, [[0, C.deep, 0.75 * light], [1, C.wine, 0.25 * light]]);
  if (beam > 0) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, mouthAt[1] + U * 0.3); ctx.clip();
    rays(ctx, mouthAt, U * 1.05, mouthAt[1] + U, 0.1 + 0.44 * easeOut(span(t, T_POP, T_POP + 2.2)), beam, t, C);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'lighter';
  if (light > 0) {
    halo(mouthAt[0], mouthAt[1], U * (2 + 1.5 * beam) * (1 + 0.05 * Math.sin(t * 9)),
      [[0, WHITE, 0.9 * light], [0.3, C.gold, 0.7 * light], [0.6, C.hot, 0.25 * light], [1, C.hot, 0]]);
  }
  if (t >= T_POP && t < T_POP + 0.5) {
    const flash = 1 - span(t, T_POP, T_POP + 0.5);
    halo(mouthAt[0], mouthAt[1], U * (1.5 + 6 * (1 - flash)), [[0, WHITE, flash], [0.5, C.gold, 0.7 * flash], [1, C.hot, 0]]);
  }
  ctx.globalCompositeOperation = 'source-over';

  // Twinkles around the present while it turns: each lives under a second, then turns up elsewhere.
  for (let i = 0; i < 7 && t < T_POP; i++) {
    const beat = t * 1.4 + rnd(i, 10), place = i + Math.floor(beat) * 7;
    const a = rnd(place, 11) * TAU, d = U * (1.8 + 0.7 * rnd(place, 12));
    spark(ctx, cx + Math.cos(a) * d, floor - U * 0.9 + Math.sin(a) * d * 0.8, U * 0.085 * Math.sin(Math.PI * (beat % 1)) * grow, ink(C.petal));
  }

  // The box, and what shows in its mouth: the far walls lit gold, and the light. The lid hides the
  // mouth until it starts to hop.
  const mouth = box(ctx, body, [1, 0.75, 1], 0.75, C, true);
  if (mouth) {
    fill(ctx, mouth.rim, ink(C.gold));
    ctx.save();
    ctx.clip();
    fill(ctx, mouth.inside, ink(WHITE));
    ctx.restore();
  }
  if (off < 1.4) {
    ctx.globalAlpha = 1 - span(off, 0.9, 1.4);
    const top = facing([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => lid.pt([i, 0.17, -j]))) < 0;
    if (!top) bow(ctx, lid, 0.17, C);
    box(ctx, lid, [1.09, 0.17, 1.09], 0, C, false);
    if (top) bow(ctx, lid, 0.17, C);
    ctx.globalAlpha = 1;
  }

  // The light taking the screen, behind the heart so the heart is the last thing left.
  const flood = span(t, T_FLOOD, T_FADE);
  const heartY = h * 0.31, hw = size * 0.43;
  if (flood > 0) {
    halo(cx, heartY, Math.hypot(w, h) * 1.15 * flood * flood + U,
      [[0, WHITE, 1], [0.5, C.blush, 1], [0.72, C.gold, 1], [0.86, C.hot, 0.55], [1, C.hot, 0]]);
  }

  // Sparks and tiny hearts: a burst thrown out as the lid goes, then a stream carried up on the light.
  if (t > T_POP) {
    const x = span(off, 0, 1.1);
    for (let i = 0; i < 18 && x < 1; i++) {
      const a = -Math.PI / 2 + (rnd(i, 6) - 0.5) * 2.6, far = U * (1.2 + 2.6 * rnd(i, 7)) * easeOut(x);
      const px = mouthAt[0] + Math.cos(a) * far, py = mouthAt[1] + Math.sin(a) * far + U * 1.6 * x * x;
      const r = U * (0.07 + 0.07 * rnd(i, 8)) * (1 - x), c = ink([C.gold, C.petal, WHITE, C.pink][i % 4]);
      if (i % 2) heart(ctx, px, py, r / 9, c); else spark(ctx, px, py, r, c);
    }
    const n = Math.round(30 + w / 30);
    for (let i = 0; i < n; i++) {
      const life = 1.5 + rnd(i, 1) * 1.6, born = t - T_POP - rnd(i, 2) * life;
      if (born < 0) continue;
      const a = (born % life) / life, lean = (rnd(i, 3) - 0.5) * 1.2;
      const px = mouthAt[0] + lean * (U * 0.9 + a * mouthAt[1]) + Math.sin(t * 2 + i) * 6;
      const py = mouthAt[1] - a * (mouthAt[1] + 20) * (0.55 + rnd(i, 4) * 0.5);
      const r = (4 + rnd(i, 5) * 5) * Math.sin(Math.PI * a) * (0.7 + 0.3 * Math.sin(t * 11 + i * 3));
      const c = ink([WHITE, C.gold, C.petal, C.pink][i % 4], 1 - flood);
      if (i % 4 > 1) heart(ctx, px, py, r / 9, c); else spark(ctx, px, py, r, c);
    }
  }

  // The heart: a little one pops up out of the mouth, behind the near rim, then floats up and swells.
  if (t > T_RISE) {
    const up = easeInOut(span(t, T_RISE, T_RISE + 1.65));
    const big = 0.3 * back(span(t, T_RISE, T_RISE + 0.5)) + 0.7 * easeInOut(span(t, T_RISE + 0.6, T_RISE + 1.7));
    const beat = 1 + 0.06 * ring(t, T_RISE + 1.7, 15, 6) + 0.03 * Math.max(0, Math.sin(t * 5.2)) ** 3 * span(t, T_RISE + 2, T_RISE + 2.4);
    const k = hw / 16 * big * beat, from = mouthAt[1] + U * 0.25;
    ctx.save();
    // Everything above the two rim edges nearest the camera: the heart is hidden below them.
    const rim = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => body.pt([i, 1.5, j]));
    const low = rim.reduce((a, b) => (b[1] > a[1] ? b : a));
    const left = rim.reduce((a, b) => (b[0] < a[0] ? b : a)), right = rim.reduce((a, b) => (b[0] > a[0] ? b : a));
    trace(ctx, [[-w, -h], [w * 2, -h], [w * 2, right[1]], right, low, left, [-w, left[1]]]);
    ctx.clip();
    ctx.globalAlpha = 1 - span(t, T_FADE - 0.24, T_FADE - 0.03);
    ctx.translate(cx + Math.sin(t * 1.7) * U * 0.06 * up, from + (heartY - from) * up + Math.sin(t * 2.3) * U * 0.05 * up);
    ctx.rotate(Math.sin(t * 1.9) * 0.05 * up);
    heart(ctx, 0, k * 1.6, k, ink(C.deep));
    const g = ctx.createLinearGradient(0, -12 * k, 0, 17 * k);
    g.addColorStop(0, ink(C.hot)); g.addColorStop(0.65, ink(C.red));
    heart(ctx, 0, 0, k, g);
    ctx.beginPath();
    ctx.ellipse(-9.2 * k, -7.4 * k, 3.2 * k, 1.5 * k, -0.6, 0, TAU);
    ctx.fillStyle = ink(C.petal, 0.8); ctx.fill();
    // The words come in once the heart is big enough to carry them.
    const said = span(big, 0.72, 0.96);
    if (said > 0) {
      ctx.font = `900 100px ${C.round}`;
      const fit = Math.min(26 * k / (ctx.measureText(words).width / 100), 9 * k);
      ctx.font = `900 ${fit}px ${C.round}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = ink(C.deep, said); ctx.fillText(words, 0, -0.4 * k + fit * 0.07);
      ctx.fillStyle = ink(C.paper, said); ctx.fillText(words, 0, -0.4 * k);
    }
    ctx.restore();
  }

  if (flood > 0) {
    ctx.fillStyle = ink(C.blush, span(t, T_FADE - 0.26, T_FADE - 0.02));
    ctx.fillRect(0, 0, w, h);
  }
}

// ---------------------------------------------------------------- the gate itself

export async function runGate(root, api) {
  const { Ascii, Vault, theme, el, dev } = api;

  // index.html tints the browser's own bars dark for the gate; they go pale with the page.
  const paleBars = () => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.blush);
  const through = (manifest) => { api.onUnlock(manifest); paleBars(); root.remove(); };

  const resumed = await Vault.resume().catch(() => null);
  if (resumed) return through(resumed);
  const known = dev.pw && !dev.has('lock') ? await Vault.unlock(dev.pw).catch(() => null) : null;
  if (known && dev.skip) return through(known);

  const C = { round: theme.round };
  for (const name of ['blush', 'paper', 'petal', 'pink', 'hot', 'red', 'deep', 'wine', 'night', 'gold']) {
    C[name] = [1, 3, 5].map((i) => parseInt(theme[name].slice(i, i + 2), 16));
  }

  // With less motion asked for nothing loops: each state is drawn once, already finished.
  const still = Ascii.reduced || Ascii.freeze.at != null;
  const hold = dev.get('t') == null ? null : Number(dev.get('t'));
  const now = () => performance.now() / 1000;
  // Times are seconds on the page's clock, null until the thing has happened.
  const s = { busy: null, wrong: null, bump: null, open: null, film: null, skipped: null, words: '' };

  const stage = el('div', { class: 'gate-stage' });
  const spot = el('span', { class: 'gate-spot' });
  const input = el('input', {
    id: 'gate-pw', class: 'gate-input', type: 'text', autocapitalize: 'off', autocomplete: 'off',
    autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': 'gate-hint',
  });
  const row = el('div', { class: 'gate-row' }, input, el('button', { class: 'gate-go', type: 'submit', text: 'open' }));
  const hint = el('p', { class: 'gate-hint', id: 'gate-hint' });
  const msg = el('p', { class: 'gate-msg', role: 'status' });
  // The lock is drawn in the label's empty spot, so pressing the lock puts the cursor in the input.
  const form = el('form', { class: 'gate-form', novalidate: true, hidden: !!known },
    el('p', { class: 'sr', text: 'A love lock. It opens with the password.' }),
    el('label', { class: 'gate-lock', for: 'gate-pw' }, spot, el('span', { class: 'gate-label', text: 'password, please' })),
    row, hint, msg);
  const skip = el('button', { class: 'gate-skip', type: 'button', text: 'skip' });
  const told = el('p', { class: 'sr', role: 'status' });
  root.append(stage, form, skip, told);

  // The film's own clock: null until it starts, then seconds (or the held or still moment).
  const filmTime = () => {
    const e = s.film == null ? -1 : now() - s.film;
    return e < 0 ? null : hold ?? (still ? T_STILL : e);
  };

  const view = Ascii.scene(stage, (ctx, w, h) => {
    const n = still ? 0 : now(), t = filmTime();
    backdrop(ctx, w, h, n, C);
    if (!known && (t == null || t < LOCK_OUT)) {
      const a = stage.getBoundingClientRect(), b = spot.getBoundingClientRect();
      lock(ctx, { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }, {
        tilt: Math.sin(n * 1.3) * 0.03 + 0.24 * ring(n, s.wrong, 30, 6),
        scale: 1 + 0.05 * (s.bump == null ? 0 : 1 - span(n, s.bump, s.bump + 0.25)) + 0.06 * ring(n, s.open, 16, 7),
        lift: s.busy == null ? 0 : 3 + 3 * Math.sin((n - s.busy) * 34),
        open: s.open == null ? 0 : still ? 1 : back(span(n, s.open, s.open + 0.4)),
        glow: s.open != null ? 1 : s.busy == null ? 0 : 0.6 + 0.4 * Math.sin((n - s.busy) * 12),
        burst: s.open == null || still ? null : n - s.open,
        away: t == null ? 0 : easeIn(span(t, 0, LOCK_OUT)),
      }, C);
    }
    if (t != null) film(ctx, w, h, t, s.words, C);
  }, { mode: 'photo', ink: INK });

  // ---- the lock: wait for the right password
  const manifest = known || await new Promise((unlocked) => {
    Vault.hint().then((text) => { if (text) hint.textContent = 'hint: ' + text; }, () => {});
    // Only where a real keyboard is waiting: on a phone the cursor alone would not bring one up.
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) input.focus();
    const bump = () => { if (!still) s.bump = now(); };
    input.addEventListener('focus', bump);
    input.addEventListener('input', () => { bump(); msg.textContent = ''; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (s.busy != null) return;
      if (!input.value.trim()) { input.focus(); return; }
      s.busy = now();
      form.classList.add('is-busy');
      view.repaint();
      // A null is a wrong password; a throw is the vault not answering (no signal, say).
      const m = await Vault.unlock(input.value).catch(() => false);
      s.busy = null;
      form.classList.remove('is-busy');
      if (m) return unlocked(m);
      s.wrong = now();
      msg.textContent = m === null ? 'not quite. try again?' : 'couldn\u2019t check that. try again?';
      row.classList.remove('is-wrong');
      void row.offsetWidth;   // lets the shake run again on a second wrong try
      row.classList.add('is-wrong');
      input.focus();
      input.setSelectionRange(0, input.value.length);
      view.repaint();
    });
  });

  // ---- right: build the page underneath, spring the lock, roll the film
  input.blur();
  if (dev.skip) { view.destroy(); return through(manifest); }
  api.onUnlock(manifest);
  if (!dev.at) scrollTo(0, 0);
  s.words = 'to ' + String(manifest.to).toLowerCase();
  msg.textContent = 'that\u2019s the one.';
  form.classList.add('is-open');
  form.inert = true;
  told.textContent = `A present opens and a heart rises out of it. It says: ${s.words}.`;
  s.open = now();
  s.film = s.open + (known ? 0 : LOCK_POP);
  view.update({ fps: 60 });   // the lock idles at the painter's usual pace; the spin wants every frame

  await new Promise((done) => {
    const end = () => {
      const e = now() - s.film;
      if (hold == null && s.skipped == null && e >= SKIP_AFTER) s.skipped = e;
    };
    const onKey = (e) => { if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !['Shift', 'Tab'].includes(e.key)) end(); };
    root.addEventListener('pointerdown', end);
    skip.addEventListener('click', end);
    addEventListener('keydown', onKey);
    let shown = false, pale = false, strength = INK;
    const step = () => {
      const e = now() - s.film, t = hold ?? e;
      if (still && e >= 0 && !shown) { shown = true; view.repaint(); }
      if (!still && hold == null && e >= SKIP_AFTER) skip.classList.add('is-on');
      // The characters melt into the light, so the flood ends on the page's own colour exactly.
      const melt = INK * (1 - easeInOut(span(still ? 0 : t, T_FLOOD + 0.1, T_FADE - 0.05)));
      if (melt !== strength) view.update({ ink: (strength = melt) });
      const fadeAt = Math.min(s.skipped ?? Infinity, still ? STILL_HOLD : T_FADE);
      const gone = span(t, fadeAt, fadeAt + FADE);
      if (gone > 0 && !pale) { pale = true; paleBars(); }
      root.style.opacity = 1 - easeInOut(gone);
      if (gone < 1 || hold != null) return requestAnimationFrame(step);
      removeEventListener('keydown', onKey);
      view.destroy();
      root.remove();
      if (!dev.at) scrollTo(0, 0);
      done();
    };
    step();
  });
}
