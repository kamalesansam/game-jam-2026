import initJolt from 'jolt-physics/wasm-compat';

// Collision and character movement come from Jolt Physics (the engine behind Horizon Forbidden West), through its
// browser build. People are Jolt "virtual characters": capsules that slide along walls and furniture, stay on the
// floor and are stopped by each other.
let J = null;
export const initPhysics = async () => { J ||= await initJolt(); };

const STATIC = 0, MOVING = 1, PROBE = 2;   // object layers: the room, people, and rays that only see the room

export class Physics {
  constructor(data) {
    const settings = new J.JoltSettings();
    const pairs = new J.ObjectLayerPairFilterTable(3);
    pairs.EnableCollision(STATIC, MOVING); pairs.EnableCollision(MOVING, MOVING); pairs.EnableCollision(PROBE, STATIC);
    const bp = new J.BroadPhaseLayerInterfaceTable(3, 2);
    const bpStatic = new J.BroadPhaseLayer(0), bpMoving = new J.BroadPhaseLayer(1);
    bp.MapObjectToBroadPhaseLayer(STATIC, bpStatic); bp.MapObjectToBroadPhaseLayer(MOVING, bpMoving); bp.MapObjectToBroadPhaseLayer(PROBE, bpMoving);
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bp;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, 3);
    this.jolt = new J.JoltInterface(settings);
    J.destroy(settings);
    this.system = this.jolt.GetPhysicsSystem();
    this.bodies = this.system.GetBodyInterface();
    this.allocator = this.jolt.GetTempAllocator();
    // filters and scratch values are made once: Jolt objects live in its own memory and are not garbage collected
    const mk = (layer) => ({
      bp: new J.DefaultBroadPhaseLayerFilter(this.jolt.GetObjectVsBroadPhaseLayerFilter(), layer),
      obj: new J.DefaultObjectLayerFilter(this.jolt.GetObjectLayerPairFilter(), layer),
    });
    this.fMove = mk(MOVING); this.fProbe = mk(PROBE);
    this.bodyFilter = new J.BodyFilter(); this.shapeFilter = new J.ShapeFilter();
    this.gravity = new J.Vec3(0, -9.81, 0);
    this.v = new J.Vec3(0, 0, 0); this.rv = new J.RVec3(0, 0, 0);
    this.update = new J.ExtendedUpdateSettings();
    this.ray_ = new J.RRayCast(); this.raySettings = new J.RayCastSettings(); this.rayHit = new J.CastRayClosestHitCollisionCollector();
    this.versus = new J.CharacterVsCharacterCollisionSimple();
    this.identity = new J.Quat(0, 0, 0, 1);

    const [W, H, D] = data.size;
    const fixed = (hx, hy, hz, x, y, z, rotY = 0) => {
      const shape = new J.BoxShape(new J.Vec3(hx, hy, hz), Math.min(0.02, Math.min(hx, hy, hz) * 0.4), null);
      const q = new J.Quat(0, Math.sin(rotY / 2), 0, Math.cos(rotY / 2));
      const cs = new J.BodyCreationSettings(shape, new J.RVec3(x, y, z), q, J.EMotionType_Static, STATIC);
      const body = this.bodies.CreateBody(cs);
      this.bodies.AddBody(body.GetID(), J.EActivation_DontActivate);
      J.destroy(cs);
      return body;
    };
    const t = 0.5;
    fixed(W, t, D, 0, -t, 0);                              // floor
    fixed(W / 2 + t, H, t, 0, H / 2, -D / 2 - t);          // north wall
    fixed(W / 2 + t, H, t, 0, H / 2, D / 2 + t);           // south wall
    fixed(t, H, D / 2 + t, W / 2 + t, H / 2, 0);           // east wall
    fixed(t, H, D / 2 + t, -W / 2 - t, H / 2, 0);          // west wall
    this.solids = data.colliders.map((c) => fixed(c.half[0], c.half[1], c.half[2], c.pos[0], c.pos[1], c.pos[2], c.rotY));
    this.characters = [];
    this.system.OptimizeBroadPhase();
  }

  addCharacter(x, z, { radius = 0.26, height = 1.7 } = {}) {
    // a capsule standing on its feet: the character's position is the point on the floor between them
    const standing = new J.RotatedTranslatedShapeSettings(new J.Vec3(0, height / 2, 0), this.identity, new J.CapsuleShapeSettings(height / 2 - radius, radius));
    const shape = standing.Create().Get();
    const s = new J.CharacterVirtualSettings();
    s.mMass = 70; s.mMaxSlopeAngle = 0.8; s.mMaxStrength = 100; s.mShape = shape;
    s.mCharacterPadding = 0.02; s.mPenetrationRecoverySpeed = 1; s.mPredictiveContactDistance = 0.1;
    s.mSupportingVolume = new J.Plane(new J.Vec3(0, 1, 0), -radius);
    const body = new J.CharacterVirtual(s, new J.RVec3(x, 0, z), this.identity, this.system);
    J.destroy(s);
    body.SetCharacterVsCharacterCollision(this.versus);
    this.versus.Add(body);
    const ch = { body, height, radius };
    this.characters.push(ch);
    return ch;
  }

  // Ask for a step across the floor; get back what the room allows. Sliding along walls and furniture is Jolt's doing.
  move(ch, dx, dz, dt, ghost = false) {
    const p = ch.body.GetPosition(), x0 = p.GetX(), z0 = p.GetZ();
    if (ghost) { this.place(ch, x0 + dx, z0 + dz); return { x: dx, y: 0, z: dz }; }
    this.v.Set(dx / dt, 0, dz / dt);
    ch.body.SetLinearVelocity(this.v);
    ch.body.ExtendedUpdate(dt, this.gravity, this.update, this.fMove.bp, this.fMove.obj, this.bodyFilter, this.shapeFilter, this.allocator);
    const q = ch.body.GetPosition();
    return { x: q.GetX() - x0, y: 0, z: q.GetZ() - z0 };
  }

  place(ch, x, z) {
    this.rv.Set(x, 0, z);
    ch.body.SetPosition(this.rv);
  }

  feet(ch, out) {
    const p = ch.body.GetPosition();
    return out.set(p.GetX(), p.GetY(), p.GetZ());
  }

  step(dt) {
    this.jolt.Step(dt, 1);
  }

  // Distance to the first solid thing along a ray, or null. Used to keep the camera out of walls. People are not seen.
  ray(origin, dir, max) {
    this.rv.Set(origin.x, origin.y, origin.z); this.v.Set(dir.x * max, dir.y * max, dir.z * max);
    this.ray_.mOrigin = this.rv; this.ray_.mDirection = this.v;
    this.rayHit.Reset();
    this.system.GetNarrowPhaseQuery().CastRay(this.ray_, this.raySettings, this.rayHit, this.fProbe.bp, this.fProbe.obj, this.bodyFilter, this.shapeFilter);
    return this.rayHit.HadHit() ? this.rayHit.mHit.mFraction * max : null;
  }
}
