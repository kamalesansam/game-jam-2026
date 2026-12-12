import * as THREE from 'three';

// Third-person camera over the right shoulder. It pulls in when a wall or a cabinet would come between it and the lead.
// The player zooms it with the mouse wheel or + and - (zoomBy). The zoom is one setting for every chapter, kept on this laptop.
const ZOOM_KEY = 'bat.camzoom';
const ZOOM_MIN = 0.6, ZOOM_MAX = 1.6;   // times the chapter's distance: closer for a close look, further for the whole room
const BOX_PAD = 0.25;                   // metres the camera keeps off the room's walls, floor and roof
// how far from o, along the unit vector d, the ray leaves the box (a ray that starts outside gives a short or negative distance)
function leaveBox(o, d, box, pad) {
  let t = Infinity;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < 1e-6) continue;
    const edge = d[k] > 0 ? box.max[k] - pad : box.min[k] + pad;
    t = Math.min(t, (edge - o[k]) / d[k]);
  }
  return t;
}
export class FollowCamera {
  constructor(camera, physics) {
    this.camera = camera;
    this.physics = physics;
    this.yaw = Math.PI;       // facing north, into the room
    this.pitch = -0.08;
    this.dist = 3.0;          // metres behind the shoulder (was 2.5: the lead filled too much of the screen)
    this.cur = 3.0;
    this.height = 1.6;
    this.zoom = 1;            // the player's zoom, times dist
    try { const z = parseFloat(localStorage.getItem(ZOOM_KEY)); if (z >= ZOOM_MIN && z <= ZOOM_MAX) this.zoom = z; } catch { /* no storage */ }
    this.shoulder = 0.42;
    this.sens = 0.0024;
    this.pivot = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.box = null;          // the room's box once setBox has been called: the camera never leaves it
    this.lo = null; this.hi = null;
  }
  look(dx, dy) {
    this.yaw -= dx * this.sens;
    this.pitch = Math.max(-1.1, Math.min(0.9, this.pitch - dy * this.sens));   // about 80 degrees of travel in all
  }
  // steps: positive is closer (zoom in), negative further (zoom out); about 12% a step
  zoomBy(steps) {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom * Math.exp(-0.12 * steps)));
    try { localStorage.setItem(ZOOM_KEY, String(this.zoom)); } catch { /* kept for this visit only */ }
  }
  // the room's box in metres: the camera stays BOX_PAD inside it, so zooming out or tilting never shows the outside,
  // the roof or the floor under it
  setBox(min, max) {
    this.box = { min, max };
    this.lo = new THREE.Vector3(min.x + BOX_PAD, min.y + BOX_PAD, min.z + BOX_PAD);
    this.hi = new THREE.Vector3(max.x - BOX_PAD, max.y - BOX_PAD, max.z - BOX_PAD);
  }
  // forward on the floor, for camera-relative walking
  heading(out) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  update(dt, feet, exclude) {
    const cp = Math.cos(this.pitch);
    this.fwd.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);   // right of the heading
    this.pivot.set(feet.x + rx * this.shoulder, feet.y + this.height, feet.z + rz * this.shoulder);
    const back = { x: -this.fwd.x, y: -this.fwd.y, z: -this.fwd.z };
    const dist = this.dist * this.zoom;
    const hit = this.physics.ray(this.pivot, back, dist + 0.3, exclude);
    let want = hit === null ? dist : Math.max(0.35, Math.min(dist, hit - 0.25));
    // the room's wall, roof or floor on the same line: the camera stops there, so a zoom out stays in the room
    if (this.box) want = Math.min(want, Math.max(0.3, leaveBox(this.pivot, back, this.box, BOX_PAD)));
    // pull in at once, ease back out
    this.cur = want < this.cur ? want : this.cur + (want - this.cur) * Math.min(1, dt * 6);
    this.camera.position.set(this.pivot.x - this.fwd.x * this.cur, this.pivot.y - this.fwd.y * this.cur, this.pivot.z - this.fwd.z * this.cur);
    if (this.box) this.camera.position.clamp(this.lo, this.hi);   // and never outside it, whatever the tilt
    this.tmp.copy(this.pivot).addScaledVector(this.fwd, 6);
    this.camera.lookAt(this.tmp);
  }
}
