// The home screen, its menus, the intro and the cursor. Loaded by index.html next to src/main.js.
// It talks to the game only through window.__game (walk, show, mission.stop) and exposes window.__home.
import './menu.css';
import { makeCursor } from './cursor.js';

const MISSIONS = [{ id: 1, name: 'The cafe kitchen', who: 'Grace', time: '11:20 PM' }];
const INTRO = { src: '/intro/intro.mp4', poster: '/home/skywalk.jpg' };
const LEADS = [
  { id: 'sam', name: 'Sam', img: '/home/lead-sam.jpg' },
  { id: 'tanu', name: 'Tanu', img: '/home/lead-tanu.jpg' },
];
const DEFAULTS = { master: 80, music: 60, effects: 80, sensitivity: 50, quality: 'high', reducedMotion: false, font: 'archivo' };

// storage that survives in-app browsers with storage switched off
const store = {
  get(k, d) { try { const v = localStorage.getItem('bat.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bat.' + k, JSON.stringify(v)); } catch { /* kept in memory only */ } },
};
const settings = { ...DEFAULTS, ...store.get('settings', {}) };
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => settings.reducedMotion || motionQuery.matches;
window.__settings = settings;

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
    else if (k === 'text') n.textContent = v;
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c);
  return n;
};
const item = (label, sub, fn, disabled = false) =>
  el('button', { class: 'item', type: 'button', disabled, on: { click: fn } }, el('span', { text: label }), sub ? el('small', { text: sub }) : null);
const back = (to) => el('button', { class: 'back', type: 'button', text: 'Back', on: { click: to } });

const root = el('div', { id: 'home', 'data-font': settings.font, role: 'dialog', 'aria-label': 'By a Thread' });
const bg = el('img', { class: 'bg', src: '/home/skywalk.jpg', alt: 'A glass skywalk at night in the rain. A red clock above the far door reads 11:11.' });
const panel = el('div', { class: 'panel' });
root.append(bg, el('div', { class: 'shade' }), panel);
document.body.append(root);
const cursor = makeCursor(root, reduced);

const state = { mode: 'solo', lead: store.get('lead', 'sam'), mission: 1 };

function screen(...kids) {
  panel.replaceChildren(...kids);
  const first = panel.querySelector('button:not([disabled]), input');
  if (first) first.focus({ preventScroll: true });
}

function title() {
  const svg = '<svg class="thread" viewBox="0 0 200 6" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3 C40 1, 70 5, 110 3 S170 1, 192 3 M192 3 l6 -2 M192 3 l7 1 M192 3 l5 3" stroke="#d8392b" stroke-width="1.5" fill="none"/></svg>';
  const h = el('h1', { text: 'By a Thread' });
  const wrap = el('div', {}, h); wrap.insertAdjacentHTML('beforeend', svg);
  return wrap;
}

// ------------------------------------------------------------------ screens
function home() {
  const saved = store.get('progress', null);
  screen(
    title(),
    el('nav', { 'aria-label': 'Main menu' },
      saved ? item('Continue', `Mission ${saved.mission}, ${MISSIONS.find((m) => m.id === saved.mission)?.name.toLowerCase() || ''}`, () => start(saved.mission, false))
            : item('Continue', 'Nothing saved yet', null, true),
      item('New game', 'Alone, or with a partner', modePick),
      item('Play together', 'Host a room or join one with a code', together),
      item('Missions', `${MISSIONS.length} of 5 ready`, missions),
      item('Settings', null, settingsScreen),
      item('How to play', null, howTo),
      item('Credits', null, credits),
    ),
  );
}

function modePick() {
  screen(
    el('h2', { text: 'New game' }),
    el('nav', { class: 'list' },
      item('Solo', 'You play one lead. The other follows your call.', () => { state.mode = 'solo'; leadPick(); }),
      item('Together', 'Two laptops, one room code. One of you sees the thread.', () => { state.mode = 'together'; together(); }),
    ),
    back(home),
  );
}

function leadPick() {
  const cards = LEADS.map((l) => {
    const img = el('img', { src: l.img, alt: '' });
    img.addEventListener('error', () => img.removeAttribute('src')); // skeleton colour stays until the render lands
    return el('button', { class: 'who', type: 'button', 'aria-pressed': String(state.lead === l.id), on: { click: () => { state.lead = l.id; store.set('lead', l.id); leadPick(); } } },
      img, el('span', { text: l.name }));
  });
  screen(
    el('h2', { text: 'Who are you?' }),
    el('p', { text: 'Sam sees the thread in mission 1. In solo, the other lead goes where you send them.' }),
    el('div', { class: 'pick' }, cards),
    el('div', { class: 'row' }, el('button', { class: 'primary', type: 'button', text: 'Begin', on: { click: () => intro(() => start(1, true)) } }), back(modePick)),
  );
}

function together() {
  screen(
    el('h2', { text: 'Play together' }),
    el('p', { text: 'Each of you opens the game on your own laptop. One hosts, the other types the code.' }),
    el('nav', { class: 'list' },
      item('Host a room', 'You get a four-letter code to share', host),
      item('Join a room', 'Type the code your partner gives you', join),
    ),
    back(home),
  );
}

function host() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  const copy = el('button', { class: 'back', type: 'button', text: 'Copy code' });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the code to copy it'; }
    setTimeout(() => { copy.textContent = 'Copy code'; }, 2000);
  });
  screen(
    el('h2', { text: 'Your room' }),
    el('p', { class: 'code', text: code, 'aria-label': `Room code ${code.split('').join(' ')}` }),
    copy,
    el('p', { class: 'note', text: 'Waiting for your partner. The room server is still being set up, so for now this code works only on this laptop.' }),
    el('div', { class: 'row' }, el('button', { class: 'primary', type: 'button', text: 'Start without them', on: { click: () => { state.mode = 'solo'; leadPick(); } } }), back(together)),
  );
}

function join() {
  const input = el('input', { type: 'text', id: 'room-code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: 'text' });
  const msg = el('p', { class: 'error', 'aria-live': 'polite' });
  const check = () => {
    const v = input.value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(v)) { msg.innerHTML = `<b>Needs four letters.</b> You typed ${v.length}.`; return false; }
    msg.textContent = ''; return true;
  };
  input.addEventListener('blur', () => { if (input.value) check(); });
  const go = (e) => {
    e.preventDefault();
    if (!check()) return;
    msg.innerHTML = '<b>Could not reach the room server.</b> It is still being set up. Try again later, or play solo.';
  };
  screen(
    el('h2', { text: 'Join a room' }),
    el('form', { on: { submit: go }, novalidate: true, class: 'list' },
      el('label', { for: 'room-code' }, 'Room code', input),
      msg,
      el('div', { class: 'row' }, el('button', { class: 'primary', type: 'submit', text: 'Join' }), back(together)),
    ),
  );
}

function missions() {
  screen(
    el('h2', { text: 'Missions' }),
    el('nav', { class: 'list' }, MISSIONS.map((m) => item(`${m.id}. ${m.name}`, `${m.who}, ${m.time}`, () => start(m.id, true)))),
    el('p', { class: 'note', text: 'The gym, the car park and the studio open as they are finished.' }),
    back(home),
  );
}

function settingsScreen() {
  const save = () => { store.set('settings', settings); root.dataset.font = settings.font; window.dispatchEvent(new CustomEvent('bat:settings', { detail: { ...settings } })); };
  const slider = (key, label) => {
    const out = el('output', { text: String(settings[key]), style: 'font-variant-numeric: tabular-nums; min-width: 3ch; text-align: right;' });
    const r = el('input', { type: 'range', min: '0', max: '100', value: String(settings[key]), id: 's-' + key, on: { input: (e) => { settings[key] = +e.target.value; out.textContent = String(settings[key]); save(); } } });
    return el('div', { class: 'field' }, el('label', { for: 's-' + key, text: label, style: 'font-weight: 400; font-size: 16px;' }), el('div', { class: 'row' }, r, out));
  };
  const seg = (key, label, options) => el('div', { class: 'field' }, el('span', { text: label }),
    el('div', { class: 'seg', role: 'group', 'aria-label': label }, options.map(([v, t]) =>
      el('button', { type: 'button', 'aria-pressed': String(settings[key] === v), text: t, on: { click: () => { settings[key] = v; save(); settingsScreen(); } } }))));
  const check = (key, label) => el('div', { class: 'field' }, el('label', { for: 'c-' + key, text: label, style: 'font-weight: 400; font-size: 16px;' }),
    el('input', { type: 'checkbox', id: 'c-' + key, checked: settings[key], on: { change: (e) => { settings[key] = e.target.checked; save(); } } }));
  screen(
    el('h2', { text: 'Settings' }),
    el('div', { class: 'scroll' },
      slider('master', 'Volume'), slider('music', 'Music'), slider('effects', 'Effects'),
      slider('sensitivity', 'Mouse speed'),
      seg('quality', 'Picture', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]),
      check('reducedMotion', 'Less motion'),
      seg('font', 'Menu type', [['archivo', 'Archivo'], ['plex', 'Plex'], ['barlow', 'Barlow']]),
    ),
    back(home),
  );
}

function howTo() {
  const keys = [
    ['W A S D', 'Walk'], ['Mouse', 'Look'], ['Shift, held', 'See the thread (the seer only)'],
    ['Q', 'Send your partner to a knot'], ['E', 'Cut a knot when it glows'], ['Esc', 'Pause and free the mouse'],
  ];
  screen(
    el('h2', { text: 'How to play' }),
    el('div', { class: 'scroll' },
      el('p', { text: 'Something small is about to start a chain that ends at a person. One of you can see it as a thread of light. Find the two knots on the thread and cut both in the same second.' }),
      el('dl', {}, keys.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
      el('p', { text: 'Cut too early and the chain finds another way. Miss, and time runs back for another try.' }),
    ),
    back(home),
  );
}

function credits() {
  const rows = [
    ['Made by', 'Sam, for Game Jam Hyderabad 2026'],
    ['Engine', 'three.js, Rapier physics, Vite'],
    ['Scenes', 'Built and lit in Blender, rendered in Cycles'],
    ['Models', 'Poly Haven (CC0) and Sketchfab artists (CC BY 4.0), listed by name in CREDITS.md'],
    ['People', 'Microsoft Rocketbox avatars (MIT)'],
    ['Textures', 'Poly Haven and ambientCG (CC0)'],
    ['Type', 'DM Serif Display, Archivo, IBM Plex Sans, Barlow, DSEG7 (SIL Open Font License)'],
    ['AI', 'Code and scene scripts were written with Claude. Every picture is a Blender render of real models.'],
  ];
  screen(
    el('h2', { text: 'Credits' }),
    el('div', { class: 'scroll' }, el('dl', {}, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]))),
    back(home),
  );
}

// ------------------------------------------------------------------ intro and start
function intro(next) {
  const box = el('div', { id: 'intro', role: 'dialog', 'aria-label': 'Intro' });
  const video = el('video', { src: INTRO.src, poster: INTRO.poster, playsinline: true, preload: 'auto' });
  const done = () => { video.pause(); box.remove(); window.removeEventListener('keydown', onKey, true); next(); };
  const onKey = (e) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') done(); };
  const skip = el('button', { class: 'skip', type: 'button', text: 'Skip', on: { click: done } });
  video.addEventListener('ended', done);
  video.addEventListener('error', done); // no intro file yet: go straight on
  box.append(video, skip);
  document.body.append(box);
  window.addEventListener('keydown', onKey, true);
  video.volume = settings.master / 100;
  video.play().catch(() => {});
  skip.focus();
}

function start(id, fresh) {
  const g = window.__game;
  if (!g) { screen(el('h2', { text: 'Still loading the kitchen' }), el('p', { text: 'It takes a few seconds on the first visit. Try again in a moment.' }), back(home)); return; }
  store.set('progress', { mission: id });
  hide();
  // walk() captures the mouse, so it has to run inside a click or key press
  const card = el('div', { id: 'begin' },
    el('button', { class: 'primary', type: 'button', text: 'Click to begin' }));
  card.querySelector('button').addEventListener('click', () => { card.remove(); g.walk(); }, { once: true });
  document.body.append(card);
  card.querySelector('button').focus();
}

function show() {
  const g = window.__game;
  if (g?.play?.active) g.mission?.stop?.();
  if (g?.show) try { g.show('hero'); } catch { /* the hero view is optional */ }
  if (document.pointerLockElement) document.exitPointerLock();
  root.hidden = false; cursor.on(); home();
}
function hide() { root.hidden = true; cursor.off(); }

// while the menu or the begin card is up, the game's own keys (Enter walks, 1 2 3 change the shot) stay quiet.
// Buttons and inputs still work: their default actions do not depend on listeners.
window.addEventListener('keydown', (e) => { if (!root.hidden || document.getElementById('begin') || document.getElementById('intro')) e.stopPropagation(); }, true);

window.__home = { show, hide, settings };
show();
