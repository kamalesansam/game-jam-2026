// The failure beat. The death happens off screen; the player sees how it started.
//   show({title, cause, steps: [{text}], sound?, onStep?})  returns a promise; failure.cancel() ends it early
// It fades to black and plays the sound. For each step it calls onStep(i) (cut the camera there), then shows
// steps[i].text over the picture for a few seconds. It ends with "What you missed" and the cause.
// Space, Enter or Escape shortens the waits. The screen is clear again when the promise resolves.
import { sound } from '../engine/sound.js';

const CSS = `
#fail-fade{position:fixed;inset:0;background:#060607;opacity:0;transition:opacity .9s ease;pointer-events:none;z-index:70}
#fail-fade.dark{opacity:1}
#fail-box{position:fixed;left:50%;bottom:8vh;transform:translateX(-50%);width:min(780px,88vw);padding:20px 26px 22px;background:rgba(8,8,10,.82);border-top:2px solid #c8242b;color:#e8e5de;font:500 20px/1.45 Archivo,system-ui,sans-serif;opacity:0;transition:opacity .45s ease;pointer-events:none;z-index:71}
#fail-box.on{opacity:1}
#fail-box h3{margin:0 0 10px;font:700 12px/1 Archivo,system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#c8242b}
#fail-box .step{margin:0;min-height:1.45em}
#fail-box .cause{margin-top:14px;padding-top:12px;border-top:1px solid rgba(214,212,206,.22);font-size:17px;color:#cfccc4}
#fail-box .cause[hidden]{display:none}
#fail-box .cause b{display:block;margin-bottom:6px;font:700 12px/1 Archivo,system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#c9c6bd}
`;

let els = null;
let skip = false;


function dom() {
  if (els) return els;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const fade = document.createElement('div'); fade.id = 'fail-fade';
  const box = document.createElement('div'); box.id = 'fail-box';
  box.innerHTML = '<h3></h3><p class="step"></p><div class="cause" hidden><b>What you missed</b><p></p></div>';
  document.body.append(fade, box);
  els = { fade, box, title: box.querySelector('h3'), step: box.querySelector('.step'), cause: box.querySelector('.cause'), causeText: box.querySelector('.cause p') };
  return els;
}

// One screen at a time. cancel() ends the one showing at once (a restart mid-death): its promise resolves straight
// away with { cancelled: true }, and the screen is clear. Callers that ignore the result keep working.
let gen = 0;
let wake = null;   // ends the wait in progress early, on cancel

export const failure = {
  get open() { return !!wake; },
  async show({ title = '', cause = '', steps = [], sound: snd = null, onStep = null } = {}) {
    const d = dom();
    const my = ++gen;
    const alive = () => my === gen;
    skip = false;
    const pause = (ms) => new Promise((r) => { const id = setTimeout(r, skip ? Math.min(ms, 350) : ms); wake = () => { clearTimeout(id); r(); }; });
    const onKey = (e) => { if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') skip = true; };
    window.addEventListener('keydown', onKey, true);
    try {
      d.title.textContent = title;
      d.step.textContent = '';
      d.cause.hidden = true;
      d.fade.classList.add('dark');
      await pause(900);
      if (!alive()) return { cancelled: true };
      if (snd) sound.play(snd);
      for (let i = 0; i < steps.length; i++) {
        if (onStep) await onStep(i);
        if (!alive()) return { cancelled: true };
        d.step.textContent = steps[i].text || '';
        d.fade.classList.remove('dark');
        d.box.classList.add('on');
        await pause(3200);
        d.box.classList.remove('on');
        if (!alive()) return { cancelled: true };
        await pause(400);
        if (!alive()) return { cancelled: true };
      }
      if (cause) {
        d.step.textContent = '';
        d.causeText.textContent = cause;
        d.cause.hidden = false;
        d.fade.classList.remove('dark');
        d.box.classList.add('on');
        await pause(5200);
        d.box.classList.remove('on');
        if (!alive()) return { cancelled: true };
        await pause(400);
      }
      return { cancelled: !alive() };
    } finally {
      window.removeEventListener('keydown', onKey, true);
      if (alive()) { wake = null; d.box.classList.remove('on'); d.fade.classList.remove('dark'); }
    }
  },
  // end the screen now, if one is showing
  cancel() {
    if (!wake) return;
    gen += 1;
    const w = wake; wake = null; w();
    if (els) { els.box.classList.remove('on'); els.fade.classList.remove('dark'); }
  },
};
