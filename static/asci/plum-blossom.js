/*
 * Plum blossom: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="plum-blossom.js"></script>
 *   <script>PlumBlossom.play().then(showThePage);</script>
 *
 * A clear, sunny day in the mountains. On a small island of grass in a blue
 * lake a plum tree grows from nothing: the trunk, then angular limbs, boughs
 * and twigs, and clumps of pink blossom open along them. Behind the lake lie
 * banks of forest, a range of blue-green mountains and a farther range with
 * snow, under a sky with a few drifting clouds and the sun high on the left.
 * The camera pushes slowly in all the while. A breeze comes up from the left,
 * the crown sways and starts to shed, and petals stream off to the right; the
 * wind rises, the clumps break up into petals, more petals pour in from the
 * left, and a dense band of them sweeps across, drags the picture along with
 * it and thins away to show the page. Five seconds (LENGTH, below).
 *
 * The scene is set out in frame heights: x across from the middle of a 16:9
 * frame, y down from its top. The camera moves straight toward the foot of the
 * tree, so the tree and its island grow about the point on the horizon above
 * it faster than the far shore, the mountains and the sky. Every half cell is
 * worked out as a colour, hazed by its distance, and dithered onto the
 * palette. The whole film is a pure function of time: createScene().render(t)
 * fills a grid of characters and the colours behind them, and the stage
 * (ascii-stage.js) paints that grid on a canvas.
 */
const PlumBlossom = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in seconds at the pace it was written.
  const T = {
    sprout: 0.35, // the trunk starts to grow
    grow: 4.6,    // the tree is fully grown; its last blossom opens soon after
    breeze: 5.4,  // a breeze from the left: the crown sways and starts to shed
    gust: 7.6,    // the wind rises: the clumps break up and petals pour in from the left
    hand: 9.6,    // a dense band of petals sweeps across and carries the picture away
    end: 11.2,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays gentle however fast the
  // story is told.
  const CLOUD = 0.014;  // frame heights a second the clouds drift right
  const MIST = 0.03;    // and the haze at the foot of the mountains
  const RIPPLE = 0.05;  // tree distances a second the ripples roll toward the camera
  const FLUTTER = 3.3;  // radians a second of the crown's flutter in the wind

  // The frame: the horizon, the camera's height over the water (in frame
  // heights at the tree, which is 1 tree distance off), the foot of the trunk,
  // the far shore's distance, the sun [across, down, radius], and the part of
  // the frame every screen keeps in view from side to side.
  const HZ = 0.55, LE = 0.2, ROOT = [0.02, HZ + LE], SHORE = 4.2;
  const SUN = [-0.58, 0.12, 0.034];
  const KEEP = [-0.56, 0.62];
  // The camera comes PUSH tree distances by the end, getting up to speed over
  // EASE story seconds; the far shore, the mountains and the sky move as one
  // layer DF off, so they grow much less than the tree.
  const PUSH = 0.14, EASE = 1.5, DF = 4.5;
  const dolly = (s) => (PUSH * (s - EASE * (1 - Math.exp(-s / EASE)))) / (T.end - EASE * (1 - Math.exp(-T.end / EASE)));

  // Colours. Scenery is found by colour: a half cell's colour is worked out,
  // dithered, and the nearest of these taken (see `nearest`). Each list of
  // stops is also read smoothly (see `tint`), shadow to light.
  const SKY_S = [[44, 108, 204], [78, 146, 224], [136, 188, 238], [194, 224, 248], [232, 244, 252]]; // overhead to the horizon
  const SUN_S = [[236, 242, 244], [255, 246, 222], [255, 253, 240]];
  const CLOUD_S = [[168, 188, 220], [212, 224, 242], [255, 255, 255]];
  const FAR_S = [[98, 122, 176], [146, 166, 208], [188, 206, 232]];     // the far range, hazy blue
  const SNOW_S = [[166, 184, 222], [214, 226, 244], [252, 253, 255]];
  const NEAR_S = [[44, 74, 108], [78, 110, 136], [120, 150, 168], [166, 192, 212]]; // the nearer range, blue-green
  const FOREST_S = [[14, 48, 38], [30, 80, 50], [58, 116, 60], [100, 152, 72], [146, 186, 94]];
  const GRASS_S = [[50, 114, 46], [92, 158, 58], [140, 196, 80], [190, 222, 118]];
  const SAND_S = [[150, 124, 86], [214, 192, 138], [244, 232, 190]];
  const LAKE_S = [[12, 58, 108], [22, 92, 146], [44, 132, 182], [92, 176, 210], [156, 212, 232], [204, 236, 244]]; // deep near the camera to pale far off
  const TEAL_S = [[16, 64, 70], [36, 102, 104], [76, 146, 148], [126, 186, 188]];  // the forest mirrored in the lake
  const BARK_S = [[24, 15, 17], [50, 32, 29], [88, 60, 49], [136, 100, 80], [174, 138, 110]];
  const BLOOM_S = [[96, 18, 54], [150, 28, 78], [198, 50, 106], [230, 92, 138], [244, 144, 180], [252, 196, 218], [255, 240, 246]];
  const MAUVE_S = [[70, 70, 130], [140, 104, 156], [196, 148, 188]];  // the blossom mirrored in the lake
  const HAZE = [200, 222, 240], GOLD = [255, 222, 92], WHITE = [255, 255, 255];
  const INK = ['#000000'], RGB = [[0, 0, 0]];
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const ramp = (n, stops) => { for (let i = 0; i < n; i++) { const c = tint(stops, n > 1 ? i / (n - 1) : 0, [0, 0, 0]); INK.push(hex(c)); RGB.push(c); } };
  // The colour a share v (0 to 1) of the way through the stops, into out.
  function tint(stops, v, out) {
    const x = clamp01(v) * (stops.length - 1), j = Math.min(stops.length - 2, x | 0), f = x - j, a = stops[j], b = stops[j + 1];
    out[0] = a[0] + (b[0] - a[0]) * f; out[1] = a[1] + (b[1] - a[1]) * f; out[2] = a[2] + (b[2] - a[2]) * f;
    return out;
  }
  [[20, SKY_S], [6, SUN_S], [8, CLOUD_S], [12, FAR_S], [8, SNOW_S], [12, NEAR_S], [14, FOREST_S], [10, GRASS_S], [6, SAND_S],
    [20, LAKE_S], [8, TEAL_S], [8, BARK_S], [20, BLOOM_S], [6, MAUVE_S], [1, [GOLD, GOLD]], [1, [WHITE, WHITE]]].forEach(([n, s]) => ramp(n, s));
  const SCENERY = INK.length;
  // The last band of petals, laid over the picture in FL strengths as it thins.
  const FL = 12, FLOOD = INK.push(...Array.from({ length: FL }, (_, i) => `rgba(250,206,224,${((i + 1) / FL).toFixed(3)})`)) - FL - 1;

  // The nearest colour of the scenery to a colour given at five bits a
  // channel, i = r << 10 | g << 5 | b (green counts most, as it does to the
  // eye). Each is worked out the first time it is asked for and kept, so the
  // film starts at once and only the colours it uses are ever searched for.
  const LUT = new Uint8Array(32768), FLAT = Int16Array.from(RGB.slice(0, SCENERY).flat());
  function nearest(i) {
    const r = (i >> 10) * 8 + 4, g = ((i >> 5) & 31) * 8 + 4, b = (i & 31) * 8 + 4;
    let best = 1, far = Infinity;
    for (let k = 1; k < SCENERY; k++) {
      const dr = r - FLAT[k * 3], dg = g - FLAT[k * 3 + 1], db = b - FLAT[k * 3 + 2], d = 3 * dr * dr + 4 * dg * dg + 2 * db * db;
      if (d < far) { far = d; best = k; }
    }
    return (LUT[i] = best);
  }
  const q5 = (v) => (v <= 0 ? 0 : v >= 255 ? 31 : v >> 3);
  const colourOf = (r, g, b) => { const i = (q5(r) << 10) | (q5(g) << 5) | q5(b); return LUT[i] || nearest(i); }; // the palette's colour for r, g, b

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, CARET, STAR, RING, AT, QUOTE] = code("|/\\_-'`,.~^*o@\"");
  const PETAL = code("',`."), WHOLE = code('*o*@'), GRAIN = code(':!;');
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  // Smooth noise read from a table that repeats every 32 units: a lookup
  // instead of four hashes, for what is worked out in every half cell of
  // every frame. Made once, the first time a scene is.
  const TS = 256, TEX = new Float32Array(TS * TS);
  let textured = false;
  function texture() {
    if (textured) return;
    textured = true;
    for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
      const x = i / 8, y = j / 8, xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi), at = (m, n) => hash(m & 31, n & 31);
      TEX[j * TS + i] = lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
    }
  }
  function soft(x, y) {
    const u = x * 8, v = y * 8, xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
    const x0 = xi & (TS - 1), x1 = (xi + 1) & (TS - 1), y0 = (yi & (TS - 1)) * TS, y1 = ((yi + 1) & (TS - 1)) * TS;
    const a = TEX[y0 + x0], b = TEX[y0 + x1], c = TEX[y1 + x0];
    return a + (b - a) * fx + (c - a + (a - b - c + TEX[y1 + x1]) * fx) * fy;
  }
  const crag = (x, y) => 1 - Math.abs(2 * noise(x, y) - 1); // 0 to 1, with sharp crests
  const fbm = (x, y) => 0.5 * noise(x, y) + 0.3 * noise(x * 2.1 + 7, y * 2.1 + 3) + 0.2 * noise(x * 4.3 + 1, y * 4.3 + 9);

  // What stands beyond the lake. Two ranges of peaks, each peak a cone
  // [across, summit, steepness, how far down its snow reaches], set out from
  // the middle of the frame outward, so that every screen sees the same
  // peaks in the middle and a wider one more of them at the sides; then two
  // banks of forest down to the far shore, as the height of their top at x.
  function peaks(sd, gap, high, low, steep, snow) {
    const list = [];
    for (const way of [1, -1]) {
      const r = mulberry32(sd + (way > 0 ? 0 : 101));
      for (let x = way * gap[0] * r(); Math.abs(x) < 8; x += way * lerp(gap[0], gap[1], r())) {
        const y = lerp(high, low, r() ** 0.7);
        list.push([x, y, lerp(steep[0], steep[1], r()), snow * smooth(low, high, y) * lerp(0.7, 1.2, r())]);
        if (r() < 0.5) { const side = r() < 0.5 ? -1 : 1, y2 = y + lerp(0.03, 0.08, r()); list.push([x + side * lerp(0.05, 0.11, r()), y2, lerp(steep[0], steep[1], r()), snow * smooth(low, high, y2)]); } // a lower shoulder beside it
      }
    }
    return list;
  }
  const FAR_PEAKS = peaks(174, [0.16, 0.5], 0.1, 0.3, [0.55, 1.25], 0.1);
  const NEAR_PEAKS = peaks(23, [0.12, 0.42], 0.29, 0.44, [0.36, 0.75], 0.045);
  const backTop = (x) => 0.515 - 0.03 * noise(x * 3.1, 31.7) - 0.008 * crag(x * 55, 37.1);
  const frontTop = (x) => 0.562 - 0.018 * noise(x * 4.3, 41.3) - 0.006 * crag(x * 70, 43.9);
  const FOOT = HZ + LE / SHORE; // the far shore on screen

  // How grown the tree is (0 to 1) at story time s: a hesitant start, a slow finish.
  const growth = (s) => { const x = clamp01((s - T.sprout) / (T.grow - T.sprout)); return 0.45 * x + 0.55 * x * x * (3 - 2 * x); };
  // Wind strength at story time s: a breath once the tree has grown, then a
  // gusting breeze, then a gale.
  const wind = (s) => 0.12 * smooth(T.grow - 1, T.grow, s) +
    smooth(T.breeze - 0.3, T.breeze + 0.8, s) * (1 + 0.35 * Math.sin(s * 2.1 + 0.6) + 0.2 * Math.sin(s * 5.3 + 1.7)) * (1 + 3 * smooth(T.gust - 0.8, T.hand, s) ** 2);
  // How far the wind has carried a loose petal by story time s, in frame
  // heights, tabulated every 1/60 s.
  const CARRIED = new Float32Array(Math.ceil(T.end * 60) + 2);
  for (let i = 1; i < CARRIED.length; i++) CARRIED[i] = CARRIED[i - 1] + (wind(i / 60) * 0.13) / 60;
  const carried = (s) => { const k = Math.max(0, Math.min(CARRIED.length - 2, s * 60)), i = k | 0; return lerp(CARRIED[i], CARRIED[i + 1], k - i); };

  // The trunk and limbs are drawn by hand: each is a zigzag of straight runs,
  // given as [heading in degrees (90 is straight up), length], in units where
  // the tree is about 1 tall. Plum wood is angular, so the runs turn sharply.
  // Boughs, twigs and blossom are then grown by rule.
  const TRUNK = [[100, 0.09], [68, 0.1], [104, 0.1]];
  const LIMBS = [ // [limb it leaves (-1 is the trunk), how far along that, width, runs...]
    [-1, 1, 0.045, [136, 0.12], [160, 0.12], [130, 0.13], [156, 0.12], [124, 0.11]],
    [0, 0.1, 0.034, [112, 0.13], [132, 0.12], [104, 0.13], [126, 0.12], [106, 0.11]],
    [-1, 1, 0.042, [92, 0.13], [74, 0.12], [98, 0.13], [78, 0.12], [94, 0.11]],
    [-1, 1, 0.045, [68, 0.13], [46, 0.12], [72, 0.13], [50, 0.12], [70, 0.11]],
    [3, 0.1, 0.034, [48, 0.12], [28, 0.13], [52, 0.12], [30, 0.12], [54, 0.1]],
    [-1, 0.62, 0.042, [36, 0.12], [18, 0.13], [44, 0.12], [20, 0.13], [42, 0.11], [22, 0.1]],
  ];
  // The ellipse everything grows inside: [centre x, centre y, radius x, radius y], in tree units.
  const CROWN = [0.06, 0.52, 0.76, 0.56];
  const S = 0.6; // frame heights to a tree unit

  // Build the tree at rest, in frame heights, y down, root at ROOT. Returns
  // the branches (parents first) and the clumps of blossom on them.
  function buildTree(rand, rMin) {
    const R = (a, b) => a + (b - a) * rand();
    const pick = (list) => list[(rand() * list.length) | 0];
    const DEG = Math.PI / 180, UP = -90 * DEG;
    const TAPER = [0.62, 0.3, 0.5, 0.7]; // tip width over base width: trunk, limb, bough, twig
    const tree = [], clumps = [];
    const inCrown = (x, y) => {
      const nx = (x - ROOT[0]) / S, ny = (ROOT[1] - y) / S;
      return ny > 0.2 && ((nx - CROWN[0]) / CROWN[2]) ** 2 + ((ny - CROWN[1]) / CROWN[3]) ** 2 < 1;
    };
    const skyward = (a, k) => a + Math.atan2(Math.sin(UP - a), Math.cos(UP - a)) * k;
    // A clump of blossom on branch id, s along it, (ox, oy) off the wood.
    const clump = (id, s, ox, oy, r) => clumps.push({
      b: id, s, ox, oy, r: Math.max(rMin, r), tone: R(-1, 1), wait: R(0.15, 0.6),
      lumps: Float32Array.from({ length: 9 }, () => R(-1, 1)),
    });
    // Clumps at a branch tip, sitting just past it; a bough's tip gets one or two more beside it.
    function tip(id, r, more) {
      const b = tree[id], a = b.ang[b.ang.length - 1];
      clump(id, b.total, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r);
      for (let i = 0; i < more; i++) { const a2 = a + R(-2, 2); clump(id, b.total * R(0.75, 0.95), Math.cos(a2) * r * 0.9, Math.sin(a2) * r * 0.7, r * R(0.6, 0.8)); }
    }
    // Small clumps sitting on the bare wood of a bough.
    function stray(id) {
      const b = tree[id];
      for (let s = b.total * 0.2; s < b.total * 0.85; s += S * 0.03) if (rand() < 0.35) clump(id, s, R(-0.4, 0.4) * S * 0.03, R(-0.6, 0.1) * S * 0.03, S * R(0.022, 0.032));
    }

    // Add a branch from (x, y) along `runs` of [heading, length], then whatever grows from it.
    function add(parent, at, x, y, runs, width, depth) {
      const b = { parent, at, x, y, depth, ang: [], len: [], cum: [0], w0: width, w1: width * TAPER[depth], phase: R(0, 6.28) };
      const pts = [[x, y]];
      for (const [a, l] of runs) {
        b.ang.push(a); b.len.push(l); b.cum.push(b.cum[b.cum.length - 1] + l);
        pts.push([(x += Math.cos(a) * l), (y += Math.sin(a) * l)]);
      }
      const n = runs.length, id = tree.push(b) - 1;
      b.total = b.cum[n];
      b.mean = Math.atan2(y - b.y, x - b.x);
      b.px = new Float32Array(n + 1);
      b.py = new Float32Array(n + 1);
      if (depth === 3) tip(id, S * R(0.045, 0.062), rand() < 0.4 ? 1 : 0);
      if (depth === 2) { tip(id, S * R(0.055, 0.075), 1 + (rand() < 0.5 ? 1 : 0)); stray(id); }
      if (depth === 0 || depth === 3) return id;
      for (let i = 0; i < n; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        if (depth === 1 && rand() < 0.65) { // a shoot straight up from the middle of a limb's run
          const k = R(0.3, 0.7);
          sprout(id, b.cum[i] + b.len[i] * k, lerp(x0, x1, k), lerp(y0, y1, k), UP + R(-25, 25) * DEG, S * R(0.05, 0.1), 0, 3);
        }
        const w = lerp(b.w0, b.w1, b.cum[i + 1] / b.total) * 0.65;
        if (i < n - 1) { // an elbow: the side branch carries on the way this one was heading
          const turn = Math.sin(b.ang[i + 1] - b.ang[i]);
          sprout(id, b.cum[i + 1], x1, y1, b.ang[i] - Math.sign(turn) * R(20, 45) * DEG, S * (depth === 1 ? R(0.12, 0.2) : R(0.05, 0.09)), w, depth + 1);
        } else if (depth === 1) { // a limb's tip forks into two boughs
          for (const sign of [-1, 1]) sprout(id, b.total, x1, y1, b.ang[i] + sign * R(18, 40) * DEG, S * R(0.1, 0.16), w, 2);
        }
      }
      return id;
    }

    // Grow a zigzag from (x, y) and add it, cut short at the edge of the crown.
    function sprout(parent, at, x0, y0, heading, length, width, depth) {
      const n = depth === 2 ? pick([2, 2, 3]) : 1, runs = [];
      let x = x0, y = y0, a = heading, side = pick([-1, 1]);
      for (let i = 0; i < n; i++, side = -side) {
        a = skyward(a + (i ? side * 28 * DEG * R(0.6, 1.3) : 0), depth === 2 ? 0.2 : 0.35);
        let l = (length / n) * R(0.8, 1.2);
        if (!inCrown(x + Math.cos(a) * l, y + Math.sin(a) * l)) l *= 0.5;
        if (!inCrown(x + Math.cos(a) * l, y + Math.sin(a) * l)) break;
        runs.push([a, l]);
        x += Math.cos(a) * l;
        y += Math.sin(a) * l;
      }
      if (runs.length) add(parent, at, x0, y0, runs, width, depth);
    }

    const scaled = (runs) => runs.map(([a, l]) => [Math.atan2(-Math.sin(a * DEG), Math.cos(a * DEG)), l * S]);
    const limbs = [];
    add(-1, 0, ROOT[0], ROOT[1], scaled(TRUNK), 0.11 * S, 0);
    for (const [from, where, width, ...runs] of LIMBS) {
      const id = from < 0 ? 0 : limbs[from], parent = tree[id], at = parent.total * where;
      let x = parent.x, y = parent.y;
      for (let i = 0; i < parent.len.length; i++) { // walk along the parent to where this limb leaves it
        const l = Math.max(0, Math.min(parent.len[i], at - parent.cum[i]));
        x += Math.cos(parent.ang[i]) * l;
        y += Math.sin(parent.ang[i]) * l;
      }
      limbs.push(add(id, at, x, y, scaled(runs), width * S, 1));
    }
    return { tree, clumps };
  }

  function createScene({ cols, rows, aspect = 2, seed = 13 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2, cells = cols * rows;
    texture();
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N), wash = new Uint8Array(cells);
    const RC = new Float32Array(N), GC = new Float32Array(N), BC = new Float32Array(N); // the colour of every half cell this frame
    const C = [0, 0, 0], D = [0, 0, 0]; // scratch colours
    const inkOf = (c) => colourOf(c[0], c[1], c[2]);
    const shade = (c, k) => { c[0] *= k; c[1] *= k; c[2] *= k; return c; };
    const blend = (c, d, w) => { c[0] += (d[0] - c[0]) * w; c[1] += (d[1] - c[1]) * w; c[2] += (d[2] - c[2]) * w; return c; };

    // Fit the frame to the screen: FW columns and FH half rows to a frame
    // height. A wider screen sees more of the world to the sides; a narrower
    // one keeps KEEP across its width and sees more sky and water.
    const sq = aspect / 2, A = cols / (H2 * sq), keep = KEEP[1] - KEEP[0], fits = A >= keep;
    const FW = fits ? H2 * sq : cols / keep, FH = FW / sq;
    const mid = fits ? Math.min(Math.max(0, KEEP[1] - A / 2), KEEP[0] + A / 2) : (KEEP[0] + KEEP[1]) / 2;
    const top = fits ? 0 : (H2 / FH - 1) * 0.45; // frame heights of sky above the frame
    const Xc = Float32Array.from({ length: cols }, (_, c) => mid + (c + 0.5 - cols / 2) / FW);
    const Yh = Float32Array.from({ length: H2 }, (_, h) => (h + 0.5) / FH - top);
    const colOf = (x) => cols / 2 + (x - mid) * FW, rowOf = (y) => (y + top) * FH; // a column, a half row
    const dither = Float32Array.from({ length: N }, (_, p) => (BAYER[((((p / cols) | 0) & 3) << 2) | (p % cols & 3)] + 0.5) / 16 - 0.5);
    const sun = [Math.max(SUN[0], Xc[0] + 0.12), SUN[1], SUN[2]]; // on a narrow screen the sun comes in from the edge
    const put = (c, r, g, colour, heavy = 0) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = g; ink[i] = colour; bold[i] = heavy; } };

    // A line too thin to fill cells, drawn in slashes, bars and dashes chosen
    // by where it crosses each cell. Columns and rows; set(c, r, glyph) sets each.
    function line(c0, r0, c1, r1, set) {
      const dc = c1 - c0, dr = r1 - r0, wide = Math.abs(dc), high = Math.abs(dr), rising = dc * dr < 0;
      if (wide <= high * 1.3) { // steep: one glyph per row
        const lo = Math.min(r0, r1), hi = Math.max(r0, r1);
        for (let r = Math.max(-1, Math.floor(lo)); r < Math.min(hi, rows + 1); r++) {
          const ya = Math.max(lo, r), yb = Math.min(hi, r + 1), part = yb - ya;
          if (part < 0.25) continue;
          const ca = c0 + (dc * (ya - r0)) / dr, cb = c0 + (dc * (yb - r0)) / dr;
          const stub = part < 0.6 ? ((ya + yb) / 2 - r > 0.5 ? (rising ? COMMA : DOT) : HIGH) : 0;
          set(Math.floor((ca + cb) / 2), r, stub || (Math.floor(ca) === Math.floor(cb) ? BAR : rising ? SLASH : BACK));
        }
        return;
      }
      const lo = Math.min(c0, c1), hi = Math.max(c0, c1), slope = high / wide; // shallow: one glyph per column
      for (let c = Math.max(-1, Math.floor(lo)); c < Math.min(hi, cols + 1); c++) {
        const xa = Math.max(lo, c), xb = Math.min(hi, c + 1);
        if (xb - xa < 0.35) continue;
        const y = r0 + (dr * ((xa + xb) / 2 - c0)) / dc, r = Math.floor(y), f = y - r;
        if (slope > 0.6) set(c, r, rising ? SLASH : BACK);
        else if (slope > 0.2) set(c, r, f < 0.36 ? (rising ? HIGH : TICK) : f > 0.64 ? (rising ? COMMA : DOT) : DASH);
        else if (f < 0.3) set(c, r - 1, LOW);
        else set(c, r, f > 0.7 ? LOW : DASH);
      }
    }

    // ---------- the far layer, worked out once as it stands before the camera moves ----------
    // The sky, the sun, the two ranges, the banks of forest and the meadow at
    // the far shore: a colour for every half cell, what it is, and the
    // scene's own glyphs on it. Below the far shore it is lake.
    const SKY = 0, PEAK = 1, SNOWK = 2, HILL = 3, WOOD = 4, MEAD = 5, LAKE = 6;
    const fR = new Float32Array(N), fG = new Float32Array(N), fB = new Float32Array(N), fKind = new Uint8Array(N).fill(LAKE);
    const fGlyph = new Uint8Array(cells), fInk = new Uint8Array(cells);
    const skyAt = (x, y, out) => { // the sky's colour at (x, y): deep overhead, pale at the horizon, warm white round the sun
      const up = clamp01((HZ - y) / (HZ + 0.15));
      tint(SKY_S, 1 - up ** 0.75, out);
      const d = Math.hypot(x - sun[0], y - sun[1]);
      const glow = 0.75 * Math.exp(-(d - sun[2]) / 0.05) + 0.22 * Math.exp(-d / 0.3);
      if (d < sun[2]) return tint(SUN_S, 1, out);
      return blend(out, tint(SUN_S, 0.6, D), Math.min(0.92, glow));
    };
    // Each range's skyline, and which peak stands highest, in every column.
    const skyline = (list, sd) => {
      const top = new Float32Array(cols).fill(9), who = new Int32Array(cols);
      for (let c = 0; c < cols; c++) {
        const x = Xc[c];
        list.forEach(([px, py, k], i) => {
          const y = py + k * Math.abs(x - px) * (1 + 0.3 * (noise(x * 9, i * 3.7 + sd) - 0.5));
          if (y < top[c]) { top[c] = y; who[c] = i; }
        });
        top[c] += 0.008 * (crag(x * 40, sd) - 0.5);
      }
      return [top, who];
    };
    const [topF, whoF] = skyline(FAR_PEAKS, 174), [topN, whoN] = skyline(NEAR_PEAKS, 23);
    const topB = Float32Array.from(Xc, backTop), topM = Float32Array.from(Xc, frontTop);
    // A point on a peak's face: its light (lit on the left of the ridge that
    // runs down from the summit, in shade on the right, with gullies fanning
    // out from the summit) and whether snow lies there.
    let snowy = false;
    const face = ([px, py, k, snow], i, x, y) => {
      const d = Math.max(0.004, y - py), side = (x - px) / (k * d) - 0.5 * (noise(y * 7, i * 5.3) - 0.5);
      const gully = crag(side * 3.2 + 0.7 * noise(y * 9, i * 2.9), i * 1.7);
      snowy = d < snow * (0.45 + 0.9 * gully) * (0.8 + 0.4 * noise(x * 30, y * 30));
      return clamp01((side < 0 ? 0.72 : 0.3) + 0.24 * (gully - 0.5) + 0.06 * (noise(x * 70, y * 40) - 0.5));
    };
    for (let h = 0; h < H2; h++) for (let c = 0; c < cols; c++) {
      const x = Xc[c], y = Yh[h], p = h * cols + c;
      if (y >= FOOT) break;
      let kind = SKY;
      const meadow = FOOT - 0.012 - 0.006 * noise(x * 30, 5);
      if (y > meadow) { kind = MEAD; tint(GRASS_S, 0.62 + 0.25 * noise(x * 40, y * 30), C); } // the meadow at the water's edge
      else if (y > topM[c]) { // the front bank of forest, sunlit along its top
        kind = WOOD;
        const trees = 0.6 * noise(x * 80, y * 110) + 0.4 * noise(x * 210, y * 260), d = y - topM[c];
        tint(FOREST_S, 0.18 + 0.42 * trees + 0.35 * smooth(0.012, 0, d) - 0.12 * smooth(0, 0.04, d), C);
        blend(C, HAZE, 0.1);
      } else if (y > topB[c]) { // the back bank, hazier
        kind = HILL;
        const trees = 0.6 * noise(x * 70 + 9, y * 100) + 0.4 * noise(x * 180, y * 220 + 3), d = y - topB[c];
        tint(FOREST_S, 0.3 + 0.36 * trees + 0.3 * smooth(0.01, 0, d), C);
        blend(C, HAZE, 0.3);
      } else if (y > topN[c]) { // the nearer range, blue-green, snow on its highest tops
        const q = NEAR_PEAKS[whoN[c]], L = face(q, whoN[c], x, y);
        kind = snowy ? SNOWK : PEAK;
        if (snowy) tint(SNOW_S, 0.15 + 0.85 * L, C); else tint(NEAR_S, 0.08 + 0.7 * L, C);
        blend(C, HAZE, 0.1 + 0.55 * smooth(q[1] + 0.02, 0.54, y));
      } else if (y > topF[c]) { // the far range, hazy blue, with snow down its gullies
        const q = FAR_PEAKS[whoF[c]], L = face(q, whoF[c], x, y);
        kind = snowy ? SNOWK : PEAK;
        if (snowy) tint(SNOW_S, 0.1 + 0.9 * L, C); else tint(FAR_S, 0.05 + 0.75 * L, C);
        blend(C, HAZE, 0.16 + 0.6 * smooth(q[1] + 0.04, 0.5, y));
      } else skyAt(x, y, C);
      fR[p] = C[0]; fG[p] = C[1]; fB[p] = C[2]; fKind[p] = kind;
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { // the far layer's glyphs, where a whole cell is one thing
      const a = 2 * r * cols + c, b = a + cols, k = fKind[b];
      if (k !== fKind[a] || k === SKY || k === LAKE || k === PEAK || k === HILL) continue;
      const g = hash(c, r + 300);
      C[0] = fR[b]; C[1] = fG[b]; C[2] = fB[b];
      if (k === SNOWK && g < 0.04) { fGlyph[r * cols + c] = HIGH; fInk[r * cols + c] = inkOf(WHITE); } // a glint on the snow
      else if (k === WOOD && g < 0.2) { fGlyph[r * cols + c] = CARET; fInk[r * cols + c] = inkOf(shade(C, g < 0.08 ? 1.35 : 0.72)); }
      else if (k === MEAD && g < 0.35) { fGlyph[r * cols + c] = g < 0.2 ? QUOTE : STAR; fInk[r * cols + c] = g < 0.2 ? inkOf(shade(C, 0.75)) : inkOf(g < 0.26 ? GOLD : g < 0.31 ? WHITE : tint(BLOOM_S, 0.75, D)); }
    }

    // Fair-weather clouds, with room to drift right: how much cloud, and how
    // lit it is (its edge toward the sun, up and left, is brightest).
    const SL = Math.ceil(CLOUD * LENGTH * FW) + 2, TW = cols + SL, X0t = Xc[0] - SL / FW;
    const cH = Math.max(0, Math.min(H2, Math.ceil(rowOf(0.36)))); // clouds lie above this half row, over the sky and the far peaks
    const cloudD = new Float32Array(cH * TW), cloudL = new Float32Array(cH * TW);
    {
      const sd = seed * 3.17;
      const dense = (x, y) => smooth(0.5, 0.74, fbm(x * 1.7 + sd, y * 5 + 3)) * smooth(0.36, 0.22, y);
      for (let h = 0; h < cH; h++) for (let j = 0; j < TW; j++) {
        const x = X0t + (j + 0.5) / FW, y = Yh[h], d = dense(x, y), i = h * TW + j;
        if (d <= 0) continue;
        cloudD[i] = d; cloudL[i] = clamp01(0.55 + 5 * (dense(x + 0.02, y + 0.025) - d) - 0.4 * smooth(0.1, 0.4, y - 0.06));
      }
    }

    // ---------- the lake ----------
    // Each half cell below the horizon looks at the point of the water its ray
    // reaches: `dist` tree distances off (from where the camera is), and x
    // across; foot is how much farther the next half row down reaches.
    const wDist = new Float32Array(H2), wFoot = new Float32Array(H2), wave = new Float32Array(N);
    for (let h = 0; h < H2; h++) { const dy = Math.max(1e-4, Yh[h] - HZ); wDist[h] = LE / dy; wFoot[h] = LE / (dy * dy) / FH; }
    const WAVES = [[0.16, 0.5, 2.5, 1.4], [0.07, 0.35, 5.5, 1.8], [0.035, 0.22, 12, 2.2]]; // [wavelength, height, wobble across, how far it bends]
    // The island: an uneven disc of grass with a sand rim, ISLE across.
    const ISLE = 0.3;
    const isleEdge = Float32Array.from({ length: 64 }, (_, i) => ISLE * (0.84 + 0.3 * noise(3 + Math.cos((i / 64) * 6.2832) * 1.3, 3 + Math.sin((i / 64) * 6.2832) * 1.3)));
    const edgeAt = (a) => { const k = ((a / 6.2832 + 1) % 1) * 64, i = k | 0; return lerp(isleEdge[i & 63], isleEdge[(i + 1) & 63], k - i); };

    // ---------- the tree ----------
    const { tree, clumps } = buildTree(rand, 1.5 / FH);
    // Growth schedule: a branch starts when its parent's tip reaches it, and
    // then takes time in proportion to its length. g runs from 0 to 1.
    const PACE = [0.75, 0.5, 0.8, 1.1]; // time per length: trunk, limb, bough, twig
    const passed = (b, s) => b.g0 + (b.g1 - b.g0) * (1 - Math.sqrt(1 - Math.min(0.999, s / b.total))); // g when b's tip is s along
    let last = 0;
    for (const b of tree) {
      b.g0 = b.parent < 0 ? 0 : passed(tree[b.parent], b.at);
      b.g1 = b.g0 + (b.total / S) * PACE[b.depth] + 0.02;
      last = Math.max(last, b.g1);
    }
    for (const b of tree) { b.g0 /= last; b.g1 /= last; }
    const whenGrown = (g) => {
      let lo = 0, hi = T.grow;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (growth(m) < g) lo = m; else hi = m; }
      return hi;
    };
    // Each clump opens when the wood reaches it, and sheds its petals over
    // SHED story seconds before it is gone: a few in the breeze, most in the
    // gale, starting on the left, where the gusts reach first; some are left
    // for the last band to take.
    const SHED = 0.9;
    clumps.forEach((q, i) => {
      q.id = i;
      q.open = whenGrown(passed(tree[q.b], q.s)) + q.wait;
      q.gone = lerp(T.breeze + 0.9, T.hand + 0.9, rand() ** 0.7) + ((tree[q.b].x - ROOT[0]) / S) * 0.5;
    });
    clumps.sort((a, b) => tree[a.b].y + a.oy - (tree[b.b].y + b.oy)); // highest first, so each lower clump's lit top lies over the one above

    // Where every branch is, at growth g, story time s and screen time t.
    // Wind bends each branch toward the right, and a branch carries
    // everything that grows from it.
    const FLEX = [0, 0.016, 0.05, 0.11];
    const grow = (b, g) => { const k = (g - b.g0) / (b.g1 - b.g0); return (b.grown = k <= 0 ? 0 : b.total * (k >= 1 ? 1 : k * (2 - k))); };
    function pose(g, s, t) {
      for (const b of tree) {
        const n = b.len.length;
        if (!grow(b, g)) continue;
        let x = b.x, y = b.y;
        b.turn = 0;
        if (b.parent >= 0) {
          const p = tree[b.parent], [px, py, i] = at(p, b.at);
          x = px; y = py;
          b.turn = p.turn + (p.bend * (i + 1)) / p.len.length;
        }
        const w = Math.min(3, wind(s - (b.x - ROOT[0]) * 1.2)); // gusts travel left to right through the crown
        b.bend = FLEX[b.depth] * w * (0.5 * Math.sin(t * FLUTTER + b.phase) - Math.sin(b.mean + b.turn));
        b.px[0] = x; b.py[0] = y;
        for (let i = 0; i < n; i++) {
          const a = b.ang[i] + b.turn + (b.bend * (i + 1)) / n;
          b.px[i + 1] = x += Math.cos(a) * b.len[i];
          b.py[i + 1] = y += Math.sin(a) * b.len[i];
        }
      }
    }
    // The point a distance s along a posed branch, and which run it is on.
    function at(b, s) {
      let i = 0;
      while (i < b.len.length - 1 && s > b.cum[i + 1]) i++;
      const f = (s - b.cum[i]) / b.len[i];
      return [lerp(b.px[i], b.px[i + 1], f), lerp(b.py[i], b.py[i + 1], f), i];
    }

    // Petals. Each clump lets go of its petals as it sheds, from anywhere on
    // it, and a few leave early in the breeze; each one rides the wind to the
    // right, along a wavering path that lifts in the gusts. Flights are closed
    // form, so any moment can be drawn directly. Some pass behind the tree.
    const petals = [];
    {
      const leaving = [];
      for (const q of clumps) {
        const n = Math.max(3, Math.min(16, Math.round(q.r * FH * 1.3)));
        for (let j = 0; j < n; j++) leaving.push({ q, t0: q.gone - SHED * rand() ** 0.8 });
        for (let j = rand() < 0.5 ? 2 : 1; j > 0; j--) leaving.push({ q, t0: lerp(T.breeze + 0.2, q.gone - SHED, rand()) }); // the breeze takes a few early
      }
      leaving.sort((a, b) => a.t0 - b.t0);
      for (let s = T.breeze, k = 0; k < leaving.length; s += 0.05) {
        pose(1, s, s / SPEED);
        for (; k < leaving.length && leaving[k].t0 < s + 0.05; k++) {
          const { q, t0 } = leaving[k], [x, y] = at(tree[q.b], q.s), a = R(0, 6.28), d = Math.sqrt(rand()) * q.r;
          petals.push({
            t0, d0: carried(t0), x: x + q.ox + Math.cos(a) * d, y: y + q.oy + Math.sin(a) * d * 0.8,
            push: R(0.7, 1.3), fall: R(0.01, 0.04), rise: R(-0.08, 0.32), amp: R(0.006, 0.02), freq: R(5, 12), phase: R(0, 6.28),
            front: rand() < 0.7, tone: R(0.72, 0.98), mark: rand() < 0.4, whole: rand() < 0.12,
          });
        }
      }
    }
    const spot = [0, 0];
    function fly(p, s) { // where petal p is at story time s, in frame heights at the tree, into spot
      const age = s - p.t0, ease = age - 0.25 * (1 - Math.exp(-age / 0.25)); // a petal takes a moment to get up to speed
      const u = ((carried(s) - p.d0) * p.push * ease) / age;
      spot[0] = p.x + u + 0.006 * Math.sin(age * 4 + p.phase) * Math.min(1, age);
      spot[1] = p.y + p.fall * ease - p.rise * u + p.amp * Math.sin(u * p.freq + p.phase) * Math.min(1, u * 5);
    }

    // ---------- drawing ----------
    // The tree is drawn into a layer of its own first, so the lake can mirror it.
    const tR = new Float32Array(N), tG = new Float32Array(N), tB = new Float32Array(N), tA = new Uint8Array(N);
    const tGlyph = new Uint8Array(cells), tInk = new Uint8Array(cells), tBold = new Uint8Array(cells);
    const tPut = (c, r, g, colour, heavy = 0) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; tGlyph[i] = g; tInk[i] = colour; tBold[i] = heavy; } };
    const tSet = (p, c) => { tR[p] = c[0]; tG[p] = c[1]; tB[p] = c[2]; tA[p] = 1; };
    let K = 1; // how much larger the tree is drawn for the camera's push
    const sx = (x) => colOf(ROOT[0] + (x - ROOT[0]) * K), sy = (y) => rowOf(HZ + (y - HZ) * K); // a column, a half row

    const darkBark = inkOf(tint(BARK_S, 0.2, C));
    function drawWood(g) {
      for (const b of tree) {
        if (!b.grown) continue;
        const ripe = 0.4 + 0.6 * smooth(0, 0.45, g - b.g0); // wood thickens after it has grown
        const width = (s) => ripe * (b.w1 + (b.w0 - b.w1) * (1 - s / b.total) ** (b.depth === 1 ? 2 : 1) +
          (b.depth ? 0 : b.w0 * 0.45 * Math.exp(-s / (b.total * 0.07)))); // limbs slim quickly; the trunk flares at the root
        for (let i = 0; i < b.len.length && b.cum[i] < b.grown; i++) {
          const f = Math.min(1, (b.grown - b.cum[i]) / b.len[i]);
          const c0 = sx(b.px[i]), h0 = sy(b.py[i]), c1 = sx(lerp(b.px[i], b.px[i + 1], f)), h1 = sy(lerp(b.py[i], b.py[i + 1], f));
          const wa = (width(b.cum[i]) * K * FW) / 2, wb = (width(b.cum[i] + b.len[i] * f) * K * FW) / 2; // half widths, in columns
          if (Math.max(wa, wb) < 0.85) { line(c0, h0 / 2, c1, h1 / 2, (c, r, gl) => tPut(c, r, gl, darkBark, 1)); continue; }
          // thick wood fills its half cells, lit from the upper left, with grain along it
          const dc = c1 - c0, dh = (h1 - h0) * sq, len2 = dc * dc + dh * dh || 1e-9, reach = Math.max(wa, wb) + 1;
          const along = Math.abs(dc) <= Math.abs(dh) * 0.7 ? BAR : dc * dh < 0 ? SLASH : BACK;
          for (let h = Math.max(0, Math.floor(Math.min(h0, h1) - reach / sq)); h <= Math.min(H2 - 1, Math.max(h0, h1) + reach / sq); h++) {
            for (let c = Math.max(0, Math.floor(Math.min(c0, c1) - reach)); c <= Math.min(cols - 1, Math.max(c0, c1) + reach); c++) {
              const px = c + 0.5 - c0, py = (h + 0.5 - h0) * sq, k = clamp01((px * dc + py * dh) / len2), ox = px - dc * k, oy = py - dh * k, w = lerp(wa, wb, k);
              if (ox * ox + oy * oy > w * w) continue;
              const p = h * cols + c, lit = -(ox * 0.8 + oy * 0.6) / w, across = (ox * dh - oy * dc) / Math.sqrt(len2); // across the wood, in columns
              tSet(p, tint(BARK_S, 0.4 + 0.36 * lit + 0.2 * (soft(across * 0.9 + b.phase, k * 2 + i) - 0.5) + 0.08 * (hash(c, h + 77) - 0.5), C));
              if (h & 1 && hash(c, h >> 1) < 0.55) tPut(c, h >> 1, hash(c, h) < 0.15 ? GRAIN[(hash(h, c) * 3) | 0] : along, inkOf(tint(BARK_S, 0.55 + 0.3 * lit, D)), 1);
            }
          }
        }
      }
    }

    // A clump of blossom: a lumpy ball of pink, lit from the upper left,
    // deeper underneath, with full flowers at its heart and petals catching the
    // light along its top. It opens from a bud, flashes pale as it opens, and
    // frays away as it sheds.
    const owner = new Int32Array(N);
    function drawClumps(s, t) {
      for (const q of clumps) {
        const age = s - q.open, b = tree[q.b];
        if (age < 0 || s >= q.gone || b.grown < Math.min(q.s, b.total)) continue;
        const [x, y] = at(b, q.s), cx = sx(x + q.ox), ch = sy(y + q.oy);
        const lit = 0.5 + 0.1 * Math.max(-1, Math.min(1, -((x - ROOT[0]) / S - CROWN[0]) / CROWN[2] * 0.7 + ((ROOT[1] - y) / S - CROWN[1]) / CROWN[3])); // the crown's upper left is in the sun
        if (age < 0.2) { // a bud: one dark red half cell
          const c = Math.floor(cx), h = Math.floor(ch);
          if (c >= 0 && c < cols && h >= 0 && h < H2) tSet(h * cols + c, tint(BLOOM_S, 0.12, C));
          continue;
        }
        const o = smooth(0.2, 0.65, age), swell = o * (1 + 0.12 * Math.sin(Math.PI * o)); // opens with a little overshoot
        const full = 1 - smooth(q.gone - SHED, q.gone, s), young = 1 - o;
        const rc = q.r * K * FW * swell * (0.4 + 0.6 * full), rh = rc / sq; // radius in columns and in half rows
        const flash = age < 0.42 && age > 0.28;
        const ca = Math.max(0, Math.floor(cx - rc * 1.2)), cb = Math.min(cols - 1, Math.ceil(cx + rc * 1.2));
        const ha = Math.max(0, Math.floor(ch - rh * 1.2)), hb = Math.min(H2 - 1, Math.ceil(ch + rh * 1.2));
        const c0 = Math.floor(cx), r0 = Math.floor(ch / 2);
        for (let h = ha; h <= hb; h++) for (let c = ca; c <= cb; c++) {
          const dx = (c + 0.5 - cx) / rc, dy = (h + 0.5 - ch) / rh, e2 = dx * dx + dy * dy;
          if (e2 > 1.44) continue;
          const ax = Math.abs(dx), ay = Math.abs(dy), turn = ax + ay ? (dy >= 0 ? (dx >= 0 ? dy / (ax + ay) : 2 - dy / (ax + ay)) : (dx < 0 ? 2 + ay / (ax + ay) : 4 - ay / (ax + ay))) * 2 : 0; // 0 to 8 round the clump
          const j = Math.min(7, turn | 0), e = Math.sqrt(e2) * (1 - 0.18 * lerp(q.lumps[j], q.lumps[j + 1], turn - j));
          if (e > 1 || hash(c - c0 + q.id * 97, h - 2 * r0 + q.id * 31) > full * 1.25 + 0.05 * (1 - e)) continue; // fraying as it sheds
          const p = h * cols + c, f = hash(c - c0 + q.id * 13, h - 2 * r0 + q.id * 7), v = lit + 0.05 * q.tone - 0.26 * dy - 0.14 * dx - 0.12 * e - 0.25 * young + (f < 0.1 ? 0.3 : f > 0.95 ? -0.28 : 0); // single flowers paler, holes deeper
          tSet(p, tint(BLOOM_S, v, C)); owner[p] = q.id;
          if (!(h & 1)) continue;
          const r = h >> 1, g = hash(q.id * 977 + c - c0 + 40, r - r0 + 40); // the cell this lower half belongs to
          if (rc < 1.4) { tGlyph[r * cols + c] = 32; continue; }
          if (e < 0.42) {
            if (flash && g < 0.6) tPut(c, r, STAR, inkOf(WHITE), 1);
            else if (g < 0.45) tPut(c, r, g < 0.22 ? AT : STAR, inkOf(tint(BLOOM_S, v + 0.3, C)), 1);
            else tGlyph[r * cols + c] = 32;
          } else if (e < 0.85) {
            if (g < 0.14) tPut(c, r, g < 0.07 ? STAR : RING, inkOf(tint(BLOOM_S, v + 0.24, C)));
            else if (g > 0.9) tPut(c, r, COMMA, inkOf(tint(BLOOM_S, v - 0.25, C)));
            else tGlyph[r * cols + c] = 32; // the twigs behind are hidden inside a clump
          } else if (dy < 0 ? g < 0.35 : g < 0.12) tPut(c, r, dy < 0 ? (g < 0.2 ? HIGH : DOT) : COMMA, inkOf(tint(BLOOM_S, dy < 0 ? v + 0.32 : v - 0.25, C)));
        }
      }
      // the rim: sunlight through the top and left edges of the blossom
      for (let h = 1; h < H2; h++) for (let c = 1; c < cols; c++) {
        const p = h * cols + c;
        if (owner[p] < 0 || (tA[p - cols] && tA[p - 1])) continue;
        tR[p] += (255 - tR[p]) * 0.4; tG[p] += (236 - tG[p]) * 0.4; tB[p] += (242 - tB[p]) * 0.4;
      }
    }

    // The far layer, the lake and the island, into the frame's colours, with
    // the scene's own glyphs. kF is how much larger the far layer is drawn.
    const srcC = new Int32Array(cols), srcH = new Int32Array(H2), amp = new Float32Array(3), phase = new Float32Array(3), rip = new Float32Array(cols);
    function drawScene(s, t, cz, kF) {
      const drift = CLOUD * t;
      for (let c = 0; c < cols; c++) srcC[c] = Math.max(0, Math.min(cols - 1, Math.floor(colOf(ROOT[0] + (Xc[c] - ROOT[0]) / kF))));
      for (let h = 0; h < H2; h++) srcH[h] = Math.max(0, Math.min(H2 - 1, Math.floor(rowOf(HZ + (Yh[h] - HZ) / kF))));
      const shore = rowOf(HZ + (FOOT - HZ) * kF); // the far shore's half row now
      const waterline = HZ + LE * K, sunX = ROOT[0] + (sun[0] - ROOT[0]) * kF, beat = Math.floor(t * 3);
      for (let h = 0; h < H2; h++) {
        const sh = srcH[h], y = Yh[h], dist = wDist[h], foot = wFoot[h], Z = cz + dist, dy = y - HZ;
        const near = clamp01(1 - (foot / WAVES[0][0]) * 1.6), deep = clamp01(dy / 0.5) ** 0.6;
        for (let j = 0; j < 3; j++) { // each ripple's height in this half row (one too fine for it to show fades out) and its phase
          const [lam, high] = WAVES[j], a = 1 - (foot / lam) * 1.6;
          amp[j] = a > 0 ? high * a * a : 0; phase[j] = ((Z + RIPPLE * t) / lam) * 6.2832;
        }
        const shimmer = 1.6 * Math.sin(h * 1.3 + t * 5); // the tree's reflection wavers row by row
        const mist = y > 0.4 && y < 0.56 ? 0.5 * smooth(0.4, 0.48, y) * smooth(0.56, 0.5, y) : 0; // haze lying at the foot of the mountains
        if (h + 2 > shore) { // the ripples across this half row, worked out every other column
          for (let c = 0; c < cols; c += 2) {
            const X = ROOT[0] + (Xc[c] - ROOT[0]) * dist;
            let lift = 0;
            for (let j = 0; j < 3; j++) if (amp[j] > 0) lift += amp[j] * Math.sin(phase[j] + WAVES[j][3] * 6 * soft(X * WAVES[j][2], Z * WAVES[j][2] * 0.4 + j * 9.7));
            if (near > 0) lift *= 0.4 + 1.1 * soft(X * 6 + 3, Z * 20);
            rip[c] = lift;
          }
          for (let c = 1; c < cols; c += 2) rip[c] = c + 1 < cols ? (rip[c - 1] + rip[c + 1]) / 2 : rip[c - 1];
        }
        for (let c = 0; c < cols; c++) {
          const p = h * cols + c, q = sh * cols + srcC[c], kind = fKind[q];
          if (kind !== LAKE && h < shore + 1) { // the far layer
            C[0] = fR[q]; C[1] = fG[q]; C[2] = fB[q];
            if (kind <= SNOWK && sh < cH) { // drifting cloud
              const j = Math.floor((Xc[srcC[c]] - drift - X0t) * FW), i = sh * TW + Math.max(0, Math.min(TW - 1, j)), d = cloudD[i];
              if (d > 0) blend(C, tint(CLOUD_S, cloudL[i], D), smooth(0, 0.5, d));
            }
            if (mist > 0 && kind <= HILL && kind !== SKY) blend(C, HAZE, mist * smooth(0.4, 0.8, soft(Xc[c] * 2.5 - t * MIST * 2.5, y * 12)));
            RC[p] = C[0]; GC[p] = C[1]; BC[p] = C[2];
            continue;
          }
          // the lake: ripples rolling toward the camera
          const X = ROOT[0] + (Xc[c] - ROOT[0]) * dist;
          const lift = (wave[p] = rip[c]);
          // the island
          const ix = X - ROOT[0], iz = cz + dist - 1, rho = Math.abs(ix) < ISLE * 1.5 && Math.abs(iz) < ISLE * 1.5 ? Math.sqrt(ix * ix + iz * iz) : 9, edge = rho < ISLE * 1.5 ? edgeAt(Math.atan2(iz, ix)) : 0;
          if (rho < edge) {
            const patch = soft(4 + ix * 14, 4 + iz * 14), shadow = ((ix - 0.1) / 0.24) ** 2 + ((iz + 0.06) / 0.14) ** 2 < 1;
            if (rho > edge * 0.86) tint(SAND_S, (iz < 0 ? 0.5 : 0.75) + 0.25 * (patch - 0.5) - (rho > edge * 0.95 && iz < 0 ? 0.35 : 0), C); // the front of the rim is its bank
            else tint(GRASS_S, 0.5 + 0.35 * (patch - 0.5) - (shadow ? 0.34 : 0) + 0.12 * smooth(0, ISLE, -ix) - 0.12 * smooth(0, ISLE, ix), C);
            RC[p] = C[0]; GC[p] = C[1]; BC[p] = C[2]; wave[p] = 9; // marks island
            continue;
          }
          // the water: deep near the camera, pale far off where it mirrors the sky
          tint(LAKE_S, 1 - deep * 0.85 + 0.16 * lift, C);
          const sm = 2 * shore - h + lift * 3 * (1 - near * 0.5), mh = Math.floor(sm), mc = Math.max(0, Math.min(cols - 1, c + Math.round(lift * 2)));
          if (mh >= 0 && mh < H2) { // the far shore mirrored, broken by the ripples
            const m = srcH[mh] * cols + srcC[mc], mk = fKind[m];
            D[0] = fR[m]; D[1] = fG[m]; D[2] = fB[m];
            if (mk === WOOD || mk === MEAD) blend(C, blend(shade(D, 0.75), TEAL_S[1], 0.3), 0.7 * (1 - deep * 0.6));
            else if (mk !== LAKE) blend(C, D, 0.35 * (1 - deep));
          }
          const th = Math.floor(2 * rowOf(waterline) - h - lift * 3), tc = Math.max(0, Math.min(cols - 1, c + Math.round(lift * 4 + shimmer)));
          if (th >= 0 && th < H2 && tA[th * cols + tc]) { // the tree mirrored, broken by the ripples
            const m = th * cols + tc;
            D[0] = tR[m]; D[1] = tG[m]; D[2] = tB[m];
            blend(C, shade(D, 0.85), (0.42 - 0.2 * Math.abs(lift)) * (1 - smooth(0.1, 0.45, (h - rowOf(waterline)) / FH)));
          }
          if (rho < edge * 1.35) blend(C, TEAL_S[3], 0.45 * smooth(edge * 1.35, edge, rho)); // shallows round the island
          const off = Math.abs(Xc[c] - sunX) / (0.012 + dy * 0.12); // across the sun's path on the water
          if (off < 1 && lift > 0.1 && hash(c, h * 7 + beat) < 0.5 * (1 - off)) blend(C, WHITE, 0.6); // its glitter
          RC[p] = C[0]; GC[p] = C[1]; BC[p] = C[2];
        }
      }
      // the scene's glyphs, where a whole cell is one thing
      for (let r = 0; r < rows; r++) {
        const a = 2 * r * cols, b = a + cols;
        for (let c = 0; c < cols; c++) {
          const sa = srcH[2 * r], sb = srcH[2 * r + 1], i = r * cols + c;
          if (fKind[sb * cols + srcC[c]] !== LAKE && 2 * r + 1 < shore + 1) {
            if (sa === sb - 1 || sa === sb) { const j = (sb >> 1) * cols + srcC[c]; if (fGlyph[j]) put(c, r, fGlyph[j], fInk[j]); }
            continue;
          }
          const wa = wave[a + c], wb = wave[b + c];
          if (wa === 9 && wb === 9) { // tufts and flowers on the island
            const g = hash(c * 3 + 1, r + 900);
            if (g < 0.22) put(c, r, g < 0.12 ? QUOTE : g < 0.17 ? COMMA : STAR, g < 0.17 ? inkOf(tint(GRASS_S, 0.15, C)) : inkOf(g < 0.19 ? GOLD : g < 0.205 ? WHITE : tint(BLOOM_S, 0.7, C)));
            continue;
          }
          if (wa === 9 || wb === 9) continue;
          const lift = (wa + wb) / 2;
          C[0] = (RC[b + c] + RC[a + c]) / 2; C[1] = (GC[b + c] + GC[a + c]) / 2; C[2] = (BC[b + c] + BC[a + c]) / 2;
          if (Math.abs(Xc[c] - sunX) < 0.012 + (Yh[b] - HZ) * 0.12 && hash(c, r * 31 + beat) < 0.25) put(c, r, hash(c, r + beat) < 0.4 ? STAR : HIGH, inkOf(WHITE));
          else if (lift > 0.35 && soft(c * 1.6, r * 1.3 + Math.floor(t * 2)) > 0.66) put(c, r, WAVE, inkOf(blend(C, WHITE, 0.35)));
          else if (wFoot[b] > 0.012 && hash(c * 7 + beat, r) < 0.03) put(c, r, DASH, inkOf(blend(C, WHITE, 0.3)));
        }
      }
    }

    // A petal: one half cell of pale pink (two on a very fine grid), or a
    // tumbling mark, or a whole blossom.
    const big = FH > 180;
    function drawPetals(s, front) {
      for (const p of petals) {
        if (s <= p.t0) break;
        if (p.front !== front) continue;
        fly(p, s);
        const c = Math.floor(sx(spot[0])), h = Math.floor(sy(spot[1]));
        if (c < 0 || c >= cols || h < 0 || h >= H2) continue;
        tint(BLOOM_S, front ? p.tone : p.tone - 0.15, C);
        if (p.mark || p.whole) { put(c, h >> 1, (p.whole ? WHOLE : PETAL)[((s - p.t0) * 4 + p.phase) & 3], inkOf(p.whole ? tint(BLOOM_S, p.tone - 0.15, C) : C), p.whole ? 1 : 0); continue; }
        const i = h * cols + c;
        RC[i] = C[0]; GC[i] = C[1]; BC[i] = C[2];
        if (big) { const j = (h ^ 1) * cols + c; RC[j] = C[0]; GC[j] = C[1]; BC[j] = C[2]; }
      }
    }

    // In the gale more petals pour in from beyond the left, streaming right,
    // each row at its own speed, thicker in the gusts.
    function drawGale(s) {
      const k = smooth(T.gust, T.hand + 0.4, s);
      if (k <= 0) return;
      const blown = carried(s);
      for (let r = 0; r < rows; r++) {
        const speed = 0.8 + 0.5 * hash(r, 11);
        for (let c = 0; c < cols; c++) {
          const x = Xc[c], gusts = smooth(0.4, 0.75, soft((x - blown * 0.8) * 1.6, Yh[2 * r] * 4 + 20)), slot = Math.floor((x - blown * speed) * FW * 0.6), g = hash(slot, r + 4096);
          if (g > k * 0.2 * gusts || Math.floor((x - 1 / FW - blown * speed) * FW * 0.6) === slot) continue; // one petal to a slot, in its first column
          tint(BLOOM_S, 0.7 + 0.28 * hash(slot, r), C);
          if (g < k * 0.07) { put(c, r, g < k * 0.02 ? WHOLE[slot & 3] : PETAL[(slot + Math.floor(s * 6)) & 3], inkOf(C)); continue; }
          const i = (2 * r + (g * 1000 & 1)) * cols + c;
          RC[i] = C[0]; GC[i] = C[1]; BC[i] = C[2];
        }
      }
    }

    // The last band of petals: it blows in from beyond the left of the frame,
    // its front bowed forward, petals racing ahead of it. Under its leading
    // edge the picture is dragged along to the right; behind it the petals
    // close up solid and the picture is gone; then they thin out, and what is
    // left behind them is the page.
    const DEEP = 0.8, yMid = (Yh[0] + Yh[H2 - 1]) / 2, yHalf = (Yh[H2 - 1] - Yh[0]) / 2;
    const qs = new Float32Array(N); // how far behind the front edge each half cell is
    const PALE = Array.from({ length: 6 }, (_, i) => inkOf(tint(BLOOM_S, 0.62 + i * 0.07, C)));
    function drawHandover(s) {
      const since = s - T.hand, front = lerp(Xc[0] - 0.05, Xc[cols - 1] + DEEP + 0.25, since / (T.end - T.hand));
      for (let h = 0; h < H2; h++) {
        const y = Yh[h], edge = front - 0.22 * ((y - yMid) / yHalf) ** 2, speed = 0.7 + 0.5 * hash(h, 3);
        for (let c = cols - 1; c >= 0; c--) { // right to left, so the picture can be dragged from cells not yet touched
          const p = h * cols + c, q0 = edge - Xc[c];
          if (q0 < -0.06) { qs[p] = -1; continue; }
          if (q0 > DEEP + 0.06) { qs[p] = q0; paint[p] = 0; continue; }
          const q = (qs[p] = q0 + 0.12 * (soft(Xc[c] * 5 - s * 2, y * 6) - 0.5));
          if (q <= 0) continue;
          if (q > 0.26) paint[p] = 0;
          else if (q > 0.04) { const from = c - Math.round((q - 0.04) ** 2 * FW * 1.6); if (from >= 0) paint[p] = paint[h * cols + from]; }
          const dense = smooth(0, 0.14, q) * (1 - smooth(0.42, DEEP, q)), g = hash(Math.floor((Xc[c] - speed * since) * FW), h + 777);
          if (g < dense * 0.45) paint[p] = PALE[(g * 97) % 6 | 0];
        }
      }
      for (let r = 0; r < rows; r++) {
        const speed = 0.9 + 0.6 * hash(r, 5);
        for (let c = cols - 1; c >= 0; c--) {
          const i = r * cols + c, q = qs[(2 * r + 1) * cols + c];
          if (q <= 0) continue;
          if (q > 0.26) glyph[i] = 32;
          else if (q > 0.04) { const from = c - Math.round((q - 0.04) ** 2 * FW * 1.6); if (from >= 0) { glyph[i] = glyph[i - c + from]; ink[i] = ink[i - c + from]; bold[i] = bold[i - c + from]; } }
          const cover = smooth(0.08, 0.24, q) * (1 - smooth(0.36, 0.62, q));
          wash[i] = cover > 0.04 ? FLOOD + Math.max(1, Math.min(FL, Math.round(cover * FL))) : 0;
          const dense = smooth(0, 0.14, q) * (1 - smooth(0.42, DEEP, q)), slot = Math.floor((Xc[c] - speed * since) * FW * 0.8), g = hash(slot, r + 999);
          if (g < dense * 0.4) put(c, r, g < 0.12 ? WHOLE[slot & 3] : PETAL[(slot + Math.floor(s * 6)) & 3], PALE[((slot % 6) + 6) % 6], g < 0.06 ? 1 : 0);
        }
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint, wash,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0); wash.fill(0);
        if (!(t < LENGTH)) return this; // over: nothing is left on the page
        const s = Math.max(0, t) * SPEED, g = growth(s), cz = dolly(s); // s: where that is in the story
        K = 1 / (1 - cz);
        tA.fill(0); tGlyph.fill(32); owner.fill(-1);
        pose(g, s, t); drawWood(g); drawClumps(s, t);
        drawScene(s, t, cz, DF / (DF - cz));
        drawPetals(s, false);
        for (let p = 0; p < N; p++) if (tA[p]) { RC[p] = tR[p]; GC[p] = tG[p]; BC[p] = tB[p]; }
        for (let r = 0, i = 0; r < rows; r++) for (let c = 0, a = 2 * r * cols; c < cols; c++, i++, a++) {
          if (tGlyph[i] > 32) { glyph[i] = tGlyph[i]; ink[i] = tInk[i]; bold[i] = tBold[i]; }
          else if (tA[a] || tA[a + cols]) glyph[i] = 32; // the tree hides the scene's glyphs behind it
        }
        drawPetals(s, true);
        drawGale(s);
        for (let p = 0; p < N; p++) { // every half cell onto the palette
          const o = dither[p] * 14;
          paint[p] = colourOf(RC[p] + o, GC[p] + o, BC[p] + o);
        }
        if (s > T.hand) drawHandover(s);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` grows a
  // different tree (and changes the clouds and the petals' flight);
  // `freezeAt` holds one moment (in seconds) on screen instead of playing.
  // Reduced motion holds the tree in full bloom as the breeze takes its first petals.
  const film = { length: LENGTH, still: 6.4 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
