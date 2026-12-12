import * as THREE from 'three';

// Things in a room that people can knock about. Each is a Jolt rigid body shaped like its model (the convex hull of
// its own vertices, not its box), with a mass, and the body moves the model. A model that is really several things
// (a tea set, a row of bottles, two bins, a pot and its lid) comes apart into pieces, each a body of its own.

// half size and centre offset of an object, measured in its own axes
export function boxOf(o) {
  const q = o.quaternion.clone();
  o.quaternion.identity(); o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o, true);
  o.quaternion.copy(q); o.updateMatrixWorld(true);
  const wp = o.getWorldPosition(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3()).sub(wp), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  return { half: [Math.max(h.x, 0.012), Math.max(h.y, 0.012), Math.max(h.z, 0.012)], offset: c };
}

// 66 directions: the six axes and 60 spread evenly over the sphere
const DIRS = (() => {
  const d = [1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1];
  for (let i = 0; i < 60; i++) { const y = 1 - (2 * (i + 0.5)) / 60, r = Math.sqrt(1 - y * y), a = i * 2.399963; d.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  return d;
})();
// the farthest point along each direction: a few dozen points that span nearly the same hull as all of them
export function extremes(pts) {
  const n = DIRS.length / 3, best = new Int32Array(n).fill(-1), top = new Float64Array(n).fill(-Infinity);
  for (let i = 0; i < pts.length; i += 3) {
    for (let k = 0; k < n; k++) { const s = pts[i] * DIRS[k * 3] + pts[i + 1] * DIRS[k * 3 + 1] + pts[i + 2] * DIRS[k * 3 + 2]; if (s > top[k]) { top[k] = s; best[k] = i; } }
  }
  return [...new Set(best)].filter((i) => i >= 0).flatMap((i) => [pts[i], pts[i + 1], pts[i + 2]]);
}

const box3 = (pts) => {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], pts[i + k]); b[k + 3] = Math.max(b[k + 3], pts[i + k]); }
  return b;
};

// The pieces of o, each { parts: [{ mesh, tris }], pts }: tris are the mesh's triangles in this piece (null: all of
// them), pts the piece's vertices in o's frame (its place and turn, without its scale), ready to be a body's shape.
// split: 'whole' (one body), 'nodes' (one per node of the model: the bottles of a row), 'parts' (one per connected
// lump of mesh, with handles, knobs and rivets kept on what they touch when no more than attach of its size).
export function piecesOf(o, { split = 'whole', attach = 0.3 } = {}) {
  o.updateMatrixWorld(true);
  const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
  o.matrixWorld.decompose(p0, q0, s0);
  const inv = new THREE.Matrix4().compose(p0, q0, new THREE.Vector3(1, 1, 1)).invert();
  const meshes = [];
  o.traverse((m) => { if (m.isMesh) meshes.push({ m, mat: inv.clone().multiply(m.matrixWorld) }); });
  const v = new THREE.Vector3();
  const vertsOf = ({ m, mat }, tris) => {
    const a = m.geometry.attributes.position, out = [];
    const ids = tris ? new Set(tris) : null;
    for (let i = 0; i < a.count; i++) { if (ids && !ids.has(i)) continue; v.fromBufferAttribute(a, i).applyMatrix4(mat); out.push(v.x, v.y, v.z); }
    return out;
  };
  if (split === 'whole') return [{ parts: meshes.map((x) => ({ mesh: x.m, tris: null })), pts: meshes.flatMap((x) => vertsOf(x)) }];
  if (split === 'nodes') {
    let root = o.children[0];
    while (root.children.length === 1 && !root.children[0].isMesh) root = root.children[0];
    const groups = new Map();
    for (const x of meshes) { let n = x.m; while (n.parent && n.parent !== root && n.parent !== o) n = n.parent; if (!groups.has(n)) groups.set(n, []); groups.get(n).push(x); }
    return [...groups.values()].map((list) => ({ parts: list.map((x) => ({ mesh: x.m, tris: null })), pts: list.flatMap((x) => vertsOf(x)) }));
  }
  // connected lumps: vertices at the same place are one, across meshes (a pot is often two materials, two meshes)
  const key = new Map(), where = [];
  const vid = meshes.map((x) => {
    const a = x.m.geometry.attributes.position, ids = new Int32Array(a.count);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(x.mat);
      const k = `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`;
      let id = key.get(k); if (id === undefined) { id = where.length / 3; key.set(k, id); where.push(v.x, v.y, v.z); }
      ids[i] = id;
    }
    return ids;
  });
  const parent = new Int32Array(where.length / 3).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const triList = (g) => { const idx = g.index; return (i) => (idx ? idx.getX(i) : i); };
  meshes.forEach((x, mi) => {
    const g = x.m.geometry, at = triList(g), n = g.index ? g.index.count : g.attributes.position.count, ids = vid[mi];
    for (let i = 0; i < n; i += 3) { const a = find(ids[at(i)]); parent[find(ids[at(i + 1)])] = a; parent[find(ids[at(i + 2)])] = a; }
  });
  // lumps, with their boxes
  const lumps = new Map();
  for (let i = 0; i < parent.length; i++) {
    const r = find(i); let L = lumps.get(r);
    if (!L) { L = { roots: [r], b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }; lumps.set(r, L); }
    for (let k = 0; k < 3; k++) { L.b[k] = Math.min(L.b[k], where[i * 3 + k]); L.b[k + 3] = Math.max(L.b[k + 3], where[i * 3 + k]); }
  }
  let list = [...lumps.values()];
  const vol = (b) => Math.max(1e-9, (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]));
  const gap = (a, b) => { let g = 0; for (let k = 0; k < 3; k++) g = Math.max(g, a[k] - b[k + 3], b[k] - a[k + 3]); return g; };
  // the smallest lump that touches a bigger one goes onto it, if it is small enough beside it; again until none does
  for (let merged = true; merged;) {
    merged = false;
    list.sort((a, b) => vol(a.b) - vol(b.b));
    for (let i = 0; i < list.length && !merged; i++) {
      let best = null, bestGap = 0.006;
      for (let j = i + 1; j < list.length; j++) { const d = gap(list[i].b, list[j].b); if (d <= bestGap && vol(list[i].b) <= attach * vol(list[j].b)) { best = list[j]; bestGap = d; } }
      if (best) { best.roots.push(...list[i].roots); for (let k = 0; k < 3; k++) { best.b[k] = Math.min(best.b[k], list[i].b[k]); best.b[k + 3] = Math.max(best.b[k + 3], list[i].b[k + 3]); } list.splice(i, 1); merged = true; }
    }
  }
  const pieceOf = new Map(); list.forEach((L, n) => L.roots.forEach((r) => pieceOf.set(r, n)));
  const pieces = list.map(() => ({ parts: [], pts: [] }));
  meshes.forEach((x, mi) => {
    const g = x.m.geometry, at = triList(g), n = g.index ? g.index.count : g.attributes.position.count, ids = vid[mi];
    const per = new Map();
    for (let i = 0; i < n; i += 3) { const k = pieceOf.get(find(ids[at(i)])); if (!per.has(k)) per.set(k, []); per.get(k).push(at(i), at(i + 1), at(i + 2)); }
    for (const [k, tris] of per) pieces[k].parts.push({ mesh: x.m, tris: per.size === 1 ? null : tris });
  });
  // each piece's points, from the lumps' welded vertices
  for (let i = 0; i < parent.length; i++) pieces[pieceOf.get(find(i))].pts.push(where[i * 3], where[i * 3 + 1], where[i * 3 + 2]);
  return pieces;
}

// objects: { name: { o, mass, friction, restitution, split, attach, sound, glass } }. mass is the whole object's, shared
// among its pieces by their size. sound: what it sounds like when it hits something ('metal', 'wood', 'glass',
// 'ceramic', 'plastic', 'card'). glass: { breakAt } breaks it when it meets something at breakAt m/s or more.
// Returns { items, step(), reset(), settle(), spawn() }: step copies the bodies onto the models after each physics step.
export function makeLoose(physics, objects) {
  const items = [];
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), tmp = new THREE.Vector3(), qi = new THREE.Quaternion();
  for (const [name, spec] of Object.entries(objects)) {
    const { o, mass = 3, friction = 0.6, restitution = 0.15, split = 'whole', attach, sound = null, glass = null } = spec;
    if (!o) continue;
    o.updateMatrixWorld(true);
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
    o.matrixWorld.decompose(p0, q0, s0);
    const pieces = piecesOf(o, { split, attach }).filter((pc) => pc.pts.length >= 12);
    const area = (b) => 2 * ((b[3] - b[0]) * (b[4] - b[1]) + (b[4] - b[1]) * (b[5] - b[2]) + (b[3] - b[0]) * (b[5] - b[2]));
    const boxes = pieces.map((pc) => box3(pc.pts)), total = boxes.reduce((t, b) => t + area(b), 0);
    pieces.forEach((pc, n) => {
      const b = boxes[n], half = [0, 1, 2].map((k) => Math.max(0.004, (b[k + 3] - b[k]) / 2));
      // a model in one piece moves itself; the pieces of a model each move a group of their own inside it
      let view = o;
      if (pieces.length > 1) {
        view = new THREE.Group(); view.name = `${name}:${n}`; o.add(view);
        const toO = new THREE.Matrix4().copy(o.matrixWorld).invert();
        for (const { mesh, tris } of pc.parts) {
          const rel = toO.clone().multiply(mesh.matrixWorld);
          let m = mesh;
          if (tris) {
            const g = new THREE.BufferGeometry();
            for (const [k, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(k, a);   // the same buffers: no copy on the GPU
            g.setIndex(tris); g.boundingSphere = mesh.geometry.boundingSphere; g.boundingBox = mesh.geometry.boundingBox;
            m = new THREE.Mesh(g, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.name = mesh.name;
          }
          rel.decompose(m.position, m.quaternion, m.scale);
          view.add(m);
        }
      }
      const body = physics.addBody(half, p0.toArray(), [q0.x, q0.y, q0.z, q0.w],
        { mass: mass * area(b) / total, friction, restitution, damping: 0.3, spin: 0.4, points: extremes(pc.pts), name: pieces.length > 1 ? `${name}:${n}` : name });
      items.push({ name, piece: n, o, view, body, sound, glass, p0: p0.clone(), q0: q0.clone(), s: s0.x, rest: { p: p0.clone(), q: q0.clone() }, broken: false, temp: false });
    });
    // what is left of the model once its meshes went to its pieces
    if (pieces.length > 1) for (const pc of pieces) for (const { mesh, tris } of pc.parts) if (tris && mesh.parent) mesh.parent.remove(mesh);
  }
  // copy a body's pose onto what it moves
  const show = (it) => {
    if (it.view === it.o || it.temp) { it.view.position.copy(p); it.view.quaternion.copy(q); return; }
    // a piece: its group sits in the model's frame, which stays where the model was
    qi.copy(it.q0).invert();
    it.view.position.copy(tmp.copy(p).sub(it.p0).applyQuaternion(qi).divideScalar(it.s));
    it.view.quaternion.copy(qi).multiply(q);
  };
  const byBody = new Map(), last = new Map();
  let clock = 0;
  const api = {
    items,
    splashes: [],   // ticks of things thrown out of a broken glass, until they land
    onBreak: null,   // (item, impact, p, q, velocity): the room decides what a broken thing becomes
    // after each physics step (the room's group is assumed unturned at the origin)
    step(dt = 1 / 60) {
      clock += dt;
      for (const it of items) { if (it.broken) continue; physics.pose(it.body, p, q); show(it); }
      for (let i = api.splashes.length - 1; i >= 0; i--) if (!api.splashes[i](dt)) api.splashes.splice(i, 1);
    },
    // what the last step's knocks and landings mean: a sound for each (by what hit and how hard, fainter further
    // from ear), and a break for glass that met something hard enough. play(kind, strength 0 to 1) makes the sound.
    hear(impacts, ear, play) {
      if (byBody.size !== items.length) { byBody.clear(); for (const it of items) byBody.set(it.body, it); }
      for (const k of impacts) {
        for (const b of [k.a, k.b]) {
          const it = b && byBody.get(b);
          if (!it || it.broken) continue;
          if (it.glass && k.speed >= it.glass.breakAt && api.onBreak) {
            it.broken = true; physics.pose(it.body, p, q);
            const v = physics.velocity(it.body);
            physics.park(it.body); it.view.visible = false;
            api.onBreak(it, k, p.clone(), q.clone(), v);
            continue;
          }
          if (k.speed < 0.45 || !it.sound || clock - (last.get(it) || -1) < 0.07) continue;
          last.set(it, clock);
          const d = Math.hypot(k.at[0] - ear.x, k.at[1] - ear.y, k.at[2] - ear.z);
          play(it.sound, Math.min(1, (k.speed - 0.3) / 4) / (1 + d * 0.35));
        }
      }
      impacts.length = 0;
    },
    // let everything come to rest on what it stands on, before anyone sees it: that rest is where a restart puts it
    settle(steps = 90) {
      for (let i = 0; i < steps; i++) physics.step(1 / 60);
      for (const it of items) { physics.pose(it.body, p, q); it.rest.p.copy(p); it.rest.q.copy(q); show(it); }
    },
    reset() {
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        if (it.temp) { physics.remove(it.body); it.view.removeFromParent(); items.splice(i, 1); continue; }
        if (it.broken) { it.broken = false; physics.unpark(it.body); it.view.visible = true; }
        physics.put(it.body, it.rest.p, it.rest.q);
        p.copy(it.rest.p); q.copy(it.rest.q); show(it);
      }
      for (const f of api.cleanups.splice(0)) f();
    },
    cleanups: [],
    // new pieces (a broken glass): each { mesh (in the frame p, q), points, mass, sound } at pose p, q moving at vel, spin
    spawn(parent, list, { p: at, q: turn, vel = [0, 0, 0], spin = [0, 0, 0], friction = 0.5, restitution = 0.2, name = 'shard' }) {
      for (const s of list) {
        const view = new THREE.Group(); view.add(s.mesh); parent.add(view);
        const b = box3(s.points), half = [0, 1, 2].map((k) => Math.max(0.002, (b[k + 3] - b[k]) / 2));
        const body = physics.addBody(half, at.toArray(), [turn.x, turn.y, turn.z, turn.w], { mass: s.mass, friction, restitution, damping: 0.4, spin: 0.6, points: s.points, name });
        physics.release(body, s.vel || vel, s.spin || spin);
        const it = { name, piece: items.length, o: parent, view, body, sound: s.sound, glass: null, p0: at.clone(), q0: turn.clone(), s: 1, rest: { p: at.clone(), q: turn.clone() }, broken: false, temp: true };
        items.push(it);
      }
    },
  };
  return api;
}
