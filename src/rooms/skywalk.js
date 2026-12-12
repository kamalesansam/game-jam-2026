import * as THREE from 'three';
import { loadRoom } from '../engine/room.js';
import { rainOnGlass } from '../engine/rain.js';

// The glass skywalk, level 1. Built and lit in Blender (tools/blender/skywalk_export.py, from the lobby's own skywalk),
// loaded here. The span is one group hinged at its east bearing, so the whole tube can go down in the chain.
const RAIN = '/rooms/kitchen';   // the rain textures are shared by every room

export async function buildSkywalk(renderer, onProgress) {
  const room = await loadRoom('skywalk', renderer, onProgress);
  const { group, data } = room;
  const ticks = [];

  // ---- the city all round, 24 floors up: one picture rendered from mid span (sky.jpg), drawn behind everything
  const sky = await new THREE.TextureLoader().loadAsync('/rooms/skywalk/' + (data.sky || 'sky.jpg'));
  sky.colorSpace = THREE.SRGBColorSpace;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  room.sky = sky;

  // ---- glass: thin, clear, reflecting the city; the floor panes let the street show through
  // the door is thick laminated glass seen from both sides: a dark, low-albedo tint, so a light on the lobby side
  // never turns it into a milky veil, and its reflections come from the clear coat
  const door = (name) => name.startsWith('glass_door');
  const glassOf = (name) => new THREE.MeshPhysicalMaterial({
    name, color: name.includes('floor') ? 0xbcd2dc : door(name) ? 0x1c2327 : 0xd6e6ee, metalness: 0, roughness: 0.03, transparent: true,
    opacity: name.includes('floor') ? 0.22 : door(name) ? 0.16 : 0.1, envMapIntensity: door(name) ? 0.7 : 1.6, depthWrite: false,
    specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide,
  });
  const glass = [];
  const fix = (m) => {
    if (!m.isMesh) return;
    const n = m.material.name || '';
    if (n.startsWith('glass_')) { m.material = glassOf(n); m.renderOrder = 2; glass.push(m); m.castShadow = false; }
    else if (n.startsWith('glow_')) { m.material.toneMapped = true; m.castShadow = false; }
  };
  room.shell.traverse(fix);
  for (const p of Object.values(room.parts)) p.traverse(fix);

  // ---- the landings, lit live. The concrete at each end came out of the bake with no light in it: the fixtures there
  // are a few watts and the 8-bit bake rounds what they give to nothing, so only bloom haze ever showed the walls.
  // Inside the two concrete blocks the baked materials get their own colour back, so the live lights reach them; the
  // four strips of a landing (two in the portal jambs, one in the corner, one over the door) wash the surfaces round
  // them, worked out in these two materials alone so nothing else pays for it; and the soffit downlights are real
  // spots, which also light the people standing there.
  const landing = landingLook();
  room.shell.traverse((m) => { if (m.isMesh && /^baked_ends_/.test(m.material.name || '')) landing.patch(m.material); });
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const d = new THREE.SpotLight(LAND.warm, LAND.down, 7, 1.05, 0.9, 2);
    d.name = `down_${sx > 0 ? 'e' : 'w'}_${sz > 0 ? 's' : 'n'}`;
    d.position.set(sx * 5.54, 2.78, sz * 0.875); d.target.position.set(sx * 5.6, 0, sz * 0.8);
    group.add(d, d.target); room.lights[d.name] = d;
  }
  if (room.lights.door_warm) {   // the west door has the same light over it as the east one (which casts the shadows)
    const w = room.lights.door_warm.clone(); w.name = 'door_warm_w'; w.position.x *= -1; w.castShadow = false;
    group.add(w); room.lights[w.name] = w;
  }

  // ---- the span: everything that belongs to the tube turns about the east bearing
  const span = new THREE.Group();
  span.name = 'span';
  span.position.fromArray(data.span.pivot);
  group.add(span);
  group.updateMatrixWorld(true);
  const onSpan = [];
  room.shell.traverse((m) => { if (m.isMesh && m.name.startsWith('shell_span') || /^sw_(lamp|rail)/.test(m.name)) onSpan.push(m); });
  for (const [n, p] of Object.entries(room.parts)) if (!/^(door_|hold_)/.test(n)) onSpan.push(p);
  for (const m of onSpan) span.attach(m);
  room.span = span;

  // ---- live light: the lamp row moves and dies with the span; the warm door light stays with the tower
  for (const [n, l] of Object.entries(room.lights)) {
    // the baked walls already carry the lamps' light; the live copies are there to light the people, who are not baked,
    // so they are set to what a person standing under a 34 W strip actually receives once tone mapping is through
    if (n.startsWith('lamp_')) { span.attach(l); l.distance = 6; l.decay = 2; l.intensity *= 6; }
  }
  room.lampGlow = [];
  // the lamp rows were baked together into the span's glow meshes; the walls they lit were baked with them, so when the
  // power dies the span's baked light is brought down to what the city alone gives it
  span.traverse((m) => { if (m.isMesh && (/^sw_(lamp_diffusers|rail_lights)/.test(m.name) || /^shell_span_glow/.test(m.name))) room.lampGlow.push(m); });
  room.spanBaked = [];
  span.traverse((m) => { if (m.isMesh && /^shell_span_(frame|floor|metal)/.test(m.name) && m.material) { m.material = m.material.clone(); room.spanBaked.push([m.material, m.material.emissiveIntensity ?? 1, m.material.color ? m.material.color.clone() : null]); } });
  if (room.parts.strip_w_glow) room.lampGlow.push(room.parts.strip_w_glow);
  for (const m of room.lampGlow) m.userData.glow = m.material.emissiveIntensity ?? 1;
  // the city's own glow through the glass, from all round: keeps faces readable once the lamps die
  const city = new THREE.HemisphereLight(0x7f97b8, 0x0d1015, 0.35); city.name = 'city_fill'; group.add(city); room.cityFill = city;
  const warm = room.lights.door_warm;
  if (warm) { warm.castShadow = true; warm.shadow.mapSize.set(1024, 1024); warm.shadow.bias = -0.0008; warm.shadow.camera.near = 0.2; warm.shadow.camera.far = 9; }

  // ---- rain: beads and runs on every pane, refracting the city; drops falling past the glass on both sides
  const skySphere = { texture: sky, center: new THREE.Vector3(0, 1.55, 0), radius: 60 };
  const panes = glass.filter((m) => !m.material.name.includes('door'));
  const beads = rainOnGlass(panes.filter((m) => m.parent !== span), RAIN, { sky: skySphere, haze: 0.06, hazeGlow: 0.9 });
  const beadsSpan = rainOnGlass(panes.filter((m) => m.parent === span), RAIN, { sky: skySphere, haze: 0.05, hazeGlow: 0.9 });
  group.add(beads);
  // the twins on the span copy their pane's place once; they ride with the span from here on
  span.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(span.matrixWorld).invert();
  for (const t of beadsSpan.children) t.matrix.premultiply(inv);
  span.add(beadsSpan);
  ticks.push(beads.userData.tick, beadsSpan.userData.tick);
  const fall = rainOutside(sky, RAIN, data);
  group.add(fall); ticks.push(fall.userData.tick);
  room.rain = fall;

  room.look = data.look || {};
  room.cameras = {
    // the lobby's view down the span from the west portal, and the reference's low view at the bolt
    hero: { pos: [-6.4, 1.5, 0.6], look: [4.6, 1.25, 0], fov: 50 },
    east: { pos: [3.2, 1.6, -0.9], look: [7.2, 1.2, 0.2], fov: 55 },
    bolt: { pos: [-4.56, 0.27, 0.95], look: [4.0, 0.05, -3.2], fov: 52 },
    wide: { pos: [0, 3, 24], look: [0, 0.8, 0], fov: 58 },
  };
  room.tick = (t) => { for (const f of ticks) f(t); };
  return room;
}

// The lamp rows sit just outside the walkable box the room loader keeps lights for, so none of the twelve ever came
// through and nobody on the span was lit by them. Three lights down the middle of the soffit stand in for the two
// rows: a person under them gets what the strips either side would give. They ride with the span, and the level dims
// and kills them with the rest of the lamp row (it takes every light named lamp_). For the level only: the lobby
// lights its lead its own way.
export function lampLights(room) {
  if (Object.keys(room.lights).some((n) => n.startsWith('lamp_'))) return;
  const row = room.data.lights.find((l) => l.name.startsWith('lamp_'));
  if (!row) return;
  for (const [i, x] of [-2.8, 0, 2.8].entries()) {
    const l = new THREE.PointLight(new THREE.Color().setRGB(row.color[0], row.color[1], row.color[2]), 5.5, 6, 2);
    l.name = `lamp_mid_${i}`; l.position.set(x, row.pos[1], 0);
    room.group.add(l); room.group.updateMatrixWorld(true); room.span.attach(l); room.lights[l.name] = l;
  }
}

// The live look of the two landings (see buildSkywalk). Everything is given for the east end; the west end is its
// mirror in x. Strips are [bottom or one end, top or the other end, the way the diffuser faces].
const LAND = {
  warm: new THREE.Color().setRGB(1.0, 0.56, 0.27),      // the warm fixtures, as the door light
  down: 11,                                              // candela of one soffit downlight
  strip: 1.5,                                            // what one strip gives the surfaces round it
  wall: [0.2, 0.195, 0.185],                             // cast concrete under cover
  wet: [0.11, 0.115, 0.125],                             // the same concrete where the rain reaches it
  floor: [0.05, 0.051, 0.055],                          // dark polished granite: mostly reflection
  trim: [0.045, 0.046, 0.05],                            // graphite channels, gaskets, drains
  strips: [
    [[4.825, 0.15, 1.43], [4.825, 2.45, 1.43], [0, 0, -1]],
    [[4.825, 0.15, -1.43], [4.825, 2.45, -1.43], [0, 0, 1]],
    [[6.975, 0.2, 1.6], [6.975, 1.95, 1.6], [-1, 0, 0]],
    [[7.06, 2.41, -0.93], [7.06, 2.41, 0.93], [0, -1, 0]],
  ],
};
function landingLook() {
  const v3 = (i) => LAND.strips.map((s) => new THREE.Vector3().fromArray(s[i]));
  const uniforms = {
    uLandA: { value: v3(0) }, uLandB: { value: v3(1) }, uLandN: { value: v3(2) },
    uLandGlow: { value: LAND.warm.clone().multiplyScalar(LAND.strip) },
    uLandWall: { value: new THREE.Vector3().fromArray(LAND.wall) }, uLandWet: { value: new THREE.Vector3().fromArray(LAND.wet) },
    uLandFloor: { value: new THREE.Vector3().fromArray(LAND.floor) }, uLandTrim: { value: new THREE.Vector3().fromArray(LAND.trim) },
  };
  const patch = (mat) => {
    const trim = /frame$/.test(mat.name);   // the frame group is the dark trim; the floor group is the concrete and the granite
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLandPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvLandPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vLandPos;
        uniform vec3 uLandA[4]; uniform vec3 uLandB[4]; uniform vec3 uLandN[4]; uniform vec3 uLandGlow;
        uniform vec3 uLandWall; uniform vec3 uLandWet; uniform vec3 uLandFloor; uniform vec3 uLandTrim;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 lp = vec3(abs(vLandPos.x), vLandPos.y, vLandPos.z);
          if (lp.x > 4.55 && lp.x < 7.12) {
            vec3 ln = inverseTransformDirection(normal, viewMatrix); ln.x *= sign(vLandPos.x);
            bool under = abs(lp.z) < 1.77 && lp.y > -0.05 && lp.y < 2.84 && !(ln.x < -0.5 && lp.x < 4.66);   // under cover
            bool ground = ln.y > 0.6 && lp.y < 0.12;
            vec3 alb = ${trim ? 'uLandTrim' : 'ground ? uLandFloor : under ? uLandWall : uLandWet'};
            alb *= 0.78 + 0.42 * roughnessFactor;                       // the cast surface is not one even grey
            // where two surfaces of the room meet, less light gets in
            float ao = 1.0;
            if (under && lp.x > 5.04) {
              if (abs(ln.z) < 0.5) ao *= mix(0.55, 1.0, smoothstep(0.0, 0.45, 1.75 - abs(lp.z)));
              if (abs(ln.y) < 0.5) ao *= mix(0.55, 1.0, smoothstep(0.0, 0.45, min(lp.y, 2.8 - lp.y)));
              if (abs(ln.x) < 0.5) ao *= mix(0.55, 1.0, smoothstep(0.0, 0.45, min(7.0 - lp.x, lp.x - 5.05 + step(abs(lp.z), 1.45))));
            }
            alb *= ao;
            // the strips: four points along each, a diffuser that throws most of its light the way it faces
            vec3 wash = vec3(0.0);
            for (int i = 0; i < 4; i++) for (int k = 0; k < 4; k++) {
              vec3 L = mix(uLandA[i], uLandB[i], (float(k) + 0.5) / 4.0) - lp;
              float d2 = dot(L, L); vec3 l = L * inversesqrt(d2);
              float out_ = dot(uLandN[i], -l);
              wash += max(dot(ln, l), 0.0) * (max(out_, 0.0) * 0.8 + 0.2 * step(-0.05, out_)) / (d2 + 0.04);
            }
            totalEmissiveRadiance += alb * RECIPROCAL_PI * uLandGlow * wash * 0.25;
            diffuseColor.rgb = alb;
          }
        }`);
    };
    mat.customProgramCacheKey = () => 'landing_' + (trim ? 'trim' : 'conc');
    mat.needsUpdate = true;
  };
  return { patch };
}

// Rain falling past the tube on both sides: streaks 3 cm wide and 24 cm long, lit by the city behind them along the
// ray from the eye, the way the kitchen's rain is lit by its street picture.
export const SKY_TURN = { value: 0 };   // the sky's turn about y, shared with the background so both agree
function rainOutside(sky, base, data, count = 5200) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random(); seed[i * 4 + 2] = Math.pow(Math.random(), 0.8); seed[i * 4 + 3] = Math.random(); }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const streaks = new THREE.TextureLoader().load(`${base}/rain_streaks.png`);
  const len = data.size[0] + 6;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uTex: { value: streaks }, uSky: { value: sky }, uTurn: SKY_TURN, uLen: { value: len }, uWind: { value: 0 } },
    vertexShader: `
      attribute vec4 aSeed; uniform float uTime; uniform float uLen; uniform float uTurn; uniform float uWind; uniform sampler2D uSky;
      varying vec2 vUv; varying vec3 vLight; varying float vVariant;
      vec2 equirect(vec3 d){ float c = cos(uTurn), s = sin(uTurn); d = vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z);
        return vec2(atan(d.z, d.x) * 0.1591549 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.3183099 + 0.5); }
      void main(){
        float speed = 7.5 + aSeed.w * 2.5;
        float h = 9.0;
        float y = h - mod(aSeed.y * h + uTime * speed, h) - 3.5;
        float side = aSeed.w > 0.5 ? 1.0 : -1.0;
        float off = 1.85 + aSeed.z * 3.2;                           // metres out from the glass, either side
        vec3 c = vec3((aSeed.x - 0.5) * uLen - y * (0.05 + uWind), y, side * off);
        vec3 toCam = cameraPosition - c; toCam.y = 0.0; toCam = normalize(toCam);
        vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        vec3 pos = c + across * position.x * 0.03 + vec3(0.0, 1.0, 0.0) * position.y * 0.24;
        vUv = uv; vVariant = floor(fract(aSeed.w * 7.0) * 8.0);
        vec3 behind = textureLod(uSky, equirect(normalize(c - cameraPosition)), 4.0).rgb;
        float lum = dot(behind, vec3(0.3, 0.55, 0.15));
        vLight = behind * 2.2 + vec3(smoothstep(0.08, 0.5, lum)) * behind * 5.0 + vec3(0.012, 0.016, 0.022);
        vLight *= mix(1.0, 0.4, aSeed.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uTex; varying vec2 vUv; varying vec3 vLight; varying float vVariant;
      void main(){ float a = texture2D(uTex, vec2((vVariant + vUv.x) / 8.0, vUv.y)).a; gl_FragColor = vec4(vLight * a, 1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  mesh.userData.tick = (t) => { material.uniforms.uTime.value = t; };
  return mesh;
}
