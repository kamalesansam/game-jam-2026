import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLBCounted } from './assets.js';

// People come from public/characters: characters.json lists each person's file, height and where the clips live.
let list = null;
const files = new Map();
// bytes in and bytes expected over every person file asked for so far, for the loading screens ('bat:bytes')
const bytes = new Map();
function counted(name) {
  return (got, total) => {
    bytes.set(name, [got, total]);
    let g = 0, t = 0; for (const [a, b] of bytes.values()) { g += a; t += Math.max(a, b); }
    window.dispatchEvent(new CustomEvent('bat:bytes', { detail: { got: g, total: t } }));
  };
}
// Vercel serves GLBs brotli-compressed with no length, so the expected size comes from characters.json ("bytes")
const size = (name) => Object.values(list || {}).find((e) => e.file === name)?.bytes || 0;
const file = (name) => {
  if (!files.has(name)) { const count = counted(name), want = size(name); files.set(name, loadGLBCounted(`/characters/${name}`, (got, total) => count(got, total || want))); }
  return files.get(name);
};
const cast = async () => (list ||= await (await fetch('/characters/characters.json')).json());

// Start fetching everyone a level needs, all at once, before the level asks for them one by one.
// Only these files are fetched: a level page never pulls people it does not use.
export async function preloadPeople(ids) {
  await cast();
  for (const id of ids) {
    const e = list[id]; if (!e) continue;
    file(e.file).catch(() => {});
    if (e.clips && e.clips !== e.file) file(e.clips).catch(() => {});
  }
}

// ---- a light for people only. Nobody is baked into a room, and at night a lead in dark clothes seen from behind
// against a lit doorway is a black cut-out. A film crew answers that with a soft fill from beside the camera and a
// little from above, flagged off the set; three.js has no way to keep a light off the walls, so the same two lights
// are worked out in the people's own materials. It is a fill, not a key: it lifts only what the room's lights leave
// dark, and it is rolled off so a white shirt in shadow comes up no further than a black coat's highlights would
// (the eye does the same in a dim room). A level switches it on (lightPeople); left alone it is off and a person is
// lit by the room's lights only.
const LIGHT = {
  uPeopleFill: { value: new THREE.Color(0, 0, 0) }, uPeopleFar: { value: new THREE.Color(0, 0, 0) }, uPeopleEdge: { value: new THREE.Vector2(1e6, 1e6 + 1) },
  uPeopleTop: { value: 0.3 }, uPeopleCap: { value: 0.085 },
};
// fill: how strong; color: its colour; top: how much of it also comes from overhead; cap: how bright it may lift a
// shadow. ends: where the room changes along x, { from, to, color, fill }: beyond |x| = from the fill turns to that
// colour and strength, fully by |x| = to (the skywalk's warm landings at either end of its cool span).
export function lightPeople({ fill = 0, color = 0xc4d4ec, top = 0.3, cap = 0.085, ends = null } = {}) {
  LIGHT.uPeopleFill.value.set(color).multiplyScalar(fill);
  LIGHT.uPeopleFar.value.set(ends ? ends.color : color).multiplyScalar(ends ? ends.fill ?? fill : fill);
  LIGHT.uPeopleEdge.value.set(ends ? ends.from : 1e6, ends ? ends.to : 1e6 + 1);
  LIGHT.uPeopleTop.value = top; LIGHT.uPeopleCap.value = cap;
}
function lit(mat) {
  if (!mat.isMeshStandardMaterial) return;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, LIGHT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPeopleFill; uniform vec3 uPeopleFar; uniform vec2 uPeopleEdge; uniform float uPeopleTop; uniform float uPeopleCap;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // wrapped, so it rolls off round the body instead of cutting to black: from the camera's left and a little
        // above it (off the lens axis, so a face keeps its shape), and from straight overhead
        vec3 pn = normalize(normal);
        float pf = dot(pn, normalize(vec3(-0.45, 0.35, 1.0))) * 0.5 + 0.5;
        float pt = dot(pn, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) * 0.5 + 0.5;
        float px = abs(((vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition).x);              // where the person stands
        vec3 lift = mix(uPeopleFill, uPeopleFar, smoothstep(uPeopleEdge.x, uPeopleEdge.y, px)) * (pf * pf + uPeopleTop * pt * pt) * BRDF_Lambert(material.diffuseColor);
        const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
        lift /= 1.0 + dot(lift, LUM) / uPeopleCap;                                                       // the roll-off
        lift *= 1.0 - smoothstep(0.0, 3.0 * uPeopleCap, dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, LUM));   // shadows only
        reflectedLight.directDiffuse += lift;
      }`);
  };
  mat.customProgramCacheKey = () => 'people_light';
}

export async function loadPerson(id, tint = null) {
  await cast();
  if (!list[id]) id = list.sam ? 'sam' : 'temp';
  const entry = list[id];
  const gltf = await file(entry.file);
  const clipsFrom = entry.clips && entry.clips !== entry.file ? await file(entry.clips) : gltf;
  const model = SkeletonUtils.clone(gltf.scene);
  model.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = true; m.frustumCulled = false;
    m.material = m.material.clone();
    m.material.envMapIntensity = 0.5;
    lit(m.material);
    if (tint) m.material.color.multiply(new THREE.Color(tint));
  });
  const clips = {};
  for (const c of clipsFrom.animations) clips[c.name] = c;
  return { id, model, clips, height: entry.height || 1.75 };
}
