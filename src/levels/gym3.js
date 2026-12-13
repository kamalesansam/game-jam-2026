import * as THREE from 'three';
import { linesOf } from './lines.js';
import { springCollar, RACK } from '../engine/activity.js';
import { prop } from '../engine/assets.js';

// Level 3. The gym, 11:16 PM. Joel. The chain is teammate t4nu's (branch tx4nu-dev, src/levels/gym3.js at 9f1dc17), on
// this room's own models: Joel benches in the power rack (its own bench and J-hooks, its own safety arms: activity.js
// rigRack), the bar is the barbell pack's, the loose collar is the pack's spring collar, the phone is the office
// worker's. Nothing here is built from boxes.
//
// The chain: Joel benches alone, earbuds in, no spotter. One spring collar is lying on the floor, so the plates on the
// loose end of his bar creep out a few millimetres with every rep. On rep eight his phone lights up on the floor by his
// head; he turns to look, the bar dips, the loose plates slide off, the bar see-saws and the heavy side comes down
// across his throat. The safety arms are in the lowest hole, where he left them after squats, too low to catch it.
// Any one small thing stops it:
//   root  clip the collar back on: the plates cannot move
//   a     take his phone out of his sight: he never looks away, finishes the set and racks the bar
//   b     raise the safety arms to his chest: the bar lands on steel, not on Joel
//   away  talk him off the bench
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const lerp = THREE.MathUtils.lerp;
const V = (a) => new THREE.Vector3().fromArray(a);

// The rack stands at (2.9, 0, 2.2), turned round (room.json): a point in its own frame (X across, Z along the bench
// towards Joel's feet, the uprights at -Z) in the room's.
const RX = 2.9, RZ = 2.2;
const rk = (x, y, z) => [RX - x, y, RZ - z];
const ARMS = { low: -0.32, set: -0.02 };   // the safety arms, from where the model has them (top 0.646 m): the lowest hole, and just under his chest
const armTop = (dy) => RACK.rig.armTop + dy;
const THROAT = 0.6;                          // the bar's middle, resting on his neck
const BAR_END = rk(0.86, 0.98, -0.295);   // the bare end of his bar, racked, if his bench is not up yet
const COLLAR_FLOOR = rk(0.95, 0, 0.55), PHONE_FLOOR = rk(0.36, 0.005, -0.12);
let joel = null;                             // Joel's bench (activity.js benchPress), once he is lying on it
const BOOMBOX_FLOOR = [4.62, 0, 2.62];       // on the floor against the east wall, by his rack (room.json had it inside the dumbbell rack)

// The machines as the shapes they are. room.json gives one box per model, as wide as its widest part, and 6.5 m2 of
// open floor round the flat bench, the rack, the bar on the platform and the pulldown stopped the leads with nothing
// there. Each is now a few boxes, measured from its own mesh at body height on a 5 cm grid, each as tall as what it
// covers (a bench pad is low, an upright is tall). [x, z, half x, half z, top, bottom]
const SOLIDS = {
  lat_pulldown: [[-4.475, 1.575, 0.075, 0.025, 2.3], [-4.525, 0.45, 0.125, 0.4, 2.3], [-4.25, 0.45, 1.0, 0.2, 2.3], [-4.025, 1.15, 0.525, 0.1, 2.3], [-4.175, 1.4, 0.475, 0.15, 2.3], [-3.725, 0.575, 0.475, 0.475, 1.4]],
  bench_press: [[-0.5, 2.7, 0.25, 0.8, 0.5], [-0.5, 1.775, 1.2, 0.175, 1.27]],
  barbell: [[2.075, -0.9, 0.075, 0.15, 0.45], [1.775, -0.925, 0.075, 0.175, 0.45], [1.35, -0.925, 0.1, 0.225, 0.45], [0.5, -0.95, 0.1, 0.25, 0.45], [0.85, -0.95, 0.1, 0.25, 0.45], [1.85, -0.325, 0.1, 0.125, 0.45], [0.95, -0.6, 1.1, 0.1, 0.45]],
  power_rack: [[2.9, 1.9, 0.2, 0.65, 0.5], [2.325, 2.375, 0.125, 0.525, 2.2], [3.475, 2.375, 0.125, 0.525, 2.2], [2.9, 3.025, 0.9, 0.125, 2.2],
    [2.9, 1.33, 0.38, 0.15, 0.6],                 // Joel's legs and feet, off the end of the bench
    [2.9, 2.27, 1.12, 0.32, 1.35, 0.45]],         // his loaded bar, wherever it is in a rep, out past the uprights
};
// the room's boxes for those machines, swapped for their shapes (once: the lift page builds this room too)
function shapeSolids(room) {
  const d = room.data;
  if (d.shaped) return;
  d.shaped = true;
  d.colliders = d.colliders.filter((c) => !SOLIDS[c.name]).concat(Object.entries(SOLIDS).flatMap(([name, list]) =>
    list.map(([x, z, hx, hz, top, bottom = 0]) => ({ name, pos: [x, (top + bottom) / 2, z], half: [hx, (top - bottom) / 2, hz], rotY: 0 }))));
}
const bench = () => (joel && joel.bench) || null;

const level = {
  id: 3, room: 'gym', floor: 21, place: 'the gym',
  // Joel benches in the power rack. at: where he stands up, beside it, when he leaves; talkAt: over his chest
  who: { id: 'joel', name: 'Joel', at: [1.85, 1.6], face: [2.9, 2.0], talkAt: rk(0, 0.95, 0.25), away: [3.2, 3.62], path: [[1.8, 3.5]], danger: [RX, RZ] },
  start: { a: [-2.2, 1.8], b: [-2.9, 1.25], look: [2.4, 1.9] },   // out in the room, the rack in view
  clock: [23, 16, 0], clockText: '11:16 PM', read: 120,
  light: { fill: 6.0, reach: 8, ambient: 2.6 },   // the gym's lights are on (owner: see the whole room); more rides with the camera
  look: { exposure: 1.85, cool: 0.25, bake: { walls: 2.4, dark: 2.2, floor: 1.6 } },
  models: ['phone'],
  slimKeep: ['bench_press', 'platform', 'barbell', 'power_rack', 'lat_pulldown', 'treadmill', 'dumbbell_rack'],   // exact shapes, drawn in no further
  card: ['11:14 PM. The gym.', 'Joel is benching alone. Earbuds in, no spotter.'],
  cardLine: 'Floor 21, 11:16 PM',
  next: '/?level=4',
  text: {
    goal: 'Something in this room kills Joel at 11:16. Find what starts it, and stop it.',
    keys: 'W A S D to move. Mouse to look. E uses or picks up what you are looking at. G throws.',
    run: 'T lets 11:16 come. Or keep looking.',
    back: 'It has not happened yet.',
    miss: 'The bar came down on Joel. It is 11:14 again.',
    saved: {
      root: ['Joel finished his set.', 'The collar held the plates. He never knew they could move.'],
      strands: ['Joel finished his set.', 'The bar never reached him.'],
      away: ['Joel was by the door.', 'The bench stayed empty.'],
    },
    after: { root: 'New best! Did you see that?', away: 'Desk says it was nothing. I will wait by the door till you two are done.', any: 'That was close. Good thing you were here.' },
  },
  // everything that can save him, each with the shared prompt (src/ui/prompt.js)
  saves: [
    // the collar is a real thing in your hands (as in t4nu's gym, tx4nu-dev): pick it up off the floor, carry it to the bare
    // end of his bar, and it clicks on by itself once it is close (or E at the bar end puts it on)
    { id: 'collar', kind: 'snap', prop: 'collar', at: (out) => (bench() && bench().endAt(out)) || out.fromArray(BAR_END), within: 0.7, cut: 'root',
      toName: 'Bare end of the bar', toAction: 'Clip the collar on', toReach: 1.9, sound: 'locked',
      place: (o) => { const b = bench(); if (!b) return false; b.collarOn(o, o.userData.thick); return true; },
      say: ['Collar is on. Those plates are not going anywhere.', 'Clipped on. The plates cannot creep now.'] },
    // hands on (src/levels/hands.js): his phone counts once it is out of his sight, picked up, set down or thrown
    { id: 'phone', kind: 'hold', prop: 'phone', away: 1.0, cut: 'a', sound: 'tray',
      say: ['His phone is out of sight. Nothing to look at.', 'Got his phone. He will not turn his head now.'] },
    { id: 'arms', kind: 'press', name: 'Safety arms', action: 'Raise them to his chest', at: rk(0.57, 0.42, 0.0), reach: 1.6, cut: 'b', sound: 'locked',
      say: ['Safety arms are up. If the bar drops, it lands on steel.', 'Arms are just under his chest now. The bar cannot reach his throat.'] },
  ],
  // what the leads can pick up, carry, set down anywhere, throw or shove (kg; sound when it hits something)
  hands: {
    collar: { name: 'Spring collar', mass: 0.15, sound: 'metal' },
    phone: { name: 'Joel\'s phone', mass: 0.2, sound: 'plastic' },
    flask: { name: 'Steel flask', mass: 0.7, sound: 'metal' },
    medicine_ball: { name: 'Medicine ball', mass: 5, sound: 'card', high: 0.95 },
    boombox: { name: 'Boombox', mass: 3, sound: 'plastic' },
  },
  // his phone is a thing of the room (hands need it before the room is made solid): on the floor by his head
  arrange(room) {
    shapeSolids(room);
    // the collar that fell off his bar, on the floor (made here, so the hands can pick it up: src/levels/hands.js)
    if (!room.props.collar) {
      try {
        const collar = springCollar();
        if (collar) {
          collar.position.fromArray(COLLAR_FLOOR); collar.position.y = collar.userData.thick / 2;
          collar.rotation.set(0, 0.6, Math.PI / 2); collar.name = 'collar';
          room.group.add(collar); room.props.collar = collar;
        }
      } catch { /* no barbell pack: the other saves still work */ }
    }
    if (room.props.boombox) room.props.boombox.position.set(...BOOMBOX_FLOOR);
    if (room.props.phone) return;
    try {
      const phone = prop('phone', { longest: 0.15 });
      phone.position.fromArray(PHONE_FLOOR); phone.rotation.y = 0.4; phone.name = 'phone';
      phone.traverse((m) => { if (m.isMesh) m.material = m.material.clone(); });
      room.group.add(phone); room.props.phone = phone;
    } catch { /* no phone model: the rest of the night still runs */ }
  },
  talk: {
    open: ['One more set. I am going for a new best.', 'Spotter? Nah, I do this every night.', 'Do not touch the music, it is my zone.', 'If my phone goes, ignore it.'],
    // a line can be a list of variants: the level says them in turn, and each has its own voice file
    good: [['Joel, the night desk is calling for you. Something about your car.', 'Joel, the desk downstairs wants you. They said it is about your car.', 'Joel! Night desk on the phone for you. Your car, they said.'],
      ['My car? Ugh. Fine, I will go see.', 'My car? Now? All right, all right, I am going.', 'Seriously? Fine. Do not touch my bar.']],
    // asking what they have seen (owner, 13 Dec): each question once, the answer goes in the leads' notebook (src/ui/clues.js)
    ask: [
      ['Seen anything strange in here tonight, Joel?', 'People keep pulling the collars off the bars. One of mine fell on the floor somewhere. I do not need it, the plates are tight.'],
      ['Is that rack set up right for you?', 'The safety arms? Still in the bottom hole from my squats. I never miss a rep on bench, so I leave them.'],
      ['Who keeps lighting up your phone?', 'Everyone, all night. I keep it on the floor by my head so I can see who it is between reps.'],
    ],
    bad: [
      [['Joel, that bar is going to kill you!', 'Joel, please, get out from under that bar!', 'Joel, stop! Something in here is going to kill you!'], ['It is a hundred kilos, I have done it a hundred times.', 'Relax. I lift this every night.', 'You are in my light. Move.']],
      [['Nice form.', 'Looking strong, Joel.'], ['Thanks. Now let me finish.', 'I know. One more set.']],
      [['Can I work in?', 'Mind if I jump in on that bar?'], ['After this set.', 'Not tonight. Ask me tomorrow.']],
      [['We saw the future. Get up.', 'We saw what happens next, Joel. Get off the platform.'], ['You two need sleep.', 'Sure you did. Go home.']],
    ],
  },
  // the hints, least first: each is one close look at a small thing in this room. None of them shows what it leads to.
  hints: ({ T }) => [
    { key: 'collar', caption: 'A spring collar, on the floor where it fell.', say: 'A spring collar. On the floor, by a bench.', dur: 2.0, lens: 50, fstop: 4, chain: [0.6, 1.4], cam: { pos: rk(1.45, 0.36, 1.05), look: rk(0.95, 0.03, 0.55) }, to: { pos: rk(1.4, 0.33, 1.0), look: rk(0.95, 0.03, 0.55) } },
    { key: 'plates', caption: 'Plates on a bare sleeve, creeping out with every rep.', say: 'The plates on a bar. Moving out, a little each time.', dur: 2.2, lens: 50, fstop: 4, chain: [T.rep0 + T.rep * 2.6, T.rep0 + T.rep * 3], cam: { pos: rk(1.75, 1.25, 0.55), look: rk(0.85, 1.0, -0.1) } },
    { key: 'arms', caption: 'Safety arms, in the lowest hole.', say: 'Safety arms on a rack. Set right down at the bottom.', dur: 1.8, lens: 35, fstop: 5.6, chain: [T.rep0 + 0.2, T.rep0 + 0.3], cam: { pos: rk(1.5, 0.55, 0.75), look: rk(0.57, 0.3, 0.0) } },
    { key: 'phone', caption: 'A phone on the floor, lighting up.', say: 'A phone on a gym floor. It lit up.', dur: 1.8, lens: 50, fstop: 4, chain: [T.phone - 0.2, T.phone + 0.6], cam: { pos: rk(0.8, 0.55, 0.45), look: rk(0.36, 0.01, -0.12) } },
    { key: 'room', who: true, caption: 'The gym. Joel, benching alone in the rack.', say: 'It is Joel. Benching in the rack, all alone.', dur: 2.4, lens: 35, fstop: 5.6, chain: [0, 2.2], cam: { pos: [-1.6, 1.8, 0.2], look: rk(0, 0.8, 0.2) }, to: { pos: [-1.5, 1.8, 0.3], look: rk(0, 0.8, 0.2) } },
  ],

  make(room, kit) {
    joel = kit.who || null;
    const P = room.props;
    level.arrange(room);   // the collar and his phone, on the floor. The lift page's film set has had it too; here it is made if it was not
    const phone = P.phone || null, screen = [];
    let glow = null;
    if (phone) {
      phone.traverse((m) => { if (m.isMesh) screen.push(m.material); });
      glow = new THREE.PointLight(0x9cc8ff, 0, 1.6, 2); glow.position.y = 0.12; phone.add(glow);
    }
    // a work light over the rack, so the bench reads in the dark gym
    const lamp = new THREE.SpotLight(0xffd9b0, 12, 5, 0.75, 0.6, 1.6);
    lamp.position.fromArray(rk(0.3, 2.7, 0.5)); lamp.target.position.fromArray(rk(0, 0.4, 0.3)); room.group.add(lamp, lamp.target);
    // the gym's ceiling lights, on: a soft neutral white over each corner of the room, so every machine reads
    for (const [x, z] of [[-2.6, -1.8], [2.6, -1.8], [-2.6, 2.0], [2.2, 2.0]]) {
      const l = new THREE.PointLight(0xfff1e2, 7, 7.5, 2); l.position.set(x, 3.3, z); room.group.add(l);
    }

    const T = { lift: 0, rep0: 0.4, rep: 2.2, phone: 7.0, turn: 7.1, dip: 7.5, slide: 7.65, off: 8.0, tip: 8.05, drop: 8.45, freeze: 9.3 };
    const falls = (cut) => !cut.root && !cut.a && !cut.b;
    const S = { p: [0, 0, 0], tilt: 0, out: 0, drop: 0, grab: 0, head: 0, lit: 0 };
    const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    // the night as a pure function of chain time (t4nu's compute(), on the rack's points: B is fitted to Joel's arms)
    function compute(t, cut, B) {
      Object.assign(S, { p: B.hooks.slice(), tilt: 0, out: 0, drop: 0, grab: 0, head: 0, lit: 0 });
      if (t < 0 || cut.away) return;
      const lifted = [B.hooks[0], B.hooks[1] + 0.06, B.hooks[2]];
      const k0 = span(t, 0, T.rep0);
      S.p = k0 < 0.3 ? mix(B.hooks, lifted, ease(k0 / 0.3)) : mix(lifted, B.top, ease((k0 - 0.3) / 0.7));
      if (t >= T.rep0) {
        const n = (t - T.rep0) / T.rep, u = n % 1;
        S.p = mix(B.top, B.chest, Math.sin(Math.PI * u) ** 2);
        if (!cut.root) S.out = 0.012 * Math.min(n, 3.3);
      }
      if (t < T.phone) return;
      S.lit = cut.a ? 0 : 0.75 + 0.25 * Math.sin(t * 6);
      if (cut.root || cut.a) {   // he finishes the set; with the collar on he glances, the bar wobbles, he steadies it
        if (!cut.a) { S.head = 0.5 * Math.sin(Math.PI * span(t, T.turn, T.turn + 1.0)); S.tilt = -0.05 * Math.sin(Math.PI * span(t, T.dip, T.dip + 0.8)); }
        if (t > T.freeze - 0.9) S.p = mix(S.p, B.hooks, ease(span(t, T.freeze - 0.9, T.freeze)));
        return;
      }
      const low = [0, B.chest[1] + 0.02, B.chest[2]];
      S.head = 0.9 * ease(span(t, T.turn, T.turn + 0.3));
      S.p = mix(B.top, low, ease(span(t, T.phone, T.dip)));
      S.tilt = -0.14 * ease(span(t, T.dip, T.slide + 0.15));   // the loose end (+X) dips
      S.out += 0.62 * ease(span(t, T.slide, T.off));            // and its plates slide off the sleeve
      S.drop = fall(span(t, T.off, T.off + 0.35));
      if (t > T.tip) {   // the bar see-saws: the loaded end comes down, onto the arms or onto him
        const k = span(t, T.tip, T.drop), end = cut.b ? 0.05 : 0.34;
        const stop = cut.b ? armTop(ARMS.set) + 0.014 + 0.57 * Math.sin(end) : THROAT;
        S.tilt = lerp(-0.14, end, ease(k));
        S.p = [0, lerp(low[1], stop, fall(k)), low[2] + (cut.b ? -0.04 : -0.2) * ease(k)];
        S.grab = ease(k);                       // his hands close in on the bar to shove it off
        S.head = lerp(0.9, 0.25, ease(k));      // and his face comes back round from the phone
      }
    }
    function pose(t, cut) {
      const b = bench();
      if (b) {
        b.arms(cut.b ? ARMS.set : ARMS.low);
        compute(t, cut, b.B);
        b.drive(t > 0 ? S : null);   // at 0 (the room between films) he keeps to his own sets
      } else S.lit = 0;
      const lit = phone && !cut.a ? S.lit : 0;
      for (const m of screen) m.emissive.setRGB(0.35 * lit, 0.5 * lit, 0.75 * lit);
      if (glow) glow.intensity = lit * 1.4;
    }
    const at = V;
    const events = [
      [T.rep0 + 0.1, () => kit.sound.play('tray')],
      [T.phone, (cut) => { if (!cut.a) kit.sound.play('switch'); }],
      [T.slide, (cut) => { if (falls(cut)) kit.sound.play('slide'); }],
      [T.off + 0.35, (cut) => { if (falls(cut) || (!cut.root && !cut.a)) { kit.sound.play('crash'); kit.bursts.dust(at(rk(1.5, 0.05, 0.05)), 90, 1.4); } }],
      [T.drop, (cut) => {
        if (cut.root || cut.a) return;
        if (cut.b) { kit.sound.play('locked'); kit.sound.play('bang'); kit.bursts.sparks(at(rk(-0.57, armTop(ARMS.set), 0.0)), 70, 2.4); return; }
        kit.sound.play('bang'); kit.sound.play('crash'); kit.bursts.impact(at(rk(-0.9, 0.05, 0.0)), 0.8);
      }],
    ];
    const CAM = {
      joel: { pos: rk(1.4, 1.75, 1.1), look: rk(0, 0.75, 0.15) },
      plates: { pos: rk(1.75, 1.25, 0.55), look: rk(0.85, 1.0, -0.1) },
      phone: { pos: rk(0.55, 1.9, 0.95), look: rk(0.25, 0.45, -0.15) },   // from over his knees: his face, the bar and the phone
      slide: { pos: rk(1.6, 1.5, 0.95), look: rk(0.85, 0.75, 0.0) },
      drop: { pos: rk(1.5, 1.0, 0.8), look: rk(0, 0.65, 0.0) },
      // the moment itself stays off-screen: cut to the plates on the floor, then the phone
      floor: { pos: rk(2.2, 0.5, 0.75), look: rk(1.5, 0.15, 0.05) },
      buzz: { pos: rk(0.85, 0.45, 0.4), look: rk(0.36, 0.01, -0.12) },
      pinned: { pos: rk(1.35, 0.85, 0.35), look: rk(0, 0.62, 0.0) },
    };
    // the night as it really runs, with what you did in it
    function live(cut) {
      const s = [];
      if (cut.away) {
        s.push({ dur: 2.0, lens: 35, chain: [-0.3, 0], cam: CAM.joel, caption: 'The bench is empty. The bar sits on its hooks.' });
        s.push({ dur: 2.2, lens: 35, chain: [0, 0], cam: { pos: [0.4, 1.6, 0.6], look: [3.2, 1.4, 3.6] }, caption: 'Joel is by the door, on the phone to the night desk.' });
        return s;
      }
      s.push({ dur: 2.0, lens: 35, chain: [0, T.rep0 + T.rep], cam: CAM.joel, caption: 'Joel starts his set.' });
      s.push({ dur: 1.6, lens: 35, chain: [T.rep0 + T.rep, T.phone - 0.1], cam: CAM.plates, caption: cut.root ? 'The collar holds the plates tight.' : 'The loose plates creep out with every rep.' });
      if (cut.root || cut.a) {
        s.push({ dur: 1.8, lens: 35, chain: [T.phone - 0.1, T.dip + 0.8], cam: CAM.phone, caption: cut.a ? 'Somewhere out of sight, his phone lights up. He never looks.' : 'His phone lights up. He turns, the bar wobbles, and he steadies it.' });
        s.push({ dur: 2.4, lens: 35, chain: [T.dip + 0.8, T.freeze], cam: CAM.joel, caption: 'He finishes the set and racks the bar.' });
        return s;
      }
      s.push({ dur: 1.3, lens: 35, chain: [T.phone - 0.1, T.turn + 0.3], cam: CAM.phone, caption: 'His phone lights up. He turns to look.' });
      s.push({ dur: 1.3, lens: 28, chain: [T.turn + 0.3, T.off + 0.2], ease: 'ramp', cam: CAM.slide, caption: 'The bar dips. The loose plates slide off.' });
      s.push({ dur: 1.6, lens: cut.b ? 24 : 35, chain: [T.off + 0.2, T.drop + 0.1], ease: 'ramp', cam: cut.b ? CAM.drop : CAM.floor, shake: 0.015, caption: cut.b ? 'The bar comes down, onto the safety arms.' : 'The bar comes down.' });
      if (cut.b) s.push({ dur: 2.4, lens: 50, chain: [T.drop + 0.1, T.freeze], cam: CAM.pinned, caption: 'It stops a hand\'s width above his throat. Joel slides out from under it.' });
      else s.push({ dur: 1.2, lens: 50, chain: [T.drop + 0.1, T.freeze], cam: CAM.buzz, caption: 'Earbuds in, the gym empty. Nobody hears.' });
      return s;
    }
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), live, events, falls };
  },
};

export default level;
// every line spoken on this level: [{ speaker, text, mood, level }], for the voice tools
export const LINES = linesOf(level);
