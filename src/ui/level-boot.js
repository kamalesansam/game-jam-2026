// The loading screen on a level's own page (skywalk.html and the levels that follow it onto their own pages).
// The same mark, number and line as the home page's screen (index.html, src/ui/loader.js), driven by real progress only:
// the bytes of the people files as they arrive ('bat:bytes', from src/engine/people.js) and the level's own steps ('bat:load').
// It leaves when the level sets window.__game. Nothing moves on a timer, and the number never goes down.
import './loader.css';

const SHARE = { people: 75, steps: 25 };   // where the time goes on a slow line: the people files are most of it
const SLOW_MS = 8000;

const css = `
@font-face { font-family: "Barlow"; src: url("/fonts/barlow-400.woff2") format("woff2"); font-weight: 400; font-display: swap; }
@font-face { font-family: "Barlow"; src: url("/fonts/barlow-600.woff2") format("woff2"); font-weight: 600; font-display: swap; }
#boot {
  --s5: 32px; --s6: 48px; --inset: clamp(16px, 4.5vw, 72px);
  --ease-standard: cubic-bezier(0.2, 0, 0, 1); --dur-fade: 400ms;
  --dim: color-mix(in srgb, var(--page) 74%, var(--dark));
  --unlit: color-mix(in srgb, var(--page) 14%, var(--dark));
  --mark-h: clamp(144px, 30svh, 288px);
  --fs-pct: clamp(2rem, 1.781rem + 0.899vw, 2.5rem);
  position: fixed; inset: 0; z-index: 35; box-sizing: border-box;
  display: grid; grid-template-rows: minmax(min-content, 1fr) auto minmax(min-content, 1fr); justify-items: center;
  padding: var(--s4) var(--inset); background: var(--dark); color: var(--page);
  font-family: "Barlow", var(--font-ui); font-weight: 400; text-align: center;
}
#boot p { margin: 0; }
#boot .boot-main { grid-row: 2; display: grid; justify-items: center; gap: var(--s5); }
#boot .boot-mark { display: block; height: var(--mark-h); aspect-ratio: 66 / 64; }
#boot .boot-mark .u { fill: var(--unlit); }
#boot .boot-mark .f { fill: var(--page); transform-box: fill-box; transform-origin: 50% 100%; transform: scaleY(0); }
#boot .boot-mark .d { fill: var(--page); opacity: 0; }
#boot .boot-mark .thread, #boot .boot-mark .fray { fill: none; stroke: var(--accent); stroke-linecap: round; }
#boot .boot-mark .thread { stroke-width: 2.8; }
#boot .boot-mark .fray { stroke-width: 1.68; }
#boot .boot-read { display: grid; justify-items: center; gap: var(--s2); }
#boot .boot-pct { font-size: var(--fs-pct); font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums; }
#boot .boot-line { font-size: 1rem; line-height: 1.4; max-width: 34rem; }
#boot .boot-more { grid-row: 3; align-self: start; padding-top: var(--s3); }
#boot .boot-note { font-size: 0.875rem; line-height: 1.5; max-width: 34rem; color: var(--dim); }
#boot .boot-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const markup = `
<div class="boot-main">
  <svg class="boot-mark" viewBox="0 0 66 64" role="img" aria-label="By a Thread">
    <rect class="u" x="23.5" y="9" width="5" height="46" /><rect class="f" x="23.5" y="9" width="5" height="46" />
    <rect class="u" x="48" y="9" width="5" height="46" /><rect class="f" x="48" y="9" width="5" height="46" />
    <rect class="u" x="31.2" y="23" width="3.6" height="3.6" /><rect class="u" x="31.2" y="38" width="3.6" height="3.6" />
    <rect class="d" x="31.2" y="23" width="3.6" height="3.6" /><rect class="d" x="31.2" y="38" width="3.6" height="3.6" />
    <path class="thread" d="M3 41 C9 41 11 25 16.5 25 S23 41 26.5 41 S35 23 40.5 23 S47 39 50.5 39 S56 30 61 29" />
    <path class="fray" d="M61 29 l3 -2.4 M61 29 l3.4 0.4 M61 29 l2.6 2.6" />
    <rect class="u" x="13" y="9" width="5" height="46" /><rect class="f" x="13" y="9" width="5" height="46" />
    <rect class="u" x="37.5" y="9" width="5" height="46" /><rect class="f" x="37.5" y="9" width="5" height="46" />
  </svg>
  <div class="boot-read">
    <p class="boot-pct" aria-hidden="true">0%</p>
    <p class="boot-line" aria-hidden="true"></p>
  </div>
</div>
<div class="boot-more"><p class="boot-note" aria-hidden="true"></p></div>
<p class="boot-say" role="status" aria-live="polite" aria-atomic="true"></p>`;

export function levelBoot(title) {
  if (new URLSearchParams(location.search).has('noboot')) return;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const root = document.createElement('div'); root.id = 'boot'; root.innerHTML = markup; document.body.prepend(root);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('still');
  const $ = (s) => root.querySelector(s);
  const pctEl = $('.boot-pct'), lineEl = $('.boot-line'), noteEl = $('.boot-note'), sayEl = $('.boot-say');
  const fills = [...root.querySelectorAll('.boot-mark .f')].sort((a, b) => a.x.baseVal.value - b.x.baseVal.value);
  const part = { people: 0, steps: 0 };
  let label = `Loading ${title}`, shown = -1, lastChange = performance.now(), saidTen = 0, mb = '';
  sayEl.textContent = `Loading ${title}.`;

  function draw() {
    const p = Math.min(99, SHARE.people * part.people + SHARE.steps * part.steps), pct = Math.floor(p);
    fills.forEach((bar, q) => { bar.style.transform = `scaleY(${Math.min(1, Math.max(0, (p - 25 * q) / 25)).toFixed(4)})`; });
    root.classList.toggle('half', p >= 50);
    const text = `${label.replace(/[.!?]$/, '')}.${mb}`;
    if (pct !== shown || lineEl.textContent !== text) { lastChange = performance.now(); noteEl.textContent = ''; }
    shown = pct; pctEl.textContent = `${pct}%`; lineEl.textContent = text;
    if (Math.floor(pct / 10) > saidTen) { saidTen = Math.floor(pct / 10); sayEl.textContent = `${saidTen * 10} percent.`; }
  }
  window.addEventListener('bat:bytes', (e) => {
    const { got, total } = e.detail || {};
    if (!(total > 0)) return;
    part.people = Math.max(part.people, got / total);
    mb = got < total ? ` ${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB.` : '';
    draw();
  });
  let gone = false;
  function leave() {
    if (gone) return; gone = true; clearInterval(timer);
    root.classList.add('leaving');
    setTimeout(() => root.remove(), root.classList.contains('still') ? 0 : 400);
  }
  window.addEventListener('bat:load', (e) => {
    const { done, total, label: l } = e.detail || {};
    if (window.__game && total > 0 && done >= total) { leave(); return; }
    if (total > 0) part.steps = Math.max(part.steps, done / total);
    if (typeof l === 'string' && l.trim()) label = l.trim().slice(0, 60);
    draw();
  });
  const timer = setInterval(() => {
    if (window.__game) { leave(); return; }
    if (performance.now() - lastChange > SLOW_MS) noteEl.textContent = 'Still loading. The files are large and the connection is slow.';
  }, 250);
  draw();
}
