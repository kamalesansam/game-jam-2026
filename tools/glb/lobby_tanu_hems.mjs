// Tanu's flared hems in the lobby's frozen copy (public/home/lobby/avatars/tanu.glb), and nothing else on her.
//
// Round the top of each boot the model has a flared hem: between 0.15 and 0.20 m it steps out sideways to twice the
// boot's width and is capped flat, so from the lobby camera it reads as a second, cut-off pair of wide trousers
// sitting on the boots. Those vertices are pulled in to the boot shaft's own oval, so the shaft runs straight up and
// the trouser leg comes down into it. Only vertices in that band that stand out past the oval move, and only
// sideways: the boots, the trousers, the skinning and the texture are as they were.
//
// Run:  node tools/glb/lobby_tanu_hems.mjs <original lobby tanu.glb> public/home/lobby/avatars/tanu.glb
// The original is the frozen copy from commit dd186bd (git show dd186bd:public/home/lobby/avatars/tanu.glb > /tmp/t.glb).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const LO = 0.145, HI = 0.2;                // metres above the sole, in the rest pose (she faces +z)
const CX = 0.117, CZ = -0.064;             // the boot shaft's middle (x mirrored for the other leg)
const AT_LO = [0.037, 0.059];              // the shaft's half-widths (x, z) where the flare starts
const AT_HI = [0.040, 0.060];              // and where it ends: still the shaft, a touch wider

const [src, dst] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const pos = doc.getRoot().listMeshes().find((m) => m.getName() === 'tanu').listPrimitives()[0].getAttribute('POSITION');
const v = []; let moved = 0;
for (let i = 0; i < pos.getCount(); i++) {
  pos.getElement(i, v);
  if (v[1] < LO || v[1] > HI + 0.005) continue;
  const k = Math.min(1, (v[1] - LO) / (HI - LO));
  const rx = AT_LO[0] + (AT_HI[0] - AT_LO[0]) * k, rz = AT_LO[1] + (AT_HI[1] - AT_LO[1]) * k;
  const cx = Math.sign(v[0]) * CX, dx = v[0] - cx, dz = v[2] - CZ;
  const d = Math.hypot(dx / rx, dz / rz);   // 1 on the oval
  if (d <= 1) continue;
  pos.setElement(i, [cx + dx / d, v[1], CZ + dz / d]);
  moved++;
}
console.log(`pulled in ${moved} hem vertices`);
await io.write(dst, doc);
