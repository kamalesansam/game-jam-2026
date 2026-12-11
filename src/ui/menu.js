// The home screen, its menus, the pause screen, the intro and the cursor. Loaded by index.html next to src/main.js.
// It talks to the game only through window.__game (walk, show, mission.stop) and exposes window.__home.
import './menu.css';
import { emblem, glyph } from './emblem.js';

const MISSIONS = [
  { id: 1, name: 'The cafe kitchen', who: 'Grace', time: '11:20 PM', open: true, img: '/home/tile-story.jpg', text: 'Grace works late in the cafe kitchen. A bead of water is about to start something.' },
  { id: 2, name: 'The gym', who: 'Joel', time: '11:31 PM', open: false, img: '/home/tile-howto.jpg', text: 'Not open yet.' },
  { id: 3, name: 'The car park', who: 'Frank', time: '11:42 PM', open: false, img: '/home/tile-missions.jpg', text: 'Not open yet.' },
  { id: 4, name: 'The studio', who: 'Claire', time: '11:53 PM', open: false, img: '/home/tile-missions.jpg', text: 'Not open yet.' },
  { id: 5, name: 'The landing', who: 'Sam and Tanu', time: '12:04 AM', open: false, img: '/home/skywalk.jpg', text: 'Not open yet.' },
];
const OPEN = MISSIONS.filter((m) => m.open);
const INTRO = { src: '/intro/intro.mp4', poster: '/home/skywalk.jpg' };
const LEADS = [
  { id: 'sam', name: 'Sam', role: 'Leads levels 1 and 3', img: '/home/lead-sam.jpg' },
  { id: 'tanu', name: 'Tanu', role: 'Leads levels 2 and 4', img: '/home/lead-tanu.jpg' },
];
const OTHERS = ['Grace', 'Joel', 'Frank', 'Claire'];
const DEFAULTS = { master: 80, music: 60, effects: 80, sensitivity: 50, quality: 'high', reducedMotion: false, font: 'barlow' };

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
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
  return n;
};
const kbd = (k) => el('kbd', { text: k });
const state = { mode: 'solo', lead: store.get('lead', 'sam'), backTo: null, tab: 'home', paused: false };
const savedCount = () => store.get('saved', []).length;

// ------------------------------------------------------------------ the shell
const TABS = [
  ['home', 'Home', () => home()], ['missions', 'Levels', () => missions()], ['together', 'Play together', () => together()],
  ['settings', 'Settings', () => settingsScreen()], ['howto', 'How to play', () => howTo()], ['credits', 'Credits', () => credits()],
];
// the lobby: one Blender render of the skywalk with the chosen lead standing in it. It is 21:9, fitted to the
// height of the screen and slid sideways so the lead stands in the third column of the home screen.
const LOBBY = { x: 0.762, pictures: { sam: 'lobby-sam-1680' }, empty: 'lobby-empty-1680' };
// two layers from the same camera: the empty skywalk underneath, and the same frame with the lead standing in it on top.
// The top layer shows on the home screen only, so no one peers through the panels of the other screens.
const lobbyBase = el('picture', { class: 'base' }, el('source', { type: 'image/avif', srcset: `/home/lobby/${LOBBY.empty}.avif` }),
  el('img', { src: `/home/lobby/${LOBBY.empty}.jpg`, alt: 'The glass skywalk at night. Rain runs down the windows.', decoding: 'async' }));
const lobbySrc = el('source', { type: 'image/avif' });
const lobbyImg = el('img', { alt: '', decoding: 'async' });
const lobbyLead = el('picture', { class: 'lead' }, lobbySrc, lobbyImg);
const lobbyEl = el('div', { class: 'lobby' }, lobbyBase, lobbyLead);
let lobbyFrac = null;
function setLobby(lead) {
  const name = LOBBY.pictures[lead];
  lobbyLead.hidden = !name;
  if (!name || lobbyImg.dataset.name === name) return;
  lobbyImg.dataset.name = name;
  lobbySrc.srcset = `/home/lobby/${name}.avif`;
  lobbyImg.src = `/home/lobby/${name}.jpg`;
  lobbyImg.alt = `${lead === 'sam' ? 'Sam' : 'Tanu'} stands in the skywalk.`;
}
function layoutLobby() {
  const W = root.clientWidth, H = root.clientHeight;
  if (!W || !H) return;
  let sw = H * 21 / 9, sh = H;
  if (sw < W) { sw = W; sh = W * 9 / 21; }   // wider than 21:9: fit the width and keep the floor
  const col = stage.querySelector('.lead-col');
  if (col && col.offsetParent) {
    const r = col.getBoundingClientRect(), rr = root.getBoundingClientRect();
    lobbyFrac = (r.left - rr.left + r.width * 0.66) / W;
  } else if (lobbyFrac == null) lobbyFrac = W < 900 ? 0.5 : 0.838;
  const tx = Math.max(W - sw, Math.min(0, lobbyFrac * W - LOBBY.x * sw));
  lobbyEl.style.width = `${sw}px`; lobbyEl.style.height = `${sh}px`;
  lobbyEl.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(H - sh)}px, 0)`;
}

const root = el('div', { id: 'home', 'data-font': settings.font, role: 'dialog', 'aria-label': 'By a Thread' });
const meName = el('strong'); const meSub = el('span');
const tabBtns = TABS.map(([id, label, fn]) => el('button', { class: 'tab', type: 'button', 'aria-label': label, 'data-tab': id, on: { click: fn } }, glyph(id === 'home' ? 'home' : id, 22)));
const tabsEl = el('nav', { class: 'tabs', 'aria-label': 'Sections' }, el('span', { class: 'arrow', text: '◂' }), kbd('Q'), tabBtns, kbd('E'), el('span', { class: 'arrow', text: '▸' }));
const wSaved = el('b'); const wClock = el('b', { class: 'red' });
const ticker = el('span');
const stage = el('main', { class: 'stage' });
const keys = el('div', { class: 'keys', 'aria-hidden': 'true' });
const resumeBtn = el('button', { class: 'resume', type: 'button', hidden: true, on: { click: () => resume() } }, el('span', { text: '‹' }), kbd('Esc'), 'Resume');
root.append(
  lobbyEl, el('div', { class: 'veil' }),
  el('header', { class: 'hud' }, el('div', { class: 'me' }, meName, meSub), tabsEl, el('div', { class: 'wallet' }, el('span', { class: 'lbl', text: 'Saved' }), wSaved, wClock)),
  el('div', { class: 'ticker' }, ticker), resumeBtn,
  stage,
  el('footer', { class: 'foot' }, el('div', { class: 'mark' }, emblem({ size: 40 }), el('b', { text: 'By a Thread' })), keys),
);
document.body.append(root);
const cursor = { on() {}, off() {} };   // the system pointer, until the rendered silver arrow is in
window.addEventListener('resize', layoutLobby);
const applyMotion = () => root.classList.toggle('still', reduced());
applyMotion(); motionQuery.addEventListener('change', applyMotion);

// the clock in the corner is the story's: it counts from 11:10:51 PM and holds at 11:10:59
let clockStart = performance.now();
function tickClock() {
  const s = Math.min(59, 51 + Math.floor((performance.now() - clockStart) / 1000));
  wClock.textContent = `11:10:${String(s).padStart(2, '0')}`;
  if (s < 59 && !root.hidden) setTimeout(tickClock, 250);
}
function drawHud() {
  const lead = LEADS.find((l) => l.id === state.lead);
  meName.textContent = lead.name;
  meSub.replaceChildren('Level', el('i', { text: String(store.get('progress', { mission: 1 }).mission) }), `of ${MISSIONS.length}`, el('i', { text: state.mode === 'solo' ? 'Solo' : 'Two' }));
  wSaved.textContent = `${savedCount()} / ${MISSIONS.length}`;
  for (const b of tabBtns) b.dataset.tab === state.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
}
function setKeys(list) { keys.replaceChildren(...list.map(([k, t]) => el('span', { class: 'key' }, kbd(k), t))); }
function screen(kids, { backTo = null, hints = [['Enter', 'OK']], tab = state.tab, say = 'It is 11:10 at night. Four strangers are about to cross the skywalk.', lobby = false } = {}) {
  state.backTo = backTo; state.tab = tab;
  root.classList.toggle('behind', !lobby); setLobby(state.lead);
  ticker.textContent = say;
  stage.replaceChildren(el('div', { class: 'wrap' }, kids));
  setKeys(backTo ? [...hints, ['Esc', state.paused ? 'Back to pause' : 'Back']] : hints);
  drawHud(); layoutLobby();
  const first = stage.querySelector('[data-first]') || stage.querySelector('button:not([disabled]), input');
  if (first) first.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ parts
// the path: stepped tabs back up the tree, then a light title bar, then the rows
function listCol(path, title, rows) {
  return el('div', { class: 'list' },
    el('div', { class: 'path' }, path.map(([label, to], i) => el('button', { type: 'button', tabindex: '-1', on: { click: to } }, i === 0 ? glyph('home', 12) : null, label))),
    el('div', { class: 'title', text: title }), rows);
}
function row(label, fn, { sub, value, chev = true, disabled, first, onFocus } = {}) {
  const r = el('button', { class: 'row', type: 'button', disabled, 'data-first': first || null, on: { click: fn } },
    el('span', { class: 'lab' }, el('span', { text: label }), sub ? el('small', { text: sub }) : null),
    value != null ? el('span', { class: 'val', text: value }) : (chev ? el('span', { class: 'chev', text: '›' }) : null));
  if (onFocus) { r.addEventListener('focus', onFocus); r.addEventListener('mouseenter', onFocus); }
  return r;
}
function box(title, { note, sub, text = [], pic, alt = '', kids = [] } = {}) {
  return el('section', { class: 'box' },
    el('div', { class: 'hd' }, el('span', { text: title }), note ? el('small', { text: note }) : null),
    sub ? el('div', { class: 'sub', text: sub }) : null,
    text.length ? el('div', { class: 'tx' }, text.map((t) => (typeof t === 'string' ? el('p', { text: t }) : t))) : null,
    kids,
    pic ? el('img', { class: 'pic', src: pic, alt }) : null);
}
const kv = (k, v, hot) => el('div', { class: `kv${hot ? ' hot' : ''}` }, el('span', { text: k }), el('span', { text: v }));
const subStrip = (t) => el('div', { class: 'sub', text: t });

// ------------------------------------------------------------------ home: a wide banner, four tiles, tonight's panel
function tile(cls, icon, img, name, help, fn) {
  return el('button', { class: `tile ${cls}`, type: 'button', on: { click: fn } },
    el('img', { src: img, alt: '' }), el('span', { class: 'slab' }, glyph(icon, 48)), el('span', { class: 'name', text: name }),
    el('span', { class: 'sel' }, el('span', { class: 'big' }, glyph(icon, 44), name), el('span', { class: 'help', text: help })));
}
function home() {
  const saved = store.get('progress', null);
  const m = MISSIONS.find((x) => x.id === (saved?.mission || 1));
  const lead = LEADS.find((l) => l.id === state.lead);
  screen([
    el('div', { class: 'hub' },
      tile('banner', 'play', m.img, saved ? 'Continue' : 'Start the story', `Level ${m.id}. ${m.name}. ${m.who}, ${m.time}.`, () => (saved ? start(m.id) : modePick())),
      tile('', 'fresh', '/home/skywalk.jpg', 'New game', 'Play alone or with a partner', modePick),
      tile('', 'together', '/home/tile-together.jpg', 'Play together', 'Two laptops, one room code', together),
      tile('', 'missions', '/home/tile-missions.jpg', 'Levels', `${OPEN.length} of ${MISSIONS.length} open`, missions),
      tile('', 'howto', '/home/tile-howto.jpg', 'How to play', 'The keys and the thread', howTo),
      el('div', { class: 'lead-col' },
        el('button', { class: 'lead-strip', type: 'button', 'aria-label': `You are ${lead.name}. Change lead`, on: { click: leadPick } },
          el('strong', { text: lead.name }), el('span', {}, 'Change lead', el('span', { class: 'chev', text: '›' })))),
    ),
  ], { tab: 'home', lobby: true, hints: [['Q', 'E'], ['Arrows', 'Move'], ['Enter', 'OK']] });
  keys.firstChild.replaceChildren(kbd('Q'), kbd('E'), 'Sections');
}

// ------------------------------------------------------------------ new game: mode, then who you are
function modePick() {
  const d = { solo: ['Solo', 'You play one lead. The other follows your call: press Q to send them to a knot.', '/home/tile-story.jpg'],
    together: ['Together', 'Two laptops and one room code. One of you sees the thread. The other walks the room with a map.', '/home/tile-together.jpg'] };
  const desc = box('Description', { text: [''], pic: d.solo[2], alt: '' });
  const showD = (k) => () => { desc.querySelector('.tx p').textContent = d[k][1]; desc.querySelector('.pic').src = d[k][2]; };
  screen([el('div', { class: 'cols' },
    listCol([['Home', home], ['New game', modePick]], 'New game', [
      row('Solo', () => { state.mode = 'solo'; leadPick(); }, { first: true, onFocus: showD('solo') }),
      row('Together', () => { state.mode = 'together'; together(); }, { onFocus: showD('together') }),
    ]),
    desc,
    box('Your game', { kids: [subStrip('Story'), kv('Opens on', 'The skywalk'), kv('First level', OPEN[0].name), subStrip('Progress'), kv('Saved', `${savedCount()} of ${MISSIONS.length}`), kv('Levels open', `${OPEN.length} of ${MISSIONS.length}`)] }),
  )], { backTo: home, tab: 'home', say: 'New game. Choose how you play.' });
}

function leadPick() {
  const lead = LEADS.find((l) => l.id === state.lead);
  const faces = [
    ...LEADS.map((l) => el('button', { class: 'face', type: 'button', 'aria-pressed': String(state.lead === l.id), 'aria-label': l.name, 'data-first': state.lead === l.id || null,
      on: { click: () => { state.lead = l.id; store.set('lead', l.id); leadPick(); } } }, el('img', { src: l.img, alt: '' }))),
    ...OTHERS.map((n) => el('button', { class: 'face', type: 'button', disabled: true, 'aria-label': `${n}, one of the four you save` }, glyph('lock', 22))),
  ];
  screen([el('div', { class: 'split' },
    el('div', { class: 'list' },
      el('div', { class: 'path' }, [['Home', home], ['New game', modePick]].map(([label, to], i) => el('button', { type: 'button', tabindex: '-1', on: { click: to } }, i === 0 ? glyph('home', 12) : null, label))),
      el('section', { class: 'grid-panel' },
        el('div', { class: 'title' }, el('span', { text: 'Who are you' }), el('small', { text: `${LEADS.indexOf(lead) + 1}/${LEADS.length}` })),
        el('div', { class: 'faces' }, faces))),
    el('section', { class: 'detail' },
      el('div', { class: 'top' }, el('img', { src: lead.img, alt: `${lead.name}, close up` }), el('strong', { text: lead.name }), el('span', { text: 'Lead' })),
      el('div', { class: 'body' }, el('p', { text: `${lead.role}.` }), el('p', { text: 'In solo, the other lead goes where you send them.' }),
        el('button', { class: 'primary', type: 'button', text: 'Begin', on: { click: () => intro(() => start(1)) } })),
      el('div', { class: 'cond' }, el('span', { text: 'The other four' }), el('span', { text: 'Grace, Joel, Frank and Claire are the people you save.' }))),
  )], { backTo: modePick, tab: 'home', hints: [['Arrows', 'Choose'], ['Enter', 'OK']], say: 'Choose your lead. The looks are the latest options, until the final pair is picked.' });
}

// ------------------------------------------------------------------ play together
function together() {
  const d = { host: 'You get a four-letter code. Read it out to your partner.', join: 'Type the four-letter code your partner reads out.' };
  const desc = box('Description', { text: [d.host], pic: '/home/tile-together.jpg', alt: 'Two people in the kitchen with the thread of light between them.' });
  const showD = (k) => () => { desc.querySelector('.tx p').textContent = d[k]; };
  screen([el('div', { class: 'cols' },
    listCol([['Home', home], ['Play together', together]], 'Room', [row('Host a room', host, { first: true, onFocus: showD('host') }), row('Join a room', join, { onFocus: showD('join') })]),
    desc,
    box('Room summary', { kids: [subStrip('Players'), kv('Needed', '2'), kv('Here', '1'), subStrip('Roles'), kv('The seer', 'Sees the thread'), kv('The other', 'Walks with a map'), subStrip('Server'), kv('Status', 'Being set up')] }),
  )], { backTo: home, tab: 'together', say: 'Play together. Each of you opens the game on your own laptop.' });
}
function host() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  const copy = row('Copy the code', async () => {
    const lab = copy.querySelector('.lab span');
    try { await navigator.clipboard.writeText(code); lab.textContent = 'Copied'; } catch { lab.textContent = 'Select the code to copy it'; }
    setTimeout(() => { lab.textContent = 'Copy the code'; }, 2000);
  }, { first: true, chev: false });
  screen([el('div', { class: 'cols' },
    listCol([['Home', home], ['Play together', together], ['Host', host]], 'Your room', [copy, row('Start without them', () => { state.mode = 'solo'; leadPick(); })]),
    box('Room code', { text: [el('p', { class: 'code', text: code, 'aria-label': `Room code ${code.split('').join(' ')}` }), 'The room server is still being set up, so for now this code works only on this laptop.'] }),
    box('Room summary', { kids: [subStrip('Players'), kv('Needed', '2'), kv('Here', '1', true), subStrip('Server'), kv('Status', 'Being set up')] }),
  )], { backTo: together, tab: 'together', say: 'Waiting for your partner.' });
}
function join() {
  const input = el('input', { type: 'text', id: 'room-code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'data-first': true });
  const msg = el('p', { class: 'error', 'aria-live': 'polite' });
  const check = () => {
    const v = input.value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(v)) { msg.replaceChildren(el('b', { text: 'Needs four letters.' }), ` You typed ${v.length}.`); return false; }
    msg.textContent = ''; return true;
  };
  input.addEventListener('blur', () => { if (input.value) check(); });
  const go = (e) => { e?.preventDefault(); if (check()) msg.replaceChildren(el('b', { text: 'Could not reach the room server.' }), ' It is still being set up. Try again later, or play solo.'); };
  screen([el('div', { class: 'cols' },
    listCol([['Home', home], ['Play together', together], ['Join', join]], 'Join a room', [row('Join', go, { chev: true }), row('Play solo instead', () => { state.mode = 'solo'; leadPick(); })]),
    box('Room code', { text: [el('form', { on: { submit: go }, novalidate: true }, el('label', { class: 'lbl', for: 'room-code' }, 'Type the four letters', input)), msg] }),
    box('Room summary', { kids: [subStrip('Players'), kv('Needed', '2'), kv('Here', '1'), subStrip('Server'), kv('Status', 'Being set up')] }),
  )], { backTo: together, tab: 'together', hints: [['Enter', 'Join']], say: 'Join a room with the code your partner gives you.' });
}

// ------------------------------------------------------------------ missions: a table, and the facts of the one in focus
function missions() {
  const info = box('Level info', { kids: [] });
  const showM = (m) => () => {
    info.replaceChildren(
      el('div', { class: 'hd' }, el('span', { text: 'Level info' })), subStrip(`Level ${m.id}`),
      kv('Place', m.name), kv('Person', m.who), kv('Clock', m.time), kv('Status', m.open ? 'Open' : 'Not open yet', true),
      subStrip('The thread'), el('div', { class: 'tx' }, el('p', { text: m.text })), m.open ? el('img', { class: 'pic', src: m.img, alt: m.name }) : null);
  };
  const head = el('div', { class: 'tr th' }, ...['No.', 'Place', 'Person', 'Clock', 'Status'].map((t) => el('span', { text: t })));
  const rows = MISSIONS.map((m, i) => {
    const r = el('button', { class: 'tr', type: 'button', disabled: !m.open, 'data-first': i === 0 || null, on: { click: () => start(m.id) } },
      ...[String(m.id), m.name, m.who, m.time, m.open ? 'Open' : 'Locked'].map((t) => el('span', { text: t })));
    r.addEventListener('focus', showM(m)); r.addEventListener('mouseenter', showM(m));
    return r;
  });
  showM(MISSIONS[0])();
  screen([el('div', { class: 'split' },
    el('section', { class: 'table' },
      el('div', { class: 'hd' }, el('span', { text: 'Levels' }), el('small', { text: 'One mission, in the order they would have fallen' })),
      head, rows,
      el('div', { class: 'ft' }, el('span', { text: `${OPEN.length} of ${MISSIONS.length} open` }), el('span', { text: `${savedCount()} saved` }))),
    info,
  )], { backTo: home, tab: 'missions', say: 'One mission. Five levels, five people, one tower.' });
}

// ------------------------------------------------------------------ settings: list, description, summary
const SETTINGS = [
  { group: 'Sound', key: 'master', label: 'Volume', kind: 'num', desc: 'Everything you hear, together.' },
  { group: 'Sound', key: 'music', label: 'Music', kind: 'num', desc: 'The score under the rain.' },
  { group: 'Sound', key: 'effects', label: 'Effects', kind: 'num', desc: 'Rain, steps, and the chain as it runs.' },
  { group: 'Controls', key: 'sensitivity', label: 'Mouse speed', kind: 'num', desc: 'How far the view turns when you move the mouse.' },
  { group: 'Picture', key: 'quality', label: 'Picture', kind: 'pick', options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], desc: 'Lower it if the game stutters on your laptop. High draws every reflection and the full rain.' },
  { group: 'Picture', key: 'reducedMotion', label: 'Less motion', kind: 'pick', options: [[false, 'Off'], [true, 'On']], desc: 'Stops the drifting backdrop and the trailing thread on the cursor.' },
  { group: 'Menus', key: 'font', label: 'Menu type', kind: 'pick', options: [['barlow', 'Barlow'], ['archivo', 'Archivo'], ['plex', 'Plex']], desc: 'The typeface of the menus.' },
];
const fmt = (s) => (s.kind === 'num' ? String(settings[s.key]) : (s.options.find(([v]) => v === settings[s.key]) || s.options[0])[1]);
function step(s, dir) {
  if (s.kind === 'num') settings[s.key] = Math.max(0, Math.min(100, settings[s.key] + dir * 10));
  else { const i = Math.max(0, s.options.findIndex(([v]) => v === settings[s.key])); settings[s.key] = s.options[(i + dir + s.options.length) % s.options.length][0]; }
  store.set('settings', settings); root.dataset.font = settings.font; applyMotion();
  window.dispatchEvent(new CustomEvent('bat:settings', { detail: { ...settings } }));
}
function settingsScreen(focusKey = 'master') {
  let cur = focusKey;
  const desc = box('Description', { text: [''], pic: '/home/tile-story.jpg', alt: 'The cafe kitchen at night.' });
  const sum = box('Settings summary');
  const drawSum = () => {
    const out = [el('div', { class: 'hd' }, el('span', { text: 'Settings summary' }))]; let g = null;
    for (const s of SETTINGS) { if (s.group !== g) { g = s.group; out.push(subStrip(g)); } out.push(kv(s.label, fmt(s), s.key === cur)); }
    sum.replaceChildren(...out);
  };
  const rows = SETTINGS.map((s) => {
    const val = el('span', { class: 'val' });
    const draw = () => val.replaceChildren(el('i', { text: '‹' }), fmt(s), el('i', { text: '›' }));
    draw();
    const r = el('button', { class: 'row', type: 'button', 'data-key': s.key, 'data-first': s.key === focusKey || null }, el('span', { class: 'lab' }, el('span', { text: s.label })), val);
    const say = () => r.setAttribute('aria-label', `${s.label}: ${fmt(s)}. Left and right arrows change it.`);
    r._change = (dir) => { step(s, dir); draw(); drawSum(); say(); };
    say();
    r.addEventListener('click', (e) => { const b = r.getBoundingClientRect(); r._change(e.detail && e.clientX < b.right - 78 && e.clientX > b.right - 130 ? -1 : 1); });
    const focus = () => { cur = s.key; desc.querySelector('.tx p').textContent = s.desc; for (const o of rows) o.removeAttribute('aria-current'); r.setAttribute('aria-current', 'true'); drawSum(); };
    r.addEventListener('focus', focus); r.addEventListener('mouseenter', focus);
    return r;
  });
  drawSum();
  const back = state.paused ? pause : home;
  screen([el('div', { class: 'cols' },
    listCol([['Home', back], ['Settings', () => settingsScreen()]], 'General', [...rows, row('Reset all', () => { Object.assign(settings, DEFAULTS); step(SETTINGS[0], 0); settingsScreen(); }, { chev: false })]),
    desc, sum,
  )], { backTo: back, tab: 'settings', hints: [['Up Down', 'Move'], ['Left Right', 'Change']], say: 'Settings are saved on this laptop as you change them.' });
}

// ------------------------------------------------------------------ how to play
function howTo() {
  const K = [
    ['Walk', 'W A S D', 'Walk the room. Your partner walks it too.'],
    ['Look', 'Mouse', 'Turn your head. Click once to take the mouse.'],
    ['See the thread', 'Shift', 'Hold it. The room dims and the thread shows, from the small thing that starts it to the person it ends at. Only the seer has this.'],
    ['Send your partner', 'Q', 'Look at a knot and press it. Your partner goes and stands there.'],
    ['Cut a knot', 'E', 'Press it when the knot glows, not before. A thread has two strands, so both knots must be cut in the same second.'],
    ['Pause', 'Esc', 'Frees the mouse. Press it again for the pause screen.'],
  ];
  const desc = box('Description', { text: [''], pic: '/home/tile-together.jpg', alt: 'The thread of light running through the kitchen.' });
  const rows = K.map(([a, k, d], i) => row(a, () => {}, { value: k, first: i === 0, onFocus: () => { desc.querySelector('.tx p').textContent = d; } }));
  const back = state.paused ? pause : home;
  screen([el('div', { class: 'cols' },
    listCol([['Home', back], ['How to play', howTo]], 'Keys', rows),
    desc,
    box('The rules', { kids: [subStrip('The chain'), kv('Starts with', 'Something small'), kv('Ends at', 'A person'), subStrip('The cut'), kv('Knots', '2'), kv('Window', 'The same second'), subStrip('If you miss'), kv('Too early', 'It finds another way'), kv('Too late', 'Time runs back')] }),
  )], { backTo: back, tab: 'howto', hints: [['Up Down', 'Move']], say: 'Something small is about to start a chain that ends at a person.' });
}

// ------------------------------------------------------------------ credits: one sheet
function credits() {
  const st = (k, v) => el('div', { class: 'st' }, el('span', { text: k }), el('span', { text: v }));
  const fig = (src, cap) => el('figure', {}, el('img', { src, alt: '' }), el('figcaption', { text: cap }));
  const card = el('section', { class: 'card' },
    el('div', { class: 'who' }, el('div', { class: 'em' }, emblem({ size: 40 })), el('div', { class: 'nm' }, 'By a Thread', el('small', { text: 'Game Jam Hyderabad 2026' })),
      el('div', { class: 'bar', style: `--p:${OPEN.length / MISSIONS.length}` }, el('span', { text: 'Levels' }), el('i'), el('span', { text: `${OPEN.length} / ${MISSIONS.length}` }))),
    el('div', { class: 'col' }, el('div', { class: 'hd', text: 'Rooms' }),
      el('div', { class: 'pics' }, fig('/home/tile-story.jpg', 'Cafe kitchen'), fig('/home/skywalk.jpg', 'Skywalk'), fig('/home/tile-missions.jpg', 'Studio')),
      el('div', { class: 'hd', text: 'People' }),
      el('div', { class: 'pics' }, fig('/home/lead-sam.jpg', 'Sam'), fig('/home/lead-tanu.jpg', 'Tanu'), fig('/home/tile-together.jpg', 'The thread'))),
    el('div', { class: 'col' }, el('div', { class: 'hd', text: 'Credits' }),
      st('Made by', 'Sam'), st('Engine', 'three.js, Rapier, Vite'), st('Scenes', 'Blender, rendered in Cycles'),
      st('Models', 'Poly Haven (CC0)'), st('Models', 'Sketchfab artists (CC BY 4.0)'), st('People', 'Microsoft Rocketbox (MIT)'),
      st('Textures', 'Poly Haven, ambientCG (CC0)'), st('Type', 'DM Serif Display, Barlow, Archivo'), st('Type', 'IBM Plex Sans, DSEG7 (OFL)'),
      st('Code help', 'Claude'),
      el('div', { class: 'rank' }, el('span', { text: 'Every artist by name' }), el('span', { text: 'CREDITS.md' }))),
  );
  screen([card], { backTo: home, tab: 'credits', hints: [], say: 'Every picture in the game is a Blender render of real models.' });
  stage.querySelector('.wrap').append(el('button', { style: 'position:absolute;opacity:0;pointer-events:none', 'aria-label': 'Credits', 'data-first': true }));
}

// ------------------------------------------------------------------ pause: the mark and its tally on the left, a wheel on the right
function pause() {
  state.paused = true; root.classList.add('pause'); resumeBtn.hidden = false;
  root.hidden = false; cursor.on();
  const m = MISSIONS.find((x) => x.id === store.get('progress', { mission: 1 }).mission) || MISSIONS[0];
  const items = [
    ['resume', 'Resume', 'Game', resume],
    ['restart', 'Restart the level', 'Game', () => { const g = window.__game; leavePause(); hide(); g?.mission?.stop?.(); g?.walk?.(); }],
    ['settings', 'Settings', 'Options', () => settingsScreen()],
    ['howto', 'How to play', 'Options', () => howTo()],
    ['quit', 'Quit to home', 'Game', () => { leavePause(); show(); }],
  ];
  const wheel = el('div', { class: 'wheel' });
  const label = el('div', { class: 'label' }, el('small'), el('b'));
  const knobs = items.map(([icon, name, group, fn], i) => {
    const k = el('button', { class: 'knob', type: 'button', 'aria-label': name, 'data-first': i === 0 || null, on: { click: fn } }, glyph(icon, 20));
    const pick = () => { for (const o of knobs) o.removeAttribute('aria-current'); k.setAttribute('aria-current', 'true'); label.children[0].textContent = group; label.children[1].textContent = name; label.style.left = `${parseFloat(k.style.left) - 30}px`; label.style.top = k.style.top; };
    k.addEventListener('focus', pick); k.addEventListener('mouseenter', () => k.focus());
    return k;
  });
  const arc = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); arc.setAttribute('class', 'arc');
  wheel.append(arc, ...knobs, label);
  const lay = () => {
    const w = wheel.clientWidth, h = wheel.clientHeight; if (!w) return;
    const R = h * 1.05, cx = w * 0.56 + R, cy = h / 2;
    arc.setAttribute('viewBox', `0 0 ${w} ${h}`);
    arc.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="${R - 34}" fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="2 14" opacity="0.5"/><circle cx="${cx}" cy="${cy}" r="${R + 30}" fill="none" stroke="currentColor" stroke-width="0.6" opacity="0.6"/>`;
    knobs.forEach((k, i) => { const a = (i - (knobs.length - 1) / 2) * 0.165; k.style.left = `${cx - R * Math.cos(a)}px`; k.style.top = `${cy + R * Math.sin(a)}px`; });
    (knobs.find((k) => k.hasAttribute('aria-current')) || knobs[0]).dispatchEvent(new Event('focus'));
  };
  const tally = el('div', { class: 'tally' },
    el('div', { class: 't' }, kbd(String(m.id)), `Level. ${m.name}`),
    el('div', { class: 'n' }, el('span', { text: 'Saved' }), el('span', { text: String(savedCount()) })),
    el('div', { class: 'n' }, el('span', { text: 'In progress' }), el('span', { text: '1' })),
    el('div', { class: 'n' }, el('span', { text: 'Still to come' }), el('span', { text: String(MISSIONS.length - savedCount() - 1) })));
  screen([el('div', { class: 'pausewrap' }, el('div', { class: 'crest' }, emblem({ size: 260, wire: true }), tally), wheel)], { backTo: resume, hints: [['Up Down', 'Move'], ['Enter', 'OK']] });
  setKeys([['Up Down', 'Move'], ['Enter', 'OK'], ['Esc', 'Resume']]);
  lay(); requestAnimationFrame(lay);
  pause._lay = lay;
}
window.addEventListener('resize', () => { if (state.paused && !root.hidden) pause._lay?.(); });
function leavePause() { state.paused = false; root.classList.remove('pause'); resumeBtn.hidden = true; }
function resume(how) {
  leavePause(); hide();
  if (how === 'esc') return;   // the level stays on its own "click to carry on" card
  const g = window.__game;
  try { g?.mission?.pause?.(false); g?.play?.input?.lock?.(); } catch { /* the level's own card still works */ }
}

// ------------------------------------------------------------------ intro and start
function intro(next) {
  const box_ = el('div', { id: 'intro', role: 'dialog', 'aria-label': 'Intro' });
  const video = el('video', { src: INTRO.src, poster: INTRO.poster, playsinline: true, preload: 'auto' });
  const done = () => { video.pause(); box_.remove(); window.removeEventListener('keydown', onKey, true); next(); };
  const onKey = (e) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(); } };
  const skip = el('button', { class: 'skip', type: 'button', on: { click: done } }, kbd('Enter'), 'Skip');
  video.addEventListener('ended', done);
  video.addEventListener('error', done); // no intro file yet: go straight on
  box_.append(video, skip);
  document.body.append(box_);
  window.addEventListener('keydown', onKey, true);
  video.volume = settings.master / 100;
  video.play().catch(() => {});
  skip.focus();
}

function start(id) {
  const g = window.__game;
  if (!g) { screen([el('div', { class: 'cols' }, el('div'), box('Still loading', { text: ['The kitchen takes a few seconds on the first visit. Try again in a moment.'] }), el('div'))], { backTo: home }); return; }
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
  leavePause();
  if (g?.play?.active) g.mission?.stop?.();
  if (g?.show) try { g.show('hero'); } catch { /* the hero view is optional */ }
  if (document.pointerLockElement) document.exitPointerLock();
  root.hidden = false; cursor.on(); clockStart = performance.now(); tickClock(); home();
}
function hide() { root.hidden = true; cursor.off(); }

// ------------------------------------------------------------------ keys: arrows move, Q and E change section, Esc goes back
function moveFocus(dir) {
  const items = [...stage.querySelectorAll('button:not([disabled]):not([tabindex="-1"]), input')].filter((n) => n.offsetParent);
  const cur = document.activeElement;
  if (!items.includes(cur)) { items[0]?.focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestD = Infinity;
  for (const n of items) {
    if (n === cur) continue;
    const b = n.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
    const along = { ArrowRight: dx, ArrowLeft: -dx, ArrowDown: dy, ArrowUp: -dy }[dir];
    if (along <= 2) continue;
    const d = along + (dir === 'ArrowLeft' || dir === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx)) * 2;
    if (d < bestD) { bestD = d; best = n; }
  }
  best?.focus();
}
// while the menu or the begin card is up, the game's own keys (Enter walks, 1 2 3 change the shot) stay quiet.
window.addEventListener('keydown', (e) => {
  if (document.getElementById('intro')) return;
  if (root.hidden) {
    if (document.getElementById('begin')) e.stopPropagation();
    // in a mission with the mouse already free, Esc opens the pause screen
    else if (e.key === 'Escape' && window.__game?.play?.active && !document.pointerLockElement) { e.stopPropagation(); pause(); }
    return;
  }
  e.stopPropagation();
  const inText = document.activeElement?.tagName === 'INPUT';
  if (e.key === 'Escape' && state.backTo) { e.preventDefault(); state.backTo('esc'); return; }
  if (inText) return;
  if (!state.paused && (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E')) {
    const i = TABS.findIndex(([id]) => id === state.tab), d = e.key.toLowerCase() === 'q' ? -1 : 1;
    TABS[(i + d + TABS.length) % TABS.length][2](); return;
  }
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    const onSetting = document.activeElement?._change && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
    if (onSetting) document.activeElement._change(e.key === 'ArrowLeft' ? -1 : 1); else moveFocus(e.key);
  }
}, true);

window.__home = { show, hide, pause, resume, settings };
show();
