// The score: one loop for the menus and a suspense underscore for each level (public/music, made from the credited
// tracks by tools/music/build.py). Each file is cut so its end runs into its start, so it loops with no seam.
// It plays under the rain and the voices: a pause, the opening film, the intro video or a death card turn it down.
// The level is Volume x Music from Settings (src/ui/menu.js sends 'bat:settings').
const CUES = { menu: 121.8766, skywalk: 121.931, kitchen: 90.2846 };   // seconds in one loop, from build.py
const DUCK = { pause: 0.35, card: 0.25, film: 0.55, intro: 0 };        // how far each reason turns it down
const FADE = 1.6;

let ctx = null, out = null, duckGain = null, level = 0.48, want = null, cur = null;
const buffers = {}, ducks = new Set();

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  out = ctx.createGain(); out.gain.value = level;
  duckGain = ctx.createGain(); duckGain.gain.value = duckLevel();
  duckGain.connect(out).connect(ctx.destination);
  return ctx;
}
function load(name) {
  if (!buffers[name]) {
    buffers[name] = fetch(`/music/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((b) => new Promise((ok, no) => ensure().decodeAudioData(b, ok, no)))
      .catch(() => null);   // no file or no audio: the game goes on in silence
  }
  return buffers[name];
}
function duckLevel() { let g = 1; for (const d of ducks) g = Math.min(g, DUCK[d] ?? 0.3); return g; }

function fadeOut(track, secs) {
  if (!track) return;
  const t = ctx.currentTime;
  track.g.gain.cancelScheduledValues(t); track.g.gain.setValueAtTime(track.g.gain.value, t);
  track.g.gain.linearRampToValueAtTime(0, t + secs);
  try { track.src.stop(t + secs + 0.05); } catch { /* already stopped */ }
}
async function start(name) {
  if (!ensure() || ctx.state !== 'running') return;   // waits for the first click or key (see unlock below)
  if (cur && cur.name === name) return;
  const buf = await load(name);
  if (!buf || want !== name || (cur && cur.name === name)) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = Math.min(CUES[name] || buf.duration, buf.duration);
  g.gain.value = 0; src.connect(g).connect(duckGain);
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + FADE * 1.5);
  src.start(t);
  fadeOut(cur, FADE);
  cur = { name, src, g };
}

export const music = {
  // the cue for what is on screen now; it fades across from the last one
  play(name) {
    if (!CUES[name]) return; want = name; if (!ctx) return;
    load(name);
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume().then(() => start(name)).catch(() => {}); else start(name);
  },
  stop(secs = FADE) { want = null; if (ctx && cur) { fadeOut(cur, secs); cur = null; } },
  // turn the music down for a reason (pause, card, film, intro) until the same reason lets it go
  duck(reason, on) {
    if (on) ducks.add(reason); else ducks.delete(reason);
    if (duckGain) duckGain.gain.setTargetAtTime(duckLevel(), ctx.currentTime, on ? 0.15 : 0.6);
  },
  volume(v) { level = v; if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
  get playing() { return cur?.name || null; },
};

function fromSettings(v) { if (v && Number.isFinite(v.master)) music.volume((v.master / 100) * ((Number.isFinite(v.music) ? v.music : 60) / 100)); }
if (typeof window !== 'undefined') {
  try { fromSettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { /* defaults */ }
  window.addEventListener('bat:settings', (e) => fromSettings(e.detail));
  // browsers start audio only after a click, tap or key press: then the cue that was asked for begins
  const unlock = () => { if (!ensure()) return; const go = () => { if (want) start(want); }; if (ctx.state === 'suspended') ctx.resume().then(go); else go(); };
  for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, unlock, { capture: true, passive: true });
  // quiet in a hidden tab, back when it returns
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (want) ctx.resume(); });
}
