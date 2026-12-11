import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const mats = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) {
    mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, flatShading: true, ...opts }));
  }
  return mats.get(key);
}

function finish(mesh, x, y, z, parent) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (parent) parent.add(mesh);
  return mesh;
}

export function box(parent, w, h, d, material, x = 0, y = 0, z = 0) {
  return finish(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material), x, y, z, parent);
}
export function cyl(parent, rTop, rBot, h, material, x = 0, y = 0, z = 0, seg = 10) {
  return finish(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material), x, y, z, parent);
}
export function ball(parent, r, material, x = 0, y = 0, z = 0, seg = 10) {
  return finish(new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), material), x, y, z, parent);
}
export function capsule(parent, r, len, material, x = 0, y = 0, z = 0) {
  return finish(new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 8), material), x, y, z, parent);
}

export function countTriangles(root) {
  let n = 0;
  root.traverse((o) => {
    if (o.isMesh) {
      const g = o.geometry;
      n += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    }
  });
  return Math.round(n);
}

// A wall drawn only from the inside, so an outside camera sees into the room.
export function wallPlane(parent, w, h, material, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Merge every mesh under `root` into a few meshes, one per kind of surface.
// Colour moves into vertex colours, so draw calls no longer grow with the prop count.
export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const key = [m.type, m.roughness, m.metalness, m.emissive ? m.emissive.getHex() : 0, m.emissiveIntensity,
      m.transparent, m.opacity, m.side, o.castShadow, o.receiveShadow].join('|');
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = m.color.r; col[i * 3 + 1] = m.color.g; col[i * 3 + 2] = m.color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    if (!buckets.has(key)) buckets.set(key, { geos: [], src: o });
    buckets.get(key).geos.push(g);
  });
  const out = new THREE.Group();
  out.name = root.name;
  for (const { geos, src } of buckets.values()) {
    const material = src.material.clone();
    material.color.set(0xffffff);
    material.vertexColors = true;
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), material);
    mesh.castShadow = src.castShadow;
    mesh.receiveShadow = src.receiveShadow;
    out.add(mesh);
    geos.forEach((g) => g.dispose());
  }
  out.position.copy(root.position);
  out.quaternion.copy(root.quaternion);
  out.scale.copy(root.scale);
  return out;
}
