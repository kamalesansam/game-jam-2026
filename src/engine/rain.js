import * as THREE from 'three';

// Rain, built from textures rendered in Blender (tools/blender/rain.py):
//   rain_beads.png    still beads on the glass: normal in RGB, water cover in A, a 0.4 m tile
//   rain_runs.png     drops running down the glass, 32 frames of a 0.25 x 0.5 m tile
//   rain_streaks.png  eight falling drops, motion-blurred over 1/50 s
//   rain_splash.png   a drop hitting the ledge, 8 frames
// Rain is almost invisible water. What you see is light: the street bent through each bead on the glass,
// and falling drops only where something bright is behind them or the kitchen light catches them.

const RUN_FRAMES = 32, RUN_FPS = 15;

function load(url, { srgb = false, repeat = false } = {}) {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Shared: where a ray from the camera lands on the backdrop picture, and how bright the street is there.
const BACKDROP_GLSL = `
  uniform sampler2D uBackdrop; uniform vec3 uBdCenter; uniform vec2 uBdSize;
  vec2 backdropUv(vec3 from, vec3 dir){
    float t = (uBdCenter.z - from.z) / dir.z;
    vec3 hit = from + dir * t;
    return (hit.xy - uBdCenter.xy) / uBdSize + 0.5;
  }`;

function backdropUniforms(room) {
  const bd = room.data.backdrop;
  return {
    uBackdrop: { value: room.backdrop.material.map },
    uBdCenter: { value: new THREE.Vector3().fromArray(bd.center) },
    uBdSize: { value: new THREE.Vector2(bd.width, bd.height) },
  };
}

// ---------------------------------------------------------------- water on the window
// Each bead is a small lens: the shader bends the view ray by the bead's normal and reads the street picture
// where the bent ray lands, so every drop holds a tiny, upside-down, softened copy of the lamps outside.
// Bead rims go dark where the light inside the drop reflects away, and the kitchen lamp glints on the tops.
export function rainGlass(room, base, { lamp = new THREE.Vector3(), lampColor = new THREE.Color(1, 0.6, 0.3), haze = 0.12, hazeGlow = 1.2, hazeTint = new THREE.Color(0, 0, 0) } = {}) {
  const w = room.data.window;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uSize: { value: new THREE.Vector2(w.width, w.height) },
      uBeads: { value: load(`${base}/rain_beads.png`, { repeat: true }) },
      uRuns: { value: load(`${base}/rain_runs.png`) },
      uLamp: { value: lamp.clone() }, uLampColor: { value: lampColor.clone() }, uHaze: { value: haze }, uHazeGlow: { value: hazeGlow }, uHazeTint: { value: hazeTint },
      ...backdropUniforms(room),
    },
    vertexShader: `
      varying vec2 vUv; varying vec3 vWorld;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
      uniform float uTime; uniform vec2 uSize; uniform sampler2D uBeads; uniform sampler2D uRuns;
      uniform vec3 uLamp; uniform vec3 uLampColor; uniform float uHaze; uniform float uHazeGlow; uniform vec3 uHazeTint;
      ${BACKDROP_GLSL}
      varying vec2 vUv; varying vec3 vWorld;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      // one frame of the running-drop flipbook, for a tile-local position l in 0..1
      vec4 runFrame(float f, vec2 l){
        f = mod(f, ${RUN_FRAMES}.0);
        vec2 cell = vec2(mod(f, 8.0), floor(f / 8.0));
        vec2 uv = vec2((cell.x + l.x) / 8.0, 1.0 - (cell.y + 1.0 - l.y) / 4.0);
        uv = clamp(uv, vec2((cell.x + 0.002) / 8.0, 1.0 - (cell.y + 0.998) / 4.0), vec2((cell.x + 0.998) / 8.0, 1.0 - (cell.y + 0.002) / 4.0));
        return texture2D(uRuns, uv);
      }
      vec4 runs(vec2 p){
        vec2 tile = vec2(0.25, 0.5);
        vec2 id = floor(p / tile);
        vec2 l = fract(p / tile);
        float r = hash(id);
        if (r > 0.5) l.x = 1.0 - l.x;                          // mirror half the tiles so the pattern never lines up
        float f = uTime * ${RUN_FPS}.0 * (0.8 + 0.4 * hash(id + 7.0)) + r * ${RUN_FRAMES}.0;
        vec4 a = runFrame(floor(f), l), b = runFrame(floor(f) + 1.0, l);
        vec4 c = mix(a, b, fract(f));
        if (r > 0.5) c.r = 1.0 - c.r;                           // a mirrored normal points the other way
        return c;
      }

      void main(){
        vec2 p = vUv * uSize;                                    // metres across the glass
        vec4 b = texture2D(uBeads, p / 0.4);
        vec4 b2 = texture2D(uBeads, p / 0.4 * 1.7 + 0.31);       // a second, smaller layer of mist beads
        vec4 rn = runs(p);
        // a running drop sweeps the beads off its path
        float wipe = smoothstep(0.0, 0.5, rn.a);
        float aB = b.a * (1.0 - wipe);
        float aB2 = b2.a * (1.0 - wipe) * 0.8;
        vec3 n = vec3(0.0, 0.0, 1.0);
        float cover = 0.0;
        if (aB2 > 0.0) { n = mix(n, b2.rgb * 2.0 - 1.0, aB2); cover = aB2; }
        if (aB > 0.0)  { n = mix(n, b.rgb * 2.0 - 1.0, aB); cover = max(cover, aB); }
        if (rn.a > 0.0){ n = mix(n, rn.rgb * 2.0 - 1.0, rn.a); cover = max(cover, rn.a); }
        n = normalize(n);

        vec3 view = normalize(vWorld - cameraPosition);
        // the bent ray: a drop is a strong lens, so the tilt of its surface swings the ray a long way
        vec3 bent = normalize(view - vec3(n.xy, 0.0) * 0.55);
        vec2 buv = backdropUv(vWorld, bent);
        float inside = step(0.0, buv.x) * step(buv.x, 1.0) * step(0.0, buv.y) * step(buv.y, 1.0);
        vec3 street = textureLod(uBackdrop, clamp(buv, 0.0, 1.0), 1.5).rgb * mix(0.35, 1.0, inside);
        // dark rims: near the edge of a drop the light reflects away inside it, so the street is not seen there
        float rim = smoothstep(0.25, 0.85, n.z);
        vec3 col = street * mix(0.22, 1.1, rim);
        // the kitchen behind you reflects off the curved water: warm glint from the lamp, faint warm sheen
        vec3 toLamp = normalize(uLamp - vWorld);
        vec3 h = normalize(toLamp - view);
        float spec = pow(max(dot(n, h), 0.0), 180.0);
        float fres = pow(1.0 - max(dot(n, -view), 0.0), 4.0);
        col += uLampColor * (spec * 6.0 + fres * 0.05);
        float a = smoothstep(0.02, 0.35, cover);

        // the glass itself: a thin film of wet haze, cleared where drops have run down
        float haze = uHaze * (1.0 - smoothstep(0.0, 0.2, rn.a));
        vec3 hazeCol = textureLod(uBackdrop, clamp(backdropUv(vWorld, view), 0.0, 1.0), 5.0).rgb * uHazeGlow + uHazeTint;   // tint: the room's own light caught in the mist on the glass
        col = mix(hazeCol, col, a);
        a = max(a, haze);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w.width, w.height), material);
  mesh.renderOrder = 3;
  mesh.userData.tick = (t) => { material.uniforms.uTime.value = t; };
  return mesh;
}

// ---------------------------------------------------------------- rain falling outside
// Thousands of drops, each a quad carrying one Blender-rendered motion-blurred drop. They move on the GPU.
// A drop shows only as much as the light behind it (read from the street picture along the view ray) and the
// spill of warm light from the kitchen window, so rain stands out against the lamp and vanishes against the dark.
export function rainFall(room, base, { count = 4200, box = [9, 6.5, 4.2], windowLight = new THREE.Color(1.0, 0.62, 0.32) } = {}) {
  const w = room.data.window;
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random();
    seed[i * 4 + 2] = Math.pow(Math.random(), 0.7);            // more drops far away than close up
    seed[i * 4 + 3] = Math.random();
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const origin = new THREE.Vector3(w.center[0], 0, w.center[2] - 0.12);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 }, uTex: { value: load(`${base}/rain_streaks.png`) },
      uOrigin: { value: origin }, uBox: { value: new THREE.Vector3(...box) },
      uWin: { value: new THREE.Vector4(w.center[0], w.center[1], w.width, w.height) },
      uWinLight: { value: windowLight },
      ...backdropUniforms(room),
    },
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime; uniform vec3 uOrigin; uniform vec3 uBox; uniform vec4 uWin; uniform vec3 uWinLight;
      ${BACKDROP_GLSL}
      varying vec2 vUv; varying vec3 vLight; varying float vVariant;
      void main(){
        float speed = 7.0 + aSeed.w * 2.5;                       // metres a second, about terminal speed
        float y = uBox.y - mod(aSeed.y * uBox.y + uTime * speed, uBox.y) - 0.4;
        float depth = aSeed.z * uBox.z;                           // metres out from the glass
        vec3 c = uOrigin + vec3((aSeed.x - 0.5) * uBox.x - y * 0.05, y, -depth);   // a slight lean, from the wind
        // a quad 3 cm wide and 24 cm long (the drop's 1/50 s smear), standing upright, turned to face the camera
        vec3 toCam = cameraPosition - c; toCam.y = 0.0; toCam = normalize(toCam);
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        vec3 pos = c + side * position.x * 0.03 + vec3(0.0, 1.0, 0.0) * position.y * 0.24;
        vUv = uv; vVariant = floor(aSeed.w * 8.0);
        // light behind the drop: the street picture, blurred, along the ray from the eye through the drop
        vec3 dir = normalize(c - cameraPosition);
        vec2 buv = backdropUv(c, dir);
        vec3 behind = textureLod(uBackdrop, clamp(buv, 0.0, 1.0), 4.0).rgb;
        float lum = dot(behind, vec3(0.3, 0.55, 0.15));
        // light from the kitchen: strongest just outside the glass, falling off with distance and outside the frame
        vec2 off = abs(c.xy - uWin.xy) / (uWin.zw * 0.5);
        float inBeam = smoothstep(1.6, 0.6, max(off.x, off.y * 1.2));
        vec3 spill = uWinLight * inBeam * exp(-depth * 1.1) * 0.35;
        vLight = behind * 3.0 + vec3(smoothstep(0.08, 0.5, lum)) * behind * 6.0 + spill;
        vLight *= mix(1.0, 0.45, aSeed.z);                        // far drops are thinner on screen
        gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uTex; varying vec2 vUv; varying vec3 vLight; varying float vVariant;
      void main(){
        vec2 uv = vec2((vVariant + vUv.x) / 8.0, vUv.y);
        float a = texture2D(uTex, uv).a;
        gl_FragColor = vec4(vLight * a, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.tick = (t) => { material.uniforms.uTime.value = t; };
  return mesh;
}

// ---------------------------------------------------------------- mist
// Heavy rain fills the air with spray that glows around every light. Two slow sheets of drifting noise,
// lit by the street picture behind them, so the haze is bright only around the lamps and lit windows.
export function rainMist(room, { layers = [1.3, 2.6] } = {}) {
  const w = room.data.window;
  const group = new THREE.Group();
  const mats = [];
  for (const [i, depth] of layers.entries()) {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uSeed: { value: i * 17.0 }, ...backdropUniforms(room) },
      vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: `
        uniform float uTime; uniform float uSeed;
        ${BACKDROP_GLSL}
        varying vec3 vWorld;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++){ s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
        void main(){
          vec2 q = vWorld.xy * 0.55 + vec2(uTime * 0.09, -uTime * 0.22) + uSeed;
          float m = fbm(q + fbm(q * 0.7 - uTime * 0.05));
          m = smoothstep(0.35, 0.85, m);
          vec3 dir = normalize(vWorld - cameraPosition);
          vec3 light = textureLod(uBackdrop, clamp(backdropUv(vWorld, dir), 0.0, 1.0), 6.0).rgb;
          gl_FragColor = vec4(light * m * 0.55 + vec3(0.004, 0.006, 0.012) * m, 1.0);
        }`,
    });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), material);
    sheet.position.set(w.center[0], w.center[1], w.center[2] - depth);
    sheet.renderOrder = 1;
    group.add(sheet);
    mats.push(material);
  }
  group.userData.tick = (t) => { for (const m of mats) m.uniforms.uTime.value = t; };
  return group;
}

// ---------------------------------------------------------------- splashes and ripples on the outside ledge
// The ledge under the window holds a film of water. Drops land on it: each one a Blender-rendered splash crown
// (8 frames, 60 ms) and a ring that spreads across the film and fades.
export function rainLedge(room, base, { count = 26, ledge = 0.16, windowLight = new THREE.Color(1.0, 0.62, 0.32) } = {}) {
  const w = room.data.window;
  const y0 = w.center[1] - w.height / 2 + 0.004;
  const z0 = w.center[2] - 0.04 - ledge / 2;
  const group = new THREE.Group();

  // ripple rings on the water film: drawn as glints of the window light on each ring's crest
  const film = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uLight: { value: windowLight }, uSize: { value: new THREE.Vector2(w.width, ledge) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uLight; uniform vec2 uSize; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 p = vUv * uSize;
        float s = 0.0;
        for (int k = 0; k < 2; k++){
          vec2 cell = vec2(0.09 + float(k) * 0.03);
          vec2 g = floor(p / cell); vec2 f = p / cell - g - 0.5;
          float h = hash(g + float(k) * 9.1);
          float life = fract(uTime * (0.9 + h) + h * 7.0);       // each cell gets a drop about once a second
          vec2 c = (vec2(hash(g + 3.3), hash(g + 5.7)) - 0.5) * 0.5;
          float d = length((f - c) * cell) ;
          float r = life * 0.035;
          float ring = exp(-pow((d - r) / 0.0025, 2.0)) * (1.0 - life) * (1.0 - life);
          s += ring;
        }
        float edge = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        gl_FragColor = vec4(uLight * s * 0.35 * edge + vec3(0.01, 0.012, 0.016) * edge, 1.0);
      }`,
  });
  const filmMesh = new THREE.Mesh(new THREE.PlaneGeometry(w.width, ledge), film);
  filmMesh.rotation.x = -Math.PI / 2;
  filmMesh.position.set(w.center[0], y0, z0);
  group.add(filmMesh);

  // splash crowns
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const seed = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { seed[i * 3] = Math.random(); seed[i * 3 + 1] = Math.random(); seed[i * 3 + 2] = Math.random(); }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
  geo.instanceCount = count;
  const splash = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uTex: { value: load(`${base}/rain_splash.png`) }, uLight: { value: windowLight },
      uLedge: { value: new THREE.Vector4(w.center[0], y0, z0, w.width) }, uDepth: { value: ledge } },
    vertexShader: `
      attribute vec3 aSeed; uniform float uTime; uniform vec4 uLedge; uniform float uDepth;
      varying vec2 vUv; varying float vFrame;
      void main(){
        float period = 0.5 + aSeed.z * 0.9;
        float cyc = uTime / period + aSeed.x * 13.0;
        float k = floor(cyc);
        float life = fract(cyc) * period;                         // seconds since this drop landed
        vFrame = life < 0.06 ? floor(life / 0.06 * 8.0) : -1.0;   // the crown lasts 60 ms
        float hx = fract(sin(k * 12.9898 + aSeed.y * 78.233) * 43758.5453);
        float hz = fract(sin(k * 4.1414 + aSeed.x * 21.17) * 24634.6345);
        vec3 c = vec3(uLedge.x + (hx - 0.5) * uLedge.w * 0.95, uLedge.y, uLedge.z + (hz - 0.5) * uDepth * 0.8);
        vec3 toCam = cameraPosition - c; toCam.y = 0.0; toCam = normalize(toCam);
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        vec3 pos = c + side * position.x * 0.05 + vec3(0.0, 1.0, 0.0) * (position.y * 0.05 + 0.012);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uTex; uniform vec3 uLight; varying vec2 vUv; varying float vFrame;
      void main(){
        if (vFrame < 0.0) discard;
        vec4 s = texture2D(uTex, vec2((vFrame + vUv.x) / 8.0, vUv.y));
        gl_FragColor = vec4((s.rgb * 0.6 + uLight * 0.5) * s.a, 1.0);
      }`,
  });
  const crowns = new THREE.Mesh(geo, splash);
  crowns.frustumCulled = false;
  group.add(crowns);
  group.userData.tick = (t) => { film.uniforms.uTime.value = t; splash.uniforms.uTime.value = t; };
  return group;
}

// Everything above, placed at the room's window. Returns the objects and one tick for the frame loop.
// opts (all optional, from a room's room.json "fx.rain"): lamp (a light name for the glint on the drops),
// ledge (false for a window with no sill, such as a glass wall high up), count, depth (metres of rain outside),
// spill ([r, g, b], the room's light falling on the rain just outside the glass), haze, hazeGlow and hazeTint (how misted the glass is, and the room light caught in it).
export function addRain(room, base, opts = {}) {
  const key = room.lights[opts.lamp || 'key'];
  const lamp = key ? key.position.clone() : new THREE.Vector3(0, 2.5, 0);
  const lampColor = key ? key.color.clone() : new THREE.Color(1, 0.6, 0.3);
  const w = room.data.window;
  const glass = rainGlass(room, base, { lamp, lampColor, haze: opts.haze ?? 0.12, hazeGlow: opts.hazeGlow ?? 1.2,
    hazeTint: opts.hazeTint ? new THREE.Color().setRGB(...opts.hazeTint) : undefined });
  glass.position.set(w.center[0], w.center[1], w.center[2] - 0.04);
  const spill = opts.spill ? new THREE.Color().setRGB(...opts.spill) : undefined;
  const fallOpts = {};
  if (opts.count) fallOpts.count = opts.count;
  if (opts.depth || opts.wide) fallOpts.box = [Math.max(9, w.width + 3), Math.max(6.5, w.height + 3.5), opts.depth || 4.2];
  if (spill) fallOpts.windowLight = spill;
  const fall = rainFall(room, base, fallOpts);
  const mist = rainMist(room);
  const parts = [glass, fall, mist];
  if (opts.ledge !== false) parts.push(rainLedge(room, base, spill ? { windowLight: spill } : {}));
  return { parts, tick: (t) => { for (const p of parts) p.userData.tick(t); } };
}

// ---------------------------------------------------------------- rain on any glass, under a 360 degree sky
// For rooms whose outside is a sphere carrying a 360 degree picture (the studio) instead of one flat backdrop.
// Each glass mesh gets a twin drawn just over it with the same drops, laid out in metres on the glass itself:
// across the pane and down its slope, so drops run down walls and sit as beads on a flat roof. The bent view
// ray is traced to the sky sphere, so each drop holds a small copy of the city behind it.
// sky: { texture, center (Vector3), radius }; u runs with the compass bearing (north in the middle) and v with height,
// the way tools/blender/studio.py lays it out.
export function rainOnGlass(meshes, base, { sky, lamp = new THREE.Vector3(), lampColor = new THREE.Color(1, 0.6, 0.3), haze = 0.12, hazeGlow = 1.2, hazeTint = [0, 0, 0], glint = 6 } = {}) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: {
      uTime: { value: 0 },
      uBeads: { value: load(`${base}/rain_beads.png`, { repeat: true }) },
      uRuns: { value: load(`${base}/rain_runs.png`) },
      uSky: { value: sky.texture }, uSkyC: { value: sky.center.clone() }, uSkyR: { value: sky.radius },
      uLamp: { value: lamp.clone() }, uLampColor: { value: lampColor.clone() }, uGlint: { value: glint },
      uHaze: { value: haze }, uHazeGlow: { value: hazeGlow }, uHazeTint: { value: new THREE.Color().setRGB(...hazeTint) },
    },
    vertexShader: `
      varying vec3 vWorld; varying vec3 vN;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `
      uniform float uTime; uniform sampler2D uBeads; uniform sampler2D uRuns;
      uniform sampler2D uSky; uniform vec3 uSkyC; uniform float uSkyR;
      uniform vec3 uLamp; uniform vec3 uLampColor; uniform float uGlint; uniform float uHaze; uniform float uHazeGlow; uniform vec3 uHazeTint;
      varying vec3 vWorld; varying vec3 vN;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec4 runFrame(float f, vec2 l){
        f = mod(f, ${RUN_FRAMES}.0);
        vec2 cell = vec2(mod(f, 8.0), floor(f / 8.0));
        vec2 uv = vec2((cell.x + l.x) / 8.0, 1.0 - (cell.y + 1.0 - l.y) / 4.0);
        uv = clamp(uv, vec2((cell.x + 0.002) / 8.0, 1.0 - (cell.y + 0.998) / 4.0), vec2((cell.x + 0.998) / 8.0, 1.0 - (cell.y + 0.002) / 4.0));
        return texture2D(uRuns, uv);
      }
      vec4 runs(vec2 p){
        vec2 tile = vec2(0.25, 0.5);
        vec2 id = floor(p / tile); vec2 l = fract(p / tile);
        float r = hash(id);
        if (r > 0.5) l.x = 1.0 - l.x;
        float f = uTime * ${RUN_FPS}.0 * (0.8 + 0.4 * hash(id + 7.0)) + r * ${RUN_FRAMES}.0;
        vec4 c = mix(runFrame(floor(f), l), runFrame(floor(f) + 1.0, l), fract(f));
        if (r > 0.5) c.r = 1.0 - c.r;
        return c;
      }
      // where a ray from p leaves through the sky sphere, as that sphere's picture coordinates
      vec2 skyUv(vec3 p, vec3 d){
        vec3 o = p - uSkyC;
        float b = dot(o, d), c = dot(o, o) - uSkyR * uSkyR;
        float t = -b + sqrt(max(b * b - c, 0.0));
        vec3 h = normalize(o + d * t);
        // game axes to Blender's: x east, -z north, y up
        float az = atan(h.x, -h.z);                    // bearing from north towards east
        float el = asin(clamp(h.y, -1.0, 1.0));
        return vec2(fract((az + 1.5707963) / 6.2831853), (el + 1.5707963) / 3.1415927);
      }
      void main(){
        vec3 N = normalize(vN);
        vec3 view = normalize(vWorld - cameraPosition);
        if (dot(N, view) > 0.0) N = -N;                 // the side facing the eye
        // down the slope of the glass, and across it; on flat glass "down" is any fixed direction
        vec3 down = vec3(0.0, -1.0, 0.0) - N * dot(vec3(0.0, -1.0, 0.0), N);
        float steep = length(down);
        down = steep > 0.05 ? down / steep : normalize(cross(N, vec3(1.0, 0.0, 0.0)));
        vec3 across = normalize(cross(N, down));
        vec2 p = vec2(dot(vWorld, across), -dot(vWorld, down));
        vec4 b = texture2D(uBeads, p / 0.4);
        vec4 b2 = texture2D(uBeads, p / 0.4 * 1.7 + 0.31);
        vec4 rn = runs(p) * smoothstep(0.25, 0.6, steep);   // drops only run where the glass slopes enough
        float wipe = smoothstep(0.0, 0.5, rn.a);
        float aB = b.a * (1.0 - wipe), aB2 = b2.a * (1.0 - wipe) * 0.8;
        vec3 n = vec3(0.0, 0.0, 1.0); float cover = 0.0;
        if (aB2 > 0.0) { n = mix(n, b2.rgb * 2.0 - 1.0, aB2); cover = aB2; }
        if (aB > 0.0)  { n = mix(n, b.rgb * 2.0 - 1.0, aB); cover = max(cover, aB); }
        if (rn.a > 0.0){ n = mix(n, rn.rgb * 2.0 - 1.0, rn.a); cover = max(cover, rn.a); }
        n = normalize(n);
        vec3 nW = normalize(across * n.x + (-down) * n.y + N * n.z);
        vec3 bent = normalize(view - (across * n.x - down * n.y) * 0.55);
        vec3 city = textureLod(uSky, skyUv(vWorld, bent), 1.5).rgb;
        float rim = smoothstep(0.25, 0.85, n.z);
        vec3 col = city * mix(0.22, 1.1, rim);
        vec3 h = normalize(normalize(uLamp - vWorld) - view);
        col += uLampColor * (pow(max(dot(nW, h), 0.0), 180.0) * uGlint + pow(1.0 - max(dot(nW, -view), 0.0), 4.0) * 0.05);
        float a = smoothstep(0.02, 0.35, cover);
        float haze = uHaze * (1.0 - smoothstep(0.0, 0.2, rn.a));
        vec3 hazeCol = textureLod(uSky, skyUv(vWorld, view), 5.0).rgb * uHazeGlow + uHazeTint;
        col = mix(hazeCol, col, a);
        gl_FragColor = vec4(col, max(a, haze));
      }`,
  });
  const group = new THREE.Group();
  for (const m of meshes) {
    m.updateMatrixWorld(true);
    const twin = new THREE.Mesh(m.geometry, material);
    twin.matrixAutoUpdate = false;
    twin.matrix.copy(m.matrixWorld);
    twin.renderOrder = 4;
    group.add(twin);
  }
  group.userData.tick = (t) => { material.uniforms.uTime.value = t; };
  return group;
}
