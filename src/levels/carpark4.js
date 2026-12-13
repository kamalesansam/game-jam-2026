import * as THREE from 'three';
import { linesOf } from './lines.js';

// Level 4. The car park, basement, 11:18 PM. Frank. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 4.
// The space and the chain's motion are teammate t4nu's (branch tx4nu-dev, src/levels/carpark4.js). Everything in it here
// is a real model: Joel's flask is the gym's thermos, the test valve is built from the industrial pipe kit, and the
// barrier's arm is cut from the barrier model itself. Her lever-and-block game (built from boxes) is not used.
//
// The chain: Joel's flask comes off the last stair and rolls down the ramp. At the foot it knocks the trolley's turned
// wheel straight; the trolley rolls into the aisle and clips the sprinkler test valve on the first column.
// Water sheets across the aisle, and the chain splits:
//   a  the water gets under the van's wheel chock, it skates out, and the van (handbrake on one click) rolls east
//   b  the trolley runs on into the barrier on its release side; the counterweighted arm flies up into the main
// Either one brings the sprinkler main down at the booth end, and the PARK sign it carries swings off its hook over Frank.
// What saves him: the trolley wheeled clear of the ramp foot (the flask finds nothing to knock loose), or both strands
// (the chock kicked square, and the barrier's manual lock thrown), or Frank himself, called away from the booth.
// The flask itself is out of reach: the ramp is not part of the floor the leads can walk.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (a) => new THREE.Vector3().fromArray(a);
const PIPES = 'modular_industrial_pipes_01';

// where things stand (public/rooms/carpark/room.json spots)
const STAIR = [-16.0, 0.9286, -2.1], TROLLEY = [-9.4, 0, 0.9], VALVE = [-7.4, 0, 2.78];

const level = {
  id: 4, room: 'carpark', floor: 3, place: 'the car park',
  who: { id: 'frank', name: 'Frank', at: [9.2, 1.15], face: [9.2, 4.2], clip: 'idle', pace: 1, away: [0.2, 4.6], path: [[8.6, -0.6], [6.4, -0.9], [3.0, 1.2]], danger: [9.2, 0.6] },   // danger: under the PARK sign
  start: { a: [-0.8, 3.2], b: [-1.6, 3.5], look: [-0.2, -1.0] },
  clock: [23, 18, 0], clockText: '11:18 PM', read: 120,
  light: { fill: 5.5, reach: 8, ambient: 1.3, hint: 12 },   // enough light riding with the camera that the lead is not a black shape (t4nu's settings)
  look: { exposure: 1.35, fog: 0.6, bake: { walls: 1.25, columns: 1.25, dark: 1.25, ceiling: 1.25 } },   // bare tubes, lifted so the far bays show
  slimKeep: ['van', 'booth', 'barrier', 'extinguisher_2'],
  colliders: [{ name: 'extinguisher_2', pos: [5.0, 0.3, 2.57], half: [0.13, 0.3, 0.13], rotY: 0 }],   // the one extinguisher you cannot pick up still stops you
  models: ['modified_thermos', PIPES],
  card: ['11:16 PM. The car park, basement.', 'Frank is writing up his log at the booth. Water drips somewhere in the dark.'],
  cardLine: 'B1, 11:18 PM',
  next: '/?level=5',
  text: {
    goal: 'Something down here kills Frank at 11:18. Find what starts it, and stop it.',
    keys: 'W A S D to move. Mouse to look. E uses or picks up what you are looking at. G throws.',
    run: 'T lets 11:18 come. Or keep looking: one small thing may not be enough.',
    back: 'It has not happened yet.',
    miss: 'The PARK sign came down on Frank. It is 11:16 again.',
    saved: {
      root: ['Frank finished his log.', 'Nothing reached the valve. The floor stayed dry.'],
      strands: ['Frank wrote it up as a leak.', 'The van stayed put and the arm stayed down.'],
      away: ['Frank was by the lift.', 'The sign came down on an empty booth.'],
    },
    after: { root: 'Still writing. You two carry on.', away: 'My booth! The sign!', any: 'Is that the sprinkler valve leaking?' },
  },
  // everything that can save him, each with the shared prompt (src/ui/prompt.js)
  saves: [
    // hands on (src/levels/hands.js): wheel the trolley clear, or wedge something heavy in its path. Either counts by
    // where things end up, not by a key.
    { id: 'wedge', kind: 'block', at: [-8.8, 1.37], within: 0.55, heavy: 5, not: 'trolley', cut: 'root', sound: 'locked', say: ['That is wedged in front of the trolley. It is not rolling anywhere.', 'Something heavy in its way. That trolley stays put.'] },
    { id: 'trolley', kind: 'hold', prop: 'trolley', away: 1.2, cut: 'root', sound: 'slide', say: ['The trolley is out of the way. Nothing left at the foot of the ramp to knock loose.', 'Trolley is parked behind the barrier. Nothing for anything to knock loose.'] },
    { id: 'chock', kind: 'press', name: 'Wheel chock', action: 'Kick it square', at: [-1.52, 0.2, -0.67], reach: 1.7, cut: 'a', sound: 'locked', say: ['The chock is square under the wheel. That van is not going anywhere.', 'There. The chock is tight on the tyre. The van stays put.'] },
    { id: 'lock', kind: 'press', name: 'Barrier', action: 'Throw the manual lock', at: [7.4, 1.0, 3.35], reach: 1.7, cut: 'b', sound: 'switch', say: ['The barrier arm is locked down.', 'Lock is thrown. That arm cannot fly up now.'] },
  ],
  // what the leads can pick up, carry, set down anywhere, throw or shove (kg; sound when it hits something)
  hands: {
    trolley: { name: 'Trolley', mass: 18, sound: 'metal', push: true, reach: 1.7 },
    extinguisher_0: { name: 'Fire extinguisher', mass: 9, sound: 'metal', high: 0.75 },
    extinguisher_1: { name: 'Fire extinguisher', mass: 9, sound: 'metal', high: 0.75 },
    tyre: { name: 'Old tyre', mass: 9, sound: 'card', high: 0.8 },
    wet_sign: { name: 'Wet floor sign', mass: 1.5, sound: 'plastic' },
  },
  talk: {
    open: ['Residents only after eleven. Oh, it is you two.', 'That van has been parked on a slope with one click of handbrake all week.', 'Barrier arm sticks. I keep telling them.', 'Somebody left a trolley at the bottom of the ramp again.'],
    // a line can be a list of variants: the level says them in turn, and each has its own voice file
    good: [['Frank, your phone is ringing upstairs at the lift. Sounded urgent.', 'Frank, there is a phone ringing by the lift. I think it is yours.', 'Frank! Your phone, up by the lift. It will not stop ringing.'],
      ['At this hour? Right, coming.', 'Mine? Who calls at this hour. Fine, I am coming.', 'Oh, for... all right, all right. Show me.']],
    // asking what they have seen (owner, 13 Dec): each question once, the answer goes in the leads' notebook (src/ui/clues.js)
    ask: [
      ['Seen anything strange down here tonight, Frank?', 'The gym lad from 21 leaves his steel flask by the stair door at the top of the ramp. And someone left a trolley at the bottom again.'],
      ['Has anything down here been playing up?', 'That van on the slope sits on one click of handbrake and a wheel chock. There is a red valve wheel low on the first column that leaks if you so much as touch it. And the barrier arm sticks, with its lock hanging open.'],
      ['What is that over your booth?', 'The PARK sign. Hangs on two hooks off the main. The hooks have been opening a little more every winter.'],
    ],
    bad: [
      [['Frank, the sign is going to fall on you!', 'Frank, move! That sign is coming down!', 'Frank, please, step away from that sign!'], ['That sign has hung there for twenty years.', 'It has outlasted three managers. It will outlast you.', 'It is hooked to the main. It is going nowhere.']],
      [['Nice booth.', 'Cosy booth you have got.'], ['It is a box with a heater. Thanks.', 'It keeps the rain off.']],
      [['Can we park here?', 'Any chance of a space down here?'], ['Residents only. I just said.', 'Not without a permit.']],
      [['We saw the future, Frank.', 'Frank, we have seen this night already.'], ['And did you see me finishing this log?', 'Then you know I am busy.']],
    ],
  },
  // the hints, least first: each is one close look at a small thing down here. None of them shows what it leads to.
  hints: ({ T }) => [
    { key: 'flask', caption: 'A steel flask, left by the stair door.', say: 'A steel flask by a stair door. Joel\'s. Right at the top of a ramp.', dur: 2.0, lens: 50, fstop: 4, chain: [-0.3, 0.12], cam: { pos: [-14.6, 1.35, -0.9], look: [-16.0, 1.05, -2.1] }, to: { pos: [-14.75, 1.3, -1.0], look: [-16.0, 1.05, -2.1] } },
    { key: 'trolley', caption: 'A trolley, one front wheel turned in.', say: 'A trolley at the foot of the ramp. One knock and it rolls.', dur: 1.8, lens: 35, fstop: 5.6, lit: 5, chain: [T.trolley - 0.35, T.trolley - 0.03], cam: { pos: [-8.2, 0.55, -0.3], look: [-9.5, 0.3, 0.8] } },
    { key: 'valve', caption: 'A red wheel on a pipe, at the first column.', say: 'A valve with a red wheel, low on a column. Something was rolling at it.', dur: 1.8, lens: 35, fstop: 5.6, chain: [T.trolley + 0.2, T.valve - 0.25], cam: { pos: [-8.6, 1.15, 1.5], look: [-7.4, 0.9, 2.7] } },
    { key: 'chock', caption: 'Water, creeping under a wheel chock.', say: 'Water on the floor, getting under a wheel chock. A van above it.', dur: 1.8, lens: 35, fstop: 5.6, chain: [T.chock - 0.5, T.chock - 0.25], cam: { pos: [-0.3, 0.45, 0.75], look: [-1.55, 0.15, -0.7] } },
    { key: 'arm', caption: 'A barrier arm that sticks. Its lock hangs open.', say: 'The barrier by the booth. Its arm was shaking, and the lock was open.', dur: 1.8, lens: 35, fstop: 5.6, chain: [T.barrier - 0.5, T.barrier - 0.05], cam: { pos: [6.0, 1.3, 1.4], look: [7.5, 1.0, 3.3] } },
    { key: 'sign', caption: 'Dust, falling from the hooks of a sign.', say: 'The PARK sign over the booth. Its hooks were opening.', dur: 1.8, lens: 28, fstop: 5.6, chain: [0, 0.2], cam: { pos: [8.3, 0.9, -0.9], look: [9.2, 2.4, 0.6] }, to: { pos: [8.35, 0.9, -0.85], look: [9.2, 2.5, 0.6] }, before: (kit) => kit.bursts.dust(new THREE.Vector3(9.2, 2.6, 0.6), 40, 0.5) },
    { key: 'room', who: true, caption: 'The car park. Frank, at his booth.', say: 'It is Frank. At his booth, right under that sign.', dur: 2.4, lens: 28, fstop: 5.6, chain: [0, 0.2], cam: { pos: [5.2, 1.6, -1.8], look: [9.2, 1.5, 0.8] }, to: { pos: [5.4, 1.6, -1.7], look: [9.2, 1.5, 0.8] } },
  ],

  make(room, kit) {
    const P = room.props, rest = {};
    for (const n of ['trolley', 'van', 'wheel_chock', 'park_sign', 'barrier', 'sprinkler_main_7', 'sprinkler_main_8', 'sprinkler_3']) if (P[n]) rest[n] = { p: P[n].position.clone(), q: P[n].quaternion.clone() };
    const reset = (n) => { const o = P[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
    const tilt = (o, axis, a) => { if (o) o.rotateOnWorldAxis(axis, a); };
    // the barrier model is one mesh: split its arm off (the slim strip beside the cabinet) so the arm itself swings up (t4nu)
    const arm = (() => {
      const bar = P.barrier; let body = null;
      if (!bar) return null;
      bar.traverse((o) => { if (o.isMesh && /pCube1/.test(o.name)) body = o; });
      if (!body) return null;
      room.group.updateMatrixWorld(true);
      const src = body.geometry.index ? body.geometry.toNonIndexed() : body.geometry.clone();
      const m = body.matrixWorld, v = new THREE.Vector3(), pos = src.attributes.position, keep = [[], []];
      for (let i = 0; i < pos.count; i += 3) {
        let isArm = true;
        for (let k = 0; k < 3 && isArm; k++) { v.fromBufferAttribute(pos, i + k).applyMatrix4(m); isArm = v.x > 7.59 && v.y > 0.85 && v.y < 1.1; }
        keep[isArm ? 1 : 0].push(i);
      }
      if (!keep[1].length) return null;
      const piece = (tris) => {
        const g = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(src.attributes)) {
          // read through getX/Y/Z/W so quantized or interleaved glTF data comes out as plain floats
          const n = a.itemSize, get = [a.getX, a.getY, a.getZ, a.getW], out = new Float32Array(tris.length * 3 * n);
          tris.forEach((i, j) => { for (let q = 0; q < 3; q++) for (let k = 0; k < n; k++) out[(j * 3 + q) * n + k] = get[k].call(a, i + q); });
          g.setAttribute(name, new THREE.BufferAttribute(out, n));
        }
        return g;
      };
      body.geometry = piece(keep[0]);
      const hinge = new THREE.Vector3(7.6, 0.98, 4.41);
      const g = piece(keep[1]); g.applyMatrix4(m); g.translate(-hinge.x, -hinge.y, -hinge.z);
      const mesh = new THREE.Mesh(g, body.material); mesh.castShadow = true; mesh.receiveShadow = true;
      const pivot = new THREE.Group(); pivot.position.copy(hinge); pivot.add(mesh); room.group.add(pivot);
      return pivot;
    })();
    const T = { flask: 0, trolley: 2.4, valve: 3.6, chock: 5.0, van: 5.2, barrier: 5.6, arm: 5.8, hanger: 7.6, sign: 7.8, freeze: 8.45 };   // the sign falls 2.1 m: 0.65 s

    // Joel's flask from the level before: the gym's own thermos, standing on the last stair
    const thermos = kit.prop('modified_thermos', { scale: 0.849051 });
    const fh = thermos.userData.size.y, fr = Math.max(thermos.userData.size.x, thermos.userData.size.z) / 2;
    thermos.position.y = -fh / 2;   // the holder turns about the flask's middle
    const flask = new THREE.Group(); flask.add(thermos); room.group.add(flask);
    const rampY = (x) => 0.1857 * Math.max(0, -11 - x);
    const standFlask = () => { flask.position.set(STAIR[0], STAIR[1] + fh / 2, STAIR[2]); flask.quaternion.identity(); };
    const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), axis = new THREE.Vector3();
    // lying on its side and rolling the way it travels
    function rollFlask(x, z, dx, dz, dist) {
      axis.set(dz, 0, -dx).normalize();
      q1.setFromUnitVectors(Y, axis); q2.setFromAxisAngle(axis, -dist / fr);
      flask.position.set(x, rampY(x) + fr, z); flask.quaternion.copy(q2).multiply(q1);
    }

    // the sprinkler test valve on the first column, from the pipe kit: a riser off the main, the valve, a drain leg
    const valve = new THREE.Group(); valve.position.fromArray(VALVE); valve.rotation.y = -Math.PI / 2; room.group.add(valve);
    const S = 0.6, low = 0.84, vh = 0.379 * S;
    const leg = kit.part(PIPES, PIPES + '_pipe01', { scale: S }); leg.scale.y = low / 0.859; valve.add(leg);
    const body = kit.part(PIPES, PIPES + '_pipe08', { scale: S }); body.position.y = low; valve.add(body);
    const riser = kit.part(PIPES, PIPES + '_pipe02', { scale: S }); riser.position.y = low + vh; riser.scale.y = (2.74 - low - vh) / 1.955; valve.add(riser);
    const spray = V([VALVE[0] - 0.12, low + 0.1, VALVE[2] - 0.05]);

    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0x0a0d11, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.7 }));
    water.rotation.x = -Math.PI / 2; water.position.set(-5.6, 0.007, 1.0); water.scale.set(0.01, 0.01, 1); water.visible = false; room.group.add(water);

    const falls = (cut) => !cut.root && !(cut.a && cut.b);
    const yawQ = (a) => q1.setFromAxisAngle(Y, a);
    const A0 = V(TROLLEY), A1 = V([-7.75, 0, 2.2]), A2 = V([6.85, 0, 2.2]);
    function pose(t, cut) {
      const noTrolley = cut.root;   // wheeled away, or wedged where it stands
      // the flask: on the stair, or rolling down the ramp, or (wheeled-away trolley) on across the aisle to a stop
      if (t <= T.flask) standFlask();
      else {
        const k = span(t, T.flask, T.trolley), x = STAIR[0] + 6.2 * k, z = STAIR[2] + 2.7 * k;
        if (cut.moved.has('trolley')) { const j = 1 - (1 - span(t, T.trolley, T.trolley + 2.2)) ** 2; rollFlask(x + 3.4 * j, z + 1.5 * j, 6.2, 2.7, 6.76 * k + 3.7 * j); }
        else if (k < 1) rollFlask(x, z, 6.2, 2.7, 6.76 * k);
        else { const j = 1 - (1 - span(t, T.trolley, T.trolley + 0.9)) ** 2; rollFlask(x - 0.5 * j, z + 0.9 * j, -0.5, 0.9, 6.76 - 1.0 * j); }   // it glances off the wheel and rolls aside
      }
      const tr = cut.moved.has('trolley') ? P.trolley : reset('trolley');   // wheeled away: it stands wherever it was left
      const rolls = tr && !noTrolley;
      if (rolls && t > T.trolley) {
        const a = span(t, T.trolley, T.valve), b = span(t, T.valve, T.barrier);
        if (t < T.valve) { tr.position.lerpVectors(A0, A1, ease(a) * 0.5 + a * 0.5); tr.quaternion.copy(yawQ(0.5 + 0.38 * ease(a))); }
        else { tr.position.lerpVectors(A1, A2, b); tr.quaternion.copy(yawQ(0.88 + 0.69 * ease(span(t, T.valve, T.valve + 0.5)))); }
        if (t > T.barrier) tr.position.x -= 0.25 * ease(span(t, T.barrier, T.barrier + 0.5));   // it bounces back off the barrier
      }
      const open = rolls && t > T.valve;
      water.visible = open;
      if (open) { const r = 0.3 + 4.2 * ease(span(t, T.valve, T.chock + 0.4)); water.scale.set(r * 1.4, r * 0.55, 1); }
      // the chock sits skewed until someone kicks it square; the water floats a skewed one out
      const ch = reset('wheel_chock');
      if (ch && !cut.a) { ch.position.x += 0.14; tilt(ch, Y, 0.75); if (open && t > T.chock - 0.4) ch.position.x += 0.6 * ease(span(t, T.chock - 0.4, T.chock)); }
      const van = reset('van'); if (van && open && !cut.a && t > T.van) van.position.x += 7.5 * fall(span(t, T.van, T.hanger + 0.6));
      const bar = reset('barrier');
      if (arm) arm.rotation.x = 0;
      if (bar && rolls && t > T.barrier) {
        if (cut.b) bar.position.y += Math.sin(t * 60) * 0.006 * (1 - span(t, T.barrier, T.barrier + 0.4));
        else { bar.position.y += Math.sin(t * 60) * 0.01 * (1 - span(t, T.barrier, T.arm + 0.4)); if (arm) { const k = span(t, T.barrier, T.arm + 0.3); arm.rotation.x = 0.62 * (k < 0.7 ? ease(k / 0.7) * 1.08 : 1.08 - 0.08 * ease((k - 0.7) / 0.3)); } }
      }
      for (const n of ['sprinkler_main_7', 'sprinkler_main_8', 'sprinkler_3']) {
        const o = reset(n); if (!o || !falls(cut) || t < T.sign - 0.2) continue;
        const f = fall(span(t, T.sign - 0.2, T.freeze)); o.position.y -= 0.6 * f * (n === 'sprinkler_main_8' ? 1 : 0.5); tilt(o, Z, -0.12 * f);
      }
      const sg = reset('park_sign');
      if (sg && falls(cut) && t > T.sign) { const f = fall(span(t, T.sign, T.freeze)); sg.position.y -= 2.1 * f; tilt(sg, X, -0.9 * f); }   // it swings north as it goes, at Frank's back
    }
    const at = V, live_ = (cut) => !cut.root;
    const events = [
      [T.flask + 0.05, () => kit.sound.play('tray')],
      [T.trolley, (cut) => { if (live_(cut)) kit.sound.play('slide'); }],
      [T.valve, (cut) => { if (!live_(cut)) return; kit.sound.play('valve'); kit.sound.play('bang'); kit.bursts.water(spray.clone(), 160, 3.2, [0.4, 0.1, -0.6]); }],
      [T.valve + 0.6, (cut) => { if (live_(cut)) kit.bursts.water(spray.clone(), 120, 2.6, [0.6, 0.1, -0.4]); }],
      [T.chock, (cut) => { if (live_(cut) && !cut.a) kit.sound.play('slide'); }],
      [T.barrier, (cut) => { if (!live_(cut)) return; kit.sound.play('crash'); kit.bursts.sparks(at([7.2, 0.6, 2.4]), 60, 2.2); }],
      [T.arm, (cut) => { if (live_(cut) && !cut.b) { kit.sound.play('bang'); kit.bursts.water(at([7.6, 2.6, 0.2]), 120, 2.4); } }],
      [T.hanger, (cut) => { if (live_(cut) && !cut.a) { kit.sound.play('crash'); kit.bursts.sparks(at([4.3, 2.6, 0]), 80, 2.6); } }],
      [T.sign, (cut) => { if (falls(cut)) { kit.sound.play('peg'); kit.bursts.water(at([8.6, 2.6, 0.2]), 200, 2.8); } }],
      [T.freeze, (cut) => { if (falls(cut)) { kit.sound.play('crash'); kit.bursts.impact(at([9.2, 0.4, 0.7]), 1.3); } }],
    ];
    const FRANK = { cam: { pos: [8.2, 1.6, -0.9], look: [9.2, 1.5, 0.8] } };
    // the night as it really runs, with what you did in it
    function live(cut) {
      const F = falls(cut), s = [];
      s.push({ dur: 2.4, lens: 35, chain: [0, T.trolley], cam: { pos: [-11.2, 0.5, -0.4], look: [-14.6, 0.7, -1.6] }, to: { pos: [-10.9, 0.6, -0.6], look: [-9.6, 0.2, 0.8] }, caption: 'The flask comes down the ramp.' });
      if (cut.root) {
        s.push({ dur: 2.4, lens: 28, chain: [T.trolley, T.trolley + 2.2], cam: { pos: [-5.4, 1.4, 0.4], look: [-8.6, 0.2, 1.4] }, caption: cut.moved.has('trolley') ? 'Nothing at the foot of the ramp. It rolls out and stops.' : 'It knocks the trolley. The trolley is wedged. It does not move.' });
        s.push({ dur: 2.4, lens: 50, chain: [T.trolley + 2.2, T.trolley + 2.4], ...FRANK, caption: 'Frank turns a page.' });
        return s;
      }
      s.push({ dur: 1.5, lens: 28, chain: [T.trolley, T.valve + 0.25], cam: { pos: [-6.2, 1.5, 0.3], look: [-8.2, 0.5, 1.9] }, caption: 'It knocks the trolley into the test valve.' });
      s.push({ dur: 1.5, lens: 50, chain: [T.chock - 0.6, T.van + 0.4], cam: { pos: [0.3, 0.6, 1.1], look: [-1.3, 0.25, -0.65] }, caption: cut.a ? 'Water reaches the van. The chock holds it.' : 'Water floats the chock out. The van rolls.' });
      s.push({ dur: 1.3, lens: 28, chain: [T.barrier - 0.4, T.arm + 0.4], cam: { pos: [4.6, 1.5, 0.4], look: [7.4, 1.3, 2.8] }, caption: cut.b ? 'The trolley hits the barrier. The arm stays locked.' : 'The trolley hits the barrier. The arm flies up.' });
      if (!F) {
        s.push({ dur: 2.6, lens: 50, chain: [T.arm + 0.3, T.arm + 0.5], ...FRANK, caption: 'The main holds. Frank looks up, then back at his log.' });
        return s;
      }
      if (!cut.a) s.push({ dur: 1.4, lens: 24, chain: [T.arm + 0.4, T.hanger + 0.1], cam: { pos: [3.0, 1.0, -2.4], look: [1.0, 1.4, -0.6] }, shake: 0.015, caption: 'The van\'s roof catches the main\'s hanger.' });
      if (cut.away) {
        s.push({ dur: 1.6, lens: 24, chain: [T.sign - 0.2, T.freeze], cam: { pos: [7.6, 0.7, -0.9], look: [9.2, 1.8, 0.6] }, shake: 0.01, caption: 'The sign comes down on an empty booth.' });
        s.push({ dur: 2.4, lens: 35, chain: [T.freeze, T.freeze], cam: { pos: [-2.2, 1.6, 2.6], look: [0.2, 1.4, 4.6] }, caption: 'Frank is by the lift, staring.' });
        return s;
      }
      // nobody moved him: the sign swings off its hook, slows, and the picture cuts while it is still in the air
      s.push({ dur: 1.9, lens: 24, chain: [T.sign - 0.2, T.sign + 0.3], ease: 'ramp', cam: { pos: [7.6, 0.7, -0.9], look: [9.2, 1.9, 0.6] }, shake: 0.01, caption: 'The main drops. The sign swings off its hook.' });
      s.push({ dur: 0.7, lens: 50, chain: [T.sign + 0.3, T.sign + 0.36], ...FRANK, caption: '' });
      return s;
    }
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), live, events, falls };
  },
};

export default level;
// every line spoken on this level: [{ speaker, text, mood, level }], for the voice tools
export const LINES = linesOf(level);
