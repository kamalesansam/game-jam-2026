import * as THREE from 'three';
import { loadModels, prop, loadEnv } from '../engine/assets.js';

// Loom Street: one block of the city at night, in the rain. Everything here is built in code (canvas textures and
// boxes) apart from a few CC0 models the game already ships, so it loads fast and costs little to draw.
//   x runs west to east along the street, z north (-) to south (+). The walkable block is x -38..38, z -13..13.
export const W = 76, D = 26, H = 14;
export const ROAD = 4.5;          // the road is z -4.5..4.5, the pavements are outside it
export const LANE = -2.2;         // traffic drives on the left: eastbound in the north lane

// the five ways into the chapters. side -1 is the north pavement, +1 the south one.
export const DOORS = [
  { id: 'skywalk', n: 1, x: -27, side: -1, sign: 'SKYWALK', sub: 'LIFT', page: '/skywalk.html?play&from=city', name: 'the skywalk lift', color: [0.75, 0.86, 1.0] },
  { id: 'kitchen', n: 2, x: -9, side: -1, sign: 'CAFE', sub: 'OPEN LATE', page: '/?level=2&from=city', name: 'the cafe', color: [1.0, 0.32, 0.26] },
  // the gym, the car park and the studio are only shops on the street now (their rooms were taken out, 12 Dec)
  { id: 'gym', kind: 'shop', x: -12, side: 1, sign: 'GYM', sub: '24 HOURS', name: 'the gym', color: [0.9, 0.94, 1.0] },
  { id: 'carpark', kind: 'shop', x: 16.5, side: 1, sign: 'P', sub: 'CAR PARK', name: 'the car park', color: [1.0, 0.62, 0.22] },
  { id: 'studio', kind: 'shop', x: 18, side: -1, sign: 'STUDIO', sub: 'NO. 5', name: 'the studio', color: [0.92, 0.92, 0.95] },
  // the worlds: physics playgrounds, each its own page, grouped at the east end under the WORLDS sign.
  // Add a world by adding a line here (x on the north side between 25 and 37, or the south side between 26 and 37).
  { id: 'domino', kind: 'world', x: 27.5, side: -1, sign: 'DOMINO CITY', sub: 'TIP ONE', page: '/chain.html?w=domino&from=city', name: 'Domino city', color: [0.95, 0.95, 0.95], tone: ['#f4f2ee', '#2a2a2c'] },
  { id: 'flood', kind: 'world', x: 31.5, side: -1, sign: 'LEAK TO FLOOD', sub: 'ONE DROP', page: '/chain.html?w=flood&from=city', name: 'Leak to flood', color: [0.55, 0.75, 1.0], tone: ['#8cb8ff', '#0a1628'] },
  { id: 'fuse', kind: 'world', x: 35.5, side: -1, sign: 'SPARK AND FUSE', sub: 'ONE SPARK', page: '/chain.html?w=fuse&from=city', name: 'Spark and fuse', color: [1.0, 0.55, 0.25], tone: ['#ffae5a', '#300a04'] },
  { id: 'duel', kind: 'world', x: 28, side: 1, sign: 'DEFLECT DUEL', sub: 'ONE TOUCH', page: '/duel.html?from=city', name: 'Deflect duel', color: [1.0, 0.22, 0.2], tone: ['#ff4a40', '#1c0304'] },
  { id: 'ragdoll', kind: 'world', x: 33.5, side: 1, sign: 'RAGDOLL LAB', sub: 'ONE PUSH', page: '/lab.html?from=city', name: 'Ragdoll lab', color: [0.85, 0.87, 0.92], tone: ['#dfe2ea', '#22242a'] },
];
for (const d of DOORS) d.kind ||= 'mystery';

const rnd = (() => { let s = 1234567; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function texOf(c, { repeat = [1, 1], srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// smooth tiling value noise, 0..1
function noiseField(n, f, seed = 0) {
  const h = (x, y) => { const s = Math.sin((x + seed * 17) * 127.1 + (y - seed * 7) * 311.7) * 43758.5453; return s - Math.floor(s); };
  return (x, y) => {
    const X = x / n * f, Y = y / n * f, xi = Math.floor(X), yi = Math.floor(Y), fx = X - xi, fy = Y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(xi % f, yi % f), b = h((xi + 1) % f, yi % f), c = h(xi % f, (yi + 1) % f), d = h((xi + 1) % f, (yi + 1) % f);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// wet asphalt: colour with aggregate, and a roughness map whose dark patches are puddles that mirror the lights
function asphalt() {
  const n = 512;
  const [c, g] = canvas(n, n), [r, gr] = canvas(n, n);
  const img = g.createImageData(n, n), rim = gr.createImageData(n, n);
  const big = noiseField(n, 5, 1), mid = noiseField(n, 17, 2), fine = noiseField(n, 61, 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4;
    const grit = rnd() < 0.08 ? 18 + rnd() * 22 : 0;
    const v = 26 + mid(x, y) * 14 + fine(x, y) * 10 + grit;
    img.data[k] = v; img.data[k + 1] = v; img.data[k + 2] = v + 2; img.data[k + 3] = 255;
    const wet = big(x, y) * 0.7 + mid(x, y) * 0.3;
    const pud = Math.min(1, Math.max(0, (wet - 0.52) / 0.1));   // a soft-edged puddle
    const rough = (0.55 + fine(x, y) * 0.25 - wet * 0.2) * (1 - pud) + 0.24 * pud;   // puddles are near mirrors, softened by the rain
    rim.data[k] = 255; rim.data[k + 1] = Math.round(Math.min(1, Math.max(0.03, rough)) * 255); rim.data[k + 2] = 0; rim.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); gr.putImageData(rim, 0, 0);
  return { map: texOf(c, { repeat: [W / 7, 2] }), rough: texOf(r, { repeat: [W / 7, 2], srgb: false }) };
}

// paving slabs, 60 cm, with dark joints and a few cracked or stained ones
function paving() {
  const n = 512, s = n / 4;
  const [c, g] = canvas(n, n), [r, gr] = canvas(n, n);
  g.fillStyle = '#2b2a29'; g.fillRect(0, 0, n, n);
  gr.fillStyle = 'rgb(0,150,0)'; gr.fillRect(0, 0, n, n);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const v = 52 + Math.floor(rnd() * 18);
    g.fillStyle = `rgb(${v},${v - 2},${v - 5})`; g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
    for (let k = 0; k < 160; k++) { const q = v - 10 + rnd() * 20; g.fillStyle = `rgba(${q},${q},${q},0.5)`; g.fillRect(i * s + 3 + rnd() * (s - 6), j * s + 3 + rnd() * (s - 6), 2, 2); }
    const wet = rnd();
    gr.fillStyle = `rgb(0,${Math.round(60 + wet * 130)},0)`; gr.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
  }
  return { map: texOf(c, { repeat: [W / 2.4, 4] }), rough: texOf(r, { repeat: [W / 2.4, 4], srgb: false }) };
}

// a facade: storeys of windows, some lit. Returns the colour and glow maps. The ground floor is left dark: shopfronts go there.
function facade(wm, hm, { wall = [40, 36, 34], seed = 0, ground = 4.4, hole = null } = {}) {
  const ppm = 20, w = Math.min(2048, Math.round(wm * ppm)), h = Math.min(2048, Math.round(hm * ppm));
  const [c, g] = canvas(w, h), [e, ge] = canvas(w, h);
  const f = noiseField(256, 9, seed);
  g.fillStyle = `rgb(${wall[0]},${wall[1]},${wall[2]})`; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2500; i++) { const x = rnd() * w, y = rnd() * h, v = f(x % 256, y % 256) * 18 - 9; g.fillStyle = `rgba(${wall[0] + v},${wall[1] + v},${wall[2] + v},0.6)`; g.fillRect(x, y, 3, 2); }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, w, h);
  const sx = w / wm, sy = h / hm;
  // a cornice and a band over the shops
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w, 0.35 * sy);
  g.fillStyle = 'rgba(20,20,22,1)'; g.fillRect(0, h - ground * sy, w, ground * sy);
  g.fillStyle = 'rgba(70,68,66,1)'; g.fillRect(0, h - (ground + 0.25) * sy, w, 0.25 * sy);
  const cols = Math.max(1, Math.floor(wm / 2.7));
  const pad = (wm - cols * 2.7) / 2;
  for (let fl = 0; ground + 0.9 + fl * 3.2 + 1.7 < hm - 0.6; fl++) {
    const y0 = h - (ground + 0.9 + fl * 3.2 + 1.7) * sy;
    for (let i = 0; i < cols; i++) {
      const x0 = (pad + 0.7 + i * 2.7) * sx, ww = 1.3 * sx, hh = 1.7 * sy;
      g.fillStyle = '#0b0d10'; g.fillRect(x0 - 2, y0 - 2, ww + 4, hh + 4);
      const lit = rnd();
      if (lit < 0.66) {
        const warm = rnd() < 0.75;
        const col = warm ? [255, 178 + rnd() * 30, 110 + rnd() * 30] : [160, 190, 255];
        const k = 0.5 + rnd() * 0.5;
        const grad = ge.createLinearGradient(0, y0, 0, y0 + hh);
        grad.addColorStop(0, `rgba(${col[0] * k},${col[1] * k},${col[2] * k},1)`); grad.addColorStop(1, `rgba(${col[0] * k * 0.6},${col[1] * k * 0.55},${col[2] * k * 0.5},1)`);
        ge.fillStyle = grad; ge.fillRect(x0, y0, ww, hh);
        g.fillStyle = `rgb(${col[0] * 0.5},${col[1] * 0.45},${col[2] * 0.4})`; g.fillRect(x0, y0, ww, hh);
        if (rnd() < 0.5) { ge.fillStyle = 'rgba(0,0,0,0.75)'; ge.fillRect(x0, y0, ww, hh * (0.2 + rnd() * 0.5)); }   // a blind half down
        if (rnd() < 0.3) { ge.fillStyle = 'rgba(0,0,0,0.85)'; ge.fillRect(x0 + ww * (0.2 + rnd() * 0.5), y0 + hh * 0.45, ww * 0.18, hh * 0.55); }   // someone at the window
      } else {
        g.fillStyle = `rgb(${14 + rnd() * 10},${16 + rnd() * 10},${20 + rnd() * 12})`; g.fillRect(x0, y0, ww, hh);
      }
      g.fillStyle = 'rgba(90,90,92,0.8)'; g.fillRect(x0 - 3, y0 + hh, ww + 6, 3);   // sill
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x0 + ww / 2 - 1, y0, 2, hh);       // mullion
    }
  }
  let alpha = null;
  if (hole) {
    const [a, ga] = canvas(w, h);
    ga.fillStyle = '#fff'; ga.fillRect(0, 0, w, h);
    ga.fillStyle = '#000'; ga.fillRect(hole[0] * sx, h - hole[2] * sy, (hole[1] - hole[0]) * sx, hole[2] * sy);
    alpha = texOf(a, { srgb: false });
  }
  return { map: texOf(c), glow: texOf(e), alpha };
}

// text lit from inside: a neon or a light box. Returns a plane; its material colour is the brightness (bloom picks up >1).
export function signPlane(text, sub, { w = 3, h = 0.9, color = [1, 0.3, 0.25], box = false, font = 'Archivo' } = {}) {
  const ppm = 160, cw = Math.round(w * ppm), ch = Math.round(h * ppm);
  const [c, g] = canvas(cw, ch);
  g.clearRect(0, 0, cw, ch);
  if (box) { g.fillStyle = 'rgba(10,10,12,0.92)'; g.fillRect(0, 0, cw, ch); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 6; g.strokeRect(8, 8, cw - 16, ch - 16); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  const big = sub ? ch * 0.52 : ch * 0.7;
  g.font = `800 ${big}px ${font}, "Arial Black", Arial, sans-serif`;
  g.shadowColor = 'rgba(255,255,255,0.9)'; g.shadowBlur = box ? 0 : 18;
  g.fillText(text, cw / 2, sub ? ch * 0.38 : ch / 2, cw * 0.92);
  if (sub) { g.font = `700 ${ch * 0.2}px ${font}, Arial, sans-serif`; g.fillText(sub.split('').join(' '), cw / 2, ch * 0.8, cw * 0.9); }
  const mat = new THREE.MeshBasicMaterial({ map: texOf(c), transparent: true, depthWrite: false, toneMapped: true });
  mat.color.setRGB(...color).multiplyScalar(box ? 1.1 : 2.6);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.userData.base = mat.color.clone();
  m.userData.set = (k) => mat.color.copy(m.userData.base).multiplyScalar(k);
  return m;
}

// a shop's glass front: a warm or cool interior seen through it, with shelves, tables or blinds drawn in
function shopGlass(kind, w, h, tones = null) {
  const ppm = 60, cw = Math.round(w * ppm), ch = Math.round(h * ppm);
  const [c, g] = canvas(cw, ch);
  const tone = tones || { cafe: ['#ffb070', '#6a2a14'], gym: ['#dfe8ff', '#2a3240'], studio: ['#f0eef0', '#30303a'], lift: ['#bcd4ff', '#1a2430'], dark: ['#202428', '#0a0b0c'] }[kind] || ['#888', '#222'];
  const grad = g.createLinearGradient(0, 0, 0, ch);
  grad.addColorStop(0, tone[0]); grad.addColorStop(1, tone[1]);
  g.fillStyle = grad; g.fillRect(0, 0, cw, ch);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  if (kind === 'cafe') {   // tables and chairs, a counter and pendant lamps
    g.fillRect(0, ch * 0.62, cw, ch * 0.08);
    for (let x = 30; x < cw - 30; x += 110) { g.fillRect(x, ch * 0.72, 60, 8); g.fillRect(x + 27, ch * 0.72, 6, ch * 0.28); g.fillRect(x - 14, ch * 0.78, 10, ch * 0.22); g.fillRect(x + 64, ch * 0.78, 10, ch * 0.22); }
    g.fillStyle = 'rgba(255,230,190,1)'; for (let x = 60; x < cw; x += 140) { g.fillRect(x, 0, 2, ch * 0.22); g.beginPath(); g.arc(x + 1, ch * 0.24, 10, 0, Math.PI); g.fill(); }
  } else if (kind === 'gym') {   // racks and a treadmill row
    for (let x = 20; x < cw; x += 90) { g.fillRect(x, ch * 0.45, 70, 10); g.fillRect(x + 5, ch * 0.45, 8, ch * 0.55); g.fillRect(x + 57, ch * 0.45, 8, ch * 0.55); g.beginPath(); g.arc(x + 35, ch * 0.62, 18, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(0, 6, cw, 6);
  } else if (kind === 'studio') {   // a long table, a ring light and a hoist chain
    g.fillRect(cw * 0.15, ch * 0.66, cw * 0.7, 10); g.fillRect(cw * 0.2, ch * 0.66, 8, ch * 0.34); g.fillRect(cw * 0.78, ch * 0.66, 8, ch * 0.34);
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 6; g.beginPath(); g.arc(cw * 0.3, ch * 0.4, 26, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.6)'; for (let y = 0; y < ch * 0.5; y += 10) g.fillRect(cw * 0.62, y, 5, 6);
  } else if (kind === 'lift') {   // lift doors
    g.fillRect(cw * 0.5 - 2, 0, 4, ch); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(0, ch * 0.08, cw, 2);
  } else if (kind === 'world') {   // a bright, bare room with one thing in the middle of it
    g.fillRect(cw * 0.42, ch * 0.55, cw * 0.16, ch * 0.45); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, ch * 0.08, cw, 3);
  } else {
    for (let x = 0; x < cw; x += 14) g.fillRect(x, 0, 7, ch);   // a shutter
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.08})`; g.fillRect(rnd() * cw, rnd() * ch, 1 + rnd() * 2, 4 + rnd() * 16); }   // rain on the glass
  const t = texOf(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: kind === 'dark' ? 0.4 : 1.25, roughness: 0.08, metalness: 0.2 }));
  return m;
}

const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
let pool_ = null;
function poolTex() {
  if (pool_) return pool_;
  const [c, g] = canvas(256, 256);
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.3, 'rgba(255,255,255,0.45)'); r.addColorStop(0.65, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return (pool_ = texOf(c));
}

export async function buildStreet(renderer, onProgress) {
  const group = new THREE.Group(); group.name = 'loom-street';
  const colliders = [];
  const solid = (name, x, y, z, hx, hy, hz, rotY = 0) => colliders.push({ name, pos: [x, y, z], half: [hx, hy, hz], rotY });
  const MODELS = ['street_lamp_01', 'delivery_van', 'shopping_trolley', 'utility_box_01', 'power_box_01', 'plastic_crate_01', 'cardboard_box_01', 'metal_trash_can', 'Barrel_01', 'exterior_aircon_unit', 'covered_car'];
  const [env] = await Promise.all([loadEnv(renderer, '/hdri/shanghai_bund_1k.hdr', 2), loadModels(MODELS, onProgress)]);

  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.45, metalness: 0.8 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5, metalness: 0.7 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x4a4846, roughness: 0.9 });

  // ---------------------------------------------------------------- the ground
  const ext = 150;   // the road runs on into the fog past the barriers
  const a = asphalt();
  a.map.repeat.set(ext / 7, 2); a.rough.repeat.set(ext / 7, 2);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ext, ROAD * 2), new THREE.MeshStandardMaterial({ map: a.map, roughnessMap: a.rough, roughness: 1, metalness: 0, envMapIntensity: 0.16 }));
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true; group.add(road);
  // lane markings: a dashed centre line and solid edge lines, worn
  const paint = new THREE.MeshStandardMaterial({ color: 0xb8b6ae, roughness: 0.6 });
  for (let x = -ext / 2; x < ext / 2; x += 6) { const d = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.12), paint); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.006, 0); group.add(d); }
  for (const z of [-ROAD + 0.35, ROAD - 0.35]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(ext, 0.1), paint); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.006, z); group.add(l); }
  // a zebra crossing between the cafe and the gym
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.5), paint); s.rotation.x = -Math.PI / 2; s.position.set(-8, 0.007, -3.8 + i * 0.95); group.add(s); }

  const p = paving();
  const paveMat = new THREE.MeshStandardMaterial({ map: p.map, roughnessMap: p.rough, roughness: 1, envMapIntensity: 0.5 });
  p.map.repeat.set(1, 1); p.rough.repeat.set(1, 1);
  // world-space UVs (one slab texture tile = 2.4 m), so the slabs line up across the pieces
  const pv = (x0, x1, z0, z1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + (x0 + x1) / 2) / 2.4, (-pos.getY(i) + (z0 + z1) / 2) / 2.4);
    const m = new THREE.Mesh(g, paveMat); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2); group.add(m);
  };
  pv(-ext / 2, ext / 2, -14, -ROAD);
  pv(-ext / 2, 13.5, ROAD, 14); pv(19.5, ext / 2, ROAD, 14); pv(13.5, 19.5, ROAD, 8.5);
  // kerbs: granite, a hand high
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0x5b5a58, roughness: 0.7 });
  for (const z of [-ROAD, ROAD]) { const k = box(ext, 0.1, 0.22, kerbMat); k.position.set(0, 0.03, z + Math.sign(z) * 0.11); group.add(k); }
  // drain grates along the kerb
  const grate = new THREE.MeshStandardMaterial({ color: 0x101112, roughness: 0.4, metalness: 0.9 });
  for (const [x, z] of [[-20, -4.25], [6, -4.25], [-5.2, 4.25], [28, 4.25]]) { const g = box(0.8, 0.02, 0.35, grate); g.position.set(x, 0.005, z); group.add(g); }

  // ---------------------------------------------------------------- the buildings
  const walls = [[66, 58, 54], [82, 66, 58], [58, 60, 66], [88, 84, 78], [52, 52, 56], [76, 56, 48]];
  let seed = 0;
  const building = (x0, x1, side, h, opts = {}) => {
    const wm = x1 - x0, depth = 10;
    const f = facade(wm, h, { wall: walls[seed % walls.length], seed: seed++, hole: opts.hole });
    const front = new THREE.MeshStandardMaterial({ map: f.map, emissive: 0xffffff, emissiveMap: f.glow, emissiveIntensity: 2.3, roughness: 0.85, alphaMap: f.alpha, alphaTest: f.alpha ? 0.5 : 0 });
    const sideMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...walls[seed % walls.length].map((v) => v / 400)), roughness: 0.9 });
    const zf = side * 13;   // the facade line
    if (opts.hole) {   // a building with a way in: the front is a single plane with the opening cut out
      const m = new THREE.Mesh(new THREE.PlaneGeometry(wm, h), front);
      m.position.set((x0 + x1) / 2, h / 2, zf); if (side > 0) m.rotation.y = Math.PI; group.add(m);
      const back = box(wm, h - opts.hole[2], depth, sideMat); back.position.set((x0 + x1) / 2, opts.hole[2] + (h - opts.hole[2]) / 2, zf + side * (depth / 2 + 0.01)); group.add(back);
    } else {
      const mats = [sideMat, sideMat, sideMat, sideMat, side < 0 ? front : sideMat, side > 0 ? front : sideMat];
      // BoxGeometry faces: +x, -x, +y, -y, +z, -z. The north row faces south (+z), the south row faces north (-z).
      const b = new THREE.Mesh(new THREE.BoxGeometry(wm, h, depth), mats);
      b.position.set((x0 + x1) / 2, h / 2, zf + side * depth / 2); group.add(b);
    }
    // a parapet and roof clutter against the sky
    const par = box(wm, 0.6, 0.3, sideMat); par.position.set((x0 + x1) / 2, h + 0.3, zf + side * 0.15); group.add(par);
    if (rnd() < 0.7) { const ac = box(1.6, 1.1, 1.2, darkSteel); ac.position.set(x0 + 2 + rnd() * (wm - 4), h + 0.55, zf + side * 3); group.add(ac); }
    if (rnd() < 0.5) { const tank = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.2, 16), darkSteel); tank.position.set(x0 + 1.5 + rnd() * (wm - 3), h + 1.1, zf + side * 5); group.add(tank); }
  };
  // north row (cafe, skywalk tower, studio) and south row (gym, car park), with the street running on past the barriers
  const north = [[-75, -58, 22], [-58, -38, 16], [-38, -24, 30, { tower: true }], [-24, -15, 13], [-15, -3, 11], [-3, 12, 15], [12, 25, 12], [25, 38, 19], [38, 55, 14], [55, 75, 24]];
  const south = [[-75, -52, 17], [-52, -38, 12], [-38, -26, 14], [-26, -18, 10], [-18, -6, 13], [-6, 11, 16], [11, 23, 9, { hole: [13.5 - 11, 19.5 - 11, 3.2] }], [23, 38, 21], [38, 60, 12], [60, 75, 26]];
  for (const [x0, x1, h, o] of north) building(x0, x1, -1, h, o || {});
  for (const [x0, x1, h, o] of south) {
    if (o && o.hole) {
      // the hole is given from the building's own left edge, as seen from the street (west is on the right for the south row)
      const wm = x1 - x0; building(x0, x1, 1, h, { hole: [wm - o.hole[1], wm - o.hole[0], o.hole[2]] });
    } else building(x0, x1, 1, h, o || {});
  }
  // far ends: dark blocks across the road, past the barriers, so the street does not end in a void
  for (const sx of [-1, 1]) {
    const f = facade(40, 30, { wall: [50, 46, 46], seed: 40 + sx });
    const face = new THREE.MeshStandardMaterial({ map: f.map, emissive: 0xffffff, emissiveMap: f.glow, emissiveIntensity: 2.3, roughness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 1 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(6, 30, 40), sx < 0 ? [face, dark, dark, dark, dark, dark] : [dark, face, dark, dark, dark, dark]);
    b.position.set(sx * 78, 15, 0); group.add(b);
  }

  // ---------------------------------------------------------------- shopfronts and doors
  const doors = [], signs = {};
  const shop = (x0, x1, side, kind, tones) => {
    const g = shopGlass(kind, x1 - x0, 3.1, tones);
    g.position.set((x0 + x1) / 2, 1.85, side * 12.95); if (side > 0) g.rotation.y = Math.PI; group.add(g);
    const sill = box(x1 - x0 + 0.2, 0.3, 0.25, concrete); sill.position.set((x0 + x1) / 2, 0.15, side * 12.88); group.add(sill);
    for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 2.2))) { const mu = box(0.08, 3.2, 0.1, darkSteel); mu.position.set(x, 1.9, side * 12.9); group.add(mu); }
    return g;
  };
  const frontage = { kitchen: [-14, -4, 'cafe'], skywalk: [-30, -24, 'lift'], studio: [14, 22, 'studio'], gym: [-16.5, -7.5, 'gym'] };
  const glassOf = {};
  for (const [id, [x0, x1, kind]] of Object.entries(frontage)) glassOf[id] = shop(x0, x1, DOORS.find((d) => d.id === id).side, kind);
  for (const d of DOORS) if (d.kind === 'world') glassOf[d.id] = shop(d.x - 1.8, d.x + 1.8, d.side, 'world', d.tone);
  // other ground floors: closed shutters and a dark shop
  shop(-36, -31, -1, 'dark'); shop(-2, 3, -1, 'dark'); shop(-36, -27, 1, 'dark'); shop(-24, -19, 1, 'dark'); shop(-3, 9, 1, 'dark');
  // the cafe's awning, deep red, beaded with rain
  const awn = box(10.4, 0.08, 1.8, new THREE.MeshStandardMaterial({ color: 0x5a0c0e, roughness: 0.55 }));
  awn.position.set(-9, 3.55, -12.1); awn.rotation.x = -0.28; group.add(awn);
  const valance = box(10.4, 0.35, 0.04, new THREE.MeshStandardMaterial({ color: 0x4a080a, roughness: 0.6 })); valance.position.set(-9, 3.18, -11.25); group.add(valance);

  for (const d of DOORS) {
    const zf = d.side * 12.9;
    const open = d.id === 'carpark';   // the car park has no door: the way in is the ramp itself
    const frame = box(1.6, 2.6, 0.12, darkSteel); frame.position.set(d.x, 1.3, zf); frame.visible = !open; group.add(frame);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.35), new THREE.MeshStandardMaterial({ color: 0x0b0c0e, emissive: new THREE.Color(...d.color), emissiveIntensity: 0.12, roughness: 0.2, metalness: 0.4 }));
    panel.position.set(d.x, 1.2, zf - d.side * 0.07); if (d.side > 0) panel.rotation.y = Math.PI; panel.visible = !open; group.add(panel);
    // a strip light over the door: white when the way in is open, red when it is not yet
    const strip = new THREE.Mesh(new THREE.BoxGeometry(open ? 5.8 : 1.5, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    strip.position.set(d.x, open ? 3.28 : 2.66, zf - d.side * 0.1); group.add(strip);
    // the sign: a neon over the shop, or a light box beside the car park
    const big = d.id === 'carpark';
    const world = d.kind === 'world';
    const sg = signPlane(d.sign, d.sub, { w: big ? 1.6 : world ? 3.6 : 3.4, h: big ? 1.6 : world ? 0.9 : 1.0, color: d.color, box: big || d.id === 'skywalk' });
    sg.position.set(big ? d.x - 4 : d.x, big ? 4.3 : 4.05, zf - d.side * 0.12); if (d.side > 0) sg.rotation.y = Math.PI; group.add(sg);
    // the open/closed lamp beside the door
    signs[d.id] = sg;
    if (d.kind === 'shop') { strip.material.color.setRGB(0.5, 0.5, 0.55); continue; }   // a shop: lit, but not a way in
    doors.push({ ...d, frame, panel, strip, sign: sg, at: new THREE.Vector3(d.x, 0, d.side * 11.9), glass: glassOf[d.id] || null });
  }
  // shop light spilling onto the wet pavement (one live light per shopfront, no shadows; one for each row of worlds)
  const spills = [];
  for (const [x, side, col, k] of [[-9, -1, 0xffa060, 22], [-12, 1, 0xd8e4ff, 18], [18, -1, 0xf0f0ff, 16], [-27, -1, 0xa8c4ff, 12], [31.5, -1, 0xe8e0ff, 26], [31, 1, 0xffd0d0, 22]]) {
    const l = new THREE.PointLight(col, k, 11, 2); l.position.set(x, 2.4, side * 11.6); group.add(l); spills.push(l);
  }

  // ---------------------------------------------------------------- two gantries over the road: MYSTERY to the west, WORLDS to the east
  for (const [x, title, sub, col] of [[-33, 'MYSTERY', 'ONE NIGHT  ·  ONE THREAD', [1.0, 0.3, 0.26]], [23, 'WORLDS', 'SMALL PUSH  ·  BIG FALL', [0.92, 0.94, 1.0]]]) {
    for (const z of [-5.0, 5.0]) { const post = box(0.22, 6.6, 0.22, darkSteel); post.position.set(x, 3.3, z); group.add(post); solid('gantry', x, 1.5, z, 0.15, 1.5, 0.15); }
    const beam = box(0.3, 0.3, 10.2, darkSteel); beam.position.set(x, 6.6, 0); group.add(beam);
    for (const ry of [Math.PI / 2, -Math.PI / 2]) {   // lit on both faces
      const s = signPlane(title, sub, { w: 6.2, h: 1.3, color: col, box: true }); s.material.color.multiplyScalar(1.6); s.position.set(x + (ry > 0 ? 0.08 : -0.08), 5.85, 0); s.rotation.y = ry; group.add(s);
    }
  }

  // ---------------------------------------------------------------- the car park ramp
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.75 });
  const ramp = new THREE.Mesh(new THREE.PlaneGeometry(6, 13), rampMat);
  const slope = Math.atan2(2.2, 13);
  ramp.rotation.x = -Math.PI / 2 + slope; ramp.position.set(16.5, -1.1, 15); group.add(ramp);
  // yellow hatching down the ramp
  const hatch = new THREE.MeshStandardMaterial({ color: 0x8a6d1a, roughness: 0.7 });
  for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.18), hatch); s.rotation.x = -Math.PI / 2 + slope; s.position.set(16.5, -0.25 - i * 0.36, 9.6 + i * 2.1); group.add(s); }
  for (const sx of [13.5, 19.5]) {   // the cut walls either side, and a rail along the top
    const w = new THREE.Mesh(new THREE.PlaneGeometry(13, 3), concrete); w.rotation.y = sx < 16.5 ? Math.PI / 2 : -Math.PI / 2; w.position.set(sx, -1.4, 15); group.add(w);
    const rail = box(0.06, 0.06, 4.6, steel); rail.position.set(sx, 1.0, 10.8); group.add(rail);
    for (let z = 8.6; z <= 13; z += 1.1) { const post = box(0.06, 1.0, 0.06, steel); post.position.set(sx, 0.5, z); group.add(post); }
    solid('ramp_side', sx, 0.6, 10.8, 0.1, 0.6, 2.3);
  }
  // inside the car park: dark, with an amber beacon over the barrier and a parked car
  const inside = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 14), new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.9, side: THREE.BackSide }));
  inside.position.set(16.5, 0.8, 20.2); group.add(inside);
  // bollards and a chain across the top of the ramp: people stop here, a trolley would roll on through
  for (let x = 14; x <= 19.01; x += 1.25) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.8, 12), new THREE.MeshStandardMaterial({ color: 0xb02020, roughness: 0.5 })); b.position.set(x, 0.4, 8.5); group.add(b); }
  solid('ramp_top', 16.5, 0.6, 8.5, 3.0, 0.6, 0.12);
  // the barrier at the foot of the ramp: a post and a striped arm on a pivot
  const stripe = (() => { const [c, g] = canvas(256, 16); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f2f2f2' : '#c01818'; g.fillRect(i * 32, 0, 32, 16); } return texOf(c); })();
  const bpost = box(0.35, 1.1, 0.35, new THREE.MeshStandardMaterial({ color: 0xd0a020, roughness: 0.5 })); bpost.position.set(14.2, -1.2 + 0.55, 15.6); group.add(bpost);
  const pivot = new THREE.Group(); pivot.position.set(14.2, -0.2, 15.6); group.add(pivot);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.1, 0.08), new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.4, emissive: 0x330000 }));
  arm.position.set(2.3, 0, 0); pivot.add(arm);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 8), new THREE.MeshBasicMaterial({ color: 0x442200 }));
  beacon.position.set(14.2, -1.2 + 1.25, 15.6); group.add(beacon);
  const beaconLight = new THREE.PointLight(0xff9a30, 0, 9, 2); beaconLight.position.copy(beacon.position).add(new THREE.Vector3(0.4, 0.2, -0.6)); group.add(beaconLight);

  // ---------------------------------------------------------------- city light: billboards up the facades, shop light on the pavement
  for (const [x, y, side, t, sub, col, w, h] of [
    [-20, 8.6, -1, 'NIGHT BUS', 'EVERY 12 MINUTES', [0.95, 0.95, 1.0], 5.5, 2.2],
    [6, 9.5, -1, 'HOTEL ORION', 'ROOMS  ·  ROOFTOP BAR', [1.0, 0.75, 0.45], 6, 2.0],
    [-33.5, 9, 1, 'KESARI CHAI', 'OPEN ALL NIGHT', [1.0, 0.5, 0.3], 5, 2.0],
    [2, 10.5, 1, 'METRO', 'LINE 2  ·  200 M', [0.6, 0.8, 1.0], 4, 1.6],
  ]) {
    const bb = signPlane(t, sub, { w, h, color: col, box: true }); bb.material.color.multiplyScalar(1.5);
    bb.position.set(x, y, side * 12.85); if (side > 0) bb.rotation.y = Math.PI; group.add(bb);
  }
  for (const [x, side, col] of [[-9, -1, 0xff9a50], [-12, 1, 0xdfe8ff], [18, -1, 0xeeeeff], [-27, -1, 0xa8c4ff], [31.5, -1, 0xe8e0ff], [31, 1, 0xffc0b8], [16.5, 1, 0xffb060]]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshBasicMaterial({ map: poolTex(), color: col, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    pl.rotation.x = -Math.PI / 2; pl.position.set(x, 0.034, side * 10.8); group.add(pl);
  }
  // traffic lights at the crossing, cycling
  const signals = [];
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 10), darkSteel); pole.position.set(-8 - side * 2, 1.6, side * 4.9); group.add(pole);
    const head = box(0.32, 0.9, 0.28, darkSteel); head.position.set(-8 - side * 2, 3.4, side * 4.9); group.add(head);
    const lens = ['#ff2a1a', '#ffb020', '#30ff70'].map((c, i) => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: 0x111111 })); m.position.set(-8 - side * 2 + side * 0.17, 3.68 - i * 0.28, side * 4.9); m.rotation.y = side * Math.PI / 2; m.userData.on = new THREE.Color(c).multiplyScalar(3); group.add(m); return m; });
    signals.push(lens);
    solid('signal', -8 - side * 2, 1.5, side * 4.9, 0.12, 1.5, 0.12);
  }

  // ---------------------------------------------------------------- the skywalk overhead
  const bridge = new THREE.Group(); group.add(bridge);
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb6c8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, envMapIntensity: 1.6, depthWrite: false });
  for (const [w, h, d, x, y, z, m] of [
    [3.6, 0.35, 30, -27, 7.2, 0, darkSteel], [3.6, 0.2, 30, -27, 9.9, 0, darkSteel],
    [0.12, 2.6, 30, -28.8, 8.6, 0, glass], [0.12, 2.6, 30, -25.2, 8.6, 0, glass],
  ]) { const b = box(w, h, d, m); b.position.set(x, y, z); bridge.add(b); }
  for (let z = -13; z <= 13; z += 2.6) for (const x of [-28.8, -25.2]) { const f = box(0.1, 2.6, 0.1, darkSteel); f.position.set(x, 8.6, z); bridge.add(f); }
  const lightStrip = box(0.12, 0.04, 30, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.8, 2.2) })); lightStrip.position.set(-27, 9.75, 0); bridge.add(lightStrip);
  const underGlow = new THREE.PointLight(0xa8c8ff, 6, 10, 2); underGlow.position.set(-27, 6.6, 0); bridge.add(underGlow);
  // the hairline crack, a pale thread across one pane, if you look up
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.02), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.6, 1.8) })); crack.position.set(-25.12, 8.3, 0.8); crack.rotation.set(0, Math.PI / 2, 0.35); bridge.add(crack);

  // ---------------------------------------------------------------- street furniture
  // street lamps: three a side, staggered. lit: those on at the start; the rest wait for the junction box
  const lampSpots = [[-18, -1, true], [8, -1, false], [28, -1, true], [-30, 1, true], [-2, 1, true], [24, 1, false]];
  const lamps = [];
  // fluorescent tubes down the car park ramp, one of them failing
  const tubes = [];
  for (let i = 0; i < 3; i++) { const t = box(1.2, 0.05, 0.12, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.4, 2.3) })); t.position.set(16.5, 3.0 - i * 0.7, 13.6 + i * 2.6); group.add(t); tubes.push(t); }
  const carLight = new THREE.PointLight(0xd8f0e8, 9, 12, 1.6); carLight.position.set(16.5, 1.6, 15); group.add(carLight);
  const lampModel = prop('street_lamp_01', { height: 6.2 });
  for (const [x, side, lit] of lampSpots) {
    const m = lampModel.clone(true);
    m.position.set(x, 0, side * 4.95);
    m.rotation.y = side < 0 ? 0 : Math.PI;
    group.add(m);
    const light = new THREE.PointLight(0xffc68c, lit ? 55 : 0, 18, 1.6);
    light.position.set(x, 5.6, side * 4.7);
    group.add(light);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: lit ? new THREE.Color(3, 2.2, 1.4) : new THREE.Color(0.05, 0.05, 0.05) }));
    head.position.set(x, 5.72, side * 4.95); group.add(head);
    solid('lamp', x, 1.5, side * 4.95, 0.14, 1.5, 0.14);
    // the pool of light it throws on the wet ground: a soft additive disc, far cheaper than a second live light
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshBasicMaterial({ map: poolTex(), color: 0xffb070, transparent: true, opacity: lit ? 0.55 : 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.035, side * 3.6); group.add(pool);
    lamps.push({ x, side, lit, light, head, pool, model: m, pos: new THREE.Vector3(x, 5.7, side * 4.95) });
  }
  // the bus shelter on the south side, with a lit advert and a bench
  const shelter = new THREE.Group(); shelter.position.set(-22.5, 0, 10.8); group.add(shelter);
  const roof = box(4.2, 0.08, 1.6, darkSteel); roof.position.set(0, 2.5, 0); shelter.add(roof);
  const backGlass = box(4.0, 2.1, 0.03, glass); backGlass.position.set(0, 1.35, 0.75); shelter.add(backGlass);
  for (const x of [-2, 2]) { const post = box(0.08, 2.5, 0.08, darkSteel); post.position.set(x, 1.25, 0.7); shelter.add(post); }
  const ad = signPlane('BY A THREAD', 'EVERY BIG THING STARTS SMALL', { w: 1.2, h: 1.8, color: [0.95, 0.95, 1.0], box: true });
  ad.position.set(2.05, 1.3, 0); ad.rotation.y = -Math.PI / 2; shelter.add(ad);
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 0.6 });
  const seat = box(2.6, 0.06, 0.42, benchMat); seat.position.set(0, 0.46, 0.4); shelter.add(seat);
  solid('shelter', -22.5, 1.2, 11.55, 2.1, 1.2, 0.1); solid('bench', -22.5, 0.25, 11.2, 1.3, 0.25, 0.25);
  // planters and bins
  // planters: a concrete trough with a clipped shrub (built here: the plant model is 40k triangles a time)
  const trough = new THREE.BoxGeometry(0.8, 0.55, 0.8), shrub = new THREE.IcosahedronGeometry(0.45, 1);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x1d2a18, roughness: 0.9, flatShading: true });
  for (const [x, z] of [[-4.5, -11.8], [-13.5, -11.8], [13, -11.8], [23, -11.8], [-17, 11.8], [-7, 11.8]]) {
    const t = new THREE.Mesh(trough, concrete); t.position.set(x, 0.275, z); group.add(t);
    const b = new THREE.Mesh(shrub, leaf); b.position.set(x, 0.85, z); b.scale.set(1, 0.8, 1); b.rotation.y = x; group.add(b);
    solid('planter', x, 0.5, z, 0.42, 0.5, 0.42);
  }
  // concrete barriers closing the street at both ends, with a ROAD CLOSED board
  for (const sx of [-1, 1]) {
    // a row of jersey barriers: one extruded profile, drawn as instances
    const prof = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.12, 0.3], [0.09, 0.82], [-0.09, 0.82], [-0.12, 0.3], [-0.3, 0.08]].map(([x, y]) => new THREE.Vector2(x, y)));
    const jg = new THREE.ExtrudeGeometry(prof, { depth: 1.95, bevelEnabled: false }); jg.translate(0, 0, -0.975);
    const jm = new THREE.InstancedMesh(jg, new THREE.MeshStandardMaterial({ color: 0x8a8884, roughness: 0.85 }), 11);
    for (let i = 0; i < 11; i++) jm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(sx * 37.2, 0, -11 + i * 2.2));
    group.add(jm);
    const board = signPlane('ROAD CLOSED', 'NIGHT WORKS', { w: 2.4, h: 1.0, color: [1.0, 0.5, 0.2], box: true }); board.position.set(sx * 36.9, 1.6, 0); board.rotation.y = -sx * Math.PI / 2; group.add(board);
  }
  // aircon units over the gym, dripping
  for (const x of [-15, -9]) { const ac = prop('exterior_aircon_unit', { width: 0.9 }); ac.position.set(x, 5.6, 12.6); ac.rotation.y = Math.PI; group.add(ac); }
  // a covered car parked on the south side
  const parked = prop('covered_car', { longest: 4.4 }); parked.position.set(30, 0, 3.0); parked.rotation.y = Math.PI / 2; group.add(parked); solid('car', 30, 0.7, 3.0, 2.2, 0.7, 0.95);

  // ---------------------------------------------------------------- the sky: no stars in a city, a low orange-grey cloud glow
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 v; void main(){ float h = clamp(v.y, 0.0, 1.0); vec3 low = vec3(0.20, 0.13, 0.09); vec3 high = vec3(0.02, 0.025, 0.04); gl_FragColor = vec4(mix(low, high, pow(h, 0.45)), 1.0); }',
  }));
  group.add(sky);

  // ---------------------------------------------------------------- loose things people knock about (Jolt bodies, see play.js)
  const props = {};
  const put = (key, name, opt, x, z, ry = 0) => { const o = prop(name, opt); o.position.set(x, 0.02, z); o.rotation.y = ry; group.add(o); props[key] = o; return o; };
  put('crate', 'plastic_crate_01', { width: 0.55 }, 7.5, 11.4, 0.3);
  put('carton', 'cardboard_box_01', { width: 0.5 }, 22, 11.5, 0.6);
  put('trash', 'metal_trash_can', { height: 0.95 }, -2.2, -11.9);
  put('stool', 'Barrel_01', { height: 0.9 }, 36.5, -7.5);

  return {
    group, env, colliders, props, doors, signs, signals, lamps, spills, ramp: { pivot, arm, beacon, beaconLight, slope }, bridge,
    data: { size: [W, H, D], colliders, spots: { start_a: [-31, 0, 8.5], start_b: [-31.8, 0, 9.6] } },
    lampModel, models: { van: () => prop('delivery_van', { longest: 5.2 }), trolley: () => prop('shopping_trolley', { height: 1.0 }), junction: () => prop('utility_box_01', { height: 1.4 }), power: () => prop('power_box_01', { height: 0.8 }), box: () => prop('cardboard_box_01', { width: 0.55 }) },
  };
}
