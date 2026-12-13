import * as THREE from 'three';

// Things in a room that people can knock about: each is a Jolt rigid body the size of its model, with a mass.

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

// objects: { name: { o, mass, friction } }. Returns step() to copy the bodies onto the models and reset() to put them back.
export function makeLoose(physics, objects) {
  const items = [];
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), tmp = new THREE.Vector3();
  for (const [name, { o, mass = 3, friction = 0.6 }] of Object.entries(objects)) {
    if (!o) continue;
    o.updateMatrixWorld(true);
    const b = boxOf(o);
    const wp = o.getWorldPosition(new THREE.Vector3()), wq = o.getWorldQuaternion(new THREE.Quaternion());
    const centre = b.offset.clone().applyQuaternion(wq).add(wp).add(new THREE.Vector3(0, 0.002, 0));
    const body = physics.addBody(b.half, centre.toArray(), [wq.x, wq.y, wq.z, wq.w], { mass, friction, restitution: 0.15, damping: 0.3, spin: 0.4 });
    items.push({ name, o, body, offset: b.offset, c0: centre, q0: wq.clone(), p0: o.position.clone(), r0: o.quaternion.clone() });
  }
  return {
    items,
    // after each physics step (the room's parent group is assumed unturned at the origin)
    step() {
      for (const it of items) {
        physics.pose(it.body, p, q);
        it.o.quaternion.copy(q);
        it.o.position.copy(p).sub(tmp.copy(it.offset).applyQuaternion(q));
      }
    },
    reset() {
      for (const it of items) { physics.put(it.body, it.c0, it.q0); it.o.position.copy(it.p0); it.o.quaternion.copy(it.r0); }
    },
  };
}
