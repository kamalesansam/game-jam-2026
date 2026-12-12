// Tanu, realistic: the Fab "Modern Female: Cat Girl" Tanu (the game's third-pass Tanu, already on the stand-in
// skeleton with Hair bones and the idle/walk/jog/reach clips) with warm brown skin. Her hair is already dark with red
// ends; the iris is turned brown.
//
//   git show 2342b0a:public/characters/tanu.glb > assets-src/catgirl/tanu_catgirl.glb   (gitignored source)
//   node tools/avatar/tanu_realistic.mjs  ->  public/characters/tanu.glb
// Needs python3 with opencv-python-headless and numpy.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync, writeFileSync, mkdtempSync } from 'fs';
import { execFileSync } from 'child_process';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..');
const tmp = mkdtempSync(join(tmpdir(), 'tanu-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(join(root, 'assets-src', 'catgirl', 'tanu_catgirl.glb'));
const TONE = (process.env.TONE || '112,72,50').split(',');   // average skin colour, sRGB
const done = new Set();
const run = (script, ...args) => execFileSync('python3', ['-I', join(here, script), ...args]).toString().trim();
for (const m of d.getRoot().listMaterials()) {
  const t = m.getBaseColorTexture(); if (!t || done.has(t)) continue;
  const inp = join(tmp, 'in.png'), out = join(tmp, 'out.png');
  if (/^Std_Skin_/.test(m.getName())) { done.add(t); writeFileSync(inp, t.getImage()); console.log(m.getName(), run('skin_tone.py', inp, out, ...TONE)); }
  else if (/^Std_(Eye|Cornea)_[LR]$/.test(m.getName())) { done.add(t); writeFileSync(inp, t.getImage()); console.log(m.getName(), run('eye_brown.py', inp, out)); }
  else continue;
  t.setImage(readFileSync(out)).setMimeType('image/png');
}
// Hair cards: alpha-tested instead of blended. Blended cards are sorted against every other see-through thing in a
// level, so while she moved the hair could drop out and leave her bald; cut-out cards are drawn like solid mesh
// (smoothed by the MSAA target). The dark scalp cap goes: it read as a black helmet over the red bob from behind.
for (const m of d.getRoot().listMaterials()) {
  if (m.getName() === 'Hair_Transparency') m.setAlphaMode('MASK').setAlphaCutoff(+(process.env.HCUT || 0.4)).setDoubleSided(true);
  if (m.getName() === 'Scalp_Transparency' && !process.env.KEEPSCALP) for (const p of m.listParents()) if (p.propertyType === 'Primitive') for (const mesh of p.listParents()) if (mesh.propertyType === 'Mesh') mesh.removePrimitive(p);
}
// Materials for game light: skin less glossy (the white sheen greyed her brown skin under cold light), trousers and
// belt opaque (they were flagged see-through), a black turtleneck instead of the light grey tint, hair cut-out.
for (const m of d.getRoot().listMaterials()) {
  const n = m.getName();
  if (/^Std_Skin_/.test(n)) { m.setRoughnessFactor(0.7); const sp = m.getExtension('KHR_materials_specular'); if (sp) sp.setSpecularFactor(0.35); }
  if (/^Cat_Suit_/.test(n) || n === 'tanu_boots') m.setAlphaMode('OPAQUE');
  if (n === 'tanu_turtleneck') m.setBaseColorFactor([0.2, 0.19, 0.2, 1]).setRoughnessFactor(0.9);
}
// Hair rides the head rigidly: the swinging Hair bones lifted the crown off her head while she walked and showed bare
// scalp. Weights on any HairNN_k bone go to the head bone instead (the cards were bound in the rest pose, so the
// shape is unchanged); src/engine/hairsway.js then has nothing visible to move.
for (const node of d.getRoot().listNodes()) {
  const skin = node.getSkin(), mesh = node.getMesh(); if (!skin || !mesh) continue;
  const js = skin.listJoints(), head = js.findIndex((j) => /^Bip01[ _]Head$/.test(j.getName()));
  const hair = new Set(js.map((j, k) => /^Hair\d+_\d+$/.test(j.getName()) ? k : -1).filter((k) => k >= 0));
  if (head < 0 || !hair.size) continue;
  for (const p of mesh.listPrimitives()) {
    if (p.getMaterial()?.getName() !== 'Hair_Transparency') continue;
    const J = p.getAttribute('JOINTS_0').clone(); p.setAttribute('JOINTS_0', J);
    const a = J.getArray(); let n = 0; for (let i = 0; i < a.length; i++) if (hair.has(a[i])) { a[i] = head; n++; }
    J.setArray(a); console.log('hair weights moved to the head', n);
  }
}
// Neck: the bottom of the head skin (wide over the shoulders) poked out through the turtleneck as torn flaps; the
// collar covers everything below 1.445 m, so that part goes.
for (const m of d.getRoot().listMaterials()) if (m.getName() === 'Std_Skin_Head') for (const p of m.listParents()) {
  if (p.propertyType !== 'Primitive') continue;
  const P = p.getAttribute('POSITION'), idx = p.getIndices().getArray(), v = [], out = [];
  const flap = (i) => { P.getElement(i, v); return v[1] < +(process.env.NY || 1.445) && v[2] < +(process.env.NZ || 1); };
  for (let t = 0; t < idx.length; t += 3) if (!(flap(idx[t]) && flap(idx[t + 1]) && flap(idx[t + 2]))) out.push(idx[t], idx[t + 1], idx[t + 2]);
  console.log('head skin tris', idx.length / 3, '->', out.length / 3);
  p.getIndices().setArray(idx instanceof Uint16Array ? new Uint16Array(out) : new Uint32Array(out));
}
await io.write(process.env.OUT || join(root, 'public', 'characters', 'tanu.glb'), d);
console.log('wrote public/characters/tanu.glb');
