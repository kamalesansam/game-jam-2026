// What a player sets once and every page keeps: the size of the words over play, colour-safe prompts and their own
// keys. Settings writes them into 'bat.settings' (src/ui/menu.js) and sends 'bat:settings'; this file reads them on
// every page (the menu page and the level pages alike) and puts them on <html>, where access.css picks them up.
//
// Keys: the game reads W A S D, E, Q and R in many places, as e.code and as e.key. A key the player chose is turned
// into the key the game expects before anything else sees it, so no level has to know. The menu keeps its own keys.
import './access.css';
import '../net/player.js';   // on every page: a named player's saves and times are copied online

export const ACTIONS = [
  { id: 'fwd', label: 'Walk forward', code: 'KeyW', desc: 'Walk the way you are looking. The up arrow always works too.' },
  { id: 'left', label: 'Walk left', code: 'KeyA', desc: 'Step to the left. The left arrow always works too.' },
  { id: 'back', label: 'Walk back', code: 'KeyS', desc: 'Step backwards. The down arrow always works too.' },
  { id: 'right', label: 'Walk right', code: 'KeyD', desc: 'Step to the right. The right arrow always works too.' },
  { id: 'use', label: 'Use', code: 'KeyE', desc: 'Use the thing you are looking at: a switch, a lever, a jug, a person.' },
  { id: 'send', label: 'Send your partner', code: 'KeyQ', desc: 'Send the other lead to the thing you are looking at.' },
  { id: 'retry', label: 'Try again', code: 'KeyR', desc: 'After a miss, one more try.' },
];
export const SUBS = { s: 0.88, m: 1, l: 1.25, xl: 1.5 };
// More time: how fast a floor's clock and the lift's clock run down. 1 is the game as designed.
export const PACE = { normal: 1, more: 0.75, most: 0.5 };
const DEFAULT = Object.fromEntries(ACTIONS.map((a) => [a.id, a.code]));
const byDefault = Object.fromEntries(ACTIONS.map((a) => [a.code, a.id]));
// a key that can be given to an action: a letter the game does not keep for itself (F full screen, M menu), Space or Shift
export const canBind = (code) => (/^Key[A-Z]$/.test(code) && code !== 'KeyF' && code !== 'KeyM') || code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight';
export const keyName = (code) => (code.startsWith('Key') ? code.slice(3) : code.startsWith('Shift') ? 'Shift' : code);
const keyOf = (code) => (code.startsWith('Key') ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : 'Shift');

let bind = { ...DEFAULT };
let pace = 1;
function read(v) {
  const k = v && typeof v.keys === 'object' && v.keys ? v.keys : {};
  bind = { ...DEFAULT };
  for (const a of ACTIONS) if (typeof k[a.id] === 'string' && canBind(k[a.id])) bind[a.id] = k[a.id];
  const root = document.documentElement;
  root.dataset.subs = SUBS[v?.subs] ? v.subs : 'm';
  root.dataset.safe = v?.safe ? 'on' : 'off';
  root.dataset.sfxcap = v?.sfxCaps ? 'on' : 'off';
  pace = PACE[v?.pace] || 1;
  window.dispatchEvent(new CustomEvent('bat:access'));
}
export const access = {
  get keys() { return { ...bind }; },
  safe: () => document.documentElement.dataset.safe === 'on',
  // how fast the clocks run down (More time in Settings): a level takes dt * access.pace() off its clock
  pace: () => pace,
  // the key that does `id` now, as it is written on screen ("E", "Space")
  name: (id) => keyName(bind[id] || DEFAULT[id] || ''),
  // what to write where the game says a default key: show('E') is the player's own Use key
  show(letter) { const id = byDefault[`Key${String(letter).toUpperCase()}`]; return id && String(letter).length === 1 ? keyName(bind[id]) : letter; },
  // a sentence that names keys ("press E", "E again"): the same sentence with the player's keys
  say(text) { return String(text).replace(/\b((?:[Pp]ress(?:ing)?|[Hh]old|[Tt]ap) )([WASDEQR])\b|\b([EQR])(?= again\b)/g, (m, lead, k, alone) => (lead ? lead + access.show(k) : access.show(alone))); },
  // a new set of keys from the Keys screen: giving a key that another action holds swaps the two
  set(id, code) {
    const next = { ...bind }, other = ACTIONS.find((a) => a.id !== id && next[a.id] === code);
    if (other) next[other.id] = next[id];
    next[id] = code;
    return Object.fromEntries(Object.entries(next).filter(([k, c]) => c !== DEFAULT[k]));   // only what differs is stored
  },
};
window.__access = access;
import('./sound-caps.js');   // the sounds that matter, written on screen when Sound captions is on

// Picture used to be saved as "high" for everyone; Auto is the default now, so a setting saved before Auto existed
// becomes Auto once (the mark `v` says it has been done)
try {
  const old = JSON.parse(localStorage.getItem('bat.settings') || 'null');
  if (old && !(old.v >= 2)) localStorage.setItem('bat.settings', JSON.stringify({ ...old, quality: old.quality === 'high' ? 'auto' : old.quality, v: 2 }));
} catch { /* storage off */ }
try { read(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { read(null); }
window.addEventListener('bat:settings', (e) => read(e.detail));

// the menus, the begin card, the intro and a text box keep their own keys
const menuUp = () => { const h = document.getElementById('home'); return (h && !h.hidden) || document.getElementById('begin') || document.getElementById('intro') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || ''); };
function remap(e) {
  if (!e.isTrusted || e.metaKey || e.ctrlKey || e.altKey || menuUp()) return;
  const id = Object.keys(bind).find((k) => bind[k] === e.code);
  const to = id ? DEFAULT[id] : null;
  if (to === e.code) return;                       // a key that still does what the game expects
  if (!to && !byDefault[e.code]) return;           // not one of ours
  e.stopImmediatePropagation();                    // the game never sees the key as it was pressed
  if (!to) { e.preventDefault(); return; }         // a default key that was given away and does nothing now
  const twin = new KeyboardEvent(e.type, { key: keyOf(to), code: to, repeat: e.repeat, shiftKey: e.shiftKey && !e.code.startsWith('Shift'), bubbles: true, cancelable: true, composed: true });
  if (!(e.target || window).dispatchEvent(twin)) e.preventDefault();
}
window.addEventListener('keydown', remap, true);
window.addEventListener('keyup', remap, true);

// ---- levels beaten. A level page calls beaten(id) when its person is saved; the menu opens the level select on it.
export const beatenLevels = () => { try { const v = JSON.parse(localStorage.getItem('bat.saved')); return Array.isArray(v) ? v : []; } catch { return []; } };
export function beaten(id, secs) {
  try { const got = beatenLevels(); if (!got.includes(id)) localStorage.setItem('bat.saved', JSON.stringify([...got, id])); } catch { /* storage off: this visit only */ }
  window.dispatchEvent(new CustomEvent('bat:beaten', { detail: { id, secs } }));   // src/net/player.js logs the save for a named player
}
