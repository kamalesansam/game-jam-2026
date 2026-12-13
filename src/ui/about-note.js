// The note after the opening, for the judges: what the game is about. It names the jam's theme, "Small beginnings", says
// how the team turned it round (a small beginning that ends in disaster, stopped by something just as small) and what
// the player does, in a few lines over the home screen. Shown once a visit, then the lobby; Enter, Space, Escape or a
// click closes it. Brought over from Tanu's branch (tx4nu-dev, src/ui/about-note.js), wording fitted to this game.
// When: on the home page, once the opening (src/intro) is over and the loading screen has gone (loader.js onScreen).
// A visit with no opening (reduced motion, data saver) still gets it once. Never on a level page.
// index.html loads this file before the menu, so its key handlers run ahead of the menu's.
// Checks: ?noabout keeps it away; window.__aboutNote is 'up' while it shows and 'done' after; it fires
// 'bat:about-note-done' when it closes.
import './about-note.css';
import { onScreen } from './loader.js';

const KEY = 'bat.aboutNote';
const COPY = {
  kicker: 'About the game',
  lead: 'The theme',
  theme: 'Small Beginnings',
  // a line is a list of pieces; a piece in [brackets] is set brighter
  body: [
    ['This game was made for the theme ', ['Small beginnings'], '. Most small beginnings grow into something good. We looked the other way: every disaster starts small too.'],
    ['A drip on a floor. A spark by a pan. One sign working loose. Nobody notices, and by the end of the night nobody can stop it.'],
    ['So the game shows you the ending first, a vision of how the night goes wrong, then sends you back to its small beginning. Break the chain there, with something just as small: a flick, a turn of a tap, a word to the right person.'],
  ],
  close: 'Death always starts small. So can you.',
  go: 'Continue',
};
const OPEN_FOR = 700;   // ms the note must have been up before a key or click can close it: the key that skipped the intro must not close it too

export const aboutDue = () => { try { return !sessionStorage.getItem(KEY); } catch { return true; } };
let up = null;

// While the note is up the keys are its own, so the menu behind does not move or start a game. The menu listens on
// the window in the capture phase too, and listeners there run in the order they were added, so these are added now,
// as the page loads (this file is loaded by the title intro, ahead of the menu), and only act while a note is up.
let live = null;    // the key handler of the note on screen
let closedBy = '';  // the key that closed it: its release belongs to the note as well (Space acts on release)
function keys(e) {
  if (live) { live(e); return; }
  if (closedBy && e.type === 'keyup' && e.key === closedBy) { closedBy = ''; e.stopImmediatePropagation(); e.preventDefault(); }
}
for (const type of ['keydown', 'keypress', 'keyup']) addEventListener(type, keys, true);

const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

// showAbout({ delay, again }) puts the note up once the loading screen has gone and `delay` ms have passed, and
// resolves when it is closed (false at once if it was already shown this visit, unless `again`).
// The first visit asks for a nickname first (src/ui/menu.js askNameOnce); the note waits until it is answered
// (owner, 13 Dec: "after the name entry, only then the note will come"). If no name page turns up, it does not wait.
function nameFirst() {
  let due = false;
  try { due = !localStorage.getItem('bat.asked') && !localStorage.getItem('bat.player') && !new URLSearchParams(location.search).has('noname'); } catch { due = false; }
  if (document.querySelector('#first-name-page:not([hidden])')) due = true;   // the page is up: wait for its answer
  if (!due) return Promise.resolve();
  return new Promise((resolve) => {
    addEventListener('bat:name-done', () => resolve(), { once: true });
    setTimeout(() => { if (!document.getElementById('first-name-page')) resolve(); }, 4000);
  });
}

export function showAbout({ delay = 0, again = false } = {}) {
  if (up) return up;
  if (new URLSearchParams(location.search).has('noabout')) return Promise.resolve(false);
  if (!again && !aboutDue()) return Promise.resolve(false);
  try { sessionStorage.setItem(KEY, '1'); } catch { /* storage off */ }

  const el = make('div'); el.id = 'about-note';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', COPY.kicker);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) el.classList.add('still');
  const sheet = make('div', 'an-sheet');
  const ns = 'http://www.w3.org/2000/svg';
  const thread = document.createElementNS(ns, 'svg'); thread.setAttribute('class', 'an-thread'); thread.setAttribute('viewBox', '0 0 400 20'); thread.setAttribute('preserveAspectRatio', 'none'); thread.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path'); path.setAttribute('pathLength', '1');
  path.setAttribute('d', 'M2 10 C 60 -4, 110 24, 170 10 S 280 -4, 330 10 S 380 16, 398 9');
  thread.append(path);
  const body = make('div', 'an-body');
  for (const line of COPY.body) {
    const p = make('p');
    for (const piece of line) p.append(Array.isArray(piece) ? make('strong', '', piece[0]) : piece);
    body.append(p);
  }
  const go = make('p', 'an-go'); go.append(make('span', 'an-key', 'Enter'), COPY.go);
  sheet.append(make('p', 'an-kicker', COPY.kicker), make('p', 'an-lead', COPY.lead), make('h2', 'an-theme', COPY.theme), thread, body, make('p', 'an-close', COPY.close), go);
  el.append(sheet);
  // each part comes in a beat after the one before it (about-note.css reads --i)
  [...sheet.children].flatMap((c) => (c === body ? [...c.children] : [c])).forEach((c, i) => c.style.setProperty('--i', i));

  window.__aboutNote = 'up';
  up = new Promise((resolve) => {
    let shownAt = 0, closed = false;
    const close = (key = '') => {
      if (closed || !shownAt || performance.now() - shownAt < OPEN_FOR) return;
      closed = true; closedBy = key;
      el.classList.add('out');
      setTimeout(() => {
        el.remove(); up = null; live = null; window.__aboutNote = 'done';
        dispatchEvent(new CustomEvent('bat:about-note-done'));
        resolve(true);
      }, el.classList.contains('still') ? 0 : 340);
    };
    // browser shortcuts and F (full screen, the menu's own key) pass; every other key stops here
    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key) || e.key === 'f' || e.key === 'F') return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (e.type === 'keyup' && e.key === closedBy) closedBy = '';
      if (e.type === 'keydown' && !e.repeat && ['Enter', ' ', 'Spacebar', 'Escape'].includes(e.key)) close(e.key);
    }
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      // a click closes it; nothing reaches the menu behind, and the menu's chosen button keeps the focus
      el.addEventListener(type, (e) => { e.stopPropagation(); if (type === 'click') close(); if (type === 'contextmenu' || type === 'mousedown') e.preventDefault(); }, { passive: type === 'wheel' });
    }
    // not over the loading screen: wait for it to leave (it is long gone after an intro that played)
    const loading = () => { const b = document.getElementById('boot'); return !!b && b.isConnected && !b.classList.contains('leaving'); };
    const show = () => {
      document.body.append(el);
      live = onKey;
      setTimeout(() => { void el.offsetWidth; el.classList.add('on'); shownAt = performance.now(); }, Math.max(0, delay));
    };
    if (!loading()) show();
    else { const wait = setInterval(() => { if (!loading()) { clearInterval(wait); show(); } }, 150); }
  });
  return up;
}

// The home page only: no query, or only the opening's own (?intro=1). A level page (?level=2 and the rest) never gets it.
const q = new URLSearchParams(location.search);
const home = [...q.keys()].every((k) => k.startsWith('intro'));
if (home && !q.has('noabout') && aboutDue()) {
  // a beat in the lobby after the opening has played out, at once when there was none
  const played = /^play/.test(document.documentElement.dataset.intro || '');
  onScreen.then(nameFirst).then(() => showAbout({ delay: played ? 900 : 0 })).catch((e) => console.error('[about note]', e));
}
