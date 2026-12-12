// The concept card before the first night: small things start disasters, and small things stop them.
// A row of blocks, each bigger than the last, topples from the smallest while three short lines explain the game.
// showIntro() resolves when the player presses Enter, Space or a mouse button (or after the last line, plus a pause).
import './story.css';

const LINES = [
  ['Small beginnings', 'A drop of water. A skillet on the edge. A rope that creaks. Every disaster starts as something tiny.'],
  ['You have seen how it ends', 'You cannot fight the disaster. You can change how it begins.'],
  ['Small can be big too', 'One sugar cube, flicked at the right thing, brings down something many times its size. One word moves a person. Stop the big thing with a small one.'],
];
let open = false;
// the concept card shows once a visit, before whichever chapter is played first
export const introDue = () => { try { return !sessionStorage.getItem('bat.intro'); } catch { return true; } };
const introDone = () => { try { sessionStorage.setItem('bat.intro', '1'); } catch { /* storage off */ } };
export const introOpen = () => open;

export function showIntro() {
  introDone();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div'); el.id = 'intro';
  const row = document.createElement('div'); row.className = 'row';
  for (let i = 0; i < 8; i++) { const b = document.createElement('i'); const h = 10 * 1.42 ** i; b.style.height = `${h}px`; b.style.width = `${Math.max(3, h * 0.2)}px`; b.style.marginRight = `${h * 0.55}px`; b.style.animationDelay = `${0.9 + i * 0.32 * (1 - i * 0.04)}s`; row.append(b); }
  const boom = document.createElement('b'); boom.className = 'boom'; boom.textContent = 'BIG IMPACT'; boom.style.animationDelay = `${0.9 + 8 * 0.3}s`;
  const text = document.createElement('div'); text.className = 'lines';
  for (const [i, [h, p]] of LINES.entries()) { const d = document.createElement('section'); d.style.animationDelay = `${0.4 + i * 2.6}s`; const t = document.createElement('h2'); t.textContent = h; const q = document.createElement('p'); q.textContent = p; d.append(t, q); text.append(d); }
  const go = document.createElement('p'); go.className = 'go'; go.textContent = 'Press Enter to begin'; const gd = 0.4 + LINES.length * 2.6; go.style.animationDelay = `${gd}s, ${gd + 0.6}s`;
  el.append(text, row, boom, go);
  if (reduced) el.classList.add('still');
  document.body.append(el); open = true;
  return new Promise((resolve) => {
    const t0 = performance.now();
    const done = (e) => {
      if (e && e.type === 'keydown' && !['Enter', ' ', 'Escape'].includes(e.key)) return;
      if (performance.now() - t0 < 600) return;   // the key that started the level must not skip it at once
      if (e) { e.preventDefault(); e.stopImmediatePropagation(); }
      window.removeEventListener('keydown', done, true); window.removeEventListener('mousedown', done, true);
      el.classList.add('out'); setTimeout(() => { el.remove(); open = false; resolve(); }, reduced ? 0 : 450);
    };
    window.addEventListener('keydown', done, true); window.addEventListener('mousedown', done, true);
  });
}

// The card before each chapter: a vision is coming, then small tasks. showChapter({ n, title, tasks }) resolves on
// Enter, Space, Escape or a click. It resolves { skip }: true when Space or Escape was the key, so the vision is skipped. tasks: an optional short line on this chapter's small tasks.
export function showChapter({ n, title, tasks = '' }) {
  const el = document.createElement('div'); el.id = 'chapter';
  const h = document.createElement('p'); h.className = 'num'; h.textContent = `Chapter ${['I', 'II', 'III', 'IV', 'V', 'VI'][n - 1] || n}`;
  const t = document.createElement('h2'); t.textContent = title;
  const steps = document.createElement('ol');
  for (const line of ['First, a vision: how tonight ends if nobody acts. Watch for the small thing that starts it.',
    'Then you wake up before it happens, with time to change it.' + (tasks ? ` ${tasks}` : ' Finish the small tasks.')]) { const li = document.createElement('li'); li.textContent = line; steps.append(li); }
  const q = document.createElement('blockquote'); q.textContent = 'They are tiny. But they make a huge impact.';
  const go = document.createElement('p'); go.className = 'go'; go.textContent = 'Press Enter to see the vision. Space skips a vision.';
  const rule = document.createElement('div'); rule.className = 'rule';
  const sign = document.createElement('p'); sign.className = 'sign'; sign.textContent = 'By a thread';
  const sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.append(h, t, rule, steps, q, sign);
  el.append(sheet, go); document.body.append(el); open = true;
  return new Promise((resolve) => {
    const t0 = performance.now();
    const done = (e) => {
      if (e && e.type === 'keydown' && !['Enter', ' ', 'Escape'].includes(e.key)) return;
      if (performance.now() - t0 < 500) return;
      if (e) { e.preventDefault(); e.stopImmediatePropagation(); }
      window.removeEventListener('keydown', done, true); window.removeEventListener('mousedown', done, true);
      // Space and Escape skip the vision the card leads into; Enter and a click watch it
      const skip = !!e && e.type === 'keydown' && (e.key === ' ' || e.key === 'Escape');
      el.classList.add('out'); setTimeout(() => { el.remove(); open = false; resolve({ skip }); }, 350);
    };
    window.addEventListener('keydown', done, true); window.addEventListener('mousedown', done, true);
  });
}
