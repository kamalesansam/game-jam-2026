// Light copies of the eight saved people for the ending page (public/characters/ending/<id>.glb).
// The game's own files carry 4K textures (about 170 MB of graphics memory each); ten people at once
// filled the PC's graphics memory and took 6 s to fetch. These copies are 17 MB in all.
// Every texture to at most N px (normal maps NN px); colour maps without alpha become JPEG. PIL does the resize.
//   IN=public/characters/joel.glb OUT=public/characters/ending/joel.glb N=1536 NN=1024 node tools/ending/light-copies.mjs
// Used: joel, grace, claire N=1536 NN=1024; frank and the four stranger_* N=1024 NN=1024.
// Needs python3 with Pillow. If a copy is missing, ending-main.js falls back to the full file.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'light-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(process.env.IN);
const RS = `
import sys
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
im=Image.open(sys.argv[1]); N=int(sys.argv[3]); w,h=im.size
if max(w,h)>N:
    s=N/max(w,h); im=im.resize((round(w*s),round(h*s)),Image.LANCZOS)
if sys.argv[2].endswith('.jpg'):
    im.convert('RGB').save(sys.argv[2],quality=90)
else:
    im.save(sys.argv[2],optimize=True)
print(w,h,'->',im.size, im.mode)
`;
const normals = new Set(); for (const m of d.getRoot().listMaterials()) if (m.getNormalTexture()) normals.add(m.getNormalTexture());
const alpha = new Set(); for (const m of d.getRoot().listMaterials()) if (m.getAlphaMode() !== 'OPAQUE' && m.getBaseColorTexture()) alpha.add(m.getBaseColorTexture());
for (const t of d.getRoot().listTextures()) {
  const ext = t.getMimeType() === 'image/png' ? 'png' : 'jpg'; fs.writeFileSync(path.join(TMP, 's_in.' + ext), t.getImage());
  const jpg = !alpha.has(t); const out = path.join(TMP, 's_out.' + (jpg ? 'jpg' : 'png'));
  const r = execFileSync('python3', ['-c', RS, path.join(TMP, 's_in.' + ext), out, (normals.has(t) ? process.env.NN : null) || process.env.N || '1024']).toString().trim();
  console.log(' ', t.getName() || t.getURI() || '?', t.getMimeType(), Math.round(t.getImage().length / 1024) + 'k', r, jpg ? 'jpg' : 'png', normals.has(t) ? 'normal' : '');
  t.setImage(fs.readFileSync(out)).setMimeType(jpg ? 'image/jpeg' : 'image/png');
}
await io.write(process.env.OUT, d); console.log(process.env.OUT, fs.statSync(process.env.OUT).size);
