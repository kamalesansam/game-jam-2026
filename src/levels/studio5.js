import * as THREE from 'three';
import { linesOf } from './lines.js';

// Level 5. The studio, top floor, 11:20 PM. Claire. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 5.
// The space and the chain's motion are teammate t4nu's (branch tx4nu-dev, src/levels/studio5.js), re-grounded on what
// the room really holds: every thing in it is a model of the room. The smart floor panel is the dark square set in the
// floor by the bar (part of the room's shell); the roof vent is up in the dark of the vault and is only heard and felt.
//
// The chain: a cork coaster sits a hair over the edge of the bar. The pipe knock from the basement tips it off; it
// rolls a short curve and lands flat on the smart floor panel, which runs the room's night scene:
// all five blinds run down together, and the bar's water comes back through the boiling tap Claire left open (its
// spout is swung along the bar tonight, over the ice bucket). A column of vapour climbs to the smoke sensor; the alarm fires the mist heads and throws the roof
// vent open; the storm slams it on its stops, the beam rings, and the red chain hoist's latchless hook jumps off its
// eye, over the low table where Claire is bent over her notes.
// What saves her: the coaster slid back from the edge (nothing falls on the panel), or no vapour (the tap's lever
// shut, or the ice bucket carried away from under it), or Claire herself, sent downstairs to her car.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const V = (a) => new THREE.Vector3().fromArray(a);
const PANEL = [-2.3, 0, 0.3];
const MOUTH = [-4.139, 1.228, -1.049], BUCKET = [-3.99, 0.95, -1.02], STOOD = [-3.85, 0.953, -1.0];   // the tap's mouth once its spout is swung, the bucket under it, and where the bucket stood in the bake
// one soft puff of vapour: no edge at all, so many of them over each other read as one cloud
function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const x = i / 10; r.addColorStop(x, `rgba(255,255,255,${(0.6 * Math.exp(-x * x * 4) * (1 - x * x)).toFixed(3)})`); }
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const level = {
  id: 5, room: 'studio', floor: 29, place: 'the studio',
  // Claire stands on the far side of the low table, facing it and the room (the gap between the table and the sofa is
  // narrower than she is: standing there put her legs inside the sofa). She walks out round the lounge chair's side.
  // Until her notes motion lands (src/engine/activity.js) she stands easy, not the slow reach with one arm out.
  who: { id: 'claire', name: 'Claire', at: [0.4, -1.6], face: [0.4, -0.75], clip: 'idle', pace: 1, away: [2.6, 2.3], path: [[1.35, -1.6], [1.4, -0.3], [1.95, 0], [1.95, 1.2]], danger: [0.4, -0.75] },   // danger: the low table under the hoist
  start: { a: [2.2, 1.3], b: [2.9, 1.9], look: [0.4, -0.2] },   // out in the room, so the camera has space behind
  clock: [23, 20, 0], clockText: '11:20 PM', read: 120,
  light: { fill: 2.6, reach: 8, ambient: 1.9, hint: 12 },   // the floor is a wet mirror: a strong fill shows in it as a dot, so most of the lift is the sky's
  look: { exposure: 1.5, bake: { walls: 1.8, dark: 1.8, marble: 1.8, floor: 1.5 } },   // the walls and floor were near black: lifted, the room shows its size (t4nu)
  slimKeep: ['island', 'sofa', 'coffee_table'],   // the bar keeps its true size: the coaster and the tap sit on it; no one walks into the sofa or the low table
  colliders: [{ name: 'coffee_table', pos: [0.4, 0.155, -0.75], half: [0.5, 0.155, 0.5], rotY: 0 }],   // the low table had none: leads walked through it
  card: ['11:18 PM. The studio, top floor.', 'Claire is going over her notes at the low table. The storm leans on the glass.'],
  cardLine: 'Floor 29, 11:20 PM',
  next: '/?level=6',
  text: {
    goal: 'Something in this room kills Claire at 11:20. Find what starts it, and stop it.',
    keys: 'W A S D to move. Mouse to look. E uses or picks up what you are looking at. G throws.',
    run: 'T lets 11:20 come. Or keep looking for the smallest thing.',
    back: 'It has not happened yet.',
    miss: 'The hoist came down on Claire. It is 11:18 again.',
    saved: {
      root: ['Claire never looked up.', 'The pipes knocked. Nothing fell on the panel.'],
      strands: ['Claire thought it was the wind.', 'The blinds came down. Nothing else did.'],
      away: ['Claire was by the lift.', 'The hoist came down on an empty table.'],
    },
    after: { root: 'Was that the pipes? This building.', away: 'The hoist! I was just sitting there!', any: 'Why did the blinds come down?' },
  },
  // everything that can save her, each with the shared prompt (src/ui/prompt.js)
  saves: [
    // hands on (src/levels/hands.js): these count by where the thing ends up, not by a key
    { id: 'coaster', kind: 'hold', prop: 'coaster', away: 0.14, cut: 'root', sound: 'tray', say: ['The coaster is well back on the bar. Nothing left on the edge to fall.', 'One coaster, a hair over the edge. Not any more.'] },
    { id: 'tap', kind: 'press', name: 'Boiling tap', action: 'Shut its lever', at: [-4.3, 1.15, -1.05], reach: 1.7, cut: 'a', moves: 'tap', sound: 'switch', say: ['The tap is shut. No boiling water, no steam.', 'Lever is closed. Whatever comes back on, that tap stays dry.'] },
    { id: 'bucket', kind: 'hold', prop: 'ice_bucket', away: 0.4, cut: 'a', sound: 'tray', say: ['The ice bucket is off the bar. Nothing under that tap to boil off.', 'No ice under the tap, no cloud for the sensor.'] },
  ],
  // what the leads can pick up, carry, set down anywhere, throw or shove (kg; sound when it hits something)
  hands: {
    coaster: { name: 'Coaster', mass: 0.05, sound: 'card', reach: 1.6 },
    ice_bucket: { name: 'Ice bucket', mass: 2.5, sound: 'metal', reach: 1.7 },
    notes: { name: 'Notepads', mass: 0.4, sound: 'card' },
    goblets: { name: 'Brass goblets', mass: 0.8, sound: 'metal' },
    vase_a: { name: 'Vase', mass: 1.4, sound: 'ceramic' },
  },
  talk: {
    open: ['Oh! You made me jump. Nobody comes up here this late.', 'Listen to that storm on the glass.', 'I left the bar tap open, I think. Is it hissing?', 'Do not touch the floor panel by the bar, it runs the whole room.'],
    // a line can be a list of variants: the level says them in turn, and each has its own voice file
    good: [['Claire, there is a car with its lights on downstairs. Is it yours?', 'Claire, someone left their headlights on in the car park. A small grey one. Yours?', 'Claire! There is a car down in B1 with its lights on. I think it is yours.'],
      ['Oh no, my battery. Thank you!', 'Not again. I will run down. Thank you!', 'My battery! I will be two minutes.']],
    // asking what they have seen (owner, 13 Dec): each question once, the answer goes in the leads' notebook (src/ui/clues.js)
    ask: [
      ['Seen anything strange up here tonight, Claire?', 'Someone left the boiling tap on the bar open, right over the ice bucket. And a coaster is sitting a hair over the edge of the bar.'],
      ['Has anything up here been playing up?', 'The blinds come down on their own when the steam sensor sees a cloud. And the panel in the floor by the bar runs the whole room.'],
      ['What is that hoist over the table?', 'A showpiece, from when this was a warehouse. It hangs on one open hook, no latch. I sit right under it to work.'],
    ],
    bad: [
      [['Claire, the hoist is going to fall on you!', 'Claire, please, move! That hoist is coming down!', 'Claire, get away from that table. Now!'], ['That hoist has hung there since they built this place.', 'It is a showpiece. It has not moved in years.', 'You are making me nervous. Stop it.']],
      [['Nice view.', 'Some view you have up here.'], ['It is better without the storm.', 'On a clear night you can see the river.']],
      [['Can we have a drink?', 'Is the bar open?'], ['The bar is closed, sorry.', 'Not tonight. I am working.']],
      [['We saw the future.', 'We have seen how tonight ends, Claire.'], ['Then you know I have to finish these notes.', 'Then tell me if I finish this page.']],
    ],
  },
  // the hints, least first: each is one close look at a small thing in this room. None of them shows what it leads to.
  hints: ({ T }) => [
    { key: 'coaster', caption: 'A coaster, a hair over the edge of the bar.', say: 'A coaster on the bar. Right on the edge, about to go.', dur: 2.0, lens: 50, fstop: 4, lit: 6, chain: [-0.3, 0.1], cam: { pos: [-1.55, 1.25, 0.35], look: [-2.4, 0.96, -0.43] }, to: { pos: [-1.65, 1.2, 0.3], look: [-2.4, 0.96, -0.43] } },
    { key: 'panel', caption: 'A dark panel set in the floor by the bar.', say: 'A panel in the floor by the bar. The kind that runs a whole room. Something was falling at it.', dur: 1.8, lens: 35, fstop: 5.6, lit: 6, chain: [0.3, 0.9], cam: { pos: [-1.5, 0.5, 1.2], look: [-2.3, 0.05, 0.3] } },
    { key: 'blinds', caption: 'Five blinds, starting down together.', say: 'The blinds. All five coming down at once, on their own.', dur: 1.8, lens: 28, fstop: 5.6, lit: 0, chain: [T.blinds, T.blinds + 0.7], cam: { pos: [1.2, 1.6, 0.6], look: [5.3, 2.6, -1.4] } },
    { key: 'steam', caption: 'A tap left open, over the ice bucket.', say: 'The tap on the bar, left open. The ice bucket right under its spout.', dur: 1.8, lens: 50, fstop: 4, lit: 6, chain: [T.tap - 0.4, T.tap - 0.05], cam: { pos: [-3.45, 1.42, 0.2], look: [-4.1, 1.12, -1.05] }, to: { pos: [-3.5, 1.4, 0.15], look: [-4.1, 1.12, -1.05] } },
    { key: 'hook', caption: 'A hook with no latch, high in the roof.', say: 'A hoist in the roof, on one open hook. Right over the low table.', dur: 2.0, lens: 35, fstop: 5.6, lit: 13, chain: [0, 0.2], cam: { pos: [-0.9, 1.0, -2.1], look: [0.4, 5.0, -0.75] }, to: { pos: [-0.85, 1.0, -2.05], look: [0.4, 5.2, -0.75] }, before: (kit) => kit.bursts.dust(new THREE.Vector3(0.4, 5.6, -0.75), 40, 0.5) },
    { key: 'room', who: true, caption: 'The studio. Claire, at the low table.', say: 'It is Claire. At the low table, right under that hoist.', dur: 2.4, lens: 28, fstop: 5.6, lit: 0, chain: [0, 0.2], cam: { pos: [-2.6, 1.6, 2.6], look: [0.4, 1.3, -1.3] }, to: { pos: [-2.5, 1.6, 2.5], look: [0.4, 1.3, -1.3] } },
  ],

  make(room, kit) {
    const P = room.props, rest = {};
    // the bar tap has a swivel spout: tonight it is swung along the bar, and the ice bucket stands under its mouth.
    // (The tap turns about its own base, which is not the model's middle.)
    if (P.boiling_tap && !P.boiling_tap.userData.swung) { P.boiling_tap.userData.swung = true; P.boiling_tap.position.set(-4.251, 0.95, -1.047); P.boiling_tap.rotateOnWorldAxis(Y, -Math.PI / 2); }
    if (P.ice_bucket) P.ice_bucket.position.fromArray(BUCKET);
    for (const n of ['coaster', 'ice_bucket', 'hoist']) if (P[n]) rest[n] = { p: P[n].position.clone(), q: P[n].quaternion.clone() };
    const reset = (n) => { const o = P[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
    const tilt = (o, axis, a) => { if (o) o.rotateOnWorldAxis(axis, a); };
    const T = { coaster: 0, panel: 1.1, blinds: 1.2, tap: 1.6, bucket: 2.0, sensor: 3.9, vent: 4.0, hoist: 4.2, freeze: 5.2 };   // the hook falls 4.6 m: about 1 s

    // the smart floor panel is in the room's shell; when it wakes, its edge light comes up (a light, nothing built)
    const glow = new THREE.PointLight(new THREE.Color(0.25, 0.6, 1.0), 0, 1.4, 2); glow.position.set(PANEL[0], 0.3, PANEL[2]); room.group.add(glow);   // small and soft: no bloom

    // the water: one thin clear stream from the tap's mouth, into the bucket, or onto the bar if the bucket is gone
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0032, 1, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xdde8f0, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.6, depthWrite: false }));
    stream.visible = false; room.group.add(stream);
    const wetMat = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.55, depthWrite: false });
    const flat = (at) => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 36), wetMat); m.rotation.x = -Math.PI / 2; m.position.fromArray(at); m.visible = false; room.group.add(m); return m; };
    const ring = flat(STOOD), pool = flat([MOUTH[0] + 0.1, 0.954, MOUTH[2] + 0.02]);   // the wet ring a cold bucket leaves on the stone, and the water once it runs onto the bar
    ring.scale.set(0.2, 0.19, 1);
    // the steam: soft puffs, small and thick at the bucket, wide and thin by the time they reach the roof. Where each
    // puff is depends only on the time, so the film and a rewind show the same cloud.
    const PUFFS = 16, puff = puffTexture(), rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
    const steams = [0.26, 0.16, 0.085].map((k, b) => {   // young, risen, spread
      const mat = new THREE.SpriteMaterial({ map: puff, color: 0xc9d0d8, transparent: true, opacity: k, depthWrite: false, fog: false, rotation: b * 1.3 });
      const list = []; for (let i = 0; i < PUFFS; i++) { const sp = new THREE.Sprite(mat); sp.visible = false; room.group.add(sp); list.push(sp); }
      return { mat, k, list };
    });
    function runSteam(age) {   // age: seconds since the water reached the ice; below 0 there is none
      for (let b = 0; b < 3; b++) {
        const band = steams[b]; band.mat.opacity = band.k * clamp01(age / 0.4);
        for (let i = 0; i < PUFFS; i++) {
          const sp = band.list[i], id = b * PUFFS + i, life = 1.9, u0 = ((Math.max(age, 0) / life + rnd(id, 1)) % 1), born = age - u0 * life;   // a puff that would have left before the water came is not there yet
          sp.visible = age > 0 && born >= 0;
          if (!sp.visible) continue;
          const u = (b + u0) / 3, ang = rnd(id, 2) * 6.283 + u * 2.4, r = 0.02 + 0.3 * u * (0.4 + rnd(id, 3)), size = 0.22 + 1.5 * u;
          sp.position.set(BUCKET[0] - 0.05 + Math.cos(ang) * r, 1.14 + 2.7 * Math.pow(u, 0.85), BUCKET[2] + Math.sin(ang) * r); sp.scale.set(size, size, 1);
        }
      }
    }

    // the blinds: the cloth runs out of the roller. Only the hem and the cloth's lower edge move; the cassette stays up.
    const blinds = [];
    for (let i = 0; i < 5; i++) {
      const b = P['blind' + i]; if (!b) continue;
      b.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(b), top = box.max.y, h = box.max.y - box.min.y, v = new THREE.Vector3();
      const parts = [];
      b.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry = o.geometry.clone();
        // plain floats, so a long run of cloth cannot overflow a packed attribute
        const src = o.geometry.attributes.position, base = new Float32Array(src.count * 3), w = new Float32Array(src.count);
        for (let k = 0; k < src.count; k++) { base[k * 3] = src.getX(k); base[k * 3 + 1] = src.getY(k); base[k * 3 + 2] = src.getZ(k); }
        const pos = new THREE.BufferAttribute(base.slice(), 3); o.geometry.setAttribute('position', pos); o.frustumCulled = false;
        // one metre down in the world, as a step in this mesh's own space (the model's nodes are turned and scaled)
        const inv = new THREE.Matrix4().copy(o.matrixWorld).invert(), down = new THREE.Vector3(0, -1, 0).applyMatrix4(inv).sub(new THREE.Vector3().applyMatrix4(inv));
        for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld); w[k] = clamp01((top - 0.3 * h - v.y) / (0.2 * h)); }   // 0 at the roller, 1 from the lower part down
        parts.push({ pos, base, w, down, n: 3 });
      });
      blinds.push(parts);
    }
    function runBlinds(d) {
      for (const parts of blinds) for (const m of parts) {
        for (let k = 0; k < m.pos.count; k++) if (m.w[k] > 0) { const j = k * m.n, f = d * m.w[k]; m.pos.setXYZ(k, m.base[j] + m.down.x * f, m.base[j + 1] + m.down.y * f, m.base[j + 2] + m.down.z * f); }
        m.pos.needsUpdate = true;
      }
    }
    const falls = (cut) => !cut.root && !cut.a;
    const SLID = V([-2.55, 0.95, -0.72]);
    function pose(t, cut) {
      const c = reset('coaster');
      if (c && cut.moved.has('coaster')) { /* taken off the edge: it lies wherever it was put */ }
      else if (c && t > T.coaster) { const k = span(t, T.coaster, T.panel); c.position.set(-2.4 + 0.1 * k, 0.95 * (1 - fall(k)) + 0.035, -0.43 + 0.75 * k); tilt(c, X, k * 6); }
      const run = !cut.root && t > T.panel;
      glow.intensity = run ? 0.22 * ease(span(t, T.panel, T.panel + 0.3)) : 0;
      runBlinds(run && t > T.blinds ? 1.9 * ease(span(t, T.blinds, T.sensor - 0.5)) : 0);
      const gone = cut.moved.has('ice_bucket'), wet = run && t > T.tap && !cut.moved.has('tap');   // the water is back, and the tap is open
      if (!gone) reset('ice_bucket');
      stream.visible = wet;
      if (wet) { const y0 = gone ? 0.955 : 0.985, len = (MOUTH[1] - y0) * clamp01((t - T.tap) / 0.12); stream.scale.set(1 + 0.12 * Math.sin(t * 46), len, 1 + 0.12 * Math.cos(t * 39)); stream.position.set(MOUTH[0], MOUTH[1] - len / 2, MOUTH[2]); }
      ring.visible = gone; pool.visible = gone && wet && t > T.tap + 0.15;
      if (pool.visible) { const r = 0.03 + 0.24 * ease(span(t, T.tap + 0.15, T.sensor)); pool.scale.set(r * 1.3, r, 1); }
      runSteam(wet && !gone ? t - T.bucket : -1);
      const h = reset('hoist');
      if (h && falls(cut)) {
        if (t > T.vent && t < T.hoist) h.position.x += Math.sin(t * 80) * 0.01;
        if (t > T.hoist) { const f = fall(span(t, T.hoist, T.freeze)); h.position.y -= 4.6 * f; tilt(h, X, 0.3 * f); }
      }
    }
    const at = V;
    const mist = (cut) => { if (falls(cut)) for (const p of [[-3, 3.8, -1.4], [0, 3.8, -1.4], [3, 3.8, -1.4], [0, 3.8, 1.4]]) kit.bursts.water(at(p), 70, 1.6); };
    const events = [
      [T.coaster + 0.05, (cut) => { if (!cut.root) kit.sound.play('box'); }],
      [T.panel, (cut) => { if (cut.root) return; kit.sound.play('box'); kit.sound.play('switch'); }],
      [T.blinds, (cut) => { if (!cut.root) kit.sound.play('slide'); }],
      [T.tap, (cut) => { if (!cut.root && !cut.moved.has('tap')) kit.sound.play('valve'); }],
      [T.bucket, (cut) => { if (!cut.root && !cut.a) kit.sound.play('steam'); }],
      [T.sensor, mist],
      [T.vent, (cut) => { if (!falls(cut)) return; kit.sound.play('bang'); kit.sound.play('surge'); kit.bursts.water(at([0.2, 5.6, -0.9]), 220, 2.2); }],
      [T.hoist, (cut) => { if (falls(cut)) { kit.sound.play('peg'); kit.bursts.sparks(at([0.4, 5.8, -0.75]), 70, 2.0); } }],
      [T.freeze, (cut) => { if (falls(cut)) { kit.sound.play('crash'); kit.bursts.impact(at([0.4, 0.5, -0.6]), 1.3); } }],
    ];
    const CLAIRE = { cam: { pos: [0.4, 1.55, -2.0], look: [0.4, 1.3, -0.15] } };
    // the night as it really runs, with what you did in it
    function live(cut) {
      const s = [];
      s.push({ dur: 1.6, lens: 35, chain: [-0.2, T.panel + 0.1], cam: { pos: [-1.3, 1.4, 0.9], look: [-2.4, 0.8, -0.3] }, to: { pos: [-1.3, 1.4, 0.9], look: [-2.35, 0.3, 0.1] }, sounds: ['bang'], caption: cut.root ? 'The pipes knock. Nothing is on the edge to fall.' : 'The pipes knock. The coaster drops on the panel.' });
      if (cut.root) {
        s.push({ dur: 2.4, lens: 50, chain: [T.panel + 0.1, T.panel + 0.3], ...CLAIRE, caption: 'The panel never wakes. Claire turns a page.' });
        return s;
      }
      s.push({ dur: 1.6, lens: 28, chain: [T.blinds, T.tap + 0.8], cam: { pos: [0.0, 1.6, 1.0], look: [5.0, 2.2, -1.6] }, caption: 'The night scene runs. Every blind comes down.' });
      s.push({ dur: 2.0, lens: 40, chain: [T.tap - 0.1, T.sensor - 0.3], cam: { pos: [-3.3, 1.45, 0.3], look: [-4.08, 1.2, -1.05] }, to: { pos: [-3.25, 1.45, 0.4], look: [-4.06, 1.55, -1.05] }, caption: cut.a ? (cut.moved.has('tap') ? 'The water is back, but the tap is shut.' : 'Water runs onto the bar. No ice, no steam.') : 'Boiling water into the ice bucket. Steam climbs.' });
      if (cut.a) {
        s.push({ dur: 2.6, lens: 50, chain: [T.vent, T.vent + 0.2], ...CLAIRE, caption: 'The roof stays shut. Claire looks at the glass, not up.' });
        return s;
      }
      s.push({ dur: 1.5, lens: 28, chain: [T.sensor - 0.2, T.hoist], cam: { pos: [-1.0, 1.5, 2.0], look: [0.2, 4.5, -0.9] }, shake: 0.02, caption: 'The alarm throws the roof vent open. It slams.' });
      if (cut.away) {
        s.push({ dur: 1.6, lens: 24, chain: [T.hoist, T.freeze], cam: { pos: [-0.8, 0.7, -2.4], look: [0.4, 2.4, -0.5] }, shake: 0.01, caption: 'The hoist comes down on an empty table.' });
        s.push({ dur: 2.4, lens: 35, chain: [T.freeze, T.freeze], cam: { pos: [0.4, 1.6, 0.4], look: [2.6, 1.4, 2.3] }, caption: 'Claire is by the lift, staring.' });
        return s;
      }
      // nobody moved her: the hook jumps, the hoist starts down, and the picture cuts while it is still in the air
      s.push({ dur: 1.9, lens: 24, chain: [T.hoist - 0.1, T.hoist + 0.42], ease: 'ramp', cam: { pos: [-0.6, 0.6, -2.2], look: [0.4, 2.6, -0.5] }, to: { pos: [-0.6, 0.6, -2.2], look: [0.4, 3.4, -0.6] }, shake: 0.01, caption: 'The hook jumps off its eye, over Claire.' });
      s.push({ dur: 0.7, lens: 50, chain: [T.hoist + 0.42, T.hoist + 0.48], cam: { pos: [0.45, 1.5, -0.45], look: [0.4, 1.45, -1.6] }, caption: '' });
      return s;
    }
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), live, events, falls };
  },
};

export default level;
// every line spoken on this level: [{ speaker, text, mood, level }], for the voice tools
export const LINES = linesOf(level);
