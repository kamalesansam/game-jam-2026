import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLBCounted } from './assets.js';

// People come from public/characters: characters.json lists each person's file, height and where the clips live.
let list = null;
const files = new Map();
// bytes in and bytes expected over every person file asked for so far, for the loading screens ('bat:bytes')
const bytes = new Map();
function counted(name) {
  return (got, total) => {
    bytes.set(name, [got, total]);
    let g = 0, t = 0; for (const [a, b] of bytes.values()) { g += a; t += Math.max(a, b); }
    window.dispatchEvent(new CustomEvent('bat:bytes', { detail: { got: g, total: t } }));
  };
}
// Vercel serves GLBs brotli-compressed with no length, so the expected size comes from characters.json ("bytes")
const size = (name) => Object.values(list || {}).find((e) => e.file === name)?.bytes || 0;
const file = (name) => {
  if (!files.has(name)) { const count = counted(name), want = size(name); files.set(name, loadGLBCounted(`/characters/${name}`, (got, total) => count(got, total || want))); }
  return files.get(name);
};
const cast = async () => (list ||= await (await fetch('/characters/characters.json')).json());

// Start fetching everyone a level needs, all at once, before the level asks for them one by one.
// Only these files are fetched: a level page never pulls people it does not use.
export async function preloadPeople(ids) {
  await cast();
  for (const id of ids) {
    const e = list[id]; if (!e) continue;
    file(e.file).catch(() => {});
    if (e.clips && e.clips !== e.file) file(e.clips).catch(() => {});
  }
}

export async function loadPerson(id, tint = null) {
  await cast();
  if (!list[id]) id = list.sam ? 'sam' : 'temp';
  const entry = list[id];
  const gltf = await file(entry.file);
  const clipsFrom = entry.clips && entry.clips !== entry.file ? await file(entry.clips) : gltf;
  const model = SkeletonUtils.clone(gltf.scene);
  model.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = true; m.frustumCulled = false;
    m.material = m.material.clone();
    m.material.envMapIntensity = 0.5;
    if (tint) m.material.color.multiply(new THREE.Color(tint));
  });
  const clips = {};
  for (const c of clipsFrom.animations) clips[c.name] = c;
  return { id, model, clips, height: entry.height || 1.75 };
}
