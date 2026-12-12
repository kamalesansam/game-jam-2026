// Snowball. The ski lift froze solid in the night with six people stuck in its chairs over the valley; a block of
// ice the size of a bus jams the bottom wheel. At the top of the slope there is a child's snowball, a handful of snow.
// Steer it down the mountain: it grows on fresh snow and swallows anything smaller than itself (bushes, signs,
// fences, trees, snowmen) and loses snow on anything bigger. Reach the ice block big enough, and it breaks free.
import * as THREE from 'three';

const L = 250;            // the run's length, metres
const R0 = 0.25;          // the snowball at the top
const NEED = 3.0;         // radius that breaks the ice
const DEPTH = 0.05;       // fresh snow picked up a metre rolled, as a layer this deep across the ball's width
const ROCK = 99;

// the mountain: downhill along +z, a valley across x so the ball stays near the middle, gentle bumps
const bump = (x, z) => Math.sin(x * 0.31 + z * 0.07) * 0.35 + Math.sin(z * 0.19 - x * 0.12) * 0.45 + Math.sin(x * 0.9 + z * 0.5) * 0.08;
const height = (x, z) => -0.34 * z + 0.018 * x * x + bump(x, z) * Math.min(1, z / 20) - (z > L - 30 ? (z - (L - 30)) * 0.25 : 0);

function snowTex(kit, base = 235) {
  return kit.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = `rgb(${base},${base + 3},${base + 10})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { const v = base - 25 + Math.random() * 30; g.fillStyle = `rgba(${v},${v + 4},${v + 14},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let i = 0; i < 400; i++) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }, { repeat: [1, 1] });
}

export default {
  id: 'snowball', title: 'Snowball', short: 'Snowball',
  goal: 'Roll a handful of snow down the mountain until it is big enough to free the frozen ski lift.',
  story: 'The ski lift froze in the night with six people stuck in the chairs over the valley. The ice jamming its wheel is the size of a bus. At the top of the slope: a handful of snow.',
  keys: 'A and D, or the arrow keys, steer. Space hops. Roll over fresh snow to grow; anything smaller than you sticks to you, anything bigger knocks snow off. Right-drag looks around. R restarts, M goes back to the games.',
  hints: [
    'Stay off the packed piste in the middle: the deep snow at the sides makes you grow faster.',
    'Take the small things first. Bushes and signs, then fences, then the trees. A rock always costs you snow.',
    'The snow piles are worth a lot. Steer through every one you can reach.',
  ],
  sky: 0x0b1322, fog: 0.012, exposure: 0.8, envLight: 0.25,
  look: { bloom: 0.35, bloomThreshold: 1.3 },
  build(kit) {
    const { group, camera, controls, sparks, mist, sound, phys } = kit;
    controls.maxDistance = 45; controls.minDistance = 3;

    // ---- the mountain
    const W = 60, segX = 60, segZ = 260;
    const geo = new THREE.PlaneGeometry(W, L + 40, segX, segZ); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, (L + 40) / 2 - 10);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const tex = snowTex(kit); tex.repeat.set(12, 50);
    const slope = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, color: 0xaebbd0, roughness: 0.8, metalness: 0 }));
    slope.receiveShadow = true; group.add(slope);
    // the packed piste down the middle: smoother, darker, little snow to pick up
    const piste = new THREE.Mesh(new THREE.PlaneGeometry(5, L, 4, segZ), new THREE.MeshStandardMaterial({ color: 0x8794a8, roughness: 0.5 }));
    piste.geometry.rotateX(-Math.PI / 2); piste.geometry.translate(0, 0, L / 2);
    { const p = piste.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)) + 0.03); piste.geometry.computeVertexNormals(); }
    piste.receiveShadow = true; group.add(piste);
    const PISTE = 2.5;

    // moonlight, a cold fill, warm lights at the lift station
    group.add(new THREE.HemisphereLight(0x9fb4dc, 0x1a2030, 0.45));
    const moon = new THREE.DirectionalLight(0xcfdcff, 1.6); moon.position.set(-30, 60, -20); moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048); moon.shadow.camera.left = -25; moon.shadow.camera.right = 25; moon.shadow.camera.top = 25; moon.shadow.camera.bottom = -25; moon.shadow.camera.far = 150; moon.shadow.bias = -0.0005;
    group.add(moon, moon.target);
    const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.6), fog: false }));
    moonDisc.position.set(-80, 90, 160); group.add(moonDisc);
    const station = new THREE.PointLight(0xffb070, 60, 40, 1.8); station.position.set(8, height(8, L) + 6, L + 4); group.add(station);
    // far peaks
    for (let i = 0; i < 14; i++) {
      const pk = new THREE.Mesh(new THREE.ConeGeometry(30 + Math.random() * 25, 40 + Math.random() * 50, 5), new THREE.MeshStandardMaterial({ color: 0x1c2638, roughness: 1, flatShading: true }));
      // far round the valley, below and beyond the run, never near the lift
      const a = (i / 13) * Math.PI * 2, px = Math.cos(a) * 230, pz = L / 2 + Math.sin(a) * 260;
      if (Math.abs(px) < 150 && pz > L / 2) continue;   // keep the view down the valley to the lift open
      pk.position.set(px, height(0, THREE.MathUtils.clamp(pz, 0, L)) - 25 + Math.random() * 10, pz); pk.scale.setScalar(1.6); group.add(pk);
    }

    // ---- things on the slope: each has a size; smaller than the ball sticks, bigger knocks snow off
    const things = [];
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x163024, roughness: 0.9, flatShading: true });
    const snowCap = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.7 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3c26, roughness: 0.9 });
    const redM = new THREE.MeshStandardMaterial({ color: 0xc8231b, roughness: 0.5 });
    const rockM = new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.95, flatShading: true });
    const make = {
      bush: (s) => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s * 0.6, 0), pineMat); b.position.y = s * 0.4; g.add(b); const c = new THREE.Mesh(new THREE.IcosahedronGeometry(s * 0.45, 0), snowCap); c.position.y = s * 0.65; g.add(c); return g; },
      sign: (s) => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, s * 1.4, 0.06), wood); p.position.y = s * 0.7; g.add(p); const b = new THREE.Mesh(new THREE.BoxGeometry(s * 0.9, s * 0.5, 0.05), redM); b.position.y = s * 1.3; g.add(b); return g; },
      fence: (s) => { const g = new THREE.Group(); for (let i = -2; i <= 2; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, s, 0.08), wood); p.position.set(i * s * 0.5, s / 2, 0); g.add(p); } for (const y of [0.35, 0.75]) { const r = new THREE.Mesh(new THREE.BoxGeometry(s * 2.1, 0.08, 0.05), wood); r.position.y = s * y; g.add(r); } return g; },
      pine: (s) => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.06, s * 0.09, s * 0.6, 6), wood); t.position.y = s * 0.3; g.add(t); for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(s * (0.7 - i * 0.17), s * 0.9, 7), pineMat); c.position.y = s * (0.75 + i * 0.5); g.add(c); const cap = new THREE.Mesh(new THREE.ConeGeometry(s * (0.4 - i * 0.1), s * 0.3, 7), snowCap); cap.position.y = s * (0.98 + i * 0.5); g.add(cap); } return g; },
      snowman: (s) => { const g = new THREE.Group(); [[0.5, 0.45], [0.35, 1.1], [0.24, 1.55]].forEach(([r, y]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(s * r, 14, 10), snowCap); b.position.y = s * y; g.add(b); }); const n = new THREE.Mesh(new THREE.ConeGeometry(s * 0.05, s * 0.25, 8), new THREE.MeshStandardMaterial({ color: 0xd8641a })); n.rotation.x = -Math.PI / 2; n.position.set(0, s * 1.55, -s * 0.3); g.add(n); const sc = new THREE.Mesh(new THREE.TorusGeometry(s * 0.27, s * 0.05, 6, 16), redM); sc.rotation.x = Math.PI / 2; sc.position.y = s * 1.33; g.add(sc); return g; },
      pile: (s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(s, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), snowCap); m.scale.y = 0.5; return m; },
      rock: (s) => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 0.6, 0), rockM); m.position.y = s * 0.25; m.rotation.set(Math.random(), Math.random(), Math.random()); const g = new THREE.Group(); g.add(m); return g; },
    };
    // radius is how wide it is to hit; size is what the ball must beat to swallow it; gain is the snow it adds
    function place(kind, x, z, s) {
      const mesh = make[kind](s);
      mesh.position.set(x, height(x, z), z); mesh.rotation.y = Math.random() * 6;
      mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      group.add(mesh);
      const size = kind === 'rock' ? ROCK : kind === 'pile' ? 0 : kind === 'pine' ? s * 0.75 : kind === 'fence' ? s * 0.8 : s * 0.7;
      const rad = kind === 'fence' ? s : kind === 'pile' ? s * 0.8 : kind === 'pine' ? s * 0.35 : s * 0.4;
      things.push({ kind, mesh, x, z, s, size, rad, gone: false, gain: kind === 'pile' ? s * 0.9 : s * 0.35 });
    }
    let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    // bands down the mountain: what you meet grows with how far you are (and so with how big you should be)
    for (let z = 8; z < L - 18; z += 2.2) {
      const k = z / L, n = 1 + Math.floor(rnd() * 2.2);
      for (let i = 0; i < n; i++) {
        const x = (rnd() * 2 - 1) * (14 + k * 6);
        const r = rnd();
        if (r < 0.1) place('pile', x, z, 0.5 + k * 1.4);
        else if (r < 0.14 && z > 30) place('rock', x, z, 1 + rnd() * 1.2);
        else if (k < 0.25) place(r < 0.6 ? 'bush' : 'sign', x, z, 0.25 + rnd() * 0.3 + k * 1.2);
        else if (k < 0.5) place(r < 0.4 ? 'fence' : r < 0.7 ? 'bush' : 'snowman', x, z, 0.5 + rnd() * 0.6 + k);
        else place(r < 0.55 ? 'pine' : r < 0.75 ? 'snowman' : 'fence', x, z, 0.8 + rnd() * 1.2 + (k - 0.5) * 3);
      }
    }
    // a line of big pines either side, outside the run
    for (let z = 0; z < L + 20; z += 6) for (const sd of [-1, 1]) place('pine', sd * (25 + rnd() * 4), z, 3 + rnd() * 2);

    // ---- the frozen lift at the bottom: the ice block on the wheel, the cable, the chairs with people
    const bottomY = height(0, L);
    const ice = new THREE.Group(); ice.position.set(0, bottomY, L); group.add(ice);
    const iceM = new THREE.MeshPhysicalMaterial({ color: 0x9fd0ff, roughness: 0.12, metalness: 0, transmission: 0, transparent: true, opacity: 0.85, emissive: 0x1a3a5a, emissiveIntensity: 0.5 });
    const block = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 4), iceM); block.position.y = 3; block.castShadow = true; ice.add(block);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.25, 10, 40), new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.8, roughness: 0.35 }));
    wheel.position.set(0, 6.5, 2.5); ice.add(wheel);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.6, 9, 0.6), new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.7 })); tower.position.set(0, 4.5, 3.5); ice.add(tower);
    const cableM = new THREE.LineBasicMaterial({ color: 0x9aa0aa });
    const cableTop = new THREE.Vector3(0, bottomY + 8.9, L + 2.5), cableFar = new THREE.Vector3(0, bottomY + 60, L + 220);
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([cableTop, cableFar]), cableM));
    const chairs = [];
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.6, 0.06), redM); bar.position.y = -0.8; c.add(bar);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.6), new THREE.MeshStandardMaterial({ color: 0x1d1f24 })); seat.position.y = -1.6; c.add(seat);
      for (const sx of [-0.35, 0.35]) { const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.45, 4, 8), new THREE.MeshStandardMaterial({ color: [0xc8231b, 0xc9ccd3, 0x2b3a6a][(i + (sx > 0 ? 1 : 0)) % 3] })); p.position.set(sx, -1.25, 0); c.add(p); }
      chairs.push({ c, u: 0.05 + i * 0.12 }); group.add(c);
    }
    const placeChairs = (shift) => { for (const ch of chairs) { const u = (ch.u + shift) % 1; ch.c.position.copy(cableTop).lerp(cableFar, u); ch.c.rotation.z = Math.sin(performance.now() * 0.001 + ch.u * 9) * 0.05; } };
    placeChairs(0);
    const iceBody = phys.box([6, 3, 2], null, { pos: [0, bottomY + 3, L], kind: 'static' });
    phys.box([40, 0.5, 30], null, { pos: [0, bottomY - 0.5, L + 6], kind: 'static' });

    // ---- the snowball
    const ballMat = new THREE.MeshStandardMaterial({ map: snowTex(kit, 240), roughness: 0.8 });
    const ball = new THREE.Group(); group.add(ball);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), ballMat); core.castShadow = true; ball.add(core);
    const stuck = new THREE.Group(); ball.add(stuck);   // swallowed things ride on the ball
    const st = { x: 0, z: 2, y: 0, vx: 0, vz: 0, vy: 0, r: R0, air: false, started: false, done: false, best: R0, steer: 0 };
    const spin = new THREE.Quaternion(), axis = new THREE.Vector3(), tmp = new THREE.Vector3();
    const keys = new Set();
    let camLast = null;
    const reset = () => { st.y = height(st.x, st.z) + st.r; };
    reset();
    camera.position.set(0, st.y + 5.5, st.z - 6); controls.target.set(0, st.y, st.z + 2.5);

    // the readout: how big the ball is against what the ice needs
    const meter = document.createElement('div'); meter.className = 'w-meter';
    meter.innerHTML = '<span class="w-meter-label">Snowball</span><b class="w-meter-val">0.25 m</b><span class="w-meter-need">Ice needs 3.0 m</span><i class="w-meter-bar"><s></s></i>';
    document.getElementById('w-ui').appendChild(meter);
    const mVal = meter.querySelector('.w-meter-val'), mBar = meter.querySelector('.w-meter-bar s');
    kit.every(() => { mVal.textContent = st.r.toFixed(2) + ' m'; mBar.style.transform = `scaleX(${Math.min(1, st.r / NEED)})`; meter.classList.toggle('ok', st.r >= NEED); });
    const cleanup = () => meter.remove();
    mist.floor = sparks.floor = -1e9;

    function grow(dv) { st.r = Math.cbrt(st.r ** 3 + dv); st.best = Math.max(st.best, st.r); }
    function swallow(t) {
      t.gone = true;
      grow(t.gain ** 3 * 0.5 + 0.01);
      group.remove(t.mesh);
      if (t.kind !== 'pile') {
        // it sticks where it hit, scaled into the ball's frame
        const local = new THREE.Vector3(t.x - st.x, 0.4, t.z - st.z).normalize();
        local.applyQuaternion(core.quaternion.clone().invert());
        t.mesh.position.copy(local.multiplyScalar(0.95)); t.mesh.scale.setScalar(1 / st.r);
        t.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), local.clone().normalize());
        stuck.add(t.mesh);
      }
      const at = new THREE.Vector3(t.x, height(t.x, t.z) + 0.4, t.z);
      mist.burst(at, 20 + t.s * 20, { speed: 2 + t.s, color: [0.9, 0.93, 1], size: 0.25 + t.s * 0.15, life: 1, gravity: 0.6 });
      if (t.kind === 'pine' || t.kind === 'fence' || t.kind === 'sign') sound.play(t.s > 1.5 ? 'tray' : 'box', Math.min(1, 0.4 + t.s * 0.25));
      else if (t.kind === 'snowman') sound.play('box', 0.5);
      if (t.s > 1.4) { kit.shake(0.12 + t.s * 0.05); kit.slow(0.6, 0.25); }
    }
    function knock(t) {
      // too big: the ball bounces off and leaves snow behind
      const nx = st.x - t.x, nz = st.z - t.z, d = Math.hypot(nx, nz) || 1;
      const vn = (st.vx * nx + st.vz * nz) / d;
      if (vn < 0) { st.vx -= 1.6 * vn * nx / d; st.vz -= 1.6 * vn * nz / d; }
      st.x = t.x + nx / d * (t.rad + st.r + 0.02); st.z = t.z + nz / d * (t.rad + st.r + 0.02);
      const lost = t.kind === 'rock' ? 0.14 : 0.08;
      const before = st.r; st.r = Math.max(R0, st.r * (1 - lost));
      mist.burst(new THREE.Vector3(st.x, st.y, st.z), 60, { speed: 4, color: [0.92, 0.95, 1], size: 0.3, life: 1.1, gravity: 0.8 });
      sound.play(t.kind === 'rock' ? 'tray' : 'box', 0.7); kit.shake(0.2);
      if (before - st.r > 0.05) kit.tip(t.kind === 'rock' ? 'A rock. That knocked snow off.' : 'Too big to swallow yet. It knocked snow off.', 2);
    }
    let shattered = false, liftShift = 0, liftOn = false;
    function reachIce() {
      st.done = true;
      if (st.r >= NEED) {
        shattered = true; block.visible = false; phys.remove(iceBody);
        // the block breaks into real pieces that fly
        const shardM = iceM.clone(); shardM.opacity = 0.9;
        for (let i = 0; i < 60; i++) {
          const s = 0.3 + Math.random() * 0.7;
          const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * (0.6 + Math.random()), s * 0.8), shardM); m.castShadow = true; group.add(m);
          const b = phys.box([s / 2, s * 0.4, s * 0.4], m, { pos: [(Math.random() - 0.5) * 11, bottomY + 0.5 + Math.random() * 5.5, L + (Math.random() - 0.5) * 3.5], mass: s * 3, restitution: 0.3, friction: 0.5,
            knock: { min: 3, sound: 'glass', full: 10 } });
          phys.setVel(b, [(Math.random() - 0.5) * 14, 4 + Math.random() * 9, 6 + Math.random() * 10], [Math.random() * 8, Math.random() * 8, Math.random() * 8]);
        }
        sparks.burst(new THREE.Vector3(0, bottomY + 3, L), 400, { speed: 12, color: [0.7, 0.88, 1], size: 0.2, life: 1.6, gravity: 0.6 });
        mist.burst(new THREE.Vector3(0, bottomY + 1, L), 300, { speed: 7, color: [0.9, 0.94, 1], size: 0.8, life: 2.2, gravity: 0.15, grow: 2 });
        sound.play('glass', 1); sound.play('crash', 0.8); kit.shake(1); kit.slow(0.2, 2.2);
        st.vz *= 0.3;
        kit.later(() => { liftOn = true; sound.play('surge', 0.8); kit.look(new THREE.Vector3(0, bottomY + 20, L + 60), 40, 0.6); }, 1800);
        kit.win('The lift is moving.', `A handful of snow at the top, ${st.r.toFixed(1)} metres across at the bottom. Six people are coming down off the mountain.`, 4200);
      } else {
        st.vz = -Math.abs(st.vz) * 0.4; st.vx *= 0.4;
        mist.burst(new THREE.Vector3(st.x, st.y, st.z), 200, { speed: 6, color: [0.92, 0.95, 1], size: 0.5, life: 1.4, gravity: 0.6 });
        sound.play('tray', 1); kit.shake(0.5); kit.slow(0.3, 1);
        kit.fail('The ice held.', `Your snowball was ${st.r.toFixed(2)} metres. The ice needed ${NEED.toFixed(1)}.`,
          st.best > st.r + 0.3 ? 'You were bigger earlier: rocks and things bigger than you knock snow off. Steer round them.' : 'Roll through the deep snow at the sides and the snow piles, not the packed piste in the middle.');
      }
    }

    return {
      start() { st.started = true; kit.tip('A and D steer. Grow on fresh snow; swallow what is smaller than you.', 5); camLast = ball.position.clone(); },
      key(e) {
        if (e.code === 'Space' && !st.air && kit.live) { st.vy = 4 + st.r; st.air = true; }
      },
      test: { st, things, get shattered() { return shattered; }, grow, NEED },
      update(dt) {
        // keys held
        const left = keys.has('KeyA') || keys.has('ArrowLeft'), right = keys.has('KeyD') || keys.has('ArrowRight');
        st.steer += ((right ? 1 : 0) - (left ? 1 : 0) - st.steer) * Math.min(1, dt * 8);
        if (st.started && !st.done && kit.live) {
          // roll downhill: the slope pulls, steering pushes sideways, snow drags
          const e = 0.05, hx = (height(st.x + e, st.z) - height(st.x - e, st.z)) / (2 * e), hz = (height(st.x, st.z + e) - height(st.x, st.z - e)) / (2 * e);
          const g = 9.8 * 0.62;
          st.vx += (-g * hx + st.steer * (7 + st.r * 1.5)) * dt;
          st.vz += (-g * hz) * dt;
          const sp = Math.hypot(st.vx, st.vz), cap = 7 + st.r * 3.2;
          const drag = sp > cap ? 2.5 : 0.25;
          st.vx *= Math.exp(-drag * dt * (st.vx * st.vx / (sp * sp + 1e-6) + 0.2)); st.vz *= Math.exp(-drag * dt * 0.4);
          st.vz = Math.max(st.vz, 0.6);   // it never rolls back up the mountain
          st.x += st.vx * dt; st.z += st.vz * dt;
          st.x = THREE.MathUtils.clamp(st.x, -23, 23);
          // fresh snow on the ball: deep at the sides, little on the piste
          const ground = height(st.x, st.z);
          if (!st.air) {
            const fresh = Math.abs(st.x) < PISTE ? 0.15 : 1;
            const ds = Math.hypot(st.vx, st.vz) * dt;
            grow(fresh * DEPTH * ds * st.r * 2 * 0.75);   // a layer DEPTH deep, the ball's width wide
            if (Math.random() < 0.6) mist.emit(new THREE.Vector3(st.x + (Math.random() - 0.5) * st.r, ground + 0.1, st.z - st.r * 0.8), new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 2, -1 - Math.random() * 2), { color: [0.92, 0.95, 1], size: 0.15 + st.r * 0.12, life: 0.9, gravity: 0.7 });
          }
          // a hop
          if (st.air) { st.vy -= 9.8 * dt; st.y += st.vy * dt; if (st.y <= ground + st.r) { st.y = ground + st.r; st.air = false; st.vy = 0; if (st.r > 1) kit.shake(0.05 * st.r); } }
          else st.y = ground + st.r;
          // what it touches
          for (const t of things) {
            if (t.gone || Math.abs(t.z - st.z) > st.r + 3) continue;
            if (st.air && st.y - st.r > height(t.x, t.z) + t.s * 1.2) continue;
            const d = Math.hypot(t.x - st.x, t.z - st.z);
            if (d < st.r + t.rad) { if (t.size < st.r * 0.92) swallow(t); else knock(t); }
          }
          if (st.z + st.r > L - 2) reachIce();
        }
        // pose the ball: its size, its position, its roll
        ball.position.set(st.x, st.y, st.z); core.scale.setScalar(st.r); stuck.scale.setScalar(st.r);
        tmp.set(st.vx, 0, st.vz); const sp = tmp.length();
        if (sp > 0.01) { axis.set(st.vz, 0, -st.vx).normalize(); spin.setFromAxisAngle(axis, (sp * dt) / st.r); core.quaternion.premultiply(spin); stuck.quaternion.copy(core.quaternion); }
        // the camera follows: it keeps its angle (the player can orbit) but rides along and backs off as the ball grows
        if (camLast) {
          const d = ball.position.clone().sub(camLast);
          camera.position.add(d); controls.target.add(d); camLast.copy(ball.position);
          const off = camera.position.clone().sub(controls.target), want = 8 + st.r * 5.5;
          if (!shattered) {
            off.setLength(off.length() + (want - off.length()) * Math.min(1, dt * 1.5));
            // keep looking down on the ball, so what is coming is not hidden behind it
            const minY = off.length() * 0.5; if (off.y < minY) off.y += (minY - off.y) * Math.min(1, dt * 2);
            camera.position.copy(controls.target).add(off);
          }
          controls.target.y += (st.y + st.r * 0.9 - controls.target.y) * Math.min(1, dt * 4);
        }
        moon.position.set(st.x - 30, st.y + 60, st.z - 20); moon.target.position.set(st.x, st.y, st.z + 5);
        if (liftOn) { liftShift += dt * 0.02; placeChairs(liftShift); wheel.rotation.z -= dt * 0.8; } else placeChairs(0);
        // falling snow round the camera
        for (let i = 0; i < 2; i++) sparks.emit(new THREE.Vector3(st.x + (Math.random() - 0.5) * 40, st.y + 4 + Math.random() * 10, st.z + 4 + Math.random() * 40), new THREE.Vector3(0.4, -1.5, 0), { color: [0.35, 0.38, 0.45], size: 0.035, life: 6, gravity: 0 });
      },
      idle() { },
      down() { },
      keysDown(e, on) { if (on) keys.add(e.code); else if (e.code === '*') keys.clear(); else keys.delete(e.code); },
      dispose: cleanup,
    };
  },
};
