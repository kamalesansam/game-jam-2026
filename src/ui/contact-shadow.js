// A soft shadow on the floor under one person, drawn from below every frame, so it follows the pose: dark and tight
// where a sole meets the floor, fading out with height and with distance (the way a real figure darkens the floor
// round its feet under soft overhead light). Two of them make the lobby's ground: a tight contact shadow at the feet
// and a wide, faint one from the whole body (the lamp row overhead is broad, so the figure blocks some of it).
//
// Method (as in three.js's contact shadows): an orthographic camera at floor level looks straight up through the
// person, draws only them (layer LAYER), each pixel black with the alpha of how near the floor that part is; the
// picture is blurred twice and laid on the floor as a transparent black plane.
import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

export const LAYER = 3;

export function makeContactShadow(renderer, { size = 1.6, height = 0.3, res = 256, blur = 2, darkness = 1, opacity = 0.8, y = 0.002 } = {}) {
  const group = new THREE.Group();
  const rt = (n) => { const r = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType }); r.texture.generateMipmaps = false; return r; };
  const target = rt(res), spare = rt(res);
  const geo = new THREE.PlaneGeometry(size, size).rotateX(Math.PI / 2);
  // the plane shows only the shadow's alpha: black, never lit, drawn after the glass floor
    const plane = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { shadowMap: { value: target.texture }, opacity: { value: opacity } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'uniform sampler2D shadowMap;\nuniform float opacity;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, texture2D( shadowMap, vUv ).a * opacity ); }',
    transparent: true, depthWrite: false,
  }));
  plane.scale.y = -1;            // the camera looks up, so the picture is mirrored
  plane.renderOrder = 3;         // after the glass (2)
  plane.position.y = y;
  plane.frustumCulled = false;
  group.add(plane);

  const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, height);
  cam.rotation.x = Math.PI / 2;  // straight up
  cam.layers.set(LAYER);
  group.add(cam);

  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (s) => {
    s.uniforms.darkness = { value: darkness };
    s.fragmentShader = 'uniform float darkness;\n' + s.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.6 ) * darkness );');   // falls off faster than linear with height
  };
  depth.depthTest = false; depth.depthWrite = false; depth.side = THREE.DoubleSide;

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const hBlur = new THREE.ShaderMaterial({ ...HorizontalBlurShader, uniforms: THREE.UniformsUtils.clone(HorizontalBlurShader.uniforms), depthTest: false });
  const vBlur = new THREE.ShaderMaterial({ ...VerticalBlurShader, uniforms: THREE.UniformsUtils.clone(VerticalBlurShader.uniforms), depthTest: false });
  quad.position.z = -0.5;
  const pass = (mat, from, to, amount) => {
    mat.uniforms.tDiffuse.value = from.texture;
    mat.uniforms[mat === hBlur ? 'h' : 'v'].value = amount / res;
    quad.material = mat;
    renderer.setRenderTarget(to);
    renderer.render(quad, quadCam);
  };
  const clear = new THREE.Color();

  return {
    group,
    // draws the shadow of everything on LAYER in the scene; call before the frame is drawn
    update(scene) {
      const was = { bg: scene.background, fog: scene.fog, over: scene.overrideMaterial, target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), tm: renderer.toneMapping };
      renderer.getClearColor(clear);
      scene.background = null; scene.fog = null; scene.overrideMaterial = depth;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target); renderer.clear();
      cam.updateMatrixWorld();
      renderer.render(scene, cam);
      scene.overrideMaterial = was.over;
      pass(hBlur, target, spare, blur); pass(vBlur, spare, target, blur);
      pass(hBlur, target, spare, blur * 0.4); pass(vBlur, spare, target, blur * 0.4);
      scene.background = was.bg; scene.fog = was.fog;
      renderer.toneMapping = was.tm;
      renderer.setClearColor(clear, was.alpha);
      renderer.setRenderTarget(was.target);
    },
  };
}
