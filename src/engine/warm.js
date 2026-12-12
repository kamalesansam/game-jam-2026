import * as THREE from 'three';

// Sends what a scene draws to the GPU now, behind the loading screen, instead of on the frame each thing first comes
// into view: every texture, and the shader programs of every material in the lights, fog and environment the scene has
// now, for the colour pass and the shadow pass. Measured in the kitchen before this: the film opened on a 0.2 s freeze
// (Grace's textures and shaders) and the level started on a 0.95 s one (Sam's and Tanu's).
// What is hidden now (the people, before the level shows them) is drawn too, once, into a small target that is never
// shown, and hidden again after. Hidden lights stay off, so the shaders built are the ones the scene will use. The
// shadow maps are drawn again on the next frame, so nothing that was shown here leaves a shadow behind.
// The shaders build in parallel where the browser can (KHR_parallel_shader_compile), so the loading screen keeps moving.
export async function warmScene(renderer, scene, camera) {
  const shown = new Map(), culled = [];
  const lit = new Set();
  scene.traverseVisible((o) => { if (o.isLight) lit.add(o); });
  scene.traverse((o) => {
    if (!o.visible && !o.isLight) { shown.set(o, false); o.visible = true; }
    if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  scene.traverse((o) => { if (o.isLight && o.visible && !lit.has(o)) { shown.set(o, true); o.visible = false; } });
  // the level draws its colour pass into a render target (src/engine/post.js), and a target picks the shaders' output
  // (linear, no tone mapping), so the shaders are built for one here too
  // the same kind of target the post chain draws the scene into (post.js): the GPU builds a pipeline per kind of target,
  // so drawing into any other kind would leave that work for the first real frame
  const target = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(64, 64) });
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try {
    await renderer.compileAsync(scene, camera);
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(before);
    target.dispose();   // its depth texture goes with it
    for (const [o, v] of shown) o.visible = v;
    for (const o of culled) o.frustumCulled = true;
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
  }
}
