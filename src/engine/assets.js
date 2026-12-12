import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
const models = new Map();

export const loadGLB = (url) => gltfLoader.loadAsync(url);

// A GLB fetched by hand so its bytes can be counted as they arrive (the level loading screens show them),
// then parsed exactly as loadGLB would. onBytes(got, total) is called as each chunk lands; total is 0 if unknown.
export async function loadGLBCounted(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  onBytes?.(0, total);
  const reader = res.body.getReader(), chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onBytes?.(got, total);
  }
  const buf = new Uint8Array(got);
  let at = 0; for (const c of chunks) { buf.set(c, at); at += c.length; }
  return gltfLoader.parseAsync(buf.buffer, url.slice(0, url.lastIndexOf('/') + 1));
}

export async function loadModels(names, onProgress) {
  let done = 0;
  await Promise.all(names.map(async (name) => {
    if (!models.has(name)) {
      const gltf = await gltfLoader.loadAsync(`/models/${name}.glb`);
      gltf.scene.updateMatrixWorld(true);
      models.set(name, gltf.scene);
    }
    done += 1;
    if (onProgress) onProgress(done, names.length);
  }));
}

function shadows(o) {
  o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return o;
}

// Wrap a clone so its origin sits at the bottom centre of its bounds, then scale it to a real size in metres.
function wrap(inner, opt) {
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  let s = opt.scale || 1;
  if (opt.width) s = opt.width / size.x;
  else if (opt.height) s = opt.height / size.y;
  else if (opt.depth) s = opt.depth / size.z;
  else if (opt.longest) s = opt.longest / Math.max(size.x, size.y, size.z);
  inner.position.x -= c.x;
  inner.position.z -= c.z;
  inner.position.y -= opt.hang ? box.max.y : box.min.y; // hang: origin at the top, for things on chains
  const g = new THREE.Group();
  g.add(inner);
  g.scale.setScalar(s);
  g.userData.size = size.multiplyScalar(s);
  return shadows(g);
}

// A whole model. opt: width | height | depth | longest (metres), scale, hang.
export function prop(name, opt = {}) {
  const src = models.get(name);
  if (!src) throw new Error(`model not loaded: ${name}`);
  const g = wrap(src.clone(true), opt);
  g.name = name;
  return g;
}

// One named node out of a pack, with its world transform kept.
export function part(name, match, opt = {}) {
  const src = models.get(name);
  let found = null;
  src.traverse((o) => { if (!found && o.name && (match instanceof RegExp ? match.test(o.name) : o.name === match)) found = o; });
  if (!found) throw new Error(`no node ${match} in ${name}`);
  const inner = found.clone(true);
  found.matrixWorld.decompose(inner.position, inner.quaternion, inner.scale);
  const g = wrap(inner, opt);
  g.name = `${name}:${found.name}`;
  return g;
}

export function nodeNames(name) {
  const out = [];
  models.get(name).traverse((o) => { if (o.isMesh || o.children.some((c) => c.isMesh)) out.push(o.name); });
  return out;
}

export function tex(file, { repeat = [1, 1], srgb = false } = {}) {
  const t = texLoader.load(`/textures/${file}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A tiling PBR surface from three files: <base>_color, <base>_normal and either _arm or _rough.
export function surface(base, { repeat = [1, 1], arm = true, ...rest } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    map: tex(`${base}_color.jpg`, { repeat, srgb: true }),
    normalMap: tex(`${base}_normal.jpg`, { repeat }),
    ...rest,
  });
  if (arm) {
    const a = tex(`${base}_arm.jpg`, { repeat });
    m.aoMap = a; m.roughnessMap = a; m.metalnessMap = a;
  } else {
    m.roughnessMap = tex(`${base}_rough.jpg`, { repeat });
  }
  return m;
}

// maxLight: a ceiling on how bright any one point of the panorama may be. A bare lamp or a sign would otherwise
// tint every flat metal face that happens to look its way.
export async function loadEnv(renderer, url, maxLight = 3) {
  const hdr = await new RGBELoader().setDataType(THREE.FloatType).loadAsync(url);
  const d = hdr.image.data;
  for (let i = 0; i < d.length; i++) if (d[i] > maxLight) d[i] = maxLight;
  hdr.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose();
  pmrem.dispose();
  return env;
}
