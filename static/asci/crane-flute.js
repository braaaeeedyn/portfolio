/*
 * The flute and the cranes: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="crane-flute.js"></script>
 *   <script>CraneFlute.play().then(showThePage);</script>
 *
 * A splash-ink painting on beige paper, in black ink, grey wash and white,
 * with red only on the cranes' crowns and on the seals. An old man with
 * white hair in a topknot, a long white beard and white robes over black sits on top
 * of a dark craggy peak, playing a bamboo flute toward the right. The wind
 * blows from the right, so his hair, his beard and his robes stream to the
 * left. One enormous black stroke of dry brush sweeps round the upper right
 * like a whirlwind and turns slowly clockwise. Five red-crowned cranes beat
 * their wings in their places, then fly one wide clockwise circle round him,
 * evenly spaced; he tilts the flute up a little, and they tighten the circle
 * and spiral up into the upper half while the swirl turns faster. Then the
 * swirl spins up and sweeps round the picture, gathering it into splatter
 * that whirls off, the cranes climb out of the top, and the paper thins to
 * show the page, the old man playing to the last. The calligraphy (brush
 * marks, not writing) and the red seals never move. Five seconds (LENGTH).
 *
 * The camera never moves. The whole of it is a pure function of time:
 * createScene().render(t) fills a grid of characters and the colours behind
 * them, and the stage (ascii-stage.js) paints that grid on a canvas.
 */
const CraneFlute = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description.
  const T = {
    circle: 2.0, // the cranes leave their places and fly a wide clockwise circle round the old man
    climb: 7.0,  // he tilts the flute up; the circle tightens and spirals upward; the swirl turns faster
    high: 9.5,   // all five are in the upper half, still circling and climbing
    clip: 10.0,  // the clip is over: the swirl spins up and sweeps the painting away
    end: 11.2,   // and the page shows
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays as gentle as the description has it.
  const BEAT = 1.5;    // seconds to one wingbeat
  const WAVE = 0.45;   // waves a second running out along the hair, the beard and the robes
  const SWAY = 3.4;    // seconds to one slow sway of his head
  const STEP = 0.45;   // seconds between the steps of his fingers on the flute
  const DRIFT = 0.016; // painting heights a second that the mist drifts to the left

  // How far the swirl has turned, in degrees clockwise, by story time s:
  // slowly, a little faster from T.climb, then after T.clip spinning up, in
  // about SPUN story seconds, to SPIN degrees a second, until it has swept the
  // whole picture.
  const SLOW = 4, FAST = 8, SPIN = 760, SPUN = 0.2;
  const ramp = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return (b - a) * u * u * u * (1 - u / 2) + Math.max(0, x - b); }; // how far a speed easing from 0 to 1 between a and b has carried by x
  const turn = (s) => SLOW * s + (FAST - SLOW) * ramp(T.climb - 0.5, T.climb + 0.5, s) + (s > T.clip ? SPIN * (s - T.clip - SPUN * (1 - Math.exp((T.clip - s) / SPUN))) : 0);
  const DEG = Math.PI / 180;

  // Colours. `swatch` adds a run of colours to INK and gives the index of the first.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const along = (stops, x) => { // the colour at x on a ramp of [place, colour] stops
    let i = 1;
    while (i < stops.length - 1 && x > stops[i][0]) i++;
    const [a, from] = stops[i - 1], [b, to] = stops[i], f = clamp01((x - a) / (b - a)), A = rgb(from), B = rgb(to);
    return A.map((v, j) => v + (B[j] - v) * f);
  };
  // Ink on the paper, from warm black through the grey of the wash to the
  // beige of the paper; and the same lightnesses neutral, rising to the white
  // of the cranes and the robes. Every colour but the reds is a mix of the two.
  const PAPER = [[0, '#1b1815'], [0.2, '#34302b'], [0.42, '#5f5850'], [0.64, '#938a7d'], [0.8, '#bcb19f'], [0.9, '#d8ccb7'], [1, '#e8dfcc']];
  const WHITE = [[0, '#1b1a19'], [0.2, '#353331'], [0.42, '#615e5a'], [0.64, '#97948e'], [0.8, '#c4c1ba'], [0.9, '#e1ded7'], [1, '#fbf9f4']];
  const NL = 26, NC = 3; // steps of lightness, and steps from the paper's beige to white
  const mix = (L, C) => { const a = along(PAPER, L), b = along(WHITE, L); return a.map((v, j) => Math.round(v + (b[j] - v) * C)); };
  const TONE = swatch(...Array.from({ length: NL * NC }, (_, i) => '#' + mix(Math.floor(i / NC) / (NL - 1), (i % NC) / (NC - 1)).map((v) => v.toString(16).padStart(2, '0')).join('')));
  const RED = swatch('#9c2320', '#c8312a'); // the cranes' crowns, in shade and lit
  const SEAL = swatch('#8a2a21', '#a8382c', '#c0564a', '#b98472'); // the seals: rim, body, a lighter fleck, and the faded one
  // The painting thinning away at the end: six of its colours, each in seven strengths short of solid.
  const FADE = [[0.04, 0], [0.3, 0], [0.56, 0], [0.8, 0], [0.9, 0], [1, 1]];
  const THIN = swatch(...FADE.flatMap(([L, C]) => Array.from({ length: 7 }, (_, a) => `rgba(${mix(L, C).join(',')},${((a + 1) / 8).toFixed(3)})`)));
  const tone = (L, C = 0) => TONE + Math.max(0, Math.min(NL - 1, Math.round(L * (NL - 1)))) * NC + Math.max(0, Math.min(NC - 1, Math.round(C * (NC - 1))));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const PAPER_L = 0.84; // how light the bare paper is

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, BANG, COLON, HAT, TILDE] = code("|/\\_-'`,.!:^~");
  const SCRAWL = code('!;:|+=^~-'); // stroke-like characters for brush marks too small to draw stroke by stroke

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

  // The painting is measured in its own heights: x across from its left edge
  // (it is PW wide), y down from its top.
  const PW = 735 / 835;

  // The great swirl turns about SWIRL. In its own frame angles are degrees
  // clockwise from straight up about that centre (past 360 to carry on round)
  // and radii are painting heights. Each stroke of the brush is [angle,
  // radius, half width] at points along it, how dark, and how dry: the main
  // stroke, from the top left over the top, heaviest down the right side and
  // thinning into splatter at the lower right; the hooked flourish it starts
  // from; a grey wash along its outside; and a thin dry stroke inside it.
  const SWIRL = [0.58, 0.3];
  const STROKES = [
    { at: [[298, 0.362, 0.005], [318, 0.346, 0.016], [338, 0.318, 0.026], [362, 0.29, 0.045], [390, 0.262, 0.075], [428, 0.25, 0.095], [468, 0.256, 0.09], [498, 0.272, 0.065], [526, 0.285, 0.025]], L: 0.05, dry: 0.2 },
    { at: [[281, 0.35, 0.003], [284, 0.38, 0.01], [292, 0.412, 0.013], [303, 0.425, 0.009], [313, 0.42, 0.002]], L: 0.08, dry: 0.3 },
    { at: [[350, 0.36, 0.004], [390, 0.35, 0.022], [440, 0.355, 0.028], [490, 0.36, 0.02], [520, 0.365, 0.005]], L: 0.4, dry: 0.5 },
    { at: [[385, 0.14, 0.002], [410, 0.132, 0.009], [450, 0.135, 0.01], [478, 0.15, 0.003]], L: 0.18, dry: 0.42 },
  ];

  // The five cranes as the painting has them: the middle of the body (across,
  // down), size (painting heights to a crane's unit; spread, a crane is 1.7
  // units from wingtip to wingtip), the way it faces on the screen (degrees:
  // 0 to the right, 90 up), how far it faces away from us, where in its
  // wingbeat it is, and how much of its back we see against its side.
  const FIVE = [
    [0.228, 0.772, 0.28, 32, 0.3, 0.3, 0.35], // the largest, in the foreground at the lower left, flying toward the upper right
    [0.23, 0.352, 0.16, 58, 0.45, 0.1, 0.5],  // at the left, climbing to the right, its wings raised
    [0.355, 0.188, 0.12, 172, 0.4, 0.5, 0.6], // the smaller one above, left of the middle, heading left
    [0.647, 0.182, 0.21, 145, 0.45, 2.0, 1.6], // at the upper right, wings spread wide, neck stretched to the left
    [0.733, 0.43, 0.18, 248, 0.4, 2.6, 0.6],  // on the right side, diving
  ];
  const STRAY = [0.695, 0.64, 0.034, 165, 0.35, 1.1, 0.6]; // the tiny far crane by the pagoda, which is not one of the five
  // The circle they fly: its middle and its radii across and down, then where it
  // has risen to and tightened to as they spiral up. NEAR is the angle (degrees
  // clockwise from straight up) of the part of the circle nearest us, before
  // and after the climb: they are larger there, and drawn in front of the old
  // man. It turns from the lower left to the top as the circle rises past
  // him, so that the circle's lower side passes behind him, not across him.
  const RING = [0.48, 0.42, 0.31, 0.29], HIGH_RING = [0.48, 0.13, 0.2, 0.055], NEAR = [225, 360];
  const MID = 0.13;  // a crane's size on the circle, before its own size and its nearness are taken into account
  const VIEW = 0.9;  // how much of their backs we see as they circle, so that both wings show
  const AWAY = 0.4;  // how far away from us they face as they fly

  // A red-crowned crane in its own units: x forward, y up from its back, z out
  // to its side, from the middle of its body. Its neck in flight is four
  // points from the root to the head, then where its bill points; a wing
  // spread full is [along the body, out from it]: the white inner wing, the
  // black band along its trailing edge, and the black tip beyond it.
  const NECK = [[0.17, 0.04], [0.36, 0.07], [0.55, 0.085], [0.74, 0.085], [1.12, 0]];
  const INNER = [[0.07, 0.06], [0.13, 0.42], [0.073, 0.6], [-0.217, 0.6], [-0.25, 0.5], [-0.22, 0.24], [-0.13, 0.06]];
  const BAND = [[-0.14, 0.07], [-0.165, 0.3], [-0.155, 0.6], [-0.217, 0.6], [-0.25, 0.5], [-0.22, 0.24], [-0.13, 0.06]];
  const TIP = [[0.073, 0.6], [-0.01, 0.86], [-0.17, 0.74], [-0.217, 0.6]];
  const PLUMES = [[-0.38, 0.01], [-0.37, -0.03], [-0.34, -0.06], [-0.3, -0.05]]; // the black plumes over its tail, trailing
  const LEGS = [[0.02, -0.07, -0.36, -0.06, -0.74, -0.1, 0.03], [0.02, -0.07, -0.35, -0.1, -0.72, -0.13, -0.03]]; // hip, knee, foot, side: trailing behind

  // The old man, measured in the painting. FIG draws him larger about his
  // chest, so that his face, beard, topknot, flute and hands read on a short
  // screen; the hair and robe ends streaming behind him are drawn only TAILS
  // times larger, so that they reach no further than they do.
  const FIG = 1.5, TAILS = 1.25, CHEST = [0.425, 0.39];
  const HEAD = [0.404, 0.31], MOUTH = [0.437, 0.325]; // the middle of his head, and his lips, where the flute is
  // His head is too small for shapes to draw it, so it is placed by hand, one
  // character to a half cell where the painting is 120 half rows tall, facing
  // right: the dark topknot (K), white hair (H) with grey in it (h), and the
  // long white beard (W) with grey strands (w), which the wind bends below
  // his chin. M is his lips. His face is left vague, as in the other films: a
  // pale shape (F), shaded toward his hair and over his cheek (f), with no
  // line round it, no nose but a soft bump in the profile (f again), and his
  // eye its one mark: at E it is painted as face, and the eye laid on it after.
  const PORTRAIT = [
    '...KK........',
    '..KKKK.......',
    '..hHHHHfF....',
    '.hHHHHHfFFF..',
    '.HHHHHHfFFFF.',
    'hHHhHHHfFFEF.',
    'hHHHHHHfFFFF.',
    'hHHHhHHfFFFFf',
    'hHHHHHWWfFFF.',
    '.hHHHWWWWWFF.',
    '.hHHWWWWWWWM.',
    '..hWWWWWWWW..',
    '..WWWWwWWW...',
    '...WWWWWW....',
    '...WWwWWW....',
    '....WWWW.....',
    '....WWW......',
    '.....W.......',
  ];
  const INKS = { K: [0.2, 0, 2], H: [0.9, 1, 1], h: [0.76, 1, 1], F: [1, 0, 4], f: [0.96, 0, 4], E: [1, 0, 4], W: [1, 1, 1], w: [0.86, 1, 1], M: [1, 1, 1] }; // lightness, whiteness, and whether it is pale (1), dark (2), or pale and never outlined (4)
  const ARMS = [0.78, 0, 1]; // his bare forearms
  const spot = (ch) => { const j = PORTRAIT.findIndex((r) => r.includes(ch)); return [PORTRAIT[j].indexOf(ch), j]; };
  const LIPS = spot('M'), EYE = spot('E');
  const FLUTE = 0.11, RISE = 4, TILT = 9;   // its length; how many degrees it rises to the right, and how many more from T.climb
  const HANDS = [0.38, 0.65];               // how far along it each hand holds it
  const UNDER = [[0.391, 0.336], [0.413, 0.342], [0.407, 0.39], [0.404, 0.44], [0.384, 0.474], [0.358, 0.478], [0.363, 0.42], [0.374, 0.368]]; // the black robe beneath, over his back
  const COLLAR = [[0.394, 0.336], [0.444, 0.338], [0.43, 0.372], [0.416, 0.4], [0.406, 0.38]]; // and showing at his neck and chest, round the beard
  const TORSO = [[0.41, 0.342], [0.428, 0.348], [0.446, 0.362], [0.452, 0.395], [0.5, 0.415], [0.5, 0.452], [0.405, 0.455], [0.402, 0.4]]; // the white robe over his chest
  const SLEEVES = [ // hanging from his raised forearms: the far one, and the near one in front of his chest
    [[0.497, 0.356], [0.512, 0.35], [0.52, 0.37], [0.53, 0.41], [0.534, 0.45], [0.52, 0.462], [0.505, 0.452], [0.498, 0.4]],
    [[0.445, 0.362], [0.465, 0.352], [0.473, 0.37], [0.483, 0.41], [0.488, 0.44], [0.475, 0.454], [0.458, 0.447], [0.449, 0.4]],
  ];
  const ELBOWS = [[0.461, 0.357], [0.505, 0.354]]; // where his forearms leave the sleeves, the near one and the far one
  const LAP = [[0.378, 0.447], [0.45, 0.444], [0.52, 0.447], [0.545, 0.458], [0.55, 0.478], [0.535, 0.494], [0.47, 0.502], [0.4, 0.502], [0.366, 0.484]]; // his crossed legs
  const HEM = [[0.356, 0.48], [0.53, 0.487], [0.548, 0.505], [0.49, 0.518], [0.41, 0.518], [0.348, 0.508]]; // the robe spread over the rock
  const FOLDS = [[[0.432, 0.4], [0.445, 0.452]], [[0.4, 0.466], [0.47, 0.462], [0.536, 0.47]], [[0.372, 0.496], [0.45, 0.5], [0.524, 0.497]]]; // long folds of the white robe
  // The ends of his robe streaming to the left from his back: [root across,
  // down, length, how far it falls, half width at the root, lightness].
  const RIBBONS = [[0.37, 0.4, 0.24, 0.04, 0.011, 0.22], [0.36, 0.44, 0.22, 0.08, 0.011, 0.3], [0.35, 0.47, 0.14, 0.05, 0.009, 0.4], [0.37, 0.5, 0.12, 0.035, 0.008, 0.62]];

  // The peak under him: its top from left to right, and its two sides going down [across, down].
  const PEAK_TOP = [[0.29, 0.6], [0.32, 0.565], [0.36, 0.548], [0.45, 0.542], [0.53, 0.54], [0.57, 0.535], [0.6, 0.53], [0.625, 0.545], [0.645, 0.59]];
  const PEAK_LEFT = [[0.29, 0.6], [0.27, 0.65], [0.235, 0.74], [0.19, 0.84], [0.14, 0.94], [0.1, 1.04], [0.04, 1.25]];
  const PEAK_RIGHT = [[0.645, 0.59], [0.65, 0.7], [0.665, 0.8], [0.69, 0.9], [0.72, 1.0], [0.76, 1.25]];
  const PINES = [[0.6, 0.53, 0.03], [0.632, 0.552, 0.022], [0.652, 0.664, 0.03], [0.666, 0.744, 0.027], [0.52, 0.77, 0.042], [0.44, 0.83, 0.034], [0.585, 0.872, 0.048], [0.63, 0.945, 0.04], [0.36, 0.92, 0.032], [0.33, 0.59, 0.02]];

  // Calligraphy: the two columns of the poem as brush marks, [across, top, how
  // many, mark height, mark width] (the small dated, signed column beside them
  // is left out); and strokes a mark is made of, in a unit box [x0, y0, x1, y1].
  const SCRIPT = [[0.128, 0.026, 4, 0.034, 0.034], [0.078, 0.046, 4, 0.034, 0.03]];
  const MARKS = [
    [0.1, 0.18, 0.9, 0.12], [0.14, 0.5, 0.86, 0.46], [0.08, 0.86, 0.94, 0.8],
    [0.5, 0.02, 0.5, 0.98], [0.24, 0.12, 0.2, 0.9], [0.76, 0.1, 0.8, 0.92],
    [0.55, 0.4, 0.06, 0.96], [0.45, 0.4, 0.96, 0.96], [0.42, 0.0, 0.58, 0.14], [0.78, 0.24, 0.6, 0.6],
  ];
  // The seals: [left, top, width, height, kind]: solid, faded, and the outlined one at the lower right.
  const SEALS = [[0.026, 0.302, 0.014, 0.013, 0], [0.028, 0.32, 0.011, 0.015, 1], [0.836, 0.956, 0.026, 0.026, 2]];

  // A piecewise-straight function through points [x, y], level beyond its ends.
  const through = (pts, x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
    return pts[pts.length - 1][1];
  };
  const flip = (pts) => pts.map(([a, b]) => [b, a]);

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2;     // the picture is cols x H2 half cells, each roughly square
    const U = rows * aspect, Wu = cols / U; // columns to one screen height, and the screen's width in screen heights
    // The painting is as tall as the screen where its width fits, and as wide
    // as the screen where it does not, in the middle either way; beyond it the
    // world goes on. k is screen heights to a painting height.
    const k = Math.min(1, Wu / PW), x0 = (Wu - PW * k) / 2, y0 = (1 - k) / 2;
    const pu = U * k, ph = H2 * k; // columns and half rows to a painting height
    const PX = Float32Array.from({ length: cols }, (_, c) => ((c + 0.5) / U - x0) / k); // the middle of each column, in the painting's terms
    const PY = Float32Array.from({ length: H2 }, (_, h) => ((h + 0.5) / H2 - y0) / k);  // and of each half row
    const colOf = (x) => (x * k + x0) * U, halfOf = (y) => (y * k + y0) * H2;       // and back, as continuous columns and half rows
    const left = -x0 / k, right = (Wu - x0) / k, top = -y0 / k, bottom = (1 - y0) / k; // the screen's edges

    const glyph = new Uint8Array(cols * rows), ink = new Uint8Array(cols * rows), bold = new Uint8Array(cols * rows), paint = new Uint8Array(N);
    // Each frame is built as the lightness of every half cell, how far from the
    // paper's beige to white it is, how solid it is, a colour that overrides
    // the rest (the reds), and the layer that painted it last; a character is
    // dropped if something drawn after it covers its cell.
    const lum = new Float32Array(N), chroma = new Float32Array(N), alpha = new Float32Array(N), fix = new Uint8Array(N), lay = new Uint8Array(N);
    const glyphLay = new Uint8Array(cols * rows);
    // The layers, back to front. The cranes beyond him take 4 to 8 and those in front 14 to 18.
    const BACKDROP = 1, ROCK = 2, SWIRLED = 3, STREAMING = 11, MAN = 12, SCRIPTED = 20, FLUNG = 30;
    const xs = [];

    // Fill a polygon, given as [column, half row, ...], calling dot(p, c, h)
    // for each half cell whose middle is inside it.
    function polygon(poly, dot) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 1; i < poly.length; i += 2) { lo = Math.min(lo, poly[i]); hi = Math.max(hi, poly[i]); }
      const n = poly.length >> 1;
      for (let h = Math.max(0, Math.ceil(lo - 0.5)), e = Math.min(H2 - 1, Math.floor(hi - 0.5)); h <= e; h++) {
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
    const onScreen = (pts) => pts.flatMap(([x, y]) => [colOf(x), halfOf(y)]); // a shape given in the painting, put on the screen
    const cellOf = (p) => ((p / cols / 2) | 0) * cols + (p % cols);
    const each = (xa, ya, xb, yb, fn) => { // every half cell in a box of the painting: fn(p, x, y, c, h)
      for (let h = Math.max(0, Math.floor(halfOf(ya))), he = Math.min(H2 - 1, Math.ceil(halfOf(yb))); h <= he; h++) {
        for (let c = Math.max(0, Math.floor(colOf(xa))), ce = Math.min(cols - 1, Math.ceil(colOf(xb))); c <= ce; c++) fn(h * cols + c, PX[c], PY[h], c, h);
      }
    };

    // ---- The painting at rest: everything that never moves, worked out once.
    // How light each half cell is, the layer it is on, how much of the
    // drifting mist can lie over it; and the grain of the paper, a fixed
    // threshold for each half cell to dither between tones.
    const base = new Float32Array(N), baseLay = new Uint8Array(N).fill(BACKDROP), mistW = new Float32Array(N);
    const thr = new Float32Array(N), order = new Float32Array(N);
    const mark = new Uint8Array(cols * rows), markInk = new Uint8Array(cols * rows); // the painting's own still characters
    for (let h = 0, p = 0; h < H2; h++) {
      const y = PY[h];
      for (let c = 0; c < cols; c++, p++) {
        const x = PX[c];
        base[p] = PAPER_L + 0.035 * (noise(x * 5 + 31, y * 5) - 0.5) + 0.025 * (noise(x * 17, y * 17 + 9) - 0.5) - 0.08 * smooth(0.55, 0.9, noise(x * 2.2 + 5, y * 2.2 + 3)); // paper, with soft clouds of grey wash
        order[p] = (BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16;
        thr[p] = (order[p] + 0.7 * hash(c, h + 7)) % 1;
      }
    }

    // Misty mountains, palest first: [across, top, half width, how steeply
    // their flanks fall, how dark the ridge is, how far down they fade into
    // the mist]. The painting's own stand where it has them; a wider screen
    // has more beyond its edges, never the same twice.
    const crags = [
      [0.03, 0.345, 0.05, 0.05, 0.42, 0.28], [0.11, 0.395, 0.05, 0.08, 0.66, 0.12], [0.165, 0.43, 0.04, 0.06, 0.72, 0.1], // the cliffs on the left
      [0.61, 0.385, 0.05, 0.1, 0.72, 0.13], [0.67, 0.41, 0.045, 0.08, 0.68, 0.12], // behind him to the right
      [0.765, 0.645, 0.018, 0.05, 0.6, 0.12], [0.795, 0.63, 0.025, 0.06, 0.55, 0.12], [0.835, 0.652, 0.02, 0.05, 0.6, 0.11], [0.865, 0.672, 0.025, 0.04, 0.64, 0.1], // pinnacles beyond the pagoda
    ];
    for (let x = -R(0.02, 0.06); x > left - 0.1; x -= R(0.05, 0.17)) crags.push([x, R(0.25, 0.62), R(0.025, 0.09), R(0.04, 0.2), R(0.4, 0.78), R(0.12, 0.3)]);
    for (let x = PW + R(0.03, 0.08); x < right + 0.1; x += R(0.05, 0.17)) crags.push([x, R(0.45, 0.72), R(0.02, 0.07), R(0.04, 0.16), R(0.45, 0.76), R(0.08, 0.2)]);
    if (top < -0.05) for (let x = R(0.05, 0.2); x < PW; x += R(0.15, 0.3)) crags.push([x, R(-0.25, -0.1), R(0.03, 0.06), 0.06, R(0.74, 0.82), 0.08]); // faint peaks above, on a tall screen
    crags.sort((a, b) => b[4] - a[4]);
    for (const [cx, ct, W, steep, L0, fade] of crags) {
      const sd = rand() * 100, jag = R(0.6, 1.4);
      each(cx - W * 1.3, ct - 0.03, cx + W * 1.3, ct + steep + fade + 0.05, (p, x, y) => {
        const u = Math.abs(x - cx) / W;
        if (u > 1.3) return;
        const ridge = ct + steep * u ** 1.5 + jag * (0.022 * (noise(x * 38, sd) - 0.5) + 0.01 * (noise(x * 95, sd + 3) - 0.5)) + 0.25 * Math.max(0, u - 1); // jagged crests
        const d = y - ridge;
        if (d < 0) return;
        const gone = smooth(0, fade, d + 0.05 * (noise(x * 20, sd + 9) - 0.5)); // fading into the mist below
        const L = L0 + 0.09 * (noise(x * 55 + sd, y * 5) - 0.5) - (d * ph < 1.2 ? 0.06 : 0); // streaks of the brush, and a darker crest
        base[p] = lerp(L, base[p], gone);
        mistW[p] = Math.max(mistW[p], gone * 0.8);
      });
      if (L0 < 0.6 && ct > top) for (let j = 0; j < 3; j++) { // a few pines on the nearer tops
        const tx = cx + R(-0.5, 0.5) * W, ty = ct + steep * Math.abs(tx - cx) / W + R(0, 0.01), rx = R(0.008, 0.016), ry = 0.0045;
        each(tx - rx, ty - ry, tx + rx, ty + ry, (p, x, y) => { if (((x - tx) / rx) ** 2 + ((y - ty) / ry) ** 2 < 1) base[p] = Math.min(base[p], L0 - 0.2); });
      }
    }

    // The sea of mist round the pagoda and below the cliffs at the sides.
    const seaTop = (x) => (x > PW ? 0.74 : x > 0.6 ? lerp(0.86, 0.8, smooth(0.6, 0.75, x)) : x < 0 ? 0.76 : 0.9);
    for (let h = 0, p = 0; h < H2; h++) {
      const y = PY[h];
      for (let c = 0; c < cols; c++, p++) {
        const x = PX[c], sea = smooth(seaTop(x) - 0.04, seaTop(x) + 0.03, y + 0.03 * (noise(x * 9, 2) - 0.5));
        if (sea <= 0) continue;
        base[p] = lerp(base[p], 0.88 + 0.04 * (noise(x * 3, y * 9) - 0.5) - 0.12 * smooth(0.62, 0.85, noise(x * 4 + 7, y * 14)), sea);
        mistW[p] = Math.max(mistW[p], sea);
      }
    }

    // The pagoda: three roofs with upturned eaves over its floors, on a cliff
    // with two thin waterfalls, the mist round its foot. [left, top, right, bottom, lightness].
    const PAGODA = [
      [0.68, 0.83, 0.805, 0.93, 0.44], // the cliff
      [0.7, 0.796, 0.79, 0.818, 0.55], [0.716, 0.772, 0.764, 0.788, 0.55], [0.723, 0.752, 0.757, 0.765, 0.55], // the floors
    ];
    for (const [xa, ya, xb, yb, L] of PAGODA) each(xa, ya, xb, yb, (p, x, y) => {
      if (x < xa || x > xb || y < ya || y > yb) return;
      base[p] = L + 0.08 * (noise(x * 60, y * 8) - 0.5) - (ya > 0.8 ? 0 : 0.1 * (hash(Math.floor(x * 260), 3) < 0.35)); // pillars on the floors
      if (ya > 0.8) mistW[p] = Math.max(mistW[p], 0.5 * smooth(0.86, 0.93, y));
    });
    const roof = (xa, xb, yb, tall, apex) => { // eaves from xa to xb at yb, rising to a ridge, or to a point
      polygon(onScreen([[xa - 0.008, yb - 0.006], [xa + 0.012, yb], [xb - 0.012, yb], [xb + 0.008, yb - 0.006], [apex ? (xa + xb) / 2 + 0.002 : xb - 0.02, yb - tall], [apex ? (xa + xb) / 2 - 0.002 : xa + 0.02, yb - tall]]),
        (p) => { base[p] = 0.12 + 0.06 * hash(p, 5); mistW[p] = 0; });
    };
    roof(0.692, 0.798, 0.8, 0.01, false); roof(0.705, 0.775, 0.776, 0.01, false); roof(0.708, 0.772, 0.755, 0.022, true);
    for (const [fx, a, b] of [[0.712, 0.835, 0.9], [0.772, 0.84, 0.885]]) each(fx - 0.002, a, fx + 0.002, b, (p, x, y) => { if (y >= a && y <= b) base[p] = 0.95; });

    // The dark wash at the lower left, behind the great crane, swirling.
    each(Math.max(left, -0.3), 0.66, 0.46, Math.min(bottom, 1.4), (p, x, y) => {
      const reach = 0.42 - x + 0.12 * (noise(y * 6, 11) - 0.5), down = y - 0.72 - 0.08 * (noise(x * 5, 13) - 0.5);
      const d = smooth(0, 0.12, reach) * smooth(0, 0.1, down) * smooth(-0.25, 0, x) * (1 - smooth(1.05, 1.3, y));
      if (d <= 0) return;
      const a = Math.atan2(y - 0.62, x - 0.5), rr = Math.hypot(x - 0.5, y - 0.62);
      const streak = noise(a * 9 + rr * 4, rr * 30) * 0.7 + noise(a * 22, rr * 70) * 0.3;
      base[p] = lerp(base[p], 0.16 + 0.34 * smooth(0.35, 0.9, streak), d);
      mistW[p] *= 1 - d;
    });

    // The peak: dark craggy rock with lighter streaks of dry brush, from the
    // top under him down off the bottom of the painting; and its pines, each a
    // stack of flat tufts of needles.
    const peakL = flip(PEAK_LEFT), peakR = flip(PEAK_RIGHT), rock = new Uint8Array(N);
    each(0, 0.5, 0.8, bottom, (p, x, y) => {
      const lx = through(peakL, y) + 0.025 * (noise(y * 30, 3) - 0.5) + 0.012 * (noise(y * 90, 4) - 0.5), rx = through(peakR, y) + 0.025 * (noise(y * 30, 7) - 0.5) + 0.012 * (noise(y * 90, 8) - 0.5);
      const ty = x >= PEAK_TOP[0][0] && x <= PEAK_TOP[PEAK_TOP.length - 1][0] ? through(PEAK_TOP, x) + 0.012 * (noise(x * 50, 5) - 0.5) : 0.6;
      if (x < lx || x > rx || y < ty) return;
      const streak = noise(x * 34, y * 4.5) * 0.65 + noise(x * 90, y * 9) * 0.35, across = (x - lx) / Math.max(0.01, rx - lx);
      // dark down its left face and along its top, paler streaks of dry brush down the rest, misty toward the bottom
      base[p] = 0.18 + 0.38 * smooth(0.3, 0.85, streak) * smooth(0.05, 0.5, across) - 0.1 * smooth(0.03, 0, y - ty) + 0.1 * smooth(0.75, 1.15, y);
      baseLay[p] = ROCK; rock[p] = 1; mistW[p] = 0;
    });
    for (const [px_, py_, size] of PINES) {
      for (let j = 0; j < 4; j++) {
        const tx = px_ + size * R(-0.25, 0.25), ty = py_ - j * size * 0.36, rx = size * (1 - 0.18 * j) * R(0.8, 1.1), ry = size * 0.17;
        each(tx - rx, ty - ry, tx + rx, ty + ry, (p, x, y) => {
          if (((x - tx) / rx) ** 2 + ((y - ty) / ry) ** 2 + 0.3 * (noise(x * 200, y * 200) - 0.5) < 1) { base[p] = 0.05 + 0.08 * noise(x * 150, y * 90); baseLay[p] = ROCK; rock[p] = 1; mistW[p] = 0; }
        });
      }
    }

    // Splatter on the paper that is not the swirl's: drops of ink, a few of them large.
    const splat = (x, y, size, into) => { // a round drop of ink, or a speck too small to paint
      const rr = size * ph;
      if (rr < 0.55) { const c = Math.floor(colOf(x)), r = Math.floor(halfOf(y) / 2); if (c >= 0 && c < cols && r >= 0 && r < rows) into(-1, c, r); return; }
      capsule(colOf(x), halfOf(y), colOf(x), halfOf(y), rr, rr, into);
    };
    for (let i = 0, n = Math.round(70 * (right - left) * (bottom - top)); i < n; i++) {
      const x = R(left, right), y = R(top, bottom), size = 0.0012 + 0.009 * rand() ** 3;
      if ((x < 0.17 && y < 0.35 && y > 0) || Math.hypot(x - 0.44, y - 0.33) < 0.09) continue; // not on the calligraphy, nor on his face
      splat(x, y, size, (p, c, r) => { if (p < 0) { mark[r * cols + c] = DOT; markInk[r * cols + c] = tone(0.1); } else base[p] = 0.07; });
    }

    // The still characters of the painting, where a whole cell is one thing:
    // needles on the pines, cracks down the rock, strokes down the mountains,
    // the falling water.
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const a = r * 2 * cols + c, b = a + cols, n = hash(c, r + 101), m = hash(r, c + 202);
      if (mark[i]) continue;
      if (rock[a] && rock[b]) {
        if (base[b] < 0.13 && base[a] < 0.13 && n < 0.3) { mark[i] = m < 0.6 ? HAT : COLON; markInk[i] = tone(0.3); } // needles on the pines
        else if (base[a] > 0.3 && n < 0.1) { mark[i] = m < 0.55 ? BAR : m < 0.8 ? BANG : COLON; markInk[i] = tone(Math.max(0.06, base[b] - 0.24)); } // cracks down the rock
      } else if (!rock[a] && !rock[b] && base[a] < 0.75 && base[b] < 0.75 && base[a] > 0.3 && n < 0.06) { mark[i] = m < 0.6 ? BAR : BANG; markInk[i] = tone(base[b] - 0.15); }
      else if (base[a] > 0.93 && base[b] > 0.93 && PY[r * 2] > 0.8 && PX[c] > 0.69 && PX[c] < 0.8) { mark[i] = COLON; markInk[i] = tone(1, 1); }
    }
    { // the point of the pagoda's top, and its eaves when there is room for them
      const put = (x, y, g) => { const c = Math.floor(colOf(x)), r = Math.floor(halfOf(y) / 2); if (c >= 0 && c < cols && r >= 0 && r < rows) { mark[r * cols + c] = g; markInk[r * cols + c] = tone(0.08); } };
      if (ph > 120) for (const [x, y, g] of [[0.69, 0.794, SLASH], [0.8, 0.794, BACK], [0.703, 0.771, SLASH], [0.777, 0.771, BACK], [0.706, 0.75, SLASH], [0.774, 0.75, BACK]]) put(x, y, g);
      put(0.74, 0.722, HAT);
    }

    // The calligraphy and the seals: brush marks worked out once and drawn the
    // same every frame, and small blocks of red with nothing in them.
    const script = [], seals = [];
    for (const [cx, ty, n, mh, mw] of SCRIPT) {
      for (let j = 0; j < n; j++) {
        const x = cx - mw / 2, y = ty + j * (mh + 0.004), wc = mw * pu, hr = (mh * ph) / 2;
        if (wc < 2.2 || hr < 1.3) { // too small to draw stroke by stroke: one stroke-like character
          const c = Math.floor(colOf(cx)), r = Math.floor(halfOf(y + mh / 2) / 2);
          if (c >= 0 && c < cols && r >= 0 && r < rows && !script.includes(r * cols + c)) script.push(r * cols + c, SCRAWL[(hash(j, n + 3 + seed) * SCRAWL.length) | 0]);
          continue;
        }
        const pick = [(rand() * 3) | 0, 3 + ((rand() * 3) | 0)]; // one stroke across and one down, at least
        while (pick.length < 4) { const s = (rand() * MARKS.length) | 0; if (!pick.includes(s)) pick.push(s); }
        const c0 = colOf(x), r0 = halfOf(y) / 2;
        for (const s of pick) {
          const [a, b, e, f] = MARKS[s];
          line(c0 + a * wc, r0 + b * hr, c0 + e * wc, r0 + f * hr, (c, r, g) => { if (c >= 0 && c < cols && r >= 0 && r < rows) script.push(r * cols + c, g); });
        }
      }
    }
    for (const [sx, sy, sw, sh, kind] of SEALS) {
      const c0 = Math.round(colOf(sx)), h0 = Math.round(halfOf(sy)), cw = Math.max(2, Math.round(sw * pu)), hh = Math.max(2, Math.round(sh * ph));
      for (let h = h0; h < h0 + hh; h++) for (let c = c0; c < c0 + cw; c++) {
        if (c < 0 || c >= cols || h < 0 || h >= H2) continue;
        const rim = h === h0 || h === h0 + hh - 1 || c === c0 || c === c0 + cw - 1, n = hash(c, h + 5);
        const red = kind === 1 ? SEAL + 3 : kind === 2 ? (rim || n < 0.4 ? SEAL + 1 : 0) : rim || n < 0.12 ? SEAL : n < 0.3 ? SEAL + 2 : SEAL + 1;
        if (red) seals.push(h * cols + c, red);
      }
    }

    // The drifting mist: a soft texture, stretched by the wind, sliding left.
    const reach = Math.ceil(DRIFT * LENGTH * pu) + 2, TW = cols + reach, misty = [];
    const mistTex = new Float32Array(TW * H2);
    for (let h = 0; h < H2; h++) for (let i = 0; i < TW; i++) {
      const x = left + (i + 0.5) / pu, y = PY[h];
      mistTex[h * TW + i] = 0.55 * noise(x * 5 + 40, y * 12) + 0.3 * noise(x * 13, 9 + y * 30) + 0.15 * noise(x * 31, 3 + y * 60);
    }
    for (let p = 0; p < N; p++) if (mistW[p] > 0.05) misty.push(p);

    // ---- The swirl: each stroke's radius and half width at every half degree,
    // and the bristles of the dry brush across it; then every half cell it can
    // reach, with its distance and angle from the centre.
    const strokes = STROKES.map(({ at, L, dry }, n) => {
      const from = at[0][0], to = at[at.length - 1][0], steps = Math.round((to - from) * 2) + 1;
      const rad = new Float32Array(steps), wid = new Float32Array(steps), hair = new Float32Array(steps * 32);
      for (let q = 0; q < steps; q++) {
        const a = from + q / 2;
        rad[q] = through(at.map(([b, r]) => [b, r]), a); wid[q] = through(at.map(([b, , w]) => [b, w]), a);
        for (let u = 0; u < 32; u++) hair[q * 32 + u] = 0.65 * noise(u * 0.28 + n * 17, a * 0.03) + 0.35 * noise(u * 0.7 + n * 5, a * 0.09 + 7); // bristle streaks, long along the stroke
      }
      return { from, to, rad, wid, hair, L, dry };
    });
    const rAt = (a) => strokes[0].rad[Math.round((Math.max(strokes[0].from, Math.min(strokes[0].to, a)) - strokes[0].from) * 2)];
    const swirlP = [], swirlR = [], swirlA = [];
    each(SWIRL[0] - 0.5, SWIRL[1] - 0.5, SWIRL[0] + 0.5, SWIRL[1] + 0.5, (p, x, y) => {
      const dx = x - SWIRL[0], dy = y - SWIRL[1], r = Math.hypot(dx, dy);
      if (r < 0.48 && r > 0.11) { swirlP.push(p); swirlR.push(r); swirlA.push((Math.atan2(dx, -dy) / DEG + 360) % 360); }
    });
    // Its splatter, in its own frame [angle, radius, size]: thick where it thins
    // out at its end, flung from its outside, a fine spray, and a few big blots.
    const drops = [];
    for (let i = 0; i < 34; i++) { const a = R(468, 548); drops.push([a, rAt(a) + R(-0.07, 0.09), 0.0015 + 0.009 * rand() ** 2]); }
    for (let i = 0; i < 26; i++) drops.push([R(360, 500), R(0.33, 0.46), 0.0015 + 0.007 * rand() ** 2]);
    for (let i = 0; i < 18; i++) drops.push([R(290, 520), R(0.12, 0.46), 0.0012 + 0.004 * rand()]);
    drops.push([402, 0.41, 0.015], [414, 0.375, 0.01], [382, 0.44, 0.011], [430, 0.43, 0.008]);

    // ---- The handover. The spinning swirl's leading end sweeps once round the
    // picture like the arm of a whirlwind, trailing a little farther out, and
    // takes each half cell it passes; within SEAM degrees of where it starts,
    // and so ends, the two sides are mixed, so that no seam shows. `taken` is
    // the story time it takes each one, and `last` when it has gone right
    // round, when it takes the old man, his hair and his robe's ends, so that
    // he plays to the end. What it takes breaks into splatter and thins away
    // over WAKE story seconds, and some of it is thrown off: [x, y, when it is
    // thrown, how light, how fast it tumbles].
    const TRAIL = 60, SEAM = 60, WAKE = 0.4;
    const lead = (strokes[0].to + turn(T.clip)) % 360, when = []; // when[k]: the story time the arm has swept k half degrees
    for (let u = T.clip, k = 0; k <= 800; u += 0.001) while (k <= 800 && turn(u) - turn(T.clip) >= k / 2) when[k++] = u;
    const taken = new Float32Array(N), last = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = PX[c], y = PY[h], r = Math.hypot(x - SWIRL[0], y - SWIRL[1]);
      let a = Math.atan2(x - SWIRL[0], SWIRL[1] - y) / DEG - lead + TRAIL * (r - 0.28) + 40 * (noise(x * 6, y * 6) - 0.5) + 12 * (hash(c, h + 31) - 0.5);
      a = ((a % 360) + 360) % 360;
      const z = a < 180 ? a : a - 360; // degrees after the seam, or before it
      if (hash(c, h + 53) < 0.5 - Math.abs(z) / SEAM / 2) a = z < 0 ? -z : 360 - z;
      taken[p] = when[Math.round(a * 2)];
      last[p] = when[Math.round(730 + 60 * hash(h, c + 17))];
    }
    const bits = [];
    for (let i = 0, n = Math.round(N / 12); i < n; i++) {
      const c = (rand() * cols) | 0, h = (rand() * H2) | 0, p = h * cols + c;
      bits.push([PX[c], PY[h], taken[p], base[p], R(0.7, 1.3)]);
    }

    // ---- The cranes. Each starts where the painting has it and is placed on
    // the circle by its angle (degrees clockwise from straight up) and how far
    // out it is (1 on the circle). The tiny far one never leaves its place.
    const bird = ([x, y, size, face, away, phase, view]) => {
      const dx = (x - RING[0]) / RING[2], dy = (y - RING[1]) / RING[3];
      return { size, face, away, phase, view, th: (Math.atan2(dx, -dy) / DEG + 360) % 360, e: Math.hypot(dx, dy), adj: 0 };
    };
    const birds = FIVE.map(bird), stray = bird(STRAY);
    // The five go half round between T.circle and T.climb, ending evenly spaced: `adj` is how far each must make up.
    const round = [...birds].sort((a, b) => a.th - b.th);
    let mean = 0;
    round.forEach((b, i) => { let d = b.th - i * 72 - round[0].th; d -= Math.round(d / 360) * 360; mean += d / 5; });
    round.forEach((b, i) => { let d = round[0].th + mean + i * 72 - b.th; d -= Math.round(d / 360) * 360; b.adj = d; });
    const spun = (s) => ramp(T.circle, T.circle + 1, s) + 0.4 * ramp(T.climb, T.climb + 1.5, s) + 0.6 * ramp(T.clip, T.end, s); // how far round, easing in, faster as the circle tightens
    const half = 180 / spun(T.climb), exitY = top - 0.3;
    function place(b, s, P) {
      const th = b.th + half * spun(s) + b.adj * smooth(T.circle, T.climb, s), a = th * DEG;
      const e = lerp(b.e, 1, smooth(T.circle, T.circle + 2.5, s)), up = smooth(T.climb, T.high, s);
      const ox = lerp(RING[0], HIGH_RING[0], up), rx = lerp(RING[2], HIGH_RING[2], up), ry = lerp(RING[3], HIGH_RING[3], up);
      const oy = lerp(lerp(RING[1], HIGH_RING[1], up), exitY, clamp01((s - T.high) / (T.end - 0.1 - T.high)) ** 2.5); // still climbing, then out of the top
      P.x = ox + e * rx * Math.sin(a); P.y = oy - e * ry * Math.cos(a);
      P.z = Math.cos(a - lerp(NEAR[0], NEAR[1], smooth(T.climb, T.climb + 1.2, s)) * DEG);
      const z0 = Math.cos((b.th - NEAR[0]) * DEG), mid = lerp(b.size / (1 + 0.2 * z0), MID * (b.size / 0.18) ** 0.35, smooth(T.circle, T.circle + 3, s));
      P.S = mid * (1 + 0.2 * P.z) * (1 - 0.52 * up) * (1 - 0.3 * smooth(T.clip, T.end, s));
    }
    const P0 = {}, P1 = {}, F = [0, 0, 0], Up = [0, 0, 0];
    const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
    // A crane's pose at story time s and screen time t: where it is, how big,
    // and its three axes (x right, y up, z toward us): the way it heads, the way
    // its back faces, and out to its side. It faces the way it flies, turning
    // from the way the painting has it through facing away from us.
    function pose(b, s, t, P) {
      place(b, s - 0.03, P0); place(b, s + 0.03, P1); place(b, s, P);
      const vx = P1.x - P0.x, vy = P1.y - P0.y, v = Math.hypot(vx, vy) || 1e-9, w = smooth(T.circle, T.circle + 1.3, s), away = 2.6 * w * (1 - w);
      const a = b.face * DEG;
      F[0] = Math.cos(a) * (1 - w) + (vx / v) * w; F[1] = Math.sin(a) * (1 - w) - (vy / v) * w; F[2] = -lerp(b.away, AWAY, w) - away;
      unit(F);
      const show = lerp(b.view, VIEW, w), d = F[1] + show * F[2]; // its back faces up, and toward us as much as `show`
      Up[0] = -d * F[0]; Up[1] = 1 - d * F[1]; Up[2] = show - d * F[2];
      unit(Up);
      P.F = F.slice(); P.Up = Up.slice(); P.Sd = [F[1] * Up[2] - F[2] * Up[1], F[2] * Up[0] - F[0] * Up[2], F[0] * Up[1] - F[1] * Up[0]];
      P.flap = 0.25 + 0.6 * Math.cos((2 * Math.PI * t) / BEAT + b.phase);
      P.y -= 0.004 * (P.S / 0.15) * Math.sin((2 * Math.PI * t) / BEAT + b.phase); // it rises a little on each downstroke
      P.fade = smooth(T.end - 0.3, T.end - 0.08, s);
    }

    const v3 = [0, 0, 0];
    // Draw one crane: its wings, body, neck and head, legs and plumes, the
    // farthest part first; white and black painted, its edges in characters.
    function drawCrane(P, layer) {
      const kc = P.S * pu, kh = P.S * ph, cx = colOf(P.x), cy = halfOf(P.y), [fx, fy, fz] = P.F, [ux, uy, uz] = P.Up, [sx, sy, sz] = P.Sd, keep = 1 - P.fade;
      const at = (a, b, z) => { // a point of the crane on the screen, and how near us it is
        v3[0] = cx + (a * fx + b * ux + z * sx) * kc; v3[1] = cy - (a * fy + b * uy + z * sy) * kh; v3[2] = a * fz + b * uz + z * sz;
        return v3;
      };
      const poly = (pts) => pts.flatMap(([a, b, z]) => { at(a, b, z); return [v3[0], v3[1]]; });
      const dab = (L, C) => (p) => { lum[p] = L; chroma[p] = C; fix[p] = 0; lay[p] = layer; alpha[p] = Math.min(alpha[p], keep); };
      const white = dab(0.97, 1), shade = dab(0.9, 1), black = dab(0.05, 0), legs = dab(0.18, 0);
      const pen = (L, heavy) => (c, r, ch) => {
        if (P.fade > 0.4 || c < 0 || c >= cols || r < 0 || r >= rows) return;
        const i = r * cols + c;
        glyph[i] = ch; ink[i] = tone(L, L > 0.5 ? 1 : 0); bold[i] = heavy; glyphLay[i] = layer;
      };
      const trace = (pts, put) => { for (let j = 1; j < pts.length; j++) { at(...pts[j - 1]); const a = v3[0], b = v3[1] / 2; at(...pts[j]); line(a, b, v3[0], v3[1] / 2, put); } };
      const spread = (shape, side) => shape.map(([x, out]) => [x, 0.05 + out * Math.sin(P.flap), side * out * Math.cos(P.flap)]); // a wing raised by the beat
      const drawWing = (side, near) => {
        const inner = spread(INNER, side), band = spread(BAND, side), tip = spread(TIP, side);
        polygon(poly(inner), near ? white : shade); polygon(poly(band), black); polygon(poly(tip), black);
        if (kh >= 3) { trace(inner.slice(0, 3), pen(0.98, 1)); trace(tip.slice(0, 3), pen(0.04, 1)); } // a white leading edge, the black tip and its trailing feathers
        else trace(tip.slice(0, 2), pen(0.04, 1));
      };
      const drawBody = () => {
        const ring = (f) => { const pts = []; for (let j = 0; j < 12; j++) pts.push(f(Math.cos((j * Math.PI) / 6), Math.sin((j * Math.PI) / 6))); return poly(pts); };
        polygon(ring((a, b) => [0.24 * a, 0.13 * b, 0]), white); polygon(ring((a, b) => [0.24 * a, 0, 0.11 * b]), white); polygon(ring((a, b) => [0, 0.13 * a, 0.11 * b]), white);
        if (kh < 4) { at(0, 0, 0); const c = Math.floor(v3[0]), h = Math.floor(v3[1]); if (c >= 0 && c < cols && h >= 0 && h < H2) white(h * cols + c); } // too small to fill: one white dot
      };
      const drawPlumes = () => {
        at(-0.14, 0.03, 0);
        const a = v3[0], b = v3[1];
        for (const [x, y] of PLUMES) {
          at(x, y, 0);
          capsule(a, b, v3[0], v3[1], Math.max(0.5, 0.02 * kh), Math.max(0.3, 0.015 * kh), black);
          if (kh >= 5) line(a, b / 2, v3[0], v3[1] / 2, pen(0.04, 1));
        }
      };
      const drawNeck = () => {
        const rn = Math.max(0.55, 0.03 * kh);
        for (let j = 1; j < 4; j++) {
          at(NECK[j - 1][0], NECK[j - 1][1], 0);
          const a = v3[0], b = v3[1];
          at(NECK[j][0], NECK[j][1], 0);
          capsule(a, b, v3[0], v3[1], rn, rn * 0.85, black);
          if (kh >= 4) line(a, b / 2, v3[0], v3[1] / 2, pen(0.05, 1));
        }
        const [hx, hy] = NECK[3], [bx, by] = NECK[4], bl = Math.hypot(bx - hx, by - hy);
        at(hx, hy, 0);
        const c = v3[0], h = v3[1], rh = 0.05 * kh;
        if (kh >= 5) { at(hx + ((bx - hx) / bl) * 0.2, hy + ((by - hy) / bl) * 0.2, 0); line(c, h / 2, v3[0], v3[1] / 2, pen(0.62, 0)); } // the bill
        if (keep < 0.6) return;
        if (rh < 0.8) { const cc = Math.floor(c), hh = Math.floor(h); if (cc >= 0 && cc < cols && hh >= 0 && hh < H2) { black(hh * cols + cc); fix[hh * cols + cc] = RED + 1; } } // too small for a black head: a red dot
        else capsule(c, h, c, h, rh, rh, (p, cc, hh) => { black(p); if (hh + 0.5 < h - rh * 0.1) fix[p] = hh + 0.5 < h - rh * 0.6 ? RED + 1 : RED; }); // black, with its red crown on top
      };
      const drawLegs = () => {
        for (const g of LEGS) {
          const pts = [[g[0], g[1], g[6]], [g[2], g[3], g[6]], [g[4], g[5], g[6]]];
          if (kh >= 3) trace(pts, pen(0.12, 1));
          if (0.014 * kh >= 0.5) for (let j = 1; j < 3; j++) { at(...pts[j - 1]); const a = v3[0], b = v3[1]; at(...pts[j]); capsule(a, b, v3[0], v3[1], 0.014 * kh, 0.012 * kh, legs); }
        }
      };
      const side = (s) => at(-0.05, 0.05, s * 0.4 * Math.cos(P.flap))[2], far = side(1) < side(-1) ? 1 : -1;
      const parts = [[side(far), () => drawWing(far, false)], [side(-far), () => drawWing(-far, true)], [0, drawBody], [at(0.35, 0.1, 0)[2], drawNeck], [at(-0.3, -0.2, 0)[2], drawLegs], [at(-0.25, -0.05, 0)[2], drawPlumes]];
      parts.sort((a, b) => a[0] - b[0]); // the farthest part first
      for (const [, draw] of parts) draw();
    }
    const poses = Array.from({ length: 6 }, () => ({}));

    // ---- The old man. His shapes are measured in the painting and drawn FIG
    // times larger about his chest. What is pale in him is outlined in grey
    // ink where it meets what lies behind him, as the brush outlines it; inside
    // him only a few long folds are drawn.
    const fig = (x, y, f = FIG) => [colOf(CHEST[0] + (x - CHEST[0]) * f), halfOf(CHEST[1] + (y - CHEST[1]) * f)];
    const figPoly = (pts) => pts.flatMap(([x, y]) => fig(x, y));
    const unfig = (c, h) => [CHEST[0] + (PX[c] - CHEST[0]) / FIG, CHEST[1] + (PY[h] - CHEST[1]) / FIG]; // a half cell, back in his measure
    const figR = (r, f = FIG) => r * f * ph; // a length in his measure, in half rows
    const strands = Array.from({ length: 9 }, (_, j) => ({ // loose hair streaming from the back of his head
      dy: -0.006 + 0.0045 * j, len: R(0.13, 0.24), fall: R(0.03, 0.13) * (0.5 + j / 14), amp: R(0.008, 0.016), phase: R(0, 6.28), L: R(0.62, 0.78),
    }));
    const ribbons = RIBBONS.map((r) => [...r, R(0, 6.28)]);
    const body = new Uint8Array(N); // what of him each half cell shows: nothing, something pale (1), something dark (2), his outline (3), his face (4)
    const [bc0, bh0] = fig(0.32, 0.25), [bc1, bh1] = fig(0.57, 0.535);
    const box = [Math.max(1, Math.floor(bc0)), Math.max(1, Math.floor(bh0)), Math.min(cols - 2, Math.ceil(bc1)), Math.min(H2 - 2, Math.ceil(bh1))]; // where his outline can be
    function drawMan(s, t) {
      const dot = (L, C) => (p) => { lum[p] = L; chroma[p] = C; fix[p] = 0; lay[p] = STREAMING; };
      const pen = (L) => (c, r, ch) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = ch; ink[i] = tone(L); bold[i] = 0; glyphLay[i] = MAN; } };
      const sway = Math.sin((2 * Math.PI * t) / SWAY), hx = HEAD[0] + 0.0045 * sway, hy = HEAD[1] + 0.0015 * Math.sin((4 * Math.PI * t) / SWAY);
      const blow = (u, phase, amp, speed = 1) => amp * u ** 1.4 * Math.sin(2 * Math.PI * (1.4 * u - WAVE * speed * t) + phase); // a wave running out along something streaming in the wind

      // What streams behind him: the robe's trailing ends, then his hair.
      for (const [rx_, ry_, len, fall, w, L, phase] of ribbons) {
        let pa = fig(rx_, ry_, TAILS);
        for (let j = 1; j <= 12; j++) {
          const u = j / 12, b = fig(rx_ - len * u, ry_ + fall * u * u + blow(u, phase, 0.016, 0.8), TAILS);
          capsule(pa[0], pa[1], b[0], b[1], Math.max(0.5, figR(w * (1 - 0.85 * (u - 1 / 12)), TAILS)), Math.max(0.45, figR(w * (1 - 0.85 * u), TAILS)), dot(L + 0.05 * (j & 1), 0));
          if (u > 0.3) line(pa[0], pa[1] / 2, b[0], b[1] / 2, pen(L - 0.12));
          pa = b;
        }
      }
      for (const st of strands) {
        let pa = fig(hx - 0.02, hy + st.dy, TAILS);
        for (let j = 1; j <= 10; j++) {
          const u = j / 10, b = fig(hx - 0.02 - st.len * u, hy + st.dy + st.fall * u ** 1.4 + blow(u, st.phase, st.amp), TAILS), r = Math.max(0.45, figR(0.004 * (1 - 0.6 * u), TAILS));
          capsule(pa[0], pa[1], b[0], b[1], r, r, dot(st.L, 0.6));
          if (u > 0.35 && j % 2 === 0) line(pa[0], pa[1] / 2, b[0], b[1] / 2, pen(st.L - 0.2));
          pa = b;
        }
      }
      // His body, back to front: the robe spread over the rock, his crossed
      // legs, the black robe beneath over his back, the far sleeve, the white
      // robe over his chest and the black showing at its neck, the near
      // sleeve, and the folds.
      body.fill(0);
      const part = (L, C, k = 1) => (p) => { lum[p] = L; chroma[p] = C; fix[p] = 0; lay[p] = MAN; body[p] = k; };
      const robe = (L) => (p, c, h) => { const [x, y] = unfig(c, h); part(L - 0.08 * smooth(0.62, 0.85, noise(x * 90, y * 40)), 1)(p); };
      const black = part(0.12, 0, 2);
      const stroke = (pts, r, fill) => { // a round-ended stroke through points in his measure
        const at = pts.map((q) => fig(...q)), rr = Math.max(0.5, figR(r));
        for (let j = 1; j < at.length; j++) capsule(at[j - 1][0], at[j - 1][1], at[j][0], at[j][1], rr, rr, fill);
      };
      polygon(figPoly(HEM), robe(0.9));
      polygon(figPoly(LAP), robe(0.97));
      polygon(figPoly(UNDER), (p, c, h) => { const [x, y] = unfig(c, h); part(0.08 + 0.1 * smooth(0.5, 0.8, noise(x * 70, y * 25)), 0, 2)(p); });
      polygon(figPoly(SLEEVES[0]), robe(0.84));
      polygon(figPoly(TORSO), robe(0.92));
      polygon(figPoly(COLLAR), black);
      polygon(figPoly(SLEEVES[1]), robe(0.98));
      for (const f of FOLDS) stroke(f, 0, (p) => { if (body[p] === 1) { lum[p] = 0.68; chroma[p] = 0.4; } });
      // His forearms rising bare to the flute, and his head, placed by its lips.
      const rise = RISE + TILT * smooth(T.climb, T.climb + 1.6, s), fa = rise * DEG;
      const mx = MOUTH[0] + hx - HEAD[0], my = MOUTH[1] + hy - HEAD[1], ex = mx + Math.cos(fa) * FLUTE, ey = my - Math.sin(fa) * FLUTE;
      const hand = (j) => [lerp(mx, ex, HANDS[j]), lerp(my, ey, HANDS[j])];
      for (const j of [1, 0]) { const [x, y] = hand(j); stroke([ELBOWS[j], [x - 0.002, y + 0.006]], 0.004, part(...ARMS)); }
      const sc = ph / 120, [mc, mh] = fig(mx, my), bend = sc * (0.9 + 0.7 * Math.sin(2 * Math.PI * WAVE * 0.7 * t));
      for (let j = 0; j < PORTRAIT.length; j++) {
        const row = PORTRAIT[j], off = j > LIPS[1] + 1 ? Math.round(bend * ((j - LIPS[1] - 1) / (PORTRAIT.length - LIPS[1] - 2)) ** 1.5) : 0; // the beard bent by the wind
        for (let i = 0; i < row.length; i++) {
          const ink_ = INKS[row[i]];
          if (!ink_) continue;
          const xa = mc + (i - LIPS[0] - 0.5) * sc - off, ya = mh + (j - LIPS[1] - 0.5) * sc;
          for (let h = Math.max(0, Math.ceil(ya - 0.5)); h + 0.5 < ya + sc && h < H2; h++) for (let c = Math.max(0, Math.ceil(xa - 0.5)); c + 0.5 < xa + sc && c < cols; c++) part(...ink_)(h * cols + c);
        }
      }
      const eh = Math.floor(mh + (EYE[1] - LIPS[1]) * sc), ec = Math.floor(mc + (EYE[0] - LIPS[0]) * sc);
      part(0.14, 0, 2)(eh * cols + ec - (body[eh * cols + ec + 1] === 4 ? 0 : 1)); // his eye, one dark half cell even where the head is drawn smaller, with his face always in front of it
      // The flute, dark bamboo with paler joints, and his hands on it.
      const [ac, ah] = fig(mx, my), [bc, bh] = fig(ex, ey), fr = Math.max(0.6, figR(0.0042));
      capsule(ac, ah, bc, bh, fr, fr, (p, c) => { const u = ((c + 0.5 - ac) / (bc - ac || 1)) * 5; part(Math.abs(u - Math.round(u)) < 0.07 ? 0.45 : 0.12, 0, 2)(p); }); // its joints every fifth of its length
      capsule(ac, ah, bc, bh, fr + 1, fr + 1, (p) => { if (!body[p] && lum[p] < 0.45) { lum[p] = 0.86; chroma[p] = 0; fix[p] = 0; lay[p] = MAN; body[p] = 3; } }); // paper left round it where it crosses something dark
      for (let j = 0; j < 2; j++) { const [x, y] = hand(j); stroke([[x - 0.003, y + 0.001], [x + 0.002, y + 0.001]], 0.0058, part(0.64, 0)); } // his hands on it
      // Grey ink round what is pale in him, where it meets anything lighter than ink; never round his face.
      const [c0, h0, c1, h1] = box;
      for (let h = h0; h <= h1; h++) for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
        if (body[p] || lum[p] < 0.5 || lay[p] === STREAMING) continue;
        if (body[p - 1] === 1 || body[p + 1] === 1 || body[p - cols] === 1 || body[p + cols] === 1) { lum[p] = 0.44; chroma[p] = 0; fix[p] = 0; lay[p] = MAN; body[p] = 3; }
      }

      // A finger lifting or pressing on the flute every STEP seconds.
      const beat = Math.floor(t / STEP);
      for (let j = 0; j < 2; j++) {
        const [x, y] = hand(j), [c, h] = fig(x, y - 0.009), i = Math.floor(h / 2) * cols + Math.floor(c);
        if (hash(beat * 2 + j, 11) < 0.5 && i >= 0 && i < glyph.length) { glyph[i] = HIGH; ink[i] = tone(0.3); bold[i] = 1; glyphLay[i] = MAN; } // a finger lifted off the flute
      }
    }

    // The swirl, turned to story time s; past fadeAt it breaks up and is gone.
    function drawSwirl(s, fadeAt) {
      const psi = turn(s);
      for (let j = 0; j < swirlP.length; j++) {
        const p = swirlP[j];
        if (fadeAt !== null && fadeAt + 0.15 * hash(p, 77) < s) continue;
        let a = swirlA[j] - psi;
        a -= Math.floor(a / 360) * 360;
        let m = 0, L = 1, streak = -1;
        for (const S of strokes) {
          for (let aa = a; aa <= S.to; aa += 360) {
            if (aa < S.from) continue;
            const q = Math.round((aa - S.from) * 2), w = S.wid[q], u = (swirlR[j] - S.rad[q]) / w;
            if (u <= -1 || u >= 1 || w <= 0) continue;
            const hair = S.hair[q * 32 + Math.min(31, Math.floor((u + 1) * 16))], ends = 1 - smooth(0, 26, Math.min(aa - S.from, S.to - aa));
            const dry = S.dry + 0.4 * ends + 0.3 * u * u, got = smooth(dry, dry + 0.06, hair);
            if (got > m) { m = got; L = S.L + (S.L < 0.3 ? 0.14 : 0.06) * (1 - smooth(0.3, 0.75, hair)); streak = hair - dry; }
          }
        }
        if (m <= 0) continue;
        lum[p] = lerp(lum[p], L, m); chroma[p] *= 1 - m;
        if (m > 0.45) { lay[p] = SWIRLED; fix[p] = 0; }
        const h = (p / cols) | 0, c = p - h * cols, i = (h >> 1) * cols + c;
        if ((h & 1) && streak > 0 && streak < 0.08 && hash(c, h + 33) < 0.5) { // a dry streak of the bristles, drawn the way the stroke runs
          const th = (swirlA[j] - 90) * DEG, dx = -Math.sin(th) * pu, dy = Math.cos(th) * (ph / 2), ax = Math.abs(dx), ay = Math.abs(dy);
          glyph[i] = ay < 0.45 * ax ? DASH : ax < 0.45 * ay ? BAR : dx * dy > 0 ? BACK : SLASH; ink[i] = tone(0.4); bold[i] = 0; glyphLay[i] = SWIRLED;
        }
      }
      for (const [a, r, size] of drops) {
        if (fadeAt !== null && fadeAt + 0.15 * hash(Math.round(a * 10), 9) < s) continue;
        const th = (a + psi) * DEG;
        splat(SWIRL[0] + r * Math.sin(th), SWIRL[1] - r * Math.cos(th), size, (p, c, rr) => {
          if (p < 0) { const i = rr * cols + c; if (glyph[i] === 32) { glyph[i] = DOT; ink[i] = tone(0.08); bold[i] = 0; glyphLay[i] = SWIRLED; } }
          else { lum[p] = 0.06; chroma[p] = 0; lay[p] = SWIRLED; fix[p] = 0; }
        });
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0); glyphLay.fill(0); fix.fill(0); alpha.fill(1);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        lum.set(base); chroma.fill(0); lay.set(baseLay);
        for (let i = 0; i < mark.length; i++) if (mark[i]) { glyph[i] = mark[i]; ink[i] = markInk[i]; glyphLay[i] = BACKDROP; }

        // The mist drifting round the pagoda and along the foot of the mountains.
        const fd = DRIFT * t * pu, fi = Math.floor(fd), ff = fd - fi;
        for (const p of misty) {
          const h = (p / cols) | 0, c = p - h * cols, j = h * TW + c + fi, tx = mistTex[j] + (mistTex[j + 1] - mistTex[j]) * ff;
          const m = mistW[p] * smooth(0.42, 0.72, tx);
          if (m <= 0) continue;
          lum[p] += (0.9 + 0.05 * tx - lum[p]) * m;
          if (m > 0.55 && (h & 1)) { const i = (h >> 1) * cols + c, slot = Math.floor((c + fd) / 3); if (hash(slot, h * 7 + 3) < 0.05 && glyph[i] === 32) { glyph[i] = hash(slot, h + 9) < 0.5 ? TILDE : DASH; ink[i] = tone(0.7); glyphLay[i] = BACKDROP; } }
        }

        // The tiny far crane, which keeps to its place by the pagoda, drifting a little to the left.
        pose(stray, 0, t, poses[5]);
        poses[5].x -= 0.003 * s;
        drawCrane(poses[5], BACKDROP);

        drawSwirl(s, s > T.clip ? T.end - 0.2 : null);

        // The five: those beyond him first, then him, then those in front of him.
        const five = birds.map((b, i) => { pose(b, s, t, poses[i]); return poses[i]; }).sort((a, b) => a.z - b.z);
        five.forEach((P, i) => { if (P.z < 0) drawCrane(P, 4 + i); });
        drawMan(s, t);
        five.forEach((P, i) => { if (P.z >= 0) drawCrane(P, 14 + i); });

        // The calligraphy and the seals, which never move.
        for (let j = 0; j < seals.length; j += 2) { fix[seals[j]] = seals[j + 1]; lay[seals[j]] = SCRIPTED; }
        for (let j = 0; j < script.length; j += 2) { const i = script[j]; glyph[i] = script[j + 1]; ink[i] = tone(0.06); bold[i] = 1; glyphLay[i] = SCRIPTED; }

        // The handover: behind the swirl's leading end the painting is gathered
        // into splatter and the paper thins away; the cranes and the swirl go
        // in their own time.
        if (s > T.clip) {
          for (let p = 0; p < N; p++) {
            const l = lay[p];
            if (l === SWIRLED || (l >= 4 && l <= 8) || (l >= 14 && l <= 18)) continue;
            const e = (s - (l === MAN || l === STREAMING ? last[p] : taken[p])) / WAKE, k = hash(p, 41);
            if (e <= 0) continue;
            if (e < 0.5 && k < 0.1) { lum[p] = 0.07; chroma[p] = 0; } // broken into splatter
            else { lum[p] = lerp(lum[p], PAPER_L, clamp01(e * 2)); chroma[p] *= 1 - clamp01(e * 2); }
            fix[p] = 0; glyphLay[cellOf(p)] = 0; // its character is gathered with it
            alpha[p] = 1 - smooth(0.3, 1, e + 0.3 * (k - 0.5));
          }
          for (const [x, y, d, L, tumble] of bits) { // the splatter thrown off, whirling clockwise and outward as it thins
            const q = (0.35 * (s - d)) / WAKE;
            if (q <= 0 || q > 0.35) continue;
            const dx = x - SWIRL[0], dy = y - SWIRL[1], r0 = Math.hypot(dx, dy), a = Math.atan2(dx, -dy) + 140 * q * (1 + q) * tumble * DEG, r = r0 * (1 + 0.9 * q + 1.4 * q * q) + 0.05 * q;
            const c = Math.floor(colOf(SWIRL[0] + r * Math.sin(a))), h = Math.floor(halfOf(SWIRL[1] - r * Math.cos(a)));
            if (c < 0 || c >= cols || h < 0 || h >= H2) continue;
            const p = h * cols + c, i = (h >> 1) * cols + c;
            lum[p] = L; chroma[p] = 0; fix[p] = 0; lay[p] = FLUNG; alpha[p] = 1 - smooth(0.1, 0.35, q);
            if (q < 0.2 && L < 0.3) { glyph[i] = (tumble * 10 + q * 20) & 1 ? DOT : HIGH; ink[i] = tone(0.06); bold[i] = 0; glyphLay[i] = FLUNG; }
          }
        }

        // Into the palette, dithered like dry brush; and the characters that are still uncovered.
        for (let p = 0; p < N; p++) {
          const a = alpha[p];
          if (a < 1) {
            const n = Math.floor(a * 8 + order[p]);
            if (n <= 0) { paint[p] = 0; continue; }
            if (n < 8) { const L = lum[p], j = chroma[p] > 0.5 && L > 0.9 ? 5 : L < 0.17 ? 0 : L < 0.43 ? 1 : L < 0.68 ? 2 : L < 0.85 ? 3 : 4; paint[p] = THIN + j * 7 + n - 1; continue; }
          }
          if (fix[p]) { paint[p] = fix[p]; continue; }
          const l = Math.floor(lum[p] * (NL - 1) + thr[p]), C = chroma[p];
          paint[p] = TONE + (l < 0 ? 0 : l > NL - 1 ? NL - 1 : l) * NC + (C > 0 ? Math.min(NC - 1, Math.floor(C * (NC - 1) + ((thr[p] + 0.5) % 1))) : 0);
        }
        for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
          if (glyph[i] === 32) continue;
          const a = r * 2 * cols + c, b = a + cols;
          if (!glyphLay[i] || glyphLay[i] < Math.max(lay[a], lay[b]) || alpha[a] < 0.6 || alpha[b] < 0.6) glyph[i] = 32;
        }
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: the mountains beyond the painting's edges, the
  // splatter, the brush marks, the loose strands of his hair. `freezeAt`
  // holds one moment (in seconds) on screen. Reduced motion holds the cranes
  // on their circle round him.
  const film = { length: LENGTH, still: 4.2 / SPEED, grid: [110, 60], createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
