// Where a character's face bones sit at rest, in metres, read from the skin's bind data in public/characters/<id>.glb.
// The numbers behind the corrections in src/engine/face.js (FIX): compare them with a front render on the bench
// (face-lab.html?c=<id>&view=front&at=eyes&marks&grid) to see how far a face's features sit off its bones.
//   node tools/glb/face_bones.mjs joel claire kid
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) { const doc = await io.read('public/characters/'+f+'.glb');
  const skin = doc.getRoot().listSkins()[0]; const names=skin.listJoints().map(j=>j.getName()); const m=skin.getInverseBindMatrices().getArray();
  const o={}; for (const [i,nm] of names.entries()) if(/LEye$|REye$|MUpperLip|MBottomLip|LMouthCorner|MJaw/.test(nm)) o[nm.replace('Bip01 ','')]=new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(Array.from(m.slice(i*16,i*16+16))).invert()).toArray().map(x=>+x.toFixed(3));
  console.log(f, JSON.stringify(o)); }
