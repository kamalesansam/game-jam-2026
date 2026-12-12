import * as THREE from 'three';

// Sparks where steel lets go: the bolt shearing, the strip's clips popping, its cable shorting at the power cut, the
// brace pin coming out, the rail tearing post by post, the rib's splice bolts shearing, the deck grinding off its east
// bearing. Each fleck is a bead of burning steel: thrown hard, slowed by the air, pulled down by gravity, bounced off
// the deck glass and skittering along it while it cools from white-yellow through orange to a dull red and goes out.
// A camera smears a fleck along its path while the shutter is open, so each one is drawn as a thin streak, hottest at
// its head. The whole path is worked out on the GPU from the chain clock alone, so they slow, rewind and play the same
// as everything else, in one draw call. They ride with the span. A cause that throws sparks can be seen from across
// the tube, which a 5 cm clip on its own cannot.
const G = 9.81;
// The deck in the span's own terms: its origin is the east bearing, 22 cm below the glass. The steel members stand
// 15 mm proud of the glass; a fleck rests on their height, or it would sink out of sight into them.
const FLOOR = 0.22 + 0.015;
const WALL = 1.72;        // the glazing either side of the walkway
const SHUTTER = 1 / 60;   // how much of its path a fleck is smeared over in one frame
const GLOW = 6;           // brightness of a fresh fleck: well above 1, so the bloom catches the hot heads
const FADE = 12000;       // how fast a fleck dims as it cools (kelvin): steel stops showing below about 1000 K
const GAP = 0.35;         // seconds between flashes of light at the very least: never more than three a second

// What each kind of event throws. fast: the spread of the fine flecks' speeds against the entry's speed. drag: how
// quickly the air slows them (1/s). heavy: the share of flecks big enough to fall to the deck, bounce and cool there.
// fork: the share of fine flecks that burst in two near the end (carbon in the steel). window: seconds over which a
// burst comes out. glow: the light at the point itself (kelvin, radius in metres, seconds, brightness). flash: candela
// of the short light it throws on the steel round it.
const KINDS = {
  // a bolt or pin shearing: a short hard spray
  shear: { fast: [0.9, 2.1], drag: [2, 7], heavy: 0.22, fork: 0.3, window: 0.03, glow: [3800, 0.018, 0.045, 5], flash: 0.06 },
  // a clip popping: a small puff
  pop: { fast: [0.5, 1.1], drag: [4, 8], heavy: 0.12, fork: 0.1, window: 0.02, glow: [3600, 0.012, 0.03, 3], flash: 0.025 },
  // an electrical arc: a blue-white flash and molten drops that fall and bounce, cooler and more orange
  arc: { fast: [1, 2.5], drag: [4, 7], heavy: 0.7, fork: 0, window: 0.12, glow: [9500, 0.045, 0.08, 8], flash: 0.08 },
  // steel grinding on steel: a stream thrown along the moving edge, for as long as it lasts
  grind: { fast: [0.8, 1.8], drag: [2.5, 5], heavy: 0.3, fork: 0.2, window: 0.25, glow: [2800, 0.015, 0, 1.5], flash: 0.06 },
};

const VERT = /* glsl */`
  attribute vec4 aStart;   // where it was thrown (span-local) and when (chain seconds)
  attribute vec4 aVel;     // how fast (m/s), and for how long it glows (s)
  attribute vec4 aLook;    // air drag (1/s), kelvin when thrown, width (m), brightness
  attribute vec4 aFork;    // the kick it takes when it forks (m/s), and its age then (s; below 0, never)
  attribute vec4 aMore;    // 0 a fleck, 1 a fork's second branch, 2 a glow at the point; bounce; grip; 1 for a steady glow
  uniform float uTime, uShutter, uFloor, uWall, uGlow, uFade;
  uniform vec3 uGravity;   // world down, in the span's own terms as it tilts
  uniform vec2 uHalf;      // half the picture, in pixels
  varying vec3 vHead, vTail;
  varying vec4 vQ;         // pixels along the streak from its tail and across it; its length; 1 for a glow
  varying vec2 vR;         // half-width at the head and at the tail, in pixels

  // the colour of something glowing at k kelvin, linear, red at 1 (a fit to the Planck locus)
  vec3 kelvin(float k) {
    float t = k / 100.0;
    vec3 c = t <= 66.0
      ? vec3(255.0, 99.4708 * log(t) - 161.1196, t <= 19.0 ? 0.0 : 138.5177 * log(t - 10.0) - 305.0448)
      : vec3(329.6987 * pow(t - 60.0, -0.1332), 288.1222 * pow(t - 60.0, -0.0755), 255.0);
    return pow(clamp(c / 255.0, 0.0, 1.0), vec3(2.2));
  }
  // free flight for s seconds under gravity, with drag in proportion to speed
  void fly(inout vec3 p, inout vec3 v, float k, float s) {
    vec3 vt = uGravity / k;
    float e = exp(-k * s);
    p += vt * s + (v - vt) * (1.0 - e) / k;
    v = vt + (v - vt) * e;
  }
  // seconds until a fleck at height y, rising at vy, comes down on the deck: Newton's method on the flight above
  float land(float y, float vy, float k) {
    float a = -uGravity.y;
    if (a < 0.5) return 1e4;
    float h = max(y - uFloor, 0.0), vt = -a / k;
    float s = (vy + sqrt(max(vy * vy + 2.0 * a * h, 0.0))) / a;
    for (int i = 0; i < 5; i++) {
      float e = exp(-k * s);
      s = max(s - (h + vt * s + (vy - vt) * (1.0 - e) / k) / min(vt + (vy - vt) * e, -1e-3), 0.0);
    }
    return s;
  }
  // where a fleck thrown from p at v is after s seconds: in the air, then up to two bounces on the deck, then
  // skittering along the glass. Returns the seconds since it was thrown or last bounced: the streak stops there.
  float track(inout vec3 p, inout vec3 v, float k, float s, float bounce, float grip) {
    for (int i = 0; i < 3; i++) {
      float h = land(p.y, v.y, k);
      if (s <= h) { fly(p, v, k, s); return s; }
      fly(p, v, k, h); s -= h; p.y = uFloor;
      if (i == 2) break;
      v.y = -v.y * bounce; v.xz *= grip;
    }
    // on the glass: friction takes what is left, and a tilted deck lets it slide down
    vec3 vt = vec3(uGravity.x, 0.0, uGravity.z) / 7.0;
    float e = exp(-7.0 * s);
    v.y = 0.0;
    p += vt * s + (v - vt) * (1.0 - e) / 7.0;
    v = vt + (v - vt) * e;
    return s;
  }

  void main() {
    float u = uTime - aStart.w, life = aVel.w, role = aMore.x, uf = aFork.w;
    bool branch = role > 0.5 && role < 1.5, spot = role > 1.5;
    if (u < 0.0 || u > life || (branch && u < uf)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec3 p = aStart.xyz, v = aVel.xyz;
    float since = 0.0, T, b;
    if (spot) {
      // the point itself: a flash that dies in a few frames, or a steady hot spot for as long as a grind lasts
      v = vec3(0.0);
      float env = aMore.w > 0.5 ? smoothstep(0.0, 0.05, u) * smoothstep(life, life - 0.1, u)
        : (1.0 - exp(-u / 0.004)) * exp(-u / (life * 0.3));
      T = aLook.y; b = aLook.w * env;
    } else {
      float k = aLook.x;
      if (uf >= 0.0 && u > uf) {
        track(p, v, k, uf, aMore.y, aMore.z);
        v += aFork.xyz;
        since = track(p, v, k * 1.5, u - uf, aMore.y, aMore.z);
      } else since = track(p, v, k, u, aMore.y, aMore.z);
      // the glazing either side: a fleck that reaches it comes back off it
      if (abs(p.z) > uWall) { p.z = sign(p.z) * (uWall - (abs(p.z) - uWall) * 0.35); v.z *= -0.35; }
      // heat: hot for most of the flight, then quickly through orange to a dull red and out
      if (branch) T = 950.0 + (aLook.y * 0.95 - 950.0) * (1.0 - pow((u - uf) / max(life - uf, 1e-3), 1.3));
      else {
        T = 950.0 + (aLook.y - 950.0) * (1.0 - pow(u / life, 2.2));
        if (uf >= 0.0 && u > uf) T += 300.0 * exp(-(u - uf) / 0.03);   // the little burst as it forks
      }
      b = aLook.w * uGlow * exp(uFade * (1.0 / 2400.0 - 1.0 / T));
    }

    vec4 mh = modelViewMatrix * vec4(p, 1.0);
    if (spot) mh.xyz += normalize(-mh.xyz) * aLook.z * 1.5;   // drawn just in front of the steel it comes from
    vec4 mt = modelViewMatrix * vec4(p - v * min(uShutter, since), 1.0);
    vec4 ch = projectionMatrix * mh, ct = projectionMatrix * mt;
    if (ch.w < 0.06) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    if (ct.w < 0.06 || spot) ct = ch;
    vec2 sh = ch.xy / ch.w * uHalf, st = ct.xy / ct.w * uHalf;
    // its width at this distance: never fatter than a few pixels; thinner than a pixel, it is drawn one wide and dimmer
    float r = 0.5 * aLook.z * projectionMatrix[1][1] * uHalf.y / ch.w;
    float rd = spot ? clamp(r, 1.0, 0.06 * uHalf.y) : clamp(r, 0.5, max(1.0, 1.5 * uHalf.y / 540.0));
    float energy = spot ? 1.0 : pow(min(r / rd, 1.0), 0.45);
    vec2 d = sh - st;
    float len = length(d);
    vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    len = spot ? 0.0 : max(len, 1.0);
    st = sh - dir * len;
    float pad = spot ? rd * 2.0 : rd + 1.0;
    vec2 q = mix(st - dir * pad, sh + dir * pad, position.x) + vec2(-dir.y, dir.x) * position.y * pad;
    vQ = vec4(dot(q - st, dir), position.y * pad, len, spot ? 1.0 : 0.0);
    vR = vec2(rd, max(0.5, rd * 0.55));
    vHead = kelvin(T) * b * energy;
    vTail = kelvin(T * 0.9) * b * energy * 0.45;
    float z = mix(ct.z / ct.w, ch.z / ch.w, position.x);
    gl_Position = vec4(q / uHalf * ch.w, z * ch.w, ch.w);
  }
`;

const FRAG = /* glsl */`
  varying vec3 vHead, vTail;
  varying vec4 vQ;
  varying vec2 vR;
  void main() {
    float len = vQ.z, along = clamp(vQ.x, 0.0, len);
    float d = length(vec2(vQ.x - along, vQ.y));
    if (vQ.w > 0.5) { gl_FragColor = vec4(vHead * exp(-3.0 * d * d / (vR.x * vR.x)), 1.0); return; }
    float s = len > 0.0 ? along / len : 1.0;          // 0 at the tail, 1 at the head
    float cover = clamp(mix(vR.y, vR.x, s) + 0.5 - d, 0.0, 1.0);   // a one-pixel soft edge
    gl_FragColor = vec4(mix(vTail, vHead, pow(s, 0.7)) * cover, 1.0);
  }
`;

// bursts: { at (world), t, n, speed, up, bias, spread, life, kind }, every field but at and t optional. kind is
// 'shear', 'pop', 'arc' or 'grind'; without it, it is read from the other numbers. opts.reduced: anything with a
// matches flag; when it is true there is no flash of light. opts.light: false for no flash light at all.
export function makeSparks(span, bursts, seed = 23, opts = {}) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const mix = (a, b, k) => a + (b - a) * k;
  span.updateWorldMatrix(true, false);
  const toLocal = new THREE.Matrix4().copy(span.matrixWorld).invert();
  const local = (a) => span.worldToLocal(new THREE.Vector3(...a));
  // with reduced motion there is no flash of light; the level's own flag, or the system's when it gives none
  const reduced = opts.reduced ?? (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);

  // the kind of event, from the entry's own numbers when it does not say: a run of entries at one point is a grind,
  // one drawn out over a tenth of a second is an arc, one thrown downwards is a clip popping, anything else shears
  const near = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]) < 0.02;
  const later = (b) => bursts.filter((o) => o !== b && near(o, b) && o.t > b.t && o.t - b.t < 0.5).sort((x, y) => x.t - y.t)[0];
  const earlier = (b) => bursts.some((o) => o !== b && near(o, b) && o.t < b.t && b.t - o.t < 0.5);
  const kindOf = (b) => b.kind ?? (later(b) || earlier(b) ? 'grind' : (b.spread ?? 0) >= 0.1 ? 'arc' : (b.bias?.[1] ?? 0) < 0 ? 'pop' : 'shear');

  // seconds until a fleck thrown up at vy from height y (span-local) lands on the deck at rest
  const landAfter = (y, vy, k) => {
    const h = Math.max(y - FLOOR, 0), vt = -G / k;
    let t = (vy + Math.sqrt(vy * vy + 2 * G * h)) / G;
    for (let i = 0; i < 6; i++) { const e = Math.exp(-k * t); t = Math.max(t - (h + vt * t + (vy - vt) * (1 - e) / k) / Math.min(vt + (vy - vt) * e, -1e-3), 0); }
    return t;
  };

  const rows = [];   // 20 numbers an instance: aStart, aVel, aLook, aFork, aMore
  const flashes = [];
  const dir = new THREE.Vector3(), kick = new THREE.Vector3();
  for (const b of bursts) {
    const kind = kindOf(b), K = KINDS[kind], at = local(b.at);
    const speed = b.speed ?? 2.2, life = b.life ?? 0.45, n = b.n ?? 20;
    // a grind comes out steadily until the next entry at the same point takes over
    const next = kind === 'grind' ? later(b) : null;
    const span0 = kind === 'grind' ? (next ? next.t - b.t : Math.max(b.spread ?? 0, K.window)) : (b.spread ?? K.window);
    // steel that shears throws its spray to one side, the way the break opens; an entry without a bias of its own
    // leans a fixed, seeded way, so a bolt does not throw a perfectly round fountain
    const a0 = rnd() * Math.PI * 2;
    const lean = kind === 'shear' && !b.bias ? new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0)).multiplyScalar(0.4) : null;
    for (let i = 0; i < n; i++) {
      const heavy = rnd() < K.heavy;
      if (kind === 'grind') {
        // along the deck, the way its edge is moving: a flat fan, mostly low over the glass
        const along = new THREE.Vector3(...(b.bias ?? [-1, 0, 0])).setY(0).normalize();
        const yaw = (rnd() - 0.5) * 1.1, lift = 0.02 + (b.up ?? 0.65) * 0.8 * rnd() ** 1.3;
        dir.copy(along).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).multiplyScalar(Math.cos(lift)).setY(Math.sin(lift));
      } else {
        // any bearing, lifted by up and pushed by the bias, as thrown by the entry
        const a = rnd() * Math.PI * 2, up = (b.up ?? 0.6) * (0.3 + rnd());
        dir.set(Math.cos(a) * (1 - up * 0.5), up, Math.sin(a) * (1 - up * 0.5)).normalize();
        if (b.bias) dir.add(new THREE.Vector3(...b.bias)).normalize();
        else if (lean) dir.add(lean).normalize();
      }
      dir.transformDirection(toLocal);
      const t0 = b.t + span0 * (kind === 'grind' ? (i + rnd()) / n : rnd() ** 2);
      let sp, k, kelvin, width, glow, glowFor;
      if (heavy) {
        // a bead heavy enough to reach the deck: slower, cooler, and it lives until it has bounced and cooled there
        sp = speed * mix(0.25, 0.75, rnd()); k = kind === 'arc' ? mix(0.5, 1.0, rnd()) : mix(0.8, 1.6, rnd());
        kelvin = kind === 'arc' ? mix(1850, 2150, rnd()) : mix(1950, 2250, rnd());
        width = kind === 'arc' ? mix(0.0016, 0.0026, rnd()) : mix(0.0013, 0.002, rnd());
        glow = mix(0.8, 1.2, rnd());
        glowFor = landAfter(at.y, dir.y * sp, k) + mix(0.25, 0.8, rnd());
      } else {
        // drag spread evenly on a log scale: most flecks are fine and stop quickly, a few fly much further
        sp = speed * mix(K.fast[0], K.fast[1], rnd()); k = K.drag[0] * (K.drag[1] / K.drag[0]) ** rnd();
        kelvin = mix(2250, kind === 'arc' ? 2900 : 2700, rnd());
        width = mix(0.0007, 0.0014, rnd());
        glow = 0.45 * 3.5 ** rnd();
        glowFor = (kind === 'arc' ? 0.06 : 0.12) + rnd() * life * (kind === 'pop' ? 0.7 : kind === 'arc' ? 0.3 : 1.0);
      }
      const bounce = mix(0.25, 0.5, rnd()), grip = mix(0.45, 0.7, rnd());
      const forks = !heavy && rnd() < K.fork;
      let at0 = -1, kx = 0, ky = 0, kz = 0;
      if (forks) {
        at0 = glowFor * mix(0.45, 0.8, rnd());
        kick.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(mix(0.5, 1.3, rnd()));
        kx = kick.x; ky = kick.y; kz = kick.z;
      }
      const v = dir.clone().multiplyScalar(sp);
      // the trunk takes a little of the kick the other way, so the two branches part
      rows.push(at.x, at.y, at.z, t0, v.x, v.y, v.z, glowFor, k, kelvin, width, glow, -0.4 * kx, -0.4 * ky, -0.4 * kz, at0, 0, bounce, grip, 0);
      if (forks) rows.push(at.x, at.y, at.z, t0, v.x, v.y, v.z, at0 + mix(0.06, 0.18, rnd()), k, kelvin, width * 0.8, glow * 0.8, kx, ky, kz, at0, 1, bounce, grip, 0);
    }
    // the point itself: a flash for a shear, a pop or an arc; for a grind, one steady hot spot for the whole run
    const [gk, gr, gt, gb] = K.glow;
    if (kind !== 'grind') rows.push(at.x, at.y, at.z, b.t, 0, 0, 0, gt, 0, gk, gr * 2, gb * Math.sqrt(n / 30), 0, 0, 0, -1, 2, 0, 0, 0);
    else if (!earlier(b)) {
      let end = b, e2;
      while ((e2 = later(end))) end = e2;
      const last = end.t + (end === b ? span0 : Math.max(end.spread ?? 0, K.window));
      rows.push(at.x, at.y, at.z, b.t, 0, 0, 0, last - b.t, 0, gk, gr * 2, gb, 0, 0, 0, -1, 2, 0, 0, 1);
    }
    // a short light on the steel round it, from a little way in towards the middle of the tube
    if (kind !== 'grind' || !earlier(b)) {
      const toward = new THREE.Vector3(b.at[0], 1.6, 0).sub(new THREE.Vector3(...b.at)).normalize().multiplyScalar(0.45);
      flashes.push({ t: b.t, at: local([b.at[0] + toward.x, b.at[1] + toward.y, b.at[2] + toward.z]), peak: K.flash * Math.sqrt(n / 30), arc: kind === 'arc', weight: (kind === 'arc' ? 3 : kind === 'pop' ? 0 : 1) + n / 100 });
    }
  }

  // flashes that start together are one flash, from between them
  flashes.sort((a, b) => a.t - b.t);
  const merged = [];
  for (const f of flashes) {
    const m = merged.find((o) => Math.abs(o.t - f.t) < 0.05);
    if (m) { m.at.lerp(f.at, 1 / (m.count + 1)); m.count += 1; m.peak = Math.max(m.peak, f.peak); m.weight += f.weight; m.arc ||= f.arc; } else merged.push({ ...f, count: 1 });
  }
  // the biggest first, and none within GAP of another: at most three flashes in any second (WCAG 2.3.1)
  const chosen = [];
  for (const f of [...merged].sort((a, b) => b.weight - a.weight || a.t - b.t)) if (chosen.every((o) => Math.abs(o.t - f.t) >= GAP)) chosen.push(f);
  chosen.sort((a, b) => a.t - b.t);
  const FLASH = 0.08;   // seconds each flash lasts: the light rises in a few milliseconds and dies away
  // one light can carry them all when they never overlap; made now, at load, so no shader has to be rebuilt later.
  // Even dark, a light is shaded on every lit pixel: up to half a millisecond a frame at 1080p, measured on an M3 Pro.
  // A level that needs that time back passes { light: false }, and the flash is then only the glow at the point.
  const lights = opts.light === false ? [] : [new THREE.PointLight(0xffd2a0, 0, 1.5, 2)];
  for (const l of lights) { l.castShadow = false; l.name = 'spark_flash'; span.add(l); }
  const warm = new THREE.Color().setRGB(1, 0.62, 0.32), cold = new THREE.Color().setRGB(0.72, 0.82, 1);

  // the instances
  const count = rows.length / 20, data = new Float32Array(rows);
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3));
  quad.setIndex([0, 1, 2, 2, 1, 3]);
  const buf = new THREE.InstancedInterleavedBuffer(data, 20, 1);
  ['aStart', 'aVel', 'aLook', 'aFork', 'aMore'].forEach((name, i) => quad.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  quad.instanceCount = count;
  const uniforms = {
    uTime: { value: -10 }, uShutter: { value: SHUTTER }, uFloor: { value: FLOOR }, uWall: { value: WALL },
    uGlow: { value: GLOW }, uFade: { value: FADE }, uGravity: { value: new THREE.Vector3(0, -G, 0) }, uHalf: { value: new THREE.Vector2(640, 360) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const mesh = new THREE.Mesh(quad, material);
  mesh.name = 'sparks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;   // after the glass, so a pane in front of the deck does not dim them
  const view = new THREE.Vector4();
  mesh.onBeforeRender = (renderer) => { renderer.getCurrentViewport(view); uniforms.uHalf.value.set(view.z / 2, view.w / 2); };
  span.add(mesh);

  const q = new THREE.Quaternion();
  const sparks = {
    mesh, lights,
    // seconds of chain time each streak is smeared over. A level that plays the chain slowed can set it to its
    // speed / 60, as a fast camera would see it: short dashes instead of long smears crawling across the screen.
    shutter: SHUTTER,
    pose(t) {
      uniforms.uTime.value = t;
      uniforms.uShutter.value = sparks.shutter;
      // gravity points down the world however far the span has turned
      span.getWorldQuaternion(q);
      uniforms.uGravity.value.set(0, -G, 0).applyQuaternion(q.invert());
      const l = lights[0];
      if (!l) return;
      l.intensity = 0;
      if (reduced?.matches) return;
      for (const f of chosen) {
        const u = t - f.t;
        if (u < 0 || u >= FLASH) continue;
        l.position.copy(f.at);
        l.color.copy(f.arc ? cold : warm);
        l.intensity = f.peak * (1 - Math.exp(-u / 0.004)) * (1 - u / FLASH) ** 2;
      }
    },
  };
  return sparks;
}
