// Whisper: a night square full of strangers. You get one word, to one person. Everyone who hears it turns and passes
// it on to whoever is close enough, and the word spreads like a ripple. Pick the right stranger at the right moment and
// one whisper reaches the whole square. /whisper.html (?level=1..3). Test hooks: window.__whisper.
// Everyone walks on a fixed path (sums of slow waves), so the spread can be worked out ahead: that is what the hint uses.
import * as THREE from 'three';
import { makeStage, makeSparks, makeWords, dot, home, payOnce, sound, coins, q } from './kit.js';

const stage = makeStage({ bg: 0x07070a, fog: 0.02, fov: 40, look: { exposure: 1.0, env: 0.3, bloom: 0.6, bloomThreshold: 0.95 } });
const { scene, camera } = stage;
const words = makeWords();
const sparks = makeSparks(scene, 700);
coins.pill(); coins.show(true);

// ---------------------------------------------------------------- the levels
const LEVELS = [
  { name: 'Night 1', title: 'A quiet square', say: 'Click one stranger to tell them. Whoever hears it tells everyone within arm’s reach. Reach most of the square.', n: 44, R: 3.2, need: 0.8, layout: 'even', phones: 0 },
  { name: 'Night 2', title: 'Headphones', say: 'Some people have headphones in. They hear you, but they pass nothing on. Find a way round them.', n: 70, R: 3.2, need: 0.8, layout: 'even', phones: 14 },
  { name: 'Night 3', title: 'Three crowds', say: 'Three crowds, and a few people walking between them. The word only crosses when someone is passing.', n: 84, R: 3.4, need: 0.85, layout: 'clusters', phones: 6 },
];
const W = 26, H = 17;   // the square

// ---------------------------------------------------------------- the square
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
{
  const tiles = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1c1d21'; g.fillRect(0, 0, w, h);
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 26 + Math.random() * 10; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); }
    for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  tiles.repeat.set(10, 7);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 14, H + 12), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.35, metalness: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // a kerb of silver round the square, and the dark street beyond
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0x8e9199, roughness: 0.3, metalness: 0.9 });
  for (const [w, d, x, z] of [[W + 2, 0.25, 0, -H / 2 - 1], [W + 2, 0.25, 0, H / 2 + 1], [0.25, H + 2, -W / 2 - 1, 0], [0.25, H + 2, W / 2 + 1, 0]]) { const k = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), kerbMat); k.position.set(x, 0.06, z); scene.add(k); }
  // the fountain in the middle: a basin and a column, nobody walks through it
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.9, 0.5, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x9a9da5, roughness: 0.25, metalness: 0.85, side: THREE.DoubleSide }));
  basin.position.y = 0.25; basin.castShadow = true; scene.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.8, 48), new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 0.05, metalness: 1 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.4; scene.add(water);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 2.4, 20), new THREE.MeshStandardMaterial({ color: 0xa9adb6, roughness: 0.2, metalness: 1 })); col.position.y = 1.2; col.castShadow = true; scene.add(col);
  // lamp posts: tall, silver, each with a warm head; the light pools are real lights (fixed count, set once)
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.4, metalness: 0.8 });
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.1, 1.7), toneMapped: false });
  for (const [x, z] of [[-11, -7], [11, -7], [-11, 7], [11, 7]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 10), postMat); p.position.set(x, 2.1, z); p.castShadow = true; scene.add(p);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10), headMat); h.position.set(x, 4.3, z); scene.add(h);
    const l = new THREE.PointLight(0xffd6a8, 26, 14, 1.8); l.position.set(x, 4.1, z); scene.add(l);
  }
}
scene.add(new THREE.HemisphereLight(0x8090b0, 0x0a0a0c, 0.5));
const moon = new THREE.DirectionalLight(0xc8d4ff, 1.1); moon.position.set(-8, 16, 10); moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -18, right: 18, top: 14, bottom: -14, near: 1, far: 50 }); scene.add(moon);

// ---------------------------------------------------------------- the people: one instanced body, one head, one floor glow
const MAX = 96;
const bodyMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.72, 4, 10), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 }), MAX);
const headMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 }), MAX);
const glowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: dot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), MAX);
const phoneMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(0.15, 0.03, 6, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd0d3da, roughness: 0.2, metalness: 1 }), MAX);
for (const m of [bodyMesh, headMesh]) { m.castShadow = true; scene.add(m); }
scene.add(glowMesh, phoneMesh);
// the ripples: thin rings racing out from each person who passes it on
const RINGS = 60, rings = [];
for (let i = 0; i < RINGS; i++) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.35, 0.25), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.05; m.visible = false; scene.add(m); rings.push(m);
}
// the hint: a soft silver pulse under the best person to tell (after two tries that fall short)
const hintRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2.2), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
hintRing.rotation.x = -Math.PI / 2; hintRing.position.y = 0.06; scene.add(hintRing);
// the hover ring: who you would tell if you clicked now
const hover = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.42, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.8), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
hover.rotation.x = -Math.PI / 2; hover.position.y = 0.06; scene.add(hover);

// a small seeded random, so a night is the same every time you retry it
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
let people = [], cfg = null;
function makePeople(li) {
  cfg = LEVELS[li];
  const r = rng(1000 + li * 77), list = [];
  const avoid = (x, z) => Math.hypot(x, z) < 2.6;
  const centers = [[-8, -3], [7.5, -4.5], [0, 5.5]];
  for (let i = 0; i < cfg.n; i++) {
    let hx, hz, walker = false;
    if (cfg.layout === 'clusters') {
      if (i < 9) { walker = true; hx = 0; hz = 0; }
      else { const c = centers[i % 3]; do { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 3.0; hx = c[0] + Math.cos(a) * d; hz = c[1] + Math.sin(a) * d; } while (avoid(hx, hz)); }
    } else { do { hx = (r() - 0.5) * (W - 3); hz = (r() - 0.5) * (H - 3); } while (avoid(hx, hz)); }
    const p = { i, hx, hz, a1: 0.5 + r() * 1.2, a2: 0.3 + r() * 0.8, w1: 0.12 + r() * 0.2, w2: 0.2 + r() * 0.25, f1: r() * 6.3, f2: r() * 6.3, f3: r() * 6.3, phone: false, walker, x: 0, z: 0, face: 0, heard: -1, sent: false, tint: 0.55 + r() * 0.35, h: 0.92 + r() * 0.16 };
    if (walker) { const a = centers[i % 3], b = centers[(i + 1) % 3]; p.ax = a[0]; p.az = a[1]; p.bx = b[0]; p.bz = b[1]; p.w1 = 0.05 + r() * 0.05; }
    list.push(p);
  }
  // headphones: spread through the crowd, never the walkers
  const pool = list.filter((p) => !p.walker);
  for (let k = 0; k < cfg.phones; k++) pool.splice(Math.floor(r() * pool.length), 1)[0].phone = true;
  people = list;
  bodyMesh.count = headMesh.count = glowMesh.count = phoneMesh.count = list.length;
}
// where someone is at time t
function placeAt(p, t, out = p) {
  let x, z;
  if (p.walker) {
    const s = (Math.sin(t * p.w1 * 6.283 + p.f1) + 1) / 2;   // back and forth between two crowds
    x = p.ax + (p.bx - p.ax) * s + Math.sin(t * 0.7 + p.f2) * 0.4; z = p.az + (p.bz - p.az) * s + Math.cos(t * 0.6 + p.f3) * 0.4;
  } else {
    x = p.hx + p.a1 * Math.sin(t * p.w1 + p.f1) + p.a2 * Math.sin(t * p.w2 * 1.7 + p.f2);
    z = p.hz + p.a1 * Math.cos(t * p.w1 * 0.9 + p.f3) + p.a2 * Math.sin(t * p.w2 + p.f1);
  }
  const d = Math.hypot(x, z); if (d < 2.4) { x *= 2.4 / d; z *= 2.4 / d; }
  x = Math.max(-W / 2, Math.min(W / 2, x)); z = Math.max(-H / 2, Math.min(H / 2, z));
  out.x = x; out.z = z; return out;
}

// ---------------------------------------------------------------- the spread
const DELAY = 0.28, GROW = 0.6;   // seconds before a hearer passes it on; seconds for the ripple to reach its full size
// Run the spread from person `start` told at time t0. Returns the time each person heard it (or -1).
function simulate(start, t0, dtS = 1 / 30) {
  const heard = new Float64Array(people.length).fill(-1); heard[start] = t0;
  const tmp = {}; const R = cfg.R;
  let t = t0, active = [start], emits = [];
  for (let k = 0; k < 900 && (active.length || emits.length); k++) {
    t += dtS;
    for (let j = active.length - 1; j >= 0; j--) { const i = active[j]; if (t >= heard[i] + DELAY) { if (!people[i].phone) { placeAt(people[i], heard[i] + DELAY, tmp); emits.push({ x: tmp.x, z: tmp.z, t: heard[i] + DELAY }); } active.splice(j, 1); } }
    for (let e = emits.length - 1; e >= 0; e--) {
      const em = emits[e], age = t - em.t, rad = R * Math.min(1, age / GROW);
      for (let i = 0; i < people.length; i++) { if (heard[i] >= 0) continue; placeAt(people[i], t, tmp); if (Math.hypot(tmp.x - em.x, tmp.z - em.z) < rad) { heard[i] = t; active.push(i); } }
      if (age > GROW + 0.05) emits.splice(e, 1);
    }
  }
  return heard;
}
const count = (heard) => { let n = 0; for (const h of heard) if (h >= 0) n++; return n; };
function bestStart(t0) { let best = 0, bn = -1; for (let i = 0; i < people.length; i++) { const n = count(simulate(i, t0)); if (n > bn) { bn = n; best = i; } } return { i: best, n: bn }; }

// ---------------------------------------------------------------- play
const state = { li: Math.max(0, Math.min(LEVELS.length - 1, (+q.get('level') || 1) - 1)), phase: 'card', t: 0, heard: null, told: -1, tries: 0, need: 0, live: [], hint: null, endAt: 0, got: 0 };
function load(li) {
  state.li = li; makePeople(li); state.tries = 0; state.hint = null;
  state.need = Math.ceil(cfg.n * cfg.need);
  reset();
  state.phase = 'card';
  words.card(`Whisper · ${cfg.name}`, cfg.title, cfg.say, 'Press Enter or click to start.');
  words.keys('Click one person to tell them. R starts the night again. M goes back to the games.');
}
function reset() {
  for (const p of people) { p.heard = -1; p.sent = false; p.flash = 0; }
  state.told = -1; state.live = []; state.got = 0; state.endAt = 0;
  for (const m of rings) { m.visible = false; }
  status();
  if (state.phase !== 'card') state.phase = 'aim';
}
function status() { words.status(`${cfg.name}   ·   ${state.got} of ${cfg.n} heard   ·   ${state.need} needed`); }
function tell(i) {
  if (state.phase !== 'aim') return;
  state.phase = 'spread'; state.told = i; hear(people[i]);
  hintRing.material.opacity = 0;
}
function hear(p) {
  p.heard = state.t; p.flash = 1; state.got++; status();
  sound.play('early', 0.35 + Math.random() * 0.2);
  sparks.burst({ x: p.x, y: 1.9 * p.h, z: p.z }, { n: 6, speed: 1.2, color: [2.6, 0.5, 0.35], life: 0.6, gravity: -1, drag: 2 });
}
let ringNext = 0;
function emit(p) {
  const m = rings[ringNext]; ringNext = (ringNext + 1) % RINGS;
  m.visible = true; m.position.set(p.x, 0.05, p.z); m.scale.setScalar(0.01); m.material.opacity = 1;
  state.live.push({ x: p.x, z: p.z, t: state.t, m });
}
function finish() {
  const ok = state.got >= state.need;
  state.phase = 'over';
  if (ok) {
    const paid = payOnce(`whisper.n${state.li + 1}`, 20, `${cfg.name}`);
    const last = state.li + 1 >= LEVELS.length;
    stage.shake(0.25); sound.play('bang', 0.5);
    for (const p of people) if (p.heard >= 0) sparks.burst({ x: p.x, y: 1.9 * p.h, z: p.z }, { n: 3, speed: 2.5, color: [2.4, 2.4, 2.6], up: 1, life: 1.2, gravity: 2 });
    words.card(`Whisper · ${cfg.name}`, state.got === cfg.n ? 'Every single one.' : `${state.got} of ${cfg.n} heard it.`, `One word to one stranger, and the whole square knew within seconds.${paid ? ' 20 coins.' : ''}`, last ? 'Enter goes back to the games.' : 'Enter starts the next night.');
  } else {
    state.tries++;
    let hint = state.tries >= 2 ? ' A silver ring now marks a good person to start with; it moves as they all walk.' : ' Start in the thick of the crowd, and watch for people passing between groups.';
    if (cfg.phones && state.tries === 1) hint = ' Headphones (the silver bands) stop the word. Start away from them.';
    words.tip(`${state.got} of ${cfg.n} heard it. ${state.need} needed.${hint}`, 6);
    setTimeout(() => { if (state.phase === 'over') reset(); }, 2200);
  }
}

// ---------------------------------------------------------------- input
const mouse = new THREE.Vector2(-9, -9), ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
function nearest() { ray.setFromCamera(mouse, camera); if (!ray.ray.intersectPlane(ground, hit)) return -1; let best = -1, bd = 0.9; for (const p of people) { const d = Math.hypot(p.x - hit.x, p.z - hit.z); if (d < bd) { bd = d; best = p.i; } } return best; }
addEventListener('pointermove', (e) => mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
addEventListener('pointerdown', (e) => {
  sound.unlock(); if (e.button !== 0) return;
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (words.cardOpen) { cardGo(); return; }
  const i = nearest(); if (i >= 0) tell(i);
});
addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.code === 'KeyM' || e.code === 'Escape') { home('whisper', state.phase === 'over' && state.li + 1 >= LEVELS.length); return; }
  if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (words.cardOpen) cardGo(); return; }
  if (e.code === 'KeyR' && state.phase !== 'card') { state.phase = 'aim'; reset(); }
});
function cardGo() {
  words.hideCard();
  if (state.phase === 'card') { state.phase = 'aim'; words.tip(cfg.say, 6); return; }
  if (state.phase === 'over' && state.got >= state.need) { if (state.li + 1 < LEVELS.length) load(state.li + 1); else home('whisper', true); }
}

// ---------------------------------------------------------------- the loop
const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), col = new THREE.Color(), yAx = new THREE.Vector3(0, 1, 0), flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const prev = {};
stage.run((dt, t, real) => {
  if (!cfg) return;
  state.t += dt;
  const T = state.t;
  // everyone walks
  for (const p of people) {
    prev.x = p.x; prev.z = p.z; placeAt(p, T);
    const vx = p.x - prev.x, vz = p.z - prev.z;
    if (vx * vx + vz * vz > 1e-7) { const want = Math.atan2(vx, vz); let d = want - p.face; d = Math.atan2(Math.sin(d), Math.cos(d)); p.face += d * Math.min(1, dt * 6); }
  }
  // the spread, live: the same rules as simulate()
  if (state.phase === 'spread') {
    for (const p of people) if (p.heard >= 0 && !p.sent && T >= p.heard + DELAY) { p.sent = true; if (!p.phone) emit(p); }
    for (let k = state.live.length - 1; k >= 0; k--) {
      const L = state.live[k], age = T - L.t, rad = cfg.R * Math.min(1, age / GROW);
      for (const p of people) if (p.heard < 0 && Math.hypot(p.x - L.x, p.z - L.z) < rad) hear(p);
      L.m.scale.setScalar(Math.max(0.01, rad)); L.m.material.opacity = Math.max(0, 1 - age / (GROW + 0.25));
      if (age > GROW + 0.25) { L.m.visible = false; state.live.splice(k, 1); }
    }
    if (!state.live.length && people.every((p) => p.heard < 0 || p.sent)) { if (!state.endAt) state.endAt = T + 0.5; else if (T > state.endAt) finish(); }
  }
  // draw the people
  people.forEach((p, i) => {
    p.flash = Math.max(0, (p.flash || 0) - dt * 1.6);
    const heard = p.heard >= 0, bob = Math.abs(Math.sin(T * 5 + p.f1)) * 0.03;
    qt.setFromAxisAngle(yAx, p.face);
    m4.compose(ps.set(p.x, 0.53 * p.h + bob, p.z), qt, sc.set(1, p.h, 1)); bodyMesh.setMatrixAt(i, m4);
    m4.compose(ps.set(p.x, 1.26 * p.h + bob, p.z), qt, sc.set(1, 1, 1)); headMesh.setMatrixAt(i, m4);
    m4.compose(ps.set(p.x, 1.28 * p.h + bob, p.z), qt, sc.setScalar(p.phone ? 1.1 : 0.0001)); phoneMesh.setMatrixAt(i, m4);
    const v = p.tint * 0.5;
    if (heard) col.setRGB(0.55 + p.flash * 0.6, 0.1, 0.08); else if (p.phone) col.setRGB(0.12, 0.12, 0.14); else col.setRGB(v, v, v * 1.05);
    bodyMesh.setColorAt(i, col);
    headMesh.setColorAt(i, heard ? col.setRGB(0.7, 0.15, 0.12) : col.setRGB(0.62 * p.tint + 0.2, 0.6 * p.tint + 0.2, 0.6 * p.tint + 0.22));
    const g = heard ? 1.1 + p.flash * 1.2 : 0.9;
    m4.compose(ps.set(p.x, 0.04, p.z), flat, sc.set(g, g, 1)); glowMesh.setMatrixAt(i, m4);
    glowMesh.setColorAt(i, heard ? col.setRGB(1.6 + p.flash * 2, 0.22, 0.16) : col.setRGB(0.05, 0.05, 0.06));
  });
  for (const m of [bodyMesh, headMesh, glowMesh, phoneMesh]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  // hover and hint
  const hv = state.phase === 'aim' && !words.cardOpen ? nearest() : -1;
  hover.visible = hv >= 0; if (hv >= 0) hover.position.set(people[hv].x, 0.06, people[hv].z);
  if (state.phase === 'aim' && state.tries >= 2) {
    // look ahead half a second: the best person to tell if you click soon
    if (!state.hint || T > state.hint.at) state.hint = { ...bestStart(T + 0.5), at: T + 0.5 };
    const p = people[state.hint.i]; hintRing.position.set(p.x, 0.06, p.z); hintRing.material.opacity = 0.55 + Math.sin(T * 6) * 0.35;
  } else hintRing.material.opacity = 0;
  sparks.update(dt);
  // the camera: high over the square, drifting slowly round it
  const a = Math.sin(T * 0.05) * 0.18;
  camera.position.set(Math.sin(a) * 25, 23, Math.cos(a) * 21.5); camera.lookAt(0, 0, 1.2);
});

load(state.li);
window.__whisper = { LEVELS, state, people: () => people, simulate, bestStart, tell, load, reset, stage, count };
