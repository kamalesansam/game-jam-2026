import './clues.css';
import { addClue, clues } from '../hunt/hunt.js';

// The leads' notebook (owner, 13 Dec: go round the floors, talk to each person, ask what they have seen, get clues).
// When someone answers a question, what they said goes in it for the rest of the night (src/hunt/hunt.js keeps it).
// N opens and shuts it on every page of the tower; a small note in the corner says when something new went in.
let book = null, note = null, noteT = 0;
function els() {
  if (book) return;
  book = document.createElement('div'); book.id = 'clue-book'; book.hidden = true;
  note = document.createElement('div'); note.id = 'clue-note';
  document.body.append(book, note);
}
function draw() {
  els();
  const list = clues();
  const h = document.createElement('h3'); h.textContent = 'Notebook. What they told us';
  const body = list.length ? document.createElement('ol') : Object.assign(document.createElement('p'), { className: 'none', textContent: 'Nothing yet. Talk to the people on each floor and ask what they have seen.' });
  if (list.length) for (const c of list) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = c.who; li.append(b, c.text); body.append(li); }
  const k = Object.assign(document.createElement('p'), { className: 'k', textContent: 'N closes the notebook.' });
  book.replaceChildren(h, body, k);
}
export const notebook = {
  // a clue goes in; a short note says so the first time
  add(who, text) {
    if (!addClue(who, text)) return;
    els();
    note.textContent = 'In the notebook. N to read it';
    note.classList.add('on');
    clearTimeout(noteT); noteT = setTimeout(() => note.classList.remove('on'), 3500);
    if (!book.hidden) draw();
  },
  toggle(on) { els(); const show = on ?? book.hidden; if (show) draw(); book.hidden = !show; },
  get open() { return !!book && !book.hidden; },
};
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyN' || e.repeat || e.metaKey || e.ctrlKey) return;
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  notebook.toggle();
});
