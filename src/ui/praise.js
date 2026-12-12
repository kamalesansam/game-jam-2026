// The reward: what the screen does once the SAVED card has gone and the room is back. The player just kept someone
// alive, so the screen says thank you with light, not with a plain line of text (owner, 13 Dec: "very animated and
// attractive, to appreciate the player for saving their lives").
// In the lower third, clear of the faces and speech in the room: "YOU SAVED" in small spaced capitals, the name slamming
// in letter by letter in white gold, a flare of light across it, rays and a warm glow behind, embers rising, and under
// it the red thread, which is now a heartbeat: a pulse of light keeps running along it, because their heart still is.
// It stays for a few seconds (the tally of faces sits right under it), then lifts away for the level's next instruction.
// DOM and CSS only: the animations run on the compositor, so the room keeps its frame rate behind it.
import { sound } from '../engine/sound.js';

const U = (n) => `calc(var(--pu,1px)*${n})`;
const CSS = `
#praise{position:fixed;inset:0;z-index:30;pointer-events:none;opacity:0;visibility:hidden;font-family:var(--play-font,var(--font-ui,"Barlow",sans-serif));color:#fbf4e8}
#praise.on{opacity:1;visibility:visible}
#praise.on.off{opacity:0;transition:opacity .7s ease}
#praise .veil{position:absolute;inset:0;background:
  radial-gradient(ellipse 62% 46% at 50% 70%,rgba(7,4,2,.82) 0,rgba(7,4,2,.56) 46%,rgba(7,4,2,0) 78%),
  linear-gradient(0deg,rgba(7,4,2,.78),rgba(7,4,2,0) 42%)}
#praise.on .veil{animation:prFade .6s ease both}
#praise .lock{position:absolute;left:50%;bottom:${U(112)};transform:translateX(-50%);display:flex;flex-direction:column;align-items:center}
#praise.on.off .lock{transform:translate(-50%,${U(-16)});transition:transform .7s ease-in}

/* the light behind the name */
#praise .rays{position:absolute;left:50%;top:${U(100)};width:${U(1180)};height:${U(1180)};margin:${U(-590)} 0 0 ${U(-590)};mix-blend-mode:screen;
  -webkit-mask-image:radial-gradient(closest-side,rgba(0,0,0,.95),rgba(0,0,0,.4) 42%,transparent 76%);mask-image:radial-gradient(closest-side,rgba(0,0,0,.95),rgba(0,0,0,.4) 42%,transparent 76%)}
#praise .rays i{position:absolute;inset:0;border-radius:50%}
#praise .rays i:nth-child(1){background:repeating-conic-gradient(rgba(255,200,130,0) 0deg,rgba(255,200,130,.2) 2.5deg,rgba(255,200,130,0) 6deg,rgba(255,200,130,0) 15deg)}
#praise .rays i:nth-child(2){background:repeating-conic-gradient(rgba(255,226,180,0) 0deg,rgba(255,226,180,.13) 4deg,rgba(255,226,180,0) 9deg,rgba(255,226,180,0) 22.5deg)}
#praise.on .rays{animation:prRays 1.3s cubic-bezier(.2,.8,.2,1) .25s both}
#praise.on .rays i:nth-child(1){animation:prSpin 90s linear infinite}
#praise.on .rays i:nth-child(2){animation:prSpin 64s linear infinite reverse}
#praise .glow{position:absolute;left:50%;top:${U(100)};width:${U(860)};height:${U(330)};margin:${U(-165)} 0 0 ${U(-430)};
  background:radial-gradient(ellipse at center,rgba(255,168,84,.5),rgba(255,138,60,.17) 44%,rgba(255,138,60,0) 70%)}
#praise.on .glow{animation:prGlow .8s cubic-bezier(.2,.8,.2,1) .3s both,prBreath 2.6s ease-in-out 1.1s infinite}

/* YOU SAVED */
#praise .kick{position:relative;display:flex;align-items:center;gap:${U(18)};height:${U(26)};font-size:max(13px,${U(19)});font-weight:600;letter-spacing:.46em;text-transform:uppercase;color:#f6ead8;text-shadow:0 1px 3px rgba(0,0,0,.8)}
#praise .kick span{padding-left:.46em;white-space:nowrap}
#praise .kick s{display:block;width:${U(64)};height:1px;background:linear-gradient(90deg,rgba(255,201,138,0),#ffc98a)}
#praise .kick s:last-child{background:linear-gradient(90deg,#ffc98a,rgba(255,201,138,0))}
#praise.on .kick span{animation:prKick .8s cubic-bezier(.2,.8,.2,1) .05s both}
#praise.on .kick s{animation:prRule .7s cubic-bezier(.2,.8,.2,1) .35s both;transform-origin:100% 50%}
#praise.on .kick s:last-child{transform-origin:0 50%}

/* the name */
#praise .hero{position:relative;margin-top:${U(6)};font-size:var(--fs);line-height:1.02;font-weight:600;letter-spacing:.07em;text-transform:uppercase;white-space:nowrap;
  font-kerning:none;font-feature-settings:"kern" 0;padding-left:.07em}
#praise .word{display:block;filter:drop-shadow(0 0 ${U(16)} rgba(255,150,60,.6)) drop-shadow(0 ${U(2)} ${U(2)} rgba(0,0,0,.65))}
#praise .l{display:inline-block;background:linear-gradient(180deg,#fffef8 20%,#ffe6bd 50%,#f3a557 86%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;will-change:transform,opacity,filter}
#praise.on .l{animation:prLetter .66s cubic-bezier(.17,1.35,.3,1) both;animation-delay:calc(.28s + var(--i)*.075s)}
#praise .shine{position:absolute;left:0;top:0;padding-left:.07em;background:linear-gradient(105deg,rgba(255,255,255,0) 43%,rgba(255,255,255,.98) 50%,rgba(255,255,255,0) 57%) no-repeat;background-size:260% 100%;background-position:100% 0;
  -webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
#praise.on .shine{animation:prShine 3.4s ease-in-out calc(.75s + var(--n)*.075s) infinite}
#praise .flare{position:absolute;left:-26%;right:-26%;top:53%;height:${U(2)};margin-top:${U(-1)};border-radius:50%;opacity:0;
  background:linear-gradient(90deg,rgba(255,235,200,0),rgba(255,232,196,.95) 32%,#fff 50%,rgba(255,232,196,.95) 68%,rgba(255,235,200,0));box-shadow:0 0 ${U(14)} ${U(2)} rgba(255,186,110,.75)}
#praise.on .flare{animation:prFlare 1.05s ease-out calc(.3s + var(--n)*.075s) both}
#praise .ring{position:absolute;left:50%;top:53%;width:${U(120)};height:${U(120)};margin:${U(-60)} 0 0 ${U(-60)};border-radius:50%;border:${U(2)} solid rgba(255,226,180,.9);opacity:0}
#praise.on .ring{animation:prRing 1.1s cubic-bezier(.1,.7,.2,1) calc(.3s + var(--n)*.075s) both}
#praise .star{position:absolute;width:${U(34)};height:${U(34)};margin:${U(-17)} 0 0 ${U(-17)};filter:drop-shadow(0 0 ${U(6)} rgba(255,214,160,.95));transform:scale(0)}
#praise .star i{display:block;width:100%;height:100%;background:#fff;clip-path:polygon(50% 0,55% 45%,100% 50%,55% 55%,50% 100%,45% 55%,0 50%,45% 45%)}
#praise.on .star{animation:prStar 3.1s ease-in-out infinite}

/* the thread, now a heartbeat */
#praise .beat{display:block;width:${U(780)};height:${U(96)};margin-top:${U(-12)};overflow:visible}
#praise .beat path{fill:none;stroke-linecap:round;stroke-linejoin:round}
#praise .beat .th{stroke:url(#praiseThread);stroke-width:2.4;stroke-dasharray:1000;stroke-dashoffset:1000;filter:drop-shadow(0 0 ${U(5)} rgba(255,70,50,.75))}
#praise.on .beat .th{animation:prDraw .9s cubic-bezier(.4,0,.2,1) .55s both}
#praise .beat .pu{stroke:#fff3dc;stroke-width:3.2;stroke-dasharray:90 2000;stroke-dashoffset:90;opacity:0;filter:drop-shadow(0 0 ${U(7)} #ffc27a) drop-shadow(0 0 ${U(2)} #fff)}
#praise.on .beat .pu{animation:prPulse 1.7s linear 1.35s infinite}

/* embers */
#praise .embers{position:absolute;left:50%;top:${U(212)};width:${U(940)};margin-left:${U(-470)};height:0}
#praise .embers.front{z-index:2}
#praise .embers u{position:absolute;left:var(--x);top:0;width:var(--s);height:var(--s);border-radius:50%;opacity:0;background:radial-gradient(circle,#fff 0,#ffd9a3 34%,rgba(255,160,70,.5) 56%,rgba(255,160,70,0) 74%)}
#praise.on .embers u{animation:prEmber var(--d) ease-out var(--w) infinite}

@keyframes prFade{from{opacity:0}to{opacity:1}}
@keyframes prRays{from{opacity:0;transform:scale(.55)}to{opacity:1;transform:scale(1)}}
@keyframes prSpin{to{transform:rotate(360deg)}}
@keyframes prGlow{from{opacity:0;transform:scale(.4,.6)}60%{opacity:1;transform:scale(1.12,1.1)}to{opacity:.85;transform:scale(1)}}
@keyframes prBreath{0%,100%{opacity:.85}50%{opacity:.6}}
@keyframes prKick{from{opacity:0;letter-spacing:1.1em}to{opacity:1;letter-spacing:.46em}}
@keyframes prRule{from{transform:scaleX(0);opacity:0}to{transform:scaleX(1);opacity:1}}
@keyframes prLetter{0%{opacity:0;transform:translateY(46%) scale(1.9);filter:blur(${U(14)}) brightness(3)}55%{opacity:1;filter:blur(0) brightness(1.9)}100%{opacity:1;transform:none;filter:blur(0) brightness(1)}}
@keyframes prShine{0%{background-position:100% 0}38%,100%{background-position:0 0}}
@keyframes prFlare{0%{opacity:0;transform:scaleX(.05)}22%{opacity:1;transform:scaleX(1)}100%{opacity:0;transform:scaleX(1.22)}}
@keyframes prRing{0%{opacity:.95;transform:scale(.3)}100%{opacity:0;transform:scale(7.5,2.6)}}
@keyframes prStar{0%,58%,100%{transform:scale(0) rotate(0)}70%{transform:scale(1) rotate(28deg)}82%{transform:scale(0) rotate(56deg)}}
@keyframes prDraw{to{stroke-dashoffset:0}}
@keyframes prPulse{0%{stroke-dashoffset:90;opacity:0}6%{opacity:1}90%{opacity:1}100%{stroke-dashoffset:-1000;opacity:0}}
@keyframes prEmber{0%{opacity:0;transform:translate(0,0) scale(.4)}14%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--h)) scale(1)}}
@media (prefers-reduced-motion:reduce){#praise *{animation-duration:.01s!important;animation-iteration-count:1!important;animation-delay:0s!important}#praise .rays,#praise .embers,#praise .beat .pu,#praise .star,#praise .shine{display:none}}
`;
// the thread: flat, one heartbeat in the middle, flat again (drawn on 780 x 96, length normalised to 1000)
const BEAT = 'M0 48 H326 q9 -13 18 0 h13 l7 8 l13 -54 l13 72 l10 -26 h14 q13 -18 26 0 H780';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// a small fixed "random", so the embers are the same every time (and the same on both laptops)
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function makePraise() {
  if (!document.getElementById('praise-css')) { const s = document.createElement('style'); s.id = 'praise-css'; s.textContent = CSS; document.head.appendChild(s); }
  const el = document.createElement('div'); el.id = 'praise'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="veil"></div><div class="lock"><div class="rays"><i></i><i></i></div><div class="glow"></div><div class="embers"></div>
    <div class="kick"><s></s><span></span><s></s></div>
    <div class="hero"><span class="word"></span><span class="shine" aria-hidden="true"></span><i class="flare"></i><i class="ring"></i></div>
    <svg class="beat" viewBox="0 0 780 96" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="praiseThread" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="780" y2="0">
      <stop offset="0" stop-color="#e23a2e" stop-opacity="0"/><stop offset=".16" stop-color="#e23a2e"/><stop offset=".84" stop-color="#e23a2e"/><stop offset="1" stop-color="#e23a2e" stop-opacity="0"/></linearGradient></defs>
      <path class="th" pathLength="1000" d="${BEAT}"/><path class="pu" pathLength="1000" d="${BEAT}"/></svg></div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s), hero = $('.hero'), word = $('.word'), shine = $('.shine'), kick = $('.kick'), lock = $('.lock');
  // embers off the thread: most of them behind the name, a few in front of it
  const r = rnd(41), ember = (big) => `<u style="--x:${(r() * 100).toFixed(1)}%;--s:${U((big ? 7 + r() * 6 : 3.5 + r() * 5).toFixed(1))};--d:${(2.4 + r() * 2.8).toFixed(2)}s;--w:${(0.45 + r() * 3).toFixed(2)}s;--dx:${U(((r() - 0.5) * 110).toFixed(0))};--h:${U((-(150 + r() * 230)).toFixed(0))}"></u>`;
  $('.embers').innerHTML = Array.from({ length: 44 }, () => ember(false)).join('');
  const front = document.createElement('div'); front.className = 'embers front'; front.innerHTML = Array.from({ length: 9 }, () => ember(true)).join(''); lock.appendChild(front);
  for (const [x, y, w] of [[3, 16, 0.2], [97, 12, 1.3], [57, 88, 2.2]]) { const s = document.createElement('b'); s.className = 'star'; s.style.cssText = `left:${x}%;top:${y}%;animation-delay:${w}s`; s.innerHTML = '<i></i>'; hero.appendChild(s); }
  let timer = 0, gone = 0, pulse = 0, endCb = null;
  const api = {
    el, secs: 4.6,
    get active() { return el.classList.contains('on') && !el.classList.contains('off'); },
    // kicker: the small line ("You saved"); hero: the big one (the name). secs: how long it stays (0: until hide()); end(): it has gone
    show({ kicker = '', hero: text = '', secs = api.secs, end = null } = {}) {
      clearTimeout(timer); clearTimeout(gone); clearTimeout(pulse); endCb = end;
      const big = String(text).trim(), n = big.length;
      kick.style.display = kicker ? '' : 'none'; kick.querySelector('span').textContent = kicker;
      word.innerHTML = [...big].map((ch, i) => `<span class="l" style="--i:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
      shine.textContent = big.replace(/ /g, ' ');
      hero.style.setProperty('--n', n); hero.style.setProperty('--fs', U(Math.min(132, 900 / (0.68 * Math.max(1, n))).toFixed(1)));
      el.setAttribute('aria-label', `${kicker} ${big}`.trim());
      el.classList.remove('on', 'off'); void el.offsetWidth; el.classList.add('on');   // (restarts every animation)
      pulse = setTimeout(() => sound.play('heartbeat'), 2050);   // as the first pulse of light runs through the beat
      if (secs) timer = setTimeout(() => api.hide(), secs * 1000);
    },
    // lift it away (now: cut it at once, when the level itself has moved on)
    hide(now = false) {
      clearTimeout(timer); clearTimeout(gone); clearTimeout(pulse); const was = api.active, cb = endCb; endCb = null;
      if (now || !was) el.classList.remove('on', 'off'); else { el.classList.add('off'); gone = setTimeout(() => el.classList.remove('on', 'off'), 720); }
      if (was && cb && !now) cb();
    },
  };
  return api;
}
