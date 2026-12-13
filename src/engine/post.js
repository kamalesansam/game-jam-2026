import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LensPass, makeFilm } from './lens.js';

// The grade, applied before tone mapping: a film-style toe that lets shadows fall to black, a little cool in what is
// left of them, a vignette and fine grain.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.55 }, uGrain: { value: 0.035 }, uBlack: { value: 0.0 }, uCool: { value: 1.0 }, uSat: { value: 1.0 },
    uDanger: { value: 0 }, uAberr: { value: 0 }, uFlash: { value: 0 }, uBlur: { value: 0 }, uGrit: { value: 0 } },   // the game feel's (src/engine/juice.js): all zero at rest
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform float uBlack; uniform float uCool; uniform float uSat; uniform float uDanger; uniform float uAberr; uniform float uFlash; uniform float uBlur; uniform float uGrit; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      // a heavy hit, or time running slow: the picture streaks out from its middle (the middle, where you look, stays sharp)
      if (uBlur > 0.0) {
        float n = hash(vUv * 713.0 + uTime), reach = uBlur * 0.16 * (0.25 + 3.0 * dot(d, d));
        vec3 acc = c.rgb;
        for (int i = 1; i < 8; i++) acc += texture2D(tDiffuse, vUv - d * reach * (float(i) + n) / 8.0).rgb;
        c.rgb = acc / 8.0;
      }
      // a knock: for a few frames the lens splits its colours a little, more toward the corners
      if (uAberr > 0.0) { vec2 o = d * dot(d, d) * 4.0 * uAberr; c.r = texture2D(tDiffuse, vUv + o).r; c.b = texture2D(tDiffuse, vUv - o).b; }
      c.rgb *= max(0.0, 1.0 + uFlash);   // a spark lights the room (above 0), or the lights dip (below)
      float v = smoothstep(0.85, 0.2, length(d * vec2(1.0, 1.15)));
      c.rgb *= mix(1.0 - uVignette, 1.0, v);
      // danger: the edges of the picture close in (the middle, where you are looking, keeps its light)
      c.rgb *= mix(1.0 - 0.45 * uDanger, 1.0, smoothstep(0.84, 0.34, length(d * vec2(1.0, 1.15))));
      // toe: everything under uBlack goes to black, and the rest keeps its top end
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      float k = l > 0.0 ? max(l - uBlack, 0.0) / (l * (1.0 - min(uBlack, 0.9) * 0.5)) : 0.0;
      c.rgb *= mix(1.0, k, step(0.00001, uBlack));
      l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat * (1.0 - 0.3 * uDanger));
      c.rgb += vec3(0.004, 0.007, 0.014) * uCool;
      c.rgb += (hash(vUv * 900.0 + uTime) - 0.5) * uGrain * (1.0 + 5.0 * uGrit) * (0.25 + c.g);   // (a hit kicks the grain up for a moment)
      gl_FragColor = c;
    }`,
};

// One bloom for every level: a thin, realistic halo on lamps and sparks, never a haze over the room (owner, 12 Dec:
// "why is there so much bloom every single time"). Only light far above white (threshold 2) blooms, and only the
// tightest blur levels (radius 0.15) carry it. Rooms do not set their own bloom any more.
export const BLOOM = { strength: 0.1, radius: 0.15, threshold: 2.0 };

// The chain: the scene, the film camera (premonitions only), bloom, the grade, then tone mapping.
// post.film runs the film camera (src/engine/lens.js) for the length of a film; outside one its pass is switched off and
// every frame is exactly the play picture. The scene's depth is kept in the render targets for that camera's focus.
export function makePost(renderer, scene, camera, look = {}) {
  const size = renderer.getSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(size.x, size.y) }); // 4x edge smoothing (Sam, 2026-12-12)
  const composer = new EffectComposer(renderer, target);
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y);   // its own: a clone would share the first's
  composer.addPass(new RenderPass(scene, camera));
  const lens = new LensPass(camera);
  composer.addPass(lens);
  const film = makeFilm(lens);
  let last = null;
  const bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  for (const [k, u] of [['vignette', 'uVignette'], ['grain', 'uGrain'], ['black', 'uBlack'], ['cool', 'uCool'], ['saturation', 'uSat']]) if (look[k] !== undefined) grade.uniforms[u].value = look[k];
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer, bloom, grade, lens, film,
    setSize(w, h, dpr) { composer.setPixelRatio(dpr); composer.setSize(w, h); },
    // dt, if given, is the frame time the camera moved by; otherwise it is the time since the last call
    render(t, dt) {
      lens.dt = typeof dt === 'number' ? dt : typeof t === 'number' && typeof last === 'number' ? t - last : 0; last = t;
      grade.uniforms.uTime.value = t % 10; composer.render();
    },
    // compile the film camera now (behind a loading screen), so the first film does not stall on its opening shot
    warm() { lens.warm(renderer, composer.writeBuffer, composer.readBuffer); },
  };
}
