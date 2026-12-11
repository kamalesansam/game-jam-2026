import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// A wet floor: a true mirror of the room, shown only where the baked roughness says there is a puddle,
// and stronger at glancing angles. It is drawn over the baked floor and only ever adds light.
export function wetFloor(floorMesh, { size = [10, 8], resolution = 768, strength = 0.9 } = {}) {
  const rough = floorMesh.userData.roughnessMap || floorMesh.material.roughnessMap;
  // the baked maps use the mesh's second UV set; find the straight-line map from world (x, z) to that UV
  const pos = floorMesh.geometry.attributes.position;
  const uv = floorMesh.geometry.attributes[rough.channel ? `uv${rough.channel}` : 'uv'];
  const P = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(floorMesh.matrixWorld));
  const U = [0, 1, 2].map((i) => new THREE.Vector2().fromBufferAttribute(uv, i));
  // solve [x z 1] * M = [u v] from three corners
  const A = new THREE.Matrix3().set(P[0].x, P[0].z, 1, P[1].x, P[1].z, 1, P[2].x, P[2].z, 1).invert();
  const col = (k) => new THREE.Vector3(U[0].getComponent(k), U[1].getComponent(k), U[2].getComponent(k)).applyMatrix3(A);
  const mu = col(0), mv = col(1);

  const shader = {
    name: 'WetFloor',
    uniforms: {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      tRough: { value: rough }, uMu: { value: mu }, uMv: { value: mv }, uStrength: { value: strength }, uCam: { value: new THREE.Vector3() },
    },
    vertexShader: `
      uniform mat4 textureMatrix; varying vec4 vUvR; varying vec3 vWorld;
      void main(){
        vUvR = textureMatrix * vec4(position, 1.0);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform sampler2D tRough; uniform vec3 uMu; uniform vec3 uMv; uniform float uStrength; uniform vec3 uCam;
      varying vec4 vUvR; varying vec3 vWorld;
      void main(){
        vec3 h = vec3(vWorld.x, vWorld.z, 1.0);
        vec2 buv = vec2(dot(h, uMu), dot(h, uMv));
        float r = texture2D(tRough, buv).g;
        float wet = smoothstep(0.45, 0.05, r);                     // puddles are the smooth parts
        vec3 v = normalize(uCam - vWorld);
        float fres = 0.06 + 0.94 * pow(1.0 - clamp(v.y, 0.0, 1.0), 4.0);
        vec3 refl = texture2DProj(tDiffuse, vUvR).rgb;
        float k = uStrength * mix(0.12, 1.0, wet) * fres;
        gl_FragColor = vec4(refl * k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const geo = new THREE.PlaneGeometry(size[0], size[1]);
  const mirror = new Reflector(geo, { textureWidth: resolution, textureHeight: Math.round(resolution * 0.6), shader, clipBias: 0.003 });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = 0.004;
  mirror.material.transparent = true;
  mirror.material.blending = THREE.AdditiveBlending;
  mirror.material.depthWrite = false;
  mirror.renderOrder = 2;
  mirror.userData.tick = (camera) => { mirror.material.uniforms.uCam.value.copy(camera.position); };
  return mirror;
}
