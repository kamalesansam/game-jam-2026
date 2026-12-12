// Sound with the Web Audio API. Real recordings first (public/sfx: Kenney CC0 and the Oculus Audio Pack, CC BY 4.0);
// noise-shaped synthesis only for what has no recording (the electrical crackle, the steam hiss) or while files load.
let ctx = null, master = null, noiseBuf = null, level = 0.7;
const beds = {};

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = level; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
const now = () => ctx.currentTime;
function env(gain, t0, attack, hold, release, peak) {
  gain.gain.cancelScheduledValues(t0); gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  gain.gain.setValueAtTime(peak, t0 + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
}
function noise({ type = 'bandpass', freq = 2000, q = 1, attack = 0.005, hold = 0.05, release = 0.2, peak = 0.3, sweep = null, at = 0 }) {
  const t0 = now() + at, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noiseBuf; src.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t0 + attack + hold + release);
  env(g, t0, attack, hold, release, peak);
  src.connect(f).connect(g).connect(master); src.start(t0, Math.random()); src.stop(t0 + attack + hold + release + 0.05);
}
function tone({ freq = 440, to = null, type = 'sine', attack = 0.003, hold = 0.02, release = 0.3, peak = 0.2, at = 0 }) {
  const t0 = now() + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + attack + hold + release);
  env(g, t0, attack, hold, release, peak);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + attack + hold + release + 0.05);
}
const ring = (freqs, release, peak, at = 0) => freqs.forEach((f, i) => tone({ freq: f, release: release * (1 - i * 0.12), peak: peak / (1 + i * 0.6), at }));

// Recorded sounds (public/sfx, credits in CREDITS.md). A name with recordings plays one of them, a little varied in
// pitch and level so repeats don't sound copied; a name without falls back to the synthesis below.
// Each entry: files, level, and layers: other names played with it (offset in seconds).
const SFX = {
  drop: { files: ['drip1', 'drip2', 'drip3', 'drip4'], level: 0.9 },
  spark: { files: ['cut'], level: 0.5, layers: [['crackle', 0]] },
  toaster: { files: ['toaster'], level: 0.7 },
  tray: { files: ['tray'], level: 0.8 },
  slide: { files: ['slide'], level: 0.8 },
  bang: { files: ['bang'], level: 0.9 },
  locked: { files: ['locked'], level: 0.8 },
  steam: { files: ['steam'], level: 0.7, layers: [['hiss', 0.05]] },
  surge: { files: ['box'], level: 0.6, layers: [['crackle', 0.1], ['hum50', 0]] },
  peg: { files: ['creak'], level: 0.8, layers: [['pegsnap', 0.25]] },
  pegsnap: { files: ['peg'], level: 0.9 },
  crash: { files: ['crash1', 'crash2'], level: 1, layers: [['pans', 0.08], ['pans', 0.22]] },
  pans: { files: ['pans1', 'pans2'], level: 0.8 },
  freeze: { files: ['freeze'], level: 0.8 },
  cut: { files: ['cut'], level: 0.8 },
  early: { files: ['early'], level: 0.7 },
  coin: { files: ['coin'], level: 0.6 },
  valve: { files: ['valve'], level: 0.8 },
  switch: { files: ['switch_on'], level: 0.8 },
};
const buffers = {};
let loading = null;
function loadSamples() {
  if (loading || !ctx) return loading;
  const names = new Set(Object.values(SFX).flatMap((s) => s.files));
  loading = Promise.all([...names, 'rain_loop', 'room_loop', 'fridge_loop'].map((n) => fetch(`/sfx/${n}.ogg`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => ctx.decodeAudioData(b)).then((buf) => { buffers[n] = buf; })
    .catch(() => { /* a missing file: that sound keeps its synthesis */ }))).then(() => {
    // a bed that started on synthesis before the recordings arrived swaps over to them
    for (const n of ['rain', 'hum']) { const b = beds[n]; if (b && !b.rec) { const on = b.on; b.g.disconnect(); delete beds[n]; if (on) sound.bed(n, true); } }
  });
  return loading;
}
function sample(name, at = 0, gainMul = 1) {
  const s = SFX[name];
  if (!s) return false;
  const have = s.files.filter((f) => buffers[f]);
  if (!have.length) return false;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buffers[have[Math.floor(Math.random() * have.length)]];
  src.playbackRate.value = 0.96 + Math.random() * 0.08;
  g.gain.value = s.level * gainMul * (0.85 + Math.random() * 0.15);
  src.connect(g).connect(master); src.start(now() + at);
  for (const [n, dt] of s.layers || []) { if (!sample(n, at + dt, gainMul) && SOUNDS[n]) setTimeout(() => SOUNDS[n](), (at + dt) * 1000); }
  return true;
}

const SOUNDS = {
  // electrical crackle: a burst of tiny, irregular clicks of filtered noise, the way a real arc sounds
  crackle: () => { for (let i = 0; i < 14; i++) noise({ type: 'highpass', freq: 1500 + Math.random() * 4000, attack: 0.001, hold: 0.002 + Math.random() * 0.01, release: 0.01 + Math.random() * 0.03, peak: 0.15 + Math.random() * 0.35, at: Math.pow(Math.random(), 1.6) * 0.45 }); },
  hiss: () => noise({ type: 'highpass', freq: 3000, attack: 0.03, hold: 1.1, release: 0.6, peak: 0.12 }),
  hum50: () => noise({ type: 'lowpass', freq: 180, attack: 0.2, hold: 0.8, release: 0.4, peak: 0.12 }),
  drop: () => tone({ freq: 1900, to: 700, release: 0.09, peak: 0.12 }),
  spark: () => { noise({ type: 'highpass', freq: 3500, hold: 0.03, release: 0.12, peak: 0.5 }); noise({ type: 'highpass', freq: 5000, hold: 0.02, release: 0.08, peak: 0.35, at: 0.11 }); tone({ freq: 50, type: 'sawtooth', hold: 0.15, release: 0.2, peak: 0.12 }); },
  toaster: () => { tone({ freq: 140, to: 60, release: 0.12, peak: 0.5 }); ring([2100, 3300], 0.25, 0.08); },
  tray: () => ring([1130, 1710, 2890, 4020], 0.7, 0.16),
  slide: () => noise({ freq: 900, q: 0.8, attack: 0.2, hold: 0.8, release: 0.25, peak: 0.16, sweep: 1700 }),
  bang: () => { tone({ freq: 190, to: 70, release: 0.18, peak: 0.6 }); ring([520, 1340, 2260], 0.5, 0.14); },
  locked: () => { tone({ freq: 150, to: 80, release: 0.1, peak: 0.4 }); noise({ freq: 600, hold: 0.02, release: 0.06, peak: 0.2 }); },
  steam: () => noise({ type: 'highpass', freq: 2600, attack: 0.08, hold: 1.4, release: 0.5, peak: 0.26 }),
  surge: () => { tone({ freq: 100, to: 150, type: 'sawtooth', attack: 0.3, hold: 1.2, release: 0.3, peak: 0.09 }); noise({ type: 'lowpass', freq: 300, attack: 0.5, hold: 1.0, release: 0.4, peak: 0.3, sweep: 900 }); },
  peg: () => { noise({ freq: 1800, q: 3, hold: 0.01, release: 0.05, peak: 0.5 }); tone({ freq: 420, to: 180, release: 0.12, peak: 0.3 }); },
  freeze: () => { tone({ freq: 62, to: 38, attack: 0.01, hold: 0.2, release: 1.6, peak: 0.6 }); noise({ type: 'lowpass', freq: 220, hold: 0.1, release: 1.2, peak: 0.25 }); },
  cut: () => { tone({ freq: 240, to: 120, release: 0.08, peak: 0.5 }); noise({ freq: 2400, q: 2, hold: 0.008, release: 0.04, peak: 0.35 }); },
  early: () => tone({ freq: 180, to: 110, type: 'triangle', hold: 0.08, release: 0.25, peak: 0.3 }),
  saved: () => { tone({ freq: 392, release: 1.2, peak: 0.12 }); tone({ freq: 587, release: 1.4, peak: 0.1, at: 0.18 }); },
  rewind: () => noise({ freq: 400, q: 1.5, attack: 0.4, hold: 0.02, release: 0.08, peak: 0.3, sweep: 3200 }),
  send: () => tone({ freq: 660, release: 0.08, peak: 0.08 }),
};

export const sound = {
  // call from a key press or click: browsers only start audio after one
  unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); loadSamples(); },
  ready() { ensure(); return loadSamples() || Promise.resolve(); },
  play(name, gain = 1) { if (!ctx || ctx.state !== 'running') return; if (sample(name, 0, gain)) return; if (SOUNDS[name]) SOUNDS[name](); },
  // a steady layer that fades in and out: rain on the glass, the room's hum, the thread
  bed(name, on) {
    if (!ctx) return;
    if (!beds[name]) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
      const loop = (file, lvl) => { const src = ctx.createBufferSource(), gg = ctx.createGain(); src.buffer = buffers[file]; src.loop = true; gg.gain.value = lvl; src.connect(gg).connect(g); src.start(0, Math.random() * buffers[file].duration); };
      if (name === 'rain' && buffers.rain_loop) { loop('rain_loop', 1); beds[name] = { g, level: 0.5, rec: true }; }
      else if (name === 'hum' && buffers.room_loop) { loop('room_loop', 1); if (buffers.fridge_loop) loop('fridge_loop', 0.35); beds[name] = { g, level: 0.45, rec: true }; }
      else if (name === 'rain') {
        for (const [type, freq, q, lvl] of [['bandpass', 1400, 0.4, 0.5], ['highpass', 5200, 0.5, 0.22], ['lowpass', 260, 0.7, 0.5]]) {
          const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gg = ctx.createGain();
          src.buffer = noiseBuf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; gg.gain.value = lvl;
          src.connect(f).connect(gg).connect(g); src.start(0, Math.random());
        }
        beds[name] = { g, level: 0.11 };
      } else if (name === 'hum') {
        for (const [freq, lvl] of [[50, 0.5], [100, 0.22], [150, 0.06]]) { const o = ctx.createOscillator(), gg = ctx.createGain(); o.frequency.value = freq; gg.gain.value = lvl; o.connect(gg).connect(g); o.start(); }
        beds[name] = { g, level: 0.05 };
      } else if (name === 'thread') {
        for (const [freq, lvl] of [[110, 0.5], [164.8, 0.3], [220.6, 0.2]]) { const o = ctx.createOscillator(), gg = ctx.createGain(); o.type = 'triangle'; o.frequency.value = freq; gg.gain.value = lvl; o.connect(gg).connect(g); o.start(); }
        beds[name] = { g, level: 0.09 };
      } else return;
    }
    const b = beds[name];
    if (b.on === on) return;
    b.on = on; b.g.gain.cancelScheduledValues(now()); b.g.gain.setTargetAtTime(on ? b.level : 0, now(), on ? 0.4 : 0.15);
  },
  quiet() { for (const n of Object.keys(beds)) this.bed(n, false); },
  volume(v) { level = v; if (master) master.gain.value = v; },
};
