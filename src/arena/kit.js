// Shared bits for the two arena worlds (Deflect duel, Ragdoll lab): the renderer and its look, the loop with slow
// motion and shake, additive sparks, and the few words on screen. Everything is made in code: no models, no textures
// from disk, so the worlds load at once.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makePost } from '../engine/post.js';
import { sound } from '../engine/sound.js';
import { coins } from '../story/coins.js';
import '../story/story.css';

export const q = new URLSearchParams(location.search);
export const fromCity = q.get('from') === 'city';

export function makeStage({ bg = 0x050506, fog = 0.03, fov = 45, look = {}, shadows = true } = {}) {
  const canvas = document.getElementById('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = look.exposure ?? 1;
  renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg); scene.fog = new THREE.FogExp2(bg, fog);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = look.env ?? 0.3;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 200);
  const post = makePost(renderer, scene, camera, { bloom: 0.55, bloomRadius: 0.55, bloomThreshold: 0.95, vignette: 0.5, grain: 0.03, ...look });
  let dpr = Math.min(devicePixelRatio, 1.25);
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    document.getElementById('small').hidden = w >= 900;
  }
  addEventListener('resize', resize); resize();

  // slow motion: time runs at `scale` for a while, then eases back; shake: a jolt that dies away
  const fx = { scale: 1, slowLeft: 0, shake: 0 };
  const stage = {
    renderer, scene, camera, post, fx,
    slow(scale, secs) { fx.scale = Math.min(fx.scale, scale); fx.slowLeft = Math.max(fx.slowLeft, secs); },
    shake(k) { fx.shake = Math.min(1.2, fx.shake + k); },
    run(update) {
      let last = performance.now(), t = 0, frames = 0, acc = 0;
      // test hook: step the game by hand (a hidden tab only gets one frame a second)
      stage.step = (secs, h = 1 / 60) => { for (let k = 0; k < secs / h; k++) { t += h * fx.scale; update(h * fx.scale, t, h); if (fx.slowLeft > 0) fx.slowLeft -= h; else fx.scale += (1 - fx.scale) * Math.min(1, h * 4); } post.render(t); };
      const tick = (nowMs) => {
        const real = Math.min(0.05, (nowMs - last) / 1000); last = nowMs;
        if (fx.slowLeft > 0) { fx.slowLeft -= real; if (fx.slowLeft <= 0) fx.slowLeft = 0; } else fx.scale += (1 - fx.scale) * Math.min(1, real * 4);
        const dt = real * fx.scale; t += dt;
        update(dt, t, real);
        // shake after the game has placed the camera
        if (fx.shake > 0.001) {
          const s = fx.shake * fx.shake * 0.35;
          camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s;
          fx.shake *= Math.exp(-real * 5);
        }
        post.render(t);
        // the render scale follows the frame rate
        frames++; acc += real;
        if (acc > 2) { const fps = frames / acc; frames = 0; acc = 0; const want = fps < 40 ? 0.85 : fps > 55 ? Math.min(devicePixelRatio, 1.25) : dpr; if (Math.abs(want - dpr) > 0.05) { dpr = want; resize(); } }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  };
  return stage;
}

// a soft round dot, for sparks and glows
let dotTex = null;
export function dot() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.7)'); r.addColorStop(0.6, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c); return dotTex;
}

// Sparks: a pool of glowing points that fly, fall and fade. burst(at, {n, speed, color, up, life, gravity, size}).
export function makeSparks(scene, N = 900) {
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), base = new Float32Array(N * 3), grav = new Float32Array(N), drag = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 0.16, map: dot(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let next = 0;
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -999;
  return {
    mat,
    burst(at, { n = 40, speed = 6, color = [3, 1.4, 0.6], up = 0.3, life: ttl = 0.8, gravity = 9, spread = 1, dir = null, drag: dg = 1.2 } = {}) {
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % N;
        let x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1;
        const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
        if (dir) { x = dir.x + x * spread; y = dir.y + y * spread; z = dir.z + z * spread; }
        const s = speed * (0.35 + Math.random() * 0.65);
        vel[i * 3] = x * s; vel[i * 3 + 1] = y * s + up * speed; vel[i * 3 + 2] = z * s;
        pos[i * 3] = at.x; pos[i * 3 + 1] = at.y; pos[i * 3 + 2] = at.z;
        max[i] = life[i] = ttl * (0.5 + Math.random() * 0.7);
        base[i * 3] = color[0]; base[i * 3 + 1] = color[1]; base[i * 3 + 2] = color[2];
        grav[i] = gravity; drag[i] = dg;
      }
    },
    update(dt) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
        const d = Math.exp(-drag[i] * dt);
        vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - grav[i] * dt; vel[i * 3 + 2] *= d;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.02 && vel[i * 3 + 1] < 0) { pos[i * 3 + 1] = 0.02; vel[i * 3 + 1] *= -0.3; vel[i * 3] *= 0.6; vel[i * 3 + 2] *= 0.6; }
        const f = life[i] / max[i], k = f * f;
        col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
  };
}

// A ring that races outward along the floor and fades: the shock of an impact.
export function makeShocks(scene, n = 6) {
  const pool = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); pool.push({ m, t: 1, dur: 1, size: 1 });
  }
  let next = 0;
  return {
    fire(at, { size = 6, dur = 0.7, color = [3, 1, 0.6], y = 0.03, normal = null } = {}) {
      const s = pool[next]; next = (next + 1) % n;
      s.m.position.set(at.x, at.y ?? y, at.z); if (normal) s.m.lookAt(at.x + normal.x, (at.y ?? y) + normal.y, at.z + normal.z); else s.m.rotation.set(-Math.PI / 2, 0, 0);
      s.m.material.color.setRGB(...color); s.t = 0; s.dur = dur; s.size = size; s.m.visible = true;
    },
    update(dt) {
      for (const s of pool) {
        if (!s.m.visible) continue;
        s.t += dt; const f = s.t / s.dur;
        if (f >= 1) { s.m.visible = false; continue; }
        const e = 1 - Math.pow(1 - f, 3);
        s.m.scale.setScalar(0.1 + e * s.size); s.m.material.opacity = 0.8 * (1 - f) * (1 - f);
      }
    },
  };
}

// ---------------------------------------------------------------- the few words on screen
// #arena holds a top-left status line, a tip near the bottom, and one card in the middle (title or result).
export function makeWords() {
  const root = document.createElement('div'); root.id = 'arena';
  root.innerHTML = `<p id="a-status"></p><p id="a-keys"></p><p id="a-tip"></p><div id="a-card" hidden><p class="a-kicker"></p><p class="a-big"></p><p class="a-small"></p><p class="a-go"></p></div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const card = $('#a-card');
  let tipTimer = 0;
  return {
    status(t) { $('#a-status').textContent = t; },
    keys(t) { $('#a-keys').textContent = t; },
    tip(t, secs = 4) { const el = $('#a-tip'); el.textContent = t; el.classList.add('in'); clearTimeout(tipTimer); if (secs) tipTimer = setTimeout(() => el.classList.remove('in'), secs * 1000); },
    card(kicker, big, small, go = 'Press Enter or click to play.') {
      $('.a-kicker').textContent = kicker; $('.a-big').textContent = big; $('.a-small').textContent = small; $('.a-go').textContent = go;
      card.hidden = false; card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
    },
    hideCard() { card.hidden = true; },
    get cardOpen() { return !card.hidden; },
  };
}

// M goes back to the street (the worlds are entered from Loom Street, so that is home either way); after a win the
// street starts you outside the door with ?done
export function home(id, done = false) {
  location.assign(`/city.html?${done ? 'done' : 'left'}=${id}`);
}

// coins once per world and stage (localStorage), so replaying does not farm them
export function payOnce(key, n, why) {
  let got = {};
  try { got = JSON.parse(localStorage.getItem('bat.arena.paid')) || {}; } catch { /* fresh */ }
  if (got[key]) return false;
  got[key] = 1; try { localStorage.setItem('bat.arena.paid', JSON.stringify(got)); } catch { /* memory only */ }
  coins.add(n, why); return true;
}

export { sound, coins };
