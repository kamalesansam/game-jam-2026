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
import { makeFlick } from '../story/flick.js';
import { makeMarks, markLoose, shoveNearest } from '../engine/interact-mark.js';
import '../story/story.css';

// Mission 1, the cafe kitchen. Spec: docs/specs/mission-1-kitchen.md.
// The chain is real physics (kitchen1-physics.js), simulated from its first frame for each set of cuts, so every pose
// is still a function of the chain clock: the same on every run, and it can run backwards.
export const T = {
  card: 2.5, read: 120, strip: 1.2, toaster: 1.35, skillet: 2.3, lever: 3.6, surge: 1.5, breaker: 3.7, peg: 4.8, freeze: 5.35,
  leverOpen: 2.9, breakerOpen: 3.0, together: 1.0, cutHold: 0.6, partnerDelay: 0.2, reach: 0.9, facing: Math.PI / 3,
};
const TEXT = {
  card1: '11:14 PM. The cafe kitchen.', card2: 'Grace is closing up. She has done this round a thousand times.',
  // one instruction at a time; the next appears when the last is done
  stepSend: 'Look at the breaker box by the door and press Q. Your partner will go to it.',
  stepWalk: (where) => `Now walk to the ${where} and face it.`,
  stepWait: 'Stay here. When the ring pulses, press E.', stepNow: 'Press E when the ring pulses.', stepCut: 'Cut. Hold still.',
  saved: 'Grace never looked up.', early: 'Too soon. The knot slipped.', one: 'One strand cut. The other held.',
  nobody: 'Nobody was at the knots.', again: 'Press R to try again.', lost: 'The thread reached Grace.', lostSmall: 'Press R to start the night again. M goes to the menu.',
  next: 'The thread has not stopped. Follow it. Press M for the menu.', paused: 'Paused', pausedSmall: 'Click to carry on. Press Esc for the menu.',
  stepSmall: 'Small things start disasters, and small things stop them. Find the two sugar cubes on the island, and Grace.',
  oneLeft: (where) => `Only one strand is left. Walk to the ${where} and face it.`,
  noneLeft: 'Both strands are dead. Hold your nerve, or catch the first drop too.', noneLive: 'Hold still. Nothing can fall now.',
  rootDone: 'The board is over the power strip. When the drop falls, it lands on wood.',
  rootSaved: 'Grace never knew.', rootSmall: 'The drop landed on a board. One sugar cube put it there.',
  graceSaved: 'Grace was at the door.', graceSmall: 'The rack came down on an empty mat.',
  keys: 'W A S D to move. Mouse to look. E flicks a sugar cube or talks. Drag the mouse back and let go to flick. 1 2 3 answer. Q sends your partner.',
  pick: (what) => `Press E to flick a sugar cube at the ${what}.`, talk: 'Press E to talk to Grace.',
  flickLost: 'Out of sugar cubes. Press E to try again.',
};
// The small beginnings, in the theme's own words: an object, an action, a character, an idea. Each is one small
// thing the player does in the room, and each changes what the chain can do.
//   drip     an object: one flicked sugar cube topples a line of ever bigger things, and the last, a cutting board,
//            falls flat over the power strip, so the drop lands on wood and the chain never starts
//   skillet  an action: a second line of falling things smashes the skillet off its line to the steam lever (that strand is dead)
//   grace    a character: the right word sends Grace to the door, so even if the rack falls it falls on an empty mat
//   idea     the old plan: send your partner (Q) and cut both strands together (E)
const FIXES = {
  drip: { kind: 'An object', name: 'One sugar cube: cover the power strip', short: 'the board', knot: null },
  skillet: { kind: 'An action', name: 'One sugar cube: knock the skillet away', short: 'the skillet', knot: 'lever' },
  grace: { kind: 'A character', name: 'Talk Grace away from the mat', short: 'Grace', knot: null },
};
const SAY = {
  intro: (p, q) => [[p, 'That vision again. One drop of water, and Grace is under the rack.'], [q, 'One drop. Something that small started all of it.'],
    [p, 'Then something small can stop it. A sugar cube. The skillet. A word to Grace.'], [q, 'Two minutes. Go!']],
  drip: (p, q) => [[p, 'One sugar cube, and the board is over the strip.'], [q, 'No drop on the strip, no spark, no chain.']],
  skillet: (p, q) => [[q, 'The skillet is out of line. Nothing can knock that lever now.']],
  grace: (p, q) => [[q, 'Nice. She is out of the way.']],
  savedRoot: (p, q, g) => [[g, 'Huh. Quiet night for once.'], [q, 'One sugar cube. That is all it took.']],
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

  // Every moving thing, posed for chain time t. cut: which knots have been cut, and when.
  function pose(t, cut) {
    if (cut.root) {   // the jug is under the pipe: the drop falls into it and nothing else moves
      pose(0, { lever: null, breaker: null, skilletAt: cut.skilletAt });
      P.bead.position.copy(beadPath.getPoint(Math.min(1, beadAt(t))));
      P.bead.visible = t < T.strip && P.bead.position.y > isl.top + 0.06;   // it lands on the board over the strip
      return { falls: false, shake: 0 };
    }
    const leverCut = cut.lever !== null && cut.lever <= T.lever, breakerCut = cut.breaker !== null && cut.breaker <= T.breaker;
    const falls = !(leverCut && breakerCut);
    // bead
    const kb = span(t, 0, T.strip);
    room.beadBusy = t > 0;
    P.bead.position.copy(beadPath.getPoint(Math.min(1, beadAt(t)))); P.bead.visible = kb < 1;
    if (t > 0) P.bead.scale.set(1.4, drip && t > T.strip - fallTime ? 2.2 : 1.4 + (drip ? span(t, 0, T.strip - fallTime) * 0.6 : 0), 1.4);
    // spark at the strip, and the lights dip
    const dip = t > T.strip && t < T.strip + 0.3 ? 0.35 + 0.65 * Math.abs(Math.sin((t - T.strip) * 40)) : 1;
    flash.position.copy(stripAt); flash.intensity = t > T.strip && t < T.strip + 0.18 ? 14 * (1 - span(t, T.strip, T.strip + 0.18)) : 0;
    // tray, skillet, peg, rack and pans: Jolt rigid bodies and sprung hinges
    const ph = chain.pose(t, cut);
    if (cut.skilletAt) P.skillet.position.copy(cut.skilletAt);   // moved off the edge: it is not in the chain any more
    // lever and steam
    turn(parts.lever, leverSwing[0], ph.lever);
    const steaming = !leverCut && t > T.lever;
    const sa = steam.geometry.attributes.position;
    steam.material.opacity = steaming ? 0.16 * span(t, T.lever, T.lever + 0.3) : 0;
    if (steaming) for (let i = 0; i < sa.count; i++) {
      const u = (rnd(i, 1) + (t - T.lever) * (0.9 + rnd(i, 2) * 0.5)) % 1, reach = Math.min(1, (t - T.lever) / 0.9);
      tmp.lerpVectors(steamFrom, pegAt, u * reach);
      const w = 0.03 + u * 0.16;
      sa.setXYZ(i, tmp.x + (rnd(i, 3) - 0.5) * w, tmp.y + (rnd(i, 4) - 0.5) * w * 0.5, tmp.z + (rnd(i, 5) - 0.5) * w);
    }
    sa.needsUpdate = true;
    // the surge along the wall: sparks at the strip, then at the breaker box until it lets go
    const sp = sparks.geometry.attributes.position;
    const atStrip = t > T.strip && t < T.strip + 0.35, atBox = t > T.surge && t < T.breaker + 0.25 && !(breakerCut && t > cut.breaker);
    sparks.material.opacity = atStrip || atBox ? 1 : 0;
    if (atStrip || atBox) for (let i = 0; i < sp.count; i++) {
      const born = Math.floor(t * 14 + rnd(i, 6) * 3), age = (t * 14 + rnd(i, 6) * 3) - born, src = atStrip ? stripAt : brkAt;
      const live = atStrip || rnd(born, i) > 0.55;
      sp.setXYZ(i, src.x + (rnd(i, born) - 0.5) * 0.5 * age, src.y + (live ? 0.05 + rnd(i, born + 1) * 0.3 * age - age * age * 0.25 : -9), src.z + (atStrip ? (rnd(i, born + 2) - 0.5) * 0.5 : -rnd(i, born + 2) * 0.45) * age);
    }
    sp.needsUpdate = true;
    // breaker handle: thrown by the lead, or slammed by the surge
    turn(parts.breaker_handle, breakerSwing[0], ph.breaker);
    // the fan surges, the beam shakes, the peg goes, the rack comes down
    const shaking = !breakerCut && t > T.breaker && t < T.freeze ? 1 : 0;
    // the beam hums while the surge runs: a fine shiver over whatever the physics did
    if (shaking && !reduced.matches) { parts.peg.position.x += Math.sin(t * 90) * 0.004; if (!(falls && t > T.peg + 0.24)) rackPivot.rotateOnAxis(fall[0] ? AX.z : AX.x, Math.sin(t * 70) * 0.012); }
    if (!falls && t > T.lever) rackPivot.rotateOnAxis(fall[0] ? AX.z : AX.x, Math.sin(t * 6) * 0.01 * Math.max(0, 1 - (t - T.lever)));
    key.intensity = keyPower * dip * (shaking ? 0.8 + 0.2 * Math.sin(t * 50) : 1);
    return { falls, shake: shaking };
  }

  const mat = new THREE.Mesh(new THREE.BoxGeometry(isl.d > isl.w ? 0.64 : 1.17, 0.012, isl.d > isl.w ? 1.17 : 0.64), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.85, envMapIntensity: 0.2 }));
  mat.position.set(s.mat[0], 0.014, s.mat[2]); mat.renderOrder = 3; room.group.add(mat);

  // sounds fire once, when the chain clock crosses their moment
  const CUES = [[0.02, 'drop'], [T.strip, 'spark'], [T.toaster, 'toaster'], [T.skillet - 0.12, 'pans'], [T.skillet, 'slide'], [T.surge, 'surge']];
  function cues(t0, t1, cut) {
    if (cut.root) { if (t0 < T.strip && t1 >= T.strip) sound.play('drop'); return; }   // plink, into the jug
    for (const [at, name] of CUES) if (t0 < at && t1 >= at && !(cut.skilletAt && (name === 'pans' || name === 'slide'))) sound.play(name);   // a skillet already moved off its line makes no noise
    const leverCut = cut.lever !== null, breakerCut = cut.breaker !== null;
    if (t0 < T.lever && t1 >= T.lever) { sound.play(leverCut ? 'locked' : 'bang'); if (!leverCut) sound.play('steam'); }
    if (t0 < T.peg && t1 >= T.peg && !(leverCut && breakerCut)) sound.play('peg');
    if (t0 < T.peg + 0.5 && t1 >= T.peg + 0.5 && !(leverCut && breakerCut)) sound.play('crash');   // the rack and its pans land
  }

  // ------------------------------------------------------------ rings on the floor: where to stand
  const ring = (at, r = 0.5) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.035, r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.3), transparent: true, opacity: 0.8, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(at[0], 0.02, at[2]); m.visible = false; room.group.add(m); return m;
  };
  const knots = {
    lever: { name: 'Steam lever', where: 'steam lever on the coffee machine', at: leverAt, stand: s.lever_stand, open: T.leverOpen, close: T.lever, ring: ring(s.lever_stand) },
    breaker: { name: 'Breaker switch', where: 'breaker box by the door', at: breakerAt, stand: s.breaker_stand, open: T.breakerOpen, close: T.breaker, ring: ring(s.breaker_stand) },
  };
  const marker = ring([0, 0, 0], 0.32);
  // the two flick chains: one sugar cube topples a line of things, each a third bigger than the last (flick.js)
  keep(P.metal_jug);
  const flick = makeFlick({ play, scene, camera });
  const GROW = 1.3, chainOf = (end, dir, hs, looks, extra = {}) => {
    const S = [0]; for (let i = 1; i < hs.length; i++) S[i] = S[i - 1] + 0.6 * hs[i - 1];
    const L = S[S.length - 1];
    return hs.map((h, i) => ({ at: [end[0] - dir[0] * (L - S[i]), end[1] - dir[1] * (L - S[i])], h, look: looks[i], ...(extra[i] || {}) }));
  };
  const sizes = (n, h0 = 0.08) => Array.from({ length: n }, (_, i) => +(h0 * GROW ** i).toFixed(3));
  // drip: along +x on the strip's line; the last piece is a cutting board that falls flat over the strip
  const dripHs = sizes(6).concat([0.45]);
  const dripEnd = [stripAt.x - 0.23, stripAt.z];
  const dripSetup = {
    pieces: chainOf(dripEnd, [1, 0], dripHs, ['spice', 'tea', 'tin', 'cocoa', 'oats', 'cereal', 'board'], { 6: { thick: 0.08 } }),
    dir: [1, 0], top: isl.top, shots: 3,
    launch: [dripEnd[0] - 0.6 * dripHs.slice(0, 6).reduce((a, b) => a + b, 0) - 0.15, isl.top + 0.06, stripAt.z], pitch: 0.06,
    cam: { pos: [-1.35, 1.5, 1.95], look: [-1.35, 1.0, stripAt.z] },
    goal: (g) => { const e = g[g.length - 1]; return e.tip > 0.8 && Math.abs(e.pos.x - stripAt.x) < 0.3 && Math.abs(e.pos.z - stripAt.z) < 0.25; },
  };
  // skillet: along -x into the skillet, which the last piece smashes out of its line to the lever
  const skHs = sizes(6);
  const skEnd = [skilletFrom.x + 0.15, skilletFrom.z];
  const skilletOff = skilletFrom.clone().add(new THREE.Vector3(-0.45, 0, 0.15));
  const skilletSetup = {
    pieces: chainOf(skEnd, [-1, 0], skHs, ['spice', 'tea', 'tin', 'cocoa', 'oats', 'book']),
    dir: [-1, 0], top: isl.top, shots: 3,
    launch: [skEnd[0] + 0.6 * skHs.slice(0, 5).reduce((a, b) => a + b, 0) + 0.15, isl.top + 0.06, skilletFrom.z], pitch: 0.06,
    cam: { pos: [0.75, 1.5, 2.1], look: [0.75, 1.0, skilletFrom.z] },
    goal: (g) => { const e = g[g.length - 1]; return e.tip > 0.7 && Math.abs(e.pos.x - skilletFrom.x) < 0.3; },
    impact: () => { st.skilletAnim = 0; sound.play('pans', 0.9); },
  };
  const carry = {
    drip: { setup: dripSetup, at: new THREE.Vector3(dripSetup.launch[0], isl.top, dripSetup.launch[2]), what: 'line of tins', label: 'Sugar cube' },
    skillet: { setup: skilletSetup, at: new THREE.Vector3(skilletSetup.launch[0], isl.top, skilletSetup.launch[2]), what: 'skillet', label: 'Sugar cube' },
  };
  // ------------------------------------------------------------ E badges over everything you can use
  const marks = makeMarks(scene);
  const planning = () => st.phase === 'read' && !st.flick && !st.chat;
  marks.add('drip', { at: carry.drip.at, lift: 0.32, when: () => planning() && !st.fixed.drip, near: () => pickable() === 'drip' });
  marks.add('skillet', { at: () => P.skillet.getWorldPosition(tmp3), lift: 0.22, when: () => planning() && !st.fixed.skillet, near: () => pickable() === 'skillet' });
  marks.add('grace', { at: () => grace.pos, lift: 2.05, when: () => planning() && !st.fixed.grace, near: () => nearGrace() });
  for (const id of ['lever', 'breaker']) marks.add(id, { at: knots[id].at, lift: 0.2, when: () => (st.phase === 'read' || st.phase === 'live') && st.cut[id] === null && !fixedKnot(id), near: () => st.phase === 'live' && inReach(player, id) });
  markLoose(marks, play, () => st.phase === 'read' || st.phase === 'live');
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
  const errand = { path: [], knot: null };
  function send(actor, to, knot = null) { errand.path = route([actor.pos.x, actor.pos.z], [to[0], to[2]]); errand.knot = knot; marker.position.set(to[0], 0.02, to[2]); marker.visible = true; }
  function stepPartner(dt) {
    if (partner.busy) { partner.walk(0, 0, dt); return; }
    const next = errand.path[0];
    if (!next) { partner.walk(0, 0, dt); if (errand.knot) partner.face(knots[errand.knot].at.x, knots[errand.knot].at.z, dt); return; }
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
  const st = { phase: 'off', t: 0, cut: { lever: null, breaker: null }, burned: {}, late: null, near: false, said: null,
    paused: false, result: null, log: [], fixed: {}, paid: {}, mini: null, root: false, carry: null, flick: null, skilletAnim: null, chat: null, graceSaved: false, ideaDone: false, gracePath: [], talkI: 0, intro: false, savedPaid: false };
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
      row('An idea', 'Cut both strands together (Q, then E)', st.ideaDone, '+50'));
  }
  const exposure = renderer.toneMappingExposure;
  const say = (e) => { st.log.push([+(st.t.toFixed(3)), st.phase, e]); };

  function resetWorld() {
    st.cut = { lever: null, breaker: null }; st.burned = {}; st.late = null; st.near = false; st.result = null; st.slipped = false; st.held = null;
    st.partnerAt = null; st.rewind = false; if (st.failing) { st.failing = null; failure.cancel(); }
    st.fixed = {}; st.root = false; st.carry = null; st.graceSaved = false; st.gracePath = []; closeChat(); reset(P.metal_jug); drawPanel();
    flick.cancel(); st.flick = null; st.skilletAnim = null; for (const c of Object.values(carry)) { flick.reset(c.setup); flick.show(c.setup, true); }
    pose(0, st.cut); room.beadBusy = false; P.bead.visible = true; P.bead.position.fromArray(room.data.bead);
    if (play.loose) play.loose.reset();   // the crate and stool you knocked over stand where they were
    for (const a of [player, partner, grace]) { a.busy = false; a.locked = false; }
    hud.result(null); hud.card(null);
  }
  function place() {
    player.teleport(s.start_a[0], s.start_a[2], Math.PI); partner.teleport(s.start_b[0], s.start_b[2], Math.PI);
    grace.teleport(s.mat[0], s.mat[2], Math.PI); errand.path = []; errand.knot = null; marker.visible = false;
    play.follow.yaw = Math.atan2(isl.x - s.start_a[0], isl.z - s.start_a[2]); play.follow.pitch = -0.08;
  }
  function enter(phase) {
    st.phase = phase; st.t = 0; say('enter'); st.said = null; hud.tip('', 0.01);
    if (phase === 'card') { resetWorld(); place(); graceU = graceWant = 0; hud.card(TEXT.card1, TEXT.card2); hud.clock(''); play.cinema = cameras.hero; }
    marks.show(phase === 'card' || phase === 'read' || phase === 'live');   // the badges fade out when the night ends
    if (phase === 'read') {
      resetWorld(); place(); graceU = graceWant = 0; play.cinema = null; play.input.release(); sound.bed('hum', true);
      if (!st.intro) { st.intro = true; hud.keys(TEXT.keys, 10); talk.say(SAY.intro(player, partner), { interrupt: true }); }
    }
    if (phase === 'live') {
      hud.clock(''); graceU = graceWant = 12;
      // what was fixed in the planning time is out of the chain: a strand with its small beginning fixed counts as cut from the start
      if (st.flick) flick.cancel();
      closeChat();
      if (!st.fixed.skillet) flick.show(skilletSetup, false);   // the skillet slides through where that line stood
      if (st.fixed.drip) { st.root = true; st.cut.root = true; }
      if (st.fixed.skillet) st.cut.skilletAt = skilletOff.clone();
      for (const [id, f] of Object.entries(FIXES)) if (f.knot && st.fixed[id]) st.cut[f.knot] = 0;
    }
    if (phase === 'saved') {
      sound.play('saved');
      const pay = !st.savedPaid, plus = pay ? ' +50 coins.' : '';
      if (st.root) hud.result(TEXT.rootSaved, TEXT.rootSmall + plus);
      else if (st.graceSaved) hud.result(TEXT.graceSaved, TEXT.graceSmall + plus);
      else { const spare = Math.min(...['lever', 'breaker'].map((k) => (st.cut[k] ? knots[k].close - st.cut[k] : Infinity))); hud.result(TEXT.saved, (Number.isFinite(spare) ? `Cut with ${spare.toFixed(2)} s to spare.` : 'Both strands were dead before it started.') + plus); }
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
    if (phase === 'done') { hud.result(null); hud.tip(TEXT.next, 6); }
  }

  function tryCut(actor, id, t) {
    const k = knots[id];
    if (st.cut[id] !== null || st.burned[id] || st.held === id) return false;
    actor.busy = true; actor.locked = true; actor.lockUntil = t + T.cutHold; actor.play('reach', { once: true });
    if (t < k.open) { st.burned[id] = true; say('early ' + id); sound.play('early'); return false; }
    if (t > k.close) { st.late = Math.max(st.late || 0, t - k.close); say('late ' + id); return false; }
    st.cut[id] = t; say('cut ' + id); sound.play('cut'); return true;
  }
  const inReach = (actor, id) => {
    const k = knots[id], dx = k.at.x - actor.pos.x, dz = k.at.z - actor.pos.z;
    if (Math.hypot(dx, dz) > T.reach) return false;
    let d = Math.atan2(dx, dz) - actor.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) <= T.facing;
  };
  const knotFor = (actor) => Object.keys(knots).find((id) => inReach(actor, id));

  function outcome() {
    const both = st.cut.lever !== null && st.cut.breaker !== null;
    if (both && Math.abs(st.cut.lever - st.cut.breaker) <= T.together) return null;
    if (Object.keys(st.burned).length) return TEXT.early;
    if (st.cut.lever !== null || st.cut.breaker !== null || st.slipped) return TEXT.one;
    if (st.late !== null) return `${st.late.toFixed(1)} s late. The thread held.`;
    return st.near ? `${(0.1).toFixed(1)} s late. The thread held.` : TEXT.nobody;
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
      if (st.flick) { st.t -= dt; return; }   // the clock waits while you aim and the chain falls
      stepGrace(dt, false); stepPartner(dt);
      hud.clock((T.read - st.t).toFixed(1));
      if (input.hit('KeyR')) { enter('read'); return; }
      if (input.hit('KeyQ')) command();
      if (input.hit('KeyE')) interact();
      if (st.chat) { for (const [i, code] of ['Digit1', 'Digit2', 'Digit3'].entries()) if (input.hit(code)) answer(i); if (Math.hypot(player.pos.x - grace.pos.x, player.pos.z - grace.pos.z) > 2.4) closeChat(); }
      if (st.t >= T.read) enter('live');
      return;
    }
    if (st.phase === 'live') {
      const t = st.t;
      stepGrace(dt, true); stepPartner(dt);
      for (const a of [player, partner]) if (a.locked && t >= a.lockUntil) { a.locked = false; a.busy = false; }
      for (const id of Object.keys(knots)) if (t >= knots[id].open && t <= knots[id].close && (inReach(player, id) || inReach(partner, id))) st.near = true;
      if (input.hit('KeyQ')) command();
      if (input.hit('KeyE') && !player.locked) {
        const id = knotFor(player);
        if (id && tryCut(player, id, t)) st.partnerAt = t + T.partnerDelay;
        else if (!id) shoveNearest(play, player);
      }
      if (st.partnerAt && t >= st.partnerAt) {   // the partner follows your lead, if already in place
        st.partnerAt = null;
        const id = knotFor(partner);
        if (id && !Object.keys(st.burned).length) tryCut(partner, id, t);
      }
      // a cut holds for one second. If the other strand is not cut by then, the knot ties itself again.
      for (const [id, other] of [['lever', 'breaker'], ['breaker', 'lever']]) {
        if (!fixedKnot(id) && st.cut[id] !== null && t - st.cut[id] > T.together && (st.cut[other] === null || st.cut[other] - st.cut[id] > T.together)) { st.cut[id] = null; st.slipped = true; st.held = id; say('slipped ' + id); }
      }
      cues(t - dt, t, st.cut);
      const { falls } = pose(t, st.cut);
      if (st.root && t >= T.strip + 1.4) { enter('saved'); return; }
      if (t >= T.peg && !falls && st.phase === 'live') { enter('saved'); return; }
      if (t >= T.freeze && st.fixed.grace) { st.graceSaved = true; enter('saved'); return; }   // it fell, on nobody
      if (t >= T.freeze) { st.result = outcome() || TEXT.one; enter('miss'); }   // every miss restarts the level: there is no limit on tries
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
    if (st.phase === 'done') { stepGrace(dt, true); stepPartner(dt); }
  }
  st.partnerAt = null; st.rewind = false;

  const fixedKnot = (id) => Object.entries(FIXES).some(([f, x]) => x.knot === id && st.fixed[f]);
  const nearGrace = () => Math.hypot(player.pos.x - grace.pos.x, player.pos.z - grace.pos.z) < 1.6;
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // the sugar cube in reach: a chain not yet fallen, its launch spot within a step of you
  const pickable = () => Object.keys(carry).find((id) => !st.fixed[id] && flat(carry[id].at, player.pos) < 1.1);
  // E in the planning time: flick, or talk
  function interact() {
    if (st.phase !== 'read' || st.chat || st.flick) return;
    const id = pickable();
    if (id) { startFlick(id); return; }
    if (nearGrace()) { openChat(); return; }
    shoveNearest(play, player);   // a crate or a stool in reach: a shove
  }
  // the people leave the picture while you aim, so nobody stands between the camera and the pieces you throw at
  const cast = () => [player, partner, grace];
  async function startFlick(id) {
    st.flick = id; player.locked = true; player.play('reach', { once: true }); say('flick ' + id); hud.clearLabels();
    for (const a of cast()) a.root.visible = false;
    const r = await flick.play(carry[id].setup);
    if (st.phase !== 'off') for (const a of cast()) a.root.visible = true;
    st.flick = null; play.cinema = null; player.locked = false; st.said = null;
    if (r.cancelled) return;
    if (r.won) done(id); else hud.tip(TEXT.flickLost, 4);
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

  // Q: send the partner to the knot you are looking at, or to the spot on the floor under the crosshair
  function command() {
    camera.getWorldDirection(tmp2);
    let best = null, bestA = 0.3;
    for (const id of Object.keys(knots)) { tmp.copy(knots[id].at).sub(camera.position).normalize(); const a = Math.acos(Math.min(1, tmp.dot(tmp2))); if (a < bestA) { bestA = a; best = id; } }
    if (best) { send(partner, knots[best].stand, best); say('send ' + best); sound.play('send'); return; }
    if (tmp2.y > -0.05) return;
    const k = -camera.position.y / tmp2.y; tmp.copy(camera.position).addScaledVector(tmp2, k);
    const hw = room.data.size[0] / 2 - 0.4, hd = room.data.size[2] / 2 - 0.4;
    if (Math.abs(tmp.x) > hw || Math.abs(tmp.z) > hd) return;
    send(partner, [tmp.x, 0, tmp.z]); say('send floor');
  }

  // What to tell the player now. One instruction at a time: the next one appears when this one is done.
  function guide(live) {
    if (!live) {
      if (st.chat) return { text: 'Press 1, 2 or 3 to answer Grace.', mine: null };
      if (st.flick) return { text: '', mine: null };
      const id = pickable();
      if (id) return { text: TEXT.pick(carry[id].what), mine: null };
      if (nearGrace() && !st.fixed.grace) return { text: TEXT.talk, mine: null };
      if (st.fixed.drip) return { text: TEXT.rootDone, mine: null };
    }
    const left = Object.keys(knots).filter((id) => !fixedKnot(id));
    if (!left.length) return { text: live ? TEXT.noneLive : TEXT.noneLeft, mine: null };
    if (left.length === 1) {
      const mine = left[0];
      if (live && st.cut[mine] !== null) return { text: TEXT.stepCut, mine };
      if (!inReach(player, mine)) return { text: TEXT.oneLeft(knots[mine].where), mine };
      return { text: live ? TEXT.stepNow : TEXT.stepWait, mine };
    }
    const sent = errand.knot;
    if (!sent) return { text: live ? TEXT.stepSend : TEXT.stepSmall, mine: null };
    const mine = sent === 'breaker' ? 'lever' : 'breaker';
    if (live && st.cut[mine] !== null) return { text: TEXT.stepCut, mine };
    if (!inReach(player, mine)) return { text: TEXT.stepWalk(knots[mine].where), mine };
    return { text: live ? TEXT.stepNow : TEXT.stepWait, mine };
  }

  // once a frame: what only needs to look right
  function frame(dt, time) {
    hud.tick(dt, tmp);
    marks.update(dt, player.pos);
    if (!st.paused && !st.mini) talk.tick(dt);
    const read = st.phase === 'read', live = st.phase === 'live';
    flick.update(dt, reduced.matches);
    if (st.skilletAnim !== null && st.skilletAnim < 1) {   // knocked: the skillet skids out of line and spins
      st.skilletAnim = Math.min(1, st.skilletAnim + dt * 2.2); const k = 1 - (1 - st.skilletAnim) ** 3;
      P.skillet.position.lerpVectors(skilletFrom, skilletOff, k); P.skillet.quaternion.copy(rest.get(P.skillet).q); P.skillet.rotateY(k * 2.4);
    }
    const g = read || live ? guide(live) : null;
    if (g && g.text !== st.said) { st.said = g.text; hud.tip(g.text, 1e9); if (g.text) sound.play('send'); }
    for (const id of Object.keys(knots)) {
      const k = knots[id], open = live && st.t >= k.open && st.t <= k.close && st.cut[id] === null && !st.burned[id];
      k.ring.visible = !!g && (g.mine === id || open);
      k.ring.scale.setScalar(open ? 0.75 + 0.1 * Math.sin(time * 30) : 1);
    }
    marker.visible = false;
    if (live && st.t > T.breaker && st.cut.breaker === null && !reduced.matches) { camera.position.x += Math.sin(time * 80) * 0.004; camera.position.y += Math.cos(time * 95) * 0.004; }
  }

  const mission = {
    st, T, knots, hud, pose, player, partner, grace, send, chain, carry, talk, interact, answer, flick, startFlick,
    start() {
      // the lead picked on the home screen plays; the other one is the partner
      let lead = player.id;
      try { lead = JSON.parse(localStorage.getItem('bat.lead') || 'null') || lead; } catch { /* keep */ }
      if (lead !== player.id && lead === partner.id) player.swapLook(partner);
      for (const a of [player, partner, grace]) a.root.visible = true; sound.unlock(); sound.bed('hum', true); st.paused = false; play.frozen = false; hud.show(true);
      st.intro = false; talk.show(true); coins.show(true); if (P.board) P.board.visible = false; enter('card'); },
    stop() { marks.show(false); for (const k of Object.values(knots)) k.ring.visible = false; flick.cancel(); for (const c of Object.values(carry)) flick.show(c.setup, false); if (P.board) P.board.visible = true; closeChat(); marker.visible = false; hud.clearLabels();
      talk.show(false); coins.show(false); panel.hidden = true; for (const a of [player, partner, grace]) a.root.visible = false; sound.quiet(); st.phase = 'off'; hud.show(false); resetWorld(); renderer.toneMappingExposure = exposure; },
    pause(on) { if (st.phase === 'off' || st.paused === on) return; st.paused = on; play.frozen = on || !!st.failing; hud.card(on ? TEXT.paused : null, on ? TEXT.pausedSmall : ''); if (!on && st.phase === 'card') hud.card(TEXT.card1, TEXT.card2); },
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
function kitchenFailure(st) {
  const missed = !st.fixed.drip ? 'drip' : !st.fixed.skillet ? 'skillet' : !st.fixed.grace ? 'grace' : '';
  const cause = {
    drip: 'Nobody covered the power strip. One drop from the cold pipe was all the chain needed.',
    skillet: 'The skillet stayed on the edge. It knocked the steam lever open, and the surge found the breaker.',
    grace: 'Grace stayed under the rack. Nobody talked her off the mat in time.',
  }[missed] || 'Every small link was left running, and the chain reached the end.';
  return failure.show({
    title: 'The thread reached Grace',
    cause,
    steps: [
      { text: 'One drop fell from the cold pipe onto the power strip.' },
      { text: 'A spark jumped, and the toaster jumped.' },
      { text: 'The skillet slid, and the steam lever opened.' },
      { text: 'The surge ran along the wall to the breaker box.' },
      { text: 'The pot rack came down on Grace.' },
    ],
    sound: 'freeze',
  });
}
