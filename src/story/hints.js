// Hints for the mystery levels. They are quiet, and they escalate only when the player stalls.
// A hint is never a task list and never a label.
//   arm(id, clues)              clues in the order to reach them: {id, at?: [x, y, z], who?: actor, texts: [vague, clearer, near]}
//   update(dt, camera?)         once a frame; pass the camera too, so the point marker can be placed
//   progress()                  real progress: resets the timer and the escalation
//   solve(id)                   that clue is done; the next clue arms itself
//   show(text, {who, at, id})   a one-off line (spoken if who is set); with an id it shows only once
//   clear()                     hides everything and disarms
import * as THREE from 'three';
import { voiceKey } from './voice-key.js';

const STAGES = [25, 55, 90];      // seconds without progress before texts[0], texts[1], texts[2]
const LINE_SECS = 6.5;            // how long a line stays on screen
const SHOW_MARK_SECS = 7;         // how long a one-off marker stays

const CSS = `
#hint-line{position:fixed;left:50%;bottom:112px;transform:translateX(-50%);max-width:min(680px,86vw);padding:10px 16px 11px;background:rgba(10,10,12,.72);border-left:2px solid #c8242b;color:#e8e5de;font:500 17px/1.4 Archivo,system-ui,sans-serif;opacity:0;transition:opacity .6s ease;pointer-events:none;z-index:40}
#hint-line.on{opacity:1}
#hint-mark{position:fixed;left:0;top:0;width:12px;height:12px;margin:-6px 0 0 -6px;border:1px solid rgba(214,212,206,.7);border-radius:50%;opacity:0;transition:opacity .8s ease;pointer-events:none;z-index:39}
#hint-mark.on{opacity:.8}
`;

let clues = [], solved = new Set(), shown = new Set();
let stage = -1, idle = 0;
let lineEl = null, markEl = null, lineLeft = 0, markAt = null, markLeft = 0, voice = null, cam = null;

function dom() {
  if (lineEl) return;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  lineEl = document.createElement('div'); lineEl.id = 'hint-line';
  markEl = document.createElement('div'); markEl.id = 'hint-mark';
  document.body.append(lineEl, markEl);
}

function current() { return clues.find((c) => !solved.has(c.id)) || null; }

function say(who, text) {
  if (voice) { voice.pause(); voice = null; }
  if (!who || !who.id || !text) return;
  voice = new Audio(`/voices/${who.id}/${voiceKey(text)}.mp3`);
  voice.volume = 0.95;
  voice.addEventListener('error', () => console.warn('[hints] no voice file', voice && voice.src));
  voice.play().catch(() => { /* blocked or missing: the line still shows */ });
}

function line(text, who) {
  dom();
  lineEl.textContent = text;
  lineEl.classList.add('on');
  lineLeft = LINE_SECS;
  say(who, text);
}

function mark(at, secs) {
  markAt = at || null;
  markLeft = at ? secs : 0;
  dom();
  if (!markAt) markEl.classList.remove('on');
}

function placeMark() {
  if (!markAt || !cam) { if (markEl) markEl.classList.remove('on'); return; }
  const v = new THREE.Vector3(markAt[0], markAt[1], markAt[2]).project(cam);
  const on = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
  markEl.classList.toggle('on', on);
  markEl.style.left = (((v.x + 1) / 2) * window.innerWidth).toFixed(1) + 'px';
  markEl.style.top = (((1 - v.y) / 2) * window.innerHeight).toFixed(1) + 'px';
}

export const hints = {
  arm(_levelId, list = []) {
    clues = list.slice();
    solved = new Set();
    shown = new Set();
    stage = -1;
    idle = 0;
  },

  update(dt = 0, camera) {
    if (camera) cam = camera;
    if (lineLeft > 0) { lineLeft -= dt; if (lineLeft <= 0 && lineEl) lineEl.classList.remove('on'); }
    if (markLeft > 0 && markAt) { markLeft -= dt; if (markLeft <= 0) mark(null, 0); }
    const c = current();
    if (c) {
      idle += dt;
      let s = -1;
      STAGES.forEach((t, i) => { if (idle >= t) s = i; });
      if (s > stage) {
        stage = s;
        const texts = c.texts || [];
        const text = texts[Math.min(s, texts.length - 1)];
        if (text) line(text, c.who);
        if (s === STAGES.length - 1 && c.at) mark(c.at, Infinity);
      }
    }
    placeMark();
  },

  progress() {
    idle = 0;
    stage = -1;
  },

  solve(id) {
    solved.add(id);
    idle = 0;
    stage = -1;
    mark(null, 0);
  },

  show(text, { who, at, id } = {}) {
    if (id) { if (shown.has(id)) return; shown.add(id); }
    line(text, who);
    if (at) mark(at, SHOW_MARK_SECS);
  },

  clear() {
    clues = [];
    solved = new Set();
    stage = -1;
    idle = 0;
    lineLeft = 0;
    if (lineEl) lineEl.classList.remove('on');
    mark(null, 0);
    if (voice) { voice.pause(); voice = null; }
  },
};
