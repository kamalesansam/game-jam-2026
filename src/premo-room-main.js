import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { loadRoom } from './engine/room.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { initPhysics, Physics } from './engine/physics.js';
import { initOzz } from './engine/ozz.js';
import { Actor } from './engine/actor.js';
import { loadPerson } from './engine/people.js';
import { sound } from './engine/sound.js';
import { makeCinema } from './cinema/cinema.js';
import { portraitOf } from './ui/deathcard.js';
import { ROOMS } from './cinema/premo-rooms.js';
import { work } from './engine/activity.js';

// Preview of a level premonition in one of the built rooms: /premo-room.html?room=gym|carpark|studio.
// Click or Enter plays it. F full screen. Esc skips.
const name = new URLSearchParams(location.search).get('room') || 'gym';
const cfg = ROOMS[name];
const canvas = document.getElementById('stage'), note = document.getElementById('premo-note');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x04060a); scene.fog = new THREE.FogExp2(0x15110e, 0.085);
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 120);
const room = await loadRoom(name, renderer, (n, total) => { note.textContent = `Loading the room: ${n} of ${total} models.`; });
roomLook(room, { renderer, scene });
const fx = addRoomFx(room);
scene.add(room.group); renderer.shadowMap.needsUpdate = true;
const post = makePost(renderer, scene, camera);
await initPhysics(); await initOzz();
const physics = new Physics(room.data);
const who = new Actor(cfg.person, physics, cfg.at[0], cfg.at[1]);
const p = await loadPerson(cfg.person); who.setModel(p.model, p.clips, p.height); who.id = p.id; scene.add(who.root);
who.teleport(cfg.at[0], cfg.at[1], Math.atan2(cfg.face[0] - cfg.at[0], cfg.face[1] - cfg.at[1]));
work(who, cfg.clip, 0.45);   // at their own job (src/engine/activity.js)
const film = cfg.make(room);
const cinema = makeCinema({ camera, canvas });
// a soft fill riding with the camera, the way a film crew lights faces in a dark room; it reaches only a few metres
const fill = new THREE.PointLight(0xdfe6ff, 1.6, 4.5, 2); scene.add(fill);
function resize() { const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1.25); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr); camera.aspect = w / h; camera.updateProjectionMatrix(); cinema.resize(); }
addEventListener('resize', resize); resize();
renderer.shadowMap.autoUpdate = true;
const shots = () => [...film.shots, { card: { name: p.id ? p.id[0].toUpperCase() + p.id.slice(1) : cfg.person, line: cfg.time, len: 'level', seed: 23, portrait: () => { const f = who.facing; who.facing = 0; who.root.rotation.y = 0; who.root.updateMatrixWorld(true); const img = portraitOf(renderer, who); who.facing = f; who.root.rotation.y = f; return img; } } }, { ...film.shots[1], sounds: ['rewind'], chain: [0, 0] }];
async function run() {
  sound.unlock(); note.hidden = true;
  await cinema.play(shots(), { pose: (t) => film.pose(t) });
  film.pose(-1); note.hidden = false; note.textContent = 'Click or press Enter to play it again. F for full screen.';
}
film.pose(-1);
note.textContent = 'Click or press Enter to play the premonition. F for full screen.';
addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); }
  if (e.key === 'Enter' && !cinema.active) run();
  if (e.key === 'Escape' && cinema.active) cinema.skip();
});
canvas.addEventListener('click', () => { if (!cinema.active) run(); });
const clock = new THREE.Clock();
function frame(dt, t) { fill.position.copy(camera.position).add(new THREE.Vector3(0, 0.25, 0)); fx.tick(t, camera); who.update(dt); cinema.tick(dt); post.render(t); }
renderer.setAnimationLoop(() => { const dt = Math.min(clock.getDelta(), 0.05); frame(dt, clock.elapsedTime); });
window.__premo = { run, cinema, camera, renderer, who, step: (dt) => frame(dt, clock.elapsedTime) };
