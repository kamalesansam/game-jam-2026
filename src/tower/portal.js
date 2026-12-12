import * as THREE from 'three';

// A doorway between two places that are separate scenes: the lift car and the floor it stands at. The place on the
// far side is drawn first, into a picture of its own, from where the camera would be if the two places were one
// (the camera moved by `shift`). A sheet in the doorway then shows that picture, pixel for pixel, so the far side
// lines up with the near side from any angle, the way a real opening does.
//
// A floor's lift doors are part of its baked walls and cannot slide. So when the camera stands behind them (in the
// car, looking out), everything south of `clipZ` is cut away: the near plane of the far camera is tilted to lie in
// the doorway (Eric Lengyel's oblique near plane, as three.js's Reflector does it), which needs no change to any
// material.
export function makePortal(renderer, sizeOf) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const eye = new THREE.PerspectiveCamera();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), south = new THREE.Vector3(0, 0, -1);
  const material = new THREE.ShaderMaterial({
    name: 'Doorway',
    uniforms: { tView: { value: target.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uGain: { value: 1 } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tView; uniform vec2 uRes; uniform float uGain; void main(){ gl_FragColor = vec4(texture2D(tView, gl_FragCoord.xy / uRes).rgb * uGain, 1.0); }',
  });
  return {
    material,
    // a sheet for a doorway w wide and h high; it faces +z until it is turned
    sheet(w, h) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.visible = false; m.frustumCulled = false; return m; },
    // draw `scene` as `camera` would see it from `shift` away. gain: how much brighter the far side's exposure is than
    // the near side's. clipZ: cut away everything south of this z of the far scene (null: nothing is in the way).
    // before(eye): called with the far camera in place, for anything in the far scene that follows the camera.
    render(camera, scene, shift, gain = 1, clipZ = null, before = null) {
      const [w, h] = sizeOf();
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      material.uniforms.uRes.value.set(w, h);
      material.uniforms.uGain.value = gain;
      eye.position.copy(camera.position).add(shift);
      eye.quaternion.copy(camera.quaternion);
      eye.updateMatrixWorld(true);
      eye.projectionMatrix.copy(camera.projectionMatrix);
      eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      if (clipZ !== null) {
        plane.set(south, clipZ).applyMatrix4(eye.matrixWorldInverse);
        clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        const p = eye.projectionMatrix.elements;
        q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
        clip.multiplyScalar(2 / clip.dot(q));
        p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
      }
      if (before) before(eye);
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, eye);
      renderer.setRenderTarget(was);
      return eye;
    },
  };
}
