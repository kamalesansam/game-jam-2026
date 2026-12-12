import * as THREE from 'three';

// Level 3. The gym, ninth floor, 11:16 PM. Joel. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 3.
// The chain: a cotter pin drops out of the parked weight stack. The stack slams, the cable whips, the handle bats the
// medicine ball under the running treadmill, which jams and bucks. Two strands then:
//   a  the bucking walks Joel's steel flask off the console; it rolls a line of water under the ring light, which falls
//      into it live: a dead short
//   b  the jammed motor pulls four times its current into the stuck main breaker
// Either one slams the breaker, the air handler restarts with a thump, and the light rail's worn fixings walk out over
// the platform where Joel is training.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (a) => new THREE.Vector3().fromArray(a);

// The rack GLB came apart in conversion (every mesh was rescaled on its own, so the dumbbells float through the
// shelves). Build a clean two-tier rack with graded hex dumbbells in its place.
function rebuildRack(room) {
  const prop = room.props.dumbbell_rack; if (!prop || prop.userData.rebuilt) return;
  prop.userData.rebuilt = true;
  prop.traverse((o) => { if (o.isMesh) o.visible = false; });
  const g = new THREE.Group(); g.position.copy(prop.position); g.quaternion.copy(prop.quaternion); prop.parent.add(g);
  const steel = new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0.8, roughness: 0.45 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141517, metalness: 0, roughness: 0.75 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc2c6cc, metalness: 1, roughness: 0.22 });
  const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const W = 1.42, D = 0.42;
  for (const x of [-W / 2, W / 2]) {                       // the two end frames
    box(0.05, 0.92, 0.05, steel, x, 0.46, 0.06);
    box(0.06, 0.04, 0.62, steel, x, 0.02, 0);
    box(0.07, 0.02, 0.07, rubber, x, 0.93, 0.06);
  }
  const tiers = [{ h: 0.36, n: 5, r0: 0.085, r1: 0.066 }, { h: 0.74, n: 6, r0: 0.062, r1: 0.046 }];
  for (const t of tiers) {
    const tier = new THREE.Group(); tier.position.set(0, t.h, 0); tier.rotation.x = -0.24; g.add(tier);
    box(W + 0.05, 0.016, D, steel, 0, 0, 0, tier);         // the tray
    box(W + 0.05, 0.04, 0.025, steel, 0, 0.02, -D / 2, tier); // front lip
    box(W + 0.05, 0.04, 0.025, steel, 0, 0.02, D / 2, tier);  // back lip
    const rs = Array.from({ length: t.n }, (_, i) => t.r0 + (t.r1 - t.r0) * i / (t.n - 1));
    const gap = (W - 0.08 - rs.reduce((a, r) => a + 2 * r, 0)) / (t.n - 1);
    let x = -W / 2 + 0.04;
    for (const r of rs) {
      x += r;
      const L = 0.28 + r * 0.9, w = 0.05 + r * 0.55, y = 0.008 + r * Math.cos(Math.PI / 6) + 0.004;
      const bell = new THREE.Group(); bell.position.set(x, y, 0); tier.add(bell);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, L - 2 * w + 0.02, 14), chrome);
      handle.rotation.x = Math.PI / 2; handle.castShadow = true; bell.add(handle);
      for (const s of [-1, 1]) {
        const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 6), rubber);
        head.rotation.set(Math.PI / 2, 0, 0); head.rotateY(Math.PI / 6); head.position.z = s * (L / 2 - w / 2);
        head.castShadow = head.receiveShadow = true; bell.add(head);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.006, 20), chrome);
        cap.rotation.x = Math.PI / 2; cap.position.z = s * (L / 2 + 0.002); bell.add(cap);
      }
      x += r + gap;
    }
  }
}

// The gym's own skill: the heavy bag. A swing is built from small pushes, each one given just as the bag comes back to
// you and turns. Push at the wrong moment and it fights you. Five or six good ones and its swing reaches the treadmill's
// red stop button and smashes it in: the treadmill is dead before the night starts, so the ball has nothing to jam.
const BAG = { pivot: [-0.55, 3.55, -2.95], length: 2.3, hit: -0.35, push: 0.27 };

export default {
  id: 3, room: 'gym', place: 'the gym', person: 'joel', name: 'Joel', clip: 'reach',
  at: [1.2, -0.1], face: [1.0, -0.7], away: [2.6, 3.1],
  start: { a: [-3.1, 3.2], b: [-2.3, 3.4], look: [0.5, -1.5] },
  cardCam: { pos: [-3.0, 1.6, 3.6], look: [0.6, 1.2, -1.2] },
  card: ['11:16 PM. The gym, ninth floor.', 'Joel trains late with his music up. He has not looked up in an hour.'],
  cardLine: 'Level 3, 11:16 PM',
  beds: ['hum', 'rain'],
  read: 75,
  text: {
    panel: 'A pin the size of a nail starts it. Each small thing you do is +20 coins. Enter lets the night run.',
    rescue: 'Joel walks out of the gym',
    hint: 'Look for the glowing labels: the heavy bag, the flask, the plug, the breaker and Joel.',
    back: 'Snap back. 11:16 PM. It has not happened yet.',
    miss: 'The rail came down on Joel.',
    saved: {
      root: ['Joel never looked up.', 'The bag had already stopped the treadmill. The ball just bumped it.'],
      strands: ['Joel blamed the tripod.', 'No short, no surge. The breaker held.'],
      away: ['Joel was at the door.', 'The rail came down on an empty platform.'],
    },
  },
  tasks: {
    bag: { type: 'skill', kind: 'The small push', name: 'Swing the heavy bag into the stop button', short: 'the bag', label: 'Heavy bag', what: 'push the heavy bag in time with its swing', at: [0.05, 1.25, -2.95], stand: [0.6, 0, -2.6], reach: 1.4, kills: 'root' },
    flask: { type: 'carry', kind: 'An object', name: 'Take Joel\'s flask off the treadmill', short: 'the flask', label: 'Steel flask', what: 'steel flask', prop: 'flask', to: [-1.9, 0, 2.7], kills: 'a', sound: 'tray' },
    plug: { type: 'press', kind: 'An action', name: 'Unplug the ring light', short: 'the plug', label: 'Ring light plug', what: 'pull the ring light\'s plug', at: [4.92, 0.32, -2.55], stand: [4.22, 0, -2.55], kills: 'a', sounds: ['cut'] },
    breaker: { type: 'press', kind: 'An action', name: 'Free the stuck breaker', short: 'the breaker', label: 'Main breaker', what: 'work the stuck breaker free', at: [4.98, 1.45, 1.7], stand: [4.23, 0, 1.7], kills: 'b', sounds: ['switch', 'locked'] },
    joel: { type: 'talk', kind: 'A character', name: 'Talk Joel off the platform', short: 'Joel', label: 'Joel', kills: 'away' },
  },
  talk: {
    open: ['Hey. Give me two more sets, I am nearly done.', 'That treadmill has been running on its own all night.', 'Mind the flask, it is open.', 'Did the lights just flicker?'],
    good: ['Joel, the night desk is calling for you. Something about your car.', 'My car? Ugh. Fine, I will go see.'],
    bad: [['Joel, the ceiling is about to fall on you!', 'Sure it is. Two more sets.'], ['Nice form.', 'Thanks. Now let me finish.'], ['Can I borrow your flask?', 'Get your own water.'], ['We saw the future. Move.', 'You two need sleep.']],
    after: 'Desk says it was nothing. I will wait by the door till you two are done.',
  },
  say: {
    intro: (p, q) => [[p, 'The gym. Same vision: a pin, a ball, a treadmill, and the rail comes down on Joel.'], [q, 'Everything here starts with that tiny pin.'],
      [p, 'Then small things stop it. That heavy bag hangs right by the treadmill\'s stop button.'], [q, 'Seventy-five seconds. Go.']],
    bag: (p, q) => [[q, 'Little pushes, and it smashed the stop button!'], [p, 'Treadmill is dead. Nothing for the ball to jam.']],
    flask: (p, q) => [[q, 'No flask, no water under that ring light.']],
    plug: (p, q) => [[p, 'Ring light is unplugged. If it falls, it falls dark.']],
    breaker: (p, q) => [[q, 'Breaker is free. It will trip clean now, no slam.']],
    joel: (p, q) => [[q, 'He is off the platform.']],
    saved: {
      root: (p, q, w) => [[w, 'Did the stack just drop? Weird.'], [p, 'Just the pin, Joel. All fine.'], [q, 'A few small pushes. That is all it took.']],
      strands: (p, q, w) => [[w, 'Who knocked my tripod over?'], [q, 'It was like that when we came in.'], [p, 'The thread is still moving. Downstairs.']],
      away: (p, q, w) => [[w, 'What was that crash?!'], [p, 'The light rail. You were not under it.'], [q, 'Next time we stop it sooner.']],
    },
    miss: (p, q) => [[q, 'Too late. The rail came down.'], [p, 'Again. Stop it small this time.']],
  },
  next: '/level.html?room=carpark&play',

  make(room, kit) {
    rebuildRack(room);
    const P = room.props, rest = {};
    for (const n of ['medicine_ball', 'flask', 'ring_light', 'treadmill', 'track_spot_0', 'track_spot_1', 'track_spot_2', 'lat_pulldown']) if (P[n]) rest[n] = { p: P[n].position.clone(), q: P[n].quaternion.clone() };
    const reset = (n) => { const o = P[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
    const tilt = (o, axis, a) => { if (o) o.rotateOnWorldAxis(axis, a); };
    const lights = Object.values(room.lights), base = lights.map((l) => l.color.clone()), red = new THREE.Color(1, 0.06, 0.04);
    const T = { pin: 0, stack: 0.6, ball: 0.7, tread: 1.6, flask: 2.2, tripod: 5.0, plug: 5.8, breaker: 5.9, rail: 6.9, freeze: 7.4 };
    // the water line behind the rolling flask
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22), new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.75 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.006; water.visible = false; room.group.add(water);
    const falls = (cut) => !cut.root && !(cut.a && cut.b);
    function pose(t, cut) {
      const flaskHere = !cut.moved.has('flask');
      const shake = t > T.stack && t < T.stack + 0.4 ? Math.sin(t * 90) * 0.01 : 0;
      const lp = reset('lat_pulldown'); if (lp) lp.position.x += shake;
      const ball = reset('medicine_ball');
      if (ball && t > T.ball) {
        const k = ease(span(t, T.ball, T.tread));
        ball.position.lerpVectors(rest.medicine_ball.p, cut.root ? V([-2.3, 0, -1.95]) : V([-2.6, 0, -1.8]), k);
        if (cut.root && t > T.tread) ball.position.z += 0.25 * ease(span(t, T.tread, T.tread + 0.8));   // it bumps the dead machine and rolls back
        tilt(ball, X, -k * 9);
      }
      const tr = reset('treadmill'); if (tr && !cut.root && t > T.tread) { tr.position.x += Math.sin(t * 45) * 0.012; tr.position.z += Math.max(0, Math.sin(t * 13)) * 0.01; }
      water.visible = false;
      if (flaskHere) {
        const fl = reset('flask');
        if (fl && !cut.root && t > T.flask) {
          const drop = span(t, T.flask, T.flask + 0.35), roll = span(t, T.flask + 0.35, T.tripod + 0.6);
          fl.position.y = rest.flask.p.y * (1 - fall(drop)) + 0.04 * fall(drop);
          fl.position.x = rest.flask.p.x + 6.4 * roll; fl.position.z = -3.35;
          tilt(fl, Z, Math.PI / 2); tilt(fl, X, roll * 30);
          if (roll > 0) { const x0 = rest.flask.p.x, x1 = fl.position.x; water.visible = true; water.scale.x = Math.max(0.01, x1 - x0); water.position.set((x0 + x1) / 2, 0.006, -3.3); }
        }
      }
      const ring = reset('ring_light'); if (ring && flaskHere && !cut.root) tilt(ring, X, -1.35 * fall(span(t, T.tripod, T.plug)));
      const isRed = falls(cut) && t > T.breaker;
      lights.forEach((l, i) => l.color.copy(isRed ? red : base[i]));
      for (let i = 0; i < 3; i++) {
        const sp = reset('track_spot_' + i); if (!sp) continue;
        if (!falls(cut)) continue;
        const k = fall(span(t, T.rail, T.freeze)), w = (2 - i) / 2;   // the west end lets go first
        sp.position.y -= 3.0 * k * (0.55 + 0.45 * w); tilt(sp, Z, 0.5 * k * w);
        if (t > T.breaker && t < T.rail) sp.position.x += Math.sin(t * 70) * 0.006;
      }
    }
    const at = (a) => V(a);
    const events = [
      [T.stack, () => { kit.sound.play('bang'); kit.bursts.dust(at([-4.0, 0.3, 0.6]), 60, 1.2); }],
      [T.ball, () => kit.sound.play('slide')],
      [T.tread, (cut) => { if (cut.root) { kit.sound.play('locked'); return; } kit.sound.play('surge'); kit.bursts.sparks(at([-2.6, 0.2, -2.2]), 30, 1.5); }],
      [T.flask, (cut) => { if (!cut.root && !cut.moved.has('flask')) kit.sound.play('tray'); }],
      [T.plug, (cut) => {
        if (cut.root || cut.moved.has('flask')) return;
        kit.sound.play('crash');
        if (cut.a) { kit.bursts.water(at([3.7, 0.1, -2.9]), 60, 1.6); return; }   // the plug is out: it only splashes
        kit.sound.play('spark'); kit.bursts.sparks(at([3.7, 0.15, -2.9]), 140, 3.6); kit.bursts.water(at([3.7, 0.1, -2.9]), 70, 2.0);
      }],
      [T.breaker, (cut) => { if (!falls(cut)) { kit.sound.play('switch'); return; } kit.sound.play('surge'); kit.sound.play('bang'); kit.bursts.sparks(at([4.9, 1.45, 1.7]), 90, 2.6); }],
      [T.rail, (cut) => { if (falls(cut)) { kit.sound.play('peg'); kit.bursts.dust(at([1.0, 3.5, -0.6]), 50, 0.8); } }],
      [T.freeze - 0.12, (cut) => { if (falls(cut)) { kit.sound.play('crash'); kit.bursts.impact(at([1.0, 0.3, -0.6]), 1.3); } }],
    ];
    // the vision, shot by shot, with what the seer sees spelled out underneath
    const film = [
      { dur: 1.1, lens: 24, chain: [-0.2, 0.1], cam: { pos: [-3.0, 1.6, 3.6], look: [0.6, 1.2, -1.2] }, shake: 0.02, sounds: ['surge'], caption: 'A vision. 11:16 PM, the gym on the ninth floor.' },
      { dur: 1.8, lens: 50, chain: [0.1, 0.3], cam: { pos: [1.9, 1.6, -1.6], look: [1.2, 1.45, -0.1] }, to: { pos: [1.8, 1.6, -1.45], look: [1.2, 1.45, -0.1] }, caption: 'Joel, training alone. Music up, back to everything.' },
      { dur: 2.0, lens: 85, chain: [-0.1, T.stack + 0.1], ease: 'ramp', cam: { pos: [-3.2, 1.0, 0.9], look: [-4.0, 0.9, 0.6] }, sounds: ['drop'], caption: 'It starts with a cotter pin, smaller than a nail, sliding out of the weight stack.' },
      { dur: 1.4, lens: 35, chain: [T.ball, T.tread + 0.2], cam: { pos: [-1.4, 0.6, -0.4], look: [-2.8, 0.3, -1.6] }, sounds: ['slide'], caption: 'The stack slams. The handle bats the medicine ball under the running treadmill.' },
      { dur: 1.2, lens: 50, chain: [T.tread + 0.3, T.flask + 0.4], cam: { pos: [-1.2, 1.3, -2.0], look: [-2.4, 1.0, -3.2] }, sounds: ['tray'], caption: 'It jams and bucks. The chain splits in two.' },
      { dur: 1.6, lens: 135, chain: [T.flask + 0.6, T.tripod], cam: { pos: [4.6, 0.25, -3.2], look: [-2.0, 0.1, -3.35] }, sounds: ['slide'], caption: 'One: Joel\'s open flask rolls a line of water toward the ring light.' },
      { dur: 1.3, lens: 50, chain: [T.tripod, T.plug], cam: { pos: [2.4, 1.3, -1.6], look: [3.7, 1.0, -2.75] }, sounds: ['spark'], caption: 'The light falls in, still plugged in.' },
      { dur: 1.3, lens: 24, chain: [T.breaker - 0.1, T.rail - 0.3], cam: { pos: [-3.5, 2.6, 3.3], look: [1.0, 1.5, -1.0] }, sounds: ['surge'], caption: 'Two: the jammed motor overloads the stuck main breaker. It slams.' },
      { dur: 1.9, lens: 24, chain: [T.rail - 0.1, T.rail + 0.35], ease: 'ramp', cam: { pos: [2.0, 0.6, 0.8], look: [1.0, 2.6, -0.6] }, to: { pos: [2.0, 0.6, 0.8], look: [1.0, 3.3, -0.6] }, sounds: ['peg'], caption: 'The light rail\'s worn fixings walk out, right over Joel.' },
      { dur: 0.6, lens: 50, chain: [T.rail + 0.35, T.rail + 0.45], cam: { pos: [1.5, 1.6, -1.25], look: [1.2, 1.5, -0.1] }, caption: '' },
    ];
    // the night as it really runs, in real time, with what you did in it
    function live(cut) {
      const F = falls(cut), flaskHere = !cut.moved.has('flask'), s = [];
      s.push({ dur: 1.0, lens: 35, chain: [-0.3, T.stack + 0.1], cam: { pos: [-2.6, 1.2, 1.9], look: [-4.0, 0.8, 0.6] }, sounds: ['drop'], caption: 'The pin drops. The stack slams.' });
      s.push({ dur: 1.0, lens: 35, chain: [T.ball, T.tread + 0.1], cam: { pos: [-1.2, 0.7, -0.3], look: [-2.6, 0.3, -1.9] }, caption: 'The ball rolls for the treadmill.' });
      if (cut.root) {
        s.push({ dur: 2.0, lens: 35, chain: [T.tread + 0.1, T.tread + 1.6], cam: { pos: [-0.6, 0.9, -1.2], look: [-2.3, 0.4, -2.4] }, caption: 'It bumps a treadmill the bag already stopped. Nothing else moves.' });
        s.push({ dur: 2.4, lens: 50, chain: [T.tread + 1.6, T.tread + 1.8], cam: { pos: [1.9, 1.6, -1.6], look: [1.2, 1.45, -0.1] }, caption: 'Joel never looks up.' });
        return s;
      }
      s.push({ dur: 0.9, lens: 50, chain: [T.tread + 0.1, T.flask + 0.3], cam: { pos: [-1.2, 1.3, -2.0], look: [-2.4, 1.0, -3.2] }, caption: flaskHere ? 'It jams and bucks. The flask walks off the console.' : 'It jams and bucks, but the flask is not on the console any more.' });
      if (flaskHere) {
        s.push({ dur: 2.4, lens: 85, chain: [T.flask + 0.4, T.tripod], cam: { pos: [4.6, 0.3, -3.0], look: [-1.0, 0.1, -3.35] }, caption: 'Water runs under the ring light.' });
        s.push({ dur: 1.2, lens: 50, chain: [T.tripod, T.plug + 0.2], cam: { pos: [2.4, 1.3, -1.6], look: [3.7, 1.0, -2.75] }, caption: cut.a ? 'It falls into the water, but it is unplugged. Nothing.' : 'It falls in live. A dead short.' });
      }
      const why = !cut.a && !cut.b ? 'The short and the overload hit the stuck breaker.' : !cut.a ? 'The short hits the main breaker.' : 'The jammed motor overloads the stuck breaker.';
      if (!F) {
        s.push({ dur: 2.0, lens: 24, chain: [T.breaker - 0.1, T.rail], cam: { pos: [-3.5, 2.6, 3.3], look: [1.0, 1.5, -1.0] }, caption: 'The breaker trips clean. The rail stays where it is.' });
        s.push({ dur: 2.4, lens: 50, chain: [T.rail, T.rail + 0.1], cam: { pos: [1.9, 1.6, -1.6], look: [1.2, 1.45, -0.1] }, caption: 'Joel never knows.' });
        return s;
      }
      s.push({ dur: 1.0, lens: 24, chain: [T.breaker - 0.1, T.rail - 0.1], cam: { pos: [-3.5, 2.6, 3.3], look: [1.0, 1.5, -1.0] }, shake: 0.02, caption: why + ' It slams.' });
      s.push({ dur: cut.away ? 1.4 : 2.0, lens: 24, chain: [T.rail - 0.1, T.freeze], ease: cut.away ? undefined : 'ramp', cam: { pos: [2.6, 0.7, 1.4], look: [1.0, 1.6, -0.6] }, shake: 0.01, caption: cut.away ? 'The rail comes down on an empty platform.' : 'The rail comes down.' });
      if (cut.away) s.push({ dur: 2.2, lens: 35, chain: [T.freeze, T.freeze], cam: { pos: [0.8, 1.6, 3.6], look: [2.6, 1.4, 3.1] }, caption: 'Joel is at the door, staring.' });
      return s;
    }
    // ---- the heavy bag and the treadmill's stop button
    const leather = new THREE.MeshStandardMaterial({ color: 0x3a0f0e, roughness: 0.55, metalness: 0.05 });
    const pivot = new THREE.Group(); pivot.position.fromArray(BAG.pivot); room.group.add(pivot);
    const chainM = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, BAG.length - 0.55, 6), new THREE.MeshStandardMaterial({ color: 0x8c8f94, metalness: 1, roughness: 0.35 }));
    chainM.position.y = -(BAG.length - 0.55) / 2; pivot.add(chainM);
    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 1.05, 28), leather); bag.position.y = -BAG.length; bag.castShadow = true; pivot.add(bag);
    for (const y of [-0.42, 0.42]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.05, 28), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 })); band.position.y = y; bag.add(band); }
    const stopPost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 10), new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.7, roughness: 0.4 }));
    stopPost.position.set(-1.52, 0.475, -2.95); room.group.add(stopPost);
    const stopCap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc4231b, emissive: new THREE.Color(0.6, 0.05, 0.03), roughness: 0.4 }));
    stopCap.position.set(-1.52, 0.96, -2.95); stopCap.rotation.z = Math.PI / 2 - 0.0; stopCap.rotation.set(0, 0, Math.PI / 2); room.group.add(stopCap);
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.012, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.4, 1.0), transparent: true, opacity: 0, depthWrite: false, fog: false }));
    ringM.rotation.x = Math.PI / 2; bag.add(ringM);
    const w0 = Math.sqrt(9.81 / BAG.length);
    const sw = { th: 0, om: 0, amp: 0, pushes: 0, good: 0, hit: false, hitAt: 0, wonAt: 0 };
    const bagAt = new THREE.Vector3();
    const swing = {
      reset() { Object.assign(sw, { th: 0, om: 0, amp: 0, pushes: 0, good: 0, hit: false, hitAt: 0, wonAt: 0 }); pivot.rotation.z = 0; stopCap.scale.set(1, 1, 1); stopCap.material.emissive.setRGB(0.6, 0.05, 0.03); },
      enter(c) { c.ui.show('The heavy bag', 'E pushes. Mouse looks around. Q steps away.'); c.ui.say('Push as the bag swings back to you and turns. Small pushes at the right moment add up.'); },
      exit() { ringM.material.opacity = 0; },
      // the moment to push: it has come back to you and is turning (or it is still)
      ready: () => sw.amp < 0.03 || (sw.th > 0.3 * sw.amp && sw.om <= 0.02),
      update(dt, c) {
        if (sw.wonAt) { sw.wonAt += dt; return sw.wonAt > 2.2 ? 'won' : null; }
        if (c.input.hit('KeyE')) {
          sw.pushes++;
          c.player.play('reach', { once: true });
          if (swing.ready()) { sw.om -= BAG.push; sw.good++; c.sound.play('toaster', 0.6); }
          else { sw.om *= 0.45; c.sound.play('locked', 0.7); c.ui.say('Too soon. It pushed back. Wait for it to come back to you and turn.'); }
        }
        // a pendulum with a little drag
        sw.om += (-(9.81 / BAG.length) * Math.sin(sw.th) - 0.02 * sw.om) * dt;
        sw.th += sw.om * dt;
        sw.amp = Math.max(Math.abs(sw.th), sw.amp * Math.exp(-0.05 * dt));
        if (!sw.hit && sw.th <= BAG.hit) {   // it reaches the stop button: the smash
          sw.hit = true; sw.om = -sw.om * 0.25; sw.th = BAG.hit; sw.wonAt = 0.001;
          bag.getWorldPosition(bagAt); bagAt.x = -1.6; bagAt.y = 0.96;
          c.bursts.impact(bagAt, 1.1); c.bursts.sparks(bagAt, 160, 3.4);
          c.sound.play('crash'); c.sound.play('bang'); c.sound.play('locked');
          stopCap.scale.set(1, 0.35, 1); stopCap.material.emissive.setRGB(0, 0, 0);
          c.slow(0.6, 0.2); c.ui.big('SMASH'); c.ui.say(`${sw.good} small pushes. The treadmill is dead.`);
        }
        const k = Math.min(1, sw.amp / Math.abs(BAG.hit));
        c.ui.gauges([{ label: `Swing: ${Math.round(THREE.MathUtils.radToDeg(sw.amp))} of ${Math.round(THREE.MathUtils.radToDeg(-BAG.hit))} degrees`, value: k, mark: 1, good: k > 0.99 }]);
        if (!sw.hit && sw.good && swing.ready() && c.input.hit('KeyE') === false) c.ui.say(sw.good < 2 ? 'Good. Again, as it comes back.' : 'Now. Push.');
        return null;
      },
      frame(dt, time, on) {
        pivot.rotation.z = sw.th;
        ringM.material.opacity = on && !sw.hit ? (swing.ready() ? 0.85 : 0.15) : 0;
        ringM.material.color.setRGB(...(swing.ready() ? [0.6, 1.8, 0.7] : [1.6, 1.4, 1.0]));
        if (!on && !sw.hit) { sw.om += (-(9.81 / BAG.length) * Math.sin(sw.th) - 0.4 * sw.om) * dt; sw.th += sw.om * dt; }   // it settles when you leave it
        void w0; void time;
      },
    };
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), film, live, events, skills: { bag: swing } };
  },
};
