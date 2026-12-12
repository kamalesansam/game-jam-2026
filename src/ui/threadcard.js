// The thread card: the save's answer to the red death card (src/ui/deathcard.js), in warm light instead of red dark.
// The frame behind it sinks into warm dark (never the death card's cut to black). The person's face builds out of warm dots,
// one red thread is drawn across them, pulls tight and snaps; then the name, SAVED and the time, and the level's line.
// (Nobody is ever lost for good: a death rolls the night back. So the card says what the player did, not who lived.)
// Spec: docs/superpowers/specs/2026-12-12-ending-and-save-moments-design.md (part 1). Drawn on 1280 x 720, scaled to cover.
import { sound } from '../engine/sound.js';

const W = 1280, H = 720;
// a canvas cannot read a CSS variable: the play typeface is looked up when a card is shown
let F = '"Barlow", "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
function typeface() { const cs = getComputedStyle(document.documentElement), v = (cs.getPropertyValue('--play-font') || cs.getPropertyValue('--font-ui') || '').trim(); if (v && !v.includes('var(')) F = v; }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const expo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// when things happen, in seconds from show()
const T = { lift: 0.35, asm: 0.85, thread: 0.55, threadAt: 0.55, tight: 0.35, snap: 1.6, text: 1.8, hold: 4.0, out: 0.45 };
const END = T.hold + T.out;
// the portrait sits in the middle; the thread runs across the chest
const PS = 470, PX = 640 - PS / 2, PY = 64;
const TY = PY + PS * 0.86, TX0 = 150, TX1 = 1130, CUTX = 668;

const images = new Map();
// the six people's portraits (public/portraits, rendered by tools/portraits/portraits.html), fetched once
export function portrait(id) {
  if (!id) return null;
  if (!images.has(id)) { const im = new Image(); im.decoding = 'async'; im.src = `/portraits/${id}.webp`; images.set(id, im); }
  return images.get(id);
}
export function preloadPortraits(ids = ['sam', 'tanu', 'grace', 'joel', 'frank', 'claire']) { for (const id of ids) portrait(id); }

// dots on the person's outline and features, from the portrait's alpha and brightness edges
function buildDots(img, seed) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true });
  const ok = img && img.complete && img.naturalWidth > 0;
  if (ok) g.drawImage(img, 0, 0, N, N);
  else { g.fillStyle = '#999'; g.beginPath(); g.ellipse(N / 2, N * 0.36, 40, 52, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(N / 2, N * 1.0, 110, 80, 0, Math.PI, 0); g.fill(); }
  const d = g.getImageData(0, 0, N, N).data, L = (x, y) => { const i = (y * N + x) * 4; return d[i + 3] < 128 ? 0 : (0.3 * d[i] + 0.6 * d[i + 1] + 0.1 * d[i + 2]) / 255 + 0.35; };
  const R = rng(seed), pts = [];
  for (let k = 0; k < 60000 && pts.length < 720; k++) {
    const x = 1 + Math.floor(R() * (N - 2)), y = 1 + Math.floor(R() * (N - 2));
    if (d[(y * N + x) * 4 + 3] < 128) continue;
    const e = Math.min(1, Math.hypot(L(x + 1, y) - L(x - 1, y), L(x, y + 1) - L(x, y - 1)) * 2.2);
    const face = Math.exp(-Math.pow((y - N * 0.36) / (N * 0.22), 2)) * Math.exp(-Math.pow((x - N / 2) / (N * 0.2), 2));
    if (R() > 0.05 + e * 0.9 + face * 0.25) continue;
    const a = R() * Math.PI * 2, r = 420 + R() * 520;
    pts.push({ x: PX + x * PS / N, y: PY + y * PS / N, sx: 640 + Math.cos(a) * r * 1.4, sy: 360 + Math.sin(a) * r * 0.8, z: Math.min(1, L(x, y)), delay: R() * 0.35, tw: R() * 6.28, big: R() < 0.06 });
  }
  return { pts, img: ok ? img : null };
}

export function makeThreadCard() {
  const cv = document.createElement('canvas');
  cv.id = 'threadcard'; cv.width = W; cv.height = H; cv.hidden = true; cv.setAttribute('role', 'img');
  Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100vw', height: '100svh', objectFit: 'cover', zIndex: 30, pointerEvents: 'none' });
  document.body.appendChild(cv);
  // nothing else speaks over the card: talk bubbles, captions and tips wait until it has gone
  if (!document.getElementById('threadcard-css')) { const st = document.createElement('style'); st.id = 'threadcard-css'; st.textContent = 'body.threadcard-on #talk,body.threadcard-on #premo-cap,body.threadcard-on #m-tip,body.threadcard-on #m-prompt,body.threadcard-on #m-keys,body.threadcard-on #m-clock{visibility:hidden}'; document.head.appendChild(st); }
  const ctx = cv.getContext('2d');
  const warm = document.createElement('canvas'); warm.width = PS; warm.height = PS; const wg = warm.getContext('2d');
  let cur = null;

  // the frame behind: lifted and warmed, darker round the edges so the card reads
  function field(k) {
    ctx.globalAlpha = k;
    const g = ctx.createRadialGradient(640, 300, 40, 640, 330, 820);
    g.addColorStop(0, 'rgba(52,31,16,0.93)'); g.addColorStop(0.5, 'rgba(22,13,7,0.95)'); g.addColorStop(1, 'rgba(5,3,2,0.97)');   // nearly opaque: the person in the room must not show through their own portrait
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const h = ctx.createRadialGradient(640, PY + PS * 0.42, 0, 640, PY + PS * 0.42, 360);
    h.addColorStop(0, 'rgba(255,196,130,0.20)'); h.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = h; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  // the face itself, warm-toned, coming up under the dots
  function face(t, fade) {
    const { who } = cur; if (!who.img) return;
    const k = sstep(T.asm * 0.6, T.asm + 0.5, t) * fade; if (k <= 0) return;
    wg.globalCompositeOperation = 'source-over'; wg.clearRect(0, 0, PS, PS); wg.drawImage(who.img, 0, 0, PS, PS);
    wg.globalCompositeOperation = 'source-atop'; wg.fillStyle = 'rgba(255,170,100,0.22)'; wg.fillRect(0, 0, PS, PS);
    const fadeLow = wg.createLinearGradient(0, PS * 0.7, 0, PS); fadeLow.addColorStop(0, 'rgba(0,0,0,0)'); fadeLow.addColorStop(1, 'rgba(0,0,0,1)');
    wg.globalCompositeOperation = 'destination-out'; wg.fillStyle = fadeLow; wg.fillRect(0, 0, PS, PS);
    ctx.globalAlpha = 0.9 * k; ctx.drawImage(warm, PX, PY); ctx.globalAlpha = 1;
  }
  function dots(t, fade) {
    const { who } = cur, breathe = t > T.snap ? 1 + 0.018 * Math.sin(clamp((t - T.snap) / 0.5) * Math.PI) : 1;
    const settle = 1 - 0.6 * sstep(T.asm, T.asm + 0.8, t);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of who.pts) {
      const k = expo(clamp((t - p.delay) / T.asm));
      let x = p.sx + (p.x - p.sx) * k, y = p.sy + (p.y - p.sy) * k;
      x = 640 + (x - 640) * breathe; y = 330 + (y - 330) * breathe;
      const al = (0.25 + 0.75 * p.z) * k * (0.8 + 0.2 * Math.sin(t * 5 + p.tw)) * settle * fade;
      if (al < 0.02) continue;
      const r = p.big ? 3.4 : 1.9, g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
      g.addColorStop(0, `rgba(255,248,232,${al})`); g.addColorStop(0.35, `rgba(255,190,110,${0.7 * al})`); g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // one curve, drawn with a glow: from (x0,y0) to (x1,y1) sagging by sag at its middle
  function strand(x0, y0, x1, y1, sag, width, alpha) {
    if (alpha <= 0.01) return;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag;
    ctx.lineCap = 'round';
    for (const [w, a, blur] of [[width * 5, 0.22, 10], [width * 2.2, 0.45, 3], [width, 1, 0]]) {
      ctx.filter = blur ? `blur(${blur}px)` : 'none'; ctx.globalAlpha = a * alpha; ctx.strokeStyle = blur ? '#ff3a24' : '#e8261a'; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
    }
    ctx.filter = 'none'; ctx.globalAlpha = 1;
  }
  function thread(t, fade) {
    if (t < T.threadAt) return;
    if (t < T.snap) {
      const u = expo(clamp((t - T.threadAt) / T.thread)), x1 = TX0 + (TX1 - TX0) * u;
      const tight = sstep(T.threadAt + T.thread, T.snap, t), hum = tight * 2.2 * Math.sin(t * 90);
      strand(TX0, TY, x1, TY + 6 * (1 - tight), 34 * (1 - tight) + 4 + hum, 2.4, fade);
      return;
    }
    // the snap: each half springs back toward its end and drops
    const s = t - T.snap, rec = 1 - Math.exp(-6 * s) * Math.cos(9 * s), drop = 90 * sstep(0, 1.4, s);
    const al = fade * (1 - sstep(1.2, 2.2, s));
    const lx = CUTX - 6 - (CUTX - TX0) * 0.55 * rec, rx = CUTX + 6 + (TX1 - CUTX) * 0.55 * rec;
    strand(TX0, TY, lx, TY + drop, 14 + drop * 0.4, 2.4, al);
    strand(rx, TY + drop, TX1, TY, 14 + drop * 0.4, 2.4, al);
    // the flash at the cut, and its sparks
    const fk = Math.exp(-7 * s);
    if (fk > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(CUTX, TY, 0, CUTX, TY, 120); g.addColorStop(0, `rgba(255,246,220,${fk})`); g.addColorStop(0.25, `rgba(255,150,80,${0.6 * fk})`); g.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = g; ctx.fillRect(CUTX - 120, TY - 120, 240, 240);
      for (const sp of cur.sparks) {
        const x = CUTX + sp.vx * s, y = TY + sp.vy * s + 260 * s * s, a = fk * sp.a;
        ctx.strokeStyle = `rgba(255,214,160,${a})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - sp.vx * 0.03, y - (sp.vy + 520 * s) * 0.03); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  function words(t, fade) {
    const { name, time, line } = cur; if (t < T.text) return;
    const x0 = 640, y0 = PY + PS + 62;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    // SAVED · time, small and spaced, above the name
    const a1 = sstep(T.text, T.text + 0.35, t) * fade;
    ctx.globalAlpha = a1; ctx.fillStyle = '#ffc98a'; ctx.font = `600 15px ${F}`;
    ctx.letterSpacing = '6px'; ctx.fillText(`SAVED${time ? '  ·  ' + time : ''}`, x0 + 3, y0 - 54 + 8 * (1 - a1)); ctx.letterSpacing = '0px';
    // the name, letter by letter, rising out of a soft glow
    ctx.font = `600 50px ${F}`; ctx.textAlign = 'left';
    const full = ctx.measureText(name).width; let x = x0 - full / 2;
    for (let i = 0; i < name.length; i++) {
      const ch = name[i], w = ctx.measureText(ch).width, u = clamp((t - T.text - 0.12 - i * 0.05) / 0.3);
      if (u > 0) { const e = 1 - Math.pow(1 - u, 3); ctx.globalAlpha = e * fade; ctx.filter = u < 0.6 ? `blur(${(4 * (1 - u / 0.6)).toFixed(2)}px)` : 'none'; ctx.fillStyle = '#fbf4e8'; ctx.fillText(ch, x, y0 + 14 * (1 - e)); ctx.filter = 'none'; }
      x += w;
    }
    const lu = sstep(T.text + 0.5, T.text + 0.9, t) * fade;
    if (line && lu > 0) { ctx.textAlign = 'center'; ctx.globalAlpha = lu * 0.92; ctx.fillStyle = '#efe5d6'; ctx.font = `400 19px ${F}`; ctx.fillText(line, x0, y0 + 40 + 6 * (1 - lu)); }
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }
  function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.filter = 'none';
    const out = 1 - sstep(T.hold, END, t), lift = sstep(0, T.lift, t) * out;
    field(lift);
    face(t, out); dots(t, out); thread(t, out); words(t, out);
  }

  return {
    canvas: cv,
    get active() { return !!cur; },
    duration: END,
    snapAt: T.snap,
    // id: whose portrait (public/portraits/<id>.webp). The card runs on its own clock: tick(dt) while it shows.
    show({ id = null, name = '', time = '', line = '', reduced = false, seed = 11 } = {}) {
      typeface(); document.body.classList.add('threadcard-on');
      const R = rng(seed + 3), sparks = [];
      for (let i = 0; i < 18; i++) { const a = -Math.PI * (0.1 + 0.8 * R()), v = 160 + R() * 380; sparks.push({ vx: Math.cos(a) * v * (R() < 0.5 ? -1 : 1), vy: Math.sin(a) * v, a: 0.5 + 0.5 * R() }); }
      cur = { who: buildDots(portrait(id), seed), name, time, line, reduced, sparks, t: reduced ? T.text + 1 : 0, snapped: reduced };
      cv.setAttribute('aria-label', `${name}. Saved. ${line}`);
      cv.hidden = false; draw(cur.t);
      return END;
    },
    tick(dt) {
      if (!cur) return false;
      cur.t += dt;
      if (!cur.snapped && cur.t >= T.snap) { cur.snapped = true; sound.play('thread_snap'); sound.play('relief'); }
      draw(cur.t);
      if (cur.t >= END) { this.hide(); return false; }
      return true;
    },
    hide() { cur = null; cv.hidden = true; document.body.classList.remove('threadcard-on'); },
  };
}
