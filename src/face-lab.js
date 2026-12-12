import * as THREE from 'three';
import { loadGLB } from './engine/assets.js';
import { addFace, EXPRESSIONS } from './engine/face.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// A bench for the face shapes (src/engine/face.js): one character's head, lit evenly, front and three quarter views.
// ?c=grace  ?view=front|three|side  ?grid  ?set=jawOpen:1,browsUp:0.5
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x303030);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 1.2, 1.5); scene.add(key);
const gltf = await loadGLB(`/characters/${q.get('c') || 'grace'}.glb`);
const root = gltf.scene; scene.add(root);
root.updateMatrixWorld(true);
const face = addFace(root, q.get('c') || 'grace');
if (q.get('set')) { const mix = Object.fromEntries(q.get('set').split(',').map((kv) => { const [k, v] = kv.split(':'); return [k, +v]; })); face.snap(EXPRESSIONS[q.get('set')] ? q.get('set') : mix); }
console.log('face meshes', face && face.meshes.map((m) => m.name).join(','));
const head = root.getObjectByName('Bip01_Head');
const hp = head.getWorldPosition(new THREE.Vector3());
const view = q.get('view') || 'front';
const half = +(q.get('half') || 0.13);
const cy = q.has('cy') ? +q.get('cy') : hp.y + +(q.get('dy') || 0.05);
let camera;
if (view === 'front' || view === 'side') {
  const a = innerWidth / innerHeight;
  camera = new THREE.OrthographicCamera(-half * a, half * a, half, -half, 0.01, 10);
  if (view === 'front') camera.position.set(0, cy, 2); else camera.position.set(2, cy, 0);
  camera.lookAt(view === 'front' ? 0 : 0, cy, 0);
} else {
  camera = new THREE.PerspectiveCamera(22, innerWidth / innerHeight, 0.01, 10);
  camera.position.set(0.35, cy + 0.03, 0.75); camera.lookAt(0, cy, hp.z + 0.05);
}
window.__lab = { THREE, root, scene, camera, renderer, hp, cy, half, render: () => renderer.render(scene, camera) };
if (q.has('grid')) {
  const g = document.getElementById('g'); g.width = innerWidth; g.height = innerHeight; const x = g.getContext('2d');
  x.strokeStyle = 'rgba(0,255,255,0.35)'; x.fillStyle = '#0ff'; x.font = '11px monospace';
  // a line every centimetre, labelled every two, in world units of the front or side view
  const a = innerWidth / innerHeight, ppm = innerHeight / (2 * half);
  for (let m = -0.3; m <= 0.3001; m += 0.01) {
    const px = innerWidth / 2 + m * ppm, py = innerHeight / 2 - m * ppm;
    x.globalAlpha = Math.round(m * 100) % 2 ? 0.25 : 0.7;
    x.beginPath(); x.moveTo(px, 0); x.lineTo(px, innerHeight); x.stroke();
    x.beginPath(); x.moveTo(0, py); x.lineTo(innerWidth, py); x.stroke();
    if (!(Math.round(m * 100) % 2)) { x.fillText((m).toFixed(2), px + 2, 12); x.fillText((cy + m).toFixed(2), 2, py - 2); }
  }
}
if (q.has('wire')) root.traverse((o) => { if (o.isMesh && !/hair/i.test(o.name)) { const w = o.clone(); w.material = new THREE.MeshBasicMaterial({ color: 0x00ff66, wireframe: true, transparent: true, opacity: 0.5, depthTest: true }); w.renderOrder = 5; w.morphTargetInfluences = o.morphTargetInfluences; o.parent.add(w); } });
renderer.render(scene, camera);
window.__ready = true;
