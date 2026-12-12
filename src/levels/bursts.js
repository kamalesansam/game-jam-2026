import * as THREE from 'three';
// From teammate t4nu (branch tx4nu-dev, src/levels/bursts.js).

// Particles for the chain levels: sparks (bright, additive), dust and chips (soft grey), and water spray.
// One pool per level, drawn as points with gravity, a bounce on the floor and a fade. Plus a shock ring on the floor
// and a light that flashes with the biggest hits.
function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
let dot = null;
export const dotTexture = () => (dot ||= softDot());

export function makeBursts(parent) {
  const N = 1400, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), live = [];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mk = (size, blending) => new THREE.Points(geo, new THREE.PointsMaterial({ map: dotTexture(), size, vertexColors: true, transparent: true, depthWrite: false, blending, fog: false }));
  const pts = mk(0.04, THREE.AdditiveBlending);
  pts.frustumCulled = false; parent.add(pts);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 1.1), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  ring.rotation.x = -Math.PI / 2; parent.add(ring);
  const flash = new THREE.PointLight(0xffc890, 0, 7, 2); parent.add(flash);
  const tmp = new THREE.Color();
  let floor = 0;
  const api = {
    // n particles from at, flying out at about speed m/s. up: how much of that goes upward. drag: air drag per second.
    burst(at, n, speed, color, { up = 1, life = 0.9, drag = 0, spread = 1, dir = null } = {}) {
      for (let i = 0; i < n && live.length < N; i++) {
        const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.1, s = speed * (0.3 + Math.random() * 0.7);
        let vx = Math.cos(a) * s * (1 - e * 0.5) * spread, vy = s * e * up, vz = Math.sin(a) * s * (1 - e * 0.5) * spread;
        if (dir) { vx += dir[0] * s; vy += dir[1] * s; vz += dir[2] * s; }
        live.push({ x: at.x, y: at.y, z: at.z, vx, vy, vz, age: 0, life: life * (0.45 + Math.random() * 0.8), drag, c: tmp.set(color).clone() });
      }
    },
    sparks(at, n = 60, speed = 3) { api.burst(at, n, speed, 0xffc070, { life: 0.7 }); api.burst(at, Math.round(n / 3), speed * 0.6, 0xfff0d0, { life: 0.4 }); },
    dust(at, n = 120, speed = 1.6) { api.burst(at, n, speed, 0x6d6760, { up: 0.6, life: 1.6, drag: 2.2 }); },
    water(at, n = 80, speed = 2.4, dir = null) { api.burst(at, n, speed, 0x5d7a99, { up: 0.8, life: 1.1, drag: 0.6, dir }); },
    // a big landing: dust, chips, sparks, a ring on the floor and a flash
    impact(at, k = 1) {
      api.dust(at, Math.round(140 * k), 1.8 * k);
      api.burst(at, Math.round(90 * k), 3.4 * k, 0xffb050, { life: 0.8 });
      api.burst(at, Math.round(50 * k), 2.2 * k, 0xb9b2a8, { up: 1.2, life: 1.0 });
      ring.position.set(at.x, floor + 0.012, at.z); ring.scale.setScalar(0.1); ring.material.opacity = Math.min(1, 0.6 + 0.4 * k);
      flash.position.set(at.x, at.y + 0.4, at.z); flash.intensity = 30 * k;
    },
    setFloor(y) { floor = y; },
    update(dt) {
      if (ring.material.opacity > 0) { ring.material.opacity = Math.max(0, ring.material.opacity - dt * 1.3); ring.scale.multiplyScalar(1 + dt * 2.6); }
      if (flash.intensity > 0) flash.intensity = Math.max(0, flash.intensity - dt * 90);
      for (const p of live) {
        p.age += dt; p.vy -= 6.5 * dt;
        if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vz *= k; if (p.vy > 0) p.vy *= k; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < floor + 0.01 && p.vy < 0) { p.y = floor + 0.01; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      }
      for (let i = live.length - 1; i >= 0; i--) if (live[i].age > live[i].life) live.splice(i, 1);
      for (let i = 0; i < N; i++) {
        const p = live[i];
        if (!p) { pos[i * 3 + 1] = -99; continue; }
        const k = 1 - p.age / p.life;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        col[i * 3] = p.c.r * k; col[i * 3 + 1] = p.c.g * k; col[i * 3 + 2] = p.c.b * k;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
    clear() { live.length = 0; ring.material.opacity = 0; flash.intensity = 0; },
  };
  return api;
}
