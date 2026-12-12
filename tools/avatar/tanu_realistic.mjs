// Tanu, realistic: the Fab "Modern Female: Cat Girl" Tanu (the game's third-pass Tanu, already on the stand-in
// skeleton with Hair bones and the idle/walk/jog/reach clips) with warm brown skin. Her hair is already dark with red
// ends; the iris is turned brown.
//
//   git show 2342b0a:public/characters/tanu.glb > assets-src/catgirl/tanu_catgirl.glb   (gitignored source)
//   node tools/avatar/tanu_realistic.mjs  ->  public/characters/tanu.glb
// Needs python3 with opencv-python-headless and numpy.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync, writeFileSync, mkdtempSync } from 'fs';
import { execFileSync } from 'child_process';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..');
const tmp = mkdtempSync(join(tmpdir(), 'tanu-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(join(root, 'assets-src', 'catgirl', 'tanu_catgirl.glb'));
const TONE = ['112', '72', '50'];   // average skin colour, sRGB
const done = new Set();
const run = (script, ...args) => execFileSync('python3', ['-I', join(here, script), ...args]).toString().trim();
for (const m of d.getRoot().listMaterials()) {
  const t = m.getBaseColorTexture(); if (!t || done.has(t)) continue;
  const inp = join(tmp, 'in.png'), out = join(tmp, 'out.png');
  if (/^Std_Skin_/.test(m.getName())) { done.add(t); writeFileSync(inp, t.getImage()); console.log(m.getName(), run('skin_tone.py', inp, out, ...TONE)); }
  else if (/^Std_(Eye|Cornea)_[LR]$/.test(m.getName())) { done.add(t); writeFileSync(inp, t.getImage()); console.log(m.getName(), run('eye_brown.py', inp, out)); }
  else continue;
  t.setImage(readFileSync(out)).setMimeType('image/png');
}
await io.write(join(root, 'public', 'characters', 'tanu.glb'), d);
console.log('wrote public/characters/tanu.glb');
