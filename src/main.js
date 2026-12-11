import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { C } from './palette.js';
import { countTriangles, mat, box, cyl } from './build.js';
import { makeKitchen, ROOM } from './kitchen.js';
import { makeCharacter, animateCharacter, CAST_ORDER, castInfo } from './characters.js';

// Budget: 80k triangles and 150 draw calls on screen, one shadow light, 60 fps on a laptop GPU.
const BUDGET = { triangles: 80000, calls: 150 };

const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(C.night);
scene.fog = new THREE.Fog(C.night, 14, 30);
scene.add(new THREE.HemisphereLight(0x8fa3c4, 0x1a1410, 1.1));

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.minDistance = 2;
controls.maxDistance = 16;

// kitchen with Grace on her round, Sam and Tanu in the doorway
const kitchen = makeKitchen();
scene.add(kitchen.group);
const people = {};
for (const id of CAST_ORDER) people[id] = makeCharacter(id);
const place = (id, x, z, ry, parent) => { const p = people[id]; p.position.set(x, 0, z); p.rotation.y = ry; parent.add(p); };

// cast line-up on a plain floor, off to the side of the world
const lineup = new THREE.Group();
lineup.position.set(40, 0, 0);
scene.add(lineup);
const stageFloor = cyl(lineup, 5.5, 5.5, 0.05, mat(C.floorA, { roughness: 0.6 }), 0, -0.025, 0, 40);
stageFloor.castShadow = false;
const key = new THREE.SpotLight(C.lamp, 420, 16, 0.75, 0.6, 1.4);
key.position.set(0, 6, 4); key.target.position.set(0, 1, 0); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0015;
const rim = new THREE.PointLight(C.moon, 160, 16, 1.5); rim.position.set(-4, 3, -4);
const rim2 = new THREE.PointLight(C.thread, 40, 12, 1.6); rim2.position.set(4.5, 2, -3);
lineup.add(key, key.target, rim, rim2);

const labels = document.createElement('div');
labels.style.cssText = 'position:fixed;inset:0;pointer-events:none;';
document.body.appendChild(labels);
const tags = CAST_ORDER.map((id) => {
  const el = document.createElement('p');
  const info = castInfo(id);
  el.textContent = `${info.name}. ${info.role}`;
  el.style.cssText = 'position:absolute;margin:0;transform:translate(-50%,0);font:600 14px/1.4 var(--font-ui);color:var(--page);white-space:nowrap;';
  labels.appendChild(el);
  return { id, el };
});

const views = {
  kitchen() {
    place('grace', 1.55, 0.5, Math.PI, kitchen.group);
    place('sam', -1.9, 1.7, Math.PI - 0.7, kitchen.group);
    place('tanu', -0.9, 2.6, Math.PI - 0.35, kitchen.group);
    camera.position.set(-5.4, 7.4, 9.8);
    controls.target.set(0.1, 0.6, 0.1);
    labels.style.display = 'none';
    key.castShadow = false;
    return 'Mission 1. Cafe kitchen. The red line is the thread.';
  },
  cast() {
    CAST_ORDER.forEach((id, i) => place(id, (i - 2.5) * 1.15, 0, 0, lineup));
    camera.position.set(40, 1.45, 5.6);
    controls.target.set(40, 0.98, 0);
    labels.style.display = 'block';
    key.castShadow = true;
    return 'The cast. Two leads, four people to save.';
  },
};

const hudView = document.getElementById('hud-view');
const hudStats = document.getElementById('hud-stats');
let current = 'kitchen';
function show(name) {
  current = name;
  hudView.textContent = views[name]();
  controls.update();
}
window.addEventListener('keydown', (e) => {
  if (e.key === '1') show('kitchen');
  if (e.key === '2') show('cast');
});
const start = new URLSearchParams(location.search).get('view');
show(views[start] ? start : 'kitchen');

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
const v = new THREE.Vector3();
let frames = 0, acc = 0, fps = 0, warm = 0;
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  for (const id of CAST_ORDER) animateCharacter(people[id], t);
  kitchen.props.bead.scale.setScalar(1 + Math.sin(t * 6) * 0.25);
  controls.update();
  renderer.render(scene, camera);

  if (current === 'cast') {
    for (const { id, el } of tags) {
      people[id].getWorldPosition(v); v.y = -0.12; v.project(camera);
      el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
      el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
    }
  }
  warm += dt;
  if (warm < 1) return; // shaders compile in the first second, so skip it
  frames++; acc += dt;
  if (acc >= 0.5) {
    fps = Math.round(frames / acc); frames = 0; acc = 0;
    const info = renderer.info.render;
    hudStats.textContent = `${fps} fps. ${info.triangles.toLocaleString('en')} of ${BUDGET.triangles.toLocaleString('en')} triangles. ${info.calls} of ${BUDGET.calls} draw calls.`;
  }
});

window.__game = { scene, renderer, people, kitchen, show, countTriangles, BUDGET };
