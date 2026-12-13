import './ui/pause-only.js';   // first: this page loads the menu only for its pause menu
import './ui/menu.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makePost } from './engine/post.js';
import { buildSkywalk, lampLights, SKY_TURN } from './rooms/skywalk.js';
import { makePlay } from './play.js';
import { makeSkywalkLevel } from './levels/skywalk1.js';
import { makeTalkCam } from './cinema/talk-cam.js';
import { addLobby, makeWayOn } from './levels/skywalk-lobby.js';
import { sound } from './engine/sound.js';
import { makeQuality } from './engine/quality.js';
import { preloadPeople, lightPeople } from './engine/people.js';
import { levelBoot } from './ui/level-boot.js';
import { juice } from './engine/juice.js';
import { skywalkJuice } from './levels/skywalk-juice.js';

// Only the ten people on the skywalk, fetched side by side from the first moment, behind the loading screen.
levelBoot('the skywalk');
preloadPeople(['sam', 'tanu', 'grace', 'joel', 'frank', 'claire', 'stranger_cleaner', 'stranger_courier', 'stranger_office', 'stranger_technician']);

// Level 1, the skywalk, on its own page (skywalk.html) until the menu loads levels by name.
// ?view: orbit the empty skywalk (keys 1 to 4 change the shot). ?live: skip the opening. ?stats: frame time and budget.
const BUDGET = { triangles: 350000, calls: 300 };
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
if (q.has('stats')) document.documentElement.classList.add('stats');
const hudView = document.getElementById('hud-view'), hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x060a10, 0.02);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

hudView.textContent = 'Loading the skywalk.';
let loadTotal = 4;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
const room = await buildSkywalk(renderer, (n, total) => { loadTotal = total + 3; loadStep(n, 'Loading the skywalk'); });
lampLights(room);
scene.background = room.sky;
SKY_TURN.value = Number(q.get('turn') || room.look.skyTurn || 0);
scene.backgroundRotation.y = SKY_TURN.value;
scene.environment = room.env;
scene.environmentIntensity = room.look.env ?? 0.7;
renderer.toneMappingExposure = room.look.exposure ?? 1;
if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
scene.add(room.group);

const post = makePost(renderer, scene, camera, room.look.post || {});
juice.attach({ camera, post, scene });   // the game feel: shake, hit-stop, heartbeat, dust (src/engine/juice.js)
// the people on the skywalk: a soft fill from the camera's side and a little from overhead, on them alone, so a lead in
// dark clothes reads against the lit landing and the walls keep their own light. Cool under the span's lamp rows,
// warm on the landings, where what reaches a person has come off warm-lit concrete.
const PEOPLE = { fill: 4.5, color: 0xc4d4ec, ends: { from: 4.3, to: 5.2, color: 0xffc898, fill: 4.5 } };
lightPeople(PEOPLE);
const lamp0 = Object.entries(room.lights).find(([n]) => n.startsWith('lamp_'))?.[1], lamp0Full = lamp0 ? lamp0.intensity : 1;
let quality = null;   // the Picture setting and its automatic step down (src/engine/quality.js)
function resize() {
  const w = window.innerWidth, h = window.innerHeight, dpr = quality ? quality.dpr() : Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function show(name) {
  if (play.active) { level.stop?.(); play.stop(); }
  controls.enabled = true;
  const c = room.cameras[name];
  camera.position.set(...c.pos); controls.target.set(...c.look); camera.fov = c.fov; camera.updateProjectionMatrix(); controls.update();
  hudView.textContent = `The skywalk, ${name} view. Keys 1 to 4 change the shot. Drag to look. Enter to play.`;
}

// floor 24's lift lobby behind the east door, and the tower's car behind its lift doors: the way on to the other floors
await addLobby(room, renderer);
// the walkway: the tube between the two doors. Three solids wait far below for the pieces that land on it.
room.data.spots = { start_a: [4.0, 0, -0.35], start_b: [3.85, 0, 0.45] };
room.data.colliders.push(
  { half: [0.62, 0.1, 0.14], pos: [0, -40, 0], rotY: 0 },
  { half: [0.7, 0.5, 0.45], pos: [0, -43, 0], rotY: 0 },
  { half: [0.7, 0.5, 0.45], pos: [0, -46, 0], rotY: 0 },
);
loadStep(loadTotal - 3, 'Waking the people');
const play = await makePlay({ canvas, camera, room, scene });
loadStep(loadTotal - 2, 'Setting the chain');
const level = await makeSkywalkLevel({ room, play, scene, camera, renderer, post });
const way = makeWayOn({ room, play, camera, level });
juice.attach({ play });   // the player's own steps and speed reach the camera too
// after the premonition the two leads talk it over, the camera round in front of whoever is speaking
// (src/cinema/talk-cam.js); only while they stand at the crack or walk the span, never in a film or a pause
makeTalkCam({ camera, post, people: () => play.actors, allow: () => play.active && !level.st.paused && !level.st.menu && (level.st.phase === 'before' || level.st.phase === 'live') });
const feel = skywalkJuice(level);
loadStep(loadTotal - 1, 'Almost there');

function begin() {
  controls.enabled = false;
  play.start();
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });   // the light is baked in: only people cast live shadows
  play.input.lock();
  document.getElementById('press').hidden = true;
  hudView.textContent = ''; hudStats.hidden = !q.has('stats'); document.getElementById('hud-title').hidden = true;
  level.start();
}
// the night can be paused while it is yours to play: the 45 s at the crack, the chain itself, the tower door after it, and the walk to the lift
const walking = () => level.st.phase === 'live' || level.st.phase === 'before' || level.st.phase === 'door' || level.st.phase === 'lobby';
// the mouse let go: with the window still in front that was Esc, the player's own pause (on two laptops a pause that is
// not their own is ignored); with the window left behind it is only a lost focus
// Every pause opens the pause menu (src/ui/menu.js), the only pause screen (owner, 13 Dec); Esc there, or Resume, carries on.
const pauseNow = (auto) => { level.pause(true, auto); if (level.st.paused || level.st.menu) window.__home?.pauseMenu?.(); };
window.__pauseHost = { active: () => play.active && walking(), paused: () => !!(level.st.paused || level.st.menu), pause: (on) => level.pause(on), lock: () => play.input.lock(), restart: () => level.restart() };
play.input.onLockLost = () => { if (play.active && walking()) pauseNow(!document.hasFocus()); };
window.addEventListener('blur', () => { if (play.active && walking()) pauseNow(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && play.active && walking()) pauseNow(true); });
// paused: the death card and its slow motion hold still under the pause card, instead of playing out behind it
{ const frame = level.frame; level.frame = (dt, t) => frame(level.st.paused ? 0 : dt, t); }
const names = Object.keys(room.cameras);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !play.active) return begin();
  if (play.active) {
    if ((e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') && level.st.phase === 'premo') { level.skip(); return; }
    if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && walking()) { const on = !(level.st.paused || level.st.menu); level.pause(on); if (!on) play.input.lock(); }
    else if (level.st.paused && (e.key === 'r' || e.key === 'R')) { level.restart(); play.input.lock(); }
    // after the escape: on foot through the lobby to the lift (the leads who went west go straight on to level 2), or back to the menu
    // (while the thread card is up, Enter skips the card instead; walking on clears the reward and the tally: the level's enter() stops the beat)
    else if (level.st.phase === 'done' && e.key === 'Enter') { if (!level.beat.active) { if (way.begin()) play.input.lock(); else level.next(); } }
    else if ((level.st.paused || level.st.menu || level.st.phase === 'done') && (e.key === 'm' || e.key === 'M')) location.assign('/');
    return;
  }
  const i = '1234'.indexOf(e.key); if (i >= 0 && names[i]) show(names[i]);
});
canvas.addEventListener('click', () => { if (!play.active) return; if (level.st.paused || level.st.menu) level.pause(false); play.input.lock(); });
const small = () => { const on = window.innerWidth < 900; document.getElementById('small').hidden = !on; if (on && play.active) level.pause(true); };
window.addEventListener('resize', small); small();
// the graphics card dropped the picture (a sleeping laptop, a driver reset): say so, as the kitchen does, instead of a black screen
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); document.exitPointerLock?.();
  hudView.textContent = 'The picture was lost. Press R to reload.';
  window.addEventListener('keydown', (k) => { if (k.key === 'r' || k.key === 'R') location.reload(); });
});

function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, quality: 'auto', reducedMotion: false, ...(v || {}) };
  quality.use(v.quality);
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  level.st.calm = !!v.reducedMotion; juice.calm = !!v.reducedMotion;
}
quality = makeQuality({ renderer, resize });
window.addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }

const clock = new THREE.Clock();
let frames = 0, acc = 0, warm = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta(), t = clock.elapsedTime;
  room.tick(t, camera);
  if (play.active) { play.update(dt * level.timeScale * juice.scale); level.frame(dt, t); feel(); } else controls.update();
  // when the span's lamps dip or die, the fill on the people under them drops with them to what the city alone gives
  // (the same 0.3 the span's own baked light keeps); the landings keep theirs
  if (lamp0) lightPeople({ ...PEOPLE, fill: PEOPLE.fill * (0.3 + 0.7 * Math.min(1, lamp0.intensity / lamp0Full)) });
  renderer.info.reset();
  post.render(t);
  quality.frame(dt, play.active);   // a slow machine steps the picture down by itself
  warm += dt; if (warm < 1.5) return;
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    hudStats.textContent = `${Math.round(frames / acc)} fps. ${info.triangles.toLocaleString('en')} of ${BUDGET.triangles.toLocaleString('en')} triangles. ${info.calls} of ${BUDGET.calls} draw calls.`;
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, controls, room, post, show, play, level, begin, mission: level, way, feel, juice };
loadStep(loadTotal, 'Ready');
if (q.has('view')) show(q.get('view') || 'hero'); else show('hero');
// the waiting view says how to start; the menu's Begin skips it (?play)
if (q.has('play')) begin(); else document.getElementById('press').hidden = false;

// What comes next, the lift (lift.html, the lobby on floor 24 and the first vision), comes down while the skywalk plays,
// with the ring in the corner (src/ui/next-ring.js). Nothing of it is built here: this page and all it holds are freed
// when the lift's page opens, and that page finds its files in the cache.
if (q.has('play')) setTimeout(() => { import('./ui/next-ring.js').then(({ loadNext }) => loadNext('lift', { label: 'The lift' })); }, 3000);
