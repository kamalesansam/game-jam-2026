import * as THREE from 'three';

// Third-person camera over the right shoulder. When a wall or a cabinet would come between it and the lead, it does
// what a third-person game does in a tight spot: it rises over the lead and looks down (a small high view), and if
// even that is boxed in, it swings round to the open side of the room, so it never ends up inside a wall or the
// lead's head in a corner. Out in the open it eases back to the shoulder.
const LIFTS = [0, 0.3, 0.6, 0.9, 1.2, 1.4];   // extra downward tilt of the boom, in radians, tried in turn
const SWINGS = [0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, Math.PI];   // turns of the boom tried over a corner
const SIDE = 0.2;                   // half the width of the camera's body: two more rays this far either side
const MIN_PITCH = -1.45;            // the highest view looks nearly straight down (83 degrees), up under the ceiling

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
    this.lift = 0;            // how far the boom is risen right now (eases toward the wanted rise)
    this.want = 0;            // the rise this spot needs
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
    // the shoulder offset is only taken as far as there is room for it beside the head
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);   // right of the heading
    this.head.set(feet.x, feet.y + this.height, feet.z);
    const room = this.physics.ray(this.head, { x: rx, y: 0, z: rz }, this.shoulder + 0.25, exclude);
    // and it fades as the camera rises, so the high view looks straight down on the lead, not past their shoulder
    const sh = (room === null ? this.shoulder : Math.max(0, Math.min(this.shoulder, room - 0.25))) * Math.max(0, 1 - this.lift / 0.9);
    this.pivot.set(this.head.x + rx * sh, this.head.y, this.head.z + rz * sh);

    // the boom only rises once the wall would push it in closer than about a metre from the lead: a little closer than
    // its full length is still a good view over the shoulder
    const need = Math.min(this.dist, 1.15);
    const at = (lift, swing = 0) => this.clear(this.line(this.tmp, this.yaw + swing, Math.max(MIN_PITCH, this.pitch - lift)), this.dist, lift > 0);
    // the higher the view, the closer it may sit: from above, the lead still has the floor around them in the picture
    const needAt = (i) => (i === 0 ? need : Math.min(need, 0.95));
    let rise = -1, swing = 0, most = 0, mostAt = 0;
    for (let i = 0; i < LIFTS.length; i++) {
      const c = at(LIFTS[i]);
      if (c >= needAt(i)) { rise = i; break; }
      if (c > most + 0.05) { most = c; mostAt = i; }
    }
    const fits = (sw) => { for (let i = 0; i < LIFTS.length; i++) if (at(LIFTS[i], sw) >= needAt(i)) return i; return -1; };
    if (rise < 0) rise = mostAt;
    // high over a corner the picture is mostly two walls: if the boom swung round to the open room would need much less
    // rise, the camera turns that way (as third-person games do), and looks back at the lead from the room's side.
    // A steep rise costs more the higher it goes, a turn costs by its size, and changing the way it turns costs extra,
    // so a lead backed against one flat wall keeps their view, and a lead jammed into a corner gets turned out of it.
    if (rise >= 3 || at(LIFTS[rise]) < needAt(rise)) {
      const base = at(LIFTS[rise]) >= needAt(rise) ? LIFTS[rise] ** 2 : 3;
      let best = base;
      for (const sw of SWINGS) {
        if (sw === 0) continue;
        const i = fits(sw);
        if (i < 0) continue;
        const cost = LIFTS[i] ** 2 + 0.5 * Math.abs(sw) + (this.turning && Math.sign(sw) !== this.turning ? 0.3 : 0);
        if (cost < best - 0.05) { best = cost; swing = sw; }
      }
    }
    this.turning = swing === 0 ? 0 : Math.sign(swing);
    // hold a rise until the lower view is clearly free again, so the camera does not bob at the edge of a wall
    const held = LIFTS.indexOf(this.want);
    // (it comes down one step at a time, each step only once the view below it has room to spare)
    if (held > rise) rise = at(LIFTS[held - 1]) >= needAt(held - 1) + 0.25 ? held - 1 : held;
    this.want = LIFTS[rise];
    // the camera turns itself toward the open side, gently, as other games do; the lead's walking follows the camera
    if (swing !== 0) this.yaw += Math.sign(swing) * Math.min(Math.abs(swing), dt * 1.6);
    // rise smoothly (quicker going up than coming down)
    this.lift += (this.want - this.lift) * Math.min(1, dt * (this.want > this.lift ? 5 : 2.5));

    this.line(this.fwd, this.yaw, Math.max(MIN_PITCH, this.pitch - this.lift));
    const want = Math.max(0.35, Math.min(this.dist, this.clear(this.fwd, this.dist)));
    // pull in at once, ease back out
    this.cur = want < this.cur ? want : this.cur + (want - this.cur) * Math.min(1, dt * 6);
    this.camera.position.set(this.pivot.x - this.fwd.x * this.cur, this.pivot.y - this.fwd.y * this.cur, this.pivot.z - this.fwd.z * this.cur);
    this.tmp.copy(this.pivot).addScaledVector(this.fwd, 6);
    this.camera.lookAt(this.tmp);
  }
}
