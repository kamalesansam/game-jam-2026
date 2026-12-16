import * as THREE from 'three';
import { linesOf } from './lines.js';

// Level 6. The west landing, floor 24, 11:22 PM. Sam and Tanu. The finale.
// Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 6.
// The place is the skywalk's own west landing with the span gone (src/floor-main.js builds it, as the ending's page
// does). Everything in the chain is real: the steel bolt cap is the threshold's own bolt head, the drain is the
// landing's grate, the handrail is the span's first two lengths, still on the south jamb and hanging out over the
// drop, the sign and the breaker panel are models, and the lamp feed is a length of cable.
//
// The chain: a gust comes out of the lift doors behind the two of them and rolls the bolt cap on its edge across the
// wet granite. It drops into the drain slot and jams it, and the rain backs up across the landing.
//   a  the lamp row's feed was torn out with the span: its bare end lies on the drain grate, still live. The water
//      carries it across the whole landing.
//   b  nothing grips on flooded granite: the wet floor sign skates across it and over the edge. The one thing to
//      hold at the edge is the handrail stub, and its sleeve has slid off the joint: with weight on it, its last
//      bolt walks and it goes down into the gap.
// What saves them: the bolt cap picked up (nothing jams, nothing floods), or both strands: the feed's breaker thrown
// in the panel, and the stub's sleeve slid home over its joint. Each lead is the other's to save.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (a) => new THREE.Vector3().fromArray(a);
// a mesh's geometry in the world's own metres, as plain floats (the room's meshes are packed small, and packed
// numbers cannot hold a moved copy), with only the faces that pass `keep` (given the three world corners' heights)
function worldGeometry(mesh, keep) {
  mesh.updateWorldMatrix(true, false);
  const src = mesh.geometry, P = src.attributes.position, N = src.attributes.normal, n = P.count, v = new THREE.Vector3();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3);
    if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (N) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (const k of ['uv', 'uv1', 'uv2']) if (src.attributes[k]) g.setAttribute(k, src.attributes[k]);
  const ix = src.index ? Array.from(src.index.array) : [...Array(n).keys()], out = [];
  for (let i = 0; i < ix.length; i += 3) if (!keep || keep(pos[ix[i] * 3 + 1], pos[ix[i + 1] * 3 + 1], pos[ix[i + 2] * 3 + 1])) out.push(ix[i], ix[i + 1], ix[i + 2]);
  g.setIndex(out);
  return g;
}
const CAP = [-6.6, 0, 0.85], SLOT = [-4.84, 0, 0.22];         // where the cap lies, and the drain slot it drops into
const SIGN = [-6.0, 0, 1.0], OVER = [-4.5, 0, 0.8];             // the sign, and where it leaves the landing
const JOINT = [-4.585, 1.1, 1.445];                            // where the handrail stub meets its fitting in the landing's end
const FEED = [-4.8, 2.42, -0.62], BARE = [-4.74, 0.016, -0.42]; // where the feed leaves the arch, and its bare end on the grate
const PANEL = [-6.15, 1.05, -1.445];                           // the breaker panel: its back is on the north wall (z -1.75)

const level = {
  id: 6, room: 'skywalk', banter: 'landing', floor: 24, place: 'the west landing',
  who: { id: 'partner', danger: [-4.7, 0.3], marks: [[-5.5, -0.3], [-5.8, -1.0]] },   // the other lead: whoever you are not. marks: where the two stand in a film
  start: { a: [-6.45, -0.45], b: [-5.4, -0.95], look: [-4.2, 0.1] },   // b is out of the middle: the landing is two steps wide
  clock: [23, 22, 0], clockText: '11:22 PM', read: 120,
  light: { fill: 1.2, reach: 6, hint: 9 },
  // a small landing with one side open: the camera sits closer, and may hang out over the gap (the edge only stops
  // people), but stays out of the walls, the soffit and the portal's jambs and header
  camera: { shoulder: 0.25, dist: 2.2 },
  cameraBoxes: [{ lo: [-6.85, 0.3, -1.5], hi: [-3.2, 2.6, 1.5] }, { past: -4.95, lo: [-6.85, 0.3, -1.3], hi: [-3.2, 2.2, 1.3] }],
  models: ['WetFloorSign_01', 'power_box_01'],
  card: ['11:20 PM. The west landing, floor 24.', 'Where the span was. The four are safe. That leaves the two of you.'],
  cardLine: 'Floor 24, 11:22 PM',
  next: '/ending.html?play', last: true,
  text: {
    goal: 'It comes for the two of you at 11:22. Find what starts it, and stop it.',
    keys: 'W A S D to move. Mouse to look. E uses what you are looking at.',
    run: 'T lets 11:22 come. Or keep looking for the smallest thing.',
    back: 'It has not happened yet.',
    miss: 'It took you both at the edge. It is 11:20 again.',
    saved: { root: ['', ''], strands: ['', ''], away: ['', ''] },
    after: { root: ['That was it? One bolt cap?', 'A bolt cap. All of tonight, and it ends on a bolt cap.'], any: ['We are still here. Both of us.', 'Still standing. You and me.'] },
  },
  saves: [
    { id: 'cap', kind: 'press', name: 'Bolt cap', action: 'Pick it up', at: [CAP[0], 0.05, CAP[2]], reach: 0.9, cut: 'root', moves: 'cap', sound: 'pickup', say: ['I have the bolt cap. Nothing loose on this floor now.', 'One steel cap, off the granite. Let it blow.'] },
    { id: 'breaker', kind: 'press', name: 'Breaker panel', action: 'Throw the lamp feed breaker', at: [PANEL[0] + 0.1, 1.3, -1.45], reach: 1.0, cut: 'a', moves: 'breaker', sound: 'switch', say: ['The lamp feed is dead. That cable can lie in all the water it likes.', 'Breaker is off. The torn feed is just a cable now.'] },
    { id: 'sleeve', kind: 'press', name: 'Handrail stub', action: 'Slide its sleeve home', at: [-4.62, 1.1, 1.4], reach: 1.1, cut: 'b', moves: 'sleeve', sound: 'locked', say: ['The sleeve is home. That rail will take a hand on it now.', 'Sleeve is over the joint. The stub is one piece with the wall again.'] },
  ],
  // the hints, least first: each is one close look at a small thing on this landing. None of them shows what it leads to.
  hints: ({ T }) => [
    { key: 'cap', caption: 'A steel bolt cap, loose on the wet granite.', say: 'A bolt cap. Loose on the floor, by the lift doors.', dur: 2.0, lens: 50, fstop: 4, lit: 5, chain: [-0.3, 0.12], cam: { pos: [CAP[0] + 0.5, 0.2, CAP[2] - 0.4], look: [CAP[0], 0.035, CAP[2]] }, to: { pos: [CAP[0] + 0.45, 0.18, CAP[2] - 0.35], look: [CAP[0], 0.035, CAP[2]] } },
    { key: 'drain', caption: 'The drain at the threshold, taking the rain away.', say: 'The drain along the edge. Everything the rain brings goes down it.', dur: 1.8, lens: 50, fstop: 4, lit: 5, chain: [0, 0.2], cam: { pos: [-5.45, 0.42, 0.75], look: [SLOT[0], 0, SLOT[2]] } },
    { key: 'feed', caption: 'A torn lamp feed, its bare end on the grate.', say: 'A cable hanging from the arch. Torn, and its bare end is lying on the drain.', dur: 2.0, lens: 50, fstop: 5.6, lit: 4, chain: [0, 0.2], cam: { pos: [-5.5, 0.35, 0.1], look: [BARE[0], 0.05, BARE[2]] }, to: { pos: [-5.45, 0.4, 0.05], look: [-4.76, 0.14, -0.46] } },
    { key: 'sign', caption: 'A wet floor sign, standing loose by the wall.', say: 'The wet floor sign. Nothing is holding it down.', dur: 1.8, lens: 35, fstop: 5.6, lit: 3, chain: [0, 0.2], cam: { pos: [-6.7, 0.7, 0.1], look: [SIGN[0], 0.3, SIGN[2]] } },
    { key: 'stub', caption: 'A stub of handrail over the drop, hanging low at its joint.', say: 'What is left of the handrail. It hangs low, and its sleeve is off the joint.', dur: 2.0, lens: 35, fstop: 5.6, lit: 6, chain: [0, 0.2], cam: { pos: [-5.55, 1.25, 0.55], look: [-4.2, 0.95, 1.45] }, to: { pos: [-5.5, 1.25, 0.6], look: [-4.3, 0.95, 1.45] } },
    { key: 'room', who: true, caption: 'The landing. The two of you, where the span was.', say: 'It is us. Right here, at the edge.', dur: 2.4, lens: 28, fstop: 5.6, lit: 0, chain: [0, 0.2], cam: { pos: [-3.3, 1.75, 0.9], look: [-5.65, 1.15, -0.6] }, to: { pos: [-3.15, 1.8, 0.95], look: [-5.65, 1.15, -0.6] } },
  ],

  make(room, kit) {
    const G = room.group;
    const T = { gust: 0, cap: 0.3, drain: 1.4, flood: 1.6, sign: 2.2, edge: 3.4, wire: 3.8, stub: 3.9, sweep: 4.6, freeze: 5.0 };
    room.span.updateWorldMatrix(true, true);

    // the bolt cap: the head of the threshold's own bolt (it went with the span), lying where the gust will find it
    let cap = null, capR = 0.034;
    room.span.traverse((m) => {
      if (cap || !m.isMesh) return;
      const b = new THREE.Box3().setFromObject(m), s = b.getSize(new THREE.Vector3());
      if (s.x > 0.12 || s.x < 0.03 || s.y > 0.08 || Math.abs(b.min.x + 4.534) > 0.02) return;   // the one small steel thing at the west bolt
      const g = worldGeometry(m), c = b.getCenter(new THREE.Vector3());
      g.translate(-c.x, -c.y, -c.z);
      cap = new THREE.Group(); const body = new THREE.Mesh(g, m.material); body.rotation.x = Math.PI / 2; cap.add(body);   // on its edge: its axis lies along z
      capR = s.x / 2; cap.userData.flat = s.y / 2;
      G.add(cap);
    });

    // the handrail stub: the span's first two lengths of rail (the tube and its standoffs, without the glass clamps that
    // went with the glass), still in its fitting on the landing's end and out over the drop. Its sleeve has slid off the
    // joint, so it hangs a few degrees low on one bolt.
    const stub = new THREE.Group(); stub.position.fromArray(JOINT); G.add(stub);
    let steel = null;
    for (const n of ['rail_0', 'rail_1']) {
      const r = room.parts[n];
      if (!r || !r.isMesh) continue;
      const g = worldGeometry(r, (a, b, c) => a > 0.95 && b > 0.95 && c > 0.95);
      g.translate(-JOINT[0], -JOINT[1], -JOINT[2]);
      steel = r.material; stub.add(new THREE.Mesh(g, steel));
    }
    steel = steel || new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 1 });
    const along = (len, r, x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 28), steel); m.rotation.z = Math.PI / 2; m.position.x = x; return m; };
    const spigot = along(0.05, 0.0225, -0.005); spigot.position.set(JOINT[0] - 0.005, JOINT[1], JOINT[2]); G.add(spigot);   // the fitting it sits on, in the landing's end
    const sleeve = along(0.075, 0.0305, 0.12); stub.add(sleeve);

    // the wet floor sign and the breaker panel (its back on the north wall, its door standing open)
    const sign = kit.prop('WetFloorSign_01', { height: 0.63 }); G.add(sign);
    const panel = kit.prop('power_box_01', { height: 0.5 }); panel.position.fromArray(PANEL); G.add(panel);

    // the torn lamp feed: down from the arch, its last hand's length lying on the drain grate, bare
    const path = new THREE.CatmullRomCurve3([V(FEED), V([FEED[0] + 0.01, 1.4, FEED[2] + 0.02]), V([FEED[0], 0.22, FEED[2] + 0.03]), V([FEED[0] + 0.02, 0.03, FEED[2] + 0.1]), V(BARE)]);
    const feed = new THREE.Mesh(new THREE.TubeGeometry(path, 48, 0.008, 8), new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.55, metalness: 0 }));
    const end = path.getPoint(1), dir = path.getTangent(1);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.035, 8), new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.35, metalness: 1 }));
    core.position.copy(end).addScaledVector(dir, 0.015); core.quaternion.setFromUnitVectors(Y, dir);
    G.add(feed, core);
    const arc = new THREE.PointLight(new THREE.Color(0.55, 0.75, 1.0), 0, 2.2, 2); arc.position.set(BARE[0], 0.12, BARE[2]); G.add(arc);   // small: a flicker on the water, no glow

    // the water: it backs up from the drain line and creeps west across the granite, one curved front
    const front = new THREE.Shape(); front.absellipse(0, 0, 1, 1, Math.PI / 2, Math.PI * 1.5, false); front.lineTo(0, 1);
    const water = new THREE.Mesh(new THREE.ShapeGeometry(front, 40), new THREE.MeshStandardMaterial({ color: 0x0a0d11, roughness: 0.03, metalness: 0.35, transparent: true, opacity: 0.62, depthWrite: false }));
    water.rotation.x = -Math.PI / 2; water.position.set(-4.62, 0.006, 0); water.visible = false; G.add(water);
    // rain on standing water: rings, each a raindrop's, opening and fading where the water has reached
    const ringGeo = new THREE.RingGeometry(0.86, 1, 28), rings = [];
    for (let i = 0; i < 22; i++) {
      const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xaebfd6, transparent: true, opacity: 0, depthWrite: false }));
      r.rotation.x = -Math.PI / 2; r.visible = false; r.renderOrder = 2; G.add(r); rings.push(r);
    }
    const rnd = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
    function rain(t, reach) {
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i], q = t / 0.6 + i / rings.length, n = Math.floor(q), life = q - n;
        const d = reach * Math.sqrt(rnd(i, n)) * 0.94, z = (rnd(n, i + 7) * 2 - 1) * 1.32;
        r.visible = reach > 0.2 && life < 0.9;
        if (!r.visible) continue;
        r.position.set(-4.66 - d * Math.sqrt(Math.max(0, 1 - (z / 1.74) ** 2)), 0.009, z);
        r.scale.setScalar(0.012 + 0.07 * life);
        r.material.opacity = 0.42 * (1 - life / 0.9) ** 1.5;
      }
    }

    // both strands have to be cut: dead water is still water to slide on, and a sound rail is no use in live water
    const falls = (cut) => !cut.root && !(cut.a && cut.b);
    const wet = (cut, t) => !cut.root && t > T.flood;
    const g9 = 9.81;
    function pose(t, cut) {
      // the cap: lying flat until the gust stands it on its edge and rolls it to the slot
      if (cap) {
        cap.visible = !cut.moved.has('cap');
        const k = ease(span(t, T.cap, T.drain)), up = span(t, T.gust, T.cap);
        cap.position.set(CAP[0] + (SLOT[0] - CAP[0]) * k, capR * up + cap.userData.flat * (1 - up), CAP[2] + (SLOT[2] - CAP[2]) * k + 0.05 * Math.sin(k * 5));
        cap.rotation.set(-Math.PI / 2 * (1 - up), 0, -((SLOT[0] - CAP[0]) * k) / capR);
        if (t > T.drain) { cap.position.y = capR * (1 - 1.5 * span(t, T.drain, T.drain + 0.15)); cap.rotation.x = 0.5 * span(t, T.drain, T.drain + 0.15); }   // half down the slot, wedged
      }
      // the water
      water.visible = wet(cut, t);
      const reach = water.visible ? 0.12 + 2.25 * ease(span(t, T.flood, T.wire)) : 0;
      if (water.visible) water.scale.set(reach, 1.74, 1);
      rain(t, reach);
      // the sign: on dry granite the gust only rocks it. On the water it skates to the edge and goes over.
      const rock = t > T.gust ? 0.05 * Math.sin(t * 7) * (1 - span(t, T.gust, T.sign)) : 0;
      const s = wet(cut, t) ? span(t, T.sign, T.edge) : 0, air = wet(cut, t) ? Math.max(0, t - T.edge) : 0;
      sign.position.set(SIGN[0] + (OVER[0] - SIGN[0]) * s * s + 1.3 * air, -0.5 * g9 * air * air, SIGN[2] + (OVER[2] - SIGN[2]) * s * s);
      sign.rotation.set(0, 0.5 + 0.9 * s, rock - 2.4 * air);
      // the feed's bare end, once the water has it
      arc.intensity = wet(cut, t) && !cut.a && t > T.wire ? 0.5 + 0.4 * Math.sin(t * 61) * Math.sin(t * 23) : 0;
      // the stub: with its sleeve home it is one rail with its fitting and holds. Off the joint, it hangs low on one
      // bolt, works in the gust, and when weight comes on it the bolt walks and it goes down into the gap.
      const home = cut.moved.has('sleeve');
      sleeve.position.x = home ? 0.012 : 0.12;
      stub.position.fromArray(JOINT);
      stub.rotation.set(0, 0, home ? 0 : -0.045 - 0.012 * Math.sin(t * 5.1) * span(t, T.gust, T.cap + 0.4));
      if (!home && wet(cut, t) && t > T.stub) { const d = t - T.stub; stub.rotation.z -= Math.min(1.35, 2.2 * d * d); stub.position.y -= 0.5 * g9 * Math.max(0, d - 0.25) ** 2; stub.position.x += 0.4 * Math.max(0, d - 0.25); }
    }
    const at = V;
    const events = [
      [T.gust, () => kit.sound.play('gust')],
      [T.drain, (cut) => { if (!cut.root) kit.sound.play('peg'); }],
      [T.edge, (cut) => { if (!cut.root) kit.sound.play('slide'); }],
      [T.wire, (cut) => { if (cut.root) return; if (cut.a) return; kit.sound.play('spark'); kit.bursts.sparks(at([BARE[0], 0.05, BARE[2]]), 50, 2.0); }],
      [T.wire + 0.4, (cut) => { if (!cut.root && !cut.a) kit.bursts.sparks(at([-5.3, 0.04, -0.1]), 30, 1.6); }],
      [T.stub, (cut) => { if (!cut.root) kit.sound.play(cut.b ? 'groan' : 'tear'); }],
    ];
    const US = { cam: { pos: [-4.0, 1.6, -0.5], look: [-5.9, 1.3, 0.0] } };
    // the night as it really runs, with what you did in it
    function live(cut) {
      const s = [];
      s.push({ dur: 2.0, lens: 35, chain: [-0.2, T.drain + 0.1], cam: { pos: [-5.9, 0.28, 0.1], look: [CAP[0], 0.05, CAP[2]] }, to: { pos: [-5.75, 0.28, 0.05], look: [SLOT[0], 0.02, SLOT[2]] }, caption: cut.root ? 'A gust from the lift doors. Nothing on the granite to roll.' : 'A gust from the lift doors. The bolt cap rolls.' });
      if (cut.root) {
        s.push({ dur: 2.6, lens: 35, chain: [T.drain, T.drain + 0.2], ...US, caption: 'The rain runs away down the drain. The gust passes.' });
        return s;
      }
      s.push({ dur: 1.8, lens: 28, chain: [T.drain, T.sign + 0.2], cam: { pos: [-6.5, 1.0, 1.1], look: [-4.85, 0.0, 0.1] }, caption: 'It jams the drain slot. The rain backs up.' });
      s.push({ dur: 1.9, lens: 35, chain: [T.sign, T.edge + 0.45], cam: { pos: [-6.8, 0.7, -0.35], look: [-5.4, 0.3, 0.95] }, to: { pos: [-6.6, 0.7, -0.3], look: [-4.6, 0.3, 0.8] }, caption: 'The sign skates on it, over the edge. Nothing grips.' });
      s.push({ dur: 1.8, lens: 50, chain: [T.wire - 0.3, T.wire + 0.6], cam: { pos: [-5.5, 0.35, 0.1], look: [BARE[0], 0.05, BARE[2]] }, caption: cut.a ? 'The water reaches the torn feed. It is dead.' : 'The water reaches the torn feed. It is live.' });
      s.push({ dur: 1.9, lens: 35, chain: [T.stub - 0.15, T.sweep], cam: { pos: [-5.7, 1.45, 0.45], look: [-4.3, 1.0, 1.42] }, shake: cut.b ? 0 : 0.012, caption: cut.b ? 'The handrail stub takes the weight. It holds.' : 'The handrail stub takes the weight. Its bolt walks.' });
      if (!falls(cut)) {
        s.push({ dur: 2.6, lens: 35, chain: [T.sweep, T.freeze], ...US, caption: 'The gust dies. You are both still standing.' });
        return s;
      }
      // nothing stopped one of them: the picture cuts while it is still coming
      s.push({ dur: 1.4, lens: 24, chain: [T.sweep - 0.1, T.freeze - 0.12], ease: 'ramp', cam: { pos: [-6.8, 1.7, 1.0], look: [-5.2, 1.25, -0.5] }, shake: 0.012, caption: cut.b ? 'The rail holds. The water under it is live.' : 'Nothing left to hold at the edge.' });
      const w = kit.who.pos;   // the last look is at the one you could not save
    s.push({ dur: 0.7, lens: 50, chain: [T.freeze - 0.12, T.freeze - 0.08], cam: { pos: [w.x + 1.05, 1.52, w.z + 0.4], look: [w.x, 1.5, w.z] }, caption: '' });
      return s;
    }
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze + 1.5), cut), live, events, falls };
  },
};

export default level;
// every line spoken on this level: [{ speaker, text, mood, level }], for the voice tools
export const LINES = linesOf(level);
