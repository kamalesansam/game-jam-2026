// Sound with the Web Audio API, from real recordings only (public/sfx: Kenney CC0 and the Oculus Audio Pack, CC BY 4.0,
// credited in CREDITS.md). Nothing is synthesized: a sound plays once its recording has loaded, and a cue with no
// recording of its own borrows the nearest one listed below.
let ctx = null, master = null, level = 0.7, loading = null;
const buffers = {};
const beds = {};
const wanted = new Set();   // beds asked for before their recordings arrived: they start once the files are in

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = level; master.connect(ctx.destination);
  return ctx;
}
const now = () => ctx.currentTime;
const lastPlay = {};   // when each name last started, for the repeat gap below
const GAP = 0.12;      // seconds: a repeat of the same name sooner than this is dropped, so a burst cannot stutter

// Each name: the recordings it picks from (one at random, a little varied in pitch and level, so repeats don't sound
// copied), its level, and layers: other names played with it, each offset in seconds. Each name is chosen for the
// material that makes the sound. No name plays a door hinge.
const SFX = {
  drop: { files: ['drip1', 'drip2', 'drip3', 'drip4'], level: 0.9 },                    // a water drop: a plink
  spark: { files: ['switch_on'], level: 0.45 },                                          // an electric spark: a switch click
  surge: { files: ['switch_on'], level: 0.55 },                                          // a power surge: an electric click
  toaster: { files: ['toaster'], level: 0.7 },                                           // a short metal click
  tray: { files: ['tray'], level: 0.8 },                                                 // a dull, heavy thud on a hard floor
  freeze: { files: ['tray'], level: 0.8 },                                               // something heavy lands, or someone falls: the same thud
  slide: { files: ['slide'], level: 0.8 },                                               // a scrape
  bang: { files: ['bang'], level: 0.9 },                                                 // a hard knock that rings
  locked: { files: ['locked'], level: 0.8 },                                             // a metal latch or clamp
  steam: { files: ['valve'], level: 0.6 },                                               // a steam release: the valve's puff
  peg: { files: ['peg'], level: 0.7, layers: [['pans', 0.05]] },                         // a metal hook letting go: a thump, then the clatter
  crash: { files: ['crash1', 'crash2'], level: 1, layers: [['pans', 0.08], ['pans', 0.22]] },   // metal falling: a thump and pans
  glass: { files: ['crash1', 'crash2'], level: 0.9 },                                    // glass landing: the thump alone, with no metal ring
  snap: { files: ['cut'], level: 0.7 },                                                  // glass cracking: a short bright snap
  pans: { files: ['pans1', 'pans2'], level: 0.8 },                                       // a metal pan or a cast-iron skillet
  box: { files: ['box'], level: 0.6 },                                                   // cardboard: a soft knock that bounces
  cut: { files: ['cut'], level: 0.8 },
  early: { files: ['early'], level: 0.7 },                                               // a small tick: a light piece touching down
  coin: { files: ['coin'], level: 0.6 },
  valve: { files: ['valve'], level: 0.8 },
  switch: { files: ['switch_on'], level: 0.8 },
  // cues with no recording of their own: a switch click for a request sent, a coin for a save, a slide for a rewind
  send: { files: ['switch_on'], level: 0.35 },
  saved: { files: ['coin'], level: 0.6 },
  rewind: { files: ['slide'], level: 0.5 },
  // the leads' feet: a recorded shoe on wood for each step, a faster set for a run, and a landing after a jump.
  // step2 and steprun2 are the partner's feet: the same recordings, sent quieter (footsteps.js gives the gain)
  step: { files: ['step_walk1', 'step_walk2', 'step_walk3', 'step_walk4', 'step_walk5'], level: 0.9 },
  steprun: { files: ['step_run1', 'step_run2', 'step_run3', 'step_run4', 'step_run5'], level: 0.9 },
  step2: { files: ['step_walk1', 'step_walk2', 'step_walk3', 'step_walk4', 'step_walk5'], level: 0.9 },
  steprun2: { files: ['step_run1', 'step_run2', 'step_run3', 'step_run4', 'step_run5'], level: 0.9 },
  land: { files: ['step_land1', 'step_land2'], level: 0.9 },
  // the premonitions' breaks and falls: real recordings from Pixabay (credited in CREDITS.md), decoded from mp3
  glass_crack: { files: ['glass_crack'], level: 0.6 },
  bolt_shear: { files: ['bolt_shear'], level: 0.9 },
  arc_1: { files: ['arc_1'], level: 0.5 },
  arc_2: { files: ['arc_2'], level: 0.5 },
  peg_snap: { files: ['peg_snap'], level: 0.6 },
  strip_land: { files: ['strip_land'], level: 0.6 },
  metal_tear: { files: ['metal_tear'], level: 0.7 },
  brace_hit: { files: ['brace_hit'], level: 0.9 },
  rib_hit: { files: ['rib_hit'], level: 0.9 },
  groan: { files: ['groan'], level: 0.7 },
  collapse: { files: ['collapse'], level: 1.0 },
  scrape: { files: ['scrape'], level: 0.45 },
  pipe_burst: { files: ['pipe_burst'], level: 0.7 },
  tray_crash: { files: ['tray_crash'], level: 0.7 },
};
// the steady layers: each a recording that loops, with its level in the mix. There is no room hum: the player asked for
// the engine-like drone to go from every chapter, the lobby and the premonitions, so sound.bed('hum', ...) does nothing
const BEDS = {
  rain: { loops: [['rain_loop', 1]], level: 0.5 },
};
const MP3 = new Set(['glass_crack', 'bolt_shear', 'arc_1', 'arc_2', 'peg_snap', 'strip_land', 'metal_tear', 'brace_hit', 'rib_hit', 'groan', 'collapse', 'scrape', 'pipe_burst', 'tray_crash']);
const FILES = [...new Set([
  ...Object.values(SFX).flatMap((s) => s.files),
  ...Object.values(BEDS).flatMap((b) => b.loops.map(([f]) => f)),
])];

function loadSamples() {
  if (loading || !ctx) return loading;
  loading = Promise.all(FILES.map((n) => fetch(`/outro/sfx/${n}.${MP3.has(n) ? 'mp3' : 'ogg'}`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => ctx.decodeAudioData(b)).then((buf) => { buffers[n] = buf; })
    .catch(() => { /* a missing file: that sound stays silent */ }))).then(() => {
    for (const n of [...wanted]) setBed(n, true);   // a bed asked for while the files loaded starts now
  });
  return loading;
}
function sample(name, at = 0, gainMul = 1) {
  const s = SFX[name];
  const have = s ? s.files.filter((f) => buffers[f]) : [];
  if (!have.length) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buffers[have[Math.floor(Math.random() * have.length)]];
  src.playbackRate.value = 0.96 + Math.random() * 0.08;
  g.gain.value = s.level * gainMul * (0.85 + Math.random() * 0.15);
  src.connect(g).connect(master); src.start(now() + at);
  for (const [n, dt] of s.layers || []) sample(n, at + dt, gainMul);
}
// a bed's loops start silent once their recordings are in; until then there is no bed to fade in
function openBed(name) {
  const spec = BEDS[name], loops = spec ? spec.loops.filter(([f]) => buffers[f]) : [];
  if (!loops.length) return null;
  const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
  for (const [f, lvl] of loops) {
    const src = ctx.createBufferSource(), gg = ctx.createGain();
    src.buffer = buffers[f]; src.loop = true; gg.gain.value = lvl;
    src.connect(gg).connect(g); src.start(0, Math.random() * buffers[f].duration);
  }
  beds[name] = { g, level: spec.level, on: false };
  return beds[name];
}
function setBed(name, on) {
  if (!ctx || !BEDS[name]) return;
  if (on) wanted.add(name); else wanted.delete(name);
  const b = beds[name] || (on ? openBed(name) : null);
  if (!b || b.on === on) return;
  b.on = on; b.g.gain.cancelScheduledValues(now()); b.g.gain.setTargetAtTime(on ? b.level : 0, now(), on ? 0.4 : 0.15);
}

export const sound = {
  // call from a key press or click: browsers only start audio after one
  unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); loadSamples(); },
  ready() { ensure(); return loadSamples() || Promise.resolve(); },
  play(name, gain = 1) {
    if (!ctx || ctx.state !== 'running') return;
    if (lastPlay[name] !== undefined && now() - lastPlay[name] < GAP) return;   // a repeat inside the gap: dropped
    lastPlay[name] = now();
    sample(name, 0, gain);
  },
  // a steady layer that fades in and out: rain on the glass
  bed: setBed,
  quiet() { for (const n of [...wanted]) setBed(n, false); },
  volume(v) { level = v; if (master) master.gain.value = v; },
};
