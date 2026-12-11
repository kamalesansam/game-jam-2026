import * as THREE from 'three';

// A person in the room: a physics character for where they can go, a rigged model and clips for how they look.
// Movement is made to look natural the way games usually do it:
//  - speed builds up and dies away instead of switching on and off
//  - the body turns at a human rate, and slows through a sharp turn
//  - idle, walk and jog are blended by ground speed, with the two gaits kept in step with each other
//  - each gait plays at the rate that matches the ground covered, so feet do not slide
const ACCEL = 7.5, BRAKE = 11, TURN = 9.5;   // m/s^2, m/s^2, rad/s

export class Actor {
  constructor(name, physics, x, z, { speed = 1.55, jog = 3.2 } = {}) {
    this.name = name;
    this.physics = physics;
    this.ch = physics.addCharacter(x, z);
    this.root = new THREE.Group();
    this.root.name = name;
    this.pos = new THREE.Vector3(x, 0, z);
    this.vel = new THREE.Vector2();   // metres a second across the floor
    this.facing = Math.PI;
    this.speed = speed;
    this.jogSpeed = jog;
    this.moving = 0;            // metres a second actually covered last step
    this.held = 0;              // how long a direction has been held, to ease from a walk into a jog
    this.mixer = null;
    this.actions = {};
    this.loco = null;           // { idle, walk, jog } actions, always playing, blended by weight
    this.current = null;        // a one-off action over the top (reach)
    this.busy = false;
    this.ghost = false;
    this.height = 1.75;
    this.root.position.copy(this.pos);
  }

  // model: a THREE.Object3D with a skeleton. clips: { idle, walk, jog, reach, ... } of THREE.AnimationClip.
  setModel(model, clips = {}, height = 1.75) {
    this.root.add(model);
    this.model = model;
    this.height = height;
    model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
    this.mixer = new THREE.AnimationMixer(model);
    for (const [k, clip] of Object.entries(clips)) if (clip) this.actions[k] = this.mixer.clipAction(clip);
    const { idle, walk, jog } = this.actions;
    this.loco = { idle, walk, jog: jog || walk };
    for (const a of new Set([idle, walk, jog].filter(Boolean))) { a.setLoop(THREE.LoopRepeat, Infinity); a.enabled = true; a.setEffectiveWeight(0); a.play(); }
    if (idle) idle.setEffectiveWeight(1);
    this.w = { idle: 1, walk: 0, jog: 0, over: 0 };
    // ground covered by one cycle of each gait, from the person's height (two steps to a cycle)
    const k = height / 1.8;
    this.stride = { walk: 1.42 * k, jog: 2.05 * k };
  }

  // Trade looks with another actor (the lead chosen in the menu takes the player's place, the other becomes the partner).
  swapLook(other) {
    for (const k of ['model', 'mixer', 'actions', 'loco', 'w', 'stride', 'height', 'id', 'current', 'currentName']) { const t = this[k]; this[k] = other[k]; other[k] = t; }
    if (this.model) this.root.add(this.model);
    if (other.model) other.root.add(other.model);
    this.busy = other.busy = false;
  }

  // a one-off action over the walking blend (reaching for a switch), or a held one (wiping a counter)
  play(name, { once = false, fade = 0.15 } = {}) {
    const next = this.actions[name];
    if (!next) return;
    if (this.loco && Object.values(this.loco).includes(next)) return;   // gaits are driven by speed, not by hand
    if (next === this.current && !once) return;
    if (this.current && this.current !== next) this.current.fadeOut(fade);
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.setEffectiveWeight(1); next.fadeIn(fade).play();
    this.current = next; this.currentName = name;
  }

  // dir: unit vector on the floor (or zero). Moves through the physics character, turns to face the way it goes.
  walk(dirX, dirZ, dt, { hurry = true, cap = Infinity } = {}) {
    const any = dirX !== 0 || dirZ !== 0;
    this.held = any ? this.held + dt : 0;
    let top = any ? Math.min(cap, hurry && this.held > 0.45 ? this.jogSpeed : this.speed) : 0;
    if (any) {
      // turn at a human rate, and take a sharp turn slowly: you pivot, then go
      const want = Math.atan2(dirX, dirZ);
      let d = want - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      const step = Math.sign(d) * Math.min(Math.abs(d), TURN * dt);
      this.facing += step;
      top *= Math.max(0.15, Math.cos(Math.min(Math.abs(d), Math.PI / 2)));
    }
    const tx = dirX * top, tz = dirZ * top;
    const dvx = tx - this.vel.x, dvz = tz - this.vel.y, dv = Math.hypot(dvx, dvz);
    const rate = (top > this.vel.length() ? ACCEL : BRAKE) * dt;
    if (dv <= rate) this.vel.set(tx, tz); else this.vel.set(this.vel.x + dvx / dv * rate, this.vel.y + dvz / dv * rate);
    const m = this.physics.move(this.ch, this.vel.x * dt, this.vel.y * dt, dt, this.ghost);
    this.moving = Math.hypot(m.x, m.z) / Math.max(dt, 1e-4);
    // a wall takes the speed out of you: keep only what the room allowed
    if (this.moving < this.vel.length() * 0.5) this.vel.multiplyScalar(0.8);
  }

  face(x, z, dt = 1) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    let d = want - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.facing += Math.sign(d) * Math.min(Math.abs(d), TURN * 0.7 * dt);
  }

  // Scripted walkers that must be somewhere on time are set down directly on their path.
  glide(x, z, dt) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    this.moving = d / Math.max(dt, 1e-4);
    if (d > 1e-4) { const want = Math.atan2(dx, dz); let k = want - this.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); this.facing += Math.sign(k) * Math.min(Math.abs(k), TURN * 0.6 * dt); }
    this.physics.place(this.ch, x, z);
  }

  teleport(x, z, facing) {
    this.physics.place(this.ch, x, z);
    this.pos.set(x, 0, z);
    if (facing !== undefined) this.facing = facing;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    this.moving = 0; this.held = 0; this.vel.set(0, 0);
  }

  // call after the physics step
  update(dt) {
    this.physics.feet(this.ch, this.pos);
    this.pos.y = Math.max(0, this.pos.y);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    if (!this.mixer || !this.loco) return;
    const s = this.moving, { idle, walk, jog } = this.loco;
    // how much of each gait at this speed
    const go = Math.min(1, s / 0.45);
    const run = jog !== walk ? Math.min(1, Math.max(0, (s - this.speed * 1.12) / (this.jogSpeed * 0.9 - this.speed * 1.12))) : 0;
    const over = this.busy && this.current ? 1 : 0;
    const k = Math.min(1, dt * 9);
    this.w.over += (over - this.w.over) * k;
    this.w.idle += ((1 - go) - this.w.idle) * k;
    this.w.walk += (go * (1 - run) - this.w.walk) * k;
    this.w.jog += (go * run - this.w.jog) * k;
    const base = 1 - this.w.over;
    if (idle) idle.setEffectiveWeight(this.w.idle * base);
    if (walk) {
      walk.setEffectiveWeight((jog === walk ? this.w.walk + this.w.jog : this.w.walk) * base);
      const dur = walk.getClip().duration;
      // feet keep pace with the ground: one cycle covers one stride
      walk.timeScale = go > 0.05 ? THREE.MathUtils.clamp(s / (this.stride.walk / dur), 0.55, 1.7) : 1;
      if (jog && jog !== walk) {
        jog.setEffectiveWeight(this.w.jog * base);
        const jd = jog.getClip().duration;
        if (this.w.jog > 0.5) {   // the jog leads: it keeps pace with the ground and the walk follows its step
          jog.timeScale = THREE.MathUtils.clamp(s / (this.stride.jog / jd), 0.6, 1.5);
          walk.time = (jog.time / jd) * dur; walk.timeScale = jog.timeScale * dur / jd;
        } else { jog.time = (walk.time / dur) * jd; jog.timeScale = walk.timeScale * jd / dur; }
      }
    }
    if (this.current && !this.busy) { this.current.fadeOut(0.2); this.current = null; }   // the one-off is over: back to the gaits
    this.mixer.update(dt);
  }
}
