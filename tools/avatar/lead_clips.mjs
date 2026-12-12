// Put freshly exported clips onto a lead's model without touching its meshes, materials or textures.
//
// tools/blender/export_character.py exports a Rocketbox avatar with clips that keep the body's own motion from the
// capture (rise and fall of the hips, their turn and tilt, the lean of the whole body). Sam and Tanu stand on the
// same Bip01 skeletons as those avatars, so their clips are replaced bone by bone, by name:
//   - every bone gets the clip's rotation
//   - the hips (Bip01 Pelvis) also get the clip's position: the bounce, the sway and the crouch
//   - the true stride of each travelling clip (metres a cycle) is written into the scene's extras as `stride`,
//     scaled to this model; the game reads it as userData.stride (src/engine/actor.js)
//
//   node tools/avatar/lead_clips.mjs <export.glb> <lead.glb> [out.glb] [name=clipInExport ...]
//
// With no name=clip pairs, every clip of the export replaces (or adds) the clip of the same name. Clips of the lead
// that the export does not have are kept as they are.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const [fromPath, toPath, ...rest] = process.argv.slice(2);
if (!fromPath || !toPath) { console.error('usage: lead_clips.mjs <export.glb> <lead.glb> [out.glb] [name=clip ...]'); process.exit(1); }
const outPath = rest.find((a) => !a.includes('=')) || toPath;
const pairs = rest.filter((a) => a.includes('=')).map((a) => a.split('='));

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const src = await io.read(fromPath), dst = await io.read(toPath);
const sRoot = src.getRoot(), dRoot = dst.getRoot();
const dNodes = new Map(dRoot.listNodes().map((n) => [n.getName(), n]));
const buffer = dRoot.listBuffers()[0];
const want = pairs.length ? pairs : sRoot.listAnimations().map((a) => [a.getName(), a.getName()]);

// the two rigs can differ in overall size (the armature node's scale): strides are metres, so they scale with it
const rigScale = (root) => {
  const pelvis = root.listNodes().find((n) => n.getName() === 'Bip01 Pelvis');
  let s = 1;
  for (let p = pelvis && pelvis.getParentNode(); p; p = p.getParentNode()) s *= p.getScale()[1];
  return s;
};
const size = rigScale(dRoot) / rigScale(sRoot);

let report = [];
for (const [name, from] of want) {
  const a = sRoot.listAnimations().find((x) => x.getName() === from);
  if (!a) { console.error(`no clip "${from}" in ${fromPath}`); process.exit(1); }
  const old = dRoot.listAnimations().find((x) => x.getName() === name);
  if (old) { for (const c of old.listChannels()) c.dispose(); for (const s of old.listSamplers()) { const i = s.getInput(), o = s.getOutput(); s.dispose(); if (i && !i.listParents().some((p) => p !== dRoot)) i.dispose(); if (o && !o.listParents().some((p) => p !== dRoot)) o.dispose(); } old.dispose(); }
  const anim = dst.createAnimation(name);
  const inputs = new Map();   // one shared time accessor per distinct key count
  let n = 0, skipped = 0, seconds = 0;
  for (const ch of a.listChannels()) {
    const bone = ch.getTargetNode().getName(), path = ch.getTargetPath();
    const node = dNodes.get(bone);
    if (!node) { skipped += 1; continue; }
    if (path !== 'rotation' && !(path === 'translation' && bone === 'Bip01 Pelvis')) continue;
    const s = ch.getSampler(), times = s.getInput().getArray(), values = s.getOutput().getArray();
    seconds = Math.max(seconds, times[times.length - 1]);
    const key = times.length + ':' + times[0] + ':' + times[times.length - 1];
    if (!inputs.has(key)) inputs.set(key, dst.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer));
    const output = dst.createAccessor().setType(path === 'rotation' ? 'VEC4' : 'VEC3').setArray(new Float32Array(values)).setBuffer(buffer);
    const sampler = dst.createAnimationSampler().setInput(inputs.get(key)).setOutput(output).setInterpolation(s.getInterpolation());
    anim.addSampler(sampler);
    anim.addChannel(dst.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    n += 1;
  }
  report.push(`${name} <- ${from}: ${n} tracks, ${seconds.toFixed(3)} s${skipped ? `, ${skipped} tracks for bones this model lacks` : ''}`);
}

// keep the clips in a steady order: idle, walk, jog, reach, then the rest
// (gltf-transform writes animations in the order they were made; the game finds them by name, so order is cosmetic)

// strides: from the export's scene extras, for the clips just carried over, scaled to this rig
const sExtras = sRoot.listScenes()[0].getExtras() || {}, dScene = dRoot.listScenes()[0];
const stride = { ...((dScene.getExtras() || {}).stride || {}) };
for (const [name, from] of want) {
  if (sExtras.stride && sExtras.stride[from] > 0) stride[name] = +(sExtras.stride[from] * size).toFixed(4); else delete stride[name];
}
dScene.setExtras({ ...(dScene.getExtras() || {}), stride });

await io.write(outPath, dst);
console.log(report.join('\n'));
console.log(`rig size against the export: ${size.toFixed(4)}; stride (m a cycle): ${JSON.stringify(stride)}`);
console.log('wrote', outPath);
