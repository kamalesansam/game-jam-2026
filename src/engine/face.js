import * as THREE from 'three';

// Faces that react: fear, scream, gasp and wince for every character, built when the character loads.
// The characters' faces have no face rig, but their skeleton (Microsoft Rocketbox, MIT) carries face bones at the eyes,
// brows, lips and jaw, and those sit on each face's real features. From them each face gets six shapes (morph targets),
// sculpted here as smooth pushes of the skin around those points:
//   jawOpen      the jaw drops about its hinge below the ears; the lips part and a dark mouth opens between them
//   stretch      the mouth corners pull wide and down, the upper lip lifts: the shape of a scream
//   browsUp      the brows lift, the inner ends most: fear
//   browsDown    the inner brows pull down and together: pain, effort
//   eyesWide     the lids open wide
//   squint       the lids close toward each other and the cheeks lift: a wince
// Expressions mix them (EXPRESSIONS below). face(actor).set('scream', 1, 0.12) eases into one; tick(dt) every frame.
// No gore: a face only ever shows fear, never harm.
export const SHAPES = ['jawOpen', 'stretch', 'browsUp', 'browsDown', 'eyesWide', 'squint'];
export const EXPRESSIONS = {
  calm: {},
  fear: { browsUp: 0.9, eyesWide: 0.9, jawOpen: 0.22, stretch: 0.35 },
  scream: { browsUp: 1, eyesWide: 0.7, jawOpen: 1, stretch: 0.9, browsDown: 0.15 },
  gasp: { browsUp: 0.8, eyesWide: 1, jawOpen: 0.5, stretch: 0.15 },
  wince: { squint: 1, browsDown: 0.9, stretch: 0.6, jawOpen: 0.12 },
};

const V = (o) => o.getWorldPosition(new THREE.Vector3());
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (d2, r) => Math.exp(-d2 / (r * r));

function bone(root, n) { return root.getObjectByName('Bip01_' + n) || root.getObjectByName('Bip01 ' + n); }

// The skin's own record of where every bone was when the skin was bound: a person's rest pose in their own space,
// whatever they are doing and wherever they stand when the face is built.
function restPose(root) {
  let skin = null;
  const head = bone(root, 'Head');
  root.traverse((o) => { if (!skin && o.isSkinnedMesh && head && o.skeleton.bones.includes(head)) skin = o; });
  if (!skin) return null;
  const bones = skin.skeleton.bones, invs = skin.skeleton.boneInverses;
  const headInv = invs[bones.indexOf(head)], headBind = new THREE.Matrix4().copy(headInv).invert();
  const m = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  const headNow = new THREE.Matrix4().copy(head.matrixWorld).invert();
  return {
    head, headInv, headBind,
    at(name) {
      const b = bone(root, name); if (!b) return null;
      const i = bones.indexOf(b);
      if (i >= 0) return new THREE.Vector3().setFromMatrixPosition(m.copy(invs[i]).invert());
      // not one of the skin's joints: it rides the head, so carry it from where the head is now to where it was
      return V(b).applyMatrix4(headNow).applyMatrix4(headBind);
    },
  };
}

// where the features are, in the character's own space at rest, from its face bones (and an override per character)
export function landmarks(root, fix = {}) {
  const rest = restPose(root);
  if (!rest) return null;
  const at = (n) => rest.at(n);
  const L = { eyeL: at('LEye'), eyeR: at('REye'), up: at('MUpperLip'), low: at('MBottomLip'), cL: at('LMouthCorner'), cR: at('RMouthCorner'),
    bInL: at('LInnerEyebrow'), bInR: at('RInnerEyebrow'), bOutL: at('LOuterEyebrow'), bOutR: at('ROuterEyebrow'), jaw: at('MJaw') };
  if (!L.eyeL || !L.eyeR || !L.up) return null;
  // per face corrections (FIX below): abs replaces points, mouth moves the lips' four points together
  if (fix.abs) { for (const [k, v] of Object.entries(fix.abs)) L[k] = new THREE.Vector3(...v); if (fix.abs.eyeL) { L.bInL = L.bInR = L.bOutL = L.bOutR = null; } }
  if (fix.mouth) for (const k of ['up', 'low', 'cL', 'cR']) if (L[k]) L[k].add(new THREE.Vector3(...fix.mouth));
  const s = L.eyeL.distanceTo(L.eyeR);   // the eyes' spacing scales every reach below
  const mouth = L.up.clone().add(L.low || L.up).multiplyScalar(0.5);
  // where the lips meet: a little under the upper lip's bone, not halfway to the lower one
  const seamY = fix.seamY ?? (L.low ? L.up.y - 0.15 * (L.up.y - L.low.y) : L.up.y - s * 0.03);
  if (!L.cL) { L.cL = mouth.clone().add(new THREE.Vector3(s * 0.45, -0.003, -0.012)); L.cR = mouth.clone().add(new THREE.Vector3(-s * 0.45, -0.003, -0.012)); }
  const eyeY = (L.eyeL.y + L.eyeR.y) / 2;
  if (!L.bInL) { const by = eyeY + s * 0.26; L.bInL = new THREE.Vector3(s * 0.4, by, L.eyeL.z + s * 0.45); L.bInR = new THREE.Vector3(-s * 0.4, by, L.eyeL.z + s * 0.45); L.bOutL = new THREE.Vector3(s * 0.85, by - 0.002, L.eyeL.z + s * 0.25); L.bOutR = new THREE.Vector3(-s * 0.85, by - 0.002, L.eyeL.z + s * 0.25); }
  // the jaw's hinge: below and in front of the ears, a little under the eyes
  const hinge = new THREE.Vector3(mouth.x, eyeY - s * (fix.hingeDrop ?? 0.62), mouth.z - s * (fix.hingeBack ?? 1.65));
  return { ...L, s, mouth, eyeY, hinge, seamY, chinY: mouth.y - s * (fix.chin ?? 0.75), rest };
}

// the six shapes for one vertex at p (character space, at rest); writes deltas into out[shape] (Vector3s)
function sculpt(p, L, out, isEye, nrm) {
  const s = L.s, m = L.mouth;
  for (const k of SHAPES) out[k].set(0, 0, 0);
  out.dark = 0; out.jw = 0;
  const front = sstep(L.hinge.z + s * 0.2, L.hinge.z + s * 0.9, p.z);   // the face, not the ears or the back of the head
  const wide = 1 - sstep(s * 1.05, s * 1.5, Math.abs(p.x - m.x));
  // jaw: everything under the lips' seam turns about the hinge; the throat follows less and less
  if (!isEye) {
    const below = sstep(L.seamY + s * 0.006, L.seamY - s * 0.006, p.y);
    const throat = sstep(L.chinY - s * 0.55, L.chinY + s * 0.02, p.y) ;
    // across the mouth: 0 at its middle, 1 at a corner. The lips stay joined at the corners, so the lower lip drops
    // less and less toward them and the upper lip dips a little: the mouth opens as an oval, not a letterbox.
    const mx = (L.cL.x + L.cR.x) / 2, hw = Math.max(Math.abs(L.cL.x - L.cR.x) / 2, s * 0.3);
    const t = Math.abs(p.x - mx) / hw;
    const corner = sstep(0.4, 1.0, t) * (1 - sstep(1.2, 1.9, t));
    const lipZone = 1 - sstep(s * 0.15, s * 0.5, L.seamY - p.y);
    const w = below * front * wide * throat * (1 - 0.62 * corner * lipZone);
    out.jw = Math.abs(p.y - L.seamY) < s * 0.12 && Math.abs(p.x - m.x) < s * 0.55 && p.z > m.z - s * 0.4 ? below : -1;
    if (w > 0) {
      const a = THREE.MathUtils.degToRad(12) * w;
      const y = p.y - L.hinge.y, z = p.z - L.hinge.z;
      out.jawOpen.set(0, (y * Math.cos(a) - z * Math.sin(a)) - y, (y * Math.sin(a) + z * Math.cos(a)) - z);
    }
    // the lips' seam itself sinks deep into the head and goes dark, so the parted lips open on a mouth, not a sheet of skin
    const across = 1 - sstep(0.7, 1.0, t);
    const seam = gauss((p.y - L.seamY) ** 2, s * 0.025) * across * sstep(m.z - s * 0.4, m.z - s * 0.05, p.z);
    out.dark = Math.max(seam, gauss((p.y - L.seamY) ** 2, s * (p.y > L.seamY ? 0.012 : 0.04)) * sstep(L.up.z - s * 0.03, L.up.z - s * 0.1, p.z) * across);
    out.jawOpen.z -= seam * s * 0.75; out.jawOpen.y -= seam * s * 0.2;
    // the upper lip follows the corners down a little
    if (p.y > L.seamY) out.jawOpen.y -= s * 0.343 * 0.3 * corner * gauss((p.y - L.seamY) ** 2, s * 0.22) * front;
    // stretch: corners out and down, upper lip up, lower lip down
    for (const [c, sx] of [[L.cL, 1], [L.cR, -1]]) {
      const g = gauss(p.distanceToSquared(c), s * 0.3);
      out.stretch.x += sx * g * s * 0.13; out.stretch.y -= g * s * 0.07; out.stretch.z -= g * s * 0.04;
    }
    const lipBand = 1 - sstep(s * 0.3, s * 0.55, Math.abs(p.x - m.x));
    out.stretch.y += gauss((p.y - (L.up.y + s * 0.03)) ** 2, s * 0.07) * lipBand * front * s * 0.05 * (p.y > m.y ? 1 : 0);
    out.stretch.y -= gauss((p.y - (L.low ? L.low.y : m.y) + s * 0.03) ** 2, s * 0.08) * lipBand * front * s * 0.05 * (p.y < m.y ? 1 : 0);
    // brows
    for (const [bi, bo, sx] of [[L.bInL, L.bOutL, 1], [L.bInR, L.bOutR, -1]]) {
      const gi = gauss(p.distanceToSquared(bi), s * 0.32), go = gauss(p.distanceToSquared(bo), s * 0.32);
      const forehead = sstep(bi.y - s * 0.1, bi.y + s * 0.15, p.y) * gauss((p.y - bi.y) ** 2, s * 0.7);
      out.browsUp.y += (gi * 0.11 + go * 0.07) * s + forehead * front * wide * s * 0.03;
      out.browsDown.y -= gi * s * 0.07; out.browsDown.x -= sx * gi * s * 0.05; out.browsDown.z += gi * s * 0.02;
    }
  }
  // lids: above and below each eye, outside the eyeball
  for (const e of [L.eyeL, L.eyeR]) {
    if (isEye) break;
    const d2 = (p.x - e.x) ** 2 + (p.y - e.y) ** 2;
    if (p.z < e.z - s * 0.05) continue;
    const ring = gauss(d2, s * 0.3);
    const up = sstep(e.y - s * 0.02, e.y + s * 0.08, p.y), dn = 1 - sstep(e.y - s * 0.08, e.y + s * 0.02, p.y);
    out.eyesWide.y += ring * (up * 0.07 - dn * 0.035) * s;
    out.squint.y += ring * (-up * 0.1 + dn * 0.05) * s;
    // cheeks rise in a wince
    out.squint.y += gauss((p.x - e.x) ** 2 + (p.y - (e.y - s * 0.45)) ** 2, s * 0.35) * s * 0.05;
  }
}

// faces whose features sit off their face bones (read off front and side renders on a centimetre grid, face-lab.html)
export const FIX = {
  sam: { eyes: [-0.0685, -0.0272, 0.0075], abs: { eyeL: [0.038, 1.638, 0.066], eyeR: [-0.023, 1.638, 0.066], up: [0.008, 1.578, 0.088], low: [0.008, 1.568, 0.085], cL: [0.032, 1.576, 0.078], cR: [-0.016, 1.576, 0.078] }, seamY: 1.5762 },
  tanu: { eyes: [-0.0751, -0.0271, 0.011], abs: { eyeL: [0.042, 1.547, 0.06], eyeR: [-0.02, 1.547, 0.06], up: [0.007, 1.4875, 0.075], low: [0.007, 1.478, 0.073], cL: [0.028, 1.485, 0.066], cR: [-0.016, 1.485, 0.066] }, seamY: 1.4855 },
  joel: { mouth: [0, -0.011, 0], seamY: 1.6105 },
  claire: { mouth: [0, -0.015, 0], seamY: 1.4888 },
  frank: { seamY: 1.6142 },
  stranger_courier: { seamY: 1.615 },
  stranger_technician: { seamY: 1.6165 },
  crowd_man: { seamY: 1.6165 },
  crowd_woman: { mouth: [0, -0.006, 0], seamY: 1.5448 },
};

// Where a person's eyes are right now, in the world: the point between them. It follows the eye bones; where those sit
// off the face (FIX eyes: the gap, in the head bone's own axes) it is moved onto the real eyes.
const eyeA = new THREE.Vector3(), eyeB = new THREE.Vector3(), eyeQ = new THREE.Quaternion();
export function eyePoint(root, id) {
  root.updateMatrixWorld(true);
  const l = bone(root, 'LEye'), r = bone(root, 'REye'), h = bone(root, 'Head');
  if (!l || !r) return h ? h.getWorldPosition(new THREE.Vector3()).add(eyeA.set(0, 0.06, 0)) : root.getWorldPosition(new THREE.Vector3()).add(eyeA.set(0, 1.62, 0));
  const p = l.getWorldPosition(new THREE.Vector3()).add(r.getWorldPosition(eyeA)).multiplyScalar(0.5);
  const f = FIX[id];
  if (f && f.eyes && h) p.add(eyeB.set(...f.eyes).applyQuaternion(h.getWorldQuaternion(eyeQ)));
  return p;
}

const HAIR = /hair|groom|locks|brow_cards|ponytail/i;
const EYEBALL = /eye(?!lash|brow)|cornea|iris/i;

// give a loaded character root its face shapes; returns the face controller (or null when it has no face bones)
// the faces already built, by head bone (not kept on the bone itself: three.js copies userData when a person is cloned)
const built = new WeakMap();
export function addFace(root, fix = {}) {
  const hb = bone(root, 'Head');
  if (hb && built.has(hb)) return built.get(hb);   // once per head: a second call hands back the same face
  if (typeof fix === 'string') fix = FIX[fix] || {};
  const L = landmarks(root, fix);
  if (!L) return null;
  const meshes = [], jaws = [], cavityRest = new THREE.Vector3();
  const out = Object.fromEntries(SHAPES.map((k) => [k, new THREE.Vector3()]));
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  const toRoot = new THREE.Matrix4(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), lin = new THREE.Matrix3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    if (o.name === 'face_mouth' || HAIR.test(o.name) || HAIR.test(o.material?.name || '')) return;
    const isEye = EYEBALL.test(o.name) || EYEBALL.test(o.material?.name || '');
    // the rest pose of the skin, in the character's space
    if (o.isSkinnedMesh) toRoot.copy(o.bindMatrix); else toRoot.copy(inv).multiply(o.matrixWorld);
    const back = toRoot.clone().invert(); lin.setFromMatrix4(back);
    const g = o.geometry = o.geometry.clone();
    const pos = g.attributes.position, n = pos.count, nor = g.attributes.normal;
    const nlin = new THREE.Matrix3().getNormalMatrix(toRoot), nv = new THREE.Vector3();
    const targets = SHAPES.map(() => new Float32Array(n * 3));
    const dark = new Float32Array(n), jw = new Float32Array(n); let anyDark = false;
    let any = false;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      if (Math.abs(p.y - L.eyeY) > L.s * 3.2 || Math.abs(p.x - L.mouth.x) > L.s * 2.2) continue;
      if (nor) nv.fromBufferAttribute(nor, i).applyMatrix3(nlin).normalize();
      sculpt(p, L, out, isEye, nor ? nv : null);
      dark[i] = out.dark; jw[i] = out.jw;
      SHAPES.forEach((k, j) => {
        const v = out[k]; if (!v.x && !v.y && !v.z) return;
        d.copy(v).applyMatrix3(lin); targets[j][i * 3] = d.x; targets[j][i * 3 + 1] = d.y; targets[j][i * 3 + 2] = d.z; any = true;
      });
    }
    if (!any) return;
    for (let i = 0; i < n; i++) if (dark[i] > 0.02) { anyDark = true; break; }
    g.morphAttributes.position = targets.map((a) => new THREE.BufferAttribute(a, 3));
    g.morphTargetsRelative = true;
    o.updateMorphTargets();
    o.morphTargetDictionary = Object.fromEntries(SHAPES.map((k, j) => [k, j]));
    o.morphTargetInfluences = SHAPES.map(() => 0);
    if (anyDark) {
      // inside the mouth: the skin that joined the lips sinks in and goes dark as the jaw opens
      g.setAttribute('aDark', new THREE.BufferAttribute(dark, 1));
      const jaw = { value: 0 }; jaws.push(jaw);
      const one = (m0) => {
        const m = m0.clone();
        m.onBeforeCompile = (sh) => {
          sh.uniforms.uJaw = jaw;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDark; varying float vDark;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDark = aDark;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uJaw; varying float vDark;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.008, 0.008), clamp(vDark * uJaw * 3.0, 0.0, 1.0));');
        };
        m.customProgramCacheKey = () => 'face-mouth';
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
    }
    meshes.push(o);
  });
  if (!meshes.length) return null;
  // the inside of the mouth: a dark oval on the head bone, just behind the front of the lips. Closed lips hide it; as the
  // jaw drops it fills the gap between them (the skin that joined the lips sinks away behind it).
  const headBone = bone(root, 'Head');
  let cavity = null;
  if (headBone) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, '#000'); gr.addColorStop(0.6, '#0b0404'); gr.addColorStop(0.92, '#2a0d0c'); gr.addColorStop(1, 'rgba(42,13,12,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(32, 32, 32, 0, Math.PI * 2); x.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    cavity = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: true, toneMapped: false }));
    cavity.name = 'face_mouth'; cavity.visible = false; cavity.renderOrder = -1;
    // place it in the head bone's space, at the mouth at rest, facing forward (the character's +z at rest)
    headBone.add(cavity);
    cavity.position.copy(L.mouth).applyMatrix4(L.rest.headInv);
    L.rest.headInv.decompose(new THREE.Vector3(), cavity.quaternion, new THREE.Vector3());
    cavityRest.copy(cavity.position);
  }
  // how far the lower lip drops at full jawOpen (from the sculpt), to size the opening
  const drop = (() => { const p0 = (L.low || L.mouth).clone(); const y = p0.y - L.hinge.y, z = p0.z - L.hinge.z, a = THREE.MathUtils.degToRad(12); return Math.abs((y * Math.cos(a) - z * Math.sin(a)) - y); })();
  const now = Object.fromEntries(SHAPES.map((k) => [k, 0])), want = { ...now };
  let rate = 8, jitter = 0, t = 0;
  const downV = new THREE.Vector3();
  const face = {
    meshes, landmarks: L, get cavity() { return cavity; },
    // true once the face is back at rest and nothing is asked of it
    get resting() { return SHAPES.every((k) => want[k] === 0 && Math.abs(now[k]) < 0.003); },
    // ease toward an expression (a name or a mix), at 'speed' (1 / seconds, roughly), with a tremble in fear
    set(expr, amount = 1, seconds = 0.15) {
      const e = typeof expr === 'string' ? EXPRESSIONS[expr] || {} : expr;
      for (const k of SHAPES) want[k] = (e[k] || 0) * amount;
      rate = 1 / Math.max(0.02, seconds); jitter = typeof expr === 'string' && expr !== 'calm' ? 1 : 0;
    },
    // jump straight there (a film that jumps in time)
    snap(expr, amount = 1) { face.set(expr, amount); for (const k of SHAPES) now[k] = want[k]; face.apply(); },
    tick(dt) {
      t += dt;
      const k = 1 - Math.exp(-rate * dt);
      for (const s of SHAPES) now[s] += (want[s] - now[s]) * k;
      face.apply();
    },
    apply() {
      const tremble = jitter ? 0.05 * Math.sin(t * 37) * Math.sin(t * 23) : 0;
      for (const m of meshes) {
        SHAPES.forEach((s, j) => { m.morphTargetInfluences[j] = Math.max(0, now[s] + (now[s] > 0.05 ? tremble : 0)); });
      }
      for (const j of jaws) j.value = Math.min(1, now.jawOpen * 3);
      if (cavity) {
        const j = Math.max(0, now.jawOpen), st = Math.max(0, now.stretch);
        cavity.visible = j > 0.02;
        const hRest = drop * j, wRest = L.s * (0.58 + 0.2 * st) * Math.min(1, 0.4 + j * 2);
        // the oval sits in the head bone's space, which is in metres scaled by the skeleton: undo that scale
        const k = L.rest.headInv.getMaxScaleOnAxis();
        cavity.scale.set(wRest * k, (hRest * 1.15 + L.s * 0.08) * k, 1);
        cavity.position.copy(cavityRest);
        cavity.position.add(downV.set(0, -(hRest / 2) - L.s * 0.02, -L.s * 0.45).applyQuaternion(cavity.quaternion).multiplyScalar(k));
      }
    },
  };
  if (hb) built.set(hb, face);
  return face;
}
