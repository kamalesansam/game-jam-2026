// The shared kit for the physics worlds behind the doors of Loom Street (chain.html?w=<id>).
// Each world is one small, self-contained puzzle: one small action sets something big in motion.
// The kit gives a world: a night scene with bloom and a film grade, an orbit camera (right-drag, wheel),
// Jolt rigid bodies with impact sounds, sparks and water particles, slow motion, camera shake, and the
// start / win / fail cards. Worlds live in src/chain/<id>.js and export default function (kit).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import initJolt from 'jolt-physics/wasm-compat';
import { makePost } from '../engine/post.js';
import { sound } from '../engine/sound.js';
import { coins } from '../story/coins.js';

let J = null;
export const loadJolt = async () => { J ||= await initJolt(); return J; };
export const jolt = () => J;

// ---------------------------------------------------------------- physics
const L_STATIC = 0, L_MOVE = 1;
export class Phys {
  constructor() {
    const s = new J.JoltSettings();
    const pairs = new J.ObjectLayerPairFilterTable(2);
    pairs.EnableCollision(L_STATIC, L_MOVE); pairs.EnableCollision(L_MOVE, L_MOVE);
    const bp = new J.BroadPhaseLayerInterfaceTable(2, 2);
    bp.MapObjectToBroadPhaseLayer(L_STATIC, new J.BroadPhaseLayer(0));
    bp.MapObjectToBroadPhaseLayer(L_MOVE, new J.BroadPhaseLayer(1));
    s.mObjectLayerPairFilter = pairs; s.mBroadPhaseLayerInterface = bp;
    s.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, 2);
    this.jolt = new J.JoltInterface(s); J.destroy(s);
    this.sys = this.jolt.GetPhysicsSystem(); this.bi = this.sys.GetBodyInterface();
    this.list = [];
    this.v = new J.Vec3(0, 0, 0); this.w = new J.Vec3(0, 0, 0); this.rv = new J.RVec3(0, 0, 0); this.q = new J.Quat(0, 0, 0, 1);
    this.onImpact = null;   // (body, strength 0..) when a body's speed changes sharply: a knock
  }
  add(shape, mesh, { pos = [0, 0, 0], quat = [0, 0, 0, 1], kind = 'dynamic', mass = 0, friction = 0.6, restitution = 0.1,
    damping = 0.05, spin = 0.05, ccd = false, group = null, sub = 0, knock = null, sleep = true } = {}) {
    const motion = kind === 'static' ? J.EMotionType_Static : kind === 'kinematic' ? J.EMotionType_Kinematic : J.EMotionType_Dynamic;
    const cs = new J.BodyCreationSettings(shape, new J.RVec3(pos[0], pos[1], pos[2]), new J.Quat(quat[0], quat[1], quat[2], quat[3]), motion, kind === 'static' ? L_STATIC : L_MOVE);
    if (mass && kind === 'dynamic') { cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; cs.mMassPropertiesOverride.mMass = mass; }
    cs.mFriction = friction; cs.mRestitution = restitution; cs.mLinearDamping = damping; cs.mAngularDamping = spin;
    cs.mAllowSleeping = sleep;
    if (ccd) cs.mMotionQuality = J.EMotionQuality_LinearCast;
    if (group) { cs.mCollisionGroup.SetGroupFilter(group); cs.mCollisionGroup.SetGroupID(0); cs.mCollisionGroup.SetSubGroupID(sub); }
    const body = this.bi.CreateBody(cs); J.destroy(cs);
    const id = body.GetID();
    this.bi.AddBody(id, kind === 'static' ? J.EActivation_DontActivate : J.EActivation_Activate);
    const b = { id, body, mesh, kind, knock, lastV: new THREE.Vector3(), vel: new THREE.Vector3(), quiet: 0 };
    if (mesh) { mesh.position.set(...pos); mesh.quaternion.set(...quat); }
    if (kind !== 'static') this.list.push(b);
    return b;
  }
  box(half, mesh, o) { return this.add(new J.BoxShape(new J.Vec3(half[0], half[1], half[2]), Math.min(0.03, Math.min(...half) * 0.2), null), mesh, o); }
  sphere(r, mesh, o) { return this.add(new J.SphereShape(r, null), mesh, o); }
  cylinder(halfH, r, mesh, o) { return this.add(new J.CylinderShape(halfH, r, Math.min(0.03, r * 0.2), null), mesh, o); }
  capsule(halfH, r, mesh, o) { return this.add(new J.CapsuleShape(halfH, r, null), mesh, o); }
  // a ball-and-socket joint with a cone limit and a twist limit, at a world point; axis = the twist axis (a bone's length)
  joint(a, b, at, axis, cone = 0.6, twist = [-0.3, 0.3], plane = null) {
    const s = new J.SwingTwistConstraintSettings();
    s.mSpace = J.EConstraintSpace_WorldSpace;
    s.mPosition1 = s.mPosition2 = new J.RVec3(at[0], at[1], at[2]);
    const ax = new THREE.Vector3(...axis).normalize(), pl = new THREE.Vector3(...(Math.abs(ax.y) > 0.9 ? [1, 0, 0] : [0, 1, 0])).cross(ax).normalize();
    s.mTwistAxis1 = s.mTwistAxis2 = new J.Vec3(ax.x, ax.y, ax.z);
    s.mPlaneAxis1 = s.mPlaneAxis2 = new J.Vec3(pl.x, pl.y, pl.z);
    s.mNormalHalfConeAngle = cone; s.mPlaneHalfConeAngle = plane ?? cone;
    s.mTwistMinAngle = twist[0]; s.mTwistMaxAngle = twist[1];
    const c = s.Create(a.body, b.body); J.destroy(s);
    this.sys.AddConstraint(c);
    return c;
  }
  hinge(a, b, at, axis, min = -Math.PI, max = Math.PI) {
    const s = new J.HingeConstraintSettings();
    s.mSpace = J.EConstraintSpace_WorldSpace;
    s.mPoint1 = s.mPoint2 = new J.RVec3(at[0], at[1], at[2]);
    const ax = new THREE.Vector3(...axis).normalize(), n = new THREE.Vector3(...(Math.abs(ax.y) > 0.9 ? [1, 0, 0] : [0, 1, 0])).cross(ax).normalize();
    s.mHingeAxis1 = s.mHingeAxis2 = new J.Vec3(ax.x, ax.y, ax.z);
    s.mNormalAxis1 = s.mNormalAxis2 = new J.Vec3(n.x, n.y, n.z);
    s.mLimitsMin = min; s.mLimitsMax = max;
    const c = s.Create(a.body, b.body); J.destroy(s);
    this.sys.AddConstraint(c);
    return c;
  }
  groupFilter(n) { return new J.GroupFilterTable(n); }
  impulse(b, [x, y, z], at = null) {
    this.v.Set(x, y, z);
    if (at) { this.rv.Set(at[0], at[1], at[2]); this.bi.AddImpulse(b.id, this.v, this.rv); } else this.bi.AddImpulse(b.id, this.v);
    this.bi.ActivateBody(b.id);
  }
  spinImpulse(b, [x, y, z]) { this.v.Set(x, y, z); this.bi.AddAngularImpulse(b.id, this.v); this.bi.ActivateBody(b.id); }
  setVel(b, [x, y, z], w = null) {
    this.v.Set(x, y, z); this.bi.SetLinearVelocity(b.id, this.v);
    if (w) { this.w.Set(w[0], w[1], w[2]); this.bi.SetAngularVelocity(b.id, this.w); }
    this.bi.ActivateBody(b.id);
  }
  getVel(b, out = new THREE.Vector3()) { const v = this.bi.GetLinearVelocity(b.id); return out.set(v.GetX(), v.GetY(), v.GetZ()); }
  getPos(b, out = new THREE.Vector3()) { const p = this.bi.GetPosition(b.id); return out.set(p.GetX(), p.GetY(), p.GetZ()); }
  getRot(b, out = new THREE.Quaternion()) { const q = this.bi.GetRotation(b.id); return out.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW()); }
  place(b, pos, quat = null) {
    this.rv.Set(pos.x, pos.y, pos.z);
    if (quat) { this.q.Set(quat.x, quat.y, quat.z, quat.w); this.bi.SetPositionAndRotation(b.id, this.rv, this.q, J.EActivation_Activate); }
    else this.bi.SetPosition(b.id, this.rv, J.EActivation_Activate);
  }
  moveKinematic(b, pos, quat, dt) {
    this.rv.Set(pos.x, pos.y, pos.z); this.q.Set(quat.x, quat.y, quat.z, quat.w);
    this.bi.MoveKinematic(b.id, this.rv, this.q, dt);
  }
  setDynamic(b) { this.bi.SetMotionType(b.id, J.EMotionType_Dynamic, J.EActivation_Activate); b.kind = 'dynamic'; }
  gravity(b, f) { this.bi.SetGravityFactor(b.id, f); }
  remove(b) { this.bi.RemoveBody(b.id); this.bi.DestroyBody(b.id); this.list = this.list.filter((x) => x !== b); }
  step(dt) {
    this.jolt.Step(dt, 1);
    for (const b of this.list) {
      if (b.mesh) {
        const p = this.bi.GetPosition(b.id), q = this.bi.GetRotation(b.id);
        b.mesh.position.set(p.GetX(), p.GetY(), p.GetZ()); b.mesh.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
      }
      if (b.knock) {   // a knock: the speed changes a lot in one step
        this.getVel(b, b.vel);
        const dv = b.vel.distanceTo(b.lastV);
        b.quiet -= dt;
        if (dv > b.knock.min && b.quiet <= 0 && this.onImpact) { b.quiet = 0.15; this.onImpact(b, dv); }
        b.lastV.copy(b.vel);
      }
    }
  }
  free() { J.destroy(this.jolt); }
}

// ---------------------------------------------------------------- particles
const PVERT = `attribute float aSize; attribute vec3 aColor; attribute float aAlpha; varying vec3 vColor; varying float vAlpha;
  void main(){ vColor = aColor; vAlpha = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * (420.0 / -mv.z); gl_Position = projectionMatrix * mv; }`;
const PFRAG = `uniform float uOpacity; uniform float uCore; varying vec3 vColor; varying float vAlpha;
  void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vColor * (1.0 + uCore * a), a * a * vAlpha * uOpacity); }`;
export class Particles {
  // additive: sparks and glow. Off: water and smoke, which hide what is behind them.
  constructor(scene, max = 3000, { additive = true, gravity = -9.8, drag = 0.6, opacity = 1, core = 1.5 } = {}) {
    this.max = max; this.n = 0; this.gravity = gravity; this.drag = drag;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.size0 = new Float32Array(max); this.grow = new Float32Array(max); this.grav = new Float32Array(max);
    this.floor = 0.01;   // falling particles settle here; a world on a slope sets it far below
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: opacity }, uCore: { value: core } }, vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(p, v, { color = [1, 0.7, 0.3], size = 0.08, life = 0.8, grow = 0, gravity = 1 } = {}) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3); this.col.set(color, i * 3);
    this.size0[i] = size; this.size[i] = size; this.life[i] = life; this.age[i] = 0; this.alpha[i] = 1; this.grow[i] = grow; this.grav[i] = gravity;
  }
  // a burst of n sparks from p, flung out in every direction (or in a cone round dir)
  burst(p, n, { speed = 4, color = [1, 0.7, 0.3], size = 0.08, life = 0.9, dir = null, spread = 1, gravity = 1, grow = 0, jitter = 0.15 } = {}) {
    const v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      if (dir) v.multiplyScalar(spread).add(dir).normalize();
      v.multiplyScalar(speed * (0.35 + Math.random() * 0.65));
      const c = [color[0] * (1 - jitter + Math.random() * jitter * 2), color[1] * (1 - jitter + Math.random() * jitter * 2), color[2] * (1 - jitter + Math.random() * jitter * 2)];
      this.emit(p, v, { color: c, size: size * (0.6 + Math.random() * 0.8), life: life * (0.5 + Math.random() * 0.7), gravity, grow });
    }
  }
  update(dt) {
    const drag = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {   // dead: the last one takes its place
        const j = --this.n;
        if (i !== j) {
          for (const [a, w] of [[this.pos, 3], [this.vel, 3], [this.col, 3]]) a.copyWithin(i * w, j * w, j * w + w);
          for (const a of [this.size0, this.life, this.age, this.grow, this.grav]) a[i] = a[j];
        }
        i--; continue;
      }
      const k = i * 3;
      this.vel[k + 1] += this.gravity * this.grav[i] * dt;
      this.vel[k] *= drag; this.vel[k + 1] *= drag; this.vel[k + 2] *= drag;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < this.floor && this.grav[i] > 0) { this.pos[k + 1] = this.floor; this.vel[k + 1] *= -0.3; this.vel[k] *= 0.6; this.vel[k + 2] *= 0.6; }
      const t = this.age[i] / this.life[i];
      this.alpha[i] = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.size[i] = this.size0[i] * (1 + this.grow[i] * t);
    }
    this.geo.setDrawRange(0, this.n);
    for (const n of ['position', 'aColor', 'aSize', 'aAlpha']) this.geo.attributes[n].needsUpdate = true;
  }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}

// ---------------------------------------------------------------- textures and materials made in code
export function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// wet concrete: grey with flecks, and a roughness map with puddles that mirror the lights
export function wetGround(size = 40, tile = 8) {
  const n = 512, seed = Math.random;
  const col = canvasTex(n, n, (g) => {
    g.fillStyle = '#2b2d31'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 9000; i++) { const v = 30 + Math.floor(seed() * 40); g.fillStyle = `rgb(${v},${v + 1},${v + 4})`; g.fillRect(seed() * n, seed() * n, 2, 2); }
    g.strokeStyle = 'rgba(10,10,12,0.6)'; g.lineWidth = 3; g.strokeRect(0, 0, n, n);
  }, { repeat: [tile, tile] });
  const rough = canvasTex(n, n, (g) => {
    g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 26; i++) {
      const x = seed() * n, y = seed() * n, r = 20 + seed() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, '#141414'); gr.addColorStop(1, 'rgba(184,184,184,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  }, { repeat: [tile, tile], srgb: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: col, roughnessMap: rough, roughness: 1, metalness: 0.15, envMapIntensity: 0.9 }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
  return m;
}
// a far skyline of dark blocks with a few lit windows, round the world, so it sits in the city
export function skyline(scene, { radius = 38, count = 26, seed = 7 } = {}) {
  let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const win = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#08090c'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h - 4; y += 10) for (let x = 4; x < w - 4; x += 10) {
      if (r() < 0.22) { g.fillStyle = r() < 0.7 ? '#ffd9a0' : '#cfe0ff'; g.globalAlpha = 0.5 + r() * 0.5; g.fillRect(x, y, 5, 6); g.globalAlpha = 1; }
    }
  });
  const grp = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.1, h = 10 + r() * 22, w = 5 + r() * 6;
    const t = win.clone(); t.needsUpdate = true; t.repeat.set(w / 6, h / 12);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 5), new THREE.MeshBasicMaterial({ map: t, color: 0xffffff, fog: true }));
    m.position.set(Math.cos(a) * radius, h / 2, Math.sin(a) * radius); m.lookAt(0, h / 2, 0);
    grp.add(m);
  }
  scene.add(grp);
  return grp;
}

// ---------------------------------------------------------------- the shell: renderer, camera, cards
const q = new URLSearchParams(location.search);
const fromCity = true;   // every world goes back to the game picker (games.html)

function el(tag, attrs = {}, parent = document.body) { const e = document.createElement(tag); Object.assign(e, attrs); parent.appendChild(e); return e; }

export async function runWorld(def) {
  await loadJolt();
  const canvas = document.getElementById('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = def.exposure ?? 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dpr = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(def.sky ?? 0x07080b);
  scene.fog = new THREE.FogExp2(def.sky ?? 0x07080b, def.fog ?? 0.028);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = def.envLight ?? 0.25;
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.05, 200);
  const post = makePost(renderer, scene, camera, { bloom: 0.55, bloomRadius: 0.6, bloomThreshold: 0.85, vignette: 0.5, grain: 0.03, ...(def.look || {}) });
  post.setSize(innerWidth, innerHeight, dpr);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false); post.setSize(innerWidth, innerHeight, dpr);
  });
  const controls = new OrbitControls(camera, canvas);
  controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 2; controls.maxDistance = 40;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // words on screen: title and goal top left, one tip in the middle bottom, a card for the start and the end
  const ui = el('div', { id: 'w-ui' });
  const title = el('p', { id: 'w-title' }, ui), goal = el('p', { id: 'w-goal' }, ui);
  const tip = el('p', { id: 'w-tip' }, ui), keys = el('p', { id: 'w-keys' }, ui);
  const card = el('div', { id: 'w-card', hidden: true }, ui);
  const cardBig = el('p', { className: 'w-big' }, card), cardSmall = el('p', { className: 'w-small' }, card), cardKeys = el('p', { className: 'w-cardkeys' }, card);
  coins.pill();
  title.textContent = def.title; goal.textContent = def.goal;

  const WON = 'bat.worlds.won';
  const won = () => { try { return JSON.parse(localStorage.getItem(WON)) || []; } catch { return []; } };

  const state = { phase: 'card', tries: 0, t: 0, idle: 0, hintAt: 0, scale: 1, slowTo: 1, slowLeft: 0, shake: 0 };
  const loopFns = new Set();
  let timers = [];
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  let world = null, phys = null, group = null, sparks = null, mist = null, hintTimer = 0, tipTimer = 0;
  const camGoal = { target: null, dist: null, k: 0 };

  const kit = {
    THREE, scene, camera, renderer, controls, sound, state, q,
    get phys() { return phys; }, get group() { return group; }, get sparks() { return sparks; }, get mist() { return mist; },
    canvasTex, wetGround, skyline,
    // a few seconds of words at the bottom of the screen
    tip(text, secs = 4) { tip.textContent = text; tip.classList.add('on'); tipTimer = secs; },
    keys(text) { keys.textContent = text; },
    goal(text) { goal.textContent = text; },
    slow(scale = 0.25, secs = 1.2) { state.scale = scale; state.slowLeft = secs; },
    shake(a = 0.3) { state.shake = Math.max(state.shake, a); },
    // glide the camera's centre (and its distance) to a point
    look(target, dist = null, k = 2.5) { camGoal.target = target.clone(); camGoal.dist = dist; camGoal.k = k; },
    every(fn) { loopFns.add(fn); return () => loopFns.delete(fn); },
    pick(e, objs) {
      const r = canvas.getBoundingClientRect(), m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(m, camera);
      return ray.intersectObjects(objs, true)[0] || null;
    },
    onPlane(e, y = 0) {
      const r = canvas.getBoundingClientRect(), m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(m, camera);
      return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    },
    // the end of a run. win: coins (50 the first time, 10 after), then back to the street
    win(big, small, delay = 1400) {
      if (state.phase === 'won') return;
      state.phase = 'won';
      const first = !won().includes(def.id);
      if (first) { try { localStorage.setItem(WON, JSON.stringify([...won(), def.id])); } catch { /* memory only */ } }
      later(() => {
        coins.add(first ? 50 : 10, def.short || def.title);
        showCard(big, small, fromCity ? 'Enter: back to the games.  R: play again.' : 'R: play again.');
      }, delay);
    },
    // fail: hint is the one that fits what went wrong; without it the world's hints are given in turn
    fail(big, small, hint = null) {
      if (state.phase !== 'live') return;
      state.phase = 'lost'; state.tries++;
      const h = hint || def.hints?.[Math.min(state.tries - 1, (def.hints?.length || 1) - 1)];
      later(() => showCard(big, (small ? small + ' ' : '') + (h ? 'Hint: ' + h : ''), 'R: try again.  M: back to the games.'), 1100);
    },
    get live() { return state.phase === 'live'; },
    later,
  };
  function showCard(big, small, k) { cardBig.textContent = big; cardSmall.textContent = small || ''; cardKeys.textContent = k; card.hidden = false; }

  function build() {
    world?.dispose?.();
    if (group) { scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); }); }
    if (phys) phys.free();
    loopFns.clear();
    for (const t of timers) clearTimeout(t); timers = [];
    sparks?.clear(); mist?.clear();
    group = new THREE.Group(); scene.add(group);
    phys = new Phys();
    phys.onImpact = (b, dv) => { const k = b.knock; if (k?.sound) sound.play(k.sound, Math.min(1, dv / (k.full || 6))); k?.on?.(b, dv); };
    sparks ||= new Particles(scene, 6000, { additive: true });
    mist ||= new Particles(scene, 3000, { additive: false, gravity: -9.8, drag: 0.3, opacity: 0.45, core: 0 });
    state.t = 0; state.idle = 0; state.scale = 1; state.slowLeft = 0; hintTimer = 0;
    world = def.build(kit) || {};
    if (state.phase !== 'card') state.phase = 'live';
  }
  function start() {
    card.hidden = true; state.phase = 'live'; sound.unlock(); sound.ready();
    if (def.bed) sound.bed(def.bed, true);
    world.start?.();
  }
  function restart() { card.hidden = true; state.phase = 'live'; build(); world.start?.(); }
  // back to the game picker; it marks the game just played
  const leave = (done) => { location.assign('/games.html' + (done ? `?won=${def.id}` : `?from=${def.id}`)); };

  addEventListener('keyup', (e) => world?.keysDown?.(e, false));
  addEventListener('blur', () => world?.keysDown?.({ code: '*' }, false));
  addEventListener('keydown', (e) => {
    world?.keysDown?.(e, true);
    if (e.repeat) return;
    sound.unlock();
    if (state.phase === 'card' && (e.key === 'Enter' || e.key === ' ')) { start(); return; }
    if (e.key === 'r' || e.key === 'R') { if (state.phase !== 'card') restart(); return; }
    if (e.key === 'm' || e.key === 'M' || e.key === 'Escape') { leave(false); return; }
    if (state.phase === 'won' && e.key === 'Enter' && !card.hidden) { leave(true); return; }
    world?.key?.(e);
  });
  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (state.phase === 'card') { if (e.button === 0) start(); return; }
    state.idle = 0;
    if (e.button === 0) world?.down?.(e);
  });
  canvas.addEventListener('pointermove', (e) => world?.move?.(e));
  addEventListener('pointerup', (e) => { if (e.button === 0) world?.up?.(e); });
  canvas.addEventListener('wheel', (e) => { if (world?.wheel?.(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });

  build();
  showCard(def.title, def.story, 'Click or press Enter to begin.');
  keys.textContent = def.keys || '';

  const clock = new THREE.Clock(); let acc = 0;
  const STEP = 1 / 60;
  const shakeOff = new THREE.Vector3();
  function tick(raw, draw = true) {
    // slow motion eases back to full speed
    if (state.slowLeft > 0) { state.slowLeft -= raw; if (state.slowLeft <= 0) state.slowLeft = 0; }
    else state.scale += (1 - state.scale) * Math.min(1, raw * 3);
    const dt = raw * state.scale;
    if (state.phase === 'live' || state.phase === 'won' || state.phase === 'lost') {
      acc += dt;
      let n = 0;
      while (acc >= STEP * state.scale && n < 4) { phys.step(STEP * state.scale); world.fixed?.(STEP * state.scale); acc -= STEP * state.scale; n++; }
      if (n === 4) acc = 0;
      state.t += dt; state.idle += raw;
      world.update?.(dt, raw);
      for (const f of loopFns) f(dt, raw);
      // a hint when stuck for 40 s, then one every 40 s after
      if (state.phase === 'live' && def.hints?.length) {
        hintTimer += raw;
        if (hintTimer > 40) { hintTimer = 0; kit.tip('Hint: ' + def.hints[state.hintAt++ % def.hints.length], 7); }
      }
    } else world?.idle?.(raw);
    sparks.update(dt); mist.update(dt);
    if (tipTimer > 0) { tipTimer -= raw; if (tipTimer <= 0) tip.classList.remove('on'); }
    if (camGoal.target) {
      const k = 1 - Math.exp(-camGoal.k * raw);
      controls.target.lerp(camGoal.target, k);
      if (camGoal.dist) { const off = camera.position.clone().sub(controls.target); off.setLength(off.length() + (camGoal.dist - off.length()) * k); camera.position.copy(controls.target).add(off); }
      if (controls.target.distanceTo(camGoal.target) < 0.01) camGoal.target = null;
    }
    controls.update();
    if (state.shake > 0.001) {
      shakeOff.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(state.shake);
      camera.position.add(shakeOff); state.shake *= Math.exp(-raw * 6);
    } else shakeOff.set(0, 0, 0);
    if (draw) post.render(clock.elapsedTime);
    camera.position.sub(shakeOff);
  }
  renderer.setAnimationLoop(() => tick(Math.min(clock.getDelta(), 0.05)));

  // test hook: run the world for a while without drawing (a hidden tab draws about once a second)
  const advance = (secs) => {
    for (let t = 0; t < secs; t += STEP) {
      if (state.slowLeft > 0) state.slowLeft -= STEP; else state.scale = 1;
      const d = STEP * state.scale;
      phys.step(d); world.fixed?.(d); world.update?.(d, STEP); for (const f of loopFns) f(d, STEP); sparks.update(d); mist.update(d); state.t += d;
    }
    return state.phase;
  };
  // test hook: play n frames of 1/60 s in one go, drawing only the last (camera moves included)
  const frames = (n) => { for (let i = 0; i < n; i++) tick(1 / 60, i === n - 1); return state.phase; };
  window.__world = { kit, def, get world() { return world; }, start, restart, advance, frames };
  return kit;
}
