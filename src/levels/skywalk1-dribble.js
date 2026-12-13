import * as THREE from 'three';
import { Physics, joltApi } from '../engine/physics.js';
import { calibratePebble } from './skywalk1-physics.js';

// The boy and his pebble, before the crack. Nothing here is a drawn path: the pebble is a rigid body (its own stone
// shape, 50 g) on the real floors of the lift lobby, the landing and the span, under gravity, and the boy is a runner
// with a runner's limits (how fast he can go, how hard he can speed up or stop). He chases it, and each time it is at
// his foot he kicks it on toward where he is heading. Every kick is a different strength: how fast his foot is going,
// and how cleanly it meets the stone, so some taps barely roll it and some send it skipping off the floor. What the
// stone does after that is Jolt's: it flies, falls, bounces, rolls, glances off a wall or a shoe and slows on its own.
// His last kick is the hard one, from a few steps east of the floor bolt: the speed and lift it needs to come down on
// the glass by the bolt are found by kicking it on a bare deck of the same glass (calibratePebble), the way a player
// finds the weight of a pass. Run once at load, at 60 Hz, from a fixed seed, so it plays the same on every machine.
//
// Coordinates are the skywalk's: +x east, z across, the span from x0 to x1, the tower door at d.door.x, the lift lobby
// (floor 24) behind it. Returns the two tracks and the moment of the last kick, which the level puts at its POP.
const STEP = 1 / 60;

function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function simulateDribble({ d, lobby, points, half, chip, look, leads = [], seed = 11, loft = 1.5 }) {
  const J = joltApi();
  const rnd = seeded(seed);
  const x0 = d.span.x0, x1 = d.span.x1, doorX = d.door.x;
  const w = new Physics({ size: [30, 4, 8], colliders: [] }, { walls: false, floor: false });
  // floors, all at y = 0: the span's glass deck, the two landings, the lobby's granite
  w.fixed((x1 - x0) / 2, 0.153, 1.5, (x0 + x1) / 2, -0.153, 0, 0, 0.45);
  w.fixed(1.2, 0.25, 1.5, x0 - 1.22, -0.25, 0, 0, 0.6);
  w.fixed((doorX - x1) / 2 + 0.05, 0.25, 1.5, (doorX + x1) / 2, -0.25, 0, 0, 0.6);
  const L = lobby, lx0 = L.x0, lx1 = L.x1, lz = L.hz;
  w.fixed((lx1 - doorX) / 2 + 0.1, 0.25, lz + 0.1, (doorX + lx1) / 2, -0.25, 0, 0, 0.55);
  // walls: the tube's glass sides, the lobby's stone, its bench and planter, and the leads' feet by the door
  w.fixed((lx0 - x0 + 3) / 2, 1.7, 0.05, (lx0 + x0 - 3) / 2, 1.7, -1.45);
  w.fixed((lx0 - x0 + 3) / 2, 1.7, 0.05, (lx0 + x0 - 3) / 2, 1.7, 1.45);
  w.fixed(0.05, 1.7, 1.5, x0 - 2.45, 1.7, 0);
  const jamb = (lz - L.doorHalf) / 2;
  w.fixed(0.05, 1.7, jamb, lx0 + 0.05, 1.7, -(L.doorHalf + jamb)); w.fixed(0.05, 1.7, jamb, lx0 + 0.05, 1.7, L.doorHalf + jamb);
  w.fixed((lx1 - lx0) / 2, 1.7, 0.05, (lx0 + lx1) / 2, 1.7, -lz - 0.05); w.fixed((lx1 - lx0) / 2, 1.7, 0.05, (lx0 + lx1) / 2, 1.7, lz + 0.05);
  w.fixed(0.05, 1.7, lz, lx1 + 0.05, 1.7, 0);
  for (const c of L.solids) w.fixed(c.half[0], c.half[1], c.half[2], c.pos[0], c.pos[1], c.pos[2]);
  for (const [x, z] of leads) w.fixed(0.13, 0.4, 0.16, x, 0.4, z, 0, 0.7);

  // where he takes it: round the lobby, out through the door between the leads, then west down the middle of the glass
  const WP = [...L.loop, [doorX + 0.6, -0.08], [doorX - 1.4, -0.1], [2.4, 0.02], [-0.6, -0.04], [-2.2, 0.1]];
  const KICK_X = -2.75;            // the hard kick comes once the stone is west of here
  // the stone, dropped at his feet in the lobby and let settle
  const kid = new THREE.Vector2(...L.start), vel = new THREE.Vector2();
  const b = w.addBody([half.x, half.y, half.z], [kid.x + 0.3, half.y + 0.02, kid.y + 0.05], [0, 0, 0, 1], { mass: 0.05, friction: 0.35, restitution: 0.5, damping: 0.05, spin: 0.3, points });
  for (let i = 0; i < 40; i++) w.step(STEP);

  const MAX = 40 * 60, kidT = [], pebT = [], kicks = [];
  const pp = new THREE.Vector3(), pq = new THREE.Quaternion(), bv = new THREE.Vector2(), to = new THREE.Vector2(), aim = new THREE.Vector2(), want = new THREE.Vector2();
  let wi = 0, cool = 0.5, phase = 'drib', kickI = -1, launch = null, after = 0;
  const lv = new J.Vec3(0, 0, 0);
  for (let i = 0; i < MAX; i++) {
    w.pose(b, pp, pq);
    const v3 = w.bodies.GetLinearVelocity(b.id); bv.set(v3.GetX(), v3.GetZ());
    const peb = new THREE.Vector2(pp.x, pp.z);
    let top = 2.0;   // m/s: a boy of eight jogging with a ball at his feet; faster on the long straight
    if (phase === 'drib') {
      // the next place to take it; passed once the stone is close to it (or past it, on the way west)
      const goingWest = wi >= L.loop.length + 1;
      while (wi < WP.length && (peb.distanceTo(to.set(...WP[wi])) < 0.75 || (goingWest && peb.x < WP[wi][0] + 0.2))) wi++;
      const final = wi >= WP.length;
      to.set(...(final ? [chip[0], chip[2]] : WP[wi]));
      aim.copy(to).sub(peb).normalize();
      if (goingWest) top = final ? 1.7 : 2.7;
      // run to just behind the stone, where it will be in a quarter of a second
      const ahead = peb.clone().addScaledVector(bv, 0.25).addScaledVector(aim, -0.26);
      want.copy(ahead).sub(kid); const dist = want.length();
      // he runs at his pace and only eases off to get round it when he has come up on the wrong side of it
      const onLine = peb.clone().sub(kid).normalize().dot(aim);
      want.normalize().multiplyScalar(Math.min(onLine > 0 ? top : top * 0.7, 0.9 + 4 * dist));
      cool -= STEP;
      const reach = peb.distanceTo(kid), behind = peb.clone().sub(kid).normalize().dot(aim);
      if (cool <= 0 && reach < 0.36 && behind > 0.5 && bv.length() < vel.length() + 0.4) {
        if (final && peb.x < KICK_X) {
          // the hard one: he plants and drives through it, enough to lift it off the glass and bring it down by the bolt
          launch = calibratePebble(J, pp, new THREE.Vector3(chip[0], 0, chip[2]), half, { vy: loft, points, spin: [5, 1.5, 9] });
          w.release(b, launch, [5, 1.5, 9]);
          kickI = i; phase = 'after'; kicks.push([i, Math.hypot(launch[0], launch[2]), launch[1]]);
        } else {
          // a tap: his foot's speed, more or less of it put into the stone, a little off line, sometimes under it
          const foot = Math.max(vel.length(), 0.8 * top) * (1.2 + 0.8 * rnd()) + 0.3 * rnd();
          const off = (rnd() - 0.5) * 0.26, ca = Math.cos(off), sa = Math.sin(off);
          const dx = aim.x * ca - aim.y * sa, dz = aim.x * sa + aim.y * ca;
          const up = rnd() < 0.3 ? 0.35 + 0.75 * rnd() : 0.08 * rnd();
          w.release(b, [dx * foot, up, dz * foot], [(rnd() - 0.5) * 20, (rnd() - 0.5) * 6, (rnd() - 0.5) * 20]);
          kicks.push([i, foot, up]);
          cool = 0.3 + 0.15 * rnd();
        }
      }
    } else {
      // after the kick: his weight carries him on a step, then he trots after it and stops short, looking for it
      after += STEP;
      to.set(look[0], look[2] ?? look[1]);
      want.copy(to).sub(kid); const dist = want.length();
      want.normalize().multiplyScalar(after < 0.35 ? 0 : Math.min(1.3, 1.6 * dist));
      if (dist < 0.03) want.set(0, 0);
    }
    // a runner's legs: he can only speed up or slow down so fast
    const dv = want.clone().sub(vel), rate = (want.length() > vel.length() ? 4.5 : 7.0) * STEP;
    if (dv.length() <= rate) vel.copy(want); else vel.addScaledVector(dv.normalize(), rate);
    kid.addScaledVector(vel, STEP);
    w.step(STEP);
    w.pose(b, pp, pq);
    kidT.push(kid.x, kid.y);
    pebT.push(pp.x, pp.y, pp.z, pq.x, pq.y, pq.z, pq.w);
    if (phase === 'after' && after > 3.5) break;
  }
  J.destroy(lv);
  w.free();
  const N = kidT.length / 2;
  if (kickI < 0) kickI = N - 1;   // never reached the bolt (should not happen): the last frame stands in
  return { N, kickI, kid: Float32Array.from(kidT), peb: Float32Array.from(pebT), launch: launch || [0, 0.5, 0], launchSpin: [5, 1.5, 9], kicks, seconds: kickI * STEP };
}

// Read the tracks back on the chain clock: frame kickI is chain time pop.
export function dribbleTracks(r, pop) {
  const t0 = pop - r.kickI * STEP;
  const at = (t) => { const x = Math.max(0, Math.min(r.N - 1.001, (t - t0) / STEP)), i = Math.floor(x); return [i, x - i]; };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  return {
    from: t0, to: t0 + (r.N - 1) * STEP,
    kid(t, out) { const [i, s] = at(t), a = r.kid; return out.set(a[2 * i] + (a[2 * i + 2] - a[2 * i]) * s, 0, a[2 * i + 1] + (a[2 * i + 3] - a[2 * i + 1]) * s); },
    // the kid's velocity (m/s) at t, for where he is heading
    kidVel(t, out) { const [i] = at(t), a = r.kid, j = Math.min(r.N - 2, i); return out.set((a[2 * j + 2] - a[2 * j]) / STEP, 0, (a[2 * j + 3] - a[2 * j + 1]) / STEP); },
    peb(t, out) { const [i, s] = at(t), a = r.peb, o = 7 * i, n = 7 * Math.min(r.N - 1, i + 1); return out.set(a[o] + (a[n] - a[o]) * s, a[o + 1] + (a[n + 1] - a[o + 1]) * s, a[o + 2] + (a[n + 2] - a[o + 2]) * s); },
    pebQ(t, out) { const [i, s] = at(t), a = r.peb, o = 7 * i, n = 7 * Math.min(r.N - 1, i + 1); qa.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]); qb.set(a[n + 3], a[n + 4], a[n + 5], a[n + 6]); return out.copy(qa).slerp(qb, s); },
    // chain times of each tap and the last kick
    kicks: r.kicks.map(([i, v, up]) => ({ t: t0 + i * STEP, v, up })),
  };
}
