import * as THREE from 'three';

// Sparks where steel lets go: the bolt shearing, the strip's clips popping, its cable shorting at the power cut, the
// brace pin coming out, the rail tearing post by post, the rib's splice bolts shearing, the deck grinding off its east
// bearing. Each burst is a few dozen hot
// flecks thrown from one point and falling under gravity, worked out from the chain clock alone, so they slow, rewind
// and play the same as everything else. They ride with the span. A cause that throws sparks can be seen from across
// the tube, which a 5 cm clip on its own cannot.
const G = 9.81;

export function makeSparks(span, bursts, seed = 23) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const flecks = [];
  for (const b of bursts) {
    const at = span.worldToLocal(new THREE.Vector3(...b.at));
    for (let i = 0; i < b.n; i++) {
      const a = rnd() * Math.PI * 2, up = (b.up ?? 0.6) * (0.3 + rnd()), sp = (b.speed ?? 2.2) * (0.35 + rnd() * 0.9);
      const dir = new THREE.Vector3(Math.cos(a) * (1 - up * 0.5), up, Math.sin(a) * (1 - up * 0.5)).normalize();
      if (b.bias) dir.add(new THREE.Vector3(...b.bias)).normalize();
      flecks.push({ p: at, v: dir.multiplyScalar(sp), t: b.t + rnd() * (b.spread ?? 0.06), life: 0.18 + rnd() * (b.life ?? 0.45) });
    }
  }
  const n = flecks.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.014, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  span.add(points);
  const hot = new THREE.Color(1.0, 0.92, 0.7), cool = new THREE.Color(1.0, 0.45, 0.12), c = new THREE.Color();
  return {
    points,
    pose(t) {
      for (let i = 0; i < n; i++) {
        const f = flecks[i], u = t - f.t, o = i * 3;
        if (u < 0 || u > f.life) { pos[o] = pos[o + 1] = pos[o + 2] = 1e4; col[o] = col[o + 1] = col[o + 2] = 0; continue; }
        // a fleck cools from white-yellow to orange as it falls, then goes out
        pos[o] = f.p.x + f.v.x * u; pos[o + 1] = Math.max(0.005, f.p.y + f.v.y * u - 0.5 * G * u * u); pos[o + 2] = f.p.z + f.v.z * u;
        const k = u / f.life;
        c.copy(hot).lerp(cool, k).multiplyScalar(3.2 * (1 - k * k));
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      }
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    },
  };
}
