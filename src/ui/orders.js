import './orders.css';
import { alone, leadName } from '../engine/alone.js';

// Playing alone, your partner is the other lead, and you never do their part for them: you tell them what to do, or
// they ask you first and you answer. (Owner, 13 Dec: "we just tell them do this do that, or the partner asks shall i
// do this, and you say yes or no".)
//
// const orders = makeOrders();
// orders.ask({ who: 'Tanu', said: 'Shall I hold the door release?', yes() {}, no() {}, secs: 9 })
//     1 (or Y) says yes, 2 says no (N is the notebook's, src/ui/clues.js). Left unanswered for `secs`, it counts as no and they do not ask that again.
// orders.menu({ who: 'Tanu', options: [{ text: 'Hold the door release', go() {} }] })
//     Q opens it, 1 to 4 picks, Q or Esc shuts it.
// each frame: orders.step(input) (returns true when it took a key this frame); orders.tick(dt) runs the ask's clock.
// The game goes on while either is up: you can still walk and look. E stays yours.
export function makeOrders() {
  const el = document.createElement('div');
  el.id = 'm-orders'; el.hidden = true;
  el.innerHTML = '<p class="o-said"><span class="o-who"></span> <span class="o-line"></span></p><ol></ol><i class="o-time"></i>';
  (document.getElementById('mission') || document.body).appendChild(el);
  const who = el.querySelector('.o-who'), line = el.querySelector('.o-line'), list = el.querySelector('ol'), bar = el.querySelector('.o-time');
  let cur = null;
  const row = (key, text) => { const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = key; li.append(b, text); return li; };
  function show(c, head, rows) {
    cur = c; who.textContent = alone() ? leadName() : c.who;   // solo, one lead: your own lead asks you line.textContent = head;
    list.replaceChildren(...rows.map(([k, t]) => row(k, t)));
    el.dataset.kind = c.kind; el.hidden = false; bar.style.transform = 'scaleX(1)';
  }
  const api = {
    get isOpen() { return !!cur; },
    get kind() { return cur ? cur.kind : null; },
    get current() { return cur; },
    ask(c) {
      if (cur && cur.kind === 'menu') return false;   // you are giving an order: they wait for it
      const q = { kind: 'ask', secs: 9, left: c.secs || 9, ...c };
      show(q, c.said, [['1', c.yesText || 'Yes'], ['2', c.noText || 'No']]);
      return true;
    },
    menu(c) {
      const opts = (c.options || []).filter(Boolean).slice(0, 4);
      if (!opts.length) return false;
      show({ kind: 'menu', ...c, options: opts }, c.said || 'Tell them:', opts.map((o, i) => [String(i + 1), o.text]));
      return true;
    },
    close() { cur = null; el.hidden = true; },
    tick(dt) {
      if (!cur || cur.kind !== 'ask') return;
      cur.left -= dt;
      bar.style.transform = `scaleX(${Math.max(0, cur.left / cur.secs)})`;
      if (cur.left <= 0) { const c = cur; api.close(); if (c.no) c.no(true); }
    },
    step(input) {
      if (!cur) return false;
      const c = cur;
      if (c.kind === 'ask') {
        if (input.hit('KeyY') || input.hit('Digit1') || input.hit('Numpad1')) { api.close(); if (c.yes) c.yes(); return true; }
        if (input.hit('Digit2') || input.hit('Numpad2')) { api.close(); if (c.no) c.no(false); return true; }
        return false;
      }
      for (let i = 0; i < c.options.length; i++) if (input.hit('Digit' + (i + 1)) || input.hit('Numpad' + (i + 1))) { api.close(); c.options[i].go(); return true; }
      if (input.hit('KeyQ') || input.hit('Escape')) { api.close(); return true; }
      return false;
    },
  };
  return api;
}
