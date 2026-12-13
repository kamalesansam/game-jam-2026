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

// ---- a person who carries their own look (Tanu). Her model has her sheet's face and hair as a painting, and three
// numbers a vertex in _look that say how to show it (tools/glb/lobby_tanu_look.py; the home lobby reads the same numbers
// in src/ui/lobby3d.js): x how much of the painting the screen shows as it is painted, y how much of the room's light
// the surface still takes (the bump map and the gloss go with it), z the brightest the painting may show. Cloth is
// 0, 1, 1: lit by the room like everyone else. So her face is the sheet's face in every room and every film shot,
// instead of whatever each room's lamps made of it.
// The painting is put out as light that lands on the screen in its own colours through the film curve (three's ACES,
// in the last pass) at exposure 1, as far as the room lights her: the light that reaches each point of her face (the
// room's lamps, its sky and the people's fill, shadows and all, as a white card there would get it) against LOOK_ROOM,
// rolled off so a lit room shows the painting as it is and a dark one dims it with everyone else. When the skywalk's
// lamps die, she goes dark with them.
const LOOK_ROOM = 1.2;   // light (luminance) that shows about three quarters of the painting: level 1's walkway gives her face about 2.5, the kitchen at night about 0.3
const LOOK_FLAT = 0.75;  // how far her painted surface's normal is turned to face the camera, for the room's light on it
const LOOK_FRAGMENT = `
varying vec3 vLook;
#define LOOK_FLAT ${LOOK_FLAT.toFixed(3)}
#define LOOK_INSIDE 0.8
// the light that puts the colour c on the screen: the film curve run backwards (its two matrices inverted, and its
// fitted curve solved for what goes in)
vec3 lookUnfilm( vec3 c ) {
	const mat3 OUT_INV = mat3( vec3( 0.64304, 0.05927, 0.00596 ), vec3( 0.31119, 0.93144, 0.06393 ), vec3( 0.04578, 0.00929, 0.93012 ) );
	const mat3 IN_INV = mat3( vec3( 1.76474, - 0.14703, - 0.03634 ), vec3( - 0.67578, 1.16025, - 0.16244 ), vec3( - 0.08896, - 0.01322, 1.19877 ) );
	vec3 y = clamp( OUT_INV * c, 0.0, 0.85 );      // 0.85 keeps the brightest paint under the bloom's threshold
	vec3 qa = 1.0 - 0.983729 * y, qb = 0.0245786 - 0.4329510 * y, qc = - 0.000090537 - 0.238081 * y;
	vec3 v = ( - qb + sqrt( qb * qb - 4.0 * qa * qc ) ) / ( 2.0 * qa );
	return max( IN_INV * v, 0.0 ) * 0.6;
}`;
function look(mat) {
  if (!mat.isMeshStandardMaterial) return;
  const light = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, renderer) => {
    light(sh, renderer);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 _look;\nvarying vec3 vLook;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvLook = _look;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${LOOK_FRAGMENT}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
	float lookCap = min( 1.0, vLook.z / max( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0001 ) );
	diffuseColor.rgb *= vLook.y * lookCap;`)
      // and where she shows her painting, the surface is lit as if it mostly faced the camera: the room's light then says
      // how bright the painting is, not where its shadows fall (the painting has its own), and no crease of the mesh can
      // put a dark spot on her face
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tnormal = normalize( mix( nonPerturbedNormal, normal, vLook.y ) );\n\tnormal = normalize( mix( normal, normalize( vViewPosition ), LOOK_FLAT * min( 1.0, vLook.x * 50.0 ) ) );')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	// seen from behind it is the inside of her hair, in its own shade (it shows past the neck)
	// (the painting is read here, not set as the material's emissive map, so a copy of the material that goes without this
	// patch, as the death card's portrait does, is the plain lit material and does not glow)
	totalEmissiveRadiance = lookUnfilm( texture2D( map, vMapUv ).rgb * vLook.x * lookCap * ( gl_FrontFacing ? 1.0 : LOOK_INSIDE ) ) * min( 1.0, vLook.x * 50.0 );`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\tmaterial.specularColor *= vLook.y;\n\tmaterial.specularF90 *= vLook.y;')
      // as far as the room lights her: the light landing here is what the surface's own diffuse light says, over its colour
      .replace('#include <aomap_fragment>', `{
		const vec3 LOOK_LUM = vec3( 0.2126, 0.7152, 0.0722 );
		float lookLight = dot( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, LOOK_LUM ) / max( dot( BRDF_Lambert( material.diffuseColor ), LOOK_LUM ), 1e-7 );
		totalEmissiveRadiance *= tanh( clamp( lookLight / ${LOOK_ROOM.toFixed(3)}, 0.0, 8.0 ) );   // a room's sky light can come out below nothing at a grazing normal
	}
	#include <aomap_fragment>`)
      // a material puts vertex colour on its base colour only: here it dims everything, the painting and the glints too
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n\tgl_FragColor.rgb *= vColor.rgb;\n#endif');
  };
  mat.customProgramCacheKey = () => 'people_light_look';
  mat.userData.look = true;   // a face built on this material (face.js) keeps this patch under its own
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
    if (m.geometry.attributes._look) look(m.material);
    if (tint) m.material.color.multiply(new THREE.Color(tint));
  });
  const clips = {};
  for (const c of clipsFrom.animations) clips[c.name] = c;
  return { id, model, clips, height: entry.height || 1.75 };
}
