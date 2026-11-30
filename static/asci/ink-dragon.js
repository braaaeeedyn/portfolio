/*
 * The ink dragon: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="ink-dragon.js"></script>
 *   <script>InkDragon.play().then(showThePage);</script>
 *
 * Stark black ink on white paper. A colossal dragon head of ink and smoke
 * comes down from the upper left, its edges billowing and its tendrils
 * waving like hair under water, its narrow eyes glowing white, while its
 * body coils through rolling cloud on either side. Below it a swordsman in a
 * long coat stands on a speckled ridge, looking up at it, while grey wisps
 * rise round the ridge. On a wide screen the land runs on to the edges: a
 * crag with a wind-bent pine across a chasm at the left, a spire with
 * another rising out of the valley at the right, and ranges of peaks fading
 * back into the mist. The dragon lowers its head toward him and narrows its
 * eyes, opens its jaw a little and breathes one long, rolling wave of ink
 * smoke that breaks in front of him: most of it rolls over him from right
 * to left and on over the crag, the rest down the valley to the right.
 * Inside the smoke he sets his feet lower and rests his hand on his sword's
 * hilt; the smoke rolls out of the picture, and he stands where he stood.
 * The dragon's eyes flare and settle. Then the dragon comes apart into
 * smoke, a last wave of ink rolls across the picture and takes the paper
 * with it, and its eyes go last. Five seconds (LENGTH, below). The one
 * colour is the red of the seal.
 *
 * Ink only ever darkens the paper, so smoke over the swordsman hides him only
 * where it is as black as he is; only the clouds and the dragon's eyes
 * lighten what lies behind them. The camera never moves. The whole of it is a
 * pure function of time: createScene().render(t) fills a grid of characters
 * and the colours behind them, and the stage (ascii-stage.js) paints that
 * grid on a canvas.
 */
const InkDragon = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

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
  // sees it end in a rounded shoulder above a chasm) down to the bottom edge.
  const RIDGE = traced([[-0.48, 1.1], [-0.38, 0.95], [-0.28, 0.85], [-0.18, 0.795], [-0.08, 0.772], [0, 0.775], [0.1, 0.8], [0.2, 0.828], [0.3, 0.848],
    [0.4, 0.862], [0.47, 0.87], [0.55, 0.886], [0.62, 0.91], [0.67, 0.935], [0.71, 0.965], [0.74, 1.0], [0.77, 1.08]]);
  // Where grey wisps rise: [x, y, half width, half height, strength], behind him and round the ridge.
  const WISPS = [[0.26, 0.7, 0.13, 0.13, 1], [0.04, 0.74, 0.1, 0.06, 0.8], [0.66, 0.89, 0.05, 0.05, 0.55], [-0.15, 0.75, 0.08, 0.05, 0.5]].map(([x, y, w, h, k]) => [x * A, y, w * A, h, k]);
  // The breath rolls along these paths, in painting heights, from the mouth
  // (added in createScene) down to where it breaks in front of him. Most of
  // it rolls left along the ridge and on up over the crag; the rest spills
  // down the ridge's slope, under the writing and the seal, and away along
  // the valley to the right. Each runs on past the edge of the screen (added
  // in createScene too). It is breathed out as puffs of smoke, PUFFS to the
  // left and SPILL to the right, one every EVERY story seconds.
  const BREATH = [[0.322, 0.665], [0.285, 0.74], [0.2, 0.79], [0.06, 0.8], [-0.12, 0.79], [-0.28, 0.765], [-0.4, 0.69], [-0.5, 0.6], [-0.64, 0.52], [-0.9, 0.49]];
  const SPILLWAY = [[0.3, 0.76], [0.33, 0.86], [0.39, 0.93], [0.48, 0.97], [0.62, 0.96], [0.78, 0.92], [0.92, 0.82], [1.05, 0.77], [1.2, 0.81], [1.4, 0.85]];
  const PUFFS = 23, SPILL = 16, EVERY = 0.07;
  const travel = (age) => 0.5 * age + 0.22 * (1 - Math.exp(-age / 0.3)); // how far along the path a puff has come: a burst out of the jaw, then a steady roll
  const REACH = 0.82; // how far a puff has come at 1.2 s old; a wider screen speeds the breath up so that it still reaches the edge at about that age

  // The land past the painting's edges, for screens wider than it, in
  // painting heights. MID is the middle of the painting's subject, his ridge
  // and the dragon's head: the nearer scenery leaves it to the mist.
  const MID = 0.3;
  // Far ranges of mountains receding into the mist, farthest and palest
  // first. Each is a ridgeline of ridged noise, so it never repeats, crisp
  // and darkest along its crest and paling down into the mist below. For
  // each: its grey at the crest; the lowest its crest gets, and how far its
  // peaks rise above that; how far below the crest the mist has it; how far
  // it is drawn down into the mist around MID; and a key, so each is its own.
  const RANGES = [
    { ink: 0.78, base: 0.56, rise: 0.3, fade: 0.2, sink: 0.12, key: 11 },
    { ink: 0.6, base: 0.68, rise: 0.3, fade: 0.17, sink: 0.3, key: 23 },
    { ink: 0.4, base: 0.8, rise: 0.28, fade: 0.15, sink: 0.4, key: 37 },
  ];
  // The near land either side of his ridge, each a crest traced from left to
  // right in straight runs, the way rock breaks: a leaning crag across a
  // chasm at the left, its broken top a little above his head, and a spire
  // rising out of the valley at the right. Past them, low rocks run on along
  // the bottom.
  const CRAG = [[-0.96, 1.1], [-0.88, 0.95], [-0.82, 0.86], [-0.775, 0.77], [-0.74, 0.67], [-0.715, 0.6], [-0.688, 0.563], [-0.66, 0.545], [-0.635, 0.527], [-0.612, 0.515], [-0.588, 0.528], [-0.565, 0.522], [-0.54, 0.535], [-0.512, 0.546], [-0.488, 0.572], [-0.466, 0.615], [-0.45, 0.68], [-0.436, 0.76], [-0.42, 0.85], [-0.4, 0.93], [-0.37, 1.1]];
  const SPIRE = [[0.8, 1.1], [0.85, 0.96], [0.885, 0.87], [0.905, 0.78], [0.925, 0.69], [0.945, 0.63], [0.97, 0.6], [0.995, 0.587], [1.02, 0.593], [1.045, 0.615], [1.06, 0.66], [1.075, 0.74], [1.09, 0.83], [1.11, 0.9], [1.16, 0.95], [1.24, 0.98], [1.32, 1.1]];
  // A wind-bent pine on each, each its own shape: [root, height, which way it
  // leans (1 right, -1 left), its shape].
  const PINES = [[-0.575, 0.524, 0.21, 1, 0], [0.99, 0.59, 0.2, -1, 1]];
  // The pines in their own units: u out along the lean, v up from the root,
  // in its heights. The trunk climbs and bends out over the drop, its boughs
  // reach the same way, and pads of needles sit at their ends, flat
  // underneath and heaped in lumps on top: [u, v, half width, half height].
  // The first bends early and spreads; the second climbs straight, then
  // reaches out in one long arm that droops at its end.
  const SHAPES = [
    {
      trunk: [[0, 0], [0.05, 0.2], [0.14, 0.42], [0.3, 0.58], [0.55, 0.66], [0.82, 0.64]],
      boughs: [[[0.14, 0.42], [-0.06, 0.56], [-0.2, 0.56]], [[0.3, 0.58], [0.35, 0.78], [0.44, 0.86]], [[0.06, 0.28], [0.3, 0.32], [0.62, 0.28]]],
      pads: [[0.82, 0.7, 0.3, 0.15], [0.44, 0.9, 0.24, 0.14], [0.62, 0.33, 0.25, 0.13], [-0.2, 0.6, 0.17, 0.12], [0.14, 0.68, 0.15, 0.11]],
    },
    {
      trunk: [[0, 0], [-0.03, 0.25], [0, 0.5], [0.1, 0.68], [0.3, 0.76], [0.55, 0.74], [0.78, 0.66], [0.92, 0.57]],
      boughs: [[[0, 0.5], [-0.15, 0.6], [-0.25, 0.65]], [[0.1, 0.68], [0.12, 0.88], [0.2, 0.97]], [[0.55, 0.74], [0.62, 0.84]]],
      pads: [[0.9, 0.6, 0.24, 0.12], [0.62, 0.86, 0.26, 0.13], [0.2, 0.98, 0.2, 0.12], [-0.25, 0.67, 0.15, 0.11], [0.38, 0.8, 0.14, 0.1]],
    },
  ];
  // The dragon's body, coiling through the sky either side of its head: a
  // middle line, its radius at either end, and which side its back is on
  // (1 or -1), where a crest of smoky spines runs. At the left it arches up
  // out of the clouds and dives back in; at the right its tail rises out of
  // them, sweeps across and flicks up at its tip. Low down, where the clouds
  // are, each thins away into them (DIVE).
  const COILS = [
    [[[-0.15, 0.45], [-0.18, 0.33], [-0.24, 0.2], [-0.32, 0.12], [-0.42, 0.095], [-0.52, 0.12], [-0.6, 0.19], [-0.66, 0.3], [-0.7, 0.43]], 0.032, 0.028, 1],
    [[[0.7, 0.45], [0.72, 0.33], [0.77, 0.21], [0.85, 0.135], [0.95, 0.12], [1.04, 0.16], [1.1, 0.23], [1.16, 0.24], [1.2, 0.18]], 0.031, 0.004, 1],
  ];
  const SPINE = [0.024, 0.042], DIVE = [0.29, 0.37]; // how far the spines stand out from its back, and how far apart they are; where it thins into the clouds
  // Banks of rolling cloud the coils dive into: [middle, the line their
  // billows sit on, half width, size of a billow]. They drift slowly left,
  // DRIFT painting heights a second. A wider screen gets more.
  const BANKS = [[-0.17, 0.335, 0.12, 0.048], [-0.68, 0.325, 0.12, 0.048], [0.72, 0.335, 0.12, 0.048], [1.25, 0.38, 0.12, 0.042]];
  const DRIFT = 0.012;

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
  // A crest traced in straight runs from left to right: its height at x, or
  // far below the picture outside it.
  const crestOf = (pts) => (x) => {
    if (x <= pts[0][0] || x >= pts[pts.length - 1][0]) return 9;
    let j = 1;
    while (pts[j][0] < x) j++;
    return lerp(pts[j - 1][1], pts[j][1], (x - pts[j - 1][0]) / (pts[j][0] - pts[j - 1][0]));
  };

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

    // How far the world runs past the screen's edges, in painting heights:
    // what lies past the painting is built only this far.
    const xMin = X(0) - 0.1, xMax = X(cols - 1) + 0.1;

    // The far ranges never move: worked out once, farthest first, each laid
    // over those behind it. Each is darkest in a crisp line along its crest,
    // with dry-brush strokes hanging from it, and pales down into the mist,
    // hiding the ranges behind. Moss dots of darker ink sit along the nearer
    // two's crests, as a brush puts them.
    const back = new Float32Array(N).fill(1), backMarks = [];
    {
      const ridged = (x, key) => { const v = 1 - Math.abs(2 * noise(x, key) - 1); return v * v; }; // 0 to 1, peaking sharply
      const dots = [];
      RANGES.forEach((g, n) => {
        const crestAt = (x) => g.base + g.sink * smooth(0.78, 0.4, Math.abs(x - MID)) - g.rise * (0.55 * ridged(x * 2.3, g.key) + 0.3 * ridged(x * 5.5, g.key + 1) + 0.15 * ridged(x * 14, g.key + 2));
        for (let c = 0; c < cols; c++) {
          const x = X(c), top = crestAt(x);
          for (let h = Math.max(0, Math.floor(H(top))); h < H2; h++) {
            const y = Y(h), p = h * cols + c, depth = y - top, cover = clamp01(0.5 + depth * F);
            if (depth > g.fade) { back[p] = lerp(back[p], 1, cover); continue; } // all mist
            const stroke = 0.09 * smooth(0.6, 0.85, noise(x * 45 + o[2], y * 4 + g.key)) * (1 - smooth(0, 0.35 * g.fade, depth)); // dry-brush strokes hanging from the crest
            const l = depth * F < 1.3 ? g.ink - 0.1 : g.ink - stroke + (1 - g.ink) * smooth(0, g.fade, depth) ** 0.8;
            back[p] = lerp(back[p], l, cover);
          }
          if (n && hash(c, g.key) < 0.07) { // a moss dot just under the crest
            const h = Math.floor(H(top + 0.008 + 0.01 * hash(c, g.key + 1))), p = h * cols + c, l = g.ink - 0.2;
            if (h >= 0 && h < H2) { back[p] = Math.min(back[p], l); dots.push(p, l); }
          }
        }
      });
      for (let k = 0; k < dots.length; k += 2) { // a speck on the dots still on top, not hidden by a nearer range
        const p = dots[k];
        if (back[p] <= dots[k + 1] + 0.01 && hash(p, 77) < 0.5) backMarks.push(p % cols, ((p / cols) | 0) >> 1, SPECK[(hash(p, 78) * 5) | 0], dots[k + 1] - 0.25);
      }
    }

    // The near land never moves either: its ink, worked out once. His ridge
    // is dark and speckled, ragged along the crest with dry-brush streaks
    // running down its slope, and a spray of fine specks just above it. The
    // crag, the spire and the low rocks past them are the same, their streaks
    // running down their faces. On them stand the two pines.
    const crest = new Float32Array(cols), nearK = new Float32Array(N), nearL = new Float32Array(N), nearMarks = [];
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
          nearK[p] = clamp01(0.5 + depth * F * 1.4);
          nearL[p] = 0.04 + 0.08 * soft(x * 40 + o[2], y * 40) + 0.45 * streak;
        }
        for (let r = Math.max(0, Math.floor(H(top - 0.03) / 2)); r < rows; r++) {
          const depth = Y(r * 2 + 1) - top, n = hash(c + salt, r);
          if (depth < -0.004 && depth > -0.025 && n < 0.16 * (1 + depth / 0.025)) nearMarks.push(c, r, SPECK[(hash(r, c) * 4) | 0], 0.1); // spray above the crest
          else if (depth > 0.012 && n < 0.05 + 0.1 * (1 - smooth(0.012, 0.06, depth))) nearMarks.push(c, r, SPECK[(hash(r, c + 9) * 5) | 0], 0.36 + 0.15 * hash(c, r + 3)); // light speckle in the ink
        }
      }
    }
    {
      const crag = crestOf(CRAG), spire = crestOf(SPIRE);
      const low = (x) => lerp(1.3, 0.9 + 0.22 * (noise(x * 2.5, 91) - 0.45), smooth(-0.92, -1.12, x) + smooth(1.26, 1.46, x)); // low rocks out of the mist, past the crag and the spire
      const top = new Float32Array(cols), side = new Float32Array(N);
      for (let c = 0; c < cols; c++) {
        const x = X(c);
        top[c] = Math.min(crag(x), spire(x), low(x)) + 0.006 * (noise(x * 80, 3) - 0.5) + 0.004 * (noise(x * 240, 5) - 0.5);
      }
      for (let h = 0; h < H2; h++) { // how far each half cell of rock is from the paper at its side
        const y = Y(h);
        for (let c = 0, run = 0; c < cols; c++) { run = y > top[c] ? run + px / F : 0; side[h * cols + c] = run; }
        for (let c = cols - 1, run = 0; c >= 0; c--) { run = y > top[c] ? run + px / F : 0; const p = h * cols + c; if (run < side[p]) side[p] = run; }
      }
      for (let c = 0; c < cols; c++) {
        const x = X(c), tc = top[c];
        if (tc > BOTTOM + 0.03) continue;
        for (let h = Math.max(0, Math.floor(H(tc - 0.01))); h < H2; h++) {
          const y = Y(h), p = h * cols + c, depth = y - tc, k = clamp01(0.5 + depth * F * 1.4);
          if (k <= nearK[p]) continue;
          const streak = smooth(0.6, 0.85, noise(x * 150 + o[1], y * 10)) * (1 - smooth(0.004, 0.045, Math.min(depth, side[p]))); // pale dry-brush streaks down the faces, near the paper
          nearK[p] = k; nearL[p] = 0.04 + 0.08 * noise(x * 40 + o[2], y * 40) + 0.45 * streak;
        }
        for (let r = Math.max(0, Math.floor(H(tc - 0.03) / 2)); r < rows; r++) {
          const depth = Y(r * 2 + 1) - tc, n = hash(c + salt, r + 500);
          if (depth < -0.004 && depth > -0.025 && n < 0.16 * (1 + depth / 0.025)) nearMarks.push(c, r, SPECK[(hash(r, c) * 4) | 0], 0.1);
          else if (depth > 0.012 && n < 0.05 + 0.1 * (1 - smooth(0.012, 0.06, depth))) nearMarks.push(c, r, SPECK[(hash(r, c + 9) * 5) | 0], 0.36 + 0.15 * hash(c, r + 3));
        }
      }
      // The pines: the trunk in round dabs of ink, thinning as it climbs; the
      // boughs, too thin to paint, in line characters; and the pads of
      // needles, domed on top and flatter underneath, bristling at the edges.
      const blot = (x, y, rad) => {
        const sc = C(x) * px, sh = H(y), reach = rad * F + 1;
        for (let h = Math.max(0, Math.floor(sh - reach)), he = Math.min(H2 - 1, Math.ceil(sh + reach)); h <= he; h++) {
          for (let c = Math.max(0, Math.floor((sc - reach) / px)), ce = Math.min(cols - 1, Math.ceil((sc + reach) / px)); c <= ce; c++) {
            const k = clamp01(rad * F + 0.5 - Math.hypot((c + 0.5) * px - sc, h + 0.5 - sh)), p = h * cols + c;
            if (k > nearK[p]) { nearK[p] = k; nearL[p] = 0.05; }
          }
        }
      };
      for (const [rx, ry, size, lean, shape] of PINES) {
        const at = ([u, v]) => [rx + lean * u * size, ry - v * size], { trunk: stem, boughs, pads } = SHAPES[shape];
        const trunk = strand(stem.map(at), 0.5 / F);
        for (let i = 0; i < trunk.n; i++) blot(trunk.x[i], trunk.y[i], lerp(0.075, 0.03, trunk.s[i] / trunk.len) * size);
        for (const b of boughs) {
          const pts = b.map(at);
          for (let j = 1; j < pts.length; j++) line(C(pts[j - 1][0]), H(pts[j - 1][1]) / 2, C(pts[j][0]), H(pts[j][1]) / 2, (c, r, ch) => nearMarks.push(c, r, ch, 0.05));
        }
        for (const [u, v, a, b] of pads) {
          const [cx, cy] = at([u, v]), w = a * size, t = b * size, key = 50 * (cx + cy);
          for (let c = Math.max(0, Math.floor(C(cx - w))), ce = Math.min(cols - 1, Math.ceil(C(cx + w))); c <= ce; c++) {
            const x = X(c), f = (x - cx) / w, dome = 1 - f * f;
            if (dome <= 0) continue;
            const top = cy - t * (Math.sqrt(dome) * (0.55 + 0.7 * noise(f * 2.6 + key, 7)) + 0.25 * (hash(c + salt, 41) - 0.5)); // heaped in two or three lumps, needles bristling
            const bottom = cy + t * (0.35 * dome + 0.25 * (hash(c + salt, 43) - 0.5));
            for (let h = Math.max(0, Math.floor(H(top))), he = Math.min(H2 - 1, Math.floor(H(bottom))); h <= he; h++) {
              const p = h * cols + c;
              nearK[p] = 1; nearL[p] = 0.05 + 0.06 * noise(x * 200, Y(h) * 200 + o[3]);
              if (h & 1 && hash(c + salt, h + 600) < 0.12) nearMarks.push(c, h >> 1, SPECK[(hash(h, c) * 5) | 0], 0.42); // light speckle among the needles
            }
          }
        }
      }
    }
    const nearAt = [];
    for (let p = 0; p < N; p++) if (nearK[p] > 0) nearAt.push(p);

    // The coils never move but for their billowing edges. Worked out once,
    // for each half cell near one: how far it is from the coil's skin
    // (negative inside), spines and all, and its ink, dry-brushed in streaks
    // along the body, strongest toward its edges. Low down each coil thins
    // away into the clouds it dives into.
    const coilD = new Float32Array(N).fill(9), coilL = new Float32Array(N), coilAt = [];
    {
      const along = new Float32Array(N), across = new Float32Array(N), girth = new Float32Array(N);
      for (const [pts, r0, r1, backSide] of COILS) {
        const st = strand(pts, Math.max(1.5 / F, 0.02)); // straight runs, shorter than the spines are apart: any shorter only costs time
        for (let i = 1; i < st.n; i++) {
          const ax = st.x[i - 1], ay = st.y[i - 1], ex = st.x[i] - ax, ey = st.y[i] - ay, e2 = ex * ex + ey * ey || 1, el = Math.sqrt(e2);
          const ra = lerp(r0, r1, (st.s[i - 1] / st.len) ** 1.6), rb = lerp(r0, r1, (st.s[i] / st.len) ** 1.6), reach = Math.max(ra, rb) + SPINE[0] + 0.07, reach2 = reach * reach;
          const c0 = Math.max(0, Math.floor(C(Math.min(ax, ax + ex) - reach))), c1 = Math.min(cols - 1, Math.ceil(C(Math.max(ax, ax + ex) + reach)));
          const h0 = Math.max(0, Math.floor(H(Math.min(ay, ay + ey) - reach))), h1 = Math.min(H2 - 1, Math.ceil(H(Math.max(ay, ay + ey) + reach)));
          for (let h = h0; h <= h1; h++) {
            const y = Y(h), sink = 0.09 * smooth(DIVE[0], DIVE[1], y);
            for (let c = c0; c <= c1; c++) {
              const x = X(c), f = clamp01(((x - ax) * ex + (y - ay) * ey) / e2), dx = x - ax - ex * f, dy = y - ay - ey * f, q = dx * dx + dy * dy;
              if (q > reach2) continue;
              const p = h * cols + c, r = lerp(ra, rb, f), bare = Math.sqrt(q) - r + sink;
              if (bare - SPINE[0] >= coilD[p]) continue; // nearer to another run, spine or no spine
              const s = lerp(st.s[i - 1], st.s[i], f), u = (ex * dy - ey * dx) / el, tooth = ((s / SPINE[1]) % 1) - 0.35; // a spine every SPINE[1] along its back, leaning toward the tail
              const d = bare - (u * backSide > 0 ? (SPINE[0] * r) / r0 * Math.max(0, 1 - Math.abs(tooth) / 0.35) ** 1.5 : 0);
              if (d < coilD[p]) { coilD[p] = d; along[p] = s; across[p] = u; girth[p] = r; }
            }
          }
        }
      }
      for (let p = 0; p < N; p++) {
        if (coilD[p] > 0.08) continue;
        coilL[p] = 0.09 + 0.55 * smooth(0.64, 0.86, noise(along[p] * 12 + o[7], across[p] * 120)) * (0.3 + 0.7 * smooth(0.35, 0.95, Math.abs(across[p]) / girth[p])); // a shade off the head's black: it is farther off
        coilAt.push(p);
      }
    }

    // The clouds: each bank a row of round billows sitting on a line, the
    // biggest in the middle with a few smaller ones heaped on top. They are
    // part of the layout, so hashes place them, never the seed: a screen
    // wider than the banks above gets more along the top, none like another.
    const banks = [...BANKS];
    for (let i = 0, x = 1.62; x < xMax + 0.3; i++, x += 0.42 + 0.2 * hash(i, 51)) banks.push([x + 0.1 * hash(i, 52), 0.04 + 0.34 * hash(i, 53), 0.09 + 0.06 * hash(i, 54), 0.035 + 0.015 * hash(i, 55)]);
    for (let i = 0, x = -1.12; x > xMin - 0.3; i++, x -= 0.42 + 0.2 * hash(i, 61)) banks.push([x - 0.1 * hash(i, 62), 0.04 + 0.34 * hash(i, 63), 0.09 + 0.06 * hash(i, 64), 0.035 + 0.015 * hash(i, 65)]);
    const clouds = banks.map(([bx, by, half, size], key) => {
      const n = Math.max(3, Math.round((1.6 * half) / size)), lean = 0.6 + 0.8 * hash(key, 99), billows = []; // lean: where along it the bank heaps highest
      for (let j = 0; j < n; j++) {
        const f = (j + 0.5) / n, bell = Math.sin(Math.PI * f ** lean), r = size * (0.5 + 0.7 * bell) * (0.75 + 0.5 * hash(key, j)), x = bx - half + 2 * half * f;
        billows.push([x + 0.35 * size * (hash(j, key + 70) - 0.5), by - 0.55 * r * bell + 0.3 * size * (hash(j, key + 75) - 0.5), r, 6.28 * hash(key + 80, j)]);
        if (bell > 0.6 && hash(j, key + 95) < 0.7) billows.push([x + 0.6 * size * (hash(j, key + 90) - 0.5), by - r * (0.55 * bell + 0.7), r * (0.5 + 0.25 * hash(j, key + 97)), 6.28 * hash(key + 85, j)]);
      }
      return { billows, x0: bx - half - 2 * size, x1: bx + half + 2 * size, y0: by - 3 * size, y1: by + 1.6 * size, base: by, size };
    });
    const cl = new Float32Array(N), cu = new Float32Array(N), cv = new Float32Array(N), cr = new Float32Array(N); // the billow over each half cell: how far inside it, where in it, and how many half rows in from its edge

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
    // Each path runs on past its edge of the screen. On a screen wider than
    // the painting a puff rolls along it faster (pace), so that the wave
    // still reaches the edge while it is thick.
    const ways = [[...BREATH, [Math.min(-1.2, xMin - 0.5), 0.48]], [...SPILLWAY, [Math.max(1.7, xMax + 0.5), 0.86]]].map((pts, j) => {
      const way = strand([mouth, ...pts], 0.01);
      let i = 0;
      while (i < way.n - 1 && (j ? way.x[i] < xMax - 0.1 : way.x[i] > xMin + 0.1)) i++;
      return { ...way, pace: Math.max(1, way.s[i] / REACH) };
    });
    const puffs = Array.from({ length: PUFFS }, (_, j) => ({ way: ways[0], born: T.breathe + j * EVERY, turn: R(0, 6.28), size: R(0.8, 1.2) * lerp(1.2, 0.85, j / PUFFS), dark: R(0.8, 1.2) * lerp(1.25, 0.55, j / PUFFS) }));
    const spill = mulberry32(seed + 101), S = (a, b) => a + (b - a) * spill(); // the spill's own random numbers, so the seed's other details stay as they were
    for (let j = 0; j < SPILL; j++) puffs.push({ way: ways[1], born: T.breathe + 0.1 + j * EVERY, turn: S(0, 6.28), size: S(0.9, 1.2) * lerp(1.1, 0.85, j / SPILL), dark: S(0.8, 1.1) * lerp(1.1, 0.5, j / SPILL) });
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

    // The near land, his ridge, the rocks and the pines, in front of
    // everything behind them.
    function drawNear() {
      for (let j = 0; j < nearAt.length; j++) {
        const p = nearAt[j], k = nearK[p];
        dab(p, nearL[p], k);
        if (k > 0.5 && (p / cols) & 1) clear(p % cols, ((p / cols) | 0) >> 1, 2);
      }
      for (let k = 0; k < nearMarks.length; k += 4) put(nearMarks[k], nearMarks[k + 1], nearMarks[k + 2], nearMarks[k + 3], 2);
    }

    // The coils: solid ink, their edges billowing like the head's, smoke
    // coming off them and curling at their edges, fine speckle in the ink.
    // At the end they come apart into smoke with the head.
    function drawCoils(s, ts) {
      const part = parting(s), amp = 0.02 * (1 + 2.2 * part), fringe = 0.045 + 0.05 * part, edge = 0.8 / F, deep = -0.012 - amp - edge;
      for (let j = 0; j < coilAt.length; j++) {
        const p = coilAt[j], d = coilD[p], c = p % cols, h = (p - c) / cols;
        let e = d, n = 0.5;
        if (d > deep || part) { // near the skin: billowing
          const x = X(c), y = Y(h);
          n = 0.62 * soft(x * 36 + o[6], (y + BILLOW * ts) * 36) + 0.38 * soft(x * 85 - ts * 0.6, (y + 1.7 * BILLOW * ts) * 85 + o[6]);
          e = d + amp * (2 * n - 1) - 0.04 * part * n;
          if (e > fringe) continue;
        }
        const cover = clamp01(0.5 - e / edge);
        dab(p, coilL[p] + 0.25 * part * n, cover);
        if (e > 0) dab(p, 0.62, (1 - e / fringe) ** 2 * (0.7 + 0.5 * part) * n); // smoke coming off it
        if (!(h & 1)) continue;
        const r = h >> 1, g = hash(c + salt, r + 300);
        if (cover > 0.9) { // fine speckle in the ink
          if (g < 0.08) put(c, r, SPECK[(g * 100) % 5 | 0], 0.36 + 0.15 * hash(c, r), 2); else clear(c, r, 2);
        } else if (e > 0 && e < fringe * 0.7 && g > 0.93 && c > 0 && c < cols - 1 && h < H2 - 1) { // a curl of smoke at its edge
          const gx = coilD[p + 1] - coilD[p - 1], gy = coilD[p + cols] - coilD[p - cols];
          put(c, r, Math.abs(gy) > Math.abs(gx) * 1.4 ? WAVE : gx < 0 ? OPEN : CLOSE, 0.08, 2, 1);
        }
      }
    }

    // The clouds, drifting left: white where they lie in front of the coils,
    // greyer toward the bottom of each billow, ringed in grey round its top,
    // and thinning away underneath. Curls of ink mark their outlines; they
    // are fixed to the cloud, so they drift with it.
    function drawClouds(ts) {
      const shift = -DRIFT * ts;
      for (const b of clouds) {
        const c0 = Math.max(0, Math.floor(C(b.x0 + shift))), c1 = Math.min(cols - 1, Math.ceil(C(b.x1 + shift)));
        const h0 = Math.max(0, Math.floor(H(b.y0))), h1 = Math.min(H2 - 1, Math.ceil(H(b.y1)));
        if (c0 > c1 || h0 > h1) continue;
        for (let h = h0; h <= h1; h++) cl.fill(0, h * cols + c0, h * cols + c1 + 1);
        for (const [bx, by, r0, ph] of b.billows) {
          const r = r0 * (1 + 0.06 * Math.sin(0.9 * ts + ph)), x = bx + shift;
          for (let h = Math.max(h0, Math.floor(H(by - r))), he = Math.min(h1, Math.ceil(H(by + r))); h <= he; h++) {
            const dy = (Y(h) - by) / r;
            for (let c = Math.max(c0, Math.floor(C(x - r))), ce = Math.min(c1, Math.ceil(C(x + r))); c <= ce; c++) {
              const dx = (X(c) - x) / r, a = 1 - dx * dx - dy * dy, p = h * cols + c;
              if (a > cl[p]) { cl[p] = a; cu[p] = dx; cv[p] = dy; cr[p] = (1 - Math.sqrt(1 - a)) * r * F; }
            }
          }
        }
        for (let h = h0; h <= h1; h++) {
          const under = 1 - smooth(b.base - 0.1 * b.size, b.base + 0.9 * b.size, Y(h));
          for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
            const a = cl[p];
            if (a <= 0) continue;
            const v = cv[p], dry = smooth(0.28, 0.5, soft((X(c) - shift) * 40 + o[5], Y(h) * 40)); // the brush skips here and there along the outline
            const rim = (1 - smooth(0.7, 2, cr[p])) * smooth(0.5, -0.3, v) * dry, k = clamp01(cr[p] + 0.3) * under; // rim: the ink round the top of each billow, at least a pixel wide
            L[p] += (Math.min(lerp(1, 0.74, smooth(-0.1, 1, v)), lerp(1, 0.42, rim)) - L[p]) * k;
            if (!(h & 1) || k < 0.5) continue;
            const r = h >> 1;
            if (rim > 0.5 && v < -0.2 && hash(Math.floor(C(X(c) - shift)) + salt, r + 700) < 0.3) put(c, r, Math.abs(cu[p]) < 0.35 ? WAVE : cu[p] < 0 ? OPEN : CLOSE, 0.45, 2);
            else clear(c, r, 2);
          }
        }
      }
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

    // The breath: one long rolling wave of ink smoke from the jaw, breaking
    // in front of him. Most of it rolls away along the ridge to the left and
    // up over the crag, the rest down the valley to the right. Its puffs
    // swell as they go, and each circles the wave's axis, forward over the
    // top and back underneath, so the wave rolls. Black-grey where they crowd
    // together, darkest toward its front, grey at its rims: he shows through
    // it as a darker shape, except where its blackest billows go over him.
    // The oldest thin away first, as the wave rolls out of the picture.
    function drawBreath(s) {
      fog.fill(0);
      let top = H2, bottom = 0;
      for (const b of puffs) {
        const age = s - b.born, k = b.dark * smooth(0, 0.12, age) * (1 - smooth(0.9, 2.1, age));
        if (k <= 0) continue;
        const way = b.way, wide = smooth(0.15, 1, age), q = travel(age) * lerp(1, way.pace, wide), turn = b.turn - 2.6 * age;
        const r = b.size * (0.016 + 0.07 * (1 - Math.exp(-q / 0.18))) * (1 + 0.25 * age) * lerp(1, Math.sqrt(way.pace), wide); // and swells more, the faster it rolls
        const f = clamp01((q + 0.85 * r * Math.cos(turn)) / way.len) * (way.n - 1.001), i = f | 0, u = f - i, a = 0.85 * r * Math.sin(turn) + 0.012 * age; // a: up from the axis, rising a little as it goes
        const x = lerp(way.x[i], way.x[i + 1], u) + way.nx[i] * a, y = lerp(way.y[i], way.y[i + 1], u) + way.ny[i] * a;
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
        L.set(back); vis.fill(1); veil.fill(0); eyeK.fill(0);
        for (let k = 0; k < backMarks.length; k += 4) put(backMarks[k], backMarks[k + 1], backMarks[k + 2], backMarks[k + 3], 1);
        drawCoils(s, t);
        drawClouds(t);
        drawWisps(t);
        drawNear();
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
