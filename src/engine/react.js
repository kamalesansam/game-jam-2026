import { addFace } from './face.js';
import { sound } from './sound.js';

// How a person shows fear: their face (src/engine/face.js) and their voice (public/sfx). One call, for every level:
//
//   react(actor, 'scream')   dying in play, or seeing it come: the full scream, face and voice
//   react(actor, 'gasp')     the last-moment escape: eyes wide, a sharp breath in
//   react(actor, 'fear')     knows something is wrong: face only
//   react(actor, 'wince')    braces for it: face only
//   react(actor, 'calm')     back to rest
//
// Nobody does it the same way: each character has their own fear, scream, gasp and wince (LOOKS in face.js, by id).
// One shouts with the brows down, one wails with the eyes shut, one freezes with tight lips.
// The two leads keep their eyes open in every one of them and their mouths shut (Tanu) or only a little apart (Sam):
// their faces are sealed, see face.js. Their brows and lips show it, and their voices do the screaming.
// actor is anyone with { root, id } (src/engine/actor.js). Options: { voice: false } for the face alone,
// { seconds } for how fast the face gets there, { amount } 0..1 for how far.
// readyFace(actor) builds the face shapes ahead of time: call it for everyone at level load, behind the loading
// screen, or the first react() pays for it (a few hundredths of a second, more on the leads).
// The faces move themselves, frame by frame, until they are back at rest. A page that steps its own frames (a film
// being recorded) calls tickFaces(dt) instead, once a frame.
// No gore: a face only ever shows fear, never harm.

const WOMEN = new Set(['tanu', 'grace', 'claire', 'stranger_cleaner', 'stranger_office', 'crowd_woman']);
const VOICED = { scream: 'scream', gasp: 'gasp' };
// how many recordings there are of each (public/sfx/<kind>_<f|m>_<n>.mp3, tools/sfx/voices.py). Each person keeps one
// voice: the same scream every time, a different one from the person beside them. The boy has none.
const TAKES = { scream_f: 3, scream_m: 2, gasp_f: 1, gasp_m: 2 };
function voiceOf(kind, id = '') {
  if (id === 'kid') return null;
  const key = `${kind}_${WOMEN.has(id) ? 'f' : 'm'}`;
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${key}_${1 + (h % TAKES[key])}`;
}

const live = new Set(), spoke = new WeakMap();
let stepped = false, raf = 0, last = 0;
function step(dt) { for (const f of live) { f.tick(dt); if (f.resting) live.delete(f); } }
function loop(now) {
  raf = 0;
  if (stepped) return;
  step(Math.min(0.05, (now - last) / 1000)); last = now;
  if (live.size) raf = requestAnimationFrame(loop);
}

export function readyFace(actor) { return actor && actor.root ? addFace(actor.root, actor.id) : null; }

export function react(actor, how = 'scream', { voice = true, seconds, amount = 1 } = {}) {
  const face = readyFace(actor);
  if (face) {
    face.set(how, amount, seconds ?? (how === 'calm' ? 0.5 : how === 'gasp' ? 0.08 : 0.12));
    live.add(face);
    if (!stepped && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  }
  // one cry at a time from one person
  if (voice && VOICED[how] && actor && actor.root) {
    const now = performance.now();
    const take = voiceOf(VOICED[how], actor.id);
    if (take && now - (spoke.get(actor.root) || -1e9) > 1500) { spoke.set(actor.root, now); sound.play(take); }
  }
  return face;
}

export function tickFaces(dt) { stepped = true; step(dt); }

// Other parts of the game can ask for a face without importing this file (the leads' talk after a vision does):
//   window.dispatchEvent(new CustomEvent('bat:react', { detail: { actor, expression, secs, voice } }))
// The actor eases into the expression and, when secs is given, back to calm after that long. No voice unless asked:
// whoever sends this is usually already speaking.
const back = new WeakMap();
if (typeof window !== 'undefined') {
  window.addEventListener('bat:react', (e) => {
    const { actor, expression = 'fear', secs, voice = false } = e.detail || {};
    if (!actor || !actor.root) return;
    clearTimeout(back.get(actor.root));
    react(actor, expression, { voice });
    if (secs > 0 && expression !== 'calm') back.set(actor.root, setTimeout(() => react(actor, 'calm'), secs * 1000));
  });
}
