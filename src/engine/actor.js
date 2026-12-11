import * as THREE from 'three';

// A person in the room: a Rapier character for where they can go, a rigged model and clips for how they look.
// Until a character file is loaded the actor is an unseen capsule, so movement can be built and tested first.
export class Actor {
  constructor(name, physics, x, z, { speed = 1.7, jog = 3.1 } = {}) {
    this.name = name;
    this.physics = physics;
    this.ch = physics.addCharacter(x, z);
    this.root = new THREE.Group();
    this.root.name = name;
    this.pos = new THREE.Vector3(x, 0, z);
    this.facing = Math.PI;
    this.speed = speed;
    this.jogSpeed = jog;
    this.moving = 0;            // metres a second over the last frame
    this.held = 0;              // how long the walk key has been down, to ease from a walk into a jog
    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.ghost = false;
    this.root.position.copy(this.pos);
  }

  // model: a THREE.Object3D with a skeleton. clips: { idle, walk, jog, reach, ... } of THREE.AnimationClip.
  setModel(model, clips = {}) {
    this.root.add(model);
    this.model = model;
    model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
    this.mixer = new THREE.AnimationMixer(model);
    for (const [k, clip] of Object.entries(clips)) if (clip) this.actions[k] = this.mixer.clipAction(clip);
    this.play('idle');
  }

  play(name, { once = false, fade = 0.2 } = {}) {
    const next = this.actions[name];
    if (!next || next === this.current) return;
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.fadeIn(fade).play();
    if (this.current) this.current.fadeOut(fade);
    this.current = next;
    this.currentName = name;
  }

  // dir: unit vector on the floor (or zero). Moves through Rapier, turns to face the way it goes.
  walk(dirX, dirZ, dt, { hurry = true } = {}) {
    const any = dirX !== 0 || dirZ !== 0;
    this.held = any ? this.held + dt : 0;
    const v = any ? (hurry && this.held > 0.45 ? this.jogSpeed : this.speed) : 0;
    const m = this.physics.move(this.ch, dirX * v * dt, dirZ * v * dt, dt, this.ghost);
    this.moving = Math.hypot(m.x, m.z) / Math.max(dt, 1e-4);
    if (any) {
      const want = Math.atan2(dirX, dirZ);
      let d = want - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 12);
    }
  }

  face(x, z, dt = 1) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    let d = want - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.facing += d * Math.min(1, dt * 10);
  }

  // Scripted walkers that must be somewhere on time are set down directly on their path.
  glide(x, z, dt) {
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    this.moving = d / Math.max(dt, 1e-4);
    if (d > 1e-4) { const want = Math.atan2(dx, dz); let k = want - this.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); this.facing += k * Math.min(1, dt * 8); }
    this.physics.place(this.ch, x, z);
  }

  teleport(x, z, facing) {
    this.physics.place(this.ch, x, z);
    this.pos.set(x, 0, z);
    if (facing !== undefined) this.facing = facing;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    this.moving = 0; this.held = 0;
  }

  // call after the physics step
  update(dt) {
    this.physics.feet(this.ch, this.pos);
    this.pos.y = Math.max(0, this.pos.y);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    if (this.mixer) {
      if (!this.busy) this.play(this.moving > 2.3 ? (this.actions.jog ? 'jog' : 'walk') : this.moving > 0.25 ? 'walk' : 'idle');
      this.mixer.update(dt);
    }
  }
}
