import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// The red death card (design doc section 5.2, approved by Sam): a hard cut to near black, the person's face and shoulders
// building out of red dots and thin lines sampled from their own avatar, two bowed strokes crossing as an X, then the
// name letter by letter. One full-screen layer over the frozen frame. Drawn on a 1280 x 720 canvas, scaled to cover.
// Ported from the approved motion mock (docs/superpowers/specs/boards/death-card-mock.html).
const W = 1280, H = 720;
const TIMES = {
  level: { asm: 0.70, hold: 0.40, x1: 0.50, x2: 0.40, gap: 0.10, text: 0.15, after: 1.70, out: 0.40 },
  film: { asm: 0.40, hold: 0.10, x1: 0.50, x2: 0.40, gap: 0.10, text: 0.05, after: 1.00, out: 0.30 },
};
// The UI face from the page's --font-ui token. A canvas font cannot hold var(): given one, it keeps its 10 px default,
// so the token is read once from the page instead.
const FONT_FALLBACK = '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
let uiFace = null;
const F = () => uiFace || (uiFace = getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || FONT_FALLBACK);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const expo = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const off = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// the X: two bowed strokes, mirrored
const XC = { x: 640, y: 318 }, XW = 600, XH = 330;
function bez(p0, c, p1, n) { const out = []; for (let i = 0; i <= n; i++) { const u = i / n, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u; out.push([a * p0[0] + b * c[0] + d * p1[0], a * p0[1] + b * c[1] + d * p1[1]]); } return out; }
const S1 = bez([XC.x - XW / 2, XC.y - XH / 2], [XC.x + 0.05 * XW, XC.y - 0.38 * XH], [XC.x + XW / 2, XC.y + XH / 2 + 20], 160);
const S2 = bez([XC.x + XW / 2, XC.y - XH / 2 + 6], [XC.x - 0.05 * XW, XC.y - 0.38 * XH], [XC.x - XW / 2 + 10, XC.y + XH / 2 + 30], 160);
const CROSS = (() => { let best = [0, 0, 1e9]; for (let i = 0; i < S1.length; i++) for (let j = 0; j < S2.length; j += 2) { const d = Math.hypot(S1[i][0] - S2[j][0], S1[i][1] - S2[j][1]); if (d < best[2]) best = [i, j, d]; } return { u1: best[0] / 160, x: S1[best[0]][0], y: S1[best[0]][1] }; })();
const SW = 13;
function stroke(g, pts, u, hot) {
  const n = Math.floor(u * (pts.length - 1)); if (n < 1) return;
  for (let i = 1; i <= n; i++) {
    const s = i / (pts.length - 1), tail = sstep(0, 0.16, s), tip = sstep(1, 0.86, s);
    const head = u < 1 ? 0.55 + 0.45 * sstep(u - 0.06, u, s) : 1;
    g.lineWidth = SW * Math.max(0.08, Math.min(tail, u < 1 ? 1 : tip)) * head;
    g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke();
  }
  if (hot && u < 1) { const p = pts[n]; const r = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], 16); r.addColorStop(0, 'rgba(255,214,190,0.95)'); r.addColorStop(0.35, 'rgba(255,70,40,0.7)'); r.addColorStop(1, 'rgba(255,20,10,0)'); g.fillStyle = r; g.beginPath(); g.arc(p[0], p[1], 16, 0, 7); g.fill(); }
}
function distTo(x, y, pts) { let best = 1e9, bu = 0; for (let i = 0; i < pts.length; i += 2) { const d = Math.hypot(x - pts[i][0], y - pts[i][1]); if (d < best) { best = d; bu = i / (pts.length - 1); } } return [best, bu]; }

// the portrait: head and shoulders of the person's own avatar, rendered on its own with a soft key, on transparent black
const PW = 560, PH = 520, PS = 640 / PH, POX = 640 - PW * PS / 2, POY = 40;
export function portraitOf(renderer, actor) {
  if (!actor || !actor.model) return null;
  const scene = new THREE.Scene();
  const model = SkeletonUtils.clone(actor.model);
  model.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.envMapIntensity = 0; m.frustumCulled = false; } });
  scene.add(model);
  model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.updateMatrixWorld(true);
  const h = actor.height || 1.75;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x202020, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(0.8, h + 0.6, 2.2); scene.add(key);
  const cam = new THREE.PerspectiveCamera(24, PW / PH, 0.1, 20);
  cam.position.set(0.05, h * 0.86, 2.0); cam.lookAt(0, h * 0.82, 0);   // the model faces +z: look it in the face
  const rt = new THREE.WebGLRenderTarget(PW, PH, { colorSpace: THREE.SRGBColorSpace });
  const old = { target: renderer.getRenderTarget(), tone: renderer.toneMapping, clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setRenderTarget(rt); renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8Array(PW * PH * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, PW, PH, px);
  renderer.setRenderTarget(old.target); renderer.toneMapping = old.tone; renderer.setClearColor(old.clear, old.alpha);
  rt.dispose();
  const c = off(PW, PH), g = c.getContext('2d'), img = g.createImageData(PW, PH);
  for (let y = 0; y < PH; y++) img.data.set(px.subarray((PH - 1 - y) * PW * 4, (PH - y) * PW * 4), y * PW * 4);   // GL rows run bottom up
  g.putImageData(img, 0, 0);
  return c;
}

// points and links sampled from a portrait, weighted to its edges and features
function buildPerson(img, seed) {
  const c = off(PW, PH), g = c.getContext('2d', { willReadFrequently: true });
  if (img) g.drawImage(img, 0, 0, PW, PH);
  else {   // nobody to draw: a dark head and shoulders, so the card still reads as a person
    g.fillStyle = 'rgba(120,120,120,1)'; g.beginPath(); g.ellipse(PW / 2, PH * 0.36, 78, 100, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(PW / 2, PH * 0.98, 210, 150, 0, Math.PI, 0); g.fill();
  }
  const d = g.getImageData(0, 0, PW, PH).data;
  const L = new Float32Array(PW * PH), A = new Float32Array(PW * PH);
  for (let i = 0; i < PW * PH; i++) { L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255; A[i] = d[i * 4 + 3] / 255; }
  const E = new Float32Array(PW * PH);
  for (let y = 1; y < PH - 1; y++) for (let x = 1; x < PW - 1; x++) {
    const i = y * PW + x, l = (k) => L[k] * A[k] + A[k] * 0.35;
    const gx = -l(i - PW - 1) - 2 * l(i - 1) - l(i + PW - 1) + l(i - PW + 1) + 2 * l(i + 1) + l(i + PW + 1);
    const gy = -l(i - PW - 1) - 2 * l(i - PW) - l(i - PW + 1) + l(i + PW - 1) + 2 * l(i + PW) + l(i + PW + 1);
    E[i] = Math.min(1, Math.hypot(gx, gy) * 1.6);
  }
  const duo = off(PW, PH), dg = duo.getContext('2d'), dd = dg.createImageData(PW, PH);
  for (let i = 0; i < PW * PH; i++) { const v = Math.pow(L[i], 0.9); dd.data[i * 4] = 255 * Math.min(1, v * 1.15); dd.data[i * 4 + 1] = 255 * v * 0.16; dd.data[i * 4 + 2] = 255 * v * 0.11; dd.data[i * 4 + 3] = 255 * A[i] * (1 - sstep(PH * 0.72, PH, Math.floor(i / PW))); }
  dg.putImageData(dd, 0, 0);
  const R = rng(seed), pts = [], cell = 9, grid = new Map(), minD = 8.5;
  const near = (x, y) => { const cx = Math.floor(x / cell), cy = Math.floor(y / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = grid.get((cx + a) + ',' + (cy + b)); if (q) for (const p of q) if (Math.hypot(p[0] - x, p[1] - y) < minD) return true; } return false; };
  for (let k = 0; k < 400000 && pts.length < 1000; k++) {
    const x = R() * PW, y = R() * PH, i = Math.floor(y) * PW + Math.floor(x);
    if (A[i] < 0.5) continue;
    const face = Math.exp(-Math.pow((y - PH * 0.42) / (PH * 0.28), 2)) * Math.exp(-Math.pow((x - PW * 0.5) / (PW * 0.24), 2));
    const body = 1 - 0.55 * sstep(PH * 0.62, PH, y);
    const p = clamp((-0.04 + 2.6 * Math.pow(E[i], 1.4) + 0.6 * face * E[i] + 0.05) * body);
    if (R() > p || near(x, y)) continue;
    const key = Math.floor(x / cell) + ',' + Math.floor(y / cell); if (!grid.has(key)) grid.set(key, []); grid.get(key).push([x, y]);
    pts.push({ x: POX + x * PS, y: POY + y * PS, z: Math.max(0.25, L[i]) * (1 - 0.85 * sstep(PH * 0.75, PH, y)), out: false });
  }
  for (let k = 0; k < 130; k++) { const a = R() * Math.PI * 2, r = 330 + R() * 260; pts.push({ x: 640 + Math.cos(a) * r * 1.35, y: 360 + Math.sin(a) * r * 0.62, z: 0.3, out: true }); }
  for (const p of pts) { const a = R() * Math.PI * 2, r = 380 + R() * 520; p.sx = 640 + Math.cos(a) * r * 1.4; p.sy = 360 + Math.sin(a) * r * 0.8; p.delay = R() * 0.3; p.tw = R() * 6.28; p.big = R() < 0.07; const [d1, u1] = distTo(p.x, p.y, S1), [d2, u2] = distTo(p.x, p.y, S2); p.cut = d1 < 11 ? ['a', u1] : d2 < 11 ? ['b', u2] : null; }
  const links = [], seen = new Set(), RAD = 34 * PS;
  for (let i = 0; i < pts.length; i++) {
    const cand = [];
    for (let j = 0; j < pts.length; j++) if (j !== i) { const dd2 = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y); if (dd2 < (pts[i].out || pts[j].out ? 120 : RAD)) cand.push([dd2, j]); }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [len, j] of cand.slice(0, pts[i].out ? 1 : 3)) {
      const k = i < j ? i + ',' + j : j + ',' + i; if (seen.has(k)) continue; seen.add(k);
      const mx = (pts[i].x + pts[j].x) / 2, my = (pts[i].y + pts[j].y) / 2, [d1, u1] = distTo(mx, my, S1), [d2, u2] = distTo(mx, my, S2);
      links.push({ a: i, b: j, len, cut: d1 < 14 ? ['a', u1] : d2 < 14 ? ['b', u2] : null });
    }
  }
  return { duo, pts, links };
}

// A person turned into points, once per portrait and seed: building one takes about 50 ms of CPU, so a film builds its
// cards ahead of time (prepare) instead of on the frame the card cuts in.
const built = new WeakMap(), builtBlank = new Map();
function personFor(img, seed) {
  let bySeed = img ? built.get(img) : builtBlank;
  if (!bySeed) { bySeed = new Map(); built.set(img, bySeed); }
  if (!bySeed.has(seed)) bySeed.set(seed, buildPerson(img, seed));
  return bySeed.get(seed);
}

export function makeDeathCard() {
  const cv = document.createElement('canvas');
  cv.id = 'deathcard'; cv.width = W; cv.height = H; cv.hidden = true;
  cv.setAttribute('role', 'img');
  Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100vw', height: '100svh', objectFit: 'cover', zIndex: 30, background: '#000', pointerEvents: 'none' });
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  const layerX = off(), lx = layerX.getContext('2d'), layerN = off(), ln = layerN.getContext('2d');
  let cur = null;

  function plan(len, pre) {
    const T = TIMES[len];
    const x1 = T.asm + T.hold, x2 = x1 + T.gap, cross = x1 + CROSS.u1 * T.x1, done = Math.max(x1 + T.x1, x2 + T.x2), text = done + T.text, outA = done + T.after, end = outA + T.out;
    return { T, x1, x2, cross, done, text, outA, end };
  }
  const strokeU = (t, P) => [clamp((t - P.x1) / P.T.x1), clamp((t - P.x2) / P.T.x2)];
  function field() {
    ctx.fillStyle = '#050000'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(640, 330, 0, 640, 330, 760); g.addColorStop(0, '#1c0202'); g.addColorStop(0.55, '#0c0101'); g.addColorStop(1, '#000'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function network(t, P, who, outK) {
    const T = P.T; ln.setTransform(1, 0, 0, 1, 0, 0); ln.clearRect(0, 0, W, H);
    const [ua, ub] = strokeU(t, P), dim = 1 - 0.45 * sstep(P.done, P.done + 0.5, t);
    const turn = Math.sin(clamp((t - T.asm) / 2.4) * Math.PI) * 10;
    const jolt = t > P.cross ? Math.sin(clamp((t - P.cross) / 0.3) * Math.PI) * Math.exp(-4 * (t - P.cross)) : 0;
    const pos = who.pts.map((p) => {
      const k = expo(clamp((t - p.delay * T.asm / 0.7) / (T.asm * 0.75)));
      let x = p.sx + (p.x - p.sx) * k + (p.z - 0.5) * turn, y = p.sy + (p.y - p.sy) * k;
      if (jolt) { const dx = x - CROSS.x, dy = y - CROSS.y, d = Math.hypot(dx, dy); if (d < 200 && d > 0.01) { const f = 14 * (1 - d / 200) * jolt / d; x += dx * f; y += dy * f; } }
      if (outK > 0) { const o = outK * (0.6 + p.delay * 2); y += 260 * o * o; x += (p.x - 640) * 0.08 * o; }
      return [x, y, k];
    });
    const cutK = (c) => { if (!c) return 1; const u = c[0] === 'a' ? ua : ub, dur = c[0] === 'a' ? T.x1 : T.x2; return u >= c[1] ? 1 - clamp((u - c[1]) * dur / 0.12) : 1; };
    ln.globalCompositeOperation = 'lighter'; ln.lineWidth = 1;
    for (const L of who.links) {
      const a = pos[L.a], b = pos[L.b], k = Math.min(a[2], b[2]);
      const lum = 0.35 + 0.65 * Math.min(who.pts[L.a].z, who.pts[L.b].z);
      const al = lum * k * k * (0.42 - 0.36 * clamp(L.len / 60)) * cutK(L.cut) * dim * (1 - outK);
      if (al < 0.01) continue;
      ln.strokeStyle = `rgba(255,44,26,${al.toFixed(3)})`; ln.beginPath(); ln.moveTo(a[0], a[1]); ln.lineTo(b[0], b[1]); ln.stroke();
    }
    for (let i = 0; i < who.pts.length; i++) {
      const p = who.pts[i], [x, y, k] = pos[i], tw = 0.8 + 0.2 * Math.sin(t * 5 + p.tw), al = (p.out ? 1 : 0.3 + 0.7 * Math.pow(p.z, 1.1)) * k * tw * dim * (1 - outK) * (p.cut ? 0.35 + 0.65 * cutK(p.cut) : 1) * (p.out ? 0.6 : 1);
      if (al < 0.02) continue;
      const r = p.big ? 3.6 : 2.0;
      const g = ln.createRadialGradient(x, y, 0, x, y, r * 2.2); g.addColorStop(0, `rgba(255,236,226,${al})`); g.addColorStop(0.3, `rgba(255,80,52,${0.8 * al})`); g.addColorStop(1, 'rgba(255,30,15,0)');
      ln.fillStyle = g; ln.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(6px)'; ctx.globalAlpha = 0.5; ctx.drawImage(layerN, 0, 0);
    ctx.filter = 'none'; ctx.globalAlpha = 1; ctx.drawImage(layerN, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }
  function theX(t, P, fade) {
    const [ua, ub] = strokeU(t, P); if (ua <= 0 || fade <= 0) return;
    const breathe = t > P.done ? 1 + 0.06 * Math.sin((t - P.done) * Math.PI * 1.6) : 1;
    const hk = sstep(P.cross - 0.05, P.cross + 0.35, t) * fade * breathe;
    if (hk > 0) { const g = ctx.createRadialGradient(CROSS.x, CROSS.y, 0, CROSS.x, CROSS.y, 230); g.addColorStop(0, `rgba(150,8,4,${0.55 * hk})`); g.addColorStop(0.5, `rgba(90,4,2,${0.3 * hk})`); g.addColorStop(1, 'rgba(60,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(CROSS.x - 300, CROSS.y - 240, 600, 480); }
    lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, W, H); lx.lineCap = 'round'; lx.strokeStyle = '#ff2414';
    stroke(lx, S1, ua, true); stroke(lx, S2, ub, true);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.9 * fade * breathe; ctx.filter = 'blur(22px)'; ctx.drawImage(layerX, 0, 0);
    ctx.globalAlpha = 0.8 * fade * breathe; ctx.filter = 'blur(7px)'; ctx.drawImage(layerX, 0, 0);
    ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = fade; ctx.drawImage(layerX, 0, 0);
    ctx.globalAlpha = 1;
  }
  function words(t, P, k, name, line) {
    if (k <= 0 || t < P.text || (!name && !line)) return;
    const x0 = 56, y0 = 624;
    ctx.font = `600 52px ${F()}`; ctx.textBaseline = 'alphabetic';
    let x = x0; const each = 0.06, rise = 0.28;
    for (let i = 0; i < name.length; i++) {
      const ch = name[i], w = ctx.measureText(ch).width, u = clamp((t - P.text - i * each) / rise);
      if (u > 0) {
        const e = 1 - Math.pow(1 - u, 3), red = 1 - sstep(0.35, 1, u);
        ctx.globalAlpha = e * k; ctx.filter = red > 0.02 ? `blur(${(6 * red).toFixed(2)}px)` : 'none';
        ctx.fillStyle = `rgb(${236 + 19 * red | 0},${231 - 190 * red | 0},${221 - 195 * red | 0})`;
        ctx.fillText(ch, x, y0 + 18 * (1 - e)); ctx.filter = 'none';
      }
      x += w;
    }
    const lineStart = P.text + name.length * each + 0.12, lu = clamp((t - lineStart) / 0.35), lw = (x - x0) * (1 - Math.pow(1 - lu, 3));
    if (lu > 0 && name) {
      ctx.globalAlpha = k;
      const g = ctx.createLinearGradient(x0, 0, x0 + lw, 0); g.addColorStop(0, 'rgba(255,36,20,0.15)'); g.addColorStop(1, 'rgba(255,36,20,1)');
      ctx.fillStyle = g; ctx.fillRect(x0, y0 + 14, lw, 3);
    }
    const su = sstep(lineStart + 0.2, lineStart + 0.45, t);
    if (su > 0 && line) { ctx.globalAlpha = su * k; ctx.fillStyle = '#ece7dd'; ctx.font = `400 17px ${F()}`; ctx.fillText(line, x0, (name ? y0 + 46 : y0) + 6 * (1 - su)); }
    ctx.globalAlpha = 1;
  }
  function draw(t) {
    const { P, who, name, line, reduced } = cur;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
    if (reduced) {   // no building, no jolt, no falling: the finished card, held, then black
      if (t >= 1.2) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); return; }
      const R = { ...P, x1: -2, x2: -2, cross: -1.5, done: -1, text: -1, outA: 9, end: 9, T: { ...P.T, asm: 0.0001 } };
      field(); ctx.globalAlpha = 0.15; ctx.drawImage(who.duo, POX, POY, PW * PS, PH * PS); ctx.globalAlpha = 1;
      network(5, R, who, 0); theX(5, R, 1); words(5, R, 1, name, line); return;
    }
    if (t >= P.end) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); return; }
    field();
    const outK = sstep(P.outA, P.end, t);
    ctx.globalAlpha = 0.4 * sstep(0, P.T.asm, t) * (1 - 0.45 * sstep(P.done, P.done + 0.6, t)) * (1 - outK); ctx.drawImage(who.duo, POX, POY, PW * PS, PH * PS); ctx.globalAlpha = 1;
    network(t, P, who, outK);
    theX(t, P, 1 - sstep(P.end - 0.2, P.end, t));
    words(t, P, 1 - outK, name, line);
  }

  let warmed = false;
  const card = {
    canvas: cv,
    get active() { return !!cur; },
    // Builds a person's points ahead of time and returns them for show({ person }). The first call also draws one
    // finished card into the hidden canvas, so the blur filters and the face are ready before a card is ever shown.
    prepare({ portrait = null, seed = 7 } = {}) {
      const who = personFor(portrait, seed);
      if (!warmed && !cur) {
        const P = plan('level');
        cur = { P, who, name: 'Aa', line: 'Aa', reduced: false, t: 0, end: P.end };   // a few letters, so the face loads too
        draw(P.done + 0.4);
        cur = null; warmed = true;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      }
      return who;
    },
    // person: from prepare (best), or portrait: a canvas from portraitOf (or null), built here if it was not prepared.
    // len: 'level' (about 3.3 s) or 'film' (about 2.3 s).
    // The card runs on its own clock; tick(dt) advances it and returns true while it is showing.
    show({ person = null, portrait = null, name = '', line = '', len = 'level', reduced = false, seed = 7 } = {}) {
      const P = plan(len);
      cur = { P, who: person || personFor(portrait, seed), name, line, reduced, t: 0, end: reduced ? 1.2 : P.end };
      cv.setAttribute('aria-label', name ? `${name}. ${line}` : 'A stranger');
      cv.hidden = false; draw(0);
      return cur.end;
    },
    tick(dt) {
      if (!cur) return false;
      cur.t += dt; draw(cur.t);
      if (cur.t >= cur.end) { cur = null; return false; }
      return true;
    },
    hide() { cur = null; cv.hidden = true; },
    duration(len = 'level', reduced = false) { return reduced ? 1.2 : plan(len).end; },
  };
  return card;
}
