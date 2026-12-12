// Tanu's face in the lobby's frozen copy (public/home/lobby/avatars/tanu.glb), and nothing else on her.
//
// Her face is one small island of the 4096 atlas, packed on black, and the lobby sees it from a few metres, so it is
// drawn from the small mip levels, where that black bled in: dark saw-tooth edges at the brows and cheeks and a dark
// rim round the face. tools/avatar/pad_head.py fills the gaps round the head and neck islands with their own edge
// colours (64 px out; the rest of the atlas is untouched). Same texture, same size, same mesh.
//
// Run:  node tools/glb/lobby_tanu_face.mjs <original lobby tanu.glb> public/home/lobby/avatars/tanu.glb
// The original is the frozen copy from commit dd186bd (git show dd186bd:public/home/lobby/avatars/tanu.glb > /tmp/t.glb).
// Needs python3 with opencv-python-headless and numpy.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEAD_Y = 1.40;   // metres: the head and neck (the chin is at about 1.44)
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const [src, dst] = process.argv.slice(2);
const tmp = mkdtempSync(join(tmpdir(), 'tanu-face-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const body = doc.getRoot().listMeshes().find((m) => m.getName() === 'tanu').listPrimitives()[0];
const mat = body.getMaterial();

// the UVs of every triangle wholly above HEAD_Y
const pos = body.getAttribute('POSITION'), uv = body.getAttribute('TEXCOORD_0'), idx = body.getIndices().getArray();
const headUV = [], a = [], b = [];
for (let t = 0; t < idx.length; t += 3) {
  let all = true; const u = [];
  for (let k = 0; k < 3; k++) { pos.getElement(idx[t + k], a); if (a[1] < HEAD_Y) all = false; uv.getElement(idx[t + k], b); u.push(b[0], b[1]); }
  if (all) headUV.push(...u);
}

const colTex = mat.getBaseColorTexture(), norTex = mat.getNormalTexture();
const f = (n) => join(tmp, n);
writeFileSync(f('tris.json'), JSON.stringify(headUV));
writeFileSync(f('col.jpg'), colTex.getImage());
writeFileSync(f('nor.jpg'), norTex.getImage());
execFileSync('python3', ['-I', join(root, 'tools', 'avatar', 'pad_head.py'), f('col.jpg'), f('tris.json'), f('col-out.jpg'), f('nor.jpg'), f('nor-out.jpg')], { stdio: 'inherit' });
colTex.setImage(readFileSync(f('col-out.jpg')));
norTex.setImage(readFileSync(f('nor-out.jpg')));
await io.write(dst, doc);
console.log('wrote', dst);
