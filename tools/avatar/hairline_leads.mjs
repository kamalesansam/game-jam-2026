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
function softHair(doc, prefix, roughness) {
  for (const m of doc.getRoot().listMaterials()) if (m.getName().startsWith(prefix)) m.setRoughnessFactor(roughness);
}
function lowSpecular(doc, mat, f) {
  let spec = mat.getExtension('KHR_materials_specular');
  if (!spec) { spec = doc.createExtension(KHRMaterialsSpecular).createSpecular(); mat.setExtension('KHR_materials_specular', spec); }
  spec.setSpecularFactor(f);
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
  softHair(doc, 'sam_hair_', 0.72);
  softHair(doc, 'sam_brows', 0.75);
  await io.write(join(root, 'public', 'characters', 'sam.glb'), doc);
}

// ---------------------------------------------------------------- Tanu (HAIRLINE "Sky")
{
  const doc = await io.read(join(src, 'Sky.glb'));
  const body = matBy(doc, 'tanu');
  const base = dump(body.getBaseColorTexture(), 'tanu-base.jpg');
  // her face is one small island near the top right of the 4096 atlas
  py('sharpen.py', base, join(tmp, 'tanu-base-final.jpg'), 3200, 180, 3480, 460, 0.35, 0);
  swapImage(body.getBaseColorTexture(), join(tmp, 'tanu-base-final.jpg'));
  py('detail_normal.py', join(tmp, 'tanu-base-final.jpg'), join(tmp, 'tanu-base-n.jpg'), 2048, 2.2, 3200, 180, 3480, 460);
  addNormal(doc, body, join(tmp, 'tanu-base-n.jpg'), 1);
  body.setRoughnessFactor(0.8);
  lowSpecular(doc, body, 0.35);   // matte cloth and the hair cap: no grey sheen at grazing angles
  softHair(doc, 'tanu_hair_', 0.68);
  await io.write(join(root, 'public', 'characters', 'tanu.glb'), doc);
}
console.log('wrote public/characters/sam.glb and tanu.glb');
