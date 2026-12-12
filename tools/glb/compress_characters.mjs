// Shrinks a character GLB's textures at the SAME resolution (owner's rule: characters keep source texture size).
// Colour maps: WebP q92 (smart chroma). Normal maps: JPEG q92 with full 4:4:4 colour: lossy WebP always halves chroma,
// which smears normals. A texture is only replaced when the new one is smaller. Start from the uncompressed source GLB;
// rerunning on an already compressed file only loses detail. Then refresh sizes: node tools/glb/compress_characters.mjs --sizes
// Usage: node tools/glb/compress_characters.mjs <in.glb> <out.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import sharp from 'sharp';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
if (process.argv[2] === '--sizes') {
  const fs = await import('node:fs'), p = 'public/characters/characters.json', d = JSON.parse(fs.readFileSync(p));
  for (const v of Object.values(d)) v.bytes = fs.statSync('public/characters/' + v.file).size;
  fs.writeFileSync(p, JSON.stringify(d, null, 2) + '\n'); process.exit(0);
}
const [src, out, nq = '92'] = process.argv.slice(2);
const doc = await io.read(src);
const normals = new Set(); for (const m of doc.getRoot().listMaterials()) { const t = m.getNormalTexture(); if (t) normals.add(t); }
let webp = false;
for (const t of doc.getRoot().listTextures()) {
  const img = Buffer.from(t.getImage());
  if (normals.has(t)) { const j = await sharp(img).jpeg({ quality: +nq, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer(); if (j.length < img.length) t.setImage(j).setMimeType('image/jpeg'); }
  else if (t.getMimeType() !== 'image/webp') { const w = await sharp(img).webp({ quality: 92, smartSubsample: true, effort: 6 }).toBuffer(); if (w.length < img.length) { t.setImage(w).setMimeType('image/webp'); webp = true; } }
  else webp = true;
}
if (webp) doc.createExtension(EXTTextureWebP).setRequired(true);
await io.write(out, doc);
