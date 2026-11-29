/*
 * The gust of red petals: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="petal-gust.js"></script>
 *   <script>PetalGust.play().then(showThePage);</script>
 *
 * A Chinese ink-wash landscape in black, white and grey, with red for three
 * things only: the sun, the plum blossom and the wanderer's scarf, and a
 * paler red-pink for the small tree by the pavilion. On the left a column of
 * grey cliffs steps down through the mist from a pavilion, a waterfall
 * dropping from each step; pale peaks stand behind them, and a red sun and a
 * flock of birds above those. On the right a wanderer in a wide hat stands at
 * the tip of a great rock ledge under a twisted pine, their staff upright, their
 * red scarf streaming out to the right, plum in blossom below them. The wind
 * blows from the left: scarf and hem stream in waves, the falls pour, the sea
 * of cloud rolls right, needles and blossom tremble, a few petals fall and the
 * birds fly slowly left. A gust rises from below and lifts about fifty petals
 * off the plum at once, carrying them in a loose, curving stream behind the wanderer
 * and up toward the sun; it eases and the stream thins. The camera follows
 * them up and to the right, pushing in, until the sun fills the middle of the
 * frame at three times its size, the top of the pine along the lower edge and
 * the birds to the left, and the last petals fade across the sun. Then the
 * grey strip across the sun thickens and rolls out over the sky, over the sun
 * last, and thins away to the page. Five seconds (LENGTH, below).
 *
 * The painting is laid out in its own heights: x across from its left edge
 * (it is 0.714 wide), y down from its top. Everything lies on a layer at its
 * own distance. The camera turns toward the sun and zooms, which moves every
 * layer alike, and pushes toward it, which makes each layer grow about the sun
 * at its own rate, the nearest fastest. The whole film is a pure function of
 * time: createScene().render(t) fills a grid of characters and the colours
 * behind them, and the stage (ascii-stage.js) paints that grid on a canvas.
 */
const PetalGust = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description.
  const T = {
    gust: 2.5,   // a stronger gust rises from below and about fifty petals lift off the plum at once
    full: 3.1,   // the gust at full strength, the scarf whipping hardest
    ease: 5.5,   // the gust eases, and the stream of petals thins as it climbs
    move: 6.5,   // the camera moves up and to the right, pushing in, after the petals
    arrive: 9.5, // the sun fills the middle of the frame at three times its size
    last: 10.0,  // the clip is over: the strip of cloud across the sun thickens and rolls out over the sky
    thin: 10.6,  // everything is covered, the sun last, and the cloud thins away to the page
    end: 11.2,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays as gentle as the
  // description has it however fast the story is told.
  const WAVE = 1.5;   // waves a second running out along the scarf and the hem
  const FLOW = 0.22;  // painting heights a second the falls drop
  const ROLL = 0.014; // painting heights a second the nearest cloud rolls to the right; farther cloud goes slower
  const FLY = 0.009;  // and the birds fly to the left
  const BEAT = 0.5;   // seconds to a wingbeat
  const SHIVER = 0.9; // trembles a second in the needles and the blossom

  // Colours. `swatch` adds a run of colours to INK and gives the index of the
  // first. The greys are neutral, from ink to the paper.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const NL = 32;
  const level = (L) => Math.round(16 + 232 * L); // a lightness, 0 to 1, as a value of 0 to 255
  const GREY = swatch(...Array.from({ length: NL }, (_, i) => '#' + level(i / (NL - 1)).toString(16).padStart(2, '0').repeat(3)));
  const tone = (L) => GREY + (L <= 0 ? 0 : L >= 1 ? NL - 1 : Math.round(L * (NL - 1)));
  // The three reds, each from shadow to light, and the small tree's red-pink.
  const SUNR = swatch('#d42420', '#ec2d26', '#f0473f', '#f5867c', '#f8aaa2', '#fbcbc6'); // the sun: its top, its body, its foot, paler under the strip, palest where the cloud thins over it
  const PLUM = swatch('#741019', '#9c1922', '#c0252b', '#da393b', '#ec6a6b'); // blossom and petals
  const SCARF = swatch('#87101a', '#aa141e', '#c92128', '#e04449'); // the scarf, its folds to its lit edge
  const PINK = swatch('#a35a69', '#bf808c', '#d8a8b0'); // the small tree by the pavilion
  // The cloud the picture leaves in, thinning to the page: FL lightnesses,
  // each in FA strengths short of solid (solid is the grey itself).
  const FL = 6, FA = 6, FOGL = 0.7;
  const FOG = swatch(...Array.from({ length: FL * FA }, (_, i) => {
    const v = level(FOGL + ((1 - FOGL) * Math.floor(i / FA)) / (FL - 1));
    return `rgba(${v},${v},${v},${(((i % FA) + 1) / (FA + 1)).toFixed(3)})`;
  }));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVY, HAT, VEE, STAR] = code("|/\\_-'`,.~^v*");
  const FALLING = code("|:|'|."), SPRAY = code(".'`,"), STREAK = code('|!:|');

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
    const step = (c) => { // twice the row the line is on at column c: even is a row edge, odd a row middle
      const y = r0 + (dr * (Math.min(hi, Math.max(lo, c + 0.5)) - c0)) / dc, f = y - Math.floor(y);
      return Math.floor(y) * 2 + (f < 0.25 ? 0 : f < 0.72 ? 1 : 2);
    };
    for (let c = Math.floor(lo); c < hi; c++) {
      const xa = Math.max(lo, c), xb = Math.min(hi, c + 1);
      if (xb - xa < 0.35) continue;
      const y = r0 + (dr * ((xa + xb) / 2 - c0)) / dc, r = Math.floor(y), f = y - r;
      if (slope > 0.6) put(c, r, rising ? SLASH : BACK);
      else if (slope > 0.2) put(c, r, f < 0.36 ? (rising ? HIGH : TICK) : f > 0.64 ? (rising ? COMMA : DOT) : DASH);
      else { // nearly flat: __,--' in half-row steps
        const q = step(c), up = step(c + (rising ? 1 : -1)) < q, down = step(c + (rising ? -1 : 1)) > q;
        if (q % 2 === 0) put(c, q / 2 - 1, LOW);
        else put(c, (q - 1) / 2, up ? (rising ? HIGH : TICK) : down ? (rising ? COMMA : DOT) : DASH);
      }
    }
  }

  // A soft texture that repeats: TS texels square, read smoothly between
  // them, so that cloud, mist and the grain of rock cost a lookup each instead
  // of a sum of noise. Made once, the first time a scene is.
  const TS = 128, TEX = new Float32Array(TS * TS);
  let textured = false;
  function texture() {
    if (textured) return;
    textured = true;
    for (let o = 0, P = 4, a = 0.5; o < 5; o++, P *= 2, a *= 0.55) {
      const at = (m, n) => hash((m % P) + 977 * o, (n % P) + 131 * o);
      for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
        const x = (i * P) / TS, y = (j * P) / TS, xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
        TEX[j * TS + i] += a * lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of TEX) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < TEX.length; i++) TEX[i] = (TEX[i] - lo) / (hi - lo);
  }
  function tex(u, v) {
    const xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
    const x0 = xi & (TS - 1), x1 = (xi + 1) & (TS - 1), y0 = (yi & (TS - 1)) * TS, y1 = ((yi + 1) & (TS - 1)) * TS;
    const a = TEX[y0 + x0], b = TEX[y0 + x1], c = TEX[y1 + x0];
    return a + (b - a) * fx + (c - a + (a - b - c + TEX[y1 + x1]) * fx) * fy;
  }
  // A piecewise straight line through [[a, b], ...], in order of a: b at a.
  function along(pts, a) {
    let i = 1;
    while (i < pts.length - 1 && a > pts[i][0]) i++;
    const [a0, b0] = pts[i - 1], [a1, b1] = pts[i];
    return b0 + (b1 - b0) * clamp01((a - a0) / (a1 - a0));
  }

  // The painting, in its own heights: x across from its left edge, y down from its top.
  const PW = 857 / 1200;               // its width
  const SUN = [0.5433, 0.0808, 0.032]; // the sun: centre and radius
  const STRIP = 0.0885;                // the strip of grey cloud across its lower part

  // The camera. It starts on the painting and ends on the sun, ZOOM times
  // the painting's scale; the push makes the nearest things 1 / (1 - DOLLY)
  // times larger again. Each layer feels the push by its DEPTH: the sky and
  // the sun none, the ledge and all on it the whole of it.
  const ZOOM = 3, DOLLY = 0.16;
  const SKY = 0, FLOCK = 1, PEAKS = 2, CLIFF = 3, SEA = 4, NEAR = 5, DEPTH = [0, 0.06, 0.15, 0.4, 0.55, 1];
  // A screen narrower than NARROW (width over height) shows that much of the
  // painting across; one wider than WIDE shows a band of its height, down to
  // BAND, from just over the sun to the plum under the ledge.
  const NARROW = 0.68, WIDE = 1.85, BAND = [0.04, 0.76];
  // The move eases in and out over this much of itself, and is even between.
  const EASE = 0.1;
  const glide = (u) => (u < EASE ? (u * u) / (2 * EASE) : u > 1 - EASE ? 1 - EASE - (1 - u) ** 2 / (2 * EASE) : u - EASE / 2) / (1 - EASE);

  // The grey clouds in the sky round the sun: [across, down, half width, half height, how dark].
  const CLOUDS = [
    [0.4, 0.045, 0.13, 0.016, 0.26], [0.27, 0.018, 0.07, 0.01, 0.18],
    [0.665, 0.138, 0.1, 0.014, 0.32], [0.69, 0.172, 0.085, 0.011, 0.26], [0.6, 0.198, 0.07, 0.008, 0.16], [0.648, 0.108, 0.05, 0.006, 0.18],
  ];
  // The birds, as the painting has them: across, down. They fly slowly left.
  const BIRDS = [[0.421, 0.139], [0.4375, 0.127], [0.4525, 0.135], [0.469, 0.121], [0.446, 0.148], [0.467, 0.15], [0.485, 0.145], [0.4975, 0.1325], [0.508, 0.1625], [0.524, 0.15], [0.5425, 0.116], [0.58, 0.146]];
  const SPAN = 0.013; // a bird's wingspan
  // The far peaks: [across, top, half width 0.15 below the top, lightness].
  const SPIRES = [
    [0.205, 0.032, 0.05, 0.58], [0.24, 0.075, 0.03, 0.62], [0.27, 0.1, 0.035, 0.64], [0.3, 0.09, 0.03, 0.62], [0.33, 0.14, 0.03, 0.66],
    [0.35, 0.125, 0.03, 0.62], [0.372, 0.094, 0.05, 0.58], [0.398, 0.13, 0.03, 0.62], [0.425, 0.16, 0.035, 0.66], [0.462, 0.19, 0.04, 0.72], [0.52, 0.215, 0.045, 0.78],
  ];
  // The column of cliffs, back to front: blocks of rock, each a flat step with
  // a face below it: [left, right, top, foot, how far the left edge leans out
  // for each unit down, the right edge, the face's lightness].
  const BLOCKS = [
    [0.022, 0.215, 0.1, 0.36, 0.12, -0.1, 0.42],   // the highest, behind the pavilion
    [0.13, 0.338, 0.188, 0.34, 0.12, 0.15, 0.36],  // the pavilion's step
    [0.028, 0.15, 0.318, 0.52, 0.06, -0.12, 0.38], // a step on the left
    [0.148, 0.312, 0.3, 0.46, 0.0, 0.2, 0.36],
    [0.165, 0.37, 0.42, 0.8, 0.05, 0.05, 0.3],     // the step the longest fall drops from
    [0.05, 0.142, 0.532, 0.74, 0.06, -0.06, 0.33], // a pillar on the left
    [0.132, 0.248, 0.6, 0.88, 0.05, 0.0, 0.32],
    [0.24, 0.43, 0.722, 1.0, 0.02, 0.05, 0.28],    // the lowest
  ];
  const FALLS = [ // a fall from each step: [block, across, top, foot, width]
    [1, 0.222, 0.196, 0.305, 0.008], [3, 0.262, 0.308, 0.42, 0.01], [4, 0.265, 0.428, 0.75, 0.014], [6, 0.228, 0.75, 0.93, 0.01], [7, 0.31, 0.78, 0.95, 0.008],
  ];
  const PINES = [ // small pines on the steps: [block, across, height]
    [0, 0.045, 0.06], [0, 0.1, 0.075], [0, 0.152, 0.05], [0, 0.19, 0.035], [1, 0.292, 0.04], [1, 0.318, 0.028],
    [2, 0.06, 0.05], [2, 0.105, 0.035], [4, 0.2, 0.04], [4, 0.33, 0.035], [4, 0.356, 0.026],
    [5, 0.068, 0.058], [5, 0.112, 0.046], [7, 0.29, 0.048], [7, 0.35, 0.042], [7, 0.396, 0.03],
  ];
  const PAVILION = [1, 0.233]; // the block it stands on, and where across
  const BLUSH = [0.173, 0.157, 0.026]; // the small red-pink tree beside it: centre and radius
  // Mist lying across the cliffs in bands, in front of them: [down, half thickness, how thick].
  const WISPS = [[0.29, 0.018, 0.55], [0.47, 0.022, 0.65], [0.64, 0.03, 0.75]];
  // Where the top of the sea of cloud lies across the world, [across, down]:
  // far, filling the gaps below the cliffs, and near, at the foot of the ledge.
  const SEATOP = [[-9, 0.62], [-0.3, 0.6], [0.0, 0.64], [0.08, 0.68], [0.14, 0.82], [0.22, 0.9], [0.3, 0.95], [0.38, 0.88], [0.46, 0.86], [0.55, 0.92], [0.72, 0.9], [9, 0.86]];
  const NEARTOP = [[-9, 1.3], [0.3, 1.15], [0.4, 1.02], [0.5, 0.98], [0.58, 0.93], [0.64, 0.9], [0.72, 0.86], [0.8, 0.8], [0.9, 0.74], [1.0, 0.7], [9, 0.68]];

  // The ledge, seen a little from above: the back of its flat top, left to
  // right [across, down]; the front edge of that top, below which the face
  // drops; the face's left edge going down [down, across]; and the top of the
  // lower crag under it. Past the painting's right edge it falls away into the cloud.
  const LIP = [[0.336, 0.54], [0.36, 0.536], [0.42, 0.535], [0.5, 0.537], [0.56, 0.536], [0.6, 0.524], [0.65, 0.514], [0.714, 0.51], [0.78, 0.515], [0.83, 0.53], [0.86, 0.56], [0.88, 0.62], [0.9, 0.75], [0.93, 1.0], [1.0, 1.6]];
  const BRINK = [[0.336, 0.546], [0.4, 0.562], [0.467, 0.58], [0.542, 0.598], [0.6, 0.606], [0.714, 0.614], [0.8, 0.62], [0.85, 0.63], [0.88, 0.66], [0.9, 0.78], [1.0, 1.6]];
  const FACE = [[0.54, 0.336], [0.565, 0.35], [0.59, 0.372], [0.62, 0.395], [0.67, 0.408], [0.74, 0.42], [0.82, 0.432], [0.9, 0.44], [1.0, 0.43], [1.6, 0.42]];
  const CRAG = [[0.39, 0.97], [0.405, 0.9], [0.43, 0.875], [0.47, 0.868], [0.51, 0.876], [0.55, 0.86], [0.59, 0.866], [0.62, 0.885], [0.64, 0.95], [0.66, 1.3]];
  const SPILL = [0.552, 0.6, 0.8, 0.02]; // the thin fall from its right side: across, top, foot, width
  // The pine on the ledge: its trunk [across, down, width] from the root up,
  // its boughs [width, points...], and its needles in flat layers [across, down, half width, half height].
  const TRUNK = [[0.597, 0.553, 0.044], [0.581, 0.515, 0.034], [0.563, 0.477, 0.028], [0.541, 0.44, 0.025], [0.526, 0.405, 0.022], [0.524, 0.372, 0.019], [0.534, 0.342, 0.016], [0.546, 0.312, 0.013], [0.55, 0.285, 0.01], [0.546, 0.258, 0.007], [0.54, 0.232, 0.004]];
  const BOUGHS = [
    [0.008, [0.527, 0.383], [0.49, 0.373], [0.45, 0.37], [0.41, 0.366], [0.37, 0.362], [0.335, 0.364]],
    [0.006, [0.534, 0.345], [0.5, 0.333], [0.465, 0.327]],
    [0.007, [0.548, 0.302], [0.59, 0.296], [0.63, 0.296], [0.67, 0.3], [0.705, 0.306]],
    [0.004, [0.55, 0.28], [0.575, 0.27], [0.6, 0.266]],
    [0.004, [0.546, 0.262], [0.52, 0.252], [0.495, 0.252]],
    [0.013, [0.595, 0.535], [0.61, 0.497], [0.624, 0.462], [0.621, 0.432], [0.63, 0.41]], // the second, smaller tree beside it
    [0.004, [0.623, 0.44], [0.655, 0.422], [0.69, 0.412]],
  ];
  const PADS = [
    [0.545, 0.222, 0.06, 0.013], [0.54, 0.253, 0.105, 0.015], [0.47, 0.318, 0.07, 0.017], [0.385, 0.352, 0.072, 0.016],
    [0.655, 0.3, 0.058, 0.019], [0.592, 0.283, 0.036, 0.011], [0.507, 0.362, 0.03, 0.01], [0.633, 0.402, 0.07, 0.016], [0.662, 0.374, 0.04, 0.011],
  ];
  const SCRUB = [[0.545, 0.522, 0.035, 0.012], [0.64, 0.5, 0.03, 0.014]]; // dark scrub round the pine's foot
  // The plum's limbs: [width, how thickly it blooms, points from the root...].
  // Its blossom fills the lower right and climbs the right edge beside the pine.
  const LIMBS = [
    [0.008, 1, [0.77, 0.7], [0.735, 0.63], [0.705, 0.575], [0.68, 0.525], [0.66, 0.48], [0.652, 0.44], [0.66, 0.4]],
    [0.005, 1, [0.705, 0.575], [0.67, 0.565], [0.635, 0.555], [0.6, 0.535], [0.578, 0.505]],
    [0.005, 1, [0.68, 0.525], [0.7, 0.49], [0.712, 0.455]],
    [0.008, 1, [0.79, 0.85], [0.74, 0.795], [0.69, 0.758], [0.645, 0.732], [0.6, 0.712], [0.56, 0.688]],
    [0.005, 1, [0.69, 0.758], [0.672, 0.715], [0.662, 0.675]],
    [0.006, 0.7, [0.73, 0.91], [0.675, 0.865], [0.625, 0.832], [0.578, 0.808], [0.54, 0.792]],
    [0.004, 0.15, [0.6, 0.98], [0.555, 0.925], [0.51, 0.878], [0.47, 0.852], [0.43, 0.836], [0.4, 0.822]],
  ];
  // The petals' stream: the path the gust carries them along, from the plum
  // under the ledge, up past its tip, behind the wanderer and up toward the
  // sun, across which the last of them fade.
  const STREAM = [[0.62, 0.725], [0.55, 0.68], [0.48, 0.62], [0.44, 0.555], [0.434, 0.48], [0.445, 0.4], [0.47, 0.31], [0.5, 0.225], [0.525, 0.15], [0.545, 0.085], [0.562, 0.035]];
  const PETALS = 50, LAST = 6; // how many lift, and how many of those reach the sun

  // The wanderer, in painting heights from the ground between their feet: u
  // across, v down. They are drawn at least FIG half rows tall (FIGH is their
  // height with the hat), and their hat taller and wider than the painting has
  // it, so that it reads as a cone. The hat [tip, foot of the cone, its half
  // width there, foot of the brim, the brim's half width]; the head [across,
  // down, half width, half height]; the robe from the shoulders down [v, front
  // edge, back edge], the hand on the staff where it reaches out furthest; the
  // staff [across, top, foot]; where the scarf is knotted; its two ends
  // [length, angle below level, how far its waves swing].
  const FEET = [0.437, 0.5355], FIG = 14, FIGH = 0.108;
  const CONE = [-0.108, -0.088, 0.014, -0.082, 0.022], HEAD = [0, -0.078, 0.0055, 0.0055];
  const ROBE = [
    [-0.073, -0.007, 0.007], [-0.07, -0.012, 0.0095], [-0.064, -0.0145, 0.011], [-0.058, -0.0175, 0.012], [-0.053, -0.021, 0.0125],
    [-0.048, -0.0195, 0.013], [-0.04, -0.018, 0.014], [-0.034, -0.0165, 0.015], [-0.03, -0.0125, 0.016], [-0.02, -0.012, 0.018],
    [-0.01, -0.0125, 0.02], [-0.004, -0.013, 0.021], [0, -0.009, 0.012],
  ];
  const FRONT = ROBE.map(([v, f]) => [v, f]), BACKS = ROBE.map(([v, , b]) => [v, b]);
  const STAFF = [-0.0245, -0.079, 0.001], NECK = [0.007, -0.068];
  const TAILS = [[0.066, -0.04, 0.005], [0.056, 0.22, 0.007]];

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    texture();
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2, cells = cols * rows, k2 = aspect / 2; // half rows, and a half row's height in columns
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N);
    const lum = new Float32Array(N), fix = new Uint8Array(N), thr = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) thr[p] = ((BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16 + 0.6 * hash(c, h + 7)) % 1;

    // The framing at the start. The painting's height fills the screen with
    // its middle in the middle, or on a narrow screen its width does, keeping
    // its right edge, with more sky above and cloud below; a very wide one
    // shows a band of it. The camera ends on the sun at ZOOM times the scale
    // the painting's whole height fills the screen at.
    const full = H2 * k2, ratio = cols / full; // columns to a painting height when its height fills the screen; the screen's width over its height
    let K0 = full, C0y = 0.5;
    if (ratio < NARROW) K0 = cols / NARROW;
    else if (ratio > WIDE) {
      const band = Math.max(BAND[1] - BAND[0], 1 - (ratio - WIDE) * 0.8);
      K0 = full / band; C0y = lerp(0.5, (BAND[0] + BAND[1]) / 2, (1 - band) / (1 - BAND[1] + BAND[0]));
    }
    const vw = cols / K0, C0x = Math.max(PW / 2, PW - vw / 2), K1 = ZOOM * Math.min(K0, full);
    // What the camera will ever see, with a margin: the world must be there.
    const XL = C0x - vw / 2 - 0.08, XR = C0x + vw / 2 + 0.08;
    const YT = Math.min(C0y - full / K0 / 2, SUN[1] - full / K1 / 2) - 0.08;
    const FS = Math.max(1, FIG / ((FIGH * K0) / k2)); // how much larger than the painting the wanderer is drawn

    // The camera at story time s: its centre, columns to a painting height,
    // and how far it has pushed in; and through it, where each column and
    // half row of the screen falls on each layer.
    const Xc = DEPTH.map(() => new Float32Array(cols)), Yh = DEPTH.map(() => new Float32Array(H2));
    let Kc = K0, Cx = C0x, Cy = C0y, push = 0;
    function aim(s) {
      const u = glide(clamp01((s - T.move) / (T.arrive - T.move)));
      Cx = lerp(C0x, SUN[0], u); Cy = lerp(C0y, SUN[1], u); Kc = K0 * (K1 / K0) ** u; push = DOLLY * u;
      for (let l = 0; l < DEPTH.length; l++) {
        const m = 1 - DEPTH[l] * push, X = Xc[l], Y = Yh[l];
        for (let c = 0; c < cols; c++) X[c] = SUN[0] + (Cx - SUN[0] + (c + 0.5 - cols / 2) / Kc) * m;
        for (let h = 0; h < H2; h++) Y[h] = SUN[1] + (Cy - SUN[1] + ((h + 0.5 - H2 / 2) * k2) / Kc) * m;
      }
    }
    const colAt = (x, l) => cols / 2 + (SUN[0] + (x - SUN[0]) / (1 - DEPTH[l] * push) - Cx) * Kc;
    const halfAt = (y, l) => H2 / 2 + ((SUN[1] + (y - SUN[1]) / (1 - DEPTH[l] * push) - Cy) * Kc) / k2;
    const unit = (l) => Kc / (1 - DEPTH[l] * push); // columns to a painting height on layer l
    const B = [0, 0, 0, 0]; // the screen box within() found: first and last column, first and last half row
    function within(x0, x1, y0, y1, l) {
      B[0] = Math.max(0, Math.floor(colAt(x0, l))); B[1] = Math.min(cols - 1, Math.floor(colAt(x1, l)));
      B[2] = Math.max(0, Math.floor(halfAt(y0, l))); B[3] = Math.min(H2 - 1, Math.floor(halfAt(y1, l)));
      return B[0] <= B[1] && B[2] <= B[3];
    }

    // Lay a grey of lightness L over a half cell, covering it by a; whatever
    // covers a half cell more than half hides the red and the character there.
    function lay(c, h, L, a) {
      const p = h * cols + c;
      if (a >= 1) lum[p] = L; else lum[p] += (L - lum[p]) * a;
      if (a > 0.5) { fix[p] = 0; glyph[(h >> 1) * cols + c] = 32; }
    }
    function redden(c, h, k) { if (c >= 0 && c < cols && h >= 0 && h < H2) { fix[h * cols + c] = k; glyph[(h >> 1) * cols + c] = 32; } }
    const pen = (k, heavy = 0) => (c, r, g) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = g; ink[i] = k; bold[i] = heavy; } };
    const stroke = (x0, y0, x1, y1, l, put) => line(colAt(x0, l), halfAt(y0, l) / 2, colAt(x1, l), halfAt(y1, l) / 2, put);
    // A speck of red at (x, y) on layer l, rx across and ry down: a half cell
    // at least, an oval once the camera is near enough.
    function speck(x, y, l, rx, ry, k) {
      const u = unit(l), cc = colAt(x, l), hh = halfAt(y, l), a = rx * u, b = (ry * u) / k2;
      if (a < 0.8) { redden(Math.floor(cc), Math.floor(hh), k); return; }
      for (let h = Math.max(0, Math.floor(hh - b)); h <= Math.min(H2 - 1, Math.floor(hh + b)); h++) {
        for (let c = Math.max(0, Math.floor(cc - a)); c <= Math.min(cols - 1, Math.floor(cc + a)); c++) {
          if (((c + 0.5 - cc) / a) ** 2 + ((h + 0.5 - hh) / Math.max(0.6, b)) ** 2 <= 1.15) redden(c, h, k);
        }
      }
    }

    // Wider screens see more of the world than the painting holds: more cliffs,
    // falls and pines to the left, hazier the farther out, more peaks behind
    // them, more plum to the right, more clouds in the sky. All of it is made
    // here from the seed, so nothing repeats.
    const blocks = [], falls = FALLS.map((f) => f.slice()), pines = PINES.map((p) => p.slice()), clouds = CLOUDS.slice(), spires = SPIRES.slice(), limbs = LIMBS.slice();
    for (let x = 0.02; x > XL; ) { // a column of steps going down into the cloud, paler the farther out
      const w = R(0.1, 0.2), x0 = x - w, haze = Math.min(0.22, 0.08 - x * 0.2);
      for (let top = R(0.14, 0.42), k = 0; k < 3 && top < 0.6; k++) {
        const foot = top + R(0.14, 0.24), a = x0 + R(-0.01, 0.03) + k * R(0, 0.04), b = x - R(0, 0.03) - k * R(0, 0.04), id = blocks.length;
        blocks.push([a, b, top, foot, R(-0.08, 0.1), R(-0.08, 0.1), 0.38 + haze + R(-0.03, 0.03)]);
        if (rand() < 0.7) falls.push([-1 - id, lerp(a, b, R(0.3, 0.75)), top + 0.006, foot - R(0.03, 0.08), R(0.006, 0.012)]);
        for (let n = rand() < 0.5 ? 2 : 1; n > 0; n--) pines.push([-1 - id, lerp(a, b, R(0.1, 0.9)), R(0.03, 0.06)]);
        top = foot - R(0.02, 0.08);
      }
      x = x0 - R(0.02, 0.08);
    }
    const more = blocks.length; // the painting's own blocks come after these, in front
    blocks.push(...BLOCKS);
    for (const f of falls) if (f[0] < 0) f[0] = -1 - f[0]; else f[0] += more;
    for (const p of pines) if (p[0] < 0) p[0] = -1 - p[0]; else p[0] += more;
    for (let x = 0.16 - R(0.02, 0.06); x > XL - 0.05; x -= R(0.06, 0.14)) spires.push([x, R(0.06, 0.2), R(0.035, 0.06), R(0.6, 0.74)]);
    for (let x = 0.6 + R(0.03, 0.08); x < XR + 0.05; x += R(0.08, 0.16)) spires.push([x, R(0.2, 0.27), R(0.04, 0.07), R(0.76, 0.84)]);
    for (let y = YT + R(0, 0.05); y < 0.32; y += R(0.04, 0.08)) {
      for (let x = XL + R(-0.1, 0.1); x < XR; x += R(0.16, 0.32)) {
        if ((x > 0.2 && x < 0.78 && y > -0.03) || Math.hypot(x - SUN[0], y - SUN[1]) < 0.12) continue; // the painting's own sky has its own clouds
        clouds.push([x, y, R(0.05, 0.13), R(0.005, 0.013), R(0.08, 0.22)]);
      }
    }
    for (let x = PW + R(0.03, 0.08); x < XR + 0.05; x += R(0.07, 0.14)) { // more plum, growing from the rock and the cloud to the right
      const pts = [[x, Math.min(0.9, along(LIP, x) + R(0.06, 0.14))]];
      let a = -Math.PI / 2 + R(-0.8, 0.6);
      for (let k = 0; k < 5; k++) {
        const [px, py] = pts[pts.length - 1], len = R(0.03, 0.055);
        pts.push([px + Math.cos(a) * len, py + Math.sin(a) * len]);
        a += R(-0.5, 0.5);
      }
      limbs.push([R(0.004, 0.007), R(0.5, 1), ...pts]);
    }
    const topOf = (b, x) => blocks[b][2] + 0.006 * (tex(x * 200, b * 19) - 0.5) + 0.002 * (tex(x * 800, b * 7) - 0.5); // a step's top at x

    // The far peaks' skyline, worked out once across everything the camera
    // can see: the top at each x, and whose it is.
    const P0 = XL - 0.1, P1 = XR + 0.1, PN = Math.ceil((P1 - P0) * 1500);
    const ptop = new Float32Array(PN), pwho = new Int16Array(PN);
    for (let i = 0; i < PN; i++) {
      const x = P0 + ((i + 0.5) / PN) * (P1 - P0);
      let best = 9, who = -1;
      for (let j = 0; j < spires.length; j++) {
        const [sx, sy, sw] = spires[j], k = Math.abs(x - sx) / sw;
        if (k > 4) continue;
        const y = sy + 0.15 * k ** 1.3 + 0.022 * (noise(x * 60, j * 7.3) - 0.5) + 0.008 * (noise(x * 240, j * 7.3 + 3) - 0.5);
        if (y < best) { best = y; who = j; }
      }
      ptop[i] = best; pwho[i] = who;
    }

    // Rounded billows side by side along the top of the cloud: how high each
    // stands (0 to 1), sampled CAPS times a painting height across the world.
    const CAPS = 1000, CX = XL - 0.4, capN = Math.ceil((XR + 0.4 - CX) * CAPS), caps = new Float32Array(capN);
    for (let x = 0; x < capN; ) {
      const w = R(0.015, 0.04) * CAPS, top = R(0.35, 1);
      for (let i = Math.max(0, Math.ceil(x - w)); i <= Math.min(capN - 1, Math.floor(x + w)); i++) caps[i] = Math.max(caps[i], top * Math.sqrt(Math.max(0, 1 - ((i - x) / w) ** 2)));
      x += w * R(0.8, 1.4);
    }
    const capAt = (x) => { const i = Math.floor((x - CX) * CAPS); return i < 0 || i >= capN ? 0.5 : caps[i]; };

    // The pine's needles: each layer a row of flat clumps with ragged edges,
    // [across, down, half width, half height, which layer], and the same for
    // the scrub at its foot and the small pines on the cliffs, those measured
    // up from the pine's foot.
    const clumps = (x, y, hw, hh, id) => {
      const n = Math.max(2, Math.round(hw / 0.008)), step = (2 * hw) / n, out = [];
      for (let j = 0; j < n; j++) {
        const env = Math.sin((Math.PI * (j + 0.5)) / n) ** 0.6;
        out.push([x - hw + (j + 0.5) * step + R(-0.3, 0.3) * step, y + hh * (R(-0.5, 0.25) * (1 - env) + R(-0.4, 0.2)), step * R(0.9, 1.3), hh * (0.6 + 0.5 * env) * R(0.8, 1.25), id]);
      }
      return out;
    };
    const crown = PADS.map(([x, y, hw, hh], i) => clumps(x, y, hw, hh, 50 + i));
    const scrub = SCRUB.map(([x, y, hw, hh], i) => clumps(x, y, hw, hh, 70 + i));
    const pineTops = pines.map(([, x, size], i) => [0, 1, 2].map((j) => {
      const side = j === 1 ? -0.22 : j === 2 ? 0.24 : 0.04;
      return clumps(x + side * size + 0.07 * size * (1 - j), -size * (0.92 - 0.28 * j), size * (0.24 + 0.13 * j), size * 0.08, i * 3 + j);
    }));

    // The plum: every piece of its wood as [width, x0, y0, x1, y1], and every
    // blossom as [x, y, shade, sparkle]. Limbs zigzag; twigs grow off them up
    // and out, with blossom in clusters at their joints.
    const wood = [], blooms = [];
    const cluster = (x, y, n) => { for (let j = 0; j < n; j++) blooms.push([x + R(-0.008, 0.008), y + R(-0.007, 0.005), 1 + Math.floor(rand() * 4), rand() < 0.22]); };
    for (const [width, bloom, ...pts] of limbs) {
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], w = width * (1 - (0.6 * i) / pts.length);
        wood.push([w, x0, y0, x1, y1]);
        if (rand() < 0.75 * bloom) cluster(x1, y1, 2 + Math.floor(rand() * 4));
        for (let n = 0; n < 3; n++) {
          if (rand() < 0.4) continue;
          const k = R(0.2, 0.9);
          let x = lerp(x0, x1, k), y = lerp(y0, y1, k), a = Math.atan2(y1 - y0, x1 - x0) + (rand() < 0.5 ? -1 : 1) * R(0.5, 1.2);
          if (Math.sin(a) > 0.2) a = -a; // up or out, never down
          for (let j = 0; j < 2; j++) {
            const len = R(0.01, 0.024), nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
            wood.push([w * 0.45, x, y, nx, ny]);
            if (rand() < bloom) cluster(nx, ny, 1 + Math.floor(rand() * 4));
            x = nx; y = ny; a += R(-0.7, 0.7);
          }
        }
      }
    }
    // How far the plum trembles at (x, y), more in the gust.
    const shiver = (x, y, t, gust) => 0.0015 * (1 + 2 * gust) * Math.sin(2 * Math.PI * SHIVER * t + x * 90 + y * 70);

    // The petals' stream: its path, by distance along it (0 at the plum, 1
    // over the sun), with the way across it at each point.
    const SN = 240, path = new Float32Array((SN + 1) * 4);
    {
      const dense = [];
      for (let i = 0; i < STREAM.length - 1; i++) {
        const p0 = STREAM[Math.max(0, i - 1)], p1 = STREAM[i], p2 = STREAM[i + 1], p3 = STREAM[Math.min(STREAM.length - 1, i + 2)];
        for (let j = 0; j < 24; j++) {
          const q = j / 24, q2 = q * q, q3 = q2 * q, cr = (a, b, c, d) => 0.5 * (2 * b + (c - a) * q + (2 * a - 5 * b + 4 * c - d) * q2 + (3 * b - a - 3 * c + d) * q3);
          dense.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
        }
      }
      dense.push(STREAM[STREAM.length - 1]);
      const run = [0];
      for (let i = 1; i < dense.length; i++) run.push(run[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
      const total = run[run.length - 1];
      for (let i = 0, j = 1; i <= SN; i++) {
        const d = (i / SN) * total;
        while (j < dense.length - 1 && run[j] < d) j++;
        const k = (d - run[j - 1]) / (run[j] - run[j - 1] || 1), [ax, ay] = dense[j - 1], [bx, by] = dense[j], len = Math.hypot(bx - ax, by - ay) || 1;
        path.set([lerp(ax, bx, k), lerp(ay, by, k), -(by - ay) / len, (bx - ax) / len], i * 4);
      }
    }
    const P = [0, 0, 0, 0]; // a point on the path and the way across it there
    function pathAt(q) {
      const k = Math.max(0, Math.min(SN, q * SN)), i = Math.min(SN - 1, k | 0), f = k - i;
      for (let j = 0; j < 4; j++) P[j] = lerp(path[i * 4 + j], path[i * 4 + 4 + j], f);
      if (q > 1) { P[0] += P[3] * (q - 1) * 0.6; P[1] -= P[2] * (q - 1) * 0.6; } // on past the end the way it was going
    }
    // How far along its path the gust has carried a petal that lifted at the
    // start, by story time s (in paths): fast in the gust, slower as it eases.
    const carry = (s) => 0.215 * smooth(T.gust, T.gust + 0.5, s) * (1 - 0.52 * smooth(T.ease, T.move, s));
    const PHI = new Float32Array(Math.ceil((T.end - T.gust) * 30) + 2);
    for (let i = 1; i < PHI.length; i++) PHI[i] = PHI[i - 1] + carry(T.gust + (i - 0.5) / 30) / 30;
    const carried = (s) => { const k = Math.max(0, Math.min(PHI.length - 1.001, (s - T.gust) * 30)), i = k | 0; return lerp(PHI[i], PHI[i + 1], k - i); };
    const under = blooms.filter(([x, y]) => y > 0.64 && y < 0.8 && x > 0.5 && x < PW); // the blossom under the ledge, which the gust takes
    const stream = Array.from({ length: PETALS }, (_, i) => {
      const [x, y] = under[Math.floor(rand() * under.length)], last = i < LAST;
      return {
        x, y, lift: T.gust + 0.35 * rand() ** 1.5, k: last ? R(0.97, 1.04) : R(0.72, 1.18), side: last ? R(-0.35, 0.35) : R(-1, 1),
        drop: last ? 9 : 0.4 + 0.55 * rand() ** 0.8, away: R(-1, 1), f: R(2, 4.5), ph: R(0, 6.28), amp: R(0.002, 0.005), shade: last ? 1 : 1 + Math.floor(rand() * 4),
      };
    });
    stream.forEach((p) => (p.at0 = carried(p.lift)));
    const spot = [0, 0];
    function petalAt(p, s, t) { // how strongly the petal shows (0 to 1), with where it is in spot
      const q = p.k * (carried(s) - p.at0);
      if (q <= 0) return 0;
      pathAt(Math.min(q, 1.3));
      const wide = 0.008 + 0.045 * smooth(0.2, 0.95, q), join = smooth(0, 0.2, q), wob = Math.min(1, q * 6) * p.amp;
      let x = lerp(p.x, P[0] + P[2] * p.side * wide, join) + Math.sin(t * p.f + p.ph) * wob;
      let y = lerp(p.y - 0.05 * q, P[1] + P[3] * p.side * wide, join) + Math.cos(t * p.f * 0.8 + p.ph) * wob;
      let show = 1 - smooth(0.9, 1.0, q); // the last fade as they cross the sun
      if (q > p.drop) { // this one leaves the stream and drifts off with the wind, fading
        const o = q - p.drop;
        x += o * (0.3 * p.away + 0.15); y += o * 0.22; show *= 1 - smooth(0, 0.1, o);
      }
      spot[0] = x; spot[1] = y;
      return show;
    }

    // The wind at story time s: steady, then the gust. The waves along the
    // scarf and the hem speed up in it: their phase is tabulated once, 60
    // steps a second of screen time.
    const gustAt = (s) => smooth(T.gust, T.full, s) * (1 - smooth(T.ease, T.move, s));
    const phases = new Float32Array(Math.ceil(LENGTH * 60) + 2);
    for (let i = 1; i < phases.length; i++) phases[i] = phases[i - 1] + (2 * Math.PI * WAVE * (1 + 0.9 * gustAt((i / 60) * SPEED))) / 60;
    const phaseAt = (t) => { const k = Math.min(phases.length - 2, t * 60), i = k | 0; return lerp(phases[i], phases[i + 1], k - i); };

    // The sky: paper white, a little greyer overhead, streaky grey clouds, the
    // strip across the sun and the sun. How thick the strip is at (x, y), 0 to 1:
    const stripAt = (x, y, drift) => {
      const k = (x - 0.545) / 0.13;
      if (k <= -1 || k >= 1) return 0;
      const w = 0.0052 * (1 - k * k) * (0.15 + 1.2 * smooth(0.3, 0.7, tex((x - drift) * 90, 77))), dy = Math.abs(y - STRIP - 0.0015 * Math.sin(x * 47));
      return dy >= w ? 0 : 1 - (dy / w) ** 2;
    };
    function drawSky(t) {
      const X = Xc[SKY], Y = Yh[SKY], drift = t * 0.003;
      for (let h = 0, p = 0; h < H2; h++) {
        const y = Y[h], L = 0.955 - 0.08 * smooth(0.05, -0.4, y) + 0.02 * Math.exp(-(((y - 0.27) / 0.09) ** 2));
        for (let c = 0; c < cols; c++, p++) { lum[p] = L; fix[p] = 0; }
      }
      for (const [cx, cy, rx, ry, dark] of clouds) {
        if (!within(cx - rx * 1.6, cx + rx * 1.6, cy - ry * 3, cy + ry * 3, SKY)) continue;
        for (let h = B[2]; h <= B[3]; h++) {
          const y = Y[h], dy = (y - cy) / ry;
          for (let c = B[0], p = h * cols + B[0]; c <= B[1]; c++, p++) {
            const x = X[c] - drift, dx = (X[c] - cx) / rx, d = dx * dx + dy * dy * 0.3 - (tex(x * 60, y * 200) - 0.5) * 1.8;
            if (d < 1) lum[p] -= dark * smooth(1, 0.15, d) * (0.3 + 0.7 * tex(x * 40 + 31, y * 260));
          }
        }
      }
      if (within(0.4, 0.69, STRIP - 0.008, STRIP + 0.008, SKY)) {
        for (let h = B[2]; h <= B[3]; h++) for (let c = B[0]; c <= B[1]; c++) lum[h * cols + c] -= 0.12 * stripAt(X[c], Y[h], drift);
      }
      const r = SUN[2];
      if (within(SUN[0] - r, SUN[0] + r, SUN[1] - r, SUN[1] + r, SKY)) {
        for (let h = B[2]; h <= B[3]; h++) {
          const dy = (Y[h] - SUN[1]) / r, v = (dy + 1) / 2; // v: 0 at its top, 1 at its foot
          // its shade, dithered between steps: deep at the top, then the body,
          // paling toward the strip and paler under it
          const sh = v < 0.14 ? v / 0.14 : v < 0.5 ? 1 : v < 0.6 ? 1 + (v - 0.5) / 0.1 : v < 0.66 ? 2 : v < 0.9 ? 3 + (v - 0.66) / 0.24 : 4;
          for (let c = B[0]; c <= B[1]; c++) {
            const dx = (X[c] - SUN[0]) / r, p = h * cols + c;
            if (dx * dx + dy * dy > 1) continue;
            const st = stripAt(X[c], Y[h], drift);
            if (st > 0.55) { lum[p] = 0.86; continue; } // the strip of grey cloud in front of it
            fix[p] = st > 0.2 ? SUNR + 5 : SUNR + Math.min(4, Math.floor(sh + thr[p] * 0.999));
          }
        }
      }
      // the clouds' grain: a stroke here and there along the wisps
      const put = pen(tone(0.6));
      for (let r = 0; r < rows; r++) {
        const y = Y[r * 2 + 1];
        for (let c = 0; c < cols; c++) {
          const p = (r * 2 + 1) * cols + c, L = lum[p];
          if (fix[p] || L > 0.86 || L < 0.62) continue;
          const n = tex((X[c] - drift) * 40 + 31, y * 260);
          if (Math.abs(n - 0.62) < 0.03) put(c, r, n > 0.62 ? DASH : WAVY);
        }
      }
    }

    // The birds: small and black, wings beating, flying slowly left. A single
    // stroke each while small, three once the camera nears them, then wings
    // drawn bent at the wrist.
    function drawBirds(t) {
      const span = SPAN * unit(FLOCK), put = pen(tone(0.04), 1);
      for (let i = 0; i < BIRDS.length; i++) {
        const [bx, by] = BIRDS[i], lift = Math.sin(2 * Math.PI * (t / BEAT + hash(i, 3)));
        const c = colAt(bx - FLY * t * (0.85 + 0.3 * hash(i, 5)), FLOCK), r = halfAt(by + 0.0015 * Math.sin(t * 1.7 + i), FLOCK) / 2, cc = Math.floor(c), rr = Math.floor(r);
        if (span < 2.4) put(cc, rr, lift > 0.3 ? VEE : lift < -0.3 ? HAT : WAVY);
        else if (span < 6) {
          const [a, b] = lift > 0.3 ? [BACK, SLASH] : lift < -0.3 ? [COMMA, DOT] : [WAVY, WAVY];
          put(cc - 1, rr, a); put(cc, rr, VEE); put(cc + 1, rr, b);
        } else {
          const sx = span / 2, sy = (span / aspect) * 0.5, up = 0.35 * lift;
          for (const side of [-1, 1]) {
            const ex = c + side * sx * 0.45, ey = r - sy * (0.25 + up), tx = c + side * sx, ty = r - sy * (up * 1.6 - 0.1);
            line(c, r, ex, ey, put); line(ex, ey, tx, ty, put);
          }
          put(cc, rr, VEE);
        }
      }
    }

    // The far peaks: pale, jagged, streaked, darker on their right, melting
    // into the mist below.
    function drawPeaks() {
      const l = PEAKS, X = Xc[l], Y = Yh[l];
      if (!within(P0, P1, -0.1, 0.4, l)) return;
      for (let c = B[0]; c <= B[1]; c++) {
        const x = X[c], i = Math.floor(((x - P0) / (P1 - P0)) * PN);
        if (i < 0 || i >= PN || pwho[i] < 0) continue;
        const top = ptop[i], [sx, sy, sw, L0] = spires[pwho[i]], across = (x - sx) / sw;
        const fall = ptop[Math.min(PN - 1, i + 2)] - ptop[Math.max(0, i - 2)]; // > 0 where the skyline falls away to the right
        let first = -1;
        for (let h = Math.max(B[2], Math.floor(halfAt(top, l))); h <= B[3]; h++) {
          const y = Y[h];
          if (y < top) continue;
          const mist = Math.max(smooth(0.16, 0.34, y), smooth(sy + 0.06, sy + 0.28, y));
          if (mist >= 1) break;
          if (first < 0) first = h;
          const s = tex(x * 200, y * 15), L = L0 + 0.16 * (s - 0.5) - 0.08 * smooth(-0.2, 0.9, across) + 0.05 * (tex(x * 900, y * 120) - 0.5);
          lay(c, h, lerp(L, 0.95, mist), 1);
          if (h & 1 && mist < 0.4 && y - top > 0.012 && s < 0.36 && hash(c, h) < 0.22) pen(tone(L - 0.15))(c, h >> 1, STREAK[(c * 7 + h) & 3]);
        }
        if (first >= 0 && Y[first] < 0.22) { // its edge against the sky
          const g = Math.abs(fall) * unit(l) < 0.6 ? HAT : fall > 0 ? BACK : SLASH;
          pen(tone(L0 - 0.16))(c, first >> 1, g);
        }
      }
    }

    // Layers of pine needles: flat clumps, dark, ragged, their tops catching
    // the light, tufts of needles standing up from them and hanging below.
    // The edges tremble, and the tufts with them.
    const shape = (u, v, x, y, quiver, id) => u * u + (v > 0 ? v * 1.6 : v) ** 2 + 0.55 * (tex(x * 700 + quiver, y * 700 + id * 9) - 0.5); // inside a clump below 1
    function needles(list, dy0, l, dark, t) {
      const X = Xc[l], Y = Yh[l], mark = pen(tone(dark + 0.3)), tuft = pen(tone(dark), 1);
      for (const [cx, cy0, rx, ry, id] of list) {
        const cy = cy0 + dy0;
        if (!within(cx - rx * 1.3, cx + rx * 1.3, cy - ry * 1.6, cy + ry * 1.3, l)) continue;
        const quiver = 1.5 * Math.sin(2 * Math.PI * SHIVER * t + id * 1.7), flick = Math.floor(t * SHIVER * 2 + id);
        for (let h = B[2]; h <= B[3]; h++) {
          const v = (Y[h] - cy) / ry;
          for (let c = B[0]; c <= B[1]; c++) {
            const x = X[c], u = (x - cx) / rx;
            if (shape(u, v, x, Y[h], quiver, id) > 1) continue;
            lay(c, h, v < -0.4 && hash(c, h + id) < 0.45 ? dark + 0.18 : dark + 0.06 * hash(c, h + 29), 1);
            const r = h >> 1, odd = h & 1, next = Y[odd ? h - 1 : h + 1];
            if (shape(u, (next - cy) / ry, x, next, quiver, id) > 1.2) { // the other half of the cell is open air: a tuft shows there, standing up or hanging
              if (hash(c, h + 61 + (hash(c, flick) < 0.2 ? 1 : 0)) < 0.55) tuft(c, r, odd ? (hash(c, h + 5) < 0.6 ? HAT : HIGH) : hash(c, h + 7) < 0.5 ? COMMA : BAR);
            } else if (odd && hash(c, h + 67) < 0.3) mark(c, r, v < 0 ? (hash(r, c + 9) < 0.5 ? WAVY : HAT) : HIGH); // needles within, catching the light
          }
        }
      }
    }

    // The column of cliffs: each step's face, ridged and cracked, crossed by
    // lighter shelves, darker toward its right, the lit edge of its top, its
    // foot hanging in ragged columns into the mist; then its fall, its pines,
    // and on two of them the pavilion and the small red-pink tree. Bands of
    // mist lie across them all.
    function drawCliffs(t) {
      const l = CLIFF, X = Xc[l], Y = Yh[l];
      for (let b = 0; b < blocks.length; b++) {
        const [x0, x1, top, foot, lean0, lean1, L0] = blocks[b], drop = foot - top;
        if (within(x0 - Math.max(0, lean0) * drop - 0.03, x1 + Math.max(0, lean1) * drop + 0.03, top - 0.01, foot, l)) {
          for (let h = B[2]; h <= B[3]; h++) {
            const y = Y[h], dy = y - top;
            if (dy < -0.01) continue;
            const xl = x0 - lean0 * dy + 0.025 * (tex(b * 37, y * 40) - 0.5) + 0.008 * (tex(b * 37 + 50, y * 200) - 0.5);
            const xr = x1 + lean1 * dy + 0.025 * (tex(b * 53 + 64, y * 40) - 0.5) + 0.008 * (tex(b * 53 + 9, y * 200) - 0.5);
            for (let c = B[0]; c <= B[1]; c++) {
              const x = X[c];
              if (x < xl || x > xr) continue;
              const d = y - topOf(b, x);
              if (d < 0) continue;
              const end = foot - 0.12 * tex(x * 40 + b * 13, b * 7 + 3), mist = smooth(end - 0.14, end, y);
              if (mist >= 1) continue;
              const across = (x - xl) / (xr - xl), ridge = tex(x * 130 + b * 17, y * 12), grain = tex(x * 500, y * 90);
              const L = d < 0.007
                ? 0.72 + 0.1 * (grain - 0.5) - (hash(c, h + b) < 0.2 ? 0.4 : 0) // the flat top, tufted
                : L0 + 0.3 * (ridge - 0.5) + 0.08 * (grain - 0.5) + 0.16 * smooth(0.72, 0.82, tex(x * 25 + b * 5, y * 150))
                  + 0.1 * smooth(0.3, 0, across) - 0.1 * smooth(0.7, 1, across) - 0.18 * smooth(0.03, 0.007, d);
              lay(c, h, lerp(L, 0.95, mist), 1);
              if (h & 1 && d > 0.02 && mist < 0.5 && ridge < 0.34 && hash(c, h + 3 * b) < 0.3) pen(tone(L - 0.18))(c, h >> 1, STREAK[(c * 7 + h) & 3]);
            }
          }
        }
        for (const [fb, fx, ft, ff, fw] of falls) if (fb === b) fall(fx, ft, ff, fw, l, t, b);
        pines.forEach(([pb, px, size], i) => {
          if (pb !== b) return;
          const foot = topOf(b, px) + 0.002, dark = Math.min(0.3, L0 - 0.26);
          stroke(px, foot, px + 0.08 * size, foot - size * 0.85, l, pen(tone(dark), 1));
          for (const list of pineTops[i]) needles(list, foot, l, dark, t);
        });
        if (b === PAVILION[0] + more) pavilion(PAVILION[1], topOf(b, PAVILION[1]));
        if (b === more) blush(t);
      }
      const drift = ROLL * 0.6 * t;
      for (const [wy, wh, thick] of WISPS) {
        if (!within(XL - 1, XR + 1, wy - wh * 2, wy + wh * 2, l)) continue;
        for (let h = B[2]; h <= B[3]; h++) {
          const v = (Y[h] - wy) / wh;
          for (let c = 0; c < cols; c++) {
            const x = X[c] - drift, a = thick * smooth(1.6, 0.2, Math.abs(v) + 0.8 * (tex(x * 70, Y[h] * 300) - 0.5)) * smooth(0.25, 0.6, tex(x * 18 + 40, wy * 50));
            if (a > 0.02) lay(c, h, 0.94, a);
          }
        }
      }
    }

    // A waterfall: white water widening as it falls, streaked, the pattern
    // running down it, landing in a puff of spray with specks rising from it.
    function fall(x, top, foot, wide, l, t, id) {
      if (!within(x - wide * 2.5, x + wide * 2.5, top, foot + 0.02, l)) return;
      const X = Xc[l], Y = Yh[l], u = unit(l), put = pen(tone(0.66));
      for (let h = B[2]; h <= B[3]; h++) {
        const y = Y[h];
        if (y < top || y > foot) continue;
        const q = (y - top) / (foot - top), hw = Math.max(0.5 / u, (wide / 2) * (1 + 0.6 * q));
        const a = Math.max(0, Math.floor(colAt(x - hw, l))), b = Math.min(cols - 1, Math.floor(colAt(x + hw, l) - 1e-3));
        for (let c = a; c <= b; c++) lay(c, h, 0.86 + 0.13 * tex(X[c] * 900 + id * 7, (y - FLOW * t) * 45), 1);
        if (h & 1 && q > 0.04 && q < 0.94) for (let c = a; c <= b; c++) put(c, h >> 1, FALLING[(((Math.floor((y - FLOW * t) * 150) + c * 3) % 6) + 6) % 6]);
      }
      const rx = wide * 2.4 + 0.006, ry = 0.014;
      if (within(x - rx, x + rx, foot - ry * 1.5, foot + ry, l)) {
        for (let h = B[2]; h <= B[3]; h++) {
          const dy = (Y[h] - foot) / ry;
          for (let c = B[0]; c <= B[1]; c++) {
            const dx = (X[c] - x) / rx, e = dx * dx + dy * dy * (dy < 0 ? 0.7 : 1.6) + 0.5 * (tex(X[c] * 500 + id * 7, (Y[h] + t * 0.02) * 500) - 0.5);
            if (e < 1) lay(c, h, 0.97, Math.min(1, (1 - e) * 2.2));
          }
        }
      }
      const speck = pen(tone(0.72));
      for (let j = 0; j < 4; j++) {
        const q = (t * 0.8 + hash(j, id + 40)) % 1;
        speck(Math.floor(colAt(x + (hash(j, id + 41) - 0.5) * rx * 1.6, l)), Math.floor(halfAt(foot - q * 0.04, l) / 2), SPRAY[j]);
      }
    }

    // The pavilion: two tiers of dark tiled roof swept up at the corners, an
    // open hall under each on dark pillars, on a pale platform. Painting
    // heights from its floor, at x across.
    function pavilion(x, floor) {
      const l = CLIFF, X = Xc[l], Y = Yh[l];
      if (!within(x - 0.04, x + 0.04, floor - 0.058, floor + 0.006, l)) return;
      for (let h = B[2]; h <= B[3]; h++) {
        const v = Y[h] - floor;
        for (let c = B[0]; c <= B[1]; c++) {
          const a = Math.abs(X[c] - x);
          let L = -1;
          if (v > -0.004) { if (a < 0.03) L = 0.55; } // the platform
          else if (v > -0.018) { if (a < 0.025) L = [0.024, 0.012, 0].some((p) => Math.abs(a - p) < 0.0024) ? 0.08 : 0.62; } // the lower hall: pillars, and the light through it
          else if (v > -0.029) { const q = (v + 0.029) / 0.011; if (a < 0.012 + 0.021 * q + 0.006 * smooth(0.55, 1, q) && !(q < 0.75 && a > 0.012 + 0.024 * q)) L = 0.06; } // the lower roof, its corners swept up
          else if (v > -0.036) { if (a < 0.011) L = Math.abs(a - 0.009) < 0.002 || a < 0.002 ? 0.1 : 0.6; } // the upper hall
          else if (v > -0.046) { const q = (v + 0.046) / 0.01; if (a < 0.005 + 0.016 * q + 0.005 * smooth(0.55, 1, q)) L = 0.06; } // the upper roof
          else if (a < 0.0016) L = 0.1; // the finial
          if (L >= 0) lay(c, h, L, 1);
        }
      }
      if (0.06 * unit(l) > 8) { // big enough for its roofs' lines
        const put = pen(tone(0.04), 1);
        stroke(x, floor - 0.046, x - 0.026, floor - 0.036, l, put); stroke(x, floor - 0.046, x + 0.026, floor - 0.036, l, put);
        stroke(x - 0.012, floor - 0.029, x - 0.039, floor - 0.018, l, put); stroke(x + 0.012, floor - 0.029, x + 0.039, floor - 0.018, l, put);
      }
    }

    // The small tree beside the pavilion: pale red-pink blossom on dark twigs, against the cliff.
    const blushes = Array.from({ length: 30 }, () => { const a = R(0, 6.28), d = Math.sqrt(rand()); return [BLUSH[0] + Math.cos(a) * d * BLUSH[2] * 1.1, BLUSH[1] + Math.sin(a) * d * BLUSH[2] * 0.6 - 0.004, Math.floor(rand() * 3)]; });
    function blush(t) {
      const l = CLIFF, put = pen(tone(0.08), 1), [bx, by, br] = BLUSH;
      stroke(bx, by + br * 0.9, bx - 0.003, by, l, put); stroke(bx - 0.002, by + 0.006, bx - br * 0.8, by - 0.008, l, put); stroke(bx, by + 0.004, bx + br * 0.8, by - 0.004, l, put);
      for (const [x, y, k] of blushes) speck(x + shiver(x, y, t, 0) * 0.5, y, l, 0.0025, 0.002, PINK + k);
    }

    // A bank of cloud on layer l whose top follows `top` across the world:
    // rounded billows, lit from above and grey in their hollows, rolling
    // slowly right. How each half cell's billow-stuff changes from the half
    // row above it says whether it faces up, into the light, or down.
    const above = new Float32Array(cols), seaTop = new Float32Array(cols);
    function sea(top, l, t, lift) {
      const X = Xc[l], Y = Yh[l], roll = ROLL * t * (0.4 + 0.6 * DEPTH[l]);
      let hi = 9;
      for (let c = 0; c < cols; c++) { seaTop[c] = along(top, X[c]) - 0.035 * capAt(X[c] - roll) - lift; hi = Math.min(hi, seaTop[c]); }
      const h0 = Math.max(0, Math.floor(halfAt(hi - 0.03, l)));
      if (h0 >= H2) return;
      const step = Y[1] - Y[0], gain = 2.5 / (step * 160);
      for (let c = 0; c < cols; c++) above[c] = tex((X[c] - roll) * 90, (Y[h0] - step) * 160);
      for (let h = h0; h < H2; h++) {
        const y = Y[h];
        for (let c = 0; c < cols; c++) {
          const wx = X[c] - roll, b = tex(wx * 90, y * 160), lit = Math.max(-1, Math.min(1, (b - above[c]) * gain));
          above[c] = b;
          const d = (y - seaTop[c]) * 40 + (tex(wx * 300 + 50, y * 500) - 0.5) * 0.8;
          if (d <= 0) continue;
          const grey = smooth(0.45, 0.85, tex(wx * 30 + 20, y * 60 + 30));
          lay(c, h, 0.9 + 0.08 * lit - 0.2 * grey * (0.5 + 0.5 * b), Math.min(1, d));
          if (h & 1 && d > 1 && lit < -0.6 && hash(c, h) < 0.25) pen(tone(0.74))(c, h >> 1, WAVY);
        }
      }
    }

    // A thick branch or trunk: every half cell within half its width of its
    // runs, bark lit from the left, the grain following it.
    function limb(pts, l, dark) {
      const X = Xc[l], Y = Yh[l], u = unit(l);
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0, w0] = pts[i - 1], [x1, y1, w1] = pts[i], dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy, reach = Math.max(w0, w1) / 2;
        if (Math.max(w0, w1) * u < 1.3) { stroke(x0, y0, x1, y1, l, pen(tone(dark), 1)); continue; } // too thin to fill: a line
        if (!within(Math.min(x0, x1) - reach, Math.max(x0, x1) + reach, Math.min(y0, y1) - reach, Math.max(y0, y1) + reach, l)) continue;
        const grain = Math.abs(dx * u) < Math.abs((dy * u) / aspect) * 0.6 ? BAR : dx * dy < 0 ? SLASH : BACK;
        for (let h = B[2]; h <= B[3]; h++) {
          for (let c = B[0]; c <= B[1]; c++) {
            const px = X[c] - x0, py = Y[h] - y0, k = clamp01((px * dx + py * dy) / len2), ox = px - dx * k, oy = py - dy * k, half = lerp(w0, w1, k) / 2;
            if (ox * ox + oy * oy > half * half) continue;
            const side = (ox * dy - oy * dx) / Math.sqrt(len2) / half; // -1 on its left, 1 on its right
            const L = dark + 0.12 * smooth(0.3, -0.9, side) + 0.08 * (tex(X[c] * 900, Y[h] * 300) - 0.5);
            lay(c, h, L, 1);
            if (h & 1 && hash(c, h) < 0.3) pen(tone(L + 0.14))(c, h >> 1, grain);
          }
        }
      }
    }

    // Everything on the ledge, and the ledge itself.
    function drawNear(s, t) {
      const l = NEAR, X = Xc[l], Y = Yh[l], gust = gustAt(s);
      // the ledge: its flat top catching the light, cracked into slabs, and
      // below its front edge the face, dark, ridged, crossed by lit seams, its
      // foot lost in mist; then the crag under it
      const crack = pen(tone(0.26), 1);
      if (within(0.33, XR + 0.5, 0.49, 1.6, l)) {
        for (let h = B[2]; h <= B[3]; h++) {
          const y = Y[h], edge = along(FACE, y) + 0.008 * (tex(y * 300, 7) - 0.5);
          for (let c = B[0]; c <= B[1]; c++) {
            const x = X[c];
            if (x < edge) continue;
            const d = y - along(LIP, x) - 0.004 * (tex(x * 500, 11) - 0.5);
            if (d < 0) continue;
            const f = y - along(BRINK, x) - 0.004 * (tex(x * 400, 13) - 0.5), r = h >> 1;
            if (f < 0) { // the top, in slabs
              const slab = tex(x * 60, y * 160), L = 0.5 - 0.22 * smooth(0.45, 0.66, x) + 0.12 * (tex(x * 700, y * 900) - 0.5) + 0.08 * (slab - 0.5);
              lay(c, h, f > -0.004 ? 0.3 : L, 1);
              if (h & 1 && Math.abs(slab - 0.5) < 0.025) crack(c, r, hash(c, r) < 0.5 ? LOW : DASH);
              continue;
            }
            const ridge = tex(x * 160, y * 16), mist = x < 0.66 ? smooth(0.74, 0.86, y + 0.05 * (tex(x * 80, y * 80) - 0.5)) * smooth(0.66, 0.6, x) : 0;
            const L = 0.12 + 0.18 * (ridge - 0.5) + 0.05 * (tex(x * 900, y * 200) - 0.5) + 0.2 * smooth(0.74, 0.84, tex(x * 30, y * 160)) + 0.12 * smooth(0.012, 0, x - edge) - 0.06 * smooth(0.02, 0, f);
            if (mist >= 1) continue;
            lay(c, h, lerp(L, 0.93, mist), 1);
            if (h & 1 && f > 0.01 && mist < 0.4 && ridge > 0.62 && hash(c, h) < 0.3) pen(tone(L + 0.14))(c, r, STREAK[(c * 7 + h) & 3]);
          }
        }
      }
      if (within(0.38, XR + 0.5, 0.78, 1.6, l)) {
        for (let h = B[2]; h <= B[3]; h++) {
          const y = Y[h], edge = 0.4 + 0.015 * (tex(y * 150, 21) - 0.5);
          for (let c = B[0]; c <= B[1]; c++) {
            const x = X[c], d = y - along(CRAG, x) - 0.01 * (tex(x * 120, 23) - 0.5);
            if (x < edge || d < 0) continue;
            lay(c, h, d < 0.006 ? 0.4 : 0.1 + 0.16 * (tex(x * 140, y * 14) - 0.5) + 0.05 * (tex(x * 900, y * 200) - 0.5), 1);
          }
        }
      }
      fall(SPILL[0], SPILL[1], SPILL[2], SPILL[3], l, t, 99);
      sea(NEARTOP, l, t, 0.02 * gust); // the cloud at the ledge's foot, swelling a little in the gust
      // the scrub round the pine's foot, the pine and the smaller tree beside it
      for (const list of scrub) needles(list, 0, l, 0.08, t);
      limb(TRUNK, l, 0.1);
      for (const [w, ...pts] of BOUGHS) limb(pts.map(([x, y], i) => [x, y, w * (1 - (0.5 * i) / pts.length)]), l, 0.08);
      for (const list of crown) needles(list, 0, l, 0.05, t);
      // the plum: dark twigs trembling, blossom on them
      const twig = pen(tone(0.06), 1);
      for (const [w, x0, y0, x1, y1] of wood) {
        const a = x0 + shiver(x0, y0, t, gust), b = x1 + shiver(x1, y1, t, gust);
        if (w * unit(l) < 1.2) stroke(a, y0, b, y1, l, twig);
        else limb([[a, y0, w], [b, y1, w * 0.8]], l, 0.06);
      }
      for (const [x, y, shade, sparkle] of blooms) {
        const bx = x + shiver(x, y, t, gust);
        speck(bx, y, l, 0.0032, 0.0026, PLUM + shade);
        if (sparkle) pen(PLUM + 4)(Math.floor(colAt(bx, l)), Math.floor(halfAt(y, l) / 2), STAR);
      }
      // the stream of petals, behind the wanderer: deepest red where they
      // cross the sun, fading into its red, and paling as they fade elsewhere
      for (const p of stream) {
        const a = petalAt(p, s, t);
        if (a < 0.25) continue;
        const sun = Math.hypot(spot[0] - SUN[0], spot[1] - SUN[1]) < SUN[2] * (1 - DEPTH[l] * push);
        speck(spot[0], spot[1], l, 0.0028, 0.002, PLUM + (sun ? (a > 0.75 ? 0 : a > 0.5 ? 1 : 2) : a > 0.6 ? p.shade : 4));
      }
      figure(s, t);
      // a few petals always falling from the plum, drifting down and to the right
      for (let j = 0; j < 9; j++) {
        const life = 2.4 + 1.6 * hash(j, 1), q = t / life + hash(j, 2), n = Math.floor(q), a = (q - n) * life;
        const [bx, by, shade] = blooms[Math.floor(hash(n, j + 9) * blooms.length)];
        speck(bx + 0.03 * a + 0.006 * Math.sin(a * 3.1 + j), by + 0.032 * a + 0.004 * Math.cos(a * 4.3 + j), l, 0.0028, 0.002, PLUM + Math.min(4, shade + 1));
      }
    }

    // The wanderer: a dark silhouette in a wide conical hat and long robes,
    // the staff upright in their near hand, the red scarf and the hem of their
    // robe streaming to the right. Only the scarf and the hem move.
    function figure(s, t) {
      const l = NEAR, X = Xc[l], Y = Yh[l], [fx, fy] = FEET, gust = gustAt(s), ph = phaseAt(t), whip = 1 + 1.3 * gust;
      if (!within(fx - 0.03 * FS, fx + 0.1 * FS, fy - (FIGH + 0.005) * FS, fy + 0.002 * FS, l)) return;
      const [x0, x1, h0, h1] = B, [tipV, coneV, coneW, brimV, brimW] = CONE;
      for (let h = h0; h <= h1; h++) {
        const v = (Y[h] - fy) / FS;
        let front = 9, back = -9;
        if (v >= ROBE[0][0] && v <= 0) {
          front = along(FRONT, v); back = along(BACKS, v);
          back += smooth(-0.04, -0.012, v) * (0.0025 + 0.003 * gust) * (1 + Math.sin(v * 320 - ph * 1.2)); // the hem streaming out in waves
        }
        const hat = v >= tipV && v < coneV ? (coneW * (v - tipV)) / (coneV - tipV) : v >= coneV && v < brimV ? brimW : -1;
        for (let c = x0; c <= x1; c++) {
          const uu = (X[c] - fx) / FS;
          let L = -1;
          if (Math.abs(uu) < hat) L = 0.04;
          else if (((uu - HEAD[0]) / HEAD[2]) ** 2 + ((v - HEAD[1]) / HEAD[3]) ** 2 < 1) L = 0.06;
          else if (uu >= front && uu <= back) L = 0.07 + 0.07 * smooth(back - 0.005, back, uu);
          if (L >= 0) lay(c, h, L, 1);
        }
      }
      // the hem's trailing edge: a lighter, thinner fold of cloth streaming further out
      const out = (0.03 + 0.012 * gust) * whip, tailX = (q) => fx + FS * (0.017 + out * q);
      for (let c = Math.max(0, Math.floor(colAt(tailX(0), l))); c <= Math.min(cols - 1, Math.floor(colAt(tailX(1), l))); c++) {
        const q = ((X[c] - fx) / FS - 0.017) / out;
        if (q < 0 || q > 1) continue;
        const v = -0.026 + 0.006 * q + 0.004 * whip * q * Math.sin(2 * Math.PI * q * 1.3 - ph * 1.3), w = 0.0042 * (1 - q * 0.7);
        for (let h = Math.max(0, Math.floor(halfAt(fy + FS * (v - w), l))); h <= Math.min(H2 - 1, Math.floor(halfAt(fy + FS * (v + w), l))); h++) lay(c, h, 0.14 + 0.24 * q, 1);
      }
      // the staff, upright from the hand to the ground, and the slopes of the hat
      const put = pen(tone(0.03), 1);
      stroke(fx + STAFF[0] * FS, fy + STAFF[1] * FS, fx + STAFF[0] * FS, fy + STAFF[2] * FS, l, put);
      stroke(fx, fy + tipV * FS, fx - brimW * FS, fy + (coneV + 0.002) * FS, l, put);
      stroke(fx, fy + tipV * FS, fx + brimW * FS, fy + (coneV + 0.002) * FS, l, put);
      // the scarf: knotted at their neck, two long red ends streaming out, waves running along them
      const nx = fx + NECK[0] * FS, ny = fy + NECK[1] * FS;
      speck(nx - 0.004 * FS, ny, l, 0.006 * FS, 0.003 * FS, SCARF + 1);
      TAILS.forEach(([len, tilt, swing], j) => {
        const L = len * (1 + 0.12 * gust), a = tilt + (j ? 0.1 : -0.05) * gust;
        const c0 = Math.max(0, Math.floor(colAt(nx, l))), c1 = Math.min(cols - 1, Math.floor(colAt(nx + Math.cos(a) * L * FS, l)));
        for (let c = c0; c <= c1; c++) {
          const q = (X[c] - nx) / FS / Math.cos(a) / L;
          if (q < 0 || q > 1) continue;
          const arg = 2 * Math.PI * q * 1.25 - ph - j * 1.4, v = ny + FS * (Math.sin(a) * q * L + swing * whip * q ** 1.1 * Math.sin(arg));
          const h = Math.floor(halfAt(v, l)), k = SCARF + (j ? 1 : 2) + (Math.cos(arg) > 0.5 ? 1 : Math.cos(arg) < -0.5 ? -1 : 0);
          redden(c, h, k);
          if (q < 0.3) redden(c, Math.floor(halfAt(v + 0.003 * FS * (1 - q / 0.3), l)), k);
        }
      });
    }

    // The ending: the strip across the sun thickens and rolls out over the
    // sky, over the sun last, then thins away to the page. The cloud at (x,
    // y): how light, and how much of it there is, `grow` being how far it
    // has spread from the strip, `reach` how far that is.
    const reachMax = (full / K1) * 0.75 + 0.06; // far enough to cover the frame the camera ends on
    let fogL = 0, fogA = 0;
    function cloud(x, y, s, t, grow = smooth(T.last, T.thin - 0.04, s), reach = 0.006 + reachMax * grow ** 1.3) {
      const roll = ROLL * 2 * t, n = tex((x - roll) * 180, y * 360), m = tex((x - roll * 1.3) * 60 + 20, y * 120 + 9);
      fogL = 0.93 - 0.2 * smooth(0.45, 0.8, m) + 0.05 * (n - 0.5);
      const band = Math.abs(y - STRIP) / reach + 0.5 * (n - 0.5) + ((x - 0.545) / (0.14 + 2 * grow)) ** 2 * 0.6;
      fogA = smooth(1.05, 0.75, band) + grow ** 6;
      if (s > T.thin) fogA *= smooth(-0.05, 0.12, tex((x - roll) * 90 + 60, y * 160 + 40) * 0.7 + m * 0.3 - ((s - T.thin) / (T.end - 0.03 - T.thin)) * 1.15);
      fogA = clamp01(fogA);
    }
    function drawCover(s, t) {
      const X = Xc[SKY], Y = Yh[SKY], late = smooth(T.last + 0.12, T.thin - 0.03, s), put = pen(tone(0.72));
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        // the sun's red goes last: the strip's own cloud crosses it later and
        // more slowly, outward from the strip, a ragged edge at a time
        const sun = fix[p] >= SUNR && fix[p] < SUNR + 6;
        if (sun) cloud(X[c], Y[h], s, t, late, 0.002 + 0.05 * late);
        else cloud(X[c], Y[h], s, t);
        const a = fogA;
        if (sun && a < 0.6) { if (a > 0.3) fix[p] = Math.max(fix[p], SUNR + 3); continue; } // thin cloud over red
        if (a > 0.02) lay(c, h, fogL, a);
        if (h & 1 && a > 0.8 && Math.abs(fogL - 0.82) < 0.012) put(c, h >> 1, WAVY);
      }
    }
    function drawFog(s, t) {
      const X = Xc[SKY], Y = Yh[SKY];
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        cloud(X[c], Y[h], s, t);
        if (fogA < 0.5 / (FA + 1)) continue;
        const li = Math.max(0, Math.min(FL - 1, Math.round(((fogL - FOGL) / (1 - FOGL)) * (FL - 1))));
        const j = Math.floor(fogA * (FA + 1) + thr[p] - 0.5);
        paint[p] = j >= FA ? tone(fogL) : j < 0 ? 0 : FOG + li * FA + j;
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        aim(s);
        if (s >= T.thin) { drawFog(s, t); return this; } // only the cloud is left, thinning to the page
        drawSky(t); drawPeaks(); drawBirds(t); drawCliffs(t); sea(SEATOP, SEA, t, 0); drawNear(s, t);
        if (s > T.last) drawCover(s, t);
        for (let p = 0; p < N; p++) { // into the palette, dithered like dry brush on paper
          if (fix[p]) { paint[p] = fix[p]; continue; }
          const k = Math.floor(lum[p] * (NL - 1) + thr[p]);
          paint[p] = GREY + (k < 0 ? 0 : k > NL - 1 ? NL - 1 : k);
        }
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details (the plum's twigs and blossom, the petals' flight, the needles, the
  // billows, and the cliffs and clouds beyond the painting's edges), not the
  // layout; `freezeAt` holds one moment (in seconds) on screen. Reduced motion
  // holds the gust, the petals streaming up behind the wanderer.
  const film = { length: LENGTH, still: 5.0 / SPEED, grid: [110, 52], createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
