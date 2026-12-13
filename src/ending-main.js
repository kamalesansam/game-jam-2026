import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { juice } from './engine/juice.js';
import { buildSkywalk, SKY_TURN } from './rooms/skywalk.js';
import { makePlay } from './play.js';
import { Actor } from './engine/actor.js';
import { loadPerson, preloadPeople } from './engine/people.js';
import { sound } from './engine/sound.js';
import { music } from './engine/music.js';
import { levelBoot } from './ui/level-boot.js';
import { makePrompts } from './ui/prompt.js';
import { makeHud } from './missions/hud.js';
import { makeTally, mark, people, PEOPLE } from './ui/tally.js';
import { preloadPortraits } from './ui/threadcard.js';
import { makeCredits } from './ui/credits.js';
import { player as me } from './net/player.js';

// The ending (ending.html). Spec: docs/superpowers/specs/2026-12-12-ending-and-save-moments-design.md, part 2.
// The west landing, where the span was. The pebble that started it is still in the threshold: take it (played).
// Then a film: the four you saved have come out behind you, the camera passes their faces and pulls back out through
// the gap into the rain, "Everyone made it", the title, and the credits (src/ui/credits.js, from CREDITS.md).
// Nobody can be missing: a death always rolls the night back, so reaching this page means everyone was saved.
// ?film skips the walk. ?credits goes straight to the roll.
levelBoot('the landing');
preloadPeople(['sam', 'tanu', 'grace', 'joel', 'frank', 'claire']);
preloadPortraits();

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x060a10, 0.02);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);

let loadTotal = 4;
const loadStep = (done, label) => window.dispatchEvent(new CustomEvent('bat:load', { detail: { done, total: loadTotal, label } }));
const room = await buildSkywalk(renderer, (n, total) => { loadTotal = total + 3; loadStep(n, 'Loading the landing'); });
scene.background = room.sky;
SKY_TURN.value = Number(room.look.skyTurn || 0);
scene.backgroundRotation.y = SKY_TURN.value;
scene.environment = room.env; scene.environmentIntensity = room.look.env ?? 0.7;
renderer.toneMappingExposure = room.look.exposure ?? 1;
if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
scene.add(room.group);

// the span is in the street. What is left is the west landing, open to the rain, and the gap.
const EDGE = -5.05;                      // where the landing stops
const PEBBLE = [-5.3, 0.02, 0.25];       // still in the threshold
const pebble = room.parts.sw_pebble;
if (pebble) { room.group.attach(pebble); pebble.position.fromArray(PEBBLE); pebble.visible = true; }
room.span.visible = false;
// the span's lamps went with it. The people are lit by the portal's warm strips behind them and the city in front.
const warmLight = new THREE.PointLight(0xffc58a, 12, 8, 2); warmLight.position.set(-6.1, 2.75, 0); room.group.add(warmLight);
for (const z of [-1.55, 1.55]) { const l = new THREE.PointLight(0xffd6a8, 4.5, 4.5, 2); l.position.set(-5.25, 2.1, z); room.group.add(l); }   // the two leads stand at the ends of the line, furthest from the strips
const cityLight = new THREE.PointLight(0x9fc0ff, 7, 9, 2); cityLight.position.set(-3.6, 2.2, 0.4); room.group.add(cityLight);
const pebbleLight = new THREE.SpotLight(0xffe0bc, 3, 2.5, 0.5, 0.6, 2); pebbleLight.position.set(PEBBLE[0] - 0.3, 1.2, PEBBLE[2] + 0.2); pebbleLight.target.position.fromArray(PEBBLE); room.group.add(pebbleLight, pebbleLight.target);
room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; });   // the light is baked in: only people cast live shadows

const post = makePost(renderer, scene, camera, room.look.post || {});
juice.attach({ camera, post, scene });   // the game feel (src/engine/juice.js): here, the walk to the edge and the keys
function resize() {
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio, 1.25);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// the landing is the whole world here: a rail of air at the edge keeps everyone off the drop
room.data.spots = { start_a: [-6.4, 0, 0.35], start_b: [-6.0, 0, -0.75] };
room.data.colliders.push({ half: [0.06, 1.4, 1.9], pos: [EDGE + 0.12, 1.4, 0], rotY: 0 });
loadStep(loadTotal - 3, 'Waking the people');
const play = await makePlay({ canvas, camera, room, scene });
juice.attach({ play });
const player = play.player;
const mk = async (id, x, z, facing) => {
  const a = new Actor(id, play.physics, x, z);
  const p = await loadPerson(id); a.setModel(p.model, p.clips, p.height); a.id = id; a.ghost = true;
  scene.add(a.root); play.actors.push(a); a.teleport(x, z, facing); return a;
};
const EAST = Math.PI / 2;
player.teleport(room.data.spots.start_a[0], room.data.spots.start_a[2], EAST);
const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', room.data.spots.start_b[0], room.data.spots.start_b[2], EAST);
loadStep(loadTotal - 2, 'Bringing everyone up');
// the four: where each stands at the end, and the doorway they step out of
// two short rows across the landing, looking out at the gap: the four at the doors, the leads a step ahead at the ends
const FOUR = [['grace', -6.4, -0.78], ['joel', -6.5, -0.26], ['frank', -6.5, 0.26], ['claire', -6.4, 0.78]];
const LEADS = { player: [-5.75, 1.08], partner: [-5.75, -1.08] };   // inside the walls the lead's own body is held by (z within 1.1)
const four = [];
for (const [id, x, z] of FOUR) { const a = await mk(id, x - 0.75, z * 0.8, EAST); a.root.visible = false; four.push({ a, x, z }); }
loadStep(loadTotal - 1, 'Almost there');

const hud = makeHud(camera), prompts = makePrompts(camera), tally = makeTally();
const lineEl = document.getElementById('end-line'), black = document.getElementById('end-black');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
// the times on the night's clock, unless a level wrote its own (src/ui/tally.js)
const TIMES = { sam: '11:11 PM', tanu: '11:11 PM', grace: '11:14 PM', joel: '11:16 PM', frank: '11:18 PM', claire: '11:20 PM' };
const saved = people();
for (const p of PEOPLE) mark(p.id, saved[p.id + 'At'] || TIMES[p.id]);
const credits = makeCredits({
  by: me.name,   // the credits name the player who saved the six (never spoken, only written)
  cast: PEOPLE.map((p) => ({ id: p.id, name: p.name, time: saved[p.id + 'At'] || TIMES[p.id] })),
  team: [['Made by', 'Sam Kamalesan, Tanushka V'], ['Code, scenes and sound', 'Claude, under their direction']],   // (the owner's wording, as on the menu's credits screen)
  onAgain: () => { try { localStorage.removeItem('bat.people'); } catch { /* nothing kept */ } location.assign('/skywalk.html?play'); },
  onMenu: () => location.assign('/'),
});

// ---- the film: fixed shots that move, one after another. Each: [from, to, pos0, pos1, look0, look1, fov0, fov1]
const SHOTS = [
  [0.0, 2.4, [-4.9, 0.2, 0.78], [-5.0, 0.15, 0.66], [-5.3, 0.03, 0.25], [-5.3, 0.03, 0.25], 30, 27],           // the pebble, close; the lead steps up behind it
  [2.4, 9.0, [-4.6, 1.0, 0.5], [-3.9, 1.58, 0.0], [-5.9, 1.15, 0.0], [-6.2, 1.3, 0.0], 46, 54],                 // up and back: they are all there, looking out
  [9.0, 15.0, [-4.6, 1.5, -1.0], [-4.6, 1.5, 1.0], [-6.2, 1.5, -1.1], [-6.2, 1.5, 1.1], 30, 30],              // along the six faces
  [15.0, 27.0, [-4.3, 1.68, 0.2], [5.6, 2.3, 0.5], [-6.1, 1.3, 0], [-6.1, 1.25, 0], 46, 24],                     // back across the gap to the east door, where level 1 ended
];
const FILM = { pebbleGone: 2.4, fourOut: 2.4, line: 19.0, black: 26.0, title: 27.5, credits: 32.0 };
const ease = (k) => k * k * (3 - 2 * k), clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const st = { phase: 'off', t: 0 };

function enter(phase) {
  st.phase = phase; st.t = 0;
  if (phase === 'walk') {
    play.cinema = null; player.locked = false; music.play('skywalk'); sound.bed('rain', true);
    play.follow.yaw = EAST; play.follow.pitch = -0.1;   // looking out at the gap
    hud.tip('The pebble is still in the threshold.', 7);
  }
  if (phase === 'film') {
    prompts.hide(); hud.tip('', 0.01); player.locked = true; play.input.release?.();
    music.play('lift');   // the slow piano: the only calm music in the building
    player.teleport(PEBBLE[0] - 1.1, PEBBLE[2] + 0.05, EAST); partner.teleport(PEBBLE[0] - 0.9, PEBBLE[2] - 0.9, EAST);
    for (const f of four) { f.a.root.visible = false; f.a.teleport(f.x - 0.75, f.z * 0.8, EAST); }
    if (pebble) pebble.visible = true;
  }
  if (phase === 'credits') { location.assign('/outro.html'); }   // no end credits roll (owner, 13 Dec): after the title, Sky's outro (everyone thanks the leads), then home
}

function stepFilm(dt) {
  const t = st.t;
  if (pebble && t >= FILM.pebbleGone) pebble.visible = false;
  if (t >= FILM.fourOut) for (const f of four) { f.a.root.visible = true; const k = clamp((t - FILM.fourOut) / 2.2); f.a.glide(f.x - 0.75 * (1 - k), f.z * (0.8 + 0.2 * k), dt); if (k >= 1) f.a.face(f.x + 5, f.z, dt); }
  // the lead walks up to the pebble; once it is in a pocket the two of them take the ends of the line
  if (t < FILM.pebbleGone) player.glide(Math.min(PEBBLE[0] - 0.42, player.pos.x + 0.5 * dt), player.pos.z, dt);
  else for (const [a, [x, z]] of [[player, LEADS.player], [partner, LEADS.partner]]) {
    const dx = x - a.pos.x, dz = z - a.pos.z, d = Math.hypot(dx, dz), step = Math.min(d, 0.85 * dt);
    if (d > 0.03 && t < FILM.pebbleGone + 4) a.glide(a.pos.x + dx / d * step, a.pos.z + dz / d * step, dt); else { a.moving = 0; a.face(a.pos.x + 5, a.pos.z, dt); }
  }
  if (t < FILM.fourOut + dt && t >= FILM.fourOut) for (const f of four) window.dispatchEvent(new CustomEvent('bat:react', { detail: { actor: f.a, expression: 'calm', secs: 20 } }));
  const s = SHOTS.find((x) => t < x[1]) || SHOTS[SHOTS.length - 1];
  const k = ease(clamp((t - s[0]) / (s[1] - s[0])));
  play.cinema = { pos: mix(s[2], s[3], k), look: mix(s[4], s[5], k) };
  const fov = s[6] + (s[7] - s[6]) * k; if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (t >= FILM.line && t < FILM.black) { lineEl.classList.remove('title'); lineEl.innerHTML = 'Everyone made it.'; lineEl.classList.add('on'); }
  if (t >= FILM.black) black.classList.add('on');
  if (t >= FILM.black && t < FILM.title) lineEl.classList.remove('on');
  if (t >= FILM.title && t < FILM.credits) { lineEl.classList.add('title'); lineEl.innerHTML = 'By a Thread<small>The pebble is in your pocket</small>'; lineEl.classList.add('on'); }
  if (t >= FILM.credits) { lineEl.classList.remove('on'); enter('credits'); }
}

prompts.set([{ id: 'pebble', name: 'Pebble', action: 'Take', at: [PEBBLE[0], 0.12, PEBBLE[2]], reach: 1.3, when: () => st.phase === 'walk' }]);
play.hooks ||= [];
play.hooks.push((dt) => {
  if (st.phase === 'off') return;
  st.t += dt;
  if (st.phase === 'walk') {
    const it = prompts.update(player.pos);
    if (it && play.input.hit('KeyE')) enter('film');
  } else if (st.phase === 'film') {
    if (st.t > 1 && st.t < FILM.black && (play.input.hit('Enter'))) st.t = FILM.black;   // Enter skips the film, never the credits' start
    stepFilm(dt);
  }
});

function begin() {
  if (play.active) return;
  play.start(); play.input.lock();
  document.getElementById('press').hidden = true;
  enter(q.has('credits') ? 'credits' : q.has('film') ? 'film' : 'walk');
  if (q.has('credits')) { black.classList.add('cut', 'on'); }
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !play.active) return begin();
  if ((e.key === 'm' || e.key === 'M') && st.phase === 'credits' && credits.done) location.assign('/');
});
canvas.addEventListener('click', () => { if (!play.active) begin(); else if (st.phase === 'walk') play.input.lock(); });
const small = () => { document.getElementById('small').hidden = window.innerWidth >= 900; };
window.addEventListener('resize', small); small();
function applySettings(v) {
  v = { master: 80, effects: 80, sensitivity: 50, ...(v || {}) };
  sound.volume((v.master / 100) * (v.effects / 100) * 0.9);
  play.follow.sens = 0.0008 + (v.sensitivity / 100) * 0.0032;
}
window.addEventListener('bat:settings', (e) => applySettings(e.detail));
try { applySettings(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null')); } catch { applySettings(null); }
// reaching the ending is kept, so the menu can offer it again
try { const v = JSON.parse(localStorage.getItem('bat.saved') || '[]'); const done = Array.isArray(v) ? v : []; if (!done.includes('end')) localStorage.setItem('bat.saved', JSON.stringify([...done, 'end'])); } catch { /* storage off */ }
me.sync();

// the waiting view: the gap, from the landing
camera.position.set(-6.6, 1.6, 0.9); camera.lookAt(2, 1.0, -0.3);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta(), t = clock.elapsedTime;
  room.tick(t, camera);
  if (play.active) { play.update(dt * juice.scale); hud.tick(dt, new THREE.Vector3()); credits.tick(dt); }
  post.render(t, dt);
});
window.__game = { scene, renderer, camera, room, post, play, st, enter, begin, credits, tally, four, partner, FILM, stepFilm };
loadStep(loadTotal, 'Ready');
if (q.has('play') || q.has('film') || q.has('credits')) begin(); else document.getElementById('press').hidden = false;
