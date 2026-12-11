import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makePost } from './engine/post.js';
import { loadRoom } from './engine/room.js';
import { addRoomFx, roomLook } from './rooms/fx.js';

// Look around any baked room as the game draws it: /room.html?room=gym&view=hero. Number keys change the shot.
// Same renderer, post and budget as the game, so what you see here is what a mission in that room will look like.
const params = new URLSearchParams(location.search);
const name = params.get('room') || 'gym';
const canvas = document.getElementById('stage');
const hudView = document.getElementById('hud-view');
const hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.085);
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

hudView.textContent = `Loading the ${name}.`;
const room = await loadRoom(name, renderer, (n, total) => { hudStats.textContent = `${n} of ${total} models`; });
roomLook(room, { renderer, scene });
const fx = addRoomFx(room);
scene.add(room.group);
renderer.shadowMap.needsUpdate = true;

const post = makePost(renderer, scene, camera);
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  post.setSize(w, h, dpr);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const names = Object.keys(room.cameras);
function show(view) {
  const c = room.cameras[view] || room.cameras[names[0]];
  camera.position.set(...c.pos);
  controls.target.set(...c.look);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  controls.update();
  hudView.textContent = `${name}, ${view} view. Keys 1 to ${Math.min(names.length, 9)} change the shot. Drag to look.`;
}
window.addEventListener('keydown', (e) => { const i = '123456789'.indexOf(e.key); if (i >= 0 && names[i]) show(names[i]); });
show(params.get('view') || names[0]);

const clock = new THREE.Clock();
let frames = 0, acc = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  fx.tick(t, camera);
  controls.update();
  renderer.info.reset();
  post.render(t);
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    hudStats.textContent = `${Math.round(frames / acc)} fps. ${info.triangles.toLocaleString('en')} triangles. ${info.calls} draw calls.`;
    frames = 0; acc = 0;
  }
});
window.__game = { scene, renderer, camera, controls, room, post, show };
