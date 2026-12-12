import * as THREE from 'three';
import { makePost } from './engine/post.js';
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
import { ROUND, FLOORS, PANEL, rideOf } from './tower/floors.js';
import { makeTowerUi, makeLiftSound } from './tower/ui.js';

// The tower hunt (handoff file 10, "The tower: hints, floors, and the full chain when you fail"), Grace's round.
// A hint of four fragments, then the lift. Four floors, each a room already built: the studio on 29, the gym on 21, the
// cafe kitchen on 15 and the car park on 3. The clock runs from 11:11:30 PM to 11:14:00 PM, when the bead lets go of the
// cold pipe on 15. Look at things closely (F), keep notes (Tab), ride the lift (E at its doors; a ride costs 8 to 15 s).
// Make the strip safe or cut both strands and Grace lives. Miss, and the whole chain plays as a film, then the round
// starts again in the lift with everything you learned still in your notes.
//
// Every floor is its own scene and its own physics world, loaded once behind the loading screen; only the floor you are
// on is drawn and stepped. The kitchen is the kitchen of level 2, chain and all (src/missions/kitchen1.js, tower mode).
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
const round = { left: ROUND.length, n: 0, liftAt: 24, over: false, misses: 0 };
const book = { shots: {}, seen: {}, been: {}, hint: false };   // what you have learned: it outlives every round
const told = { look: false, notes: false, lift: false };       // the instructions already given, one at a time
let mode = 'load';   // load, ready, film, say, panel, ride, walk, inspect, notes, hold, end
let cur = null;      // the floor on screen
let paused = false, hold = false;   // hold: the lead stands still (a panel, the notes or a close look is open)

// ------------------------------------------------------------ the floors
const ORDER = [15, 29, 21, 3];
const floors = {};
const progress = (k, what) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done: Math.round(k * 1000), total: 1000, label: what } }));
async function person(f, name, x, z, facing) {
  const a = new Actor(name, f.play.physics, x, z);
  const p = await loadPerson(name); a.setModel(p.model, p.clips, p.height); a.id = p.id;
  f.scene.add(a.root); f.play.actors.push(a); a.teleport(x, z, facing);
  return a;
}
for (const [i, id] of ORDER.entries()) {
  const cfg = FLOORS[id], k0 = i / (ORDER.length + 1), k1 = 1 / (ORDER.length + 1);
  const say = `Floor ${id}, the ${cfg.plate.toLowerCase()}`;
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
    f.mission = await makeKitchenMission({ room, play, scene, camera, renderer, cameras: room.cameras, tower: { left: () => round.left } });
    f.partner = f.mission.partner;
  } else {
    const L = cfg.lift, yaw = Math.atan2(L.out[0] - L.door[0], L.out[2] - L.door[2]);
    f.partner = await person(f, play.player.id === 'tanu' ? 'sam' : 'tanu', L.partner[0], L.partner[2], yaw);
    const w = cfg.person;
    f.who = await person(f, w.id, w.at[0], w.at[1], Math.atan2(w.face[0] - w.at[0], w.face[1] - w.at[1]));
    f.who.busy = true; f.who.play(w.clip); if (f.who.current) f.who.current.timeScale = w.pace;
  }
  // the room's own shadows are baked into it: only the people throw live ones, which keeps that pass tiny
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  // a panel, the notes or a close look holds the lead still. The kitchen frees the lead every step, so this runs after it.
  play.hooks.push(() => { if (hold && cur === f) play.player.locked = true; });
  play.input.onLockLost = () => { if (cur === f && (mode === 'walk' || mode === 'inspect') && !round.over) pause(true); };
}
const mission = floors[15].mission;

// ------------------------------------------------------------ the picture
const post = makePost(renderer, floors[15].scene, camera, floors[15].look);
const LOOK = { bloom: 0.32, bloomRadius: 0.7, bloomThreshold: 1.0, vignette: 0.55, grain: 0.035, black: 0, cool: 1, saturation: 1 };
function applyLook(look) {
  const v = { ...LOOK, ...look }, u = post.grade.uniforms;
  post.bloom.strength = v.bloom; post.bloom.radius = v.bloomRadius; post.bloom.threshold = v.bloomThreshold;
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
for (const [i, id] of ORDER.entries()) {
  progress((ORDER.length + i / ORDER.length) / (ORDER.length + 1), 'Switching the lights on');
  const f = floors[id];
  renderer.toneMappingExposure = f.exposure;
  await warmScene(renderer, f.scene, camera);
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
const beds = (id) => { sound.bed('rain', id === 15 || id === 29 || id === 21); sound.bed('hum', id === 15 || id === 3 || id === 21); };

// ------------------------------------------------------------ films: the hint, the chain when you fail, the save you did not see
let grab = null;   // the fragment whose still is taken from the next frame drawn
const stillCv = document.createElement('canvas'); stillCv.width = 478; stillCv.height = 200;
function still() {
  const g = stillCv.getContext('2d'), w = canvas.width, h = canvas.height, fh = Math.min(h, w / 2.39), fw = fh * 2.39;
  g.drawImage(canvas, (w - fw) / 2, (h - fh) / 2, fw, fh, 0, 0, stillCv.width, stillCv.height);
  return stillCv.toDataURL('image/jpeg', 0.82);
}
// the kitchen as a film set: the room as it was at the start, the leads out of shot, Grace at her mat or not there at all
function stage(withGrace) {
  closeAll();
  draw(15);
  cur.play.active = false; cur.play.input.enabled = false; cur.play.cinema = null;
  mission.stop();
  const g = mission.grace, mat = cur.room.data.spots.mat;
  g.root.visible = withGrace;
  if (withGrace) g.teleport(mat[0], mat[2]);
}
// the words under a film carry a tag (src/story/captions.js): the level's films are premonitions, these are not
function tag(text) { captions.show(''); const el = document.querySelector('#premo-cap .tag'); if (el) { el.textContent = text; el.hidden = !text; } }
async function film(shots, opts = {}) {
  mode = 'film'; ui.film(true);
  await post.film.play(cinema, shots, { ...opts, reduced: () => !!mission.st.calm });
  ui.film(false);
}
// The hint: four fragments of Grace's chain, out of order, each a tight close-up. Never a face, never the room.
function hintShots() {
  const T = mission.T, frag = (id, s) => ({ frag: id, caption: '', lens: 85, fstop: 2, ...s });
  return [
    frag('copper', { dur: 1.3, chain: [T.breaker + 0.35, T.peg - 0.25], cam: { pos: [1.75, 1.95, 1.55], look: [0.66, 2.2, 0.5] }, to: { pos: [1.68, 1.95, 1.6], look: [0.66, 2.2, 0.5] }, sounds: ['slide'] }),
    frag('hum', { dur: 1.1, lens: 50, chain: [T.surge + 0.15, T.surge + 0.95], cam: { pos: [2.5, 1.55, 2.8], look: [1.95, 1.47, 3.78] }, sounds: ['surge'] }),
    frag('steam', { dur: 1.1, chain: [T.lever + 0.05, T.lever + 0.7], cam: { pos: [0.75, 1.4, 1.55], look: [1.45, 1.3, 0.65] }, sounds: ['steam'] }),
    frag('bead', { dur: 1.5, chain: [0.1, 0.5], cam: { pos: [-0.2, 2.85, 1.4], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.25, 2.88, 1.32], look: [-0.85, 3.3, 0.47] } }),
    { caption: '', card: { name: '', line: '11:14 PM', len: 'film', seed: 31, portrait: null } },
  ];
}
async function playHint() {
  stage(false);
  let last = null;
  await film(hintShots(), { pose: (t) => mission.pose(t, NONE), onFrame: (local, s) => {
    if (s !== last) { if (last) ui.cut(0.085); last = s; }   // two black frames between fragments
    if (s.frag && !book.shots[s.frag] && local > s.dur * 0.55) grab = s.frag;
  } });
  book.hint = true;
  say('Someone in this tower dies at 11:14.', 'Find them.', 3.4, newRound);
}
// the chain, whole, when nobody stopped it: the level's own premonition without its last shot, which takes it back
async function failFilm() {
  stage(true);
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
// the strip was dead and the leads were somewhere else: the drop falls, lands, and Grace goes on wiping the counter
async function savedFilm() {
  stage(true);
  tag('11:14 PM');
  const T = mission.T, g = mission.grace, bead = cur.room.props.bead, dead = T.strip - 0.001;
  g.facing = Math.atan2(0.2 - g.pos.x, 0.3 - g.pos.z); g.root.rotation.y = g.facing;
  g.busy = true; g.play('reach'); if (g.current) g.current.timeScale = 0.45;
  const shots = [
    { caption: 'Floor 15, the cafe kitchen.', dur: 1.1, lens: 50, chain: [0.1, 0.45], cam: { pos: [-0.2, 2.85, 1.4], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.25, 2.88, 1.32], look: [-0.85, 3.3, 0.47] } },
    { dur: 1.3, lens: 24, chain: [T.strip - 0.7, dead], cam: { pos: [-0.15, 1.12, 1.4], look: [-0.85, 2.0, 0.45] }, to: { pos: [-0.15, 1.1, 1.4], look: [-0.85, 1.4, 0.45] }, sounds: ['drop'] },
    { dur: 1.5, lens: 35, chain: [dead, dead], cam: { pos: [0.4, 1.6, 1.6], look: [-0.8, 1.0, 0.45] }, sounds: ['drop'] },
    // the room as it stays: the strip and the skillet on the marble, the copper still on its peg, Grace at her counter
    { caption: 'The drop fell on a dead strip.', dur: 3, lens: 35, fstop: 5.6, chain: [dead, dead], cam: { pos: [1.7, 1.75, 2.1], look: [0.25, 1.3, -0.7] }, to: { pos: [1.6, 1.75, 2.0], look: [0.25, 1.3, -0.7] } },
  ];
  await film(shots, { pose: (t, s) => { mission.pose(t, NONE); if (s !== shots[0] && s !== shots[1]) bead.visible = false; } });
  end();
}

// the strip's red light is on while the strip is, and goes out with its switch
let led = null;
function stripLight() {
  if (!led) {
    const m = floors[15].scene.getObjectByName('strip_switch');
    if (!m || !m.material) { led = { none: true }; return; }
    m.material = m.material.clone();   // its own, so nothing else that glows red goes dark with it
    led = { mat: m.material, full: m.material.emissiveIntensity, on: true };
  }
  if (led.none) return;
  const on = !mission.st.fix.off;
  if (on !== led.on) { led.on = on; led.mat.emissiveIntensity = on ? led.full : 0; }
}

// ------------------------------------------------------------ a line on its own
let sayT = 0, sayThen = null;
function say(big, small, seconds, then) { mode = 'say'; ui.say(big, small, true); sayT = seconds; sayThen = then; }
function sayDone() { const then = sayThen; sayThen = null; sayT = 0; ui.say(null); if (then) then(); }

// ------------------------------------------------------------ rounds
function newRound() {
  round.n += 1; round.left = ROUND.length; round.liftAt = 24; round.over = false;
  draw(15);
  cur.play.active = false; cur.play.input.enabled = false;   // nobody is on a floor: the leads are in the car
  mission.stop(); mission.start(); mission.skipTo('read', mission.T.read - round.left);
  mission.hud.show(false);
  renderer.toneMappingExposure = cur.exposure;
  sound.quiet();
  ui.say(null); ui.floor(null); ui.clock(round.left);
  openPanel(true);
  ui.lift.line(round.n === 1 ? 'W and S choose a floor. E takes you there.' : 'It has not happened yet. It is 11:11 again.');
}
function missed() { round.misses += 1; newRound(); }
function end() {
  mode = 'end'; hold = true;
  mission.hud.show(false); mission.story.talk.stop();
  ui.dot(null); ui.tip(''); ui.floor(15);
  ui.say('Grace is alive.', 'She will never know why. Press R to play the round again, or M for the menu.', false, true);
}
// 11:14:00 PM
function zero() {
  const here = cur.id === 15 && mode !== 'ride' && mode !== 'film' && !(mode === 'panel' && panel.inCar);
  if (here) { closeAll(); mode = 'walk'; return; }   // the lead is in the kitchen: it happens in front of them
  if (ride) { liftSound.hum(false); ride = null; }
  if (mission.st.fix.off) savedFilm(); else failFilm();
}

// ------------------------------------------------------------ the lift
let panel = null, ride = null;
function openPanel(inCar) {
  mode = 'panel'; hold = true;
  panel = { inCar, sel: Math.max(0, PANEL.indexOf(round.liftAt)) };
  ui.dot(null); ui.tip('');
  ui.lift.show(true, inCar); ui.lift.at(round.liftAt, ''); ui.lift.select(PANEL[panel.sel], round.liftAt); ui.lift.line('');
  if (!inCar) liftSound.doors();
  told.lift = true;
}
function closePanel() { panel = null; hold = false; ui.lift.show(false); if (cur) cur.play.player.locked = false; mode = 'walk'; }
function panelKey(code) {
  if (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyS' || code === 'ArrowDown') {
    const d = code === 'KeyW' || code === 'ArrowUp' ? -1 : 1, n = Math.min(PANEL.length - 1, Math.max(0, panel.sel + d));
    if (n !== panel.sel) { panel.sel = n; liftSound.tick(); ui.lift.select(PANEL[n], round.liftAt); ui.lift.line(''); }
  } else if (code === 'KeyE' || code === 'Enter' || code === 'Space') {
    const id = PANEL[panel.sel];
    if (FLOORS[id].locked) { sound.play('locked'); ui.lift.line('24 does not light. The skywalk is gone.'); }
    else if (id === round.liftAt) { if (!panel.inCar) closePanel(); }
    else startRide(id);
  } else if (code === 'Escape' && !panel.inCar) closePanel();
}
function startRide(to) {
  const from = round.liftAt, r = rideOf(from, to);
  ride = { from, to, t: 0, show: r.show, cost: r.cost, shown: from, lead: 0.9, tail: 0.7, moving: false, there: false };
  mode = 'ride'; hold = true;
  ui.lift.press(to); ui.lift.line(''); ui.lift.at(from, to > from ? 'up' : 'down');
  liftSound.button(); liftSound.doors();
  sound.quiet();
}
function stepRide(dt) {
  ride.t += dt;
  round.left -= dt * ride.cost / ride.show;   // a ride costs more of the clock than it takes to watch
  const k = clamp01((ride.t - ride.lead) / (ride.show - ride.lead - ride.tail));
  if (ride.t > ride.lead && !ride.moving) { ride.moving = true; liftSound.hum(true); }
  const at = Math.round(ride.from + (ride.to - ride.from) * k);
  if (at !== ride.shown) { ride.shown = at; ui.lift.at(at, ride.to > ride.from ? 'up' : 'down'); liftSound.tick(); }
  if (k >= 1 && !ride.there) { ride.there = true; liftSound.hum(false); liftSound.chime(); ui.lift.at(ride.to, ''); }
  if (ride.t >= ride.show) { const to = ride.to; ride = null; liftSound.doors(); enterFloor(to); }
}
// out of the lift, onto a floor
function enterFloor(id) {
  draw(id);
  const f = cur, L = f.cfg.lift;
  panel = null; hold = false;
  f.play.start(); f.play.frozen = false; f.play.cinema = null;
  if (f.mission) f.mission.arrive();
  else {
    const yaw = Math.atan2(L.out[0] - L.door[0], L.out[2] - L.door[2]);
    f.play.player.teleport(L.out[0], L.out[2], yaw); f.partner.teleport(L.partner[0], L.partner[2], yaw);
    f.play.follow.yaw = yaw; f.play.follow.pitch = -0.08;
  }
  f.play.player.locked = false;
  f.play.follow.cur = f.play.follow.dist;
  book.been[id] = true; round.liftAt = id;
  mission.hud.show(id === 15);
  beds(id);
  ui.floor(id); ui.lift.show(false); ui.cut(0.12);
  mode = 'walk';
  if (!told.look) ui.tip('Look at something and press F.');
}

// ------------------------------------------------------------ looking, and looking closely
const fwd = new THREE.Vector3(), v = new THREE.Vector3(), at3 = new THREE.Vector3();
let target = null;   // what the dot is on: { thing } or { lift: true }
function aim() {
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
const textOf = (th) => (th.use === 'strip' && mission.st.fix.off ? 'The power strip on the marble. Its switch is off now.' : th.text);
const keysOf = (th) => (th.use === 'strip' && !mission.st.fix.off ? 'E switches it off. F steps back.' : 'F steps back.');
const FRAG_SOUND = { copper: 'slide', hum: 'surge', steam: 'steam', bead: 'drop' };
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
// E on a thing that can be worked
function use(th) {
  if (!th || !th.use) return;
  const p = cur.play.player;
  if (Math.hypot(th.at[0] - p.pos.x, th.at[2] - p.pos.z) > 1.7) { ui.tip('Too far to reach.', 2); return; }
  if (th.use === 'strip' && mission.fix('strip')) {
    sound.play('locked'); p.play('reach', { once: true });
    if (insp) ui.see(textOf(th), keysOf(th)); else ui.tip('The strip is off.', 3);
  }
}
function notes(on) {
  if (on) { mode = 'notes'; hold = true; ui.dot(null); ui.tip(''); ui.notes.show(true, book); told.notes = true; }
  else { ui.notes.show(false); hold = false; cur.play.player.locked = false; mode = 'walk'; }
}
// everything that can be open over the walk, shut
function closeAll() {
  if (insp) endInspect();
  if (ui.notes.open) ui.notes.show(false);
  panel = null; ui.lift.show(false);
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
  if (mode === 'panel') return panelKey(c);
  if (mode === 'end') { if (c === 'KeyM') location.assign('/'); else if (c === 'KeyR') { ui.say(null); newRound(); } return; }
  if (mode === 'notes') { if (c === 'Tab' || c === 'Escape' || c === 'KeyH') notes(false); return; }
  if (mode === 'inspect') { if (c === 'KeyF' || c === 'Escape') endInspect(); else if (c === 'KeyE') use(insp.th); return; }
  if (mode !== 'walk') return;
  if (c === 'Escape' || c === 'KeyP') { if (!round.over) pause(true); }
  else if (round.over) return;   // the chain is running: nothing to open now
  else if (c === 'Tab' || c === 'KeyH') notes(true);
  else if (c === 'KeyF' && target && target.thing) inspect(target.thing);
  else if (c === 'KeyE' && target && target.lift) openPanel(false);
  else if (c === 'KeyE' && target && target.thing) use(target.thing);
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
    if (mode === 'ride') stepRide(dt);
    else if (!round.over && mode !== 'end') round.left -= dt;
    if (!round.over && round.left <= 0) { round.left = 0; round.over = true; zero(); }
    if (cur.play.active) {
      cur.play.update(dt);
      if (cur.mission) cur.mission.frame(dt, t);
      if (mode === 'inspect') stepInspect(dt);
      if (mode === 'walk') {
        target = round.over ? null : aim();
        ui.dot(target ? 'on' : '');
        if (target && target.lift && !told.lift && told.look) ui.tip('E calls the lift.', 0.3);
        if (round.over && cur.id === 15) {   // the chain is running in front of the lead
          const ph = mission.st.phase;
          if (ph === 'miss') { mode = 'hold'; holdT = 1.2; ui.dot(null); }
          else if (ph === 'done' && !mission.story.talk.busy) end();   // once they have said what they say after a save
        }
      } else if (mode === 'hold') { holdT -= dt; if (holdT <= 0) cardFilm(); }
    }
    else if (mode === 'end') mission.grace.update(dt);   // after the film of a save: she goes on wiping the counter
    ui.clock(round.left, mode !== 'end');
  }
  if (mode !== 'load') stripLight();
  post.render(t, dt);
  if (grab) { book.shots[grab] = still(); grab = null; }
});

// ------------------------------------------------------------ begin
function begin() {
  if (mode !== 'ready') return;
  ui.say(null); ui.film(false);
  sound.unlock(); liftSound.unlock();
  floors[15].play.input.lock();
  if (params.has('nofilm')) { book.hint = true; draw(15); newRound(); } else playHint();
}
draw(15);
ui.show(true); ui.film(true); ui.clock(round.left, false); ui.dot(null);
ui.say('The tower', 'Press Enter to begin.', true);
mode = 'ready';

// for tests and for looking around: window.__game.go(21) steps out on a floor, .left = 5 moves the clock
window.__game = {
  renderer, camera, post, cinema, floors, round, book, ui, mission, told,
  get mode() { return mode; }, get floor() { return cur ? cur.id : null; }, get target() { return target; }, get paused() { return paused; },
  begin, playHint, go: enterFloor, ride: startRide, inspect: (id) => inspect(cur.cfg.things.find((th) => th.id === id)), endInspect, use, notes, newRound,
  set left(s) { round.left = s; },
  // turn the view so the dot sits on a point [x, y, z] (the camera looks along the line from the lead's shoulder)
  face(at) {
    const fo = cur.play.follow, p = cur.play.player.pos;
    for (let i = 0; i < 4; i++) {
      const px = p.x - Math.cos(fo.yaw) * fo.shoulder, pz = p.z + Math.sin(fo.yaw) * fo.shoulder, dx = at[0] - px, dy = at[1] - (p.y + fo.height), dz = at[2] - pz;
      fo.yaw = Math.atan2(dx, dz); fo.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    }
  },
};
progress(1, 'Ready');
if (params.has('play')) begin();
