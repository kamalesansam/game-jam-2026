// The game picker (games.html): one featured game, then a grid of every game in list.js.
// A game page comes back here with ?won=<id> after a win or ?from=<id> when the player leaves.
import { GAMES } from './list.js';
import { drawThumb } from './thumbs.js';

const q = new URLSearchParams(location.search);
// back from a game: ?won= / ?done= after a win, ?from= / ?left= when the player left
const justWon = q.get('won') || q.get('done');
const back = justWon || q.get('from') || q.get('left');
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const won = new Set(read('bat.worlds.won', []));
if (justWon && !won.has(justWon)) { won.add(justWon); try { localStorage.setItem('bat.worlds.won', JSON.stringify([...won])); } catch { /* memory only */ } }
const played = new Set(read('bat.games.played', []));
document.getElementById('g-coins').textContent = String(read('bat.coins', 0));

const W = 480, H = 270;
const canvases = [];
function thumb(game, big = false) {
  const c = document.createElement('canvas');
  c.width = big ? 960 : W; c.height = big ? 540 : H;
  c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d');
  const draw = (t) => { ctx.save(); ctx.scale(c.width / W, c.height / H); drawThumb(game.thumb, ctx, W, H, t); ctx.restore(); };
  draw(0.9);
  canvases.push({ c, draw, live: big });
  return c;
}
// choosing a game: a loading screen with its art fills the window while its page and code are fetched, then it opens
let going = false;
async function go(game) {
  if (going) return;
  going = true;
  try { localStorage.setItem('bat.games.played', JSON.stringify([...new Set([...played, game.id])])); } catch { /* memory only */ }
  const ov = document.createElement('div');
  ov.className = 'g-load';
  ov.innerHTML = `<div class="g-load-art"></div><div class="g-load-text"><p class="g-tag">${game.tag}</p><p class="g-load-name">${game.name}</p>
    <p class="g-load-pitch">${game.pitch}</p><div class="g-bar"><i></i></div><p class="g-load-state" aria-live="polite">Loading</p></div>`;
  const cv = thumb(game, true); canvases[canvases.length - 1].live = true;
  ov.querySelector('.g-load-art').appendChild(cv);
  document.body.appendChild(ov);
  void ov.offsetWidth; ov.classList.add('on');
  const bar = ov.querySelector('.g-bar i'), stateEl = ov.querySelector('.g-load-state');
  let shown = 0, real = 0;
  const tick = setInterval(() => { shown += (Math.max(real, shown + 0.004) - shown) * 0.25; bar.style.transform = `scaleX(${Math.min(1, shown)})`; }, 30);
  const t0 = performance.now();
  try {
    // warm the browser's cache with the page and its scripts, so the game opens quickly after
    const html = await fetch(game.href).then((r) => r.text()); real = 0.35;
    const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    await Promise.all(srcs.map((u) => fetch(u).catch(() => null))); real = 0.8;
  } catch { /* open it anyway */ }
  const wait = Math.max(0, 1300 - (performance.now() - t0));
  await new Promise((r) => setTimeout(r, wait));
  real = 1; stateEl.textContent = 'Ready';
  await new Promise((r) => setTimeout(r, 350));
  clearInterval(tick);
  location.assign(game.href);
}
// coming back with the browser's back button: no loading screen left over
addEventListener('pageshow', (e) => { if (e.persisted) { document.querySelector('.g-load')?.remove(); going = false; } });
function badge(game) {
  if (won.has(game.id)) return '<span class="g-badge g-won">Solved</span>';
  if (game.story) return '<span class="g-badge">Story</span>';
  if (!played.has(game.id)) return '<span class="g-badge g-new">New</span>';
  return '';
}

// the featured game: the one just won or left, else the first not solved yet
const feat = GAMES.find((g) => g.id === back) || GAMES.find((g) => !won.has(g.id) && !g.story) || GAMES[0];
const fEl = document.getElementById('g-feature');
fEl.innerHTML = `<div class="g-feature-art"></div><div class="g-feature-text">
  <p class="g-tag">${feat.tag}</p><h1>${feat.name}</h1><p class="g-pitch">${feat.pitch}</p>
  <button class="g-play" type="button">${justWon === feat.id ? 'Play again' : 'Play'}</button></div>`;
fEl.querySelector('.g-feature-art').appendChild(thumb(feat, true));
fEl.querySelector('.g-play').addEventListener('click', () => go(feat));
if (justWon === feat.id) fEl.classList.add('g-just-won');

const grid = document.getElementById('g-grid');
for (const game of GAMES) {
  const li = document.createElement('li');
  li.innerHTML = `<button class="g-tile" type="button" data-id="${game.id}"><span class="g-art"></span>
    <span class="g-info"><span class="g-title">${game.name}</span>${badge(game)}<span class="g-line">${game.pitch}</span><span class="g-tag">${game.tag}</span></span></button>`;
  const art = li.querySelector('.g-art'), cv = thumb(game);
  art.appendChild(cv);
  const btn = li.querySelector('.g-tile');
  btn.addEventListener('click', () => go(game));
  // a tile moves while it is hovered or focused
  const rec = canvases[canvases.length - 1];
  for (const [on, ev] of [[true, 'pointerenter'], [false, 'pointerleave'], [true, 'focus'], [false, 'blur']]) btn.addEventListener(ev, () => { rec.live = on; });
  grid.appendChild(li);
}
// arrow keys move between tiles
addEventListener('keydown', (e) => {
  const tiles = [...document.querySelectorAll('.g-tile')], i = tiles.indexOf(document.activeElement);
  const cols = Math.max(1, Math.round(grid.clientWidth / (tiles[0]?.offsetWidth || 1)));
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
  if (step) { e.preventDefault(); tiles[Math.max(0, Math.min(tiles.length - 1, i < 0 ? 0 : i + step))].focus(); }
});

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const t0 = performance.now();
function frame(now) {
  if (!reduce) for (const r of canvases) if (r.live) r.draw((now - t0) / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
