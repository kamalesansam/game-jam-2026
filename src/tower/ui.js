import { FLOORS, PANEL, FRAGMENTS, clockText, label } from './floors.js';
import { dress, keycaps } from '../ui/bigcard.js';
import './tower.css';

// Everything the tower hunt writes on screen: the clock, the dot you look with, one instruction at a time, the line
// under a thing you look at closely and the notes page. (The lift's buttons and counters are in the car itself.) The page (src/tower-main.js) decides what happens; this only shows it.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  e.append(...kids); return e;
};

// how a line on its own looks (the game's big cards, src/ui/bigcard.js): a pause is quiet; a title, and the minute
// someone dies at, come in between film bars; the minute coming too soon lands red; anything else (a save) is warm
const toneOf = (big, small) => (/^paused$/i.test(big) ? 'calm' : /too late/i.test(big) ? 'fail' : /press enter/i.test(small || '') || /\bdies at\b/i.test(big) ? 'title' : 'plain');

export function makeTowerUi() {
  const root = el('div', { id: 'tower', hidden: '' });
  const clock = el('p', { id: 't-clock' }), floor = el('p', { id: 't-floor' });
  const dot = el('div', { id: 't-dot' }), tip = el('p', { id: 't-tip', role: 'status' });
  const bars = el('div', { id: 't-bars' }), see = el('p', { id: 't-see', hidden: '' });
  const cut = el('div', { id: 't-cut' }), flash = el('div', { id: 't-flash', hidden: '' });
  const say = el('div', { id: 't-say', hidden: '' }, el('p', { class: 'big' }), el('p', { class: 'small' }));

  // the notes
  const fragCards = new Map();
  const frags = el('div', { class: 'frags' });
  for (const f of FRAGMENTS) {
    const pic = el('div', { class: 'pic' }), seen = el('p', { class: 'seen' });
    const card = el('div', { class: 'frag' }, pic, el('p', { text: f.label }), seen);
    fragCards.set(f.id, { card, pic, seen });
    frags.append(card);
  }
  const floorsEl = el('div', { class: 'floors' });
  const notes = el('div', { id: 't-notes', hidden: '' }, el('h2', { text: 'What you saw' }), frags, floorsEl, el('p', { class: 'foot', text: 'Tab closes your notes. The clock does not stop.' }));

  root.append(clock, floor, dot, flash, bars, see, tip, notes, say, cut);
  document.body.append(root);

  let tipUntil = 0, now = 0, cutFor = 0, flashFor = 0;
  const ui = {
    root,
    show(on) { root.hidden = !on; },
    clock(left, on = true) { clock.hidden = !on; clock.textContent = clockText(left); clock.classList.toggle('late', left < 20); },
    floor(id) { floor.textContent = id ? `${label(id)}  ${FLOORS[id].plate}` : ''; },
    dot(state) { dot.hidden = state === null; dot.classList.toggle('on', !!state); },
    // one instruction: it stays until the thing is done (seconds = 0) or for a while. The keys it names are drawn as keys.
    tip(text, seconds = 0) { keycaps(tip, text || ''); tip.classList.toggle('on', !!text); tipUntil = text && seconds ? now + seconds : 0; },
    // looking closely at a thing
    see(text, keys = '') { bars.classList.toggle('on', !!text); see.hidden = !text; if (text) { see.textContent = text; if (keys) see.append(el('small', { text: keys })); } },
    // a film is playing: only the picture
    film(on) { root.classList.toggle('film', on); },
    // a fragment of the hint, back on screen for a moment
    flash(url, seconds = 0.5) { if (!url) return; flash.style.backgroundImage = `url(${url})`; flash.hidden = false; flashFor = seconds; },
    // black for a moment
    cut(seconds) { cut.classList.add('on'); cutFor = seconds; },
    // dark: on black. low: in the lower third, so the picture's subject stays clear of the words. tone: as the game's
    // big cards (src/ui/bigcard.js), guessed from the words if not given. It arrives and leaves the way they do.
    say(big, small = '', dark = false, low = false, tone = null) {
      if (big) { say.classList.toggle('dark', dark); say.classList.toggle('low', low); say.children[0].textContent = big; }
      dress(say, big, small || '', tone || toneOf(big, small));
    },
    notes: {
      get open() { return !notes.hidden; },
      // book: { shots: { fragId: dataUrl }, seen: { '15:pipe': true }, hint: bool }
      show(on, book) {
        notes.hidden = !on; floor.style.visibility = on ? 'hidden' : '';   // the page has the floors on it: the corner label steps aside
        if (!on) return;
        for (const f of FRAGMENTS) {
          const c = fragCards.get(f.id);
          c.card.hidden = !(book.hint && book.shots[f.id]);   // a vision not yet seen is not in the notes
          c.pic.style.backgroundImage = c.card.hidden ? '' : `url(${book.shots[f.id]})`;
          const where = [];
          for (const id of PANEL) for (const th of FLOORS[id].things || []) if (th.frag === f.id && book.seen[`${id}:${th.id}`] && !where.includes(id)) where.push(id);
          c.seen.textContent = where.length ? `Like something on ${where.map(label).join(', ')}` : '';
        }
        floorsEl.replaceChildren(...PANEL.filter((id) => !FLOORS[id].locked).map((id) => {
          const got = (FLOORS[id].things || []).filter((th) => book.seen[`${id}:${th.id}`]);
          const list = got.length ? el('ul', {}, ...got.map((th) => el('li', {}, el('b', { text: th.name }), el('span', { text: th.text }))))
            : el('p', { class: 'none', text: book.been[id] ? 'Nothing looked at yet.' : 'Not been here yet.' });
          return el('div', { class: 'floor' }, el('h3', {}, el('b', { text: label(id) }), ` ${FLOORS[id].plate}`), list);
        }));
      },
    },
    tick(dt) {
      now += dt;
      if (tipUntil && now > tipUntil) ui.tip('');
      if (cutFor > 0) { cutFor -= dt; if (cutFor <= 0) cut.classList.remove('on'); }
      if (flashFor > 0) { flashFor -= dt; if (flashFor <= 0) flash.hidden = true; }
    },
  };
  return ui;
}

// the lift's own sounds live in their own file, so a page that only has the car (the skywalk's lobby) can use them
export { makeLiftSound } from './lift-sound.js';
