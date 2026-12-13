import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { LensPass, makeFilm } from './lens.js';

// The end of a vision (src/cinema/cinema.js, a shot with warp): a radial motion blur with a glitch. The last frame of
// the vision is held and pulled straight back into the seer's eye, streaking along the rays from that eye, while the
// picture breaks up (bands slide, colours part, static). The live camera flies out of the eye under it. Nothing turns:
// the owner asked for no rotation (12 Dec). Off (and free) whenever no warp shot plays.
const WARP_FRAG = /* glsl */`
  uniform sampler2D tDiffuse; uniform sampler2D tVision; uniform float uK; uniform vec2 uC; uniform float uAspect; uniform float uAmt; uniform float uT; uniform float uIn;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // one picture smeared along the straight rays from the eye (a radial motion blur, never a turn): 14 steps from the
  // pixel toward the eye, the three colours a little apart along the ray and sideways (chroma) when the picture breaks up
  vec3 rays(sampler2D tex, vec2 uv, float len, float split, vec2 chroma, float dither) {
    vec3 acc = vec3(0.0); float sum = 0.0;
    for (int i = 0; i < 14; i++) {
      float t = (float(i) + dither) / 14.0;
      float w = 1.0 - 0.55 * t;
      vec2 d = (uv - uC) * (1.0 - t * len);
      acc += w * vec3(
        texture2D(tex, clamp(uC + d * (1.0 + split) + chroma, 0.0, 1.0)).r,
        texture2D(tex, clamp(uC + d, 0.0, 1.0)).g,
        texture2D(tex, clamp(uC + d * (1.0 - split) - chroma, 0.0, 1.0)).b);
      sum += w;
    }
    return acc / sum;
  }
  void main() {
    float k = uK;
    float e = k * k * (3.0 - 2.0 * k);
    float wind = sin(3.14159 * min(1.0, k * 1.1)) * uAmt;     // how hard the picture streaks: nothing at either end
    // the glitch: the picture breaks up in steps, twenty a second, in bursts through the middle of the warp
    float gt = floor(uT * 20.0);
    float env = smoothstep(0.02, 0.1, k) * (1.0 - smoothstep(0.7, 0.95, k));
    float g = uAmt * env * step(0.3, hash(vec2(gt, 3.7)));
    vec2 uv = vUv;
    float rows = mix(5.0, 24.0, hash(vec2(gt, 1.3)));
    float row = floor(uv.y * rows);
    float sel = step(0.58, hash(vec2(row, gt)));
    uv.x += (hash(vec2(row + 17.0, gt)) - 0.5) * 0.15 * g * sel;                      // whole bands slide sideways
    uv.x += (hash(vec2(floor(vUv.y * 420.0), gt + 5.0)) - 0.5) * 0.004 * g;            // every line shivers
    vec2 blk = floor(vUv * vec2(9.0, 6.0));
    float bsel = step(0.93, hash(blk + gt * 1.7));
    uv += bsel * (vec2(hash(blk + gt + 1.0), hash(blk + gt + 2.0)) - 0.5) * vec2(0.09, 0.035) * g;   // a few blocks jump
    vec2 chroma = vec2(0.004 + 0.012 * sel, 0.0) * g * (0.4 + hash(vec2(gt, 9.1)));   // red and blue pull apart sideways
    float dither = hash(gl_FragCoord.xy + gt);
    vec2 p = (uv - uC) * vec2(uAspect, 1.0);
    float r = length(p);
    if (uIn > 0.5) {
      // the way in (owner, 13 Dec: the zoom out is after the vision, never before): the camera flies on into the eye.
      // The real world's last frame (held) swells round the eye, streaking out from it, while the vision opens out of
      // the eye's middle and fills the frame.
      float Ri = 2.4 * pow(e, 1.3);
      Ri *= 1.0 + (hash(vec2(row, gt + 9.0)) - 0.5) * 0.5 * g * sel;
      float sci = max(Ri / 2.4, 1e-3), edgei = 0.06 + 0.2 * Ri;
      float ins = 1.0 - smoothstep(Ri - edgei, Ri, r);
      float z = 1.0 + 6.0 * e * e;
      vec3 seen = vec3(0.0), world = vec3(0.0);
      if (ins > 0.001) seen = rays(tDiffuse, uC + (uv - uC) / sci, 0.3 * wind, 0.02 * wind, chroma, dither);
      if (ins < 0.999) world = rays(tVision, uC + (uv - uC) / z, 0.6 * wind, 0.03 * wind, chroma, dither);
      vec3 ci = mix(world, seen, ins);
      float lni = step(0.994, hash(vec2(floor(vUv.y * 300.0), gt + 11.0)));
      ci += lni * g * 0.16 * step(0.5, hash(vec2(floor(vUv.x * 140.0), floor(vUv.y * 300.0) + gt))) * vec3(0.8, 0.9, 1.0);
      ci *= 1.0 - 0.1 * g * step(0.5, fract(vUv.y * 270.0));
      gl_FragColor = vec4(ci, 1.0);
      return;
    }
    // the vision shrinks straight into the eye: its disc goes from beyond the corners to nothing
    float R = mix(2.2, 0.0, pow(e, 0.55));
    R *= 1.0 + (hash(vec2(row, gt + 9.0)) - 0.5) * 0.5 * g * sel;                      // its edge breaks along the bands
    float sc = max(R / 2.2, 1e-3);
    float edge = 0.08 + 0.25 * R;
    float inside = 1.0 - smoothstep(R - edge, R, r);
    vec3 vis = vec3(0.0), live = vec3(0.0);
    if (inside > 0.001) vis = rays(tVision, uC + (uv - uC) / sc, 0.55 * wind, 0.03 * wind, chroma, dither);
    // outside it: the live picture, streaking toward the eye as the camera flies back out of it
    if (inside < 0.999) live = rays(tDiffuse, uv, 0.42 * wind, 0.02 * wind, chroma, dither);
    vec3 c = mix(live, vis, inside);
    // static: thin bright dashes on a few lines, and the lines between them a little darker
    float ln = step(0.994, hash(vec2(floor(vUv.y * 300.0), gt + 11.0)));
    c += ln * g * 0.16 * step(0.5, hash(vec2(floor(vUv.x * 140.0), floor(vUv.y * 300.0) + gt))) * vec3(0.8, 0.9, 1.0);
    c *= 1.0 - 0.1 * g * step(0.5, fract(vUv.y * 270.0));
    gl_FragColor = vec4(c, 1.0);
  }`;
class WarpPass extends Pass {
  constructor() {
    super();
    this.enabled = false; this.needsSwap = true; this.recording = false;
    this.held = null;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tVision: { value: null }, uK: { value: 0 }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uAmt: { value: 1 }, uT: { value: 0 }, uIn: { value: 0 } },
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
  const warpPass = new WarpPass();
  composer.addPass(warpPass);
  // the vision's way out (src/cinema/cinema.js): arm() keeps a copy of every frame through the shot before the warp,
  // hold() stops at the last one, set() plays the warp on it, off() frees it
  const warp = {
    arm() { warpPass.enabled = true; warpPass.recording = true; warpPass.mat.uniforms.uK.value = 0; warpPass.mat.uniforms.uAmt.value = 0; },
    hold() { warpPass.recording = false; },
    // k 0..1 through the warp, (cx, cy) the eye on screen, amount 0 = no blur or glitch (reduced motion), t seconds into
    // it; inward: the way into a vision (the held frame swells into the eye and the live vision opens out of it)
    set(k, cx, cy, amount = 1, t = 0, inward = false) { warpPass.enabled = true; const u = warpPass.mat.uniforms; u.uK.value = k; u.uC.value.set(cx, cy); u.uAmt.value = amount; u.uT.value = t; u.uIn.value = inward ? 1 : 0; },
    off() { warpPass.enabled = false; warpPass.recording = false; if (warpPass.held) { warpPass.held.dispose(); warpPass.held = null; } },
  };
  let last = null;
  const bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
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
