import * as THREE from 'three';
import { Physics, joltApi } from '../engine/physics.js';

// The skywalk collapse as real physics. The span is a Jolt rigid body hinged at its east bearing; its west end sits on
// the bolt's seat, drops onto it when the bolt shears and swings down when the seat goes. The light strip, the two web
// braces, the seven handrail runs and the pebble are bodies of their own, held to the span until their moment, then
// let go on a hinge or a ball joint (or nothing) and left to gravity, the span and their limits. Grit falls from the
// roof seam at the bolt; glass bursts in from the side panes when the bearing goes.
// Jolt is deterministic and nothing a player does reaches this world, so the chain is simulated once at load and kept:
// pose(t) reads it back for any chain time, forwards or backwards, at any speed.
const STEP = 1 / 60;

// The pebble: a grain of granite about 1.6 cm across, so about 3 g, and its own shape (a hull round its mesh), not a box.
const PEBBLE = { mass: 0.003, friction: 0.35, restitution: 0.5, damping: 0.05, spin: 0.3 };
// a convex hull round points about the body's centre. Jolt's default rounding is bigger than the pebble: kept to 1 mm.
function hullShape(J, pts) {
  const s = new J.ConvexHullShapeSettings();
  for (const p of pts) { const v = new J.Vec3(p[0], p[1], p[2]); s.mPoints.push_back(v); J.destroy(v); }
  s.mMaxConvexRadius = 0.001;
  return s;
}
// the body settings both worlds give the pebble
function pebbleBody(J, shape, pos, motion, layer) {
  const r = new J.RVec3(pos.x, pos.y, pos.z), q = new J.Quat(0, 0, 0, 1);
  const cs = new J.BodyCreationSettings(shape, r, q, motion, layer); J.destroy(r); J.destroy(q);
  cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; cs.mMassPropertiesOverride.mMass = PEBBLE.mass;
  cs.mFriction = PEBBLE.friction; cs.mRestitution = PEBBLE.restitution; cs.mLinearDamping = PEBBLE.damping; cs.mAngularDamping = PEBBLE.spin;
  cs.mAllowSleeping = false; cs.mMotionQuality = J.EMotionQuality_LinearCast;
  return cs;
}

// The pebble's launch from the tread: tried on a bare deck of the same glass until it comes to rest at the chip.
function calibratePebble(J, from, to, hull, halfY) {
  const tryIt = (v) => {
    // the same glass as the deck (friction 0.45), and the same pebble
    const w = new Physics({ size: [30, 4, 8], colliders: [] }, { walls: false, floor: false });
    w.fixed(15, 0.25, 4, 0, -0.25, 0, 0, 0.45);
    const settings = hullShape(J, hull), shape = settings.Create().Get();
    const cs = pebbleBody(J, shape, new THREE.Vector3(from.x, Math.max(from.y, halfY + 0.002), from.z), J.EMotionType_Dynamic, w.layers.DYNAMIC);
    const body = w.bodies.CreateBody(cs); J.destroy(cs); J.destroy(settings);
    const b = { id: body.GetID() }; w.bodies.AddBody(b.id, J.EActivation_Activate);
    w.release(b, v, [4, 1, 6]);
    for (let i = 0; i < 150; i++) w.step(STEP);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(); w.pose(b, p, q); w.free();
    return p;
  };
  let v = [(to.x - from.x) * 2.2, 0.55, (to.z - from.z) * 2.2];
  for (let n = 0; n < 8; n++) {
    const p = tryIt(v), ex = to.x - p.x, ez = to.z - p.z;
    if (Math.hypot(ex, ez) < 0.01) break;
    v = [v[0] + ex * 2.2, v[1], v[2] + ez * 2.2];
  }
  return v;
}

// a small repeatable random, so the grit and the glass fall the same way every time
function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function makeCollapse({ d, T, span, pieces, extra = {}, debrisParent, glassMaterial, tStart = -9.5, tEnd = T.end + 4 }) {
  const J = joltApi();
  const world = new Physics({ size: [1, 1, 1], colliders: [] }, { walls: false, floor: false, apart: true });
  const { STATIC, DYNAMIC } = world.layers;
  const BI = world.bodies;
  const x0 = d.span.x0, x1 = d.span.x1, pv = new THREE.Vector3().fromArray(d.span.pivot);
  const v3 = (x, y, z) => new J.Vec3(x, y, z), r3 = (x, y, z) => new J.RVec3(x, y, z), qI = new J.Quat(0, 0, 0, 1);

  const make = (shapeSettings, pos, layer, motion, { mass, friction = 0.5, restitution = 0.2, damping = 0.05, spin = 0.1 } = {}) => {
    const shape = shapeSettings.Create().Get();   // the creation settings take a finished shape
    const cs = new J.BodyCreationSettings(shape, r3(pos.x, pos.y, pos.z), qI, motion, layer);
    if (mass) { cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; cs.mMassPropertiesOverride.mMass = mass; }
    cs.mFriction = friction; cs.mRestitution = restitution; cs.mLinearDamping = damping; cs.mAngularDamping = spin;
    cs.mAllowSleeping = false; cs.mMotionQuality = J.EMotionQuality_LinearCast;
    const body = BI.CreateBody(cs); J.destroy(cs);
    BI.AddBody(body.GetID(), J.EActivation_Activate);
    return body;
  };
  const box = (h) => new J.BoxShapeSettings(v3(h[0], h[1], h[2]), Math.min(0.01, Math.min(...h) * 0.3));

  // ---- the fixed world: the two landings, and the anchor the east bearing turns on
  world.fixed(1.2, 0.25, 1.5, x0 - 1.2 - 0.02, -0.25, 0);   // west landing floor
  world.fixed(1.2, 0.25, 1.5, x1 + 1.2 + 0.02, -0.25, 0);   // east landing floor
  const anchor = world.fixed(0.05, 0.05, 0.05, pv.x + 0.3, pv.y, pv.z);

  // ---- the span: deck, side walls and roof as one body, built about the east bearing (the span group's own origin).
  // The walls stand just outside the braces and the roof just over the strip, so nothing starts inside them.
  const L = (wx, wy, wz) => v3(wx - pv.x, wy - pv.y, wz - pv.z);
  const tube = new J.StaticCompoundShapeSettings();
  const W = (x1 - x0) / 2, cx = (x0 + x1) / 2;
  tube.AddShape(L(cx, -0.153, 0), qI, box([W, 0.153, 1.5]), 0);          // deck: glass on its frame
  tube.AddShape(L(cx, 1.75, 1.75), qI, box([W, 1.75, 0.05]), 0);         // south wall
  tube.AddShape(L(cx, 1.75, -1.75), qI, box([W, 1.75, 0.05]), 0);        // north wall
  tube.AddShape(L(cx, 3.45, 0), qI, box([W, 0.05, 1.8]), 0);             // roof
  const spanBody = make(tube, pv, STATIC, J.EMotionType_Dynamic, { mass: 6000, friction: 0.45, restitution: 0.08, damping: 0.02, spin: 0.05 });
  const spanId = spanBody.GetID();
  // the bolt's seat under the west end: it drops five centimetres when the bolt shears, and goes when the bearing does
  const seatY = -0.306 - 0.1;
  const seat = make(box([0.15, 0.1, 1.2]), new THREE.Vector3(x0 + 0.18, seatY, 0), DYNAMIC, J.EMotionType_Kinematic, { friction: 0.8, restitution: 0.05 });
  const seatId = seat.GetID();

  const constraints = [];
  const add = (settings, a, b) => { const c = settings.Create(a, b); J.destroy(settings); world.system.AddConstraint(c); constraints.push(c); return c; };
  const hold = (b) => { const s = new J.FixedConstraintSettings(); s.mAutoDetectPoint = true; return add(s, spanBody, b); };
  const hinge = (b, at, axis, normal, lim) => {
    const s = new J.HingeConstraintSettings();
    s.mSpace = J.EConstraintSpace_WorldSpace;
    s.mPoint1 = r3(at.x, at.y, at.z); s.mPoint2 = r3(at.x, at.y, at.z);
    s.mHingeAxis1 = v3(...axis); s.mHingeAxis2 = v3(...axis); s.mNormalAxis1 = v3(...normal); s.mNormalAxis2 = v3(...normal);
    if (lim) { s.mLimitsMin = lim[0]; s.mLimitsMax = lim[1]; }
    return J.castObject(add(s, spanBody, b), J.HingeConstraint);   // Create hands back the base type
  };
  // the east bearing: the span turns about it, west end down, until the span hangs against the tower
  const bearing = (() => {
    const s = new J.HingeConstraintSettings();
    s.mSpace = J.EConstraintSpace_WorldSpace;
    s.mPoint1 = r3(pv.x, pv.y, pv.z); s.mPoint2 = r3(pv.x, pv.y, pv.z);
    s.mHingeAxis1 = v3(0, 0, 1); s.mHingeAxis2 = v3(0, 0, 1); s.mNormalAxis1 = v3(1, 0, 0); s.mNormalAxis2 = v3(1, 0, 0);
    s.mLimitsMin = -0.02; s.mLimitsMax = 1.35;
    return add(s, anchor, spanBody);
  })();

  // ---- the pieces. Each comes in as { pivot, mesh box (world), mass } and gets a body the size of its mesh.
  const items = [];
  const piece = (name, p, opts) => {
    const c = p.box.getCenter(new THREE.Vector3()), h = p.box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    let body;
    if (p.hull) {   // its own shape: points round its mesh, about the centre of its box
      p.hullAt = p.hull.map((q) => [q.x - c.x, q.y - c.y, q.z - c.z]);
      const settings = hullShape(J, p.hullAt), cs = pebbleBody(J, settings.Create().Get(), c, J.EMotionType_Dynamic, DYNAMIC);
      body = BI.CreateBody(cs); J.destroy(cs); J.destroy(settings); BI.AddBody(body.GetID(), J.EActivation_Activate);
    } else body = make(box([Math.max(h.x, 0.012), Math.max(h.y, 0.012), Math.max(h.z, 0.012)]), c.clone().setY(c.y + (p.lift || 0)), DYNAMIC, J.EMotionType_Dynamic, opts);
    // the pivot's place relative to the body at rest: pivot world = body world x rel
    p.pivot.updateMatrixWorld(true);
    const rel = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z).multiply(p.pivot.matrixWorld);
    const it = { name, body, id: body.GetID(), pivot: p.pivot, rel, half: h, centre: c };
    items.push(it);
    return it;
  };
  const strip = piece('strip', pieces.strip, { mass: 18, friction: 0.5, restitution: 0.25, spin: 0.15 });
  const brace = piece('brace', pieces.brace, { mass: 70, friction: 0.6, restitution: 0.1, spin: 0.1 });
  const rib = piece('rib', pieces.rib, { mass: 70, friction: 0.6, restitution: 0.1, spin: 0.1 });
  const rails = pieces.rails.map((r, i) => Object.assign(piece('rail_' + i, r, { mass: 9, friction: 0.5, restitution: 0.2, spin: 0.6 }), { xa: r.xa, xb: r.xb }));
  const pebble = pieces.pebble ? piece('pebble', pieces.pebble, PEBBLE) : null;

  // holds, and the joints each piece turns on once it is let go
  const S = d.strip.p1;
  const stripHold = hold(strip.body);
  const stripHinge = hinge(strip.body, new THREE.Vector3(S[0], S[1], S[2]), [0, 0, 1], [1, 0, 0]);
  const braceJoint = (it, south) => {
    // hinged on its inner bottom edge: turning about the outer one would drive the inner edge into the deck
    const b = it.centre, at = new THREE.Vector3(b.x, b.y - it.half.y, south ? b.z - it.half.z : b.z + it.half.z);
    const stop = Math.acos(Math.min(1, 1.6 / (it.half.y * 2)));   // comes to rest across the tube, its top at shoulder height
    return { hold: hold(it.body), hinge: hinge(it.body, at, [1, 0, 0], [0, 1, 0], [-stop, stop]), in: south ? -1 : 1, at };
  };
  const braceJ = braceJoint(brace, true), ribJ = braceJoint(rib, false);
  // each run, torn from its west post, swings in about the east one like a gate thrown open, hits its stop and bounces
  const railJ = rails.map((r) => ({ hold: hold(r.body), joint: hinge(r.body, new THREE.Vector3(r.xb, d.rail.y, d.rail.z), [0, 1, 0], [1, 0, 0], [-1.55, 0.05]) }));
  for (const j of [stripHinge, braceJ.hinge, ribJ.hinge, ...railJ.map((r) => r.joint)]) j.SetEnabled(false);
  // the pebble rides in the courier's tread (extra.tread(t): where it is while he walks), pops out at extra.pop and
  // skitters into the glass joint at extra.chip. Its launch is found by trying it on a bare deck, so it comes to rest
  // there by itself: nothing places it.
  if (pebble) BI.SetMotionType(pebble.id, J.EMotionType_Kinematic, J.EActivation_Activate);
  if (pebble && extra.tread) { const p0 = extra.tread(tStart); BI.SetPosition(pebble.id, r3(p0.x, p0.y, p0.z), J.EActivation_Activate); }
  const popAt = extra.pop ?? -3, chipAt = extra.chip ? new THREE.Vector3(...extra.chip) : null;
  const tread = (t) => (extra.tread ? extra.tread(t) : pebble.centre.clone());
  const launch = pebble && chipAt ? calibratePebble(J, tread(popAt), chipAt, pieces.pebble.hullAt, pebble.half.y) : [0.2, 0.5, 0];

  // ---- grit, glass and hardware: made here. Loose things are hidden until they fall; fittings are on show from the
  // start, held to the span until their moment.
  const rnd = seeded(7);
  const debris = [];
  const gritMat = new THREE.MeshStandardMaterial({ color: 0x4f4b46, roughness: 0.95, metalness: 0 });
  const chip = (size) => {
    const g = new THREE.IcosahedronGeometry(size, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.7 + rnd() * 0.6), p.getY(i) * (0.5 + rnd() * 0.5), p.getZ(i) * (0.7 + rnd() * 0.6));
    g.computeVertexNormals(); g.computeBoundingBox();
    return g;
  };
  const shard = (size, r = rnd) => {
    const s = new THREE.Shape(), a = r() * Math.PI * 2;
    s.moveTo(Math.cos(a) * size, Math.sin(a) * size);
    s.lineTo(Math.cos(a + 2.1 + r() * 0.5) * size * (0.5 + r() * 0.5), Math.sin(a + 2.1 + r() * 0.5) * size * (0.5 + r() * 0.5));
    s.lineTo(Math.cos(a + 4.0 + r() * 0.6) * size * (0.4 + r() * 0.4), Math.sin(a + 4.0 + r() * 0.6) * size * (0.4 + r() * 0.4));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }); g.center(); g.computeBoundingBox();
    return g;
  };
  const glass = glassMaterial ? glassMaterial.clone() : new THREE.MeshPhysicalMaterial({ color: 0xcfd8dc, roughness: 0.05, transmission: 0.9, thickness: 0.006 });
  glass.side = THREE.DoubleSide;
  const loose = (geo, mat, at, opts, release) => {
    const mesh = geo.isObject3D ? geo : new THREE.Mesh(geo, mat); mesh.visible = false; mesh.castShadow = false; debrisParent.add(mesh);
    const bb = new THREE.Box3().setFromObject(mesh, true), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    // a piece with points of its own (opts.hull, in the world at rest) gets a hull round them, the rest a box
    const shape = opts.hull ? hullShape(J, opts.hull.map((p) => [p.x - at.x, p.y - at.y, p.z - at.z])) : box([Math.max(h.x, 0.006), Math.max(h.y, 0.004), Math.max(h.z, 0.004)]);
    const body = make(shape, at, DYNAMIC, J.EMotionType_Kinematic, opts);
    const x = { mesh, body, id: body.GetID(), at: at.clone(), show: release.t, ...release };
    // until its moment a piece is held to the span, so it rides with it and is never an immovable thing in its way
    BI.SetMotionType(x.id, J.EMotionType_Dynamic, J.EActivation_Activate); x.hold = hold(body);
    debris.push(x);
    return x;
  };
  // ---- fittings: steel, each a real part of how the tube is held up
  const steel = new THREE.MeshStandardMaterial({ color: 0x7d8186, roughness: 0.42, metalness: 0.85 });
  const bolt = (r, len) => {   // a hex bolt along z: shank, head and nut
    const g = new THREE.Group();
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), steel); shank.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.8, r * 1.8, r * 1.1, 6), steel); head.rotation.x = Math.PI / 2; head.position.z = len / 2;
    const nut = head.clone(); nut.position.z = -len / 2 + r * 0.9;
    g.add(shank, head, nut);
    return g;
  };
  const clip = () => {   // a pressed steel saddle clip, as a U over the strip's channel
    const w = 0.05, hgt = 0.045, th = 0.004, sh = new THREE.Shape();
    sh.moveTo(-w / 2 - 0.012, 0); sh.lineTo(-w / 2, 0); sh.lineTo(-w / 2, -hgt); sh.lineTo(w / 2, -hgt); sh.lineTo(w / 2, 0); sh.lineTo(w / 2 + 0.012, 0);
    sh.lineTo(w / 2 + 0.012, th); sh.lineTo(w / 2 - th, th); sh.lineTo(w / 2 - th, -hgt + th); sh.lineTo(-w / 2 + th, -hgt + th); sh.lineTo(-w / 2 + th, th); sh.lineTo(-w / 2 - 0.012, th);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false }); g.center();
    const m = new THREE.Mesh(g, steel); m.rotation.y = Math.PI / 2;   // the U crosses the strip
    const o = new THREE.Group(); o.add(m); return o;
  };

  // the bolt: its head and washer shear off the shank as the span drops onto its seat, and fly
  const bh = extra.boltHead;
  if (bh) loose(bh.mesh, null, bh.at.clone(), { mass: 0.16, friction: 0.4, restitution: 0.35, spin: 0.05, hull: bh.hull },
    { show: -Infinity, t: T.bolt, v: [0.85, 2.1, -0.45], w: [16, 28, -11] });
  // glass at the crack's start spalls off in chips as the bolt goes: thin flakes, a few millimetres across, in the same
  // glass as the rest. They draw on their own random numbers, so everything made after them comes out as it did before.
  const rf = seeded(31), flake = (size) => { const g = shard(size, rf); g.scale(1, 1, 0.3); g.computeBoundingBox(); return g; };
  const CA = extra.crackAt, flakeGlass = glass.clone(); flakeGlass.name = 'glass_flake';
  flakeGlass.roughness = 0.02; flakeGlass.envMapIntensity = 4;   // fresh fracture faces: they glint as they turn
  if (CA) for (let i = 0; i < 9; i++) {
    const a = rf() * Math.PI * 2, sp = 0.5 + rf() * 1.1;
    loose(flake(0.004 + rf() * 0.008), flakeGlass, new THREE.Vector3(CA[0] + 0.03 + rf() * 0.05, 0.006, CA[2] + (rf() - 0.5) * 0.05),
      { mass: 0.001, friction: 0.3, restitution: 0.3, spin: 0.1 },
      { t: T.bolt + rf() * 0.04, v: [Math.cos(a) * sp * 0.6 + 0.2, 0.7 + rf() * 1.0, Math.sin(a) * sp * 0.6], w: [rf() * 40 - 20, rf() * 40 - 20, rf() * 40 - 20] });
  }
  // grit from the roof seam over the bolt, shaken loose as it shears
  for (let i = 0; i < 9; i++) {
    loose(chip(0.008 + rnd() * 0.014), gritMat, new THREE.Vector3(d.bolt[0] + 0.1 + rnd() * 0.5, 3.3, -0.5 + rnd() * 1.0),
      { mass: 0.02, friction: 0.6, restitution: 0.35, spin: 0.2 },
      { t: T.bolt + 0.02 + rnd() * 0.25, v: [(rnd() - 0.5) * 0.4, -0.3, (rnd() - 0.5) * 0.4], w: [rnd() * 8 - 4, rnd() * 8 - 4, rnd() * 8 - 4] });
  }
  // the strip's three clips: the west two pop one at a time as the racking pulls the strip down, the east one goes with it
  const sx0 = d.strip.p0[0], sx1 = d.strip.p1[0], sy = d.strip.p1[1] + 0.07, sz = d.strip.p1[2];
  const clips = [[sx0 + 0.12, T.strip - 0.1], [(sx0 + sx1) / 2, T.strip + 0.02], [sx1 - 0.06, T.stripLet]].map(([x, t]) =>
    loose(clip(), null, new THREE.Vector3(x, sy, sz), { mass: 0.06, friction: 0.5, restitution: 0.4, spin: 0.1 },
      { show: -Infinity, t, v: [(rnd() - 0.5) * 0.8, 0.6 + rnd() * 0.5, 0.4 + rnd() * 0.4], w: [rnd() * 20 - 10, rnd() * 20 - 10, rnd() * 20 - 10] }));
  // the brace's top pin: the racking works it out of the joint from 3.2 s, and it shivers free as the brace springs
  const bc = brace.centre, bTop = new THREE.Vector3(bc.x, bc.y + brace.half.y - 0.12, bc.z);
  const pinOut = 0.11, pinFrom = T.brace - 0.2;
  const pin = loose(bolt(0.012, 0.2), null, bTop.clone(), { mass: 0.25, friction: 0.5, restitution: 0.3, spin: 0.1 },
    { show: -Infinity, t: pinFrom, v: [0, 0.25, -pinOut / (T.brace - pinFrom)], w: [0, 0, 9] });
  // the rib's splice bolts shear one by one before it swings down
  const rc = rib.centre, rTop = new THREE.Vector3(rc.x, rc.y + rib.half.y - 0.1, rc.z);
  const splice = [-0.09, 0, 0.09].map((dx, i) => loose(bolt(0.009, 0.16), null, rTop.clone().setX(rTop.x + dx), { mass: 0.12, friction: 0.5, restitution: 0.3, spin: 0.1 },
    { show: -Infinity, t: T.rib - 0.4 + i * 0.17, v: [(rnd() - 0.5) * 0.6, -0.2, 1.0 + rnd() * 0.6], w: [rnd() * 16 - 8, rnd() * 16 - 8, 0] }));
  // a phone and a bag: dropped by the office worker and the courier when they fall, they slide west as the floor tilts
  for (const [o, at, t] of [[extra.phone, extra.phoneAt, extra.phoneT], [extra.bag, extra.bagAt, extra.bagT]]) {
    if (!o || !at) continue;
    loose(o, null, new THREE.Vector3(...at), { mass: o.userData.mass || 0.2, friction: 0.18, restitution: 0.15, spin: 0.3 },
      { t, v: [0.3, 0.6, 0.1], w: [2, 4, 1] });
  }
  // the side bay the brace bursts: its glass comes in with the wind
  const bay = extra.bay;
  if (bay) for (let i = 0; i < 12; i++) {
    loose(shard(0.05 + rnd() * 0.1), glass, new THREE.Vector3(bay[0] + 0.15 + rnd() * (bay[1] - bay[0] - 0.3), 0.5 + rnd() * 2.4, 1.6),
      { mass: 0.15, friction: 0.25, restitution: 0.2, spin: 0.05 },
      { t: extra.bayT + rnd() * 0.12, v: [(rnd() - 0.5) * 0.8, 0.3 + rnd() * 0.8, -(1.4 + rnd() * 2.2)], w: [rnd() * 14 - 7, rnd() * 14 - 7, rnd() * 14 - 7] });
  }
  // the side panes at the west end burst inwards as the bearing goes and the frame racks
  for (let i = 0; i < 14; i++) {
    const south = i % 2 === 0, z = south ? 1.58 : -1.58;
    loose(shard(0.05 + rnd() * 0.09), glass, new THREE.Vector3(x0 + 0.25 + rnd() * 1.6, 1.0 + rnd() * 1.9, z),
      { mass: 0.15, friction: 0.25, restitution: 0.2, spin: 0.05 },
      { t: T.bearing + 0.05 + rnd() * 0.35, v: [(rnd() - 0.5) * 0.6, 0.2 + rnd() * 0.6, (south ? -1 : 1) * (0.8 + rnd() * 1.6)], w: [rnd() * 14 - 7, rnd() * 14 - 7, rnd() * 14 - 7] });
  }

  // ---- run it once, from tStart to tEnd, and keep every frame
  const bodies = [spanId, ...items.map((i) => i.id), ...debris.map((x) => x.id)];
  const N = Math.ceil((tEnd - tStart) / STEP) + 1, SL = bodies.length * 7 + 2;
  const frames = new Float32Array(N * SL);
  const vel = new J.Vec3(0, 0, 0), ang = new J.Vec3(0, 0, 0), rv = new J.RVec3(0, 0, 0);
  const shove = (id, v = [0, 0, 0], w = [0, 0, 0]) => { vel.Set(v[0], v[1], v[2]); ang.Set(w[0], w[1], w[2]); BI.SetLinearAndAngularVelocity(id, vel, ang); BI.ActivateBody(id); };
  // a spin about a joint, not about the body's centre: the centre gets the speed that turning about the joint gives it
  const kick = (it, at, w) => {
    const c = it.body.GetCenterOfMassPosition(), r = new THREE.Vector3(c.GetX() - at.x, c.GetY() - at.y, c.GetZ() - at.z);
    shove(it.id, new THREE.Vector3(...w).cross(r).toArray(), w);
  };
  const let_ = (j) => j.SetEnabled(false), join = (j) => j.SetEnabled(true);
  const tp = new THREE.Vector3(), tq = new THREE.Quaternion();
  let landT = null;
  const stripEndsNow = (out) => { world.pose(strip, tp, tq); const e = new THREE.Vector3(strip.half.x, 0, 0).applyQuaternion(tq); out[0] = tp.x + e.x; out[1] = tp.y + e.y; out[2] = tp.x - e.x; out[3] = tp.y - e.y; return out; };
  const ends = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const t = tStart + i * STEP, t1 = tStart + (i + 1) * STEP, at = (x) => t <= x && x < t1;   // t1 is the next step's t, so no moment falls between steps
    if (pebble && t < popAt) { const p = tread(t1); rv.Set(p.x, p.y, p.z); BI.MoveKinematic(pebble.id, rv, qI, STEP); }
    if (pebble && at(popAt)) { BI.SetMotionType(pebble.id, J.EMotionType_Dynamic, J.EActivation_Activate); shove(pebble.id, launch, [4, 1, 6]); }
    // the gust: the span rocks a centimetre down on its seat and back; the pane edge closes on the pebble
    if (t >= 0 && t < 0.42) { rv.Set(x0 + 0.18, seatY - 0.01 * Math.sin(Math.PI * Math.min(1, t1 / 0.4)), 0); BI.MoveKinematic(seatId, rv, qI, STEP); }
    if (at(T.bolt)) { rv.Set(x0 + 0.18, seatY - 0.05, 0); BI.SetPosition(seatId, rv, J.EActivation_Activate); BI.ActivateBody(spanId); }
    if (at(T.strip)) { let_(stripHold); join(stripHinge); kick(strip, new THREE.Vector3(S[0], S[1], S[2]), [0, 0, 0.6]); }
    if (at(T.stripLet)) { let_(stripHinge); BI.ActivateBody(strip.id); }
    if (at(T.brace)) { let_(braceJ.hold); join(braceJ.hinge); kick(brace, braceJ.at, [braceJ.in * 1.1, 0, 0]); }
    if (at(T.rib)) { let_(ribJ.hold); join(ribJ.hinge); kick(rib, ribJ.at, [ribJ.in * 1.1, 0, 0]); }
    rails.forEach((r, k) => {   // torn from its west post one run after another, whipped in about the east one
      const from = extra.railFrom ?? x0;
      if (r.xb > from && at(T.rail + (T.railEnd - T.rail) * Math.max(0, (r.xa - from) / (x1 - from)))) { let_(railJ[k].hold); join(railJ[k].joint); kick(r, new THREE.Vector3(r.xb, d.rail.y, d.rail.z), [0, -6.5, 0]); }
    });
    if (at(T.bearing)) { rv.Set(x0, -40, 0); BI.SetPosition(seatId, rv, J.EActivation_DontActivate); shove(spanId, [0, 0, 0], [0, 0, 0.3]); }
    for (const x of debris) if (at(x.t)) {
      if (x.hold) let_(x.hold); else BI.SetMotionType(x.id, J.EMotionType_Dynamic, J.EActivation_Activate);
      shove(x.id, x.v, x.w);
    }
    world.step(STEP);
    const o = i * SL;
    bodies.forEach((id, k) => {
      const p = BI.GetPosition(id), q = BI.GetRotation(id);
      frames[o + k * 7] = p.GetX(); frames[o + k * 7 + 1] = p.GetY(); frames[o + k * 7 + 2] = p.GetZ();
      frames[o + k * 7 + 3] = q.GetX(); frames[o + k * 7 + 4] = q.GetY(); frames[o + k * 7 + 5] = q.GetZ(); frames[o + k * 7 + 6] = q.GetW();
    });
    frames[o + SL - 2] = Math.abs(braceJ.hinge.GetCurrentAngle());
    frames[o + SL - 1] = Math.abs(ribJ.hinge.GetCurrentAngle());
    if (landT === null && t1 > T.stripLet) { stripEndsNow(ends); if (Math.min(ends[1], ends[3]) < 0.06) landT = t1 - T.stripLet; }
  }
  world.free();

  // ---- reading it back
  const F = [0, 0, 0];   // the two recorded frames either side of t and how far between them; reused, nothing made per call
  const fi = (t) => { const x = Math.max(0, Math.min(N - 1.001, (t - tStart) / STEP - 1)), i0 = Math.floor(x); F[0] = i0 * SL; F[1] = Math.min(N - 1, i0 + 1) * SL; F[2] = x - i0; return F; };
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const read = (k, t, pos, quat) => {
    const [A, B, s] = fi(t), a = A + k * 7, b = B + k * 7;
    pos.set(frames[a], frames[a + 1], frames[a + 2]).lerp(pb.set(frames[b], frames[b + 1], frames[b + 2]), s);
    quat.set(frames[a + 3], frames[a + 4], frames[a + 5], frames[a + 6]).slerp(qb.set(frames[b + 3], frames[b + 4], frames[b + 5], frames[b + 6]), s);
  };
  const M = new THREE.Matrix4(), spanW = new THREE.Matrix4(), inv = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), tmp = new THREE.Vector3();
  function pose(t) {
    read(0, t, pa, qa);
    span.position.copy(pa); span.quaternion.copy(qa); span.updateMatrixWorld(true);
    inv.copy(span.matrixWorld).invert();
    items.forEach((it, n) => {
      read(1 + n, t, pa, qa);
      M.compose(pa, qa, one).multiply(it.rel);     // the pivot in the world
      M.premultiply(inv).decompose(it.pivot.position, it.pivot.quaternion, tmp);
    });
    debris.forEach((x, n) => {
      x.mesh.visible = t >= x.show;
      read(1 + items.length + n, t, x.mesh.position, x.mesh.quaternion);
    });
  }
  // the strip's two ends (x, y) at chain time t, east end first
  const ENDS = [0, 0, 0, 0];
  const stripEnds = (t) => {
    read(1 + items.indexOf(strip), t, pa, qa);
    const e = tmp.set(strip.half.x, 0, 0).applyQuaternion(qa);
    ENDS[0] = pa.x + e.x; ENDS[1] = pa.y + e.y; ENDS[2] = pa.x - e.x; ENDS[3] = pa.y - e.y;
    return ENDS;
  };
  const angle = (name, t) => { const [A, B, s] = fi(t), k = name === 'brace' ? SL - 2 : SL - 1; return frames[A + k] + (frames[B + k] - frames[A + k]) * s; };
  const centreOf = (name, t) => { read(1 + items.findIndex((i) => i.name === name), t, pa, qa); return pa.clone(); };
  const spanAngle = (t) => { read(0, t, pa, qa); return 2 * Math.atan2(qa.z, qa.w); };
  const pebbleAt = (t, out) => { read(1 + items.indexOf(pebble), t, out, qb); return out; };
  return { pose, stripEnds, angle, centreOf, spanAngle, pebbleAt, popAt, landT: landT ?? 1, frames: N };
}
