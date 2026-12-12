import * as THREE from 'three';
import { joltApi } from './physics.js';

// A person who goes down falls as a Jolt ragdoll: fourteen bodies on their own skeleton, in the pose they were in at
// that moment, joined at the hips, knees, ankles, spine, neck, shoulders and elbows within the range a body has.
// After each step the bodies pose the bones they stand for; the bones between them (collar bones, neck, hands, toes,
// fingers, face) keep the pose they had when the fall began.
//
// It works in any world made by src/engine/physics.js (the kitchen's, the skywalk's collapse), on the 3ds Max Biped rigs
// our people have ("Bip01 L Thigh") and on Mixamo ones ("mixamorig:LeftUpLeg"). The bodies are on their own layer, so
// they land on the room, on loose things and on falling pieces, and on each other, even in a world made with apart: true.

// kind: how the part's shape lies along its bone. joint: a cone (twist about the bone, bend forward and back, side to
// side), or a hinge that folds one way only. front: degrees the middle of a cone's range sits ahead of the parent's
// down (a thigh swings further forward than back). tone: how hard the joint holds its pose at the fall (N m of
// friction), fading as the body goes limp. carry: the share of a push on the upper body this part takes; kick: the
// share of a kick to the legs (a slip); knee: the share of the knees' forward give when a body drops. Masses are a
// 1.75 m person's (74 kg), scaled by height cubed. Lengths in metres for 1.75 m, angles in degrees.
const L_ = '(^|[^a-z])l[ _]?', R_ = '(^|[^a-z])r[ _]?';
const PARTS = [
  { id: 'pelvis', bone: /pelvis$|hips$/i, kind: 'pelvis', mass: 11, carry: 0.5, kick: 0.15 },
  { id: 'spine', bone: /spine1$/i, parent: 'pelvis', kind: 'trunk', to: 'chest', mass: 9, w: 0.14, d: 0.1, carry: 0.75, joint: { twist: 12, bend: 25, side: 15, tone: 45 } },
  { id: 'chest', bone: /spine2$/i, parent: 'spine', kind: 'trunk', to: /neck$/i, mass: 14, w: 0.17, d: 0.11, carry: 1, joint: { twist: 12, bend: 20, side: 12, tone: 35 } },
  { id: 'head', bone: /head$/i, parent: 'chest', kind: 'head', mass: 5, r: 0.09, carry: 1, joint: { twist: 45, bend: 35, side: 25, tone: 12 } },
  { id: 'armL', bone: new RegExp(L_ + 'upperarm$|leftarm$', 'i'), parent: 'chest', kind: 'limb', to: 'foreL', mass: 2.2, r: 0.05, carry: 1, joint: { twist: 45, bend: 80, side: 70, front: 30, tone: 6 } },
  { id: 'foreL', bone: new RegExp(L_ + 'forearm$|leftforearm$', 'i'), parent: 'armL', kind: 'limb', to: new RegExp(L_ + 'hand$|lefthand$', 'i'), reach: 0.09, mass: 1.8, r: 0.042, carry: 1, joint: { hinge: 'elbow', max: 145, tone: 3 } },
  { id: 'armR', bone: new RegExp(R_ + 'upperarm$|rightarm$', 'i'), parent: 'chest', kind: 'limb', to: 'foreR', mass: 2.2, r: 0.05, carry: 1, joint: { twist: 45, bend: 80, side: 70, front: 30, tone: 6 } },
  { id: 'foreR', bone: new RegExp(R_ + 'forearm$|rightforearm$', 'i'), parent: 'armR', kind: 'limb', to: new RegExp(R_ + 'hand$|righthand$', 'i'), reach: 0.09, mass: 1.8, r: 0.042, carry: 1, joint: { hinge: 'elbow', max: 145, tone: 3 } },
  { id: 'thighL', bone: new RegExp(L_ + 'thigh$|leftupleg$', 'i'), parent: 'pelvis', kind: 'limb', to: 'calfL', mass: 8.5, r: 0.075, carry: 0.3, kick: 0.4, knee: 0.6, joint: { twist: 20, bend: 70, side: 30, front: 25, tone: 35 } },
  { id: 'calfL', bone: new RegExp(L_ + 'calf$|leftleg$', 'i'), parent: 'thighL', kind: 'limb', to: 'footL', mass: 3.8, r: 0.055, carry: 0.1, kick: 0.8, knee: 1, joint: { hinge: 'knee', max: 140, tone: 30 } },
  { id: 'footL', bone: new RegExp(L_ + 'foot$|leftfoot$', 'i'), parent: 'calfL', kind: 'limb', to: new RegExp(L_ + 'toe0$|lefttoebase$', 'i'), reach: 0.05, mass: 1.1, r: 0.03, kick: 1, joint: { twist: 10, bend: 30, side: 15, tone: 8 } },
  { id: 'thighR', bone: new RegExp(R_ + 'thigh$|rightupleg$', 'i'), parent: 'pelvis', kind: 'limb', to: 'calfR', mass: 8.5, r: 0.075, carry: 0.3, kick: 0.4, knee: 0.6, joint: { twist: 20, bend: 70, side: 30, front: 25, tone: 35 } },
  { id: 'calfR', bone: new RegExp(R_ + 'calf$|rightleg$', 'i'), parent: 'thighR', kind: 'limb', to: 'footR', mass: 3.8, r: 0.055, carry: 0.1, kick: 0.8, knee: 1, joint: { hinge: 'knee', max: 140, tone: 30 } },
  { id: 'footR', bone: new RegExp(R_ + 'foot$|rightfoot$', 'i'), parent: 'calfR', kind: 'limb', to: new RegExp(R_ + 'toe0$|righttoebase$', 'i'), reach: 0.05, mass: 1.1, r: 0.03, kick: 1, joint: { twist: 10, bend: 30, side: 15, tone: 8 } },
];
const LIMP = 0.15;   // the share of its tone a joint keeps once the body has gone limp: enough to come to rest
const DEG = Math.PI / 180;
const at = (o) => o.getWorldPosition(new THREE.Vector3());
let made = 0;   // each ragdoll is its own collision group: its parts skip only their own neighbours

// world: a Physics. model: a person's model, posed, in the scene. height: theirs in metres. facing: the way they face
// (radians about y, 0 is +z). vel: [x, y, z] m/s they were moving at. push: [x, y, z] m/s more for the upper body (a
// shove topples them). kick: [x, y, z] m/s more for the legs (a slip takes the feet away). tone: how much they hold
// themselves at the fall (1 braces, 0 drops like a faint); it fades over limp seconds. Returns null if the skeleton
// lacks a part.
export function makeRagdoll(world, model, { height = 1.75, facing = 0, vel = [0, 0, 0], push = [0, 0, 0], kick = [0, 0, 0], tone = 1, limp = 0.5 } = {}) {
  const J = joltApi();
  model.updateWorldMatrix(true, true);
  const bones = [];
  model.traverse((o) => { if (o.isBone) bones.push(o); });
  const find = (re) => bones.find((b) => re.test(b.name));
  const byId = {};
  for (const p of PARTS) { const b = find(p.bone); if (!b) return null; byId[p.id] = { ...p, b }; }
  const list = PARTS.map((p) => byId[p.id]);
  const k = height / 1.75, kg = k * k * k;
  const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
  const hipL = at(byId.thighL.b), hipR = at(byId.thighR.b);
  const left = hipL.clone().sub(hipR).normalize();   // the body's own left, as its hips have it

  // each part's frame: its body's centre and turn, y along the bone and x as near the body's left as that allows
  const frame = (o, along, side) => {
    const y = along.clone().normalize();
    let x = side.clone().addScaledVector(y, -side.dot(y));
    if (x.lengthSq() < 1e-6) x = forward.clone().addScaledVector(y, -forward.dot(y));
    x.normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    return { o, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), x, y, z };
  };
  const end = (p) => typeof p.to === 'string' ? at(byId[p.to].b) : at(find(p.to) || p.b);
  for (const p of list) {
    const from = at(p.b);
    p.joint0 = from;   // where it meets its parent: the root of its own bone
    if (p.kind === 'pelvis') {
      const top = at(byId.spine.b), mid = hipL.clone().add(hipR).multiplyScalar(0.5);
      p.f = frame(mid.clone().lerp(top, 0.5), top.clone().sub(mid), left);
      p.half = [Math.max(0.13 * k, hipL.distanceTo(hipR) / 2 + 0.05 * k), Math.max(0.06 * k, top.distanceTo(mid) / 2), 0.095 * k];
    } else if (p.kind === 'trunk') {
      const to = end(p);
      p.f = frame(from.clone().lerp(to, 0.5), to.clone().sub(from), left);
      p.half = [p.w * k, Math.max(0.04 * k, from.distanceTo(to) / 2), p.d * k];
    } else if (p.kind === 'head') {
      const up = from.clone().sub(at(p.b.parent)).normalize();   // up the neck
      const r = p.r * k, len = 0.2 * k;
      p.f = frame(from.clone().addScaledVector(up, len / 2), up, left);
      p.capsule = [Math.max(0.005, len / 2 - r), r];
    } else {
      let to = end(p);
      if (p.reach) to = to.clone().addScaledVector(to.clone().sub(from).normalize(), p.reach * k);
      const r = p.r * k;
      p.f = frame(from.clone().lerp(to, 0.5), to.clone().sub(from), left);
      p.capsule = [Math.max(0.005, from.distanceTo(to) / 2 - r), r];
    }
  }

  // the skeleton, the parts and their joints
  const settings = new J.RagdollSettings(), skeleton = new J.Skeleton();
  list.forEach((p, i) => { p.i = i; skeleton.AddJoint(p.id, p.parent ? byId[p.parent].i : -1); });
  settings.mSkeleton = skeleton;
  settings.mParts.resize(list.length);
  const temps = [];
  const keep = (o) => { temps.push(o); return o; };
  const v = (a) => keep(new J.Vec3(a.x, a.y, a.z)), rv = (a) => keep(new J.RVec3(a.x, a.y, a.z)), jq = (q) => keep(new J.Quat(q.x, q.y, q.z, q.w));
  for (const p of list) {
    const part = settings.mParts.at(p.i);
    part.SetShape(p.half ? new J.BoxShape(v({ x: p.half[0], y: p.half[1], z: p.half[2] }), Math.min(0.03, Math.min(...p.half) * 0.5), null) : new J.CapsuleShape(p.capsule[0], p.capsule[1], null));
    part.mPosition = rv(p.f.o); part.mRotation = jq(p.f.q);
    part.mMotionType = J.EMotionType_Dynamic;
    part.mObjectLayer = world.layers.BODY;
    part.mMotionQuality = J.EMotionQuality_LinearCast;
    part.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
    part.mMassPropertiesOverride.mMass = p.mass * kg;
    part.mFriction = 0.8; part.mRestitution = 0.02; part.mLinearDamping = 0.05; part.mAngularDamping = 0.6;
    if (!p.parent) continue;
    const parent = byId[p.parent], j = p.joint, bone = p.f.y;
    let c;
    if (j.hinge) {
      // The fold axis: across the bend the joint already has, else the body's own: a knee takes the shin back, an
      // elbow the forearm forward. Its limits count from the pose at the fall: straight to fully folded.
      const a = parent.f.y, want = new THREE.Vector3().crossVectors(a, forward);
      if (j.hinge === 'knee') want.negate();
      if (want.lengthSq() < 0.09) want.copy(left).multiplyScalar(j.hinge === 'knee' ? 1 : -1);
      want.normalize();
      const hinge = new THREE.Vector3().crossVectors(a, bone);
      if (hinge.lengthSq() < 0.01) hinge.copy(want);
      else if (hinge.dot(want) < 0) hinge.negate();   // bent the wrong way: the pose is straighter than straight
      hinge.normalize();
      const bent = Math.atan2(new THREE.Vector3().crossVectors(a, bone).dot(hinge), a.dot(bone));
      let normal = new THREE.Vector3().crossVectors(hinge, bone);
      if (normal.lengthSq() < 1e-4) normal = new THREE.Vector3().crossVectors(hinge, forward);
      normal.normalize();
      c = new J.HingeConstraintSettings();
      c.mSpace = J.EConstraintSpace_WorldSpace;
      c.mPoint1 = c.mPoint2 = rv(p.joint0);
      c.mHingeAxis1 = c.mHingeAxis2 = v(hinge);
      c.mNormalAxis1 = c.mNormalAxis2 = v(normal);
      c.mLimitsMin = Math.min(0, -bent) - 0.03; c.mLimitsMax = Math.max(0.05, j.max * DEG - bent);
      c.mMaxFrictionTorque = j.tone * kg * Math.max(LIMP, tone);
    } else {
      // twist about the bone, bend about the body's left (forward and back), side about the third axis. A cone with a
      // front centres its range ahead of the parent's down, unless the limb is already out past most of that range.
      let mid = bone.clone(), plane = p.f.x.clone();
      if (j.front) {
        const m = parent.f.y.clone().negate().multiplyScalar(Math.cos(j.front * DEG)).addScaledVector(parent.f.z, Math.sin(j.front * DEG)).normalize();
        if (m.angleTo(bone) < 0.8 * Math.min(j.bend, j.side) * DEG) { mid = m; plane = parent.f.x.clone().addScaledVector(m, -parent.f.x.dot(m)).normalize(); }
      }
      const plane2 = plane.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(mid, bone));
      c = new J.SwingTwistConstraintSettings();
      c.mSpace = J.EConstraintSpace_WorldSpace;
      c.mPosition1 = c.mPosition2 = rv(p.joint0);
      c.mTwistAxis1 = v(mid); c.mPlaneAxis1 = v(plane);
      c.mTwistAxis2 = v(bone); c.mPlaneAxis2 = v(plane2);
      c.mTwistMinAngle = -j.twist * DEG; c.mTwistMaxAngle = j.twist * DEG;
      c.mPlaneHalfConeAngle = j.bend * DEG; c.mNormalHalfConeAngle = j.side * DEG;
      c.mMaxFrictionTorque = j.tone * kg * Math.max(LIMP, tone);
    }
    part.mToParent = c;
  }
  settings.Stabilize();
  // parts that touch in this pose (an arm against the chest, the thighs at the hips) never collide with each other
  const mats = new J.ArrayMat44();
  for (const p of list) mats.push_back(J.Mat44.prototype.sRotationTranslation(jq(p.f.q), v(p.f.o)));
  settings.DisableParentChildCollisions(mats.data(), 0.02);
  J.destroy(mats);
  settings.CalculateBodyIndexToConstraintIndex();
  const ragdoll = settings.CreateRagdoll(++made, 0, world.system);
  ragdoll.AddToPhysicsSystem(J.EActivation_Activate);
  for (const t of temps) J.destroy(t);

  // moving as the person was, and the shove on the chest
  const BI = world.bodies;
  for (const p of list) p.body = new J.BodyID(ragdoll.GetBodyID(p.i).GetIndexAndSequenceNumber());
  const lin = new J.Vec3(0, 0, 0);
  const buckle = Math.max(0, 0.5 - tone) * 1.4;   // a body that drops goes at the knees first: they come forward
  for (const p of list) {
    const c = p.carry || 0, f = p.kick || 0, g = (p.knee || 0) * buckle;
    lin.Set(vel[0] + push[0] * c + kick[0] * f + forward.x * g, vel[1] + push[1] * c + kick[1] * f, vel[2] + push[2] * c + kick[2] * f + forward.z * g);
    BI.SetLinearVelocity(p.body, lin);
  }
  J.destroy(lin);
  // the joints, to let the body go limp: one for each part after the pelvis, in the parts' order
  const joints = list.slice(1).map((p, n) => ({ base: p.joint.tone * kg, c: J.castObject(ragdoll.GetConstraint(n), p.joint.hinge ? J.HingeConstraint : J.SwingTwistConstraint) }));
  let age = 0, held = Math.max(LIMP, tone);

  // where each bone sits on its body, to pose it from the body
  const mBody = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  for (const p of list) p.offset = mBody.compose(p.f.o, p.f.q, one).clone().invert().multiply(p.b.matrixWorld);
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), mWorld = new THREE.Matrix4(), mLocal = new THREE.Matrix4();
  let gone = false;
  return {
    count: list.length,
    // once a step: the hold on the joints fades from the tone at the fall to limp
    step(dt) {
      if (gone || held <= LIMP) return;
      age += dt;
      const h = Math.max(LIMP, tone * (1 - age / Math.max(limp, 1e-3)));
      if (held - h < 0.02 && h > LIMP) return;
      held = h;
      for (const j of joints) j.c.SetMaxFrictionTorque(j.base * h);
    },
    // the bones, from the bodies: after each physics step
    pose() {
      if (gone) return;
      model.updateWorldMatrix(true, false);
      for (const p of list) {
        const P = BI.GetPosition(p.body), Q = BI.GetRotation(p.body);
        pos.set(P.GetX(), P.GetY(), P.GetZ()); quat.set(Q.GetX(), Q.GetY(), Q.GetZ(), Q.GetW());
        mWorld.multiplyMatrices(mBody.compose(pos, quat, one), p.offset);
        p.b.parent.updateWorldMatrix(true, false);
        mLocal.copy(p.b.parent.matrixWorld).invert().multiply(mWorld);
        mLocal.decompose(p.b.position, p.b.quaternion, p.b.scale);
        p.b.updateMatrixWorld(true);
      }
    },
    // the pelvis: where the body lies
    where(out = new THREE.Vector3()) { const P = BI.GetPosition(byId.pelvis.body); return out.set(P.GetX(), P.GetY(), P.GetZ()); },
    // each part's centre and whether it still moves, for tests
    state() { return list.map((p) => { const P = BI.GetPosition(p.body); return { part: p.id, at: [P.GetX(), P.GetY(), P.GetZ()], awake: BI.IsActive(p.body) }; }); },
    asleep() { return list.every((p) => !BI.IsActive(p.body)); },
    // gone from the world, bodies and joints with it
    remove() {
      if (gone) return;
      gone = true;
      ragdoll.RemoveFromPhysicsSystem();
      J.destroy(ragdoll);
      for (const p of list) J.destroy(p.body);
    },
  };
}
