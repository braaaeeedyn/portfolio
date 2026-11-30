/*
 * Eye in the river: an ASCII loading screen for the stage (ascii-stage.js).
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="river-eye.js"></script>
 *   <script>RiverEye.play().then(showThePage);</script>
 *
 * Seen from straight above, a clear river runs on a slant between banks of
 * sand, pebbles and grass, under the leaves of two trees that lean over it
 * from the corners. The water is pale tan in the shallows and deepens to jade
 * in the channel; light nets the bed, glints ride the current, a few fallen
 * leaves drift down it with their shadows on the sand. A closed eye shows on
 * the water as a reflection and opens, short lashes on its upper lid, the
 * whole of it wavering with the surface. A fish darts up the channel through
 * the pupil, its shadow under it on the bed and a V of wake behind it; the
 * water it went through drags the reflection out of shape and breaks it up.
 * Rings spread from the spot. More fish follow, faster and more at a time:
 * one, then two or three, then a shoal from both ends that crosses where the
 * eye was and churns it. Then one broad ring rolls out across everything and
 * carries the picture away behind it, thinning it into the page. Five
 * seconds (LENGTH, below).
 *
 * Each half cell is worked out in full colour, in the order the light meets
 * things (the bed seen through the bent surface, shadows on it, the
 * reflection, the rings, the fish, the floating leaves, the leaves overhead)
 * and set in the nearest colour of the palette with an ordered dither.
 * Characters carry the fine and moving things: lashes, the rings' crests,
 * wakes, glints, the lapping edge, tufts and leaves. Ambient motion runs on
 * screen time; the story's beats run on the story's clock. It is a pure
 * function of time: createScene().render(t).
 */
const RiverEye = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in seconds at the pace it was written.
  const T = {
    appear: 0.8,  // a closed eye begins to show on the water
    part: 1.3,    // its lids start to part
    open: 3.3,    // it is fully open, and holds
    strike: 4.9,  // the first fish's nose reaches the pupil
    gone: 6.6,    // its wake has taken the last of the reflection
    single: 6.9,  // a second fish passes the middle,
    group: 7.9,   // then two or three together,
    shoal: 9.0,   // then a shoal, crossing where the eye was
    clear: 10.9,  // one broad ring sets out and carries the picture away
    end: 12.5,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;
  const DART = 1.8;  // story seconds the first fish takes to cross the screen
  const SHOAL = 12;  // how many fish come at the end, in pairs from both ends

  // Ambient motion, on screen time.
  const FLOW = 0.09;   // the current, in U (below) a second
  const SWAY = 3.6;    // seconds to one sway of the leaves overhead
  const TWINKLE = 1.7; // seconds a glint takes to come and go
  const LAP = 2.2;     // seconds to one lap of the water at the edge

  // Colours, as ramps from shadow to light, each shifting in hue as it
  // lightens. `ramp` adds a run to the palette and keeps its RGB to shade along.
  const PALETTE = ['#000000'];
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const ramp = (hexes) => { const at = PALETTE.length; PALETTE.push(...hexes); return { at, rgb: Float32Array.from(hexes.flatMap(rgbOf)) }; };
  const WATER = ramp(['#143433', '#193f3c', '#1f4a44', '#26564c', '#2f6253', '#396d59', '#45785f', '#538265', '#628b6b', '#739471', '#859d78', '#97a67f', '#aaaf88', '#bcb791', '#cdc29c']); // deep jade to the tan of the shallows
  const SAND = ramp(['#4a3c2c', '#5f4d37', '#776244', '#8f7852', '#a68d63', '#bba276', '#ccb58a', '#dbc79f', '#e8d8b6', '#f3e9d0']);
  const GREEN = ramp(['#0e1a15', '#14231b', '#1b2e21', '#233a28', '#2d4730', '#385538', '#466340', '#56724a', '#698254', '#7e925f', '#95a36b']); // deep shade under the leaves to sunlit grass
  const SLATE = ramp(['#353d3e', '#4a5354', '#616b6a', '#7a8481', '#959d98', '#b3b8b0']);
  const RUST = ramp(['#4a3024', '#64412f', '#80553c', '#9b6d4d', '#b58a64']);
  const BONE = ramp(['#8f8d84', '#a9a69b', '#c2beb1', '#d8d4c7', '#ebe8de']);
  const IRIS = ramp(['#0b252b', '#10363d', '#164a50', '#1e5f62', '#287574', '#378b84', '#4fa294', '#71b8a6', '#9dcfbe']);
  const BALL = ramp(['#9fb0ab', '#bcc8c2', '#d4ddd6', '#e6ebe4', '#f4f6f0']); // the white of the eye, as the water mirrors it
  const SKIN = ramp(['#a88e80', '#c4a898', '#dbc3b4', '#ecdbcf']);
  const LASH = ramp(['#090c0e', '#15191a', '#252826']);
  const FISH = ramp(['#121612', '#1b211c', '#262d26', '#333b31', '#43493c', '#575a47', '#706d53', '#8c835f', '#a99b6e']); // dark olive back to bronze flank
  const LEAF = ramp(['#4f3a22', '#6b4e2c', '#876537', '#a07d47', '#b8965c']); // dry leaves, dull ochre
  const WHITE = ramp(['#eef1e6', '#ffffff']);
  const OPAQUE = PALETTE.length; // after these come see-through steps of the shallows' colour, for the handover
  const VEIL = PALETTE.length - 1, STEPS = 6; // VEIL + 1, the faintest, to VEIL + STEPS
  for (let k = 1; k <= STEPS; k++) PALETTE.push(`rgba(163,174,135,${(k / (STEPS + 1)).toFixed(3)})`); // the shallows' pale olive-tan
  const RGB = PALETTE.map((h) => (h[0] === '#' ? rgbOf(h) : [0, 0, 0]));

  // The colour a distance k along a ramp, between its steps.
  const tone = (r, k, out) => {
    const n = r.rgb.length / 3 - 1, x = k < 0 ? 0 : k > n ? n : k, i = Math.min(n - 1, x | 0), f = x - i, q = r.rgb;
    out[0] = q[i * 3] + (q[i * 3 + 3] - q[i * 3]) * f; out[1] = q[i * 3 + 1] + (q[i * 3 + 4] - q[i * 3 + 1]) * f; out[2] = q[i * 3 + 2] + (q[i * 3 + 5] - q[i * 3 + 2]) * f;
    return out;
  };
  const ink = (r, k) => r.at + Math.max(0, Math.min(r.rgb.length / 3 - 1, Math.round(k))); // a palette index along a ramp

  // The opaque palette colour nearest to each 15-bit colour, worked out once:
  // one table for the reflection of the eye, which may take any colour, and one for the rest,
  // which leaves out the eye's own colours so that no shaded sand turns to skin.
  const EYE_ONLY = new Set([...[IRIS, BALL, SKIN].flatMap((r) => Array.from({ length: r.rgb.length / 3 }, (_, k) => r.at + k))]);
  const NEAR_ALL = new Uint8Array(32768), NEAR_SCENE = new Uint8Array(32768);
  for (let key = 0; key < 32768; key++) {
    const r = ((key >> 10) << 3) + 4, g = (((key >> 5) & 31) << 3) + 4, b = ((key & 31) << 3) + 4;
    let all = 1, scene = 1, farAll = Infinity, farScene = Infinity;
    for (let k = 1; k < OPAQUE; k++) {
      const dr = r - RGB[k][0], dg = g - RGB[k][1], db = b - RGB[k][2], d = 3 * dr * dr + 4 * dg * dg + 2 * db * db;
      if (d < farAll) { farAll = d; all = k; }
      if (d < farScene && !EYE_ONLY.has(k)) { farScene = d; scene = k; }
    }
    NEAR_ALL[key] = all; NEAR_SCENE[key] = scene;
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const GRAIN = 12; // how far (of 255) the dither shifts a colour, so that two neighbouring colours mix in a checker

  const [WAVE, DASH, LOW, HIGH, COMMA, DOT, BAR, SLASH, BACK, OPEN, CLOSE, BEAD, LT, GT, VEE, HAT] = code("~-_',.|/\\()o<>v^");
  const TUFTS = code("\",;'v"), LEAVES = code("v^',;");

  // The eye, in its own units: half its width is 1, u runs from the inner corner (-1) to the
  // outer (1) and v downward. An arch is 0 at both corners and 1 at `peak` between them.
  const arch = (u, peak, power) => {
    if (u <= -1 || u >= 1) return 0;
    const k = ((u + 1) / 2) ** (Math.log(0.5) / Math.log((peak + 1) / 2));
    return (4 * k * (1 - k)) ** power;
  };
  const corners = (u) => lerp(0.05, -0.04, (u + 1) / 2);               // the line from one corner to the other
  const upperOpen = (u) => corners(u) - 0.43 * arch(u, -0.12, 0.72);   // the edge of the upper lid when the eye is open,
  const lowerOpen = (u) => corners(u) + 0.27 * arch(u, 0.14, 0.85);    // of the lower lid,
  const shut = (u) => corners(u) + 0.2 * arch(u, 0.05, 0.85);          // and where the two meet when it is shut
  const EYE = { u: 0.02, v: -0.075, r: 0.385, pupil: 0.39 };           // the iris: its middle, its radius, and the pupil's as a share of that

  function createScene({ cols, rows, aspect = 2, seed = 7 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand(), salt = (seed * 1009) | 0;
    const lines = rows * 2, cells = cols * rows, dots = cols * lines; // a dot is half a cell: one pixel of the paint
    const glyph = new Uint8Array(cells), inkOf = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(dots);
    const rgb = [0, 0, 0];

    // The world is measured in dots: a dot is `ax` wide and 1 tall. S is half the width of the
    // eye and sizes the fish; U sizes the river's own things. Both follow the screen.
    const ax = 2 / aspect, W = cols * ax, H = lines;
    const S = Math.min(W * 0.33, H * 0.3), U = 1.35 * S;
    const cx = W / 2, cy = H / 2 + S * 0.06;
    const px = cx + EYE.u * S, py = cy + EYE.v * S; // the middle of the pupil
    const X = (c) => (c + 0.5) * ax, idx = (X0, Y0) => Math.floor(Y0) * cols + Math.floor(X0 / ax);
    const inside = (X0, Y0) => X0 >= 0 && X0 < W && Y0 >= 0 && Y0 < H;
    const over = (x0, y0, x1, y1, each) => { // every dot whose middle lies in a box of the world
      const c0 = Math.max(0, Math.floor(x0 / ax)), c1 = Math.min(cols - 1, Math.ceil(x1 / ax));
      for (let l = Math.max(0, Math.floor(y0)); l <= Math.min(lines - 1, Math.ceil(y1)); l++) for (let c = c0; c <= c1; c++) each(l * cols + c, X(c), l + 0.5);
    };

    // The river crosses the screen on a slant, from the upper left to the lower right; each
    // shore leaves its edge of the screen near a corner, so the banks take the same share of any
    // screen, wide or tall.
    const slant = Math.atan2(0.3 * H, 0.88 * W), fx = Math.cos(slant), fy = Math.sin(slant); // downstream
    const wide = H * fx * (0.5 - (0.3 * 0.38) / 0.88); // from the middle of the channel to either shore
    const downstream = (x, y) => ((x - W / 2) * fx + (y - H / 2) * fy) / U; // how far along the channel, in U
    const offMiddle = (x, y) => (y - H / 2) * fx - (x - W / 2) * fy;        // how far across it, in dots: above 0 toward the lower bank
    const ashore = (x, y) => { // how far up the bank, in dots; below 0, how far out in the water. The shores wander.
      const a = downstream(x, y), b = offMiddle(x, y), bank = b < 0 ? 0 : 1;
      return Math.abs(b) - wide - U * (0.22 * (noise(a / 1.3, salt + bank) - 0.5) + 0.07 * (noise(a / 0.33, salt + 2 + bank) - 0.5));
    };
    const grassLine = (x, y) => ashore(x, y) - U * (0.12 + 0.3 * noise(downstream(x, y) / 0.8, salt + 4 + (offMiddle(x, y) < 0 ? 0 : 1)));

    // Smooth noise that repeats every P knots each way, knots gc columns and gl lines apart, so a
    // sheet of it can slide for ever. Sampled at (c, l) by sheet[(l % TL) * TC + c % TC].
    function tile(gl, P, salted) {
      const gc = Math.max(1, Math.round(gl / ax)), TC = gc * P, TL = gl * P, out = new Float32Array(TC * TL);
      for (let l = 0; l < TL; l++) for (let c = 0; c < TC; c++) {
        let v = 0;
        for (let o = 0, w = 0.65; o < 2; o++, w = 0.35) {
          const n = P << o, x = (c / gc) * (1 << o), y = (l / gl) * (1 << o), xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), k = smooth(0, 1, y - yi);
          const h = (a, b) => hash(((a % n) + n) % n, (((b % n) + n) % n) + salt + salted * 131 + o * 17);
          v += w * lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), k);
        }
        out[l * TC + c] = v;
      }
      return { out, TC, TL };
    }
    const slopes = (sheet) => { // the slope of a sheet, scaled to 1 on average, as two sheets
      const { out, TC, TL } = sheet, gx = new Float32Array(out.length), gy = new Float32Array(out.length);
      let sum = 0;
      for (let l = 0; l < TL; l++) for (let c = 0; c < TC; c++) {
        const i = l * TC + c;
        gx[i] = out[l * TC + (c + 1) % TC] - out[l * TC + (c + TC - 1) % TC]; gy[i] = out[((l + 1) % TL) * TC + c] - out[((l + TL - 1) % TL) * TC + c];
        sum += gx[i] * gx[i] + gy[i] * gy[i];
      }
      const k = 1 / Math.sqrt(sum / out.length);
      for (let i = 0; i < out.length; i++) { gx[i] *= k; gy[i] *= k; }
      return { gx, gy, TC, TL };
    };
    const cell = Math.max(3, Math.round(0.13 * U));
    const netA = tile(cell, 12, 1), netB = tile(Math.round(cell * 1.3), 10, 2); // two sheets whose crossings net the bed with light
    const surf = slopes(tile(Math.max(3, Math.round(0.3 * U)), 8, 3)); // the gentle swell of the surface
    const churn = slopes(tile(Math.max(3, Math.round(0.16 * U)), 10, 4)); // the water a fish has torn through
    // Where a sliding sheet is read for each column and line this frame.
    const slider = (sh) => ({ sh, col: new Int32Array(cols), row: new Int32Array(lines) });
    const slide = (at, dx, dy) => {
      const { TC, TL } = at.sh, ox = Math.round(dx / ax), oy = Math.round(dy);
      for (let c = 0; c < cols; c++) at.col[c] = (((c - ox) % TC) + TC) % TC;
      for (let l = 0; l < lines; l++) at.row[l] = ((((l - oy) % TL) + TL) % TL) * TC;
    };
    const atA = slider(netA), atB = slider(netB), atS = slider(surf), atC = slider(churn);

    // ---- The ground: the bed seen through the water, and the banks, lit from the upper left.
    // Worked out once; each frame only looks it up, bent by the surface.
    const baseR = new Float32Array(dots), baseG = new Float32Array(dots), baseB = new Float32Array(dots);
    const wet = new Float32Array(dots);   // 0 on the banks, up to 1 where the water is deep enough to ripple
    const net = new Float32Array(dots);   // how strongly the light nets the bed: most in the shallows
    const land = new Float32Array(dots);
    const markG = new Uint8Array(cells), markI = new Uint8Array(cells); // tufts and grains
    const brink = [];
    {
      const big = tile(Math.max(3, Math.round(0.5 * U)), 6, 5), fine = tile(Math.max(2, Math.round(0.12 * U)), 10, 6);
      const at = (sh, c, l) => sh.out[(l % sh.TL) * sh.TC + (c % sh.TC)];
      const grass = new Uint8Array(dots), cast = 0.06 * U;
      for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) {
        const x = X(c), y = l + 0.5, up = (land[i] = ashore(x, y)), patch = at(big, c, l), grain = at(fine, c, l);
        wet[i] = smooth(0, 0.25 * U, -up);
        if (up < 0) { // under water: sand in soft ridges across the current, paler in the shallows, seen through water that deepens to jade
          const deep = smooth(0, 0.95 * wide, -up), ridge = Math.sin(downstream(x, y) * 26 + patch * 8);
          const sand = 1.4 * (patch - 0.5) + 0.4 * ridge + 0.5 * (grain - 0.5); // the bed's own light and dark, seen through the water
          tone(WATER, lerp(13.6, 4.2, deep ** 0.8) + sand * lerp(1.6, 0.6, deep), rgb);
          net[i] = wet[i] * (1 - 0.6 * deep);
          if (up > -1.3) for (let j = 0; j < 3; j++) rgb[j] = lerp(rgb[j], 245, 0.35); // the bright line where the water meets the sand
        } else if (grassLine(x, y) > 0) { // grass in clumps, lighter where it faces the light
          grass[i] = 1;
          tone(GREEN, 5.2 + 3 * (patch - 0.5) + 2.2 * (grain - 0.5) + (grassLine(x - cast, y - cast) > 0 ? 0 : 1.4), rgb);
        } else { // the strand: dark where it is wet, pale where it has dried, shaded under the grass
          tone(SAND, lerp(2.6, 7.6, smooth(0.02 * U, 0.14 * U, up)) + 1.4 * (patch - 0.5) + 0.8 * (grain - 0.5), rgb);
          if (grassLine(x - cast, y - cast) > 0) { rgb[0] *= 0.72; rgb[1] *= 0.72; rgb[2] *= 0.76; }
        }
        baseR[i] = rgb[0]; baseG[i] = rgb[1]; baseB[i] = rgb[2];
      }
      // Pebbles, gathered along the water's edge, a few out in the shallows and fewer in the
      // channel; none under the eye, so that it reads.
      const stones = [], want = Math.round(((W * H) / (U * U)) * 7);
      for (let tries = 0; tries < want * 12 && stones.length < want; tries++) {
        const x = R(0, W), y = R(0, H), up = ashore(x, y), r = U * (0.03 + 0.1 * rand() ** 2.4), kind = rand(), base = rand(), turn = R(0, Math.PI), flat = R(0.6, 0.92);
        const likely = up > -0.08 * U && up < 0.22 * U ? 0.9 : up < 0 ? 0.45 * (1 - smooth(0.1 * U, 0.6 * wide, -up)) + 0.05 : grassLine(x, y) > 0 ? (r > 0.08 * U ? 0.3 : 0) : 0.35;
        if (rand() > likely || Math.hypot((x - cx) / (1.45 * S), (y - cy) / (0.85 * S)) < 1) continue;
        if (stones.some((q) => Math.hypot(q.x - x, q.y - y) < (q.r + r) * 0.95)) continue;
        const name = kind < 0.45 ? SLATE : kind < 0.7 ? RUST : BONE;
        stones.push({ x, y, r, flat, cos: Math.cos(turn), sin: Math.sin(turn), name, base: name === BONE ? 0.8 + base * 1.6 : 1.4 + base * 1.4, sunk: up < 0 ? smooth(0, 0.9 * wide, -up) : 0 });
      }
      const within = (q, x, y) => { const dx = x - q.x, dy = y - q.y, ex = (dx * q.cos + dy * q.sin) / q.r, ey = (dy * q.cos - dx * q.sin) / (q.r * q.flat); return ex * ex + ey * ey; };
      const owner = new Int16Array(dots).fill(-1);
      stones.forEach((q, id) => over(q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r, (i, x, y) => { if (within(q, x, y) < 1) owner[i] = id; }));
      for (const q of stones) { // each throws a soft shadow down and to the right
        const d = 0.02 * U + 0.35 * q.r;
        over(q.x - q.r, q.y - q.r, q.x + q.r + d, q.y + q.r + d, (i, x, y) => {
          if (owner[i] !== -1 || within(q, x - d, y - d) >= 1) return;
          owner[i] = -2; baseR[i] *= 0.68; baseG[i] *= 0.7; baseB[i] *= 0.74;
        });
      }
      stones.forEach((q, id) => over(q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r, (i, x, y) => {
        if (owner[i] !== id) return;
        const e = within(q, x, y), lit = -(x - q.x + (y - q.y)) / (q.r * 1.4);
        tone(q.name, Math.round(q.base + lit * 1.6 - (e > 0.6 && lit < 0.1 ? 0.9 : 0)) + (e < 0.25 && lit > 0.35 ? 1 : 0), rgb); // flat steps, a dark rim on the far side, a light on the near
        const k = 0.25 + 0.55 * q.sunk; // sunk ones take the water's colour
        baseR[i] = lerp(rgb[0], baseR[i], k); baseG[i] = lerp(rgb[1], baseG[i], k); baseB[i] = lerp(rgb[2], baseB[i], k);
      }));
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) { // tufts, grains, and where the water meets the strand
        const top = r * 2 * cols + c, low = top + cols, h = hash(c + salt, r), pick = (h * 1e4) | 0;
        const sunk = land[top] < 0 || land[low] < 0;
        if (sunk && Math.min(Math.abs(land[top]), Math.abs(land[low])) < 0.8) brink.push({ i, phase: h, g: pick & 1 ? WAVE : DASH });
        else if (owner[top] === -1 && owner[low] === -1) {
          if (grass[top] && grass[low]) { if (h < 0.11) { markG[i] = TUFTS[pick % TUFTS.length]; markI[i] = ink(GREEN, pick % 3 ? 9 : 2); } }
          else if (!sunk && h < 0.05) { markG[i] = pick & 1 ? DOT : COMMA; markI[i] = ink(SAND, 3); }
        }
      }
    }

    // ---- The leaves overhead: two trees lean in from the corners, the upper left and, smaller,
    // the lower right. Each is a heap of round clumps, darker the deeper in, lit from the upper
    // left, swaying a little; and its shadow lies on the bank and the water below.
    const clumps = [];
    for (const [ox, oy, size, dir] of [[0, 0, 1, 1], [W, H, 0.72, -1]]) {
      const Rc = size * 0.44 * Math.min(W, H) + 2;
      for (let k = 0, n = Math.round(48 * size); k < n; k++) {
        const a = R(0, Math.PI / 2), far = Rc * Math.sqrt(R(0.02, 1)) * (0.75 + 0.25 * Math.sin(a * 5 + seed)), r = Rc * R(0.1, 0.19) + 1.2;
        const out = far / Rc;
        clumps.push({ x: ox + dir * Math.cos(a) * far * 1.1, y: oy + dir * Math.sin(a) * far, r, level: 2.2 + 4.4 * out ** 1.4 + R(-0.6, 0.6), phase: R(0, 1), amp: (0.025 * Rc + 0.4) * (0.4 + out), id: k + (dir > 0 ? 0 : 500) });
      }
    }
    clumps.sort((a, b) => a.level - b.level); // the deep ones first, the sunlit ones over them
    const SHADE = { dx: 0.09 * Math.min(W, H) + 2, dy: 0.12 * Math.min(W, H) + 2 }; // how far down and right the leaves throw their shadow
    // Each clump is painted once, at rest, into a little sprite of its own: its colours, and how
    // much light it keeps off what lies under its shadow. Each frame only copies it to where it
    // has swayed.
    for (const q of clumps) {
      const r = q.r * 1.05, w = Math.ceil((2 * r) / ax) + 2, h = Math.ceil(2 * r) + 2, n = w * h;
      Object.assign(q, { w, h, R: new Float32Array(n), G: new Float32Array(n), B: new Float32Array(n), on: new Uint8Array(n), dark: new Float32Array(n) });
      for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j++) {
        const lx = ((x + 0.5) * ax - r) / q.r, ly = (y + 0.5 - r) / q.r, d = lx * lx + ly * ly, d2 = d * q.r * q.r, r2 = r * r;
        if (d2 < r2) q.dark[j] = 0.24 * smooth(r2, r2 * 0.5, d2) + 0.06;
        if (d >= 1) continue;
        tone(GREEN, q.level + 1.6 * (-(lx + ly) * 0.7) + 0.8 * (1 - d) - (d > 0.75 ? 0.8 : 0), rgb);
        q.R[j] = rgb[0]; q.G[j] = rgb[1]; q.B[j] = rgb[2]; q.on[j] = 1;
      }
    }
    // Copy clump q's sprite with its top left corner at (x, y) in the world: each(i, j) for every
    // dot i on screen and its place j in the sprite.
    const blit = (q, x, y, each) => {
      const c0 = Math.round(x / ax), l0 = Math.round(y);
      for (let yy = Math.max(0, -l0); yy < q.h && l0 + yy < lines; yy++) {
        const row = (l0 + yy) * cols + c0, from = yy * q.w;
        for (let xx = Math.max(0, -c0); xx < q.w && c0 + xx < cols; xx++) each(row + xx, from + xx);
      }
    };
    const shadow = new Float32Array(dots); // this frame: how much of the light the leaves, the fish and the drifting leaves keep off each dot
    const swayOf = (q, t) => [q.amp * Math.sin(2 * Math.PI * (t / SWAY + q.phase * 0.35)), 0.6 * q.amp * Math.sin(2 * Math.PI * (t / (SWAY * 1.3) + q.phase * 0.35) + 1)];

    // Leaves that have fallen, drifting with the current in lanes off the middle, turning slowly.
    const course = W * fx + H * fy + 0.4 * U; // as far as the screen reaches along the channel, and a little more
    const drifters = Array.from({ length: Math.max(2, Math.round((course / U) * 0.6)) }, () => ({
      a: rand() * course, b: (rand() < 0.5 ? -1 : 1) * R(0.35, 0.8) * wide, pace: R(0.8, 1.2), turn: R(0, 6.28), spin: R(-0.5, 0.5), long: 0.06 * U + 0.8, kind: rand(),
    }));
    const driftAt = (q, t) => { const a = ((q.a + FLOW * U * q.pace * t) % course) - course / 2; return [W / 2 + a * fx - q.b * fy, H / 2 + a * fy + q.b * fx]; };

    // Glints: points on the water that catch the sun now and then, riding the current.
    const glints = [];
    for (let k = 0, n = Math.round((course * 2 * wide) / (U * U) * 14); k < n; k++) glints.push({ a: rand() * course, b: R(-0.95, 0.95) * wide, pace: R(0.9, 1.15), phase: rand(), beat: TWINKLE * R(0.7, 1.4), long: 1 + ((rand() * 3) | 0) });

    // ---- The eye. Its picture is drawn afresh each frame, lids where they are at that moment,
    // into a patch of dots of its own; the water then shows it bent.
    const ex0 = Math.floor((cx - 1.36 * S) / ax), ey0 = Math.floor(cy - 0.9 * S);
    const EW = Math.ceil((cx + 1.36 * S) / ax) - ex0, EH = Math.ceil(cy + 0.68 * S) - ey0 + 1;
    const eR = new Float32Array(EW * EH), eG = new Float32Array(EW * EH), eB = new Float32Array(EW * EH), eA = new Float32Array(EW * EH);
    const ballR = new Float32Array(EW * EH), ballG = new Float32Array(EW * EH), ballB = new Float32Array(EW * EH), fade = new Float32Array(EW * EH);
    const openU = new Float32Array(EW), openL = new Float32Array(EW), shutV = new Float32Array(EW), crease = new Float32Array(EW), thick = new Float32Array(EW), lidU = new Float32Array(EW), lidL = new Float32Array(EW);
    const uOf = (x) => ((x + ex0 + 0.5) * ax - cx) / S, vOf = (y) => (y + ey0 + 0.5 - cy) / S;
    const HAIR = Math.max(0.06, 1.6 / S), RIM = Math.max(HAIR * 0.5, 0.9 / S); // the upper lid's dark edge at its thickest, and the lower lid's
    for (let x = 0; x < EW; x++) {
      const u = uOf(x);
      openU[x] = upperOpen(u); openL[x] = lowerOpen(u); shutV[x] = shut(u);
      crease[x] = openU[x] - 0.05 - 0.11 * arch(u, 0, 0.5);
      thick[x] = HAIR * (0.35 + 0.65 * arch(u, 0.25, 0.4)) * (u > -1 && u < 1.08 ? 1 : 0);
      if (u >= 1) { openU[x] = shutV[x] = openL[x] = corners(1) - 0.3 * (u - 1); thick[x] = HAIR * 0.55 * clamp01((1.08 - u) / 0.08); } // the line runs on a little past the outer corner
    }
    for (let y = 0, j = 0; y < EH; y++) for (let x = 0; x < EW; x++, j++) {
      const u = uOf(x), v = vOf(y);
      fade[j] = 1 - smooth(0.6, 1, Math.hypot(u / 1.34, (v + 0.11) / 0.78));
      const du = (u - EYE.u) / EYE.r, dv = (v - EYE.v) / EYE.r, r = Math.hypot(du, dv);
      if (Math.hypot(du + 0.22, dv + 0.24) < 0.19) tone(WHITE, 1, rgb);                 // the light in the pupil,
      else if (Math.hypot(du - 0.36, dv - 0.32) < 0.09) tone(IRIS, 8, rgb);             // and a smaller one opposite it
      else if (r < EYE.pupil) tone(LASH, 0, rgb);
      else if (r < 1) { // the iris: a dark rim, a pale ring round the pupil, fibres between, a glow at the lower right
        const k = (r - EYE.pupil) / (1 - EYE.pupil), fibre = hash(Math.floor((Math.atan2(dv, du) + 4) * 10), salt + 31) - 0.5;
        const ring = k < 0.12 ? 2 : k < 0.5 ? lerp(5.6, 4.6, (k - 0.12) / 0.38) : k < 0.84 ? lerp(4.2, 3, (k - 0.5) / 0.34) : 0.8;
        tone(IRIS, ring + fibre * (k < 0.12 || k > 0.84 ? 0 : 1.8) + 1.1 * k * (du + dv) / (r + 0.01), rgb);
      } else if (u < -0.83) tone(SKIN, 1.2, rgb);                                           // the pink in the inner corner
      else tone(BALL, 4 - 2.2 * smooth(0.35, 1, Math.abs(u)) - 0.8 * smooth(0, 0.25, v - EYE.v), rgb); // greyer toward the corners
      ballR[j] = rgb[0]; ballG[j] = rgb[1]; ballB[j] = rgb[2];
    }
    // Lashes, on the upper lid only: one short stroke each, leaning outward toward the outer corner.
    const lashes = [], many = Math.max(6, Math.min(20, Math.round((1.8 * S) / ax / 2.2)));
    for (let k = 0; k < many; k++) {
      const u = lerp(-0.78, 1.02, k / (many - 1)), x = Math.max(0, Math.min(EW - 1, Math.floor((cx + u * S) / ax) - ex0));
      lashes.push({ u, x, lean: lerp(-0.5, 1.1, ((u + 1) / 2) ** 1.2) });
    }
    function drawEye(o) { // as open as o: 0 shut, 1 open
      const up = smooth(0, 1, o), down = o * o;
      for (let x = 0; x < EW; x++) { lidU[x] = lerp(shutV[x], openU[x], up); lidL[x] = lerp(shutV[x], openL[x], down); }
      for (let y = 0, j = 0; y < EH; y++) {
        const v = vOf(y);
        for (let x = 0; x < EW; x++, j++) {
          const f = fade[j], above = lidU[x] - v, below = v - lidL[x];
          if (f <= 0) { eA[j] = 0; continue; }
          const near = Math.min(1, f * 3);
          if (above < 0 && below < 0) { // between the lids: the eyeball, in the shadow of the upper one
            const sh = 0.6 + 0.4 * smooth(0, 0.14, -above);
            eR[j] = ballR[j] * sh; eG[j] = ballG[j] * sh; eB[j] = ballB[j] * (sh * 0.9 + 0.1); eA[j] = 0.88 * near;
          } else if (above >= 0 && above < thick[x]) { // the dark edge the lashes grow from
            tone(LASH, 1, rgb); eR[j] = rgb[0]; eG[j] = rgb[1]; eB[j] = rgb[2]; eA[j] = 0.92 * near;
          } else if (below >= 0 && below < RIM && thick[x] > 0) { // the lower lid's edge, fainter
            tone(SKIN, 0, rgb); eR[j] = rgb[0]; eG[j] = rgb[1]; eB[j] = rgb[2]; eA[j] = 0.7 * near * clamp01(1.5 - Math.abs(uOf(x) - 0.25));
          } else { // skin: only a pale haze of it, with the fold of the upper lid
            const fold = v - crease[x], line = above >= 0 && Math.abs(fold) < HAIR * 0.4 && thick[x] > 0;
            tone(SKIN, line ? 0.2 : above >= 0 ? (fold > 0 ? 3 : 2.4) : 2.8, rgb);
            eR[j] = rgb[0]; eG[j] = rgb[1]; eB[j] = rgb[2];
            eA[j] = (line ? 0.55 * up : above >= 0 && fold > 0 ? 0.2 : 0.1) * f;
          }
        }
      }
    }

    // ---- The fish. All are one shape at different sizes, each swimming a straight line at its
    // own speed. The first swims up the middle of the channel, against the current, through the
    // pupil; the rest come after it, faster and more at a time.
    const FL = 1.1 * S, FB = 0.72 * FL, FW = 0.12 * S, FIN = 0.16 * S, BEND = 0.09 * S, BEAT = 11; // length, body, half girth, fins, how far and fast the body waves
    const len = Math.ceil(FL) + 2, girth = new Float32Array(len), fork = new Float32Array(len), finTip = new Float32Array(len), finRoot = new Float32Array(len);
    for (let a = 0; a < len; a++) {
      const q = a / FB, p = (q - 0.22) / 0.34, v = (q - 0.66) / 0.18;
      if (q < 1) {
        girth[a] = FW * (q < 0.3 ? Math.sqrt(1 - ((0.3 - q) / 0.3) ** 3) : 1 - 0.86 * ((q - 0.3) / 0.7) ** 0.9); // a blunt head, tapering to the tail
        if (p > 0 && p < 1) { finTip[a] = girth[a] + p * FIN; finRoot[a] = girth[a] + (Math.max(0, p - 0.45) / 0.55) * FIN; } // swept back
        if (v > 0 && v < 1) { finTip[a] = girth[a] + v * 0.4 * FIN; finRoot[a] = girth[a] + (Math.max(0, v - 0.45) / 0.55) * 0.4 * FIN; }
      } else { const k = (a - FB) / (FL - FB); girth[a] = FW * (0.14 + 1.25 * k ** 0.8); fork[a] = Math.max(0, (k - 0.5) / 0.5) * FW * 1.4; } // the forked tail
    }
    // The fish at a back from its nose and b across, measured on the first: into `part`, 0 none,
    // 1 body, 2 fin, 3 tail, 4 its eye; and `across`, -1 to 1 over the body.
    let across = 0;
    const fishAt = (a, b, phase) => {
      if (a < 0 || a >= FL) return 0;
      const k = a / FL, off = b - BEND * k * k * Math.sin(k * 5.2 - phase), out = off < 0 ? -off : off, i = a | 0;
      if (out >= girth[i]) return out < finTip[i] && out >= finRoot[i] ? 2 : 0;
      if (a >= FB) return out >= fork[i] ? 3 : 0;
      across = off / girth[i];
      return k > 0.07 && k < 0.11 && out > girth[i] * 0.5 && out < girth[i] * 0.9 ? 4 : 1;
    };
    const toEdge = (x, y, dx, dy) => Math.min(dx > 0 ? (W - x) / dx : dx < 0 ? -x / dx : Infinity, dy > 0 ? (H - y) / dy : dy < 0 ? -y / dy : Infinity);
    // A fish whose nose passes (x, y) at t0 of the story, heading (hx, hy), z times the size of
    // the first, swimming `swim` dots a story second.
    const fishes = [];
    const fish = (x, y, hx, hy, z, swim, t0) => fishes.push({ x, y, hx, hy, nx: -hy, ny: hx, z, swim, t0, long: FL * z, behind: toEdge(x, y, -hx, -hy), ahead: toEdge(x, y, hx, hy) });
    const hx = -fx, hy = -fy, nx = -hy, ny = hx; // the first fish's way, and across it
    const swim = (toEdge(px, py, -hx, -hy) + toEdge(px, py, hx, hy) + FL) / DART;
    fish(px, py, hx, hy, 1, swim, T.strike);
    const first = fishes[0], passed = (a) => T.strike + (a + FL) / swim; // when the first one's tail leaves the point a along its path from the pupil
    const school = mulberry32(seed * 7919 + 13), Z = (a, b) => a + (b - a) * school();
    const lane = (b) => [W / 2 - fy * b, H / 2 + fx * b]; // the middle of the channel, moved b dots toward the lower bank
    { const [x, y] = lane((school() < 0.5 ? -0.42 : 0.42) * wide); fish(x, y, hx, hy, Z(0.72, 0.85), swim * Z(1.3, 1.45), T.single); }
    for (let k = 0, n = school() < 0.5 ? 2 : 3; k < n; k++) {
      const [x, y] = lane((lerp(-0.32, 0.32, k / (n - 1)) + Z(-0.05, 0.05)) * wide);
      fish(x, y, fx, fy, Z(0.6, 0.75), swim * Z(1.45, 1.7), T.group + k * 0.26 + Z(-0.05, 0.05));
    }
    for (let k = 0, dir = school() < 0.5 ? 1 : -1; k < SHOAL; k++, dir = -dir) {
      const t0 = T.shoal + (k >> 1) * 0.11 + Z(-0.03, 0.03), b = Z(-0.32, 0.32) * S, x = px - fy * b, y = py + fx * b;
      const room = Math.asin(clamp01((0.5 * wide - Math.abs(offMiddle(x, y))) / Math.max(toEdge(x, y, fx, fy), toEdge(x, y, -fx, -fy))));
      const turn = Math.max(-room, Math.min(room, Z(-0.14, 0.14))), along = Math.cos(turn) * dir, aside = Math.sin(turn) * dir;
      fish(x, y, fx * along - fy * aside, fy * along + fx * aside, Z(0.45, 0.65), swim * Z(1.7, 2.2), t0);
    }
    const noseOf = (f, s) => f.swim * (s - f.t0); // how far past its mark its nose is
    const bubbles = [];
    for (let k = 0, n = Math.round(((first.behind + first.ahead) / S) * 7); k < n; k++) {
      const a = R(-first.behind, first.ahead), b = (rand() + rand() - 1) * 0.2 * S;
      bubbles.push({ x: px + hx * a + nx * b, y: py + hy * a + ny * b, t0: passed(a) - R(0.2, 0.6), life: R(0.5, 1.6), big: rand() < 0.35 });
    }

    // ---- The rings: all spread from where the fish broke the eye, which rides slowly downstream.
    // A burst when the first fish strikes, another while the shoal churns the spot, and at the end
    // a broad, fast one with two behind it that carries the picture away.
    const V = 0.8 * S, WIDTH = 0.08 * S + 1.4; // how fast the rings spread, a story second; half the width of a crest
    const drift = (s) => 0.05 * S * Math.max(0, Math.min(s, T.clear) - T.strike); // it stops riding once the broad ring sets out
    const ringX = (s) => px + fx * drift(s), ringY = (s) => py + fy * drift(s);
    const far = (s) => Math.hypot(Math.max(ringX(s), W - ringX(s)), Math.max(ringY(s), H - ringY(s)));
    const BAND = 1.3 * S + 4; // how deep behind the broad ring the picture takes to thin away
    const VF = (far(T.end) + BAND + WIDTH) / (T.end - T.clear - 0.08); // the broad ring's speed: the last of the picture goes as the film ends
    const RINGS = [
      [T.strike + 0.12, 1, V], [T.strike + 0.42, 0.75, V], [T.strike + 0.75, 0.5, V], [T.strike + 1.3, 0.35, V],
      [T.shoal + 0.45, 0.6, V], [T.shoal + 0.85, 0.5, V], [T.shoal + 1.3, 0.4, V],
      [T.clear, 1.2, VF], [T.clear + 0.18, 0.7, VF], [T.clear + 0.36, 0.45, VF],
    ];
    const live = []; // this frame: [radius, strength] of each ring on the water
    function ringsAt(s) {
      live.length = 0;
      for (const [t0, str, v] of RINGS) {
        const r = (s - t0) * v;
        if (r <= 0) continue;
        const k = v === V ? str * Math.min(1, r / (0.15 * S)) / Math.sqrt(1 + r / (0.7 * S)) * (1 - smooth(2.4 * S, 3.6 * S, r)) : str;
        if (k > 0.04 && r < far(s) + 2 * WIDTH) live.push([r, k]);
      }
    }

    // ---- What a frame is worked out in.
    const fR = new Float32Array(dots), fG = new Float32Array(dots), fB = new Float32Array(dots);
    const gX = new Float32Array(dots), gY = new Float32Array(dots); // the surface's slope: how far it bends the view, in dots
    const shine = new Float32Array(dots); // light the surface throws back: the crests of rings and the swell
    const cover = new Uint8Array(dots);   // 1 where a fish or a leaf lies over the water, so no mark is drawn there
    const mirrored = new Uint8Array(dots); // 1 where the eye's reflection shows clearly: it may take the eye's colours
    const level = new Float32Array(dots); // in the handover, how far each dot has thinned: 0 whole, 1 gone

    // The bed, through the bent surface, with the net of light on it.
    function ground(t) {
      slide(atS, FLOW * U * fx * t * 0.7, FLOW * U * fy * t * 0.7);
      slide(atA, FLOW * U * fx * t, FLOW * U * fy * t); slide(atB, FLOW * U * (fx * 0.6 - fy * 0.3) * t, FLOW * U * (fy * 0.6 + fx * 0.3) * t);
      const bendK = Math.max(0.8, 0.018 * U);
      for (let l = 0, i = 0; l < lines; l++) {
        const rs = atS.row[l], ra = atA.row[l], rb = atB.row[l];
        for (let c = 0; c < cols; c++, i++) {
          const w = wet[i];
          if (w === 0) { fR[i] = baseR[i]; fG[i] = baseG[i]; fB[i] = baseB[i]; gX[i] = gY[i] = 0; shine[i] = 0; continue; }
          const ks = rs + atS.col[c];
          gX[i] = surf.gx[ks] * bendK * w; gY[i] = surf.gy[ks] * bendK * w;
          shine[i] = (surf.gx[ks] + surf.gy[ks]) * -0.05 * w;
          let sc = c + ((gX[i] / ax + 64.5) | 0) - 64, sl = l + ((gY[i] + 64.5) | 0) - 64;
          sc = sc < 0 ? 0 : sc >= cols ? cols - 1 : sc; sl = sl < 0 ? 0 : sl >= lines ? lines - 1 : sl;
          const j = sl * cols + sc;
          const d = netA.out[ra + atA.col[c]] - netB.out[rb + atB.col[c]], e = 1 - (d < 0 ? -d : d) * 9, glow = e > 0 ? e * e * net[i] : 0;
          fR[i] = baseR[j] * (1 + 0.3 * glow) + 26 * glow; fG[i] = baseG[j] * (1 + 0.3 * glow) + 22 * glow; fB[i] = baseB[j] * (1 + 0.25 * glow) + 10 * glow;
        }
      }
    }

    // Shadows on the ground: the leaves overhead, the drifting leaves and the fish.
    function shadows(t, s) {
      shadow.fill(0);
      for (const q of clumps) {
        const [sx, sy] = swayOf(q, t), d = q.dark, r = q.r * 1.05;
        blit(q, q.x + sx + SHADE.dx - r, q.y + sy + SHADE.dy - r, (i, j) => { if (d[j] > shadow[i]) shadow[i] = d[j]; });
      }
      for (const q of drifters) {
        const [x, y] = driftAt(q, t), d = 0.04 * U + 1, th = q.turn + q.spin * t, c = Math.cos(th), sn = Math.sin(th), L = q.long;
        over(x + d - L, y + d - L, x + d + L, y + d + L, (i, X0, Y0) => { const u = ((X0 - x - d) * c + (Y0 - y - d) * sn) / L, v = ((Y0 - y - d) * c - (X0 - x - d) * sn) / (0.42 * L); if (u * u + v * v < 1) shadow[i] = Math.max(shadow[i], 0.35 * wet[i]); });
      }
      for (const f of fishes) eachFish(f, s, 0.13 * S * f.z, (i, part) => { if (part) shadow[i] = Math.max(shadow[i], (part === 2 ? 0.2 : 0.38) * wet[i]); });
      for (let i = 0; i < dots; i++) { const k = 1 - shadow[i]; if (k < 1) { fR[i] *= k; fG[i] *= k; fB[i] *= k * 1.02; } }
    }

    // Call each(i, part) for every dot fish f covers at story time s, seen `drop` down and to the
    // right of where it is (its shadow), or where it is (drop 0).
    function eachFish(f, s, drop, each) {
      const nose = noseOf(f, s);
      if (nose < -f.behind - 2 || nose > f.ahead + f.long + 2) return;
      const fxN = f.x + f.hx * nose + drop, fyN = f.y + f.hy * nose + drop, phase = s * BEAT + f.t0 * 5, toZ = 1 / f.z;
      const mx = fxN - (f.hx * f.long) / 2, my = fyN - (f.hy * f.long) / 2, half = (FL / 2 + FIN + FW) * f.z;
      over(mx - half, my - half, mx + half, my + half, (i, X0, Y0) => {
        const dx = X0 - fxN, dy = Y0 - fyN, a = -(dx * f.hx + dy * f.hy) * toZ, b = (dx * f.nx + dy * f.ny) * toZ;
        each(i, fishAt(a, b, phase), a / FL, b);
      });
    }

    // The reflection: the eye's picture, looked up through the bent surface and, once the fish
    // has been through, through water that has been dragged along, twisted and broken up.
    function reflect(s, see, t) {
      const struck = s > T.strike - 0.3, margin = struck ? Math.ceil(0.5 * S) : 3;
      slide(atC, FLOW * U * fx * t, FLOW * U * fy * t);
      const c0 = Math.max(0, ex0 - margin), c1 = Math.min(cols, ex0 + EW + margin), l0 = Math.max(0, ey0 - margin), l1 = Math.min(lines, ey0 + EH + margin);
      for (let l = l0; l < l1; l++) for (let c = c0; c < c1; c++) {
        const i = l * cols + c;
        let qx = X(c) + gX[i] * 1.6, qy = l + 0.5 + gY[i] * 1.6, keep = see * wet[i];
        if (struck) {
          const a = (qx - px) * hx + (qy - py) * hy, b = (qx - px) * nx + (qy - py) * ny, age = s - T.strike - a / swim; // how long since the fish's nose went by here
          if (age > 0) {
            const ab = b < 0 ? -b : b, kc = atC.row[l] + atC.col[c], torn = 0.3 * S * smooth(0, 0.7, age) * Math.exp(-((ab / (0.5 * S + 0.6 * S * age)) ** 2));
            qx += churn.gx[kc] * torn - hx * 0.4 * S * (1 - Math.exp(-age / 0.3)) * Math.exp(-((ab / (0.22 * S)) ** 2)); // dragged along behind the fish, and torn
            qy += churn.gy[kc] * torn - hy * 0.4 * S * (1 - Math.exp(-age / 0.3)) * Math.exp(-((ab / (0.22 * S)) ** 2));
            const deep = (S * (0.06 + 0.4 * age + 0.16 * age * age) - ab) / (0.6 * S); // how far into the broken water
            if (deep > 0) keep *= 1 - smooth(0.05, 1, deep + (churn.gx[kc] * 0.25));
            if (keep < 0.02) continue;
          }
        }
        const x = Math.floor(qx / ax) - ex0, y = Math.floor(qy) - ey0;
        if (x < 0 || x >= EW || y < 0 || y >= EH) continue;
        const j = y * EW + x, k = eA[j] * keep;
        if (k <= 0) continue;
        fR[i] += (eR[j] - fR[i]) * k; fG[i] += (eG[j] - fG[i]) * k; fB[i] += (eB[j] - fB[i]) * k;
        if (k > 0.3) mirrored[i] = 1;
      }
    }

    // The rings' crests catch the light, and their troughs darken the water a little.
    function ringLight(s) {
      const rx = ringX(s), ry = ringY(s);
      for (const [r, k] of live) {
        const lo = Math.max(0, r - 2 * WIDTH), hi = r + WIDTH, hi2 = hi * hi, lo2 = lo * lo;
        const l0 = Math.max(0, Math.floor(ry - hi)), l1 = Math.min(lines - 1, Math.ceil(ry + hi));
        for (let l = l0; l <= l1; l++) {
          const dy = l + 0.5 - ry, span = hi2 - dy * dy;
          if (span <= 0) continue;
          const h = Math.sqrt(span), inner = lo2 - dy * dy > 0 ? Math.sqrt(lo2 - dy * dy) : -1; // the row crosses the ring in one run, or in two either side of its hollow
          const c0 = Math.max(0, Math.floor((rx - h) / ax)), c1 = Math.min(cols - 1, Math.ceil((rx + h) / ax)), skip0 = Math.ceil((rx - inner) / ax), skip1 = Math.floor((rx + inner) / ax);
          for (let c = c0, i = l * cols + c0; c <= c1; c++, i++) {
            if (inner > 0 && c > skip0 && c < skip1) { i += skip1 - c - 1; c = skip1 - 1; continue; }
            const dx = X(c) - rx, d2 = dx * dx + dy * dy;
            if (d2 > hi2 || d2 < lo2 || wet[i] === 0) continue;
            const p = (Math.sqrt(d2) - r) / WIDTH; // 0 on the crest, below 0 behind it
            shine[i] += k * wet[i] * (p > -0.6 ? 0.4 * (1 - p * p) : -0.16 * Math.sin(Math.PI * (-p - 0.6) / 1.4));
          }
        }
      }
    }

    // The fish themselves: a dark back, bronze flanks lit on the side toward the light, fins and
    // tail half see-through, an eye on each side of the head.
    function bodies(s) {
      for (const f of fishes) {
        const lit = Math.sign(f.nx + f.ny) || 1; // the flank toward the upper left
        eachFish(f, s, 0, (i, part, k) => {
          if (!part) return;
          let a = 0.95, v;
          if (part === 1) v = 3.2 + 2.2 * (-across * lit) - 2 * (1 - smooth(0.15, 0.45, Math.abs(across))) + (k < 0.12 ? 0.8 : 0) - 1.2 * smooth(0.75, 1, Math.abs(across));
          else if (part === 2) { v = 4.5; a = 0.45; } else if (part === 3) { v = 3; a = 0.7; } else v = 0;
          tone(FISH, v, rgb);
          fR[i] += (rgb[0] - fR[i]) * a; fG[i] += (rgb[1] - fG[i]) * a; fB[i] += (rgb[2] - fB[i]) * a;
          if (part !== 2) cover[i] = 1;
        });
      }
    }

    // The fallen leaves on the surface, and the leaves overhead.
    function leaves(t) {
      for (const q of drifters) {
        const [x, y] = driftAt(q, t), th = q.turn + q.spin * t, c = Math.cos(th), sn = Math.sin(th), L = q.long;
        over(x - L, y - L, x + L, y + L, (i, X0, Y0) => {
          const u = ((X0 - x) * c + (Y0 - y) * sn) / L, v = ((Y0 - y) * c - (X0 - x) * sn) / (0.42 * L), d = u * u + v * v;
          if (d >= 1 || wet[i] < 0.5) return;
          tone(q.kind < 0.5 ? LEAF : GREEN, q.kind < 0.5 ? 2 + 1.4 * (v < 0 ? 1 : 0) - 1 * d : 6.5 + 1.6 * (v < 0 ? 1 : 0) - d, rgb);
          fR[i] = rgb[0]; fG[i] = rgb[1]; fB[i] = rgb[2]; cover[i] = 1;
        });
      }
      for (const q of clumps) {
        const [sx, sy] = swayOf(q, t), r = q.r * 1.05;
        blit(q, q.x + sx - r, q.y + sy - r, (i, j) => { if (q.on[j]) { fR[i] = q.R[j]; fG[i] = q.G[j]; fB[i] = q.B[j]; cover[i] = 2; } });
      }
    }

    // Set the picture in the palette, with the light on the surface. In the handover the broad
    // ring takes it: just behind its crest the picture is dragged outward, then thins away in
    // see-through steps, raggedly, until the page shows.
    const ragged = new Float32Array(dots); // blotchy, so the picture thins in patches as water would wash it, with a little grain
    {
      const blot = tile(Math.max(3, Math.round(0.22 * U)), 8, 11);
      for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) ragged[i] = 0.8 * blot.out[(l % blot.TL) * blot.TC + (c % blot.TC)] + 0.2 * hash(i, salt + 9);
    }
    const fromMiddle = new Float32Array(dots); // how far each dot is from where the broad ring sets out
    for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) fromMiddle[i] = Math.hypot(X(c) - ringX(T.clear), l + 0.5 - ringY(T.clear));
    function set(s) {
      const handing = s > T.clear, front = (s - T.clear) * VF, rx = ringX(T.clear), ry = ringY(T.clear);
      if (handing) level.fill(0);
      for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) {
        let j = i;
        if (handing) {
          const d = fromMiddle[i], behind = front - d;
          if (behind > -WIDTH) {
            const q = behind / BAND + (ragged[i] - 0.5) * 0.7;
            if (q >= 1) { level[i] = 1; paint[i] = 0; continue; }
            level[i] = Math.max(0, q);
            const pull = 0.12 * S * smooth(-0.1, 0.4, behind / BAND) * (1 - smooth(0.4, 1, behind / BAND)); // carried outward on the ring
            const k = 1 - pull / (d + 1e-3), sx = Math.round(((X(c) - rx) * k + rx) / ax - 0.5), sy = Math.round((l + 0.5 - ry) * k + ry - 0.5);
            j = Math.max(0, Math.min(lines - 1, sy)) * cols + Math.max(0, Math.min(cols - 1, sx));
            if (q > 0.25) { paint[i] = VEIL + Math.max(1, Math.min(STEPS, Math.ceil((1 - q) / 0.75 * STEPS))); continue; }
          }
        }
        const lit = shine[j], grain = (BAYER[((l & 3) << 2) | (c & 3)] / 16 - 0.47) * GRAIN;
        let r = fR[j] + grain, g = fG[j] + grain, b = fB[j] + grain;
        if (lit > 0) { const a = lit > 0.7 ? 0.7 : lit; r += (250 - r) * a; g += (250 - g) * a; b += (238 - b) * a; }
        else if (lit < 0) { const a = lit < -0.4 ? 0.6 : 1 + lit; r *= a; g *= a; b *= a; }
        const key = ((r < 0 ? 0 : r > 255 ? 255 : r) >> 3 << 10) | ((g < 0 ? 0 : g > 255 ? 255 : g) >> 3 << 5) | ((b < 0 ? 0 : b > 255 ? 255 : b) >> 3);
        paint[i] = (mirrored[j] ? NEAR_ALL : NEAR_SCENE)[key];
      }
    }

    // ---- The characters.
    const put = (x, y, g, k, heavy = 0) => { // a character at a point of the world, on open water or ground
      if (!inside(x, y)) return;
      const c = Math.floor(x / ax), r = Math.floor(y / 2), top = r * 2 * cols + c;
      if (cover[top] || cover[top + cols]) return;
      const i = r * cols + c; glyph[i] = g; inkOf[i] = k; bold[i] = heavy;
    };
    // A ring of radius rad: its crest in strokes chosen by which way it runs through each cell,
    // and by where in the cell it passes: ' - _ across, / \ on the slants, ( ) up the sides.
    function arc(x0, y0, rad, k, heavy) {
      const steps = Math.min(4000, Math.ceil(rad * 7) + 8);
      let last = -1;
      for (let n = 0; n < steps; n++) {
        const a = (2 * Math.PI * n) / steps, ca = Math.cos(a), sa = Math.sin(a), x = x0 + rad * ca, y = y0 + rad * sa;
        if (!inside(x, y)) continue;
        const c = Math.floor(x / ax), r = Math.floor(y / 2), i = r * cols + c;
        if (i === last) continue;
        last = i;
        if (wet[r * 2 * cols + c] < 0.6 || wet[r * 2 * cols + cols + c] < 0.6) continue;
        const tx = Math.abs(sa), ty = Math.abs(ca), sub = y / 2 - r;
        const g = ty < 0.4 * tx ? (sub < 0.3 ? HIGH : sub < 0.7 ? DASH : LOW) : tx < 0.4 * ty ? (ca < 0 ? OPEN : CLOSE) : sa * ca > 0 ? SLASH : BACK;
        put(x, y, g, k, heavy);
      }
    }
    // A straight stroke from (x0, y0) to (x1, y1), in the character that runs its way.
    function stroke(x0, y0, x1, y1, k) {
      const dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.hypot(dx / ax, dy / 2) * 1.5) + 1, slope = Math.abs(dy / 2) / (Math.abs(dx / ax) + 1e-6);
      const g = slope < 0.45 ? DASH : slope > 2.2 ? BAR : dx * dy > 0 ? BACK : SLASH;
      for (let m = 0; m <= n; m++) put(x0 + (dx * m) / n, y0 + (dy * m) / n, g, k);
    }

    function marks(s, t, see, open) {
      for (let i = 0; i < cells; i++) {
        const top = ((i / cols) | 0) * cols + i;
        if (markG[i] && !cover[top] && !cover[top + cols] && shadow[top] < 0.3) { glyph[i] = markG[i]; inkOf[i] = markI[i]; }
      }
      for (const q of brink) { // the edge laps: each stretch of it shows and goes
        const light = Math.sin(Math.PI * ((t / LAP + q.phase) % 1)) ** 2;
        if (light > 0.35 && !cover[((q.i / cols) | 0) * cols + q.i]) { glyph[q.i] = q.g; inkOf[q.i] = light > 0.8 ? WHITE.at + 1 : ink(SAND, 9); }
      }
      for (const q of glints) { // a glint flares and fades as it rides the current
        const light = Math.sin(Math.PI * ((t / q.beat + q.phase) % 1)) ** 6;
        if (light < 0.25) continue;
        const a = ((q.a + FLOW * U * q.pace * t) % course) - course / 2, x = W / 2 + a * fx - q.b * fy, y = H / 2 + a * fy + q.b * fx;
        if (!inside(x, y) || wet[idx(x, y)] < 0.8 || shadow[idx(x, y)] > 0.3) continue;
        for (let n = 0; n < q.long; n++) put(x + n * ax, y, light > 0.7 && n === 0 ? WAVE : DASH, light > 0.6 ? WHITE.at + 1 : WHITE.at);
      }
      // Each fish's wake: a V opening behind it, fading away once it has gone.
      for (const f of fishes) {
        const nose = noseOf(f, s), out = nose - f.ahead - f.long, fadeOut = 1 - smooth(0, 0.8, out / f.swim);
        if (nose < -f.behind || fadeOut <= 0) continue;
        const n0 = Math.min(nose, f.ahead + f.long), x = f.x + f.hx * n0, y = f.y + f.hy * n0, reach = Math.min(nose + f.behind, 1.4 * S * f.z + 0.6 * f.long);
        for (const side of [-1, 1]) {
          const x0 = x - f.hx * 0.35 * f.long + side * f.nx * FW * f.z, y0 = y - f.hy * 0.35 * f.long + side * f.ny * FW * f.z;
          const x1 = x0 - f.hx * reach + side * f.nx * reach * 0.36, y1 = y0 - f.hy * reach + side * f.ny * reach * 0.36;
          if (reach > 0.4 * f.long) stroke(lerp(x0, x1, 0.3), lerp(y0, y1, 0.3), x1, y1, fadeOut > 0.5 && f === first ? WHITE.at : ink(WATER, 13));
        }
      }
      for (const q of bubbles) {
        const age = s - q.t0;
        if (age <= 0 || age >= q.life) continue;
        put(q.x + FLOW * U * fx * age * 0.5, q.y + FLOW * U * fy * age * 0.5, age / q.life > 0.7 ? DOT : q.big ? BEAD : DOT, WHITE.at + 1);
      }
      const rx = ringX(s), ry = ringY(s);
      for (const [r, k] of live) if (k > 0.1 && r > 0.4 * S) arc(rx, ry, r, k > 0.5 ? WHITE.at + 1 : k > 0.25 ? WHITE.at : ink(WATER, 13), k > 0.9 ? 1 : 0);
      // Lashes on the reflection: short strokes above the upper lid, or hanging below a shut eye.
      if (see > 0.3) {
        const up = smooth(0, 1, open);
        for (const h of lashes) {
          const x = cx + h.u * S, lid = cy + lerp(shutV[h.x], openU[h.x], up) * S, i = idx(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, lid)));
          const y = up > 0.35 ? lid - 1.6 + gY[i] : lid + 1.6 + gY[i];
          const g = up > 0.35 ? (h.lean > 0.55 ? SLASH : h.lean < -0.2 ? BACK : HIGH) : h.lean > 0.55 ? BACK : h.lean < -0.2 ? SLASH : COMMA;
          if (s < T.strike + 0.15 || Math.abs((x - px) * nx + (y - py) * ny) > S * (0.1 + 0.45 * (s - T.strike))) put(x + gX[i], y, g, ink(LASH, up > 0.35 ? 0 : 1));
        }
      }
      for (const f of fishes) { // the tail, flicking, as a character just behind it
        const nose = noseOf(f, s);
        if (nose < -f.behind || nose > f.ahead + f.long) continue;
        const wave = Math.sin(s * BEAT + f.t0 * 5), x = f.x + f.hx * (nose - 0.97 * f.long) + f.nx * wave * BEND * f.z, y = f.y + f.hy * (nose - 0.97 * f.long) + f.ny * wave * BEND * f.z;
        if (!inside(x, y)) continue;
        const g = Math.abs(f.hx) * ax > Math.abs(f.hy) ? (f.hx < 0 ? (wave > 0.3 ? OPEN : LT) : wave > 0.3 ? CLOSE : GT) : f.hy < 0 ? HAT : VEE;
        const i = Math.floor(y / 2) * cols + Math.floor(x / ax); glyph[i] = g; inkOf[i] = ink(FISH, 1); bold[i] = 0;
      }
      for (const q of clumps) { // leaves on the clumps overhead, swaying with them
        const [sx, sy] = swayOf(q, t);
        for (let n = 0; n < 2; n++) {
          const h = hash(q.id, salt + n), x = q.x + sx + q.r * (h - 0.6) * 1.1, y = q.y + sy + q.r * (hash(q.id, salt + 7 + n) - 0.6) * 1.1;
          if (!inside(x, y) || q.r < 2) continue;
          const i = Math.floor(y / 2) * cols + Math.floor(x / ax); glyph[i] = LEAVES[((h * 97) | 0) % LEAVES.length]; inkOf[i] = ink(GREEN, q.level + 2.5); bold[i] = 0;
        }
      }
      if (s > T.clear) for (let i = 0; i < cells; i++) { // nothing is left standing where the picture has thinned away
        const top = ((i / cols) | 0) * cols + i;
        if (level[top] > 0.75 || level[top + cols] > 0.75 || !paint[top] || !paint[top + cols]) glyph[i] = 32;
      }
    }

    return {
      cols, rows, palette: PALETTE, glyph, ink: inkOf, bold, paint,
      render(t) { // t: seconds since the film started
        glyph.fill(32); inkOf.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: an empty frame, so the page shows
        const s = t * SPEED, see = smooth(T.appear, T.part + 0.8, s) * (1 - smooth(T.gone - 0.8, T.gone, s)), open = smooth(T.part, T.open, s);
        cover.fill(0); mirrored.fill(0);
        ringsAt(s);
        ground(t);
        shadows(t, s);
        if (see > 0) { drawEye(open); reflect(s, see, t); }
        ringLight(s);
        bodies(s);
        leaves(t);
        set(s);
        marks(s, t, see, open);
        return this;
      },
    };
  }

  // Play it on the stage. Reduced motion holds the open eye, the first fish on its way to it.
  const film = { length: LENGTH, still: 4.75 / SPEED, grid: [110, 52], createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
