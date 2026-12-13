import * as THREE from 'three';
import { linesOf } from './lines.js';

// Level 3. The gym, 11:16 PM. Joel. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, level 3.
// The space and the chain's motion are teammate t4nu's (branch tx4nu-dev, src/levels/gym3.js at 25bdd00), with only the
// room's own models in it: nothing here is built from boxes.
//
// The chain: a cotter pin drops out of the parked weight stack. The stack slams, the cable whips, the handle bats the
// medicine ball under the running treadmill, which jams and bucks. Two strands then:
//   a  the bucking walks Joel's steel flask off the console; it rolls a line of water under the ring light, which falls
//      into it live: a dead short
//   b  the jammed motor pulls four times its current into the stuck main breaker
// Either one slams the breaker, the air handler restarts with a thump, and the light rail's worn fixings walk out over
// the platform where Joel is training.
// What saves him: the treadmill's stop cord (nothing to jam: the whole chain dies at its root), or both strands (the
// flask or the ring light's plug, and the breaker), or Joel himself, talked off the platform.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const V = (a) => new THREE.Vector3().fromArray(a);

const level = {
  id: 3, room: 'gym', floor: 21, place: 'the gym',
  who: { id: 'joel', name: 'Joel', at: [1.2, -0.1], face: [1.0, -0.7], clip: 'reach', pace: 0.4, away: [2.6, 3.1], path: [[2.3, 1.2]], danger: [1.0, -0.6] },   // danger: where the light rail would have landed
  start: { a: [-2.2, 1.8], b: [-2.9, 1.25], look: [0.5, -1.5] },   // out in the room, so the camera has space behind
  clock: [23, 16, 0], clockText: '11:16 PM', read: 120,
  light: { fill: 6.0, reach: 8, ambient: 1.7 },   // the gym is dark: more light rides with the camera (t4nu's settings)
  look: { exposure: 1.6, bake: { walls: 2.4, dark: 1.8 } },
  slimKeep: ['bench_press', 'platform', 'barbell'],
  card: ['11:14 PM. The gym.', 'Joel trains late, with his music up.'],
  cardLine: 'Floor 21, 11:16 PM',
  next: '/?level=4',
  text: {
    goal: 'Something in this room kills Joel at 11:16. Find what starts it, and stop it.',
    keys: 'W A S D to move. Mouse to look. E uses or picks up what you are looking at. G throws.',
    run: 'T lets 11:16 come. Or keep looking: one small thing may not be enough.',
    back: 'It has not happened yet.',
    miss: 'The light rail came down on Joel. It is 11:14 again.',
    saved: {
      root: ['Joel never looked up.', 'The treadmill was already stopped. The ball just bumped it.'],
      strands: ['Joel blamed the tripod.', 'No short, no surge. The breaker held.'],
      away: ['Joel was at the door.', 'The rail came down on an empty platform.'],
    },
    after: { root: 'New best! Did you see that?', away: 'Desk says it was nothing. I will wait by the door till you two are done.', any: 'False alarm, the desk says.' },
  },
  // everything that can save him, each with the shared prompt (src/ui/prompt.js)
  saves: [
    { id: 'cord', kind: 'press', name: 'Treadmill', action: 'Pull the stop cord', at: [-2.6, 1.15, -2.9], reach: 1.6, cut: 'root', sound: 'locked', say: ['The treadmill is stopped. Nothing left for anything to jam.', 'Okay. The belt is dead. Nothing can jam it now.'] },
    // hands on (src/levels/hands.js): these count by where the thing ends up, not by a key
    { id: 'ball', kind: 'hold', prop: 'medicine_ball', away: 0.9, cut: 'root', sound: 'tray', say: ['The ball is out of the way. Nothing to roll into that treadmill.', 'No ball, nothing to jam the belt.'] },
    { id: 'flask', kind: 'hold', prop: 'flask', away: 0.5, cut: 'a', sound: 'tray', say: ['No flask on that console, no water on the floor.', 'Got the flask. No water, no short.'] },
    { id: 'plug', kind: 'press', name: 'Ring light plug', action: 'Pull it out', at: [4.92, 0.32, -2.55], reach: 1.5, cut: 'a', sound: 'locked', say: ['The ring light is unplugged. If it falls, it falls dark.', 'Plug is out. That light can fall all it wants.'] },
    { id: 'breaker', kind: 'press', name: 'Main breaker', action: 'Work it free', at: [4.98, 1.45, 1.7], reach: 1.5, cut: 'b', sound: 'switch', say: ['The breaker moves again. It will trip clean now.', 'It was stuck solid. It moves now. It will trip like it should.'] },
  ],
  // what the leads can pick up, carry, set down anywhere, throw or shove (kg; sound when it hits something)
  hands: {
    flask: { name: 'Steel flask', mass: 0.7, sound: 'metal' },
    medicine_ball: { name: 'Medicine ball', mass: 5, sound: 'card', high: 0.95 },
    boombox: { name: 'Boombox', mass: 3, sound: 'plastic' },
  },
  talk: {
    open: ['One more set. I am going for a new best.', 'Spotter? Nah, I do this every night.', 'Do not touch the music, it is my zone.', 'If my phone goes, ignore it.'],
    // a line can be a list of variants: the level says them in turn, and each has its own voice file
    good: [['Joel, the night desk is calling for you. Something about your car.', 'Joel, the desk downstairs wants you. They said it is about your car.', 'Joel! Night desk on the phone for you. Your car, they said.'],
      ['My car? Ugh. Fine, I will go see.', 'My car? Now? All right, all right, I am going.', 'Seriously? Fine. Do not touch my bar.']],
    // asking what they have seen (owner, 13 Dec): each question once, the answer goes in the leads' notebook (src/ui/clues.js)
    ask: [
      ['Seen anything strange in here tonight, Joel?', 'The treadmill by the back wall keeps starting on its own. And somebody left my steel flask on its console, no cap on it.'],
      ['Has anything in here been playing up?', 'The main breaker by the door has been stuck solid for weeks. And that ring light on its skinny tripod is plugged in right by the treadmill.'],
      ['What is that over the platform?', 'The light rail? Its fixings rattle every time the weight stack drops. The pin in that machine is loose too, but I am not your caretaker.'],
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
    { key: 'pin', caption: 'A pin, half out of its hole.', say: 'I saw a pin. Sliding out of something heavy.', dur: 2.0, lens: 35, fstop: 5.6, chain: [-0.2, 0.2], cam: { pos: [-2.6, 1.2, 1.9], look: [-4.1, 0.9, 0.6] }, to: { pos: [-2.9, 1.15, 1.65], look: [-4.1, 0.9, 0.6] } },
    { key: 'tread', caption: 'A belt, running with nobody on it.', say: 'A treadmill, running on its own. Something under it.', dur: 1.8, lens: 35, fstop: 5.6, chain: [T.tread + 0.1, T.tread + 0.9], cam: { pos: [-0.9, 1.3, -1.4], look: [-2.5, 0.7, -2.9] }, sounds: ['scrape'] },
    { key: 'flask', caption: 'A steel flask, shaking. No cap.', say: 'A flask with no cap, walking off an edge.', dur: 1.8, lens: 50, fstop: 4, chain: [T.flask - 0.3, T.flask + 0.12], cam: { pos: [-1.6, 1.4, -2.5], look: [-2.3, 1.15, -3.37] } },
    { key: 'ring', caption: 'A ring of light on a thin tripod, leaning.', say: 'A ring light, starting to lean. Water under it.', dur: 1.8, lens: 35, fstop: 5.6, chain: [T.tripod - 0.1, T.tripod + 0.45], cam: { pos: [2.4, 1.3, -1.6], look: [3.7, 1.25, -2.75] } },
    { key: 'rail', caption: 'Dust, falling from a light rail.', say: 'The lights over the platform. Their fixings were moving.', dur: 1.8, lens: 24, fstop: 5.6, chain: [T.breaker - 0.6, T.breaker - 0.05], cam: { pos: [2.0, 0.6, 0.8], look: [1.0, 3.3, -0.6] }, to: { pos: [1.95, 0.6, 0.85], look: [1.0, 3.4, -0.6] }, before: (kit) => kit.bursts.dust(new THREE.Vector3(1.0, 3.5, -0.6), 40, 0.5) },
    { key: 'room', who: true, caption: 'The gym. Joel, on the platform.', say: 'It is Joel. On the platform, under those lights.', dur: 2.4, lens: 35, fstop: 5.6, chain: [0, 0.2], cam: { pos: [-3.0, 1.6, 3.6], look: [0.6, 1.2, -1.2] }, to: { pos: [-2.9, 1.6, 3.5], look: [0.6, 1.2, -1.2] } },
  ],

  make(room, kit) {
    const P = room.props, rest = {};
    for (const n of ['medicine_ball', 'flask', 'ring_light', 'treadmill', 'track_spot_0', 'track_spot_1', 'track_spot_2', 'lat_pulldown']) if (P[n]) rest[n] = { p: P[n].position.clone(), q: P[n].quaternion.clone() };
    const reset = (n) => { const o = P[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
    const tilt = (o, axis, a) => { if (o) o.rotateOnWorldAxis(axis, a); };
    const lights = Object.values(room.lights), base = lights.map((l) => l.color.clone()), red = new THREE.Color(1, 0.06, 0.04);
    const T = { pin: 0, stack: 0.6, ball: 0.7, tread: 1.6, flask: 2.2, tripod: 5.0, plug: 5.8, breaker: 5.9, rail: 6.9, freeze: 7.4 };
    // the line of water behind the rolling flask: a thin wet sheen on the floor
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22), new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.75 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.006; water.visible = false; room.group.add(water);
    const falls = (cut) => !cut.root && !(cut.a && cut.b);
    function pose(t, cut) {
      const flaskHere = !cut.moved.has('flask');
      const shake = t > T.stack && t < T.stack + 0.4 ? Math.sin(t * 90) * 0.01 : 0;
      const lp = reset('lat_pulldown'); if (lp) lp.position.x += shake;
      const ball = cut.moved.has('medicine_ball') ? null : reset('medicine_ball');   // taken away: it lies wherever it was put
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
        if (fl && !cut.root && t > T.flask - 0.3) {
          const walk = span(t, T.flask - 0.3, T.flask), drop = span(t, T.flask, T.flask + 0.35), roll = span(t, T.flask + 0.35, T.tripod + 0.6);
          fl.position.x += Math.sin(t * 60) * 0.004 * walk + 0.05 * walk;   // it walks to the edge of the console before it goes
          if (t > T.flask) {
            fl.position.y = rest.flask.p.y * (1 - fall(drop)) + 0.04 * fall(drop);
            fl.position.x = rest.flask.p.x + 0.05 + 6.35 * roll; fl.position.z = THREE.MathUtils.lerp(rest.flask.p.z, -3.35, drop);
            tilt(fl, Z, (Math.PI / 2) * ease(drop)); tilt(fl, X, roll * 30);
            if (roll > 0) { const x0 = rest.flask.p.x, x1 = fl.position.x; water.visible = true; water.scale.x = Math.max(0.01, x1 - x0); water.position.set((x0 + x1) / 2, 0.006, -3.3); }
          }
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
      [T.tread, (cut) => { if (cut.root) { kit.sound.play('locked'); return; } kit.sound.play('groan'); kit.bursts.sparks(at([-2.6, 0.2, -2.2]), 30, 1.5); }],
      [T.flask, (cut) => { if (!cut.root && !cut.moved.has('flask')) kit.sound.play('tray'); }],
      [T.plug, (cut) => {
        if (cut.root || cut.moved.has('flask')) return;
        kit.sound.play('crash');
        if (cut.a) { kit.bursts.water(at([3.7, 0.1, -2.9]), 60, 1.6); return; }   // the plug is out: it only splashes
        kit.sound.play('spark'); kit.bursts.sparks(at([3.7, 0.15, -2.9]), 140, 3.6); kit.bursts.water(at([3.7, 0.1, -2.9]), 70, 2.0);
      }],
      [T.breaker, (cut) => { if (!falls(cut)) { kit.sound.play('switch'); return; } kit.sound.play('surge'); kit.sound.play('bang'); kit.bursts.sparks(at([4.9, 1.45, 1.7]), 90, 2.6); }],
      [T.rail, (cut) => { if (falls(cut)) { kit.sound.play('tear'); kit.bursts.dust(at([1.0, 3.5, -0.6]), 50, 0.8); } }],
      [T.freeze - 0.12, (cut) => { if (falls(cut)) { kit.sound.play('fall'); kit.bursts.impact(at([1.0, 0.3, -0.6]), 1.3); } }],
    ];
    // the night as it really runs, with what you did in it
    function live(cut) {
      const F = falls(cut), flaskHere = !cut.moved.has('flask'), s = [];
      s.push({ dur: 1.4, lens: 35, chain: [-0.3, T.stack + 0.1], cam: { pos: [-2.6, 1.2, 1.9], look: [-4.0, 0.8, 0.6] }, caption: 'The pin drops. The stack slams.' });
      s.push({ dur: 1.3, lens: 35, chain: [T.ball, T.tread + 0.1], cam: { pos: [-1.2, 0.7, -0.3], look: [-2.6, 0.3, -1.9] }, caption: cut.moved.has('medicine_ball') ? 'The stack slams. No ball there to roll.' : 'The ball rolls for the treadmill.' });
      if (cut.root) {
        s.push({ dur: 2.2, lens: 35, chain: [T.tread + 0.1, T.tread + 1.6], cam: { pos: [-0.6, 0.9, -1.2], look: [-2.3, 0.4, -2.4] }, caption: cut.moved.has('medicine_ball') ? 'The treadmill hums on, empty. Nothing jams it.' : 'It bumps a stopped treadmill. Nothing else moves.' });
        s.push({ dur: 2.6, lens: 50, chain: [T.tread + 1.6, T.tread + 1.8], cam: { pos: [1.9, 1.6, -1.6], look: [1.2, 1.45, -0.1] }, caption: 'Joel never looks up.' });
        return s;
      }
      s.push({ dur: 1.3, lens: 50, chain: [T.tread + 0.1, T.flask + 0.3], cam: { pos: [-1.2, 1.3, -2.0], look: [-2.4, 1.0, -3.2] }, caption: flaskHere ? 'It jams. The flask walks off the console.' : 'It jams, but the flask is not on the console.' });
      if (flaskHere) {
        s.push({ dur: 2.4, lens: 85, chain: [T.flask + 0.4, T.tripod], cam: { pos: [4.6, 0.3, -3.0], look: [-1.0, 0.1, -3.35] }, caption: 'Water runs under the ring light.' });
        s.push({ dur: 1.6, lens: 50, chain: [T.tripod, T.plug + 0.2], cam: { pos: [2.4, 1.3, -1.6], look: [3.7, 1.0, -2.75] }, caption: cut.a ? 'It falls into the water, but it is unplugged. Nothing.' : 'It falls in live. A dead short.' });
      }
      const why = !cut.a && !cut.b ? 'Short and overload hit the stuck breaker.' : !cut.a ? 'The short hits the stuck breaker.' : 'The motor overloads the stuck breaker.';
      if (!F) {
        s.push({ dur: 2.2, lens: 24, chain: [T.breaker - 0.1, T.rail], cam: { pos: [-3.5, 2.6, 3.3], look: [1.0, 1.5, -1.0] }, caption: 'The breaker trips clean. The rail stays where it is.' });
        s.push({ dur: 2.6, lens: 50, chain: [T.rail, T.rail + 0.1], cam: { pos: [1.9, 1.6, -1.6], look: [1.2, 1.45, -0.1] }, caption: 'Joel never knows.' });
        return s;
      }
      s.push({ dur: 1.6, lens: 24, chain: [T.breaker - 0.1, T.rail - 0.1], cam: { pos: [-3.5, 2.6, 3.3], look: [1.0, 1.5, -1.0] }, shake: 0.02, caption: why + ' It slams.' });
      if (cut.away) {
        s.push({ dur: 1.6, lens: 24, chain: [T.rail - 0.1, T.freeze], cam: { pos: [2.6, 0.7, 1.4], look: [1.0, 1.6, -0.6] }, shake: 0.01, caption: 'The rail comes down on an empty platform.' });
        s.push({ dur: 2.6, lens: 35, chain: [T.freeze, T.freeze], cam: { pos: [0.8, 1.6, 3.6], look: [2.6, 1.4, 3.1] }, caption: 'Joel is at the door, staring.' });
        return s;
      }
      // nobody moved him: the rail lets go over him, slows, and the picture cuts while it is still in the air
      s.push({ dur: 1.9, lens: 24, chain: [T.rail - 0.1, T.rail + 0.24], ease: 'ramp', cam: { pos: [2.6, 0.7, 1.4], look: [1.0, 1.9, -0.6] }, to: { pos: [2.6, 0.7, 1.4], look: [1.0, 2.5, -0.6] }, shake: 0.01, caption: 'The light rail lets go, right over Joel.' });
      s.push({ dur: 0.7, lens: 50, chain: [T.rail + 0.24, T.rail + 0.3], cam: { pos: [1.9, 1.6, -1.5], look: [1.2, 1.5, -0.1] }, caption: '' });
      return s;
    }
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), live, events, falls };
  },
};

export default level;
// every line spoken on this level: [{ speaker, text, mood, level }], for the voice tools
export const LINES = linesOf(level);
