// The title intro: the first thing a visit shows, before the home screen. About 16 seconds, black, red and silver.
//  1. a trailer: hard cuts of the game's own rooms and people, each one a small thing going wrong (a drip, a spark, a
//     loose sign), with a word slammed over some of them. The cuts are the game's premonition films rendered to
//     public/home/intro/reel.mp4 (tools/intro/), so they cost one video decode, not five rooms.
//  2. Sam walks in from the left, Tanu from the right, they meet in the middle and high five; the slap sends a red
//     thread up out of their hands.
//  3. "By a Thread" lands in a gothic face (UnifrakturCook, OFL) in silver, with the red thread under it.
//  4. The letters turn into windows onto the lobby, and the camera falls into one of them until the lobby fills the
//     screen.
//
// It is its own overlay with its own small scene. It waits for the loading screen to finish (the game's heavy
// start-up would stall it), then plays over the home screen, so the start-up code is untouched: index.html only
// loads this file. The leads are fetched and their shaders compiled during the loading screen. It plays once per browser session
// (sessionStorage bat.titleIntro), never on a level page or with ?noboot / ?nointro, and Esc, Enter, Space or a
// click skips it (the first click only turns the sound on if the browser held it back).
// As it lets go of the screen it starts the lobby's music (src/engine/music.js); on a visit with no intro the lobby's
// music starts at once, and a watch starts it if the intro ever goes without ending properly. Its own score and
// effects follow the game's volume settings and the music switch, and ?nomusic keeps them silent too.
// The leads are the game's own models (public/characters/sam.glb, tanu.glb) with their walk and idle clips; the
// high five is posed over the clips here with a two-bone reach, in world terms, so it holds for any Bip01 skeleton.
// Sounds: public/sfx/intro_slap.ogg and intro_hit.ogg (Kenney Impact Sounds, CC0), see CREDITS.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Natural, keepBind } from '../engine/natural.js';
import { HairSway } from '../engine/hairsway.js';
import { music as score } from '../engine/music.js';
import { TITLE_PATH } from './title-intro-path.js';
import './title-intro.css';

const RED = 0xd8392b;   // the game's accent (--accent in src/style.css)
// the timeline, in seconds of intro time
// the high five and title, in seconds after the trailer ends
const T = { walkEnd: 2.3, raise: 2.35, hit: 3.1, title: 3.4, reveal: 6.4, end: 8.8 };
const REEL = '/home/intro/reel.mp4';
// the trailer's words, in seconds of the reel, and its cuts (each gets a thump)
const WORDS = [[1.21, 'One drip.'], [2.67, 'One spark.'], [4.58, 'One loose sign.'], [6.21, 'And the night comes down.']];
const VB = [1600, 900];   // the title's own drawing space (an SVG viewBox), scaled to cover the window
const STOP = 0.37;       // each lead stops this far from the middle
const BRAKE = 0.45;      // and brakes over the last 0.45 m; where each starts follows from their walk's pace

const q = new URLSearchParams(location.search);
const debug = q.has('introdebug');
function wanted() {
  if (debug) return true;
  if (q.has('noboot') || q.has('nointro') || q.has('level') || q.has('still')) return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try { return !sessionStorage.getItem('bat.titleIntro'); } catch { return true; }
}

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));

// the lobby's own music. index.html is also the kitchen's page (?level=2 and the check flags): no lobby there, and
// none while a check holds the intro still (?introdebug alone). ?introdebug&introplay replays the intro for someone
// watching, so it ends in the lobby's music like any visit.
const HELD = debug && !q.has('introplay');
const LOBBY = !HELD && !['level', 'noboot', 'nofilm', 'view', 'stats', 'still'].some((k) => q.has(k));
const MUTE = q.has('nomusic');   // silent checks: the intro's own score and effects stay off as well
let lobbyBy = '';                // what started the lobby's music (checks read window.__titleIntroLobby)
function lobby(by) {
  if (!LOBBY || lobbyBy) return;
  lobbyBy = by; window.__titleIntroLobby = by;
  try { score.play('lobby'); } catch (e) { console.error(e); }
}

if (!wanted()) lobby('no intro');
else {
  try { start(); } catch (e) {   // the intro could not be set up: the home screen shows without it
    console.error('[title intro]', e);
    document.getElementById('title-intro')?.remove(); window.__titleIntroOn = false;
    lobby('intro failed');
  }
  // The net under all of it: once the loading screen has gone and the intro is not on screen, the lobby is what the
  // player sees, so its music plays and its 3D draws, whatever became of the intro.
  if (LOBBY) {
    const watch = setInterval(() => {
      if (lobbyBy) { clearInterval(watch); return; }
      const boot = document.getElementById('boot'), r = document.getElementById('title-intro');
      const loading = !!boot && boot.isConnected && !boot.classList.contains('leaving');
      const up = !!r && r.isConnected && !r.hidden && !r.classList.contains('gone');
      if (loading || up) return;
      console.warn('[title intro] the intro went without starting the lobby music: started by the watch');
      window.__titleIntroOn = false; lobby('watch');
    }, 500);
  }
}

function start() {
  try { sessionStorage.setItem('bat.titleIntro', '1'); } catch { /* storage off */ }
  // ------------------------------------------------------------------ the overlay
  const root = document.createElement('div');
  root.id = 'title-intro';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'By a Thread. Sam and Tanu meet and high five.');
  root.innerHTML = `
    <canvas class="ti-stage" aria-hidden="true"></canvas>
    <div class="ti-vignette" aria-hidden="true"></div>
    <div class="ti-flash" aria-hidden="true"></div>
    <video class="ti-reel" muted playsinline preload="auto" src="${REEL}" aria-hidden="true"></video>
    <p class="ti-word" aria-hidden="true"></p>
    <svg class="ti-title" viewBox="0 0 ${VB[0]} ${VB[1]}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id="ti-silver" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" /><stop offset="0.38" stop-color="#d9dce2" /><stop offset="0.52" stop-color="#8e939c" />
          <stop offset="0.64" stop-color="#f1f2f4" /><stop offset="1" stop-color="#7d828b" />
        </linearGradient>
        <filter id="ti-glow" x="-10%" y="-30%" width="120%" height="160%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="b" /><feFlood flood-color="#d8392b" flood-opacity="0.55" />
          <feComposite in2="b" operator="in" result="g" /><feMerge><feMergeNode in="g" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <mask id="ti-holes" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000">
          <rect x="-100000" y="-100000" width="200000" height="200000" fill="#fff" />
          <g class="ti-zoom"><path d="${TITLE_PATH}" fill="#000" /></g>
        </mask>
      </defs>
      <rect class="ti-black" x="-100000" y="-100000" width="200000" height="200000" fill="#030304" mask="url(#ti-holes)" />
      <g class="ti-zoom ti-silver">
        <path d="${TITLE_PATH}" fill="url(#ti-silver)" filter="url(#ti-glow)" />
        <path class="ti-thread" d="M330 312 C390 312 410 292 470 292 S560 320 620 320 S720 288 780 288 S870 318 930 318 S1030 296 1090 294 S1220 306 1270 304" />
      </g>
      <g class="ti-zoom"><path class="ti-edge" d="${TITLE_PATH}" /></g>
      <text class="ti-tag" x="800" y="385">EVERY DISASTER STARTS SMALL</text>
    </svg>
    <p class="ti-skip" aria-hidden="true"><span class="ti-key">Esc</span> Skip</p>
    <p class="ti-sound" aria-hidden="true">Click for sound</p>`;
  root.hidden = true;
  document.body.append(root);
  window.__titleIntroOn = true;   // the live lobby (src/ui/lobby3d.js) skips drawing while this is up, so the two don't share the graphics card
  const canvas = root.querySelector('canvas');
  const flashEl = root.querySelector('.ti-flash');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch { root.remove(); window.__titleIntroOn = false; lobby('no 3D'); return; }   // no 3D on this machine: straight to the home screen
  renderer.setPixelRatio(1);   // the game is loading underneath: keep the intro light so it runs on laptop graphics
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // ------------------------------------------------------------------ sound
  let ctx = null; const bufs = {};
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* no audio */ }
  // how loud: mix.fx for the slap and the thumps, mix.score for the music. levels() below sets both from the Settings
  // screen's Volume and Effects and from the music's own volume and switch (src/engine/music.js).
  const mix = { fx: 0.8, score: 0.56 };
  if (ctx) for (const n of ['intro_slap', 'intro_hit']) {
    fetch(`/sfx/${n}.ogg`).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { bufs[n] = b; }).catch(() => {});
  }
  function play(n, gain = 1, rate = 1) {
    if (MUTE || !ctx || ctx.state !== 'running' || !bufs[n]) return;
    const s = ctx.createBufferSource(); s.buffer = bufs[n]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain * mix.fx; s.connect(g).connect(ctx.destination); s.start();
  }
  // the score: a cut of "Volatile Reaction" (Kevin MacLeod, CC BY 4.0) whose full entry lands on the high five.
  // It follows the intro's own clock: if sound is only unlocked part way, it joins at the right bar.
  const MUSIC_HIT = 11.1;   // seconds into the cut where the orchestra comes in (= the reel's 8.0 s + T.hit)
  let music = null, musicGain = null, musicFading = false;
  function levels(s) {
    if (!s) { try { s = window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null'); } catch { s = null; } }
    const pct = (v, d) => (Number.isFinite(v) ? clamp01(v / 100) : d);
    const master = pct(s && s.master, 0.8);
    mix.fx = master * pct(s && s.effects, 0.8) * 1.25;
    mix.score = score.enabled() ? 0.7 * master * score.volume() / 0.6 : 0;
    if (musicGain && !musicFading) {
      const g = musicGain.gain, now = ctx.currentTime;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else g.cancelScheduledValues(now);
      g.setTargetAtTime(Math.max(0.0001, mix.score), now, 0.08);
    }
  }
  const onSettings = (e) => levels(e.detail);
  levels(); addEventListener('bat:settings', onSettings);
  const scoreOff = score.onChange(() => levels());
  if (ctx) fetch('/sfx/intro_music.ogg').then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { bufs.music = b; }).catch(() => {});
  function musicAt(sec) {   // sec: where the intro is now, in seconds from its first frame
    if (MUTE || music || !ctx || ctx.state !== 'running' || !bufs.music || sec >= bufs.music.duration - 1) return;
    music = ctx.createBufferSource(); music.buffer = bufs.music;
    musicGain = ctx.createGain(); musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, mix.score), ctx.currentTime + (sec < 0.3 ? 0.05 : 0.4));
    music.connect(musicGain).connect(ctx.destination); music.start(0, Math.max(0, sec));
  }
  function musicOut(secs) {
    if (!music) return;
    musicFading = true;
    try { musicGain.gain.cancelScheduledValues(ctx.currentTime); musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), ctx.currentTime);
      musicGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + secs); music.stop(ctx.currentTime + secs + 0.05); } catch { /* already stopped */ }
  }
  // a low swell under the walk-in: filtered noise, felt more than heard
  function swell() {
    if (MUTE || !ctx || ctx.state !== 'running') return;
    const len = ctx.sampleRate * 3.2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(90, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + 3.0);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.22 * mix.fx), ctx.currentTime + 2.9); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 3.2);
    s.connect(f).connect(g).connect(ctx.destination); s.start();
  }

  // ------------------------------------------------------------------ the scene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030304);
  scene.fog = new THREE.Fog(0x030304, 6, 16);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.28;
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 60);

  // a black mirror floor: the leads and the red light reflect in it, darkened
  const mirror = new Reflector(new THREE.CircleGeometry(14, 64), { textureWidth: 512, textureHeight: 512, color: 0x3a3a40, clipBias: 0.003 });
  mirror.rotation.x = -Math.PI / 2;
  scene.add(mirror);
  // a dark glaze over it, fading out from the middle, so the reflection sits in a pool of light
  const glaze = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uRed: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vP; uniform float uRed;
      void main(){ float r = length(vP * vec2(0.75, 1.6));
        float a = mix(0.55, 0.985, smoothstep(0.6, 5.5, r));
        vec3 c = mix(vec3(0.0), vec3(0.85,0.12,0.08), uRed * (1.0 - smoothstep(0.0, 3.5, r)) * 0.35);
        gl_FragColor = vec4(c, a); }`,
  }));
  glaze.rotation.x = -Math.PI / 2; glaze.position.y = 0.002; scene.add(glaze);

  // behind them: a wall of dark with a red glow low on the horizon and thin red light bars
  const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 14), new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uGlow: { value: 0 } }, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec2 vU; uniform float uT, uGlow;
      void main(){ vec2 p = vU - vec2(0.5, 0.0);
        float horizon = exp(-pow((vU.y - 0.06) * 9.0, 2.0)) * exp(-pow(p.x * 2.6, 2.0));
        float bars = 0.0;
        for (int i = 0; i < 9; i++) { float x = (float(i) - 4.0) * 0.055; float w = 0.0016 + 0.0008 * mod(float(i), 3.0);
          bars += smoothstep(w, 0.0, abs(p.x - x)) * smoothstep(0.75, 0.05, vU.y) * (0.55 + 0.45 * sin(uT * 0.8 + float(i) * 1.7)); }
        vec3 red = vec3(0.85, 0.13, 0.09);
        vec3 c = red * (horizon * (0.55 + uGlow * 1.6) + bars * 0.22 * (0.5 + uGlow));
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  back.position.set(0, 4.2, -7.5); scene.add(back);

  // lights: a silver key from the front, red rims from behind each lead, a cold top light
  scene.add(new THREE.HemisphereLight(0x8890a0, 0x100404, 0.35));
  const key = new THREE.SpotLight(0xdfe6f2, 38, 14, 0.55, 0.7, 1.6); key.position.set(0.6, 3.6, 4.2); key.target.position.set(0, 1.1, 0); scene.add(key, key.target);
  const rimL = new THREE.SpotLight(RED, 70, 10, 0.6, 0.6, 1.6); rimL.position.set(-2.6, 2.4, -2.2); rimL.target.position.set(-0.4, 1.2, 0); scene.add(rimL, rimL.target);
  const rimR = new THREE.SpotLight(RED, 70, 10, 0.6, 0.6, 1.6); rimR.position.set(2.6, 2.4, -2.2); rimR.target.position.set(0.4, 1.2, 0); scene.add(rimR, rimR.target);
  const top = new THREE.SpotLight(0xffffff, 18, 9, 0.35, 0.8, 1.5); top.position.set(0, 5.2, 0.6); top.target.position.set(0, 0, 0); scene.add(top, top.target);
  const burst = new THREE.PointLight(0xff3a24, 0, 5, 1.6); scene.add(burst);

  // the thread on the floor between them: a thin red line that wakes as they close in and flares on the slap
  const threadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(2.2), transparent: true, opacity: 0, toneMapped: false });
  const thread = new THREE.Mesh(new THREE.BoxGeometry(1, 0.006, 0.006), threadMat);
  thread.position.y = 0.006; scene.add(thread);

  // the red thread that shoots up out of their hands, a ring that runs across the floor, and the sparks
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(3), transparent: true, opacity: 0, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8, 1, true), beamMat); scene.add(beam);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(2), transparent: true, opacity: 0, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 96), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
  const N = 260, sparkPos = new Float32Array(N * 3), sparkVel = new Float32Array(N * 3), sparkCol = new Float32Array(N * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparkMat = new THREE.PointsMaterial({ size: 0.035, vertexColors: true, transparent: true, opacity: 0, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending, map: dot() });
  const sparks = new THREE.Points(sparkGeo, sparkMat); sparks.frustumCulled = false; scene.add(sparks);
  // silver dust hanging in the light
  const D = 220, dustPos = new Float32Array(D * 3);
  for (let i = 0; i < D; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 9; dustPos[i * 3 + 1] = Math.random() * 3.6; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 5 - 0.5; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.012, color: 0xc8ccd6, transparent: true, opacity: 0.45, depthWrite: false, map: dot() }));
  scene.add(dust);

  function dot() {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 32, 32);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // post: bloom so the red reads as light
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.5, 0.5, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    camera.aspect = w / h;
    // keep both leads and the title in frame on a narrow window
    camera.fov = w / h < 1.4 ? 30 * (1.4 / (w / h)) ** 0.8 : 30;
    camera.updateProjectionMatrix();
  }
  resize(); addEventListener('resize', resize);

  // ------------------------------------------------------------------ the leads
  const leads = [];
  const loader = new GLTFLoader();
  const ready = Promise.all([
    loader.loadAsync('/characters/sam.glb').then((g) => makeLead(g, -1)),
    loader.loadAsync('/characters/tanu.glb').then((g) => makeLead(g, 1)),
  ]).then((l) => { leads.push(...l); thread.scale.x = 0.001; }).catch((e) => { console.warn('title intro: leads did not load', e); });

  // side -1 comes in from the left (Sam) and raises the left hand; side 1 from the right (Tanu) and raises the right:
  // both are the far-side hands, so no arm crosses a face and the slap happens in the clear space above, between their heads
  function makeLead(gltf, side) {
    const model = gltf.scene;
    keepBind(model);
    model.traverse((m) => { if (m.isMesh) { m.frustumCulled = false; } });
    const root = new THREE.Group(); root.add(model); scene.add(root);
    root.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;   // the model faces +z: turn it toward the middle
    // where the face points, in the head bone's own terms, read from the bind pose (the model faces +z there)
    root.updateMatrixWorld(true);
    const headBone = model.getObjectByName('Bip01_Head') || model.getObjectByName('Bip01 Head');
    const faceLocal = headBone ? new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion).applyQuaternion(headBone.getWorldQuaternion(new THREE.Quaternion()).invert()) : null;
    const mixer = new THREE.AnimationMixer(model);
    const clip = (re) => gltf.animations.find((c) => re.test(c.name));
    const walk = mixer.clipAction(clip(/walk/i)), idle = mixer.clipAction(clip(/idle/i) || clip(/walk/i));
    walk.play(); idle.play(); idle.time = 2 + Math.random() * 3;
    const B = {}; model.traverse((o) => { if (o.isBone) B[o.name.replace(/[ .]/g, '_')] = o; });
    const s = side < 0 ? 'L' : 'R';
    const arm = { upper: B[`Bip01_${s}_UpperArm`], fore: B[`Bip01_${s}_Forearm`], hand: B[`Bip01_${s}_Hand`], mid: B[`Bip01_${s}_Finger2`] || B[`Bip01_${s}_Finger1`],
      fingers: Object.keys(B).filter((n) => n.startsWith(`Bip01_${s}_Finger`)).map((n) => B[n]) };
    const body = { spine: B.Bip01_Spine1, chest: B.Bip01_Spine2, head: B.Bip01_Head, neck: B.Bip01_Neck };
    const lead = { faceLocal, side, root, model, mixer, walk, idle, arm, body, life: new Natural(model), sway: new HairSway(model), speed: 1.3, x: 0, start: 3 };
    // the walk's pace: how far the ground moves under a planted foot in one cycle, so the feet do not slide
    lead.speed = gait(lead) || 1.3;
    // start where the walk, at its own pace, brings them to their mark at walkEnd
    lead.start = STOP + BRAKE + lead.speed * Math.max(0, T.walkEnd - 2 * BRAKE / lead.speed);
    lead.x = side * lead.start;
    root.position.set(lead.x, 0, 0);
    return lead;
  }

  function gait(lead) {
    const { model, mixer, walk, idle, root } = lead;
    const feet = ['Bip01_L_Foot', 'Bip01_R_Foot'].map((n) => model.getObjectByName(n) || model.getObjectByName(n.replace(/_/g, ' ')));
    if (feet.some((f) => !f)) return 0;
    idle.setEffectiveWeight(0); walk.setEffectiveWeight(1);
    const dur = walk.getClip().duration, n = 40, pts = [[], []], v = new THREE.Vector3();
    const ry = root.rotation.y; root.rotation.y = 0; root.position.set(0, 0, 0);
    for (let i = 0; i <= n; i++) { walk.time = (i / n) * dur; mixer.update(0); root.updateMatrixWorld(true); feet.forEach((f, k) => pts[k].push(root.worldToLocal(f.getWorldPosition(v.clone())))); }
    root.rotation.y = ry;
    const sp = [];
    for (const P of pts) { const low = Math.min(...P.map((p) => p.y)); for (let i = 0; i < n; i++) if (P[i].y < low + 0.03 && P[i + 1].y < low + 0.03) sp.push(-(P[i + 1].z - P[i].z) * n / dur); }
    sp.sort((a, b) => a - b);
    const g = sp.length ? sp[sp.length >> 1] : 0;
    walk.time = 0;
    return g > 0.4 && g < 2.5 ? g : 0;
  }

  // ------------------------------------------------------------------ the high five pose
  const V = () => new THREE.Vector3();
  const tS = V(), tE = V(), tH = V(), tM = V(), tA = V(), tB = V(), tP = V(), qA = new THREE.Quaternion(), qP = new THREE.Quaternion(), qI = new THREE.Quaternion();
  function turnWorld(bone, qWorld, w) {
    if (w < 1) qWorld = qA.copy(qI).slerp(qWorld, w);
    bone.parent.getWorldQuaternion(qP);
    const local = new THREE.Quaternion().copy(qP).invert().multiply(qWorld).multiply(qP);
    bone.quaternion.premultiply(local);
    bone.updateMatrixWorld(true);
  }
  // reach the wrist to `target` with the elbow bent down and out, and point the hand up at the partner
  function reach(lead, target, w) {
    const { upper, fore, hand, mid } = lead.arm;
    if (!upper || !fore || !hand || w <= 0) return;
    upper.getWorldPosition(tS); fore.getWorldPosition(tE); hand.getWorldPosition(tH);
    const a = tS.distanceTo(tE), b = tE.distanceTo(tH);
    const to = tA.copy(target).sub(tS); let d = to.length();
    d = Math.min(Math.max(d, Math.abs(a - b) + 0.02), a + b - 0.005); to.normalize();
    const goal = tB.copy(tS).addScaledVector(to, d);
    // the elbow: down, out to the camera side and a little back
    const pole = tP.set(0, -1, 0).addScaledVector(new THREE.Vector3(0, 0, -1), 0.6).addScaledVector(new THREE.Vector3(lead.side, 0, 0), 0.5);
    pole.addScaledVector(to, -pole.dot(to)).normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const elbow = new THREE.Vector3().copy(tS).addScaledVector(to, a * cosA).addScaledVector(pole, a * sinA);
    turnWorld(upper, new THREE.Quaternion().setFromUnitVectors(tA.copy(tE).sub(tS).normalize(), tM.copy(elbow).sub(tS).normalize()), w);
    fore.getWorldPosition(tE); hand.getWorldPosition(tH);
    turnWorld(fore, new THREE.Quaternion().setFromUnitVectors(tA.copy(tH).sub(tE).normalize(), tM.copy(goal).sub(tE).normalize()), w);
    if (mid) {   // the hand points up and toward the partner, fingers open
      hand.getWorldPosition(tH); mid.getWorldPosition(tM);
      const want = new THREE.Vector3(-lead.side * 0.5, 1, -0.1).normalize();
      turnWorld(hand, new THREE.Quaternion().setFromUnitVectors(tM.sub(tH).normalize(), want), w * 0.85);
    }
    for (const f of lead.arm.fingers) if (f.userData.bindQ) { f.quaternion.slerp(f.userData.bindQ, w * 0.8); f.updateMatrixWorld(true); }
  }

  // ------------------------------------------------------------------ the timeline
  const contact = new THREE.Vector3(0, 1.9, -0.12);
  let t = 0, hitDone = false, titleDone = false, slow = 1, shake = 0, swelled = false, ended = false;
  const titleEl = root.querySelector('.ti-title');

  function sparksAt(p) {
    for (let i = 0; i < N; i++) {
      sparkPos.set([p.x, p.y, p.z], i * 3);
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), sp = 0.8 + Math.random() * 3.2;
      sparkVel.set([r * Math.cos(th) * sp, u * sp * 0.8 + 0.8, r * Math.sin(th) * sp * 0.6], i * 3);
      const white = Math.random() < 0.3;
      sparkCol.set(white ? [2.4, 2.2, 2.1] : [2.6, 0.35 + Math.random() * 0.3, 0.18], i * 3);
    }
    sparkGeo.attributes.position.needsUpdate = true; sparkGeo.attributes.color.needsUpdate = true;
  }

  function step(dt) {
    t += dt * slow;
    const tt = t;
    // slow motion just after the slap, easing back
    slow = tt > T.hit && tt < T.hit + 0.55 ? 0.28 : tt >= T.hit + 0.55 && tt < T.hit + 1.0 ? 0.28 + (tt - T.hit - 0.55) / 0.45 * 0.72 : 1;
    const ldt = dt * slow;

    // the leads: walk in, slow to a stop, blend into the idle, then the reach
    for (const L of leads) {
      // ground covered at the clip's own pace, braking evenly over the last 0.45 m, timed to stop at walkEnd
      const total = L.start - STOP, brake = BRAKE;
      const cruiseT = (total - brake) / L.speed, brakeT = 2 * brake / L.speed;
      const tw = tt;
      const inBrake = clamp01((tw - cruiseT) / brakeT);
      const covered = tw <= 0 ? 0 : tw < cruiseT ? tw * L.speed : (total - brake) + brake * (1 - (1 - inBrake) ** 2);
      L.x = L.side * (L.start - covered);
      L.root.position.x = L.x;
      const moving = tw > 0 && inBrake < 1;
      const pace = moving ? (tw < cruiseT ? 1 : Math.max(0.15, 1 - inBrake)) : 0;
      const wWalk = moving ? 1 : Math.max(0, L.walk.getEffectiveWeight() - ldt / 0.35);
      L.walk.setEffectiveWeight(wWalk); L.idle.setEffectiveWeight(1 - wWalk);
      L.walk.timeScale = Math.max(pace, 0.15);
      L.mixer.update(ldt);
      L.model.updateMatrixWorld(true);
      L.life.update(1);
      // a lean in toward the partner and a look at them as the hands come up
      const up = ease(span(tt, T.raise, T.hit - 0.05)), down = ease(span(tt, T.hit + 0.9, T.hit + 1.9));
      const w = up * (1 - down);
      if (L.body.chest && w > 0) {
        turnWorld(L.body.chest, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), L.side * 0.07 * w), 1);
      }
      // they look at each other as they close in, and up at the hands for the slap
      const other = leads.find((o) => o !== L);
      if (L.body.head && L.faceLocal && other) {
        const hq = L.body.head.getWorldQuaternion(new THREE.Quaternion());
        const face = L.faceLocal.clone().applyQuaternion(hq);
        const eye = L.body.head.getWorldPosition(new THREE.Vector3());
        const look = new THREE.Vector3(other.x, eye.y + 0.02, 0).sub(eye).normalize().lerp(tB.copy(contact).sub(eye).normalize(), w * 0.6).normalize();
        const turn = new THREE.Quaternion().setFromUnitVectors(face, look);
        const k = 0.75 * ease(span(tt, 0.4, 1.6));
        if (L.body.neck) turnWorld(L.body.neck, turn.clone(), k * 0.4);
        const face2 = L.faceLocal.clone().applyQuaternion(L.body.head.getWorldQuaternion(new THREE.Quaternion()));
        turnWorld(L.body.head, new THREE.Quaternion().setFromUnitVectors(face2, look), k);
      }
      // the hand's path: up and back for the wind-up, then in to the contact point
      const p = ease(span(tt, T.raise, T.hit));
      const back = Math.sin(p * Math.PI) * 0.14;
      const target = new THREE.Vector3(contact.x + L.side * (0.07 + back), contact.y - 0.09 + back * 0.3, contact.z - back * 0.9);
      L.lastTarget = target; reach(L, target, w);
      L.sway.update(ldt);
    }
    // the floor thread runs between them and wakes as they close in
    if (leads.length) {
      const gap = Math.abs(leads[1].x - leads[0].x);
      thread.scale.x = Math.max(0.001, gap - 0.4); thread.position.x = (leads[0].x + leads[1].x) / 2;
    }
    const near = span(tt, 1.0, T.walkEnd);
    threadMat.opacity = 0.15 + 0.6 * near * (tt < T.hit ? 1 : 1 - span(tt, T.hit, T.hit + 0.3));

    // the slap
    if (!hitDone && tt >= T.hit) {
      hitDone = true;
      play('intro_slap', 1.0); play('intro_slap', 0.6, 0.7);
      sparksAt(contact); sparkMat.opacity = 1;
      shake = 1;
      flashEl.classList.add('on'); setTimeout(() => flashEl.classList.remove('on'), 90);
    }
    const sinceHit = tt - T.hit;
    burst.position.copy(contact);
    burst.intensity = hitDone ? 34 * Math.exp(-sinceHit * 4) + 5 * Math.exp(-sinceHit * 0.8) : 0;
    bloom.strength = 0.5 + (hitDone ? 1.0 * Math.exp(-sinceHit * 4) : 0);
    glaze.material.uniforms.uRed.value = hitDone ? Math.exp(-sinceHit * 1.2) : near * 0.3;
    back.material.uniforms.uT.value = tt;
    back.material.uniforms.uGlow.value = hitDone ? 0.4 + Math.exp(-sinceHit * 2) * 1.2 : near * 0.4;
    // the thread shoots up out of their hands
    if (hitDone) {
      const up = ease(span(sinceHit, 0.0, 0.45)), fade = 1 - span(sinceHit, 1.2, 2.4);
      const len = up * 6;
      beam.scale.y = Math.max(0.001, len); beam.position.set(contact.x, contact.y + len / 2, contact.z);
      beamMat.opacity = fade;
      const rr = 0.2 + sinceHit * 3.2; ring.scale.setScalar(rr); ring.position.x = 0; ringMat.opacity = Math.max(0, 0.9 - sinceHit * 0.7);
      // sparks: fall under gravity and slow in the air
      for (let i = 0; i < N; i++) {
        const j = i * 3;
        sparkVel[j + 1] -= 4.5 * ldt; for (let k = 0; k < 3; k++) { sparkVel[j + k] *= 1 - 1.4 * ldt; sparkPos[j + k] += sparkVel[j + k] * ldt; }
        if (sparkPos[j + 1] < 0.01) { sparkPos[j + 1] = 0.01; sparkVel[j + 1] *= -0.3; }
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkMat.opacity = Math.max(0, 1 - sinceHit / 2.2);
    }
    // the title
    if (!titleDone && tt >= T.title) { titleDone = true; titleEl.classList.add('on'); play('intro_hit', 0.6); play('intro_hit', 0.4, 0.6); }
    // the camera: a slow push in from a low wide shot, a lift to frame the title, and the shake
    const c = ease(span(tt, 0, T.hit)), lift = ease(span(tt, T.hit + 0.2, T.reveal));
    // (after the slap it eases back out so they stand whole under the title)
    const camPos = new THREE.Vector3(Math.sin(tt * 0.12) * 0.25, 1.05 + c * 0.25 + lift * 0.2, 7.4 - c * 2.0 + lift * 1.7);
    shake *= Math.exp(-dt * 6);
    camPos.x += (Math.random() - 0.5) * 0.06 * shake; camPos.y += (Math.random() - 0.5) * 0.05 * shake;
    camera.position.copy(camPos);
    camera.lookAt(0, 1.18 + lift * 0.85, 0);
    // dust drifts
    for (let i = 0; i < D; i++) { dustPos[i * 3 + 1] += ldt * 0.03; if (dustPos[i * 3 + 1] > 3.6) dustPos[i * 3 + 1] = 0; }
    dustGeo.attributes.position.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the trailer (the reel) and the reveal
  const reel = root.querySelector('.ti-reel'), wordEl = root.querySelector('.ti-word');
  const zooms = [...root.querySelectorAll('.ti-zoom')], edge = root.querySelector('.ti-edge');
  let m = 0, reelLen = 7.2, wordAt = -1, threeOn = false, revealed = false, zoom = null;
  reel.addEventListener('loadedmetadata', () => { if (reel.duration > 1) reelLen = reel.duration; });
  const reelReady = new Promise((res) => {
    if (reel.readyState >= 3) return res();
    reel.addEventListener('canplaythrough', res, { once: true }); reel.addEventListener('error', res, { once: true });
    setTimeout(res, 6000);
  });
  function stepReel() {
    if (reel.error || !(reel.duration > 0)) { m = Math.max(m, reelLen); return; }   // no reel: straight to the high five
    for (let i = WORDS.length - 1; i >= 0; i--) if (m >= WORDS[i][0]) {
      if (wordAt !== i) {
        wordAt = i; wordEl.textContent = WORDS[i][1];
        wordEl.classList.remove('on'); void wordEl.offsetWidth; wordEl.classList.add('on');
        play('intro_hit', 0.32, 0.75);
      }
      break;
    }
  }
  // the point the camera falls into: the deepest point of the T's crossbar in "Thread", and how far it is from the
  // letter's edge (measured on TITLE_PATH, in the title's viewBox units)
  const zoomPoint = () => ({ x: 812, y: 86, r: 22 });
  function reveal() {
    revealed = true;
    window.__titleIntroOn = false;   // the lobby draws again, behind the letters
    root.classList.add('reveal');
    const p = zoomPoint();
    zoom = { p, s: Math.max(60, 2600 / p.r) };
    play('intro_hit', 0.3, 0.5);
  }
  function stepReveal(k) {   // k: 0..1 across the fall into the letter
    const e = k * k * k * (k * (6 * k - 15) + 10);   // slow start, fast middle, soft landing
    const s = Math.exp(Math.log(zoom.s) * e);
    edge.style.opacity = String(0.9 * (1 - clamp01((k - 0.55) / 0.3)));   // a silver rim keeps the letters readable while the lobby shows through
    for (const z of zooms) z.setAttribute('transform', `translate(${zoom.p.x} ${zoom.p.y}) scale(${s}) translate(${-zoom.p.x} ${-zoom.p.y})`);
  }
  function tick(dt) {
    // during the trailer the reel is the clock (it keeps real time even when frames are slow); after it, real time
    if (!threeOn && !reel.error && reel.duration > 0 && !reel.paused) m = reel.ended ? reelLen : Math.max(m, reel.currentTime);
    else m += dt;
    if (!threeOn && reel.ended) m = Math.max(m, reelLen);
    musicAt(threeOn ? MUSIC_HIT - T.hit + t : m * (MUSIC_HIT - T.hit) / (reelLen || 1));
    if (m < reelLen) { stepReel(); return false; }
    if (!threeOn) {
      threeOn = true; reel.pause(); reel.classList.add('done'); wordEl.classList.remove('on');
      root.classList.add('live');
      flashEl.classList.add('on'); setTimeout(() => flashEl.classList.remove('on'), 120);
      swell();
    }
    if (t < T.reveal) { step(dt); return true; }
    if (!revealed) reveal();
    const k = clamp01((t - T.reveal - 0.6) / (T.end - T.reveal - 0.6));
    t += dt;
    stepReveal(k);
    if (t >= T.end) finish();
    return t < T.reveal + 0.3;   // the 3D stays drawn while it fades out
  }

  // ------------------------------------------------------------------ run, skip, finish
  let raf = 0, last = 0, began = false, frames = 0, fpsAt = 0, fps = 0;
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(1 / 10, last ? (ms - last) / 1000 : 1 / 60); last = ms;   // keeps to the clock on a slow machine
    if (tick(dt)) composer.render();
    frames++; if (ms - fpsAt > 1000) { fps = Math.round(frames * 1000 / (ms - fpsAt)); frames = 0; fpsAt = ms; }
  }
  function finish() {
    if (ended) return; ended = true;
    window.__titleIntroOn = false;
    lobby('finish');   // first, so nothing below can leave the lobby silent. Its music comes in under the intro's last bars
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey, true); removeEventListener('pointerdown', onPointer, true);
    removeEventListener('bat:settings', onSettings); scoreOff();
    root.classList.add('gone'); musicOut(t >= T.end ? 1.6 : 0.5);
    setTimeout(() => {
      root.remove(); composer.dispose?.(); renderer.dispose(); mirror.dispose?.(); pmrem.dispose();
      leads.forEach((L) => L.mixer.stopAllAction());
      if (ctx) setTimeout(() => ctx.close().catch(() => {}), 1500);   // lets the score fade out over the lobby
      dispatchEvent(new CustomEvent('bat:title-intro-done'));
    }, 650);
  }
  // keys and clicks during the intro are the intro's, so the menu behind does not move
  function onKey(e) {
    if (root.hidden) return;   // the loading screen is still up: its keys are its own
    e.stopPropagation(); e.preventDefault();
    if (ctx && ctx.state !== 'running') { ctx.resume(); }
    if (['Escape', 'Enter', ' ', 'Spacebar'].includes(e.key)) finish();
  }
  function onPointer(e) {
    if (root.hidden) return;
    e.stopPropagation(); e.preventDefault();
    if (ctx && ctx.state !== 'running') { ctx.resume(); return; }   // the first click turns the sound on
    finish();
  }
  addEventListener('keydown', onKey, true); addEventListener('pointerdown', onPointer, true);
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  // Chrome holds sound back until the page has had a click: say so, quietly, for as long as that is the case
  const soundEl = root.querySelector('.ti-sound');
  const soundHint = () => soundEl.classList.toggle('on', !MUTE && !!ctx && ctx.state !== 'running' && !ended);
  if (ctx) { ctx.addEventListener('statechange', soundHint); setTimeout(soundHint, 900); }

  const api = {
    // tests: ?introdebug holds the clock; __titleIntro.at(seconds) steps to that time and draws one frame
    async at(sec) { await ready; while (t < sec - 1e-6) step(Math.min(1 / 60, (sec - t) / (slow || 1) + 1e-6)); composer.render(); return t; },
    // tests: the 3D part is skipped to; reveal(k) shows the fall into the letters at k (0..1)
    revealAt(k) { if (!revealed) reveal(); stepReveal(k); },
    ready,
    finish,
  };
  window.__titleIntro = api;
  api.fps = () => fps;
  api.dbg = () => leads.map((L) => { const f = (b) => b ? b.getWorldPosition(new THREE.Vector3()).toArray().map((x) => +x.toFixed(3)) : null;
    return { side: L.side, speed: L.speed, start: L.start, x: L.x, S: f(L.arm.upper), E: f(L.arm.fore), H: f(L.arm.hand), M: f(L.arm.mid), tgt: L.lastTarget?.toArray().map((x) => +x.toFixed(3)) }; });
  api.time = () => t;
  api.master = () => m;
  api.music = () => (music ? { at: +(ctx.currentTime).toFixed(2), gain: +musicGain.gain.value.toFixed(2) } : null);
  api.zp = () => zoomPoint();
  api.gl = () => ({ lost: renderer.getContext().isContextLost(), calls: renderer.info.render.calls, frame: renderer.info.render.frame, exp: renderer.toneMappingExposure, cam: camera.position.toArray(), bloom: bloom.strength });
  api.info = () => leads.map((L) => ({ side: L.side, speed: L.speed, start: L.start, x: L.x }));
  // wait for the loading screen to start leaving (or for there to be none), then play
  const bootDone = new Promise((res) => {
    const boot = document.getElementById('boot');
    const done = () => !boot || !boot.isConnected || boot.classList.contains('leaving') || getComputedStyle(boot).display === 'none';
    if (debug || done()) return res();
    const mo = new MutationObserver(() => { if (done()) { mo.disconnect(); res(); } });
    mo.observe(boot, { attributes: true, attributeFilter: ['class'] });
    mo.observe(document.body, { childList: true });
  });
  // during the loading screen: compile the shaders and draw one frame unseen, so the textures are on the card before it plays
  ready.then(() => { step(0); try { renderer.compile(scene, camera); composer.render(); } catch { /* it compiles on the first frame */ } });
  bootDone.then(() => {
    root.hidden = false;
    // if the leads still are not in a few seconds after loading (a very slow connection), don't hold the game back
    const late = setTimeout(() => { if (!began && !debug) finish(); }, 5000);
    ready.then(() => {
      clearTimeout(late);
      if (ended) return;
      if (debug && !q.has('introplay')) { resize(); root.classList.add('live'); return; }
      began = true;
      reelReady.then(() => { if (ended) return; reel.play().catch(() => { reelLen = 0; }); raf = requestAnimationFrame(frame); });
    });
  });
}
