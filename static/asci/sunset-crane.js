/*
 * The crane into the sunset: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="sunset-crane.js"></script>
 *   <script>SunsetCrane.play().then(showThePage);</script>
 *
 * An ink-wash landscape at sunset, in black and grey ink under a sky of soft
 * grey, peach and orange. A small pale sun sits just above the far shore of a
 * wide, calm lake, between low hazy ranges on the left and tall jagged peaks
 * on the right with mist at their foot, and its light runs down the water. A
 * twisted pine with flat layers of needles stands on a dark outcrop at the
 * lower left beside a small waterfall; a house with an upturned roof sits
 * among pines on the rocky slope at the lower right. A red-crowned crane,
 * wings raised high, holds its place in the upper left of the sky through one
 * slow downstroke, then flies to the right with slow, full wingbeats. Above
 * and to the left of the tall peaks it banks and turns away toward the sun,
 * shrinking into a small dark silhouette and then a tiny one just above it,
 * while the sun sinks until its lower third is behind the far shore. Then the
 * evening mist at the foot of the peaks spreads over the lake and the land,
 * takes the sun and the crane last, and thins away to show the page. Five
 * seconds (LENGTH, below).
 *
 * The camera never moves. The painting is set out in painting heights, and
 * everything that stands still is painted once, as lightness and warmth for
 * every half cell; each frame adds what moves (the sky and its drifting
 * cloud, the sun, the lake, the mist, the waterfall, the crane) and takes the
 * colour of each half cell from ramps of grey ink and of the sunset's tints.
 * The whole film is a pure function of time: createScene().render(t) fills a
 * grid of characters and the colours behind them, and the stage
 * (ascii-stage.js) paints that grid on a canvas.
 */
const SunsetCrane = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description. The
  // crane's first beat is stretched a little, so that its slow downstroke has
  // time to be seen before it sets off.
  const T = {
    sink: 1.0,   // the sun starts to sink, and the sky near the horizon to deepen
    go: 1.6,     // the crane has held its place through one downstroke, and sets off to the right
    turn: 5.2,   // above and to the left of the tall peaks it banks and turns away toward the sun
    far: 8.5,    // a small dark silhouette; from here a tiny one just above the sun
    set: 9.0,    // the sun's lower third is behind the far shore
    spread: 9.6, // the evening mist at the foot of the peaks starts to spread over the lake and the land
    cover: 10.5, // all of it is under the mist but the sun and the crane, which go last
    end: 11.4,   // and the mist has thinned away to show the page
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays as gentle as the
  // description has it however fast the story is told.
  const BEAT = 1.4;      // seconds to one wingbeat; the first downstroke ends as the crane sets off
  const CLOUD = 0.012;   // painting heights a second that the streaks of cloud drift left
  const MIST = 0.01;     // and the mist at the foot of the peaks
  const RIPPLE = 0.018;  // and the ripple lines on the lake, to the right
  const FLOW = 0.12;     // painting heights a second that the waterfall runs down
  const TREMBLE = 0.16;  // seconds between twitches of the pine needles
  const SHIMMER = 0.11;  // seconds between changes in the light on the water

  // The painting is 3:2. x runs from 0 at its left edge to 1.5 at its right,
  // y from 0 at its top to 1 at its foot, both in painting heights.
  const CORE = [0.37, 1.0];               // across: the crane's whole path, which every screen keeps in view
  const SUN = [0.636, 0.553, 0.029];      // the sun: across, the height of its middle at first, and its radius
  const RIDGE = 0.6;                      // the top of the far hazy shore under it, which cuts it as it sinks
  const SET = RIDGE - SUN[2] / 3;         // the height of its middle at the end, its lower third behind the shore
  const LAKE = 0.675;                     // the far edge of the lake
  const sunAt = (s) => lerp(SUN[1], SET, smooth(T.sink, T.set, s));

  // The crane's path. It holds its place at START, sets off at T.go, gets up
  // to speed over ACCEL story seconds and reaches BANK at T.turn. Then it
  // turns away and dwindles toward VANISH, just above the sun: its motion to
  // the right carries on for a while, and its size falls away steadily.
  const START = [0.57, 0.3], BANK = [0.71, 0.335];
  const VANISH = [SUN[0] + 0.003, SET - SUN[2] - 0.02];
  const SIZE = 0.23;                       // painting heights to one of its own units at first
  const ACCEL = 0.9, RUN = T.turn - T.go - ACCEL / 2;
  const VX = (BANK[0] - START[0]) / RUN, VY = (BANK[1] - START[1]) / RUN; // its speed, in painting heights a story second
  const SHRINK = 0.75; // how fast it dwindles once it has turned away, a share of its size each story second
  const EASE = 0.6;     // story seconds over which that dwindling gets going
  const CARRY = 0.6;    // story seconds of its speed to the right that carry on as it turns
  // Its heading at first: to the right and a little toward us, so that its
  // raised wings part, the near one up and back and the far one up and ahead.
  const YAW = -0.7;

  // The crane, in its own units: x forward, y up and z out to its left, from
  // the middle of its body, which is 0.6 long. Its neck from the root to the
  // head; its head [x, y, radius]; its bill; its legs [hip x, hip y, toes x,
  // toes y, z]; the black bustle over its tail.
  const BODY = [0.3, 0.11, 0.1];
  const NECK = [[0.22, 0.03], [0.38, 0.02], [0.54, 0.0], [0.68, -0.02]];
  const HEAD = [0.72, -0.02, 0.045];
  const BILL = [[0.75, -0.025], [0.94, -0.05]];
  const LEGS = [[-0.14, -0.06, -0.9, -0.36, 0.02], [-0.14, -0.06, -0.86, -0.42, -0.02]];
  const BUSTLE = [[-0.18, 0.08], [-0.42, 0.03], [-0.4, -0.04], [-0.22, -0.07]];
  // A wing spread full, as [along the body, out from it]: its outline, the
  // white coverts along its leading edge, the black flight feathers behind
  // them, each from the coverts to the trailing edge, fanning out toward the
  // end of the wing, and the separate feathers at its tip. The arm folds at
  // the wrist, WRIST out.
  const WRIST = 0.38;
  const WING = [[0.12, 0.05], [0.16, 0.2], [0.14, 0.36], [0.08, 0.52], [0.0, 0.68], [-0.06, 0.84], [-0.16, 0.86], [-0.26, 0.78], [-0.34, 0.64], [-0.38, 0.48], [-0.4, 0.32], [-0.4, 0.16], [-0.34, 0.05]];
  const COVERT = [[0.12, 0.05], [0.16, 0.2], [0.14, 0.36], [0.08, 0.52], [0.0, 0.68], [-0.06, 0.74], [-0.14, 0.66], [-0.18, 0.5], [-0.2, 0.32], [-0.2, 0.15], [-0.14, 0.05]];
  const FEATHERS = [
    [-0.15, 0.1, -0.37, 0.11], [-0.19, 0.2, -0.4, 0.22], [-0.2, 0.3, -0.4, 0.33], [-0.2, 0.4, -0.39, 0.44],
    [-0.19, 0.5, -0.37, 0.55], [-0.17, 0.58, -0.34, 0.65], [-0.15, 0.64, -0.3, 0.73], [-0.12, 0.68, -0.24, 0.8],
  ];
  const FINGERS = [[-0.02, 0.74, -0.08, 0.95], [-0.1, 0.74, -0.18, 0.91], [-0.18, 0.7, -0.28, 0.83], [-0.26, 0.66, -0.37, 0.72]];

  // Where the crane is at story time s and how it is turned: the middle of its
  // body, its size (painting heights to one of its units), its heading (0 is
  // to the right, pi/2 straight away from us), its bank (left wing down) and
  // pitch, how steeply we look up at it, how far it has turned into a dark
  // silhouette, and its wingbeat: how far its arms and hands are raised
  // (radians up from level) and how far its wings are spread.
  function pose(s, P) {
    let x, y, k = 1;
    if (s < T.turn) {
      const t = Math.max(0, s - T.go), run = t < ACCEL ? (t * t) / (2 * ACCEL) : t - ACCEL / 2;
      x = START[0] + VX * run; y = START[1] + VY * run;
    } else {
      const t = s - T.turn, carry = CARRY * (1 - Math.exp(-t / CARRY));
      k = Math.exp(-SHRINK * (t - EASE * (1 - Math.exp(-t / EASE))));
      x = VANISH[0] + (BANK[0] + VX * carry - VANISH[0]) * k;
      y = VANISH[1] + (BANK[1] + VY * carry - VANISH[1]) * k;
    }
    const a = (2 * Math.PI * s) / (BEAT * SPEED); // the wingbeat, on screen time: wings high at 0, low at pi
    P.size = SIZE * k;
    P.x = x; P.y = y + 0.006 * k * Math.cos(a); // the body sinks as the wings rise, and lifts on the downstroke
    const away = smooth(T.turn, T.turn + 2.2, s);
    P.yaw = lerp(YAW, Math.PI / 2 + 0.32, away);
    P.bank = 0.3 * Math.sin(Math.PI * clamp01((s - T.turn) / 3)); // banks gently into the turn, and levels out
    P.pitch = lerp(-0.12, 0.04, away) + 0.04 * Math.sin(a); // its bill a little down while it flies a little downward, then level
    P.elev = lerp(0.33, 0.08, away); // we look up at it, then, as it heads off toward the horizon, nearly level
    const glide = smooth(T.turn - 0.8, T.turn + 0.6, s), full = lerp(1, 0.35, glide); // as it turns it glides on wings held nearly level, beating them only a little
    P.arm = lerp(0.3, 0.1, glide) + 0.75 * full * Math.cos(a);
    P.hand = 0.35 + 0.85 * full * Math.cos(a - 0.5); // the hands lag a little behind the arms
    P.open = 1 - 0.14 * Math.max(0, -Math.sin(a)); // a little folded on the upstroke
    P.dark = smooth(T.turn + 0.6, T.far - 0.3, s);
  }

  // Colours. `swatch` adds a run of colours to INK and gives the index of the
  // first. Grey ink a touch warm like the paper, from black to the palest; the
  // sunset's tint at eight strengths over each of sixteen of those greys, deep
  // orange in the darker ones, peach, then cream; the crane's red crown; and
  // the evening mist thinning away at the end.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const css = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const greyOf = (L) => [L * 262, L * 252, L * 244];
  const NG = 40, G0 = 0.04, G1 = 0.97;
  const GREY = swatch(...Array.from({ length: NG }, (_, i) => css(greyOf(G0 + ((G1 - G0) * i) / (NG - 1)))));
  const GLOW = [[0.4, 148, 98, 64], [0.52, 188, 126, 82], [0.62, 222, 148, 96], [0.7, 238, 166, 110], [0.78, 246, 186, 136], [0.86, 250, 208, 166], [0.93, 253, 228, 198], [1, 255, 245, 224]];
  const sunsetOf = (L) => {
    let i = 0;
    while (i < GLOW.length - 2 && L > GLOW[i + 1][0]) i++;
    const a = GLOW[i], b = GLOW[i + 1], k = clamp01((L - a[0]) / (b[0] - a[0]));
    return [1, 2, 3].map((j) => lerp(a[j], b[j], k));
  };
  const NWL = 16, W0 = 0.4, W1 = 1, NWT = 8;
  const WARM = swatch(...Array.from({ length: NWL * NWT }, (_, i) => {
    const L = W0 + ((W1 - W0) * Math.floor(i / NWT)) / (NWL - 1), w = ((i % NWT) + 1) / NWT, g = greyOf(L), s = sunsetOf(L);
    return css(g.map((v, j) => lerp(v, s[j], w)));
  }));
  const RED = swatch('#a8382e', '#d44c3a'); // the crown, in shade and lit
  const HAZE_L = 0.8, HAZE_W = 0.32;      // the evening mist
  const THIN = swatch(...Array.from({ length: 8 }, (_, i) => {
    const [r, g, b] = greyOf(HAZE_L).map((v, j) => lerp(v, sunsetOf(HAZE_L)[j], HAZE_W));
    return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${((i + 1) / 9).toFixed(3)})`;
  })) - 1; // THIN + 1, the faintest, to THIN + 8
  const SIL = [0.17, 0.1]; // the crane as a silhouette against the light: lightness and warmth

  // The colour of lightness L and warmth W, dithered by a threshold d (0 to 1).
  function tone(L, W, d) {
    if (W > 0.02 && L > W0 - 0.02) {
      const w = Math.floor(W * NWT + ((d * 7.31 + 0.43) % 1));
      if (w > 0) {
        const l = Math.floor(((L - W0) / (W1 - W0)) * (NWL - 1) + d);
        return WARM + (l < 0 ? 0 : l >= NWL ? NWL - 1 : l) * NWT + (w > NWT ? NWT : w) - 1;
      }
    }
    const g = Math.floor(((L - G0) / (G1 - G0)) * (NG - 1) + d);
    return GREY + (g < 0 ? 0 : g >= NG ? NG - 1 : g);
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, CARET, STAR, EQ, COLON, BANG, QUOTE, VEE, PLUS] = code("|/\\_-'`,.~^*=:!\"v+");
  // Pine needles twitch between pairs of glyphs.
  const TWITCH = new Uint8Array(128);
  for (const [a, b] of [[WAVE, DASH], [DASH, WAVE], [CARET, HIGH], [STAR, PLUS], [EQ, WAVE], [QUOTE, HIGH]]) TWITCH[a] = b;

  // A line too thin to fill cells, drawn in slashes, bars and dashes chosen by
  // where it crosses each cell, as the plum blossom draws its twigs. Columns
  // and rows; put(c, r, glyph) sets each character.
  function line(c0, r0, c1, r1, put) {
    const dc = c1 - c0, dr = r1 - r0, wide = Math.abs(dc), high = Math.abs(dr), rising = dc * dr < 0;
    if (wide <= high * 1.3) { // steep: one glyph per row
      const lo = Math.min(r0, r1), hi = Math.max(r0, r1);
      for (let r = Math.floor(lo); r < hi; r++) {
        const ya = Math.max(lo, r), yb = Math.min(hi, r + 1), cover = yb - ya;
        if (cover < 0.25) continue;
        const ca = c0 + (dc * (ya - r0)) / dr, cb = c0 + (dc * (yb - r0)) / dr;
        const stub = cover < 0.6 ? ((ya + yb) / 2 - r > 0.5 ? (rising ? COMMA : DOT) : HIGH) : 0;
        put(Math.floor((ca + cb) / 2), r, stub || (Math.floor(ca) === Math.floor(cb) ? BAR : rising ? SLASH : BACK));
      }
    } else { // shallow: one glyph per column
      const lo = Math.min(c0, c1), hi = Math.max(c0, c1), slope = high / wide;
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
  }

  // A polyline of [x, y] points read as y at x, level beyond its ends.
  function along(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + ((d - b) * (x - a)) / (c - a); }
    return pts[pts.length - 1][1];
  }
  const crag = (x, y) => 1 - Math.abs(2 * noise(x, y) - 1); // 0 to 1, with sharp crests

  // The land, in painting heights. The low hazy ranges on the left, farthest
  // first: [their summits as [across, height], lightness at the crest and at
  // the foot, warmth, where they have come down to the lake]. Beyond the left
  // edge of the painting they go on, made up from the seed.
  const RANGES = [
    [[[-0.15, 0.385], [0.1, 0.412], [0.3, 0.432], [0.45, 0.475]], 0.64, 0.77, 0.42, 0.62],
    [[[-0.3, 0.42], [0.04, 0.39], [0.18, 0.452], [0.33, 0.462], [0.47, 0.525]], 0.52, 0.71, 0.26, 0.6],
    [[[-0.2, 0.5], [0.0, 0.468], [0.22, 0.528], [0.36, 0.535], [0.46, 0.565], [0.53, 0.6]], 0.38, 0.63, 0.12, 0.6],
  ];
  // Small pale peaks far off in the gap right of the sun: [across, summit, half width].
  const PALE = [[0.705, 0.538, 0.032], [0.765, 0.516, 0.042], [0.818, 0.548, 0.03]];
  // The tall peaks on the right, farthest first: [across, summit, half width
  // at the foot of the spire, how far below the summit it is that wide,
  // lightness of its face, how thickly pines grow on it].
  const PEAKS = [
    [1.3, 0.26, 0.07, 0.2, 0.6, 0.2], [1.375, 0.219, 0.08, 0.22, 0.58, 0.25], [1.4625, 0.269, 0.075, 0.2, 0.6, 0.2],
    [1.2125, 0.175, 0.07, 0.2, 0.52, 0.3],
    [0.9625, 0.25, 0.075, 0.24, 0.48, 0.35], [1.106, 0.081, 0.12, 0.25, 0.46, 0.35], [0.894, 0.369, 0.06, 0.18, 0.5, 0.35],
    [1.2125, 0.2875, 0.1, 0.22, 0.38, 0.6], [1.3875, 0.425, 0.085, 0.18, 0.4, 0.6], [1.05, 0.5125, 0.07, 0.15, 0.42, 0.6],
  ];
  // A low strip of land with trees in the lake at the foot of the peaks, and
  // a long thin spit running out from the foot of the hazy ranges, ending
  // short of the sun's path so that it never reads as a boat on it: [x, y]
  // along their tops.
  const SPIT = [[0.755, 0.761], [0.78, 0.749], [0.84, 0.743], [0.92, 0.739], [1.0, 0.741], [1.06, 0.736], [1.12, 0.73]];
  const ISLE = [[0.38, 0.684], [0.42, 0.673], [0.47, 0.669], [0.52, 0.671], [0.56, 0.674], [0.6, 0.68]];
  // The near shores, which keep to the sides and the foot of the screen. The
  // dark outcrop on the left, its top from left to right, and the foot of its
  // boulders where the lake comes in under them; the waterfall down its face
  // ([x, y, half width] from the top); the big twisted pine on it, its
  // trunk from the foot up [x, y, width], its limbs [width, then points], its
  // flat layers of needles [x, y, half width, half height]; and smaller pines
  // [x, y of the foot, height, lean].
  const OUTCROP = [[-0.8, 0.6], [-0.1, 0.615], [0, 0.64], [0.05, 0.662], [0.1, 0.7], [0.15, 0.728], [0.2, 0.75], [0.25, 0.772], [0.3, 0.792], [0.36, 0.8], [0.42, 0.806], [0.47, 0.818], [0.52, 0.842], [0.57, 0.868], [0.62, 0.888], [0.67, 0.905], [0.71, 0.92], [0.75, 0.945], [0.78, 0.985], [0.795, 1.3]];
  const SHORE = [[0.3, 1.3], [0.36, 1.0], [0.42, 0.984], [0.5, 0.976], [0.58, 0.97], [0.66, 0.968], [0.74, 0.962], [0.795, 0.99]];
  const FALL = [[0.37, 0.86, 0.008], [0.375, 0.9, 0.016], [0.384, 0.94, 0.024], [0.392, 0.99, 0.034]];
  const LEDGE = 0.922; // where it spills over a step in the rock
  const TRUNK = [[0.115, 0.75, 0.05], [0.096, 0.7, 0.04], [0.076, 0.648, 0.034], [0.09, 0.6, 0.028], [0.106, 0.565, 0.022], [0.088, 0.53, 0.017], [0.1, 0.5, 0.013], [0.12, 0.47, 0.009]];
  const LIMBS = [
    [0.016, [0.088, 0.615], [0.14, 0.6], [0.2, 0.611], [0.26, 0.631], [0.31, 0.65], [0.35, 0.664]], // the long limb reaching out over the water
    [0.012, [0.1, 0.567], [0.15, 0.55], [0.2, 0.545]],
    [0.01, [0.09, 0.535], [0.05, 0.522], [0.01, 0.53]],
    [0.01, [0.082, 0.642], [0.04, 0.618], [0.005, 0.6]],
  ];
  const PADS = [
    [0.125, 0.462, 0.08, 0.022], [0.04, 0.505, 0.065, 0.02], [0.205, 0.525, 0.06, 0.02], [0.0, 0.585, 0.05, 0.018],
    [0.15, 0.575, 0.045, 0.017], [0.255, 0.61, 0.055, 0.018], [0.34, 0.645, 0.058, 0.018], [0.065, 0.552, 0.04, 0.016],
  ];
  const SMALL = [[0.27, 0.785, 0.1, 0.25], [0.45, 0.818, 0.11, -0.2], [0.62, 0.89, 0.07, 0.3], [0.19, 0.746, 0.08, -0.35]];
  // The rocky slope on the right, its top from left to right; its pines; and
  // the house [across, ridge, eaves, foot, half width of the roof and of the walls].
  const SLOPE = [[1.0, 1.3], [1.025, 0.905], [1.06, 0.875], [1.12, 0.86], [1.17, 0.842], [1.21, 0.816], [1.25, 0.79], [1.3, 0.764], [1.36, 0.752], [1.42, 0.735], [1.48, 0.706], [1.56, 0.682], [1.7, 0.665], [2.6, 0.65]];
  const SLOPE_PINES = [[1.17, 0.844, 0.15, 0.25], [1.5, 0.706, 0.17, -0.2], [1.09, 0.875, 0.07, 0.25], [1.6, 0.685, 0.1, 0.1], [1.4, 0.756, 0.06, -0.2]];
  const HOUSE = [1.325, 0.668, 0.708, 0.752, 0.09, 0.062];

  // What a half cell is.
  const SKY = 0, HAZE = 1, FAR = 2, PEAK = 3, WATER = 4, LAND = 5, ROCK = 6, PINE = 7, BARK = 8, ROOF = 9, WALL = 10, FALLS = 11;

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rng = (k) => mulberry32(seed * 7919 + k); // a random source of its own for each part, so one part's draws never shift another's
    const H2 = rows * 2, N = cols * H2, cells = cols * rows;
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N);
    const so = (seed % 97) * 13.7; // where in the noise the seed looks

    // The painting fills the height of the screen, and a wider screen sees
    // more of the world to either side. A screen too narrow for the crane's
    // path shows the painting smaller, with more sky above and more lake below.
    const FW = Math.min(rows * aspect, cols / (CORE[1] - CORE[0])), FH = (FW * 2) / aspect; // columns, and half rows, to a painting height
    const Wp = cols / FW, Hp = H2 / FH; // the screen's width and height in painting heights
    const X0 = Math.max(CORE[1] - Wp / 2, Math.min(CORE[0] + Wp / 2, 0.75)) - Wp / 2, Y0 = -0.45 * Math.max(0, Hp - 1);
    const X = Float32Array.from({ length: cols }, (_, c) => X0 + (c + 0.5) / FW), Y = Float32Array.from({ length: H2 }, (_, h) => Y0 + (h + 0.5) / FH);
    const colOf = (x) => (x - X0) * FW, rowOf = (y) => (y - Y0) * FH; // a place in the painting on screen: a column, and a half row
    const firstRow = (y) => Math.max(0, Math.ceil(rowOf(y) - 0.5)); // the first half row whose middle is at or below y
    // The near shores keep to the edges of a screen wider than the painting,
    // and to its foot on a taller one, so that there is more lake between them.
    const LEFT = Math.min(0, X0), RIGHT = Math.max(0, X0 + Wp - 1.5), DOWN = Math.max(0, Y0 + Hp - 1);

    // ---------- the still scene: lightness and warmth of every half cell ----------
    const sL = new Float32Array(N), sW = new Float32Array(N), kind = new Uint8Array(N), obj = new Uint8Array(N);
    const needle = new Uint8Array(N); // pines on the peaks
    const grain = new Uint8Array(N);  // the glyph wood is drawn with, by which way it runs
    const thr = new Float32Array(N);  // the dither threshold of each half cell
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = X[c], y = Y[h];
      sL[p] = 0.66 + 0.2 * smooth(-0.05, 0.26, y) - 0.17 * smooth(0.3, RIDGE, y) + 0.1 * Math.max(-1, Math.min(1, (x - 0.75) / 0.9)) * (1 - smooth(0.05, 0.4, y));
      sW[p] = 0.12 + 0.3 * smooth(0, 0.3, y) + 0.52 * smooth(0.24, RIDGE, y);
      thr[p] = ((BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16 + 0.35 * hash(c, h + 7)) % 1;
    }
    // Fill the half cells of column c from the top y down to y1 with shade(p, y, depth below the top).
    const column = (c, top, y1, k, id, shade) => {
      for (let h = firstRow(top); h < H2 && Y[h] < y1; h++) { const p = h * cols + c; kind[p] = k; obj[p] = id; shade(p, Y[h], Y[h] - top); }
    };
    // The far hazy shore that the sun sets behind: level under the sun, rising a little away from it.
    for (let c = 0; c < cols; c++) {
      const x = X[c], top = RIDGE - 0.024 * smooth(0.09, 0.3, Math.abs(x - SUN[0])) * noise(x * 7, so + 4);
      column(c, top, 9, HAZE, 1, (p, y, d) => { sL[p] = 0.64 + 0.08 * smooth(0, 0.05, d); sW[p] = 0.52; });
    }
    // The hazy ranges on the left, darker at their crests and fading into haze
    // toward their foot, with faint ridges running down their flanks.
    const summits = RANGES.map(([tops], j) => {
      const r = rng(10 + j), out = tops.slice();
      for (let x = tops[0][0] - 0.14 - 0.1 * r(); x > X0 - 0.4; x -= 0.14 + 0.12 * r()) out.unshift([x, tops[0][1] + 0.05 * (r() - 0.4)]);
      return out;
    });
    const rangeTop = (j, x) => {
      let top = 9;
      for (const [x0, y0] of summits[j]) top = Math.min(top, y0 + 0.55 * Math.abs(x - x0) ** 0.85);
      const o = so + j * 17;
      top += 0.012 * (crag(x * 14, o) - 0.5) + 0.006 * (crag(x * 37, o + 3) - 0.5); // ridges and notches along the crest
      return lerp(top, LAKE + 0.01, smooth(RANGES[j][4] - 0.18, RANGES[j][4], x));
    };
    RANGES.forEach(([, Lc, Lf, Wr], j) => {
      for (let c = 0; c < cols; c++) {
        const x = X[c];
        column(c, rangeTop(j, x), LAKE + 0.01, FAR, 2 + j, (p, y, d) => {
          sL[p] = lerp(Lc, Lf, smooth(0, 0.11, d)) + 0.05 * (noise(x * 26 + d * 20, y * 9 + j) - 0.5) + (0.76 - Lf) * smooth(LAKE - 0.05, LAKE, y);
          sW[p] = Wr + 0.08 * smooth(0, 0.11, d);
        });
      }
    });
    for (let c = 0; c < cols; c++) { // the pale peaks far off in the gap
      const x = X[c];
      let top = 9;
      for (const [x0, y0, w] of PALE) top = Math.min(top, y0 + 0.09 * (Math.abs(x - x0) / w) ** 1.3);
      column(c, top, LAKE + 0.01, FAR, 5, (p, y, d) => { sL[p] = 0.6 + 0.1 * smooth(0, 0.08, d) + 0.04 * (noise(x * 40, y * 6) - 0.5); sW[p] = 0.36; });
    }
    // A spire of rock standing from (x0, y0): blunt at the summit, its half
    // width growing to wb at depth D below it and then nearly sheer, its edges
    // ragged and inked dark. Its face is streaked by the brush and split by dark
    // crevices, lit on the side toward the sun and paler toward its foot where
    // the mist lies. Pines crowd its crown and cling to its edges, and small
    // ones stand on ledges in its face.
    function spire(x0, y0, wb, D, face, pines, id, sd) {
      for (let h = firstRow(y0); h < H2; h++) {
        const y = Y[h], d = y - y0;
        if (y > LAKE + 0.01) break;
        const w = wb * (0.25 + 0.75 * Math.min(1, d / D) ** 0.7) * (1 + 0.25 * (noise(y * 40, sd) - 0.5)), mid = x0 + 0.014 * (noise(y * 8, sd + 7) - 0.5);
        const l = mid - w * (1 + 0.3 * (noise(y * 30, sd + 3) - 0.5)), r = mid + w * (1 + 0.3 * (noise(y * 30, sd + 5) - 0.5));
        const clings = [noise(y * 55, sd + 13) > 1 - 0.7 * pines, noise(y * 55, sd + 17) > 1 - 0.7 * pines]; // pines on its left edge and its right
        for (let c = Math.max(0, Math.ceil(colOf(l) - 0.5)), e = Math.min(cols - 1, Math.floor(colOf(r) - 0.5)); c <= e; c++) {
          const x = X[c], p = h * cols + c, side = (x - (l + r) / 2) / Math.max(1e-4, (r - l) / 2), rim = (side < 0 ? x - l : r - x) * FW; // columns in from its edge
          const crown = d < 0.06 * pines * (0.4 + noise(x * 60, sd + 11)), ledge = rim > 1.5 && d < 0.45 && noise(x * 80 + sd, y * 150) > 0.9 - 0.12 * pines && noise(x * 12 + sd, y * 9) > 0.5;
          kind[p] = PEAK; obj[p] = id; needle[p] = crown || ledge || (rim < 1 && d < 0.4 && clings[side < 0 ? 0 : 1]) ? 1 : 0;
          if (needle[p]) { sL[p] = 0.12 + 0.08 * noise(x * 90, y * 60 + sd); sW[p] = 0.02; continue; }
          const streak = noise(x * 70 + sd, y * 4), crack = Math.abs(noise(x * 28 + sd, y * 1.6 + 5) - 0.5);
          sL[p] = face + 0.16 * (streak - 0.5) - 0.07 * side - 0.24 * (1 - smooth(0.012, 0.04, crack)) - (rim < 1 ? 0.14 : 0) + (0.72 - face) * smooth(0.2, 1, (y - y0) / (LAKE - y0)) ** 1.5;
          sW[p] = 0.06 + 0.22 * clamp01(-side * 0.9 + 0.1);
        }
      }
    }
    {
      const r = rng(1), list = PEAKS.slice();
      for (let x = 1.56 + 0.04 * r(); x < X0 + Wp + 0.15; x += 0.1 + 0.06 * r()) { // more peaks on a wider screen
        list.splice(0, 0, [x, 0.2 + 0.15 * r(), 0.06 + 0.03 * r(), 0.2, 0.55 + 0.06 * r(), 0.25]);
        if (r() < 0.6) list.push([x + 0.06 * (r() - 0.5), 0.38 + 0.12 * r(), 0.06 + 0.03 * r(), 0.18, 0.38 + 0.05 * r(), 0.6]);
      }
      list.forEach(([x0, y0, wb, D, face, pines], j) => spire(x0, y0, wb, D, face, pines, 10 + (j % 200), so + j * 31));
    }
    // The mist at the foot of the peaks: how much of it there can be over each half cell.
    const mistW = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      mistW[p] = 0.85 * smooth(0.8, 0.97, X[c]) * smooth(0.5, 0.63, Y[h]) * (1 - smooth(0.71, 0.775, Y[h]));
    }

    // The lake mirrors the far land and the sky, softly, broken by ripples.
    {
      const rL = sL.slice(), rW = sW.slice();
      for (let p = 0; p < N; p++) if (mistW[p]) { rL[p] += (0.74 - rL[p]) * mistW[p] * 0.6; rW[p] += (0.36 - rW[p]) * mistW[p] * 0.6; }
      for (let h = firstRow(LAKE); h < H2; h++) {
        const hm = Math.round(rowOf(2 * LAKE - Y[h]) - 0.5);
        for (let c = 0; c < cols; c++) {
          const p = h * cols + c, cm = Math.max(0, Math.min(cols - 1, c + Math.round(2 * (noise(c * 0.2, h * 0.8) - 0.5))));
          let L = 0, W = 0, n = 0;
          for (let k = hm - 1; k <= hm + 1; k++) for (let m = Math.max(0, cm - 1); m <= Math.min(cols - 1, cm + 1); m++) if (k >= 0 && k < H2) { L += rL[k * cols + m]; W += rW[k * cols + m]; n++; }
          L = n ? L / n : 0.7; W = n ? W / n : 0.3;
          sL[p] = 0.06 + 0.86 * lerp(L, 0.68, 0.38); sW[p] = W * 0.62; kind[p] = WATER; obj[p] = 0;
        }
      }
    }
    // The low strips of land in the lake, with clumps of trees along their tops.
    const strip = (pts, foot, id) => {
      for (let c = 0; c < cols; c++) {
        const x = X[c];
        if (x < pts[0][0] || x > pts[pts.length - 1][0]) continue;
        const top = along(pts, x) - 0.02 * clamp01(noise(x * 60, id + so) * 2 - 0.8);
        column(c, top, foot, LAND, id, (p, y, d) => { sL[p] = (d < 0.012 ? 0.19 : 0.31) + 0.05 * (noise(x * 40, y * 90) - 0.5); sW[p] = 0.04; });
      }
    };
    strip(SPIT, 0.765, 1);
    strip(ISLE, 0.684, 2);

    // A clump of needles: a ragged, flattened ball, dark, its top lit by the low sun.
    function clump(x, y, rx, ry, id) {
      rx = Math.max(rx, 1 / FW); ry = Math.max(ry, 0.6 / FH);
      for (let h = Math.max(0, Math.floor(rowOf(y - ry * 1.2))), he = Math.min(H2 - 1, Math.ceil(rowOf(y + ry * 1.1))); h <= he; h++) {
        for (let c = Math.max(0, Math.floor(colOf(x - rx * 1.1))), ce = Math.min(cols - 1, Math.ceil(colOf(x + rx * 1.1))); c <= ce; c++) {
          const dx = (X[c] - x) / rx, dy = (Y[h] - y) / ry;
          if (dx * dx + dy * dy + 0.4 * (hash(c * 7 + id, h * 3) - 0.5) > 1) continue;
          const p = h * cols + c, lit = dy < -0.4;
          kind[p] = PINE; obj[p] = id;
          sL[p] = lit ? 0.25 + 0.07 * hash(c, h + 9) : 0.1 + 0.07 * hash(c, h + 5); sW[p] = lit ? 0.16 : 0.02;
        }
      }
    }
    // A flat layer of needles: a row of overlapping clumps, its middle a little higher.
    function pad(x, y, rx, ry, id) {
      const r = rng(100 + id), n = Math.max(2, Math.round((rx / ry) * 0.8));
      for (let j = 0; j < n; j++) {
        const f = (2 * j) / (n - 1) - 1;
        clump(x + rx * f * (1 - 1 / n) + (rx / n) * 0.3 * (r() - 0.5), y + ry * (0.35 * f * f + 0.3 * (r() - 0.5)), (rx / n) * (1.3 + 0.3 * r()), ry * (0.8 + 0.35 * r()), id);
      }
    }
    // A stroke of wood from (x0, y0) to (x1, y1), w0 wide at the start and w1 at the end, lit on its right.
    function wood(x0, y0, x1, y1, w0, w1, id) {
      const c0 = colOf(x0), h0 = rowOf(y0), c1 = colOf(x1), h1 = rowOf(y1), dc = c1 - c0, dh = h1 - h0;
      const steep = Math.abs(dc * 2) < Math.abs(dh) * 1.2, g = steep ? BAR : Math.abs(dh) < Math.abs(dc) * 0.4 ? DASH : dc * dh < 0 ? SLASH : BACK;
      capsule(c0, h0, c1, h1, Math.max(0.55, (w0 * FH) / 2), Math.max(0.5, (w1 * FH) / 2), (p, c, h) => {
        const k = clamp01(((c + 0.5 - c0) * dc + (h + 0.5 - h0) * dh) / (dc * dc + dh * dh || 1)), off = (c + 0.5 - (c0 + dc * k)) / Math.max(0.5, (lerp(w0, w1, k) * FW) / 2);
        kind[p] = BARK; obj[p] = id; grain[p] = g;
        sL[p] = 0.14 + 0.12 * clamp01(off) + 0.05 * hash(c, h + 3); sW[p] = 0.05 * clamp01(off);
      });
    }
    // A small pine whose foot is at (x, y): a crooked trunk, and flat layers of
    // needles up it, wider lower down, two or three as there is room for.
    function smallPine(x, y, size, lean, id) {
      const r = rng(200 + id), tx = x + lean * size * 0.5, ty = y - size * 0.75, n = size * FH > 10 ? 3 : 2, gap = Math.max(2.2 / FH, 0.24 * size);
      wood(x, y, (x + tx) / 2 + 0.1 * size * (r() - 0.5), (y + ty) / 2, size * 0.1, size * 0.07, id);
      wood((x + tx) / 2, (y + ty) / 2, tx, ty, size * 0.07, size * 0.04, id);
      for (let j = 0; j < n; j++) {
        const f = (j + 1) / n;
        pad(tx + size * (0.12 * (r() - 0.5) - 0.15 * lean * f), ty + gap * j, size * (0.12 + 0.34 * f), Math.max(0.6 / FH, 0.075 * size), id);
      }
    }

    // The rocky slope on the right: slabs of grey rock running up to the right, split by dark crevices.
    for (let c = 0; c < cols; c++) {
      const x = X[c] - RIGHT;
      if (x < SLOPE[0][0]) continue;
      const top = along(SLOPE, x) + DOWN + 0.006 * (noise(x * 40, so + 3) - 0.5);
      column(c, top, 9, ROCK, 1, (p, y, d) => {
        const v = y - DOWN, band = noise((x - v * 1.3) * 10, so + 8), cut = Math.abs(noise((x - v * 1.3) * 22, v * 4 + so) - 0.5);
        sL[p] = 0.27 + 0.2 * band + (d < 0.012 ? 0.1 : 0) - 0.16 * (1 - smooth(0.02, 0.06, cut)) - 0.1 * smooth(0.05, 0.3, d);
        sW[p] = 0.04 + 0.1 * band * (1 - smooth(0, 0.1, d));
      });
    }
    // The house among the pines: a dark roof of tiles, its ridge short and
    // horned, its slopes running down and out to eaves that turn up at the
    // corners; walls lit by the sun between dark posts, on a low stone footing.
    {
      const [hx0, ridge, eave, foot, rw, ww] = HOUSE, hx = hx0 + RIGHT, dy = DOWN;
      const roofTop = (f) => ridge + dy + (eave - ridge) * 0.8 * clamp01((f - 0.45) / 0.55) - (f > 0.38 && f < 0.46 ? 0.006 : 0) - 0.01 * smooth(0.85, 1, f);
      const roofFoot = (f) => eave + dy - 0.012 * smooth(0.75, 1, f);
      for (let h = firstRow(ridge + dy - 0.01); h < H2 && Y[h] < foot + dy + 0.012; h++) {
        for (let c = Math.max(0, Math.floor(colOf(hx - rw))), ce = Math.min(cols - 1, Math.ceil(colOf(hx + rw))); c <= ce; c++) {
          const dx = Math.abs(X[c] - hx), f = dx / rw, y = Y[h], p = h * cols + c;
          if (f < 1 && y >= roofTop(f) && y < roofFoot(f)) { kind[p] = ROOF; obj[p] = 1; sL[p] = 0.14 + 0.08 * hash(c, h); sW[p] = 0.03; }
          else if (dx < ww && y >= roofFoot(f) && y < foot + dy) {
            const post = Math.abs((((X[c] - hx + ww) / ((ww * 2) / 3)) % 1) - 0.5) > 0.34; // four posts, three bays
            kind[p] = WALL; obj[p] = 1; sL[p] = post ? 0.16 : y < roofFoot(f) + 0.01 ? 0.45 : 0.82; sW[p] = post ? 0.02 : 0.22;
          } else if (dx < ww * 1.2 && y >= foot + dy && y < foot + dy + 0.012) { kind[p] = ROCK; obj[p] = 1; sL[p] = 0.34; sW[p] = 0.04; }
        }
      }
    }
    SLOPE_PINES.forEach(([x, y, size, lean], j) => smallPine(x + RIGHT, y + DOWN, size, lean, 40 + j));

    // The outcrop on the left: dark boulders, their tops catching the light.
    for (let c = 0; c < cols; c++) {
      const x = X[c] - LEFT;
      if (x > OUTCROP[OUTCROP.length - 1][0]) continue;
      const top = along(OUTCROP, x) + DOWN + 0.008 * (noise(x * 30, so + 5) - 0.5);
      column(c, top, along(SHORE, x) + DOWN + 0.01 * (noise(x * 40, so + 6) - 0.5), ROCK, 2, (p, y, d) => {
        const v = y - DOWN, lump = noise(x * 13, v * 13 + so), seam = crag(x * 9 + v * 5, v * 7 + so);
        sL[p] = 0.13 + 0.13 * lump + (d < 0.01 ? 0.12 : 0) - 0.07 * smooth(0.6, 0.95, seam) + 0.05 * smooth(0, 0.06, d) * (1 - smooth(0.06, 0.3, d));
        sW[p] = d < 0.01 ? 0.12 : 0.03;
      });
    }
    // The waterfall down its face: strands of water between dark rocks,
    // spilling over a ledge, into a little white water at its foot.
    for (let h = 0; h < H2; h++) {
      const y = Y[h] - DOWN;
      if (y < FALL[0][1] || y > FALL[FALL.length - 1][1]) continue;
      let i = 0;
      while (i < FALL.length - 2 && y >= FALL[i + 1][1]) i++;
      const a = FALL[i], b = FALL[i + 1], k = clamp01((y - a[1]) / (b[1] - a[1])), foam = y > 0.962;
      const fx = lerp(a[0], b[0], k) + LEFT, fw = lerp(a[2], b[2], k) * (foam ? 1.5 : 1); // the white water spreads wider
      for (let c = Math.max(0, Math.floor(colOf(fx - fw * 1.2))), ce = Math.min(cols - 1, Math.ceil(colOf(fx + fw * 1.2))); c <= ce; c++) {
        const p = h * cols + c;
        if (Math.abs(X[c] - fx) > fw * (1 + 0.3 * (hash(c, h) - 0.5)) || (kind[p] !== ROCK && !(foam && kind[p] === WATER))) continue;
        if (!foam && fw * FW > 1.5 && (hash(c, 77) > 0.7 || (Math.abs(y - LEDGE) < 0.006 && hash(c, 78) > 0.45))) continue; // rock between the strands, and the ledge
        kind[p] = FALLS; obj[p] = foam ? 2 : 1; sL[p] = 0.8; sW[p] = 0.12;
      }
    }
    // The big pine, and the smaller ones beside it.
    LIMBS.forEach(([w, ...pts], j) => { for (let i = 1; i < pts.length; i++) wood(pts[i - 1][0] + LEFT, pts[i - 1][1] + DOWN, pts[i][0] + LEFT, pts[i][1] + DOWN, w * (1 - (i - 1) / pts.length), w * (1 - i / pts.length) + 0.003, 1); });
    for (let i = 1; i < TRUNK.length; i++) { const [x0, y0, w0] = TRUNK[i - 1], [x1, y1, w1] = TRUNK[i]; wood(x0 + LEFT, y0 + DOWN, x1 + LEFT, y1 + DOWN, w0, w1, 1); }
    PADS.forEach(([x, y, rx, ry], j) => pad(x + LEFT, y + DOWN, rx, ry, 2 + j));
    SMALL.forEach(([x, y, size, lean], j) => smallPine(x + LEFT, y + DOWN, size, lean, 20 + j));

    // The still scene's own characters, where a whole cell is one thing: the
    // brush on the peaks and their pines, the crests of the nearer ranges,
    // trees on the strips of land, the grain of the rock, needles, bark, and
    // the tiles and posts of the house. Each has its colour, and needles the
    // glyph they twitch to.
    const markG = new Uint8Array(cells), markI = new Uint8Array(cells);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const p = r * 2 * cols + c, q = p + cols, k = kind[q], same = kind[p] === k && obj[p] === obj[q];
      const n = hash(c + 31 * seed, r + 101), g = hash(r + 7, c + 13 * seed), L = (sL[p] + sL[q]) / 2, W = (sW[p] + sW[q]) / 2;
      let G = 0, Lm = L, Wm = W;
      if (k === PEAK && same) {
        if (needle[p] && needle[q]) { if (n < 0.5) { G = g < 0.45 ? CARET : g < 0.75 ? STAR : QUOTE; Lm = L + 0.16; Wm = W + 0.06; } }
        else if (!needle[p] && !needle[q] && n < 0.13) { G = g < 0.55 ? BAR : g < 0.8 ? BANG : COLON; Lm = L - 0.17; }
      } else if (k === FAR && obj[q] >= 3 && obj[q] <= 4 && kind[p] !== FAR && n < 0.55) { // a crest of a nearer range
        const x = X[c], j = obj[q] - 2, slope = (rangeTop(j, x + 1 / FW) - rangeTop(j, x - 1 / FW)) * FH;
        G = Math.abs(slope) < 0.35 ? (n < 0.3 ? DASH : LOW) : slope < 0 ? SLASH : BACK; Lm = L - 0.12;
      } else if (k === LAND && kind[p] !== LAND && n < 0.6) { G = g < 0.6 ? CARET : STAR; Lm = 0.12; }
      else if (k === ROCK && same && n < 0.14) {
        const above = r > 0 && kind[p - cols] !== ROCK;
        G = above ? (g < 0.5 ? LOW : DASH) : g < 0.3 ? SLASH : g < 0.55 ? BACK : g < 0.75 ? COLON : DOT;
        Lm = above ? L + 0.12 : g < 0.55 ? L - 0.1 : L + 0.08;
      } else if (k === PINE && (kind[p] === PINE || kind[p] === BARK) && n < 0.78) {
        G = kind[p] !== PINE || obj[p] !== obj[q] ? (g < 0.6 ? CARET : STAR) : g < 0.45 ? WAVE : g < 0.75 ? EQ : g < 0.9 ? DASH : QUOTE;
        Lm = Math.max(L, 0.16) + 0.15; Wm = W + 0.05;
      } else if (k === BARK && same && n < 0.7) { G = grain[q]; Lm = L + 0.12; }
      else if (k === ROOF && same) { G = r > 0 && kind[p - cols] !== ROOF ? DASH : EQ; Lm = L + 0.14; }
      else if (k === WALL && same && sL[q] < 0.3) { G = BAR; Lm = 0.12; }
      if (G) { markG[i] = G; markI[i] = tone(Lm, Wm, 0.5); }
    }

    // ---------- what moves ----------
    // Textures that drift, worked out once with room to slide: the cloud (soft
    // grey masses up high, thin streaks lower down), the mist, and the ripples.
    const slide = (rate) => Math.ceil(rate * LENGTH * FW) + 2;
    const TW = cols + Math.max(slide(CLOUD), slide(MIST), slide(RIPPLE));
    const MASS = new Float32Array(H2 * TW), STREAK = new Float32Array(H2 * TW), FOG = new Float32Array(H2 * TW), RIP = new Float32Array(H2 * TW);
    for (let h = 0; h < H2; h++) {
      const y = Y[h], up = (1 - smooth(0.1, 0.36, y)), band = smooth(0.06, 0.2, y) * (1 - smooth(0.5, 0.59, y));
      for (let j = 0; j < TW; j++) {
        const x = X0 + (j + 0.5) / FW, k = h * TW + j;
        if (up > 0) MASS[k] = up * (0.55 + 0.45 * (1 - smooth(0.2, 1.3, x))) * clamp01((0.6 * noise(x * 2.4 + so, y * 6) + 0.4 * noise(x * 6 + 3, y * 15 + so) - 0.42) * 3);
        if (band > 0) STREAK[k] = band * smooth(0.6, 0.8, noise(x * 1.7 + so + 50, y * 38));
        FOG[k] = 0.6 * noise(x * 7 + so, y * 14) + 0.4 * noise(x * 19, y * 30 + so);
        RIP[k] = noise(x * 5 + h * 3.1, h * 0.61 + so);
      }
    }
    // Lists of the half cells that change from frame to frame.
    const listOf = (test) => { const out = []; for (let p = 0; p < N; p++) if (test(p)) out.push(p); return Int32Array.from(out); };
    const skyCells = listOf((p) => kind[p] === SKY), lakeCells = listOf((p) => kind[p] === WATER);
    const mistCells = listOf((p) => mistW[p] > 0.01 && kind[p] <= LAND), fallCells = listOf((p) => kind[p] === FALLS);
    const DX = Float32Array.from(X, (x) => x - SUN[0]);

    // The ending: the evening mist spreads out from the foot of the peaks over
    // the lake and the land, the sky last, and closes over the sun, and the
    // crane just above it, after everything; then it thins away in patches.
    const coverAt = new Float32Array(N), thinAt = new Float32Array(N);
    {
      const src = [1.12 + RIGHT * 0.5, 0.67], reach = (x, y) => Math.hypot((x - src[0]) * 0.55, (y - src[1]) * 1.3);
      const far = Math.max(reach(X0, Y0), reach(X0 + Wp, Y0), reach(X0, Y0 + Hp), reach(X0 + Wp, Y0 + Hp));
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        const d = clamp01(reach(X[c], Y[h]) / far + 0.16 * (noise(X[c] * 5, Y[h] * 5 + 40) - 0.5));
        const dy = Y[h] - SET, sun = 1 - smooth(SUN[2], SUN[2] * 6, Math.hypot(X[c] - SUN[0], dy > 0 ? dy * 2 : dy)); // how near the sun, where it closes in last
        coverAt[p] = lerp(lerp(T.spread, T.cover - 0.3, d), T.cover, sun);
        const patch = 0.7 * noise(X[c] * 6 + so, Y[h] * 6 + 70) + 0.3 * noise(X[c] * 17, Y[h] * 17 + so);
        thinAt[p] = lerp(lerp(T.cover, T.end - 0.5, clamp01(0.3 * d + 0.7 * patch)), T.cover + 0.15, sun); // the sun fades into the mist as it thins
      }
    }

    // ---------- the crane ----------
    const fL = new Float32Array(N), fW = new Float32Array(N), fog = new Float32Array(N);
    const own = new Uint8Array(N), fix = new Uint8Array(N), ownG = new Uint8Array(cells);
    const xs = [];
    // Fill a polygon, given as [column, half row, ...], calling dot(p, c, h)
    // for each half cell whose middle is inside it.
    function polygon(poly, dot) {
      let top = Infinity, bottom = -Infinity;
      for (let i = 1; i < poly.length; i += 2) { top = Math.min(top, poly[i]); bottom = Math.max(bottom, poly[i]); }
      const n = poly.length >> 1;
      for (let h = Math.max(0, Math.ceil(top - 0.5)), e = Math.min(H2 - 1, Math.floor(bottom - 0.5)); h <= e; h++) {
        const y = h + 0.5;
        xs.length = 0;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const yi = poly[i * 2 + 1], yj = poly[j * 2 + 1];
          if (yi > y !== yj > y) xs.push(poly[i * 2] + ((y - yi) / (yj - yi)) * (poly[j * 2] - poly[i * 2]));
        }
        xs.sort((a, b) => a - b);
        for (let m = 0; m + 1 < xs.length; m += 2) {
          for (let c = Math.max(0, Math.ceil(xs[m] - 0.5)), ce = Math.min(cols - 1, Math.floor(xs[m + 1] - 0.5)); c <= ce; c++) dot(h * cols + c, c, h);
        }
      }
    }
    // Fill a round-ended stroke from (c0, h0) with radius r0 to (c1, h1) with r1, in columns and half rows.
    function capsule(c0, h0, c1, h1, r0, r1, dot) {
      const dc = c1 - c0, dh = h1 - h0, l2 = dc * dc + dh * dh || 1e-9, rr = Math.max(r0, r1);
      for (let h = Math.max(0, Math.floor(Math.min(h0, h1) - rr)), he = Math.min(H2 - 1, Math.ceil(Math.max(h0, h1) + rr)); h <= he; h++) {
        for (let c = Math.max(0, Math.floor(Math.min(c0, c1) - rr)), ce = Math.min(cols - 1, Math.ceil(Math.max(c0, c1) + rr)); c <= ce; c++) {
          const qx = c + 0.5 - c0, qy = h + 0.5 - h0, f = clamp01((qx * dc + qy * dh) / l2), ox = qx - dc * f, oy = qy - dh * f, r = r0 + (r1 - r0) * f;
          if (ox * ox + oy * oy <= r * r) dot(h * cols + c, c, h);
        }
      }
    }

    // The pose being drawn: where the middle of the body is (column, half
    // row), columns and half rows to one of its units, its turns as cosines
    // and sines (heading, pitch, bank, and our looking up at it), its
    // wingbeat (arm and hand angles), how far its wings are spread and how far
    // it has darkened into a silhouette.
    const P = {}, v3 = [0, 0, 0];
    let bc = 0, bh = 0, ku = 0, kh = 0, cY = 1, sY = 0, cP = 1, sP = 0, cB = 1, sB = 0, cE = 1, sE = 0, sA = 0, cA = 1, sH = 0, cH = 1, open = 1, dark = 0;
    // A point of the crane on the screen: its column, half row, and how far beyond the middle of its body it is.
    function at(x, y, z) {
      const y1 = y * cB - z * sB, z1 = y * sB + z * cB; // banked: its left wing down
      const x2 = x * cP - y1 * sP, y2 = x * sP + y1 * cP; // pitched: its bill up
      const ax = x2 * cY - z1 * sY, d = x2 * sY + z1 * cY; // turned: across the screen, and away from us
      v3[0] = bc + ax * ku; v3[1] = bh - (y2 * cE - d * sE) * kh; v3[2] = d * cE + y2 * sE;
      return v3;
    }
    // A point of a wing: u along the body, v out along the span; side 1 is its left wing, -1 its right.
    function wingAt(u, v, side) {
      const o = v * open, w = WRIST * open, y = o <= w ? o * sA : w * sA + (o - w) * sH, z = o <= w ? o * cA : w * cA + (o - w) * cH;
      return at(u - (1 - open) * 0.12 * v, 0.04 + y, side * (0.05 + z));
    }
    const outline = (shape, side) => { const pts = []; for (const [u, v] of shape) { wingAt(u, v, side); pts.push(v3[0], v3[1]); } return pts; };
    const shape3 = (pts, z) => { const out = []; for (const [x, y] of pts) { at(x, y, z); out.push(v3[0], v3[1]); } return out; };
    // Paint for a part of the crane, turning dark as it becomes a silhouette.
    // A nearer part covers the characters drawn on a farther one.
    const dab = (L, W) => (p) => {
      fL[p] = lerp(L, SIL[0], dark); fW[p] = lerp(W, SIL[1], dark); own[p] = 1; fix[p] = 0;
      const i = (((p / cols) | 0) >> 1) * cols + (p % cols);
      if (ownG[i]) { ownG[i] = 0; glyph[i] = 32; }
    };
    // Characters for a part of the crane: anywhere, or only over its own paint.
    const pen = (L, W, heavy, onBody) => (c, r, g) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const i = r * cols + c, p = r * 2 * cols + c;
      if (onBody && !own[p] && !own[p + cols]) return;
      glyph[i] = g; ink[i] = tone(lerp(L, SIL[0], dark), lerp(W, SIL[1], dark), 0.5); bold[i] = heavy; ownG[i] = 1;
    };
    const trace = (pts, put) => { for (let j = 2; j < pts.length; j += 2) line(pts[j - 2], pts[j - 1] / 2, pts[j], pts[j + 1] / 2, put); }; // through [column, half row, ...]

    function drawWing(side, shaded, fine) {
      polygon(outline(WING, side), dab(0.1, 0.02)); // the black flight feathers
      for (const [u0, v0, u1, v1] of FINGERS) { // and the long ones at its tip, spread apart
        wingAt(u0, v0, side); const a = v3[0], b = v3[1];
        wingAt(u1, v1, side); capsule(a, b, v3[0], v3[1], Math.max(0.5, 0.03 * kh), 0.5, dab(0.2, 0.03));
      }
      polygon(outline(COVERT, side), shaded ? dab(0.8, 0.1) : dab(0.95, 0.13)); // and the white coverts over them
      if (!fine) return;
      const feather = pen(0.36, 0.04, 1, true);
      for (const [u0, v0, u1, v1] of FEATHERS) { wingAt(u0, v0, side); const a = v3[0], b = v3[1] / 2; wingAt(u1, v1, side); line(a, b, v3[0], v3[1] / 2, feather); }
      trace(outline(COVERT.slice(0, 5), side), pen(0.66, 0.1, 0, true)); // the leading edge, a fine grey line
    }
    function drawBody(fine) {
      at(0, 0, 0);
      const mid = v3[1], white = dab(0.96, 0.13), shade = dab(0.8, 0.1), fill = (p, c, h) => (h + 0.5 > mid + 0.04 * kh ? shade : white)(p);
      const ring = (f) => { const pts = []; for (let j = 0; j < 12; j++) { at(...f(Math.cos((j * Math.PI) / 6), Math.sin((j * Math.PI) / 6))); pts.push(v3[0], v3[1]); } return pts; };
      polygon(ring((a, b) => [BODY[0] * a, BODY[1] * b, 0]), fill);
      polygon(ring((a, b) => [BODY[0] * a, 0, BODY[2] * b]), fill);
      polygon(ring((a, b) => [0, BODY[1] * a, BODY[2] * b]), fill);
      const black = dab(0.08, 0.01);
      polygon(shape3(BUSTLE, 0.05), black); polygon(shape3(BUSTLE, -0.05), black); // the black bustle over the tail
      if (fine) trace(shape3(BUSTLE.slice(0, 3), 0), pen(0.3, 0.02, 1, true));
    }
    function drawNeck() {
      const black = dab(0.07, 0.01), rn = Math.max(0.55, 0.034 * kh);
      for (let j = 1; j < NECK.length; j++) {
        at(NECK[j - 1][0], NECK[j - 1][1], 0);
        const a = v3[0], b = v3[1];
        at(NECK[j][0], NECK[j][1], 0);
        capsule(a, b, v3[0], v3[1], rn, rn * 0.9, black);
      }
      at(HEAD[0], HEAD[1], 0);
      const hc = v3[0], hh = v3[1], rh = Math.max(0.6, HEAD[2] * kh);
      at(BILL[0][0], BILL[0][1], 0);
      const b0 = v3[0], b1 = v3[1];
      at(BILL[1][0], BILL[1][1], 0);
      line(b0, b1 / 2, v3[0], v3[1] / 2, pen(0.56, 0.3, 0, false)); // the bill
      capsule(hc, hh, hc, hh, rh, rh, (p, c, h) => { // the head, black, with its red crown on top
        black(p);
        if (dark < 0.5 && h + 0.5 < hh - rh * 0.25) fix[p] = h + 0.5 < hh - rh * 0.6 ? RED + 1 : RED;
      });
      if (dark < 0.5 && rh < 1.2) { const c = Math.floor(hc), h = Math.floor(hh - rh); if (c >= 0 && c < cols && h >= 0 && h < H2) { fix[h * cols + c] = RED + 1; own[h * cols + c] = 1; } } // too small to have a top: one red dot
    }
    function drawLegs() {
      const put = pen(0.12, 0.02, 1, false), thick = Math.max(0.5, 0.016 * kh);
      for (const [hx, hy, tx, ty, z] of LEGS) {
        at(hx, hy, z);
        const a = v3[0], b = v3[1];
        at(tx, ty, z);
        if (kh >= 6) capsule(a, b, v3[0], v3[1], thick, thick * 0.8, dab(0.16, 0.03)); // long enough to paint, as dark lines
        line(a, b / 2, v3[0], v3[1] / 2, put);
      }
    }
    function drawCrane(s) {
      pose(s, P);
      bc = colOf(P.x); bh = rowOf(P.y); ku = P.size * FW; kh = P.size * FH;
      cY = Math.cos(P.yaw); sY = Math.sin(P.yaw); cP = Math.cos(P.pitch); sP = Math.sin(P.pitch);
      cB = Math.cos(P.bank); sB = Math.sin(P.bank); cE = Math.cos(P.elev); sE = Math.sin(P.elev);
      sA = Math.sin(P.arm); cA = Math.cos(P.arm); sH = Math.sin(P.hand); cH = Math.cos(P.hand); open = P.open; dark = P.dark;
      if (1.9 * ku < 3.4) { // too small to draw: one dark mark, its wings up, level or down
        const c = Math.floor(bc), r = Math.floor(bh / 2);
        if (c < 0 || c >= cols || r < 0 || r >= rows) return;
        const i = r * cols + c;
        glyph[i] = sA > 0.45 ? VEE : sA < -0.2 ? CARET : DASH; ink[i] = tone(SIL[0], SIL[1], 0.5); bold[i] = 1; ownG[i] = 1;
        return;
      }
      const fine = kh >= 8;
      const wingDepth = (side) => wingAt(-0.1, 0.45, side)[2], far = wingDepth(1) > wingDepth(-1) ? 1 : -1;
      const parts = [
        [wingDepth(far), () => drawWing(far, true, fine)], [wingDepth(-far), () => drawWing(-far, false, fine)], [0, () => drawBody(fine)],
        [at(0.4, 0.08, 0)[2], drawNeck], [at(-0.45, -0.08, 0)[2], drawLegs],
      ];
      parts.sort((a, b) => b[0] - a[0]); // the farthest part first
      for (const [, draw] of parts) draw();
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        fL.set(sL); fW.set(sW); own.fill(0); fix.fill(0); ownG.fill(0); fog.fill(0);

        // The sky: its gradient deepening toward orange near the horizon, the
        // drifting cloud, the sun's glow, and the sun, cut off by whatever
        // stands in front of the sky.
        const sunY = sunAt(s), deep = smooth(T.sink, T.set, s), rim = SUN[2] + 0.5 / FH;
        {
          const dc = CLOUD * t * FW, di = Math.floor(dc), df = dc - di;
          for (let n = 0; n < skyCells.length; n++) {
            const p = skyCells[n], h = (p / cols) | 0, c = p - h * cols, y = Y[h], j = h * TW + c + di;
            const m = MASS[j] + (MASS[j + 1] - MASS[j]) * df, st = STREAK[j] + (STREAK[j + 1] - STREAK[j]) * df, low = smooth(0.25, RIDGE, y);
            let L = sL[p], W = sW[p];
            L += (0.58 - L) * m * 0.7; W += (0.13 - W) * m * 0.6;
            L -= 0.08 * st; W += st * lerp(-0.1, 0.25, low);
            L -= 0.05 * deep * low; W += 0.14 * deep * low;
            const dx = DX[c], dy = y - sunY, d2 = dx * dx + dy * dy, g = 1 / (1 + d2 / 0.006);
            L += 0.1 * g; W += 0.08 * g;
            if (d2 < rim * rim) { const k = clamp01((rim - Math.sqrt(d2)) * FH); L = lerp(L, 0.99, k); W = lerp(W, 0.36, k); }
            fL[p] = L; fW[p] = W;
          }
        }
        // The lake: ripple lines drifting, and the sun's path shimmering down
        // it, shorter and dimmer as the sun goes down.
        {
          const dr = RIPPLE * t * FW, ri = Math.floor(dr), rf = dr - ri, beat = Math.floor(t / SHIMMER);
          const shown = 1 - 0.5 * smooth(T.sink, T.set, s), reach = lerp(0.5, 0.28, smooth(T.sink, T.set, s)) + DOWN * 0.5;
          for (let n = 0; n < lakeCells.length; n++) {
            const p = lakeCells[n], h = (p / cols) | 0, c = p - h * cols, y = Y[h], j = h * TW + c - ri + TW - cols - 2;
            const rp = RIP[j] + (RIP[j - 1] - RIP[j]) * rf, far = y - LAKE;
            let L = sL[p] + 0.07 * (rp - 0.5), W = sW[p] + 0.05 * deep;
            const w = 0.025 + 0.2 * far, dx = Math.abs(DX[c]);
            if (dx < w) {
              let k = clamp01(1.5 * (1 - dx / w)) * (1 - smooth(0, reach, far)) * shown;
              if (hash(c >> 1, h * 7 + beat) < 0.2 + 0.55 * (dx / w)) k *= 0.3; // broken into glints that come and go
              L = lerp(L, 0.95, k); W = lerp(W, 0.5, k);
            }
            fL[p] = L; fW[p] = W;
          }
        }
        // The mist at the foot of the peaks, drifting.
        {
          const dm = MIST * t * FW, mi = Math.floor(dm), mf = dm - mi;
          for (let n = 0; n < mistCells.length; n++) {
            const p = mistCells[n], h = (p / cols) | 0, c = p - h * cols, j = h * TW + c + mi;
            const m = mistW[p] * smooth(0.32, 0.7, FOG[j] + (FOG[j + 1] - FOG[j]) * mf);
            fL[p] += (0.75 - fL[p]) * m; fW[p] += (0.36 - fW[p]) * m; fog[p] = m;
          }
        }
        // The waterfall, running down.
        {
          const run = Math.floor(FLOW * t * FH);
          for (let n = 0; n < fallCells.length; n++) {
            const p = fallCells[n], h = (p / cols) | 0, c = p - h * cols;
            fL[p] = obj[p] === 2 ? 0.72 + 0.16 * hash(c + run, h) : 0.45 + 0.4 * hash(c, Math.floor((h - run) / 2)); // streaks running down, white water churning at the foot
          }
        }
        drawCrane(s);

        // The ending: the mist spreads, takes the sun and the crane last, and thins away.
        const ending = s > T.spread;
        if (ending) {
          const dm = MIST * t * FW, mi = Math.floor(dm);
          for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
            const e = smooth(coverAt[p], coverAt[p] + 0.3, s), tex = FOG[h * TW + c + mi];
            fL[p] += (HAZE_L + 0.1 * (tex - 0.5) - fL[p]) * e; fW[p] += (HAZE_W - fW[p]) * e;
            if (e > 0.5) fix[p] = 0;
            fog[p] = Math.max(fog[p], e * 1.2);
            const a = 1 - smooth(thinAt[p], thinAt[p] + 0.3, s);
            if (a < 1) fog[p] = 2 + a; // thinning: its paint is see-through
          }
        }

        for (let p = 0; p < N; p++) { // into the palette, dithered
          if (fog[p] >= 2) { const a = Math.floor((fog[p] - 2) * 8 + thr[p]); paint[p] = a > 0 ? THIN + Math.min(8, a) : 0; continue; }
          paint[p] = fix[p] || tone(fL[p], fW[p], thr[p]);
        }

        // The characters.
        const cloudSlide = Math.floor(CLOUD * t * FW), ripSlide = Math.floor(RIPPLE * t * FW), mistSlide = Math.floor(MIST * t * FW);
        const flow = Math.floor((FLOW * t * FH) / 2), beat = Math.floor(t / SHIMMER), twitch = Math.floor(t / TREMBLE);
        for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
          const p = r * 2 * cols + c, q = p + cols, m = Math.max(fog[p], fog[q]);
          if (m >= 2) { glyph[i] = 32; continue; } // thinning away
          if (ownG[i]) { if (m > 0.7 && ending) glyph[i] = 32; continue; }
          if (own[p] || own[q]) continue;
          if (m > 0.55) { // a wisp, drifting with the mist it is in
            const slot = Math.floor((c + mistSlide) / 3);
            if (hash(slot, r * 7 + 3) < 0.05) { glyph[i] = hash(slot, r + 9) < 0.6 ? WAVE : DASH; ink[i] = tone(fL[q] - 0.08, fW[q], 0.5); }
            continue;
          }
          if (markG[i]) {
            let G = markG[i];
            if (TWITCH[G] && kind[q] === PINE && hash(c * 3 + twitch, r) < 0.16 + 0.12 * Math.sin(c * 0.31 + r * 0.7 + t * 5)) G = TWITCH[G];
            glyph[i] = G; ink[i] = markI[i]; continue;
          }
          const k = kind[q];
          if (k !== kind[p]) continue;
          if (k === SKY) { // short strokes along the streaks of cloud, drifting with them
            const j = (r * 2 + 1) * TW + c + cloudSlide;
            if (STREAK[j] > 0.35 && hash(Math.floor((c + cloudSlide) / 2), r + 300) < 0.3) { glyph[i] = hash(c + cloudSlide, r) < 0.5 ? DASH : WAVE; ink[i] = tone(fL[q] - 0.08, fW[q] + 0.1, 0.5); }
          } else if (k === WATER) { // ripple lines, and glints in the sun's path
            if (fL[q] > 0.86 && hash(c, r * 31 + beat) < 0.4) { glyph[i] = hash(c, r + beat) < 0.5 ? DASH : EQ; ink[i] = tone(0.98, 0.3, 0.5); }
            else {
              const slot = Math.floor((c - ripSlide) / 4), h = hash(slot, r + 1100);
              if (h < 0.24 && c - ripSlide - slot * 4 < 2 + h * 9) { glyph[i] = h < 0.13 ? DASH : h < 0.19 ? WAVE : LOW; ink[i] = tone(fL[q] + (h < 0.16 ? 0.1 : -0.1), fW[q], 0.5); }
            }
          } else if (k === FALLS) { // water running down, and white water at the foot
            const f = hash(c, r - flow);
            if (f < 0.6) { glyph[i] = obj[q] === 2 ? (f < 0.3 ? WAVE : DOT) : f < 0.3 ? BAR : f < 0.45 ? COLON : HIGH; ink[i] = tone(0.97, 0.08, 0.5); }
          }
        }
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: the crags of the ranges and the peaks, the lie
  // of the cloud and the mist, the ripples and the brushwork. `freezeAt`
  // holds one moment (in seconds) on screen. Reduced motion holds the first
  // moment, the crane with its wings raised high.
  const film = { length: LENGTH, still: 0.1, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
