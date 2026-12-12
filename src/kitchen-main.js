// The kitchen's game script. src/main.js loads it on /?level=2 (the cafe kitchen's page), and for the checks and tools
// that open the kitchen directly (?noboot, ?nofilm, ?view=, ?stats). The plain menu page never builds the kitchen, so the
// first screen opens without waiting for the kitchen's models.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makePost } from './engine/post.js';
import { mountControls } from './ui/controls.js';
import { watchPicture } from './ui/lost-picture.js';
import { buildKitchen } from './rooms/kitchen.js';
import { makePlay } from './play.js';
import { makeKitchenMission, NEXT_ROOM } from './missions/kitchen1.js';
import { sound } from './engine/sound.js';
import { music } from './engine/music.js';
import { waitUnpaused } from './story/wait.js';
import { minigameOpen } from './story/minigames.js';
import { showIntro, showChapter, introOpen, introDue } from './story/intro.js';
let introSeen = false;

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
// a lost picture (the graphics card ran out of memory): a notice over the blank canvas, and a reload if it stays lost
const picture = watchPicture(canvas, renderer.getContext());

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
renderer.shadowMap.needsUpdate = true;

const post = makePost(renderer, scene, camera, kitchen.look.post || {});
let cinema = null, film = null;   // the premonition film, set up below once the mission exists
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio, 1.25);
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
loadStep(loadTotal - 1, 'Almost there');
let lastDt = 0;
// The level's premonition film (src/cinema, from the design thread). Loaded only if those files are present, so the
// game still runs without them: the kitchen then opens straight on its title card.
const filmFiles = import.meta.glob('./cinema/*.js');
if (filmFiles['./cinema/cinema.js'] && filmFiles['./cinema/premo-kitchen.js']) {
  const [{ makeCinema }, { kitchenPremonition }] = await Promise.all([filmFiles['./cinema/cinema.js'](), filmFiles['./cinema/premo-kitchen.js']()]);
  cinema = makeCinema({ camera, canvas });
  film = () => kitchenPremonition({ mission, renderer });
  // the vision again at the end of a round, win or miss (the mission calls it from its end screens): the same film on
  // the live room, Grace at her mat and the leads out of shot; the camera goes back to the game's lens after it
  mission.vision = async () => {
    const fov = camera.fov, seen = [mission.player.root.visible, mission.partner.root.visible];
    mission.player.root.visible = false; mission.partner.root.visible = false;
    mission.grace.root.visible = true; mission.grace.teleport(kitchen.data.spots.mat[0], kitchen.data.spots.mat[2]);
    // the film is drawn on animation frames, which stop in a background tab: past its length plus two seconds
    // (paused time not counted) it is skipped, so the round always moves on
    const shots = film(), secs = shots.reduce((a, s) => a + (s.dur || (s.card ? 3.6 : 0)), 0);
    const limit = waitUnpaused((secs + 2) * 1000, () => mission.st.paused);
    limit.promise.then((up) => { if (up) cinema.skip(); });
    try { await cinema.play(shots, { pose: (t) => mission.pose(t, { lever: null, breaker: null }) }); }
    finally { limit.cancel(); mission.player.root.visible = seen[0]; mission.partner.root.visible = seen[1]; camera.fov = fov; camera.updateProjectionMatrix(); }
  };
}
// The music follows the screen (src/engine/music.js): the lobby's piece while the home menu is up, the vision's own
// piece from its first card to its last shot, and the chapter's piece once the room is the player's. Asked every
// frame: the music does nothing when the scene has not changed, and crossfades when it has.
let opening = false;   // from the click that starts the chapter until its vision is over
const homeUp = () => { const h = document.getElementById('home'); return !!h && !h.hidden; };
const score = () => (homeUp() ? 'lobby' : opening || (cinema && cinema.active) ? 'vision2' : play.active ? 'chapter2' : null);
// walk({ film: false }) opens the level without the film, as ?nofilm does: the edge checks use it, because with no film
// to wait for, the level is running by the time walk() returns.
async function walk(opts = {}) {
  controls.enabled = false;
  play.input.lock();   // inside the click that started the level, so the mouse is captured for after the film
  hudView.textContent = ''; document.getElementById('hud-title').hidden = true;
  if (cinema && film && opts.film !== false && !new URLSearchParams(location.search).has('nofilm')) {
    opening = true;   // the vision's music comes in under its cards
    try {
      // the first time in a visit: what the game is about, before the vision (not on the hand-off from the skywalk)
      if (!opts.go && !introSeen && introDue()) { introSeen = true; sound.unlock(); await showIntro(); }
      // Space on the card skips the vision it leads into: the room is still set up, only the film is not played.
      // The hand-off from the skywalk (go) plays the vision at once, with no chapter card before it.
      const chapter = opts.go ? { skip: false } : await showChapter({ n: 2, title: 'The cafe kitchen', vision: false });
      // the film plays on the live room: Grace at her mat, the leads out of shot
      mission.grace.root.visible = true; mission.player.root.visible = false; mission.partner.root.visible = false;
      mission.grace.teleport(kitchen.data.spots.mat[0], kitchen.data.spots.mat[2]);
      renderer.shadowMap.autoUpdate = true;
      // the film has sound: start audio inside the key press or click that began the level, with the room's hum
      sound.unlock(); await sound.ready(); sound.bed('hum', true);
      if (!chapter.skip) await cinema.play(film(), { pose: (t) => mission.pose(t, { lever: null, breaker: null }) });
    } finally { opening = false; }
  }
  play.start();
  // People move, so shadows are drawn every frame. The room's own shadows are already baked into it,
  // so only the people are drawn into the shadow map: that keeps the extra pass tiny.
  kitchen.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  renderer.shadowMap.autoUpdate = true;
  play.input.lock();
  hudStats.hidden = !new URLSearchParams(location.search).has('stats'); document.getElementById('hud-title').hidden = true;
  mission.start();
}
play.input.onLockLost = () => { if (play.active && !minigameOpen()) mission.pause(true); };   // a minigame frees the mouse on purpose
window.addEventListener('blur', () => { if (play.active) mission.pause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && play.active) mission.pause(true); });
const names = Object.keys(kitchen.cameras);
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') return;   // full screen is the menu's (src/ui/menu.js), on every screen
  if (introOpen()) return;   // the concept card takes its own keys
  if (cinema && cinema.active) {
    // the end-of-round vision: Space skips it, Escape pauses it. The opening one: Space or Escape skips it.
    if (play.active && (e.key === 'Escape' || e.key === 'p' || e.key === 'P')) { const on = !mission.st.paused; mission.pause(on); if (!on) play.input.lock(); }
    else if (e.code === 'Space' || e.key === 'Escape') { if (play.active && mission.st.paused) mission.pause(false); cinema.skip(); }
    return;
  }
  if (e.key === 'Enter' && !play.active) return walk();
  if (play.active) {
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { const on = !mission.st.paused; mission.pause(on); if (!on) play.input.lock(); }
    else if (mission.st.paused && (e.key === 'r' || e.key === 'R')) { mission.restart(); play.input.lock(); }
    // after a win: Enter follows the thread on to level 3, the gym, at once (it goes by itself after 5 s; then the car park and the studio, which ends at the menu)
    else if (mission.st.phase === 'done' && !mission.st.paused && e.key === 'Enter' && !mission.st.leaving) { mission.st.leaving = true; location.assign(NEXT_ROOM); }
    else if ((mission.st.paused || mission.st.phase === 'done' || mission.st.phase === 'lost') && (e.key === 'm' || e.key === 'M')) { if (window.__home) window.__home.show(); }
    return;
  }
  const i = '123'.indexOf(e.key); if (i >= 0 && names[i]) show(names[i]);
});
show(new URLSearchParams(location.search).get('view') || 'hero');

// a lost picture: the chapter waits, paused, under the notice (src/ui/lost-picture.js); shadows are drawn again when it is back
picture.onLost = () => { if (play.active) mission.pause(true); };
picture.onBack = () => { renderer.shadowMap.needsUpdate = true; };
const small = () => { const on = window.innerWidth < 900; document.getElementById('small').hidden = !on; if (on && play.active) mission.pause(true); };
window.addEventListener('resize', small); small();
// settings from the menu (src/ui/menu.js): volume, mouse speed, quality, reduced motion and the menu typeface
const FONTS = { archivo: '"Archivo"', plex: '"IBM Plex Sans"', barlow: '"Barlow"' };
function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, quality: 'high', reducedMotion: false, font: 'archivo', ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  mission.st.calm = !!v.reducedMotion;
  if (v.quality === 'low' && !lowQuality) dropQuality();
  if (FONTS[v.font]) document.documentElement.style.setProperty('--font-ui', `${FONTS[v.font]}, "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif`);
}
window.addEventListener('bat:settings', (e) => applySettings(e.detail));
const clock = new THREE.Clock();
let frames = 0, acc = 0, warm = 0, slow = 0, lowQuality = false;
function dropQuality() { lowQuality = true; kitchen.mirror.visible = false; if (kitchen.topMirror) kitchen.topMirror.visible = false; renderer.shadowMap.enabled = false; scene.traverse((m) => { if (m.material) m.material.needsUpdate = true; }); }
applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null'));
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  const piece = score(); if (piece) music.play(piece);
  kitchen.tick(t, camera);
  if (cinema && cinema.active) { if (!(play.active && mission.st.paused)) { cinema.tick(dt); mission.grace.update(dt); } }   // a pause stops the film
  else if (play.active) { play.update(dt); mission.frame(dt, t); } else controls.update();
  renderer.info.reset();
  post.render(t);
  warm += dt;
  if (warm < 1.5) return;
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    // a slow machine: after three seconds under 40 frames a second, the mirror puddles and live shadows switch off
    slow = frames / acc < 40 && !document.hidden && document.hasFocus() && play.active ? slow + acc : 0;
    if (slow > 3 && !lowQuality) dropQuality();
    const info = renderer.info.render;
    hudStats.textContent = `${Math.round(frames / acc)} fps. ${info.triangles.toLocaleString('en')} of ${BUDGET.triangles.toLocaleString('en')} triangles. ${info.calls} of ${BUDGET.calls} draw calls.`;
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, controls, kitchen, post, show, play, walk, mission, cinema };
// the controls panel: reset starts the chapter again without the vision; skip ends it (10 coins, while it is live).
// Both wait until the chapter is being played: a reset on the "Click to begin" card used to start it under that card.
// The button steps aside while the vision plays.
mountControls({
  started: () => play.active,
  reset: () => { if (!play.active) return; mission.stop(); walk({ film: false }); },
  canSkip: () => mission.st.phase === 'live',
  skip: () => mission.finish(),
  visible: () => !(cinema && cinema.active),
});
loadStep(loadTotal, 'Ready');
canvas.addEventListener('click', () => { if (!play.active) return; if (mission.st.paused) mission.pause(false); play.input.lock(); });
