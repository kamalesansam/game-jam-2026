// The failure beat. The death happens off screen; the player sees how it started.
//   show({title, cause, steps: [{text}], sound?, onStep?, who?, lines?, vision?, saved?})  returns a promise;
//   failure.cancel() ends it early
// It fades to black and plays the sound. Then, each only when given:
//   who     {name, line}: one card naming the person the night is about and the danger, with a small line under it
//   lines   [text]: captions over the black, one at a time (the links the player saved, then the one they missed)
//   vision  async () => {}: plays the chapter's vision film; the screen is clear while it plays, and show() waits for
//           it to resolve (the film ends, or Space skips it). A vision that throws is passed over.
// For each step it calls onStep(i) (cut the camera there), then shows steps[i].text over the picture for a few
// seconds. It ends with "What you missed" and the cause, and beside it "What you saved": the saved list, when any.
// Space, Enter or Escape ends the wait showing now (Space also skips the vision, in the film player).
// The screen is clear again when the promise resolves. Callers that pass only title, cause and steps work as before.
import { sound } from '../engine/sound.js';
import { letterbox } from './letterbox.js';

const CSS = `
#fail-fade{position:fixed;inset:0;background:#060607;opacity:0;transition:opacity .9s ease;pointer-events:none;z-index:70}
#fail-fade.dark{opacity:1}
#fail-box{position:fixed;left:50%;bottom:8vh;transform:translateX(-50%);width:min(780px,88vw);padding:20px 26px 22px;background:rgba(8,8,10,.82);border-top:2px solid #c8242b;color:#e8e5de;font:500 20px/1.45 Archivo,system-ui,sans-serif;opacity:0;transition:opacity .45s ease;pointer-events:none;z-index:71}
#fail-box.on{opacity:1}
#fail-box h3{margin:0 0 10px;font:700 12px/1 Archivo,system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#c8242b}
#fail-box .step{margin:0;min-height:1.45em}
#fail-box .cause{margin-top:14px;padding-top:12px;border-top:1px solid rgba(214,212,206,.22);font-size:17px;color:#cfccc4}
#fail-box .cause[hidden]{display:none}
#fail-box .lists{display:flex;gap:28px}
#fail-box .lists>div{flex:1}
#fail-box .saved[hidden]{display:none}
#fail-box .saved b{color:#d8b25a}
#fail-box .saved ul{margin:0;padding-left:18px}
#fail-who{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#efece4;text-align:center;opacity:0;transition:opacity .5s ease;pointer-events:none;z-index:72;padding:0 8vw}
#fail-who.on{opacity:1}
#fail-who h2{margin:0;font:700 clamp(26px,3.6vw,46px)/1.15 Archivo,system-ui,sans-serif;letter-spacing:.01em}
#fail-who p{margin:0;font:500 clamp(14px,1.4vw,18px)/1.4 Archivo,system-ui,sans-serif;color:#b9b5ab;letter-spacing:.04em}
#fail-who small{font:700 11px/1 Archivo,system-ui,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#8b877e}
#fail-box .cause b{display:block;margin-bottom:6px;font:700 12px/1 Archivo,system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#c9c6bd}
`;

let els = null;


function dom() {
  if (els) return els;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const fade = document.createElement('div'); fade.id = 'fail-fade';
  const box = document.createElement('div'); box.id = 'fail-box';
  box.innerHTML = '<h3></h3><p class="step"></p><div class="cause" hidden><div class="lists"><div><b>What you missed</b><p></p></div><div class="saved" hidden><b>What you saved</b><ul></ul></div></div></div>';
  const who = document.createElement('div'); who.id = 'fail-who';
  who.innerHTML = '<small></small><h2></h2><p></p>';
  document.body.append(fade, box, who);
  els = { fade, box, who, whoTop: who.querySelector('small'), whoName: who.querySelector('h2'), whoLine: who.querySelector('p'),
    title: box.querySelector('h3'), step: box.querySelector('.step'), cause: box.querySelector('.cause'), causeText: box.querySelector('.cause p'),
    saved: box.querySelector('.saved'), savedList: box.querySelector('.saved ul') };
  return els;
}

// One screen at a time. cancel() ends the one showing at once (a restart mid-death): its promise resolves straight
// away with { cancelled: true }, and the screen is clear. Callers that ignore the result keep working.
let gen = 0;
let wake = null;   // set while a screen is showing; ends the wait in progress at once, on cancel
let now = null;    // ends the wait in progress: Space, Enter or Escape

export const failure = {
  get open() { return !!wake; },
  async show({ title = '', cause = '', steps = [], sound: snd = null, onStep = null, who = null, lines = [], vision = null, saved = [] } = {}) {
    const d = dom();
    const my = ++gen;
    const alive = () => my === gen;
    // each wait ends on its own time, or at once on a key (that wait only), or on cancel
    const pause = (ms) => new Promise((r) => { const id = setTimeout(r, ms); now = () => { clearTimeout(id); now = null; r(); }; });
    wake = () => { if (now) now(); };
    const onKey = (e) => { if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') && now) now(); };
    window.addEventListener('keydown', onKey, true);
    try {
      d.title.textContent = title;
      d.step.textContent = '';
      d.cause.hidden = true;
      d.fade.classList.add('dark'); letterbox.hold('failure', 'screen');
      await pause(900);
      if (!alive()) return { cancelled: true };
      if (snd) sound.play(snd);
      if (who) {   // who the night is about, and from what
        d.whoTop.textContent = who.top || '';
        d.whoName.textContent = who.name || '';
        d.whoLine.textContent = who.line || '';
        d.who.classList.add('on');
        await pause(who.ms || 3400);
        d.who.classList.remove('on');
        if (!alive()) return { cancelled: true };
        await pause(450);
        if (!alive()) return { cancelled: true };
      }
      for (const text of lines) {   // captions over the black, before the film
        d.step.textContent = text; d.box.classList.add('on');
        await pause(2800);
        d.box.classList.remove('on');
        if (!alive()) return { cancelled: true };
        await pause(350);
        if (!alive()) return { cancelled: true };
      }
      d.step.textContent = '';
      if (vision) {   // the film plays on a clear screen
        d.fade.classList.remove('dark'); letterbox.release('failure');   // the film draws its own bars, under its captions
        try { await vision(); } catch (err) { console.warn('the vision could not play', err); }
        if (!alive()) return { cancelled: true };
        letterbox.hold('failure', 'screen');
        if (steps.length || cause) { d.fade.classList.add('dark'); await pause(700); if (!alive()) return { cancelled: true }; }
      }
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
        d.savedList.replaceChildren(...saved.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
        d.saved.hidden = !saved.length;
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
      if (alive()) { letterbox.release('failure'); wake = null; now = null; d.box.classList.remove('on'); d.who.classList.remove('on'); d.fade.classList.remove('dark'); }
    }
  },
  // end the screen now, if one is showing
  cancel() {
    if (!wake) return;
    gen += 1;
    const w = wake; wake = null; w();
    now = null; letterbox.release('failure');
    if (els) { els.box.classList.remove('on'); els.who.classList.remove('on'); els.fade.classList.remove('dark'); }
  },
};
