// Sound, made in the browser with the Web Audio API: no files to download. Every sound is built from noise and
// a few sine waves, shaped the way the real thing behaves (a tray rings, steam hisses, a breaker hums).
let ctx = null, master = null, dull = null, noiseBuf = null, level = 0.7;
const OPEN = 20000;   // Hz: the master filter at rest
const beds = {};
// The breaks and crashes are files (public/sfx, built by tools/sfx/make.py): glass, steel and steam need more than a
// few sine waves. Each is fetched and decoded once, when the audio starts; until then, or with no file, the built
// sound of the same kind plays instead (the name after the colon).
const FILES = { glass_crack: 'freeze', glass_tick_1: 'peg', glass_tick_2: 'peg', bolt_shear: 'bang', arc_1: 'spark', arc_2: 'spark', strip_land: 'tray', brace_hit: 'bang', rib_hit: 'bang',
  metal_tear: 'slide', groan: 'slide', collapse: 'bang', tray_crash: 'tray', scrape: 'slide', pipe_burst: 'steam', peg_snap: 'peg',
  heartbeat: 'thump', thread_snap: 'cut', relief: 'saved',     // the save moment (src/ui/savebeat.js)
  gust: 'none',   // a gust of wind (level 6): a recording only, nothing built stands in for it
  // people's voices (tools/sfx/voices.py, played by src/engine/react.js): recordings only, nothing built stands in
  scream_f_1: null, scream_f_2: null, scream_f_3: null, scream_m_1: null, scream_m_2: null, gasp_f_1: null, gasp_m_1: null, gasp_m_2: null };
const GAIN = { heartbeat: 0.9, thread_snap: 0.55, relief: 0.8, collapse: 1.0, bolt_shear: 0.9, brace_hit: 0.9, rib_hit: 0.9, pipe_burst: 0.7, tray_crash: 0.7, metal_tear: 0.7, groan: 0.7, glass_crack: 0.6, strip_land: 0.6, arc_1: 0.5, arc_2: 0.5, scrape: 0.45, peg_snap: 0.6, gust: 0.6, glass_tick_1: 0.3, glass_tick_2: 0.3,
  scream_f_1: 0.55, scream_f_2: 0.55, scream_f_3: 0.55, scream_m_1: 0.55, scream_m_2: 0.55, gasp_f_1: 0.6, gasp_m_1: 0.6, gasp_m_2: 0.6 };
const samples = {};
const KNOCKS = {}, knockLast = {};   // recordings of a material being knocked (sound.knocks)
const ALIAS = {};   // a sound whose recording has another file name (sound.add)
// Footsteps: single recorded steps for each kind of floor (public/sfx/step_<kind><n>.mp3, tools/sfx/footsteps.py),
// how many of each there are, and the level that sets them evenly loud. woodrun is the wood set's own running steps.
const STEPS = { wood: [5, 1.0], woodrun: [5, 0.9], concrete: [5, 0.8], tile: [5, 0.8], metal: [5, 1.15], rubber: [5, 0.8], stone: [6, 1.0] };
const stepBufs = {}, stepLast = {};
const hushes = new Set();   // why the rain is silent, if it is: the destruction has the room to itself
let rainBuf = null, rainSrc = null;
function loadSamples() {
  // the rain is a recording too (45 s of gentle rain on a window, looped): mild, and slow to come and go
  if (rainBuf === null) {
    rainBuf = false;
    fetch('/sfx/rain.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
      .then((buf) => { rainBuf = buf; startRain(); }).catch(() => { /* no rain */ });
  }
  for (const [kind, [n]] of Object.entries(STEPS)) {
    if (stepBufs[kind]) continue;
    stepBufs[kind] = [];
    for (let i = 1; i <= n; i++) fetch(`/sfx/step_${kind}${i}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
      .then((buf) => { stepBufs[kind].push(buf); }).catch(() => { /* that step is not heard */ });
  }
  for (const name of Object.keys(FILES)) {
    if (name in samples) continue;
    samples[name] = null;
    fetch(`/sfx/${ALIAS[name] || name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
      .then((buf) => { samples[name] = buf; }).catch(() => { /* the built sound stands in */ });
  }
}
function startRain() {
  const b = beds.rain;
  if (!b || !rainBuf || rainSrc) return;
  rainSrc = ctx.createBufferSource(); rainSrc.buffer = rainBuf; rainSrc.loop = true; rainSrc.loopStart = 0; rainSrc.loopEnd = Math.min(45, rainBuf.duration);
  rainSrc.connect(b.gate); rainSrc.start(0, Math.random() * 40);
}
function sample(name) {
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = samples[name]; src.playbackRate.value = 0.97 + Math.random() * 0.06;   // never quite the same twice
  g.gain.value = GAIN[name] ?? 0.7; src.connect(g).connect(master); src.start();
}

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = level;
  dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = OPEN; dull.Q.value = 0.5;   // wide open: nothing is filtered at rest
  master.connect(dull).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loadSamples();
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

const SOUNDS = {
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
  thump: () => tone({ freq: 58, to: 40, attack: 0.005, release: 0.22, peak: 0.6 }),
  saved: () => { tone({ freq: 392, release: 1.2, peak: 0.12 }); tone({ freq: 587, release: 1.4, peak: 0.1, at: 0.18 }); },
  rewind: () => noise({ freq: 400, q: 1.5, attack: 0.4, hold: 0.02, release: 0.08, peak: 0.3, sweep: 3200 }),
  send: () => tone({ freq: 660, release: 0.08, peak: 0.08 }),
};

// A knock, by what was hit and how hard (k, 0 to 1). Each is made fresh and a little different, so a pan that bounces
// three times does not ring the same note three times.
const HIT = {
  metal: (k, r) => { const f = 280 + r * 520; ring([f, f * 2.76, f * 5.4], 0.2 + k * 0.6, 0.13 * k); noise({ freq: 3200, hold: 0.004, release: 0.03, peak: 0.16 * k }); },
  wood: (k, r) => { noise({ freq: 600 + r * 350, q: 3, hold: 0.008, release: 0.06, peak: 0.4 * k }); tone({ freq: 170 + r * 70, to: 110, release: 0.07, peak: 0.25 * k }); },
  glass: (k, r) => { ring([2300 + r * 700, 3900 + r * 900, 6100 + r * 600], 0.1 + k * 0.2, 0.07 * k); noise({ type: 'highpass', freq: 5000, hold: 0.003, release: 0.03, peak: 0.1 * k }); },
  ceramic: (k, r) => { ring([1400 + r * 450, 2650 + r * 500], 0.08 + k * 0.12, 0.09 * k); noise({ freq: 2500, hold: 0.004, release: 0.04, peak: 0.22 * k }); },
  plastic: (k, r) => { noise({ freq: 1000 + r * 300, q: 1.4, hold: 0.01, release: 0.05, peak: 0.3 * k }); tone({ freq: 320, to: 200, release: 0.05, peak: 0.14 * k }); },
  card: (k) => noise({ type: 'lowpass', freq: 480, hold: 0.02, release: 0.09, peak: 0.45 * k }),
};
SOUNDS.shatter = () => {
  noise({ type: 'highpass', freq: 3600, attack: 0.002, hold: 0.04, release: 0.38, peak: 0.45 });
  for (let i = 0; i < 9; i++) tone({ freq: 2400 + Math.random() * 4600, release: 0.05 + Math.random() * 0.1, peak: 0.05, at: Math.random() * 0.45 });
};

export const sound = {
  // call from a key press or click: browsers only start audio after one
  unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
  play(name) {
    window.__sfxCap?.(name);   // Sound captions (src/ui/sound-caps.js) writes the ones that matter on screen
    // the game feel hears every cue, heard or not (src/engine/juice.js); it answers false when it has played the
    // recording of the thing itself in the cue's place
    if (sound.onPlay && sound.onPlay(name) === false) return;
    if (!ctx || ctx.state !== 'running') return;
    if (samples[name]) return sample(name);
    const built = SOUNDS[name] || SOUNDS[FILES[name]];
    if (built) built();
  },
  // one footstep on a kind of floor (src/engine/footsteps.js): a recording from that floor's set, never the same one
  // twice running and never at quite the same pitch. A running step is firmer and a little brighter; the wood set
  // has running recordings of its own.
  step(kind, gain = 0.4, run = false) {
    if (!ctx || ctx.state !== 'running') return;
    const set = (run && kind === 'wood' ? 'woodrun' : kind), bufs = stepBufs[set] && stepBufs[set].length ? stepBufs[set] : stepBufs.wood;
    if (!bufs || !bufs.length) return;
    let i = Math.floor(Math.random() * bufs.length);
    if (bufs.length > 1 && i === stepLast[set]) i = (i + 1) % bufs.length;
    stepLast[set] = i;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = bufs[i]; src.playbackRate.value = (run ? 1.04 : 0.96) + Math.random() * 0.08;
    g.gain.value = gain * (STEPS[set] ? STEPS[set][1] : 1); src.connect(g).connect(master); src.start();
  },
  // a recording added from outside this file: public/sfx/<file>.mp3 under `name`. With a `built` name, that built sound
  // stands in until the file has loaded; with none, nothing plays until it has.
  add(name, { gain = 0.7, file = name, built = null } = {}) {
    if (name in FILES && !ALIAS[name] && file === name) return;
    FILES[name] = built; GAIN[name] = gain; if (file !== name) ALIAS[name] = file;
    delete samples[name]; if (ctx) loadSamples();
  },
  // one recording, at a level and a speed of the caller's choosing (a heartbeat that quickens, a whoosh slowed down)
  shot(name, { gain = 1, rate = 1 } = {}) {
    window.__sfxCap?.(name);
    if (!ctx || ctx.state !== 'running' || !samples[name]) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = samples[name]; src.playbackRate.value = rate; g.gain.value = (GAIN[name] ?? 0.7) * gain; src.connect(g).connect(master); src.start();
  },
  // a loose thing knocked: a recording of that material if there are any (sound.knocks), else the built knock
  hit(kind, k) {
    if (!ctx || ctx.state !== 'running' || k < 0.02) return;
    if (sound.onHit) sound.onHit(kind, k);
    const set = (KNOCKS[kind] || []).filter((n) => samples[n]);
    if (set.length) {
      let i = Math.floor(Math.random() * set.length);
      if (set.length > 1 && set[i] === knockLast[kind]) i = (i + 1) % set.length;
      knockLast[kind] = set[i];
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = samples[set[i]]; src.playbackRate.value = 0.9 + Math.random() * 0.22;   // no two knocks at the same pitch
      g.gain.value = (GAIN[set[i]] ?? 0.7) * Math.min(1, 0.15 + k); src.connect(g).connect(master); src.start();
      return;
    }
    if (HIT[kind]) HIT[kind](Math.min(1, k), Math.random());
  },
  // the recordings that are the knock of a material ('metal', 'wood', 'glass', 'ceramic'): names given to sound.add
  knocks(kind, names) { KNOCKS[kind] = names.slice(); },
  // the world goes dull for a moment (a heavy hit close by), then comes back: k 0 to 1 how dull, seconds how long
  muffle(k = 0.8, seconds = 1) {
    if (!ctx || !dull) return;
    const t = now(), f = dull.frequency;
    f.cancelScheduledValues(t); f.setValueAtTime(Math.max(f.value, 200), t);
    f.exponentialRampToValueAtTime(3200 - 2600 * Math.min(1, Math.max(0, k)), t + 0.03);
    f.exponentialRampToValueAtTime(OPEN, t + 0.03 + Math.max(0.1, seconds));
  },
  // a steady layer that fades in and out: rain on the glass, the room's hum, the thread
  bed(name, on) {
    if (!ctx) return;
    if (!beds[name]) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
      if (name === 'rain') {
        // heard from inside, behind glass: the top is rolled off so it sits at the back, and it is only just there
        const gate = ctx.createGain(), far = ctx.createBiquadFilter(); gate.gain.value = hushes.size ? 0 : 1;
        far.type = 'lowpass'; far.frequency.value = 2800; far.Q.value = 0.5; gate.connect(far).connect(g);
        beds[name] = { g, gate, level: 0.17, rise: 3.0, fall: 1.2 };
        startRain();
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
    b.on = on; b.g.gain.cancelScheduledValues(now()); b.g.gain.setTargetAtTime(on ? b.level : 0, now(), on ? (b.rise || 0.4) : (b.fall || 0.15));
  },
  // the rain stops for a reason (the chain running, a premonition, a death card) and comes back, slowly, when every reason has gone
  hush(reason, on) {
    if (on) hushes.add(reason); else hushes.delete(reason);
    const b = beds.rain; if (!b) return;
    b.gate.gain.cancelScheduledValues(now()); b.gate.gain.setTargetAtTime(hushes.size ? 0 : 1, now(), hushes.size ? 0.35 : 2.0);
  },
  quiet() { for (const n of Object.keys(beds)) this.bed(n, false); },
  volume(v) { level = v; if (master) master.gain.value = v; },
};

// The audio is built on the first click, tap or key press anywhere on the page (browsers only start audio after one),
// so in the menus. Building it takes 0.1 to 0.3 s on a Mac, and it used to land on the frame the level started.
// src/engine/music.js says when something deadly is on screen (its dark cue is playing): the rain stops for it
if (typeof window !== 'undefined') window.addEventListener('bat:deadly', (e) => sound.hush('deadly', !!e.detail?.on));
if (typeof window !== 'undefined') for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, () => sound.unlock(), { capture: true, once: true, passive: true });
