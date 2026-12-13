import * as THREE from 'three';
import { initPhysics, Physics } from './engine/physics.js';
import { Input } from './engine/input.js';
import { FollowCamera } from './engine/follow.js';
import { Actor } from './engine/actor.js';
import { loadPerson } from './engine/people.js';
import { initOzz } from './engine/ozz.js';
import { makeLoose } from './engine/loose.js';
import { tumblerShards, splash } from './engine/shatter.js';
import { sound } from './engine/sound.js';

const STEP = 1 / 60;   // the world advances in fixed steps, so a chain takes the same time on every machine

// Walking around a room as one of the leads. The mission logic sits on top of this.
export async function makePlay({ canvas, camera, room, scene }) {
  await initPhysics();
  await initOzz();   // ozz-animation blends the clips when its build is present
  // loose things are rigid bodies a person shoves aside, not walls: the room says which (src/rooms/kitchen.js), or
  // else the light things on the floor
  const PUSH = room.loose || { crate: { mass: 1.5 }, carton: { mass: 4 }, stool: { mass: 4.5, friction: 0.5 }, trash: { mass: 7 } };
  const solids = room.solids || {};
  const physics = new Physics(room.data, { skip: Object.keys(PUSH), swap: solids.swap, extra: solids.extra });
  const loose = makeLoose(physics, Object.fromEntries(Object.entries(PUSH).map(([k, v]) => [k, { ...v, o: room.props && room.props[k] }])));
  loose.settle();   // everything comes to rest on what holds it before anyone sees it
  const impacts = physics.listen();
  const ear = new THREE.Vector3();
  // a glass that meets something hard enough breaks: its pieces are bodies of their own, its water flies
  loose.onBreak = (it, k, p, q, v) => {
    const local = new THREE.Vector3().fromArray(k.at).sub(p).applyQuaternion(q.clone().invert());
    const shards = tumblerShards({ hitY: local.y, hitA: Math.atan2(local.x, local.z), seed: 7 + Math.floor(play.time * 60) });
    const parent = it.view.parent;
    loose.spawn(parent, shards.map((sh) => {
      const c = new THREE.Vector3(); for (let i = 0; i < sh.points.length; i += 3) c.add(new THREE.Vector3(sh.points[i], 0, sh.points[i + 2]));
      c.normalize().applyQuaternion(q);
      const out = 0.5 + Math.random() * 1.1;
      return { mesh: new THREE.Mesh(sh.geometry, it.glass.material), points: sh.points, mass: 0.3 / shards.length, sound: 'glass',
        vel: [v[0] * 0.5 + c.x * out, Math.abs(v[1]) * 0.25 + 0.3 + Math.random() * 0.9, v[2] * 0.5 + c.z * out], spin: [(Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30] };
    }), { p, q, name: `${it.name}:shard` });
    const water = splash({ at: [p.x, p.y + 0.05, p.z], vel: v, seed: 11 + Math.floor(play.time * 60) });
    parent.add(water.mesh);
    loose.splashes.push(water.tick);
    loose.cleanups.push(() => { water.mesh.removeFromParent(); water.mesh.geometry.dispose(); water.mesh.material.dispose(); });
    sound.play('shatter');
  };
  const input = new Input(canvas);
  const follow = new FollowCamera(camera, physics);
  const s = room.data.spots;
  const player = new Actor('player', physics, s.start_a[0], s.start_a[2]);
  scene.add(player.root);
  // the lead chosen on the home screen (Sam or Tanu); the mission brings in the other as the partner
  let lead = 'sam';
  try { lead = JSON.parse(localStorage.getItem('bat.lead') || '"sam"'); } catch { /* default */ }
  const given = new URLSearchParams(location.search).get('lead');   // a co-op page says which lead this laptop plays
  if (['sam', 'tanu'].includes(given)) lead = given;
  const person = await loadPerson(lead);
  player.setModel(person.model, person.clips, person.height);
  player.id = person.id;
  const actors = [player];

  const debug = new URLSearchParams(location.search).has('debug');
  if (debug) {
    const shape = new THREE.Mesh(new THREE.CapsuleGeometry(player.ch.radius, player.ch.height - 2 * player.ch.radius, 4, 12),
      new THREE.MeshBasicMaterial({ color: 0x66ff99, wireframe: true }));
    shape.position.y = player.ch.height / 2;
    player.root.add(shape);
    for (const c of room.data.colliders) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(c.half[0] * 2, c.half[1] * 2, c.half[2] * 2), new THREE.MeshBasicMaterial({ color: 0xff5544, wireframe: true }));
      b.position.fromArray(c.pos); b.rotation.y = c.rotY;
      scene.add(b);
    }
  }

  // the camera never sits inside a person: the lead's own head (where a wall pulled the boom right in) lifts it over
  // them, looking down; anyone else it would be inside pushes it out sideways
  const camAt = new THREE.Vector3();
  function keepOutOfPeople() {
    const c = camera.position;
    let moved = false;
    for (const a of actors) {
      if (!a.root || a.root.visible === false) continue;
      const p = a.pos, h = (a.height || 1.75) + 0.2, r = 0.4;
      if (c.y < p.y - 0.1 || c.y > p.y + h) continue;
      const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (a === player) c.y = p.y + h + 0.05;
      else if (d > 1e-4) { c.x = p.x + (dx / d) * r; c.z = p.z + (dz / d) * r; }
      else c.y = p.y + h + 0.05;
      moved = true;
    }
    if (moved) camera.lookAt(camAt.set(player.pos.x, player.pos.y + 1.1, player.pos.z));
  }
  const fwd = new THREE.Vector3();
  let acc = 0;
  let script = null;   // { x, z, until }: a scripted push, for automated tests
  const play = {
    physics, input, follow, player, actors, loose, active: false, frozen: false, cinema: null, time: 0,
    hooks: [],           // called once per fixed step with (dt): the mission plugs in here
    start() { this.active = true; input.enabled = true; input.release(); camera.fov = 55; camera.updateProjectionMatrix(); },
    stop() { this.active = false; input.enabled = false; input.release(); input.unlock(); },
    // advance by real time dt; returns how many fixed steps ran
    update(dt) {
      if (!this.active || this.frozen) { input.pressed.clear(); return 0; }   // a key pressed while the night stands still is not kept for the moment it starts again
      const look = input.look();
      follow.look(look.dx, look.dy);
      acc += Math.min(dt, 0.05);   // a long frame never skips more than three steps of the world
      let n = 0;
      while (acc >= STEP) {
        acc -= STEP; n += 1; this.time += STEP;
        let a = input.axis();
        if (script && this.time < script.until) a = { x: script.x, z: script.z, any: true };
        follow.heading(fwd);
        const dx = fwd.x * a.z - fwd.z * a.x, dz = fwd.z * a.z + fwd.x * a.x;
        player.walk(a.any && !player.locked ? dx : 0, a.any && !player.locked ? dz : 0, STEP);
        for (const h of this.hooks) h(STEP);
        physics.step(STEP);
        loose.step(STEP);
        loose.hear(impacts, camera.getWorldPosition(ear), (kind, k) => sound.hit(kind, k));
        for (const actor of actors) actor.update(STEP);
        input.endFrame();
      }
      if (this.cinema) {   // a fixed shot, for the card and the premonition
        camera.position.fromArray(this.cinema.pos); camera.lookAt(this.cinema.look[0], this.cinema.look[1], this.cinema.look[2]);
      } else { follow.update(dt, player.pos, player.ch); keepOutOfPeople(); }
      return n;
    },
    // test hooks
    push(x, z, seconds) { script = { x, z, until: this.time + seconds }; },
    // throw a loose thing (every piece of it) at vel [x, y, z] m/s, turning at spin [x, y, z] rad/s
    toss(name, vel, spin = [0, 0, 0]) { for (const it of loose.items) if (it.name === name && !it.broken) physics.release(it.body, vel, spin); },
    // knock a person down as a ragdoll ('player', 'grace', 'sam', 'tanu'): how is { push, kick, tone } (see ragdoll.js)
    fell(name, how = {}) { const a = actors.find((x) => x.name === name); return a ? a.fall(how) : false; },
    turn(yaw, pitch = follow.pitch) { follow.yaw = yaw; follow.pitch = pitch; },
  };
  return play;
}
