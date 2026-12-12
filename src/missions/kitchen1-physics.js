import * as THREE from 'three';
import { Physics } from '../engine/physics.js';

// The kitchen chain as real physics. The tray, the skillet, the peg and the pot rack are Jolt rigid bodies with mass,
// friction and bounce; the steam lever and the breaker handle are sprung hinges that overshoot and settle; the copper
// pans swing on their hooks. Jolt is deterministic, so the chain is simulated from its first frame for a given set
// of cuts and kept: any moment of it can be shown again, forwards or backwards (the rewind after a miss).
const STEP = 1 / 60;
const G = 9.81;

// half size and centre offset of an object, measured in its own axes
function boxOf(o) {
  const q = o.quaternion.clone();
  o.quaternion.identity(); o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o, true);
  o.quaternion.copy(q); o.updateMatrixWorld(true);
  const wp = o.getWorldPosition(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3()).sub(wp), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  return { half: [Math.max(h.x, 0.012), Math.max(h.y, 0.012), Math.max(h.z, 0.012)], offset: c };
}

// a hinge with a spring and a hard stop: thrown, it swings past, bounces off its stop and settles
function hinge(k = 520, c = 11, bounce = 0.35) {
  return {
    a: 0, w: 0, target: 0,
    step(dt, stop) {
      this.w += (k * (this.target - this.a) - c * this.w) * dt;
      this.a += this.w * dt;
      if (stop !== undefined && Math.sign(stop) * (this.a - stop) > 0) { this.a = stop; this.w = -this.w * bounce; }
    },
  };
}

export function makeChainPhysics({ room, T, P, parts, rackPivot, fall, leverSwing, breakerSwing, skilletTo, trayTo }) {
  // A small world of its own: the worktops, the floor and the stop the skillet hits. People are not in it, so a run
  // of the chain never depends on where anyone stood.
  const world = new Physics(room.data, { walls: false });
  const isl = room.data.island;
  room.group.updateMatrixWorld(true);

  const bodyFor = (o, opts) => {
    const b = boxOf(o);
    const p = o.getWorldPosition(new THREE.Vector3()), q = o.getWorldQuaternion(new THREE.Quaternion());
    const centre = b.offset.clone().applyQuaternion(q).add(p);
    const body = world.addBody(b.half, centre.toArray(), [q.x, q.y, q.z, q.w], { kind: 'kinematic', ...opts });
    return { o, body, offset: b.offset, p0: p.clone(), q0: q.clone(), c0: centre.clone(), half: b.half };
  };

  const tray = bodyFor(parts.tray, { mass: 0.35, friction: 0.35, restitution: 0.3 });
  const skillet = bodyFor(P.skillet, { mass: 2.4, friction: 0.015, restitution: 0.08, spin: 0.6 });   // Grace has just wiped the top: wet stone, a greasy pan
  const peg = bodyFor(parts.peg, { mass: 0.15, friction: 0.5, restitution: 0.45 });
  // the rack, with everything that hangs from it, is one body about its own frame
  const rb = boxOf(P.pot_rack);
  const rackQ = new THREE.Quaternion(), rackP = rackPivot.getWorldPosition(new THREE.Vector3());
  const rackCentre = P.pot_rack.getWorldPosition(new THREE.Vector3()).add(rb.offset.clone().applyQuaternion(P.pot_rack.getWorldQuaternion(new THREE.Quaternion())));
  const rack = { body: world.addBody(rb.half, rackCentre.toArray(), [0, 0, 0, 1], { kind: 'kinematic', mass: 14, restitution: 0.1 }), offset: rackCentre.clone().sub(rackP), p0: rackP.clone() };

  // the skillet slides until it hits the espresso machine's foot, under the lever
  const from = skillet.c0.clone(), u = skilletTo.clone().sub(P.skillet.position).setY(0);
  const dist = u.length(); u.normalize();
  const reach = Math.hypot(skillet.half[0], skillet.half[2]);   // the skillet may arrive turned any way
  const stopAt = skilletTo.clone().add(skillet.c0).sub(skillet.p0).setY(isl.top + 0.08).addScaledVector(u, reach + 0.04);
  world.fixed(0.03, 0.08, 0.2, stopAt.x, stopAt.y, stopAt.z, Math.atan2(-u.z, u.x), 0.4);   // thin along the way it slides

  const pans = ['pan_a', 'pan_b', 'pan_c', 'pan_d', 'pan_e', 'pan_f', 'pan_g'].map((n) => P[n]).filter(Boolean).map((o, i) => {
    const b = new THREE.Box3().setFromObject(o, true);
    const hook = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
    const len = Math.max(0.12, (b.max.y - b.min.y) * 0.55);
    const local = rackPivot.worldToLocal(hook.clone());
    return { o, i, hook: local, len, p0: o.position.clone(), q0: o.quaternion.clone(), ax: 0, az: 0, wx: 0, wz: 0 };
  });

  const N = Math.ceil((T.freeze + 3.5) / STEP) + 2;
  const SLOTS = 4 * 7 + 2 + pans.length * 2;
  const cache = new Map();
  let skilletPush = null;   // worked out once: the push that brings the skillet to the lever exactly on the beat

  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  const resetAll = () => {
    for (const b of [tray, skillet, peg]) { world.hold(b.body); world.put(b.body, b.c0, b.q0); }
    world.hold(rack.body); world.put(rack.body, rack.p0.clone().add(rack.offset), rackQ.identity());
  };

  // run the chain from the start and keep every frame. push: the skillet's starting speed (m/s).
  function simulate(cut, push, until = N) {
    resetAll();
    const leverCut = cut.lever !== null && cut.lever <= T.lever, breakerCut = cut.breaker !== null && cut.breaker <= T.breaker;
    const falls = !(leverCut && breakerCut);
    const lever = hinge(), breaker = hinge(700, 14, 0.25);
    for (const p of pans) { p.ax = p.az = p.wx = p.wz = 0; }
    const out = new Float32Array(until * SLOTS);
    let arrived = null, released = false, rackSpin = [0, 0, 0];
    const trayFlight = T.skillet - T.toaster;
    for (let i = 0; i < until; i++) {
      const t = i * STEP, t1 = t + STEP;
      const at = (x) => t <= x && x < t1;
      if (at(T.toaster)) {   // the toaster pops: the tray flies off it, turning, and comes down by the skillet
        const d = trayTo.clone().sub(tray.c0);
        world.release(tray.body, [d.x / trayFlight, (d.y + 0.5 * G * trayFlight * trayFlight) / trayFlight, d.z / trayFlight], [0.6, 0.4, -2.7]);
      }
      if (at(T.skillet)) world.release(skillet.body, [u.x * push, 0, u.z * push], [0, 1.1, 0]);
      if (at(T.lever) && !leverCut) { lever.target = leverSwing[1]; lever.w = leverSwing[1] / 0.07; }
      if (breakerCut && at(cut.breaker)) { breaker.target = breakerSwing[1]; breaker.w = breakerSwing[1] / 0.09; }
      if (falls && at(T.peg)) world.release(peg.body, [1.6, 0.5, 0.15], [4, 1.5, 7]);
      if (falls && at(T.peg + 0.24)) { released = true; rackSpin = [fall[0] / 0.32, fall[1] / 0.32, fall[2] / 0.32]; world.release(rack.body, [0, -0.4, 0], rackSpin); }
      world.step(STEP);
      lever.step(STEP, leverSwing[1] * 1.04); breaker.step(STEP, breakerSwing[1] * 1.03);
      // pans on their hooks: a pendulum each, kicked by the surge shaking the beam and by the steam
      const shaking = !breakerCut && t > T.breaker && t < T.freeze;
      for (const p of pans) {
        const g = released ? 0 : G, w0 = g / p.len;
        let fx = 0, fz = 0;
        if (shaking) { fx = Math.sin(t * 70 + p.i * 1.7) * 9; fz = Math.cos(t * 53 + p.i * 2.3) * 7; }
        if (!leverCut && t > T.lever && t < T.lever + 0.6) fz += 3.5 * (1 - (t - T.lever) / 0.6);
        p.wx += (-w0 * Math.sin(p.ax) - 1.2 * p.wx + fx) * STEP; p.wz += (-w0 * Math.sin(p.az) - 1.2 * p.wz + fz) * STEP;
        if (released) { p.wx -= rackSpin[0] * STEP * 2; p.wz -= rackSpin[2] * STEP * 2; }   // in free fall a pan keeps its own turn while the rack tips
        p.ax += p.wx * STEP; p.az += p.wz * STEP;
      }
      // record
      const o = i * SLOTS;
      let k = 0;
      for (const b of [tray, skillet, peg, rack]) { world.pose(b.body, tmpP, tmpQ); out.set([tmpP.x, tmpP.y, tmpP.z, tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w], o + k); k += 7; }
      out[o + k++] = lever.a; out[o + k++] = breaker.a;
      for (const p of pans) { out[o + k++] = p.ax; out[o + k++] = p.az; }
      if (arrived === null && t1 > T.skillet) {
        world.pose(skillet.body, tmpP, tmpQ);
        if (tmpP.clone().sub(from).setY(0).dot(u) >= dist - 0.004) arrived = t1;
      }
    }
    return { frames: out, arrived };
  }

  // the push that lands the skillet on the lever at T.lever, found by trying (secant method on its arrival time)
  function calibrate() {
    const tau = T.lever - T.skillet;
    const late = (v) => { const r = simulate({ lever: null, breaker: null }, v, Math.ceil((T.lever + 1.5) / STEP)); return (r.arrived ?? T.lever + 2) - T.lever; };
    let lo = dist / tau, hi = lo * 1.5;
    while (late(hi) > 0 && hi < 8) { lo = hi; hi *= 1.5; }
    for (let n = 0; n < 14; n++) { const mid = (lo + hi) / 2; if (late(mid) > 0) lo = mid; else hi = mid; }
    return hi;
  }

  const keyOf = (cut) => `${cut.lever}|${cut.breaker}`;
  function framesFor(cut) {
    skilletPush ??= calibrate();
    const key = keyOf(cut);
    let f = cache.get(key);
    if (!f) {
      f = simulate(cut, skilletPush).frames;
      if (cache.size > 24) cache.delete(cache.keys().next().value);
      cache.set(key, f);
    }
    return f;
  }

  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3();
  const ex = new THREE.Vector3(1, 0, 0), ez = new THREE.Vector3(0, 0, 1);
  const place = (b, f, i, j, s) => {
    pa.fromArray(f, i); pb.fromArray(f, j); pa.lerp(pb, s);
    qa.set(f[i + 3], f[i + 4], f[i + 5], f[i + 6]); qb.set(f[j + 3], f[j + 4], f[j + 5], f[j + 6]); qa.slerp(qb, s);
    // the object's own origin, from the body's centre
    b.o.quaternion.copy(qa); b.o.position.copy(pa).sub(tmpP.copy(b.offset).applyQuaternion(qa));
  };

  // Pose every physical thing for chain time t. Returns the lever and breaker angles, which the caller turns.
  function pose(t, cut) {
    const f = framesFor(cut);
    const x = Math.max(0, Math.min(N - 1.001, t / STEP - 1)), i0 = Math.floor(x), s = x - i0;
    const A = i0 * SLOTS, B = Math.min(N - 1, i0 + 1) * SLOTS;
    if (t <= 0) { tray.o.position.copy(tray.p0); tray.o.quaternion.copy(tray.q0); skillet.o.position.copy(skillet.p0); skillet.o.quaternion.copy(skillet.q0); peg.o.position.copy(peg.p0); peg.o.quaternion.copy(peg.q0); rackPivot.position.copy(rack.p0); rackPivot.quaternion.identity(); }
    else {
      place(tray, f, A, B, s); place(skillet, f, A + 7, B + 7, s); place(peg, f, A + 14, B + 14, s);
      pa.fromArray(f, A + 21).lerp(pb.fromArray(f, B + 21), s);
      qa.set(f[A + 24], f[A + 25], f[A + 26], f[A + 27]).slerp(qb.set(f[B + 24], f[B + 25], f[B + 26], f[B + 27]), s);
      rackPivot.quaternion.copy(qa); rackPivot.position.copy(pa).sub(tmpP.copy(rack.offset).applyQuaternion(qa));
    }
    const lerp = (k) => (t <= 0 ? 0 : f[A + k] + (f[B + k] - f[A + k]) * s);
    pans.forEach((p, n) => {
      const ax = lerp(30 + n * 2), az = lerp(31 + n * 2);
      qa.setFromAxisAngle(ex, ax).multiply(qb.setFromAxisAngle(ez, az));
      p.o.quaternion.copy(qa).multiply(p.q0);
      p.o.position.copy(p.p0).sub(p.hook).applyQuaternion(qa).add(p.hook);
    });
    return { lever: lerp(28), breaker: lerp(29) };
  }

  return { pose, framesFor, get push() { return skilletPush; }, world, debug: () => ({ dist, push0: (framesFor({ lever: null, breaker: null }), skilletPush), u: u.toArray(), stopAt: stopAt.toArray(), from: from.toArray(), to: skilletTo.toArray(), push: skilletPush, half: skillet.half, arrived: simulate({ lever: null, breaker: null }, skilletPush).arrived }) };
}
