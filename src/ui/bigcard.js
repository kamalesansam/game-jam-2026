// The big cards: a level's title, a result, "Paused", "Waiting for your partner". They used to be two plain lines of
// text. Now they share the look of the reward (src/ui/praise.js): a small spaced line between two rules, the big line
// slamming in letter by letter in light, a flare across it, the red thread under it, and the keys in the line below
// drawn as keys. The HUD (src/missions/hud.js) calls dress() from card() and result(), so every level gets it with no
// change of its own. The look is in bigcard.css; the tones are listed there.
//
//   dress(el, big, small, tone?)   el: #m-card or #m-result. tone: 'title' | 'fail' | 'plain' | 'calm' (guessed if not given)
//   keycaps(el, text)              sets el's text with its key names as key caps ("Press R to try again")
import './bigcard.css';
import { sound } from '../engine/sound.js';

// a key named in a line of instruction: after "press" or "hold", a lone capital or a key's name that starts a sentence
// ("R plays it again", "Enter for the next level"), or the four of "W A S D to move"
const KEYS = /(?:(^|[.!?:]\s+)(Space|Enter|Esc|Shift|Tab|[B-HJ-Z])(?=[:,]?\s+[a-z])|(\b[Pp]ress\s+|\b[Hh]old\s+)(Enter|Esc|Space|Shift|Tab|[A-Z]|[1-9])(?![A-Za-z])|()\b([WASD])(?= [ASD]\b| to move\b))/g;
export function keycaps(el, text) {
  text = text || '';
  if (el._caps === text) return;
  el._caps = text; el.textContent = text;
  KEYS.lastIndex = 0;
  if (!text || !KEYS.test(text)) return;
  KEYS.lastIndex = 0;
  const out = document.createDocumentFragment(); let at = 0, m;
  while ((m = KEYS.exec(text))) {
    const lead = m[1] ?? m[3] ?? '', key = m[2] || m[4] || m[6], k0 = m.index + lead.length;
    out.append(text.slice(at, k0));
    const k = document.createElement('kbd'); k.className = 'play-kbd'; k.textContent = key; out.append(k);
    at = k0 + key.length;
    if (/[:,.;!?)]/.test(text[at] || '')) k.classList.add('tight');   // "press E: they come" keeps its colon against the key
  }
  out.append(text.slice(at));
  el.replaceChildren(out);
}

// "11:14 PM. The cafe kitchen." is a time over a place; "Too soon. The knot slipped." is a short line over a longer one
function split(big) {
  const t = String(big).trim();
  const time = /^(\d{1,2}:\d{2}(?::\d{2})?\s*[AP]M)\.\s+(.+)$/i.exec(t);
  if (time) return { kicker: time[1], hero: time[2].replace(/\.$/, '') };
  const parts = t.split(/(?<=[.!?])\s+/);
  if (parts.length === 2 && parts[0].length <= 22) return { kicker: parts[0].replace(/[.!]$/, ''), hero: parts[1].replace(/\.$/, '') };
  return { kicker: '', hero: t.replace(/\.$/, '') };
}
function guess(el, big, small) {
  if (/^\d{1,2}:\d{2}/.test(big)) return 'title';
  if (el.id === 'm-result') return el.classList.contains('dark') || /\b(again|try)\b/i.test(small) ? 'fail' : 'plain';
  if (/^waiting\b|dropped out/i.test(big)) return 'wait';
  return 'calm';
}
const SVG = `<svg class="bc-thread" viewBox="0 0 780 40" preserveAspectRatio="none"><defs><linearGradient id="bcThread" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="780" y2="0">
  <stop offset="0" stop-color="#e23a2e" stop-opacity="0"/><stop offset=".16" stop-color="#e23a2e"/><stop offset=".84" stop-color="#e23a2e"/><stop offset="1" stop-color="#e23a2e" stop-opacity="0"/></linearGradient></defs>
  <path class="th" pathLength="1000" d="M0 20 H780"/><path class="pu" pathLength="1000" d="M0 20 H780"/></svg>`;

// the card goes: it lifts and fades (a pause lets go at once), then is hidden
function leave(el) {
  el._bcKey = null;
  if (el.hidden || !el.classList.contains('on')) { el.hidden = true; el.classList.remove('on', 'out', 'dark'); return; }
  if (el.classList.contains('out')) return;
  el.classList.add('out');
  el._bcOut = setTimeout(() => { el.hidden = true; el.classList.remove('on', 'out', 'dark'); }, QUIET.has(el.dataset.tone) ? 150 : 340);
}
const QUIET = new Set(['calm', 'wait']);

export function dress(el, big, small = '', tone = null) {
  if (!big) { leave(el); return; }
  clearTimeout(el._bcOut); el.classList.remove('out'); el.hidden = false;
  keycaps(el.children[1], small);
  tone = tone || guess(el, big, small);
  const key = `${tone}|${big}|${small}`;
  if (el._bcKey === key) return;   // the same card said again does not start over
  el._bcKey = key;
  let fx = el._bc;
  if (!fx) {
    fx = el._bc = document.createElement('div'); fx.className = 'bc-fx'; fx.setAttribute('aria-hidden', 'true');
    fx.innerHTML = `<i class="bc-veil"></i><i class="bc-bar t"></i><i class="bc-bar b"></i><div class="bc-kick"><s></s><span></span><s></s></div><div class="bc-hero"><span class="bc-word"></span><i class="bc-flare"></i><i class="bc-ring"></i></div>${SVG}`;
    el.appendChild(fx); el.classList.add('bc');
  }
  const { kicker, hero } = split(big), n = hero.length;
  const kick = fx.querySelector('.bc-kick'); kick.hidden = !kicker; kick.querySelector('span').textContent = kicker;
  // the letters, kept in their words so a long line breaks between words and never inside one
  let i = 0;
  fx.querySelector('.bc-word').replaceChildren(...hero.split(' ').flatMap((w, wi) => {
    const word = document.createElement('span'); word.className = 'bc-w';
    for (const ch of w) { const l = document.createElement('span'); l.className = 'bc-l'; l.style.setProperty('--i', i++); l.textContent = ch; word.appendChild(l); }
    i++;   // (the gap counts as a beat)
    return wi ? [' ', word] : [word];
  }));
  // a title is on screen for under three seconds, so its letters are all down inside the first one
  const quiet = QUIET.has(tone), t0 = quiet ? 0 : tone === 'title' ? 0.14 : 0.24;
  const step = quiet ? 0.014 : Math.min(tone === 'title' ? 0.05 : 0.06, Math.max(0.018, (tone === 'title' ? 0.55 : 0.85) / Math.max(1, n)));
  const fs = n <= 8 ? 128 : n <= 12 ? 108 : n <= 17 ? 88 : n <= 24 ? 74 : n <= 34 ? 60 : 50;
  el.dataset.tone = tone;
  el.style.setProperty('--n', n); el.style.setProperty('--t0', `${t0}s`); el.style.setProperty('--step', `${step.toFixed(3)}s`);
  el.style.setProperty('--fs', `calc(var(--pu, 1px) * ${fs})`);
  el.style.setProperty('--after', `${(quiet ? 0.1 : tone === 'title' ? 0.5 : t0 + n * step + 0.3).toFixed(2)}s`);
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');   // every animation starts again
  // what it sounds like, and what the camera does (src/engine/juice.js, if the page has it)
  const say = (d) => window.dispatchEvent(new CustomEvent('bat:juice', { detail: d }));
  if (tone === 'title') {
    sound.shot('impact', { gain: 0.5, rate: 0.82 }); sound.shot('whoosh', { gain: 0.5, rate: 0.6 });
    say({ do: 'push', args: [{ fov: -2.6, seconds: 3.4 }] });
  } else if (quiet) sound.shot('ui_press', { gain: 0.5, rate: 0.9 });
}
