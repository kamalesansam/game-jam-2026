// Ragdoll lab: one steel ball on a ramp. Choose how high it starts, let it go, and it runs down a chute onto the short
// arm of a seesaw; the long arm throws a floppy test dummy across the lab. Land the dummy in the foam. Three tests.
// The small push decides everything. /lab.html (?from=city, ?test=1..3). Test hooks: window.__lab.
import * as THREE from 'three';
import { makeStage, makeSparks, makeShocks, makeWords, dot, home, payOnce, sound, coins, q } from './kit.js';
import { makeWorld, placeBall, release, step, verdict, plankEnds } from './rag.js';
import { LEVELS } from './lab-levels.js';

const stage = makeStage({ bg: 0x0a0a0c, fog: 0.018, fov: 36, look: { exposure: 1.05, env: 0.45, bloom: 0.35, bloomThreshold: 1.0, vignette: 0.45 } });
const { scene, camera } = stage;
const words = makeWords();
const sparks = makeSparks(scene, 900);
const shocks = makeShocks(scene, 6);
coins.pill(); coins.show(true);
const BALLZ = -0.55, DZ = 0.15;   // the ball runs in a plane behind the dummy's; the plank is wide enough for both

// ---------------------------------------------------------------- the room (built once, the same for every test)
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); return t;
}
const steel = new THREE.MeshStandardMaterial({ color: 0xa9adb6, roughness: 0.28, metalness: 1 });
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.4, metalness: 0.8 });
const red = new THREE.MeshStandardMaterial({ color: 0xa3150f, roughness: 0.45, metalness: 0.2 });
{
  // floor: dark sealed concrete with a measuring line every metre
  const floorTex = canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#141518'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(220,220,228,0.5)'; g.lineWidth = 3;
    for (let m = 0; m <= 16; m++) { const x = m * 64; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, m % 5 === 0 ? 70 : 36); g.stroke(); }
  });
  floorTex.repeat.set(1, 1); floorTex.offset.set(0, 0);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(48, 12), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.25 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(8, 0, 2); floor.receiveShadow = true;
  floorTex.repeat.set(48 / 16, 1); scene.add(floor);
  // back wall: charcoal panels on a silver grid, a red line at shoulder height
  const wallTex = canvasTex(2048, 512, (g, w, h) => {
    g.fillStyle = '#1b1c20'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(190,194,204,0.22)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = '#b0170f'; g.fillRect(0, h * 0.58, w, 10);
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(64, 16), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.7, metalness: 0.1 }));
  wallTex.repeat.set(1, 1); wall.position.set(-8 + 32, 4, -2.6); wall.receiveShadow = true;
  // the texture spans 32 m: stretch the plane to match (64 px a metre)
  wall.geometry = new THREE.PlaneGeometry(32, 8); wall.position.set(-8 + 16, 2.5 + 0.0, -2.6); scene.add(wall);
  const wall2 = wall.clone(); wall2.position.x += 32; scene.add(wall2);
  // ceiling light bars
  const barMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.4), toneMapped: false });
  for (let x = -6; x <= 24; x += 5) { const b = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, 0.25), barMat); b.position.set(x, 6.4, 0); scene.add(b); }
}
scene.add(new THREE.HemisphereLight(0x9aa4b8, 0x101012, 0.45));
const key = new THREE.DirectionalLight(0xf2f4ff, 2.2);
key.position.set(4, 12, 7); key.target.position.set(4, 0, 0); key.castShadow = true;
key.shadow.mapSize.set(2048, 1024); Object.assign(key.shadow.camera, { left: -12, right: 18, top: 9, bottom: -3, near: 1, far: 30 }); key.shadow.bias = -0.0004;
scene.add(key, key.target);
const rim = new THREE.SpotLight(0xff4030, 60, 30, 0.7, 0.9, 1.5); rim.position.set(-6, 5, 4); rim.target.position.set(2, 1, 0); scene.add(rim, rim.target);

// ---------------------------------------------------------------- per-test parts (rebuilt when the test changes)
let rig = null;
function clearRig() { if (rig) { scene.remove(rig.group); rig.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); } rig = null; }
function cast(m) { m.castShadow = true; m.receiveShadow = true; return m; }
function buildRig(cfg) {
  clearRig();
  const g = new THREE.Group(); scene.add(g);
  const r = { group: g };
  // the chute: two steel rails the ball rides, on posts
  const curve = new THREE.CatmullRomCurve3(cfg.chute.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  for (const dz of [-0.11, 0.11]) { const t = cast(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.028, 8, false), steel)); t.position.z = BALLZ + dz; g.add(t); }
  for (let i = 0; i < cfg.chute.length; i += 3) { const [x, y] = cfg.chute[i]; const p = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, y, 8), darkSteel)); p.position.set(x, y / 2, BALLZ - 0.14); g.add(p); }
  // the start lever: a red stop at the top of the ramp
  const [rx0, ry0, rx1, ry1] = cfg.ramp;
  r.ticks = [];
  for (let k = 0; k <= 10; k++) { const f = k / 10, x = rx0 + (rx1 - rx0) * f, y = ry0 + (ry1 - ry0) * f; const tk = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.36), k % 5 === 0 ? red : darkSteel); tk.position.set(x, y - 0.06, BALLZ); tk.rotation.z = Math.atan2(ry1 - ry0, rx1 - rx0); g.add(tk); }
  // the hint: a faint red ring on the ramp where a good start sits (shown after two misses)
  r.ghost = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.2), transparent: true, opacity: 0, toneMapped: false }));
  r.ghost.position.z = BALLZ; g.add(r.ghost);
  // the seesaw
  const sw = cfg.seesaw;
  const standGeo = new THREE.CylinderGeometry(0.02, 0.36, sw.pivot[1], 3); standGeo.rotateY(Math.PI / 6);
  const stand = cast(new THREE.Mesh(standGeo, darkSteel)); stand.position.set(sw.pivot[0], sw.pivot[1] / 2, -0.2); stand.scale.z = 2.4; g.add(stand);
  r.plank = new THREE.Group(); r.plank.position.set(sw.pivot[0], sw.pivot[1], -0.2); g.add(r.plank);
  const len = sw.left + sw.right;
  const board = cast(new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 1.25), new THREE.MeshStandardMaterial({ color: 0xc9ccd4, roughness: 0.35, metalness: 0.85 })));
  board.position.x = (sw.right - sw.left) / 2; r.plank.add(board);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.102, 1.252), red); stripe.position.x = -sw.left + 0.35; r.plank.add(stripe);
  const hub = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.4, 20), red)); hub.rotation.x = Math.PI / 2; r.plank.add(hub);
  // the foam pit: a low steel box full of grey and red cubes
  const pit = cfg.pit, pw = pit.x1 - pit.x0;
  for (const x of [pit.x0, pit.x1]) { const w = cast(new THREE.Mesh(new THREE.BoxGeometry(0.1, pit.top, 1.6), darkSteel)); w.position.set(x, pit.top / 2, DZ); g.add(w); }
  const back = cast(new THREE.Mesh(new THREE.BoxGeometry(pw, pit.top, 0.08), darkSteel)); back.position.set((pit.x0 + pit.x1) / 2, pit.top / 2, DZ - 0.8); g.add(back);
  const front = new THREE.Mesh(new THREE.BoxGeometry(pw, pit.top * 0.7, 0.03), new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.25 })); front.position.set((pit.x0 + pit.x1) / 2, pit.top * 0.35, DZ + 0.8); g.add(front);
  const N = Math.round(pw * 60);
  const cube = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), N);
  cube.castShadow = true; cube.receiveShadow = true;
  r.foam = [];
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const s = 0.19 + Math.random() * 0.08;
    const f = { x: pit.x0 + 0.15 + Math.random() * (pw - 0.3), y: 0.1 + Math.random() * (pit.top - 0.15), z: DZ - 0.7 + Math.random() * 1.4, vx: 0, vy: 0, vz: 0, rx: Math.random() * 3, ry: Math.random() * 3, rz: Math.random() * 3, wr: 0, s, rest: 0 };
    f.rest = f.y; r.foam.push(f);
    col.set(Math.random() < 0.22 ? 0x8f1a14 : Math.random() < 0.5 ? 0x9a9ca3 : 0x6d6f76); cube.setColorAt(i, col);
  }
  g.add(cube); r.cube = cube;
  // a target mark on the wall over the pit
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(pw, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.2), toneMapped: false })); tag.position.set((pit.x0 + pit.x1) / 2, 2.2, -2.58); g.add(tag);
  // the screen (test 2): a frosted panel with a striped top
  if (cfg.screen) {
    const [sx, sh] = cfg.screen;
    const pane = cast(new THREE.Mesh(new THREE.BoxGeometry(0.12, sh, 1.8), new THREE.MeshStandardMaterial({ color: 0xc8ccd6, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.55 }))); pane.position.set(sx + 0.06, sh / 2, DZ); g.add(pane);
    const top = cast(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 1.82), red)); top.position.set(sx + 0.06, sh, DZ); g.add(top);
  }
  // the fan (test 3): a floor grille with spinning blades and a column of moving air
  if (cfg.fan) {
    const F = cfg.fan, fw = F.x1 - F.x0;
    const base = cast(new THREE.Mesh(new THREE.BoxGeometry(fw, 0.18, 1.6), darkSteel)); base.position.set((F.x0 + F.x1) / 2, 0.09, DZ); g.add(base);
    r.blades = [];
    for (let k = 0; k < 3; k++) {
      const hubG = new THREE.Group(); hubG.position.set(F.x0 + fw * (k + 0.5) / 3, 0.19, DZ);
      for (let b = 0; b < 5; b++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.12), steel); bl.position.x = 0.22; const arm = new THREE.Group(); arm.rotation.y = b / 5 * Math.PI * 2; bl.rotation.x = 0.4; arm.add(bl); hubG.add(arm); }
      g.add(hubG); r.blades.push(hubG);
    }
  }
  return r;
}

// ---------------------------------------------------------------- the ball and the dummy
const ball = cast(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ color: 0xe4e6ec, roughness: 0.06, metalness: 1 })));
scene.add(ball);
const BONES = [['head', 'chest', 0.1], ['chest', 'pelvis', 0.16], ['chest', 'elbowL', 0.06], ['elbowL', 'handL', 0.055], ['chest', 'elbowR', 0.06], ['elbowR', 'handR', 0.055], ['pelvis', 'kneeL', 0.085], ['kneeL', 'footL', 0.07], ['pelvis', 'kneeR', 0.085], ['kneeR', 'footR', 0.07]];
const SIDE = { elbowL: 1, handL: 1, kneeL: 1, footL: 1, elbowR: -1, handR: -1, kneeR: -1, footR: -1 };
const dummyMat = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.55, metalness: 0.05 });
const jointMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.5, metalness: 0.4 });
const bones = BONES.slice(1).map(([a, b, r]) => { const m = cast(new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 6, 12), dummyMat)); scene.add(m); return { a, b, r, m }; });
const joints = ['chest', 'pelvis', 'elbowL', 'elbowR', 'kneeL', 'kneeR', 'handL', 'handR', 'footL', 'footR'].map((k) => { const m = cast(new THREE.Mesh(new THREE.SphereGeometry(k.startsWith('hand') || k.startsWith('foot') ? 0.075 : 0.07, 12, 8), jointMat)); scene.add(m); return { k, m }; });
// the head: the test dummy's black and white quarters
const headTex = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#e6e2d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.fillRect(0, 0, w / 4, h / 2); g.fillRect(w / 4, h / 2, w / 4, h / 2); g.fillRect(w / 2, 0, w / 4, h / 2); g.fillRect(w * 3 / 4, h / 2, w / 4, h / 2); });
const head = cast(new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), new THREE.MeshStandardMaterial({ map: headTex, roughness: 0.4 }))); scene.add(head);
const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10), jointMat)); scene.add(neck);
const torsoBand = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.02, 6, 24), red); scene.add(torsoBand);
const up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), vd = new THREE.Vector3();
const zOf = (k) => DZ + (SIDE[k] || 0) * 0.13;
function drawDummy(W) {
  const D = W.dummy;
  for (const b of bones) {
    const A = D[b.a], B = D[b.b];
    va.set(A.x, A.y, zOf(b.a)); vb.set(B.x, B.y, zOf(b.b));
    if (b.a === 'chest' && b.b !== 'pelvis') va.z = zOf(b.b);   // the arms hang from the shoulders, not the breastbone
    if (b.a === 'pelvis') va.z = DZ + SIDE[b.b] * 0.09;
    vd.subVectors(vb, va); const l = vd.length();
    b.m.position.addVectors(va, vb).multiplyScalar(0.5);
    b.m.quaternion.setFromUnitVectors(up, vd.normalize());
    b.m.scale.set(1, Math.max(0.05, (l + b.r) / (1 + 2 * b.r)), 1);
  }
  for (const j of joints) j.m.position.set(D[j.k].x, D[j.k].y, zOf(j.k));
  // the head sits beyond the neck, turned to face along the body
  const hx = D.head.x, hy = D.head.y; head.position.set(hx, hy, DZ);
  vd.set(hx - D.chest.x, hy - D.chest.y, 0).normalize(); head.quaternion.setFromUnitVectors(up, vd);
  neck.position.set((hx + D.chest.x) / 2, (hy + D.chest.y) / 2, DZ); neck.quaternion.copy(head.quaternion);
  torsoBand.position.set(D.chest.x * 0.6 + D.pelvis.x * 0.4, D.chest.y * 0.6 + D.pelvis.y * 0.4, DZ);
  vd.set(D.chest.x - D.pelvis.x, D.chest.y - D.pelvis.y, 0).normalize(); torsoBand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), vd);
}

// ---------------------------------------------------------------- the run
const done = (() => { try { return JSON.parse(localStorage.getItem('bat.lab.done')) || []; } catch { return []; } })();
const state = { li: Math.max(0, Math.min(LEVELS.length - 1, (+q.get('test') || 1) - 1)), phase: 'card', f: 0.3, misses: 0, W: null, cfg: null, slowed: false, endT: 0, result: null, spin: 0, hitSnd: 0 };
function load(li) {
  state.li = li; state.cfg = LEVELS[li]; state.misses = 0; state.f = 0.3;
  rig = buildRig(state.cfg);
  reset();
  state.phase = 'card';
  words.card(`Ragdoll lab · ${state.cfg.name}`, state.cfg.title, state.cfg.say, 'Press Enter or click to start.');
  words.status(`${state.cfg.name} of ${LEVELS.length}`);
  words.keys('Drag the steel ball up or down the ramp (or A and D). Space or a click on the ball lets it go. R resets. M goes back to the street.');
}
function reset() {
  state.W = makeWorld(state.cfg); placeBall(state.W, state.f);
  state.slowed = false; state.result = null; state.endT = 0;
  for (const f of rig.foam) { f.y = f.rest; f.vx = f.vy = f.vz = 0; f.wr = 0; }
  if (state.phase !== 'card') state.phase = 'aim';
}
function go() {
  if (state.phase !== 'aim') return;
  release(state.W); state.phase = 'run'; sound.play('early', 0.9);
  if (!state.tipped) { state.tipped = 1; }
}

// ---------------------------------------------------------------- input: drag the ball along the ramp
const mouse = new THREE.Vector2(), ray = new THREE.Raycaster(), ballPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -BALLZ), hit = new THREE.Vector3();
let drag = null;
function rampF(px, py) {
  const [x0, y0, x1, y1] = state.cfg.ramp, dx = x1 - x0, dy = y1 - y0;
  return Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy)));
}
function pointer(e) { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera); return ray.ray.intersectPlane(ballPlane, hit); }
addEventListener('pointerdown', (e) => {
  sound.unlock(); sound.bed('hum', true);
  if (e.button !== 0) return;
  if (words.cardOpen) { cardGo(); return; }
  if (state.phase !== 'aim' || !pointer(e)) return;
  const b = state.W.ball;
  if (Math.hypot(hit.x - b.x, hit.y - b.y) < 0.6) drag = { x: e.clientX, y: e.clientY, moved: false };
});
addEventListener('pointermove', (e) => {
  if (!drag || state.phase !== 'aim' || !pointer(e)) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
  if (drag.moved) { state.f = rampF(hit.x, hit.y); placeBall(state.W, state.f); }
});
addEventListener('pointerup', () => { if (drag && !drag.moved) go(); drag = null; });
addEventListener('keydown', (e) => {
  sound.unlock(); sound.bed('hum', true);
  if (e.code === 'KeyM' || e.code === 'Escape') { home('ragdoll', done.length >= LEVELS.length); return; }
  if (e.code === 'Enter' || (e.code === 'Space' && words.cardOpen)) { e.preventDefault(); if (words.cardOpen) cardGo(); return; }
  if (e.code === 'Space') { e.preventDefault(); go(); }
  if (e.code === 'KeyR' && (state.phase === 'run' || state.phase === 'aim')) { state.phase = 'aim'; reset(); }
  if (state.phase === 'aim' && ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) {
    const d = ['KeyD', 'ArrowRight', 'ArrowUp', 'KeyW'].includes(e.code) ? 0.02 : -0.02;
    state.f = Math.max(0, Math.min(1, state.f + d)); placeBall(state.W, state.f);
  }
});
function cardGo() {
  words.hideCard(); sound.unlock(); sound.bed('hum', true);
  if (state.phase === 'card') { state.phase = 'aim'; words.tip(state.cfg.say, 6); return; }
  if (state.phase === 'passed') { if (state.li + 1 < LEVELS.length) load(state.li + 1); else home('ragdoll', true); }
}

// ---------------------------------------------------------------- what happens when things touch
function onEvents(W) {
  for (const e of W.events) {
    if (e.type === 'stop') {
      sound.play('tray', 0.9);
      stage.shake(0.25);
      const P = W.plank, [lx, ly] = plankEnds(P);
      sparks.burst({ x: lx, y: ly, z: DZ }, { n: 26, speed: 4, color: [2.6, 2.4, 2.2], life: 0.5, gravity: 6 });
    } else if (e.type === 'hit') {
      if (e.who === 'ball' && e.kind === 'plank' && e.speed > 2) { sound.play('bang', Math.min(1, e.speed / 7)); sparks.burst({ x: e.x, y: e.y, z: BALLZ }, { n: 30, speed: 4, color: [3, 2.6, 2.2], life: 0.4, gravity: 8 }); stage.shake(0.12); }
      else if (e.who === 'ball' && e.speed > 1.5) sound.play('early', Math.min(0.8, e.speed / 6));
      else if (e.who === 'dummy' && e.speed > 2.5 && performance.now() - state.hitSnd > 120) {
        state.hitSnd = performance.now();
        sound.play(e.kind === 'screen' ? 'glass' : 'tray', Math.min(1, e.speed / 9));
        if (e.speed > 5) { shocks.fire({ x: e.x, y: e.kind === 'floor' ? 0.03 : e.y, z: DZ }, { size: 1.2 + e.speed * 0.12, dur: 0.4, color: [1.4, 1.4, 1.5], normal: e.kind === 'screen' ? new THREE.Vector3(1, 0, 0) : null }); stage.shake(0.1 + e.speed * 0.02); }
      }
    } else if (e.type === 'foam') {
      if (e.speed > 2 && performance.now() - state.hitSnd > 150) { state.hitSnd = performance.now(); sound.play('box', Math.min(1, e.speed / 7)); }
      // the cubes near the landing jump out of the way
      for (const f of rig.foam) { const d = Math.hypot(f.x - e.x, f.y - e.y); if (d < 1.1) { const k = (1.1 - d) * e.speed * 0.6; f.vx += (f.x - e.x) / (d + 0.1) * k * 0.5 + (Math.random() - 0.5) * 2; f.vy += k * (0.8 + Math.random() * 0.6); f.vz += (Math.random() - 0.5) * k; f.wr = (Math.random() - 0.5) * 14; } }
    }
  }
  W.events.length = 0;
}
const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
function foamStep(dt) {
  const pit = state.cfg.pit;
  rig.foam.forEach((f, i) => {
    if (f.vx || f.vy || f.vz || f.y > f.rest + 0.001) {
      f.vy -= 9.81 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.rx += f.wr * dt; f.rz += f.wr * 0.7 * dt;
      const floorY = f.rest;
      if (f.y < floorY) { f.y = floorY; f.vy *= -0.2; f.vx *= 0.6; f.vz *= 0.6; f.wr *= 0.6; if (Math.abs(f.vy) < 0.3) f.vy = 0; if (Math.abs(f.vx) < 0.05) f.vx = 0; if (Math.abs(f.vz) < 0.05) f.vz = 0; }
      if (f.x < pit.x0 + 0.12 && f.y < pit.top) { f.x = pit.x0 + 0.12; f.vx = Math.abs(f.vx) * 0.3; }
      if (f.x > pit.x1 - 0.12 && f.y < pit.top) { f.x = pit.x1 - 0.12; f.vx = -Math.abs(f.vx) * 0.3; }
      f.z = Math.max(DZ - 0.72, Math.min(DZ + 0.72, f.z));
    }
    m4.compose(ps.set(f.x, f.y, f.z), qt.setFromEuler(eu.set(f.rx, f.ry, f.rz)), sc.setScalar(f.s));
    rig.cube.setMatrixAt(i, m4);
  });
  rig.cube.instanceMatrix.needsUpdate = true;
}

function finish(v) {
  const W = state.W, pe = W.dummy.pelvis, pit = state.cfg.pit;
  if (v === 'in') {
    state.phase = 'passed';
    const n = state.li + 1;
    if (!done.includes(n)) { done.push(n); try { localStorage.setItem('bat.lab.done', JSON.stringify(done)); } catch { /* memory only */ } }
    const paid = payOnce(`lab.t${n}`, 20, `${state.cfg.name} passed`);
    sparks.burst({ x: pe.x, y: pe.y + 0.6, z: DZ }, { n: 80, speed: 5, color: [2.6, 2.6, 2.8], up: 0.9, life: 1.4, gravity: 5 });
    const last = state.li + 1 >= LEVELS.length;
    setTimeout(() => words.card(`Ragdoll lab · ${state.cfg.name} passed`, last ? 'All three tests passed.' : 'In the foam.',
      `${last ? 'One steel ball, started at the right height, every time.' : 'The start you chose sent it there.'}${paid ? ' 20 coins.' : ''}`,
      last ? 'Enter goes back to the street.' : 'Enter starts the next test.'), 900);
  } else {
    state.misses++;
    let msg;
    if (v === 'stalled') msg = 'The ball never reached the plank. Start it higher.';
    else if (state.cfg.screen && pe.x < state.cfg.screen[0] + 0.3) msg = 'It hit the screen. Start the ball higher for a bigger throw.';
    else if (pe.x < pit.x0) msg = `Short by ${(pit.x0 - pe.x).toFixed(1)} m. Start the ball a little higher.`;
    else msg = `Long by ${(pe.x - pit.x1).toFixed(1)} m. Start the ball a little lower.`;
    if (state.misses >= 2) msg += ' The red ring on the ramp marks a good place to start.';
    words.tip(msg, 5);
    setTimeout(() => { if (state.phase === 'missed') { state.phase = 'aim'; reset(); } }, 1800);
    state.phase = 'missed';
  }
}

// ---------------------------------------------------------------- the loop
const camGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3();
let camInit = false;
stage.run((dt, t, real) => {
  const W = state.W, cfg = state.cfg;
  if (!W) return;
  if (state.phase === 'run' || state.phase === 'missed' || state.phase === 'passed') {
    step(W, dt);
    onEvents(W);
    if (state.phase === 'run') {
      const v = verdict(W);
      // slow motion as the dummy comes down towards the foam
      const pe = W.dummy.pelvis, vy = (pe.y - pe.py) / W.h;
      if (!state.slowed && W.launched && vy < 0 && pe.x > cfg.pit.x0 - 1.6 && pe.x < cfg.pit.x1 + 0.5 && pe.y < 2.4) { state.slowed = true; stage.slow(0.3, 0.45); }
      if (v === 'in' || v === 'missed' || v === 'stalled') finish(v);
    }
  }
  // the fan's air: pale streaks rising through the column
  if (cfg.fan && rig.blades) {
    for (const b of rig.blades) b.rotation.y += dt * 22;
    if (Math.random() < 0.6) sparks.burst({ x: cfg.fan.x0 + Math.random() * (cfg.fan.x1 - cfg.fan.x0), y: 0.3, z: DZ + (Math.random() - 0.5) * 1.2 }, { n: 1, speed: 0.2, color: [0.5, 0.55, 0.6], up: 0, life: 1.4, gravity: -6, drag: 0.4 });
  }
  // draw: ball, plank, dummy, foam
  const b = W.ball; ball.scale.setScalar(b.r); ball.position.set(b.x, b.y, BALLZ);
  ball.rotation.z -= (b.x - (state.lastBx ?? b.x)) / b.r; state.lastBx = b.x;
  rig.plank.rotation.z = W.plank.a;
  drawDummy(W);
  foamStep(dt);
  // the hint ring
  if (state.misses >= 2 && state.phase === 'aim') {
    const [x0, y0, x1, y1] = cfg.ramp, f = cfg.hint ?? 0.6;
    rig.ghost.position.set(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f + 0.18, BALLZ); rig.ghost.material.opacity = 0.6 + Math.sin(t * 5) * 0.3;
  } else rig.ghost.material.opacity = 0;
  sparks.update(dt); shocks.update(dt);
  // the camera: the whole bench when aiming, then it follows the dummy towards the foam
  const pit = cfg.pit, xMin = Math.min(-3.4, cfg.chute[0][0] - 1), xMaxAll = Math.max(pit.x1 + 1.2, cfg.chute[0][0] + 1);
  let cx, span;
  if (state.phase === 'run' || state.phase === 'missed' || state.phase === 'passed') {
    const px = W.launched ? W.dummy.pelvis.x : 0;
    cx = Math.max(xMin + 4, Math.min(xMaxAll - 3, (px + (pit.x0 + pit.x1) / 2) / 2)); span = Math.max(9, Math.min(xMaxAll - xMin, Math.abs((pit.x0 + pit.x1) / 2 - px) + 7));
    if (!W.launched) { cx = (xMin + xMaxAll) / 2; span = xMaxAll - xMin; }
  } else { cx = (xMin + xMaxAll) / 2; span = xMaxAll - xMin; }
  const dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.aspect * 1.05;
  camGoal.set(cx, 2.2 + dist * 0.12, Math.max(7, dist)); lookGoal.set(cx, 1.6, 0);
  if (!camInit) { camera.position.copy(camGoal); camInit = true; }
  camera.position.lerp(camGoal, Math.min(1, real * 2.2));
  camera.lookAt(camera.position.x, lookGoal.y + (camera.position.y - camGoal.y) * 0, 0);
});

load(state.li);
window.__lab = { state, LEVELS, load, reset, go, stage, set f(v) { state.f = v; placeBall(state.W, v); } };
