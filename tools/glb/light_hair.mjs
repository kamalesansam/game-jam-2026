// tools/glb/light_hair.mjs
// Puts t4nu's lighter hair (PR 13, commit ffdefc1) on the newest lead file, keeping everything else of that file:
// its walks and other clips, gait, soles and shares. Optionally takes named pictures from the lighter file too
// (Tanu's padded atlas). The skeleton and materials are the same in both files; this checks that before copying.
// usage: node tools/glb/light_hair.mjs <newest.glb> <lighter.glb> <out.glb> <hair mesh name> [picture names...]
// The leads on December 12 (lighter files from PR 13, commit c738d14; run again after the walks are rebuilt):
//   git show c738d14:public/characters/sam.glb > /tmp/sam_light.glb; git show c738d14:public/characters/tanu.glb > /tmp/tanu_light.glb
//   node tools/glb/light_hair.mjs public/characters/sam.glb /tmp/sam_light.glb public/characters/sam.glb sam_locks
//   node tools/glb/light_hair.mjs public/characters/tanu.glb /tmp/tanu_light.glb public/characters/tanu.glb tanu_groom tanu_base tanu_detail_normal
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [basePath, lightPath, outPath, meshName, ...pictures] = process.argv.slice(2);
const B = await io.read(basePath), L = await io.read(lightPath);
const fail = (m) => { console.error('STOP:', m); process.exit(1); };

// same skeleton: joint names in the same order, same inverse bind matrices
const jn = (d) => d.getRoot().listSkins().map((s) => s.listJoints().map((j) => j.getName()).join(',')).join('|');
if (jn(B) !== jn(L)) fail('the two files have different skeletons');
const ibm = (d) => d.getRoot().listSkins().map((s) => Array.from(s.getInverseBindMatrices().getArray()).map((x) => x.toFixed(5)).join(',')).join('|');
if (ibm(B) !== ibm(L)) fail('the two files bind their skeletons differently');

const bm = B.getRoot().listMeshes().find((m) => m.getName() === meshName), lm = L.getRoot().listMeshes().find((m) => m.getName() === meshName);
if (!bm || !lm) fail(`no mesh ${meshName}`);
const bps = bm.listPrimitives(), lps = lm.listPrimitives();
if (bps.length !== lps.length) fail(`${meshName}: ${bps.length} parts here, ${lps.length} in the lighter file`);
const buffer = B.getRoot().listBuffers()[0];
const old = new Set();
const copy = (a) => B.createAccessor(a.getName()).setType(a.getType()).setArray(a.getArray().slice()).setNormalized(a.getNormalized()).setBuffer(buffer);
let before = 0, after = 0;
bps.forEach((bp, i) => {
  const lp = lps[i];
  if (bp.getMaterial()?.getName() !== lp.getMaterial()?.getName()) fail(`${meshName} part ${i}: materials differ`);
  if (bp.listTargets().length || lp.listTargets().length) fail(`${meshName} part ${i}: has morph targets`);
  before += (bp.getIndices() ? bp.getIndices().getCount() : bp.getAttribute('POSITION').getCount()) / 3;
  for (const s of bp.listSemantics()) { old.add(bp.getAttribute(s)); bp.setAttribute(s, null); }
  if (bp.getIndices()) old.add(bp.getIndices());
  for (const s of lp.listSemantics()) bp.setAttribute(s, copy(lp.getAttribute(s)));
  bp.setIndices(lp.getIndices() ? copy(lp.getIndices()) : null);
  bp.setMode(lp.getMode());
  after += (bp.getIndices() ? bp.getIndices().getCount() : bp.getAttribute('POSITION').getCount()) / 3;
});
for (const a of old) if (!a.listParents().some((p) => p.propertyType !== 'Root')) a.dispose();

for (const name of pictures) {
  const bt = B.getRoot().listTextures().find((t) => t.getName() === name), lt = L.getRoot().listTextures().find((t) => t.getName() === name);
  if (!bt || !lt) fail(`no picture ${name}`);
  bt.setImage(lt.getImage().slice()).setMimeType(lt.getMimeType());
}
await io.write(outPath, B);
console.log(`${outPath}: ${meshName} ${Math.round(before / 1000)}k -> ${Math.round(after / 1000)}k triangles; pictures from the lighter file: ${pictures.join(', ') || 'none'}`);
