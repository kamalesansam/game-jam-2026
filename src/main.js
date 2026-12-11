import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadModels, loadEnv } from './engine/assets.js';
import { makePost } from './engine/post.js';
import { buildKitchen, KITCHEN_MODELS } from './rooms/kitchen.js';

// Budget for one room: 350k triangles and 300 draw calls on screen, two shadow lights, 60 fps on a laptop GPU.
const BUDGET = { triangles: 350000, calls: 300 };

const canvas = document.getElementById('stage');
const hudView = document.getElementById('hud-view');
const hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // the room is still until a chain runs, so shadows are drawn once
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x070a10, 0.028);
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

hudView.textContent = 'Loading the kitchen.';
await loadModels(KITCHEN_MODELS, (n, total) => { hudStats.textContent = `${n} of ${total} models`; });
scene.environment = await loadEnv(renderer, 'warm_restaurant_night_1k.hdr');
scene.environmentIntensity = 0.22;
const kitchen = buildKitchen();
scene.add(kitchen.group);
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

function show(name) {
  const c = kitchen.cameras[name];
  camera.position.set(...c.pos);
  controls.target.set(...c.look);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  controls.update();
  hudView.textContent = `Cafe kitchen, ${name} view. Keys 1 2 3 change the shot. Drag to look.`;
}
const names = Object.keys(kitchen.cameras);
window.addEventListener('keydown', (e) => { const i = '123'.indexOf(e.key); if (i >= 0 && names[i]) show(names[i]); });
show(new URLSearchParams(location.search).get('view') || 'hero');

const clock = new THREE.Clock();
let frames = 0, acc = 0, warm = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  kitchen.tick(t);
  kitchen.props.bead.scale.setScalar(1 + Math.sin(t * 5) * 0.2);
  controls.update();
  renderer.info.reset();
  post.render(t);
  warm += dt;
  if (warm < 1.5) return;
  frames += 1; acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    hudStats.textContent = `${Math.round(frames / acc)} fps. ${info.triangles.toLocaleString('en')} of ${BUDGET.triangles.toLocaleString('en')} triangles. ${info.calls} of ${BUDGET.calls} draw calls.`;
    frames = 0; acc = 0;
  }
});

window.__game = { scene, renderer, camera, controls, kitchen, post, show };
