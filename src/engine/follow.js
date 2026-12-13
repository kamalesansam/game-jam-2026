import * as THREE from 'three';

// Third-person camera over the right shoulder. When the lead is backed into a corner or against a cabinet, so that the
// boom would be pushed in closer than about a metre, it does what third-person games do: it turns toward the open
// room and pulls back to a wider, diagonal view (about 35 degrees down, 3.3 m off), well away from the corner, with
// the lead in the middle of it. Once there is room behind the lead again it zooms back in to the shoulder.
const SWINGS = [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.0, -2.0, 2.6, -2.6, Math.PI];   // turns of the boom tried in a corner
const SIDE = 0.2;           // half the width of the camera's body: two more rays this far either side
const WIDE = { tilt: 0.5, dist: 3.3, low: -0.75 };   // the corner view: extra tilt down, length, steepest pitch
const NEED = 1.15;          // the boom backs off to the corner view once a wall would push it in closer than this
const MIN_PITCH = -1.2;

export class FollowCamera {
  constructor(camera, physics) {
    this.camera = camera;
    this.physics = physics;
    this.yaw = Math.PI;       // facing north, into the room
    this.pitch = -0.08;
    this.dist = 2.5;
    this.cur = 2.5;
    this.height = 1.5;
    this.shoulder = 0.42;
    this.sens = 0.0024;
    this.lift = 0;            // how far into the wide corner view it is (0 shoulder, WIDE.tilt wide), eased
    this.want = 0;            // where it is heading (0 or WIDE.tilt)
    this.turning = 0;         // which way it is turning itself out of a corner (-1, 0, 1)
    this.pivot = new THREE.Vector3();
    this.fwd = new THREE.Vector3();   // the boom's line (the camera looks along it), rise included
    this.tmp = new THREE.Vector3();
    this.side = new THREE.Vector3();
    this.end = new THREE.Vector3();
    this.head = new THREE.Vector3();
  }
  look(dx, dy) {
    this.yaw -= dx * this.sens;
    this.pitch = Math.max(-1.1, Math.min(0.9, this.pitch - dy * this.sens));   // about 80 degrees of travel in all
  }
  // forward on the floor, for camera-relative walking
  heading(out) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  // the boom's line for a yaw and a pitch
  line(out, yaw, pitch) { const cp = Math.cos(pitch); return out.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp); }
  // how far back along -dir the camera can sit before its body meets something: three rays, the middle one and one
  // either side of it, so a wall that runs along the boom does not slice through the near edge of the picture (whether
  // to rise at all reads the middle one only, so a worktop's corner beside the boom does not lift the camera)
  clear(dir, max, sides = true) {
    const ph = this.physics, p = this.pivot;
    const bx = -dir.x, by = -dir.y, bz = -dir.z;
    let best = max + 0.3;
    // the ceiling is not a body in the physics: the room's height stands in for it
    const H = ph.data && ph.data.size && ph.data.size[1];
    if (H && by > 0.01) best = Math.min(best, Math.max(0, (H - 0.05 - p.y) / by));
    const mid = ph.ray(p, { x: bx, y: by, z: bz }, max + 0.3);
    if (mid !== null) best = mid;
    // the side rays leave the pivot and reach SIDE off the line at the far end
    const sx = dir.z, sz = -dir.x, sl = Math.hypot(sx, sz) || 1;
    if (sides) for (const s of [-1, 1]) {
      const ex = bx * max + (sx / sl) * SIDE * s, ey = by * max, ez = bz * max + (sz / sl) * SIDE * s;
      const len = Math.hypot(ex, ey, ez);
      const hit = ph.ray(p, { x: ex / len, y: ey / len, z: ez / len }, len + 0.3);
      if (hit !== null) best = Math.min(best, hit * (max / len));
    }
    return Math.max(0, best - 0.25);
  }
  update(dt, feet, exclude) {
    // the shoulder offset is only taken as far as there is room for it beside the head, and fades in the wide view, so
    // the lead sits in the middle of it
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);   // right of the heading
    this.head.set(feet.x, feet.y + this.height, feet.z);
    const room = this.physics.ray(this.head, { x: rx, y: 0, z: rz }, this.shoulder + 0.25, exclude);
    const sh = (room === null ? this.shoulder : Math.max(0, Math.min(this.shoulder, room - 0.25))) * Math.max(0, 1 - this.lift / WIDE.tilt);
    this.pivot.set(this.head.x + rx * sh, this.head.y, this.head.z + rz * sh);

    // tilted down by up to WIDE.tilt in the wide view, never steeper than WIDE.low (or than the player's own look)
    const pitchAt = (tilt) => Math.max(MIN_PITCH, Math.min(this.pitch, Math.max(WIDE.low, this.pitch - tilt)));
    const at = (tilt, swing, len, sides) => this.clear(this.line(this.tmp, this.yaw + swing, pitchAt(tilt)), len, sides);
    // the wide view starts once a wall would push the boom in closer than NEED, and holds until the shoulder view has
    // nearly its whole length free again ("enough range"), then zooms back in
    const shoulder = at(0, 0, this.dist, true);   // judged with the same three rays the camera is placed by
    const wide = this.want > 0 ? shoulder < Math.min(this.dist * 0.9, NEED + 0.6) : shoulder < NEED;
    let swing = 0;
    if (wide) {
      // the open side: the turn whose wide view has the most room, small turns preferred, and the way it is already
      // turning kept, so it does not swing back and forth
      let best = -1;
      for (const sw of SWINGS) {
        const c = Math.min(at(WIDE.tilt, sw, WIDE.dist, true), WIDE.dist);
        const score = c - 0.45 * Math.abs(sw) - (this.turning && sw && Math.sign(sw) !== this.turning ? 0.4 : 0);
        if (score > best + 0.05) { best = score; swing = sw; }
      }
    }
    this.want = wide ? WIDE.tilt : 0;
    this.turning = swing === 0 ? 0 : Math.sign(swing);
    // the camera turns itself toward the open room, as other games do; the lead's walking follows the camera
    if (swing !== 0) this.yaw += Math.sign(swing) * Math.min(Math.abs(swing), dt * 1.8);
    // ease out to the wide view and back in to the shoulder
    this.lift += (this.want - this.lift) * Math.min(1, dt * (this.want > this.lift ? 4 : 2.5));
    const k = this.lift / WIDE.tilt, len = this.dist + (WIDE.dist - this.dist) * k;

    this.line(this.fwd, this.yaw, pitchAt(this.lift));
    const want = Math.max(0.35, Math.min(len, this.clear(this.fwd, len)));
    // pull in at once, ease back out
    this.cur = want < this.cur ? want : this.cur + (want - this.cur) * Math.min(1, dt * 4);
    this.camera.position.set(this.pivot.x - this.fwd.x * this.cur, this.pivot.y - this.fwd.y * this.cur, this.pivot.z - this.fwd.z * this.cur);
    this.tmp.copy(this.pivot).addScaledVector(this.fwd, 6);
    this.camera.lookAt(this.tmp);
  }
}
