import * as THREE from 'three';

// Level 5. The studio, top floor, 11:20 PM. Claire. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 5.
// The chain: a cork coaster sits a millimetre over the edge of the bar. The pipe knock from the basement tips it off;
// it lands flat on the smart floor panel, which runs the night scene. Two strands:
//   a  all five blinds run down together; the last one's bottom rail drags the roof vent's pull cord
//   b  the bar's water comes back on through the boiling tap Claire left open, onto the ice bucket: a column of vapour
//      climbs to the smoke sensor, which throws the smoke vent open
// Either way the roof vent opens, the storm slams it on its stops, the purlin rings, and the red chain hoist's latchless
// hook jumps off its eye, over the low table where Claire is bent over her notes.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (a) => new THREE.Vector3().fromArray(a);


export default {
  id: 5, room: 'studio', place: 'the studio', person: 'claire', name: 'Claire', clip: 'reach',
  at: [0.4, -0.15], face: [0.4, -0.75], away: [2.6, 2.3],
  start: { a: [2.2, 1.3], b: [2.9, 1.9], look: [0.4, -0.2] },   // out in the room, so the camera has space behind
  light: { fill: 5.5, reach: 8, ambient: 1.4 },
  look: { exposure: 1.5, bake: { walls: 1.8, dark: 1.8, marble: 1.8, floor: 1.5 } },   // the walls and floor were near black: lifted, the room shows its size
  slimKeep: ['island'],   // the bar keeps its true size: the coaster and the tap sit on it
  cardCam: { pos: [-4.4, 1.55, 3.6], look: [0.6, 1.8, -1.6] },
  card: ['11:20 PM. The studio, top floor.', 'Claire is going over her notes at the low table. The storm leans on the glass.'],
  cardLine: 'Level 5, 11:20 PM',
  beds: ['hum'],
  savedFrom: 'You saved Claire from the chain hoist over her.',
  read: 300,   // five minutes: no task list, so the player has to look, touch things and work it out
  toys: [
    { id: 'notes', prop: 'notes', verb: 'read the notes on the desk', kind: 'look', say: [(p, q) => [[p, 'Plans for this room. The floor panel by the bar runs the whole night scene.'], [q, 'Blinds, vents, lights. One panel.']], (p) => [[p, 'One panel runs the night scene.']]] },
    { id: 'wine', prop: 'wine', verb: 'look at the wine', kind: 'look', say: [(p, q) => [[q, 'Half a glass. She has not touched it.'], [p, 'And the bar edge is crowded. Something there is hanging over.']]] },
    { id: 'hoist', prop: 'hoist', at: [0.9, 1.4, -0.2], reach: 1.6, verb: 'look up at the hoist', kind: 'look', say: [(p, q) => [[p, 'A chain hoist on the roof beam, right over her table.'], [q, 'Its hook has no latch. One good jolt and it jumps off.']]] },
  ],
  colliders: [],
  text: {
    goal: 'Make the studio safe for Claire. Four things: take the coaster off the edge of the bar, shut the boiling tap behind the bar, tie off the blind cord by the far window, and talk to Claire. Then press T.',
    panel: 'A coaster starts it. Each small thing you do is +20 coins. T lets the night run.',
    rescue: 'Claire walks out into the night',
    hint: 'Look for the glowing labels: the coaster on the bar, the tap, the blind cord and Claire.',
    back: 'Snap back. 11:20 PM. It has not happened yet.',
    miss: 'The hoist came down on Claire.',
    saved: {
      root: ['Claire never looked up.', 'The pipes knocked. The coaster was not there to fall.'],
      strands: ['Claire thought it was the wind.', 'The blinds came down. Nothing else did.'],
      away: ['Claire was by the lift.', 'The hoist came down on an empty table.'],
    },
  },
  clues: [
    { id: 'route', texts: ['Something on the bar is about to fall.', 'The coaster on the edge of the bar drops onto the floor panel that runs the night scene.', 'Pick up the coaster and put it somewhere safe, like the ice bucket. Not on the floor panel.'] },
    { id: 'tap', texts: ['Somebody left something running.', 'The boiling tap is on. Its steam will reach the smoke sensor.', 'Shut the boiling tap.'] },
    { id: 'cord', texts: ['When the blinds come down, they all come down together.', 'The last blind drags the roof vent\'s pull cord.', 'Tie off the blind cord by the window.'] },
    { id: 'claire', texts: ['Claire is sitting right under the hoist.', 'Find a reason to get Claire away from the table.', 'Talk to Claire.'] },
  ],
  lost: { title: 'Claire never walked out into the night.', cause: 'A coaster, one millimetre over the edge of the bar.' },
  tasks: {
    // the first link: pick the coaster up off the edge of the bar and put it anywhere it cannot fall onto the floor panel
    route: { type: 'grab', item: 'coaster', kind: 'An object', name: 'Take the coaster off the edge of the bar', short: 'the coaster', label: 'Coaster on the bar', what: 'move the coaster', todo: 'take the coaster off the edge of the bar', at: [-2.4, 0.95, -0.43], kills: 'root', sounds: ['tray'] },
    tap: { type: 'press', kind: 'An action', name: 'Shut the boiling tap', short: 'the tap', label: 'Boiling tap', what: 'shut the tap\'s lever', todo: 'shut the boiling tap behind the bar', at: [-4.35, 1.4, -1.15], stand: [-4.75, 0, -0.15], reach: 1.5, kills: 'b', sounds: ['valve'] },
    cord: { type: 'press', kind: 'An action', name: 'Tie off the blind cord', short: 'the cord', label: 'Blind cord', what: 'tie off the blinds\' stop cord', todo: 'tie off the blind cord by the far window', at: [5.34, 1.45, -3.9], stand: [4.5, 0, -3.0], reach: 1.6, kills: 'a', sounds: ['switch'] },
    // she stays at her table: you tell her what is wrong and she lets you tidy up
    claire: { type: 'talk', kind: 'A character', name: 'Tell Claire what is wrong', short: 'Claire', label: 'Claire', todo: 'talk to Claire' },
  },
  talk: {
    open: ['Oh! You made me jump. Nobody comes up here this late.', 'Listen to that storm on the glass.', 'I left the bar tap open, I think. Is it hissing?', 'Do not touch the floor panel by the bar, it runs the whole room.'],
    good: ['Claire, the bar tap is still running and a coaster is about to fall. Can we tidy up?', 'Oh, would you? I have not looked up in hours.'],
    bad: [['Claire, the hoist is going to fall on you!', 'That hoist has hung there since they built this place.'], ['Nice view.', 'It is better without the storm.'], ['Can we have a drink?', 'The bar is closed, sorry.'], ['We saw the future.', 'Then you know I have to finish these notes.']],
    after: 'Thank you. I will be done soon.',
  },
  say: {
    intro: (p, q) => [[p, 'The studio. Claire is bent over her notes at the low table.'], [q, 'Something tiny in this room is going to bring something heavy down.'],
      [p, 'Then we find it. Look at the bar, the windows, the roof.'], [q, 'Before the clock runs out. Last one.']],
    route: (p, q) => [[q, 'A spoon, a straw and a stirrer, and it rolled straight into the ice.'], [p, 'Nothing left on the edge to fall.']],
    tap: (p, q) => [[p, 'Tap is shut. No steam.']],
    cord: (p, q) => [[q, 'Blind cord is tied off.']],
    claire: (p, q) => [[q, 'Claire is glad of the help.']],
    saved: {
      root: (p, q, w) => [[w, 'Was that the pipes? This building.'], [p, 'Just the pipes.'], [q, 'One coaster. That is all it ever was.']],
      strands: (p, q, w) => [[w, 'Why did the blinds come down?'], [q, 'Storm, probably.'], [p, 'That is all four of them. The thread is pulling at us now.']],
      away: (p, q, w) => [[w, 'The hoist! I was just sitting there!'], [p, 'You were not. That is what matters.'], [q, 'That is all four. Now it is our turn.']],
    },
    miss: (p, q) => [[q, 'Too late. The hoist came down.'], [p, 'Again. The smallest thing first.']],
  },
  next: null,   // the last room: after its win card comes the ending (ending.html), which offers Play again or Main lobby

  make(room, kit) {
    const P = room.props, rest = {};
    const names = ['coaster', 'ice_bucket', 'hoist', 'blind0', 'blind1', 'blind2', 'blind3', 'blind4'];
    for (const n of names) if (P[n]) rest[n] = { p: P[n].position.clone(), q: P[n].quaternion.clone() };
    const reset = (n) => { const o = P[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
    const tilt = (o, axis, a) => { if (o) o.rotateOnWorldAxis(axis, a); };
    const T = { coaster: 0, panel: 1.1, blinds: 1.2, tap: 1.6, bucket: 2.0, cord: 3.4, sensor: 3.9, vent: 4.0, hoist: 4.2, freeze: 5.2 }   // the hook falls 4.6 m: about 1 s;
    // the smart floor panel by the bar: it glows when the coaster lands on it and the night scene runs
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x15171b, emissive: new THREE.Color(0.2, 0.6, 1.0), emissiveIntensity: 0.05, roughness: 0.3 }));
    panel.rotation.x = -Math.PI / 2; panel.position.set(-2.3, 0.004, 0.3); room.group.add(panel);
    const falls = (cut) => !cut.root && !(cut.a && cut.b);
    // the blinds' stop cord by the glass, and the cleat it gets tied off on
    const cordM = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.7 }));
    cordM.position.set(5.34, 1.65, -3.88); room.group.add(cordM);
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.5 })); pull.position.set(5.34, 0.82, -3.88); room.group.add(pull);
    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 1, roughness: 0.3 }));
    cleat.position.set(5.34, 1.45, -3.86); room.group.add(cleat);
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.018, 0.005, 32, 6), cordM.material); knot.position.set(5.34, 1.47, -3.85); knot.visible = false; room.group.add(knot);
    function pose(t, cut) {
      knot.visible = !!cut.a;
      if (cut.root || cut.moved.has('coaster')) { /* the coaster is wherever the player put it */ }
      else {
        const c = reset('coaster');
        if (c && t > T.coaster) { const k = span(t, T.coaster, T.panel); c.position.set(-2.4 + 0.1 * k, 0.95 * (1 - fall(k)) + 0.01, -0.43 + 0.73 * k); tilt(c, X, k * 6); }
      }
      const run = !cut.root && t > T.panel;
      panel.material.emissiveIntensity = run ? 1.2 : 0.05;
      for (let i = 0; i < 5; i++) { const b = reset('blind' + i); if (b && run && t > T.blinds) b.position.y -= 1.6 * ease(span(t, T.blinds, T.cord)); }
      const bk = reset('ice_bucket'); if (bk && run && !cut.b && t > T.bucket) bk.position.y += Math.sin(t * 50) * 0.004;
      const h = reset('hoist');
      if (h && falls(cut)) {
        if (t > T.vent && t < T.hoist) h.position.x += Math.sin(t * 80) * 0.01;
        if (t > T.hoist) { const f = fall(span(t, T.hoist, T.freeze)); h.position.y -= 4.6 * f; tilt(h, X, 0.3 * f); }
      }
    }
    const at = V;
    const steam = (cut) => { if (!cut.root && !cut.b) kit.bursts.burst(at([-3.85, 1.05, -1.0]), 70, 1.0, 0x7d828a, { up: 3.2, life: 2.2, drag: 0.4, spread: 0.25 }); };
    const events = [
      [T.coaster + 0.05, () => kit.sound.play('box', 0.4)],
      [T.panel, (cut) => { if (cut.root) return; kit.sound.play('box'); kit.sound.play('switch'); }],
      [T.blinds, (cut) => { if (!cut.root) kit.sound.play('slide'); }],
      [T.tap, (cut) => { if (!cut.root && !cut.b) { kit.sound.play('valve'); kit.sound.play('steam'); } }],
      [T.bucket, steam], [T.bucket + 0.5, steam], [T.bucket + 1.0, steam], [T.bucket + 1.5, steam],
      [T.cord, (cut) => { if (!cut.root && !cut.a) kit.sound.play('locked'); }],
      [T.vent, (cut) => { if (!falls(cut)) return; kit.sound.play('bang'); kit.sound.play('surge'); kit.bursts.water(at([0.2, 5.6, -0.9]), 220, 2.2); }],
      [T.hoist, (cut) => { if (falls(cut)) { kit.sound.play('peg'); kit.bursts.sparks(at([0.4, 5.8, -0.75]), 70, 2.0); } }],
      [T.freeze, (cut) => { if (falls(cut)) { kit.sound.play('crash'); kit.bursts.impact(at([0.4, 0.5, -0.6]), 1.3); } }],
    ];
    const film = [
      { dur: 1.2, lens: 28, chain: [-0.3, 0], cam: { pos: [-1.2, 1.7, 3.0], look: [0.4, 1.4, -1.2] }, to: { pos: [-1.0, 1.7, 2.8], look: [0.4, 1.4, -1.2] }, sounds: ['bang'], caption: 'A vision. 11:20 PM, the studio on the top floor.' },
      { dur: 1.8, lens: 50, chain: [0, 0.2], cam: { pos: [0.4, 1.55, -2.0], look: [0.4, 1.3, -0.15] }, to: { pos: [0.4, 1.55, -1.9], look: [0.4, 1.3, -0.15] }, caption: 'Claire, bent over her notes at the low table.' },
      { dur: 2.2, lens: 35, chain: [T.coaster, T.panel], ease: 'ramp', cam: { pos: [-1.3, 1.4, 0.9], look: [-2.4, 0.8, -0.3] }, to: { pos: [-1.3, 1.4, 0.9], look: [-2.35, 0.4, 0.0] }, sounds: ['box'], voice: 'I am patient. I always start small.', caption: 'It starts with a coaster, one millimetre over the edge of the bar. The pipes knock.' },
      { dur: 1.6, lens: 35, chain: [T.blinds, T.blinds + 1.2], cam: { pos: [0.0, 1.6, 1.0], look: [5.0, 1.8, -1.6] }, sounds: ['slide'], caption: 'It lands on the floor panel. The night scene runs: every blind comes down.' },
      { dur: 1.3, lens: 50, chain: [T.tap, T.bucket + 0.4], cam: { pos: [-2.6, 1.5, 0.3], look: [-4.1, 1.1, -1.05] }, sounds: ['steam'], caption: 'And the water comes back on through the boiling tap Claire left open.' },
      { dur: 1.2, lens: 50, chain: [T.cord - 0.4, T.cord], cam: { pos: [3.8, 1.5, -2.6], look: [5.3, 1.45, -4.1] }, caption: 'One: the last blind drags the roof vent\'s pull cord.' },
      { dur: 1.3, lens: 35, chain: [T.sensor - 0.2, T.vent + 0.1], cam: { pos: [-1.0, 1.5, 2.0], look: [0.2, 4.5, -0.9] }, sounds: ['surge'], caption: 'Two: the steam finds the smoke sensor. The vent is thrown open into the storm.' },
      { dur: 1.9, lens: 24, chain: [T.hoist - 0.1, T.hoist + 0.4], ease: 'ramp', cam: { pos: [-0.6, 0.6, -2.2], look: [0.4, 2.6, -0.5] }, to: { pos: [-0.6, 0.6, -2.2], look: [0.4, 3.6, -0.6] }, sounds: ['peg'], voice: 'No one leaves.', caption: 'The vent slams. The hoist\'s hook jumps off its eye, over Claire.' },
      { dur: 0.6, lens: 50, chain: [T.hoist + 0.4, T.hoist + 0.5], cam: { pos: [0.5, 1.5, -1.3], look: [0.4, 1.45, -0.15] }, caption: '' },
    ];
    function live(cut) {
      const F = falls(cut), s = [];
      s.push({ dur: 1.6, lens: 35, chain: [-0.2, T.panel + 0.1], cam: { pos: [-1.3, 1.4, 0.9], look: [-2.4, 0.8, -0.3] }, to: { pos: [-1.3, 1.4, 0.9], look: [-2.35, 0.4, 0.0] }, sounds: ['bang'], caption: cut.root ? 'The pipes knock. The edge of the bar is empty. Nothing falls.' : 'The pipes knock. The coaster drops onto the floor panel.' });
      if (cut.root) {
        s.push({ dur: 2.4, lens: 50, chain: [T.panel + 0.1, T.panel + 0.3], cam: { pos: [0.4, 1.55, -2.0], look: [0.4, 1.3, -0.15] }, caption: 'The panel never wakes. Claire turns a page.' });
        return s;
      }
      s.push({ dur: 1.4, lens: 35, chain: [T.blinds, T.tap + 0.6], cam: { pos: [0.0, 1.6, 1.0], look: [5.0, 1.8, -1.6] }, caption: 'The night scene runs. The blinds come down.' });
      s.push({ dur: 1.6, lens: 50, chain: [T.tap, T.sensor], cam: { pos: [-2.6, 1.5, 0.3], look: [-4.1, 1.3, -1.05] }, caption: cut.b ? 'The water comes back on, but the tap is shut. No steam.' : 'Boiling water onto the ice. Steam climbs for the sensor.' });
      s.push({ dur: 1.0, lens: 50, chain: [T.cord - 0.5, T.cord + 0.1], cam: { pos: [3.8, 1.5, -2.6], look: [5.3, 1.45, -4.1] }, caption: cut.a ? 'The last blind stops short on its tied-off cord.' : 'The last blind drags the vent\'s pull cord.' });
      if (!F) {
        s.push({ dur: 2.4, lens: 50, chain: [T.vent, T.vent + 0.2], cam: { pos: [0.4, 1.55, -2.0], look: [0.4, 1.3, -0.15] }, caption: 'The roof vent stays shut. Claire looks at the glass, not up.' });
        return s;
      }
      s.push({ dur: 1.0, lens: 35, chain: [T.vent - 0.1, T.hoist], cam: { pos: [-1.0, 1.5, 2.0], look: [0.2, 4.5, -0.9] }, shake: 0.02, caption: 'The vent opens. The storm slams it on its stops.' });
      s.push({ dur: cut.away ? 1.2 : 1.9, lens: 24, chain: [T.hoist, T.freeze], ease: cut.away ? undefined : 'ramp', cam: { pos: [-0.8, 0.7, -2.4], look: [0.4, 2.4, -0.5] }, shake: 0.01, caption: cut.away ? 'The hoist comes down on an empty table.' : 'The hoist comes off its hook.' });
      if (cut.away) s.push({ dur: 2.2, lens: 35, chain: [T.freeze, T.freeze], cam: { pos: [0.4, 1.6, 0.4], look: [2.6, 1.4, 2.3] }, caption: 'Claire is by the lift, staring.' });
      return s;
    }
    // The studio's own skill: route the coaster. You cannot stop the pipes knocking, so you choose where the coaster
    // goes. It rolls west along the bar on its edge. Three thin things lie by its path (a bar spoon, a straw, a stirrer);
    // look at one and press E to turn it: along the bar, angled to the back, or angled to the front. Each nudges the
    // coaster one lane. Into the ice bucket and it is gone for the night; off the front edge is the vision.
    const LANES = [-0.5, -0.75, -1.0, -1.25], TOP = 0.95, START = -2.4, END = -4.72;
    const GUIDES = [{ id: 'spoon', name: 'the bar spoon', x: -2.75, color: 0xb9bec6 }, { id: 'straw', name: 'the straw', x: -3.3, color: 0xd23a2c }, { id: 'stir', name: 'the stirrer', x: -3.7, color: 0x2c2f35 }];
    const BOTTLES_X = -3.5, BUCKET_X = -3.85, TAP_X = -4.35;
    const glass = new THREE.MeshStandardMaterial({ color: 0x1d4a2a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 });
    const bottles = [-0.06, 0.05, 0].map((dz, i) => {
      const b = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 16), glass); body.position.y = 0.11; b.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 0.1, 12), glass); neck.position.y = 0.27; b.add(neck);
      b.position.set(BOTTLES_X + (i - 1) * 0.08, TOP, LANES[2] + dz); b.userData.rest = b.position.clone(); room.group.add(b); return b;
    });
    for (const g of GUIDES) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.9, 8), new THREE.MeshStandardMaterial({ color: g.color, metalness: g.id === 'spoon' ? 1 : 0.1, roughness: 0.3, emissive: new THREE.Color(0, 0, 0) }));
      m.rotation.z = Math.PI / 2; m.castShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), m.material); knob.position.y = 0.45; m.add(knob);
      g.obj = new THREE.Group(); g.obj.add(m); room.group.add(g.obj); g.mesh = m; g.state = 0;
    }
    const STATES = ['along the bar', 'angled to the back', 'angled to the front'], SHIFT = [0, 1, -1];
    function placeGuides() {
      for (const g of GUIDES) {
        if (g.state === 0) { g.obj.position.set(g.x, TOP + 0.008, -1.36); g.obj.rotation.set(0, 0, 0); }
        else { g.obj.position.set(g.x, TOP + 0.008, (LANES[0] + LANES[3]) / 2); g.obj.rotation.set(0, g.state === 1 ? -0.62 : 0.62, 0); }
      }
    }
    // the coaster's whole run, worked out from the guides: lane changes, then how it ends
    function simulate() {
      let lane = 0; const keys = [{ x: START, z: LANES[0] }];
      const stops = [...GUIDES.map((g) => ({ x: g.x, g })), { x: BOTTLES_X, what: 'bottles' }, { x: BUCKET_X, what: 'bucket' }, { x: TAP_X, what: 'tap' }].sort((a, b) => b.x - a.x);
      for (const s of stops) {
        if (s.g) {
          const next = lane + SHIFT[s.g.state];
          if (next !== lane) { keys.push({ x: s.x, z: LANES[lane] }); keys.push({ x: s.x - 0.12, z: next < 0 ? -0.3 : LANES[Math.min(3, next)] }); }
          if (next < 0) return { keys, end: 'front', x: s.x - 0.12 };
          lane = Math.min(3, next);
        } else if (s.what === 'bottles' && lane === 2) return { keys: [...keys, { x: s.x + 0.06, z: LANES[2] }], end: 'bottles', x: s.x + 0.06 };
        else if (s.what === 'bucket' && lane === 2) return { keys: [...keys, { x: s.x, z: LANES[2] }], end: 'bucket', x: s.x };
        else if (s.what === 'tap' && lane === 3) return { keys: [...keys, { x: s.x + 0.08, z: LANES[3] }], end: 'tap', x: s.x + 0.08 };
      }
      return { keys: [...keys, { x: END, z: LANES[lane] }], end: 'end', x: END };
    }
    const zAt = (keys, x) => { for (let i = 1; i < keys.length; i++) if (x >= keys[i].x) { const a = keys[i - 1], b = keys[i]; const k = a.x === b.x ? 1 : (a.x - x) / (a.x - b.x); return a.z + (b.z - a.z) * ease(clamp01(k)); } return keys[keys.length - 1].z; };
    const qUp = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2), qSpin = new THREE.Quaternion();
    const rt = { run: null, x: START, t: 0, after: 0, won: 0, tries: 0, aim: null };
    const fwd = new THREE.Vector3(), to = new THREE.Vector3();
    const SAY = {
      front: 'Off the front edge and onto the floor panel. That is the vision. Turn something and try again (T).',
      bottles: 'Straight into the bottles. Too far back, too soon.',
      tap: 'It rolled under the boiling tap. Not there.',
      end: 'It rolled off the end of the bar.',
    };
    const route = {
      walk: true,
      set(states) { states.forEach((v, i) => { GUIDES[i].state = v; }); placeGuides(); },   // test hook
      reset() { rt.run = null; rt.x = START; rt.t = 0; rt.after = 0; rt.won = 0; rt.tries = 0; for (const g of GUIDES) g.state = 0; placeGuides(); for (const b of bottles) { b.position.copy(b.userData.rest); b.rotation.set(0, 0, 0); } reset('coaster'); },
      enter(c) { c.ui.show('Route the coaster', 'Look at a spoon, straw or stirrer and press E to turn it. T: Tanu knocks the pipe. Q steps away.'); c.ui.say('The knock will send the coaster rolling west along the bar. Make it end in the ice bucket.'); },
      exit(c) { for (const g of GUIDES) g.mesh.material.emissive.setRGB(0, 0, 0); if (!rt.won) { rt.run = null; reset('coaster'); } void c; },
      update(dt, c) {
        if (rt.won) { rt.won += dt; return rt.won > 2.4 ? 'won' : null; }
        const coaster = P.coaster;
        // what you are looking at
        c.camera.getWorldDirection(fwd); let best = null, bd = 0.985;
        for (const g of GUIDES) { g.obj.getWorldPosition(to); to.sub(c.camera.position); const d = to.length(); to.normalize(); const dot = to.dot(fwd); if (d < 3.2 && dot > bd) { bd = dot; best = g; } }
        rt.aim = best;
        for (const g of GUIDES) g.mesh.material.emissive.setRGB(...(g === best ? [0.5, 0.45, 0.2] : [0, 0, 0]));
        if (!rt.run) {
          if (best && c.input.hit('KeyE')) { best.state = (best.state + 1) % 3; placeGuides(); c.sound.play('tray', 0.4); c.ui.say(`${best.name[0].toUpperCase()}${best.name.slice(1)}: ${STATES[best.state]}.`); }
          if (c.input.hit('KeyT')) { rt.run = simulate(); rt.x = START; rt.t = 0; rt.after = 0; rt.tries++; c.sound.play('bang', 0.7); c.ui.say('Tanu knocks the pipe. The coaster starts to roll.'); for (const b of bottles) { b.position.copy(b.userData.rest); b.rotation.set(0, 0, 0); } }
        }
        if (rt.run && coaster) {
          const r = rt.run;
          if (rt.x > r.x) {
            rt.x = Math.max(r.x, rt.x - dt * 0.8);
            coaster.position.set(rt.x, TOP + 0.05, zAt(r.keys, rt.x));
            qSpin.setFromAxisAngle(Z, (START - rt.x) * 9); coaster.quaternion.copy(qSpin).multiply(qUp);
          } else {
            const first = rt.after === 0; rt.after += dt;
            if (r.end === 'bucket') {
              coaster.position.set(r.x, TOP + 0.05 - 0.15 * ease(clamp01(rt.after / 0.3)), LANES[2]);
              if (first) { c.bursts.water(V([BUCKET_X, TOP + 0.12, LANES[2]]), 110, 1.8); c.sound.play('tray'); c.sound.play('drop'); c.slow(0.7, 0.3); c.ui.big('IN THE ICE'); c.ui.say(`Three small things, ${rt.tries} knock${rt.tries > 1 ? 's' : ''}. The coaster is gone for the night.`); rt.won = 0.001; }
              return null;
            }
            if (first) {
              if (r.end === 'bottles') { c.sound.play('glass', 0.6); for (const [i, b] of bottles.entries()) b.rotation.set(0.3 * (i - 1), 0, 0.9 + 0.2 * i); }
              else c.sound.play(r.end === 'tap' ? 'locked' : 'box', 0.8);
              c.ui.say(SAY[r.end]);
            }
            if (r.end === 'front' || r.end === 'end') { const k = clamp01(rt.after / 0.45); coaster.position.y = TOP + 0.05 - (TOP + 0.03) * k * k; if (r.end === 'front') coaster.position.z = -0.3 + 0.3 * k; }
            if (rt.after > 2.0) { rt.run = null; reset('coaster'); }
          }
        }
        c.ui.gauges(GUIDES.map((g) => ({ label: `${g.name}: ${STATES[g.state]}`, value: g.state === 0 ? 0.05 : 1, mark: 0, good: g === best })));
        return null;
      },
      frame() {},
    };
    route.reset();
    const frame = (dt, time, c) => { if (c.phase === 'read' || c.phase === 'card') knot.visible = !!c.done.cord; };
    const failure = (cut) => [
      { text: 'The hoist\'s hook jumped off its eye, over Claire\'s table.', t: T.hoist + 0.2, cam: { pos: [-0.6, 0.6, -2.2], look: [0.4, 3.0, -0.5] } },
      { text: 'The vent was thrown open into the storm, and slammed.', t: T.vent + 0.1, cam: { pos: [-1.0, 1.5, 2.0], look: [0.2, 4.5, -0.9] } },
      cut.b ? { text: 'You shut the tap, so there was no steam.', t: T.bucket + 0.5, cam: { pos: [-2.6, 1.5, 0.3], look: [-4.1, 1.1, -1.05] } }
        : { text: 'Steam from the boiling tap found the smoke sensor.', t: T.bucket + 0.5, cam: { pos: [-2.6, 1.5, 0.3], look: [-4.1, 1.1, -1.05] } },
      cut.a ? { text: 'You tied off the cord, so the last blind stopped short.', t: T.cord, cam: { pos: [3.8, 1.5, -2.6], look: [5.3, 1.45, -4.1] } }
        : { text: 'The last blind dragged the roof vent\'s pull cord.', t: T.cord, cam: { pos: [3.8, 1.5, -2.6], look: [5.3, 1.45, -4.1] } },
      { text: 'The night scene ran. Every blind came down.', t: T.blinds + 0.6, cam: { pos: [0.0, 1.6, 1.0], look: [5.0, 1.8, -1.6] } },
      { text: 'It began with a coaster, one millimetre over the edge of the bar.', t: 0.2, cam: { pos: [-1.3, 1.4, 0.9], look: [-2.4, 0.8, -0.3] } },
    ];
    // hands on: the coaster is a real thing. Safe anywhere except back on the edge or down on the floor panel
    const PANEL = V([-2.3, 0, 0.3]);
    const hands = {
      items: P.coaster ? { coaster: { o: P.coaster, mass: 0.05, name: 'the coaster', hold: 0.15, high: 1.0, knock: 'box', still: true } } : {},
      judge(h) {
        const c = h.byId.coaster; if (!c) return {};
        const at = h.centreOf(c), onPanel = at.y < 0.3 && Math.hypot(at.x - PANEL.x, at.z - PANEL.z) < 0.6;
        return { route: h.held === c || (at.distanceTo(c.c0) > 0.25 && !onPanel) };
      },
    };
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), film, live, events, skills: { route }, frame, failure, hands };
  },
};
