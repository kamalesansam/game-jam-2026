// Tanu as the team picked her (the sheet-built model from dea95e3), with real strands over her painted hair so her
// head stops reading as one soft blob: the HAIRLINE Sky hair ribbons (from public/characters/sky.glb), bound rigidly
// to her head bone, half of them kept, none in front of her face, dark brown with a few copper strands.
//
//   git show dea95e3:public/characters/tanu.glb > assets-src/sheet/tanu_sheet.glb   (gitignored source)
//   node tools/avatar/tanu_sheet_hair.mjs  ->  public/characters/tanu.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const a = await io.read('assets-src/sheet/tanu_sheet.glb');
const sky = await io.read('public/characters/sky.glb');
// keep only Sky's hair strand primitives
for (const n of sky.getRoot().listNodes()) { const m = n.getMesh(); if (!m) continue; for (const p of m.listPrimitives()) if (!/^tanu_hair_/.test(p.getMaterial()?.getName() || '')) { m.removePrimitive(p); } if (!m.listPrimitives().length) n.setMesh(null); }
for (const s of sky.getRoot().listScenes()) for (const c of s.listChildren()) {}
await sky.transform(prune({ keepLeaves: true }));
mergeDocuments(a, sky);
const main = a.getRoot().listScenes()[0], extra = a.getRoot().listScenes().slice(1);
const byName = new Map(); main.traverse((n) => { if (!byName.has(n.getName())) byName.set(n.getName(), n); });
const aSkinNode = [...byName.values()].find((n) => n.getSkin());
const SC = +(process.env.SC || 1), DY = +(process.env.DY || 0), DZ = +(process.env.DZ || 0);
for (const sc of extra) {
  const nodes = []; sc.traverse((n) => { if (n.getMesh()) nodes.push(n); });
  for (const n of nodes) {
    const skin = n.getSkin(); const js = skin.listJoints(); const ibm = skin.getInverseBindMatrices(); const hk = js.findIndex((j) => /^Bip01[ _]Head$/.test(j.getName()));
    const row = []; ibm.getElement(hk, row);
    const ns = a.createSkin('hair').setInverseBindMatrices(a.createAccessor().setType('MAT4').setArray(new Float32Array(row)).setBuffer(a.getRoot().listBuffers()[0])).addJoint(byName.get(js[hk].getName()));
    for (const p of n.getMesh().listPrimitives()) {
      const J = p.getAttribute('JOINTS_0').clone(); J.setArray(new Uint16Array(J.getArray().length)); p.setAttribute('JOINTS_0', J);
      const W = p.getAttribute('WEIGHTS_0').clone(); const w = new Float32Array(W.getCount() * 4); for (let i = 0; i < W.getCount(); i++) w[i * 4] = 1; W.setArray(w); p.setAttribute('WEIGHTS_0', W);
      if (SC !== 1 || DY || DZ) { const P = p.getAttribute('POSITION').clone(); p.setAttribute('POSITION', P); const v = []; const c = [0, 1.6, -0.02]; for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); P.setElement(i, [c[0] + (v[0] - c[0]) * SC, c[1] + (v[1] - c[1]) * SC + DY, c[2] + (v[2] - c[2]) * SC + DZ]); } }
    }
    n.setSkin(ns); n.getParentNode()?.removeChild(n); for (const c of sc.listChildren()) if (c === n) sc.removeChild(n);
    (aSkinNode.getParentNode() || main).addChild(n);
  }
  sc.dispose();
}
let k = 0; for (const m of a.getRoot().listMaterials()) if (/^tanu_hair_/.test(m.getName())) { m.setBaseColorFactor(k++ % 4 === 3 ? [0.09, 0.025, 0.012, 1] : [0.018, 0.01, 0.008, 1]); }
// thin the strands: keep KEEP of the connected pieces
const KEEP = +(process.env.KEEP || 0.5);
for (const m of a.getRoot().listMeshes()) for (const p of m.listPrimitives()) { if (!/^tanu_hair_/.test(p.getMaterial()?.getName() || '')) continue; const idx = p.getIndices().getArray(); const n = p.getAttribute('POSITION').getCount(); const par = new Int32Array(n).map((_, i) => i); const f = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; }; for (let t = 0; t < idx.length; t += 3) { par[f(idx[t + 1])] = f(idx[t]); par[f(idx[t + 2])] = f(idx[t]); } const P = p.getAttribute('POSITION'); const vv = []; const front = new Set(); for (let i = 0; i < n; i++) { P.getElement(i, vv); if (vv[2] > +(process.env.ZF || 0.03) && Math.abs(vv[0]) < 0.075 && vv[1] > 1.45 && vv[1] < 1.7) front.add(f(i)); } const out = []; for (let t = 0; t < idx.length; t += 3) { const r = f(idx[t]); if (!front.has(r) && ((Math.imul(r ^ 0x51ed27, 0x85ebca6b) >>> 0) / 4294967296 < KEEP)) out.push(idx[t], idx[t + 1], idx[t + 2]); } p.getIndices().setArray(new Uint32Array(out)); }
await a.transform(prune(), unpartition());
await io.write('public/characters/tanu.glb', a); console.log('wrote public/characters/tanu.glb');
