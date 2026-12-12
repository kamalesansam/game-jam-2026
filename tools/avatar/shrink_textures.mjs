// Every texture to at most N px (default 1024); colour maps without alpha as JPEG. IN=... OUT=... node this
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'child_process';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(process.env.IN);
const RS = 'import sys,cv2\nim=cv2.imread(sys.argv[1],cv2.IMREAD_UNCHANGED)\nh,w=im.shape[:2]\nN=int(sys.argv[3])\nim=cv2.resize(im,(N,round(h*N/w)),interpolation=cv2.INTER_AREA) if w>N else im\nif sys.argv[2].endswith(".jpg") and im.ndim==3: im=im[...,:3]\ncv2.imwrite(sys.argv[2],im,[cv2.IMWRITE_JPEG_QUALITY,90])';
const alpha = new Set(); for (const m of d.getRoot().listMaterials()) if (m.getAlphaMode() !== 'OPAQUE' && m.getBaseColorTexture()) alpha.add(m.getBaseColorTexture());
for (const t of d.getRoot().listTextures()) {
  const ext = t.getMimeType() === 'image/png' ? 'png' : 'jpg'; fs.writeFileSync('/tmp/s_in.' + ext, t.getImage());
  const jpg = !alpha.has(t); const out = '/tmp/s_out.' + (jpg ? 'jpg' : 'png');
  execFileSync('python3', ['-c', RS, '/tmp/s_in.' + ext, out, process.env.N || '1024']);
  t.setImage(fs.readFileSync(out)).setMimeType(jpg ? 'image/jpeg' : 'image/png');
}
await io.write(process.env.OUT, d); console.log(process.env.OUT, fs.statSync(process.env.OUT).size);
