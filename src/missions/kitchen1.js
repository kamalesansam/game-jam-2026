import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from './hud.js';
import { sound } from '../engine/sound.js';
import { initNav, makeNav } from '../engine/nav.js';
import { makeChainPhysics } from './kitchen1-physics.js';
import { coins } from '../story/coins.js';
import { makeTalk } from '../story/talk.js';
import { failure } from '../story/failure.js';
import { waitUnpaused } from '../story/wait.js';
import { handOff } from '../story/handoff.js';
import { letterbox } from '../story/letterbox.js';
import { makeMarks } from '../engine/interact-mark.js';
import '../story/story.css';

// Mission 1, the cafe kitchen. Spec: docs/specs/mission-1-kitchen.md.
// The chain is real physics (kitchen1-physics.js), simulated from its first frame for each set of cuts, so every pose
// is still a function of the chain clock: the same on every run, and it can run backwards.
export const T = {
  card: 2.5, read: 120, strip: 1.2, surge: 1.25, toaster: 1.35, skillet: 2.3, lever: 3.6, breaker: 4.3, peg: 4.8, freeze: 5.35,
};
// T.breaker is when the spark, running down the cable from the wet power strip, reaches the steam valve.
const TEXT = {
  card1: '11:14 PM. The cafe kitchen.', card2: 'Grace is closing up. She has done this round a thousand times.',
  saved: 'Grace never looked up.', lost: 'The thread reached Grace.', lostSmall: 'Press R to start the night again. M goes to the menu.',
  next: 'The thread has not stopped. Follow it: the gym opens in a moment. Enter goes now, M for the menu.', paused: 'Paused', pausedSmall: 'Click to carry on. Press Esc for the menu.',
  // the planning time: one instruction at a time, the next when the last is done
  planDrip: 'A drop from the cold pipe will land on the power strip. Look at the cutting board, press E, and carry it over the strip.',
  planSkillet: 'The skillet sits in line with the steam lever. Look at it, press E, and carry it clear of the lever.',
  planGrace: 'Grace stands right under the pot rack. Walk up to her and press E.',
  planBreaker: 'Press T to let the night run. The breaker is on the wall by the door.',
  hold: (what) => `Carry the ${what} with the mouse. Press E to put it down.`,
  pick: (what) => `Press E to pick up the ${what}.`,
  pickFar: (what) => `Click to pick up the ${what}.`,
  talk: 'Press E to talk to Grace.', talkFar: 'Click to talk to Grace.',
  // the night
  runBreaker: 'The spark is running down the cable. Get to the breaker by the door and press E.',
  cutNow: 'Press E to cut the power.', cutFar: 'Click to cut the power.', powerOff: 'The power is off.', noneLive: 'Hold still. Nothing can fall now.',
  rootSaved: 'Grace never knew.', rootSmall: 'The drop landed on a board. One move put it there.',
  powerSaved: 'The power was off before the drop landed.', powerSmall: 'No spark, no chain. One switch did it.',
  graceSaved: 'Grace was at the door.', graceSmall: 'The rack came down on an empty mat.',
  keys: 'W A S D to move. Mouse to look. E picks up or puts down the board and the skillet. A click does the same from a few steps away. T lets the night run once every task is done. 1 2 3 answer Grace. Scroll to zoom.',
};
// The small beginnings, in the theme's own words: an object, an action, a character, an idea. Each is one small
// thing the player does in the room, and each changes what the chain can do. Every one is one visible cause:
//   drip     an object: the cutting board is carried over the power strip, so the drop lands on wood
//   skillet  an action: the skillet is carried clear of the steam lever, off the line it slides on
//   grace    a character: the right word sends Grace to the door, so even if the rack falls it falls on an empty mat
//   idea     the breaker: cut the power before the spark running down the cable reaches the steam valve
// stops: the link in the chain a fix takes out (the steam lever, for the skillet)
const FIXES = {
  drip: { kind: 'An object', name: 'Carry the board over the power strip', short: 'the board', stops: null },
  skillet: { kind: 'An action', name: 'Carry the skillet clear of the lever', short: 'the skillet', stops: 'lever' },
  grace: { kind: 'A character', name: 'Talk Grace away from the mat', short: 'Grace', stops: null },
};
const SAY = {
  intro: (p, q) => [[p, 'That vision again. One drop of water, and Grace is under the rack.'], [q, 'One drop. Something that small started all of it.'],
    [p, 'Then something small can stop it. A board. The skillet. A word to Grace.'], [q, 'Two minutes. Go!']],
  drip: (p, q) => [[p, 'The board is over the strip.'], [q, 'No drop on the strip, no spark, no chain.']],
  skillet: (p, q) => [[q, 'The skillet is out of line. Nothing can knock that lever now.']],
  grace: (p, q) => [[q, 'Nice. She is out of the way.']],
  savedRoot: (p, q, g) => [[g, 'Huh. Quiet night for once.'], [q, 'One move of the board. That is all it took.']],
  savedGrace: (p, q, g) => [[g, 'What was that crash?!'], [p, 'Just the pans, Grace. You are okay.'], [q, 'Next time, let us stop it before it starts.']],
  saved: (p, q, g) => [[g, 'Did that rack just... no. I must be tired.'], [p, 'Close one.'], [q, 'Next time, we catch it sooner.']],
  miss: (p, q) => [[q, 'Too late. The thread got through.'], [p, 'Again. This time we stop it small.']],
};
// talking to Grace: what she says when you walk up, and what you can say back. One line moves her; the rest do not.
const GRACE = {
  open: ['You two again? Kitchen is closed, loves.', 'That cold pipe has been sweating all week. Drip, drip, drip.',
    'Someone left the skillet right on the edge again.', 'Hear that rack creak? Ever since the storm started.'],
  good: ['Grace, I think the front door is banging open in the rain. Could you check it?', 'Oh, not again. Thanks, love, I will go and look.'],
  bad: [['Grace, run! The pot rack is going to fall on you!', 'Very funny. I have a counter to finish.'],
    ['Nothing. Sorry, carry on.', 'Then stop hovering, I am nearly done.'],
    ['Can you make us a coffee before you go?', 'Machine is off for the night, sorry.'],
    ['We saw the future. You are in danger.', 'You two have been watching too many films.']],
  after: 'Door is fine, by the way. I will wait here till you two clear off.',
};
// after a win the night moves on to level 3, the gym, by itself (Enter in main.js goes at once, M stops it for the menu)
export const NEXT_ROOM = '/level.html?room=gym&play';
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const V = (a) => new THREE.Vector3().fromArray(a);

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export async function makeKitchenMission({ room, play, scene, camera, renderer, cameras }) {
  const s = room.data.spots, isl = room.data.island;
  const hud = makeHud(camera);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = { get matches() { return media.matches || !!st.calm; } };
  const dot = softDot();

  // ------------------------------------------------------------ people
  const player = play.player;
  const mk = async (name, at, tint) => {
    const a = new Actor(name, play.physics, at[0], at[2]);
    const p = await loadPerson(name, tint); a.setModel(p.model, p.clips, p.height); a.id = p.id;
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', s.start_b);
  const grace = await mk('grace', s.mat);
  grace.ghost = true;

  // ------------------------------------------------------------ things the chain moves
  const P = room.props, parts = room.parts;
  const rest = new Map();
  const keep = (o) => { if (o) rest.set(o, { p: o.position.clone(), q: o.quaternion.clone(), parent: o.parent }); return o; };
  const reset = (o) => { const r = rest.get(o); if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } };
  // the rack and everything that hangs from it move as one, about the ring on the peg
  const rackPivot = new THREE.Group(); rackPivot.position.fromArray(s.ring); room.group.add(rackPivot);
  room.group.updateMatrixWorld(true);
  const key = room.lights.key;
  for (const o of [P.pot_rack, P.pan_a, P.pan_b, P.pendant, parts.bridle, room.bulb, key, key.target, room.lights.rack_glow, room.cone]) if (o) rackPivot.attach(o);
  [P.bead, P.skillet, parts.tray, parts.lever, parts.peg, parts.breaker_handle, rackPivot].forEach(keep);
  const keyPower = key.intensity;

  const pts = (n, size, color, additive) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ map: dot, size, color, transparent: true, depthWrite: false, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }));
    m.frustumCulled = false; room.group.add(m); return m;
  };
  const steam = pts(70, 0.34, 0xcfd6e2, false);
  const sparks = pts(40, 0.05, new THREE.Color(6, 4.2, 2.2), true);
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const flash = new THREE.PointLight(0xaec8ff, 0, 4, 2); room.group.add(flash);
  const steamFrom = V(s.steam), pegAt = V(s.peg), stripAt = V(s.strip), brkAt = V(s.breaker_box), leverAt = V(s.lever), breakerAt = V(s.breaker);
  // every path is worked out from the places the room names, so the chain follows the room wherever its things stand
  const glassAt = V(room.data.glass), toStrip = stripAt.clone().sub(glassAt).setY(0).normalize();
  // the bead: either it runs off the glass to the strip, or (as built now) it hangs from the cold pipe and drops straight in
  const drip = room.data.drip;
  const beadPath = drip
    ? new THREE.LineCurve3(V(drip.start), stripAt.clone().setY(isl.top + 0.035))
    : new THREE.CatmullRomCurve3([V(room.data.bead), glassAt.clone().addScaledVector(toStrip, 0.05).setY(glassAt.y + 0.004),
      glassAt.clone().lerp(stripAt, 0.4).setY(isl.top + 0.04), stripAt.clone()]);
  // a falling drop: it swells on the pipe, lets go, and falls under gravity to land at T.strip
  const fallTime = drip ? Math.sqrt(2 * (drip.start[1] - isl.top) / 9.81) : 0;
  const beadAt = (t) => {
    if (!drip) return ease(span(t, 0, T.strip));
    const t0 = T.strip - fallTime;
    if (t < t0) return 0;
    const f = Math.min(t - t0, fallTime);
    return (0.5 * 9.81 * f * f) / (drip.start[1] - isl.top);
  };
  const trayFrom = V(s.tray), skilletFrom = V(s.skillet).setY(isl.top);
  const skilletTo = (s.skillet_end ? V(s.skillet_end) : leverAt.clone().add(new THREE.Vector3(-0.17, 0, 0.02))).setY(isl.top);
  const trayTo = skilletFrom.clone().addScaledVector(trayFrom.clone().sub(skilletFrom).setY(0).normalize(), 0.25).setY(isl.top + 0.03);
  const leverSwing = room.data.lever_swing || ['z', 0.85], breakerSwing = room.data.breaker_swing || ['x', -1.9], fall = room.data.fall || [0.32, 0, 0];
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  const chain = makeChainPhysics({ room, T, P, parts, rackPivot, fall, leverSwing, breakerSwing, skilletTo, trayTo });
  const turn = (o, axis, angle) => { const r = rest.get(o); o.quaternion.setFromAxisAngle(AX[axis], angle).multiply(r.q); };

  // ------------------------------------------------------------ the cable and its spark
  // The power strip's cable runs along the front of the counter to the espresso machine's steam valve. When the drop
  // shorts the strip, a spark runs down it; where the spark is shows how long is left before it reaches the valve.
  const cableY = isl.top + 0.012, front = isl.z + isl.d / 2 - 0.07;
  const cable = new THREE.CatmullRomCurve3([
    stripAt.clone().setY(cableY), new THREE.Vector3(stripAt.x + 0.12, cableY, front), new THREE.Vector3(leverAt.x - 0.4, cableY, front),
    new THREE.Vector3(leverAt.x - 0.1, cableY, Math.min(front, leverAt.z + 0.08)), leverAt.clone(),
  ]);
  const cableMesh = new THREE.Mesh(new THREE.TubeGeometry(cable, 120, 0.0055, 6), new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.5, metalness: 0.0, emissive: 0xff7a2a, emissiveIntensity: 0 }));
  cableMesh.name = 'strip_cable'; room.group.add(cableMesh);
  const sparkHead = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4.6, 2.2), toneMapped: true }));
  sparkHead.visible = false; room.group.add(sparkHead);
  const sparkLight = new THREE.PointLight(0xffa850, 0, 1.4, 2); room.group.add(sparkLight);
  const sparkU = (t) => clamp01((t - T.strip) / (T.breaker - T.strip));   // 0 at the strip, 1 at the valve
  // the other live lamps, so cutting the power dims the room (only a little: the street light still comes in)
  const mains = Object.entries(room.lights).filter(([n, l]) => l !== key && l.isLight).map(([, l]) => [l, l.intensity]);

  // Every moving thing, posed for chain time t. cut: what is out of the chain, and when the power was cut.
  function pose(t, cut) {
    const off = cut.breaker !== null && cut.breaker !== undefined && t >= cut.breaker;   // the power is off from here on
    const power = off ? 0.5 + 0.5 * Math.max(0, 1 - (t - cut.breaker) / 0.15) * (Math.sin(t * 90) > 0 ? 1 : 0.4) : 1;
    for (const [l, i0] of mains) l.intensity = i0 * (off ? 0.55 : 1);
    turn(parts.breaker_handle, breakerSwing[0], off ? breakerSwing[1] * clamp01((t - cut.breaker) / 0.1) : 0);
    if (cut.root) {   // the drop lands on wood, or on a dead strip: nothing else moves
      pose(0, { lever: null, breaker: null, skilletAt: cut.skilletAt });
      P.bead.position.copy(beadPath.getPoint(Math.min(1, beadAt(t))));
      P.bead.visible = t < T.strip && P.bead.position.y > isl.top + 0.06;
      turn(parts.breaker_handle, breakerSwing[0], off ? breakerSwing[1] * clamp01((t - cut.breaker) / 0.1) : 0);
      for (const [l, i0] of mains) l.intensity = i0 * (off ? 0.55 : 1);
      key.intensity = keyPower * power;
      sparkHead.visible = false; sparkLight.intensity = 0; cableMesh.material.emissiveIntensity = 0;
      return { falls: false, shake: 0 };
    }
    const leverCut = cut.lever !== null && cut.lever <= T.lever, breakerCut = cut.breaker !== null && cut.breaker <= T.breaker;
    const falls = !(leverCut && breakerCut);
    // bead
    room.beadBusy = t > 0;
    P.bead.position.copy(beadPath.getPoint(Math.min(1, beadAt(t)))); P.bead.visible = t < T.strip;
    if (t > 0) P.bead.scale.set(1.4, drip && t > T.strip - fallTime ? 2.2 : 1.4 + (drip ? span(t, 0, T.strip - fallTime) * 0.6 : 0), 1.4);
    // spark at the strip, and the lights dip
    const dip = t > T.strip && t < T.strip + 0.3 ? 0.35 + 0.65 * Math.abs(Math.sin((t - T.strip) * 40)) : 1;
    flash.position.copy(stripAt); flash.intensity = t > T.strip && t < T.strip + 0.18 ? 14 * (1 - span(t, T.strip, T.strip + 0.18)) : 0;
    // tray, skillet, peg, rack and pans: Jolt rigid bodies and sprung hinges
    const ph = chain.pose(t, cut);
    if (cut.skilletAt) { P.skillet.position.copy(cut.skilletAt); if (cut.skilletQ) P.skillet.quaternion.copy(cut.skilletQ); }   // knocked back: out of the chain
    turn(parts.lever, leverSwing[0], ph.lever);
    // the spark runs down the cable, and dies where the power was cut
    const running = t > T.strip && t < T.breaker && !(off && t >= cut.breaker);
    const reached = !breakerCut && t >= T.breaker;   // the surge reached the steam valve and blew it open
    sparkHead.visible = running; sparkLight.intensity = running ? 2.4 + Math.sin(t * 60) * 0.8 : 0;
    if (running) { cable.getPoint(sparkU(t), sparkHead.position); sparkLight.position.copy(sparkHead.position); sparkHead.scale.setScalar(0.8 + 0.4 * Math.abs(Math.sin(t * 47))); }
    cableMesh.material.emissiveIntensity = running ? 0.25 + 0.15 * Math.sin(t * 33) : 0;
    // steam: the skillet knocks the lever open, or the surge blows the valve
    const steamAt = !leverCut ? T.lever : reached ? T.breaker : null;
    const steaming = steamAt !== null && t > steamAt;
    const sa = steam.geometry.attributes.position;
    steam.material.opacity = steaming ? 0.16 * span(t, steamAt, steamAt + 0.3) : 0;
    if (steaming) for (let i = 0; i < sa.count; i++) {
      const u = (rnd(i, 1) + (t - steamAt) * (0.9 + rnd(i, 2) * 0.5)) % 1, reach = Math.min(1, (t - steamAt) / 0.9);
      tmp.lerpVectors(steamFrom, pegAt, u * reach);
      const w = 0.03 + u * 0.16;
      sa.setXYZ(i, tmp.x + (rnd(i, 3) - 0.5) * w, tmp.y + (rnd(i, 4) - 0.5) * w * 0.5, tmp.z + (rnd(i, 5) - 0.5) * w);
    }
    sa.needsUpdate = true;
    // sparks: a burst at the strip, then a shower riding the spark down the cable
    const sp = sparks.geometry.attributes.position;
    const atStrip = t > T.strip && t < T.strip + 0.35;
    sparks.material.opacity = atStrip || running ? 1 : 0;
    if (atStrip || running) for (let i = 0; i < sp.count; i++) {
      const born = Math.floor(t * 14 + rnd(i, 6) * 3), age = (t * 14 + rnd(i, 6) * 3) - born, src = atStrip ? stripAt : sparkHead.position;
      sp.setXYZ(i, src.x + (rnd(i, born) - 0.5) * 0.3 * age, src.y + 0.02 + rnd(i, born + 1) * 0.2 * age - age * age * 0.18, src.z + (rnd(i, born + 2) - 0.5) * 0.3 * age);
    }
    sp.needsUpdate = true;
    if (!off) turn(parts.breaker_handle, breakerSwing[0], ph.breaker);
    // the beam shakes once the valve blows, the peg goes, the rack comes down
    const shaking = reached && t < T.freeze ? 1 : 0;
    if (shaking && !reduced.matches) { parts.peg.position.x += Math.sin(t * 90) * 0.004; if (!(falls && t > T.peg + 0.24)) rackPivot.rotateOnAxis(fall[0] ? AX.z : AX.x, Math.sin(t * 70) * 0.012); }
    if (!falls && t > T.lever) rackPivot.rotateOnAxis(fall[0] ? AX.z : AX.x, Math.sin(t * 6) * 0.01 * Math.max(0, 1 - (t - T.lever)));
    key.intensity = keyPower * dip * power * (shaking ? 0.8 + 0.2 * Math.sin(t * 50) : 1);
    return { falls, shake: shaking };
  }

  const mat = new THREE.Mesh(new THREE.BoxGeometry(isl.d > isl.w ? 0.64 : 1.17, 0.012, isl.d > isl.w ? 1.17 : 0.64), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.85, envMapIntensity: 0.2 }));
  mat.position.set(s.mat[0], 0.014, s.mat[2]); mat.renderOrder = 3; room.group.add(mat);

  // sounds fire once, when the chain clock crosses their moment
  const CUES = [[0.02, 'drop'], [T.strip, 'spark'], [T.surge, 'surge'], [T.toaster, 'toaster'], [T.skillet - 0.12, 'pans'], [T.skillet, 'slide']];
  function cues(t0, t1, cut) {
    if (cut.root) { if (t0 < T.strip && t1 >= T.strip) sound.play('drop'); return; }   // plink, onto the board
    for (const [at, name] of CUES) if (t0 < at && t1 >= at && !(cut.skilletAt && (name === 'pans' || name === 'slide'))) sound.play(name);   // a skillet already moved off its line makes no noise
    const leverCut = cut.lever !== null && cut.lever <= T.lever, breakerCut = cut.breaker !== null && cut.breaker <= T.breaker;
    if (t0 < T.lever && t1 >= T.lever && !leverCut) { sound.play('bang'); sound.play('steam'); }
    if (t0 < T.breaker && t1 >= T.breaker && !breakerCut) { sound.play('bang'); if (leverCut) sound.play('steam'); }   // the spark blows the valve
    if (t0 < T.peg && t1 >= T.peg && !(leverCut && breakerCut)) sound.play('peg');
    if (t0 < T.peg + 0.5 && t1 >= T.peg + 0.5 && !(leverCut && breakerCut)) sound.play('crash');   // the rack and its pans land
  }

  // ------------------------------------------------------------ the breaker on the wall by the door
  // Once the night runs, the one thing to do is cut the power before the spark reaches the steam valve.
  const breakerInReach = () => {
    const dx = breakerAt.x - player.pos.x, dz = breakerAt.z - player.pos.z;
    if (Math.hypot(dx, dz) > 1.2) return false;
    let d = Math.atan2(dx, dz) - player.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) <= Math.PI / 2.2;
  };
  function cutPower(t) {
    st.cut.breaker = t; say('power off'); sound.play('switch'); player.play('reach', { once: true });
    if (t < T.strip) { st.root = true; st.cut.root = true; st.powerFirst = true; }   // a dead strip: the drop does nothing
  }

  // ------------------------------------------------------------ carrying the board and the skillet
  // E picks up what the crosshair is on, within reach, and E sets it down again. In hand, it follows the crosshair across
  // the counter: never off the edge, never out of reach, never through the other thing. Where it is set down is what the
  // chain sees: the board over the power strip, and the skillet moved clear of the steam lever's path.
  keep(P.metal_jug); keep(P.board); keep(P.glass);
  const REACH = 1.6, HOLD_UP = 0.12, GRIP = 14;   // metres to the thing; how high it is carried over the counter; how fast it follows
  const FAR = 3.4;   // metres a click reaches: a few steps further than E, for the board, the skillet, Grace and the breaker
  const grip = {};   // what can be carried: the cutting board (drip) and the skillet (skillet)
  for (const [id, what, obj] of [['drip', 'cutting board', P.board], ['skillet', 'skillet', P.skillet]]) {
    if (!obj) continue;
    const bb = new THREE.Box3().setFromObject(obj), c = bb.getCenter(new THREE.Vector3());
    grip[id] = { id, what, obj, want: null,
      off: { x: c.x - obj.position.x, z: c.z - obj.position.z },              // from its origin to the middle of it
      half: { x: (bb.max.x - bb.min.x) / 2, z: (bb.max.z - bb.min.z) / 2 },   // half its size across the counter
      below: obj.position.y - bb.min.y };                                      // from its origin down to its bottom
  }
  const glassOff = P.glass && P.board ? P.glass.position.clone().sub(P.board.position) : null;   // the glass stands on the board and rides with it
  const stripTop = P.power_strip ? new THREE.Box3().setFromObject(P.power_strip).max.y : isl.top + 0.035;
  const cc = new THREE.Vector3(), oc = new THREE.Vector3(), aimAt = new THREE.Vector3();
  const centreOf = (g, out) => out.set(g.obj.position.x + g.off.x, 0, g.obj.position.z + g.off.z);
  // the distance from a point to the line between a and b, across the counter
  function segDist(p, a, b) {
    const vx = b.x - a.x, vz = b.z - a.z, L = vx * vx + vz * vz || 1;
    const k = clamp01(((p.x - a.x) * vx + (p.z - a.z) * vz) / L);
    return Math.hypot(p.x - (a.x + vx * k), p.z - (a.z + vz * k));
  }
  // the drop lands on the board when the strip's point is under it
  const coversStrip = (g) => { const c = centreOf(g, cc); return Math.abs(stripAt.x - c.x) <= g.half.x - 0.01 && Math.abs(stripAt.z - c.z) <= g.half.z - 0.01; };
  // the skillet is clear when its middle is off the lever's path and off the tray's
  const skilletClear = (g) => { const c = centreOf(g, cc); return segDist(c, skilletFrom, skilletTo) > 0.3 && segDist(c, trayFrom, trayTo) > 0.3; };
  // the point on the counter the crosshair is on, at the height things are carried; null when the view is level or up
  function counterAt(out) {
    camera.getWorldDirection(tmp2);
    if (tmp2.y > -0.02) return null;
    const k = (isl.top + HOLD_UP - camera.position.y) / tmp2.y;
    if (!(k > 0 && k < 8)) return null;
    return out.copy(camera.position).addScaledVector(tmp2, k);
  }
  // keep a thing on the counter: inside its edges, in reach of you, and not on top of the other thing
  function fitOnCounter(g, x, z) {
    const h = g.half;
    const dx = x - player.pos.x, dz = z - player.pos.z, d = Math.hypot(dx, dz);
    const R = g.reach || REACH;   // a thing clicked from further off stays that far in reach while it is carried
    if (d > R) { x = player.pos.x + (dx * R) / d; z = player.pos.z + (dz * R) / d; }
    x = Math.min(isl.x + isl.w / 2 - h.x - 0.02, Math.max(isl.x - isl.w / 2 + h.x + 0.02, x));
    z = Math.min(isl.z + isl.d / 2 - h.z - 0.02, Math.max(isl.z - isl.d / 2 + h.z + 0.02, z));
    const other = grip[g.id === 'drip' ? 'skillet' : 'drip'];
    if (other && other.obj) {
      centreOf(other, oc);
      const ox = x - oc.x, oz = z - oc.z, dd = Math.hypot(ox, oz), need = Math.hypot(h.x, h.z) + Math.hypot(other.half.x, other.half.z) + 0.02;
      if (dd < need) { x = oc.x + (dd > 1e-4 ? (ox / dd) * need : need); z = oc.z + (dd > 1e-4 ? (oz / dd) * need : 0); }
    }
    return { x, z };
  }
  // the thing the crosshair is on, within reach (E's reach, or a click's: FAR): its badge lights from E's distance
  function grabbable(reach = REACH) {
    if (st.phase !== 'read' || st.chat || st.hold) return null;
    camera.getWorldDirection(tmp2);
    let best = null, bestA = 0.22;
    for (const [id, g] of Object.entries(grip)) {
      centreOf(g, cc); cc.y = isl.top + 0.05;
      if (Math.hypot(cc.x - player.pos.x, cc.z - player.pos.z) > reach) continue;
      const a = Math.acos(Math.min(1, aimAt.copy(cc).sub(camera.position).normalize().dot(tmp2)));
      if (a < bestA) { bestA = a; best = id; }
    }
    return best;
  }
  function pickUp(id) {
    const g = grip[id];
    centreOf(g, cc); g.reach = Math.max(REACH, Math.hypot(cc.x - player.pos.x, cc.z - player.pos.z) + 0.25);
    st.hold = id; g.want = { x: g.obj.position.x, z: g.obj.position.z };
    say('pick ' + id); sound.play('box', 0.5); st.said = null;
  }
  // E again: the thing is set down where it is, and the chain checks where it went
  function putDown() {
    const id = st.hold; if (!id) return;
    const g = grip[id];
    st.hold = null; g.want = null; g.reach = 0;
    g.obj.position.y = (coversStrip(g) ? stripTop : isl.top) + g.below + 0.002;
    if (id === 'drip' && glassOff && P.glass) P.glass.position.copy(g.obj.position).add(glassOff);
    say('put down ' + id); sound.play('box', 0.35);
    checkFix(id);
  }
  // what the chain sees: the board over the strip fixes the drop; the skillet clear of the lever fixes the lever
  function checkFix(id) {
    const g = grip[id];
    const now = id === 'drip' ? coversStrip(g) : skilletClear(g);
    if (now && !st.fixed[id]) done(id);
    else if (!now && st.fixed[id]) { st.fixed[id] = false; drawPanel(); say('unfix ' + id); st.said = null; }
  }
  // in hand, a thing follows the crosshair across the counter; the glass rides with the board
  function stepHeld(dt) {
    const id = st.hold; if (!id) return;
    if (st.phase !== 'read' || st.chat) { putDown(); return; }
    const g = grip[id];
    const spot = counterAt(aimAt);
    if (spot) { const f = fitOnCounter(g, spot.x, spot.z); g.want = { x: f.x - g.off.x, z: f.z - g.off.z }; }
    const w = g.want; if (!w) return;
    const k = Math.min(1, dt * GRIP);
    g.obj.position.x += (w.x - g.obj.position.x) * k;
    g.obj.position.z += (w.z - g.obj.position.z) * k;
    g.obj.position.y += (isl.top + HOLD_UP + g.below - g.obj.position.y) * k;
    if (id === 'drip' && glassOff && P.glass) P.glass.position.copy(g.obj.position).add(glassOff);
  }
  // no menu on a right click in the planning time
  renderer.domElement.addEventListener('contextmenu', (e) => { if (st.phase === 'read') e.preventDefault(); });
  // ------------------------------------------------------------ E badges over everything you can use
  const marks = makeMarks(scene, camera);
  const planning = () => st.phase === 'read' && !st.chat;
  // each badge shows from a click's distance (FAR) and lights at E's. The board and the skillet have to be looked at,
  // for the key and for a click alike (far): what is carried follows the crosshair from the moment it is picked up.
  marks.add('board', { at: () => (P.board ? P.board.getWorldPosition(tmp3) : stripAt), lift: 0.16, range: FAR, when: () => planning() && !!P.board && st.hold !== 'drip', near: () => grabbable() === 'drip', far: () => grabbable(FAR) === 'drip' });
  marks.add('skillet', { at: () => P.skillet.getWorldPosition(tmp3), lift: 0.22, range: FAR, when: () => planning() && st.hold !== 'skillet', near: () => grabbable() === 'skillet', far: () => grabbable(FAR) === 'skillet' });
  marks.add('grace', { at: () => grace.pos, lift: 2.05, range: FAR, when: () => planning() && !st.fixed.grace, near: () => nearGrace() });
  marks.add('breaker', { at: breakerAt, lift: 0.22, range: FAR, when: () => st.phase === 'live' && st.cut.breaker === null && !st.root && st.t < T.breaker, near: breakerInReach });
  // the badge a click is on, when that thing is out of E's reach (in reach, the click is simply E)
  const clicked = (input) => { const id = input.hit('Mouse') ? marks.aimed(input.aim) : null; return id && !marks.isLit(id) ? id : null; };
  const graceAway = [room.data.door ? room.data.door.pos[0] : 3.2, 0, (room.data.door ? room.data.door.pos[2] : 4) - 0.6];

  // ------------------------------------------------------------ getting about: round the island, never through it
  const pad = 0.4, ix0 = isl.x - isl.w / 2 - pad, ix1 = isl.x + isl.w / 2 + pad, iz0 = isl.z - isl.d / 2 - pad, iz1 = isl.z + isl.d / 2 + pad;
  const corners = [[ix0, iz0], [ix1, iz0], [ix1, iz1], [ix0, iz1]];
  const crosses = (a, b) => {   // does the walk from a to b cut through the island?
    for (let i = 1; i < 12; i++) { const k = i / 12, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; if (x > ix0 + 0.05 && x < ix1 - 0.05 && z > iz0 + 0.05 && z < iz1 - 0.05) return true; }
    return false;
  };
  await initNav();
  const nav = makeNav(room.data);
  function route(a, b) {
    const found = nav && nav.path(a, b);   // Recast finds the way; the corner rule below is only a fallback
    if (found) return found;
    if (!crosses(a, b)) return [b];
    let best = null;
    const len = (p) => p.reduce((sum, q, i) => sum + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
    for (const c of corners) {
      if (!crosses(a, c) && !crosses(c, b)) { const p = [a, c, b]; if (!best || len(p) < len(best)) best = p; }
      for (const d of corners) if (c !== d && !crosses(a, c) && !crosses(c, d) && !crosses(d, b)) { const p = [a, c, d, b]; if (!best || len(p) < len(best)) best = p; }
    }
    return best ? best.slice(1) : [b];
  }
  // the partner can still be walked somewhere (send), but has no job in the chain: they stay by you and keep talking
  const errand = { path: [] };
  function send(actor, to) { errand.path = route([actor.pos.x, actor.pos.z], [to[0], to[2]]); }
  function stepPartner(dt) {
    if (partner.busy) { partner.walk(0, 0, dt); return; }
    const next = errand.path[0];
    if (!next) { partner.walk(0, 0, dt); return; }
    const dx = next[0] - partner.pos.x, dz = next[1] - partner.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.1) { errand.path.shift(); return; }
    // ease up on the way into the last spot, so they stop on it instead of running past
    partner.walk(dx / d, dz / d, dt, { cap: errand.path.length === 1 ? Math.max(0.35, d * 2.4) : Infinity });
  }

  // Grace's round: fourteen seconds, ending with four at the mat. The chain starts when she is twelve seconds in.
  const G = [[0, s.mat[0], s.mat[2]], [4, s.mat[0], s.mat[2]]];
  {   // the walk: ten seconds round the points the room gives, back to the mat
    const stops = [s.mat, ...(s.round || [[ix1 + 0.2, 0, iz1 + 0.3], [3.7, 0, 0.2], [3.3, 0, 2.6], [2.6, 0, 2.7]]).filter((p) => Math.hypot(p[0] - s.mat[0], p[2] - s.mat[2]) > 0.3), s.mat];
    let total = 0; const d = [0];
    for (let i = 1; i < stops.length; i++) { total += Math.hypot(stops[i][0] - stops[i - 1][0], stops[i][2] - stops[i - 1][2]); d.push(total); }
    for (let i = 1; i < stops.length; i++) G.push([4 + 10 * d[i] / total, stops[i][0], stops[i][2]]);
  }
  const counter = () => (isl.d > isl.w ? [isl.x, grace.pos.z] : [grace.pos.x, isl.z]);   // the point on the island she faces
  function gracePos(u, out) {
    u = ((u % 14) + 14) % 14;
    for (let i = 1; i < G.length; i++) if (u <= G[i][0]) { const a = G[i - 1], b = G[i], k = (u - a[0]) / (b[0] - a[0] || 1); out.set(a[1] + (b[1] - a[1]) * k, 0, a[2] + (b[2] - a[2]) * k); return out; }
    return out.set(G[0][1], 0, G[0][2]);
  }
  let graceU = 0, graceWant = 0;
  function stepGrace(dt, live) {
    if (st.chat) { grace.busy = false; grace.glide(grace.pos.x, grace.pos.z, dt); grace.face(player.pos.x, player.pos.z, dt); return; }   // she stops to listen
    if (st.fixed.grace) {   // she was asked to check the door: round the island, at a walk
      grace.busy = false;
      const next = st.gracePath[0];
      if (!next) { grace.glide(grace.pos.x, grace.pos.z, dt); grace.face(graceAway[0], graceAway[2] + 3, dt); return; }
      const dx = next[0] - grace.pos.x, dz = next[1] - grace.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { st.gracePath.shift(); return; }
      const k = Math.min(1, (1.1 * dt) / d); grace.glide(grace.pos.x + dx * k, grace.pos.z + dz * k, dt);
      return;
    }
    graceWant += dt;
    gracePos(graceU + 0.25, tmp);
    const blocked = !live && [player, partner].some((a) => Math.hypot(a.pos.x - tmp.x, a.pos.z - tmp.z) < 0.62 && Math.hypot(a.pos.x - grace.pos.x, a.pos.z - grace.pos.z) < 0.9);
    if (!blocked) graceU = Math.min(graceWant, graceU + dt * (graceU < graceWant - 0.05 ? 1.7 : 1));
    if (live) graceU = graceWant;
    gracePos(graceU, tmp);
    grace.glide(tmp.x, tmp.z, dt);
    const u = ((graceU % 14) + 14) % 14;
    const wiping = u < 4 && grace.moving < 0.2;
    if (wiping) {   // at the mat she faces the counter and wipes it down
      grace.face(counter()[0], counter()[1], dt);
      if (!grace.busy) { grace.busy = true; grace.play('reach'); if (grace.current) grace.current.timeScale = 0.45; }
    } else if (grace.busy) grace.busy = false;
  }

  // ------------------------------------------------------------ state
  const st = { phase: 'off', t: 0, cut: { lever: null, breaker: null }, said: null,
    paused: false, result: null, log: [], fixed: {}, paid: {}, mini: null, root: false, hold: null, powerFirst: false, chat: null, graceSaved: false, ideaDone: false, gracePath: [], talkI: 0, intro: false, savedPaid: false };
  const talk = makeTalk(camera);
  talk.show(false);
  // the list of small beginnings, top right, under the coins
  const panel = document.createElement('div'); panel.id = 'beginnings'; panel.hidden = true;
  panel.innerHTML = '<h3>Small beginnings</h3><ul></ul><p>One small thing started this. One small thing can stop it. Each is +20 coins.</p>';
  // the answers when you talk to Grace
  const chatBox = document.createElement('div'); chatBox.id = 'choice'; chatBox.hidden = true; document.body.appendChild(chatBox);
  document.body.appendChild(panel);
  function drawPanel() {
    const row = (kind, name, done, coinsText) => {
      const li = document.createElement('li'); li.className = done ? 'done' : '';
      const k = document.createElement('em'); k.textContent = kind; li.append(k, name);
      const sm = document.createElement('small'); sm.textContent = coinsText; li.append(sm); return li;
    };
    panel.querySelector('ul').replaceChildren(...Object.entries(FIXES).map(([id, f]) => row(f.kind, f.name, st.fixed[id], '+20')),
      row('An idea', 'Cut the power at the breaker before the spark reaches the valve', st.ideaDone, '+50'));
  }
  const exposure = renderer.toneMappingExposure;
  const say = (e) => { st.log.push([+(st.t.toFixed(3)), st.phase, e]); };

  function resetWorld() {
    st.cut = { lever: null, breaker: null }; st.result = null; st.powerFirst = false;
    st.rewind = false; if (st.failing) { st.failing = null; failure.cancel(); }
    st.fixed = {}; st.root = false; st.graceSaved = false; st.gracePath = []; closeChat(); st.hold = null; reset(P.metal_jug); reset(P.board); reset(P.skillet); reset(P.glass); drawPanel();
    pose(0, st.cut); room.beadBusy = false; P.bead.visible = true; P.bead.position.fromArray(room.data.bead);
    if (play.loose) play.loose.reset();   // the crate and stool you knocked over stand where they were
    for (const a of [player, partner, grace]) { a.busy = false; a.locked = false; }
    hud.result(null); hud.card(null);
  }
  function place() {
    player.teleport(s.start_a[0], s.start_a[2], Math.PI); partner.teleport(s.start_b[0], s.start_b[2], Math.PI);
    grace.teleport(s.mat[0], s.mat[2], Math.PI); errand.path = [];
    play.follow.yaw = Math.atan2(isl.x - s.start_a[0], isl.z - s.start_a[2]); play.follow.pitch = -0.08;
  }
  function enter(phase) {
    st.phase = phase; st.t = 0; say('enter'); st.said = null; hud.tip('', 0.01);
    if (phase === 'card') { resetWorld(); place(); graceU = graceWant = 0; hud.card(TEXT.card1, TEXT.card2); hud.clock(''); play.cinema = cameras.hero; }
    marks.show(phase === 'card' || phase === 'read' || phase === 'live');
    letterbox.set('scene', ['card', 'saved', 'miss', 'done'].includes(phase), 'game');   // 2.39 bars for the title, win and miss cards   // the badges fade out when the night ends
    if (phase === 'read') {
      resetWorld(); place(); graceU = graceWant = 0; play.cinema = null; play.input.release(); sound.bed('hum', true);
      if (!st.intro) { st.intro = true; hud.keys(TEXT.keys, 10); talk.say(SAY.intro(player, partner), { interrupt: true }); }
    }
    if (phase === 'live') {
      hud.clock(''); graceU = graceWant = 12;
      // what was fixed in the planning time is out of the chain from the start
      closeChat(); putDown();   // a thing still in hand is set down where it is
      if (st.fixed.drip) { st.root = true; st.cut.root = true; }
      if (st.fixed.skillet) { st.cut.skilletAt = P.skillet.position.clone(); st.cut.skilletQ = P.skillet.quaternion.clone(); }
      for (const [id, f] of Object.entries(FIXES)) if (f.stops && st.fixed[id]) st.cut[f.stops] = 0;
    }
    if (phase === 'saved') {
      sound.play('saved');
      const pay = !st.savedPaid, plus = pay ? ' +50 coins.' : '';
      if (st.powerFirst) hud.result(TEXT.powerSaved, TEXT.powerSmall + plus);
      else if (st.root) hud.result(TEXT.rootSaved, TEXT.rootSmall + plus);
      else if (st.graceSaved) hud.result(TEXT.graceSaved, TEXT.graceSmall + plus);
      else hud.result(TEXT.saved, (st.cut.breaker !== null ? `Power cut with ${(T.breaker - st.cut.breaker).toFixed(1)} s to spare.` : 'Nothing in the chain could reach her.') + plus);
      if (pay) { st.savedPaid = true; coins.add(50, 'Grace saved'); }
      if (!st.root && !st.graceSaved) { st.ideaDone = true; drawPanel(); }
      talk.say((st.root ? SAY.savedRoot : st.graceSaved ? SAY.savedGrace : SAY.saved)(player, partner, grace), { interrupt: true });
    }
    if (phase === 'miss') {
      // the failure screen plays the freeze sound; the room stays frozen until that screen has closed, paused or not
      talk.say(SAY.miss(player, partner), { interrupt: true }); play.frozen = true;
      const f = st.failing = {};
      kitchenFailure(st).then(() => { if (st.failing !== f) return; st.failing = null; if (st.phase === 'miss') { play.frozen = st.paused; hud.result(st.result || TEXT.lost, TEXT.lostSmall); } });
    }
    if (phase === 'done') {
      hud.result(null); hud.tip(TEXT.next, 6);
      // the win: at once, a full-screen "You've made it" card with who was saved and the gym as the next level
      // (src/story/handoff.js). The gym opens by itself after a few seconds; Enter goes on now.
      const tok = st.doneTok = {};
      st.inVision = false;
      st.handOff = handOff({ next: { n: 3, name: 'the gym' }, saved: WHO.won, isPaused: () => st.paused,
        go: () => { if (st.doneTok === tok && st.phase === 'done' && !st.leaving) { st.leaving = true; location.assign(NEXT_ROOM); } } });
    }
  }

  // why the night got through: the first link left running
  function outcome() {
    if (!st.fixed.drip) return 'The drop landed on the power strip. Nobody put the board over it.';
    if (!st.fixed.skillet) return 'The skillet slid into the steam lever.';
    if (!st.fixed.grace) return 'Grace was still under the rack when it came down.';
    if (st.cut.breaker === null) return 'Nobody cut the power. The spark reached the steam valve.';
    return `The power went off ${(st.cut.breaker - T.breaker).toFixed(1)} s too late.`;
  }

  // one fixed step of the mission
  function step(dt) {
    const input = play.input;
    if (st.phase === 'off' || st.paused) return;
    st.t += dt;
    for (const a of [player, partner]) if (a.locked && st.phase !== 'live') { a.locked = false; a.busy = false; }
    if (st.phase === 'card') {
      pose(0, { lever: null, breaker: null });   // just the title card: the premonition is now the film before it
      grace.glide(s.mat[0], s.mat[2], dt); grace.face(counter()[0], counter()[1], dt);
      player.locked = true;
      if (st.t >= T.card || input.hit('Space') || input.hit('Enter')) { player.locked = false; enter('read'); }
      return;
    }
    if (st.phase === 'read') {
      stepGrace(dt, false); stepPartner(dt); stepHeld(dt);
      hud.clock((T.read - st.t).toFixed(1));
      if (input.hit('KeyR')) { enter('read'); return; }
      if (input.hit('KeyE')) interact(clicked(input));
      if (st.chat) { for (const [i, code] of ['Digit1', 'Digit2', 'Digit3'].entries()) if (input.hit(code)) answer(i); if (Math.hypot(player.pos.x - grace.pos.x, player.pos.z - grace.pos.z) > FAR + 0.8) closeChat(); }
      // T lets the night run early only once every task is done; until then it names what is left.
      // The planning time running out starts the night with whatever is left, as before.
      if (input.hit('KeyT')) {
        const todo = Object.entries(FIXES).filter(([id]) => !st.fixed[id]).map(([, f]) => f.short);
        if (todo.length) { hud.keys(`Not yet. Still to do: ${todo.join(', ')}.`, 4); sound.play('locked', 0.3); }
        else enter('live');
      } else if (st.t >= T.read) enter('live');
      return;
    }
    if (st.phase === 'live') {
      const t = st.t;
      stepGrace(dt, true); stepPartner(dt);
      // E at the breaker cuts the power; a click on its badge does it from a few steps away
      if (input.hit('KeyE') && !player.locked && st.cut.breaker === null && !st.root) {
        if (breakerInReach()) cutPower(t);
        else if (clicked(input) === 'breaker') { player.face(breakerAt.x, breakerAt.z, 1); cutPower(t); }
      }
      cues(t - dt, t, st.cut);
      const { falls } = pose(t, st.cut);
      // the chapter ends only when every task in the panel is done (the board, the skillet and Grace); until then the chain runs on to a miss
      const every = Object.keys(FIXES).every((id) => st.fixed[id]);
      if (every && st.root && t >= T.strip + 1.4) { enter('saved'); return; }
      if (every && t >= T.peg && !falls && st.phase === 'live') { enter('saved'); return; }
      if (every && t >= T.freeze) { st.graceSaved = true; enter('saved'); return; }   // it fell, on nobody
      if (t >= T.freeze) { st.result = outcome(); enter('miss'); }   // every miss restarts the level: there is no limit on tries
      return;
    }
    if (st.phase === 'saved') { stepGrace(dt, true); stepPartner(dt); if (st.root) pose(T.strip + 2, st.cut); else pose(T.peg + st.t, st.cut); if (st.t >= 3) enter('done'); return; }
    if (st.phase === 'miss') {
      player.locked = true;
      if (st.rewind) {   // the room runs backwards
        st.rewindT -= dt * (T.freeze / (reduced.matches ? 0.001 : 0.5));
        pose(Math.max(0, st.rewindT), { lever: null, breaker: null });
        if (st.rewindT <= 0) { st.rewind = false; player.locked = false; enter('read'); }
      } else if (input.hit('KeyR')) { st.rewind = true; st.rewindT = T.freeze; hud.result(null); sound.play('rewind'); }
      return;
    }
    if (st.phase === 'done') {
      stepGrace(dt, true); stepPartner(dt);
    }
  }
  st.rewind = false;

  const nearGrace = () => Math.hypot(player.pos.x - grace.pos.x, player.pos.z - grace.pos.z) < 1.6;
  // E in the planning time: pick up or put down the board or the skillet, or talk to Grace
  // how far a point is from the middle of the view, in radians: E goes to whichever of Grace and a thing is nearer it
  function offAim(p) {
    camera.getWorldDirection(tmp2);
    return Math.acos(Math.min(1, tmp3.copy(p).sub(camera.position).normalize().dot(tmp2)));
  }
  // far: the badge a click landed on, out of E's reach ('board', 'skillet' or 'grace'): the click does E's job from there
  function interact(far = null) {
    if (st.phase !== 'read' || st.chat) return;
    if (st.hold) { putDown(); return; }
    if (far === 'grace') { player.face(grace.pos.x, grace.pos.z, 1); openChat(); return; }
    if (far === 'board' && grip.drip) { pickUp('drip'); return; }
    if (far === 'skillet' && grip.skillet) { pickUp('skillet'); return; }
    const id = grabbable();
    if (nearGrace()) {
      const face = grace.pos.clone(); face.y += 1.1;   // her chest, not her feet
      const thing = id && centreOf(grip[id], new THREE.Vector3()).setY(isl.top + 0.05);   // the thing's top, as grabbable() aims at it
      if (!thing || offAim(face) <= offAim(thing)) { openChat(); return; }
    }
    if (id) pickUp(id);
  }
  function done(id) {
    st.fixed[id] = true; drawPanel(); say('fixed ' + id); st.said = null;
    if (!st.paid[id]) { st.paid[id] = true; coins.add(20, FIXES[id].short); }
    talk.say(SAY[id](player, partner), { interrupt: false });
  }
  function openChat() {
    if (st.fixed.grace) { talk.say([[grace, GRACE.after]], { interrupt: true }); return; }
    const open = GRACE.open[st.talkI % GRACE.open.length]; st.talkI += 1;
    const bad = GRACE.bad.slice().sort(() => Math.random() - 0.5).slice(0, 2);
    const options = [[...GRACE.good, true], ...bad.map((b) => [...b, false])].sort(() => Math.random() - 0.5);
    st.chat = { options };
    talk.say([[grace, open, { secs: 30 }]], { interrupt: true });
    chatBox.replaceChildren(...options.map(([line], i) => { const p = document.createElement('p'); const k = document.createElement('kbd'); k.textContent = String(i + 1); p.append(k, line); return p; }));
    chatBox.hidden = false; player.locked = true;
  }
  function closeChat() { if (!st.chat) return; st.chat = null; chatBox.hidden = true; player.locked = false; }
  function answer(i) {
    const o = st.chat && st.chat.options[i];
    if (!o) return;
    const [line, reply, good] = o;
    closeChat();
    talk.say([[player, line], [grace, reply]], { interrupt: true });
    if (good) {
      st.gracePath = route([grace.pos.x, grace.pos.z], [graceAway[0], graceAway[2]]);
      done('grace');
    }
  }

  // What to tell the player now. One instruction at a time: the next one appears when this one is done.
  function guide(live) {
    if (!live) {
      if (st.chat) return 'Press 1, 2 or 3 to answer Grace.';
      if (st.hold) return TEXT.hold(grip[st.hold].what);
      const id = grabbable();
      if (id) return TEXT.pick(grip[id].what);
      if (nearGrace() && !st.fixed.grace) return TEXT.talk;
      // out of E's reach but looked at: a click does it from here. Not in the first seconds, so the task is read
      // first; and Grace only when she is the one looked at (her badge alone would say it whenever she is in view)
      const far = st.t > 5 ? marks.aimed() : null;
      if (far && !marks.isLit(far)) {
        if (far === 'grace') { aimAt.copy(grace.pos); aimAt.y += 1.2; if (offAim(aimAt) < 0.2) return TEXT.talkFar; }
        else { const fid = far === 'board' ? 'drip' : far; if (grip[fid]) return TEXT.pickFar(grip[fid].what); }
      }
      // one instruction at a time: the next task still to do. T is asked for only once all three are done.
      if (!st.fixed.drip && st.t < 30) return TEXT.planDrip;
      if (!st.fixed.skillet && (st.fixed.drip || st.t < 60)) return TEXT.planSkillet;
      if (!st.fixed.grace) return TEXT.planGrace;
      if (!st.fixed.drip) return TEXT.planDrip;
      return TEXT.planBreaker;
    }
    if (st.root) return TEXT.noneLive;
    if (st.cut.breaker !== null) return st.fixed.skillet || st.fixed.grace ? TEXT.noneLive : TEXT.powerOff;
    if (st.t > T.breaker) return '';
    return breakerInReach() ? TEXT.cutNow : marks.aimed() === 'breaker' ? TEXT.cutFar : TEXT.runBreaker;
  }

  // once a frame: what only needs to look right
  function frame(dt, time) {
    hud.tick(dt, tmp);
    marks.update(dt, player.pos);
    if (!st.paused && !st.mini) talk.tick(dt);
    const read = st.phase === 'read', live = st.phase === 'live';
    const g = read || live ? guide(live) : null;
    if (g !== null && g !== st.said) { st.said = g; hud.tip(g, g ? 1e9 : 0.01); if (g) sound.play('send'); }
    if (live && st.t > T.breaker && st.cut.breaker === null && !st.root && !reduced.matches) { camera.position.x += Math.sin(time * 80) * 0.004; camera.position.y += Math.cos(time * 95) * 0.004; }
  }

  const mission = {
    st, T, hud, pose, player, partner, grace, send, chain, talk, interact, answer, grabbable, pickUp, putDown, cutPower, marks,
    start() {
      // the lead picked on the home screen plays; the other one is the partner
      let lead = player.id;
      try { lead = JSON.parse(localStorage.getItem('bat.lead') || 'null') || lead; } catch { /* keep */ }
      if (lead !== player.id && lead === partner.id) player.swapLook(partner);
      for (const a of [player, partner, grace]) a.root.visible = true; sound.unlock(); sound.bed('hum', true); st.paused = false; play.frozen = false; hud.show(true);
      st.intro = false; talk.show(true); coins.show(true); enter('card'); },
    stop() { marks.show(false); letterbox.release('scene'); closeChat(); hud.clearLabels(); st.doneTok = null; if (st.moveOn) { st.moveOn.cancel(); st.moveOn = null; } if (st.inVision) { st.inVision = false; failure.cancel(); }
      talk.show(false); coins.show(false); panel.hidden = true; for (const a of [player, partner, grace]) a.root.visible = false; sound.quiet(); st.phase = 'off'; hud.show(false); resetWorld(); renderer.toneMappingExposure = exposure; },
    pause(on) { if (st.phase === 'off' || st.paused === on) return; st.paused = on; play.frozen = on || !!st.failing; hud.card(on ? TEXT.paused : null, on ? TEXT.pausedSmall : ''); if (!on && st.phase === 'card') hud.card(TEXT.card1, TEXT.card2); },
    // the chapter ends now, as if every task were done (the controls panel's skip, which costs coins); only while it is live
    finish() {
      if (st.phase !== 'live') return;
      for (const id of Object.keys(FIXES)) st.fixed[id] = true;
      st.root = true; st.cut.root = true; drawPanel();
      st.savedPaid = true;   // a skip is not a rescue: the 50 coins for Grace are not paid
      enter('saved');
    },
    restart() { st.paused = false; if (st.failing) { st.failing = null; failure.cancel(); } play.frozen = false; this.start(); },
    step, frame,
    // for tests: jump the clock
    skipTo(phase, t = 0) { enter(phase); st.t = t; },
  };
  hud.show(false);
  for (const a of [player, partner, grace]) a.root.visible = false;   // nobody stands in the room until a mission starts
  play.hooks.push(step);
  return mission;
}

// The miss: how the thread got through, and the one small thing that was missed first.
// The card before the vision: who the night is about, and from what.
const WHO = {
  won: 'You saved Grace from the falling rack.', wonLine: 'This is what would have happened. You stopped it.',
  lost: 'Grace, under the falling rack.', lostLine: 'This is what would have happened. Go back and stop it.',
};
// what the player did that held, in plain words, from what really happened this round
function savedLinks(st) {
  const out = [];
  if (st.fixed.drip) out.push('You carried the cutting board over the power strip.');
  if (st.fixed.skillet) out.push('You carried the skillet clear of the steam lever, so the lever stayed shut.');
  if (st.fixed.grace) out.push('You talked Grace off the mat.');
  if (st.cut.breaker !== null && st.cut.breaker !== 0) out.push('You cut the power at the breaker.');
  return out;
}
function kitchenFailure(st, vision = null) {
  const missed = !st.fixed.drip ? 'drip' : !st.fixed.skillet ? 'skillet' : st.cut.breaker === null || st.cut.breaker > T.breaker ? 'power' : 'grace';
  const cause = {
    drip: 'Nobody moved the cutting board under the drip. One drop from the cold pipe was all the chain needed.',
    skillet: 'The skillet stayed in line with the steam lever. The tray knocked it, and it threw the lever open.',
    power: 'Nobody cut the power at the breaker. The spark ran down the cable and blew the steam valve open.',
    grace: 'Grace stayed under the rack. Nobody talked her off the mat in time.',
  }[missed];
  const saved = savedLinks(st);
  // over the black, before the film: what held, then the link that got through
  const missedLine = {
    drip: 'The drop hit the power strip.', skillet: 'The skillet slid into the steam lever.',
    power: st.cut.breaker === null ? 'Nobody cut the power. The spark reached the steam valve.' : 'The power went off too late. The spark reached the steam valve.',
    grace: 'Grace was still on the mat.',
  }[missed];
  return failure.show({
    title: 'The thread reached Grace',
    cause,
    who: { top: 'The cafe kitchen', name: WHO.lost, line: WHO.lostLine },
    lines: [...saved, missedLine],
    vision,
    saved: saved.length ? saved : ['Nothing yet. Every link is still there to stop.'],
    steps: [
      { text: 'One drop fell from the cold pipe onto the power strip.' },
      { text: 'A spark jumped, and the toaster jumped.' },
      { text: 'The spark ran down the cable, and the skillet slid toward the steam lever.' },
      { text: 'Steam burst from the valve and hit the peg holding the pot rack.' },
      { text: 'The pot rack came down on Grace.' },
    ],
    sound: 'freeze',
  });
}
