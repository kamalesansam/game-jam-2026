import initJolt from 'jolt-physics/wasm-compat';

// Collision and character movement come from Jolt Physics (the engine behind Horizon Forbidden West), through its
// browser build. People are Jolt "virtual characters": capsules that slide along walls and furniture, stay on the
// floor and are stopped by each other.
let J = null;
export const initPhysics = async () => { J ||= await initJolt(); };
export const joltApi = () => J;   // for worlds that need Jolt's shapes and constraints directly (the skywalk collapse)

// object layers: the room, people, rays that only see the room, loose things, and people who have fallen (ragdolls)
const STATIC = 0, MOVING = 1, PROBE = 2, DYNAMIC = 3, BODY = 4, LAYERS = 5;

export class Physics {
  // data: the room (size, colliders). walls: false leaves out the four walls, for a small world that only holds a few things.
  // floor: false leaves out the floor too. apart: loose things pass through each other and only meet the room (a fallen
  // person still lands on them).
  // swap: { name: [boxes] } stands boxes of { half, pos, rotY } in for a collider (a range is a cooktop and a back
  // riser, not one tall block). extra: more boxes (shelves on a wall).
  constructor(data, { walls = true, floor = true, apart = false, skip = [], swap = {}, extra = [] } = {}) {
    this.data = data;   // the room this world was built from: the footsteps read its floor from it (src/engine/footsteps.js)
    const settings = new J.JoltSettings();
    const pairs = new J.ObjectLayerPairFilterTable(LAYERS);
    pairs.EnableCollision(STATIC, MOVING); pairs.EnableCollision(MOVING, MOVING); pairs.EnableCollision(PROBE, STATIC);
    pairs.EnableCollision(DYNAMIC, STATIC); if (!apart) pairs.EnableCollision(DYNAMIC, DYNAMIC); pairs.EnableCollision(DYNAMIC, MOVING);
    for (const l of [STATIC, MOVING, DYNAMIC, BODY]) pairs.EnableCollision(BODY, l);
    const bp = new J.BroadPhaseLayerInterfaceTable(LAYERS, 2);
    const bpStatic = new J.BroadPhaseLayer(0), bpMoving = new J.BroadPhaseLayer(1);
    bp.MapObjectToBroadPhaseLayer(STATIC, bpStatic); bp.MapObjectToBroadPhaseLayer(MOVING, bpMoving); bp.MapObjectToBroadPhaseLayer(PROBE, bpMoving);
    bp.MapObjectToBroadPhaseLayer(DYNAMIC, bpMoving); bp.MapObjectToBroadPhaseLayer(BODY, bpMoving);
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bp;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, LAYERS);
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
    // how high a step a person walks up without being told: Jolt's own 0.4 m let a lead climb onto a low coffee table
    // or cabinet. A room can say less (data.stepUp; the floors say 0.15, so furniture stops people).
    if (data.stepUp != null) this.update.mWalkStairsStepUp = new J.Vec3(0, data.stepUp, 0);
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
    this.layers = { STATIC, MOVING, PROBE, DYNAMIC, BODY };
    if (floor) fixed(W, t, D, 0, -t, 0);                   // floor
    if (walls) {
      fixed(W / 2 + t, H, t, 0, H / 2, -D / 2 - t);          // north wall
      fixed(W / 2 + t, H, t, 0, H / 2, D / 2 + t);           // south wall
      fixed(t, H, D / 2 + t, W / 2 + t, H / 2, 0);           // east wall
      fixed(t, H, D / 2 + t, -W / 2 - t, H / 2, 0);          // west wall
    }
    // the worktops are oiled stone and steel: things slide on them
    this.solids = data.colliders.filter((c) => !skip.includes(c.name)).flatMap((c) => swap[c.name] || [c]).concat(extra)
      .map((c) => fixed(c.half[0], c.half[1], c.half[2], c.pos[0], c.pos[1], c.pos[2], c.rotY || 0, /island|table/.test(c.name) ? 0.25 : 0.6));
    this.loose = [];
    this.byIndex = new Map();   // loose things by Jolt body index: what a ray or a contact found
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
  // points: a flat list of x, y, z in the body's own frame; the shape is then their convex hull (the shape of the
  // model itself, not its box), and pos is where that frame's origin goes.
  addBody(half, pos, quat, { mass = 1, friction = 0.5, restitution = 0.25, kind = 'dynamic', damping = 0.05, spin = 0.08, points = null, name = '' } = {}) {
    const r = Math.min(0.01, Math.min(...half) * 0.3);
    const shape = points ? this.hull(points, Math.min(0.008, Math.min(...half) * 0.2)) : new J.BoxShape(new J.Vec3(half[0], half[1], half[2]), r, null);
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
    const b = { id, body, half, mass, name, index: id.GetIndex(), out: false };
    this.loose.push(b);
    this.byIndex.set(b.index, b);
    return b;
  }

  // a convex hull around points [x, y, z, x, y, z, ...]; radius rounds its edges (small things need a small one)
  hull(points, radius = 0.008) {
    const make = (pts) => {
      const s = new J.ConvexHullShapeSettings(), v = new J.Vec3(0, 0, 0);
      for (let i = 0; i < pts.length; i += 3) { v.Set(pts[i], pts[i + 1], pts[i + 2]); s.mPoints.push_back(v); }
      s.mMaxConvexRadius = radius;
      const res = s.Create(), shape = res.HasError() ? null : res.Get();
      if (shape) shape.AddRef();   // the body keeps it; the settings that made it can go
      J.destroy(v); J.destroy(s);
      return shape;
    };
    // points that lie flat (a label, a sliver) make no hull: then the box around them, at least 8 mm thick
    const box = () => {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = 0; i < points.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], points[i + k]); b[k + 3] = Math.max(b[k + 3], points[i + k]); }
      for (let k = 0; k < 3; k++) { const c = (b[k] + b[k + 3]) / 2, h = Math.max(0.004, (b[k + 3] - b[k]) / 2); b[k] = c - h; b[k + 3] = c + h; }
      const out = [];
      for (let i = 0; i < 8; i++) out.push(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]);
      return out;
    };
    return make(points) || make(box());
  }

  // move a kinematic body to a pose over dt, so it carries its speed into whatever it hits (a held thing, a falling rack)
  drive(b, pos, quat, dt) {
    this.rv.Set(pos.x, pos.y, pos.z); this.q.Set(quat.x, quat.y, quat.z, quat.w);
    this.bodies.MoveKinematic(b.id, this.rv, this.q, dt);
  }

  // take a body out of the world and put it back (a glass that broke; it comes back on a restart)
  park(b) { if (!b.out) { this.bodies.RemoveBody(b.id); b.out = true; } }
  unpark(b) { if (b.out) { this.bodies.AddBody(b.id, J.EActivation_Activate); b.out = false; } }
  // gone for good (a shard of glass, when the level restarts)
  remove(b) {
    this.park(b); this.bodies.DestroyBody(b.id);
    this.byIndex.delete(b.index); const i = this.loose.indexOf(b); if (i >= 0) this.loose.splice(i, 1);
  }

  // Bumps, knocks and landings, gathered while the world steps (read them after it). Each is { a, b, speed, at }:
  // a and b are the loose things touched (null for the room), speed how fast they met in m/s.
  listen() {
    if (this.impacts) return this.impacts;
    this.impacts = [];
    const l = new J.ContactListenerJS();
    const vel = (body, x, y, z, out) => {
      const v = body.GetLinearVelocity(), w = body.GetAngularVelocity(), c = body.GetCenterOfMassPosition();
      const rx = x - c.GetX(), ry = y - c.GetY(), rz = z - c.GetZ();
      out[0] = v.GetX() + w.GetY() * rz - w.GetZ() * ry; out[1] = v.GetY() + w.GetZ() * rx - w.GetX() * rz; out[2] = v.GetZ() + w.GetX() * ry - w.GetY() * rx;
    };
    const v1 = [0, 0, 0], v2 = [0, 0, 0];
    l.OnContactAdded = (p1, p2, pm) => {
      const b1 = J.wrapPointer(p1, J.Body), b2 = J.wrapPointer(p2, J.Body);
      const a = this.byIndex.get(b1.GetID().GetIndex()) || null, b = this.byIndex.get(b2.GetID().GetIndex()) || null;
      if (!a && !b) return;
      const m = J.wrapPointer(pm, J.ContactManifold), n = m.mWorldSpaceNormal, p = m.GetWorldSpaceContactPointOn1(0);
      const x = p.GetX(), y = p.GetY(), z = p.GetZ();
      vel(b1, x, y, z, v1); vel(b2, x, y, z, v2);
      const speed = Math.abs((v1[0] - v2[0]) * n.GetX() + (v1[1] - v2[1]) * n.GetY() + (v1[2] - v2[2]) * n.GetZ());
      this.impacts.push({ a, b, speed, at: [x, y, z] });
    };
    l.OnContactPersisted = () => {};
    l.OnContactRemoved = () => {};
    l.OnContactValidate = () => J.ValidateResult_AcceptAllContactsForThisBodyPair;
    this.system.SetContactListener(l);
    this.listener = l;
    return this.impacts;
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
  // asleep: it stays exactly where it is, whatever it overlaps, until something moving touches it
  sleep(b) { if (!b.out) this.bodies.DeactivateBody(b.id); }

  speed(b) { const v = this.bodies.GetLinearVelocity(b.id); return Math.hypot(v.GetX(), v.GetY(), v.GetZ()); }
  velocity(b) { const v = this.bodies.GetLinearVelocity(b.id); return [v.GetX(), v.GetY(), v.GetZ()]; }

  // the world first, then the helpers made for it, which live in Jolt's own memory and are not garbage collected
  free() {
    J.destroy(this.jolt);
    if (this.listener) J.destroy(this.listener);
    for (const f of [this.fMove, this.fProbe]) { J.destroy(f.bp); J.destroy(f.obj); }
    for (const o of [this.bodyFilter, this.shapeFilter, this.gravity, this.v, this.rv, this.update, this.ray_, this.raySettings, this.rayHit, this.versus, this.identity, this.q, this.w]) J.destroy(o);
  }

  // What a ray from origin along dir meets first within max: { b, dist } where b is the loose thing hit, or null for
  // the room. Null if nothing. People are not seen.
  pick(origin, dir, max) {
    this.rv.Set(origin.x, origin.y, origin.z); this.v.Set(dir.x * max, dir.y * max, dir.z * max);
    this.ray_.mOrigin = this.rv; this.ray_.mDirection = this.v;
    this.rayHit.Reset();
    this.system.GetNarrowPhaseQuery().CastRay(this.ray_, this.raySettings, this.rayHit, this.fMove.bp, this.fMove.obj, this.bodyFilter, this.shapeFilter);
    if (!this.rayHit.HadHit()) return null;
    return { b: this.byIndex.get(this.rayHit.mHit.mBodyID.GetIndex()) || null, dist: this.rayHit.mHit.mFraction * max };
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
