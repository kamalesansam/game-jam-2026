import * as THREE from 'three';

// Character animation through ozz-animation (the C++ skeletal animation library), compiled to WebAssembly by
// tools/ozz/build.sh. ozz samples each clip and blends them; three.js skins the pose it returns.
// If the compiled module is not in the repo (it is built once, on a machine with Emscripten), the game falls back
// to three.js's own animation mixer, which does the same job.
const found = import.meta.glob('./ozz/ozz_anim.mjs');
let mod = null, tried = false;

export async function initOzz() {
  if (tried) return mod;
  tried = true;
  const load = found['./ozz/ozz_anim.mjs'];
  if (!load) return null;
  try { mod = await (await load()).default(); } catch (e) { console.warn('ozz-animation did not load, using the three.js mixer', e); mod = null; }
  return mod;
}
export const ozzReady = () => !!mod;

const RATE = 30;   // poses a second handed to ozz, which then drops the ones that add nothing

// Build an ozz rig for a rigged model and its clips. Returns null if ozz is not loaded or rejects the skeleton.
export function makeRig(model, clips) {
  if (!mod) return null;
  const bones = [];
  model.traverse((o) => { if (o.isBone) bones.push(o); });
  const n = bones.length;
  if (!n) return null;
  const index = new Map(bones.map((b, i) => [b, i]));
  const byName = new Map();
  for (const [i, b] of bones.entries()) { byName.set(b.name, i); byName.set(b.uuid, i); }
  const F = Float32Array.BYTES_PER_ELEMENT;
  const alloc = (count) => mod._malloc(count * F);
  const rest = new Float32Array(n * 10), parents = new Int32Array(n);
  for (const [i, b] of bones.entries()) {
    parents[i] = index.has(b.parent) ? index.get(b.parent) : -1;
    rest.set([b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.scale.x, b.scale.y, b.scale.z], i * 10);
  }
  const pParents = alloc(n), pRest = alloc(n * 10);
  mod.HEAP32.set(parents, pParents / 4); mod.HEAPF32.set(rest, pRest / F);
  const id = mod._ozz_rig_create(n, pParents, pRest);
  mod._free(pParents); mod._free(pRest);
  if (id < 0) return null;

  const ids = {}, durations = {};
  for (const [name, clip] of Object.entries(clips)) {
    if (!clip) continue;
    // turn the clip's tracks into whole poses, `RATE` a second, starting from the rest pose
    const frames = Math.max(2, Math.ceil(clip.duration * RATE) + 1);
    const keys = new Float32Array(frames * n * 10);
    const tracks = [];
    for (const track of clip.tracks) {
      const parsed = THREE.PropertyBinding.parseTrackName(track.name);
      const bone = byName.get(parsed.nodeName);
      const off = { position: 0, quaternion: 3, scale: 7 }[parsed.propertyName];
      if (bone === undefined || off === undefined) continue;
      tracks.push({ bone, off, size: off === 3 ? 4 : 3, interpolant: track.createInterpolant() });
    }
    for (let f = 0; f < frames; f++) {
      const t = clip.duration * f / (frames - 1), base = f * n * 10;
      keys.set(rest, base);
      for (const tr of tracks) { const v = tr.interpolant.evaluate(t); for (let k = 0; k < tr.size; k++) keys[base + tr.bone * 10 + tr.off + k] = v[k]; }
    }
    const pKeys = alloc(keys.length);
    mod.HEAPF32.set(keys, pKeys / F);
    const c = mod._ozz_rig_add_clip(id, clip.duration, frames, pKeys);
    mod._free(pKeys);
    if (c >= 0) { ids[name] = c; durations[name] = clip.duration; }
  }

  const MAX = 6;
  const pClips = mod._malloc(MAX * 4), pRatios = alloc(MAX), pWeights = alloc(MAX), pOut = alloc(n * 10);
  return {
    has: (name) => ids[name] !== undefined,
    duration: (name) => durations[name] || 1,
    // layers: [[clip name, ratio 0..1, weight], ...]. Poses the model's bones.
    pose(layers) {
      let count = 0;
      for (const [name, ratio, weight] of layers) {
        if (ids[name] === undefined || !(weight > 0.001) || count >= MAX) continue;
        mod.HEAP32[pClips / 4 + count] = ids[name]; mod.HEAPF32[pRatios / F + count] = ratio; mod.HEAPF32[pWeights / F + count] = weight;
        count += 1;
      }
      if (!mod._ozz_rig_pose(id, count, pClips, pRatios, pWeights, pOut)) return false;
      const out = mod.HEAPF32, o0 = pOut / F;   // read the view each time: it moves if the module's memory grows
      for (let i = 0; i < n; i++) {
        const o = o0 + i * 10, b = bones[i];
        b.position.set(out[o], out[o + 1], out[o + 2]);
        b.quaternion.set(out[o + 3], out[o + 4], out[o + 5], out[o + 6]);
        b.scale.set(out[o + 7], out[o + 8], out[o + 9]);
      }
      return true;
    },
  };
}
