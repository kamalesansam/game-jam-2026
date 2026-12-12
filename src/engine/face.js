import * as THREE from 'three';

// Faces that react: fear, scream, gasp and wince for every character, built when the character loads.
// The characters' faces have no face rig, but their skeleton (Microsoft Rocketbox, MIT) carries face bones at the eyes,
// brows, lips and jaw, and those sit on each face's real features. Around those points the skin is pushed in small,
// smooth ways (BASIS: the jaw drops, the lips part, press, pucker, the corners pull wide or down, each brow lifts at
// its inner or outer end, each lid opens or closes, the cheeks rise, the nose wrinkles).
// Nobody shows fear the same way. LOOKS gives every character their own fear, scream, gasp and wince as a mix of those
// pushes: one freezes with tight lips, one shouts with the brows down, one wails with the eyes shut. Each face is built
// with just those four shapes (morph targets), already mixed for that person.
// face.set('scream', 1, 0.12) eases into one; tick(dt) every frame. No gore: a face only ever shows fear, never harm.
export const EXPRESSIONS = ['fear', 'scream', 'gasp', 'wince'];   // 'calm' is none of them
const BASIS = ['jaw', 'part', 'wide', 'frown', 'upper', 'lower', 'pucker', 'press', 'chin', 'skew', 'nose',
  'browInL', 'browInR', 'browOutL', 'browOutR', 'knit', 'openL', 'openR', 'closeL', 'closeR', 'hideL', 'hideR', 'cheekL', 'cheekR'];
const B = Object.fromEntries(BASIS.map((k, i) => [k, i]));
// shorthand a look may use, in terms of the pushes above (L and R are the character's own left and right)
const MACROS = {
  browsUp: { browInL: 1, browInR: 1, browOutL: 0.75, browOutR: 0.75 },           // surprise
  worry: { browInL: 1, browInR: 1, browOutL: -0.35, browOutR: -0.35, knit: 0.5 },   // inner ends up and together: dread
  browsDown: { browInL: -0.6, browInR: -0.6, browOutL: -0.1, browOutR: -0.1, knit: 1 },   // pain, effort, anger
  browL: { browInL: 1, browOutL: 0.8 }, browR: { browInR: 1, browOutR: 0.8 },   // one brow
  eyesWide: { openL: 1, openR: 1 }, wideL: { openL: 1 }, wideR: { openR: 1 },
  squint: { closeL: 0.5, closeR: 0.5, cheekL: 0.7, cheekR: 0.7 }, squintL: { closeL: 0.5, cheekL: 0.7 }, squintR: { closeR: 0.5, cheekR: 0.7 },
  shut: { closeL: 0.97, closeR: 0.97, hideL: 1, hideR: 1, cheekL: 1, cheekR: 1 },   // screwed up tight
};
// Everyone's own way of showing it. Mouth: jaw (drops), part (lips only), wide, frown, upper (lip lifts), lower (lip
// pulls down), pucker, press, chin (bunches up), skew (to their left; negative right), nose (wrinkles).
export const LOOKS = {
  // the leads
  sam: {
    fear: { jaw: 0.3, browsUp: 0.7, worry: 0.3, eyesWide: 1 },                                          // slack-jawed stare
    scream: { jaw: 0.6, wide: 0.45, upper: 0.6, browsDown: 0.8, squint: 0.4, nose: 0.7 },                  // a shout: "no!"
    gasp: { browsUp: 0.9, eyesWide: 1, jaw: 0.22, pucker: 0.6 },
    wince: { shut: 0.9, browsDown: 0.9, press: 0.8, wide: 0.5, nose: 0.7 },
  },
  tanu: {
    fear: { browsDown: 0.45, worry: 0.6, eyesWide: 0.8, press: 0.6, frown: 0.5 },                         // tight-lipped alarm
    scream: { jaw: 0.28, part: 0.4, wide: 0.2, upper: 0.3, shut: 1, browsDown: 0.8, nose: 0.5 },         // cries out, eyes screwed shut
    gasp: { browL: 1, browR: 0.45, eyesWide: 0.9, part: 0.5, pucker: 0.35 },
    wince: { shut: 1, browsDown: 0.8, nose: 0.5, press: 0.9, skew: 0.4 },
  },
  // the four the thread runs through
  grace: {
    fear: { worry: 1, eyesWide: 0.9, part: 0.35, lower: 0.25, frown: 0.6 },                               // terror stare, mouth pulling down
    scream: { jaw: 1, wide: 0.55, lower: 0.5, worry: 1, eyesWide: 1 },                                     // the full scream
    gasp: { browsUp: 1, eyesWide: 1, jaw: 0.3, pucker: 0.7 },
    wince: { squint: 1.5, worry: 0.6, browsDown: 0.6, nose: 0.6, frown: 0.5, press: 0.6, chin: 0.5 },
  },
  joel: {
    fear: { browsDown: 0.8, squint: 0.55, wide: 0.75, part: 0.3, lower: 0.45 },                           // gritted, braced
    scream: { jaw: 0.85, upper: 0.8, lower: 0.3, wide: 0.3, browsDown: 1, shut: 0.7, nose: 1 },             // a roar, eyes screwed up
    gasp: { browsUp: 0.7, eyesWide: 0.8, jaw: 0.4, skew: 0.3 },
    wince: { shut: 0.9, browsDown: 1, wide: 0.8, part: 0.2, nose: 0.8 },
  },
  frank: {
    fear: { knit: 0.9, browInL: -0.3, browInR: -0.3, eyesWide: 0.9, frown: 0.9, press: 0.7, chin: 0.5 },   // stern, mouth turned down
    scream: { jaw: 0.75, pucker: 0.5, browsUp: 1, eyesWide: 1, lower: 0.2 },                               // a long slack gape
    gasp: { browsUp: 0.6, eyesWide: 0.7, part: 0.3, jaw: 0.12, frown: 0.4 },
    wince: { shut: 0.8, browsDown: 0.8, frown: 0.8, press: 0.6 },
  },
  claire: {
    fear: { browL: 1, browR: 0.15, wideL: 0.9, wideR: 0.35, skew: -0.5, part: 0.3, frown: 0.3 },           // lopsided disbelief
    scream: { jaw: 0.8, frown: 0.7, wide: 0.35, lower: 0.4, worry: 1, squint: 1.3 },                      // a wail, eyes narrowed in pain
    gasp: { worry: 0.7, eyesWide: 1, part: 0.6, pucker: 0.4 },
    wince: { squintL: 1.6, squintR: 0.9, browsDown: 0.6, worry: 0.4, nose: 0.5, press: 0.7, skew: 0.5 },
  },
  // the others on the skywalk
  stranger_technician: {
    fear: { browsUp: 1, eyesWide: 1, jaw: 0.16, pucker: 0.85 },                                           // a small round "oh"
    scream: { jaw: 0.7, skew: 0.6, wide: 0.5, upper: 0.4, browsDown: 0.6, squintL: 1.2, wideR: 0.5, browR: 0.5 },   // a lopsided yell
    gasp: { browsUp: 0.8, eyesWide: 0.9, jaw: 0.35 },
    wince: { shut: 0.9, browsDown: 0.8, wide: 0.6, upper: 0.5 },
  },
  stranger_courier: {
    fear: { browsDown: 0.7, squint: 0.6, press: 0.9, frown: 0.4, skew: 0.3 },                             // wary, jaw set
    scream: { jaw: 0.9, wide: 0.8, upper: 0.6, browsUp: 0.8, eyesWide: 0.9, nose: 0.4 },                   // a wide yell
    gasp: { browR: 0.9, browL: 0.4, eyesWide: 0.8, part: 0.5 },
    wince: { shut: 0.85, browsDown: 1, press: 1, nose: 0.6 },
  },
  stranger_cleaner: {
    fear: { worry: 0.9, eyesWide: 0.7, wide: 0.55, lower: 0.5, part: 0.22, frown: 0.35 },                 // lips pulled wide and thin
    scream: { jaw: 0.75, wide: 0.9, upper: 0.5, shut: 0.85, worry: 0.9, nose: 0.5 },                       // a shriek, eyes shut
    gasp: { browsUp: 1, eyesWide: 1, jaw: 0.22, pucker: 0.9 },
    wince: { shut: 1, browsDown: 0.8, worry: 0.4, nose: 0.8, wide: 0.7, upper: 0.4, press: 0.3 },
  },
  stranger_office: {
    fear: { browsUp: 0.8, eyesWide: 1, press: 0.8, chin: 0.3 },                                           // frozen, lips tight
    scream: { jaw: 0.9, pucker: 0.5, browsUp: 0.9, worry: 0.4, eyesWide: 1, upper: 0.3 },                  // tall and round
    gasp: { worry: 0.8, eyesWide: 0.9, part: 0.4, skew: -0.3 },
    wince: { squint: 1.3, browsDown: 0.8, nose: 0.6, frown: 0.6, press: 0.5 },
  },
  crowd_man: {
    fear: { browsDown: 0.6, browR: 0.6, eyesWide: 0.6, frown: 0.8, skew: -0.5, part: 0.2 },               // a grimace to one side
    scream: { jaw: 0.65, wide: 0.6, lower: 0.6, worry: 0.9, squint: 0.7 },                                 // a shout, eyes narrowed
    gasp: { browsUp: 0.9, eyesWide: 0.9, jaw: 0.3, pucker: 0.3 },
    wince: { shut: 0.85, browsDown: 0.9, wide: 0.7, nose: 0.5 },
  },
  crowd_woman: {
    fear: { worry: 1, squint: 0.35, chin: 0.9, frown: 0.9, press: 0.4 },                                  // about to cry
    scream: { jaw: 0.55, frown: 0.8, lower: 0.5, chin: 0.3, worry: 1, squint: 0.9 },                       // a sobbing cry
    gasp: { browsUp: 0.7, worry: 0.4, eyesWide: 0.8, part: 0.5, pucker: 0.5 },
    wince: { shut: 1, worry: 0.8, browsDown: 0.5, nose: 0.5, chin: 0.7, press: 0.7, frown: 0.5 },
  },
  kid: {
    fear: { worry: 1, eyesWide: 0.8, chin: 1, frown: 0.6, lower: 0.3 },                                   // lip out, about to bawl
    scream: { jaw: 0.85, wide: 0.6, upper: 0.4, lower: 0.4, shut: 1, worry: 0.8 },                       // bawling
    gasp: { browsUp: 1, eyesWide: 1, jaw: 0.3 },
    wince: { shut: 1, browsDown: 0.7, worry: 0.5, nose: 0.7, press: 0.6, chin: 0.6, wide: 0.4 },
  },
  // anyone not listed
  default: {
    fear: { worry: 0.9, eyesWide: 0.9, part: 0.4, frown: 0.3 },
    scream: { jaw: 0.85, wide: 0.6, worry: 0.9, eyesWide: 0.8 },
    gasp: { browsUp: 0.8, eyesWide: 1, jaw: 0.3, pucker: 0.4 },
    wince: { shut: 0.85, browsDown: 0.9, wide: 0.5, press: 0.4 },
  },
};
// a look as plain pushes: [[index in BASIS, how much], ...] and how far the mouth is open (0..1)
function compile(look = {}) {
  const c = new Float32Array(BASIS.length);
  for (const [k, v] of Object.entries(look)) {
    if (k in B) c[B[k]] += v;
    else if (MACROS[k]) for (const [b, w] of Object.entries(MACROS[k])) c[B[b]] += w * v;
  }
  const list = []; c.forEach((v, i) => { if (v) list.push([i, v]); });
  return { list, open: Math.min(1, 1.5 * (c[B.jaw] + 0.8 * c[B.part] + 0.3 * c[B.lower])) };
}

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
  if (!(fix.abs && fix.abs.cL)) L.cL.y = L.cR.y = seamY - s * 0.02;   // the corners sit where the lips meet, whatever their bones say
  const eyeY = (L.eyeL.y + L.eyeR.y) / 2, eyeX = (L.eyeL.x + L.eyeR.x) / 2;
  if (!L.bInL) {
    const by = eyeY + s * (fix.brow ?? 0.26), bz = L.eyeL.z;
    L.bInL = new THREE.Vector3(eyeX + s * 0.4, by, bz + s * 0.45); L.bInR = new THREE.Vector3(eyeX - s * 0.4, by, bz + s * 0.45);
    L.bOutL = new THREE.Vector3(eyeX + s * 0.85, by - 0.002, bz + s * 0.25); L.bOutR = new THREE.Vector3(eyeX - s * 0.85, by - 0.002, bz + s * 0.25);
  }
  // the jaw's hinge: below and in front of the ears, a little under the eyes
  const hinge = new THREE.Vector3(mouth.x, eyeY - s * (fix.hingeDrop ?? 0.62), mouth.z - s * (fix.hingeBack ?? 1.65));
  return { ...L, s, mouth, eyeY, hinge, seamY, chinY: mouth.y - s * (fix.chin ?? 0.75), rest,
    jawWide: fix.jawWide || [1.05, 1.5], throat: fix.throat ?? 0.55, lid: s * (fix.lid ?? 0.095), sink: fix.sink ?? 1 };
}

// every push in BASIS for one vertex at p (character space, at rest): writes the moves into out[i] (Vector3s, in BASIS
// order), with out.sink (how much this bit of skin is the join between the lips) and out.dark (how dark it goes)
function sculpt(p, L, out, isEye) {
  const s = L.s, m = L.mouth;
  for (const v of out) v.set(0, 0, 0);
  out.sink = 0; out.dark = 0;
  const front = sstep(L.hinge.z + s * 0.2, L.hinge.z + s * 0.9, p.z);   // the face, not the ears or the back of the head
  if (!isEye && front > 0) {
    const across = 1 - sstep(s * L.jawWide[0], s * L.jawWide[1], Math.abs(p.x - m.x));
    const dy = p.y - L.seamY;                                             // above (+) or below (-) where the lips meet
    const below = sstep(L.seamY + s * 0.006, L.seamY - s * 0.006, p.y);
    const throat = sstep(L.chinY - s * L.throat, L.chinY + s * 0.02, p.y);
    // across the mouth: 0 at its middle, 1 at a corner. The lips stay joined at the corners, so the lower lip drops
    // less and less toward them and the upper lip dips a little: the mouth opens as an oval, not a letterbox.
    const mx = (L.cL.x + L.cR.x) / 2, hw = Math.max(Math.abs(L.cL.x - L.cR.x) / 2, s * 0.3);
    const t = Math.abs(p.x - mx) / hw;
    const corner = sstep(0.4, 1.0, t) * (1 - sstep(1.2, 1.9, t));
    const lipZone = 1 - sstep(s * 0.15, s * 0.5, -dy);
    // jaw: everything under the lips' seam turns about the hinge; the throat follows less and less
    const w = below * front * across * throat * (1 - 0.62 * corner * lipZone);
    if (w > 0) {
      const a = THREE.MathUtils.degToRad(12) * w;
      const y = p.y - L.hinge.y, z = p.z - L.hinge.z;
      out[B.jaw].set(0, (y * Math.cos(a) - z * Math.sin(a)) - y, (y * Math.sin(a) + z * Math.cos(a)) - z);
    }
    // the upper lip follows the corners down a little
    if (dy > 0) out[B.jaw].y -= s * 0.1 * corner * gauss(dy * dy, s * 0.22) * front;
    // the lips' seam itself sinks deep into the head and goes dark, so parted lips open on a mouth, not a sheet of skin
    const inMouth = 1 - sstep(0.7, 1.0, t);
    out.sink = L.sink * gauss(dy * dy, s * 0.025) * inMouth * sstep(m.z - s * 0.4, m.z - s * 0.05, p.z);
    out.dark = Math.max(out.sink, gauss(dy * dy, s * (dy > 0 ? 0.03 : 0.04)) * sstep(L.up.z - s * 0.03, L.up.z - s * 0.1, p.z) * inMouth);
    // the lips
    const lipW = (1 - sstep(1.0, 1.7, t)) * front, mid = Math.max(0, 1 - t * t);
    const gUp = (1 - below) * gauss(dy * dy, s * 0.28), gDn = below * gauss(dy * dy, s * 0.32);
    out[B.part].y = (gUp * 0.035 - gDn * 0.1) * s * mid * lipW;                    // part: the lips alone, the chin stays
    out[B.upper].y = gUp * 0.075 * s * lipW * (0.35 + 0.65 * mid);               // upper lip lifts off the teeth
    out[B.lower].y = -gDn * 0.075 * s * lipW * (0.35 + 0.65 * mid);              // lower lip pulls down
    const band = gauss(dy * dy, s * 0.14) * (1 - sstep(0.9, 1.3, t)) * front;      // press: the lips squeeze shut and roll in
    out[B.press].set(0, band * s * (below * 0.035 - (1 - below) * 0.025), -band * s * 0.03);
    const pk = gauss(dy * dy, s * 0.4) * (1 - sstep(1.2, 2.0, t)) * front;         // pucker: the corners come in, the lips push out
    out[B.pucker].set(-(p.x - mx) * 0.34 * pk, 0, s * 0.05 * pk * mid);
    const gc = gauss((p.x - mx) ** 2 + (dy + s * 0.5) ** 2, s * 0.33) * front;     // chin bunches up under the lower lip
    out[B.chin].set(0, gc * s * 0.07, gc * s * 0.03);
    out[B.skew].x = gauss((p.x - mx) ** 2 + (dy + s * 0.1) ** 2, s * 0.6) * front * s * 0.1;   // the whole mouth to one side
    for (const [c, sx] of [[L.cL, 1], [L.cR, -1]]) {
      const g = gauss(p.distanceToSquared(c), s * 0.3);
      out[B.wide].x += sx * g * s * 0.15; out[B.wide].z -= g * s * 0.06;           // corners pull straight out and back
      out[B.frown].y -= g * s * 0.1; out[B.frown].x += sx * g * s * 0.03;          // corners pull down
      // nose: the wings lift, and the skin between the brows comes down
      out[B.nose].y += gauss((p.x - (mx + sx * s * 0.27)) ** 2 + (dy - s * 0.36) ** 2, s * 0.2) * front * s * 0.05;
    }
    out[B.nose].y -= gauss((p.x - mx) ** 2 + (p.y - (L.eyeY + s * 0.12)) ** 2, s * 0.22) * front * s * 0.035;
    // brows: each end of each brow on its own
    for (const [bi, bo, sx, I, O] of [[L.bInL, L.bOutL, 1, B.browInL, B.browOutL], [L.bInR, L.bOutR, -1, B.browInR, B.browOutR]]) {
      const gi = gauss(p.distanceToSquared(bi), s * 0.32), go = gauss(p.distanceToSquared(bo), s * 0.32);
      const forehead = sstep(bi.y - s * 0.1, bi.y + s * 0.15, p.y) * gauss((p.y - bi.y) ** 2, s * 0.7) * front * across * (sx * (p.x - mx) > 0 ? 1 : 0);
      out[I].y = gi * s * 0.15 + forehead * s * 0.02; out[O].y = go * s * 0.12 + forehead * s * 0.012;
      out[B.knit].x -= sx * gi * s * 0.075; out[B.knit].y -= gi * s * 0.02; out[B.knit].z += gi * s * 0.015;
    }
  }
  if (isEye) return;   // eyeballs stay put: the lids move over them
  // lids. u runs up the eye's opening: -1 at the lower lid's edge, 0 at the pupil, 1 at the upper lid's edge
  const h = L.lid;
  for (const [e, O, C, H, K] of [[L.eyeL, B.openL, B.closeL, B.hideL, B.cheekL], [L.eyeR, B.openR, B.closeR, B.hideR, B.cheekR]]) {
    const dx = p.x - e.x;
    out[K].y = gauss(dx * dx + (p.y - (e.y - s * 0.5)) ** 2, s * 0.36) * front * s * 0.06;   // the cheek rises under the eye
    if (p.z < e.z - s * 0.05) continue;
    const wx = 1 - sstep(s * 0.27, s * 0.44, Math.abs(dx));
    if (wx <= 0) continue;
    const u = (p.y - e.y) / h;
    // open: the upper lid's edge lifts by 0.6 of the half opening, the lower sinks a little
    const up = u > 0 ? (u <= 1 ? u : Math.exp(-(u - 1) / 1.5)) : 0, dn = u < 0 ? (u >= -1 ? -u : Math.exp((u + 1) / 1.0)) : 0;
    out[O].y = wx * h * (0.6 * up - 0.2 * dn);
    // close: the whole opening gathers onto a line a little under the pupil; the skin above and below follows less
    const us = -0.6;
    const c = u > 1 ? -(1 - us) * Math.max(0, 1 - (u - 1) / 2.4) : u < -1 ? (1 + us) * Math.max(0, 1 + (u + 1) / 1.6) : -(u - us);
    out[C].y = wx * h * c;
    // hide (with the eye fully shut): what is inside the opening sinks back, and the lids come forward to meet over it
    const lidSkin = u > 1 ? Math.max(0, 1 - (u - 1) / 2.4) : u < -1 ? Math.max(0, 1 + (u + 1) / 1.6) : 0;
    out[H].z = wx * s * (0.04 * lidSkin - 0.12 * sstep(0, 0.5, 1 - Math.abs(u)));
  }
}

// faces whose features sit off their face bones (read off front and side renders on a centimetre grid, face-lab.html)
export const FIX = {
  sam: { eyes: [-0.0685, -0.0272, 0.0075], abs: { eyeL: [0.038, 1.638, 0.066], eyeR: [-0.023, 1.638, 0.066], up: [0.008, 1.578, 0.088], low: [0.008, 1.568, 0.085], cL: [0.032, 1.576, 0.078], cR: [-0.016, 1.576, 0.078] }, seamY: 1.5762, fused: true },
  tanu: { eyes: [-0.0751, -0.0271, 0.011], abs: { eyeL: [0.042, 1.547, 0.06], eyeR: [-0.02, 1.547, 0.06], up: [0.007, 1.4875, 0.075], low: [0.007, 1.478, 0.073], cL: [0.028, 1.485, 0.066], cR: [-0.016, 1.485, 0.066] }, seamY: 1.4855, fused: true, throat: 0.12, jawWide: [0.8, 1.15] },
  // Joel and Claire (scans) have a real mouth behind their lips (sink 0: nothing to pull out of the way), and their
  // eyes sit well under their eye bones
  joel: { abs: { eyeL: [0.0216, 1.6748, 0.051], eyeR: [-0.0363, 1.6748, 0.051] }, brow: 0.2, lid: 0.075, mouth: [0, -0.011, 0], seamY: 1.6105, sink: 0 },
  claire: { abs: { eyeL: [0.0273, 1.5525, 0.032], eyeR: [-0.0347, 1.5525, 0.032] }, brow: 0.33, lid: 0.08, mouth: [0, -0.015, 0], seamY: 1.4888, sink: 0 },
  frank: { seamY: 1.6142 },
  stranger_courier: { seamY: 1.615 },
  stranger_technician: { seamY: 1.6165 },
  crowd_man: { seamY: 1.6165 },
  crowd_woman: { mouth: [0, -0.006, 0], seamY: 1.5448 },
  kid: { seamY: 1.2724 },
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

// A head with a real mouth inside (FIX sink 0) keeps it behind closed lips. This finds the front of the face over the
// mouth, on a grid of 1.5 mm cells, from the mesh's own triangles; the answer is how far behind that front a point is.
// Whatever sits well behind it is the inside of the mouth, and goes dark when the mouth opens.
function behindLips(o, toRoot, L) {
  const s = L.s, hw = Math.abs(L.cL.x - L.cR.x) / 2 * 0.95, x0 = (L.cL.x + L.cR.x) / 2 - hw, y0 = L.seamY - s * 0.3;
  const cell = 0.0015, nx = Math.ceil(2 * hw / cell), ny = Math.ceil(s * 0.55 / cell);
  const zmax = new Float32Array(nx * ny).fill(-1e9);
  const pos = o.geometry.attributes.position, idx = o.geometry.index, n = pos.count;
  const P = new Float32Array(n * 3), ok = new Uint8Array(n), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(toRoot); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    ok[i] = v.z > L.up.z - s * 0.9 && Math.abs(v.y - L.seamY) < s * 1.5 && Math.abs(v.x - (x0 + hw)) < hw * 2 ? 1 : 0;
  }
  const tris = (idx ? idx.count : n) / 3;
  for (let t = 0; t < tris; t++) {
    const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    if (!ok[a] || !ok[b] || !ok[c]) continue;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / cell)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * cell, y = y0 + (j + 0.5) * cell;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, w = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den;
      if (u < -0.02 || w < -0.02 || u + w > 1.02) continue;
      const z = u * az + w * bz + (1 - u - w) * cz;
      if (z > zmax[j * nx + i]) zmax[j * nx + i] = z;
    }
  }
  return (x, y, z) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= ny ? 0 : Math.max(0, zmax[j * nx + i] - z);
  };
}

// Give a loaded character root its face; returns the face controller (or null when it has no face bones).
// id is the character's id (their corrections in FIX, their own looks in LOOKS). opts.looks adds or replaces looks
// (the bench does, to try a mix).
// the faces already built, by head bone (not kept on the bone itself: three.js copies userData when a person is cloned)
const built = new WeakMap();
export function addFace(root, id = '', opts = {}) {
  const hb = bone(root, 'Head');
  if (hb && built.has(hb)) return built.get(hb);   // once per head: a second call hands back the same face
  const fix = typeof id === 'string' ? FIX[id] || {} : id || {};
  const look = { ...(LOOKS[typeof id === 'string' ? id : ''] || LOOKS.default), ...(opts.looks || {}) };
  const names = Object.keys(look), recipes = names.map((n) => compile(look[n]));
  const L = landmarks(root, fix);
  if (!L) return null;
  const meshes = [], jaws = [], cavityRest = new THREE.Vector3();
  const out = BASIS.map(() => new THREE.Vector3());
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  // one look's move for the vertex sculpt() was last run on
  const mixed = (r, v) => {
    v.set(0, 0, 0);
    for (const [bi, w] of r.list) v.addScaledVector(out[bi], w);
    if (out.sink) { v.z -= out.sink * L.s * 0.75 * r.open; v.y -= out.sink * L.s * 0.2 * r.open; }
    return v;
  };
  const toRoot = new THREE.Matrix4(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), lin = new THREE.Matrix3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    if (o.name === 'face_mouth' || HAIR.test(o.name) || HAIR.test(o.material?.name || '')) return;
    const isEye = EYEBALL.test(o.name) || EYEBALL.test(o.material?.name || '');
    if (isEye) return;
    // the rest pose of the skin, in the character's space
    if (o.isSkinnedMesh) toRoot.copy(o.bindMatrix); else toRoot.copy(inv).multiply(o.matrixWorld);
    const back = toRoot.clone().invert(); lin.setFromMatrix4(back);
    const pos = o.geometry.attributes.position, n = pos.count;
    const targets = names.map(() => new Float32Array(n * 3));
    const dark = new Float32Array(n); let anyDark = false, any = false;
    const behind = L.sink === 0 ? behindLips(o, toRoot, L) : null;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      if (Math.abs(p.y - L.eyeY) > L.s * 3.2 || Math.abs(p.x - L.mouth.x) > L.s * 2.2) continue;
      sculpt(p, L, out, false);
      if (behind) out.dark = Math.max(out.dark, 0.34 * sstep(0.002, 0.006, behind(p.x, p.y, p.z)));
      dark[i] = out.dark; if (out.dark > 0.02) anyDark = true;
      for (let j = 0; j < recipes.length; j++) {
        mixed(recipes[j], d);
        if (!d.x && !d.y && !d.z) continue;
        d.applyMatrix3(lin); targets[j][i * 3] = d.x; targets[j][i * 3 + 1] = d.y; targets[j][i * 3 + 2] = d.z; any = true;
      }
    }
    if (!any) return;
    const g = o.geometry = o.geometry.clone();
    g.morphAttributes.position = targets.map((a) => new THREE.BufferAttribute(a, 3));
    g.morphTargetsRelative = true;
    o.updateMorphTargets();
    o.morphTargetDictionary = Object.fromEntries(names.map((k, j) => [k, j]));
    o.morphTargetInfluences = names.map(() => 0);
    if (anyDark) {
      // inside the mouth: the skin that joined the lips sinks in and goes dark as the mouth opens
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
  // Faces whose lips are one sheet of skin (FIX fused) have nothing behind them: they get a dark oval on the head bone,
  // just behind the lips. Closed lips hide it; as they part it fills the gap (the skin that joined them sinks away
  // behind it). The other heads have a real mouth inside and need none.
  const headBone = bone(root, 'Head');
  let cavity = null;
  const gap = [], midY = [], wid = [], shx = [];   // per look: how tall the opening is, where its middle goes, how the corners move
  if (headBone && fix.fused) {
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
    // measure each look at the lips: just above and below the seam at the middle, and at the two corners
    const mx = (L.cL.x + L.cR.x) / 2, at = (x0, y0, z0) => { sculpt(p.set(x0, y0, z0), L, out, false); out.sink = 0; };
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    recipes.forEach((r, j) => {
      at(mx, L.seamY + L.s * 0.07, L.up.z); mixed(r, a); at(mx, L.seamY - L.s * 0.07, L.up.z); mixed(r, b);
      gap[j] = Math.max(0, a.y - b.y); midY[j] = (a.y + b.y) / 2;
      at(L.cL.x, L.cL.y, L.cL.z); mixed(r, a); at(L.cR.x, L.cR.y, L.cR.z); mixed(r, b);
      wid[j] = a.x - b.x; shx[j] = (a.x + b.x) / 2;
    });
  }
  const now = Object.fromEntries(names.map((k) => [k, 0])), want = { ...now };
  let rate = 8, jitter = 0, t = 0;
  const downV = new THREE.Vector3();
  const face = {
    meshes, landmarks: L, names, get cavity() { return cavity; },
    // true once the face is back at rest and nothing is asked of it
    get resting() { return names.every((k) => want[k] === 0 && Math.abs(now[k]) < 0.003); },
    // ease toward a look by name ('calm' or any unknown name is the face at rest), or a mix of looks { fear: 0.5, gasp: 0.5 },
    // over about 'seconds', with a tremble while it holds
    set(expr, amount = 1, seconds = 0.15) {
      for (const k of names) want[k] = 0;
      if (typeof expr === 'string') { if (expr in want) want[expr] = amount; }
      else for (const [k, v] of Object.entries(expr || {})) if (k in want) want[k] = v * amount;
      rate = 1 / Math.max(0.02, seconds); jitter = names.some((k) => want[k] > 0) ? 1 : 0;
    },
    // jump straight there (a film that jumps in time)
    snap(expr, amount = 1) { face.set(expr, amount); for (const k of names) now[k] = want[k]; face.apply(); },
    tick(dt) {
      t += dt;
      const k = 1 - Math.exp(-rate * dt);
      for (const s of names) now[s] += (want[s] - now[s]) * k;
      face.apply();
    },
    apply() {
      const tremble = jitter ? 0.05 * Math.sin(t * 37) * Math.sin(t * 23) : 0;
      let open = 0;
      names.forEach((s, j) => {
        const v = Math.max(0, now[s] + (now[s] > 0.05 ? tremble : 0));
        open += v * recipes[j].open;
        for (const m of meshes) m.morphTargetInfluences[j] = v;
      });
      for (const j of jaws) j.value = Math.min(1, open * 2);
      if (cavity) {
        let h = 0, my = 0, w = 0, sx = 0;
        names.forEach((s, j) => { const v = Math.max(0, now[s]); h += v * gap[j]; my += v * midY[j]; w += v * wid[j]; sx += v * shx[j]; });
        cavity.visible = h > L.s * 0.01;
        // the oval sits in the head bone's space, which is in metres scaled by the skeleton: undo that scale
        const k = L.rest.headInv.getMaxScaleOnAxis();
        cavity.scale.set(Math.max(L.s * 0.2, (Math.abs(L.cL.x - L.cR.x) + w) * 0.78) * k, (h * 1.15 + L.s * 0.08) * k, 1);
        cavity.position.copy(cavityRest);
        cavity.position.add(downV.set(sx, L.seamY - L.mouth.y + my - L.s * 0.01, -L.s * 0.45).applyQuaternion(cavity.quaternion).multiplyScalar(k));
      }
    },
  };
  if (hb) built.set(hb, face);
  return face;
}
