import * as THREE from 'three';

// Feet that stay on the floor. Blending idle into a walk or a jog can push a sole a few centimetres under the floor for
// a few frames, and leaning into a start or a turn can too. After the pose, a foot whose sole is under the floor is put
// back on it by its own leg (two-bone IK): the knee bends, the hip swings the foot up, and the foot keeps the angle it
// had, so the sole rises straight up onto the floor. The knee bends in the plane the clip already has it in, or, when
// the leg is near straight or bent the wrong way, forward, the way a knee goes. A foot above the floor is left as posed.
// The leg takes up only the depth past MIN_DEPTH, so the bend grows from nothing as the sole sinks and shrinks back to
// nothing as it comes up: a nearly straight knee turns a long way for its first millimetres, and starting the bend at
// full depth would make it twitch. (Raising the whole body instead was tried: it floats the other foot, or, held to
// what the other foot allows, makes the body jump up to 3 cm in a frame as that foot leaves the floor.)
//
// A foot can also be dragged along the floor: just after a toe leaves the ground, some clips keep it down while it swings
// forward (slow strolls, and every step shortened by the blend with the idle), so the toe scrapes the floor. A sole point
// on the floor that moves forward against the body is a swinging foot, as a planted foot only ever moves back against
// it: that foot is lifted the same way, to a height that rises with how fast the point goes, up to CLEAR over the floor.
// It eases in and out with that speed, and a planted foot, sliding or not, is never lifted.
//
// The sole is a set of points on the underside of each shoe, each held by the foot and the toe bones. A model can carry
// them (userData.soles, from tools/glb/add_soles.py); otherwise they are found here, as the lowest vertices that the
// foot and toe bones move in the rest pose.
//
// A model can also have knee helper bones that turn part of the way with the calf, to keep the knee round
// (userData.shares, from tools/glb/add_shares.py): when a calf is turned here, its helper is turned with it.

const MIN_DEPTH = 0.002;   // metres a sole may sit under the floor: the leg is bent only for the depth past this
const MAX_LIFT = 0.12;     // the most a foot is raised: past this the pose itself is wrong, and is left alone
const STRAIGHT = 0.09;     // radians short of a straight knee: nearer than this, the clip's knee plane is not trusted
const MAX_POINTS = 48;     // sole points kept per foot when they come from the mesh
const CLEAR = 0.01;        // metres a swinging foot is lifted clear of the floor, at most
const SWING = [0.15, 0.6]; // forward speed against the body, metres a second, over which that lift comes in

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _f = new THREE.Vector3();
const _hip = new THREE.Vector3(), _knee = new THREE.Vector3(), _ankle = new THREE.Vector3(), _goal = new THREE.Vector3();
const _n = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _t = new THREE.Quaternion();
const _o = new THREE.Vector3();

function findLegs(model) {
  const bones = []; model.traverse((o) => { if (o.isBone) bones.push(o); });
  const byName = new Map(bones.map((b) => [b.name, b]));
  const leg = (side, given) => {
    let foot = given && byName.get(given.foot), toe = given && byName.get(given.toe);
    if (!foot) {
      const re = side === 'L' ? /(^|[^a-z])(l|left)([^a-z]|$)|left/i : /(^|[^a-z])(r|right)([^a-z]|$)|right/i;
      foot = bones.find((b) => /foot/i.test(b.name) && !/toe|end|ik|nub|ball/i.test(b.name) && re.test(b.name.replace(/foot/i, ' ')));
    }
    if (!foot) return null;
    if (!toe) toe = foot.children.find((c) => c.isBone && /toe|ball/i.test(c.name)) || null;
    const calf = foot.parent, thigh = calf && calf.parent;
    if (!calf || !calf.isBone || !thigh || !thigh.isBone || !thigh.parent) return null;
    return { foot, toe, calf, thigh, pts: [] };
  };
  const g = model.userData && model.userData.soles;
  const L = leg('L', g && g.L), R = leg('R', g && g.R);
  if (!L || !R || L.foot === R.foot) return null;
  // knee helpers: each a sibling of its calf, turned `turn` of the way from its own rest to the calf's turn
  const sh = model.userData && model.userData.shares;
  for (const l of [L, R]) l.helpers = [];
  if (sh && Array.isArray(sh.bones)) {
    for (const { helper, of } of sh.bones) {
      const h = byName.get(helper), l = [L, R].find((x) => x.calf.name === of);
      if (h && l && h.parent === l.calf.parent) l.helpers.push({ bone: h, rest: h.quaternion.clone(), turn: Number.isFinite(sh.turn) ? sh.turn : 0.5 });
    }
  }
  return { L, R };
}

// sole points from the skinned mesh: vertices mostly moved by the foot and toe bones, and within 1.5 cm of the lowest
// of them in the rest pose, each kept in both bones' own space with the share the foot has in it
function solesFromMesh(model, legs) {
  const found = { L: [], R: [] };
  model.traverse((m) => {
    if (!m.isSkinnedMesh || !m.skeleton) return;
    const sk = m.skeleton, pos = m.geometry.attributes.position, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    if (!pos || !si || !sw) return;
    const ids = {};
    for (const side of ['L', 'R']) ids[side] = [sk.bones.indexOf(legs[side].foot), legs[side].toe ? sk.bones.indexOf(legs[side].toe) : -1];
    if (ids.L[0] < 0 && ids.R[0] < 0) return;
    for (let i = 0; i < pos.count; i++) {
      for (const side of ['L', 'R']) {
        const [fi, ti] = ids[side];
        if (fi < 0) continue;
        let wf = 0, wt = 0;
        for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k), w = sw.getComponent(i, k); if (b === fi) wf += w; else if (b === ti) wt += w; }
        if (wf + wt < 0.6) continue;
        _v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);   // where the skin is in the rest pose
        found[side].push({ v: _v.clone(), w: wf / (wf + wt), fi, ti, sk });
      }
    }
  });
  for (const side of ['L', 'R']) {
    const c = found[side];
    if (!c.length) return false;
    let low = Infinity; for (const p of c) low = Math.min(low, p.v.y);
    const sole = c.filter((p) => p.v.y < low + 0.015);
    const step = Math.max(1, Math.floor(sole.length / MAX_POINTS));
    for (let i = 0; i < sole.length; i += step) {
      const p = sole[i];
      const f = p.v.clone().applyMatrix4(p.sk.boneInverses[p.fi]);
      const t = p.ti >= 0 ? p.v.clone().applyMatrix4(p.sk.boneInverses[p.ti]) : f.clone();
      legs[side].pts.push([p.ti >= 0 ? p.w : 1, f.x, f.y, f.z, t.x, t.y, t.z]);
    }
  }
  return true;
}

// the clips must set these bones every frame, or a bent leg would stay bent; a helper the clips leave alone is left alone
function animated(clips, legs) {
  const names = new Set();
  for (const c of clips) for (const t of c.tracks) if (t.name.endsWith('.quaternion')) names.add(t.name.slice(0, -'.quaternion'.length));
  for (const s of ['L', 'R']) legs[s].helpers = legs[s].helpers.filter((h) => names.has(h.bone.name));
  return ['L', 'R'].every((s) => ['thigh', 'calf', 'foot'].every((k) => names.has(legs[s][k].name)));
}

// rotate a bone by a world rotation q about its own origin
function turn(bone, q) {
  bone.parent.getWorldQuaternion(_qp);
  _t.copy(_qp).invert().multiply(q).multiply(_qp);
  bone.quaternion.premultiply(_t);
  bone.updateMatrixWorld(true);
}

// the lowest point of a sole, world height (the bones' world matrices must be current)
function soleY(l) {
  const F = l.foot.matrixWorld, T = (l.toe || l.foot).matrixWorld;
  let y = Infinity;
  for (const [w, fx, fy, fz, tx, ty, tz] of l.pts) {
    _a.set(fx, fy, fz).applyMatrix4(F); _b.set(tx, ty, tz).applyMatrix4(T);
    y = Math.min(y, w * _a.y + (1 - w) * _b.y);
  }
  return y;
}

// raise one foot by `lift` metres, keeping its angle, by bending the knee and swinging the hip. `fwd`: the way the
// person faces, on the floor.
function raise(l, lift, fwd) {
  l.foot.getWorldQuaternion(_qf);
  l.thigh.getWorldPosition(_hip); l.calf.getWorldPosition(_knee); l.foot.getWorldPosition(_ankle);
  _goal.copy(_ankle); _goal.y += lift;
  const a = _knee.distanceTo(_hip), b = _ankle.distanceTo(_knee);
  const c = THREE.MathUtils.clamp(_goal.distanceTo(_hip), Math.abs(a - b) + 1e-4, a + b - 1e-4);
  // the knee: from its angle now to the one that puts the ankle c from the hip, turning about the knee's hinge. A
  // forward knee's hinge is (hip to ankle) x forward; the clip's own plane is used when the knee is clearly bent that way.
  _u.subVectors(_hip, _knee); _w.subVectors(_ankle, _knee);
  const now = _u.angleTo(_w), want = Math.acos(THREE.MathUtils.clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1));
  _r.subVectors(_ankle, _hip).cross(fwd).normalize();
  _n.crossVectors(_u, _w);
  if (now > Math.PI - STRAIGHT || _n.dot(_r) <= 0 || _n.lengthSq() < 1e-12) {
    // near straight or bent backwards: bend it forward from where it is. The signed angle about the forward hinge.
    _n.copy(_r);
    const signed = Math.atan2(_v.crossVectors(_u, _w).dot(_n), _u.dot(_w));
    if (Math.abs(want - signed) > 1e-5) turn(l.calf, _q.setFromAxisAngle(_n, want - signed));
  } else {
    _n.normalize();
    if (Math.abs(want - now) > 1e-5) turn(l.calf, _q.setFromAxisAngle(_n, want - now));
  }
  // the hip: swing the ankle onto the goal
  l.foot.getWorldPosition(_ankle);
  _u.subVectors(_ankle, _hip).normalize(); _w.subVectors(_goal, _hip).normalize();
  turn(l.thigh, _q.setFromUnitVectors(_u, _w));
  // the foot: back to the angle it had
  l.calf.getWorldQuaternion(_qp);
  l.foot.quaternion.copy(_qp.invert().multiply(_qf));
  l.foot.updateMatrixWorld(true);
  // the knee helpers follow the calf's new turn (they share its parent, so the hip swing already carried them)
  for (const h of l.helpers) { h.bone.quaternion.slerpQuaternions(h.rest, l.calf.quaternion, h.turn); h.bone.updateMatrixWorld(true); }
}

// feet for a model, or null when its skeleton has no legs this can bend. Call it on the rest pose, before any clip has
// moved a bone: the knee helpers' rest is read from it.
export function makeFeet(model, clips) {
  const legs = findLegs(model);
  if (!legs) return null;
  const given = model.userData && model.userData.soles;
  if (given) { legs.L.pts = (given.L && given.L.points) || []; legs.R.pts = (given.R && given.R.points) || []; }
  else if (!solesFromMesh(model, legs)) return null;
  if (!legs.L.pts.length || !legs.R.pts.length || !animated(Object.values(clips).filter(Boolean), legs)) return null;
  const current = () => { for (const s of ['L', 'R']) legs[s].foot.updateWorldMatrix(true, true); };
  for (const s of ['L', 'R']) legs[s].was = new Float64Array(legs[s].pts.length * 2);   // each sole point's x, z as last posed
  const last = new THREE.Vector3();   // where the root was last time
  let seen = false;
  return {
    legs,
    depth: { L: 0, R: 0 },   // how far under the floor each sole was before the fix, last frame (for checks)
    // the lowest point of either sole, world height, in the pose the bones hold now
    lowest() { current(); return Math.min(soleY(legs.L), soleY(legs.R)); },
    // after the pose: put any foot that is under the floor at height `floor` back on it, and lift one the pose drags
    // along the floor clear of it. `root` faces +z. `dt`, the seconds since the last call, is needed for the lift.
    fix(root, floor, dt = 0) {
      current();
      _f.setFromMatrixColumn(root.matrixWorld, 2); _f.y = 0;
      if (_f.lengthSq() < 1e-8) _f.set(0, 0, 1);
      _f.normalize();
      // the body's own speed over the floor, from where the root was last time (not across a jump or a long pause)
      _o.setFromMatrixPosition(root.matrixWorld);
      const go = seen && dt > 0 && dt < 0.1 && _o.distanceToSquared(last) < 0.25;
      const bx = go ? (_o.x - last.x) / dt : 0, bz = go ? (_o.z - last.z) / dt : 0;
      last.copy(_o); seen = true;
      for (const side of ['L', 'R']) {
        const l = legs[side], F = l.foot.matrixWorld, T = (l.toe || l.foot).matrixWorld, was = l.was;
        let low = Infinity, up = 0;
        for (let i = 0; i < l.pts.length; i++) {
          const [w, fx, fy, fz, tx, ty, tz] = l.pts[i];
          _a.set(fx, fy, fz).applyMatrix4(F); _b.set(tx, ty, tz).applyMatrix4(T);
          const x = w * _a.x + (1 - w) * _b.x, y = w * _a.y + (1 - w) * _b.y, z = w * _a.z + (1 - w) * _b.z;
          if (y < low) low = y;
          // on the floor and going forward against the body: lifted to a height that eases from MIN_DEPTH under the
          // floor (where the rule below leaves a sole) to CLEAR over it as that speed rises
          if (go && y - floor < CLEAR) {
            const ahead = ((x - was[2 * i]) / dt - bx) * _f.x + ((z - was[2 * i + 1]) / dt - bz) * _f.z;
            if (ahead > SWING[0]) {
              const k = Math.min(1, (ahead - SWING[0]) / (SWING[1] - SWING[0]));
              up = Math.max(up, floor - MIN_DEPTH + (CLEAR + MIN_DEPTH) * k * k * (3 - 2 * k) - y);
            }
          }
          was[2 * i] = x; was[2 * i + 1] = z;
        }
        const d = floor - low;
        this.depth[side] = d;
        if (d > MIN_DEPTH) up = Math.max(up, d - MIN_DEPTH);
        if (up > 0 && d < MAX_LIFT) raise(l, up, _f);
      }
    },
  };
}
