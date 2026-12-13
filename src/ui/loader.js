// The loading screen. Its markup and first-paint styles are inline in index.html, so it is on screen before any module
// arrives; this module takes over from there, and index.html lists it ahead of the menu.
// It shows real progress only: the steps the game reports (the 'bat:load' event and its HUD line "n of total models"),
// and the menu's own fonts and lobby pictures. No timer moves the number, and the number never goes down.
// boot() resolves when the game and the menu's first view are ready. Spec: docs/specs/loading.md
import './menu.css';     // the menu's faces are declared there: this screen is set in them, and waits for them
import './loader.css';

// what each part is worth, out of 100: where the time goes on a slow line, measured on the kitchen
const SHARE = { fonts: 3, pictures: 4, code: 8, models: 35, kitchen: 25, people: 25 };
const SLOW_MS = 8000;    // nothing has changed on screen for this long: say so
const LONG_MS = 45000;   // this long after the page opened: offer a way on
const GRACE_MS = 4000;   // a ready game is never held longer than this by the menu's own fonts and pictures
const LOBBY_MS = 12000;  // nor longer than this by the live lobby: past it the menu opens on the lobby pictures, which show the same view
const FADE_MS = 400;     // --dur-fade: a bar's fill, and the fade when the screen leaves
const FACE = { barlow: 'Barlow', archivo: 'Archivo', plex: 'IBM Plex Sans' };   // the typeface setting, as in menu.css
const TEXT = {
  game: 'Loading the game.',
  kitchen: 'Loading the kitchen',
  building: 'Building the kitchen.',
  lobby: 'Loading the lobby.',
  ready: 'Ready.',
  slow: 'Still loading. The files are large and the connection is slow.',
  long: 'This is taking a long time. You can open the menu and wait there.',
  longAlone: 'This is taking a long time. Reloading can help if it has stopped.',
  failed: 'The game did not load.',
  open: 'Open the menu',
  reload: 'Reload',
};

let release;
const ready = new Promise((resolve) => { release = resolve; });
let menuAsked = () => {};
// resolves when this screen has gone and the home screen is what is seen (the lobby standing, the opening over)
let onScreenNow;
export const onScreen = new Promise((resolve) => { onScreenNow = resolve; });
// view: a function the menu passes, returning a promise for its first view (the live lobby, with the lead standing in it).
// The loading screen stays over the menu until then, so the lobby is never seen arriving in pieces.
export function boot({ view = null } = {}) { menuAsked(view); return ready; }

const saved = (key, fallback) => { try { const v = localStorage.getItem('bat.' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } };
const sentence = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
// The opening (src/intro) is the loading screen on a first visit: it plays over this one from the first paint, and this
// one is only seen if something is still loading when it ends. Resolves when it is over (at once if it is not playing).
const introPlaying = () => /^play/.test(document.documentElement.dataset.intro || '');
const introOver = () => new Promise((resolve) => {
  if (!introPlaying()) { resolve(); return; }
  const seen = new MutationObserver(() => { if (!introPlaying()) { seen.disconnect(); resolve(); } });
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-intro'] });
  setTimeout(() => { seen.disconnect(); resolve(); }, 60000);   // its script never came: the page is not held for it
});

const root = document.getElementById('boot');
if (!root || new URLSearchParams(location.search).has('noboot')) { root?.remove(); release(); introOver().then(() => onScreenNow()); } else start();

function start() {
  const $ = (sel) => root.querySelector(sel);
  const pctEl = $('.boot-pct'), lineEl = $('.boot-line'), noteEl = $('.boot-note'), actEl = $('.boot-act'), sayEl = $('.boot-say');
  const fills = [...root.querySelectorAll('.boot-mark .f')].sort((a, b) => a.x.baseVal.value - b.x.baseVal.value);   // left to right
  const hudView = document.getElementById('hud-view'), hudStats = document.getElementById('hud-stats');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => motion.matches || !!(window.__settings || saved('settings', null))?.reducedMotion;

  const part = { fonts: 0, pictures: 0, code: 0, models: 0, kitchen: 0, people: 0 };   // each 0 to 1, and only ever up
  const game = { n: 0, of: 0, during: '', label: '', built: false, ready: false, readyAt: 0 };
  const menu = { asked: false, fonts: false, pictures: false, view: null };
  const held = [];              // the lobby pictures, kept decoded until the menu has painted them
  let phase = 'loading';        // loading, opening (boot() has resolved), leaving, gone
  let failed = 'failed' in root.dataset, slow = noteEl.textContent !== '', offered = false;
  let shown = 0, shownLine = lineEl.textContent, lastChange = performance.now(), saidTen = 0;

  const raise = (k, v) => { part[k] = Math.max(part[k], Math.min(1, v)); };
  const say = (text) => { sayEl.textContent = text; };
  const note = (text) => { noteEl.textContent = text; };
  function action(label, fn) {
    actEl.hidden = !label;
    if (!label) return;
    actEl.textContent = label; actEl.onclick = fn; actEl.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- what is on screen
  function line() {
    if (game.ready) return TEXT.lobby;
    if (game.of && game.n < game.of) return `${sentence(game.during || TEXT.kitchen)} ${game.n} of ${game.of} models.`;
    if (game.built && game.label) return sentence(game.label);
    if (game.of) return TEXT.building;
    if (game.label) return sentence(game.label);
    return part.code ? sentence(TEXT.kitchen) : TEXT.game;
  }
  function draw(done = false) {
    if (failed && !done) return;   // a failure keeps the screen as it was
    const p = done ? 100 : Math.min(99, Object.keys(SHARE).reduce((sum, k) => sum + SHARE[k] * part[k], 0));
    const pct = Math.floor(p), text = done ? TEXT.ready : line();
    fills.forEach((bar, q) => { bar.style.transform = `scaleY(${Math.min(1, Math.max(0, (p - 25 * q) / 25)).toFixed(4)})`; });   // a quarter each
    root.classList.toggle('half', p >= 50);   // the colon lights with the second bar
    if (pct === shown && text === shownLine) return;
    shown = pct; shownLine = text; lastChange = performance.now();
    pctEl.textContent = `${pct}%`; lineEl.textContent = text;
    if (slow && !offered) { slow = false; note(''); }
    if (Math.floor(pct / 10) > saidTen) { saidTen = Math.floor(pct / 10); say(`${saidTen * 10} percent. ${text}`); }   // read out at most every 10%
  }
  function update() {
    if (phase !== 'loading') return;
    if (!game.ready && window.__game) {   // the game sets this last, when it can be played
      game.ready = true; game.readyAt = performance.now();
      for (const k of ['code', 'models', 'kitchen', 'people']) part[k] = 1;
      if (failed) { failed = false; note(''); action(null); }   // whatever went wrong did not stop it
    }
    if (game.ready && ((menu.asked && menu.fonts && menu.pictures) || performance.now() - game.readyAt >= GRACE_MS)) { open(); return; }
    draw();
  }

  // ---------------------------------------------------------------- the game: its own count, and its HUD line
  function models() {
    const m = /^\s*(\d+) of (\d+) models/.exec(hudStats?.textContent || '');
    if (!m || !(+m[2] > 0)) return;
    game.of = +m[2]; game.n = Math.max(game.n, Math.min(+m[1], game.of));
  }
  function onStep(e) {   // 'bat:load' { done, total, label }: models first, then the steps after them
    const d = e.detail || {}, done = Number(d.done), total = Number(d.total);
    if (!(total > 0) || !(done >= 0)) return;
    const label = typeof d.label === 'string' ? d.label.trim().slice(0, 60) : '';
    const before = game.n;
    models();
    raise('code', 1);
    if (!game.of) {
      // no model count to read: the game's own fraction, spread over its three parts in order
      let left = (done / total) * (SHARE.models + SHARE.kitchen + SHARE.people);
      for (const k of ['models', 'kitchen', 'people']) { raise(k, left / SHARE[k]); left = Math.max(0, left - SHARE[k]); }
      game.label = label;
    } else if (game.n > before || game.n < game.of) {
      game.during = label || game.during;   // a model has arrived
    } else {
      // every model is in and this step is not one of them: the kitchen is built, and the steps left are the people and the chain
      game.built = true; game.label = label;
      raise('kitchen', 1);
      if (total > game.of) raise('people', (done - game.of) / (total - game.of));
    }
    if (game.of) raise('models', game.n / game.of);
    update();
  }
  function onHud() {   // the fallback if the event never comes, and where the model count is read
    models();
    if (game.of || hudView?.textContent) raise('code', 1);
    if (game.of) raise('models', game.n / game.of);
    update();
  }
  const hud = new MutationObserver(onHud);
  for (const n of [hudView, hudStats]) if (n) hud.observe(n, { childList: true, characterData: true, subtree: true });

  // ---------------------------------------------------------------- the menu's first view: its faces and the lobby picture
  async function fonts() {
    const face = FACE[saved('settings', null)?.font] || FACE.barlow;
    const wanted = [[face, 400], [face, 600]];   // the title beside the mark is drawn lettering, not a face
    let n = 0;
    const lost = [];
    await Promise.all(wanted.map(async ([family, weight]) => {
      try { await document.fonts.load(`${weight} 1em "${family}"`); } catch { /* it could not be fetched: read below */ }
      // document.fonts.check() is true for a face that was never declared, so each FontFace's own status is the proof
      const ok = [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && (f.weight === 'normal' ? 400 : Number(f.weight)) === weight && f.status === 'loaded');
      if (!ok) lost.push(`${family} ${weight}`);
      n += 1; raise('fonts', n / wanted.length); update();
    }));
    if (lost.length) console.warn(`Loading screen: the menu will use the system face in place of ${lost.join(', ')}.`);
  }
  // a detached <picture> picks AVIF or JPEG exactly as the menu's own <picture> will
  function picture(name) {
    return new Promise((resolve) => {
      const img = new Image(), source = document.createElement('source'), pic = document.createElement('picture');
      source.type = 'image/avif'; source.srcset = `/home/lobby/${name}.avif`;
      pic.append(source, img); held.push(pic);
      img.onload = () => { img.decode().catch(() => {}).then(resolve); };
      img.onerror = resolve;
      img.decoding = 'async'; img.src = `/home/lobby/${name}.jpg`;
    });
  }
  async function pictures() {
    const lead = saved('lead', 'sam');
    let info = null;
    try { const r = await fetch('/home/lobby/lobby.json'); if (r.ok) info = await r.json(); } catch { /* the empty lobby alone, below */ }
    const size = info?.sizes?.includes?.(1680) ? 1680 : info?.sizes?.[0] || 1680;
    const names = [`lobby-empty-${size}`];
    if (typeof lead === 'string' && /^[a-z0-9-]+$/.test(lead) && info?.leads?.[lead]) names.push(`lobby-${lead}-${size}`);
    let n = 0;
    await Promise.all(names.map(async (name) => { await picture(name); n += 1; raise('pictures', n / names.length); update(); }));
  }
  // once the menu is drawn: the pictures it has put on screen that are still arriving
  const menuPictures = () => [...(document.getElementById('home')?.querySelectorAll('img') || [])]
    .filter((img) => !img.complete && img.loading !== 'lazy' && img.getClientRects().length)
    .map((img) => new Promise((resolve) => { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }); }));

  // ---------------------------------------------------------------- slow, too long, failed
  function onClock() {
    update();
    if (phase !== 'loading' || failed || game.ready) return;
    const now = performance.now();
    if (!offered && now >= LONG_MS) {
      offered = true; slow = false;
      note(menu.asked ? TEXT.long : TEXT.longAlone); say(noteEl.textContent);
      if (menu.asked) action(TEXT.open, openMenu); else action(TEXT.reload, reload);
    } else if (!offered && !slow && now - lastChange >= SLOW_MS) {
      slow = true; note(TEXT.slow); say(TEXT.slow);
    }
  }
  const reload = () => location.reload();
  function fail() {
    if (failed || game.ready || phase !== 'loading') return;
    failed = true; slow = false; shownLine = TEXT.failed;
    lineEl.textContent = TEXT.failed; note(''); say(TEXT.failed); action(TEXT.reload, reload);
  }
  // a script that could not be fetched, or an exception no one caught. A picture that fails lands here too, and is not ours.
  const onError = (e) => { if (e.target instanceof HTMLScriptElement || (e instanceof ErrorEvent && e.error != null)) fail(); };
  const onRejection = (e) => { if (e.reason?.name !== 'AbortError') fail(); };
  // while this screen is up, keys do not reach the menu or the game behind it. The one button keeps Enter and Space.
  function onKey(e) {
    if (introPlaying()) return;   // the opening is over this screen: Escape and its Skip button are its own
    e.stopImmediatePropagation();
    if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target === actEl && e.key !== 'Tab') return;
    e.preventDefault();
    if (e.type === 'keydown' && !actEl.hidden) { if (e.key === 'Enter') actEl.click(); else if (e.key === 'Tab') actEl.focus(); }
  }

  // ---------------------------------------------------------------- done
  const clock = setInterval(onClock, 1000);
  function stopWatching() {
    hud.disconnect(); clearInterval(clock);
    window.removeEventListener('bat:load', onStep);
    window.removeEventListener('error', onError, true);
    window.removeEventListener('unhandledrejection', onRejection);
  }
  async function open() {
    phase = 'opening';
    stopWatching();
    release();   // boot().then(show): the menu draws itself underneath
    let quick = false;
    try {
      await wait(0);
      // the live lobby draws its first frame only once the opening is over (it would stall the flight): until then the
      // menu waits under the opening, and the lobby's own clock starts after it
      const played = introPlaying();
      await introOver();
      const after = performance.now();
      const coming = menuPictures();
      const lobby = menu.view ? Promise.race([Promise.resolve().then(menu.view).catch(() => {}), wait(LOBBY_MS)]) : null;
      if (coming.length || lobby) { draw(); await Promise.all([Promise.race([Promise.all(coming), wait(GRACE_MS)]), lobby]); }
      // the opening ended on a lobby that was ready (or a moment from it): straight to the lobby, this screen never seen
      quick = played && performance.now() - after < 1200;
    } finally {
      draw(true); say(TEXT.ready);   // 100%, the whole mark lit
      if (quick) { leave(true); } else setTimeout(leave, reduced() ? 0 : FADE_MS);   // the last bar fills, then the screen goes
    }
  }
  function openMenu() {   // the button after 45 seconds: the menu, while the kitchen carries on arriving behind it
    phase = 'opening';
    stopWatching();
    release();
    leave();
  }
  function leave(now = false) {
    if (phase === 'leaving' || phase === 'gone') return;
    phase = 'leaving';
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    if (now === true || reduced()) { gone(); return; }
    root.classList.add('leaving');
    root.addEventListener('transitionend', (e) => { if (e.target === root) gone(); });
    setTimeout(gone, FADE_MS + 250);   // a hidden tab may never report the end of the fade
  }
  function gone() {
    if (phase === 'gone') return;
    phase = 'gone'; held.length = 0;
    root.remove();
    introOver().then(() => onScreenNow());
  }

  root.dataset.live = '';   // the script in index.html stands down
  root.classList.toggle('still', reduced());
  menuAsked = (view) => { menu.asked = true; menu.view = view; update(); };
  window.addEventListener('bat:load', onStep);
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onRejection);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  fonts().finally(() => { part.fonts = 1; menu.fonts = true; update(); });
  pictures().finally(() => { part.pictures = 1; menu.pictures = true; update(); });
  onHud();   // the game may already be under way
}
