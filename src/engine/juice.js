import * as THREE from 'three';
import { sound } from './sound.js';
import { music } from './music.js';
import { steps } from './footsteps.js';
import '../ui/juice.css';

// Game feel, in one place, for every level: what the camera, the clock, the picture, the sound and the words on screen
// do when you move, when you use something, when something lands and when danger is near. A page attaches it once and
// multiplies its world clock by juice.scale; after that most of it happens with no call at all, because it listens to
// the sound cues the levels already play (FEEL, below), to the player's own steps and to the page's prompt and HUD.
//
//   import { juice } from './engine/juice.js';
//   juice.attach({ camera, post, scene, play });         // once per page, after makePost
//   play.update(dt * juice.scale);                       // hit-stop and slow motion reach the world through this
//
// FIVE LEVELS. What a moment gets depends on how much it matters; each level adds to the ones below it.
//   juice.level(1)  whisper  something noticed (a prompt found, a hint changed): a faint tick. Nothing moves.
//   juice.level(2)  touch    your own hand did something (a key on a prompt, an answer picked): a click under the
//                            finger, the lens leans in a hair, a ring and sparks of light where you touched.
//   juice.level(3)  beat     it worked (a switch is off, someone comes with you, a knot is cut, the door opens): a soft
//                            knock on the camera, light at the edges of the picture, the sound of the thing itself.
//   juice.level(4)  hit      something came down near you: shake, a flash, the colours split, grain, dust, lights dip.
//   juice.level(5)  slam     something that kills: level 4 at full, the world stops for a few frames, the picture
//                            streaks from its middle, the sound goes dull for a second, a low rumble carries on.
//   Options for any level: { k: 0..1 how hard within the level, from: [x, y, z] where it came from (the camera is
//   knocked away from it), at: [x, y, z] | element where the ring goes, glow: 'warm' | 'cold' | 'red', sound: false }
//
// THE PIECES, for a level that wants one of them alone:
//   juice.impact(k)          the scale under levels 4 and 5 (k 0 to 1)
//   juice.shake(k)           add to the camera's shake (it fades by itself); juice.rumble(k, seconds) a low one that holds
//   juice.kick(x, y, z, fov) knock the camera along its own right/up/back axes (metres) and its lens (degrees)
//   juice.knock(from, k)     the same, away from a place in the room
//   juice.hitstop(seconds)   the world stops for a few frames; the shake does not
//   juice.slowmo({ scale, hold, out })   the world runs slow (film bars close in, the edges streak), then eases back
//   juice.danger(k)          call every frame while danger is near (k 0 to 1): the heartbeat quickens, the edges of
//                            the picture close in and lose colour, the clock runs hot. It lets go when the calls stop.
//   juice.tense(seconds)     one held breath: a gasp, a slowed whoosh and a heartbeat, for a level that slows itself
//   juice.hold(k)            call every frame while a key is held (k 0 to 1): the key fills, the lens tightens
//   juice.flash(k)           a spark lit the room for a frame; juice.dip(k, seconds) the lights dip and flicker
//   juice.blur(k)            the picture streaks out from its middle; juice.glow(kind, k) light at its edges
//   juice.muffle(seconds)    the world's sound goes dull and comes back
//   juice.push({ fov, seconds })   a slow push of the lens (a title card)
//   juice.ping(at, kind) / juice.burst(at)   a ring / sparks of light at a place on screen or in the room
//   juice.dust(pos, opts)    a puff of dust at a point in the room; juice.motes(k) shakes dust loose from above
//   juice.pop(el)            a word on screen arrives with a small rise
//   juice.calm = true        reduced motion: no shake, kicks, hit-stop, slow motion or streaks (sound and light stay)
//
// From a file that should not import this one: window.dispatchEvent(new CustomEvent('bat:juice', { detail: { do: 'level', args: [3, { glow: 'warm' }] } })).
//
// Where it comes from: the trauma model of camera shake (Squirrel Eiserloh, "Juicing Your Cameras With Math", GDC 2016:
// shake = trauma squared, smooth noise, mostly rotation), camera kick and a few frames of freeze on a hit (Jan Willem
// Nijman, "The Art of Screenshake"), easing, sound and a reaction on everything the player touches (Jonasson and
// Purho, "Juice It or Lose It"; Steve Swink, "Game Feel"). Kept to what a camera in a real building does: a handheld
// camera, a lens, light and sound. Every sound here is a recording (CREDITS.md); none is synthesised.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (k) => k * k * (3 - 2 * k);
const jit = (a) => (Math.random() * 2 - 1) * a;
// smooth, never-repeating wobble in -1..1: three sines that never line up (cheaper than Perlin noise, as smooth)
const wobble = (t, s) => (Math.sin(t * 1.0 + s * 12.9) + Math.sin(t * 2.31 + s * 4.1) * 0.6 + Math.sin(t * 4.73 + s * 7.7) * 0.3) / 1.9;
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// How far a full shake goes. A person holding a camera through a building coming apart: degrees and centimetres.
const MAX = { yaw: 1.5, pitch: 1.2, roll: 2.1, pos: 0.036 };   // degrees, degrees, degrees, metres
const DECAY = 1.5;        // trauma lost per second
const SPEED = 21;         // how fast the wobble runs
const SPRING = 20;        // the kick's return, critically damped
const LEVEL = { whisper: 1, touch: 2, beat: 3, hit: 4, slam: 5 };

// What each sound cue does. The levels already play these sounds at the right moments (and the premonition films play
// them too), so every level gets its feel from the cues it has, with no extra calls. One entry per cue:
//   slam / hit: k   level 5 / level 4, k how hard within it       beat / touch / whisper: k   levels 3, 2, 1
//   and on top: shake, rumble [k, seconds], flash, dip, glow, thump: false (the cue is its own low end), rewind
const FEEL = {
  // 5: what kills
  collapse: { slam: 1.0, rumble: [0.9, 3.2] }, bolt_shear: { slam: 0.5 }, brace_hit: { slam: 0.3 }, rib_hit: { slam: 0.3 },
  freeze: { slam: 0.15, thump: false, glow: 'red' },   // a death in play, or the chain winning: the picture takes the hit
  // 4: what lands near you
  tray_crash: { hit: 0.8, thump: false }, bang: { hit: 0.7, thump: false }, strip_land: { hit: 0.6, thump: false, flash: 0.12 }, pipe_burst: { hit: 0.55, thump: false },
  shatter: { hit: 0.5, thump: false }, glass_crack: { hit: 0.4, thump: false }, metal_tear: { hit: 0.45, thump: false, rumble: [0.5, 1.4] }, groan: { shake: 0.2, rumble: [0.7, 2.4] },
  peg_snap: { hit: 0.25, thump: false }, toaster: { hit: 0.12, thump: false }, arc_1: { hit: 0.15, thump: false, flash: 0.24, dip: 0.5 }, arc_2: { hit: 0.15, thump: false, flash: 0.24, dip: 0.5 },
  spark: { hit: 0.1, thump: false, flash: 0.18 }, surge: { shake: 0.14, dip: 0.9 },
  // 3: what worked
  cut: { beat: 0.6, glow: 'cold' }, thread_snap: { beat: 0.8, glow: 'warm' }, saved: { beat: 1, glow: 'warm' }, relief: { beat: 0.4, glow: 'warm' }, rewind: { rewind: 1 },
  // 2: what answered your hand
  early: { touch: 0.9, shake: 0.14, glow: 'red', sound: false }, locked: { touch: 0.7, shake: 0.1, sound: false }, scrape: { touch: 0.4, shake: 0.08, sound: false }, drop: { touch: 0.2, sound: false },
  // 1: what was noticed
  send: { whisper: 0.6, sound: false },
};

// Recordings (public/sfx, CREDITS.md "Game feel"). name: [level, file, built]: with a file, the recording goes under
// that cue name; with a built name, that built sound stands in until the recording has loaded.
// The levels were set by measuring the files against the game's own (13 Dec): takes of one thing are evened out
// (some files are 6 dB quieter than their twins), a key press peaks about where a footstep does, a tick 5 dB under
// that, the low hit sits at the level of the break it goes under, and the death's hit is 2 dB under the collapse.
const REC = {
  heartbeat: [0.9], impact: [0.62], impact2: [1.0], whoosh: [0.7], gasp: [0.6], cloth: [0.45], cloth2: [0.7], cloth3: [0.6], bump: [0.6],
  ui_tick: [0.65], ui_tick2: [1.0], ui_tick3: [1.4], ui_press: [1.0], ui_press2: [1.8],
  switch: [1.4], switch2: [0.6], pickup: [0.7], setdown: [0.7], door_slide: [0.6],
  knock_metal1: [0.6], knock_metal2: [0.6], knock_wood1: [0.55], knock_wood2: [0.7], knock_glass1: [0.6], knock_glass2: [0.42], knock_glass3: [0.5],
  knock_ceramic1: [0.6], knock_ceramic2: [0.42], knock_ceramic3: [0.4],
  freeze: [0.7, 'impact', 'freeze'], drop: [0.5, 'drop', 'drop'], cut: [0.7, 'cut', 'cut'], early: [0.7, 'early', 'early'], locked: [0.7, 'early', 'locked'],
  rewind: [0.6, 'rewind', 'rewind'], toaster: [0.7, 'toaster', 'toaster'], surge: [0.45, 'surge', 'surge'], send: [0.65, 'ui_tick2', 'send'], saved: [0.5, 'whoosh', 'saved'],
};
// what a loose thing sounds like when it is knocked, by what it is made of (src/engine/loose.js names the material)
const KNOCK = { metal: ['knock_metal1', 'knock_metal2'], wood: ['knock_wood1', 'knock_wood2'], glass: ['knock_glass1', 'knock_glass2', 'knock_glass3'], ceramic: ['knock_ceramic1', 'knock_ceramic2', 'knock_ceramic3'],
  // no recordings of their own: a hard plastic case knocks like light wood, and a tyre, a ball or paper lands as a dull bump
  plastic: ['knock_wood1'], card: ['bump'] };
// one of a few recordings of the same thing, never the same one twice running, never at quite the same pitch
const lastOf = {};
function vary(names, { gain = 1, rate = 1, spread = 0.06 } = {}) {
  let i = Math.floor(Math.random() * names.length);
  if (names.length > 1 && i === lastOf[names[0]]) i = (i + 1) % names.length;
  lastOf[names[0]] = i;
  sound.shot(names[i], { gain, rate: rate * (1 + jit(spread)) });
}
const TICKS = ['ui_tick', 'ui_tick2', 'ui_tick3'], PRESSES = ['ui_press', 'ui_press2'], THUMPS = ['impact', 'impact2'], CLOTH = ['cloth', 'cloth2', 'cloth3'];
// what using a thing sounds like, read from the words on its prompt ("Pick up", "Switch off", "Come with me")
const USE = [
  [/\b(pick|take|grab|lift)\b/i, () => vary(['pickup'], { gain: 0.9 })],
  [/\b(set|put|place|leave)\b/i, () => vary(['setdown'], { gain: 0.9 })],
  [/\b(switch|turn|flip|unplug|call|press)\b/i, () => vary(['switch', 'switch2'], { gain: 0.9 })],
  [/\b(come|wait|follow|stay|talk|go)\b/i, () => vary(CLOTH, { gain: 0.7, spread: 0.12 })],
];

const S = {
  camera: null, post: null, scene: null, play: null, before: null, t: 0, last: 0, seed: 0,
  trauma: 0, rumble: 0, rumbleT: 0, off: new THREE.Vector3(), vel: new THREE.Vector3(), fov: 0, fovV: 0,
  push: null, pushFov: 0, stop: 0, slow: null, slowK: 1,
  want: 0, hold: 0, danger: 0, beatT: 0, beat: 0, tense: 0,
  flash: 0, aberr: 0, blur: 0, grit: 0, dip: null, muffle: 0,
  // moving: the dip of each step, the roll into a sideways step, the lens at a jog, the lean toward a thing in reach
  bob: 0, bobV: 0, tilt: 0, tiltV: 0, lean: 0, runFov: 0, focus: 0, focusWant: 0, side: 1, lastSpeed: 0, bumpAt: 0, stopAt: 0,
  held: 0, heldT: 0, heldFov: 0,
  pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov0: 0, moved: false,
};
const v = new THREE.Vector3(), f = new THREE.Vector3(), q4 = new THREE.Quaternion(), rad = Math.PI / 180;
let reducedMedia = null, wired = false;
const still = () => juice.calm || (reducedMedia && reducedMedia.matches);

// ------------------------------------------------------------------------------------------------ the camera
// The shake, the kick, the step and the lens go on just before the frame is drawn and come off just after, so nothing
// that places the camera (the follow camera, a film, a level) ever sees them.
function put() {
  const c = S.camera; if (!c) return;
  const calm = still(), k = calm ? 0 : S.trauma * S.trauma, r = calm ? 0 : S.rumble + 0.22 * S.held, t = S.t * SPEED + S.seed, slow = S.t * 6.3 + S.seed;
  const fov = calm ? S.pushFov : S.fov + S.pushFov + S.runFov + S.focus + S.heldFov, roll = calm ? 0 : S.lean + S.tilt, y = calm ? 0 : S.bob;
  S.moved = k > 0.0004 || r > 0.002 || S.off.lengthSq() > 1e-9 || Math.abs(fov) > 0.004 || Math.abs(roll) > 1e-5 || Math.abs(y) > 1e-5;
  if (!S.moved) return;
  S.pos.copy(c.position); S.quat.copy(c.quaternion); S.fov0 = c.fov;
  // the fast shake of a hit, and under it the slow heavy sway of something big still moving
  c.rotateY((wobble(t, 1) * MAX.yaw * k + wobble(slow, 6) * 0.3 * r) * rad);
  c.rotateX((wobble(t, 2) * MAX.pitch * k + wobble(slow, 7) * 0.35 * r) * rad);
  c.rotateZ((wobble(t, 3) * MAX.roll * k + wobble(slow, 8) * 0.55 * r) * rad + roll);
  v.set(wobble(t, 4) * MAX.pos * k + S.off.x, wobble(t, 5) * MAX.pos * k + wobble(slow, 9) * 0.008 * r + S.off.y + y, S.off.z).applyQuaternion(S.quat);
  c.position.add(v);
  if (Math.abs(fov) > 0.004) { c.fov = S.fov0 + fov; c.updateProjectionMatrix(); }
}
function take() {
  const c = S.camera; if (!c || !S.moved) return;
  c.position.copy(S.pos); c.quaternion.copy(S.quat);
  if (c.fov !== S.fov0) { c.fov = S.fov0; c.updateProjectionMatrix(); }
}

// ------------------------------------------------------------------------------------------------ moving
// Level 1 feel for the thing the player does most: walk. Each of the player's own footfalls (the same moment its
// recording plays, src/engine/footsteps.js) dips the camera a few millimetres and rolls it a hair toward that foot;
// a jog opens the lens a little; a sideways step leans into it; stopping from a jog carries on for an instant; walking
// into something knocks back. Small enough to feel and not to see.
// is the camera riding with the player's own walk (not a card, a fixed shot, a pause, or someone on the floor)
const walking = () => { const p = S.play, a = p && p.player; return !!(a && S.camera && p.active && !p.frozen && !p.cinema && !a.locked && !a.down); };
function footfall(actor, run = 0, weight = 1) {
  if (!S.play || actor !== S.play.player || still() || !walking()) return;
  S.side = -S.side;
  S.bobV -= (0.085 + 0.15 * run) * (0.6 + 0.4 * weight);
  S.tiltV += S.side * (0.28 + 0.5 * run) * rad * 4;
}
function move(dt) {
  const p = S.play, a = p && p.player, c = S.camera;
  const on = walking();
  const sp = on ? a.moving : 0, want = on ? a.vel.length() : 0;
  const run = on ? clamp((sp - a.speed * 1.1) / Math.max(0.2, a.jogSpeed - a.speed * 1.1)) : 0;
  S.runFov += (run * 2.4 - S.runFov) * Math.min(1, dt * 2.6);
  let side = 0;
  if (on && sp > 0.2) { c.getWorldDirection(f); side = a.vel.x * -f.z + a.vel.y * f.x; }   // metres a second to the camera's right
  S.lean += (clamp(side / 2.6, -1, 1) * -0.5 * rad - S.lean) * Math.min(1, dt * 3.5);
  if (on) {
    // pulled up short: from a jog to nothing in a stride
    if (S.lastSpeed > a.speed * 1.25 && sp < S.lastSpeed - 9 * dt && want < 0.4 && S.t - S.stopAt > 0.6) { S.stopAt = S.t; juice.kick(0, -0.004, -0.014, 0.5); vary(CLOTH, { gain: 0.35, spread: 0.15 }); }
    // walked into something: the body stops, the camera takes it
    if (want > 1.1 && sp < want * 0.35 && S.lastSpeed > 1.0 && S.t - S.bumpAt > 0.7) { S.bumpAt = S.t; juice.kick(jit(0.004), -0.003, 0.012, 0.6); juice.shake(0.12); vary(['bump'], { gain: 0.14 + 0.1 * clamp(S.lastSpeed / 3) }); }
  }
  S.lastSpeed = sp;
  // near a thing you can use, the lens leans in a little toward it
  S.focus += ((still() ? 0 : S.focusWant) - S.focus) * Math.min(1, dt * 5);
  // a key held on something: the lens tightens with it and the hand trembles
  S.heldT -= dt;
  if (S.heldT <= 0 && S.held > 0) { S.held = Math.max(0, S.held - dt * 4); const key = document.querySelector('#m-prompt .p-key'); if (key) key.style.setProperty('--j-hold', `${Math.round(S.held * 100)}%`); }
  S.heldFov += (-2.8 * S.held - S.heldFov) * Math.min(1, dt * 8);
}

// ------------------------------------------------------------------------------------------------ dust
// One small pool of soft points: a puff where something landed, motes shaken loose from overhead. Grey, dim and thin,
// lit by nothing (it takes the room's haze colour), so it never glows and never blooms.
const DUST = 420;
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

// ------------------------------------------------------------------------------------------------ light over the picture
// One layer over the canvas (under the words): film bars that close in while time runs slow, a glow at the edges of
// the picture, and the rings and sparks of light that answer a touch. DOM and CSS, so they cost the room nothing.
let fx = null;
function layer() {
  if (fx || typeof document === 'undefined') return fx;
  fx = document.createElement('div'); fx.id = 'juice-fx'; fx.setAttribute('aria-hidden', 'true');
  fx.innerHTML = '<i class="j-bar t"></i><i class="j-bar b"></i><i class="j-glow"></i>';
  // straight after the canvas, so it is over the picture and under every word on screen
  const canvas = S.post && S.post.composer && S.post.composer.renderer ? S.post.composer.renderer.domElement : null;
  if (canvas && canvas.parentNode) canvas.insertAdjacentElement('afterend', fx); else document.body.appendChild(fx);
  return fx;
}
// where on the page a thing is: an element (its middle), a point in the room, or { x, y } in pixels
function spot(at) {
  if (!at) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  if (at instanceof Element) { const r = at.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  if (Array.isArray(at) || at.isVector3) {
    if (!S.camera) return null;
    if (Array.isArray(at)) v.fromArray(at); else v.copy(at);
    v.project(S.camera); if (v.z > 1) return null;
    return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight };
  }
  return at;
}
function spark(cls, at, vars = {}) {
  const p = spot(at); if (!p || !layer()) return null;
  if (fx.childElementCount > 60) return null;
  const el = document.createElement('i'); el.className = cls; el.style.left = `${p.x.toFixed(1)}px`; el.style.top = `${p.y.toFixed(1)}px`;
  for (const [k, val] of Object.entries(vars)) el.style.setProperty(k, val);
  el.addEventListener('animationend', () => el.remove(), { once: true });
  fx.appendChild(el);
  return el;
}

// ------------------------------------------------------------------------------------------------ words on screen
// The prompt wipes in from its accent bar when it finds a new thing, its key dips and throws a ring when pressed and
// fills while held, an answer you pick flashes as it goes, a new tip rises into place, and the clock ticks with the
// heartbeat and runs hot when danger is high. All by watching the page, so the prompt and HUD files (and whoever is
// working in them) are left alone.
let uiOn = false, lastTick = 0;
const seen = new WeakMap();
// the last key pressed on a prompt and what its prompt said it does. `left` and `qLeft` count the frames in which a sound
// from the level still belongs to that press (frames, not milliseconds: the level answers a key in its next step)
const used = { left: 0, verb: '', qLeft: 0 };
const taking = () => !S.play || (S.play.input ? S.play.input.enabled !== false : true) && !S.play.frozen;   // is the game taking keys (not paused, not in a menu)
// the clock on screen: the tower's, on a page that has it (the lift builds a level's HUD for its film sets, hidden),
// else a level's
const clockEl = () => document.getElementById('t-clock') || document.getElementById('m-clock');
function again(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function tick(gain = 0.5) { const now = performance.now(); if (now - lastTick < 110) return; lastTick = now; vary(TICKS, { gain }); }
function changed(el, key) { const was = seen.get(el); seen.set(el, key); return was !== undefined ? was !== key : key !== ''; }
const shownKey = (letter) => (window.__access ? window.__access.show(letter) : letter);
function watchUi() {
  if (uiOn || typeof MutationObserver === 'undefined') return; uiOn = true;
  const check = () => {
    const p = document.getElementById('m-prompt');
    if (p) {
      const key = p.hidden ? '' : `${p.children[0]?.textContent}|${p.dataset.close}`;
      if (changed(p, key) && key) { again(p, 'j-pop'); if (p.dataset.close === 'true') tick(0.45); }
      S.focusWant = !p.hidden && p.dataset.close === 'true' ? -1.1 : 0;
    }
    for (const id of ['m-tip', 't-tip']) { const tip = document.getElementById(id); if (tip && changed(tip, tip.textContent) && tip.textContent) again(tip, 'j-in'); }
    for (const id of ['m-choice', 'choice']) { const c = document.getElementById(id); if (c && changed(c, c.hidden ? '' : 'open') && !c.hidden) tick(0.4); }
  };
  new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'data-close'] });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || !taking()) return;
    if (e.code === 'KeyQ') used.qLeft = 8;
    // the key under your finger: the key cap on the prompt dips and throws a ring, with the click of a real switch
    const p = document.getElementById('m-prompt'), k = p && !p.hidden ? p.querySelector('.p-key') : null;
    const letter = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : '';
    if (k && !k.hidden && letter && k.textContent.trim().toUpperCase() === String(shownKey(letter)).toUpperCase()) {
      used.left = 8; used.verb = p.querySelector('.p-act')?.textContent || '';
      again(k, 'j-press'); juice.level(2, { at: k });
    }
    // an answer picked: its row flashes where it stood as the list goes
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (n) for (const sel of ['#m-choice li', '#choice p']) {
      const rows = document.querySelectorAll(sel), row = rows[+n[1] - 1];
      if (!row || row.closest('[hidden]')) continue;
      const r = row.getBoundingClientRect(); if (!r.width || !layer()) continue;
      const ghost = document.createElement('i'); ghost.className = 'j-picked';
      Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
      fx.appendChild(ghost); juice.level(2, { at: { x: r.left + 18, y: r.top + r.height / 2 } });
    }
  }, true);
}

// ------------------------------------------------------------------------------------------------ the frame
// The camera's springs: the kick and the lens spring back (critically damped: one swing, no ringing); the step's dip and
// roll are a little under-damped, so each footfall is one soft bounce. Stepped a 60th of a second at a time at most:
// springs this stiff, stepped whole, blow up on any frame longer than about 40 ms (a hitch, a slow laptop, a tab coming
// back), and the picture goes black.
function springs(dt) {
  const n = Math.min(8, Math.max(1, Math.ceil(dt * 60 - 1e-3))), h = dt / n, w = SPRING;
  for (let i = 0; i < n; i++) {
    for (const ax of ['x', 'y', 'z']) { S.vel[ax] += (-2 * w * S.vel[ax] - w * w * S.off[ax]) * h; S.off[ax] += S.vel[ax] * h; }
    S.fovV += (-2 * w * 0.7 * S.fovV - w * w * 0.5 * S.fov) * h; S.fov += S.fovV * h;
    S.bobV += (-2 * 0.55 * 15 * S.bobV - 225 * S.bob) * h; S.bob += S.bobV * h;
    S.tiltV += (-2 * 0.6 * 13 * S.tiltV - 169 * S.tilt) * h; S.tilt += S.tiltV * h;
  }
  if (!Number.isFinite(S.off.x + S.off.y + S.off.z + S.vel.x + S.vel.y + S.vel.z + S.fov + S.fovV + S.bob + S.bobV + S.tilt + S.tiltV)) {
    S.off.set(0, 0, 0); S.vel.set(0, 0, 0); S.fov = S.fovV = S.bob = S.bobV = S.tilt = S.tiltV = 0;
  }
}

function update(dt) {
  S.t += dt;
  if (used.left > 0) used.left -= 1;
  if (used.qLeft > 0) used.qLeft -= 1;
  // the shake lets go; a slow world shakes slowly
  S.trauma = Math.max(0, S.trauma - DECAY * dt);
  S.rumbleT -= dt; if (S.rumbleT <= 0) S.rumble = Math.max(0, S.rumble - dt * 0.9);
  springs(dt);
  if (S.push) { const p = S.push; p.t += dt; S.pushFov = p.fov * ease(Math.min(1, p.t / p.seconds)); if (p.t >= p.seconds) S.push = null; }
  else if (S.pushFov) { S.pushFov *= Math.exp(-dt * 5); if (Math.abs(S.pushFov) < 0.004) S.pushFov = 0; }
  if (S.stop > 0) S.stop -= dt;
  if (S.slow) {
    const s = S.slow; s.t += dt;
    if (s.t < s.in) S.slowK = 1 + (s.scale - 1) * ease(s.t / s.in);
    else if (s.t < s.in + s.hold) S.slowK = s.scale;
    else if (s.t < s.in + s.hold + s.out) S.slowK = s.scale + (1 - s.scale) * ease((s.t - s.in - s.hold) / s.out);
    else { S.slow = null; S.slowK = 1; }
  }
  move(dt);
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
      S.beat = 1; sound.shot('heartbeat', { gain: 0.28 + 0.55 * S.danger, rate: 0.95 + 0.1 * S.danger });
      if (!still()) { S.fovV -= 3.2 * S.danger; if (S.danger > 0.5) again(clockEl(), 'j-tick'); }
    }
  } else S.beatT = Math.min(S.beatT, 0.25);
  const clock = typeof document !== 'undefined' ? clockEl() : null;
  if (clock) clock.classList.toggle('j-hot', S.danger > 0.62 && S.want > 0.5);
  S.flash = Math.max(0, S.flash - dt * 5); S.aberr = Math.max(0, S.aberr - dt * 3.2); S.blur = Math.max(0, S.blur - dt * 3.4); S.grit = Math.max(0, S.grit - dt * 2.2);
  // the lights dip: down at once, stuttering, then back (a brown-out, not a blackout)
  let dip = 0;
  if (S.dip) { const d = S.dip; d.t += dt; const u = d.t / d.len; if (u >= 1) S.dip = null; else dip = d.k * 0.42 * (1 - u * u) * (hash(Math.floor(S.t * 23) + d.seed) > 0.42 ? 1 : 0.3); }
  // the sound comes back from dull
  if (S.muffle > 0) { S.muffle -= dt; if (S.muffle <= 0) music.duck('juice', false); }
  // film bars and streaking edges while time runs slow or a breath is held
  const slowed = !still() && (S.slow || S.tense > 0);
  if (fx) fx.classList.toggle('j-slow', !!slowed);
  const g = S.post && S.post.grade && S.post.grade.uniforms;
  if (g && g.uDanger) {
    g.uDanger.value = S.danger * (still() ? 0.85 : 0.78 + 0.22 * S.beat);
    g.uAberr.value = still() ? 0 : S.aberr * 0.05; g.uFlash.value = S.flash - dip;
    if (g.uBlur) g.uBlur.value = still() ? 0 : Math.max(S.blur, S.slow ? (1 - S.slowK) * 0.5 : 0, S.tense > 0 ? 0.25 : 0);
    if (g.uGrit) g.uGrit.value = S.grit;
  }
  stepDust(dt);
}

export const juice = {
  calm: false, manual: false, FEEL, LEVEL,
  get scale() { return still() ? 1 : S.stop > 0 ? 0 : S.slowK; },
  get state() { return { trauma: S.trauma, rumble: S.rumble, danger: S.danger, slow: S.slowK, stop: Math.max(0, S.stop), off: S.off.toArray(), fov: S.fov, bob: S.bob, lean: S.lean, runFov: S.runFov, focus: S.focus, held: S.held, blur: S.blur, dip: !!S.dip, muffle: S.muffle, push: S.pushFov }; },

  // once per page. Draws itself around post.render, so the page's loop needs no other call. Call again with a new
  // scene (the tower moves between floors), camera or play. before(t, dt): something the page draws itself with the
  // camera where the picture will see it (the lift draws the floor beyond its doors into a picture of its own).
  attach({ camera, post, scene, play, before } = {}) {
    if (camera) S.camera = camera;
    if (before !== undefined) S.before = before;
    if (scene) S.scene = scene;
    if (play) S.play = play;
    if (typeof window !== 'undefined' && !reducedMedia) reducedMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (post && post !== S.post) {
      S.post = post;
      const draw = post.render.bind(post);
      post.render = (t, dt) => {
        const now = performance.now() / 1000, real = S.last ? Math.min(0.1, now - S.last) : 0; S.last = now;
        if (!juice.manual) update(real);   // a frame-by-frame recording steps it itself (juice.step)
        put();
        try { if (S.before) S.before(t, dt); draw(t, dt); } finally { take(); }
      };
    }
    if (!wired) {   // the recordings are named once, however many times a page attaches (a new play, a new scene)
      wired = true;
      for (const [name, [gain, file, built]] of Object.entries(REC)) sound.add(name, { gain, file: file || name, built: built || null });
      for (const [kind, names] of Object.entries(KNOCK)) sound.knocks(kind, names);
    }
    sound.onPlay = heard;
    // a loose thing knocked hard near you is felt as well as heard
    sound.onHit = (kind, k) => { if (k > 0.45) juice.shake(0.05 + 0.1 * Math.min(1, k)); };
    steps.onStep = footfall;
    layer(); watchUi();
    return juice;
  },

  // ---- the five levels
  level(n, o = {}) {
    if (typeof n === 'string') n = LEVEL[n] || 1;
    const k = clamp(o.k ?? 0.5);
    if (n <= 1) { if (o.sound !== false) tick(0.25 + 0.3 * k); return; }
    if (n === 2) {
      if (o.sound !== false) vary(PRESSES, { gain: 0.45 + 0.3 * k });
      juice.kick(jit(0.002), jit(0.002), -0.004 - 0.005 * k, -0.25 - 0.35 * k);
      if (o.at) { juice.ping(o.at, 'touch'); juice.burst(o.at, 5); }
      if (o.glow) juice.glow(o.glow, 0.35 + 0.3 * k);
      return;
    }
    if (n === 3) {
      juice.kick(jit(0.003), 0.003 + jit(0.002), -0.012 - 0.01 * k, -0.6 - 0.7 * k);
      juice.glow(o.glow || 'warm', 0.5 + 0.5 * k);
      juice.ping(o.at || null, 'beat'); if (o.at) juice.burst(o.at, 9);
      if (o.sound) vary([o.sound], { gain: 0.8 });
      return;
    }
    juice.impact(n === 4 ? 0.2 + 0.32 * k : 0.6 + 0.4 * k, o);
  },
  // what a cue does (an entry of FEEL, or one made up on the spot)
  feel(e) {
    const o = { thump: e.thump !== false, glow: e.glow, sound: e.sound, from: e.from, at: e.at };
    if (e.slam !== undefined) juice.level(5, { ...o, k: e.slam });
    else if (e.hit !== undefined) juice.level(4, { ...o, k: e.hit });
    else if (e.beat !== undefined) juice.level(3, { ...o, k: e.beat });
    else if (e.touch !== undefined) juice.level(2, { ...o, k: e.touch });
    else if (e.whisper !== undefined) juice.level(1, { ...o, k: e.whisper });
    if (e.impact) juice.impact(e.impact, o);
    if (e.shake) juice.shake(e.shake);
    if (e.rumble) juice.rumble(e.rumble[0], e.rumble[1]);
    if (e.flash) juice.flash(e.flash);
    if (e.dip) juice.dip(e.dip);
    if (e.aberr) S.aberr = Math.max(S.aberr, e.aberr);
    if (e.kick) juice.kick(...e.kick);
    if (e.glow && e.slam !== undefined) juice.glow(e.glow, 0.9);
    if (e.rewind) juice.rewind();
  },
  // levels 4 and 5 on one scale: k 0 to 1. Each thing joins in as k passes it.
  impact(k = 0.5, { thump = true, stop = true, from = null } = {}) {
    k = clamp(k); S.seed = Math.random() * 100;   // no two hits shake the same way
    juice.shake((0.2 + 0.66 * k) * (1 + jit(0.12)));
    S.aberr = Math.max(S.aberr, 0.25 + k * 0.75); S.grit = Math.max(S.grit, 0.3 + 0.7 * k);
    if (from) juice.knock(from, 0.4 + 0.6 * k); else juice.kick(jit(0.008) * k, -0.022 * k, 0.014 * k, 1.0 * k);
    if (k >= 0.55) juice.dip(0.3 + 0.7 * k, 0.25 + 0.6 * k);   // the building jolts hard enough for the lights to feel it
    if (k >= 0.45) juice.motes(k);
    if (stop && k >= 0.55) juice.hitstop(0.035 + 0.075 * (k - 0.55) / 0.45);
    if (k >= 0.6) { juice.blur(0.5 + 0.5 * k); juice.rumble(0.25 + 0.5 * k, 0.5 + 1.3 * k); }
    if (k >= 0.75) juice.muffle(0.6 + 1.3 * (k - 0.75) / 0.25, k);   // only the heaviest leave the ears dull
    if (thump && k >= 0.5) vary(THUMPS, { gain: 0.25 + 0.55 * k, rate: 1.1 - 0.22 * k, spread: 0.05 });
  },
  shake(k) { S.trauma = clamp(S.trauma + k); },
  rumble(k = 0.5, seconds = 1.5) { if (still()) return; S.rumble = Math.max(S.rumble, clamp(k)); S.rumbleT = Math.max(S.rumbleT, seconds); },
  // along the camera's own axes: x right, y up, z back (so +z pushes it away from what it looks at); fov in degrees
  kick(x = 0, y = 0, z = 0, fov = 0) {
    if (still()) return;
    // an impulse that peaks at about the asked distance, then returns
    const e = Math.E * SPRING; S.vel.x += x * e; S.vel.y += y * e; S.vel.z += z * e; S.fovV += fov * e * 0.6;
  },
  // knocked away from a place in the room: from [x, y, z] or a Vector3
  knock(from, k = 0.5) {
    const c = S.camera; if (!c || still()) return;
    if (Array.isArray(from)) v.fromArray(from); else v.copy(from);
    v.sub(c.position).negate(); const d = v.length(); if (d < 1e-4) return;
    v.multiplyScalar(1 / d).applyQuaternion(q4.copy(c.quaternion).invert());   // into the camera's own axes
    const far = clamp(1.4 - d / 9, 0.25, 1), m = 0.034 * k * far;
    juice.kick(v.x * m, v.y * m * 0.6 - 0.008 * k, v.z * m, 1.1 * k * far);
  },
  hitstop(seconds = 0.06) { if (!still()) S.stop = Math.max(S.stop, seconds); },
  slowmo(o) {
    if (!o || still()) { if (S.slow) { const s = S.slow; S.slow = { ...s, scale: S.slowK, in: 0, hold: 0, out: 0.12, t: 0 }; } return; }
    const was = !!S.slow;
    S.slow = { scale: 0.3, in: 0.08, hold: 0.6, out: 0.35, ...o, t: 0 };
    if (was) { S.slow.in = 0; return; }
    breath(); juice.kick(0, 0, -0.03, -1.6);
  },
  danger(k) { S.want = clamp(k); S.hold = 0.25; },
  tense(seconds = 1) { if (S.tense <= 0) { breath(); juice.kick(0, 0, -0.02, -1.2); } S.tense = seconds; },
  hold(k) { S.held = clamp(k); S.heldT = 0.2; const key = document.querySelector('#m-prompt .p-key'); if (key) key.style.setProperty('--j-hold', `${Math.round(S.held * 100)}%`); },
  flash(k = 0.2) { if (!still()) S.flash = Math.max(S.flash, Math.min(k, 0.35)); },
  dip(k = 0.6, seconds = 0.5) { if (!still()) S.dip = { k: clamp(k), len: seconds, t: 0, seed: Math.floor(Math.random() * 1000) }; },
  blur(k = 0.6) { if (!still()) S.blur = Math.max(S.blur, clamp(k)); },
  muffle(seconds = 1, k = 0.8) { if (seconds <= 0) return; sound.muffle?.(clamp(k), seconds); music.duck('juice', true); S.muffle = Math.max(S.muffle, seconds * 0.7); },
  // light at the edges of the picture: 'warm' it worked, 'cold' something was cut or went out, 'red' it went wrong
  glow(kind = 'warm', k = 0.6) {
    if (!layer()) return;
    const g = fx.querySelector('.j-glow'); g.dataset.kind = kind; g.style.setProperty('--k', clamp(k).toFixed(2)); again(g, 'on');
  },
  push(o) { S.push = o && !still() ? { fov: -2, seconds: 3, ...o, t: 0 } : null; },
  // a ring of light where something was touched (at: an element, a point in the room, { x, y } px; none: mid-screen)
  ping(at, kind = 'touch') { if (!still()) spark(`j-ring ${kind}`, at); },
  // sparks of light thrown from a point
  burst(at, n = 6) {
    if (still()) return;
    const a0 = Math.random() * 360;
    for (let i = 0; i < n; i++) spark('j-dash', at, { '--a': `${(a0 + i * 360 / n + jit(14)).toFixed(0)}deg`, '--d': `${(26 + Math.random() * 30).toFixed(0)}px`, '--w': `${(7 + Math.random() * 9).toFixed(0)}px` });
  },
  // the chain running backwards: the picture smears and splits like tape pulled back over the head
  rewind() { S.aberr = Math.max(S.aberr, 1.3); juice.blur(0.8); S.grit = 1; juice.glow('cold', 0.5); juice.kick(0, 0, 0.02, 1.6); },
  // dust shaken loose from above, in front of the camera: thin streams that fall and drift
  motes(k = 0.6) {
    const c = S.camera; if (!c || still()) return;
    c.getWorldDirection(f); f.y = 0; f.normalize(); const rx = -f.z, rz = f.x;
    const streams = Math.round(2 + 5 * k);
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
  // everything back to rest (a restart, leaving a level). A title's slow push is left to finish.
  reset() {
    S.trauma = S.rumble = S.rumbleT = 0; S.off.set(0, 0, 0); S.vel.set(0, 0, 0); S.fov = S.fovV = 0; S.stop = 0; S.slow = null; S.slowK = 1; S.want = S.danger = S.tense = 0;
    S.flash = S.aberr = S.blur = S.grit = 0; S.dip = null; S.bob = S.bobV = S.tilt = S.tiltV = 0; S.held = 0;
    if (S.muffle > 0) { S.muffle = 0; music.duck('juice', false); }
  },
  // for tests: advance without drawing
  step(dt) { update(dt); },
};

// time slows: a sharp breath in, a slowed whoosh, one heartbeat
function breath() {
  sound.shot('whoosh', { gain: 0.8, rate: 0.5 }); sound.shot('heartbeat', { gain: 0.9, rate: 0.9 }); sound.shot('gasp', { gain: 0.55, rate: 0.96 + Math.random() * 0.08 }); S.beat = 1;
  juice.blur(0.5);
}
// every cue the game plays comes through here first (src/engine/sound.js). Returning false keeps the cue silent,
// because the recording of the thing itself was played in its place.
function heard(name) {
  if (name === 'send' || name === 'cut') {
    // a key was just pressed on a prompt: what the level plays for it is the sound of that thing being used
    if (used.left > 0 && used.verb) {
      const hit = USE.find(([re]) => re.test(used.verb)); used.left = 0;
      if (hit) { hit[1](); juice.level(3, { k: 0.3, glow: name === 'cut' ? 'cold' : 'warm', at: document.querySelector('#m-prompt:not([hidden])') }); return false; }
    }
    // Q: your partner is sent somewhere
    if (name === 'send' && used.qLeft > 0) { used.qLeft = 0; sound.shot('whoosh', { gain: 0.32, rate: 1.5 + jit(0.1) }); juice.level(2, { sound: false, k: 0.6 }); return false; }
  }
  const e = FEEL[name]; if (e) juice.feel(e);
  return undefined;
}

if (typeof window !== 'undefined') {
  window.addEventListener('bat:juice', (e) => {
    const d = e.detail || {}, fn = juice[d.do];
    if (typeof fn !== 'function' || ['attach', 'step'].includes(d.do)) return;
    if (d.args) fn(...d.args); else if (d.do === 'dust') fn(d.pos, d); else if (d.do === 'slowmo') fn(d); else fn(d.k ?? d.seconds);
  });
  window.__juice = juice;
}
