import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from '../missions/hud.js';
import { makeSaveBeat } from '../ui/savebeat.js';
import { mark } from '../ui/tally.js';
import { sound } from '../engine/sound.js';
import { music } from '../engine/music.js';
import { makeDeathCard, portraitOf } from '../ui/deathcard.js';
import { makeShots } from './skywalk1-shots.js';
import { makeSparks } from './skywalk1-sparks.js';
import { makeCollapse } from './skywalk1-physics.js';
import { simulateDribble, dribbleTracks } from './skywalk1-dribble.js';
import { makeSkywalkTalk } from '../story/skywalk-talk.js';
import { makePrompts } from '../ui/prompt.js';
import { makeOrders } from '../ui/orders.js';
import { pageOf } from '../tower/floors.js';
import { makeControlsIntro } from '../ui/controls-intro.js';
import { makeEscort } from './skywalk-saves.js';
import { openRoom, roomFromAddress } from '../net/room.js';
import { react, readyFace } from '../engine/react.js';
import { eyePoint } from '../engine/face.js';

// Level 1, the glass skywalk, 24 floors up. Design: docs/superpowers/specs (draft 5), section "Level 1".
// The collapse is one continuous chain on real physics (skywalk1-physics.js): the span, the strip, the braces, the rails,
// the pebble, grit and glass are Jolt rigid bodies, simulated once at load and read back from the chain clock alone
// (pose(t)). So the chain runs the same on every machine, can be slowed for the cut-aways and wound back for the restart, and a death can be seen coming:
// a hazard is checked at t + LEAD, so the slow motion starts before contact and the card cuts in just before it.
export const T = {
  crack: 0.4, bolt: 2.2, react: 2.5, strip: 2.6, stripLet: 2.78, holdFrom: 2.0, power: 3.0, brace: 3.4,
  rail: 4.8, railEnd: 5.4, rib: 6.2, bearing: 7.4, partner: 8.4, you: 9.0, end: 9.8,
};
const EMERGENCY = 1.1;           // candela of each amber battery lamp after the power cut
const LEAD = 0.2;               // chain seconds between a death being certain and the contact
const SLOW = 0.12, RAMP = 0.25, HOLD = 0.5;   // design doc 5.1: ramp to 0.12 speed over 0.25 s, hold half a second
// The premonition's own freeze (docs/cinema/shot-grammar.md, rule 3): what kills comes at its real speed until an
// instant before it lands, then the clock drops to 4% in a frame or two and holds while the lens goes in on the face
const FREEZE_AT = 0.09, FREEZE_SNAP = 0.05, FROZEN = 0.04, FREEZE_HOLD = 0.72;
const REACH = 0.95, FACING = Math.PI / 3;
const BEFORE = 45;                // real seconds on the cracked glass before the bolt starts to go
// Off the glass: the landing at either end, or through the tower door. Neither landing is glass and neither goes with the
// span, so nobody standing on one dies: a lead dies only while still on the glass (owner, 13 Dec). A body's width (its
// centre this far past the span's end) is off it.
const OFF = 0.3;
const HELD = 1.0;                 // the chain clock held there: the pebble is in the joint, the hairline is spreading
const TEXT = {
  card1: '11:10:52 PM. The skywalk.', card2: 'The glass has cracked. Get everyone off it.',
  before: 'Walk up to someone and press E: they come with you. E again: they wait. Take them off the glass.',
  beforeTip: 'Get them off the glass, onto the landing at either end.',
  // what is left to do once you have people off (one at a time, as the tip)
  left: (names) => `Still on the glass: ${names}. Bring them off.`,
  allOff: 'Everyone is off the glass. Now step off it yourself.',
  partnerOn: 'Wait for your partner to get off the glass.', partnerComing: 'Your partner is coming off the glass.',
  // after the span has gone: the way in is the tower door (owner, 13 Dec: opening it stays a task of its own)
  openDoor: 'Now open the door: look at the button beside it and hold E.', goIn: 'The door is open. Go through.',
  theyOpen: 'Wait for your partner to open the tower door.',
  send: 'Press Q to tell your partner what to do. They can hold the door release.',
  keysLive: 'Q: tell your partner what to do. E: hold the release, or bring someone with you.',
  near: 'Stay by the door. It opens when the floor moves.',
  holdWait: 'Stay here. When the floor moves, hold E.', holdNow: 'Hold E.',
  go: 'Through the door. Now.', wait: 'Wait for your partner.',
  win: 'You made it off the glass.', winSmall: 'Press Enter to go on. R plays it again. M for the menu.',
  paused: 'Paused', pausedSmall: 'Click to carry on. R starts again. M for the menu.',
  // two laptops
  coopSplit: 'One of you holds the door release. The other gets ready to run.', coopTheyHold: 'Your partner has the door. Through it the moment it opens.',
  coopWin: 'You both made it off the glass.', coopWinHost: 'Press Enter to go on, together. R plays it again.', coopWinGuest: 'Press Enter to go on. Your partner picks the floor. R plays it again.',
  wait: 'Waiting for your partner.', waitSmall: 'They are still on the opening.', gone: 'Your partner dropped out.', goneSmall: 'Waiting for them to come back.',
  goneSolo: 'Waiting for them to come back. Press C to carry on alone.', theyPaused: 'Your partner paused. The night goes on.', coopPausedSmall: 'The night goes on without you. Click to carry on. M for the menu.',
  notIn: 'They are not in yet. Press C to carry on alone.', wentSolo: 'Your partner carried on alone.', wentSoloSmall: 'Press C to play alone too.',
  dead: { strip: 'The light strip came down.', kid: 'He was still on the glass.', brace: 'The cross brace came in.', rail: 'The handrail tore loose.', door: 'Still on the glass.', rib: 'The roof rib came down.', span: 'The span went.' },
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span01 = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const V = (a) => new THREE.Vector3().fromArray(a);

export async function makeSkywalkLevel({ room, play, scene, camera, renderer, post = null }) {
  const d = room.data, hud = makeHud(camera), card = makeDeathCard();
  const beat = makeSaveBeat({ play, camera });   // the save moment (src/ui/savebeat.js): here it follows the span going down
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const st = { phase: 'off', t: 0, paused: false, calm: false, log: [], dead: {}, doom: null, hold: null, jammed: false,
    doorK: 0, through: {}, said: null, slow: 1, sent: false, timeScale: 1, shot: null, winT: 0, west: {}, before: 0 };
  const reduced = { get matches() { return media.matches || st.calm; } };
  const say = (e) => st.log.push([+st.t.toFixed(3), st.phase, e]);
  const x0 = d.span.x0, x1 = d.span.x1, doorX = d.door.x, btn = V(d.button);
  const onGlass = (x) => x > x0 - OFF && x < x1 + OFF;
  const offGlass = (a) => !!st.through[a.id] || !onGlass(a.pos.x);   // a lead: through the door, or on either landing
  const span = room.span, parts = room.parts;

  // ------------------------------------------------------------ the pieces, each on its own pivot
  span.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const pivotFor = (obj, at) => {   // a pivot inside the span at a world point; the piece hangs from it
    const p = new THREE.Group(); p.position.copy(span.worldToLocal(at.clone())); span.add(p); span.updateMatrixWorld(true);
    p.attach(obj); return p;
  };
  // light strip: hangs from its east hanger, swings down, then that hanger rips too
  const stripPivot = pivotFor(parts.strip_w, V(d.strip.p1));
  if (parts.strip_w_glow) stripPivot.attach(parts.strip_w_glow);
  // the two web braces (south panel: the cross brace, north panel: the roof rib), each hinged at its bottom chord
  const braceOf = (obj, south) => {
    box.setFromObject(obj);
    const at = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, south ? box.max.z : box.min.z);
    const piv = pivotFor(obj, at);
    return { piv, south, x: [box.min.x, box.max.x], h: box.max.y - box.min.y, z: at.z };
  };
  const brace = braceOf(parts.brace_s, true), rib = braceOf(parts.brace_n, false);
  // the handrail, seven runs between the posts, each torn free and whipped in about the rail line
  const rails = [];
  for (let i = 0; parts['rail_' + i]; i++) {
    const at = new THREE.Vector3(d.posts[i + 1], d.rail.y, d.rail.z);
    rails.push({ piv: pivotFor(parts['rail_' + i], at), xa: d.posts[i], xb: d.posts[i + 1] });
  }
  const braceMid = (brace.x[0] + brace.x[1]) / 2, bayI = Math.max(0, d.posts.findIndex((x, i) => x <= braceMid && d.posts[i + 1] > braceMid));
  const BAY = [d.posts[bayI], d.posts[bayI + 1]];
  // the rail tears east from the bay the brace burst
  const railFront = (t) => BAY[0] + (x1 - BAY[0]) * span01(t, T.rail, T.railEnd);
  // the crack runs from the bolt along the floor glass: shown up to a moving plane
  const crackEnd = d.crack[d.crack.length - 1][0];
  const crackPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), x0), crackBack = new THREE.Plane(new THREE.Vector3(1, 0, 0), -x0);
  // where the crack has got to, in world terms with the span at rest; carried by the span's move since rest each pose
  const crackFront = crackPlane.clone(), crackRear = crackBack.clone(), spanMove = new THREE.Matrix4();
  span.updateMatrixWorld(true);
  const spanRestInv = span.matrixWorld.clone().invert();
  renderer.localClippingEnabled = true;
  // the crack catches the light the way broken glass does: pale and silvery (Sam ruled out red guide lines)
  // (owner, 12 Dec: it must be lit well enough to draw the eye.) Fresh fracture faces throw the lamp rows back: the
  // crack is as bright as the light strips' reflection in the glass beside it, no brighter, so the bloom never takes it
  // (CRACK_LIT stays under the one bloom's threshold), and it flares for a moment each time it runs on (glint, below).
  const CRACK_LIT = 0.55, crackMats = [];
  for (const n of ['sw_crack', 'sw_crack_edge']) parts[n]?.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.clippingPlanes = [crackPlane, crackBack]; m.material.color?.set(0xeef4f6); m.material.emissive?.set(0xcfe2ea); m.material.emissiveIntensity = CRACK_LIT; m.material.roughness = 0.12; m.material.metalness = 0.3; crackMats.push(m.material); } });
  // the boy's last kick (POP) lifts the pebble off the glass and it comes down in the joint by the bolt cover (CHIP),
  // where the gust's pane edge closes on it and chips the glass. The crack runs from that chip.
  const POP = -0.7, CHIP = [d.crack[2][0], 0, d.crack[2][2]];
  // While you are on the glass (the 45 s) the crack keeps going, the way a crack in loaded glass does: the tip sits
  // still while the stress at it builds, then runs on a few centimetres with a tick and stops again. The stress at
  // the tip grows with the crack's own length (K ~ load x sqrt(length)), so the growth law is da/dt = C a^1.5: each
  // run comes sooner than the last, and by the end it is ticking every second. Lengths in metres from the chip.
  const CRACK_LEN = crackEnd - CHIP[0], RUN_TIME = 0.09;
  const grow = (() => {
    const a0 = 0.24 * CRACK_LEN, a1 = 0.86 * CRACK_LEN, C = 2 * (a0 ** -0.5 - a1 ** -0.5) / BEFORE;
    const when = (a) => 2 * (a0 ** -0.5 - a ** -0.5) / C;        // seconds for the law to take the crack from a0 to a
    let seed = 29; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const runs = [];
    for (let a = a0; a < a1 - 0.004;) { const b = Math.min(a1, a + 0.014 + 0.04 * rnd()); runs.push({ t: when(b), from: a, to: b }); a = b; }
    // the run under way (or last made) s seconds in, and how long the crack is then
    const index = (s) => { let i = -1; while (i + 1 < runs.length && runs[i + 1].t <= s) i += 1; return i; };
    const length = (s) => { const i = index(s); if (i < 0) return a0; const r = runs[i]; return r.from + (r.to - r.from) * Math.min(1, (s - r.t) / RUN_TIME); };
    return { a0, a1, runs, index, length };
  })();
  let glint = 0, lastRun = -1;
  // how much of the crack is there (0 to 1 of its drawn length) at chain time t, in whatever part of the night it is
  function crackK(t) {
    if (st.phase === 'before') return grow.length(BEFORE - st.before) / CRACK_LEN;
    if (st.crackFrom != null) return st.crackFrom + (1 - st.crackFrom) * ease(span01(t, HELD, T.bolt));   // the night itself: on from where you left it
    return ease(span01(t, 0.05, T.bolt));
  }

  const pebbleHalf = parts.sw_pebble ? new THREE.Box3().setFromObject(parts.sw_pebble, true).getSize(new THREE.Vector3()).y / 2 : 0.01;
  const pebblePivot = parts.sw_pebble ? pivotFor(parts.sw_pebble, parts.sw_pebble.getWorldPosition(new THREE.Vector3())) : null;
  // the stone's own shape, about the centre of its box: it rolls and tumbles as it is cut, in both physics runs
  const pebbleBox = parts.sw_pebble ? new THREE.Box3().setFromObject(parts.sw_pebble, true) : null;
  const pebblePoints = [];
  if (pebbleBox) {
    const c = pebbleBox.getCenter(new THREE.Vector3()), v = new THREE.Vector3();
    parts.sw_pebble.traverse((m) => {
      if (!m.isMesh) return;
      m.updateWorldMatrix(true, false);
      const pos = m.geometry.attributes.position, every = Math.max(1, Math.floor(pos.count / 160));
      for (let i = 0; i < pos.count; i += every) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).sub(c); pebblePoints.push(v.x, v.y, v.z); }
    });
  }

  // ------------------------------------------------------------ people
  const player = play.player;
  const mk = async (id, x, z, tint = null, look = id) => {
    const a = new Actor(id, play.physics, x, z);
    const p = await loadPerson(look, tint); a.setModel(p.model, p.clips, p.height); a.id = id; a.ghost = true;
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', 3.9, 0.4); partner.ghost = false;
  const start = { player: [4.0, -0.35], partner: [3.85, 0.45] };
  // the four from the lobby step onto the glass at the west end, then run back the way they came. They get out.
  // (these four are strangers in the lobby; owner 12 Dec: the people you save on the glass are the ones the later levels are about)
  const four = [
    { a: await mk('walker_a', -7.4, -0.5, null, 'stranger_cleaner'), x: -7.4, z: -0.5, delay: 0.0 },
    { a: await mk('walker_b', -7.8, 0.4, null, 'stranger_courier'), x: -7.8, z: 0.4, delay: 0.15 },
    { a: await mk('walker_c', -8.2, -0.1, null, 'stranger_office'), x: -8.2, z: -0.1, delay: 0.35 },
    { a: await mk('walker_d', -7.2, 0.6, null, 'stranger_technician'), x: -7.2, z: 0.6, delay: 0.25 },
  ];
  // the people on the span: each is where one link of the chain lands, and each is someone a later level is about
  const strangers = [
    { a: await mk('grace', 0, 0), name: 'Grace', x: -4.0, z: -1.02, v: 0.26, hit: 'strip' },
    { a: await mk('joel', 0, 0), name: 'Joel', x: -2.75, z: 0.62, v: 0.25, hit: 'brace' },
    { a: await mk('frank', 0, 0), name: 'Frank', x: 0.3, z: 0.86, v: 0.3, hit: 'rail' },
    { a: await mk('claire', 0, 0), name: 'Claire', x: 1.7, z: -0.7, v: 0.28, hit: 'rib' },
  ];
  // the boy: he has been kicking a pebble round the lift lobby, runs out still kicking it, and his last kick puts it into
  // the glass joint by the floor bolt. That is the crack, and the vision.
  const kid = await mk('kid', -8.4, 0.2);
  kid.speed = 0.85;   // a boy's walking pace: anything quicker, chasing his pebble, is a run (the jog clip)
  const crowd = [...four.map((f) => f.a), ...strangers.map((s) => s.a), kid];
  for (const a of [player, partner, ...crowd]) readyFace(a);   // everyone can show fear (src/engine/react.js): built now, behind the loading screen
  // E on a person: they come with you (src/levels/skywalk-saves.js); every save has a prompt over it (src/ui/prompt.js)
  const prompts = makePrompts(camera);
  // the controls, one at a time, the first time you are on the cracked glass (src/ui/controls-intro.js)
  const controls = makeControlsIntro(play.input);
  const escort = makeEscort({
    people: [...strangers.map((s) => ({ a: s.a, name: s.name, home: (t, out) => strangerAt(s, t, out) })), { a: kid, name: 'The boy', home: (t, out) => kidAt(t, out) }],
    // (none of them once the span has gone: by the tower door, E is the door release's alone)
    player, partner, x0, x1, off: OFF, doorX, prompts: { ...prompts, add: (it) => prompts.add({ ...it, when: () => st.phase !== 'door' && (!it.when || it.when()) }) },
    tip: (text) => hud.tip(text, 2.5),
    // spoken, and on two laptops the host sends the same lines to the guest (room 'say' below)
    say: (l) => {
      story.talk.say(l, { interrupt: true });
      if (together() && coop.host) coop.room.send('say', { l: l.map(([a, t, o]) => [a.id, t, o?.name || null]) });
    },
  });
  const nameOf = (a) => (a.id === 'tanu' ? 'Tanu' : a.id === 'sam' ? 'Sam' : escort.people.find((q) => q.a === a)?.name || '');
  const portraits = new Map();
  const portrait = (a) => { if (!portraits.has(a)) portraits.set(a, portraitOf(renderer, a.look)); return portraits.get(a); };

  // where the four are at chain time t: a slow walk east onto the glass, then back west and through the lobby door
  function fourAt(f, t, out) {
    const turn = T.bolt + 0.3 + f.delay, walkTo = Math.max(-9.2, f.x + 0.42 * Math.min(t, turn));
    if (t < turn) return out.set(walkTo, 0, f.z);
    // from 0.42 m/s east to 3 m/s west with a quarter-second turn: v = -3 + 3.42 e^(-u/0.25), integrated
    const u = t - turn, back = walkTo - 3.0 * u + 3.42 * 0.25 * (1 - Math.exp(-u / 0.25));
    return out.set(Math.max(back, -9.5), 0, f.z * (1 - 0.6 * ease(span01(-back, 5.9, 6.9))));
  }
  // a stranger walks east until the bolt goes, then stands looking back at the noise
  const strangerAt = (s, t, out) => out.set(s.x + s.v * Math.min(t, T.bolt), 0, s.z);
  // the boy at chain time t. Before his last kick he is dribbling the pebble: round the floor 24 lift lobby, out through
  // the tower door between the leads and west down the span, a physics run of its own (skywalk1-dribble.js) in which every
  // tap is a kick of a different strength and the stone goes where that kick and the floor send it. After it he trots
  // after it, stops short (LOOK) and looks about for it: he never sees the crack.
  const LOOK = [-3.85, 0, 0.6];
  const lobbyInfo = (() => {
    const lb = room.lobby, at = lb ? lb.at.x : 8.935, size = lb ? lb.lob.data.size : [3.33, 2.86, 5.12], door = lb ? lb.lob.data.door.width / 2 : 1.0;
    const cols = lb ? lb.lob.data.colliders : [{ pos: [-0.25, 0.23, 2.3], half: [0.75, 0.23, 0.23] }, { pos: [-0.935, 0.45, -1.95], half: [0.29, 0.45, 0.29] }];
    const x0l = at - size[0] / 2, x1l = at + size[0] / 2, hz = size[2] / 2;
    return {
      x0: x0l, x1: x1l, hz, doorHalf: door, solids: cols.map((c) => ({ half: c.half, pos: [c.pos[0] + at, c.pos[1], c.pos[2]] })),
      // round the lobby once, clear of the bench (south wall) and the planter (north-west corner), then to the door
      start: [at + 0.35, 0.5], loop: [[at + 1.0, -0.6], [at + 0.95, 1.0], [at - 0.2, 1.4], [at - 0.75, 0.4], [at - 0.1, -0.9]],
    };
  })();
  const premoSpots = { player: [doorX - 0.5, -0.72], partner: [doorX - 0.55, 0.62] };
  const dribble = pebblePoints.length ? simulateDribble({ d, lobby: lobbyInfo, points: pebblePoints, half: pebbleBox.getSize(new THREE.Vector3()).multiplyScalar(0.5), chip: CHIP, look: LOOK, leads: [premoSpots.player, premoSpots.partner] }) : null;
  const drib = dribble ? dribbleTracks(dribble, POP) : null;
  function kidAt(t, out) {
    if (drib) return drib.kid(t, out);
    return out.set(LOOK[0], 0, LOOK[2]);
  }
  // the pebble while he dribbles it: the recorded stone, played back into the collapse run until the last kick
  const kidFoot = (t) => (drib ? drib.peb(t, new THREE.Vector3()) : new THREE.Vector3(CHIP[0], pebbleHalf, CHIP[2]));
  // when he goes through the tower door (last time over its line, going west), and when the stone does
  const doorCross = (() => {
    if (!drib) return { kid: -6, peb: -6 };
    let kidT = drib.from, pebT = drib.from; const v = new THREE.Vector3();
    for (let t = drib.from; t < POP; t += 1 / 60) { if (drib.kid(t, v).x > doorX) kidT = t; if (drib.peb(t, v).x > doorX) pebT = t; }
    return { kid: kidT, peb: pebT };
  })();

  // a loose prop out of a stranger's model (the office worker's phone, the courier's bag): a plain copy to fall and slide,
  // with the one in their hand hidden once it has gone
  const props = [];
  function propOf(a, re) {
    let src = null; a.look?.model.traverse((m) => { if (!src && m.isMesh && re.test(m.name)) src = m; });
    if (!src) return null;
    src.updateWorldMatrix(true, false);
    const g = src.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().makeScale(...src.getWorldScale(new THREE.Vector3()).toArray()));
    g.center();
    const m = new THREE.Mesh(g, src.material); m.userData.mass = re.source.includes('phone') ? 0.18 : 1.6;
    props.push([src, m]);
    return m;
  }
  // the collapse, simulated once: every piece hands over its pivot and the box of its mesh at rest
  span.updateMatrixWorld(true);
  const restBox = (o) => new THREE.Box3().setFromObject(o, true);
  let glassMaterial = null;
  span.traverse((m) => { if (!glassMaterial && m.isMesh && /^sw_rail_glass/.test(m.name)) glassMaterial = m.material; });
  const fall = makeCollapse({
    d, T, span, tStart: Math.min(-9.5, (drib ? drib.from : -9) - 0.5), debrisParent: span.parent, glassMaterial,
    pieces: {
      strip: { pivot: stripPivot, box: restBox(parts.strip_w) },
      brace: { pivot: brace.piv, box: restBox(parts.brace_s) },
      rib: { pivot: rib.piv, box: restBox(parts.brace_n) },
      rails: rails.map((r, i) => ({ pivot: r.piv, box: restBox(parts['rail_' + i]), xa: r.xa, xb: r.xb })),
      pebble: pebblePivot ? { pivot: pebblePivot, box: restBox(parts.sw_pebble), points: pebblePoints.length ? pebblePoints : null } : null,
    },
    extra: {
      // the boy's right foot: the pebble goes where he kicks it, and the last kick puts it in the joint
      tread: kidFoot, treadQ: (t, out) => (drib ? drib.pebQ(t, out) : out.set(0, 0, 0, 1)),
      launch: dribble?.launch, launchSpin: dribble?.launchSpin,
      pop: POP, chip: CHIP,
      bay: BAY, bayT: T.brace + 0.2, railFrom: BAY[0],
      phone: propOf(strangers[2].a, /^phone$/), phoneAt: [strangerAt(strangers[2], T.bolt, new THREE.Vector3()).x + 0.25, 0.06, strangerAt(strangers[2], T.bolt, new THREE.Vector3()).z - 0.2], phoneT: T.bearing + 0.05,
      bag: propOf(strangers[1].a, /^courier_bag$/), bagAt: [strangerAt(strangers[1], T.bolt, new THREE.Vector3()).x + 0.3, 0.16, strangerAt(strangers[1], T.bolt, new THREE.Vector3()).z - 0.25], bagT: T.bearing + 0.1,
    },
  });
  const landT = fall.landT;
  // the moment the kicked stone first comes down on the glass: where it stops falling and bounces (for the sound and the cut)
  const HIT = (() => {
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let t = POP + 0.05; t < POP + 1.2; t += 1 / 120) { fall.pebbleAt(t, a); fall.pebbleAt(t + 1 / 120, b); if (b.y >= a.y && a.y < pebbleHalf + 0.03) return t; }
    return POP + 0.3;
  })();
  const stripRest = fall.centreOf('strip', T.stripLet + landT + 1);
  // sparks at every point where steel lets go, so each cause reads from across the tube (skywalk1-sparks.js)
  const topOf = (o, inset) => { const b = new THREE.Box3().setFromObject(o, true); return [(b.min.x + b.max.x) / 2, b.max.y - inset, (b.min.z + b.max.z) / 2]; };
  const [S0, S1] = [d.strip.p0, d.strip.p1], clipY = S1[1] + 0.07, bTop = topOf(parts.brace_s, 0.12), rTop = topOf(parts.brace_n, 0.1);
  const sparks = makeSparks(span, [
    { at: [d.bolt[0], d.bolt[1] + 0.02, d.bolt[2]], t: T.bolt, n: 46, speed: 2.6, up: 0.7 },
    { at: [S0[0] + 0.12, clipY, S0[2]], t: T.strip - 0.1, n: 16, up: 0.2, bias: [0, -0.4, 0] },
    { at: [(S0[0] + S1[0]) / 2, clipY, S0[2]], t: T.strip + 0.02, n: 16, up: 0.2, bias: [0, -0.4, 0] },
    { at: [S1[0] - 0.06, clipY, S1[2]], t: T.stripLet, n: 20, up: 0.2, bias: [0, -0.4, 0] },
    { at: [S1[0], S1[1], S1[2]], t: T.power - 0.04, n: 60, speed: 1.6, up: 0.3, spread: 0.12, life: 0.6 },   // its cable shorts: the power goes
    { at: bTop, t: T.brace, n: 22, up: 0.3, bias: [0, 0, -0.6] },
    ...[-0.09, 0, 0.09].map((dx, i) => ({ at: [rTop[0] + dx, rTop[1], rTop[2]], t: T.rib - 0.4 + i * 0.17, n: 18, up: 0.3, bias: [0, 0, 0.6] })),
    // the brace end through the wall bay, then the rail unzipping east from that bay, post by post
    { at: [(BAY[0] + BAY[1]) / 2, d.rail.y, d.rail.z], t: T.brace + 0.2, n: 24, up: 0.4, bias: [0, 0, -0.5] },
    ...rails.filter((r) => r.xb > BAY[0]).map((r) => ({ at: [r.xa, d.rail.y, d.rail.z], t: T.rail + (T.railEnd - T.rail) * Math.max(0, (r.xa - BAY[0]) / (x1 - BAY[0])), n: 14, up: 0.4, bias: [0, 0, -0.4] })),
    // the west end drops and the deck swings down on its east bearing: steel on steel at the landing's edge plate,
    // where the tube meets the door, a shower at each side for as long as the hinge turns
    ...[0, 0.2, 0.4, 0.65, 0.9].flatMap((dt) => [-0.9, 0.9].map((z) => ({ at: [x1 - 0.03, 0.01, z], t: T.bearing + 0.05 + dt, n: 34, speed: 2.8, up: 0.65, life: 0.6, bias: [-0.25, 0, 0] }))),
  ]);

  // ------------------------------------------------------------ hazards: does this piece reach someone standing at (x, z) at time t?
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  // what the leads say, and the opening's captions (teammate t4nu's voices and lines: src/story)
  const story = makeSkywalkTalk({ camera, st, T, player, partner, seerIsMe: () => leads(), boy: drib ? { from: drib.from, door: doorCross.kid, vision: 1.45 } : null });

  // ------------------------------------------------------------ two laptops (src/net/room.js)
  // As in the kitchen: the host runs the level (phase, chain clock, the door, who is through, who is doomed); the guest
  // walks its own lead and says whether it has a hand on the door release. Each laptop plays its own opening film, then
  // both wait for each other and start the live night together. Each sees the other as the partner.
  let coop = null;
  const link = roomFromAddress();
  if (link) {
    try {
      const room = await openRoom(link.code, link.role);
      coop = { ...link, room, host: link.role === 'host', solo: false, remote: null, keys: new Set(), goneAt: 0, sentAt: 0, met: false };
      room.hello({ lead: player.id, level: 1 });
      room.on('p', (m) => { if (!m) return; coop.remote = m; if (!coop.host && m.s) applyHost(m.s); });
      // gone: what they last sent is not where they are when they come back. met: they have been in this room at all
      room.onPartner((on) => { if (on) coop.met = true; else coop.remote = null; });
      room.on('key', (k) => coop.keys.add(k));
      // the guest asked someone to come with them, or everyone with them to wait: the host does it, as the guest's lead
      room.on('lead', (m) => { if (coop.host && !coop.solo && escort.people[m.i]) escort.lead(escort.people[m.i], partner); });
      room.on('say', (m) => { if (!coop.host && Array.isArray(m.l)) story.talk.say(m.l.map(([id, t, n]) => [actorById(id), t, n ? { name: n } : {}]), { interrupt: true }); });
      room.on('stay', () => { if (coop.host && !coop.solo) escort.stay(partner); });
      // the host went on: by the lift to the floor it picked (src/levels/skywalk-lobby.js), or straight to the kitchen
      room.on('next', (m) => { if (!coop.host) location.assign((m && pageOf(m.floor, { code: coop.code, role: coop.role, lead: player.id })) || kitchenPage()); });
      window.addEventListener('keydown', (e) => { if ((e.key === 'c' || e.key === 'C') && together() && coop.goneAt && (coop.room.partner?.solo || performance.now() - coop.goneAt > 10000)) goSolo(); });
    } catch (err) { console.warn('co-op room could not open, playing solo', err); }
  }
  const together = () => !!coop && !coop.solo;
  const leads = () => !together() || coop.host;
  const hit = (code) => play.input.hit(code) || (together() && coop.host && coop.keys.delete(code));
  const actorById = (id) => (id === player.id ? player : id === partner.id ? partner : crowd.find((a) => a.id === id) || partner);
  // (after a dropout and C you are on your own: the kitchen opens solo, not as half of a room nobody else is in)
  // off the skywalk, the hunt (src/hunt/hunt.js, owner 13 Dec): the lift, a vision of who is next, and the player picks the floor
  function kitchenPage() { return together() ? `/lift.html?from=24&room=${coop.code}&as=${coop.role}&lead=${player.id}` : '/lift.html?from=24'; }
  function goSolo() { coop.solo = true; coop.goneAt = 0; if (st.menu) { st.menu = false; play.input.enabled = true; st.paused = true; } play.frozen = !!st.paused; hud.card(st.paused ? TEXT.paused : null, st.paused ? TEXT.pausedSmall : ''); say('solo');
    coop.room.hello({ solo: 1 });   // if they come back, their screen says so; it does not wait for a night that is no longer shared
    if (st.phase === 'wait') enter('before');   // alone from the waiting screen: the night starts, it does not wait for nobody
  }
  function driveRemote(dt) {
    const m = coop.remote;
    // through the door they are walked on by stepThrough; in the lift lobby (west) they are still their own to move, and may come back
    if ((st.through[partner.id] && !st.west[partner.id]) || st.dead[partner.id]) return;
    if (!m || m.ph !== st.phase) { partner.walk(0, 0, dt); return; }
    const dx = m.x - partner.pos.x, dz = m.z - partner.pos.z, dd = Math.hypot(dx, dz);
    if (dd > 2.5) { partner.teleport(m.x, m.z, m.f); return; }
    if (dd > 0.12) partner.walk(dx / dd, dz / dd, dt, { cap: Math.max(0.3, dd * 3.5) });
    else { partner.walk(0, 0, dt); let k = m.f - partner.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); partner.facing += k * Math.min(1, dt * 8); }
  }
  function applyHost(h) {
    if (st.phase === 'off' || st.phase === 'premo' || st.phase === 'title' || coop.solo) return;
    if (st.phase === 'lobby' && ['won', 'done', 'lobby'].includes(h.ph)) return;   // walking on to the lift: this laptop's own (skywalk-lobby.js)
    // a new phase, or a new night after a rewind or R: start it here too
    if ((h.ph !== st.phase && ['before', 'live', 'won', 'door', 'done', 'wait'].includes(h.ph)) || (h.ph === 'live' && h.night !== coop.night)) { coop.night = h.night; enter(h.ph); st.t = h.t; }
    if (h.ph !== st.phase) return;
    if (!st.doom && !st.rewind && !h.doom && !h.rw) { if (Math.abs(h.t - st.t) > 0.25) st.t = h.t; else st.t += (h.t - st.t) * 0.3; }
    st.hold = h.hold; st.jammed = h.jammed; st.through = { ...h.through };
    st.west = { ...(h.west || {}) };   // before the locks below: in the lift lobby you keep your feet
    for (const id of Object.keys(st.through)) if (!st.west[id]) actorById(id).locked = true;
    escort.applyNetState(h.esc, actorById); st.before = h.bf ?? st.before;
    if (h.doom && !st.doom && !st.rewind) doom(actorById(h.doom.id), h.doom.how);
  }
  function coopSend() {
    const now = performance.now();
    if (!together() || now - coop.sentAt < 120) return;   // about eight a second each: Supabase's free tier allows 100 a second for the project
    coop.sentAt = now;
    const holding = (st.phase === 'live' || st.phase === 'door') && inReach(player) && play.input.down('KeyE') && !player.locked;
    const m = { x: +player.pos.x.toFixed(3), z: +player.pos.z.toFixed(3), f: +player.facing.toFixed(3), ph: st.phase, paused: !!(st.paused || st.menu), hold: holding, learn: controls.on };
    if (coop.host) m.s = { ph: st.phase, night: st.night, t: st.t, hold: st.hold, jammed: st.jammed, through: st.through, rw: !!st.rewind, doom: st.doom ? { id: st.doom.a.id, how: st.doom.how } : null, west: st.west, esc: escort.netState(), bf: +st.before.toFixed(1) };
    coop.room.send('p', m);
  }
  function coopHold() {
    if (!together() || st.phase === 'off' || st.phase === 'premo' || st.phase === 'title') return;
    // only a dropout holds the night for both; a pause is your own (see pause)
    const left = !!coop.room.partner?.solo;   // they pressed C while this side was away: there is nobody to play with
    const gone = !coop.room.here || left;
    if (gone && !coop.goneAt) coop.goneAt = performance.now();
    if (!gone) coop.goneAt = 0;
    // back in the room (a reload, a lost line) but still on their opening film: the night waits for them, as it did at the start
    const opening = !gone && (st.phase === 'before' || st.phase === 'live') && (!coop.remote || ['off', 'premo', 'title'].includes(coop.remote.ph));
    if (st.paused || st.menu) return;
    if (gone || opening) {
      play.frozen = true; coop.holding = gone ? 'gone' : 'opening';
      const late = performance.now() - coop.goneAt > 10000;
      if (left) hud.card(TEXT.wentSolo, TEXT.wentSoloSmall);
      else if (gone && coop.met) hud.card(TEXT.gone, late ? TEXT.goneSolo : TEXT.goneSmall);
      else hud.card(TEXT.wait, gone && late ? TEXT.notIn : TEXT.waitSmall);   // never seen in this room: still loading, not "dropped out"
    } else if (coop.holding) {
      const was = coop.holding;
      coop.holding = false; play.frozen = false;
      hud.card(st.phase === 'wait' ? TEXT.wait : null, st.phase === 'wait' ? TEXT.waitSmall : '');
      // they have sat through the opening again: the time on the cracked glass starts over, for both
      if (was === 'opening' && coop.host && (st.phase === 'before' || st.phase === 'live')) enter('before');
    }
  }
  const HEAD = 1.7, R = 0.28;
  const hazards = {
    strip(x, z, t) {
      if (t < T.strip || z > -0.62) return false;
      const [ex, ey, wx, wy] = fall.stripEnds(t);
      return Math.min(ey, wy) < HEAD && Math.max(ey, wy) > 0.3 && x > Math.min(ex, wx) - R && x < Math.max(ex, wx) + R;
    },
    brace: (x, z, t) => braceHits(brace, 'brace', T.brace, x, z, t),
    rib: (x, z, t) => braceHits(rib, 'rib', T.rib, x, z, t),
    rail: (x, z, t) => t >= T.rail && x > BAY[0] - R && x < x1 && z > -0.25 && x < railFront(t) + R,
    // the west end drops: anyone still on the glass goes with it (only for the people; the leads have 'door')
    span: (x, z, t, a) => !a && t >= T.bearing && x > x0 + 0.05 && x < x1 - 0.3,
    // on the night itself: anyone you have to save who is still on the glass at all when it goes, goes with it. (The film
    // keeps 'span'. With the landings off the glass, a person left at either end of the span is neither safe nor taken:
    // the night would never end.)
    fall: (x, z, t, a) => !a && t >= T.bearing && onGlass(x),
    door: (x, z, t, a) => !!a && !st.through[a.id] && (t >= T.railEnd + LEAD + 0.05 || (t >= T.railEnd && !(st.doorK > 0.7 && x > doorX - 1.0 && Math.abs(z) < 0.7))),
  };
  function braceHits(b, name, t0, x, z, t) {
    if (t < t0 || x < b.x[0] - R || x > b.x[1] + R) return false;
    const ang = fall.angle(name, t), across = b.south ? b.z - z : z - b.z;   // how far in from its wall
    if (across < 0 || across > b.h * Math.sin(ang) + R) return false;
    // the brace's height above the side of the body nearest the wall: a shoulder and head are in its way before the centre is
    return Math.max(0, across - R) / Math.max(Math.tan(ang), 1e-3) < HEAD + 0.12;
  }

  // ------------------------------------------------------------ pose: every moving thing at chain time t
  const lamps = Object.entries(room.lights).filter(([n]) => n.startsWith('lamp_')).map(([, l]) => [l, l.intensity]);
  const lampSway = lamps.map(([l, i0], i) => [l, i0, l.position.clone(), i * 1.3]);
  // the star chip the pane edge leaves in the floor glass: fine radial cracks round a pale bruise
  const chip = (() => {
    const g = new THREE.BufferGeometry(), v = [], rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(11);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd() * 0.5, len = 0.012 + rnd() * 0.028, w = 0.0007 + rnd() * 0.0006;
      const c = Math.cos(a), sn = Math.sin(a);
      v.push(-sn * w, 0, c * w, c * len, 0, sn * len, sn * w, 0, -c * w);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xdfe8ea, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    m.position.copy(span.worldToLocal(new THREE.Vector3(CHIP[0], 0.003, CHIP[2]))); m.visible = false; span.add(m);
    return m;
  })();
  // emergency light: when the mains go, the battery lights the floor-level strips amber, low, so faces still read in
  // the dark. Three lamps at ankle height along the walkway, on the span, and the rail light lines warmed to match.
  const AMBER = new THREE.Color(0xff9a3c);
  const emergency = [-3.1, 0, 3.1].map((x, i) => {
    const l = new THREE.PointLight(AMBER, 0, 4.5, 2); l.castShadow = false;
    l.position.copy(span.worldToLocal(new THREE.Vector3(x, 0.18, i === 1 ? 1.25 : -1.25))); span.add(l); return l;
  });
  const railLines = room.lampGlow.filter((m) => /rail_lights/.test(m.name)).map((m) => {
    m.material = m.material.clone(); return [m, m.material.emissive.clone()];
  });
  const doorLeaves = [[parts.door_n, -1], [parts.door_s, 1]].filter(([p]) => p).map(([p, s]) => [p, p.position.clone(), s]);
  const fallen = { strip: null, brace: null, rib: null };
  function pose(t) {
    // crack: from the chip, a hairline back to the bolt fitting and out along the glass, both there as the bolt goes
    const kc = crackK(t), on = t >= 0.05;
    crackFront.constant = on ? CHIP[0] + 0.01 + (crackEnd - CHIP[0]) * kc : x0 - 1;
    crackRear.constant = on ? -(CHIP[0] - 0.01 - (CHIP[0] - d.bolt[0] + 0.02) * kc) : x0 - 1;
    chip.visible = t >= 0;
    // the gust before it: the lamps sway on their hangers from -1.5, and settle after
    const gust = reduced.matches ? 0 : ease(span01(t, -1.5, -0.3)) * (1 - ease(span01(t, 0.4, 2.0)));
    for (const [l, i0, home, ph] of lampSway) l.position.set(home.x + 0.035 * gust * Math.sin(t * 5.1 + ph), home.y, home.z + 0.02 * gust * Math.sin(t * 3.7 + ph));

    // the span and every loose piece, from the simulation
    fall.pose(t);
    sparks.pose(t);
    crackPlane.copy(crackFront).applyMatrix4(spanMove.copy(span.matrixWorld).multiply(spanRestInv)); crackBack.copy(crackRear).applyMatrix4(spanMove);
    // a stranger's phone and bag leave their hands as they fall (after the pose that shows the loose ones)
    for (const [src, copy] of props) src.visible = !copy.visible;
    // power: a dip at the bolt, a stutter as the strip goes, then dark at three seconds
    let p = 1;
    // at most three slow dips a second (WCAG 2.3.1), and none with reduced motion
    const dip = (c, w) => Math.exp(-(((t - c) / w) ** 2));
    if (!reduced.matches && t < T.power) p = 1 - 0.5 * dip(T.bolt + 0.1, 0.07) - 0.6 * dip(T.strip + 0.05, 0.06) - 0.7 * dip(T.strip + 0.32, 0.06);
    if (t >= T.power) p = 0;
    for (const [l, i0] of lamps) l.intensity = i0 * p;
    for (const m of room.lampGlow) m.material.emissiveIntensity = m.userData.glow * p;
    // the battery takes over a moment after the dark, with a stutter as it comes in
    const tb = t - T.power - 0.35;
    const e = tb < 0 ? 0 : reduced.matches ? 1 : tb < 0.3 ? 0.35 : tb < 0.6 ? 0.35 + 0.65 * ease((tb - 0.3) / 0.3) : 1;   // two slow steps up, no strobe
    for (const l of emergency) l.intensity = EMERGENCY * e;
    for (const [m, c] of railLines) {
      if (e > 0) { m.material.emissive.copy(AMBER); m.material.emissiveIntensity = m.userData.glow * 0.12 * e; } else m.material.emissive.copy(c);
    }
    const lit = 0.3 + 0.7 * p;   // what is left without the lamps: the city through the glass
    for (const [mat, e, c] of room.spanBaked) { if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = e * lit; if (c && mat.isMeshBasicMaterial) mat.color.copy(c).multiplyScalar(lit); }
    // the door
    for (const [leaf, rest, side] of doorLeaves) leaf.position.set(rest.x, rest.y, rest.z + side * 0.88 * ease(st.doorK));
    // fallen pieces become things to walk round
    block('strip', t > T.stripLet + landT, [stripRest.x, 0.1, -1.05]);
    block('brace', t > T.brace + 0.7, [(brace.x[0] + brace.x[1]) / 2, 0.5, 0.95]);
    block('rib', t > T.rib + 0.7, [(rib.x[0] + rib.x[1]) / 2, 0.5, -0.95]);
  }
  // colliders for pieces that land on the walkway: built far below the floor at load, moved up when they land
  const solids = play.physics.solids.slice(-3);
  const blockIx = { strip: 0, brace: 1, rib: 2 };
  function block(name, on, pos) {
    if (fallen[name] === on || !solids[blockIx[name]]) return;
    fallen[name] = on;
    const body = solids[blockIx[name]], rv = play.physics.rv;
    rv.Set(pos[0], on ? pos[1] : -40 - blockIx[name] * 3, pos[2]);
    play.physics.bodies.SetPosition(body.GetID(), rv, 1);
  }

  // sounds fire once, when the chain clock crosses their moment
  // what breaks, when: the glass, the bolt, the strip arcing then landing, the brace and the rib letting go and coming down, the rail tearing, the span
  const CUES = [[POP, 'drop'], [HIT, 'drop'], [T.crack, 'glass_crack'], [T.bolt, 'bolt_shear'], [T.strip, 'arc_1'], [T.stripLet, 'peg_snap'], [T.stripLet + landT, 'strip_land'], [T.power, 'surge'],
    [T.brace, 'peg_snap'], [T.brace + 0.5, 'brace_hit'], [T.rail, 'metal_tear'], [T.rib, 'peg_snap'], [T.rib + 0.5, 'rib_hit'], [T.bearing, 'groan'], [T.bearing + 0.6, 'collapse']];
  function cues(t0, t1) {
    for (const [at, name] of CUES) if (t0 < at && t1 >= at) sound.play(name);
    if (t0 < T.power && t1 >= T.power && !st.jammed) sound.play('locked');
  }
  // the camera shakes with what the span takes, measured from where the camera is
  function shake(t) {
    let a = 0;
    const hit = (at, size, fade) => { if (t >= at) a += size * Math.exp(-(t - at) / fade); };
    hit(T.bolt, 0.05, 0.35); hit(T.stripLet + landT, 0.012, 0.2); hit(T.brace + 0.5, 0.025, 0.3); hit(T.rib + 0.5, 0.02, 0.3);
    if (t > T.rail && t < T.railEnd + 0.2) a += 0.008;
    if (t > T.bearing) a += Math.min(0.012, (t - T.bearing) * 0.02);
    // a handheld camera rides it out: never more than 1.5 cm, however much the span takes
    return Math.min(a, 0.015);
  }

  // ------------------------------------------------------------ the door release
  const holdSpot = [btn.x - 0.45, btn.z + 0.32];
  const inReach = (a) => {
    const dx = btn.x - a.pos.x, dz = btn.z - a.pos.z;
    if (Math.hypot(dx, dz) > REACH) return false;
    let k = Math.atan2(dx, dz) - a.facing; k = Math.atan2(Math.sin(k), Math.cos(k));
    return Math.abs(k) <= FACING;
  };
  const errand = { to: null, hold: false };
  function send(to, hold) { errand.to = to; errand.hold = hold; errand.off = false; errand.gather = false; }
  // where the partner steps off the glass to, at either end: places of their own, clear of the people's (skywalk-saves.js)
  // and, in the east, of the door release and your lane into the doorway
  const PARTNER_OFF = { west: [x0 - 1.95, -1.02], east: [doorX - 0.7, 0.42] };
  const everyoneOff = () => escort.people.every((q) => escort.safe(q));
  // Playing alone, the partner is never yours to rescue: you tell them what to do (Q), or they ask you first and you
  // answer 1 for yes or 2 for no (src/ui/orders.js; owner, 13 Dec). Left with nothing to do once the floor goes, they get off the glass.
  const orders = makeOrders();
  const pname = partner.id === 'tanu' ? 'Tanu' : 'Sam';
  const pSay = (text) => story.talk.say([[partner, text]], { next: true });
  const asked = new Set();   // what they have asked this night (each once)
  let askIn = 2.5;           // real seconds before they may ask anything
  const theirs = () => escort.people.filter((q) => q.mode === 'follow' && q.leader === partner && !st.dead[q.a.id]);
  const toFetch = () => escort.people.filter((q) => !escort.safe(q) && !st.dead[q.a.id] && !q.dead && q.mode !== 'follow');
  const nearEnd = (x) => (x > (x0 + x1) / 2 ? 'east' : 'west');
  function order(what, quiet) {
    orders.close();
    if (what === 'hold') { send(holdSpot, true); st.sent = true; say('order hold'); if (!quiet) pSay('I have the door. Get ready to run.'); }
    if (what === 'gather') { send(null, false); errand.gather = true; say('order gather'); if (!quiet) pSay('I will bring the ones nearest me.'); }
    if (what === 'off') { send(PARTNER_OFF[nearEnd(partner.pos.x)], false); errand.off = true; st.sent = false; say('order off'); if (!quiet) pSay('Getting off the glass.'); }
    if (what === 'stay') { if (theirs().length) escort.stay(partner); send(null, false); st.sent = false; errand.stayed = true; say('order stay'); if (!quiet) pSay('I will stay right here.'); }
    sound.play('send', 0.5);
  }
  function openOrders() {
    const onIt = errand.hold ? 'hold' : errand.gather ? 'gather' : errand.off ? 'off' : null;
    orders.menu({ who: 'Tell ' + pname, said: 'What should they do?', options: [
      onIt !== 'hold' && { text: 'Hold the door release', go: () => order('hold') },
      onIt !== 'gather' && toFetch().length && { text: 'Bring people off the glass', go: () => order('gather') },
      onIt !== 'off' && !offGlass(partner) && { text: 'Get off the glass', go: () => order('off') },
      st.phase === 'before' && (onIt || theirs().length) && { text: 'Stay where you are', go: () => order('stay') },
    ] });
  }
  // they ask, one question at a time and each once a night, while nothing else is up
  function partnerAsks(dt) {
    if (together() || st.dead[partner.id] || st.doom || orders.isOpen || controls.on) return;
    if ((askIn -= dt) > 0) return;
    const ask = (key, said, yes, no) => { asked.add(key); askIn = 4; orders.ask({ who: pname, said, yes, no, secs: st.phase === 'live' ? 4 : 9 }); };
    if (st.phase === 'before' && !asked.has('gather') && !errand.gather && toFetch().length > 1) {
      return ask('gather', 'Shall I bring people off as well? I will take the ones nearest me.', () => order('gather'), (late) => { if (!late) pSay('All right. I will stay with you.'); });
    }
    if (st.phase === 'before' && !asked.has('hold') && !errand.hold && !errand.gather && (st.before < 22 || toFetch().length === 0)) {
      return ask('hold', 'Shall I hold the door release when the floor goes?', () => order('hold'), () => { if (onGlass(partner.pos.x)) order('off', true); pSay('Then I will get off the glass.'); });
    }
  }
  function stepGather(dt) {
    const mine = theirs(), left = toFetch();
    if (st.phase === 'before' && mine.length < 2 && left.length) {   // fetch the nearest one still on the glass (not once the floor is going)
      let q = left[0], best = Infinity;
      for (const c of left) { const d = Math.hypot(c.a.pos.x - partner.pos.x, c.a.pos.z - partner.pos.z); if (d < best) { best = d; q = c; } }
      if (best < 1.0) { escort.lead(q, partner); errand.to = null; return; }
      errand.to = [q.a.pos.x, q.a.pos.z]; errand.off = false;
      return;
    }
    if (mine.length) {   // take them off at the nearer end, then leave them there
      const end = PARTNER_OFF[nearEnd(partner.pos.x)];
      errand.to = end; errand.off = true;
      const there = Math.hypot(end[0] - partner.pos.x, end[1] - partner.pos.z) < (onGlass(partner.pos.x) ? 0.35 : 1.6);   // on the landing is there enough: it is small and has people in it
      errand.wait = there ? (errand.wait || 0) + dt : 0;
      // they leave them once all are at their places along the landing's walls (out of the way, in the middle the way back stays clear)
      if (there && (mine.every((q) => q.a.pos.x > x1 + 0.55 || q.a.pos.x < x0 - 0.55) || errand.wait > 6)) { escort.stay(partner); errand.wait = 0; }
      return;
    }
    errand.gather = false; errand.to = null; errand.off = false; say('gathered');   // nobody left for them: they stay off (or step off) the glass
  }
  function stepPartner(dt, t) {
    // (the west landing counts as through, but there they can still turn back for someone: only the tower door is for good)
    if (st.dead[partner.id] || (st.through[partner.id] && !st.west[partner.id])) return;
    if (errand.gather) stepGather(dt);
    // the night has started and nobody asked anything of them: they do not stand there for it
    if (st.phase === 'live' && !errand.to && !errand.gather && onGlass(partner.pos.x)) { order('off', true); pSay('I am getting off the glass.'); }
    // when the way is open and nobody needs them at the button, they go
    const open = st.doorK > 0.6 && (st.jammed || st.hold !== partner.id);
    if (open && !errand.through && !st.west[partner.id]) { errand.to = [doorX + 0.2, 0.0]; errand.hold = false; errand.through = true; }
    // nothing asked of them, and everyone you had to save is off the glass: they get off it too, at the nearer end
    if (!errand.to && !errand.gather && onGlass(partner.pos.x) && everyoneOff()) {
      // to the landing you are on, while the clock still holds (the walk is all on the glass); else the nearer end
      const yours = st.phase === 'before' && st.before > 8 && !onGlass(player.pos.x) && !(st.through[player.id] && !st.west[player.id]) ? (player.pos.x < 0 ? 'west' : 'east') : null;
      errand.to = PARTNER_OFF[yours || (partner.pos.x > (x0 + x1) / 2 ? 'east' : 'west')]; errand.hold = false; errand.off = true; say('partner off');
    }
    if (!errand.to) { partner.walk(0, 0, dt); return; }
    const dx = errand.to[0] - partner.pos.x, dz = errand.to[1] - partner.pos.z, dd = Math.hypot(dx, dz);
    if (dd < 0.08) { partner.walk(0, 0, dt); if (errand.hold) partner.face(btn.x, btn.z, dt); else if (errand.off) partner.face((x0 + x1) / 2, 0, dt); return; }
    let ux = dx / dd, uz = dz / dd;
    // they never walk into you (people are solid to one another): along your side, not at you (as in skywalk-lobby.js)
    const lx = player.pos.x - partner.pos.x, lz = player.pos.z - partner.pos.z, ld = Math.hypot(lx, lz);
    if (!errand.hold && ld < 0.8 && ld > 1e-3) {
      const nx = lx / ld, nz = lz / ld, toward = ux * nx + uz * nz;
      if (toward > 0) {
        ux -= nx * toward; uz -= nz * toward;
        let m = Math.hypot(ux, uz);
        if (m < 0.2) { ux = -nz; uz = nx; m = 1; }
        ux /= m; uz /= m;
        if (ld < 0.58) { ux -= nx * 0.7; uz -= nz * 0.7; m = Math.hypot(ux, uz); ux /= m; uz /= m; }
      }
      if (errand.off && Math.hypot(errand.to[0] - player.pos.x, errand.to[1] - player.pos.z) < 0.6 && dd < 0.95) { partner.walk(0, 0, dt); return; }   // you are on their spot: a step short
    }
    // held up by someone standing in the way (people are solid): a step to the side, then on
    errand.slow = dd < (errand.lastD ?? Infinity) - 0.3 * dt ? 0 : (errand.slow || 0) + dt; errand.lastD = dd;
    if (errand.slow > 0.8 && !errand.hold) { const sz = partner.pos.z > 0 ? -1 : 1; ux = 0.3 * ux; uz = sz; const m = Math.hypot(ux, uz); ux /= m; uz /= m; if (errand.slow > 1.6) errand.slow = 0; }
    partner.walk(ux, uz, dt, { cap: errand.through ? Infinity : Math.max(0.4, dd * 2.6) });
  }
  // While the span goes (won): the leads on a landing stand still and watch it; their hands are off the keys
  function watchFall(dt) {
    for (const a of [player, partner]) {
      if (st.dead[a.id] || (st.through[a.id] && !st.west[a.id])) continue;
      a.locked = true; a.busy = false; a.walk(0, 0, dt); a.face((x0 + x1) / 2, 0, dt);
    }
  }
  // a lead still out on the east landing once the span has gone: the way in is the tower door, and it is theirs to open
  const doorLeft = () => [player, partner].some((a) => !st.dead[a.id] && !st.through[a.id] && a.pos.x > x1);
  // After the fall (phase 'door'): the release opens the door on its battery. Hold E until it is open; then it stays open.
  // The host says who holds and when it is open; each laptop moves the leaves from that.
  function stepRelease(dt) {
    const pHold = inReach(player) && play.input.down('KeyE') && !player.locked && !st.through[player.id];
    const qHold = together() ? !!coop.remote?.hold : errand.hold && inReach(partner);
    if (leads()) {
      const who = st.jammed ? null : pHold ? player.id : qHold ? partner.id : null;
      if (who !== st.hold) { if (who) { say('hold ' + who); sound.play('cut'); } else if (st.hold) say('let go ' + st.hold); st.hold = who; }
      if (st.hold && st.doorK >= 0.999) { st.jammed = true; st.hold = null; say('door open'); }
    }
    for (const a of [player, partner]) { const on = st.hold === a.id; if (on && !a.busy) { a.busy = true; a.play('reach'); } else if (!on && a.busy && !a.locked) a.busy = false; }
    const want = st.jammed || st.hold ? 1 : 0;
    st.doorK += Math.sign(want - st.doorK) * Math.min(Math.abs(want - st.doorK), dt / 0.7);
  }
  // the span has gone from under the landings' edges: nobody walks out over the drop
  function keepOn(a, dt) {
    if (st.through[a.id] && !st.west[a.id]) return;
    if (a.pos.x > 0 && a.pos.x < x1 + OFF + 0.05) a.glide(x1 + OFF + 0.05, a.pos.z, dt);
    else if (a.pos.x <= 0 && a.pos.x > x0 - OFF - 0.05) a.glide(x0 - OFF - 0.05, a.pos.z, dt);
  }
  // The fall, framed (owner, 13 Dec: it must be seen; a player looking the wrong way must not miss it). The span hangs
  // from its east bearing, so from the east landing it drops away out of sight under your feet: it is seen from the
  // west landing, high, over the heads of anyone there, looking east down the span. The look follows the span part way
  // down as it swings, so the whole of it stays in the picture, hanging, with the people on the far landing beyond.
  const fallAt = new THREE.Vector3(), FALL_FROM = [x0 - 2.1, 2.25, 0.25], FALL_REST = [1.2, -1.0, 0];
  function fallCam() {
    span.updateMatrixWorld(); fallAt.fromArray(FALL_REST).applyMatrix4(spanRestInv).applyMatrix4(span.matrixWorld);
    const k = 0.85, look = [FALL_REST[0] + (fallAt.x - FALL_REST[0]) * k, FALL_REST[1] + (fallAt.y - FALL_REST[1]) * k, FALL_REST[2]];
    return { pos: FALL_FROM, look };
  }
  function stepDoor(dt, t) {
    // a hold counts while someone is at the button with a hand on it
    if (t >= T.power && !st.jammed && st.hold) { st.jammed = true; say('jammed'); }
    const pHold = inReach(player) && play.input.down('KeyE') && !player.locked;
    const qHold = (together() ? !!coop.remote?.hold : errand.hold && inReach(partner)) && !st.through[partner.id];
    const live = t >= T.holdFrom && !st.jammed && t < T.power;
    const who = live ? (pHold ? player.id : qHold && t >= T.holdFrom ? partner.id : null) : null;
    if (who !== st.hold) { if (who) { say('hold ' + who); sound.play('cut'); } else if (st.hold) say('let go ' + st.hold); st.hold = who; }
    for (const a of [player, partner]) { const on = st.hold === a.id; if (on && !a.busy) { a.busy = true; a.play('reach'); } else if (!on && a.busy && !a.locked) a.busy = false; }
    if (t >= T.power && st.hold) { st.hold = null; for (const a of [player, partner]) a.busy = false; }
    const want = st.jammed || st.hold ? 1 : 0;
    st.doorK += Math.sign(want - st.doorK) * Math.min(Math.abs(want - st.doorK), dt / 0.7);   // the leaves take 0.7 s
  }
  // through: past the door line while it is open; from there they walk into the lobby and turn to look back
  function stepThrough(dt) {
    for (const a of [player, partner]) {
      if (st.dead[a.id]) continue;
      // west, into the lift lobby, is off the glass too; there you can still turn back for someone
      if (leads() && (!st.through[a.id] || st.west[a.id])) {
        const out = a.pos.x < x0 - 0.45;
        if (out && !st.through[a.id]) { st.through[a.id] = st.t; st.west[a.id] = true; say('west ' + a.id); }
        else if (!out && st.west[a.id]) { delete st.through[a.id]; delete st.west[a.id]; }
      }
      if (st.west[a.id]) continue;
      // (not whoever has a hand on the release: the button is inside the doorway's reach, and a holder standing there was
      // walked on the moment the door was open, which let go of it and shut the door on the other lead)
      if (leads() && !st.through[a.id] && st.hold !== a.id && a.pos.x > doorX - 0.42 && Math.abs(a.pos.z) < 0.62 && st.doorK > 0.7) { st.through[a.id] = st.t; say('through ' + a.id); a.locked = true; }
      if (st.through[a.id]) {
        // the host's lead to one side, the guest's to the other, on both laptops: with each laptop's own lead on the same
        // side the two stood in one place, and when the lobby walk began the partner's figure shoved yours a metre aside
        const k = Math.min(1, (st.t - st.through[a.id]) / 1.1), z = (a === player) === leads() ? -0.45 : 0.45;
        a.glide(doorX + 0.25 + 1.3 * ease(k), a.pos.z + (z - a.pos.z) * Math.min(1, dt * 3), dt);
        if (k >= 1) a.face(x0, 0, dt);
      }
    }
  }

  // ------------------------------------------------------------ crowd
  function stepCrowd(dt, t, premo, owned = null) {
    if (premo) filmPeople(dt, t);
    for (const f of four) { fourAt(f, t, tmp); f.a.root.visible = tmp.x > -9.3; f.a.glide(tmp.x, tmp.z, dt); }
    if (!premo && escort) {   // on the night itself the people go where you take them (skywalk-saves.js)
      if (together() && !coop.host) escort.follow(dt); else escort.step(dt, t, (q) => !st.dead[q.a.id]);
      for (const q of escort.people) if (q.mode === 'own' && t > T.bolt + 0.15 && !st.dead[q.a.id]) q.a.face(d.bolt[0], d.bolt[2], dt);
      return;
    }
    for (const s of strangers) {
      const a = s.a;
      if (st.dead[a.id]) continue;
      strangerAt(s, t, tmp); a.glide(tmp.x, tmp.z, dt);
      if (t > T.bolt + 0.15) a.face(d.bolt[0], d.bolt[2], dt);
      if (s !== owned && hazards[s.hit](tmp.x, tmp.z, t)) kill(a, s.hit, t, premo);
    }
    if (!st.dead.kid) {
      kidAt(t, tmp); kid.glide(tmp.x, tmp.z, dt);
      // stopped, he looks about for the stone: out at the city through the north glass, then back along the span
      if (t > POP + 2.4) kid.face(LOOK[0] + (t > POP + 4.5 ? 2.5 : -0.4), t > POP + 4.5 ? LOOK[2] : -1.6, dt);
      if (t > POP - 0.3 && t - dt <= POP - 0.3) kid.play('kick', { once: true });
      if (hazards.span(tmp.x, tmp.z, t)) kill(kid, 'kid', t, premo);
    }
  }
  // In the film, before the bolt: the leads stand talking by the tower door. The door slides open for the boy and his
  // pebble and shuts behind him. You watch him go by, and you alone turn when the stone hits the glass; your partner
  // is still talking to you. From the bolt on both face the door, the way out.
  function filmPeople(dt, t) {
    const open = t > Math.min(doorCross.kid, doorCross.peb) - 1.0 && t < doorCross.kid + 0.9 ? 1 : 0;
    if (t < T.bolt) st.doorK += Math.sign(open - st.doorK) * Math.min(Math.abs(open - st.doorK), dt / 0.7);
    if (st.dead[player.id] || st.dead[partner.id]) return;
    if (t < T.bolt + 0.2) {
      if (t > HIT) player.face(CHIP[0], CHIP[2], dt);
      else if (t > doorCross.kid - 1.2) player.face(kid.pos.x, kid.pos.z, dt);
      else player.face(partner.pos.x, partner.pos.z, dt);
      partner.face(player.pos.x, player.pos.z, dt);
    } else for (const a of [player, partner]) a.face(doorX + 2, a.pos.z, dt);
  }
  // the dead lie on the span and go with it. No marks on anyone: the card carries the death.
  function kill(a, how, t, premo) {
    if (st.dead[a.id]) return;
    const onSpan = a.pos.x < x1 && a.pos.x > x0;
    st.dead[a.id] = { how, t, onSpan, world: a.pos.clone(), local: span.worldToLocal(a.pos.clone()), facing: a.facing };
    a.locked = true; a.busy = false; say('dead ' + a.id + ' ' + how);
    // the face and the cry. In the vision a stranger has already cried out as it came for them (the slow-down below).
    react(a, 'scream', { voice: !premo || a === player || a === partner });
    if (!premo && a !== player && a !== partner) sound.play('freeze');
  }
  // Claire hears the tick under her feet and looks down at about 1.6 s, until she turns to run. Turned on the head and
  // neck bones after the clips have posed them, so it rides on whatever she is doing.
  let claireHead = null;
  four[3].a.look?.model.traverse((o) => { if (o.isBone && !claireHead && /(^|[^a-z])head$/i.test(o.name)) claireHead = o; });
  const claireNeck = claireHead?.parent?.isBone ? claireHead.parent : null, nod = new THREE.Quaternion(), XL = new THREE.Vector3(1, 0, 0);
  const nodded = { head: new THREE.Quaternion(), neck: new THREE.Quaternion(), was: [0, 0] };
  function lookDown() {
    if (!claireHead || !four[3].a.root.visible) return;
    // frames with no play step leave the bones as we left them: take the last nod off before giving this one
    if (claireHead.quaternion.equals(nodded.head)) {
      claireHead.quaternion.multiply(nod.setFromAxisAngle(XL, -nodded.was[0]));
      if (claireNeck) claireNeck.quaternion.multiply(nod.setFromAxisAngle(XL, -nodded.was[1]));
    }
    const t = st.t, turn = T.bolt + 0.3 + four[3].delay;
    const k = st.phase !== 'title' ? ease(span01(t, 1.45, 1.85)) * (1 - ease(span01(t, turn - 0.1, turn + 0.25))) : 0;
    nodded.was = [0.42 * k, 0.22 * k];
    claireHead.quaternion.multiply(nod.setFromAxisAngle(XL, nodded.was[0]));
    if (claireNeck) claireNeck.quaternion.multiply(nod.setFromAxisAngle(XL, nodded.was[1]));
    nodded.head.copy(claireHead.quaternion);
  }
  // The two leads turn their heads toward each bang: the bolt, the brace, the rib, the bearing. A world yaw about the
  // head and neck bones, given after the clips have posed them (and taken off again on frames with no play step).
  const NOISES = [[T.bolt, V(d.bolt)], [T.brace, V(bTop)], [T.rib, V(rTop)], [T.bearing, new THREE.Vector3(x1, 0, 0)]];
  const heads = [player, partner].map((a) => ({ a, model: null, head: null, neck: null, was: [0, 0], set: new THREE.Quaternion() }));
  const findHead = (h) => {   // again whenever the lead's look is swapped
    h.model = h.a.look?.model; h.head = null; h.was = [0, 0];
    h.model?.traverse((o) => { if (o.isBone && !h.head && /(^|[^a-z])head$/i.test(o.name)) h.head = o; });
    h.neck = h.head?.parent?.isBone ? h.head.parent : null;
  };
  const yawW = new THREE.Quaternion(), pw = new THREE.Quaternion();
  const turnBone = (b, ang) => {   // turn a bone by ang about world up, whatever its own axes
    b.parent.getWorldQuaternion(pw);
    yawW.setFromAxisAngle(Y, ang);
    b.quaternion.premultiply(pw).premultiply(yawW).premultiply(pw.invert());
  };
  const yawTo = (a, p) => { let k = Math.atan2(p.x - a.pos.x, p.z - a.pos.z) - a.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); return Math.max(-1.1, Math.min(1.1, k)); };
  function turnToNoise() {
    for (const h of heads) {
      if (h.model !== h.a.look?.model) findHead(h);
      if (!h.head || !h.a.root.visible) continue;
      if (h.head.quaternion.equals(h.set)) { turnBone(h.head, -h.was[0]); if (h.neck) turnBone(h.neck, -h.was[1]); }
      let ang = 0;
      const lead = (h.a === player && st.phase === 'premo') || (h.a === partner && (st.phase === 'premo' || st.phase === 'live'));
      if (lead && !st.dead[h.a.id]) {
        for (const [at, p] of NOISES) {   // each bang takes the eyes over 0.3 s, from wherever they were
          if (st.t < at + 0.08) break;
          ang += (yawTo(h.a, p) - ang) * ease(span01(st.t, at + 0.08, at + 0.38));
        }
        ang *= 1 - ease(span01(st.t, T.bearing + 1.6, T.bearing + 2.2));
      }
      h.was = [ang * 0.6, ang * 0.4];
      h.a.root.updateMatrixWorld(true);
      turnBone(h.head, h.was[0]); if (h.neck) turnBone(h.neck, h.was[1]);
      h.set.copy(h.head.quaternion);
    }
  }
  // the door's maglock lamp above the release: green while the building has power, red once the cut locks it
  const lockLamp = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x2bd46a, emissiveIntensity: 3, roughness: 0.3 }));
  lockLamp.position.copy(btn).add(new THREE.Vector3(0, 0.13, 0));
  const lockGlow = new THREE.PointLight(0x2bd46a, 0.04, 0.35, 2); lockGlow.castShadow = false; lockGlow.position.copy(lockLamp.position);
  scene.add(lockLamp, lockGlow);
  function lockLight() {
    const locked = st.t >= T.power && !st.jammed && st.phase !== 'title';
    const c = locked ? 0xff2a1a : (window.__access?.safe() ? 0x3aa0ff : 0x2bd46a);   // colour-safe: red against blue, not red against green
    lockLamp.material.emissive.setHex(c); lockGlow.color.setHex(c);
  }
  // once a frame, after the people have moved: the dead lie down and ride the span
  const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  // How a struck body goes over: not an eased turn but a toppling body, a 1.7 m rod about its feet given a shove, so it is
  // slow to start and fast to land (theta'' = 3g / 2L sin theta), then a small bounce off the floor and still. Worked out
  // once at 120 Hz; the feet skid back a little as it lands.
  const TOPPLE = (() => {
    const out = [], g = 9.81, L = 1.7, land = Math.PI * 0.48, h = 1 / 120;
    let th = 0.06, w = 0.9;
    for (let i = 0; i < 240; i++) {
      out.push(th);
      w += (3 * g / (2 * L)) * Math.sin(th) * h; th += w * h;
      if (th > land) { th = land; w = -w * 0.22; }
      if (th >= land - 1e-3 && Math.abs(w) < 0.15) w = 0;
    }
    return out;
  })();
  const toppled = (u) => { const x = clamp01(u * 120 / (TOPPLE.length - 1)) * (TOPPLE.length - 1), i = Math.floor(x), j = Math.min(i + 1, TOPPLE.length - 1); return TOPPLE[i] + (TOPPLE[j] - TOPPLE[i]) * (x - i); };
  function layDead() {
    for (const a of [...crowd, player, partner]) {
      const k = st.dead[a.id];
      if (!k) continue;
      // in the film the card carries the death: once it has shown, the body is gone from the picture, never seen to fall
      if (st.phase === 'premo' && !st.cardOn) { a.root.visible = false; continue; }
      const th = toppled(Math.max(0, st.t - k.t)), fall = th / (Math.PI * 0.48);
      qy.setFromAxisAngle(Y, k.facing); qx.setFromAxisAngle(X, -th);
      if (k.onSpan) { a.root.position.copy(span.localToWorld(tmp.copy(k.local))); a.root.quaternion.copy(span.quaternion).multiply(qy).multiply(qx); }
      else { a.root.position.copy(k.world); a.root.quaternion.copy(qy).multiply(qx); }
      a.root.position.y += 0.05 * fall;
      a.root.position.x += Math.sin(k.facing) * 0.18 * fall * fall; a.root.position.z += Math.cos(k.facing) * 0.18 * fall * fall;   // the feet skid
    }
  }

  // ------------------------------------------------------------ the opening: how it goes if nobody moves
  // A run of shots over the chain. Each says where the camera is for chain time t; `slow` marks a death
  // the film slows into and cuts away from, card first.
  // the shot list lives in its own file so it can be recut without touching the level (see skywalk1-shots.js)
  const shotKit = { T, d, doorX, strangers, four, player, partner, span01, railFront, crackX: () => crackPlane.constant,
    strangerX: (s) => strangerAt(s, T.bolt, new THREE.Vector3()).x, P: (x, y, z) => [x, y, z], kidAt: (t) => kidAt(t, new THREE.Vector3()).toArray(), POP,
    // the boy's opening: his dribble's start, through the door, the last kick's landing; the stone, the lobby, your eyes
    boy: drib ? { from: drib.from, door: doorCross.kid, hit: HIT, peb: (t) => drib.peb(t, new THREE.Vector3()).toArray(), lobby: lobbyInfo } : null,
    eyes: () => [player.pos.x, (player.height || 1.75) * 0.93, player.pos.z], facing: () => player.facing, CHIP };
  let SHOTS = makeShots(shotKit);
  // a soft cool fill riding just above the camera, the way a film crew lights faces against a bright doorway: it only
  // reaches people within a few metres, so the baked walls keep their own light
  const fill = new THREE.PointLight(0xc4d4ec, 0, 6, 2); fill.castShadow = false; scene.add(fill);
  // in the opening, a soft key from beside the camera, a third of the way to what it looks at: a film set's bounce card.
  // It lifts faces out of the doorway's glow without flattening them, and stays low enough for the night to keep its blacks.
  const key = new THREE.SpotLight(0xe8e0d4, 0, 9, 0.7, 1, 2); key.castShadow = false; scene.add(key, key.target);
  const keyLook = new THREE.Vector3(), keySide = new THREE.Vector3();
  const white = document.createElement('div');
  Object.assign(white.style, { position: 'fixed', inset: '0', background: '#f3f1ec', opacity: '0', pointerEvents: 'none', zIndex: 31, transition: 'none' });
  document.body.appendChild(white);

  // How people look once the bolt has gone (src/engine/react.js). In the vision everyone alive is afraid from the bang.
  // In play it is whoever is still on the glass; the moment they are off it, a gasp (the escape), then their face settles.
  const mood = new Map(); let gasped = -10;
  function moods() {
    if (st.t < T.bolt || st.rewind) return;
    for (const a of [player, partner, ...crowd]) {
      if (st.dead[a.id]) continue;
      const was = mood.get(a) || '', on = st.phase === 'premo' || (a.pos.x > x0 && a.pos.x < x1);
      if (on && was !== 'fear') { mood.set(a, 'fear'); react(a, 'fear'); }
      else if (!on && was === 'fear') {
        mood.set(a, 'gasp');
        const loud = st.t > T.strip && st.t - gasped > 0.8;   // only a late escape is heard, and never a chorus
        if (loud) gasped = st.t;
        react(a, 'gasp', { voice: loud });
        setTimeout(() => { if (mood.get(a) === 'gasp') { mood.set(a, ''); react(a, 'calm', { seconds: 1 }); } }, 1800);
      }
    }
  }

  // ------------------------------------------------------------ phases
  function resetWorld() {
    st.dead = {}; st.doom = null; st.hold = null; st.jammed = false; st.doorK = 0; st.through = {}; st.west = {}; st.said = null; st.sent = false;
    errand.to = null; errand.hold = false; errand.through = false; errand.off = false; errand.gather = false; errand.stayed = false; errand.wait = 0; orders.close(); asked.clear(); askIn = 2.5; st.flashT = null; st.crackFrom = null; lastRun = -1; glint = 0; st.timeScale = 1; st.slowing = null; st.cardOn = false; st.cardFor = null; st.whiteT = null; st.rewind = 0; card.hide();
    for (const k of Object.keys(fallen)) fallen[k] = null;
    mood.clear(); gasped = -10;
    pose(-0.6);
    for (const a of [player, partner, ...crowd]) { a.busy = false; a.locked = false; a.root.quaternion.identity(); a.root.visible = true; react(a, 'calm', { seconds: 0.02 }); }
    hud.result(null); hud.card(null); white.style.opacity = '0';
  }
  // the opening may start before the bolt (a calm walk-on): the first shot's `from`, in chain seconds; nothing fails before 0
  const premoFrom = () => Math.min(-0.6, SHOTS[0]?.from ?? -0.6);
  function place(premo) {
    const sp = premo ? premoSpots : start, t0 = premo ? premoFrom() : 0;
    const [mine, theirs] = coop && !coop.host && !premo ? [sp.partner, sp.player] : [sp.player, sp.partner];
    player.teleport(mine[0], mine[1], Math.PI / 2); partner.teleport(theirs[0], theirs[1], Math.PI / 2);
    if (premo) { player.facing = Math.atan2(theirs[0] - mine[0], theirs[1] - mine[1]); partner.facing = player.facing + Math.PI; }
    for (const f of four) { fourAt(f, t0, tmp); f.a.teleport(tmp.x, tmp.z, Math.PI / 2); }
    for (const s of strangers) { strangerAt(s, t0, tmp); s.a.teleport(tmp.x, tmp.z, Math.PI / 2); }
    kidAt(t0, tmp); kid.teleport(tmp.x, tmp.z, Math.PI / 2);
    play.follow.yaw = Math.PI / 2; play.follow.pitch = -0.06;
  }
  function enter(phase) {
    const prev = st.phase;
    st.phase = phase; say('enter');
    if (phase !== 'before' && phase !== 'live') orders.close();
    if (phase !== 'done') { beat.stop(); if (prev === 'done') hud.tip('', 0.01); }   // (the reward, the tally and the "Press Enter" line go with it)
    sound.hush('span', phase === 'premo' || phase === 'live' || phase === 'won');   // no rain over the span coming down
    if (phase === 'premo') { resetWorld(); place(true); st.t = premoFrom(); pose(st.t); st.shot = 0; player.locked = partner.locked = true; hud.clock(''); hud.tip('', 0.01); hud.keys('Space skips the opening.', 4); }
    if (phase === 'title') { resetWorld(); place(false); st.t = 0; play.cinema = { pos: [-6.4, 1.5, 0.6], look: [4.6, 1.25, 0] }; camera.position.set(-6.4, 1.5, 0.6); camera.lookAt(4.6, 1.25, 0); hud.card(TEXT.card1, TEXT.card2); white.style.opacity = '0'; }
    if (phase === 'before') {   // back at the crack: the clock holds while you get people off the glass
      resetWorld(); place(false); escort.reset(); st.t = HELD; st.before = BEFORE; pose(HELD); play.cinema = null; player.locked = false; partner.locked = false;
      for (const q of escort.people) { q.home(HELD, tmp); q.a.teleport(tmp.x, tmp.z, Math.PI / 2); }
      for (const f of four) { fourAt(f, HELD, tmp); f.a.teleport(tmp.x, tmp.z, Math.PI / 2); }
      camera.fov = 55; camera.updateProjectionMatrix(); play.input.release();
      // a first-time player is taught the keys one at a time; the key line and the tip wait until that is done
      controls.start(); if (!controls.on) { hud.keys(TEXT.before, 9); hud.tip(TEXT.beforeTip, 5); }
    }
    if (phase === 'live') {
      controls.end();   // the night started (Enter, or the clock ran out): no more teaching over it
      // straight on from the time on the cracked glass: everyone stays where they are, and the chain clock runs on
      const grown = prev === 'before' ? grow.length(BEFORE - st.before) / CRACK_LEN : null;
      if (prev !== 'before') { resetWorld(); place(false); escort.reset(); }
      st.crackFrom = grown ?? ease(span01(HELD, 0.05, T.bolt));
      st.t = HELD; play.cinema = null; player.locked = false; partner.locked = false; st.night = (st.night || 0) + 1;
      camera.fov = 55; camera.updateProjectionMatrix(); play.input.release(); hud.keys(together() ? 'E: hold the release, or bring someone with you.' : TEXT.keysLive, 6);
    }
    if (phase === 'wait') { resetWorld(); place(false); st.t = 0; play.cinema = { pos: [-6.4, 1.5, 0.6], look: [4.6, 1.25, 0] }; camera.position.set(-6.4, 1.5, 0.6); camera.lookAt(4.6, 1.25, 0); hud.card(TEXT.wait, TEXT.waitSmall); }
    if (phase === 'won' && prev === 'before') {
      // everyone got off while the clock was still holding: the night is not waited for, it plays out now, watched from
      // off the glass, on from the crack as it was
      controls.end(); hud.keys('', 0.01);
      st.crackFrom = grow.length(BEFORE - st.before) / CRACK_LEN; st.night = (st.night || 0) + 1;
    }
    if (phase === 'won') { sound.play('saved'); st.winT = 0; st.said = null; hud.tip('', 0.01); hud.unlabel('release'); }
    if (phase === 'door') {
      // the span has gone and you are on the landing by the tower door: your own feet again, facing the door
      play.cinema = null; camera.fov = 55; camera.updateProjectionMatrix(); play.input.release(); st.said = null; st.hold = null;
      for (const a of [player, partner]) if (!st.through[a.id]) { a.locked = false; a.busy = false; }
      if (player.pos.x > x1) { player.facing = Math.PI / 2; play.follow.yaw = Math.PI / 2; play.follow.pitch = -0.08; }
      // on your own, with you in the west: your partner, out by the door, opens it for themselves
      if (!together() && player.pos.x < x0 && partner.pos.x > x1 && !st.through[partner.id]) send(holdSpot, true);
    }
    if (phase === 'done' && prev === 'door') { st.said = null; hud.tip('', 0.01); }   // "Go through" has been done
    if (phase === 'done') {
      // the span has gone, seen from the doorway (that is this level's "what would have been"): then your lead's
      // thread card, and the first two faces of the tally light up
      const big = together() ? TEXT.coopWin : TEXT.win, small = together() ? (coop.host ? TEXT.coopWinHost : TEXT.coopWinGuest) : TEXT.winSmall;
      mark(partner.id, '11:11 PM');
      beat.run({ id: player.id, name: player.id === 'tanu' ? 'Tanu' : 'Sam', time: '11:11 PM', line: big.replace(/\.$/, ''),
        praise: { kicker: together() ? 'You both made it' : 'You made it', hero: 'Off the glass' }, after: () => { if (st.phase === 'done') hud.tip(small, 3600); } });   // the reward has said it: only the one instruction stays
      // the menu opens a level once the one before it is done: it reads the ids in 'bat.saved'
      try { const v = JSON.parse(localStorage.getItem('bat.saved') || '[]'); const done = Array.isArray(v) ? v : []; if (!done.includes(1)) localStorage.setItem('bat.saved', JSON.stringify([...done, 1])); } catch { /* storage off: the menu keeps level 2 shut */ }
      window.dispatchEvent(new CustomEvent('bat:beaten', { detail: { id: 1 } }));   // src/net/player.js logs the save for a named player
    }
    story.enter(phase);
    // two laptops: your own pause outlives a death and the rewind (your hands stay off), so its card must too
    if (st.menu && (phase === 'before' || phase === 'live')) hud.card(TEXT.paused, TEXT.coopPausedSmall);
  }

  // a death (a lead's, or someone you had to get off the glass): slow into it, cut to the card before the contact,
  // then wind back to the cracked glass and go again
  function doom(a, how) {
    if (st.doom) return;
    st.doom = { a, how, at: st.t, real: 0 }; say('doom ' + a.id + ' ' + how); player.locked = true;
  }
  // E: whatever prompt is up (a person to bring, everyone to wait); on two laptops the host does it for the guest
  function useKey(input) {
    const it = prompts.update(player.pos);
    if (!it || !input.hit('KeyE') || player.locked || it.id === 'release') return;
    controls.did('use');
    if (leads()) { it.use(player); return; }
    if (it.id === 'wait') coop.room.send('stay');
    else coop.room.send('lead', { i: escort.people.findIndex((q) => 'p-' + q.a.id === it.id) });
  }
  prompts.add({ id: 'release', name: 'Door release', action: 'Hold to open', reach: 1.15, at: btn.toArray(), when: () => (st.phase === 'live' || (st.phase === 'door' && !st.jammed)) && !st.through[player.id], use: () => {} });
  // Slow motion and the cards run on real time (frame), because the chain clock itself is what slows down.
  function realTime(dt) {
    const k = st.doom;
    if (k) {
      if (k.card) {
        if (!card.tick(dt)) { card.hide(); st.doom = null; st.rewind = 1; st.timeScale = 1; sound.play('rewind'); }
        return;
      }
      k.real += dt;
      if (reduced.matches || k.real > RAMP + HOLD) {
        kill(k.a, k.how, st.t, false); sound.play('freeze');
        k.card = true; st.timeScale = 0;
        card.show({ portrait: portrait(k.a), name: nameOf(k.a), line: TEXT.dead[k.how] || '', len: 'level', reduced: reduced.matches, seed: k.a.id.length * 13 + 5 });
      } else st.timeScale = 1 + (SLOW - 1) * ease(clamp01(k.real / RAMP));
      return;
    }
    if (st.phase !== 'premo') return;
    // into the vision: a white flash off the lead's eyes, gone in a third of a second
    // (a shot's flash: true is that one; flash: seconds is the white frame on a hard cut inside the vision, shorter and not full white)
    if (st.flashT != null) {
      const hard = typeof st.flashLen === 'number', full = hard ? 0.03 : 0.05, fade = hard ? st.flashLen : 0.3;
      st.flashT += dt; white.style.opacity = String((hard ? 0.85 : 1) * (st.flashT < full ? 1 : Math.max(0, 1 - (st.flashT - full) / fade)));
      if (st.flashT > full + fade) st.flashT = null;
    }
    if (st.cardOn) {
      if (!card.tick(dt)) {
        // the frame the card goes must already be the next picture: the white for the player, else the next shot's camera
        if (st.cardFor === 'player' && post && post.warp) { card.hide(); st.cardOn = false; wake(); return; }
        if (st.cardFor === 'player') { st.whiteT = 0.08; white.style.opacity = '1'; card.hide(); st.cardOn = false; st.timeScale = 0; return; }
        card.hide(); st.cardOn = false; st.timeScale = 1; nextShot(); aim(); camera.position.fromArray(play.cinema.pos); camera.lookAt(...play.cinema.look);
      }
      return;
    }
    if (st.wake != null) { stepWake(dt); return; }
    if (st.whiteT !== null && st.whiteT !== undefined) {
      st.whiteT += dt; white.style.opacity = String(clamp01(st.whiteT / 0.08));
      if (st.whiteT > 0.9) { st.whiteT = null; st.timeScale = 1; enter('title'); }
      return;
    }
    if (st.slowing) {   // into a stranger's death: real speed, then all but stopped; the card cuts in an instant before the contact
      st.slowReal += dt;
      const from = st.slowFrom ?? 1;
      st.timeScale = reduced.matches ? 1 : st.slowReal < FREEZE_AT ? from : from + (FROZEN - from) * clamp01((st.slowReal - FREEZE_AT) / FREEZE_SNAP);
      if (reduced.matches || st.slowReal > FREEZE_AT + FREEZE_SNAP + FREEZE_HOLD) {
        const s = st.slowing; st.slowing = null; st.slowReal = 0; kill(s.a, s.hit, st.t, true);
        st.cardOn = true; st.timeScale = 0;
        card.show({ portrait: portrait(s.a), name: '', len: 'film', reduced: reduced.matches, seed: st.shot * 17 + 3 });
      }
      // the lens goes in on their face every frame of the freeze: the chain's own step (a play hook) comes only once
      // in a dozen frames when the clock runs at 4%, and the camera would turn in jumps
      if (st.slowing) { aim(); camera.position.fromArray(play.cinema.pos); camera.lookAt(...play.cinema.look); }
    }
    // a shot may ask the chain clock to run slow (speed: 0.4) so a small cause reads; ramped in and out over RAMP
    if (st.slowing || st.cardOn) return;
    const shot = SHOTS[st.shot];
    if (!shot || (shot.cardFor && st.t > shot.to - 0.35)) return;
    const want = reduced.matches ? 1 : shot.speed ?? 1;
    st.timeScale += Math.sign(want - st.timeScale) * Math.min(Math.abs(want - st.timeScale), (dt / RAMP) * Math.abs(1 - SLOW));
  }

  // how long the phase has been running, in steps of the world: the 45 s clock cannot say, it holds while the keys are taught
  let agePhase = null, age = 0;
  // Enter starts the night early only as a press of its own: one in a run of presses (Enter mashed through the opening
  // and its title card) is not asking for that, and it used to skip the 45 s and the lesson in the keys with them
  let enterAt = -Infinity, enterGap = Infinity;
  window.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) { const now = performance.now(); enterGap = now - enterAt; enterAt = now; } }, true);
  function step(dt) {
    if (st.phase === 'off' || st.paused) return;
    if (st.phase !== agePhase) { agePhase = st.phase; age = 0; } else age += dt;
    const input = play.input;
    if (st.phase === 'premo') return stepPremo(dt, input);
    if (st.phase === 'title') {
      st.t += dt; pose(-0.6);
      // (not in the card's first moment: the key that skipped the film is still a hit on the step after it, and took the
      // goal card with it, so a player who skipped the film never read what the level asks)
      if (st.t > (reduced.matches ? 1.5 : 3.0) || (age > 0.4 && (input.hit('Space') || input.hit('Enter')))) { hud.card(null); enter(together() ? 'wait' : 'before'); }
      return;
    }
    if (st.phase === 'wait') {
      st.t += dt; pose(-0.6);
      // the host starts the night once the guest is through its opening too; the guest waits for the host's word
      if (together() && coop.host && coop.room.here && coop.remote && ['wait', 'before', 'live'].includes(coop.remote.ph)) { hud.card(null); enter('before'); }
      return;
    }
    if (st.phase === 'before') {
      // the clock on the glass holds while either player is still being taught the keys
      const learning = controls.on || (together() && !!coop.remote?.learn);
      if (controls.on && !controls.tick(dt)) { hud.tip(TEXT.beforeTip, 5); }
      if ((!together() || coop.host) && !learning) st.before -= dt;
      // the crack runs on: a tick, and the new length catches the light
      const run = grow.index(BEFORE - st.before);
      if (run !== lastRun) { if (run > lastRun && lastRun >= -1 && st.before < BEFORE - 0.05) { sound.play('glass_tick_' + (1 + (run % 2))); glint = 1; } lastRun = run; }
      pose(HELD);
      if (together()) driveRemote(dt); else stepPartner(dt, HELD);
      for (const f of four) { fourAt(f, HELD, tmp); f.a.glide(tmp.x, tmp.z, dt); }
      stepThrough(dt); stepCrowd(dt, HELD, false); useKey(input);
      if (leads() && offGlass(player) && offGlass(partner) && everyoneOff()) { enter('won'); return; }
      if (leads() && hit('KeyR')) { enter('before'); return; }
      if (!leads() && input.hit('KeyR')) coop.room.send('key', 'KeyR');
      if (!together()) { orders.tick(dt); partnerAsks(dt); if (!orders.step(input) && input.hit('KeyQ')) openOrders(); }
      // Enter starts the night early, but not in the first second and a half: an Enter mashed to skip the opening
      // and the title card would otherwise run straight through the time you have to get people off the glass
      const early = leads() && hit('Enter') && age > 1.5 && (enterGap > 1500 || performance.now() - enterAt > 1500);   // (the second test: an Enter from the other laptop)
      if (leads() && (st.before <= 0 || early)) enter('live');
      else if (!leads() && input.hit('Enter')) coop.room.send('key', 'Enter');
      return;
    }
    if (st.phase === 'live') {
      if (st.rewind) {   // the chain runs backwards to the start, then the night goes again
        st.t -= dt * (Math.max(st.t, 1) / (reduced.matches ? 0.01 : 0.6));
        pose(Math.max(-0.6, st.t)); if (st.t <= -0.6) { st.rewind = 0; if (leads()) enter('before'); }
        return;
      }
      const t0 = st.t; st.t += dt; const t = st.t;
      moods();
      if (!st.doom) {
        if (leads() && hit('KeyR')) { enter('before'); return; }
        if (!leads() && input.hit('KeyR')) coop.room.send('key', 'KeyR');
        if (!together()) { orders.tick(dt); partnerAsks(dt); if (!orders.step(input) && input.hit('KeyQ')) openOrders(); }
      } else orders.close();
      if (together()) driveRemote(dt);
      stepDoor(dt, t); if (!together()) stepPartner(dt, t); stepThrough(dt); stepCrowd(dt, t, false);
      if (!st.doom) useKey(input);
      cues(t0, t);
      pose(t);
      // the leads: is anything about to reach them?
      if (!st.doom && leads()) for (const a of [player, partner]) {
        if (offGlass(a) || st.dead[a.id]) continue;   // off the glass (either landing, or through the door): nothing reaches them
        for (const [how, hits] of Object.entries(hazards)) if (hits(a.pos.x, a.pos.z, t + LEAD, a)) { doom(a, how); break; }
        if (st.doom) break;
      }
      // the people: still on the glass when something reaches them, slow into it and show who it was
      if (!st.doom && leads()) for (const q of escort.people) {
        if (st.dead[q.a.id] || escort.safe(q)) continue;
        const hz = q.a === kid ? { span: hazards.fall } : { [strangers.find((x) => x.a === q.a)?.hit]: hazards[strangers.find((x) => x.a === q.a)?.hit], span: hazards.fall };
        for (const [how, hits] of Object.entries(hz)) if (hits && hits(q.a.pos.x, q.a.pos.z, t + LEAD)) { doom(q.a, q.a === kid ? 'kid' : how); break; }
        if (st.doom) break;
      }
      const allOff = escort.people.every((q) => escort.safe(q));
      if (leads() && !st.doom && offGlass(player) && offGlass(partner) && allOff) enter('won');
      return;
    }
    if (st.phase === 'won') {
      st.t += dt; st.winT += dt; watchFall(dt); stepThrough(dt); stepCrowd(dt, st.t, false); cues(st.t - dt, st.t); pose(Math.min(st.t, T.end + 1.5));
      if (leads() && st.winT > 1.2 && st.t > T.end + 1.2) enter(doorLeft() ? 'door' : 'done');
      return;
    }
    if (st.phase === 'door') {
      st.t += dt;
      if (together()) driveRemote(dt); else stepPartner(dt, st.t);
      stepRelease(dt); stepThrough(dt); stepCrowd(dt, st.t, false); useKey(input); pose(Math.min(st.t, T.end + 1.5));
      keepOn(player, dt); if (!together()) keepOn(partner, dt);
      if (leads() && hit('KeyR')) { enter('before'); return; }
      if (!leads() && input.hit('KeyR')) coop.room.send('key', 'KeyR');
      // (a lead left in the west has nowhere more to go: the way across has gone)
      if (leads() && [player, partner].every((a) => st.through[a.id] || st.dead[a.id] || a.pos.x < 0)) enter('done');
      return;
    }
    if (st.phase === 'done') { beat.step(dt); stepThrough(dt); if (leads() && hit('KeyR')) enter('before'); else if (!leads() && input.hit('KeyR')) coop.room.send('key', 'KeyR'); }
  }

  function stepPremo(dt, input) {
    if (input.hit('Space') || input.hit('Enter')) { skip(); return; }
    const shot = SHOTS[st.shot];
    if (st.wake != null) return;
    if (st.cardOn || st.slowing || st.whiteT != null) { if (st.slowing) { const t0 = st.t; st.t += dt; stepCrowd(dt, st.t, true, st.slowing); cues(t0, st.t); pose(st.t); aim(); } return; }
    if (shot.slow && !st.dead[shot.slow.a.id]) {
      strangerAt(shot.slow, st.t + LEAD, tmp);
      if (hazards[shot.slow.hit](tmp.x, tmp.z, st.t + LEAD)) { st.slowing = shot.slow; st.slowReal = 0; st.slowFrom = st.timeScale; st.freezeCam = undefined; react(shot.slow.a, 'scream'); }
    }
    if (shot.cardFor) {
      const a = shot.cardFor === 'player' ? player : partner;
      if (st.t > shot.to - 0.35) st.timeScale = reduced.matches ? 1 : SLOW;
      if (st.t > shot.to - 0.3) {
        st.cardFor = shot.cardFor; st.cardOn = true; st.timeScale = 0; kill(a, 'span', st.t, true);
        if (shot.cardFor === 'player' && post && post.warp) post.warp.arm();   // keep the vision's last frame for the way out of it
        if (shot.cardFor === 'partner') st.shot += 1;
        card.show({ portrait: portrait(a), name: a.id === 'tanu' ? 'Tanu' : 'Sam', line: '', len: 'film', reduced: reduced.matches, seed: a.id.length * 7 + 1 });
        return;
      }
    }
    if (st.t > T.end + 1.5 && !SHOTS.some((x) => x.cardFor === 'player')) { st.whiteT = 0; st.timeScale = 0; return; }   // a cut without the leads' cards still ends
    const t0 = st.t; st.t += dt;
    moods();
    stepCrowd(dt, st.t, true, shot.slow); cues(t0, st.t); pose(st.t);
    nextShot();
    aim();
  }
  function nextShot() {
    const shot = SHOTS[st.shot];
    if (st.t >= shot.to && !shot.cardFor && (!shot.slow || st.dead[shot.slow.a.id] || st.t > shot.to + 1.5)) {
      st.shot = Math.min(SHOTS.length - 1, st.shot + 1);
      if (SHOTS[st.shot].flash && !reduced.matches) { st.flashT = 0; st.flashLen = SHOTS[st.shot].flash; }
    }
  }
  // A shot's camera. In the freeze before a stranger's death the camera stays where the shot put it and the lens goes in
  // on their face: it turns to their eyes and zooms until head and shoulders fill the frame (rules 3 and 10). A shot
  // may also give roll, in degrees: the frame knocked over on a burst.
  const freezeEye = new THREE.Vector3(), freezeLook = new THREE.Vector3(), freezeAt = new THREE.Vector3();
  const fcF = new THREE.Vector3(), fcD = new THREE.Vector3(), fcS = new THREE.Vector3(), fcDir = new THREE.Vector3();
  const across = (h, d) => THREE.MathUtils.radToDeg(2 * Math.atan(h / 2 / Math.max(0.3, d)));   // the fov that shows h metres at d
  // The shot's camera cannot see their face (it is behind them, or a wall is in the way): the freeze cuts round to the
  // front of their face, a little to one side, where the room has space (the physics' ray). null: the shot sees it.
  function faceCam(a, from) {
    const eye = eyePoint(a.root, a.id);
    a.root.getWorldDirection(fcF); fcF.y = 0; fcF.normalize();
    fcD.copy(eye).sub(from); const far = fcD.length(); fcD.y = 0; fcD.normalize();
    let blocked = false;
    try { const hit = play.physics.ray(from, fcDir.copy(eye).sub(from).normalize(), far); blocked = hit != null && hit < far - 0.25; } catch { /* no physics to ask */ }
    if (fcF.dot(fcD) < 0.25 && !blocked) return null;
    fcS.set(-fcF.z, 0, fcF.x);
    for (const side of [0.45, -0.45, 0]) {
      fcDir.copy(fcF).addScaledVector(fcS, side).normalize();
      let d = 1.35;
      try { const hit = play.physics.ray(eye, fcDir, d + 0.3); if (hit != null) d = Math.min(d, hit - 0.3); } catch { /* no physics */ }
      if (d >= 0.7) return { pos: eye.clone().addScaledVector(fcDir, d).add(new THREE.Vector3(0, 0.03, 0)).toArray(), wide: across(0.9, d), tight: across(0.6, d) };
    }
    return null;
  }
  function aim() {
    const c = SHOTS[st.shot].cam(st.t);
    let pos = c.pos, look = c.look, fv = c.fov;
    if (st.slowing && !reduced.matches) {
      const k = ease(clamp01((st.slowReal - FREEZE_AT) / (FREEZE_SNAP + FREEZE_HOLD)));
      freezeEye.copy(eyePoint(st.slowing.a.root, st.slowing.a.id));
      // the snap: if this shot cannot see their face, cut round to it as time all but stops
      if (st.freezeCam === undefined && st.slowReal >= FREEZE_AT) st.freezeCam = faceCam(st.slowing.a, freezeAt.fromArray(c.pos));
      if (st.freezeCam) { pos = st.freezeCam.pos; look = freezeEye.toArray(); fv = st.freezeCam.wide + (st.freezeCam.tight - st.freezeCam.wide) * k; }
      else {
        look = freezeLook.fromArray(c.look).lerp(freezeEye, k).toArray();
        const tight = across(0.6, freezeEye.distanceTo(freezeAt.fromArray(c.pos)));   // 60 cm of them, top to bottom: head and shoulders
        fv = c.fov + (Math.min(c.fov, tight) - c.fov) * k;
      }
    }
    play.cinema = { pos, look };
    if (camera.fov !== fv) { camera.fov = fv; camera.updateProjectionMatrix(); }
    st.roll = st.slowing && st.freezeCam ? 0 : c.roll || 0;
  }
  function skip() { if (st.phase !== 'premo') return; card.hide(); st.cardOn = false; st.slowing = null; st.whiteT = null; st.flashT = null; st.wake = null; if (post && post.warp) post.warp.off(); st.timeScale = 1; white.style.opacity = '0'; enter('title'); }
  // The way out of the vision: it was the lead's. The last frame of it is pulled straight back into their eyes with a
  // radial motion blur and a glitch (src/engine/post.js warp; nothing turns), while the camera flies back out of those
  // eyes to their face: alive, at the crack, everyone still walking. Then the title.
  const WAKE = 1.1, wakeFrom = new THREE.Vector3(), wakeTo = new THREE.Vector3(), wakeEye = new THREE.Vector3(), wakeV = new THREE.Vector3();
  function wake() {
    post.warp.hold();
    resetWorld(); place(false); st.t = 0; pose(0);
    player.locked = partner.locked = true;
    react(player, 'gasp', { voice: false });   // they come out of it with a start
    st.wake = 0; stepWake(0);
  }
  function stepWake(dt) {
    st.wake += dt;
    const u = clamp01(st.wake / WAKE), m = 1 - (1 - u) * (1 - u);
    wakeEye.copy(eyePoint(player.root, player.id));
    const f = player.facing, fx = Math.sin(f), fz = Math.cos(f);
    wakeFrom.set(wakeEye.x + fx * 0.1, wakeEye.y, wakeEye.z + fz * 0.1);
    wakeTo.set(wakeEye.x + fx * 0.85 - fz * 0.12, wakeEye.y + 0.02, wakeEye.z + fz * 0.85 + fx * 0.12);
    wakeV.lerpVectors(wakeFrom, wakeTo, m);
    play.cinema = { pos: wakeV.toArray(), look: [wakeEye.x, wakeEye.y - 0.03 * m, wakeEye.z] };
    camera.position.copy(wakeV); camera.lookAt(wakeEye.x, wakeEye.y - 0.03 * m, wakeEye.z);
    const fv = (2 * Math.atan(Math.tan(Math.atan(18 / 35)) / (16 / 9)) * 180) / Math.PI;   // a 35 mm lens
    if (camera.fov !== fv) { camera.fov = fv; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(); wakeV.copy(wakeEye).project(camera);
    post.warp.set(u, wakeV.x * 0.5 + 0.5, wakeV.y * 0.5 + 0.5, reduced.matches ? 0 : 1, st.wake);
    if (u >= 1) { st.wake = null; post.warp.off(); react(player, 'calm', { seconds: 1.2 }); enter('title'); }
  }


  // What is still to do once you are off the glass, said as one line (owner, 13 Dec: after everyone was off, nothing said
  // what was left, and a lead left on the glass died for it). null: nothing, or not yet.
  function stillToDo() {
    if (onGlass(player.pos.x) && !st.through[player.id]) {
      // you, last: everyone you had to get off is off
      return everyoneOff() ? TEXT.allOff : null;
    }
    // off the glass yourself, with nobody behind you: who is still out on it
    const left = escort.people.filter((q) => !escort.safe(q) && !st.dead[q.a.id]);
    if (left.length) {
      if (left.some((q) => q.mode === 'follow' && q.leader === player)) return null;
      const names = left.map((q) => (q.a === kid ? 'the boy' : q.name));
      return TEXT.left(names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0]);
    }
    if (!offGlass(partner)) return together() ? TEXT.partnerOn : TEXT.partnerComing;
    return null;
  }
  function doorGuide() {
    if (st.through[player.id] && !st.west[player.id]) return st.through[partner.id] || st.dead[partner.id] ? null : TEXT.wait;
    if (player.pos.x < x0) return TEXT.theyOpen;   // you are in the west: the door is your partner's
    if (st.jammed || st.doorK > 0.6) return TEXT.goIn;
    if (inReach(player)) return TEXT.holdNow;
    return TEXT.openDoor;
  }
  // one instruction at a time
  function guide() {
    const t = st.t;
    if (st.through[player.id] && !st.west[player.id]) return offGlass(partner) ? stillToDo() : TEXT.wait;
    if (offGlass(player)) return stillToDo();   // on a landing you are safe: what matters now is who is still on the glass
    if (st.jammed || (st.doorK > 0.6 && st.hold !== player.id)) return TEXT.go;
    if (together() && coop.remote?.paused && !st.through[partner.id]) return TEXT.theyPaused;
    if (st.sent) return TEXT.near;
    if (inReach(player)) return t >= T.holdFrom ? TEXT.holdNow : TEXT.holdWait;
    if (together()) return st.hold === partner.id || inReach(partner) ? TEXT.coopTheyHold : TEXT.coopSplit;
    return TEXT.send;
  }

  function frame(dt, time) {
    coopSend(); coopHold();
    realTime(dt);
    story.frame(dt);
    hud.tick(dt, tmp);
    layDead();
    lookDown();
    turnToNoise();
    // the crack's light: steady, and a flare that dies away in half a second each time it has run on
    glint = Math.max(0, glint - dt / 0.5);
    for (const m of crackMats) m.emissiveIntensity = CRACK_LIT * (1 + 1.4 * glint * glint);
    lockLight();
    fill.intensity = st.phase === 'off' ? 0 : st.phase === 'premo' ? 2.2 : 1.2;
    fill.position.copy(camera.position).y += 0.35;
    key.intensity = st.phase === 'premo' ? 8 : 0;
    if (play.cinema && key.intensity) {
      keyLook.fromArray(play.cinema.look); key.target.position.copy(keyLook).y -= 0.2;
      keySide.subVectors(keyLook, camera.position); const dist = keySide.length();
      key.position.copy(keyLook).addScaledVector(keySide, -Math.max(1.8, 0.67 * dist) / dist);   // never nearer a face than 1.8 m: no hot spots
      keySide.set(-keySide.z, 0, keySide.x).normalize().multiplyScalar(0.9);   // off to the camera's left
      key.position.add(keySide).y += 0.5;
    }
    if (st.phase === 'live' && !st.doom && !st.rewind) {
      const g = guide();
      if (g !== st.said) { st.said = g; hud.tip(g || '', g ? 1e9 : 0.01); if (g) sound.play('send'); }
    }
    // on the cracked glass: what is still to do once you have people off (and, on two laptops, that your partner has
    // their menu up). Not while the keys are being taught: that is its own one line.
    if (st.phase === 'before' && !st.rewind) {
      const g = together() && coop.remote?.paused ? TEXT.theyPaused : controls.on ? null : stillToDo();
      if (g !== st.said) { st.said = g; if (g) { hud.tip(g, 1e9); sound.play('send'); } else hud.tip('', 0.01); }
    }
    // the wall clock: 11:10:52 when you are back at the crack, on through the time on the glass and the night itself
    const wall = (sec) => hud.clock(`11:${String(10 + Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec) % 60).padStart(2, '0')} PM`);
    if (st.phase === 'before') wall(52 + BEFORE - Math.max(0, st.before));
    if (st.phase === 'live' && !st.doom && !st.rewind) wall(52 + BEFORE + Math.max(0, st.t - HELD));
    if (st.phase !== 'before' && st.phase !== 'live' && st.phase !== 'door') prompts.hide();
    if (st.phase === 'premo' || st.phase === 'live' || st.phase === 'won') {
      const a = reduced.matches ? 0 : shake(st.t);
      if (a > 0) { camera.position.x += Math.sin(time * 71) * a; camera.position.y += Math.cos(time * 83) * a * 0.7; camera.rotation.z += Math.sin(time * 47) * a * 0.15; }
    }
    if (st.phase === 'premo' && st.roll && st.wake == null && !reduced.matches) camera.rotateZ(THREE.MathUtils.degToRad(st.roll));   // a burst's knocked frame (aim)
    if (st.phase === 'won' || st.phase === 'done') {   // the span goes, and nobody can miss it
      play.cinema = fallCam();
      if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
    }
    if (st.phase === 'door') {   // the one instruction: open the door, then through it
      const g = doorGuide();
      if (g !== st.said) { st.said = g; hud.tip(g || '', g ? 1e9 : 0.01); if (g) sound.play('send'); }
    }
  }

  const level = {
    st, T, hud, card, beat, pose, fall, player, partner, four, strangers, hazards, send, order, orders, kill, story, kitchenPage, escort, prompts, kid, HELD, BEFORE, get coop() { return coop; },
    onGlass, offGlass, OFF, PARTNER_OFF,
    boy: { dribble, drib, doorCross, get hit() { return HIT; } },   // the boy's opening, for the checks
    // after the escape, Enter goes on to the kitchen: in co-op the host takes both laptops there
    next() { if (together() && !coop.host) return; if (together()) coop.room.send('next'); setTimeout(() => location.assign(kitchenPage()), together() ? 250 : 0); },
    get timeScale() { return st.timeScale; },
    start() {
      let lead = player.id;
      try { lead = JSON.parse(localStorage.getItem('bat.lead') || 'null') || lead; } catch { /* keep */ }
      const given = new URLSearchParams(location.search).get('lead');   // co-op: the lead the room gave this laptop
      if (coop && ['sam', 'tanu'].includes(given)) lead = given;
      if (lead !== player.id && lead === partner.id) { player.swapLook(partner); const id = player.id; player.id = partner.id; partner.id = id; }
      for (const a of [player, partner, ...crowd]) a.root.visible = true;
      sound.unlock(); sound.bed('rain', true); sound.bed('hum', true); music.play('skywalk');   // the whole level is the span coming down: no tune, only its drone
      st.paused = false; play.frozen = false; hud.show(true); story.start();
      enter(new URLSearchParams(location.search).has('live') ? (together() ? 'wait' : 'live') : 'premo');
    },
    // co-op: the night is shared, so pausing only takes your hands off; your partner plays on and sees a note.
    // Losing focus (auto) never pauses a co-op night: two windows on one machine would keep pausing each other.
    pause(on, auto) {
      if (together()) {
        if (auto || st.phase === 'off' || !!st.menu === on) return;
        st.menu = on; play.input.enabled = !on; play.input.release(); hud.card(on ? TEXT.paused : null, on ? TEXT.coopPausedSmall : '');
        return;
      }
      if (st.phase === 'off' || st.paused === on) return; st.paused = on; play.frozen = on; music.duck('pause', on); hud.card(on ? TEXT.paused : null, on ? TEXT.pausedSmall : ''); },
    restart() { st.paused = false; st.menu = false; play.input.enabled = true; play.frozen = false; hud.card(null); enter('before'); },
    step, frame, skip,
    skipTo(phase, t = 0) { enter(phase); st.t = t; pose(t); },
    // test hook, like play.push: the crowd where they are at chain time t, animated by one frame (frame-by-frame checks)
    debugPeople(t, dt = 1 / 30) {
      st.t = t;
      for (const a of crowd) a.root.visible = true;
      stepCrowd(dt, t, true); for (const a of crowd) a.update(dt); layDead(); lookDown();
    },
    // swap the opening's camera work: pass a function (kit) => shots, the same shape as skywalk1-shots.js makes
    // a shot is { from?, to, cam(t), slow?, cardFor?, speed? }: speed (say 0.4) runs the chain clock that much slower
    // for the shot, ramped in and out, so a small cause can be seen. The film may start as early as the boy's dribble does (kit.boy.from).
    setShots(make) { SHOTS = make(shotKit); st.shot = Math.min(st.shot, SHOTS.length - 1); },
    shots: () => SHOTS,
  };
  hud.show(false);
  for (const a of [player, partner, ...crowd]) a.root.visible = false;
  pose(-0.6);
  play.hooks.push(step);
  return level;
}
