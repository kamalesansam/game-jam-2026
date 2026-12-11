// Print size, triangle count and top-level node names for each GLB in public/models.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const only = process.argv.slice(2);
let grand = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith('.glb')).sort()) {
  if (only.length && !only.includes(f.replace('.glb', ''))) continue;
  const doc = await io.read(join(dir, f));
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  const b = getBounds(scene);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices();
    tris += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3;
  }
  grand += tris;
  const size = b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' x ');
  const names = [];
  const walk = (n, d) => { if (n.getMesh()) names.push(n.getName()); n.listChildren().forEach((c) => walk(c, d + 1)); };
  scene.listChildren().forEach((n) => walk(n, 0));
  console.log(`${f.replace('.glb', '').padEnd(34)} ${String(Math.round(tris)).padStart(7)} tris  ${size.padEnd(20)} minY ${b.min[1].toFixed(2)}  mats ${doc.getRoot().listMaterials().length}  nodes ${names.length}${only.length ? ': ' + names.join(', ') : names.length <= 4 ? ': ' + names.join(', ').slice(0, 70) : ''}`);
}
console.log('total triangles', Math.round(grand));
