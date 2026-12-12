// Deflect duel: four duelists on a ring in the dark, one spark the size of a seed. The spark chases one of them; a
// swing at the right moment sends it on to someone else, faster and bigger. Miss once and it goes off, and the bigger
// it has grown the further the blast reaches. Last one standing wins. Small beginnings: the tiny spark is the whole game.
// /duel.html (?from=city). Test hooks: window.__duel.
import * as THREE from 'three';
import { makeStage, makeSparks, makeShocks, makeWords, dot, home, payOnce, sound, coins } from './kit.js';

const RING = 9.2;          // the floor's radius
const CHEST = 1.3;

const stage = makeStage({ bg: 0x040405, fog: 0.022, fov: 42, look: { exposure: 1.0, env: 0.35, bloom: 0.45, bloomThreshold: 1.0 } });
const { scene, camera } = stage;
const words = makeWords();
const sparks = makeSparks(scene, 1400);
const shocks = makeShocks(scene, 8);
coins.pill(); coins.show(true);

// ---------------------------------------------------------------- the ring
function floorTexture() {
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
  g.fillStyle = '#0d0d10'; g.fillRect(0, 0, n, n);
  // brushed concentric grain, then engraved rings and spokes in silver
  for (let r = 4; r < n / 2; r += 2) { g.strokeStyle = `rgba(${150 + Math.random() * 40},${150 + Math.random() * 40},${160 + Math.random() * 40},${0.02 + Math.random() * 0.03})`; g.lineWidth = 1; g.beginPath(); g.arc(n / 2, n / 2, r, 0, Math.PI * 2); g.stroke(); }
  g.strokeStyle = 'rgba(200,200,210,0.35)'; g.lineWidth = 2;
  for (const f of [0.16, 0.42, 0.7, 0.96]) { g.beginPath(); g.arc(n / 2, n / 2, f * n / 2, 0, Math.PI * 2); g.stroke(); }
  g.strokeStyle = 'rgba(200,200,210,0.16)'; g.lineWidth = 1.5;
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; g.beginPath(); g.moveTo(n / 2 + Math.cos(a) * n * 0.08, n / 2 + Math.sin(a) * n * 0.08); g.lineTo(n / 2 + Math.cos(a) * n * 0.48, n / 2 + Math.sin(a) * n * 0.48); g.stroke(); }
  // a red thread wound once round the centre: where every spark is born
  g.strokeStyle = 'rgba(216,57,43,0.9)'; g.lineWidth = 4; g.beginPath(); g.arc(n / 2, n / 2, n * 0.05, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
{
  const floor = new THREE.Mesh(new THREE.CircleGeometry(RING, 96), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.28, metalness: 0.75 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(RING, RING - 0.4, 1.2, 96, 1, true), new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.35, metalness: 0.8 }));
  lip.position.y = -0.6; scene.add(lip);
  // the red edge: a line of light round the rim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RING, 0.035, 8, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.35, 0.25), toneMapped: false }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.02; scene.add(rim);
  // silver pillars in the dark around the ring, each with a red strip
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x9a9ca4, roughness: 0.25, metalness: 1 });
  const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.25, 0.2), toneMapped: false });
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2 + 0.31, x = Math.cos(a) * 14, z = Math.sin(a) * 14;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, 9, 0.7), pillarMat); p.position.set(x, 2.5, z); p.rotation.y = -a; scene.add(p);
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 7, 0.06), stripMat); s.position.set(x * 0.97, 2.8, z * 0.97); scene.add(s);
  }
  // far floor: black glass, so the ring floats
  const far = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.15, metalness: 0.9 }));
  far.rotation.x = -Math.PI / 2; far.position.y = -1.2; scene.add(far);
}
scene.add(new THREE.HemisphereLight(0x8a94a8, 0x050505, 0.35));
const key = new THREE.SpotLight(0xe8ecf4, 260, 40, 0.62, 0.55, 1.6);
key.position.set(0, 17, 2); key.target.position.set(0, 0, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004;
scene.add(key, key.target);
for (const [x, z] of [[-12, -8], [12, -8]]) { const r = new THREE.SpotLight(0xff3a2a, 120, 30, 0.5, 0.8, 1.6); r.position.set(x, 4, z); r.target.position.set(0, 1, 0); scene.add(r, r.target); }

// ---------------------------------------------------------------- the duelists
const NAMES = ['You', 'Vesper', 'Ondo', 'Kestrel'];
function nameTag(text, red) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.font = '700 34px "Avenir Next","Segoe UI",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = red ? '#ff5a4a' : '#ece7dd'; g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 8; g.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  s.scale.set(1.3, 0.33, 1); s.position.y = 2.35; return s;
}
function capsule(r, len, mat) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 12), mat); m.castShadow = true; return m; }
function makeDuelist(i) {
  const me = i === 0;
  const suit = new THREE.MeshStandardMaterial({ color: me ? 0xd9dbe2 : 0x141418, roughness: me ? 0.45 : 0.5, metalness: me ? 0.15 : 0.35 });
  const trim = new THREE.MeshStandardMaterial({ color: me ? 0x2a2b30 : 0x8a1410, roughness: 0.4, metalness: 0.4 });
  const mask = new THREE.MeshStandardMaterial({ color: 0xb8bcc6, roughness: 0.15, metalness: 1 });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const legL = new THREE.Group(), legR = new THREE.Group(); legL.position.set(-0.11, 0.92, 0); legR.position.set(0.11, 0.92, 0);
  for (const l of [legL, legR]) { const m = capsule(0.1, 0.62, trim); m.position.y = -0.44; l.add(m); body.add(l); }
  const torso = capsule(0.21, 0.42, suit); torso.position.y = 1.3; torso.scale.set(1, 1, 0.75); body.add(torso);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 24), trim); belt.rotation.x = Math.PI / 2; belt.position.y = 1.05; belt.scale.set(1, 0.78, 1); body.add(belt);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), suit); head.position.y = 1.82; head.castShadow = true; body.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.165, 20, 14, -Math.PI * 0.42, Math.PI * 0.84, 0.35, 1.6), mask); face.position.y = 1.82; face.rotation.y = 0; body.add(face);
  const armL = new THREE.Group(); armL.position.set(-0.27, 1.5, 0); const al = capsule(0.07, 0.5, suit); al.position.y = -0.3; armL.add(al); armL.rotation.z = -0.15; body.add(armL);
  // the sword arm: a pivot at the shoulder, the blade held out in front
  const arm = new THREE.Group(); arm.position.set(0.27, 1.5, 0); body.add(arm);
  const ar = capsule(0.07, 0.42, suit); ar.rotation.x = Math.PI / 2; ar.position.z = 0.28; arm.add(ar);
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), mask); hilt.position.set(0, 0, 0.56); arm.add(hilt);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcfd3dc, roughness: 0.1, metalness: 1, emissive: new THREE.Color(1, me ? 1 : 0.2, me ? 1 : 0.15), emissiveIntensity: 0 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 1.0), bladeMat); blade.position.set(0, 0, 1.08); blade.castShadow = true; arm.add(blade);
  // the slash: a pale arc that flashes in front during a swing
  const slash = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.35, 32, 1, -Math.PI * 0.4, Math.PI * 0.8), new THREE.MeshBasicMaterial({ color: me ? new THREE.Color(1.3, 1.3, 1.45) : new THREE.Color(1.6, 0.25, 0.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  slash.rotation.set(-Math.PI / 2, 0, Math.PI / 2); slash.position.y = 1.4; body.add(slash);
  // the floor ring: dim when calm, red when the spark is coming for this one
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.68, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; root.add(ring);
  const tag = nameTag(NAMES[i], !me); root.add(tag);
  scene.add(root);
  return { i, me, name: NAMES[i], root, body, legL, legR, arm, armL, blade, slash, ring, tag,
    pos: root.position, facing: 0, swing: 9, cool: 0, alive: true, out: null, plan: null, walkT: Math.random() * 6, goal: new THREE.Vector3(), goalT: 0 };
}
const duelists = [0, 1, 2, 3].map(makeDuelist);
const player = duelists[0];
// the player's reach: a thin ring at the distance a swing can meet the spark
const reach = new THREE.Mesh(new THREE.RingGeometry(0.98, 1, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.8), transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false }));
reach.rotation.x = -Math.PI / 2; reach.position.y = 0.03; scene.add(reach);
// the blast's reach round whoever the spark is chasing, once it is big enough to take neighbours
const danger = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.3, 0.2), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
danger.rotation.x = -Math.PI / 2; danger.position.y = 0.028; scene.add(danger);
// the marker under whoever the player is aiming at: who gets the spark next
const mark = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.9, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2.2), transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
mark.rotation.x = -Math.PI / 2; mark.position.y = 0.04; scene.add(mark);

// ---------------------------------------------------------------- the spark
const sparkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6, 6), toneMapped: false });
const core = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), sparkMat); scene.add(core);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), color: new THREE.Color(2, 1.2, 0.8), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); scene.add(halo);
const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: dot(), color: new THREE.Color(1.5, 0.6, 0.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
pool.rotation.x = -Math.PI / 2; pool.position.y = 0.035; scene.add(pool);
const glow = new THREE.PointLight(0xffb080, 0, 14, 1.6); scene.add(glow);   // always in the scene: adding a light later recompiles every shader
const TRAIL = 36, trailPos = new Float32Array(TRAIL * 3), trailCol = new Float32Array(TRAIL * 3);
const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
const trailMat = new THREE.PointsMaterial({ map: dot(), size: 0.3, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const trail = new THREE.Points(trailGeo, trailMat); trail.frustumCulled = false; scene.add(trail);
// the blast: a white-hot ball that swells and fades
const blastMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.3, 0.7), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const blastBall = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), blastMat); blastBall.visible = false; scene.add(blastBall);
const blastLight = new THREE.PointLight(0xffc090, 0, 40, 1.4); blastLight.position.y = 2; scene.add(blastLight);

const spark = { on: false, p: new THREE.Vector3(), d: new THREE.Vector3(), speed: 0, r: 0.06, hits: 0, target: null, from: null, born: 0, best: 0 };
const heat = new THREE.Color();
function sparkLook(t) {
  const k = Math.min(1, spark.hits / 9);   // silver-white at first, deep red-orange once it is huge
  heat.setRGB(3.2 + k * 1.2, 3.2 - k * 1.9, 3.5 - k * 3.0);
  sparkMat.color.copy(heat);
  const pulse = 1 + Math.sin(t * 30) * 0.06;
  core.scale.setScalar(spark.r * pulse); core.position.copy(spark.p);
  halo.position.copy(spark.p); halo.scale.setScalar(spark.r * 3.4 + 0.4); halo.material.color.setRGB(0.9 + k * 0.4, 0.7 - k * 0.4, 0.6 - k * 0.45);
  pool.position.set(spark.p.x, 0.035, spark.p.z); const ps = 0.8 + spark.r * 3; pool.scale.set(ps, ps, 1); pool.material.opacity = 0.6 * Math.max(0, 1 - spark.p.y / 5);
  glow.position.copy(spark.p); glow.intensity = spark.on ? 3 + spark.r * 14 : 0; glow.color.setRGB(1, 0.8 - k * 0.4, 0.6 - k * 0.4);
  core.visible = halo.visible = pool.visible = spark.on;
}

// ---------------------------------------------------------------- input
const keys = new Set();
const mouse = new THREE.Vector2(), aim = new THREE.Vector3(0, 0, -5), ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
addEventListener('keydown', (e) => {
  keys.add(e.code);
  sound.unlock();
  if (e.code === 'KeyM' || e.code === 'Escape') { home('duel', state.won); return; }
  if (e.code === 'Enter') { if (words.cardOpen) start(); return; }
  if (e.code === 'Space') { e.preventDefault(); if (words.cardOpen) start(); else swing(player); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointermove', (e) => { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
addEventListener('pointerdown', (e) => { sound.unlock(); if (e.button !== 0) return; if (words.cardOpen) start(); else swing(player); });
let zoom = 1; addEventListener('wheel', (e) => { zoom = Math.min(1.35, Math.max(0.7, zoom + Math.sign(e.deltaY) * 0.06)); }, { passive: true });

// ---------------------------------------------------------------- rules
const state = { phase: 'card', losses: 0, wins: 0, won: false, assist: 0, wait: 0, round: 0, tipped: {} };
const blastReach = () => 0.6 + spark.r * 2.6;
const reachOf = (d) => 2.0 + spark.speed * 0.028 + (d.me ? state.assist * 0.5 : 0);
const chest = (d, v = new THREE.Vector3()) => v.set(d.pos.x, CHEST, d.pos.z);
const alive = () => duelists.filter((d) => d.alive);

function swing(d) {
  if (!d.alive || d.cool > 0 || state.phase !== 'play') return;
  d.swing = 0; d.spent = false; d.cool = d.me ? 0.5 : 0.4;
  sound.play('slide', d.me ? 0.35 : 0.2);   // the whoosh of the blade: a short scrape
}

function place() {
  const spots = [[0, 5.5], [-5.2, -2.5], [5.2, -2.5], [0, -6]];
  duelists.forEach((d, k) => {
    d.alive = true; d.out = null; d.swing = 9; d.cool = 0; d.plan = null;
    d.pos.set(spots[k][0], 0, spots[k][1]); d.root.rotation.set(0, 0, 0); d.root.visible = true; d.body.rotation.set(0, 0, 0);
    d.facing = Math.atan2(-d.pos.x, -d.pos.z); d.goal.copy(d.pos); d.goalT = 0; d.tag.visible = true;
  });
}
function start() {
  words.hideCard(); sound.unlock();
  place(); state.phase = 'play'; state.round = 0; state.won = false;
  newSpark(1.4);
  words.status(statusText());
  words.keys('WASD move. Point the mouse at who gets it next. Click or Space swings. M goes back to the street.');
  if (!state.tipped.first) { state.tipped.first = 1; words.tip('A spark is born in the middle. Swing as it crosses the thin line around you.', 6); }
}
function statusText() { const left = alive().length; return `${left} standing${spark.hits ? `   ·   ${spark.hits} ${spark.hits === 1 ? 'parry' : 'parries'}   ·   ${Math.round(spark.speed * 3.6)} km/h` : ''}`; }

function newSpark(delay) {
  spark.on = false; spark.target = null; spark.from = null; spark.hits = 0; spark.speed = 0; spark.r = 0.05;
  state.wait = delay;
}
function launch() {
  spark.on = true; spark.age = 0; spark.p.set(0, 1.2, 0); spark.speed = 5.5; spark.r = 0.05; spark.hits = 0;
  const pick = alive();
  // the first one goes to a duelist at random, never the same one twice in a row for the player's sake
  const t = pick[Math.floor(Math.random() * pick.length)];
  spark.d.set(0, 1, 0); setTarget(t, null);
  sparks.burst(spark.p, { n: 30, speed: 3, color: [3, 3, 3.3], life: 0.6, gravity: 2 });
  shocks.fire({ x: 0, y: 0.04, z: 0 }, { size: 2.5, dur: 0.6, color: [2, 2, 2.2] });
  sound.play('spark', 0.8);
}
function setTarget(t, from) {
  spark.target = t; spark.from = from;
  for (const d of duelists) d.plan = null;
  if (!t.me) {
    // the duelists are good at first and slip as the spark speeds up, and slip more once the player has lost a few
    const p = Math.max(0.3, 0.97 - spark.hits * 0.045 - state.assist * 0.08 - (spark.speed > 28 ? 0.1 : 0));
    t.plan = Math.random() < p ? 'good' : 'late';
  }
}
function pickNext(from) {
  const others = alive().filter((d) => d !== from);
  if (from.me) {
    // the player aims with the mouse: the one closest to the line from the player to the pointer
    const dir = new THREE.Vector3(aim.x - from.pos.x, 0, aim.z - from.pos.z).normalize();
    let best = others[0], bd = -9;
    for (const o of others) { const v = new THREE.Vector3(o.pos.x - from.pos.x, 0, o.pos.z - from.pos.z).normalize(); const s = v.dot(dir); if (s > bd) { bd = s; best = o; } }
    return best;
  }
  // the others send it to the player a little more often than to each other
  if (player.alive && Math.random() < 0.45) return player;
  return others[Math.floor(Math.random() * others.length)];
}
function parry(d) {
  d.spent = true; spark.age = 0;   // one swing meets the spark once
  spark.hits++; spark.best = Math.max(spark.best, spark.hits);
  spark.speed = Math.min(36, spark.speed * 1.07 + 0.7);
  spark.r = Math.min(1.1, 0.05 + spark.hits * 0.075 + spark.hits * spark.hits * 0.004);
  const next = pickNext(d);
  // off the blade: out towards the next one, with a curve and a lift so the path reads
  const to = chest(next).sub(spark.p).normalize();
  const side = new THREE.Vector3(-to.z, 0, to.x).multiplyScalar((Math.random() - 0.5) * 1.6);
  // a near target: the spark loops up first, so there is always time to see it coming
  const gap = next.pos.distanceTo(d.pos);
  spark.d.copy(to).add(side).add(new THREE.Vector3(0, 0.35 + Math.max(0, 5 - gap) * 0.35, 0)).normalize();
  setTarget(next, d);
  const k = Math.min(1, spark.hits / 9);
  sparks.burst(spark.p, { n: 30 + spark.hits * 8, speed: 5 + spark.hits, color: [4, 3 - k * 1.5, 2.5 - k * 2], life: 0.55, gravity: 6, dir: spark.d, spread: 1.4 });
  shocks.fire({ x: spark.p.x, y: 0.04, z: spark.p.z }, { size: 1.5 + spark.r * 3, dur: 0.4, color: [1.4, 1.3 - k * 0.6, 1.3 - k * 0.9] });
  sound.play('bang', 0.45 + k * 0.6);
  if (spark.hits >= 4) sound.play('locked', 0.4 + k * 0.4);   // the metal ring of blade on spark, once it has weight
  stage.shake(0.12 + k * 0.35);
  if (spark.hits >= 6) stage.slow(0.25, 0.05 + k * 0.08);   // a hitch at the moment of contact, longer as it grows
  if (d.me && spark.hits === 1 && !state.tipped.parry) { state.tipped.parry = 1; words.tip('Good. It is faster now, and bigger. Point the mouse at who should get it.', 5); }
  words.status(statusText());
}
function blast(victim) {
  const at = spark.p.clone(), r = spark.r, k = Math.min(1, spark.hits / 9);
  const reachR = blastReach();   // a spark that has grown can take the ones standing near its target too
  spark.on = false;
  const caught = alive().filter((d) => d === victim || d.pos.distanceTo(new THREE.Vector3(at.x, 0, at.z)) < reachR);
  for (const d of caught) knockOut(d, at);
  if (caught.includes(player)) state.cause = victim === player ? 'hit' : 'near';
  blastBall.visible = true; blastBall.position.copy(at); blastT = 0; blastSize = 1 + r * 4.5; blastMat.opacity = 1;
  blastLight.position.copy(at); blastLight.intensity = 40 + r * 220;
  sparks.burst(at, { n: 140 + spark.hits * 30, speed: 9 + r * 14, color: [5, 2.6 - k, 1.2 - k * 0.8], up: 0.25, life: 1.3, gravity: 7, drag: 1.4 });
  sparks.burst(at, { n: 60, speed: 3, color: [2.5, 2.5, 2.8], up: 0.6, life: 2.2, gravity: -0.6, drag: 2 });   // pale embers drifting up
  shocks.fire({ x: at.x, y: 0.04, z: at.z }, { size: 4 + r * 14, dur: 0.9, color: [4, 1.4, 0.9] });
  shocks.fire({ x: at.x, y: 0.05, z: at.z }, { size: 2 + r * 6, dur: 0.6, color: [3, 3, 3.2] });
  sound.play('bang', 1); sound.play('glass', 0.8 + k * 0.4);
  stage.shake(0.5 + r * 0.9); stage.slow(0.18, 0.35 + r * 0.4);
  state.wait = 2.0;
  words.status(statusText());
  const names = caught.map((d) => d.me ? 'You' : d.name);
  if (caught.length > 1) words.tip(`${names.join(' and ')} ${caught.length > 1 ? 'were' : 'was'} too close. ${spark.hits} parries made a spark that big.`, 4);
}
let blastT = 9, blastSize = 1;
function knockOut(d, at) {
  d.alive = false; d.tag.visible = false;
  const away = new THREE.Vector3(d.pos.x - at.x, 0, d.pos.z - at.z); if (away.lengthSq() < 0.01) away.set(d.pos.x, 0, d.pos.z);
  away.normalize(); if (away.lengthSq() < 0.5) away.set(1, 0, 0);
  // thrown clear of the ring and into the dark (no harm shown: they tumble away and are gone)
  d.out = { v: away.multiplyScalar(9 + spark.r * 8).add(new THREE.Vector3(0, 6 + spark.r * 3, 0)), spin: (Math.random() - 0.5) * 12, t: 0 };
}

function over(win) {
  state.phase = 'over';
  if (win) {
    state.wins++; state.won = true;
    const paid = payOnce('duel.win', 50, 'last one standing');
    if (!paid) coins.add(5, 'another win');
    words.card('Deflect duel', 'Last one standing.', `It started as a spark the size of a seed. ${spark.best} parries later it could take out a ring. ${paid ? 'You earned 50 coins.' : 'Five more coins.'}`, 'Enter plays again. M goes back to the street.');
    sparks.burst(chest(player), { n: 120, speed: 6, color: [3, 3, 3.3], up: 0.8, life: 1.6, gravity: 3 });
  } else {
    state.losses++;
    const hints = [
      'Swing as the spark crosses the thin line around you. Swing too early and the blade is still coming back when it arrives.',
      'Keep out of the red circle round whoever the spark is chasing. Once it is big, the blast takes everyone inside it.',
      'Watch the floor rings: red means it is coming for that one. Your ring is wider now.',
    ];
    if (state.losses >= 3) state.assist = Math.min(2, state.assist + 1);
    const hint = state.cause === 'near' ? hints[1] : hints[Math.min(state.losses - 1, hints.length - 1)];
    words.card('Deflect duel', state.cause === 'near' ? 'Caught in the blast.' : 'Out.', hint, 'Enter tries again. M goes back to the street.');
  }
}

// ---------------------------------------------------------------- the duelists move and swing
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
function moveDuelist(d, dt) {
  if (d.out) {
    const o = d.out; o.t += dt;
    o.v.y -= 18 * dt; d.pos.addScaledVector(o.v, dt);
    d.body.rotation.x += o.spin * dt; d.body.rotation.z += o.spin * 0.5 * dt;
    if (d.pos.y < -20) d.root.visible = false;
    return;
  }
  if (!d.alive) return;
  let mx = 0, mz = 0;
  if (d.me) {
    if (state.phase === 'play') {
      mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      mz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    }
  } else if (state.phase === 'play') {
    // wander to a fresh spot now and then, and step away from whoever the spark is chasing once it is big
    d.goalT -= dt;
    if (d.goalT <= 0) { const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 5; d.goal.set(Math.cos(a) * r, 0, Math.sin(a) * r); d.goalT = 2 + Math.random() * 3; }
    tmp.subVectors(d.goal, d.pos); tmp.y = 0;
    if (spark.on && spark.target && spark.target !== d && spark.r > 0.25) { tmp2.subVectors(d.pos, spark.target.pos); tmp2.y = 0; const l = tmp2.length(), safe = blastReach() + 1; if (l < safe) tmp.addScaledVector(tmp2.normalize(), (safe - l) * 2); }
    if (tmp.length() > 0.3) { tmp.normalize(); mx = tmp.x * 0.6; mz = tmp.z * 0.6; }
    if (spark.target === d) { mx *= 0.2; mz *= 0.2; }
  }
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  const sp = d.me ? 5.2 : 3.6;
  d.pos.x += mx * sp * dt; d.pos.z += mz * sp * dt;
  // stay on the ring, and out of each other
  const rr = Math.hypot(d.pos.x, d.pos.z); if (rr > RING - 0.8) { d.pos.x *= (RING - 0.8) / rr; d.pos.z *= (RING - 0.8) / rr; }
  for (const o of duelists) { if (o === d || !o.alive) continue; tmp.subVectors(d.pos, o.pos); tmp.y = 0; const dd = tmp.length(); if (dd < 1.1 && dd > 0.001) d.pos.addScaledVector(tmp.normalize(), (1.1 - dd) * 0.5); }
  // face: the player faces the pointer, the others face the spark (or where they are going)
  let fx, fz;
  if (d.me) { fx = aim.x - d.pos.x; fz = aim.z - d.pos.z; }
  else if (spark.on) { fx = spark.p.x - d.pos.x; fz = spark.p.z - d.pos.z; }
  else { fx = -d.pos.x; fz = -d.pos.z; }
  const want = Math.atan2(fx, fz);
  let df = want - d.facing; df = Math.atan2(Math.sin(df), Math.cos(df)); d.facing += df * Math.min(1, dt * 12);
  d.root.rotation.y = d.facing;
  // legs swing with speed, the body leans into the step
  const moving = Math.min(1, l);
  d.walkT += dt * (4 + 6 * moving);
  d.legL.rotation.x = Math.sin(d.walkT) * 0.6 * moving; d.legR.rotation.x = -Math.sin(d.walkT) * 0.6 * moving;
  d.body.position.y = Math.abs(Math.sin(d.walkT)) * 0.04 * moving;
  d.armL.rotation.x = -Math.sin(d.walkT) * 0.4 * moving;
  // the swing: the arm sweeps from the right across to the left, the arc flashes
  d.cool = Math.max(0, d.cool - dt); d.swing += dt;
  const s = d.swing, dur = 0.24;
  if (s < dur) { const f = s / dur, e = 1 - Math.pow(1 - f, 3); d.arm.rotation.set(0, -1.1 + e * 2.6, 0); d.slash.material.opacity = Math.sin(f * Math.PI) * 0.4; d.blade.material.emissiveIntensity = 2.5 * (1 - f); }
  else { const back = Math.min(1, (s - dur) / 0.25); d.arm.rotation.set(-0.1, 1.5 - back * 2.1, 0); d.slash.material.opacity = 0; d.blade.material.emissiveIntensity = 0; }
  // the floor ring: red and bright when targeted
  const tgt = spark.on && spark.target === d;
  d.ring.material.color.setRGB(tgt ? 3 : 1, tgt ? 0.3 : 1, tgt ? 0.25 : 1.05); d.ring.material.opacity = tgt ? 0.95 : 0.25;
}

// ---------------------------------------------------------------- the loop
stage.run((dt, t, real) => {
  // where the pointer meets the floor
  ray.setFromCamera(mouse, camera); if (ray.ray.intersectPlane(ground, tmp)) aim.copy(tmp);
  for (const d of duelists) moveDuelist(d, dt);

  if (state.phase === 'play') {
    if (!spark.on && state.wait > 0) {
      state.wait -= dt;
      if (state.wait <= 0) {
        const left = alive();
        if (!player.alive) over(false);
        else if (left.length === 1) over(true);
        else launch();
      }
    }
    if (spark.on) {
      spark.age = (spark.age || 0) + dt;
      const tg = spark.target, c = chest(tg, tmp2);
      // home in: the faster it goes the harder it turns, so it always arrives
      tmp.subVectors(c, spark.p); const dist = tmp.length(); tmp.normalize();
      const turn = spark.age < 0.3 ? 1.5 : 3 + spark.speed * 0.25 + (dist < 3 ? 8 : 0);
      spark.d.lerp(tmp, Math.min(1, turn * dt)).normalize();
      spark.p.addScaledVector(spark.d, spark.speed * dt);
      if (spark.p.y < 0.4) spark.p.y = 0.4;
      // the spark sheds embers, more as it grows
      if (Math.random() < 0.3 + spark.r) sparks.burst(spark.p, { n: 1 + Math.floor(spark.r * 6), speed: 1 + spark.r * 2, color: [2, 1.2, 0.8], life: 0.5, gravity: 1, drag: 3 });
      const dNow = spark.p.distanceTo(c);
      // the others: a good plan swings in time, a late one swings once it is too late
      if (!tg.me && tg.plan) {
        const at = tg.plan === 'good' ? reachOf(tg) * (0.6 + Math.random() * 0.3) : 0.55;
        if (dNow < at) { swing(tg); tg.plan = null; }
      }
      const active = tg.swing < 0.26 && !tg.spent && spark.age > 0.12;
      if (active && dNow < reachOf(tg) + spark.r) parry(tg);
      else if (dNow < 0.4 + spark.r * 0.6 && spark.age > 0.12) blast(tg);
    }
  }
  sparkLook(t);
  // the trail: the last places the spark has been, cooling as they age
  for (let k = TRAIL - 1; k > 0; k--) { trailPos[k * 3] = trailPos[(k - 1) * 3]; trailPos[k * 3 + 1] = trailPos[(k - 1) * 3 + 1]; trailPos[k * 3 + 2] = trailPos[(k - 1) * 3 + 2]; }
  trailPos[0] = spark.p.x; trailPos[1] = spark.on ? spark.p.y : -99; trailPos[2] = spark.p.z;
  for (let k = 0; k < TRAIL; k++) { const f = Math.pow(1 - k / TRAIL, 2); trailCol[k * 3] = heat.r * 0.3 * f; trailCol[k * 3 + 1] = heat.g * 0.22 * f; trailCol[k * 3 + 2] = heat.b * 0.2 * f; }
  trailGeo.attributes.position.needsUpdate = trailGeo.attributes.color.needsUpdate = true;
  trailMat.size = 0.12 + spark.r * 1.1;
  // the blast swells and fades
  if (blastBall.visible) { blastT += dt; const f = blastT / 0.7; if (f >= 1) { blastBall.visible = false; } else { blastBall.scale.setScalar(blastSize * (0.3 + Math.sqrt(f))); blastMat.opacity = 0.75 * Math.pow(1 - f, 3); } }
  blastLight.intensity *= Math.exp(-dt * 5);
  sparks.update(dt); shocks.update(dt);
  // the danger ring round the target
  const dz = spark.on && spark.target && spark.r > 0.25;
  danger.visible = dz; if (dz) { const br = blastReach(); danger.position.set(spark.target.pos.x, 0.028, spark.target.pos.z); danger.scale.set(br, br, 1); danger.material.opacity = 0.35 + Math.sin(t * 14) * 0.2; }
  // the player's reach ring and the aim marker
  reach.visible = player.alive && state.phase === 'play';
  reach.position.set(player.pos.x, 0.03, player.pos.z); const rr = reachOf(player); reach.scale.set(rr, rr, 1);
  const inReach = spark.on && spark.target === player && spark.p.distanceTo(chest(player, tmp)) < rr + spark.r;
  reach.material.opacity = spark.on && spark.target === player ? (inReach ? 0.95 : 0.5) : 0.16;
  reach.material.color.setRGB(inReach ? 3 : 1.6, inReach ? 3 : 1.6, inReach ? 3.2 : 1.8);
  const next = player.alive && state.phase === 'play' && alive().length > 1 ? pickNext(player) : null;
  mark.visible = !!next; if (next) { mark.position.set(next.pos.x, 0.04, next.pos.z); mark.rotation.z = t * 1.5; }
  // the camera: high and behind, drifting with the player, pulled in a touch while the spark chases them
  const cx = player.alive ? player.pos.x * 0.4 : 0, cz = player.alive ? player.pos.z * 0.4 : 0;
  const close = spark.on && spark.target === player ? 0.9 : 1;
  tmp.set(cx, 13.5 * zoom * close, cz + 12 * zoom * close);
  camera.position.lerp(tmp, Math.min(1, real * 3));
  camera.lookAt(cx, 0.6, cz - 0.6);
});

// the title card
place();
words.card('Deflect duel', 'A spark the size of a seed.', 'It chases one of you. Swing in time and it flies on to someone else, faster and bigger. Miss once and it goes off, and the bigger it has grown, the further the blast reaches. Be the last one standing.');
words.keys('WASD move. Point the mouse at who gets it next. Click or Space swings. M goes back to the street.');

window.__duel = { state, spark, duelists, player, start, swing, parry, blast, setTarget, stage };
