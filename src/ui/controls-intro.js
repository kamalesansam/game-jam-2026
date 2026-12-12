import { access } from './access.js';

// The controls, taught once at the start of level 1: one instruction at a time, bottom left, set like the lobby
// (Barlow, square keys, a dark strip with the red bar down its left). A step that asks you to do something waits until
// you have done it (or a while has gone by); the last two are only read. It plays the first time a browser reaches the
// cracked glass, and again with ?controls in the address. On two laptops each player gets their own.
//
// const intro = makeControlsIntro(input);
// intro.start()            // shows step 1 (does nothing if this browser has seen it, unless ?controls)
// intro.did('use')         // the level says E was used on someone
// intro.tick(dt)           // each frame the level runs; returns true while it is on screen
// intro.end()              // the night moved on: take it down and count it as seen
const STORE = 'bat.controls';
const STEPS = [
  { id: 'move', head: 'Move', keys: ['W', 'A', 'S', 'D'], text: 'Walk. The arrow keys work too.', wait: 14 },
  { id: 'look', head: 'Look', keys: ['Mouse'], text: 'Move the mouse to look around. Click the screen if the view does not turn.', wait: 14 },
  { id: 'use', head: 'Bring people', keys: ['E'], text: 'Walk up to someone and press E. They come with you. E again and they wait.', wait: 26 },
  { id: 'talk', head: 'Talk', keys: ['1', '2', '3'], text: 'When someone talks to you, press a number to pick your answer.', wait: 5.5 },
  { id: 'pause', head: 'Pause', keys: ['Esc'], text: 'Pauses the game and shows the menu.', wait: 4 },
];
const DONE_HOLD = 0.7;   // seconds a step stays up, marked done, before the next

export function makeControlsIntro(input) {
  const el = document.createElement('div');
  el.id = 'm-controls'; el.hidden = true; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<p class="k-head"><span class="k-step"></span><span class="k-name"></span></p><p class="k-row"><span class="k-keys"></span><span class="k-text"></span></p>';
  (document.getElementById('mission') || document.body).appendChild(el);
  const stepEl = el.querySelector('.k-step'), nameEl = el.querySelector('.k-name'), keysEl = el.querySelector('.k-keys'), textEl = el.querySelector('.k-text');

  const st = { on: false, i: -1, t: 0, doneT: -1, moved: 0, looked: 0 };
  // mouse travel only counts while it turns the view: pointer locked, or dragging with a button down
  let held = false;
  window.addEventListener('mousedown', () => { held = true; });
  window.addEventListener('mouseup', () => { held = false; });
  window.addEventListener('mousemove', (e) => {
    if (!st.on || STEPS[st.i]?.id !== 'look') return;
    if (document.pointerLockElement || held) st.looked += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
  });

  const seen = () => { try { return localStorage.getItem(STORE) === '1'; } catch { return false; } };
  const remember = () => { try { localStorage.setItem(STORE, '1'); } catch { /* storage off: it shows again next time */ } };

  function show(i) {
    st.i = i; st.t = 0; st.doneT = -1;
    const s = STEPS[i];
    stepEl.textContent = `${i + 1} / ${STEPS.length}`;
    nameEl.textContent = s.head;
    keysEl.replaceChildren(...s.keys.map((k) => { const b = document.createElement('kbd'); b.className = 'play-kbd'; b.textContent = access.show(k); if (b.textContent.length > 1) b.dataset.wide = ''; return b; }));
    textEl.textContent = access.say(s.text);
    el.dataset.done = 'false';
    el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';   // each step slides in afresh
  }
  function finish() { st.on = false; el.hidden = true; remember(); }

  return {
    el,
    get on() { return st.on; },
    get step() { return st.on ? STEPS[st.i].id : null; },
    start() {
      if (st.on) return;   // a restart while it is still up: carry on from where it is
      const force = new URLSearchParams(location.search).has('controls');
      if (seen() && !force) return;
      st.on = true; st.moved = 0; st.looked = 0; show(0);
    },
    did(id) { if (st.on && STEPS[st.i].id === id && st.doneT < 0) { st.doneT = 0; el.dataset.done = 'true'; } },
    tick(dt) {
      if (!st.on) return false;
      const s = STEPS[st.i];
      st.t += dt;
      if (st.doneT < 0) {
        if (s.id === 'move' && input.axis().any) { st.moved += dt; if (st.moved > 0.8) this.did('move'); }
        if (s.id === 'look' && st.looked > 260) this.did('look');
        if (st.t > s.wait) { st.doneT = DONE_HOLD; }   // not done, but time to move on: no tick mark for it
      } else st.doneT += dt;
      if (st.doneT >= DONE_HOLD) { if (st.i + 1 < STEPS.length) show(st.i + 1); else finish(); }
      return st.on;
    },
    end() { if (st.on) finish(); },
  };
}
