import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLB } from './assets.js';
import { keepBind } from './natural.js';

// People come from public/characters: characters.json lists each person's file, height and where the clips live.
let list = null;
const files = new Map();
const file = (name) => { if (!files.has(name)) files.set(name, loadGLB(`/outro/characters/${name}`)); return files.get(name); };

export async function loadPerson(id, tint = null) {
  list ||= await (await fetch('/outro/characters/characters.json')).json();
  if (!list[id]) id = list.sam ? 'sam' : 'temp';
  const entry = list[id];
  const gltf = await file(entry.file);
  const clipsFrom = entry.clips && entry.clips !== entry.file ? await file(entry.clips) : gltf;
  const model = SkeletonUtils.clone(gltf.scene);
  keepBind(model);                       // before any clip poses it: the relaxed hands are built from the bind pose
  model.userData.natural = !!entry.natural;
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
