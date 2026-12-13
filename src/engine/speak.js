import * as THREE from 'three';
import { readyFace } from './react.js';

// Talking: while a person says a line (src/story/talk.js), they talk with their body and, where their face allows,
// their mouth. Every voiced line in the game goes through talk.js, so this covers everyone in every level.
//
//   speaking(actor, { audio, secs, text })   the line has begun (audio: the line's <audio>, if it has a file)
//   silent(actor)                            the line has ended
//   speakStep(actor, dt)                     once a frame, after the clips have posed the bones (Actor.update does it)
//
// The body: beat gestures with one hand or both (the upper arm swings forward, the elbow bends, the hand opens out a
// little, small bounces on the stressed syllables), head nods on the beats, a tilt, and the weight shifting from foot
// to foot through the spine. All of it sits on top of whatever the clips posed, so an idle, a walk or a job carries
// on underneath. Arms only gesture when they are free: not walking, not in a one-off clip or a job (Joel's bench,
// Grace's knife), and not holding anything (a carried thing hangs from the right hand).
// A question opens the hands wider; a shout ("!") makes everything bigger and quicker.
//
// The mouth: a jaw that opens and closes on made-up syllables while the voice is really playing (a 'talk' look on
// the face, src/engine/face.js). Tanu's lips part only once her model has its real mouth (face.js
// FIX tanu, PR 94); until then her face has no talk look and she talks with her body. Sam's lips part a little, inside his own cap. Everyone else has a real mouth behind the lips.

const S = new WeakMap();   // actor -> state
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), rq = new THREE.Quaternion(), tq = new THREE.Quaternion();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

function bones(actor) {
  const m = actor.model; if (!m) return null;
  const by = {};
  m.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name.replace(/^mixamorig:?/i, '').replace(/_/g, ' ');   // three.js loads 'Bip01 Head' as 'Bip01_Head'
    const key = { 'Bip01 Spine1': 'spine', 'Bip01 Spine2': 'chest', 'Bip01 Neck': 'neck', 'Bip01 Head': 'head',
      'Bip01 L UpperArm': 'armL', 'Bip01 R UpperArm': 'armR', 'Bip01 L Forearm': 'foreL', 'Bip01 R Forearm': 'foreR',
      'Bip01 R Hand': 'handR', 'Bip01 L Hand': 'handL' }[n];
    if (key && !by[key]) by[key] = o;
  });
  if (!by.head) return null;
  // which side of the body is +x for this rig (the model's own frame): its left upper arm decides
  let side = 1;
  if (by.armL) {
    m.updateMatrixWorld(true);
    const p = by.armL.getWorldPosition(new THREE.Vector3());
    actor.root.worldToLocal(p); side = p.x >= 0 ? 1 : -1;
  }
  by.side = side;
  by.kidsR = by.handR ? by.handR.children.length : 0;
  by.kidsL = by.handL ? by.handL.children.length : 0;
  return by;
}

function state(actor) {
  let s = S.get(actor);
  if (!s) {
    s = { on: false, amt: 0, t: Math.random() * 10, audio: null, end: 0, energy: 1, ask: false, b: undefined,
      g: null, nextG: rnd(0.1, 0.5), nod: 0, nodV: 0, nextNod: rnd(0.4, 0.9),
      syl: 0, sylT: 0, sylLen: 0.15, sylPeak: 0, mouth: 0, face: undefined, free: 1 };
    S.set(actor, s);
  }
  return s;
}

export function speaking(actor, { audio = null, secs = 2.5, text = '' } = {}) {
  if (!actor || !actor.root) return;
  const s = state(actor);
  s.on = true; s.audio = audio; s.end = secs; s.age = 0;
  s.ask = /\?\s*$/.test(text);
  s.energy = /!/.test(text) ? 1.35 : /\.\.\./.test(text) ? 0.75 : 1;
  s.nextG = Math.min(s.nextG, rnd(0.05, 0.3));
  s.nextNod = Math.min(s.nextNod, rnd(0.25, 0.6));
}

export function silent(actor) { const s = actor && S.get(actor); if (s) { s.on = false; s.audio = null; } }

// is the voice really coming out right now (not loading, not paused by the menu, not finished)?
function voiced(s) {
  const a = s.audio;
  if (a) return !a.paused && !a.ended && a.currentTime > 0.05 && a.readyState >= 2;
  return s.on && s.age < s.end;   // no file: the bubble alone, so the mouth moves while it is up
}

// world-space turn of a bone about an axis given in the actor's own frame (x side, y up, z forward)
function turn(bone, root, x, y, z) {
  if (!bone || (Math.abs(x) + Math.abs(y) + Math.abs(z)) < 1e-5) return;
  e.set(x, y, z, 'YXZ'); q.setFromEuler(e);
  root.getWorldQuaternion(rq);
  q.premultiply(rq).multiply(tq.copy(rq).invert());          // into world
  bone.parent.getWorldQuaternion(pq);
  bone.quaternion.premultiply(q.premultiply(tq.copy(pq).invert()).multiply(pq));   // parent^-1 * Q * parent * local
  bone.updateMatrixWorld(true);
}

export function speakStep(actor, dt) {
  const s = S.get(actor);
  if (!s || actor.down) return;
  if (!s.on && s.amt < 0.002 && s.mouth < 0.002) { s.amt = 0; return; }
  if (s.b === undefined) s.b = bones(actor);
  const b = s.b; if (!b) return;
  s.t += dt; s.age = (s.age || 0) + dt;
  const talking = s.on && (s.audio ? !s.audio.ended : s.age < s.end + 0.3);
  s.amt += ((talking ? 1 : 0) - s.amt) * Math.min(1, dt * (talking ? 5 : 3));
  const A = s.amt, E = s.energy, t = s.t;

  // how free the arms are: standing, no clip or job over the gaits, nothing in that hand
  const L = actor.look, w = L ? L.w : null;
  const moving = w ? Math.min(1, (w.walk + w.jog + w.stroll) * 1.5) : 0;
  const over = w ? Math.min(1, w.over * 1.5) : 0;
  const freeBody = (1 - moving) * (1 - over);
  s.free += (freeBody - s.free) * Math.min(1, dt * 4);
  const freeR = s.free * (b.handR && b.handR.children.length > b.kidsR ? 0 : 1);
  const freeL = s.free * (b.handL && b.handL.children.length > b.kidsL ? 0 : 1);

  // syllables: a run of openings 0.11 to 0.24 s long, now and then a short pause; only while the voice plays
  const sound = talking && voiced(s);
  s.sylT += dt;
  if (s.sylT >= s.sylLen) {
    s.sylT = 0; s.sylLen = rnd(0.11, 0.24) / Math.min(1.25, E);
    s.sylPeak = Math.random() < 0.12 ? 0 : rnd(0.45, 1);
  }
  const open = sound ? s.sylPeak * Math.sin(Math.PI * Math.min(1, s.sylT / s.sylLen)) : 0;
  const stress = sound && s.sylPeak > 0.85 ? Math.sin(Math.PI * Math.min(1, s.sylT / s.sylLen)) : 0;

  // the mouth (never Tanu's)
  s.mouth += (open - s.mouth) * Math.min(1, dt * 22);
  {
    if (s.face === undefined) { const f = readyFace(actor); s.face = f && f.names.includes('talk') ? f : null; }
    if (s.face) s.face.mouth(Math.max(0, s.mouth));
  }
  if (A < 0.002) return;

  // weight shifting from foot to foot, a breath of twist, through the spine and chest
  const sway = Math.sin(t * 0.9) * 0.035 + Math.sin(t * 0.37 + 1) * 0.015;
  turn(b.spine, actor.root, 0, Math.sin(t * 0.6 + 2) * 0.03 * A * freeBody, sway * A * (0.4 + 0.6 * freeBody));
  turn(b.chest, actor.root, -0.02 * stress * A * E, Math.sin(t * 0.8) * 0.025 * A, sway * 0.6 * A);

  // nods: a quick dip on the beat that springs back, a slow tilt, small bobs with the stressed syllables
  s.nextNod -= dt;
  if (talking && s.nextNod <= 0) { s.nodV += rnd(0.9, 1.6) * E; s.nextNod = rnd(0.7, 1.6) / E; }
  s.nodV += (-s.nod * 90 - s.nodV * 14) * dt; s.nod += s.nodV * dt;   // a damped spring
  const tilt = Math.sin(t * 0.7 + 0.5) * 0.06 + Math.sin(t * 1.9) * 0.015;
  const nodA = (s.nod * 0.8 + stress * 0.03 * E) * A;
  turn(b.neck, actor.root, nodA * 0.4, Math.sin(t * 0.45) * 0.05 * A, tilt * 0.4 * A);
  turn(b.head, actor.root, nodA * 0.6 + (s.ask ? -0.04 * A : 0), Math.sin(t * 0.45 + 0.3) * 0.04 * A, tilt * 0.6 * A);

  // the hands: one beat gesture after another, with rests between
  s.nextG -= dt;
  if (!s.g && talking && s.nextG <= 0) {
    const r = Math.random();
    const both = s.ask ? r < 0.6 : r < 0.3;
    const right = Math.random() < 0.62;
    s.g = { k: 0, dur: rnd(0.9, 1.7) / Math.sqrt(E), L: both || !right, R: both || right,
      lift: rnd(0.3, 0.6) * E, bend: rnd(0.75, 1.15) * Math.min(1.2, E), out: rnd(0.08, 0.2) + (s.ask ? 0.22 : 0),
      inward: rnd(-0.1, 0.25) };
  }
  if (s.g) {
    const g = s.g; g.k += dt / g.dur;
    if (g.k >= 1) { s.g = null; s.nextG = rnd(0.15, 1.0) / E; }
    else {
      const env = ease(g.k / 0.25) * (1 - ease((g.k - 0.7) / 0.3));
      const beat = 1 + 0.18 * stress;
      for (const [on, up, fore, f, sgn] of [[g.R, b.armR, b.foreR, freeR, -b.side], [g.L, b.armL, b.foreL, freeL, b.side]]) {
        if (!on || !up) continue;
        const k = env * A * f;
        if (k < 1e-3) continue;
        // the upper arm swings forward and a little out; the elbow bends the hand up; the forearm turns in toward the
        // middle (or open, for a question)
        turn(up, actor.root, -g.lift * k * beat, 0, sgn * g.out * k);
        turn(fore, actor.root, -g.bend * k * beat, sgn * -g.inward * k * 0.6, 0);
      }
    }
  }
}
