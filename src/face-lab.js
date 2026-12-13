import * as THREE from 'three';
import { loadGLB } from './engine/assets.js';
import { addFace, landmarks, FIX } from './engine/face.js';
import { loadPerson } from './engine/people.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// A bench for the face shapes (src/engine/face.js): one character's head, lit evenly, front and three quarter views.
// ?c=grace  ?game  ?view=front|three|side  ?grid  ?set=scream  ?set=jaw:1,worry:0.5  ?noface (the model as it is, no face built)
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x303030);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(0.6, 1.2, 1.5); scene.add(key);
// ?game loads the person as the levels do (src/engine/people.js: their shading, and Tanu's painted look)
const root = q.has('game') ? (await loadPerson(q.get('c') || 'grace')).model : (await loadGLB(`/characters/${q.get('c') || 'grace'}.glb`)).scene;
scene.add(root);
root.updateMatrixWorld(true);
// ?set=scream (one of the character's own looks) or ?set=jaw:1,worry:0.5 (a mix of pushes to try). On the two leads a
// mix is held to what a sealed face may do (SEALED in face.js): the bench shows only what the game can show.
const setQ = q.get('set') || '';
const mix = setQ.includes(':') ? Object.fromEntries(setQ.split(',').map((kv) => { const [k, v] = kv.split(':'); return [k, +v]; })) : null;
const id = q.get('c') || 'grace';
// ?noface leaves the model exactly as loaded: a picture of it must match the face at rest, pixel for pixel
const face = q.has('noface') ? null : addFace(root, id, mix ? { looks: { lab: mix } } : {});
const marks = face ? face.landmarks : landmarks(root, FIX[id] || {});
if (face && setQ) face.snap(mix ? 'lab' : setQ);
console.log('face meshes', face && face.meshes.map((m) => m.name).join(','));
const head = root.getObjectByName('Bip01_Head');
const hp = head.getWorldPosition(new THREE.Vector3());
const view = q.get('view') || 'front';
const half = +(q.get('half') || 0.13);
// ?at=eyes or ?at=mouth centres the view there; ?cy= a height in metres; otherwise a little above the head bone
const cy = q.get('at') === 'eyes' ? marks.eyeY : q.get('at') === 'mouth' ? marks.seamY : q.get('at') === 'face' ? (marks.eyeY + marks.seamY) / 2 : q.has('cy') ? +q.get('cy') : hp.y + +(q.get('dy') || 0.05);
let camera;
if (view === 'front' || view === 'side') {
  const a = innerWidth / innerHeight;
  camera = new THREE.OrthographicCamera(-half * a, half * a, half, -half, 0.01, 10);
  const cx = +(q.get('cx') || 0);   // ?cx= moves the front view sideways (metres), to look at one eye
  if (view === 'front') camera.position.set(cx, cy, 2); else camera.position.set(2, cy, 0);
  camera.lookAt(view === 'front' ? cx : 0, cy, 0);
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
if (q.has('marks') && view === 'front') {
  // where the face code thinks the features are: eyes and lid edges (yellow), lips and seam (red), corners (magenta), brows (green)
  const g = document.getElementById('g'); if (!q.has('grid')) { g.width = innerWidth; g.height = innerHeight; } const x = g.getContext('2d');
  const ppm = innerHeight / (2 * half), L = marks; console.log('landmarks', JSON.stringify({ eyeL: L.eyeL.toArray(), eyeR: L.eyeR.toArray(), bInL: L.bInL.toArray(), bOutL: L.bOutL.toArray(), s: L.s, seamY: L.seamY, cL: L.cL.toArray() }));
  const P = (v) => [innerWidth / 2 + v.x * ppm, innerHeight / 2 - (v.y - cy) * ppm];
  const dot = (v, c) => { const [a, b] = P(v); x.fillStyle = c; x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); };
  const line = (x0, x1, y, c) => { x.strokeStyle = c; x.beginPath(); x.moveTo(innerWidth / 2 + x0 * ppm, innerHeight / 2 - (y - cy) * ppm); x.lineTo(innerWidth / 2 + x1 * ppm, innerHeight / 2 - (y - cy) * ppm); x.stroke(); };
  for (const e of [L.eyeL, L.eyeR]) { dot(e, '#ff0'); line(e.x - L.s * 0.25, e.x + L.s * 0.25, e.y + L.lid, '#ff0'); line(e.x - L.s * 0.25, e.x + L.s * 0.25, e.y - L.lid, '#ff0'); }
  dot(L.up, '#f00'); if (L.low) dot(L.low, '#f00'); dot(L.cL, '#f0f'); dot(L.cR, '#f0f'); line(L.cR.x, L.cL.x, L.seamY, '#f00');
  for (const b of [L.bInL, L.bInR, L.bOutL, L.bOutR]) dot(b, '#0f0');
  line(L.mouth.x - L.s * 0.3, L.mouth.x + L.s * 0.3, L.chinY, '#0ff');
}
if (q.has('wire')) root.traverse((o) => { if (o.isMesh && !/hair/i.test(o.name)) { const w = o.clone(); w.material = new THREE.MeshBasicMaterial({ color: 0x00ff66, wireframe: true, transparent: true, opacity: 0.5, depthTest: true }); w.renderOrder = 5; w.morphTargetInfluences = o.morphTargetInfluences; o.parent.add(w); } });
renderer.render(scene, camera);
window.__ready = true;
