import { FLOORS, PANEL, FRAGMENTS, clockText } from './floors.js';
import './tower.css';

// Everything the tower hunt writes on screen: the clock, the dot you look with, one instruction at a time, the line
// under a thing you look at closely, the lift (the indicator over its doors and the brass plate of floors) and the
// notes page. The page (src/tower-main.js) decides what happens; this only shows it.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  e.append(...kids); return e;
};

export function makeTowerUi() {
  const root = el('div', { id: 'tower', hidden: '' });
  const clock = el('p', { id: 't-clock' }), floor = el('p', { id: 't-floor' });
  const dot = el('div', { id: 't-dot' }), tip = el('p', { id: 't-tip', role: 'status' });
  const bars = el('div', { id: 't-bars' }), see = el('p', { id: 't-see', hidden: '' });
  const cut = el('div', { id: 't-cut' }), flash = el('div', { id: 't-flash', hidden: '' });
  const say = el('div', { id: 't-say', hidden: '' }, el('p', { class: 'big' }), el('p', { class: 'small' }));

  // the lift
  const num = el('span', { class: 'num' }), arrow = el('span', { class: 'arrow' }), time = el('span', { class: 'time' });
  const plate = el('ol', { class: 'plate' });
  const rows = new Map();
  for (const id of PANEL) {
    const li = el('li', { 'data-floor': id }, el('span', { class: 'btn', text: String(id) }), el('span', { class: 'what', text: FLOORS[id].plate }));
    if (FLOORS[id].locked) li.classList.add('no');
    rows.set(id, li); plate.append(li);
  }
  const liftLine = el('p', { class: 'line' });
  const lift = el('div', { id: 't-lift', hidden: '' }, el('div', { class: 'ind' }, num, el('span', { class: 'side' }, arrow, time)), plate, liftLine);

  // the notes
  const fragCards = new Map();
  const frags = el('div', { class: 'frags' });
  for (const f of FRAGMENTS) {
    const pic = el('div', { class: 'pic' }), seen = el('p', { class: 'seen' });
    fragCards.set(f.id, { pic, seen });
    frags.append(el('div', { class: 'frag' }, pic, el('p', { text: f.label }), seen));
  }
  const floorsEl = el('div', { class: 'floors' });
  const notes = el('div', { id: 't-notes', hidden: '' }, el('h2', { text: 'The hint' }), frags, floorsEl, el('p', { class: 'foot', text: 'Tab closes your notes. The clock does not stop.' }));

  root.append(clock, floor, dot, flash, bars, see, tip, lift, notes, say, cut);
  document.body.append(root);

  let tipUntil = 0, now = 0, cutFor = 0, flashFor = 0;
  const ui = {
    root,
    show(on) { root.hidden = !on; },
    clock(left, on = true) { clock.hidden = !on; const t = clockText(left); clock.textContent = t; time.textContent = t; clock.classList.toggle('late', left < 20); },
    floor(id) { floor.textContent = id ? `${id}  ${FLOORS[id].plate}` : ''; },
    dot(state) { dot.hidden = state === null; dot.classList.toggle('on', !!state); },
    // one instruction: it stays until the thing is done (seconds = 0) or for a while
    tip(text, seconds = 0) { tip.textContent = text || ''; tip.classList.toggle('on', !!text); tipUntil = text && seconds ? now + seconds : 0; },
    // looking closely at a thing
    see(text, keys = '') { bars.classList.toggle('on', !!text); see.hidden = !text; if (text) { see.textContent = text; if (keys) see.append(el('small', { text: keys })); } },
    // a film is playing: only the picture
    film(on) { root.classList.toggle('film', on); },
    // a fragment of the hint, back on screen for a moment
    flash(url, seconds = 0.5) { if (!url) return; flash.style.backgroundImage = `url(${url})`; flash.hidden = false; flashFor = seconds; },
    // black for a moment
    cut(seconds) { cut.classList.add('on'); cutFor = seconds; },
    // dark: on black. low: in the lower third, so the picture's subject stays clear of the words
    say(big, small = '', dark = false, low = false) { say.hidden = !big; say.classList.toggle('dark', dark); say.classList.toggle('low', low); say.children[0].textContent = big || ''; say.children[1].textContent = small || ''; },
    lift: {
      get open() { return !lift.hidden; },
      show(on, inCar = false) { lift.hidden = !on; lift.classList.toggle('car', on && inCar); if (!on) lift.classList.remove('riding'); },
      at(id, dir = '') { num.textContent = id === null ? '' : String(id); arrow.textContent = dir === 'up' ? '▲' : dir === 'down' ? '▼' : ''; },
      select(id, here) { for (const [f, li] of rows) { li.classList.toggle('sel', f === id); li.classList.toggle('here', f === here); li.classList.remove('lit'); } },
      press(id) { rows.get(id)?.classList.add('lit'); lift.classList.add('riding'); },
      line(text) { liftLine.textContent = text || ''; },
    },
    notes: {
      get open() { return !notes.hidden; },
      // book: { shots: { fragId: dataUrl }, seen: { '15:pipe': true }, hint: bool }
      show(on, book) {
        notes.hidden = !on; if (!on) return;
        for (const f of FRAGMENTS) {
          const c = fragCards.get(f.id);
          c.pic.style.backgroundImage = book.hint && book.shots[f.id] ? `url(${book.shots[f.id]})` : '';
          const where = [];
          for (const id of PANEL) for (const th of FLOORS[id].things || []) if (th.frag === f.id && book.seen[`${id}:${th.id}`] && !where.includes(id)) where.push(id);
          c.seen.textContent = where.length ? `Like something on ${where.join(', ')}` : '';
        }
        floorsEl.replaceChildren(...PANEL.filter((id) => !FLOORS[id].locked).map((id) => {
          const got = (FLOORS[id].things || []).filter((th) => book.seen[`${id}:${th.id}`]);
          const list = got.length ? el('ul', {}, ...got.map((th) => el('li', {}, el('b', { text: th.name }), el('span', { text: th.text }))))
            : el('p', { class: 'none', text: book.been[id] ? 'Nothing looked at yet.' : 'Not been here yet.' });
          return el('div', { class: 'floor' }, el('h3', {}, el('b', { text: String(id) }), ` ${FLOORS[id].plate}`), list);
        }));
      },
    },
    tick(dt) {
      now += dt;
      if (tipUntil && now > tipUntil) ui.tip('');
      if (cutFor > 0) { cutFor -= dt; if (cutFor <= 0) cut.classList.remove('on'); }
      if (flashFor > 0) { flashFor -= dt; if (flashFor <= 0) flash.hidden = true; }
    },
  };
  return ui;
}

// The lift's own sounds: doors, the motor's hum while it moves, a tick for each floor it passes and a chime when it
// arrives. Made in the browser like the game's other sounds (src/engine/sound.js), on their own small graph.
export function makeLiftSound() {
  let ctx = null, out = null, hum = null, vol = 0.6;
  try { const v = JSON.parse(localStorage.getItem('bat.settings') || 'null'); if (v) vol = ((v.master ?? 80) / 100) * ((v.effects ?? 80) / 100) * 0.9; } catch { /* default */ }
  window.addEventListener('bat:settings', (e) => { const v = e.detail || {}; vol = ((v.master ?? 80) / 100) * ((v.effects ?? 80) / 100) * 0.9; if (out) out.gain.value = vol; });
  const ready = () => {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false; ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx.state !== 'closed';
  };
  const tone = (freq, { to = null, type = 'sine', attack = 0.004, hold = 0.02, release = 0.3, peak = 0.2, at = 0 } = {}) => {
    const t0 = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + attack + hold + release);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + attack); g.gain.setValueAtTime(peak, t0 + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
    o.connect(g).connect(out); o.start(t0); o.stop(t0 + attack + hold + release + 0.05);
  };
  const noise = (freq, { q = 1, attack = 0.01, hold = 0.1, release = 0.2, peak = 0.2, at = 0, type = 'bandpass' } = {}) => {
    const t0 = ctx.currentTime + at, n = Math.floor(ctx.sampleRate * (attack + hold + release + 0.05));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + attack); g.gain.setValueAtTime(peak, t0 + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
    src.connect(f).connect(g).connect(out); src.start(t0);
  };
  return {
    unlock() { ready(); },
    // doors: a roll, then the two leaves meet
    doors() { if (!ready()) return; noise(420, { q: 0.7, attack: 0.15, hold: 0.55, release: 0.2, peak: 0.12 }); tone(92, { to: 60, release: 0.22, peak: 0.42, at: 0.82 }); noise(1500, { q: 2, hold: 0.01, release: 0.06, peak: 0.18, at: 0.82 }); },
    button() { if (!ready()) return; tone(880, { release: 0.05, peak: 0.1 }); noise(2600, { q: 3, hold: 0.004, release: 0.03, peak: 0.12 }); },
    tick() { if (!ready()) return; tone(1320, { release: 0.04, peak: 0.05 }); },
    chime() { if (!ready()) return; tone(784, { release: 1.1, peak: 0.16 }); tone(587, { release: 1.4, peak: 0.14, at: 0.32 }); },
    // the motor: on while the car moves
    hum(on) {
      if (!ready()) return;
      if (on && !hum) {
        const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = 58; o2.type = 'sine'; o2.frequency.value = 117;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
        g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.5);
        o.connect(f); o2.connect(f); f.connect(g).connect(out); o.start(); o2.start();
        hum = { o, o2, g };
      } else if (!on && hum) {
        const h = hum; hum = null;
        h.g.gain.cancelScheduledValues(ctx.currentTime); h.g.gain.setValueAtTime(h.g.gain.value, ctx.currentTime); h.g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
        h.o.stop(ctx.currentTime + 0.45); h.o2.stop(ctx.currentTime + 0.45);
      }
    },
  };
}
