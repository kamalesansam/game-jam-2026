import './ui/pause-only.js';   // first: this page loads the menu only for its pause menu
import './ui/menu.js';
import * as THREE from 'three';
import { makePost, BLOOM } from './engine/post.js';
import { warmScene } from './engine/warm.js';
import { loadRoom } from './engine/room.js';
import { loadModels, prop, part } from './engine/assets.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { buildKitchen } from './rooms/kitchen.js';
import { makePlay } from './play.js';
import { Actor } from './engine/actor.js';
import { loadPerson, preloadPeople } from './engine/people.js';
import { levelBoot } from './ui/level-boot.js';
import { makeKitchenMission } from './missions/kitchen1.js';
import { makeCinema } from './cinema/cinema.js';
import { hintFilm } from './cinema/hint-film.js';
import { makeTalkCam } from './cinema/talk-cam.js';
import { readyFace } from './engine/react.js';
import { sound } from './engine/sound.js';
import { captions } from './story/captions.js';
import { makeTalk } from './story/talk.js';
import { afterVision } from './story/banter.js';
import { FLOORS, label } from './tower/floors.js';
import { makeTowerUi, makeLiftSound } from './tower/ui.js';
import { makePortal } from './tower/portal.js';
import { makeLift } from './tower/lift.js';
import { openRoom, roomFromAddress } from './net/room.js';
import { makePrompts } from './ui/prompt.js';
import { VISIONS } from './story/banter.js';
import { makeBursts } from './levels/bursts.js';
import { applyLook } from './levels/look.js';
import { juice } from './engine/juice.js';
import { liftJuice } from './tower/lift-juice.js';
import './ui/clues.js';   // N: the notebook of what people said when asked
import { ORDER, LEAD_TIME, load, store, reset, next, byFloor, floorPage } from './hunt/hunt.js';
import { work } from './engine/activity.js';

// The hunt's lift (src/hunt/hunt.js). The leads are in the car, its doors shut. A vision shows a little of what is
// coming for whoever dies next in this tower: a small thing in their room, never who, never where. The player looks at
// a floor button and presses E. The right floor opens that person's floor (its own page), where they can be saved. A
// wrong floor costs the clock: the doors open on a quiet floor, the person there busy and fine, and the next vision
// cuts in, showing a little more. The clock running out in the car is not a death (owner, 12 Dec: deaths are only seen
// in play, when a save fails): the night goes back a minute and the vision comes again.
//
// The vision is filmed in the person's own room, set up here the way its floor's page sets it up (the level file's
// make(), hints() and light for the gym, the car park and the studio; the kitchen's own level for the cafe), but only
// as a film set: nobody walks in it. A wrong floor is drawn through the car's open doors (src/tower/portal.js).
const q = new URLSearchParams(location.search);
const from = Number(q.get('from')) || 24;
let hunt = from === 24 && !q.has('keep') ? reset() : load();   // off the skywalk: a new night
const target = next(hunt);
const FINALE = Object.keys(import.meta.glob('./levels/landing6.js')).length ? '/?level=6&from=lift' : '/ending.html?play';
const coParams = () => { const p = new URLSearchParams(); for (const k of ['room', 'as', 'lead', 'local']) if (q.has(k)) p.set(k, q.get(k)); return p; };
if (!target) {   // everyone is safe: what is left of the night
  const p = coParams(); location.replace(FINALE + (p.size && FINALE.includes('level=') ? '&' + p : ''));
  await new Promise(() => {});
}

levelBoot('the lift');
preloadPeople(['sam', 'tanu', target.who]);
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80);
const ui = makeTowerUi();
const liftSound = makeLiftSound();
const chat = makeTalk(camera);
const progress = (k, what) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done: Math.round(k * 1000), total: 1000, label: what } }));
const pad = (n) => String(n).padStart(2, '0');
const NO_CUT = () => ({ root: false, a: false, b: false, away: false, moved: new Set() });

async function person(f, name, x, z, facing) {
  const a = new Actor(name, f.play.physics, x, z);
  const p = await loadPerson(name); a.setModel(p.model, p.clips, p.height); a.id = p.id;
  f.scene.add(a.root); f.play.actors.push(a); a.teleport(x, z, facing);
  return a;
}

// ------------------------------------------------------------ the car
progress(0.02, 'The lift');
const portal = makePortal(renderer, () => { const rt = post.composer.renderTarget1; return [Math.floor(rt.width), Math.floor(rt.height)]; });
const car = await makeLift({ renderer, canvas, camera, portal, sound: liftSound, person, onProgress: (n, total) => progress(0.05 + 0.3 * n / total, 'The lift') });
car.reset(from);
const post = makePost(renderer, car.scene, camera, {});
const cinema = makeCinema({ camera, canvas, post });
// the game feel (src/engine/juice.js): it draws its shake and lens with the floor beyond the doors drawn the same way
juice.attach({ camera, post, scene: car.scene, play: car.play, before: (t) => doorway(t) });
const CAR_LOOK = { exposure: car.exposure, grade: { uVignette: 0.55, uGrain: 0.035, uBlack: 0, uCool: 1, uSat: 1 } };
const gradeNow = () => Object.fromEntries(Object.keys(CAR_LOOK.grade).map((k) => [k, post.grade.uniforms[k].value]));

// ------------------------------------------------------------ the floors, as film sets
// Each floor is built once, when it is first needed: the next person's floor straight away (for the vision), any other
// floor when its button is pressed (for the view through the doors).
const LEVELS = import.meta.glob('./levels/{gym3,carpark4,studio5}.js');
const FILE = { 21: './levels/gym3.js', 3: './levels/carpark4.js', 29: './levels/studio5.js' };
const sets = {};
function setOf(id, onProgress = () => {}) {
  if (!sets[id]) sets[id] = (id === 15 ? kitchenSet(onProgress) : floorSet(id, onProgress)).then((f) => { built.push(f); return f; });
  return sets[id];
}
const built = [];
// A floor seen through the car's doors has to be there when they open: built, its shaders made and its textures on the
// GPU (what warmScene does behind the loading screen, done here without ever drawing on the screen: the car is on it).
// `shown` holds the floors that are ready to be looked at.
const shown = {}, readying = {};
const warmTarget = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(64, 64) });
async function warmSet(f) {
  const into = (fn) => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(warmTarget); try { return fn(); } finally { renderer.setRenderTarget(was); } };
  try {
    await into(() => renderer.compileAsync(f.scene, camera));   // (the shaders are picked for the kind of target in place as the call is made)
    const culled = [];
    f.scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    try { into(() => renderer.render(f.scene, camera)); } finally { for (const o of culled) o.frustumCulled = true; }
  } catch (e) { console.warn('floor could not be made ready', e); }
  return f;
}
function readyOf(id) {
  if (!readying[id]) readying[id] = setOf(id).then(warmSet).then((f) => { shown[id] = f; return f; });
  return readying[id];
}
const KEEP = { exposure: 0, fog: 0 };
async function floorSet(id, onProgress) {
  const cfg = (await LEVELS[FILE[id]]()).default;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060a);
  scene.fog = new THREE.FogExp2(0x15110e, 0.06);
  KEEP.exposure = renderer.toneMappingExposure;
  renderer.toneMappingExposure = 0.9;
  const room = await loadRoom(cfg.room, renderer, onProgress);
  if (cfg.models) await loadModels(cfg.models);
  roomLook(room, { renderer, scene });
  const tick = addRoomFx(room).tick;
  scene.add(room.group);
  room.data.spots = { ...(room.data.spots || {}), start_a: [cfg.start.a[0], 0, cfg.start.a[1]], start_b: [cfg.start.b[0], 0, cfg.start.b[1]] };
  room.loose = {};
  if (cfg.arrange) cfg.arrange(room);   // a level's own furniture moves, before it becomes solid
  if (cfg.colliders) room.data.colliders.push(...cfg.colliders);
  const play = await makePlay({ canvas, camera, room, scene });
  for (const a of play.actors) a.root.visible = false;   // the leads are in the car
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  // the light and the grade its floor's page gives it (src/floor-main.js)
  const lit = cfg.light || {};
  const fill = new THREE.PointLight(0xdfe6ff, lit.fill ?? 1.4, lit.reach ?? 4.5, 2); scene.add(fill);
  if (lit.ambient) scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a2622, lit.ambient));
  const grade = gradeNow();
  applyLook({ renderer, scene, post, room }, cfg.look || {});
  for (const [kind, k] of Object.entries((cfg.look || {}).bake || {})) {
    const m = room.shellParts && room.shellParts[kind];
    if (!m || k === 1) continue;
    if (m.material.isMeshBasicMaterial) m.material.color.multiplyScalar(k); else m.material.emissiveIntensity *= k;
  }
  const f = { id, cfg, scene, room, tick, play, exposure: renderer.toneMappingExposure, grade: gradeNow(), fill };
  for (const [k, v] of Object.entries(grade)) post.grade.uniforms[k].value = v;
  renderer.toneMappingExposure = KEEP.exposure;
  // the person of this floor, at what they are doing
  const W = cfg.who;
  if (W && W.id !== 'partner') {
    f.who = await person(f, W.id, W.at[0], W.at[1], Math.atan2(W.face[0] - W.at[0], W.face[1] - W.at[1]));
    f.who.ghost = true; work(f.who, W.clip || 'reach', W.pace ?? 0.4);   // at their own job (src/engine/activity.js)
  }
  // its chain, set at the start: the vision poses it along its own clock, and nothing it does makes a sound or breaks
  const bursts = makeBursts(room.group);
  const kit = { room, bursts, scene, camera, reduced: () => calm, prop, part, who: f.who || null, sound: { play: () => {} } };
  const chain = cfg.make(room, kit);
  chain.pose(0, NO_CUT());
  f.kit = kit; f.chain = chain;
  f.hints = cfg.hints({ T: chain.T, room });
  f.pose = (t) => chain.pose(t, NO_CUT());
  f.key = (shot) => `${cfg.room}:${shot.key}`;
  // the small thing a hint shows has to read in a dark room: one soft key from beside the lens, only while it runs
  const key = new THREE.SpotLight(0xe8eeff, 0, 7, 0.42, 0.9, 2); key.visible = false; scene.add(key, key.target);
  f.light = (shot, on) => {
    key.visible = on && shot.lit !== 0;
    if (!key.visible) return;
    const at = new THREE.Vector3(...shot.cam.pos), to = new THREE.Vector3(...shot.cam.look), side = new THREE.Vector3().subVectors(to, at).cross(camera.up).normalize();
    key.position.copy(at).addScaledVector(side, -0.45).add(new THREE.Vector3(0, 0.35, 0));
    key.target.position.copy(to);
    key.intensity = shot.lit ?? lit.hint ?? 26;
  };
  f.stage = (shot) => { if (f.who) f.who.root.visible = !!shot.who; if (shot.before) shot.before(kit); };
  f.unstage = () => { if (f.who) f.who.root.visible = true; bursts.clear?.(); f.pose(0); };
  f.step = (dt) => { if (f.who) f.who.update(dt); };
  return f;
}
// the cafe kitchen: level 2's own room and chain (src/missions/kitchen1.js, in its tower mode, which says nothing)
async function kitchenSet(onProgress) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060a);
  scene.fog = new THREE.FogExp2(0x15110e, 0.085);
  KEEP.exposure = renderer.toneMappingExposure;
  const room = await buildKitchen(renderer, onProgress);
  scene.environment = room.env; scene.environmentIntensity = room.look.env ?? 0.9;
  const exposure = room.look.exposure ?? 0.9;
  if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
  scene.add(room.group);
  const play = await makePlay({ canvas, camera, room, scene });
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  const mission = await makeKitchenMission({ room, play, scene, camera, renderer, cameras: room.cameras, tower: { left: () => 999, held: () => true } });
  mission.stop(); mission.hud.show(false);
  for (const a of [play.player, mission.partner]) a.root.visible = false;
  renderer.toneMappingExposure = KEEP.exposure;
  const g = mission.grace, mat = room.data.spots.mat, T = mission.T;
  const frag = (id, s) => ({ key: id, caption: '', lens: 85, fstop: 2, ...s });
  // the tower hunt's visions of Grace's chain (src/tower-main.js), least first: a bead, sparks, steam, copper, the drop
  // on a live strip, and at last the room with her in it
  const hints = [
    frag('bead', { dur: 1.6, chain: [0.1, 0.5], cam: { pos: [-0.2, 2.85, 1.4], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.25, 2.88, 1.32], look: [-0.85, 3.3, 0.47] } }),
    frag('hum', { dur: 1.2, lens: 50, chain: [T.surge + 0.15, T.surge + 0.95], cam: { pos: [2.5, 1.55, 2.8], look: [1.95, 1.47, 3.78] }, sounds: ['surge'] }),
    frag('steam', { dur: 1.2, chain: [T.lever + 0.05, T.lever + 0.7], cam: { pos: [0.75, 1.4, 1.55], look: [1.45, 1.3, 0.65] }, sounds: ['pipe_burst'] }),
    frag('copper', { dur: 1.4, chain: [T.breaker + 0.35, T.peg - 0.25], cam: { pos: [1.75, 1.95, 1.55], look: [0.66, 2.2, 0.5] }, to: { pos: [1.68, 1.95, 1.6], look: [0.66, 2.2, 0.5] }, sounds: ['slide'] }),
    frag('strip', { dur: 1.5, lens: 35, fstop: 2.8, chain: [T.strip - 0.6, T.strip + 0.4], cam: { pos: [0.4, 1.6, 1.6], look: [-0.8, 1.0, 0.45] }, to: { pos: [0.32, 1.52, 1.52], look: [-0.8, 1.0, 0.45] }, sounds: ['drop'] }),
    frag('room', { dur: 2.2, lens: 35, fstop: 5.6, who: true, caption: 'The cafe kitchen. Grace, closing up.', chain: [0.1, 0.5], cam: { pos: [1.7, 1.75, 2.1], look: [0.25, 1.3, -0.7] }, to: { pos: [1.6, 1.75, 2.0], look: [0.25, 1.3, -0.7] } }),
  ];
  const resetBead = () => { room.beadBusy = false; if (room.props.bead) { room.props.bead.visible = true; room.props.bead.position.fromArray(room.data.bead); } };
  return {
    id: 15, scene, room, tick: room.tick, play, exposure, grade: { uVignette: 0.55, uGrain: 0.035, uBlack: 0, uCool: 1, uSat: 1 }, hints,
    pose: (t) => mission.pose(t, { lever: null, breaker: null }),
    key: (shot) => `tower:${shot.key}`,
    light: () => {},
    stage: (shot) => { g.root.visible = !!shot.who; if (shot.who) g.teleport(mat[0], mat[2], Math.atan2(0.2 - mat[0], 0.3 - mat[2])); },
    unstage: () => { mission.pose(0, { lever: null, breaker: null }); resetBead(); g.root.visible = true; },
    step: (dt) => g.update(dt),
  };
}

// ------------------------------------------------------------ floor 24's lift lobby, off the skywalk
// Off the glass, before the lift: the two leads get their breath back, the lead gets the vision mid-sentence, and they
// work out what it means (owner, 13 Dec: "keep it crisp and short"). Then they call the lift.
async function lobbySet() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060a);
  KEEP.exposure = renderer.toneMappingExposure;
  renderer.toneMappingExposure = 0.9;
  const room = await loadRoom('lobby24', renderer);
  roomLook(room, { renderer, scene });
  const tick = addRoomFx(room).tick;
  scene.add(room.group);
  room.group.traverse((m) => { if (m.isMesh && m.material && m.material.isMeshStandardMaterial) m.material.envMap = room.env; });
  // the floor is polished granite, and one soft lamp shines down on the people (as src/levels/skywalk-lobby.js lights it)
  const fl = room.shellParts && room.shellParts.floor;
  if (fl && fl.material.isMeshBasicMaterial) {
    const b = fl.material;
    fl.material = new THREE.MeshStandardMaterial({ name: 'lobby_floor', color: 0x000000, emissive: 0xffffff, emissiveMap: b.map, emissiveIntensity: b.color.r,
      roughnessMap: fl.userData.roughnessMap || null, roughness: 1, metalness: 0, envMap: room.env, envMapIntensity: 0.7 });
  }
  const key = room.lights.lobby_key;
  if (key) {
    const down = new THREE.SpotLight(key.color, 8, 8, 1.2, 0.7, 2);
    down.position.copy(key.position); down.target.position.set(key.position.x, 0, key.position.z);
    key.parent.add(down, down.target); key.intensity = 0;
  }
  room.loose = {};
  const play = await makePlay({ canvas, camera, room, scene });
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  const f = { id: 'lobby', scene, room, tick, play, exposure: renderer.toneMappingExposure, grade: { ...CAR_LOOK.grade, uCool: 0.6, uVignette: 0.45 } };
  const sb = room.data.spots.start_b, sa = room.data.spots.start_a;
  f.partner = await person(f, play.player.id === 'tanu' ? 'sam' : 'tanu', sb[0], sb[2], Math.atan2(sa[0] - sb[0], sa[2] - sb[2]));
  renderer.toneMappingExposure = KEEP.exposure;
  return f;
}

// ------------------------------------------------------------ the picture
let cur = null;   // what the picture shows: the car, or a floor while its vision plays
const lookOf = (f) => (f === car ? CAR_LOOK : f);
let home = null;   // where the leads stand: the lobby, then the car
function draw(f) {
  cur = f;
  post.composer.passes[0].scene = f.scene;
  const l = lookOf(f);
  renderer.toneMappingExposure = l.exposure;
  for (const [k, v] of Object.entries(l.grade)) post.grade.uniforms[k].value = v;
  post.bloom.strength = BLOOM.strength; post.bloom.radius = BLOOM.radius; post.bloom.threshold = BLOOM.threshold;
  juice.attach({ scene: f.scene, play: (home || car).play });
}
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix(); cinema.resize();
}
addEventListener('resize', resize); resize();
post.warm?.();

// the talk in the lobby comes once a night, straight off the skywalk
const intro = from === 24 && !hunt.told && !q.has('nolobby');
const lobby = intro ? await lobbySet() : null;
// the leads' faces are built now, behind the loading screen: the way out of a vision ends on one (src/engine/react.js)
for (const a of [car.play.player, car.partner, lobby && lobby.play.player, lobby && lobby.partner]) if (a) try { readyFace(a); } catch { /* no face to build */ }
// and a soft lamp for that face: the car and the lobby are dim, and nobody has looked at the lead from the front until
// now. It is in each scene from the start, dark, so lighting it compiles nothing.
for (const f of [car, lobby]) if (f) { f.faceLamp = new THREE.PointLight(0xe8eeff, 0, 3, 2); f.scene.add(f.faceLamp); }
progress(0.4, `Somewhere in the tower`);
const set = await setOf(target.floor, (n, total) => progress(0.4 + 0.45 * n / total, 'Somewhere in the tower'));
progress(0.9, 'Switching the lights on');
for (const f of [car, set, lobby].filter(Boolean)) { draw(f); await warmScene(renderer, f.scene, camera); }
draw(car);

// music: the lift's slow piano (src/engine/music.js)
let music = null;
for (const loadMusic of Object.values(import.meta.glob('./engine/music.js'))) loadMusic().then((m) => { music = m.music || null; }).catch(() => {});
const liftMusic = () => { try { music && music.floor('lift'); } catch { /* no music here */ } };

// ------------------------------------------------------------ the clock
// LEAD_TIME seconds from the vision to the minute it happens; a ride costs more of it than it takes (src/tower/lift.js)
const clock = { left: LEAD_TIME, on: false };
const end = target.at[0] * 3600 + target.at[1] * 60 + target.at[2];
function clockText(left) {
  const t = Math.max(0, Math.round(end - Math.max(0, left))), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  return `${((h + 11) % 12) + 1}:${pad(m)}:${pad(s)} ${h >= 12 ? 'PM' : 'AM'}`;
}
const clockEl = document.getElementById('t-clock');
function showClock() { ui.clock(clock.left, clock.on); clockEl.textContent = clockText(clock.left); }
const minute = `${((target.at[0] + 11) % 12) + 1}:${pad(target.at[1])}`;

// ------------------------------------------------------------ visions
let mode = 'load';   // load, ready, film, say, ride, look (a wrong floor through the doors), walk, go, end
let calm = false;
let visionIn = 0;
const nextVision = () => { visionIn = 22 + Math.random() * 10; };
const seen = () => hunt.seen[target.floor] || 0;
function tag(text) { captions.show(''); const el = document.querySelector('#premo-cap .tag'); if (el) { el.textContent = text; el.hidden = !text; } }
// where a camera may be in the car or the lobby: inside its walls (the car's physics has no wall on its door side)
const roomBox = (f) => { const [W, H, D] = f.room.data.size, m = 0.15; return [{ lo: [-W / 2 + m, 0.3, -D / 2 + m], hi: [W / 2 - m, H - 0.2, D / 2 - m] }]; };
// the talk after a vision, seen from in front of whoever is speaking (src/cinema/talk-cam.js): in the car, standing
// still; the face lamp the way out uses lights them, and goes dark again after each frame
makeTalkCam({ camera, post, boxes: () => roomBox(car), people: () => car.play.actors, allow: () => mode === 'walk' && home === car && !paused && !cinema.active,
  light: (c) => { const l = car.faceLamp; if (!l) return null; l.position.copy(c); l.position.y += 0.22; l.intensity = 0.6; return () => { l.intensity = 0; }; } });
async function vision(fromHost = false) {
  if (guest() && !fromHost) { nextVision(); return; }   // the host's visions are the guest's
  tell('vision', { saved: hunt.saved });
  const i = Math.min(seen(), set.hints.length - 1), shot = set.hints[i];
  hunt.seen[target.floor] = Math.max(seen(), i + 1); store(hunt);
  const was = mode, fov = camera.fov;
  mode = 'film'; chat.stop(); ui.tip(''); ui.dot(null); ui.film(true);
  home.play.active = false; home.play.input.enabled = false;
  draw(set);
  tag('Premonition');
  ui.cut(0.085);
  // the vision is cut the way the owner's reference is cut (src/cinema/hint-film.js): what was seen before comes back
  // in bursts, the camera whips onto the new thing, the lens pushes in as time all but stops, and the way out is
  // through the eyes of the lead who saw it (the host's lead, on both screens), back where the two of them stand
  const seer = guest() ? home.partner : home.play.player, other = guest() ? home.play.player : home.partner;
  const shots = hintFilm(shot, {
    n: i, calm, earlier: set.hints.slice(0, i),
    stage: (h) => { set.stage(h); set.light(h, true); },
    out: { lead: seer, others: [other], lamp: home.faceLamp, boxes: roomBox(home), enter: () => { set.light(shot, false); set.unstage(); draw(home); } },
  });
  try { await post.film.play(cinema, shots, { pose: (t) => set.pose(t), reduced: () => calm }); } finally {
    shots.after();
    set.light(shot, false); set.unstage(); captions.show('');
    draw(home);
    camera.fov = fov; camera.updateProjectionMatrix();
    ui.film(false); ui.cut(0.085);
    home.play.active = true; home.play.input.enabled = true; home.play.input.release();
    mode = was === 'film' ? 'walk' : was;
    nextVision();
  }
  // the lead who saw it says so, and the other one says where to look (src/story/banter.js)
  if (home === car) try { afterVision(chat, { seer: car.play.player, partner: car.partner, key: set.key(shot), pin: true }); } catch { /* nothing to say */ }
  return shot;
}

// ------------------------------------------------------------ a line on its own
let sayT = 0, sayThen = null;
function say(big, small, seconds, then) { mode = 'say'; ui.say(big, small, true); sayT = seconds; sayThen = then; }
function sayDone() { const then = sayThen; sayThen = null; sayT = 0; ui.say(null); mode = 'walk'; if (then) then(); }

// ------------------------------------------------------------ the car
const dark = document.createElement('div');
Object.assign(dark.style, { position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none', zIndex: 40, transition: 'opacity 0.45s linear' });
document.body.appendChild(dark);
let ride = null;     // { to }
let look = null;     // a wrong floor seen through the doors: { f, t }
let through = null;  // that floor still, while the doors shut on it after the look (the doorway goes on showing it)
let tipHold = 0;
let turnTo = null;   // the view swings here (a wrong floor's doors opening)
const told = { button: false };
function stand() {
  const at = car.room.data.spots.start_a, plate = car.room.data.plate.pos;
  car.play.start(); car.play.frozen = false; car.play.cinema = null;
  car.stand(at[0], at[2], Math.atan2(plate[0] - at[0], plate[2] - at[2]), -0.33);
  car.play.player.root.visible = false;
}
function tip(text, seconds) { ui.tip(text, seconds); tipHold = seconds || 0; }
// E on a button of the car's plate
function pressButton(t, fromHost = false) {
  if (mode !== 'walk' || !t) return;
  if (guest() && !fromHost) { tip('Your partner picks the floor.', 3); return; }
  if (t.far) { tip('Too far to reach.', 2); return; }
  const floor = { B1: 3 }[t.button] ?? Number(t.button);
  if (FLOORS[floor] && FLOORS[floor].locked) { car.press(t.button); juice.level(2, { k: 0.7, glow: 'red', sound: false }); juice.shake(0.1); tip('24 does not light. The skywalk is behind you.', 4); return; }
  // a saved floor stays open too (owner, 13 Dec: nothing locked, wander where you like)
  if (floor === car.at) { tip('The car is already here.', 3); return; }
  const did = car.press(t.button);
  told.button = true;
  if (did !== 'go') return;
  ride = { to: floor };
  tell('press', { floor });
  mode = 'ride'; ui.tip(''); ui.dot(null);
  if (floor !== target.floor && !byFloor(floor)) readyOf(floor).catch((e) => console.warn('floor could not be built', e));   // its view through the doors
}
// out of the car onto a floor's own page, once (a guest's car and the host's word can both say so)
let leaving = false;
function leave(o, after = 0) {
  if (leaving) return;
  leaving = true; dark.style.opacity = '1';
  const p = coParams();
  if (lateNow && o.floor === target.floor) p.set('late', '1');   // their minute passed on the way: it happens as they walk out
  setTimeout(() => location.assign(floorPage(o, p)), after);
}
// the car stops at the floor asked for
async function arrived() {
  const to = ride.to; ride = null;
  if (to === target.floor) {
    mode = 'go'; clock.on = false;
    tell('go', { floor: target.floor });
    // the host's word takes the guest out. Their car can get there first, and then the word has already come or is lost:
    // the guest does not wait in a dark car for it, they step out on the floor their partner went to
    if (guest()) { setTimeout(() => leave(target), 2500); return; }
    hunt.tries[target.floor] = 0; store(hunt);
    leave(target, 700);
    return;
  }
  // Every floor is open (owner, 13 Dec: walk round the tower, talk to each of them, ask what they have seen, get clues).
  // Another floor with someone on it (saved or not): the leads step out on it, onto its own page, with its own
  // clock. The vision here was only a clue to who is first.
  const other = byFloor(to);
  if (other) {
    mode = 'go'; clock.on = false;
    tell('go', { floor: to });
    if (guest()) { setTimeout(() => leave(other), 2500); return; }
    leave(other, 700);
    return;
  }
  // a floor with nobody on it: the doors open on it, quiet; then the doors shut and the next vision shows a little more
  hunt.tries[target.floor] = (hunt.tries[target.floor] || 0) + 1; store(hunt);
  // (a room that is still on its way holds the doors shut, off the clock: on a real connection the car got there first,
  // the doors opened on a black doorway and the lead said the person there was fine)
  let f = shown[to] || null;
  if (!f) {
    const ticking = clock.on;
    car.shut(); clock.on = false;
    try { f = await Promise.race([readyOf(to), new Promise((r) => setTimeout(() => r(null), 12000))]); } catch { f = null; }
    if (mode !== 'ride') return;   // the night went on without this floor (on a guest's laptop, at the host's word)
    clock.on = ticking; car.openDoors();
  }
  look = { f, t: 4.5 };
  mode = 'look';
  // the lead turns to the doors, to see the floor
  const p = car.play.player.pos;
  turnTo = { yaw: Math.atan2(0 - p.x, -car.half - p.z), pitch: -0.04 };
  const o = byFloor(to);
  const line = o ? `${label(to)}, the ${FLOORS[to].plate.toLowerCase()}. ${o.name} is fine. Nothing here is like what I saw.` : 'Nothing here.';
  chat.say([[car.play.player, line]], { interrupt: true });
}
function lookDone(quiet = false) {
  through = look ? look.f : through;
  look = null;
  car.shut();
  mode = 'walk';
  if (!quiet) setTimeout(() => { if (mode === 'walk' && !car.busy) vision(); }, 1100);
}
// the minute came while the leads were still looking: it has not happened yet (nothing is shown dying here)
function late() {
  // Owner (13 Dec): nothing is said when the minute passes in the lift. The ride goes on; when the leads step out on
  // that person's floor, it has already come, and the floor plays it (the death, then the floor starts again).
  clock.on = false; clock.left = 0; lateNow = true;
}
let lateNow = false;

// ------------------------------------------------------------ the doorway: the floor the car stands at, seen through it
const shift = new THREE.Vector3();
function doorway(t) {
  car.gate.visible = false;
  if (car.doors <= 0.002) through = null;
  // (once the look is over the doors take a second to shut: the floor stays in the doorway until they have)
  const f = look ? look.f : through;
  if (!f || f.id === 15 || car.doors <= 0.002 || mode === 'film') return;
  const L = FLOORS[f.id].lift;
  shift.set(L.x, 0, L.face + 0.96);
  car.gate.visible = true;
  portal.render(camera, f.scene, shift, f.exposure / car.exposure, L.face - 0.004, (eye) => { f.tick(t, eye); if (f.fill) f.fill.position.copy(eye.position); });
}

// ------------------------------------------------------------ the talk in the lobby
// A is the lead (the one who sees), B the other. Each line is said in the speaker's own voice (public/voices/<id>/...).
// The clue the lead names is the vision's own line from src/story/banter.js (VISIONS), already voiced.
const BEFORE = [['a', 'Phew. That was close.', 'calm'], ['b', 'Too close. But they all got off the glass.', 'calm']];
const AFTER = (shot) => [
  ['a', 'Oh my god... I just saw something.', 'gasp'],
  ['b', 'What? What did you see?', 'fear'],
  ...(VISIONS[set.key(shot)] ? [['a', VISIONS[set.key(shot)][0], 'fear']] : []),
  ['a', 'Wait. The people we got off the glass. I think they are going to die anyway.', 'fear'],
  ['b', 'Then what you saw is a clue. We do not even know who goes first.', 'fear'],
  ['a', 'Then we find it. Floor by floor, in the lift. And we warn them.', 'calm'],
];
let talkStep = 'off';   // off, before, vision, after, call, gone
let lobbyIt = null;
const lobbyPrompts = lobby ? makePrompts(camera) : null;
// (a prompt is put in the level's own HUD when the page has one, and the cafe's film set keeps that HUD hidden: here it
// stands on the page itself, or "E Call it" is never seen at the lift)
if (lobbyPrompts) { document.body.appendChild(lobbyPrompts.el); Object.assign(lobbyPrompts.el.style, { position: 'fixed', zIndex: '11' }); }
const react = (actor, expression, secs) => window.dispatchEvent(new CustomEvent('bat:react', { detail: { actor, expression, secs } }));
function talkLines(lines) {
  const A = lobby.play.player, B = lobby.partner;
  chat.say(lines.map(([w, text, face]) => { const actor = w === 'a' ? A : B; return [actor, text, { on: (secs) => react(actor, face, secs) }]; }), { interrupt: true });
}
if (lobby) {
  const L = lobby.room.data.lift, call = [L.call[0] - 0.03, L.call[1] + 0.06, L.call[2]];
  lobbyPrompts.add({ id: 'lift', name: 'Lift', action: 'Call it', reach: 1.9, at: call, when: () => talkStep === 'call', use: callLift });
}
function beginLobby() {
  home = lobby; draw(lobby);
  camera.fov = 55; camera.updateProjectionMatrix();
  lobby.play.start(); lobby.play.frozen = false; lobby.play.cinema = null;
  const sa = lobby.room.data.spots.start_a, L = lobby.room.data.lift;
  // the lead looks east, down the lobby to the lifts; the other lead stands a step ahead and to the south side of that
  // line, turned to them, so the camera behind the lead sees both faces of the talk
  const yaw = Math.PI / 2, bx = sa[0] + 1.35, bz = sa[2] + 0.75;
  lobby.play.player.teleport(sa[0], sa[2], yaw); lobby.play.follow.yaw = yaw; lobby.play.follow.pitch = -0.08;
  lobby.partner.teleport(bx, bz, Math.atan2(sa[0] - bx, sa[2] - bz));
  lock();
  try { music && music.play('skywalk'); } catch { /* no music */ }
  sound.bed('rain', true);
  mode = 'lobby'; talkStep = 'before';
  talkLines(BEFORE);
}
async function lobbyVision() {
  talkStep = 'vision';
  const shot = await vision();
  hunt.told = true; store(hunt);
  talkStep = 'after';
  mode = 'lobby';
  talkLines(AFTER(shot));
}
function callLift() {
  if (talkStep !== 'call') return;
  talkStep = 'gone';
  lobby.play.player.play('reach', { once: true });
  liftSound.button();
  setTimeout(() => { liftSound.chime(); liftSound.doors(); }, 700);
  setTimeout(() => { ui.cut(0.6); lobbyPrompts.hide(); chat.stop(); car.reset(24); fromLobby = true; intoCar(); }, 1500);
}
// the room keeps the camera inside it, drawn back along its own line (as src/floor-main.js does)
const pivotIn = new THREE.Vector3();
function keepCameraIn(f) {
  const [RW, RH, RD] = f.room.data.size, p = f.play.follow.pivot, c = camera.position;
  if (!p) return;
  const x = RW / 2 - 0.25, z = RD / 2 - 0.25, y0 = 0.3, y1 = RH - 0.25, cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  pivotIn.set(cl(p.x, -x, x), cl(p.y, y0, y1), cl(p.z, -z, z));
  let k = 1;
  // an axis the lead is pressed against is clamped on its own (see src/floor-main.js), so the camera is not drawn into their head
  const lim = (a, b, lo, hi) => { if (b > hi && a < hi) k = Math.min(k, (hi - a) / (b - a)); else if (b < lo && a > lo) k = Math.min(k, (lo - a) / (b - a)); };
  lim(pivotIn.x, c.x, -x, x); lim(pivotIn.y, c.y, y0, y1); lim(pivotIn.z, c.z, -z, z);
  c.set(pivotIn.x + (c.x - pivotIn.x) * k, pivotIn.y + (c.y - pivotIn.y) * k, pivotIn.z + (c.z - pivotIn.z) * k);
  c.set(cl(c.x, -x, x), cl(c.y, y0, y1), cl(c.z, -z, z));
}
function stepLobby(dt) {
  const f = lobby, A = f.play.player, B = f.partner;
  f.play.update(dt * juice.scale);
  keepCameraIn(f);
  // the other lead stays by them and looks at them
  const dx = A.pos.x - B.pos.x, dz = A.pos.z - B.pos.z, d = Math.hypot(dx, dz);
  if (d > 1.6) B.walk(dx / d, dz / d, dt, { cap: Math.max(0.6, (d - 1.2) * 2) }); else { B.walk(0, 0, dt); B.face(A.pos.x, A.pos.z, dt); }
  // the talk runs on: the vision cuts in once they have caught their breath, and after it, the lift
  if (talkStep === 'before' && !chat.busy) lobbyVision();
  else if (talkStep === 'after' && !chat.busy) { talkStep = 'call'; tip('Call the lift.', 6); }
  lobbyIt = talkStep === 'call' ? lobbyPrompts.update(A.pos) : (lobbyPrompts.hide(), null);
  // the line stays until they do, whenever the plate's own prompt is not up (one line at a time): nothing else says what is next
  if (talkStep === 'call' && lobbyPrompts.el.hidden && tipHold <= 0) ui.tip('Call the lift.', 0.3);
}

// ------------------------------------------------------------ two laptops (src/net/room.js)
// The host's lift is the one that counts: the host picks the floors, and the guest's car rides along, sees the same
// visions and steps out on the same floor.
let coop = null;
{
  const link = roomFromAddress();
  if (link) {
    try {
      const net = await openRoom(link.code, link.role);
      coop = { ...link, room: net, host: link.role === 'host' };
      net.hello({ lead: car.play.player.id, level: 'lift' });
      if (!coop.host) {
        net.on('press', (m) => { if (mode === 'walk' || mode === 'look') { if (look) lookDone(true); pressButton({ button: label(m.floor), far: false }, true); } });
        // the host knows who is safe: a guest that thinks otherwise takes the host's word and starts its lift again
        const agree = (m) => { const theirs = (m && m.saved) || []; if (theirs.length === hunt.saved.length && theirs.every((f) => hunt.saved.includes(f))) return true; hunt.saved = [...theirs]; store(hunt); location.reload(); return false; };
        net.on('vision', (m) => { if (agree(m) && mode === 'walk') vision(true); });
        net.on('go', (m) => { mode = 'go'; leave(byFloor(m && m.floor) || target, 300); });
      }
    } catch (err) { console.warn('co-op room could not open, the lift is yours alone', err); }
  }
}
const together = () => !!coop && coop.room.here;
const guest = () => together() && !coop.host;
const tell = (type, data = {}) => { if (together() && coop.host) coop.room.send(type, data); };

// ------------------------------------------------------------ keys
const lock = () => (home || car).play.input.lock();
let paused = false;
function pause(on) {
  if (paused === on) return;
  paused = on; (home || car).play.frozen = on;
  // the pause menu (src/ui/menu.js) is the only pause screen (owner, 13 Dec); the old card only if the menu failed to load
  if (on && window.__home?.pauseMenu) { window.__home.pauseMenu(); return; }
  if (!window.__home) ui.say(on ? 'Paused' : null, on ? 'Click to carry on. Press M for the menu.' : '', false);
}
const pausable = () => mode === 'lobby' || mode === 'walk' || mode === 'ride' || mode === 'look';
window.__pauseHost = { active: () => pausable() && !cinema.active, paused: () => paused, pause: (on) => pause(on), lock: () => lock(), restart: () => location.reload() };
addEventListener('keydown', (e) => {
  if (mode === 'load' || e.repeat) return;
  const c = e.code;
  if (mode === 'ready') { if (c === 'Enter' || c === 'Space') begin(); return; }
  if (cinema.active) { if (c === 'Escape') cinema.skip(); return; }
  if (paused) { if (c === 'Escape' || c === 'KeyP') { pause(false); lock(); } else if (c === 'KeyM') location.assign('/'); return; }
  if (mode === 'say') { if (c === 'Enter' || c === 'Space' || c === 'KeyE') sayDone(); return; }
  if (c === 'Escape' || c === 'KeyP') { if (mode !== 'go') pause(true); return; }
  if (c === 'KeyE' && mode === 'walk') pressButton(car.aim());
  if (c === 'KeyE' && mode === 'lobby' && lobbyIt) lobbyIt.use();
});
addEventListener('click', (e) => { if (mode === 'load' || e.target?.closest?.('#home')) return; if (mode === 'ready') return begin(); if (paused) pause(false); lock(); });
addEventListener('blur', () => { if (pausable()) pause(true); });
const small = () => { document.getElementById('small').hidden = innerWidth >= 900; };
addEventListener('resize', small); small();
function applySettings(s) {
  s = { master: 80, effects: 80, sensitivity: 50, reducedMotion: false, ...(s || {}) };
  sound.volume((s.master / 100) * (s.effects / 100) * 0.9);
  for (const f of [car, lobby]) if (f) f.play.follow.sens = 0.0008 + (s.sensitivity / 100) * 0.0032;
  calm = !!s.reducedMotion;
}
addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }

// ------------------------------------------------------------ every frame
const tclock = new THREE.Clock();
let chatHeld = false;
const feel = liftJuice({ car, clock, mode: () => mode, paused: () => paused });
renderer.setAnimationLoop(() => {
  const dt = Math.min(tclock.getDelta(), 0.1), t = tclock.elapsedTime;
  if (!cur) return;
  ui.tick(dt);
  cur.tick(t, camera);
  for (const f of built) f.step(dt);
  if (cinema.active) cinema.tick(dt);
  else if (mode === 'say') { sayT -= dt; if (sayT <= 0) sayDone(); }
  else if (!paused && mode !== 'load' && mode !== 'ready' && mode !== 'film') {
    tipHold = Math.max(0, tipHold - dt);
    if (mode === 'lobby') stepLobby(dt);
    else {
    if (clock.on) { clock.left -= dt * car.clock * (window.__access?.pace?.() ?? 1); if (clock.left <= 0) { clock.left = 0; late(); } }
    const event = car.step(dt);
    if (event === 'arrived' && ride) arrived();
    if (look) { look.t -= dt; if (look.t <= 0) lookDone(); }
    car.play.update(dt * juice.scale);
    if (turnTo) {
      const fo = car.play.follow, k = Math.min(1, dt * 4);
      let d = turnTo.yaw - fo.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      fo.yaw += d * k; fo.pitch += (turnTo.pitch - fo.pitch) * k;
      if (Math.abs(d) < 0.01) turnTo = null;
    }
    car.eye();
    if (mode === 'walk') {
      const aim = car.aim();
      ui.dot(aim ? 'on' : '');
      if (!told.button && tipHold <= 0) ui.tip('Every floor is open. Look at a button and press E. N for the notebook.', 0.3);
      if (!car.busy && !chat.busy) { visionIn -= dt; if (visionIn <= 0) vision(); }
    }
    }
  }
  showClock();
  feel();
  const quiet = paused || mode === 'film' || cinema.active;
  if (quiet !== chatHeld) { chatHeld = quiet; chat.pause(quiet); }
  if (!quiet) chat.tick(dt);
  post.render(t, dt);   // the floor beyond the doors is drawn first (doorway, through juice's before)
});

// ------------------------------------------------------------ begin
function begin() {
  if (mode !== 'ready') return;
  ui.say(null); ui.film(false);
  sound.unlock(); liftSound.unlock();
  if (lobby) { beginLobby(); return; }
  intoCar();
}
// the leads in the car, its doors shut: the vision of whoever is next, and the clock
let fromLobby = false;
function intoCar() {
  home = car;
  draw(car);
  camera.fov = 62; camera.updateProjectionMatrix();
  lock();
  liftMusic();
  stand();
  mode = 'walk';
  const first = seen() === 0 || fromLobby;
  const seeIt = fromLobby ? Promise.resolve() : vision();
  fromLobby = false;
  seeIt.then(() => {
    clock.on = true;
    if (first) say(`Someone in this tower dies at ${minute}.`, hunt.saved.length ? 'Who is next? Pick the floor.' : 'Find them. Pick the floor.', 3.4);
  });
}
home = lobby || car;
stand();
car.eye();
if (lobby) { draw(lobby); lobby.play.start(); lobby.play.update(0.016); }
ui.show(true); ui.film(true); showClock(); ui.dot(null); ui.floor(null);
const savedNames = ORDER.filter((o) => hunt.saved.includes(o.floor)).map((o) => o.name);
ui.say(lobby ? 'Floor 24' : 'The lift', `${savedNames.length ? `${savedNames.join(', ')} ${savedNames.length > 1 ? 'are' : 'is'} safe. ` : ''}Press Enter.`, true);
mode = 'ready';

window.__game = {
  renderer, camera, post, cinema, car, sets, hunt, target, clock, ui,
  get mode() { return mode; }, get look() { return look; },
  lobby, chat, beginLobby: () => beginLobby(), get talkStep() { return talkStep; },
  begin, vision, press: (id) => pressButton({ button: label(id), far: false }), late,
  set left(s) { clock.left = s; },
};
// Esc lets the mouse go before the page hears the key: that is the player's own pause, so the pause menu opens
for (const p of [lobby, car]) if (p?.play?.input) p.play.input.onLockLost = () => { if (pausable() && !cinema.active && document.hasFocus()) pause(true); };
progress(1, 'Ready');
begin();   // no "press Enter" card (owner, 13 Dec): the lift starts as soon as it is built; the first click takes the mouse
