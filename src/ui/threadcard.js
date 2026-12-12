// The thread card: the save's answer to the red death card (src/ui/deathcard.js), in warm light instead of red dark.
// The frame behind it sinks into warm dark (never the death card's cut to black). The person's face builds out of
// warm dots, one red thread is drawn across them and pulls tight. Then the moment the card is for: the thread snaps
// and the word SAVED slams in on the line where it ran, letter by letter, white-hot, with a ring of light, a kick of
// the whole frame, embers, and a glint that runs across it. The two ends of the thread spring back to sit either
// side of the word. Under it, one plain line ("You saved Grace") and the time.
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
const back = (k) => { const c = 2.2, x = k - 1; return 1 + (c + 1) * x * x * x + c * x * x; };   // past the mark, then home
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// when things happen, in seconds from show()
const T = { lift: 0.35, asm: 0.85, threadAt: 0.5, thread: 0.5, snap: 1.5, each: 0.075, stamp: 0.42, line: 2.3, time: 2.55, glint: 2.6, glintLen: 0.55, hold: 4.7, out: 0.5 };
const END = T.hold + T.out;
// the portrait sits above; the thread runs under it, and the word lands on the thread's line
const PS = 400, PX = 640 - PS / 2, PY = 30;
const TY = 508, TX0 = 120, TX1 = 1160, CUTX = 640;
const WORD = { size: 156, gap: 16, y: TY };   // cap height sits centred on the thread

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
  const layer = document.createElement('canvas'); layer.width = W; layer.height = H; const lg = layer.getContext('2d');
  let cur = null;

  // the frame behind: nearly opaque warm dark, so the person in the room does not show through their own portrait
  function field(k, glow) {
    ctx.globalAlpha = k;
    const g = ctx.createRadialGradient(640, 300, 40, 640, 330, 820);
    g.addColorStop(0, 'rgba(52,31,16,0.93)'); g.addColorStop(0.5, 'rgba(22,13,7,0.95)'); g.addColorStop(1, 'rgba(5,3,2,0.97)');
    ctx.fillStyle = g; ctx.fillRect(-40, -40, W + 80, H + 80);
    const h = ctx.createRadialGradient(640, PY + PS * 0.42, 0, 640, PY + PS * 0.42, 380);
    h.addColorStop(0, `rgba(255,196,130,${0.2 + 0.16 * glow})`); h.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = h; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  // the face itself, warm-toned, coming up under the dots; the word's light brings it up to full
  function face(t, fade) {
    const { who } = cur; if (!who.img) return;
    const k = sstep(T.asm * 0.6, T.asm + 0.5, t) * fade; if (k <= 0) return;
    wg.globalCompositeOperation = 'source-over'; wg.clearRect(0, 0, PS, PS); wg.drawImage(who.img, 0, 0, PS, PS);
    wg.globalCompositeOperation = 'source-atop'; wg.fillStyle = 'rgba(255,170,100,0.2)'; wg.fillRect(0, 0, PS, PS);
    const low = wg.createLinearGradient(0, PS * 0.66, 0, PS); low.addColorStop(0, 'rgba(0,0,0,0)'); low.addColorStop(1, 'rgba(0,0,0,1)');
    wg.globalCompositeOperation = 'destination-out'; wg.fillStyle = low; wg.fillRect(0, 0, PS, PS);
    ctx.globalAlpha = (0.62 + 0.38 * sstep(T.snap, T.snap + 0.4, t)) * k; ctx.drawImage(warm, PX, PY); ctx.globalAlpha = 1;
  }
  function dots(t, fade) {
    const { who } = cur, s = t - T.snap;
    const pulse = s > 0 ? 1 + 0.03 * Math.exp(-5 * s) * Math.cos(14 * s) : 1, hot = s > 0 ? 1 + 1.4 * Math.exp(-4 * s) : 1;
    const settle = 1 - 0.72 * sstep(T.snap + 0.2, T.snap + 1.2, t);   // once the word is up the dots thin out and the face is plain
    ctx.globalCompositeOperation = 'lighter';
    for (const p of who.pts) {
      const k = expo(clamp((t - p.delay) / T.asm));
      let x = p.sx + (p.x - p.sx) * k, y = p.sy + (p.y - p.sy) * k;
      x = 640 + (x - 640) * pulse; y = 300 + (y - 300) * pulse;
      const al = Math.min(1, (0.25 + 0.75 * p.z) * k * (0.8 + 0.2 * Math.sin(t * 5 + p.tw)) * settle * hot) * fade;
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
      const tight = sstep(T.threadAt + T.thread, T.snap, t), hum = tight * 2.4 * Math.sin(t * 95);
      strand(TX0, TY, x1, TY + 6 * (1 - tight), 36 * (1 - tight) + 4 + hum, 2.6, fade);
      return;
    }
    // the snap: each half whips back from the cut and comes to rest as a short red line beside the word
    const s = t - T.snap, k = back(clamp(s / 0.5)), wob = 10 * Math.exp(-5 * s) * Math.sin(26 * s);
    const { x0, x1 } = cur.word, in0 = x0 - 34, out0 = x0 - 168, in1 = x1 + 34, out1 = x1 + 168;
    strand(TX0 + (out0 - TX0) * k, TY, CUTX - 6 + (in0 - (CUTX - 6)) * k, TY + wob, 14 * (1 - k) - wob * 0.5, 2.6, fade);
    strand(CUTX + 6 + (in1 - (CUTX + 6)) * k, TY - wob, TX1 + (out1 - TX1) * k, TY, 14 * (1 - k) + wob * 0.5, 2.6, fade);
  }
  // everything the snap sets off behind the word: the flash, the ring, the streak of light, the sparks
  function burst(t, fade) {
    const s = t - T.snap; if (s < 0) return;
    ctx.globalCompositeOperation = 'lighter';
    const fl = Math.exp(-9 * s);
    if (fl > 0.01) { ctx.fillStyle = `rgba(255,232,200,${0.42 * fl})`; ctx.fillRect(-40, -40, W + 80, H + 80); }
    const rk = clamp(s / 0.75);
    if (rk < 1) {   // a ring of light out from the cut
      const r = 40 + 980 * expo(rk);
      ctx.strokeStyle = `rgba(255,214,160,${0.7 * (1 - rk) * (1 - rk)})`; ctx.lineWidth = 1 + 7 * (1 - rk);
      ctx.beginPath(); ctx.ellipse(CUTX, TY, r, r * 0.42, 0, 0, 7); ctx.stroke();
    }
    // the streak: a long thin flare along the thread's line, bright at the snap, then a low glow under the word
    const st = (0.3 + 0.7 * Math.exp(-3.5 * s)) * fade * sstep(0, 0.08, s);
    for (const [hw, hh, a] of [[620, 5, 0.75], [460, 26, 0.26], [330, 110, 0.16]]) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(255,222,176,${a * st})`); g.addColorStop(0.5, `rgba(255,150,70,${0.4 * a * st})`); g.addColorStop(1, 'rgba(255,110,40,0)');
      ctx.save(); ctx.translate(640, TY); ctx.scale(hw, hh); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore();
    }
    const sk = Math.exp(-5 * s);
    if (sk > 0.02) for (const sp of cur.sparks) {
      const x = CUTX + sp.vx * s, y = TY + sp.vy * s + 300 * s * s, a = sk * sp.a;
      ctx.strokeStyle = `rgba(255,220,170,${a})`; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - sp.vx * 0.035, y - (sp.vy + 600 * s) * 0.035); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // the word: each letter comes down out of the dark far too big, lands hard on the thread's line and rings
  function word(t, fade, outK) {
    const s = t - T.snap; if (s < 0) return;
    const { letters, text } = cur.word, capH = WORD.size * 0.7, base = WORD.y + capH / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `600 ${WORD.size}px ${F}`;
    for (let i = 0; i < letters.length; i++) {
      const L = letters[i], u = clamp((s - i * T.each) / T.stamp); if (u <= 0) continue;
      const e = expo(u), sc = (1 + 2.4 * (1 - e)) * (1 - 0.07 * Math.sin(clamp((u - 0.45) / 0.55) * Math.PI)) * (1 + 0.012 * Math.sin(t * 2.2 + i));
      const hot = Math.exp(-5 * Math.max(0, s - i * T.each - 0.12)), al = clamp(u * 3.5) * fade;
      ctx.save();
      ctx.translate(L.cx, base - capH / 2 - 46 * (1 - e) - 26 * outK); ctx.scale(sc, sc); ctx.translate(0, capH / 2);
      ctx.globalAlpha = al;
      ctx.filter = u < 0.5 ? `blur(${(9 * (1 - u / 0.5)).toFixed(1)}px)` : outK > 0 ? `blur(${(7 * outK).toFixed(1)}px)` : 'none';
      ctx.shadowColor = `rgba(255,${150 + 60 * hot | 0},${70 + 110 * hot | 0},${0.55 + 0.45 * hot})`; ctx.shadowBlur = 26 + 60 * hot;
      // warm metal: near white at the top of the letter, gold at its foot; white-hot all over as it lands
      const fill = ctx.createLinearGradient(0, -capH, 0, 0);
      fill.addColorStop(0, '#fffaf0'); fill.addColorStop(0.55, `rgb(255,${236 + 19 * hot | 0},${206 + 49 * hot | 0})`); fill.addColorStop(1, `rgb(255,${196 + 59 * hot | 0},${132 + 123 * hot | 0})`);
      ctx.fillStyle = fill;
      ctx.fillText(L.ch, 0, 0);
      ctx.shadowBlur = 8; ctx.shadowColor = 'rgba(255,200,140,0.9)'; ctx.fillText(L.ch, 0, 0);   // a tight second pass keeps the edge crisp
      ctx.restore();
      // where it lands: a low burst of light under the letter
      const hit = s - i * T.each - T.stamp * 0.4;
      if (hit > 0 && hit < 0.5) {
        const hk = 1 - hit / 0.5; ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(L.cx, base, 0, L.cx, base, 120); g.addColorStop(0, `rgba(255,236,206,${0.5 * hk * hk * fade})`); g.addColorStop(1, 'rgba(255,150,70,0)');
        ctx.save(); ctx.translate(L.cx, base); ctx.scale(1, 0.32); ctx.translate(-L.cx, -base); ctx.fillStyle = g; ctx.fillRect(L.cx - 120, base - 120, 240, 240); ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.globalAlpha = 1;
    // the glint: a band of light that runs across the finished word once
    const gk = clamp((t - T.glint) / T.glintLen);
    if (gk > 0 && gk < 1 && fade > 0.5) {
      lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, W, H);
      lg.font = ctx.font; lg.textAlign = 'center'; lg.textBaseline = 'alphabetic'; lg.fillStyle = '#fff';
      for (const L of letters) lg.fillText(L.ch, L.cx, base);
      const gx = cur.word.x0 - 140 + (cur.word.x1 - cur.word.x0 + 280) * gk, band = lg.createLinearGradient(gx - 70, 0, gx + 70, 0);
      band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,1)'); band.addColorStop(1, 'rgba(255,255,255,0)');
      lg.globalCompositeOperation = 'source-in'; lg.setTransform(1, 0, -0.35, 1, base * 0.35, 0); lg.fillStyle = band; lg.fillRect(-200, 0, W + 400, H); lg.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.95; ctx.drawImage(layer, 0, 0); ctx.filter = 'blur(10px)'; ctx.globalAlpha = 0.7; ctx.drawImage(layer, 0, 0); ctx.filter = 'none';
      // and a small star where the band crosses the top of the letters
      const sx = gx + capH * 0.35 * 0.5, sy = base - capH, sa = Math.sin(gk * Math.PI);
      for (const [lw, lh] of [[150, 3], [3, 70], [26, 26]]) { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(255,250,236,${sa})`); g.addColorStop(1, 'rgba(255,200,140,0)'); ctx.save(); ctx.translate(sx, sy); ctx.scale(lw, lh); ctx.fillStyle = g; ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore(); }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    void text;
  }
  // embers: small warm lights that lift off the word for as long as it stands
  function embers(t, fade) {
    const s = t - T.snap; if (s < 0.1) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const m of cur.embers) {
      const a = ((s - m.t0) % m.life + m.life) % m.life, k = a / m.life; if (s < m.t0) continue;
      const x = m.x + Math.sin(a * m.sw + m.ph) * 14 + m.vx * a, y = m.y - m.vy * a - 30 * k * k;
      const al = Math.sin(k * Math.PI) * m.a * fade; if (al < 0.02) continue;
      const g = ctx.createRadialGradient(x, y, 0, x, y, m.r * 3); g.addColorStop(0, `rgba(255,240,214,${al})`); g.addColorStop(0.4, `rgba(255,170,90,${0.6 * al})`); g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g; ctx.fillRect(x - m.r * 3, y - m.r * 3, m.r * 6, m.r * 6);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function words(t, fade) {
    const { time, line } = cur, y0 = WORD.y + WORD.size * 0.35 + 62;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const lu = sstep(T.line, T.line + 0.45, t) * fade;
    if (line && lu > 0) {   // the plain line: "You saved Grace"
      ctx.globalAlpha = lu; ctx.fillStyle = '#fbf4e8'; ctx.font = `600 35px ${F}`; ctx.letterSpacing = `${(1 + 5 * (1 - lu)).toFixed(1)}px`;
      ctx.fillText(line, 640, y0 + 10 * (1 - lu)); ctx.letterSpacing = '0px';
    }
    const tu = sstep(T.time, T.time + 0.45, t) * fade;
    if (time && tu > 0) { ctx.globalAlpha = tu; ctx.fillStyle = '#ffc98a'; ctx.font = `600 15px ${F}`; ctx.letterSpacing = '6px'; ctx.fillText(time, 643, y0 + 38 + 6 * (1 - tu)); ctx.letterSpacing = '0px'; }
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }
  function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.filter = 'none';
    const outK = sstep(T.hold, END, t), out = 1 - outK, lift = sstep(0, T.lift, t) * out, s = t - T.snap;
    // the kick: the whole card jumps toward you at the snap and settles
    if (s > 0 && s < 0.9 && !cur.reduced) {
      const z = 1 + 0.045 * Math.exp(-7 * s), sh = 9 * Math.exp(-9 * s);
      ctx.setTransform(z, 0, 0, z, 640 * (1 - z) + sh * Math.sin(s * 70), 360 * (1 - z) + sh * 0.6 * Math.cos(s * 83));
    } else if (s >= 0.9 && !cur.reduced) { const z = 1 + 0.018 * sstep(0.9, END - T.snap, s); ctx.setTransform(z, 0, 0, z, 640 * (1 - z), 400 * (1 - z)); }   // then it drifts in, very slowly
    field(lift, s > 0 ? Math.exp(-2 * s) + 0.5 : 0);
    face(t, out); dots(t, out); burst(t, out); thread(t, out); embers(t, out); word(t, out, outK); words(t, out);
  }

  return {
    canvas: cv,
    get active() { return !!cur; },
    duration: END,
    snapAt: T.snap,
    // id: whose portrait (public/portraits/<id>.webp); line: the plain line under the word ("You saved Grace");
    // word: the word itself. The card runs on its own clock: tick(dt) while it shows.
    show({ id = null, name = '', time = '', line = '', word: text = 'SAVED', reduced = false, seed = 11 } = {}) {
      typeface(); document.body.classList.add('threadcard-on');
      const R = rng(seed + 3), sparks = [], embers = [];
      for (let i = 0; i < 26; i++) { const a = -Math.PI * (0.08 + 0.84 * R()), v = 220 + R() * 520; sparks.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: 0.5 + 0.5 * R() }); }
      // where each letter stands: measured in the play typeface, centred on the cut
      ctx.font = `600 ${WORD.size}px ${F}`;
      const ws = [...text].map((ch) => ctx.measureText(ch).width), total = ws.reduce((a, b) => a + b, 0) + WORD.gap * (ws.length - 1);
      const letters = []; let x = 640 - total / 2;
      for (let i = 0; i < ws.length; i++) { letters.push({ ch: text[i], cx: x + ws[i] / 2 }); x += ws[i] + WORD.gap; }
      const x0 = 640 - total / 2, x1 = 640 + total / 2;
      for (let i = 0; i < 70; i++) embers.push({ x: x0 - 30 + R() * (total + 60), y: WORD.y + (R() - 0.5) * WORD.size * 0.6, vy: 26 + R() * 60, vx: (R() - 0.5) * 16, sw: 1 + R() * 2, ph: R() * 6.28, life: 1.4 + R() * 1.6, t0: R() * 1.6, r: 1 + R() * 1.6, a: 0.35 + 0.6 * R() });
      cur = { who: buildDots(portrait(id), seed), name, time, line, reduced, sparks, embers, word: { text, letters, x0, x1 }, t: reduced ? T.glint + T.glintLen + 0.1 : 0, snapped: reduced };
      cv.setAttribute('aria-label', `Saved. ${line || name}`);
      cv.hidden = false; draw(cur.t);
      return END;
    },
    tick(dt) {
      if (!cur) return false;
      cur.t += dt;
      if (!cur.snapped && cur.t >= T.snap) { cur.snapped = true; sound.play('thread_snap'); sound.play('heartbeat'); sound.play('relief'); }
      draw(cur.t);
      if (cur.t >= END) { this.hide(); return false; }
      return true;
    },
    hide() { cur = null; cv.hidden = true; document.body.classList.remove('threadcard-on'); },
  };
}
