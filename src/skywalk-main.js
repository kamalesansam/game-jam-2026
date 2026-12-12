import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makePost } from './engine/post.js';
import { buildSkywalk, SKY_TURN } from './rooms/skywalk.js';
import { makePlay } from './play.js';
import { makeSkywalkLevel } from './levels/skywalk1.js';
import { mountControls } from './ui/controls.js';
import { watchPicture } from './ui/lost-picture.js';
import { sound } from './engine/sound.js';
import { music } from './engine/music.js';
import { showChapter, showIntro, introDue } from './story/intro.js';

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
// a lost picture (the graphics card ran out of memory): a notice over the blank canvas, and a reload if it stays lost
const picture = watchPicture(canvas, renderer.getContext());

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x060a10, 0.02);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

hudView.textContent = 'Loading the skywalk.';
let loadTotal = 4;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
const room = await buildSkywalk(renderer, (n, total) => { loadTotal = total + 3; loadStep(n, 'Loading the skywalk'); });
scene.background = room.sky;
SKY_TURN.value = Number(q.get('turn') || room.look.skyTurn || 0);
scene.backgroundRotation.y = SKY_TURN.value;
scene.environment = room.env;
scene.environmentIntensity = room.look.env ?? 0.7;
renderer.toneMappingExposure = room.look.exposure ?? 1;
if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
scene.add(room.group);

const post = makePost(renderer, scene, camera, room.look.post || {});
function resize() {
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio, 1.25);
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
const level = await makeSkywalkLevel({ room, play, scene, camera, renderer });
loadStep(loadTotal - 1, 'Almost there');

async function begin() {
  controls.enabled = false;
  play.start();
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });   // the light is baked in: only people cast live shadows
  play.input.lock();
  document.getElementById('press').hidden = true;
  hudView.textContent = ''; hudStats.hidden = !q.has('stats'); document.getElementById('hud-title').hidden = true;
  if (!q.has('live') && !q.has('weigh') && !q.has('nofilm') && introDue()) await showIntro();
  // Space on the card skips the vision it leads into, as Space does during the vision
  let skipFilm = false;
  if (!q.has('live') && !q.has('weigh') && !q.has('nofilm')) skipFilm = (await showChapter({ n: 1, title: 'The glass skywalk', vision: true })).skip;
  level.start({ skipFilm });
}
// The music follows the screen (src/engine/music.js): the vision's own piece from its first card to its last shot,
// then the chapter's piece. Asked every frame: the music does nothing when the scene has not changed.
const score = () => (!play.active ? null : level.st.phase === 'off' || level.st.phase === 'premo' ? 'vision1' : 'chapter1');
// a vision replayed at the end of a round pauses like play does (Esc), and Space skips it
const replaying = () => level.st.phase === 'premo' && !!level.st.visionFor;
const playing = () => level.st.phase === 'live' || level.st.phase === 'weigh' || replaying();
play.input.onLockLost = () => { if (play.active && playing()) level.pause(true); };
window.addEventListener('blur', () => { if (play.active && playing()) level.pause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && play.active && playing()) level.pause(true); });
picture.onLost = () => { if (play.active && playing()) level.pause(true); };   // the chapter waits under the notice
const names = Object.keys(room.cameras);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !play.active) return begin();
  if (play.active) {
    if (e.code === 'Space' && level.st.phase === 'premo') { if (level.st.paused) level.pause(false); level.skip(); return; }   // Space only: the Enter that closed the chapter card must not skip the vision
    if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && (playing() || level.st.paused)) { const on = !level.st.paused; level.pause(on); if (!on) play.input.lock(); }
    // Esc everywhere else: it skips the opening, and on the title, held, won and done screens it goes back to the home menu
    else if (e.key === 'Escape' && level.st.phase === 'premo') level.skip();
    else if (e.key === 'Escape' && ['title', 'held', 'won', 'done'].includes(level.st.phase)) level.leave('/');
    else if (level.st.paused && (e.key === 'r' || e.key === 'R')) { level.restart(); play.input.lock(); }
    // after a win: on to level 2 at once, straight into the kitchen (?go), or back to the menu
    else if (level.st.phase === 'done' && e.key === 'Enter') level.leave('/?level=2&go=1');
    else if ((level.st.paused || level.st.phase === 'done') && (e.key === 'm' || e.key === 'M')) level.leave('/');
    return;
  }
  const i = '1234'.indexOf(e.key); if (i >= 0 && names[i]) show(names[i]);
});
canvas.addEventListener('click', () => { if (!play.active) return; if (level.st.paused) level.pause(false); play.input.lock(); });
const small = () => { const on = window.innerWidth < 900; document.getElementById('small').hidden = !on; if (on && play.active) level.pause(true); };
window.addEventListener('resize', small); small();

function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, reducedMotion: false, ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  level.st.calm = !!v.reducedMotion;
}
window.addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }

const clock = new THREE.Clock();
let frames = 0, acc = 0, warm = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta(), t = clock.elapsedTime;
  const piece = score(); if (piece) music.play(piece);
  room.tick(t, camera);
  if (play.active) { play.update(dt * level.timeScale); level.frame(dt, t); } else controls.update();
  renderer.info.reset();
  post.render(t);
  warm += dt; if (warm < 1.5) return;
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    hudStats.textContent = `${Math.round(frames / acc)} fps. ${info.triangles.toLocaleString('en')} of ${BUDGET.triangles.toLocaleString('en')} triangles. ${info.calls} of ${BUDGET.calls} draw calls.`;
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, controls, room, post, show, play, level, begin, mission: level };
// the controls panel: reset reloads the chapter from its first card; skip ends it (10 coins, once the play has started).
// Both wait until the chapter has begun, and the button steps aside while the vision plays (Space skips it).
mountControls({
  started: () => play.active,
  reset: () => location.reload(),
  canSkip: () => ['title', 'weigh', 'held', 'live', 'won'].includes(level.st.phase),
  skip: () => level.finish(),
  visible: () => !(play.active && level.st.phase === 'premo'),
});
loadStep(loadTotal, 'Ready');
if (q.has('view')) show(q.get('view') || 'hero'); else show('hero');
// the waiting view says how to start; the menu's Begin skips it (?play)
if (q.has('play')) begin(); else document.getElementById('press').hidden = false;
