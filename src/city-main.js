import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { makePlay } from './play.js';
import { Actor } from './engine/actor.js';
import { loadPerson } from './engine/people.js';
import { sound } from './engine/sound.js';
import { makeTalk } from './story/talk.js';
import { coins } from './story/coins.js';
import { makeHud } from './missions/hud.js';
import { makeBursts } from './levels/bursts.js';
import { contactShadows, faceLight } from './levels/look.js';
import { buildStreet, DOORS } from './city/street.js';
import { coneAndVan, junction, trolley, downpipe, phone } from './city/things.js';
import { LINES } from './city/lines.js';
import './story/story.css';

// Loom Street: the night-time block between the chapters. Walk it, set off its small things, talk to the people on it,
// and go in through the doors. /city.html. ?all opens every door. ?done=<room> or ?left=<room> starts you outside it.
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
const hudView = document.getElementById('hud-view'), hudStats = document.getElementById('hud-stats');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.5;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050608);
scene.fog = new THREE.FogExp2(0x2a2226, 0.018);   // the city's own glow in the rain haze: the far end fades to warm grey, not to black
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 260);

hudView.textContent = 'Loading Loom Street.';
let loadTotal = 20;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
const street = await buildStreet(renderer, (n, total) => { loadTotal = total + 4; loadStep(n, 'Loading the street'); hudStats.textContent = `${n} of ${total} models`; });
scene.add(street.group);
scene.environment = street.env; scene.environmentIntensity = 0.5;
scene.add(new THREE.HemisphereLight(0x9aa6c4, 0x3a2c22, 1.25));
const moon = new THREE.DirectionalLight(0x9fb2d8, 0.6); moon.position.set(-20, 30, 10); scene.add(moon);

const post = makePost(renderer, scene, camera, { bloom: 0.55, bloomRadius: 0.6, bloomThreshold: 0.85, vignette: 0.5, grain: 0.03, cool: 1.0 });
let dprCap = 1.25;
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, dprCap);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// where you start: outside the door you just came out of, or at the west end by the bus stop
const back = DOORS.find((d) => d.id === (q.get('done') || q.get('left')));
if (back) {
  const z = back.side * 10.6;
  street.data.spots.start_a = [back.x, 0, z]; street.data.spots.start_b = [back.x + 1.1, 0, z + back.side * 0.5];
}
loadStep(loadTotal - 3, 'Waking the people');
const room = { data: street.data, props: street.props, group: street.group };
const play = await makePlay({ canvas, camera, room, scene });
const player = play.player;
const mk = async (name, x, z) => {
  const a = new Actor(name, play.physics, x, z);
  const p = await loadPerson(name); a.setModel(p.model, p.clips, p.height); a.id = p.id;
  scene.add(a.root); play.actors.push(a); return a;
};
const [partner, office, cleaner] = await Promise.all([
  mk(player.id === 'tanu' ? 'sam' : 'tanu', ...[street.data.spots.start_b[0], street.data.spots.start_b[2]]),
  mk('stranger_office', 22.5, -10.6),
  mk('stranger_cleaner', -6.6, -10.9),
]);
loadStep(loadTotal - 2, 'Setting the street');
const talk = makeTalk(camera);
const hud = makeHud(camera);
const bursts = makeBursts(street.group);
const shade = contactShadows(play.actors, scene, { floorY: 0.03, strength: 0.9 });
const crew = faceLight({ scene, camera, actors: play.actors, key: 10, rim: 18 });
// the street's own speakers: the driver talks from his cab
const NAMES = { stranger_office: 'Mira', stranger_cleaner: 'Ruth', driver: 'Driver' };
const say = (lines, opts) => talk.say(lines.map(([who, text]) => [who, text, { name: NAMES[who.id] }]), opts);

// ---------------------------------------------------------------- what the people say, and when
const saidOnce = new Set();
function lines(id) {
  const L = LINES[id];
  if (!L) return;
  const who = { P: partner, ME: player, MIRA: office, RUTH: cleaner, DRIVER: things.find((t) => t.driver)?.driver };
  say(L.map(([k, text]) => [who[k], text]), { interrupt: true });
}

// ---------------------------------------------------------------- shots and slow motion
let shotLeft = 0;
const shot = (pos, look, secs) => {
  if (reduced()) return;
  play.cinema = { pos: pos.toArray(), look: look.toArray() }; shotLeft = secs; player.locked = true;
};
let slowLeft = 0;
const slow = (secs, k = 0.35) => { if (reduced()) return; play.timeScale = k; slowLeft = secs; };
const media = matchMedia('(prefers-reduced-motion: reduce)');
let calm = false;
const reduced = () => media.matches || calm;

// a one-off action (a reach for a switch) over the walk, held for secs; the actor's own blend fades it in and out
const acting = new Map();
function act(a, name, secs) { a.busy = true; a.play(name, { once: true }); acting.set(a, secs); }
function stepActs(dt) { for (const [a, s] of acting) { if (s - dt <= 0) { acting.delete(a); a.busy = false; } else acting.set(a, s - dt); } }

// ---------------------------------------------------------------- the small things
const extraSolids = [];
const ctx = {
  scene, group: street.group, physics: play.physics, play, player, partner, talk, sound, bursts, camera,
  shot, slow, lines, act, solid: (name, x, y, z, hx, hy, hz) => { extraSolids.push(play.physics.fixed(hx, hy, hz, x, y, z)); },
  onSkid: (at) => { slow(1.3, 0.3); shot(new THREE.Vector3(at.x + 9, 1.5, -8.6), new THREE.Vector3(at.x + 3, 1.4, -1.6), 3.6); },
  onSpilled: () => { lines('spilled'); found('cone', 10, 'a cone, a strap, a road full of boxes'); },
};
const things = [...coneAndVan(ctx, street), ...junction(ctx, street), ...trolley(ctx, street), ...downpipe(ctx, street), ...phone(ctx)];
const phoneThing = things.find((t) => t.id === 'phone');

const FOUND_KEY = 'bat.city.found';
let foundSet = new Set();
try { foundSet = new Set(JSON.parse(localStorage.getItem(FOUND_KEY) || '[]')); } catch { /* none yet */ }
function found(id, n, why) {
  if (foundSet.has(id)) return;
  foundSet.add(id);
  try { localStorage.setItem(FOUND_KEY, JSON.stringify([...foundSet])); } catch { /* memory only */ }
  coins.add(n, why);
}
const COIN = { junction: [10, 'one switch, a whole street lit'], trolley: [10, 'one nudge, a barrier knocked up'], downpipe: [10, 'one bent pipe, the sparks stopped'] };

// ---------------------------------------------------------------- the people on the street
const mira = { state: 'looking', t: 0, a: new THREE.Vector3(19.5, 0, -10.6), b: new THREE.Vector3(24, 0, -10.6), to: 1 };
const ruth = { t: 0, next: 0 };
const people = [
  { id: 'mira', actor: office, r: 2.0, prompt: () => (phoneThing.held ? 'E  give Mira her phone' : 'E  talk to Mira'),
    use() {
      if (phoneThing.held) {
        phoneThing.give(); mira.state = 'call'; office.busy = true; office.play('phone'); setTimeout(() => { office.busy = false; }, 11000);
        lines('mira_call'); found('phone', 15, 'a phone handed back');
      } else lines(mira.state === 'call' ? 'mira_after' : 'mira_lost');
    } },
  { id: 'ruth', actor: cleaner, r: 2.0, prompt: () => 'E  talk to Ruth',
    use() { const k = ['ruth_1', 'ruth_2', 'ruth_3'][ruth.next % 3]; ruth.next += 1; lines(k); } },
];
function stepPeople(dt) {
  // Mira paces outside the studio looking for her phone, and stops for you
  const near = player.pos.distanceTo(office.pos) < 2.6;
  if (mira.state === 'looking' && !near) {
    const goal = mira.to > 0 ? mira.b : mira.a;
    const dx = goal.x - office.pos.x, dz = goal.z - office.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.3) mira.to = -mira.to; else office.walk(dx / d, dz / d, dt, { hurry: false, cap: 1.1 });
  } else { office.walk(0, 0, dt); office.face(player.pos.x, player.pos.z, dt); }
  // Ruth wipes the cafe glass between words
  ruth.t += dt;
  cleaner.walk(0, 0, dt);
  if (player.pos.distanceTo(cleaner.pos) < 2.6) cleaner.face(player.pos.x, player.pos.z, dt);
  else { cleaner.face(cleaner.pos.x, -14, dt); if (ruth.t > 5) { ruth.t = 0; act(cleaner, 'reach', 1.6); } }
}
// the partner keeps near you, a step to the side, out of the camera's line
const side = new THREE.Vector3();
function stepPartner(dt) {
  play.follow.heading(side);
  const bx = player.pos.x + side.z * 1.5 - side.x * 0.3, bz = player.pos.z - side.x * 1.5 - side.z * 0.3;   // abreast on the left, clear of the camera's line
  const dx = bx - partner.pos.x, dz = bz - partner.pos.z, d = Math.hypot(dx, dz);
  if (d > 6) partner.teleport(bx, bz, player.facing);
  else if (d > 1.0) partner.walk(dx / d, dz / d, dt, { cap: Math.max(0.4, d * 1.6) });
  else { partner.walk(0, 0, dt); partner.face(player.pos.x + side.x * 3, player.pos.z + side.z * 3, dt); }
}

// ---------------------------------------------------------------- the doors
const saved = () => { try { const v = JSON.parse(localStorage.getItem('bat.saved')); return Array.isArray(v) ? v : []; } catch { return []; } };
// Every door is open, in any order. A world whose page is not in this build yet says so instead of opening.
// The dev server answers a missing page with the home page, so a page counts as there only if it is not the home page.
const ready = new Map();
for (const d of street.doors) {
  if (d.kind !== 'world') { ready.set(d.id, true); continue; }
  ready.set(d.id, false);
  fetch(d.page, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { ready.set(d.id, !!t && !t.includes('/src/ui/menu.js')); paintDoors(); }).catch(() => {});
}
const isOpen = (d) => ready.get(d.id) !== false;
function paintDoors() {
  for (const d of street.doors) {
    const open = isOpen(d), done = d.n && saved().includes(d.n);
    // white: go in; dim: a mystery you have already solved; red: a world still being built
    d.strip.material.color.setRGB(open ? (done ? 0.9 : 2.4) : 2.2, open ? (done ? 0.9 : 2.4) : 0.15, open ? (done ? 0.9 : 2.6) : 0.12);
  }
}
paintDoors();
let leaving = false;
function enter(d) {
  if (!isOpen(d)) { lines('world_shut'); return; }
  leaving = true; sound.play('locked', 0.7);
  const fade = document.createElement('div');
  fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;transition:opacity .6s ease;z-index:90;pointer-events:none';
  document.body.appendChild(fade); requestAnimationFrame(() => { fade.style.opacity = '1'; });
  setTimeout(() => location.assign(d.page), 650);
}

// ---------------------------------------------------------------- rain: streaks that fall around the camera
const rain = (() => {
  const N = 2600, pos = new Float32Array(N * 6), seed = new Float32Array(N * 2 * 4);
  for (let i = 0; i < N; i++) {
    const x = Math.random() * 44 - 22, y = Math.random() * 16, z = Math.random() * 44 - 22, s = 0.8 + Math.random() * 0.4;
    for (let k = 0; k < 2; k++) { pos.set([x, y, z], i * 6 + k * 3); seed.set([x, y, z, k + s * 2], (i * 2 + k) * 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() } },
    vertexShader: `attribute vec4 seed; uniform float uT; uniform vec3 uCam; varying float vA;
      void main(){ float end = floor(seed.w); float spd = 11.0 * fract(seed.w) + 9.0;
        vec3 p = seed.xyz; p.y = mod(p.y - uT * spd, 16.0) - 1.0; p.x = mod(p.x - uCam.x + 22.0, 44.0) - 22.0 + uCam.x; p.z = mod(p.z - uCam.z + 22.0, 44.0) - 22.0 + uCam.z;
        p.x += 0.06 * end; p.y += 0.42 * end; vA = 0.5 + 0.5 * end;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vA *= smoothstep(30.0, 4.0, -mv.z) * step(0.0, p.y);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(0.55, 0.6, 0.7) * 0.16 * vA, 1.0); }',
  });
  const l = new THREE.LineSegments(g, m); l.frustumCulled = false; scene.add(l);
  return m;
})();

// ---------------------------------------------------------------- starting, keys and the loop
let begun = false;
function begin() {
  if (begun) return; begun = true;
  document.getElementById('press').hidden = true;
  hudView.textContent = ''; hudStats.hidden = !q.has('stats'); document.getElementById('hud-title').hidden = true;
  sound.unlock(); sound.ready().then(() => sound.bed('rain', true));
  play.start(); play.input.lock();
  coins.show(true); hud.show(true);
  hud.keys('W A S D to walk, the mouse to look. E to use things and talk to people. Every door is open: mystery rooms along the street, worlds under the far sign.', 14);
  if (back && q.has('done')) lines(`back_${back.id}`); else if (!sessionStorage.getItem('bat.city.seen')) { sessionStorage.setItem('bat.city.seen', '1'); lines('arrive'); }
}
const near = () => {
  let best = null, bd = Infinity;
  for (const t of things) { const p = t.prompt(); if (!p) continue; const d = Math.hypot(t.at.x - player.pos.x, t.at.z - player.pos.z); if (d < t.r && d < bd) { best = { id: t.id, text: p, use: () => t.use(clock.elapsedTime) }; bd = d; } }
  for (const pp of people) { const d = player.pos.distanceTo(pp.actor.pos); if (d < pp.r && d < bd) { best = { text: pp.prompt(), use: () => pp.use() }; bd = d; } }
  for (const d of street.doors) { const dd = Math.hypot(d.at.x - player.pos.x, d.at.z - player.pos.z); if (dd < 1.6 && dd < bd) { best = { text: isOpen(d) ? `E  go into ${d.name}` : `${d.name}: still being built`, use: () => enter(d) }; bd = dd; } }
  return best;
};
addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); return; }
  if (!begun) { if (e.key === 'Enter') begin(); return; }
  if (e.key === 'm' || e.key === 'M') { location.assign('/'); return; }
  if (shotLeft > 0 && (e.code === 'Space' || e.key === 'Escape')) shotLeft = 0.001;
});
canvas.addEventListener('click', () => { if (!begun) return begin(); play.input.lock(); });
function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, reducedMotion: false, ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
  calm = !!v.reducedMotion;
}
addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }

// passing a door for the first time, the partner says something about what is behind it
const passed = new Set();
function doorTalk() {
  for (const d of street.doors) {
    if (passed.has(d.id) || talk.busy) continue;
    if (Math.hypot(d.at.x - player.pos.x, d.at.z - player.pos.z) < 4.5) { passed.add(d.id); if (LINES[`pass_${d.id}`]) lines(`pass_${d.id}`); }
  }
}

const LENS_OFF = new THREE.Color(0x111111);
const clock = new THREE.Clock();
let frames = 0, acc = 0, slowF = 0, quick = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const real = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  if (slowLeft > 0) { slowLeft -= real; if (slowLeft <= 0) play.timeScale = 1; }
  const dt = real * play.timeScale;
  if (begun && !leaving) {
    play.update(real);
    stepPeople(dt); stepPartner(dt); stepActs(dt);
    const n = near();
    if (n && shotLeft <= 0) hud.tip(n.text, 0.25);
    if (n && pressedE && shotLeft <= 0) { n.use(); if (COIN[n.id]) found(n.id, ...COIN[n.id]); }
    pressedE = false;
    doorTalk();
  }
  for (const th of things) th.tick(dt, t);
  if (shotLeft > 0) { shotLeft -= real; if (shotLeft <= 0) { play.cinema = null; player.locked = false; } }
  bursts.update(dt);
  talk.tick(real); hud.tick(real);
  shade.update(); crew.update(real);
  // the traffic lights: green 9 s, amber 2 s, red 9 s (the two sides together)
  { const c = t % 20, on = c < 9 ? 2 : c < 11 ? 1 : 0; for (const lens of street.signals) lens.forEach((m, i) => m.material.color.copy(i === on ? m.userData.on : LENS_OFF)); }
  rain.uniforms.uT.value = t; rain.uniforms.uCam.value.copy(camera.position);
  renderer.info.reset();
  post.render(t);
  frames += 1; acc += real;
  if (acc >= 0.5) {
    const fps = frames / acc, info = renderer.info.render;
    hudStats.textContent = `${Math.round(fps)} fps at ${Math.min(devicePixelRatio, dprCap).toFixed(2)}x. ${info.triangles.toLocaleString('en')} triangles. ${info.calls} draw calls.`;
    if (begun && !document.hidden) {
      slowF = fps < 40 ? slowF + 1 : 0; quick = fps > 58 ? quick + 1 : 0;
      if (slowF >= 2 && dprCap > 0.8) { dprCap = Math.max(0.8, Math.min(devicePixelRatio, dprCap) - 0.15); slowF = 0; resize(); }
      if (quick >= 6 && dprCap < 1.25) { dprCap = Math.min(1.25, dprCap + 0.1); quick = 0; resize(); }
    }
    frames = 0; acc = 0;
  }
});
// E is read here rather than through play.input, whose presses are cleared inside the fixed steps
let pressedE = false;
addEventListener('keydown', (e) => { if (e.code === 'KeyE' && !e.repeat && begun) pressedE = true; });

window.__game = { scene, renderer, camera, street, play, player, partner, office, cleaner, things, talk, begin, found, lines, shot };
loadStep(loadTotal, 'Ready');
if (q.has('play')) begin(); else document.getElementById('press').hidden = false;
