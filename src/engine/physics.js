import initJolt from 'jolt-physics/wasm-compat';

// Collision and character movement come from Jolt Physics (the engine behind Horizon Forbidden West), through its
// browser build. People are Jolt "virtual characters": capsules that slide along walls and furniture, stay on the
// floor and are stopped by each other.
let J = null;
export const initPhysics = async () => { J ||= await initJolt(); };
export const joltApi = () => J;   // for worlds that need Jolt's shapes and constraints directly (the skywalk collapse)

const STATIC = 0, MOVING = 1, PROBE = 2, DYNAMIC = 3;   // object layers: the room, people, rays that only see the room, loose things

export class Physics {
  // data: the room (size, colliders). walls: false leaves out the four walls, for a small world that only holds a few things.
  // floor: false leaves out the floor too. apart: loose things pass through each other and only meet the room.
  constructor(data, { walls = true, floor = true, apart = false, skip = [] } = {}) {
    const settings = new J.JoltSettings();
    const pairs = new J.ObjectLayerPairFilterTable(4);
    pairs.EnableCollision(STATIC, MOVING); pairs.EnableCollision(MOVING, MOVING); pairs.EnableCollision(PROBE, STATIC);
    pairs.EnableCollision(DYNAMIC, STATIC); if (!apart) pairs.EnableCollision(DYNAMIC, DYNAMIC); pairs.EnableCollision(DYNAMIC, MOVING);
    const bp = new J.BroadPhaseLayerInterfaceTable(4, 2);
    const bpStatic = new J.BroadPhaseLayer(0), bpMoving = new J.BroadPhaseLayer(1);
    bp.MapObjectToBroadPhaseLayer(STATIC, bpStatic); bp.MapObjectToBroadPhaseLayer(MOVING, bpMoving); bp.MapObjectToBroadPhaseLayer(PROBE, bpMoving);
    bp.MapObjectToBroadPhaseLayer(DYNAMIC, bpMoving);
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bp;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, 4);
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
    this.q = new J.Quat(0, 0, 0, 1); this.w = new J.Vec3(0, 0, 0);

    const [W, H, D] = data.size;
    const fixed = (hx, hy, hz, x, y, z, rotY = 0, friction = 0.6) => {
      const shape = new J.BoxShape(new J.Vec3(hx, hy, hz), Math.min(0.02, Math.min(hx, hy, hz) * 0.4), null);
      const q = new J.Quat(0, Math.sin(rotY / 2), 0, Math.cos(rotY / 2));
      const cs = new J.BodyCreationSettings(shape, new J.RVec3(x, y, z), q, J.EMotionType_Static, STATIC);
      cs.mFriction = friction; cs.mRestitution = 0.2;
      const body = this.bodies.CreateBody(cs);
      this.bodies.AddBody(body.GetID(), J.EActivation_DontActivate);
      J.destroy(cs);
      return body;
    };
    const t = 0.5;
    this.fixed = fixed;
    this.layers = { STATIC, MOVING, PROBE, DYNAMIC };
    if (floor) fixed(W, t, D, 0, -t, 0);                   // floor
    if (walls) {
      fixed(W / 2 + t, H, t, 0, H / 2, -D / 2 - t);          // north wall
      fixed(W / 2 + t, H, t, 0, H / 2, D / 2 + t);           // south wall
      fixed(t, H, D / 2 + t, W / 2 + t, H / 2, 0);           // east wall
      fixed(t, H, D / 2 + t, -W / 2 - t, H / 2, 0);          // west wall
    }
    // the worktops are oiled stone and steel: things slide on them
    this.solids = data.colliders.filter((c) => !skip.includes(c.name))
      .map((c) => fixed(c.half[0], c.half[1], c.half[2], c.pos[0], c.pos[1], c.pos[2], c.rotY, /island|table/.test(c.name) ? 0.25 : 0.6));
    this.loose = [];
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

  // A loose rigid thing: a box of half size [hx, hy, hz] at pos [x, y, z] turned by quat [x, y, z, w].
  // kind: 'dynamic' (falls, slides, is pushed by people), 'kinematic' (held where it is put until let go).
  addBody(half, pos, quat, { mass = 1, friction = 0.5, restitution = 0.25, kind = 'dynamic', damping = 0.05, spin = 0.08 } = {}) {
    const r = Math.min(0.01, Math.min(...half) * 0.3);
    const shape = new J.BoxShape(new J.Vec3(half[0], half[1], half[2]), r, null);
    this.q.Set(quat[0], quat[1], quat[2], quat[3]);
    const cs = new J.BodyCreationSettings(shape, new J.RVec3(pos[0], pos[1], pos[2]), this.q,
      kind === 'kinematic' ? J.EMotionType_Kinematic : J.EMotionType_Dynamic, DYNAMIC);
    cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
    cs.mMassPropertiesOverride.mMass = mass;
    cs.mFriction = friction; cs.mRestitution = restitution; cs.mLinearDamping = damping; cs.mAngularDamping = spin;
    cs.mMotionQuality = J.EMotionQuality_LinearCast;   // small fast things must not pass through the worktop
    const body = this.bodies.CreateBody(cs);
    J.destroy(cs);
    const id = body.GetID();
    this.bodies.AddBody(id, J.EActivation_Activate);
    const b = { id, body, half, mass };
    this.loose.push(b);
    return b;
  }

  // read a body's centre and turn into THREE vectors
  pose(b, pos, quat) {
    const p = this.bodies.GetPosition(b.id), q = this.bodies.GetRotation(b.id);
    pos.set(p.GetX(), p.GetY(), p.GetZ()); quat.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
  }

  put(b, pos, quat) {
    this.rv.Set(pos.x, pos.y, pos.z); this.q.Set(quat.x, quat.y, quat.z, quat.w);
    this.bodies.SetPositionAndRotation(b.id, this.rv, this.q, J.EActivation_Activate);
    this.v.Set(0, 0, 0); this.w.Set(0, 0, 0);
    this.bodies.SetLinearAndAngularVelocity(b.id, this.v, this.w);
  }

  // let a held thing go, with a velocity [x, y, z] and a spin [x, y, z] in radians a second
  release(b, vel = [0, 0, 0], spin = [0, 0, 0]) {
    this.bodies.SetMotionType(b.id, J.EMotionType_Dynamic, J.EActivation_Activate);
    this.v.Set(vel[0], vel[1], vel[2]); this.w.Set(spin[0], spin[1], spin[2]);
    this.bodies.SetLinearAndAngularVelocity(b.id, this.v, this.w);
  }

  hold(b) { this.bodies.SetMotionType(b.id, J.EMotionType_Kinematic, J.EActivation_Activate); }

  speed(b) { const v = this.bodies.GetLinearVelocity(b.id); return Math.hypot(v.GetX(), v.GetY(), v.GetZ()); }

  // the world first, then the helpers made for it, which live in Jolt's own memory and are not garbage collected
  free() {
    J.destroy(this.jolt);
    for (const f of [this.fMove, this.fProbe]) { J.destroy(f.bp); J.destroy(f.obj); }
    for (const o of [this.bodyFilter, this.shapeFilter, this.gravity, this.v, this.rv, this.update, this.ray_, this.raySettings, this.rayHit, this.versus, this.identity, this.q, this.w]) J.destroy(o);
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
