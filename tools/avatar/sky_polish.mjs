// Sky's polish, after the HAIRLINE build: her face gets its own 4x texture (smooth upscale, edge-aware skin
// smoothing), the painted hair loses its grey-white smears and warms toward red-brown, and the strands become deep
// red-brown with about one in four a copper highlight.
import { readFileSync as rf, writeFileSync as wf } from 'fs';
import { execFileSync } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
export function skyPolish(d, tmp) {
  const fs = { readFileSync: rf, writeFileSync: wf };
  const body = d.getRoot().listMaterials().find((m) => m.getName() === 'tanu');
  const [X0, Y0, X1, Y1] = [3170, 150, 3510, 500]; const S = 4096;
  fs.writeFileSync(join(tmp, 'atlas.jpg'), body.getBaseColorTexture().getImage());
  console.log(execFileSync('python3', ['-I', join(here, 'face_up.py'), join(tmp, 'atlas.jpg'), join(tmp, 'face_up.jpg'), X0, Y0, X1, Y1, 4].map(String)).toString().trim());
  // hair cap triangles: ride the head, sit above the jaw, outside the face island
  { const tri = []; const uvv = [], v = [], j = [], w = [];
    for (const p of body.listParents().filter((x) => x.propertyType === 'Primitive')) {
      const node = d.getRoot().listNodes().find((n) => n.getMesh()?.listPrimitives().includes(p)); const js = node.getSkin().listJoints();
      const HN = new Set(js.map((q, k) => /Head/.test(q.getName()) ? k : -1).filter((k) => k >= 0));
      const P = p.getAttribute('POSITION'), UV = p.getAttribute('TEXCOORD_0'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'); const idx = p.getIndices().getArray();
      const ok = (i) => { UV.getElement(i, uvv); const x = uvv[0] * S, y = uvv[1] * S; if (x > X0 && x < X1 && y > Y0 && y < Y1) return false; J.getElement(i, j); W.getElement(i, w); let s = 0; for (let k = 0; k < 4; k++) if (HN.has(j[k])) s += w[k]; P.getElement(i, v); return s > 0.5 && v[1] > 1.45; };
      // islands that carry head-weighted hair (and the long back piece that hangs from it): index-connected pieces
      const par = new Map(); const f = (x) => { let r = x; while (par.has(r) && par.get(r) !== r) r = par.get(r); par.set(x, r); return r; };
      for (let t = 0; t < idx.length; t += 3) { for (let q = 0; q < 3; q++) if (!par.has(idx[t + q])) par.set(idx[t + q], idx[t + q]); par.set(f(idx[t + 1]), f(idx[t])); par.set(f(idx[t + 2]), f(idx[t])); }
      const isl = new Map(); for (let t = 0; t < idx.length; t += 3) { const r = f(idx[t]); const c = isl.get(r) || { n: 0, h: 0, ymax: -9, ymin: 9 }; for (let q = 0; q < 3; q++) { c.n++; if (ok(idx[t + q])) c.h++; P.getElement(idx[t + q], v); c.ymax = Math.max(c.ymax, v[1]); c.ymin = Math.min(c.ymin, v[1]); } isl.set(r, c); }
      const hairIsl = (c) => c.h / c.n > +(0.3) || (c.h > 0 && c.ymin < 1.2 && c.ymax > 1.45);
      for (let t = 0; t < idx.length; t += 3) { UV.getElement(idx[t], uvv); const x = uvv[0] * S, y = uvv[1] * S; if (x > X0 && x < X1 && y > Y0 && y < Y1) continue; if (hairIsl(isl.get(f(idx[t])))) for (let q = 0; q < 3; q++) { UV.getElement(idx[t + q], uvv); tri.push(uvv[0], uvv[1]); } }
    }
    fs.writeFileSync(join(tmp, 'shell_uv.json'), JSON.stringify(tri));
    console.log(execFileSync('python3', ['-I', join(here, 'hair_shell.py'), join(tmp, 'atlas.jpg'), join(tmp, 'shell_uv.json'), join(tmp, 'atlas_shell.jpg')]).toString().trim());
    body.getBaseColorTexture().setImage(fs.readFileSync(join(tmp, 'atlas_shell.jpg')));
  }
  const face = body.clone().setName('tanu_face');
  const ftex = d.createTexture('tanu_face').setImage(fs.readFileSync(join(tmp, 'face_up.jpg'))).setMimeType('image/jpeg');
  face.setBaseColorTexture(ftex);
  for (const p of body.listParents().filter((x) => x.propertyType === 'Primitive')) {
    const UV = p.getAttribute('TEXCOORD_0'); const idx = p.getIndices().getArray(); const uv = []; const inBox = (i) => { UV.getElement(i, uv); const x = uv[0] * S, y = uv[1] * S; return x > X0 && x < X1 && y > Y0 && y < Y1; };
    const a = [], b = []; for (let t = 0; t < idx.length; t += 3) (inBox(idx[t]) && inBox(idx[t + 1]) && inBox(idx[t + 2]) ? b : a).push(idx[t], idx[t + 1], idx[t + 2]);
    console.log('face tris', b.length / 3);
    const fp = p.clone(); fp.setMaterial(face);
    const NUV = UV.clone(); const arr = NUV.getArray(); for (let i = 0; i < arr.length; i += 2) { arr[i] = (arr[i] * S - X0) / (X1 - X0); arr[i + 1] = (arr[i + 1] * S - Y0) / (Y1 - Y0); } NUV.setArray(arr); fp.setAttribute('TEXCOORD_0', NUV);
    fp.setIndices(p.getIndices().clone().setArray(new Uint32Array(b))); p.getIndices().setArray(new Uint32Array(a));
    for (const m of p.listParents().filter((x) => x.propertyType === 'Mesh')) m.addPrimitive(fp);
  }
  // hair: deep red-brown strands, about one in five a copper highlight
  let n = 0; for (const m of d.getRoot().listMaterials()) if (/^tanu_hair_/.test(m.getName())) { m.setBaseColorFactor(n % 4 === 3 ? [0.16, 0.035, 0.015, 1] : [0.05, 0.012, 0.008, 1]); n++; }
  console.log('hair mats', n);}
