import * as THREE from 'three';
import { sound } from './sound.js';

// Footsteps: a recorded shoe on a wooden floor, played each time one of a lead's feet comes down.
// The recordings are public/sfx/step_walk1-5.ogg and step_run1-5.ogg (Oculus Audio Pack, CC BY 4.0, see CREDITS.md);
// src/engine/sound.js plays them under the names `step` and `steprun` (the player's own feet) and `step2` and
// `steprun2` (anyone else's, quieter, under names of their own so the two never cut each other off).
//
// It listens to the picture itself, not to a clock or a step counter, so the sound cannot drift from the feet: a foot
// that has been swinging ahead of the body and then, close to the floor, comes back under the body as fast as the
// body goes forward is standing on the floor: it has just landed, whatever clip, blend or frame rate put it there.
// Both are judged against how far the body itself moved in the same moment, so it needs no time step, and along the
// way the body faces, so it still holds when the body slides along a wall and no foot truly stops over the floor.
// Standing still moves no foot, so it is silent. How high the foot rose says what kind of step it was: a running
// stride lifts it well over a walking one.
const PLANT = 0.65;   // a foot coming back under the body at more than this share of the body's own pace is down
const NEAR = 0.07;    // ... if it is within this many metres of the height it stands at
const RUN = 0.26;     // a foot that rose higher than this (metres) was running
const tmp = new THREE.Vector3();

export class Footsteps {
  constructor(model) {
    this.model = model;
    const B = {};
    model.traverse((o) => { if (o.isBone) B[o.name.replace(/[ .]/g, '_')] = o; });
    this.feet = ['L', 'R'].map((s) => B[`Bip01_${s}_Foot`]).filter(Boolean)
      .map((bone) => ({ bone, low: Infinity, x: null, z: 0, swing: false, peak: 0, n: 0 }));
    this.bx = null; this.bz = 0;
    this.count = 0;   // steps heard so far (for tests)
  }

  // active (0 to 1): how much of the body the gaits have. While a one-off clip (a jump, a reach) has it, the feet are
  // that clip's business and stay silent; whoever plays the clip makes its sound (the jump's landing).
  // Call after the pose is set and the model's own world matrices are current (the actor's need not be: where the
  // actor stands is read from its position, which is always up to date, not from its matrix, which waits for a render).
  update(active = 1) {
    const root = this.model.parent;
    if (!root || !this.feet.length) return;
    const ry = root.rotation.y, c = Math.cos(ry), s = Math.sin(ry);   // the model faces its own +z: (s, c) on the floor
    const bdx = this.bx === null ? 0 : root.position.x - this.bx, bdz = this.bx === null ? 0 : root.position.z - this.bz;
    const body = Math.hypot(bdx, bdz);
    this.bx = root.position.x; this.bz = root.position.z;
    for (const f of this.feet) {
      root.worldToLocal(f.bone.getWorldPosition(tmp));   // the ankle, in the actor's own frame
      const x = root.position.x + c * tmp.x + s * tmp.z, z = root.position.z - s * tmp.x + c * tmp.z, h = tmp.y;
      // the foot's own travel this moment, along the way the body faces: ahead of the body (+) or back under it (-)
      const rel = f.x === null ? 0 : (x - f.x - bdx) * s + (z - f.z - bdz) * c;
      f.x = x; f.z = z;
      if (active < 0.6) { f.swing = false; f.n = 0; continue; }
      // where this foot stands: the lowest it has been, creeping up slowly so one odd pose cannot fix it too low
      if (h < f.low) f.low = h; else f.low += (h - f.low) * 0.001;
      const rise = h - f.low;
      if (body < 0.0012) { if (++f.n > 20) { f.swing = false; f.n = 0; } continue; }   // the body is not going anywhere
      if (!f.swing) {
        if (rel > 0 && rise > 0.02) { if (++f.n >= 2) { f.swing = true; f.peak = rise; f.n = 0; } } else f.n = 0;
      } else {
        if (rise > f.peak) f.peak = rise;
        if (rel < -PLANT * body && rise < NEAR) { f.swing = false; f.n = 0; this.land(f.peak); }
      }
    }
  }

  land(peak) {
    this.count += 1;
    // only someone walking in a level is heard: an actor's holder carries its name ('player', or the lead's id). The
    // title intro and the lobby hold the model in a bare group and have their own sound, so there the feet stay silent.
    const who = this.model.parent.name;
    if (!who) return;
    const own = who === 'player';
    const run = peak > RUN;
    const weight = run ? 1 : THREE.MathUtils.clamp(peak / 0.17, 0.4, 1);   // a small step is a soft one
    // the sound table holds these recordings at 0.9, so the gain here sets the mix: the player's own feet sit under
    // the room's sounds (about 0.36 in all), the other lead's at half that
    sound.play((run ? 'steprun' : 'step') + (own ? '' : '2'), weight * (own ? 0.4 : 0.2));
  }
}
