/*
 * The wanderer in the wind: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="wind-wanderer.js"></script>
 *   <script>WindWanderer.play().then(showThePage);</script>
 *
 * A Chinese ink-wash painting in grey, black and off-white, with one muted
 * red-brown. A figure in layered grey and charcoal robes stands in tall grass
 * in wind and rain, seen in profile from the knees up, facing left, holding an
 * oil-paper umbrella into the wind. The head is bowed and the eyes are closed.
 * Hair, braid, sleeve, sash and skirt stream to the right, the rain slants
 * the same way, the grass bends in waves and a few dark leaves blow past. A
 * stronger gust tips the umbrella further and the grip tightens; as it eases,
 * the head rises to level and the eyes open, looking left. Three small birds
 * in the upper right fly off through the right edge, one after another. Then
 * a last gust peels the painting off from the left in flakes of ink and wash
 * shaped like brush strokes, which lift, curl and thin as they blow away to
 * the right, the calligraphy and the red umbrella last, to show the page.
 * Five seconds (LENGTH, below).
 *
 * The camera never moves. The whole of it is a pure function of time:
 * createScene().render(t) fills a grid of characters and the colours behind
 * them, and the stage (ascii-stage.js) paints that grid on a canvas.
 */
const WindWanderer = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description.
  const T = {
    gust: 3.0,   // a stronger gust arrives
    peak: 3.8,   // at its strongest: the umbrella furthest over, the grip tight, the robes whipping hardest
    ease: 4.5,   // the gust eases, and the head starts to rise
    open: 5.3,   // the eyes start to open
    level: 6.5,  // the head is level and the eyes are open, looking left; the birds fly off (BIRDS), the last gone by 9.0, and the figure holds still
    last: 10.0,  // the clip is over: a last, stronger gust peels the painting off, from the left
    end: 11.3,   // and has carried all of it away
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Ambient motion runs on screen time, so it stays as gentle as the
  // description has it however fast the story is told.
  const WAVE = 1.3;   // waves a second running out along the hair, the braid, the sleeve, the sash and the skirt
  const SWAY = 0.55;  // waves a second running through the grass, left to right
  const RAIN = 1.5;   // screen heights a second the rain falls
  const SLANT = 0.55; // columns the rain moves right for each row it falls: it is driven the way the hair blows
  const BEAT = 0.32;  // seconds to a bird's wingbeat

  // Colours. `swatch` adds a run of colours to INK and gives the index of the first.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const NL = 40; // steps of grey, from ink to the paper
  const shade = (L) => { const v = 16 + 226 * L; return [v, v - 1.5, v + 3.5]; }; // the faint cool cast the painting's greys have
  const css = (rgb, a = 1) => (a < 1 ? `rgba(${rgb.map(Math.round).join(',')},${a})` : '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join(''));
  const GREY = swatch(...Array.from({ length: NL }, (_, i) => css(shade(i / (NL - 1)))));
  const tone = (L) => GREY + (L <= 0 ? 0 : L >= 1 ? NL - 1 : Math.round(L * (NL - 1)));
  const RUST = swatch('#2b1517', '#3b1c1e', '#4b2424', '#5d2e2b', '#714039', '#8a5850'); // the canopy, from its darkest fold to its ribs
  const DROP = swatch('rgba(52,51,58,0.34)', 'rgba(232,231,236,0.32)', 'rgba(116,50,44,0.45)'); // rain over the paper, over the robes, and the few red-brown streaks
  // The painting carried off at the end, thinning as it goes: the greys in FL
  // lightnesses and the canopy's red-brown in two shades, each in FA
  // strengths short of solid (solid is the colour itself).
  const FL = 16, FA = 8;
  const thin = (rgb) => Array.from({ length: FA }, (_, a) => css(rgb, +((a + 1) / (FA + 1)).toFixed(3)));
  const FLY = swatch(...Array.from({ length: FL }, (_, i) => thin(shade(i / (FL - 1)))).flat());
  const FLYR = swatch(...thin([59, 28, 30]), ...thin([93, 46, 43]));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVY, OPEN, SHUT, LESS, VEE, HAT, RING, KNOT, AT] = code("|/\\_-'`,.~()<v^o%@");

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

  // The painting, in its own heights: x across from its left edge, y down
  // from its top; it is 1.49 wide. The figure and the umbrella keep to the
  // left of the screen; the birds, the calligraphy, the seal and the pale disc
  // to the right. A wider screen has more grass, rain and mist at the sides and
  // between them; a narrower one gives up some of the empty middle and then
  // shows the painting smaller, with more sky above and more grass below.
  const XLEFT = -0.03, XEDGE = 1.49;      // the umbrella's left tip, and the painting's right edge past the pale disc
  const NEED = XEDGE - XLEFT, SQUEEZE = 0.2; // the width that must be seen, and how much of the middle may be given up for it
  const ZOOM = 1.2;                        // a little closer than the painting, so that the face reads
  const YC = 0.03 + 0.5 / ZOOM;            // the painting's y at the middle of the screen

  // The umbrella at rest: the hand it turns about, the top of the canopy, the
  // two ends of its rim, and how far the rim bows down between them.
  const HAND = [0.297, 0.458], APEX = [0.212, 0.075], LEFT = [-0.015, 0.19], RIGHT = [0.575, 0.098], SAG = 0.012;
  const RIBS = 13;
  const TILT = 0.12;   // radians the gust tips it further toward the left
  const SHAKE = 0.02;  // and the tremble, in radians
  // The head: drawn larger than the painting has it, so that the face reads.
  // It turns about PIVOT, at the top of the neck. FACE is the painting heights
  // from brow to chin; the head's own units are faces, u back from the
  // pivot, v down, facing left and level.
  const PIVOT = [0.395, 0.272], FACE = 0.05 * 1.5, BOW = 0.38;
  const PROFILE = [ // the front of the face, from the hairline down to under the chin, then the jaw back to the ear
    [-0.72, -1.0], [-0.8, -0.75], [-0.82, -0.55], [-0.77, -0.42], [-0.97, -0.14], [-0.82, -0.05],
    [-0.85, 0.06], [-0.77, 0.12], [-0.84, 0.18], [-0.8, 0.33], [-0.66, 0.47], [-0.36, 0.44], [0.0, 0.2], [0.02, -0.3], [-0.25, -0.8],
  ];
  const CHIN = 10; // the profile's points up to here are the front of the face
  const EYE = [-0.62, -0.44], MOUTH = [-0.74, 0.12];
  // The birds, as the painting has them: [across, down, story seconds after T.level they leave], in the order they go.
  const BIRDS = [[1.206, 0.274, 0], [1.051, 0.24, 0.45], [1.007, 0.315, 0.9]];
  // The calligraphy: two columns of brush marks, [across, top, how many marks],
  // the right-hand one first; then the seal under them, and the pale disc.
  const SCRIPT = [[1.28, 0.12, 5], [1.225, 0.18, 4]], GLYPH_H = 0.04, GLYPH_W = 0.036;
  const SEAL = [1.19, 0.41, 0.022, 0.042], DISC = [1.381, 0.473, 0.027];
  // Strokes the brush marks are made of, in a unit box: [x0, y0, x1, y1].
  const STROKES = [
    [0.1, 0.18, 0.9, 0.12], [0.14, 0.5, 0.86, 0.46], [0.08, 0.86, 0.94, 0.8], // across: top, middle, foot
    [0.5, 0.02, 0.5, 0.98], [0.24, 0.12, 0.2, 0.9], [0.76, 0.1, 0.8, 0.92],  // down: middle, left, right
    [0.55, 0.4, 0.06, 0.96], [0.45, 0.4, 0.96, 0.96],                        // falling to the left and to the right
    [0.42, 0.0, 0.58, 0.14], [0.78, 0.24, 0.6, 0.6],                          // a dot at the top, a short hook
  ];
  // The last gust peels the painting off as flakes of ink and wash shaped like
  // brush strokes: cut about FLAKE[0] painting heights apart across and
  // FLAKE[1] apart down, each slanting up to the right, blunt at the end the
  // wind comes from and TAPER narrower at the other. The gust's ragged
  // front reaches the right edge FRONT story seconds after T.last. Each flake
  // it reaches lifts, blows right and up, turns, curls and thins from its
  // edges in, within LIFE story seconds where it is dark ink and PAPER times
  // that where it is bare paper. The umbrella's canopy holds until HOLD after
  // T.last and then peels from its left end; the calligraphy and the seal hold
  // until MARKS.
  const FLAKE = [0.15, 0.065], TAPER = 0.4, FRONT = 0.6, RAG = 0.12, LIFE = 0.6, PAPER = 0.6, HOLD = 0.55, MARKS = 0.62;
  // A flake's flight, in screen widths after tau story seconds aloft: right
  // DRIFT[0] tau + DRIFT[1] tau^2, up RISE[0] tau + RISE[1] tau^2. Over its
  // life it is drawn out along its length by up to STRETCH, and it bends as it
  // curls: its ends swing across by up to BEND of its half length, further as
  // it is drawn out.
  const DRIFT = [0.3, 1], RISE = [0.06, 0.36], STRETCH = 0.5, BEND = 0.7;

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const H2 = rows * 2, N = cols * H2;
    let PU = (ZOOM * H2 * aspect) / 2; // columns to a painting height
    if (cols < (NEED - SQUEEZE) * PU) PU = cols / (NEED - SQUEEZE);
    const PH = (PU * 2) / aspect;      // half rows to a painting height
    const spare = cols - NEED * PU, mL = Math.max(0, spare) * 0.3;
    const top = YC - H2 / PH / 2;      // the painting's y at the top of the screen
    const colF = (x) => (x - XLEFT) * PU + mL;   // the column of x on the figure's side
    const colR = (x) => cols - (XEDGE - x) * PU; // and on the right
    const half = (y) => (y - top) * PH;          // the half row of y
    const X = (c) => (c + 0.5 - mL) / PU + XLEFT, XR = (c) => XEDGE - (cols - c - 0.5) / PU, Y = (h) => (h + 0.5) / PH + top;
    const bottom = Y(H2 - 1); // the painting's y at the foot of the screen

    const glyph = new Uint8Array(cols * rows), ink = new Uint8Array(cols * rows), bold = new Uint8Array(cols * rows), paint = new Uint8Array(N);
    const lum = new Float32Array(N), fix = new Uint8Array(N), what = new Uint8Array(N);
    const BG = 0, FIG = 1, SKIN = 2, UMB = 3; // what is in a half cell
    const inside = (c, h) => c >= 0 && c < cols && h >= 0 && h < H2;

    // The paper and its washes, which never move: off-white, a grey wash along
    // the top and soft clouds of mist, a pale grey under the umbrella and
    // behind the head for the pale face to show against, a band of mist
    // across the right that the pale disc sits in, the ground under the grass
    // darkening to the foot of the screen, and the dark wash the skirt
    // dissolves into. Then the grain of the paper: a threshold for each half
    // cell to dither between greys, and a few specks.
    const base = new Float32Array(N), thr = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) {
      const y = Y(h), ys = (h + 0.5) / H2;
      for (let c = 0; c < cols; c++, p++) {
        const x = X(c), xr = XR(c);
        thr[p] = ((BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16 + 0.7 * hash(c, h + 7)) % 1;
        let L = 0.97;
        L -= 0.17 * (1 - smooth(0.02, 0.2 + 0.1 * noise(x * 3, 5), ys)) * (0.5 + 0.5 * noise(x * 2.2 + 3, 1));
        L -= 0.1 * smooth(0.5, 0.85, noise(x * 2.6 + 11, y * 4.5));
        L -= 0.15 * smooth(0.9, 0.35, Math.hypot((x - 0.25) / 0.16, (y - 0.33) / 0.17)) * (0.8 + 0.2 * noise(x * 9, y * 9));
        L -= 0.13 * smooth(1.0, 1.25, xr) * Math.exp(-(((y - 0.47) / 0.1) ** 2)) * (0.7 + 0.3 * noise(xr * 6, y * 9 + 4));
        const disc = Math.hypot(xr - DISC[0], y - DISC[1]) / DISC[2];
        if (disc < 2.4) L = lerp(L, 1, disc < 1 ? 1 : 0.6 * (1 - smooth(1, 2.4, disc)));
        L -= 0.36 * smooth(0.6, 1.02, y + 0.1 * (noise(x * 4, 9) - 0.5)) * (0.7 + 0.3 * noise(x * 7, y * 3 + 20));
        L -= 0.38 * smooth(0.55, 1, 1 - Math.hypot((x - 0.66) / 0.15, (y - 0.82) / 0.08) + 0.35 * (noise(x * 12, y * 12) - 0.5));
        if (hash(c, h + 3) < 0.012) L -= 0.1 + 0.12 * hash(h, c);
        base[p] = L;
      }
    }
    const specks = []; // cells with a speck of grit drawn in them where the paper is pale, and its character
    for (let i = 0; i < cols * rows; i++) { const n = hash((i % cols) + 17, Math.floor(i / cols) * 3 + 5); if (n < 0.02) specks.push(i, n < 0.008 ? DOT : n < 0.014 ? HIGH : TICK); }

    // The calligraphy and the seal: the brush marks of each column, worked
    // out once and drawn the same every frame; the seal is a small dark block.
    const script = [], shield = new Uint8Array(cols * rows); // cells the rain and the birds keep off
    const cw = GLYPH_W * PU, chh = (GLYPH_H * PH) / 2; // a mark's width in columns and height in rows
    for (const [x, y0, n] of SCRIPT) {
      for (let k = 0; k < n; k++) {
        const pick = [(rand() * 3) | 0, 3 + ((rand() * 3) | 0)], c0 = colR(x) - cw / 2, r0 = half(y0 + k * (GLYPH_H + 0.008)) / 2; // one stroke across and one down, at least
        while (pick.length < 4) { const i = (rand() * STROKES.length) | 0; if (!pick.includes(i)) pick.push(i); }
        for (const i of pick) { const [a, b, e, f] = STROKES[i]; script.push(c0 + a * cw, r0 + b * chh, c0 + e * cw, r0 + f * chh); }
      }
    }
    const dots = [colR(SCRIPT[0][0]) - cw * 0.4, half(SCRIPT[0][1] + 2 * (GLYPH_H + 0.008) - 0.004) / 2, COMMA]; // the pause after the second mark on the right, and the dots under the left-hand column
    for (let k = 0; k < 3; k++) dots.push(colR(SCRIPT[1][0]), half(SCRIPT[1][1] + 4 * (GLYPH_H + 0.008) + k * 0.016) / 2, DOT);
    const sc0 = Math.round(colR(SEAL[0])), sw = Math.max(1, Math.round(SEAL[2] * PU)), sh0 = Math.round(half(SEAL[1])), shh = Math.max(2, Math.round(SEAL[3] * PH));
    for (let h = sh0; h < sh0 + shh; h++) for (let c = sc0; c < sc0 + sw; c++) if (inside(c, h)) shield[(h >> 1) * cols + c] = 1;
    const mark = (c, r, g) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = g; ink[i] = tone(0.04); bold[i] = 1; } };
    for (let k = 0; k < script.length; k += 4) line(script[k], script[k + 1], script[k + 2], script[k + 3], (c, r) => { if (c >= 0 && c < cols && r >= 0 && r < rows) shield[r * cols + c] = 1; });

    // The grass: reeds rooted along the ground, taller toward the right and
    // thinner behind the figure's skirt, many with a leaf. Each: root column
    // and row, height in rows, how far it leans, its phase, tone, whether it
    // stands in front of the figure, and where along it a leaf grows.
    const blades = [];
    const ground0 = 0.84, ground1 = Math.max(0.98, bottom + 0.1), layers = 1 + Math.floor((ground1 - ground0) / 0.3); // a tall screen has more ground below
    for (let c = -10; c < cols + 2; c += R(1.1, 2.4) * Math.max(1, PU / 110)) {
      const x = X(c), behind = 0.7 * Math.exp(-(((x - 0.6) / 0.16) ** 2));
      for (let j = 0; j < layers; j++) {
        if (rand() < behind) continue;
        const y0 = lerp(ground0, ground1, (j + rand()) / layers), tall = R(0.16, 0.32) + 0.16 * smooth(0.7, 1.1, x);
        blades.push(c + 0.5, half(y0) / 2, (tall * PH) / 2, R(0.45, 0.85), R(0, 6.28), R(0.4, 0.66), x < 0.37 && y0 > 0.9 ? 1 : 0, rand() < 0.7 ? R(0.4, 0.7) : -1);
      }
    }

    // How hard the wind blows at story time s: steady, a stronger gust, the last gust.
    const gustAt = (s) => smooth(T.gust, T.peak, s) * (1 - smooth(T.ease - 0.2, T.ease + 1.3, s));
    const lastAt = (s) => smooth(T.last - 0.2, T.last + 0.5, s);
    // The waves along the cloth and the hair speed up in the gust: their
    // phase is tabulated once, 60 steps a second of screen time.
    const phases = new Float32Array(Math.ceil(LENGTH * 60) + 2);
    for (let i = 1; i < phases.length; i++) phases[i] = phases[i - 1] + (2 * Math.PI * WAVE * (1 + 0.7 * gustAt((i / 60) * SPEED) + 0.8 * lastAt((i / 60) * SPEED))) / 60;
    const phaseAt = (t) => { const k = Math.min(phases.length - 2, t * 60), i = k | 0; return lerp(phases[i], phases[i + 1], k - i); };

    // The figure's box on the screen, and per column the flags at this moment.
    const fc0 = Math.max(0, Math.floor(colF(-0.06))), fc1 = Math.min(cols - 1, Math.ceil(colF(1.02)));
    const fh0 = Math.max(0, Math.floor(half(0.15))), fh1 = H2 - 1;
    const sleeveC = new Float32Array(cols), sleeveW = new Float32Array(cols), sleeveK = new Float32Array(cols);
    const hairU = new Float32Array(cols), hairL = new Float32Array(cols), hairK = new Float32Array(cols);
    const braidC = new Float32Array(cols), braidK = new Float32Array(cols);
    const skirtB = new Float32Array(H2), skirtF = new Float32Array(H2), skirtK = new Float32Array(H2); // per half row: back edge, front edge, and how far it streams

    // The state of the moment, set at the start of each frame.
    let ph = 0, wind = 1, reach = 1, cb = 1, sb = 0, openNow = 0, gripNow = 0;
    const toHead = (x, y) => { const dx = (x - PIVOT[0]) / FACE, dy = (y - PIVOT[1]) / FACE; return [dx * cb - dy * sb, dx * sb + dy * cb]; };
    const fromHead = (u, v) => [PIVOT[0] + FACE * (u * cb + v * sb), PIVOT[1] + FACE * (-u * sb + v * cb)];
    const inFace = (u, v) => { // inside the face's outline (even-odd)
      let on = false;
      for (let i = 0, j = PROFILE.length - 1; i < PROFILE.length; j = i++) {
        const [ui, vi] = PROFILE[i], [uj, vj] = PROFILE[j];
        if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) on = !on;
      }
      return on;
    };
    const seg = (x, y, ax, ay, bx, by) => { // distance from (x, y) to the segment from a to b
      const dx = bx - ax, dy = by - ay, k = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
      return Math.hypot(x - ax - dx * k, y - ay - dy * k);
    };

    // The waves along a flag: nothing at its root, growing toward its tip, travelling out to the right.
    const flap = (k, along, len) => k * Math.sin(2 * Math.PI * (along / len) - ph);
    function setFlags() {
      for (let c = fc0; c <= fc1; c++) {
        const x = X(c);
        let k = (x - 0.34) / (0.62 * reach); // the hanging sleeve: from the elbow out to the right
        sleeveK[c] = k > 0 && k < 1.2 ? 1 - smooth(0.35, 1.1, k) : 0;
        sleeveC[c] = 0.5 + 0.13 * (x - 0.34) + 0.03 * wind * flap(k, x - 0.34, 0.3);
        sleeveW[c] = (0.036 + 0.02 * Math.sin(Math.PI * clamp01(k * 1.4))) * (1 - 0.55 * Math.min(1, k) ** 2);
        k = (x - 0.4) / (0.3 * reach); // the hair: a mass from the back of the head, thinning into strands
        hairK[c] = k > 0 && k < 1.1 ? 1 - smooth(0.3, 1.05, k) : 0;
        const wv = 0.022 * wind * flap(k, x - 0.4, 0.22);
        hairU[c] = 0.212 + 0.12 * Math.max(0, x - 0.4) + wv * 0.7;
        hairL[c] = 0.305 - 0.1 * Math.max(0, x - 0.4) + wv;
        k = (x - 0.43) / (0.25 * reach); // the braid: down from the nape and far out to the right
        braidK[c] = k > 0 && k < 1 ? 1 : 0;
        braidC[c] = 0.3 + 0.26 * (x - 0.43) + 0.018 * wind * flap(k, x - 0.43, 0.2);
      }
      for (let h = fh0; h <= fh1; h++) {
        const y = Y(h), k = smooth(0.54, 0.9, y);
        skirtF[h] = 0.344 - 0.045 * smooth(0.56, 0.82, y) + 0.012 * smooth(0.82, 1, y);
        skirtB[h] = 0.46 + 0.06 * k;
        skirtK[h] = (0.1 + 0.3 * k) * reach * (1 + 0.12 * Math.sin((2 * Math.PI * (y - 0.55)) / 0.3 - ph * 0.8));
      }
    }

    // The robes, the hands and the hair below the head at (x, y): their
    // lightness, or -1 where there is none. `part` says what it is, and
    // `alpha` how solid: the streaming cloth and hair thin out into wash.
    let part = BG, alpha = 1;
    function body(x, y, c, h) {
      part = FIG; alpha = 1;
      if (x > 0.27 && x < 0.53 && y > 0.28 && y < 0.66) { // the solid parts, all within this box
        const gx = x - HAND[0] - ux, gy = y - HAND[1] - uy; // the umbrella hand goes with the umbrella's pull
        if ((gx / (0.017 - 0.003 * gripNow)) ** 2 + ((gy + 0.002) / 0.021) ** 2 < 1) { part = SKIN; return 0.97; }
        if (((x - 0.327) / 0.011) ** 2 + ((y - 0.459) / 0.018) ** 2 < 1) return 0.08; // the cuff
        if (seg(x, y, 0.4, 0.47, 0.335, 0.46) < 0.025) return 0.2 + 0.07 * noise(x * 40, y * 40); // the sleeve over the forearm
        if (seg(x, y, 0.428, 0.35, 0.4, 0.47) < 0.037) return 0.22 + 0.12 * smooth(0.38, 0.33, y) + 0.06 * noise(x * 40, y * 30); // and over the upper arm, lighter at the shoulder
        if (y < 0.46) { const q = (y - 0.28) / 0.18; if (Math.abs(x - 0.445 - 0.05 * q) < 0.03 * (1 - q * q)) return 0.07; } // the hair down the back
        if (((x - 0.426) / 0.0105) ** 2 + ((y - 0.634) / 0.022) ** 2 < 1) { part = SKIN; return 0.95; } // the far hand, hanging relaxed
        if (y > 0.598 && y < 0.613 && Math.abs(x - 0.427) < 0.016) return 0.1; // and its cuff
        if (y > 0.52 && y < 0.552 && x > 0.338 && x < 0.468) return 0.12; // the sash
        if (y > 0.3 && y < 0.53) { // the body of the robe, from the shoulders to the waist
          const front = lerp(0.372, 0.343, smooth(0.3, 0.53, y)), back = 0.455 + 0.015 * Math.sin(Math.PI * clamp01((y - 0.32) / 0.2));
          if (x > front && x < back && y > 0.3 + 0.35 * Math.max(0, x - 0.42) ** 1.2) return 0.3 + 0.1 * noise(x * 30, y * 24) + 0.08 * smooth(0.43, 0.46, x);
        }
      }
      // What streams out to the right thins into wash at its edges, so it is
      // laid front to back, each layer over whatever shows through the ones
      // in front of it: the hanging sleeve, the skirt, the braid, the hair.
      let sum = 0, cover = 0;
      const lay = (L, a) => { sum += (1 - cover) * a * L; cover += (1 - cover) * a; };
      if (sleeveK[c] > 0) { // the hanging sleeve, streaming out to the right and dissolving
        const d = Math.abs(y - sleeveC[c]) / sleeveW[c];
        if (d < 1.3) lay(0.42 + 0.16 * (1 - sleeveK[c]) + 0.08 * noise(x * 20, y * 50), clamp01(sleeveK[c] * (0.5 + 0.9 * noise(x * 7, y * 70)) * 1.5) * (1 - smooth(0.85, 1.3, d)));
      }
      if (y > 0.545) { // the skirt: a dark core, and a lighter panel streaming out behind it, both dissolving into the wash below the knees
        const k = (x - skirtB[h]) / skirtK[h], foot = y < 0.9 ? 1 : 1 - smooth(0.94, 1.12, y + 0.05 * noise(x * 30, 7));
        if (x > skirtF[h] && x < skirtB[h]) lay(0.28 + 0.1 * noise(x * 25, y * 18) + 0.08 * smooth(0.8, 1, y), foot);
        else if (k > 0 && k < 1.25) lay(0.42 + 0.2 * Math.min(1, k) + 0.08 * noise(x * 20, y * 40), foot * clamp01((1 - smooth(0.2, 1.2, k)) * (0.55 + 0.8 * noise(x * 8, y * 60)) * 1.4));
      }
      if (braidK[c] > 0 && Math.abs(y - braidC[c]) < 0.0095) lay(0.26, 1); // the braid, under its plaits
      else if (hairK[c] > 0 && y > hairU[c] - 0.01 && y < hairL[c] + 0.01) { // the hair streaming from the back of the head
        lay(0.06 + 0.06 * noise(x * 30, y * 80), clamp01(hairK[c] * (0.45 + 0.9 * noise(x * 5, y * 90)) * 1.5) * (1 - smooth(-0.002, 0.01, Math.max(hairU[c] - y, y - hairL[c]))));
      }
      if (cover < 0.03) { part = BG; return -1; }
      alpha = cover;
      return sum / cover;
    }

    // The head at (x, y): skin, hair, or nothing.
    function head(x, y) {
      const [u, v] = toHead(x, y);
      if (u < -1.2 || u > 1 || v < -1.6 || v > 0.8) return -1;
      if (inFace(u, v)) { part = SKIN; return 0.99; }
      if (((u + 0.08) / 0.86) ** 2 + ((v + 0.62) / 0.8) ** 2 < 1 || (u > -0.05 && u < 0.62 && v > -0.6 && v < 0.5 - 0.4 * u)) { part = FIG; return 0.06 + 0.05 * noise(u * 9, v * 30); }
      return -1;
    }

    // The umbrella turned by `ut` radians about the hand (+ tips its top to the left), and pulled by (ux, uy).
    let uc = 1, us = 0, ux = 0, uy = 0;
    const toRest = (x, y) => { const dx = x - HAND[0] - ux, dy = y - HAND[1] - uy; return [HAND[0] + dx * uc - dy * us, HAND[1] + dx * us + dy * uc]; };
    const fromRest = (x, y) => { const dx = x - HAND[0], dy = y - HAND[1]; return [HAND[0] + ux + dx * uc + dy * us, HAND[1] + uy - dx * us + dy * uc]; };
    const rimAt = (x) => { const k = (x - LEFT[0]) / (RIGHT[0] - LEFT[0]); return lerp(LEFT[1], RIGHT[1], k) + SAG * 4 * k * (1 - k); };
    const topAt = (x) => (x < APEX[0] ? lerp(APEX[1], LEFT[1], (APEX[0] - x) / (APEX[0] - LEFT[0])) : lerp(APEX[1], RIGHT[1], (x - APEX[0]) / (RIGHT[0] - APEX[0])));

    const put = (L, heavy = 0) => (c, r, g) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = g; ink[i] = tone(L); bold[i] = heavy; } };
    const putInk = (k, heavy = 0) => (c, r, g) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = g; ink[i] = k; bold[i] = heavy; } };
    const at = (x, y) => [colF(x), half(y) / 2]; // a point of the figure, in columns and rows
    const trace = (pts, pen) => { for (let j = 1; j < pts.length; j++) { const [a, b] = at(...pts[j - 1]), [c, d] = at(...pts[j]); line(a, b, c, d, pen); } };

    // The grass, bending to the right, with waves running through it from the left.
    function drawGrass(t, s, front) {
      const gust = gustAt(s) + lastAt(s), sway = 2 * Math.PI * SWAY * t;
      for (let k = 0; k < blades.length; k += 8) {
        if (blades[k + 6] !== front) continue;
        let c = blades[k], r = blades[k + 1];
        const len = blades[k + 2] / 4, x = X(c), leaf = blades[k + 7], pen = put(blades[k + 5]);
        const bend = blades[k + 3] + 0.3 * gust + 0.3 * Math.sin((2 * Math.PI * x) / 0.32 - sway + blades[k + 4] * 0.3);
        for (let j = 1; j <= 4; j++) {
          const a = bend * (0.4 + 0.6 * (j / 4) ** 1.3), nc = c + Math.sin(a) * len * aspect, nr = r - Math.cos(a) * len;
          line(c, r, nc, nr, pen);
          if (j === 2 && leaf > 0) { const b = a + 0.5 + 0.2 * bend; line(nc, nr, nc + Math.sin(b) * len * 1.3 * aspect, nr - Math.cos(b) * len * 0.9, pen); } // a leaf curving off to the right
          c = nc; r = nr;
        }
      }
    }

    // The figure's line work, the hands, the hair's strands and the braid's plaits.
    function drawLines() {
      trace([[0.378, 0.302], [0.392, 0.345]], put(0.97)); // the white inner collar
      trace([[0.372, 0.305], [0.36, 0.36], [0.352, 0.41]], put(0.05)); // the front of the robe above the arm
      trace([[0.455, 0.36], [0.44, 0.42], [0.405, 0.495]], put(0.06)); // the back of the sleeve
      trace([[0.34, 0.488], [0.4, 0.5]], put(0.06)); // under the forearm
      const lo = (k) => 0.012 * wind * Math.sin(ph * 0.9 - k);
      trace([[0.344, 0.556], [0.322, 0.68], [0.3, 0.8], [0.305, 1.0]], put(0.05)); // the front of the skirt, and its folds
      trace([[0.37, 0.56], [0.36, 0.7], [0.4 + lo(1), 0.86], [0.46 + lo(2), 1.0]], put(0.1));
      trace([[0.445, 0.566], [0.5, 0.68], [0.6 + lo(2), 0.83 + lo(3) * 0.5]], put(0.12));
      trace([[0.47, 0.58], [0.57, 0.66], [0.72 + lo(3), 0.74 + lo(4) * 0.5]], put(0.15));
      trace([[0.36, 0.86], [0.355, 1.02]], put(0.4)); trace([[0.41, 0.87], [0.415, 1.02]], put(0.4)); // the legs, faint below the robe
      for (let j = 0; j < 3; j++) { // the sash's ribbons, streaming right
        const pts = [];
        for (let n = 0; n <= 8; n++) {
          const q = n / 8, len = (0.2 + 0.08 * j) * reach;
          pts.push([0.45 + len * q, 0.54 + (0.03 + 0.03 * j) * q + 0.02 * wind * q * Math.sin(2 * Math.PI * q * 1.3 - ph - j)]);
        }
        trace(pts, put(0.03, 1));
      }
      for (let j = 0; j < 6; j++) { // strands of hair, streaming past the end of the mass
        const pts = [], y0 = 0.225 + 0.014 * j, len = (0.26 + 0.05 * ((j * 7) % 4)) * reach;
        for (let n = 3; n <= 8; n++) {
          const q = n / 8;
          pts.push([0.44 + len * q, y0 + (0.04 - 0.012 * j) * q + 0.022 * wind * q * Math.sin(2 * Math.PI * q * 1.4 - ph - j * 0.7)]);
        }
        trace(pts, put(0.05));
      }
      for (let c = fc0; c <= fc1; c++) { // the braid's plaits
        if (!braidK[c]) continue;
        const r = Math.floor(half(braidC[c]) / 2);
        if (r >= 0 && r < rows) { const i = r * cols + c; glyph[i] = KNOT; ink[i] = tone(0.02); bold[i] = 1; }
      }
      const xb = 0.43 + 0.25 * reach, yb = braidC[Math.max(0, Math.min(cols - 1, Math.floor(colF(xb)) - 1))], pts = [];
      for (let n = 0; n <= 6; n++) { const q = n / 6; pts.push([xb + 0.2 * reach * q, yb + 0.01 * q + 0.02 * wind * q * Math.sin(2 * Math.PI * q - ph - 2)]); }
      trace(pts, put(0.06)); // the loose end of the braid
      // the hands' line work: fingers round the handle, closing tighter in the gust
      const [hc, hr] = at(HAND[0] + ux, HAND[1] + uy), ci = Math.floor(hc), ri = Math.floor(hr);
      put(gripNow > 0.5 ? 0.15 : 0.45, gripNow > 0.5 ? 1 : 0)(ci, ri, gripNow > 0.5 ? AT : SHUT);
      const [fc, fr] = at(0.426, 0.636);
      put(0.5)(Math.floor(fc), Math.floor(fr), SHUT);
    }

    // The face: its profile, the jaw, the mouth, and the eye closed or open.
    // Seen large, the profile is traced as a line. On most screens the face
    // is only five or six rows tall, so each row gets one character chosen
    // by how the edge runs through it: < at the tip of the nose, ( where it
    // bulges forward, / and \ where it slants, | where it drops straight.
    const small = (FACE * PH) / 2 < 7;
    function drawFace() {
      const pen = put(0.26, 1), pts = PROFILE.slice(0, CHIN + 1).map(([u, v]) => at(...fromHead(u, v)));
      if (!small) for (let j = 1; j < pts.length; j++) line(...pts[j - 1], ...pts[j], pen);
      else {
        let row = -1, enter = 0, leave = 0, front = 0;
        const flush = () => {
          if (row < 0) return;
          const bulge = Math.min(enter, leave) - front, dx = leave - enter;
          const g = bulge > 0.45 ? LESS : bulge > 0.15 ? OPEN : dx < -0.55 ? SLASH : dx > 0.55 ? BACK : BAR;
          pen(Math.floor(g === LESS || g === OPEN ? front : (enter + leave) / 2), row, g);
        };
        for (let j = 1; j < pts.length; j++) {
          const [c0, r0] = pts[j - 1], [c1, r1] = pts[j];
          for (let k = 0; k < 16; k++) {
            const c = lerp(c0, c1, k / 16), r = Math.floor(lerp(r0, r1, k / 16));
            if (r !== row) { flush(); row = r; enter = front = c; }
            leave = c; front = Math.min(front, c);
          }
        }
        flush();
      }
      trace(PROFILE.slice(CHIN, CHIN + 3).map(([u, v]) => fromHead(u, v)), put(0.6));
      const [mc, mr] = at(...fromHead(...MOUTH)), [ec, er] = at(...fromHead(...EYE));
      if (!small) put(0.45)(Math.floor(mc), Math.floor(mr), DASH);
      const c = Math.floor(ec), r = Math.floor(er);
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const i = r * cols + c;
      glyph[i] = openNow < 0.5 ? (er - r > 0.7 ? LOW : DASH) : RING; // the lid, closed; then the eye, open
      ink[i] = tone(0.03); bold[i] = 1;
    }

    // The ending: the last gust peels the painting off. It is cut once into
    // flakes: seeds on a jittered grid, each with its own slant and size, and
    // each half cell goes to the seed nearest it, measured along and across
    // that slant and narrower toward the tail, from a point pushed about by
    // noise so that the edges come out ragged. `core` is how deep inside its
    // flake a half cell lies, streaked along the slant like dry brush and
    // fuller at the end the wind comes from, so that a flake thins from its
    // edges and its tail in.
    const k2 = aspect / 2; // a half row's height, in columns
    const GX = Math.max(4, FLAKE[0] * PU), GY = Math.max(2, FLAKE[1] * PU); // the seeds' spacing, in columns
    const gw = Math.ceil(cols / GX) + 3, gh = Math.ceil((H2 * k2) / GY) + 5, nF = gw * gh, SEED = 11;
    const seeds = new Float32Array(nF * SEED); // per flake: where it is, its slant (cos, sin), its half length and half width, how fast it turns and curls over, how far it bends, how fast it blows and rises
    for (let f = 0; f < nF; f++) {
      const ang = R(-0.75, -0.2), size = R(0.75, 1.3);
      seeds.set([((f % gw) - 1 + R(0.1, 0.9)) * GX, (Math.floor(f / gw) - 2 + R(0.1, 0.9)) * GY, Math.cos(ang), Math.sin(ang), 0.6 * GX * size, 0.6 * GY * size, R(-2, 1.2), R(1.5, 4.5), R(-1, 0.5), R(0.75, 1.25), R(0.6, 1.4)], f * SEED);
    }
    const flake = new Int32Array(N), core = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = c + 0.5, y = (h + 0.5) * k2, nx = x / GY, ny = y / GY;
      const wx = x + GY * (0.8 * noise(nx * 0.6, ny * 0.6 + 40) + 0.35 * noise(nx * 2.5, ny * 2.5 + 90) - 0.575);
      const wy = y + GY * (0.8 * noise(nx * 0.6 + 20, ny * 0.6) + 0.35 * noise(nx * 2.5 + 50, ny * 2.5) - 0.575);
      const gi = Math.floor(wx / GX) + 1, gj = Math.floor(wy / GY) + 2;
      let d1 = Infinity, d2 = Infinity, f = 0, fu = 0, fv = 0;
      for (let j = Math.max(0, gj - 2); j <= Math.min(gh - 1, gj + 2); j++) for (let i = Math.max(0, gi - 1); i <= Math.min(gw - 1, gi + 1); i++) {
        const o = (j * gw + i) * SEED, dx = wx - seeds[o], dy = wy - seeds[o + 1], u = (dx * seeds[o + 2] + dy * seeds[o + 3]) / seeds[o + 4];
        const v = (dy * seeds[o + 2] - dx * seeds[o + 3]) / (seeds[o + 5] * (1 - TAPER * (u < -1 ? -1 : u > 1 ? 1 : u))), d = u * u + v * v;
        if (d < d1) { d2 = d1; d1 = d; f = j * gw + i; fu = u; fv = v; } else if (d < d2) d2 = d;
      }
      const edge = 1 - Math.sqrt(d1 / d2); // 0 where two flakes meet, toward 1 at the seed
      core[p] = clamp01(edge * (1.4 - 0.4 * (fu < -1 ? -1 : fu > 1 ? 1 : fu)) + 0.6 * (noise(fu * 1.2 + f * 7.3, fv * 1.8 + f * 3.1) - 0.5));
      flake[p] = f;
    }
    // Tidy the cut: a half cell all but cut off from its own flake (a thin
    // tongue of it, or a stray) joins the flake most of its neighbours are
    // in, so that no flake leaves specks of the page in the paper ahead of it.
    const was = new Int32Array(N);
    for (let pass = 0; pass < 2; pass++) {
      was.set(flake);
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
        let same = 0, most = 0, best = was[p];
        for (let dh = -1; dh <= 1; dh++) for (let dc = -1; dc <= 1; dc++) {
          if ((!dh && !dc) || !inside(c + dc, h + dh)) continue;
          const g = was[p + dh * cols + dc];
          if (g === was[p]) { same++; continue; }
          let n = 0;
          for (let eh = -1; eh <= 1; eh++) for (let ec = -1; ec <= 1; ec++) if ((eh || ec) && inside(c + ec, h + eh) && was[p + eh * cols + ec] === g) n++;
          if (n > most) { most = n; best = g; }
        }
        if (same < 3 && most > same) { flake[p] = best; core[p] = 0; }
      }
    }
    const box = new Int32Array(nF * 4); // each flake's columns and half rows, first to last
    for (let b = 0; b < nF * 4; b += 4) box.set([cols, -1, H2, -1], b);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const b = flake[p] * 4;
      if (c < box[b]) box[b] = c;
      if (c > box[b + 1]) box[b + 1] = c;
      if (h < box[b + 2]) box[b + 2] = h;
      box[b + 3] = h;
    }

    // When each flake lifts: as the gust's ragged front reaches it from the
    // left, or later for the flakes holding the calligraphy or the seal. The
    // part of a flake that is the umbrella's canopy lifts on its own, as key
    // nF + flake, later still and from the canopy's left end. Each is gone by
    // the end, and the first to lift have risen highest, so are drawn last.
    const late = new Uint8Array(nF);
    for (let i = 0; i < cols * rows; i++) if (shield[i]) late[flake[i + Math.floor(i / cols) * cols]] = late[flake[i + (Math.floor(i / cols) + 1) * cols]] = 1;
    const start = new Float32Array(nF * 2), life = new Float32Array(nF * 2), uL = colF(LEFT[0]), uW = colF(RIGHT[0]) - uL;
    for (let f = 0, o = 0; f < nF; f++, o += SEED) {
      const front = clamp01(seeds[o] / cols + RAG * (noise((seeds[o + 1] / PU) * 4, seed * 3.7) - 0.5));
      start[f] = T.last + (late[f] ? MARKS + 0.08 * rand() : FRONT * front + 0.05 * rand());
      start[nF + f] = T.last + HOLD + 0.15 * clamp01((seeds[o] - uL) / uW) + 0.05 * rand();
      for (const k of [f, nF + f]) life[k] = Math.min(LIFE * R(0.8, 1.2), T.end - 0.02 - start[k]);
    }
    const order = Int32Array.from({ length: nF * 2 }, (_, k) => k).sort((a, b) => start[b] - start[a]);

    // Each colour of the painting: how light, how solid, whether red-brown.
    const light = new Float32Array(INK.length), opaque = new Float32Array(INK.length).fill(1), rusty = new Uint8Array(INK.length);
    for (let i = 0; i < NL; i++) light[GREY + i] = i / (NL - 1);
    for (let i = 0; i < 6; i++) { light[RUST + i] = 0.06 + 0.065 * i; rusty[RUST + i] = 1; }
    [[0.17, 0.34], [0.96, 0.32], [0.24, 0.45]].forEach(([L, a], i) => { light[DROP + i] = L; opaque[DROP + i] = a; });
    rusty[DROP + 2] = 1;
    const carried = (L, red, a, d) => { // lightness L, or the red-brown, at strength a (rounded, so a flake thins in even steps), its lightness dithered by d (0 to 1); solid is the painting's own colour
      const j = Math.round(a * (FA + 1)) - 1;
      if (j < 0) return 0;
      if (j >= FA) return red ? RUST + Math.max(0, Math.min(5, Math.round((L - 0.06) / 0.065))) : GREY + Math.max(0, Math.min(NL - 1, Math.floor(L * (NL - 1) + d)));
      return red ? FLYR + (L < 0.15 ? 0 : FA) + j : FLY + Math.max(0, Math.min(FL - 1, Math.floor(L * (FL - 1) + d))) * FA + j;
    };
    const ROT = [DASH, SLASH, BAR, BACK]; // line characters, an eighth of a turn apart
    const srcPaint = new Uint8Array(N), srcGlyph = new Uint8Array(cols * rows), srcInk = new Uint8Array(cols * rows), srcBold = new Uint8Array(cols * rows);
    const keyOf = new Int32Array(N), darkest = new Float32Array(nF * 2), flown = new Uint8Array(cols * rows);
    const accA = new Float32Array(N), accL = new Float32Array(N), accR = new Float32Array(N); // the flakes over each half cell: how solid, and their lightness and red-brown times that
    const fades = (tau, lam, L, deep) => { // how solid a piece of a flake still is, from 1 as it lifts to 0 as it goes: pale paper sooner than ink, its edges and tail sooner than its core
      const g = tau / (lam * (PAPER + (1 - PAPER) * (1 - L))) / (0.25 + 0.75 * deep);
      return g >= 1 ? 0 : 1 - g * Math.sqrt(g);
    };

    // Peel at story time s: what has lifted leaves the page showing, and each
    // flake in the air is drawn where it has blown to, turned, curled over,
    // bent and thinned, by looking back from each half cell it might cover to
    // the one of its own it came from; its characters go with it, turning too.
    function peel(s) {
      srcPaint.set(paint); srcGlyph.set(glyph); srcInk.set(ink); srcBold.set(bold);
      accA.fill(0); accL.fill(0); accR.fill(0); darkest.fill(2); flown.fill(0);
      for (let p = 0; p < N; p++) {
        const key = (keyOf[p] = what[p] === UMB ? nF + flake[p] : flake[p]);
        if (s < start[key]) continue;
        paint[p] = 0;
        if (light[srcPaint[p]] < darkest[key]) darkest[key] = light[srcPaint[p]];
      }
      for (let i = 0; i < cols * rows; i++) if (glyph[i] > 32 && s >= start[keyOf[i + (Math.floor(i / cols) + 1) * cols]]) glyph[i] = 32;
      for (const key of order) {
        const tau = s - start[key], lam = life[key], dk = darkest[key];
        if (dk > 1 || tau >= lam * (PAPER + (1 - PAPER) * (1 - dk))) continue; // none of it lifted, or all of it gone
        const f = key % nF, o = f * SEED, b = f * 4, age = tau / lam, th = seeds[o + 6] * tau, cf = Math.cos(seeds[o + 7] * tau);
        const sx = 1 + STRETCH * age, sy = cf < 0 ? Math.min(-0.2, cf) : Math.max(0.2, cf), back = cf < 0 ? 0.7 : 1; // curled over, it shows its back, where the ink soaked through paler
        const bend = (BEND * seeds[o + 8] * age) / seeds[o + 4]; // how far its ends swing across, per its length squared
        const cb = seeds[o + 2], sb = seeds[o + 3], ca = cb * Math.cos(th) - sb * Math.sin(th), sa = sb * Math.cos(th) + cb * Math.sin(th);
        const px = seeds[o], py = seeds[o + 1], qx = px + cols * seeds[o + 9] * (DRIFT[0] * tau + DRIFT[1] * tau * tau), qy = py - cols * seeds[o + 10] * (RISE[0] * tau + RISE[1] * tau * tau);
        const carry = (dx, dy) => { const U = sx * (dx * cb + dy * sb), V = sy * (dy * cb - dx * sb) + bend * U * U; return [qx + U * ca - V * sa, qy + U * sa + V * ca, U]; };
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, far = 0; // where its box lands, with room for the bend
        for (let n = 0; n < 4; n++) {
          const [X1, Y1, U] = carry((n & 1 ? box[b + 1] + 1 : box[b]) - px, (n & 2 ? box[b + 3] + 1 : box[b + 2]) * k2 - py);
          x0 = Math.min(x0, X1); x1 = Math.max(x1, X1); y0 = Math.min(y0, Y1); y1 = Math.max(y1, Y1); far = Math.max(far, Math.abs(U));
        }
        const pad = Math.abs(bend) * far * far;
        const c0 = Math.max(0, Math.floor(x0 - pad)), c1 = Math.min(cols - 1, Math.floor(x1 + pad)), h0 = Math.max(0, Math.floor((y0 - pad) / k2)), h1 = Math.min(H2 - 1, Math.floor((y1 + pad) / k2));
        for (let h = h0; h <= h1; h++) for (let c = c0, p = h * cols + c0; c <= c1; c++, p++) {
          const dx = c + 0.5 - qx, dy = (h + 0.5) * k2 - qy, U = dx * ca + dy * sa, u = U / sx, v = (dy * ca - dx * sa - bend * U * U) / sy;
          const sc = px + u * cb - v * sb, sh = (py + u * sb + v * cb) / k2;
          if (sc < 0 || sh < 0 || sc >= cols || sh >= H2) continue;
          const q = Math.floor(sh) * cols + Math.floor(sc);
          if (keyOf[q] !== key) continue;
          const k = srcPaint[q], a = fades(tau, lam, light[k], core[q]) * opaque[k] * back, keep = 1 - a;
          if (a <= 0) continue;
          accL[p] = a * light[k] + keep * accL[p]; accR[p] = a * rusty[k] + keep * accR[p]; accA[p] = a + keep * accA[p];
        }
        const steps = Math.round(-th / (Math.PI / 4)); // its characters: line characters turn with it
        for (let r = box[b + 2] >> 1; r <= box[b + 3] >> 1; r++) for (let c = box[b]; c <= box[b + 1]; c++) {
          const i = r * cols + c, q = i + (r + 1) * cols, ch = srcGlyph[i];
          if (ch <= 32 || keyOf[q] !== key) continue;
          const k = srcInk[i], a = fades(tau, lam, light[k], core[q]) * opaque[k] * back;
          if (a < 0.25) continue;
          const [X1, Y1] = carry(c + 0.5 - px, (r * 2 + 1) * k2 - py), nc = Math.floor(X1), nr = Math.floor(Y1 / (2 * k2));
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const j = nr * cols + nc, turn = ROT.indexOf(ch);
          glyph[j] = turn < 0 ? ch : ROT[(turn + steps) & 3]; ink[j] = carried(light[k], rusty[k], a, 0.5); bold[j] = srcBold[i]; flown[j] = 1;
        }
      }
      for (let p = 0; p < N; p++) { // the flakes over the page, or over what is still on the paper
        const a = accA[p], k = paint[p];
        if (a < 0.02) continue;
        const L = accL[p] / a, red = accR[p] > a / 2;
        if (!k) { paint[p] = carried(L, red, a, thr[p]); continue; }
        if (a < 0.5 && (red || rusty[k])) continue; // the red-brown and the greys never mix: one hides the other or neither shows
        if (red) { paint[p] = carried(L, true, 1, 0); continue; }
        const l = Math.floor((accL[p] + (1 - a) * light[k]) * (NL - 1) + thr[p]);
        paint[p] = GREY + (l < 0 ? 0 : l > NL - 1 ? NL - 1 : l);
      }
      for (let i = 0; i < cols * rows; i++) { // and they hide what is drawn on the paper under them
        const r = Math.floor(i / cols);
        if (!flown[i] && glyph[i] > 32 && accA[i + r * cols] + accA[i + (r + 1) * cols] > 1) glyph[i] = 32;
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0); fix.fill(0); what.fill(BG);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        const gust = gustAt(s), last = lastAt(s);
        wind = 1 + 0.9 * gust + 1.5 * last; reach = 1 + 0.12 * gust + 0.15 * last; ph = phaseAt(t);
        const bow = BOW * (1 - smooth(T.ease, T.level, s)); cb = Math.cos(bow); sb = Math.sin(bow);
        openNow = smooth(T.open, T.level - 0.3, s);
        gripNow = smooth(T.gust, T.gust + 0.5, s) * (1 - 0.5 * smooth(T.ease + 0.5, T.level, s));
        // The umbrella: tipped further in the gust and back most of the way after, trembling all through.
        const ut = TILT * smooth(T.gust, T.peak, s) * (1 - 0.65 * smooth(T.ease, T.level, s)) + SHAKE * wind * (0.6 * Math.sin(t * 33.3) + 0.4 * Math.sin(t * 47.1 + 1.3));
        uc = Math.cos(ut); us = Math.sin(ut); ux = 0.004 * gripNow; uy = 0.002 * gripNow;

        // The paper and its washes, with the mist drifting over them to the
        // right (worked out every fourth column: it is soft), and its specks.
        const drift = t * 0.05 + s * 0.004;
        for (let h = 0, p = 0; h < H2; h++) {
          const y = Y(h) * 8;
          let n0 = 0, n1 = noise((X(0) - drift) * 5, y);
          for (let c = 0; c < cols; c++, p++) {
            if ((c & 3) === 0) { n0 = n1; n1 = noise((X(c + 4) - drift) * 5, y); }
            lum[p] = base[p] - 0.05 * (lerp(n0, n1, (c & 3) / 4) - 0.5);
          }
        }
        for (let k = 0; k < specks.length; k += 2) {
          const i = specks[k];
          if (lum[i + (Math.floor(i / cols) + 1) * cols] > 0.75) { glyph[i] = specks[k + 1]; ink[i] = tone(0.62); }
        }
        drawGrass(t, s, 0);

        // The umbrella's canopy: dark red-brown, mottled, a darker rim and top edge.
        const hu0 = Math.max(0, Math.floor(half(0.0))), hu1 = Math.min(H2 - 1, Math.ceil(half(0.3)));
        const cu0 = Math.max(0, Math.floor(colF(-0.08))), cu1 = Math.min(cols - 1, Math.ceil(colF(0.64)));
        for (let h = hu0; h <= hu1; h++) for (let c = cu0; c <= cu1; c++) {
          const [x, y] = toRest(X(c), Y(h));
          if (x < LEFT[0] || x > RIGHT[0]) continue;
          const tp = topAt(x), rm = rimAt(x);
          if (y < tp || y > rm) continue;
          const p = h * cols + c, n = noise(x * 14, y * 30), edge = rm - y < 0.008 || y - tp < 0.005;
          fix[p] = RUST + (edge ? 0 : n > 0.66 ? 3 : n > 0.4 ? 2 : 1);
          what[p] = UMB;
          glyph[(h >> 1) * cols + c] = 32;
        }

        // The figure, back to front within itself; the head over all of it.
        setFlags();
        for (let h = fh0; h <= fh1; h++) {
          const y = Y(h);
          for (let c = fc0; c <= fc1; c++) {
            const x = X(c), p = h * cols + c;
            alpha = 1;
            let L = head(x, y);
            if (L < 0 && y > PIVOT[1] && y < 0.335 && x > PIVOT[0] - 0.36 * FACE && x < PIVOT[0] + 0.28 * FACE) { L = 0.94; part = SKIN; } // the neck
            if (L < 0) L = body(x, y, c, h);
            if (L < 0 || (what[p] === UMB && part !== SKIN)) continue;
            lum[p] = alpha < 1 ? lerp(lum[p], L, alpha) : L; fix[p] = 0;
            if (alpha > 0.45) { what[p] = part === SKIN ? SKIN : FIG; glyph[(h >> 1) * cols + c] = 32; }
          }
        }
        drawLines();
        // The umbrella's shaft, from under the canopy down to the hand and out below it, and its ribs.
        const [a0, a1] = fromRest(APEX[0] + 0.022, APEX[1] + 0.085), [b0, b1] = fromRest(HAND[0] + 0.005, HAND[1] - 0.024), [d0, d1] = fromRest(HAND[0] + 0.008, HAND[1] + 0.03);
        trace([[a0, a1], [b0, b1]], put(0.04, 1));
        const [e0, e1] = fromRest(HAND[0] + 0.006, HAND[1] + 0.02);
        trace([[e0, e1], [d0, d1]], put(0.04, 1));
        const [p0, p1] = fromRest(...APEX);
        for (let j = 1; j < RIBS; j++) { const xr = lerp(LEFT[0], RIGHT[0], j / RIBS), [q0, q1] = fromRest(xr, rimAt(xr) - 0.004); trace([[p0, p1], [q0, q1]], putInk(RUST + 5)); }
        drawFace();
        drawGrass(t, s, 1);

        // Leaves, a few at a time, blown across from the left, tumbling.
        for (let j = 0; j < 9; j++) {
          const period = 1.9 + 0.4 * hash(j, 3), q = t / period + hash(j, 5), n = Math.floor(q), k = q - n;
          const c = Math.floor(lerp(-4, cols + 4, k)), r = Math.floor((0.08 + 0.8 * hash(n, j + 11)) * rows + 2.5 * Math.sin(k * 9 + j));
          if (c < 0 || c >= cols || r < 0 || r >= rows || shield[r * cols + c]) continue;
          const i = r * cols + c;
          glyph[i] = [DASH, WAVY, HIGH, COMMA, TICK, SLASH][Math.floor(t * 9 + j * 2) % 6]; ink[i] = tone(0.12); bold[i] = 1;
        }

        // The birds: hovering in the upper right, then away through the right edge one after another.
        for (const [bx, by, after] of BIRDS) {
          const go = s - T.level - after, d = go <= 0 ? 0 : go < 0.5 ? 0.45 * go * go : 0.45 * (go - 0.25);
          const x = bx + d + 0.004 * Math.sin(t * 2.1 + bx * 40), y = by - 0.06 * d + 0.005 * Math.sin(t * 2.7 + by * 50);
          const c = Math.floor(colR(x)), r = Math.floor(half(y) / 2), beat = Math.floor((t / BEAT + bx * 7) * 3) % 3;
          const wings = [[BACK, VEE, SLASH], [DASH, VEE, DASH], [SLASH, HAT, BACK]][beat];
          for (let j = -1; j <= 1; j++) {
            const cc = c + j;
            if (cc < 0 || cc >= cols || r < 0 || r >= rows || shield[r * cols + cc]) continue;
            glyph[r * cols + cc] = wings[j + 1]; ink[r * cols + cc] = tone(0.02); bold[r * cols + cc] = 1;
          }
        }

        // The calligraphy and the seal, over everything, the same in every frame.
        for (let k = 0; k < script.length; k += 4) line(script[k], script[k + 1], script[k + 2], script[k + 3], mark);
        for (let k = 0; k < dots.length; k += 3) mark(Math.floor(dots[k]), Math.floor(dots[k + 1]), dots[k + 2]);
        for (let h = sh0; h < sh0 + shh; h++) for (let c = sc0; c < sc0 + sw; c++) {
          if (!inside(c, h)) continue;
          const p = h * cols + c;
          lum[p] = 0.2; fix[p] = 0; glyph[(h >> 1) * cols + c] = 32;
        }

        // Into the palette, dithered like dry brush on paper.
        for (let p = 0; p < N; p++) {
          if (fix[p]) { paint[p] = fix[p]; continue; }
          const l = Math.floor(lum[p] * (NL - 1) + thr[p]);
          paint[p] = GREY + (l < 0 ? 0 : l > NL - 1 ? NL - 1 : l);
        }

        // The rain, over everything but the calligraphy, the seal and the face.
        const fall = RAIN * rows * t, lean = SLANT + 2.5 * last;
        for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
          if (shield[i] || what[r * 2 * cols + c] === SKIN || what[(r * 2 + 1) * cols + c] === SKIN) continue;
          const lane = Math.floor(c - lean * r), q = r - fall + hash(lane, 3) * 13, slot = Math.floor(q / 13), n = hash(lane, slot);
          if (n < 0.33 && q - slot * 13 < (n < 0.1 ? 3 : 2)) {
            glyph[i] = BACK; ink[i] = n < 0.025 ? DROP + 2 : lum[(r * 2 + 1) * cols + c] < 0.5 ? DROP + 1 : DROP; bold[i] = 0;
          }
        }

        if (s > T.last) peel(s);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: the brush marks of the calligraphy, the grass,
  // the flakes the painting leaves in. `freezeAt` holds one moment (in
  // seconds) on screen. Reduced motion holds the figure with the head bowed
  // and the eyes closed, the birds still in the sky.
  const film = { length: LENGTH, still: 1.5 / SPEED, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
