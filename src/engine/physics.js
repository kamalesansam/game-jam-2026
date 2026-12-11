import RAPIER from '@dimforge/rapier3d-compat';

// Collision and character movement come from Rapier, a standard physics library, not from hand-written code.
let ready = null;
export const initPhysics = () => (ready ||= RAPIER.init());

export class Physics {
  constructor(data) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const [W, H, D] = data.size;
    const fixed = (hx, hy, hz, x, y, z, rotY = 0) => {
      const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z);
      if (rotY) desc.setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) });
      return this.world.createCollider(desc);
    };
    const t = 0.5;
    fixed(W, t, D, 0, -t, 0);                              // floor
    fixed(W / 2 + t, H, t, 0, H / 2, -D / 2 - t);          // north wall
    fixed(W / 2 + t, H, t, 0, H / 2, D / 2 + t);           // south wall
    fixed(t, H, D / 2 + t, W / 2 + t, H / 2, 0);           // east wall
    fixed(t, H, D / 2 + t, -W / 2 - t, H / 2, 0);          // west wall
    this.solids = data.colliders.map((c) => fixed(c.half[0], c.half[1], c.half[2], c.pos[0], c.pos[1], c.pos[2], c.rotY));
    this.characters = [];
  }

  addCharacter(x, z, { radius = 0.26, height = 1.7 } = {}) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, height / 2 + 0.02, z));
    const collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(height / 2 - radius, radius), body);
    const controller = this.world.createCharacterController(0.02);
    controller.enableAutostep(0.18, 0.1, false);
    controller.enableSnapToGround(0.2);
    controller.setSlideEnabled(true);
    const ch = { body, collider, controller, height, radius };
    this.characters.push(ch);
    return ch;
  }

  // Ask for a step across the floor; get back what the room allows. Sliding along walls and furniture is Rapier's doing.
  move(ch, dx, dz, dt, ghost = false) {
    const p = ch.body.translation();
    if (ghost) {   // scripted walkers that must arrive on time pass through people, never through furniture checks they skip
      ch.body.setNextKinematicTranslation({ x: p.x + dx, y: p.y, z: p.z + dz });
      return { x: dx, y: 0, z: dz };
    }
    ch.controller.computeColliderMovement(ch.collider, { x: dx, y: -2 * dt, z: dz });
    const m = ch.controller.computedMovement();
    ch.body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    return m;
  }

  place(ch, x, z) {
    ch.body.setTranslation({ x, y: ch.height / 2 + 0.02, z }, true);
    ch.body.setNextKinematicTranslation({ x, y: ch.height / 2 + 0.02, z });
  }

  feet(ch, out) {
    const p = ch.body.translation();
    return out.set(p.x, p.y - ch.height / 2, p.z);
  }

  step(dt) {
    this.world.timestep = dt;
    this.world.step();
  }

  // Distance to the first solid thing along a ray, or null. Used to keep the camera out of walls.
  ray(origin, dir, max, exclude) {
    const hit = this.world.castRay(new RAPIER.Ray(origin, dir), max, true, undefined, undefined, exclude ? exclude.collider : undefined, undefined,
      (c) => !this.characters.some((k) => k.collider.handle === c.handle));
    return hit ? (hit.timeOfImpact ?? hit.toi) : null;
  }
}
