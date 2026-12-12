// Paint out the two hands that are baked into Sam's trousers.
//
// Sam's body texture was baked from pictures of the character standing with his arms down, so a picture of each hand
// ended up printed on the trousers at the hip (and its outline pressed into the detail normal map). While his arms
// hung still it sat right behind the real hand; now that the arms swing with the walk it shows as a third hand stuck
// to his hip. This finds those two pictures (skin-coloured patches inside the part of the texture the trousers and the
// hoodie hem use; the real hands have their own part of the texture and are not touched), fills them with the cloth
// around them, flattens the same patch of the normal map, and writes the file back. Nothing else changes: the mesh,
// the face, the hair and every other texture are carried over as they are. Running it again finds nothing to do.
//
//   node tools/avatar/sam_hip_hands.mjs public/characters/sam.glb [out.glb]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';

const [inPath, outPath = inPath] = process.argv.slice(2);
if (!inPath) { console.error('usage: sam_hip_hands.mjs <sam.glb> [out.glb]'); process.exit(1); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inPath), root = doc.getRoot();
const joints = root.listSkins()[0].listJoints().map((j) => j.getName());
const prim = root.listMeshes().flatMap((m) => m.listPrimitives()).find((p) => p.getMaterial() && p.getMaterial().getName() === 'sam');
if (!prim) { console.error('no primitive with the material "sam" in', inPath); process.exit(1); }
const mat = prim.getMaterial(), baseTex = mat.getBaseColorTexture(), nrmTex = mat.getNormalTexture();

// where the trousers and the hoodie hem sit in the texture: every triangle that mostly follows a thigh, the hips or
// the lower spine, drawn into a mask the size of the texture
const uv = prim.getAttribute('TEXCOORD_0'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), idx = prim.getIndices().getArray();
const lead = (i) => { const j = J.getElement(i, []), w = W.getElement(i, []); return joints[j[w.indexOf(Math.max(...w))]]; };
const base = await sharp(Buffer.from(baseTex.getImage())).raw().toBuffer({ resolveWithObject: true });
const S = base.info.width, H = base.info.height, C = base.info.channels, px = base.data;
let polys = '';
for (let t = 0; t < idx.length; t += 3) {
  if (!/Thigh|Pelvis|Bip01 Spine$|Bip01 Spine1$/.test(lead(idx[t]))) continue;
  polys += `<polygon points="${[0, 1, 2].map((k) => { const u = uv.getElement(idx[t + k], []); return `${(u[0] * S).toFixed(1)},${(u[1] * H).toFixed(1)}`; }).join(' ')}"/>`;
}
const cloth = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${H}"><g fill="#fff" stroke="#fff" stroke-width="6">${polys}</g></svg>`))
  .extractChannel(0).raw().toBuffer();

// skin-coloured pixels there (warm: red well over blue), grouped into patches; a hand is a big patch
const skin = new Uint8Array(S * H);
for (let i = 0; i < S * H; i++) { const r = px[i * C], g = px[i * C + 1], b = px[i * C + 2]; skin[i] = cloth[i] > 127 && r > 62 && r - b > 20 && r >= g && g >= b ? 1 : 0; }
const label = new Int32Array(S * H), patches = [];
for (let i = 0; i < S * H; i++) {
  if (!skin[i] || label[i]) continue;
  const id = patches.length + 1, stack = [i], box = [S, H, 0, 0]; let n = 0; label[i] = id;
  while (stack.length) {
    const p = stack.pop(), x = p % S, y = (p - x) / S; n += 1;
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    for (const q of [p - 1, p + 1, p - S, p + S]) if (q >= 0 && q < S * H && skin[q] && !label[q] && Math.abs((q % S) - x) <= 1) { label[q] = id; stack.push(q); }
  }
  patches.push({ id, n, box });
}
const hands = patches.filter((p) => p.n > S * H * 0.0009);   // about 15,000 pixels of a 4096 texture
// a finger tip can fall just outside the cloth's triangles or be cut off from the palm by a seam: any skin-coloured
// pixel within a short reach of a hand belongs to it too
const reach = Math.round(S / 70);
for (const hnd of hands) {
  const [x0, y0, x1, y1] = hnd.box;
  for (let y = Math.max(0, y0 - reach); y <= Math.min(H - 1, y1 + reach); y++) for (let x = Math.max(0, x0 - reach); x <= Math.min(S - 1, x1 + reach); x++) {
    const i = y * S + x, r = px[i * C], g = px[i * C + 1], b = px[i * C + 2];
    if (label[i] !== hnd.id && r > 55 && r - b > 16 && r >= g && g >= b) { label[i] = hnd.id; hnd.n += 1; hnd.box = [Math.min(hnd.box[0], x), Math.min(hnd.box[1], y), Math.max(hnd.box[2], x), Math.max(hnd.box[3], y)]; }
  }
}

// fill a patch from its surroundings: every pixel of the patch, grown outward a little to take the colour fringe with
// it, is replaced by the average of its neighbours, over and over, until the cloth around it has flowed in
function fill(data, w, h, ch, mask, box, grain) {
  const [x0, y0, x1, y1] = box, bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const cur = new Float32Array(bw * bh * 3), m = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const s = ((y + y0) * w + x + x0); m[y * bw + x] = mask[s];
    for (let k = 0; k < 3; k++) cur[(y * bw + x) * 3 + k] = data[s * ch + k];
  }
  // start each masked pixel from the mean of the unmasked rim, then relax
  const mean = [0, 0, 0]; let cnt = 0;
  for (let i = 0; i < bw * bh; i++) if (!m[i]) { for (let k = 0; k < 3; k++) mean[k] += cur[i * 3 + k]; cnt += 1; }
  for (let i = 0; i < bw * bh; i++) if (m[i]) for (let k = 0; k < 3; k++) cur[i * 3 + k] = mean[k] / cnt;
  const nxt = new Float32Array(cur);
  for (let it = 0; it < 600; it++) {
    for (let y = 1; y < bh - 1; y++) for (let x = 1; x < bw - 1; x++) {
      const i = y * bw + x; if (!m[i]) continue;
      for (let k = 0; k < 3; k++) nxt[i * 3 + k] = (cur[(i - 1) * 3 + k] + cur[(i + 1) * 3 + k] + cur[(i - bw) * 3 + k] + cur[(i + bw) * 3 + k]) / 4;
    }
    cur.set(nxt);
  }
  let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = y * bw + x; if (!m[i]) continue;
    const s = ((y + y0) * w + x + x0), g = grain ? rnd() * grain : 0;
    for (let k = 0; k < 3; k++) data[s * ch + k] = Math.max(0, Math.min(255, Math.round(cur[i * 3 + k] + g)));
  }
}
function grown(maskSrc, w, h, id, box, by) {   // the patch, grown by `by` pixels, as a mask over the whole texture
  const out = new Uint8Array(w * h);
  const [x0, y0, x1, y1] = box;
  for (let y = Math.max(0, y0 - by); y <= Math.min(h - 1, y1 + by); y++) for (let x = Math.max(0, x0 - by); x <= Math.min(w - 1, x1 + by); x++) {
    let hit = 0;
    for (let dy = -by; dy <= by && !hit; dy += 2) for (let dx = -by; dx <= by; dx += 2) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || dx * dx + dy * dy > by * by) continue;
      if (maskSrc[yy * w + xx] === id) { hit = 1; break; }
    }
    out[y * w + x] = hit;
  }
  return out;
}

const nrm = nrmTex ? await sharp(Buffer.from(nrmTex.getImage())).raw().toBuffer({ resolveWithObject: true }) : null;
for (const hnd of hands) {
  const by = Math.round(S / 290), pad = by + 12;   // 14 pixels of a 4096 texture
  const m = grown(label, S, H, hnd.id, hnd.box, by);
  const box = [Math.max(0, hnd.box[0] - pad), Math.max(0, hnd.box[1] - pad), Math.min(S - 1, hnd.box[2] + pad), Math.min(H - 1, hnd.box[3] + pad)];
  fill(px, S, H, C, m, box, 3);
  if (nrm) {   // the same patch of the normal map, at its own size
    const ns = nrm.info.width / S, nw = nrm.info.width, nh = nrm.info.height, nm = new Uint8Array(nw * nh);
    for (let y = Math.floor(box[1] * ns); y <= Math.ceil(box[3] * ns) && y < nh; y++) for (let x = Math.floor(box[0] * ns); x <= Math.ceil(box[2] * ns) && x < nw; x++) {
      nm[y * nw + x] = m[Math.min(H - 1, Math.round(y / ns)) * S + Math.min(S - 1, Math.round(x / ns))];
    }
    fill(nrm.data, nw, nh, nrm.info.channels, nm, [Math.floor(box[0] * ns), Math.floor(box[1] * ns), Math.min(nw - 1, Math.ceil(box[2] * ns)), Math.min(nh - 1, Math.ceil(box[3] * ns))], 0);
  }
  console.log(`painted out a hand picture: ${hnd.n} pixels at u ${(hnd.box[0] / S).toFixed(3)} to ${(hnd.box[2] / S).toFixed(3)}, v ${(hnd.box[1] / H).toFixed(3)} to ${(hnd.box[3] / H).toFixed(3)}`);
}
// leftovers: a few small triangles of the trousers took their colour from a corner of the hand in the same baking, and
// show as flecks of skin on the hip. Any trouser triangle that is at least 15% skin-coloured has those pixels painted
// in the plain colour of the cloth (the average of the trousers' own pixels), with a little grain.
let flecks = 0;
{
  const isSkin = (i) => { const r = px[i * C], g = px[i * C + 1], b = px[i * C + 2]; return r > 62 && r - b > 20 && r >= g && g >= b; };
  const mean = [0, 0, 0]; let cnt = 0;
  for (let i = 0; i < S * H; i += 7) if (cloth[i] > 127 && !isSkin(i)) { mean[0] += px[i * C]; mean[1] += px[i * C + 1]; mean[2] += px[i * C + 2]; cnt += 1; }
  for (let k = 0; k < 3; k++) mean[k] /= cnt;
  let seed = 777; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  for (let t = 0; t < idx.length; t += 3) {
    if (!/Thigh|Pelvis/.test(lead(idx[t]))) continue;
    const U = [0, 1, 2].map((k) => { const u = uv.getElement(idx[t + k], []); return [u[0] * S, u[1] * H]; });
    const x0 = Math.max(0, Math.floor(Math.min(U[0][0], U[1][0], U[2][0])) - 3), x1 = Math.min(S - 1, Math.ceil(Math.max(U[0][0], U[1][0], U[2][0])) + 3);
    const y0 = Math.max(0, Math.floor(Math.min(U[0][1], U[1][1], U[2][1])) - 3), y1 = Math.min(H - 1, Math.ceil(Math.max(U[0][1], U[1][1], U[2][1])) + 3);
    const det = (U[1][1] - U[2][1]) * (U[0][0] - U[2][0]) + (U[2][0] - U[1][0]) * (U[0][1] - U[2][1]);
    if (Math.abs(det) < 1e-6) continue;
    const inside = [];   // pixels of the triangle, with a margin of about three pixels
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const a = ((U[1][1] - U[2][1]) * (x - U[2][0]) + (U[2][0] - U[1][0]) * (y - U[2][1])) / det, b = ((U[2][1] - U[0][1]) * (x - U[2][0]) + (U[0][0] - U[2][0]) * (y - U[2][1])) / det;
      const m = 3 / Math.sqrt(Math.abs(det));
      if (a >= -m && b >= -m && 1 - a - b >= -m) inside.push(y * S + x);
    }
    const skinned = inside.filter(isSkin);
    if (inside.length < 12 || skinned.length < inside.length * 0.15) continue;
    for (const i of inside) {   // the skin pixels and the fringe next to them
      let near = isSkin(i);
      if (!near) for (const q of [i - 2, i + 2, i - 2 * S, i + 2 * S]) if (q >= 0 && q < S * H && isSkin(q)) { near = true; break; }
      if (!near) continue;
      const g = rnd() * 3;
      for (let k = 0; k < 3; k++) px[i * C + k] = Math.max(0, Math.min(255, Math.round(mean[k] + g)));
    }
    flecks += 1;
  }
  if (flecks) console.log(`painted ${flecks} small skin-coloured triangles of the trousers in the cloth colour (${mean.map((v) => Math.round(v)).join(', ')})`);
}
if (!hands.length && !flecks) { console.log('no hand pictures on the trousers: nothing to do, file left as it is'); process.exit(0); }

const jpeg = (raw, info) => sharp(raw, { raw: { width: info.width, height: info.height, channels: info.channels } }).jpeg({ quality: 90, chromaSubsampling: '4:2:0', mozjpeg: true }).toBuffer();
baseTex.setImage(new Uint8Array(await jpeg(px, base.info))).setMimeType('image/jpeg');
if (nrm) nrmTex.setImage(new Uint8Array(await jpeg(nrm.data, nrm.info))).setMimeType('image/jpeg');
await io.write(outPath, doc);
console.log('wrote', outPath);
