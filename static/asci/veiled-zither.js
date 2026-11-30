/*
 * The veiled zither: an ASCII loading screen for the stage.
 *
 *   <script src="ascii-stage.js"></script>
 *   <script src="veiled-zither.js"></script>
 *   <script>VeiledZither.play().then(showThePage);</script>
 *
 * A bamboo forest full of sun, all yellow-green, lime and deep green, the
 * whole of it tilted so that the stalks lean to the right. A musician in pale
 * robes sits on a thick leaning stalk with a long, flat gold zither across the
 * lap: a wide hat, a sheer veil that hides the face, long dark hair, and veil,
 * hair, sleeve and skirt rippling to the left in a breeze from the right. After
 * a moment of stillness the musician plucks four notes. On each the right hand
 * springs up off the strings while the left slides along them, the string
 * flashes, and a ring of pale light grows out of the zither from the plucking
 * hand through the forest: the leaves it reaches shake, and a few are knocked
 * loose and fall. Then one sweep of the right hand
 * across all the strings sends a brighter, wider ring, and some thirty leaves
 * swirl up round the musician in a loose spiral, slowing and drifting down
 * while both hands lie flat on the strings. Last, the breeze freshens and a
 * flurry of leaves sweeps across to the left and carries the whole picture
 * away, veil and all. It lasts five seconds (LENGTH, below).
 *
 * The world is the painting, in its own pixels, seen through a camera that
 * never moves: a tall screen sees all of the portrait frame, a wide one comes
 * closer to the musician, and the forest goes on at the sides. What does not
 * move is painted once; everything that moves is a pure function of time, so
 * render(t) can draw any moment directly.
 */
const VeiledZither = (() => {
  'use strict';
  const { code, clamp01, lerp, smooth, mulberry32, hash, noise } = AsciiStage;

  // The story's timeline, in seconds at the pace it was written: the description's ten seconds, then the handover.
  const T = {
    plucks: [1.5, 3, 4.5, 6], // four notes, one string each
    sweep: 7,   // the right hand lifts to sweep across all the strings
    strum: 7.4, // and crosses them: the brighter ring, and the leaves come loose
    flat: 8,    // both hands lie flat on the strings; the swirl slows and the leaves begin to fall
    breeze: 10, // the breeze freshens and carries the picture away
    end: 11.2,
  };
  // It is played faster than that. LENGTH is how many seconds the whole of it takes on screen, and
  // SPEED how many times faster than the story that is. The breeze, the sway, the falling leaves and
  // the flicker of the light run on screen time, so they stay as gentle as the description asks; so do
  // the rings, which at the story's pace would be gone in under half a second.
  const LENGTH = 5, SPEED = T.end / LENGTH;
  // Each ring of light: when it starts (story), how far it spreads (painting pixels), how long it lasts
  // on screen, how deep its band of light is, and how many steps it lightens what it passes, at its
  // leading edge and in the band behind.
  const RINGS = [
    ...T.plucks.map((s) => ({ s, reach: 450, life: 0.85, band: 30, line: 4, bright: 2 })),
    { s: T.strum, reach: 820, life: 1.05, band: 70, line: 4, bright: 3 },
  ];
  const FLASH = 0.12; // how long (screen seconds) a note flashes on the zither, where its ring is born

  // Colours. `swatch` adds a run of colours and gives the index of the first. Nothing else may appear:
  // every mix the film makes (light laid on a colour, the sheer veil, the near blur) is matched back
  // to one of these.
  const INK = ['#000000'];
  const swatch = (...colours) => INK.push(...colours) - colours.length;
  // leaves and wood, shadow to light: near-black green, deep forest green, green, yellow-green, lime
  const GREEN = swatch('#061306', '#0a1d0a', '#10290f', '#173614', '#1f4419', '#29531e', '#346224', '#41712a', '#518130', '#649236', '#7aa23d', '#92b245', '#abc14e', '#c4d058');
  // the air and the light in it, and the robes: olive yellow-green to pale cream-white
  const LIGHT = swatch('#6e7b37', '#818d40', '#949f4a', '#a8b155', '#bac162', '#cbd072', '#d9dd87', '#e5e89e', '#eef1b7', '#f5f7ce', '#fafbe2', '#fdfef1');
  const LIME = swatch('#d5dc56', '#e3e76c', '#eff190'); // leaves in the sun
  const UP = Uint8Array.from(INK, (_, i) => (i && i + 1 !== LIGHT && i + 1 !== LIME && i + 1 < INK.length ? i + 1 : i)); // a step lighter in the same ramp
  const RGB = INK.map((h) => [1, 3, 5].map((j) => parseInt(h.slice(j, j + 2), 16)));
  const LUM = RGB.map(([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b);
  // For each colour, the colour it becomes mixed `a` of the way toward `rgb`: the nearest in the
  // palette, and if `way` is given, the nearest that is lighter (1) or darker (-1), so a step always shows.
  const toward = (rgb, a, way = 0) => Uint8Array.from(INK, (_, i) => {
    if (!i) return 0;
    const m = RGB[i].map((v, j) => lerp(v, rgb[j], a));
    let best = i, far = Infinity;
    for (let j = 1; j < INK.length; j++) {
      if (way && (LUM[j] - LUM[i]) * way <= 0) continue;
      const d = 3 * (m[0] - RGB[j][0]) ** 2 + 4 * (m[1] - RGB[j][1]) ** 2 + 2 * (m[2] - RGB[j][2]) ** 2;
      if (d < far) { far = d; best = j; }
    }
    return best;
  });
  const CREAM = RGB[LIGHT + 11], DARK = RGB[GREEN];
  const GLOW = [0.16, 0.32, 0.5, 0.68].map((a) => toward(CREAM, a, 1)); // light laid on a colour, a step at a time
  const DUSK = [0.3, 0.5, 0.68, 0.82].map((a) => toward(DARK, a, -1));  // the near, dark blur laid over it
  const SHEER = toward(CREAM, 0.62, 1);                                  // the veil over it

  const [BAR, SLASH, BACK, LOW, DASH, HIGH, TICK, COMMA, DOT, WAVE, EQUAL, CURL, HOOK, LIFT, STAR] = code("|/\\_-'`,.~=mn\"*");

  // The painting, in its own pixels: 736 wide and 1198 high. The world is laid out in these units, and
  // on screens of another shape it goes on past the painting's edges.
  const PW = 736, PH = 1198;
  const NARROW = 600;      // the least of its width any screen shows: a phone held upright loses a little at each side
  const BAND = [540, 960]; // a landscape screen shows this stretch of its height: the musician and the stalk below, close enough for the hands to read
  const AIM = 372;         // and is centred here, so the musician sits a little left of the middle, as in the painting
  const LEAN = 0.2;        // the stalks lean: across, for every pixel down
  const SUN = 0.42;        // the beams come down from the upper left at this slant

  // The thick stalk the musician sits on, from the left edge at about mid height down to the lower
  // right: the height of its middle at x, and half its thickness (it is nearer, and thicker, to the right).
  const perch = (x) => { const u = x - 70; return 802 + 0.092 * u + (u > 0 ? 0.000295 * u * u : 0); };
  const girth = (x) => Math.max(8, 12.5 + 0.03 * (x - 70));
  // How low the canopy hangs at x: open over the musician's hat, lowest in the dark mass at the right.
  const canopy = (x) => (x < 250 ? 470 : x < 300 ? lerp(470, 430, (x - 250) / 50) : x < 470 ? 430 : x < 520 ? lerp(430, 640, (x - 470) / 50) : x < 800 ? 640 : 600);

  // The musician, traced from the painting. The figure faces three-quarters to the right, so the right
  // hand, which plucks, is the one on the left of the picture, and the left hand slides on the right.
  const MID = [372, 800];  // the middle of the figure, round which the leaves swirl
  const BRIM = [368, 659, 82, 10], CROWN = [370, 643, 42, 19]; // the hat: middle, and half width and height
  const FACE = [338, 664, 402, 662, 408, 708, 344, 712];       // the veil hanging from the brim over the face
  const TORSO = [356, 700, 398, 699, 434, 713, 446, 776, 334, 779, 337, 713];
  const LAP = [318, 782, 458, 780, 476, 815, 470, 850, 438, 864, 366, 870, 316, 860, 302, 822];
  const QIN = [197, 778, 537, 772]; // the zither's top edge, end to end
  const PLUCK = [295, 770], STOP = [456, 768]; // the right hand at rest, and the left
  const SOURCE = [318, 776]; // where the rings start: the strings under the plucking hand

  function createScene({ cols, rows, aspect = 2, seed = 1 }) {
    const rand = mulberry32(seed), R = (a, b) => a + (b - a) * rand();
    const lines = rows * 2, px = 2 / aspect, wide = cols * px, N = cols * rows, H = cols * lines;
    const glyph = new Uint8Array(N), ink = new Uint8Array(N), bold = new Uint8Array(N), paint = new Uint8Array(H);

    // The camera, the same for the whole film. On a screen the painting's shape or taller, the
    // painting's height fills it, unless that would show less than NARROW of its width. The wider the
    // screen, the closer the camera comes, until from about 4:3 on it shows BAND around the musician.
    const zoom = smooth(PW / PH, 1.3, wide / lines);
    const k = Math.min(lines / lerp(PH, BAND[1] - BAND[0], zoom), wide / NARROW); // half rows to a pixel of the painting
    const xL = lerp(PW / 2, AIM, zoom) - wide / k / 2, yT = lerp(PH / 2, (BAND[0] + BAND[1]) / 2, zoom) - lines / k / 2;
    const xR = xL + wide / k, yB = yT + lines / k;
    const sx = (x) => ((x - xL) * k) / px, sy = (y) => (y - yT) * k; // a point of the painting on the screen, in columns and half rows
    const wx = (c) => xL + ((c + 0.5) * px) / k, wy = (l) => yT + (l + 0.5) / k; // the painting at the middle of a half cell

    // Visit every half cell whose middle is in a box of the painting.
    const box = (x0, y0, x1, y1, visit) => {
      const c0 = Math.max(0, Math.ceil(sx(x0) - 0.5)), c1 = Math.min(cols - 1, Math.floor(sx(x1) - 0.5));
      const l0 = Math.max(0, Math.ceil(sy(y0) - 0.5)), l1 = Math.min(lines - 1, Math.floor(sy(y1) - 0.5));
      for (let l = l0; l <= l1; l++) { const y = wy(l); for (let c = c0; c <= c1; c++) visit(l * cols + c, wx(c), y, c, l); }
    };
    // Visit every half cell whose middle is inside a polygon of the painting (a flat list of x, y), a line at a time.
    const cuts = [];
    const polygon = (p, visit) => {
      let top = Infinity, foot = -Infinity;
      for (let j = 1; j < p.length; j += 2) { top = Math.min(top, p[j]); foot = Math.max(foot, p[j]); }
      for (let l = Math.max(0, Math.ceil(sy(top) - 0.5)), l1 = Math.min(lines - 1, Math.floor(sy(foot) - 0.5)); l <= l1; l++) {
        const y = wy(l);
        cuts.length = 0;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          if ((p[i + 1] > y) !== (p[j + 1] > y)) cuts.push(p[i] + ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]));
        }
        cuts.sort((a, b) => a - b);
        for (let m = 0; m + 1 < cuts.length; m += 2) {
          for (let c = Math.max(0, Math.ceil(sx(cuts[m]) - 0.5)), c1 = Math.min(cols - 1, Math.floor(sx(cuts[m + 1]) - 0.5)); c <= c1; c++) visit(l * cols + c, wx(c), y, c, l);
        }
      }
    };
    // A rod from a to b, ra and rb thick at its ends: visit gets how far along (0 to 1) and how far to its right (-1 to 1).
    const rod = (xa, ya, xb, yb, ra, rb, visit) => {
      const dx = xb - xa, dy = yb - ya, len2 = dx * dx + dy * dy || 1e-9, r = Math.max(ra, rb, 0.55 / k);
      box(Math.min(xa, xb) - r, Math.min(ya, yb) - r, Math.max(xa, xb) + r, Math.max(ya, yb) + r, (i, x, y, c, l) => {
        const q = clamp01(((x - xa) * dx + (y - ya) * dy) / len2), ox = x - xa - dx * q, oy = y - ya - dy * q, rr = Math.max(lerp(ra, rb, q), 0.55 / k);
        if (ox * ox + oy * oy <= rr * rr) visit(i, q, (ox * dy - oy * dx) / (Math.sqrt(len2) * rr), c, l);
      });
    };
    const put = (c, r, ch, colour, heavy = 0) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const i = r * cols + c;
      glyph[i] = ch; ink[i] = colour; bold[i] = heavy;
    };

    // A line too thin to fill cells, drawn as slashes, bars and dashes, each glyph chosen by where the
    // line crosses its cell (as in plum-blossom.js). In cells: columns across, rows down.
    function thin(c0, r0, c1, r1, colour, heavy, set = put) {
      const dc = c1 - c0, dr = r1 - r0, across = Math.abs(dc), high = Math.abs(dr), rising = dc * dr < 0;
      if (across <= high * 1.3) {
        const lo = Math.min(r0, r1), hi = Math.max(r0, r1);
        for (let r = Math.floor(lo); r < hi; r++) {
          const ya = Math.max(lo, r), yb = Math.min(hi, r + 1), cover = yb - ya;
          if (cover < 0.25) continue;
          const ca = c0 + (dc * (ya - r0)) / dr, cb = c0 + (dc * (yb - r0)) / dr;
          const stub = cover < 0.6 ? ((ya + yb) / 2 - r > 0.5 ? (rising ? COMMA : DOT) : HIGH) : 0;
          set(Math.floor((ca + cb) / 2), r, stub || (Math.floor(ca) === Math.floor(cb) ? BAR : rising ? SLASH : BACK), colour, heavy);
        }
      } else {
        const lo = Math.min(c0, c1), hi = Math.max(c0, c1), slope = high / across;
        const level = (c) => { const y = r0 + (dr * (Math.min(hi, Math.max(lo, c + 0.5)) - c0)) / dc, f = y - Math.floor(y); return Math.floor(y) * 2 + (f < 0.25 ? 0 : f < 0.72 ? 1 : 2); };
        for (let c = Math.floor(lo); c < hi; c++) {
          const xa = Math.max(lo, c), xb = Math.min(hi, c + 1);
          if (xb - xa < 0.35) continue;
          const y = r0 + (dr * ((xa + xb) / 2 - c0)) / dc, r = Math.floor(y), f = y - r;
          if (slope > 0.6) set(c, r, rising ? SLASH : BACK, colour, heavy);
          else if (slope > 0.2) set(c, r, f < 0.36 ? (rising ? HIGH : TICK) : f > 0.64 ? (rising ? COMMA : DOT) : DASH, colour, heavy);
          else {
            const q = level(c), steps = level(c + (rising ? 1 : -1)) < q, lands = level(c + (rising ? -1 : 1)) > q;
            if (q % 2 === 0) set(c, q / 2 - 1, LOW, colour, heavy);
            else set(c, (q - 1) / 2, steps ? (rising ? HIGH : TICK) : lands ? (rising ? COMMA : DOT) : DASH, colour, heavy);
          }
        }
      }
    }
    const line = (x0, y0, x1, y1, colour, heavy = 0, set = put) => thin(sx(x0), sy(y0) / 2, sx(x1), sy(y1) / 2, colour, heavy, set);

    // A bamboo leaf from its base at (x, y) along angle a, `len` long and `half` wide at its widest: a
    // narrow blade, lit along one side, whose point runs on as a stroke of characters. A leaf too small
    // to paint is all stroke.
    function blade(x, y, a, len, half, colour, layer = paint, set = put, tip = true) {
      const ca = Math.cos(a), sa = Math.sin(a), x1 = x + ca * len, y1 = y + sa * len, least = 0.5 / k;
      if (half * k < 0.3) { line(x, y, x1, y1, colour, 0, set); return; }
      const m = Math.max(half, least);
      box(Math.min(x, x1) - m, Math.min(y, y1) - m, Math.max(x, x1) + m, Math.max(y, y1) + m, (i, X, Y) => {
        const dx = X - x, dy = Y - y, p = (dx * ca + dy * sa) / len, q = dy * ca - dx * sa;
        if (p <= 0.02 || p >= 0.86 || Math.abs(q) > Math.max(least, half * Math.sin(Math.PI * (p / 0.86) ** 0.62))) return;
        layer[i] = q * (ca < 0 ? -1 : 1) < 0 ? UP[colour] : colour; // the side toward the sky is a step lighter
      });
      if (tip && len * k > 5) line(x + ca * len * 0.78, y + sa * len * 0.78, x1, y1, UP[colour], 0, set);
    }

    // ---- The forest behind the musician, worked out once: the air, its light and the far stalks; the
    // stalks at the musician's distance; the canopy; and the stalk the musician sits on.
    const base = new Uint8Array(H), baseGlyph = new Uint8Array(N).fill(32), baseInk = new Uint8Array(N);
    // The air is brightest at the musician's height and dimmer under the canopy, with a soft pool of shade
    // behind the musician's body, the zither and the skirt, so that the pale robe stands clear of the light.
    const air = new Float32Array(H), shade = new Float32Array(H);
    for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) {
      const x = wx(c), y = wy(l), glow = Math.exp(-(((x - 350) / 470) ** 2) - ((y - 800) / 520) ** 2);
      shade[i] = Math.exp(-(((x - 370) / 270) ** 2) - ((y - 810) / 170) ** 2);
      air[i] = 0.28 + 0.55 * glow + 0.14 * (noise(x / 170 + 3, y / 230) - 0.5) - 0.2 * (1 - smooth(120, 640, y)) - 0.32 * shade[i];
    }
    for (let x0 = xL - LEAN * yB - R(10, 60); x0 < xR + 40; x0 += R(45, 95)) { // far stalks: flat bands a step darker than the air, lit down the left
      const w = R(7, 16);
      box(x0 - w + LEAN * yT, yT, x0 + w + LEAN * yB, yB, (i, x, y) => {
        const u = (x - x0 - LEAN * y) / w;
        if (u >= -1 && u <= 1) air[i] += u < -0.5 ? 0.12 : -0.12;
      });
    }
    // The air in flat steps, not dithered: the painting is broad shapes of light and shade.
    for (let i = 0; i < H; i++) base[i] = LIGHT + Math.max(0, Math.min(8, Math.floor(air[i] * 9 + 0.15)));

    // Beams of sun from the upper left, broad and flat, one of them falling behind the musician. Each
    // half cell keeps how strongly the strongest beam on it lies there, and which beam that is, so that
    // the beams can flicker as the leaves above them move.
    const beam = new Uint8Array(H), beamOf = new Uint8Array(H), beams = [{ x0: 36, w: 75, k: 1, phase: 0 }];
    for (let x0 = xL - SUN * yB - R(60, 160); x0 < xR - SUN * yT + 60; x0 += R(150, 260)) if (Math.abs(x0 - 36) > 110) beams.push({ x0, w: R(25, 60), k: R(0.4, 0.85), phase: R(0, 50) });
    beams.forEach((b, n) => box(b.x0 - b.w + SUN * yT, yT, b.x0 + b.w + SUN * yB, yB, (i, x, y) => {
      const d = Math.abs(x - b.x0 - SUN * y) / b.w, v = Math.round(255 * b.k * smooth(0, 0.45, 1 - d) * smooth(-150, 380, y) * (1 - 0.6 * shade[i]));
      if (v > beam[i]) { beam[i] = v; beamOf[i] = n; }
    }));

    // Stalks at the musician's distance: a lit edge on the left, a shaded one on the right, and a pale
    // ring with a dark line under it at every node. `tones` are the lit edge, body, shaded edge, ring
    // and the line under it. One character a row down the lit side, and a mark across each node.
    function stalk(x0, w, tones, gap) {
      const phase = R(0, gap);
      box(x0 - w + LEAN * yT, yT, x0 + w + LEAN * yB, yB, (i, x, y) => {
        const u = (x - x0 - LEAN * y) / w, node = (((y + phase) % gap) + gap) % gap;
        if (u < -1 || u > 1) return;
        base[i] = node < 4 ? tones[3] : node < 9 ? tones[4] : u < -0.5 ? tones[0] : u > 0.5 ? tones[2] : tones[1];
        if (tones[0] < GREEN + 7) beam[i] >>= 1; // light falls less on the dark ones
      });
      if (w * k < px * 1.5) return;
      for (let r = 0; r < rows; r++) {
        const ya = wy(r * 2) - 0.5 / k, yb = ya + 2 / k, ca = sx(x0 + LEAN * ya - w * 0.55), cb = sx(x0 + LEAN * yb - w * 0.55);
        const node = (((ya + 1 / k + phase) % gap) + gap) % gap, c = Math.floor((ca + cb) / 2);
        if (c < 0 || c >= cols) continue;
        const i = r * cols + c;
        if (node < 9 + 1 / k) { baseGlyph[i] = EQUAL; baseInk[i] = tones[3]; }
        else { baseGlyph[i] = Math.floor(ca) === Math.floor(cb) ? BAR : BACK; baseInk[i] = tones[0] + 1; }
      }
    }
    // Their tones: green, dark, and pale in the sun.
    const TONES = [[GREEN + 11, GREEN + 8, GREEN + 6, GREEN + 12, GREEN + 4], [GREEN + 6, GREEN + 3, GREEN + 2, GREEN + 7, GREEN + 1], [LIGHT + 10, LIGHT + 8, LIGHT + 6, LIGHT + 11, LIGHT + 5]];
    // Traced from the painting: x at the top, half width, tone. The one that passes behind the plucking hand is green,
    // not pale, so the hand stands out against it and its foot below the skirt is not taken for part of the musician.
    const mids = [[-60, 20, 0], [125, 15, 0], [385, 26, 1], [600, 18, 0], [690, 30, 0]];
    for (let x0 = -170 - R(0, 80); x0 > xL - LEAN * yB - 60; x0 -= R(150, 260)) mids.push([x0, R(13, 26), rand() < 0.4 ? 2 : 0]);
    for (let x0 = 840 + R(0, 80); x0 < xR + 60; x0 += R(150, 260)) mids.push([x0, R(13, 26), rand() < 0.3 ? 1 : 0]);
    for (const [x0, w, tone] of mids) stalk(x0, w, TONES[tone], R(150, 220));

    // The canopy behind: leaves too far to stir, sunlit at the upper left and dark at the upper right.
    const shady = (x) => smooth(430, 560, x) * (1 - smooth(860, 980, x)); // 1 in the dark mass at the right
    const farLeaves = Math.round(((xR - xL) * Math.max(0, Math.min(yB, 700) - Math.max(yT, -100))) / 1500);
    for (let j = 0; j < farLeaves; j++) {
      const x = R(xL - 40, xR + 40), y = R(Math.max(yT, -100) - 40, canopy(x) + 30) - 40 * rand() ** 2;
      if (y > canopy(x) + 20) continue;
      const dark = rand() < shady(x) * 0.9, len = R(30, 62);
      const colour = dark ? GREEN + 1 + ((rand() * 4) | 0) : rand() < 0.25 ? LIME + ((rand() * 2) | 0) : GREEN + 5 + ((rand() * 7) | 0);
      blade(x, y, Math.PI / 2 + 0.2 + R(-1.1, 1.1), len, len * 0.085, colour, base, (c, r, ch, colour) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { baseGlyph[r * cols + c] = ch; baseInk[r * cols + c] = colour; } });
    }

    // The leaning stalk: dark, its upper side catching the sun, a node every so often.
    {
      const gap = 190, phase = R(0, gap);
      for (let c = 0; c < cols; c++) {
        const x = wx(c), mid = perch(x), half = girth(x), node = (((x + phase) % gap) + gap) % gap;
        for (let l = Math.max(0, Math.ceil(sy(mid - half) - 0.5)), l1 = Math.min(lines - 1, Math.floor(sy(mid + half) - 0.5)); l <= l1; l++) {
          const v = (wy(l) - mid) / half, i = l * cols + c; // -1 at its top edge, 1 at its underside
          base[i] = node < 5 ? (v < -0.3 ? GREEN + 10 : GREEN + 5) : v < -0.72 ? GREEN + 9 : v < -0.35 ? GREEN + 5 : v < 0.55 ? GREEN + 2 : GREEN + 1;
          beam[i] = 0;
        }
      }
      for (let x = xL; x < xR; x += 40) line(x, perch(x) - girth(x) * 0.8, x + 40, perch(x + 40) - girth(x + 40) * 0.8, GREEN + 11, 0, (c, r, ch, colour) => {
        if (c >= 0 && c < cols && r >= 0 && r < rows) { baseGlyph[r * cols + c] = ch; baseInk[r * cols + c] = colour; }
      });
    }

    // ---- The leaves that stir: sprays along the lower edge of the canopy, where they hang in view,
    // each a fan of leaves from one twig. The breeze from the right streams them to the left; each sways
    // at its own pace, and shakes as each ring of light passes it.
    const rings = RINGS.map((g) => ({ ...g, t0: g.s / SPEED }));
    const arrive = (g, d) => g.t0 + g.life * (1 - Math.sqrt(Math.max(0, 1 - d / g.reach))); // when a ring reaches d pixels out (or fades, if it never does)
    const struck = (t) => rings.some((g) => t >= g.t0 && t < g.t0 + FLASH); // a note has just sounded
    const sprays = [];
    for (let x = xL - 30; x < xR + 30; x += R(45, 85)) {
      const low = canopy(x), y = R(low - 140, low - 10);
      if (y < yT - 120 || y > yB) continue;
      const dark = rand() < shady(x), n = 4 + ((rand() * 3) | 0), leaves = [];
      for (let j = 0; j < n; j++) {
        const len = R(55, 100);
        leaves.push({ a: Math.PI / 2 + 0.25 + ((j - (n - 1) / 2) / n) * 2 + R(-0.2, 0.2), len, half: len * 0.085, colour: dark ? GREEN + 1 + ((rand() * 3) | 0) : rand() < 0.35 ? LIME : GREEN + 8 + ((rand() * 4) | 0) });
      }
      const d = Math.hypot(x - SOURCE[0], y - SOURCE[1]);
      sprays.push({ x, y, leaves, phase: R(0, 6.28), rate: R(1.4, 2.4), d, hits: rings.map((g) => (d < g.reach ? arrive(g, d) : Infinity)) });
    }
    const shaken = (sp, t) => { // how far a ring has set a spray shaking, in radians
      let a = 0;
      sp.hits.forEach((th, n) => { const e = t - th; if (e > 0 && e < 1.2) a += (n < 4 ? 0.24 : 0.34) * (1 - sp.d / rings[n].reach) ** 0.5 * Math.exp(-e / 0.3) * Math.sin(e * 34); });
      return a;
    };

    // ---- Loose leaves. A few hang in the air from the first frame and drift down, rocking from side to
    // side, the breeze carrying them left; when one leaves the bottom another comes in at the top. They are
    // few, so that the leaves the rings shake loose are seen to be theirs: each ring shakes three or four
    // from the sprays it reaches, as it reaches them. All on screen time.
    const FALL = 95, DRIFT = 30, TOP = yT - 80, CYCLE = yB - yT + 160; // pixels a second down and to the left; where a lane starts, and its length
    const lanes = [];
    for (let j = 0, n = Math.max(2, Math.round((3 * (xR - xL)) / PW)); j < n; j++) {
      lanes.push({ lane: j, x: R(xL, xR + 100), y: R(TOP, TOP + CYCLE), len: R(38, 60), rock: R(14, 26), rate: R(1.8, 2.8), phase: R(0, 6.28), a0: R(0.6, 2.4), colour: rand() < 0.4 ? LIME + 1 : GREEN + 9 + ((rand() * 3) | 0), front: rand() < 0.5 });
    }
    const shed = [];
    rings.forEach((g, n) => {
      if (n >= 4) return;
      const near = sprays.filter((sp) => sp.y > yT - 20 && sp.x > xL && sp.x < xR && sp.d < g.reach * 0.85).sort((a, b) => a.d - b.d).slice(0, 6); // the nearest in view, that the ring plainly reaches
      for (let j = 0, m = 3 + (rand() < 0.5 ? 1 : 0); j < m && near.length; j++) {
        const sp = near[(rand() * near.length) | 0], f = sp.leaves[j % sp.leaves.length]; // a different leaf each time, even from the same spray
        const x = sp.x + Math.cos(f.a) * f.len * 0.5, y = sp.y + Math.sin(f.a) * f.len * 0.5, out = Math.hypot(x - SOURCE[0], y - SOURCE[1]) || 1;
        shed.push({ t0: arrive(g, sp.d), x, y, ux: (x - SOURCE[0]) / out, uy: (y - SOURCE[1]) / out, a0: f.a, len: f.len * 0.8, rock: R(14, 26), rate: R(1.8, 2.8), phase: R(0, 6.28), colour: GREEN + 9 + ((rand() * 3) | 0), front: rand() < 0.4 });
      }
    });
    // Where a leaf the ring knocked loose is `age` seconds later, and its angle: flung a little way on, away from the
    // zither, and dropping at once, so that it plainly leaves its spray. It is a lit green, the light still on it.
    const flutter = (f, age, out) => {
      const ease = age - 0.15 * (1 - Math.exp(-age / 0.15)), push = 45 * (1 - Math.exp(-age / 0.25));
      out[0] = f.ux * push - DRIFT * ease + f.rock * Math.sin(age * f.rate + f.phase) * Math.min(1, age * 1.5);
      out[1] = f.uy * push + FALL * ease + 0.3 * f.rock * Math.sin(2 * (age * f.rate + f.phase)) * Math.min(1, age * 1.5);
      out[2] = 0.5 * Math.cos(age * f.rate + f.phase);
    };

    // ---- The swirl: some thirty leaves shaken loose from the sprays round the musician by the sweep,
    // carried up round the figure in a loose spiral that slows after the strum and lets them fall.
    const swirl = [];
    {
      const round = sprays.filter((sp) => Math.abs(sp.x - MID[0]) < 420).sort((a, b) => a.d - b.d).slice(0, 14);
      for (let j = 0; j < 30; j++) {
        const sp = round[j % Math.max(1, round.length)], f = sp ? sp.leaves[(rand() * sp.leaves.length) | 0] : null;
        swirl.push({
          x0: sp ? sp.x + Math.cos(f.a) * f.len * 0.5 : R(xL, xR), y0: sp ? sp.y + Math.sin(f.a) * f.len * 0.5 : yT,
          orbit: R(120, 250), height: R(-60, 90), lift: R(150, 260), phase: R(0, 6.28), turn: R(4.5, 7), spin: R(6, 11) * (rand() < 0.5 ? -1 : 1),
          len: R(42, 68), colour: f ? f.colour : GREEN + 10, late: R(0, 0.15),
        });
      }
    }
    const where = [0, 0, 0];
    const spiral = (f, t, s) => { // a swirling leaf's place at story time s: x, y, and how far in front of the figure (-1 to 1)
      const tau = s - T.strum - f.late, past = Math.max(0, s - T.flat);
      const turned = f.phase + f.turn * (Math.min(tau, T.flat - T.strum - f.late) + 0.9 * (1 - Math.exp(-past / 0.9)));
      const g = smooth(0, 0.35, tau), fallen = Math.max(0, t - (T.flat + 0.7) / SPEED);
      const y = MID[1] + f.height - f.lift * smooth(0, 1.1, tau) + 0.22 * f.orbit * Math.sin(turned) + FALL * 0.8 * fallen * fallen;
      where[0] = lerp(f.x0, MID[0] + f.orbit * Math.cos(turned) - DRIFT * fallen, g);
      where[1] = lerp(f.y0, y, g);
      where[2] = Math.sin(turned);
    };

    // ---- The musician. What never moves is drawn once: the hat, the veil over the face, the robe and
    // the lap. The veil's long tail, the hair, the sleeves, the skirt, the zither and the hands are drawn
    // each frame.
    const fig = new Uint8Array(H), figGlyph = new Uint8Array(N).fill(32), figInk = new Uint8Array(N);
    const figSet = (c, r, ch, colour) => { if (c >= 0 && c < cols && r >= 0 && r < rows) { figGlyph[r * cols + c] = ch; figInk[r * cols + c] = colour; } };
    polygon(TORSO, (i, x, y) => {
      // the collar is a faint, fine V, so that on a small screen it never thickens into something like a chin under the veil
      const v = (y - 700) / 78, collar = Math.abs(x - lerp(362, 381, clamp01((y - 701) / 41))) < 0.55 / k || Math.abs(x - lerp(396, 381, clamp01((y - 700) / 42))) < 0.55 / k;
      fig[i] = collar && y < 743 ? LIGHT + 7 : x < 352 + v * 6 ? LIGHT + 10 : x > 410 - v * 4 ? LIGHT + 6 : LIGHT + 9;
    });
    polygon(LAP, (i, x, y) => { fig[i] = y > 846 || x > 440 ? LIGHT + 6 : x < 332 ? LIGHT + 10 : LIGHT + 9; }); // lit from the upper left, yellow-green in its shadows
    for (const [x0, y0, x1, y1] of [[350, 790, 330, 852], [400, 792, 392, 862], [445, 800, 462, 846]]) line(x0, y0, x1, y1, LIGHT + 5, 0, figSet); // folds of the robe over the lap
    for (const [x0, y0, x1, y1] of [[350, 716, 343, 770], [425, 718, 437, 772]]) line(x0, y0, x1, y1, LIGHT + 6, 0, figSet);
    {
      const [cx, cy, rx, ry] = CROWN; // the crown: a ruffled dome, lit from the upper left
      box(cx - rx * 1.2, cy - ry * 1.4, cx + rx * 1.2, cy + ry, (i, x, y) => {
        const u = (x - cx) / rx, v = (y - cy) / ry, a = Math.atan2(v, u), e = Math.hypot(u, v) / (1 + (v < 0 ? 0.13 * Math.cos(9 * a) : 0));
        if (e > 1 || v > 0.6) return;
        fig[i] = e > 0.8 && v < 0 ? LIGHT + 6 : u - v * 0.5 < -0.2 ? LIGHT + 5 : u > 0.45 ? LIGHT + 2 : LIGHT + 3;
      });
      for (let j = -3; j <= 3; j++) line(cx + j * rx * 0.24, cy - ry * 0.75, cx + j * rx * 0.3, cy + ry * 0.35, LIGHT + 1, 0, figSet); // the gathers of the ruffle
    }
    polygon(FACE, (i, x, y) => { fig[i] = y < 671 ? LIGHT + 6 : x > 394 ? LIGHT + 8 : LIGHT + 10; }); // pale cloth, shaded under the brim: nothing of the face shows
    for (const [x0, y0, x1, y1] of [[358, 676, 354, 708], [382, 675, 388, 709]]) line(x0, y0, x1, y1, LIGHT + 6, 0, figSet); // where it hangs in folds
    {
      const [cx, cy, rx, ry] = BRIM; // the brim, nearly edge on: pale above, shadowed beneath
      box(cx - rx, cy - ry, cx + rx, cy + ry, (i, x, y) => {
        const u = (x - cx) / rx, v = (y - cy) / ry;
        if (u * u + v * v <= 1) fig[i] = v < -0.1 ? LIGHT + 9 : LIGHT + 4;
      });
    }
    const held = new Uint8Array(H); // what the musician covers this frame (1, or 2 for the hair): the rings' light passes behind the figure

    // The veil's long tail, the hair and a sleeve all stream left from where they are held, along
    // a spine whose ripples run out to the free end. `spine` is a list of points; a ripple `amp` pixels
    // high at the free end travels along it at `rate` (screen time).
    const ripple = (spine, amp, rate, t, phase, out) => {
      const n = spine.length / 2;
      for (let j = 0; j < n; j++) {
        const u = j / (n - 1), wave = amp * u ** 1.3 * Math.sin(u * 7.5 - t * rate + phase) + 0.4 * amp * u * Math.sin(u * 13 - t * rate * 1.7 + phase * 2);
        out[j * 2] = spine[j * 2] + wave * 0.25;
        out[j * 2 + 1] = spine[j * 2 + 1] + wave;
      }
      return out;
    };
    // The veil's tail, from the hat out to the left: its spine, and how wide it is there.
    const VEIL = [], VEIL_W = [];
    for (let j = 0; j <= 16; j++) {
      const u = j / 16;
      VEIL.push(lerp(436, 150, u), 640 - 6 * Math.sin(Math.PI * u));
      VEIL_W.push(lerp(18, 54, smooth(0, 0.7, u)) * Math.sqrt(Math.max(0, 1 - smooth(0.78, 1.02, u) ** 2)) + 2);
    }
    const veilNow = new Float32Array(VEIL.length), veilPoly = new Float32Array(VEIL.length * 2);
    // The hair: long dark locks from beneath the veil, parting as they stream out to the left, traced from the
    // painting. Each is a curve (a cubic) from its root under the veil to its free end, how thick it is at the root,
    // and where its ripple is, so that the locks ripple a little out of step.
    const LOCKS = [
      [352, 684, 280, 690, 228, 716, 236, 692, 3.5, 0],   // the upper lock, its end hooking up
      [350, 694, 290, 700, 230, 722, 174, 716, 3, 0.6],   // the longest and finest
      [350, 701, 300, 722, 250, 742, 204, 736, 7, 1.2],   // the main mass, the heaviest
      [348, 707, 310, 730, 270, 746, 244, 742, 3.5, 1.8], // a short one below it
    ];
    const FORKS = [[1, 12, -20, 9], [2, 13, -16, -7]]; // finer strands parting from a lock near its end: which lock, from which of its points, and how far
    const SEGS = 15, lockAt = new Float32Array(SEGS * 2 + 2), lockNow = new Float32Array(SEGS * 2 + 2);
    const lock = ([x0, y0, x1, y1, x2, y2, x3, y3, , phase], t) => { // a lock's spine now, rippling in the breeze
      for (let j = 0; j <= SEGS; j++) {
        const u = j / SEGS, v = 1 - u, a = v * v * v, b = 3 * u * v * v, c = 3 * u * u * v, d = u * u * u;
        lockAt[j * 2] = a * x0 + b * x1 + c * x2 + d * x3;
        lockAt[j * 2 + 1] = a * y0 + b * y1 + c * y2 + d * y3;
      }
      return ripple(lockAt, 7, 4.4, t, phase, lockNow);
    };
    const wavy = (c, r, ch, colour) => put(c, r, ch === DASH || ch === LOW ? WAVE : ch, colour); // hair runs in waves, not straight lines
    const SLEEVE = [], SLEEVE_W = []; // the right sleeve, streaming left from the forearm and lifting in the breeze, clear of the zither
    for (let j = 0; j <= 10; j++) { const u = j / 10; SLEEVE.push(lerp(316, 126, u), 758 - 32 * u + 6 * u * u); SLEEVE_W.push(lerp(15, 5, u ** 0.8)); }
    const sleeveNow = new Float32Array(SLEEVE.length), sleevePoly = new Float32Array(SLEEVE.length * 2);
    // The skirt: one sheet of cloth falling from under the knees over the near side of the stalk and drifting
    // to the lower left, its hem drawn out on the left into a long tail like a ribbon. Its edge, point by point,
    // with how freely the breeze moves each (0 where the lap holds it, 1 at the tips). It ends above the
    // bottom of a landscape screen, so that it is seen whole, as the robe of the one sitting on the stalk.
    const SKIRT = [
      306, 828, 0, 290, 850, 0.1, 262, 872, 0.3, 216, 894, 0.55, 158, 908, 1, // down the left edge and out along the tail
      212, 902, 0.7, 244, 906, 0.6, 226, 936, 1,                             // under the tail, down to the lowest point of the hem
      284, 924, 0.7, 352, 918, 0.55, 414, 906, 0.4, 452, 896, 0.25, 472, 862, 0, // the hem rising to the right, and up under the lap
    ];
    const FOLDS = [[318, 862, 4], [366, 868, 7], [420, 866, 9]]; // its folds: from the lap down to a point of the hem
    const skirtNow = new Float32Array((SKIRT.length / 3) * 2);
    const band = (spine, widths, poly) => { // a polygon round a spine, given its half width at each point
      const n = spine.length / 2;
      for (let j = 0; j < n; j++) {
        const a = j ? j - 1 : 0, b = j < n - 1 ? j + 1 : n - 1, dx = spine[b * 2] - spine[a * 2], dy = spine[b * 2 + 1] - spine[a * 2 + 1], d = Math.hypot(dx, dy) || 1, w = widths(j);
        poly[j * 2] = spine[j * 2] - (dy / d) * w; poly[j * 2 + 1] = spine[j * 2 + 1] + (dx / d) * w;
        poly[(2 * n - 1 - j) * 2] = spine[j * 2] + (dy / d) * w; poly[(2 * n - 1 - j) * 2 + 1] = spine[j * 2 + 1] - (dx / d) * w;
      }
      return poly;
    };

    // The hands. The right plucks: it sinks onto a string and hooks it a moment before the note, flicks up off
    // the board on the note, high enough to see from across a room, and comes back down. The left slides a
    // short way along the strings with each note, back and forth. In the sweep the right hand lifts, crosses
    // all the strings, and both hands come to lie flat.
    const FLICK = 15; // how high the right hand springs off the strings on a note, in pixels of the painting
    const hands = (t, s) => {
      let rx = PLUCK[0], ry = PLUCK[1], pose = 0, lx = STOP[0]; // pose: 0 resting, 1 hooked, 2 flicked, 3 flat
      T.plucks.forEach((p, n) => {
        const e = t - p / SPEED;
        if (e > -0.18 && e < 0) { pose = 1; ry += 3; }
        else if (e >= 0 && e < 0.12) { pose = 2; ry -= FLICK; rx += 4; }
        else if (e >= 0.12 && e < 0.36) { const back = 1 - smooth(0.12, 0.36, e); ry -= FLICK * back; rx += 4 * back; }
        if (e > 0) lx = STOP[0] - 18 * (n % 2 === 0 ? smooth(0, 0.35, e) : 1 - smooth(0, 0.35, e));
      });
      if (s > T.sweep) {
        const up = smooth(T.sweep, T.sweep + 0.3, s) - smooth(T.strum - 0.05, T.strum + 0.1, s), across = smooth(T.strum - 0.12, T.strum + 0.12, s);
        rx += 48 * across * (1 - smooth(T.strum + 0.25, T.flat, s)); ry -= 20 * up - 4 * across * (1 - smooth(T.strum + 0.25, T.flat, s));
        pose = s < T.flat - 0.1 ? (up > 0.5 ? 2 : 0) : 3;
        lx = STOP[0];
      }
      return { rx, ry, pose, lx };
    };

    // ---- The near leaves and stalks, out of focus, close to the camera: big dark shapes with soft edges,
    // laid over the picture like shadows, at the left edge, the bottom corners and the top right. They are
    // placed on the screen, not in the painting, so they frame the shot whatever its shape.
    const U = Math.min(lines, wide * 1.15); // their size, in half rows
    const near = [
      { kind: 1, x: wide * 0.02 - LEAN * lines * 0.5, y: 0, w: U * 0.055 }, // a stalk at the left edge
      { x: -U * 0.05, y: lines * 0.42, a: -0.35, len: U * 0.5, half: U * 0.05 },
      { x: -U * 0.04, y: lines * 0.62, a: 0.2, len: U * 0.42, half: U * 0.045 },
      { x: -U * 0.02, y: lines + U * 0.05, a: -0.75, len: U * 0.55, half: U * 0.06 },
      { x: wide * 0.18, y: lines + U * 0.08, a: -1.25, len: U * 0.4, half: U * 0.05 },
      { x: wide + U * 0.06, y: lines - U * 0.28, a: Math.PI - 0.3, len: U * 0.8, half: U * 0.06 },
      { x: wide + U * 0.03, y: lines + U * 0.04, a: Math.PI + 0.55, len: U * 0.5, half: U * 0.055 },
      { x: wide - U * 0.08, y: -U * 0.06, a: 2.05, len: U * 0.5, half: U * 0.05 },
      { x: wide + U * 0.02, y: U * 0.05, a: 2.6, len: U * 0.55, half: U * 0.055 },
    ].map((f) => ({ ...f, phase: R(0, 6.28), rate: R(0.9, 1.5) }));

    // ---- The handover. The breeze freshens from the right: a front crosses the screen to the left with
    // a flurry of leaves, and behind it the picture is gone, the musician and the veil with the rest.
    const GO = T.breeze, CROSS = 1.05; // when the front comes in at the right, and how long it takes to cross (story seconds): it is gone by 4.93 s
    const front = (s) => lerp(1.07, -0.07, (s - GO) / CROSS); // where it is, as a fraction of the screen's width: from just past the ragged right edge to just past the left
    const taken = new Float32Array(H); // where the front takes each half cell: ragged, so no straight edge is left
    for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) taken[i] = c / cols - 0.08 * (noise(c / 7, l / 5 + 11) - 0.5) - 0.05 * (noise(c / 2.2, l / 1.8 + 31) - 0.5);
    const flurry = [];
    for (let j = 0, n = Math.round(24 + (xR - xL) / 30); j < n; j++) {
      flurry.push({ off: R(-0.35, 0.12), y: R(yT, yB), rise: R(-160, 60), spin: R(5, 11) * (rand() < 0.5 ? -1 : 1), len: R(45, 80), phase: R(0, 6.28), colour: rand() < 0.3 ? LIME + ((rand() * 3) | 0) : GREEN + 3 + ((rand() * 10) | 0) });
    }

    // ---- Drawing, back to front.
    const dap = new Float32Array(beams.length * lines);
    function drawForest(t) { // the forest; each beam is a flat band of light, a core and a rim, whose edges breathe as the leaves above it move
      for (let b = 0; b < beams.length; b++) for (let l = 0; l < lines; l++) dap[b * lines + l] = (0.74 + 0.26 * noise(t * 1.1 + beams[b].phase, (l / k) * 0.012 - t * 0.6 + b * 7.3)) / 255;
      for (let l = 0, i = 0; l < lines; l++) {
        for (let c = 0; c < cols; c++, i++) {
          const v = beam[i] * dap[beamOf[i] * lines + l];
          paint[i] = v > 0.6 ? GLOW[1][base[i]] : v > 0.3 ? GLOW[0][base[i]] : base[i];
        }
      }
      glyph.set(baseGlyph); ink.set(baseInk);
    }

    function drawSprays(t) {
      for (const sp of sprays) {
        const sway = 0.045 * Math.sin(t * sp.rate + sp.phase) + 0.025 * Math.sin(t * sp.rate * 2.3 + sp.phase * 2) + shaken(sp, t);
        for (const f of sp.leaves) blade(sp.x, sp.y, f.a + sway * (0.7 + 0.3 * Math.sin(f.a * 5)), f.len, f.half, f.colour);
      }
    }

    const fly = [0, 0, 0];
    function drawLoose(t, s, front) {
      for (const f of lanes) { // drifting down from the first frame, a new one at the top when one leaves the bottom
        if (f.front !== front) continue;
        const went = f.y - TOP + FALL * t, lap = Math.floor(went / CYCLE), age = (went - lap * CYCLE) / FALL;
        const x0 = lap ? xL + hash(f.lane * 31 + seed, lap) * (xR - xL + 150) : f.x;
        leafAt(x0 - DRIFT * age + f.rock * Math.sin(age * f.rate + f.phase), TOP + age * FALL, f.a0 + 0.5 * Math.cos(age * f.rate + f.phase), f.len, f.colour);
      }
      for (const f of shed) {
        if (f.front !== front || t <= f.t0) continue;
        flutter(f, t - f.t0, fly);
        leafAt(f.x + fly[0], f.y + fly[1], f.a0 + fly[2] * Math.min(1, (t - f.t0) * 2), f.len, f.colour);
      }
      if (s > T.strum) for (const f of swirl) {
        spiral(f, t, s);
        if ((where[2] > 0) !== front) continue;
        const a = f.phase + f.spin * Math.max(0, s - T.strum) * (s < T.flat ? 1 : 0.6), len = f.len * (0.5 + 0.5 * Math.abs(Math.cos(a * 0.5)));
        leafAt(where[0], where[1], a, len, f.colour);
      }
    }
    const leafAt = (x, y, a, len, colour) => blade(x - (Math.cos(a) * len) / 2, y - (Math.sin(a) * len) / 2, a, len, len * 0.09, colour);

    function drawMusician(t, s) {
      held.fill(0);
      const hold = (colour) => (i) => { paint[i] = colour; held[i] = 1; };
      // the veil's tail, sheer, behind the hat: it lightens what is behind it, and hides its characters
      ripple(VEIL, 9, 3.2, t, 0, veilNow);
      band(veilNow, (j) => VEIL_W[j], veilPoly);
      polygon(veilPoly, (i, x, y, c, l) => { paint[i] = SHEER[paint[i]]; glyph[(l >> 1) * cols + c] = 32; });
      // the skirt, over the stalk, its hem and tail fluttering to the lower left: lit on the side toward the
      // sun, in shadow on the other, in bands that run the way the cloth falls
      for (let j = 0; j < SKIRT.length / 3; j++) {
        const w = SKIRT[j * 3 + 2], a = t * 2.6 - j * 0.8;
        skirtNow[j * 2] = SKIRT[j * 3] - w * (5 + 5 * Math.sin(a));
        skirtNow[j * 2 + 1] = SKIRT[j * 3 + 1] + w * 4 * Math.sin(a + 1.3);
      }
      polygon(skirtNow, (i, x, y) => { const d = x + 1.7 * (y - 860); paint[i] = d < 300 ? LIGHT + 10 : d > 440 ? LIGHT + 7 : LIGHT + 9; held[i] = 1; });
      // what never moves: the hat, the veil over the face, the robe and the lap
      for (let i = 0; i < H; i++) if (fig[i]) { paint[i] = fig[i]; held[i] = 1; }
      // the right sleeve, wide, hanging from the forearm, and streaming left beyond it as sheer as the veil, so that
      // it is not taken for a second board above the zither
      rod(342, 716, 305, 762, 15, 12, (i, q, side) => { paint[i] = side < -0.3 ? LIGHT + 10 : LIGHT + 8; held[i] = 1; });
      polygon([326, 742, 312, 760, 296, 792, 262, 806, 276, 778, 300, 750], hold(LIGHT + 7));
      ripple(SLEEVE, 7, 3.6, t, 1.3, sleeveNow);
      band(sleeveNow, (j) => SLEEVE_W[j], sleevePoly);
      polygon(sleevePoly, (i, x, y, c, l) => { if (!held[i]) { paint[i] = SHEER[paint[i]]; glyph[(l >> 1) * cols + c] = 32; } });
      // the hair, over the shoulder and the sleeve: each lock tapers to a single strand, a sheen along the upper side
      // of its thick part, and nothing of it over the veil that hides the face. Its last stretch is left to the strokes below.
      for (const L of LOCKS) {
        lock(L, t);
        for (let j = 0; j < SEGS - 1; j++) {
          const ra = L[8] * (1 - (j / SEGS) ** 1.6), rb = L[8] * (1 - ((j + 1) / SEGS) ** 1.6);
          rod(lockNow[j * 2], lockNow[j * 2 + 1], lockNow[j * 2 + 2], lockNow[j * 2 + 3], ra, rb, (i, q, side, c, l) => {
            const y = wy(l);
            if (y < 712 && wx(c) > lerp(338, 344, (y - 664) / 48)) return;
            paint[i] = side < -0.45 && lerp(ra, rb, q) * k > 0.8 ? GREEN + 4 : GREEN + 1;
            held[i] = 2;
          });
        }
      }
      // the left arm and its sleeve
      rod(430, 716, 470, 742, 14, 12, (i, q, side) => { paint[i] = side > 0.3 ? LIGHT + 7 : LIGHT + 9; held[i] = 1; });
      rod(470, 742, 462, 762, 12, 10, hold(LIGHT + 8));
      const flap = 4 * Math.sin(t * 2.6 + 0.8);
      polygon([450, 732, 494, 742, 504 + flap * 0.3, 792, 484 + flap, 806, 466, 778], hold(LIGHT + 7));
      // the zither: a long, flat board of pale gold, cream along its lit edge and deep olive down its near side, so
      // that it stands out from the robe it lies on; on each note it lights up for a moment
      const [x0, y0, x1, y1] = QIN, face = 9, side = 7, flash = struck(t), gold = flash ? LIME + 2 : LIME;
      polygon([x0, y0, x1, y1, x1, y1 + face, x0, y0 + face], (i, x, y) => { paint[i] = y < lerp(y0, y1, (x - x0) / (x1 - x0)) + 2.5 ? LIGHT + 10 : gold; held[i] = 1; });
      polygon([x0, y0 + face, x1, y1 + face, x1 - 2, y1 + face + side, x0 + 2, y0 + face + side], hold(LIGHT + 1));
      polygon([x1 - 9, y1 - 7, x1 + 3, y1 - 7, x1 + 4, y1 + 4, x1 - 9, y1 + 4], hold(LIGHT + 1));
      // the hands, cream, each with a dark underside away from the sun, so that it stands clear of the board, the sleeve
      // and the robe, and its shadow on the board where it rests, which stays there when the right hand springs up
      const { rx, ry, pose, lx } = hands(t, s), flat = pose === 3, drop = 0.9 / k, edge = 0.7 / k;
      const hand = (x, y, rest) => {
        const reach = flat ? 14 : 10, r = flat ? 6 : 7.5; // larger than in the painting, so they read at a few cells across
        rod(x - reach + 2, rest + drop, x + reach + 2, rest + drop, r, r, hold(LIGHT + 2));
        rod(x - reach + edge, y + edge, x + reach + edge, y + edge, r + edge * 0.6, r + edge * 0.6, hold(LIGHT));
        rod(x - reach, y, x + reach, y, r, r, (i, q, side) => { paint[i] = side < 0.2 ? LIGHT + 11 : LIGHT + 9; held[i] = 1; });
      };
      const low = flat ? 2 : 0;
      hand(lx, STOP[1] + low, STOP[1] + low);
      hand(rx, ry + low, PLUCK[1] + low);
      // a dark edge round the pale figure, heavier on the side away from the sun, so it stands clear of the bright air;
      // the hair is dark already, and an edge would only thicken its strands
      for (let l = 0, i = 0; l < lines; l++) for (let c = 0; c < cols; c++, i++) {
        if (held[i]) continue;
        if ((c > 0 && held[i - 1] === 1) || (l > 0 && held[i - cols] === 1)) paint[i] = DUSK[2][paint[i]];
        else if ((c < cols - 1 && held[i + 1] === 1) || (l < lines - 1 && held[i + cols] === 1)) paint[i] = DUSK[1][paint[i]];
      }
      // nothing of the forest shows through the figure; then the figure's own characters
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) if (held[r * 2 * cols + c] || held[(r * 2 + 1) * cols + c]) glyph[i] = 32;
      for (let i = 0; i < N; i++) if (figGlyph[i] !== 32) { glyph[i] = figGlyph[i]; ink[i] = figInk[i]; }
      for (const [x, y, j] of FOLDS) line(x, y, lerp(x, skirtNow[j * 2], 0.85), lerp(y, skirtNow[j * 2 + 1], 0.85), LIGHT + 5);
      // the veil's upper edge catching the sun, and its shaded lower edge
      for (let j = 4; j < 16; j += 3) line(veilNow[j * 2], veilNow[j * 2 + 1] - VEIL_W[j] * 0.95, veilNow[j * 2 + 6], veilNow[j * 2 + 7] - VEIL_W[j + 3] * 0.95, LIGHT + 11);
      for (let j = 6; j < 15; j += 4) line(veilNow[j * 2], veilNow[j * 2 + 1] + VEIL_W[j] * 0.9, veilNow[j * 2 + 4], veilNow[j * 2 + 5] + VEIL_W[j + 2] * 0.9, LIGHT + 4);
      // the ends of the locks, and the finer strands parting from them, too fine to paint: wisps of strokes
      LOCKS.forEach((L, n) => {
        lock(L, t);
        line(lockNow[SEGS * 2 - 2], lockNow[SEGS * 2 - 1], lockNow[SEGS * 2], lockNow[SEGS * 2 + 1], GREEN + 1, 0, wavy);
        for (const [m, j, dx, dy] of FORKS) if (m === n) line(lockNow[j * 2], lockNow[j * 2 + 1], lockNow[j * 2] + dx, lockNow[j * 2 + 1] + dy, GREEN + 1, 0, wavy);
      });
      // the strings, and their sound: on each note the whole string flashes, then ripples run out along it from
      // where it was plucked; in the sweep they shimmer all along. A spark marks the place the note came from.
      const row = Math.floor(sy(lerp(y0, y1, 0.5) + face * 0.5) / 2), beat = Math.floor(t * 20);
      for (let c = Math.ceil(sx(x0 + 4)); c < sx(x1 - 10); c++) {
        let sounding = flash || (s > T.strum - 0.05 && hash(c, beat) < 1 - smooth(T.strum, T.flat + 0.6, s));
        for (const p of T.plucks) { const e = t - p / SPEED; if (e >= 0 && e < 0.5 && Math.abs(wx(c) - SOURCE[0]) < 30 + 260 * e && hash(c, beat) < 1 - e * 1.6) sounding = true; }
        put(c, row, sounding ? WAVE : EQUAL, sounding ? LIGHT + 11 : LIGHT + 1, sounding ? 1 : 0);
      }
      if (flash) put(Math.floor(sx(SOURCE[0])), row, STAR, LIGHT + 11, 1);
      const finger = (x, y, ch) => put(Math.floor(sx(x)), Math.floor(sy(y + 2) / 2), ch, LIGHT + 1);
      finger(lx, STOP[1], flat ? DASH : CURL);
      finger(rx, ry, flat ? DASH : pose === 1 ? HOOK : pose === 2 ? LIFT : CURL);
    }

    function drawRings(t) {
      rings.forEach((g, n) => {
        const age = t - g.t0;
        if (age <= 0 || age >= g.life) return;
        const u = age / g.life, r = g.reach * (1 - (1 - u) ** 2), fade = 1 - u * u, deep = g.band * (0.6 + 0.4 * u), rim = 1.3 / k; // it keeps its light until it is out among the leaves
        const cx = sx(SOURCE[0]) * px, cy = sy(SOURCE[1]), R1 = r * k, R0 = Math.max(0, (r - deep) * k); // in half rows
        for (let l = Math.max(0, Math.floor(cy - R1)); l <= Math.min(lines - 1, Math.ceil(cy + R1)); l++) {
          const dy = l + 0.5 - cy;
          if (Math.abs(dy) >= R1) continue;
          const outer = Math.sqrt(R1 * R1 - dy * dy), inner = Math.abs(dy) < R0 ? Math.sqrt(R0 * R0 - dy * dy) : 0;
          for (const [xa, xb] of inner ? [[cx - outer, cx - inner], [cx + inner, cx + outer]] : [[cx - outer, cx + outer]]) { // the band crosses this line once, or twice
            for (let c = Math.max(0, Math.floor(xa / px - 0.5)), cb = Math.min(cols - 1, Math.ceil(xb / px - 0.5)); c <= cb; c++) {
              const i = l * cols + c, e = r - Math.hypot((c + 0.5) * px - cx, dy) / k; // how far behind its leading edge, in pixels
              if (e < 0 || e > deep || (held[i] && e >= rim)) continue;
              // a crisp line of pale light at the leading edge, which crosses the musician too, so that it is seen to
              // leave the zither; and a softer band of it behind, which passes behind the musician
              const level = e < rim ? Math.round(g.line * fade + 0.2) : Math.floor(g.bright * fade * (1 - e / deep) + 0.3);
              if (level > 0) paint[i] = GLOW[Math.min(3, level - 1)][paint[i]];
            }
          }
        }
        const steps = Math.ceil(2 * Math.PI * R1); // sparks along the leading edge, in the open air: never over a stalk's own marks
        for (let j = 0; j < steps; j++) {
          const a = (j / steps) * 2 * Math.PI, c = Math.floor((cx + Math.cos(a) * R1) / px), l = Math.floor(cy + Math.sin(a) * R1), r = l >> 1;
          if (c < 0 || c >= cols || r < 0 || r >= rows || glyph[r * cols + c] !== 32 || held[l * cols + c]) continue;
          if (hash(c * 3 + n, r * 7) > (n < 4 ? 0.8 : 0.9) * fade) continue;
          put(c, r, Math.abs(Math.sin(a)) > 0.92 ? DASH : Math.abs(Math.cos(a)) > 0.92 ? BAR : Math.sin(a) * Math.cos(a) > 0 ? SLASH : BACK, LIGHT + 11, n < 4 ? 0 : 1);
        }
      });
    }

    // The near shapes are out of focus: a dark, see-through core inside two paler rims, and no characters.
    const blur = (c, l, e) => {
      const level = e < 0.75 ? 3 : e < 1.05 ? 2 : e < 1.35 ? 1 : 0;
      if (level) { const i = l * cols + c; paint[i] = DUSK[level - 1][paint[i]]; glyph[(l >> 1) * cols + c] = 32; }
    };
    function drawNear(t) {
      for (const f of near) {
        const sway = 0.035 * Math.sin(t * f.rate + f.phase);
        if (f.kind === 1) { // the stalk
          for (let l = 0; l < lines; l++) {
            const mid = f.x + LEAN * l + sway * 20;
            for (let c = Math.max(0, Math.floor((mid - f.w * 1.4) / px)); c <= Math.min(cols - 1, (mid + f.w * 1.4) / px); c++) blur(c, l, Math.abs((c + 0.5) * px - mid) / f.w);
          }
          continue;
        }
        const a = f.a + sway, ca = Math.cos(a), sa = Math.sin(a), x1 = f.x + ca * f.len, y1 = f.y + sa * f.len, m = f.half * 1.4;
        for (let l = Math.max(0, Math.floor(Math.min(f.y, y1) - m)); l <= Math.min(lines - 1, Math.max(f.y, y1) + m); l++) {
          for (let c = Math.max(0, Math.floor((Math.min(f.x, x1) - m) / px)); c <= Math.min(cols - 1, (Math.max(f.x, x1) + m) / px); c++) {
            const dx = (c + 0.5) * px - f.x, dy = l + 0.5 - f.y, p = (dx * ca + dy * sa) / f.len;
            if (p > 0 && p < 1) blur(c, l, Math.abs(dy * ca - dx * sa) / Math.max(0.5, f.half * Math.sin(Math.PI * p ** 0.7)));
          }
        }
      }
    }

    function carryOff(t, s) {
      const at = front(s);
      for (let i = 0; i < H; i++) if (taken[i] > at) paint[i] = 0;
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) if (Math.min(taken[r * 2 * cols + c], taken[(r * 2 + 1) * cols + c]) > at) glyph[i] = 32;
      for (const f of flurry) { // the flurry, flying left with the front
        const x = xL + (xR - xL) * (at + f.off) - 120 * (s - GO), y = f.y + f.rise * (s - GO) + 20 * Math.sin(6 * (s - GO) + f.phase);
        if (x < xL - 100 || x > xR + 100) continue;
        const a = f.phase + f.spin * (s - GO), len = f.len * (0.45 + 0.55 * Math.abs(Math.cos(3 * (s - GO) + f.phase)));
        leafAt(x, y, a, len, f.colour);
      }
    }

    return {
      cols, rows, palette: INK, glyph, ink, bold, paint,
      render(t) { // t: seconds since the film started
        glyph.fill(32); ink.fill(0); bold.fill(0); paint.fill(0);
        if (!(t < LENGTH)) return this; // over: an empty frame, so the page shows
        const s = Math.max(0, t) * SPEED; // where that is in the story
        drawForest(t);
        drawSprays(t);
        drawLoose(t, s, false);
        drawMusician(t, s);
        drawLoose(t, s, true);
        drawRings(t);
        drawNear(t);
        if (s > GO) carryOff(t, s);
        return this;
      },
    };
  }

  // Play it on the stage. Resolves when it has finished. `seed` changes the forest round the musician
  // (where the far stalks, beams and leaves fall), not the musician; `freezeAt` holds one moment (in
  // seconds) on screen. Reduced motion holds the first ring of light, just as it circles the musician.
  const film = { length: LENGTH, still: 0.86, createScene };
  return { play: (options) => AsciiStage.play(film, options), createScene };
})();
