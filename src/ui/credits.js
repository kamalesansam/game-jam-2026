// The credits roll at the end of the game. Its words come straight from CREDITS.md (the file the jam rules ask for),
// so the screen and the file can never disagree: headings become section titles, table rows become "thing · author",
// and the paragraphs are set as they are. Links are dropped from the screen (they are in the file).
import source from '../../CREDITS.md?raw';

const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/[`*_]/g, '').replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ').trim();
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// CREDITS.md as a list of { title, rows: [[a, b]], text: [..] }
export function parseCredits(md = source) {
  const out = []; let cur = null, head = null;
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('## ')) { cur = { title: plain(line.slice(3)).replace(/\s*\(.*\)\s*$/, ''), note: (line.match(/\((.*)\)\s*$/) || [])[1] || '', rows: [], text: [] }; out.push(cur); head = null; continue; }
    if (!cur || !line || line.startsWith('# ')) continue;
    if (line.startsWith('|')) {
      const cells = line.split('|').slice(1, -1).map((c) => plain(c));
      if (cells.every((c) => /^-*$/.test(c))) continue;
      if (!head) { head = cells; continue; }
      // the name and who made it: the first cell, and the cell under Author / Licence / By when there is one
      const k = head.findIndex((h) => /author|artist|by|licen[cs]e|from/i.test(h));
      cur.rows.push([cells[0], k > 0 ? cells[k] : cells[1] || '']);
      continue;
    }
    head = null;
    const t = plain(line.replace(/^[-*]\s+/, ''));
    if (/https?:\/\//.test(line) && t.replace(/[^a-z]/gi, '').length < 24) continue;   // a line that was only links
    if (t) cur.text.push(t);
  }
  return out.filter((s) => s.rows.length || s.text.length);
}

const CSS = `
#credits{position:fixed;inset:0;z-index:40;overflow:hidden;background:linear-gradient(rgba(4,5,8,.82),rgba(4,5,8,.9));color:#ece7dd;font-family:var(--play-font,var(--font-ui,"Barlow",sans-serif));opacity:0;transition:opacity 1.2s ease}
#credits.on{opacity:1}
#credits[hidden]{display:none}
#credits .view{position:absolute;inset:0 0 58px 0;overflow:hidden;-webkit-mask-image:linear-gradient(transparent,#000 10%,#000 88%,transparent);mask-image:linear-gradient(transparent,#000 10%,#000 88%,transparent)}
#credits p.t b{color:#ece7dd;font-weight:600}
#credits .roll{position:absolute;left:50%;top:0;width:min(880px,88vw);transform:translate(-50%,100vh);will-change:transform;text-align:center;padding-bottom:40vh}
#credits h1{margin:0 0 6px;font-size:clamp(40px,6vw,76px);font-weight:600;letter-spacing:.02em}
#credits .sub{margin:0 0 64px;font-size:15px;letter-spacing:.3em;text-transform:uppercase;color:#ffc98a}
#credits h2{margin:72px 0 18px;font-size:13px;font-weight:600;letter-spacing:.32em;text-transform:uppercase;color:#ff5a48}
#credits h2 small{display:block;margin-top:6px;font-size:11px;letter-spacing:.14em;color:rgba(236,231,221,.5);font-weight:400}
#credits .row{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin:7px 0;font-size:16px;line-height:1.35}
#credits .row span:first-child{text-align:right;color:rgba(236,231,221,.62)}
#credits .row span:last-child{text-align:left;font-weight:600}
#credits p.t{margin:10px auto;max-width:640px;font-size:15px;line-height:1.55;color:rgba(236,231,221,.82);text-wrap:pretty}
#credits .cast{display:flex;justify-content:center;gap:26px;margin:8px 0 10px}
#credits .cast div{width:104px}
#credits .cast i{display:block;position:relative;width:88px;height:88px;margin:0 auto 10px;border-radius:50%;overflow:hidden;background:#15100c;box-shadow:0 0 0 1.5px #ffc98a,0 0 22px rgba(255,170,90,.3)}
#credits .cast img{position:absolute;left:-23%;top:-6%;width:146%}
#credits .cast b{display:block;font-size:15px;font-weight:600;letter-spacing:.14em;text-transform:uppercase}
#credits .by{margin:26px 0 0;font-size:clamp(26px,3.4vw,40px);font-weight:600;letter-spacing:.04em;color:#ffc98a}
#credits .by small{display:block;margin-bottom:8px;font-size:12px;font-weight:600;letter-spacing:.32em;text-transform:uppercase;color:rgba(236,231,221,.6)}
#credits .end{margin-top:120px;font-size:22px;font-weight:600}
#credits .keys{position:absolute;left:0;right:0;bottom:26px;margin:0;text-align:center;font-size:13px;letter-spacing:.08em;color:rgba(236,231,221,.55)}
#credits .buttons{position:absolute;left:50%;top:58%;transform:translate(-50%,0);display:flex;gap:18px;opacity:0;transition:opacity .8s ease;pointer-events:none}
#credits.done .buttons{opacity:1;pointer-events:auto}
#credits .buttons button{font:600 15px var(--play-font,var(--font-ui,"Barlow",sans-serif));letter-spacing:.14em;text-transform:uppercase;padding:14px 26px;color:#ece7dd;background:rgba(20,21,26,.84);border:0;border-left:3px solid #e8261a;cursor:pointer}
#credits .buttons button:hover,#credits .buttons button:focus-visible{background:#e8261a;color:#0b0b0d;outline:0}
#credits .last{position:absolute;left:0;right:0;top:38%;text-align:center;opacity:0;transition:opacity .8s ease}
#credits.done .last{opacity:1}
#credits .last h1{margin:0}
`;

// cast: [{ id, name }] for the roll-call at the top (faces and names only: the owner wants no clock times on screen). onDone(): the roll has run out (the buttons are up).
// by: the player's nickname ('' when they skipped it): the six were saved by them, and the last line thanks them by name.
export function makeCredits({ cast = [], team = [], by = '', onAgain, onMenu }) {
  if (!document.getElementById('credits-css')) { const s = document.createElement('style'); s.id = 'credits-css'; s.textContent = CSS; document.head.appendChild(s); }
  const el = document.createElement('div'); el.id = 'credits'; el.hidden = true;
  const sections = parseCredits();
  const sec = (s) => `<h2>${esc(s.title)}${s.note ? `<small>${esc(s.note)}</small>` : ''}</h2>`
    + s.rows.map(([a, b]) => (b.length > 64 ? `<p class="t"><b>${esc(a)}.</b> ${esc(b)}</p>` : `<div class="row"><span>${esc(a)}</span><span>${esc(b)}</span></div>`)).join('')
    + s.text.map((t) => `<p class="t">${esc(t)}</p>`).join('');
  el.innerHTML = `<div class="view"><div class="roll">
    <h1>By a Thread</h1><p class="sub">Everyone made it</p>
    <div class="cast">${cast.map((c) => `<div><i><img src="/portraits/${c.id}.webp" alt=""></i><b>${esc(c.name)}</b></div>`).join('')}</div>
    ${by ? `<p class="by"><small>Saved by</small>${esc(by)}</p>` : ''}
    ${team.length ? `<h2>Made by</h2>${team.map(([a, b]) => `<div class="row"><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join('')}` : ''}
    ${sections.map(sec).join('')}
    <p class="end">Thank you for playing${by ? `, ${esc(by)}` : ''}.</p>
  </div></div>
  <div class="last"><h1>By a Thread</h1></div>
  <div class="buttons"><button type="button" data-do="again">Play again</button><button type="button" data-do="menu">Menu</button></div>
  <p class="keys">Space speeds it up. Enter skips to the end.</p>`;
  document.body.appendChild(el);
  const roll = el.querySelector('.roll');
  // the buttons only answer once they have been up for a moment: the Enter that skipped the roll must not press one
  const ready = () => done && performance.now() - doneAt > 600;
  el.querySelector('[data-do="again"]').addEventListener('click', () => ready() && onAgain && onAgain());
  el.querySelector('[data-do="menu"]').addEventListener('click', () => ready() && onMenu && onMenu());
  let y = 0, on = false, done = false, doneAt = 0, fast = false;
  const SPEED = 62;   // pixels a second: the whole file in a little over a minute
  window.addEventListener('keydown', (e) => {
    if (!on) return;
    if (e.code === 'Space' && !done) { fast = true; e.preventDefault(); }
    // Enter skips the roll. finish() puts the focus on "Play again" during this same key press, and the browser would
    // then press that button with it (and a held Enter would press it on its repeats): so this press is ours alone.
    if (e.key === 'Enter' && (!done || e.repeat || !ready())) { e.preventDefault(); if (!done) finish(); }
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') fast = false; });
  function finish() { done = true; doneAt = performance.now(); roll.parentElement.style.opacity = '0'; el.classList.add('done'); el.querySelector('.keys').textContent = ''; el.querySelector('[data-do="again"]').focus(); }
  return {
    el,
    get active() { return on; }, get done() { return done; },
    start() { on = true; done = false; y = window.innerHeight; el.hidden = false; requestAnimationFrame(() => el.classList.add('on')); },
    tick(dt) {
      if (!on || done) return;
      y -= SPEED * (fast ? 6 : 1) * dt; roll.style.transform = `translate(-50%, ${y.toFixed(1)}px)`;
      if (y < -roll.offsetHeight + window.innerHeight * 0.45) finish();
    },
  };
}
