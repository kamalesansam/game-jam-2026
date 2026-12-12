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
export const introOpen = () => open;

export function showIntro() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div'); el.id = 'intro';
  const row = document.createElement('div'); row.className = 'row';
  for (let i = 0; i < 8; i++) { const b = document.createElement('i'); const h = 10 * 1.42 ** i; b.style.height = `${h}px`; b.style.width = `${Math.max(3, h * 0.2)}px`; b.style.marginRight = `${h * 0.55}px`; b.style.animationDelay = `${0.9 + i * 0.32 * (1 - i * 0.04)}s`; row.append(b); }
  const boom = document.createElement('b'); boom.className = 'boom'; boom.textContent = 'BIG IMPACT'; boom.style.animationDelay = `${0.9 + 8 * 0.3}s`;
  const text = document.createElement('div'); text.className = 'lines';
  for (const [i, [h, p]] of LINES.entries()) { const d = document.createElement('section'); d.style.animationDelay = `${0.4 + i * 2.6}s`; const t = document.createElement('h2'); t.textContent = h; const q = document.createElement('p'); q.textContent = p; d.append(t, q); text.append(d); }
  const go = document.createElement('p'); go.className = 'go'; go.textContent = 'Press Enter to begin'; go.style.animationDelay = `${0.4 + LINES.length * 2.6}s`;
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
