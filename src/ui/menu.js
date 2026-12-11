// The home screen, its menus, the intro and the cursor. Loaded by index.html next to src/main.js.
// It talks to the game only through window.__game (walk, show, mission.stop) and exposes window.__home.
import './menu.css';
import { makeCursor } from './cursor.js';

const MISSIONS = [{ id: 1, name: 'The cafe kitchen', who: 'Grace', time: '11:20 PM', img: '/home/tile-story.jpg' }];
const TOTAL_MISSIONS = 5;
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
const kbd = (k) => el('kbd', { text: k });

// ------------------------------------------------------------------ the shell: backdrop, top bar, stage, key hints
const root = el('div', { id: 'home', 'data-font': settings.font, role: 'dialog', 'aria-label': 'By a Thread' });
const clock = el('span', { class: 'clock', 'aria-hidden': 'true' });
const stage = el('main', { class: 'stage' });
const keys = el('div', { class: 'keys', 'aria-hidden': 'true' });
root.append(
  el('img', { class: 'bg', src: '/home/skywalk.jpg', alt: '' }),
  el('div', { class: 'veil' }),
  el('header', { class: 'top' }, el('p', { class: 'brand', text: 'By a Thread' }), el('div', { class: 'rule' }), clock),
  stage, keys,
);
document.body.append(root);
const cursor = makeCursor(root, reduced);
const applyMotion = () => root.classList.toggle('still', reduced());
applyMotion(); motionQuery.addEventListener('change', applyMotion);

// the clock in the corner is the story's: it counts up from 11:10:51 PM and stops at 11:10:59
const clockStart = performance.now();
function tickClock() {
  const s = Math.min(59, 51 + Math.floor((performance.now() - clockStart) / 1000));
  clock.textContent = `11:10:${String(s).padStart(2, '0')} PM`;
  if (s < 59 && !root.hidden) setTimeout(tickClock, 250);
}

const state = { mode: 'solo', lead: store.get('lead', 'sam'), backTo: null };

function setKeys(list) { keys.replaceChildren(...list.map(([k, t]) => el('span', { class: 'key' }, kbd(k), t))); }
function screen(kids, { backTo = null, hints = [['Enter', 'Select']] } = {}) {
  state.backTo = backTo;
  stage.replaceChildren(...kids);
  setKeys(backTo ? [...hints, ['Esc', 'Back']] : hints);
  const first = stage.querySelector('[data-first]') || stage.querySelector('button:not([disabled]):not(.back), input');
  if (first) first.focus({ preventScroll: true });
}
const backBtn = (to) => el('button', { class: 'back', type: 'button', on: { click: to } }, kbd('Esc'), el('span', { text: 'Back' }));
const crumb = (to, ...path) => el('div', { class: 'bar-top' }, backBtn(to), el('p', { class: 'eyebrow', text: ['Home', ...path].join('  /  ') }));
const panel = (title, right, ...kids) => el('section', { class: 'panel frame' },
  el('div', { class: 'head' }, el('h2', { text: title }), right ? el('span', { class: 'eyebrow', text: right }) : null), ...kids);
const row = (label, sub, fn, { value, disabled, first } = {}) => el('button', { class: 'row', type: 'button', disabled, 'data-first': first || null, on: { click: fn } },
  el('span', { class: 'lab' }, el('span', { text: label }), sub ? el('small', { text: sub }) : null),
  value != null ? el('span', { class: 'val', text: value }) : null);

// ------------------------------------------------------------------ main menu
function tile(cls, { img, title, sub, corner, big }, fn) {
  return el('button', { class: `tile ${cls}${img ? '' : ' text'}`, type: 'button', on: { click: fn } },
    img ? el('img', { src: img, alt: '', loading: 'eager' }) : null,
    img ? el('span', { class: 'shade' }) : null,
    el('span', { class: 'tl' }, el('strong', { text: title }), sub ? el('span', { text: sub }) : null),
    big || null,
    corner ? el('span', { class: 'br', text: corner }) : null,
    el('span', { class: 'bar' }));
}

function home() {
  const saved = store.get('progress', null);
  const m = MISSIONS.find((x) => x.id === (saved?.mission || 1));
  const done = store.get('saved', []).length;
  const big = el('span', { class: 'big' }, `${done} of ${TOTAL_MISSIONS}`, el('small', { text: 'saved' }));
  screen([
    el('div', { class: 'tiles', role: 'menu' },
      tile('t-story', { img: m.img, title: `Mission ${m.id}. ${m.name}`, sub: `${m.who}, ${m.time}`, corner: saved ? 'Continue' : 'Start the story', big },
        () => (saved ? start(m.id) : modePick())),
      tile('t-together', { img: '/home/tile-together.jpg', title: 'Play together', sub: 'Two laptops, one room code', corner: 'Host or join' }, together),
      tile('t-new', { title: 'New game', sub: 'Alone or with a partner' }, modePick),
      tile('t-missions', { img: '/home/tile-missions.jpg', title: 'Missions', sub: `${MISSIONS.length} of ${TOTAL_MISSIONS} open`, corner: 'Choose' }, missions),
      tile('t-howto', { img: '/home/tile-howto.jpg', title: 'How to play', sub: 'Keys and the thread' }, howTo),
      tile('t-settings', { title: 'Settings', sub: 'Sound, mouse, picture' }, settingsScreen),
      tile('t-credits', { title: 'Credits', sub: 'Who made what' }, credits),
    ),
  ], { hints: [['Arrows', 'Move'], ['Enter', 'Select']] });
  stage.querySelector('.t-story').focus({ preventScroll: true });
}

// ------------------------------------------------------------------ new game: mode, then who you are
function modePick() {
  screen([
    crumb(home, 'New game'),
    el('div', { class: 'cols two' },
      panel('New game', 'Step 1 of 2', el('div', { class: 'rows' },
        row('Solo', 'You play one lead. The other follows your call.', () => { state.mode = 'solo'; leadPick(); }, { first: true }),
        row('Together', 'Two laptops, one room code. One of you sees the thread.', () => { state.mode = 'together'; together(); }),
      )),
      el('section', { class: 'panel aside' }, el('div', { class: 'head' }, el('h2', { text: 'Description' })),
        el('div', { class: 'body' }, el('p', { text: 'It is 11:10 at night on a glass skywalk. Four strangers are about to cross it. You have one small thing you can do.' })),
        el('img', { class: 'pic', src: '/home/skywalk.jpg', alt: 'The skywalk at night, with the red clock at 11:11.' })),
    ),
  ], { backTo: home });
}

function leadPick() {
  const cards = LEADS.map((l) => {
    const img = el('img', { src: l.img, alt: '' });
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; }); // the skeleton colour stays until the render lands
    return el('button', { class: 'who', type: 'button', 'aria-pressed': String(state.lead === l.id), 'data-first': state.lead === l.id || null,
      on: { click: () => { state.lead = l.id; store.set('lead', l.id); leadPick(); } } }, img, el('span', { text: l.name }));
  });
  screen([
    crumb(modePick, 'New game', 'Who are you'),
    el('div', { class: 'cols two' },
      panel('Who are you', 'Step 2 of 2', el('div', { class: 'body' }, el('div', { class: 'pick' }, cards))),
      el('section', { class: 'panel aside' }, el('div', { class: 'head' }, el('h2', { text: LEADS.find((l) => l.id === state.lead).name })),
        el('div', { class: 'body' },
          el('p', { text: state.lead === 'sam' ? 'Sam sees the thread in missions 1 and 3.' : 'Tanu sees the thread in missions 2 and 4.' }),
          el('p', { text: 'In solo, the other lead goes where you send them with Q.' }),
          el('div', { class: 'actions' }, el('button', { class: 'primary', type: 'button', text: 'Begin', on: { click: () => intro(() => start(1)) } })))),
    ),
  ], { backTo: modePick, hints: [['Arrows', 'Choose'], ['Enter', 'Select']] });
}

// ------------------------------------------------------------------ play together
function together() {
  screen([
    crumb(home, 'Play together'),
    el('div', { class: 'cols two' },
      panel('Play together', null, el('div', { class: 'rows' },
        row('Host a room', 'You get a four-letter code to share', host, { first: true }),
        row('Join a room', 'Type the code your partner gives you', join),
      )),
      el('section', { class: 'panel aside' }, el('div', { class: 'head' }, el('h2', { text: 'Description' })),
        el('div', { class: 'body' }, el('p', { text: 'Each of you opens the game on your own laptop. One of you sees the thread, the other walks the room with a map. Talk to each other.' })),
        el('img', { class: 'pic', src: '/home/tile-together.jpg', alt: 'Two people in the kitchen with the thread of light between them.' })),
    ),
  ], { backTo: home });
}

function host() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  const copy = row('Copy the code', null, async () => {
    const lab = copy.querySelector('.lab span');
    try { await navigator.clipboard.writeText(code); lab.textContent = 'Copied'; } catch { lab.textContent = 'Select the code to copy it'; }
    setTimeout(() => { lab.textContent = 'Copy the code'; }, 2000);
  }, { first: true });
  screen([
    crumb(together, 'Play together', 'Host'),
    el('div', { class: 'cols one' },
      panel('Your room', 'Waiting',
        el('div', { class: 'body' }, el('p', { class: 'code', text: code, 'aria-label': `Room code ${code.split('').join(' ')}` }),
          el('p', { text: 'The room server is still being set up, so for now this code works only on this laptop.' })),
        el('div', { class: 'rows' }, copy, row('Start without them', 'Play solo for now', () => { state.mode = 'solo'; leadPick(); }))),
    ),
  ], { backTo: together });
}

function join() {
  const input = el('input', { type: 'text', id: 'room-code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const msg = el('p', { class: 'error', 'aria-live': 'polite' });
  const check = () => {
    const v = input.value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(v)) { msg.replaceChildren(el('b', { text: 'Needs four letters.' }), ` You typed ${v.length}.`); return false; }
    msg.textContent = ''; return true;
  };
  input.addEventListener('blur', () => { if (input.value) check(); });
  const go = (e) => {
    e.preventDefault();
    if (!check()) return;
    msg.replaceChildren(el('b', { text: 'Could not reach the room server.' }), ' It is still being set up. Try again later, or play solo.');
  };
  screen([
    crumb(together, 'Play together', 'Join'),
    el('div', { class: 'cols one' },
      panel('Join a room', null, el('form', { class: 'body', on: { submit: go }, novalidate: true },
        el('label', { class: 'lbl', for: 'room-code' }, 'Room code', input), msg,
        el('div', { class: 'actions' }, el('button', { class: 'primary', type: 'submit', text: 'Join' }))))),
  ], { backTo: together, hints: [['Enter', 'Join']] });
}

// ------------------------------------------------------------------ missions
function missions() {
  const desc = el('p', {});
  const pic = el('img', { class: 'pic', alt: '' });
  const showM = (m) => { desc.textContent = `${m.who} works late in the cafe kitchen. A bead of water is about to start something.`; pic.src = m.img; pic.alt = `Mission ${m.id}, ${m.name}`; };
  const rows = MISSIONS.map((m, i) => {
    const r = row(`${m.id}. ${m.name}`, `${m.who}, ${m.time}`, () => start(m.id), { first: i === 0 });
    r.addEventListener('focus', () => showM(m)); r.addEventListener('mouseenter', () => showM(m));
    return r;
  });
  const locked = ['The gym', 'The car park', 'The studio', 'The landing'].map((n, i) => row(`${i + 2}. ${n}`, 'Not open yet', null, { disabled: true }));
  showM(MISSIONS[0]);
  screen([
    crumb(home, 'Missions'),
    el('div', { class: 'cols two' },
      panel('Missions', `${MISSIONS.length} of ${TOTAL_MISSIONS}`, el('div', { class: 'rows' }, rows, locked)),
      el('section', { class: 'panel aside' }, el('div', { class: 'head' }, el('h2', { text: 'Description' })), el('div', { class: 'body' }, desc), pic),
    ),
  ], { backTo: home });
}

// ------------------------------------------------------------------ settings: list, description, summary
const SETTINGS = [
  { group: 'Sound', key: 'master', label: 'Volume', kind: 'num', desc: 'Everything you hear, together.' },
  { group: 'Sound', key: 'music', label: 'Music', kind: 'num', desc: 'The score under the rain.' },
  { group: 'Sound', key: 'effects', label: 'Effects', kind: 'num', desc: 'Rain, steps, the chain as it runs.' },
  { group: 'Controls', key: 'sensitivity', label: 'Mouse speed', kind: 'num', desc: 'How far the view turns when you move the mouse.' },
  { group: 'Picture', key: 'quality', label: 'Picture', kind: 'pick', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], desc: 'Lower it if the game stutters on your laptop. High draws every reflection and the full rain.' },
  { group: 'Picture', key: 'reducedMotion', label: 'Less motion', kind: 'pick', options: [[false, 'Off'], [true, 'On']], desc: 'Stops the drifting backdrop and the trailing thread on the cursor, and cuts instead of sliding.' },
  { group: 'Menus', key: 'font', label: 'Menu type', kind: 'pick', options: [['archivo', 'Archivo'], ['plex', 'Plex'], ['barlow', 'Barlow']], desc: 'The typeface of the menus.' },
];
const fmt = (s) => (s.kind === 'num' ? String(settings[s.key]) : s.options.find(([v]) => v === settings[s.key])[1]);
function step(s, dir) {
  if (s.kind === 'num') settings[s.key] = Math.max(0, Math.min(100, settings[s.key] + dir * 10));
  else { const i = s.options.findIndex(([v]) => v === settings[s.key]); settings[s.key] = s.options[(i + dir + s.options.length) % s.options.length][0]; }
  store.set('settings', settings); root.dataset.font = settings.font; applyMotion();
  window.dispatchEvent(new CustomEvent('bat:settings', { detail: { ...settings } }));
}

function settingsScreen(focusKey = 'master') {
  const desc = el('p', {}); const descHead = el('h2', {});
  const sum = el('dl', { class: 'sum' });
  const drawSum = () => {
    sum.replaceChildren();
    let g = null;
    for (const s of SETTINGS) {
      if (s.group !== g) { g = s.group; sum.append(el('dt', { class: 'group', text: g })); }
      sum.append(el('dt', { text: s.label }), el('dd', { text: fmt(s) }));
    }
  };
  const rows = SETTINGS.map((s) => {
    const val = el('span', { class: 'val' });
    const draw = () => val.replaceChildren(el('i', { text: '‹' }), fmt(s), el('i', { text: '›' }));
    draw();
    const r = el('button', { class: 'row', type: 'button', 'data-key': s.key, 'data-first': s.key === focusKey || null, 'aria-label': `${s.label}: ${fmt(s)}. Left and right arrows change it.` },
      el('span', { class: 'lab' }, el('span', { text: s.label })), val);
    const change = (dir) => { step(s, dir); draw(); drawSum(); r.setAttribute('aria-label', `${s.label}: ${fmt(s)}. Left and right arrows change it.`); };
    r.addEventListener('click', (e) => {
      const box = r.getBoundingClientRect();
      change(e.clientX && e.clientX < box.left + box.width * 0.6 && e.detail ? -1 : 1);
    });
    r._change = change; // called by the window key handler, which sees the arrows first
    const focus = () => { descHead.textContent = s.label; desc.textContent = s.desc; for (const o of rows) o.removeAttribute('aria-current'); r.setAttribute('aria-current', 'true'); };
    r.addEventListener('focus', focus); r.addEventListener('mouseenter', focus);
    return r;
  });
  drawSum();
  screen([
    crumb(home, 'Settings'),
    el('div', { class: 'cols' },
      panel('Settings', null, el('div', { class: 'rows' }, rows)),
      el('section', { class: 'panel aside frame' }, el('div', { class: 'head' }, descHead), el('div', { class: 'body' }, desc),
        el('img', { class: 'pic', src: '/home/tile-story.jpg', alt: 'The cafe kitchen at night.' })),
      el('section', { class: 'panel aside' }, el('div', { class: 'head' }, el('h2', { text: 'Summary' })), el('div', { class: 'body' }, sum),
        el('div', { class: 'rows' }, row('Reset to defaults', null, () => { Object.assign(settings, DEFAULTS); step(SETTINGS[0], 0); settingsScreen(); }))),
    ),
  ], { backTo: home, hints: [['Up Down', 'Move'], ['Left Right', 'Change']] });
}

// ------------------------------------------------------------------ how to play, credits
function howTo() {
  const keysList = [
    ['W A S D', 'Walk'], ['Mouse', 'Look'], ['Shift, held', 'See the thread (the seer only)'],
    ['Q', 'Send your partner to a knot'], ['E', 'Cut a knot when it glows'], ['Esc', 'Pause and free the mouse'],
  ];
  screen([
    crumb(home, 'How to play'),
    el('div', { class: 'cols two' },
      panel('Keys', null, el('dl', { class: 'sum body' }, keysList.flatMap(([k, v]) => [el('dt', { text: v }), el('dd', {}, kbd(k))]))),
      el('section', { class: 'panel aside' }, el('div', { class: 'head' }, el('h2', { text: 'The thread' })),
        el('div', { class: 'body' },
          el('p', { text: 'Something small is about to start a chain that ends at a person. The seer can see it as a thread of light.' }),
          el('p', { text: 'Find the two knots on the thread and cut both in the same second. Too early and the chain finds another way. Miss, and time runs back for another try.' })),
        el('img', { class: 'pic', src: '/home/tile-together.jpg', alt: 'The thread of light running through the kitchen.' })),
    ),
  ], { backTo: home, hints: [] });
}

function credits() {
  const rows = [
    ['Made by', 'Sam, for Game Jam Hyderabad 2026'],
    ['Engine', 'three.js, Rapier physics, Vite'],
    ['Scenes', 'Built and lit in Blender, rendered in Cycles'],
    ['Models', 'Poly Haven (CC0) and Sketchfab artists (CC BY 4.0), each named in CREDITS.md'],
    ['People', 'Microsoft Rocketbox avatars (MIT)'],
    ['Textures', 'Poly Haven and ambientCG (CC0)'],
    ['Type', 'DM Serif Display, Archivo, IBM Plex Sans, Barlow, DSEG7 (SIL Open Font License)'],
    ['AI', 'Code and scene scripts were written with Claude. Every picture is a Blender render of real models.'],
  ];
  screen([
    crumb(home, 'Credits'),
    el('div', { class: 'cols one' },
      panel('Credits', null, el('dl', { class: 'sum body' }, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v, style: 'text-align: left; font-weight: 400;' })])))),
  ], { backTo: home, hints: [] });
}

// ------------------------------------------------------------------ intro and start
function intro(next) {
  const box = el('div', { id: 'intro', role: 'dialog', 'aria-label': 'Intro' });
  const video = el('video', { src: INTRO.src, poster: INTRO.poster, playsinline: true, preload: 'auto' });
  const done = () => { video.pause(); box.remove(); window.removeEventListener('keydown', onKey, true); next(); };
  const onKey = (e) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); done(); } };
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

function start(id) {
  const g = window.__game;
  if (!g) { screen([crumb(home), el('div', { class: 'cols one' }, panel('Still loading', null, el('div', { class: 'body' }, el('p', { text: 'The kitchen takes a few seconds on the first visit. Try again in a moment.' }))))], { backTo: home }); return; }
  store.set('progress', { mission: id });
  hide();
  // walk() captures the mouse, so it has to run inside a click or key press
  const card = el('div', { id: 'begin' }, el('button', { type: 'button', text: 'Click to begin' }));
  card.querySelector('button').addEventListener('click', () => { card.remove(); g.walk(); }, { once: true });
  document.body.append(card);
  card.querySelector('button').focus();
}

function show() {
  const g = window.__game;
  if (g?.play?.active) g.mission?.stop?.();
  if (g?.show) try { g.show('hero'); } catch { /* the hero view is optional */ }
  if (document.pointerLockElement) document.exitPointerLock();
  root.hidden = false; cursor.on(); tickClock(); home();
}
function hide() { root.hidden = true; cursor.off(); }

// ------------------------------------------------------------------ keys: arrows move between things, Esc goes back
function moveFocus(dir) {
  const items = [...stage.querySelectorAll('button:not([disabled]), input')].filter((n) => n.offsetParent);
  const cur = document.activeElement;
  if (!items.includes(cur)) { items[0]?.focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestD = Infinity;
  for (const n of items) {
    if (n === cur) continue;
    const b = n.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const dx = bx - ax, dy = by - ay;
    const along = { ArrowRight: dx, ArrowLeft: -dx, ArrowDown: dy, ArrowUp: -dy }[dir];
    if (along <= 2) continue;
    const across = dir === 'ArrowLeft' || dir === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
    const d = along + across * 2;
    if (d < bestD) { bestD = d; best = n; }
  }
  best?.focus();
}
// while the menu or the begin card is up, the game's own keys (Enter walks, 1 2 3 change the shot) stay quiet.
// Buttons and inputs still work: their default actions do not depend on listeners.
window.addEventListener('keydown', (e) => {
  if (!root.hidden || document.getElementById('begin') || document.getElementById('intro')) e.stopPropagation();
  if (root.hidden || document.getElementById('intro')) return;
  const inText = document.activeElement?.tagName === 'INPUT';
  if (e.key === 'Escape' && state.backTo) { e.preventDefault(); state.backTo(); return; }
  if (e.key.startsWith('Arrow') && !inText) {
    const onSetting = document.activeElement?.dataset?.key && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
    e.preventDefault();
    if (onSetting) document.activeElement._change(e.key === 'ArrowLeft' ? -1 : 1); else moveFocus(e.key);
  }
}, true);

window.__home = { show, hide, settings };
show();
