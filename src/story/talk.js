import * as THREE from 'three';
import { voiceKey } from './voice-key.js';

// Speech bubbles over people's heads. A conversation is a list of [actor, line] played one after another.
// say() queues; a new conversation started with interrupt replaces whatever was being said.
const NAMES = { sam: 'Sam', tanu: 'Tanu', grace: 'Grace' };
export const nameOf = (a) => NAMES[a?.id] || (a?.id ? a.id[0].toUpperCase() + a.id.slice(1) : '');

export function makeTalk(camera) {
  const layer = document.createElement('div');
  layer.id = 'talk';
  document.body.appendChild(layer);
  const v = new THREE.Vector3();
  let queue = [], now = null, wait = 0, voice = null;
  const bubbles = new Map();   // actor -> element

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
    now = item; wait = item.secs;
    const b = bubble(item.actor);
    b.dataset.who = item.actor.id || '';
    b.querySelector('b').textContent = item.name || nameOf(item.actor);
    b.querySelector('p').textContent = item.text;
    b.classList.remove('in'); void b.offsetWidth; b.classList.add('in');
    b.hidden = false;
    // the spoken line, if its file exists (public/voices/<who>/<key>.mp3, made by tools/voices.mjs); the bubble stays while it plays
    voice = new Audio(`/voices/${item.actor.id}/${voiceKey(item.text)}.mp3`);
    voice.volume = 0.95;
    voice.addEventListener('loadedmetadata', () => { if (now === item && Number.isFinite(voice.duration)) wait = Math.max(wait, voice.duration + 0.35); });
    voice.play().catch(() => { /* no file for this line yet: the bubble alone */ });
    if (item.onStart) item.onStart();
  }
  function end() {
    if (voice) { voice.pause(); voice = null; }
    if (now) { const b = bubbles.get(now.actor); if (b) b.hidden = true; }
    now = null;
  }
  const secsFor = (text) => Math.min(5, 1.4 + text.length * 0.045);

  const talk = {
    get busy() { return !!now || queue.length > 0; },
    // lines: [[actor, text, opts?], ...]
    say(lines, { interrupt = false } = {}) {
      if (interrupt) { queue = []; end(); }
      for (const [actor, text, o = {}] of lines) if (actor && text) queue.push({ actor, text, secs: o.secs || secsFor(text), name: o.name, onStart: o.onStart });
    },
    stop() { queue = []; end(); },
    tick(dt) {
      if (now) { wait -= dt; if (wait <= 0) end(); }
      if (!now && queue.length) start(queue.shift());
      const w = window.innerWidth, h = window.innerHeight;
      for (const [actor, b] of bubbles) {
        if (b.hidden) continue;
        v.copy(actor.root.position); v.y += (actor.height || 1.75) + 0.28;
        v.project(camera);
        const off = v.z > 1 || !actor.root.visible;
        b.style.visibility = off ? 'hidden' : 'visible';
        const x = Math.min(w - 140, Math.max(140, (v.x + 1) / 2 * w)), y = Math.max(70, (1 - v.y) / 2 * h);
        b.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    },
    show(on) { layer.hidden = !on; if (!on) talk.stop(); },
  };
  return talk;
}
