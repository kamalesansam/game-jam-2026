// The tally: six small faces along the bottom of the screen, so the player always knows who is left.
// Lit = saved, dim = still ahead. Nobody is ever "lost": a death rolls the night back to the last checkpoint, so the
// row only ever fills up. It shows after every save and in the ending. Kept in localStorage 'bat.people' ({ grace: 'saved', ... }).
import { portrait } from './threadcard.js';

export const PEOPLE = [
  { id: 'sam', name: 'Sam' }, { id: 'tanu', name: 'Tanu' }, { id: 'grace', name: 'Grace' },
  { id: 'joel', name: 'Joel' }, { id: 'frank', name: 'Frank' }, { id: 'claire', name: 'Claire' },
];
const KEY = 'bat.people';
export function people() { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
// mark a person saved (time: the clock when it happened, for the ending's roll-call)
export function mark(id, time = '') {
  const v = people();
  v[id] = 'saved'; if (time) v[id + 'At'] = time; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage off: the row forgets */ }
  return v;
}

const CSS = `
#tally{position:fixed;left:50%;bottom:calc(var(--pu,1px)*30);transform:translate(-50%,12px);display:flex;gap:calc(var(--pu,1px)*18);z-index:31;
  opacity:0;transition:opacity .45s ease,transform .45s cubic-bezier(.2,.8,.2,1);pointer-events:none;font-family:var(--font-ui,"Barlow",sans-serif)}
#tally.on{opacity:1;transform:translate(-50%,0)}
#tally .p{position:relative;display:flex;flex-direction:column;align-items:center;gap:calc(var(--pu,1px)*7);width:calc(var(--pu,1px)*66)}
#tally .f{position:relative;width:calc(var(--pu,1px)*56);height:calc(var(--pu,1px)*56);border-radius:50%;overflow:hidden;background:#15100c;box-shadow:0 0 0 1.5px rgba(255,255,255,.22)}
#tally .f img{position:absolute;left:-23%;top:-6%;width:146%;height:auto}
#tally .n{font-size:max(11px,calc(var(--pu,1px)*11.5));font-weight:600;text-shadow:0 1px 3px #000;letter-spacing:.18em;text-transform:uppercase;color:rgba(240,232,220,.55)}
#tally .ahead .f img{filter:grayscale(1) brightness(.55)} #tally .ahead .n{color:rgba(240,232,220,.45)}
#tally .saved .f{box-shadow:0 0 0 1.5px #ffc98a,0 0 18px rgba(255,170,90,.35)} #tally .saved .n{color:#ffd9ae}
#tally::before,#tally::after{content:"";position:absolute;z-index:-1;left:calc(var(--pu,1px)*33);top:calc(var(--pu,1px)*28);height:1px}
#tally::before{right:calc(var(--pu,1px)*33);background:rgba(255,255,255,.16)}
#tally::after{height:2px;margin-top:-.5px;width:calc(var(--pu,1px)*84*var(--n,0));background:linear-gradient(90deg,#e23a2e,#ffc98a);box-shadow:0 0 calc(var(--pu,1px)*8) rgba(255,150,80,.7);transition:width .9s cubic-bezier(.3,.8,.2,1) .35s}
#tally .now .f{transform:scale(1.14);box-shadow:0 0 0 2px #ffe6c4,0 0 calc(var(--pu,1px)*26) rgba(255,184,104,.7);animation:tallyNow 1.4s cubic-bezier(.2,.9,.3,1) .3s 1 both}
#tally .now .n{color:#fff3e0}
#tally .now::before{content:"";position:absolute;left:50%;top:0;width:calc(var(--pu,1px)*56);height:calc(var(--pu,1px)*56);margin-left:calc(var(--pu,1px)*-28);box-sizing:border-box;border-radius:50%;border:2px solid #ffe0b8;opacity:0;animation:tallyRing 1.3s ease-out .55s 2}
@keyframes tallyNow{0%{transform:scale(.5);box-shadow:0 0 0 2px #fff,0 0 44px rgba(255,214,160,1)}55%{transform:scale(1.3)}100%{transform:scale(1.14)}}
@keyframes tallyRing{0%{opacity:.95;transform:scale(1)}100%{opacity:0;transform:scale(2.5)}}
`;

export function makeTally() {
  if (!document.getElementById('tally-css')) { const s = document.createElement('style'); s.id = 'tally-css'; s.textContent = CSS; document.head.appendChild(s); }
  const el = document.createElement('div'); el.id = 'tally'; el.setAttribute('aria-live', 'polite');
  el.innerHTML = PEOPLE.map((p) => `<div class="p ahead" data-id="${p.id}"><div class="f"></div><div class="n">${p.name}</div></div>`).join('');
  document.body.appendChild(el);
  for (const p of PEOPLE) { const im = portrait(p.id).cloneNode(); im.alt = ''; el.querySelector(`[data-id="${p.id}"] .f`).appendChild(im); }
  let timer = 0;
  return {
    el,
    // show the row for secs (0: until hide); now = the id just saved, which pops in
    show(now = null, secs = 4) {
      const v = people(), run = (skip) => { let n = 0; while (n < PEOPLE.length && v[PEOPLE[n].id] === 'saved' && PEOPLE[n].id !== skip) n++; return Math.max(0, n - 1); };
      // the thread runs through everyone saved so far, and reaches the new face as it lights
      el.style.setProperty('--n', run(now)); requestAnimationFrame(() => requestAnimationFrame(() => el.style.setProperty('--n', run(null))));
      for (const p of PEOPLE) { const d = el.querySelector(`[data-id="${p.id}"]`); d.className = `p ${v[p.id] === 'saved' ? 'saved' : 'ahead'}${p.id === now ? ' now' : ''}`; }
      el.setAttribute('aria-label', PEOPLE.map((p) => `${p.name}: ${v[p.id] === 'saved' ? 'saved' : 'still ahead'}`).join(', '));
      requestAnimationFrame(() => el.classList.add('on'));
      clearTimeout(timer); if (secs) timer = setTimeout(() => this.hide(), secs * 1000);
    },
    hide() { clearTimeout(timer); el.classList.remove('on'); },
  };
}
