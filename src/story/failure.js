// The failure beat. The death happens off screen; the player sees how it started.
//   show({title, cause, steps: [{text}], sound?, onStep?})  returns a promise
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

const wait = (ms) => new Promise((r) => setTimeout(r, skip ? Math.min(ms, 350) : ms));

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

export const failure = {
  async show({ title = '', cause = '', steps = [], sound: snd = null, onStep = null } = {}) {
    const d = dom();
    skip = false;
    const onKey = (e) => { if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') skip = true; };
    window.addEventListener('keydown', onKey, true);
    try {
      d.title.textContent = title;
      d.step.textContent = '';
      d.cause.hidden = true;
      d.fade.classList.add('dark');
      await wait(900);
      if (snd) sound.play(snd);
      for (let i = 0; i < steps.length; i++) {
        if (onStep) await onStep(i);
        d.step.textContent = steps[i].text || '';
        d.fade.classList.remove('dark');
        d.box.classList.add('on');
        await wait(3200);
        d.box.classList.remove('on');
        await wait(400);
      }
      if (cause) {
        d.step.textContent = '';
        d.causeText.textContent = cause;
        d.cause.hidden = false;
        d.fade.classList.remove('dark');
        d.box.classList.add('on');
        await wait(5200);
        d.box.classList.remove('on');
        await wait(400);
      }
    } finally {
      window.removeEventListener('keydown', onKey, true);
      d.box.classList.remove('on');
      d.fade.classList.remove('dark');
    }
  },
};
