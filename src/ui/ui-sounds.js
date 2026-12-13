// The menu's own small sounds: a soft tick as the selection moves (under the pointer or with the arrow keys), a press
// when something is chosen, a tick as a slider is dragged. They are real recordings (public/sfx/ui_*.mp3, credited in
// CREDITS.md under "Game feel"), a few takes of each so the same one never plays twice running, each at a slightly
// different pitch. The menu page builds no level and does not load the game's sound engine (src/engine/sound.js), so
// this has a tiny one of its own: five files, 16 KB in all, fetched and decoded once the page is idle, and played from
// the first click or key on (a browser plays nothing before one). It only listens to the page: src/ui/menu.js is left alone.
const TAKES = { tick: ['ui_tick', 'ui_tick2', 'ui_tick3'], press: ['ui_press', 'ui_press2'] };
// Levels measured against the menu's music (it plays near -25 dB): a tick peaks around -17 dB and a press around
// -11 dB at the default volume, so both are heard over it and neither is loud. TRIM evens the takes out (the files
// are not equally loud).
const GAIN = { tick: 0.65, press: 1.3 };
const TRIM = { ui_tick: 1, ui_tick2: 1.55, ui_tick3: 2.15, ui_press: 1, ui_press2: 1.8 };
const PICK = 'button:not([disabled]), a[href], input, select, [role="button"], [role="option"], [role="tab"]';
const raw = {}, bufs = {}, lastTake = {};
const AC = window.AudioContext || window.webkitAudioContext, OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
let ctx = null, out = null, dec = null, vol = 0.58, lastAt = 0, lastEl = null, choseAt = 0, wokeAt = -1e9, owed = null;

function setVolume(v) {
  v = { master: 80, effects: 80, ...(v || {}) };
  vol = (v.master / 100) * (v.effects / 100) * 0.9;
  if (out) out.gain.value = vol;
}
try { setVolume(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { setVolume(null); }
window.addEventListener('bat:settings', (e) => setVolume(e.detail));

// A file is decoded as soon as it is in, before any click: an offline context needs no user gesture (and logs no
// warning), and what it decodes plays in any context. So the very first click already has its sound.
function decode(name) {
  if (!raw[name] || bufs[name]) return;
  if (!ctx && !dec && OAC) { try { dec = new OAC(1, 1, 44100); } catch { dec = null; } }
  const via = dec || ctx;
  if (!via) return;   // no offline context here: it is decoded on the first click or key instead
  const bytes = raw[name]; raw[name] = null;
  try {
    const pr = via.decodeAudioData(bytes, (b) => { bufs[name] = b; }, () => { /* a file that will not decode is a sound not played */ });
    if (pr && pr.catch) pr.catch(() => {});
  } catch { /* not decoded: not played */ }
}
const fetchAll = () => {
  for (const name of [...TAKES.tick, ...TAKES.press]) {
    fetch(`/sfx/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (b) { raw[name] = b; decode(name); } }).catch(() => { /* offline: the menu is silent */ });
  }
};
(window.requestIdleCallback || ((fn) => setTimeout(fn, 600)))(fetchAll);

// the mouse belongs to a level (it is captured): nothing in the menu is being pointed at
const inGame = () => !!document.pointerLockElement;
function wake() {
  if (inGame()) return;
  if (!ctx) {
    if (!AC) return;
    ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination);
    wokeAt = performance.now();
    for (const name of Object.keys(raw)) decode(name);
    // the very first key: the menu moved the selection before this woke (its listener comes first), so that tick is owed
    if (owed && wokeAt - owed.at < 150) play(owed.kind, owed.k);
    owed = null;
  }
  if (ctx.state === 'suspended') { wokeAt = performance.now(); ctx.resume().catch(() => {}); }
}
function play(kind, k = 1) {
  // (a context that has only just been woken is not running for a few milliseconds yet: what starts now plays as it does)
  if (!ctx) { owed = { kind, k, at: performance.now() }; return; }
  if (ctx.state !== 'running' && performance.now() - wokeAt > 400) return;
  const ready = TAKES[kind].filter((n) => bufs[n]);
  if (!ready.length) return;
  let name = ready[Math.floor(Math.random() * ready.length)];
  if (ready.length > 1 && name === lastTake[kind]) name = ready[(ready.indexOf(name) + 1) % ready.length];
  lastTake[kind] = name;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = bufs[name]; src.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = GAIN[kind] * TRIM[name] * k;
  src.connect(g).connect(out); src.start();
}

// the selection moved onto something new
function moved(el) {
  if (!el || el === lastEl || inGame()) return;
  lastEl = el;
  const now = performance.now();
  if (now - lastAt < 55 || now - choseAt < 240) return;   // not a run of ticks, and not on top of the press that opened this screen
  lastAt = now; play('tick');
}
const pick = (e) => (e.target && e.target.closest ? e.target.closest(PICK) : null);
const on = (name, fn) => document.addEventListener(name, fn, true);
// (on window, not the document: the menu takes its keys there and lets them go no further, src/ui/menu.js)
window.addEventListener('pointerdown', wake, true);
window.addEventListener('keydown', (e) => {
  wake();
  // a setting stepped with the arrow keys (the menu's rows carry _change): a tick, as when its slider is dragged
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && document.activeElement && document.activeElement._change && !inGame()) {
    const now = performance.now();
    if (now - lastAt >= 70) { lastAt = now; play('tick', 0.8); }
  }
}, true);
on('pointerover', (e) => { if (e.pointerType === 'mouse') moved(pick(e)); });
on('pointerout', (e) => { const el = pick(e); if (el && el === lastEl && !el.contains(e.relatedTarget)) lastEl = null; });   // going back to it is news again
on('focusin', (e) => moved(pick(e)));
on('click', (e) => {
  const el = pick(e);
  if (!el || inGame() || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes(el.type))) return;
  choseAt = performance.now(); play('press');
});
on('input', (e) => {
  if (!e.target.matches || !e.target.matches('input[type="range"]')) return;
  const now = performance.now();
  if (now - lastAt < 70) return;
  lastAt = now; play('tick', 0.8);
});
