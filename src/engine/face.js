import * as THREE from 'three';

// Faces that react: fear, scream, gasp and wince for every character, built when the character loads.
// The characters' faces have no face rig, but their skeleton (Microsoft Rocketbox, MIT) carries face bones at the eyes,
// brows, lips and jaw, and those sit on each face's real features. Around those points the skin is pushed in small,
// smooth ways (BASIS: the jaw drops, the lips part, press, pucker, the corners pull wide or down, each brow lifts at
// its inner or outer end, each lid opens or narrows, the cheeks rise, the nose wrinkles).
// Nobody shows fear the same way. LOOKS gives every character their own fear, scream, gasp and wince as a mix of those
// pushes: one freezes with tight lips, one shouts with the brows down, one wails with the eyes screwed up. Each face is built
// with just those four shapes (morph targets), already mixed for that person.
// The two leads are the exception that matters most: their heads are one sealed skin (SEALED below), so their eyes
// never shut and their mouths part only a little. Their faces keep their own features and
// show it with the brows and lips. Tanu's painted lips were one skin until tools/glb/tanu_mouth.py cut them along the
// painted line and put a mouth behind them.
// face.set('scream', 1, 0.12) eases into one; tick(dt) every frame. No gore: a face only ever shows fear, never harm.
export const EXPRESSIONS = ['fear', 'scream', 'gasp', 'wince'];   // 'calm' is none of them
const BASIS = ['jaw', 'part', 'wide', 'frown', 'upper', 'lower', 'pucker', 'press', 'chin', 'skew', 'nose',
  'browInL', 'browInR', 'browOutL', 'browOutR', 'knit', 'openL', 'openR', 'closeL', 'closeR', 'cheekL', 'cheekR'];
const B = Object.fromEntries(BASIS.map((k, i) => [k, i]));
// shorthand a look may use, in terms of the pushes above (L and R are the character's own left and right)
const MACROS = {
  browsUp: { browInL: 1, browInR: 1, browOutL: 0.75, browOutR: 0.75 },           // surprise
  worry: { browInL: 1, browInR: 1, browOutL: -0.35, browOutR: -0.35, knit: 0.5 },   // inner ends up and together: dread
  browsDown: { browInL: -0.6, browInR: -0.6, browOutL: -0.1, browOutR: -0.1, knit: 1 },   // pain, effort, anger
  browL: { browInL: 1, browOutL: 0.8 }, browR: { browInR: 1, browOutR: 0.8 },   // one brow
  eyesWide: { openL: 1, openR: 1 }, wideL: { openL: 1 }, wideR: { openR: 1 },
  squint: { closeL: 0.5, closeR: 0.5, cheekL: 0.7, cheekR: 0.7 }, squintL: { closeL: 0.5, cheekL: 0.7 }, squintR: { closeR: 0.5, cheekR: 0.7 },
  // screwed up tight: down to a slit. Never all the way: a lid drawn right over the eye reads as an eye rubbed out.
  tight: { closeL: 1, closeR: 1, cheekL: 0.9, cheekR: 0.9 },
};
// Everyone's own way of showing it. Mouth: jaw (drops), part (lips only), wide, frown, upper (lip lifts), lower (lip
// pulls down), pucker, press, chin (bunches up), skew (to their left; negative right), nose (wrinkles).
export const LOOKS = {
  // the leads: sealed faces (see SEALED). Eyes open, every feature where it was drawn; the brows and the set of the
  // lips carry it, gently. Both leads' lips part a little (FIX sealed). Their voices do the screaming.
  sam: {
    fear: { worry: 0.35, eyesWide: 0.3, frown: 0.3, jaw: 0.1 },                                           // a hard, wide stare, lips just apart
    scream: { browsDown: 0.8, squint: 0.3, wide: 0.4, frown: 0.5, nose: 0.5, jaw: 0.2, lower: 0.15 },      // a shout, braced against it
    gasp: { browsUp: 0.35, eyesWide: 0.3, pucker: 0.4, jaw: 0.15 },                                       // a short breath in
    wince: { browsDown: 0.8, squint: 0.45, press: 0.35, wide: 0.3, nose: 0.5 },                           // lips pressed shut
  },
  tanu: {
    fear: { worry: 0.5, eyesWide: 0.2, frown: 0.35, chin: 0.3, jaw: 0.08 },                               // brows knot upward, the mouth turns down, lips just apart
    scream: { worry: 0.7, squint: 0.3, frown: 0.5, wide: 0.15, chin: 0.2, jaw: 0.18, lower: 0.12 },        // a cry, the lips parted on it
    gasp: { browsUp: 0.5, eyesWide: 0.25, pucker: 0.4, jaw: 0.14 },                                       // a short breath in
    wince: { browsDown: 0.6, squint: 0.4, press: 0.3, skew: 0.25, nose: 0.3 },
  },
  // the four the thread runs through
  grace: {
    fear: { worry: 0.7, eyesWide: 0.45, jaw: 0.1, part: 0.15, frown: 0.4 },                               // a stare, the mouth pulling down
    scream: { jaw: 0.85, wide: 0.3, upper: 0.5, lower: 0.35, worry: 0.9, eyesWide: 0.4, nose: 0.3 },       // the full scream, teeth bared
    gasp: { browsUp: 0.6, eyesWide: 0.5, jaw: 0.25, pucker: 0.5 },
    wince: { tight: 1, worry: 0.5, browsDown: 0.4, nose: 0.5, frown: 0.4, press: 0.4, chin: 0.4 },
  },
  joel: {
    fear: { knit: 0.8, browInL: 0.3, browInR: 0.3, eyesWide: 0.35, wide: 0.5, press: 0.4 },               // jaw set, lips pulled tight, eyes fixed
    scream: { jaw: 0.85, upper: 0.6, lower: 0.3, wide: 0.3, browsDown: 0.9, tight: 1, nose: 0.8 },       // a roar, eyes screwed up
    gasp: { browsUp: 0.6, eyesWide: 0.5, jaw: 0.3, skew: 0.25 },
    wince: { tight: 1, browsDown: 1, wide: 0.6, press: 0.4, nose: 0.8 },
  },
  frank: {
    fear: { knit: 0.9, browInL: -0.3, browInR: -0.3, eyesWide: 0.5, frown: 0.9, press: 0.7, chin: 0.5 },   // stern, mouth turned down
    scream: { jaw: 0.75, pucker: 0.5, browsUp: 0.7, eyesWide: 0.55, lower: 0.2 },                          // a long slack gape
    gasp: { browsUp: 0.5, eyesWide: 0.45, jaw: 0.25, frown: 0.4 },
    wince: { tight: 1, browsDown: 0.8, frown: 0.8, press: 0.6 },
  },
  claire: {
    fear: { browL: 0.9, browR: 0.2, wideL: 0.6, wideR: 0.3, skew: -0.35, jaw: 0.08, part: 0.15, frown: 0.3 },   // lopsided disbelief
    scream: { jaw: 0.8, frown: 0.5, wide: 0.3, lower: 0.3, upper: 0.3, worry: 0.6, knit: 0.6, nose: 0.4, tight: 1 },   // a wail, eyes screwed up
    gasp: { worry: 0.7, eyesWide: 0.5, jaw: 0.25, pucker: 0.5 },
    wince: { tight: 1, browsDown: 0.6, worry: 0.4, nose: 0.5, press: 0.6, skew: 0.35 },
  },
  // the others on the skywalk
  stranger_technician: {
    fear: { browsUp: 0.7, eyesWide: 0.55, jaw: 0.16, pucker: 0.8 },                                       // a small round "oh"
    scream: { jaw: 0.7, skew: 0.5, wide: 0.5, upper: 0.4, browsDown: 0.6, squintL: 0.8, squintR: 0.3 },    // a lopsided yell
    gasp: { worry: 0.8, eyesWide: 0.4, jaw: 0.4, wide: 0.4, lower: 0.3 },                                // a sharp breath in through the teeth
    wince: { tight: 1, browsDown: 0.8, wide: 0.6, upper: 0.3 },
  },
  stranger_courier: {
    fear: { browsDown: 0.7, squint: 0.35, press: 0.9, frown: 0.4, skew: 0.3 },                            // wary, jaw set
    scream: { jaw: 0.9, wide: 0.8, upper: 0.6, browsUp: 0.7, eyesWide: 0.6, nose: 0.4 },                   // a wide yell
    gasp: { browR: 0.9, browL: 0.4, eyesWide: 0.45, jaw: 0.2, part: 0.15 },
    wince: { tight: 1, browsDown: 1, press: 0.9, nose: 0.6 },
  },
  stranger_cleaner: {
    fear: { worry: 0.9, eyesWide: 0.5, wide: 0.5, lower: 0.2, part: 0.1, frown: 0.35 },                   // lips pulled wide and thin
    scream: { jaw: 0.75, wide: 0.6, upper: 0.4, tight: 1, browsDown: 0.5, knit: 0.6, nose: 0.6 },          // a shriek, eyes screwed up
    gasp: { browsUp: 0.8, eyesWide: 0.55, jaw: 0.22, pucker: 0.8 },
    wince: { closeL: 1, cheekL: 0.9, closeR: 0.55, cheekR: 0.7, worry: 0.6, browsDown: 0.4, nose: 0.6, wide: 0.6, press: 0.4, skew: 0.3 },   // a lopsided flinch, one eye still watching
  },
  stranger_office: {
    fear: { browsUp: 0.7, eyesWide: 0.55, press: 0.8, chin: 0.3 },                                        // frozen, lips tight
    scream: { jaw: 0.9, pucker: 0.5, browsUp: 0.8, worry: 0.4, eyesWide: 0.5, upper: 0.3 },                // tall and round
    gasp: { worry: 0.8, eyesWide: 0.45, jaw: 0.18, part: 0.15, skew: -0.3 },
    wince: { tight: 1, browsDown: 0.8, nose: 0.6, frown: 0.6, press: 0.5 },
  },
  crowd_man: {
    fear: { browsDown: 0.6, browR: 0.6, eyesWide: 0.4, frown: 0.8, skew: -0.5, part: 0.12 },              // a grimace to one side
    scream: { jaw: 0.65, wide: 0.6, lower: 0.4, worry: 0.9, eyesWide: 0.55 },                            // a shout, staring
    gasp: { browsUp: 0.8, eyesWide: 0.5, jaw: 0.3, pucker: 0.3 },
    wince: { tight: 1, browsDown: 0.9, wide: 0.6, press: 0.3, nose: 0.5 },
  },
  crowd_woman: {
    fear: { worry: 1, squint: 0.2, chin: 0.9, frown: 0.9, press: 0.4 },                                   // about to cry
    scream: { jaw: 0.55, frown: 0.8, lower: 0.35, chin: 0.3, worry: 0.6, knit: 0.7, nose: 0.4, tight: 1 },   // a sobbing cry
    gasp: { browsUp: 0.6, worry: 0.4, eyesWide: 0.45, jaw: 0.2, pucker: 0.5 },
    wince: { tight: 1, worry: 0.8, browsDown: 0.5, nose: 0.5, chin: 0.7, press: 0.7, frown: 0.5 },
  },
  kid: {
    fear: { worry: 1, eyesWide: 0.5, chin: 1, frown: 0.6, lower: 0.15 },                                  // lip out, about to bawl
    scream: { jaw: 0.85, wide: 0.6, upper: 0.4, lower: 0.3, tight: 1, worry: 0.5, knit: 0.6, nose: 0.5 },   // bawling
    gasp: { browsUp: 0.8, eyesWide: 0.6, jaw: 0.3 },
    wince: { tight: 1, browsDown: 0.7, worry: 0.5, nose: 0.7, press: 0.6, chin: 0.6, wide: 0.4 },
  },
  // anyone not listed
  default: {
    fear: { worry: 0.9, eyesWide: 0.45, jaw: 0.1, part: 0.12, frown: 0.3 },
    scream: { jaw: 0.85, wide: 0.5, worry: 0.9, eyesWide: 0.45 },
    gasp: { browsUp: 0.7, eyesWide: 0.5, jaw: 0.3, pucker: 0.4 },
    wince: { tight: 1, browsDown: 0.9, wide: 0.5, press: 0.4 },
  },
};
// The mouth while talking (speak.js drives it 0..1 with the syllables). Small: words, not a scream.
// Tanu talks like Sam once her model has a real cut between the lips (FIX tanu sealed as an object, PR 94); while
// her FIX says sealed: true she gets no talk look at all and talks with her body only.
const TALK = { default: { jaw: 0.3, part: 0.22 }, sam: { jaw: 0.22, lower: 0.15 }, tanu: { jaw: 0.22, lower: 0.15 }, kid: { jaw: 0.26, part: 0.2 } };

// A sealed face is one skin with the features drawn on it: nothing behind the lips, no lid that can come down over the
// eye (the two leads; FIX sealed). Opening that mouth tears a ragged hole in it and shutting those eyes smears them
// into a dark line, so on a sealed face those pushes are held at nothing whatever a look asks for, and the rest stay
// inside what was looked at up close and found to keep the face its own (face-lab.html). Anything past these is cut.
// One face may be let a little further where it was looked at and holds (FIX sealed: { jaw: ... }): Sam's lips part
// cleanly up to a small opening, and so do Tanu's since her mouth was cut (tools/glb/tanu_mouth.py).
const SEALED = { jaw: 0, part: 0, upper: 0, lower: 0, closeL: 0.25, closeR: 0.25, openL: 0.3, openR: 0.3,
  press: 0.4, wide: 0.4, frown: 0.55, pucker: 0.5, chin: 0.5, skew: 0.3, nose: 0.5, cheekL: 0.4, cheekR: 0.4,
  browInL: 0.75, browInR: 0.75, browOutL: 0.5, browOutR: 0.5, knit: 0.8 };
// a look as plain pushes: [[index in BASIS, how much], ...] and how far the mouth is open (0..1). caps: the most each
// push may be, either way (SEALED).
function compile(look = {}, caps = null) {
  const c = new Float32Array(BASIS.length);
  for (const [k, v] of Object.entries(look)) {
    if (k in B) c[B[k]] += v;
    else if (MACROS[k]) for (const [b, w] of Object.entries(MACROS[k])) c[B[b]] += w * v;
  }
  if (caps) for (const [k, most] of Object.entries(caps)) c[B[k]] = Math.max(-most, Math.min(most, c[B[k]]));
  const list = []; c.forEach((v, i) => { if (v) list.push([i, v]); });
  return { list, open: Math.min(1, 1.5 * (c[B.jaw] + 0.8 * c[B.part] + 0.3 * c[B.lower])), shutL: Math.max(0, c[B.closeL]), shutR: Math.max(0, c[B.closeR]) };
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
  if (fix.mouth) for (const k of ['up', 'low', 'cL', 'cR']) if (L[k] && !(fix.abs && fix.abs[k])) L[k].add(new THREE.Vector3(...fix.mouth));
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
  // The line the lips meet on. Flat for most; on a face whose mouth is measured (FIX bow, with cL and cR on the skin)
  // it runs from the middle up or down to each corner, straight or bowed (bow: 1 a straight V, more the flatter it
  // stays in the middle).
  const mx = (L.cL.x + L.cR.x) / 2, hw = Math.max(Math.abs(L.cL.x - L.cR.x) / 2, s * 0.3), bow = fix.bow;
  const seamAt = bow ? (x) => seamY + ((x > mx ? L.cL.y : L.cR.y) - seamY) * Math.min(1, Math.abs(x - mx) / hw) ** bow : () => seamY;
  return { ...L, s, mouth, eyeY, hinge, seamY, seamAt, chinY: mouth.y - s * (fix.chin ?? 0.75), rest,
    jawWide: fix.jawWide || [1.05, 1.5], throat: fix.throat ?? 0.55, lid: s * (fix.lid ?? 0.095), sink: fix.sink ?? 1, teeth: fix.teeth ?? 0, cave: fix.cave ?? 0.62 };
}

// every push in BASIS for one vertex at p (character space, at rest): writes the moves into out[i] (Vector3s, in BASIS
// order), with out.sink (how much this bit of skin is the join between the lips), out.dark (how dark it goes when the
// mouth is wide), out.side (upper lip 0, lower lip 1) and out.gap (1 across the mouth, 0 elsewhere)
// side: which jaw this vertex belongs to where the mesh itself says (lipSides: 0 upper, 1 lower; -1 its height decides).
// inner: how far inside the mouth it is (0 skin, 1 teeth and gums): the inside turns with the jaw as one piece and
// takes no part in what the lips do. real: this head has a real mouth (two lips, lipSides), so nothing is faked.
function sculpt(p, L, out, isEye, side = -1, inner = 0, real = false) {
  const s = L.s, m = L.mouth;
  for (const v of out) v.set(0, 0, 0);
  out.sink = 0; out.dark = 0; out.side = 0; out.gap = 0; out.lash = 9; out.lashL = 0; out.lashR = 0;
  const front = sstep(L.hinge.z + s * 0.2, L.hinge.z + s * 0.9, p.z);   // the face, not the ears or the back of the head
  if (!isEye && front > 0) {
    const across = 1 - sstep(s * L.jawWide[0], s * L.jawWide[1], Math.abs(p.x - m.x));
    const seam = L.seamAt(p.x), dy = p.y - seam;                          // above (+) or below (-) where the lips meet
    const below = side >= 0 ? side : sstep(seam + s * 0.006, seam - s * 0.006, p.y);
    const throat = sstep(L.chinY - s * L.throat, L.chinY + s * 0.02, p.y);
    // across the mouth: 0 at its middle, 1 at a corner. The lips stay joined at the corners, so the lower lip drops
    // less and less toward them and the upper lip dips a little: the mouth opens as an oval, not a letterbox.
    const mx = (L.cL.x + L.cR.x) / 2, hw = Math.max(Math.abs(L.cL.x - L.cR.x) / 2, s * 0.3);
    const t = Math.abs(p.x - mx) / hw;
    const corner = sstep(0.4, 1.0, t) * (1 - sstep(1.2, 1.9, t));
    const lipZone = 1 - sstep(s * 0.15, s * 0.5, -dy);
    // jaw: everything under the lips' seam turns about the hinge; the throat follows less and less
    const w = below * front * across * throat * (1 - 0.62 * corner * lipZone * (1 - inner));
    if (w > 0) {
      const a = THREE.MathUtils.degToRad(12) * w;
      const y = p.y - L.hinge.y, z = p.z - L.hinge.z;
      out[B.jaw].set(0, (y * Math.cos(a) - z * Math.sin(a)) - y, (y * Math.sin(a) + z * Math.cos(a)) - z);
    }
    // the upper lip follows the corners down a little
    if (below < 1) out[B.jaw].y -= (1 - below) * (1 - inner) * s * 0.1 * corner * gauss(dy * dy, s * 0.22) * front;
    // (a real mouth) the upper teeth sit high behind the lip: they come down a little as the jaw drops, so a mouth
    // wide open shows them
    if (inner > 0 && below < 1) out[B.jaw].y -= (1 - below) * inner * L.teeth;
    // the lips' seam itself sinks deep into the head and goes dark, so parted lips open on a mouth, not a sheet of skin
    const inMouth = 1 - sstep(0.7, 1.0, t), lipZ = sstep(m.z - s * 0.4, m.z - s * 0.05, p.z);
    out.sink = real ? 0 : L.sink * gauss(dy * dy, s * 0.025) * inMouth * lipZ;
    out.dark = Math.max(out.sink, gauss(dy * dy, s * (below < 0.5 ? 0.03 : 0.04)) * sstep(L.up.z - s * 0.03, L.up.z - s * 0.1, p.z) * inMouth);
    // which lip this is (0 the upper, 1 the lower), and whether it lies across the mouth at all: the skin stretched
    // between the two as they part is the gap, and the shader paints exactly that dark, however little they part
    out.side = below; out.gap = inMouth * lipZ * front;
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
    for (const [bi, bo, sx, I, O, e] of [[L.bInL, L.bOutL, 1, B.browInL, B.browOutL, L.eyeL], [L.bInR, L.bOutR, -1, B.browInR, B.browOutR, L.eyeR]]) {
      // a brow moves the skin over the eye, down to the lid's fold. The lid's own edge and the eye under it are not
      // the brow's to move (openL, closeL do that): a raised brow that dragged them up left the eye bulging.
      const over = sstep(e.y + L.lid * 0.9, e.y + L.lid * 2.4, p.y);
      if (over <= 0) continue;
      const gi = gauss(p.distanceToSquared(bi), s * 0.32) * over, go = gauss(p.distanceToSquared(bo), s * 0.32) * over;
      const forehead = sstep(bi.y - s * 0.1, bi.y + s * 0.15, p.y) * gauss((p.y - bi.y) ** 2, s * 0.7) * front * across * (sx * (p.x - mx) > 0 ? 1 : 0);
      out[I].y = gi * s * 0.15 + forehead * s * 0.02; out[O].y = go * s * 0.12 + forehead * s * 0.012;
      out[B.knit].x -= sx * gi * s * 0.075; out[B.knit].y -= gi * s * 0.02; out[B.knit].z += gi * s * 0.015;
    }
    // teeth and gums do none of that: only the jaw moves them
    if (inner > 0) for (let i = 0; i < out.length; i++) if (i !== B.jaw) out[i].multiplyScalar(1 - inner);
  }
  if (isEye) return;   // eyeballs stay put: the lids move over them
  // lids. u runs up the eye's opening: -1 at the lower lid's edge, 0 at the pupil, 1 at the upper lid's edge
  const h = L.lid;
  for (const [e, O, C, K] of [[L.eyeL, B.openL, B.closeL, B.cheekL], [L.eyeR, B.openR, B.closeR, B.cheekR]]) {
    const dx = p.x - e.x;
    out[K].y = gauss(dx * dx + (p.y - (e.y - s * 0.5)) ** 2, s * 0.36) * front * s * 0.06;   // the cheek rises under the eye
    // the lids are the skin right over the eye: not what is behind it, and not a cap's peak standing out in front of it
    if (p.z < e.z - s * 0.05 || p.z > e.z + s * 0.5) continue;
    const wx = 1 - sstep(s * 0.27, s * 0.44, Math.abs(dx));
    if (wx <= 0) continue;
    const u = (p.y - e.y) / h;
    // open: the upper lid's edge lifts by 0.6 of the half opening, the lower sinks a little
    const up = u > 0 ? (u <= 1 ? u : Math.exp(-(u - 1) / 1.5)) : 0, dn = u < 0 ? (u >= -1 ? -u : Math.exp((u + 1) / 1.0)) : 0;
    out[O].y = wx * h * (0.6 * up - 0.2 * dn);
    // close: the whole opening gathers onto a line just under the pupil, the upper lid coming down and the lower one
    // up, so what is left open still shows the iris (gathered lower, a narrowed eye shows only white)
    const us = -0.1 - 0.35 * Math.max(0, 1 - (dx / (s * 0.26)) ** 2);   // lowest under the pupil, rising to the corners: a shut eye's line curves
    const c = u > 1 ? -(1 - us) * Math.max(0, 1 - (u - 1) / 2.4) : u < -1 ? (1 + us) * Math.max(0, 1 + (u + 1) / 1.6) : -(u - us);
    out[C].y = wx * h * c;
    // the lashes: how far past a lid's edge this skin is (0 on the edges and between them), for the dark line of a shut eye
    out.lash = Math.min(9, u > 1 ? u - 1 : u < -1 ? (-1 - u) * 2 : 0);
    if (e === L.eyeL) out.lashL = wx; else out.lashR = wx;
  }
}

// faces whose features sit off their face bones (read off front and side renders on a centimetre grid, face-lab.html).
// sealed: the head is one skin, with no mouth behind the lips and no lids to close (SEALED above): the two leads.
// sealed: { jaw: 0.22 } is the same, with that push let as far as given instead.
export const FIX = {
  sam: { eyes: [-0.0685, -0.0272, 0.0075], abs: { eyeL: [0.038, 1.638, 0.066], eyeR: [-0.023, 1.638, 0.066], up: [0.008, 1.578, 0.088], low: [0.008, 1.568, 0.085], cL: [0.032, 1.576, 0.078], cR: [-0.016, 1.576, 0.078] }, seamY: 1.5762, sealed: { jaw: 0.22, lower: 0.2 } },
  // Tanu's mouth sits where tools/glb/tanu_face_shape.py brought it forward (her sheet's profile); hingeBack keeps the
  // jaw's hinge where it was, under her ears
  tanu: { eyes: [-0.0751, -0.0271, 0.011], abs: { eyeL: [0.042, 1.547, 0.06], eyeR: [-0.02, 1.547, 0.06], up: [0.007, 1.4875, 0.083], low: [0.007, 1.478, 0.081], cL: [0.028, 1.485, 0.073], cR: [-0.016, 1.485, 0.071] }, seamY: 1.4845, sealed: { jaw: 0.22, lower: 0.2 }, cave: 1, throat: 0.12, jawWide: [0.8, 1.15], hingeBack: 1.78 },
  // Grace, Joel and Claire are scans whose lips' line is not flat and whose face bones stand a centimetre off the
  // skin: the line and its two ends are measured off the front view (seamY in the middle, cL and cR the corners, on
  // the skin, bow its shape). Joel's and Claire's eyes sit well under their eye bones. teeth: how far their upper
  // teeth come down as the jaw drops (they sit high behind the lip).
  grace: { cave: 1, seamY: 1.4714, bow: 2.5, teeth: 0.006, abs: { cL: [0.0262, 1.4742, 0.051], cR: [-0.023, 1.4734, 0.052] } },
  joel: { cave: 1, seamY: 1.6067, bow: 1.2, teeth: 0.003, abs: { eyeL: [0.0216, 1.6748, 0.051], eyeR: [-0.0363, 1.6748, 0.051], cL: [0.0192, 1.6111, 0.061], cR: [-0.031, 1.6108, 0.063] }, brow: 0.2, lid: 0.075, mouth: [0, -0.011, 0] },
  claire: { cave: 1, seamY: 1.4884, bow: 2, teeth: 0.003, abs: { eyeL: [0.0273, 1.5525, 0.032], eyeR: [-0.0347, 1.5525, 0.032], cL: [0.0204, 1.4888, 0.0456], cR: [-0.0272, 1.489, 0.0457] }, brow: 0.33, lid: 0.08, mouth: [0, -0.015, 0] },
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
// eyebrow hair is hair that sits on the face: it rides the skin under it, or a brow that comes down leaves its hair
// behind and the face has four eyebrows (Sam's "Facial hair" strokes, material sam_brows)
const BROW_HAIR = /facial|brow/i;
const EYEBALL = /eye(?!lash|brow)|cornea|iris/i;
// what a person wears or carries is not their face: a cap's peak must not dip when the brows come down
const GEAR = /equipment|helmet|beanie|glasses|headphone|toolbag|bag|strap|laptop|phone|badge|radio/i;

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

// A head whose lips are two separate edges with the teeth and gums behind them (all but the two leads) opens like a
// real mouth, if every bit of skin, tooth and gum goes with the right jaw. Height alone cannot say which: the lips overlap
// where they meet, and the lower teeth stand higher than the lower lip. So it is read off the mesh. What lies clearly
// above or below the lips' line is known; everything between takes the side it is joined to by the shortest way along
// the surface; and a piece joined to nothing else (a row of teeth) goes whole, by where its middle is.
// Returns, per vertex, 0 (upper jaw), 1 (lower jaw) or -1 (not near the mouth: its height decides); or null when
// this mesh has no mouth, or its lips are one welded skin (then the mouth is faked: sink, in sculpt).
function lipSides(o, toRoot, L) {
  const s = L.s, pos = o.geometry.attributes.position, idx = o.geometry.index, n = pos.count;
  const mx = (L.cL.x + L.cR.x) / 2, hw = Math.max(Math.abs(L.cL.x - L.cR.x) / 2, s * 0.3);
  const P = new Float32Array(n * 3), node = new Int32Array(n).fill(-1), v = new THREE.Vector3();
  const byPlace = new Map(), X = [], Y = [], Z = [];   // a seam in the texture doubles a vertex: one node for each place
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(toRoot); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    if (Math.abs(v.x - mx) > hw * 1.7 || Math.abs(v.y - L.seamY) > s * 0.6 || v.z < L.hinge.z + s * 0.2) continue;
    const k = pos.getX(i) + ',' + pos.getY(i) + ',' + pos.getZ(i);   // the very same place, to the last digit
    let j = byPlace.get(k);
    if (j === undefined) { j = X.length; byPlace.set(k, j); X.push(v.x); Y.push(v.y); Z.push(v.z); }
    node[i] = j;
  }
  const m = X.length, next = Array.from({ length: m }, () => []);
  if (m < 50) return null;   // this mesh has no mouth
  const tris = (idx ? idx.count : n) / 3;
  for (let t = 0; t < tris; t++) for (let e = 0; e < 3; e++) {
    const a = idx ? idx.getX(t * 3 + e) : t * 3 + e, b = idx ? idx.getX(t * 3 + (e + 1) % 3) : t * 3 + (e + 1) % 3;
    const i = node[a], j = node[b];
    if (i < 0 || j < 0 || i === j) continue;
    const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    next[i].push(j, d); next[j].push(i, d);
  }
  // the pieces this part of the mesh is made of
  const piece = new Int32Array(m).fill(-1), sizes = [];
  for (let j = 0; j < m; j++) {
    if (piece[j] >= 0) continue;
    const id = sizes.length, todo = [j]; piece[j] = id; let count = 0;
    while (todo.length) { const q = todo.pop(); count++; for (let k = 0; k < next[q].length; k += 2) { const r = next[q][k]; if (piece[r] < 0) { piece[r] = id; todo.push(r); } } }
    sizes.push(count);
  }
  // what is clearly one side or the other: beyond a few millimetres of the lips' line
  const reach = s * 0.085, side = new Float32Array(m).fill(-1), sum = sizes.map(() => 0), top = sizes.map(() => -Infinity), bot = sizes.map(() => Infinity);
  for (let j = 0; j < m; j++) {
    const dy = Y[j] - L.seamAt(X[j]), k = piece[j]; sum[k] += dy;
    if (dy > top[k]) top[k] = dy; if (dy < bot[k]) bot[k] = dy;
  }
  // A piece that reaches well above and well below the line is skin running round the mouth (the lips, the lining):
  // it is split along the surface, below. Any other piece (a row of teeth, the tongue) goes whole: the higher ones
  // with the upper jaw, the lower ones with the lower (one alone: by the lips' line).
  const far = s * 0.3, whole = sizes.map((c, i) => !(top[i] > far && bot[i] < -far)), mean = sum.map((v, i) => v / sizes[i]);
  const loose = mean.filter((v, i) => whole[i]), split = loose.length > 1 ? (Math.max(...loose) + Math.min(...loose)) / 2 : 0;
  for (let j = 0; j < m; j++) if (whole[piece[j]]) side[j] = mean[piece[j]] < split ? 1 : 0;
  // The skin: how far along the surface (shortest way) to what is clearly upper, and to what is clearly lower.
  // A lip's edge is millimetres from its own side and a long way round from the other, so it goes with its own;
  // where the two lips meet, at the corners, and on the cheek beside them, both are as near and the skin shares.
  const heap = [];
  const push = (d, j) => { let i = heap.length; heap.push([d, j]); while (i > 0) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let k = i; if (l < heap.length && heap[l][0] < heap[k][0]) k = l; if (r < heap.length && heap[r][0] < heap[k][0]) k = r; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } }
    return top;
  };
  const way = (lower) => {
    const dist = new Float64Array(m).fill(Infinity);
    for (let j = 0; j < m; j++) {
      if (whole[piece[j]]) continue;
      const dy = Y[j] - L.seamAt(X[j]);
      if (lower ? dy < -reach : dy > reach) { dist[j] = 0; push(0, j); }
    }
    while (heap.length) {
      const [d, j] = pop();
      if (d > dist[j]) continue;
      for (let k = 0; k < next[j].length; k += 2) { const r = next[j][k], dr = d + next[j][k + 1]; if (dr < dist[r]) { dist[r] = dr; push(dr, r); } }
    }
    return dist;
  };
  const toUpper = way(false), toLower = way(true), share = reach * 1.6;
  let front = -Infinity;   // the foremost skin over the middle of the mouth: the lips
  for (let j = 0; j < m; j++) {
    if (whole[piece[j]]) continue;
    const u = toUpper[j], l = toLower[j];
    if (u === Infinity && l === Infinity) continue;   // an island inside the band: its height decides
    side[j] = u === Infinity ? 1 : l === Infinity ? 0 : Math.min(1, Math.max(0, 0.5 + 0.5 * (u - l) / share));
    if (Math.abs(Y[j] - L.seamAt(X[j])) <= reach && Math.abs(X[j] - mx) < hw * 0.6 && Z[j] > front) front = Z[j];
  }
  // Lips welded into one skin cannot part this way: there, a triangle of the lips themselves (the front centimetre
  // of the mouth, in its middle) has a corner on each lip.
  let welded = 0;
  for (let t = 0; t < tris; t++) {
    let lo = 0, hi = 0, mid = true;
    for (let e = 0; e < 3; e++) {
      const a = idx ? idx.getX(t * 3 + e) : t * 3 + e, j = node[a];
      if (j < 0 || whole[piece[j]] || Z[j] < front - 0.012 || Math.abs(X[j] - mx) > hw * 0.6 || Math.abs(Y[j] - L.seamAt(X[j])) > reach) { mid = false; break; }
      if (side[j] > 0.5) lo++; else hi++;
    }
    if (mid && lo && hi) welded++;
  }
  if (welded > 2) return null;
  const out = new Float32Array(n).fill(-1), rigid = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (node[i] >= 0 && side[node[i]] >= 0) { out[i] = side[node[i]]; rigid[i] = whole[piece[node[i]]] ? 1 : 0; }
  out.rigid = rigid; out.front = front;   // rigid: a row of teeth with its gums, loose from the skin; front: where the lips are
  return out;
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
  const sealed = !!fix.sealed;
  // talking (src/engine/speak.js): a mouth that opens and shuts on the syllables. Not on a fully sealed face (Tanu's
  // mouth tears at any opening); Sam's stays inside his own cap.
  if (!(sealed && fix.sealed === true) && !look.talk) look.talk = TALK[typeof id === 'string' ? id : ''] || TALK.default;
  // sealed: true keeps to SEALED as it stands; sealed: { jaw: 0.22, ... } lets this one face go that far instead
  const caps = sealed ? { ...SEALED, ...(typeof fix.sealed === 'object' ? fix.sealed : {}) } : null;
  const names = Object.keys(look), recipes = names.map((n) => compile(look[n], caps));
  const opens = recipes.some((r) => r.open > 0);   // does any of this face's looks part the lips at all
  const L = landmarks(root, fix);
  if (!L) return null;
  const meshes = [], jaws = [], shut = { value: new THREE.Vector2() };
  const out = BASIS.map(() => new THREE.Vector3());
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  // one look's move for the vertex sculpt() was last run on
  const mixed = (r, v) => {
    v.set(0, 0, 0);
    for (const [bi, w] of r.list) v.addScaledVector(out[bi], w);
    if (out.sink && r.open) { v.z -= out.sink * L.s * 0.75 * r.open; v.y -= out.sink * L.s * 0.2 * r.open; }
    return v;
  };
  const toRoot = new THREE.Matrix4(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), lin = new THREE.Matrix3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const browHair = BROW_HAIR.test(o.name) || BROW_HAIR.test(o.material?.name || '');
    if (!browHair && (HAIR.test(o.name) || HAIR.test(o.material?.name || ''))) return;
    if (GEAR.test(o.name) || GEAR.test(o.material?.name || '')) return;
    const isEye = EYEBALL.test(o.name) || EYEBALL.test(o.material?.name || '');
    if (isEye) return;
    // the rest pose of the skin, in the character's space
    if (o.isSkinnedMesh) toRoot.copy(o.bindMatrix); else toRoot.copy(inv).multiply(o.matrixWorld);
    const back = toRoot.clone().invert(); lin.setFromMatrix4(back);
    const pos = o.geometry.attributes.position, n = pos.count;
    const targets = names.map(() => new Float32Array(n * 3));
    const mouth = new Float32Array(n * 4); let anyDark = false, any = false;   // dark, sink, side, gap for each vertex
    const lash = new Float32Array(n * 3); let anyLash = false;   // past the lid's edge, left eye, right eye
    for (let i = 0; i < n; i++) lash[i * 3] = 9;
    const sides = opens && !browHair ? lipSides(o, toRoot, L) : null;   // a real mouth, if this mesh has one
    const behind = sides ? behindLips(o, toRoot, L) : null;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
      if (Math.abs(p.y - L.eyeY) > L.s * 3.2 || Math.abs(p.x - L.mouth.x) > L.s * 2.2) continue;
      const deep = behind ? behind(p.x, p.y, p.z) : 0;   // how far behind the front of the lips, at rest
      if (sides) {
        // a real mouth: teeth and gums turn with their jaw, and the further in, the less light reaches
        const rigid = sides.rigid[i];
        sculpt(p, L, out, false, sides[i], rigid ? 1 : sstep(0.003, 0.008, deep), true);
        out.dark = L.cave * sstep(0.004, 0.026, deep) + (1 - L.cave) * sstep(0.03, 0.075, deep);
        if (rigid) out.dark = Math.max(out.dark, 0.9 * sstep(0.01, 0.028, sides.front - p.z));   // back teeth, the inside of the cheeks
      } else sculpt(p, L, out, false);
      mouth[i * 4] = out.dark; mouth[i * 4 + 1] = out.sink; mouth[i * 4 + 2] = out.side; mouth[i * 4 + 3] = out.gap;
      if (out.dark > 0.02 || out.gap > 0.02) anyDark = true;
      lash[i * 3] = out.lash; lash[i * 3 + 1] = out.lashL; lash[i * 3 + 2] = out.lashR;
      if (out.lashL > 0 || out.lashR > 0) anyLash = true;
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
    // A face whose mouth never opens keeps its own material, untouched: nothing on it is ever darkened.
    if (opens && !browHair && (anyDark || anyLash)) {
      // Inside the mouth goes dark as it opens (uJaw 0..1), three ways at once. The gap: skin stretched from one lip to
      // the other (side between 0 and 1, across the mouth) is the opening itself, so lips barely parted show a thin dark
      // line and a wide mouth a wide one. The join: what has sunk a few millimetres behind the lips (sink). And, once
      // the mouth is wide, the inner edge of the lips (dark). A head with a real mouth inside (lipSides) needs none of
      // those tricks: there, dark is simply how deep in the mouth a point is, and it shades the teeth a little and
      // the back of the mouth to black as soon as the lips part.
      // And a shut eye: where the lids meet, the lashes draw a dark line (uShut: how far each eye is shut).
      g.setAttribute('aMouth', new THREE.BufferAttribute(mouth, 4));
      g.setAttribute('aLash', new THREE.BufferAttribute(lash, 3));
      const jaw = { value: 0 }, real = { value: sides ? 1 : 0 }; jaws.push(jaw);
      const one = (m0) => {
        const m = m0.clone();
        // a painted look (Tanu: people.js look) is part of the face: it stays under this patch (clone() drops it)
        const under = m0.userData.look ? m0.onBeforeCompile : null;
        m.onBeforeCompile = (sh, renderer) => {
          if (under) under(sh, renderer);
          sh.uniforms.uJaw = jaw; sh.uniforms.uRealMouth = real; sh.uniforms.uShut = shut;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMouth; varying vec4 vMouth; attribute vec3 aLash; varying vec3 vLash;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMouth = aMouth; vLash = aLash;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uJaw; uniform float uRealMouth; varying vec4 vMouth; uniform vec2 uShut; varying vec3 vLash;').replace('#include <map_fragment>', `#include <map_fragment>
float mouthGap = (1.0 - uRealMouth) * vMouth.w * smoothstep(0.05, 0.09, vMouth.z * (1.0 - vMouth.z)) * smoothstep(0.02, 0.1, uJaw);
float mouthIn = smoothstep(0.05, 0.08, vMouth.y * uJaw);
float mouthWide = smoothstep(0.0, 0.12, uJaw) * mix(clamp((vMouth.x - mix(0.9, 0.15, smoothstep(0.2, 1.0, uJaw))) / 0.1, 0.0, 1.0), vMouth.x, uRealMouth);
float mouthDark = max(mouthGap, max(mouthIn, mouthWide));`).replace('#include <opaque_fragment>', 'outgoingLight *= mix(1.0, 0.004, smoothstep(0.0, 1.0, mouthDark));\nfloat eyeShut = clamp(dot(clamp(vLash.yz, 0.0, 1.0), smoothstep(vec2(0.55), vec2(0.95), uShut)), 0.0, 1.0), lashFar = clamp(vLash.x, 0.0, 9.0);\noutgoingLight *= mix(1.0, 0.3, exp(-lashFar / 0.2) * eyeShut) * (1.0 - 0.3 * exp(-lashFar / 1.4) * eyeShut);\n#include <opaque_fragment>');
        };
        m.customProgramCacheKey = () => (under ? 'face-mouth-look' : 'face-mouth');
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
    }
    meshes.push(o);
  });
  if (!meshes.length) return null;
  const now = Object.fromEntries(names.map((k) => [k, 0])), want = { ...now };
  let rate = 8, jitter = 0, t = 0, mouthV = 0;
  const face = {
    meshes, landmarks: L, names, sealed,
    // true once the face is back at rest and nothing is asked of it
    get resting() { return mouthV < 0.003 && names.every((k) => want[k] === 0 && Math.abs(now[k]) < 0.003); },
    // talking: how far the mouth is open on this syllable, 0..1 (src/engine/speak.js), over whatever look is held
    mouth(v) { const n = Math.max(0, Math.min(1, v)); if (n === mouthV) return; mouthV = n; face.apply(); },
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
      const v = names.map((s) => s === 'talk' ? mouthV : Math.max(0, now[s] + (now[s] > 0.05 ? tremble : 0)));
      // a sealed face never goes past one whole look, however many are asked for at once
      const total = v.reduce((a, b) => a + b, 0), keep = sealed && total > 1 ? 1 / total : 1;
      let open = 0, shutL = 0, shutR = 0;
      v.forEach((x, j) => {
        open += x * keep * recipes[j].open; shutL += x * keep * recipes[j].shutL; shutR += x * keep * recipes[j].shutR;
        for (const m of meshes) m.morphTargetInfluences[j] = x * keep;
      });
      for (const j of jaws) j.value = Math.min(1, open);
      shut.value.set(Math.min(1, shutL), Math.min(1, shutR));
    },
  };
  if (hb) built.set(hb, face);
  return face;
}
