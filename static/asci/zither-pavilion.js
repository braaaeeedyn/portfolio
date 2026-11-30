/*
 * Zither in the lake pavilion: an ASCII loading screen, played by the stage.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="zither-pavilion.js"></script>
 *   <script>ZitherPavilion.play().then(showThePage);</script>
 *
 * Night on a calm lake under stars, seen from a little above the water. In
 * the middle of the lake is a round island with a pale shore all the way
 * round, a leaning pine, a few rocks and a path of stepping stones, and an
 * arched wooden footbridge joins it to the bank on the left. On the island
 * stands a pavilion with red pillars and a dark sweeping roof, and in it, by
 * the light of a hanging lantern, a pale man with his hair tied up in a
 * ponytail plays a guqin. Each of his eight notes sends a ring of pale light
 * from the pavilion over the island and out across the water. The first
 * three rings open white flowers in the grass of the bank, and as the rings
 * pass the lily pads their lotus buds open. Then the view tilts up, past the
 * stars, to the moon, and comes to rest on it; and the night thins away in
 * drifting patches from the edges in toward the moon, the moon last, to show
 * the page. Five seconds (LENGTH, below).
 *
 * The world is set out in metres from where the camera starts: x across, y
 * up from the water, z ahead; a frame height spans a metre a metre off. Each
 * half cell is worked out in colour each frame (the sky and the far shore
 * once, as they are too far off for the camera's slow push to move them),
 * hazed by its distance, lit by the lantern and the rings, mirrored in the
 * water, and dithered onto the palette. The whole film is a pure function of time: render(t) fills a
 * grid of characters and the colours behind them, and the stage paints it.
 */
const ZitherPavilion = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in seconds at the pace it was written.
  const T = {
    first: 1.0, // the first note (the picture has had about half a second on screen to register)
    beat: 0.72, // from one note to the next
    tilt: 6.3,  // the view starts to rise toward the moon
    moon: 9.1,  // and has come to rest on it
    thin: 9.55, // the night starts to thin away, from the edges in toward the moon
    end: 11,
  };
  // It is played faster than that: LENGTH seconds on screen, SPEED times the story's pace.
  const LENGTH = 5, SPEED = T.end / LENGTH;
  const NOTES = 8;     // how many notes he plays
  const BLOOMS = 3;    // how many of the rings open flowers on the bank
  const SPREAD = 3.4;  // metres a story second a ring widens
  const LIFE = 4.4;    // story seconds a ring lasts
  const R0 = 2.2;      // a ring starts this far from the middle of the pavilion, just outside its base

  // The world, in metres.
  const SOURCE = 16 / 9; // the frame the scene is composed in: a screen as wide sees all of it
  const HZ = 0.4;        // the horizon, down from the top of that frame
  const EYE = 3.2;       // the camera's height above the water
  const ISLE = [0, 12.9, 4.9]; // the island's middle (x, z) and radius
  const IH = 0.16;       // the height of the island's grass above the water
  const BH = 0.12;       // and of the bank's
  const PZ = 11.8;       // the pavilion's front pillars, how far off
  const PD = 2.3;        // how deep it is, front pillars to back
  const PC = PZ + PD / 2; // the middle of its floor: the rings spread from here
  const FLOOR = 0.85;    // the height of its floor
  const MS = 1.4;        // the man and his zither, drawn this much larger than life so they read
  const PUSH = 1.1;      // metres the camera drifts forward over the film
  const SHORE = 150;     // the far shore
  const AIR = 80;        // metres of night air that hide about two thirds of what is behind them
  const MOON = [0.12, -0.7, 0.085]; // the moon: across and down (frame heights) and radius
  const PINE = [-2.6, 15.6]; // where the island's pine stands
  const ROCKS = [[3.7, 9.8, 0.55, 0.4], [4.4, 11.4, 0.48, 0.45], [-4.2, 11.0, 0.42, 0.3], [2.6, 17.4, 0.5, 0.4]]; // [x, z, radius, height]
  const BRIDGE_Z = 12.3; // the footbridge crosses here, from the island's west shore to the bank
  // The bank on the left: everything west of this line, which comes in toward the viewer.
  const bankEdge = (z) => -0.68 * z + 1.7 + 1.2 * (noise(z * 0.3, 3.3) - 0.5) + 0.5 * (noise(z * 1.4, 7.7) - 0.5) - 0.05 * Math.max(0, z - 18) ** 2; // and curves away beyond the island
  const rim = (a) => ISLE[2] * (1 + 0.05 * Math.cos(3 * a + 1.3) + 0.035 * Math.cos(5 * a + 0.4)); // the island's edge, each way from its middle

  // Ambient motion runs on screen time, so it stays gentle.
  const DRIFT = 0.012; // frame heights a second the thin cloud drifts right

  // Colours. Scenery is found by colour: a half cell's colour is worked out,
  // dithered, and the nearest of these taken (see `nearest`). Moonlight is
  // cool blue; the lantern is the one warm light. `swatch` adds a run of
  // colours and gives the index of the first.
  const INK = ['#000000']; // 0 is never drawn: it means nothing there
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const SKY = swatch('#060914', '#080c1b', '#0b1022', '#0e152a', '#121a33', '#16203c', '#1b2746', '#212f50', '#28385b', '#304266', '#3a4d72', '#465a7f'); // overhead down to the haze on the horizon
  const HALO = swatch('#56698e', '#6a7ca0', '#8292b3', '#9eabc6', '#bcc6d9', '#dce2ec'); // the moon's light round it
  const MOONS = swatch('#f7f3e4', '#e9e5d6', '#d3d2c8', '#b9bcbc', '#9da5ad'); // its face, its limb, its seas
  const STAR = swatch('#4b5a80', '#8392b8', '#c7d2ee', '#fff7df'); // faint to bright, and a warm one
  const HAZE = swatch('#111a2e', '#172238', '#1e2b44', '#273551', '#31405e', '#3d4d6b'); // far hills, the mist on the water
  const WATER = swatch('#03070f', '#050b16', '#08101e', '#0b1527', '#0f1b30', '#13223a', '#192a45', '#203351'); // the lake, deepest to its sheen
  const GRASS = swatch('#060f0e', '#091512', '#0d1b17', '#11231d', '#162c24', '#1d362c', '#264335', '#335441'); // shade to moonlit
  const STONE = swatch('#10141f', '#181d29', '#212734', '#2c3341', '#3a4150', '#4c5463', '#646c79', '#828a95', '#a7adb5', '#c6cbd0'); // rock and the pale shore
  const WOOD = swatch('#140d0b', '#20150f', '#2e1f16', '#402c1e', '#563c28', '#6f5035', '#8b6747'); // the bridge and the zither
  const LAC = swatch('#1f0c10', '#311217', '#47191c', '#612220', '#7d2f26', '#9c4130', '#bd5a3a'); // red lacquer, shade to lamplit
  const ROOF = swatch('#090c15', '#0e131f', '#151b29', '#1e2635', '#283244', '#354156', '#4a576d'); // dark tiles to the ridges the moon catches
  const AMBER = swatch('#2c1a16', '#4a2919', '#6d3b1e', '#934f23', '#ba672b', '#d98535', '#eda74c', '#f8c771', '#ffe2a2', '#fff4d6'); // the lantern and its light
  const LOTUS = swatch('#3e1a31', '#5e2645', '#83385d', '#a8527a', '#c97a9a', '#e3a9bf', '#f6d9e3'); // bud to pale petals
  const PAD = swatch('#07140f', '#0b1c15', '#10261c', '#173224', '#20402e'); // lily pads, shade to the rim the moon catches
  const FACE = 1, PAV_ID = 2, PINE_ID = 3, BRIDGE_ID = 4, ROCK_ID = 5, BANKF = 9; // what stands: the island's face, the pavilion, the pine, the bridge, four rocks, the bank's face
  const WHITE = swatch('#c2cce0', '#e7ecf6', '#ffffff'); // the bank's flowers
  const SKIN = swatch('#fdf3ee', '#f7e6dc', '#efd5c8', '#e0bfb1', '#c99f91'); // pale skin, lamplit to shade
  const HAIR = swatch('#141018', '#231c26', '#3a3242'); // near black, and its cool sheen
  const ROBE = swatch('#2f3548', '#454d63', '#626a80', '#858ca0', '#a9aebd', '#cdd0da', '#ece9ea', '#f6ead9'); // pale robe: deep fold to moonlit, and lamplit
  const SCENERY = INK.length;
  // The night thinning away to the page, in six strengths each of five
  // colours from the dark of the night through the moon's halo to the moon.
  const thinned = (rgb) => Array.from({ length: 6 }, (_, i) => `rgba(${rgb},${((i + 1) / 7).toFixed(3)})`);
  const VEILS = ['10,15,34', '34,45,76', '70,86,124', '128,144,178', '240,236,222'];
  const VEIL = swatch(...VEILS.flatMap(thinned)) - 1; // family f (0 to 4), strength n (1 to 6): VEIL + 6 f + n
  const RGB = INK.map((c) => (c[0] === '#' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : [0, 0, 0]));
  const LAMP = [255, 160, 70], RINGL = [120, 160, 215], MOONL = [150, 170, 210]; // lights added over what they fall on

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
  const hyp = (x, y) => Math.sqrt(x * x + y * y); // Math.hypot, for two, and quicker
  const q5 = (v) => (v <= 0 ? 0 : v >= 255 ? 31 : v >> 3);
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, EQUAL, STAR_, PLUS, COLON, HAT, SEMI, QUOTE, OPEN, CLOSE] = code("|_-'`,.~=*+:^;\"()");

  // A shallow line or curve, one glyph to the column, at row rowAt(c): in
  // half-row steps, _ on a row's edge and - through its middle, with a tick
  // where it steps up or down, so that a whole curve keeps one steady line.
  function flat(c0, c1, rowAt, put) {
    const level = (c) => Math.round(rowAt(Math.min(c1, Math.max(c0, c + 0.5))) * 2);
    for (let c = Math.floor(c0); c < c1; c++) {
      if (Math.min(c1, c + 1) - Math.max(c0, c) < 0.35) continue;
      const q = level(c);
      if (q % 2 === 0) { put(c, q / 2 - 1, LOW); continue; }
      const left = level(c - 1), right = level(c + 1);
      put(c, (q - 1) / 2, left < q ? TICK : right < q ? HIGH : left > q ? COMMA : right > q ? DOT : DASH);
    }
  }

  // The pavilion's front, in metres across from its middle (u) and up from
  // the water (v): which part is there. A hipped roof of dark tiles sweeping
  // up at the corners to a finial; under it a beam and a band of fretwork on
  // two red pillars; a stone base with steps. pu is the metres a column spans
  // there, so that the pillars and the finial never grow thinner than a cell.
  const FRET_V = 3.0; // the foot of the fretwork under the front beam
  const FINIAL = 1, ROOFS = 2, EAVE = 3, SOFFIT = 4, BEAM = 5, FRET = 6, PILLAR = 7, BASE = 8, LIP = 9, STEP = 10;
  const eaveAt = (a) => 3.45 + 0.5 * smooth(0.5, 1, a / 3.35) ** 2;
  const roofTop = (a) => 5.5 - 1.95 * Math.min(1, a / 3.35) ** 0.68;
  function pavilionAt(u, v, pu, pv) {
    const a = Math.abs(u);
    if (v > 6.0 || v < IH - 0.05 || a > 3.4) return 0;
    if (v >= 5.45) return a < Math.max(v > 5.6 && v < 5.75 ? 0.12 : 0.06, pu * 0.55) ? FINIAL : 0;
    const eave = eaveAt(a);
    if (a <= 3.35 && v >= eave && v <= Math.max(roofTop(a), eave + pv)) return v < eave + Math.max(0.16, pv * 1.1) ? EAVE : ROOFS;
    if (v >= 3.3) return v < eave && a < 2.7 ? SOFFIT : 0;
    const post = Math.max(0.14, pu * 0.55);
    if (v >= FLOOR && Math.abs(a - 2.3) < post) return PILLAR;
    if (v >= 3.15) return a < 2.55 ? BEAM : 0;
    if (v >= FRET_V) return a < 2.3 && (((u * 3.2 + 9.5) % 1 < 0.42) || v > 3.11 || v < 3.04) ? FRET : 0;
    if (v >= FLOOR) return 0;
    if (v >= FLOOR - Math.max(0.09, pv)) return a < 2.75 ? LIP : 0;
    if (a < 2.7) return BASE;
    return 0;
  }

  // The man, seated cross-legged on the floor facing us, as pixel art: a
  // letter to a pixel, read from the top, his middle in the middle column, the
  // floor under the last line. His hair is drawn back and tied high at the
  // crown with a red band, and the tail of it falls behind his left shoulder.
  // His face is left plain: pale, a shadow on the side away from the lantern,
  // no features. His arms, which move, are drawn over this as he plays.
  const SITTER = [
    '........kh.......',
    '........bb.......',
    '......HHHHh......',
    '.....HHHHHHh.....',
    '.....HfFFFH..T...',
    '.....HfFFFHh..T..',
    '......fFFF....T..',
    '.......nn.....T..',
    '.....vwlcWWW..T..',
    '....vwwwlcWWW.T..',
    '....vwwwwlWWWW...',
    '....vwwwwwWWWW...',
    '...vvwwwwwWWWWW..',
    '..vvwwwwwwWWWWWW.',
    '.vvwwwwwwwWWWWWWW',
    '.vwwwwwwwwWWWWWWW',
    'vvwwwwwwwwWWWWWWW',
    '.dvvvvvvvvvvvvvd.',
  ];
  const PXU = 0.068; // metres (before MS) to one of his pixels
  const INKS = { k: HAIR + 1, b: LAC + 5, H: HAIR, h: HAIR + 2, F: SKIN + 1, f: SKIN + 3, n: SKIN + 3, T: HAIR, v: ROBE + 2, w: ROBE + 4, W: ROBE + 6, l: ROBE + 1, c: ROBE + 6, d: ROBE + 1 };
  const seg = (a, b, ax, ay, bx, by) => { // how far (a, b) is from the segment, and how far along it
    const dx = bx - ax, dy = by - ay, k = clamp01(((a - ax) * dx + (b - ay) * dy) / (dx * dx + dy * dy));
    return [hyp(a - ax - dx * k, b - ay - dy * k), k];
  };
  // His colour at (j, i), in his pixels across from his left edge and up
  // from the floor, with the zither on its low table before him: his hands
  // over the strings, the zither, his sleeves, then the rest of him. `pose`
  // places his arms (the plucking hand lifts, the other slides) and swings
  // the tail of his hair; `sound` brightens the strings as a note rings.
  // Gives a colour, or 0.
  function manAt(j, i, pose, sound) {
    const arms = pose.arms;
    for (const [sx, hx, hy, lit] of arms) {
      const [g, k] = seg(j, i, sx, 9.2, hx, hy);
      if (k > 0.85 && g < 0.75) return SKIN + (lit ? 0 : 2); // the hand
    }
    if (i >= 5 && i < 6 && j >= -1.5 && j < 18.5) return sound > 0.2 && j > 2 && j < 15 ? AMBER + 8 : WOOD + 5; // the zither's face and strings
    if (i >= 4 && i < 5 && j >= -1.5 && j < 18.5 || i >= 3.5 && i < 4 && j >= -1.5 && j < 1.5) return WOOD + 2; // its side, deeper at its head
    if (i >= 3 && i < 3.5 && j >= 0 && j < 17) return WOOD + 1; // the table
    if (i < 3 && (Math.floor(j) === 1 || Math.floor(j) === 15)) return WOOD; // its legs
    for (const [sx, hx, hy, lit] of arms) {
      const [g, k] = seg(j, i, sx, 9.2, hx, hy);
      if (g < lerp(0.9, 1.25, k)) return ROBE + (lit ? 5 : 3); // the sleeve
    }
    const row = SITTER.length - 1 - Math.floor(i);
    if (row < 0 || row >= SITTER.length) return 0;
    const col = Math.floor(j), here = col >= 0 && col < 17 ? SITTER[row][col] : '.';
    const sw = row >= 5 && row <= 9 ? Math.round((pose.tail * (row - 4)) / 5) : 0; // the tail swings, more toward its end
    if (sw) {
      const from = col - sw;
      if (from >= 0 && from < 17 && SITTER[row][from] === 'T' && (here === '.' || here === 'T')) return HAIR;
      if (here === 'T') return 0;
    }
    return INKS[here] || 0;
  }

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2, cells = cols * rows, lut = nearest();
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N);
    // This frame's colour of every half cell; where something keeps a colour
    // by name; what open surface shows there (1 water, 2 the island's grass,
    // 3 the bank's), how far that point is from the pavilion's middle, and
    // where on the water it is.
    const RC = new Float32Array(N), GC = new Float32Array(N), BC = new Float32Array(N), fix = new Uint8Array(N);
    const surf = new Uint8Array(N), own = new Uint8Array(N), DIST = new Float32Array(N), WX = new Float32Array(N), WZ = new Float32Array(N);

    // The frame. A screen at least as wide as SOURCE sees its full height,
    // with more lake and bank at the sides; a narrower one is sized to its
    // width, a little larger so the pavilion keeps its size, and sees more
    // sky above and water below.
    const wide = cols / (rows * aspect), tall = clamp01((SOURCE - wide) / (SOURCE - 0.5));
    const FW = wide >= SOURCE ? rows * aspect : (cols * (1 + 0.45 * tall ** 1.5)) / SOURCE; // columns to a frame height
    const FH = (FW * 2) / aspect;                                          // and half rows
    const Y0 = Math.min(0.02, (1 - H2 / FH) / 2 + 0.06 * tall);           // the frame's y at the top of the screen
    const Xc = Float32Array.from({ length: cols }, (_, c) => (c + 0.5 - cols / 2) / FW);
    const Yh = Float32Array.from({ length: H2 }, (_, h) => Y0 + (h + 0.5) / FH);
    const colOf = (X) => cols / 2 + X * FW;

    // The view rises to the moon by whole half rows: `sh` of them so far. At
    // rest it has the moon in the middle of the screen.
    const SH = Math.max(0, Math.round((Y0 + H2 / FH / 2 - MOON[1]) * FH));
    const tilted = (s) => {
      const k = clamp01((s - T.tilt) / (T.moon - T.tilt)), e = 0.22;
      return k < e ? (k * k) / (2 * e * (1 - e)) : k > 1 - e ? 1 - ((1 - k) * (1 - k)) / (2 * e * (1 - e)) : (k - e / 2) / (1 - e);
    };

    // A soft texture that repeats, for cloud, grass, ripples and mist: TS
    // texels square, read smoothly between them.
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
    // whatever mostly covers a half cell hides the character in its cell and
    // the open surface under it. `layAlong` lays the colour x of the way along
    // a ramp, seen through f of the night air; `keep` keeps palette colour k
    // by name; `shine` adds light over whatever is there.
    const [HR, HG, HB] = RGB[HAZE + 3];
    const airAt = (d) => 1 - Math.exp(-Math.max(0, d) / AIR);
    let owner = 0; // which standing thing is being drawn (see LAYERS), or 0
    function lay(p, r, g, b, a) {
      if (a >= 1) { RC[p] = r; GC[p] = g; BC[p] = b; } else { RC[p] += (r - RC[p]) * a; GC[p] += (g - GC[p]) * a; BC[p] += (b - BC[p]) * a; }
      if (a > 0.2) fix[p] = 0;
      if (a > 0.5) { surf[p] = 0; own[p] = owner; const h = (p / cols) | 0; glyph[(h >> 1) * cols + p - h * cols] = 32; }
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
    const inkOf = (r, g, b) => lut[(q5(r) << 10) | (q5(g) << 5) | q5(b)];
    const over = (p, k, by) => { const A = RGB[k]; return inkOf(RC[p] + (A[0] - RC[p]) * by, GC[p] + (A[1] - GC[p]) * by, BC[p] + (A[2] - BC[p]) * by); };
    function mark(c, r, ch, colour, heavy = 0) { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = ch; ink[i] = colour; bold[i] = heavy; } }
    const EXU = new Float32Array(cols);
    function halo(cc, hh, rc, rh, L, a) { // a soft round light added within about two radii of (cc, hh)
      const c0 = Math.max(0, Math.floor(cc - 2 * rc)), c1 = Math.min(cols - 1, Math.floor(cc + 2 * rc));
      for (let c = c0; c <= c1; c++) { const u = (c + 0.5 - cc) / rc; EXU[c] = Math.exp(-u * u); }
      for (let h = Math.max(0, Math.floor(hh - 2 * rh)); h <= Math.min(H2 - 1, hh + 2 * rh); h++) {
        const v = (h + 0.5 - hh) / rh, ev = Math.exp(-v * v) * a;
        for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
          const w = EXU[c] * ev;
          if (w > 0.01) { RC[p] += L[0] * w; GC[p] += L[1] * w; BC[p] += L[2] * w; }
        }
      }
    }

    // ----- The sky and the far shore, worked out once for every half row the
    // view will see, from the moon down to the far waterline. World half row
    // w is where screen half row w + sh is when the view has risen sh.
    const WL = HZ + EYE / SHORE; // the far waterline
    const lastSky = Math.min(H2 - 1, Math.ceil((WL - Y0) * FH)); // the lowest screen half row that can show it, before the rise
    const SKYH = SH + lastSky + 1, SKYC = new Float32Array(SKYH * cols * 3), CLOUDN = new Float32Array(SKYH * cols);
    const wY = (w) => Y0 + (w + 0.5) / FH; // a world half row's y
    const SEAS = [[-0.35, -0.3, 0.3], [0.1, -0.4, 0.2], [0.34, -0.05, 0.24], [-0.1, 0.1, 0.22], [-0.5, 0.25, 0.16], [0.24, 0.46, 0.15]];
    const hills = (X) => 0.012 + 0.045 * tex(X * 3 + 7, 2) ** 2 + 0.03 * Math.exp(-(((X + 0.55) / 0.35) ** 2)) + 0.022 * Math.exp(-(((X - 0.75) / 0.3) ** 2));
    const nearHills = (X) => 0.006 + 0.022 * tex(X * 6 + 40, 9) ** 1.5;
    for (let w = -SH; w <= lastSky; w++) {
      const Y = wY(w), up = HZ - Y, row = (w + SH) * cols;
      for (let c = 0; c < cols; c++) {
        const X = Xc[c], q = row + c, dm = hyp(X - MOON[0], Y - MOON[1]) / MOON[2];
        let r, g, b;
        if (dm < 1) { // the moon's face: seas, and the limb a little darker
          const mx = (X - MOON[0]) / MOON[2], my = (Y - MOON[1]) / MOON[2];
          let sea = 9;
          for (const [sx, sy, sr] of SEAS) sea = Math.min(sea, hyp(mx - sx, my - sy) / sr);
          [r, g, b] = along(MOONS, 5, (sea < 1 ? 2.2 + 1.6 * (1 - sea) : 0) + 1.3 * smooth(0.75, 1, dm) + 0.5 * (tex(X * 300, Y * 300) - 0.5));
        } else {
          [r, g, b] = along(SKY, 12, 11.2 - 7 * smooth(0, 0.35, up) - 3.6 * smooth(0.35, 1.3, up));
          const glow = 0.85 * Math.exp(-(dm - 1) / 1.1) + 0.22 * Math.exp(-(dm - 1) / 6); // the moon's halo, and its wide glow over the sky
          r += MOONL[0] * glow * 0.55; g += MOONL[1] * glow * 0.55; b += MOONL[2] * glow * 0.55;
          if (up < 0.13) { // the far hills in two hazed layers, and the shore's dark trees at their feet
            const far = hills(X), near = nearHills(X), wood = 0.004 + 0.006 * tex(X * 40, 3);
            if (Y > HZ) { const A = along(HAZE, 6, 1.3); r = A[0]; g = A[1]; b = A[2]; } // the far shore's own band
            else if (up < wood) { const A = along(HAZE, 6, 0.2 + 0.6 * tex(X * 90, Y * 400)); r = A[0]; g = A[1]; b = A[2]; }
            else if (up < near) { const A = along(HAZE, 6, 1 + 1.2 * (up / near) + 0.5 * tex(X * 30, Y * 120)); r = A[0]; g = A[1]; b = A[2]; }
            else if (up < far) { const A = along(HAZE, 6, 2.3 + 1.6 * (up / far) + 0.6 * tex(X * 18, Y * 80)); r = lerp(r, A[0], 0.85); g = lerp(g, A[1], 0.85); b = lerp(b, A[2], 0.85); }
          }
        }
        SKYC[q * 3] = r; SKYC[q * 3 + 1] = g; SKYC[q * 3 + 2] = b;
        CLOUDN[q] = 0.6 * tex(X * 9 + 11, up * 40) + 0.4 * tex(X * 3 + 50, up * 14 + 21);
      }
    }
    // Stars, wherever the sky is dark: fewer down in the haze and round the
    // moon; a few bright ones that twinkle.
    const stars = []; // [column, world half row, brightness 0 to 1, phase]
    for (let w = -SH; w < lastSky - 2; w += 2) for (let c = 0; c < cols; c++) {
      const Y = wY(w), up = HZ - Y, dm = hyp(Xc[c] - MOON[0], Y - MOON[1]) / MOON[2], h = hash(c + seed * 311, w + 5000);
      if (up < 0.07 || dm < 2.2 || h > 0.075 * smooth(0.07, 0.3, up) * smooth(2.2, 5, dm)) continue;
      stars.push([c, w, hash(w + 7000, c + seed * 57), h * 977]);
    }

    // The island's edge each way, and the bank's edge at each distance, tabled.
    const RIMT = Float32Array.from({ length: 1024 }, (_, i) => rim(((i + 0.5) / 1024) * 2 * Math.PI - Math.PI));
    const rimAt = (dz, dx) => RIMT[((Math.atan2(dz, dx) + Math.PI) * (1024 / (2 * Math.PI))) & 1023];
    const BANKT = Float32Array.from({ length: 4096 }, (_, i) => bankEdge(i / 16));
    const edgeAt = (z) => BANKT[Math.max(0, Math.min(4095, (z * 16) | 0))];

    // ----- The ground and the water, along each half cell's ray down to them:
    // the island's grass, its pale shore, the bank's grass and its face, or
    // open water. Light from the rings is added later, after the mirror.
    function drawGround(t, camZ, sh) {
      for (let h = 0, p = 0; h < H2; h++) {
        const Y = Yh[h] - sh / FH;
        if (Y <= WL) { p += cols; continue; }
        const dy = Y - HZ, d0 = EYE / dy, dI = (EYE - IH) / dy, dB = (EYE - BH) / dy, z0 = camZ + d0, zI = camZ + dI, zB = camZ + dB;
        const deep = smooth(4, 45, d0), f0 = airAt(d0), fI = airAt(dI) * 0.6, fB = airAt(dB) * 0.7, ls = 22 * (1 - deep * 0.6);
        const A = along(WATER, 8, 1 + 5.2 * deep), wr = A[0] + (HR - A[0]) * f0 * 0.5, wg = A[1] + (HG - A[1]) * f0 * 0.5, wb = A[2] + (HB - A[2]) * f0 * 0.5;
        const ux = t * 0.18, uz = z0 * 6 - t * 0.1, izI = zI - ISLE[1], izB = zB - PC, iz0 = z0 - ISLE[1], pz0 = z0 - PC, eB = edgeAt(zB), e0 = edgeAt(z0);
        for (let c = 0; c < cols; c++, p++) {
          const X = Xc[c];
          const xi = X * dI, ri = hyp(xi, izI);
          const rr = ri < ISLE[2] * 1.12 ? rimAt(izI, xi) : 0;
          if (ri < rr) { // the island's grass, a pale beach round its edge
            const edge = rr - ri, n = tex(xi * 2.2 + 30, zI * 2.2), dp = hyp(xi, zI - PC);
            if (edge < 0.3) layAlong(p, STONE, 10, 5.4 + 1.2 * n + 0.8 * smooth(-2, 4, xi), fI);
            else { // grass, moonlit toward the right, in the shadow of the pavilion close round its base
              const shade = smooth(3.6, 2.6, Math.max(Math.abs(xi) - 0.4, zI - PZ + 1.6)) * (zI > PZ - 1.6 ? 1 : smooth(-0.6, 0, zI - PZ + 1.6));
              layAlong(p, GRASS, 8, 2 + 3.4 * n + 1.3 * smooth(-1, 4, xi) - 1.2 * smooth(3, 5, zI - ISLE[1]) - 1.6 * shade + 0.8 * (tex(xi * 7, zI * 7) - 0.5), fI);
            }
            surf[p] = 2; DIST[p] = dp; continue;
          }
          const xb = X * dB;
          if (xb < eB) { // the bank's grass, lighter where the moon catches it, and a pale stony lip at the water
            if (eB - xb < (0.014 + 0.012 * tex(zB * 3, 5)) * dB) { layAlong(p, STONE, 10, 3.4 + 1.6 * tex(zB * 6, xb * 4), fB); surf[p] = 3; DIST[p] = hyp(xb, izB); WX[p] = xb; WZ[p] = zB; continue; }
            const n = 0.6 * tex(xb * 1.2 + 70, zB * 1.4) + 0.4 * tex(xb * 5, zB * 6);
            layAlong(p, GRASS, 8, 0.6 + 4.4 * n + 1.4 * smooth(eB - 2.5, eB - 0.2, xb) - 1.2 * smooth(-3, -9, xb - eB), fB);
            surf[p] = 3; DIST[p] = hyp(xb, izB); WX[p] = xb; WZ[p] = zB; continue;
          }
          const x0 = X * d0, i0 = hyp(x0, iz0);
          // the faces of the island and the bank, between their grass and the
          // water: `up` is how far up the face, 0 at the water and 1 at the grass
          const ri0 = i0 < ISLE[2] * 1.12 ? rimAt(iz0, x0) : 0;
          if (i0 < ri0) { const up = clamp01(((ri0 - i0) * (EYE - IH)) / (IH * d0)); layAlong(p, STONE, 10, up > 0.7 ? 5 : up > 0.25 ? 2.6 + 1.5 * tex(x0 * 9, z0 * 9) : 1, airAt(d0) * 0.6); own[p] = FACE; continue; }
          if (x0 < e0) { const up = clamp01(((e0 - x0) * (EYE - BH)) / (BH * d0 * 0.68)); layAlong(p, up > 0.6 ? GRASS : STONE, up > 0.6 ? 8 : 10, up > 0.6 ? 6.5 : 1.2 + 1.8 * up, airAt(d0) * 0.7); own[p] = BANKF; continue; }
          // open water: deep close by, taking on the night's sheen farther off;
          // ripples fixed to the water drift gently
          const lift = (tex(x0 * 1.6 + ux, uz) - 0.5) * ls;
          RC[p] = wr + lift * 0.7; GC[p] = wg + lift * 0.85; BC[p] = wb + lift * 1.1;
          surf[p] = 1; DIST[p] = hyp(x0, pz0); WX[p] = x0; WZ[p] = z0;
        }
      }
    }

    // ----- Things that stand, each on its own plane at distance z, drawn per
    // half cell of its box: `board` gives fn the metres (u across from x0, v
    // up from the water) and how many metres a column and a half row span.
    let camZ = 0, shift = 0;
    const hOfY = (Y) => (Y + shift / FH - Y0) * FH; // the screen half row of a world y
    function board(z, x0, u0, u1, v0, v1, fn) {
      const d = z - camZ;
      if (d < 0.5) return;
      const c0 = Math.max(0, Math.floor(colOf((x0 + u0) / d))), c1 = Math.min(cols - 1, Math.ceil(colOf((x0 + u1) / d)));
      const h0 = Math.max(0, Math.floor(hOfY(HZ + (EYE - v1) / d))), h1 = Math.min(H2 - 1, Math.ceil(hOfY(HZ + (EYE - v0) / d)));
      const pu = d / FW, pv = d / FH;
      for (let h = h0; h <= h1; h++) {
        const v = EYE - (Yh[h] - shift / FH - HZ) * d;
        for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) fn(p, Xc[c] * d - x0, v, pu, pv, c, h, d);
      }
    }

    // The pine at the back of the island, leaning out over the water to the
    // left: a dark trunk and flat sprays of needles, their tops catching the
    // moon, swaying a little.
    const SPRAYS = [[-1.3, 3.1, 1.25, 0.42], [0.35, 3.9, 1.0, 0.36], [-1.55, 4.5, 1.1, 0.38], [-0.6, 5.2, 0.9, 0.34], [-2.3, 3.7, 0.7, 0.3]];
    const BOLE = [[0, 0, 0.2], [-0.2, 1.3, 0.17], [-0.75, 2.6, 0.14], [-0.6, 3.6, 0.11], [-0.95, 4.9, 0.08]];
    function drawPine(t) {
      const sway = 0.05 * Math.sin(t * 0.9);
      const f = airAt(PINE[1] - camZ) * 0.6;
      board(PINE[1], PINE[0], -3.2, 1.6, IH, 5.8, (p, u, v, pu, pv, c, h) => {
        const k = smooth(2, 5.6, v), x = u - sway * k;
        if (v < 2.6 && Math.abs(x + 0.25 * v) > 0.5) return; // below the sprays there is only the trunk
        for (let i = 0; i < SPRAYS.length; i++) {
          const [cx, cy, rx, ry] = SPRAYS[i], e = ((x - cx) / rx) ** 2 + ((v - cy) / ry) ** 2;
          if (e > 1.3) continue;
          const n = tex(u * 9 + 3, v * 12);
          if (e + 0.5 * (n - 0.5) > 1) continue;
          const top = ((x - cx) / rx) ** 2 + ((v - cy - ry * 0.45) / ry) ** 2 > 1 - 0.3 * n;
          layAlong(p, GRASS, 8, top ? 4.6 + 1.6 * smooth(-1, 1, x - cx) : 0.6 + 1.4 * n, f);
          if (h & 1 && hash(c, h) < (top ? 0.4 : 0.12)) mark(c, h >> 1, top ? HAT : hash(h, c) < 0.5 ? COMMA : QUOTE, top ? GRASS + 7 : GRASS + 4);
          return;
        }
        for (let i = 1; i < BOLE.length; i++) {
          const [ax, ay, aw] = BOLE[i - 1], [bx, by, bw] = BOLE[i];
          if (v < ay || v >= by) continue;
          const k2 = (v - ay) / (by - ay), mid = lerp(ax, bx, k2) + sway * smooth(2, 5.6, v), w = Math.max(lerp(aw, bw, k2), pu * 0.55);
          if (Math.abs(x + sway * k - mid) < w) layAlong(p, WOOD, 7, u > mid ? 2.4 : 0.8, f);
        }
      });
    }

    // Rocks on the island's shore: rounded lumps, dark, their tops pale where the moon catches them.
    function drawRock([x, z, r, ht]) {
      board(z, x, -r * 1.2, r * 1.2, 0, IH + ht, (p, u, v, pu, pv, c, h, d) => {
        const ny = (v - IH * 0.6) / ht, e = (u / r) ** 2 + ny * ny * (ny > 0 ? 1 : 4), n = tex(u * 6 + x, v * 6 + z);
        if (e + 0.35 * (n - 0.5) > 1 || v < 0.05) return;
        layAlong(p, STONE, 10, 1 + 5.5 * clamp01(0.6 * ny + 0.35 * u / r + 0.4 * (n - 0.5)) ** 1.3, airAt(d) * 0.6);
        if (h & 1 && e < 0.6 && hash(c, h + 3) < 0.12) mark(c, h >> 1, hash(h, c) < 0.5 ? COLON : SEMI, STONE + 4);
      });
    }

    // Stepping stones from the pavilion's steps, curving to the footbridge.
    const STONES = [];
    for (let i = 0; i < 6; i++) {
      const k = (i + 0.6) / 6.2, x = lerp(-0.4, -4.6, k) - 0.6 * Math.sin(k * Math.PI), z = lerp(PZ - 0.9, BRIDGE_Z, k) - 1.1 * Math.sin(k * Math.PI);
      STONES.push([x, z, 0.32 + 0.06 * hash(i, 9)]);
    }
    function drawStones() {
      for (const [x, z, r] of STONES) board(z, x, -r, r, IH - 0.1, IH + 0.15, (p, u, v, pu, pv, c, h, d) => {
        const dd = EYE - IH, zz = camZ + dd / ((Yh[h] - shift / FH - HZ) || 1e-4), xx = Xc[c] * (zz - camZ) - x; // where its row's ray meets the island's grass
        if (surf[p] !== 2 || xx * xx + ((zz - z) * 1.3) ** 2 > r * r) return;
        layAlong(p, STONE, 10, 5.8 + 1.4 * (xx / r), airAt(d) * 0.5);
      });
    }

    // The arched footbridge, from the island's west shore to the bank: a
    // deck of pale old wood rising over the water, its face, its posts, and
    // its rail drawn as a line.
    const bx0 = -rim(Math.PI) + 0.3, bx1 = bankEdge(BRIDGE_Z) - 0.2;
    const deckAt = (x) => 0.45 + 0.42 * Math.sin(Math.PI * clamp01((x - bx1) / (bx0 - bx1)));
    function drawBridge() {
      board(BRIDGE_Z, 0, bx1 - 0.3, bx0 + 0.3, 0, 1.6, (p, u, v, pu, pv, c, h, d) => {
        if (u < bx1 || u > bx0) return;
        const top = deckAt(u), f = airAt(d) * 0.5, post = Math.abs(((u - bx1) % 0.95) - 0.47) < Math.max(0.05, pu * 0.5);
        if (v <= top && v > top - Math.max(0.16, pv * 1.1)) layAlong(p, WOOD, 7, v > top - pv ? 6.2 : 4, f);
        else if (post && v > top && v < top + 0.62) layAlong(p, WOOD, 7, 3.5, f);
        else if (post && v < top && v > 0) layAlong(p, WOOD, 7, 1.2, f);
      });
      const d = BRIDGE_Z - camZ, rowAt = (x) => hOfY(HZ + (EYE - deckAt(x) - 0.62) / d) / 2;
      const ink2 = inkOf(...along(WOOD, 7, 6.4));
      flat(Math.max(0, colOf(bx1 / d)), Math.min(cols, colOf(bx0 / d)), (cc) => rowAt(Xc[Math.max(0, Math.min(cols - 1, Math.floor(cc)))] * d), (c, r, g) => mark(c, r, g, ink2));
    }

    // ----- The pavilion and the man in it. The lamplight flickers softly.
    const flicker = (t) => 1 + 0.07 * Math.sin(t * 7.1) + 0.05 * Math.sin(t * 12.7 + 1.3) + 0.08 * (noise(t * 2.5, 5.5) - 0.5);
    const LX = 1.2, LV = 2.45, LZ = PZ + 0.9; // the lantern's paper body, where it hangs
    function drawPavilion(s, t) {
      const fl = flicker(t);
      // The room: dark under the roof, the floor lamplit, back pillars and a back rail.
      board(PZ, 0, -2.25, 2.25, FLOOR, 3.0, (p, u, v, pu, pv, c, h, d) => {
        const dy = Yh[h] - shift / FH - HZ, dF = (EYE - FLOOR) / dy, zf = camZ + dF, xf = Xc[c] * dF;
        if (dy > 0 && zf > PZ && zf < PZ + PD && Math.abs(xf) < 2.2) { // the floor: old boards, warm by the lantern
          const near = Math.exp(-(((xf - LX) / 1.6) ** 2) - (((zf - LZ) / 1.4) ** 2));
          layAlong(p, WOOD, 7, 1.6 + 3.6 * near * fl + 0.6 * (((xf * 2.4) % 1 + 1) % 1 < 0.15 ? -1 : 0), 0);
          return;
        }
        // a screen of slats across the back, lamplit, the lake faint between them
        const near = Math.exp(-(((u - LX) / 2.2) ** 2) - (((v - LV) / 1.6) ** 2)) * fl, slat = ((u * 3.4 + 20) % 1) < 0.62 && v < 2.75;
        if (slat) layAlong(p, WOOD, 7, 0.8 + 3.4 * near, 0); else lay(p, 9, 12, 24, 0.75);
      });
      const back = PZ + PD;
      board(back, 0, -2.5, 2.5, FLOOR, 3.2, (p, u, v, pu, pv, c, h, d) => {
        const post = Math.abs(Math.abs(u) - 2.3) < Math.max(0.12, pu * 0.5);
        if (post) layAlong(p, LAC, 7, 1.2 + (u > 0 ? 1.5 * fl : 0), 0);
        else if (Math.abs(u) < 2.3 && v > FLOOR + 0.5 && v < FLOOR + 0.62) layAlong(p, LAC, 7, 1.5, 0);
      });
      // The man and his zither.
      const beats = (s - T.first) / T.beat, n = Math.floor(beats), since = beats - n;
      const lift = n + 1 < NOTES && beats > -1 ? 0.1 * smooth(0.5, 0.92, since) : 0;
      const slide = 0.9 * Math.sin(s * 1.4);
      const pose = { arms: [[4.6, 1.8, 6.5 + lift * 14, 0], [12.2, 15 + slide, 6.5, 1]], tail: Math.sin(t * 1.7) + (beats >= 0 && n < NOTES ? 0.6 * Math.exp(-since * 4) : 0) }; // shoulder, hand and whether the lantern lights it, for each arm
      const sounding = beats >= 0 && n < NOTES ? Math.exp(-since * 5) : 0;
      // He is pixel art at a whole number of half cells to his pixel, so that
      // he stays crisp: about his size at that distance.
      // and never so large that his head goes up behind the fretwork.
      const md = PZ + 0.8 - camZ, fh = Math.round(hOfY(HZ + (EYE - FLOOR) / md)), room = fh - Math.ceil(hOfY(HZ + (EYE - FRET_V) / (PZ - 0.3 - camZ)));
      const pix = Math.max(1, Math.min(Math.round(((PXU * MS) / md) * FH), Math.floor(room / SITTER.length))), pixC = Math.max(1, Math.round((pix * FW) / FH));
      const fc = Math.round(colOf(-0.05 / md)); // his middle column; fh is the floor's half row
      for (let h = Math.max(0, fh - 19 * pix); h < Math.min(H2, fh); h++) {
        const i = (fh - h - 0.5) / pix;
        for (let c = Math.max(0, fc - 11 * pixC); c < Math.min(cols, fc + 11 * pixC); c++) {
          const j = (c - fc + 0.5) / pixC + 8.5, k = manAt(j, i, pose, sounding);
          if (!k) continue;
          keep(h * cols + c, k);
          if (h & 1 && k === AMBER + 8 && sounding > 0.35 && hash(c, Math.floor(s * 8)) < 0.5) mark(c, h >> 1, WAVE, AMBER + 9);
        }
      }
      // The lantern: a cord from the beam, a cap, the glowing paper, a tassel.
      board(LZ, LX, -0.3, 0.3, 1.8, 3.2, (p, u, v, pu, pv, c, h) => {
        const a = Math.abs(u), body = (u / 0.19) ** 2 + ((v - LV) / 0.26) ** 2;
        if (body < 1) { keep(p, AMBER + (body < 0.35 ? 9 : body < 0.7 ? 8 : 6) - (fl < 0.96 ? 1 : 0)); if (h & 1 && body < 0.2) mark(c, h >> 1, BAR, AMBER + 5); }
        else if (v > LV + 0.24 && v < LV + 0.32 && a < 0.12) keep(p, LAC + 1);
        else if (v >= LV + 0.32 && a < Math.max(0.02, pu * 0.45)) keep(p, HAIR);
        else if (v < LV - 0.24 && v > LV - 0.31 && a < 0.1) keep(p, LAC + 1);
        else if (v <= LV - 0.31 && v > LV - 0.55 && a < Math.max(0.02, pu * 0.45)) keep(p, LAC + 4);
      });
      // The front: roof, beam, fretwork, pillars, base. Moonlight from up on
      // the right; lamplight on the faces turned toward the lantern.
      const fd = PZ - camZ, lc = colOf(LX / (LZ - camZ)), lh = hOfY(HZ + (EYE - LV) / (LZ - camZ));
      board(PZ - 0.3, 0, -3.4, 3.4, IH - 0.05, 6.0, (p, u, v, pu, pv, c, h, d) => {
        const part = pavilionAt(u, v, pu, pv), f = airAt(d) * 0.4;
        if (!part) return;
        const near = part === ROOFS || part === EAVE ? 0 : Math.exp(-(((u - LX) / 1.4) ** 2) - (((v - LV) / 1.1) ** 2)) * fl; // the lantern's light on it
        if (part === ROOFS) {
          const a = Math.abs(u), top = roofTop(a), k = clamp01((top - v) / (top - eaveAt(a)));
          const ridge = Math.abs(a - 3.35 * ((5.5 - v) / 1.95) ** (1 / 0.68)) < Math.max(0.1, pu * 0.7);
          layAlong(p, ROOF, 7, ridge ? (u > 0 ? 6 : 4.2) : 1.2 + 2.2 * smooth(-1.5, 2.5, u) + 0.8 * (1 - k) + ((((u * 3.1) % 1) + 1) % 1 < 0.2 ? -0.6 : 0), f);
          if (h & 1 && !ridge && ((((u * 3.1) % 1) + 1) % 1 < 0.2) && hash(c, h) < 0.55) mark(c, h >> 1, BAR, ROOF + 4);
        } else if (part === EAVE) layAlong(p, ROOF, 7, u > 0 ? 6.4 : 4.6, f);
        else if (part === FINIAL) keep(p, AMBER + (u > 0 ? 7 : 5));
        else if (part === SOFFIT) layAlong(p, ROOF, 7, 0.6 + 2 * near, 0);
        else if (part === BEAM) layAlong(p, LAC, 7, 2.6 + 2.5 * near + (v > 3.26 ? 0.8 : 0), 0);
        else if (part === FRET) { layAlong(p, LAC, 7, 2 + 2.6 * near, 0); if (h & 1 && hash(c, 77) < 0.5) mark(c, h >> 1, PLUS, LAC + 5); }
        else if (part === PILLAR) {
          const inner = Math.abs(u) < 2.3 ? 1 : 0; // the face turned in toward the lantern
          layAlong(p, LAC, 7, 1.6 + (inner ? 3.4 * smooth(0.1, 0.7, near + 0.2 * (u > 0)) : 0.5) + (u > 0 ? 0.8 : 0), 0);
          if (h & 1 && hash(c, h) < 0.12) mark(c, h >> 1, BAR, LAC + 2);
        } else if (part === LIP) layAlong(p, STONE, 10, 7.2 + 1.4 * near, f);
        else { // the base: dressed stone, its courses marked
          layAlong(p, STONE, 10, 3.2 + 0.9 * smooth(-2.7, 2.7, u) + 2.2 * near - 0.8 * smooth(0.6, IH, v), f);
          if (h & 1 && hash(Math.floor(u * 2.2 + 9), 5) < 0.5 && hash(c, h) < 0.4) mark(c, h >> 1, BAR, STONE + 2);
        }
      });
      board(PZ - 0.75, 0, -0.85, 0.85, IH - 0.05, FLOOR - 0.18, (p, u, v, pu, pv) => { // two steps down to the grass
        if (v > 0.58 || Math.abs(u) > (v > 0.38 ? 0.5 : 0.62)) return;
        layAlong(p, STONE, 10, v > 0.38 ? 5.2 : 4.2, airAt(fd) * 0.4);
      });
      halo(lc, lh, (2.4 / (LZ - camZ)) * FW, (1.6 / (LZ - camZ)) * FH, LAMP, 0.2 * fl); // the lantern's glow
      halo(lc, lh, (0.7 / (LZ - camZ)) * FW, (0.6 / (LZ - camZ)) * FH, LAMP, 0.35 * fl);
      // and the pool of its light on the grass in front of the steps
      const pd = PZ - 1.4 - camZ;
      halo(colOf(0.5 / pd), hOfY(HZ + (EYE - IH) / pd), (2.2 / pd) * FW, (0.5 / pd) * FH, LAMP, 0.1 * fl);
    }

    // ----- The water mirrors what stands behind it. A thing standing in the
    // water is seen upside down about its own waterline: so the island's low
    // shore shows just under it, the pavilion further down (only the part of
    // it higher than the island hides), and past the top of everything the
    // sky and the far hills, about the far waterline. Softly, darker, the
    // brightest things the most, and wavering with the ripples. `own` says
    // what standing thing painted each half cell; LAYERS the waterline of
    // each, nearest first. Run once everything standing is drawn.
    const SA = new Float32Array(H2), CA = new Float32Array(H2);
    const SC = Float32Array.from({ length: cols }, (_, c) => Math.sin(c * 0.1)), CC = Float32Array.from({ length: cols }, (_, c) => Math.cos(c * 0.1));
    const LAYERS = [[ROCKS[0][1], ROCK_ID], [ROCKS[1][1], ROCK_ID + 1], [ROCKS[2][1], ROCK_ID + 2], [PZ - 0.3, PAV_ID], [BRIDGE_Z, BRIDGE_ID], [PINE[1], PINE_ID], [ROCKS[3][1], ROCK_ID + 3]].sort((a, b) => a[0] - b[0]);
    const LW = new Float32Array(LAYERS.length);
    function drawMirror(t) {
      const wl = hOfY(WL);
      for (let h = 0; h < H2; h++) { SA[h] = Math.sin(h * 0.8 + t * 1.7); CA[h] = Math.cos(h * 0.8 + t * 1.7); }
      LAYERS.forEach(([z], i) => { LW[i] = hOfY(HZ + EYE / (z - camZ)); });
      for (let c = 0; c < cols; c++) {
        let axis = wl; // the foot of the shore just above, if any
        for (let h = Math.max(0, Math.floor(wl)), p = h * cols + c; h < H2; h++, p += cols) {
          if (surf[p] !== 1) { if (h + 0.5 > wl + 0.5) axis = h + 1; continue; }
          const y = h + 0.5, gap = y - axis;
          const sway = (SA[h] * CC[c] + CA[h] * SC[c]) * Math.min(2, 0.3 + gap * 0.07); // sin(h * 0.8 + t * 1.7 + c * 0.1)
          const sc = Math.min(cols - 2, Math.max(0, Math.floor(c + sway)));
          let src = -1;
          const f0 = Math.floor(2 * axis - y);
          const o0 = f0 >= 0 ? own[f0 * cols + sc] : 0;
          if (o0 === FACE || o0 === BANKF) src = f0 * cols + sc;
          for (let i = 0; src < 0 && i < LAYERS.length; i++) {
            const f = Math.floor(2 * LW[i] - y), q = f * cols + sc;
            if (f >= 0 && f < LW[i] && own[q] === LAYERS[i][1]) src = q;
          }
          let r, g, b;
          if (src >= 0) { r = (RC[src] + RC[src + 1]) / 2; g = (GC[src] + GC[src + 1]) / 2; b = (BC[src] + BC[src + 1]) / 2; }
          else { // the sky beyond everything
            const q = (Math.max(-SH, Math.min(lastSky, Math.floor(2 * wl - y) - shift)) + SH) * cols + sc;
            r = SKYC[q * 3]; g = SKYC[q * 3 + 1]; b = SKYC[q * 3 + 2];
          }
          const dim = 0.62 / (1 + (r + g + b) / 700), k = 0.75 * (1 - smooth(10, 60, gap) * 0.4), warm = clamp01(((r - b) / (r + 1)) * 2);
          RC[p] += (r * dim - RC[p]) * k; GC[p] += (g * dim * (1 - 0.25 * warm) - GC[p]) * k; BC[p] += (b * dim * (1 - 0.15 * warm) - BC[p]) * k;
        }
      }
    }

    // ----- The rings. Each note sends one from the pavilion: a band of pale
    // light passing over the grass and the water, a darker trough behind it,
    // and on the water its crest drawn in fine strokes, fading as it spreads.
    const noteAt = (k) => T.first + k * T.beat;
    const rhoOf = (age) => R0 + SPREAD * age;
    const strOf = (age) => smooth(0, 0.25, age) * (1 - smooth(LIFE * 0.35, LIFE, age));
    const LIVE = new Float32Array(NOTES * 3);
    function ringLight(s) {
      let n = 0;
      for (let k = 0; k < NOTES; k++) { const age = s - noteAt(k); if (age > 0 && age < LIFE) { LIVE[n * 3] = rhoOf(age); LIVE[n * 3 + 1] = strOf(age); LIVE[n * 3 + 2] = 1 / (0.15 + 0.05 * age); n++; } }
      if (!n) return;
      for (let p = 0; p < N; p++) {
        const kind = surf[p];
        if (!kind) continue;
        const dd = DIST[p];
        let lit = 0;
        for (let i = 0; i < n * 3; i += 3) {
          const e = (dd - LIVE[i]) * LIVE[i + 2];
          if (e > -4 && e < 2) lit += LIVE[i + 1] * (Math.exp(-e * e) - 0.35 * Math.exp(-((e + 2.2) ** 2)));
        }
        if (lit) shine(p, RINGL, (kind === 1 ? 0.55 : 0.17) * lit);
      }
    }
    // A ring's crest on the water, traced round as moon-ripples traces its
    // rings: far and near arcs in strokes, brackets at its ends, only over
    // open water.
    const RN = 540, arcC = new Float32Array(RN), arcR = new Float32Array(RN), arcOk = new Uint8Array(RN), arcRow = new Float32Array(cols);
    function crest(rho, str) {
      let lo = -1, hi = -1;
      for (let j = 0; j < RN; j++) {
        const a = (2 * Math.PI * j) / RN, x = rho * Math.cos(a), d = PC + rho * Math.sin(a) - camZ;
        arcOk[j] = d > 1.2 ? 1 : 0;
        if (!arcOk[j]) continue;
        arcC[j] = colOf(x / d); arcR[j] = hOfY(HZ + EYE / d) / 2;
        if (lo < 0 || arcC[j] < arcC[lo]) lo = j;
        if (hi < 0 || arcC[j] > arcC[hi]) hi = j;
      }
      if (lo < 0 || arcC[hi] - arcC[lo] < 3) return;
      const put = (c, r, g) => {
        if (c < 0 || c >= cols || r < 0 || r >= rows) return;
        const q = 2 * r * cols + c, i = r * cols + c;
        if (surf[q] !== 1 || surf[q + cols] !== 1 || glyph[i] !== 32) return;
        glyph[i] = g; ink[i] = over(q + cols, WHITE + 1, 0.25 + 0.6 * str); bold[i] = 0;
      };
      const edge = Math.max(1, (arcC[hi] - arcC[lo]) * 0.05);
      for (const [from, to] of [[hi, lo], [lo, hi]]) {
        arcRow.fill(NaN);
        for (let j = from; j !== to; j = (j + 1) % RN) {
          const n = (j + 1) % RN, ca = arcC[j], cb = arcC[n];
          if (!arcOk[j] || !arcOk[n]) continue;
          for (let c = Math.max(0, Math.ceil(Math.min(ca, cb) - 0.5)); c <= Math.min(cols - 1, Math.max(ca, cb) - 0.5); c++) arcRow[c] = cb === ca ? arcR[j] : lerp(arcR[j], arcR[n], (c + 0.5 - ca) / (cb - ca));
        }
        flat(Math.max(0, arcC[lo] + edge), Math.min(cols, arcC[hi] - edge), (c) => arcRow[Math.min(cols - 1, Math.floor(c))], (c, r, g) => { if (hash(c, Math.floor(rho * 3)) < 0.35 + 0.6 * str) put(c, r, g); });
      }
      put(Math.floor(arcC[lo] + edge * 0.5), Math.floor(arcR[lo]), OPEN);
      put(Math.floor(arcC[hi] - edge * 0.5), Math.floor(arcR[hi]), CLOSE);
    }
    function crests(s) {
      for (let k = 0; k < NOTES; k++) { const age = s - noteAt(k); if (age > 0.1 && age < LIFE) crest(rhoOf(age), strOf(age)); }
    }

    // ----- Lily pads on the open water round the island and in front of it,
    // most with a lotus bud that opens as a ring passes it (from the second
    // ring on, so the first has shown what a ring does). Where a pad is
    // depends on the screen, so that a wide one has them out at the sides.
    const reach = (cols / 2) / FW; // half the screen's width, in frame heights
    const PADS = [];
    for (let tries = 0; tries < 900 && PADS.length < 14 + Math.round(reach * 10); tries++) {
      const z = R(5.6, 24), x = R(-reach * 1.05, reach * 1.05) * z, r = R(0.38, 0.62) * (z > 14 ? 1.2 : 1);
      if (hyp(x, z - ISLE[1]) < rim(Math.atan2(z - ISLE[1], x)) + r + 0.5 || x < bankEdge(z) + r + 0.4 || Math.abs(z - BRIDGE_Z) < 1 && x < 0) continue;
      if (PADS.some((q) => hyp(q.x - x, q.z - z) < q.r + r + 0.5)) continue;
      const bud = rand() < 0.68, dist = hyp(x, z - PC), note = 1 + Math.floor(rand() * 4);
      PADS.push({ x, z, r, notch: R(0, 6.28), bud, open: noteAt(note) + (dist - R0) / SPREAD + R(0, 0.15), lean: R(-0.08, 0.08) });
    }
    PADS.sort((a, b) => b.z - a.z);
    function drawPad(P) {
      const d = P.z - camZ;
      const dy0 = EYE / (d + P.r), dy1 = EYE / Math.max(0.6, d - P.r);
      const h0 = Math.max(0, Math.floor(hOfY(HZ + dy0))), h1 = Math.min(H2 - 1, Math.ceil(hOfY(HZ + dy1)));
      for (let h = h0; h <= h1; h++) {
        const dy = Yh[h] - shift / FH - HZ;
        if (dy <= 0) continue;
        const dd = EYE / dy, z = camZ + dd, c0 = Math.max(0, Math.floor(colOf((P.x - P.r) / dd))), c1 = Math.min(cols - 1, Math.ceil(colOf((P.x + P.r) / dd)));
        for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
          if (surf[p] !== 1) continue;
          const u = Xc[c] * dd - P.x, w = z - P.z, e = hyp(u, w) / P.r, ang = Math.atan2(w, u);
          if (e > 1 || (Math.abs(((ang - P.notch + 9.42) % 6.283) - 3.14) < 0.25 && e > 0.25)) continue;
          layAlong(p, PAD, 5, 1 + 1.6 * tex(u * 5 + P.x, w * 5) + (e > 0.78 ? (w > 0 ? 1.6 : 0.6) : 0), airAt(dd) * 0.6);
          surf[p] = 4;
        }
      }
    }
    // A lotus on its pad: a pink bud standing up; opening, its petals part,
    // flash pale as they open, and settle round a golden heart.
    // Whether a lotus at z shows over what is at half cell p: water and pads
    // lie behind it; the island's grass and face only if it is in front of
    // the island; the bank never; a standing thing if it is farther off.
    const ZOF = new Float32Array(16).fill(1e9);
    ZOF[FACE] = ISLE[1]; ZOF[BANKF] = 0; ZOF[PAV_ID] = PZ - 0.3; ZOF[PINE_ID] = PINE[1]; ZOF[BRIDGE_ID] = BRIDGE_Z;
    ROCKS.forEach((it, i) => { ZOF[ROCK_ID + i] = it[1]; });
    const seen = (p, z) => { const k = surf[p]; return k === 1 || k === 4 || (k === 2 ? z < ISLE[1] : k !== 3 && z < ZOF[own[p]]); };
    function drawLotus(P, s) {
      if (!P.bud) return;
      const o = smooth(0, 0.55, s - P.open), d = P.z - camZ, flash = smooth(0, 0.12, s - P.open) * (1 - smooth(0.2, 0.6, s - P.open));
      const size = 0.24 + 0.1 * o;
      board(P.z + 0.05, P.x + P.lean, -size * 1.3, size * 1.3, 0, 0.5, (p, u, v, pu, pv, c, h) => {
        if (!seen(p, P.z)) return;
        const ht = lerp(0.32, 0.2, o), k = (v - 0.03) / ht, a = Math.abs(u);
        const w = o < 0.5 ? lerp(0.12, 0.22, o * 2) * Math.sin(Math.PI * clamp01(k)) ** 0.6 * (1.1 - 0.45 * k) : lerp(0.22, 0.3, o) * (0.5 + 0.5 * k); // a pointed bud, then an open cup
        if (k < 0 || k > (o < 0.5 ? 1 : 0.8 + 0.2 * Math.abs(Math.cos(u * 22))) || a > Math.max(w, pu * 0.5)) return;
        if (o > 0.5 && a < Math.max(0.05, pu * 0.5) && k > 0.45 && k < 0.8) { keep(p, AMBER + 8); return; }
        const petal = o > 0.3 && Math.abs(((u * 9 / (0.5 + o)) % 1 + 1) % 1 - 0.5) < 0.12; // the parting between petals
        const shade = lerp(2, 5, o) + 1.2 * k - (petal ? 1.4 : 0) + (u > 0 ? 0.4 : 0) + 2 * flash;
        layAlong(p, LOTUS, 7, shade, airAt(d) * 0.5);
        surf[p] = 0;
      });
      const big = o > 0.6 ? (0.3 / d) * FW > 1.6 : o < 0.05 && (0.2 / d) * FW > 1.2; // a glyph on the heart, or on the tip of the bud
      const c = Math.floor(colOf((P.x + P.lean) / d)), hh = Math.floor(hOfY(HZ + (EYE - (o > 0.6 ? 0.18 : 0.4)) / d));
      if (big && c >= 0 && c < cols && hh >= 0 && hh < H2 && seen(hh * cols + c, P.z)) mark(c, hh >> 1, o > 0.6 ? STAR_ : HAT, o > 0.6 ? AMBER + 9 : LOTUS + 4, o > 0.6 ? 1 : 0);
    }

    // ----- White flowers in the bank's grass near the water. Each opens as one
    // of the first three rings reaches it: a dot, a small ring, then a white
    // star with a moment's flash; the nearest also a speck of white paint.
    const FLOWERS = [];
    for (let tries = 0; tries < 2500 && FLOWERS.length < 70; tries++) {
      const z = R(5, 24), edge = bankEdge(z), x = edge - R(0.2, 1.2 + z * 0.12);
      if (x / z < -reach * 1.05 || noise(x * 0.7 + seed, z * 0.7) < 0.45) continue; // they grow in drifts
      const k = Math.floor(rand() * BLOOMS), dist = hyp(x, z - PC);
      FLOWERS.push({ x, z, open: noteAt(k) + (dist - R0) / SPREAD + R(0, 0.3), big: rand() < 0.35 });
    }
    function drawFlowers(s) {
      for (const F of FLOWERS) {
        const age = s - F.open, d = F.z - camZ;
        if (age < 0 || d < 1) continue;
        const c = Math.floor(colOf(F.x / d)), hh = Math.floor(hOfY(HZ + (EYE - BH) / d)), r = hh >> 1;
        if (c < 0 || c >= cols || hh < 0 || hh >= H2 || surf[hh * cols + c] !== 3) continue;
        if (F.big && age > 0.35 && d < 14) keep(hh * cols + c, age < 0.7 ? WHITE + 2 : WHITE + 1);
        mark(c, r, age < 0.2 ? DOT : F.big && age > 0.35 ? STAR_ : PLUS, age < 0.7 ? WHITE + 2 : WHITE + 1, age > 0.15 ? 1 : 0);
        if (age < 0.6) halo(c + 0.5, hh + 0.5, 1.6, 1.4, RINGL, 0.25 * (1 - age / 0.6));
      }
    }

    // ----- Glyphs over the paint: stars, which twinkle; ripples on the water;
    // grass on the island and the bank; and a glitter of moonlight low on
    // the water below the moon.
    function drawMarks(s, t) {
      for (const [c, w, b, ph] of stars) {
        const h = w + shift;
        if (h < 0 || h >= H2) continue;
        const p = h * cols + c;
        if (surf[p] || own[p] || fix[p] || RC[p] + GC[p] + BC[p] > 300) continue;
        const tw = Math.sin(t * 2.4 + ph), glow = b > 0.9 ? 1 : 0;
        if (b < 0.55 && tw < -0.5) continue;
        mark(c, h >> 1, glow ? (tw > 0.4 ? STAR_ : PLUS) : b > 0.75 ? PLUS : (h & 1 ? DOT : HIGH), STAR + (b > 0.97 ? 3 : b > 0.85 ? 2 : b > 0.6 ? 1 : 0) + (tw > 0.7 && b > 0.6 && b <= 0.97 ? 1 : 0), glow);
        if (glow) shine(p, MOONL, 0.12);
      }
      for (let h = 1, p = cols; h < H2; h += 2, p += cols) for (let c = 0; c < cols; c++, p++) {
        const kind = surf[p], r = h >> 1;
        if (!kind || glyph[r * cols + c] !== 32) continue;
        if (kind === 1) {
          const n = tex(WX[p] * 3 + t * 0.2, WZ[p] * 10), gl = Math.exp(-(((Xc[c] - MOON[0]) / 0.16) ** 2)) * smooth(7, 4, WZ[p] - camZ);
          if (gl > 0.15 && hash(c, h + Math.floor(t * 4)) < gl * 0.35) { mark(c, r, hash(h, c) < 0.5 ? DASH : EQUAL, over(p, HALO + 4, 0.6)); shine(p, MOONL, 0.15 * gl); }
          else if (n > 0.64 && hash(Math.floor(WX[p] * 3), Math.floor(WZ[p] * 6)) < 0.18) mark(c, r, n > 0.7 ? WAVE : DASH, over(p, WATER + 7, 0.45));
        } else if (kind === 3 || kind === 2) {
          if (hash(c * 3 + 1, h) < 0.16) mark(c, r, [QUOTE, COMMA, HIGH, SEMI][(hash(h, c) * 4) | 0], over(p, GRASS + 7, 0.6));
        }
      }
    }

    // ----- The ending. The night thins away to the page in drifting patches,
    // from the edges of the screen in toward the moon, the moon last.
    const lag = new Float32Array(N), patchy = new Float32Array(N);
    { // how late each half cell goes: later nearer the moon, its disc last;
      // and how much the drifting patches count there
      const mc = colOf(MOON[0]), mh = (MOON[1] - Y0) * FH + SH; // the moon at rest, on screen
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        const dm = hyp((c + 0.5 - mc) / FW, (h + 0.5 - mh) / FH) / MOON[2];
        lag[p] = 0.55 * smooth(10, 1.2, dm) ** 0.7 + 0.65 * smooth(1.6, 0.9, dm);
        patchy[p] = 0.45 * (1 - smooth(2, 1, dm));
      }
    }
    function thin(s) {
      const k = lerp(-0.15, 1.65, clamp01((s - T.thin) / (T.end - T.thin))), drift = (s - T.thin) * 5;
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        if (k <= lag[p]) continue;
        const f = lag[p] + patchy[p] * smooth(0.3, 0.7, tex(Xc[c] * 26 + 300 + drift, Yh[h] * 26 + 17 - drift * 0.4)), a = 1 - smooth(f, f + 0.4, k);
        if (a >= 1) continue;
        const lum = RC[p] + GC[p] + BC[p], fam = VEIL + 6 * (lum > 480 ? 4 : Math.max(0, Math.min(3, Math.floor((lum - 70) / 110 + 0.5 + dither[p]))));
        const level = Math.min(6, Math.floor(a * 6 + dither[p] + 0.5));
        paint[p] = level > 0 ? fam + level : 0;
        if (h & 1 && a < 0.55) glyph[(h >> 1) * cols + c] = 32;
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
        t = Math.max(0, t);
        const s = t * SPEED;
        camZ = PUSH * (t / LENGTH); shift = Math.round(SH * tilted(s));
        fix.fill(0); surf.fill(0); own.fill(0);
        // the sky, with thin cloud drifting across it
        const dc = DRIFT * t * FW, k0 = Math.floor(dc), kf = dc - k0;
        for (let h = 0, p = 0; h < H2; h++) {
          const w = h - shift, q0 = (w + SH) * cols;
          if (w > lastSky) break;
          const up = HZ - wY(w), band = smooth(0.05, 0.2, up) * (1 - smooth(0.5, 0.75, up)) * (0.5 + 0.5 * Math.sin(up * 22) ** 2);
          for (let c = 0; c < cols; c++, p++) {
            const q = q0 + c;
            let r = SKYC[q * 3], g = SKYC[q * 3 + 1], b = SKYC[q * 3 + 2];
            if (band > 0) {
              const cc = Math.max(0, c - k0), n = CLOUDN[q0 + cc] * (1 - kf) + CLOUDN[q0 + Math.max(0, cc - 1)] * kf, cover = band * smooth(0.52, 0.7, n);
              if (cover > 0) { const A = along(SKY, 12, 5 + 3 * smooth(0.6, 0.8, n)); r += (A[0] - r) * cover * 0.7; g += (A[1] - g) * cover * 0.7; b += (A[2] - b) * cover * 0.7; }
            }
            RC[p] = r; GC[p] = g; BC[p] = b;
          }
        }
        drawGround(t, camZ, shift);
        // mist lying low over the far water, drifting
        for (let h = Math.max(0, Math.floor(hOfY(HZ - 0.02))); h < Math.min(H2, hOfY(HZ + 0.07)); h++) {
          const y = Yh[h] - shift / FH, m = smooth(HZ - 0.02, HZ + 0.01, y) * (1 - smooth(HZ + 0.03, HZ + 0.07, y));
          for (let c = 0, p = h * cols; c < cols; c++, p++) {
            const a = m * 0.55 * smooth(0.35, 0.7, tex(Xc[c] * 6 + t * 0.06, y * 60));
            if (a > 0.02) { const A = RGB[HAZE + 5]; RC[p] += (A[0] - RC[p]) * a; GC[p] += (A[1] - GC[p]) * a; BC[p] += (A[2] - BC[p]) * a; }
          }
        }
        ROCKS.forEach((it, i) => { if (it[1] > PINE[1]) { owner = ROCK_ID + i; drawRock(it); } });
        owner = PINE_ID; drawPine(t);
        owner = 0; drawStones();
        owner = PAV_ID; drawPavilion(s, t);
        ROCKS.forEach((it, i) => { if (it[1] <= PINE[1]) { owner = ROCK_ID + i; drawRock(it); } });
        owner = BRIDGE_ID; drawBridge();
        owner = 0;
        drawMirror(t);
        ringLight(s);
        for (const P of PADS) { drawPad(P); drawLotus(P, s); }
        crests(s);
        drawFlowers(s);
        drawMarks(s, t);
        settle();
        if (s > T.thin) thin(s);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: cloud, ripples, stars, the lily pads and the
  // flowers; `freezeAt` holds one moment (in seconds) on screen instead of
  // playing. Reduced motion holds a moment when rings are crossing the lake
  // and the first lotus and flowers have opened.
  const film = { length: LENGTH, still: 5.2 / SPEED, grid: [110, 56], createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
