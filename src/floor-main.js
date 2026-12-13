import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { warmScene } from './engine/warm.js';
import { loadRoom } from './engine/room.js';
import { loadModels } from './engine/assets.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { buildSkywalk, SKY_TURN } from './rooms/skywalk.js';
import { makePlay } from './play.js';
import { makeCinema } from './cinema/cinema.js';
import { makeTalkCam } from './cinema/talk-cam.js';
import { sound } from './engine/sound.js';
import { preloadPeople } from './engine/people.js';
import { makeFloorLevel } from './levels/floor-level.js';
import { contactShadows, faceLight, applyLook } from './levels/look.js';
import { juice } from './engine/juice.js';
import { floorJuice } from './levels/floor-juice.js';
import { inHunt, liftPage, byFloor, markSaved, load as loadHunt } from './hunt/hunt.js';

// Levels 3 to 6, each built on the page that plays it: /?level=3 the gym, 4 the car park, 5 the studio, 6 the west
// landing (src/main.js sends them here). The page is the home page's, so the loading screen, the begin card and the
// pause menu are the same ones the kitchen has: they talk to the level through window.__game (walk, mission, play).
// How the rooms are set up for play (room to move, the camera kept inside, the light) is teammate t4nu's level-main.js.
const FILES = import.meta.glob('./levels/{gym3,carpark4,studio5,landing6}.js');   // only the levels that are in this build
const LEVELS = { 3: FILES['./levels/gym3.js'], 4: FILES['./levels/carpark4.js'], 5: FILES['./levels/studio5.js'], 6: FILES['./levels/landing6.js'] };
const q = new URLSearchParams(location.search);
const id = LEVELS[q.get('level')] ? q.get('level') : '3';
const cfg = (await LEVELS[id]()).default;
// the way on is only offered if the next level is in this build. After the last floor that is built comes the ending,
// if the ending's page is in this build too (it is looked for when the game is built, never loaded here).
const ENDING = Object.keys(import.meta.glob('/ending.html', { query: '?raw', import: 'default' })).length ? '/ending.html?play' : null;
if (cfg.next && !LEVELS[new URLSearchParams(cfg.next.split('?')[1] || '').get('level')]) { cfg.next = ENDING; cfg.last = !!ENDING; }
// the hunt (src/hunt/hunt.js): this floor was picked in the lift. Saved, the leads go back to the lift for whoever is next.
const hunted = inHunt(q) && !!byFloor(cfg.floor) && byFloor(cfg.floor).level === cfg.id;
if (hunted) { cfg.next = liftPage(cfg.floor, q); cfg.last = false; cfg.hunt = true; cfg.onSaved = () => markSaved(cfg.floor); }
document.title = `By a Thread: ${cfg.place}`;
preloadPeople(['sam', 'tanu', ...(cfg.who && cfg.who.id !== 'partner' ? [cfg.who.id] : [])]);

const canvas = document.getElementById('stage');
if (q.has('stats')) document.documentElement.classList.add('stats');
const hudView = document.getElementById('hud-view'), hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.06);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 120);

hudView.textContent = `Loading ${cfg.place}.`;
let loadTotal = 4;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
// level 6 is on the skywalk's west landing, after the span has gone: the skywalk's own room, built its own way
const landing = cfg.room === 'skywalk';
const onLoad = (n, total) => { hudStats.textContent = `${n} of ${total} models`; loadTotal = total + 3; loadStep(n, `Loading ${cfg.place}`); };
const room = landing ? await buildSkywalk(renderer, onLoad) : await loadRoom(cfg.room, renderer, onLoad);
if (cfg.models) await loadModels(cfg.models);   // real models a level adds to its room (the flask, the valve)
let fx = { tick() {} };
const air = [];   // walls that only stop people: a front shot's lens may stand past them (src/cinema/talk-cam.js)
if (landing) {
  scene.background = room.sky; SKY_TURN.value = Number(room.look.skyTurn || 0); scene.backgroundRotation.y = SKY_TURN.value;
  scene.environment = room.env; scene.environmentIntensity = room.look.env ?? 0.7;
  renderer.toneMappingExposure = room.look.exposure ?? 1;
  scene.fog = new THREE.FogExp2(0x060a10, 0.02);
  if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
  // the span is in the street. What is left is the west landing, open to the rain, and the gap (as on the ending's page).
  room.span.visible = false;
  const warm = new THREE.PointLight(0xffc58a, 12, 8, 2); warm.position.set(-6.1, 2.75, 0); room.group.add(warm);
  for (const z of [-1.55, 1.55]) { const l = new THREE.PointLight(0xffd6a8, 4.5, 4.5, 2); l.position.set(-5.25, 2.1, z); room.group.add(l); }
  const city = new THREE.PointLight(0x9fc0ff, 7, 9, 2); city.position.set(-3.6, 2.2, 0.4); room.group.add(city);
  const edge = { name: 'edge', half: [0.06, 1.4, 1.9], pos: [-4.93, 1.4, 0], rotY: 0 };
  room.data.colliders.push(edge);   // a rail of air at the edge keeps everyone off the drop
  air.push({ lo: edge.pos.map((v, i) => v - edge.half[i]), hi: edge.pos.map((v, i) => v + edge.half[i]) });
  room.cameras.hero = { pos: [-6.75, 1.6, 0.9], look: [-4.6, 1.0, -0.3], fov: 55 };
  fx = { tick: (t) => room.tick(t) };
} else {
  roomLook(room, { renderer, scene });
  fx = addRoomFx(room);
}
scene.add(room.group);
renderer.shadowMap.needsUpdate = true;
// where the leads stand at the start: the level says
room.data.spots = { ...(room.data.spots || {}), start_a: [cfg.start.a[0], 0, cfg.start.a[1]], start_b: [cfg.start.b[0], 0, cfg.start.b[1]] };
if (cfg.arrange) cfg.arrange(room);   // a level's own furniture moves, and its own loose things are made, before they become solid
// the things a lead can get their hands on (the level's `hands`, src/levels/hands.js): real bodies that are picked up,
// set down, thrown and shoved. Everything else stays where the chain puts it.
room.loose = Object.fromEntries(Object.entries(cfg.hands || {}).filter(([n]) => room.props && room.props[n]).map(([n, v]) => [n, { mass: v.mass, friction: v.friction, restitution: v.restitution, sound: v.sound }]));
if (cfg.colliders) room.data.colliders.push(...cfg.colliders);
if (!landing) room.data.stepUp = cfg.stepUp ?? 0.15;   // flat floors: no lead walks up onto a low table or cabinet (src/engine/physics.js)
// Room to move: every piece of furniture is a box that stops a person, as wide as its widest part. Each is drawn in a
// little on the floor, so the lanes between things are wider and a person brushes past a corner instead of stopping on it.
{
  const slim = cfg.slim ?? 0.14, keep = new Set(['edge', ...(cfg.slimKeep || [])]);
  for (const c of room.data.colliders) {
    if (!c.half || keep.has(c.name)) continue;
    for (const i of [0, 2]) c.half[i] = Math.max(c.half[i] * 0.6, c.half[i] - slim);
  }
}

const post = makePost(renderer, scene, camera, cfg.post || (landing ? room.look.post : null) || {});
const cinema = makeCinema({ camera, canvas, post });
juice.attach({ camera, post, scene });   // the game feel: shake, hit-stop, heartbeat, dust (src/engine/juice.js)
let dprCap = 1.25;
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, dprCap);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix(); cinema.resize();
}
addEventListener('resize', resize); resize();

loadStep(loadTotal - 3, 'Waking the people');
const play = await makePlay({ canvas, camera, room, scene });
loadStep(loadTotal - 2, 'Setting the chain');
const level = await makeFloorLevel({ cfg, room, play, scene, camera, renderer, cinema, post });
juice.attach({ play });   // the player's own steps and speed reach the camera too
const feel = floorJuice(level);
loadStep(loadTotal - 1, 'Almost there');
// a soft fill riding with the camera, the way a crew lights faces in a dark room; it reaches only a few metres
const lit = cfg.light || {};
const fill = new THREE.PointLight(0xdfe6ff, lit.fill ?? 1.4, lit.reach ?? 4.5, 2); scene.add(fill);
const up = new THREE.Vector3(0, 0.25, 0);
if (lit.ambient) scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a2622, lit.ambient));
const look = cfg.look || {};
if (!landing) applyLook({ renderer, scene, post, room }, look);   // the landing keeps the skywalk's own look
// the baked walls, floor and dark corners can be lifted per level (look.bake), so the whole room can be seen
for (const [kind, k] of Object.entries(look.bake || {})) {
  const m = room.shellParts && room.shellParts[kind];
  if (!m || k === 1) continue;
  if (m.material.isMeshBasicMaterial) m.material.color.multiplyScalar(k); else m.material.emissiveIntensity *= k;
}
const shade = contactShadows(play.actors, scene, { floorY: look.floorY ?? 0.04, strength: look.contact ?? 1 });
const crew = faceLight({ scene, camera, actors: play.actors, ...(look.lights || {}) });
post.warm?.();
await warmScene(renderer, scene, camera);

// The follow camera never leaves the room: after it has moved, it is drawn back along its own line into the room.
// A level can give boxes of its own (cameraBoxes: [{ lo, hi, past? }], each applied in turn, one with `past` only while
// the camera is east of that x). Such a level has open air where the physics has a wall (the landing's edge, which
// only stops people), so its camera is first set back on its full line, then drawn into the boxes.
const [RW, RH, RD] = room.data.size;
const boxes = cfg.cameraBoxes || [{ lo: [-(RW / 2 - 0.3), 0.3, -(RD / 2 - 0.3)], hi: [RW / 2 - 0.3, RH - 0.3, RD / 2 - 0.3] }];
if (cfg.camera) Object.assign(play.follow, cfg.camera);   // a tight room: a closer camera, nearer the shoulder
const pivotIn = new THREE.Vector3(), ahead = new THREE.Vector3();
const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function keepCameraIn() {
  const f = play.follow, p = f.pivot, c = camera.position;
  if (!p) return;
  if (cfg.cameraBoxes) c.copy(p).addScaledVector(f.fwd, -f.dist);
  for (const b of boxes) {
    if (b.past !== undefined && c.x <= b.past) continue;
    pivotIn.set(clampTo(p.x, b.lo[0], b.hi[0]), clampTo(p.y, b.lo[1], b.hi[1]), clampTo(p.z, b.lo[2], b.hi[2]));
    // an axis the lead is already pressed against (their pivot beyond the box's face) is clamped on its own, not used to
    // shorten the line: else a lead against a wall drew the camera all the way into their head
    let k = 1;
    const lim = (a, v, lo, hi) => { if (v > hi && a < hi) k = Math.min(k, (hi - a) / (v - a)); else if (v < lo && a > lo) k = Math.min(k, (lo - a) / (v - a)); };
    lim(pivotIn.x, c.x, b.lo[0], b.hi[0]); lim(pivotIn.y, c.y, b.lo[1], b.hi[1]); lim(pivotIn.z, c.z, b.lo[2], b.hi[2]);
    if (k < 1 || !pivotIn.equals(p)) c.set(pivotIn.x + (c.x - pivotIn.x) * k, pivotIn.y + (c.y - pivotIn.y) * k, pivotIn.z + (c.z - pivotIn.z) * k);
    c.set(clampTo(c.x, b.lo[0], b.hi[0]), clampTo(c.y, b.lo[1], b.hi[1]), clampTo(c.z, b.lo[2], b.hi[2]));
  }
  if (cfg.cameraBoxes) camera.lookAt(ahead.copy(p).addScaledVector(f.fwd, 6));
}

// the talk after a hint, seen from in front of whoever is speaking (src/cinema/talk-cam.js); the fill and the face key
// that ride with the camera go round to that side of the face, as far off it as the game's own camera keeps them (at
// the front shot's own distance they wash the face out)
const toCam = new THREE.Vector3();
makeTalkCam({ camera, post, boxes, air, people: () => play.actors, allow: () => play.active && !cinema.active && !level.filming && !level.st.paused && !level.st.menu,
  light: (c, at, side) => {
    toCam.copy(c).sub(at).setY(0).normalize();
    fill.position.copy(at).addScaledVector(toCam, 2.8).add(up);
    crew.key.position.copy(at).addScaledVector(toCam, 2.8).addScaledVector(side, 1.4); crew.key.position.y += 1.2;
    crew.key.target.position.copy(at); crew.key.target.position.y -= 0.4;
    // the rim goes behind the speaker as this shot sees them (left where the game camera put it, it sits in front of
    // their face and greys it out)
    crew.rim.position.copy(at).addScaledVector(toCam, -2.2).addScaledVector(side, -0.8); crew.rim.position.y += 1.3;
    crew.rim.target.position.copy(at); crew.rim.target.position.y -= 0.5;
    return null;
  } });

// the waiting view, behind the begin card
const wait = room.cameras.hero || Object.values(room.cameras)[0];
camera.position.fromArray(wait.pos); camera.lookAt(...wait.look); camera.fov = wait.fov; camera.updateProjectionMatrix();

let walks = 0;
async function walk(opts = {}) {
  const mine = ++walks;
  if (level.st.phase !== 'off') level.stop();
  hudView.textContent = ''; hudStats.hidden = !q.has('stats'); document.getElementById('hud-title').hidden = true;
  sound.unlock();
  play.start();
  room.group.traverse((m) => { if (m.isMesh && !m.userData.keepShadow) m.castShadow = false; });   // the light is baked in: only people cast live shadows
  renderer.shadowMap.autoUpdate = true;
  play.input.lock();
  // in the hunt the lift has already shown this floor's visions: the room picks up from the next one
  await level.start({ film: opts.film !== false && !q.has('nofilm') && !hunted });
  if (hunted) level.st.hint = Math.max(level.st.hint, Math.min((loadHunt().seen || {})[cfg.floor] || 0, 99));
  if (mine !== walks) return;
}
// every pause opens the pause menu (src/ui/menu.js), the only pause screen (owner, 13 Dec)
const pauseNow = (auto) => { level.pause(true, auto); if (level.st.paused || level.st.menu) window.__home?.pauseMenu?.(); };
play.input.onLockLost = () => { if (play.active && !level.filming) pauseNow(!document.hasFocus()); };
addEventListener('blur', () => { if (play.active) pauseNow(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && play.active) pauseNow(true); });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); level.hud.show(true); level.hud.result('The picture was lost.', 'Press R to reload.'); addEventListener('keydown', (k) => { if (k.key === 'r' || k.key === 'R') location.reload(); }); });
// a window too narrow to play in says so, and holds the night (as the kitchen's page does)
const small = () => { const el = document.getElementById('small'), on = innerWidth < 900; if (el) el.hidden = !on; if (on && play.active) level.pause(true); };
addEventListener('resize', small); small();
addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') return;   // full screen is the menu's (src/ui/menu.js)
  const st = level.st;
  if (st.phase === 'off') { if (e.key === 'Enter' && !document.getElementById('begin')) walk(); return; }
  if (cinema.active) return;   // a film plays through: the hints are short, and the minute itself is the level
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { const on = !(st.paused || st.menu); level.pause(on); if (!on) play.input.lock(); return; }
  if (st.paused && (e.key === 'r' || e.key === 'R')) { level.restart(); play.input.lock(); return; }
  if ((st.paused || st.menu || st.phase === 'done') && (e.key === 'm' || e.key === 'M')) location.assign('/');
});
canvas.addEventListener('click', () => { if (level.st.phase === 'off') return; if (level.st.paused || level.st.menu) level.pause(false); play.input.lock(); });

function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, reducedMotion: false, ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  level.st.calm = !!v.reducedMotion; juice.calm = !!v.reducedMotion;
}
addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }

const clock = new THREE.Clock();
let frames = 0, acc = 0, slow = 0, quick = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  fx.tick(t, camera);
  if (cinema.active) { cinema.tick(dt); for (const a of play.actors) a.update(dt); }
  else if (play.active) { play.update(dt * juice.scale); if (!play.cinema) keepCameraIn(); }
  level.frame(dt, t); feel();
  fill.position.copy(camera.position).add(up);
  shade.update(); crew.update(dt);
  renderer.info.reset();
  post.render(t, dt);
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render, fps = frames / acc;
    hudStats.textContent = `${Math.round(fps)} fps at ${Math.min(devicePixelRatio, dprCap).toFixed(2)}x. ${info.triangles.toLocaleString('en')} triangles. ${info.calls} draw calls.`;
    // under 40 fps for a second: render a little smaller; over 58 for three seconds: a little sharper again
    if (level.st.phase !== 'off' && !document.hidden) {
      slow = fps < 40 ? slow + 1 : 0; quick = fps > 58 ? quick + 1 : 0;
      if (slow >= 2 && dprCap > 1) { dprCap = Math.max(1, Math.min(devicePixelRatio, dprCap) - 0.15); slow = 0; resize(); }
      if (quick >= 6 && dprCap < 1.25) { dprCap = Math.min(1.25, dprCap + 0.1); quick = 0; resize(); }
    }
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, room, post, play, walk, level, mission: level, cinema, keepCameraIn, feel, juice };
loadStep(loadTotal, 'Ready');
