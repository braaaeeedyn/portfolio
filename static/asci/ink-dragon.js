/*
 * The ink dragon: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="ink-dragon.js"></script>
 *   <script>InkDragon.play().then(showThePage);</script>
 *
 * Stark black ink on white paper, in a tall frame. A colossal dragon head of
 * ink and smoke comes down from the upper left, its edges billowing and its
 * tendrils waving like hair under water, its narrow eyes glowing white. Below
 * it a swordsman in a long coat stands on a speckled ridge, looking up at it,
 * while grey wisps rise round the ridge. The dragon lowers its head toward
 * him and narrows its eyes, opens its jaw a little and breathes one long,
 * rolling wave of ink smoke over him from right to left. Inside the smoke he
 * sets his feet lower and rests his hand on his sword's hilt; the smoke
 * drifts out to the left, and he stands where he stood. The dragon's eyes
 * flare and settle. Then the dragon comes apart into smoke, a last wave of
 * ink rolls across the picture and takes the paper with it, and its eyes go
 * last. Five seconds (LENGTH, below). The one colour is the red of the seal.
 *
 * Ink only ever darkens the paper, so smoke over the swordsman hides him only
 * where it is as black as he is. The camera never moves. The whole of it is a
 * pure function of time: createScene().render(t) fills a grid of characters
 * and the colours behind them, and the stage (ascii-stage.js) paints that
 * grid on a canvas.
 */
const InkDragon = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash } = AsciiStage;

  // The story's timeline, in the seconds of the user's description. Where a
  // moment differs, the description's own time is in brackets: the calm at
  // the start gives up 0.4 s so that the jaw has time to be seen opening.
  const T = {
    lower: 1.6,   // the dragon starts to lower its head toward him [2.0]
    low: 4.6,     // its head is down and its eyes narrowed; its jaw starts to open [5.0]
    breathe: 5.3, // it breathes out one long, rolling wave of ink smoke [5.5]
    crouch: 5.8,  // inside the smoke he lowers his stance and reaches for the hilt [6.0]
    ready: 7.4,   // his hand rests on the hilt; the smoke thins and drifts off to the left [7.5]
    flare: 9.0,   // the smoke has gone, and the dragon's eyes flare and settle
    hold: 10.0,   // both hold still: the end of the description
    end: 11.2,    // the dragon has come apart into smoke and taken the paper with it
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays as slow as the description
  // has it however fast the story is told.
  const BILLOW = 0.04; // painting heights a second that the smoke at the dragon's edges rolls upward
  const SWAY = 0.3;    // waves a second running out along its tendrils
  const RISE = 0.05;   // painting heights a second that the grey wisps rise
  const HEM = 0.5;     // waves a second along the hem of his coat

  // The story's moves, each 0 to 1 at story time s.
  const lowered = (s) => smooth(T.lower, T.low, s);
  const narrowed = (s) => smooth(T.lower + 0.6, T.low, s);
  const gaping = (s) => smooth(T.low, T.breathe, s) * (1 - 0.6 * smooth(T.ready, T.flare - 0.2, s)); // a little open, and mostly shut again once the breath is out
  const readied = (s) => smooth(T.crouch, T.ready, s);
  const blown = (s) => smooth(T.breathe + 0.3, T.breathe + 0.65, s) * (1 - smooth(T.ready - 0.1, T.ready + 0.7, s)); // how hard the smoke pushes at him
  const flaring = (s) => smooth(T.flare, T.flare + 0.2, s) * (1 - smooth(T.flare + 0.3, T.hold - 0.1, s));
  const parting = (s) => smooth(T.hold - 0.15, T.hold + 0.4, s); // the dragon coming apart into smoke, just before the last wave reaches it

  // Colours: neutral greys from ink to paper, the red of the seal, and ink
  // smoke thinning to nothing at the end. `swatch` adds a run of colours to
  // INK and gives the index of the first.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const NL = 40; // steps of grey
  const GREY = swatch(...Array.from({ length: NL }, (_, i) => '#' + Math.round(9 + (246 * i) / (NL - 1)).toString(16).padStart(2, '0').repeat(3)));
  const WHITE = GREY + NL - 1;
  const SEAL = swatch('#7a1712', '#a8231b', '#c63b2c'); // its rim, its body, a lighter fleck
  const THIN = swatch(...Array.from({ length: 8 }, (_, i) => `rgba(24,24,24,${((i + 1) / 9).toFixed(3)})`)) - 1; // THIN + 1, the faintest, to THIN + 8
  const tone = (L) => GREY + (L <= 0 ? 0 : L >= 1 ? NL - 1 : Math.round(L * (NL - 1)));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, OPEN, CLOSE, EQUAL] = code("|/\\_-'`,.~()=");
  const SPECK = code(".'`,:"), CURL = code('()~');

  // Smooth noise, 0 to 1, like the stage's `noise` but read from a lattice of
  // random values that repeats every 64 units: several times cheaper, and the
  // smoke needs a great deal of it.
  const LAT = Float32Array.from({ length: 4096 }, (_, k) => hash(k & 63, k >> 6));
  const soft = (x, y) => {
    const xf = Math.floor(x), yf = Math.floor(y), i = xf & 63, j = (yf & 63) << 6, i1 = (i + 1) & 63, j1 = ((yf + 1) & 63) << 6;
    let u = x - xf, v = y - yf;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = LAT[j + i], b = LAT[j + i1], c = LAT[j1 + i], d = LAT[j1 + i1];
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  };

  // The painting, in its own heights: x across from its left edge (0 to A),
  // y down from its top (0 to 1). Shapes are traced from the reference image
  // in fractions of its width and height. A wide screen shows it from TOP to
  // BOTTOM, a sliver of the top and bottom cut off to make the subject larger.
  const A = 736 / 1308;
  const traced = (pts) => pts.map(([x, y]) => [x * A, y]);
  const TOP = 0.03, BOTTOM = 0.975;

  // The dragon's head and neck at rest: one outline, clockwise, from where
  // the neck leaves the top of the painting; the horn stands up at the right
  // with a cleft of smoke beside it. The neck goes on up to the left, for
  // screens taller than the painting.
  const MASS = traced([
    [0.66, -0.02], [0.7, 0.04], [0.75, 0.09], [0.8, 0.14], [0.82, 0.1], [0.83, 0.045], [0.86, 0.025], [0.9, 0.04], [0.91, 0.09], [0.9, 0.16],
    [0.89, 0.23], [0.893, 0.29], [0.9, 0.36], [0.885, 0.41], [0.865, 0.46], [0.845, 0.5], [0.82, 0.535], [0.79, 0.565], [0.76, 0.59], [0.72, 0.6],
    [0.68, 0.59], [0.65, 0.57], [0.625, 0.545], [0.6, 0.515], [0.56, 0.495], [0.5, 0.475], [0.45, 0.45], [0.41, 0.425], [0.37, 0.395], [0.345, 0.36],
    [0.335, 0.32], [0.33, 0.27], [0.32, 0.22], [0.31, 0.17], [0.28, 0.13], [0.23, 0.1], [0.17, 0.07], [0.11, 0.035], [0.06, 0], [-0.1, -0.15],
    [-0.45, -0.5], [-0.9, -0.9], [0.2, -0.9], [0.5, -0.3],
  ]);
  const FACE = [0.73 * A, 0.43]; // the middle of the face: the smoke is thinnest and the edges steadiest here
  // Its tendrils, root first: [points, width at the root and at the tip, how grey the far end is].
  const TENDRILS = [
    [traced([[0.6, 0.505], [0.55, 0.493], [0.5, 0.482], [0.45, 0.465], [0.4, 0.445], [0.35, 0.425], [0.31, 0.405], [0.28, 0.385], [0.265, 0.36], [0.27, 0.335], [0.265, 0.31], [0.24, 0.29], [0.21, 0.27], [0.18, 0.25], [0.15, 0.23], [0.12, 0.205]]), 0.024, 0.007, 0.5],
    [traced([[0.875, 0.275], [0.91, 0.283], [0.945, 0.292], [0.975, 0.305], [1.0, 0.325], [1.02, 0.35], [1.02, 0.38], [1.0, 0.4]]), 0.018, 0.006, 0.2],
    [traced([[0.83, 0.525], [0.86, 0.505], [0.88, 0.48], [0.905, 0.46], [0.94, 0.447], [0.98, 0.437], [1.02, 0.42], [1.045, 0.395], [1.05, 0.365]]), 0.018, 0.006, 0.2],
    [traced([[0.31, 0.175], [0.28, 0.165], [0.25, 0.15], [0.22, 0.135], [0.19, 0.13], [0.165, 0.14]]), 0.014, 0.004, 0.65],
    [traced([[0.335, 0.3], [0.3, 0.295], [0.27, 0.28], [0.25, 0.26], [0.24, 0.235]]), 0.012, 0.004, 0.65],
  ];
  // The ragged lower edge of the jaw, where its bristles hang.
  const BEARD = traced([[0.6, 0.52], [0.625, 0.548], [0.65, 0.572], [0.68, 0.592], [0.72, 0.602], [0.76, 0.592], [0.79, 0.567]]);
  // The eyes: middle, and the slant of the slit (each runs down toward the
  // nose); and the slit's half length and half height.
  const EYES = [[0.635 * A, 0.386, 0.55], [0.81 * A, 0.378, -0.55]];
  const SLIT = [0.019, 0.0085];
  // The jaw opens about a hinge below the right eye; the mouth runs from
  // there to the lip, and GAPE is how far it opens, in radians.
  const HINGE = [0.83 * A, 0.505], LIP = [0.6 * A, 0.55], GAPE = 0.2;
  // Lowering its head brings the eyes down by DOWN, and the jaw by DOWN + TIP:
  // the face tips toward him. Painting heights.
  const DOWN = [-0.011, 0.052], TIP = [0.006, -0.024];

  // The ridge's crest, from below the left of the painting (a wider screen
  // sees it end in a rounded shoulder) down to the bottom edge.
  const RIDGE = traced([[-0.48, 1.1], [-0.38, 0.95], [-0.28, 0.85], [-0.18, 0.795], [-0.08, 0.772], [0, 0.775], [0.1, 0.8], [0.2, 0.828], [0.3, 0.848],
    [0.4, 0.862], [0.47, 0.87], [0.55, 0.886], [0.62, 0.91], [0.67, 0.935], [0.71, 0.965], [0.74, 1.0], [0.77, 1.08]]);
  // Where grey wisps rise: [x, y, half width, half height, strength], behind him and round the ridge.
  const WISPS = [[0.26, 0.7, 0.13, 0.13, 1], [0.04, 0.74, 0.1, 0.06, 0.8], [0.66, 0.89, 0.05, 0.05, 0.55], [-0.15, 0.75, 0.08, 0.05, 0.5]].map(([x, y, w, h, k]) => [x * A, y, w * A, h, k]);
  // The breath rolls along this path, in painting heights: from the mouth
  // (added in createScene) down in front of him, then left along the ridge
  // and out of the picture. It is breathed out as PUFFS puffs of smoke, one
  // every EVERY story seconds.
  const BREATH = [[0.322, 0.665], [0.285, 0.74], [0.2, 0.79], [0.06, 0.8], [-0.12, 0.79], [-0.4, 0.77], [-1.0, 0.75]];
  const PUFFS = 23, EVERY = 0.07;
  const travel = (age) => 0.5 * age + 0.22 * (1 - Math.exp(-age / 0.3)); // how far along the path a puff has come: a burst out of the jaw, then a steady roll

  // The swordsman: his middle, the top of his hair, and his height.
  const MAN = [0.469 * A, 0.57, 0.298];
  // His shape, in his own units: u forward from his middle, v down from the
  // top of his hair to his soles, both in his heights. The long coat with its
  // high collar, clockwise from the collar's tip behind his head; his head
  // and hair (ellipses: middle, half width, half height) and chin; spikes of
  // hair, and locks at the back of his head (root, and how far they stream);
  // the near arm hanging at his side and then resting on the hilt (shoulder,
  // then elbow and hand: hanging, ready); the sword; his legs.
  const COAT = [[-0.06, 0.1], [-0.03, 0.09], [0.0, 0.105], [0.055, 0.135], [0.072, 0.175], [0.098, 0.225], [0.08, 0.24], [0.094, 0.3], [0.098, 0.4], [0.104, 0.6],
    [0.116, 0.76], [0.13, 0.86], [0.03, 0.87], [-0.1, 0.89], [-0.22, 0.92], [-0.32, 0.955], [-0.275, 0.82], [-0.215, 0.67], [-0.16, 0.53], [-0.125, 0.42],
    [-0.115, 0.32], [-0.11, 0.23], [-0.085, 0.185], [-0.07, 0.14]];
  const HEAD = [0.035, 0.085, 0.05, 0.056], HAIR = [0.005, 0.055, 0.06, 0.048], CHIN = [0.066, 0.122, 0.016]; // the chin juts forward: he is looking up
  const SPIKES = [[-0.02, 0.02, -0.075, -0.005], [-0.04, 0.05, -0.095, 0.045], [0.02, 0.012, -0.02, -0.025]]; // messy hair, swept back off his upturned face
  const TUFTS = [[-0.04, 0.035, 0.9], [-0.05, 0.065, 1], [-0.04, 0.095, 0.8], [-0.025, 0.12, 0.6]];
  const SHOULDER = [-0.06, 0.215], ELBOW = [[-0.155, 0.35], [-0.04, 0.35]], HAND = [[-0.135, 0.49], [0.115, 0.402]];
  const HILT = [[0.098, 0.398], [0.19, 0.388]], SHEATH = [[0.106, 0.43], [0.162, 0.665]];
  const LEGS = [[-0.075, -0.09], [0.005, 0.022]]; // where each leg leaves the coat, and its foot
  const SINK = 0.055, LEAN = 0.035; // how far his body drops, and leans forward at the head, in his lowered stance

  // The small vertical writing at the right and the seal under it are overlays
  // that never move. The writing is two short columns of abstract marks:
  // [x, top, bottom, marks]. The seal: left, right, top, bottom.
  const SCRIPT = [[0.771 * A, 0.684, 0.77, code('+]=^;|-}')], [0.8 * A, 0.684, 0.735, code('[=/!<')]];
  const STAMP = [0.786 * A, 0.802 * A, 0.772, 0.8];

  // A smooth curve through points (Catmull-Rom), `per` points to each span.
  // Closed: back round to the first point.
  function spline(pts, per, closed) {
    const n = pts.length, out = [];
    const P = (i) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      for (let k = 0; k < per; k++) {
        const t = k / per, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
      }
    }
    if (!closed) out.push(pts[n - 1]);
    return out;
  }

  // The same curve resampled every `step` along its length: x, y, the unit
  // normal, and the distance from its start.
  function strand(pts, step) {
    const dense = spline(pts, 16, false), cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const len = cum[cum.length - 1], n = Math.max(2, Math.ceil(len / step) + 1);
    const x = new Float32Array(n), y = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n), s = new Float32Array(n);
    for (let k = 0, j = 1; k < n; k++) {
      const at = (len * k) / (n - 1);
      while (j < dense.length - 1 && cum[j] < at) j++;
      const f = clamp01((at - cum[j - 1]) / (cum[j] - cum[j - 1] || 1)), [ax, ay] = dense[j - 1], [bx, by] = dense[j], l = Math.hypot(bx - ax, by - ay) || 1;
      x[k] = lerp(ax, bx, f); y[k] = lerp(ay, by, f); nx[k] = -(by - ay) / l; ny[k] = (bx - ax) / l; s[k] = at;
    }
    return { x, y, nx, ny, s, n, len };
  }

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
    const level = (c) => { // twice the row the line is on at column c: even is a row edge, odd a row middle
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
        const q = level(c), steps = level(c + (rising ? 1 : -1)) < q, lands = level(c + (rising ? -1 : 1)) > q;
        if (q % 2 === 0) put(c, q / 2 - 1, LOW);
        else put(c, (q - 1) / 2, steps ? (rising ? HIGH : TICK) : lands ? (rising ? COMMA : DOT) : DASH);
      }
    }
  }

  // Is (x, y) inside the polygon? And the square of its distance from a segment.
  function inside(poly, x, y) {
    let odd = false;
    for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
      const ay = poly[m][1], by = poly[k][1];
      if ((ay > y) !== (by > y) && x < poly[m][0] + ((y - ay) * (poly[k][0] - poly[m][0])) / (by - ay)) odd = !odd;
    }
    return odd;
  }
  function near(x, y, a, b) {
    const ex = b[0] - a[0], ey = b[1] - a[1], f = clamp01(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)), dx = x - a[0] - ex * f, dy = y - a[1] - ey * f;
    return dx * dx + dy * dy;
  }

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2, n1 = cols * rows, px = 2 / aspect, Wh = cols * px;
    // The painting is as tall as the screen (less the slivers TOP and BOTTOM)
    // and stands on its bottom edge in the middle; a screen narrower than that
    // shows its whole width, with more of the dragon's neck above. F: half
    // rows to one painting height. A column is px half rows wide.
    const F = Math.min(H2 / (BOTTOM - TOP), Wh / A);
    const X = (c) => A / 2 + ((c + 0.5) * px - Wh / 2) / F, Y = (h) => BOTTOM - (H2 - h - 0.5) / F; // a half cell's middle, on the painting
    const C = (x) => (Wh / 2 + (x - A / 2) * F) / px, H = (y) => H2 - (BOTTOM - y) * F; // a point of the painting, in columns and half rows
    const glyph = new Uint8Array(n1), ink = new Uint8Array(n1), bold = new Uint8Array(n1), paint = new Uint8Array(N);
    const L = new Float32Array(N);    // how light each half cell is: 0 ink, 1 paper
    const vis = new Float32Array(N);  // how much of it is still there: 0 once the last wave has taken it
    const veil = new Float32Array(N); // how thickly smoke lies over it, which hides the characters under it
    const tk = new Float32Array(N), tl = new Float32Array(N), eyeK = new Float32Array(N); // the tendrils' ink, and the eyes
    const gl = new Float32Array(n1), own = new Uint8Array(n1); // the lightness of each character, and what put it there
    const o = Array.from({ length: 9 }, () => R(0, 64)); // where each texture starts, so a seed changes the details
    const salt = (seed * 7919) & 0xffff; // and the same for the speckle

    // Ink only ever darkens: lay `light` over half cell p, `k` thick.
    const dab = (p, light, k) => { const v = L[p] + (light - L[p]) * k; if (v < L[p]) L[p] = v; };
    // Put a character (c, r) for something of rank `rank`, which a higher
    // rank can cover; `clear` empties a cell that something covers.
    const put = (c, r, ch, light, rank, heavy = 0) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const i = r * cols + c;
      if (rank < own[i]) return;
      glyph[i] = ch; gl[i] = light; own[i] = rank; bold[i] = heavy;
    };
    const clear = (c, r, rank) => { const i = r * cols + c; if (rank >= own[i]) { glyph[i] = 32; own[i] = rank; } };

    // The grain of the brush: a fixed threshold for each half cell, for
    // dithering between the greys, and a plain ordered one for the smoke
    // thinning away at the end.
    const thr = new Float32Array(N), order = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      order[p] = (BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16;
      thr[p] = (order[p] + 0.6 * hash(c + salt, h)) % 1;
    }

    // The ridge never moves: its ink, worked out once. Dark and speckled,
    // ragged along the crest with dry-brush streaks running down its slope,
    // and a spray of fine specks just above it.
    const crest = new Float32Array(cols), ridgeK = new Float32Array(N), ridgeL = new Float32Array(N), ridgeMarks = [];
    {
      const edge = spline(RIDGE, 24, false);
      for (let c = 0, j = 1; c < cols; c++) {
        const x = X(c);
        while (j < edge.length - 1 && edge[j][0] < x) j++;
        const [ax, ay] = edge[j - 1], [bx, by] = edge[j];
        crest[c] = lerp(ay, by, clamp01((x - ax) / (bx - ax || 1))) + 0.007 * (soft(x * 90 + o[0], 1) - 0.5) + 0.005 * (soft(x * 300, o[0]) - 0.5);
      }
      for (let c = 0; c < cols; c++) {
        const x = X(c), top = crest[c];
        for (let h = Math.max(0, Math.floor(H(top - 0.01))); h < H2; h++) {
          const y = Y(h), p = h * cols + c, depth = y - top;
          const streak = smooth(0.62, 0.85, soft(x * 30 + y * 18 + o[1], (y - x * 0.5) * 160)) * (1 - smooth(0.004, 0.035, depth));
          ridgeK[p] = clamp01(0.5 + depth * F * 1.4);
          ridgeL[p] = 0.04 + 0.08 * soft(x * 40 + o[2], y * 40) + 0.45 * streak;
        }
        for (let r = Math.max(0, Math.floor(H(top - 0.03) / 2)); r < rows; r++) {
          const depth = Y(r * 2 + 1) - top, n = hash(c + salt, r);
          if (depth < -0.004 && depth > -0.025 && n < 0.16 * (1 + depth / 0.025)) ridgeMarks.push(c, r, SPECK[(hash(r, c) * 4) | 0], 0.1); // spray above the crest
          else if (depth > 0.012 && n < 0.05 + 0.1 * (1 - smooth(0.012, 0.06, depth))) ridgeMarks.push(c, r, SPECK[(hash(r, c + 9) * 5) | 0], 0.36 + 0.15 * hash(c, r + 3)); // light speckle in the ink
        }
      }
    }

    // Where the grey wisps may rise, and how strongly, worked out once: they
    // come up from behind the ridge and fade as they climb.
    const wispAt = [], wispW = [];
    for (let h = 0; h < H2; h++) {
      const y = Y(h);
      for (let c = 0; c < cols; c++) {
        const x = X(c);
        let w = 0;
        for (const [cx, cy, rx, ry, k] of WISPS) w += k * Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
        w = Math.min(1, w) * smooth(crest[c] + 0.02, crest[c] - 0.04, y);
        if (w > 0.03) { wispAt.push(h * cols + c); wispW.push(w); }
      }
    }

    // The dragon at rest, as a distance from its outline (negative inside),
    // worked out once on a grid over the part of the painting the screen can
    // show. Its head is then sampled from it, wherever it has moved to.
    const outline = spline(MASS, 2, true);
    const gx0 = Math.max(-0.55, X(0) - 0.08), gx1 = Math.max(gx0 + 0.1, Math.min(0.66, X(cols - 1) + 0.08));
    const gy0 = Math.max(-1.2, Y(0) - 0.1), gy1 = Math.max(gy0 + 0.1, Math.min(0.72, Y(H2 - 1) + 0.02));
    const gs = Math.max(1 / F, (gx1 - gx0) / 160, (gy1 - gy0) / 160);
    const GW = Math.ceil((gx1 - gx0) / gs) + 2, GH = Math.ceil((gy1 - gy0) / gs) + 2, gap = new Float32Array(GW * GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = gx0 + i * gs, y = gy0 + j * gs;
      let best = Infinity, odd = false;
      for (let k = 0, m = outline.length - 1; k < outline.length; m = k++) {
        const ax = outline[m][0], ay = outline[m][1], ex = outline[k][0] - ax, ey = outline[k][1] - ay;
        if ((ay > y) !== (ay + ey > y) && x < ax + ((y - ay) * ex) / ey) odd = !odd;
        const f = clamp01(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)), dx = x - ax - ex * f, dy = y - ay - ey * f;
        best = Math.min(best, dx * dx + dy * dy);
      }
      gap[j * GW + i] = odd ? -Math.sqrt(best) : Math.sqrt(best);
    }
    const field = (x, y) => {
      const fx = Math.max(0, Math.min(GW - 1.001, (x - gx0) / gs)), fy = Math.max(0, Math.min(GH - 1.001, (y - gy0) / gs));
      const i = fx | 0, j = fy | 0, a = fx - i, k = j * GW + i;
      return lerp(lerp(gap[k], gap[k + 1], a), lerp(gap[k + GW], gap[k + GW + 1], a), fy - j);
    };

    // How far a point of the dragon at rest has moved as its head comes down
    // (k, 0 to 1). Only its height at rest matters: the eyes move most, the
    // jaw a little less, the neck less and less toward the top.
    const moved = [0, 0];
    const shift = (y, k) => {
      const w = smooth(-0.15, 0.32, y) * k, j = smooth(0.42, 0.6, y) * k;
      moved[0] = DOWN[0] * w + TIP[0] * j; moved[1] = DOWN[1] * w + TIP[1] * j;
      return moved;
    };
    // The jaw turns about the hinge to open: below the mouth is jaw.
    const mx = LIP[0] - HINGE[0], my = LIP[1] - HINGE[1], ml = Math.hypot(mx, my), NX = my / ml, NY = -mx / ml;
    const swing = (x, y, a, out) => { // turn (x, y) about the hinge by a
      const dx = x - HINGE[0], dy = y - HINGE[1], c = Math.cos(a), s = Math.sin(a);
      out[0] = HINGE[0] + dx * c - dy * s; out[1] = HINGE[1] + dx * s + dy * c;
      return out;
    };
    const tmp = [0, 0];

    // Tendrils and bristles, resampled finely enough for any screen.
    const step = Math.min(0.004, 0.8 / F);
    const tendrils = TENDRILS.map(([pts, w0, w1, grey]) => ({ ...strand(pts, step), w0, w1, grey, phase: R(0, 6.28), pace: R(0.8, 1.2) }));
    const beard = spline(BEARD, 6, false), bristles = [];
    for (let i = 0; i < 16; i++) {
      const [x, y] = beard[Math.min(beard.length - 1, Math.floor(((i + R(0.1, 0.9)) / 16) * beard.length))];
      bristles.push({ x, y, a: R(1.85, 2.35), len: R(0.012, 0.032) * (0.6 + 0.4 * smooth(0, 0.6, i / 16)), w: R(0.004, 0.008), phase: R(0, 6.28) });
    }

    // The breath's path, from the open mouth, and its puffs: when each leaves
    // the jaw, where it starts on its circle round the wave's axis, its size
    // and how dark it is. The first, at the front of the wave, are the
    // biggest and darkest, and it thins toward its tail.
    const mouth = (() => {
      const k = shift(LIP[1], 1), upper = [LIP[0] + k[0], LIP[1] + k[1]];
      swing(LIP[0], LIP[1], -GAPE, tmp); shift(tmp[1], 1);
      return [(upper[0] + tmp[0] + moved[0]) / 2 - 0.004, (upper[1] + tmp[1] + moved[1]) / 2];
    })();
    const path = strand([mouth, ...BREATH], 0.01);
    const puffs = Array.from({ length: PUFFS }, (_, j) => ({ born: T.breathe + j * EVERY, turn: R(0, 6.28), size: R(0.8, 1.2) * lerp(1.2, 0.85, j / PUFFS), dark: R(0.8, 1.2) * lerp(1.25, 0.55, j / PUFFS) }));
    const fog = new Float32Array(N);

    // The writing and the seal.
    const script = [];
    let lastCol = -2;
    for (const [x, top, bottom, marks] of SCRIPT) {
      const c = Math.max(lastCol + 1, Math.floor(C(x)));
      lastCol = c;
      for (let r = Math.floor(H(top) / 2), j = 0; r <= Math.floor(H(bottom) / 2) && j < marks.length; r++, j++) script.push(c, r, marks[j]);
    }
    const seal = [];
    {
      const c0 = Math.floor(C(STAMP[0])), c1 = Math.max(c0, Math.floor(C(STAMP[1]))), h0 = Math.floor(H(STAMP[2])), h1 = Math.max(h0 + 2, Math.floor(H(STAMP[3])));
      for (let h = h0; h <= h1; h++) for (let c = c0; c <= c1; c++) {
        if (c >= 0 && c < cols && h >= 0 && h < H2) seal.push(h * cols + c, h === h0 || h === h1 ? SEAL : hash(c, h + salt) < 0.3 ? SEAL + 2 : SEAL + 1);
      }
    }

    // Grey wisps, rising and curling, soft at their edges.
    function drawWisps(ts) {
      for (let k = 0; k < wispAt.length; k++) {
        const p = wispAt[k], c = p % cols, h = (p - c) / cols, x = X(c), y = Y(h) + RISE * ts;
        const sway = 0.05 * (soft(y * 5 + o[3], x * 3) - 0.5); // each wisp leans this way and that as it climbs
        const n = 0.65 * soft((x + sway) * 22 + o[4], y * 6) + 0.35 * soft((x + sway) * 50, y * 14 + o[4]);
        const a = wispW[k] * smooth(0.48, 0.78, n);
        if (a <= 0) continue;
        dab(p, 0.8 - 0.22 * n, a);
        if (h & 1 && a > 0.35 && hash(c + salt, Math.floor((h + RISE * ts * F) / 2)) < 0.04) put(c, h >> 1, CURL[(hash(c, h) * 3) | 0], 0.55, 1); // a curl of the wisp, rising with it
      }
    }

    function drawRidge() {
      for (let p = Math.max(0, Math.floor(H(0.75)) * cols); p < N; p++) {
        const k = ridgeK[p];
        if (!k) continue;
        dab(p, ridgeL[p], k);
        if (k > 0.5 && (p / cols) & 1) clear(p % cols, ((p / cols) | 0) >> 1, 1);
      }
      for (let k = 0; k < ridgeMarks.length; k += 4) put(ridgeMarks[k], ridgeMarks[k + 1], ridgeMarks[k + 2], ridgeMarks[k + 3], 1);
    }

    // The swordsman, posed for story time s: his stance, his near arm, the
    // smoke's push on his coat and hair, and the slow movement of his hem.
    const SUB = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]], ONE = [[0, 0]]; // samples within a half cell
    function drawMan(s, ts) {
      const HS = MAN[2], c = readied(s), hand = smooth(T.crouch + 0.2, T.ready, s), w = blown(s);
      const sink = SINK * c, pose = (u, v) => [u + LEAN * c * (0.9 - v), v + sink]; // above the knees
      const ph = HEM * ts * 6.283, flap = 2.6 * ts * 6.283;
      const coat = COAT.map(([u, v]) => {
        const back = smooth(0.02, -0.1, u), low = smooth(0.55, 0.95, v);
        u += 0.025 * Math.sin(ph - v * 7) * low * back; // the hem moves slightly
        u -= w * (0.12 + 0.04 * Math.sin(flap - v * 9)) * smooth(0.4, 0.95, v) * back; // and whips left in the smoke
        if (u > 0.05) u -= w * 0.025 * smooth(0.5, 0.86, v);
        return pose(u, v + low * back * w * 0.03 * Math.sin(flap * 0.8 - u * 20));
      });
      const head = pose(HEAD[0], HEAD[1]), hair = pose(HAIR[0], HAIR[1]), chin = pose(CHIN[0], CHIN[1]);
      const spikes = SPIKES.map(([a, b, d, e]) => [pose(a, b), pose(d, e)]);
      const sh = pose(...SHOULDER), el = pose(lerp(ELBOW[0][0], ELBOW[1][0], hand), lerp(ELBOW[0][1], ELBOW[1][1], hand));
      const hd = pose(lerp(HAND[0][0], HAND[1][0], hand), lerp(HAND[0][1], HAND[1][1], hand) - 0.03 * Math.sin(Math.PI * hand));
      const hilt = HILT.map((q) => pose(...q)), sheath = SHEATH.map((q) => pose(...q));
      const knee = 0.03 * c; // the knees bend forward as he sinks
      const legs = LEGS.map(([top, foot]) => [pose(top, 0.86), [top + knee + 0.01, 0.925 + sink / 2], [foot, 0.982]]);
      const tufts = TUFTS.map(([u, v, k], j) => { // locks at the back of his head, streaming left in the smoke
        const root = pose(u, v), len = (0.035 + 0.15 * w) * k, pts = [root];
        for (let q = 1; q <= 3; q++) pts.push([root[0] - (len * q) / 3, root[1] + (0.012 + 0.02 * w) * (q / 3) + 0.012 * w * Math.sin(flap * 1.3 - q * 1.7 + j)]);
        return pts;
      });
      const inMan = (u, v) => {
        if (inside(coat, u, v)) return true;
        if (v < 0.2) {
          if (((u - head[0]) / HEAD[2]) ** 2 + ((v - head[1]) / HEAD[3]) ** 2 < 1 || ((u - hair[0]) / HAIR[2]) ** 2 + ((v - hair[1]) / HAIR[3]) ** 2 < 1) return true;
          if ((u - chin[0]) ** 2 + (v - chin[1]) ** 2 < CHIN[2] ** 2) return true;
          for (const [a, b] of spikes) if (near(u, v, a, b) < 1e-4) return true;
          for (const t of tufts) for (let q = 0; q < 3; q++) if (near(u, v, t[q], t[q + 1]) < (0.016 - q * 0.003) ** 2) return true;
        }
        if (near(u, v, sh, el) < 0.001 || near(u, v, el, hd) < 0.0007 || (u - hd[0]) ** 2 + (v - hd[1]) ** 2 < 0.0009) return true;
        if (near(u, v, hilt[0], hilt[1]) < 1.7e-4 || near(u, v, sheath[0], sheath[1]) < 1.2e-4) return true;
        if (v > 0.84) {
          for (const [a, b, d] of legs) if (near(u, v, a, b) < 7e-4 || near(u, v, b, d) < 6e-4) return true;
          if (near(u, v, [-0.12, 0.99], [-0.07, 0.99]) < 1.7e-4 || near(u, v, [0, 0.99], [0.075, 0.993]) < 1.7e-4) return true;
        }
        return false;
      };
      const c0 = Math.max(0, Math.floor(C(MAN[0] - 0.52 * HS))), c1 = Math.min(cols - 1, Math.ceil(C(MAN[0] + 0.3 * HS)));
      const h0 = Math.max(0, Math.floor(H(MAN[1] - 0.05 * HS))), h1 = Math.min(H2 - 1, Math.ceil(H(MAN[1] + 1.01 * HS)));
      const subs = HS * F > 50 ? ONE : SUB; // tall enough that one sample a half cell keeps his outline
      for (let h = h0; h <= h1; h++) for (let cc = c0; cc <= c1; cc++) {
        let k = 0;
        for (const [sx, sy] of subs) if (inMan((X(cc) + (sx * px) / F - MAN[0]) / HS, (Y(h) + sy / F - MAN[1]) / HS)) k += 1 / subs.length;
        if (!k) continue;
        dab(h * cols + cc, 0.03, smooth(0.1, 0.6, k)); // a crisp silhouette: he is small, and every pixel of his outline counts
        if (k > 0.5 && h & 1) clear(cc, h >> 1, 4);
      }
      // His characters: the hilt sticking out at his hip, the sheath under it,
      // and a hairline of bare paper along his forearm, so that the arm reads
      // inside the black of his coat.
      const at = (q) => [C(MAN[0] + q[0] * HS), H(MAN[1] + q[1] * HS) / 2];
      const black = (cc, r, ch) => put(cc, r, ch, 0.03, 4, 1);
      const [ha, hb] = at(hilt[0]), [hc] = at(hilt[1]);
      for (let cc = Math.floor(ha) + 1; cc < hc; cc++) black(cc, Math.floor(hb), EQUAL);
      line(...at(sheath[0]), ...at(sheath[1]), black);
      const ex = hd[0] - el[0], ey = hd[1] - el[1], fl = Math.hypot(ex, ey) || 1;
      const side = (ey * (el[0] + hd[0])) / 2 + ex * (0.55 - (el[1] + hd[1]) / 2) < 0 ? -1 : 1; // the side of the forearm that faces his body
      const lo = [(-ey / fl) * 0.024 * side, (ex / fl) * 0.024 * side];
      line(...at([el[0] + lo[0], el[1] + lo[1]]), ...at([hd[0] + lo[0] * 0.5, hd[1] + lo[1] * 0.5]), (cc, r, ch) => put(cc, r, ch, 0.5, 4));
      if (w > 0.2) for (const t of tufts) line(...at(t[1]), ...at(t[3]), (cc, r, ch) => black(cc, r, ch === DASH ? WAVE : ch));
    }

    // The dragon: its billowing mass, the smoke coming off its edges, its
    // tendrils, the bristles of its jaw, and its eyes.
    function drawDragon(s, ts) {
      const k = lowered(s), gape = GAPE * gaping(s), cg = Math.cos(gape), sg = Math.sin(gape), part = parting(s);
      const fringe = 0.022 + 0.05 * part, reach = 0.05 + 0.08 * part, edge = 0.8 / F; // edge: how soft the ink's edge is
      const c0 = Math.max(0, Math.floor(C(gx0))), c1 = Math.min(cols - 1, Math.ceil(C(gx1)));
      const hEnd = Math.min(H2, Math.ceil(H(0.7)));
      for (let h = 0; h < hEnd; h++) {
        const y = Y(h);
        shift(y - shift(y, k)[1], k); // the rest height that has come to this row
        const dx = moved[0], dy = moved[1];
        for (let c = c0; c <= c1; c++) {
          let rx = X(c) - dx, ry = y - dy, mouthGap = false;
          if (gape > 0 && (rx - HINGE[0]) * NX + (ry - HINGE[1]) * NY > 0) { // below the mouth: the jaw, turned back to where it was at rest
            const qx = rx - HINGE[0], qy = ry - HINGE[1], bx = qx * cg - qy * sg, by = qx * sg + qy * cg;
            if (bx * NX + by * NY < 0) mouthGap = field(rx, ry) < 0; // between the jaws
            else { rx = HINGE[0] + bx; ry = HINGE[1] + by; }
          }
          const d = field(rx, ry);
          if (d > reach) continue;
          const p = h * cols + c, fx = (rx - FACE[0]) * 1.3, fy = ry - FACE[1], sm = smooth(0.01, 0.08, fx * fx + fy * fy); // 0 on the face, 1 on the smoky neck and sides
          const amp = (0.006 + 0.018 * sm) * (1 + 2.2 * part), deep = !mouthGap && !part && d < -0.03 - amp - edge; // deep: solid ink, whatever its edge does
          const n = deep ? 0.5 : 0.62 * soft(rx * 36 + o[6], (ry + BILLOW * ts) * 36) + 0.38 * soft(rx * 85 - ts * 0.6, (ry + 1.7 * BILLOW * ts) * 85 + o[6]);
          const e = deep ? d : d + amp * (2 * n - 1) - 0.04 * part * n; // the billowing edge, negative inside; coming apart, it billows outward
          if (mouthGap) { // the open mouth shows the grey of the breath
            L[p] = 0.42 + 0.2 * n;
            if (h & 1) put(c, h >> 1, WAVE, 0.12, 2);
            continue;
          }
          const cover = clamp01(0.5 - e / edge);
          let Li = 0.02 + 0.06 * sm * smooth(0.45, 0.9, soft(rx * 22 + 3, ry * 22)) + 0.25 * part * n;
          if (e > -0.025 && sm > 0.3) { // dry brush: pale streaks along the strokes, just inside the smoky edges
            const al = rx * 0.55 + ry * 0.83, ac = ry * 0.55 - rx * 0.83;
            Li += 0.55 * sm * (1 + e / 0.025) * smooth(0.64, 0.86, soft(al * 14 + o[7], ac * 130));
          }
          dab(p, Li, cover);
          if (e > 0 && e < fringe) dab(p, 0.62, (1 - e / fringe) ** 2 * (0.25 + 0.45 * sm + 0.5 * part) * n); // smoke coming off it
          if (!(h & 1)) continue;
          const r = h >> 1, g = hash(Math.floor((rx * F) / px) + salt, Math.floor((ry * F) / 2));
          if (cover > 0.9) { // fine speckle in the ink, fixed to the dragon
            if (g < 0.03 + 0.06 * sm) put(c, r, SPECK[(g * 100) % 5 | 0], 0.36 + 0.15 * hash(c, r), 2); else clear(c, r, 2);
          } else if (e > 0 && e < fringe * 0.7 && sm > 0.35 && g > 0.92) { // a curl of smoke at a smoky edge
            const gx = field(rx + 0.01, ry) - field(rx - 0.01, ry), gy = field(rx, ry + 0.01) - field(rx, ry - 0.01);
            put(c, r, Math.abs(gy) > Math.abs(gx) * 1.4 ? WAVE : gx < 0 ? OPEN : CLOSE, 0.08, 2, 1);
          }
        }
      }
      // The tendrils, waving slowly like hair under water, then drifting
      // apart into smoke at the end.
      tk.fill(0);
      for (const t of tendrils) {
        let lc = -1, lr = -1;
        for (let i = 0; i < t.n; i++) {
          const f = t.s[i] / t.len;
          const wave = (0.004 + 0.016 * f ** 1.3) * Math.sin(6.283 * (t.s[i] / 0.11 - SWAY * t.pace * ts) + t.phase) * (1 + 2 * part);
          shift(t.y[i], k);
          const x = t.x[i] + moved[0] + t.nx[i] * wave - part * f * 0.03, y = t.y[i] + moved[1] + t.ny[i] * wave - part * f * 0.02;
          const rad = (lerp(t.w0, t.w1, f ** 0.8) * F) / 2, light = lerp(0.03, 0.5, t.grey * f ** 1.5) + 0.3 * part;
          stamp(x, y, rad, light);
          const cc = C(x), r = H(y) / 2;
          if (rad < 0.45 && (Math.abs(cc - lc) >= 1 || Math.abs(r - lr) >= 0.7)) { // too thin to paint: in characters
            if (lc >= 0) line(lc, lr, cc, r, (a, b, ch) => put(a, b, ch === DASH || ch === LOW ? WAVE : ch, light * 0.8, 3, 1));
            lc = cc; lr = r;
          }
        }
      }
      // The bristles of the jaw hang down and to the left, and swing with it.
      for (const b of bristles) {
        const a = b.a + 0.15 * Math.sin(ts * 1.3 + b.phase) - gape;
        swing(b.x, b.y, -gape, tmp); shift(tmp[1], k);
        const x0 = tmp[0] + moved[0], y0 = tmp[1] + moved[1], x1 = x0 + Math.cos(a) * b.len, y1 = y0 + Math.sin(a) * b.len;
        for (let q = 0; q <= 6; q++) stamp(lerp(x0, x1, q / 6), lerp(y0, y1, q / 6), (b.w * F * (1 - q / 7)) / 2, 0.04 + 0.2 * part);
        line(C(lerp(x0, x1, 0.4)), H(lerp(y0, y1, 0.4)) / 2, C(x1), H(y1) / 2, (cc, r, ch) => put(cc, r, ch, 0.05, 3, 1));
      }
      for (let p = 0; p < N; p++) if (tk[p]) dab(p, tl[p], tk[p]);
      drawEyes(s, k, 1);
    }

    // A round dab of ink for a tendril or a bristle, at (x, y) with radius
    // `rad` in half rows; where dabs overlap, the thickest wins.
    function stamp(x, y, rad, light) {
      const sx = C(x) * px, sy = H(y), reach = rad + 1;
      for (let h = Math.max(0, Math.floor(sy - reach)), he = Math.min(H2 - 1, Math.ceil(sy + reach)); h <= he; h++) {
        for (let c = Math.max(0, Math.floor((sx - reach) / px)), ce = Math.min(cols - 1, Math.ceil((sx + reach) / px)); c <= ce; c++) {
          const k = clamp01(rad + 0.5 - Math.hypot((c + 0.5) * px - sx, h + 0.5 - sy)) * Math.min(1, rad * 2 + 0.3);
          const p = h * cols + c;
          if (k > tk[p]) { tk[p] = k; tl[p] = light; }
        }
      }
    }

    // The eyes: narrow white slits with a faint glow round them, narrowing as
    // the head comes down, flaring (wider, with a halo of light grey) and
    // settling at the end, and last of all closing. `k`: how far the head has
    // come down; `open`: how open they are.
    function drawEyes(s, k, open) {
      const flare = flaring(s), squint = 1 - 0.45 * narrowed(s);
      const hl = SLIT[0] * (1 + 0.15 * flare), hh = SLIT[1] * squint * (1 + 0.6 * flare) * open;
      const glow = 0.13 + 0.45 * flare, spread = 0.008 + 0.01 * flare, far = hl + spread * 2.2;
      for (const [ex, ey, slant] of EYES) {
        shift(ey, k);
        const cx = ex + moved[0], cy = ey + moved[1], ca = Math.cos(slant), sa = Math.sin(slant);
        for (let h = Math.max(0, Math.floor(H(cy - far))), he = Math.min(H2 - 1, Math.ceil(H(cy + far))); h <= he; h++) {
          for (let c = Math.max(0, Math.floor(C(cx - far))), ce = Math.min(cols - 1, Math.ceil(C(cx + far))); c <= ce; c++) {
            let cover = 0, gap2 = Infinity;
            for (const [sx, sy] of SUB) {
              const x = X(c) + (sx * px) / F - cx, y = Y(h) + sy / F - cy, a = x * ca + y * sa, b = y * ca - x * sa, out = Math.max(0, Math.abs(a) - hl * 0.7);
              if (Math.abs(a) < hl && Math.abs(b) < hh * (1 - (a / hl) ** 2)) cover += 0.25;
              gap2 = Math.min(gap2, out * out + b * b);
            }
            const p = h * cols + c, halo = glow * Math.exp(-gap2 / (spread * spread)) * open;
            if (halo > L[p]) L[p] = halo; // light, not ink: the glow lifts the black round them
            L[p] += (1 - L[p]) * Math.min(1, cover * 2); // pure white wherever the slit fills half the cell, so it stays white even narrowed thinner than one
            if (cover > eyeK[p]) eyeK[p] = cover;
            if (cover > 0.3 || halo > 0.4) clear(c, h >> 1, 5);
          }
        }
      }
    }

    // The breath: one long rolling wave of ink smoke from the jaw, down in
    // front of him and away along the ridge to the left. Its puffs swell as
    // they go, and each circles the wave's axis, forward over the top and
    // back underneath, so the wave rolls. Black-grey where they crowd
    // together, darkest toward its front, grey at its rims: he shows through
    // it as a darker shape, except where its blackest billows go over him.
    // The oldest thin away first, as the wave drifts out of the picture.
    function drawBreath(s) {
      fog.fill(0);
      let top = H2, bottom = 0;
      for (const b of puffs) {
        const age = s - b.born, k = b.dark * smooth(0, 0.12, age) * (1 - smooth(0.9, 2.1, age));
        if (k <= 0) continue;
        const q = travel(age), r = b.size * (0.016 + 0.07 * (1 - Math.exp(-q / 0.18))) * (1 + 0.25 * age), turn = b.turn - 2.6 * age;
        const f = clamp01((q + 0.85 * r * Math.cos(turn)) / path.len) * (path.n - 1.001), i = f | 0, u = f - i, a = 0.85 * r * Math.sin(turn) + 0.012 * age; // a: up from the axis, rising a little as it goes
        const x = lerp(path.x[i], path.x[i + 1], u) + path.nx[i] * a, y = lerp(path.y[i], path.y[i + 1], u) + path.ny[i] * a;
        const sx = C(x), sy = H(y), reach = 1.7 * r * F, w = 1 / (reach * reach);
        const h0 = Math.max(0, Math.floor(sy - reach)), h1 = Math.min(H2 - 1, Math.ceil(sy + reach));
        top = Math.min(top, h0); bottom = Math.max(bottom, h1);
        for (let h = h0; h <= h1; h++) {
          const dy = h + 0.5 - sy;
          for (let c = Math.max(0, Math.floor(sx - reach / px)), ce = Math.min(cols - 1, Math.ceil(sx + reach / px)); c <= ce; c++) {
            const dx = (c + 0.5 - sx) * px, d2 = (dx * dx + dy * dy) * w;
            if (d2 < 1) fog[h * cols + c] += k * (1 - d2) * (1 - d2);
          }
        }
      }
      for (let h = top; h <= bottom; h++) {
        const y = Y(h);
        for (let c = 0, p = h * cols; c < cols; c++, p++) {
          if (fog[p] < 0.05) continue;
          const x = X(c), n = 0.6 * soft(x * 22 + o[8] + 0.5 * s, y * 22) + 0.4 * soft(x * 55, y * 55 + o[8] - 0.8 * s);
          const D = fog[p] * (0.6 + 0.8 * n), Ls = lerp(0.62, 0.04, smooth(0.3, 2.4, D));
          dab(p, Ls, smooth(0.12, 0.6, D));
          const v = smooth(1.2, 2.2, D);
          if (v > veil[p]) veil[p] = v;
        }
      }
    }

    // The ending: one last wave of ink smoke rolls across the whole picture
    // from right to left. Its front is a column of round billows, rolling
    // upward as they come, each outlined in ink and grey at its rim, black
    // behind. Behind its tail the paper has gone, and the page shows through
    // the last of the smoke. In screen heights: the screen is Ws wide and the
    // wave `deep` wide, so it clears any shape of screen in the same time.
    const Ws = Wh / H2, deep = 0.35 + 0.15 * Ws;
    const billows = Array.from({ length: 11 }, (_, j) => [(j - 0.5 + R(-0.25, 0.25)) / 7.5, R(0.1, 0.17), R(0, 6.28)]); // height, radius, phase
    function drawLast(s) {
      const g = (s - T.hold - 0.02) / (T.end - T.hold - 0.1), xf = lerp(Ws + 0.02, -deep - 0.1, g), xt = xf + deep;
      for (let h = 0, p = 0; h < H2; h++) {
        const yv = (h + 0.5) / H2;
        let bulge = 0, dy = 0;
        for (const [yb, rb, ph] of billows) {
          const r = rb * (1 + 0.15 * Math.sin(ph + 9 * g)), d = yv - yb + 0.25 * g;
          if (d * d < r * r && Math.sqrt(r * r - d * d) > bulge) { bulge = Math.sqrt(r * r - d * d); dy = d; }
        }
        const edge = xf - bulge, rag = 0.06 * (soft(yv * 9 + o[4], s * 2) - 0.5);
        let rim = h & 1;
        for (let c = 0; c < cols; c++, p++) {
          const xv = ((c + 0.5) * px) / H2, into = xv - edge;
          if (into < -0.02) continue;
          if (xv + rag - 0.025 > xt) { vis[p] = 0; continue; } // behind its tail: the paper has gone
          const n = 0.6 * soft(xv * 14 + o[5] + 4 * g, yv * 14) + 0.4 * soft(xv * 34, yv * 34 + o[5]);
          const smoke = smooth(-0.02, 0.015, into);
          dab(p, lerp(0.5, 0.06, smooth(0, 0.09, into)) + 0.12 * (n - 0.5), smoke);
          if (smoke > veil[p]) veil[p] = smoke;
          vis[p] = 1 - smooth(xt - 0.1, xt, xv + rag + 0.05 * (n - 0.5));
          if (rim && into >= 0) { // the billow's outline, in the stroke its curve makes here
            const run = bulge > 1e-3 ? (2 * dy) / (bulge * px) : 0; // columns the outline moves right for each row down
            put(c, h >> 1, Math.abs(run) < 0.6 ? (bulge > 1e-3 ? OPEN : BAR) : run < 0 ? SLASH : BACK, 0.08, 6);
            rim = 0;
          }
        }
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0); own.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        L.fill(1); vis.fill(1); veil.fill(0); eyeK.fill(0);
        drawWisps(t);
        drawRidge();
        drawMan(s, t);
        drawDragon(s, t);
        if (s > T.breathe && s < T.flare + 0.2) drawBreath(s);
        if (s > T.hold) {
          drawLast(s);
          eyeK.fill(0);
          drawEyes(s, 1, 1 - smooth(T.end - 0.4, T.end - 0.12, s)); // the eyes again, over the smoke: they go last
        }
        // Into the palette: greys dithered like dry brush on paper; the thinning smoke; the eyes over everything.
        for (let p = 0; p < N; p++) {
          if (vis[p] < 1) { const a = Math.floor(vis[p] * 8 + order[p]); paint[p] = eyeK[p] > 0.4 ? WHITE : a > 0 ? THIN + Math.min(8, a) : 0; continue; }
          const l = Math.floor(L[p] * (NL - 1) + thr[p]);
          paint[p] = GREY + (l < 0 ? 0 : l > NL - 1 ? NL - 1 : l);
        }
        for (let k = 0; k < seal.length; k += 2) if (vis[seal[k]] === 1 && veil[seal[k]] < 0.5) paint[seal[k]] = seal[k + 1];
        // Each character, in a grey that stands out from the cell behind it, or none where smoke covers it.
        for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
          if (glyph[i] === 32) continue;
          const a = 2 * r * cols + c, b = a + cols, back = (L[a] + L[b]) / 2;
          if (vis[a] + vis[b] < 1.5 || (own[i] < 6 && Math.max(veil[a], veil[b]) > 0.55) || Math.abs(gl[i] - back) < 0.22) { glyph[i] = 32; bold[i] = 0; continue; }
          ink[i] = tone(gl[i]);
        }
        for (let k = 0; k < script.length; k += 3) { // the writing: an overlay, gone only with the paper
          const c = script[k], r = script[k + 1];
          if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
          const i = r * cols + c, a = 2 * r * cols + c;
          if (vis[a] < 1 || veil[a] > 0.5) continue;
          glyph[i] = script[k + 2]; ink[i] = tone(0.36); bold[i] = 0;
        }
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: the texture of the smoke and the ink, the
  // speckle, and the bristles. `freezeAt` holds one moment (in seconds) on
  // screen. Reduced motion holds the two facing each other after the breath.
  const film = { length: LENGTH, still: 8.8 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
