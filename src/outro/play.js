import * as THREE from 'three';
import { initPhysics, Physics } from './engine/physics.js';
import { Input } from './engine/input.js';
import { FollowCamera } from './engine/follow.js';
import { Actor } from './engine/actor.js';
import { loadPerson } from './engine/people.js';
import { initOzz } from './engine/ozz.js';
import { makeLoose } from './engine/loose.js';

const easePos = new THREE.Vector3(), easeLook = new THREE.Vector3(), tmpA = new THREE.Vector3();
let eased = false;   // the eased camera has a place to come from (a fixed shot was showing last frame)
const STEP = 1 / 60;   // the world advances in fixed steps, so a chain takes the same time on every machine
// the mouse wheel zooms the follow camera of the level now playing (one listener for the page)
let zoomOf = null;
window.addEventListener('wheel', (e) => { if (zoomOf && zoomOf.canZoom()) zoomOf.zoomBy(-Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100)); }, { passive: true });

// Walking around a room as one of the leads. The mission logic sits on top of this.
export async function makePlay({ canvas, camera, room, scene }) {
  await initPhysics();
  await initOzz();   // ozz-animation blends the clips when its build is present
  // light things on the floor are rigid bodies a person shoves aside, not walls
  const PUSH = { crate: { mass: 1.5 }, carton: { mass: 4 }, stool: { mass: 4.5, friction: 0.5 }, trash: { mass: 7 } };
  const physics = new Physics(room.data, { skip: Object.keys(PUSH) });
  const loose = makeLoose(physics, Object.fromEntries(Object.entries(PUSH).map(([k, v]) => [k, { ...v, o: room.props && room.props[k] }])));
  const input = new Input(canvas);
  const follow = new FollowCamera(camera, physics);
  // the room's own box (its size, centred on the floor's middle): the camera stays inside it, so zooming out never shows the outside or the roof
  if (room.data.size) { const [sx, sy, sz] = room.data.size; follow.setBox(new THREE.Vector3(-sx / 2, 0, -sz / 2), new THREE.Vector3(sx / 2, sy, sz / 2)); }
  const s = room.data.spots;
  const player = new Actor('player', physics, s.start_a[0], s.start_a[2]);
  scene.add(player.root);
  // the lead chosen on the home screen (Sam or Tanu); the mission brings in the other as the partner
  let lead = 'sam';
  try { lead = JSON.parse(localStorage.getItem('bat.lead') || '"sam"'); } catch { /* default */ }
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

  const fwd = new THREE.Vector3();
  let acc = 0;
  let script = null;   // { x, z, until }: a scripted push, for automated tests
  const play = {
    physics, input, follow, player, actors, loose, active: false, frozen: false, cinema: null, time: 0, timeScale: 1, onLook: null,
    hooks: [],           // called once per fixed step with (dt): the mission plugs in here
    start() { this.active = true; input.enabled = true; input.release(); camera.fov = 55; camera.updateProjectionMatrix(); },
    stop() { this.active = false; input.enabled = false; input.release(); input.unlock(); },
    // advance by real time dt; returns how many fixed steps ran
    update(dt) {
      if (!this.active || this.frozen) { input.endFrame(); return 0; }   // a key pressed while paused is dropped, not acted on at resume
      const look = input.look();
      if (this.onLook) this.onLook(look.dx, look.dy); else follow.look(look.dx, look.dy);   // a mission can take the mouse (aiming)
      acc += Math.min(dt, 0.05) * this.timeScale;   // timeScale below 1 is slow motion   // a long frame never skips more than three steps of the world
      let n = 0;
      while (acc >= STEP) {
        acc -= STEP; n += 1; this.time += STEP;
        let a = input.axis();
        if (script && this.time < script.until) a = { x: script.x, z: script.z, any: true };
        follow.heading(fwd);
        const dx = fwd.x * a.z - fwd.z * a.x, dz = fwd.z * a.z + fwd.x * a.x;
        // Space jumps while the lead can be played: not in a shot, and not while a mission holds the lead still
        if (input.hit('Space') && !this.cinema && !player.locked) player.jump();
        player.walk(a.any && !player.locked ? dx : 0, a.any && !player.locked ? dz : 0, STEP);
        for (const h of this.hooks) h(STEP);
        physics.step(STEP);
        loose.step();
        for (const actor of actors) actor.update(STEP);
        if (follow.canZoom()) { if (input.hit('Equal') || input.hit('NumpadAdd')) follow.zoomBy(1); if (input.hit('Minus') || input.hit('NumpadSubtract')) follow.zoomBy(-1); }
        input.endFrame();
      }
      if (this.cinema) {   // a fixed shot, for the card and the premonition
        const c = this.cinema;
        // ease: seconds. A shot that asks for it glides there with smooth damping (frame-rate independent) instead of
        // jumping; one without it cuts, as a film does
        if (c.ease && !eased) {   // from the follow camera: start where it is, looking where it looks
          const far = camera.position.distanceTo(tmpA.fromArray(c.look));
          easePos.copy(camera.position); camera.getWorldDirection(tmpA);
          easeLook.copy(camera.position).addScaledVector(tmpA, far);
          eased = true;
        }
        if (c.ease) {
          const k = 1 - Math.exp(-Math.min(dt, 0.1) / c.ease);
          easePos.lerp(tmpA.fromArray(c.pos), k); easeLook.lerp(tmpA.fromArray(c.look), k);
        } else { easePos.fromArray(c.pos); easeLook.fromArray(c.look); }
        eased = true;
        camera.position.copy(easePos); camera.lookAt(easeLook);
      } else { eased = false; follow.update(dt, player.pos, player.ch); }
      return n;
    },
    // test hooks
    push(x, z, seconds) { script = { x, z, until: this.time + seconds }; },
    turn(yaw, pitch = follow.pitch) { follow.yaw = yaw; follow.pitch = pitch; },
  };
  // the wheel and + - zoom only while the lead can be played: not in a shot, not paused, not while a mission takes the mouse
  follow.canZoom = () => play.active && !play.frozen && !play.cinema && !play.onLook;
  zoomOf = follow;
  input.gate = () => play.active && !play.frozen;   // a click made while the game is paused only carries it on: it is not E
  return play;
}
