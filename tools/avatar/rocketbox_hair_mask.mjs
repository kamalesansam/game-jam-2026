// Rocketbox hair/lash cards (material *_opacity): alpha-tested instead of blended, so the hair never drops out
// while the character moves. IN=... OUT=... node this
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(process.env.IN);
for (const m of d.getRoot().listMaterials()) if (/_opacity$/.test(m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(+(process.env.CUT || 0.35)).setDoubleSided(true);
await io.write(process.env.OUT, d);
