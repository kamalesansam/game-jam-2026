import * as THREE from 'three';
import { sound } from '../engine/sound.js';

// Hands on: the loose things in a floor's room (the level's `hands`, made into Jolt bodies by src/engine/loose.js) can
// be picked up (E), carried, set down exactly where the player stands them (E again: on the floor, a bench, the bar,
// on top of another thing), thrown (G, or a click while the mouse is captured), and pushed by walking into them.
// Heavy things (push: true, a trolley) are not lifted: they are held at their own height and wheeled in front of you.
// Nothing is a button: where a thing ends up is what the level reads (floor-level.js, saves of kind 'hold' and 'block').
// After teammate t4nu's grab.js on tx4nu-dev, on main's loose bodies, with co-op held by the host.
//
// makeHands({ play, room, specs, actorOf }) -> {
//   items        [{ name, spec, it (the loose item), o }]
//   step(dt)     carry what is held (after the physics has stepped)
//   grab(name, by) / drop(by) / toss(by)   by: 'host' | 'guest'
//   heldBy(by)   the name that one holds, or null;  holder(name) who holds it, or null
//   centre(name, out)  where it is now (the middle of its model)
//   away(name)   metres its middle is from where the room set it
//   resting(name)      not held and barely moving
//   pin(name) / pinned(name)  snapped where the level wants it, out of play (a collar on a bar)
//   reset()      everything back, out of everyone's hands
//   snap() / apply(s)  co-op: the host's poses and hands, and the guest following them
// }
// What handling a thing sounds like, by what it is made of (the spec's `sound`: 'metal', 'wood', 'glass', 'ceramic',
// 'plastic', 'card'). Once these all played strip_land, the skywalk's light strip landing, which is a recording of glass
// breaking: every cup, phone and tyre shattered in your hands. Picked up: a metal thing is the kettle lifted off the
// stove (pickup), a glass or ceramic one a light clink of itself, anything else the rustle of a sleeve. Set down: a
// metal thing the kettle put back (setdown), anything else a soft knock of its own material. Thrown: a swish; where it
// lands is the knock of its material, from src/engine/loose.js.
const HARD = new Set(['metal']), CLINK = new Set(['glass', 'ceramic']);
function rec(name, opts, otherwise) { if (sound.has(name)) sound.shot(name, opts); else if (otherwise) otherwise(); }
export const handSound = {
  grab(kind) {
    if (HARD.has(kind)) rec('pickup', { gain: 0.8, rate: 0.95 + Math.random() * 0.1 }, () => sound.hit(kind, 0.25));
    else if (CLINK.has(kind)) sound.hit(kind, 0.18);
    else rec('cloth2', { gain: 0.5, rate: 1 + Math.random() * 0.15 });
  },
  set(kind) {
    if (HARD.has(kind)) rec('setdown', { gain: 0.8, rate: 0.95 + Math.random() * 0.1 }, () => sound.hit(kind, 0.3));
    else sound.hit(kind || 'wood', 0.3);
  },
  toss() { rec('whoosh', { gain: 0.3, rate: 1.6 + Math.random() * 0.2 }); },
};

export function makeHands({ play, room, specs, actorOf }) {
  const physics = play.physics;
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), yq = new THREE.Quaternion(), tmp = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const box = new THREE.Box3(), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  const items = [], byName = {};   // an item may be .pinned (see pin)
  for (const it of play.loose.items) {
    const spec = specs[it.name];
    if (!spec || it.temp || byName[it.name]) continue;
    // the model's middle, in its own frame (a model's origin is often its foot or a corner)
    it.o.updateMatrixWorld(true);
    box.setFromObject(it.o, true);
    const mid = it.o.worldToLocal(box.getCenter(new THREE.Vector3()));
    const size = box.getSize(new THREE.Vector3());
    const h = { name: it.name, spec, it, o: it.o, mid, size, rest: it.rest.p.clone().add(mid.clone().applyQuaternion(it.rest.q)), by: null, yaw0: 0, q0: new THREE.Quaternion(), y0: 0 };
    items.push(h); byName[it.name] = h;
  }
  const held = { host: null, guest: null };
  const centre = (name, out = new THREE.Vector3()) => { const h = byName[name]; return h ? out.copy(h.mid).applyQuaternion(h.o.quaternion).add(h.o.position) : out.set(0, -99, 0); };

  // where a held thing rides: in front of the chest, as far out as it is deep; a pushed one at its own height.
  // A wall between the chest and that point draws it back to the wall.
  // the right hand of a person's skeleton (Rocketbox 'Bip01 R Hand', Mixamo 'RightHand'), found once
  const handOf = (a) => {
    if (a.__rhand === undefined) { a.__rhand = null; a.root.traverse((o) => { if (!a.__rhand && o.isBone && /(R[ _.]?Hand|RightHand)$/i.test(o.name)) a.__rhand = o; }); }
    return a.__rhand;
  };
  const hw = new THREE.Vector3();
  function holdPoint(h, a, out, front = false) {
    const f = a.facing, fx = Math.sin(f), fz = Math.cos(f);
    // a thing you can carry in one hand hangs from it, a little out from the leg, and swings as the arm does
    const hand = !front && !h.spec.push && h.spec.grip !== 'front' && handOf(a);
    if (hand) {
      hand.getWorldPosition(hw);
      const rx = -fz, rz = fx;   // the holder's right
      const side = Math.min(0.06, h.size.x / 4);
      return out.set(hw.x + rx * side + fx * 0.02, hw.y - h.size.y * 0.28, hw.z + rz * side + fz * 0.02);
    }
    const reach = h.spec.push ? Math.max(h.size.x, h.size.z) / 2 + 0.42 : 0.38 + Math.min(0.35, Math.max(h.size.x, h.size.z) / 2);
    const y = h.spec.push ? h.y0 : (h.spec.high ?? 1.0);
    let d = reach;
    const hit = physics.ray(tmp.set(a.pos.x, y, a.pos.z), p.set(fx, 0, fz), reach + 0.2);
    if (hit !== null) d = Math.max(0.3, Math.min(d, hit - Math.max(h.size.x, h.size.z) / 2 - 0.03));
    return out.set(a.pos.x + fx * d, y, a.pos.z + fz * d);
  }
  // the model's pose for a middle at c, turned with the holder since it was picked up
  function poseFor(h, a, c) {
    yq.setFromAxisAngle(Y, a.facing - h.yaw0);
    q.copy(yq).multiply(h.q0);
    p.copy(c).sub(tmp.copy(h.mid).applyQuaternion(q));
    return { p, q };
  }

  function grab(name, by) {
    const h = byName[name], a = actorOf(by);
    if (!h || h.by || held[by] || !a) return false;
    h.by = by; held[by] = name;
    h.it.held = true;
    physics.pose(h.it.body, p, q);
    h.q0.copy(q); h.yaw0 = a.facing; h.y0 = centre(name, tmp).y;
    physics.park(h.it.body);   // out of the world while it is in hands: it does not stop its own holder walking
    a.play && a.play('reach', { once: true });
    if (h.spec.push) sound.play('scrape'); else handSound.grab(h.spec.sound);
    return true;
  }
  // back into the world at the model's pose: dynamic, with a velocity, or asleep exactly where it was stood
  function letGo(h, vel, spin, still) {
    const by = h.by;
    h.by = null; if (by) held[by] = null;
    h.it.held = false;
    h.o.updateMatrixWorld(true);
    physics.unpark(h.it.body);
    physics.put(h.it.body, h.o.position, h.o.quaternion);
    if (still) physics.sleep(h.it.body); else physics.release(h.it.body, vel, spin);
  }
  // set down: straight below where it is held, on whatever is there (the room as it is drawn, not its rough boxes)
  function drop(by) {
    const h = byName[held[by]];
    if (!h) return null;
    if (h.spec.push) { letGo(h, [0, 0, 0], [0, 0, 0], false); sound.play('scrape', 0.25); return h.name; }
    // it goes down just in front of you, where you are looking, not beside your leg
    const a = actorOf(by);
    if (a) { const pose = poseFor(h, a, holdPoint(h, a, new THREE.Vector3(), true)); h.o.position.copy(pose.p); h.o.quaternion.copy(pose.q); }
    h.o.updateMatrixWorld(true);
    box.setFromObject(h.o, true);
    const c = box.getCenter(new THREE.Vector3());
    ray.set(tmp.set(c.x, box.min.y + 0.02, c.z), down); ray.far = 3;
    let floorY = 0; h.on = 'floor';
    // plain meshes only: a sprite (rain, steam) needs a camera to be hit, and would throw
    const solid = [];
    room.group.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.visible) solid.push(o); });
    let hits = [];
    try { hits = ray.intersectObjects(solid, false); } catch (err) { console.warn('hands: set-down ray', err); }
    for (const x of hits) {
      let mine = false; for (let o = x.object; o; o = o.parent) if (o === h.o) { mine = true; break; }
      if (mine || !x.object.visible || !x.face) continue;
      const n = x.face.normal.clone().transformDirection(x.object.matrixWorld);
      if (n.y < 0.6) continue;   // a side, not something to stand a thing on
      floorY = x.point.y; h.on = x.object.name; break;
    }
    h.o.position.y += floorY - box.min.y + 0.004;
    letGo(h, [0, 0, 0], [0, 0, 0], true);
    handSound.set(h.spec.sound);
    return h.name;
  }
  function toss(by) {
    const h = byName[held[by]], a = actorOf(by);
    if (!h || !a) return null;
    if (h.spec.push) {   // a trolley is shoved, not thrown: off it rolls
      const v = 2.6;
      letGo(h, [Math.sin(a.facing) * v, 0, Math.cos(a.facing) * v], [0, 0, 0], false);
      sound.play('scrape', 0.4);
      return h.name;
    }
    const v = Math.min(7.5, 5.2 / Math.sqrt(Math.max(0.35, h.spec.mass ?? 1)));   // light things fly further
    letGo(h, [Math.sin(a.facing) * v, 1.7 + v * 0.12, Math.cos(a.facing) * v], [Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3], false);
    a.play && a.play('reach', { once: true });
    handSound.toss();   // where it lands is heard by what it is made of (src/engine/loose.js)
    return h.name;
  }

  function step() {
    for (const by of ['host', 'guest']) {
      const h = byName[held[by]], a = actorOf(by);
      if (!h || !a) continue;
      const pose = poseFor(h, a, holdPoint(h, a, new THREE.Vector3()));
      h.o.position.copy(pose.p); h.o.quaternion.copy(pose.q);
    }
  }
  // taken out of play where the level snaps it (a collar clicked onto a bar): out of anyone's hands and out of the
  // world, and the level poses it from then on. reset() puts it back.
  function pin(name) {
    const h = byName[name];
    if (!h || h.pinned) return;
    if (h.by) { held[h.by] = null; h.by = null; }
    h.pinned = true; h.it.held = true;   // loose.step leaves a held thing alone
    physics.park(h.it.body);
  }
  const away = (name) => { const h = byName[name]; if (!h) return 0; centre(name, tmp); return Math.hypot(tmp.x - h.rest.x, tmp.y - h.rest.y, tmp.z - h.rest.z); };
  const resting = (name) => { const h = byName[name]; return !!h && !h.by && physics.speed(h.it.body) < 0.08; };

  function reset() {
    for (const h of items) { h.pinned = false; if (h.by) { held[h.by] = null; h.by = null; } if (h.it.held) { h.it.held = false; physics.unpark(h.it.body); } }
    play.loose.reset();
    if (guestOnly) for (const h of items) physics.hold(h.it.body);
  }
  // ---- co-op: the host's world is the one that counts; the guest's copies sit where the host says
  let guestOnly = false;
  const r3 = (v) => +v.toFixed(3);
  return {
    items, byName, step, grab, drop, toss, centre, away, resting, reset, pin,
    pinned: (name) => !!(byName[name] && byName[name].pinned),
    heldBy: (by) => held[by],
    holder: (name) => (byName[name] ? byName[name].by : null),
    follow() { guestOnly = true; for (const h of items) physics.hold(h.it.body); },
    snap() {
      const out = {};
      for (const h of items) {
        const o = h.o;
        if (h.pinned) continue;   // where the level snapped it: the guest snaps its own (floor-level.js)
        if (!h.by && o.position.distanceToSquared(h.it.rest.p) < 1e-6 && o.quaternion.angleTo(h.it.rest.q) < 1e-3) continue;
        out[h.name] = [r3(o.position.x), r3(o.position.y), r3(o.position.z), r3(o.quaternion.x), r3(o.quaternion.y), r3(o.quaternion.z), r3(o.quaternion.w), h.by || 0];
      }
      return out;
    },
    apply(s) {
      for (const h of items) {
        if (h.pinned) continue;
        const v = s && s[h.name];
        const pos = v ? p.set(v[0], v[1], v[2]) : h.it.rest.p, rot = v ? q.set(v[3], v[4], v[5], v[6]) : h.it.rest.q;
        h.by = v && v[7] ? v[7] : null;
        h.o.position.copy(pos); h.o.quaternion.copy(rot);
        // in someone's hands it is out of the world, as on the host (it must not stop the one carrying it)
        h.it.held = !!h.by;
        if (h.by) physics.park(h.it.body); else { physics.unpark(h.it.body); physics.hold(h.it.body); physics.put(h.it.body, pos, rot); }
      }
      held.host = held.guest = null;
      for (const h of items) if (h.by) held[h.by] = h.name;
    },
  };
}
