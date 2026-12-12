// The ending, after the last level (the studio): /ending.html
// 1. A card tells the player they did well (it also covers the loading).
// 2. Everyone they saved is together in the studio, laughing: the four strangers from the skywalk, Grace, Joel,
//    Frank and Claire. Sam and Tanu watch from the side; nobody in the group knows what the two of them did.
// 3. The picture goes slowly to black.
// 4. "Fin", with two choices: Play again (level 1) or Main lobby (the home screen).
// Space, Enter or Escape skips straight to "Fin". ?fast shortens every beat (for checking).
import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { loadRoom } from './engine/room.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { makePlay } from './play.js';
import { Actor } from './engine/actor.js';
import { loadPerson } from './engine/people.js';
import { sound } from './engine/sound.js';
import { contactShadows, applyLook } from './levels/look.js';

const q = new URLSearchParams(location.search);
const FAST = q.has('fast');
const CARD = FAST ? 1 : 5;        // seconds the "you did well" card stays, at least
const SCENE = FAST ? 6 : 21;      // seconds of the reunion before the fade begins
const FADE = FAST ? 2 : 5.5;      // seconds the picture takes to go black
const AGAIN = '/skywalk.html?play', LOBBY = '/';
const SAVED = ['stranger_technician', 'grace', 'stranger_office', 'joel', 'claire', 'stranger_courier', 'frank', 'stranger_cleaner'];
const CAPTIONS = [
  [1.2, 6.2, 'The four from the skywalk. Grace. Joel. Frank. Claire.'],
  [7.4, 13.2, 'A pebble, a drop of water, a clip, a flask, a coaster. That is all it would have taken.'],
  [14.4, 20.4, 'And small things are all it took to bring them here.'],
];

// ------------------------------------------------------------ the words on screen (red, black and silver)
const css = document.createElement('style');
css.textContent = `
  /* the game's gothic face (the same file the title intro uses: UnifrakturCook Bold, SIL Open Font License 1.1) for the big words; small text stays plain so it reads at a glance */
  @font-face { font-family: "UnifrakturCook"; src: url("/fonts/unifraktur-cook-700.woff2") format("woff2"); font-weight: 700; font-display: block; }
  #end-black { position: fixed; inset: 0; background: #070606; opacity: 1; z-index: 10; pointer-events: none; }
  #end-card, #end-fin { position: fixed; inset: 0; z-index: 12; display: grid; place-content: center; text-align: center; padding: 6vh 8vw; box-sizing: border-box; font-family: var(--font-ui, "Segoe UI", Arial, sans-serif); color: #e6e6e6; transition: opacity 1.4s ease; }
  #end-card .k, #end-fin .k { margin: 0 0 1.6vh; color: #d02a32; font-size: clamp(0.8rem, 1.3vw, 1rem); font-weight: 700; letter-spacing: 0.3em; text-transform: uppercase; }
  #end-card .k { margin: 0 0 1vh; font-family: "UnifrakturCook", Georgia, "Times New Roman", serif; font-size: clamp(1.5rem, 2.8vw, 2.4rem); letter-spacing: 0.02em; text-transform: none; }
  #end-card h1 { margin: 0; font-family: "UnifrakturCook", Georgia, "Times New Roman", serif; font-size: clamp(3.2rem, 8vw, 6rem); font-weight: 700; line-height: 1.05; letter-spacing: 0.01em; color: #e9e9e9; }
  #end-card .s { margin: 3vh auto 0; max-width: 34em; font-size: clamp(1rem, 1.7vw, 1.25rem); line-height: 1.5; color: #b8b8b8; }
  #end-card .w { margin: 5vh 0 0; font-size: 0.9rem; color: #858585; min-height: 1.3em; }
  #end-cap { position: fixed; left: 0; right: 0; bottom: 9vh; z-index: 5; margin: 0; padding: 0 10vw; text-align: center; font-family: var(--font-ui, "Segoe UI", Arial, sans-serif); font-size: clamp(1.05rem, 1.9vw, 1.45rem); line-height: 1.45; color: #ececec; text-shadow: 0 2px 14px #000, 0 0 3px #000; opacity: 0; transition: opacity 0.9s ease; pointer-events: none; }
  #end-skip { position: fixed; right: 3vw; bottom: 4vh; z-index: 13; margin: 0; font-family: var(--font-ui, "Segoe UI", Arial, sans-serif); font-size: 0.8rem; letter-spacing: 0.08em; color: #858585; pointer-events: none; }
  #end-fin { opacity: 0; }
  #end-fin[hidden], #end-card[hidden], #end-skip[hidden] { display: none; }
  #end-fin h2 { margin: 0; font-family: "UnifrakturCook", Georgia, "Times New Roman", serif; font-size: clamp(5.5rem, 16vw, 12rem); font-weight: 700; letter-spacing: 0.02em; color: #dcdcdc; line-height: 1; }
  #end-fin .row { display: flex; gap: 2.2vw; justify-content: center; margin: 6vh 0 0; flex-wrap: wrap; }
  #end-fin button { font: inherit; font-size: clamp(1rem, 1.5vw, 1.15rem); font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; padding: 0.95em 2.2em; border-radius: 2px; cursor: pointer; transition: background 0.15s, color 0.15s, border-color 0.15s; }
  #end-fin #again { background: #d02a32; color: #fff; border: 1px solid #d02a32; }
  #end-fin #again:hover, #end-fin #again:focus-visible { background: #e8404a; border-color: #e8404a; outline: none; }
  #end-fin #lobby { background: transparent; color: #dcdcdc; border: 1px solid #8a8a8a; }
  #end-fin #lobby:hover, #end-fin #lobby:focus-visible { background: #dcdcdc; color: #070606; border-color: #dcdcdc; outline: none; }
  #end-fin .h { margin: 3.4vh 0 0; font-size: 0.85rem; color: #858585; }
`;
document.head.append(css);
const el = (tag, id, html) => { const e = document.createElement(tag); if (id) e.id = id; if (html) e.innerHTML = html; document.body.append(e); return e; };
const black = el('div', 'end-black');
const card = el('div', 'end-card', '<p class="k">By a Thread</p><h1>You did well.</h1><p class="s">Eight people went home tonight. Not one of them knows how close it was.</p><p class="w"></p>');
const cap = el('p', 'end-cap');
const skipHint = el('p', 'end-skip', 'Space skips');
const fin = el('div', 'end-fin', '<h2>Fin</h2><div class="row"><button id="again" type="button">Play again</button><button id="lobby" type="button">Main lobby</button></div><p class="h">Thank you for playing By a Thread.</p>');
fin.hidden = true;
const wait = card.querySelector('.w');
document.getElementById('again').addEventListener('click', () => location.assign(AGAIN));
document.getElementById('lobby').addEventListener('click', () => location.assign(LOBBY));

// ------------------------------------------------------------ the room
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.06);
const camera = new THREE.PerspectiveCamera(54, 1, 0.05, 120);

const state = { phase: 'card', t: 0, ready: false, cardT: 0 };   // card -> scene -> fade -> fin
let total = 1 + SAVED.length + 1, loaded = 0;
const step = (label) => { loaded += 1; wait.textContent = state.ready ? '' : `${label} ${Math.min(loaded, total)} of ${total}`; };

const room = await loadRoom('studio', renderer, () => {});
roomLook(room, { renderer, scene });
const fx = addRoomFx(room);
scene.add(room.group);

// where everyone stands: a horseshoe in the open floor in front of the bar, open to the camera in the south-west corner
const C = new THREE.Vector3(-2.3, 0, 1.95);
const d = new THREE.Vector3(0.784, 0, -0.62).normalize();          // from the camera towards the group
const side = new THREE.Vector3(-d.z, 0, d.x);                       // across the picture
const spot = (back, across) => [C.x + d.x * back + side.x * across, C.z + d.z * back + side.z * across];
const leadSpots = [spot(-1.95, 0.62), spot(-1.95, -0.62)];
room.data.spots = { ...(room.data.spots || {}), start_a: [leadSpots[0][0], 0, leadSpots[0][1]], start_b: [leadSpots[1][0], 0, leadSpots[1][1]] };

const post = makePost(renderer, scene, camera, {});
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const play = await makePlay({ canvas, camera, room, scene });
applyLook({ renderer, scene, post, room }, {});
step('Bringing everyone together:');

// ------------------------------------------------------------ the people
// Ten people at once: the big skin textures are made smaller before they ever reach the graphics card.
const MAX_TEX = 1536, small = new WeakSet();
async function shrink(model) {
  const jobs = [];
  model.traverse((m) => {
    if (!m.isMesh) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const tex = m.material[k], img = tex && tex.image;
      if (!img || small.has(tex) || !img.width || Math.max(img.width, img.height) <= MAX_TEX || typeof createImageBitmap !== 'function') continue;
      small.add(tex);
      const s = MAX_TEX / Math.max(img.width, img.height);
      jobs.push(createImageBitmap(img, { resizeWidth: Math.round(img.width * s), resizeHeight: Math.round(img.height * s), resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        .then((bm) => { if (tex.image === img) { tex.image = bm; tex.needsUpdate = true; if (img.close) img.close(); } else bm.close(); })
        .catch(() => { /* this texture stays at its own size */ }));
    }
  });
  await Promise.all(jobs);
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k) => k * k * (3 - 2 * k);
const people = [];
function person(a, lead) {
  const b = {};
  a.root.traverse((o) => {
    if (!o.isBone) return;
    if (o.name === 'Bip01_Spine1') b.s1 = o; else if (o.name === 'Bip01_Spine2') b.s2 = o; else if (o.name === 'Bip01_Neck') b.neck = o;
    else if (o.name === 'Bip01_Head') b.head = o; else if (o.name === 'Bip01_L_Clavicle') b.cl = o; else if (o.name === 'Bip01_R_Clavicle') b.cr = o;
    else if (o.name === 'Bip01_L_UpperArm') b.ual = o; else if (o.name === 'Bip01_R_UpperArm') b.uar = o;
    else if (o.name === 'Bip01_L_Forearm') b.fal = o; else if (o.name === 'Bip01_R_Forearm') b.far = o;
  });
  if (a.look) a.look.ph.idle = Math.random();   // nobody breathes in step
  // how each one laughs: head back or bent over (lean), and what the hands do (0 nothing, 1 a hand to the mouth, 2 both hands to the belly)
  const n = people.length;
  const p = { a, b, lead, home: a.facing, yaw: 0, L: 0, g: 0, on: false, next: 0, until: 0, f: 4.1 + Math.random() * 1.2, ph: Math.random() * 6.28,
    lean: [-1, 0.9, -0.5, 1.3, -0.9, 0.5, -1.1, 1.0][n % 8], hands: lead ? 0 : [2, 1, 0, 2, 1, 0, 1, 2][n % 8], gaze: null, gazeT: 0 };
  people.push(p); return p;
}
async function bring(id, at, lead = false) {
  const a = new Actor(id, play.physics, at[0], at[1]);
  const p = await loadPerson(id);
  await shrink(p.model);
  a.setModel(p.model, p.clips, p.height); a.id = p.id;
  a.teleport(at[0], at[1], Math.atan2(C.x - at[0], C.z - at[1]));
  scene.add(a.root); play.actors.push(a);
  return person(a, lead);
}
// the saved, round the horseshoe (the back of it faces the camera)
for (let i = 0; i < SAVED.length; i++) {
  const th = (-105 + (210 * i) / (SAVED.length - 1)) * Math.PI / 180;
  await bring(SAVED[i], spot(1.0 * Math.cos(th) + (i % 2 ? 0.1 : -0.04), 1.45 * Math.sin(th)));
  step('Bringing everyone together:');
}
// the two leads, at the near side with their backs to us: we watch with them
await shrink(play.player.model);
play.player.teleport(leadSpots[0][0], leadSpots[0][1], Math.atan2(C.x - leadSpots[0][0], C.z - leadSpots[0][1]));
person(play.player, true);
await bring(play.player.id === 'tanu' ? 'sam' : 'tanu', leadSpots[1], true);
step('Bringing everyone together:');

// light for faces: the room's own light is baked, so the people get a warm key, a cool rim and a little fill
const key = new THREE.SpotLight(0xffd9b0, 60, 12, 0.75, 0.6, 1.6);
key.position.set(...((p) => [p[0], 3.3, p[1]])(spot(-1.3, 1.7))); key.target.position.set(C.x, 1.2, C.z); scene.add(key, key.target);
const rim = new THREE.SpotLight(0x9cc4ff, 70, 12, 0.8, 0.7, 1.6);
rim.position.set(...((p) => [p[0], 3.1, p[1]])(spot(2.7, -0.9))); rim.target.position.set(C.x, 1.3, C.z); scene.add(rim, rim.target);
const fill = new THREE.PointLight(0xffe6cf, 5, 9, 2); scene.add(fill);
scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a2622, 1.0));
const shade = contactShadows(play.actors, scene, { floorY: 0.04, strength: 1 });

// ------------------------------------------------------------ laughing (laid over the idle pose, every frame)
const UP = new THREE.Vector3(0, 1, 0), lx = new THREE.Vector3(), fw = new THREE.Vector3();
const qp = new THREE.Quaternion(), ql = new THREE.Quaternion(), ax = new THREE.Vector3();
// turn a bone about an axis given in the room's own directions
function turn(bone, axis, angle) {
  if (!bone || !angle) return;
  bone.parent.getWorldQuaternion(qp);
  ax.copy(axis).applyQuaternion(qp.invert()).normalize();
  bone.quaternion.premultiply(ql.setFromAxisAngle(ax, angle));
}
function live(p, dt, t, all) {
  const a = p.a;
  // who they are looking at: the middle of the group, or one of the others
  if (t >= p.gazeT) {
    p.gazeT = t + 2.2 + Math.random() * 3.2;
    const others = people.filter((o) => o !== p && !o.lead);
    p.gaze = Math.random() < 0.3 ? null : others[Math.floor(Math.random() * others.length)];
  }
  const tx = p.gaze ? p.gaze.a.pos.x : C.x, tz = p.gaze ? p.gaze.a.pos.z : C.z;
  const want = Math.atan2(tx - a.pos.x, tz - a.pos.z);
  // the feet stay where they are: the body turns a little and the head does the rest
  const body = p.home + THREE.MathUtils.clamp(wrap(want - p.home), -0.3, 0.3) * 0.5;
  a.facing += wrap(body - a.facing) * Math.min(1, dt * 1.4);
  a.update(dt);
  p.yaw += (THREE.MathUtils.clamp(wrap(want - a.facing), -0.6, 0.6) - p.yaw) * Math.min(1, dt * 2.4);
  // a laugh comes in bursts; near the end everyone is in it together. The leads only smile along: a little of it
  if (!p.on && t >= p.next) { p.on = true; p.until = t + 1.3 + Math.random() * 1.7; }
  if (p.on && t >= p.until) { p.on = false; p.next = t + (all ? 0.25 : 0.7 + Math.random() * 2.4); }
  const aim = (p.on ? 1 : 0.12) * (p.lead ? 0.35 : 1);
  p.L += (aim - p.L) * Math.min(1, dt * (p.on ? 6 : 3));
  const L = p.L, s = Math.sin(t * p.f * 6.2832 + p.ph), kick = Math.max(0, s) ** 2;   // short kicks: ha, ha, ha
  lx.set(Math.cos(a.facing), 0, -Math.sin(a.facing)); fw.set(Math.sin(a.facing), 0, Math.cos(a.facing));
  turn(p.b.neck, UP, p.yaw * 0.35); turn(p.b.head, UP, p.yaw * 0.65);
  turn(p.b.s1, lx, (0.085 * p.lean + 0.045 * kick) * L);
  turn(p.b.s2, lx, (0.085 * p.lean + 0.04 * kick) * L);
  turn(p.b.neck, lx, (p.lean > 0 ? 0.04 : -0.07) * L);
  turn(p.b.head, lx, ((p.lean > 0 ? 0.02 : -0.2) + 0.08 * kick) * L);
  turn(p.b.head, fw, 0.07 * L * Math.sin(t * 1.1 + p.ph));
  turn(p.b.cl, fw, 0.14 * L * kick); turn(p.b.cr, fw, -0.14 * L * kick);
  a.root.position.y += 0.01 * L * kick;
  // the hands join in when the laugh takes hold, and drop again after it
  p.g += ((p.on && p.hands ? 1 : 0) - p.g) * Math.min(1, dt * (p.on ? 3 : 1.6));
  const g = ease(p.g);
  if (g > 0.001 && p.hands === 1) {   // a hand comes up to the mouth
    turn(p.b.uar, lx, -0.6 * g); turn(p.b.far, lx, -2.05 * g); turn(p.b.uar, UP, 0.5 * g);
  } else if (g > 0.001 && p.hands === 2) {   // both hands to the belly
    turn(p.b.uar, lx, -0.22 * g); turn(p.b.far, lx, (-1.25 + 0.06 * kick) * g); turn(p.b.uar, UP, 0.55 * g);
    turn(p.b.ual, lx, -0.22 * g); turn(p.b.fal, lx, (-1.25 + 0.06 * kick) * g); turn(p.b.ual, UP, -0.55 * g);
  }
}

// ------------------------------------------------------------ the shot: a slow push in, past the two leads
const P0 = spot(-3.0, 0.03), P1 = spot(-2.3, -0.03), lookAt = new THREE.Vector3();
function shot(t) {
  const k = ease(Math.min(1, t / (SCENE + FADE)));
  camera.position.set(P0[0] + (P1[0] - P0[0]) * k + 0.012 * Math.sin(t * 0.7), 1.62 - 0.1 * k + 0.008 * Math.sin(t * 0.9 + 1), P0[1] + (P1[1] - P0[1]) * k);
  lookAt.set(C.x + d.x * 0.35, 1.36 - 0.03 * k, C.z + d.z * 0.35);
  camera.lookAt(lookAt);
  fill.position.copy(camera.position); fill.position.y += 0.3;
}

// ------------------------------------------------------------ the laughter
// A real recording of a room full of people laughing (public/sfx/group_laugh1.ogg and group_laugh2.ogg, by tim.kahn on
// Freesound, CC BY 4.0, credited in CREDITS.md). It is played from this page so the shared sound list stays as it is.
// The two takes overlap so the laughter rolls on, it swells when the whole group laughs together, and it goes down
// with the picture.
const laughter = (() => {
  let ctx = null, out = null, next = 0, vol = 0.58;
  const takes = [], playing = new Set();
  try {
    const v = { master: 80, effects: 80, ...(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null') || {}) };
    vol = (v.master / 100) * (v.effects / 100) * 0.9;
  } catch { /* the default level stands */ }
  const K = SCENE / 21;
  // each cue: seconds into the reunion, which take, how loud, how fast, and where in the take it starts
  const CUES = [
    [0.7, 1, 0.5, 1.0, 0], [3.4, 0, 0.62, 1.0, 0], [7.6, 1, 0.55, 0.95, 0.25], [10.2, 0, 0.6, 1.05, 2.3],
    [12.4, 1, 0.6, 1.03, 0], [15.0, 0, 0.9, 1.0, 0], [17.4, 1, 0.82, 0.96, 0], [19.2, 0, 0.9, 0.95, 0],
    [22.0, 1, 0.75, 1.0, 0.25], [23.4, 0, 0.8, 1.04, 0],
  ];
  function start([, i, lv, rate, from]) {
    const buf = takes[i];
    if (!buf) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate;
    const n = ctx.currentTime, len = (buf.duration - from) / rate;
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(lv, n + 0.2);
    g.gain.setValueAtTime(lv, n + Math.max(0.25, len - 0.6)); g.gain.linearRampToValueAtTime(0, n + len);
    src.connect(g).connect(out); src.start(n, from);
    playing.add(src); src.onended = () => playing.delete(src);
  }
  return {
    get state() { return { ctx: ctx ? ctx.state : 'none', takes: takes.filter(Boolean).length, next, playing: playing.size, gain: out ? out.gain.value : 0 }; },
    unlock() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) {
        ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination);
        ['group_laugh1', 'group_laugh2'].forEach((name, i) => fetch(`/sfx/${name}.ogg`).then((r) => r.arrayBuffer())
          .then((b) => ctx.decodeAudioData(b)).then((buf) => { takes[i] = buf; }).catch(() => {}));
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    // called every frame of the reunion with its clock: starts each cue when its moment comes (a cue missed by more
    // than a second, because sound was not allowed yet, is dropped: half a laugh would sound cut)
    tick(t) {
      const on = ctx && ctx.state === 'running';
      while (next < CUES.length && t >= CUES[next][0] * K) { const c = CUES[next++]; if (on && t - c[0] * K < 1) start(c); }
    },
    level(k) { if (out) out.gain.setTargetAtTime(vol * Math.max(0, Math.min(1, k)), ctx.currentTime, 0.08); },
    stop() {
      if (!ctx) return;
      next = CUES.length; out.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      setTimeout(() => { for (const s of [...playing]) { try { s.stop(); } catch { /* already over */ } } }, 600);
    },
  };
})();

// ------------------------------------------------------------ the beats
function toScene() {
  state.phase = 'scene'; state.t = 0;
  card.style.opacity = '0'; black.style.transition = 'opacity 2.6s ease'; black.style.opacity = '0';
  setTimeout(() => { card.hidden = true; }, 1500);
  sound.play('saved', 0.7); sound.bed('hum', true);
  for (const [i, p] of people.entries()) p.next = 0.5 + i * 0.32 + Math.random() * 0.3;   // the laugh goes round the group
}
function toFade() {
  state.phase = 'fade'; state.fadeT = 0; cap.style.opacity = '0';
  black.style.transition = `opacity ${FADE}s linear`; black.style.opacity = '1';
}
function toFin() {
  if (state.phase === 'fin') return;
  state.phase = 'fin';
  black.style.transition = 'none'; black.style.opacity = '1'; card.hidden = true; cap.style.opacity = '0'; skipHint.hidden = true;
  renderer.setAnimationLoop(null); sound.quiet(); laughter.stop();
  if (document.pointerLockElement) document.exitPointerLock();
  fin.hidden = false; void fin.offsetWidth; fin.style.opacity = '1';
  document.getElementById('again').focus({ preventScroll: true });
}
addEventListener('keydown', (e) => {
  sound.unlock(); laughter.unlock();
  if (state.phase === 'fin') { if (e.key === 'm' || e.key === 'M' || e.key === 'Escape') location.assign(LOBBY); return; }
  if (e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); toFin(); }
});
addEventListener('pointerdown', () => { sound.unlock(); laughter.unlock(); });

let capOn = -1;
function frame(dtReal) {
  const dt = Math.min(dtReal, 0.05);
  if (state.phase === 'card') {
    state.cardT += dtReal;
    if (state.ready && state.cardT >= CARD) toScene();
    return;
  }
  if (state.phase === 'fin') return;
  state.t += dtReal;
  const t = state.t, all = t > SCENE - 6;
  fx.tick(t, camera);
  for (const p of people) live(p, dt, t, all);
  shade.update();
  shot(t);
  laughter.tick(t);
  if (state.phase === 'scene') {
    const i = CAPTIONS.findIndex(([a, b]) => t * (FAST ? 3.4 : 1) >= a && t * (FAST ? 3.4 : 1) < b);
    if (i !== capOn) { capOn = i; if (i >= 0) { cap.textContent = CAPTIONS[i][2]; cap.style.opacity = '1'; } else cap.style.opacity = '0'; }
    if (t >= SCENE) toFade();
  } else if (state.phase === 'fade') {
    state.fadeT += dtReal;
    laughter.level(1 - state.fadeT / FADE);
    if (state.fadeT >= FADE + 0.7) { toFin(); return; }
  }
  post.render(t);
}
const clock = new THREE.Clock();
sound.unlock(); laughter.unlock();
state.ready = true; wait.textContent = '';
// one frame behind the black, so every shader is built before the picture opens
shot(0); for (const p of people) p.a.update(0.016); post.render(0);
renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 1)));
window.__ending = { state, people, frame, toScene, toFade, toFin, camera, renderer, scene, post, play, shot, laughter };
