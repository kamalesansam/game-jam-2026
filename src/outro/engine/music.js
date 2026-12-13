// The score. One looping piece for each part of the game: the lobby, the vision that opens each chapter, the chapters
// themselves and the ending. Each is a short cut in public/music/ (Kevin MacLeod, CC BY 4.0: see CREDITS.md), streamed
// by its own <audio> element, so nothing is decoded up front.
//
//   import { music } from './engine/music.js';        (the same object is window.__music)
//   music.play('lobby')                                or 'vision1'..'vision5', 'chapter1'..'chapter5', 'ending'
//   music.stop(seconds)                                fade out (1.2 s unless told) and forget the scene
//   music.duck(level, seconds)                         hold it down under a voice, to 0..1 of its level; duck(1) lets it back up
//   music.volume() / music.setVolume(0..1)             the player's music volume
//   music.enabled() / music.setEnabled(true | false)   the player's music switch: off is silent at once, on picks the scene up again
//   music.onChange(fn)                                 fn({ volume, enabled }) after either changes; returns a function that stops it
//
// A change of scene crossfades. A piece loops by coming in again over its own last seconds. Chrome holds sound back
// until the first click or key on a page: play() then waits for that and starts by itself. The volume and the switch
// are saved (localStorage bat.musicVol, 0..1, and bat.musicOff, '1' = off). They also follow the Settings screen: its
// Volume scales everything and its Music number sets this volume. Death's whisper (src/story/death.js, 'bat:death')
// turns the music down while it speaks. ?nomusic in the address keeps a page silent (automated checks).

const DIR = '/outro/music/';
const PLAY = 'interloper.ogg';   // the one piece under all five chapters (the player's pick)
// scene -> [file, level]
const SCENES = {
  lobby: ['ghost-story.ogg', 1],
  vision1: ['the-descent.ogg', 1], vision2: ['lightless-dawn.ogg', 1], vision3: ['anguish.ogg', 1],
  vision4: ['return-of-lazarus.ogg', 1], vision5: ['long-note-two.ogg', 1],
  chapter1: [PLAY, 1], chapter2: [PLAY, 1], chapter3: [PLAY, 1], chapter4: [PLAY, 1], chapter5: [PLAY, 1],
  ending: ['evening.ogg', 1],
};
const FADE_IN = 2.0, FADE_OUT = 1.6;   // seconds, between scenes
const LOOP_LEAD = 3.2;                 // a piece comes in again this long before its end (each cut ends on a 3.5 s fade)
const WHISPER = 0.35;                  // the music's level while Death speaks
const TICK = 40;                       // ms

const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
const has = typeof window !== 'undefined';
const silent = has && new URLSearchParams(location.search).has('nomusic');

let vol = 0.6, off = false, master = 0.8, seenMusic = null;
let scene = null;        // the scene asked for (kept while the switch is off, so on can pick it up)
let voices = [];         // each: { el, file, level, gain, target, rate, heir }
let duckTo = 1, duckNow = 1, duckRate = 2, hushTo = 1, hushNow = 1;
let timer = null, last = 0, locked = false, hidden = false, lastTry = 0;
const subs = new Set();

function settings() { try { return window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null'); } catch { return null; } }
function load() {
  const s = settings();
  if (s && Number.isFinite(s.master)) master = clamp01(s.master / 100);
  if (s && Number.isFinite(s.music)) { seenMusic = s.music; vol = clamp01(s.music / 100); }
  try {
    const v = parseFloat(localStorage.getItem('bat.musicVol'));
    if (Number.isFinite(v)) vol = clamp01(v);
    off = localStorage.getItem('bat.musicOff') === '1';
  } catch { /* storage off: the defaults */ }
}
function save() {
  try {
    localStorage.setItem('bat.musicVol', String(+vol.toFixed(3)));
    if (off) localStorage.setItem('bat.musicOff', '1'); else localStorage.removeItem('bat.musicOff');
  } catch { /* storage off */ }
}
function tell() { for (const fn of [...subs]) { try { fn({ volume: vol, enabled: !off }); } catch (e) { console.error(e); } } }

const quiet = () => off || silent;
const toward = (now, to, step) => now + Math.sign(to - now) * Math.min(Math.abs(to - now), step);
const level = (v) => clamp01(Math.sin(v.gain * Math.PI / 2) * v.level * vol * master * duckNow * hushNow);

function start(v) {
  if (quiet() || hidden) return;
  let p = null;
  try { p = v.el.play(); } catch { /* not ready */ }
  if (p && p.catch) p.catch((e) => { if (e && e.name === 'NotAllowedError') lock(); });
}
// a browser holds sound back until the page has had a click or a key: any of these ends the hold
const GESTURES = ['pointerdown', 'pointerup', 'mousedown', 'click', 'keydown', 'keyup', 'touchstart', 'touchend'];
const acted = () => { try { return !!navigator.userActivation && navigator.userActivation.hasBeenActive; } catch { return false; } };
function lock() { if (locked) return; locked = true; for (const t of GESTURES) addEventListener(t, unlock, true); }
function unlock() {
  if (!locked) return;
  locked = false; for (const t of GESTURES) removeEventListener(t, unlock, true);
  for (const v of voices) if (v.target > 0 && v.el.paused) start(v);
}
function open(file, lvl, gain = 0) {
  const el = new Audio(); el.preload = 'auto'; el.volume = 0;
  const v = { el, file, level: lvl, gain, target: 1, rate: 1 / FADE_IN, heir: false };
  el.addEventListener('error', () => { console.warn(`[music] ${file} would not load`); v.target = 0; v.gain = 0; });
  el.src = DIR + file;
  voices.push(v); el.volume = level(v); start(v); run();
  return v;
}
function close(v) { try { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); } catch { /* gone */ } }
function run() { if (!timer && has) { last = performance.now(); timer = setInterval(tick, TICK); } }
function tick() {
  const now = performance.now(), dt = Math.min(0.5, (now - last) / 1000); last = now;
  duckNow = toward(duckNow, duckTo, dt * duckRate);
  hushNow = toward(hushNow, hushTo, dt * (hushTo < hushNow ? 1 / 0.35 : 1 / 1.2));
  for (const v of [...voices]) {
    v.gain = toward(v.gain, v.target, dt * v.rate);
    v.el.volume = level(v);
    // the loop: the piece comes in again over its own fading end, and the old pass plays out
    const d = v.el.duration;
    if (v.target > 0 && !v.heir && ((Number.isFinite(d) && d > 3 * LOOP_LEAD && v.el.currentTime > d - LOOP_LEAD) || v.el.ended)) {
      v.heir = true;
      if (!quiet()) open(v.file, v.level, 1);
    }
  }
  voices = voices.filter((v) => { const over = v.el.ended || (v.target === 0 && v.gain <= 0); if (over) close(v); return !over; });
  // once a second: a hold ends as soon as the page has had its click or key, whichever event carried it, and a piece
  // that should be sounding but is paused gets another try
  if (now - lastTry > 1000) {
    lastTry = now;
    if (locked) { if (acted()) unlock(); }
    else for (const v of voices) if (v.target > 0 && v.el.paused && !v.el.ended) start(v);
  }
  if (!voices.length && duckNow === duckTo && hushNow === hushTo) { clearInterval(timer); timer = null; }
}
function fadeAll(seconds) { for (const v of voices) { v.target = 0; v.heir = true; v.rate = 1 / Math.max(0.05, seconds); } }

export const music = {
  play(name) {
    const s = SCENES[name];
    if (!s) { console.warn(`[music] there is no scene called "${name}"`); return; }
    if (scene === name) return;
    const same = scene && SCENES[scene][0] === s[0] && voices.some((v) => v.target > 0);
    scene = name; duckTo = 1;
    if (same) { for (const v of voices) if (v.target > 0) v.level = s[1]; return; }   // the same piece carries on
    fadeAll(FADE_OUT);
    if (!quiet()) open(s[0], s[1]);
  },
  stop(seconds = 1.2) { scene = null; fadeAll(seconds); },
  duck(lvl = 0.4, seconds = 0.5) { duckTo = clamp01(lvl); duckRate = 1 / Math.max(0.05, seconds); run(); },
  volume: () => vol,
  setVolume(v) { vol = clamp01(v); save(); for (const o of voices) o.el.volume = level(o); tell(); },
  enabled: () => !off,
  setEnabled(on) {
    if (!!on === !off) return;
    off = !on; save();
    if (off) { for (const v of voices) close(v); voices = []; }
    else if (scene && !silent) open(SCENES[scene][0], SCENES[scene][1]);
    tell();
  },
  onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  scene: () => scene,
  // for checks: what is sounding now
  state: () => ({ scene, volume: vol, enabled: !off, master, locked, hidden, duck: +duckNow.toFixed(2), whisper: +hushNow.toFixed(2),
    voices: voices.map((v) => ({ file: v.file, at: +v.el.currentTime.toFixed(2), of: Number.isFinite(v.el.duration) ? +v.el.duration.toFixed(1) : null, gain: +v.gain.toFixed(2), out: +v.el.volume.toFixed(3), paused: v.el.paused })) }),
};

if (has) {
  load();
  window.__music = music;
  addEventListener('bat:settings', (e) => {
    const s = e.detail; if (!s) return;
    if (Number.isFinite(s.master)) master = clamp01(s.master / 100);
    if (Number.isFinite(s.music) && s.music !== seenMusic) { seenMusic = s.music; music.setVolume(s.music / 100); }
    else for (const o of voices) o.el.volume = level(o);
  });
  addEventListener('bat:death', (e) => { hushTo = e.detail && e.detail.speaking ? WHISPER : 1; run(); });
  // a tab nobody is looking at stays quiet
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    if (hidden) { for (const v of voices) v.el.pause(); } else { for (const v of voices) if (v.target > 0 && v.el.paused) start(v); }
  });
  hidden = document.hidden;
}
