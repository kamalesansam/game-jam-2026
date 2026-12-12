// Coins: earned by stopping small beginnings. Kept in localStorage 'bat.coins' so the menu wallet shows them too.
import { sound } from '../engine/sound.js';
const KEY = 'bat.coins';
const listeners = new Set();
let pill = null;

function read() { try { const v = Number(JSON.parse(localStorage.getItem(KEY))); return Number.isFinite(v) ? v : 0; } catch { return 0; } }
let total = read();

export const coins = {
  get total() { return total; },
  add(n, why = '') {
    total += n;
    try { localStorage.setItem(KEY, JSON.stringify(total)); } catch { /* memory only */ }
    sound.play('coin');
    for (const f of listeners) f(total, n, why);
    window.dispatchEvent(new CustomEvent('bat:coins', { detail: { total, add: n, why } }));
  },
  // spends n coins if there are that many; the counter, the wallet and the menu see it at once
  spend(n, why = '') {
    if (total < n) return false;
    total -= n;
    try { localStorage.setItem(KEY, JSON.stringify(total)); } catch { /* memory only */ }
    for (const f of listeners) f(total, -n, why);
    window.dispatchEvent(new CustomEvent('bat:coins', { detail: { total, add: -n, why } }));
    return true;
  },
  on(f) { listeners.add(f); return () => listeners.delete(f); },
  // the counter in the top right corner of a level, with a "+20" that floats up when coins come in
  pill() {
    if (pill) return pill;
    pill = document.createElement('div');
    pill.id = 'coins';
    pill.innerHTML = '<i class="coin" aria-hidden="true"></i><b></b><span class="gain" aria-live="polite"></span>';
    document.body.appendChild(pill);
    const b = pill.querySelector('b'), gain = pill.querySelector('.gain');
    b.textContent = String(total);
    coins.on((t, n, why) => {
      b.textContent = String(t);
      gain.textContent = `${n < 0 ? '-' : '+'}${Math.abs(n)}${why ? ' ' + why : ''}`;
      pill.classList.remove('pop'); void pill.offsetWidth; pill.classList.add('pop');
    });
    return pill;
  },
  show(on) { coins.pill().hidden = !on; },
};
