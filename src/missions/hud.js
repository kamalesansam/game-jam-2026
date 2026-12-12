// Words on screen for a mission: clock, key line, tips, labels over places in the room, the card and the result.
import { dress, keycaps } from '../ui/bigcard.js';
import { partnerText as pt } from '../net/player.js';   // in a co-op room "your partner" reads as their name

export function makeHud(camera) {
  const root = document.createElement('div');
  root.id = 'mission';
  root.innerHTML = `
    <p id="m-clock" aria-live="off"></p>
    <p id="m-keys"></p>
    <p id="m-tip" role="status"></p>
    <div id="m-card" hidden><p class="m-big"></p><p class="m-small"></p></div>
    <div id="m-result" hidden><p class="m-big"></p><p class="m-small"></p></div>
    <div id="m-labels"></div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector(id);
  const labels = new Map();
  let tipUntil = 0, keysUntil = 0, now = 0;
  const hud = {
    root,
    clock(text) { $('#m-clock').textContent = text; },
    keys(text, seconds = 10) { keycaps($('#m-keys'), pt(text)); keysUntil = now + seconds; $('#m-keys').classList.remove('gone'); },
    tip(text, seconds = 4) { keycaps($('#m-tip'), pt(text)); tipUntil = now + seconds; },   // (key names in it are drawn as keys)
    // a card and a result are dressed by src/ui/bigcard.js: the big line slams in, the thread runs under it. tone is
    // 'title' | 'fail' | 'plain' | 'calm'; left out, it is read from the words (a time first is a title, "again" a miss).
    card(big, small, tone) { const c = $('#m-card'); big = pt(big); small = pt(small || ''); if (big && c.children[0].textContent !== big) c.children[0].textContent = big; dress(c, big, small, tone); },
    result(big, small, dark = false, tone) {
      const c = $('#m-result'); if (big) { c.classList.toggle('dark', dark); if (c.children[0].textContent !== big) c.children[0].textContent = big; }
      dress(c, big, small || '', tone);   // (shows it, or sends it away and then hides it)
    },
    // a label pinned to a point in the room
    label(id, text, pos, kind = '') {
      let el = labels.get(id);
      if (!el) { el = document.createElement('p'); el.className = 'm-label'; $('#m-labels').appendChild(el); labels.set(id, el); }
      el.textContent = text; el.dataset.kind = kind; el._pos = pos; el.hidden = false;
    },
    unlabel(id) { const el = labels.get(id); if (el) el.hidden = true; },
    clearLabels() { for (const el of labels.values()) el.hidden = true; },
    tick(dt, v) {
      now += dt;
      if (tipUntil && now > tipUntil) { keycaps($('#m-tip'), ''); tipUntil = 0; }
      if (keysUntil && now > keysUntil) { $('#m-keys').classList.add('gone'); keysUntil = 0; }
      const w = window.innerWidth, h = window.innerHeight;
      for (const el of labels.values()) {
        if (el.hidden) continue;
        v.fromArray(el._pos).project(camera);
        const behind = v.z > 1;
        el.style.visibility = behind ? 'hidden' : 'visible';
        el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)`;
      }
    },
    show(on) { root.hidden = !on; },
  };
  return hud;
}
