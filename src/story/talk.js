import * as THREE from 'three';
import { voiceKey } from './voice-key.js';
import { typeOn } from './captions.js';
import { talkCam } from '../cinema/talk-cam.js';
import { speaking, silent } from '../engine/speak.js';
import { alone, isAbsent, speakerFor } from '../engine/alone.js';
import './story.css';

// Speech bubbles over people's heads, with the spoken line. Made by teammate t4nu (branch tx4nu-voice); the voices are
// ElevenLabs files in public/voices/<who>/<key>.mp3, made by tools/voices.mjs from src/story/voice-lines.json.
// A conversation is a list of [actor, line] played one after another. say() queues; interrupt replaces whatever was
// being said; next lets the line being said finish but drops the ones still waiting (they no longer fit what happened).
// The bubble stays up while the line plays, so it doubles as the line's subtitle.
const NAMES = { sam: 'Sam', tanu: 'Tanu', grace: 'Grace' };
export const nameOf = (a) => NAMES[a?.id] || (a?.id ? a.id[0].toUpperCase() + a.id.slice(1) : '');

// how loud a voice plays: the menu's master volume (src/ui/menu.js settings), read once and kept up to date
let volume = 0.8;
try { const v = JSON.parse(localStorage.getItem('bat.settings') || 'null'); if (v && Number.isFinite(v.master)) volume = v.master / 100; } catch { /* default */ }
window.addEventListener('bat:settings', (e) => { if (e.detail && Number.isFinite(e.detail.master)) volume = e.detail.master / 100; });

export function makeTalk(camera) {
  const layer = document.createElement('div');
  layer.id = 'talk';
  document.body.appendChild(layer);
  const v = new THREE.Vector3();
  let queue = [], now = null, wait = 0, voice = null, paused = false;
  const bubbles = new Map();   // actor -> element
  const log = [];              // every line started, for the edge checks: [who, text]

  function bubble(actor) {
    let b = bubbles.get(actor);
    if (!b) {
      b = document.createElement('div'); b.className = 'bubble';
      b.innerHTML = '<b></b><p></p>';
      layer.appendChild(b); bubbles.set(actor, b);
    }
    return b;
  }
  function start(item) {
    now = item; wait = item.secs; item.t = 0;
    const b = bubble(item.actor);
    b.dataset.who = item.actor.id || '';
    b.querySelector('b').textContent = item.name || nameOf(item.actor);
    typeOn(b.querySelector('p'), item.text, Math.min(1.4, 0.25 + item.text.length * 0.022));   // the words type on as the line is said (story.css)
    b.classList.remove('in'); void b.offsetWidth; b.classList.add('in');
    b.hidden = false;
    log.push([item.actor.id, item.text]);
    if (item.on) item.on(Math.max(2.5, item.secs));   // the line has begun: a face to go with it (banter.js)
    // the spoken line, if its file exists; the bubble stays up while it plays
    voice = new Audio(`/voices/${item.actor.id}/${voiceKey(item.text)}.mp3`);
    voice.volume = Math.min(1, Math.max(0, volume * 0.95));
    voice.addEventListener('loadedmetadata', () => { if (now === item && Number.isFinite(voice.duration)) wait = Math.max(wait, voice.duration + 0.35); });
    if (!paused) voice.play().catch(() => { /* no file for this line, or no sound yet: the bubble alone */ });
    // the speaker talks with their hands, head and mouth while the line plays (src/engine/speak.js)
    const said = voice;
    speaking(item.actor, { audio: said, secs: item.secs, text: item.text });
    said.addEventListener('error', () => { if (now === item) speaking(item.actor, { audio: null, secs: item.secs, text: item.text }); });
  }
  function end() {
    if (voice) { voice.pause(); voice = null; }
    if (now) silent(now.actor);
    if (now) { const b = bubbles.get(now.actor); if (b) b.hidden = true; }
    now = null;
  }
  const secsFor = (text) => Math.min(5, 1.4 + text.length * 0.045);
  // A bubble dropped to the bottom sits just above whatever is already docked there (the level's instruction line,
  // a premonition caption, the answers to pick from), so it never covers their words.
  const DOCKED = ['m-tip', 'premo-cap', 'choice'];
  function pinnedY(h) {
    let y = h - 150;
    for (const id of DOCKED) {
      const el = document.getElementById(id);
      if (!el || el.hidden || !el.textContent.trim()) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top - 12 < y) y = r.top - 12;
    }
    return Math.max(70, y);
  }

  const talk = {
    log,
    get busy() { return !!now || queue.length > 0; },
    get line() { return now ? now.text : ''; },
    // lines: [[actor, text, opts?], ...]; opts: secs, name, on(secs) called as the line begins
    say(lines, { interrupt = false, next = false } = {}) {
      if (interrupt || next) queue = [];
      if (interrupt) end();
      for (let [actor, text, o = {}] of lines) {
        if (!actor || !text) continue;
        // solo, one lead: the switched-off lead's lines are your lead's, said to you; their questions back are dropped
        if (alone() && isAbsent(actor)) {
          if (/\?\s*$/.test(text) && lines.length > 1) continue;
          const me = speakerFor(actor);
          if (!me) continue;
          actor = actor.isGroup || actor.root?.isObject3D ? me : { id: me.id, root: { visible: false, position: me.root.position } };
          o = { ...o, name: undefined };
        }
        queue.push({ actor, text, secs: o.secs || secsFor(text), name: o.name, on: o.on });
      }
    },
    stop() { queue = []; end(); },
    // The line being said ends once it has been heard and read, instead of a long hold (a question left up for an
    // answer): the speaker finishes the sentence rather than being cut off. Nothing waiting is said after it.
    settle() {
      queue = [];
      if (!now) return;
      const heard = voice && Number.isFinite(voice.duration) && !voice.ended ? voice.duration - voice.currentTime + 0.35 : 0;
      wait = Math.min(wait, Math.max(heard, secsFor(now.text) - now.t));
    },
    // a paused game holds the line where it is, voice and all
    pause(on) { paused = on; if (voice) { if (on) voice.pause(); else voice.play().catch(() => {}); } },
    tick(dt) {
      if (paused) return;
      if (now) { now.t += dt; wait -= dt; if (wait <= 0) end(); }
      if (!now && queue.length) start(queue.shift());
      const w = window.innerWidth, h = window.innerHeight;
      let floor = null;
      for (const [actor, b] of bubbles) {
        if (b.hidden) continue;
        v.copy(actor.root.position); v.y += (actor.height || 1.75) + 0.28;
        v.project(camera);
        // a speaker out of the picture (behind the camera, off the side, hidden) still gets the words: the bubble
        // drops to the bottom of the screen like a subtitle, without its tail
        // and so does every line while the camera is round in front of a speaker (src/cinema/talk-cam.js): the bubble
        // maths follow the game's camera, not that shot
        const off = talkCam.on || v.z > 1 || !actor.root.visible || Math.abs(v.x) > 1.02 || v.y < -1.02 || v.y > 1.2;
        b.classList.toggle('pinned', off);
        if (off && floor === null) floor = pinnedY(h);
        const x = off ? w / 2 : Math.min(w - 140, Math.max(140, (v.x + 1) / 2 * w)), y = off ? floor : Math.max(70, (1 - v.y) / 2 * h);
        b.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    },
    show(on) { layer.hidden = !on; if (!on) talk.stop(); },
  };
  return talk;
}
