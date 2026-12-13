import * as THREE from 'three';
import { makePost, BLOOM } from './engine/post.js';
import { warmScene } from './engine/warm.js';
import { loadRoom } from './engine/room.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { buildKitchen } from './rooms/kitchen.js';
import { makePlay } from './play.js';
import { Actor } from './engine/actor.js';
import { loadPerson, preloadPeople } from './engine/people.js';
import { levelBoot } from './ui/level-boot.js';
import { makeKitchenMission } from './missions/kitchen1.js';
import { makeCinema } from './cinema/cinema.js';
import { kitchenPremonition } from './cinema/premo-kitchen.js';
import { portraitOf } from './ui/deathcard.js';
import { sound } from './engine/sound.js';
import { captions } from './story/captions.js';
import { makeTalk } from './story/talk.js';
import { afterVision } from './story/banter.js';
import { ROUND, FLOORS, label } from './tower/floors.js';
import { makeTowerUi, makeLiftSound } from './tower/ui.js';
import { makePortal } from './tower/portal.js';
import { makeLift } from './tower/lift.js';
import { work } from './engine/activity.js';

// The tower hunt (handoff file 10, "The tower: hints, floors, and the full chain when you fail"), Grace's round.
// A hint of four fragments, then the lift. Four floors, each a room already built: the studio on 29, the gym on 21, the
// cafe kitchen on 15 and the car park in the basement, B1. The clock runs from 11:11:30 PM to 11:14:00 PM, when the bead
// lets go of the cold pipe on 15. Look at things closely (F), keep notes (Tab), ride the lift: E at a floor's lift doors
// opens them, you walk into the car, look at a floor button and press E, and walk out when the doors open (a ride costs
// 8 to 15 s of the clock).
// Make the strip safe or cut both strands and Grace lives. Miss, and the whole chain plays as a film, then the round
// starts again in the lift with everything you learned still in your notes.
//
// Every floor is its own scene and its own physics world, loaded once behind the loading screen, and so is the lift car
// (src/tower/lift.js); only the place you are in is stepped. Through the car's open doors you see the floor it stands at,
// and from that floor you see into the car (src/tower/portal.js). The kitchen is the kitchen of level 2, chain and all (src/missions/kitchen1.js, tower mode).
// the game's own loading screen (src/ui/level-boot.js), and the six people of the tower fetched side by side from the start
levelBoot('the tower');
preloadPeople(['sam', 'tanu', 'grace', 'joel', 'frank', 'claire']);
const params = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 80);
const ui = makeTowerUi();
const liftSound = makeLiftSound();
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const NONE = { lever: null, breaker: null };

// ------------------------------------------------------------ the round
const round = { left: ROUND.length, n: 0, over: false, misses: 0 };
const book = { shots: {}, seen: {}, been: {}, hint: false, vision: 0 };   // what you have learned: it outlives every round
const told = { look: false, notes: false, lift: false, step: false, button: false };   // the instructions already given, one at a time
// what the leads say to each other when a vision lets go (src/story/banter.js): said once the lead is walking again
const chat = makeTalk(camera);
let banterNext = null, chatHeld = false;
let mode = 'load';   // load, ready, film (a vision is one), say, walk, inspect, notes, hold, end
let cur = null;      // the place on screen: a floor, or the lift car
let paused = false, hold = false;   // hold: the lead stands still (a panel, the notes or a close look is open)

// ------------------------------------------------------------ the floors
const ORDER = [15, 29, 21, 3];
const floors = {};
const LOADS = ORDER.length + 2;   // the floors, the lift car, and switching the lights on
// the doorway between the car and a floor draws at the size of the picture it is part of
const portal = makePortal(renderer, () => { const rt = post.composer.renderTarget1; return [Math.floor(rt.width), Math.floor(rt.height)]; });
const progress = (k, what) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done: Math.round(k * 1000), total: 1000, label: what } }));
async function person(f, name, x, z, facing) {
  const a = new Actor(name, f.play.physics, x, z);
  const p = await loadPerson(name); a.setModel(p.model, p.clips, p.height); a.id = p.id;
  f.scene.add(a.root); f.play.actors.push(a); a.teleport(x, z, facing);
  return a;
}
for (const [i, id] of ORDER.entries()) {
  const cfg = FLOORS[id], k0 = i / LOADS, k1 = 1 / LOADS;
  const say = id === 3 ? 'The basement, the car park' : `Floor ${id}, the ${cfg.plate.toLowerCase()}`;
  progress(k0, say);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060a);
  scene.fog = new THREE.FogExp2(0x15110e, 0.085);
  const onModels = (n, total) => progress(k0 + k1 * 0.7 * (n / total), say);
  let room, tick, look = {};
  if (cfg.room === 'kitchen') {
    room = await buildKitchen(renderer, onModels);
    scene.environment = room.env; scene.environmentIntensity = room.look.env ?? 0.9;
    renderer.toneMappingExposure = room.look.exposure ?? 0.9;
    if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
    tick = room.tick; look = room.look.post || {};
  } else {
    room = await loadRoom(cfg.room, renderer, onModels);
    roomLook(room, { renderer, scene });
    tick = addRoomFx(room).tick;
    // the leads come out of the lift, and nothing in these rooms is loose yet
    room.data.spots = { ...(room.data.spots || {}), start_a: cfg.lift.out, start_b: cfg.lift.partner };
    room.loose = {};
  }
  const exposure = renderer.toneMappingExposure;
  scene.add(room.group);
  progress(k0 + k1 * 0.75, say);
  const play = await makePlay({ canvas, camera, room, scene });
  const f = floors[id] = { id, cfg, scene, room, tick, look, exposure, play, partner: null, who: null, mission: null };
  if (cfg.room === 'kitchen') {
    f.mission = await makeKitchenMission({ room, play, scene, camera, renderer, cameras: room.cameras, tower: { left: () => round.left, held: () => hold || mode !== 'walk' || cur !== floors[15] } });
    f.partner = f.mission.partner;
  } else {
    const L = cfg.lift, yaw = Math.atan2(L.out[0] - L.door[0], L.out[2] - L.door[2]);
    f.partner = await person(f, play.player.id === 'tanu' ? 'sam' : 'tanu', L.partner[0], L.partner[2], yaw);
    const w = cfg.person;
    f.who = await person(f, w.id, w.at[0], w.at[1], Math.atan2(w.face[0] - w.at[0], w.face[1] - w.at[1]));
    work(f.who, w.clip, w.pace);   // at their own job (src/engine/activity.js)
    // its lift doors are part of its baked walls: when the car is here, a sheet over them shows the car, doors and all
    f.gate = portal.sheet(L.w, L.h); f.gate.rotation.y = Math.PI; f.gate.position.set(L.x, L.h / 2, L.face - 0.006);
    scene.add(f.gate);
  }
  // the room's own shadows are baked into it: only the people throw live ones, which keeps that pass tiny
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  // a panel, the notes or a close look holds the lead still. The kitchen frees the lead every step, so this runs after it.
  play.hooks.push(() => { if (hold && cur === f) play.player.locked = true; });
  play.input.onLockLost = () => { if (cur === f && (mode === 'walk' || mode === 'inspect') && !round.over) pause(true); };
}
const mission = floors[15].mission;
const jug = floors[15].room.props.metal_jug, jugRest = jug && { p: jug.position.clone(), q: jug.quaternion.clone() };
progress(ORDER.length / LOADS, 'The lift');
const car = floors.lift = await makeLift({ renderer, canvas, camera, portal, sound: liftSound, person, onProgress: (n, total) => progress((ORDER.length + 0.7 * n / total) / LOADS, 'The lift') });
car.play.hooks.push(() => { if (hold && cur === car) car.play.player.locked = true; });
car.play.input.onLockLost = () => { if (cur === car && mode === 'walk' && !round.over) pause(true); };

// ------------------------------------------------------------ the picture
const post = makePost(renderer, floors[15].scene, camera, floors[15].look);
const LOOK = { vignette: 0.55, grain: 0.035, black: 0, cool: 1, saturation: 1 };
function applyLook(look) {
  const v = { ...LOOK, ...look }, u = post.grade.uniforms;
  post.bloom.strength = BLOOM.strength; post.bloom.radius = BLOOM.radius; post.bloom.threshold = BLOOM.threshold;   // the same subtle glow on every floor
  u.uVignette.value = v.vignette; u.uGrain.value = v.grain; u.uBlack.value = v.black; u.uCool.value = v.cool; u.uSat.value = v.saturation;
}
const cinema = makeCinema({ camera, canvas });
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  post.setSize(w, h, dpr);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  cinema.resize();
}
window.addEventListener('resize', resize);
resize();
post.warm();
for (const [i, id] of [...ORDER, 'lift'].entries()) {
  progress((ORDER.length + 1 + i / (ORDER.length + 1)) / LOADS, 'Switching the lights on');
  const f = floors[id];
  renderer.toneMappingExposure = f.exposure;
  if (f.gate) f.gate.visible = true;   // the doorway's own shader is made ready with the rest
  await warmScene(renderer, f.scene, camera);
  if (f.gate) f.gate.visible = false;
}

// which floor the picture shows
function draw(id) {
  const f = floors[id];
  if (cur && cur !== f) { cur.play.active = false; cur.play.input.enabled = false; }
  cur = f;
  post.composer.passes[0].scene = f.scene;
  renderer.toneMappingExposure = f.exposure;
  applyLook(f.look);
  renderer.shadowMap.autoUpdate = true;
}
// each place has its own sound: the rain and the hum here, and the music of its floor where the game has it
// (src/engine/music.js, when that file is in the build: music.floor(29 | 21 | 15 | 3 | 'lift'))
let music = null;
for (const load of Object.values(import.meta.glob('./engine/music.js'))) load().then((m) => { music = m.music || null; }).catch(() => {});
const beds = (id) => {
  sound.bed('rain', id === 15 || id === 29 || id === 21); sound.bed('hum', id === 15 || id === 3 || id === 21);
  if (music && music.floor) { try { music.floor(id); } catch { /* no music for this place */ } }
};

// ------------------------------------------------------------ films: the hint, the chain when you fail, the save you did not see
let grab = null;   // the fragment whose still is taken from the next frame drawn
const stillCv = document.createElement('canvas'); stillCv.width = 478; stillCv.height = 200;
function still() {
  const g = stillCv.getContext('2d'), w = canvas.width, h = canvas.height, fh = Math.min(h, w / 2.39), fw = fh * 2.39;
  g.drawImage(canvas, (w - fw) / 2, (h - fh) / 2, fw, fh, 0, 0, stillCv.width, stillCv.height);
  return stillCv.toDataURL('image/jpeg', 0.82);
}
// the kitchen as a film set: the room as it was at the start, the leads out of shot, Grace at her mat or not there at all
// keep: the room stays as the leads left it (a jug under the pipe, the strip dark, the skillet pushed back)
function stage(withGrace, keep = false) {
  closeAll();
  car.halt();
  draw(15);
  cur.play.active = false; cur.play.input.enabled = false; cur.play.cinema = null;
  if (keep) { mission.story.stop(); mission.hud.show(false); sound.quiet(); for (const a of [mission.player, mission.partner]) a.root.visible = false; }
  else mission.stop();
  const g = mission.grace, mat = cur.room.data.spots.mat;
  g.root.visible = withGrace;
  if (withGrace) g.teleport(mat[0], mat[2]);
}
// the words under a film carry a tag (src/story/captions.js): the level's films are premonitions, these are not
function tag(text) { captions.show(''); const el = document.querySelector('#premo-cap .tag'); if (el) { el.textContent = text; el.hidden = !text; } }
// a film that was skipped still ends on its last picture
function restOn(s) {
  const c = s.to || s.cam, hfov = 2 * Math.atan(18 / (s.lens || 35));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / Math.min(camera.aspect, 2.39))); camera.updateProjectionMatrix();
  camera.position.fromArray(c.pos); camera.lookAt(c.look[0], c.look[1], c.look[2]);
}
async function film(shots, opts = {}) {
  mode = 'film'; ui.film(true);
  await post.film.play(cinema, shots, { ...opts, reduced: () => !!mission.st.calm });
  ui.film(false);
}
// The visions: what the lead is shown of the death to come, a little at a time. The first is the least there is, a bead
// of water on a pipe and a time. Then the round waits to see what the lead makes of it. While they are no nearer to
// stopping it, another cuts in at a moment nobody can count on, each showing more than the one before: sparks at a
// grey box, steam against copper, copper swinging, the drop landing on a live strip, and at last the room itself.
function visionShots() {
  const T = mission.T, frag = (id, s) => ({ frag: id, caption: '', lens: 85, fstop: 2, ...s });
  return [
    frag('bead', { dur: 1.6, chain: [0.1, 0.5], cam: { pos: [-0.2, 2.85, 1.4], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.25, 2.88, 1.32], look: [-0.85, 3.3, 0.47] } }),
    frag('hum', { dur: 1.2, lens: 50, chain: [T.surge + 0.15, T.surge + 0.95], cam: { pos: [2.5, 1.55, 2.8], look: [1.95, 1.47, 3.78] }, sounds: ['surge'] }),
    frag('steam', { dur: 1.2, chain: [T.lever + 0.05, T.lever + 0.7], cam: { pos: [0.75, 1.4, 1.55], look: [1.45, 1.3, 0.65] }, sounds: ['pipe_burst'] }),
    frag('copper', { dur: 1.4, chain: [T.breaker + 0.35, T.peg - 0.25], cam: { pos: [1.75, 1.95, 1.55], look: [0.66, 2.2, 0.5] }, to: { pos: [1.68, 1.95, 1.6], look: [0.66, 2.2, 0.5] }, sounds: ['slide'] }),
    frag('strip', { dur: 1.5, lens: 35, fstop: 2.8, chain: [T.strip - 0.6, T.strip + 0.4], cam: { pos: [0.4, 1.6, 1.6], look: [-0.8, 1.0, 0.45] }, to: { pos: [0.32, 1.52, 1.52], look: [-0.8, 1.0, 0.45] }, sounds: ['drop'] }),
    frag('room', { dur: 2.2, lens: 35, fstop: 5.6, grace: true, chain: [0.1, 0.5], cam: { pos: [1.7, 1.75, 2.1], look: [0.25, 1.3, -0.7] }, to: { pos: [1.6, 1.75, 2.0], look: [0.25, 1.3, -0.7] } }),
  ];
}
// takes the still for the notes from a little past the middle of a vision
const stillOf = () => { let got = false; return (local, s) => { if (!got && s.frag && local > s.dur * 0.55) { got = true; grab = s.frag; } }; };
// the first vision, before the round begins
async function playHint() {
  stage(false);
  await film([visionShots()[0], { caption: '', card: { name: '', line: '11:14 PM', len: 'film', seed: 31, portrait: null } }], { pose: (t) => mission.pose(t, NONE), onFrame: stillOf() });
  book.hint = true; book.vision = Math.max(book.vision, 1); banterNext = 'bead';
  say('Someone in this tower dies at 11:14.', 'Find them.', 3.4, newRound);
}
// The lead is getting somewhere: the drop has nowhere to go, Grace has been sent to the door, the jug is in their hand,
// or they are on Grace's floor and have looked closely at the pipe or the strip. Until then the visions keep coming.
const near = () => mission.st.fix.off || mission.kitchenSaves.graceAway || mission.kitchenSaves.S.carrying || (cur.id === 15 && !!(book.seen['15:strip'] || book.seen['15:pipe']));
let visionIn = 0;   // seconds of walking until the next vision
const nextVision = () => { visionIn = 16 + Math.random() * 14; };
// a vision in the middle of the round: it cuts in wherever the lead is, and the clock holds for it
async function vision() {
  const shot = visionShots()[book.vision];
  if (!shot || mode !== 'walk' || round.over) return;
  const from = cur, k = floors[15], fov = camera.fov;
  closeAll();
  from.play.active = false; from.play.input.enabled = false;
  draw(15);
  k.play.cinema = null;
  const people = [k.play.player.root, k.partner.root, mission.grace.root], was = people.map((o) => o.visible);
  people[0].visible = false; people[1].visible = false; people[2].visible = !!shot.grace;
  // the last vision has Grace in it, at her counter: she is stood there for it and put back after
  const g = mission.grace, stood = [g.pos.x, g.pos.z, g.facing], mat = k.room.data.spots.mat;
  if (shot.grace) g.teleport(mat[0], mat[2], Math.atan2(0.2 - mat[0], 0.3 - mat[2]));
  mission.hud.show(false);
  ui.cut(0.085);
  await film([shot], { pose: (t) => mission.pose(t, NONE), onFrame: stillOf() });
  // the kitchen as it was, with its bead still on the pipe
  mission.pose(0, NONE); mission.kitchenSaves.hold();
  k.room.beadBusy = false; k.room.props.bead.visible = true; k.room.props.bead.position.fromArray(k.room.data.bead);
  people.forEach((o, i) => { o.visible = was[i]; });
  if (shot.grace) g.teleport(stood[0], stood[1], stood[2]);
  book.vision += 1; nextVision(); banterNext = shot.frag;
  // and the lead, back where they stood
  draw(from.id);
  from.play.active = true; from.play.input.enabled = true; from.play.input.release();
  camera.fov = fov; camera.updateProjectionMatrix();
  mission.hud.show(from.id === 15);
  ui.cut(0.085);
  mode = 'walk';
}
// the chain, whole, when nobody stopped it: the level's own premonition without its last shot, which takes it back
async function failFilm() {
  stage(true);
  if (music) music.floor(15);
  const shots = kitchenPremonition({ mission, renderer }).slice(0, -1);
  tag('11:14 PM');
  shots[0] = { ...shots[0], caption: 'Floor 15, the cafe kitchen.' };
  shots[1] = { ...shots[1], caption: '' };
  const last = shots[shots.length - 1];
  shots[shots.length - 1] = { ...last, card: { ...last.card, line: 'Floor 15, 11:14 PM' } };
  await film(shots, { pose: (t) => mission.pose(t, NONE) });
  missed();
}
// the lead watched it happen: only her card is left to show
async function cardFilm() {
  const g = mission.grace;
  cur.play.active = false; cur.play.input.enabled = false;
  mission.hud.show(false); mission.story.talk.stop();
  await film([{ caption: '', card: { name: 'Grace', line: 'Floor 15, 11:14 PM', len: 'level', seed: 19, portrait: () => portraitOf(renderer, g) } }]);
  missed();
}
// the drop had nowhere to go and the leads were somewhere else: it falls, lands on a dead strip or in the jug, and
// Grace goes on wiping the counter (or is at the front door, if she was sent there too)
async function savedFilm() {
  const sv = mission.kitchenSaves, into = mission.st.fix.how === 'jug';
  stage(!sv.graceAway, true);
  if (music) music.play('kitchen');
  if (sv.S.carrying && jug) { sv.S.carrying = false; jug.position.copy(jugRest.p); jug.quaternion.copy(jugRest.q); }   // nobody is there to hold it
  tag('11:14 PM');
  const T = mission.T, g = mission.grace, bead = cur.room.props.bead, dead = T.strip - 0.001;
  g.facing = Math.atan2(0.2 - g.pos.x, 0.3 - g.pos.z); g.root.rotation.y = g.facing;
  work(g, 'reach', 0.45);   // slicing at the counter (src/engine/activity.js)
  const shots = [
    { caption: 'Floor 15, the cafe kitchen.', dur: 1.1, lens: 50, chain: [0.1, 0.45], cam: { pos: [-0.2, 2.85, 1.4], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.25, 2.88, 1.32], look: [-0.85, 3.3, 0.47] } },
    { caption: '', dur: 1.3, lens: 24, chain: [T.strip - 0.7, dead], cam: { pos: [-0.15, 1.12, 1.4], look: [-0.85, 2.0, 0.45] }, to: { pos: [-0.15, 1.1, 1.4], look: [-0.85, 1.4, 0.45] }, sounds: ['drop'] },
    { dur: 1.5, lens: 35, chain: [dead, dead], cam: { pos: [0.4, 1.6, 1.6], look: [-0.8, 1.0, 0.45] }, sounds: ['drop'] },
    // the room as it stays: the strip and the skillet on the marble, the copper still on its peg, Grace at her counter
    { caption: into ? 'The drop fell into a steel jug.' : 'The drop fell on a dead strip.', dur: 3, lens: 35, fstop: 5.6, chain: [dead, dead], cam: { pos: [1.7, 1.75, 2.1], look: [0.25, 1.3, -0.7] }, to: { pos: [1.6, 1.75, 2.0], look: [0.25, 1.3, -0.7] } },
  ];
  await film(shots, { pose: (t, s) => { mission.pose(t, NONE); sv.hold(); if ((s !== shots[0] && s !== shots[1]) || (into && bead.position.y < sv.jugTop())) bead.visible = false; } });
  mission.pose(dead, NONE); sv.hold(); bead.visible = false; restOn(shots[shots.length - 1]);
  end();
}
// Grace was sent to the front door and the leads were somewhere else: the chain runs whole, and the rack comes down
// on an empty mat (the shots are the level's own, without her)
async function awayFilm() {
  stage(false);
  if (music) music.floor(15);
  tag('11:14 PM');
  const T = mission.T;
  const shots = [
    { caption: 'Floor 15, the cafe kitchen.', dur: 1.3, lens: 24, chain: [T.strip - 0.7, T.strip], cam: { pos: [-0.15, 1.12, 1.4], look: [-0.85, 2.0, 0.45] }, to: { pos: [-0.15, 1.1, 1.4], look: [-0.85, 1.4, 0.45] }, sounds: ['drop'] },
    { caption: '', dur: 0.8, lens: 35, chain: [T.strip, T.toaster + 0.1], cam: { pos: [0.4, 1.6, 1.6], look: [-0.8, 1.0, 0.45] }, sounds: ['arc_2'] },
    { dur: 0.6, lens: 50, chain: [T.lever - 0.3, T.lever + 0.1], cam: { pos: [0.3, 1.6, 1.9], look: [1.45, 1.3, 0.65] }, sounds: ['pipe_burst'] },
    { dur: 1.0, lens: 50, chain: [T.lever, T.breaker + 0.2], cam: { pos: [-0.6, 1.55, -1.9], look: [1.9, 1.4, 3.7] }, sounds: ['surge'] },
    { dur: 1.6, lens: 24, chain: [T.peg - 0.1, T.freeze], cam: { pos: [-0.4, 0.6, -2.2], look: [0.1, 1.6, 0.1] }, to: { pos: [-0.4, 0.6, -2.2], look: [0.1, 1.0, 0.1] }, sounds: ['peg_snap'] },
    { caption: 'The rack came down on an empty mat.', dur: 2.8, lens: 35, fstop: 5.6, chain: [T.freeze, T.freeze], cam: { pos: [1.7, 1.75, 2.1], look: [0.25, 1.0, -0.7] }, to: { pos: [1.6, 1.75, 2.0], look: [0.25, 1.0, -0.7] }, sounds: ['tray_crash'] },
  ];
  await film(shots, { pose: (t) => mission.pose(t, NONE) });
  mission.pose(T.freeze, NONE); restOn(shots[shots.length - 1]);
  end('away');
}

// ------------------------------------------------------------ a line on its own
let sayT = 0, sayThen = null;
function say(big, small, seconds, then) { mode = 'say'; ui.say(big, small, true); sayT = seconds; sayThen = then; }
function sayDone() { const then = sayThen; sayThen = null; sayT = 0; ui.say(null); if (then) then(); }

// ------------------------------------------------------------ rounds
function newRound() {
  round.n += 1; round.left = ROUND.length; round.over = false;
  draw(15);
  cur.play.active = false; cur.play.input.enabled = false;   // nobody is on a floor: the leads are in the car
  mission.stop(); mission.start(); mission.skipTo('read', mission.T.read - round.left);
  mission.hud.show(false);
  renderer.toneMappingExposure = cur.exposure;
  sound.quiet();
  ui.say(null); ui.clock(round.left);
  // in the car, where the skywalk was, its doors shut: the lead faces the plate of floor buttons
  car.reset(24);
  nextVision();
  const at = car.room.data.spots.start_a, plate = car.room.data.plate.pos;
  intoCar(at[0], at[2], Math.atan2(plate[0] - at[0], plate[2] - at[2]), -0.33);
  if (round.n > 1) { ui.tip('It has not happened yet. It is 11:11 again.', 5); tipHold = 5; }
}
function missed() { round.misses += 1; newRound(); }
function end(how) {
  mode = 'end'; hold = true;
  mission.hud.show(false); mission.story.talk.stop();
  ui.dot(null); ui.tip(''); ui.floor(15);
  ui.say('Grace is alive.', `${how === 'away' ? 'She was at the front door when it fell.' : 'She will never know why.'} Press R to play the round again, or M for the menu.`, false, true);
}
// 11:14:00 PM
function zero() {
  if (cur.id === 15 && mode !== 'film') { closeAll(); mode = 'walk'; return; }   // the lead is in the kitchen: it happens in front of them
  car.halt();
  if (mission.st.fix.off) savedFilm(); else if (mission.kitchenSaves.graceAway) awayFilm(); else failFilm();
}

// ------------------------------------------------------------ the lift
// The car is a place of its own. Where it stands at a floor, its doorway sits just behind that floor's lift doors: a
// point of the car is the same point of the floor moved by shiftOf (every floor's doors are in its south wall and the
// car's are in its north one, so nothing turns).
const shift = new THREE.Vector3();
const shiftOf = (id) => { const L = FLOORS[id].lift; return shift.set(L.x, 0, L.face + 0.96); };
let linger = 0;    // seconds until the doors of a car nobody stepped into shut again
let tipHold = 0;   // seconds a line on screen is left alone before the next instruction
// the leads are in the car: the lead stands at x, z of it, looking along yaw
function intoCar(x, z, yaw, pitch) {
  closeAll();
  draw('lift');
  car.play.start(); car.play.frozen = false; car.play.cinema = null;
  car.stand(x, z, yaw, pitch);
  camera.fov = 62; camera.updateProjectionMatrix();
  mission.hud.show(false);
  beds(car.doors > 0 ? car.at : 'lift');
  ui.floor(null); target = null;
  mode = 'walk';
}
// E at a floor's lift doors: they open, and the car is behind them
function callLift() {
  const f = cur;
  told.lift = true;
  car.place(f.id);
  if (!f.gate) {   // the cafe kitchen has no lift doors of its own: out through its alley door, and the car is there
    car.openDoors(true); liftSound.doors();
    intoCar(0, -car.half + 0.47, 0);
    ui.cut(0.22);
    return;
  }
  car.openDoors(); linger = 7;
  if (!told.step) { told.step = true; ui.tip('Step into the lift.', 4); tipHold = 4; }
}
// through a floor's open doors, into the car
function stepIn() {
  const f = cur, p = f.play.player.pos, fo = f.play.follow;
  shiftOf(f.id);
  intoCar(Math.max(-0.3, Math.min(0.3, p.x - shift.x)), -car.half + 0.47, fo.yaw, fo.pitch * 0.5);
  ui.cut(0.1);
}
// E on a button of the car's plate
function pressButton(t) {
  if (t.far) { ui.tip('Too far to reach.', 2); tipHold = 2; return; }
  const did = car.press(t.button);
  told.button = true;
  if (did === 'locked') { sound.play('locked'); ui.tip('24 does not light. The skywalk is gone.', 4); tipHold = 4; }
  else if (tipHold <= 0) ui.tip('');
}
// the car, every frame: its doors and its ride, and the floor it stands at, which goes on living while it is seen
// through the open doors
function stepLift(dt, t) {
  tipHold = Math.max(0, tipHold - dt);
  const event = car.step(dt);
  if (event === 'left') beds('lift');
  else if (event === 'arrived') { const f = floors[car.at]; if (f.mission) f.mission.arrive(); beds(car.at); }
  if (cur !== car && car.open) { linger -= dt; if (linger <= 0) car.shut(); }
  const f = floors[car.at];
  if (cur === car && f && car.doors > 0) {
    f.play.active = true; f.play.update(dt); f.play.active = false;
    if (f.mission) f.mission.frame(dt, t);
  }
}
// walking through the open doors, either way
function thresholds() {
  if (car.doors < 0.9 || car.busy) return;
  if (cur === car) {
    const p = car.play.player.pos;
    if (p.z < -car.half + 0.37 && Math.abs(p.x) < 0.36) { enterFloor(car.at); linger = 1.4; }
  } else if (cur.gate && car.at === cur.id) {
    const p = cur.play.player.pos, L = cur.cfg.lift;
    if (p.z > L.wall - 0.4 && Math.abs(p.x - L.x) < 0.38) stepIn();
  }
}
// The doorway between the car and the floor it stands at, drawn before the picture it is part of. From the car, the
// floor without the leads (they are in the car); from the floor, the car without them (they are on the floor).
function doorway(t) {
  car.gate.visible = false;
  for (const id of ORDER) if (floors[id].gate) floors[id].gate.visible = false;
  const f = floors[car.at];
  if (!f || f === car || car.doors <= 0.002 || cinema.active || mode === 'film' || mode === 'load') return;
  shiftOf(f.id);
  if (cur === car) {
    const a = f.play.player.root, b = f.partner.root, av = a.visible, bv = b.visible;
    a.visible = false; b.visible = false;
    car.gate.visible = true;
    portal.render(camera, f.scene, shift, f.exposure / car.exposure, f.cfg.lift.face - 0.004, (eye) => f.tick(t, eye));
    a.visible = av; b.visible = bv;
  } else if (cur === f && f.gate) {
    f.gate.visible = true;
    car.partner.root.visible = false;
    portal.render(camera, car.scene, shift.negate(), car.exposure / f.exposure);
    car.partner.root.visible = true;
  }
}
// out of the lift, onto a floor
function enterFloor(id) {
  draw(id);
  const f = cur, L = f.cfg.lift;
  hold = false;
  f.play.start(); f.play.frozen = false; f.play.cinema = null;
  if (f.mission) f.mission.arrive();
  else {
    const yaw = Math.atan2(L.out[0] - L.door[0], L.out[2] - L.door[2]);
    f.play.player.teleport(L.out[0], L.out[2], yaw); f.partner.teleport(L.partner[0], L.partner[2], yaw);
    f.play.follow.yaw = yaw; f.play.follow.pitch = -0.08;
  }
  f.play.player.locked = false;
  f.play.follow.cur = f.play.follow.dist;
  book.been[id] = true; car.place(id);
  mission.hud.show(id === 15);
  beds(id);
  ui.floor(id); ui.cut(0.12);
  mode = 'walk';
  if (!told.look) ui.tip('Look at something and press I.');
}

// ------------------------------------------------------------ looking, and looking closely
const fwd = new THREE.Vector3(), v = new THREE.Vector3(), at3 = new THREE.Vector3();
let target = null;   // what the dot is on: { thing } or { lift: true }
function aim() {
  if (cur === car) return car.aim();   // in the car there is only the plate of floor buttons
  const p = cur.play.player.pos; camera.getWorldDirection(fwd);
  let best = null, bestK = 1;
  const test = (at, size, reach, what) => {
    if (Math.hypot(at[0] - p.x, at[2] - p.z) > reach) return;
    v.fromArray(at).sub(camera.position); const d = v.length(); v.divideScalar(d);
    const a = Math.acos(Math.min(1, v.dot(fwd))), lim = Math.min(0.3, Math.max(0.11, Math.atan(size * 0.75 / d)));
    if (a / lim < bestK) { bestK = a / lim; best = what; }
  };
  for (const th of cur.cfg.things) test(th.at, th.size, 3.2 + th.size, { thing: th });
  if (!round.over) test(cur.cfg.lift.door, 1.3, 2.6, { lift: true });
  return best;
}
const stripOff = () => mission.kitchenSaves.S.strip;
const textOf = (th) => (th.use === 'strip' && stripOff() ? 'The power strip on the marble. Its switch is off now.' : th.text);
const keysOf = (th) => (th.use === 'strip' && !stripOff() ? 'E switches it off. F steps back.' : 'F steps back.');
const FRAG_SOUND = { copper: 'slide', hum: 'surge', steam: 'steam', bead: 'drop', strip: 'drop' };
let insp = null;
function inspect(th) {
  const f = cur, p = f.play.player.pos, key = `${f.id}:${th.id}`;
  at3.fromArray(th.at);
  const dir = new THREE.Vector3(p.x, 1.55, p.z).sub(at3), far = dir.length(); dir.normalize();
  const d = Math.min(Math.max(0.55, th.size * 2.2), Math.max(0.5, far * 0.85));
  insp = { th, at: at3.clone(), dir, d, yaw: f.play.follow.yaw, pitch: f.play.follow.pitch, fov: THREE.MathUtils.radToDeg(2 * Math.atan(th.size / (1.2 * d))), flash: 0, gain: th.gain || 1 };
  mode = 'inspect'; hold = true;
  ui.dot(null); ui.tip(''); ui.see(textOf(th), keysOf(th));
  post.film.begin();
  if (th.frag && book.hint && book.shots[th.frag] && !book.seen[key]) insp.flash = 0.5;   // it looks like something from the hint
  book.seen[key] = true;
  if (!told.look) told.look = true;
}
function stepInspect(dt) {
  const f = cur, fo = f.play.follow;
  // the mouse moves the view a little way round the thing
  const yaw = Math.max(-0.6, Math.min(0.6, fo.yaw - insp.yaw)), pitch = Math.max(-0.35, Math.min(0.35, fo.pitch - insp.pitch));
  fo.yaw = insp.yaw + yaw; fo.pitch = insp.pitch + pitch;
  v.copy(insp.dir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
  v.y = Math.max(-0.6, Math.min(0.9, v.y - pitch * 0.8)); v.normalize();
  v.multiplyScalar(insp.d).add(insp.at);
  f.play.cinema = { pos: [v.x, Math.max(0.12, v.y), v.z], look: insp.at.toArray() };
  camera.fov += (insp.fov - camera.fov) * Math.min(1, dt * 10); camera.updateProjectionMatrix();
  // the eye opens up on something in a dark corner
  renderer.toneMappingExposure += (f.exposure * insp.gain - renderer.toneMappingExposure) * Math.min(1, dt * 4);
  post.lens.focus = insp.d; post.lens.fstop = 2.4; post.lens.mm = 0; post.lens.shutter = 0;
  if (insp.flash > 0) {
    insp.flash -= dt;
    if (insp.flash <= 0) { ui.cut(0.085); ui.flash(book.shots[insp.th.frag], 0.55); sound.play(FRAG_SOUND[insp.th.frag]); }
  }
}
function endInspect() {
  if (!insp) return;
  const f = cur;
  f.play.follow.yaw = insp.yaw; f.play.follow.pitch = insp.pitch;
  f.play.cinema = null; f.play.player.locked = false;
  camera.fov = 55; camera.updateProjectionMatrix();
  renderer.toneMappingExposure = f.exposure;
  post.film.end();
  insp = null; hold = false; mode = 'walk';
  ui.see(null);
  if (!told.notes) { told.notes = true; ui.tip('Tab opens your notes.', 6); }
}
// E on a thing that can be worked, while it is looked at closely: the same save its prompt makes (mission.saves)
function use(th) {
  if (!th || !th.use) return;
  const p = cur.play.player, sv = mission.saves.find((x) => x.id === th.use);
  if (Math.hypot(th.at[0] - p.pos.x, th.at[2] - p.pos.z) > 1.7) { ui.tip('Too far to reach.', 2); return; }
  if (sv && sv.when()) { sv.use(p); p.play('reach', { once: true }); if (insp) ui.see(textOf(th), keysOf(th)); }
}
function notes(on) {
  if (on) { mode = 'notes'; hold = true; ui.dot(null); ui.tip(''); ui.notes.show(true, book); told.notes = true; }
  else { ui.notes.show(false); hold = false; cur.play.player.locked = false; mode = 'walk'; }
}
// everything that can be open over the walk, shut
function closeAll() {
  chat.stop();
  if (insp) endInspect();
  if (ui.notes.open) ui.notes.show(false);
  ui.see(null); ui.tip(''); ui.dot(null);
  if (paused) ui.say(null);
  hold = false; paused = false;
  if (cur) { cur.play.frozen = false; cur.play.player.locked = false; }
}
function pause(on) {
  if (paused === on || !cur) return;
  paused = on; cur.play.frozen = on;
  ui.say(on ? 'Paused' : null, on ? 'Click to carry on. Press M for the menu.' : '', false);
}

// ------------------------------------------------------------ keys
const lock = () => { if (cur) cur.play.input.lock(); };
window.addEventListener('keydown', (e) => {
  if (mode === 'load' || e.repeat) return;
  const c = e.code;
  if (mode === 'ready') { if (c === 'Enter' || c === 'Space') begin(); return; }
  if (c === 'Tab') e.preventDefault();
  if (cinema.active) { if (c === 'Escape') cinema.skip(); return; }
  if (paused) { if (c === 'Escape' || c === 'KeyP') { pause(false); lock(); } else if (c === 'KeyM') location.assign('/'); return; }
  if (mode === 'say') { if (c === 'Enter' || c === 'Space' || c === 'KeyE') sayDone(); return; }
  if (mode === 'end') { if (c === 'KeyM') location.assign('/'); else if (c === 'KeyR') { ui.say(null); newRound(); } return; }
  if (mode === 'notes') { if (c === 'Tab' || c === 'Escape' || c === 'KeyH') notes(false); return; }
  if (mode === 'inspect') { if (c === 'KeyI' || c === 'Escape') endInspect(); else if (c === 'KeyE') use(insp.th); return; }
  if (mode !== 'walk') return;
  if (c === 'Escape' || c === 'KeyP') { if (!round.over) pause(true); }
  else if (round.over) return;   // the chain is running: nothing to open now
  else if (cur.id === 15 && mission.story.open) return;   // talking to Grace: E and 1 to 3 are hers
  else if (c === 'Tab' || c === 'KeyH') notes(true);
  else if (c === 'KeyI' && target && target.thing) inspect(target.thing);
  else if (c === 'KeyE' && cur.id === 15 && mission.st.prompt) return;   // a save in reach takes E (the kitchen's own prompt)
  else if (c === 'KeyE' && target && target.lift) callLift();
  else if (c === 'KeyE' && target && target.button) pressButton(target);
});
window.addEventListener('click', () => { if (mode === 'load') return; if (mode === 'ready') return begin(); if (paused) pause(false); lock(); });
window.addEventListener('blur', () => { if (mode === 'walk' && !round.over) pause(true); });
const small = () => { document.getElementById('small').hidden = window.innerWidth >= 900; };
window.addEventListener('resize', small); small();
// settings from the menu (src/ui/menu.js): volume, mouse speed and reduced motion
function applySettings(s) {
  s = { master: 80, effects: 80, sensitivity: 50, reducedMotion: false, ...(s || {}) };
  sound.volume((s.master / 100) * (s.effects / 100) * 0.9);
  for (const f of Object.values(floors)) f.play.follow.sens = 0.0008 + (s.sensitivity / 100) * 0.0032;
  mission.st.calm = !!s.reducedMotion;
}
window.addEventListener('bat:settings', (e) => applySettings(e.detail));
let saved = null;
try { saved = JSON.parse(localStorage.getItem('bat.settings') || 'null'); } catch { /* defaults */ }
applySettings(saved);

// ------------------------------------------------------------ every frame
const clock = new THREE.Clock();
let holdT = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  if (!cur) return;
  ui.tick(dt);
  cur.tick(t, camera);
  if (cinema.active) { cinema.tick(dt); mission.grace.update(dt); }
  else if (mode === 'say') { sayT -= dt; if (sayT <= 0) sayDone(); }
  else if (!paused && mode !== 'load' && mode !== 'ready' && mode !== 'film') {
    if (!round.over && mode !== 'end') round.left -= dt * car.clock * (window.__access?.pace?.() ?? 1);   // a ride costs more of the clock than it takes
    if (!round.over && round.left <= 0) { round.left = 0; round.over = true; zero(); }
    if (mode !== 'end' && mode !== 'film') stepLift(dt, t);
    if (cur.play.active) {
      cur.play.update(dt);
      if (cur.mission) cur.mission.frame(dt, t);
      if (cur === car) car.eye();   // the car is seen through the lead's own eyes
      if (mode === 'inspect') stepInspect(dt);
      if (mode === 'walk') {
        target = round.over ? null : aim();
        ui.dot(target ? 'on' : '');
        if (target && target.lift && !told.lift && told.look) ui.tip('E calls the lift.', 0.3);
        if (cur === car && !told.button && !car.busy && tipHold <= 0) ui.tip('Look at a floor button and press E.', 0.3);
        if (!round.over) thresholds();
        // back from a vision: the lead who saw it tells the other, shaken, and the other says where to look
        if (banterNext && !round.over) { afterVision(chat, { seer: cur.play.player, partner: cur.partner, key: 'tower:' + banterNext, pin: true }); banterNext = null; }
        // no nearer to stopping it: the next vision is on its way
        if (mode === 'walk' && !round.over && !car.busy && round.left > 14 && book.vision < 6 && !near() && !mission.story.open) { visionIn -= dt; if (visionIn <= 0) vision(); }
        if (round.over && cur.id === 15) {   // the chain is running in front of the lead
          const ph = mission.st.phase;
          if (ph === 'miss') { mode = 'hold'; holdT = 1.2; ui.dot(null); }
          else if (ph === 'done' && !mission.story.talk.busy) end(mission.st.graceSaved ? 'away' : '');   // once they have said what they say after a save
        }
      } else if (mode === 'hold') { holdT -= dt; if (holdT <= 0) cardFilm(); }
    }
    else if (mode === 'end') mission.grace.update(dt);   // after the film of a save: she goes on wiping the counter
    ui.clock(round.left, mode !== 'end');
  }
  // the lines hold with the game (paused, or a film over them) and go on after
  const quiet = paused || mode === 'film' || cinema.active;
  if (quiet !== chatHeld) { chatHeld = quiet; chat.pause(quiet); }
  if (!quiet) chat.tick(dt);
  doorway(t);
  post.render(t, dt);
  if (grab) { book.shots[grab] = still(); grab = null; }
});

// ------------------------------------------------------------ begin
function begin() {
  if (mode !== 'ready') return;
  ui.say(null); ui.film(false);
  sound.unlock(); liftSound.unlock();
  floors[15].play.input.lock();
  if (params.has('nofilm')) { book.hint = true; book.vision = 1; draw(15); newRound(); } else playHint();
}
draw(15);
ui.show(true); ui.film(true); ui.clock(round.left, false); ui.dot(null);
ui.say('The tower', 'Press Enter to begin.', true);
mode = 'ready';

// for tests and for looking around: window.__game.go(21) steps out on a floor, .left = 5 moves the clock
window.__game = {
  renderer, camera, post, cinema, floors, round, book, ui, mission, told,
  get mode() { return mode; }, get floor() { return cur ? cur.id : null; }, get target() { return target; }, get paused() { return paused; },
  car, begin, playHint, vision, near, get visionIn() { return visionIn; }, set visionIn(v) { visionIn = v; }, go: enterFloor, call: callLift, stepIn, press: (id) => pressButton({ button: label(id) }), inspect: (id) => inspect(cur.cfg.things.find((th) => th.id === id)), endInspect, use, notes, newRound,
  set left(s) { round.left = s; },
  // turn the view so the dot sits on a point [x, y, z] (the camera looks along the line from the lead's shoulder)
  face(at) {
    const fo = cur.play.follow, p = cur.play.player.pos;
    if (cur === car) { const dx = at[0] - p.x, dy = at[1] - (car.play.player.height - 0.12), dz = at[2] - p.z; fo.yaw = Math.atan2(dx, dz); fo.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return; }
    for (let i = 0; i < 4; i++) {
      const px = p.x - Math.cos(fo.yaw) * fo.shoulder, pz = p.z + Math.sin(fo.yaw) * fo.shoulder, dx = at[0] - px, dy = at[1] - (p.y + fo.height), dz = at[2] - pz;
      fo.yaw = Math.atan2(dx, dz); fo.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    }
  },
};
progress(1, 'Ready');
if (params.has('play')) begin();
