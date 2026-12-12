import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { loadRoom } from './engine/room.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { makePlay } from './play.js';
import { makeCinema } from './cinema/cinema.js';
import { sound } from './engine/sound.js';
import { music } from './engine/music.js';
import { mountControls } from './ui/controls.js';
import { watchPicture } from './ui/lost-picture.js';
import { makeChainLevel } from './levels/chainlevel.js';
import { showChapter } from './story/intro.js';
import { contactShadows, faceLight, applyLook } from './levels/look.js';
// the chapter card before each vision (src/story/intro.js), the same as every other chapter
const CHAPTERS = {
  gym: { n: 3, title: 'The bench', tasks: 'Joel is benching alone tonight. Before the night is out, something small will put the bar on his throat. Find it.' },
  carpark: { n: 4, title: 'The car park', tasks: 'Frank is on the late shift in the booth. Somewhere down here a small thing is already going wrong. Find it.' },
  studio: { n: 5, title: 'The studio', tasks: 'Claire is working late at the long table. Something tiny in this room is about to bring something heavy down. Find it.' },
};

// Levels 3 to 5 on one page: /level.html?room=gym | carpark | studio.
// ?play starts at once (the menu's Begin and the end of the level before use it). The vision opens every level
// (Space skips it), then play begins; nothing replays after a round. ?novision or ?nofilm leaves it out.
// ?from=city: opened from the city block (city.html); the menu key and the end of the level go back there.
const LEVELS = { gym: () => import('./levels/gym3.js'), carpark: () => import('./levels/carpark4.js'), studio: () => import('./levels/studio5.js') };
const q = new URLSearchParams(location.search);
const name = LEVELS[q.get('room')] ? q.get('room') : 'gym';
const fromCity = q.get('from') === 'city';
const home = fromCity ? '/city.html' : '/';
const cfg = (await LEVELS[name]()).default;
cfg.fromCity = fromCity;
document.title = `By a Thread: level ${cfg.id}, ${cfg.place}`;

const canvas = document.getElementById('stage');
const hudView = document.getElementById('hud-view'), hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
// a lost picture (the graphics card ran out of memory): a notice over the blank canvas, and a reload if it stays lost
const picture = watchPicture(canvas, renderer.getContext());
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.06);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 120);

hudView.textContent = `Loading ${cfg.place}.`;
let loadTotal = 4;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
const room = await loadRoom(name, renderer, (n, total) => { hudStats.textContent = `${n} of ${total} models`; loadTotal = total + 3; loadStep(n, `Loading ${cfg.place}`); });
roomLook(room, { renderer, scene });
const fx = addRoomFx(room);
scene.add(room.group);
renderer.shadowMap.needsUpdate = true;
// where the leads stand at the start: the level says, so a room without spots still works
room.data.spots = { ...(room.data.spots || {}), start_a: [cfg.start.a[0], 0, cfg.start.a[1]], start_b: [cfg.start.b[0], 0, cfg.start.b[1]] };
if (cfg.colliders) room.data.colliders.push(...cfg.colliders);
// Room to move: every piece of furniture is a box that stops a person, and the boxes were as wide as the furniture's
// widest part. Each is drawn in a little on the floor (never the walls or the floor itself), so the lanes between
// things are wider and a person can brush past a corner instead of stopping dead on it.
{
  const slim = cfg.slim ?? 0.14, keep = new Set(cfg.slimKeep || []);
  for (const c of room.data.colliders) {
    if (!c.half || keep.has(c.name)) continue;
    for (const i of [0, 2]) c.half[i] = Math.max(c.half[i] * 0.6, c.half[i] - slim);
  }
}

const post = makePost(renderer, scene, camera, cfg.post || {});
const cinema = makeCinema({ camera, canvas });
// the render scale follows the frame rate (see the loop below), so a slower machine stays smooth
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
const level = await makeChainLevel({ cfg, room, play, scene, camera, renderer, cinema });
loadStep(loadTotal - 1, 'Almost there');
// a soft fill riding with the camera, the way a crew lights faces in a dark room; it reaches only a few metres
const lit = cfg.light || {};
const fill = new THREE.PointLight(0xdfe6ff, lit.fill ?? 1.4, lit.reach ?? 4.5, 2); scene.add(fill);
if (lit.ambient) scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a2622, lit.ambient));
// the level's grade over the room's, a key and rim on whoever the camera looks at, and contact shadows under feet
const look = cfg.look || {};
applyLook({ renderer, scene, post, room }, look);
// the baked walls, floor and dark corners can be lifted per level (look.bake), so the whole room can be seen
for (const [kind, k] of Object.entries(look.bake || {})) {
  const m = room.shellParts && room.shellParts[kind];
  if (!m || k === 1) continue;
  if (m.material.isMeshBasicMaterial) m.material.color.multiplyScalar(k); else m.material.emissiveIntensity *= k;
}
const shade = contactShadows(play.actors, scene, { floorY: look.floorY ?? 0.04, strength: look.contact ?? 1 });
const crew = faceLight({ scene, camera, actors: play.actors, ...(look.lights || {}) });

// The follow camera never leaves the room. Its own check stops it at walls and furniture, but a room has no
// ceiling for it to stop at (looking down lifted it out through the roof), and a lead pressed against a wall
// put its shoulder point outside. After it has moved, the camera is drawn back along its own line into the room.
const [RW, RH, RD] = room.data.size;
const inRoom = { x: RW / 2 - 0.3, y0: 0.3, y1: RH - 0.3, z: RD / 2 - 0.3 }, pivotIn = new THREE.Vector3();
const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function keepCameraIn() {
  const p = play.follow.pivot, c = camera.position;
  pivotIn.set(clampTo(p.x, -inRoom.x, inRoom.x), clampTo(p.y, inRoom.y0, inRoom.y1), clampTo(p.z, -inRoom.z, inRoom.z));
  let k = 1;
  const lim = (a, b, lo, hi) => { if (b > hi) k = Math.min(k, (hi - a) / (b - a)); else if (b < lo) k = Math.min(k, (lo - a) / (b - a)); };
  lim(pivotIn.x, c.x, -inRoom.x, inRoom.x); lim(pivotIn.y, c.y, inRoom.y0, inRoom.y1); lim(pivotIn.z, c.z, -inRoom.z, inRoom.z);
  if (k < 1 || pivotIn.x !== p.x || pivotIn.y !== p.y || pivotIn.z !== p.z) c.set(pivotIn.x + (c.x - pivotIn.x) * k, pivotIn.y + (c.y - pivotIn.y) * k, pivotIn.z + (c.z - pivotIn.z) * k);
}

// the waiting view, before Enter
const wait = room.cameras.hero || Object.values(room.cameras)[0];
camera.position.fromArray(wait.pos); camera.lookAt(...wait.look); camera.fov = wait.fov; camera.updateProjectionMatrix();

// after a win: the next floor, or the ending after the studio; five seconds on the win card, or Enter at once
const afterWin = fromCity ? `/city.html?done=${name}` : cfg.next || (name === 'studio' ? '/ending.html' : '/');   // after the last level: the ending (src/ending-main.js)
let leaving = false;
function leave(url) { if (leaving) return; leaving = true; location.assign(url); }
level.onDone = () => leave(afterWin);

// The music follows the screen (src/engine/music.js): the vision's own piece from its chapter card to its last shot,
// then the chapter's piece, which carries on through the night. Asked every frame: the music does nothing when the
// scene has not changed, and crossfades when it has.
let opening = false;   // the chapter card that leads into the vision is up
const score = () => (!begun ? null : `${opening || level.st.phase === 'film' ? 'vision' : 'chapter'}${CHAPTERS[name].n}`);

let begun = false;
async function begin() {
  if (begun) return; begun = true;
  document.getElementById('press').hidden = true;
  hudView.textContent = ''; hudStats.hidden = !q.has('stats'); document.getElementById('hud-title').hidden = true;
  sound.unlock();
  play.start(); camera.fov = 55; camera.updateProjectionMatrix();
  room.group.traverse((m) => { if (m.isMesh && !m.userData.keepShadow) m.castShadow = false; });   // the light is baked in: only people and loose things cast live shadows
  renderer.shadowMap.autoUpdate = true;
  play.input.lock();
  // Space or Escape on the chapter card skips the vision, the same as the other chapters
  // the chapter card belongs to the vision (it offers to show it); the level's own title card (the time and
  // place) follows it
  const vision = !q.has('novision') && !q.has('nofilm');
  opening = vision;
  let card = null;
  try { if (vision) card = await showChapter(CHAPTERS[name]); } finally { opening = false; }
  level.start({ film: vision && !(card && card.skip) });
}
play.input.onLockLost = () => { if (play.active && !level.st.skill) level.pause(true); };
addEventListener('blur', () => { if (play.active) level.pause(true); });
// a lost picture: the chapter waits, paused, under the notice (src/ui/lost-picture.js); shadows are drawn again when it is back
picture.onLost = () => { if (play.active) level.pause(true); };
picture.onBack = () => { renderer.shadowMap.needsUpdate = true; };
addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); return; }
  if (!begun) { if (e.key === 'Enter') begin(); return; }
  if (cinema.active) { if (e.key === 'Escape' || e.code === 'Space') cinema.skip(); return; }
  const st = level.st;
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { const on = !st.paused; level.pause(on); if (!on) play.input.lock(); return; }
  if (st.paused && (e.key === 'r' || e.key === 'R')) { level.restart(); play.input.lock(); return; }
  if ((st.paused || st.phase === 'done' || st.phase === 'miss') && (e.key === 'm' || e.key === 'M')) { location.assign(home + (fromCity ? `?left=${name}` : '')); return; }
  if (st.phase === 'done' && e.key === 'Enter') leave(afterWin);
});
canvas.addEventListener('click', () => { if (!begun) return begin(); if (!play.active) return; if (level.st.paused) level.pause(false); play.input.lock(); });

function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, reducedMotion: false, ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  level.st.calm = !!v.reducedMotion;
}
addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }

const clock = new THREE.Clock();
let frames = 0, acc = 0, slow = 0, quick = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const piece = score(); if (piece) music.play(piece);
  fx.tick(t, camera);
  if (cinema.active) { cinema.tick(dt); for (const a of play.actors) a.update(dt); }
  else if (play.active) { play.update(dt); if (!play.cinema) keepCameraIn(); }
  level.frame(dt, t);
  fill.position.copy(camera.position).add(new THREE.Vector3(0, 0.25, 0));
  shade.update(); crew.update(dt);
  renderer.info.reset();
  post.render(t);
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    const fps = frames / acc;
    hudStats.textContent = `${Math.round(fps)} fps at ${Math.min(devicePixelRatio, dprCap).toFixed(2)}x. ${info.triangles.toLocaleString('en')} triangles. ${info.calls} draw calls.`;
    // under 40 fps for a second: render a little smaller; over 58 for three seconds: a little sharper again
    if (begun && !document.hidden) {
      slow = fps < 40 ? slow + 1 : 0; quick = fps > 58 ? quick + 1 : 0;
      if (slow >= 2 && dprCap > 1) { dprCap = Math.max(1, Math.min(devicePixelRatio, dprCap) - 0.15); slow = 0; resize(); }
      if (quick >= 6 && dprCap < 1.25) { dprCap = Math.min(1.25, dprCap + 0.1); quick = 0; resize(); }
    }
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, room, post, play, level, mission: level, cinema, begin, keepCameraIn };
// The controls panel (src/ui/controls.js): the keys, zoom, the music, reset and skip. Reset puts the room back and
// gives the planning time again, as R does on the pause card (the vision is not shown twice). Skip ends the chapter
// as won for 10 coins, where the level says it can (level.canSkipChapter and level.skipChapter, src/levels/chainlevel.js).
// Both work only in the player's own part of the chapter, and the button steps aside while a film plays.
const playing = () => begun && !cinema.active && ['card', 'read', 'miss'].includes(level.st.phase);
mountControls({
  started: playing,
  reset: () => { if (!playing()) return; level.restart(); play.input.lock(); },
  canSkip: () => playing() && !!level.canSkipChapter?.(),
  skip: () => level.skipChapter?.(),
  visible: () => !cinema.active,
});
loadStep(loadTotal, 'Ready');
if (q.has('play')) begin(); else document.getElementById('press').hidden = false;
