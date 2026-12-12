import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from '../missions/hud.js';
import { sound } from '../engine/sound.js';
import { makeDeathCard, portraitOf } from '../ui/deathcard.js';
import { failure } from '../story/failure.js';
import { waitUnpaused } from '../story/wait.js';
import { handOff } from '../story/handoff.js';
import { letterbox } from '../story/letterbox.js';
import { HairSway } from '../engine/hairsway.js';
import { makeShots } from './skywalk1-shots.js';
import { captions } from '../story/captions.js';
import { deathTrack } from '../story/death.js';
import { narrate } from '../story/narrate.js';
import { coins } from '../story/coins.js';
import { makeTalk } from '../story/talk.js';
import '../story/story.css';
import { makeWeigh } from './weigh.js';
import { makeMarks } from '../engine/interact-mark.js';

// Level 1, the glass skywalk, 24 floors up. Design: docs/superpowers/specs (draft 5), section "Level 1".
// The collapse is one continuous chain. Every moving thing is posed from the chain clock alone (pose(t)), with each
// piece following a falling-body or hinged-rod curve worked out once at load. So the chain runs the same on every
// machine, can be slowed for the cut-aways and wound back for the restart, and a death can be seen coming:
// a hazard is checked at t + LEAD, so the slow motion starts before contact and the card cuts in just before it.
export const T = {
  crack: 0.4, bolt: 2.2, react: 2.5, strip: 2.6, stripLet: 2.78, power: 3.0, brace: 3.4,
  rail: 4.8, railEnd: 5.4, rib: 6.2, bearing: 7.4, partner: 8.4, you: 9.0, end: 9.8,
};
const LEAD = 0.2;               // chain seconds between a death being certain and the contact
const SLOW = 0.12, RAMP = 0.25, HOLD = 0.5;   // design doc 5.1: ramp to 0.12 speed over 0.25 s, hold half a second
const G = 9.81;
const TEXT = {
  card1: '11:10:51 PM. The skywalk.', card2: 'It has not happened yet. Get off the glass.',
  wedgeGet: 'When the power cuts, the east door slides shut. Pick up the rubber wedge on the floor by it: press E.',
  wedgeCarry: 'Carry the wedge into the doorway and press E to jam it in the door track.',
  wedgeSet: 'Press E here to jam the wedge in the door track.',
  wedged: 'The wedge is in. The door cannot shut. Get off the glass.',
  run: 'Run for the east door before the power cuts.', shut: 'The door has slid shut.',
  go: 'Through the door. Now.', wait: 'Wait for your partner.',
  win: 'You made it off the glass.', winSmall: 'The kitchen opens in a moment. Enter goes now. R plays it again. M for the menu.',
  paused: 'Paused', pausedSmall: 'Click to carry on. R starts again. M for the menu.',
  dead: { strip: 'The light strip came down.', brace: 'The cross brace came in.', rail: 'The handrail tore loose.', door: 'The door slid shut.', rib: 'The roof rib came down.', span: 'The span went.' },
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span01 = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const V = (a) => new THREE.Vector3().fromArray(a);
// how long a shot's caption needs on screen to be read (real seconds)
const readFor = (s) => (s && s.caption ? 1.3 + s.caption.length * 0.05 : 0.6);

// A rod of length L hinged at one end, let go at angle a0 from upright (or, with fromLevel, a0 down from level):
// theta'' = (3g / 2L) * sin(theta), starting at angular speed w0 (the kick of whatever let it go). Integrated once, read back as a table.
function hingedRod(L, a0, until, stop = Math.PI / 2, w0 = 0, fromLevel = false) {
  const dt = 1 / 600, k = (3 * G) / (2 * L), out = [a0];
  let a = a0, w = w0;
  for (let t = dt; t <= until; t += dt) { w += k * (fromLevel ? Math.cos(a) : Math.sin(a)) * dt; a = Math.min(stop, a + w * dt); out.push(a); }
  return (tau) => (tau <= 0 ? a0 : out[Math.min(out.length - 1, Math.floor(tau / dt))]);
}

export async function makeSkywalkLevel({ room, play, scene, camera, renderer }) {
  const d = room.data, hud = makeHud(camera), card = makeDeathCard(), talk = makeTalk(camera);
  talk.show(false);
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const st = { phase: 'off', t: 0, paused: false, calm: false, log: [], dead: {}, doom: null, wedge: 'floor', wedged: false,
    doorK: 1, through: {}, said: null, slow: 1, timeScale: 1, shot: null, winT: 0, shotReal: 0, lastShot: -1 };
  const reduced = { get matches() { return media.matches || st.calm; } };
  const say = (e) => st.log.push([+st.t.toFixed(3), st.phase, e]);
  const x0 = d.span.x0, x1 = d.span.x1, doorX = d.door.x;
  const span = room.span, parts = room.parts;

  // ------------------------------------------------------------ the pieces, each on its own pivot
  span.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const pivotFor = (obj, at) => {   // a pivot inside the span at a world point; the piece hangs from it
    const p = new THREE.Group(); p.position.copy(span.worldToLocal(at.clone())); span.add(p); span.updateMatrixWorld(true);
    p.attach(obj); return p;
  };
  // light strip: hangs from its east hanger, swings down, then that hanger rips too
  const stripL = d.strip.p1[0] - d.strip.p0[0];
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
  const railFront = (t) => x0 + (x1 - x0) * span01(t, T.rail, T.railEnd);
  // the crack runs from the bolt along the floor glass: shown up to a moving plane
  const crackEnd = d.crack[d.crack.length - 1][0];
  const crackPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), x0);
  renderer.localClippingEnabled = true;
  // the pack's red glow in the crack, held under the lamps' brightness so it reads as light in the glass, not a mark on screen
  for (const n of ['sw_crack', 'sw_crack_edge']) parts[n]?.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.clippingPlanes = [crackPlane]; m.material.emissiveIntensity = Math.min(m.material.emissiveIntensity ?? 1, 1) * 0.35; } });
  const pebbleRest = parts.sw_pebble ? parts.sw_pebble.position.clone() : null;

  // motion curves, once
  const stripSwing = hingedRod(stripL, 0.0, 1.2, Math.PI / 2, 0, true);           // from level, about the east hanger
  const braceFall = hingedRod(brace.h, 0.04, 2.0, Math.acos(Math.min(1, 1.6 / brace.h)), 1.1);   // sheared at the top, kicked in   // comes to rest across the tube
  const ribFall = hingedRod(rib.h, 0.04, 2.0, Math.acos(Math.min(1, 1.6 / rib.h)), 1.1);
  const spanFall = hingedRod(x1 - x0, 0.0055, 4.0, 1.35, 0.3);   // the bearing lets go with a lurch                    // about the east bearing, west end first
  // the strip: swings down about its east hanger, that hanger rips while it swings, it falls turning, the low end
  // lands, and the high end comes down after it until the strip lies on the walkway
  const pv = d.span.pivot, yP = d.strip.p1[1], xP = d.strip.p1[0];
  const sw1 = stripSwing(T.stripLet - T.strip), swW = (stripSwing(T.stripLet - T.strip + 0.01) - sw1) / 0.01;
  const freeFall = (tau) => ({ a: Math.min(Math.PI / 2, sw1 + swW * tau), y: yP - 0.5 * G * tau * tau });
  let landT = 1;
  for (let tau = 0; tau < 2; tau += 0.001) { const f = freeFall(tau); if (f.y - stripL * Math.sin(f.a) < 0.03) { landT = tau; break; } }
  const land = freeFall(landT), lowX = xP - stripL * Math.cos(land.a);
  const stripAt = (t) => {   // where the east hanger end is (x, y) and the strip's angle down from level
    if (t < T.strip) return { x: xP, y: yP, a: 0 };
    if (t < T.stripLet) return { x: xP, y: yP, a: stripSwing(t - T.strip) };
    const tau = t - T.stripLet;
    if (tau < landT) { const f = freeFall(tau); return { x: xP, y: f.y, a: f.a }; }
    const s2 = tau - landT, y = Math.max(0.04, land.y - G * landT * s2 - 0.5 * G * s2 * s2);
    const a = Math.asin(clamp01((y - 0.03) / stripL));
    return { x: lowX + stripL * Math.cos(a), y, a };
  };
  const stripRest = stripAt(T.stripLet + landT + 2);
  const spanAngle = (t) => (t < T.bolt ? 0 : t < T.bearing ? 0.05 / (x1 - x0) : spanFall(t - T.bearing));

  // ------------------------------------------------------------ people
  const player = play.player;
  const mk = async (id, x, z, tint = null, look = id) => {
    const a = new Actor(id, play.physics, x, z);
    const p = await loadPerson(look, tint); a.setModel(p.model, p.clips, p.height); a.id = id; a.ghost = true;
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', 3.9, 0.4); partner.ghost = false;
  const start = { player: [4.0, -0.35], partner: [3.85, 0.45] };
  // where the night catches the leads: out by the bolt pane, eleven metres from the east door. Running alone, nobody
  // reaches the door before it slides shut; with the wedge in, there is time
  const liveStart = { player: [-4.2, -0.3], partner: [-4.35, 0.4] };
  // the four from the lobby step onto the glass at the west end, then run back the way they came. They get out.
  const four = [
    { a: await mk('grace', -6.2, -0.5), x: -6.2, z: -0.5, delay: 0.0 },
    { a: await mk('joel', -6.6, 0.4), x: -6.6, z: 0.4, delay: 0.15 },
    { a: await mk('frank', -7.0, -0.1), x: -7.0, z: -0.1, delay: 0.35 },
    { a: await mk('claire', -6.0, 0.6), x: -6.0, z: 0.6, delay: 0.25 },
  ];
  // the strangers on the span: each is where one link of the chain lands. They stand in on the temporary body,
  // recoloured, until the four stranger models arrive.
  const strangers = [
    { a: await mk('stranger_strip', 0, 0, 0x9c8f86, 'temp'), x: -4.0, z: -1.02, v: 0.26, hit: 'strip' },
    { a: await mk('stranger_brace', 0, 0, 0x7f8a95, 'temp'), x: -2.75, z: 0.62, v: 0.25, hit: 'brace' },
    { a: await mk('stranger_rail', 0, 0, 0xa0927e, 'temp'), x: 0.3, z: 0.86, v: 0.3, hit: 'rail' },
    { a: await mk('stranger_rib', 0, 0, 0x8c9a9c, 'temp'), x: 1.7, z: -0.7, v: 0.28, hit: 'rib' },
  ];
  const crowd = [...four.map((f) => f.a), ...strangers.map((s) => s.a)];
  // before the pebble falls: weight on the glass (weigh.js)
  // the pebble up in the roof seam: looked at (within about eleven degrees), E lets it fall
  const pebbleAt = new THREE.Vector3(), lookDir = new THREE.Vector3();
  const pebbleAimed = () => {
    if (!parts.sw_pebble) return false;
    parts.sw_pebble.getWorldPosition(pebbleAt); camera.getWorldDirection(lookDir);
    return pebbleAt.sub(camera.position).normalize().dot(lookDir) > Math.cos(0.2);
  };
  // the badge a mouse click landed on, when that thing is out of E's reach (in reach, the click is simply E)
  const clicked = (input) => { const id = input.hit('Mouse') ? marks.aimed(input.aim) : null; return id && !marks.isLit(id) ? id : null; };
  const weigh = makeWeigh({ scene, d, hud, talk, player, partner, strangers, play, pebbleAimed, canDrop: () => st.wedged, clicked });
  // long hair swings after the body has been posed (the avatar thread's hair bones; inert on a model without them)
  const sways = [player, partner, ...crowd].map((a) => [a, new HairSway(a.look.model)]);
  // ------------------------------------------------------------ E badges over everything you can use
  const marks = makeMarks(scene, camera);
  const weighing = () => st.phase === 'weigh' && weigh.active && !weigh.ended;
  // a stranger's badge shows from a click's distance (FAR) and lights at E's; while someone follows you only that one answers.
  // The pebble has to be looked at, by the key and by a click alike (far: never): letting it fall starts the night.
  const FAR = 3.4;
  for (const s of strangers) marks.add('w-' + s.a.id, { at: () => s.a.pos, lift: 2.1, range: FAR, when: weighing, near: () => weigh.following === s.a || (!weigh.following && weigh.nearest() === s.a), far: () => !weigh.following });
  if (parts.sw_pebble) marks.add('pebble', { at: parts.sw_pebble, lift: -0.16, when: () => weighing() && !weigh.following, near: pebbleAimed, far: () => false, range: 2.6, size: 0.15 });
  const portraits = new Map();
  const portrait = (a) => { if (!portraits.has(a)) portraits.set(a, portraitOf(renderer, a.look)); return portraits.get(a); };

  // where the four are at chain time t: a slow walk east onto the glass, then back west and through the lobby door
  function fourAt(f, t, out) {
    const turn = T.bolt + 0.3 + f.delay, walkTo = Math.max(-9.2, f.x + 0.42 * Math.min(t, turn));
    if (t < turn) return out.set(walkTo, 0, f.z);
    const run = (t - turn) * 3.0, back = walkTo - run;
    return out.set(Math.max(back, -9.5), 0, f.z * (back < -6.4 ? 0.4 : 1));
  }
  // a stranger walks east until the bolt goes, then stands looking back at the noise
  const strangerAt = (s, t, out) => out.set(s.x + s.v * Math.min(t, T.bolt), 0, s.z);

  // ------------------------------------------------------------ hazards: does this piece reach someone standing at (x, z) at time t?
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const HEAD = 1.7, R = 0.28;
  const hazards = {
    strip(x, z, t) {
      if (t < T.strip || z > -0.62) return false;
      const s = stripAt(t), low = s.y - stripL * Math.sin(s.a), reachX = s.x - stripL * Math.cos(s.a);
      return low < HEAD && s.y > 0.3 && x > reachX - R && x < s.x + R;
    },
    brace: (x, z, t) => braceHits(brace, braceFall, T.brace, x, z, t),
    rib: (x, z, t) => braceHits(rib, ribFall, T.rib, x, z, t),
    rail: (x, z, t) => t >= T.rail && x > x0 && x < x1 && z > -0.25 && x < railFront(t) + R,
    door: (x, z, t, a) => !!a && !st.through[a.id] && (t >= T.railEnd + LEAD + 0.05 || (t >= T.railEnd && !(st.doorK > 0.7 && x > doorX - 1.0 && Math.abs(z) < 0.7))),
  };
  function braceHits(b, fall, t0, x, z, t) {
    if (t < t0 || x < b.x[0] - R || x > b.x[1] + R) return false;
    const ang = fall(t - t0), across = b.south ? b.z - z : z - b.z;   // how far in from its wall
    if (across < 0 || across > b.h * Math.sin(ang) + R) return false;
    return across / Math.max(Math.tan(ang), 1e-3) < HEAD;   // the brace's height above this point is under a head
  }

  // ------------------------------------------------------------ pose: every moving thing at chain time t
  const lamps = Object.entries(room.lights).filter(([n]) => n.startsWith('lamp_')).map(([, l]) => [l, l.intensity]);
  const doorLeaves = [[parts.door_n, -1], [parts.door_s, 1]].filter(([p]) => p).map(([p, s]) => [p, p.position.clone(), s]);
  const fallen = { strip: null, brace: null, rib: null };
  function pose(t) {
    // pebble: drops from the roof seam, pings on the glass, skitters a hand's width
    if (parts.sw_pebble && pebbleRest) {
      const p = parts.sw_pebble.position.copy(pebbleRest);
      if (t < 0) p.y += Math.min(0.9, 0.5 * G * t * t); else { const k = Math.min(t, 0.5); p.y += Math.abs(Math.sin(k * 14)) * 0.03 * Math.exp(-k * 8); p.x += 0.09 * (1 - Math.exp(-t * 5)); }
    }
    // crack: a hairline from the bolt, then running
    const kc = ease(span01(t, T.crack, T.bolt));
    crackPlane.constant = d.bolt[0] + (crackEnd - d.bolt[0]) * kc + (kc > 0 ? 0.02 : -0.05);
    // the span: drops five centimetres at the bolt, then goes about the east bearing
    span.rotation.z = spanAngle(t);
    // strip
    const s = stripAt(t);
    stripPivot.position.set(s.x - pv[0], s.y - pv[1], d.strip.p1[2] - pv[2]);
    stripPivot.rotation.z = s.a;
    // the two braces
    for (const [b, fall, t0] of [[brace, braceFall, T.brace], [rib, ribFall, T.rib]]) b.piv.rotation.x = (b.south ? -1 : 1) * (t < t0 ? 0 : fall(t - t0));
    // the handrail tears free run by run, whips in across the tube and hangs there
    for (const r of rails) {
      const go = T.rail + (T.railEnd - T.rail) * ((r.xa - x0) / (x1 - x0)), tau = t - go;
      // torn from its west post, it swings in about the east one like a gate thrown open, overshoots and hangs
      const k = tau <= 0 ? 0 : 1.45 - 1.45 * Math.exp(-tau * 5) * Math.cos(tau * 11);
      r.piv.rotation.set(0, -k, tau > 0 ? -0.35 * (1 - Math.exp(-tau * 3)) : 0);
    }
    // power: a dip at the bolt, a stutter as the strip goes, then dark at three seconds
    let p = 1;
    if (t > T.bolt && t < T.bolt + 0.25) p = 0.4 + 0.6 * Math.abs(Math.sin((t - T.bolt) * 31));
    if (t > T.strip && t < T.power) p = 0.25 + 0.75 * (Math.sin(t * 57) > 0.1 ? 1 : 0.15);
    if (t >= T.power) p = 0;
    for (const [l, i0] of lamps) l.intensity = i0 * p;
    for (const m of room.lampGlow) m.material.emissiveIntensity = m.userData.glow * p;
    const lit = 0.3 + 0.7 * p;   // what is left without the lamps: the city through the glass
    for (const [mat, e, c] of room.spanBaked) { if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = e * lit; if (c && mat.isMeshBasicMaterial) mat.color.copy(c).multiplyScalar(lit); }
    // the door
    // open until the power cuts, then shut in 0.7 s; with the wedge in, the leaves stop on it
    const shutK = 1 - span01(t, T.power, T.power + 0.7);
    st.doorK = st.wedged ? Math.max(0.85, shutK) : shutK;
    if (st.wedged && shutK < 0.85 && !st.wedgeBang && st.phase !== 'premo') { st.wedgeBang = true; sound.play('bang'); }
    if (shutK >= 1) st.wedgeBang = false;
    for (const [leaf, rest, side] of doorLeaves) leaf.position.set(rest.x, rest.y, rest.z + side * 0.88 * ease(st.doorK));
    // fallen pieces become things to walk round
    block('strip', t > T.stripLet + landT, [(lowX + stripRest.x) / 2, 0.1, -1.05]);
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
  // what breaks, when: the glass, the bolt, the strip arcing then landing, the brace and the rib letting go, the rail tearing, the span
  const CUES = [[0.0, 'drop'], [T.crack, 'glass_crack'], [T.bolt, 'bolt_shear'], [T.strip, 'arc_1'], [T.stripLet, 'peg_snap'], [T.stripLet + landT, 'strip_land'], [T.power, 'surge'], [T.brace, 'peg_snap'], [T.brace + 0.5, 'brace_hit'], [T.rail, 'metal_tear'], [T.rib, 'peg_snap'], [T.rib + 0.5, 'rib_hit'], [T.bearing, 'groan'], [T.bearing + 0.6, 'collapse']];
  // Death's whispers over the opening (src/story/death.js), each said at the moment the film gives it room
  const deathSays = deathTrack([[-99, 'Ten past eleven. I am already here.'], [-2.4, 'One pebble. That is all I ever need.'], [T.rail - 0.6, 'No one leaves.'], [T.partner - 0.3, 'Your partner first.'], [T.you, 'Then you.']]);
  function cues(t0, t1) {
    for (const [at, name] of CUES) if (t0 < at && t1 >= at) sound.play(name);
  }
  // the camera shakes with what the span takes, measured from where the camera is
  function shake(t) {
    let a = 0;
    const hit = (at, size, fade) => { if (t >= at) a += size * Math.exp(-(t - at) / fade); };
    hit(T.bolt, 0.05, 0.35); hit(T.stripLet + landT, 0.012, 0.2); hit(T.brace + 0.5, 0.025, 0.3); hit(T.rib + 0.5, 0.02, 0.3);
    if (t > T.rail && t < T.railEnd + 0.2) a += 0.008;
    if (t > T.bearing) a += Math.min(0.05, (t - T.bearing) * 0.03);
    return a;
  }

  // ------------------------------------------------------------ the door and the wedge
  // The east door stands open. When the power cuts it slides shut, and with it the only way off the glass. A rubber
  // door wedge lies on the floor by the door: E picks it up (it rides in your hand), E in the doorway jams it in the
  // track, and the leaves close only onto the wedge. One object, one action, and you can see why it works.
  const wedgeHome = new THREE.Vector3(doorX - 0.6, 0.0, -0.82);
  const wedgeShape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.17, 0.055)]);
  const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: 0.075, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
  wedgeGeo.translate(-0.085, 0, -0.0375);
  const wedge = new THREE.Mesh(wedgeGeo, new THREE.MeshStandardMaterial({ color: 0xd2561e, roughness: 0.72, metalness: 0, envMapIntensity: 0.6 }));
  wedge.name = 'door_wedge'; wedge.castShadow = true; scene.add(wedge);
  const doorwayAt = new THREE.Vector3(doorX, 0, 0);
  function wedgeReset() { st.wedge = 'floor'; st.wedged = false; st.wedgeBang = false; wedge.position.copy(wedgeHome); wedge.rotation.set(0, 0.5, 0); }
  const nearWedge = () => st.wedge === 'floor' && Math.hypot(player.pos.x - wedge.position.x, player.pos.z - wedge.position.z) < 1.1;
  const inDoorway = () => Math.abs(player.pos.x - (doorX - 0.3)) < 0.9 && Math.abs(player.pos.z) < 0.95;
  // E on the wedge or in the doorway, or a click on either badge from a few steps away; true when this press was
  // used here (the weigh step then does not see it)
  function wedgeKey(input) {
    if (!input.hit('KeyE') || player.locked) return false;
    const far = clicked(input);
    if (far && far !== 'wedge' && far !== 'doorway') return false;   // the click is on someone else's badge
    if (st.wedge === 'floor' && (nearWedge() || far === 'wedge')) {
      if (far) player.face(wedge.position.x, wedge.position.z, 1);
      st.wedge = 'held'; say('wedge up'); sound.play('box'); player.play('reach', { once: true });
    } else if (st.wedge === 'held' && st.doorK > 0.5 && (inDoorway() || far === 'doorway')) {
      if (far) player.face(doorwayAt.x, doorwayAt.z, 1);
      st.wedge = 'set'; st.wedged = true; say('wedge in'); sound.play('locked'); player.play('reach', { once: true });
      const side = player.pos.z < 0 ? -1 : 1;
      wedge.position.set(doorX - 0.02, 0.0, side * 0.8); wedge.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    } else return false;
    input.pressed?.delete?.('KeyE');
    return true;
  }
  // carried: it rides in the hand, a little in front
  function carryWedge(dt) {
    if (st.wedge !== 'held') return;
    const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    tmp.set(player.pos.x + fx * 0.32 + fz * 0.18, 0.92, player.pos.z + fz * 0.32 - fx * 0.18);
    wedge.position.lerp(tmp, Math.min(1, dt * 14)); wedge.rotation.set(0.3, player.facing, 0);
  }
  marks.add('wedge', { at: wedge, lift: 0.22, range: 3.0, when: () => (st.phase === 'weigh' || st.phase === 'live') && st.wedge === 'floor' && !st.doom, near: nearWedge, size: 0.15 });
  marks.add('doorway', { at: doorwayAt, lift: 1.35, range: 3.0, when: () => (st.phase === 'weigh' || st.phase === 'live') && st.wedge === 'held' && st.doorK > 0.5 && !st.doom, near: inDoorway });
  wedgeReset();
  const errand = { to: null, through: false };
  // the partner runs for the door while it is open, and keeps trying it if it has shut
  function stepPartner(dt) {
    if (st.dead[partner.id] || st.through[partner.id]) return;
    if (st.doorK > 0.7 && !errand.through) { errand.to = [doorX + 0.2, 0.0]; errand.through = true; }
    if (!errand.to) { partner.walk(0, 0, dt); return; }
    const dx = errand.to[0] - partner.pos.x, dz = errand.to[1] - partner.pos.z, dd = Math.hypot(dx, dz);
    if (dd < 0.08) { partner.walk(0, 0, dt); return; }
    partner.walk(dx / dd, dz / dd, dt);
  }
  // through: past the door line while it is open; from there they walk into the lobby and turn to look back
  function stepThrough(dt) {
    for (const a of [player, partner]) {
      if (st.dead[a.id]) continue;
      if (!st.through[a.id] && a.pos.x > doorX - 0.42 && Math.abs(a.pos.z) < 0.62 && st.doorK > 0.7) { st.through[a.id] = st.t; say('through ' + a.id); a.locked = true; }
      if (st.through[a.id]) {
        const k = Math.min(1, (st.t - st.through[a.id]) / 1.1), z = a === player ? -0.45 : 0.45;
        a.glide(doorX + 0.25 + 1.3 * ease(k), a.pos.z + (z - a.pos.z) * Math.min(1, dt * 3), dt);
        if (k >= 1) a.face(x0, 0, dt);
      }
    }
  }

  // ------------------------------------------------------------ crowd
  function stepCrowd(dt, t, premo, owned = null) {
    for (const f of four) { fourAt(f, t, tmp); f.a.root.visible = tmp.x > -9.3; f.a.glide(tmp.x, tmp.z, dt); }
    for (const s of strangers) {
      const a = s.a;
      if (st.dead[a.id]) continue;
      strangerAt(s, t, tmp); a.glide(tmp.x, tmp.z, dt);
      if (t > T.bolt + 0.15) a.face(d.bolt[0], d.bolt[2], dt);
      if (s !== owned && hazards[s.hit](tmp.x, tmp.z, t)) kill(a, s.hit, t, premo);
    }
  }
  // the dead lie on the span and go with it. No marks on anyone: the card carries the death.
  function kill(a, how, t, premo) {
    if (st.dead[a.id]) return;
    const onSpan = a.pos.x < x1 && a.pos.x > x0;
    st.dead[a.id] = { how, t, onSpan, world: a.pos.clone(), local: span.worldToLocal(a.pos.clone()), facing: a.facing };
    a.locked = true; a.busy = false; say('dead ' + a.id + ' ' + how);
    if (!premo && a !== player && a !== partner) sound.play('freeze');
  }
  // once a frame, after the people have moved: the dead lie down and ride the span
  const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  function layDead() {
    for (const a of [...crowd, player, partner]) {
      const k = st.dead[a.id];
      if (!k) continue;
      const fall = ease(clamp01((st.t - k.t) / 0.55));
      qy.setFromAxisAngle(Y, k.facing); qx.setFromAxisAngle(X, -fall * Math.PI * 0.48);
      if (k.onSpan) { a.root.position.copy(span.localToWorld(tmp.copy(k.local))); a.root.quaternion.copy(span.quaternion).multiply(qy).multiply(qx); }
      else { a.root.position.copy(k.world); a.root.quaternion.copy(qy).multiply(qx); }
      a.root.position.y += 0.05 * fall;
    }
  }

  // ------------------------------------------------------------ the opening: how it goes if nobody moves
  // A run of shots over the chain. Each says where the camera is for chain time t; `slow` marks a death
  // the film slows into and cuts away from, card first.
  // the shot list lives in its own file so it can be recut without touching the level (see skywalk1-shots.js)
  const shotKit = { T, d, doorX, strangers, four, player, partner, span01, railFront, crackX: () => crackPlane.constant,
    strangerX: (s) => strangerAt(s, T.bolt, new THREE.Vector3()).x, P: (x, y, z) => [x, y, z] };
  let SHOTS = makeShots(shotKit);
  const premoSpots = { player: [doorX - 0.5, -0.7], partner: [doorX - 0.55, 0.5] };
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

  // ------------------------------------------------------------ phases
  function resetWorld() {
    st.dead = {}; st.doom = null; st.doorK = 1; st.through = {}; st.said = null;
    errand.to = null; errand.through = false; st.timeScale = 1;
    // a new night ends any failure screen, except the vision it is replaying right now (that one enters 'premo')
    if (!(st.visionFor && st.phase === 'premo')) { const r = st.visionFor; st.visionFor = null; if (r) r(); failure.cancel(); } st.slowing = null; st.cardOn = false; st.cardFor = null; st.whiteT = null; st.rewind = 0; card.hide();
    for (const k of Object.keys(fallen)) fallen[k] = null;
    pose(-0.6);
    for (const a of [player, partner, ...crowd]) { a.busy = false; a.locked = false; a.root.quaternion.identity(); }
    hud.result(null); hud.card(null); white.style.opacity = '0';
  }
  // the opening may start before the bolt (a calm walk-on): the first shot's `from`, in chain seconds; nothing fails before 0
  const premoFrom = () => Math.min(-0.6, SHOTS[0]?.from ?? -0.6);
  function place(premo, live = false) {
    const sp = premo ? premoSpots : live ? liveStart : start, t0 = premo ? premoFrom() : 0;
    player.teleport(sp.player[0], sp.player[1], Math.PI / 2); partner.teleport(sp.partner[0], sp.partner[1], Math.PI / 2);
    for (const f of four) { fourAt(f, t0, tmp); f.a.teleport(tmp.x, tmp.z, Math.PI / 2); }
    for (const s of strangers) { strangerAt(s, t0, tmp); s.a.teleport(tmp.x, tmp.z, Math.PI / 2); }
    play.follow.yaw = Math.PI / 2; play.follow.pitch = -0.06;
  }
  function enter(phase) {
    if (st.handOff && phase !== 'done') { st.handOff.cancel(); st.handOff = null; }
    if (st.phase === 'premo' && phase !== 'premo') { deathSays.stop(0.25); narrate.stop(); }
    st.phase = phase; say('enter');
    marks.show(phase === 'weigh' || phase === 'live');   // the badges fade out when the chapter's play ends
    letterbox.set('scene', ['premo', 'title', 'held', 'won', 'done'].includes(phase), 'game');   // 2.39 bars for the vision and the cards
    clearOfPeople([0, 99, 0]);   // everyone is back in the lens; a phase that needs them out of it clears them again
    if (phase === 'premo' || phase === 'title' || phase === 'weigh') wedgeReset();   // a new night: the wedge lies by the door again
    if (phase === 'premo') { resetWorld(); place(true); st.t = premoFrom(); pose(st.t); st.shot = 0; st.lastShot = -1; st.premoAt = performance.now(); st.shotReal = 0; player.locked = partner.locked = true; hud.clock(''); hud.tip('', 0.01); hud.keys('Space skips the opening.', 4); deathSays.start(st.t); narrate.stop(); st.narrCap = null; }
    if (phase === 'title') { clearOfPeople([0, 99, 0]); resetWorld(); place(false); st.t = 0; play.cinema = { pos: [-6.4, 1.5, 0.6], look: [4.6, 1.25, 0] }; hud.card(TEXT.card1, TEXT.card2); white.style.opacity = '0'; }
    if (phase === 'weigh') {
      resetWorld(); place(false); st.t = -0.6; st.held = false; pose(-0.6); play.cinema = null; player.locked = false; partner.locked = false;
      camera.fov = 55; camera.updateProjectionMatrix(); play.input.release(); hud.tip('', 0.01);
      hud.keys('W A S D to move. Mouse to look. E asks a stranger to follow, or to wait. Look up at the pebble and press E to let it fall.', 8);
      weigh.start();
    }
    if (phase === 'held') {   // the pebble lands on a pane with nobody on it: a ping, and nothing else
      weigh.stop(true); st.held = true; st.t = -0.6; player.locked = true; hud.clock(''); hud.tip('', 0.01);
      st.heldCam = heldCamera();
      play.cinema = { pos: clearOfPeople(st.heldCam.pos), look: st.heldCam.look, ease: 0.4 };
    }
    if (phase === 'live') {
      weigh.stop(); st.held = false;
      if (!st.talked) { st.talked = true; talk.say([[player, 'One pebble. That is all it took.'], [partner, 'Then we get everyone off the glass. Run for the door!'], [player, 'Go!']], { interrupt: true }); }
      resetWorld(); place(false, true); st.t = -0.6; play.cinema = null; player.locked = false; partner.locked = false;
      camera.fov = 55; camera.updateProjectionMatrix(); play.input.release(); hud.keys('W A S D or the arrow keys to move. Hold to jog. Mouse to look. E uses whatever has an E over it. Scroll to zoom.', 6);
    }
    if (phase === 'won') {
      if (!st.paid) { st.paid = true; coins.add(50, 'off the glass'); }
      talk.say([[partner, 'We made it. All of us.'], [player, 'Because we saw the pebble first.']], { interrupt: true });
      sound.play('saved'); st.winT = 0; st.said = null; hud.tip('', 0.01); hud.unlabel('release'); }
    if (phase === 'done') {
      // the win: at once, a full-screen "You've made it" card with who was saved and the kitchen as the next level
      // (src/story/handoff.js). The kitchen opens by itself after a few seconds; Enter goes on now.
      st.leaving = false; st.inVision = false;
      const tok = st.doneTok = {};
      if (st.moveOn) st.moveOn.cancel();
      st.handOff = handOff({ next: { n: 2, name: 'the cafe kitchen' }, saved: WHO.won, isPaused: () => st.paused,
        go: () => { if (st.doneTok === tok) level.leave('/?level=2&go=1'); } });
      if (st.held) {
        hud.result('The glass held.', 'One small step, and the pebble only pinged. ' + TEXT.winSmall);
        if (!st.paid) { st.paid = true; coins.add(50, 'the glass held'); }
        talk.say([[partner, 'That is it? A ping?'], [player, 'One step to the left. That was all it took.']], { interrupt: true });
      } else hud.result(TEXT.win, TEXT.winSmall);
      // the menu opens a level once the one before it is done: it reads the ids in 'bat.saved'
      try { const v = JSON.parse(localStorage.getItem('bat.saved') || '[]'); const done = Array.isArray(v) ? v : []; if (!done.includes(1)) localStorage.setItem('bat.saved', JSON.stringify([...done, 1])); } catch { /* storage off: the menu keeps level 2 shut */ }
    }
  }

  // a lead's death: slow into it, cut to the card before the contact, then wind back and go again
  function doom(a, how) {
    if (st.doom) return;
    st.doom = { a, how, at: st.t, real: 0 }; say('doom ' + a.id + ' ' + how); player.locked = true;
  }
  // Slow motion and the cards run on real time (frame), because the chain clock itself is what slows down.
  function realTime(dt) {
    const k = st.doom;
    if (k) {
      if (k.card) {
        if (!card.tick(dt)) { card.hide(); if (!k.failing) { k.failing = true; const back = st.wedged ? 'live' : 'weigh', keep = wedgeState(), tok = st.failTok = {};
          skywalkFailure(k.how, { wedged: st.wedged, saved: savedLinks(), vision: null }).then((r) => {
            if (r.cancelled || st.failTok !== tok) return; st.failTok = null;
            if (st.phase === 'replayed') { if (back === 'live') wedgeState(keep); enter(back); return; }   // the vision moved the room: start the night again from the top
            if (st.doom === k) { st.doom = null; st.rewind = 1; st.rewindTo = back; st.timeScale = 1; sound.play('rewind'); } }); } }
        return;
      }
      k.real += dt;
      if (reduced.matches || k.real > RAMP + HOLD) {
        kill(k.a, k.how, st.t, false);   // the failure screen that follows plays the freeze sound
        k.card = true; st.timeScale = 0;
        card.show({ portrait: portrait(k.a), name: k.a.id === 'tanu' ? 'Tanu' : 'Sam', line: TEXT.dead[k.how] || '', len: 'level', reduced: reduced.matches, seed: k.a.id.length * 13 + 5 });
      } else st.timeScale = 1 + (SLOW - 1) * ease(clamp01(k.real / RAMP));
      return;
    }
    if (st.phase !== 'premo') return;
    if (st.cardOn) {
      if (!card.tick(dt)) { card.hide(); st.cardOn = false; st.timeScale = 1; if (st.cardFor === 'player') { st.whiteT = 0; st.timeScale = 0; } }
      return;
    }
    if (st.whiteT !== null && st.whiteT !== undefined) {
      st.whiteT += dt; white.style.opacity = String(clamp01(st.whiteT / 0.08));
      if (st.whiteT > 0.9) { st.whiteT = null; st.timeScale = 1; premoEnd(); }
      return;
    }
    if (st.slowing) {   // slow into a stranger's death; the card cuts in a few frames before the contact
      st.slowReal += dt;
      st.timeScale = reduced.matches ? 1 : 1 + (SLOW - 1) * ease(clamp01(st.slowReal / RAMP));
      if (reduced.matches || st.slowReal > RAMP + HOLD) {
        const s = st.slowing; st.slowing = null; st.slowReal = 0; kill(s.a, s.hit, st.t, true);
        st.cardOn = true; st.timeScale = 0;
        card.show({ portrait: portrait(s.a), name: '', len: 'film', reduced: reduced.matches, seed: st.shot * 17 + 3 });
      }
    }
  }

  function step(dt) {
    if (st.phase === 'off' || st.paused) return;
    const input = play.input;
    if (st.phase === 'premo') return stepPremo(dt, input);
    if (st.phase === 'title') {
      st.t += dt; pose(-0.6);
      // a Space that skipped the vision is still pressed on this first frame: the card waits half a second before a press moves on
      if (st.t > (reduced.matches ? 1.5 : 3.0) || (st.t > 0.5 && (input.hit('Space') || input.hit('Enter')))) { hud.card(null); enter('weigh'); }
      return;
    }
    if (st.phase === 'weigh') {
      if (input.hit('KeyR')) { enter('weigh'); return; }
      // the wedge first; a press it used is not seen by the strangers. With someone following, E is theirs ("wait
      // here"), but a click on the wedge's or the doorway's badge still goes to the wedge
      { const far = clicked(input); if (!weigh.following || far === 'wedge' || far === 'doorway') wedgeKey(input); }
      carryWedge(dt);
      const r = weigh.step(dt, input);
      if (r === 'held') enter('held'); else if (r === 'falls') enter('live');
      return;
    }
    if (st.phase === 'held') {
      const t0 = st.t; st.t += dt; const t = Math.min(st.t, T.crack - 0.05);
      cues(t0, t); pose(t);
      play.cinema = { pos: clearOfPeople(st.heldCam.pos), look: st.heldCam.look, ease: 0.4 };   // the held shot stays put; anyone who drifts into its lens is kept out
      if (st.t > 2.6) enter('done');
      return;
    }
    if (st.phase === 'live') {
      if (st.rewind) {   // the chain runs backwards to the start, then the night goes again
        st.t -= dt * (Math.max(st.t, 1) / (reduced.matches ? 0.01 : 0.6));
        pose(Math.max(-0.6, st.t)); if (st.t <= -0.6) { st.rewind = 0; enter(st.rewindTo || 'live'); }   // without the wedge there is no way out: back to the planning
        return;
      }
      const t0 = st.t; st.t += dt; const t = st.t;
      if (!st.doom) {
        if (input.hit('KeyR')) { enter(st.wedged ? 'live' : 'weigh'); return; }
        wedgeKey(input);
      }
      carryWedge(dt); stepPartner(dt); stepThrough(dt); stepCrowd(dt, t, false);
      cues(t0, t);
      pose(t);
      // the leads: is anything about to reach them?
      if (!st.doom) for (const a of [player, partner]) {
        if (st.through[a.id] || st.dead[a.id]) continue;
        for (const [how, hits] of Object.entries(hazards)) if (hits(a.pos.x, a.pos.z, t + LEAD, a)) { doom(a, how); break; }
        if (st.doom) break;
      }
      if (!st.doom && st.through[player.id] && st.through[partner.id]) enter('won');
      return;
    }
    if (st.phase === 'won') {
      st.t += dt; st.winT += dt; stepThrough(dt); stepCrowd(dt, st.t, false); cues(st.t - dt, st.t); pose(Math.min(st.t, T.end + 1.5));
      if (st.winT > 1.2 && st.t > T.end + 1.2) enter('done');
      return;
    }
    if (st.phase === 'done') {
      if (!st.held) stepThrough(dt);
      if (input.hit('KeyR')) { enter('weigh'); return; }
    }
  }

  function stepPremo(dt, input) {
    deathSays.tick(st.t);
    if (input.hit('Space')) { skip(); return; }
    const shot = SHOTS[st.shot];
    if (st.cardOn || st.slowing || st.whiteT != null) { if (st.slowing) { const t0 = st.t; st.t += dt; stepCrowd(dt, st.t, true, st.slowing); cues(t0, st.t); pose(st.t); aim(); } return; }
    if (shot.slow && !st.dead[shot.slow.a.id]) {
      strangerAt(shot.slow, st.t + LEAD, tmp);
      if (hazards[shot.slow.hit](tmp.x, tmp.z, st.t + LEAD)) { st.slowing = shot.slow; st.slowReal = 0; }
    }
    if (shot.cardFor) {
      const a = shot.cardFor === 'player' ? player : partner;
      if (st.t > shot.to - 0.35) st.timeScale = reduced.matches ? 1 : SLOW;
      if (st.t > shot.to - 0.3) {
        st.cardFor = shot.cardFor; st.cardOn = true; st.timeScale = 0; kill(a, 'span', st.t, true);
        if (shot.cardFor === 'partner') st.shot += 1;
        card.show({ portrait: portrait(a), name: a.id === 'tanu' ? 'Tanu' : 'Sam', line: '', len: 'film', reduced: reduced.matches, seed: a.id.length * 7 + 1 });
        return;
      }
    }
    if (st.t > T.end + 1.5 && !SHOTS.some((x) => x.cardFor === 'player')) { st.whiteT = 0; st.timeScale = 0; return; }   // a cut without the leads' cards still ends
    // reading pace: a short shot plays in slow motion, and holds at its end, until its caption has been on long enough to read
    const read = readFor(shot), dur = Math.max(0.05, shot.to - (st.shot > 0 ? SHOTS[st.shot - 1].to : (shot.from ?? shot.to - 1)));
    const rate = reduced.matches ? 1 : Math.min(1, Math.max(0.12, dur / read));
    const hold = st.t >= shot.to && (st.shotReal < read || narrate.busy) && !shot.cardFor;
    const t0 = st.t; if (!hold) st.t += dt * rate;
    stepCrowd(dt, st.t, true, shot.slow); cues(t0, st.t); pose(st.t);
    if (st.t >= shot.to && st.shotReal >= read && !narrate.busy && !shot.cardFor && (!shot.slow || st.dead[shot.slow.a.id] || st.t > shot.to + 1.5)) st.shot = Math.min(SHOTS.length - 1, st.shot + 1);
    aim();
  }
  // The opening's shots were framed for the older, smaller leads. Keep the camera out of everyone's head: someone
  // right against the lens is left out of the frame, and someone just beside it pushes the camera back a little.
  const camHidden = new Set();
  function clearOfPeople(pos) {
    for (const a of camHidden) a.root.visible = true;
    camHidden.clear();
    const p = pos.slice();
    for (const a of [player, partner, ...crowd]) {
      if (!a.root.visible || p[1] > (a.height || 1.8) + 0.35) continue;
      const dx = p[0] - a.pos.x, dz = p[2] - a.pos.z, dd = Math.hypot(dx, dz);
      if (dd >= 0.45 && dd < 0.8) { const k = 0.8 / dd; p[0] = a.pos.x + dx * k; p[2] = Math.max(-1.0, Math.min(1.0, a.pos.z + dz * k)); }
    }
    // whoever is still against the lens after that is left out of this frame
    for (const a of [player, partner, ...crowd]) {
      if (!a.root.visible || p[1] > (a.height || 1.8) + 0.35) continue;
      if (Math.hypot(p[0] - a.pos.x, p[2] - a.pos.z) < 0.5) { a.root.visible = false; camHidden.add(a); }
    }
    return p;
  }
  // The held shot looks at the pane from the spot where the nearest person in the picture is furthest off. Everyone holds
  // still in this phase, so the spot is picked once, when the phase starts. The spot the shot has always used is tried
  // first, so it is kept whenever nobody is in the picture close to the lens.
  function heldCamera() {
    const bx = d.bolt[0], bz = d.bolt[2], look = [bx, 0.1, bz];
    const who = [player, partner, ...crowd].filter((a) => a.root.visible && !st.dead[a.id]);
    const ang0 = Math.atan2(1.1, 1.3);
    let best = null;
    for (let k = 0; k < 36; k++) {
      for (const r of [1.5, 1.7, 1.9]) {
        const ang = ang0 + k * (2 * Math.PI / 36), x = bx + Math.cos(ang) * r, z = bz + Math.sin(ang) * r;
        if (Math.abs(x - bx) > 2.2 || z < -1.1 || z > 1.5) continue;   // inside the walkway, not past its glass
        const fx = look[0] - x, fz = look[2] - z, fl = Math.hypot(fx, fz), ux = fx / fl, uz = fz / fl;
        let near = 9;   // the nearest person in the picture, in metres from the lens: 9 when the picture is empty
        for (const p of who) {
          const rx = p.pos.x - x, rz = p.pos.z - z, dist = Math.hypot(rx, rz);
          if (dist < 1.2) { near = Math.min(near, dist); continue; }   // anyone close to the lens counts, in the picture or not
          const depth = rx * ux + rz * uz, side = Math.abs(-rx * uz + rz * ux);
          if (depth < 0.3 || side > 0.9 * depth) continue;   // behind the lens, or outside the picture's width
          near = Math.min(near, depth);
        }
        if (!best || near > best.near) best = { near, pos: [x, 0.75, z] };
      }
    }
    return { pos: best ? best.pos : [bx + 1.3, 0.75, bz + 1.1], look, near: best ? best.near : 0 };
  }
  function aim() {
    const c = SHOTS[st.shot].cam(st.t);
    play.cinema = { pos: clearOfPeople(c.pos), look: c.look };
    if (camera.fov !== c.fov) { camera.fov = c.fov; camera.updateProjectionMatrix(); }
  }
  function skip(force = false) { if (st.phase !== 'premo' || (!force && performance.now() - (st.premoAt || 0) < 1000)) return; clearOfPeople([0, 99, 0]); card.hide(); st.cardOn = false; st.slowing = null; st.whiteT = null; st.timeScale = 1; white.style.opacity = '0'; premoEnd(); }
  // the opening goes on to the title card; a vision replayed at the end of a round hands back to whoever asked for it
  function premoEnd() {
    deathSays.stop(0.25); narrate.stop();
    const r = st.visionFor;
    if (!r) { enter('title'); return; }
    st.visionFor = null; st.phase = 'replayed'; white.style.opacity = '0'; card.hide(); captions.show(''); r();
  }
  // play the opening film again (from the end of a round): resolves when it ends or Space skips it
  function replayVision() {
    return new Promise((resolve) => {
      st.visionFor = resolve; st.doom = null; enter('premo'); hud.keys('Space skips the vision. Esc pauses it.', 4);
      // the film runs on animation frames, which stop in a background tab: past its length plus two seconds
      // (paused time not counted) it ends anyway
      const limit = waitUnpaused((visionLength() + 2) * 1000, () => st.paused);
      limit.promise.then((up) => { if (up && st.visionFor === resolve && st.phase === 'premo') skip(true); });
      st.visionLimit = limit;
    }).finally(() => { if (st.visionLimit) { st.visionLimit.cancel(); st.visionLimit = null; } });
  }
  // the opening's length in real seconds, generously: the chain time, each caption's reading time, the slow-motion
  // deaths and their cards, and the white-out
  function visionLength() {
    let s = T.end - premoFrom() + 0.9;
    for (const sh of SHOTS) s += (sh.caption ? 1.3 + sh.caption.length * 0.05 : 0) + (sh.slow ? RAMP + HOLD + card.duration('film') : 0) + (sh.cardFor ? card.duration('film') : 0);
    return s;
  }
  // the wedge as it is, to put back after a replayed vision (the opening lays it on the floor again)
  function wedgeState(s) {
    if (!s) return { wedge: st.wedge, wedged: st.wedged, pos: wedge.position.clone(), rot: wedge.rotation.clone() };
    st.wedge = s.wedge; st.wedged = s.wedged; wedge.position.copy(s.pos); wedge.rotation.copy(s.rot);
  }
  // what held this round, in plain words
  function savedLinks() {
    const out = [];
    if (st.wedged) out.push('You jammed the wedge in the door track, so the door stayed open.');
    if (st.through[partner.id]) out.push('Your partner got through the door.');
    if (st.through[player.id]) out.push('You got through the door.');
    return out;
  }


  // one instruction at a time
  function guide() {
    const t = st.t;
    if (st.through[player.id]) return st.through[partner.id] ? null : TEXT.wait;
    if (st.wedge === 'held') return inDoorway() ? TEXT.wedgeSet : TEXT.wedgeCarry;
    if (st.wedged) return TEXT.wedged;
    if (st.doorK < 0.7) return TEXT.shut;
    if (st.wedge === 'floor' && nearWedge() && t < T.power) return TEXT.wedgeGet;
    return TEXT.run;
  }

  function frame(dt, time) {
    if (!st.paused) realTime(dt);   // the slow motion, the cards and the white-out all wait while the game is paused
    if (st.shot !== st.lastShot) { st.lastShot = st.shot; st.shotReal = 0; } else if (st.phase === 'premo' && !st.cardOn && !st.slowing && !st.paused) st.shotReal += dt;
    hud.tick(dt, tmp);
    marks.update(dt, player.pos);
    weigh.frame(dt, time);
    const capNow = st.phase === 'premo' && !st.paused && SHOTS[st.shot] ? SHOTS[st.shot].caption : '';
    captions.show(capNow);
    if (capNow !== st.narrCap) { st.narrCap = capNow; narrate.say(capNow); }
    if (!st.paused) talk.tick(dt);
    layDead();
    for (const [a, sw] of sways) if (a.root.visible) sw.update(dt * st.timeScale);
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
    if (st.phase === 'weigh' && weigh.active && !weigh.ended) {   // the planning time: the wedge, one step at a time
      const g = st.wedge === 'held' ? (inDoorway() ? TEXT.wedgeSet : TEXT.wedgeCarry) : st.wedged ? (weigh.load < weigh.LIMIT ? 'The bolt pane is safe. Look up at the pebble and press E to let it fall.' : 'The door is wedged open. Now take the weight off the bolt pane.') : TEXT.wedgeGet;
      if (g !== st.said) { st.said = g; hud.tip(g, 1e9); }
    }
    if (st.phase === 'live' && !st.doom && !st.rewind) {
      const g = guide();
      if (g !== st.said) { st.said = g; hud.tip(g || '', g ? 1e9 : 0.01); if (g) sound.play('send'); }
      const clock = 51 + Math.max(0, Math.floor(st.t));
      hud.clock(`11:${String(10 + Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')} PM`);
      }
    if (st.phase === 'premo' || st.phase === 'live' || st.phase === 'won') {
      // in play the camera shakes only once the power has dropped; the vision keeps every jolt
      const a = reduced.matches || (st.phase !== 'premo' && st.t < T.power) ? 0 : shake(st.t);
      if (a > 0) { camera.position.x += Math.sin(time * 71) * a; camera.position.y += Math.cos(time * 83) * a * 0.7; camera.rotation.z += Math.sin(time * 47) * a * 0.15; }
    }
    if (st.phase === 'won' || (st.phase === 'done' && !st.held)) {   // from the doorway, the span goes
      play.cinema = { pos: [doorX + 0.9, 1.62, 0.55], look: [-1.5, 0.6 - 0.3 * span01(st.t, T.bearing, T.end), 0], ease: 0.35 };   // eased in from the run, then held while they talk
      if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
    }
  }

  const level = {
    st, T, hud, card, pose, player, partner, four, strangers, hazards, kill, weigh, wedge, marks,
    get timeScale() { return st.timeScale; },
    start(opts = {}) {
      let lead = player.id;
      try { lead = JSON.parse(localStorage.getItem('bat.lead') || 'null') || lead; } catch { /* keep */ }
      if (lead !== player.id && lead === partner.id) { player.swapLook(partner); const id = player.id; player.id = partner.id; partner.id = id; }
      for (const a of [player, partner, ...crowd]) a.root.visible = true;
      sound.unlock(); sound.bed('hum', true);
      st.paused = false; play.frozen = false; hud.show(true); talk.show(true); coins.show(true);
      const q = new URLSearchParams(location.search);
      enter(q.has('live') ? 'live' : q.has('weigh') ? 'weigh' : opts.skipFilm ? 'title' : 'premo');
    },
    pause(on) { if (st.phase === 'off' || st.paused === on) return; st.paused = on; play.frozen = on; hud.card(on ? TEXT.paused : null, on ? TEXT.pausedSmall : ''); },
    restart() { st.paused = false; play.frozen = false; hud.card(null); enter(st.phase === 'live' && st.wedged ? 'live' : 'weigh'); },
    step, frame, skip,
    // the chapter ends now, as the win does (the controls panel's skip, which costs coins); from the start of the play to the win
    finish() { if (!['title', 'weigh', 'held', 'live', 'won'].includes(st.phase)) return; enter('done'); },
    // leave the page, once: the countdown and the Enter, M and Esc keys all come through here
    leave(url) { if (st.leaving) return; st.leaving = true; say('leave ' + url); location.assign(url); },
    skipTo(phase, t = 0) { enter(phase); st.t = t; pose(t); },
    // swap the opening's camera work: pass a function (kit) => shots, the same shape as skywalk1-shots.js makes
    setShots(make) { SHOTS = make(shotKit); st.shot = Math.min(st.shot, SHOTS.length - 1); },
    shots: () => SHOTS,
  };
  hud.show(false);
  for (const a of [player, partner, ...crowd]) a.root.visible = false;
  pose(-0.6);
  play.hooks.push(step);
  return level;
}

// How the skywalk ends when someone dies: the small thing first, then what was missed.
const WHO = {
  won: 'You saved the four strangers from the glass.', wonLine: 'This is what would have happened. You stopped it.',
  lost: 'The four strangers, on the glass.', lostLine: 'This is what would have happened. Go back and stop it.',
};
function skywalkFailure(how, { wedged = false, saved = [], vision = null } = {}) {
  const missed = (wedged ? '' : 'Nothing held the east door open. ') + (TEXT.dead[how] || 'The span went.');
  return failure.show({
    who: { top: 'The skywalk', name: WHO.lost, line: WHO.lostLine },
    lines: [...saved, missed],
    vision,
    saved: saved.length ? saved : ['Nothing yet. Every link is still there to stop.'],
    title: 'How it ends',
    cause: 'The pebble started it. The bolt pane was carrying too much weight, and nothing held the east door open.',
    steps: [
      { text: 'One pebble lands on the glass by the bolt.' },
      { text: 'The pane takes the crowd, and the bolt shears.' },
      { text: 'The power cuts, and the east door slides shut.' },
      { text: TEXT.dead[how] || 'The span goes.' },
    ],
    sound: 'freeze',
  });
}
