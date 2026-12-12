import * as THREE from 'three';

// Glass that breaks into real pieces. A pane or a tumbler is cut along Voronoi cells, which are convex, so each piece
// is one Jolt convex hull: the pieces fly, bounce, skid and settle as rigid bodies (src/engine/loose.js spawns them).
// The cells crowd around the point that took the blow, the way glass breaks: small pieces there, long ones further out.

// a small fixed-seed random, so the same blow breaks the same way
export function rand(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

// keep the part of a convex polygon [[x, y], ...] where nx * x + ny * y <= d
function clip(poly, nx, ny, d) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - d, db = nx * b[0] + ny * b[1] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

// The Voronoi cells of seeds inside the rectangle [0, w] x [0, h]. wrap: the left and right edges are the same edge
// (the wall of a tumbler, unrolled), so a cell may cross it.
export function cells(w, h, seeds, { wrap = false } = {}) {
  const all = wrap ? seeds.flatMap(([x, y]) => [[x, y], [x - w, y], [x + w, y]]) : seeds;
  const out = [];
  for (const s of seeds) {
    let poly = wrap ? [[s[0] - w / 2, 0], [s[0] + w / 2, 0], [s[0] + w / 2, h], [s[0] - w / 2, h]] : [[0, 0], [w, 0], [w, h], [0, h]];
    for (const o of all) {
      if (o === s || (o[0] === s[0] && o[1] === s[1])) continue;
      const nx = o[0] - s[0], ny = o[1] - s[1];
      poly = clip(poly, nx, ny, (nx * (o[0] + s[0]) + ny * (o[1] + s[1])) / 2);
      if (poly.length < 3) break;
    }
    if (poly.length >= 3) out.push(poly);
  }
  return out;
}

// seeds in [0, w] x [0, h], n of them, crowded around (hx, hy)
function seedsAround(w, h, n, hx, hy, rnd) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i % 3 === 2) { out.push([rnd() * w, rnd() * h]); continue; }
    const r = Math.pow(rnd(), 1.6) * Math.max(w, h) * 0.6, a = rnd() * Math.PI * 2;
    out.push([THREE.MathUtils.clamp(hx + Math.cos(a) * r, 0.001, w - 0.001), THREE.MathUtils.clamp(hy + Math.sin(a) * r, 0.001, h - 0.001)]);
  }
  return out;
}

// a polygon's edges cut into steps no longer than step, so a piece of a curved wall follows the curve
function refine(poly, step) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}

// A slab between two surfaces: outer(u, v) and inner(u, v) give a point and its normal for a point of the polygon.
// Returns a geometry with flat sides and the surfaces' own normals, and the points for its hull.
function slab(poly, surface) {
  const c = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]);
  const pos = [], nor = [], pts = [];
  const tri = (a, b, d) => { for (const p of [a, b, d]) { pos.push(p.x, p.y, p.z); } };
  const ring = (side) => poly.map(([u, v]) => surface(u, v, side));
  const out = ring(1), inn = ring(-1), oc = surface(c[0], c[1], 1), ic = surface(c[0], c[1], -1);
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    tri(oc.p, out[i].p, out[j].p); for (const q of [oc, out[i], out[j]]) nor.push(q.n.x, q.n.y, q.n.z);
    tri(ic.p, inn[j].p, inn[i].p); for (const q of [ic, inn[j], inn[i]]) nor.push(-q.n.x, -q.n.y, -q.n.z);
    // the broken edge: flat
    const e = new THREE.Vector3().subVectors(out[j].p, out[i].p), d = new THREE.Vector3().subVectors(inn[i].p, out[i].p), n = new THREE.Vector3().crossVectors(e, d).normalize();
    tri(out[i].p, inn[i].p, out[j].p); tri(out[j].p, inn[i].p, inn[j].p);
    for (let k = 0; k < 6; k++) nor.push(n.x, n.y, n.z);
  }
  for (const q of [...out, ...inn]) pts.push(q.p.x, q.p.y, q.p.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return { geometry: g, points: pts };
}

// The pieces of a broken tumbler, in its own frame (origin at the middle of its base): an open wall from radius
// bottom to radius top over height, thick, on a solid base. hitY: the height that took the blow; hitA: the angle round.
export function tumblerShards({ bottom = 0.038, top = 0.043, height = 0.16, thick = 0.003, base = 0.01, count = 14, hitY = 0.02, hitA = 0, seed = 7 }) {
  const rnd = rand(seed), mid = (bottom + top) / 2, W = Math.PI * 2 * mid, H = height - base;
  const u0 = ((hitA / (Math.PI * 2)) % 1 + 1) % 1 * W;
  const polys = cells(W, H, seedsAround(W, H, count, u0, THREE.MathUtils.clamp(hitY - base, 0, H), rnd), { wrap: true });
  const pieces = [];
  const wall = (u, v, side) => {
    const a = u / mid, y = base + v, r = bottom + (top - bottom) * (y / height) - (side < 0 ? thick : 0);
    const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    return { p: new THREE.Vector3(n.x * r, y, n.z * r), n };
  };
  for (const poly of polys) pieces.push(slab(refine(poly, 0.012), wall));
  // the base, in three wedges
  for (let k = 0; k < 3; k++) {
    const a0 = (k / 3) * Math.PI * 2 + rnd() * 0.4, a1 = ((k + 1) / 3) * Math.PI * 2 + rnd() * 0.4, poly = [[0, 0]];
    for (let i = 0; i <= 6; i++) { const a = a0 + (a1 - a0) * i / 6; poly.push([Math.sin(a) * bottom, Math.cos(a) * bottom]); }
    pieces.push(slab(poly, (x, z, side) => ({ p: new THREE.Vector3(x, side > 0 ? base : 0, z), n: new THREE.Vector3(0, 1, 0) })));
  }
  return pieces;
}

// The pieces of a broken pane, in its own frame: width along x, height along y, centred on the origin, thick along z.
// hit: [x, y] where the blow landed. For the skywalk's glass, and any window.
export function paneShards({ width = 1, height = 1, thick = 0.012, count = 24, hit = [0, 0], seed = 3 }) {
  const rnd = rand(seed);
  const polys = cells(width, height, seedsAround(width, height, count, hit[0] + width / 2, hit[1] + height / 2, rnd));
  const n = new THREE.Vector3(0, 0, 1);
  return polys.map((poly) => slab(poly, (u, v, side) => ({ p: new THREE.Vector3(u - width / 2, v - height / 2, side * thick / 2), n })));
}

// Water thrown out of a broken glass: drops that fly, fall and are gone at the floor. Returns a mesh to add and a
// tick(dt) that returns false once every drop has landed.
export function splash({ at, vel, count = 36, floor = 0, seed = 5, color = 0xcfe2f5 }) {
  const rnd = rand(seed);
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.004, 6, 4), new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, transmission: 0.9, thickness: 0.004, ior: 1.33 }), count);
  const drops = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, s = 0.4 + rnd() * 1.4;
    drops.push({ p: new THREE.Vector3(at[0] + (rnd() - 0.5) * 0.05, at[1] + rnd() * 0.08, at[2] + (rnd() - 0.5) * 0.05),
      v: new THREE.Vector3(vel[0] * 0.5 + Math.cos(a) * s, vel[1] * 0.2 + 0.6 + rnd() * 1.6, vel[2] * 0.5 + Math.sin(a) * s), k: 0.6 + rnd() * 1.4, live: true });
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const tick = (dt) => {
    let any = false;
    drops.forEach((d, i) => {
      if (d.live) { d.v.y -= 9.81 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y <= floor + 0.002) d.live = false; else any = true; }
      sc.setScalar(d.live ? d.k : 0); m.compose(d.p, q, sc); mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    return any;
  };
  tick(0);
  mesh.frustumCulled = false;
  return { mesh, tick };
}
