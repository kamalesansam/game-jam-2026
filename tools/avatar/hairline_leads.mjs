// Build the two leads from the HAIRLINE character models (Sam and Sky, on the shared Bip01 skeleton with idle, walk,
// jog and reach), and make them read sharper in the game:
//  - Sam: the chin tuft painted into his face texture is taken off (sam_shave.py)
//  - the faces get a little unsharp mask and local contrast (sharpen.py)
//  - every colour atlas gets a fine detail normal map made from itself (detail_normal.py), so weave, seams, folds and
//    the skin around eyes and lips catch the light
//  - hair goes from plastic to soft: rougher, so the room's reflections stop turning dark hair grey
//
// Sources (not committed, like every raw download): assets-src/hairline/{Sam,Sky}.glb from "HAIRLINE - Game Models".
// Run: node tools/avatar/hairline_leads.mjs [source folder]   (needs python3 with opencv-python-headless and numpy)
// Writes public/characters/sam.glb and public/characters/tanu.glb.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { compactPrimitive, prune } from '@gltf-transform/functions';
import { skyPolish } from './sky_polish.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = process.argv[2] || join(root, 'assets-src', 'hairline');
const tmp = mkdtempSync(join(tmpdir(), 'leads-'));
const py = (script, ...args) => execFileSync('python3', ['-I', join(root, 'tools', 'avatar', script), ...args.map(String)], { stdio: 'inherit' });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const matBy = (doc, name) => doc.getRoot().listMaterials().find((m) => m.getName() === name);
function swapImage(tex, file) { tex.setImage(readFileSync(file)).setMimeType('image/jpeg'); }
function addNormal(doc, mat, file, scale) {
  const t = doc.createTexture(`${mat.getName()}_detail_normal`).setImage(readFileSync(file)).setMimeType('image/jpeg');
  mat.setNormalTexture(t).setNormalScale(scale);
  const uv = mat.getBaseColorTextureInfo();
  if (uv) mat.getNormalTextureInfo().setTexCoord(uv.getTexCoord());
}
// Hair is modelled as thin ribbons with no texture, so close up each ribbon catches the light on its own and reads as
// a grey shard. Shade it as a mass instead: every hair normal leans out from the middle of the hair volume (the way
// game hair is usually shaded), the faint white sheen is turned almost off, and the ribbons are rough.
function softHair(doc, prefix, roughness) {
  const prims = [];
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) if (p.getMaterial()?.getName().startsWith(prefix)) prims.push(p);
  // the middle of the hair volume, a little below its bounding-box centre (nearer the middle of the head)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], v = [];
  for (const p of prims) { const a = p.getAttribute('POSITION'); for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } } }
  const c = [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * 0.35, (lo[2] + hi[2]) / 2];
  const done = new Set();
  for (const p of prims) {
    const m = p.getMaterial();
    m.setRoughnessFactor(roughness).setDoubleSided(true);
    lowSpecular(doc, m, 0.12);
    const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL');
    if (!nor || done.has(nor)) continue;
    done.add(nor);
    const n = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v); nor.getElement(i, n);
      const o = [v[0] - c[0], v[1] - c[1], v[2] - c[2]], ol = Math.hypot(...o) || 1;
      // most of the shell direction, a little of the ribbon's own normal for some texture (sign matched to the shell)
      const sgn = (n[0] * o[0] + n[1] * o[1] + n[2] * o[2]) < 0 ? -1 : 1;
      const w = [o[0] / ol * 0.8 + n[0] * sgn * 0.2, o[1] / ol * 0.8 + n[1] * sgn * 0.2, o[2] / ol * 0.8 + n[2] * sgn * 0.2];
      const wl = Math.hypot(...w) || 1;
      nor.setElement(i, [w[0] / wl, w[1] / wl, w[2] / wl]);
    }
  }
}
function lowSpecular(doc, mat, f) {
  let spec = mat.getExtension('KHR_materials_specular');
  if (!spec) { spec = doc.createExtension(KHRMaterialsSpecular).createSpecular(); mat.setExtension('KHR_materials_specular', spec); }
  spec.setSpecularFactor(f);
}
// Lighter hair without spikes: keep a fixed share of whole strands (each strand is its own connected piece of mesh)
// and drop the rest, instead of simplifying every strand, which collapses thin ribbons into spikes. The choice is
// a hash of the strand, so every build drops the same ones.
function thinHair(doc, prefix, keep) {
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    if (!p.getMaterial()?.getName().startsWith(prefix)) continue;
    const ind = p.getIndices(), idx = ind.getArray(), n = p.getAttribute('POSITION').getCount();
    const par = new Int32Array(n).map((_, i) => i);
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]); par[find(idx[t + 1])] = a; par[find(idx[t + 2])] = a; }
    const size = new Map();
    for (let t = 0; t < idx.length; t += 3) { const r = find(idx[t]); size.set(r, (size.get(r) || 0) + 1); }
    const kept = [];
    for (let t = 0; t < idx.length; t += 3) {
      const r = find(idx[t]);
      if (size.get(r) > 200) { kept.push(idx[t], idx[t + 1], idx[t + 2]); continue; }   // a cap or shell, not a strand
      const h = (Math.imul(r ^ 0x9e3779b9, 0x85ebca6b) >>> 0) / 4294967296;
      if (h < keep) kept.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    ind.setArray(n > 65535 ? new Uint32Array(kept) : new Uint16Array(kept));
    compactPrimitive(p);
  }
}
const dump = (tex, name) => { const f = join(tmp, name); writeFileSync(f, tex.getImage()); return f; };

// ---------------------------------------------------------------- Sam
{
  const doc = await io.read(join(src, 'Sam.glb'));
  const head = matBy(doc, 'sam_head'), body = matBy(doc, 'sam');
  const skin = dump(head.getBaseColorTexture(), 'sam-skin.jpg');
  py('sam_shave.py', skin, join(tmp, 'sam-skin-shaved.jpg'));
  // the face sits on the right of the 2048 skin atlas, turned on its side
  py('sharpen.py', join(tmp, 'sam-skin-shaved.jpg'), join(tmp, 'sam-skin-final.jpg'), 1600, 820, 2040, 1340, 0.6, 1.2);
  swapImage(head.getBaseColorTexture(), join(tmp, 'sam-skin-final.jpg'));
  py('detail_normal.py', join(tmp, 'sam-skin-final.jpg'), join(tmp, 'sam-skin-n.jpg'), 2048, 1.6);
  addNormal(doc, head, join(tmp, 'sam-skin-n.jpg'), 0.45);
  head.setRoughnessFactor(0.6);
  lowSpecular(doc, head, 0.6);
  const base = dump(body.getBaseColorTexture(), 'sam-base.jpg');
  py('detail_normal.py', base, join(tmp, 'sam-base-n.jpg'), 2048, 2.2);
  addNormal(doc, body, join(tmp, 'sam-base-n.jpg'), 1);
  thinHair(doc, 'sam_hair_', 0.5);     // 85k -> about 44k triangles; the scalp shell (one piece) is kept whole
  softHair(doc, 'sam_hair_', 0.8);
  await doc.transform(prune());
  matBy(doc, 'sam_brows').setRoughnessFactor(0.75);
  await io.write(join(root, 'public', 'characters', 'sam.glb'), doc);
}

// ---------------------------------------------------------------- Tanu (HAIRLINE "Sky")
{
  const doc = await io.read(join(src, 'Sky.glb'));
  const body = matBy(doc, 'tanu');
  const raw = dump(body.getBaseColorTexture(), 'tanu-raw.jpg');
  // spread every island's edge out into the black padding, so no black bleeds in at the seams (it drew a jagged
  // dark line round her face)
  const base = join(tmp, 'tanu-base.jpg');
  py('pad_islands.py', raw, base, 24);
  // her face is one small island near the top right of the 4096 atlas
  py('sharpen.py', base, join(tmp, 'tanu-base-final.jpg'), 3200, 180, 3480, 460, 0.35, 0);
  swapImage(body.getBaseColorTexture(), join(tmp, 'tanu-base-final.jpg'));
  py('detail_normal.py', join(tmp, 'tanu-base-final.jpg'), join(tmp, 'tanu-base-n.jpg'), 2048, 2.2, 3200, 180, 3480, 460);
  addNormal(doc, body, join(tmp, 'tanu-base-n.jpg'), 1);
  body.setRoughnessFactor(0.8);
  lowSpecular(doc, body, 0.35);   // matte cloth and the hair cap: no grey sheen at grazing angles
  thinHair(doc, 'tanu_hair_', 0.6);    // 291k -> about 175k triangles: a fuller head of hair, like her sheet
  softHair(doc, 'tanu_hair_', 0.75);
  skyPolish(doc, tmp);   // her face at 4x, calmer painted hair, red-brown strands with copper highlights
  await doc.transform(prune());
  await io.write(join(root, 'public', 'characters', 'sky.glb'), doc);   // kept beside the realistic Tanu (tools/avatar/tanu_realistic.mjs)
}
console.log('wrote public/characters/sam.glb and sky.glb');
