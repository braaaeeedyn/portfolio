/*
 * The patient angler: an ASCII loading screen for the stage (ascii-stage.js).
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="patient-angler.js"></script>
 *   <script>PatientAngler.play().then(showThePage);</script>
 *
 * A Chinese ink-wash painting on warm paper. A man in a loose pale robe, with
 * an olive panel down its chest, sits cross-legged on a low bank at the
 * water's edge, in profile and facing left, his head bowed. His black hair is
 * tied up at the crown and so long that it falls down his back, behind his
 * basket, and lies along the bank to the right, thinning into a few wisps. A
 * very long, thin, jointed bamboo rod reaches from his lap out over a pale
 * pond, and its line drops straight down into the water, where four small
 * dark fish swim lazy loops around it. A far bank of trees and a small bare tree stand
 * at the left, shrubs and a bare tree on the bank at the right, a flock of
 * birds drifts across the misty sky. His face is a pale shape, softly shaded,
 * with no features drawn in it. One fish nudges the line and the rod's tip
 * dips slightly, twice, with small rings on the water; it tugs, the tip dips
 * clearly and larger rings spread. He lifts his head a little to look at the
 * line and a faint smile comes, and his hands do not move. The fish lets go,
 * the tip rises back, and all four fish swim away out of the left of the
 * picture; the rings fade, and he bows his head again, still faintly smiling.
 * Then one last ring spreads from the line across the whole picture, and
 * behind it the painting loosens into the water like ink and is gone, the
 * fisherman last, to show the page. Five seconds (LENGTH, below).
 *
 * The painting is laid out in its own units, the height of the reference
 * picture, and seen through a camera that never moves: a wider screen shows
 * more pond, far bank and sky at the sides, a taller one more sky above and
 * water below. What does not move is painted once, in createScene; render(t)
 * draws what moves over it in closed form, so any moment can be drawn
 * directly.
 */
const PatientAngler = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the description's seconds, except that its
  // opening calm is cut from 3 s to 1.4 s so that the beats after it have the
  // time to read; a little over a second for the handover follows its end.
  const T = {
    nudge: 1.4,   // one fish swims up to the line and nudges it: the tip dips slightly, twice (the description's 3.0)
    tug: 2.9,     // it tugs once, harder: the tip dips clearly (4.5)
    look: 3.9,    // he lifts his head to look at the line, and smiles (5.5)
    release: 5.9, // the fish lets go, the tip rises back, and all four swim away to the left (7.5)
    settle: 7.4,  // the rings fade, and he bows his head again, still smiling (9.0)
    last: 8.4,    // one last ring spreads from the line, and the painting loosens into the water behind it (10.0)
    end: 9.5,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // The ambient motion runs on screen time, so it stays as gentle as the
  // description has it however fast the story is told.
  const BEAT = 0.6;    // seconds for a fish's tail to wave
  const BREATH = 3.4;  // seconds to one of his breaths
  const BREEZE = 0.45; // waves a second running through his hair and the shrubs
  const DRIFT = 0.012; // painting heights a second the birds drift to the right
  const FLAP = 0.7;    // seconds to a wingbeat
  const GLIMMER = 0.5; // how fast the light on the water moves along it, in painting heights a second

  // Colours: warm greys from black ink through sepia to the white of the
  // paint, the olive of the panel and a warm off-white for his skin. `swatch`
  // adds a run of colours and gives the index of the first.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const NL = 40; // steps of grey
  const STOPS = [[0, 22, 20, 18], [0.22, 58, 50, 42], [0.48, 113, 104, 91], [0.72, 172, 166, 152], [0.88, 216, 211, 199], [0.95, 236, 233, 223], [1, 251, 250, 245]];
  const warm = (L) => {
    let i = 1;
    while (i < STOPS.length - 1 && L > STOPS[i][0]) i++;
    const [a, ...p] = STOPS[i - 1], [b, ...q] = STOPS[i], k = clamp01((L - a) / (b - a));
    return '#' + p.map((v, j) => Math.round(lerp(v, q[j], k)).toString(16).padStart(2, '0')).join('');
  };
  const GREY = swatch(...Array.from({ length: NL }, (_, i) => warm(i / (NL - 1))));
  const OLIVE = swatch('#3c3d28', '#4e4f33', '#61613e', '#75744b'); // the panel, from the shade of a fold to the lit side
  const SKIN = swatch('#c8b79e', '#ddd0bb', '#ece3d3', '#f8f2e7'); // shadow to light
  const LIGHT = INK.map((_, k) => (k >= GREY && k < GREY + NL ? (k - GREY) / (NL - 1) : k >= SKIN && k < SKIN + 4 ? 0.82 : 0.3)); // how pale each colour is
  const tone = (L, th = 0.5) => GREY + Math.max(0, Math.min(NL - 1, Math.floor(L * (NL - 1) + th)));
  // The paper's own tone, and that tone thinning away at the end, in five
  // see-through steps: THIN + 1, the faintest, to THIN + 5.
  const PAPER = 0.92, PAPER_RGB = [1, 3, 5].map((k) => parseInt(warm(PAPER).slice(k, k + 2), 16)).join(',');
  const THIN = swatch(...[1, 2, 3, 4, 5].map((k) => `rgba(${PAPER_RGB},${(k / 6).toFixed(3)})`)) - 1;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, STAR, COLON, PLUS, LT, GT, VEE, HAT, QUOTE, OPEN, CLOSE, HASH, SEMI] = code("|/\\_-'`,.~*:+<>v^\"()#;");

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
  // A shallow line or curve, one glyph to the column, at row rowAt(c) at
  // column c: in half-row steps, __ on a row's edge and -- through its middle,
  // with a tick where it steps up or down, so that a whole curve keeps one
  // steady line.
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
      for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) {
        const xi = xs[i], yi = ys[i], xj = xs[j], yj = ys[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
  };
  const along = (pts, x) => { // a height read off a run of [x, height] points
    let i = 1;
    while (i < pts.length - 1 && x > pts[i][0]) i++;
    const [a, ya] = pts[i - 1], [b, yb] = pts[i];
    return ya + (yb - ya) * clamp01((x - a) / (b - a));
  };
  const pulse = (s, at, width) => { const u = (s - at) / width; return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2; };
  const apart = (x, y, [ax, ay], [bx, by]) => { // how far (x, y) is from the line from a to b
    const dx = bx - ax, dy = by - ay, k = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    return Math.hypot(x - ax - k * dx, y - ay - k * dy);
  };

  // ----- The painting, in its own units: heights of the reference picture,
  // x to the right and y down from its top left corner. The reference is
  // 1086 x 768 pixels; the figure is traced in those pixels.
  const SRC = 768, WP = 1086 / SRC;
  const KEEP = [-0.02, 0.77]; // what a narrow screen keeps in view: from the fish at the line to the back of his head
  const HORIZON = 0.383;      // where the far water meets the mist, behind him
  const SHORE = 0.418;        // the water's edge along the foot of the far bank on the left
  const TIP = [110 / SRC, 338 / SRC];  // the rod's tip at rest: higher than in the reference, so that from his larger figure's knee the rod rises at the reference's angle
  const ENTRY = [TIP[0], 548 / SRC];   // where the line enters the water: straight below the tip, as the description has it (the reference slants it)
  // The far bank on the left: the tops of its trees, falling away into the mist toward the middle.
  const FAR = [[-9, 0.33], [-0.3, 0.335], [0, 0.326], [0.08, 0.31], [0.16, 0.328], [0.26, 0.352], [0.34, 0.375], [0.4, 0.396], [0.448, 0.42]];
  // The low bank he sits on, running off to the right: its top, and its edge at the water.
  const BANK_TOP = [[0.352, 0.707], [0.42, 0.694], [0.5, 0.684], [0.6, 0.676], [0.7, 0.66], [0.8, 0.64], [0.9, 0.618], [1, 0.6], [1.12, 0.578], [1.25, 0.56], [1.4, 0.55], [9, 0.55]];
  const BANK_EDGE = [[0.352, 0.709], [0.45, 0.716], [0.6, 0.722], [0.8, 0.72], [1, 0.714], [1.2, 0.706], [1.4, 0.7], [9, 0.7]];
  // Dark ink shrubs on the bank: [middle, foot, half width, height, how dark].
  // The bank from his basket to the first of them is left bare for his hair.
  const SHRUBS = [[1.31, 0.68, 0.05, 0.075, 0.14], [1.19, 0.675, 0.06, 0.09, 0.1], [1.1, 0.552, 0.05, 0.08, 0.16], [1.205, 0.482, 0.048, 0.105, 0.09], [1.375, 0.625, 0.08, 0.26, 0.06], [1.245, 0.68, 0.07, 0.095, 0.2]];
  // The pale tree mass in the mist behind him on the right: [middle x, y, half width, half height].
  const MIST = [1.0, 0.372, 0.13, 0.075];
  // The two bare trees, as strokes: [width in painting heights, points from the foot].
  const TREES = [
    [0.004, [[0.022, 0.418], [0.026, 0.34], [0.03, 0.26], [0.033, 0.19]]],
    [0.002, [[0.026, 0.35], [0.045, 0.31], [0.065, 0.285]]],
    [0.002, [[0.028, 0.29], [0.012, 0.25], [-0.005, 0.22]]],
    [0.002, [[0.03, 0.255], [0.05, 0.22], [0.06, 0.195]]],
    [0.0015, [[0.032, 0.215], [0.02, 0.18]]],
    [0.008, [[1.383, 0.62], [1.39, 0.5], [1.395, 0.38], [1.398, 0.25], [1.402, 0.11]]],
    [0.003, [[1.39, 0.47], [1.36, 0.43], [1.32, 0.385]]],
    [0.003, [[1.393, 0.39], [1.37, 0.33], [1.335, 0.28]]],
    [0.0025, [[1.396, 0.31], [1.37, 0.25], [1.345, 0.2]]],
    [0.0025, [[1.398, 0.25], [1.42, 0.2], [1.44, 0.15]]],
    [0.002, [[1.4, 0.18], [1.385, 0.14], [1.37, 0.115]]],
    [0.002, [[1.39, 0.43], [1.42, 0.39], [1.45, 0.36]]],
  ];
  // White light lying on the water: [from x, to x, y].
  const STREAKS = [
    [0.47, 0.57, 0.392], [0.44, 0.6, 0.404], [0.46, 0.58, 0.417], [0.45, 0.62, 0.43], [0.5, 0.6, 0.442],
    [0.18, 0.3, 0.452], [0.21, 0.33, 0.466],
    [0.7, 0.95, 0.737], [0.72, 1.02, 0.752], [0.74, 0.92, 0.767], [0.66, 0.9, 0.79], [0.96, 1.15, 0.83],
    [1, 1.25, 0.86], [1.05, 1.3, 0.876], [1.1, 1.41, 0.92], [1.2, 1.4, 0.95],
  ];
  // The flock, in two loose groups: [x, y].
  const FLOCK = [
    [0.295, 0.085], [0.318, 0.095], [0.335, 0.08], [0.36, 0.1], [0.38, 0.112], [0.4, 0.098], [0.412, 0.12], [0.43, 0.105],
    [0.445, 0.128], [0.458, 0.115], [0.47, 0.135], [0.488, 0.122], [0.5, 0.138], [0.515, 0.128], [0.39, 0.13], [0.35, 0.118],
    [0.17, 0.062], [0.186, 0.05], [0.203, 0.058], [0.218, 0.042], [0.234, 0.053], [0.25, 0.038],
  ];

  // The figure, traced from the reference in its pixels. It is drawn FIG
  // times the reference's size about SEAT, and his head HEAD times more again
  // about NECK, so that at forty-odd rows his head is large enough to show it
  // lift to the line and the hint of his smile.
  const FIG = 1.6, HEAD = 1.4;
  const SEAT = [455, 537], NECK = [492, 352];
  const LAP = [[372, 459], [388, 453], [405, 451], [424, 455], [445, 462], [470, 466], [500, 463], [524, 462], [540, 468], [547, 484], [546, 508], [541, 528], [520, 536], [480, 540], [430, 539], [398, 535], [376, 527], [363, 513], [357, 495], [360, 476], [365, 466]];
  const TORSO = [[480, 351], [470, 359], [462, 374], [455, 389], [448, 402], [439, 414], [429, 426], [418, 438], [406, 448], [394, 457], [400, 463], [425, 466], [455, 469], [490, 466], [525, 463], [549, 460], [546, 442], [540, 420], [533, 398], [527, 379], [519, 364], [509, 353], [497, 349]];
  const PANEL = [[480, 357], [488, 355], [496, 362], [502, 372], [505, 392], [506, 425], [505, 456], [490, 458], [477, 456], [475, 430], [475, 400], [477, 375]];
  const COLLAR = [[484, 351], [499, 351], [491, 382]]; // the white inner collar, in the V of the panel
  const HANDS = [[452, 465], [462, 461], [473, 463], [479, 470], [471, 476], [458, 476], [450, 471]];
  const BASKET = [[539, 466], [556, 460], [584, 461], [602, 468], [607, 490], [605, 515], [601, 533], [575, 538], [548, 537], [541, 515], [538, 490]];
  const MANE = [[506, 340], [524, 343], [545, 354], [559, 372], [568, 394], [574, 418], [578, 438], [580, 455], [545, 455], [542, 441], [536, 420], [529, 399], [523, 381], [515, 366], [506, 354]]; // his hair, down his back to his basket
  // Ink lines in the robe: [lightness, points]. The inner edge of his near
  // arm, the hem of its sleeve, the sash, two long folds over his knees, a
  // fold at his back and one in the sleeve.
  const STROKES = [
    [0.3, [[473, 366], [468, 395], [463, 425], [461, 450], [463, 463]]],
    [0.32, [[396, 458], [420, 464], [447, 468]]],
    [0.28, [[470, 458], [510, 458], [548, 456]]],
    [0.5, [[372, 498], [410, 490], [452, 488]]],
    [0.5, [[405, 529], [440, 514], [482, 507]]],
    [0.5, [[522, 383], [530, 420], [538, 448]]],
    [0.55, [[440, 420], [426, 438], [418, 452]]],
  ];
  // His head, drawn HEAD times larger about NECK: the hair, tied up in a knot
  // at the crown, its fringe over his brow and down past his ear; his face, a
  // pale shape with no features drawn in it, its profile one soft curve from
  // brow to chin, bowed so that his chin is tucked in.
  const HAIR = [[465, 307], [468, 298], [475, 291], [485, 287], [497, 285], [508, 288], [516, 296], [521, 307], [524, 320], [529, 333], [537, 344], [526, 352], [512, 355], [503, 352], [499, 342], [496, 328], [492, 316], [486, 312], [477, 314], [470, 317]];
  const KNOT = [[486, 289], [489, 282], [496, 278], [504, 279], [509, 285], [506, 291]];
  const FACE = [[465.5, 309], [466, 316], [465, 322], [463.5, 328], [463, 333], [463.5, 337], [465, 341], [468, 345], [471, 348], [476, 351], [483, 354], [487, 361], [501, 361], [501, 345], [497, 330], [494, 318], [488, 311], [479, 310]];
  // He looks up at the line by lifting his head: it turns up to LIFT radians
  // about PIVOT, at the top of his neck behind his jaw, all of it above
  // STILL[0] and less and less down his neck to none below STILL[1], so that
  // it stays on his shoulders.
  const LIFT = 0.16, PIVOT = [490, 346], STILL = [344, 356];
  // His smile is no more than a faint shadow along the corner of his mouth,
  // turning up toward his cheek: from, through, to.
  const SMILE = [[472.5, 341], [474.5, 341], [478, 336.5]];
  // The rest of his hair, laid out in the painting's units, not the
  // reference's: it spreads down behind his basket, showing above its rim and
  // beside it, and lies along the pale back of the bank to the right,
  // thinning, until the shrubs. Round its edge.
  const LOCKS = [[0.8, 0.47], [0.845, 0.48], [0.875, 0.5], [0.9, 0.523], [0.922, 0.55], [0.94, 0.575], [0.955, 0.6], [0.975, 0.618], [1.0, 0.626], [1.04, 0.631], [1.07, 0.635], [1.09, 0.638], [1.09, 0.644], [1.05, 0.649], [1.0, 0.655], [0.96, 0.66], [0.93, 0.662], [0.905, 0.664], [0.8, 0.67]];
  // The few wisps its end thins into, whose tips the breeze stirs: [how dark
  // at the root, points from the root, in the painting's units].
  const WISPS = [
    [0.1, [[1.06, 0.634], [1.085, 0.627], [1.112, 0.614]]],
    [0.08, [[1.07, 0.641], [1.095, 0.643], [1.118, 0.646]]],
    [0.12, [[1.05, 0.65], [1.08, 0.661], [1.105, 0.673]]],
  ];
  const KNEE = [370, 462]; // where the rod comes out over his near knee
  const JOINTS = [0.24, 0.47, 0.67, 0.84]; // the rod's joints, from his knee to its tip

  // The four fish: loops round the line, flattened by the slant the water is
  // seen at. [middle x, y, radius across, seconds round, phase, which way round]
  const FISH = [[0.105, 0.748, 0.075, 3.6, 0.4, 1], [0.13, 0.778, 0.11, 4.6, 2.3, -1], [0.085, 0.762, 0.058, 3.1, 4.1, 1], [0.17, 0.81, 0.095, 4.1, 5.2, -1]];
  const FLAT = 0.4;  // a circle on the water is this many times as tall as it is wide
  const FISH_LONG = 0.075, FISH_WIDE = 0.015; // a fish's length and girth, in painting heights
  // Rings spread from the line: [story time, strength]. A small one for each
  // nudge, a large one for the tug and another as the fish keeps hold, one as
  // it lets go: spaced out in time, so that they seldom crowd together.
  const RINGS = [[1.78, 0.45], [2.38, 0.45], [T.tug + 0.15, 1], [4.6, 0.6], [T.release + 0.05, 0.55]];
  const SPREAD = 0.06; // how fast a ring widens, in painting heights a story second
  const RUN = 0.62;    // story seconds the last ring takes to cross the whole screen
  // Behind it the painting gives way in blots, as ink loosens in water. The
  // blots start about BLOT apart and spread for up to SOAK story seconds,
  // until they merge; where one has reached, the ink pales to the paper's own
  // tone over PALE of THINS story seconds, and the paper then thins away to
  // the page. Far from the line, where the ring comes late, both are shorter.
  const BLOT = 0.12, SOAK = 0.25, THINS = 0.4, PALE = 0.25;

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2, C = cols * rows;
    // The camera: PH half rows to a painting height, PU columns. The whole
    // height of the painting fills the screen, unless the screen is too
    // narrow to hold KEEP across, when it is shown smaller with more sky above
    // and water below. A wider screen shows more at the sides.
    const PH = Math.min(H2, (2 * cols) / (aspect * (KEEP[1] - KEEP[0]))), PU = (PH * aspect) / 2;
    const Wv = cols / PU, Hv = H2 / PH;
    const x0 = Wv >= WP ? (WP - Wv) / 2 : Math.min(KEEP[0], Math.max(KEEP[1] - Wv, (WP - Wv) / 2));
    const y0 = Hv > 1 ? (1 - Hv) / 2 : 0, bottom = y0 + Hv;
    const X = (c) => x0 + (c + 0.5) / PU, Y = (h) => y0 + (h + 0.5) / PH; // the painting at the middle of column c, half row h
    const toC = (x) => (x - x0) * PU, toR = (y) => ((y - y0) * PH) / 2; // and back, to columns and rows
    const glyph = new Uint8Array(C), ink = new Uint8Array(C), bold = new Uint8Array(C), paint = new Uint8Array(N);
    const on = (c, r) => c >= 0 && c < cols && r >= 0 && r < rows;
    const set = (colour, heavy) => (c, r, gl) => { if (on(c, r)) { const i = r * cols + c; glyph[i] = gl; ink[i] = colour; bold[i] = heavy; } };

    // The grain of the paper: a fixed threshold for each half cell, for
    // dithering between the greys.
    const thr = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) thr[p] = ((BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16) * 0.5 + 0.5 * hash(c, h + 7);

    // ----- The landscape, painted once: a lightness for every half cell and what is there.
    const SKY = 1, FARBANK = 2, WATER = 3, BANK = 4, SHRUB = 5, FOLIAGE = 6, MISTY = 7;
    const kind = new Uint8Array(N), back = new Uint8Array(N);
    const farTop = (x) => along(FAR, x) - 0.016 * noise(x * 22 + 3, 1) ** 2 - 0.01 * noise(x * 70, 2) + 0.008;
    const bankTop = (x) => along(BANK_TOP, x) + 0.006 * (noise(x * 40, 5) - 0.5);
    const bankEdge = (x) => along(BANK_EDGE, x) + 0.003 * (noise(x * 60, 6) - 0.5);
    // Shrubs: clusters of round dabs of ink, the ones in the painting placed as
    // it has them, more on a wider screen's extra bank to the right.
    const shrubs = SHRUBS.map((s) => s.slice());
    for (let x = WP + R(0.06, 0.16); x < x0 + Wv + 0.1; x += R(0.12, 0.26)) shrubs.push([x, R(0.6, 0.69), R(0.04, 0.075), R(0.06, 0.15), R(0.06, 0.2)]);
    const dabs = [];
    shrubs.forEach(([cx, foot, hw, high, dark], k) => {
      const own = mulberry32(k * 977 + (k < SHRUBS.length ? 5 : seed * 31)), Q = (a, b) => a + (b - a) * own();
      for (let j = 0, n = 6 + Math.round(high * 50); j < n; j++) {
        const u = Q(-0.8, 0.8), up = Q(0.2, 0.85) * (1 - 0.45 * u * u);
        dabs.push([cx + u * hw, foot - up * high, Q(0.45, 0.75) * Math.min(hw, high * 0.8), dark + Q(-0.04, 0.06), k]);
      }
    });
    const near = Array.from({ length: cols }, () => []); // each column's dabs: those near enough to touch it
    for (const dab of dabs) for (let c = Math.max(0, Math.floor(toC(dab[0] - 2 * dab[2]))); c <= Math.min(cols - 1, toC(dab[0] + 2 * dab[2])); c++) near[c].push(dab);
    const shrubAt = (c, x, y) => { // how far inside a shrub (x, y) in column c is (above 0: inside), and how dark it is there
      let best = -9, dark = 0;
      for (const [cx, cy, r, d, k] of near[c]) {
        const dx = x - cx, dy = y - cy;
        if (Math.abs(dx) > r * 2 || Math.abs(dy) > r * 2) continue;
        const q = 1 - Math.hypot(dx, dy * 1.15) / r + 0.35 * (noise(x * 150 + k * 7, y * 150) - 0.5);
        if (q > best) { best = q; dark = d; }
      }
      return [best, dark];
    };
    const foliageH = (dx) => along([[0, 0.205], [0.05, 0.19], [0.12, 0.165], [0.19, 0.128], [0.25, 0.078], [0.3, 0.02], [0.34, -0.03]], dx) + 0.022 * (noise(dx * 34, 8) - 0.5) + 0.012 * (noise(dx * 110, 9) - 0.5);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = X(c), y = Y(h);
      let L, what;
      const top = x < 0.46 ? farTop(x) : 9;
      if (y < HORIZON && y < top) { // the sky: hazy daylight, brightest in the upper middle, greyer mist to the right
        const glow = Math.exp(-(((x - 0.45) / 0.45) ** 2) - (((y - 0.06) / 0.3) ** 2));
        const haze = smooth(0.62, 1.1, x) * (1 - smooth(0.32, 0.4, y)) * (1 - smooth(1.6, 2.4, x) * 0.5);
        const cloud = noise(x * 3.5 + 11, y * 9) * 0.6 + noise(x * 10, y * 26 + 7) * 0.4;
        const wash = Math.exp(-(((x - 0.67) / 0.13) ** 2) - (((y - 0.22) / 0.1) ** 2)); // a grey wash of mist behind his head, that his pale face stands out against
        L = 0.885 + 0.125 * glow - 0.085 * haze - 0.09 * (cloud - 0.5) * (1 - 0.6 * glow) + 0.03 * smooth(HORIZON - 0.06, HORIZON, y) - 0.2 * wash;
        what = SKY;
      } else if (y < SHORE && x < 0.46) { // the far bank: trees in dabs of ink, misty at their tops, fading into the mist toward the middle
        const depth = clamp01((y - top) / Math.max(0.01, SHORE - top)), clump = noise(x * 60, y * 45 + 3) * 0.7 + noise(x * 160, y * 90) * 0.3;
        L = lerp(0.26, 0.66, smooth(0.04, 0.44, x)) + 0.16 * (1 - smooth(0, 0.4, depth)) - 0.06 * smooth(0.7, 1, depth) + 0.22 * (clump - 0.5);
        what = FARBANK;
      } else { // the pond
        L = 0.9 + 0.05 * Math.exp(-(((x - 0.25) / 0.2) ** 2) - (((y - 0.47) / 0.06) ** 2));
        L -= 0.13 * smooth(0.55, 0.95, x) * smooth(0.7, 0.8, y) + 0.07 * smooth(0.92, 1.08, y);
        if (x < 0.46) L -= 0.22 * Math.max(0, 1 - (y - SHORE) / 0.03) * (1 - smooth(0.1, 0.44, x) * 0.6); // the far bank mirrored
        L += 0.035 * (noise(x * 5, y * 45) - 0.5);
        what = WATER;
      }
      if (x > 0.76 && y > 0.4 && y < 0.44 && y > 0.405 + 0.01 * (noise(x * 30, 4) - 0.5)) { // a misty far shore behind him on the right
        L = 0.8 + 0.05 * (noise(x * 40, y * 30) - 0.5) + 0.06 * smooth(0.43, 0.44, y);
        what = MISTY;
      }
      const mist = Math.hypot((x - MIST[0]) / MIST[2], (y - MIST[1]) / MIST[3]) + 0.35 * (noise(x * 30, y * 30 + 9) - 0.5);
      if (mist < 1 && y < 0.44) { L = 0.79 + 0.1 * smooth(0.6, 1, mist) + 0.05 * (noise(x * 60, y * 50) - 0.5) - 0.06 * (1 - mist); what = MISTY; }
      if (x > 0.35 && y > bankTop(x)) { // the bank he sits on: grass, darker toward the water, and its reflection
        const edge = bankEdge(x);
        if (y < edge) {
          const d = (edge - y) / Math.max(0.004, edge - bankTop(x));
          L = 0.36 + 0.16 * smooth(0.3, 1, d) - 0.2 * (1 - smooth(0, 0.2, d)) + 0.12 * (noise(x * 70, y * 30) - 0.5);
          what = BANK;
        } else if (y < edge + 0.05) L -= 0.32 * (1 - (y - edge) / 0.05) * smooth(0.36, 0.42, x);
      }
      const [deep, dark] = shrubAt(c, x, y);
      if (deep > 0) { L = dark + 0.2 * (1 - smooth(0, 0.3, deep)) + 0.08 * (noise(x * 120, y * 120) - 0.5); what = SHRUB; }
      else if (deep > -0.35 && what !== SKY) L = lerp(L, 0.42, (deep + 0.35) * 1.4); // a soft wash of grey round each
      const fx = x - x0, fy = bottom - y, fh = foliageH(fx); // the dark foliage at the bottom left corner, and its shadow along the bottom
      if (fy < fh) { L = 0.05 + 0.09 * noise(x * 90, y * 90) + 0.12 * smooth(fh - 0.02, fh, fy); what = FOLIAGE; }
      else if (fy < 0.07 + 0.02 * noise(fx * 20, 3) && fx < 0.62) L = Math.min(L, lerp(0.42, L, smooth(0.25, 0.62, fx) + fy / 0.09));
      kind[p] = what;
      back[p] = tone(L, thr[p]);
    }

    // The scene's own glyphs, where a whole cell is one thing.
    const backG = new Uint8Array(C).fill(32), backI = new Uint8Array(C), backB = new Uint8Array(C);
    const leaves = []; // the shrubs' leaves that stir in the breeze: [cell, phase, ink]
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const p = r * 2 * cols + c, q = p + cols, what = kind[p], h = hash(c, r + 101), g = hash(r, c + 202);
      const L = LIGHT[back[q]];
      if (what === FARBANK && kind[q] === FARBANK) {
        if (p >= cols && kind[p - cols] === SKY) { if (h < 0.45) { backG[i] = g < 0.6 ? HAT : STAR; backI[i] = tone(L - 0.16); } } // the tops of the trees
        else if (h < 0.1) { backG[i] = g < 0.5 ? SEMI : COLON; backI[i] = tone(L - 0.14); }
      } else if (what === BANK && kind[q] === BANK) {
        if (h < 0.16) { backG[i] = [QUOTE, HIGH, COMMA, SLASH, BACK][(g * 5) | 0]; backI[i] = tone(L - 0.2); } // grass
      } else if (what === WATER && kind[q] === WATER) {
        if (h < 0.025) { backG[i] = g < 0.5 ? DASH : WAVE; backI[i] = tone(L - 0.08); } // ripples
      } else if (what === SHRUB && kind[q] === SHRUB) {
        if (h < 0.5) leaves.push([i, g * 6.28, tone(L + (h < 0.22 ? 0.26 : 0.12))]);
      } else if (what === FOLIAGE && kind[q] === FOLIAGE) {
        if (h < 0.3) { backG[i] = g < 0.5 ? STAR : QUOTE; backI[i] = tone(L + 0.14); }
      }
    }
    // The bare trees: their trunks in ink, wide enough to paint where they are thick, their twigs in strokes.
    const extra = [[0.004, [[-0.42, 0.405], [-0.418, 0.33], [-0.413, 0.27]]], [0.002, [[-0.418, 0.35], [-0.395, 0.31]]], [0.0015, [[-0.415, 0.3], [-0.44, 0.27]]]]; // one more, far along the far bank, for a very wide screen
    for (const [w, pts] of [...TREES, ...extra]) {
      for (let j = 1; j < pts.length; j++) {
        const [xa, ya] = pts[j - 1], [xb, yb] = pts[j];
        if (w * PU >= 0.7) for (let k = 0, n = Math.ceil(Math.hypot(xb - xa, yb - ya) * PH * 2) + 1; k <= n; k++) {
          const c = Math.floor(toC(lerp(xa, xb, k / n))), h = Math.floor(toR(lerp(ya, yb, k / n)) * 2);
          if (c >= 0 && c < cols && h >= 0 && h < H2) back[h * cols + c] = tone(0.14);
        }
        line(toC(xa), toR(ya), toC(xb), toR(yb), (c, r, gl) => { if (on(c, r)) { backG[r * cols + c] = gl; backI[r * cols + c] = tone(w * PU >= 0.7 ? 0.45 : 0.1); backB[r * cols + c] = 1; } });
      }
    }

    // The white paint flecked over the painting: fixed, and most thickly over
    // the dark shrubs at the right and around the line.
    const specks = [];
    for (let n = 0, many = Math.round(Wv * Hv * PH * PH * 0.006); n < many; n++) {
      const x = x0 + R(0, Wv), y = y0 + R(0, Hv), c = Math.floor(toC(x)), h = Math.floor((y - y0) * PH);
      if (c < 0 || c >= cols || h < 0 || h >= H2) continue;
      const dark = 1 - LIGHT[back[h * cols + c]];
      const want = 0.15 + 0.6 * dark + 0.5 * smooth(0.95, 1.2, x) + 0.4 * Math.exp(-(((x - 0.12) / 0.15) ** 2) - (((y - 0.55) / 0.2) ** 2)) + (y < 0.3 && x < 0.25 ? 0.4 : 0);
      if (rand() > want * 0.5 || (kind[h * cols + c] === SKY && dark < 0.15)) continue;
      specks.push(h * cols + c);
      if (rand() < 0.3 && c + 1 < cols) specks.push(h * cols + c + 1);
    }

    // ----- The figure, painted once with his head bowed. While he lifts it,
    // render(t) paints him again in a box round his head, turned.
    const toBody = (x, y) => [SEAT[0] + (x * SRC - SEAT[0]) / FIG, SEAT[1] + (y * SRC - SEAT[1]) / FIG]; // the painting to the reference's pixels
    const toHead = ([sx, sy]) => [NECK[0] + (sx - NECK[0]) / HEAD, NECK[1] + (sy - NECK[1]) / HEAD];
    const fromRef = ([sx, sy], head = sy < NECK[1]) => { // a point of the figure, in the reference's pixels, to the painting
      if (head) { sx = NECK[0] + (sx - NECK[0]) * HEAD; sy = NECK[1] + (sy - NECK[1]) * HEAD; }
      return [(SEAT[0] + (sx - SEAT[0]) * FIG) / SRC, (SEAT[1] + (sy - SEAT[1]) * FIG) / SRC];
    };
    const ROBE = 1, PANELS = 2, FLESH = 3, HAIRS = 4, WEAVE = 5, TRAIL = 6; // TRAIL: his hair beyond his back, behind his basket and on the bank
    const [fl, ft] = fromRef([350, 270]), [, fb] = fromRef([0, 545]), fr = Math.max(...LOCKS.map((q) => q[0])); // to the end of his hair along the bank
    const fc0 = Math.max(0, Math.floor(toC(fl))), fc1 = Math.min(cols - 1, Math.ceil(toC(fr)));
    const fh0 = Math.max(0, Math.floor(toR(ft) * 2)), fh1 = Math.min(H2 - 1, Math.ceil(toR(fb) * 2));
    // His shoulders rise a little with each breath: the figure is painted
    // twice, at rest and breathing in, and each column of it takes one or the
    // other as the breath goes, so the rise runs along his shoulders.
    const lift = SRC / (PH * FIG); // one half row, in the reference's pixels
    const [inLocks, inBasket, inLap, inPanel, inCollar, inMane, inHair, inKnot, inFace, inHands] = [LOCKS, BASKET, LAP, PANEL, COLLAR, MANE, HAIR, KNOT, FACE, HANDS].map(shape);
    const inTorso = [0, 1].map((breath) => shape(TORSO.map(([sx, sy]) => [sx, sy - breath * lift * smooth(410, 365, sy)])));
    const nape = fromRef([0, 380])[1]; // below this his hair feathers at its edges
    // A point of his head, in the reference's pixels, turned up by `angle`
    // radians (less down his neck): into `turned`, which it returns.
    const turned = [0, 0];
    const turn = (hx, hy, angle) => {
      const a = angle * (1 - smooth(STILL[0], STILL[1], hy)), cs = Math.cos(a), sn = Math.sin(a), dx = hx - PIVOT[0], dy = hy - PIVOT[1];
      turned[0] = PIVOT[0] + dx * cs - dy * sn; turned[1] = PIVOT[1] + dx * sn + dy * cs;
      return turned;
    };
    // Paint him into F over columns c0 to c1 and half rows h0 to h1, breathing
    // in (breath 1) or not, with his head lifted by `tilt`, and what of him is
    // at each half cell into W (0: nothing of him); then his outline.
    function paintFigure(F, W, breath, tilt, c0, c1, h0, h1) {
      for (let h = h0; h <= h1; h++) for (let c = c0; c <= c1; c++) {
        const x = X(c), y = Y(h), p = h * cols + c, [sx, sy] = toBody(x, y);
        let [hx, hy] = toHead([sx, sy]);
        if (tilt) [hx, hy] = turn(hx, hy, -tilt); // where this point of his head was before he lifted it
        let m = inLocks(x, y) ? TRAIL : 0; // behind everything else of him, his basket too
        if (inBasket(sx, sy)) m = WEAVE;
        if (inLap(sx, sy) || inTorso[breath](sx, sy)) m = ROBE;
        if (inPanel(sx, sy) && !inCollar(sx, sy)) m = PANELS;
        if (inMane(sx, sy) || inHair(hx, hy) || inKnot(hx, hy)) m = HAIRS;
        if (inFace(hx, hy) || inHands(sx, sy)) m = FLESH;
        W[p] = m; F[p] = 0;
        if (!m) continue;
        const th = thr[p];
        if (m === ROBE) { // white, greyer low in his lap, at his back and in the hanging sleeve
          const sleeve = sy > 428 && sx < 466 && sy < 466 ? smooth(428, 462, sy) : 0;
          F[p] = tone(0.98 - 0.13 * smooth(498, 538, sy) - 0.08 * smooth(505, 545, sx) * (sy < 462 ? 1 : 0.4) - 0.1 * sleeve - 0.05 * hash(c, h), th);
        } else if (m === PANELS) F[p] = OLIVE + Math.max(0, Math.min(3, Math.round(2.6 - (sx - 478) / 10 + 0.8 * (th - 0.5) - smooth(436, 458, sy)))); // lit from the left
        else if (m === FLESH) F[p] = SKIN + Math.max(0, Math.min(3, Math.round(3.4 - Math.max(0, hx - 476) / 8 - smooth(345, 356, hy) * 1.6 + 0.6 * (th - 0.5))));
        else if (m === WEAVE) F[p] = tone(sy < 472 ? 0.36 + 0.1 * th : 0.14 + 0.08 * th); // the basket: its woven rim catches the light
        else F[p] = tone(0.06 + 0.18 * smooth(300, 285, hy) * (noise(hx * 0.4, hy * 0.1) > 0.5 ? 1 : 0.4) + 0.05 * th + 0.14 * smooth(1, 1.09, x)); // the hair: a sheen on the crown, and drier toward its end along the bank
      }
      // His outline, in ink: dark along the front of him and beneath, paler at
      // his back. His hair has none: below his head its edge feathers into
      // what is behind it, as ink does on damp paper.
      for (let h = h0; h <= h1; h++) for (let c = c0; c <= c1; c++) {
        const p = h * cols + c;
        if (!F[p]) continue;
        const left = c === 0 || !F[p - 1], right = c === cols - 1 || !F[p + 1], up = h === 0 || !F[p - cols], down = h === H2 - 1 || !F[p + cols];
        const brush = 0.22 * noise(c * 0.35, h * 0.35); // the brush presses harder in some places than others
        if (W[p] === HAIRS || W[p] === TRAIL) {
          if (Y(h) > nape && (left || right || up || down)) F[p] = tone(lerp(LIGHT[F[p]], LIGHT[back[p]], 0.25 + 1.5 * brush));
          continue;
        }
        if (LIGHT[F[p]] < 0.6 || F[p] < GREY || F[p] >= GREY + NL) continue;
        if (left || down) F[p] = tone(0.26 + brush);
        else if (up) F[p] = tone(0.4 + brush);
        else if (right) F[p] = tone(0.55 + brush);
      }
    }
    const figure = [new Uint8Array(N), new Uint8Array(N)], whats = [new Uint8Array(N), new Uint8Array(N)], what = whats[0];
    for (const breath of [0, 1]) paintFigure(figure[breath], whats[breath], breath, 0, fc0, fc1, fh0, fh1);
    // The box his head turns in, with a cell to spare all round: all that it
    // covers bowed, half lifted and lifted. While it is lifted render(t)
    // paints the box again into these, a cell beyond it copied from the rest
    // of him for his outline.
    let bx0 = 9, bx1 = -9, by0 = 9, by1 = -9;
    for (const tilt of [0, LIFT / 2, LIFT]) for (const [hx, hy] of [...HAIR, ...KNOT, ...FACE]) {
      const [x, y] = fromRef(turn(hx, hy, tilt), true);
      bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
    }
    const bc0 = Math.max(fc0, Math.floor(toC(bx0)) - 1), bc1 = Math.min(fc1, Math.ceil(toC(bx1)) + 1);
    const bh0 = Math.max(fh0, Math.floor((by0 - y0) * PH) - 1), bh1 = Math.min(fh1, Math.ceil((by1 - y0) * PH) + 1);
    const inBox = (c, h) => c >= bc0 && c <= bc1 && h >= bh0 && h <= bh1;
    const lifted = [new Uint8Array(N), new Uint8Array(N)], liftedW = [new Uint8Array(N), new Uint8Array(N)];
    // The figure's own glyphs: ink lines in the robe, strands in the hair, the weave of the basket.
    const figG = new Uint8Array(C).fill(32), figI = new Uint8Array(C), STRANDS = tone(0.32);
    const strand = (c, r, W) => { const h = hash(c, r + 303), p = r * 2 * cols + c; return W[p] === HAIRS && W[p + cols] === HAIRS && h < 0.3 ? (h < 0.17 ? BACK : BAR) : 0; }; // a strand of his hair, in some of its cells
    const isWhat = (c, r, m) => what[r * 2 * cols + c] === m || what[(r * 2 + 1) * cols + c] === m;
    for (const [L, pts] of STROKES) for (let j = 1; j < pts.length; j++) {
      const [xa, ya] = fromRef(pts[j - 1]), [xb, yb] = fromRef(pts[j]);
      line(toC(xa), toR(ya), toC(xb), toR(yb), (c, r, gl) => { if (on(c, r) && isWhat(c, r, ROBE)) { figG[r * cols + c] = gl; figI[r * cols + c] = tone(L); } });
    }
    for (let r = Math.floor(fh0 / 2); r <= fh1 >> 1; r++) for (let c = fc0; c <= fc1; c++) {
      const i = r * cols + c, h = hash(c, r + 303), p = r * 2 * cols + c, hair = strand(c, r, what);
      if (hair) { figG[i] = hair; figI[i] = STRANDS; }
      else if (what[p] === TRAIL && what[p + cols] === TRAIL && h < 0.3) { // strands that hang beside his basket, and lie along the bank where the hair is thin
        const lying = what[p - 2 * cols] !== TRAIL || what[p + 3 * cols] !== TRAIL;
        figG[i] = lying ? (h < 0.17 ? WAVE : DASH) : h < 0.17 ? BACK : BAR; figI[i] = tone(0.3);
      } else if (what[p] === WEAVE && what[p + cols] === WEAVE) { figG[i] = (c + r) & 1 ? HASH : PLUS; figI[i] = tone(r < toR(fromRef([0, 474])[1]) ? 0.62 : 0.34); }
    }
    const wisps = WISPS.map(([dark, pts]) => ({ dark, pts, phase: R(0, 6.28) }));

    // ----- What moves.
    // The rod: from his knee to its tip, bowed a little, its tip bent down. A
    // dip bends it more, from about halfway along to the tip, pulling the tip
    // straight down, so the line hangs straight from it however far it dips.
    // Where the rod is at fraction u along it.
    const [kneeX, kneeY] = fromRef(KNEE);
    const rodAt = (u, dip) => {
      const bend = Math.max(0, (u - 0.45) / 0.55) ** 2;
      return [lerp(kneeX, TIP[0], u), lerp(kneeY, TIP[1], u) + 0.02 * u * (1 - u) + 0.006 * smooth(0.94, 1, u) + dip * bend];
    };
    // How far the tip is pulled down at story time s, in painting heights: two
    // slight dips as the fish nudges the line, a clear one as it tugs, held a
    // little while it hangs on, and springing back up when it lets go.
    function dipAt(s) {
      let d = 0.016 * (pulse(s, 1.72, 0.4) + pulse(s, 2.32, 0.4));
      const yank = smooth(T.tug + 0.1, T.tug + 0.24, s) * (1 - 0.5 * smooth(T.tug + 0.3, T.tug + 0.95, s));
      if (s < T.release) d += 0.062 * yank + 0.004 * Math.sin(s * 6.5) * smooth(T.tug + 0.9, T.tug + 1.4, s);
      else { const a = s - T.release; d += 0.031 * Math.exp(-a * 3.2) * Math.cos(a * 8.5); }
      return d;
    }
    // Draw the rod as it is bent by `dip`: one glyph to the column, its joints marked.
    function drawRod(dip) {
      const n = 48, cs = new Float32Array(n + 1), rs = new Float32Array(n + 1);
      for (let j = 0; j <= n; j++) { const [x, y] = rodAt(j / n, dip); cs[j] = toC(x); rs[j] = toR(y); }
      const rowAt = (c) => { // the rod's row at column c (columns fall from the knee to the tip)
        let j = 1;
        while (j < n && cs[j] > c) j++;
        return lerp(rs[j - 1], rs[j], clamp01((cs[j - 1] - c) / (cs[j - 1] - cs[j] || 1)));
      };
      flat(Math.floor(cs[n]), cs[0], rowAt, set(tone(0.1), 1)); // from the whole column of its tip, which the line hangs in
      for (const u of JOINTS) { // a joint goes where the rod runs through the middle of a row, at or beside where it is
        const c = Math.floor(toC(rodAt(u, dip)[0]));
        for (const k of [c, c - 1, c + 1]) {
          const q = Math.round(rowAt(k + 0.5) * 2);
          if (q % 2) { set(tone(0.04), 1)(k, (q - 1) / 2, PLUS); break; }
        }
      }
    }

    // The fish. Each swims its loop until it leaves: the first comes to the
    // line at T.nudge, and when it lets go they all swim off to the left and
    // out of the picture, a moment apart. Where fish k's nose is at screen
    // time t, into `out`.
    const spot = [0, 0], ahead = [0, 0];
    const exitX = x0 - FISH_LONG * 1.5; // gone past the left edge of the screen
    const NIB = [ENTRY[0] + 0.006, ENTRY[1] + 0.004]; // its nose at the line
    const leave = FISH.map((_, k) => T.release + 0.06 + k * 0.1);
    const loop = (k, t, out) => {
      const [cx, cy, rad, period, phase, way] = FISH[k], a = phase + (way * 2 * Math.PI * t) / period;
      out[0] = cx + rad * Math.cos(a); out[1] = cy + rad * FLAT * Math.sin(a);
    };
    const from = FISH.map((_, k) => { const o = [0, 0]; loop(k, leave[k] / SPEED, o); return k ? o : NIB.slice(); }); // where each is as it leaves
    function fishAt(k, t, out) {
      const s = t * SPEED;
      loop(k, t, out);
      if (k === 0) { // the one that takes the bait
        const come = smooth(T.nudge - 0.2, T.nudge + 0.3, s);
        const jab = 0.008 * (pulse(s, 1.66, 0.3) + pulse(s, 2.26, 0.3)), pull = 0.014 * smooth(T.tug + 0.1, T.tug + 0.24, s) * (1 - 0.5 * smooth(T.tug + 0.3, T.tug + 0.95, s));
        out[0] = lerp(out[0], NIB[0] - jab * 0.9 + pull, come); out[1] = lerp(out[1], NIB[1] - jab * 0.3 + pull * 0.6, come);
      }
      if (s > leave[k]) { // away to the left, faster and faster, slightly up the water
        const a = s - leave[k], span = T.settle - 0.15 - leave[k], go = smooth(0, 0.35, a);
        const tx = from[k][0] - (from[k][0] - exitX) * (a / span) ** 1.4, ty = from[k][1] - 0.02 * (a / span);
        out[0] = lerp(out[0], tx, go); out[1] = lerp(out[1], ty, go);
      }
    }
    // A fish: a dark spindle under the pale water, pointing the way it swims
    // across the screen, and its tail, waving, in a glyph just behind it.
    function drawFish(k, t) {
      fishAt(k, t, spot); fishAt(k, t + 0.04, ahead);
      let hx = ahead[0] - spot[0], hy = ahead[1] - spot[1];
      if (Math.hypot(hx, hy) < 1e-4) { hx = NIB[0] - FISH[k][0]; hy = NIB[1] - FISH[k][1]; } // still at the line: it faces it
      const n = Math.hypot(hx, hy) || 1; hx /= n; hy /= n;
      const x = spot[0], y = spot[1], wave = Math.sin((2 * Math.PI * t) / BEAT + k * 1.7) * (1 + 2 * smooth(0, 0.5, t * SPEED - leave[k]));
      const reach = FISH_LONG + FISH_WIDE * 2;
      const c0 = Math.max(0, Math.floor(toC(x - reach))), c1 = Math.min(cols - 1, Math.ceil(toC(x + reach)));
      const h0 = Math.max(0, Math.floor((y - reach - y0) * PH)), h1 = Math.min(H2 - 1, Math.ceil((y + reach - y0) * PH));
      for (let h = h0; h <= h1; h++) for (let c = c0; c <= c1; c++) {
        const p = h * cols + c;
        if (kind[p] !== WATER) continue;
        const dx = X(c) - x, dy = Y(h) - y, a = -(dx * hx + dy * hy) / FISH_LONG; // 0 at the nose, 1 at the tip of the tail
        if (a < 0 || a > 0.82) continue;
        const sway = 0.5 * FISH_WIDE * wave * a * a, b = (dx * -hy + dy * hx - sway) / FISH_WIDE; // across, in girths from its spine
        const girth = a < 0.15 ? Math.sqrt(a / 0.15) : a < 0.5 ? 1 : 1 - (0.6 * (a - 0.5)) / 0.32;
        if (Math.abs(b) * 2 < girth + 0.6) paint[p] = tone(lerp(LIGHT[paint[p]], 0.16, 0.8));
      }
      // Its tail, by the way it is heading, flicking as it waves.
      const sway = 0.5 * FISH_WIDE * wave * 0.9, c = Math.floor(toC(x - 0.95 * FISH_LONG * hx - sway * hy)), r = Math.floor(toR(y - 0.95 * FISH_LONG * hy + sway * hx));
      if (on(c, r) && kind[r * 2 * cols + c] === WATER) set(tone(0.2), 0)(c, r, Math.abs(hx) > Math.abs(hy) ? (hx < 0 ? (wave > 0.3 ? OPEN : LT) : wave > 0.3 ? CLOSE : GT) : hy < 0 ? HAT : VEE);
    }

    // A ring on the water round the line: an ellipse rx across, its near and
    // far arcs in strokes, its ends in brackets, faint as `strength` is low.
    function ring(rx, strength) {
      const cx = toC(ENTRY[0]), cr = toR(ENTRY[1]), wide = rx * PU, tall = (rx * FLAT * PH) / 2;
      if (wide < 1) return;
      const put = (c, r, gl) => {
        if (!on(c, r) || kind[r * 2 * cols + c] !== WATER || kind[r * 2 * cols + cols + c] !== WATER) return;
        const i = r * cols + c;
        if (glyph[i] !== backG[i]) return; // the line and the fish keep their cells
        glyph[i] = gl; ink[i] = tone(LIGHT[paint[r * 2 * cols + c]] - 0.1 - 0.4 * strength); bold[i] = 0;
      };
      const edge = Math.max(1, wide * 0.12);
      for (const sgn of [-1, 1]) flat(cx - wide + edge, cx + wide - edge, (c) => cr + sgn * tall * Math.sqrt(Math.max(0, 1 - ((c - cx) / wide) ** 2)), put);
      put(Math.floor(cx - wide + edge * 0.5), Math.floor(cr), OPEN);
      put(Math.floor(cx + wide - edge * 0.5), Math.floor(cr), CLOSE);
    }

    // The flock: each bird drifts right at its own pace, its wings beating.
    const flock = FLOCK.map(([x, y]) => ({ x, y, pace: DRIFT * R(0.8, 1.2), phase: R(0, 1), bob: R(0, 6.28) }));
    const WINGS = [VEE, WAVE, HAT, WAVE];

    // ----- The handover: the last ring, and the painting loosening behind it.
    // How far out from the line each half cell is, as a share of the way to
    // the farthest corner of the screen: the ring passes it at T.last + reach
    // * RUN. When a blot reaches it after that (story time), and how long it
    // then takes to thin away; and the same for the fisherman, whose blots
    // start only once the ring has crossed the whole screen, so he goes last.
    const reach = new Float32Array(N), arrive = new Float32Array(N), lasts = new Float32Array(N), hisArrive = new Float32Array(N), hisLasts = new Float32Array(N);
    const RFLAT = 0.5; // the last ring is a little rounder than the others, and so reaches the sky sooner
    const reachOf = (x, y) => Math.hypot(x - ENTRY[0], (y - ENTRY[1]) / RFLAT);
    const far = Math.max(...[[x0, y0], [x0 + Wv, y0], [x0, bottom], [x0 + Wv, bottom]].map(([x, y]) => reachOf(x, y)));
    const CREST = 0.014 / far; // how wide the white crest of the ring is
    const HIS = T.last + RUN, GONE = T.end - 0.04, REST = GONE - 0.07; // when his blots start; when the last of him is gone, and the rest of the painting a little before
    // The blots: one in each square BLOT across, somewhere in it, some
    // stronger than others, each a soft round dab of water. Where they gather
    // thickest the painting goes first; they spread and merge, and the gaps
    // between them shrink and go last.
    const wet = new Float32Array(N); // how thickly the blots gather at each half cell
    const dc = Math.ceil(1.5 * BLOT * PU), dh = Math.ceil(1.5 * BLOT * PH), S2 = (0.5 * BLOT) ** 2;
    for (let by = y0 - BLOT; by < bottom + BLOT; by += BLOT) for (let bx = x0 - BLOT; bx < x0 + Wv + BLOT; bx += BLOT) {
      const cx = bx + R(0.15, 0.85) * BLOT, cy = by + R(0.15, 0.85) * BLOT, w = R(0.7, 1), c0 = Math.floor(toC(cx)), h0 = Math.floor((cy - y0) * PH);
      for (let h = Math.max(0, h0 - dh); h <= Math.min(H2 - 1, h0 + dh); h++) for (let c = Math.max(0, c0 - dc); c <= Math.min(cols - 1, c0 + dc); c++) {
        const dx = X(c) - cx, dy = Y(h) - cy;
        wet[h * cols + c] += w * Math.exp(-(dx * dx + dy * dy) / S2);
      }
    }
    // How soon a blot reaches each half cell, as a share of SOAK: the share of
    // the screen that is wetter, so that the blots take it up at an even pace.
    let dry = Infinity, wettest = 0;
    for (const v of wet) { dry = Math.min(dry, v); wettest = Math.max(wettest, v); }
    const bin = (v) => Math.min(255, Math.floor(((v - dry) / (wettest - dry || 1)) * 256)), wetter = new Float32Array(257);
    for (const v of wet) wetter[bin(v)]++;
    for (let b = 255; b >= 0; b--) wetter[b] += wetter[b + 1]; // how many are in this bin or a wetter one
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = X(c), y = Y(h), k = clamp01(wetter[bin(wet[p]) + 1] / N + 0.2 * (noise(x * 16, y * 16) - 0.5)); // the blots' edges are uneven
      reach[p] = reachOf(x, y) / far;
      const ring = T.last + reach[p] * RUN, room = Math.min(1, (REST - ring) / (SOAK + THINS)); // far out, the ring comes late and there is less time
      arrive[p] = ring + 0.01 + room * SOAK * k; lasts[p] = room * THINS;
      hisArrive[p] = HIS + 0.6 * (GONE - HIS) * k; hisLasts[p] = 0.4 * (GONE - HIS); // he has less time: his blots spread for longer, so that his ink loosens bit by bit
    }
    const wisped = new Uint8Array(N); // where the wisps of his hair are, this frame: they go with him
    const his = (p) => figure[0][p] || figure[1][p] || wisped[p];
    // How far a half cell has thinned at story time s: 0 untouched, 1 gone.
    const thinned = (p, s) => (his(p) ? (s - hisArrive[p]) / hisLasts[p] : (s - arrive[p]) / lasts[p]);
    function loosen(s) {
      const front = (s - T.last) / RUN; // the ring, as far out as reach
      for (let p = 0; p < N; p++) {
        if (!paint[p]) continue;
        const a = thinned(p, s);
        if (a <= 0) { if (front > reach[p] && front - reach[p] < CREST && !his(p)) paint[p] = tone(0.98); continue; } // the white crest of the ring, as it passes behind him
        if (a < PALE) paint[p] = tone(lerp(LIGHT[paint[p]], PAPER, smooth(0, PALE, a))); // the ink pales to the paper's own tone
        else if (a < 1) { const q = Math.floor(((a - PALE) / (1 - PALE)) * 6); paint[p] = q ? THIN + 6 - q : tone(PAPER); } // and the paper thins to the page
        else paint[p] = 0;
      }
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
        if (glyph[i] === 32) continue;
        const a = Math.min(thinned(r * 2 * cols + c, s), thinned((r * 2 + 1) * cols + c, s)); // a character pales with the later half of its cell, and goes once that is plain paper
        if (a >= PALE) glyph[i] = 32;
        else if (a > 0) ink[i] = tone(lerp(LIGHT[ink[i]], PAPER, smooth(0, PALE, a)));
      }
      const rho = front * far; // and in strokes, at its front
      if (rho > 0 && rho < far * 1.05) {
        const cx = toC(ENTRY[0]), cr = toR(ENTRY[1]), wide = rho * PU, tall = (rho * RFLAT * PH) / 2;
        for (let c = Math.max(0, Math.floor(cx - wide)); c <= Math.min(cols - 1, Math.ceil(cx + wide)); c++) {
          const u = (c + 0.5 - cx) / wide;
          if (Math.abs(u) > 1) continue;
          for (const sgn of [-1, 1]) {
            const y = cr + sgn * tall * Math.sqrt(1 - u * u), r = Math.floor(y);
            if (!on(c, r) || !paint[r * 2 * cols + c]) continue;
            glyph[r * cols + c] = Math.abs(u) > 0.92 ? (u < 0 ? OPEN : CLOSE) : y - r < 0.5 ? DASH : WAVE;
            ink[r * cols + c] = tone(0.98); bold[r * cols + c] = 0;
          }
        }
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the film started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        paint.set(back); glyph.set(backG); ink.set(backI); bold.set(backB);

        // The light on the water shimmers: each streak is a stroke of white
        // that brightens and thins along its length as a slow wave runs
        // through it, painted white where it is brightest.
        for (const [xa, xb, y] of STREAKS) {
          const r = Math.floor(toR(y)), high = toR(y) - r < 0.5;
          if (r < 0 || r >= rows) continue;
          for (let c = Math.max(0, Math.floor(toC(xa))); c <= Math.min(cols - 1, Math.ceil(toC(xb))); c++) {
            const p = (r * 2 + (high ? 0 : 1)) * cols + c, x = X(c), k = Math.min(x - xa, xb - x) / (xb - xa), i = r * cols + c;
            if (kind[p] !== WATER || k < 0) continue;
            const glow = noise(x * 14 - t * GLIMMER * 14, y * 50) + 0.7 * smooth(0, 0.3, k) - 0.3;
            if (glow > 0.62) paint[p] = tone(1);
            if (glow > 0.3 && glyph[i] === 32) { glyph[i] = high ? DASH : LOW; ink[i] = tone(1); }
          }
        }
        // The shrubs' leaves stir in the breeze.
        for (const [i, phase, colour] of leaves) {
          const sway = Math.sin(2 * Math.PI * BREEZE * t - X(i % cols) * 9 + phase);
          glyph[i] = sway > 0.4 ? HIGH : sway < -0.4 ? TICK : phase < 2 ? STAR : phase < 4 ? QUOTE : COMMA;
          ink[i] = colour; bold[i] = 0;
        }
        // The fish, and the rings on the water.
        for (let k = 0; k < FISH.length; k++) drawFish(k, t);
        const fade = 1 - smooth(T.settle - 0.2, T.last, s);
        for (const [at, strength] of RINGS) {
          const age = s - at, k = strength * Math.exp(-age / (1.5 * strength)) * fade; // a weaker ring fades sooner
          if (age > 0 && k > 0.06) ring(0.014 + SPREAD * age, k);
        }
        // The line, from the rod's tip down into the water, and the rod.
        const dip = dipAt(s), [tx, ty] = rodAt(1, dip);
        line(toC(tx), toR(ty) + 0.3, toC(ENTRY[0]), toR(ENTRY[1]), set(tone(0.3), 0));
        drawRod(dip);

        // The fisherman: his shoulders rising and falling with his breath, and
        // his head lifting a little as he looks up at the line, then bowing
        // again. While it is lifted, the box round it is painted again, turned.
        const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / BREATH);
        const tilt = LIFT * smooth(T.look, T.look + 0.45, s) * (1 - smooth(T.settle, T.settle + 0.6, s));
        if (tilt) for (const b of [0, 1]) {
          for (let h = Math.max(0, bh0 - 1); h <= Math.min(H2 - 1, bh1 + 1); h++) for (let c = Math.max(0, bc0 - 1); c <= Math.min(cols - 1, bc1 + 1); c++) {
            const p = h * cols + c;
            lifted[b][p] = figure[b][p]; liftedW[b][p] = whats[b][p];
          }
          paintFigure(lifted[b], liftedW[b], b, tilt, bc0, bc1, bh0, bh1);
        }
        const turning = (c, h) => tilt && inBox(c, h);
        for (let h = fh0; h <= fh1; h++) for (let c = fc0; c <= fc1; c++) {
          const p = h * cols + c, F = (turning(c, h) ? lifted : figure)[breath > 0.42 + 0.16 * hash(c, 77) ? 1 : 0];
          if (F[p]) paint[p] = F[p];
        }
        for (let r = Math.floor(fh0 / 2); r <= fh1 >> 1; r++) for (let c = fc0; c <= fc1; c++) {
          const i = r * cols + c, p = r * 2 * cols + c;
          if (turning(c, 2 * r) || turning(c, 2 * r + 1)) { // round his lifted head: strands wherever his hair is now, and the rest of him as it was
            const W = liftedW[0], hair = strand(c, r, W), g = hair || (strand(c, r, what) ? 32 : figG[i]);
            if (W[p] || W[p + cols] || g !== 32) { glyph[i] = g; ink[i] = hair ? STRANDS : figI[i]; bold[i] = 0; }
          } else if (what[p] || what[p + cols] || figG[i] !== 32) { glyph[i] = figG[i]; ink[i] = figI[i]; bold[i] = 0; }
        }
        // His smile: no line, only the skin a shade darker along the corner of
        // his mouth, turning up toward his cheek. It comes once he has looked
        // up, and stays, fainter, once he has bowed his head again.
        const smile = smooth(T.look + 0.5, T.look + 0.9, s) * (1 - 0.5 * smooth(T.settle + 0.3, T.settle + 0.7, s));
        if (smile > 0) { // the half cells of his face whose middles lie within half a half cell of it
          const shade = SKIN + Math.round(3 - 2 * smile), W = tilt ? liftedW[0] : what, near = (0.5 * SRC) / (PH * FIG * HEAD);
          for (let h = bh0; h <= bh1; h++) for (let c = bc0; c <= bc1; c++) {
            const p = h * cols + c;
            if (W[p] !== FLESH || paint[p] <= shade) continue;
            const [hx, hy] = turn(...toHead(toBody(X(c), Y(h))), -tilt);
            if (Math.min(apart(hx, hy, SMILE[0], SMILE[1]), apart(hx, hy, SMILE[1], SMILE[2])) < near) paint[p] = shade;
          }
        }
        // The wisps at the end of his hair: each a line of ink one half cell
        // thick, a little paler toward its tip, which stirs in the breeze, the
        // rest of it lying still. They lie behind the shrubs.
        wisped.fill(0);
        for (const { dark, pts, phase } of wisps) {
          const xa = pts[0][0], xb = pts[pts.length - 1][0];
          for (let c = Math.max(0, Math.floor(toC(xa))), last = -1; c <= Math.min(cols - 1, Math.floor(toC(xb))); c++) {
            const x = X(c), u = clamp01((x - xa) / (xb - xa));
            const y = along(pts, x) - 0.01 * u * u * Math.sin(2 * Math.PI * BREEZE * 1.3 * t + phase - u * 3);
            const h = Math.floor((y - y0) * PH), L = Math.max(0.04, dark + 0.16 * u * u + 0.12 * (noise(x * 30, phase) - 0.5)); // the brush runs drier in places
            for (let k = last < 0 ? h : Math.min(h, last + 1); k <= (last < 0 ? h : Math.max(h, last - 1)); k++) { // down (or up) from where it was in the last column, so that it never breaks
              const p = k * cols + c;
              if (k < 0 || k >= H2 || (what[p] && what[p] !== HAIRS && what[p] !== TRAIL) || kind[p] === SHRUB || LIGHT[paint[p]] <= L) continue;
              paint[p] = tone(L); wisped[p] = 1;
              if (figG[(k >> 1) * cols + c] === 32) glyph[(k >> 1) * cols + c] = 32;
            }
            last = h;
          }
        }

        // The white flecks of paint, over everything but him; then the birds.
        for (const p of specks) if (!figure[0][p] && !(tilt && lifted[0][p])) paint[p] = tone(1);
        for (const b of flock) {
          const c = Math.floor(toC(b.x + b.pace * t)), r = Math.floor(toR(b.y + 0.004 * Math.sin(t * 1.3 + b.bob)));
          if (on(c, r)) set(tone(0.3), 0)(c, r, WINGS[Math.floor(t / (FLAP / 4) + b.phase * 4) & 3]);
        }
        if (s > T.last) loosen(s);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `freezeAt` holds one
  // moment (in seconds) on screen instead of playing. Reduced motion holds the
  // moment he looks up at the line, smiling, with the fish on it.
  const film = { length: LENGTH, still: 5 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
