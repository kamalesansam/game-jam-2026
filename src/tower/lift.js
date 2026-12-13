import * as THREE from 'three';
import { loadRoom } from '../engine/room.js';
import { addRoomFx, roomLook } from '../rooms/fx.js';
import { makePlay } from '../play.js';
import { FLOORS, LEVEL, BUTTON, levelText, rideOf } from './floors.js';

// The lift car of the tower: a room of its own (tools/blender/lift.py), small enough that it is seen through the
// lead's own eyes. You walk in through its doors, look at a floor button on the plate by the door and press E, the
// doors shut, the counter over them runs, and they open on the floor you asked for. The page (src/tower-main.js)
// decides what a ride costs and what is on the other side of the doors; this is the car and its machinery.
const DOOR_TIME = 1.0;   // seconds for the leaves to cross the doorway
const REACH = 1.45;      // how far an arm gets to a button, from the eyes
const AMBER = new THREE.Color(1.0, 0.5, 0.16);

export async function makeLift({ renderer, canvas, camera, portal, sound, person, onProgress }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020202);
  const room = await loadRoom('lift', renderer, onProgress);
  roomLook(room, { renderer, scene });
  const tick = addRoomFx(room).tick;
  const exposure = renderer.toneMappingExposure;
  room.loose = {};
  scene.add(room.group);
  const play = await makePlay({ canvas, camera, room, scene });
  room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  const data = room.data, half = data.size[2] / 2, spots = data.spots;
  const lead = play.player;
  lead.root.visible = false;   // the car is seen through the lead's own eyes
  const facing = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]);
  const partner = await person({ scene, play }, lead.id === 'tanu' ? 'sam' : 'tanu', spots.start_b[0], spots.start_b[2], facing(spots.start_b, data.plate.pos));

  // ---- the doors: two leaves that part from the middle
  const leaves = data.door.leaves.map((n) => room.parts[n]), home = leaves.map((o) => o.position.x);
  const st = { at: 24, k: 0, want: 0, ride: null };
  function setDoors(k) {
    st.k = k;
    const e = k * k * (3 - 2 * k) * data.door.travel * 0.97;
    leaves[0].position.x = home[0] - e; leaves[1].position.x = home[1] + e;
  }
  // the doorway itself: a sheet just outside the leaves that shows the floor the car stands at (src/tower/portal.js)
  const gate = portal.sheet(data.door.width + 0.5, data.door.height + 0.3);
  gate.position.set(data.door.pos[0], (data.door.height + 0.3) / 2, -half - 0.1);
  scene.add(gate);

  // ---- the plate: each button's cap lights when its floor is asked for
  const buttons = {};
  for (const [id, at] of Object.entries(data.plate.buttons)) {
    const o = room.parts[`btn_${id}`];
    let cap = null;
    o.traverse((m) => { if (m.isMesh && m.material.name === 'x_btn_cap') { cap = m.material = m.material.clone(); } });
    cap.emissive = AMBER.clone(); cap.emissiveIntensity = 0;
    buttons[id] = { id, o, cap, at: new THREE.Vector3().fromArray(at), x: o.position.x, glow: 0, lit: false, push: 0 };
  }
  let hot = null;   // the button the eye is on

  // ---- the two counters: over the doors and at the top of the plate. Amber figures on black glass.
  function counter(node, w, h) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const map = new THREE.CanvasTexture(cv); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    node.material = new THREE.MeshBasicMaterial({ map, fog: false });
    node.material.color.setScalar(2.2);   // lit from behind
    const g = cv.getContext('2d');
    return (text, dir) => {
      g.fillStyle = '#060403'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffab4a'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.font = `600 ${Math.round(h * 0.8)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      g.fillText(text, dir ? w * 0.6 : w * 0.5, h * 0.55);
      if (dir) {
        const s = h * 0.24, x = w * 0.22, y = h * 0.5, up = dir === 'up' ? -1 : 1;
        g.beginPath(); g.moveTo(x - s, y - up * s * 0.8); g.lineTo(x + s, y - up * s * 0.8); g.lineTo(x, y + up * s * 0.9); g.closePath(); g.fill();
      }
      map.needsUpdate = true;
    };
  }
  const counters = [counter(room.parts[data.displays.door], 320, 80), counter(room.parts[data.displays.panel], 208, 80)];
  const show = (text, dir = '') => { for (const c of counters) c(text, dir); };
  show(levelText(LEVEL[st.at]));

  let feel = 0, time = 0;   // the floor pushing up or dropping away under the feet as the car starts and stops
  const v = new THREE.Vector3(), fwd = new THREE.Vector3();
  const car = {
    id: 'lift', cfg: { plate: 'Lift', things: [] }, scene, room, tick, exposure, play, partner, who: null, mission: null, gate, half,
    look: {},   // the ceiling panel glows, it does not flare (the bloom is the same everywhere: src/engine/post.js BLOOM)
    get at() { return st.at; },
    get doors() { return st.k; },                       // 0 shut, 1 open
    get open() { return st.want === 1; },
    get moving() { return !!st.ride && st.ride.phase === 'move'; },
    get busy() { return !!st.ride; },
    get hot() { return hot ? hot.id : null; },             // the button the eye is on
    pressed: null,                                         // the last button pressed: { id, at (where it is), n }
    get clock() { return this.moving ? st.ride.rate : 1; },   // how fast the round's clock runs: a ride costs more than it takes
    // the car stands at a floor, doors as they are
    place(at) { st.at = at; show(levelText(LEVEL[at])); },
    // the start of a round: shut, at the skywalk's floor, nothing asked for
    reset(at = 24) {
      this.halt(); setDoors(0); st.want = 0; this.place(at);
      for (const b of Object.values(buttons)) { b.lit = false; b.glow = 0; b.cap.emissiveIntensity = 0; }
    },
    openDoors(now = false) { if (st.ride) return; if (st.want !== 1 && !now) sound.doors('open', st.k); st.want = 1; if (now) setDoors(1); },
    shut() { if (st.want !== 0) { st.want = 0; if (st.k > 0) sound.doors('shut', st.k); } },
    // whatever it was doing, it stops (a film takes over, or the clock ran out)
    halt() { if (st.ride) { sound.hum(false); for (const b of Object.values(buttons)) b.lit = false; st.ride = null; } feel = 0; },
    // the lead stands in the car at x, z looking along yaw
    stand(x, z, yaw, pitch = -0.04) {
      lead.teleport(x, z, yaw); lead.locked = false;
      play.follow.yaw = yaw; play.follow.pitch = pitch;
      partner.teleport(spots.start_b[0], spots.start_b[2], facing(spots.start_b, data.plate.pos));
    },
    // the camera at the lead's eyes
    eye() {
      const p = lead.pos, fo = play.follow, cp = Math.cos(fo.pitch), h = lead.height - 0.12 + feel;
      camera.position.set(p.x, h, p.z);
      v.set(p.x + Math.sin(fo.yaw) * cp, h + Math.sin(fo.pitch), p.z + Math.cos(fo.yaw) * cp);
      camera.lookAt(v);
    },
    // the button the eye is on, if any: { button, far }
    aim() {
      camera.getWorldDirection(fwd);
      let best = null, bestA = 0.075;
      for (const b of Object.values(buttons)) {
        v.copy(b.at).sub(camera.position);
        const a = Math.acos(Math.min(1, v.dot(fwd) / v.length()));
        if (a < bestA) { bestA = a; best = b; }
      }
      hot = best;
      return best ? { button: best.id, far: camera.position.distanceTo(best.at) > REACH } : null;
    },
    // E on a button: 'locked' (it does not light), 'busy' (the car is on its way), 'open' (it is this floor) or 'go'
    press(id) {
      const b = buttons[id], floor = BUTTON[id];
      b.push = 0.16; sound.button();
      this.pressed = { id, at: b.at, n: (this.pressed ? this.pressed.n : 0) + 1 };
      if (FLOORS[floor].locked) return 'locked';
      if (st.ride) return 'busy';
      if (floor === st.at) { this.openDoors(); return 'open'; }
      const r = rideOf(st.at, floor);
      st.ride = { from: st.at, to: floor, phase: 'shut', t: 0, move: r.show, rate: Math.max(1, (r.cost - 2 * DOOR_TIME) / r.show), shown: LEVEL[st.at], up: LEVEL[floor] > LEVEL[st.at] };
      b.lit = true;
      this.shut();
      return 'go';
    },
    // every frame: the doors, the ride, the counters, the buttons. Returns 'left' as the car starts to move and
    // 'arrived' as it stops at the floor asked for, or null.
    step(dt) {
      let event = null;
      time += dt;
      if (st.k !== st.want) setDoors(st.want > st.k ? Math.min(st.want, st.k + dt / DOOR_TIME) : Math.max(st.want, st.k - dt / DOOR_TIME));
      const r = st.ride;
      if (r && r.phase === 'shut' && st.k === 0) {
        r.phase = 'move'; r.t = 0; sound.hum(true); show(levelText(r.shown), r.up ? 'up' : 'down'); event = 'left';
      } else if (r && r.phase === 'move') {
        r.t += dt;
        const u = Math.min(1, r.t / r.move), e = u * u * (3 - 2 * u), dir = r.up ? 'up' : 'down';
        const level = Math.round(LEVEL[r.from] + (LEVEL[r.to] - LEVEL[r.from]) * e);
        if (level !== r.shown) { r.shown = level; show(levelText(level), dir); sound.tick(); }
        feel = (r.up ? -1 : 1) * 0.016 * (Math.exp(-r.t * 3) - Math.exp(-(r.move - r.t) * 3)) + 0.0011 * Math.sin(time * 37) + 0.0007 * Math.sin(time * 61);
        if (u >= 1) {
          st.ride = null; st.at = r.to;
          for (const b of Object.values(buttons)) b.lit = false;
          sound.hum(false); sound.chime(); show(levelText(LEVEL[st.at]));
          st.want = 1; sound.doors('open', st.k);
          event = 'arrived';
        }
      }
      if (!this.moving) feel *= Math.exp(-dt * 9);
      for (const b of Object.values(buttons)) {
        const want = b.lit ? 1 : b === hot ? 0.2 : 0;
        b.glow += (want - b.glow) * Math.min(1, dt * 14);
        b.cap.emissiveIntensity = b.glow * 3.2;
        b.push = Math.max(0, b.push - dt);
        b.o.position.x = b.x + (b.push > 0 ? 0.003 : 0);
      }
      return event;
    },
  };
  return car;
}
