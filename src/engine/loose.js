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
// lump of mesh, with handles, knobs and rivets kept on what they touch, within near metres, when no more than attach
// of its size).
export function piecesOf(o, { split = 'whole', attach = 0.3, near = 0.003 } = {}) {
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
  const OFF = 1e5, W = 2 * OFF + 1;   // a place as one number: half-millimetre steps within 50 m of the origin
  const key = new Map(), where = [];
  const vid = meshes.map((x) => {
    const a = x.m.geometry.attributes.position, ids = new Int32Array(a.count);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(x.mat);
      const k = (Math.round(v.x * 2000) + OFF) + (Math.round(v.y * 2000) + OFF) * W + (Math.round(v.z * 2000) + OFF) * W * W;
      let id = key.get(k); if (id === undefined) { id = where.length / 3; key.set(k, id); where.push(v.x, v.y, v.z); }
      ids[i] = id;
    }
    return ids;
  });
  const nv = where.length / 3;
  const parent = new Int32Array(nv).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const triList = (g) => { const idx = g.index; return (i) => (idx ? idx.getX(i) : i); };
  meshes.forEach((x, mi) => {
    const g = x.m.geometry, at = triList(g), n = g.index ? g.index.count : g.attributes.position.count, ids = vid[mi];
    for (let i = 0; i < n; i += 3) { const a = find(ids[at(i)]); parent[find(ids[at(i + 1)])] = a; parent[find(ids[at(i + 2)])] = a; }
  });
  // lumps, with their boxes
  const lumpAt = new Map(), list = [], lumpOf = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const r = find(i); let n = lumpAt.get(r);
    if (n === undefined) { n = list.length; lumpAt.set(r, n); list.push({ roots: [r], b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }); }
    lumpOf[i] = n;
    const b = list[n].b;
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], where[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], where[i * 3 + k]); }
  }
  // which lumps touch, and how much: lumps whose surfaces pass through neighbouring cells (near apart, 3 mm unless
  // the model says) touch, once per pair of cells. The surfaces, not just their corners: a bin's side is one tall face
  // with no corner where its handle meets it. Boxes are no guide either: a pan's long handle has a box that overlaps
  // every pot beside it. A lump's size is how many cells its surface covers, so a long thin handle counts as small.
  const C = near, CO = Math.ceil(6 / C), CW = 2 * CO + 1, cells = new Map(), area = new Float64Array(list.length);
  const mark = (x, y, z, l) => {
    const k = (Math.floor(x / C) + CO) + (Math.floor(y / C) + CO) * CW + (Math.floor(z / C) + CO) * CW * CW;
    const c = cells.get(k);
    if (!c) { cells.set(k, [l]); area[l]++; } else if (!c.includes(l)) { c.push(l); area[l]++; }
  };
  const W3 = where;
  meshes.forEach((x, mi) => {
    const g = x.m.geometry, at = triList(g), n = g.index ? g.index.count : g.attributes.position.count, ids = vid[mi];
    for (let t = 0; t < n; t += 3) {
      const a = ids[at(t)] * 3, b = ids[at(t + 1)] * 3, c = ids[at(t + 2)] * 3, l = lumpOf[a / 3];
      const e = Math.max(Math.hypot(W3[a] - W3[b], W3[a + 1] - W3[b + 1], W3[a + 2] - W3[b + 2]), Math.hypot(W3[b] - W3[c], W3[b + 1] - W3[c + 1], W3[b + 2] - W3[c + 2]), Math.hypot(W3[c] - W3[a], W3[c + 1] - W3[a + 1], W3[c + 2] - W3[a + 2]));
      const steps = Math.max(1, Math.min(64, Math.ceil(e / (2 * C))));   // samples 2 cells apart: neighbouring cells touch
      for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
        const u = i / steps, w = j / steps, r = 1 - u - w;
        mark(W3[a] * r + W3[b] * u + W3[c] * w, W3[a + 1] * r + W3[b + 1] * u + W3[c + 1] * w, W3[a + 2] * r + W3[b + 2] * u + W3[c + 2] * w, l);
      }
    }
  });
  const touch = list.map(() => new Map());
  const meet = (a, b) => { touch[a].set(b, (touch[a].get(b) || 0) + 1); touch[b].set(a, (touch[b].get(a) || 0) + 1); };
  const AHEAD = [];   // the 13 neighbouring cells on one side: each pair of cells is seen once
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dz > 0 || (dz === 0 && (dy > 0 || (dy === 0 && dx > 0)))) AHEAD.push(dx + dy * CW + dz * CW * CW);
  for (const [k, c] of cells) {
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) meet(c[i], c[j]);
    for (const d of AHEAD) {
      const t = cells.get(k + d);
      if (!t || (t.length === 1 && c.length === 1 && t[0] === c[0])) continue;
      for (const a of c) for (const b of t) if (a !== b) meet(a, b);
    }
  }
  // From the smallest up, each lump goes onto a bigger one: the one it touches most, if it is small enough beside it
  // (a handle onto its pan, a rivet onto its lid); else one it sits mostly inside (a pot's inner skin, a label); else,
  // for a bit under 3 cm that touches nothing, the nearest.
  const boss = list.map((_, i) => i);
  const top = (i) => { while (boss[i] !== i) i = boss[i]; return i; };
  const order = list.map((_, i) => i).sort((a, b) => area[a] - area[b]);
  const vol = (b) => Math.max(1e-12, (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]));
  const inside = (a, b) => { let v = 1; for (let k = 0; k < 3; k++) v *= Math.max(0, Math.min(a[k + 3], b[k + 3]) - Math.max(a[k], b[k])); return v / vol(a); };
  const gap = (a, b) => { let g = 0; for (let k = 0; k < 3; k++) g = Math.max(g, a[k] - b[k + 3], b[k] - a[k + 3]); return g; };
  for (const i of order) {
    let best = -1, most = 0;
    for (const [j, n] of touch[i]) { const r = top(j); if (r !== i && area[i] <= attach * area[r] && n > most) { best = r; most = n; } }
    const b = list[i].b;
    if (best < 0) {
      let deep = 0.6;
      for (let j = 0; j < list.length; j++) { if (top(j) !== j || j === i || area[j] <= area[i]) continue; const f = inside(b, list[j].b); if (f > deep) { deep = f; best = j; } }
    }
    if (best < 0 && Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < 0.03) {
      let d0 = Infinity;
      for (let j = 0; j < list.length; j++) { if (top(j) !== j || j === i || area[j] <= area[i]) continue; const d = gap(b, list[j].b); if (d < d0) { d0 = d; best = j; } }
    }
    if (best >= 0) boss[i] = best;
  }
  const groups = new Map();
  list.forEach((L, i) => { const r = top(i); if (!groups.has(r)) groups.set(r, { roots: [] }); groups.get(r).roots.push(...L.roots); });
  const merged = [...groups.values()];
  const pieceOf = new Map(); merged.forEach((L, n) => L.roots.forEach((r) => pieceOf.set(r, n)));
  const pieces = merged.map(() => ({ parts: [], pts: [] }));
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

// objects: { name: { o, mass, friction, restitution, split, attach, sound, glass, rest } }. mass is the whole object's,
// shared among its pieces by their size. sound: what it sounds like when it hits something ('metal', 'wood', 'glass',
// 'ceramic', 'plastic', 'card'). glass: { breakAt } breaks it when it meets something at breakAt m/s or more.
// Everything rests where the room placed it, asleep, until something moving touches it: hulls are fuller than the
// models (a cup's hull fills its saucer's dish), so settling them first would tip cups and lids. rest: 'settle' lets
// one thing settle first instead, for a model placed partly inside a wall.
// Returns { items, step(), reset(), settle(), spawn() }: step copies the bodies onto the models after each physics step.
export function makeLoose(physics, objects) {
  const items = [];
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), tmp = new THREE.Vector3(), qi = new THREE.Quaternion();
  for (const [name, spec] of Object.entries(objects)) {
    const { o, mass = 3, friction = 0.6, restitution = 0.15, split = 'whole', attach, near, sound = null, glass = null, rest = 'placed' } = spec;
    if (!o) continue;
    o.updateMatrixWorld(true);
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
    o.matrixWorld.decompose(p0, q0, s0);
    const pieces = piecesOf(o, { split, attach, near }).filter((pc) => pc.pts.length >= 12);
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
      items.push({ name, piece: n, o, view, body, sound, glass, settles: rest === 'settle', p0: p0.clone(), q0: q0.clone(), s: s0.x, rest: { p: p0.clone(), q: q0.clone() }, broken: false, temp: false });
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
      for (const it of items) { if (it.broken || it.held) continue; physics.pose(it.body, p, q); show(it); }   // held: in someone's hands (src/levels/hands.js)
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
    // before anyone sees it: the things that settle come to rest on what holds them, then everything goes back to
    // where it rests and to sleep there. A restart puts it all back the same way.
    settle(steps = 90) {
      if (items.some((it) => it.settles)) for (let i = 0; i < steps; i++) physics.step(1 / 60);
      for (const it of items) {
        if (it.settles) { physics.pose(it.body, p, q); it.rest.p.copy(p); it.rest.q.copy(q); }
        physics.put(it.body, it.rest.p, it.rest.q); physics.sleep(it.body);
        p.copy(it.rest.p); q.copy(it.rest.q); show(it);
      }
    },
    reset() {
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        if (it.temp) { physics.remove(it.body); it.view.removeFromParent(); items.splice(i, 1); continue; }
        if (it.broken) { it.broken = false; physics.unpark(it.body); it.view.visible = true; }
        physics.put(it.body, it.rest.p, it.rest.q); physics.sleep(it.body);
        p.copy(it.rest.p); q.copy(it.rest.q); show(it);
      }
      for (const f of api.cleanups.splice(0)) f();
      api.splashes.length = 0;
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
