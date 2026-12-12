// Tanu, emo: the Cat Girl Tanu (tools/avatar/tanu_realistic.mjs with lighter skin) with black smoky eyes and winged
// liner, dark brows and berry lips (emo_face.py), near-black hair with red ends, all-black clothes, and every texture at
// 1024 so she loads light. TONE=168,118,94 OUT=/tmp/cg_base.glb node tools/avatar/tanu_realistic.mjs first.
//   IN=/tmp/cg_base.glb OUT=public/characters/tanu.glb node tools/avatar/tanu_emo.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'child_process';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(process.env.IN || '/tmp/cg_base.glb');
const py = (code, ...a) => execFileSync('python3', ['-c', code, ...a]).toString();
const head = d.getRoot().listMaterials().find((m) => m.getName() === 'Std_Skin_Head').getBaseColorTexture();
fs.writeFileSync('/tmp/emo_in.png', head.getImage());
execFileSync('python3', ['-I', 'tools/avatar/emo_face.py', '/tmp/emo_in.png', '/tmp/emo_out.png']);
head.setImage(fs.readFileSync('/tmp/emo_out.png'));
// hair: darken toward near-black, keep the red ends a deep red
const hair = d.getRoot().listMaterials().find((m) => m.getName() === 'Hair_Transparency');
hair.setBaseColorFactor([+(process.env.HR || 0.2), +(process.env.HG || 0.1), +(process.env.HB || 0.11), 1]).setRoughnessFactor(0.75);
for (const m of d.getRoot().listMaterials()) {
  const n = m.getName();
  if (n === 'tanu_turtleneck') m.setBaseColorFactor([0.06, 0.06, 0.07, 1]);
  if (/^Cat_Suit_lower$/.test(n)) m.setBaseColorFactor([0.35, 0.35, 0.37, 1]);
  if (/^Std_Eye_[LR]$/.test(n)) m.setBaseColorFactor([0.5, 0.4, 0.33, 1]);
  if (/^Std_Cornea_[LR]$/.test(n)) m.setBaseColorFactor([0.45, 0.35, 0.3, 0.55]);
  if (n === 'tanu_boots') m.setBaseColorFactor([0.05, 0.05, 0.055, 1]);
}
// side-swept emo fringe: a copy of the hair cards over her left temple, swung round the head to the front so they
// fall across her forehead and over one eye, cut off just under the eye, sitting a little proud of the skin.
if (+(process.env.FRINGE ?? 52)) {
  const th = (+(process.env.FRINGE ?? 52)) * Math.PI / 180, cz = -0.04, R = +(process.env.FR || 1.1), CUT = +(process.env.CUT || 1.53);
  const mesh = d.getRoot().listMeshes().find((m) => m.listPrimitives().some((p) => p.getMaterial()?.getName() === 'Hair_Transparency'));
  const hp = mesh.listPrimitives().find((p) => p.getMaterial()?.getName() === 'Hair_Transparency');
  const P = hp.getAttribute('POSITION'), idx = hp.getIndices().getArray(), v = [];
  const pos = (i) => (P.getElement(i, v), v.slice());
  // diagonal cut: low (just under the eye) on her left, rising to the brow line on her right
  const rot = (q) => [(q[0]) * Math.cos(th) - (q[2] - cz) * Math.sin(th), q[1]];
  const cutAt = (x) => CUT + Math.max(0, Math.min(1, (+(process.env.CX || 0.04) - x) / 0.09)) * +(process.env.RISE || 0.08);
  const pick = []; for (let t = 0; t < idx.length; t += 3) { const a = [0, 1, 2].map((k) => pos(idx[t + k])); const c = [0, 1, 2].map((k) => (a[0][k] + a[1][k] + a[2][k]) / 3); if (c[0] > +(process.env.FX0 || 0.06) && c[0] < 0.13 && c[2] > +(process.env.FZ0 || -0.035) && a.every((q) => { const [rx, y] = rot(q); return y > cutAt(rx); })) pick.push(idx[t], idx[t + 1], idx[t + 2]); }
  const map = new Map(), ni = []; for (const i of pick) { if (!map.has(i)) map.set(i, map.size); ni.push(map.get(i)); }
  const verts = [...map.keys()], fp = d.createPrimitive().setMaterial(hp.getMaterial()), buf = d.getRoot().listBuffers()[0];
  for (const sem of hp.listSemantics()) {
    const a = hp.getAttribute(sem), n = a.getElementSize(), src = a.getArray(), out = new src.constructor(verts.length * n);
    verts.forEach((vi, j) => { for (let k = 0; k < n; k++) out[j * n + k] = src[vi * n + k]; });
    if (sem === 'POSITION' || sem === 'NORMAL') for (let j = 0; j < verts.length; j++) {
      const x = out[j * 3], z = out[j * 3 + 2] - (sem === 'POSITION' ? cz : 0);
      let nx = x * Math.cos(th) - z * Math.sin(th), nz = x * Math.sin(th) + z * Math.cos(th);
      if (sem === 'POSITION') { const yb = Math.max(0, Math.min(1, (out[j * 3 + 1] - CUT) / 0.12)); const r = R + (1 - yb) * 0.04; nx *= r; nz *= r; nz += cz; }
      out[j * 3] = nx; out[j * 3 + 2] = nz;
    }
    fp.setAttribute(sem, d.createAccessor().setType(a.getType()).setArray(out).setNormalized(a.getNormalized()).setBuffer(buf));
  }
  fp.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(ni)).setBuffer(buf));
  mesh.addPrimitive(fp); console.log('fringe tris', ni.length / 3);
}
// all textures to at most 1024; opaque colour maps as JPEG
const RS = 'import sys,cv2\nim=cv2.imread(sys.argv[1],cv2.IMREAD_UNCHANGED)\nh,w=im.shape[:2]\nN=int(sys.argv[3])\nim=cv2.resize(im,(min(w,N),min(h,N)),interpolation=cv2.INTER_AREA) if w>N else im\nif sys.argv[2].endswith(".jpg"): im=im[...,:3]\ncv2.imwrite(sys.argv[2],im,[cv2.IMWRITE_JPEG_QUALITY,90])';
const alphaTex = new Set(); for (const m of d.getRoot().listMaterials()) if (m.getAlphaMode() !== 'OPAQUE' && m.getBaseColorTexture()) alphaTex.add(m.getBaseColorTexture());
for (const t of d.getRoot().listTextures()) {
  const ext = t.getMimeType() === 'image/png' ? 'png' : 'jpg'; fs.writeFileSync('/tmp/t_in.' + ext, t.getImage());
  const jpg = !alphaTex.has(t) && t.getMimeType() === 'image/png';
  const out = '/tmp/t_out.' + (jpg ? 'jpg' : ext);
  py(RS, '/tmp/t_in.' + ext, out, process.env.TEX || '1024');
  t.setImage(fs.readFileSync(out)).setMimeType(jpg ? 'image/jpeg' : t.getMimeType());
}
await io.write(process.env.OUT || 'public/characters/tanu.glb', d);
console.log('wrote', process.env.OUT, fs.statSync(process.env.OUT || 'public/characters/tanu.glb').size);
