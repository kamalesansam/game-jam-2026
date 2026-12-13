// The live lobby: the skywalk running in real time behind the home screen, with the chosen lead standing in it.
// The rain falls and runs on the glass, the lamps breathe a little, the camera drifts, and the lead is alive:
// the idle clip, breathing, a weight shift from one leg to the other, and the head turning to look around,
// with a new idle pose picked at random every few seconds. A lead whose model has Hair bones gets them swung (HairSway);
// the lobby's two have none today: Sam's locks and Tanu's painted shell ride on the head.
//
// It draws into a canvas inside the lobby box (.lobby), which menu.js sizes to a 21:9 frame and slides sideways.
// The lobby pictures underneath (public/home/lobby/) are frames of this same view, taken at rest, and stay as the
// fallback (no WebGL, slow machine, less motion). It only runs while the home screen is showing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildSkywalk, SKY_TURN } from '../rooms/skywalk.js';
import { makePost } from '../engine/post.js';
import { HairSway } from '../engine/hairsway.js';
import { makeContactShadow, LAYER as SHADOW_LAYER } from './contact-shadow.js';

// the lobby camera and the lead's mark, as in tools/blender/skywalk.py (Blender (x, y, z) is game (x, z, -y))
const CAM = new THREE.Vector3(-5.0, 0.95, -0.3);
const LEAD = new THREE.Vector3(-1.0, 0.0, 0.6);
const FOV = 40, ASPECT = 21 / 9;
const SCREEN_X = 0.704;   // how far across the frame the lead stands. The lobby pictures are frames of this view: change it and they must be taken again

export function makeLiveLobby(box, { reduced = () => false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'live';
  canvas.setAttribute('aria-hidden', 'true');
  box.append(canvas);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
  catch { canvas.remove(); return null; }   // no WebGL: the pictures stay
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x060a10, 0.02);
  const camera = new THREE.PerspectiveCamera(FOV, ASPECT, 0.05, 400);
  // look down the span, turned left so the lead stands at SCREEN_X across the frame
  const toLead = Math.atan2(-(LEAD.z - CAM.z), LEAD.x - CAM.x);        // bearing in the floor plane, 0 = +x, turning toward -z
  const halfW = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * ASPECT;
  const yaw = toLead + Math.atan((SCREEN_X - 0.5) * 2 * halfW);
  const ahead = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  camera.position.copy(CAM);
  camera.lookAt(CAM.clone().add(ahead));
  const base = camera.quaternion.clone();

  let shadows = [];
  let room = null, post = null, lead = null, ready = false, running = false, raf = 0, last = 0, leadId = null;
  let settled = false;   // the chosen lead has arrived (or cannot be fetched): only then may the first frame show
  const listeners = new Set();
  const emit = () => { for (const f of listeners) f(api); };

  // On a first visit the opening plays over the page while this loads (it is the loading screen). Its pictures come
  // first (window.__introPictures, from index.html and src/intro/start.js), so the two do not split a slow line.
  const afterIntroPictures = () => window.__introPictures || null;

  async function load() {
    await afterIntroPictures();
    room = await buildSkywalk(renderer);
    scene.background = room.sky;
    scene.backgroundRotation.y = SKY_TURN.value = room.look.skyTurn || 0;
    scene.environment = room.env;
    scene.environmentIntensity = room.look.env ?? 0.7;
    renderer.toneMappingExposure = (room.look.exposure ?? 1) * 0.85;
    if (room.look.fog) { scene.fog.color.setRGB(...room.look.fog.color); scene.fog.density = room.look.fog.density; }
    scene.add(room.group);
    // the lead is not baked into the room: light them as the Blender lobby does, cool from the lamp row in front and
    // above, warm from the tower door behind. These lights reach only what is not baked (the person and the rain).
    const key = new THREE.SpotLight(0xbcd6ff, 60, 9, 0.5, 0.6, 2);
    key.position.set(LEAD.x - 1.8, 2.7, LEAD.z - 0.4); key.target.position.set(LEAD.x, 1.45, LEAD.z); scene.add(key, key.target);
    const fill = new THREE.PointLight(0x9fb4d0, 4, 6, 2); fill.position.set(LEAD.x - 2.2, 1.2, LEAD.z + 0.9); scene.add(fill);
    const rim = new THREE.SpotLight(0xffa060, 40, 8, 0.6, 0.7, 2);
    rim.position.set(LEAD.x + 2.4, 2.0, LEAD.z - 0.5); rim.target.position.set(LEAD.x, 1.3, LEAD.z); scene.add(rim, rim.target);
    // a soft fill on the face from the camera's side, a little above the eyes, as a portrait is lit: the key is high, and
    // alone it left the eyes in black sockets and the jaw in a hard black shadow. A narrow cone that reaches the head only.
    {
      const face = new THREE.SpotLight(0xffe6d6, 2.5, 3, 0.16, 1, 2);
      const toCam = new THREE.Vector3(CAM.x - LEAD.x, 0, CAM.z - LEAD.z).normalize();
      face.position.set(LEAD.x + toCam.x * 1.1, 1.72, LEAD.z + toCam.z * 1.1); face.target.position.set(LEAD.x, 1.5, LEAD.z); scene.add(face, face.target);
    }
    // the lead stands on the glass: a tight dark contact shadow where the soles meet it, and a wide faint one from the
    // whole figure blocking the broad lamp row overhead. Without them the lead reads as floating over the street.
    shadows = [
      makeContactShadow(renderer, { size: 1.1, height: 0.22, res: 256, blur: 1.6, darkness: 1.6, opacity: 0.9 }),
      makeContactShadow(renderer, { size: 2.4, height: 1.6, res: 128, blur: 3.5, darkness: 1.2, opacity: 0.6 }),
    ];
    for (const s of shadows) { s.group.position.set(LEAD.x, 0, LEAD.z); scene.add(s.group); }
    // the lobby is a still frame people read text over: far less glow than the level, so lamps stay crisp lines, not haze
    post = makePost(renderer, scene, camera, room.look.post || {});
    resize();
  }

  // ---------------------------------------------------------------- the lead
  // The lobby has its own frozen copies of the two leads (public/home/lobby/avatars/), as Sam approved them on 2026-12-12
  // (from commit 425a681). The game keeps loading public/characters/, which goes on improving. Do not update these copies
  // unless Sam asks.
  const loader = new GLTFLoader();
  const cache = {};
  const made = [];   // every lead built so far, shown or not: warm() sends all their textures to the graphics card
  const fetchLead = (id) => {
    if (!cache[id]) cache[id] = Promise.resolve(afterIntroPictures()).then(() => loader.loadAsync(`/home/lobby/avatars/${id}.glb`)).then((g) => { const p = makePerson(g); made.push(p); return p; }).catch(() => null);
    return cache[id];
  };
  async function setLead(id) {
    leadId = id;
    fetchLead(id);
    const p = await cache[id];
    if (leadId !== id) return;              // chosen again meanwhile
    if (lead) scene.remove(lead.root);
    lead = p;
    if (lead) { scene.add(lead.root); lead.pick(0); }
    settled = true;
    emit();
  }

  function makePerson(gltf) {
    const model = gltf.scene;
    model.traverse((m) => {
      if (!m.isMesh) return;
      m.frustumCulled = false; m.castShadow = false; m.layers.enable(SHADOW_LAYER);
      // Tanu's look comes with her model (tools/glb/lobby_tanu_look.py, lobby_tanu_window.py): three numbers a vertex in
      // _look, and in the vertex colours the shade her hair lays on the head under it. Her model already carries the face
      // and hair of her sheet as a painting; the lobby's lamps, set for a dark coat at night, bleached the one, and its
      // film curve sank the other. x is how much of that painting the screen shows as it is painted, y how much lamp
      // light the surface still takes (the bump map and the gloss go with it), z the brightest the painting may show
      // (it quiets pale smears on the sides of her hair). Cloth is 0, 1, 1: untouched.
      if (m.geometry.attributes._look && !m.material.userData.look) {
        m.material.userData.look = true;
        m.material.emissiveMap = m.material.map; m.material.emissive.setScalar(1);
        m.material.onBeforeCompile = (shader) => {
          shader.uniforms.lookExposure = { get value() { return renderer.toneMappingExposure; } };
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec3 _look;\nvarying vec3 vLook;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvLook = _look;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec3 vLook;
uniform float lookExposure;
// The light that puts the colour c on the screen: the lobby's film curve (three's ACES at the lobby's exposure, in the
// last pass) run backwards. Its two matrices inverted, and its fitted curve solved for what goes in.
vec3 lookUnfilm( vec3 c ) {
	const mat3 OUT_INV = mat3( vec3( 0.64304, 0.05927, 0.00596 ), vec3( 0.31119, 0.93144, 0.06393 ), vec3( 0.04578, 0.00929, 0.93012 ) );
	const mat3 IN_INV = mat3( vec3( 1.76474, - 0.14703, - 0.03634 ), vec3( - 0.67578, 1.16025, - 0.16244 ), vec3( - 0.08896, - 0.01322, 1.19877 ) );
	vec3 y = clamp( OUT_INV * c, 0.0, 0.85 );      // 0.85 keeps the brightest paint under the bloom's threshold
	vec3 qa = 1.0 - 0.983729 * y, qb = 0.0245786 - 0.4329510 * y, qc = - 0.000090537 - 0.238081 * y;
	vec3 v = ( - qb + sqrt( qb * qb - 4.0 * qa * qc ) ) / ( 2.0 * qa );
	return max( IN_INV * v, 0.0 ) * 0.6 / lookExposure;
}`)
            .replace('#include <color_fragment>', `#include <color_fragment>
	float lookCap = min( 1.0, vLook.z / max( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0001 ) );
	diffuseColor.rgb *= vLook.y * lookCap;`)
            .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tnormal = normalize( mix( nonPerturbedNormal, normal, vLook.y ) );')
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	// seen from behind it is the inside of her hair, in its own shade (it shows past the neck)
	totalEmissiveRadiance = lookUnfilm( totalEmissiveRadiance * vLook.x * lookCap * ( gl_FrontFacing ? 1.0 : 0.3 ) ) * min( 1.0, vLook.x * 50.0 );`)
            .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\tmaterial.specularColor *= vLook.y;\n\tmaterial.specularF90 *= vLook.y;')
            // a material puts vertex colour on its base colour only: here it dims everything, the painting and the glints too
            .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n\tgl_FragColor.rgb *= vColor.rgb;\n#endif');
        };
        m.material.customProgramCacheKey = () => 'lobby-look';
        m.material.needsUpdate = true;
      }
    });
    const root = new THREE.Group();
    root.add(model);
    root.position.copy(LEAD);
    root.rotation.y = Math.atan2(CAM.x - LEAD.x, CAM.z - LEAD.z);    // the model faces +z: turn it to the camera
    const mixer = new THREE.AnimationMixer(model);
    const idle = gltf.animations.find((c) => /idle/i.test(c.name)) || gltf.animations[0];
    if (idle) { const a = mixer.clipAction(idle); a.play(); a.time = Math.random() * idle.duration; }
    const bone = {};
    model.traverse((o) => { if (o.isBone) bone[o.name.replace(/ /g, '_')] = o; });
    const B = (n) => bone[`Bip01_${n}`];
    const parts = { pelvis: B('Pelvis'), spine: B('Spine'), chest: B('Spine2') || B('Spine1'), neck: B('Neck'), head: B('Head'),
      lUpper: B('L_UpperArm'), rUpper: B('R_UpperArm') };
    const sway = new HairSway(model);

    // idle poses: where the weight sits and where the head looks. A new one every 5 to 10 seconds, eased in.
    const POSES = [
      { hip: 0, look: 0, tilt: 0, down: 0 },                 // at rest, looking ahead
      { hip: 1, look: 0.35, tilt: 0.04, down: 0.02 },        // weight on the right, looking along the span
      { hip: -1, look: -0.45, tilt: -0.03, down: 0.05 },     // weight on the left, looking out at the city
      { hip: 0.6, look: 0.12, tilt: 0.06, down: 0.18 },      // looking down at the glass floor
      { hip: -0.5, look: -0.15, tilt: 0, down: -0.04 },      // a glance back toward the camera
    ];
    const now = { hip: 0, look: 0, tilt: 0, down: 0 }, goal = { ...POSES[0] };
    let next = 4, t = Math.random() * 10;
    // The turns below are written for the body: x nods forward, y turns to the left, z tips sideways. A bone's own axes
    // are another matter (these Biped bones run along their x, with y forward and z to the left), so each bone gets the
    // turn carried into its own axes, read off the rig as it stands at rest. Without that a look to one side came out
    // as the head tipped over onto the shoulder.
    model.updateWorldMatrix(true, true);
    const body = model.getWorldQuaternion(new THREE.Quaternion()).invert();
    const toBone = new Map();
    for (const b of Object.values(parts)) if (b) toBone.set(b, body.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())).invert());
    const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), e = new THREE.Euler();
    const turn = (b, x, y, z) => {
      if (!b) return;
      const f = toBone.get(b);
      e.set(x, y, z); q.setFromEuler(e); qi.copy(f).invert();
      b.quaternion.multiply(q.premultiply(f).multiply(qi));
    };

    return {
      root,
      pick(i) { Object.assign(goal, POSES[i ?? Math.floor(Math.random() * POSES.length)]); next = 5 + Math.random() * 5; },
      update(dt) {
        t += dt; next -= dt;
        if (next <= 0) this.pick();
        mixer.update(dt);
        const k = 1 - Math.exp(-dt / 0.9);          // ease toward the pose, about a second
        for (const key in now) now[key] += (goal[key] - now[key]) * k;
        const breath = Math.sin(t * Math.PI * 2 / 4.2), micro = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9) * 0.25;
        // weight shift: the pelvis tips toward the standing leg, the spine answers the other way
        turn(parts.pelvis, 0, 0, now.hip * 0.045);
        turn(parts.spine, 0, 0, -now.hip * 0.035);
        // breathing: the chest lifts and opens a little, the shoulders ride on it
        turn(parts.chest, -breath * 0.018, 0, 0);
        turn(parts.lUpper, 0, 0, breath * 0.012);
        turn(parts.rUpper, 0, 0, -breath * 0.012);
        // the head: where the pose looks, plus a small wander so it is never frozen
        turn(parts.neck, now.down * 0.5, now.look * 0.4, now.tilt * 0.5);
        turn(parts.head, now.down * 0.5 + micro * 0.01, now.look * 0.6 + micro * 0.03, now.tilt * 0.5);
        model.updateMatrixWorld(true);
        sway.update(dt);
      },
    };
  }

  // ---------------------------------------------------------------- frame loop, only while the home screen shows
  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1);   // the frame is wider than the window already
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    post?.setSize(w, h, dpr);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(box);

  // While the opening plays, the lobby's first frame is made cheap ahead of time, a little at a time, so it does not stall
  // the flight and the lobby can show the moment the opening ends: one texture sent to the graphics card every few
  // frames, then the shaders built in parallel where the browser can (KHR_parallel_shader_compile). Nothing is drawn.
  let warmed = null;
  function warm() {
    if (warmed || !room) return warmed;
    warmed = (async () => {
      const maps = new Set();
      const take = (o) => { for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v?.isTexture && !v.isRenderTargetTexture) maps.add(v); };
      scene.traverse(take);
      // the lead not standing here too, so changing the lead shows them at once, with no first-frame stall
      await Promise.all(Object.values(cache));
      for (const p of made) p.root.traverse(take);
      for (const t of maps) {
        if (!/^play/.test(document.documentElement.dataset.intro || '')) break;   // over already: the first frame does the rest
        try { renderer.initTexture(t); } catch { /* the first frame sends it */ }
        await new Promise((r) => setTimeout(r, 60));
      }
      try { await renderer.compileAsync(scene, camera); } catch { /* the first frame builds them */ }
    })();
    return warmed;
  }

  let frames = 0, slow = 0;
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    // while the opening (src/intro) plays over the page, the lobby leaves every frame to it. The lobby's own first frame
    // sends every texture to the graphics card in one go, seconds of work, so it is drawn before the opening or after it,
    // never under it.
    if (/^play/.test(document.documentElement.dataset.intro || '')) { last = 0; if (settled) warm(); return; }
    const dt = Math.min(0.05, last ? (ms - last) / 1000 : 0.016);
    last = ms;
    const t = ms / 1000;
    // the camera drifts a few centimetres, as if handheld on a tripod in the wind
    if (!reduced()) {
      camera.position.set(CAM.x + Math.sin(t * 0.11) * 0.04, CAM.y + Math.sin(t * 0.17) * 0.015, CAM.z + Math.sin(t * 0.07) * 0.03);
      camera.quaternion.copy(base).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 0.13) * 0.004, Math.sin(t * 0.09) * 0.006, 0)));
    }
    room.tick?.(t);
    lead?.update(dt);
    if (lead) for (const s of shadows) s.update(scene);
    if (post) post.render(t, dt); else renderer.render(scene, camera);   // post.render takes the clock, not the scene
    // the canvas stays hidden until a frame has been drawn with the lead standing in it: the skywalk never shows empty
    // first, with the lead arriving a moment later
    if (!ready && settled) { ready = true; canvas.classList.add('on'); emit(); }
    // a machine that cannot keep up gets the still pictures back instead of a stuttering lobby
    frames++; if (dt > 1 / 24) slow++;
    if (frames === 120 && slow > 80) { api.stop(); canvas.classList.remove('on'); api.failed = true; emit(); }
  }

  const api = {
    ready: () => ready,
    failed: false,
    onChange(f) { listeners.add(f); },
    setLead,
    preload(ids) { for (const id of ids) fetchLead(id); },   // both leads come down behind the opening: changing the lead is instant
    start() {
      if (running || api.failed || reduced() || !room) return;
      running = true; last = 0; raf = requestAnimationFrame(frame);
    },
    stop() { running = false; cancelAnimationFrame(raf); },
    hasLead: () => !!lead,
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) api.stop(); else if (api.wanted) api.start(); });
  api.loaded = load().then(() => api).catch((err) => { console.warn('live lobby off:', err); canvas.remove(); api.failed = true; return api; });
  return api;
}
