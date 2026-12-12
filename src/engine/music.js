// The score (public/music, made from the credited tracks by tools/music/build.py). The menus have one loop. Every
// place in the tower has its own dark sound, so no two floors feel alike: the skywalk, the studio, the gym, the car
// park. The lift plays a slow piano, written for the game (tools/music/compose.py): lift music, between the dark floors. The kitchen has two: a suspense underscore while it is quiet, and a darker one for everything that
// kills there (the premonition film, the chain while it runs, a death card). No calm chords while anyone is dying.
// Each file is cut so its end runs into its start, so it loops.
// The level is Volume x Music from Settings (src/ui/menu.js sends 'bat:settings').
const CUES = { menu: 121.8766, kitchen: 90.2846, kitchen_dread: 171.9308, skywalk: 175.7461, studio: 106.1741, gym: 129.2073, carpark: 99.9382, lift: 123.871 };   // seconds in one loop, from build.py
const DARK = { kitchen: 'kitchen_dread', menu: 'skywalk' };   // what a place turns into while something deadly is on screen; the rest are dark already
const FLOORS = { 29: 'studio', 24: 'skywalk', 21: 'gym', 15: 'kitchen_dread', 3: 'carpark', lift: 'lift' };   // the tower hunt's floors (src/tower/floors.js)
const DUCK = { pause: 0.35, intro: 0, death: 0.5, save: 0.05 };        // how far each reason turns it down
const FADE = 1.6;

let ctx = null, out = null, duckGain = null, level = 0.48, want = null, cur = null, base = null;
const dreads = new Set();   // why the dark drone is on, if it is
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
  const t = ctx.currentTime, quick = dreads.size > 0;   // the dark cue arrives at once; everything else eases in
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + (quick ? 0.5 : FADE * 1.5));
  src.start(t);
  fadeOut(cur, quick ? 0.6 : FADE);
  cur = { name, src, g };
  for (const k of Object.keys(buffers)) if (k !== name) delete buffers[k];   // a decoded track is 40 to 60 MB: keep only the one playing
}
// what should be heard now: the dark drone while anything deadly is on screen, otherwise the cue that was asked for
function apply() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bat:deadly', { detail: { on: dreads.size > 0 } }));   // the rain listens (sound.js)
  want = dreads.size ? (DARK[base] || base || 'skywalk') : base;
  if (!ctx) return;
  if (!want) { if (cur) { fadeOut(cur, FADE); cur = null; } return; }
  load(want);
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume().then(() => start(want)).catch(() => {}); else start(want);
}

export const music = {
  // the cue for what is on screen now; it fades across from the last one
  play(name) { if (!CUES[name]) return; base = name; apply(); },
  stop() { base = null; dreads.clear(); apply(); },
  // the sound of one place in the tower: 29, 21, 15, 3 or 'lift'; null is silence (films, the end screen)
  floor(id) { if (FLOORS[id]) this.play(FLOORS[id]); else this.stop(); },
  // the place's dark cue takes over for a reason (film, chain, card) until every reason has let go
  dread(reason, on) { if (on) dreads.add(reason); else dreads.delete(reason); apply(); },
  // turn the music down for a reason (pause, intro) until the same reason lets it go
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
  // Death's voice is a whisper (src/story/death.js): the music halves while it speaks, so every word is heard
  window.addEventListener('bat:death', (e) => music.duck('death', !!e.detail?.speaking));
  // browsers start audio only after a click, tap or key press: then the cue that was asked for begins
  const unlock = () => { if (!ensure()) return; const go = () => { if (want) start(want); }; if (ctx.state === 'suspended') ctx.resume().then(go); else go(); };
  for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, unlock, { capture: true, passive: true });
  // quiet in a hidden tab, back when it returns
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (want) ctx.resume(); });
}
