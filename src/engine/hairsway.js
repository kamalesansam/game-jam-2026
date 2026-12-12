// Hair that swings: spring chains on a character's Hair bones (HairNN_0 ... HairNN_3 under the head bone).
//
// The same model as tools/blender/avatar/fab_hair_sim.py, which made the render clip: each chain is a row of
// points hanging from the head. Every step a point keeps its momentum, falls under gravity, is pulled back toward
// where the rest pose puts it relative to the head (harder near the root), keeps its distance to the point above,
// and is pushed out of the head and shoulders. The bones are then turned to follow the points.
// The damping works on motion relative to the head, not to the air: walking or running at a steady pace leaves
// the hair hanging as it does at rest, and only the head's changes of speed (each step's bob, a start, a stop,
// a turn) swing it. Damping against the air made the hair stream straight back and bare the scalp at a jog.
// A head that jumps more than TELEPORT in one frame (a teleport, a cut) resets its hair instead of flinging it.
// Hair is rooted along the scalp, so each point may leave its rest place only so far: nothing near the root, up to
// SWING of the strand's length at the tip. A jog's bounce then lifts the ends without flipping the hair off the scalp.
//
// Use: const sway = new HairSway(model);  then every frame, after the animation has posed the skeleton:
//      sway.update(dt);
// A model with no Hair bones gets an inert HairSway (update does nothing).
import * as THREE from 'three';

const GRAVITY = 9.8;
const DAMPING = 0.90;
const STIFF_ROOT = 0.30, STIFF_TIP = 0.035;
const SUBSTEP = 1 / 48;
const MAX_STEPS = 4;
const TELEPORT = 0.5;   // metres in one frame
const SWING = 0.22;     // how far the tip may leave its rest place, as a share of the strand's length (grows as t squared)

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export class HairSway {
  constructor(model) {
    this.chains = [];
    this.head = null;
    this.bones = {};
    model.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    this.head = this.bones['Bip01_Head'] || this.bones['Bip01 Head'] || null;
    const rows = {};
    for (const [name, b] of Object.entries(this.bones)) {
      const m = name.match(/^Hair(\d+)_(\d+)$/);
      if (m) (rows[m[1]] ||= [])[+m[2]] = b;
    }
    if (!this.head) return;
    this.neck = this.bones['Bip01_Neck'] || this.bones['Bip01 Neck'];
    this.shoulders = ['L', 'R'].map((s) => this.bones[`Bip01_${s}_UpperArm`] || this.bones[`Bip01 ${s} UpperArm`]).filter(Boolean);
    model.updateMatrixWorld(true);
    const headInv = new THREE.Matrix4().copy(this.head.matrixWorld).invert();
    for (const row of Object.values(rows)) {
      const bones = row.filter(Boolean);
      if (!bones.length) continue;
      // joints: every bone's origin, then a tip one bone-length past the last (its child offset, repeated)
      const world = bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
      const last = world[world.length - 1], prev = world[world.length - 2] || new THREE.Vector3().setFromMatrixPosition(this.head.matrixWorld);
      world.push(last.clone().add(last.clone().sub(prev)));
      const rest = world.map((p) => p.clone().applyMatrix4(headInv));
      const len = world.slice(1).map((p, i) => p.distanceTo(world[i]));
      // each bone's rest direction toward its child, in its own local space
      const restDir = bones.map((b, i) => {
        const inv = new THREE.Matrix4().copy(b.matrixWorld).invert();
        return world[i + 1].clone().applyMatrix4(inv).normalize();
      });
      const restQ = bones.map((b) => b.quaternion.clone());
      const total = len.reduce((a, b) => a + b, 0);
      const reach = world.map((p, i) => SWING * total * (i / (world.length - 1)) ** 2);
      this.chains.push({ bones, rest, len, reach, restDir, restQ, x: world.map((p) => p.clone()), xp: world.map((p) => p.clone()),
        r: world.map((p) => p.clone()), va: world.map(() => new THREE.Vector3()) });   // rigid-hair point, its velocity
    }
    this.acc = 0;
  }

  colliders() {
    const out = [];
    const h = new THREE.Vector3().setFromMatrixPosition(this.head.matrixWorld);
    if (this.neck) {
      const n = new THREE.Vector3().setFromMatrixPosition(this.neck.matrixWorld);
      out.push([h.clone().add(h.clone().sub(n).normalize().multiplyScalar(0.07)), 0.115]);
    } else out.push([h, 0.12]);
    for (const s of this.shoulders) out.push([new THREE.Vector3().setFromMatrixPosition(s.matrixWorld).add(new THREE.Vector3(0, 0.02, 0)), 0.075]);
    return out;
  }

  step(dt, cols) {
    const H = this.head.matrixWorld;
    for (const c of this.chains) {
      const n = c.x.length;
      c.x[0].copy(c.rest[0]).applyMatrix4(H);
      c.xp[0].copy(c.x[0]);
      for (let i = 1; i < n; i++) {
        const t = i / (n - 1);
        const k = STIFF_ROOT + (STIFF_TIP - STIFF_ROOT) * t;
        _v.copy(c.rest[i]).applyMatrix4(H);                      // where the rest pose wants it
        _u.copy(c.va[i]).multiplyScalar(dt);                     // how far the head carries that point this step
        _w.copy(c.x[i]).sub(c.xp[i]).sub(_u).multiplyScalar(DAMPING).add(_u);   // momentum, damped against the head
        c.xp[i].copy(c.x[i]);
        c.x[i].add(_w);
        c.x[i].y -= GRAVITY * dt * dt;                           // three.js: Y up
        c.x[i].addScaledVector(_v.sub(c.x[i]), k);
      }
      for (let it = 0; it < 3; it++) {
        for (let i = 1; i < n; i++) {
          _v.copy(c.x[i]).sub(c.x[i - 1]);
          const d = _v.length();
          if (d > 1e-9) c.x[i].copy(c.x[i - 1]).addScaledVector(_v, c.len[i - 1] / d);
          for (const [cc, r] of cols) {
            _w.copy(c.x[i]).sub(cc);
            const e = _w.length();
            if (e < r && e > 1e-9) c.x[i].copy(cc).addScaledVector(_w, r / e);
          }
          _w.copy(c.x[i]).sub(c.r[i]);                           // rooted: no further from its rest place than reach
          const off = _w.length();
          if (off > c.reach[i]) c.x[i].copy(c.r[i]).addScaledVector(_w, c.reach[i] / off);
        }
      }
    }
  }

  apply() {
    for (const c of this.chains) {
      for (let i = 0; i < c.bones.length; i++) {
        const b = c.bones[i];
        b.quaternion.copy(c.restQ[i]);
        b.updateMatrixWorld(true);
        // the wanted direction, in the bone's own space; turn the rest direction onto it
        _m.copy(b.matrixWorld).invert();
        _v.copy(c.x[i + 1]).applyMatrix4(_m).normalize();       // the bone's origin is (0,0,0) in its own space
        _q.setFromUnitVectors(c.restDir[i], _v);
        b.quaternion.multiply(_q);
        b.updateMatrixWorld(true);
      }
    }
  }

  reset() {
    if (!this.head) return;
    for (const c of this.chains) {
      for (let i = 0; i < c.x.length; i++) {
        c.x[i].copy(c.rest[i]).applyMatrix4(this.head.matrixWorld);
        c.xp[i].copy(c.x[i]); c.r[i].copy(c.x[i]); c.va[i].set(0, 0, 0);
      }
    }
  }

  update(dt) {
    if (!this.head || !this.chains.length) return;
    this.head.updateMatrixWorld(true);
    const H = this.head.matrixWorld;
    for (const c of this.chains) {   // the head's own motion this frame, carried by every point of rigid hair
      let jump = false;
      for (let i = 0; i < c.x.length; i++) {
        _v.copy(c.rest[i]).applyMatrix4(H);
        if (_v.distanceTo(c.r[i]) > TELEPORT) jump = true;
        if (dt > 0) c.va[i].copy(_v).sub(c.r[i]).divideScalar(dt); else c.va[i].set(0, 0, 0);
        c.r[i].copy(_v);
      }
      if (jump) for (let i = 0; i < c.x.length; i++) { c.x[i].copy(c.r[i]); c.xp[i].copy(c.r[i]); c.va[i].set(0, 0, 0); }
    }
    const cols = this.colliders();
    this.acc = Math.min(this.acc + dt, SUBSTEP * MAX_STEPS);
    while (this.acc >= SUBSTEP) {
      this.step(SUBSTEP, cols);
      this.acc -= SUBSTEP;
    }
    this.apply();
  }
}
