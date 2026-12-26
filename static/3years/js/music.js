// music.js: the record in the corner and the player that opens beside it.
//
// Exports init(root, manifest, api). root is <div id="music">, fixed to the bottom-right corner. Nothing is
// drawn when the manifest has neither songs (manifest.tracks) nor a playlist link (manifest.playlist).
//
// The record is a button. The first press fetches Spotify's player (no request leaves the page before
// that), asks it for music and opens the panel: the cover in characters, the name, the artist, position
// and length, the keys, and under them Spotify's own bar, which is what makes the sound. Later presses
// fold the panel away and bring it back; the music goes on either way.
//
// What Spotify's player (its iFrame API) allows shapes everything here. Each point was tried against
// the real player:
//   - It reports only the address of the song that is playing, its position and its length. Names,
//     artists and covers come from manifest.tracks, found by that address.
//   - It has no next and no previous. With a playlist link the bar is given the whole playlist: Spotify
//     then moves from song to song by itself, inside one page, so that one press on its play button is
//     enough even where sound needs a press (Safari). "Next" seeks to just before the end of the song,
//     and Spotify moves on. Going back cannot be done that way, so that key is left out (Spotify's own
//     bar has one). With songs but no playlist link, the bar is given one song at a time and this file
//     loads the next when a song ends; every load is a new page inside the bar, and Safari wants a
//     press for each.
//   - play() always starts from the top, so the play key uses resume(). seek() takes whole seconds.
//   - A browser may hold back sound that the visitor did not start herself. The panel then says to
//     press play on Spotify's bar (see ask()).
//   - On a phone, in Safari, or without a Spotify login, the bar plays a preview of each song, 30
//     seconds at most. The length shown is the one the player reports, and the panel says "preview".

const API = 'https://open.spotify.com/embed/iframe-api/v1';

const TRIANGLE = [[.2, .1], [.2, .9], [.9, .5]];
const BARS = [[[.14, .1], [.42, .1], [.42, .9], [.14, .9]], [[.58, .1], [.86, .1], [.86, .9], [.58, .9]]];
const NEXT = [[[.06, .12], [.06, .88], [.64, .5]], [[.7, .12], [.94, .12], [.94, .88], [.7, .88]]];
const PREVIOUS = NEXT.map((shape) => shape.map(([x, y]) => [1 - x, y]));
const FOLD = [[[.08, .22], [.5, .56], [.92, .22], [.92, .5], [.5, .86], [.08, .5]]];

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

// A heart about 2s wide, centred on (x, y).
function heart(ctx, x, y, s) {
  y -= s * .13;
  ctx.beginPath();
  ctx.moveTo(x, y + s);
  ctx.bezierCurveTo(x - s * 1.7, y - s * .1, x - s * .8, y - s * 1.3, x, y - s * .45);
  ctx.bezierCurveTo(x + s * .8, y - s * 1.3, x + s * 1.7, y - s * .1, x, y + s);
  ctx.fill();
}

export function init(root, manifest, { Ascii, Vault, theme, el }) {
  const songs = manifest.tracks || [];
  const link = /playlist[/:]([A-Za-z0-9]+)/.exec(manifest.playlist || '');
  const whole = link && `spotify:playlist:${link[1]}`;
  if (!whole && !songs.length) return;

  // Smaller characters than the photos use: these pictures are only a thumb wide. The drawn ones are
  // painted the way photos are, each character on a block of its own colour, so small shapes stay crisp.
  const fine = { cell: Ascii.cell * 0.75 };
  const solid = { ...fine, mode: 'photo', ink: .5 };
  const S = {
    open: false, booted: false, failed: false, ctl: null, ready: false,
    i: songs.length ? 0 : -1,   // the song shown; -1 when Spotify plays one that is not in the list
    loading: false,             // a new song was asked for and has not arrived
    cue: false,                 // start playing as soon as the bar is ready
    playing: false,             // the player says it is playing, or about to
    moving: false,              // sound is coming out
    asked: false, heard: false, // sound was asked for; the player has said it is starting
    blocked: false,             // the browser held the sound back
    pos: 0, dur: 0, at: 0, preview: false,
  };
  let watch = 0, over = 0, giveUp = 0, ticker = 0, shown;

  // ---------------------------------------------------------------- the record

  let turn = 0, spin = 0, seen = 0;
  const vinyl = el('span', { class: 'mu-vinyl' });
  const disc = el('button', {
    class: 'mu-disc', type: 'button', 'aria-label': 'Play music', 'aria-expanded': 'false', 'aria-controls': 'mu-panel',
    onclick: () => { if (S.booted) S.open = !S.open; else { boot(); S.open = true; } met(); render(); },
  }, vinyl, el('span', { class: 'mu-tag', 'aria-hidden': 'true', text: 'play me' }));

  // The "play me" tag is an invitation, not a fixture. It goes for good once she has pressed the record
  // or scrolled on down the page (and by itself after a few seconds: see music.css).
  function met() {
    root.classList.add('is-met');
    removeEventListener('scroll', scrolled);
  }
  function scrolled() {
    if (scrollY > 240) met();
  }
  addEventListener('scroll', scrolled, { passive: true });

  Ascii.scene(vinyl, (ctx, w, h, t) => {
    const dt = Math.min(0.1, Math.max(0, t - seen));
    seen = t;
    spin += ((S.moving ? 1 : 0) - spin) * Math.min(1, dt * 3);
    turn += spin * dt * 2.6;
    const r = Math.min(w, h) / 2;
    const ring = (radius, x = 0) => { ctx.beginPath(); ctx.arc(x, 0, radius, 0, 7); };
    ctx.translate(w / 2, h / 2);
    ctx.fillStyle = theme.wine; ring(r); ctx.fill();
    // The light on a record stays where it is while the record turns under it.
    ctx.fillStyle = theme.deep;
    for (const a of [-0.9, Math.PI - 0.9]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r * .95, a - .3, a + .3); ctx.fill(); }
    // Idle, it rocks a little; playing, it turns. The grooves sit a touch off centre so the turning shows.
    ctx.rotate(turn + (1 - spin) * Math.sin(t * 1.8) * 0.24);
    ctx.strokeStyle = theme.red; ctx.lineWidth = r * .08;
    ring(r * .88, r * .04); ctx.stroke();
    ring(r * .72, r * .04); ctx.stroke();
    ctx.fillStyle = theme.petal; ring(r * .56); ctx.fill();
    ctx.fillStyle = theme.red; heart(ctx, 0, 0, r * .37);
  }, { ...solid, fps: 24 });

  // ---------------------------------------------------------------- the panel

  // A song with no cover gets a heart. Drawn once, painted like a cover.
  const blank = document.createElement('canvas');
  blank.width = blank.height = 96;
  const bx = blank.getContext('2d');
  bx.fillStyle = theme.pink; bx.fillRect(0, 0, 96, 96);
  bx.fillStyle = theme.red; heart(bx, 48, 48, 24);

  // The cover of the song shown. Asked again when the song changed while a cover was on its way, so a
  // slow cover can never land on the wrong song.
  async function picture() {
    for (;;) {
      const art = songs[S.i]?.art;
      const pic = art ? await Vault.image(art).catch(() => null) : null;
      if (art === songs[S.i]?.art) return pic || blank;
    }
  }

  const icon = (shapes, color) => (ctx, w, h) => {
    ctx.fillStyle = color;
    for (const shape of shapes()) {
      ctx.beginPath();
      shape.forEach(([x, y], n) => ctx[n ? 'lineTo' : 'moveTo'](x * w, y * h));
      ctx.fill();
    }
  };
  // A key and the painter of its picture.
  const key = (name, label, shapes, onclick, color = theme.red) => {
    const pic = el('span', { class: 'mu-icon' });
    return [
      el('button', { class: `mu-key mu-${name}`, type: 'button', 'aria-label': label, onclick }, pic),
      Ascii.scene(pic, icon(shapes, color), { ...solid, still: 0 }),
    ];
  };

  const cover = el('div', { class: 'mu-cover' });
  const name = el('p', { class: 'mu-name' });
  const artist = el('p', { class: 'mu-artist' });
  const gauge = el('span', { class: 'mu-gauge' });
  const time = el('span', { class: 'mu-clock' });
  const note = el('p', { class: 'mu-note kicker', role: 'status' });
  const slot = el('div');
  const [previous] = whole ? [] : key('previous', 'Previous song', () => PREVIOUS, () => go(S.i - 1));
  const [play, playIcon] = key('play', 'Play', () => (S.playing ? BARS : [TRIANGLE]), toggle, theme.paper);
  const [next] = key('next', 'Next song', () => NEXT, skip);
  const [close] = key('close', 'Close the player', () => FOLD, shut);
  const panel = el('div', { class: 'mu-panel', id: 'mu-panel', role: 'group', 'aria-label': 'Music player' },
    el('div', { class: 'mu-top' },
      cover,
      el('div', { class: 'mu-side' },
        el('div', { class: 'mu-info', 'aria-live': 'polite' }, name, artist),
        el('div', { class: 'mu-keys' }, previous, play, next, close))),
    el('div', { class: 'mu-time' }, gauge, time),
    note,
    el('div', { class: 'mu-spotify' }, slot));
  root.append(disc, panel);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.open) shut(); });

  const art = Ascii.mount(cover, picture, fine);
  const position = () => (S.moving ? Math.min(S.dur || Infinity, S.pos + performance.now() - S.at) : S.pos);
  const bar = Ascii.scene(gauge, (ctx, w, h) => {
    const x = S.dur ? w * Math.min(1, position() / S.dur) : 0;
    ctx.fillStyle = theme.petal; ctx.fillRect(0, h * .25, w, h * .5);
    ctx.fillStyle = theme.hot; ctx.fillRect(0, h * .25, x, h * .5);
    ctx.fillStyle = theme.deep; ctx.fillRect(Math.max(0, Math.min(w - 6, x - 3)), 0, 6, h);
  }, { ...solid, still: 0 });

  function tick() {
    const s = songs[S.i];
    const total = S.dur || (S.preview ? 0 : s?.ms) || 0;
    time.textContent = `${clock(position())} / ${total ? clock(total) : '-:--'}`;
    bar.repaint();
  }

  function render() {
    const s = songs[S.i];
    root.classList.toggle('is-open', S.open);
    root.classList.toggle('is-blocked', S.blocked);
    root.classList.toggle('is-bare', !s);
    disc.setAttribute('aria-label', S.booted ? 'Music player' : 'Play music');
    disc.setAttribute('aria-expanded', String(S.open));
    name.textContent = s?.name || '';
    artist.textContent = s?.artist || '';
    if (s !== shown) { shown = s; art.setSource(picture); }
    play.setAttribute('aria-label', S.playing ? 'Pause' : 'Play');
    playIcon.repaint();
    if (previous) previous.disabled = !S.ready;
    play.disabled = !S.ready || S.loading;   // between two songs there is nothing to pause yet
    next.disabled = !S.ready || (whole && !S.dur);
    note.textContent = S.failed ? 'could not reach spotify'
      : S.blocked ? 'press play on the bar below'
      : !S.ready || S.loading || S.asked ? 'one moment'
      : [s && `song ${S.i + 1} of ${songs.length}`, S.preview && S.dur && 'preview'].filter(Boolean).join(' · ');
    tick();
    clearInterval(ticker);
    if (S.moving && S.open) ticker = setInterval(tick, 250);
  }

  function shut() {
    S.open = false;
    render();
    disc.focus();
  }

  // ---------------------------------------------------------------- Spotify's player

  function boot() {
    S.booted = true;
    S.failed = false;
    S.cue = true;
    const fail = () => { S.booted = false; S.failed = true; render(); };
    clearTimeout(giveUp);
    giveUp = setTimeout(fail, 15000);
    window.onSpotifyIframeApiReady = (spotify) => {
      if (S.ctl) return;
      spotify.createController(slot, { uri: whole || songs[0].uri, width: '100%', height: 80 }, (ctl) => {
        S.ctl = ctl;
        // Spotify marks its frame to load only when seen; the music must go on with the panel closed.
        panel.querySelector('iframe')?.setAttribute('loading', 'eager');
        ctl.addListener('ready', () => {
          clearTimeout(giveUp);
          Object.assign(S, { booted: true, failed: false, ready: true, loading: false });
          if (S.cue) { S.cue = false; ask('play'); }
          render();
        });
        ctl.addListener('playback_update', (e) => update(e.data));
      });
    };
    document.head.append(el('script', { src: API, async: true, onerror: fail }));
  }

  // Asks the player for sound and watches what comes of it. A browser that holds sound back shows it in
  // one of three ways: the player says nothing for two seconds, it answers with a pause, or it says it
  // is starting and a quarter of a minute later there is still no sound. (Starting takes the real
  // player two to seven seconds on a good line, so the last wait is a long one.)
  function ask(command) {
    S.ctl[command]();
    S.asked = true;
    S.heard = false;
    clearTimeout(watch);
    watch = setTimeout(() => { if (S.heard) watch = setTimeout(refused, 13000); else refused(); }, 2000);
  }

  function refused() {
    clearTimeout(watch);
    Object.assign(S, { asked: false, blocked: true, playing: false, moving: false });
    render();
  }

  function update(d) {
    if (S.loading) return;   // a late word from the song that was just replaced
    Object.assign(S, { playing: !d.isPaused, moving: !d.isPaused && !d.isBuffering, pos: d.position, dur: d.duration, at: performance.now() });
    if (S.moving && d.position > 0) { clearTimeout(watch); S.asked = S.blocked = false; }
    else if (S.playing) { S.heard = true; S.blocked = false; }
    else if (S.asked) return refused();
    // While a song is still being fetched it has no length yet, and what the player names then is not
    // to be trusted: keep showing the song already shown.
    if (whole && d.duration) S.i = songs.findIndex((s) => s.uri === d.playingURI);
    const s = songs[S.i];
    if (d.duration) S.preview = !!s && s.ms - d.duration > 5000;
    // At the end of a song the player reports position = length and then says nothing more. Inside a
    // playlist Spotify starts the next song within a moment, which calls this off.
    if (d.duration > 0 && d.position >= d.duration) over ||= setTimeout(onward, whole ? 2000 : 400);
    else { clearTimeout(over); over = 0; }
    render();
  }

  function onward() {
    over = 0;
    if (!whole) return go(S.i + 1);
    ask('play');   // the playlist ran out: play() starts it again from its first song
    render();
  }

  function go(i) {
    const to = (i + songs.length) % songs.length;
    clearTimeout(over); over = 0;
    clearTimeout(watch);
    Object.assign(S, { asked: false, blocked: false, moving: false, pos: 0, dur: 0 });
    if (to === S.i) ask('play');   // a list of one song: play() starts it again
    else {
      Object.assign(S, { i: to, loading: true, cue: true });
      S.ctl.loadUri(songs[to].uri);
    }
    render();
  }

  function skip() {
    if (!whole) return go(S.i + 1);
    // The player cannot skip, but it can seek (to whole seconds): land just before the end of the song
    // and Spotify moves on by itself.
    if (!S.playing) ask('resume');
    S.ctl.seek(Math.floor(S.dur / 1000 - 0.3));
    render();
  }

  function toggle() {
    if (S.playing) {
      clearTimeout(watch);
      S.asked = false;
      S.ctl.pause();
    } else ask('resume');   // not play(): that starts the song again from the top
    render();
  }

  render();
}
