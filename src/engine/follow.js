import * as THREE from 'three';

// Third-person camera over the right shoulder. It pulls in when a wall or a cabinet would come between it and the lead.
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
    this.pivot = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
  }
  look(dx, dy) {
    this.yaw -= dx * this.sens;
    this.pitch = Math.max(-1.1, Math.min(0.9, this.pitch - dy * this.sens));   // about 80 degrees of travel in all
  }
  // forward on the floor, for camera-relative walking
  heading(out) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  update(dt, feet, exclude) {
    const cp = Math.cos(this.pitch);
    this.fwd.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);   // right of the heading
    this.pivot.set(feet.x + rx * this.shoulder, feet.y + this.height, feet.z + rz * this.shoulder);
    const back = { x: -this.fwd.x, y: -this.fwd.y, z: -this.fwd.z };
    const hit = this.physics.ray(this.pivot, back, this.dist + 0.3, exclude);
    const want = hit === null ? this.dist : Math.max(0.35, Math.min(this.dist, hit - 0.25));
    // pull in at once, ease back out
    this.cur = want < this.cur ? want : this.cur + (want - this.cur) * Math.min(1, dt * 6);
    this.camera.position.set(this.pivot.x - this.fwd.x * this.cur, this.pivot.y - this.fwd.y * this.cur, this.pivot.z - this.fwd.z * this.cur);
    this.tmp.copy(this.pivot).addScaledVector(this.fwd, 6);
    this.camera.lookAt(this.tmp);
  }
}
