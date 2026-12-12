import * as THREE from 'three';
import { sound } from './sound.js';
import '../ui/juice.css';

// Game feel, in one place, for every level: what the camera, the clock, the picture, the sound and the words on screen
// do when something lands, when danger is near and when a key is pressed. A page attaches it once and multiplies its
// world clock by juice.scale; after that any level calls it, and most of it happens with no call at all, because it
// listens to the sound cues the levels already play (FEEL, below) and to the page's own prompt and HUD.
//
//   import { juice } from './engine/juice.js';
//   juice.attach({ camera, post, scene });               // once per page, after makePost
//   play.update(dt * juice.scale);                       // hit-stop and slow motion reach the world through this
//
//   juice.impact(k)          something heavy landed: shake, a short freeze, a low thump, dust shaken loose (k 0 to 1)
//   juice.shake(k)           add to the camera's shake (k 0 to 1; it fades by itself)
//   juice.kick(x, y, z, fov) knock the camera along its own right/up/back axes (metres) and its lens (degrees)
//   juice.hitstop(seconds)   the world stops for a few frames; the shake does not
//   juice.slowmo({ scale, hold, out })   the world runs slow, then eases back; juice.slowmo(null) ends it now
//   juice.danger(k)          call every frame while danger is near (k 0 to 1): the heartbeat quickens, the edges of
//                            the picture close in and lose colour. It lets go by itself when the calls stop.
//   juice.tense(seconds)     one held breath: a slowed whoosh and a heartbeat, for a level that slows its own clock
//   juice.flash(k)           a spark lit the room for a frame
//   juice.dust(pos, opts)    a puff of dust at a point in the room; juice.motes(k) shakes dust loose from above
//   juice.pop(el)            a word on screen arrives with a small rise
//   juice.calm = true        reduced motion: no shake, no kicks, no hit-stop, no slow motion (sound and vignette stay)
//
// From a file that should not import this one: window.dispatchEvent(new CustomEvent('bat:juice', { detail: { do: 'impact', k: 0.6 } })).
//
// Where it comes from: the trauma model of camera shake (Squirrel Eiserloh, "Juicing Your Cameras With Math", GDC 2016:
// shake = trauma squared, smooth noise, mostly rotation), camera kick and a few frames of freeze on a hit (Jan Willem
// Nijman, "The Art of Screenshake"), easing and sound on everything that moves (Jonasson and Purho, "Juice It or Lose
// It"). Kept small on purpose: a handheld camera in a real building, not an arcade. No sound here is synthesised.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (k) => k * k * (3 - 2 * k);
// smooth, never-repeating wobble in -1..1: three sines that never line up (cheaper than Perlin noise, as smooth)
const wobble = (t, s) => (Math.sin(t * 1.0 + s * 12.9) + Math.sin(t * 2.31 + s * 4.1) * 0.6 + Math.sin(t * 4.73 + s * 7.7) * 0.3) / 1.9;

// How far a full shake goes. A person holding a camera through a building coming apart: degrees and centimetres.
const MAX = { yaw: 1.3, pitch: 1.0, roll: 1.8, pos: 0.03 };   // degrees, degrees, degrees, metres
const DECAY = 1.5;        // trauma lost per second
const SPEED = 21;         // how fast the wobble runs
const SPRING = 20;        // the kick's return, critically damped

// What each sound cue does to the camera and the picture. The levels already play these sounds at the right moments
// (and the premonition films play them too), so every level gets its feel from the cues it has, with no extra calls.
// impact: shake + freeze + low thump + dust. shake/flash/kick/aberr: just that.
const FEEL = {
  collapse: { impact: 1.0 }, bolt_shear: { impact: 0.72 }, brace_hit: { impact: 0.62 }, rib_hit: { impact: 0.62 },
  tray_crash: { impact: 0.42, thump: false }, strip_land: { impact: 0.34, thump: false, flash: 0.12 }, bang: { impact: 0.45, thump: false },
  freeze: { shake: 0.55, aberr: 1, kick: [0, -0.012, 0.02, 1.4] },   // a death, or the chain winning: the picture takes the hit
  pipe_burst: { shake: 0.32 }, metal_tear: { shake: 0.3 }, groan: { shake: 0.26 }, surge: { shake: 0.16 }, shatter: { shake: 0.22, aberr: 0.4 },
  glass_crack: { shake: 0.2, aberr: 0.5 }, peg_snap: { shake: 0.16 }, toaster: { shake: 0.12 }, scrape: { shake: 0.08 },
  arc_1: { shake: 0.12, flash: 0.22 }, arc_2: { shake: 0.12, flash: 0.22 }, spark: { shake: 0.1, flash: 0.18 },
  cut: { kick: [0, 0, -0.012, -0.7] }, early: { shake: 0.1 }, locked: { shake: 0.1 }, thread_snap: { kick: [0, 0.006, -0.02, -1.0] },
};

const S = {
  camera: null, post: null, scene: null, t: 0, last: 0,
  trauma: 0, off: new THREE.Vector3(), vel: new THREE.Vector3(), fov: 0, fovV: 0,
  stop: 0, slow: null, slowK: 1,
  want: 0, hold: 0, danger: 0, beatT: 0, beat: 0, tense: 0,
  flash: 0, aberr: 0,
  pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov0: 0, moved: false,
};
const v = new THREE.Vector3(), rad = Math.PI / 180;
let reducedMedia = null;
const still = () => juice.calm || (reducedMedia && reducedMedia.matches);

// ------------------------------------------------------------------------------------------------ the camera
// The shake, the kick and the lens go on just before the frame is drawn and come off just after, so nothing that
// places the camera (the follow camera, a film, a level) ever sees them.
function put() {
  const c = S.camera; if (!c) return;
  const k = still() ? 0 : S.trauma * S.trauma, t = S.t * SPEED;
  S.moved = k > 0.0004 || S.off.lengthSq() > 1e-9 || Math.abs(S.fov) > 0.004;
  if (!S.moved) return;
  S.pos.copy(c.position); S.quat.copy(c.quaternion); S.fov0 = c.fov;
  c.rotateY(wobble(t, 1) * MAX.yaw * rad * k); c.rotateX(wobble(t, 2) * MAX.pitch * rad * k); c.rotateZ(wobble(t, 3) * MAX.roll * rad * k);
  v.set(wobble(t, 4) * MAX.pos * k + S.off.x, wobble(t, 5) * MAX.pos * k + S.off.y, S.off.z).applyQuaternion(S.quat);
  c.position.add(v);
  if (Math.abs(S.fov) > 0.004) { c.fov = S.fov0 + S.fov; c.updateProjectionMatrix(); }
}
function take() {
  const c = S.camera; if (!c || !S.moved) return;
  c.position.copy(S.pos); c.quaternion.copy(S.quat);
  if (c.fov !== S.fov0) { c.fov = S.fov0; c.updateProjectionMatrix(); }
}

// ------------------------------------------------------------------------------------------------ dust
// One small pool of soft points: a puff where something landed, motes shaken loose from overhead. Grey, dim and thin,
// lit by nothing (it takes the room's haze colour), so it never glows and never blooms.
const DUST = 320;
let dust = null;
function makeDust() {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(DUST * 3), a = new Float32Array(DUST * 2);   // a: size (m), alpha
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(a, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uColor: { value: new THREE.Color(0.32, 0.31, 0.3) }, uH: { value: 800 } },
    vertexShader: `attribute vec2 a; varying float vA; uniform float uH;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vA = a.y;
        gl_PointSize = min(a.x * uH * projectionMatrix[1][1] / max(-mv.z, 0.2), 220.0); }`,
    fragmentShader: `varying float vA; uniform vec3 uColor;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float k = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(uColor, vA * k * k); }`,
  });
  const points = new THREE.Points(g, m); points.frustumCulled = false; points.renderOrder = 8; points.name = 'juice_dust';
  const p = [];   // live particles: { i, x, y, z, vx, vy, vz, life, age, size, grow, alpha, drag }
  return { points, pos, a, p, free: Array.from({ length: DUST }, (_, i) => DUST - 1 - i) };
}
function spawn(o) {
  if (!S.scene) return;
  if (!dust) dust = makeDust();
  if (dust.points.parent !== S.scene) S.scene.add(dust.points);
  if (!dust.free.length) return;
  dust.p.push({ i: dust.free.pop(), age: 0, ...o });
}
function stepDust(dt) {
  if (!dust || !dust.p.length) { if (dust) dust.points.visible = false; return; }
  dust.points.visible = true;
  if (S.scene && S.scene.fog) dust.points.material.uniforms.uColor.value.copy(S.scene.fog.color).multiplyScalar(0.6).addScalar(0.2);
  dust.points.material.uniforms.uH.value = window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.25) * 0.5;
  for (let n = dust.p.length - 1; n >= 0; n--) {
    const q = dust.p[n]; q.age += dt;
    if (q.age >= q.life) { dust.a[q.i * 2 + 1] = 0; dust.free.push(q.i); dust.p.splice(n, 1); continue; }
    const d = Math.exp(-q.drag * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d + q.g * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.y < 0.02) { q.y = 0.02; q.vy = 0; }
    const k = q.age / q.life;
    dust.pos[q.i * 3] = q.x; dust.pos[q.i * 3 + 1] = q.y; dust.pos[q.i * 3 + 2] = q.z;
    dust.a[q.i * 2] = q.size * (1 + q.grow * k); dust.a[q.i * 2 + 1] = q.alpha * Math.min(1, k * 8) * (1 - k) * (1 - k);
  }
  dust.points.geometry.attributes.position.needsUpdate = true; dust.points.geometry.attributes.a.needsUpdate = true;
}

// ------------------------------------------------------------------------------------------------ words on screen
// The prompt wipes in from its accent bar when it finds a new thing, its key dips when pressed, a new tip rises into
// place, a result settles, and the clock ticks with the heartbeat when danger is high. All by watching the page, so
// the prompt and HUD files (and whoever is working in them) are left alone.
let uiOn = false, lastTick = 0;
const seen = new WeakMap();
function again(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function tick(gain = 0.5) { const now = performance.now(); if (now - lastTick < 140) return; lastTick = now; sound.shot('ui_tick', { gain, rate: 0.96 + Math.random() * 0.08 }); }
function changed(el, key) { const was = seen.get(el); seen.set(el, key); return was !== undefined ? was !== key : key !== ''; }
function watchUi() {
  if (uiOn || typeof MutationObserver === 'undefined') return; uiOn = true;
  const check = () => {
    const p = document.getElementById('m-prompt');
    if (p) { const key = p.hidden ? '' : `${p.children[0]?.textContent}|${p.dataset.close}`; if (changed(p, key) && key) { again(p, 'j-pop'); if (p.dataset.close === 'true') tick(0.45); } }
    const tip = document.getElementById('m-tip');
    if (tip && changed(tip, tip.textContent) && tip.textContent) again(tip, 'j-in');
    for (const id of ['m-result', 'm-card']) {
      const el = document.getElementById(id);
      if (el && changed(el, el.hidden ? '' : el.children[0]?.textContent || '') && !el.hidden) again(el, 'j-in');
    }
  };
  new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'data-close'] });
  // the key under your finger: the key cap on the prompt dips, with the click of a real switch
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const p = document.getElementById('m-prompt'), k = p && !p.hidden ? p.querySelector('.p-key') : null;
    if (!k || k.hidden || k.textContent.trim().toUpperCase() !== (e.key || '').toUpperCase()) return;
    again(k, 'j-press'); sound.shot('ui_press', { gain: 0.6 });
  }, true);
}

// ------------------------------------------------------------------------------------------------ the frame
function update(dt) {
  S.t += dt;
  // the shake lets go; a slow world shakes slowly
  S.trauma = Math.max(0, S.trauma - DECAY * dt);
  // the kick springs back (critically damped: one swing, no ringing)
  const w = SPRING;
  for (const ax of ['x', 'y', 'z']) { S.vel[ax] += (-2 * w * S.vel[ax] - w * w * S.off[ax]) * dt; S.off[ax] += S.vel[ax] * dt; }
  S.fovV += (-2 * w * 0.7 * S.fovV - w * w * 0.5 * S.fov) * dt; S.fov += S.fovV * dt;
  if (S.stop > 0) S.stop -= dt;
  if (S.slow) {
    const s = S.slow; s.t += dt;
    if (s.t < s.in) S.slowK = 1 + (s.scale - 1) * ease(s.t / s.in);
    else if (s.t < s.in + s.hold) S.slowK = s.scale;
    else if (s.t < s.in + s.hold + s.out) S.slowK = s.scale + (1 - s.scale) * ease((s.t - s.in - s.hold) / s.out);
    else { S.slow = null; S.slowK = 1; }
  }
  // danger: follows what the level last asked for, and lets go on its own a quarter of a second after the last call
  S.hold -= dt; if (S.hold <= 0) S.want = 0;
  S.tense = Math.max(0, S.tense - dt);
  const want = Math.max(S.want, S.tense > 0 ? 0.75 : 0, S.slow ? 0.6 : 0);
  S.danger += (want - S.danger) * Math.min(1, dt * (want > S.danger ? 2.2 : 1.2));
  S.beat *= Math.exp(-dt * 7);
  if (S.danger > 0.14 && S.want > 0.14) {
    S.beatT -= dt;
    if (S.beatT <= 0) {
      S.beatT = 1.05 - 0.6 * S.danger;   // 57 a minute, up to 133
      S.beat = 1; sound.shot('heartbeat', { gain: 0.3 + 0.7 * S.danger, rate: 0.95 + 0.1 * S.danger });
      if (!still()) { S.fovV -= 3.2 * S.danger; if (S.danger > 0.5) again(document.getElementById('m-clock'), 'j-tick'); }
    }
  } else S.beatT = Math.min(S.beatT, 0.25);
  S.flash = Math.max(0, S.flash - dt * 5); S.aberr = Math.max(0, S.aberr - dt * 3.2);
  const g = S.post && S.post.grade && S.post.grade.uniforms;
  if (g && g.uDanger) {
    g.uDanger.value = S.danger * (still() ? 0.85 : 0.78 + 0.22 * S.beat);
    g.uAberr.value = still() ? 0 : S.aberr * 0.05; g.uFlash.value = S.flash;
  }
  stepDust(dt);
}

export const juice = {
  calm: false, manual: false, FEEL,
  get scale() { return still() ? 1 : S.stop > 0 ? 0 : S.slowK; },
  get state() { return { trauma: S.trauma, danger: S.danger, slow: S.slowK, stop: Math.max(0, S.stop), off: S.off.toArray(), fov: S.fov }; },

  // once per page. Draws itself around post.render, so the page's loop needs no other call. Call again with a new
  // scene (the tower moves between floors) or camera.
  attach({ camera, post, scene } = {}) {
    if (camera) S.camera = camera;
    if (scene) S.scene = scene;
    if (typeof window !== 'undefined' && !reducedMedia) reducedMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (post && post !== S.post) {
      S.post = post;
      const draw = post.render.bind(post);
      post.render = (t, dt) => {
        const now = performance.now() / 1000, real = S.last ? Math.min(0.1, now - S.last) : 0; S.last = now;
        if (!juice.manual) update(real);   // a frame-by-frame recording steps it itself (juice.step)
        put();
        try { draw(t, dt); } finally { take(); }
      };
    }
    for (const [name, o] of Object.entries({ heartbeat: { gain: 0.9 }, impact: { gain: 0.8 }, whoosh: { gain: 0.7 }, ui_tick: { gain: 0.5 }, ui_press: { gain: 0.5 },
      freeze: { gain: 0.85, file: 'impact', built: 'freeze' } })) sound.add(name, o);   // the hit of a death is the recorded impact too
    sound.onPlay = (name) => { const f = FEEL[name]; if (f) juice.feel(f); };
    watchUi();
    return juice;
  },
  // what a cue does (an entry of FEEL, or one made up on the spot)
  feel(f) {
    if (f.impact) juice.impact(f.impact, { thump: f.thump !== false });
    if (f.shake) juice.shake(f.shake);
    if (f.flash) juice.flash(f.flash);
    if (f.aberr) S.aberr = Math.max(S.aberr, f.aberr);
    if (f.kick) juice.kick(...f.kick);
  },
  shake(k) { S.trauma = clamp(S.trauma + k); },
  // along the camera's own axes: x right, y up, z back (so +z pushes it away from what it looks at); fov in degrees
  kick(x = 0, y = 0, z = 0, fov = 0) {
    if (still()) return;
    // an impulse that peaks at about the asked distance, then returns
    const e = Math.E * SPRING; S.vel.x += x * e; S.vel.y += y * e; S.vel.z += z * e; S.fovV += fov * e * 0.6;
  },
  hitstop(seconds = 0.06) { if (!still()) S.stop = Math.max(S.stop, seconds); },
  slowmo(o) {
    if (!o || still()) { if (S.slow) { const s = S.slow; S.slow = { ...s, scale: S.slowK, in: 0, hold: 0, out: 0.12, t: 0 }; } return; }
    const was = !!S.slow;
    S.slow = { scale: 0.3, in: 0.08, hold: 0.6, out: 0.35, ...o, t: 0 };
    if (was) { S.slow.in = 0; return; }
    sound.shot('whoosh', { gain: 0.8, rate: 0.5 }); sound.shot('heartbeat', { gain: 0.9, rate: 0.9 }); S.beat = 1;
    juice.kick(0, 0, -0.03, -1.6);
  },
  danger(k) { S.want = clamp(k); S.hold = 0.25; },
  tense(seconds = 1) { if (S.tense <= 0) { sound.shot('whoosh', { gain: 0.7, rate: 0.5 }); sound.shot('heartbeat', { gain: 0.9, rate: 0.9 }); S.beat = 1; juice.kick(0, 0, -0.02, -1.2); } S.tense = seconds; },
  flash(k = 0.2) { if (!still()) S.flash = Math.max(S.flash, Math.min(k, 0.35)); },
  impact(k = 0.5, { thump = true, stop = true } = {}) {
    k = clamp(k);
    juice.shake(0.25 + 0.6 * k);
    if (stop && k >= 0.5) juice.hitstop(0.03 + 0.06 * k);
    S.aberr = Math.max(S.aberr, k * 0.7);
    juice.kick(0, -0.02 * k, 0.012 * k, 0.9 * k);
    if (thump && k >= 0.55) sound.shot('impact', { gain: 0.25 + 0.5 * k, rate: 1.08 - 0.2 * k });
    if (k >= 0.55) juice.motes(k);
  },
  // dust shaken loose from above, in front of the camera: thin streams that fall and drift
  motes(k = 0.6) {
    const c = S.camera; if (!c || still()) return;
    const f = c.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize(); const rx = -f.z, rz = f.x;
    const streams = Math.round(2 + 4 * k);
    for (let s = 0; s < streams; s++) {
      const d = 1.2 + Math.random() * 3.2, side = (Math.random() - 0.5) * 3.4, x = c.position.x + f.x * d + rx * side, z = c.position.z + f.z * d + rz * side, top = Math.max(c.position.y + 0.55, 2.3) + Math.random() * 0.3;
      for (let i = 0; i < 16; i++) spawn({ x: x + (Math.random() - 0.5) * 0.1, y: top - Math.random() * 0.4, z: z + (Math.random() - 0.5) * 0.1,
        vx: (Math.random() - 0.5) * 0.06, vy: -0.1 - Math.random() * 0.35, vz: (Math.random() - 0.5) * 0.06, g: -0.6, drag: 1.4,
        life: 1.4 + Math.random() * 1.2, size: 0.012 + Math.random() * 0.02, grow: 0.9, alpha: 0.28 + 0.22 * k });
    }
  },
  // a puff where something came down: pos [x, y, z]; it spreads low along the floor and hangs
  dust(pos, { n = 26, spread = 1.1, up = 0.35, size = 0.2, alpha = 0.16, life = 2.4 } = {}) {
    if (still()) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = spread * (0.35 + Math.random() * 0.65);
      spawn({ x: pos[0] + Math.cos(a) * 0.1, y: Math.max(0.04, pos[1] + Math.random() * 0.1), z: pos[2] + Math.sin(a) * 0.1,
        vx: Math.cos(a) * s, vy: up * Math.random(), vz: Math.sin(a) * s, g: 0.02, drag: 2.6,
        life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), grow: 2.2, alpha: alpha * (0.6 + Math.random() * 0.6) });
    }
  },
  pop(el, cls = 'j-in') { again(el, cls); },
  // everything back to rest (a restart, leaving a level)
  reset() { S.trauma = 0; S.off.set(0, 0, 0); S.vel.set(0, 0, 0); S.fov = S.fovV = 0; S.stop = 0; S.slow = null; S.slowK = 1; S.want = S.danger = S.tense = 0; S.flash = S.aberr = 0; },
  // for tests: advance without drawing
  step(dt) { update(dt); },
};

if (typeof window !== 'undefined') {
  window.addEventListener('bat:juice', (e) => {
    const d = e.detail || {}, fn = juice[d.do];
    if (typeof fn !== 'function' || ['attach', 'step'].includes(d.do)) return;
    if (d.args) fn(...d.args); else if (d.do === 'dust') fn(d.pos, d); else if (d.do === 'slowmo') fn(d); else fn(d.k ?? d.seconds);
  });
  window.__juice = juice;
}
