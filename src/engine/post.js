import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { LensPass, makeFilm } from './lens.js';

// The end of a vision (src/cinema/cinema.js, a shot with warp): the last frame of the vision is held, spun like a
// whirlpool and pulled back into the seer's eye, with a wind of streaks toward the eye, while the live camera flies out
// of that eye. Off (and free) whenever no warp shot plays.
const WARP_FRAG = /* glsl */`
  uniform sampler2D tDiffuse; uniform sampler2D tVision; uniform float uK; uniform vec2 uC; uniform float uAspect; uniform float uSpin;
  varying vec2 vUv;
  vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
  vec2 toUv(vec2 p) { return uC + vec2(p.x / uAspect, p.y); }
  void main() {
    float k = uK;
    float e = k * k * (3.0 - 2.0 * k);
    vec2 p = (vUv - uC) * vec2(uAspect, 1.0);
    float r = length(p);
    // the vision shrinks into the eye: its disc goes from beyond the corners to nothing
    float R = mix(2.2, 0.0, pow(e, 0.55));
    float wind = sin(3.14159 * min(1.0, k * 1.15)) * uSpin;
    // inside the disc: the held vision, scaled down toward the eye and turned, harder near the middle (a whirlpool)
    float sc = max(R / 2.2, 1e-3);
    float twist = uSpin * (k * 5.0 + (1.0 - clamp(r / max(R, 1e-3), 0.0, 1.0)) * k * 9.0);
    vec3 vis = vec3(0.0);
    for (int i = 0; i < 10; i++) {
      float f = 1.0 + (float(i) / 9.0) * 0.18 * wind;       // streaks: samples along the ray from the eye
      vec2 q = rot(p * f, twist) / sc;
      vec2 u = toUv(q);
      vis += texture2D(tVision, clamp(u, 0.0, 1.0)).rgb;
    }
    vis /= 10.0;
    // outside: the live picture, blurred toward the eye as the camera flies back, a little chromatic split
    vec3 live = vec3(0.0);
    float zb = 0.22 * wind;
    for (int i = 0; i < 10; i++) {
      float f = 1.0 - (float(i) / 9.0) * zb;
      vec2 q = rot(p * f, -0.35 * wind * (1.0 - e));
      vec2 u = toUv(q);
      float ca = 0.004 * wind;
      live += vec3(texture2D(tDiffuse, u + (u - uC) * ca).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u - (u - uC) * ca).b);
    }
    live /= 10.0;
    float edge = 0.08 + 0.25 * R;
    float inside = 1.0 - smoothstep(R - edge, R, r);
    // a bright rim where the vision tears away, like wind across glass
    float rim = exp(-pow((r - R) / (0.012 + 0.025 * R), 2.0)) * wind * 0.22;
    vec3 c = mix(live, vis, inside) + rim * vec3(0.75, 0.85, 1.0);
    gl_FragColor = vec4(c, 1.0);
  }`;
class WarpPass extends Pass {
  constructor() {
    super();
    this.enabled = false; this.needsSwap = true; this.recording = false;
    this.held = null;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tVision: { value: null }, uK: { value: 0 }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uSpin: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: WARP_FRAG, depthTest: false, depthWrite: false,
    });
    this.copy = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }', depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.mat);
  }
  render(renderer, writeBuffer, readBuffer) {
    if (this.recording) {
      // the frame the vision ended on: kept while the warp plays
      const w = readBuffer.width, h = readBuffer.height;
      if (!this.held || this.held.width !== w || this.held.height !== h) { if (this.held) this.held.dispose(); this.held = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); }
      this.quad.material = this.copy; this.copy.uniforms.tDiffuse.value = readBuffer.texture;
      renderer.setRenderTarget(this.held); this.quad.render(renderer);
      this.quad.material = this.mat;
    }
    this.mat.uniforms.tDiffuse.value = readBuffer.texture; this.mat.uniforms.tVision.value = this.held ? this.held.texture : readBuffer.texture;
    this.mat.uniforms.uAspect.value = readBuffer.width / readBuffer.height;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
}

// The grade, applied before tone mapping: a film-style toe that lets shadows fall to black, a little cool in what is
// left of them, a vignette and fine grain.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.55 }, uGrain: { value: 0.035 }, uBlack: { value: 0.0 }, uCool: { value: 1.0 }, uSat: { value: 1.0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform float uBlack; uniform float uCool; uniform float uSat; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.2, length(d * vec2(1.0, 1.15)));
      c.rgb *= mix(1.0 - uVignette, 1.0, v);
      // toe: everything under uBlack goes to black, and the rest keeps its top end
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      float k = l > 0.0 ? max(l - uBlack, 0.0) / (l * (1.0 - min(uBlack, 0.9) * 0.5)) : 0.0;
      c.rgb *= mix(1.0, k, step(0.00001, uBlack));
      l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb += vec3(0.004, 0.007, 0.014) * uCool;
      c.rgb += (hash(vUv * 900.0 + uTime) - 0.5) * uGrain * (0.25 + c.g);
      gl_FragColor = c;
    }`,
};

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
  const warpPass = new WarpPass();
  composer.addPass(warpPass);
  // the vision's way out (src/cinema/cinema.js): arm() keeps a copy of every frame through the shot before the warp,
  // hold() stops at the last one, set() plays the warp on it, off() frees it
  const warp = {
    arm() { warpPass.enabled = true; warpPass.recording = true; warpPass.mat.uniforms.uK.value = 0; warpPass.mat.uniforms.uSpin.value = 0; },
    hold() { warpPass.recording = false; },
    set(k, cx, cy, spin = 1) { warpPass.enabled = true; const u = warpPass.mat.uniforms; u.uK.value = k; u.uC.value.set(cx, cy); u.uSpin.value = spin; },
    off() { warpPass.enabled = false; warpPass.recording = false; if (warpPass.held) { warpPass.held.dispose(); warpPass.held = null; } },
  };
  let last = null;
  const bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), look.bloom ?? 0.32, look.bloomRadius ?? 0.7, look.bloomThreshold ?? 1.0);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  for (const [k, u] of [['vignette', 'uVignette'], ['grain', 'uGrain'], ['black', 'uBlack'], ['cool', 'uCool'], ['saturation', 'uSat']]) if (look[k] !== undefined) grade.uniforms[u].value = look[k];
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer, bloom, grade, lens, film, warp,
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
