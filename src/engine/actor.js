import * as THREE from 'three';
import { noteActor } from './alone.js';
import { activityOf, holdProps } from './activity.js';
import { makeRig } from './ozz.js';
import { HairSway } from './hairsway.js';
import { makeFeet } from './feet.js';
import { makeRagdoll } from './ragdoll.js';
import './react.js';   // faces and voices: listens for 'bat:react' on every page that has people
import { footfall } from './footsteps.js';
import { speakStep } from './speak.js';

// A person in the room: a physics character for where they can go, a rigged model and clips for how they look.
// Movement is made to look natural the way games usually do it:
//  - speed builds up and dies away instead of switching on and off
//  - the body turns at a human rate, and slows through a sharp turn
//  - idle, walk and jog are blended by ground speed, and the gaits share one step cycle so feet stay in step
//  - a person whose file has a stroll walks slowly with it, instead of slowing the walk down until the feet slide
//  - the step cycle runs at the rate that matches the ground covered, so feet do not slide
// The blending itself is done by ozz-animation when its WebAssembly build is present (src/engine/ozz.js),
// and by three.js's animation mixer otherwise. Both are fed the same clips, times and weights.
const ACCEL = 7.5, BRAKE = 11, TURN = 9.5;   // m/s^2, m/s^2, rad/s
const LEAN = 0.022, BANK = 0.05, LEAN_MAX = 0.12;   // radians of lean per m/s^2 of speeding up, and per rad/s of turning
// each new person starts their step cycle a golden-ratio share of a cycle on from the last, so people who set off
// together do not step in time with each other
let people = 0;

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
    this.ghost = false;
    this.down = null;           // a ragdoll, while they lie where they fell
    this.root.position.copy(this.pos);
  }

  get id() { return this.look ? this.look.id : undefined; }
  set id(v) { if (this.look) { this.look.id = v; if (activityOf(v)) holdProps(this, v).catch((e) => console.warn('props for', v, e)); } }   // their job's props in hand
  get model() { return this.look ? this.look.model : null; }
  get height() { return this.look ? this.look.height : 1.75; }
  get w() { return this.look ? this.look.w : null; }
  get currentName() { return this.current ? this.current.name : null; }
  get engine() { return this.look ? (this.look.rig ? 'ozz' : 'mixer') : 'none'; }

  // model: a THREE.Object3D with a skeleton. clips: { idle, walk, jog, reach, ... } of THREE.AnimationClip, and a stroll
  // if the file has one. model.userData.gait, if the file carries it, gives each gait's own pace:
  // { walk: { speed, stride, duration }, stroll: {...}, jog: {...} } in metres a second, metres a cycle and seconds.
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
    // soles kept on the floor after each pose (src/engine/feet.js), set up on the rest pose before any clip moves a bone
    const feet = makeFeet(model, have);
    const gait = (model.userData && model.userData.gait) || {};
    const k = height / 1.8;
    const start = (people++ * 0.6180339887) % 1;
    this.look = {
      id: undefined, model, height, rig, mixer, actions, dur, sameGait: have.jog === have.walk, sway: null, feet,
      w: { idle: 1, stroll: 0, walk: 0, jog: 0, over: 0 },
      ph: { idle: start, loco: start, over: 0 },
      // ground covered by one cycle of each gait, from the person's height (two steps to a cycle)
      stride: { stroll: 1.0 * k, walk: 1.42 * k, jog: 2.05 * k }, land: { stroll: 0, walk: 0, jog: 0 }, lean: 0, bank: 0, lastSpeed: 0, lastFacing: this.facing,
      pace: { stroll: 0, walk: 0 },   // metres a second each gait covers at its own speed
      floor: { idle: 0, stroll: 0, walk: 0, jog: 0 },   // how far the soles sit above the floor in each gait, as the clips pose them
    };
    // one clip alone at a point of its cycle, for the measurements below
    const poseAt = (g, r) => {
      if (rig) rig.pose([[g, r, 1]]);
      else { for (const a of Object.values(actions)) a.setEffectiveWeight(0); actions[g].time = r * dur[g]; actions[g].setEffectiveWeight(1); mixer.update(0); }
    };
    // the real stride of each gait: the file's own, or else measured from its clip (or the height rule if a clip has no
    // clear steps); and where in each clip the left foot lands, so the gaits blend with their steps lined up
    for (const g of ['stroll', 'walk', 'jog']) {
      if (!have[g]) continue;
      const m = measureGait(this.root, model, dur[g], (r) => poseAt(g, r));
      if (m) { this.look.stride[g] = m.stride; this.look.land[g] = m.land; }
      if (gait[g] && gait[g].stride > 0) this.look.stride[g] = gait[g].stride;
    }
    for (const g of ['stroll', 'walk']) if (have[g]) this.look.pace[g] = gait[g] && gait[g].speed > 0 ? gait[g].speed : this.look.stride[g] / dur[g];
    this.look.exact = !!(gait.walk && gait.walk.stride > 0);   // the strides are the file's own, not measured here
    // a jog clip that covers less ground a second than the walk is no jog (some files carry one that barely moves):
    // such a person walks at every speed, as one with no jog clip does
    if (have.jog !== have.walk && have.walk && this.look.stride.jog / dur.jog <= this.look.stride.walk / dur.walk) this.look.sameGait = true;
    // where the floor is for each gait: some files sink the whole body into the floor (or hold it above it), and by a
    // different amount standing, walking and jogging, which bending the knees would only hide. The soles' height through
    // the idle (its average) and through the walk and the jog (the middle value: a foot is down most of the cycle) moves
    // the model by as much, blended as the gaits are (update). Under a centimetre is left alone.
    if (feet) {
      const at = this.root.position.clone(), turn = this.root.quaternion.clone();
      this.root.position.set(0, 0, 0); this.root.quaternion.identity(); model.position.y = 0; this.root.updateWorldMatrix(true, false);
      const base = this.root.matrixWorld.elements[13];   // the floor under the root, wherever its parent is
      const heights = (g, n) => { const ys = []; for (let i = 0; i < n; i++) { poseAt(g, i / n); ys.push(feet.lowest() - base); } return ys.sort((a, b) => a - b); };
      if (have.idle) { const ys = heights('idle', 8); this.look.floor.idle = ys.reduce((t, y) => t + y, 0) / ys.length; }
      if (have.walk) this.look.floor.walk = heights('walk', 24)[12];
      this.look.floor.stroll = have.stroll ? heights('stroll', 24)[12] : this.look.floor.walk;
      this.look.floor.jog = have.jog && !this.look.sameGait ? heights('jog', 24)[12] : this.look.floor.walk;
      for (const g of ['idle', 'stroll', 'walk', 'jog']) if (Math.abs(this.look.floor[g]) < 0.01) this.look.floor[g] = 0;
      this.root.position.copy(at); this.root.quaternion.copy(turn);
    }
    // never run faster than the jog clip can carry without its feet skating: at most a third over its own pace
    if (have.jog && !this.look.sameGait) this.jogSpeed = Math.min(this.jogSpeed, (this.look.stride.jog / dur.jog) * 1.3);
    this.root.position.copy(this.pos); this.root.rotation.y = this.facing;
  }

  // Trade looks with another actor (the lead chosen in the menu takes the player's place, the other becomes the partner).
  swapLook(other) {
    const t = this.look; this.look = other.look; other.look = t;
    if (this.look) this.root.add(this.look.model);
    if (other.look) other.root.add(other.look.model);
    this.current = other.current = null; this.busy = other.busy = false;
  }

  // a one-off action over the walking blend (reaching for a switch), or a held one (wiping a counter)
  play(name, { once = false } = {}) {
    if (!this.look || this.look.dur[name] === undefined || ['idle', 'stroll', 'walk', 'jog'].includes(name)) return;
    if (this.current && this.current.name === name && !once) return;
    this.current = { name, once, timeScale: 1 };
    this.look.ph.over = 0;
  }

  // dir: unit vector on the floor (or zero). Moves through the physics character, turns to face the way it goes.
  walk(dirX, dirZ, dt, { hurry = true, cap = Infinity } = {}) {
    if (this.down) return;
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
    if (this.down) return;
    const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz);
    this.moving = d / Math.max(dt, 1e-4);
    if (d > 1e-4) { const want = Math.atan2(dx, dz); let k = want - this.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); this.facing += Math.sign(k) * Math.min(Math.abs(k), TURN * 0.6 * dt); }
    this.physics.place(this.ch, x, z);
  }

  teleport(x, z, facing) {
    if (this.down) { this.down.remove(); this.down = null; }   // up again: the clips pose every bone on the next update
    this.physics.place(this.ch, x, z);
    this.pos.set(x, 0, z);
    if (facing !== undefined) this.facing = facing;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    this.moving = 0; this.held = 0; this.vel.set(0, 0);
  }

  // Down: the body goes to Jolt as a ragdoll, from the pose it is in now and moving as it was. push: [x, y, z] m/s more
  // for the upper body (a shove), kick: for the legs (a slip), tone: 1 braces, 0 drops like a faint (see ragdoll.js).
  // world: the physics world the body falls in, if not their own (the skywalk's collapse, to go down with the span).
  // They lie where they fall until rise() or teleport(). False for a skeleton without the bones a ragdoll needs.
  fall({ push = [0, 0, 0], kick = [0, 0, 0], tone = 1, world = this.physics } = {}) {
    if (this.down) return true;
    if (!this.look) return false;
    this.root.updateMatrixWorld(true);
    this.down = makeRagdoll(world, this.look.model, { height: this.height, facing: this.facing, vel: [this.vel.x, 0, this.vel.y], push, kick, tone });
    if (!this.down) return false;
    // the capsule leaves the room, so nobody bumps into a body that is not there
    this.physics.place(this.ch, 1000 + 4 * this.physics.characters.indexOf(this.ch), 1000);
    this.vel.set(0, 0); this.moving = 0; this.held = 0; this.busy = false; this.current = null;
    return true;
  }

  // Up again where the body lies (or at x, z), facing as before.
  rise(x, z) {
    if (!this.down) return;
    const at = this.down.where(new THREE.Vector3());
    this.teleport(x ?? at.x, z ?? at.z);
  }

  // call after the physics step
  update(dt) {
    if (this.__noted !== this.id) { this.__noted = this.id; noteActor(this); }   // solo, one lead: the other is switched off (alone.js)
    if (this.down) {   // lying where they fell: the bodies pose the bones, and the root keeps over the body so it is drawn
      this.down.where(this.pos); this.pos.y = 0;
      this.root.position.copy(this.pos); this.root.rotation.set(0, this.facing, 0);
      this.down.step(dt);
      this.down.pose();
      if (this.look && this.look.sway) this.look.sway.update(dt);
      if (this.handProps) this.handProps(dt);   // what they were holding (src/engine/activity.js) goes with the activity
      return;
    }
    this.physics.feet(this.ch, this.pos);
    this.pos.y = Math.max(0, this.pos.y);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    const L = this.look;
    if (!L) return;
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
    // slow walkers stroll: all stroll up to the stroll's own pace, all walk from the walk's own pace (or the walking
    // speed, if that is lower), in between a blend
    let amble = 0;
    if (dur.stroll) {
      const a = L.pace.stroll, b = Math.min(this.speed, L.pace.walk);
      amble = b > a ? Math.min(1, Math.max(0, (b - s) / (b - a))) : 1;
    }
    const over = this.busy && this.current ? 1 : 0;
    const k = Math.min(1, dt * 9);
    w.over += (over - w.over) * k;
    w.idle += ((1 - go) - w.idle) * k;
    w.stroll += (go * (1 - run) * amble - w.stroll) * k;
    w.walk += (go * (1 - run) * (1 - amble) - w.walk) * k;
    w.jog += (go * run - w.jog) * k;
    if (this.current && !this.busy && w.over < 0.02) this.current = null;   // the one-off has faded: back to the gaits
    // clocks: idle runs at its own pace; the gaits share one step cycle whose rate matches the ground covered
    if (dur.idle) ph.idle = (ph.idle + dt / dur.idle) % 1;
    if (dur.walk) {
      // one shared cycle: its length is the blend of the gaits' strides, so ground covered = feet moved
      const mix = w.jog / (w.walk + w.jog + 1e-6);
      let len = stride.walk + (stride.jog - stride.walk) * mix;
      let cycle = dur.walk + ((dur.jog || dur.walk) - dur.walk) * mix;
      if (dur.stroll) { const m = w.stroll / (w.stroll + w.walk + w.jog + 1e-6); len += (stride.stroll - len) * m; cycle += (dur.stroll - cycle) * m; }
      // below 0.45 m/s the gaits are blended with the idle, which shortens each step by as much: with the file's own
      // strides the cycle runs faster to make up for it, so the feet still keep pace with the ground (a measured stride
      // is not close enough for that: the error would grow with it)
      const share = L.exact ? Math.max(0.25, Math.min(1, w.stroll + w.walk + w.jog)) : 1;
      const rate = THREE.MathUtils.clamp(s / (len * share), 0.35 / cycle, 1.9 / cycle);   // cycles a second
      const was = ph.loco;
      ph.loco = (ph.loco + dt * (go > 0.05 ? rate : 0.5 / dur.walk)) % 1;
      // a footstep each time a foot comes down: the left lands at the walk's own landing phase, the right half a
      // cycle on. Only while really walking (not the idle's slow cycle, a one-off clip, or pushing at a wall).
      const gaits = (w.stroll + w.walk + w.jog) * (1 - w.over);
      if (gaits > 0.5 && s > 0.3 && this.pos.y < 0.05) {
        const a = (was - L.land.walk + 1) % 0.5, b = (ph.loco - L.land.walk + 1) % 0.5;
        if (b < a && a - b > 0.25) footfall(this, w.jog / (w.stroll + w.walk + w.jog), Math.min(1, 0.45 + s / (this.speed * 1.6)));
      }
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
    if (dur.stroll) layers.push(['stroll', (ph.loco + L.land.stroll - L.land.walk + 1) % 1, w.stroll * base]);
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
    // the model stands on the floor in whichever gaits it is in (a one-off takes the idle's), and a sole the blend or
    // the lean still pushes under the floor goes back on it
    if (L.feet) {
      const stand = w.idle * base + (overName ? w.over : 0), walk = (L.sameGait ? w.walk + w.jog : w.walk) * base, jog = L.sameGait ? 0 : w.jog * base;
      const amb = w.stroll * base;
      L.model.position.y = -(L.floor.idle * stand + L.floor.stroll * amb + L.floor.walk * walk + L.floor.jog * jog) / Math.max(stand + amb + walk + jog, 1e-6);
      L.feet.fix(this.root, this.pos.y, dt);
    }
    // talking with the body and mouth while a line is said (src/engine/speak.js), on top of the pose
    speakStep(this, dt);
    // hair that swings (Tanu): after the pose, so it follows the head
    L.sway ||= new HairSway(L.model);
    L.sway.update(dt);
    // the things in their hands for their activity (src/engine/activity.js): shown only while it plays
    if (this.handProps) this.handProps(dt);
  }
}
