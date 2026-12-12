// Tanu (Rocketbox Female_Adult_08, as built by tools/blender/export_character.py at source texture size) with red
// highlights in her hair (baddie.py), then 1024 textures and alpha-tested hair. Her face and skin stay as the model's
// own. The brown 'baddie' make-up with a warmer skin tone is only painted when TANU_MAKEUP=1 (the team had it removed).
//   IN=<exported f08.glb> OUT=public/characters/tanu.glb node tools/avatar/tanu_baddie.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'child_process';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const d = await io.read(process.env.IN);
const tex = (n) => d.getRoot().listMaterials().find((m) => m.getName().endsWith(n)).getBaseColorTexture();
const T = { head: tex('_head'), body: tex('_body'), hair: tex('_opacity') };
const ext = (t) => t.getMimeType() === 'image/png' ? 'png' : 'jpg';
for (const k in T) fs.writeFileSync(`/tmp/bd_${k}.${ext(T[k])}`, T[k].getImage());
execFileSync('python3', ['-I', 'tools/avatar/baddie.py', `/tmp/bd_head.${ext(T.head)}`, `/tmp/bd_body.${ext(T.body)}`, `/tmp/bd_hair.${ext(T.hair)}`, '/tmp/bd_oh.jpg', '/tmp/bd_ob.jpg', '/tmp/bd_ohr.png', ...(process.env.TONE || '150,100,76').split(',')], { stdio: 'inherit' });
T.head.setImage(fs.readFileSync('/tmp/bd_oh.jpg')).setMimeType('image/jpeg');
T.body.setImage(fs.readFileSync('/tmp/bd_ob.jpg')).setMimeType('image/jpeg');
T.hair.setImage(fs.readFileSync('/tmp/bd_ohr.png')).setMimeType('image/png');
await io.write('/tmp/bd_full.glb', d);
const env = { ...process.env, IN: '/tmp/bd_full.glb', OUT: process.env.OUT };
execFileSync('node', ['tools/avatar/shrink_textures.mjs'], { env, stdio: 'inherit' });
execFileSync('node', ['tools/avatar/rocketbox_hair_mask.mjs'], { env: { ...env, IN: process.env.OUT }, stdio: 'inherit' });
