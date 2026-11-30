/*
 * The stairs to the temple: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="temple-stairs.js"></script>
 *   <script>TempleStairs.play().then(showThePage);</script>
 *
 * A misty valley in ink wash, in a vertical frame. A temple hall with three
 * tiers of dark, sharply upturned roofs stands in the middle, a gatehouse in
 * front of it with tall dark pillars and a long banner hanging in its
 * opening, and a wide pale stairway runs down from the gate toward us past a
 * great flat-topped boulder. Behind the temple a steep mesa rises, a small
 * pavilion on its top right edge, and beyond it enormous pale pillars of
 * rock fade into the mist. A cliff hung with vegetation and thin waterfalls
 * runs down the left side; a leafy tree reaches in from the right; a twisted
 * tree leans over a wide waterfall at the bottom left, and a gnarled pine
 * grows from a dark slope at the bottom right. Mist hangs between everything
 * and drifts right, the nearest fastest.
 *
 * Everything flows and sways while a pilgrim in a wide hat and a straw
 * cape climbs the stairs from the mist at their foot, a staff in hand; then
 * the camera follows it up the stairs toward the gate at an even pace. The
 * bell in the pavilion on the mesa tolls: a glint, and rings of pale light
 * run out from it through the mist, which trembles as they pass, and as
 * they reach the tree on the right a flock of birds bursts from it and
 * climbs away over the temple. The waterfall and the pine leave through the
 * bottom of the frame, the cliff and the tree slide outward, and a thin
 * bank of mist crosses the stairs and veils the gate for a moment. The
 * pilgrim comes to the gate and stands under it as the camera stops before
 * the boulder, the temple half as large again, and bows as the bell tolls
 * once more. Then the valley mist rises over everything, the roofs last,
 * and thins away to the page. Five seconds (LENGTH, below).
 *
 * The painting is set out in the reference image's own pixels: x across, y
 * down, 760 by 1280. A tall screen shows all of it; a wide one comes closer
 * and goes on past its sides with more cliffs, falls and mist. Each thing
 * stands at its own distance, and the camera only moves straight toward the
 * gate, so a thing d away grows d / (d - travel) times about the gate's
 * place on the screen, the nearer the faster. Most layers are painted once
 * into sheets a little finer than the screen and read back each frame at
 * their size; the temple, the stairs, the waterfalls and the mist are drawn
 * afresh. Colours are worked out in RGB and set to the nearest colour of the
 * palette through a table. The whole film is a pure function of time:
 * createScene().render(t) fills a grid of characters and the colours behind
 * them, and the stage (ascii-stage.js) paints it.
 */
const TempleStairs = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description. The
  // pilgrim, the bell and the birds are the user's later wish for more to
  // happen; the pilgrim climbs from the start.
  const T = {
    move: 1.6,   // the camera sets off up the stairs behind the pilgrim (the description has 2.0: its calm is shortened to give the handover time)
    bell: 2.8,   // the bell tolls; the birds leave the tree as its rings reach them
    bank: 4.6,   // a thin bank of mist is over the gate (the description's 5.0, three seconds into the move as there)
    top: 8.0,    // the pilgrim comes to the gate, three steps below it, and stops
    stop: 8.6,   // the camera stops, the temple half as large again (the description's 9.0)
    bow: 8.8,    // the pilgrim bows to the gate, and the bell tolls again
    rise: 9.6,   // the valley mist thickens and rises over everything, the roofs last
    thin: 10.35, // then thins away to the page
    end: 11.2,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // The camera, in image pixels, and in units of depth in which the gate is
  // 100 off. It comes a third of the way to the gate, so the gate grows to
  // 1.5 times its size, at an even pace with a short ease at either end.
  const FOE = [436, 795]; // the point it moves toward: the middle of the gate's opening
  const GATE = 100, HALL = 104, TRAVEL = GATE / 3, EASE = 0.35;
  const travel = (s) => {
    const a = s - T.move, b = T.stop - T.move, v = TRAVEL / (b - EASE);
    if (a <= 0) return 0;
    if (a >= b) return TRAVEL;
    if (a < EASE) return (v * a * a) / (2 * EASE);
    if (a > b - EASE) return TRAVEL - (v * (b - a) ** 2) / (2 * EASE);
    return v * (a - EASE / 2);
  };
  const grow = (d, z) => d / (d - z); // how much larger a thing d off looks once the camera has come z
  // The ground (the stairs and the valley floor) is a slope seen from below
  // its top: the row y of the image is GC / (y - GV) off. A step is STEP deep.
  const GV = 500, GC = 33000, STEP = 2.4;
  // How a screen frames the painting. One its shape or taller shows its whole
  // height and at least NARROW of its width. A wide one comes closer, so that
  // the temple reads, and shows BAND of its height: from the far pillars'
  // lower slopes, high enough that the pavilion is still in view when the
  // camera stops, down to the pine and the lip of the falls. Either goes on
  // past the painting's sides.
  const NARROW = 680, BAND = [240, 1150];

  // Ambient motion runs on screen time, so it stays as gentle as the description asks.
  const FLOW = 150; // image pixels a second the waterfalls fall

  // Colours. The palette is four cool ramps from near black to mist white:
  // slate to pale blue-grey, grey with a little green in it (rock, and
  // greens seen through mist), muted green, and green going grey; then the
  // mist thinning away at the end, WASH + 1 (faintest) to WASH + 8. Nothing
  // warm and nothing bright. The scene works in RGB and takes the nearest.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const run = (n, anchors) => { // n colours along a list of anchors, as hex
    const A = anchors.map(rgb);
    return Array.from({ length: n }, (_, i) => {
      const x = (i / (n - 1)) * (A.length - 1), j = Math.min(A.length - 2, x | 0), f = x - j;
      return '#' + A[j].map((v, k) => Math.round(v + (A[j + 1][k] - v) * f).toString(16).padStart(2, '0')).join('');
    });
  };
  swatch(...run(44, ['#0f1215', '#1b2026', '#2a3139', '#3c4550', '#515c68', '#69747f', '#828d99', '#9ba6b2', '#b4bfca', '#cad4dd', '#dce5eb', '#eaf0f4', '#f3f6f8']));
  swatch(...run(28, ['#131819', '#1f2628', '#2d3638', '#3e494a', '#525e5e', '#677372', '#7e8988', '#96a09f', '#afb8b7', '#c7cfce', '#dce2e1', '#ebefee']));
  swatch(...run(22, ['#111915', '#19241d', '#223027', '#2c3d32', '#394b3e', '#475a4b', '#576a59', '#697b68', '#7d8e7a', '#93a28e', '#aab7a5', '#c2ccbd']));
  swatch(...run(16, ['#151f1c', '#1e2b27', '#293833', '#364741', '#45574f', '#56685f', '#697a71', '#7e8e85', '#95a49b', '#adbab2', '#c5d0c9']));
  const OPAQUE = INK.length;
  const WASH = swatch(...Array.from({ length: 8 }, (_, i) => `rgba(222,230,235,${((i + 1) / 9).toFixed(3)})`)) - 1;
  const RGB = INK.slice(0, OPAQUE).map(rgb);
  // The nearest of the opaque colours to every colour, 32 levels to a channel.
  const LUT = new Uint8Array(1 << 15);
  for (let i = 0; i < LUT.length; i++) {
    const r = (i >> 10) * 8 + 4, g = ((i >> 5) & 31) * 8 + 4, b = (i & 31) * 8 + 4;
    let best = 1, near = Infinity;
    for (let k = 1; k < OPAQUE; k++) {
      const [pr, pg, pb] = RGB[k], dr = r - pr, dg = g - pg, db = b - pb, d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < near) { near = d; best = k; }
    }
    LUT[i] = best;
  }
  const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const nearest = (r, g, b) => LUT[((byte(r) >> 3) << 10) | ((byte(g) >> 3) << 5) | (byte(b) >> 3)];
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const GRAIN = 8; // how far the dither shifts a colour (of 255), to mix it from the two nearest

  // Ramps the painting shades along, dark to light, as RGB.
  const ramp = (...hexes) => Float32Array.from(hexes.flatMap(rgb));
  const SKYR = ramp('#a9b6c3', '#bac6d2', '#c9d5df', '#d6e0e8', '#e2eaef', '#edf2f5'); // the sky, from its greyest to the glow
  const FARR = ramp('#6f7a88', '#828d9b', '#96a1ae', '#a9b3bf', '#bbc5cf', '#cbd4dc'); // far rock in the haze
  const ROCKR = ramp('#161b20', '#20272d', '#2b333a', '#384149', '#465059', '#56616a', '#69737b', '#7d878e', '#929ba1', '#a8b0b5'); // slate rock
  const LEAFR = ramp('#121b16', '#18241d', '#213026', '#2b3c31', '#36493c', '#435748', '#526655', '#637663', '#768874', '#8b9b86', '#a1ae9b'); // leaves, deep shade to lit
  const STONER = ramp('#3b4348', '#4e585d', '#636d72', '#788287', '#8d979b', '#a2abaf', '#b6bec1'); // pale stone: the stairs
  const MISTC = [214, 223, 229], WHITE = [233, 239, 242], HAZE = [222, 230, 235]; // mist; falling water and the thickest mist; the haze low in the valley
  const MOSS = [52, 76, 64];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, STAR, QUOTE, COLON, SEMI, EQ, BANG, VEE, CARET, OPEN, CLOSE] = code("|/\\_-'`,.~*\":;=!v^()");
  const FALLING = [BAR, COLON, BAR, HIGH, BAR, DOT, BANG, COLON]; // water falling: the pattern runs down it
  const WINGS = [[BACK, VEE, SLASH], [DASH, VEE, DASH], [SLASH, CARET, BACK]], LONE = [VEE, DASH, CARET]; // a bird, its wings up, level and down; one too small for three strokes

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
    const lo = Math.min(c0, c1), hi = Math.max(c0, c1), slope = high / wide; // shallow: one glyph per column
    for (let c = Math.floor(lo); c < hi; c++) {
      const xa = Math.max(lo, c), xb = Math.min(hi, c + 1);
      if (xb - xa < 0.35) continue;
      const y = r0 + (dr * ((xa + xb) / 2 - c0)) / dc, r = Math.floor(y), f = y - r;
      if (slope > 0.6) put(c, r, rising ? SLASH : BACK);
      else if (slope > 0.2) put(c, r, f < 0.36 ? (rising ? HIGH : TICK) : f > 0.64 ? (rising ? COMMA : DOT) : DASH);
      else if (f < 0.3) put(c, r - 1, LOW);
      else put(c, r, f > 0.7 ? LOW : DASH);
    }
  }

  // The temple, in image pixels. The hall's three roofs, top to bottom: [the
  // ridge, the eave at the middle, half the span, how far the tips turn up,
  // how much of the span is flat ridge]; the pale walls of its storeys
  // between them, [top, foot, half width], a little taller than in the
  // reference so that the tiers stay apart on a small screen; and a small
  // side hall on the left. In front, the gatehouse: a gable roof facing us
  // over a pale gable, a beam, two tall pillars and the banner between them.
  const HX = 410, GX = 436, RES = 4; // the hall's and the gate's middles; samples to a pixel in the tables below
  const TIERS = [[617, 647, 96, 32, 0.5], [660, 681, 122, 28, 0.6], [692, 712, 148, 26, 0.68], [729, 750, 42, 11, 0.4]];
  const WALLS = [[646, 661, 62], [680, 693, 98], [711, 738, 116]];
  const SIDE = 266; // the side hall's middle; its roof is the last of TIERS
  const ROOF = 1, EAVE = 2, WALL = 3, POST = 4, GABLE = 5, LATTICE = 6, BEAM = 7, PILLAR = 8;
  const PART = [null, '#262b31', '#0f1215', '#8a949b', '#262c32', '#9ba5ad', '#353c43', '#1c2126', '#14181c'].map((c) => c && rgb(c));
  // Each roof's top and the underside of its eave, out from its middle: flat
  // along the ridge, then falling to the eave, and turning sharply up at the tip.
  const PROFILE = TIERS.map(([ridge, eave, half, lift, flat]) => {
    const n = Math.ceil(half * RES) + 1, top = new Float32Array(n), low = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = Math.min(1, i / RES / half), up = lift * smooth(0.5, 1, u) ** 1.7;
      low[i] = eave - up;
      top[i] = u <= flat ? ridge : Math.min(low[i] - 5, ridge + (eave - 5 - ridge) * ((u - flat) / (1 - flat)) ** 0.8 - 0.95 * up);
    }
    return { top, low };
  });
  function hallPart(x, y) {
    const a = Math.abs(x - HX), i = (a * RES) | 0;
    for (let n = 0; n < 3; n++) {
      const P = PROFILE[n];
      if (i < P.top.length && y >= P.top[i] && y <= P.low[i]) return y > P.low[i] - 3.5 ? EAVE : ROOF;
    }
    if (Math.abs(a - 48) < 3 && y > 607 && y < 618) return ROOF; // the horns at the ends of the top ridge
    for (let n = 0; n < 3; n++) {
      const W = WALLS[n];
      if (y >= W[0] && y < W[1] && a < W[2]) return a % 24 < 4.5 ? POST : WALL;
    }
    const b = Math.abs(x - SIDE), j = (b * RES) | 0, P = PROFILE[3];
    if (j < P.top.length && y >= P.top[j] && y <= P.low[j]) return y > P.low[j] - 3 ? EAVE : ROOF;
    if (y > 750 && y < 832 && Math.abs(b - 19) < 3) return POST;
    if (y > 750 && y < 800 && b < 30) return WALL;
    return 0;
  }
  // The gate's roof, a pixels out from its middle: its top, and its foot.
  const GABLE_TOP = Float32Array.from({ length: 82 * RES + 1 }, (_, i) => 690 + 0.85 * (i / RES) - 16 * smooth(50, 82, i / RES) ** 2);
  const GABLE_LOW = GABLE_TOP.map((y, i) => y + 14 - 7 * smooth(60, 82, i / RES));
  function gatePart(x, y) {
    const a = Math.abs(x - GX);
    if (a < 82) {
      const i = (a * RES) | 0, top = GABLE_TOP[i], low = GABLE_LOW[i];
      if (y >= top && y <= low) return y > low - 3 ? EAVE : ROOF;
      if (a < 2.5 && y > 681 && y < top) return ROOF; // the ornament on its peak
      if (a < 56 && y > low && y < 752) return (x - GX + 100) % 10 < 1.6 || Math.abs(y - 735) < 1.3 ? LATTICE : GABLE;
    }
    if (y >= 752 && y < 766 && a < 70) return BEAM;
    if (y >= 766 && y < 834 && Math.abs(a - 27) < 5.5) return PILLAR;
    return 0;
  }
  // The banner: its top's middle, half its width, its length, how long its
  // point is. It hangs from the beam and swings a little about its top.
  const BX = GX, BY = 767, BW = 10, BL = 80, BTIP = 15;
  // The pavilion on the mesa: its middle, and its two roofs as the hall's.
  const PX = 510, PAVILION = [[437, 450, 25, 7], [454, 468, 35, 8]];
  // The bell hangs in the pavilion's lower storey. Each toll, [when, how
  // strong], flashes there and sends rings of pale light out from it through
  // the mist, a crest and two fainter ones behind it, spreading RING_SPEED
  // image pixels a story second at the mesa's distance.
  const BELL = [PX, 476], TOLLS = [[T.bell, 1], [T.bow, 0.7]], RING_SPEED = 280, CRESTS = [[0, 1], [0.32, 0.6], [0.64, 0.35]]; // [story seconds behind the first, how strong]
  const RING_FAR = 420; // image pixels out from the bell, where the drawn rings have faded away

  // The pilgrim: how far off it is at each moment of the story, in the units
  // of depth above. It climbs a step every STRIDE, pushing up with each, from
  // the foot of the stairs in the mist to three steps below the gate, and
  // then stands. Across (image x at the start) it keeps up the left side of
  // the stairs, clear of the boulder, and once above the boulder crosses to
  // the middle, so that it ends framed by the gate's pillars. WALKER is its
  // height in image pixels at the gate's distance: larger than life beside
  // the gate, so that it reads on a phone.
  const CLIMB = [67, 92.5], STRIDE = T.top / 11, WALKER = 48;
  const climbed = (s) => {
    const a = clamp01(s / T.top);
    return lerp(CLIMB[0], CLIMB[1], a) - (a < 1 ? 0.23 * Math.sin((2 * Math.PI * s) / STRIDE) : 0);
  };
  const across = (D) => 352 + 84 * smooth(87.5, CLIMB[1], D);

  // The birds the first toll startles out of the tree on the right: [across
  // and down in its crown, story seconds after the toll it leaves (as the
  // first ring reaches it, give or take), how fast it flies left, up and
  // away (image pixels, and depth, a story second)]. Fixed, so that every
  // seed tells the same story.
  const BIRDS = Array.from({ length: 13 }, (_, i) => {
    const x = 580 + 300 * ((i * 0.618) % 1), y = 680 + 70 * hash(i, 2);
    return [x, y, Math.hypot(x - BELL[0], y - BELL[1]) / RING_SPEED + 0.12 * hash(i, 3), 20 + 150 * hash(i, 4), 110 + 100 * hash(i, 5), 6 + 14 * hash(i, 6)];
  });
  const FLAP = 5.5, SPAN = 16; // wingbeats a second on screen; a bird's wingspan, image pixels at the gate's distance

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const H2 = rows * 2, N = cols * H2, cells = cols * rows;
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N);
    // Each kind of detail draws on its own stream of chance, and the clumps
    // of leaves are fixed by where they grow, so a bigger screen, which
    // needs more of the world, changes nothing in the middle.
    const chance = (k) => { const r = mulberry32(seed * 7919 + k); return (a, b) => a + (b - a) * r(); };
    const h = (a, b) => hash(a + seed * 7919, b);

    // The frame (see NARROW and BAND). The wider the screen, the closer the
    // camera starts, up to the band; the painting's middle is the screen's.
    const q = aspect / 2;                                  // columns to the height of a half row
    const close = smooth(0.8, 1.4, cols / (q * H2));       // 0 on a screen the frame's shape or taller, 1 on a wide one
    const S = Math.min(H2 / lerp(1280, BAND[1] - BAND[0], close), cols / (q * NARROW)); // half rows to an image pixel
    const SX = S * q, seen = H2 / S;                       // columns to an image pixel; how many image rows the screen shows
    const YT = seen >= 1280 ? (1280 - seen) / 2 : Math.min(1280 - seen, Math.max(0, lerp(640, (BAND[0] + BAND[1]) / 2, close) - seen / 2));
    const XL = lerp(380, 410, close) - cols / 2 / SX, XR = XL + cols / SX, YB = YT + seen; // the image's x at the screen's edges, and its y at the foot
    const FC = (FOE[0] - XL) * SX, FH = (FOE[1] - YT) * S; // the point the camera moves toward: a column and a half row
    const Xc = Float32Array.from({ length: cols }, (_, c) => XL + (c + 0.5) / SX); // each column's x at the start
    const Yh = Float32Array.from({ length: H2 }, (_, k) => YT + (k + 0.5) / S);    // each half row's y
    // Where a point of a layer grown k times lands, and back: a column, a half row.
    const colAt = (x, k) => FC + ((x - XL) * SX - FC) * k, rowAt = (y, k) => FH + ((y - YT) * S - FH) * k;
    const xAt = (c, k) => XL + (FC + (c - FC) / k) / SX, yAt = (r, k) => YT + (FH + (r - FH) / k) / S;
    // The grain of the brush: a fixed threshold in each half cell, an ordered
    // pattern loosened by chance, for dithering between colours.
    const DITHER = new Float32Array(N);
    for (let r = 0, p = 0; r < H2; r++) for (let c = 0; c < cols; c++, p++) DITHER[p] = ((((BAYER[(r & 3) * 4 + (c & 3)] + 0.5) / 16 + 0.6 * hash(c, r + 7)) % 1) - 0.5) * GRAIN;

    // A soft texture that repeats, for rock, leaves, water and mist: TS
    // texels square, read smoothly between them. Its largest blots are 16 texels.
    const TS = 128, TEX = new Float32Array(TS * TS);
    {
      const looped = (x, y, p, salt) => {
        const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
        const at = (i, j) => hash((((i % p) + p) % p) + salt, ((j % p) + p) % p);
        return lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
      };
      let lo = Infinity, hi = -Infinity;
      for (let j = 0, k = 0; j < TS; j++) for (let i = 0; i < TS; i++, k++) {
        let n = 0;
        for (let o = 0, f = 8, a = 0.57; o < 3; o++, f *= 2, a /= 2) n += a * looped((i / TS) * f, (j / TS) * f, f, seed * 131 + o * 17);
        TEX[k] = n; lo = Math.min(lo, n); hi = Math.max(hi, n);
      }
      for (let k = 0; k < TEX.length; k++) TEX[k] = (TEX[k] - lo) / (hi - lo);
    }
    const tex = (u, v) => {
      const xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
      const x0 = xi & (TS - 1), x1 = (x0 + 1) & (TS - 1), y0 = (yi & (TS - 1)) * TS, y1 = ((yi + 1) & (TS - 1)) * TS;
      const a = TEX[y0 + x0], b = TEX[y0 + x1], c = TEX[y1 + x0];
      return a + (b - a) * fx + (c - a + (TEX[y1 + x1] - c - b + a) * fx) * fy;
    };

    // A shaded colour goes in C (red, green, blue: an array, so that working
    // one out every frame makes no garbage), how much it covers in ca, and what
    // it is made of in cm: one of the kinds below, which choose the characters,
    // or 0 for anything that carries none.
    const C = new Float64Array(3);
    let ca = 0, cm = 0;
    const CREVICE = 1, LEAF = 2, VINE = 3, NEEDLE = 4, STONE = 5;
    const pick = (ramp, l) => {
      const n = ramp.length / 3 - 1, x = (l < 0 ? 0 : l > 1 ? 1 : l) * n, i = x < n ? x | 0 : n - 1, f = x - i, j = i * 3;
      C[0] = ramp[j] + (ramp[j + 3] - ramp[j]) * f; C[1] = ramp[j + 1] + (ramp[j + 4] - ramp[j + 1]) * f; C[2] = ramp[j + 2] + (ramp[j + 5] - ramp[j + 2]) * f;
    };
    const toward = (c, k) => { C[0] += (c[0] - C[0]) * k; C[1] += (c[1] - C[1]) * k; C[2] += (c[2] - C[2]) * k; };

    // A sheet: everything at one distance, painted as the camera sees it at
    // the start, qs texels to a half cell each way, its colour premultiplied
    // by its cover; what each texel is made of; on each row the first and
    // last texels painted; the character each of the screen's cells carries
    // at the start (one at most), with its colour; and its thin waterfalls,
    // each [across, top, foot, half its width]. A sheet that sways moves its
    // part at (x, y) amp(x) * wave(y, t) pixels across.
    const sheets = [];
    function sheet(D, qs, amp, wave) {
      const w = cols * qs, hh = H2 * qs;
      const L = { id: sheets.length + 1, D, qs, w, h: hh, px: new Uint8ClampedArray(w * hh * 4), mat: new Uint8Array(w * hh),
        lo: new Int32Array(hh).fill(w), hi: new Int32Array(hh).fill(-1), mk: new Uint8Array(cells), mc: new Uint8Array(cells * 3), falls: [], k: 1,
        amp, wave, AMP: amp && Float32Array.from({ length: w }, (_, i) => amp(XL + (i + 0.5) / (SX * qs))) };
      sheets.push(L);
      return L;
    }
    const sway = (L, x, y, t) => (L.amp ? L.amp(x) * L.wave(y, t) : 0);
    // Paint over the texels of sheet L in an image-pixel box, each as fn(x, y) shades it.
    function paintBox(L, x0, y0, x1, y1, fn) {
      const ax = SX * L.qs, ay = S * L.qs, px = L.px;
      const i0 = Math.max(0, Math.floor((x0 - XL) * ax)), i1 = Math.min(L.w - 1, Math.ceil((x1 - XL) * ax));
      const j0 = Math.max(0, Math.floor((y0 - YT) * ay)), j1 = Math.min(L.h - 1, Math.ceil((y1 - YT) * ay));
      for (let j = j0; j <= j1; j++) {
        const y = YT + (j + 0.5) / ay;
        for (let i = i0; i <= i1; i++) {
          ca = 0;
          fn(XL + (i + 0.5) / ax, y);
          if (ca < 0.004) continue;
          const t = j * L.w + i, o = t * 4, a = ca > 1 ? 1 : ca, keep = 1 - a;
          px[o] = C[0] * a + px[o] * keep; px[o + 1] = C[1] * a + px[o + 1] * keep; px[o + 2] = C[2] * a + px[o + 2] * keep; px[o + 3] = 255 * a + px[o + 3] * keep;
          if (a > 0.5) L.mat[t] = cm;
          if (i < L.lo[j]) L.lo[j] = i;
          if (i > L.hi[j]) L.hi[j] = i;
        }
      }
    }

    // A pillar of rock standing up out of the mist: x its middle, top the
    // highest point of its crown, w about half its width. Its sides are
    // ragged and lean, its crown is rounded and broken, its face is streaked
    // down, darker under the crown and lit on the side toward the glow in the
    // middle of the sky, and it fades into the mist between fade0 and fade1.
    // A near one is marked down its crevices.
    function pillar(L, rnd, x, top, w, tone, haze, fade0, fade1, rock = FARR, marked = false) {
      const sd = rnd(0, 99), lean = rnd(-0.08, 0.08), spread = rnd(0.05, 0.4), lit = x < 330 ? 1 : -1;
      paintBox(L, x - w * 2.4, top - 2, x + w * 2.4, fade1, (X, Y) => {
        const k = Y - top;
        if (k < 0) return;
        const mid = x + lean * k + 0.25 * w * (noise(Y / 70, sd + 5) - 0.5), g = w * (1 + (spread * k) / 300);
        const hl = g * (0.82 + 0.36 * noise(Y / 22, sd)), hr = g * (0.82 + 0.36 * noise(Y / 22, sd + 9)), d = X - mid;
        if (d < -hl || d > hr) return;
        const u = d < 0 ? d / hl : d / hr, crown = top + 0.5 * w * u * u + 0.22 * w * noise(X / 9, sd + 7);
        if (Y < crown) return;
        const streak = tex(X / 3.2 + sd, Y / 60);
        pick(rock, tone + 0.2 * u * lit + 0.34 * (streak - 0.5) - 0.12 * smooth(crown + 50, crown, Y));
        toward(MISTC, haze + (1 - haze) * 0.85 * smooth(fade0, fade1, Y));
        ca = (1 - smooth(lerp(fade0, fade1, 0.5), fade1, Y)) * smooth(1, 0.85, Math.abs(u));
        cm = marked && streak < 0.3 ? CREVICE : 0;
      });
    }
    // A clump of leaves: a ragged blob, lit from above, its own leaves
    // speckling it; a lacy clump has gaps between its leaves toward its edge.
    function clump(L, x, y, rx, ry, tone, haze, mat = LEAF, lace = 0) {
      const sd = hash(Math.round(x * 7), Math.round(y * 3)) * 99;
      paintBox(L, x - rx * 1.4, y - ry * 1.4, x + rx * 1.4, y + ry * 1.4, (X, Y) => {
        const dx = (X - x) / rx, dy = (Y - y) / ry, d = dx * dx + dy * dy, edge = 1 + 0.7 * (tex(X / 5 + sd, Y / 5) - 0.5);
        if (d > edge) return;
        const leaf = tex(X / 2.2 + sd * 3, Y / 2.2);
        if (lace && leaf < lace * smooth(0.15, 1, d / edge)) return;
        pick(LEAFR, tone + 0.34 * (-0.85 * dy - 0.15 * dx) + 0.3 * (leaf - 0.5));
        toward(MISTC, haze);
        ca = smooth(edge, edge * 0.8, d); cm = mat;
      });
    }
    // A mass of foliage: clumps on a grid jittered by where they are,
    // wherever inside(x, y), painted from the bottom up so that each clump's
    // shaded underside falls over the lit top of the one below, as heaped
    // leaves hang. Its tone may be a number or vary with (x, y).
    function mass(L, salt, x0, y0, x1, y1, step, inside, tone, haze, mat = LEAF, lace = 0) {
      const dx = step * 0.8, dy = step * 0.7;
      for (let j = Math.ceil(y1 / dy); j >= Math.floor(y0 / dy); j--) for (let i = Math.floor(x0 / dx); i <= Math.ceil(x1 / dx); i++) {
        const cx = (i + 0.8 * h(i * 5 + 1, j * 7 + salt) - 0.4) * dx, cy = (j + 0.6 * h(i * 5 + 2, j * 7 + salt) - 0.3) * dy, r = 0.75 + 0.3 * h(i * 5 + 3, j * 7 + salt);
        if (inside(cx, cy)) clump(L, cx, cy, step * r, step * r * 0.75, (typeof tone === 'function' ? tone(cx, cy) : tone) + 0.16 * h(i * 5 + 4, j * 7 + salt) - 0.08, haze, mat, lace);
      }
    }
    // A branch: a run of straight pieces, thick at its root.
    function limb(L, pts, w0, tone) {
      for (let k = 1; k < pts.length; k++) {
        const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], w = Math.max(1.5, w0 * (1 - (k - 1) / pts.length));
        paintBox(L, Math.min(x0, x1) - w, Math.min(y0, y1) - w, Math.max(x0, x1) + w, Math.max(y0, y1) + w, (X, Y) => {
          const dx = x1 - x0, dy = y1 - y0, u = clamp01(((X - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy)), d = Math.hypot(X - x0 - dx * u, Y - y0 - dy * u);
          if (d > w) return;
          pick(ROCKR, tone + 0.1 * smooth(0, -w, Y - y0 - dy * u)); ca = smooth(w, w - 1, d); cm = 0;
        });
      }
    }
    // Tufts of trees along the crown of a pillar made by pillar(): x its
    // middle, top and w as there; clusters here and there, not a cap.
    const tufts = (L, salt, x, top, w, tone, haze) => mass(L, salt, x - w, top - 14, x + w, top + 0.5 * w + 30, 9, (cx, cy) => {
      const u = (cx - x) / w, crown = top + 0.5 * w * u * u;
      return Math.abs(u) < 0.9 && cy > crown - 10 && cy < crown + 22 && tex(cx / 13 + salt, 7) > 0.5;
    }, tone, haze);
    // A wall's edge from a list of [y, x] points down it.
    const edgeAt = (pts, y) => {
      let i = 1;
      while (i < pts.length - 1 && y > pts[i][0]) i++;
      const [y0, x0] = pts[i - 1], [y1, x1] = pts[i];
      return x0 + (x1 - x0) * clamp01((y - y0) / (y1 - y0));
    };

    // The sheets, far to near; the swaying ones sway in image pixels.
    const back = sheet(1500, 1), peak = sheet(420, 1), mesa = sheet(170, 2);
    const tree = sheet(85, 2, (x) => 7 * clamp01((880 - x) / 380) ** 1.2, (y, t) => Math.sin(t * 2.3 + y * 0.015));
    const cliff = sheet(80, 2);
    const veg = sheet(80, 2, () => 1, (y, t) => 4 * smooth(150, 650, y) * Math.sin(t * 1.9 + y * 0.008));
    const boulder = sheet(74, 2);
    const lltree = sheet(55, 2, () => 1, (y, t) => 3 * smooth(990, 890, y) * Math.sin(t * 2.1 + y * 0.03));
    const ledge = sheet(50, 2);
    const pine = sheet(42, 2, (x) => 4 * clamp01((800 - x) / 340), (y, t) => smooth(1200, 960, y) * Math.sin(t * 1.7 + y * 0.012));

    // The sky, and below it the valley's haze: pale blue-grey, a glow of
    // light through the mist in the upper middle, greyer cloud along the top
    // right, and pillars so far off they are hardly more than shadows in it.
    {
      const rnd = chance(1), left = chance(11), right = chance(12);
      paintBox(back, XL, YT, XR, YB, (X, Y) => {
        const gx = (X - 330) / 330, gy = (Y - 180) / 300, glow = Math.exp(-(gx * gx + gy * gy));
        const cloud = smooth(160, 0, Y) * smooth(260, 460, X) * (0.2 + 0.3 * smooth(0.4, 0.75, tex(X / 70, Y / 30 + 5)));
        pick(SKYR, 0.4 + 0.6 * glow + 0.16 * (tex(X / 40, Y / 26) - 0.5) - cloud);
        toward(HAZE, 0.7 * smooth(520, 900, Y));
        ca = 1; cm = 0;
      });
      pillar(back, rnd, 186, -40, 30, 0.62, 0.35, 120, 330);
      pillar(back, rnd, 246, 150, 13, 0.52, 0.35, 220, 330);
      pillar(back, rnd, 301, 196, 9, 0.52, 0.4, 240, 330);
      const far = (r, x) => { const top = r(-60, 280); pillar(back, r, x, top, r(14, 44), r(0.5, 0.7), r(0.4, 0.6), top + r(140, 260), top + r(320, 480)); };
      for (let x = -40 - left(0, 80); x > XL - 100; x -= left(70, 190)) far(left, x);
      for (let x = 830 + right(0, 80); x < XR + 100; x += right(70, 190)) far(right, x);
    }
    // The great pillar beyond the mesa with a crown of trees, its lower
    // shoulder on the left, and the pale cliffs to its right fading down into
    // the mist; more pillars on a wide screen, some crowned with trees.
    {
      const rnd = chance(2), left = chance(21), right = chance(22);
      pillar(peak, rnd, 668, 84, 100, 0.62, 0.22, 250, 570);
      pillar(peak, rnd, 645, 262, 46, 0.34, 0.12, 380, 570);
      pillar(peak, rnd, 372, 212, 40, 0.5, 0.12, 360, 570);
      pillar(peak, rnd, 488, 100, 64, 0.4, 0.08, 330, 580);
      tufts(peak, 21, 488, 100, 64, 0.3, 0.32);
      tufts(peak, 22, 372, 212, 40, 0.32, 0.36);
      const more = (r, x, salt) => {
        const top = r(40, 320), w = r(26, 110), trees = r(0, 1) < 0.5;
        pillar(peak, r, x, top, w, r(0.32, 0.58), r(0.1, 0.3), top + r(180, 300), top + r(380, 520));
        if (trees) tufts(peak, salt, x, top, w, 0.32, 0.4);
      };
      for (let x = -150 - left(0, 100), n = 0; x > XL - 150; x -= left(140, 300), n++) more(left, x, 200 + 2 * n);
      for (let x = 880 + right(0, 100), n = 0; x < XR + 150; x += right(140, 300), n++) more(right, x, 201 + 2 * n);
    }
    // The mesa behind the temple: a steep, flat-topped mass of slate rock,
    // its top a tower rising on the left, patches of green on its top, its
    // ledges and down its right side, the pavilion on its top right edge;
    // misty cliffs to its right with a waterfall; and on a wide screen more
    // cliffs at this distance, crowned and hung with green and water.
    const MESA_L = [[402, 366], [518, 360], [530, 300], [540, 252], [760, 244]];
    const MESA_R = [[402, 476], [470, 480], [480, 548], [520, 576], [562, 598], [760, 606]];
    {
      const rnd = chance(3), left = chance(31), right = chance(32);
      pillar(mesa, rnd, 692, 448, 52, 0.6, 0.35, 560, 760, ROCKR, true);
      pillar(mesa, rnd, 628, 518, 22, 0.46, 0.25, 600, 760, ROCKR, true);
      paintBox(mesa, 230, 395, 620, 790, (X, Y) => {
        const l = edgeAt(MESA_L, Y) + 6 * (noise(Y / 14, 3) - 0.5), r = edgeAt(MESA_R, Y) + 6 * (noise(Y / 14, 9) - 0.5);
        if (Y < 404 + 5 * noise(X / 12, 5) || X < l || X > r) return;
        const across = (X - l) / (r - l), streak = tex(X / 3, Y / 60);
        pick(ROCKR, 0.34 + 0.22 * across + 0.34 * (streak - 0.5) + 0.12 * smooth(440, 404, Y));
        toward(MISTC, 0.08 + 0.6 * smooth(600, 780, Y));
        ca = 1 - smooth(740, 790, Y); cm = streak < 0.3 ? CREVICE : 0;
      });
      mass(mesa, 31, 358, 394, 486, 450, 8, (x, y) => y < 406 + 30 * noise(x / 11, 4) && noise(x / 16, y / 16) > 0.35, 0.32, 0.06); // patches on the top
      mass(mesa, 32, 462, 466, 562, 502, 9, (x, y) => x < edgeAt(MESA_R, y) + 4, 0.34, 0.08); // the ledge under the pavilion
      mass(mesa, 33, 244, 512, 366, 566, 10, (x, y) => x > edgeAt(MESA_L, y) - 4 && y < 544 + 12 * noise(x / 14, 6), 0.3, 0.1); // the left shoulder
      mass(mesa, 34, 536, 500, 614, 700, 11, (x, y) => x > edgeAt(MESA_R, y) - 34 && x < edgeAt(MESA_R, y) + 6, 0.3, 0.16); // down the right side
      mass(mesa, 35, 380, 470, 470, 620, 9, (x, y) => tex(x / 9, y / 9) > 0.64, 0.32, 0.12); // tufts on the face
      // the pavilion: two small dark roofs with upturned tips, a finial, pale walls under them
      const DARK = [24, 28, 33], PALE = [84, 92, 98];
      paintBox(mesa, PX - 40, 425, PX + 40, 486, (X, Y) => {
        const a = Math.abs(X - PX);
        for (const [ridge, eave, half, lift] of PAVILION) {
          if (a > half) continue;
          const u = a / half, up = lift * smooth(0.5, 1, u) ** 1.7, low = eave - up, top = u < 0.35 ? ridge : Math.min(low - 3, ridge + ((eave - 3 - ridge) * (u - 0.35)) / 0.65 - up);
          if (Y >= top && Y <= low) { C.set(DARK); ca = 1; cm = 0; return; }
        }
        if (a < 2 && Y > 428 && Y < 438) { C.set(DARK); ca = 1; cm = 0; }
        else if ((Y > 450 && Y < 455 && a < 17) || (Y > 468 && Y < 484 && a < 24)) { C.set(PALE); ca = 1; cm = 0; }
      });
      mesa.falls.push([588, 556, 676, 4.5]);
      const more = (r, x, salt) => {
        const top = r(330, 520), w = r(45, 110), fall = r(0, 1) < 0.85, fx = x + r(-0.5, 0.5) * w, f0 = top + r(30, 80), f1 = top + r(220, 320), fw = r(3, 6);
        pillar(mesa, r, x, top, w, r(0.38, 0.54), r(0.22, 0.36), top + r(150, 250), top + r(330, 450), ROCKR, true);
        tufts(mesa, salt, x, top, w, 0.3, 0.22);
        if (fall) mesa.falls.push([fx, f0, f1, fw]);
      };
      for (let x = -300 - left(0, 150), n = 0; x > XL - 120; x -= left(240, 460), n++) more(left, x, 330 + 2 * n);
      for (let x = 880 + right(0, 150), n = 0; x < XR + 120; x += right(240, 460), n++) more(right, x, 331 + 2 * n);
    }
    // The left cliff: pale slate rock streaked with water, and over it a
    // thick hanging coat of green, heaped in great lumps lit from above, from
    // the canopy along its top down to a ragged foot that vines hang from.
    // On a wide screen it runs on to the left a little way, then turns off
    // into the mist.
    const CLIFF_R = [[60, 120], [120, 186], [200, 212], [262, 205], [290, 164], [315, 232], [350, 268], [460, 272], [530, 256], [610, 252], [700, 238], [800, 218], [900, 204], [1010, 168]];
    {
      const more = chance(51), end = Math.min(-40, Math.max(XL - 120, -220 - more(0, 220))); // where the wall turns off into the mist
      const top = (x) => 58 + 34 * noise(x / 45, 25);
      const foot = (x) => 640 + 80 * noise(x / 24, 28) + 40 * smooth(90, 200, x);
      // the green bulges out past the cliff's edge in lobes, but stops short of it down the middle,
      // leaving a strip of wet rock for a fall
      const reach = (y) => edgeAt(CLIFF_R, y) + 6 + 22 * (noise(y / 38, 31) - 0.5) - 34 * smooth(330, 380, y) * smooth(760, 700, y);
      paintBox(cliff, end - 60, 40, 300, 1070, (X, Y) => {
        const r = edgeAt(CLIFF_R, Y) + 10 * (noise(Y / 20, 21) - 0.5), l = end + 50 * (noise(Y / 70, 22) - 0.5) + 80 * smooth(650, 1000, Y);
        if (X > r || X < l || Y < top(X) + 8) return;
        const streak = tex(X / 2.6, Y / 90), wet = tex(X / 7 + 30, Y / 120);
        pick(ROCKR, 0.6 + 0.34 * (streak - 0.5) + 0.14 * smooth(0.55, 0.8, wet) - 0.14 * smooth(r - 40, r, X));
        if (wet < 0.38) toward(MOSS, 0.35);
        toward(MISTC, 0.12 + 0.5 * smooth(780, 1050, Y) + 0.6 * smooth(l + 90, l, X));
        ca = (1 - smooth(960, 1060, Y)) * smooth(l, l + 10, X); cm = streak < 0.3 ? CREVICE : 0;
      });
      mass(veg, 51, end - 20, 40, 300, 800, 16, (x, y) => x < reach(y) && x > end + 40 * noise(y / 50, 29) && y > top(x) && y < foot(x),
        (x, y) => 0.2 + 0.24 * noise(x / 60, y / 50) + 0.08 * smooth(640, 200, y) + 0.1 * smooth(edgeAt(CLIFF_R, y) - 100, edgeAt(CLIFF_R, y), x), 0.03);
      // vines: strands hanging from the foot of the green
      for (let i = Math.floor(end / 12); i <= 20; i++) {
        const x = i * 12 + 8 * h(i, 52), from = foot(x) - 14, long = 40 + 170 * h(i, 53), w = 3.5 + 3 * h(i, 54);
        if (x > reach(from) - 4 || x < end || h(i, 55) < 0.3) continue;
        for (let y = from; y < from + long; y += 8) clump(veg, x + 3 * (h(i, y) - 0.5), y, w * (1 - (0.6 * (y - from)) / long), 7, 0.3 + 0.12 * (h(i, 56) - 0.5), 0.04, VINE);
      }
      for (let n = 0; n < 9; n++) clump(veg, 150 + 90 * h(n, 61), 700 + 200 * h(n, 62), 14 + 12 * h(n, 63), 10 + 10 * h(n, 64), 0.25 + 0.2 * h(n, 65), 0.25); // tufts lower down, in the mist
      cliff.falls.push([18, 270, 1010, 7], [46, 300, 760, 3.5], [101, 150, 440, 5], [242, 462, 718, 3.5], [204, 700, 905, 7], [176, 720, 960, 3]);
      for (let x = -30 - more(20, 60); x > end + 20; x -= more(90, 220)) cliff.falls.push([x, more(150, 420), more(700, 1000), more(3, 7)]);
    }
    // The boulder in the middle of the stairs: a wide, flat-topped cap of
    // grey stone, its rim catching the light, over a narrower stem in shadow
    // that spreads into the mist.
    paintBox(boulder, 360, 850, 525, 975, (X, Y) => {
      const dx = X - 440, capTop = 861 + 0.0018 * dx * dx + 3 * (noise(X / 15, 31) - 0.5), capFoot = 893 - 0.002 * dx * dx;
      const capHalf = 67 - 9 * (1 - Math.sqrt(clamp01((Y - capTop) / 10))) - 6 * smooth(capFoot - 8, capFoot, Y);
      const stem = 36 + 4 * (noise(Y / 9, 32) - 0.5) + 26 * smooth(925, 958, Y);
      const inCap = Y >= capTop && Y < capFoot && Math.abs(dx) < capHalf, inStem = Y >= capFoot - 2 && Math.abs(dx + 4) < stem;
      if (!inCap && !inStem) return;
      if (inCap) pick(ROCKR, 0.62 - 0.3 * smooth(capTop + 4, capFoot, Y) + 0.22 * smooth(capTop + 4, capTop, Y) - 0.1 * (Math.abs(dx) / 67) ** 2 + 0.24 * (tex(X / 3, Y / 4) - 0.5));
      else pick(ROCKR, 0.22 + 0.2 * smooth(900, 945, Y) + 0.26 * (tex(X / 3 + 9, Y / 7) - 0.5) + 0.12 * (dx / 40));
      toward(MOSS, 0.12);
      toward(MISTC, 0.05 + 0.6 * smooth(930, 970, Y));
      ca = 1 - smooth(950, 975, Y); cm = STONE;
    });
    // The tree reaching in from the right: thin grey branches from a trunk
    // just off the reference's right edge, and over them a broad, ragged
    // crown of pale leaves in lacy clumps, lobed and drooping at its foot.
    // Only the trunk and the branches' lower runs are inked; the rest shows
    // between the leaves.
    const TREE_B = [[[930, 1090], [885, 985], [848, 920]], [[848, 920], [792, 862], [722, 822], [642, 796], [562, 780], [502, 768], [456, 758]],
      [[792, 862], [762, 785], [712, 734], [652, 704], [590, 694]], [[848, 920], [832, 832], [804, 762], [772, 702]],
      [[722, 822], [662, 852], [602, 872], [548, 878]], [[885, 985], [930, 905], [965, 835]]];
    const TREE_INK = [TREE_B[0], TREE_B[1].slice(0, 3), TREE_B[4].slice(0, 2), TREE_B[5]];
    const CROWN = [[486, 786, 36, 28], [548, 760, 68, 40], [632, 742, 82, 50], [722, 730, 74, 58], [806, 752, 72, 62], [904, 722, 60, 56],
      [866, 842, 62, 68], [592, 830, 56, 36], [690, 834, 64, 42], [528, 818, 28, 26], [642, 878, 36, 26], [748, 884, 38, 30]];
    TREE_B.forEach((pts, b) => limb(tree, pts, b ? 5 : 12, 0.32));
    mass(tree, 81, 440, 660, 980, 930, 12, (x, y) => CROWN.some(([cx, cy, rx, ry]) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1.15 - 0.6 * noise(x / 24, y / 24)), 0.62, 0.05, LEAF, 0.4);
    // The twisted tree leaning over the water at the bottom left, its roots
    // on a mossy ledge at the foot of the cliff.
    const LL_B = [[[-50, 972], [-10, 980], [34, 987], [78, 995], [118, 1003], [150, 1013]], [[34, 987], [52, 955], [70, 928]],
      [[78, 995], [98, 966], [122, 948]], [[-10, 980], [2, 950], [18, 928]]];
    paintBox(lltree, -80, 980, 175, 1045, (X, Y) => {
      const top = 994 + 8 * (noise(X / 26, 41) - 0.5) + 16 * smooth(100, 165, X) - 6 * smooth(30, -50, X), foot = 1012 + 14 * noise(X / 30, 44) - 10 * smooth(110, 160, X);
      if (Y < top || Y > foot + 12 || X > 162 + 8 * noise(Y / 8, 42) || X < -70 + 20 * noise(Y / 9, 43)) return;
      pick(ROCKR, 0.2 + 0.3 * (tex(X / 4, Y / 4) - 0.5) + 0.16 * smooth(top + 5, top, Y)); toward(MOSS, 0.35);
      toward(MISTC, 0.7 * smooth(foot - 10, foot + 10, Y)); ca = smooth(foot + 12, foot - 2, Y); cm = 0;
    });
    for (const pts of LL_B) limb(lltree, pts, 6, 0.1);
    mass(lltree, 71, -30, 878, 184, 980, 12, (x, y) => ((x - 82) / 100) ** 2 + ((y - 926) / 42) ** 2 < 1 - 0.5 * (noise(x / 20, y / 20) - 0.4) && y < 968 - 0.1 * (x - 70) + 10 * noise(x / 15, 9), 0.4, 0.05);
    // The ledge the wide waterfall at the bottom left spills over: dark mossy
    // rock along its lip and in a bank to the left of the water, thin streams
    // running down it, and under the lip the dark wet face the water falls in
    // front of, into the mist.
    paintBox(ledge, -90, 1030, 250, YB + 10, (X, Y) => {
      const lip = 1058 + 8 * (noise(X / 25, 51) - 0.5), side = 86 + 20 * (noise(Y / 30, 52) - 0.5), top = lip - 4 - 16 * smooth(96, 0, X);
      if (Y < top || X > 236 || X < -80 + 30 * noise(Y / 40, 54)) return;
      if (X < side || Y < lip + 12) { pick(ROCKR, 0.16 + 0.3 * (tex(X / 4, Y / 5) - 0.5) + 0.2 * smooth(top + 10, top, Y)); toward(MOSS, 0.4); cm = 0; }
      else { pick(ROCKR, 0.2 + 0.2 * (tex(X / 2.5, Y / 30) - 0.5)); toward(MOSS, 0.25); cm = 0; }
      toward(MISTC, 0.06 + 0.7 * smooth(1110, 1260, Y));
      ca = (1 - smooth(1170, 1280, Y)) * smooth(236, 226, X);
    });
    ledge.falls.push([24, 1052, 1190, 3], [58, 1060, 1170, 2.5]);
    // The dark slope at the bottom right, and the gnarled pine on it: flat
    // pads of needles on a crooked black trunk reaching out to the left. On a
    // wide screen the slope runs on to the right, then drops into the mist.
    const PINE_B = [[[800, 1040], [762, 1052], [722, 1042], [692, 1074], [640, 1096], [600, 1121], [550, 1136], [498, 1149], [440, 1160]],
      [[722, 1042], [705, 1004], [668, 988], [610, 996]], [[640, 1096], [612, 1072], [570, 1078]], [[692, 1074], [700, 1050]], [[550, 1136], [520, 1120]]];
    const PADS = [[660, 982, 92, 20], [744, 984, 46, 15], [600, 1008, 48, 13], [590, 1066, 54, 14], [510, 1112, 46, 12], [498, 1142, 62, 13], [452, 1156, 30, 10], [706, 1040, 34, 11]];
    paintBox(pine, 520, 960, XR + 10, YB + 10, (X, Y) => {
      const top = X < 790 ? 1300 - (X - 530) * 0.95 : 1053 - 60 * smooth(790, 960, X) + 400 * smooth(1000, 1450, X);
      if (Y < top + 10 * (noise(X / 30, 61) - 0.5)) return;
      pick(ROCKR, 0.14 + 0.22 * smooth(top + 16, top, Y) + 0.2 * (tex(X / 5, Y / 5) - 0.5) - 0.06 * smooth(top + 30, top + 120, Y));
      toward(MISTC, 0.4 * smooth(950, 1350, X)); ca = 1; cm = 0;
    });
    for (const pts of PINE_B) limb(pine, pts, 9, 0.04);
    for (const [x, y, rx, ry] of PADS) {
      paintBox(pine, x - rx * 1.2, y - ry * 1.4, x + rx * 1.2, y + ry * 1.4, (X, Y) => {
        const dx = (X - x) / rx, dy = (Y - y) / ry, edge = 1 + 0.5 * (tex(X / 6, Y / 3) - 0.5), d = dx * dx + dy * dy * (dy < 0 ? 1.4 : 0.8);
        if (d > edge) return;
        pick(LEAFR, 0.14 + 0.24 * smooth(0.2, -0.8, dy) + 0.2 * (tex(X / 2.2, Y / 1.6) - 0.5)); ca = smooth(edge, edge * 0.8, d); cm = NEEDLE;
      });
    }

    // The characters each sheet carries, chosen once: a cell wholly of one
    // material may get that material's mark, where chance allows. Rock is
    // marked along its dark crevices, so the marks run down it in streaks.
    for (const L of sheets) {
      const qs = L.qs, w = L.w, px = L.px;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let m = -1, R = 0, G = 0, B = 0, n = 0;
        scan: for (let j = 2 * r * qs; j < 2 * (r + 1) * qs; j++) for (let i = c * qs; i < (c + 1) * qs; i++) {
          const t = j * w + i;
          if (px[t * 4 + 3] < 235 || (m >= 0 && L.mat[t] !== m)) { m = -1; break scan; }
          m = L.mat[t]; R += px[t * 4]; G += px[t * 4 + 1]; B += px[t * 4 + 2]; n++;
        }
        if (m <= 0) continue;
        R /= n; G /= n; B /= n;
        const roll = hash(c + L.id * 7919, r), lum = (R + 2 * G + B) / 4, i = r * cols + c;
        let g = 0, k = 0;
        if (m === CREVICE) { if (roll < 0.55) { g = roll < 0.3 ? BAR : roll < 0.45 ? COLON : BANG; k = -0.3; } }
        else if (m === LEAF) {
          if (lum > 90 && roll < 0.3) { g = roll < 0.1 ? STAR : roll < 0.2 ? QUOTE : HIGH; k = 0.22; }
          else if (roll < 0.26) { g = roll < 0.1 ? SEMI : roll < 0.18 ? COMMA : DOT; k = -0.35; }
        } else if (m === VINE) { if (roll < 0.5) { g = roll < 0.22 ? BAR : roll < 0.32 ? SEMI : roll < 0.42 ? COLON : BANG; k = roll < 0.25 ? 0.25 : -0.3; } }
        else if (m === NEEDLE) { if (roll < 0.55) { g = roll < 0.3 ? EQ : roll < 0.45 ? DASH : WAVE; k = 0.3; } }
        else if (m === STONE) { if (roll < 0.14) { g = roll < 0.06 ? DOT : roll < 0.1 ? COLON : HIGH; k = lum > 100 ? -0.25 : 0.25; } }
        if (!g) continue;
        L.mk[i] = g;
        L.mc[i * 3] = byte(k > 0 ? R + (255 - R) * k : R * (1 + k)); L.mc[i * 3 + 1] = byte(k > 0 ? G + (255 - G) * k : G * (1 + k)); L.mc[i * 3 + 2] = byte(k > 0 ? B + (255 - B) * k : B * (1 + k));
      }
    }

    // Every frame: the colour of each half cell, what is in front there (a
    // sheet's id, or one of the drawn things below, which come after them),
    // and how much mist lies in front of that.
    const CR = new Float32Array(N), CG = new Float32Array(N), CB = new Float32Array(N), MISTA = new Float32Array(N), OWN = new Uint8Array(N);
    const GROUND = sheets.length + 1, HALLK = GROUND + 1, GATEK = GROUND + 2, WATER = GROUND + 3, CURTAIN = GROUND + 4, WALKERK = GROUND + 5;
    // How far off each of those is, for what is drawn among them (the
    // pilgrim's staff, the birds, the bell's rings): the stairs counted as
    // behind everything, the waterfalls as near.
    const DEPTH = new Float32Array(WALKERK + 1);
    for (const L of sheets) DEPTH[L.id] = L.D;
    DEPTH[0] = DEPTH[GROUND] = Infinity; DEPTH[HALLK] = HALL; DEPTH[GATEK] = GATE; DEPTH[CURTAIN] = ledge.D;

    // Lay a sheet over the picture as the camera sees it now, grown k times
    // about the point it moves toward and read smoothly between its texels;
    // a swaying sheet is read from where its sway has carried it.
    function lay(L, t) {
      const k = L.k, qs = L.qs, inv = 1 / k, w = L.w, px = L.px, AMP = L.AMP, toTex = SX * qs;
      const Ai = qs * FC * (1 - inv) + qs * 0.5 * inv - 0.5, Bi = qs * inv, Aj = qs * FH * (1 - inv) + qs * 0.5 * inv - 0.5;
      const pad = AMP ? 10 * toTex : 1;
      for (let r = 0; r < H2; r++) {
        const jf = Aj + Bi * r, j0 = Math.floor(jf), fy = jf - j0, ja = j0 < 0 ? 0 : j0 >= L.h ? L.h - 1 : j0, jb = j0 + 1 >= L.h ? L.h - 1 : j0 + 1 < 0 ? 0 : j0 + 1;
        const lo = Math.min(L.lo[ja], L.lo[jb]), hi = Math.max(L.hi[ja], L.hi[jb]);
        if (hi < lo) continue;
        const ra = ja * w, rb = jb * w, sw = AMP ? L.wave(YT + (jf + 0.5) / (S * qs), t) * toTex : 0;
        const cA = Math.max(0, Math.floor((lo - pad - Ai) / Bi)), cB = Math.min(cols - 1, Math.ceil((hi + pad - Ai) / Bi));
        for (let c = cA, p = r * cols + cA; c <= cB; c++, p++) {
          let f = Ai + Bi * c;
          if (sw) f -= AMP[f < 0 ? 0 : f >= w ? w - 1 : f | 0] * sw;
          const i0 = Math.floor(f), fx = f - i0, ia = i0 < 0 ? 0 : i0 >= w ? w - 1 : i0, ib = i0 + 1 >= w ? w - 1 : i0 + 1 < 0 ? 0 : i0 + 1;
          const o00 = (ra + ia) * 4, o01 = (ra + ib) * 4, o10 = (rb + ia) * 4, o11 = (rb + ib) * 4;
          const w00 = (1 - fx) * (1 - fy), w01 = fx * (1 - fy), w10 = (1 - fx) * fy, w11 = fx * fy;
          const a = (px[o00 + 3] * w00 + px[o01 + 3] * w01 + px[o10 + 3] * w10 + px[o11 + 3] * w11) / 255;
          if (a < 0.004) continue;
          const keep = 1 - a;
          CR[p] = CR[p] * keep + px[o00] * w00 + px[o01] * w01 + px[o10] * w10 + px[o11] * w11;
          CG[p] = CG[p] * keep + px[o00 + 1] * w00 + px[o01 + 1] * w01 + px[o10 + 1] * w10 + px[o11 + 1] * w11;
          CB[p] = CB[p] * keep + px[o00 + 2] * w00 + px[o01 + 2] * w01 + px[o10 + 2] * w10 + px[o11 + 2] * w11;
          MISTA[p] *= keep;
          if (a > 0.5) OWN[p] = L.id;
        }
      }
    }
    // Blend a colour over one half cell, covering it by a; it is in front there if a is over half.
    const over = (p, r, g, b, a, id) => {
      const keep = 1 - a;
      CR[p] = CR[p] * keep + r * a; CG[p] = CG[p] * keep + g * a; CB[p] = CB[p] * keep + b * a;
      MISTA[p] *= keep;
      if (a > 0.5) OWN[p] = id;
    };
    // Mist over one half cell: it veils what is there without taking its place.
    const veil = (p, r, g, b, a) => {
      const keep = 1 - a;
      CR[p] = CR[p] * keep + r * a; CG[p] = CG[p] * keep + g * a; CB[p] = CB[p] * keep + b * a;
      MISTA[p] += (1 - MISTA[p]) * a;
    };

    // The bell's rings this frame: the flash in the pavilion, and each crest
    // as [its radius and width in image pixels at the mesa's distance, how
    // strong it is, which it is]; where the bell is on the screen, and half
    // rows to an image pixel there. From them, how lit the air is (LIT;
    // below 0 in the faint shade that trails each crest) and how hard the
    // mist is pushed out (PUSH), by whole image pixels from the bell; and
    // from those, over the box the rings reach, the same for each half cell
    // (RING), with how far its mist is pushed, in texels of the mist's
    // texture (RU, RV).
    const REACH = Math.ceil(3 * RING_SPEED + 3 * (22 + 24 * 3)), LIT = new Float32Array(REACH), PUSH = new Float32Array(REACH);
    const RING = new Float32Array(N), RU = new Float32Array(N), RV = new Float32Array(N);
    const SHADE = [150, 162, 172], crests = [], bell = { c: 0, h: 0, per: 0, flash: 0 }, box = [0, 0, 0, 0];
    let ringing = false;
    function rings(s, z) {
      crests.length = 0; bell.flash = 0;
      TOLLS.forEach(([when, strong], n) => {
        const e = s - when;
        if (e <= 0 || e >= 3) return;
        bell.flash += strong * 0.9 * Math.exp(-e / 0.3);
        CRESTS.forEach(([lag, part], j) => {
          const f = e - lag;
          if (f > 0) crests.push([RING_SPEED * f, 22 + 24 * f, strong * part * Math.exp(-f / 1.6) * smooth(0, 0.25, f), 3 * n + j]); // brightening as it leaves the bell
        });
      });
      ringing = bell.flash > 0.01 || crests.length > 0;
      if (!ringing) return;
      LIT.fill(0); PUSH.fill(0);
      let reach = 100;
      for (let d = 0; d < 100; d++) { PUSH[d] = bell.flash * Math.exp(-(((d + 0.5) / 34) ** 2)); LIT[d] = 0.35 * PUSH[d]; } // lit, but not so as to hide the pavilion
      for (const [R, w, str] of crests) {
        const hi = Math.min(REACH, Math.ceil(R + 3 * w));
        reach = Math.max(reach, hi);
        for (let d = Math.max(0, Math.floor(R - 5 * w)); d < hi; d++) {
          const off = d + 0.5 - R, crest = 0.8 * str * Math.exp(-((off / w) ** 2));
          LIT[d] += crest - 0.35 * str * Math.exp(-(((off + 1.8 * w) / w) ** 2)); PUSH[d] += crest;
        }
      }
      const kM = grow(mesa.D, z), per = (bell.per = S * kM), bc = (bell.c = colAt(BELL[0], kM)), bh = (bell.h = rowAt(BELL[1], kM)), far = reach * per; // half rows
      box[0] = Math.max(0, Math.floor(bh - far)); box[1] = Math.min(H2 - 1, Math.ceil(bh + far));
      box[2] = Math.max(0, Math.floor(bc - q * far)); box[3] = Math.min(cols - 1, Math.ceil(bc + q * far));
      RING.fill(0); RU.fill(0); RV.fill(0);
      for (let r = box[0]; r <= box[1]; r++) {
        const dy = r + 0.5 - bh;
        for (let c = box[2], p = r * cols + c; c <= box[3]; c++, p++) {
          const dx = (c + 0.5 - bc) / q, h = Math.sqrt(dx * dx + dy * dy), d = Math.floor(h / per); // half rows and image pixels from the bell
          if (d >= reach) continue;
          RING[p] = LIT[d];
          const push = h > 0.5 ? (1.2 * PUSH[d]) / h : 0;
          RU[p] = push * dx; RV[p] = push * dy;
        }
      }
    }
    // Their light over the picture, strongest where it falls on mist, and the
    // faint shade behind each crest.
    function glow() {
      for (let r = box[0]; r <= box[1]; r++) for (let p = r * cols + box[2], e = r * cols + box[3]; p <= e; p++) {
        const a = RING[p];
        if (a > 0.01) veil(p, WHITE[0], WHITE[1], WHITE[2], Math.min(0.8, a * (0.5 + 0.5 * MISTA[p])));
        else if (a < -0.01) veil(p, SHADE[0], SHADE[1], SHADE[2], Math.min(0.3, -a));
      }
    }

    // Mist, in bands at their own distances: [how far off, the top, the
    // thickest and the foot of its band (image rows), how thick it is there,
    // how fast it drifts right (image pixels a second), the size of its
    // billows (image pixels), how light]. The nearest moves fastest.
    const MISTS = [[300, 220, 430, 640, 0.45, 5, 90, 0.4], [125, 520, 670, 800, 0.38, 10, 60, 0.3], [88, 800, 890, 1010, 0.34, 17, 40, 0.45],
      [58, 880, 1080, 1500, 0.78, 27, 50, 0.6], [46, 680, 1050, 1400, 0.24, 42, 36, 0.7]];
    function mist(n, z, t) {
      const M = MISTS[n], top = M[1], mid = M[2], foot = M[3], most = M[4], grain = M[6], light = M[7], k = grow(M[0], z);
      const hA = Math.max(0, Math.floor(rowAt(top, k))), hB = Math.min(H2 - 1, Math.ceil(rowAt(foot, k)));
      const du = 1 / (SX * k) / grain, u0 = (xAt(0.5, k) - M[5] * t - n * 211) / grain;
      for (let r = hA; r <= hB; r++) {
        const y = yAt(r + 0.5, k), amt = most * (y < mid ? smooth(top, mid, y) : smooth(foot, mid, y));
        if (amt <= 0) continue;
        const v = y / (grain * 0.45) + n * 37;
        for (let c = 0, p = r * cols; c < cols; c++, p++) {
          const m = ringing ? tex(u0 + c * du - RU[p], v - RV[p]) : tex(u0 + c * du, v), a = amt * clamp01(1.9 * m - 0.45);
          if (a < 0.01) continue;
          const l = light * m, keep = 1 - a;
          CR[p] = CR[p] * keep + (MISTC[0] + (WHITE[0] - MISTC[0]) * l) * a;
          CG[p] = CG[p] * keep + (MISTC[1] + (WHITE[1] - MISTC[1]) * l) * a;
          CB[p] = CB[p] * keep + (MISTC[2] + (WHITE[2] - MISTC[2]) * l) * a;
          MISTA[p] += (1 - MISTA[p]) * a;
        }
      }
    }

    // The ground, seen along each half row: where that row meets the slope,
    // how near it is, and so how much it has grown. The stairs run down the
    // middle, pale stone, each step's riser shadowed where the steps are big
    // enough to see, with grassy banks beside them; below the boulder the
    // valley floor, water and rock under the mist.
    const groundY = (Ys, z) => { // the ground's row seen at the start-frame row Ys, once the camera has come z
      const a = Ys - FOE[1], den = GC + a * z;
      return den > 0 ? (a * GC + a * z * GV + GC * FOE[1]) / den : Infinity;
    };
    const stairs = (y) => [432 + (y - 830) * 0.1, y < 830 ? 30 + (y - 752) * 0.8 : 92 + (y - 830) * 0.28]; // the stairway's middle and half its width
    function ground(z) {
      for (let r = 0; r < H2; r++) {
        const y = groundY(Yh[r], z);
        if (y < 752 || y === Infinity) continue;
        const D = GC / (y - GV), k = D / (D - z), fine = GC / ((y - GV) * (y - GV)) / (S * k) / STEP; // steps to a half row
        const x0 = FOE[0] + (Xc[0] - FOE[0]) / k, dx = 1 / (SX * k), [mid, half] = stairs(y);
        const riser = lerp((D / STEP) % 1 < 0.35 ? -0.1 : 0.03, 0, smooth(0.3, 0.7, fine)), dim = 0.12 * smooth(830, 990, y);
        const bank = 0.25 + 0.35 * smooth(860, 960, y), haze = 0.4 + 0.4 * smooth(1080, 960, y);
        for (let c = 0, p = r * cols; c < cols; c++, p++) {
          const x = x0 + c * dx, off = Math.abs(x - mid) / half, floor = y > 905 ? smooth(930, 1010, y + 50 * (tex(x / 60, 7) - 0.5)) : 0;
          if (off >= 1.6 && floor <= 0) continue; // beyond the banks, above the floor: no ground there
          let a = 1, R = 0, G = 0, B = 0; // premultiplied by a
          if (floor < 1) {
            if (off < 1) { pick(STONER, 0.68 - dim - 0.14 * off * off + riser + 0.1 * (tex(x / 5, y / 3) - 0.5)); toward(MISTC, 0.1); }
            else { pick(LEAFR, 0.42 + 0.25 * (tex(x / 6, y / 6) - 0.5)); toward(MISTC, bank); a = smooth(1.6, 1.15, off); }
            R = C[0] * a; G = C[1] * a; B = C[2] * a;
          }
          if (floor > 0) { // the valley floor: dark water between drifts of mist
            const w = tex(x / 50, y / 25);
            pick(STONER, w < 0.42 ? 0.3 + 0.6 * w : 0.75 + 0.25 * (w - 0.5)); toward(MISTC, haze);
            R = lerp(R, C[0], floor); G = lerp(G, C[1], floor); B = lerp(B, C[2], floor); a = lerp(a, 1, floor);
          }
          if (a > 0.004) over(p, R / a, G / a, B / a, a, GROUND);
        }
      }
    }

    // The temple, drawn afresh at its size each frame: each half cell tested
    // at four points, its colour the parts' colours where they fall. The hall
    // and the side hall first, then the gatehouse in front with its banner,
    // which swings a little about its top.
    function temple(z, t) {
      const swing = 0.07 * Math.sin(t * 2.4) + 0.025 * Math.sin(t * 5.3 + 1), sn = Math.sin(swing), cs = Math.cos(swing);
      for (let pass = 0; pass < 2; pass++) {
        const gate = pass === 1, k = grow(gate ? GATE : HALL, z), id = gate ? GATEK : HALLK;
        const cA = Math.max(0, Math.floor(colAt(gate ? 352 : 222, k))), cB = Math.min(cols - 1, Math.ceil(colAt(gate ? 520 : 560, k)));
        const hA = Math.max(0, Math.floor(rowAt(gate ? 676 : 603, k))), hB = Math.min(H2 - 1, Math.ceil(rowAt(gate ? 850 : 836, k)));
        for (let r = hA; r <= hB; r++) for (let c = cA; c <= cB; c++) {
          let n = 0, R = 0, G = 0, B = 0;
          for (let s = 0; s < 4; s++) {
            const x = xAt(c + 0.25 + 0.5 * (s & 1), k), y = yAt(r + 0.25 + 0.5 * (s >> 1), k), what = gate ? gatePart(x, y) : hallPart(x, y);
            let col = what ? PART[what] : null;
            if (gate) { // the banner, in front of the gate's opening: slate, paler toward its point, a dark device near its top
              const lx = (x - BX) * cs + (y - BY) * sn, ly = (y - BY) * cs - (x - BX) * sn;
              if (ly > 0 && ly < BL && Math.abs(lx) < BW * Math.min(1, (BL - ly) / BTIP)) {
                const f = ly / BL;
                col = ly > 7 && ly < 26 && Math.abs(lx) < 5 ? [40, 48, 56] : [86 + 44 * f, 102 + 42 * f, 116 + 40 * f];
              }
            }
            if (!col) continue;
            const lit = what === ROOF ? 8 : 0;
            n++; R += col[0] + lit; G += col[1] + lit; B += col[2] + lit;
          }
          if (n) over(r * cols + c, lerp(R / n, MISTC[0], 0.05), lerp(G / n, MISTC[1], 0.05), lerp(B / n, MISTC[2], 0.05), n / 4, id);
        }
      }
    }

    // A sheet's thin waterfalls: a streak of white down the face, its water running down it.
    function thinFalls(L, t) {
      const k = L.k;
      for (const [x, top, foot, w] of L.falls) {
        const cl = colAt(x - w, k), cr2 = colAt(x + w, k);
        const cA = Math.max(0, Math.floor(cl)), cB = Math.min(cols - 1, Math.ceil(cr2));
        const hA = Math.max(0, Math.floor(rowAt(top, k))), hB = Math.min(H2 - 1, Math.ceil(rowAt(foot, k)));
        for (let r = hA; r <= hB; r++) {
          const y = yAt(r + 0.5, k), end = smooth(top, top + 30, y) * smooth(foot, foot - 60, y);
          for (let c = cA; c <= cB; c++) {
            const span = Math.min(cr2, c + 1) - Math.max(cl, c);
            if (span <= 0) continue;
            over(r * cols + c, WHITE[0], WHITE[1], WHITE[2], Math.min(1, span * 1.3) * end * (0.55 + 0.4 * tex(x / 3 + c * 0.1, (y - FLOW * t) / 25)), WATER);
          }
        }
      }
    }

    // The wide waterfall at the bottom left: a curtain of white water
    // streaked as it falls from the ledge over the dark rock behind it, into
    // the spray rising where it lands.
    const SPRAY = [155, 1190, 170, 90]; // the spray's middle and half its width and height
    const strand = (x, y, t) => tex(x / 1.3 + 40, (y - FLOW * 1.4 * t) / 50); // how bright the falling water is there: narrow strands, running down
    function curtain(k, t) {
      const cB = Math.min(cols - 1, Math.ceil(colAt(250, k))), hA = Math.max(0, Math.floor(rowAt(1050, k)));
      for (let r = hA; r < H2; r++) {
        const y = yAt(r + 0.5, k), right = 220 + 0.12 * Math.max(0, y - 1060) + 6 * (tex(5, y / 30) - 0.5), left = 88 + 12 * (tex(9, y / 30) - 0.5);
        for (let c = Math.max(0, Math.floor(colAt(left - 4, k))); c <= cB; c++) {
          const x = xAt(c + 0.5, k), lip = 1058 + 8 * (noise(x / 25, 51) - 0.5);
          if (y < lip || x > right || x < left) continue;
          const streak = strand(x, y, t), a = (0.8 + 0.2 * streak) * smooth(right, right - 10, x) * smooth(left, left + 12, x) * smooth(lip - 1, lip + 3, y);
          const l = Math.min(1, 0.4 + 0.6 * streak + 0.4 * smooth(lip + 18, lip + 4, y)); // brightest where it turns over the lip
          over(r * cols + c, lerp(150, WHITE[0], l), lerp(165, WHITE[1], l), lerp(170, WHITE[2], l), a, CURTAIN);
        }
      }
      const [sx, sy, rx, ry] = SPRAY, cA2 = Math.max(0, Math.floor(colAt(sx - rx, k))), cB2 = Math.min(cols - 1, Math.ceil(colAt(sx + rx, k))), hA2 = Math.max(0, Math.floor(rowAt(sy - ry, k)));
      for (let r = hA2; r < H2; r++) { // the spray, rising
        const y = yAt(r + 0.5, k);
        for (let c = cA2; c <= cB2; c++) {
          const x = xAt(c + 0.5, k), d = Math.hypot((x - sx) / rx, (y - sy) / ry);
          if (d > 1) continue;
          const a = Math.min(0.85, (1 - d) * 1.4 * clamp01(tex(x / 22 + 9, (y + 40 * t) / 16) * 1.1 - 0.15));
          if (a > 0.01) veil(r * cols + c, WHITE[0], WHITE[1], WHITE[2], a);
        }
      }
    }

    // The thin bank of mist that crosses the stairs from left to right, in
    // front of the gate: its thick middle veils part of the gate for about a second.
    const BANK = 92;
    function bank(s, z) {
      const k = grow(BANK, z), xc = GX + 220 * (s - T.bank), on = smooth(T.bank - 1.8, T.bank - 1.2, s) * smooth(T.bank + 1.8, T.bank + 1.2, s);
      if (on <= 0) return;
      const hA = Math.max(0, Math.floor(rowAt(730, k))), hB = Math.min(H2 - 1, Math.ceil(rowAt(870, k)));
      for (let r = hA; r <= hB; r++) {
        const y = yAt(r + 0.5, k), band = Math.exp(-(((y - 798) / 36) ** 2));
        for (let c = 0, p = r * cols; c < cols; c++, p++) {
          const x = xAt(c + 0.5, k), n = tex((x - xc) / 30 + 70, y / 14);
          const a = 0.7 * on * band * smooth(1, 0.35, Math.abs(x - xc) / 115) * clamp01(0.85 + 1.4 * (n - 0.5));
          if (a >= 0.01) veil(p, lerp(MISTC[0], WHITE[0], n), lerp(MISTC[1], WHITE[1], n), lerp(MISTC[2], WHITE[2], n), a);
        }
      }
    }

    // The sheets' characters where they are in front: each is drawn only in
    // the cell the middle of its own first cell lands in, so it is drawn once,
    // and it moves with its sheet. Under mist it pales into it, and under
    // thick mist it goes.
    function marks(t) {
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
        const pa = 2 * r * cols + c, pb = pa + cols, id = OWN[pb];
        if (!id || id > sheets.length || OWN[pa] !== id) continue;
        const v = MISTA[pa] > MISTA[pb] ? MISTA[pa] : MISTA[pb];
        if (v > 0.6) continue;
        const L = sheets[id - 1], k = L.k, inv = 1 / k, dx = L.amp ? sway(L, xAt(c + 0.5, k), yAt(2 * r + 1, k), t) * SX : 0; // the sway, in start columns
        const cs = Math.floor(FC + (c + 0.5 - FC) * inv - dx), rs = Math.floor((FH + (2 * r + 1 - FH) * inv) / 2);
        if (cs < 0 || cs >= cols || rs < 0 || rs >= rows) continue;
        const j = rs * cols + cs, g = L.mk[j];
        if (!g || Math.floor(FC + (cs + 0.5 + dx - FC) * k) !== c || Math.floor((FH + (2 * rs + 1 - FH) * k) / 2) !== r) continue;
        glyph[i] = g;
        ink[i] = nearest(lerp(L.mc[j * 3], CR[pb], v), lerp(L.mc[j * 3 + 1], CG[pb], v), lerp(L.mc[j * 3 + 2], CB[pb], v));
      }
    }

    // Characters drawn at their size each frame, where what they belong to is
    // in front: put(id, colour, heavy) gives a put for line().
    const put = (id, R, G, B, heavy) => (c, r, g) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const i = r * cols + c, pa = 2 * r * cols + c, pb = pa + cols;
      if (OWN[pa] !== id && OWN[pb] !== id) return;
      const v = Math.max(MISTA[pa], MISTA[pb]);
      if (v > 0.55) return;
      glyph[i] = g; ink[i] = nearest(lerp(R, CR[pb], v), lerp(G, CG[pb], v), lerp(B, CB[pb], v)); bold[i] = heavy;
    };
    // The temple in ink: each eave from tip to tip, turning up at the ends,
    // the gate's roof edges, its two pillars and the banner's point.
    function templeMarks(z, t) {
      const kH = grow(HALL, z), kG = grow(GATE, z), eave = put(HALLK, 50, 58, 66, 1), ridge = put(HALLK, 60, 68, 76, 0);
      for (let n = 0; n < 4; n++) {
        const [top, , half, , flat] = TIERS[n], x0 = n === 3 ? SIDE : HX, P = PROFILE[n];
        let c0 = 0, r0 = 0;
        for (let j = 0; j <= 20; j++) {
          const u = j / 10 - 1, y = P.low[Math.min(P.low.length - 1, (Math.abs(u) * half * RES) | 0)] - 2, c1 = colAt(x0 + u * half, kH), r1 = rowAt(y, kH) / 2;
          if (j) line(c0, r0, c1, r1, eave);
          c0 = c1; r0 = r1;
        }
        const a = colAt(x0 - half * flat, kH), b = colAt(x0 + half * flat, kH), r = rowAt(top + 3, kH) / 2;
        if (b - a > 3) line(a, r, b, r, ridge);
      }
      for (const x of [GX - 27, GX + 27]) line(colAt(x, kG), rowAt(768, kG) / 2, colAt(x, kG), rowAt(832, kG) / 2, put(GATEK, 14, 17, 20, 1));
      for (const side of [-1, 1]) line(colAt(GX, kG), rowAt(690, kG) / 2, colAt(GX + side * 80, kG), rowAt(GABLE_TOP[80 * RES], kG) / 2, put(GATEK, 56, 64, 72, 1));
      const swing = 0.07 * Math.sin(t * 2.4) + 0.025 * Math.sin(t * 5.3 + 1), tip = put(GATEK, 150, 164, 176, 0);
      tip(Math.floor(colAt(BX - Math.sin(swing) * (BL - 4), kG)), Math.floor(rowAt(BY + BL - 6, kG) / 2), VEE);
    }
    // The steps' edges, where the stairs are in front: a dash or a low line
    // where one edge crosses a row, a double line where two do.
    function stepMarks(z) {
      const stone = put(GROUND, 98, 108, 114, 0);
      for (let r = 0; r < rows; r++) {
        const yA = groundY(YT + (2 * r) / S, z), yB = groundY(YT + (2 * r + 2) / S, z);
        if (yA < 834 || yB > 965) continue;
        const DA = GC / (yA - GV), DB = GC / (yB - GV), nA = Math.floor(DA / STEP), nB = Math.floor(DB / STEP);
        if (nA === nB) continue;
        const f = (DA - nA * STEP) / (DA - DB), g = nA - nB > 1 ? EQ : f > 0.55 ? LOW : DASH;
        const ym = (yA + yB) / 2, D = GC / (ym - GV), k = D / (D - z), [mid, half] = stairs(ym);
        for (let c = Math.ceil(colAt(mid - half * 0.96, k)); c < colAt(mid + half * 0.96, k); c++) if (hash(c, nA) < 0.85) stone(c, r, g);
      }
    }
    // Branches in ink: drawn at their size, swaying with their sheet.
    function branches(L, list, t, R, G, B) {
      const k = L.k, pen = put(L.id, R, G, B, 1);
      for (const pts of list) for (let j = 1; j < pts.length; j++) {
        const [x0, y0] = pts[j - 1], [x1, y1] = pts[j];
        line(colAt(x0 + sway(L, x0, y0, t), k), rowAt(y0, k) / 2, colAt(x1 + sway(L, x1, y1, t), k), rowAt(y1, k) / 2, pen);
      }
    }
    // Falling water in characters, down the middle of each fall: [across, top, foot].
    function fallMarks(id, k, list, t) {
      const cell = 2 / (S * k), water = put(id, 236, 242, 245, 0);
      for (const [x, top, foot] of list) {
        const c = Math.floor(colAt(x, k));
        if (c < 0 || c >= cols) continue;
        for (let r = Math.max(0, Math.floor(rowAt(top + 20, k) / 2)); r <= Math.min(rows - 1, rowAt(foot - 30, k) / 2); r++) {
          const n = Math.floor((yAt(2 * r + 1, k) - FLOW * t) / cell);
          water(c, r, FALLING[((n % 8) + 8) % 8]);
        }
      }
    }
    // The wide fall's water in characters, in grey along its darker strands, each column at its own phase.
    function curtainMarks(k, t) {
      const cell = 2 / (S * k), water = put(CURTAIN, 132, 146, 154, 0);
      for (let r = Math.max(0, Math.floor(rowAt(1066, k) / 2)); r < rows; r++) {
        const y = yAt(2 * r + 1, k), n = Math.floor((y - FLOW * 1.4 * t) / cell);
        for (let c = Math.max(0, Math.floor(colAt(92, k))); c <= Math.min(cols - 1, colAt(224, k)); c++) {
          if (strand(xAt(c + 0.5, k), y, t) < 0.36) water(c, r, FALLING[(((n + c * 3) % 8) + 8) % 8]);
        }
      }
    }
    // Drops of spray rising where the wide waterfall lands.
    function sprayMarks(k, t) {
      const [sx, sy, rx, ry] = SPRAY, cell = 2 / (S * k);
      for (let r = Math.max(0, Math.floor(rowAt(sy - ry, k) / 2)); r < rows; r++) {
        const y = yAt(2 * r + 1, k), n = Math.floor((y + 34 * t) / cell);
        for (let c = Math.max(0, Math.floor(colAt(sx - rx, k))); c <= Math.min(cols - 1, colAt(sx + rx, k)); c++) {
          const x = xAt(c + 0.5, k), i = r * cols + c, p = (2 * r + 1) * cols + c;
          if (glyph[i] !== 32 || Math.hypot((x - sx) / rx, (y - sy) / ry) > 0.8 || hash(c * 3 + 1, n) > 0.1) continue;
          glyph[i] = hash(c, n * 5) < 0.5 ? HIGH : DOT; ink[i] = nearest(CR[p] + 18, CG[p] + 16, CB[p] + 14);
        }
      }
    }
    // Wisps in the mist: the first two cells of a slot of five, drifting with
    // it. Where a ring of the bell crosses the mist they crowd, shivering.
    function wisps(t) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, p = (2 * r + 1) * cols + c, m = MISTA[p], ring = ringing && RING[p] > 0 ? RING[p] : 0;
        if (glyph[i] !== 32 || m < 0.3 - 0.6 * ring || m > 0.85) continue;
        const u = c - t * (1.5 + (r / rows) * 4) + (ring > 0.1 ? Math.round(Math.sin(t * 47 + r)) : 0), slot = Math.floor(u / 5), lift = 14 + 50 * ring;
        if (u - slot * 5 < 2 && hash(slot, r * 7) < 0.08 + 1.4 * ring) { glyph[i] = WAVE; ink[i] = nearest(CR[p] + lift, CG[p] + lift, CB[p] + lift); }
      }
    }

    // The pilgrim this frame: how far off it is, its middle column and the
    // half row its feet stand on, columns and half rows to its height, how
    // high its moving foot is and which foot that is, and how far it has
    // bowed. It is never less than three half rows tall, so that it reads on
    // a small screen.
    const walker = { D: 0, c: 0, h: 0, wide: 0, tall: 0, lift: 0, lead: 1, bow: 0 };
    function placeWalker(s, z) {
      const D = climbed(s), k = grow(D, z), n = Math.min(s, T.top) / STRIDE;
      walker.D = DEPTH[WALKERK] = D;
      walker.c = colAt(across(D), k); walker.h = rowAt(GV + GC / D, k);
      walker.tall = Math.max(3, ((WALKER * 100) / D) * k * S); walker.wide = walker.tall * q;
      walker.lift = s < T.top ? Math.sin(Math.PI * (n % 1)) : 0; walker.lead = Math.floor(n) & 1 ? 1 : -1;
      walker.bow = smooth(T.bow, T.bow + 0.3, s) * smooth(T.bow + 1.2, T.bow + 0.8, s);
    }
    // Seen from behind, so it has no face: the traveller of the ink
    // paintings, a wide straw hat (a broad brim, a low crown) over a straw
    // cape that flares like a bell, both dark against the stone, and its
    // legs under the cape, the moving one lifted to the next step. u across
    // and v up from its feet, in its heights; a bow folds it forward above
    // the waist. At its size on a phone the brim and the crown are a half
    // row each.
    const HAT = 1, CAPE = 2, LEG = 3;
    const WEAR = [null, [40, 48, 44], [27, 32, 37], [20, 24, 28]];
    function walkerPart(u, v) {
      if (v > 0.45) v = 0.45 + (v - 0.45) / (1 - 0.35 * walker.bow);
      const a = Math.abs(u);
      if (v >= 0.86) return v < 1 && a < 0.26 - 1.1 * (v - 0.86) ? HAT : 0;
      if (v >= 0.75) return a < 0.44 ? HAT : 0;
      if (v >= 0.08) return a < 0.17 + 0.11 * smooth(0.72, 0.12, v) ? CAPE : 0;
      for (const side of [-1, 1]) if (Math.abs(u - 0.08 * side) < 0.05 && v >= (side === walker.lead ? 0.07 * walker.lift : 0)) return LEG;
      return 0;
    }
    // Painted among the layers by how far off it is, each half cell tested at
    // sixteen points so that it moves smoothly; the hat's crown and the
    // cape's left side catch the light.
    function walkerPaint() {
      const { c: mid, h: feet, wide, tall } = walker;
      const hA = Math.max(0, Math.floor(feet - tall)), hB = Math.min(H2 - 1, Math.floor(feet));
      const cA = Math.max(0, Math.floor(mid - 0.45 * wide)), cB = Math.min(cols - 1, Math.floor(mid + 0.45 * wide));
      for (let r = hA; r <= hB; r++) for (let c = cA; c <= cB; c++) {
        let n = 0, R = 0, G = 0, B = 0;
        for (let k = 0; k < 16; k++) {
          const u = (c + 0.125 + 0.25 * (k & 3) - mid) / wide, v = (feet - r - 0.125 - 0.25 * (k >> 2)) / tall, what = walkerPart(u, v);
          if (!what) continue;
          const lit = what === HAT ? 26 * smooth(0.88, 0.98, v) : what === CAPE ? 12 * smooth(0, -0.15, u) : 0;
          n++; R += WEAR[what][0] + lit; G += WEAR[what][1] + lit; B += WEAR[what][2] + lit;
        }
        if (n) over(r * cols + c, R / n, G / n, B / n, n / 16, WALKERK);
      }
    }
    // A character drawn where nothing nearer than D is in front, paling into the mist.
    const near = (D, R, G, B) => (c, r, g) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const i = r * cols + c, pb = (2 * r + 1) * cols + c, v = 0.6 * MISTA[pb];
      if (DEPTH[OWN[pb]] < D || v > 0.5) return;
      glyph[i] = g; ink[i] = nearest(lerp(R, CR[pb], v), lerp(G, CG[pb], v), lerp(B, CB[pb], v)); bold[i] = 1;
    };
    // Its staff in ink, planted beside it, with no step's edge drawn across it.
    function walkerMarks() {
      const { c: mid, h: feet, wide, tall, D } = walker;
      for (let r = Math.max(0, Math.floor((feet - tall) / 2)); r <= Math.min(rows - 1, Math.floor(feet / 2)); r++) {
        for (let c = Math.max(0, Math.floor(mid - 0.45 * wide)); c <= Math.min(cols - 1, Math.floor(mid + 0.45 * wide)); c++) {
          if (OWN[2 * r * cols + c] === WALKERK || OWN[(2 * r + 1) * cols + c] === WALKERK) glyph[r * cols + c] = 32;
        }
      }
      line(mid - (0.36 + 0.05 * walker.lift) * wide, feet / 2, mid - 0.3 * wide, (feet - 1.08 * tall) / 2, near(D, 18, 22, 26));
    }

    // The crests drawn as well, so that a toll reads on a small screen: broken
    // rings of pale strokes in the air about the pavilion, each stroke from
    // the way the ring runs there (- along the top and bottom, ( ) at the
    // sides, / \ between), with gaps that stay in place for all of one
    // crest's life. They fade out as they leave the mesa (by RING_FAR) and as
    // the valley mist rises, and cross nothing nearer than the mesa; the mist
    // in front pales them. A glint at the bell as it is struck.
    function ringMarks(s) {
      const rising = 1 - smooth(T.rise, T.thin, s);
      const mark = (c, r, g, lift) => {
        if (c < 0 || c >= cols || r < 0 || r >= rows) return;
        const i = r * cols + c, pb = (2 * r + 1) * cols + c, v = 0.6 * MISTA[pb];
        if (OWN[pb] === GROUND || DEPTH[OWN[pb]] < mesa.D || v > 0.5) return;
        const a = lift * (1 - v);
        glyph[i] = g; bold[i] = 0; ink[i] = nearest(lerp(CR[pb], WHITE[0], a), lerp(CG[pb], WHITE[1], a), lerp(CB[pb], WHITE[2], a));
      };
      for (const [R, , str, id] of crests) {
        const rad = R * bell.per, lift = rising * Math.min(1, 0.35 + 0.8 * str) * smooth(RING_FAR, 0.6 * RING_FAR, R);
        if (str < 0.12 || rad < 2 || lift < 0.05) continue;
        const n = Math.ceil(4 * Math.PI * rad * Math.max(1, q));
        for (let k = 0; k < n; k++) {
          const a = (2 * Math.PI * k) / n, sa = Math.sin(a), ca = Math.cos(a);
          if (hash(Math.floor((14 * k) / n), id) < 0.3) continue;
          const g = Math.abs(sa) > 0.92 ? DASH : Math.abs(ca) > 0.92 ? (ca > 0 ? CLOSE : OPEN) : sa * ca > 0 ? SLASH : BACK;
          mark(Math.floor(bell.c + q * rad * ca), Math.floor((bell.h + rad * sa) / 2), g, lift);
        }
      }
      if (bell.flash > 0.3) mark(Math.floor(bell.c), Math.floor(bell.h / 2), STAR, 1);
    }

    // The birds the first toll startles from the tree: each leaves the crown as
    // the ring reaches it and climbs away up and to the left over the temple,
    // drawing off into the distance. A stroke each, its wings beating (v, -,
    // ^); three strokes once one is near enough to span them.
    function birds(s, z, t) {
      for (let i = 0; i < BIRDS.length; i++) {
        const [x0, y0, after, vx, vy, vd] = BIRDS[i], a = s - T.bell - after;
        if (a <= 0) continue;
        const D = 84 + vd * a, k = grow(D, z), c = colAt(x0 - vx * a - 10 * a * a, k), r = rowAt(y0 - vy * a + 14 * a * a + 7 * Math.sin(a * 5 + i), k) / 2;
        const span = ((SPAN * 100) / (D - z)) * SX, beat = Math.sin(2 * Math.PI * (FLAP * t + i * 0.37)), pen = near(D, 22, 26, 30);
        const pose = beat > 0.3 ? 0 : beat < -0.3 ? 2 : 1, w = WINGS[pose], cc = Math.floor(c), rr = Math.floor(r);
        if (span < 1.2) pen(cc, rr, LONE[pose]);
        else { pen(cc - 1, rr, w[0]); pen(cc, rr, w[1]); pen(cc + 1, rr, w[2]); }
      }
    }

    // The handover: the valley mist thickens and rises, and the sky's mist
    // comes down, until they meet over the roofs, the last thing left; then
    // the mist thins away to the page in drifting holes.
    const ORDER = new Float32Array(N); // when each half cell is covered: 0 first, 1 the roofs
    {
      const roofs = rowAt(660, grow(HALL, TRAVEL));
      for (let r = 0, p = 0; r < H2; r++) for (let c = 0; c < cols; c++, p++) {
        const d = (r - roofs) / H2, away = d > 0 ? d * 1.6 : -d * 1.15, side = Math.abs(c - FC) / cols;
        ORDER[p] = clamp01(1 - away * 1.5 - side * 0.35 + 0.18 * (tex(c * 0.25, r * 0.5) - 0.5));
      }
    }
    function rise(s, t) {
      const k = clamp01((s - T.rise) / (T.thin + 0.25 - T.rise)) * 1.25;
      for (let p = 0; p < N; p++) {
        const a = smooth(ORDER[p] - 0.02, ORDER[p] + 0.2, k);
        if (a <= 0) continue;
        const n = tex((p % cols) * 0.3 - t * 3, ((p / cols) | 0) * 0.6);
        veil(p, lerp(MISTC[0], WHITE[0], n), lerp(MISTC[1], WHITE[1], n), lerp(MISTC[2], WHITE[2], n), a);
      }
    }
    function thin(s, t) {
      const k = 1.45 * clamp01((s - T.thin) / (T.end - 0.05 - T.thin)) - 0.12;
      for (let r = 0, p = 0; r < H2; r++) for (let c = 0; c < cols; c++, p++) {
        const o = 0.15 + 0.55 * ORDER[p] + 0.45 * (tex(c * 0.35 - t * 5, r * 0.6) - 0.5);
        const left = 1 - smooth(o, o + 0.3, k);
        if (left >= 1) continue;
        const level = Math.floor(left * 9 + DITHER[p] / GRAIN + 0.5);
        paint[p] = level >= 9 ? paint[p] : level > 0 ? WASH + level : 0;
      }
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
        const p = (2 * r + 1) * cols + c;
        if (!paint[p] || paint[p] > WASH) glyph[i] = 32;
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED, z = travel(s); // where that is in the story, and how far the camera has come
        CR.fill(0); CG.fill(0); CB.fill(0); MISTA.fill(0); OWN.fill(0);
        for (const L of sheets) L.k = grow(L.D, z);
        placeWalker(s, z); rings(s, z);
        const wd = walker.D; // the pilgrim is painted between the layers it stands between
        lay(back, t); lay(peak, t); mist(0, z, t);
        lay(mesa, t); thinFalls(mesa, t); mist(1, z, t);
        ground(z); temple(z, t);
        if (wd >= BANK) walkerPaint();
        bank(s, z);
        if (wd < BANK && wd >= MISTS[2][0]) walkerPaint();
        mist(2, z, t);
        if (wd < MISTS[2][0] && wd >= boulder.D) walkerPaint();
        lay(tree, t); lay(cliff, t); thinFalls(cliff, t); lay(veg, t); lay(boulder, t);
        if (wd < boulder.D) walkerPaint();
        mist(3, z, t);
        lay(lltree, t); lay(ledge, t); thinFalls(ledge, t); curtain(ledge.k, t); mist(4, z, t); lay(pine, t);
        if (ringing) glow();
        if (s > T.rise) rise(s, t);
        marks(t); templeMarks(z, t); stepMarks(z); walkerMarks();
        branches(tree, TREE_INK, t, 70, 78, 80); branches(lltree, LL_B.slice(0, 1), t, 26, 30, 32); branches(pine, PINE_B, t, 14, 17, 19);
        fallMarks(WATER, cliff.k, cliff.falls, t); fallMarks(WATER, mesa.k, mesa.falls, t); fallMarks(WATER, ledge.k, ledge.falls, t); curtainMarks(ledge.k, t);
        sprayMarks(ledge.k, t); if (ringing) ringMarks(s); birds(s, z, t); wisps(t);
        for (let p = 0; p < N; p++) { const d = DITHER[p]; paint[p] = nearest(CR[p] + d, CG[p] + d, CB[p] + d); }
        if (s > T.thin) thin(s, t);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: the textures, the leaves, the far pillars and
  // the cliffs off to the sides of a wide screen; `freezeAt` holds one moment
  // (in seconds) on screen instead of playing. Reduced motion holds the
  // opening view, before the camera sets off.
  const film = { length: LENGTH, still: 0.45, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
