import * as THREE from 'three';
import { boxOf } from '../engine/loose.js';
import { sound } from '../engine/sound.js';

// Things you can get your hands on: real Jolt bodies that the player picks up (E), carries, sets down (E again) or
// throws (left click while holding), and shoves by walking into them. Nothing is a button: where a thing ends up is
// what counts, and the level reads it (see chainlevel.js, chain.hands).
//
// makeGrab({ physics, player, follow, camera }) -> {
//   add(id, o, { mass, friction, restitution, hold }) -> item    o is a model already in the room
//   step()          copy bodies onto models, carry the held one, play a knock when something lands hard
//   near(facing)    the closest free item in reach that the player faces: facing([x, y, z], item) -> bool
//   grab(item), drop(), throw(), held, items, byId, reset(), pin(item, on)   pin: taken out of play (snapped somewhere)
// }
export function makeGrab({ physics, player, follow, camera }) {
  const items = [], byId = {};
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
  let held = null, lastHold = new THREE.Vector3(), holdV = new THREE.Vector3();

  function add(id, o, { mass = 1, friction = 0.6, restitution = 0.2, hold = 0.55, high = 1.0, knock = 'tray', still = false } = {}) {
    o.updateMatrixWorld(true);
    const b = boxOf(o);
    const wp = o.getWorldPosition(new THREE.Vector3()), wq = o.getWorldQuaternion(new THREE.Quaternion());
    const centre = b.offset.clone().applyQuaternion(wq).add(wp).add(new THREE.Vector3(0, 0.003, 0));
    const body = physics.addBody(b.half, centre.toArray(), [wq.x, wq.y, wq.z, wq.w], { mass, friction, restitution, damping: 0.25, spin: 0.35 });
    // still: it stays put where it was set (on a ledge the physics cannot see) until someone picks it up
    const it = { id, o, body, offset: b.offset, half: b.half, c0: centre, q0: wq.clone(), hold, high, knock, mass, still, pinned: false, speed: 0, touched: false };
    if (still) physics.hold(body);
    items.push(it); byId[id] = it;
    return it;
  }
  // where the model is now, in world terms (the centre of its box)
  const centreOf = (it, out = new THREE.Vector3()) => { physics.pose(it.body, out, q); return out; };

  function holdPoint(it, out) {
    follow.heading(fwd);
    return out.set(player.pos.x + fwd.x * (0.42 + it.hold * 0.35), it.high, player.pos.z + fwd.z * (0.42 + it.hold * 0.35));
  }
  function grab(it) {
    if (held || it.pinned) return;
    held = it; it.touched = true; physics.hold(it.body);
    holdPoint(it, lastHold); holdV.set(0, 0, 0);
    player.play && player.play('reach', { once: true });
    sound.play('box', 0.35);
  }
  function drop() {
    if (!held) return null;
    const it = held; held = null;
    // set down, not dropped: only a little of the walking speed goes with it, so a tall thing stays standing
    const k = Math.min(0.25, 0.4 / Math.max(0.01, holdV.length()));
    physics.release(it.body, [holdV.x * k, 0, holdV.z * k], [0, 0, 0]);
    return it;
  }
  function toss() {
    if (!held) return null;
    const it = held; held = null;
    camera.getWorldDirection(tmp);
    const v = 5.2 / Math.sqrt(Math.max(0.4, it.mass));   // light things fly further
    physics.release(it.body, [tmp.x * v, tmp.y * v + 1.6, tmp.z * v], [Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 4 - 2]);
    player.play && player.play('reach', { once: true });
    sound.play('slide', 0.35);
    return it;
  }
  // set an item down exactly here, at rest (a thing that settles into its place)
  function place(it, pos) { if (held === it) held = null; physics.put(it.body, pos, it.q0); physics.release(it.body); }
  function pin(it, on) {
    it.pinned = on;
    if (on) { if (held === it) held = null; physics.hold(it.body); physics.put(it.body, new THREE.Vector3(0, -20, 0), it.q0); }   // parked under the floor
    else { physics.put(it.body, it.c0, it.q0); physics.release(it.body); }
  }

  function step(dt = 1 / 60) {
    for (const it of items) {
      if (it.pinned) continue;
      if (it === held) {
        holdPoint(it, p);
        holdV.copy(p).sub(lastHold).divideScalar(Math.max(dt, 1e-3)); lastHold.copy(p);
        follow.heading(fwd); q.setFromAxisAngle(tmp.set(0, 1, 0), Math.atan2(fwd.x, fwd.z)).multiply(it.q0);
        physics.put(it.body, p, q);
      } else physics.pose(it.body, p, q);
      it.o.quaternion.copy(q);
      it.o.position.copy(p).sub(tmp.copy(it.offset).applyQuaternion(q));
      // a knock when it lands or hits something hard
      const s = it === held ? 0 : physics.speed(it.body);
      if (it.speed > 1.6 && s < it.speed * 0.45) sound.play(it.knock, Math.min(0.8, 0.2 + it.speed * 0.08 * Math.sqrt(it.mass)));
      if (s > 0.25) it.touched = true;
      it.speed = s;
    }
  }
  function near(facing, reach = 1.25) {
    let best = null, bd = reach;
    for (const it of items) {
      if (it.pinned || it === held) continue;
      centreOf(it, p);
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d < bd && (!facing || facing([p.x, p.y, p.z], it))) { best = it; bd = d; }
    }
    return best;
  }
  function reset() {
    held = null;
    for (const it of items) { it.pinned = false; it.touched = false; it.speed = 0; physics.put(it.body, it.c0, it.q0); if (it.still) physics.hold(it.body); else physics.release(it.body); }
    step();
  }
  return { add, step, near, grab, drop, throw: toss, pin, place, reset, centreOf, items, byId, get held() { return held; } };
}
