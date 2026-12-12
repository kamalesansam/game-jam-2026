import * as THREE from 'three';

// Level 4. The car park, basement, 11:18 PM. Frank. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 4.
// The chain: Joel's flask comes off the last stair and rolls down the ramp. At the foot it knocks the trolley's turned
// wheel straight; the trolley rolls into the aisle and clips the lever of the sprinkler test valve on the first column.
// Water sheets across the aisle, and the chain splits:
//   a  the water gets under the van's wheel chock, it skates out, and the van (handbrake on one click) rolls east
//   b  the trolley runs on into the barrier cabinet on its release side; the counterweighted arm flies up into the main
// Either one brings the sprinkler main down at the booth end, and the PARK sign it carries swings off its hook over Frank.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (a) => new THREE.Vector3().fromArray(a);


export default {
  id: 4, room: 'carpark', place: 'the car park', person: 'frank', name: 'Frank', clip: 'reach',
  at: [9.2, 0.8], face: [9.0, 4.2], away: [3.0, 3.4],
  start: { a: [-0.8, 3.2], b: [-1.6, 3.5], look: [-0.2, -1.0] },
  light: { fill: 5.5, reach: 8, ambient: 1.3 },   // enough light riding with the camera that the lead is not a black shape
  look: { exposure: 1.35, fog: 0.6, bake: { walls: 1.25, columns: 1.25, dark: 1.25, ceiling: 1.25 } },   // lit by bare tubes, lifted so the far bays show
  slimKeep: ['van', 'booth', 'barrier'],   // the things the chain touches keep their true size
  cardCam: { pos: [6.0, 1.7, -2.4], look: [-6.0, 1.0, 1.0] },
  card: ['11:18 PM. The car park, basement.', 'Frank is writing up his log in the booth. Water drips somewhere in the dark.'],
  cardLine: 'Level 4, 11:18 PM',
  beds: ['hum'],
  savedFrom: 'You saved Frank from the PARK sign over his booth.',
  read: 300,   // five minutes: no task list, so the player has to look, touch things and work it out
  toys: [
    { id: 'trolley', prop: 'trolley', verb: 'look at the trolley', kind: 'look', say: [(p, q) => [[p, 'Its front wheel is turned in.'], [q, 'Knock it straight and it rolls right down the aisle.']], (p) => [[p, 'One knock and it rolls.']]] },
    { id: 'van', prop: 'van', at: [-3.2, 1.0, 0.0], reach: 1.8, verb: 'look at the van', kind: 'look', say: [(p, q) => [[q, 'Handbrake on one click. On a slope.'], [p, 'And only that chock holding it.']]] },
    { id: 'chest', prop: 'tool_chest', verb: 'open the tool chest', kind: 'look', sound: 'locked', say: [(p, q) => [[p, 'Spanners, a jack handle, everything in its slot.'], [q, 'Frank keeps a tidy chest. And a long pipe is missing from it.']]] },
    { id: 'cctv', prop: 'cctv', at: [6.2, 1.4, 2.6], reach: 1.8, verb: 'look at the camera', kind: 'look', say: [(p) => [[p, 'It looks at the barrier. Frank says the arm sticks.']]] },
    { id: 'pipes', prop: 'sprinkler_main_6', at: [4.0, 1.4, 0.0], reach: 1.6, verb: 'look up at the sprinkler main', kind: 'look', say: [(p, q) => [[p, 'The sprinkler main runs the whole length, all the way to the booth.'], [q, 'And the PARK sign hangs off it. Right over Frank.']]] },
  ],
  // the test valve on the first column is not in the room's build yet: a small red one is added here
  text: {
    goal: 'Make the car park safe for Frank. Four things: stand the wet-floor sign by the red valve, lever the van up (put the concrete block under the steel pipe, then lean on the pipe), lock the barrier arm by the booth, and talk to Frank. Then press T.',
    panel: 'A rolling flask starts it. Each small thing you do is +20 coins. T lets the night run.',
    rescue: 'Frank goes home',
    hint: 'Look for the glowing labels: the wet-floor sign, the steel pipe by the van, the barrier lock and Frank.',
    back: 'Snap back. 11:18 PM. It has not happened yet.',
    miss: 'The sign came down on Frank.',
    saved: {
      root: ['Frank wrote it up as a trolley.', 'It bounced off a sign and stopped. The valve never opened.'],
      strands: ['Frank wrote it up as a leak.', 'The van stayed put and the arm stayed down.'],
      away: ['Frank was by the lift.', 'The sign came down on an empty booth.'],
    },
  },
  clues: [
    { id: 'sign', texts: ['Something rolling down the ramp knocks the trolley into the sprinkler valve on the first column.', 'The trolley needs something in its way before the valve.', 'Carry the wet-floor sign and stand it by the red valve.'] },
    { id: 'lever', texts: ['That van is parked on a slope.', 'Its wheel chock is skewed. Water will float it right out.', 'Slide the concrete block under the pipe, close to the van, then lean on the pipe.'] },
    { id: 'lock', texts: ['Frank said the barrier arm sticks.', 'If the trolley hits the barrier on its release side, the arm flies up.', 'Throw the barrier\'s manual lock.'] },
    { id: 'frank', texts: ['Frank is sitting right under it all.', 'Find a reason to get Frank out of his booth.', 'Talk to Frank.'] },
  ],
  lost: { title: 'Frank never went home.', cause: 'Joel\'s flask, rolling down the ramp into a trolley left at the bottom.' },
  tasks: {
    // a real steel pipe over a concrete block: drag the block to the right spot under it, then lean on the far end (E)
    lever: { type: 'adjust', kind: 'An object', name: 'Lever the van up so the chock goes in', short: 'the lever', label: 'Steel pipe', what: 'lean on the pipe', todo: 'lever the van up (concrete block under the pipe, then lean on it)', at: [0.5, 0.3, -1.05], stand: [1.2, 0, -0.5], reach: 1.2, kills: 'a', sounds: ['locked'] },
    // stand the wet-floor sign in front of the valve, so the trolley hits the sign
    sign: { type: 'grab', item: 'sign', kind: 'An object', name: 'Stand the wet-floor sign by the valve', short: 'the sign', label: 'Wet-floor sign', what: 'wet-floor sign', todo: 'stand the wet-floor sign by the red valve', at: [-7.55, 0, 2.15], put: [-7.55, 0, 2.15], kills: 'root', sounds: ['slide'] },
    lock: { type: 'press', kind: 'An action', name: 'Throw the barrier\'s manual lock', short: 'the lock', label: 'Barrier lock', what: 'throw the barrier\'s lock', todo: 'lock the barrier arm by the booth', at: [7.4, 1.0, 3.35], stand: [7.4, 0, 2.3], reach: 1.6, kills: 'b', sounds: ['switch', 'locked'] },
    // he stays in the booth: you tell him what is wrong and he lets you get on with it
    frank: { type: 'talk', kind: 'A character', name: 'Tell Frank what is wrong', short: 'Frank', label: 'Frank', todo: 'talk to Frank', at: [9.2, 1.75, 0.8], stand: [8.9, 0, 2.3] },
  },
  talk: {
    open: ['Residents only after eleven. Oh, it is you two.', 'That van has been parked on a slope with one click of handbrake all week.', 'Barrier arm sticks. I keep telling them.', 'Somebody left a trolley at the bottom of the ramp again.'],
    good: ['Frank, that van is on a slope and your barrier arm sticks. Mind if we sort them out?', 'Be my guest. I am not moving till this log is done.'],
    bad: [['Frank, the sign is going to fall on you!', 'That sign has hung there for twenty years.'], ['Nice booth.', 'It is a box with a heater. Thanks.'], ['Can we park here?', 'Residents only. I just said.'], ['We saw the future, Frank.', 'And did you see me finishing this log?']],
    after: 'Still writing. You two carry on.',
  },
  say: {
    intro: (p, q) => [[p, 'The car park. Frank is in his booth, writing up the log.'], [q, 'Water dripping somewhere. Something down here is already going wrong.'],
      [p, 'Then we find it. Look at everything, from the ramp to the booth.'], [q, 'Before the clock runs out.']],
    lever: (p, q) => [[q, 'You lifted a van on your own!'], [p, 'A pipe and a block did. The chock is square now.']],
    sign: (p, q) => [[q, 'The trolley will hit the sign, not the valve.']],
    lock: (p, q) => [[q, 'Barrier arm is locked down.']],
    frank: (p, q) => [[q, 'Frank is fine with it. Let us get to work.']],
    saved: {
      root: (p, q, w) => [[w, 'Who left a trolley in my aisle?'], [p, 'Kids, probably.'], [q, 'One sign in the right place.']],
      strands: (p, q, w) => [[w, 'Is that the sprinkler valve leaking?'], [q, 'Better call it in, Frank.'], [p, 'The thread is going up. All the way up.']],
      away: (p, q, w) => [[w, 'My booth! The sign!'], [p, 'You were not in it. That is what matters.'], [q, 'Next time we stop it sooner.']],
    },
    miss: (p, q) => [[q, 'Too late. The sign came down.'], [p, 'Again. Smaller, sooner.']],
  },
  nextName: 'the studio',
  next: '/level.html?room=studio&play',

  make(room, kit) {
    const P = room.props, rest = {};
    for (const n of ['trolley', 'van', 'wheel_chock', 'park_sign', 'barrier', 'sprinkler_main_7', 'sprinkler_main_8', 'sprinkler_3']) if (P[n]) rest[n] = { p: P[n].position.clone(), q: P[n].quaternion.clone() };
    const reset = (n) => { const o = P[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
    const tilt = (o, axis, a) => { if (o) o.rotateOnWorldAxis(axis, a); };
    // the barrier model is one mesh: split its arm off (the slim strip beside the cabinet) so the arm itself swings up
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
      const part = (tris) => {
        const g = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(src.attributes)) {
          // read through getX/Y/Z/W so quantized or interleaved glTF data comes out as plain floats
          const n = a.itemSize, get = [a.getX, a.getY, a.getZ, a.getW], out = new Float32Array(tris.length * 3 * n);
          tris.forEach((i, j) => { for (let q = 0; q < 3; q++) for (let k = 0; k < n; k++) out[(j * 3 + q) * n + k] = get[k].call(a, i + q); });
          g.setAttribute(name, new THREE.BufferAttribute(out, n));
        }
        return g;
      };
      body.geometry = part(keep[0]);
      const hinge = new THREE.Vector3(7.6, 0.98, 4.41);
      const g = part(keep[1]); g.applyMatrix4(m); g.translate(-hinge.x, -hinge.y, -hinge.z);
      const mesh = new THREE.Mesh(g, body.material); mesh.castShadow = true; mesh.receiveShadow = true;
      const pivot = new THREE.Group(); pivot.position.copy(hinge); pivot.add(mesh); room.group.add(pivot);
      return pivot;
    })();
    const T = { flask: 0, trolley: 2.4, valve: 3.6, chock: 5.0, van: 5.2, barrier: 5.6, arm: 5.8, hanger: 7.6, sign: 7.8, freeze: 8.45 }   // the sign falls 2.1 m: 0.65 s;
    // the flask (Joel's, from the level before), the test valve on the first column, and the sheet of water
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.28, 20), new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.6, roughness: 0.25 }));
    flask.castShadow = true; room.group.add(flask);
    const valve = new THREE.Group();
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 12), new THREE.MeshStandardMaterial({ color: 0x8e1d1a, roughness: 0.5, metalness: 0.4 }));
    pipe.position.y = 1.85; valve.add(pipe);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 8, 20), new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.4, metalness: 0.5 }));
    wheel.position.set(0, 0.95, 0.06); valve.add(wheel);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.03), new THREE.MeshStandardMaterial({ color: 0xd2a514, roughness: 0.5, metalness: 0.4 }));
    lever.position.set(0.08, 0.95, 0.07); lever.geometry.translate(0, -0.1, 0); valve.add(lever);
    valve.position.set(-7.0, 0, 2.62); room.group.add(valve);
    // the flask stands on the last stair until someone picks it up
    const placeFlask = () => { flask.position.set(-16, 0.97 + 0.14, -2.1); flask.rotation.set(0, 0, 0); };
    placeFlask();
    const hands = { free: false };
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0x0a0d11, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.7 }));
    water.rotation.x = -Math.PI / 2; water.position.set(-5.6, 0.007, 1.0); water.scale.set(0.01, 0.01, 1); water.visible = false; room.group.add(water);
    const falls = (cut) => !cut.root && !(cut.a && cut.b);
    function pose(t, cut) {
      if (t < 0) { placeFlask(); return poseRest(t, cut); }
      const k = span(t, T.flask, T.trolley);
      const fx = -16 + 6.2 * k; flask.position.set(fx, 0.045 + 0.185 * Math.max(0, -11 - fx), -2.1 + 2.7 * k); flask.rotation.set(Math.PI / 2, 0, 0); flask.rotateY(-k * 45);
      return poseRest(t, cut);
    }
    function poseRest(t, cut) {
      const tr = reset('trolley');
      if (tr && t > T.trolley && !cut.moved.has('flask')) {
        const a = span(t, T.trolley, T.valve), b = span(t, T.valve, T.barrier);
        if (cut.root) tr.position.lerpVectors(rest.trolley.p, V([-8.05, 0, 1.75]), ease(a));   // it bumps the sign and stops
        else if (t < T.valve) tr.position.lerpVectors(rest.trolley.p, V([-7.3, 0, 2.3]), ease(a));
        else tr.position.lerpVectors(V([-7.3, 0, 2.3]), V([6.9, 0, 2.6]), b);
      }
      const open = !cut.root && t > T.valve;   // (cut.root also covers the flask taken: nothing rolls)
      lever.rotation.z = open ? -1.2 * ease(span(t, T.valve, T.valve + 0.15)) : 0;
      water.visible = open;
      if (open) { const r = 0.3 + 4.2 * ease(span(t, T.valve, T.chock + 0.4)); water.scale.set(r * 1.4, r * 0.55, 1); }
      const ch = reset('wheel_chock'); if (ch && !cut.root && !cut.a && t > T.chock - 0.4) ch.position.x += 0.6 * ease(span(t, T.chock - 0.4, T.chock));
      const van = reset('van'); if (van && !cut.root && !cut.a && t > T.van) van.position.x += 7.5 * fall(span(t, T.van, T.hanger + 0.6));
      const bar = reset('barrier');
      if (arm) arm.rotation.x = 0;
      if (bar && !cut.root && t > T.barrier) {
        if (cut.b) bar.position.y += Math.sin(t * 60) * 0.006 * (1 - span(t, T.barrier, T.barrier + 0.4));
        else { bar.position.y += Math.sin(t * 60) * 0.01 * (1 - span(t, T.barrier, T.arm + 0.4)); if (arm) { const k = span(t, T.barrier, T.arm + 0.3); arm.rotation.x = 0.62 * (k < 0.7 ? ease(k / 0.7) * 1.08 : 1.08 - 0.08 * ease((k - 0.7) / 0.3)); } }
      }
      for (const n of ['sprinkler_main_7', 'sprinkler_main_8', 'sprinkler_3']) {
        const o = reset(n); if (!o || !falls(cut) || t < T.sign - 0.2) continue;
        const f = fall(span(t, T.sign - 0.2, T.freeze)); o.position.y -= 0.6 * f * (n === 'sprinkler_main_8' ? 1 : 0.5); tilt(o, Z, -0.12 * f);
      }
      const sg = reset('park_sign');
      if (sg && falls(cut) && t > T.sign) { const f = fall(span(t, T.sign, T.freeze)); sg.position.y -= 2.1 * f; tilt(sg, X, 0.9 * f); }
    }
    const at = V;
    const events = [
      [T.flask + 0.05, () => kit.sound.play('tray')],
      [T.trolley, () => kit.sound.play('slide')],
      [T.valve, (cut) => { if (cut.root) { kit.sound.play('pans'); return; } kit.sound.play('valve'); kit.sound.play('bang'); kit.bursts.water(at([-7.0, 0.95, 2.62]), 160, 3.2, [0.4, 0.1, -0.6]); }],
      [T.valve + 0.6, (cut) => { if (!cut.root) kit.bursts.water(at([-7.0, 0.95, 2.62]), 120, 2.6, [0.6, 0.1, -0.4]); }],
      [T.chock, (cut) => { if (!cut.root && !cut.a) kit.sound.play('slide'); }],
      [T.barrier, (cut) => { if (cut.root) return; kit.sound.play('crash'); kit.bursts.sparks(at([7.2, 0.6, 2.7]), 60, 2.2); }],
      [T.arm, (cut) => { if (!cut.root && !cut.b) { kit.sound.play('bang'); kit.bursts.water(at([7.6, 2.6, 0.2]), 120, 2.4); } }],
      [T.hanger, (cut) => { if (!cut.root && !cut.a) { kit.sound.play('crash'); kit.bursts.sparks(at([4.3, 2.6, 0]), 80, 2.6); } }],
      [T.sign, (cut) => { if (falls(cut)) { kit.sound.play('peg'); kit.bursts.water(at([8.6, 2.6, 0.2]), 200, 2.8); } }],
      [T.freeze, (cut) => { if (falls(cut)) { kit.sound.play('crash'); kit.bursts.impact(at([9.2, 0.4, 0.7]), 1.3); } }],
    ];
    const film = [
      { dur: 1.2, lens: 24, chain: [-0.3, 0.0], cam: { pos: [6.0, 1.7, -2.4], look: [-6.0, 1.0, 1.0] }, shake: 0.02, sounds: ['bang'], caption: 'A vision. 11:18 PM, the car park in the basement.' },
      { dur: 1.8, lens: 50, chain: [0, 0.3], cam: { pos: [8.7, 1.6, 2.3], look: [9.2, 1.55, 0.8] }, to: { pos: [8.75, 1.6, 2.2], look: [9.2, 1.55, 0.8] }, caption: 'Frank, at the booth, writing up his log. Back to the aisle.' },
      { dur: 2.2, lens: 35, chain: [T.flask, T.trolley], cam: { pos: [-11.2, 0.5, -0.4], look: [-14.6, 0.7, -1.6] }, to: { pos: [-10.9, 0.6, -0.6], look: [-9.6, 0.2, 0.8] }, sounds: ['slide'], voice: 'I am patient. I always start small.', caption: 'It starts with Joel\'s flask, rolling down the ramp from the stairs.' },
      { dur: 1.4, lens: 28, chain: [T.trolley, T.valve + 0.3], cam: { pos: [-6.0, 1.6, -0.4], look: [-8.2, 0.4, 1.8] }, sounds: ['slide'], caption: 'It knocks a trolley loose. The trolley clips the sprinkler test valve open.' },
      { dur: 1.2, lens: 35, chain: [T.chock - 0.5, T.chock + 0.1], cam: { pos: [0.2, 1.1, 1.2], look: [-1.6, 0.2, -0.7] }, caption: 'One: the water floats the chock out from under the van\'s wheel.' },
      { dur: 1.5, lens: 24, chain: [T.van, T.van + 1.4], cam: { pos: [3.0, 1.0, -2.4], look: [-3.0, 1.0, -1.25] }, sounds: ['slide'], caption: 'The van starts to roll.' },
      { dur: 1.2, lens: 28, chain: [T.barrier - 0.3, T.arm + 0.4], cam: { pos: [4.6, 1.5, 0.6], look: [7.4, 1.4, 3.0] }, sounds: ['bang'], caption: 'Two: the trolley hits the barrier. The arm flies up into the sprinkler main.' },
      { dur: 1.3, lens: 28, chain: [T.arm + 0.5, T.hanger], cam: { pos: [5.5, 1.3, 2.6], look: [8.5, 2.5, 0.2] }, caption: 'The main shakes loose of its hangers.' },
      { dur: 1.9, lens: 24, chain: [T.sign - 0.1, T.sign + 0.35], ease: 'ramp', cam: { pos: [8.4, 0.6, -0.6], look: [9.2, 1.9, 0.6] }, sounds: ['peg'], voice: 'No one leaves.', caption: 'The PARK sign swings off its hook, over Frank.' },
      { dur: 0.6, lens: 50, chain: [T.sign + 0.35, T.sign + 0.45], cam: { pos: [8.8, 1.6, 2.0], look: [9.2, 1.6, 0.8] }, caption: '' },
    ];
    function live(cut) {
      const F = falls(cut), s = [];
      if (cut.moved.has('flask')) {   // the first link taken away: nothing rolls, and the night is only a night
        s.push({ dur: 2.4, lens: 35, chain: [0, 1.2], cam: { pos: [-11.2, 0.5, -0.4], look: [-14.6, 0.7, -1.6] }, caption: 'The last stair is empty. Nothing comes down the ramp.' });
        s.push({ dur: 2.0, lens: 28, chain: [1.2, 2.2], cam: { pos: [-6.0, 1.6, -0.4], look: [-8.2, 0.4, 1.8] }, caption: 'The trolley stays where it is. The valve stays shut.' });
        s.push({ dur: 2.4, lens: 50, chain: [2.2, 2.4], cam: { pos: [8.7, 1.6, 2.3], look: [9.2, 1.55, 0.8] }, caption: 'Frank turns a page.' });
        return s;
      }
      s.push({ dur: 2.4, lens: 35, chain: [0, T.trolley], cam: { pos: [-11.2, 0.5, -0.4], look: [-14.6, 0.7, -1.6] }, to: { pos: [-10.9, 0.6, -0.6], look: [-9.6, 0.2, 0.8] }, caption: 'The flask comes down the ramp.' });
      s.push({ dur: 1.4, lens: 28, chain: [T.trolley, T.valve + 0.2], cam: { pos: [-6.0, 1.6, -0.4], look: [-8.2, 0.4, 1.8] }, caption: cut.root ? 'The trolley rolls, and glances off your wet-floor sign.' : 'The trolley rolls and clips the valve open.' });
      if (cut.root) {
        s.push({ dur: 2.2, lens: 35, chain: [T.valve + 0.2, T.valve + 1.6], cam: { pos: [-6.0, 1.6, -0.4], look: [-8.0, 0.4, 1.9] }, caption: 'The valve never opens. No water. Nothing else moves.' });
        s.push({ dur: 2.4, lens: 50, chain: [T.valve + 1.6, T.valve + 1.8], cam: { pos: [8.7, 1.6, 2.3], look: [9.2, 1.55, 0.8] }, caption: 'Frank turns a page.' });
        return s;
      }
      s.push({ dur: 1.5, lens: 50, chain: [T.chock - 0.6, T.van + 0.4], cam: { pos: [-0.2, 0.6, 1.2], look: [-1.8, 0.3, -0.6] }, caption: cut.a ? 'The water reaches the van, but its wheel is held. It stays put.' : 'The chock skates out. The van starts to roll.' });
      s.push({ dur: 1.3, lens: 28, chain: [T.barrier - 0.4, T.arm + 0.4], cam: { pos: [4.6, 1.5, 0.6], look: [7.4, 1.4, 3.0] }, caption: cut.b ? 'The trolley hits the barrier, but the arm is locked down.' : 'The trolley hits the barrier. The arm flies up into the main.' });
      if (!F) {
        s.push({ dur: 2.4, lens: 50, chain: [T.arm + 0.3, T.arm + 0.5], cam: { pos: [8.7, 1.6, 2.3], look: [9.2, 1.55, 0.8] }, caption: 'The main holds. Frank looks up at the noise, then back at his log.' });
        return s;
      }
      if (!cut.a) s.push({ dur: 1.4, lens: 24, chain: [T.arm + 0.4, T.hanger + 0.1], cam: { pos: [3.0, 1.0, -2.4], look: [1.0, 1.4, -0.6] }, shake: 0.015, caption: 'The van\'s high roof catches the main\'s hanger.' });
      s.push({ dur: cut.away ? 1.4 : 2.0, lens: 24, chain: [T.sign - 0.2, T.freeze], ease: cut.away ? undefined : 'ramp', cam: { pos: [7.6, 0.7, -0.9], look: [9.2, 1.8, 0.6] }, shake: 0.01, caption: cut.away ? 'The sign comes down on an empty booth.' : 'The main drops. The sign swings off its hook.' });
      if (cut.away) s.push({ dur: 2.2, lens: 35, chain: [T.freeze, T.freeze], cam: { pos: [0.6, 1.6, 0.6], look: [3.0, 1.4, 3.4] }, caption: 'Frank is by the lift, staring.' });
      return s;
    }
    // The car park's own skill: the lever. A steel pipe under the van's front, over a concrete block you slide along it.
    // Push down on the far end. Too far from the van and you cannot move it; too close and it barely lifts. Find the
    // spot where one person's weight lifts a van just enough for Tanu to kick the chock in square.
    const LV = { load: [-0.95, -1.05], len: 2.4, y0: 0.1, top: 0.2, push: 160, van: 650, travel: 0.62, need: 0.03, dL: 0.75 };
    const steelM = new THREE.MeshStandardMaterial({ color: 0xc4c8ce, metalness: 0.7, roughness: 0.3, emissive: new THREE.Color(0.05, 0.05, 0.06) });
    const lvPivot = new THREE.Group(); room.group.add(lvPivot);
    const lvPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, LV.len, 14), steelM);
    lvPipe.rotation.z = Math.PI / 2; lvPipe.castShadow = true; lvPivot.add(lvPipe);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.3, 14), new THREE.MeshStandardMaterial({ color: 0xd2a514, roughness: 0.6 }));
    grip.rotation.z = Math.PI / 2; lvPivot.add(grip);
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.22, LV.top, 0.3), new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95 }));
    block.castShadow = block.receiveShadow = true; room.group.add(block);
    const blockRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.01, 8, 36), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.4, 1.0), transparent: true, opacity: 0, depthWrite: false, fog: false }));
    blockRing.rotation.x = Math.PI / 2; room.group.add(blockRing);
    const lv = { dL: LV.dL, p: 0, lift: 0, won: 0, tried: 0, scrape: 0 };
    const vanPivot = V([-4.6, 0, -1.25]);
    const lvState = () => {
      const dP = LV.len - lv.dL;
      return { dP, moment: (LV.push * dP) / (LV.van * lv.dL), lift: (LV.travel * lv.dL) / dP };
    };
    function placeLever() {
      const fx = LV.load[0] + lv.dL, z = LV.load[1];
      if (!hands.free) block.position.set(fx, LV.top / 2, z);
      blockRing.position.set(fx, 0.02, z);
      // the pipe rests on the block with its load end under the van; pushing the far end down turns it about the block
      const r0 = Math.atan2(LV.top - LV.y0, lv.dL);
      const dP = LV.len - lv.dL, a = r0 - Math.asin(Math.min(0.95, lv.p / dP));
      lvPivot.position.set(fx, LV.top + 0.028, z);
      lvPivot.rotation.set(0, 0, -a);
      lvPipe.position.set(LV.len / 2 - lv.dL, 0, 0);
      grip.position.set(dP - 0.15, 0, 0);
      lv.lift = Math.max(0, Math.sin(r0 - a) * lv.dL - 0.0);
    }
    function tiltVan(h) {   // the front comes up by h (shown a little larger so you can see it), about the rear wheels
      const van = P.van, r = rest.van; if (!van || !r) return;
      const th = (h * 1.6) / 3.2, off = r.p.clone().sub(vanPivot).applyAxisAngle(Z, th);
      van.position.copy(vanPivot).add(off);
      van.quaternion.setFromAxisAngle(Z, th).multiply(r.q);
    }
    const leverSkill = {
      reset() { Object.assign(lv, { dL: LV.dL, p: 0, lift: 0, won: 0, tried: 0, scrape: 0 }); placeLever(); },
      enter(c) { c.ui.show('The lever', 'W/S slides the block. Hold E to push down. Mouse looks around. Q steps away.'); c.ui.say('A van is two tonnes. You weigh 75 kilos. Put the block in the right place and that is enough.'); },
      exit() { lv.p = 0; placeLever(); tiltVan(0); blockRing.material.opacity = 0; },
      update(dt, c) {
        if (lv.won) { lv.won += dt; if (lv.won > 0.5 && lv.won - dt <= 0.5) { const ch = P.wheel_chock; if (ch) { ch.position.x -= 0.22; c.bursts.dust(ch.position.clone(), 60, 1.4); } c.sound.play('locked'); c.sound.play('switch'); c.ui.say('Tanu kicks the chock in square. Ease it down. The van sits on it.'); } if (lv.won > 1.0) { lv.p = Math.max(0, lv.p - dt * 0.5); placeLever(); tiltVan(lv.lift); } return lv.won > 2.6 ? 'won' : null; }
        const s = lvState();
        const pushing = c.input.down('KeyE');
        if (!pushing) {
          const dir = (c.input.down('KeyW') ? -1 : 0) + (c.input.down('KeyS') ? 1 : 0);   // W: toward the van
          if (dir && lv.p < 0.01) { lv.dL = THREE.MathUtils.clamp(lv.dL + dir * 0.28 * dt, 0.1, 1.2); lv.scrape -= dt; if (lv.scrape <= 0) { lv.scrape = 0.35; c.sound.play('slide', 0.2); } c.ui.say('Slide the block until both bars turn green, then hold E.'); }
          lv.p = Math.max(0, lv.p - dt * 1.2);
        } else {
          if (!lv.tried) { lv.tried = 1; c.player.play('reach', { once: true }); }
          if (s.moment < 1) {   // the van wins: the pipe flexes and stops
            lv.p = Math.min(0.02 + 0.015 * Math.sin(performance.now() / 40), LV.travel);
            c.ui.say('It will not move. The block is too far from the van: slide it closer (W).');
          } else {
            lv.p = Math.min(LV.travel, lv.p + dt * 0.75);
            if (lv.p >= LV.travel - 1e-3) {
              if (s.lift >= LV.need) { lv.won = 0.001; c.slow(0.8, 0.3); c.ui.big('LIFTED'); c.sound.play('bang'); c.bursts.dust(V([LV.load[0], 0.15, LV.load[1]]), 80, 1.6); }
              else c.ui.say(`It lifts ${(s.lift * 100).toFixed(1)} cm. The chock needs 4.5. Slide the block away from the van a little (S).`);
            }
          }
        }
        placeLever(); tiltVan(lv.lift * (s.moment >= 1 ? 1 : 0));
        c.ui.gauges([
          { label: `Your push vs the van: ${s.moment >= 1 ? 'enough' : 'not enough'}`, value: s.moment / 2, mark: 0.5, good: s.moment >= 1 },
          { label: `Lift at the wheel: ${(s.lift * 100).toFixed(1)} of 4.5 cm`, value: s.lift / (LV.need * 2), mark: 0.5, good: s.lift >= LV.need },
        ]);
        return null;
      },
      frame(dt, time, on) { blockRing.material.opacity = on && !lv.won ? 0.4 + 0.3 * Math.sin(time * 5) : 0; },
    };
    leverSkill.reset();
    // the block starts a few steps away, past the far end of the pipe: carrying it to the ring is the job
    block.position.set(2.1, LV.top / 2, -1.6);
    // ------------------------------------------------------------ hands on
    // the pipe rests on the concrete block wherever the player drags it; leaning on the far end (E) lifts the van
    // only when the block is close enough to the van for a person to win, and far enough for the lift to clear the chock
    const press = { k: -1, good: false };
    const blockUnder = () => {
      const dz = Math.abs(block.position.z - LV.load[1]), dL = block.position.x - LV.load[0];
      return dz < 0.3 && dL > 0.05 && dL < 1.6 ? dL : null;
    };
    const lay = () => {   // no block under it: the pipe lies flat on the floor
      lvPivot.position.set(LV.load[0] + 0.75, 0.034, LV.load[1]); lvPivot.rotation.set(0, 0, 0);
      lvPipe.position.set(LV.len / 2 - 0.75, 0, 0); grip.position.set(LV.len - 0.75 - 0.15, 0, 0); lv.lift = 0;
    };
    const adjust = {
      lever() {
        const dL = blockUnder();
        if (dL === null) { kit.sound.play('slide', 0.3); return { good: false, line: 'The pipe just lies there. It needs something to pivot on. Drag the concrete block under it.' }; }
        lv.dL = dL; const st2 = lvState();
        press.k = 0; press.good = st2.moment >= 1 && st2.lift >= LV.need;
        if (st2.moment < 1) { kit.sound.play('locked', 0.3); return { good: false, line: 'It will not budge. The block is too far from the van. Push it closer.' }; }
        if (st2.lift < LV.need) { kit.sound.play('slide', 0.3); return { good: false, line: 'It lifts, but not enough. Move the block back from the van a little.' }; }
        return { good: true, line: 'It is up! I kicked the chock in square.' };
      },
    };
    function frame(dt, time, c) {
      if (!(c.phase === 'read' || c.phase === 'card')) return;
      if (press.k < 0) {
        const dL = blockUnder();
        if (dL === null) lay(); else { lv.dL = dL; lv.p = 0; placeLever(); }
        return;
      }
      press.k += dt;
      const k = press.k, up = press.good ? 1 : 0.06;
      lv.p = LV.travel * up * (k < 0.6 ? ease(k / 0.6) : k < 1.2 ? 1 : 1 - ease(Math.min(1, (k - 1.2) / 0.6)));
      placeLever(); tiltVan(press.good ? lv.lift : 0);
      if (press.good && k >= 0.6 && k - dt < 0.6) { const ch = P.wheel_chock; if (ch) { ch.position.x -= 0.22; kit.bursts.dust(ch.position.clone(), 60, 1.4); } kit.sound.play('bang'); }
      if (k >= 1.8) { press.k = -1; tiltVan(0); }
    }
    hands.items = {
      sign: P.wet_sign ? { o: P.wet_sign, mass: 2.5, name: 'the wet-floor sign', hold: 0.45, high: 0.4, friction: 0.9, knock: 'slide' } : null,
      // the lever needs it, so it wears a badge until it sits in its ring (placed)
      block: { o: block, mass: 18, name: 'the concrete block', hold: 0.4, high: 0.35, knock: 'bang', for: 'lever', placed: (h) => { const c = h.centreOf(h.byId.block); return h.held !== h.byId.block && Math.hypot(c.x - (LV.load[0] + 0.28), c.z - LV.load[1]) < 0.06; } },
    };
    if (!hands.items.sign) delete hands.items.sign;
    const SIGN_AT = V([-7.55, 0, 2.15]), tmpV = new THREE.Vector3();
    // where the block works: a painted ring on the floor under the pipe. Set the block down near it and it settles there
    const SWEET = V([LV.load[0] + 0.28, LV.top / 2, LV.load[1]]);
    const sweetRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.2, 0.5), transparent: true, opacity: 0.55, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    sweetRing.rotation.x = -Math.PI / 2; sweetRing.position.set(SWEET.x, 0.012, SWEET.z); room.group.add(sweetRing);
    const snapBlock = (h) => {
      const b = h.byId.block; if (!b) return;
      const c = h.centreOf(b), d = Math.hypot(c.x - SWEET.x, c.z - SWEET.z);
      sweetRing.visible = !(d < 0.06);
      if (h.held !== b && d > 0.06 && d < 0.6 && c.y < 0.4) { h.place(b, SWEET); kit.sound.play('bang', 0.4); kit.bursts.dust(SWEET.clone(), 30, 0.8); }
    };
    hands.judge = (h) => {
      const out = {}, sg = h.byId.sign;
      snapBlock(h);
      if (sg) { const c = h.centreOf(sg); const up = tmpV.set(0, 1, 0).applyQuaternion(sg.o.quaternion).y; out.sign = h.held !== sg && Math.hypot(c.x - SIGN_AT.x, c.z - SIGN_AT.z) < 1.0; void up; }   // standing or knocked flat, it is in the trolley's way
      return out;
    };
    hands.free = true;
    const failure = (cut) => [
      { text: 'The PARK sign swung off its hook, over Frank\'s booth.', t: T.sign + 0.1, cam: { pos: [8.4, 0.6, -0.6], look: [9.2, 1.9, 0.6] } },
      { text: 'The sprinkler main shook loose of its hangers.', t: T.arm + 0.6, cam: { pos: [5.5, 1.3, 2.6], look: [8.5, 2.5, 0.2] } },
      cut.b ? { text: 'You locked the barrier arm, so the trolley only rattled it.', t: T.arm + 0.2, cam: { pos: [4.6, 1.5, 0.6], look: [7.4, 1.4, 3.0] } }
        : { text: 'The trolley hit the barrier, and its arm flew up into the main.', t: T.arm + 0.2, cam: { pos: [4.6, 1.5, 0.6], look: [7.4, 1.4, 3.0] } },
      cut.a ? { text: 'You chocked the van. It stayed put.', t: T.chock, cam: { pos: [0.2, 1.1, 1.2], look: [-1.6, 0.2, -0.7] } }
        : { text: 'Water floated the chock out. The van rolled into the main\'s hanger.', t: T.chock, cam: { pos: [0.2, 1.1, 1.2], look: [-1.6, 0.2, -0.7] } },
      { text: 'The trolley clipped the sprinkler test valve open.', t: T.valve, cam: { pos: [-6.0, 1.6, -0.4], look: [-8.2, 0.4, 1.8] } },
      { text: 'It began with Joel\'s flask, rolling down the ramp into a trolley.', t: 1.2, cam: { pos: [-11.2, 0.5, -0.4], look: [-12.9, 0.5, -1.0] } },
    ];
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), film, live, events, skills: { lever: leverSkill }, failure, hands, adjust, frame };
  },
};
