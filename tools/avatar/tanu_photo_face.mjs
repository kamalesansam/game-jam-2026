// Puts the team's reference portrait (assets-src/tanu_ref.png) onto Tanu's face: the front of her head gets its own
// primitive and texture, made by tools/avatar/photo_face.py from the photo (inside a feathered face oval) blended into
// her own painted texture at the edge, so there is no seam. Front-on projection, landmarks matched on the eyes and mouth.
//
//   1. node tools/avatar/tanu_sheet_hair.mjs                      -> public/characters/tanu.glb (sheet Tanu + strands)
//   2. posed front-view vertex dump of material 'sky' -> /tmp/face_dump.json  ({info:{hx,hy,S}, dump:[x,y,z,...]})
//   3. node tools/avatar/tanu_photo_face.mjs                      -> public/characters/tanu.glb with the photo face
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'child_process';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const IN = process.env.IN || 'public/characters/tanu.glb', OUT = process.env.OUT || IN;
const d = await io.read(IN);
const prim = d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).find((p) => p.getMaterial()?.getName() === 'sky');
const mat = prim.getMaterial(), tex = mat.getBaseColorTexture();
fs.writeFileSync('/tmp/face_base.jpg', tex.getImage());
fs.writeFileSync('/tmp/face_in.json', JSON.stringify({ idx: Array.from(prim.getIndices().getArray()), uv: Array.from(prim.getAttribute('TEXCOORD_0').getArray()) }));
execFileSync('python3', ['tools/avatar/photo_face.py', process.env.DUMP || '/tmp/face_dump.json', '/tmp/face_in.json', '/tmp/face_base.jpg', process.env.REF || 'assets-src/tanu_ref.png', '/tmp/face_out.json', '/tmp/face_tex.jpg'], { stdio: 'inherit' });
const r = JSON.parse(fs.readFileSync('/tmp/face_out.json'));
const sel = new Set(r.tris);
tex.setImage(fs.readFileSync('/tmp/face_tex_base.jpg'));
// new primitive: the selected triangles, vertices copied, UVs into the face texture
const remap = new Map(); const idx = prim.getIndices().getArray(); const newIdx = []; const keep = [];
for (let t = 0; t < idx.length / 3; t++) {
  if (!sel.has(t)) { keep.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]); continue; }
  for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; if (!remap.has(v)) remap.set(v, remap.size); newIdx.push(remap.get(v)); }
}
const verts = [...remap.keys()];
const fp = d.createPrimitive();
const buf = d.getRoot().listBuffers()[0];
for (const sem of prim.listSemantics()) {
  const a = prim.getAttribute(sem); const n = a.getElementSize(); const src = a.getArray();
  const out = new src.constructor(verts.length * n);
  verts.forEach((v, i) => { for (let k = 0; k < n; k++) out[i * n + k] = src[v * n + k]; });
  if (sem === 'TEXCOORD_0') verts.forEach((v, i) => { out[i * 2] = r.uv[v][0]; out[i * 2 + 1] = r.uv[v][1]; });
  fp.setAttribute(sem, d.createAccessor().setType(a.getType()).setArray(out).setNormalized(a.getNormalized()).setBuffer(buf));
}
fp.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(newIdx)).setBuffer(buf));
prim.getIndices().setArray(new Uint32Array(keep));
const ft = d.createTexture('tanu_face_photo').setImage(fs.readFileSync('/tmp/face_tex.jpg')).setMimeType('image/jpeg');
const fm = mat.clone().setName('tanu_face').setBaseColorTexture(ft);
fp.setMaterial(fm);
d.getRoot().listMeshes().find((m) => m.listPrimitives().includes(prim)).addPrimitive(fp);
await io.write(OUT, d); console.log('face triangles', sel.size, 'wrote', OUT);
