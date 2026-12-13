import * as THREE from 'three';
import { loadGLB, loadModels, loadEnv, prop } from './assets.js';

// Blender watts to three.js candela for point and spot lights: I = P / (4 * pi^2).
const W_TO_CD = 1 / (4 * Math.PI * Math.PI);
// The bake is stored as plain light. This lifts it to sit with the live lights under the game's tone mapping.
const BAKE_GAIN = 2.6;

// A room is built and lit in Blender (tools/blender/<room>.py --export) and arrives as:
//   shell.glb   walls, floor and counters with the light and roughness baked in
//   room.json   where every model, light and camera sits
//   env.hdr     the room seen all the way round, for reflections on live objects
//   backdrop.jpg  the rendered view outside the window
// Stainless steel is never perfectly even: handprints, wipe marks and a brushed grain all change how sharp it reflects.
let grain = null;
function steelGrain() {
  if (grain) return grain;
  const n = 512;
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  const img = g.createImageData(n, n);
  const rnd = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = (x, y, f) => {   // value noise at one frequency, tiling
    const X = x / n * f, Y = y / n * f, xi = Math.floor(X), yi = Math.floor(Y), fx = X - xi, fy = Y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = rnd(xi % f, yi % f), b = rnd((xi + 1) % f, yi % f), cc = rnd(xi % f, (yi + 1) % f), d = rnd((xi + 1) % f, (yi + 1) % f);
    return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const blotch = smooth(x, y, 4) * 0.55 + smooth(x, y, 9) * 0.3 + smooth(x, y, 23) * 0.15;   // handprints and wipe marks
    const brush = rnd(x * 0.013, y) * 0.5 + rnd(x * 0.05, y * 1.7) * 0.5;                        // fine horizontal grain
    const rough = 0.3 + blotch * 0.26 + brush * 0.1;
    const k = (y * n + x) * 4;
    img.data[k] = 255; img.data[k + 1] = Math.round(rough * 255); img.data[k + 2] = 255; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(0.8, 0.8);
  grain.anisotropy = 8;
  return grain;
}

// A placed model can be recoloured by the room (the reference kitchen has a copper rack and a copper espresso machine).
const HSV = `
  vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); float e = 1.0e-10;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x); }
  vec3 hsv2rgb(vec3 c){ vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0); vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www); return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y); }`;
function relook(o, a) {
  o.traverse((m) => {
    if (!m.isMesh) return;
    const mat = m.material = m.material.clone();
    if (a.tint) mat.color.multiply(new THREE.Color().setRGB(a.tint[0], a.tint[1], a.tint[2]));
    if (a.metal !== undefined) { mat.metalness = a.metal; mat.metalnessMap = null; }
    if (a.rough !== undefined) { mat.roughness = a.rough; mat.roughnessMap = null; }
    if (a.hue) {
      const [h, sat, val] = a.hue;
      mat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + HSV)
          .replace('#include <map_fragment>', `#include <map_fragment>
            { vec3 k = rgb2hsv(diffuseColor.rgb); k.x = fract(k.x + ${(h - 0.5).toFixed(4)}); k.y = clamp(k.y * ${sat.toFixed(3)}, 0.0, 1.0); k.z *= ${val.toFixed(3)}; diffuseColor.rgb = hsv2rgb(k); }`);
      };
      mat.customProgramCacheKey = () => 'hue' + a.hue.join('_');
    }
  });
}

export async function loadRoom(name, renderer, onProgress) {
  const base = `/outro/rooms/${name}`;
  const data = await (await fetch(`${base}/room.json`)).json();
  const models = [...new Set(data.anchors.map((a) => a.model))];
  const [shell, env] = await Promise.all([loadGLB(`${base}/shell.glb`), loadEnv(renderer, `${base}/env.hdr`), loadModels(models, onProgress)]);

  const group = new THREE.Group();
  group.name = name;
  const shellParts = {};

  // ---- shell: baked surfaces only need their reflections tuned; the diffuse light is already in the texture
  shell.scene.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = false;
    m.receiveShadow = false;
    const mat = m.material;
    if (mat.name.startsWith('baked_')) {
      const kind = mat.name.slice(6);
      mat.envMapIntensity = { walls: 0.25, marble: 0.45, dark: 0.3 }[kind] ?? 0.3;
      mat.emissiveIntensity *= BAKE_GAIN * ((data.bakeGain && data.bakeGain[kind]) ?? (kind === 'marble' ? 0.6 : 1));   // each room sets how bright its baked light sits
      shellParts[kind] = m;
      if (kind === 'floor') {
        // the floor shows only its baked light. Its reflections come from the wet-floor mirror, which is exact,
        // so live lights must not also draw hot highlights on the puddles.
        m.userData.roughnessMap = mat.roughnessMap;
        m.material = new THREE.MeshBasicMaterial({ map: mat.emissiveMap, color: new THREE.Color().setScalar(mat.emissiveIntensity) });
      }
    } else if (mat.name.startsWith('x_')) {   // plain metals: steel, bronze, copper, brass
      mat.envMapIntensity = data.steelEnv ?? 0.8;
      mat.roughness = 1;                 // the map below carries the real value
      mat.roughnessMap = steelGrain();
      mat.metalnessMap = null;
      m.castShadow = true;
    }
    const fix = data.shellLook && data.shellLook[mat.name];   // the room can trim any shell material for the live view
    if (fix) { if (fix.color) mat.color.setRGB(fix.color[0], fix.color[1], fix.color[2]); if (fix.env !== undefined) mat.envMapIntensity = fix.env; }
    if (mat.name.startsWith('baked_') || mat.name.startsWith('x_')) {
      // handled above
    } else if (mat.emissiveIntensity > 6) {
      mat.emissiveIntensity = 6;   // lamps: bright enough to bloom, not to blind
    }
  });
  group.add(shell.scene);

  // ---- parts that move in the game: each keeps its own pivot
  const parts = {};
  if (data.parts && data.parts.length) {
    const g = await loadGLB(`${base}/parts.glb`);
    g.scene.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = true;
      if (m.material.name.startsWith('x_steel')) { m.material.envMapIntensity = 0.8; m.material.roughness = 1; m.material.roughnessMap = steelGrain(); }
      else m.material.envMapIntensity = 0.5;
    });
    group.add(g.scene);
    for (const n of data.parts) { const o = g.scene.getObjectByName(n); if (o) parts[n] = o; }
  }

  // ---- every placed model
  const props = {};
  for (const a of data.anchors) {
    const o = prop(a.model, { scale: a.scale, hang: a.hang });
    o.position.fromArray(a.pos);
    o.quaternion.fromArray(a.quat);
    o.name = a.name;
    if (a.tint || a.hue || a.metal !== undefined || a.rough !== undefined) relook(o, a);
    group.add(o);
    props[a.name] = o;
  }

  // ---- lights, for the live objects and for highlights on the baked surfaces
  const lights = {};
  const inside = (p) => Math.abs(p[0]) < data.size[0] / 2 && Math.abs(p[2]) < data.size[2] / 2; // lamps outside are in the backdrop picture
  for (const l of data.lights) {
    if (data.live && !data.live.includes(l.name)) continue;   // the rest of the lamps are already in the baked light
    const color = new THREE.Color().setRGB(l.color[0], l.color[1], l.color[2]);
    let light = null;
    if (l.type === 'SPOT') {
      light = new THREE.SpotLight(color, l.watts * W_TO_CD, 14, Math.min(l.angle, 1.2), l.blend, 2);
      light.target.position.set(l.pos[0] + l.dir[0], l.pos[1] + l.dir[1], l.pos[2] + l.dir[2]);
      group.add(light.target);
    } else if (l.type === 'POINT' && inside(l.pos)) {
      light = new THREE.PointLight(color, l.watts * W_TO_CD, 10, 2);
    } else if (l.type === 'AREA' && Math.abs(l.pos[2]) < data.size[2] / 2 + 1.5 && Math.abs(l.pos[0]) < data.size[0] / 2) {
      light = new THREE.PointLight(color, l.watts * W_TO_CD * 0.5, 9, 2);   // a soft panel, stood in for by a point
    }
    if (!light) continue;
    light.position.fromArray(l.pos);
    light.name = l.name;
    group.add(light);
    lights[l.name] = light;
  }

  // ---- the rendered view outside
  let backdrop = null;
  if (data.backdrop) {
    const t = new THREE.TextureLoader().load(`${base}/backdrop.jpg`);
    t.colorSpace = THREE.SRGBColorSpace;
    backdrop = new THREE.Mesh(new THREE.PlaneGeometry(data.backdrop.width, data.backdrop.height), new THREE.MeshBasicMaterial({ map: t, fog: false }));
    backdrop.position.fromArray(data.backdrop.center);
    // a backdrop that is not on the south side says which way it faces: the plane faces +z (south) by default
    backdrop.rotation.y = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 }[data.backdrop.facing || 'south'];
    group.add(backdrop);
  }

  const cameras = {};
  for (const [k, c] of Object.entries(data.cameras)) {
    cameras[k] = { pos: c.pos, look: [c.pos[0] + c.dir[0] * 4, c.pos[1] + c.dir[1] * 4, c.pos[2] + c.dir[2] * 4], fov: c.fov };
  }
  return { name, group, data, props, parts, lights, cameras, env, backdrop, shellParts, shell: shell.scene };
}
