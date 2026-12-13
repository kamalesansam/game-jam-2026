import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makePost } from './engine/post.js';
import { warmScene } from './engine/warm.js';
import { buildKitchen } from './rooms/kitchen.js';
import { makePlay } from './play.js';
import { makeKitchenMission } from './missions/kitchen1.js';
import { sound } from './engine/sound.js';
import { makeQuality } from './engine/quality.js';
import { beaten } from './ui/access.js';
import { music } from './engine/music.js';
import { preloadPeople } from './engine/people.js';
import { juice } from './engine/juice.js';
import { makeTalkCam } from './cinema/talk-cam.js';
import { kitchenJuice } from './missions/kitchen-juice.js';
import { inHunt, liftPage, markSaved } from './hunt/hunt.js';

// the hunt (src/hunt/hunt.js): the cafe was picked in the lift, which has already shown Grace's visions. Saved, the leads
// go back to the lift for whoever is next.
const hunted = inHunt();

// the kitchen's three people, fetched side by side from the start while the room builds
preloadPeople(['sam', 'tanu', 'grace']);

// Level 2, the cafe kitchen, built on the page that plays it (/?level=2, see src/main.js). Leaving it for the menu opens a
// fresh page, which frees the kitchen.
// Budget for one room: 350k triangles and 300 draw calls on screen, two shadow lights, 60 fps on a laptop GPU.
const BUDGET = { triangles: 350000, calls: 300 };

const canvas = document.getElementById('stage');
if (new URLSearchParams(location.search).has('stats')) document.documentElement.classList.add('stats');
const hudView = document.getElementById('hud-view');
const hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // the room is still until a chain runs, so shadows are drawn once
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.085); // haze: lifts the far walls the way the fog does in the Blender render
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

hudView.textContent = 'Loading the kitchen.';
// loading progress, for the loading screen (src/ui): models first, then the people, then the mission
let loadTotal = 4;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
const kitchen = await buildKitchen(renderer, (n, total) => { hudStats.textContent = `${n} of ${total} models`; loadTotal = total + 3; loadStep(n, 'Loading the kitchen'); });
scene.environment = kitchen.env;
scene.environmentIntensity = kitchen.look.env ?? 0.9;
if (kitchen.look.exposure !== undefined) renderer.toneMappingExposure = kitchen.look.exposure;
if (kitchen.look.fog) { scene.fog.color.setRGB(...kitchen.look.fog.color); scene.fog.density = kitchen.look.fog.density; }
scene.add(kitchen.group);
// when the lead is backed into a dark corner the follow camera rises over them (src/engine/follow.js): a soft fill
// rides just above it then, so the lead seen from above is not a black shape; it is off at the shoulder view, so the
// kitchen's own light is untouched in ordinary play
const cornerFill = new THREE.PointLight(0xdfe6ff, 0, 4.5, 2); cornerFill.castShadow = false; scene.add(cornerFill);
renderer.shadowMap.needsUpdate = true;

const post = makePost(renderer, scene, camera, kitchen.look.post || {});
juice.attach({ camera, post, scene });   // the game feel: shake, hit-stop, heartbeat, dust (src/engine/juice.js)
let cinema = null, film = null;   // the premonition film, set up below once the mission exists
let quality = null;   // the Picture setting and its automatic step down (src/engine/quality.js)
let wonSaid = false;   // the kitchen's save has been recorded for the level select
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = quality ? quality.dpr() : Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  post.setSize(w, h, dpr);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (cinema) cinema.resize();
}
window.addEventListener('resize', resize);
resize();

function show(name) {
  if (play.active) play.stop();
  controls.enabled = true;
  const c = kitchen.cameras[name];
  camera.position.set(...c.pos);
  controls.target.set(...c.look);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  controls.update();
  hudView.textContent = `Cafe kitchen, ${name} view. Keys 1 2 3 change the shot. Drag to look. Enter to walk.`;
}
loadStep(loadTotal - 3, 'Waking the people');
const play = await makePlay({ canvas, camera, room: kitchen, scene });
loadStep(loadTotal - 2, 'Setting the chain');
const mission = await makeKitchenMission({ room: kitchen, play, scene, camera, renderer, cameras: kitchen.cameras });
juice.attach({ play });   // the player's own steps and speed reach the camera too
// after the kitchen's vision the two leads talk it over, the camera round in front of whoever is speaking
// (src/cinema/talk-cam.js); never in a film or a pause
makeTalkCam({ camera, post, people: () => play.actors, allow: () => play.active && !(cinema && cinema.active) && !mission.st.paused && !mission.st.menu });
const feel = kitchenJuice(mission);
loadStep(loadTotal - 1, 'Almost there');
let lastDt = 0;
// The level's hint vision (src/cinema, from the design thread). Loaded only if those files are present, so the
// game still runs without them: the kitchen then opens straight on its title card.
const filmFiles = import.meta.glob('./cinema/*.js');
if (filmFiles['./cinema/cinema.js'] && filmFiles['./cinema/premo-kitchen.js']) {
  const [{ makeCinema }, { kitchenHint }] = await Promise.all([filmFiles['./cinema/cinema.js'](), filmFiles['./cinema/premo-kitchen.js']()]);
  cinema = makeCinema({ camera, canvas, post });
  film = () => kitchenHint({ mission });   // a hint: only level 1 has a full premonition
  // the film camera's shaders compile now, behind the loading screen, not on the film's opening shot
  if (!new URLSearchParams(location.search).has('nofilm')) post.warm();
}
// every texture and shader the film and the level draw goes to the GPU now, behind the loading screen, not on the frame
// each person first appears (src/engine/warm.js)
await warmScene(renderer, scene, camera);
// walk({ film: false }) opens the level without the film, as ?nofilm does: the edge checks use it, because with no film
// to wait for, the level is running by the time walk() returns.
// Each walk() is a fresh start. One whose film was cut short by a newer walk() (a restart during the film) stops
// there, and the newer one opens the level after its own film.
let walks = 0;
async function walk(opts = {}) {
  const mine = ++walks;
  controls.enabled = false;
  play.input.lock();   // inside the click that started the level, so the mouse is captured for after the film
  hudView.textContent = ''; document.getElementById('hud-title').hidden = true;
  if (cinema && film && opts.film !== false && !hunted && !new URLSearchParams(location.search).has('nofilm')) {
    // the film plays on the live room: Grace at her mat, the leads out of shot
    mission.grace.root.visible = true; mission.player.root.visible = false; mission.partner.root.visible = false;
    mission.grace.teleport(kitchen.data.spots.mat[0], kitchen.data.spots.mat[2]);
    renderer.shadowMap.autoUpdate = true;
    // a restart from the pause screen arrives with the level still running: during the film it is not, so Esc skips
    // the film as it does the first time, instead of opening the pause screen over it
    play.active = false;
    music.play('kitchen'); music.dread('film', true);   // the hint vision: Death's own look at the room, so the dark drone, not the underscore
    // the film camera (depth of field, motion blur) is on for the film only: src/engine/lens.js
    await post.film.play(cinema, film(), { pose: (t) => mission.pose(t, { lever: null, breaker: null }), reduced: () => !!mission.st.calm });
    music.dread('film', false);
    if (mine !== walks) return;
  } else if (cinema && cinema.active) cinema.skip();   // no film this time: one still playing ends here
  play.start();
  // People move, so shadows are drawn every frame. The room's own shadows are already baked into it,
  // so only the people are drawn into the shadow map: that keeps the extra pass tiny.
  kitchen.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  renderer.shadowMap.autoUpdate = true;
  play.input.lock();
  hudStats.hidden = !new URLSearchParams(location.search).has('stats'); document.getElementById('hud-title').hidden = true;
  mission.start();
}
// the mouse let go with the window still in front: that was Esc, the player's own pause (on two laptops a pause that is
// not their own is ignored, so without this Esc had to be pressed twice there); otherwise it is only a lost focus
// every pause opens the pause menu (src/ui/menu.js), the only pause screen (owner, 13 Dec)
const pauseNow = (auto) => { mission.pause(true, auto); if (mission.st.paused || mission.st.menu) window.__home?.pauseMenu?.(); };
play.input.onLockLost = () => { if (play.active) pauseNow(!document.hasFocus()); };
window.addEventListener('blur', () => { if (play.active) pauseNow(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && play.active) pauseNow(true); });
const names = Object.keys(kitchen.cameras);
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') return;   // full screen is the menu's (src/ui/menu.js), on every screen
  if (cinema && cinema.active) { if (e.key === 'Escape') cinema.skip(); return; }
  if (e.key === 'Enter' && !play.active) return walk();
  if (play.active) {
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { const on = !(mission.st.paused || mission.st.menu); mission.pause(on); if (!on) play.input.lock(); }
    else if (mission.st.paused && (e.key === 'r' || e.key === 'R')) { mission.restart(); play.input.lock(); }
    // to the menu: a fresh page, so the kitchen is freed (src/main.js)
    else if ((mission.st.paused || mission.st.menu || mission.st.phase === 'done' || mission.st.phase === 'lost') && (e.key === 'm' || e.key === 'M')) location.assign('/');
    // Grace is saved: Enter goes on, to the lift in the hunt or to level 3, the gym
    else if (mission.st.phase === 'done' && e.key === 'Enter' && !mission.st.paused) goOn(true);
    return;
  }
  const i = '123'.indexOf(e.key); if (i >= 0 && names[i]) show(names[i]);
});
show(new URLSearchParams(location.search).get('view') || 'hero');

canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); mission.hud.show(true); mission.hud.result('The picture was lost.', 'Press R to reload.'); window.addEventListener('keydown', (k) => { if (k.key === 'r' || k.key === 'R') location.reload(); }); });
const small = () => { const on = window.innerWidth < 900; document.getElementById('small').hidden = !on; if (on && play.active) mission.pause(true); };
window.addEventListener('resize', small); small();
// settings from the menu (src/ui/menu.js): volume, mouse speed, quality, reduced motion and the menu typeface
const FONTS = { archivo: '"Archivo"', plex: '"IBM Plex Sans"', barlow: '"Barlow"' };
function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, quality: 'auto', reducedMotion: false, font: 'archivo', ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  mission.st.calm = !!v.reducedMotion; juice.calm = !!v.reducedMotion;
  quality.use(v.quality);
  if (FONTS[v.font]) document.documentElement.style.setProperty('--font-ui', `${FONTS[v.font]}, "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif`);
}
// On from the end screen: back to the lift in the hunt (src/hunt/hunt.js), otherwise to level 3, the gym
// (src/floor-main.js), with the room code if two are playing. Either lead's Enter takes both: the one who pressed it
// tells the other laptop, which follows (as levels 3 to 6 do), so nobody is left behind.
let going = false;
function goOn(tell) {
  if (going) return; going = true;
  let page = liftPage(15);
  if (!hunted) {
    const here = new URLSearchParams(location.search), to = new URLSearchParams({ level: '3' });
    for (const k of ['room', 'as', 'lead', 'local']) if (here.has(k)) to.set(k, here.get(k));
    page = '/?' + to;
  }
  const c = mission.coop, two = tell && c && !c.solo && c.room.here;
  if (two) c.room.send('next');
  setTimeout(() => location.assign(page), two ? 250 : 0);
}
mission.coop?.room.on('next', () => { if (!mission.coop.solo && (mission.st.phase === 'done' || mission.st.phase === 'saved')) goOn(false); });
window.addEventListener('bat:settings', (e) => applySettings(e.detail));
const clock = new THREE.Clock();
let frames = 0, acc = 0, warm = 0, slow = 0, lowQuality = false;
let kitchenDone = false, nextTold = false;
function dropQuality() { lowQuality = true; kitchen.mirror.visible = false; if (kitchen.topMirror) kitchen.topMirror.visible = false; renderer.shadowMap.enabled = false; scene.traverse((m) => { if (m.material) m.material.needsUpdate = true; }); }
quality = makeQuality({ renderer, resize, onLow: dropQuality });
applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null'));
renderer.info.autoReset = false;
// the minute passed while the leads were still in the lift (src/lift-main.js late): 11:14 comes as they walk out
let lateIn = hunted && new URLSearchParams(location.search).has('late');
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  kitchen.tick(t, camera);
  if (cinema && cinema.active) { cinema.tick(dt); mission.grace.update(dt); }
  else if (play.active) { if (lateIn && mission.st.phase === 'read') { lateIn = false; mission.st.t = Math.max(mission.st.t, mission.T.read - 1.5); } play.update(dt * juice.scale); mission.frame(dt, t); feel(); cornerFill.intensity = 1.4 * Math.min(1, play.follow.lift / 0.9); cornerFill.position.copy(camera.position).y += 0.2; } else controls.update();
  if (!kitchenDone && (mission.st.phase === 'saved' || mission.st.phase === 'done')) {
    // the menu opens a level once the one before it is done: it reads the ids in 'bat.saved'
    kitchenDone = true;
    if (hunted) markSaved(15);
    try { const v = JSON.parse(localStorage.getItem('bat.saved') || '[]'); const got = Array.isArray(v) ? v : []; if (!got.includes(2)) localStorage.setItem('bat.saved', JSON.stringify([...got, 2])); } catch { /* storage off */ }
  }
  if (kitchenDone && mission.st.phase === 'done' && !nextTold && mission.st.t > 9) { nextTold = true; mission.hud.tip(hunted ? 'Enter for the lift. Someone else in the tower is next. M for the menu.' : 'Enter for the gym. M for the menu.', 600); }
  renderer.info.reset();
  post.render(t, dt);
  quality.frame(dt, play.active);   // a slow machine steps the picture down by itself
  if (mission.st.phase === 'saved' && !wonSaid) { wonSaid = true; beaten(2); }   // the level select opens on it (src/ui/menu.js)
  warm += dt;
  if (warm < 1.5) return;
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    hudStats.textContent = `${Math.round(frames / acc)} fps. ${info.triangles.toLocaleString('en')} of ${BUDGET.triangles.toLocaleString('en')} triangles. ${info.calls} of ${BUDGET.calls} draw calls.`;
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, controls, kitchen, post, show, play, walk, mission, cinema, feel, juice };
loadStep(loadTotal, 'Ready');
canvas.addEventListener('click', () => { if (!play.active) return; if (mission.st.paused || mission.st.menu) mission.pause(false); play.input.lock(); });
