/*
 * Ripples under the moon: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="moon-ripples.js"></script>
 *   <script>MoonRipples.play().then(showThePage);</script>
 *
 * A black ink-wash painting on white paper. An enormous white moon with three
 * birds gliding across it, misty peaks below it, a two-storey temple on a
 * rocky outcrop with a waterfall dropping from beneath it into a still white
 * lake. On a small dark rock in the lake a swordsman sits cross-legged with
 * their back to us, their hair in a round bun and a sheathed sword beside them,
 * and their reflection hangs upside down below the rock. Each breath out sends
 * thin rings across the water; the camera starts a slow push toward their
 * back. Then a deeper breath, and one strong ring crosses the whole lake,
 * rippling every reflection, their own breaking apart and re-forming. The
 * gentle rings come back, the birds reach the moon's left edge, and the mist
 * drifting over the lake thickens and carries the painting away to the
 * right, the moon and the swordsman last, to show the page. Five seconds
 * (LENGTH, below).
 *
 * The painting is laid out in its own units, heights of the reference
 * picture, and seen through a camera. A screen with room for it shows the
 * whole tall picture; a shorter one shows a band round the lake, from above
 * the temple's roof to the foot of their reflection, with the world carried on
 * at the sides and the moon brought down beside the temple. Each layer is
 * painted once, at rest, at its own distance; the push enlarges each about
 * their back by as much as its distance allows, so near things grow faster
 * than far ones. What moves is drawn over that in closed form, so render(t)
 * is a pure function of time.
 */
const MoonRipples = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the description's seconds.
  const T = {
    lock: 2.0,   // the camera has held the source's framing; now it starts to push in
    deep: 4.55,  // the swordsman begins the deeper breath (the description's 5.0, begun sooner so that it has time to show)
    strong: 5.5, // the swordsman breathes out, and the strong ring forms at the rock
    shore: 8.5,  // it reaches the rocks under the temple and both edges, and the lake stills
    mist: 9.6,   // the mist starts to thicken, and a bank of it sweeps in from the left
    clip: 10.0,  // the description's last moment
    thin: 10.15, // behind the bank, the mist starts to thin to the page
    end: 11.3,   // the mist has carried the painting away
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // When the swordsman breathes out, in story seconds, and how deeply. Each breath out
  // sends rings from their rock. The first is under way before the film opens,
  // so that rings already surround the rock in the first frame; the last
  // sends a last ring as the mist closes in.
  const BREATHS = [[-1.1, 1], [2.5, 1], [T.strong, 2], [8.45, 1], [9.95, 1]];

  // Ambient motion runs on screen time, so it stays as gentle as described.
  const DRIFT = 0.024; // painting heights a second the mist drifts to the right
  const FLOW = 7;      // rows a second the waterfall's streaks fall
  const SWAY = 0.3;    // sways a second of the branches
  const FLEX = 0.4;    // slow beats a second of the gliding birds' wings

  // Colours: neutral greys from ink to the white of the moon, and the paper
  // thinning away at the end, in six see-through steps (THIN + 1, the
  // thickest, to THIN + 6). `swatch` adds a run and gives the first's index.
  const INK = ['#000000']; // 0 is never drawn: it means nothing there
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const NL = 48;
  const GREY = swatch(...Array.from({ length: NL }, (_, i) => '#' + Math.round(14 + (241 * i) / (NL - 1)).toString(16).padStart(2, '0').repeat(3)));
  const PAPER = 0.94; // the paper, the lake and the mist: only the moon is brighter
  const PV = Math.round(14 + 241 * PAPER);
  const THIN = swatch(...[0.84, 0.68, 0.52, 0.38, 0.24, 0.12].map((a) => `rgba(${PV},${PV},${PV},${a})`)) - 1;
  const tone = (L, th = 0.5) => GREY + Math.max(0, Math.min(NL - 1, Math.floor(L * (NL - 1) + th)));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, COLON, BANG, OPEN, CLOSE, VEE] = code("|/\\_-'`,.~:!()v");
  const LEAF = code("*'`\".,*");

  // A line too thin to fill cells, drawn in slashes, bars and dashes chosen by
  // where it crosses each cell, as the plum blossom draws its twigs. Columns
  // and rows; put(c, r, glyph) sets each character.
  function line(c0, r0, c1, r1, put) {
    const dc = c1 - c0, dr = r1 - r0, wide = Math.abs(dc), high = Math.abs(dr), rising = dc * dr < 0;
    if (wide <= high * 1.3) { // steep: one glyph per row
      const lo = Math.min(r0, r1), hi = Math.max(r0, r1);
      for (let r = Math.floor(lo); r < hi; r++) {
        const ya = Math.max(lo, r), yb = Math.min(hi, r + 1), part = yb - ya;
        if (part < 0.25) continue;
        const ca = c0 + (dc * (ya - r0)) / dr, cb = c0 + (dc * (yb - r0)) / dr;
        const stub = part < 0.6 ? ((ya + yb) / 2 - r > 0.5 ? (rising ? COMMA : DOT) : HIGH) : 0;
        put(Math.floor((ca + cb) / 2), r, stub || (Math.floor(ca) === Math.floor(cb) ? BAR : rising ? SLASH : BACK));
      }
      return;
    }
    flat(Math.min(c0, c1), Math.max(c0, c1), (c) => r0 + (dr * (c - c0)) / dc, put);
  }
  // A shallow line or curve, one glyph to the column, at row rowAt(c): in
  // half-row steps, __ on a row's edge and -- through its middle, with a tick
  // where it steps up or down, so that a whole curve keeps one steady line.
  function flat(c0, c1, rowAt, put) {
    const level = (c) => Math.round(rowAt(Math.min(c1, Math.max(c0, c + 0.5))) * 2); // twice the row it is on: even is a row edge, odd a row middle
    for (let c = Math.floor(c0); c < c1; c++) {
      if (Math.min(c1, c + 1) - Math.max(c0, c) < 0.35) continue;
      const q = level(c);
      if (q % 2 === 0) { put(c, q / 2 - 1, LOW); continue; }
      const left = level(c - 1), right = level(c + 1);
      put(c, (q - 1) / 2, left < q ? TICK : right < q ? HIGH : left > q ? COMMA : right > q ? DOT : DASH);
    }
  }
  const shape = (poly) => { // a test of whether (x, y) is inside the polygon, quick to say no outside its bounds
    const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), foot = Math.max(...ys);
    return (x, y) => {
      if (x < left || x > right || y < top || y > foot) return false;
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
  };
  const pulse = (x, rise, fall) => (x <= 0 ? 0 : (1 - Math.exp(-x / rise)) * Math.exp(-x / fall)); // up quickly from 0, then dying away

  // ----- The painting, in its own units: heights of the reference picture,
  // x to the right and y down from its top left corner.
  const XC = 0.2326;         // the swordsman's middle: every screen is centred on it
  const BAND = 0.585;        // how much of the painting's height a short screen shows,
  const BAND_TOP = 0.39;     // from just above the temple's roof
  const BAND_FOOT = 0.975;   // to below the foot of their reflection
  const KEEP_W = 0.42;       // how much of its width a narrow screen keeps
  const HORIZON = 0.62;      // eye level, hidden in the mist behind the far shore
  const SHORE = 0.655;       // the far shore, at the foot of the temple's rocks
  const WATER = 0.828;       // where their rock meets the lake: their reflection hangs from it
  const RING_Y = 0.821;      // the middle of the rings, under them
  const ZR = 1 / (RING_Y - HORIZON); // how far off that is, in heights of the eye above the water (the lens is one painting height long)
  const AIM = [XC, 0.765];   // the middle of their back, which the camera pushes toward
  const PUSH = 1 / 6;        // how far the camera comes, as a share of its distance from them: they end 1 / (1 - 1/6) = 1.2 times their size
  const MOON = [0.2226, 0.159, 0.143]; // middle and radius
  const MOON_BAND = 0.72;    // the moon of a short screen, as a share of a tall one's
  // The three birds: where each starts and where it is at ARRIVE, in the moon's radii from its middle.
  const BIRDS = [[0.42, -0.2, -0.98, -0.1], [0.7, -0.08, -0.8, 0.04], [0.99, -0.26, -0.66, -0.2]];
  const ARRIVE = 9;          // story seconds: they have reached the moon's left edge
  const SPAN = 0.245;        // a bird's wingspan, in the moon's radii
  const FLOCK = [[-0.87, 1.0], [-0.78, 1.06], [-0.66, 0.97], [-0.55, 1.08], [-0.42, 1.01]]; // far, small birds lower down on the left

  // The rings. A ring forms R0 from the middle of the rock (just beyond its
  // edge), in heights of the eye above the water, and an ordinary one spreads
  // GENTLE a story second for LIFE, by when it is about three rock-widths
  // across. Each breath out sends a train of three. The strong ring's far
  // side climbs the screen at an even pace from the rock to the far shore.
  const R0 = 0.42, GENTLE = 0.34, LIFE = 2.5, FORM = 0.08;
  const TRAIN = [[0, 1], [0.42, 0.65], [0.84, 0.4]]; // [story seconds behind the first, strength]
  const Y_FORM = HORIZON + 1 / (ZR + R0), Y_END = SHORE + 0.003;
  const S0 = T.strong + FORM;
  const strongRho = (u) => 1 / (lerp(Y_FORM, Y_END, u) - HORIZON) - ZR;
  const crossing = (d) => S0 + clamp01((HORIZON + 1 / (ZR + Math.max(R0, d)) - Y_FORM) / (Y_END - Y_FORM)) * (T.shore - S0); // when the strong ring passes a point d from the rock

  // The swordsman, traced from the reference in its pixels: 1595 to a
  // painting height, the foot of their rock (SEAT) at (XC, WATER).
  const SRC = 1595, SEAT = [372, 1321];
  const ROBE = [[356, 1160], [344, 1164], [334, 1170], [327, 1180], [324, 1194], [323, 1210], [319, 1228], [315, 1244], [314, 1256], [320, 1266], [346, 1263], [400, 1263], [427, 1265], [434, 1258], [432, 1244], [427, 1228], [422, 1210], [420, 1194], [417, 1180], [410, 1170], [400, 1164], [388, 1160]];
  const SASH = [[344, 1227], [403, 1225], [404, 1251], [345, 1253]];
  const LEGS = [[320, 1259], [302, 1265], [292, 1276], [297, 1287], [322, 1291], [372, 1292], [424, 1291], [451, 1287], [456, 1277], [448, 1265], [431, 1258]];
  const ROCK = [[262, 1306], [276, 1295], [300, 1288], [340, 1286], [400, 1286], [446, 1285], [471, 1291], [487, 1301], [483, 1312], [470, 1319], [372, 1323], [290, 1321], [268, 1315]];
  const BUN = [372, 1109, 10], HEAD = [373, 1137, 19, 20], NAPE = [1150, 1166]; // the bun and the back of their head; their hair comes down to their collar
  const SWORD = [[246, 1176], [314, 1250]], GUARD = [303, 1239, 6.5];
  const CHEST = 1226; // the top of their sash: above it they rise with each breath,
  const RAMP = 40;    // their chest stretching over this many pixels so that nothing folds over, and all above it rising whole
  const SQUASH = 0.76; // their reflection is shorter than they are, as the reference paints it
  // Ink lines in the figure: [lightness, heavy, points]. The outline of their robe,
  // the inner edges of their sleeves, their collar, the folds over their knees.
  const LINES = [
    [0.12, 1, [[352, 1162], [337, 1169], [328, 1180], [324, 1196], [321, 1214], [316, 1236], [315, 1258]]],
    [0.12, 1, [[392, 1162], [407, 1169], [416, 1180], [420, 1196], [424, 1214], [430, 1236], [431, 1258]]],
    [0.3, 0, [[336, 1196], [340, 1218], [344, 1240], [346, 1262]]],
    [0.3, 0, [[410, 1196], [406, 1218], [402, 1240], [400, 1262]]],
    [0.35, 0, [[352, 1163], [372, 1172], [392, 1163]]],
    [0.25, 0, [[300, 1278], [334, 1284], [366, 1288]]],
    [0.25, 0, [[448, 1278], [412, 1284], [380, 1288]]],
  ];

  // The temple's middle, and its outcrops: [left, right, top of the hump, x of the hump].
  const TX = 0.238;
  const OUTCROPS = [[0.068, 0.216, 0.538, 0.152], [0.252, 0.402, 0.555, 0.322]];
  const FALLS = [0.212, 0.262, 0.568, SHORE - 0.004]; // the waterfall: left, right, top, foot
  // Peaks behind the temple: [crest x, crest y, spread left, spread right, ink, where it is lost in mist].
  const PEAKS = [
    [0.03, 0.12, 0.3, 0.35, 0.8, 0.36], [0.075, 0.185, 0.4, 0.3, 0.8, 0.4],
    [0.158, 0.214, 0.42, 0.36, 0.78, 0.46], [0.278, 0.236, 0.32, 0.4, 0.78, 0.47], [0.224, 0.167, 0.24, 0.26, 0.72, 0.47],
    [0.191, 0.268, 0.3, 0.28, 0.74, 0.5], [0.12, 0.33, 0.4, 0.34, 0.76, 0.56], [0.235, 0.352, 0.3, 0.32, 0.72, 0.58], [0.3, 0.338, 0.3, 0.36, 0.74, 0.58],
  ];
  // Trees reaching in from the edges of the screen, in the reference as it
  // frames them: [side (-1 the left edge, 1 the right), height of the root on
  // a tall screen, and on a short one (as a share of its height), branches as
  // [width, points inward from the root], foliage as [inward, down, radius]].
  const EDGE_TREES = [
    [-1, 0.115, 0.06, [[0.012, [[0, 0], [0.04, -0.004], [0.08, 0.004], [0.115, 0.016], [0.14, 0.036]]], [0.004, [[0.06, -0.002], [0.09, -0.02], [0.12, -0.026]]], [0.003, [[0.1, 0.01], [0.118, 0.035], [0.122, 0.055]]]],
      [[0.015, -0.03, 0.032], [0.048, -0.016, 0.028], [0.03, 0.016, 0.022], [0.078, -0.012, 0.022], [0.105, 0.004, 0.017], [0.126, 0.026, 0.014]]],
    [-1, 0.335, 0.27, [[0.011, [[0, 0], [0.05, 0.012], [0.1, 0.016], [0.15, 0.03], [0.2, 0.04], [0.225, 0.052]]], [0.003, [[0.12, 0.02], [0.14, 0.0], [0.17, -0.008]]]],
      [[0.02, -0.022, 0.03], [0.058, -0.006, 0.03], [0.1, 0.0, 0.025], [0.035, 0.026, 0.022], [0.14, 0.014, 0.02], [0.18, 0.03, 0.014]]],
    [-1, 0.47, 0.47, [[0.01, [[0, 0], [0.04, -0.005], [0.08, 0.0], [0.115, 0.012]]], [0.003, [[0.09, 0.004], [0.11, 0.03], [0.13, 0.045]]]],
      [[0.015, -0.018, 0.028], [0.05, -0.014, 0.026], [0.085, -0.008, 0.02], [0.03, 0.016, 0.02]]],
    [-1, 0.6, 0.66, [[0.009, [[0, 0], [0.05, 0.01], [0.1, 0.025], [0.15, 0.04], [0.19, 0.05]]], [0.003, [[0.13, 0.034], [0.15, 0.06], [0.155, 0.08]]]],
      [[0.02, -0.02, 0.025], [0.052, -0.002, 0.02], [0.09, 0.01, 0.018], [0.04, 0.03, 0.016]]],
    [1, 0.19, 0.02, [[0.012, [[0, 0], [0.04, 0.02], [0.08, 0.05], [0.11, 0.07]]], [0.004, [[0.06, 0.035], [0.09, 0.02], [0.12, 0.022]]]],
      [[0.02, -0.03, 0.04], [0.05, 0.01, 0.035], [0.03, 0.07, 0.035], [0.07, 0.11, 0.03], [0.04, 0.15, 0.03], [0.09, 0.06, 0.025], [0.06, 0.18, 0.022]]],
  ];

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const o = Array.from({ length: 12 }, () => R(0, 100)); // where each kind of unevenness starts
    const H2 = rows * 2, N = cols * H2, C = cols * rows, ya = aspect / 2;

    // The camera at rest. A screen with room for about 150 half rows shows the
    // whole height of the painting; a shorter one a band round the lake that
    // keeps the swordsman about 19 half rows tall, and a tiny one less again, from the
    // temple's hall down. A narrow screen keeps KEEP_W across, with more sky
    // above and lake below.
    const want = H2 >= 150 ? 1 : H2 >= 82 ? lerp(BAND, 1, (H2 - 82) / 68) : lerp(0.45, BAND, clamp01((H2 - 40) / 42));
    const PH = Math.min(H2 / want, cols / (KEEP_W * ya)); // half rows to a painting height
    const Hv = H2 / PH, PU = PH * ya, Wv = cols / PU;     // how much of it the screen shows, down and across; columns to a painting height
    const w = clamp01((1 - Hv) / (1 - BAND));             // 0: the whole painting in view, 1: only the band
    const y0 = Hv >= 1 ? (1 - Hv) / 2 : Hv >= BAND ? BAND_TOP * w : BAND_FOOT - Hv, x0 = XC - Wv / 2;
    const X = (c) => x0 + (c + 0.5) / PU, Y = (h) => y0 + (h + 0.5) / PH; // the painting at the middle of column c, half row h
    const toC = (x) => (x - x0) * PU, toH = (y) => (y - y0) * PH;         // and back
    const Fc = toC(AIM[0]), Fh = toH(AIM[1]);                          // what the camera pushes toward, in columns and half rows

    const glyph = new Uint8Array(C), ink = new Uint8Array(C), bold = new Uint8Array(C), paint = new Uint8Array(N);
    const lum = new Float32Array(N), gL = new Float32Array(C); // how light each half cell is this frame, and each character
    const gone = new Uint8Array(N); // the handover: 0 painted, 1 to 6 thinning, 7 gone
    const on = (c, r) => c >= 0 && c < cols && r >= 0 && r < rows;
    const put = (L, heavy = 0) => (c, r, g) => { if (on(c, r)) { const i = r * cols + c; glyph[i] = g; gL[i] = L; bold[i] = heavy; } };
    // The grain of the paper: a fixed threshold for each half cell, for dithering between the greys.
    const thr = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) thr[p] = ((BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16) * 0.6 + 0.4 * hash(c, h + 7);

    // ----- Painted layers. Each holds everything at one distance as the
    // camera sees it at rest: the lightness and cover of every half cell, a
    // character for some cells, and ink lines drawn afresh each frame. rel is
    // how near it is, as a share of their nearness: the push enlarges it about
    // their back by 1 / (1 - push * rel).
    // A reflection in a layer is marked as one (refl), and so is each half row
    // that holds one (wet), so that the rings can unsettle it.
    const layer = (rel) => ({ rel, L: new Float32Array(N), A: new Float32Array(N), refl: new Uint8Array(N), wet: new Uint8Array(H2), mark: new Uint8Array(C), markL: new Float32Array(C), markB: new Uint8Array(C), top: H2, bottom: -1, lines: [] });
    const SKY = layer(0), FAR = layer(0.08), MID = layer(0.174), ISLE = layer(0.42), NEAR = layer(1), EDGE = layer(0.6);
    function dab(Lr, c, h, a, l, mirrored = 0) { // lay paint of lightness l over a half cell, covering it by a
      if (c < 0 || c >= cols || h < 0 || h >= H2 || a <= 0) return;
      const p = h * cols + c, b = Lr.A[p] * (1 - a), sum = a + b;
      Lr.L[p] = (l * a + Lr.L[p] * b) / sum; Lr.A[p] = Math.min(1, sum); Lr.refl[p] = mirrored;
      if (mirrored) Lr.wet[h] = 1;
      if (a > 0.6) Lr.mark[(h >> 1) * cols + c] = 0; // what it covers, it hides
      if (h < Lr.top) Lr.top = h;
      if (h > Lr.bottom) Lr.bottom = h;
    }
    const mark = (Lr, L, heavy = 0) => (c, r, g) => { if (on(c, r)) { const i = r * cols + c; Lr.mark[i] = g; Lr.markL[i] = L; Lr.markB[i] = heavy; } };
    const cellOf = (x, y) => [Math.floor(toC(x)), Math.floor(toH(y) / 2)];
    // Fill a shape standing on the half rows from y1 up to y0: span(y) gives
    // its left and right edges at height y (or nothing), and shade(x, y)
    // sets sh to its lightness and cover there.
    const sh = [0, 0], span = [0, 0];
    function fill(Lr, top, foot, edges, shade, mirrored = 0) {
      for (let h = Math.max(0, Math.floor(toH(top))); h <= Math.min(H2 - 1, toH(foot)); h++) {
        const y = Y(h);
        if (!edges(y)) continue;
        for (let c = Math.max(0, Math.ceil(toC(span[0]) - 0.5)); c <= Math.min(cols - 1, Math.floor(toC(span[1]) - 0.5)); c++) {
          shade(X(c), y);
          dab(Lr, c, h, sh[1], sh[0], mirrored);
        }
      }
    }
    // A dense dab of ink foliage, ragged at its edge, its leaves marked in it.
    function clump(Lr, cx, cy, r, L, sd) {
      if (r * PH < 0.6) return;
      for (let h = Math.max(0, Math.floor(toH(cy - r * 1.3))); h <= Math.min(H2 - 1, toH(cy + r * 1.3)); h++) {
        for (let c = Math.max(0, Math.floor(toC(cx - r * 1.5))); c <= Math.min(cols - 1, toC(cx + r * 1.5)); c++) {
          const x = X(c), y = Y(h), q = 1 - Math.hypot((x - cx) / 1.2, y - cy) / r + 0.5 * (noise(x * 150 + sd, y * 150) - 0.5);
          if (q <= 0) continue;
          dab(Lr, c, h, smooth(0, 0.1, q), L + 0.12 * noise(x * 400 + sd, y * 300));
          if (h & 1 && q > 0.25 && Lr.A[(h - 1) * cols + c] > 0.5 && hash(c, h + sd * 7) < 0.2) mark(Lr, L + 0.24)(c, h >> 1, LEAF[(hash(h, c) * LEAF.length) | 0]);
        }
      }
    }
    // A branch: a run of points with a width, painted where it is thick enough
    // to fill cells and kept as a line to ink each frame.
    function bough(Lr, width, pts, L, sway = null) {
      for (let j = 1; j < pts.length; j++) {
        const [xa, ya0] = pts[j - 1], [xb, yb] = pts[j], wd = width * (1 - (0.55 * j) / pts.length);
        if (wd * PU >= 0.9) for (let k = 0, n = Math.ceil(Math.hypot(xb - xa, yb - ya0) * PH * 2) + 1; k <= n; k++) {
          const x = lerp(xa, xb, k / n), y = lerp(ya0, yb, k / n);
          for (let h = Math.floor(toH(y - wd / 2)); h <= toH(y + wd / 2); h++) for (let c = Math.floor(toC(x - wd / 2)); c <= toC(x + wd / 2); c++) dab(Lr, c, h, 1, L);
        }
      }
      Lr.lines.push({ pts, L: width * PU >= 0.9 ? L + 0.16 : L, heavy: 1, sway });
    }
    // A heap of rock standing up from its foot (the water line): [left, right,
    // top of the hump, x of the hump], pale, darker toward its rim, with ink
    // along its top and a few cracks; and its reflection hanging below it.
    function heap(Lr, [l, r, top, hx], foot, ink, sd, reflect) {
      const height = (x) => {
        const u = x < hx ? (x - l) / (hx - l) : (r - x) / (r - hx);
        return u <= 0 ? -1 : foot - (foot - top) * Math.sqrt(Math.sin((Math.PI / 2) * Math.min(1, u))) * (1 + 0.12 * (noise(x * 60, sd) - 0.5));
      };
      for (let c = Math.max(0, Math.floor(toC(l))); c <= Math.min(cols - 1, toC(r)); c++) {
        const x = X(c), t = height(x);
        if (t < 0) continue;
        for (let h = Math.max(0, Math.floor(toH(t))); h <= Math.min(H2 - 1, toH(foot)); h++) {
          const y = Y(h), d = (y - t) / Math.max(0.004, foot - t), rim = Math.min(x - l, r - x) / (r - l);
          dab(Lr, c, h, 1, ink + 0.2 * smooth(0, 0.6, d) * smooth(0.02, 0.2, rim) + 0.08 * (noise(x * 90 + sd, y * 40) - 0.5) - 0.12 * (1 - smooth(0, 0.12, d)));
        }
        if (reflect) for (let h = Math.max(0, Math.ceil(toH(foot))); h <= Math.min(H2 - 1, toH(2 * foot - t)); h++) { // upside down below its foot, paling and breaking up with depth
          const y = Y(h), d = (y - foot) / Math.max(0.004, foot - t);
          if (hash(c, h + 31) > 1.1 - d) continue;
          dab(Lr, c, h, reflect * (1 - 0.6 * d), ink + 0.25 + 0.15 * d, 1);
        }
      }
      // ink along its top, and cracks down its face
      flat(toC(l) + 0.5, toC(r) - 0.5, (c) => Math.max(0, toH(height(X(c - 0.5)))) / 2 - 0.25, mark(Lr, ink - 0.3, 1));
      for (let k = 0, n = Math.round((r - l) * 20); k < n; k++) {
        const x = lerp(l + 0.01, r - 0.01, (k + R(0, 1)) / n), t = height(x), len = (foot - t) * R(0.25, 0.6);
        if (t < 0) continue;
        line(toC(x), toH(t + 0.006) / 2, toC(x + R(-0.012, 0.012)), toH(t + 0.006 + len) / 2, mark(Lr, ink - 0.16));
      }
    }

    // ----- The sky, which the push does not move: grey cloud round the moon,
    // paling to mist toward the mountains. On a short screen the moon and its
    // birds come down beside the temple, a little smaller, all as one, and on
    // a tiny screen smaller again, to fit above the far shore.
    const mr = Math.min(MOON[2] * lerp(1, MOON_BAND, w), (SHORE - 0.02 - y0) / 2);
    const bandX = lerp(TX, -0.06, clamp01((Wv - 0.45) / 0.3)); // to the left of the temple, if there is room; else above it
    const mx = lerp(MOON[0], bandX, w), my = Math.max(lerp(MOON[1], y0 + mr + 0.012, w), y0 + mr + 0.012);
    const isMoon = new Uint8Array(N);
    const toSky = (x, y) => [MOON[0] + ((x - mx) * MOON[2]) / mr, MOON[1] + ((y - my) * MOON[2]) / mr]; // where a point is in the sky of a tall screen
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const [u, v] = toSky(X(c), Y(h)), d = Math.hypot(u - MOON[0], v - MOON[1]) / MOON[2];
      const cloud = 0.6 * noise(u * 9 + o[0], v * 12) + 0.4 * noise(u * 23 + o[1], v * 29);
      const thick = smooth(0.27, 0.01, v) * (0.55 + 0.45 * smooth(0.2, 0.42, u)); // the cloud gathers at the top, most of all at the top right
      let L = lerp(0.8, PAPER, smooth(0.2, 0.42, v)) + 0.06 * (cloud - 0.5) - 0.34 * thick * smooth(0.3, 0.75, cloud); // a grey sky round the moon, paling into the mist below it
      if (d < 1) L = lerp(1, Math.min(L, 0.86), smooth(0.55, 0.8, cloud) * smooth(0.8, 1, d) * (0.3 + thick)); // the disc, its rim half hidden by cloud here and there
      SKY.L[p] = L; SKY.A[p] = 1; isMoon[p] = d < 1 ? 1 : 0;
    }
    SKY.top = 0; SKY.bottom = H2 - 1;
    for (let n = 0; n < 26; n++) { // ink splatter round the birds
      const a = R(-1.2, 1.1), [c, r] = cellOf(mx + R(0.35, 1.35) * mr * Math.cos(a), my + R(-0.75, 0.25) * mr);
      if (on(c, r)) mark(SKY, 0.12)(c, r, rand() < 0.6 ? DOT : HIGH);
    }

    // ----- The mountains: pale peaks in layers, dark along their crests,
    // lost in mist at their feet; the darker cliff on the right; and a low
    // far bank along the lake's far shore, from edge to edge. A short screen
    // brings them all down into its band a little, as it does the moon, and
    // keeps them below the middle of its moon.
    const lowFar = 0.1 * w;
    const skyLow = (x) => (w > 0 && Math.abs(x - mx) < mr * 1.3 ? my + mr * 0.25 : 0);
    function peak(px, top, wl, wr, ink, foot, sd) {
      top = Math.max(skyLow(px), top + lowFar); foot += lowFar;
      const flank = (y, side) => (side < 0 ? wl : wr) * Math.max(0, y - top) ** 0.8 * (1 + 0.5 * (noise(y * 20, sd + side) - 0.5)) + 0.016 * (noise(y * 60, sd + 3 * side) - 0.5) + 0.003; // how far out its left or right side is, ragged
      fill(FAR, top, foot + 0.02, (y) => { span[0] = px - flank(y, -1); span[1] = px + flank(y, 1); return span[1] > span[0]; }, (x, y) => {
        const across = (x - span[0]) / (span[1] - span[0]), lost = smooth(top + (foot - top) * 0.2, foot, y);
        const streak = noise(x * 60 + sd, y * 7) - 0.5, edge = Math.min(across, 1 - across) * (span[1] - span[0]) * PU;
        sh[0] = lerp(ink + 0.08 * across + 0.1 * streak - 0.14 * smooth(0.03, 0, y - top) - (edge < 1.2 ? 0.14 : 0), PAPER, lost * 0.8);
        sh[1] = 1 - lost * 0.97;
      });
      for (let h = Math.max(0, Math.floor(toH(top))) | 1; h <= Math.min(H2 - 1, toH(lerp(top, foot, 0.3))); h += 2) { // its crest inked, down the top of its flanks
        const y = Y(h), r = h >> 1, l = px - flank(y, -1), e = px + flank(y, 1);
        if (e <= l) continue;
        const fade = ink - 0.3 + 0.3 * smooth(top, lerp(top, foot, 0.3), y);
        if (hash(r, sd | 0) < 0.8) mark(FAR, fade)(Math.round(toC(l)), r, SLASH);
        if (hash(r, (sd | 0) + 1) < 0.8) mark(FAR, fade)(Math.round(toC(e)) - 1, r, BACK);
      }
    }
    // A long ridge from xa to xb, its crest at crest(x), inked along it where
    // it runs level enough; a steep face is left to the wash.
    function range(xa, xb, crest, ink, foot, sd) {
      let top = 2, pc = NaN, pr = 0;
      for (let x = xa; x <= xb; x += 0.005) top = Math.min(top, crest(x));
      fill(FAR, top, foot + 0.02, () => { span[0] = xa; span[1] = xb; return true; }, (x, y) => {
        const t = crest(x), lost = smooth(lerp(t, foot, 0.25), foot, y);
        if (y < t) { sh[1] = 0; return; }
        sh[0] = lerp(ink + 0.1 * (noise(x * 60 + sd, y * 6) - 0.5) + 0.08 * smooth(0, 0.08, y - t) - 0.14 * smooth(0.015, 0, y - t), PAPER, lost * 0.8);
        sh[1] = 1 - lost * 0.97;
      });
      for (let x = xa; x <= xb; x += 2 / PU) {
        const cc = toC(x), rr = toH(crest(x)) / 2 - 0.3;
        if (pc === pc && Math.abs(rr - pr) < 1.2) line(pc, pr, cc, rr, mark(FAR, ink - 0.35, 1));
        pc = cc; pr = rr;
      }
    }
    for (const [px, top, wl, wr, ink, foot] of PEAKS) peak(px, top, wl, wr, ink, foot, R(0, 99));
    { // the dark cliff on the right, rising steeply beside the temple and running off past the edge, streaked with falling water
      const sd = o[2], cliff = (x) => lowFar + 0.025 * (noise(x * 25, sd) - 0.5) + 0.01 * (noise(x * 80, sd + 3) - 0.5) + (x < 0.36 ? lerp(0.272, 0.62, smooth(0.355, 0.312, x)) : 0.272 + 0.035 * smooth(0.36, 0.47, x) + 0.1 * smooth(0.5, 0.85, x));
      range(0.3, x0 + Wv + 0.05, cliff, 0.58, 0.64, sd);
      for (let c = Math.max(0, Math.floor(toC(0.33))); c < cols; c++) {
        const x = X(c), t = cliff(x), [, r] = cellOf(x, t);
        if (hash(c, 41) < 0.07) line(c + 0.5, r + 1.5, c + 0.5 + R(-0.6, 0.6), toH(lerp(t, 0.56, R(0.3, 0.7))) / 2, mark(FAR, 0.74));
      }
    }

    range(x0 - 0.05, x0 + Wv + 0.05, (x) => 0.607 + 0.022 * noise(x * 14, o[10]) + 0.008 * noise(x * 50, o[11]), 0.8, SHORE + 0.01, o[10]);

    // ----- The temple, its outcrops and their trees, the waterfall between
    // them, and their faint reflections in the lake: all at the far shore.
    const tFill = (top, foot, half, L) => fill(MID, top, foot, (y) => { const hw = half(y); if (hw <= 0) return false; span[0] = TX - hw; span[1] = TX + hw; return true; }, (x, y) => { sh[0] = L(x, y); sh[1] = 1; });
    const eave = (y0e, lift, hw) => (x) => y0e - lift * smooth(0.5, 1, Math.abs(x - TX) / hw); // an eave, its corners swept up
    const upperEave = eave(0.4585, 0.009, 0.074), lowerEave = eave(0.4975, 0.006, 0.08);
    const tiles = (x, y) => 0.46 + 0.12 * noise(x * 700, y * 30); // the roof tiles, in streaks
    tFill(0.4185, 0.4245, () => 0.034, () => 0.3); // the ridge
    tFill(0.4245, 0.459, (y) => 0.031 + 0.043 * clamp01((y - 0.4245) / 0.034) ** 1.5, (x, y) => (y > upperEave(x) ? -1 : tiles(x, y)));
    tFill(0.4575, 0.4835, () => 0.049, (x, y) => (y > 0.477 ? 0.5 : Math.abs(Math.abs(x - TX) - 0.03) < 0.004 ? 0.45 : 0.7)); // the upper storey: walls between posts, a balcony rail along its foot
    tFill(0.481, 0.4985, (y) => 0.052 + 0.03 * clamp01((y - 0.481) / 0.0165) ** 1.3, (x, y) => (y > lowerEave(x) ? -1 : tiles(x, y)));
    tFill(0.4975, 0.537, () => 0.057, (x, y) => (Math.abs(x - TX) < 0.042 && y > 0.503 ? 0.4 : 0.64)); // the hall: a dark interior between pale walls
    tFill(0.537, 0.567, (y) => 0.03 + 0.02 * clamp01((y - 0.537) / 0.03), () => 0.74); // the base and its steps
    for (let p = 0; p < N; p++) if (MID.L[p] < 0) MID.A[p] = 0; // what an eave's sweep left out
    {
      const ink = mark(MID, 0.1, 1);
      flat(toC(TX - 0.034), toC(TX + 0.034), () => toH(0.4215) / 2, ink);
      for (const x of [TX - 0.036, TX + 0.036]) { const [c, r] = cellOf(x, 0.416); mark(MID, 0.12)(c, r, HIGH); } // its ends, turned up
      flat(toC(TX - 0.074), toC(TX + 0.074), (c) => toH(upperEave(X(c - 0.5))) / 2 - 0.3, ink);
      flat(toC(TX - 0.082), toC(TX + 0.082), (c) => toH(lowerEave(X(c - 0.5))) / 2 - 0.3, ink);
      for (const x of [TX - 0.046, TX - 0.016, TX + 0.016, TX + 0.046]) line(toC(x), toH(0.5) / 2, toC(x), toH(0.536) / 2, mark(MID, 0.2)); // posts
      flat(toC(TX - 0.048), toC(TX + 0.048), () => toH(0.48) / 2, mark(MID, 0.25)); // the balcony rail
      flat(toC(TX - 0.054), toC(TX + 0.054), () => toH(0.519) / 2, mark(MID, 0.28)); // the hall's rail
      for (let y = 0.545; y < 0.565; y += 1 / PH * 2.2) flat(toC(TX - 0.012), toC(TX + 0.012), () => toH(y) / 2, mark(MID, 0.4)); // steps
    }
    fill(MID, FALLS[2] - 0.006, FALLS[3], (y) => { span[0] = FALLS[0] - 0.006; span[1] = FALLS[1] + 0.006; return true; }, (x) => { sh[0] = 0.5 + 0.1 * noise(x * 200, 3); sh[1] = 1; }); // the rock behind the falls
    for (const crop of OUTCROPS) heap(MID, crop, SHORE, 0.5, R(0, 99), 0.45);
    heap(MID, [0.13, 0.19, 0.636, 0.16], SHORE + 0.002, 0.42, R(0, 99), 0.4);
    heap(MID, [0.212, 0.272, 0.64, 0.24], SHORE + 0.002, 0.45, R(0, 99), 0.4);
    // The waterfall, pale between the rocks: flowing streaks are drawn each frame.
    fill(MID, FALLS[2], FALLS[3], (y) => { span[0] = FALLS[0] + 0.004 * Math.sin(y * 80); span[1] = FALLS[1] - 0.003 * Math.sin(y * 70); return true; }, (x, y) => { sh[0] = 0.86 + 0.07 * noise(x * 400, y * 4) - 0.1 * smooth(0.2, 0, Math.min(x - FALLS[0], FALLS[1] - x) / 0.03); sh[1] = 1; });
    // The twisted trees on the rocks beside the temple.
    bough(MID, 0.006, [[0.346, 0.562], [0.339, 0.542], [0.331, 0.527], [0.31, 0.516]], 0.14);
    bough(MID, 0.003, [[0.334, 0.533], [0.355, 0.516], [0.38, 0.514], [0.39, 0.522]], 0.14);
    for (const [x, y, r] of [[0.31, 0.51, 0.017], [0.338, 0.503, 0.02], [0.366, 0.506, 0.016], [0.388, 0.516, 0.011], [0.352, 0.521, 0.011], [0.128, 0.519, 0.013], [0.152, 0.512, 0.015], [0.171, 0.52, 0.011]]) clump(MID, x, y, r, 0.13, R(0, 99));
    bough(MID, 0.003, [[0.14, 0.54], [0.142, 0.528], [0.15, 0.516]], 0.2);

    // ----- The islet on the right, its twisted tree, and its reflection.
    heap(ISLE, [0.305, 0.462, 0.667, 0.39], 0.705, 0.3, R(0, 99), 0.55);
    bough(ISLE, 0.006, [[0.405, 0.69], [0.401, 0.662], [0.395, 0.641], [0.384, 0.626], [0.362, 0.616]], 0.12);
    bough(ISLE, 0.004, [[0.396, 0.645], [0.418, 0.626], [0.44, 0.612], [0.452, 0.6]], 0.12);
    for (const [x, y, r] of [[0.36, 0.608, 0.016], [0.386, 0.6, 0.018], [0.414, 0.598, 0.017], [0.444, 0.594, 0.016], [0.43, 0.617, 0.012]]) clump(ISLE, x, y, r, 0.1, R(0, 99));
    for (let h = Math.max(0, Math.ceil(toH(0.705))); h <= Math.min(H2 - 1, toH(0.78)); h++) for (let c = Math.max(0, Math.floor(toC(0.34))); c <= Math.min(cols - 1, toC(0.46)); c++) { // the tree upside down in the water, faint
      const x = X(c), y = Y(h), m = 2 * 0.705 - y, p = (Math.max(0, Math.min(H2 - 1, Math.floor(toH(m))))) * cols + c;
      if (ISLE.A[p] > 0.5 && !ISLE.refl[p] && m < 0.665 && hash(c, h + 77) < 0.85) dab(ISLE, c, h, 0.5 * (1 - (y - 0.705) / 0.08), 0.5, 1);
    }

    // ----- The dark rock at the lower left, with its bare twigs, held to the
    // screen's left edge; its reflection below it.
    {
      const top = (x) => 0.764 + 0.012 * smooth(x0 + 0.01, x0 + 0.045, x) + 0.05 * smooth(x0 + 0.05, x0 + 0.11, x) + 0.008 * (noise(x * 70, o[3]) - 0.5);
      fill(NEAR, 0.75, WATER + 0.002, (y) => { span[0] = x0 - 0.01; span[1] = x0 + 0.112 - 0.04 * smooth(WATER, 0.77, y); return true; }, (x, y) => {
        const t = top(x);
        sh[1] = y < t ? 0 : 1; sh[0] = 0.16 + 0.14 * smooth(0.003, 0.03, y - t) * (noise(x * 120, y * 60 + o[4]) > 0.55 ? 1 : 0.3) - 0.06 * smooth(0.012, 0, y - t);
      });
      for (let h = Math.max(0, Math.ceil(toH(WATER))); h <= Math.min(H2 - 1, toH(WATER + 0.05)); h++) for (let c = 0; c <= Math.min(cols - 1, toC(x0 + 0.1)); c++) {
        const y = Y(h), d = (y - WATER) / 0.05;
        if (2 * WATER - y > top(X(c)) && hash(c, h + 13) < 1.05 - d) dab(NEAR, c, h, 0.6 * (1 - d), 0.42 + 0.2 * d, 1);
      }
      flat(toC(x0), toC(x0 + 0.1), (c) => toH(top(X(c - 0.5))) / 2 - 0.3, mark(NEAR, 0.08, 1));
      for (const pts of [[[0.03, 0.77], [0.034, 0.735], [0.04, 0.7], [0.036, 0.68]], [[0.045, 0.772], [0.06, 0.742], [0.08, 0.712], [0.094, 0.69]], [[0.06, 0.778], [0.085, 0.756], [0.112, 0.742]], [[0.016, 0.768], [0.012, 0.722], [0.02, 0.69]], [[0.07, 0.745], [0.072, 0.712]], [[0.02, 0.74], [0.004, 0.71]]])
        NEAR.lines.push({ pts: pts.map(([x, y]) => [x0 + x, y]), L: 0.3, heavy: 0, sway: null });
    }

    // ----- The trees reaching in from the edges: dense ink foliage on
    // gnarled branches, splattered round about. On a short screen they are
    // spread down its height and a little smaller.
    EDGE_TREES.forEach(([side, yTall, fShort, boughs, leaves], k) => {
      const size = lerp(1, 0.75, w), rx = side < 0 ? x0 : x0 + Wv, ry = lerp(yTall, y0 + fShort * Hv, w), sd = R(0, 99);
      const at = ([dx, dy]) => [rx - side * dx * size, ry + dy * size];
      for (const [width, pts] of boughs) bough(EDGE, width * size, pts.map(at), 0.08, { rx, ry, phase: k * 1.7 });
      for (const [dx, dy, r] of leaves) { const [x, y] = at([dx, dy]); clump(EDGE, x, y, r * size, 0.07, sd + dx * 50); }
      for (let n = 0; n < 14; n++) { // splatter
        const [x, y] = at([R(0, 0.2), R(-0.05, 0.08)]), [c, r] = cellOf(x, y);
        if (on(c, r)) { dab(EDGE, c, 2 * r + (rand() < 0.5 ? 0 : 1), 0.8, 0.12); mark(EDGE, 0.1)(c, r, rand() < 0.5 ? DOT : rand() < 0.5 ? HIGH : COMMA); }
      }
    });

    // ----- The lake: white near the far shore, a little greyer toward us.
    // Each half row of it is a line across the water at its own distance, so
    // the push enlarges each by its own amount; it is painted at rest here.
    const lakeL = new Float32Array(N), shoreH = new Float32Array(cols);
    for (let c = 0; c < cols; c++) shoreH[c] = toH(SHORE + 0.004 * (noise(X(c) * 40, o[5]) - 0.5));
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = X(c), y = Y(h);
      lakeL[p] = 0.935 - 0.12 * smooth(SHORE + 0.02, 1.02, y) + 0.025 * (noise(x * 8 + o[6], y * 60) - 0.5) * smooth(SHORE, SHORE + 0.1, y);
    }
    // How far across the water from their rock each half cell is, at rest, in
    // heights of the eye above the water; and so when the strong ring passes it.
    // The strong ring stirs the water less as it goes (wake).
    const passes = new Float32Array(N), far = new Float32Array(N), wake = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) {
      const y = Y(h), Z = y > HORIZON + 0.002 ? 1 / (y - HORIZON) : 1e4;
      for (let c = 0; c < cols; c++, p++) {
        const d = Math.hypot((X(c) - XC) * Z, Z - ZR);
        far[p] = d; passes[p] = crossing(d); wake[p] = 0.95 * lerp(1, 0.5, clamp01((passes[p] - S0) / (T.shore - S0)));
      }
    }

    // ----- The mist, drifting right: banks over the mountains, a thicker one
    // round the foot of the temple and the far shore, wisps across the lake.
    // Painted once, wider than the screen by as far as it drifts.
    const MS = Math.ceil(DRIFT * LENGTH * PU) + 2, mistW = cols + MS, mist = new Float32Array(mistW * H2);
    for (let h = 0; h < H2; h++) {
      const y = Y(h);
      const bank = 0.5 * Math.exp(-(((y - 0.31) / 0.05) ** 2)) + 0.55 * Math.exp(-(((y - 0.45) / 0.06) ** 2)) + 0.7 * Math.exp(-(((y - 0.63) / 0.03) ** 2)) + 0.4 * Math.exp(-(((y - 0.69) / 0.03) ** 2)) + 0.14 * smooth(0.72, 0.95, y);
      for (let j = 0; j < mistW; j++) {
        const x = x0 + (j - MS + 0.5) / PU, n = 0.65 * noise(x * 6 + o[7], y * 26) + 0.35 * noise(x * 17 + o[8], y * 60);
        mist[h * mistW + j] = Math.min(0.78, bank * smooth(0.32, 0.72, n) * 1.4);
      }
    }

    // ----- What changes each frame.
    const mc = new Int32Array(cols), mh = new Int32Array(H2);
    const dry = new Uint8Array(N); // 1 where something stands in front of the water: the rings keep off it
    const kOf = (rel, lam) => 1 / (1 - lam * rel);
    let tNow = 0;
    // Lay a painted layer as the camera now sees it: each half cell takes the
    // one at rest it now shows. Its reflections shift sideways, row by row,
    // as rings pass through them (shift(p, h) gives how far, in columns).
    function lay(Lr, lam, shift = null) {
      const k = kOf(Lr.rel, lam);
      for (let c = 0; c < cols; c++) mc[c] = Math.max(0, Math.min(cols - 1, Math.floor(Fc + (c + 0.5 - Fc) / k)));
      for (let h = 0; h < H2; h++) mh[h] = Math.floor(Fh + (h + 0.5 - Fh) / k);
      for (let h = 0; h < H2; h++) {
        const hs = mh[h];
        if (hs < Lr.top || hs > Lr.bottom) continue;
        const wavy = shift && Lr.wet[hs];
        for (let c = 0, q = h * cols; c < cols; c++, q++) {
          let p = hs * cols + mc[c];
          if (wavy) {
            const d = shift(p, hs), ps = hs * cols + Math.max(0, Math.min(cols - 1, mc[c] - d));
            if (d && Lr.refl[ps]) p = ps;
            else if (d && Lr.refl[p]) continue;
          }
          const a = Lr.A[p];
          if (a <= 0) continue;
          lum[q] += (Lr.L[p] - lum[q]) * a;
          if (a > 0.5 && !Lr.refl[p]) dry[q] = 1;
        }
      }
      for (let r = 0, i = 0; r < rows; r++) { // its characters, and none where it covers a cell
        const ht = mh[2 * r], hb = mh[2 * r + 1], rr = Math.floor((Fh + (2 * r + 1 - Fh) / k) / 2);
        for (let c = 0; c < cols; c++, i++) {
          if (rr < 0 || rr >= rows) continue;
          const j = rr * cols + mc[c];
          if (Lr.mark[j]) { glyph[i] = Lr.mark[j]; gL[i] = Lr.markL[j]; bold[i] = Lr.markB[j]; }
          else if (ht >= 0 && hb < H2 && Lr.A[ht * cols + mc[c]] > 0.5 && Lr.A[hb * cols + mc[c]] > 0.5) glyph[i] = 32;
        }
      }
      for (const { pts, L, heavy, sway } of Lr.lines) { // its ink lines; the branches at the edges sway about their roots
        const a = sway ? 0.012 * Math.sin(2 * Math.PI * SWAY * tNow + sway.phase) : 0, ca = Math.cos(a), sa = Math.sin(a);
        let pc = 0, pr = 0;
        for (let j = 0; j < pts.length; j++) {
          let [x, y] = pts[j];
          if (sway) { const dx = x - sway.rx, dy = y - sway.ry; x = sway.rx + dx * ca - dy * sa; y = sway.ry + dx * sa + dy * ca; }
          const cc = Fc + (toC(x) - Fc) * k, rr = (Fh + (toH(y) - Fh) * k) / 2;
          if (j) line(pc, pr, cc, rr, put(L, heavy));
          pc = cc; pr = rr;
        }
      }
    }
    // The mist between the layers: blend the half rows from y1 to y2 toward
    // the paper, and fade the characters in them.
    function mistOver(y1, y2, t) {
      const off = Math.min(MS - 1, Math.floor(DRIFT * t * PU));
      const h0 = Math.max(0, Math.floor(toH(y1))), h1 = Math.min(H2, Math.ceil(toH(y2)));
      for (let h = h0; h < h1; h++) for (let c = 0, q = h * cols; c < cols; c++, q++) {
        const a = mist[h * mistW + c + MS - off];
        if (a <= 0.01) continue;
        lum[q] += (PAPER - lum[q]) * a;
        if (h & 1) { const i = (h >> 1) * cols + c; gL[i] += (PAPER - gL[i]) * a; if (a > 0.6) glyph[i] = 32; }
      }
    }
    // The lake, as the camera now sees it: each half row on screen is a line
    // across the water, found from the push in closed form.
    function lake(lam) {
      const a = AIM[1] - HORIZON, D = RING_Y - HORIZON;
      for (let h = 0; h < H2; h++) {
        const v = Y(h) - AIM[1], y = AIM[1] + (v * (1 - (lam * a) / D)) / (1 + (v * lam) / D); // the line at rest that this half row now shows
        if (y <= HORIZON) continue;
        const k = kOf((y - HORIZON) / D, lam), hs = Math.min(H2 - 1, Math.floor(toH(y)));
        if (hs < 0) continue;
        for (let c = 0, q = h * cols; c < cols; c++, q++) {
          const cs = Math.max(0, Math.min(cols - 1, Math.floor(Fc + (c + 0.5 - Fc) / k)));
          if (hs + 0.5 < shoreH[cs]) continue;
          lum[q] = lakeL[hs * cols + cs]; dry[q] = 0;
          if (h & 1) glyph[(h >> 1) * cols + c] = 32;
        }
      }
    }
    // The gentle rings on the water at story time s, found once a frame:
    // crest holds the radius and the strength of each in turn.
    const crest = new Float32Array(2 * BREATHS.length * TRAIN.length);
    let crests = 0;
    function gentleAt(s) {
      crests = 0;
      for (const [out, deep] of BREATHS) {
        if (deep > 1) continue;
        for (const [lag, str] of TRAIN) {
          const age = s - out - FORM - lag;
          if (age > 0 && age <= LIFE) { crest[crests++] = R0 + GENTLE * age; crest[crests++] = 0.35 * str; }
        }
      }
    }
    // How unsettled the water is at rest half cell p at story time s: the
    // strong ring's wake, and the crests of the gentle rings.
    function unsettled(p, s) {
      let u = pulse(s - passes[p], 0.08, 0.95) * wake[p];
      for (let j = 0; j < crests; j += 2) u = Math.max(u, crest[j + 1] * (1 - Math.abs(far[p] - crest[j]) / 0.16));
      return u;
    }
    const shiftAt = (s) => (p, hs) => { const u = unsettled(p, s); return u < 0.12 ? 0 : Math.round(u * 3.2 * Math.sin(hs * 2.3 + hash(hs, 9) * 6.28 + s * 3)); };

    // Their shoulders, raised by a whole number of half rows: one for an
    // ordinary breath, two for the deep one.
    function lift(s) {
      let v = 0;
      for (const [out, deep] of BREATHS) {
        const drawn = deep > 1 ? out - T.deep : 1.2;
        v = Math.max(v, deep * smooth(out - drawn, out - 0.1, s) * (1 - smooth(out + 0.05, out + (deep > 1 ? 1.2 : 0.8), s)));
      }
      return Math.round(v);
    }
    // What the figure is at a point, in the reference's pixels: a lightness, or -1.
    // sy is where the point is, sb where it is on their body as the breath has
    // raised it: the sword and the rock do not rise.
    const [inRobe, inSash, inLegs, inRock] = [ROBE, SASH, LEGS, ROCK].map(shape);
    const swordLen = Math.hypot(SWORD[1][0] - SWORD[0][0], SWORD[1][1] - SWORD[0][1]);
    const UX = (SWORD[1][0] - SWORD[0][0]) / swordLen, UY = (SWORD[1][1] - SWORD[0][1]) / swordLen;
    function figureAt(sx, sy, sb, c, h) {
      if (Math.hypot(sx - BUN[0], sb - BUN[1]) < BUN[2] || (Math.abs(sx - BUN[0]) < 6 && sb > BUN[1] && sb < HEAD[1])) return 0.07 + (sx < BUN[0] - 3 && sb < BUN[1] - 2 ? 0.12 : 0); // the bun, tied on top of the head, a sheen on it
      if (((sx - HEAD[0]) / HEAD[2]) ** 2 + ((sb - HEAD[1]) / HEAD[3]) ** 2 < 1 || (sb > NAPE[0] && sb < NAPE[1] && Math.abs(sx - HEAD[0]) < 16 - (sb - NAPE[0]) / 4)) return 0.06 + (sx < HEAD[0] - 6 && sb < HEAD[1] - 6 ? 0.1 : 0); // the back of the head
      const ax = sx - SWORD[0][0], ay = sy - SWORD[0][1], along = ax * UX + ay * UY;
      if (along > 0 && along < swordLen && Math.abs(ax * UY - ay * UX) < 3.6) return 0.07;
      if (Math.hypot(sx - GUARD[0], (sy - GUARD[1]) * 1.4) < GUARD[2]) return 0.1;
      if (inSash(sx, sb)) return 0.16;
      if (inRobe(sx, sb)) return 0.8 - 0.06 * smooth(1240, 1262, sb) - 0.05 * smooth(380, 420, sx) - 0.04 * hash(c, h);
      if (inLegs(sx, sy)) return 0.32 - 0.06 * smooth(1270, 1290, sy) + 0.05 * (hash(c, h) - 0.5);
      if (inRock(sx, sy)) return sy < 1297 ? 0.4 : 0.2 + (noise(sx * 0.08, sy * 0.12) > 0.6 ? 0.12 : 0); // a paler rim along its top
      return -1;
    }
    // The swordsman and their reflection, through the push. Above the sash they are raised
    // by `up` half rows. Each row of the reflection is shifted sideways as
    // the water under it is unsettled, and where it is roughest the row
    // breaks off into a few dashes.
    const box = [0, 0, 0, 0]; // the columns and half rows the swordsman and their reflection take
    const fig = new Uint8Array(N); // the half cells the swordsman and their reflection take this frame
    function drawFigure(lam, s) {
      fig.fill(0);
      const k = kOf(1, lam), up = lift(s), px = (SRC / (PH * k)) * up; // their lift, in the reference's pixels
      const toX = (sx) => XC + (sx - SEAT[0]) / SRC, toY = (sy) => WATER + (sy - SEAT[1]) / SRC;
      const cOf = (x) => Fc + (toC(x) - Fc) * k, hOf = (y) => Fh + (toH(y) - Fh) * k;
      const rise = (sy) => clamp01((CHEST - sy) / RAMP); // how much of the lift a point takes
      box[0] = Math.max(0, Math.floor(cOf(toX(236)))); box[1] = Math.min(cols - 1, Math.ceil(cOf(toX(492))));
      box[2] = Math.max(0, Math.floor(hOf(toY(1096)) - up)); box[3] = Math.min(H2 - 1, Math.ceil(hOf(WATER + (WATER - toY(1096)) * SQUASH) + up));
      for (let h = box[2]; h <= box[3]; h++) {
        const y = AIM[1] + (Y(h) - AIM[1]) / k;
        let sy = SEAT[1] + (y - WATER) * SRC, shift = 0, broken = false, fade = 0;
        if (sy > SEAT[1]) { // the reflection: mirrored about the water line, shorter, paler, unsettled by the rings
          const u = unsettled(Math.min(N - 1, Math.max(0, Math.floor(toH(y))) * cols + Math.floor(toC(XC))), s);
          shift = u < 0.06 ? 0 : Math.round(u * 3.4 * Math.sin(h * 2.1 + hash(h, 3) * 6.28 + s * 3) + (u < 0.3 ? 0.6 * Math.sign(Math.sin(h * 0.9 + s * 6)) : 0));
          broken = u > 0.3 && hash(h, Math.floor(s * 5)) < (u - 0.25) * 0.9;
          sy = SEAT[1] - (sy - SEAT[1]) / SQUASH;
          fade = 0.25 + 0.25 * smooth(0, 150, SEAT[1] - sy);
        }
        const sb = sy + px * rise(sy);
        for (let c = box[0]; c <= box[1]; c++) {
          const x = AIM[0] + (X(c) - AIM[0]) / k, sx = SEAT[0] + (x - XC) * SRC - (shift * SRC) / (PU * k);
          const L = figureAt(sx, sy, sb, c, h);
          if (L < 0) continue;
          const q = h * cols + c;
          fig[q] = 1;
          if (!fade) { lum[q] = L; glyph[(h >> 1) * cols + c] = 32; }
          else if (!broken) lum[q] = lerp(0.75 * L + 0.05, lum[q], fade);
          else if (h & 1 && hash(c, h + Math.floor(s * 5)) < 0.3) put(lerp(0.75 * L + 0.05, lum[q], fade))(c, h >> 1, DASH);
        }
      }
      // their ink: the outline of their robe, their sleeves, collar and folds, and the sword, which stays put
      const ptOf = ([sx, sy], lifts = 1) => [cOf(toX(sx)), (hOf(toY(sy)) - lifts * up * rise(sy)) / 2];
      if (PH * k > 120) for (const [L, heavy, pts] of LINES) for (let j = 1; j < pts.length; j++) { const [a, b] = ptOf(pts[j - 1]), [c2, d] = ptOf(pts[j]); line(a, b, c2, d, put(L, heavy)); }
      const [a, b] = ptOf(SWORD[0], 0), [c2, d] = ptOf(SWORD[1], 0);
      line(a, b, c2, d, put(0.05, 1));
    }

    // A ring on the water: a circle of radius rho round the middle of their
    // rock, seen in perspective and through the push. Where its point at
    // angle a (0 to the right, pi / 2 straight away) now is goes into pt, in
    // columns and rows; a point too near the camera to matter is left out.
    const pt = [0, 0];
    function ringAt(rho, a, lam) {
      const Z = ZR + rho * Math.sin(a);
      if (Z < 0.3 * ZR) return false;
      const k = kOf(ZR / Z, lam);
      pt[0] = Fc + (toC(XC + (rho * Math.cos(a)) / Z) - Fc) * k; pt[1] = (Fh + (toH(HORIZON + 1 / Z) - Fh) * k) / 2;
      return true;
    }
    // Draw it as the angler's rings are drawn: its far and near arcs in
    // strokes, its ends in brackets, dark as str is high. Only open water
    // takes it, and a stronger ring wins a cell from a weaker one. The strong
    // ring is heavy, and greys the water along it.
    const RN = 720, arcC = new Float32Array(RN), arcR = new Float32Array(RN), arcOk = new Uint8Array(RN);
    const arcRow = new Float32Array(cols), rung = new Float32Array(C);
    function ring(rho, str, lam, strong) {
      let lo = -1, hi = -1; // where it reaches furthest left and right
      for (let j = 0; j < RN; j++) {
        arcOk[j] = ringAt(rho, (2 * Math.PI * j) / RN, lam) ? 1 : 0; arcC[j] = pt[0]; arcR[j] = pt[1];
        if (!arcOk[j]) continue;
        if (lo < 0 || pt[0] < arcC[lo]) lo = j;
        if (hi < 0 || pt[0] > arcC[hi]) hi = j;
      }
      if (lo < 0 || arcC[hi] - arcC[lo] < 3) return;
      const ink = (c, r, g) => {
        if (!on(c, r)) return;
        const i = r * cols + c, q = 2 * r * cols + c;
        if (dry[q] || dry[q + cols] || rung[i] > str || (glyph[i] !== 32 && !rung[i])) return;
        rung[i] = str; glyph[i] = g; bold[i] = strong ? 1 : 0;
        gL[i] = Math.min(lum[q], lum[q + cols]) - 0.1 - (strong ? 0.5 : 0.34) * str;
        if (strong) { lum[q] -= 0.08 * str; lum[q + cols] -= 0.08 * str; }
      };
      const edge = Math.max(1, (arcC[hi] - arcC[lo]) * 0.06);
      for (const [from, to] of [[hi, lo], [lo, hi]]) { // the far arc, then the near one
        arcRow.fill(NaN);
        for (let j = from; j !== to; j = (j + 1) % RN) {
          const n = (j + 1) % RN, ca = arcC[j], cb = arcC[n];
          if (!arcOk[j] || !arcOk[n]) continue;
          for (let c = Math.max(0, Math.ceil(Math.min(ca, cb) - 0.5)); c <= Math.min(cols - 1, Math.max(ca, cb) - 0.5); c++) arcRow[c] = cb === ca ? arcR[j] : lerp(arcR[j], arcR[n], (c + 0.5 - ca) / (cb - ca));
        }
        flat(Math.max(0, arcC[lo] + edge), Math.min(cols, arcC[hi] - edge), (c) => arcRow[Math.min(cols - 1, Math.floor(c))], ink);
      }
      if (arcOk[(lo + RN - 1) % RN] && arcOk[(lo + 1) % RN]) ink(Math.floor(arcC[lo] + edge * 0.5), Math.floor(arcR[lo]), OPEN);
      if (arcOk[(hi + RN - 1) % RN] && arcOk[(hi + 1) % RN]) ink(Math.floor(arcC[hi] - edge * 0.5), Math.floor(arcR[hi]), CLOSE);
    }
    function rings(s, lam) {
      for (const [out, deep] of BREATHS) {
        if (deep > 1) { // the strong ring, two weaker behind it
          for (const [lag, str] of [[0, 1], [0.07, 0.55], [0.14, 0.3]]) {
            const u = (s - S0) / (T.shore - S0) - lag;
            if (u <= 0 || u > 1.12) continue;
            ring(strongRho(Math.min(1, u)), str * smooth(0, 0.03, u) * (1 - 0.4 * u) * (1 - smooth(1, 1.12, u)), lam, lag === 0);
          }
          continue;
        }
        for (const [lag, str] of TRAIN) {
          const age = s - out - FORM - lag;
          if (age <= 0 || age > LIFE) continue;
          ring(R0 + GENTLE * age, str * smooth(0, 0.2, age) * (1 - smooth(LIFE * 0.35, LIFE, age)), lam, false);
        }
      }
    }

    // The waterfall's streaks run down it.
    function falls(t, lam) {
      const k = kOf(MID.rel, lam), fell = Math.floor(t * FLOW);
      const c0 = Math.floor(Fc + (toC(FALLS[0]) - Fc) * k), c1 = Math.ceil(Fc + (toC(FALLS[1]) - Fc) * k);
      const r0 = Math.ceil((Fh + (toH(FALLS[2]) - Fh) * k) / 2), r1 = Math.floor((Fh + (toH(FALLS[3]) - Fh) * k) / 2);
      for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) for (let c = Math.max(0, c0 + 1); c < Math.min(cols, c1); c++) {
        const g = hash(c, r - fell), i = r * cols + c;
        if (g < 0.45) { glyph[i] = g < 0.18 ? BAR : g < 0.3 ? BANG : g < 0.38 ? COLON : HIGH; gL[i] = g < 0.2 ? 0.62 : 0.72; bold[i] = 0; }
        else glyph[i] = 32;
      }
    }

    // The birds: the three gliding left across the moon, wings bending
    // slowly; and the far small ones, drifting the same way.
    function birds(s, t) {
      const half = (SPAN * mr * PU) / 2; // half a wingspan, in columns
      for (const [k, [ax, ay, bx, by]] of BIRDS.entries()) {
        const f = s / ARRIVE, x = mx + lerp(ax, bx, f) * mr, y = my + lerp(ay, by, f) * mr;
        const cc = toC(x), rr = toH(y) / 2, tip = (half * 0.16 * (0.6 + 0.5 * Math.sin(2 * Math.PI * FLEX * t + k * 2.1))) / ya;
        if (half < 1.2) { put(0.08, 1)(Math.floor(cc), Math.floor(rr), VEE); continue; }
        line(cc - half, rr - tip, cc - 0.4, rr + 0.15, put(0.08, 1));
        line(cc + 0.4, rr + 0.15, cc + half, rr - tip, put(0.08, 1));
        put(0.06, 1)(Math.floor(cc), Math.floor(rr + 0.2), VEE);
        for (let c = Math.floor(cc - half * 0.6); c <= cc + half * 0.6; c++) { // a little grey wash under the wings
          const h = Math.floor(toH(y) + 0.6 - (0.6 * Math.abs(c + 0.5 - cc)) / half);
          if (c >= 0 && c < cols && h >= 0 && h < H2) lum[h * cols + c] = Math.min(lum[h * cols + c], 0.3);
        }
      }
      for (const [k, [u, v]] of FLOCK.entries()) {
        const [c, r] = cellOf(mx + (u - 0.004 * s) * mr, my + v * mr);
        if (on(c, r) && glyph[r * cols + c] === 32) put(0.25)(c, r, (Math.floor(t * 2 + k) & 1) ? VEE : WAVE);
      }
    }

    // ----- The handover. From T.mist the mist thickens over everything, and
    // a bank of it sweeps across from the left, SWEEP screen widths a story
    // second. Where it arrives the painting is dragged a little way to the
    // right as it pales into the mist. The moon goes late, and the swordsman last, with
    // the water round them, so that the mist closes in on them as their last
    // ring spreads. From T.thin the mist itself thins away to the page, from
    // the left, FADE screen widths a story second.
    const DRAG = 0.05; // painting heights the bank drags the painting as it takes it
    const SWEEP = 1.25, FADE = 1.5;
    const jitter = new Float32Array(N); // how ragged the bank's edge is
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) jitter[p] = 0.7 * noise(c / (0.05 * PU) + o[9], h / (0.035 * PH)) + 0.3 * noise(c / (0.012 * PU) + 2 * o[9], h / (0.01 * PH));
    const keepL = new Float32Array(N), keepG = new Uint8Array(C), keepGL = new Float32Array(C);
    const halo = new Float32Array(N); // the moon, and the sky just round it, which the mist leaves last
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) halo[p] = smooth(1.35, 0.9, Math.hypot(X(c) - mx, Y(h) - my) / mr);
    function handover(s) {
      const bank = (s - T.mist) * SWEEP - 0.1, thin = (s - T.thin) * FADE - 0.1, thick = smooth(T.mist, T.clip, s);
      const heC = (box[0] + box[1]) / 2, heH = (box[2] + box[3]) / 2, heW = (box[1] - box[0]) * 0.9 + 2, heT = (box[3] - box[2]) * 0.7 + 2;
      keepL.set(lum); keepG.set(glyph); keepGL.set(gL);
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        const ex = (c + 0.5 - heC) / heW, ey = (h + 0.5 - heH) / heT, e2 = ex * ex + ey * ey;
        const near = e2 < 1 ? 0.55 * smooth(1, 0.35, Math.sqrt(e2)) : 0; // the water round them
        const own = fig[p] ? 0.55 : isMoon[p] && keepL[p] > 0.95 ? 0.6 : 0.9 * near; // how far behind the bank's front it is taken
        const x = c / cols + 0.15 * jitter[p], dw = bank - x - own, dt = thin - x - 0.35 * near - 0.25 * halo[p], i = (h >> 1) * cols + c;
        if (dt > 0) gone[p] = Math.min(7, Math.ceil((dt / 0.3) * 7));
        if (gone[p] === 7) { if (h & 1) glyph[i] = 32; continue; }
        if (dw < -0.3) { // ahead of the bank, the mist thickening
          const m = thick * (0.2 + 0.3 * smooth(-0.7, -0.3, dw));
          lum[p] += (PAPER - lum[p]) * m;
          if (h & 1) gL[i] += (PAPER - gL[i]) * m;
          continue;
        }
        const k = smooth(-0.3, 0.1, dw), drag = Math.min(c, Math.floor(k * DRAG * PU)), m = Math.max(k, 0.5 * thick);
        lum[p] = lerp(keepL[p - drag], PAPER, m);
        if (h & 1) {
          if (k > 0.8) glyph[i] = 32;
          else { glyph[i] = keepG[i - drag]; gL[i] = lerp(keepGL[i - drag], PAPER, m); bold[i] = 0; }
        }
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the film started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED, lam = PUSH * Math.max(0, (s - T.lock) / (T.clip - T.lock)); // s: where that is in the story; lam: how far the camera has come
        tNow = t; gone.fill(0); dry.fill(1); rung.fill(0); gentleAt(s);
        lum.set(SKY.L);
        for (let i = 0; i < C; i++) if (SKY.mark[i]) { glyph[i] = SKY.mark[i]; gL[i] = SKY.markL[i]; }
        lay(FAR, lam);
        mistOver(-1, SHORE - 0.035, t);
        birds(s, t);
        lake(lam);
        lay(MID, lam, shiftAt(s));
        falls(t, lam);
        mistOver(SHORE - 0.035, SHORE + 0.012, t);
        lay(ISLE, lam, shiftAt(s));
        mistOver(SHORE + 0.012, 0.76, t);
        rings(s, lam);
        drawFigure(lam, s);
        lay(NEAR, lam, shiftAt(s));
        mistOver(0.76, 2, t);
        lay(EDGE, lam);
        if (s > T.mist) handover(s);
        for (let p = 0; p < N; p++) paint[p] = gone[p] ? (gone[p] >= 7 ? 0 : THIN + gone[p]) : tone(lum[p], thr[p]);
        for (let i = 0; i < C; i++) if (glyph[i] !== 32) ink[i] = tone(gL[i]);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `freezeAt` holds one
  // moment (in seconds) on screen instead of playing. Reduced motion holds the
  // calm before the deep breath, rings round the rock and the birds on the moon.
  const film = { length: LENGTH, still: 3.3 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
