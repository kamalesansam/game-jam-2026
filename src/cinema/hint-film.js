import * as THREE from 'three';
import { eyePoint } from '../engine/face.js';
import { react } from '../engine/react.js';
import { readFor } from '../story/captions.js';

// A hint vision, cut the way the owner's reference is cut (docs/cinema/shot-grammar.md).
//
// A level gives each hint as one close look at a small thing (its `hints` list: where the camera is, what it looks at,
// the lens, the stretch of the chain's clock). hintFilm turns that one look into a short film:
//
//   1. what the lead has been shown before comes back first, in bursts: a quarter of a second each, faster than life,
//      the camera whipping round onto each with a turn of the frame (rule 4: bursts between holds)
//   2. a white frame, and the camera whips onto the new thing and lands on it, the clock racing up to its moment
//      (a burst always lands in a hold)
//   3. the hold: the lens pushes in while the clock runs at its real speed, then all but stops (rules 5 and 6)
//   4. the way out: the vision's last frame is pulled straight back into the lead's eyes with the radial blur and
//      glitch, while the camera flies out of those eyes in the real world (rule 9). Nothing turns.
// and before all of it, the way in (owner, 13 Dec: "the exact same motion radial blur on the lead whenever they get a
// vision"; "the zoom out happens after seeing the vision, not before"): their face in the real world, the camera
// rushing at their eyes and on into one, that frame swelling past the lens with the same blur and glitch while the
// vision opens out of the eye.
//
// A hint never shows what the thing leads to: every stretch of clock played here is inside the one the level wrote for
// that hint, or before it. The camera never leaves the spot the level chose for a look (it only turns and zooms), so
// it cannot end up inside a wall. This file knows no room: the level's own stage(hint) is called as each look starts.

const UP = new THREE.Vector3(0, 1, 0);
const WHIP = 0.3;     // seconds: the whip onto the new thing
const BURST = 0.28;   // seconds: one look back at an earlier thing
const OUT = 1.1;      // seconds: the way out through the lead's eyes
const IN = 0.55;      // seconds: the way in, the lead's face rushing at the lens as the vision takes them
const INTO = 0.7;     // seconds: on into their eye, that last real frame swelling past while the vision opens out of it
const PUSH = 1.3;     // the hold ends on a lens this much longer than it began
const FAR = 1.5;      // metres from the lead's eyes where the way out ends, when there is room
const FACE = 0.45;    // metres of them, top to bottom, in the last frame of the way out: a close up, whatever the room
// how each whip comes in, taken in turn: radians to the side, radians up, and degrees of roll that level out as it lands
const WAYS = [[0.5, 0.09, 8], [-0.46, -0.07, -7], [0.4, -0.1, -6], [-0.52, 0.08, 7]];

// where a camera at pos looks before it whips onto look: as far away, swung to one side and a little up or down
function swung(pos, look, yaw, pitch) {
  const p = new THREE.Vector3(...pos), d = new THREE.Vector3(...look).sub(p);
  const side = new THREE.Vector3().crossVectors(d, UP);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
  d.applyAxisAngle(UP, yaw).applyAxisAngle(side, pitch);
  return p.add(d).toArray();
}
const whip = (h, way) => ({ lens: h.lens, fstop: h.fstop, cam: { pos: h.cam.pos, look: swung(h.cam.pos, h.cam.look, way[0], way[1]) }, to: { pos: h.cam.pos, look: h.cam.look }, move: 'out', roll: [way[2], 0] });

// hint     the level's hint (left as it is)
// n        which hint this is, least first: it picks how the whip comes in, so no two in a row look alike
// earlier  the hints the lead has already been shown; the last two come back as bursts
// stage    stage(hint): the level sets its room for that look (who is in it, its light), called as the look starts
// out      { lead, others, enter, lamp }: the way out. lead is whose vision it was, others whoever stands near them,
//          enter() puts the picture back in the real world (called as the way out starts), lamp as in wayOut below.
//          Leave it out for no way out.
// into     { lead, others, enter, leave, lamp, boxes }: the way in (wayIn below). enter() puts the real world in the
//          picture for it, leave() the vision's world, as the vision's first look starts. Leave it out for a plain cut.
// calm     less motion was asked for: the level's own look, and a plain way out (no way in)
// The list it returns has after(): call it when the film is over (played or skipped), to let the lead's face settle.
export function hintFilm(hint, { n = 0, earlier = [], stage = () => {}, out = null, into = null, calm = false } = {}) {
  const [c0, c1] = hint.chain || [0, 0];
  const shots = [];
  let way = null;
  if (calm) shots.push({ ...hint, start: () => stage(hint) });
  else {
    earlier.slice(-2).forEach((e, j) => {
      const [e0, e1] = e.chain || [0, 0];
      shots.push({ ...whip(e, WAYS[(n + j + 1) % WAYS.length]), dur: BURST, chain: [Math.max(e0, e1 - BURST * 1.3), e1], start: () => stage(e) });
    });
    shots.push({ ...whip(hint, WAYS[n % WAYS.length]), dur: WHIP, flash: 0.09, shake: 0.012, chain: [Math.max(c0 - 0.9, Math.min(0, c0)), c0], caption: hint.caption, sounds: hint.sounds, start: () => stage(hint) });
    // the hold lasts as long as its line takes to read; the action runs at its real speed and then nearly stops
    const dur = Math.max(hint.dur, readFor(hint.caption) - WHIP + 0.1);
    const real = THREE.MathUtils.clamp((0.85 * (c1 - c0)) / dur, 0.1, 0.45);
    shots.push({ ...hint, caption: undefined, sounds: undefined, dur, zoom: Math.round(hint.lens * PUSH), speed: [[0, 0], [real, 0.85], [real + 0.1, 0.93], [1, 1]] });
  }
  let wayin = null;
  if (into && into.lead && !calm && shots.length) { wayin = wayIn(into); shots[0] = wayin.into(shots[0]); shots.unshift(wayin.shot); }
  if (out && out.lead) { way = wayOut({ ...out, calm }); shots.push(way); }
  shots.after = () => { if (wayin) wayin.after(); if (way) way.after(); };
  return shots;
}

// The way into a vision, as one shot for src/cinema/cinema.js plus what the vision's first shot needs: the way out
// played the other way round. A close up of the lead's face in the real world (where the way out ends: in front of
// them, a little to the other side), the camera rushing at their eyes as the vision takes them, with a start on their
// face. into(first) gives the vision's first shot warpIn: that last real frame is held and pulled straight into their
// eye with the same radial blur and glitch (src/engine/post.js) while the vision plays around it; as it starts, the
// lead is put back as they stood and leave() puts the vision's world in the picture. Same arguments as wayOut, plus
// leave. after(): put them back if the film was skipped before the vision began.
export function wayIn({ lead, others = [], enter = null, leave = null, dur = IN, lamp = null, lampK = 0.8, boxes = null }) {
  const from = { pos: [0, 0, 0], look: [0, 0, 0] }, to = { pos: [0, 0, 0], look: [0, 0, 0] };
  let shot = null, turned = null, shown = null;
  const eye = () => eyePoint(lead.root, lead.id);
  const back = () => {
    if (turned !== null) { lead.facing = turned; lead.root.rotation.y = turned; turned = null; }
    if (shown !== null) { lead.root.visible = shown; shown = null; }
    if (lamp) lamp.intensity = 0;
  };
  const start = () => {
    if (enter) enter();
    shown = lead.root.visible; lead.root.visible = true;
    lead.root.updateMatrixWorld(true);
    const clear = clearWay(lead, eye(), others, boxes);
    if (clear.turn) { turned = lead.facing; lead.facing += clear.turn; lead.root.rotation.y = lead.facing; lead.root.updateMatrixWorld(true); }
    const e = eye(), a = lead.facing, f = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), side = new THREE.Vector3(-f.z, 0, f.x);
    const far = Math.min(clear.far, 1.0);
    const begin = fit(e, e.clone().addScaledVector(f, far).addScaledVector(side, -0.14 * far).add(new THREE.Vector3(0, 0.02, 0)), boxes);
    from.pos = begin.toArray(); from.look = e.clone().add(new THREE.Vector3(0, -0.03, 0)).toArray();
    // into the eyes: 12 cm from them at the cut, their eyes filling the frame
    to.pos = e.clone().addScaledVector(f, 0.12).toArray(); to.look = e.toArray();
    shot.lens = THREE.MathUtils.clamp(Math.round((7.5 * begin.distanceTo(e)) / (FACE / 2)), 24, 50);
    if (lamp) { lamp.position.fromArray(from.pos).addScaledVector(f, 0.25).add(new THREE.Vector3(0, 0.22, 0)); lamp.intensity = lampK; }
    react(lead, 'gasp', { voice: false });   // the vision takes them with a start (src/engine/react.js)
  };
  shot = { dur, lens: 35, fstop: 2.8, start, cam: from, to, move: 'in' };
  const into = (first) => {
    const s0 = first.start;
    return { ...first, flash: undefined, warpIn: { eye, dur: INTO }, start: () => { back(); if (leave) leave(); if (s0) s0(); } };
  };
  return { shot, into, after: back };
}

// The way out of a vision, as one shot for src/cinema/cinema.js: an extreme close up on the lead's eyes that flies back
// out along their look, under the warp (src/engine/post.js). It ends on their face, awake, with a start.
// lead: the actor whose vision it was. others: actors the camera must not end up inside. enter(): called as the shot
// starts, to put the real world back in the picture. lamp: a point light already in the lead's scene, dark; it is lit
// for the shot from just over the lens, so a face in a dim place can be seen (a light added on the spot would make every
// shader in the scene compile again, in the middle of the cut). lampK: how bright. boxes: where a camera may be in the
// lead's room ([{ lo, hi, past? }], as src/floor-main.js keeps its follow camera in): the walls the physics may not have
// (a lift car's physics has none on its door side, for one).
export function wayOut({ lead, others = [], enter = null, calm = false, dur = OUT, lamp = null, lampK = 0.8, boxes = null }) {
  const from = { pos: [0, 0, 0], look: [0, 0, 0] }, to = { pos: [0, 0, 0], look: [0, 0, 0] };
  let shot = null;
  let turned = null, shown = true;
  const eye = () => eyePoint(lead.root, lead.id);
  const start = () => {
    if (enter) enter();
    shown = lead.root.visible; lead.root.visible = true;
    // straight ahead of them if there is room to look back at their face, else the nearest clear way round
    lead.root.updateMatrixWorld(true);
    const clear = clearWay(lead, eye(), others, boxes);
    if (clear.turn) { turned = lead.facing; lead.facing += clear.turn; lead.root.rotation.y = lead.facing; lead.root.updateMatrixWorld(true); }
    const e = eye(), a = lead.facing, f = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), side = new THREE.Vector3(-f.z, 0, f.x);
    from.pos = e.clone().addScaledVector(f, 0.1).toArray(); from.look = e.toArray();
    // the end: out along their look, a little to one side, and never through a wall (drawn back toward the eye if it would be)
    const end = fit(e, e.clone().addScaledVector(f, clear.far).addScaledVector(side, 0.14 * clear.far).add(new THREE.Vector3(0, 0.02, 0)), boxes);
    to.pos = end.toArray();
    to.look = e.clone().add(new THREE.Vector3(0, -0.03, 0)).toArray();
    // the lens that ends on the same close up however far the room let the camera go (cinema.js sets it after start:
    // a focal length on the 2.39 frame, 15 mm tall)
    shot.lens = THREE.MathUtils.clamp(Math.round((7.5 * end.distanceTo(e)) / (FACE / 2)), 24, 50);
    if (lamp) { lamp.position.fromArray(to.pos).addScaledVector(f, 0.25).add(new THREE.Vector3(0, 0.22, 0)); lamp.intensity = lampK; }   // from just over the lens: soft and flat on the face
    react(lead, 'gasp', { voice: false });   // they come out of it with a start (src/engine/react.js)
  };
  shot = {
    dur: calm ? 0.6 : dur, lens: 35, fstop: 2.8, start, warp: { eye }, cam: from, to, move: 'out',
    // the film is over: their face settles, and they stand as they stood
    after() {
      react(lead, 'calm', { seconds: 1.2 });
      if (turned !== null) { lead.facing = turned; lead.root.rotation.y = turned; turned = null; }
      lead.root.visible = shown;
      if (lamp) lamp.intensity = 0;
    },
  };
  return shot;
}

// Which way the camera can back off from the lead's eyes: { turn, far }, turn in radians from the way they face (0 when
// there is room ahead of them), far in metres. The room is asked through the lead's own physics world (a ray that sees
// walls and furniture, never people); the people in others are kept out of the camera's way by where they stand.
function clearWay(lead, eye, others, boxes) {
  const dir = new THREE.Vector3();
  let best = null;
  for (const turn of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
    const a = lead.facing + turn;
    dir.set(Math.sin(a), 0, Math.cos(a));
    let free = Math.min(FAR + 0.3, out(eye, dir, boxes) + 0.3);
    try { const hit = lead.physics && lead.physics.ray ? lead.physics.ray(eye, dir, free) : null; if (hit != null) free = Math.min(free, hit); } catch { /* no room to ask */ }
    for (const o of others) {
      if (!o || !o.pos || o === lead) continue;
      const dx = o.pos.x - eye.x, dz = o.pos.z - eye.z, along = dx * dir.x + dz * dir.z, off = Math.abs(dz * dir.x - dx * dir.z);
      if (along > -0.3 && off < 0.5) free = Math.min(free, along - 0.3);
    }
    const far = Math.min(FAR, free - 0.3);
    if (turn === 0 && far >= FAR) return { turn, far };   // all the room it wants, straight ahead
    // otherwise the way with the most room, a small turn counting for more than a big one
    const score = far - 0.2 * Math.abs(turn);
    if (!best || score > best.score) best = { turn, far, score };
  }
  return { turn: best.turn, far: Math.max(0.3, best.far) };
}

// How far a camera can go from p along d before it leaves the boxes it is in (Infinity with no boxes). A box with past
// counts only east of that x, as src/floor-main.js has it.
function out(p, d, boxes) {
  let t = Infinity;
  for (const b of boxes || []) {
    if (b.past !== undefined && p.x <= b.past) continue;
    if (p.x < b.lo[0] || p.x > b.hi[0] || p.y < b.lo[1] || p.y > b.hi[1] || p.z < b.lo[2] || p.z > b.hi[2]) continue;   // not in it
    ['x', 'y', 'z'].forEach((k, i) => { if (Math.abs(d[k]) > 1e-6) t = Math.min(t, ((d[k] > 0 ? b.hi[i] : b.lo[i]) - p[k]) / d[k]); });
  }
  return Math.max(0, t);
}
// q, drawn back along the line from p until it is inside every box p is in
function fit(p, q, boxes) {
  const d = q.clone().sub(p), len = d.length();
  if (!boxes || len < 1e-6) return q;
  const room = out(p, d.normalize(), boxes);
  return room >= len ? q : p.clone().addScaledVector(d, Math.max(0.3, room));
}
