/*
 * Tea terraces in the rain: an ASCII loading screen.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="tea-terraces.js"></script>
 *   <script>TeaTerraces.play().then(showThePage);</script>
 *
 * A soft watercolour of a tea plantation in the rain, tall like a hanging
 * scroll. Rounded hills carry curving, stepped rows of tea bushes; a village
 * of white houses with dark tiled roofs sits in a dip right of the middle,
 * one column of white smoke rising from it and curling to the upper left;
 * grey-green forested mountains fade into mist across the top, and thick
 * white mist lies in the valleys. In the lower right a tea picker in a wide
 * conical straw hat, a grey-blue jacket, a white apron and dark trousers, a
 * woven basket on the back, stands among the nearest bushes. Thin rain slants
 * down over everything, and the nearest leaves twitch where drops land.
 *
 * The picker plucks a few leaf tips, lifts them over the shoulder, drops them
 * into the basket and reaches back, twice, at an even pace. The rain thins;
 * the picker straightens a little and tilts the hat back to look up at the
 * hills while a soft, pale patch of brighter light crosses the terraces from
 * right to left; then bends to the bush again. The valley mist rises over the
 * terraces, the village and the picker, the hat last, and close behind it the
 * paper it has become thins away to the page, the picker's and the hat's last.
 * Five seconds (LENGTH, below).
 *
 * The camera never moves, so the painting is worked out once per grid: every
 * half cell's paint (a ramp and a tone along it), how much mist lies over it,
 * how much the passing light can lift it, and the characters that never move.
 * Each frame adds what moves (the drifting mist, the light, the smoke, the
 * picker, the twitching leaves and the rain) and dithers every half cell onto
 * its ramp. The whole film is a pure function of time: createScene().render(t)
 * fills a grid of characters and the colours behind them, and the stage
 * (ascii-stage.js) paints that grid on a canvas.
 */
const TeaTerraces = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, hash, noise } = AsciiStage;

  // The story's timeline, in the seconds of the user's description, a little
  // tightened. It asks for three rounds of picking in six seconds; played this
  // much faster, three would look hurried, so there are two calmer ones.
  const T = {
    cycle: 2.7,  // one round: pluck a few tips, lift them over the shoulder, drop them in the basket, reach back
    pause: 5.4,  // after two rounds the picker stops, straightens a little and tilts the hat back; the rain starts to thin
    thin: 7.4,   // the rain is down to a quarter
    light: 6.4,  // a soft patch of brighter light starts across the terraces from the right
    lit: 8.9,    // and has passed off to the left
    bend: 8.4,   // the picker bends to the bush again
    reach: 9.1,  // and has a hand back in the leaves
    rise: 9.1,   // then the valley mist rises over everything, the hat last, and the paper it has become thins away
    end: 11,     // to the page
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it
  // takes on screen, and SPEED how many times faster than the story that is.
  const LENGTH = 5, SPEED = T.end / LENGTH;

  // Places are in the pixels of the reference painting, 736 wide and 1104
  // tall: x across from its left edge, y down from its top. The world goes on
  // past its sides.
  const PH = 1104;
  const MID = 430;    // the x at the middle of the screen: between the smoke and the picker
  const DRIFT = 24;   // pixels a second (on screen) that the mist drifts left
  const SLANT = 0.18; // how far the rain moves left for each pixel it falls
  const FALL = 1.3;   // screen heights a second that it falls
  const RAINY = 0.11; // the share of the rain's lanes that carry a streak at a time, before it thins

  // Colours. Each ramp runs from its deepest colour to the paper in NL steps,
  // so paint thins toward the paper wherever it is thin, and mist over a
  // thing is that thing's own ramp run toward the paper. `swatch` adds a run
  // of colours to INK and gives the index of the first.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  const PAPER = [250, 249, 241];
  const NL = 14;
  const ramp = (...stops) => {
    const S = [...stops.map(([at, hex]) => [at, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))]), [1, PAPER]];
    return swatch(...Array.from({ length: NL }, (_, n) => {
      const x = n / (NL - 1);
      let i = 1;
      while (i < S.length - 1 && x > S[i][0]) i++;
      const [a, A] = S[i - 1], [b, B] = S[i], k = clamp01((x - a) / (b - a));
      return '#' + A.map((v, j) => Math.round(v + (B[j] - v) * k).toString(16).padStart(2, '0')).join('');
    }));
  };
  const MIST = ramp([0, '#7c8e87'], [0.55, '#c8d2cb']);                                 // pale grey-green: washes in the sky, shading in the mist and smoke
  const FAR = ramp([0, '#6c7f86'], [0.5, '#a9b6b8']);                                   // the far mountains, pale blue-grey
  const MOUNT = ramp([0, '#26372f'], [0.3, '#506a5f'], [0.62, '#98ada2']);              // forested grey-green mountains, ridges and trees
  const HILL = ramp([0, '#33503b'], [0.4, '#76947a'], [0.7, '#b6c8b0']);                // terraces far off, grey-green
  const TEA = ramp([0, '#1a321e'], [0.2, '#31522d'], [0.42, '#5e8949'], [0.62, '#93bd67'], [0.78, '#c4dd90'], [0.9, '#e5eec6']); // the terraced rows: shadow, fresh green, the light on their tops
  const BUSH = ramp([0, '#0c1c10'], [0.22, '#1f3c24'], [0.45, '#456e3e'], [0.66, '#82aa58'], [0.84, '#bcd688']); // the nearest bushes
  const ROOF = ramp([0, '#262a28'], [0.4, '#525754'], [0.75, '#a0a49d']);               // dark grey tiles
  const WALL = ramp([0, '#8e978d'], [0.5, '#d3d8cd']);                                  // white walls, and the apron
  const STRAW = ramp([0, '#52401e'], [0.3, '#917542'], [0.58, '#c8ac72'], [0.8, '#e4d3a0']); // the hat and the basket
  const JACKET = ramp([0, '#25303a'], [0.35, '#4d6170'], [0.7, '#8fa1ac']);             // grey-blue
  const DARK = ramp([0, '#17181a'], [0.35, '#373a34'], [0.7, '#75766a']);               // the trousers
  const SKIN = ramp([0, '#a87c70'], [0.22, '#c99f91'], [0.42, '#e0bfb1'], [0.62, '#efd5c8'], [0.8, '#f7e6dc'], [0.93, '#fdf3ee']);
  const HAIR = ramp([0, '#141018'], [0.25, '#231c26'], [0.45, '#3a3242']);
  const SEAL = swatch('#b04a36');
  const RAIN = swatch('rgba(255,255,255,0.4)', 'rgba(98,116,108,0.32)'); // streaks over darker paint, and over the paper
  const WASH = swatch(...Array.from({ length: 8 }, (_, i) => `rgba(${PAPER},${((i + 1) / 8).toFixed(3)})`)) - 1; // the paper thinning away: WASH + 1, faintest, to WASH + 8
  const shade = (base, tone) => base + Math.max(0, Math.min(NL - 1, Math.round(tone * (NL - 1)))); // a colour along a ramp
  const paler = (colour, f) => { const base = colour - ((colour - 1) % NL), n = colour - base; return base + Math.round(n + (NL - 1 - n) * f); }; // that colour, a share f of the way to the paper
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, CARET, COLON, OPEN, CLOSE, TILDE] = code("|/\\_-'`,.^:()~");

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
      else put(c, f < 0.3 ? r - 1 : r, f < 0.3 || f > 0.7 ? LOW : DASH);
    }
  }

  // A height along a line through points, level past its ends.
  const through = (pts) => (x) => {
    let i = 1;
    while (i < pts.length - 1 && x > pts[i][0]) i++;
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return lerp(y0, y1, clamp01((x - x0) / (x1 - x0)));
  };
  // A skyline across the world: through the points the painting has, and
  // beyond them a range by chance between lo and hi (heights down the
  // picture, so lo is the higher), its crests about `per` apart, easing in
  // over 60 pixels. Bushes want `round` crests; mountains have sharp ones.
  const skyline = (pts, sd, lo, hi, per, round = false) => {
    const drawn = through(pts), a = pts.length ? pts[0][0] : 0, b = pts.length ? pts[pts.length - 1][0] : 0;
    return (x) => {
      const n = 2 * noise(x / per, sd) - 1, ridge = round ? 1 - n * n : 1 - Math.abs(n), swell = noise((x / per) * 0.37 + 11, sd + 5);
      const free = lerp(lo, hi, clamp01(1.1 - 0.75 * ridge * ridge - 0.45 * swell)) + 5 * (noise(x / 11, sd + 3) - 0.5);
      if (!pts.length || x <= a - 60 || x >= b + 60) return free;
      return lerp(free, drawn(x) + 3 * (noise(x / 9, sd + 3) - 0.5), Math.min(smooth(a - 60, a, x), smooth(b + 60, b, x)));
    };
  };
  // How much of a band (of mist, say) there is at y: none above `top`, all of it at `mid`, none below `bottom`.
  const band = (y, top, mid, bottom) => (y < mid ? smooth(top, mid, y) : smooth(bottom, mid, y));

  // The village, back to front: each house's left and right ends, the top of
  // its roof, its eaves and the foot of its walls.
  const HOUSES = [
    [471, 528, 337, 353, 370], [453, 471, 360, 365, 372], [587, 628, 354, 365, 377], [378, 394, 369, 374, 380],
    [394, 453, 356, 375, 388], [510, 587, 345, 365, 393], [514, 539, 384, 393, 404], [371, 432, 378, 393, 411],
    [248, 303, 393, 406, 422], [194, 248, 400, 409, 425], [430, 514, 372, 393, 425], [325, 380, 395, 409, 431],
    [421, 439, 414, 422, 432], [280, 321, 413, 420, 432], [357, 419, 408, 422, 438], [287, 337, 422, 440, 456],
  ];
  // Dark trees behind the houses: the foot of each, its height and half its width.
  const PINES = [[322, 404, 40, 11], [340, 400, 52, 13], [357, 404, 44, 12], [372, 398, 30, 9], [306, 408, 26, 8], [612, 352, 34, 12], [636, 356, 28, 10]];
  const SMOKE = [410, 350, 205]; // the chimney the smoke rises from, and the height its top curls over at

  // The picker as the painting has them, in its pixels. The hips stay put;
  // the body turns about them as the picker straightens, the head about the
  // neck as the hat tilts back, and the arm about the shoulder. Outlines are
  // x, y, x, y, ...; the hat is its tip and the front and back tips of its brim.
  const HIP = [532, 800], NECK = [515, 712], SHOULDER = [523, 724];
  const COAT = [508, 711, 527, 705, 544, 713, 553, 740, 557, 786, 555, 806, 510, 806, 500, 780, 497, 750, 501, 726];
  const APRON = [503, 780, 524, 776, 530, 834, 514, 838, 507, 812];
  const LEGS = [510, 800, 559, 800, 568, 870, 512, 870];
  const BASKET = [546, 719, 595, 721, 589, 781, 553, 781];
  const MOUTH = [570.5, 719, 25, 5.5]; // the basket's mouth: its middle, half its width and half its height
  const STRAP = [531, 708, 519, 731, 517, 752, 549, 777];
  const FACE = [503, 712, 6, 6.5];     // the cheek and chin under the brim: its middle and half its width and height
  const TIP = [497, 667], FRONT = [456, 707], BACKTIP = [544, 689];
  const ARM = [36, 33, 11]; // upper arm, forearm, hand
  // The arm's poses: the angles of the upper arm, the forearm and the hand
  // (degrees: 0 points back, 90 down, 180 forward), and how much of the upper
  // arm's length shows (less when the elbow comes out toward us). Reaching
  // into the bush; lifting the leaves in front of the chest; the forearm over
  // the shoulder under the back of the brim, the hand at the basket's mouth;
  // the hand dipping into it; and hanging at rest while the picker looks up.
  const REACH = [120, 152, 167, 1], UP = [105, 212, 235, 0.9], OVER = [280, 364, 430, 0.55], DROP = [266, 392, 448, 0.6], REST = [108, 128, 150, 1];
  const LEAN = 0.16, TILT = 0.25; // radians the picker straightens, and the head and hat tilt back, to look up

  // What fills a half cell, for the fixed characters that belong to it.
  const SKYK = 1, FARK = 2, MOUNTK = 3, RIDGEK = 4, HILLK = 5, VILLAGEK = 6, RIGHTK = 7, TREEK = 8, LEFTK = 9, BACKK = 10, MIDK = 11, FRONTK = 12;
  // The picker's parts, front to back, and the smoke.
  const HATP = 1, HANDP = 2, CUFFP = 3, FOREP = 4, UPPERP = 5, FACEP = 6, HAIRP = 7, MOUTHP = 8, INSIDEP = 9, BASKETP = 10, APRONP = 11, COATP = 12, LEGSP = 13, SMOKEP = 14;

  const inPoly = (P, x, y) => {
    let inside = false;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };

  // The arm's pose at story time s, worked out between the poses above.
  const mix = (A, B, k) => A.map((v, i) => v + (B[i] - v) * k);
  function armAt(s) {
    if (s >= T.pause) return mix(REACH, REST, smooth(T.pause, T.pause + 0.6, s) * (1 - smooth(T.bend, T.reach, s))); // stopped, then back into the leaves
    const u = (s % T.cycle) / T.cycle;
    if (u < 0.3) { const tug = Math.sin(Math.PI * (((u / 0.3) * 3) % 1)) ** 2; return [REACH[0] - 4 * tug, REACH[1] - 12 * tug, REACH[2] - 20 * tug, 1]; } // three small plucks
    if (u < 0.45) return mix(REACH, UP, smooth(0.3, 0.45, u));
    if (u < 0.57) return mix(UP, OVER, smooth(0.45, 0.57, u));
    if (u < 0.7) return mix(OVER, DROP, Math.sin((Math.PI * (u - 0.57)) / 0.13));
    if (u < 0.83) return mix(OVER, UP, smooth(0.7, 0.83, u));
    return mix(UP, REACH, smooth(0.83, 1, u));
  }
  const leanAt = (s) => LEAN * smooth(T.pause, T.pause + 0.9, s) * (1 - smooth(T.bend, T.reach, s));
  const tiltAt = (s) => TILT * smooth(T.pause + 0.25, T.pause + 1.15, s) * (1 - smooth(T.bend, T.bend + 0.45, s));
  const rainAt = (s) => 1 - 0.75 * smooth(T.pause, T.thin, s); // how dense the rain is, as a share of how it starts

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const H2 = rows * 2, N = cols * H2, cells = cols * rows;
    const glyph = new Uint8Array(cells), ink = new Uint8Array(cells), bold = new Uint8Array(cells), paint = new Uint8Array(N);

    // Fit the painting to the screen. A screen as tall and narrow as the
    // painting shows it whole; a narrower one keeps the middle 620 pixels of
    // its width, with more sky above and more bushes below; a wider one shows
    // less of its height, down to the band from the mountains' flanks to the
    // nearest bushes, so that the picker stays large enough to read, and more
    // hills, mist and mountains at the sides.
    const wide = cols / (rows * aspect);
    const tall = wide < 0.5616 ? 620 / wide : Math.max(820, PH - 230 * Math.max(0, wide - 0.74)); // how much of the painting's height shows
    const Y0 = tall > PH ? -0.4 * (tall - PH) : 0.458 * (PH - tall);                              // the painting's y at the top of the screen
    const FH = H2 / tall, FW = (FH * aspect) / 2;                                                 // half rows, and columns, to a pixel
    const X0 = MID - cols / (2 * FW), XR = X0 + cols / FW;                                        // the screen's edges, as x
    const Xc = Float32Array.from({ length: cols }, (_, c) => X0 + (c + 0.5) / FW);
    const Yh = Float32Array.from({ length: H2 }, (_, h) => Y0 + (h + 0.5) / FH);
    const colOf = (x) => (x - X0) * FW, rowOf = (y) => (y - Y0) * FH;
    const PS = Math.max(1, Math.min(1.45, 20 / (172 * FH))); // the picker is drawn larger where it would be too small to read

    // A soft texture that repeats every 16 in x and y, for washes and mist:
    // cloud(x, y) has a blotch about every 1.
    const TS = 256, TEX = new Float32Array(TS * TS);
    {
      const looped = (x, y, per, salt) => {
        const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
        const at = (i, j) => hash((((i % per) + per) % per) + salt, ((j % per) + per) % per);
        return lerp(lerp(at(xi, yi), at(xi + 1, yi), u), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
      };
      for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
        let n = 0;
        for (let o = 0, f = 16, a = 0.57; o < 3; o++, f *= 2, a /= 2) n += a * looped((i / TS) * f, (j / TS) * f, f, seed * 131 + o * 17);
        TEX[j * TS + i] = n;
      }
    }
    const cloud = (x, y) => {
      const u = x * 16, v = y * 16, xi = Math.floor(u), yi = Math.floor(v), fu = u - xi, fv = v - yi;
      const x0 = xi & (TS - 1), x1 = (xi + 1) & (TS - 1), y0 = (yi & (TS - 1)) * TS, y1 = ((yi + 1) & (TS - 1)) * TS;
      return lerp(TEX[y0 + x0] + (TEX[y0 + x1] - TEX[y0 + x0]) * fu, TEX[y1 + x0] + (TEX[y1 + x1] - TEX[y1 + x0]) * fu, fv);
    };

    // The grain of the paper: a fixed threshold in each half cell for laying
    // tones between the steps of a ramp, another for ragged edges, and a
    // plain ordered one for the paper thinning away at the end.
    const thr = new Float32Array(N), cut = new Float32Array(N), order = new Float32Array(N);
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      order[p] = (BAYER[(h & 3) * 4 + (c & 3)] + 0.5) / 16;
      thr[p] = (order[p] + 0.7 * hash(c, h + 7)) % 1;
      cut[p] = hash(c + 911, h + 3);
    }

    // ---- The painting, worked out once. Every half cell has a ramp, a tone
    // along it, what is there, how much mist lies in front of that, and how
    // much the passing light can lift it. Layers are laid far to near; a
    // band of mist thickens the mist over everything laid before it, and
    // anything laid after it stands in front of it. Characters that never
    // move are kept with the kind of thing that set them, and shown only
    // where that thing is still what shows.
    const mat0 = new Uint8Array(N), tone0 = new Float32Array(N), mist0 = new Float32Array(N), lift0 = new Float32Array(N), kind0 = new Uint8Array(N);
    const rowId = new Uint16Array(N), frac = new Float32Array(N); // on a terraced hill: which row, and how far across it from its lit top (0) to the next row (1)
    const markG = new Uint8Array(cells), markI = new Uint8Array(cells), markK = new Uint8Array(cells);
    const put = (p, m, tn, k, lift) => { mat0[p] = m; tone0[p] = tn; kind0[p] = k; mist0[p] = 0; lift0[p] = lift; rowId[p] = 0; };
    const fog = (p, m) => { if (m > 0) mist0[p] = 1 - (1 - mist0[p]) * (1 - Math.min(1, m)); };
    const mistBand = (amount) => { for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) fog(p, amount(Xc[c], Yh[h])); };
    const mark = (c, r, g, colour, k) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { const i = r * cols + c; markG[i] = g; markI[i] = colour; markK[i] = k; } };
    const each = (x0, x1, y0, y1, fn) => { // every half cell between those places
      const cA = Math.max(0, Math.floor(colOf(x0))), cB = Math.min(cols - 1, Math.ceil(colOf(x1)));
      const hA = Math.max(0, Math.floor(rowOf(y0))), hB = Math.min(H2 - 1, Math.ceil(rowOf(y1)));
      for (let h = hA; h <= hB; h++) for (let c = cA; c <= cB; c++) fn(Xc[c], Yh[h], h * cols + c);
    };

    // The sky: the paper, with a faint grey wash toward the top.
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = Xc[c], y = Yh[h];
      put(p, MIST, 0.975 - 0.08 * smooth(130, -60, y) * cloud(x / 170 + 2, y / 60 + 5) + 0.03 * (cloud(x / 14 + 9, y / 14 + 4) - 0.5), SKYK, 0);
    }

    // Mountains below a skyline, each column from its top down until the
    // haze has taken it: look(x, y, below, face) gives the tone or nothing.
    // `face` is -1 to 1, from a slope that faces the light on the left to one
    // that faces away, taken over a wide stretch so single bumps do not count.
    function range(top, m, k, lift, look) {
      for (let c = 0; c < cols; c++) {
        const x = Xc[c], y0 = top(x), face = clamp01(0.5 + (top(x + 24) - top(x - 24)) / 32) * 2 - 1;
        for (let h = Math.max(0, Math.ceil(rowOf(y0) - 0.5)); h < H2; h++) {
          const tn = look(x, Yh[h], Yh[h] - y0, face);
          if (tn >= 0.995) break;
          put(h * cols + c, m, tn, k, lift);
        }
      }
    }
    // The far range, pale blue-grey, across the top on the left and beyond.
    const farTop = skyline([[-40, 122], [0, 115], [40, 104], [90, 92], [140, 87], [175, 95], [210, 108], [245, 117], [270, 114], [300, 120], [340, 128], [380, 135], [440, 142]], seed * 7 + 1, 72, 150, 260);
    range(farTop, FAR, FARK, 0.1, (x, y, below, face) => 0.46 + 0.05 * face + 0.08 * (cloud(x / 50, y / 30) - 0.5) - 0.06 * smooth(5, 0, below) + 0.54 * smooth(5, 110, below));
    // The forested mountain on the right, its dark trees along the left
    // ridge, faint terraces low on its far flank; past the painting more
    // mountains on both sides.
    const rightTop = skyline([[110, 262], [150, 238], [200, 207], [250, 186], [300, 161], [340, 141], [380, 119], [420, 96], [460, 71], [500, 53], [520, 50], [550, 57], [600, 72], [650, 86], [700, 99], [736, 108]], seed * 7 + 2, 95, 215, 380);
    const leftTop = skyline([], seed * 7 + 3, 120, 230, 340);
    const mountTop = (x) => (x >= 90 ? rightTop(x) : x <= -140 ? leftTop(x) + 260 * smooth(-280, -140, x) : 1e9);
    range(mountTop, MOUNT, MOUNTK, 0.35, (x, y, below, face) => {
      const forest = smooth(85, 10, below) * smooth(0.42, 0.62, cloud(x / 26 + 5, y / 16 + 3)) * (x > 90 && x < 520 ? smooth(250, 330, x) : 0.6);
      const steps = ((y + 0.33 * x) / 11) % 1;
      return 0.46 + 0.06 * face - 0.07 * smooth(5, 0, below) - 0.26 * forest + 0.08 * (cloud(x / 60, y / 30 + 7) - 0.5)
        - 0.06 * smooth(0.55, 0.85, steps) * smooth(420, 480, x) * band(y, 170, 220, 300) + 0.4 * smooth(15, 290, below)
        + (x > 0 ? 0.55 * smooth(200, 100, x) : 0); // its foot behind the firs melts into the mist
    });
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { // treetops on the mountains
      const x = Xc[c], y = Yh[2 * r + 1], below = y - mountTop(x);
      if ((x < 0 || x > 180) && below > 6 && below < 80 && cloud(x / 26 + 5, y / 16 + 3) > 0.56 && hash(c + seed, r + 404) < 0.3) mark(c, r, CARET, shade(MOUNT, 0.22), MOUNTK);
    }
    // Mist across the mountains' feet: a pale veil, thickest low down, thin
    // behind the smoke so the mountain shows grey-green behind it.
    mistBand((x, y) => 0.62 * band(y, 170, lerp(245, 290, smooth(380, 720, x)) + 30 * (noise(x / 280, 4) - 0.5), lerp(320, 350, smooth(380, 720, x))) * (1 - 0.6 * band(x, 320, 420, 510)));

    // The ridge of firs on the left, and another far to the right, its firs
    // drawn one by one along it, some close together and some apart; past
    // the painting they stand in clumps, and the ridges fade into the mist.
    const ridgeL = skyline([[0, 230], [40, 226], [80, 232], [110, 228], [140, 236], [175, 240], [210, 250], [250, 262], [290, 276], [330, 300]], seed * 7 + 4, 205, 262, 300);
    const ridgeR = skyline([], seed * 7 + 5, 230, 290, 300);
    const ridgeTop = (x) => (x < 700 ? ridgeL(x) + 300 * smooth(290, 380, x) : ridgeR(x) + 300 * smooth(1180, 1090, x));
    const ridgeFade = (x) => 0.3 * smooth(-40, -260, x) + 0.3 * smooth(-500, -800, x) + 0.26 * smooth(1000, 1250, x);
    range(ridgeTop, MOUNT, RIDGEK, 0.3, (x, y, below) => 0.54 + ridgeFade(x) + 0.1 * (cloud(x / 30 + 11, y / 18) - 0.5) + 0.46 * smooth(4, 60, below));
    for (let n = Math.floor(X0 / 11) - 1; n * 11 < XR + 11; n++) {
      const x = n * 11 + 6 * hash(n, 71), top = ridgeTop(x);
      if (top > 600 || hash(n, 76) < 0.3 || ((x < -20 || x > 700) && noise(x / 90, seed + 40) < 0.45)) continue;
      const foot = top + 4 + 6 * hash(n, 72), high = 10 + 20 * hash(n, 73) ** 1.5, half = 3.5 + 3 * hash(n, 74), tn = 0.24 + 0.12 * hash(n, 75) + ridgeFade(x);
      each(x - half, x + half, foot - high, foot, (xx, yy, p) => {
        if (Math.abs(xx - x) < (half * (yy - foot + high)) / high) put(p, MOUNT, tn + 0.06 * (xx > x ? 1 : 0), RIDGEK, 0.3);
      });
      mark(Math.floor(colOf(x)), Math.floor(rowOf(foot - high) / 2 + 0.5), CARET, shade(MOUNT, 0.12), RIDGEK);
    }

    // ---- A terraced hill: rows of tea bushes along its contours, under its
    // top edge top(x). The rows lie along face(x), one under another, `gap`
    // pixels apart, or wider where rows that close would be too fine to read
    // (at least `fine` half rows). Past `turn`, a line (a point on it and how
    // steeply it falls to the right), they bend round the hill's shoulder and
    // run down its far side, a little wider apart. At each of `ends`, a line
    // (a point, how far it moves right for each pixel down, and the side the
    // hill is on), they stop, each hooking down as it rounds its end. g
    // counts the rows down and out; its fraction is how far across its row a
    // half cell is, from the lit top (0) through the body to the dark gap
    // above the next row (1).
    let hills = 0;
    const soft = (p, q) => (p + q + Math.sqrt((p - q) * (p - q) + 2.5)) / 2; // the larger of two, rounded broadly where they meet
    function terraces({ x0, x1, top, face, gap, fine = 4, turn, ends, m, base, haze: [hz, hf, hn], kind, lift }) {
      const id = ++hills, G = Math.max(gap, fine / FH);
      const [ux, uy, us] = turn || [0, 0, 1], un = us / Math.hypot(1, us) / (1.3 * G);
      const cA = Math.max(0, Math.floor(colOf(x0))), cB = Math.min(cols - 1, Math.ceil(colOf(x1)));
      for (let c = cA; c <= cB; c++) {
        const x = Xc[c], t0 = top(x), fy = face(x);
        for (let h = Math.max(0, Math.ceil(rowOf(t0) - 0.5)); h < H2; h++) {
          const y = Yh[h];
          let inside = 1e9; // how far in from the nearest end
          for (const [ex, ey, es, dir] of ends) inside = Math.min(inside, dir * (x - ex - (y - ey) * es));
          if (inside < 0) continue;
          const a = (y - fy) / G, b = turn ? (x - ux - (y - uy) / us) * un : -9;
          const g = Math.max(0, (turn ? soft(a, b) : a) - 0.5 * smooth(1.2 * G, 0, inside) + 0.12 * (cloud(x / 7 + id * 2.3, y / 7) - 0.5));
          const k = Math.floor(g), f = g - k;
          const tn = (f < 0.14 ? 0.86 : lerp(0.7, 0.42, smooth(0.14, 0.75, f)) - 0.22 * smooth(0.75, 0.95, f)) + base + hz * smooth(hn, hf, y)
            + 0.05 * (hash(k, id) - 0.5) + 0.07 * (cloud(x / 45 + id, y / 28) - 0.5) - (turn ? 0.1 * smooth(-0.3, 0.5, b - a) : 0) + 0.1 * smooth(5, 0, y - t0);
          const p = h * cols + c;
          put(p, m, tn, kind, lift);
          rowId[p] = id * 256 + (k & 255) + 1; frac[p] = f;
        }
      }
    }
    // A rounded hill out beyond the painting: its crest at (cx, top), its
    // sides falling more or less steeply by chance.
    const dome = (cx, top, w, sd) => {
      const kl = 0.6 + 0.8 * hash(sd, seed), kr = 0.6 + 0.8 * hash(sd, seed + 1);
      return (x) => top + 150 * ((x - cx) / w) ** 2 * (x < cx ? kl : kr) + 6 * (noise(x / 40, sd + seed * 9) - 0.5);
    };

    // The far terraced hill in the mist, middle left, under the firs, and
    // more of them far off beyond the painting.
    const farHill = through([[150, 302], [180, 288], [230, 283], [290, 281], [340, 292], [400, 322], [460, 360], [520, 402]]);
    terraces({ x0: 140, x1: 560, top: farHill, face: (x) => farHill(x) + 2, gap: 16, fine: 3, ends: [[158, 292, -0.5, 1]], m: HILL, base: 0.08, haze: [0.06, 280, 400], kind: HILLK, lift: 0.7 });
    for (const [cx, top, sd] of [[-170, 312, 1], [-560, 296, 2], [-900, 318, 3], [-1320, 306, 4], [1210, 300, 5], [1520, 318, 6], [1830, 304, 7]]) {
      const w = 300 + 100 * hash(sd, seed + 2), crest = dome(cx, top, w, sd);
      terraces({ x0: cx - w, x1: cx + w, top: crest, face: (x) => crest(x) + 2, gap: 16, fine: 3, ends: [[cx - 0.6 * w, top + 30, -0.5, 1], [cx + 0.6 * w, top + 30, 0.5, -1]], m: HILL, base: 0.12, haze: [0.06, top, top + 120], kind: HILLK, lift: 0.7 });
    }

    // The village: grey-green trees and shadow among the houses, so their
    // white walls show against them; dark firs behind; then the houses back
    // to front, each a dark tiled roof whose eaves turn up at the ends over a
    // white wall with small dark windows, its gable end in shade; a pale
    // little tree in front.
    each(290, 690, 320, 470, (x, y, p) => {
      const d = ((x - 470) / 200) ** 2 + ((y - 396) / 60) ** 2, blob = cloud(x / 34 + 4, y / 24 + 1);
      if (d < 1 && blob > 0.22 + 0.45 * d) put(p, MOUNT, 0.52 + 0.24 * d + 0.12 * (blob - 0.5), VILLAGEK, 0.4);
    });
    for (const [x, foot, high, half] of PINES) {
      each(x - half, x + half, foot - high, foot, (xx, yy, p) => {
        if (Math.abs(xx - x) < half * Math.min(1, (yy - foot + high) / high) ** 0.8 * (0.85 + 0.3 * noise(yy / 4, x))) put(p, MOUNT, 0.28 + 0.06 * (xx > x ? 1 : 0) + 0.25 * smooth(foot - 12, foot, yy), VILLAGEK, 0.4);
      });
      mark(Math.floor(colOf(x)), Math.floor(rowOf(foot - high) / 2 + 0.5), CARET, shade(MOUNT, 0.12), VILLAGEK);
    }
    for (const [xl, xr, ridge, eave, foot] of HOUSES) {
      const w = xr - xl, xm = (xl + xr) / 2, deep = eave - ridge;
      each(xl - 0.1 * w, xr + 0.1 * w, ridge - 0.3 * deep, foot, (x, y, p) => {
        const a = Math.abs(x - xm) / w; // 0 at the middle, 0.5 at the walls' ends
        const top = ridge - 0.18 * deep * smooth(0.3, 0.42, a), low = eave - 0.65 * deep * smooth(0.45, 0.6, a) ** 2;
        if (y >= top && y <= low && a < lerp(0.38, 0.6, clamp01((y - top) / deep))) put(p, ROOF, 0.2 + 0.08 * (x < xm ? 1 : 0) - 0.1 * smooth(low - 2.5, low, y), VILLAGEK, 0.5); // the roof, its lower edge darkest
        else if (y > low && a < 0.46) put(p, WALL, 0.84 - 0.2 * (x > xm + 0.22 * w ? 1 : 0) - 0.3 * smooth(eave + 3, eave, y) - 0.2 * smooth(foot - 3, foot, y), VILLAGEK, 0.5);
      });
      const r = Math.floor(rowOf(eave + 0.45 * (foot - eave)) / 2);
      if (w * FW > 4 && (foot - eave) * FH > 2.5) for (const k of w > 45 ? [0.3, 0.6] : [0.45]) mark(Math.floor(colOf(xl + k * w)), r, COLON, shade(ROOF, 0.18), VILLAGEK);
      if (w * FW > 5) { mark(Math.floor(colOf(xm - 0.58 * w)), Math.floor(rowOf(eave - 0.6 * deep) / 2), BACK, shade(ROOF, 0.05), VILLAGEK); mark(Math.floor(colOf(xm + 0.58 * w)), Math.floor(rowOf(eave - 0.6 * deep) / 2), SLASH, shade(ROOF, 0.05), VILLAGEK); }
    }
    each(368, 396, 426, 452, (x, y, p) => { if (Math.hypot((x - 382) / 13, (y - 437) / 10) < 1 - 0.3 * cut[p]) put(p, HILL, 0.55 + 0.1 * (x > 382 ? 1 : 0), VILLAGEK, 0.5); });
    // Mist lying thick in the valley on the left and below the village, thin
    // over its roofs and over the top of the far hill.
    mistBand((x, y) => 0.95 * band(y, 290, 362, 480) * (1 - 0.9 * band(x, 300, 470, 680) * smooth(468, 418, y)) + 0.6 * band(y, 380, 450, 500) * smooth(250, 330, x));

    // Terraced hills beyond the two great ones, out past the painting.
    for (const [cx, top, sd, k] of [[-860, 372, 8, LEFTK], [-1480, 384, 10, LEFTK], [1530, 392, 9, RIGHTK], [2120, 380, 11, RIGHTK]]) {
      const w = 330 + 90 * hash(sd, seed + 3), crest = dome(cx, top, w, sd);
      terraces({ x0: cx - w, x1: cx + w, top: crest, face: (x) => crest(x) + 2, gap: 26, ends: [[cx - 0.55 * w, top + 40, -0.6, 1], [cx + 0.55 * w, top + 40, 0.6, -1]], m: TEA, base: 0.1, haze: [0.14, top, top + 220], kind: k, lift: 1 });
    }

    // The terraced hill on the right, rising to the right behind the
    // village to a rounded crest past the painting's edge; its rows end in
    // the dip by the village, each hooking down.
    const rightFace = (x) => 296 + 0.42 * (Math.hypot(x - 900, 120) - 120);
    terraces({ x0: 320, x1: 1300, top: (x) => rightFace(x) - 3, face: rightFace, gap: 22, fine: 3.6, ends: [[335, 480, 1.4, 1], [1250, 380, -0.8, -1]], m: TEA, base: 0.06, haze: [0.12, 290, 560], kind: RIGHTK, lift: 1 });
    // Mist in the valleys under the hills on the right, and far out on the left.
    mistBand((x, y) => 0.95 * band(y, 430 + 30 * (noise(x / 200, 6) - 0.5), 540, 660) * Math.max(smooth(330, 420, x), smooth(-520, -640, x)));
    // The small pale tree standing alone in that mist, centre right, a little veiled.
    each(520, 570, 480, 528, (x, y, p) => { if (Math.hypot((x - 545) / 24, (y - 503) / 19) < 1 - 0.35 * cut[p] * cloud(x / 9, y / 9)) { put(p, TEA, 0.58 + 0.1 * smooth(530, 560, x), TREEK, 0.6); fog(p, 0.12); } });
    line(colOf(545), rowOf(562) / 2, colOf(546), rowOf(508) / 2, (c, r, g) => mark(c, r, g, shade(MOUNT, 0.35), TREEK));
    line(colOf(546), rowOf(522) / 2, colOf(530), rowOf(505) / 2, (c, r, g) => mark(c, r, g, shade(MOUNT, 0.4), TREEK));
    line(colOf(545), rowOf(518) / 2, colOf(562), rowOf(503) / 2, (c, r, g) => mark(c, r, g, shade(MOUNT, 0.4), TREEK));

    // The great terraced hill on the left: its crest just off the painting's
    // left edge, its rows lying across the face toward us and bending round
    // its shoulder to run down the far side toward the picker.
    const leftFace = (x) => 396 + 0.13 * x + 0.0012 * Math.min(0, x + 60) ** 2 + 16 * (noise(x / 160, 21) - 0.5);
    const leftSide = through([[40, 401], [150, 425], [220, 440], [275, 455], [330, 470], [380, 488], [420, 512], [460, 540], [510, 562], [560, 590], [610, 625], [650, 665], [700, 720], [760, 800]]);
    terraces({ x0: -760, x1: 780, top: (x) => lerp(leftFace(x) - 3, leftSide(x), smooth(30, 90, x)), face: leftFace, gap: 36, turn: [150, 417, 2], ends: [[-560, 560, -0.6, 1]], m: TEA, base: 0, haze: [0.1, 400, 700], kind: LEFTK, lift: 1 });
    // Mist round the picker, and low on the left between the hill and the nearest bushes.
    mistBand((x, y) => Math.max(0.9 * band(y, 560, 650, 735) * band(x, 380, 540, 820), 0.9 * band(y, 690, 790, 880) * smooth(420, 300, x)));

    // ---- Banks of tea bushes below the edge top(x): lit along the top,
    // blotched with clusters of leaves as a wet wash is. Their tops are kept,
    // for the sprigs.
    const tops = new Map();
    function bushes(top, kind, base, salt) {
      const edge = new Float32Array(cols).fill(1e9);
      for (let c = 0; c < cols; c++) {
        const x = Xc[c], t0 = top(x);
        if (t0 > 5000) continue;
        edge[c] = t0 + 6 * (noise(x / 5, salt) - 0.5);
        for (let h = Math.max(0, Math.ceil(rowOf(edge[c]) - 0.5)); h < H2; h++) {
          const y = Yh[h], d = y - edge[c];
          put(h * cols + c, BUSH, base + 0.3 * smooth(40, 0, d) + 0.28 * (cloud(x / 22 + salt, y / 14) - 0.5) + 0.2 * (cloud(x / 7 + 3, y / 6 + salt) - 0.5), kind, 0.15);
        }
      }
      tops.set(kind, edge);
    }
    // Behind the picker on the right, its end dipping out of sight behind them.
    const backTop = skyline([[540, 702], [580, 694], [620, 688], [680, 676], [736, 664]], seed * 7 + 6, 640, 700, 260, true);
    bushes((x) => (x < 480 ? 1e9 : backTop(x) + 260 * smooth(565, 490, x) ** 2), BACKK, 0.5, 3);
    // The mound the picker reaches into, on the left.
    const midTop = skyline([[205, 792], [230, 766], [270, 749], [320, 739], [370, 737], [420, 742], [460, 753], [490, 771], [512, 800]], seed * 7 + 7, 760, 800, 200, true);
    bushes((x) => (x < 175 || x > 540 ? 1e9 : midTop(x) + 120 * (smooth(215, 178, x) + smooth(505, 538, x))), MIDK, 0.47, 5);
    // The nearest bushes, across the whole bottom: low on the left, rising on the right.
    const frontPts = [[-40, 812], [0, 808], [60, 798], [120, 795], [170, 806], [215, 832], [260, 848], [300, 845], [340, 838], [380, 828], [420, 820],
      [470, 822], [510, 830], [545, 834], [580, 812], [620, 780], [660, 752], [700, 728], [736, 712]];
    const frontL = skyline(frontPts, seed * 7 + 8, 775, 850, 240, true), frontR = skyline(frontPts, seed * 7 + 9, 680, 775, 240, true);
    bushes((x) => (x < 300 ? frontL(x) : frontR(x)), FRONTK, 0.44, 7);

    // ---- The characters that never move, on the terraces and bushes: pale
    // drops on the tops of the rows, and on the bushes sprigs of young leaves
    // (a bud between two leaves over a stem) and pale dots of rain. The
    // sprigs of the nearer bushes twitch when a drop lands on them, so they
    // are kept apart.
    const leafG = new Uint8Array(cells), leafI = new Uint8Array(cells);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = 2 * r * cols + c, b = a + cols, k = kind0[b], h0 = hash(c * 7 + 3 + seed * 17, r * 13 + k);
      if ((k === LEFTK || k === RIGHTK || k === HILLK) && rowId[a] === rowId[b] && frac[a] < 0.3 && h0 < (k === HILLK ? 0.06 : 0.16)) mark(c, r, h0 < 0.08 ? DOT : HIGH, shade(TEA, 0.94), k);
      if (k !== BACKK && k !== MIDK && k !== FRONTK) continue;
      const d = Yh[b] - tops.get(k)[c];
      if (h0 < (k === FRONTK ? 0.17 : 0.13) * Math.exp(-d / 70) + 0.03) {
        const young = d < 60 ? 1 : 0, sprig = [[0, 0, HIGH, shade(TEA, 0.86)], [-1, 0, BACK, shade(BUSH, 0.86 - 0.12 * (1 - young))], [1, 0, SLASH, shade(BUSH, 0.86 - 0.12 * (1 - young))], [0, 1, BAR, shade(BUSH, 0.5)]];
        if (hash(c, r + 99) < 0.5) sprig.push([-1, 1, BACK, shade(BUSH, 0.7)], [1, 1, SLASH, shade(BUSH, 0.7)]);
        for (const [dc, dr, g, colour] of sprig) {
          const cc = c + dc, rr = r + dr;
          if (cc < 0 || cc >= cols || rr >= rows || kind0[(2 * rr + 1) * cols + cc] < BACKK) continue;
          leafG[rr * cols + cc] = g; leafI[rr * cols + cc] = colour;
        }
      } else if (h0 > 0.968) { leafG[r * cols + c] = DOT; leafI[r * cols + c] = shade(TEA, 0.97); }
    }
    const leaves = []; // the cells of the leaves
    for (let i = 0; i < cells; i++) if (leafG[i]) leaves.push(i);
    for (let i = 0; i < cells; i++) { // a fixed mark shows only while what set it still shows
      const a = 2 * Math.floor(i / cols) * cols + (i % cols);
      if (markG[i] && kind0[a] !== markK[i] && kind0[a + cols] !== markK[i]) markG[i] = 0;
    }

    // ---- The handover, worked out once: when the rising mist covers each
    // half cell (a share of the time from T.rise to T.end), in drifting
    // patches that come from the right as the mist does: the valleys sooner,
    // the nearest bushes later; the picker after the land and the hat after
    // that. Close behind it a second ragged front, also from the right, thins
    // the paper the mist has become to the page, so the screen is never all
    // paper. The picker's own paper thins last, the hat's after the rest.
    const comes = new Float32Array(N), thins = new Float32Array(N);
    let thinFrom = 1; // when the first of the paper starts to thin
    for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
      const x = Xc[c], y = Yh[h], west = clamp01((x - XR) / (X0 - XR)); // 0 at the right edge, 1 at the left
      comes[p] = 0.02 + 0.06 * (1 - mist0[p]) + 0.08 * smooth(380, 980, y) + 0.06 * west + 0.14 * smooth(0.3, 0.7, cloud(x / 90 + 5, y / 50 + 2));
      thins[p] = comes[p] + 0.08 + 0.1 * west + 0.06 * cloud(x / 70 + 8, y / 40);
      thinFrom = Math.min(thinFrom, thins[p]);
    }

    // ---- Each frame.
    const mat = new Uint8Array(N), tone = new Float32Array(N), who = new Uint8Array(N), fogv = new Float32Array(N), kept = new Uint8Array(N);
    const shield = new Uint8Array(cells); // cells no rain falls over: the seal

    // A soft, pale patch of brighter light crossing the terraces from right
    // to left, as if the clouds were thinning: it lifts the tone of whatever
    // it can light, most on the terraces.
    const gx = new Float32Array(cols), gy = Float32Array.from(Yh, (y) => Math.exp(-(((y - 500) / 170) ** 2)));
    function light(s) {
      const k = smooth(T.light, T.light + 0.6, s) * smooth(T.lit, T.lit - 0.6, s);
      if (k <= 0) return;
      const cx = lerp(980, -260, clamp01((s - T.light) / (T.lit - T.light)));
      for (let c = 0; c < cols; c++) gx[c] = 0.3 * k * Math.exp(-(((Xc[c] - cx) / 240) ** 2));
      for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) if (lift0[p]) tone[p] += gx[c] * gy[h] * lift0[p];
    }

    // The smoke: one column from the middle of the village, rising and
    // curling to the upper left. Puffs climb it at a steady pace and its
    // gentle sway climbs with them; its shape and size stay the same. It is
    // white, shaded grey at its edges so it shows against the misty hills,
    // with a squiggle of puffs up its middle and a wisp where it curls over.
    const smokeAt = []; // its characters: column, row, glyph
    function smoke(t) {
      const [sx, base, top] = SMOKE;
      smokeAt.length = 0;
      for (let h = Math.max(0, Math.floor(rowOf(top - 14))); h <= Math.min(H2 - 1, Math.ceil(rowOf(base))); h++) {
        const y = Yh[h], u = (base - y) / (base - top); // 0 at the chimney, 1 where it curls over
        const cx = sx + 4.5 * Math.sin(u * 6.5 - t * 1.1) * smooth(0, 0.4, u) - 50 * smooth(0.6, 1.12, u) ** 1.5, w = Math.max(3.5 + 9 * u, 0.75 / FW);
        for (let c = Math.max(0, Math.floor(colOf(cx - 1.6 * w))); c <= Math.min(cols - 1, Math.floor(colOf(cx + 1.6 * w))); c++) {
          const d = (Xc[c] - cx) / w, p = h * cols + c;
          const dense = (1 - d * d) * (0.8 + 0.9 * (cloud(Xc[c] / 20 + 3, (y + 30 * t) / 18 + 9) - 0.5)) * smooth(1.15, 0.85, u) * smooth(-0.05, 0.08, u);
          if (dense <= 0.15 + 0.5 * cut[p]) continue;
          mat[p] = MIST; tone[p] = 1 - 0.36 * smooth(0.3, 0.95, Math.abs(d)) - 0.06 * smooth(0.7, 1.1, u); who[p] = SMOKEP;
        }
        if (h & 1 && u > 0.1 && u < 1.05) smokeAt.push(Math.floor(colOf(cx)), h >> 1, u > 0.86 ? TILDE : Math.sin(u * 14 - t * 2.4) > 0 ? CLOSE : OPEN);
      }
    }

    // ---- The picker, drawn each frame. A point is tested in the frames of
    // the body (the lean undone about the hips) and of the head (the tilt
    // undone about the neck); the arm is worked out where it is.
    let cl = 1, sl = 0, ct = 1, st = 0, sx = 0, sy = 0, ex = 0, ey = 0, wx = 0, wy = 0, hx = 0, hy = 0, tx = 0, ty = 0, qx = 0, qy = 0, along = 0;
    const towards = (x, y, ax, ay, bx, by) => { // how far from the stretch from a to b; `along` is how far along it
      const dx = bx - ax, dy = by - ay;
      along = clamp01(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
      return Math.hypot(x - ax - dx * along, y - ay - dy * along);
    };
    const BU = [(BACKTIP[0] - FRONT[0]) / 89.82, (BACKTIP[1] - FRONT[1]) / 89.82], BM = [(BACKTIP[0] + FRONT[0]) / 2, (BACKTIP[1] + FRONT[1]) / 2]; // the brim's way across, and its middle
    const side = (x, y, ax, ay, bx, by) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    function partAt(x, y) {
      const dx = x - HIP[0], dy = y - HIP[1];
      tx = HIP[0] + dx * cl + dy * sl; ty = HIP[1] - dx * sl + dy * cl;
      const nx = tx - NECK[0], ny = ty - NECK[1];
      qx = NECK[0] + nx * ct + ny * st; qy = NECK[1] - nx * st + ny * ct;
      if (qx > 450 && qx < 550 && qy > 662 && qy < 714) {
        const s1 = side(qx, qy, TIP[0], TIP[1], FRONT[0], FRONT[1]), s2 = side(qx, qy, FRONT[0], FRONT[1], BACKTIP[0], BACKTIP[1]), s3 = side(qx, qy, BACKTIP[0], BACKTIP[1], TIP[0], TIP[1]);
        const ba = (qx - BM[0]) * BU[0] + (qy - BM[1]) * BU[1], bn = (qx - BM[0]) * -BU[1] + (qy - BM[1]) * BU[0];
        if ((s1 <= 0 && s2 <= 0 && s3 <= 0) || (s1 >= 0 && s2 >= 0 && s3 >= 0) || (Math.abs(ba) < 45 && Math.abs(bn) < 3.5 * Math.sqrt(Math.max(0, 1 - (ba / 45) ** 2)))) return HATP;
      }
      if (towards(x, y, wx, wy, hx, hy) < 4.3) return HANDP;
      if (towards(x, y, ex, ey, wx, wy) < 5.5) return along > 0.82 ? CUFFP : FOREP;
      if (towards(x, y, sx, sy, ex, ey) < 6.5) return UPPERP;
      if (((qx - FACE[0]) / FACE[2]) ** 2 + ((qy - FACE[1]) / FACE[3]) ** 2 < 1) return FACEP;
      if (((qx - 515) / 8) ** 2 + ((qy - 704) / 8.5) ** 2 < 1) return HAIRP;
      if (tx < 495 || tx > 597 || ty < 703 || ty > 845) return inPoly(LEGS, x, y) ? LEGSP : 0;
      if (((tx - MOUTH[0]) / MOUTH[2]) ** 2 + ((ty - MOUTH[1]) / MOUTH[3]) ** 2 < 1) return ty < MOUTH[1] ? INSIDEP : MOUTHP;
      if (inPoly(BASKET, tx, ty)) return BASKETP;
      if (inPoly(APRON, tx, ty)) return APRONP;
      if (inPoly(COAT, tx, ty)) return COATP;
      return inPoly(LEGS, x, y) ? LEGSP : 0;
    }
    // The ramp and tone of a part at the point partAt last tested, lit softly from the upper left.
    function toneOf(part, tilt) {
      switch (part) {
        case HATP: {
          const bn = (qx - BM[0]) * -BU[1] + (qy - BM[1]) * BU[0];
          if (bn > 0.5) return [STRAW, 0.36]; // the brim's underside
          const v = clamp01((qy - TIP[1]) / (BM[1] - TIP[1])), across = (qx - lerp(TIP[0], BM[0], v)) / (45 * v + 1);
          const straw = ((Math.atan2(qx - TIP[0], qy - TIP[1]) * 9) % 1 + 1) % 1 < 0.28 ? 0.07 : 0; // the weave, in lines from the tip
          return [STRAW, 0.82 - 0.22 * smooth(-0.6, 0.8, across) - straw];
        }
        case HANDP: return [SKIN, 0.66];
        case CUFFP: return [WALL, 0.84];
        case FOREP: case UPPERP: return [JACKET, 0.62];
        case FACEP: { const bn = (qx - BM[0]) * -BU[1] + (qy - BM[1]) * BU[0]; return [SKIN, bn < 7 - 5 * (tilt / TILT) ? 0.2 : 0.46]; } // shaded under the brim, less as the hat tilts back
        case HAIRP: return [HAIR, 0.3];
        case MOUTHP: return [STRAW, 0.32];
        case INSIDEP: return [STRAW, 0.14];
        case BASKETP: return [STRAW, 0.56 - 0.16 * smooth(570, 592, tx) + (((Math.floor(tx / 4.5) + Math.floor(ty / 4.5)) & 1) ? 0.05 : -0.05) - 0.1 * (Math.abs((((ty - 719) / 21) % 1) - 0.5) > 0.42 ? 1 : 0)];
        case APRONP: return [WALL, 0.8 - 0.12 * smooth(512, 528, tx)];
        case COATP: return [JACKET, 0.48 + 0.1 * smooth(512, 498, tx) - 0.12 * smooth(760, 806, ty) - 0.08 * smooth(535, 552, tx)];
        default: return [DARK, 0.3];
      }
    }
    // A place on the picker (in the painting's pixels, as posed) on the screen: its column and its row.
    const seen = (x, y) => [colOf(HIP[0] + (x - HIP[0]) * PS), rowOf(HIP[1] + (y - HIP[1]) * PS) / 2];
    const fromBody = (x, y) => { const dx = x - HIP[0], dy = y - HIP[1]; return [HIP[0] + dx * cl - dy * sl, HIP[1] + dx * sl + dy * cl]; };
    const fromHead = (x, y) => { const dx = x - NECK[0], dy = y - NECK[1]; return fromBody(NECK[0] + dx * ct - dy * st, NECK[1] + dx * st + dy * ct); };
    const votes = new Uint8Array(4), picked = []; // the picker's own characters: column, row, glyph, colour
    const SHAPED = new Set([HATP, FACEP, BASKETP, APRONP, COATP]); // parts whose shade depends on where in them a point is
    function picker(s) {
      const lean = leanAt(s), tilt = tiltAt(s), pose = armAt(s), rad = Math.PI / 180;
      cl = Math.cos(lean); sl = Math.sin(lean); ct = Math.cos(tilt); st = Math.sin(tilt);
      [sx, sy] = fromBody(SHOULDER[0], SHOULDER[1]);
      ex = sx + Math.cos(pose[0] * rad + lean) * ARM[0] * pose[3]; ey = sy + Math.sin(pose[0] * rad + lean) * ARM[0] * pose[3];
      wx = ex + Math.cos(pose[1] * rad + lean) * ARM[1]; wy = ey + Math.sin(pose[1] * rad + lean) * ARM[1];
      hx = wx + Math.cos(pose[2] * rad + lean) * ARM[2]; hy = wy + Math.sin(pose[2] * rad + lean) * ARM[2];
      const hA = Math.max(0, Math.floor(rowOf(HIP[1] + (640 - HIP[1]) * PS))), hB = Math.min(H2 - 1, Math.ceil(rowOf(HIP[1] + (875 - HIP[1]) * PS)));
      const cA = Math.max(0, Math.floor(colOf(HIP[0] + (425 - HIP[0]) * PS))), cB = Math.min(cols - 1, Math.ceil(colOf(HIP[0] + (625 - HIP[0]) * PS)));
      const ox = 0.25 / FW / PS, oy = 0.25 / FH / PS;
      for (let h = hA; h <= hB; h++) for (let c = cA; c <= cB; c++) {
        const p = h * cols + c;
        if (kind0[p] === FRONTK) continue; // the nearest bushes stand in front
        const x = HIP[0] + (Xc[c] - HIP[0]) / PS, y = HIP[1] + (Yh[h] - HIP[1]) / PS;
        let n = 0, hand = false;
        for (let k = 0; k < 4; k++) { const v = partAt(x + (k & 1 ? ox : -ox), y + (k & 2 ? oy : -oy)); if (v) votes[n++] = v; if (v === HANDP) hand = true; }
        if (n < 2 && !hand) continue;
        let best = HANDP;
        if (!hand) {
          let most = 0;
          for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < n; j++) if (votes[j] === votes[i]) m++; if (m > most || (m === most && votes[i] < best)) { most = m; best = votes[i]; } }
        }
        if (SHAPED.has(best)) partAt(x, y);
        const [m, tn] = toneOf(best, tilt);
        mat[p] = m; tone[p] = tn; who[p] = best;
      }
      // The strap in dark straw, and the hat's sloping sides where the hat is
      // wide enough for lines on it to read as its edges rather than as specks.
      picked.length = 0;
      const pen = (colour) => (c, r, g) => picked.push(c, r, g, colour);
      if (88 * PS * FW >= 14) {
        const [ax, ay] = seen(...fromHead(TIP[0], TIP[1])), [fx, fy] = seen(...fromHead(FRONT[0], FRONT[1])), [bx, by] = seen(...fromHead(BACKTIP[0], BACKTIP[1]));
        line(ax, ay, fx, fy, pen(shade(STRAW, 0.2)));
        line(ax, ay, bx, by, pen(shade(STRAW, 0.24)));
      }
      for (let j = 2; j < STRAP.length; j += 2) {
        const [c0, r0] = seen(...fromBody(STRAP[j - 2], STRAP[j - 1])), [c1, r1] = seen(...fromBody(STRAP[j], STRAP[j + 1]));
        line(c0, r0, c1, r1, pen(shade(STRAW, 0.2)));
      }
      // Leaf tips held in the hand on the way up, and dropped into the basket.
      const u = s < T.pause ? (s % T.cycle) / T.cycle : 0;
      if (u > 0.3 && u < 0.62) { const [c, r] = seen(hx, hy); picked.push(Math.floor(c), Math.floor(r), COMMA, shade(TEA, 0.8)); }
      if (u > 0.6 && u < 0.72) for (let k = 0; k < 3; k++) {
        const fall = (u - 0.6) / 0.12, [c, r] = seen(hx + (k - 1) * 4, hy + fall * 14 + k * 3);
        picked.push(Math.floor(c), Math.floor(r), k & 1 ? HIGH : COMMA, shade(TEA, 0.78));
      }
    }

    // The red seal in the bottom right corner, where the painting has it, at
    // least a cell in size: it never moves or changes.
    const sealW = Math.max(1, Math.round(11 * FW)), sealH = Math.max(2, Math.round(22 * FH));
    const sealC = cols - Math.round(23 * FW) - sealW, sealH0 = H2 - Math.round(83 * FH) - sealH;
    for (let h = sealH0; h < sealH0 + sealH; h++) for (let c = sealC; c < sealC + sealW; c++) if (c >= 0 && h >= 0 && h < H2) shield[(h >> 1) * cols + c] = 1;

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the animation started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (t >= LENGTH) return this; // over: nothing is left on the page
        const s = t * SPEED; // where that is in the story
        mat.set(mat0); tone.set(tone0); who.fill(0);
        light(s);
        smoke(t);
        picker(s);
        // The mist: thick in the valleys and thinner elsewhere, drifting left;
        // in the ending it rises over everything. Where it is thick it is the
        // paper, with a faint grey-green wash moving in it.
        const v = (s - T.rise) / (T.end - T.rise), body = smooth(0.44, 0.54, v), hat = smooth(0.54, 0.64, v);
        for (let h = 0, p = 0; h < H2; h++) for (let c = 0; c < cols; c++, p++) {
          const w = who[p], own = w && w !== SMOKEP; // the picker covers in its own time
          let m = 0;
          if (!w && mist0[p] > 0) m = Math.min(1, mist0[p] * (0.45 + 1.15 * cloud((Xc[c] + DRIFT * t) / 150 + 3, Yh[h] / 60)));
          if (v > 0) m = Math.max(m, own ? (w === HATP ? hat : body) : smooth(comes[p], comes[p] + 0.1, v));
          fogv[p] = m;
          if (m <= 0) continue;
          tone[p] += (1 - tone[p]) * m;
          if (m > 0.8) { const wash = 0.9 + 0.1 * cloud((Xc[c] + DRIFT * t) / 60 + 7, Yh[h] / 30 + 2); if (wash < tone[p]) { mat[p] = MIST; tone[p] = wash; } }
        }
        const misted = (i) => { const a = 2 * Math.floor(i / cols) * cols + (i % cols); return Math.max(fogv[a], fogv[a + cols]); };
        const show = (i, g, colour) => { const m = misted(i); if (m < 0.55) { glyph[i] = g; ink[i] = paler(colour, m); } };
        for (let i = 0; i < cells; i++) {
          if (!markG[i]) continue;
          const a = 2 * Math.floor(i / cols) * cols + (i % cols);
          if (!who[a] && !who[a + cols]) show(i, markG[i], markI[i]);
        }
        for (let n = 0; n < smokeAt.length; n += 3) { const c = smokeAt[n], r = smokeAt[n + 1]; if (c >= 0 && c < cols && r >= 0 && r < rows) show(r * cols + c, smokeAt[n + 2], shade(MIST, 0.3)); }
        // The leaves of the bushes; on the nearer ones a leaf dips for a moment where a drop lands on it.
        const wet = rainAt(s);
        for (const i of leaves) {
          const a = 2 * Math.floor(i / cols) * cols + (i % cols);
          if (who[a] || who[a + cols]) continue;
          let g = leafG[i], colour = leafI[i];
          if (g !== BAR && g !== DOT && kind0[a + cols] !== BACKK) {
            const beat = Math.floor(t * 1.7 + hash(i, 5)), at = t * 1.7 + hash(i, 5) - beat;
            if (at < 0.22 && hash(i, beat) < 0.2 * wet) { g = g === HIGH ? DOT : LOW; colour = paler(colour, 0.35); }
          }
          show(i, g, colour);
        }
        for (let n = 0; n < picked.length; n += 4) {
          const c = picked[n], r = picked[n + 1];
          if (c >= 0 && c < cols && r >= 0 && r < rows && kind0[(2 * r + 1) * cols + c] !== FRONTK) show(r * cols + c, picked[n + 2], picked[n + 3]);
        }
        // The seal.
        for (let h = sealH0; h < sealH0 + sealH; h++) for (let c = sealC; c < sealC + sealW; c++) if (c >= 0 && h >= 0 && h < H2) { mat[h * cols + c] = 0; glyph[(h >> 1) * cols + c] = 32; }
        // The ending: the paper the mist has become thins away to the page.
        const ending = v > thinFrom;
        if (ending) for (let p = 0; p < N; p++) {
          const w = who[p], from = w && w !== SMOKEP ? (w === HATP ? 0.66 : 0.56) : thins[p]; // the picker's own paper once it has whitened
          const gone = smooth(from, from + 0.14, v);
          kept[p] = gone > 0 ? Math.min(8, Math.floor((1 - gone) * 8 + order[p])) : 9;
        }
        for (let p = 0; p < N; p++) {
          if (ending && kept[p] < 9) { paint[p] = kept[p] ? WASH + kept[p] : 0; continue; }
          if (!mat[p]) { paint[p] = SEAL; continue; }
          const l = Math.floor(tone[p] * (NL - 1) + thr[p]);
          paint[p] = mat[p] + (l < 0 ? 0 : l > NL - 1 ? NL - 1 : l);
        }
        // The rain, over everything but the seal, until the paper under it has gone.
        const slant = SLANT * aspect, fallen = FALL * rows * t, span = Math.max(6, rows * 0.18), long = Math.max(1.2, rows * 0.035);
        for (let r = 0; r < rows; r++) for (let lane = 0; lane < cols + slant * rows + 1; lane++) {
          const q = r - fallen + hash(lane, 3) * span, slot = Math.floor(q / span);
          if (q - slot * span >= long) continue;
          const spawn = (t - r / (FALL * rows)) * SPEED; // when this drop came in at the top
          if (hash(lane, slot + 7919) >= RAINY * rainAt(spawn)) continue;
          const x0 = lane + 0.5 - slant * r, c = Math.floor(x0 - slant * 0.5);
          if (c < 0 || c >= cols) continue;
          const i = r * cols + c, a = 2 * r * cols + c, b = a + cols;
          if (shield[i] || (ending && (kept[a] < 5 || kept[b] < 5))) continue;
          glyph[i] = Math.floor(x0) === Math.floor(x0 - slant) ? BAR : SLASH;
          ink[i] = tone[b] > 0.8 || paint[b] >= WASH ? RAIN + 1 : RAIN; bold[i] = 0;
        }
        if (ending) for (let i = 0; i < cells; i++) { const a = 2 * Math.floor(i / cols) * cols + (i % cols); if (!paint[a] && !paint[a + cols]) glyph[i] = 32; }
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the
  // details, not the layout: the washes, the mountains and hills beyond the
  // painting's edges, the firs, the sprigs; `freezeAt` holds one moment (in
  // seconds) on screen instead of playing. Reduced motion holds the opening:
  // the picker's hand in the leaves, as the painting has it.
  const film = { length: LENGTH, still: 0.3, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
