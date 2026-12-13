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
  joel: { clip: 'lift', pace: 1, props: [{ kind: 'bar', model: 'barbell', longest: 2.1 }] },   // overhead presses with a bar
  frank: { clip: 'sip', pace: 1, props: [{ kind: 'hand', hand: 'R', how: 'mug', model: 'utensils', node: 'Object_56', height: 0.095 }] },   // a coffee at the booth
  claire: { clip: 'notes', pace: 1, props: [{ kind: 'hand', hand: 'L', how: 'pad', model: 'office_notepads', longest: 0.21 }] },   // her notes in her hand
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
  {   // the bar mesh also holds a collar clip off to one side: its axis is where the middle of its vertices lie across
    const g = bar.geometry, p = g.attributes.position, w = V(), xs = [[], [], []];
    for (let i = 0; i < p.count; i += 7) { w.fromBufferAttribute(p, i).applyMatrix4(bar.matrixWorld); for (let c = 0; c < 3; c++) xs[c].push(w.getComponent(c)); }
    for (let c = 0; c < 3; c++) if (c !== ax) { xs[c].sort((a, b) => a - b); centre.setComponent(c, xs[c][xs[c].length >> 1]); }
  }
  const out = new THREE.Group();
  const barCopy = bar.clone(); bar.matrixWorld.decompose(barCopy.position, barCopy.quaternion, barCopy.scale); barCopy.position.sub(centre); out.add(barCopy);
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
      const mine = r.tris.filter((x) => x.m === m), g = mine[0].g, geo = new THREE.BufferGeometry();
      for (const [name, at] of Object.entries(g.attributes)) {
        const arr = new Float32Array(mine.length * 3 * at.itemSize);
        mine.forEach((x, i) => { for (let v = 0; v < 3; v++) for (let c = 0; c < at.itemSize; c++) arr[(i * 3 + v) * at.itemSize + c] = at.getComponent(3 * x.t + v, c); });
        geo.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize));
      }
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
  const k = plates.length ? (L * 0.45 / 2.2) / plates[0].across : 1;
  for (const side of [-1, 1]) {
    let at = L * 0.3;
    for (const p of plates.slice(0, 2)) {
      const plate = new THREE.Group();
      for (const part of p.parts) { const m = new THREE.Mesh(part.geo, part.mat); m.position.copy(p.centre).negate(); plate.add(m); }
      plate.scale.setScalar(k);
      plate.position.copy(unit).multiplyScalar(side * (at + p.thick * k / 2));
      out.add(plate); at += p.thick * k + L * 0.003;
    }
  }
  // its length along X, in metres
  const holder = new THREE.Group(), turn = new THREE.Group();
  turn.add(out);
  if (along === 'y') turn.rotation.z = Math.PI / 2;
  if (along === 'z') turn.rotation.y = Math.PI / 2;
  turn.scale.setScalar(longest / L);
  holder.add(turn);
  return holder;
}

// the prop's mesh re-centred so its own axes are: X its length, Y its height (up out of the hand), origin where the hand
// holds it. Box sizes are in metres.
function shape(p) {
  if (p.kind === 'bar') { const b = loadedBar(p.longest); b.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return b; }
  const g = p.node ? part(p.model, p.node, { longest: p.longest, height: p.height }) : prop(p.model, { longest: p.longest, height: p.height });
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

// Give a person their activity's props. Returns the activity, or null if they have none (or their file has no clip).
export async function holdProps(actor, id) {
  const a = ACTIVITY[id];
  const L = actor.look;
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
  const mine = a && actor.look && actor.look.dur[a.clip] !== undefined;
  const clip = mine ? a.clip : fallback;
  actor.busy = true; actor.play(clip);
  if (actor.current) actor.current.timeScale = mine ? a.pace : pace;
  return clip;
}
