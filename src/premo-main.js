import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { buildKitchen } from './rooms/kitchen.js';
import { makePlay } from './play.js';
import { makeKitchenMission } from './missions/kitchen1.js';
import { sound } from './engine/sound.js';
import { makeCinema } from './cinema/cinema.js';
import { kitchenPremonition } from './cinema/premo-kitchen.js';
import { warmScene } from './engine/warm.js';

// A preview page for the level premonitions: the built kitchen, Grace, and her premonition played live.
// Click or Enter plays it again. F toggles full screen. ?once plays it once and stops (for recording).
const canvas = document.getElementById('stage');
const note = document.getElementById('premo-note');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.085);
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);

const kitchen = await buildKitchen(renderer, (n, total) => { note.textContent = `Loading the kitchen: ${n} of ${total} models.`; });
scene.environment = kitchen.env; scene.environmentIntensity = kitchen.look.env ?? 0.9;
if (kitchen.look.exposure !== undefined) renderer.toneMappingExposure = kitchen.look.exposure;
if (kitchen.look.fog) { scene.fog.color.setRGB(...kitchen.look.fog.color); scene.fog.density = kitchen.look.fog.density; }
scene.add(kitchen.group);
renderer.shadowMap.needsUpdate = true;
const post = makePost(renderer, scene, camera, kitchen.look.post || {});
const play = await makePlay({ canvas, camera, room: kitchen, scene });
const mission = await makeKitchenMission({ room: kitchen, play, scene, camera, renderer, cameras: kitchen.cameras });
const cinema = makeCinema({ camera, canvas });

function resize() {
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix(); cinema.resize();
}
window.addEventListener('resize', resize); resize();

// only Grace is in the room for her premonition: at the counter, wiping it down
const g = mission.grace, s = kitchen.data.spots, isl = kitchen.data.island;
mission.player.root.visible = false; mission.partner.root.visible = false;
g.root.visible = true;
const faceX = isl.d > isl.w ? isl.x : s.mat[0], faceZ = isl.d > isl.w ? s.mat[2] : isl.z;
g.teleport(s.mat[0], s.mat[2], Math.atan2(faceX - s.mat[0], faceZ - s.mat[2]));
g.busy = true; g.play('reach'); if (g.current) g.current.timeScale = 0.45;
renderer.shadowMap.autoUpdate = true;

// every texture and shader the film draws goes to the GPU now, behind the loading line, not on the frame it first shows
await warmScene(renderer, scene, camera);
let ready = null;   // Grace's death card, built while the page waits for a click
const frames = (n) => new Promise((go) => { const next = () => (--n <= 0 ? go() : requestAnimationFrame(next)); requestAnimationFrame(next); });

const once = new URLSearchParams(location.search).has('once');
async function run() {
  sound.unlock(); sound.bed('rain', true); sound.bed('hum', true);
  note.hidden = true;
  await ready;
  await frames(2);   // the audio starts on this click, 0.1 to 0.3 s on a Mac: let that land before the film's first frame
  await cinema.play(kitchenPremonition({ mission, renderer }), { pose: (t) => mission.pose(t, { lever: null, breaker: null }) });
  mission.pose(0, { lever: null, breaker: null });
  note.hidden = false; note.textContent = 'Click or press Enter to play it again. F for full screen.';
  window.__premoDone = (window.__premoDone || 0) + 1;
}
note.textContent = 'Click or press Enter to play Grace\'s premonition. F for full screen.';
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); }
  if (e.key === 'Enter' && !cinema.active) run();
  if (e.key === 'Escape' && cinema.active) cinema.skip();
});
canvas.addEventListener('click', () => { if (!cinema.active) run(); });

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  kitchen.tick(t, camera);
  g.update(dt);
  cinema.tick(dt);
  post.render(t);
});
// a few frames in, Grace is posed: her card is built from that pose
ready = frames(3).then(() => cinema.prepare(kitchenPremonition({ mission, renderer })));
window.__premo = { run, cinema, mission, camera, renderer, ready, step: (dt) => { g.update(dt); cinema.tick(dt); kitchen.tick(clock.elapsedTime, camera); post.render(clock.elapsedTime); } };
if (once) run();
