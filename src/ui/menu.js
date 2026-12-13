// The home screen, its menus, the pause screen and the intro. Loaded by index.html next to src/main.js.
// It talks to the game only through window.__game (walk, show, mission.stop) and exposes window.__home.
import { access, ACTIONS, canBind, keyName } from './access.js';   // first: the player's own keys are turned before the menu reads them
import './menu.css';
import './cursor.js';
// the loading screen and the corner ring belong to index.html: a pause-only page (below) never loads them
const loaderJs = () => import('./loader.js');
const ringJs = () => import('./next-ring.js');
import { emblem, glyph, wordmark } from './emblem.js';
import { makeLiveLobby } from './lobby3d.js';
import { openRoom, supabaseReady } from '../net/room.js';
import { music } from '../engine/music.js';
import { player, cleanName, cleanCode, showCode, clockText, resetGame } from '../net/player.js';

// one mission in six levels, in the order the four would have died. A level opens when the one before it is done:
// a level page records that by adding its id to localStorage 'bat.saved' (a JSON array). ?all opens every built level.
const LEVELS = [
  { id: 1, name: 'The skywalk', who: 'Four strangers', time: '11:10 PM', built: true, page: '/skywalk.html?play', img: '/home/lobby/lobby-empty-1680.jpg', text: 'A bolt, a pebble and one hairline crack. The span is about to go with four people on it.' },
  { id: 2, name: 'The cafe kitchen', who: 'Grace', time: '11:14 PM', built: true, page: '/?level=2', pageCheck: false, img: '/home/tile-story.jpg', text: 'Grace works late in the cafe kitchen. A bead of water is about to start something.' },
  { id: 3, name: 'The gym', who: 'Joel', time: '11:16 PM', built: true, page: '/?level=3', pageCheck: false, img: '/home/level-gym.jpg', text: 'Joel trains late, with his music up. A pin the size of a nail is about to start something.' },
  { id: 4, name: 'The car park', who: 'Frank', time: '11:18 PM', built: true, page: '/?level=4', pageCheck: false, img: '/home/level-carpark.jpg', text: 'Frank is writing up his log in the basement. A flask left by a stair door is about to start something.' },
  { id: 5, name: 'The studio', who: 'Claire', time: '11:20 PM', built: true, page: '/?level=5', pageCheck: false, img: '/home/level-studio.jpg', text: 'Claire is going over her notes on the top floor. A coaster on the edge of the bar is about to start something.' },
  { id: 6, name: 'The west landing', who: 'Sam and Sky', time: '11:22 PM', built: true, page: '/?level=6', pageCheck: false, img: '/home/level-landing.jpg', text: 'The span is gone and the four are safe. That leaves the two of you, at the edge where it was. A steel bolt cap by the lift doors is about to start something.' },
];
const doneLevels = () => { try { const v = JSON.parse(localStorage.getItem('bat.saved')); return Array.isArray(v) ? v : []; } catch { return []; } };
// the level select: level 1 is always open, and beating any level opens every built level and the ending, so a player
// (or a judge) short on time can go straight to the one they want. A level that was beaten says so.
// every floor is open from the start (owner, 13 Dec: walk round the tower, find out what is going on with each of them)
// ...but only once the skywalk is won (owner, 13 Dec: the floors' nights start only after the skywalk). ?all opens them.
const selectOpen = () => new URLSearchParams(location.search).has('all') || doneLevels().includes(1);
for (const l of LEVELS) Object.defineProperty(l, 'open', { get: () => l.built && (l.id === 1 || selectOpen()) });
for (const l of LEVELS) Object.defineProperty(l, 'done', { get: () => doneLevels().includes(l.id) });
// the ending has its own page (ending.html, src/ending-main.js). It is listed under the levels once it is in the build.
const ENDING = Object.keys(import.meta.glob('../ending-main.js')).length
  ? { id: 'end', name: 'The ending', who: 'All six', time: 'After', page: '/ending.html?play', img: '/home/skywalk.jpg', text: 'The west landing, after the last save. Walk out, and take the pebble with you.' } : null;
// a level with its own page counts as built only when that page is really there: a missing page falls back to the menu,
// which looked like Start doing nothing. The page says which level it is (data-level on its <html>), and that survives
// the build; the script name does not (Vite renames it), which is why the live site once thought level 1 was missing.
// Until the answer is in, and if the check itself fails, the level stays built: a slow line must not close New game.
for (const l of LEVELS) if (l.page && l.pageCheck !== false) {
  fetch(l.page, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { l.built = /skywalk-main|data-level/.test(t); })
    .catch(() => {}).finally(() => { if (!root.hidden && state.tab === 'home') home(); });
}
// New game always opens on the skywalk: the floors' nights only start once it is won (owner, 13 Dec)
const firstLevel = () => 1;
const MISSIONS = LEVELS;
const openLevels = () => LEVELS.filter((l) => l.open);
const INTRO = { src: '/intro/intro.mp4', poster: '/home/skywalk.jpg' };
const LEADS = [
  // img: the face from the lead's reference sheet (the HAIRLINE pack: Characters/Sam, and Characters/Sky for Tanu). figure: the whole sheet view.
  { id: 'sam', name: 'Sam', role: 'Saw the skywalk fall', img: '/home/lead-sam.jpg', figure: '/home/ref-sam.jpg', sheet: '#7f7e7e' },
  { id: 'tanu', name: 'Sky', role: 'Saw the skywalk fall', img: '/home/lead-tanu.jpg', figure: '/home/ref-tanu.jpg', sheet: '#9f9f9f' },
];
const OTHERS = ['Grace', 'Joel', 'Frank', 'Claire'];
const DEFAULTS = { master: 80, music: 60, effects: 80, sensitivity: 50, quality: 'auto', reducedMotion: false, font: 'barlow', subs: 'm', safe: false, sfxCaps: false, pace: 'normal', keys: {}, v: 2 };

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
const savedCount = () => store.get('saved', []).filter((v) => typeof v === 'number').length;   // levels only: the list also holds 'end' once the ending has been seen

// ------------------------------------------------------------------ the shell
const TABS = [
  ['home', 'Home', () => home()], ['missions', 'Floors', () => missions()], ['together', 'Play together', () => together()],
  ['settings', 'Settings', () => settingsScreen()], ['howto', 'How to play', () => howTo()], ['credits', 'Credits', () => credits()],
];
// ------------------------------------------------------------------ the lobby
// Pictures of the skywalk from the lobby's camera: the empty span, and the same frame with a lead standing in it. They
// are frames of the live lobby itself (lobby3d.js), so the picture and the live lobby are one view: the picture stands
// in where the live lobby cannot run (no WebGL, a slow machine, less motion) and behind the other screens.
// public/home/lobby/lobby.json says which leads have a picture, where each one stands in it, and which widths were
// rendered. The values below stand in until that file arrives, and stay if it never does.
const LOBBY = { dir: '/home/lobby/', frame: [1680, 720], sizes: [1680], leads: { sam: { x: 0.762, box: [0.7146, 0.2769, 0.8094, 0.88] } }, lost: new Set() };
const NARROW = window.matchMedia('(max-width: 899.98px)');   // the one-column layout of menu.css
// two layers on the same rectangle: the empty skywalk underneath, the lead on top. The top layer shows on the home
// screen only, so no one peers through the panels of the other screens.
const lobbyLayer = (cls, alt) => el('picture', { class: cls }, el('source', { type: 'image/avif' }), el('img', { alt, decoding: 'async' }));
const lobbyBase = lobbyLayer('base', 'The glass skywalk at night. Rain runs down the windows.');
const lobbyLead = lobbyLayer('lead', '');
lobbyLead.hidden = true;
const leadImg = lobbyLead.querySelector('img');
leadImg.addEventListener('load', () => lobbyLead.classList.add('ready'));
leadImg.addEventListener('error', () => { LOBBY.lost.add(leadImg.dataset.name); lobbyLead.hidden = true; });   // it cannot be fetched: the empty skywalk
const lobbyEl = el('div', { class: 'lobby' }, lobbyBase, lobbyLead);
let live = null;   // the live lobby (lobby3d.js), once the game has loaded
// how large the picture is drawn: fitted to the height of the screen, or to its width where the screen is wider than the frame
function lobbySize() {
  const W = root.clientWidth, H = root.clientHeight, ar = LOBBY.frame[0] / LOBBY.frame[1];
  return H * ar < W ? { W, H, w: W, h: W / ar } : { W, H, w: H * ar, h: H };
}
// every rendered width goes in srcset, and sizes is the drawn width, so the browser takes the smallest file that is sharp
function setPicture(layer, name) {
  const [source, img] = layer.children;
  const widths = (LOBBY.sizesFor && LOBBY.sizesFor[name]) || LOBBY.sizes;   // a picture may come in more widths than the others
  const key = `${name} ${widths.join(' ')}`;
  if (img.dataset.key === key) return false;
  img.dataset.key = key; img.dataset.name = name;
  const set = (ext) => widths.map((px) => `${LOBBY.dir}lobby-${name}-${px}.${ext} ${px}w`).join(', ');
  source.sizes = img.sizes = `${Math.ceil(lobbySize().w) || LOBBY.sizes[0]}px`;
  source.srcset = set('avif'); img.srcset = set('jpg'); img.src = `${LOBBY.dir}lobby-${name}-${LOBBY.sizes[0]}.jpg`;
  return true;
}
function setLobby(lead) {
  setPicture(lobbyBase, 'empty');
  const has = !!LOBBY.leads[lead] && !LOBBY.lost.has(lead);   // a lead without a picture: the empty skywalk
  lobbyLead.hidden = !has;
  if (!has || !setPicture(lobbyLead, lead)) return;
  lobbyLead.classList.remove('ready');   // it fades in once it has arrived
  leadImg.alt = `${LEADS.find((l) => l.id === lead)?.name || 'The lead'} stands in the skywalk.`;
}
let lobbyAt = null;   // where the lead stands, as a fraction of the screen's width. Kept between screens, so the backdrop stays put
function layoutLobby() {
  const { W, H, w, h } = lobbySize();
  if (!W || !H) return;
  const lead = LOBBY.leads[state.lead] || Object.values(LOBBY.leads)[0] || { x: 0.762 };
  const col = stage.querySelector('.lead-col');
  if (col && col.offsetParent) {
    // two thirds of the way across the third column; in the one-column layout, the middle. The whole figure stays inside the column.
    const c = col.getBoundingClientRect(), left = c.left - root.getBoundingClientRect().left;
    const before = lead.box ? (lead.x - lead.box[0]) * w : 0, after = lead.box ? (lead.box[2] - lead.x) * w : 0;
    const want = left + c.width * 0.5;   // the middle of the open space between the menu and the edge of the screen
    lobbyAt = (before + after < c.width ? Math.min(Math.max(want, left + before), left + c.width - after) : want) / W;
  } else if (lobbyAt == null) lobbyAt = NARROW.matches ? 0.5 : 0.83;
  // slid sideways to put the lead there, but never so far that the picture leaves an edge of the screen bare
  const tx = Math.max(Math.ceil(W - w), Math.min(0, Math.round(lobbyAt * W - lead.x * w)));
  lobbyEl.style.width = `${w}px`; lobbyEl.style.height = `${h}px`;
  lobbyEl.style.transform = `translate3d(${tx}px, ${Math.ceil(H - h)}px, 0)`;   // the floor stays on the bottom edge
  const sizes = `${Math.ceil(w)}px`;
  for (const n of [...lobbyBase.children, ...lobbyLead.children]) if (n.sizes !== sizes) n.sizes = sizes;
}
fetch(`${LOBBY.dir}lobby.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`lobby.json: ${r.status}`)))).then((j) => {
  const leads = {};
  for (const [id, v] of Object.entries(j?.leads || {})) {
    if (!/^[a-z0-9-]+$/.test(id) || !(v?.x > 0 && v.x < 1)) continue;
    leads[id] = { x: v.x, box: Array.isArray(v.box) && v.box.length === 4 && v.box.every(Number.isFinite) ? v.box : null };
  }
  const sizes = Array.isArray(j?.sizes) ? [...new Set(j.sizes.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b) : [];
  if (Array.isArray(j?.frame) && j.frame[0] > 0 && j.frame[1] > 0) LOBBY.frame = [j.frame[0], j.frame[1]];
  if (sizes.length) LOBBY.sizes = sizes;
  LOBBY.leads = leads;
  if (j?.sizesFor && typeof j.sizesFor === 'object') LOBBY.sizesFor = Object.fromEntries(Object.entries(j.sizesFor).filter(([k, v]) => /^[a-z0-9-]+$/.test(k) && Array.isArray(v) && v.every((n) => Number.isInteger(n) && n > 0)));
  setLobby(state.lead); layoutLobby();
}).catch(() => { /* the values above stand */ });

const fsBtn = el('button', { class: 'fs', type: 'button', 'aria-pressed': 'false', tabindex: '-1', on: { click: () => (window.__toggleFullscreen ? window.__toggleFullscreen() : setFull(!document.fullscreenElement)) } }, el('kbd', { text: 'F' }), el('span', { text: 'Full screen' }));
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
  el('footer', { class: 'foot' }, el('div', { class: 'mark' }, emblem({ size: 40 }), wordmark()), el('div', { class: 'foot-r' }, keys, fsBtn)),
);
document.body.append(root);
// A level page that is not index.html (skywalk.html, lift.html) loads this file only for its pause menu (owner, 13 Dec:
// "that pause menu only, when clicked on ESC"): it sets window.__pauseOnly first (src/ui/pause-only.js), and nothing
// of the home screen is built or shown there. The page tells the menu how to pause through window.__pauseHost.
const pauseOnly = !!window.__pauseOnly;
if (pauseOnly) root.hidden = true;
// how the menu stops, starts and restarts the level on this page: the page's own __pauseHost, or the level in __game
const pauseHost = () => {
  if (window.__pauseHost) return window.__pauseHost;
  const g = window.__game, m = g && (g.mission || g.level);
  if (!g?.play || !m) return null;
  return { active: () => !!g.play.active && !(g.cinema && g.cinema.active) && m.st?.phase !== 'off', paused: () => !!(m.st?.paused || m.st?.menu), pause: (on) => m.pause?.(on), lock: () => g.play.input?.lock?.(), restart: () => { g.mission?.stop?.(); g.walk?.(); } };
};
const cursor = { on() {}, off() {} };   // the pointer is a CSS cursor (src/ui/cursor.css): nothing to switch here
window.addEventListener('resize', layoutLobby);
// the pointer selects what it moves over, as the arrow keys do, so one thing is selected at a time
let pointerAt = '';
stage.addEventListener('pointermove', (e) => {
  const at = `${e.clientX},${e.clientY}`;
  if (e.pointerType !== 'mouse' || at === pointerAt) return;   // a screen redrawn under a resting pointer is not a move
  pointerAt = at;
  const b = e.target.closest?.('button:not([disabled]):not([tabindex="-1"])');
  if (b && b !== document.activeElement && document.activeElement?.tagName !== 'INPUT') { b.focus({ preventScroll: true }); byPointer = b; }
  else if (!b && document.activeElement?.tagName === 'BUTTON' && stage.contains(document.activeElement)) {   // the pointer left it: no stale highlight
    document.activeElement.blur(); byPointer = null;
  }
});
let byPointer = null;
// leaving the menu area, or the window, clears a selection the pointer made; the arrow keys pick up from the last one
const dropPointerFocus = () => { const a = document.activeElement; if (a?.tagName === 'BUTTON' && stage.contains(a)) a.blur(); byPointer = null; pointerAt = ''; };
stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') dropPointerFocus(); });
document.addEventListener('mouseleave', dropPointerFocus);
window.addEventListener('keydown', () => { byPointer = null; }, true);   // a key press makes the selection the keyboard's own
// a click on the backdrop or on a panel keeps the selection where it is. The room code stays selectable.
stage.addEventListener('mousedown', (e) => { if (!e.target.closest?.('button, input, label, .code')) e.preventDefault(); });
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
  meName.textContent = player.name || lead.name;   // the player's own name once they have given one, with their lead beside it
  meSub.replaceChildren(player.name ? el('i', { text: lead.name }) : '', 'Floor', el('i', { text: String(store.get('progress', { mission: 1 }).mission) }), `of ${MISSIONS.length}`, el('i', { text: state.mode === 'solo' ? 'Solo' : 'Two' }));
  wSaved.textContent = `${savedCount()} / ${MISSIONS.length}`;
  for (const b of tabBtns) b.dataset.tab === state.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
}
function setKeys(list) { keys.replaceChildren(...list.map(([k, t]) => el('span', { class: 'key' }, kbd(k), t))); }
function screen(name, kids, { backTo = null, hints = [['Enter', 'OK']], tab = state.tab, say = 'It is 11:10 at night. Four strangers are about to cross the skywalk.', lobby = false } = {}) {
  state.backTo = backTo; state.tab = tab;
  if (name !== 'host' && name !== 'join') leaveRoom();   // leaving the room screens leaves the room
  root.classList.toggle('behind', !lobby); setLobby(state.lead);
  if (live) { live.wanted = lobby && !root.hidden; if (live.wanted) { live.setLead(state.lead); live.start(); } else live.stop(); }
  ticker.textContent = say;
  stage.replaceChildren(el('div', { class: 'wrap', 'data-screen': name }, kids));
  stage.classList.toggle('open', name === 'pause');   // the dial of the pause screen runs on past the stage
  stage.scrollTop = 0;
  setKeys(backTo ? [...hints, ['Esc', state.paused ? 'Back to pause' : 'Back']] : hints);
  drawHud(); layoutLobby();
  const first = stage.querySelector('[data-first]') || stage.querySelector('button:not([disabled]), input');
  if (first) first.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ parts
// the path: stepped tabs back up the tree, then a light title bar, then the rows, then the rest of the column
const pathEl = (path) => el('div', { class: 'path' }, path.map(([label, to], i) => el('button', { type: 'button', tabindex: '-1', on: { click: () => to() } }, i === 0 ? glyph('home', 12) : null, label)));
function listCol(path, title, rows) {
  return el('div', { class: 'list' }, pathEl(path), el('div', { class: 'title', text: title }), rows, el('div', { class: 'rest' }));
}
function row(label, fn, { sub, value, chev = true, disabled, first, onFocus } = {}) {
  const r = el('button', { class: 'row', type: 'button', disabled, 'data-first': first || null, on: { click: fn } },
    el('span', { class: 'lab' }, el('span', { text: label }), sub ? el('small', { text: sub }) : null),
    value != null ? el('span', { class: 'val', text: value }) : (chev ? el('span', { class: 'chev', text: '›' }) : null));
  if (onFocus) { r.addEventListener('focus', onFocus); r.addEventListener('mouseenter', onFocus); }
  return r;
}
const picEl = (src, alt = '') => el('div', { class: 'pic' }, el('img', { src, alt }));
function box(title, { note, sub, text = [], pic, alt = '', kids = [], wide = false } = {}) {
  return el('section', { class: `box${wide ? ' wide' : ''}` },
    el('div', { class: 'hd' }, el('span', { text: title }), note ? el('small', { text: note }) : null),
    sub ? el('div', { class: 'sub', text: sub }) : null,
    text.length ? el('div', { class: 'tx' }, text.map((t) => (typeof t === 'string' ? el('p', { text: t }) : t))) : null,
    kids,
    pic ? picEl(pic, alt) : null);
}
const kv = (k, v, hot) => el('div', { class: `kv${hot ? ' hot' : ''}` }, el('span', { text: k }), el('span', { text: v }));
const subStrip = (t) => el('div', { class: 'sub', text: t });

// ------------------------------------------------------------------ home: a wide banner, four tiles, tonight's panel
// only the banner carries a picture (where the player left off); the other tiles are plain: an icon and a name
function tile(cls, icon, img, name, help, fn) {
  return el('button', { class: `tile ${cls}${img ? '' : ' plain'}`, type: 'button', on: { click: fn } },
    img ? el('img', { src: img, alt: '' }) : null, el('span', { class: 'slab' }, glyph(icon, 48)), el('span', { class: 'name', text: name }),
    el('span', { class: 'sel' }, el('span', { class: 'big' }, glyph(icon, 44), name), el('span', { class: 'help', text: help })));
}
function home() {
  state.mode = 'solo';   // back from the room screens with no room: the corner says Solo again
  const saved = store.get('progress', null);
  const m = MISSIONS.find((x) => x.id === (saved?.mission || 1));
  const lead = LEADS.find((l) => l.id === state.lead);
  screen('home', [
    el('div', { class: 'hub' },
      // one column of choices on the left: the start card (where you left off), then a plain list; the lead stands on the right
      saved ? tile('banner', 'play', m.img, 'Continue', `${m.name}. ${m.who}, ${m.time}.`, () => leadPick(continueFrom(m.id)))
            : tile('banner', 'play', m.img, 'New game', 'The skywalk. 11:10 PM.', newGame),
      ...(saved ? [tile('', 'fresh', null, 'New game', 'Start again from the skywalk', newGame)] : []),
      tile('', 'missions', null, 'Floors', `${openLevels().length} of ${MISSIONS.length} open`, missions),
      tile('', 'together', null, 'Play together', 'Two laptops, one room code', together),
      tile('', 'settings', null, 'Settings', 'Sound, picture, keys, subtitles', () => settingsScreen()),
      tile('', 'howto', null, 'How to play', 'The keys, one step at a time', howTo),
      el('div', { class: 'lead-col' }, leadDrop(lead)),
    ),
  ], { tab: 'home', lobby: true, hints: [['Q', 'E'], ['Arrows', 'Move'], ['Enter', 'OK']] });
  keys.firstChild.replaceChildren(kbd('Q'), kbd('E'), 'Sections');
}

// The strip over the lobby: the lead's name, and under it a dropdown of the two leads. Choosing a name changes who
// stands in the lobby, there and then. The full "Who are you" screen comes with New game and with Continue.
let leadMenu = null;       // the open dropdown's close(), for Esc and for a click anywhere else
let leadFocus = false;     // the next home screen starts on the strip (a name was just chosen there)
function leadDrop(lead) {
  const close = (refocus) => { if (list.hidden) return; list.hidden = true; btn.setAttribute('aria-expanded', 'false'); leadMenu = null; if (refocus) btn.focus({ preventScroll: true }); };
  const open = () => { list.hidden = false; btn.setAttribute('aria-expanded', 'true'); leadMenu = close; list.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true }); };
  const choose = (id) => {
    leadMenu = null;
    if (id !== state.lead) { state.lead = id; store.set('lead', id); }
    leadFocus = true; home();   // the lobby, the name in the corner and the strip all follow
  };
  const btn = el('button', { class: 'lead-strip', type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': `You are ${lead.name}. Change lead`, 'data-first': leadFocus || null,
    on: { click: () => (list.hidden ? open() : close(true)) } },
  el('strong', { text: lead.name }), el('span', {}, 'Change lead', el('span', { class: 'chev', text: '›' })));
  const list = el('div', { class: 'lead-list', role: 'listbox', 'aria-label': 'Lead', hidden: true },
    LEADS.map((l) => el('button', { class: 'lead-opt', type: 'button', role: 'option', 'aria-selected': String(l.id === state.lead), on: { click: () => choose(l.id) } },
      el('span', { text: l.name }), l.id === state.lead ? el('small', { text: 'In the lobby' }) : null)));
  leadFocus = false; leadMenu = null;
  // the keyboard moving on to a tile closes it; the pointer wandering off (which only drops the highlight) does not
  const drop = el('div', { class: 'lead-drop', on: { focusout: (e) => { if (e.relatedTarget && !drop.contains(e.relatedTarget)) close(false); } } }, btn, list);
  return drop;
}
window.addEventListener('pointerdown', (e) => { if (leadMenu && !e.target.closest?.('.lead-drop')) leadMenu(false); }, true);

// ------------------------------------------------------------------ your name: the first step of New game
// A nickname and nothing else, with a Skip. It is written on the screen where the game would say "You" (the SAVED card,
// the credits, the pause and Levels screens, your partner's screen in a room) and never spoken: the voices are recorded.
// A named player's progress and save times are kept online under a six-character code (src/net/player.js).
// New game goes straight to how you play: the name was asked once, after the opening (askNameOnce below)
const newGame = () => modePick();
// After the opening and the judges' note, the first visit asks for a name once, with Play as guest beside it.
// Asked once per browser ('bat.asked'); a player can still set or change it under Settings, Player.
function askNameOnce() {
  if (goLevel || player.name || new URLSearchParams(location.search).has('noname')) return;
  try { if (localStorage.getItem('bat.asked')) return; } catch { return; }
  const ask = () => {
    if (root.hidden || state.tab !== 'home') { dispatchEvent(new CustomEvent('bat:name-done')); return; }
    // 'bat.asked' is written only once it is answered: a refresh on this page brings it back, and the judges' note
    // (about-note.js) keeps waiting while it is up
    // a blank page of its own (owner, 13 Dec): the question, the box, Continue and Play as guest, nothing else; then the lobby
    const input = el('input', { type: 'text', id: 'first-name', maxlength: String(player.NAME_MAX), autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your name' });
    const msg = el('p', { class: 'fn-msg', 'aria-live': 'polite' });
    const done = () => { try { localStorage.setItem('bat.asked', '1'); } catch { /* this visit only */ } page.hidden = true; page.replaceChildren(); drawHud(); home(); dispatchEvent(new CustomEvent('bat:name-done')); };   // the judges' note comes now (about-note.js)
    const go = (e) => { e?.preventDefault(); const n = cleanName(input.value); if (!n) { msg.textContent = 'Type a name, or play as a guest.'; input.focus(); return; } player.enter(n); done(); };
    const page = el('div', { id: 'first-name-page', role: 'dialog', 'aria-label': 'Your name' },
      el('form', { on: { submit: go }, novalidate: true },
        el('label', { for: 'first-name', text: 'Enter your nickname' }), input, msg,
        el('div', { class: 'fn-btns' }, el('button', { type: 'submit', class: 'fn-go', text: 'Continue' }), el('button', { type: 'button', class: 'fn-guest', text: 'Play as guest', on: { click: done } }))));
    document.body.append(page); input.focus();
  };
  // straight after the opening, before the judges' note (which waits for 'bat:name-done'); a note already up goes first
  if (window.__aboutNote === 'up') addEventListener('bat:about-note-done', () => setTimeout(ask, 150), { once: true });
  else ask();
}
function nameScreen({ next = modePick, back = home, path = [['Home', home], ['New game', newGame]], renaming = false, note = '', first = false } = {}) {
  const had = player.name;
  const input = el('input', { type: 'text', id: 'player-name', maxlength: String(player.NAME_MAX), autocomplete: 'off', spellcheck: 'false', 'data-first': true, value: had, 'aria-describedby': 'player-name-msg' });
  const msg = el('p', { class: 'error', id: 'player-name-msg', 'aria-live': 'polite' }, note ? el('b', { text: note }) : null);
  const eg = (n) => n || 'You';
  const kSave = kv('A save', ''), kEnd = kv('Credits', ''), kRoom = kv('Play together', '');
  const draw = () => {
    const n = cleanName(input.value);
    if (n && msg.textContent.startsWith('Type a name')) msg.textContent = '';
    kSave.lastChild.textContent = `${eg(n)} saved Grace`; kEnd.lastChild.textContent = n ? `Saved by ${n}` : 'No name shown';
    kRoom.lastChild.textContent = n ? `Your partner sees ${n}` : 'Your partner sees your lead';
    const lab = goRow.querySelector('.lab span'); lab.textContent = renaming ? 'Save the name' : n && n.toLowerCase() === had.toLowerCase() ? `Play as ${n}` : 'Continue';
  };
  const go = (e) => {
    e?.preventDefault();
    const n = cleanName(input.value);
    if (!n) { msg.replaceChildren(el('b', { text: 'Type a name first.' }), renaming ? '' : ' Or choose Play as guest: the game plays the same without one.'); input.focus(); return; }
    if (renaming) player.rename(n); else player.enter(n);
    drawHud(); next();
  };
  const goRow = row('Continue', go, { sub: `Up to ${player.NAME_MAX} letters. No account, nothing personal` });
  const rows = [goRow];
  if (!renaming && !had) rows.push(row('Play as guest', () => next(), { sub: 'No name needed. Your progress stays on this laptop' }));
  if (!renaming && had) rows.push(row(`Not ${had}`, () => { player.forget(true); drawHud(); nameScreen({ next, back, path, note: 'A new player. The night starts from the beginning.' }); }, { sub: 'Somebody else is playing: start them fresh' }));
  // (a save from another laptop is loaded under Settings, Player: the name prompt keeps to the name)
  input.addEventListener('input', draw);
  screen('name', [el('div', { class: 'cols' },
    listCol(path, renaming ? 'Your name' : 'Who is playing', rows),
    box('Your name', { text: [el('form', { on: { submit: go }, novalidate: true }, el('label', { class: 'lbl', for: 'player-name' }, 'What should the game call you', input)), msg] }),
    box('Where it shows', { kids: [subStrip('On screen'), kSave, kEnd, kRoom, kv('Spoken', 'Never. The voices are recorded'),
      subStrip('Kept online'), kv('What', 'Name, floors, times'), kv('Why', 'Saves follow you. Fastest saves'), kv('Status', serverText())] }),
  )], { backTo: back, tab: state.tab === 'settings' ? 'settings' : 'home', hints: [['Enter', 'OK']], say: 'A nickname is all the game asks for. Or play as a guest.' });
  draw(); input.select?.();
}
// a save from another laptop, by its six-character code
function codeScreen({ back = home, path = [['Home', home], ['Save code', () => {}]], done = home } = {}) {
  const input = el('input', { type: 'text', id: 'save-code', maxlength: '7', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'data-first': true });
  const msg = el('p', { class: 'error', 'aria-live': 'polite' });
  let trying = 0;
  const go = (e) => {
    e?.preventDefault();
    const code = cleanCode(input.value), mine = ++trying;
    if (code.length !== 6) { msg.replaceChildren(el('b', { text: 'Needs six letters or digits.' }), ` You typed ${code.length}.`); return; }
    msg.replaceChildren(el('b', { text: 'Looking for your save.' }));
    player.load(code).then((got) => {
      if (mine !== trying) return;
      state.lead = store.get('lead', 'sam'); drawHud();
      const n = got.saved.filter((v) => v !== 'end').length;
      done(); ticker.textContent = `Welcome back, ${got.name}. ${n} of ${MISSIONS.length} saved so far.`;
    }).catch((err) => {
      if (mine !== trying) return;
      if (err.message === 'none') msg.replaceChildren(el('b', { text: 'No save with that code.' }), ' Check the six characters. It has no I, O, 0 or 1.');
      else msg.replaceChildren(el('b', { text: 'Could not reach the save server.' }), ' Check the internet and try again.');
    });
  };
  screen('savecode', [el('div', { class: 'cols' },
    listCol(path, 'Load a save', [row('Load', go)]),
    box('Save code', { text: [el('form', { on: { submit: go }, novalidate: true }, el('label', { class: 'lbl', for: 'save-code' }, 'Type the six characters', input)), msg] }),
    box('How it works', { kids: [el('div', { class: 'tx' }, el('p', { text: 'Your code is under Settings, Player, on the laptop you played on. Loading it here replaces the progress on this laptop with yours.' })), subStrip('Server'), kv('Status', serverText())] }),
  )], { backTo: back, tab: state.tab === 'settings' ? 'settings' : 'home', hints: [['Enter', 'Load']], say: 'Carry on a game you started on another laptop.' });
}
// Settings > Player: the name, the save code, a save from another laptop
function playerScreen(note = '') {
  const back = () => settingsScreen('master');
  const desc = box('Description', { text: [note || 'Your name is written on the screen when you save someone. Nobody in the game says it out loud.'] });
  let held = !!note;   // what just happened stays up until the selection moves
  const say = (t) => () => { if (held) { held = false; return; } desc.querySelector('.tx p').textContent = t; };
  const here = [['Home', state.paused ? pause : home], ['Settings', back], ['Player', () => playerScreen()]];
  const copy = row('Copy the save code', async () => {
    const lab = copy.querySelector('.lab span');
    try { await navigator.clipboard.writeText(player.code); lab.textContent = 'Copied'; } catch { lab.textContent = showCode(player.code); }
    setTimeout(() => { if (copy.isConnected) lab.textContent = 'Copy the save code'; }, 2000);
  }, { chev: false, value: showCode(player.code), onFocus: say('Type this code on another laptop (Settings, Player, Load a save) and your progress is there too. Keep it to yourself.') });
  const best = player.best;
  screen('player', [el('div', { class: 'cols' },
    listCol(here, 'Player', [
      row('Name', () => nameScreen({ renaming: true, next: () => playerScreen('Name saved.'), back: () => playerScreen(), path: [...here, ['Name', () => {}]] }), { first: true, value: player.name || 'Not set', onFocus: say('Change how your name is spelled. Your saves stay yours.') }),
      player.code ? copy : null,
      row('Load a save', () => codeScreen({ back: () => playerScreen(), path: [...here, ['Load a save', () => {}]], done: () => playerScreen('Your save is on this laptop now.') }), { onFocus: say('Bring a game from another laptop here with its six-character code.') }),
      player.name ? row('Forget me on this laptop', () => { player.forget(); drawHud(); playerScreen('This laptop no longer knows your name. Your save is still online under your code.'); }, { chev: false, onFocus: say('Takes your name off this laptop. The progress here stays, and nothing more is sent online.') }) : null,
    ]),
    desc,
    box('Player summary', { kids: [subStrip('You'), kv('Name', player.name || 'Not set', true), kv('Save code', showCode(player.code) || 'None'), kv('Saved', `${savedCount()} of ${MISSIONS.length}`),
      subStrip('Your fastest saves'), ...(Object.keys(best).length ? MISSIONS.filter((m) => best[m.id]).map((m) => kv(m.who, clockText(best[m.id]))) : [kv('None yet', 'Save someone')]),
      subStrip('Online'), kv('Status', player.name ? serverText() : 'Off. No name given')] }),
  )], { backTo: back, tab: 'settings', say: 'Only a nickname, your floors and your times are kept online.' });
}

// ------------------------------------------------------------------ new game: mode, then who you are
function modePick() {
  const d = { solo: ['Solo', 'You play one lead. The other follows your call: press Q to send them to a knot.', '/home/tile-story.jpg'],
    alone: ['Solo, one lead', 'Only your lead. The other one stays out of the night, and your lead talks to you instead.', '/home/tile-story.jpg'],
    together: ['Together', 'Two laptops and one room code. One of you sees the thread. The other walks the room with a map.', '/home/tile-together.jpg'] };
  const desc = box('Description', { text: [''], pic: d.solo[2], alt: '' });
  const showD = (k) => () => { desc.querySelector('.tx p').textContent = d[k][1]; desc.querySelector('.pic img').src = d[k][2]; };
  screen('newgame', [el('div', { class: 'cols' },
    listCol([['Home', home], ['New game', newGame]], 'New game', [
      row('Solo', () => { state.mode = 'solo'; store.set('alone', false); leadPick(); }, { first: true, onFocus: showD('solo') }),
      row('Solo, one lead', () => { state.mode = 'solo'; store.set('alone', true); leadPick(); }, { onFocus: showD('alone') }),
      row('Together', () => { state.mode = 'together'; store.set('alone', false); together(); }, { onFocus: showD('together') }),
    ]),
    desc,
    box('Your game', { kids: [subStrip('Story'), kv('Opens on', 'The skywalk'), kv('First floor', (openLevels()[0] || LEVELS[0]).name), subStrip('Progress'), kv('Saved', `${savedCount()} of ${MISSIONS.length}`), kv('Floors open', `${openLevels().length} of ${MISSIONS.length}`)] }),
  )], { backTo: newGame, tab: 'home', say: player.name ? `New game. Choose how you play, ${player.name}.` : 'New game. Choose how you play.' });
}

// "Who are you": the last step of New game, and the first of Continue. `from` says where it came from and what Begin does.
const NEW_GAME = { path: () => [['Home', home], ['New game', newGame], ['Solo', modePick]], backTo: () => modePick, label: 'Begin', begin: () => intro(() => start(firstLevel())) };
// a night already under way in the tower (src/hunt/hunt.js): Continue goes back into the lift, to hunt whoever is next
function huntContinue() {
  let h = null;
  try { h = JSON.parse(localStorage.getItem('bat.hunt') || 'null'); } catch { h = null; }
  const saved = (h && Array.isArray(h.saved)) ? h.saved : [];
  if (!saved.length || saved.length >= 4) return false;
  location.assign(`/lift.html?from=${saved[saved.length - 1]}`);
  return true;
}
const continueFrom = (id) => ({ path: () => [['Home', home], ['Continue', () => leadPick(continueFrom(id))]], backTo: () => home, label: 'Continue', begin: () => huntContinue() || start(id) });
function leadPick(from) {
  if (!from || typeof from.begin !== 'function') from = NEW_GAME;
  const lead = LEADS.find((l) => l.id === state.lead);
  const faces = [
    ...LEADS.map((l) => el('button', { class: 'face', type: 'button', 'aria-pressed': String(state.lead === l.id), 'aria-label': l.name, 'data-first': state.lead === l.id || null,
      on: { click: () => { state.lead = l.id; store.set('lead', l.id); leadPick(from); } } }, el('img', { src: l.img, alt: '' }), el('span', { class: 'nm', text: l.name }))),
    ...OTHERS.map((n) => el('button', { class: 'face', type: 'button', disabled: true, 'aria-label': `${n}, one of the four you save` }, glyph('lock', 22), el('span', { class: 'nm', text: n }))),
  ];
  screen('leadpick', [el('div', { class: 'split pick' },
    el('div', { class: 'list' },
      pathEl(from.path()),
      el('section', { class: 'grid-panel' },
        el('div', { class: 'title' }, el('span', { text: 'Who are you' }), el('small', { text: `${LEADS.indexOf(lead) + 1}/${LEADS.length}` })),
        el('div', { class: 'faces-box' }, el('div', { class: 'faces' }, faces)))),
    el('section', { class: 'detail' },
      el('div', { class: 'figure', style: `background-color: ${lead.sheet}` }, el('img', { src: lead.figure, alt: `${lead.name}, from the character sheet: front three-quarter view.` })),
      el('div', { class: 'top' }, el('strong', { text: lead.name }), el('span', { text: 'Lead' })),
      el('div', { class: 'body' }, el('p', { text: `${lead.role}.` }), el('p', { text: store.get('alone', false) && state.mode === 'solo' ? 'Only you tonight. Your lead talks you through it.' : 'In solo, the other lead goes where you send them.' }),
        el('button', { class: 'primary', type: 'button', text: from.label, on: { click: from.begin } })),
      el('div', { class: 'cond' }, el('span', { text: 'The other four' }), el('span', { text: 'Grace, Joel, Frank and Claire are the people you save.' }))),
  )], { backTo: from.backTo(), tab: 'home', hints: [['Arrows', 'Choose'], ['Enter', 'OK']], say: 'Choose your lead. Each is shown from their character sheet.' });
}

// ------------------------------------------------------------------ play together
// Two laptops, one room code (src/net/room.js). The host keeps the lead they chose; the guest plays the other one.
// Co-op starts on the skywalk and goes on to the kitchen: both open /skywalk.html?play&room=CODE&as=host|guest&lead=…
let lobbyRoom = null;
let ownLead = null;   // a guest's own choice of lead, kept while a room has them play the other one
const leaveRoom = () => { if (lobbyRoom) { lobbyRoom.close(); lobbyRoom = null; } if (ownLead) { state.lead = ownLead; ownLead = null; } };
const serverText = () => (supabaseReady() ? 'Online' : 'This laptop only');
const otherLead = (id) => (id === 'tanu' ? 'sam' : 'tanu');
const leadName = (id) => LEADS.find((l) => l.id === id)?.name || id;
// a player in a room: their own name with their lead beside it, or the lead alone when they gave no name
const asLead = (name, id) => (name ? `${name} (${leadName(id)})` : leadName(id));
function playRoom(code, role) { hide(); location.assign(`/skywalk.html?play&room=${code}&as=${role}&lead=${state.lead}`); }
function together() {
  leaveRoom();
  state.mode = 'together';   // the corner says "Two" on the room screens, not "Solo"
  const d = { host: 'You get a four-letter code. Read it out to your partner.', join: 'Type the four-letter code your partner reads out.', name: 'Your partner sees this name in the room and on their screen while you play.' };
  const desc = box('Description', { text: [d.host], pic: '/home/tile-together.jpg', alt: 'Two people in the kitchen with the thread of light between them.' });
  const showD = (k) => () => { desc.querySelector('.tx p').textContent = d[k]; };
  screen('together', [el('div', { class: 'cols' },
    listCol([['Home', home], ['Play together', together]], 'Room', [row('Host a room', host, { first: true, onFocus: showD('host') }), row('Join a room', join, { onFocus: showD('join') }),
      row('Your name', () => nameScreen({ renaming: true, next: together, back: together, path: [['Home', home], ['Play together', together], ['Your name', () => {}]] }), { value: player.name || 'Not set', onFocus: showD('name') })]),
    desc,
    box('Room summary', { kids: [subStrip('Players'), kv('Needed', '2'), kv('Here', '1'), kv('You', player.name || 'No name given'), subStrip('Night'), kv('Plays', 'The skywalk, then the hunt through the tower'), subStrip('Server'), kv('Status', serverText())] }),
  )], { backTo: home, tab: 'together', say: 'Play together. Each of you opens the game on your own laptop.' });
}
function host() {
  leaveRoom();
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  const copy = row('Copy the code', async () => {
    const lab = copy.querySelector('.lab span');
    try { await navigator.clipboard.writeText(code); lab.textContent = 'Copied'; } catch { lab.textContent = 'Select the code to copy it'; }
    setTimeout(() => { lab.textContent = 'Copy the code'; }, 2000);
  }, { first: true, chev: false });
  const begin = row('Start together', () => { if (!lobbyRoom?.here) return; store.set('lead', state.lead); lobbyRoom.send('go', { code }); setTimeout(() => playRoom(code, 'host'), 250); }, { disabled: true });
  const status = el('p', { class: 'room-status', 'aria-live': 'polite', text: 'Waiting for your partner to type the code.' });
  const here = kv('Here', '1', true), you = kv('You', asLead(player.name, state.lead)), them = kv('Partner', leadName(otherLead(state.lead)));
  screen('host', [el('div', { class: 'cols' },
    listCol([['Home', home], ['Play together', together], ['Host', host]], 'Your room', [copy, begin, row('Start without them', () => { leaveRoom(); state.mode = 'solo'; leadPick(); })]),
    box('Room code', { text: [el('p', { class: 'code', text: code, 'aria-label': `Room code ${code.split('').join(' ')}` }), status] }),
    box('Room summary', { kids: [subStrip('Players'), kv('Needed', '2'), here, you, them, subStrip('Server'), kv('Status', serverText())] }),
  )], { backTo: () => { leaveRoom(); together(); }, tab: 'together', say: 'Waiting for your partner.' });
  const setHere = (on) => {
    here.querySelector('b, strong, span:last-child').textContent = on ? '2' : '1';
    begin.disabled = !on;
    const pn = on ? cleanName(lobbyRoom?.partner?.name) : '';
    them.lastChild.textContent = asLead(pn, otherLead(state.lead));
    status.textContent = on ? `${pn || 'Your partner'} is in. Start when you are both ready.` : 'Waiting for your partner to type the code.';
    ticker.textContent = on ? `${pn || 'Your partner'} is in.` : 'Waiting for your partner.';
    if (on) begin.focus();
  };
  openRoom(code, 'host', { chat: false }).then((r) => {
    lobbyRoom = r; r.hello({ lead: state.lead, code });
    r.onPartner(setHere);
    r.on('hi', (h) => { if (r.here && h?.name) setHere(true); });   // their name can arrive a moment after they do
  }).catch(() => { status.textContent = 'Could not reach the room server. Check the internet, or play solo.'; });
}
function join() {
  leaveRoom();
  const input = el('input', { type: 'text', id: 'room-code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'data-first': true });
  const msg = el('p', { class: 'error', 'aria-live': 'polite' });
  const check = () => {
    const v = input.value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(v)) { msg.replaceChildren(el('b', { text: 'Needs four letters.' }), ` You typed ${v.length}.`); return false; }
    msg.textContent = ''; return true;
  };
  input.addEventListener('blur', () => { if (input.value) check(); });
  let trying = 0;
  const go = (e) => {
    e?.preventDefault();
    if (!check()) return;
    const code = input.value.trim().toUpperCase(), mine = ++trying;
    leaveRoom();
    msg.replaceChildren(el('b', { text: 'Looking for the room.' }));
    openRoom(code, 'guest', { chat: false }).then((r) => {
      if (mine !== trying) { r.close(); return; }
      lobbyRoom = r; r.hello({ joined: true });
      const lost = setTimeout(() => { if (!r.here) msg.replaceChildren(el('b', { text: 'No room with that code.' }), ' Check the four letters with your partner.'); }, 6000);
      r.on('hi', (h) => {
        if (!h?.lead) return;
        clearTimeout(lost);
        // the host keeps their lead, you play the other one
        // (for this room only: backing out gives you your own lead again, and it stays the one the menu remembers)
        if (!ownLead) ownLead = state.lead;
        state.lead = otherLead(h.lead); drawHud();   // the corner names the lead you were just given
        const pn = cleanName(h.name);
        msg.replaceChildren(el('b', { text: `In the room${player.name ? `, ${player.name}` : ''}. You are ${leadName(state.lead)}.` }), ` ${pn || 'Your partner'} plays ${leadName(h.lead)} and starts the night.`);
      });
      r.onPartner((on) => { if (!on) msg.replaceChildren(el('b', { text: 'Your partner left the room.' }), ' Wait for them, or play solo.'); });
      r.on('go', () => playRoom(code, 'guest'));
    }).catch(() => { msg.replaceChildren(el('b', { text: 'Could not reach the room server.' }), ' Check the internet, or play solo.'); });
  };
  screen('join', [el('div', { class: 'cols' },
    listCol([['Home', home], ['Play together', together], ['Join', join]], 'Join a room', [row('Join', go, { chev: true }), row('Play solo instead', () => { leaveRoom(); state.mode = 'solo'; leadPick(); })]),
    box('Room code', { text: [el('form', { on: { submit: go }, novalidate: true }, el('label', { class: 'lbl', for: 'room-code' }, 'Type the four letters', input)), msg] }),
    box('Room summary', { kids: [subStrip('Players'), kv('Needed', '2'), subStrip('Server'), kv('Status', serverText())] }),
  )], { backTo: () => { leaveRoom(); together(); }, tab: 'together', hints: [['Enter', 'Join']], say: 'Join a room with the code your partner gives you.' });
}

// ------------------------------------------------------------------ missions: a table, and the facts of the one in focus
function missions() {
  const info = box('Floor info', { kids: [] });
  const back = state.paused ? pause : home;
  const status = (m) => (m === ENDING ? (selectOpen() ? 'Open' : 'Locked') : m.done ? 'Saved' : m.open ? 'Open' : m.built ? 'Locked' : 'Not built');
  const why = (m) => (m === ENDING ? (selectOpen() ? 'Open' : 'Finish the skywalk first') : m.done ? 'Saved. Play it again any time' : m.open ? 'Open' : m.built ? 'Finish the skywalk first' : 'Not built yet');
  const isOpen = (m) => (m === ENDING ? selectOpen() : m.open);
  const showM = (m) => () => {
    info.replaceChildren(
      el('div', { class: 'hd' }, el('span', { text: 'Floor info' })), subStrip(m === ENDING ? 'The ending' : m.name),
      kv('Place', m.name), kv('Person', m.who), kv('Clock', m.time), kv('Status', why(m), true),
      subStrip('The thread'), el('div', { class: 'tx' }, el('p', { text: m.text })), ...(m !== ENDING && m.built ? fastest(m) : []), isOpen(m) ? picEl(m.img, m.name) : null);
  };
  // the fastest saves of the level in focus, from every named player (src/net/player.js); your own best sits under them
  let boardFor = null;
  const fastest = (m) => {
    const list = el('div', { class: 'board' }, kv('Fastest saves', 'Looking'));
    boardFor = m.id;
    player.board(m.id).then((rows) => {
      if (boardFor !== m.id || !list.isConnected) return;
      list.replaceChildren(...(rows.length ? rows.map((r, i) => kv(`${i + 1}. ${r.name}${r.coop ? ' (together)' : ''}`, clockText(r.secs), r.name === player.name)) : [kv('Nobody yet', 'Be the first')]));
    }).catch(() => { if (boardFor === m.id && list.isConnected) list.replaceChildren(kv('Not reachable', 'Offline')); });
    const mine = player.best[m.id];
    return [subStrip('Fastest saves'), list, mine ? kv(player.name ? `${player.name}, your best` : 'Your best', clockText(mine), true) : null];
  };
  // from the pause screen a level opens on a fresh page, so the one being played is freed
  const go = (m) => () => {
    if (m === ENDING || state.paused) { if (m !== ENDING) store.set('progress', { mission: m.id }); leavePause(); hide(); location.assign(m.page || '/'); } else start(m.id);
  };
  const cells = (list) => list.map((t, i) => el('span', { class: i === 3 ? 'clock' : i === 4 ? 'status' : null, text: t }));
  const head = el('div', { class: 'tr th' }, cells(['No.', 'Place', 'Person', 'Clock', 'Status']));
  const list = ENDING ? [...MISSIONS, ENDING] : MISSIONS;
  const rows = list.map((m, i) => {
    const r = el('button', { class: 'tr', type: 'button', disabled: !isOpen(m), 'data-first': i === 0 || null, 'data-status': status(m).toLowerCase(), on: { click: go(m) } },
      cells([m === ENDING ? 'End' : String(m.id), m.name, m.who, m.time, status(m)]));
    r.addEventListener('focus', showM(m)); r.addEventListener('mouseenter', showM(m));
    return r;
  });
  showM(MISSIONS[0])();
  screen('levels', [el('div', { class: 'split' },
    el('section', { class: 'table' },
      el('div', { class: 'hd' }, el('span', { text: 'Floors' }), el('small', { text: selectOpen() ? 'Every floor is open. Start where you like' : 'Get everyone off the skywalk and every floor opens' })),
      head, rows,
      el('div', { class: 'ft' }, el('span', { text: `${openLevels().length} of ${MISSIONS.length} open` }), el('span', { text: player.name ? `${player.name}: ${savedCount()} saved` : `${savedCount()} saved` }))),
    info,
  )], { backTo: back, tab: 'missions', say: 'One tower, one night. Every floor, fastest saves.' });
}

// ------------------------------------------------------------------ settings: list, description, summary
const SETTINGS = [
  { group: 'Sound', key: 'master', label: 'Volume', kind: 'num', desc: 'Everything you hear, together.' },
  { group: 'Sound', key: 'music', label: 'Music', kind: 'num', desc: 'The score under the rain.' },
  { group: 'Sound', key: 'effects', label: 'Effects', kind: 'num', desc: 'Rain, steps, and the chain as it runs.' },
  { group: 'Controls', key: 'sensitivity', label: 'Mouse speed', kind: 'num', desc: 'How far the view turns when you move the mouse.' },
  { group: 'Picture', key: 'quality', label: 'Picture', kind: 'pick', options: [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], desc: 'Auto starts on High and steps down by itself if the game stutters on your laptop. Medium draws fewer pixels. Low also drops live shadows and mirror puddles.' },
  { group: 'Picture', key: 'fullscreen', label: 'Full screen', kind: 'pick', options: [[false, 'Off'], [true, 'On']], desc: 'Fills the whole screen. Press F at any time to switch. Hold Esc to leave full screen.' },
  { group: 'Picture', key: 'reducedMotion', label: 'Less motion', kind: 'pick', options: [[false, 'Off'], [true, 'On']], desc: 'Stops the drifting backdrop and the trailing thread on the cursor. On every floor it also stops the camera shake, the slow motion, the flashes and the streaks, and keeps the visions short.' },
  { group: 'Access', key: 'subs', label: 'Subtitle size', kind: 'pick', sample: true, options: [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Largest']], desc: 'The size of the words over play: what people say, the captions, your answers and the prompts.' },
  { group: 'Access', key: 'safe', label: 'Colour-safe prompts', kind: 'pick', sample: true, options: [[false, 'Off'], [true, 'On']], desc: 'Prompts in amber on dark with a wider bar and a mark in front, and a blue lamp where the game uses green. Nothing depends on telling red from green.' },
  { group: 'Access', key: 'sfxCaps', label: 'Sound captions', kind: 'pick', options: [[false, 'Off'], [true, 'On']], desc: 'The sounds that matter written on screen as they happen, in the lower left: glass cracking, a spark, a scream, the lift arriving. For playing with the sound low or off.' },
  { group: 'Access', key: 'pace', label: 'More time', kind: 'pick', options: [['normal', 'Off'], ['more', 'A little'], ['most', 'Lots']], desc: 'Every floor clock and the lift clock run slower: a little gives a third more time, lots gives twice the time. The people, the chain and the saves are the same.' },
];
const saveSettings = () => { store.set('settings', settings); window.dispatchEvent(new CustomEvent('bat:settings', { detail: { ...settings } })); };
// how the words over play look with the settings as they are now: a line of speech and a prompt
const sampleEl = () => el('div', { class: 'access-sample', 'aria-hidden': 'true' },
  el('div', { class: 'as-bubble' }, el('b', { text: 'Grace' }), el('p', { text: 'Who left this switched on?' })),
  el('p', { class: 'as-prompt' }, el('span', { class: 'p-name', text: 'Power strip' }), el('span', { class: 'play-kbd', text: access.name('use') }), el('span', { text: 'Switch off' })),
  el('p', { class: 'as-prompt far' }, el('span', { class: 'p-name', text: 'Steam lever' }), el('span', { text: 'walk closer' })));
const fmt = (s) => (s.key === 'fullscreen' ? (isFull() ? 'On' : 'Off') : s.kind === 'num' ? String(settings[s.key]) : (s.options.find(([v]) => v === settings[s.key]) || s.options[0])[1]);
// full screen: the browser only allows it inside a click or a key press, so every switch happens in one
const isFull = () => !!document.fullscreenElement;
function setFull(on) {
  try {
    if (on && !isFull()) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
    if (!on && isFull()) document.exitFullscreen?.()?.catch(() => {});
  } catch { /* not allowed here: the setting stays as it was */ }
}
document.addEventListener('fullscreenchange', () => {
  settings.fullscreen = isFull(); store.set('settings', settings);
  fsBtn.setAttribute('aria-pressed', String(isFull())); fsBtn.lastChild.textContent = isFull() ? 'Exit full screen' : 'Full screen';
  if (state.tab === 'settings' && !root.hidden) settingsScreen('fullscreen');
  layoutLobby();
});
// a player who left full screen on stays in it: the first click or key of a new visit goes back in
if (settings.fullscreen) {
  const again = (e) => { if (e?.code === 'KeyF') return; setFull(true); window.removeEventListener('pointerdown', again, true); window.removeEventListener('keydown', again, true); };
  window.addEventListener('pointerdown', again, true); window.addEventListener('keydown', again, true);
}
function step(s, dir) {
  if (s.key === 'fullscreen') { setFull(!isFull()); return; }
  if (s.kind === 'num') settings[s.key] = Math.max(0, Math.min(100, settings[s.key] + dir * 10));
  else { const i = Math.max(0, s.options.findIndex(([v]) => v === settings[s.key])); settings[s.key] = s.options[(i + dir + s.options.length) % s.options.length][0]; }
  root.dataset.font = settings.font; applyMotion(); saveSettings();
}
function settingsScreen(focusKey = 'master') {
  let cur = focusKey;
  const desc = box('Description', { text: [''], kids: [sampleEl()], pic: '/home/tile-story.jpg', alt: 'The cafe kitchen at night.' });
  const sum = box('Settings summary');
  const drawSum = () => {
    const out = [el('div', { class: 'hd' }, el('span', { text: 'Settings summary' }))]; let g = null;
    for (const s of SETTINGS) { if (s.group !== g) { g = s.group; out.push(subStrip(g)); } out.push(kv(s.label, fmt(s), s.key === cur)); if (s.key === 'sensitivity') out.push(kv('Keys', changedKeys() ? `${changedKeys()} changed` : 'As built', cur === 'keys')); }
    sum.replaceChildren(...out);
  };
  const rows = SETTINGS.map((s) => {
    const val = el('span', { class: 'val' });
    const draw = () => val.replaceChildren(el('i', { text: '‹', 'data-dir': '-1' }), el('b', { text: fmt(s) }), el('i', { text: '›', 'data-dir': '1' }));
    draw();
    const r = el('button', { class: 'row', type: 'button', 'data-key': s.key, 'data-first': s.key === focusKey || null }, el('span', { class: 'lab' }, el('span', { text: s.label })), val);
    const say = () => r.setAttribute('aria-label', `${s.label}: ${fmt(s)}. Left and right arrows change it.`);
    r._change = (dir) => { step(s, dir); draw(); drawSum(); say(); };
    say();
    r.addEventListener('click', (e) => r._change(Number(e.target.closest?.('i')?.dataset.dir) || 1));   // the left arrow steps back; anywhere else steps on
    const focus = () => { cur = s.key; desc.querySelector('.tx p').textContent = s.desc; desc.classList.toggle('sampling', !!s.sample); for (const o of rows) o.removeAttribute('aria-current'); r.setAttribute('aria-current', 'true'); drawSum(); };
    r.addEventListener('focus', focus); r.addEventListener('mouseenter', focus);
    return r;
  });
  drawSum();
  const back = state.paused ? pause : home;
  screen('settings', [el('div', { class: 'cols' },
    listCol([['Home', back], ['Settings', () => settingsScreen()]], 'General', [...rows,
      row('Keys', () => keysScreen(), { value: changedKeys() ? `${changedKeys()} changed` : 'Change', onFocus: () => { cur = 'keys'; desc.querySelector('.tx p').textContent = 'Choose your own keys for walking, Use, Send your partner and Try again.'; desc.classList.remove('sampling'); for (const o of rows) o.removeAttribute('aria-current'); drawSum(); } }),
      row('Player', () => playerScreen(), { value: player.name || 'No name', onFocus: () => { cur = 'player'; desc.querySelector('.tx p').textContent = 'Your name, your save code, and loading a save from another laptop.'; desc.classList.remove('sampling'); for (const o of rows) o.removeAttribute('aria-current'); drawSum(); } }),
      (() => {   // Reset game: asks once more before it clears every save on this browser, then opens a fresh home screen
        let armed = -1e9;   // when it was last pressed: a second press within 5 s resets
        const r = row('Reset game', () => {
          const lab = r.querySelector('.lab span');
          if (performance.now() - armed < 5000) { lab.textContent = 'Resetting'; resetGame(); hide(); location.assign('/'); return; }
          armed = performance.now(); lab.textContent = 'Press again to erase all progress';
          desc.querySelector('.tx p').textContent = 'This clears every save, the floors you opened, the hunt and your name on this laptop, and starts the game as on a first visit. Your settings stay.';
          setTimeout(() => { if (r.isConnected && performance.now() - armed >= 5000) lab.textContent = 'Reset game'; }, 5100);
        }, { chev: false, onFocus: () => { cur = 'reset'; desc.querySelector('.tx p').textContent = 'Start the whole game again as on a first visit: only New game, nothing saved. Asks once more first.'; desc.classList.remove('sampling'); for (const o of rows) o.removeAttribute('aria-current'); drawSum(); } });
        return r;
      })(),
      row('Reset all', () => { Object.assign(settings, DEFAULTS, { keys: {} }); step(SETTINGS[0], 0); settingsScreen(); }, { chev: false })]),
    desc, sum,
  )], { backTo: back, tab: 'settings', hints: [['Up Down', 'Move'], ['Left Right', 'Change']], say: 'Settings are saved on this laptop as you change them.' });
}

// ------------------------------------------------------------------ keys: one row per action; Enter, then the new key
const changedKeys = () => Object.keys(settings.keys || {}).length;
let keyListen = null;   // { id, take(e) } while a row waits for its new key
function keysScreen(focusId = ACTIONS[0].id, note = '') {
  keyListen = null;
  const back = () => settingsScreen('sensitivity');
  const desc = box('Description', { text: [note || ACTIONS.find((a) => a.id === focusId).desc] });
  const say = (t) => { desc.querySelector('.tx p').textContent = t; };
  let held = !!note;   // what just happened stays up until the selection moves
  const fixed = [['Look', 'Mouse'], ['Walk', 'Arrows'], ['Answer', '1 2 3'], ['Pause', 'Esc'], ['Throw', 'G'], ['Full screen', 'F']];
  const rows = ACTIONS.map((a) => {
    const r = row(a.label, () => {
      r.querySelector('.val').textContent = 'Press a key'; r.classList.add('listening');
      say(`Press the key for ${a.label}. Esc keeps ${access.name(a.id)}.`);
      keyListen = { id: a.id, take(e) {
        if (e.key === 'Escape') { keysScreen(a.id); return; }
        if (!canBind(e.code)) { say(`${e.key.length === 1 ? e.key.toUpperCase() : e.key} is kept by the game. Choose a letter (not F or M), Space or Shift.`); return; }
        const had = ACTIONS.find((o) => o.id !== a.id && access.keys[o.id] === e.code);
        settings.keys = access.set(a.id, e.code); saveSettings();
        keysScreen(a.id, had ? `${keyName(e.code)} is ${a.label} now. ${had.label} took ${access.name(had.id)} in exchange.` : `${keyName(e.code)} is ${a.label} now.`);
      } };
    }, { value: access.name(a.id), chev: false, first: a.id === focusId, onFocus: () => { if (held) held = false; else if (!keyListen) say(a.desc); } });
    if (settings.keys?.[a.id]) r.classList.add('changed');
    return r;
  });
  screen('keys', [el('div', { class: 'cols' },
    listCol([['Home', state.paused ? pause : home], ['Settings', back], ['Keys', () => keysScreen()]], 'Keys', [...rows,
      row('Reset keys', () => { settings.keys = {}; saveSettings(); keysScreen(ACTIONS[0].id, 'Every key is back as built.'); }, { chev: false, disabled: !changedKeys() })]),
    desc,
    box('Keys that stay', { kids: [subStrip('Always'), ...fixed.map(([k, v]) => kv(k, v)), subStrip('Yours'), kv('Changed', `${changedKeys()} of ${ACTIONS.length}`, true)] }),
  )], { backTo: back, tab: 'settings', hints: [['Enter', 'Change'], ['Up Down', 'Move']], say: 'Your keys are saved on this laptop and used on every floor.' });
}

// ------------------------------------------------------------------ how to play
function howTo() {
  // the keys and wording come from the level's own team, so they match what the game says on screen
  const K = [
    ['Walk', `${['fwd', 'left', 'back', 'right'].map(access.name).join(' ')} or arrows`, `${['fwd', 'left', 'back', 'right'].map(access.name).join(' ')} or the arrow keys to walk. Keep going and you break into a jog.`],
    ['Look', 'Mouse', 'Look around.'],
    ['Send your partner', access.name('send'), access.say('Look at a knot and press Q to send your partner to it.')],
    ['Cut a knot', access.name('use'), access.say('At your own knot, press E when the ring on the floor pulses. Your partner cuts a moment after you.')],
    ['Try again', access.name('retry'), 'After a miss, one more try.'],
    ['Skip', 'Space', 'Skip the opening card.'],
    ['Pause', 'Esc', 'Frees the mouse and pauses. Click the game to carry on, or press Esc again for the pause screen.'],
  ];
  const desc = box('Description', { text: [''], pic: '/home/tile-together.jpg', alt: 'The cafe kitchen at night, the street outside the window.' });
  const rows = K.map(([a, k, d], i) => row(a, () => {}, { value: k, first: i === 0, onFocus: () => { desc.querySelector('.tx p').textContent = d; } }));
  const back = state.paused ? pause : home;
  screen('howto', [el('div', { class: 'cols' },
    listCol([['Home', back], ['How to play', howTo]], 'Keys', rows),
    desc,
    box('The goal', { kids: [el('div', { class: 'tx' }, el('p', { text: 'Two knots hold the thread. Cut both in the same second and Grace never knows. You get two tries.' })),
      subStrip('The knots'), kv('One', 'Steam lever'), kv('Two', 'Breaker switch'), subStrip('If you miss'), kv('Tries', '2'), kv('Again', `Press ${access.name('retry')}`)] }),
  )], { backTo: back, tab: 'howto', hints: [['Up Down', 'Move']], say: 'Something small is about to start a chain that ends at a person. The game tells you one step at a time.' });
}

// ------------------------------------------------------------------ credits: one sheet
function credits() {
  const st = (k, v) => el('div', { class: 'st' }, el('span', { text: k }), el('span', { text: v }));
  const fig = (src, cap) => el('figure', {}, el('img', { src, alt: '' }), el('figcaption', { text: cap }));
  const card = el('section', { class: 'card', tabindex: '-1', 'aria-label': 'Credits', 'data-first': true },
    el('div', { class: 'who' }, el('div', { class: 'em' }, emblem({ size: 40 })), el('div', { class: 'nm' }, 'By a Thread', el('small', { text: 'Game Jam Hyderabad 2026' })),
      el('div', { class: 'bar', style: `--p:${openLevels().length / MISSIONS.length}` }, el('span', { text: 'Floors' }), el('i'), el('span', { text: `${openLevels().length} / ${MISSIONS.length}` }))),
    el('div', { class: 'col shots' }, el('div', { class: 'hd', text: 'Rooms' }),
      el('div', { class: 'pics' }, fig('/home/tile-story.jpg', 'Cafe kitchen'), fig('/home/skywalk.jpg', 'Skywalk'), fig('/home/tile-missions.jpg', 'Studio')),
      el('div', { class: 'hd', text: 'People' }),
      el('div', { class: 'pics' }, fig('/home/lead-sam.jpg', 'Sam'), fig('/home/lead-tanu.jpg', 'Sky'), fig('/home/tile-together.jpg', 'The thread'))),
    el('div', { class: 'col' }, el('div', { class: 'hd', text: 'Credits' }),
      st('Made by', 'Sam Kamalesan, Tanushka V'), st('Engine', 'three.js, Vite'), st('Physics', 'Jolt Physics, Recast Navigation'), st('Scenes', 'Blender, rendered in Cycles'),
      st('Models', 'Poly Haven (CC0)'), st('Models', 'Sketchfab artists (CC BY 4.0)'), st('People', 'Microsoft Rocketbox (MIT)'),
      st('Textures', 'Poly Haven, ambientCG (CC0)'), st('Type', 'Barlow, Archivo, Cinzel'), st('Type', 'IBM Plex Sans, DSEG7 (OFL)'),
      st('Code help', 'Claude'),
      el('div', { class: 'rank' }, el('span', { text: 'Every artist by name' }), el('span', { text: 'CREDITS.md' }))),
  );
  screen('credits', [card], { backTo: home, tab: 'credits', hints: [], say: 'Every picture in the game is a Blender render of real models.' });
}

// ------------------------------------------------------------------ pause: the mark and its tally on the left, a wheel on the right
function pause() {
  state.paused = true; root.classList.add('pause'); resumeBtn.hidden = false; music.duck('pause', true);
  root.hidden = false; cursor.on();
  const m = MISSIONS.find((x) => x.id === store.get('progress', { mission: 1 }).mission) || MISSIONS[0];
  const items = [
    ['resume', 'Resume', 'Game', resume],
    ['restart', 'Start this floor again', 'Game', () => { const h = pauseHost(); leavePause(); hide(); try { h?.pause?.(false); h?.restart?.(); h?.lock?.(); } catch { /* the level carries on */ } }],
    ['missions', 'Floors', 'Game', () => missions()],
    ['settings', 'Settings', 'Options', () => settingsScreen()],
    ['howto', 'How to play', 'Options', () => howTo()],
    ['quit', 'Quit to home', 'Game', () => { leavePause(); if (goLevel || pauseOnly) location.assign('/'); else show(); }],   // a level page frees its level by leaving
  ];
  const wheel = el('div', { class: 'wheel' });
  const label = el('div', { class: 'label' }, el('small'), el('b'));
  const place = (k) => { label.style.left = `${parseFloat(k.style.left) - k.offsetWidth * 0.68}px`; label.style.top = k.style.top; };   // beside the knob, clear of it when it is selected
  const knobs = items.map(([icon, name, group, fn], i) => {
    const k = el('button', { class: 'knob', type: 'button', 'aria-label': name, 'data-first': i === 0 || null, on: { click: fn } }, glyph(icon, 20));
    k.addEventListener('focus', () => { for (const o of knobs) o.removeAttribute('aria-current'); k.setAttribute('aria-current', 'true'); label.children[0].textContent = group; label.children[1].textContent = name; place(k); });
    return k;
  });
  const arc = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); arc.setAttribute('class', 'arc');
  wheel.append(arc, ...knobs, label);
  const lay = () => {
    const w = wheel.clientWidth, h = wheel.clientHeight; if (!w || !h) return;
    const u = knobs[0].offsetWidth / 50;   // the frame's unit, read back from a knob (menu.css: --knob)
    const R = h * 1.05, cx = w * (NARROW.matches ? 0.8 : 0.56) + R, cy = h / 2;
    arc.setAttribute('viewBox', `0 0 ${w} ${h}`);
    arc.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="${R - 36 * u}" fill="none" stroke="currentColor" stroke-width="${5 * u}" stroke-dasharray="${2 * u} ${14 * u}" opacity="0.5"/><circle cx="${cx}" cy="${cy}" r="${R + 32 * u}" fill="none" stroke="currentColor" stroke-width="0.6" opacity="0.6"/>`;
    knobs.forEach((k, i) => { const a = (i - (knobs.length - 1) / 2) * 0.165; k.style.left = `${cx - R * Math.cos(a)}px`; k.style.top = `${cy + R * Math.sin(a)}px`; });
    place(knobs.find((k) => k.hasAttribute('aria-current')) || knobs[0]);
  };
  const tally = el('div', { class: 'tally' },
    el('div', { class: 't' }, kbd(String(m.id)), `${m.name}`),
    player.name ? el('div', { class: 'n who' }, el('span', { text: 'Playing' }), el('span', { text: player.name })) : null,
    el('div', { class: 'n' }, el('span', { text: 'Saved' }), el('span', { text: String(savedCount()) })),
    el('div', { class: 'n' }, el('span', { text: 'In progress' }), el('span', { text: '1' })),
    el('div', { class: 'n' }, el('span', { text: 'Still to come' }), el('span', { text: String(Math.max(0, MISSIONS.length - savedCount() - 1)) })));
  screen('pause', [el('div', { class: 'pausewrap' }, el('div', { class: 'crest' }, emblem({ size: 260, wire: true }), tally), wheel)], { backTo: resume, hints: [['Up Down', 'Move'], ['Enter', 'OK']] });
  setKeys([['Up Down', 'Move'], ['Enter', 'OK'], ['Esc', 'Resume']]);
  lay(); requestAnimationFrame(lay);
  pause._lay = lay;
}
window.addEventListener('resize', () => { if (state.paused && !root.hidden) pause._lay?.(); });
function leavePause() { music.duck('pause', false); state.paused = false; root.classList.remove('pause'); resumeBtn.hidden = true; }
// Resume, or Esc on the pause menu: the menu is the only pause screen (owner, 13 Dec), so the level goes on at once,
// with no "click to carry on" card left behind it. The mouse is taken back where the browser allows it; where it does
// not (just after Esc let it go), the keys walk and the first click takes it (src/engine/input.js).
function resume() {
  leavePause(); hide();
  const h = pauseHost();
  try { h?.pause?.(false); h?.lock?.(); } catch { /* the level's first click still takes the mouse */ }
}
// a level paused itself (Esc let the mouse go, the window lost focus): the pause menu opens over it
function pauseMenu() { if (state.paused && !root.hidden) return; pause(); }

// ------------------------------------------------------------------ intro and start
function intro(next) {
  const box_ = el('div', { id: 'intro', role: 'dialog', 'aria-label': 'Intro' });
  const video = el('video', { src: INTRO.src, poster: INTRO.poster, playsinline: true, preload: 'auto' });
  music.duck('intro', true);
  const done = () => { music.duck('intro', false); video.pause(); box_.remove(); window.removeEventListener('keydown', onKey, true); next(); };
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
  if (LEVELS.find((l) => l.id === id && l.page && !l.built)) id = firstLevel();   // its page is not in this build
  const g = window.__game;
  if (!g && !LEVELS.find((l) => l.id === id)?.page) {
    screen('loading', [el('div', { class: 'cols' },
      listCol([['Home', home]], 'Still loading', [row('Try again', () => start(id), { first: true }), row('Back to home', home)]),
      box('Still loading', { wide: true, text: ['The kitchen takes a few seconds on the first visit. Try again in a moment.'] }),
    )], { backTo: home, say: 'The game is still loading.' });
    return;
  }
  store.set('progress', { mission: id });
  const level = LEVELS.find((l) => l.id === id);
  // each level loads on its own page (finished levels are freed); on that page already, it is the start card below
  // (a co-op page carries its room code too: /?level=2&room=ABCD&as=host still counts as the kitchen's page)
  const pageUrl = level?.page && new URL(level.page, location.href);
  const here = pageUrl && pageUrl.pathname === location.pathname && pageUrl.searchParams.get('level') === new URLSearchParams(location.search).get('level');
  if (level?.page && !here) { hide(); location.assign(level.page); return; }
  hide();
  // no "click to begin" card (owner, 13 Dec): the level starts the moment its page has built it. The browser only lets
  // a click capture the mouse, so the lock asked for here may be refused: the first click in the level takes it, and
  // until then the keys walk and a drag looks around (src/engine/input.js).
  const go = () => {
    const game = window.__game;
    if (!game?.walk || (game.menu && here)) { setTimeout(go, 100); return; }   // a level page can be faster than its level
    game.walk();
  };
  go();
}

function show() {
  const g = window.__game;
  leavePause();
  if (g?.play?.active) g.mission?.stop?.();
  if (g?.show) try { g.show('hero'); } catch { /* the hero view is optional */ }
  if (document.pointerLockElement) document.exitPointerLock();
  root.hidden = false; cursor.on(); clockStart = performance.now(); tickClock(); home();
  if (!goLevel) music.play('menu');   // a level page goes straight on to its level and its own cue
}
function hide() { root.hidden = true; cursor.off(); if (live) { live.wanted = false; live.stop(); } }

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
    // things that share a row (or column) with the current one come first; among those the nearest, then the leftmost or topmost
    const horiz = dir === 'ArrowLeft' || dir === 'ArrowRight';
    const overlap = horiz ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const gap = horiz ? (dir === 'ArrowRight' ? b.left - a.right : a.left - b.right) : (dir === 'ArrowDown' ? b.top - a.bottom : a.top - b.bottom);
    const d = overlap > 0 ? Math.max(0, gap) * 4 + (horiz ? b.top : b.left) * 0.001 : 1e6 + along + (horiz ? Math.abs(dy) : Math.abs(dx)) * 2;
    if (d < bestD) { bestD = d; best = n; }
  }
  best?.focus();
}
// while the menu or the begin card is up, the game's own keys (Enter walks, 1 2 3 change the shot) stay quiet.
window.addEventListener('keydown', (e) => {
  // F (full screen, at any moment) is public/fullscreen-key.js, loaded first by every page: it never reaches here
  if (document.getElementById('intro')) return;
  if (/^play/.test(document.documentElement.dataset.intro || '')) return;   // the opening (src/intro) is over the page: keys are its own
  if (root.hidden) {
    if (document.getElementById('begin')) e.stopPropagation();
    // in a level, Esc (or P) opens the pause menu, the only pause screen there is
    // (the level stops with it: the menu must never open over a night whose clock is counting down behind it.
    // Resume, or Esc again, takes the pause off.) With the mouse held, the browser lets it go on Esc and the
    // level's lock-lost pause opens the menu (window.__home.pauseMenu).
    else if ((e.key === 'Escape' || e.code === 'KeyP') && !e.repeat && pauseHost()?.active?.() && !(e.target?.closest?.('input, textarea'))) {
      e.stopPropagation(); e.preventDefault();
      const h = pauseHost();
      try { h.pause(true); } catch { /* the menu still opens */ }
      if (h.paused && !h.paused()) return;   // the level would not stop here (a film, a cut): no menu over a running clock
      if (document.pointerLockElement) document.exitPointerLock();
      pause();
    }
    return;
  }
  e.stopPropagation();
  if (keyListen) { e.preventDefault(); if (!e.repeat) keyListen.take(e); return; }   // a Keys row is waiting for its new key
  const inText = document.activeElement?.tagName === 'INPUT';
  if (e.key === 'Escape' && leadMenu) { e.preventDefault(); leadMenu(true); return; }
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

window.__home = { show, hide, pause, pauseMenu, resume, settings };
// ?noboot skips the loading screen: automated layout checks use it
// ?level=2 comes from the end of the skywalk page: go straight to the kitchen's start card, not the menu
const goLevel = Number(new URLSearchParams(location.search).get('level'));
// The live lobby loads next to the game, lead and all, and the loading screen stays up until it has drawn a frame with the
// lead standing in it: the home screen opens on the lobby as it is, not on a picture that the lobby then replaces, and
// the lead is never seen arriving late. Sam approved its two avatars (2026-12-12). ?still shows the pictures instead.
const home3d = !new URLSearchParams(location.search).has('still') && !goLevel && !pauseOnly;   // a level page never builds the lobby
const liveWanted = () => state.tab === 'home' && !root.hidden && !root.classList.contains('behind');
if (home3d) {
  live = makeLiveLobby(lobbyEl, { reduced });
  let seen = false;
  live?.onChange(() => {
    lobbyEl.classList.toggle('live-on', !!(live.ready() && live.hasLead() && !live.failed));
    if (!live.ready() || seen) return;
    seen = true;
    // its first frame arrives under the loading screen: it is simply there when that screen leaves, with no fade of its own
    const c = lobbyEl.querySelector('canvas.live');
    if (c && document.getElementById('boot')) { c.style.transition = 'none'; void c.offsetWidth; c.style.transition = ''; }
  });
  live?.setLead(state.lead);   // the lead's model comes down with the room, not after it
  live?.preload(LEADS.map((l) => l.id));   // and the other lead's, behind the opening, so changing the lead is instant
  live?.loaded.then(() => { if (liveWanted()) { live.wanted = true; live.setLead(state.lead); live.start(); } });
}
// resolves once the live lobby shows (or never will: no WebGL, less motion, a load that failed)
const lobbyUp = () => new Promise((resolve) => {
  if (!live || reduced()) { resolve(); return; }
  const check = () => { if (live.failed || live.ready()) resolve(); };
  live.onChange(check); live.loaded.then(check); check();
});
if (!pauseOnly) (new URLSearchParams(location.search).has('noboot') ? Promise.resolve() : loaderJs().then(({ boot }) => boot({ view: lobbyUp }))).then(() => {
  show();
  askNameOnce();   // after the opening and the judges' note, once per browser
  const l = LEVELS.find((x) => x.id === goLevel);
  if (l && l.built) start(l.id);   // the menu checked it was open before sending the player here
});
// The moment the lobby is on screen, level 1 starts coming down behind it, with the ring in the corner. New game then
// opens a page that finds most of it in the cache; its loading screen covers only what had not arrived.
if (!goLevel && !pauseOnly && !new URLSearchParams(location.search).has('still')) loaderJs().then(({ onScreen }) => onScreen).then(() => ringJs()).then(({ loadNext }) => loadNext('skywalk', { label: 'Level 1', raise: true }));
