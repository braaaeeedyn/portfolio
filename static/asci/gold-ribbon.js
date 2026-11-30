/*
 * The ribbon of light: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="gold-ribbon.js"></script>
 *   <script>GoldRibbon.play().then(showThePage);</script>
 *
 * An ink-wash landscape on grey paper that runs to every edge of the screen.
 * A large, soft orange sun sits low over sharp grey peaks, with bands of pink
 * cloud across and under it, and a pale river winds through the valley below.
 * On a tall dark cliff at the right a figure in grey robes sits cross-legged,
 * seen from behind, facing the sun, beside a twisted pine. Round them, range
 * behind range of peaks fades into the haze, clusters of rock spires stand in
 * mist, a sea of cloud fills the depths, and dark rocks with pines frame the
 * near corners; billowing clouds cross the sky. A thin ribbon of
 * gold light runs from the foot of the cliff up its face, coils round the
 * pine's trunk and rises over its crown; pulses of light run up it and sparks
 * drift off it. While the camera pushes slowly in, the ribbon brightens and
 * its pulses quicken; its top end comes apart into a loose cloud of sparks
 * above the tree, and they drift down round the figure like fireflies and go
 * out one by one. Then mist rolls in from the edges of the screen over
 * everything, the ribbon's gold last, and thins away to the page. Five
 * seconds (LENGTH).
 *
 * The painting is set out in painting heights: x across from its middle, y
 * down from its top. The camera moves straight toward the figure and the
 * pine, so each layer (the sky, the far ranges, the mist in the valley, the
 * spires in the middle distance, the sea of cloud, the cliff with its figure
 * and pine and the near rocks, the closing mist) grows about that point at
 * its own pace, the nearer the faster. Each layer is painted once, as
 * lightness, warmth and cover, and read through the camera every frame (the
 * figure, only a few cells across, is drawn every frame from its shapes at
 * the cliff's scale instead); the colour of each half cell is then taken
 * from ramps of grey, of warm sunlit tints and of gold, so that orange and
 * pink stay where the sun puts them.
 * The whole film is a pure function of time: createScene().render(t) fills a
 * grid of characters and the colours behind them, and the stage
 * (ascii-stage.js) paints that grid on a canvas.
 */
const GoldRibbon = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description.
  const T = {
    push: 2.5,   // the camera starts to push in; the ribbon starts to brighten and its pulses to quicken
    peak: 6.0,   // at its brightest, its top end starts to come apart into sparks
    loose: 7.5,  // the cloud of sparks starts drifting down, and the ribbon to dim
    rest: 9.5,   // the ribbon is as it was at first; the last sparks go out
    close: 9.8,  // the mist at the edges drifts back in
    clip: 10.0,  // the description's last moment: the figure is 1.2 times its first size
    thin: 10.65, // only the ribbon's gold still shows through the mist, and the mist thins away
    end: 11.3,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays as gentle as the
  // description has it however fast the story is told.
  const SWAY = 0.008;   // how far the ribbon sways either way, in painting heights
  const DRIFT = 0.014;  // painting heights a second the clouds drift right
  const FLOW = 0.02;    // and the mist through the valley
  const BEAT = 0.42;    // seconds to a bird's wingbeat
  const TREMBLE = 0.3;  // seconds between twitches of the pine's needles

  // The painting, in painting heights: x across from its middle, y down from
  // its top. Its heart, the reference's 2:3 frame, runs from x -1/3 to 1/3;
  // a wider screen sees the world on either side.
  const SUN = [-0.082, 0.299, 0.049];  // across, down, radius
  const DISC = [-0.087, 0.33, 0.012];  // the smaller, brighter disc at its lower edge
  const FOCUS = [0.15, 0.4];           // what the camera pushes toward: between the figure and the pine
  const PUSH = 0.2;                    // the figure and the pine end the clip 1.2 times their first size
  // How far off each layer is, in distances to the cliff. As the camera comes
  // on, each grows about FOCUS, the nearer the faster. The sky does not grow.
  const LAND = 4, VALLEY = 2.5, MIDDLE = 2, BELOW = 1.5, EDGE = 0.8;
  const SEA_DRIFT = 0.008; // painting heights a second the sea of cloud below drifts right
  const zoom = (s) => 1 + PUSH * clamp01((s - T.push) / (T.clip - T.push)); // at constant speed, ending at T.clip
  const grown = (z, D) => D / (D - 1 + 1 / z); // how much larger a layer D times as far off as the cliff is

  // The ribbon of light, from its foot by the river up the cliff face, round
  // the trunk and on past the crown: points it passes through.
  const RIBBON = [
    [-0.165, 0.912], [-0.11, 0.922], [-0.05, 0.928], [0.0, 0.925], [0.035, 0.905], // along the foot of the cliff
    [0.058, 0.862], [0.072, 0.812], [0.1, 0.774], [0.145, 0.752], [0.172, 0.72], // up the face in loose curves
    [0.16, 0.69], [0.118, 0.673], [0.092, 0.648], [0.1, 0.618], [0.135, 0.596], [0.17, 0.574], [0.192, 0.548],
    [0.222, 0.524], [0.232, 0.493], [0.212, 0.467], [0.18, 0.453], [0.169, 0.431], [0.188, 0.411], [0.226, 0.399], // round the trunk: in front of it, then behind
    [0.256, 0.378], [0.274, 0.348], [0.268, 0.316], [0.242, 0.29], [0.23, 0.262], [0.244, 0.236], [0.272, 0.214], [0.29, 0.186], [0.286, 0.156], // up past the crown in loose curves
    [0.266, 0.128], [0.26, 0.1], [0.272, 0.074], [0.296, 0.052], [0.322, 0.036], // and on above it toward the top right
  ];
  const BEHIND = [21, 23]; // between these two of its points it passes behind the trunk
  const CUT = 0.15;        // above this height its top end comes apart into sparks
  const SPAN = 0.75;       // the stretch of ribbon from one pulse to the next, in ribbon lengths
  // Pulses set off up the ribbon one every two seconds, quickening to one a
  // second by T.peak, and easing back once the sparks start to fall.
  const rate = (s) => (s < T.push ? 0.5 : s < T.peak ? 0.5 + (0.5 * (s - T.push)) / (T.peak - T.push) : s < T.loose ? 1 : s < T.rest ? 1 - (0.5 * (s - T.loose)) / (T.rest - T.loose) : 0.5);
  // The ribbon's own brightness: 1 at first, rising steadily to its height at
  // T.peak, and back to 1 by T.rest.
  const level = (s) => 1 + 0.75 * (s < T.loose ? clamp01((s - T.push) / (T.peak - T.push)) : 1 - smooth(T.loose, T.rest, s));
  // The loose cloud the top end comes apart into: its middle and its reach either way.
  const SWARM = [0.15, 0.085, 0.22, 0.095];

  // The pine. Its trunk, from its foot up: [x, y, width].
  const TRUNK = [[0.203, 0.512, 0.034], [0.21, 0.47, 0.025], [0.213, 0.43, 0.021], [0.205, 0.39, 0.018], [0.188, 0.35, 0.016], [0.169, 0.31, 0.015], [0.154, 0.27, 0.013], [0.143, 0.23, 0.011], [0.136, 0.19, 0.009], [0.13, 0.155, 0.007], [0.126, 0.122, 0.005]];
  // Its limbs: [width where it leaves the trunk, then the points it runs through].
  const LIMBS = [
    [0.009, [0.168, 0.306], [0.12, 0.289], [0.07, 0.27], [0.02, 0.26], [-0.025, 0.264]], // the long limb reaching toward the sun
    [0.008, [0.182, 0.334], [0.214, 0.302], [0.24, 0.274], [0.264, 0.254]],
    [0.006, [0.146, 0.24], [0.1, 0.208], [0.05, 0.183], [0.01, 0.17]],
    [0.006, [0.139, 0.2], [0.18, 0.176], [0.222, 0.162]],
    [0.004, [0.194, 0.36], [0.166, 0.338], [0.14, 0.33]],
  ];
  // Its flat layers of needles: [x, y, half width, half height].
  const PADS = [
    [0.125, 0.123, 0.088, 0.03], [0.05, 0.148, 0.068, 0.026], [0.195, 0.147, 0.062, 0.025], [0.112, 0.168, 0.092, 0.022], [-0.008, 0.172, 0.042, 0.017], [0.238, 0.172, 0.037, 0.016], // the crown
    [0.03, 0.252, 0.07, 0.024], [-0.028, 0.262, 0.038, 0.017], [0.082, 0.238, 0.042, 0.018], // on the limb reaching left
    [0.226, 0.236, 0.058, 0.023], [0.265, 0.252, 0.03, 0.015], // and on the one reaching right
    [0.17, 0.207, 0.032, 0.014], [0.095, 0.206, 0.032, 0.013], // small ones near the trunk
  ];
  // The figure, seen from behind and a little from the side, sitting
  // cross-legged at the edge of the cliff facing the sun: its topknot and
  // round head; its back, from shoulders sloping down from the neck to the
  // hips; and its crossed legs under the hem of its robe, spread low and wide
  // on the cliff top, the knee nearer the sun reaching farther.
  const KNOT = [0.0905, 0.3795, 0.015, 0.0095];          // across, down, half width, half height
  const HEAD = [0.09, 0.406, 0.025, 0.0195];
  const TORSO = [0.09, 0.42, 0.479, 0.016, 0.04, 0.047]; // across; the neck and the hips, down; half width at the neck, the shoulders and the hips
  const LAP = [0.09, 0.074, 0.068, 0.034];                // across; its reach to the left and to the right; its height
  // The cliff: its sunlit left face from the top down, and its far side, each [x, y].
  const FACE = [[-0.012, 0.505], [-0.004, 0.53], [0.01, 0.57], [0.004, 0.62], [-0.012, 0.67], [-0.006, 0.72], [0.012, 0.77], [0.008, 0.82], [0.026, 0.88], [0.05, 0.96]];
  const SIDE = [[0.258, 0.505], [0.282, 0.55], [0.3, 0.62], [0.312, 0.7], [0.302, 0.78], [0.272, 0.86], [0.22, 0.96]];
  const TOP = 0.505; // its flat top

  // The land. Far peaks: [x of the summit, its height, the slopes of its left and right flanks].
  const PEAKS = [[-0.113, 0.356, 1.12, 1.08], [-0.205, 0.43, 1, 0.95], [-0.29, 0.462, 0.9, 1], [-0.036, 0.418, 1.05, 1.1], [0.014, 0.43, 1, 1], [0.065, 0.452, 0.9, 0.9], [0.165, 0.474, 0.85, 0.9], [0.28, 0.446, 0.9, 0.8]];
  // The dark mountain on the left, which runs on past the side of the
  // painting, the banks of the valley either side of the river, and a low
  // far ridge off to the right of the cliff: their crests, [x, y].
  const MOUNT = [[-1.3, 0.6], [-0.9, 0.572], [-0.62, 0.552], [-0.46, 0.558], [-0.37, 0.54], [-0.31, 0.524], [-0.27, 0.502], [-0.245, 0.488], [-0.222, 0.5], [-0.19, 0.53], [-0.16, 0.565], [-0.13, 0.6], [-0.105, 0.632], [-0.088, 0.652]];
  const FAR_R = [[0.24, 0.6], [0.4, 0.572], [0.55, 0.588], [0.72, 0.562], [0.9, 0.59], [1.3, 0.575]];
  const BANK_L = [[-0.75, 0.7], [-0.56, 0.665], [-0.43, 0.645], [-0.34, 0.652], [-0.27, 0.682], [-0.22, 0.73], [-0.19, 0.792], [-0.176, 0.862], [-0.17, 0.98]];
  const BANK_R = [[-0.15, 0.98], [-0.14, 0.87], [-0.126, 0.79], [-0.104, 0.726], [-0.075, 0.677], [-0.045, 0.643], [-0.015, 0.623], [0.04, 0.616]];
  // The river: where its middle is, and half its width, from where it shows in the valley to the foot of the painting.
  const RIVER = [[-0.094, 0.64], [-0.11, 0.7], [-0.126, 0.76], [-0.143, 0.82], [-0.152, 0.88], [-0.152, 0.95], [-0.145, 1.1]];
  const RIVER_W = [[0.003, 0.64], [0.008, 0.7], [0.015, 0.76], [0.025, 0.82], [0.04, 0.88], [0.055, 0.95], [0.07, 1.1]];
  // Bands of cloud across and under the sun: [the foot of the band, how tall
  // its billows stand, where it starts and ends across, how wide a billow is].
  const CLOUDS = [
    [0.332, 0.01, -0.16, 0.02, 0.035], [0.348, 0.018, -0.25, 0.1, 0.045],
    [0.37, 0.03, -0.32, 0.17, 0.06], [0.394, 0.034, -0.35, 0.07, 0.07], [0.412, 0.028, -0.22, 0.27, 0.065],
    [0.402, 0.02, 0.06, 0.36, 0.055], [0.434, 0.02, -0.37, -0.07, 0.06],
  ];
  // A few tiny distant birds near the sun: [x, y, phase].
  const BIRDS = [[-0.25, 0.262, 0.1], [-0.215, 0.285, 0.6], [-0.172, 0.248, 0.3], [-0.14, 0.272, 0.85], [0.012, 0.22, 0.45], [0.05, 0.248, 0.7], [-0.02, 0.19, 0.2]];

  // Colours. `swatch` adds a run of colours to INK and gives the index of the
  // first. Greys from charcoal to the palest mist, a touch warm like the
  // paper; the sun's warm light at eight strengths over each of twenty
  // greys; gold for the ribbon and its sparks; and two see-through colours,
  // the ribbon's glow and the mist thinning away at the end.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const css = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const greyOf = (L) => [L * 255 + 6 * L, L * 255, L * 255 - 5 * L];
  const NG = 40, G0 = 0.03, G1 = 0.9;
  const GREY = swatch(...Array.from({ length: NG }, (_, i) => css(greyOf(G0 + ((G1 - G0) * i) / (NG - 1)))));
  // Full warmth at each lightness: from the rust of a lit face in shadow, by
  // the pink of the clouds and the orange of the sun, to the cream of its disc.
  const SUNLIT = [[0.36, 128, 82, 62], [0.5, 168, 112, 88], [0.6, 205, 138, 112], [0.7, 235, 160, 130], [0.78, 250, 182, 145], [0.85, 253, 203, 162], [0.92, 250, 226, 186], [1, 255, 246, 222]];
  const sunlitOf = (L) => {
    let i = 0;
    while (i < SUNLIT.length - 2 && L > SUNLIT[i + 1][0]) i++;
    const a = SUNLIT[i], b = SUNLIT[i + 1], k = clamp01((L - a[0]) / (b[0] - a[0]));
    return [1, 2, 3].map((j) => lerp(a[j], b[j], k));
  };
  const NWL = 20, W0 = 0.36, W1 = 0.98, NWT = 8;
  const WARM = swatch(...Array.from({ length: NWL * NWT }, (_, i) => {
    const L = W0 + ((W1 - W0) * Math.floor(i / NWT)) / (NWL - 1), w = ((i % NWT) + 1) / NWT, g = greyOf(L), s = sunlitOf(L);
    return css(g.map((v, j) => lerp(v, s[j], w)));
  }));
  const GOLD = swatch('#7a4a18', '#9a5e1e', '#b87426', '#d18c30', '#e4a43c', '#f1bb4e', '#f9cf68', '#fde08c', '#ffecb6', '#fff6dc'); // from an ember to white heat
  const GLOW = swatch(...Array.from({ length: 8 }, (_, i) => `rgba(255,176,62,${(0.06 + 0.055 * i).toFixed(3)})`)) - 1; // GLOW + 1 to GLOW + 8
  const MIST_L = 0.655; // the lightness of the mist at the edges
  const VEIL = swatch(...Array.from({ length: 8 }, (_, i) => `rgba(${greyOf(MIST_L).map(Math.round).join(',')},${((i + 1) / 9).toFixed(3)})`)) - 1; // VEIL + 1 (faintest) to VEIL + 8

  // The colour of lightness L and warmth W, dithered by a threshold d (0 to 1).
  function tone(L, W, d) {
    if (W > 0.02) {
      const w = Math.floor(W * NWT + ((d * 7.31 + 0.43) % 1));
      if (w > 0) {
        const l = Math.floor(((L - W0) / (W1 - W0)) * (NWL - 1) + d);
        return WARM + (l < 0 ? 0 : l >= NWL ? NWL - 1 : l) * NWT + (w > NWT ? NWT : w) - 1;
      }
    }
    const g = Math.floor(((L - G0) / (G1 - G0)) * (NG - 1) + d);
    return GREY + (g < 0 ? 0 : g >= NG ? NG - 1 : g);
  }

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, STAR, PLUS, WAVE, CARET, VEE, QUOTE, COLON, BANG, SEMI, EQ, OPEN, SHUT] = code("|/\\_-'`,.*+~^v\":!;=()");
  // What a texel of a layer is, for the characters drawn on it.
  const ROCK = 1, LEDGE = 2, LEAF = 3, BARK = 4, NEEDLE = 5, ROBE = 6, HAIR = 7, LIT = 8, DIM = 9, SLOPE = 10, PINE = 11, WATER = 12, GLEAM = 13, CLOUD = 14, CREST = 15;

  // A polyline of [x, y] points read as a function: the y where it crosses x
  // (a = 0), or the x where it crosses y (a = 1). Level beyond its ends.
  function across(pts, v, a) {
    const b = 1 - a, n = pts.length, up = pts[n - 1][a] > pts[0][a];
    if (up ? v <= pts[0][a] : v >= pts[0][a]) return pts[0][b];
    for (let i = 1; i < n; i++) {
      const p = pts[i - 1], q = pts[i];
      if (up ? v <= q[a] : v >= q[a]) return lerp(p[b], q[b], (v - p[a]) / (q[a] - p[a]));
    }
    return pts[n - 1][b];
  }

  // A smooth curve through points: samples about `step` apart, and the index of each point among them.
  function spline(pts, step) {
    const xs = [], ys = [], at = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      at.push(xs.length);
      for (let j = 0; j < n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t;
        for (const [k, out] of [[0, xs], [1, ys]]) out.push(0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3));
      }
    }
    at.push(xs.length);
    xs.push(pts[pts.length - 1][0]); ys.push(pts[pts.length - 1][1]);
    return { xs, ys, at };
  }

  // The ribbon at rest: points a fraction of a cell apart, how far along it
  // each is (u, 0 at its foot to 1 at its top), and the way across it there.
  const RIB = (() => {
    const { xs, ys, at } = spline(RIBBON, 0.002), n = xs.length;
    const x = Float32Array.from(xs), y = Float32Array.from(ys), u = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
    for (let i = 1; i < n; i++) u[i] = u[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
    const total = u[n - 1];
    for (let i = 0; i < n; i++) {
      u[i] /= total;
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1;
      nx[i] = -dy / l; ny[i] = dx / l;
    }
    let cut = n - 1;
    while (cut > 0 && y[cut] < CUT) cut--;
    return { n, x, y, u, nx, ny, behind: [u[at[BEHIND[0]]], u[at[BEHIND[1]]]], cut: u[cut] };
  })();
  const pointAt = (u) => { let i = 0; while (i < RIB.n - 1 && RIB.u[i] < u) i++; return i; }; // the ribbon's point nearest u along it
  // How many pulses have set off by story time s, worked out once in steps of a hundredth of a second.
  const PHASE = new Float32Array(Math.ceil(T.end * 100) + 2);
  for (let i = 1; i < PHASE.length; i++) PHASE[i] = PHASE[i - 1] + rate((i - 0.5) / 100) / 100;
  const phaseAt = (s) => { const k = Math.max(0, Math.min(PHASE.length - 1.001, s * 100)), i = k | 0; return lerp(PHASE[i], PHASE[i + 1], k - i); };
  // How far up the ribbon still holds together: all of it, until its top
  // end comes apart from the tip down, between T.peak and a little before T.loose.
  const UNDO = 1.15;
  const holds = (s) => 1 - (1 - RIB.cut) * clamp01((s - T.peak) / UNDO);
  const LEAD = 0.4; // story seconds a spark, once let go, takes to run most of its way back down the ribbon

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const H2 = rows * 2, N = cols * H2, cells = cols * rows;
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), wash = new Uint8Array(cells), paint = new Uint8Array(N);
    // The painting fills the height, with a little more sky above and cloud
    // below, or on a tall screen the width; a wider screen sees more of the world to the sides.
    const FH = Math.max(6, Math.min(H2 * 0.9, (cols * 2.85) / aspect)); // half rows to a painting height
    const FW = (FH * aspect) / 2; // columns to a painting height
    const X = Float32Array.from({ length: cols }, (_, c) => (c + 0.5 - cols / 2) / FW); // where each column is in the painting, before the push
    const Y = Float32Array.from({ length: H2 }, (_, h) => 0.5 + (h + 0.5 - rows) / FH); // and each half row
    const xHalf = cols / 2 / FW, yTop = 0.5 - rows / FH, yBot = 0.5 + rows / FH; // how far the screen reaches, before the push
    const colOf = (x, k) => cols / 2 + (FOCUS[0] + (x - FOCUS[0]) * k) * FW; // where a point of a layer grown k times lands: a column
    const rowOf = (y, k) => (rows + (FOCUS[1] - 0.5 + (y - FOCUS[1]) * k) * FH) / 2; // and a row
    const fx0 = colOf(FOCUS[0], 1), fy0 = rowOf(FOCUS[1], 1) * 2; // the point the camera comes toward, on the screen: a column and a half row
    // How near the edge of the screen each half cell is, 0 at that point and 1
    // at the middle of each side, a little more in the corners.
    const edge = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const u = (c + 0.5 - fx0) / (c + 0.5 < fx0 ? fx0 : cols - fx0), v = (h + 0.5 - fy0) / (h + 0.5 < fy0 ? fy0 : H2 - fy0);
      edge[p] = Math.sqrt(Math.sqrt(u * u * u * u + v * v * v * v));
    }
    // Each kind of detail draws on its own stream of chance, so a bigger
    // screen, which needs more of the world, changes nothing in the middle.
    const chance = (k) => { const r = mulberry32(seed * 7919 + k); return (a, b) => a + (b - a) * r(); };

    // A soft texture that repeats, for cloud and mist: TS texels square, read smoothly between them.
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
    // The grain of the brush: a fixed threshold in each half cell to dither by.
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const thr = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) thr[p] = ((BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16 + 0.5 * hash(c, h + 7)) % 1;

    // The sky: paper, washed a little darker toward the top, the sun and the
    // warm light round it, too far off to grow as the camera comes on. `disc`
    // is how much of each half cell the small bright disc covers, and `sunny`
    // how near the sun it is.
    const skyL = new Float32Array(N), skyW = new Float32Array(N), disc = new Float32Array(N), sunny = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = X[c], y = Y[h], d = Math.hypot(x - SUN[0], y - SUN[1]), out = Math.max(0, d - SUN[2]);
      let L = 0.645 + 0.06 * Math.exp(-out / 0.06) - 0.07 * smooth(0.3, -0.25, y) + 0.014 * (noise(x * 70 + 9, y * 70) - 0.5) + 0.012 * (noise(x * 9, y * 9 + 4) - 0.5) + 0.03 * (noise(x * 2.2 + 5, y * 2.6 + 3) - 0.5);
      let W = 0.62 * Math.exp(-out / 0.045) + 0.12 * Math.exp(-out / 0.25);
      const inSun = clamp01((SUN[2] - d) * FH + 0.5); // the disc, paler toward its foot
      if (inSun > 0) { L = lerp(L, 0.74 + 0.12 * clamp01((y - SUN[1] + SUN[2]) / (2 * SUN[2])), inSun); W = lerp(W, 1, inSun); }
      skyL[p] = L; skyW[p] = W;
      sunny[p] = Math.exp(-out / 0.05);
      disc[p] = clamp01((DISC[2] - Math.hypot(x - DISC[0], y - DISC[1])) * FH + 0.5);
    }

    // A painted layer: lightness and warmth, each multiplied by how much the
    // layer covers there, the cover itself, and what it is, at `res` texels to
    // a painting height over [x0, x1] x [y0, y1].
    function layer(x0, y0, x1, y1, res) {
      const w = Math.ceil((x1 - x0) * res) + 3, h = Math.ceil((y1 - y0) * res) + 3;
      return { x0: x0 - 1 / res, y0: y0 - 1 / res, res, w, h, L: new Float32Array(w * h), W: new Float32Array(w * h), A: new Float32Array(w * h), M: new Uint8Array(w * h) };
    }
    // Lay colour over the texels of a layer inside a box: f(x, y) gives the
    // cover there and sets `put` to the lightness, warmth and kind.
    const put = [0, 0, 0];
    function stamp(Ly, x0, y0, x1, y1, f) {
      const i0 = Math.max(0, Math.floor((x0 - Ly.x0) * Ly.res)), i1 = Math.min(Ly.w - 1, Math.ceil((x1 - Ly.x0) * Ly.res));
      const j0 = Math.max(0, Math.floor((y0 - Ly.y0) * Ly.res)), j1 = Math.min(Ly.h - 1, Math.ceil((y1 - Ly.y0) * Ly.res));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const a = f(Ly.x0 + (i + 0.5) / Ly.res, Ly.y0 + (j + 0.5) / Ly.res);
        if (a <= 0) continue;
        const k = j * Ly.w + i, b = 1 - a;
        Ly.L[k] = Ly.L[k] * b + put[0] * a; Ly.W[k] = Ly.W[k] * b + put[1] * a; Ly.A[k] = Ly.A[k] * b + a;
        if (a > 0.5) Ly.M[k] = put[2];
      }
    }
    // What a layer is at a point (the kind of the nearest texel, where it covers it), and its colour there.
    const texel = (Ly, x, y) => {
      const i = Math.floor((x - Ly.x0) * Ly.res), j = Math.floor((y - Ly.y0) * Ly.res);
      return i < 0 || j < 0 || i >= Ly.w || j >= Ly.h ? -1 : j * Ly.w + i;
    };
    const kindAt = (Ly, x, y) => { const k = texel(Ly, x, y); return k < 0 || Ly.A[k] < 0.9 ? 0 : Ly.M[k]; };
    const valueAt = (Ly, x, y) => { const k = texel(Ly, x, y), a = k < 0 ? 0 : Ly.A[k]; return a > 0 ? [Ly.L[k] / a, Ly.W[k] / a] : [0, 0]; };

    // ---- The clouds: bands of billows lit from above, warm and bright near
    // the sun and greyer away from it. The painting's own bands lie across and
    // under the sun; more run along the horizon to either side, banks of two
    // or three rows stand higher up the sky, and long thin streaks cross it.
    // They drift right, so the layer runs on past the left of the screen.
    const CL = layer(-xHalf - DRIFT * LENGTH - 0.05, yTop - 0.03, xHalf + 0.05, 0.47, FH * 1.25);
    {
      const bands = CLOUDS.map((b) => [...b, 0.13]), streaks = []; // each band: [foot, tall, from, to, wide, how grey its foot gets]
      for (const dir of [-1, 1]) { // each side on its own streams of chance, outward from the middle
        let R = chance(dir < 0 ? 11 : 12);
        for (let x = dir * 0.42; Math.abs(x) < xHalf + 0.15; x += dir * R(0.12, 0.26)) {
          const w = R(0.1, 0.24);
          bands.push([R(0.37, 0.44), R(0.01, 0.02), dir < 0 ? x - w : x, dir < 0 ? x : x + w, R(0.05, 0.07), 0.16]);
        }
        R = chance(dir < 0 ? 13 : 14);
        for (let x = dir * R(0.34, 0.46); Math.abs(x) < xHalf + 0.35; x += dir * R(0.38, 0.6)) {
          const foot = R(Math.max(yTop + 0.12, -0.15), 0.25), wide = R(0.05, 0.09), rowsOf = R(0, 1) < 0.4 ? 2 : 3;
          if (Math.abs(x - SUN[0]) < 0.26 && foot > 0.12) continue; // never over the sun
          let w = R(0.07, 0.13);
          for (let k = 0; k < rowsOf; k++, w *= R(1.3, 1.6)) bands.push([foot + 0.05 * k, R(0.045, 0.075) * (k ? 0.8 : 1), x - w + R(-0.04, 0.04), x + w + R(-0.04, 0.04), wide, 0.24]);
        }
        R = chance(dir < 0 ? 15 : 16);
        for (let x = dir * R(0.1, 0.3); Math.abs(x) < xHalf + 0.35; x += dir * R(0.25, 0.5)) {
          const y = R(Math.max(yTop + 0.03, -0.25), 0.3), w = R(0.12, 0.3);
          if (Math.abs(x - SUN[0]) > w + 0.1 || y < 0.18) streaks.push([x, y, w, R(0.009, 0.016)]); // never across the sun
        }
      }
      bands.sort((a, b) => a[0] - b[0]); // the lower ones, nearer, in front
      const lightOf = (x, y, dn, grey) => { // a cloud's lightness and warmth: lit at the top, greyer down to its foot
        const near = Math.exp(-Math.hypot(x - SUN[0], (y - SUN[1]) * 1.4) / 0.15), away = smooth(0.25, 0.8, Math.abs(x - SUN[0]) + 0.6 * Math.max(0, SUN[1] - 0.05 - y));
        put[0] = 0.75 + 0.08 * near - grey * dn; put[1] = (0.5 + 0.48 * near) * (1 - 0.45 * dn) * (1 - 0.85 * away); put[2] = CLOUD;
      };
      for (const [x0, y0, w, th] of streaks) {
        stamp(CL, x0 - w, y0 - th - 0.02, x0 + w, y0 + th + 0.02, (x, y) => {
          const u = (x - x0) / w, mid = y0 + 0.012 * (noise(x * 7, y0 * 40) - 0.5), half = th * Math.sqrt(Math.max(0, 1 - u * u)) * (0.6 + 0.8 * noise(x * 20, y0 * 30));
          if (half <= 0) return 0;
          lightOf(x, y, clamp01((y - mid) / half + 0.4), 0.16);
          return 0.9 * clamp01((half - Math.abs(y - mid)) * CL.res + 0.5);
        });
      }
      for (const [b, [foot, tall, from, to, wide, grey]] of bands.entries()) {
        stamp(CL, from - 0.04, foot - tall * 1.1, to + 0.04, foot + 0.004, (x, y) => {
          const k = (x - from) / wide + b * 0.37, i = Math.floor(k), f = k - i;
          const top = foot - tall * (0.3 + 0.7 * (0.55 + 0.45 * hash(i, b + 40)) * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)));
          if (y < top - 1 / CL.res) return 0;
          const ends = smooth(from - 0.04, from + 0.03, x) * (1 - smooth(to - 0.03, to + 0.04, x));
          lightOf(x, y, clamp01((y - top) / Math.max(1e-4, foot - top)), grey); // 0 at the lit top of a billow, 1 at the foot of the band
          return clamp01((y - top) * CL.res + 0.5) * (1 - smooth(foot - 0.003, foot + 0.003, y)) * ends * 0.95;
        });
      }
    }

    // A small pine, narrow and layered, `tall` high from its foot, dark (L) against what it stands on.
    const conifer = (Ly, x, foot, tall, L) => {
      const w = tall * 0.3;
      stamp(Ly, x - w, foot - tall, x + w, foot + 0.004, (px, py) => {
        const up = (foot - py) / tall;
        if (up < -0.2 || up > 1) return 0;
        const half = Math.max(0.0015, w * (1 - up) * (0.7 + 0.3 * Math.abs(Math.sin(up * 10))));
        put[0] = L; put[1] = 0; put[2] = PINE;
        return clamp01((half - Math.abs(px - x)) * Ly.res + 0.5);
      });
    };
    // A crest the painting gives, run on past its side (dir) from `from` to
    // beyond the edge of the screen through points `step` apart at heights
    // between lo and hi, on its own stream of chance.
    const runOn = (pts, dir, from, lo, hi, step0, step1, k) => {
      const R = chance(k), out = pts.filter(([x]) => (dir < 0 ? x >= from : x <= from));
      for (let x = from; Math.abs(x) < xHalf + 0.1; ) {
        x += dir * R(step0, step1);
        const p = [x, R(lo, hi)];
        if (dir < 0) out.unshift(p); else out.push(p);
      }
      return out;
    };

    // ---- The land, farthest first: a pale range of peaks far off behind
    // everything; sharp far peaks, the tallest under the sun, lit warm on the
    // flanks turned to it and cut by gullies running down from their summits,
    // each fading into the mist below, the painting's own in the middle and
    // more as strong to either side; the dark mountain on the left and a far
    // ridge on the right, rocky and streaked; the banks of the valley, and a
    // lower ridge right of the cliff; the pale river between the banks, with
    // a streak of the sun's light in it. Small pines stand in groups on the
    // mountain, the ridges and the banks, with gaps between.
    const LD = layer(-xHalf - 0.03, 0.3, xHalf + 0.03, yBot + 0.02, FH * 1.15);
    {
      // [x of the summit, its height, the slopes of its flanks, how strongly it shows, how far off (2 for the pale range)]
      const peaks = PEAKS.map((p) => [...p, 1, 1]);
      for (const dir of [-1, 1]) {
        let R = chance(dir < 0 ? 21 : 22);
        for (let x = dir * R(0.44, 0.52); Math.abs(x) < xHalf + 0.2; x += dir * R(0.2, 0.4)) { // massifs: a main peak with lesser ones on its shoulders
          const top = R(0.35, 0.45), strength = R(0.72, 1);
          peaks.push([x, top, R(0.85, 1.3), R(0.85, 1.3), strength, 1]);
          for (let n = Math.floor(R(1, 4)); n > 0; n--) peaks.push([x + R(-1, 1) * R(0.04, 0.12), top + R(0.025, 0.08), R(0.8, 1.3), R(0.8, 1.3), strength * R(0.85, 1), 1]);
        }
        R = chance(dir < 0 ? 23 : 24);
        for (let x = dir * R(0, 0.05); Math.abs(x) < xHalf + 0.15; x += dir * R(0.035, 0.09)) peaks.push([x, R(0.4, 0.47), R(0.5, 0.9), R(0.5, 0.9), R(0.3, 0.45), 2]);
      }
      peaks.sort((a, b) => b[5] - a[5] || a[1] - b[1]); // the pale range first, then the higher the summit, the farther off
      const crest = (pts, j) => (x) => (x < pts[0][0] || x > pts[pts.length - 1][0] ? Infinity : across(pts, x, 0) + 0.03 * (noise(x * 25, j) - 0.5) + 0.012 * (noise(x * 80, j + 1) - 0.5));
      const mount = crest(runOn(MOUNT, -1, -0.46, 0.49, 0.6, 0.07, 0.16, 25), 11), bankL = crest(runOn(BANK_L, -1, -0.56, 0.64, 0.74, 0.08, 0.18, 26), 13);
      const bankR = crest(BANK_R, 15), farR = crest(runOn(FAR_R, 1, 0.55, 0.53, 0.6, 0.08, 0.17, 27), 17), ridgeR = crest(runOn([[0.27, 0.72]], 1, 0.27, 0.64, 0.75, 0.06, 0.15, 28), 19);
      // The outlines depend only on x: work each out once for every column of texels.
      const column = (f) => Float32Array.from({ length: LD.w }, (_, i) => f(LD.x0 + (i + 0.5) / LD.res));
      const tops = peaks.map(([px, py, sl, sr]) => column((x) => py + Math.abs(x - px) * (x < px ? sl : sr) + 0.005 * (noise(x * 90, py * 40) - 0.5) + 0.0025 * (noise(x * 300, py * 60) - 0.5)));
      const [farTop, mountTop, bankLTop, bankRTop, ridgeRTop] = [farR, mount, bankL, bankR, ridgeR].map(column);
      const fadeOf = (peak) => (peak[5] > 1 ? 0.13 : 0.22); // how far below its summit a peak has faded into the mist
      const showing = Array.from({ length: LD.w }, (_, i) => peaks.map((_, k) => k).filter((k) => tops[k][i] < peaks[k][1] + fadeOf(peaks[k]))); // the peaks seen at all in each column, farthest first
      stamp(LD, -xHalf - 0.03, 0.3, xHalf + 0.03, yBot + 0.02, (x, y) => {
        let L = 0, W = 0, a = 0, m = 0;
        const over = (b, l, w, kind) => { if (b <= 0) return; L = L * (1 - b) + l * b; W = W * (1 - b) + w * b; a = a * (1 - b) + b; if (b > 0.5) m = kind; };
        const i = Math.round((x - LD.x0) * LD.res - 0.5); // the column of texels
        for (const k of showing[i]) {
          const top = tops[k][i], peak = peaks[k], fades = fadeOf(peak);
          if (y < top - 1 / LD.res || y > peak[1] + fades) continue; // above it, or below where it has faded into the mist
          const [px, py, , , far] = peak;
          const dx = x - px, drop = y - py, lit = (SUN[0] - px) * dx > 0; // the flank toward the sun
          const gully = noise(Math.atan2(dx, drop + 0.015) * 11 + px * 50, drop * 7) - 0.5; // ridges and gullies fanning down from the summit
          const rim = 1 - smooth(0, 0.007, y - top);
          const l = lit ? 0.79 - 0.1 * smooth(0, 0.15, drop) + 0.12 * gully - 0.02 * rim : 0.5 + 0.07 * smooth(0, 0.15, drop) + 0.07 * gully - 0.1 * rim;
          const w = lit ? (0.4 * Math.exp(-Math.abs(px - SUN[0]) / 0.7) + 0.55 * Math.exp(-Math.hypot(x - SUN[0], y - SUN[1]) / 0.13)) * (1 - smooth(0.02, 0.17, drop)) * smooth(-0.2, 0.05, gully) : 0;
          const b = clamp01((y - top) * LD.res + 0.5) * (1 - smooth(fades * 0.4, fades, drop)) * Math.min(1, 0.6 + far);
          over(b, lerp(0.64, l, far), w * far, lit ? LIT : DIM);
        }
        // the mountain, the ridges and the banks: ink at their crests, warm
        // where the light catches them, streaked, and paling into the mist below
        const ground = (t, L0, L1, deep, warm, fade) => {
          if (y < t - 1 / LD.res || fade <= 0) return;
          const d = y - t, b = clamp01(d * LD.res + 0.5) * fade * (1 - 0.75 * smooth(0.04, deep, d));
          const streak = noise(x * 70 + 4 * noise(y * 14, 3), y * 8) - 0.5;
          const l = L0 + (L1 - L0) * smooth(0, 0.1, d) + 0.12 * streak - 0.08 * (1 - smooth(0, 0.007, d));
          over(b, lerp(0.64, l, fade), warm * fade * (1 - smooth(0.002, 0.03, d)) * smooth(-0.1, 0.15, streak), SLOPE);
        };
        ground(farTop[i], 0.44, 0.56, 0.12, 0.12, 0.85 * smooth(0.28, 0.4, x));
        ground(mountTop[i], 0.34, 0.5, 0.2, 0.32, 1);
        ground(ridgeRTop[i], 0.3, 0.46, 0.22, 0.15, smooth(0.27, 0.34, x));
        const rx = across(RIVER, y, 1), rw = across(RIVER_W, y, 1);
        if (x < rx) ground(bankLTop[i], 0.28, 0.45, 0.26, 0.25, 1); else ground(bankRTop[i], 0.3, 0.46, 0.26, 0, 1);
        if (y > 0.64) {
          const b = clamp01((rw - Math.abs(x - rx)) * LD.res + 0.5) * smooth(0.64, 0.69, y);
          const streak = Math.abs(x - rx + 0.002) < 0.003 + 0.007 * smooth(0.72, 0.95, y) && noise(y * 120, 7) > 0.35;
          over(b, streak ? 0.8 : 0.73 + 0.03 * (noise(x * 80, y * 30) - 0.5), streak ? 0.9 * smooth(0.68, 0.76, y) : 0.08, streak ? GLEAM : WATER);
        }
        if (a <= 0) return 0;
        put[0] = L / a; put[1] = W / a; put[2] = m;
        return a;
      });
      // Small pines in groups along the crests, outward from the middle,
      // with gaps between the groups out past the sides of the painting.
      for (const [line, from, to, k, size, L] of [[mount, -0.1, -xHalf - 0.05, 41, 1, 0.2], [bankL, -0.18, -xHalf - 0.05, 42, 1, 0.2], [bankR, -0.01, -0.13, 43, 1, 0.2], [ridgeR, 0.34, xHalf + 0.05, 44, 1, 0.2], [farR, 0.4, xHalf + 0.05, 45, 0.7, 0.34]]) {
        const R = chance(k), dir = Math.sign(to - from);
        for (let x = from + dir * R(0, 0.03); dir * (to - x) > 0; x += dir * R(0.035, 0.08)) {
          if (Math.abs(x) > 0.45 && R(0, 1) < 0.35) continue;
          for (let n = Math.floor(R(1, 4.5)); n > 0; n--) {
            const px = x + R(-0.014, 0.014), foot = line(px) + (R(0, 1) < 0.5 ? R(0.003, 0.01) : R(0.012, 0.05));
            if (foot < 0.97) conifer(LD, px, foot, R(0.022, 0.04) * size, L);
          }
        }
      }
    }

    // ---- The middle distance: pillars of rock standing out of the cloud on
    // either side of the painting, split by cracks and streaked down their
    // faces, their tops and the edges turned to the sun lit (warm only near
    // it), with small pines on their tops and shrubs on their ledges. The
    // farther are paler, and each rank of them is veiled in mist below the
    // nearer one, so that they stand one behind another.
    const MG = layer(-xHalf - 0.05, 0.34, xHalf + 0.05, yBot + 0.02, FH * 1.6);
    {
      const pillars = [];
      for (const dir of [-1, 1]) { // clusters of a few spires grown together at their feet, with open cloud between the clusters
        const R = chance(dir < 0 ? 31 : 32);
        for (let x = dir * R(0.52, 0.66); Math.abs(x) - 0.2 < xHalf; x += dir * R(0.38, 0.62)) {
          const far = R(0, 1), spread = R(0.05, 0.14), top = R(0.4, 0.56);
          pillars.push({ halo: true, x, top, spread, far: far + 0.2 });
          for (let n = Math.floor(R(2, 5)); n > 0; n--) {
            const u = R(-1, 1), P = { x: x + u * spread, top: top + 0.1 * u * u + R(0, 0.05), half: R(0.024, 0.05), far: clamp01(far + R(-0.12, 0.12)), lean: R(-0.06, 0.06), salt: Math.floor(R(1, 999)), pines: [], shrubs: [] };
            for (let k = Math.floor(R(1, 4)); k > 0; k--) P.pines.push([R(-0.75, 0.75), R(0.026, 0.05)]);
            for (let k = Math.floor(R(1, 5)); k > 0; k--) P.shrubs.push([R(0, 1) < 0.5 ? -1 : 1, R(0.04, 0.3), R(0.006, 0.012)]);
            pillars.push(P);
          }
        }
      }
      pillars.sort((a, b) => b.far - a.far); // the farthest first
      const veil = (level) => stamp(MG, -xHalf - 0.05, 0.6, xHalf + 0.05, yBot + 0.02, (x, y) => { // mist over the feet of the ranks behind
        put[0] = 0.72; put[1] = 0; put[2] = 0;
        return 0.3 * smooth(0.66, 0.86, y + 0.06 * (noise(x * 6 + level * 9, y * 3) - 0.5)) * smooth(0.36, 0.48, Math.abs(x));
      });
      let rank = 1;
      for (const { halo, x: px, top, half, spread, far, lean, salt, pines, shrubs } of pillars) {
        while (far < rank - 0.34) veil((rank -= 0.34));
        if (halo) { // mist behind a cluster, so that it stands clear of the ridges behind it
          stamp(MG, px - spread - 0.2, top - 0.08, px + spread + 0.2, top + 0.35, (x, y) => {
            put[0] = 0.75; put[1] = 0; put[2] = 0;
            return 0.75 * smooth(spread + 0.2, spread * 0.5, Math.abs(x - px)) * smooth(top - 0.08, top + 0.02, y) * (1 - smooth(top + 0.2, top + 0.35, y)) * (0.7 + 0.6 * (noise(x * 18, y * 9) - 0.5));
          });
          continue;
        }
        const base = lerp(0.17, 0.38, far), toward = Math.sign(SUN[0] - px), warm = 0.5 * Math.exp(-Math.abs(px - SUN[0]) / 0.6);
        const mid = (y) => px + lean * (y - top), wide = (y, s) => half * (1 + 1.6 * smooth(top, top + 0.4, y)) * (0.8 + 0.4 * noise(y * 26 + salt, s));
        const crown = (x) => top + 0.25 * half * ((x - px) / half) ** 2 + 0.005 * (noise(x * 140, salt) - 0.5);
        const reach = half * 2.2 + Math.abs(lean) * (yBot - top);
        stamp(MG, px - reach, top - 0.02, px + reach, yBot + 0.02, (x, y) => {
          const c = mid(y), l = c - wide(y, 1), r = c + wide(y, 2), lip = y - crown(x), e = Math.min(x - l, r - x, lip);
          if (e < -1 / MG.res) return 0;
          const sun = toward < 0 ? (r - x) / (r - l) : (x - l) / (r - l); // 1 at the edge toward the sun
          const streak = noise(x * 110 + 4 * noise(y * 9, salt), y * 6 + salt) - 0.5, crack = 1 - smooth(0.015, 0.05, Math.abs(noise(x * 70 + salt, y * 2.5) - 0.5));
          const shine = smooth(0.6, 0.95, sun) * (1 - smooth(0, 0.2, lip));
          put[0] = base + 0.26 * shine + 0.1 * streak - 0.08 * crack + 0.16 * (1 - smooth(0, 0.008, lip)) + 0.16 * smooth(top + 0.2, top + 0.55, y);
          put[1] = warm * shine; put[2] = lip < 0.007 ? LEDGE : ROCK;
          return clamp01(e * MG.res + 0.5);
        });
        for (const [u, tall] of pines) { const x = px + u * half; conifer(MG, x, crown(x) + 0.004, tall * (1.15 - 0.35 * far), base - 0.14); }
        for (const [side, down, r] of shrubs) {
          const y = top + down, x = mid(y) + side * wide(y, side < 0 ? 1 : 2);
          stamp(MG, x - r * 1.6, y - r * 1.3, x + r * 1.6, y + r * 1.3, (sx, sy) => {
            put[0] = base - 0.1 + 0.06 * (noise(sx * 200, sy * 90) - 0.5); put[1] = 0; put[2] = LEAF;
            return clamp01((1 - Math.hypot((sx - x) / (r * 1.4), (sy - y) / r) - 0.4 * (noise(sx * 150, sy * 150) - 0.5)) * r * MG.res);
          });
        }
      }
    }

    // ---- Below: a sea of cloud, rank on rank of billows along lines that
    // rise and fall, each rank nearer, lower and bigger than the one behind.
    // A rank's crest is big rounded caps with smaller ones heaped on them; it
    // is white along the crest (a little warm toward the sun) and greys going
    // down toward the crest of the rank in front, so that every crest shows.
    // Above the foot of the painting each rank ends in a rounded cap short of
    // the river's valley, the nearer ranks reaching nearer the river, and goes
    // on behind the cliff. It drifts slowly right.
    const SE = layer(-xHalf - SEA_DRIFT * LENGTH - 0.1, 0.66, xHalf + 0.1, yBot + 0.02, FH * 1.2);
    {
      const x0 = SE.x0, x1 = SE.x0 + SE.w / SE.res, big = new Float32Array(SE.w), cap = new Float32Array(SE.w);
      const heap = (to, at, w, tall, on) => { // a rounded cap `tall` high and w either side of `at`, standing on the profile `on` there
        const base = on ? on[Math.min(SE.w - 1, Math.max(0, Math.floor((at - x0) * SE.res)))] * 0.92 : 0;
        for (let i = Math.max(0, Math.floor((at - w - x0) * SE.res)); i <= Math.min(SE.w - 1, Math.ceil((at + w - x0) * SE.res)); i++) {
          const q = (x0 + (i + 0.5) / SE.res - at) / w;
          if (q > -1 && q < 1) to[i] = Math.max(to[i], base + tall * Math.sqrt(1 - q * q));
        }
      };
      for (let rank = 0, line = 0.74, gap = 0.042; line - 2 * gap < yBot + 0.02; rank++, line += gap, gap *= 1.32) {
        big.fill(0); // how high the caps stand over the rank's line, in each column of texels
        for (const dir of [-1, 1]) { // outward from the middle, each side on its own stream of chance
          const R = chance(60 + rank * 2 + (dir > 0));
          for (let x = dir * R(0, gap); dir < 0 ? x > x0 - gap : x < x1 + gap; x += dir * gap * R(0.9, 1.7)) heap(big, x, gap * R(0.55, 1.05), gap * R(0.3, 0.75), null);
        }
        cap.set(big);
        for (const dir of [-1, 1]) {
          const R = chance(90 + rank * 2 + (dir > 0));
          for (let x = dir * R(0, gap); dir < 0 ? x > x0 - gap : x < x1 + gap; x += dir * gap * R(0.25, 0.55)) heap(cap, x, gap * R(0.14, 0.3), gap * R(0.1, 0.26), big);
        }
        const end = -0.42 + 0.045 * rank, gone = line < 1.06; // where the rank stops short of the valley, and whether it does
        stamp(SE, x0, line - 2 * gap - 0.03, x1, yBot + 0.02, (x, y) => {
          const i = Math.min(SE.w - 1, Math.max(0, Math.floor((x - x0) * SE.res)));
          const away = gone ? smooth(end - 0.07, end, x) * (1 - smooth(0.0, 0.07, x)) : 0; // 1 in the gap: the cap drops away to the rank's foot
          if (gone && x > end && x < 0) return 0;
          const crest = line + (rank ? 0.04 : 0.08) * (noise(x * 2.4 + rank * 7.3, rank + seed * 3) - 0.5) - cap[i] * (1 - away) + gap * 0.8 * away, d = y - crest;
          if (d < -1 / SE.res) return 0;
          const shade = smooth(0, gap * 1.1, d) ** 1.3;
          put[0] = 0.86 - 0.24 * shade + 0.025 * (noise(x * 45, y * 45) - 0.5); put[1] = 0.45 * Math.exp(-Math.abs(x - SUN[0]) / 0.4) * (1 - smooth(0, 0.3, shade)); put[2] = shade < 0.12 ? CREST : CLOUD;
          return clamp01(d * SE.res + 0.5);
        });
      }
    }

    // ---- The cliff and its pine, on the nearest layer (the figure sitting
    // on the cliff is drawn over it each frame, further down), with rocks in
    // the near corners of a wide screen.
    const SB = layer(Math.min(-0.08, -xHalf - 0.07), 0.08, Math.max(0.36, xHalf + 0.07), Math.max(1.02, yBot + 0.02), FH * 1.6);
    {
      const R = chance(3);
      const faceX = (y) => across(FACE, y, 1) + 0.014 * (noise(y * 30, 3) - 0.5) + 0.005 * (noise(y * 90, 4) - 0.5);
      const sideX = (y) => across(SIDE, y, 1) + 0.01 * (noise(y * 40, 5) - 0.5);
      const topY = (x) => TOP + 0.003 * (noise(x * 80, 6) - 0.5);
      // the rock: dark, split by cracks into tall blocks, the faces of some
      // turned to the light, most of them on the side toward the sun; its
      // left edge and its flat top catch the light, and it pales into the
      // mist at its foot
      stamp(SB, -0.03, TOP - 0.01, 0.33, 1.0, (x, y) => {
        const f = faceX(y), s = sideX(y), e = Math.min(x - f, s - x, y - topY(x));
        if (e < -1 / SB.res) return 0;
        const lip = y - topY(x);
        if (lip < 0.014) { put[0] = 0.5 + 0.06 * (noise(x * 120, 9) - 0.5) - 0.26 * smooth(0.007, 0.014, lip); put[1] = 0; put[2] = LEDGE; }
        else {
          const far = clamp01((x - f) / (s - f)), block = noise(x * 30 + 2 * noise(y * 6, 5), y * 4 + 3);
          const crack = 1 - smooth(0.012, 0.04, Math.abs(noise(x * 48 + 7, y * 3) - 0.5)), shelf = 1 - smooth(0.01, 0.03, Math.abs(noise(x * 6, y * 26 + 1) - 0.5));
          put[0] = 0.11 + 0.3 * smooth(0.36, 0.6, block) * (1 - 0.5 * far) + 0.22 * (1 - smooth(0, 0.025, x - f)) - 0.08 * crack + 0.06 * shelf * (1 - far) + 0.05 * (noise(x * 140, y * 40) - 0.5) + 0.22 * smooth(0.8, 0.97, y);
          put[1] = 0; put[2] = ROCK;
        }
        return clamp01(e * SB.res + 0.5) * (1 - smooth(0.9, 1.0, y));
      });
      // shrubs and vines down its far side, round the pine's foot and along the bottom
      const blobs = [];
      for (let y = 0.51; y < 0.93; y += R(0.012, 0.022)) blobs.push([sideX(y) - R(0, 0.03), y, R(0.012, 0.024)]);
      for (let i = 0; i < 9; i++) blobs.push([R(0.18, 0.27), R(0.49, 0.52), R(0.008, 0.016)]);
      for (let x = 0.02; x < 0.26; x += R(0.015, 0.03)) blobs.push([x, R(0.86, 0.94), R(0.012, 0.026)]);
      for (let i = 0; i < 7; i++) blobs.push([R(0.04, 0.2), R(0.6, 0.84), R(0.006, 0.012)]);
      // the rocks in the near corners, where the screen has room for them
      // beside the painting: dark and cracked, their rims lit and the slopes
      // turned to the sun paler, with shrubs along their tops and small pines
      const corner = (x0, x1, shape, k) => {
        const Rk = chance(k), pts = shape.map(([u, y]) => [lerp(x0, x1, u), y]);
        const topY = (x) => across(pts, x, 0) + 0.014 * (noise(x * 22, k) - 0.5) + 0.005 * (noise(x * 90, k + 1) - 0.5);
        stamp(SB, x0, Math.min(...shape.map(([, y]) => y)) - 0.02, x1, SB.y0 + SB.h / SB.res, (x, y) => {
          const lip = y - topY(x);
          if (lip < -1 / SB.res) return 0;
          const face = clamp01(Math.sign(SUN[0] - x) * (topY(x + 0.01) - topY(x - 0.01)) * 125); // how squarely its slope is turned to the sun
          const block = noise(x * 26 + 2 * noise(y * 6, k), y * 5 + k), crack = 1 - smooth(0.012, 0.04, Math.abs(noise(x * 40 + k, y * 3.5) - 0.5));
          if (lip < 0.01) { put[0] = 0.4 + 0.1 * face + 0.05 * (noise(x * 120, k) - 0.5) - 0.2 * smooth(0.005, 0.01, lip); put[2] = LEDGE; }
          else { put[0] = 0.13 + 0.25 * smooth(0.36, 0.62, block) + 0.14 * face * (1 - smooth(0.02, 0.12, lip)) - 0.07 * crack + 0.05 * (noise(x * 140, y * 40) - 0.5); put[2] = ROCK; }
          put[1] = 0;
          return clamp01(lip * SB.res + 0.5);
        });
        for (let x = x0 + Rk(0, 0.03); x < x1; x += Rk(0.02, 0.06)) if (topY(x) < 1.06) blobs.push([x, topY(x) + Rk(-0.004, 0.012), Rk(0.008, 0.02)]);
        for (let n = Math.floor(Rk(1, 4)); n > 0; n--) { const x = lerp(x0, x1, Rk(0.15, 0.75)); conifer(SB, x, topY(x) + 0.006, Rk(0.03, 0.055), 0.12); }
      };
      if (xHalf > 0.62) {
        corner(-xHalf - 0.07, -Math.max(0.56, xHalf - 0.42), [[0, 0.83], [0.3, 0.79], [0.55, 0.84], [0.8, 0.93], [1, 1.12]], 61);
        corner(Math.max(0.52, xHalf - 0.36), xHalf + 0.07, [[0, 1.12], [0.3, 0.9], [0.6, 0.8], [0.85, 0.81], [1, 0.85]], 62);
      }
      for (const [bx, by, r] of blobs) {
        const rx = r * 1.2, ry = r * 0.85, tone0 = R(0.14, 0.24);
        stamp(SB, bx - rx * 1.3, by - ry * 1.3, bx + rx * 1.3, by + ry * 1.3, (x, y) => {
          const d = Math.hypot((x - bx) / rx, (y - by) / ry) + 0.45 * (noise(x * 150, y * 150) - 0.5);
          put[0] = tone0 + 0.08 * (noise(x * 200, y * 90) - 0.5) - 0.05 * ((y - by) / ry); put[1] = 0; put[2] = LEAF;
          return clamp01((1 - d) * r * SB.res * 0.8);
        });
      }
      // the trunk and limbs: dark bark, lit on the side toward the sun
      const wood = (pts, w0, w1) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[i + 1], wa = lerp(w0, w1, i / (pts.length - 1)), wb = lerp(w0, w1, (i + 1) / (pts.length - 1));
          const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, reach = Math.max(wa, wb) / 2 + 0.004;
          stamp(SB, Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (x, y) => {
            const k = clamp01(((x - ax) * dx + (y - ay) * dy) / l2), ox = x - ax - dx * k, oy = y - ay - dy * k, half = lerp(wa, wb, k) / 2;
            const side = (ox * dy - oy * dx) / Math.sqrt(l2); // across the wood: negative is toward the sun
            put[0] = 0.16 + 0.14 * clamp01(-side / half) + 0.05 * (noise(x * 300 + y * 60, y * 40) - 0.5); put[1] = 0; put[2] = BARK;
            return clamp01((half - Math.hypot(ox, oy)) * SB.res + 0.5);
          });
        }
      };
      for (const [w, ...pts] of LIMBS) wood(pts, w, w * 0.35);
      for (let i = 0; i < TRUNK.length - 1; i++) wood([TRUNK[i], TRUNK[i + 1]], TRUNK[i][2], TRUNK[i + 1][2]);
      // the layers of needles: ragged and flat, tufted and frosted pale along their tops, dark beneath
      for (const [px, py, rx, ry] of PADS) {
        stamp(SB, px - rx * 1.25, py - ry * 1.6, px + rx * 1.25, py + ry * 1.5, (x, y) => {
          const dx = (x - px) / rx, dy = (y - py) / ry, d = Math.hypot(dx, dy * (dy > 0 ? 1.3 : 1)) + 0.45 * (noise(x * 70, y * 90) - 0.5) + 0.2 * (noise(x * 30, y * 30 + 3) - 0.5);
          const up = clamp01(0.5 - dy * 0.6), tuft = smooth(0.42, 0.72, noise(x * 120, y * 60 + 5));
          put[0] = 0.09 + 0.13 * up + 0.16 * tuft * up + 0.05 * (noise(x * 260, y * 200) - 0.5); put[1] = 0; put[2] = NEEDLE;
          return clamp01((1 - d) * ry * SB.res * 1.2);
        });
      }
    }

    // ---- The figure. It is only a few half cells across, so rather than
    // be read from the layer, blurred, it is drawn each frame straight from
    // its shapes (figureAt): each half cell takes the share of it that the
    // figure covers, firmed up so that its outline stays sharp.
    const fig = [0]; // the lightness of the figure where figureAt finds it
    const FALL = 0.022; // the shoulders slope down from the neck over this height
    const SHADE = TOP + 0.007; // the hem's shadow covers the lip of the cliff top under it
    // Inside a rounded box [x, y, half width, half height]: squarer than an
    // ellipse, so that a shape a few half cells across fills them evenly.
    const inBox = (x, y, [bx, by, rx, ry]) => { const u = Math.abs(x - bx) / rx, v = Math.abs(y - by) / ry; return u * u * u + v * v * v <= 1; };
    // What the figure is at a point of the painting (HAIR, ROBE, or 0 for
    // nothing), and its lightness there into fig. It faces the low sun, so
    // the side turned to us is in shade and the sun lights its edges: black
    // hair, a little lit on the sun's side; grey robes, well lighter than the
    // rock and darker than the mist, lit down the left of the back, along the
    // shoulders and on the knees, and in shade low on the hem.
    function figureAt(x, y) {
      if (y > SHADE) return 0;
      if (inBox(x, y, HEAD) || inBox(x, y, KNOT)) {
        fig[0] = 0.05 + 0.1 * clamp01((HEAD[0] - x) / HEAD[2] - 0.45);
        return HAIR;
      }
      const dx = x - TORSO[0], half = y < TORSO[1] || y > TORSO[2] ? -1 : y < TORSO[1] + FALL ? lerp(TORSO[3], TORSO[4], Math.sqrt((y - TORSO[1]) / FALL)) : lerp(TORSO[4], TORSO[5], (y - TORSO[1] - FALL) / (TORSO[2] - TORSO[1] - FALL));
      if (Math.abs(dx) <= half) { // the back, in shade
        const shoulder = TORSO[1] + FALL * clamp01((Math.abs(dx) - TORSO[3]) / (TORSO[4] - TORSO[3])) ** 2; // the line of the shoulders above this point
        fig[0] = 0.35 + 0.15 * (1 - smooth(0.003, 0.014, dx + half)) + 0.08 * (1 - smooth(0.003, 0.012, y - shoulder)) - 0.04 * smooth(0, 0.035, dx);
        return ROBE;
      }
      // the crossed legs under the hem, low and wide, a knee out either side,
      // their tops catching the light; the shadow of the hem on the lip
      const u = Math.abs(x - LAP[0]) / (x < LAP[0] ? LAP[1] : LAP[2]);
      if (u >= 1) return 0;
      const d = y - (TOP - LAP[3] * Math.sqrt(Math.sqrt(1 - u * u * u * u))); // how far below the top of the legs
      if (d < 0) return 0;
      fig[0] = lerp(0.47 + (x < LAP[0] ? 0.08 : 0.04) * (1 - smooth(0.003, 0.012, d)) - 0.08 * smooth(0.012, 0.028, d), 0.22, smooth(TOP - 0.003, TOP + 0.003, y));
      return ROBE;
    }
    const SS = 4; // samples across and down each half cell
    function figure(z) {
      const c0 = Math.max(0, Math.floor(colOf(LAP[0] - LAP[1], z))), c1 = Math.min(cols - 1, Math.floor(colOf(LAP[0] + LAP[2], z)));
      const h0 = Math.max(0, Math.floor(2 * rowOf(KNOT[1] - KNOT[3], z))), h1 = Math.min(H2 - 1, Math.floor(2 * rowOf(SHADE, z)));
      for (let h = h0; h <= h1; h++) for (let c = c0; c <= c1; c++) {
        let n = 0, hair = 0, L = 0;
        for (let j = 0; j < SS; j++) {
          const y = FOCUS[1] + (Y[h] + ((j + 0.5) / SS - 0.5) / FH - FOCUS[1]) / z;
          for (let i = 0; i < SS; i++) {
            const m = figureAt(FOCUS[0] + (X[c] + ((i + 0.5) / SS - 0.5) / FW - FOCUS[0]) / z, y);
            if (m) { n++; L += fig[0]; if (m === HAIR) hair++; }
          }
        }
        if (!n) continue;
        const a = smooth(0.25, 0.75, n / (SS * SS)), p = h * cols + c;
        SL[p] = (L / n) * a + SL[p] * (1 - a); SW[p] *= 1 - a; SA[p] = a + SA[p] * (1 - a);
        if (a > 0.2) SM[p] = hair * 2 > n ? HAIR : ROBE;
      }
    }

    // ---- Characters. Each is pinned to a spot on its layer, a cell apart
    // where the push begins, so it moves with what it marks, and drawn only
    // where its whole cell is that one thing: an edge is left clean.
    const marks = (Ly, x0, x1, y0, y1, choose) => {
      const out = [];
      for (let r = 0; r < rows; r++) {
        const y = 0.5 + (2 * r + 1 - rows) / FH;
        if (y < y0 || y > y1) continue;
        for (let c = 0; c < cols; c++) {
          const x = X[c];
          if (x < x0 || x > x1) continue;
          const m = kindAt(Ly, x, y - 0.5 / FH);
          if (!m || m !== kindAt(Ly, x, y + 0.5 / FH)) continue;
          const roll = hash(c * 3 + seed * 977, r + 5011), pick = hash(r + seed * 131, c + 7027);
          const [L, W] = valueAt(Ly, x, y), got = choose(m, roll, pick, L, W, x, y);
          if (got) out.push({ x, y, g: got[0], ink: tone(got[1], got[2], 0.5), alt: got[3] || 0, ph: hash(c, r + 9001) });
        }
      }
      return out;
    };
    const cloudMarks = marks(CL, -xHalf - 0.05, xHalf + 0.05, yTop, 0.47, (m, roll, pick, L, W) => (roll < 0.08 ? [pick < 0.6 ? WAVE : DASH, L + 0.08, Math.min(1, W + 0.15)] : null));
    const landMarks = marks(LD, -xHalf, xHalf, 0.3, yBot, (m, roll, pick, L, W, x) => {
      if (m === LIT || m === DIM) return roll < 0.07 ? [x < 0 === (m === LIT) ? BACK : SLASH, m === LIT ? L + 0.08 : L - 0.1, m === LIT ? Math.min(1, W + 0.1) : 0] : null;
      if (m === SLOPE) return roll < 0.07 ? [pick < 0.5 ? SLASH : pick < 0.8 ? BACK : COMMA, L - 0.1, 0] : null;
      if (m === PINE) return roll < 0.5 ? [pick < 0.6 ? CARET : BAR, L - 0.06, 0] : null;
      if (m === WATER) return roll < 0.22 ? [pick < 0.55 ? WAVE : DASH, L + 0.1, W, pick < 0.55 ? DASH : WAVE] : null;
      if (m === GLEAM) return roll < 0.7 ? [pick < 0.5 ? EQ : WAVE, L + 0.08, 1, pick < 0.5 ? DASH : EQ] : null;
      return null;
    });
    const midMarks = marks(MG, -xHalf, xHalf, 0.36, yBot, (m, roll, pick, L) => {
      if (m === ROCK) return roll < 0.2 ? [pick < 0.5 ? BAR : pick < 0.7 ? BANG : pick < 0.85 ? COLON : SEMI, L > 0.3 ? L - 0.13 : L + 0.13, 0] : null;
      if (m === LEDGE) return roll < 0.45 ? [pick < 0.6 ? LOW : DASH, L + 0.1, 0] : null;
      if (m === PINE) return roll < 0.5 ? [pick < 0.6 ? CARET : BAR, L + 0.1, 0] : null;
      if (m === LEAF) return roll < 0.4 ? [pick < 0.4 ? STAR : pick < 0.7 ? QUOTE : COMMA, L + 0.14, 0] : null;
      return null;
    });
    const seaMarks = marks(SE, -xHalf - 0.05, xHalf + 0.05, 0.68, yBot, (m, roll, pick, L, W) => (m === CREST && roll < 0.18 ? [pick < 0.65 ? WAVE : DASH, L + 0.07, Math.min(1, W + 0.1)] : null));
    const subjectMarks = marks(SB, -xHalf, xHalf, 0.08, yBot, (m, roll, pick, L) => {
      if (m === ROCK) return roll < 0.2 ? [pick < 0.45 ? BAR : pick < 0.6 ? BANG : pick < 0.75 ? COLON : pick < 0.88 ? SLASH : BACK, L > 0.2 ? L - 0.12 : L + 0.12, 0] : null;
      if (m === LEDGE) return roll < 0.55 ? [pick < 0.5 ? LOW : pick < 0.8 ? DASH : EQ, L + 0.12, 0] : null;
      if (m === LEAF) return roll < 0.5 ? [pick < 0.3 ? STAR : pick < 0.5 ? QUOTE : pick < 0.7 ? SEMI : pick < 0.85 ? COMMA : HIGH, L + 0.16, 0] : null;
      if (m === BARK) return roll < 0.55 ? [pick < 0.7 ? BAR : pick < 0.85 ? OPEN : SHUT, L + (pick < 0.5 ? 0.12 : -0.08), 0] : null;
      if (m === NEEDLE) return roll < 0.62 ? [pick < 0.35 ? STAR : pick < 0.55 ? CARET : pick < 0.75 ? QUOTE : HIGH, L + 0.26, 0, pick < 0.35 ? QUOTE : pick < 0.75 ? HIGH : TICK] : null;
      if (m === PINE) return roll < 0.5 ? [pick < 0.6 ? CARET : BAR, L + 0.14, 0] : null;
      return null;
    });
    // The limbs are thinner than a cell, so they are drawn as lines as well.
    const limbLines = LIMBS.map(([, ...pts]) => spline(pts, 0.004));
    const BARK_INK = tone(0.12, 0, 0.5), BIRD_INK = tone(0.33, 0, 0.5);

    // ---- The sparks. Some drift up off the ribbon all along it, more as it
    // brightens. At T.peak its top end comes apart from the tip down, each
    // spark running back down along the ribbon's curve a little way and then
    // streaming out to its own place in a loose cloud over the crown; from a
    // little before T.loose they all sink and spread like fireflies,
    // wandering, and each goes out at its own time, before any reaches the
    // cliff top.
    const R = chance(4);
    const drifting = [];
    {
      const per = FH / 80; // a small screen has room for fewer
      const often = (s) => per * (7 + 16 * clamp01((s - T.push) / (T.peak - T.push)) * (1 - smooth(T.loose, T.rest, s))); // sparks a second
      for (let s = -3; s < T.clip; s += 0.01) {
        if (R(0, 1) > often(Math.max(0, s)) * 0.01) continue;
        const u0 = R(0, 1);
        if (u0 > holds(s)) continue;
        drifting.push({ s0: s, i: pointAt(u0), life: R(1.3, 2.6), rise: R(0.012, 0.03), side: R(-0.006, 0.006), amp: R(0.003, 0.009), freq: R(1.5, 3.5), ph: R(0, 6.28), peak: R(0.5, 1) });
      }
    }
    const loose = [];
    {
      // as many as fill the cloud loosely at this size, each a single cell
      const room = Math.PI * SWARM[2] * SWARM[3] * (FW * 1.12) * ((FH * 1.12) / 2), count = Math.round(Math.max(60, Math.min(400, room * 0.7)));
      const R2 = chance(5); // how each leaves the ribbon, on a stream of its own so that the cloud is as it was
      const c0 = pointAt(RIB.cut); // the lowest of the ribbon's points that comes apart
      for (let k = 0; k < count; k++) {
        const u = RIB.cut + (1 - RIB.cut) * ((k + R(0, 1)) / count), i = pointAt(u), a = R(0, 6.283), far = R(0, 1) ** 0.65;
        const tx = Math.cos(a) * far * SWARM[2], ty = Math.sin(a) * far * SWARM[3]; // from the middle of the cloud
        loose.push({
          s0: T.peak + ((1 - u) / (1 - RIB.cut)) * UNDO, i, tx, ty, lag: R(0.35, 0.8),
          fall: R(0.1, 0.3), spread: Math.sign(tx) * R(0.005, 0.05),
          amp: R(0.004, 0.012), fx: R(1.2, 3), fy: R(1, 2.6), ph: R(0, 6.28),
          gone: lerp(T.loose + 0.5, T.rest + 0.45, R(0, 1) ** 0.6), fade: R(0.25, 0.5), peak: R(0.3, 0.9), blink: R(2, 5),
          run: R2(0.2, 1) * (i - c0), side: R2(0.008, 0.03), // how many of the ribbon's points it runs back down, and how far out toward the cloud
        });
      }
    }
    // Where a loose spark is at story time s, how bright and how big, into `spot`.
    // Once let go it runs back down along the ribbon's curve, slowing, a
    // little out from it on the side of the cloud, so that the freed end's
    // sparks spill down its curve instead of all leaving from its tip in a
    // row. Only then does each ease out to its own place in the cloud.
    const spot = [0, 0, 0, 0];
    function firefly(p, s) {
      const a = s - p.s0, q = s - (T.loose - 0.3), sink = q <= 0 ? 0 : q < 1 ? (q * q) / 2 : q - 0.5, wander = smooth(0, 0.8, a), lead = 1 - Math.exp(-a / LEAD);
      const along = p.i - p.run * lead, k = Math.floor(along), f = along - k, j = Math.min(RIB.n - 1, k + 1);
      const x = lerp(RIB.x[k], RIB.x[j], f) - p.side * lead, y = lerp(RIB.y[k], RIB.y[j], f);
      const go = (1 - Math.exp(-a / p.lag)) * smooth(0.1, 0.8, a), wide = 1 + 0.3 * smooth(T.peak, T.loose + 0.5, s); // the cloud keeps spreading
      spot[0] = lerp(x, SWARM[0] + p.tx * wide, go) + p.spread * sink + wander * p.amp * Math.sin(p.fx * s + p.ph);
      spot[1] = lerp(y, SWARM[1] + p.ty * wide, go) + p.fall * sink + wander * p.amp * 0.7 * Math.sin(p.fy * s + p.ph * 1.7);
      spot[2] = p.peak * (1 + 0.3 * Math.exp(-a / 0.25)) * (0.8 + 0.2 * Math.sin(p.blink * s + p.ph)) * (1 - smooth(p.gone - p.fade, p.gone, s)) * (1 - smooth(0.445, 0.485, spot[1]));
      spot[3] = spot[2] * smooth(0.1, 0.4, a); // fresh off the ribbon it is a speck; only once clear of it can it flare
    }

    // Per frame: what each half cell shows, as lightness and warmth, and how
    // much of it is cloud, land, mist in the valleys, the middle distance,
    // the sea of cloud, the nearest layer, and the closing mist.
    const SL = new Float32Array(N), SW = new Float32Array(N), CA = new Float32Array(N), LA = new Float32Array(N), VA = new Float32Array(N), MA = new Float32Array(N), EA = new Float32Array(N), SA = new Float32Array(N), COV = new Float32Array(N);
    const SM = new Uint8Array(N); // what the nearest layer is, where it covers
    const onFigure = (p, q) => SM[p] === ROBE || SM[p] === HAIR || SM[q] === ROBE || SM[q] === HAIR; // either of two half cells
    const ci = new Int32Array(cols), cf = new Float32Array(cols), hj = new Int32Array(H2), hf = new Float32Array(H2);
    // Where each column and half row falls in a layer grown k times (and moved `shift` across): texel and fraction.
    function aim(Ly, k, shift) {
      for (let c = 0; c < cols; c++) {
        const v = (FOCUS[0] + (X[c] - FOCUS[0]) / k - shift - Ly.x0) * Ly.res - 0.5, i = Math.floor(v);
        if (i < 0 || i >= Ly.w - 1) ci[c] = -1; else { ci[c] = i; cf[c] = v - i; }
      }
      for (let h = 0; h < H2; h++) {
        const v = (FOCUS[1] + (Y[h] - FOCUS[1]) / k - Ly.y0) * Ly.res - 0.5, j = Math.floor(v);
        if (j < 0 || j >= Ly.h - 1) hj[h] = -1; else { hj[h] = j * Ly.w; hf[h] = v - j; }
      }
    }
    // Lay a layer over what is behind it, as the camera sees it: `cover` keeps how much of each half cell it hides.
    function lay(Ly, k, shift, cover, kinds) {
      aim(Ly, k, shift);
      const { L, W, A, M, w } = Ly;
      for (let h = 0; h < H2; h++) {
        const j = hj[h];
        if (j < 0) continue;
        const fy = hf[h];
        for (let c = 0, p = h * cols; c < cols; c++, p++) {
          const i = ci[c];
          if (i < 0) continue;
          const k0 = j + i, k1 = k0 + w, fx = cf[c];
          const a0 = A[k0] + (A[k0 + 1] - A[k0]) * fx, a = a0 + (A[k1] + (A[k1 + 1] - A[k1]) * fx - a0) * fy;
          if (a < 0.004) continue;
          const l0 = L[k0] + (L[k0 + 1] - L[k0]) * fx, w0 = W[k0] + (W[k0 + 1] - W[k0]) * fx;
          const l = l0 + (L[k1] + (L[k1 + 1] - L[k1]) * fx - l0) * fy, ww = w0 + (W[k1] + (W[k1 + 1] - W[k1]) * fx - w0) * fy;
          SL[p] = l + SL[p] * (1 - a); SW[p] = ww + SW[p] * (1 - a); cover[p] = a;
          if (kinds && a > 0.5) kinds[p] = M[(fy < 0.5 ? k0 : k1) + (fx < 0.5 ? 0 : 1)];
        }
      }
    }

    // A line on screen through the cells, as characters: a steep stretch puts
    // one in each row it crosses, a shallow one one in each column, each
    // chosen by the line's direction and where in the cell it passes. sx, sy
    // are its points (columns, rows), su how far along the ribbon each is.
    const RG = new Uint8Array(cells), RU = new Float32Array(cells), glow = new Float32Array(cells);
    const sx = new Float32Array(RIB.n), sy = new Float32Array(RIB.n), su = new Float32Array(RIB.n);
    function trace(n, hidden) {
      const set = (c, r, g, u) => {
        if (c < 0 || c >= cols || r < 0 || r >= rows) return;
        const i = r * cols + c;
        if (u > hidden[0] && u < hidden[1] && (SM[2 * r * cols + c] === BARK || SM[(2 * r + 1) * cols + c] === BARK)) return; // behind the trunk
        RG[i] = g; RU[i] = u;
      };
      for (let k = 0; k < n - 1; k++) {
        const ax = sx[k], ay = sy[k], dx = sx[k + 1] - ax, dy = sy[k + 1] - ay;
        if (Math.abs(dx) <= Math.abs(dy) * 1.3) { // steep: the row whose middle it crosses
          if (!dy) continue;
          const r = Math.floor(Math.max(ay, sy[k + 1]) - 0.5);
          if (r + 0.5 <= Math.min(ay, sy[k + 1])) continue;
          const f = (r + 0.5 - ay) / dy, x = ax + dx * f, per = dx / dy; // columns it moves in a row
          set(Math.floor(x), r, Math.floor(x - per * 0.5) === Math.floor(x + per * 0.5) ? BAR : per < 0 ? SLASH : BACK, lerp(su[k], su[k + 1], f));
        } else { // shallow: the column whose middle it crosses
          const c = Math.floor(Math.max(ax, sx[k + 1]) - 0.5);
          if (c + 0.5 <= Math.min(ax, sx[k + 1])) continue;
          const f = (c + 0.5 - ax) / dx, y = ay + dy * f, r = Math.floor(y), fr = y - r, slope = Math.abs(dy / dx), rising = dx * dy < 0, u = lerp(su[k], su[k + 1], f);
          if (slope > 0.6) set(c, r, rising ? SLASH : BACK, u);
          else if (slope > 0.2) set(c, r, fr < 0.36 ? (rising ? HIGH : TICK) : fr > 0.64 ? (rising ? COMMA : DOT) : DASH, u);
          else if (fr < 0.25) set(c, r - 1, LOW, u);
          else set(c, r, fr > 0.72 ? LOW : DASH, u);
        }
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint, wash,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0); wash.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        const z = zoom(s), kL = grown(z, LAND), kM = grown(z, VALLEY), kG = grown(z, MIDDLE), kS = grown(z, BELOW), kE = grown(z, EDGE);
        SL.set(skyL); SW.set(skyW);
        for (const A of [CA, LA, VA, MA, EA, SA, COV, SM]) A.fill(0);
        lay(CL, 1, DRIFT * t, CA, null);
        for (let p = 0; p < N; p++) if (disc[p] > 0) { SL[p] = lerp(SL[p], 0.94, disc[p]); SW[p] = lerp(SW[p], 0.6, disc[p]); } // the small disc shines through the thin cloud
        lay(LD, kL, 0, LA, null);
        // the mist drifting through the valleys: along the foot of the far
        // peaks, across the valley under the dark mountain, and rising from
        // below (a broad noise that never repeats breaks up the looping texture)
        for (let h = 0; h < H2; h++) {
          const y = FOCUS[1] + (Y[h] - FOCUS[1]) / kM;
          const band = 0.4 * Math.exp(-(((y - 0.54) / 0.03) ** 2)) + 0.55 * Math.exp(-(((y - 0.64) / 0.05) ** 2)) + 0.6 * smooth(0.84, 1.0, y);
          if (band < 0.02) continue;
          for (let c = 0, p = h * cols; c < cols; c++, p++) {
            const u = FOCUS[0] + (X[c] - FOCUS[0]) / kM - FLOW * t;
            const a = clamp01(band * (0.25 + 1.7 * (tex(u * 90 + 17, y * 260) - 0.35) + 0.6 * (noise(u * 5 + 3, y * 11) - 0.5)));
            if (a < 0.01) continue;
            SL[p] += (0.74 - SL[p]) * a; SW[p] *= 1 - a; VA[p] = a;
          }
        }
        lay(MG, kG, 0, MA, null);
        lay(SE, kS, SEA_DRIFT * t, EA, null);
        lay(SB, z, 0, SA, SM);
        figure(z);
        // at the end the mist drifts in from every side, the sun's glow lasting longest in it
        const closing = clamp01((s - T.close) / (T.thin - T.close)), keepSun = 1 - smooth(T.thin - 0.35, T.thin - 0.05, s);
        if (closing > 0) for (let h = 0, p = 0; h < H2; h++) {
          const y = FOCUS[1] + (Y[h] - FOCUS[1]) / kE;
          for (let c = 0; c < cols; c++, p++) {
            const x = FOCUS[0] + (X[c] - FOCUS[0]) / kE;
            const billow = tex(x * 90 - t * 6, y * 90 + 20) - 0.5 + 0.6 * (tex(x * 220 + 9, y * 220 - t * 9) - 0.5) + 0.2 * (noise(x * 6 + 2, y * 6) - 0.5);
            const m = smooth(0, 0.35, edge[p] + billow - 1.75 + closing * 2.6) * (1 - 0.8 * sunny[p] * keepSun);
            SL[p] += (MIST_L - SL[p]) * m; SW[p] *= 1 - m; COV[p] = m;
          }
        }
        for (let p = 0; p < N; p++) paint[p] = tone(SL[p], SW[p], thr[p]);

        // The scene's characters, where nothing nearer and no thick mist hides them.
        const draw = (list, k, shift, ok) => {
          for (const m of list) {
            const c = Math.floor(colOf(m.x + shift, k)), r = Math.floor(rowOf(m.y, k));
            if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
            const p = 2 * r * cols + c, q = p + cols;
            if (COV[p] > 0.45 || COV[q] > 0.45 || !ok(p, q)) continue;
            const i = r * cols + c;
            glyph[i] = m.alt && hash(Math.floor(t / TREMBLE + m.ph * 7), Math.floor(m.ph * 1e4)) < 0.3 ? m.alt : m.g;
            ink[i] = m.ink;
          }
        };
        const clear = (A, p, q) => A[p] < 0.15 && A[q] < 0.15; // nothing of that layer in front
        draw(cloudMarks, 1, DRIFT * t, (p, q) => CA[p] > 0.6 && CA[q] > 0.6 && clear(LA, p, q) && clear(MA, p, q) && clear(EA, p, q) && clear(SA, p, q));
        for (const [bx, by, ph] of BIRDS) {
          const c = Math.floor(colOf(bx - 0.003 * t * (1 + ph), 1)), r = Math.floor(rowOf(by + 0.002 * Math.sin(t * 0.9 + ph * 6), 1));
          if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
          const p = 2 * r * cols + c;
          if (COV[p] > 0.45 || SA[p] > 0.2) continue;
          glyph[r * cols + c] = (t / BEAT + ph) % 1 < 0.5 ? VEE : CARET; ink[r * cols + c] = BIRD_INK;
        }
        draw(landMarks, kL, 0, (p, q) => LA[p] > 0.85 && LA[q] > 0.85 && VA[p] < 0.45 && VA[q] < 0.45 && clear(MA, p, q) && clear(EA, p, q) && clear(SA, p, q));
        draw(midMarks, kG, 0, (p, q) => MA[p] > 0.85 && MA[q] > 0.85 && clear(EA, p, q) && clear(SA, p, q));
        draw(seaMarks, kS, SEA_DRIFT * t, (p, q) => EA[p] > 0.85 && EA[q] > 0.85 && clear(SA, p, q));
        draw(subjectMarks, z, 0, (p, q) => SA[p] > 0.85 && SA[q] > 0.85 && !onFigure(p, q));
        for (const { xs, ys } of limbLines) { // the limbs, as lines of bark
          for (let k = 0; k < xs.length; k++) { sx[k] = colOf(xs[k], z); sy[k] = rowOf(ys[k], z); su[k] = 0; }
          RG.fill(0);
          trace(xs.length, [1, 0]);
          for (let i = 0; i < cells; i++) if (RG[i] && COV[2 * (i - (i % cols)) + (i % cols)] < 0.45) { glyph[i] = RG[i]; ink[i] = BARK_INK; }
        }

        // The ribbon: brighter where a pulse is passing, swaying very
        // slightly, gone above where it has come apart, and glowing on the
        // cells round it. It lasts in the closing mist, and goes as the mist
        // round it thins away.
        const top = holds(s), phase = phaseAt(s), base = level(s);
        let n = 0;
        for (let k = 0; k < RIB.n && RIB.u[k] <= top; k++, n++) {
          const u = RIB.u[k], off = SWAY * Math.sin(6.283 * (1.4 * u - 0.32 * t) + 1.3) * (0.35 + 0.65 * u);
          sx[k] = colOf(RIB.x[k] + RIB.nx[k] * off, z); sy[k] = rowOf(RIB.y[k] + RIB.ny[k] * off, z); su[k] = u;
        }
        RG.fill(0); glow.fill(0);
        trace(n, RIB.behind);
        const thinning = s > T.thin ? (s - T.thin) / (T.end - 0.05 - T.thin) : 0;
        const left = (c, h) => { // how much of the mist is left in a half cell as it thins, the oldest of it going first
          if (!thinning) return 1;
          const o = 0.15 + 0.55 * (1 - edge[h * cols + c]) + 0.35 * (tex(c * 0.4 + t * 6, h * 0.5) - 0.5);
          return 1 - smooth(o, o + 0.3, thinning * 1.25);
        };
        const bright = (u) => {
          const q = phase - (u + 0.12) / SPAN, du = (q - Math.floor(q)) * SPAN; // how far the last pulse's front has run past this point
          return base * (0.85 + 0.3 * (noise(u * 40, 3) - 0.5)) + 0.95 * (Math.exp(-du / 0.07) + Math.exp(-(SPAN - du) / 0.015));
        };
        for (let i = 0; i < cells; i++) {
          if (!RG[i]) continue;
          const c = i % cols, r = (i - c) / cols, b = bright(RU[i]) * smooth(0.25, 0.6, left(c, 2 * r + 1));
          if (b < 0.15) { RG[i] = 0; continue; }
          glyph[i] = RG[i]; ink[i] = GOLD + Math.max(0, Math.min(9, Math.round(b * 4.3 + 0.7))); bold[i] = 1;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -3; dc <= 3; dc++) {
            const cc = c + dc, rr = r + dr;
            if (cc < 0 || cc >= cols || rr < 0 || rr >= rows) continue;
            const g = b * Math.exp(-(dc * dc + dr * dr * aspect * aspect) / 5), j = rr * cols + cc;
            if (g > glow[j]) glow[j] = g;
          }
        }
        for (let i = 0; i < cells; i++) {
          const p = 2 * (i - (i % cols)) + (i % cols), q = p + cols; // its two half cells
          if (glow[i] > 0.12 && !onFigure(p, q)) wash[i] = GLOW + Math.min(8, Math.ceil(glow[i] * 3.2)); // never on the figure
        }

        // The sparks, one cell each: drifting up off the ribbon, and the loose cloud of them.
        const sparkAt = (x, y, b, flare = b) => { // flare: how big a glyph it may have
          if (b < 0.1) return;
          const ry = rowOf(y, z), c = Math.floor(colOf(x, z)), r = Math.floor(ry);
          if (c < 0 || c >= cols || r < 0 || r >= rows) return;
          const i = r * cols + c, p = 2 * r * cols + c;
          if (RG[i] || onFigure(p, p + cols)) return; // never over the ribbon or the figure
          if (bold[i] === 2 && glow[i] >= b) return; // a brighter spark is already here
          glyph[i] = flare > 0.92 ? STAR : flare > 0.7 ? PLUS : ry - r < 0.5 ? HIGH : DOT;
          ink[i] = GOLD + Math.max(0, Math.min(9, Math.round(1.5 + b * 7))); bold[i] = 2; glow[i] = b;
        };
        for (const p of drifting) {
          const a = s - p.s0;
          if (a < 0 || a > p.life) continue;
          const i = p.i, b = p.peak * smooth(0, 0.15, a) * (1 - smooth(p.life * 0.45, p.life, a));
          sparkAt(RIB.x[i] + RIB.nx[i] * p.side + p.amp * Math.sin(p.freq * a + p.ph) * smooth(0, 0.5, a), RIB.y[i] + RIB.ny[i] * p.side - p.rise * a, b);
        }
        for (const p of loose) {
          if (s < p.s0 || s > p.gone) continue;
          firefly(p, s);
          sparkAt(spot[0], spot[1], spot[2], spot[3]);
        }
        for (let i = 0; i < cells; i++) if (bold[i] === 2) bold[i] = 0;

        // The handover: the mist, closed over everything but the ribbon,
        // thins away to the page, the oldest of it first.
        if (thinning) {
          for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
            const lv = Math.floor(left(c, h) * 9 + thr[p] - 0.5);
            paint[p] = lv >= 9 ? tone(MIST_L, 0, thr[p]) : lv > 0 ? VEIL + lv : 0;
          }
          for (let i = 0; i < cells; i++) if (!RG[i]) { glyph[i] = 32; wash[i] = 0; }
        }
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the heart of the picture: the sparks, the shrubs, the rock,
  // the pines, the clouds, and the peaks, spires, billows and corner rocks
  // that fill the sides of a wide screen; `freezeAt`
  // holds one moment (in seconds) on screen instead of playing. Reduced
  // motion holds the ribbon near its brightest, before it comes apart.
  const film = { length: LENGTH, still: 5.3 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
