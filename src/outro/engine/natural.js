import * as THREE from 'three';
import { Footsteps } from './footsteps.js';

// Small corrections laid over the clips so a lead reads as a person and not a mannequin.
// The leads' clips (rebuilt 12 Dec by tools/blender/export_character.py and tools/avatar/lead_clips.mjs) are the
// capture's own motion, arms included: the walk swings its arms and the run carries them bent, so by default the arms
// are left to the clip. What still needs a hand is the hands themselves: Sam's hand mesh was never fitted to the
// stand-in skeleton, so his wrists bend back and his fingers splay like claws. Over the pose, every frame, this:
//  - straightens the wrist so the hand carries on from the forearm with a slight flex
//  - lays the fingers in a relaxed half-curl, each joint a little more than the one before
//  - and only if asked for (`arms: 1`, for a model whose clips hold the arms stiff): hangs the upper arm under the
//    shoulder, swings it against the leg on the same side and bends the elbow softly
// It also listens for the feet coming down and plays a footstep for each (src/engine/footsteps.js).
// It works in world terms (bone directions), not in one rig's local axes, so it holds for any Bip01 skeleton.
// The leads' faces are skinned to the head bone only, so there are no lids or eyes to move here.

const tmpQ = new THREE.Quaternion(), tmpP = new THREE.Quaternion(), tmpW = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

// turn a bone by a rotation given in world space, then bring its children along
function turnWorld(bone, qWorld) {
  bone.parent.getWorldQuaternion(tmpP);
  tmpQ.copy(tmpP).invert().multiply(qWorld).multiply(tmpP);
  bone.quaternion.premultiply(tmpQ);
  bone.updateMatrixWorld(true);
}

const pos = (b, v) => b.getWorldPosition(v);
function dir(b, child, out) { pos(child, out); return out.sub(pos(b, tmpW)).normalize(); }

export class Natural {
  constructor(model, { arms = 0, wrists = 1, hands = 1, curl = 0.9 } = {}) {
    this.model = model;
    const B = {};
    model.traverse((o) => { if (o.isBone) B[o.name.replace(/[ .]/g, '_')] = o; });
    const g = (n) => B[`Bip01_${n}`];
    this.ok = !!(g('L_UpperArm') && g('R_UpperArm'));
    this.opts = { arms, wrists, hands, curl };
    this.steps = new Footsteps(model);   // a recorded footstep each time a foot comes down (src/engine/footsteps.js)
    this.side = ['L', 'R'].map((s) => ({
      s, upper: g(`${s}_UpperArm`), thigh: g(`${s}_Thigh`), calf: g(`${s}_Calf`), fore: g(`${s}_Forearm`), hand: g(`${s}_Hand`),
      fingers: [0, 1, 2, 3, 4].map((f) => [g(`${s}_Finger${f}`), g(`${s}_Finger${f}1`), g(`${s}_Finger${f}2`)].filter(Boolean)),
    }));
  }

  // active (0 to 1): how much of the body is free; a one-off action such as reaching for a switch takes the arms and
  // wrists back. The fingers stay relaxed throughout: no clip poses them.
  update(active = 1) {
    this.model.updateMatrixWorld(true);
    this.steps.update(active);
    if (!this.ok) return;
    const root = this.model.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(root);
    const a = this.opts.arms * active, wr = this.opts.wrists * active, h = this.opts.hands;
    const d1 = new THREE.Vector3(), d2 = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const S of this.side) {
      if (!S.upper || !S.fore || !S.hand) continue;
      if (a > 0) {
        // upper arm: hang under the shoulder instead of swept back, and swing against the leg on the same side as
        // the legs move (the walk clips barely swing the arms, which is what made the walk read stiff)
        const legF = S.thigh && S.calf ? dir(S.thigh, S.calf, d2).dot(fwd) : 0;
        dir(S.upper, S.fore, d1);
        const back = d1.dot(fwd);
        const swing = THREE.MathUtils.clamp(-legF * 1.1, -0.36, 0.4);
        // and in to the body: some clips (Tanu's) idle with the arms held out in an A-pose; bring the upper arm in to
        // a small gap from the side (outward lean at most `out`, never pulled across the body)
        const side = new THREE.Vector3(1, 0, 0).applyQuaternion(root), lat = d1.dot(side), out = 0.14;
        const inward = Math.abs(lat) > out ? (Math.sign(lat) * out - lat) : 0;
        const want = d1.clone().addScaledVector(fwd, (0.03 + swing - back) * a).addScaledVector(side, inward * a).normalize();
        turnWorld(S.upper, q.setFromUnitVectors(d1, want));
        // elbow: a soft bend, more as the arm comes forward
        dir(S.upper, S.fore, d1); dir(S.fore, S.hand, d2);
        const wantF = d1.clone().addScaledVector(fwd, 0.2 + Math.max(0, swing) * 0.9).normalize();
        turnWorld(S.fore, q.setFromUnitVectors(d2, d2.clone().lerp(wantF, 0.85 * a).normalize()));
      }
      // wrist: the hand carries on from the forearm, flexed a touch toward the palm side, never bent back
      if (wr > 0) {
        dir(S.fore, S.hand, d1);
        const mid = S.fingers[2][0] || S.fingers[1][0];
        if (mid) {
          dir(S.hand, mid, d2);
          const want = d1.clone().addScaledVector(fwd, 0.08).normalize();
          turnWorld(S.hand, q.setFromUnitVectors(d2, d2.clone().lerp(want, wr).normalize()));
        }
      }
      // fingers: a relaxed half-curl. Biped finger joints hinge about their own z.
      if (h > 0) {
        S.fingers.forEach((chain, f) => {
          chain.forEach((b, j) => {
            const curl = f === 0 ? [0.10, 0.18, 0.15][j] : [0.22, 0.38, 0.30][j] + f * 0.04;
            const target = this._relaxed(b, this.opts.curl * curl);
            b.quaternion.slerp(target, 0.85 * h);
          });
        });
        S.hand.updateMatrixWorld(true);
      }
    }
  }

  // the finger's bind rotation (fingers straight) with a curl about its hinge
  _relaxed(b, curl) {
    if (!b.userData.bindQ) b.userData.bindQ = b.quaternion.clone();
    return b.userData.bindQ.clone().multiply(tmpQ.setFromAxisAngle(Z, curl));
  }
}

// Remember each bone's bind rotation before any clip touches it: the relaxed hand is built from it.
export function keepBind(model) {
  model.traverse((o) => { if (o.isBone && !o.userData.bindQ) o.userData.bindQ = o.quaternion.clone(); });
}
