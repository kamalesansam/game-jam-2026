import * as THREE from 'three';
import { loadRoom } from '../engine/room.js';
import { sound } from '../engine/sound.js';
import { music } from '../engine/music.js';
import { makePrompts } from '../ui/prompt.js';
import { makeLiftSound } from '../tower/lift-sound.js';
import { FLOORS, LEVEL, BUTTON, label, levelText, rideOf, pageOf } from '../tower/floors.js';

// The way on from the skywalk. Every level is a floor of the same tower, and the skywalk is floor 24: behind its east
// tower door is the floor's lift lobby (tools/blender/lobby24.py), and behind the lobby's north lift doors stands the
// tower's own car (tools/blender/lift.py, the car of the tower hunt). Once the leads are off the glass they walk on:
// E at the call plate opens the lift, they step in (the car is seen through the lead's own eyes, as in the tower),
// look at a floor button and press E, the doors shut, the counter runs, and the page becomes that floor's level
// (src/tower/floors.js, PAGES and BUILT).
//
// The skywalk's own files draw a rough lobby there, made to be seen through the door from the span. The new room
// stands just inside it and hides it; nothing of the skywalk's bake changes.
const DOOR_TIME = 1.0;                      // seconds for the leaves to cross the doorway
const AMBER = new THREE.Color(1.0, 0.5, 0.16);
const ease = (k) => k * k * (3 - 2 * k);

// Before the level's world is made (src/skywalk-main.js): load the lobby and the car, stand them in the skywalk, and
// widen the walkable world to take them in. The skywalk's own walls become boxes, so the level plays as it did.
export async function addLobby(room, renderer) {
  const [lob, car] = await Promise.all([loadRoom('lobby24', renderer), loadRoom('lift', renderer)]);
  const at = new THREE.Vector3().fromArray(lob.data.at), L = lob.data.lift;
  lob.group.position.copy(at);
  // the car's floor lies a few millimetres over the old lobby's marble, which runs on under it (level with it, the two
  // floors would fight for the same pixels)
  car.group.position.set(at.x + L.car.pos[0], 0.006, at.z + L.car.pos[2]);
  car.group.rotation.y = L.car.rotY;
  // each reflects its own walls, not the night sky round the span
  for (const r of [lob, car]) r.group.traverse((m) => { if (m.isMesh && m.material && m.material.isMeshStandardMaterial) m.material.envMap = r.env; });
  // the lobby's floor is polished granite: its baked light, and the room mirrored in it
  const fl = lob.shellParts.floor;
  if (fl && fl.material.isMeshBasicMaterial) {
    const b = fl.material;
    fl.material = new THREE.MeshStandardMaterial({ name: 'lobby_floor', color: 0x000000, emissive: 0xffffff, emissiveMap: b.map, emissiveIntensity: b.color.r,
      roughnessMap: fl.userData.roughnessMap || null, roughness: 1, metalness: 0, envMap: lob.env, envMapIntensity: 0.7 });
  }
  // the people are not in the bake: one soft warm lamp under the ceiling lights them. It shines down only: a lamp that
  // shone all round, a hand's width under the ceiling, put a hot patch on the ceiling over itself
  const key = lob.lights.lobby_key;
  if (key) {
    const down = new THREE.SpotLight(key.color, 8, 8, 1.2, 0.7, 2);
    down.name = 'lobby_key_down'; down.castShadow = false;
    down.position.copy(key.position); down.target.position.set(key.position.x, 0, key.position.z);
    key.parent.add(down, down.target);
    key.intensity = 0;
  }
  room.group.add(lob.group, car.group);

  // ---- the world: the tube, then the lobby, then the car behind the north lift doors
  const d = room.data, X = 12.7, Z = 2.6;
  const tube = d.size[2] / 2, end = d.size[0] / 2;             // the skywalk's own walls: z = +-1.4, x = +-7.005
  d.size = [2 * X, d.size[1], 2 * Z];
  const wall = (name, x0, x1, z0, z1) => d.colliders.push({ name, half: [(x1 - x0) / 2, 1.7, (z1 - z0) / 2], pos: [(x0 + x1) / 2, 1.7, (z0 + z1) / 2], rotY: 0 });
  const w0 = at.x - lob.data.size[0] / 2 - 0.02;               // the lobby's west wall, the back of the skywalk's end wall
  const xw = at.x + L.pos[0], zc = at.z + L.pos[2];            // the lift wall, and the middle of the doorway in it
  const hz = lob.data.size[2] / 2, hd = L.width / 2, hc = car.data.size[0] / 2, dc = car.data.size[2];
  wall('tube_n', -X, w0, -Z - 0.5, -tube); wall('tube_s', -X, w0, tube, Z + 0.5);
  wall('tube_w', -X - 0.5, -end, -tube, tube);
  wall('tube_e', end, w0, -tube, tube);                        // the tower door: the leads are carried through it by the level
  wall('lobby_n', w0, X, -Z - 0.5, -hz); wall('lobby_s', w0, X, hz, Z + 0.5);
  wall('lift_wall_s', xw, xw + 0.2, zc + hd, Z); wall('lift_wall_n', xw, xw + 0.2, -Z, zc - hd);
  wall('car_s', xw + 0.2, X + 0.5, zc + hc, Z); wall('car_n', xw + 0.2, X + 0.5, -Z, zc - hc);
  wall('car_back', xw + 0.2 + dc, X + 0.5, zc - hc, zc + hc);
  for (const c of lob.data.colliders) d.colliders.push({ ...c, name: 'lobby_' + c.name, pos: [c.pos[0] + at.x, c.pos[1], c.pos[2] + at.z] });
  d.lobby = { x0: w0, steps: lob.data.steps || 'stone' };     // the footsteps read the floor from here (src/engine/footsteps.js)

  room.lobby = { lob, car, at, L, xw, zc, w0 };
  return room.lobby;
}

// After the level is made: the walk through the lobby, the call, the car and the ride.
export function makeWayOn({ room, play, camera, level }) {
  const { lob, car, at, L, xw, zc } = room.lobby;
  const { player, partner, hud } = level, st = level.st, input = play.input, physics = play.physics;
  const liftSound = makeLiftSound();
  const prompts = makePrompts(camera);
  const inX = xw + 0.2;                                        // where the car's floor begins
  const rot = L.car.rotY, cs = Math.cos(rot), sn = Math.sin(rot), cx = car.group.position.x, cz = car.group.position.z;
  const carPoint = (p) => new THREE.Vector3(cx + p[0] * cs + p[2] * sn, p[1] + car.group.position.y, cz - p[0] * sn + p[2] * cs);   // a point of the car, in the skywalk's metres
  const together = () => !!level.coop && !level.coop.solo;
  const co = () => (together() ? { code: level.coop.code, role: level.coop.role, lead: player.id } : null);

  // ---- the doors: the lobby's two landing leaves and the car's own two, moving as one
  const land = L.leaves.map((n) => lob.parts[n]), landHome = land.map((o) => o.position.z);
  const leaves = car.data.door.leaves.map((n) => car.parts[n]), home = leaves.map((o) => o.position.x);
  const travel = L.travel * 0.97;
  let k = 0, want = 0;
  function setDoors(v) {
    k = v;
    const e = ease(v) * travel;
    land[0].position.z = landHome[0] - e; land[1].position.z = landHome[1] + e;
    leaves[0].position.x = home[0] - e; leaves[1].position.x = home[1] + e;
  }
  // shut, the doorway is a wall
  const gate = { id: physics.fixed(0.1, 1.7, L.width / 2, xw + 0.1, 1.7, zc).GetID(), out: false };

  // ---- the call plate between the lifts: its lower button lights when the lift is called
  let callCap = null;
  lob.parts[L.button].traverse((m) => { if (m.isMesh) { callCap = m.material = m.material.clone(); } });
  if (callCap) { callCap.emissive = AMBER.clone(); callCap.emissiveIntensity = 0; }
  const callAt = [at.x + L.call[0] - 0.03, L.call[1] + 0.06, at.z + L.call[2]];

  // ---- the car's plate: each button's cap lights when its floor is asked for
  const buttons = {};
  for (const [id, p] of Object.entries(car.data.plate.buttons)) {
    const o = car.parts[`btn_${id}`];
    let cap = null;
    o.traverse((m) => { if (m.isMesh && m.material.name === 'x_btn_cap') { cap = m.material = m.material.clone(); } });
    cap.emissive = AMBER.clone(); cap.emissiveIntensity = 0;
    buttons[id] = { id, floor: BUTTON[id], o, cap, at: carPoint(p), x: o.position.x, glow: 0, lit: false, push: 0 };
  }
  const plateTop = carPoint(car.data.plate.pos); plateTop.y += 0.42;
  let hot = null;   // the button the eye is on

  // ---- the two counters: over the car's doors and at the top of its plate. Amber figures on black glass.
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
  const counters = [counter(car.parts[car.data.displays.door], 320, 80), counter(car.parts[car.data.displays.panel], 208, 80)];
  const show = (text, dir = '') => { for (const c of counters) c(text, dir); };
  show(levelText(LEVEL[24]));

  // ---- the page goes dark as the next floor's page opens
  const dark = document.createElement('div');
  Object.assign(dark.style, { position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none', zIndex: 40, transition: 'opacity 0.45s linear' });
  document.body.appendChild(dark);

  const way = { mode: 'off', called: false, callT: 0, ride: null, wait: 0, told: false };   // mode: off, walk (the lobby), car
  let feel = 0, time = 0;
  const fwd = new THREE.Vector3(), v = new THREE.Vector3();
  const here = (a) => !!st.through[a.id] && !st.west[a.id];    // came off the glass through the east door
  const inCar = (a) => a.pos.x > inX + 0.3 && Math.abs(a.pos.z - zc) < 1.0;
  const inDoorway = (a) => a.pos.x > xw - 0.3 && a.pos.x < inX + 0.3 && Math.abs(a.pos.z - zc) < 0.7;

  prompts.add({ id: 'lift', name: 'Lift', action: 'Call it', reach: 1.9, at: callAt, when: () => way.mode === 'walk' && !way.called, use: call });
  prompts.add({ id: 'floor', get name() { return hot ? FLOORS[hot.floor].plate : ''; }, get action() { return hot ? `Go to ${label(hot.floor)}` : ''; }, reach: 3,
    at: () => plateTop, when: () => way.mode === 'car' && !way.ride && !!hot && hot.floor !== 24, use: () => press(hot) });

  function call() {
    way.called = true; way.callT = 0.7;
    liftSound.button();
    if (callCap) callCap.emissiveIntensity = 3;
    player.play('reach', { once: true });
  }
  // E on a button of the car's plate
  function press(b) {
    if (!b || way.ride) return;
    b.push = 0.16; liftSound.button();
    if (together() && !level.coop.host) { hud.tip('Your partner picks the floor.', 3); return; }
    const page = pageOf(b.floor, co());
    if (!page) { sound.play('locked'); hud.tip(`${label(b.floor)} does not light.`, 3); return; }
    const r = rideOf(24, b.floor);
    b.lit = true;
    way.ride = { to: b.floor, page, phase: 'wait', t: 0, move: r.show, shown: LEVEL[24], up: LEVEL[b.floor] > LEVEL[24] };
    hud.tip('', 0.01);
  }
  function go(r) {
    dark.style.opacity = '1';
    if (together() && level.coop.host) level.coop.room.send('next', { floor: r.to });
    setTimeout(() => location.assign(r.page), 520);
  }

  // into the car: it is seen through the lead's own eyes
  function enterCar() {
    way.mode = 'car';
    player.root.visible = false;
    camera.fov = 62; camera.updateProjectionMatrix();
    // the hunt (src/hunt/hunt.js): nobody picks a floor yet. The doors shut on both leads, and the lift's own page
    // shows them who is next
    if (!way.ride && (!together() || level.coop.host)) way.ride = { to: 'hunt', page: level.kitchenPage(), phase: 'wait', t: 0, hunt: true };
    if (!way.told) { way.told = true; hud.tip('The doors close.', 4); }
  }
  function leaveCar() {
    way.mode = 'walk';
    player.root.visible = true;
    play.cinema = null; play.follow.cur = play.follow.dist;
    camera.fov = 55; camera.updateProjectionMatrix();
    hot = null;
  }

  // the partner, when nobody else is playing them: stays by the lead, waits at the lift, and follows them into the car
  const CAR_SPOTS = [carPoint(car.data.spots.start_b), carPoint([-car.data.spots.start_b[0], 0, car.data.spots.start_b[2]])];
  const WAIT_SPOT = [at.x + L.partner[0], at.z + L.partner[2]];
  let side = 1, corner = 0;
  // the back corner of the car the lead is not standing in
  function carSpot() {
    const d = CAR_SPOTS.map((c) => Math.hypot(c.x - player.pos.x, c.z - player.pos.z));
    if (d[1 - corner] > d[corner] + 0.3) corner = 1 - corner;
    return CAR_SPOTS[corner];
  }
  function stepPartner(dt) {
    if (!here(partner)) return;
    if (together()) {   // the other laptop walks them
      const m = level.coop.remote;
      if (!m || m.ph !== 'lobby') { partner.walk(0, 0, dt); return; }
      const dx = m.x - partner.pos.x, dz = m.z - partner.pos.z, dd = Math.hypot(dx, dz);
      if (dd > 2.5) partner.teleport(m.x, m.z, m.f);
      else if (dd > 0.12) partner.walk(dx / dd, dz / dd, dt, { cap: Math.max(0.3, dd * 3.5) });
      else { partner.walk(0, 0, dt); let a = m.f - partner.facing; a = Math.atan2(Math.sin(a), Math.cos(a)); partner.facing += a * Math.min(1, dt * 8); }
      return;
    }
    let to, look = null, near = 0.3;   // near: close enough to stop walking
    if (way.mode === 'car' && k > 0.9) {
      // to the front of the doorway, straight through its middle, then to the back of the car
      const px = partner.pos.x, off = partner.pos.z - zc;
      if (px < xw - 0.15 && Math.abs(off) > 0.2) { to = [xw - 0.45, zc]; near = 0.04; }
      else if (px < inX + 0.3) { to = [inX + 0.5, zc + Math.max(-0.15, Math.min(0.15, off))]; near = 0.04; }
      else { const c = carSpot(); to = [c.x, c.z]; }
      look = [player.pos.x, player.pos.z];
    } else if (inCar(partner)) { to = [partner.pos.x, partner.pos.z]; look = [xw, zc]; }
    else if (way.called) { to = WAIT_SPOT; look = [xw, zc]; }
    else {   // at the lead's side, half a step back, on the side they are already on: never across the lead, never between them and the camera
      const f = player.facing, lat = (partner.pos.x - player.pos.x) * Math.cos(f) - (partner.pos.z - player.pos.z) * Math.sin(f);
      if (lat * side < -0.3) side = -side;
      to = [player.pos.x - Math.sin(f) * 0.25 + Math.cos(f) * 0.85 * side, player.pos.z - Math.cos(f) * 0.25 - Math.sin(f) * 0.85 * side];
      look = [partner.pos.x + Math.sin(f) * 3, partner.pos.z + Math.cos(f) * 3];   // standing by, they look the way the lead looks
    }
    const dx = to[0] - partner.pos.x, dz = to[1] - partner.pos.z, dd = Math.hypot(dx, dz);
    // people are solid to one another: the partner never walks into the lead. They go round them, and where the lead
    // stands on the very spot, they stop a step short
    const lx = player.pos.x - partner.pos.x, lz = player.pos.z - partner.pos.z, ld = Math.hypot(lx, lz);
    if (near >= 0.3 && Math.hypot(to[0] - player.pos.x, to[1] - player.pos.z) < 0.7) near = 0.95;   // (a place to stand, not a point on the way)
    let ux = dx / Math.max(dd, 1e-3), uz = dz / Math.max(dd, 1e-3);
    if (ld < 0.8 && ld > 1e-3) {
      const nx = lx / ld, nz = lz / ld, toward = ux * nx + uz * nz;
      if (toward > 0) {
        ux -= nx * toward; uz -= nz * toward;                      // along the lead's side, not at them
        let m = Math.hypot(ux, uz);
        if (m < 0.2) { ux = -nz; uz = nx; m = 1; }                 // dead ahead: step to one side
        ux /= m; uz /= m;
        if (ld < 0.58) { ux -= nx * 0.7; uz -= nz * 0.7; m = Math.hypot(ux, uz); ux /= m; uz /= m; }   // and a body's width off
      }
    }
    if (dd > near) partner.walk(ux, uz, dt, { cap: Math.max(0.6, dd * 2.2) });
    else { partner.walk(0, 0, dt); if (look) partner.face(look[0], look[1], dt); }
  }

  // anyone the leads brought through the door with them stands about the lobby, out of the way to the lift
  const SPOTS = [[8.1, 1.55], [8.9, 1.7], [9.7, 1.5], [9.95, 0.6], [7.95, 0.85], [10.0, 2.1]];
  let guests = [];
  function standPeople() {
    guests = [];
    for (const q of level.escort.people) {
      if (q.dead || st.dead[q.a.id] || q.a.pos.x < room.lobby.w0 - 0.3) continue;
      const s = SPOTS[guests.length % SPOTS.length];
      q.a.teleport(at.x - lob.data.size[0] / 2 + (s[0] - 7.27), s[1], Math.atan2(player.pos.x - s[0], player.pos.z - s[1]));
      guests.push(q.a);
    }
  }

  function reset() {
    if (way.mode === 'car') { play.cinema = null; camera.fov = 55; camera.updateProjectionMatrix(); }
    way.mode = 'off'; way.called = false; way.ride = null; way.told = false; hot = null; feel = 0;
    setDoors(0); want = 0;
    if (gate.out) physics.unpark(gate);
    if (callCap) callCap.emissiveIntensity = 0;
    for (const b of Object.values(buttons)) { b.lit = false; b.glow = 0; b.cap.emissiveIntensity = 0; }
    show(levelText(LEVEL[24]));
    liftSound.hum(false);
    player.root.visible = true;
    prompts.hide();
    dark.style.opacity = '0';
  }

  // once per step of the world, after the level's own step
  function step(dt) {
    if (way.mode === 'off') return;
    if (st.phase !== 'lobby') { reset(); music.play('skywalk'); return; }   // the night went back to the crack
    time += dt;
    // the tower door shuts behind them
    if (st.doorK > 0) { st.doorK = Math.max(0, st.doorK - dt / 0.7); level.pose(Math.min(st.t, level.T.end + 1.5)); }
    // the call: a moment, then a chime and the doors
    if (way.called && way.callT > 0) {
      way.callT -= dt;
      if (way.callT <= 0) { want = 1; liftSound.chime(); liftSound.doors(); if (callCap) callCap.emissiveIntensity = 0; hud.tip('Step into the lift.', 5); }
    }
    if (k !== want) setDoors(want > k ? Math.min(want, k + dt / DOOR_TIME) : Math.max(want, k - dt / DOOR_TIME));
    if (k > 0.9 && !gate.out) physics.park(gate);
    else if (k <= 0.9 && gate.out && !inDoorway(player) && !inDoorway(partner)) physics.unpark(gate);

    if (way.mode === 'walk' && k > 0.9 && inCar(player)) enterCar();
    else if (way.mode === 'car' && !way.ride && !inCar(player)) leaveCar();
    stepPartner(dt);
    for (const a of guests) { a.glide(a.pos.x, a.pos.z, dt); a.face(player.pos.x, player.pos.z, dt); }

    // the ride: wait a moment for the partner, shut, run the counter, arrive
    const r = way.ride;
    if (r) {
      r.t += dt;
      if (r.phase === 'wait') {
        const ready = together() || !here(partner) || inCar(partner);
        // a partner nobody plays is never left standing in the doors, or behind in the lobby
        const lost = !together() && here(partner) && !inCar(partner);
        if (lost && r.t > 4 && !inDoorway(player)) { const c = carSpot(); partner.teleport(c.x, c.z, partner.facing); }
        if (ready && !inDoorway(player) && !inDoorway(partner)) { r.phase = 'shut'; want = 0; liftSound.doors('shut'); }
      } else if (r.phase === 'shut' && k === 0 && r.hunt) {
        r.phase = 'gone'; sound.bed('rain', false); go(r);
      } else if (r.phase === 'shut' && k === 0) {
        r.phase = 'move'; r.t = 0; liftSound.hum(true); show(levelText(r.shown), r.up ? 'up' : 'down');
        sound.bed('rain', false); music.floor('lift');
      } else if (r.phase === 'move') {
        const u = Math.min(1, r.t / r.move), e = ease(u), dir = r.up ? 'up' : 'down';
        const lv = Math.round(LEVEL[24] + (LEVEL[r.to] - LEVEL[24]) * e);
        if (lv !== r.shown) { r.shown = lv; show(levelText(lv), dir); liftSound.tick(); }
        feel = (r.up ? -1 : 1) * 0.016 * (Math.exp(-r.t * 3) - Math.exp(-(r.move - r.t) * 3)) + 0.0011 * Math.sin(time * 37) + 0.0007 * Math.sin(time * 61);
        if (u >= 1) { r.phase = 'there'; r.t = 0; liftSound.hum(false); liftSound.chime(); show(levelText(LEVEL[r.to])); for (const b of Object.values(buttons)) b.lit = false; }
      } else if (r.phase === 'there' && r.t > 0.6) { r.phase = 'gone'; go(r); }
    }
    if (!r || r.phase !== 'move') feel *= Math.exp(-dt * 9);

    // in the car: the lead's own eyes, and the button they rest on
    if (way.mode === 'car') {
      const p = player.pos, fo = play.follow, cp = Math.cos(fo.pitch), h = player.height - 0.12 + feel;
      play.cinema = { pos: [p.x, h, p.z], look: [p.x + Math.sin(fo.yaw) * cp, h + Math.sin(fo.pitch), p.z + Math.cos(fo.yaw) * cp] };
      camera.getWorldDirection(fwd);
      let best = null, bestA = 0.075;
      for (const b of Object.values(buttons)) {
        v.copy(b.at).sub(camera.position);
        const a = Math.acos(Math.min(1, v.dot(fwd) / v.length()));
        if (a < bestA) { bestA = a; best = b; }
      }
      hot = best;
    }
    for (const b of Object.values(buttons)) {
      const g = b.lit ? 1 : b === hot ? 0.2 : 0;
      b.glow += (g - b.glow) * Math.min(1, dt * 14);
      b.cap.emissiveIntensity = b.glow * 3.2;
      b.push = Math.max(0, b.push - dt);
      b.o.position.x = b.x + (b.push > 0 ? 0.003 : 0);
    }
    // E: whatever the prompt says
    const it = prompts.update(player.pos);
    if (it && input.hit('KeyE') && !player.locked) it.use();
  }
  play.hooks.push(step);

  return {
    way, buttons, prompts,
    get doors() { return k; },
    // the leads came off the glass through the east door, and the level is over: they can walk on
    ready: () => st.phase === 'done' && here(player),
    begin() {
      if (!this.ready()) return false;
      // the hunt (src/hunt/hunt.js, owner 13 Dec): the leads get their breath back in the lobby on the lift's own page,
      // where the vision of who is next cuts into their talk
      if (!together() || level.coop.host) { go({ to: 'hunt', page: level.kitchenPage() }); return true; }
      return false;
      level.skipTo('lobby', Math.min(st.t, level.T.end + 1.5));
      hud.result(null);
      play.cinema = null; camera.fov = 55; camera.updateProjectionMatrix();
      for (const a of [player, partner]) { a.locked = false; a.busy = false; }
      player.teleport(player.pos.x, player.pos.z, Math.PI / 2);
      play.follow.yaw = Math.PI / 2; play.follow.pitch = -0.06; play.follow.cur = play.follow.dist;
      input.release();
      liftSound.unlock();
      way.mode = 'walk'; way.called = false; way.ride = null;
      standPeople();
      hud.tip('Take the lift.', 6);
      return true;
    },
    // test hooks
    call, press: (id) => press(buttons[id]), reset,
  };
}
