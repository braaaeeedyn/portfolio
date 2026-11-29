/*
 * Fireflies over the lotus pond: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="firefly-pond.js"></script>
 *   <script>FireflyPond.play().then(showThePage);</script>
 *
 * Dim twilight over a wide lotus pond. A small, square wooden pavilion with a
 * pyramid roof and a finial stands on the far shore right of the middle, its
 * lattice windows glowing amber, between two tall dark garden rocks. A low
 * zigzag walkway with railings crosses the pond toward it, one small figure
 * standing on it; a low dark mountain sits on the horizon on the left, and
 * dark foliage hangs in at the top right. Round lotus leaves float on the
 * still blue-teal water, which mirrors the pavilion, the rocks and the dusky
 * purple sky, and pale lilac-white lotus flowers rise among them. Teal lights
 * pulse by the rocks and the walkway, and a few warm lights glint on the
 * water. The camera holds, then glides straight toward the pavilion, low over
 * the lotus, until the pavilion is 1.4 times as large, and the nearest leaves
 * and flowers pass out of the bottom of the picture. As it goes, twenty
 * teal-white fireflies rise one at a time from the leaves and drift up and
 * away toward the pavilion, blinking, and the three nearest lotus buds open
 * one after another. Then a teal and violet haze rises off the pond, covers
 * everything, the pavilion's glow last, and thins away to the page. Five
 * seconds (LENGTH, below).
 *
 * The world is set out in metres from where the camera starts: x across, y up
 * from the water, z ahead, and a frame height spans a metre a metre off. The
 * camera moves in a straight line toward the pavilion, so everything grows
 * about the point on the horizon above it, the nearer the faster. Every half
 * cell is worked out in colour, hazed by its distance, and dithered onto the
 * palette. The whole film is a pure function of time: createScene().render(t)
 * fills a grid of characters and the colours behind them, and the stage
 * (ascii-stage.js) paints that grid on a canvas.
 */
const FireflyPond = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description.
  const T = {
    glide: 2,    // the camera starts forward, and the first firefly rises from the leaves
    flies: 6,    // the last of the fireflies has risen
    buds: 4,     // the first of the three nearest buds starts to open; the others follow a second apart
    open: 2,     // how long each takes to open
    calm: 8,     // from here the pavilion glows steadily
    rise: 9.7,   // a twilight haze rises off the pond
    stop: 10,    // the camera has come to rest
    whole: 10.7, // the haze has covered everything, the pavilion's glow last
    end: 11.5,   // and has thinned away to the page
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // The world, in metres. A thing w metres wide and d metres off is w / d
  // frame heights wide, where the source frame is one frame height tall.
  const SOURCE = 1280 / 529;        // the source frame's width
  const HZ = 0.3;                   // the horizon, down from the source frame's top, level with the camera
  const EYE = 5.8;                  // the camera's height above the water
  const DP = 40, PX = 22.7;         // how far off the pavilion's middle is, and how far right
  const FX = PX / DP;               // where that is across the picture: everything grows about this column
  const GLIDE = DP * (1 - 1 / 1.4); // how far the camera comes, which makes the pavilion 1.4 times as large
  const SHORE = 166;                // how far off the far shore is
  const AIR = 120;                  // metres of air that veil about two thirds of what is behind them

  // How far the camera has come at story time s: an even glide from T.glide
  // to T.stop, getting up to speed in half a second and coming to rest in 0.7.
  function glide(s) {
    const a = 0.5, b = 0.7, span = T.stop - T.glide, w = Math.max(0, Math.min(span, s - T.glide)), v = GLIDE / (span - (a + b) / 2);
    return w < a ? (v * w * w) / (2 * a) : w < span - b ? v * (w - a / 2) : GLIDE - (v * (span - w) ** 2) / (2 * b);
  }

  // Colours. Scenery is found by colour: a half cell's colour is worked out,
  // dithered, and the nearest of these taken (see `nearest`). Twilight only:
  // deep blue, violet, dusky purple, teal, dark green, lilac-white, amber.
  // `swatch` adds a run of colours to INK and gives the index of the first.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const SKY = swatch('#101328', '#151a33', '#1b203d', '#212647', '#282c50', '#30335a', '#393b63', '#43446c', '#4e4e75', '#5a587e', '#676387', '#756f90'); // deep blue overhead to lilac at the horizon
  const MIST = swatch('#2a384c', '#344456', '#3f5062', '#4b5c6e', '#58687a'); // the cool blue-grey of the far shore and the haze
  const DEEP = swatch('#0a171c', '#0e1f25', '#12282e', '#173138', '#1c3b42', '#23464c', '#2b5257'); // the pond close by, deep teal
  const SHEEN = swatch('#323e5a', '#3b4866', '#465372', '#525f7e', '#5f6b8a', '#6d7896'); // the sky's sheen on the water farther off
  const STONE = swatch('#13142a', '#1a1c33', '#22253d', '#2b2f48', '#363a54', '#424661', '#50536f', '#60627e'); // rock and old wood, dusky blue-violet
  const LEAF = swatch('#0b1712', '#0f1f18', '#14281e', '#193124', '#1f3b2b', '#264633', '#2f523b', '#3a5f44', '#486e4f'); // lotus leaves, deep shade to the lit rim
  const LOTUS = swatch('#4b4776', '#625e90', '#7c78aa', '#9894c4', '#b5b2dc', '#d1cfee', '#e9e8fa', '#fbfaff'); // flowers, violet shade to lilac-white
  const AMBER = swatch('#2f1d27', '#46272b', '#60352d', '#7e472f', '#9e5b31', '#bd7337', '#d88e42', '#eca951', '#f8c66a', '#ffdf94', '#fff0c4'); // the pavilion's wood and lamplight
  const TEAL = swatch('#2b7a78', '#3f9c96', '#5fbdb3', '#8ad9ce', '#bcf1e8', '#eafffa'); // the teal lights and the fireflies
  const SCENERY = INK.length;
  // The haze thinning away to the page at the end, in six strengths each:
  // teal, violet, the dusk blue it is high in the sky, and the pavilion's
  // amber seen through it.
  const thinned = (rgb, n) => Array.from({ length: n }, (_, i) => `rgba(${rgb},${((i + 1) / (n + 1)).toFixed(3)})`);
  const VEIL = swatch(...thinned('35,70,76', 6), ...thinned('78,76,116', 6), ...thinned('42,45,84', 6)) - 1; // VEIL + 1 to + 6 teal, + 7 to + 12 violet, + 13 to + 18 dusk
  const EMBER = swatch(...thinned('216,142,66', 6)) - 1;
  const RGB = INK.map((c) => (c[0] === '#' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : [0, 0, 0]));
  const LAMP = [255, 168, 78], GLEAM = [96, 226, 204]; // amber lamplight and teal light, added over what they fall on

  // The nearest colour of the scenery to every colour, at five bits a channel
  // (green counts most, as it does to the eye). Made once, when first needed.
  let LUT = null;
  function nearest() {
    if (LUT) return LUT;
    LUT = new Uint8Array(32768);
    for (let i = 0; i < 32768; i++) {
      const r = (i >> 10) * 8 + 4, g = ((i >> 5) & 31) * 8 + 4, b = (i & 31) * 8 + 4;
      let best = 1, far = Infinity;
      for (let k = 1; k < SCENERY; k++) {
        const [R, G, B] = RGB[k], d = 2 * (r - R) * (r - R) + 4 * (g - G) * (g - G) + 3 * (b - B) * (b - B);
        if (d < far) { far = d; best = k; }
      }
      LUT[i] = best;
    }
    return LUT;
  }
  const q5 = (v) => (v <= 0 ? 0 : v >= 255 ? 31 : v >> 3);
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, EQUAL, HASH, STAR, PLUS, COLON, RING, HAT, SEMI, QUOTE] = code("|/\\_-'`,.~=#*+:o^;\"");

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

  // The pavilion, on its front at z = DP, in metres across from its middle (u)
  // and up from the water (v): which part is there. A pyramid roof of dark
  // tiles rises from eaves that sweep up at the corners to a slender finial;
  // under it a beam, two bays of lattice windows lit from inside, the warm
  // room below them behind a balustrade, three posts, and a stone platform on
  // stilts. pu and pv are the metres a column and a half row span there, so
  // that the posts and the finial never grow thinner than a cell.
  const SPIRE = 1, ROOF = 2, TIP = 3, EAVE = 4, SOFFIT = 5, BEAM = 6, POST = 7, WINDOW = 8, ROOM = 9, RAIL = 10, BASE = 11;
  function pavilionAt(u, v, pu, pv) {
    const a = Math.abs(u);
    if (v > 11.3 || v < 0 || a > 6.7) return 0;
    if (v >= 10.25) return a < Math.max(v < 10.75 ? 0.32 : 0.13, pu * 0.55) ? SPIRE : 0;
    const eave = 6.25 + 1.05 * smooth(0.62, 1, a / 6.5) ** 2, top = 10.3 - 3.1 * Math.min(1, a / 6.5) ** 0.72;
    if (a <= 6.5 && v >= eave - Math.max(0.42, pv) && v <= Math.max(top, eave)) return a > 5.9 && v < eave + 0.5 ? TIP : v < eave ? EAVE : ROOF;
    if (a > 5.4 || v >= eave) return 0;
    if (v >= 5.75) return a < 5.2 ? SOFFIT : 0;
    const post = Math.max(0.22, pu * 0.55);
    if (v >= 1.85 && a <= 4.8) {
      if (a < post || Math.abs(a - 4.6) < post) return POST;
      if (v >= 5.1) return BEAM;
      if (v >= 3.75) return WINDOW;
      if (v >= 2.6) return ROOM;
      return RAIL;
    }
    if (v >= 0.6) return a <= 5.3 ? BASE : 0;
    return Math.abs(a - 4.5) < post || Math.abs(a - 1.6) < post ? POST : 0; // stilts down into the water
  }

  // Tall weathered garden rocks on either side of the pavilion: how far off
  // each stands, and the lumps it is heaped from, [across, down, half width,
  // half height] in the source frame. The last two stand beyond the source
  // frame's sides, for a wider screen.
  const ROCKS = [
    [46, [[0.28, 0.4, 0.12, 0.028], [0.225, 0.372, 0.055, 0.035], [0.31, 0.36, 0.07, 0.05], [0.27, 0.318, 0.045, 0.04], [0.195, 0.336, 0.03, 0.014], [0.292, 0.28, 0.034, 0.042], [0.285, 0.24, 0.022, 0.032], [0.287, 0.212, 0.015, 0.018]]],
    [37, [[0.85, 0.44, 0.11, 0.025], [0.8, 0.405, 0.05, 0.035], [0.885, 0.4, 0.065, 0.04], [0.952, 0.365, 0.026, 0.055], [0.957, 0.318, 0.016, 0.02], [0.765, 0.42, 0.03, 0.025]]],
    [70, [[-1.42, 0.37, 0.07, 0.022], [-1.4, 0.345, 0.035, 0.03], [-1.37, 0.318, 0.016, 0.022]]],
    [64, [[1.62, 0.375, 0.08, 0.02], [1.58, 0.35, 0.04, 0.03], [1.6, 0.322, 0.02, 0.024]]],
  ];
  // The zigzag walkway: its corners as (x, z), from the left bank to the
  // pavilion's platform; the heights of its deck, of the underside of its
  // beam, and of its railing; and the one figure standing on it, (x, z).
  const WALK = [[-34, 37], [-24, 37], [-19, 33], [-3, 33], [1, 36.5], [10, 36.5], [13, 38.2], [17.6, 38.2]];
  const DECK = 0.62, FOOT = 0.36, RAILH = 1.3, FIGURE = [-4.5, 33];
  // Teal lights: small stone lanterns by the rocks and at the walkway's
  // start, and one standing in the water in front of it: [x, height of the light, z].
  const LANTERNS = [[17.9, 1.6, 42], [30.4, 2.2, 37], [4.95, 0.62, 25], [-32.2, 0.9, 38], [-29.6, 0.85, 38.4]];
  // A few tiny warm lights floating on the water at mid distance on the left: [across, down] in the source frame.
  const GLINTS = [[-0.62, 0.664], [-0.47, 0.674], [-0.4, 0.668], [-0.24, 0.688]];
  // The three lotus buds nearest the camera, in the order they open: [across,
  // as seen at the start; how far off; how high the flower stands on its
  // stem]. The glide carries the nearest leaves out of the bottom of the
  // picture before story second 4, so these stand farther out, in the middle
  // of the pond at the start: each just far enough that the glide brings it
  // down into the lower part of the picture, larger and larger, as it opens,
  // and carries it out of the bottom only after it has opened.
  const BUDS = [[0.12, 13, 2.4], [0.76, 14.6, 2.5], [0.36, 16.2, 2.3]];
  const BLOOM = 0.62; // their petals' length, in metres
  // The tree whose foliage hangs in at the top right: how far off it stands,
  // and its clumps of leaves, [across, down, half width, half height] in the
  // source frame. Those above the source frame are its canopy, for a taller
  // screen, so that there too the foliage hangs from the top corner.
  const TREE = 13;
  const CLUMPS = [
    [1.17, -0.05, 0.2, 0.1], [1.0, -0.005, 0.09, 0.06], [0.89, -0.03, 0.07, 0.045], [1.08, 0.07, 0.07, 0.055], [1.21, 0.12, 0.06, 0.07], [0.95, 0.055, 0.04, 0.04],
    [1.15, -0.25, 0.14, 0.15], [1.07, -0.45, 0.1, 0.12], [1.2, -0.62, 0.17, 0.17], [1.1, -0.85, 0.12, 0.15], [1.22, -1.05, 0.2, 0.2], [1.12, -1.3, 0.16, 0.2],
  ];

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2, cells = cols * rows, lut = nearest();
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N);
    // This frame's colour of every half cell, 0 to 255 a channel; where
    // something keeps a colour of its own by name; and where open water shows.
    const RC = new Float32Array(N), GC = new Float32Array(N), BC = new Float32Array(N), fix = new Uint8Array(N), wet = new Uint8Array(N);

    // The source frame is wider than most screens. A screen at least as wide
    // sees its full height, with more pond, shore and rocks at the sides. A
    // narrower one is sized to its width, a little larger so the pavilion keeps
    // its size, and sees more sky above and pond below; a narrow one also looks
    // a little right of the middle, to keep the pavilion and both rocks.
    const wide = cols / (rows * aspect), tall = clamp01((SOURCE - wide) / (SOURCE - 0.5));
    const FW = wide >= SOURCE ? rows * aspect : (cols * (1 + 0.6 * tall ** 1.5)) / SOURCE; // columns to a frame height
    const FH = (FW * 2) / aspect;                                       // and half rows
    const XS = 0.4 * smooth(0.45, 1, tall);                             // the frame's x at the middle of the screen
    const Y0 = Math.min(0, (1 - H2 / FH) / 2);                          // and its y at the top
    const Xc = Float32Array.from({ length: cols }, (_, c) => XS + (c + 0.5 - cols / 2) / FW); // each column's place in the frame
    const Yh = Float32Array.from({ length: H2 }, (_, h) => Y0 + (h + 0.5) / FH);             // and each half row's
    const colOf = (X) => cols / 2 + (X - XS) * FW, rowOf = (Y) => (Y - Y0) * FH;            // and back again
    const hz = Math.max(0, Math.min(H2, Math.ceil(rowOf(HZ) - 0.5)));                        // the first half row below the horizon

    // A soft texture that repeats, for cloud, rock, leaves, ripples and haze:
    // TS texels square, read smoothly between them.
    const TS = 128, TEX = new Float32Array(TS * TS);
    const looped = (x, y, p, salt) => {
      const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
      const at = (i, j) => hash((((i % p) + p) % p) + salt, ((j % p) + p) % p);
      return lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
    };
    for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
      let n = 0;
      for (let o = 0, f = 8, a = 0.57; o < 3; o++, f *= 2, a /= 2) n += a * looped((i / TS) * f, (j / TS) * f, f, seed * 131 + o * 17);
      TEX[j * TS + i] = n;
    }
    const tex = (u, v) => {
      const xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
      const x0 = xi & (TS - 1), x1 = (xi + 1) & (TS - 1), y0 = (yi & (TS - 1)) * TS, y1 = ((yi + 1) & (TS - 1)) * TS;
      return lerp(TEX[y0 + x0] + (TEX[y0 + x1] - TEX[y0 + x0]) * fx, TEX[y1 + x0] + (TEX[y1 + x1] - TEX[y1 + x0]) * fx, fy);
    };
    const dither = Float32Array.from({ length: N }, (_, p) => (BAYER[((((p / cols) | 0) & 3) << 2) | (p % cols & 3)] + 0.5) / 16 - 0.5);

    // Colour. `lay` puts colour (r, g, b) over half cell p, covering it by a;
    // whatever mostly covers a half cell hides any character in its cell and
    // any colour kept there by name. `layAlong` lays the colour x of the way
    // along a ramp, seen through f of the air; `keep` keeps palette colour k
    // by name; `shine` adds light over whatever is there.
    const [HR, HG, HB] = RGB[MIST + 2];
    const airAt = (d) => 1 - Math.exp(-Math.max(0, d) / AIR); // how much of a thing d metres off the air hides
    function lay(p, r, g, b, a) {
      if (a >= 1) { RC[p] = r; GC[p] = g; BC[p] = b; } else { RC[p] += (r - RC[p]) * a; GC[p] += (g - GC[p]) * a; BC[p] += (b - BC[p]) * a; }
      if (a > 0.2) fix[p] = 0;
      if (a > 0.5) { wet[p] = 0; const h = (p / cols) | 0; glyph[(h >> 1) * cols + p - h * cols] = 32; }
    }
    const tone = [0, 0, 0];
    function along(K, n, x) {
      const i = Math.max(0, Math.min(n - 1.001, x)), j = Math.floor(i), f = i - j, A = RGB[K + j], B = RGB[K + j + 1];
      tone[0] = A[0] + (B[0] - A[0]) * f; tone[1] = A[1] + (B[1] - A[1]) * f; tone[2] = A[2] + (B[2] - A[2]) * f;
      return tone;
    }
    const layAlong = (p, K, n, x, f, a = 1) => { const A = along(K, n, x); lay(p, A[0] + (HR - A[0]) * f, A[1] + (HG - A[1]) * f, A[2] + (HB - A[2]) * f, a); };
    const keep = (p, k) => { const A = RGB[k]; lay(p, A[0], A[1], A[2], 1); fix[p] = k; };
    const shine = (p, L, a) => { RC[p] += L[0] * a; GC[p] += L[1] * a; BC[p] += L[2] * a; };
    // Characters: `mark` sets one, and `over` gives a colour for one over half
    // cell p: that half cell's colour moved toward palette colour k by `by`.
    const inkOf = (r, g, b) => lut[(q5(r) << 10) | (q5(g) << 5) | q5(b)];
    const over = (p, k, by) => { const A = RGB[k]; return inkOf(RC[p] + (A[0] - RC[p]) * by, GC[p] + (A[1] - GC[p]) * by, BC[p] + (A[2] - BC[p]) * by); };
    function mark(c, r, ch, colour, heavy = 0) { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = ch; ink[i] = colour; bold[i] = heavy; } }
    // A soft round light added over everything within about two radii of
    // (cc, hh), in columns and half rows.
    function halo(cc, hh, rc, rh, L, a) {
      for (let h = Math.max(0, Math.floor(hh - 2 * rh)); h <= Math.min(H2 - 1, hh + 2 * rh); h++) {
        const v = (h + 0.5 - hh) / rh;
        for (let c = Math.max(0, Math.floor(cc - 2 * rc)), p = h * cols + c; c <= Math.min(cols - 1, cc + 2 * rc); c++, p++) {
          const u = (c + 0.5 - cc) / rc, w = Math.exp(-u * u - v * v) * a;
          if (w > 0.01) shine(p, L, w);
        }
      }
    }

    // The lamplight flickers softly, and from T.calm it settles to a steady glow.
    const flicker = (s, t) => 1 + (0.06 * Math.sin(t * 7.3) + 0.045 * Math.sin(t * 12.1 + 1.3) + 0.08 * (noise(t * 2.7, 5.5) - 0.5)) * lerp(1, 0.35, smooth(T.calm - 0.5, T.calm + 0.5, s));
    const pulse = (t, i) => 0.62 + 0.38 * Math.sin(t * 2.3 + i * 1.9); // the teal lights, slowly

    // The sky, worked out once: deep blue overhead, dusky purple lower down,
    // paling to lilac at the horizon behind the pavilion and to a cool
    // blue-grey low on the left; and soft bands of cloud, wider than the
    // screen by as far as they drift.
    const SKYC = new Float32Array(hz * cols * 3), GLOWC = new Float32Array(hz * cols);
    const DRIFT = 0.014; // frame heights a second (on screen) the clouds drift to the right
    const DRIFTS = Math.ceil(DRIFT * LENGTH * FW) + 2, CW = cols + DRIFTS, CLOUDS = new Float32Array(hz * CW);
    for (let h = 0, p = 0; h < hz; h++) {
      const up = HZ - Yh[h];
      for (let c = 0; c < cols; c++, p++) {
        const X = Xc[c], glow = Math.exp(-(((X - 0.78) / 0.6) ** 2) - ((up - 0.06) / 0.2) ** 2), cool = (1 - smooth(-0.3, 0.45, X)) * (1 - smooth(0, 0.14, up));
        const [r, g, b] = along(SKY, 12, 9.4 - 9 * smooth(0, 0.62, up) - 1.2 * smooth(0.6, 1.6, up) + 2.2 * glow);
        const [mr, mg, mb] = RGB[MIST + 2];
        SKYC[p * 3] = lerp(r, mr, cool * 0.75); SKYC[p * 3 + 1] = lerp(g, mg, cool * 0.75); SKYC[p * 3 + 2] = lerp(b, mb, cool * 0.75);
        GLOWC[p] = glow;
      }
      for (let i = 0; i < CW; i++) {
        const X = XS + (i - DRIFTS + 0.5 - cols / 2) / FW;
        CLOUDS[h * CW + i] = 0.62 * tex(X * 16 + 9, up * 80) + 0.38 * tex(X * 5 + 40, up * 26 + 13);
      }
    }
    function drawSky(t) {
      const sh = DRIFT * t * FW, k = Math.floor(sh), f = sh - k;
      for (let h = 0, p = 0; h < hz; h++) {
        const up = HZ - Yh[h], band = smooth(0.015, 0.09, up) * (0.45 + 0.55 * Math.sin(up * 17 + 0.8) ** 2), row = h * CW + DRIFTS - k;
        for (let c = 0; c < cols; c++, p++) {
          let r = SKYC[p * 3], g = SKYC[p * 3 + 1], b = SKYC[p * 3 + 2];
          const n = CLOUDS[row + c] * (1 - f) + CLOUDS[row + c - 1] * f, cover = band * smooth(0.5, 0.68, n);
          if (cover > 0) {
            const w = along(SKY, 12, 3.2 + 4.5 * GLOWC[p] + 5 * smooth(0.5, 0.8, n) * smooth(0.3, 0, up));
            r += (w[0] - r) * cover; g += (w[1] - g) * cover; b += (w[2] - b) * cover;
          }
          RC[p] = r; GC[p] = g; BC[p] = b;
          if (h & 1 && cover > 0.35 && cover < 0.6 && hash(Math.floor((c - sh) / 4), h + 7) < 0.1) mark(c, h >> 1, DASH, over(p, SKY + 11, 0.3));
        }
      }
    }

    // The pond, found along each half cell's ray down to it: deep teal close
    // by, taking on the sky's sheen farther off. Its ripples are fixed to the
    // water (at the place each point was seen at the start), drift gently, and
    // show as a few ~ and - that come on with the camera. Past the leaves, the
    // lotus far out is a mottled band.
    // The half row each column of water mirrors what stands in it about, the
    // half row of the top of what stands there, the far shore's waterline,
    // about which the sky beyond everything is mirrored, and the ripples'
    // light on the water.
    const mline = new Float32Array(cols), tops = new Float32Array(cols), RIP = new Float32Array(N);
    let mfar = 0;
    function drawWater(t, camZ, camX) {
      for (let h = hz; h < H2; h++) {
        const d = EYE / Math.max(1e-4, Yh[h] - HZ), z = camZ + d, Ys = HZ + EYE / z, far = smooth(55, 90, d), r = h >> 1;
        const [r0, g0, b0] = along(DEEP, 7, 1.2 + 4.6 * smooth(4, 45, d)), sheen = 0.7 * smooth(10, 90, d);
        const [sr, sg, sb] = along(SHEEN, 6, 2 + 3 * smooth(20, 120, d));
        const br = lerp(r0, sr, sheen), bg = lerp(g0, sg, sheen), bb = lerp(b0, sb, sheen);
        for (let c = 0, p = h * cols; c < cols; c++, p++) {
          const Xs = (camX + Xc[c] * d) / z, n = tex(Xs * 34 + t * 0.35, Ys * 160 - t * 0.2);
          const lift = (n - 0.5) * 34 * (1 - far * 0.6);
          RC[p] = br + lift * 0.8; GC[p] = bg + lift; BC[p] = bb + lift * 1.1; RIP[p] = lift;
          wet[p] = 1;
          if (far > 0) {
            const lc = far * smooth(0.5, 0.68, tex(Xs * 70 + 20, Ys * 420));
            if (lc > 0.05) { layAlong(p, LEAF, 9, 2 + 3 * tex(Xs * 150, Ys * 600), airAt(d) * 0.8, lc); wet[p] = lc > 0.5 ? 0 : 1; }
          }
          if (h & 1 && d < 60 && n > 0.62 && hash(Math.floor(Xs * 55), Math.floor(Ys * 190)) < 0.16) mark(c, r, n > 0.68 ? WAVE : DASH, over(p, SHEEN + 5, 0.5));
        }
      }
    }

    // The far distance, scarcely moving as the camera comes on: one low dark
    // mountain left of the middle, faint hills along the rest of the horizon,
    // and the far shore, a dark band of low trees and lotus with a few pale
    // specks, hazed and low in detail. Its waterline is where the open water
    // mirrors about.
    const mountain = (X) => 0.034 * Math.exp(-(((X + 0.56) / 0.11) ** 2)) + 0.016 * Math.exp(-(((X + 0.36) / 0.2) ** 2)) + 0.01 * Math.exp(-(((X + 0.95) / 0.3) ** 2));
    const hills = (X) => 0.003 + 0.012 * tex(X * 7 + 3, 11) ** 2 * (0.35 + smooth(0.2, 1, Math.abs(X - 0.2)));
    function drawFar(camZ) {
      const km = 900 / (900 - camZ), ks = SHORE / (SHORE - camZ), fs = airAt(SHORE - camZ) * 0.55, wl = HZ + EYE / (SHORE - camZ);
      const h0 = Math.max(0, Math.floor(rowOf(HZ - 0.05 * km))), h1 = Math.min(H2 - 1, Math.ceil(rowOf(wl)));
      mfar = rowOf(wl);
      for (let c = 0; c < cols; c++) {
        const Xm = FX + (Xc[c] - FX) / km, Xs = FX + (Xc[c] - FX) / ks;
        const peak = HZ - mountain(Xm) * km, ridge = HZ - hills(Xm) * km, crest = HZ + (0.014 - 0.012 * tex(Xs * 40, 5) - 0.008 * tex(Xs * 9, 21)) * ks;
        mline[c] = mfar;
        for (let h = h0, p = h * cols + c; h <= h1; h++, p += cols) {
          const Y = Yh[h];
          if (Y > wl) break;
          if (Y >= crest) layAlong(p, MIST, 5, 0.2 + 1.8 * tex(Xs * 90, Y * 300) * smooth(wl, crest, Y), fs);
          else if (Y >= peak) layAlong(p, STONE, 8, 1.4 + 0.8 * tex(Xm * 50, Y * 200), 0.3);
          else if (Y >= ridge) layAlong(p, MIST, 5, 2.6 + 0.8 * tex(Xm * 30, 7), 0.2);
          else continue;
          if (h & 1 && Y > crest && hash(Math.floor(Xs * FW * 1.3), h) < 0.025) mark(c, h >> 1, DOT, hash(c, 5) < 0.5 ? LOTUS + 4 : TEAL + 3);
        }
      }
    }

    // The garden rocks, through the lens: heaped from rounded lumps, worn into
    // folds and holes, dark blue-violet, lit by the sky from above and warmed
    // on the side toward the pavilion. Holes show as o, the folds as : and ;.
    function drawRock([D, lumps], s, t, camZ) {
      const d = D - camZ, k = D / d, f = airAt(d) * 0.7, base = HZ + EYE / D;
      let xa = Infinity, xb = -Infinity, ya = Infinity;
      for (const [cx, cy, rx, ry] of lumps) { xa = Math.min(xa, cx - rx * 1.2); xb = Math.max(xb, cx + rx * 1.2); ya = Math.min(ya, cy - ry * 1.2); }
      const c0 = Math.max(0, Math.floor(colOf(FX + (xa - FX) * k))), c1 = Math.min(cols - 1, Math.ceil(colOf(FX + (xb - FX) * k)));
      const h0 = Math.max(0, Math.floor(rowOf(HZ + (ya - HZ) * k))), h1 = Math.min(H2 - 1, Math.floor(rowOf(HZ + (base - HZ) * k)));
      for (let h = h0; h <= h1; h++) {
        const Y = HZ + (Yh[h] - HZ) / k;
        for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
          const X = FX + (Xc[c] - FX) / k;
          let best = -9, nx = 0, ny = 0;
          for (let i = 0; i < lumps.length; i++) { const L = lumps[i], u = (X - L[0]) / L[2], v = (Y - L[1]) / L[3], e = 1 - u * u - v * v; if (e > best) { best = e; nx = u; ny = v; } }
          const grain = tex(X * 150 + D, Y * 60), pit = tex(X * 260 + 40, Y * 170 + D);
          if (best + 0.4 * (grain - 0.5) < 0) continue;
          tops[c] = Math.min(tops[c], h);
          const hole = pit > 0.68 && best > 0.25;
          const lit = clamp01(0.5 - 0.42 * ny - 0.2 * nx + 0.45 * (grain - 0.5) - (hole ? 0.5 : 0));
          layAlong(p, STONE, 8, 6.8 * lit * lit, f); // dark, but for the tops that catch the sky
          shine(p, LAMP, 0.09 * Math.exp(-(((X - FX) / 0.17) ** 2)) * clamp01(0.4 + 0.6 * nx * Math.sign(FX - X)));
          if (h & 1 && hole && pit > 0.72) mark(c, h >> 1, RING, over(p, STONE, 0.6));
          else if (h & 1 && hash(c, h + D) < 0.07) mark(c, h >> 1, hash(h, c) < 0.5 ? COLON : SEMI, over(p, STONE + 6, 0.35));
        }
      }
      const wl = rowOf(HZ + EYE / d);
      for (let c = c0; c <= c1; c++) if (wet[Math.min(H2 - 1, Math.max(0, Math.floor(wl) - 1)) * cols + c] === 0) mline[c] = Math.max(mline[c], wl);
    }

    // The pavilion, through the lens. Its windows and its room are not hazed:
    // they are the warmest light in the picture, and flicker like lamplight.
    const above = new Uint8Array(cols);
    function drawPavilion(s, t, camZ) {
      const d = DP - camZ, k = DP / d, f = airAt(d) * 0.55, fl = flicker(s, t), pu = d / FW, pv = d / FH;
      const c0 = Math.max(0, Math.floor(colOf(FX - (6.8 / DP) * k))), c1 = Math.min(cols - 1, Math.ceil(colOf(FX + (6.8 / DP) * k)));
      const h0 = Math.max(0, Math.floor(rowOf(HZ - (11.4 - EYE) / d))), h1 = Math.min(H2 - 1, Math.ceil(rowOf(HZ + EYE / d)));
      above.fill(0);
      for (let h = h0; h <= h1; h++) {
        const v = EYE - (Yh[h] - HZ) * d, eave = 6.25;
        for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
          const u = (Xc[c] - FX) * d, part = pavilionAt(u, v, pu, pv);
          if (part === ROOF) {
            const top = 10.3 - 3.1 * Math.min(1, Math.abs(u) / 6.5) ** 0.72;
            layAlong(p, AMBER, 11, 0.8 + 1.8 * clamp01((top - v) / (top - eave)) + ((((u * 1.6) % 1) + 1) % 1 < 0.3 ? 0.7 : 0), f);
          } else if (part === WINDOW) {
            const bar = ((((u + 0.15) * 2.6) % 1) + 1) % 1 < 0.2 || (((v - 3.75) * 2.6) % 1) < 0.18;
            layAlong(p, AMBER, 11, (bar ? 6.6 : 8.9) + (fl - 1) * 9, 0);
          } else if (part === ROOM) layAlong(p, AMBER, 11, 6.9 + (fl - 1) * 7 - 1.2 * clamp01((3.4 - v) / 0.8), 0);
          else if (part) layAlong(p, part === SPIRE ? AMBER : part === BASE ? STONE : AMBER, 11, part === SPIRE ? 4.2 : part === TIP ? 6.2 : part === EAVE ? 4.6 : part === SOFFIT ? 2.4 + 1.6 * clamp01((6.2 - v) / 0.5) : part === BEAM ? 2.2 : part === POST ? 1.4 : part === RAIL ? 2 : 2.4 + 3.4 * smooth(1.3, 1.85, v), part === BASE ? f * 1.4 : f);
          if (!part) { above[c] = 0; continue; }
          tops[c] = Math.min(tops[c], h);
          if (h & 1) {
            const r = h >> 1, same = part === above[c];
            if (part === WINDOW && same) mark(c, r, HASH, over(p, AMBER + 4, 0.7));
            else if (part === RAIL && same) mark(c, r, EQUAL, over(p, AMBER + 7, 0.55));
            else if (part === ROOF && !above[c]) mark(c, r, u < -0.3 ? SLASH : u > 0.3 ? BACK : HAT, over(p, AMBER + 6, 0.5));
            else if (part === ROOF && same && hash(c, r) < 0.35) mark(c, r, BAR, over(p, AMBER + 4, 0.4));
            else if (part === SPIRE && !above[c]) mark(c, r, BAR, over(p, AMBER + 7, 0.5));
            else if (part === POST && same && pu * 0.8 > 0.22) mark(c, r, BAR, over(p, AMBER + 1, 0.5));
          }
          above[c] = part;
        }
      }
      const wl = rowOf(HZ + EYE / d), ca = Math.floor(colOf(FX - (5.3 / DP) * k)), cb = Math.ceil(colOf(FX + (5.3 / DP) * k));
      for (let c = Math.max(0, ca); c <= Math.min(cols - 1, cb); c++) mline[c] = Math.max(mline[c], wl);
    }

    // The low bank at the left where the walkway starts: dark earth and
    // rounded stones in the haze, with a pale stone landing.
    const BANK = 38;
    function drawBank(s, t, camZ) {
      const d = BANK - camZ, k = BANK / d, f = airAt(d) * 0.75, wl = HZ + EYE / BANK;
      const c1 = Math.min(cols - 1, Math.ceil(colOf(FX + (-0.86 - FX) * k)));
      for (let c = 0; c <= c1; c++) {
        const X = FX + (Xc[c] - FX) / k, top = 0.418 - 0.012 * tex(X * 30, 31) + 0.04 * smooth(-1.0, -0.86, X);
        if (top >= wl) continue;
        const h0 = Math.max(0, Math.floor(rowOf(HZ + (top - HZ) * k)));
        tops[c] = Math.min(tops[c], h0);
        for (let h = h0; h <= Math.min(H2 - 1, rowOf(HZ + (wl - HZ) * k)); h++) {
          const Y = HZ + (Yh[h] - HZ) / k, p = h * cols + c, slab = X > -1.02 && X < -0.88 && Y > 0.428 && Y < 0.44;
          layAlong(p, STONE, 8, slab ? 5.4 : 0.6 + 2.4 * tex(X * 120, Y * 160), slab ? f * 0.5 : f);
        }
        mline[c] = Math.max(mline[c], rowOf(HZ + EYE / d));
      }
    }

    // The walkway, one run of it at a time: the face of its deck, pale old
    // wood; posts every few metres; and its top rail, a line of glyphs.
    function drawWalk(i, s, t, camZ, camX) {
      const [ax, az] = WALK[i], [bx, bz] = WALK[i + 1], f = airAt((az + bz) / 2 - camZ) * 0.8;
      const ca = colOf((ax - camX) / (az - camZ)), cb = colOf((bx - camX) / (bz - camZ));
      for (let c = Math.max(0, Math.floor(Math.min(ca, cb))); c <= Math.min(cols - 1, Math.max(ca, cb)); c++) {
        const X = Xc[c], u = (X * (az - camZ) - (ax - camX)) / (bx - ax - X * (bz - az));
        if (!(u >= 0 && u <= 1)) continue;
        const d = az + u * (bz - az) - camZ, top = rowOf(HZ + (EYE - DECK) / d), low = rowOf(HZ + (EYE - FOOT) / d), post = (u * Math.hypot(bx - ax, bz - az)) % 2.6 < Math.max(0.2, d / FW);
        for (let h = Math.max(0, Math.floor(top)); h < Math.min(H2, Math.ceil(low)); h++) {
          const cover = Math.min(h + 1, low) - Math.max(h, top);
          if (cover > 0.15) layAlong(h * cols + c, STONE, 8, h < top + 0.6 ? 6.6 : 4.6, f, Math.min(1, cover * 1.5));
        }
        const rail = rowOf(HZ + (EYE - RAILH) / d); // the railing: its posts, and the lattice between them, which the water shows through
        for (let h = Math.max(0, Math.floor(rail)); h < Math.min(H2, Math.floor(top)); h++) layAlong(h * cols + c, STONE, 8, post ? 3.4 : 5.4, f, post ? 0.8 : 0.3);
        tops[c] = Math.min(tops[c], Math.floor(rail));
        mline[c] = Math.max(mline[c], rowOf(HZ + EYE / d));
      }
      const pa = rowOf(HZ + (EYE - RAILH) / (az - camZ)) / 2, pb = rowOf(HZ + (EYE - RAILH) / (bz - camZ)) / 2;
      const colour = inkOf(...along(STONE, 8, 7).map((v, j) => lerp(v, [HR, HG, HB][j], f)));
      line(ca, pa, cb, pb, (c, r, g) => mark(c, r, g, colour));
    }
    // The figure on the walkway: a few cells, dark hair over a pale lilac robe, still.
    function drawFigure(s, t, camZ, camX) {
      const [x, z] = FIGURE, d = z - camZ, c = Math.floor(colOf((x - camX) / d)), feet = rowOf(HZ + (EYE - DECK) / d), tall = (1.6 / d) * FH;
      const half = Math.max(0, Math.round((0.24 / d) * FW - 0.5));
      for (let h = Math.max(0, Math.floor(feet - tall)); h < Math.min(H2, Math.floor(feet)); h++) {
        for (let cc = c - half; cc <= c + half; cc++) if (cc >= 0 && cc < cols) keep(h * cols + cc, h < feet - tall * 0.82 ? STONE + 1 : LOTUS + 3);
      }
    }

    // A teal lantern: a dark stone post with a light at its top that pulses
    // slowly. Its glow and its reflection are added in `drawLights`.
    function drawLantern(i, s, t, camZ, camX) {
      const [x, y, z] = LANTERNS[i], d = z - camZ, c = Math.floor(colOf((x - camX) / d)), h = Math.floor(rowOf(HZ + (EYE - y) / d));
      if (c < 0 || c >= cols || h < 0 || h >= H2) return;
      const post = Math.ceil(((y * 0.9) / d) * FH);
      for (let k = 1; k <= post && h + k < H2; k++) layAlong((h + k) * cols + c, STONE, 8, 2.5, airAt(d) * 0.6);
      keep(h * cols + c, TEAL + (pulse(t, i) > 0.6 ? 5 : 4));
      mark(c, h >> 1, pulse(t, i) > 0.7 ? STAR : RING, TEAL + 5, 1);
    }

    // The water mirrors what stands behind it, upside down about each column's
    // waterline: the far shore, the rocks, the pavilion and the walkway; and
    // the sky beyond them about the far shore's waterline in every column, so
    // that it runs on unbroken from one column to the next. It mirrors most
    // at a glance across the water, less where the mirrored sky runs off the
    // top of the picture, and softly: each point is two columns' colour,
    // wavering with the ripples, and darker, the brightest things the most,
    // so that the lamplit windows show in it as a warm glow and not as a
    // second pavilion. The ripples' marks stay on it: they are on the water.
    // How strongly each half row of water mirrors, and the sway's part that
    // depends on the column (it is sin(h * 0.75 + t * 1.9 + c * 0.11), split
    // so that only the row's part is worked out each frame).
    const KMIR = Float32Array.from({ length: H2 }, (_, h) => 0.4 + 0.45 * smooth(4, 30, EYE / Math.max(1e-4, Yh[h] - HZ)));
    const SWS = Float32Array.from({ length: cols }, (_, c) => Math.sin(c * 0.11)), SWC = Float32Array.from({ length: cols }, (_, c) => Math.cos(c * 0.11));
    function drawMirror(t) {
      for (let h = Math.max(hz, Math.ceil(mfar - 0.5)); h < H2; h++) {
        const sa = Math.sin(h * 0.75 + t * 1.9), ca = Math.cos(h * 0.75 + t * 1.9), y = h + 0.5;
        for (let c = 0, p = h * cols; c < cols; c++, p++) {
          const m = mline[c];
          if (y < m || !wet[p]) continue;
          const about = 2 * m - y < tops[c] ? mfar : m, from = 2 * about - y; // the half row mirrored here: past what stands in the column, the sky, about the far shore
          const src = Math.max(0, Math.floor(from)), k = KMIR[h] * (0.6 + 0.4 * clamp01(from / 6));
          const sway = (sa * SWC[c] + ca * SWS[c]) * Math.min(1.8, 0.2 + (y - about) * 0.06), sc = Math.min(cols - 2, Math.max(0, Math.floor(c + sway)));
          const q = src * cols + sc, r = RC[q] + RC[q + 1], g = GC[q] + GC[q + 1], b = BC[q] + BC[q + 1], dim = 0.45 / (1 + (r + g + b) / 1000);
          const warm = clamp01(((r - b) / (r + 1)) * 2), w = RIP[p] * 0.7; // a warm colour darkens toward red, as the amber ramp does, not toward olive; and the ripples break it up
          RC[p] += (r * dim + w - RC[p]) * k; GC[p] += (g * dim * (1 - 0.22 * warm) + w - GC[p]) * k; BC[p] += (b * dim * (1 - 0.1 * warm) + w * 1.1 - BC[p]) * k;
        }
      }
    }

    // Light in the dusk: the pavilion's soft amber glow round its windows and
    // the long, broken column of it on the water below; the teal lanterns'
    // glows and their reflections; and the warm lights glinting on the water.
    function drawLights(s, t, camZ, camX) {
      const d = DP - camZ, fl = flicker(s, t), cw = colOf(FX), hw = rowOf(HZ + (EYE - 4.3) / d), wl = rowOf(HZ + EYE / d);
      halo(cw, hw, (6 / d) * FW, (3.4 / d) * FH, LAMP, 0.22 * fl);
      halo(cw, hw, (2.6 / d) * FW, (1.6 / d) * FH, LAMP, 0.14 * fl);
      const span = (4.2 / d) * FW, reach = (24 / d) * FH;
      for (let h = Math.max(hz, Math.ceil(wl)); h < Math.min(H2, wl + reach); h++) {
        const r = h >> 1, d2 = EYE / Math.max(1e-4, Yh[h] - HZ), fade = (1 - (h + 0.5 - wl) / reach) ** 1.4 * fl, zn = (camZ + d2) * 2.4 + t * 0.5;
        for (let c = Math.max(0, Math.floor(cw - span * 1.6)); c <= Math.min(cols - 1, cw + span * 1.6); c++) {
          const p = h * cols + c, u = (c + 0.5 - cw) / span, most = Math.exp(-u * u * 1.4) * fade;
          if (most < 0.08 || !wet[p]) continue;
          const a = most * smooth(0.45, 0.75, tex((camX + Xc[c] * d2) * 0.9, zn));
          if (a > 0.08) { const A = along(AMBER, 11, 1.5 + 3.5 * a); lay(p, A[0], A[1], A[2], Math.min(0.6, a)); } // streaks of amber, not amber light added to teal water, which would turn it olive
          if (h & 1 && a > 0.35 && hash(c, h + Math.floor(t * 3)) < 0.3) mark(c, r, a > 0.55 ? BAR : COLON, AMBER + 7);
        }
      }
      LANTERNS.forEach(([x, y, z], i) => {
        const dl = z - camZ, cc = colOf((x - camX) / dl), hh = rowOf(HZ + (EYE - y) / dl), b = pulse(t, i);
        halo(cc, hh, Math.max(1.3, (0.9 / dl) * FW), Math.max(1.3, (0.9 / dl) * FH), GLEAM, 0.3 * b);
        const hm = rowOf(HZ + (EYE + y) / dl), sh = Math.max(1, (0.25 / dl) * FH); // its reflection: a short soft streak about its mirror point
        if (cc >= 0 && cc < cols) for (let h = Math.max(hz, Math.floor(hm - 2 * sh)); h < Math.min(H2, hm + 2 * sh); h++) {
          const p = h * cols + Math.floor(cc);
          if (wet[p]) shine(p, GLEAM, 0.35 * b * Math.exp(-(((h + 0.5 - hm) / sh) ** 2)));
        }
      });
      GLINTS.forEach(([X0, Y0], i) => {
        const D = EYE / (Y0 - HZ), dl = D - camZ;
        if (dl < 1) return;
        const c = Math.floor(colOf((X0 * D - camX) / dl)), h = Math.floor(rowOf(HZ + EYE / dl)), b = 0.5 + 0.5 * Math.sin(t * 3.1 + i * 2.3);
        if (c < 0 || c >= cols || h < 0 || h >= H2) return;
        halo(c + 0.5, h + 0.5, 1.4, 1.1, LAMP, 0.2 * b);
        if (b > 0.55) mark(c, h >> 1, b > 0.85 ? STAR : DOT, AMBER + 9);
      });
    }

    // The lotus. Round leaves float on the water, laid on a grid that widens
    // with distance wherever `want` asks for them: thick along the bottom of
    // the picture and across the left of the pond, in patches farther out
    // and along the walkway, and few on the open water in the middle, which
    // mirrors the sky and the pavilion. A few near ones stand up out of the
    // water on their stems. Flowers rise among them: open ones close by, buds
    // only farther off than the three nearest.
    const want = (X, Y) => {
      const front = 0.85 * smooth(0.79, 0.93, Y), left = smooth(-0.1, -0.5, X) * smooth(0.46, 0.53, Y);
      const patch = smooth(0.55, 0.7, tex(X * 9 + 5, Y * 24)) * smooth(0.43, 0.47, Y), along = smooth(0.44, 0.47, Y) * smooth(0.52, 0.47, Y) * 0.55;
      const open = 1 - 0.88 * smooth(-0.45, -0.2, X) * smooth(1.15, 0.9, X) * smooth(0.47, 0.52, Y) * smooth(0.84, 0.74, Y);
      return clamp01(Math.max(front, left * 0.85, patch * 0.8, along) * open);
    };
    const LEAVES = [], FLOWERS = [];
    for (let z = 2.4; z < 64; ) {
      const step = 0.95 + 0.04 * z;
      for (let x = -1.55 * z; x < 1.85 * z; x += step) {
        const lx = x + R(0, step), lz = z + R(0, step), X = lx / lz, Y = HZ + EYE / lz;
        if (rand() >= want(X, Y)) continue;
        const raised = lz < 22 && rand() < 0.13, r = Math.min(1.5, step) * R(0.34, 0.52);
        LEAVES.push({ x: lx, z: lz, y: raised ? R(0.35, 1.1) : 0, r, tilt: raised ? R(0.3, 0.7) : 0, ph: R(0, 6.28), notch: rand() < 0.6 ? R(0.9, 2.2) : 0 });
        const chance = lz < 12 ? 0.14 : lz < 17.5 ? 0 : X < -0.05 ? 0.12 : 0.05;
        if (rand() < chance) {
          const open = lz < 12 || rand() < 0.55;
          FLOWERS.push({ x: lx + R(-0.3, 0.3) * r, z: lz - 0.05, y: open ? R(0.12, 0.45) : R(0.6, 1.3), size: open ? R(0.36, 0.5) : R(0.26, 0.34), open: open ? 1 : 0, key: -1, ph: R(0, 6.28), spin: R(0, 1) });
        }
      }
      z += step;
    }
    BUDS.forEach(([X, D, y], i) => {
      FLOWERS.push({ x: X * D, z: D, y, size: BLOOM, open: 0, key: i, ph: R(0, 6.28), spin: R(0, 1) });
      for (let k = 0; k < 4; k++) {
        const up = rand() < 0.5;
        LEAVES.push({ x: X * D + R(-1.6, 1.6), z: D + R(-0.8, 1.2), y: up ? R(0.3, 0.9) : 0, r: R(0.45, 0.65), tilt: up ? R(0.3, 0.6) : 0, ph: R(0, 6.28), notch: up ? 0 : R(0.9, 2.2) });
      }
    });

    // A leaf: a flat round disc, found along each half cell's ray to it, so
    // that it is drawn true however near it comes. Dark green, a little
    // lighter toward its far side, with a rim of light along the far edge, a
    // shadowed near edge and faint veins from the middle; a notch toward the
    // camera on some. A raised one is tilted toward the camera, stands on its
    // stem and sways a little.
    function drawLeaf(L, s, t, camZ, camX) {
      const dz = L.z - camZ, r = L.r;
      if (dz < r + 0.5) return; // passing under the camera, out of the bottom of the picture
      const sway = L.y > 0 ? 0.05 * Math.sin(t * 1.3 + L.ph) : 0, lx = L.x + sway - camX, lift = EYE - L.y, tn = L.tilt, cs = Math.cos(Math.atan(tn));
      const qn = dz - r * cs, qf = dz + r * cs, hf = rowOf(HZ + (lift - r * tn * cs) / qf), hn = rowOf(HZ + (lift + r * tn * cs) / qn);
      const half = (hn - hf) / 2, across = (r / dz) * FW, mid = (hf + hn) / 2, cx = colOf(lx / dz);
      // One too far off to fill a half row or a column is drawn that large and
      // fainter, so that it does not flicker as it moves.
      const tall = Math.max(1, 0.7 / half), wide = Math.max(1, 0.7 / across), faint = 1 / Math.sqrt(tall * wide);
      const c0 = Math.max(0, Math.floor(Math.min(colOf((lx - r) / qn), colOf((lx - r) / qf), cx - 0.7))), c1 = Math.min(cols - 1, Math.ceil(Math.max(colOf((lx + r) / qn), colOf((lx + r) / qf), cx + 0.7)));
      const h0 = Math.max(hz, Math.floor(Math.min(hf, mid - 0.7))), h1 = Math.min(H2 - 1, Math.ceil(Math.max(hn, mid + 0.7)));
      if (c0 > c1 || h0 > h1) return;
      const f = airAt(dz), size = Math.min(across, half), notch = size > 2 ? L.notch : 0, veined = size > 4;
      if (L.y > 0) { // its stem, down to the water
        const sc = Math.floor(colOf((L.x - camX) / dz));
        if (sc >= 0 && sc < cols) for (let h = Math.max(0, Math.floor(rowOf(HZ + lift / dz))); h < Math.min(H2, rowOf(HZ + EYE / dz)); h++) layAlong(h * cols + sc, LEAF, 9, 2.2, f, 0.8);
      }
      for (let h = h0; h <= h1; h++) {
        const dy = Yh[h] - HZ + tn;
        if (dy <= 1e-4) continue;
        const q = (lift + dz * tn) / dy, v = (dz - q) / (r * cs * tall); // where along the leaf, far edge -1 to near edge 1, the ray through this half row meets it
        if (v < -1 || v > 1) continue;
        for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
          const u = (Xc[c] * q - lx) / (r * wide), e = u * u + v * v;
          if (e > 1) continue;
          const ang = Math.atan2(v, u);
          if (notch && v > 0.1 && Math.abs(ang - notch) < 0.2) continue;
          let lit = 3.4 - 0.8 * v + 0.9 * (tex(L.x * 5 + u * 2, L.z * 5 + v * 2) - 0.5) + (L.y > 0 ? 0.7 : 0);
          if (e > 0.75 && v < 0.2) lit += 2.4 * smooth(0.75, 0.95, e); // the rim, catching the sky
          else if (e > 0.8 && v > 0.3) lit -= 1.2; // the near edge, in shadow
          else if (veined && Math.cos(ang * 9 + L.ph) > 0.9 && e > 0.04) lit += 0.8;
          layAlong(p, LEAF, 9, lit, f, clamp01((1 - Math.sqrt(e)) * size * 1.4 + 0.45) * faint);
        }
      }
      if (size > 3) for (let c = c0; c <= c1; c++) { // a line of light along its far rim
        const u = (Xc[c] * dz - lx) / r;
        if (Math.abs(u) > 0.8) continue;
        const back = r * cs * Math.sqrt(1 - u * u), y = rowOf(HZ + (lift - back * tn) / (dz + back)) / 2, rr = Math.floor(y), fr = y - rr;
        if (hash(c, rr + L.ph * 7) < 0.55) mark(c, fr < 0.3 ? rr - 1 : rr, fr < 0.3 || fr > 0.7 ? LOW : DASH, LEAF + 8);
      }
    }

    // A lotus flower whose base is at column cx, half row cy, with sx columns
    // and sy half rows to the metre, seen from e radians above. Its petals,
    // eight outer and six inner, are blades `size` metres long that leave the
    // base leaning out and curve along their length: a closed bud's lean out a
    // little and curve back in to a point; an open flower's lean far out and
    // cup up at the tips. Each is drawn as a fan of points, the farthest petal
    // first, in lilac-white, violet at the base and the tips. The seed head
    // shows amber once it has opened.
    const PET = [];
    function bloom(cx, cy, sx, sy, o, e, size, f, spin) {
      const ce = Math.cos(e), se = Math.sin(e), oo = smooth(0, 0.8, o), oi = smooth(0.2, 1, o), big = Math.max(sx, sy);
      PET.length = 0;
      for (let i = 0; i < 14; i++) {
        const inner = i >= 8, az = (inner ? (i - 8 + 0.25) / 6 : (i + 0.5) / 8) * 2 * Math.PI + spin, q = inner ? oi : oo;
        const th = inner ? lerp(0.24, 0.55, q) : lerp(0.42, 1.02, q), bend = inner ? lerp(-0.48, -0.3, q) : lerp(-0.8, -0.38, q);
        const L = size * (inner ? 0.78 : 1), W = size * (inner ? lerp(0.13, 0.2, q) : lerp(0.14, 0.26, q));
        const rm = (Math.cos(th) - Math.cos(th + bend * 0.5)) / bend * L, ym = (Math.sin(th + bend * 0.5) - Math.sin(th)) / bend * L;
        PET.push([Math.sin(az) * rm * ce + ym * se, az, th, bend, L, W]);
      }
      if (o > 0.35 && size * big > 3) PET.push([size * 0.1 * se + 0.001, -1]); // the seed head, once there is room for it
      PET.sort((a, b) => a[0] - b[0]);
      for (const [, az, th, bend, L, W] of PET) {
        if (az < 0) { // the seed head
          const rr = size * 0.15 * smooth(0.35, 1, o), hy = cy - size * 0.18 * ce * sy;
          for (let h = Math.floor(hy - rr * se * sy - 0.5); h <= hy + rr * se * sy + 0.5; h++) for (let c = Math.floor(cx - rr * sx); c <= cx + rr * sx; c++) {
            if (c >= 0 && c < cols && h >= 0 && h < H2) layAlong(h * cols + c, AMBER, 11, 7.4, f);
          }
          continue;
        }
        const ca = Math.cos(az), sa = Math.sin(az), n = Math.max(4, Math.ceil(L * big * 1.7)), m = Math.max(2, Math.ceil(W * 2 * big * 1.7));
        const facing = sa * Math.cos(th) * ce - Math.sin(th) * se; // above 0 the camera sees the petal's outer face, below its inner face
        let r = 0, y = 0;
        for (let j = 0; j < n; j++) {
          const tt = (j + 0.5) / n, a = th + bend * tt;
          r += (Math.sin(a) * L) / n; y += (Math.cos(a) * L) / n;
          const w = W * Math.sin(Math.PI * Math.min(1, tt ** 0.85)) ** 0.75;
          const shade = (facing > 0 ? 3.1 + 1.3 * tt : 4.3 + 1.2 * tt) - 1.6 * (1 - smooth(0, 0.35, tt)) - 1.5 * smooth(0.8, 1, tt);
          for (let k = 0; k < m; k++) {
            const sw = ((k + 0.5) / m) * 2 - 1, x = ca * r - sa * sw * w, z = sa * r + ca * sw * w;
            const c = Math.floor(cx + x * sx), h = Math.floor(cy - (y * ce - z * se) * sy);
            if (c >= 0 && c < cols && h >= 0 && h < H2) layAlong(h * cols + c, LOTUS, 8, shade - 1.2 * sw * sw, f); // darker toward its edges, so the petals part
          }
        }
      }
    }
    // How open a flower is at story time s: the three nearest buds open one
    // after another, a second apart, slowly; every other flower stays as it is.
    const openness = (F, s) => (F.key < 0 ? F.open : smooth(0, 1, (s - T.buds - F.key) / T.open));
    function drawFlower(F, s, t, camZ, camX) {
      const d = F.z - camZ;
      if (d < 0.8) return;
      const o = openness(F, s), sway = (0.05 + 0.03 * F.y) * Math.sin(t * 1.25 + F.ph), sx = FW / d, sy = FH / d, f = airAt(d);
      const cx = colOf((F.x + sway - camX) / d), cy = rowOf(HZ + (EYE - F.y) / d), foot = rowOf(HZ + EYE / d), stem = colOf((F.x - camX) / d);
      const wide = F.size * 2 * sx;
      if (cx + wide < 0 || cx - wide > cols || cy - F.size * 1.2 * sy > H2 || foot < 0) return;
      for (let h = Math.max(0, Math.floor(cy)); h < Math.min(H2, foot); h++) { // the stem, leaning with the sway
        const c = Math.floor(lerp(cx, stem, (h + 0.5 - cy) / Math.max(1, foot - cy)));
        if (c >= 0 && c < cols) layAlong(h * cols + c, LEAF, 9, 2.4, f, F.key >= 0 ? 1 : 0.75);
      }
      if (wide < 2.2) { // too far off for petals: a point of lilac-white
        const c = Math.floor(cx), h = Math.floor(cy - F.size * 0.4 * sy);
        if (c < 0 || c >= cols || h < 0 || h >= H2) return;
        layAlong(h * cols + c, LOTUS, 8, o > 0.5 ? 6.2 : 5, f);
        if (wide > 1) mark(c, h >> 1, o > 0.5 ? STAR : HIGH, over(h * cols + c, LOTUS + 7, 0.6));
        return;
      }
      bloom(cx, cy, sx, sy, o, Math.atan2(EYE - F.y, d), F.size, f, F.spin);
      const top = Math.floor((cy - F.size * (o > 0.5 ? 0.75 : 1) * sy) / 2); // a glyph or two to finish it: the bud's tip, the open flower's heart
      if (o < 0.3 && wide < 9) mark(Math.floor(cx), top, HAT, over(top * 2 * cols + cols + Math.max(0, Math.min(cols - 1, Math.floor(cx))), LOTUS + 5, 0.5));
      else if (o > 0.6) mark(Math.floor(cx), Math.floor((cy - F.size * 0.25 * sy) / 2), wide > 7 ? STAR : RING, AMBER + 9, wide > 7 ? 1 : 0);
    }

    // About twenty fireflies. Each rises from a lotus leaf low in the picture
    // at the moment it is born, one at a time from T.glide to T.flies, and
    // drifts up and away toward the pavilion, meandering, settling at a height
    // of its own. Each moves away from the camera faster than the camera comes
    // on, so none ever flies at it, and none follows another. They blink on
    // screen time, so that it stays gentle.
    const FLIES = [];
    for (let i = 0; i < 20; i++) {
      const born = lerp(T.glide, T.flies, (i + 0.5 + R(-0.3, 0.3)) / 20), camZ = glide(born), camX = (camZ * PX) / DP;
      const X = lerp(Xc[0], Xc[cols - 1], 0.1 + 0.8 * ((0.37 + i * 0.618034) % 1)), Y = lerp(0.64, 0.9, (0.21 + i * 0.4142) % 1);
      const d = (EYE - 0.2) / (Y - HZ);
      let x = camX + X * d, z = camZ + d, y = 0.2, best = 2.2;
      for (const L of LEAVES) {
        const g = Math.hypot(L.x - x, L.z - z);
        if (g < best && L.z - camZ > 2) { best = g; x = L.x; z = L.z; y = L.y + 0.15; }
      }
      FLIES.push({ born, x, y, z, top: R(0.8, 6.5), lift: R(1.4, 2.6), vz: R(1.6, 2.05), vx: (PX - x) * R(0.015, 0.04), ax: R(0.3, 0.9), fx: R(0.5, 1.1), px: R(0, 6.28), ay: R(0.15, 0.4), fy: R(0.6, 1.3), py: R(0, 6.28), blink: R(1.1, 2.2), pb: R(0, 6.28) });
    }
    function drawFlies(s, t, camZ, camX) {
      for (const F of FLIES) {
        const a = s - F.born;
        if (a <= 0) continue;
        const ease = smooth(0, 1.2, a), x = F.x + F.vx * a + F.ax * Math.sin(F.fx * a + F.px) * ease, y = F.y + (F.top - F.y) * (1 - Math.exp(-a / F.lift)) + F.ay * Math.sin(F.fy * a + F.py) * ease;
        const d = F.z + F.vz * a - camZ;
        if (d < 1) continue;
        const cc = colOf((x - camX) / d), hh = rowOf(HZ + (EYE - y) / d), c = Math.floor(cc), h = Math.floor(hh);
        const b = smooth(0, 0.7, a) * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin((t * 6.283) / F.blink + F.pb)) ** 2);
        halo(cc, hh, 2, 1.8, GLEAM, 0.5 * b);
        if (c < 0 || c >= cols || h < 0 || h >= H2) continue;
        keep(h * cols + c, TEAL + (b > 0.6 ? 5 : b > 0.35 ? 4 : 3));
        mark(c, h >> 1, b > 0.7 ? STAR : b > 0.4 ? PLUS : h & 1 ? DOT : HIGH, TEAL + 5, b > 0.7 ? 1 : 0);
      }
    }

    // Dark foliage hanging in at the top right from a tree on the near bank:
    // drooping clumps of leaves with ragged edges, swaying a little, and its
    // trunk just past the source frame's right edge; near enough that the
    // glide soon carries it out of the picture.
    function drawTree(t, camZ) {
      const d = TREE - camZ;
      if (d < 1) return;
      const k = TREE / d, foot = HZ + EYE / TREE;
      const c0 = Math.max(0, Math.floor(colOf(FX + (0.8 - FX) * k))), h1 = Math.min(H2 - 1, Math.ceil(rowOf(HZ + (foot - HZ) * k)));
      for (let c = c0; c < cols; c++) {
        const X = FX + (Xc[c] - FX) / k;
        for (let h = 0, p = c; h <= h1; h++, p += cols) {
          const Y = HZ + (Yh[h] - HZ) / k, x = X + 0.006 * Math.sin(t * 1.1 + Y * 6);
          if (Math.abs(x - 1.24 - 0.025 * (Y - HZ)) < 0.024) { layAlong(p, LEAF, 9, 0.2, 0); continue; } // the trunk
          if (Y > 0.2) continue;
          let e = -1;
          for (let i = 0; i < CLUMPS.length; i++) { const K = CLUMPS[i], u = (x - K[0]) / K[2], v = (Y - K[1]) / K[3]; e = Math.max(e, 1 - u * u - v * v); }
          const n = tex(x * 80, Y * 80), fill = e + 0.5 * (n - 0.5);
          if (fill <= 0) continue;
          layAlong(p, LEAF, 9, 0.4 + 2.4 * n * smooth(0, 0.5, fill), 0);
          if (h & 1 && fill < 0.2 && hash(c, h) < 0.35) mark(c, h >> 1, hash(h, c) < 0.5 ? COMMA : QUOTE, LEAF + 4);
          else if (h & 1 && hash(c, h + 3) < 0.05) mark(c, h >> 1, SEMI, LEAF + 3);
        }
      }
    }

    // Everything that stands, at its own distance, drawn farthest first: the
    // rocks, the pavilion, the bank, the lanterns, the walkway with its
    // figure, and the lotus. The water's mirror and the lights are laid once
    // everything behind the nearest walkway is drawn, so that what is nearer
    // covers them.
    const MIRROR = 31;
    const order = [
      ...ROCKS.map((it) => [it[0], (s, t, camZ) => drawRock(it, s, t, camZ)]),
      [DP, (s, t, camZ) => drawPavilion(s, t, camZ)],
      [BANK, (s, t, camZ) => drawBank(s, t, camZ)],
      ...LANTERNS.map((it, i) => [it[2] - 0.1, (s, t, camZ, camX) => drawLantern(i, s, t, camZ, camX)]),
      ...WALK.slice(1).map((it, i) => [(WALK[i][1] + it[1]) / 2, (s, t, camZ, camX) => drawWalk(i, s, t, camZ, camX)]),
      [FIGURE[1] - 0.2, (s, t, camZ, camX) => drawFigure(s, t, camZ, camX)],
      ...LEAVES.map((it) => [it.z, (s, t, camZ, camX) => drawLeaf(it, s, t, camZ, camX)]),
      ...FLOWERS.map((it) => [it.z, (s, t, camZ, camX) => drawFlower(it, s, t, camZ, camX)]),
    ].sort((a, b) => b[0] - a[0]);

    // The handover. A twilight haze, teal and violet, rises off the pond and
    // spreads up over everything, the pavilion's glow last; then it thins
    // away to the page patch by patch, drifting, the glow last again. It is
    // teal and violet in drifts, the glow warming it to amber, and darker high
    // up, where it does not light the sky; `thinTo` is the run of see-through
    // colours each half cell thins in.
    const lag = new Float32Array(N), HAZEC = new Float32Array(N * 3), glowAt = new Float32Array(N), thinTo = new Uint8Array(N);
    const endY = HZ + (EYE - 4.3) / (DP - GLIDE), [ar, ag, ab] = RGB[AMBER + 6];
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const n = tex(Xc[c] * 24 + 300, Yh[h] * 40), g = Math.exp(-(((Xc[c] - FX) / 0.2) ** 2) - ((Yh[h] - endY) / 0.09) ** 2), up = smooth(-0.4, 0.45, Yh[h]);
      glowAt[p] = g;
      lag[p] = clamp01(0.62 * (1 - (h + 0.5) / H2) + 0.3 * (n - 0.5)) + 0.5 * g;
      const mix = Math.max(smooth(0.35, 0.65, n), smooth(0.05, 0.4, g)), w = 0.85 * smooth(0.15, 0.9, g);
      const [tr, tg, tb] = along(DEEP, 7, 3 + 2 * n + 1.6 * up), [vr, vg, vb] = along(SKY, 12, 3 + 2 * n + 4.5 * up);
      HAZEC[p * 3] = lerp(lerp(tr, vr, mix), ar, w); HAZEC[p * 3 + 1] = lerp(lerp(tg, vg, mix), ag, w); HAZEC[p * 3 + 2] = lerp(lerp(tb, vb, mix), ab, w);
      thinTo[p] = w > 0.4 ? EMBER : mix > 0.5 + dither[p] * 0.6 ? (up > 0.5 + dither[p] * 0.4 ? VEIL + 6 : VEIL + 12) : VEIL;
    }
    function rise(s) {
      const k = lerp(-0.15, 1.55, clamp01((s - T.rise) / (T.whole - T.rise)));
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        const a = smooth(lag[p], lag[p] + 0.3, k);
        if (a <= 0) continue;
        lay(p, HAZEC[p * 3], HAZEC[p * 3 + 1], HAZEC[p * 3 + 2], a);
        if (h & 1 && a > 0.3 && a < 0.8 && hash(Math.floor(c / 3 + s * 3), h >> 1) < 0.1) mark(c, h >> 1, WAVE, over(p, TEAL + 2, 0.35));
      }
    }
    function thin(s) {
      const k = 1.75 * clamp01((s - T.whole) / (T.end - T.whole)), shift = (s - T.whole) * 12;
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        const g = glowAt[p], f = 0.7 * clamp01((tex(Xc[c] * 30 + shift + 70, Yh[h] * 50 + 90) - 0.3) / 0.4) + 0.5 * g, a = 1 - smooth(f, f + 0.4, k);
        if (a >= 1) { const o = dither[p] * 9; paint[p] = lut[(q5(HAZEC[p * 3] + o) << 10) | (q5(HAZEC[p * 3 + 1] + o) << 5) | q5(HAZEC[p * 3 + 2] + o)]; continue; }
        const level = Math.min(6, Math.floor(a * 6 + dither[p] + 0.5));
        paint[p] = level > 0 ? thinTo[p] + level : 0;
        if (h & 1 && a > 0.25 && a < 0.7 && hash(Math.floor(c / 3 + s * 5), h >> 1) < 0.1) mark(c, h >> 1, WAVE, thinTo[p] === EMBER ? AMBER + 8 : TEAL + 3);
      }
    }

    // Every half cell onto the palette: its colour dithered to the nearest of
    // the scenery's, or the colour it keeps by name.
    function settle() {
      for (let p = 0; p < N; p++) {
        if (fix[p]) { paint[p] = fix[p]; continue; }
        const o = dither[p] * 9;
        paint[p] = lut[(q5(RC[p] + o) << 10) | (q5(GC[p] + o) << 5) | q5(BC[p] + o)];
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the film started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (!(t < LENGTH)) return this; // over: nothing is left on the page
        const s = Math.max(0, t) * SPEED, camZ = glide(s), camX = (camZ * PX) / DP; // where that is in the story, and where the camera is
        if (s >= T.whole) { thin(s); return this; }
        fix.fill(0); wet.fill(0); mline.fill(0); tops.fill(H2);
        drawSky(t); drawWater(t, camZ, camX); drawFar(camZ);
        let mirrored = false;
        for (const [z, draw] of order) {
          if (!mirrored && z < MIRROR) { drawMirror(t); drawLights(s, t, camZ, camX); mirrored = true; }
          draw(s, t, camZ, camX);
        }
        drawFlies(s, t, camZ, camX); drawTree(t, camZ);
        if (s > T.rise) rise(s);
        settle();
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: cloud, leaves, flowers, ripples, rock and the
  // fireflies' paths; `freezeAt` holds one moment (in seconds) on screen
  // instead of playing. Reduced motion holds the moment the third bud opens,
  // with the fireflies risen over the pond.
  const film = { length: LENGTH, still: 7.4 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
