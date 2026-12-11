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
export async function loadRoom(name, renderer, onProgress) {
  const base = `/rooms/${name}`;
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
      mat.emissiveIntensity *= BAKE_GAIN;
      shellParts[kind] = m;
      if (kind === 'floor') {
        // the floor shows only its baked light. Its reflections come from the wet-floor mirror, which is exact,
        // so live lights must not also draw hot highlights on the puddles.
        m.userData.roughnessMap = mat.roughnessMap;
        m.material = new THREE.MeshBasicMaterial({ map: mat.emissiveMap, color: new THREE.Color().setScalar(mat.emissiveIntensity) });
      }
    } else if (mat.name.startsWith('x_steel')) {
      mat.envMapIntensity = 1.3;
      m.castShadow = true;
    } else if (mat.emissiveIntensity > 6) {
      mat.emissiveIntensity = 6;   // lamps: bright enough to bloom, not to blind
    }
  });
  group.add(shell.scene);

  // ---- every placed model
  const props = {};
  for (const a of data.anchors) {
    const o = prop(a.model, { scale: a.scale, hang: a.hang });
    o.position.fromArray(a.pos);
    o.quaternion.fromArray(a.quat);
    o.name = a.name;
    group.add(o);
    props[a.name] = o;
  }

  // ---- lights, for the live objects and for highlights on the baked surfaces
  const lights = {};
  const inside = (p) => Math.abs(p[0]) < data.size[0] / 2 && Math.abs(p[2]) < data.size[2] / 2; // lamps outside are in the backdrop picture
  for (const l of data.lights) {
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
    group.add(backdrop);
  }

  const cameras = {};
  for (const [k, c] of Object.entries(data.cameras)) {
    cameras[k] = { pos: c.pos, look: [c.pos[0] + c.dir[0] * 4, c.pos[1] + c.dir[1] * 4, c.pos[2] + c.dir[2] * 4], fov: c.fov };
  }
  return { name, group, data, props, lights, cameras, env, backdrop, shellParts };
}
