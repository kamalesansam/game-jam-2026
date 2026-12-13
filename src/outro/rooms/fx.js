import * as THREE from 'three';
import { addRain, rainOnGlass } from '../engine/rain.js';
import { lightCone } from '../engine/beams.js';
import { wetFloor } from '../engine/wetfloor.js';

// The live effects a baked room needs on top of its bake: rain on the glass, the wet-floor mirror and beams
// of light through the haze. Any room gets them from the "fx" block of its room.json, written by its Blender
// script. Every field is optional; a room with no "fx" block gets rain (if it has a window and a backdrop),
// a wet floor (if it has a baked floor) and no beams.
//
//   "fx": {
//     "rain":     { "lamp": "key", "ledge": false, "count": 5000, "depth": 6, "spill": [0.4, 0.55, 1.0],
//                   "haze": 0.3, "hazeGlow": 1.4, "hazeTint": [0.02, 0.03, 0.06] } | false,
//                 With no backdrop, rain goes on every mesh whose material starts "glass_game" (or "glassMaterial"),
//                 refracting the 360 degree sky mesh "city_sky" (or "sky").
//     "wetFloor": { "strength": 1.2, "resolution": 768 } | false,
//     "beams":    [ { "light": "rail_spot_0", "intensity": 0.5, "color": [1, 0.7, 0.4], "length": 3.2, "pool": 0.3 } ],
//     "shadow":   "rail_spot_1",                 // the one light that throws live shadows
//     "bakeGain": 1.0 | { "floor": 2.4 },        // multiplies the baked light, to match the Blender render
//     "lights": { "window_fill": 0.3 },          // scales live lights
//     "exposure": 0.9, "fog": { "color": [0.05, 0.06, 0.08], "density": 0.06 }, "envIntensity": 0.9
//   }
//
// Kitchen keeps its own hand-placed effects in rooms/kitchen.js; this is for every room after it.
const RAIN_TEXTURES = '/outro/rooms/kitchen';

export function addRoomFx(room) {
  const { data, group, lights, shellParts } = room;
  const fx = data.fx || {};
  const ticks = [];
  const camTicks = [];

  // baked light level: one number for the whole bake, or one per baked group ({ "floor": 2.4, "walls": 1.2 })
  if (fx.bakeGain) {
    const gain = (kind) => (typeof fx.bakeGain === 'number' ? fx.bakeGain : fx.bakeGain[kind] ?? 1);
    for (const [kind, m] of Object.entries(shellParts)) {
      const k = gain(kind);
      if (k === 1) continue;
      if (m.material.isMeshBasicMaterial) m.material.color.multiplyScalar(k);
      else m.material.emissiveIntensity *= k;
    }
  }

  // live lights: the bake already holds their light on the walls and floor, so some are turned down
  // to light only the live objects the way the render does ({ "window_fill": 0.3 })
  for (const [n, k] of Object.entries(fx.lights || {})) if (lights[n]) lights[n].intensity *= k;

  // rain on the glass and outside it
  if (fx.rain !== false && data.window && data.backdrop && room.backdrop) {
    const rain = addRain(room, RAIN_TEXTURES, fx.rain || {});
    group.add(...rain.parts);
    ticks.push(rain.tick);
  } else if (fx.rain !== false) {
    // no flat backdrop: rain on every glass mesh, refracting the 360 degree sky sphere round the room
    const o = fx.rain || {};
    const glassName = o.glassMaterial || 'glass_game';
    const glass = [];
    let skyMesh = null;
    room.shell.traverse((m) => {
      if (!m.isMesh) return;
      if (m.material.name && m.material.name.startsWith(glassName)) glass.push(m);
      if (m.name.startsWith(o.sky || 'city_sky')) skyMesh = m;
    });
    const skyTex = skyMesh && (skyMesh.material.map || skyMesh.material.emissiveMap);
    if (glass.length && skyTex) {
      group.updateMatrixWorld(true);
      skyMesh.geometry.computeBoundingSphere();
      const sphere = skyMesh.geometry.boundingSphere.clone().applyMatrix4(skyMesh.matrixWorld);
      const key = lights[o.lamp || fx.shadow];
      const rain = rainOnGlass(glass, RAIN_TEXTURES, {
        sky: { texture: skyTex, center: sphere.center, radius: sphere.radius * 0.995 },
        lamp: key ? key.position : undefined, lampColor: key ? key.color : undefined,
        haze: o.haze ?? 0.12, hazeGlow: o.hazeGlow ?? 1.2, hazeTint: o.hazeTint ?? [0, 0, 0], glint: o.glint ?? 6,
      });
      group.add(rain);
      ticks.push(rain.userData.tick);
    }
  }

  // puddles and polished floor that mirror the room
  if (fx.wetFloor !== false && shellParts.floor) {
    const o = fx.wetFloor || {};
    group.updateMatrixWorld(true);
    const mirror = wetFloor(shellParts.floor, { size: [data.size[0], data.size[2]], strength: o.strength ?? 1.0, resolution: o.resolution ?? 768 });
    group.add(mirror);
    room.mirror = mirror;
    camTicks.push(mirror.userData.tick);
  }

  // beams: a cone of lit haze from each named light, pointing where the light points, as long as the light reaches
  for (const b of fx.beams || []) {
    const l = lights[b.light];
    if (!l) continue;
    const length = b.length ?? Math.max(0.5, l.position.y - 0.05);
    const angle = l.isSpotLight ? l.angle : 0.6;
    const color = b.color ? new THREE.Color().setRGB(...b.color) : l.color.clone();
    const cone = lightCone({ color, height: length, radius: Math.tan(angle) * length * (b.spread ?? 0.85), intensity: b.intensity ?? 0.45 });
    cone.position.copy(l.position);
    // the cone opens down its -Y axis: turn that onto the light's direction
    const dir = l.isSpotLight ? l.target.position.clone().sub(l.position).normalize() : new THREE.Vector3(0, -1, 0);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    group.add(cone);
    ticks.push(cone.userData.tick);
    // the pool it throws: the floor is drawn from its bake alone, so a beam's light on it is added here,
    // where the light's axis meets the room
    if (b.pool) {
      group.updateMatrixWorld(true);
      const hit = new THREE.Raycaster(l.position, dir, 0.1, 12).intersectObject(room.shell, true)[0];
      if (hit) group.add(lightPool(hit, l.position, dir, angle, color, b.pool));
    }
  }

  // one light throws live shadows from the people
  const key = lights[fx.shadow];
  if (key) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 0.2;
    key.shadow.camera.far = 9;
  }

  return { tick: (t, camera) => { for (const f of ticks) f(t); for (const f of camTicks) f(camera); } };
}

// A soft disc of light where a spot meets a surface: brightest on the axis, falling off to the cone's edge.
function lightPool(hit, from, dir, angle, color, strength) {
  const dist = hit.distance;
  const r = Math.tan(angle) * dist * 0.8;
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uColor: { value: color.clone().multiplyScalar(strength) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float d = length(vUv - 0.5) * 2.0;
        float k = pow(smoothstep(1.0, 0.0, d), 1.6);
        gl_FragColor = vec4(uColor * k, 1.0);
      }`,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), material);
  disc.position.copy(hit.point).addScaledVector(n, 0.003);
  disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  // stretch along the floor when the light comes in at a slant
  const slant = Math.max(0.35, Math.abs(dir.dot(n)));
  disc.scale.set(1, 1 / slant, 1);
  disc.renderOrder = 1;
  return disc;
}

// Renderer settings a room asks for, with the kitchen's values as the defaults.
export function roomLook(room, { renderer, scene }) {
  const fx = room.data.fx || {};
  renderer.toneMappingExposure = fx.exposure ?? 0.9;
  if (fx.fog) scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...fx.fog.color), fx.fog.density);
  scene.environment = room.env;
  scene.environmentIntensity = fx.envIntensity ?? 0.9;
}
