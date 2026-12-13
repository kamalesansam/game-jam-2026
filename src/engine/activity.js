import * as THREE from 'three';
import { loadModels, prop, part } from './assets.js';

// What each person is doing when the leads walk in: their own job, from motion capture (tools/mocap/cmu_clip.py puts
// the clip in their GLB), with the thing in their hands. Until 13 Dec everyone looped the reach clip slowly, one hand
// going up and down. A level asks for a person's activity with activityOf(id) and gives them its props with
// holdProps(actor, id); the props show only while the activity is playing (not on a walk to the door).
//
// clip: the clip in the person's GLB. pace: its playback rate.
// props: kind 'hand' sits in one hand's grip (the hook the fingers make when the clip closes them);
//        kind 'bar' runs from one hand's grip to the other's, every frame (a barbell held in both hands).
//   how: 'knife' the handle across the fist, the blade out past the index finger, edge down;
//        'mug'   the fist round the mug's body, its rim towards the thumb;
//        'pad'   lying on the open palm, its face to the eyes.
export const ACTIVITY = {
  grace: { clip: 'slice', pace: 1, props: [{ kind: 'hand', hand: 'R', how: 'knife', model: 'utensils', node: 'Object_20', longest: 0.3 }],   // a chef's knife, slicing
    // on the island in front of her (its top is 0.92 m): a board, and a croissant on it, under where her blade comes
    // down (measured from the clip: 1 to 6 cm over the croissant, x 0 to 0.29, z 0.33 to 0.39). Her frame: x to her left, z ahead.
    set: [{ model: 'utensils', node: 'Object_6', longest: 0.42, at: [0.12, 0.92, 0.42] }, { model: 'croissant', longest: 0.14, at: [0.17, 'board', 0.37], turn: 0.4 }] },
  // Joel benches, as in teammate t4nu's gym (branch tx4nu-dev, src/levels/gym3.js): on his back on the bench in the power
  // rack, pressing a loaded bar off its hooks, his arms and legs set on the bar and the floor every frame (benchPress below)
  joel: { kind: 'bench', bench: 'power_rack', rack: true, at: null, bar: { model: 'barbell', longest: 2.2 } },
  frank: { clip: 'sip', pace: 1, props: [{ kind: 'hand', hand: 'R', how: 'mug', model: 'utensils', node: 'Object_56', height: 0.095 }] },   // a coffee at the booth
  // her notes in her hand: one legal pad out of the pack (it lays out several pads and loose sheets; region: x0, x1, z0, z1 in the
  // pack's own metres, the yellow pad at top left), so it reads as a notepad and not a handful of scraps
  claire: { clip: 'notes', pace: 1, props: [{ kind: 'hand', hand: 'L', how: 'pad', model: 'office_notepads', region: [0.03, 0.27, -0.335, -0.015], longest: 0.21 }] },
};

export const activityOf = (id) => ACTIVITY[id] || null;

const V = () => new THREE.Vector3();
const bonesOf = (model) => {
  let sk = null;
  model.traverse((m) => { if (!sk && m.isSkinnedMesh) sk = m.skeleton; });
  return sk;
};
const find = (sk, name) => {
  const want = name.replace(/ /g, '_');
  const i = sk.bones.findIndex((b) => b.name === want || b.name === name);
  return i < 0 ? null : i;
};

// one hand's grip, in that hand bone's own frame at rest: where the hook of the closed fingers is, and which ways are
// along the fingers (f), from the little finger to the index (k) and out of the palm (n). Lengths in the bone's units.
function hand(sk, side) {
  const H = find(sk, `Bip01 ${side} Hand`);
  if (H === null) return null;
  const inv = sk.boneInverses[H];
  const at = (name) => { const i = find(sk, name); return i === null ? null : V().setFromMatrixPosition(inv.clone().multiply(sk.boneInverses[i].clone().invert())); };
  const F2 = at(`Bip01 ${side} Finger2`), F21 = at(`Bip01 ${side} Finger21`), F1 = at(`Bip01 ${side} Finger1`), F4 = at(`Bip01 ${side} Finger4`), T = at(`Bip01 ${side} Finger01`);
  if (!F2 || !F21 || !F1 || !F4 || !T) return null;
  const f = F2.clone().normalize();
  const k = F1.clone().sub(F4); k.addScaledVector(f, -k.dot(f)).normalize();
  const n = V().crossVectors(f, k).normalize();
  if (T.dot(n) < 0) n.negate();
  const Lf = F21.distanceTo(F2);   // the middle finger's first bone
  const grip = F2.clone().addScaledVector(f, 0.03 * Lf).addScaledVector(n, 0.85 * Lf).addScaledVector(k, -0.12 * Lf);
  return { bone: sk.bones[H], f, k, n, Lf, grip, palm: F2.clone().multiplyScalar(0.55) };
}

// a frame from two directions: x along a, y along b made square to a
const basis = (a, b) => {
  const x = a.clone().normalize(), y = b.clone().addScaledVector(x, -b.dot(x)).normalize(), z = V().crossVectors(x, y);
  return new THREE.Matrix4().makeBasis(x, y, z);
};

// a geometry with plain float attributes: the packs are quantized (16-bit, normalized), and a normalized attribute
// moved into metres would be clamped back to -1..1
function floats(g) {
  for (const [name, at] of Object.entries(g.attributes)) {
    if (at.array instanceof Float32Array && !at.normalized) continue;
    const arr = new Float32Array(at.count * at.itemSize);
    for (let i = 0; i < at.count; i++) for (let c = 0; c < at.itemSize; c++) arr[i * at.itemSize + c] = at.getComponent(i, c);
    g.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
  }
  return g;
}

// A loaded barbell from the barbell pack, which holds an empty bar and its plates laid out in a row beside it: the
// plates (each a slice of the pack's plate meshes along the row) go two a side on the sleeves, biggest inside.
// a geometry of some of a geometry's triangles (it has none of its own index: one vertex per corner)
function trisOf(g, list) {
  const out = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(g.attributes)) {
    const arr = new Float32Array(list.length * 3 * at.itemSize);
    list.forEach((t, i) => { for (let v = 0; v < 3; v++) for (let c = 0; c < at.itemSize; c++) arr[(i * 3 + v) * at.itemSize + c] = at.getComponent(3 * t + v, c); });
    out.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
  }
  return out;
}
// the pack's spring collar, in metres for a bar `longest` long: its ring's middle at the origin, its bore along X, its
// handles hanging down -Y. Made bigger so its ring closes round the bar's sleeve.
let CLIP = null;
const CLIP_FIT = 1.45;

function loadedBar(longest) {
  const src = prop('barbell');
  src.updateMatrixWorld(true);
  const meshes = [];
  src.traverse((m) => { if (m.isMesh) meshes.push(m); });
  const boxOf = (m) => new THREE.Box3().setFromObject(m);
  const len = (m) => { const z = boxOf(m).getSize(V()); return Math.max(z.x, z.y, z.z); };
  const bar = meshes.reduce((a, b) => (len(b) > len(a) ? b : a));
  const bb = boxOf(bar), bs = bb.getSize(V()), along = bs.x >= bs.y && bs.x >= bs.z ? 'x' : bs.z >= bs.y ? 'z' : 'y';
  const ax = { x: 0, y: 1, z: 2 }[along], centre = bb.getCenter(V()), L = bs[along];
  {   // the bar mesh also holds a collar clip off to one side, by one end (at 0.91 to 0.93 of the bar's length): the
    // bar's axis is where the middle of the vertices lie across, among those along its first 85 per cent only
    const g = bar.geometry, p = g.attributes.position, w = V(), xs = [[], [], []], lo = bb.min.getComponent(ax);
    for (let i = 0; i < p.count; i += 3) {
      w.fromBufferAttribute(p, i).applyMatrix4(bar.matrixWorld);
      if (w.getComponent(ax) - lo > 0.85 * L) continue;
      for (let c = 0; c < 3; c++) xs[c].push(w.getComponent(c));
    }
    for (let c = 0; c < 3; c++) if (c !== ax) { xs[c].sort((a, b) => a - b); centre.setComponent(c, (xs[c][0] + xs[c][xs[c].length - 1]) / 2); }
  }
  // the bar and that clip apart: a triangle with a corner far from the bar's axis is the clip's
  const all = floats(bar.geometry.index ? bar.geometry.toNonIndexed() : bar.geometry.clone());
  all.applyMatrix4(bar.matrixWorld);
  const near = [], far = [];
  {
    const p = all.attributes.position, w = V();
    for (let t = 0; t < p.count / 3; t++) {
      let out = false;
      for (let j = 0; j < 3; j++) { w.fromBufferAttribute(p, 3 * t + j).sub(centre); w.setComponent(ax, 0); if (w.length() > L * 0.03) out = true; }
      (out ? far : near).push(t);
    }
  }
  const unitsToM = longest / L;
  const out = new THREE.Group(), outL = new THREE.Group();
  const barGeo = trisOf(all, near); barGeo.translate(-centre.x, -centre.y, -centre.z);
  out.add(new THREE.Mesh(barGeo, bar.material));
  // the clip's ring (measured in the pack: its middle sits 0.007 and 0.139 bar-lengths off the bar's axis, across)
  let clipGeo = null, clipThick = 0;
  if (far.length && along === 'x') {
    clipGeo = trisOf(all, far); clipGeo.computeBoundingBox();
    const bx = clipGeo.boundingBox;
    clipGeo.translate(-(bx.min.x + bx.max.x) / 2, -(centre.y + 0.00707 * L), -(centre.z + 0.13917 * L));
    clipThick = (bx.max.x - bx.min.x) * CLIP_FIT;
    if (!CLIP) { const m = clipGeo.clone(); m.scale(unitsToM * CLIP_FIT, unitsToM * CLIP_FIT, unitsToM * CLIP_FIT); CLIP = { geo: m, mat: bar.material, thick: clipThick * unitsToM }; }
  }
  // every plate: the pack's plates stand in one row along the bar's axis, each in several meshes (rim, faces, hub:
  // one material each). Every triangle covers a stretch of the row; stretches that overlap are one plate.
  const tris = [];
  for (const m of meshes) {
    if (m === bar) continue;
    const g = floats(m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
    g.applyMatrix4(m.matrixWorld);
    const pos = g.attributes.position;
    for (let t = 0; t < pos.count / 3; t++) {
      const a = pos.getComponent(3 * t, ax), b = pos.getComponent(3 * t + 1, ax), c = pos.getComponent(3 * t + 2, ax);
      tris.push({ g, m, t, lo: Math.min(a, b, c), hi: Math.max(a, b, c) });
    }
  }
  tris.sort((x, y) => x.lo - y.lo);
  const rows = []; let row = null;
  for (const tr of tris) {
    if (!row || tr.lo > row.hi + L * 0.002) rows.push(row = { lo: tr.lo, hi: tr.hi, tris: [] });
    row.hi = Math.max(row.hi, tr.hi); row.tris.push(tr);
  }
  const plates = rows.map((r) => {
    const parts = [], box = new THREE.Box3();
    for (const m of new Set(r.tris.map((x) => x.m))) {
      const mine = r.tris.filter((x) => x.m === m), geo = trisOf(mine[0].g, mine.map((x) => x.t));
      geo.computeBoundingBox(); box.union(geo.boundingBox);
      parts.push({ geo, mat: m.material });
    }
    return { parts, box };
  });
  for (const pl of plates) {
    const size = pl.box.getSize(V());
    pl.across = Math.max(...[0, 1, 2].filter((i) => i !== ax).map((i) => size.getComponent(i)));
    pl.thick = size.getComponent(ax);
    pl.centre = pl.box.getCenter(V());
  }
  for (let i = plates.length - 1; i >= 0; i--) if (plates[i].across < L * 0.06 || plates[i].thick > plates[i].across * 0.35) plates.splice(i, 1);   // a collar or a clip
  plates.sort((x, y) => y.across - x.across);
  const unit = V().setComponent(ax, 1);
  // the pack's plates are small for its bar: the biggest is made a full 45 cm plate (on a 2.2 m bar), the next
  // keeps its size against it. The sleeves start 0.3 of the bar's length out from the middle each side.
  // The plates on +X are their own group (`loose`), so they can creep out along the sleeve and slide off its end.
  const k = plates.length ? (L * 0.45 / 2.2) / plates[0].across : 1;
  let outer = L * 0.3;
  for (const side of [-1, 1]) {
    let at = L * 0.3;
    for (const p of plates.slice(0, 2)) {
      const plate = new THREE.Group();
      for (const part of p.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.copy(p.centre).negate(); plate.add(m); }
      plate.scale.setScalar(k);
      plate.position.copy(unit).multiplyScalar(side * (at + p.thick * k / 2));
      (side > 0 ? outL : out).add(plate); at += p.thick * k + L * 0.003;
    }
    outer = at;
    if (side < 0 && clipGeo) {   // the -X end has its collar on, snug against the outer plate
      const c = new THREE.Mesh(clipGeo, bar.material); c.scale.setScalar(CLIP_FIT);
      c.position.copy(unit).multiplyScalar(-(at + clipThick / 2 + L * 0.002)); out.add(c);
    }
  }
  // its length along X, in metres
  const turned = (o) => {
    const t = new THREE.Group(); t.add(o);
    if (along === 'y') t.rotation.z = Math.PI / 2;
    if (along === 'z') t.rotation.y = Math.PI / 2;
    t.scale.setScalar(unitsToM);
    return t;
  };
  const holder = new THREE.Group();
  holder.add(turned(out));
  // the loose plates' group has its origin in the middle of their stack, so they can tip off the end as one
  const mid = (L * 0.3 + outer) / 2 * unitsToM, loose = new THREE.Group(), inner = turned(outL);
  inner.position.x = -mid; loose.add(inner); loose.position.x = mid; holder.add(loose);
  holder.userData.loose = { group: loose, mid, outer: outer * unitsToM, radius: 0.225 };
  return holder;
}
// the pack's spring collar, as a thing of its own (the one that fell off the bar): its ring's middle at its origin
export function springCollar() {
  if (!CLIP) loadedBar(2.2);
  if (!CLIP) return null;
  const g = new THREE.Group(), m = new THREE.Mesh(CLIP.geo, CLIP.mat);
  m.castShadow = true; m.receiveShadow = true; g.add(m);
  g.userData.thick = CLIP.thick;
  return g;
}

// the prop's mesh re-centred so its own axes are: X its length, Y its height (up out of the hand), origin where the hand
// holds it. Box sizes are in metres.
// one piece of a pack laid out flat: the triangles whose middles lie in region [x0, x1, z0, z1] (the pack's own metres),
// scaled so its longest side is `longest`
function regionOf(model, [x0, x1, z0, z1], longest) {
  const src = prop(model); src.updateMatrixWorld(true);
  const out = new THREE.Group(), c = V();
  src.traverse((m) => {
    if (!m.isMesh) return;
    const g = floats(m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()); g.applyMatrix4(m.matrixWorld);
    const p = g.attributes.position, keep = [];
    for (let t = 0; t < p.count / 3; t++) {
      c.set(0, 0, 0); for (let j = 0; j < 3; j++) c.add(V().fromBufferAttribute(p, 3 * t + j)); c.multiplyScalar(1 / 3);
      if (c.x >= x0 && c.x <= x1 && c.z >= z0 && c.z <= z1) keep.push(t);
    }
    if (keep.length) out.add(new THREE.Mesh(trisOf(g, keep), m.material));
  });
  const size = new THREE.Box3().setFromObject(out).getSize(V());
  out.scale.setScalar(longest / Math.max(size.x, size.y, size.z, 1e-6));
  return out;
}

function shape(p) {
  if (p.kind === 'bar') { const b = loadedBar(p.longest); b.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return b; }
  const g = p.region ? regionOf(p.model, p.region, p.longest) : p.node ? part(p.model, p.node, { longest: p.longest, height: p.height }) : prop(p.model, { longest: p.longest, height: p.height });
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g), size = box.getSize(V()), c = box.getCenter(V());
  const holder = new THREE.Group();
  holder.add(g);
  const long = size.x >= size.y && size.x >= size.z ? 'x' : size.z >= size.y ? 'z' : 'y';
  if (p.how === 'knife') {
    // the knife lies flat in the pack, its length along X with the handle at -X, its edge towards +Z: the fist's middle
    // (a little over a quarter of the way along, just behind the bolster) goes to the origin, and the edge turns to -Y
    g.position.sub(V(box.min.x + size.x * 0.27, c.y, c.z));
    const turn = new THREE.Group(); turn.add(g); turn.rotation.x = Math.PI / 2; holder.add(turn);
  } else if (p.how === 'mug') {
    g.position.sub(c);   // the fist closes round the middle of the mug's body
  } else if (p.how === 'pad') {
    g.position.sub(V(c.x, box.min.y, c.z));   // the pad lies on the palm: its underside at the origin
  } else {   // a bar: its middle at the origin, its length along X
    g.position.sub(c);
    if (long === 'y') { const t = new THREE.Group(); t.add(g); t.rotation.z = Math.PI / 2; holder.add(t); }
    if (long === 'z') { const t = new THREE.Group(); t.add(g); t.rotation.y = Math.PI / 2; holder.add(t); }
  }
  holder.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return holder;
}

// put a prop in a hand: its frame in the hand bone's own frame
function inHand(h, p, item) {
  let M;
  if (p.how === 'knife') {
    // the handle runs across the fist and on past the index knuckle, tipped up along the fingers a little; the
    // blade's flat faces the palm, its edge away from the thumb
    const along = h.k.clone().multiplyScalar(0.85).addScaledVector(h.f, 0.5);
    M = basis(along, h.n.clone().negate().cross(along));   // y: the blade's back, x: its length
    M.setPosition(h.grip);
  } else if (p.how === 'mug') {
    M = basis(h.f, h.k);   // its rim towards the thumb's side, its handle along the fingers
    M.setPosition(h.grip.clone().addScaledVector(h.n, 0.035 / h.s).addScaledVector(h.f, -0.01 / h.s));
  } else {   // pad: flat on the palm, its long side along the fingers, its face out of the palm
    M = basis(h.f, h.n);
    M.setPosition(h.palm.clone().addScaledVector(h.n, 0.012 / h.s));
  }
  item.matrixAutoUpdate = false;
  item.userData.inHand = M;
}

// ------------------------------------------------------------ the bench press
// t4nu's bench (tx4nu-dev src/levels/gym3.js, layJoel): he is laid on his back on the bench and his arms and legs are
// placed with two-bone IK in world terms every frame, over whatever the idle clip did, so any Bip01 rig works. Here the
// bar is the barbell pack's, loaded, and it goes up off the hooks, down to his chest and back, set after set; he racks it
// between sets. Measures are in the bench's own frame (its anchor at the origin, X across, Z along it, its uprights at -Z).
const BENCH = {
  hooks: [0, 0.88, -0.73],     // the bar on the uprights (where the bench's own bar sits)
  top: [0, 1.1, -0.46],        // arms locked out, the bar over his shoulders (fitted to his own arms on the first frame)
  chest: [0, 0.71, -0.27],     // the bar touching his chest, a hand under his shoulders
  lie: [0.03, 0.59, 1.01],     // his root: on the pad (its top 0.47), his head under the hooks
  grip: 0.42,                  // each hand this far out from the bar's middle
  feet: [0.32, 0.09, 0.5],     // his feet flat on the floor either side of the bench, under his knees
  rack: 1.2, rep: [1.2, 1.0, 0.25], reps: 6, rest: 4.0,   // seconds: off the hooks, a rep (down, up, hold), back, rest
};
// The gym's power rack (weight_room_set): its own flat bench slid in between the uprights, its J-hooks brought down from
// squat height to where his arms reach, its safety arms free to move. Measured on the model (tools: a parts probe):
// the hooks' saddles hold the bar at 1.532 m, 0.295 m in front of the uprights; the arms' tops are at 0.646 m; the
// bench's pad is 0.447 m high and runs from 0.147 m in front of the uprights. In the rack's own frame, like BENCH's.
export const RACK = {
  hooks: [0, 0.98, -0.295], top: [0, 1.12, -0.05], chest: [0, 0.68, 0.15], lie: [0, 0.567, 1.44], grip: 0.42, feet: [0.32, 0.09, 0.93],
  rig: { hooks: 0.98 - 1.532, bench: -0.15, armTop: 0.646 },
};
ACTIVITY.joel.at = RACK;
const GC = { axis: 'z', sign: 1, twist: Math.PI, curl: 1, off: 0.11 };   // the grip, as t4nu tuned it for these rigs
const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const ease3 = (k) => k * k * (3 - 2 * k);

function aimBone(bone, child, target) {
  const bp = bone.getWorldPosition(V()), cp = child.getWorldPosition(V());
  const from = cp.sub(bp).normalize(), to = target.clone().sub(bp).normalize();
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
  const r = new THREE.Quaternion().setFromUnitVectors(from, to), pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(pq.clone().invert().multiply(r).multiply(pq));
  bone.updateMatrixWorld(true);
}
function ik(upper, lower, end, target, pole) {
  const s = upper.getWorldPosition(V()), e = lower.getWorldPosition(V()), h = end.getWorldPosition(V());
  const L1 = s.distanceTo(e), L2 = e.distanceTo(h);
  const d = target.clone().sub(s), dist = THREE.MathUtils.clamp(d.length(), 0.02, (L1 + L2) * 0.998), dir = d.normalize();
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), hgt = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  aimBone(upper, lower, s.clone().addScaledVector(dir, a).addScaledVector(p, hgt));
  aimBone(lower, end, s.clone().addScaledVector(dir, dist));
}

// where the bar is, in the bench's frame, t seconds into his sets
function barAt(t, out, B = BENCH) {
  const [d, u, h] = B.rep, rep = d + u + h, set = B.rack * 2 + rep * B.reps + B.rest;
  const lerp3 = (a, b, k) => out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
  const lifted = [B.hooks[0], B.hooks[1] + 0.06, B.hooks[2]];   // just clear of the hooks
  let x = ((t % set) + set) % set;
  if (x < B.rack) { const k = x / B.rack; return k < 0.3 ? lerp3(B.hooks, lifted, ease3(k / 0.3)) : lerp3(lifted, B.top, ease3((k - 0.3) / 0.7)); }   // off the hooks, out over his shoulders
  x -= B.rack;
  if (x < rep * B.reps) {
    const r = x % rep;
    if (r < d) return lerp3(B.top, B.chest, ease3(r / d));          // down under control
    if (r < d + u) return lerp3(B.chest, B.top, ease3((r - d) / u));  // pressed back up
    return lerp3(B.top, B.top, 0);
  }
  x -= rep * B.reps;
  if (x < B.rack) { const k = x / B.rack; return k < 0.7 ? lerp3(B.top, lifted, ease3(k / 0.7)) : lerp3(lifted, B.hooks, ease3((k - 0.7) / 0.3)); }   // back, and down onto the hooks
  return lerp3(B.hooks, B.hooks, 0);   // resting between sets, hands still on the bar
}

// The power rack's moving parts, split out of its one steel mesh once: every loose part (triangles joined through shared
// corners) whose box lies where the J-hooks or the safety arms are becomes part of a hooks mesh or an arms mesh, with
// the rack's own material. The hooks go down to R.hooks, the bench slides in; the arms move with rig.arms(dy).
function rigRack(rack, R) {
  if (rack.userData.rig) return rack.userData.rig;
  rack.updateMatrixWorld(true);
  const P = rack.getWorldPosition(V()), qi = rack.getWorldQuaternion(new THREE.Quaternion()).invert();
  const meshes = []; rack.traverse((m) => { if (m.isMesh) meshes.push(m); });
  const tri = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  const steel = meshes.reduce((a, b) => (tri(b) > tri(a) ? b : a));
  const w = V();
  const inFrame = (m, i) => w.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).sub(P).applyQuaternion(qi);
  const bench = meshes.find((m) => m !== steel && new THREE.Box3().setFromObject(m).max.y - P.y < 0.6);
  const g = steel.geometry, pos = g.attributes.position, n = pos.count, idx = g.index, I = (k) => (idx ? idx.getX(k) : k), T = tri(steel);
  // weld corners by place, then join triangles that share one
  const seen = new Map(), weld = new Int32Array(n), par = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos.getX(i) * 4000)},${Math.round(pos.getY(i) * 4000)},${Math.round(pos.getZ(i) * 4000)}`; if (!seen.has(k)) seen.set(k, i); weld[i] = seen.get(k); par[i] = i; }
  const root = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < T; t++) { const a = root(weld[I(3 * t)]); for (let j = 1; j < 3; j++) { const b = root(weld[I(3 * t + j)]); if (b !== a) par[b] = a; } }
  const boxes = new Map();
  for (let t = 0; t < T; t++) {
    const r = root(weld[I(3 * t)]);
    let b = boxes.get(r); if (!b) boxes.set(r, b = new THREE.Box3());
    for (let j = 0; j < 3; j++) b.expandByPoint(inFrame(steel, I(3 * t + j)));
  }
  const side = (b) => Math.min(Math.abs(b.min.x), Math.abs(b.max.x)) > 0.5 && Math.max(Math.abs(b.min.x), Math.abs(b.max.x)) < 0.65 && b.min.x * b.max.x > 0 && b.min.z > -0.46;
  const kind = (b) => (!side(b) ? 0 : b.min.y > 1.42 && b.max.y < 1.66 ? 1 : b.min.y > 0.43 && b.max.y < 0.78 && b.max.z < 0.3 ? 2 : 0);
  const lists = [[], [], []];
  for (let t = 0; t < T; t++) { const k = kind(boxes.get(root(weld[I(3 * t)]))); lists[k].push(I(3 * t), I(3 * t + 1), I(3 * t + 2)); }
  const geoOf = (list) => { const o = new THREE.BufferGeometry(); for (const [nm, at] of Object.entries(g.attributes)) o.setAttribute(nm, at); o.setIndex(list); o.boundingBox = g.boundingBox; o.boundingSphere = g.boundingSphere; return o; };
  const fixed = steel.geometry;
  steel.geometry = geoOf(lists[0]);
  const piece = (list) => {
    const m = new THREE.Mesh(geoOf(list), steel.material);
    m.position.copy(steel.position); m.quaternion.copy(steel.quaternion); m.scale.copy(steel.scale);
    m.castShadow = steel.castShadow; m.receiveShadow = steel.receiveShadow; steel.parent.add(m);
    return { m, at: m.position.clone() };
  };
  const hooks = piece(lists[1]), arms = piece(lists[2]);
  // a move in the rack's frame, in the moved mesh's parent's terms
  const toParent = (m, x, y, z) => V().set(x, y, z).applyQuaternion(qi.clone().invert()).applyMatrix3(new THREE.Matrix3().setFromMatrix4(m.parent.matrixWorld).invert());
  hooks.m.position.copy(hooks.at).add(toParent(hooks.m, 0, R.rig.hooks, 0));
  if (bench) bench.position.add(toParent(bench, 0, 0, R.rig.bench));
  const rig = {
    found: [lists[1].length / 3, lists[2].length / 3], fixed,
    arms(dy) { arms.m.position.copy(arms.at).add(toParent(arms.m, 0, dy, 0)); },
  };
  rack.userData.rig = rig;
  return rig;
}

async function benchPress(actor, a) {
  await loadModels([a.bar.model]);
  const L = actor.look, model = L && L.model;
  if (!model) return null;
  const g = (n) => model.getObjectByName(`Bip01_${n}`) || model.getObjectByName(`Bip01 ${n.replace(/_/g, ' ')}`);
  const bones = { head: g('Head') };
  for (const s of ['L', 'R']) bones[s] = { upper: g(`${s}_UpperArm`), fore: g(`${s}_Forearm`), hand: g(`${s}_Hand`), thigh: g(`${s}_Thigh`), calf: g(`${s}_Calf`), foot: g(`${s}_Foot`), fingers: [0, 1, 2, 3, 4].map((i) => [g(`${s}_Finger${i}`), g(`${s}_Finger${i}1`), g(`${s}_Finger${i}2`)]) };
  if (!(bones.L.upper && bones.L.hand && bones.R.thigh && bones.R.foot)) return null;
  const B = JSON.parse(JSON.stringify({ ...BENCH, ...(a.at || {}) }));   // his own copy: fitted to his arms below
  const bar = loadedBar(a.bar.longest), loose = bar.userData.loose;
  bar.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  let bench = null, parent = null, rig = null, armsDy = 0;
  actor.benchT = Math.random() * 20;   // seconds into his sets (each person starts somewhere else in them)
  const F = new THREE.Matrix4(), yaw = new THREE.Quaternion(), P = V(), at = V(), sc = V(), q = new THREE.Quaternion();
  const toWorld = (v, out = V()) => out.copy(v).applyMatrix4(F);
  const dirWorld = (x, y, z) => V().set(x, y, z).applyQuaternion(yaw);
  // the room's bench, found once it is in the scene: its own empty bar goes, the loaded one sits on its hooks
  const findBench = () => {
    if (bench) return bench;
    let top = actor.root; while (top.parent) top = top.parent;
    bench = top.getObjectByName(a.bench) || null;
    if (!bench) return null;
    bench.traverse((o) => { if (o.isMesh && /barbell/i.test(o.name)) o.visible = false; });
    if (a.rack) { rig = rigRack(bench, B); rig.arms(armsDy); }
    parent = bench.parent; parent.add(bar);
    return bench;
  };
  const frame = () => {
    bench.updateMatrixWorld(true);
    bench.matrixWorld.decompose(P, q, sc);
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); yaw.setFromAxisAngle(AXIS.y, e.y);
    F.compose(P, yaw, V().set(1, 1, 1));
  };
  const roll = new THREE.Quaternion();
  const place = (local, tilt = 0) => {   // the bar at a point of the bench's frame, along the bench's X, rolled by tilt
    toWorld(local, at);
    parent.updateMatrixWorld(true);
    bar.position.copy(at).applyMatrix4(new THREE.Matrix4().copy(parent.matrixWorld).invert());
    roll.setFromAxisAngle(AXIS.z, tilt);
    bar.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(yaw).multiply(roll));
    bar.updateMatrixWorld(true);
  };
  // the loose plates: on the sleeve, `out` metres further out than they belong; `drop` 0..1 off the end, down to the floor
  const M = new THREE.Matrix4(), wq = new THREE.Quaternion(), tip = new THREE.Quaternion();
  const plates = (out = 0, drop = 0) => {
    const gr = loose.group;
    gr.position.set(loose.mid + out, 0, 0); gr.quaternion.identity();
    if (drop <= 0) return;
    bar.updateMatrixWorld(true);
    const p = V().set(loose.mid + out, 0, 0).applyMatrix4(bar.matrixWorld);
    const floorY = P.y + loose.radius * 0.8;
    p.y = THREE.MathUtils.lerp(p.y, floorY, drop); p.addScaledVector(dirWorld(1, 0, 0), 0.15 * drop);
    bar.getWorldQuaternion(wq); tip.setFromAxisAngle(dirWorld(0, 0, 1), -1.2 * drop); wq.premultiply(tip);
    M.compose(p, wq, V().set(1, 1, 1)).premultiply(new THREE.Matrix4().copy(bar.matrixWorld).invert());
    M.decompose(gr.position, gr.quaternion, sc);
  };
  const local = V();
  // the top of a rep is where his arms are all but straight, over his shoulder joints: his arms, not a number
  let fitted = false;
  const fit = () => {
    fitted = true;
    const inv = F.clone().invert(), b = bones.L;
    const sh = b.upper.getWorldPosition(V()).applyMatrix4(inv);
    const reach = 0.96 * (b.upper.getWorldPosition(V()).distanceTo(b.fore.getWorldPosition(V())) + b.fore.getWorldPosition(V()).distanceTo(b.hand.getWorldPosition(V())));
    const dx = B.grip - Math.abs(sh.x - B.lie[0]);
    B.top = [0, sh.y + GC.off + Math.sqrt(Math.max(0.01, reach * reach - dx * dx)), sh.z];
    B.chest = [0, B.chest[1], sh.z + 0.19];
  };
  // What a level's film asks of him (src/levels/gym3.js): drive(s) holds him there until drive(null), when his own sets
  // go on.
  //   s.p [x,y,z] the bar's middle in the bench's frame; s.tilt its roll (+ lifts its +X end); s.out, s.drop the loose
  //   plates; s.grab 0..1 his hands closing in to shove it; s.head his face turned (+ to his left, +X)
  const api = actor.bench = {
    B, bar, get rig() { return rig; }, state: null,
    drive(s) { api.state = s ? { ...s } : null; },
    arms(dy) { armsDy = dy; if (rig) rig.arms(dy); },
    // where a collar clips on: the +X end of the bar, against the loose plates, in the world (a level snaps one there)
    endAt(out = V()) {
      if (!parent) return null;
      bar.updateMatrixWorld(true);
      return out.set(loose.outer + (api.state ? api.state.out || 0 : 0), 0, 0).applyMatrix4(bar.matrixWorld);
    },
    // a collar clipped on the +X end, against the loose plates: the object goes there, along the bar
    collarOn(o, thick = 0.047) {
      if (!parent || !o.parent) return;
      bar.updateMatrixWorld(true);
      const x = loose.outer + (api.state ? api.state.out || 0 : 0) + thick / 2 + 0.003;
      const p = V().set(x, 0, 0).applyMatrix4(bar.matrixWorld);
      o.parent.updateMatrixWorld(true);
      o.position.copy(p).applyMatrix4(new THREE.Matrix4().copy(o.parent.matrixWorld).invert());
      o.quaternion.copy(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(bar.getWorldQuaternion(new THREE.Quaternion())));
    },
  };
  actor.handProps = (dt = 0) => {
    if (!findBench()) return;
    frame();
    const on = actor.task === 'bench' && actor.busy && !actor.down;
    const d = api.state;
    if (!on) { place(local.fromArray(B.hooks)); plates(0, 0); return; }   // he got up: the bar stays racked
    if (d) place(local.fromArray(d.p), d.tilt || 0);
    else { actor.benchT += dt; place(barAt(actor.benchT, local, B)); }
    plates(d ? d.out || 0 : 0, d ? d.drop || 0 : 0);
    // him, on his back on the pad
    const r = actor.root;
    toWorld(V().fromArray(B.lie), r.position);
    r.rotation.order = 'YXZ'; r.rotation.set(-Math.PI / 2, new THREE.Euler().setFromQuaternion(yaw, 'YXZ').y, 0);
    r.updateMatrixWorld(true);
    const down = V().set(0, -1, 0).transformDirection(bar.matrixWorld);
    if (!fitted) fit();
    const grab = d ? d.grab || 0 : 0;
    for (const [s, side] of [['L', 1], ['R', -1]]) {
      const b = bones[s];
      // hands on the bar a shoulder-and-a-half apart, the wrist just under it; elbows out and down
      const grip = V().set(side * (B.grip - 0.18 * grab), 0.03 * grab, 0).applyMatrix4(bar.matrixWorld);
      ik(b.upper, b.fore, b.hand, grip.clone().addScaledVector(down, GC.off), dirWorld(side * 0.7, -0.7, 0.1));
      const f = b.fingers;
      if (f[2][0]) {
        aimBone(b.hand, f[2][0], grip.clone().addScaledVector(down, -0.05));   // fingers up, past the bar
        if (GC.twist) { b.hand.rotateOnAxis(AXIS.x, GC.twist * side); b.hand.updateMatrixWorld(true); }
        const amt = [[0.35, 0.5, 0.4], [1.0, 1.3, 0.9], [1.0, 1.3, 0.9], [1.0, 1.3, 0.9], [1.0, 1.3, 0.9]];
        f.forEach((ch, i) => ch.forEach((bone, j) => { if (bone) { bone.rotateOnAxis(AXIS[GC.axis], GC.sign * GC.curl * amt[i][j]); bone.updateMatrixWorld(true); } }));
      }
      // feet planted either side of the bench
      ik(b.thigh, b.calf, b.foot, toWorld(V().set(side * B.feet[0], B.feet[1], B.feet[2])), dirWorld(side * 0.2, 1, 0.4));
    }
    if (d && d.head && bones.head) {   // his face turns (to the phone): about the line of his body
      const h = bones.head, r2 = new THREE.Quaternion().setFromAxisAngle(dirWorld(0, 0, 1), d.head), pq = h.parent.getWorldQuaternion(new THREE.Quaternion());
      h.quaternion.premultiply(pq.clone().invert().multiply(r2).multiply(pq)); h.updateMatrixWorld(true);
    }
  };
  return a;
}

// Give a person their activity's props. Returns the activity, or null if they have none (or their file has no clip).
export async function holdProps(actor, id) {
  const a = ACTIVITY[id];
  const L = actor.look;
  if (a && a.kind === 'bench') return benchPress(actor, a);
  if (!a || !L || L.dur[a.clip] === undefined) return null;
  await loadModels([...new Set([...a.props, ...(a.set || [])].map((p) => p.model))]);
  const sk = bonesOf(L.model);
  if (!sk) return null;
  const hands = { L: hand(sk, 'L'), R: hand(sk, 'R') };
  const items = [];
  for (const p of a.props) {
    const item = shape(p);
    item.visible = false;
    if (p.kind === 'bar' || p.how === 'mug' || p.how === 'pad') {   // placed in the person's frame every frame
      if (p.kind === 'bar' ? !hands.L || !hands.R : !hands[p.hand]) continue;
      actor.root.add(item);
    } else {
      const h = hands[p.hand]; if (!h) continue;
      h.bone.add(item);
    }
    items.push({ p, item });
  }
  // what stands where they work (a board on the counter): put down in the room, once, the first time they start
  const set = (a.set || []).map((p) => { const o = p.node ? part(p.model, p.node, { longest: p.longest }) : prop(p.model, { longest: p.longest }); o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return { p, o }; });
  let setDown = !set.length;
  const putDown = () => {
    if (setDown || !actor.root.parent) return;
    setDown = true;
    actor.root.updateMatrixWorld(true);
    let top = 0;
    for (const { p, o } of set) {
      const y = p.at[1] === 'board' ? top : p.at[1];
      o.position.set(p.at[0], 0, p.at[2]).applyMatrix4(actor.root.matrixWorld); o.position.y = y;
      o.rotation.y = actor.facing + (p.turn || 0);
      actor.root.parent.add(o);
      if (p.at[1] !== 'board') top = y + (o.userData.size ? o.userData.size.y : 0);
    }
  };
  const A = V(), B = V(), inv = new THREE.Matrix4(), sc = V(), X = V(), Y = V(), Z = V(), M = new THREE.Matrix4(), q = new THREE.Quaternion();
  const head = sk.bones[find(sk, 'Bip01 Head') ?? 0];
  // a hand's direction (in its own frame) in the person's frame
  const dir = (h, d) => d.clone().transformDirection(h.bone.matrixWorld).transformDirection(inv);
  let placed = false;
  actor.handProps = () => {
    const on = actor.current && actor.current.name === a.clip && L.w.over > 0.5 && !actor.down;
    if (on && !setDown) putDown();
    for (const { p, item } of items) {
      item.visible = on;
      if (!on) continue;
      if (p.kind === 'bar') {
        // from grip to grip, in the person's root frame
        actor.root.updateMatrixWorld(true);
        inv.copy(actor.root.matrixWorld).invert();
        A.copy(hands.L.grip).applyMatrix4(hands.L.bone.matrixWorld).applyMatrix4(inv);
        B.copy(hands.R.grip).applyMatrix4(hands.R.bone.matrixWorld).applyMatrix4(inv);
        item.position.copy(A).add(B).multiplyScalar(0.5);
        item.quaternion.setFromUnitVectors(V().set(1, 0, 0), A.clone().sub(B).normalize());
      } else if (p.how === 'mug' || p.how === 'pad') {
        const h = hands[p.hand];
        actor.root.updateMatrixWorld(true);
        inv.copy(actor.root.matrixWorld).invert();
        h.bone.matrixWorld.decompose(V(), q, sc); h.s = sc.x || 1;
        const f = dir(h, h.f), n = dir(h, h.n);
        if (p.how === 'mug') {
          // the fist round its body, and the coffee kept level whatever the wrist does; its handle along the fingers
          A.copy(h.grip).applyMatrix4(h.bone.matrixWorld).applyMatrix4(inv).addScaledVector(n, 0.035).addScaledVector(f, -0.01);
          Y.set(0, 1, 0); X.copy(f).addScaledVector(Y, -f.dot(Y));
          if (X.lengthSq() < 1e-6) X.set(1, 0, 0);
        } else {
          // on the open palm, its face turned up to her eyes, its long side along the fingers
          A.copy(h.palm).applyMatrix4(h.bone.matrixWorld).applyMatrix4(inv).addScaledVector(n, 0.015);
          B.setFromMatrixPosition(head.matrixWorld).applyMatrix4(inv);
          Y.copy(B).sub(A).normalize().lerp(n, 0.35).normalize(); X.copy(f).addScaledVector(Y, -f.dot(Y));
        }
        X.normalize(); Z.crossVectors(X, Y);
        M.makeBasis(X, Y, Z); item.position.copy(A); item.quaternion.setFromRotationMatrix(M);
      } else if (!placed || !item.userData.inHand) {
        const h = hands[p.hand];
        h.bone.updateMatrixWorld(true);
        h.bone.matrixWorld.decompose(V(), new THREE.Quaternion(), sc);
        h.s = sc.x || 1;   // bone units per metre: the prop is made in metres
        inHand(h, p, item);
        const S = new THREE.Matrix4().makeScale(1 / h.s, 1 / h.s, 1 / h.s);
        item.matrix.copy(item.userData.inHand).multiply(S);
        item.matrixWorldNeedsUpdate = true;
      }
    }
    if (on) placed = true;
  };
  return a;
}

// Set a person to their activity where they stand (their own clip and pace), or, for someone with none, to the
// fallback clip at the fallback pace. Returns the clip playing.
export function work(actor, fallback = 'reach', pace = 0.4) {
  const a = ACTIVITY[actor.id];
  if (a && a.kind === 'bench') { actor.busy = true; actor.current = null; actor.task = 'bench'; return 'bench'; }   // the idle under the lifting
  const mine = a && actor.look && actor.look.dur[a.clip] !== undefined;
  const clip = mine ? a.clip : fallback;
  actor.busy = true; actor.play(clip);
  if (actor.current) actor.current.timeScale = mine ? a.pace : pace;
  return clip;
}
