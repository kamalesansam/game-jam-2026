import * as THREE from 'three';
import { makeRig } from './ozz.js';
import { HairSway } from './hairsway.js';
import { Natural } from './natural.js';
import { sound } from './sound.js';

// A person in the room: a physics character for where they can go, a rigged model and clips for how they look.
// Movement is made to look natural the way games usually do it:
//  - speed builds up and dies away instead of switching on and off
//  - the body turns at a human rate, and slows through a sharp turn
//  - idle, walk and jog are blended by ground speed, and the two gaits share one step cycle so feet stay in step
//  - the step cycle runs at the rate that matches the ground covered, so feet do not slide
// The blending itself is done by ozz-animation when its WebAssembly build is present (src/engine/ozz.js),
// and by three.js's animation mixer otherwise. Both are fed the same clips, times and weights.
const ACCEL = 7.5, BRAKE = 11, TURN = 9.5;   // m/s^2, m/s^2, rad/s
const LEAN = 0.022, BANK = 0.05, LEAN_MAX = 0.12;   // radians of lean per m/s^2 of speeding up, and per rad/s of turning
const JUMP_LAND = 0.65;   // seconds into the jump clip (0.9 s long) when the feet touch down: the landing sound plays then

// How far the ground moves under a planted foot in one cycle of a clip, measured from the clip itself, so the step
// rate in the game can match the speed exactly and the feet do not slide. Also the phase where the left foot lands,
// so walk and jog can be blended with their steps lined up.
function measureGait(root, model, dur, poseAt) {
  const feet = [];
  model.traverse((o) => { if (o.isBone && /foot/i.test(o.name) && !/toe|end|ik|nub|ball/i.test(o.name)) feet.push(o); });
  if (feet.length < 2) return null;
  const left = feet.find((f) => /left|_l_|_l$|\.l$|l_foot|lfoot/i.test(f.name)) || feet[0];
  const right = feet.find((f) => f !== left && /right|_r_|_r$|\.r$|r_foot|rfoot/i.test(f.name)) || feet.find((f) => f !== left);
  const n = 48, pts = { l: [], r: [] }, v = new THREE.Vector3();
  const facing = root.rotation.y; root.rotation.y = 0; root.position.set(0, 0, 0);
  for (let i = 0; i <= n; i++) {
    poseAt(i / n); root.updateMatrixWorld(true);
    pts.l.push(root.worldToLocal(left.getWorldPosition(v.clone()))); pts.r.push(root.worldToLocal(right.getWorldPosition(v.clone())));
  }
  root.rotation.y = facing;
  const speeds = []; let land = null;
  for (const side of ['l', 'r']) {
    const P = pts[side], low = Math.min(...P.map((q) => q.y));
    for (let i = 0; i < n; i++) {
      const planted = P[i].y < low + 0.03 && P[i + 1].y < low + 0.03;
      if (planted) speeds.push(-(P[i + 1].z - P[i].z) * n / dur);
      if (side === 'l' && land === null && planted && i > 0 && !(P[i - 1].y < low + 0.03)) land = i / n;
    }
  }
  speeds.sort((a, b) => a - b);
  const ground = speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0;
  return ground > 0.3 ? { stride: ground * dur, land: land ?? 0 } : null;
}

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
    this.look = null;           // the model, its clips and whichever animation engine drives it
    this.current = null;        // a one-off or held action over the gaits: { name, once, timeScale }
    this.busy = false;
    this.air = null;            // seconds into a jump, or null while on the ground
    this.ghost = false;
    this.root.position.copy(this.pos);
  }

  get id() { return this.look ? this.look.id : undefined; }
  set id(v) { if (this.look) this.look.id = v; }
  get model() { return this.look ? this.look.model : null; }
  get height() { return this.look ? this.look.height : 1.75; }
  get w() { return this.look ? this.look.w : null; }
  get currentName() { return this.current ? this.current.name : null; }
  get engine() { return this.look ? (this.look.rig ? 'ozz' : 'mixer') : 'none'; }

  // model: a THREE.Object3D with a skeleton. clips: { idle, walk, jog, reach, ... } of THREE.AnimationClip.
  setModel(model, clips = {}, height = 1.75) {
    this.root.add(model);
    model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
    const have = {}, dur = {};
    for (const [k, clip] of Object.entries(clips)) if (clip) { have[k] = clip; dur[k] = clip.duration; }
    if (!have.jog && have.walk) { have.jog = have.walk; dur.jog = dur.walk; }
    const rig = makeRig(model, have);   // ozz-animation, if its module is loaded
    let mixer = null; const actions = {};
    if (!rig) {
      mixer = new THREE.AnimationMixer(model);
      for (const [k, clip] of Object.entries(have)) {
        if (actions[k]) continue;
        const a = mixer.clipAction(clip);
        a.setLoop(THREE.LoopRepeat, Infinity); a.enabled = true; a.setEffectiveTimeScale(0); a.setEffectiveWeight(0); a.play();
        actions[k] = a;
      }
    }
    const k = height / 1.8;
    const prevLook = this.look;
    this.look = {
      id: undefined, model, height, rig, mixer, actions, dur, sameGait: have.jog === have.walk, sway: null,
      w: { idle: 1, walk: 0, jog: 0, over: 0 },
      ph: { idle: 0, loco: 0, over: 0 },
      // ground covered by one cycle of each gait, from the person's height (two steps to a cycle)
      stride: { walk: 1.42 * k, jog: 2.05 * k }, land: { walk: 0, jog: 0 }, lean: 0, bank: 0, lastSpeed: 0, lastFacing: this.facing,
    };
    // the export writes the true stride of the walk and jog into the file's scene extras (metres a cycle, by gait)
    const exported = model.userData.stride || {};
    // measure the real stride of each gait from its clip (falls back to the height rule if a clip has no clear steps)
    for (const g of ['walk', 'jog']) {
      if (!have[g]) continue;
      const poseAt = (r) => {
        if (rig) rig.pose([[g, r, 1]]);
        else { for (const a of Object.values(actions)) a.setEffectiveWeight(0); actions[g].time = r * dur[g]; actions[g].setEffectiveWeight(1); mixer.update(0); }
      };
      const m = measureGait(this.root, model, dur[g], poseAt);
      if (m) { this.look.stride[g] = m.stride; this.look.land[g] = m.land; }
      // that figure wins over the one measured from the feet, which made the run play about 13% quick
      if (exported[g] > 0.3) this.look.stride[g] = exported[g];
    }
    // never run faster than the jog clip can carry without its feet skating: at most a third over its own pace
    if (have.jog && have.jog !== have.walk) this.jogSpeed = Math.min(this.jogSpeed, (this.look.stride.jog / dur.jog) * 1.3);
    this.root.position.copy(this.pos); this.root.rotation.y = this.facing;
    void prevLook;
  }

  // Trade looks with another actor (the lead chosen in the menu takes the player's place, the other becomes the partner).
  swapLook(other) {
    const t = this.look; this.look = other.look; other.look = t;
    if (this.look) this.root.add(this.look.model);
    if (other.look) other.root.add(other.look.model);
    this.current = other.current = null; this.busy = other.busy = false; this.air = other.air = null;
  }

  // a one-off action over the walking blend (reaching for a switch), or a held one (wiping a counter)
  play(name, { once = false } = {}) {
    if (!this.look || this.look.dur[name] === undefined || name === 'idle' || name === 'walk' || name === 'jog') return;
    if (this.current && this.current.name === name && !once) return;
    this.current = { name, once, timeScale: 1 };
    this.look.ph.over = 0;
  }

  // a jump in place: the jump clip plays over the gaits for its length, and the landing sound plays as the feet touch down
  jump() {
    if (!this.look || this.look.dur.jump === undefined || this.busy || this.air !== null) return false;
    this.play('jump', { once: true });
    this.busy = true;
    this.air = 0;
    return true;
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
      this.facing += Math.sign(d) * Math.min(Math.abs(d), TURN * dt);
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
    const L = this.look;
    if (!L) return;
    if (this.air !== null) {
      const was = this.air;
      this.air += dt;
      if (was < JUMP_LAND && this.air >= JUMP_LAND) sound.play('land');   // the feet touch down
      if (this.air >= L.dur.jump) { this.air = null; this.busy = false; }   // the clip has run: back to the gaits
    }
    // the body leans into a speed-up and back on a stop, and banks into a turn, pivoting at the feet
    {
      const acc = (this.moving - L.lastSpeed) / Math.max(dt, 1e-4);
      let turn = this.facing - L.lastFacing; turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 1e-4);
      L.lastSpeed = this.moving; L.lastFacing = this.facing;
      const k = Math.min(1, dt * 6), cl = (x) => Math.max(-LEAN_MAX, Math.min(LEAN_MAX, x));
      L.lean += (cl(acc * LEAN) - L.lean) * k;
      L.bank += (cl(-turn * BANK * Math.min(1, this.moving / 1.5)) - L.bank) * k;
      this.root.rotation.order = 'YXZ';
      this.root.rotation.x = L.lean; this.root.rotation.z = L.bank;
    }
    const s = this.moving, { w, ph, dur, stride } = L;
    // how much of each gait at this speed
    const go = Math.min(1, s / 0.45);
    const run = L.sameGait ? 0 : Math.min(1, Math.max(0, (s - this.speed * 1.12) / (this.jogSpeed * 0.9 - this.speed * 1.12)));
    const over = this.busy && this.current ? 1 : 0;
    const k = Math.min(1, dt * 9);
    w.over += (over - w.over) * k;
    w.idle += ((1 - go) - w.idle) * k;
    w.walk += (go * (1 - run) - w.walk) * k;
    w.jog += (go * run - w.jog) * k;
    if (this.current && !this.busy && w.over < 0.02) this.current = null;   // the one-off has faded: back to the gaits
    // clocks: idle runs at its own pace; walk and jog share one step cycle whose rate matches the ground covered
    if (dur.idle) ph.idle = (ph.idle + dt / dur.idle) % 1;
    if (dur.walk) {
      // one shared cycle: its length is the blend of the two measured strides, so ground covered = feet moved
      const mix = w.jog / (w.walk + w.jog + 1e-6);
      const len = stride.walk + (stride.jog - stride.walk) * mix;
      const cycle = dur.walk + ((dur.jog || dur.walk) - dur.walk) * mix;
      const rate = THREE.MathUtils.clamp(s / len, 0.35 / cycle, 1.9 / cycle);   // cycles a second
      ph.loco = (ph.loco + dt * (go > 0.05 ? rate : 0.5 / dur.walk)) % 1;
    }
    let overName = null;
    if (this.current && dur[this.current.name]) {
      overName = this.current.name;
      ph.over += dt * this.current.timeScale / dur[overName];
      ph.over = this.current.once ? Math.min(ph.over, 0.999) : ph.over % 1;
    }
    const base = 1 - (overName ? w.over : 0);
    const layers = [['idle', ph.idle, w.idle * base], ['walk', ph.loco, (L.sameGait ? w.walk + w.jog : w.walk) * base]];
    if (!L.sameGait) layers.push(['jog', (ph.loco + L.land.jog - L.land.walk + 1) % 1, w.jog * base]);
    if (overName) layers.push([overName, ph.over, w.over]);
    if (L.rig) L.rig.pose(layers);
    else {
    // three.js mixer: every action is parked at the time and weight worked out above, then evaluated once
    for (const a of Object.values(L.actions)) a.setEffectiveWeight(0);
    for (const [name, ratio, weight] of layers) {
      const a = L.actions[name];
      if (!a) continue;
      a.time = ratio * dur[name];
      a.setEffectiveWeight(a.getEffectiveWeight() + weight);
    }
    L.mixer.update(0);
    }
    // the leads: relaxed arms and hands, and an arm swing that follows the steps (src/engine/natural.js), laid over
    // the pose and held back while a one-off action such as a reach has the body
    if (L.model.userData.natural) {
      L.life ||= new Natural(L.model);
      L.life.update(1 - w.over);
    }
    // hair that swings (Tanu): after the pose, so it follows the head
    L.sway ||= new HairSway(L.model);
    L.sway.update(dt);
  }
}
