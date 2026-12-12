import * as THREE from 'three';
import { LANE, ROAD } from './street.js';

// The small things on Loom Street. Each one is a little cause with a bigger, visible effect: the theme of the game
// played out in the open, so the street teaches it before any chapter does. Each is found once for coins, and every
// one can be set off again for the fun of it.
//
// A thing: { id, at: Vector3, r: reach in metres, prompt(): text or null, use(), tick(dt, t) }.
// ctx: { scene, group, physics, play, player, partner, talk, sound, bursts, found(id, coins, why), shot(pos, look, secs),
//        slow(secs, scale), lines(id) }

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));

// ---------------------------------------------------------------------------------------------- the cone and the van
export function coneAndVan(ctx, street) {
  const { group, physics, sound, bursts } = ctx;
  // a traffic cone, built here: orange with two reflective bands
  const cone = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: 0xff4a12, roughness: 0.55, emissive: 0x2a0800 });
  const band = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.3, emissive: 0x222222 });
  const baseM = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }));
  baseM.position.y = 0.02; cone.add(baseM);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.17, 0.66, 20), orange); body.position.y = 0.37; cone.add(body);
  for (const [y, r0, r1] of [[0.48, 0.075, 0.095], [0.3, 0.12, 0.14]]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, 0.08, 20), band); b.position.y = y; cone.add(b); }
  cone.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  group.add(cone);
  const home = v3(-2, 0.02, -ROAD - 0.55);
  cone.position.copy(home);
  let coneState = 'kerb', coneT = 0, from = home.clone(), to = home.clone();
  const inLane = () => coneState === 'road' || coneState === 'flying';

  // the van: a delivery van with a load strapped to the roof rack
  const van = new THREE.Group(); group.add(van);
  const body3d = street.models.van(); van.add(body3d);
  body3d.rotation.y = Math.PI / 2;   // the model faces +z; the van drives east (+x)
  const size = new THREE.Box3().setFromObject(body3d).getSize(new THREE.Vector3());
  const len = Math.max(size.x, size.z), tall = size.y;   // measured before the turn is applied, so take the long side
  const rack = new THREE.Mesh(new THREE.BoxGeometry(len * 0.62, 0.05, 1.5), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.8, roughness: 0.4 }));
  rack.position.set(-len * 0.05, tall + 0.03, 0); van.add(rack);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.62), new THREE.MeshStandardMaterial({ color: 0xb01818, roughness: 0.6 }));
  strap.position.set(-len * 0.05, tall + 0.62, 0); van.add(strap);
  const load = [];
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9 });
  const loadSpots = [[-0.9, 0, -0.35], [-0.9, 0, 0.35], [-0.2, 0, -0.35], [-0.2, 0, 0.35], [0.5, 0, 0], [-0.55, 1, 0], [0.15, 1, 0]];
  for (const [x, l, z] of loadSpots) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.6), boxMat);
    b.castShadow = true;
    b.position.set(x * len / 5.4, tall + 0.27 + l * 0.43, z);
    van.add(b); load.push({ mesh: b, home: b.position.clone(), body: null });
  }
  // lights: headlamps (one spot light for both), brake lights and hazards
  const head = new THREE.SpotLight(0xfff2dd, 60, 26, 0.55, 0.6, 1.6); head.position.set(len / 2, 0.8, 0); van.add(head);
  const aim = new THREE.Object3D(); aim.position.set(len / 2 + 8, 0, 0); van.add(aim); head.target = aim;
  const lamp = (x, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.22), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, 0.85, z); van.add(m); return m; };
  const heads = [lamp(len / 2 + 0.01, -0.7, new THREE.Color(3, 2.8, 2.5)), lamp(len / 2 + 0.01, 0.7, new THREE.Color(3, 2.8, 2.5))];
  const tails = [lamp(-len / 2 - 0.01, -0.75, 0x330000), lamp(-len / 2 - 0.01, 0.75, 0x330000)];
  const hazards = [lamp(len / 2 - 0.05, -0.92, 0x221100), lamp(len / 2 - 0.05, 0.92, 0x221100), lamp(-len / 2 + 0.05, -0.92, 0x221100), lamp(-len / 2 + 0.05, 0.92, 0x221100)];
  void heads;

  const CRUISE = 8.0, START = -62, END = 62;
  const st = { x: START, z: LANE, v: CRUISE, mode: 'drive', wait: 4, hazard: false, spilled: false, roofed: true, stopT: 0, swerve: 0 };
  van.position.set(st.x, 0, st.z);
  const driver = { id: 'driver', root: van, height: tall - 0.2 };   // speech bubbles hang over the cab

  function spill() {
    // the strap was all that held it: the van stops, the load does not
    st.spilled = true; st.roofed = false; strap.visible = false;
    sound.play('snap', 1); sound.play('slide', 0.9);
    const vel = [st.v, 0.6, 0];
    for (const it of load) {
      const w = it.mesh.getWorldPosition(new THREE.Vector3());
      van.remove(it.mesh); group.add(it.mesh); it.mesh.position.copy(w);
      it.body = physics.addBody([0.31, 0.21, 0.3], w.toArray(), [0, 0, 0, 1], { mass: 6, friction: 0.55, restitution: 0.2, damping: 0.08, spin: 0.2 });
      physics.release(it.body, [vel[0] * (0.9 + Math.random() * 0.25), vel[1] + Math.random() * 1.2, (Math.random() - 0.5) * 2.2], [(Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, -2 - Math.random() * 3]);
      it.hit = false;
    }
  }
  function reload() {
    for (const it of load) {
      if (it.body) { physics.put(it.body, v3(0, -50, 0), new THREE.Quaternion()); physics.hold(it.body); it.body = null; }
      group.remove(it.mesh); van.add(it.mesh); it.mesh.position.copy(it.home); it.mesh.quaternion.identity();
    }
    strap.visible = true; st.roofed = true; st.spilled = false;
  }
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  const onScreen = (o) => { const w = o.getWorldPosition(new THREE.Vector3()).project(ctx.camera); return w.z < 1 && Math.abs(w.x) < 1.1 && Math.abs(w.y) < 1.1; };

  // something in the lane ahead of the van: how far, or Infinity
  function ahead() {
    const front = st.x + len / 2;
    let best = Infinity;
    const check = (x, z, pad = 1.3) => { if (Math.abs(z - st.z) < pad && x > front - 0.2 && x - front < best) best = x - front; };
    for (const a of ctx.play.actors) if (a.root.visible) check(a.pos.x, a.pos.z, 1.5);
    if (inLane()) check(cone.position.x, cone.position.z, 1.2);
    if (st.spilled) for (const it of load) if (it.body) check(it.mesh.position.x, it.mesh.position.z, 1.4);
    return best;
  }

  let blink = 0;
  function tick(dt, t) {
    // the cone, kicked or set back
    if (coneState === 'flying' || coneState === 'back') {
      coneT += dt / (coneState === 'flying' ? 0.75 : 0.5);
      const k = Math.min(1, coneT);
      cone.position.lerpVectors(from, to, k); cone.position.y = 0.02 + Math.sin(k * Math.PI) * (coneState === 'flying' ? 0.55 : 0.3);
      if (coneState === 'flying') { cone.rotation.z = -k * Math.PI * 2.5; cone.rotation.x = k * 0.6; }
      else { cone.rotation.z *= 1 - k; cone.rotation.x *= 1 - k; }
      if (k >= 1) {
        if (coneState === 'flying') { coneState = 'road'; cone.rotation.set(0.15, 0.4, -Math.PI / 2); cone.position.y = 0.17; sound.play('box', 0.8); }
        else { coneState = 'kerb'; cone.rotation.set(0, 0, 0); cone.position.copy(home); sound.play('early', 0.6); }
      }
    }
    // the van
    const gap = ahead();
    if (st.mode === 'wait') {
      st.wait -= dt;
      if (st.wait <= 0) { st.mode = 'drive'; st.x = START; st.v = CRUISE; st.z = LANE; if (!st.roofed && !st.spilled) reload(); }
      van.visible = st.mode !== 'wait';
    } else if (st.mode === 'drive') {
      van.visible = true;
      // the cone on a loaded van: the driver sees it late, swerves and stamps on the brake, and the strap goes
      if (inLane() && st.roofed && gap < 9 && gap > 2) { st.mode = 'skid'; st.swerve = 0; ctx.onSkid?.(van.position.clone()); }
      else {
        // otherwise: ease off for anything in the lane, stop short of it, and wait
        const want = gap < 3.2 ? 0 : gap < 14 ? CRUISE * (gap - 3.2) / 10.8 : CRUISE;
        st.v += Math.max(-6 * dt, Math.min(3 * dt, want - st.v));
        if (st.v < 0.05 && gap < 3.5) { st.stopT += dt; if (st.stopT > 1.6 && !st.spilled) { st.stopT = -6; ctx.talk.say([[driver, Math.random() < 0.5 ? 'Out of the road, please.' : 'Come on, I have forty more drops tonight.', { name: 'Driver' }]]); } }
      }
    } else if (st.mode === 'skid') {
      st.v = Math.max(0, st.v - 9.5 * dt);
      st.swerve = Math.min(1, st.swerve + dt * 2.2);
      st.z = LANE + Math.sin(st.swerve * Math.PI) * 0.9;
      van.rotation.y = -Math.cos(st.swerve * Math.PI) * 0.12 * (st.v / CRUISE);
      if (!st.spilled && st.v < CRUISE * 0.85) spill();
      if (st.v <= 0) { st.mode = 'hazard'; st.stopT = 0; st.hazard = true; van.rotation.y = 0; sound.play('locked', 0.8); ctx.onSpilled?.(); }
    } else if (st.mode === 'hazard') {
      st.stopT += dt;
      // when nobody is looking, the driver has picked the boxes up, and goes; the cone is back on the kerb
      const cleared = st.stopT > 14 && load.every((it) => !onScreen(it.mesh)) && !onScreen(van);
      if (cleared) { reload(); st.hazard = false; st.mode = 'drive'; st.v = 0; if (coneState === 'road') { coneState = 'kerb'; cone.position.copy(home); cone.rotation.set(0, 0, 0); } }
    }
    if (st.mode !== 'wait') {
      st.x += st.v * dt;
      if (st.mode === 'drive') st.z += (LANE - st.z) * Math.min(1, dt * 2);
      van.position.set(st.x, 0, st.z);
      if (st.x > END) { st.mode = 'wait'; st.wait = 9 + Math.random() * 8; van.visible = false; }
    }
    // brake lights glow when slowing, hazards blink when stopped
    const braking = st.mode === 'skid' || (st.mode === 'drive' && st.v < CRUISE - 0.5);
    for (const m of tails) m.material.color.setRGB(braking ? 3 : 0.35, 0, 0);
    blink += dt;
    const on = st.hazard && (blink % 0.9) < 0.45;
    for (const m of hazards) m.material.color.setRGB(on ? 3 : 0.13, on ? 1.4 : 0.06, 0);
    // the fallen load
    for (const it of load) if (it.body) {
      physics.pose(it.body, p, q); it.mesh.position.copy(p); it.mesh.quaternion.copy(q);
      if (!it.hit && p.y < 0.4) { it.hit = true; sound.play(Math.random() < 0.5 ? 'box' : 'tray', 0.9); bursts.water(p.clone().setY(0.05), 24, 1.6); }
    }
    void t;
  }

  return [{
    id: 'cone', at: cone.position, r: 1.6,
    prompt: () => (coneState === 'kerb' ? 'E  kick the cone into the road' : coneState === 'road' && st.mode !== 'hazard' ? 'E  set the cone back on the kerb' : null),
    use() {
      if (coneState === 'kerb') {
        from = cone.position.clone(); to = v3(Math.max(-30, Math.min(30, ctx.player.pos.x + 0.6)), 0.02, LANE + 0.3);
        coneState = 'flying'; coneT = 0; sound.play('slide', 0.5); ctx.act(ctx.player, 'reach', 0.9);
        ctx.lines('cone');
      } else if (coneState === 'road') { from = cone.position.clone(); to = home.clone(); coneState = 'back'; coneT = 0; ctx.act(ctx.player, 'reach', 0.9); }
    },
    tick,
    van, st, driver, cone, spillNow: () => { if (!st.spilled) spill(); },
  }];
}

// ------------------------------------------------------------------------- the junction box, the lamps and the pigeons
export function junction(ctx, street) {
  const { group, sound, bursts } = ctx;
  const boxM = street.models.junction(); boxM.position.set(4, 0.02, -11.95); group.add(boxM);
  ctx.solid?.('junction', 4, 0.7, -11.95, 0.45, 0.7, 0.3);
  // a hand-lettered note taped to it
  const lamps = street.lamps;
  let state = 'off', t0 = 0, order = [];
  // the pigeons: a row on the wire between two north lamps. Instanced: one draw for bodies, one for wings.
  const N = 14;
  const bodyG = new THREE.SphereGeometry(0.09, 8, 6); bodyG.scale(1.5, 0.9, 0.9);
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.08, 0, 0.26, 0.1, 0, 0.18], 3)); wingG.computeVertexNormals();
  const pm = new THREE.MeshStandardMaterial({ color: 0x5b5d66, roughness: 0.8, side: THREE.DoubleSide });
  const bodies = new THREE.InstancedMesh(bodyG, pm, N), wingsL = new THREE.InstancedMesh(wingG, pm, N), wingsR = new THREE.InstancedMesh(wingG, pm, N);
  for (const m of [bodies, wingsL, wingsR]) { m.frustumCulled = false; group.add(m); }
  // the wire: a sagging cable from the lamp at x -18 to the one at x 8, on the north side
  const A = v3(-18, 6.05, -4.95), B = v3(8, 6.05, -4.95);
  const wireAt = (s) => v3(A.x + (B.x - A.x) * s, A.y - Math.sin(s * Math.PI) * 0.55, A.z);
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => wireAt(i / 15))), 40, 0.012, 4), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.6 }));
  group.add(wire);
  const birds = Array.from({ length: N }, (_, i) => { const s = 0.18 + (i / N) * 0.7 + Math.random() * 0.03; const perch = wireAt(s).add(v3(0, 0.08, 0)); return { perch, p: perch.clone(), v: v3(0, 0, 0), yaw: Math.random() * 6, flap: Math.random() * 6, state: 'sit', t: 0, delay: Math.random() * 0.4 }; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = v3(1, 1, 1), E = new THREE.Euler();
  function scare(from) {
    for (const b of birds) if (b.state === 'sit') {
      b.state = 'fly'; b.t = -b.delay;
      const away = b.p.clone().sub(from).setY(0).normalize();
      b.v.set(away.x * 3 + (Math.random() - 0.5) * 2, 3.2 + Math.random() * 1.6, away.z * 2 + (Math.random() - 0.5) * 2);
    }
    sound.play('slide', 0.35);
  }
  let rest = 0;
  function tickBirds(dt) {
    let all = true;
    birds.forEach((b, i) => {
      if (b.state === 'fly') {
        b.t += dt; all = false;
        if (b.t > 0) { b.p.addScaledVector(b.v, dt); b.v.y += 0.6 * dt; b.flap += dt * 22; b.yaw = Math.atan2(b.v.x, b.v.z); }
        if (b.t > 9) { b.state = 'gone'; }
      } else if (b.state === 'back') {
        all = false; b.t += dt;
        const k = ease(b.t / 3);
        b.p.lerpVectors(b.from, b.perch, k); b.flap += dt * (k < 0.9 ? 18 : 4); b.yaw = Math.atan2(b.perch.x - b.from.x, b.perch.z - b.from.z);
        if (k >= 1) { b.state = 'sit'; b.yaw = Math.random() * 6; }
      } else if (b.state === 'sit') { b.flap = 0; b.p.copy(b.perch); }
      const open = b.state === 'sit' ? 0.05 : Math.sin(b.flap) * 0.9;
      const visible = b.state !== 'gone';
      S.setScalar(visible ? 1 : 0);
      Q.setFromEuler(E.set(0, b.yaw, 0)); M.compose(b.p, Q, S); bodies.setMatrixAt(i, M);
      Q.setFromEuler(E.set(0, b.yaw, open + 0.15)); M.compose(b.p, Q, S); wingsL.setMatrixAt(i, M);
      Q.setFromEuler(E.set(0, b.yaw + Math.PI, open + 0.15)); M.compose(b.p, Q, S); wingsR.setMatrixAt(i, M);
    });
    bodies.instanceMatrix.needsUpdate = wingsL.instanceMatrix.needsUpdate = wingsR.instanceMatrix.needsUpdate = true;
    // they come back to the wire a while later
    if (birds.every((b) => b.state === 'gone')) { rest += dt; if (rest > 25) { rest = 0; for (const b of birds) { b.state = 'back'; b.t = 0; b.from = b.perch.clone().add(v3((Math.random() - 0.5) * 30, 8 + Math.random() * 4, (Math.random() - 0.5) * 10)); } } }
    void all;
  }
  const setLamp = (l, k) => { l.light.intensity = 55 * k; l.pool.material.opacity = 0.55 * k; l.head.material.color.setRGB(0.05 + 2.95 * k, 0.05 + 2.15 * k, 0.05 + 1.35 * k); };
  // a dying lamp: the dead ones are not quite dead, one of them buzzes faintly
  let buzz = 0;
  function tick(dt, t) {
    tickBirds(dt);
    if (state === 'off') {
      buzz += dt;
      const l = lamps.find((x) => x.x === 8);
      const f = Math.sin(buzz * 37) > 0.94 ? 0.25 : 0; setLamp(l, f);
    }
    if (state === 'waking') {
      const e = t - t0;
      let done = true;
      order.forEach((l, i) => {
        const s = e - 0.9 - i * 0.55;
        if (s < 0) { done = false; return; }
        // each one stutters on, the way sodium and LED drivers do: a few flickers, then full
        const k = s > 0.6 ? 1 : (Math.sin(s * 60) > 0 ? 0.6 : 0.05) * (s / 0.6);
        setLamp(l, k);
        if (!l.woke) { l.woke = true; sound.play('switch', 0.5); bursts.sparks(l.pos.clone().add(v3(0, -0.1, 0)), 22, 1.6); if (l.x === 8 || l.x === -18) scare(l.pos); }
        if (s < 0.6) done = false;
      });
      if (done) { state = 'on'; for (const l of lamps) setLamp(l, 1); }
    }
    void t;
  }
  return [{
    id: 'junction', at: v3(4, 0, -11.3), r: 1.4,
    prompt: () => (state === 'off' ? 'E  throw the switch in the junction box' : state === 'on' ? 'E  switch the street lights off again' : null),
    use(t) {
      ctx.act(ctx.player, 'reach', 0.9);
      if (state === 'off') {
        state = 'waking'; t0 = t;
        sound.play('locked', 0.9); sound.play('surge', 0.7);
        bursts.sparks(v3(4, 1.1, -11.6), 40, 2.2);
        order = lamps.filter((l) => !l.lit).sort((a, b) => Math.hypot(a.x - 4, a.side * 5 + 12) - Math.hypot(b.x - 4, b.side * 5 + 12));
        for (const l of order) l.woke = false;
        ctx.lines('junction');
        ctx.shot(v3(-6, 1.6, -1.5), v3(14, 4.5, -3), 4.2);
      } else if (state === 'on') {
        state = 'off'; sound.play('switch', 0.8);
        for (const l of lamps) if (!l.lit) setLamp(l, 0);
      }
    },
    tick,
    scare,
  }];
}

// ------------------------------------------------------------------- the trolley, the ramp, the barrier and the beacon
export function trolley(ctx, street) {
  const { group, sound, bursts } = ctx;
  const tr = street.models.trolley(); group.add(tr);
  const top = v3(16.5, 0.02, 8.05);
  tr.position.copy(top); tr.rotation.y = 0;
  const { pivot, beacon, beaconLight, slope } = street.ramp;
  let state = 'top', s = 0, v = 0, t1 = 0, armA = 0, armV = 0;
  const yAt = (z) => (z < 8.5 ? 0.02 : -(z - 8.5) * Math.tan(slope));
  function tick(dt) {
    if (state === 'rolling') {
      // down an 10 degree slope, gravity less rolling resistance
      v += (9.81 * Math.sin(slope) - 0.25) * dt * (tr.position.z > 8.5 ? 1 : 0) + (tr.position.z <= 8.5 ? 1.2 * dt : 0);
      tr.position.z += v * dt; tr.position.y = yAt(tr.position.z);
      tr.rotation.x = tr.position.z > 8.5 ? slope : 0;
      tr.rotation.y = Math.sin(tr.position.z * 1.7) * 0.05 * Math.min(1, v / 3);   // a wobbly castor
      if (tr.position.z > 15.25) {
        state = 'hit'; t1 = 0; sound.play('crash', 1); sound.play('bang', 0.8);
        bursts.sparks(v3(16.2, yAt(15.4) + 0.9, 15.4), 50, 2.4);
        armV = 5.5; v *= 0.25; ctx.lines('trolley');
      }
    } else if (state === 'hit') {
      t1 += dt;
      tr.position.z += v * dt; v *= Math.max(0, 1 - dt * 3); tr.position.y = yAt(tr.position.z);
      if (t1 > 0.15 && tr.rotation.z > -1.3) tr.rotation.z -= dt * 4.5;   // it tips onto its side
      if (t1 > 0.45 && !tr.userData.down) { tr.userData.down = true; sound.play('pans', 0.8); }
    }
    // the barrier arm: knocked up past its catch, it swings and stays up; the beacon turns
    if (armV !== 0 || armA > 0) {
      armV -= 3.2 * Math.cos(armA) * dt; armA += armV * dt;
      if (armA > 1.5) { armA = 1.5; armV = -armV * 0.25; }
      if (armA < 0) { armA = 0; armV = 0; }
      if (armA > 1.2 && Math.abs(armV) < 0.4) { armV = 0; armA = 1.45; }
      pivot.rotation.z = armA;
    }
    const alarm = state === 'hit' || state === 'still';
    if (alarm) {
      t1 += 0;
      const ph = (performance.now() / 1000) * 5;
      beaconLight.intensity = 14 * (0.5 + 0.5 * Math.sin(ph)); beacon.material.color.setRGB(3 * (0.6 + 0.4 * Math.sin(ph)), 1.4 * (0.6 + 0.4 * Math.sin(ph)), 0);
      if (state === 'hit' && t1 > 3) state = 'still';
    }
  }
  return [{
    id: 'trolley', at: v3(16.5, 0, 7.6), r: 1.5,
    prompt: () => (state === 'top' ? 'E  give the loose trolley a nudge' : state === 'still' ? 'E  wheel the trolley back up' : null),
    use() {
      ctx.act(ctx.player, 'reach', 0.9);
      if (state === 'top') { state = 'rolling'; v = 0.6; sound.play('slide', 0.6); ctx.shot(v3(19.2, 2.1, 6.6), v3(15.8, -1.0, 15.2), 5.6); }
      else if (state === 'still') {
        state = 'top'; tr.position.copy(top); tr.rotation.set(0, 0, 0); tr.userData.down = false; v = 0;
        armA = 0; armV = 0; pivot.rotation.z = 0; beaconLight.intensity = 0; beacon.material.color.setRGB(0.27, 0.13, 0);
        sound.play('locked', 0.7);
      }
    },
    tick,
  }];
}

// -------------------------------------------------------------- the bent downpipe, the sparking box and the gym's sign
export function downpipe(ctx, street) {
  const { group, sound, bursts } = ctx;
  const X = -5, Z = 12.75;
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.6 });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8.8, 12), pipeMat); pipe.position.set(X, 7.2, Z); group.add(pipe);
  // the shoe at the bottom of the pipe, knocked crooked: it pours on the box instead of into the drain
  const shoeP = new THREE.Group(); shoeP.position.set(X, 2.8, Z); group.add(shoeP);
  const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.6, 12), pipeMat); shoe.position.set(0, -0.3, 0); shoeP.add(shoe);
  let bent = 1;   // 1: aimed at the box; 0: straight down into the gully
  const box3 = street.models.power(); box3.position.set(X - 0.55, 1.1, 12.85); box3.rotation.y = Math.PI; group.add(box3);
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), pipeMat); conduit.position.set(X - 0.55, 0.55, 12.9); group.add(conduit);
  const gully = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.3), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, metalness: 0.9, roughness: 0.4 })); gully.position.set(X, 0.03, 12.75); group.add(gully);
  ctx.solid?.('pipe', X - 0.3, 1, 12.75, 0.5, 1, 0.2);
  // a caged bulkhead lamp over the box, so the spot can be seen from the street
  const bulk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 1.6) })); bulk.position.set(X + 0.7, 3.1, 12.92); group.add(bulk);
  const bl = new THREE.PointLight(0xffd8a8, 9, 7, 1.7); bl.position.set(X + 0.6, 3.0, 12.4); group.add(bl);
  // the falling water: a stream of drops, drawn as one set of points
  const N = 160, pos = new Float32Array(N * 3), drops = Array.from({ length: N }, () => ({ t: Math.random(), x: 0, z: 0 }));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stream = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9fb8d0, size: 0.035, transparent: true, opacity: 0.8, depthWrite: false })); stream.frustumCulled = false; group.add(stream);
  const gym = street.signs.gym;
  let nextSpark = 1, state = 'bad', flick = 0, glow = 1;
  function tick(dt) {
    // the shoe turns between its two aims
    const want = state === 'bad' ? 1 : 0;
    bent += (want - bent) * Math.min(1, dt * 5);
    shoeP.rotation.z = bent * 0.75;
    const out = v3(X - Math.sin(bent * 0.75) * 0.6, 2.8 - Math.cos(bent * 0.75) * 0.6, Z);
    const land = bent > 0.5 ? 1.92 : 0.05;
    for (let i = 0; i < N; i++) {
      const d = drops[i]; d.t += dt * (1.3 + (i % 7) * 0.05);
      if (d.t > 1) { d.t -= 1; d.x = (Math.random() - 0.5) * 0.05; d.z = (Math.random() - 0.5) * 0.05; }
      const fall = out.y - land, y = out.y - fall * d.t * d.t;
      pos[i * 3] = out.x + d.x - bent * 0.25 * d.t; pos[i * 3 + 1] = y; pos[i * 3 + 2] = out.z + d.z;
    }
    geo.attributes.position.needsUpdate = true;
    if (state === 'bad') {
      nextSpark -= dt;
      if (nextSpark <= 0) {
        nextSpark = 1.2 + Math.random() * 2.4;
        bursts.sparks(v3(X - 0.55, 1.95, 12.5), 34, 2.2); sound.play('spark', 0.7);
        flick = 0.5;
      }
      // the gym sign shares the box's circuit: every spark, it stutters
      if (flick > 0) { flick -= dt; glow = Math.sin(flick * 80) > 0 ? 0.15 : 0.8; } else glow = 0.75 + Math.sin(performance.now() / 70) * 0.05;
    } else { glow += (1 - glow) * Math.min(1, dt * 4); }
    gym.userData.set(glow);
    if (Math.random() < dt * 6) bursts.water(v3(out.x - bent * 0.25, land + 0.02, Z - 0.05), 3, 0.8);
  }
  return [{
    id: 'downpipe', at: v3(X, 0, 12.0), r: 1.5,
    prompt: () => (state === 'bad' ? 'E  knock the bent pipe straight' : 'E  bend the pipe back'),
    use() {
      ctx.act(ctx.player, 'reach', 0.9);
      sound.play('bang', 0.6);
      state = state === 'bad' ? 'good' : 'bad';
      if (state === 'good') ctx.lines('downpipe');
    },
    tick,
  }];
}

// ------------------------------------------------------------------------------------------- the phone in the puddle
export function phone(ctx) {
  const { group, sound } = ctx;
  const ph = new THREE.Group();
  const caseM = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.009, 0.155), new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.3, metalness: 0.5 }));
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.142), screenMat); scr.rotation.x = -Math.PI / 2; scr.position.y = 0.005;
  ph.add(caseM, scr); group.add(ph);
  const glow = new THREE.PointLight(0x9ec4ff, 0, 1.6, 2); glow.position.set(0, 0.12, 0); ph.add(glow);
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.9 }));
  puddle.rotation.x = -Math.PI / 2; puddle.position.set(-20.4, 0.025, 10.0); group.add(puddle);
  const spot = v3(-20.3, 0.04, 10.05);
  ph.position.copy(spot); ph.rotation.y = 0.7;
  let state = 'lost', buzz = 0;
  let hand = null;
  ctx.player.root.traverse((o) => { if (!hand && /R_Hand$/.test(o.name)) hand = o; });
  function tick(dt) {
    buzz += dt;
    if (state === 'lost') {
      // it rings every few seconds: the screen lights, it buzzes across the wet slab
      const ring = (buzz % 6) < 2.2;
      screenMat.color.setRGB(ring ? 1.2 : 0.02, ring ? 1.5 : 0.02, ring ? 2.2 : 0.03);
      glow.intensity = ring ? 1.4 : 0;
      ph.position.x = spot.x + (ring ? Math.sin(buzz * 90) * 0.003 : 0);
      if (ring && (buzz % 6) < dt * 1.5) sound.play('early', 0.5);
    }
    if (state === 'held' && hand) {
      hand.getWorldPosition(ph.position); ph.position.y -= 0.02;
      ph.rotation.set(0, ctx.player.facing ?? 0, 0);
    }
  }
  return [{
    id: 'phone', at: spot, r: 1.3,
    prompt: () => (state === 'lost' ? 'E  pick up the ringing phone' : null),
    use() {
      state = 'held'; glow.intensity = 0; screenMat.color.setRGB(0.3, 0.4, 0.6);
      ctx.act(ctx.player, 'reach', 0.9); sound.play('early', 0.7);
      ctx.lines('phone');
      if (!hand) ph.visible = false;
    },
    tick,
    get held() { return state === 'held'; },
    give() { state = 'given'; ph.visible = false; },
  }];
}
