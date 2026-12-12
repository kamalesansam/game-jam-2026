// The hand-off at the end of a win. The screen changes at once to a full-screen card: "You've made it", the level that
// comes next, and who was saved. The next level opens by itself after HOLD seconds. The count runs on the wall clock
// (src/story/wait.js), so it still ends in a background tab, and a pause holds it. Enter or Space goes on at once.
// One card at a time: a second hand-off while one is up does nothing.
import { waitUnpaused } from './wait.js';

export const HOLD = 3;   // seconds on the card before the next level opens by itself
let current = null;      // { root, cancel } for the card on screen

// handOff({ next, saved, go, isPaused }) -> { cancel }
//   next:     { n, name }, the level that comes next, e.g. { n: 2, name: 'the cafe kitchen' }
//   saved:    the line about who was saved, e.g. 'You saved Grace from the falling rack.'
//   go:       called once, when the card lets the player on (by itself, or at once on Enter or Space)
//   isPaused: true while the game is paused, so the count holds
export function handOff({ next, saved, go, isPaused = () => false }) {
  if (current) return { cancel: current.cancel };
  const root = document.createElement('div');
  root.id = 'handoff';
  root.setAttribute('role', 'status');
  root.style.cssText = 'position:fixed;inset:0;z-index:900;display:grid;place-content:center;text-align:center;background:#070606;color:#e6e6e6;padding:6vh 8vw;box-sizing:border-box;';
  root.append(
    line("You've made it", 'margin:0 0 1.4vh;color:#d02a32;font-size:clamp(0.8rem,1.3vw,1rem);font-weight:700;letter-spacing:0.3em;text-transform:uppercase;'),
    line(`Go to level ${next.n}: ${next.name}.`, 'margin:0;font-size:clamp(2rem,5vw,3.6rem);font-weight:700;line-height:1.1;color:#e6e6e6;'),
    line(saved, 'margin:3.2vh 0 0;font-size:clamp(1rem,1.7vw,1.25rem);color:#b8b8b8;'),
    line('Enter goes on now.', 'margin:5vh 0 0;font-size:0.9rem;color:#858585;'),
  );
  document.body.append(root);
  let timer = null;
  const end = (goNow) => {
    if (!current || current.root !== root) return;   // already on its way out
    current = null;
    if (timer) timer.cancel();
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    if (goNow) go();
  };
  const onKey = (e) => {
    if (e.key !== 'Enter' && e.code !== 'Space') return;
    e.preventDefault(); e.stopPropagation();   // the key goes to this card only, not to the level under it
    end(true);
  };
  window.addEventListener('keydown', onKey, true);
  timer = waitUnpaused(HOLD * 1000, isPaused);
  timer.promise.then((ok) => { if (ok) end(true); });
  const cancel = () => end(false);
  current = { root, cancel };
  return { cancel };
}

function line(text, css) {
  const p = document.createElement('p');
  p.textContent = text;
  p.style.cssText = css;
  return p;
}
