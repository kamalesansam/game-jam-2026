import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// The film camera for the premonitions: depth of field, and motion blur from the camera's own moves.
// It is a pass in the post chain (src/engine/post.js) that is switched off whenever no film plays, so a play frame
// never goes through it and the locked kitchen look is untouched.
//
// Depth of field is a thin lens. A point z metres from the camera blurs into a disc of radius
//   r = fpx * f / (2 N) * (z - S) / (z (S - f))   pixels   (below zero in front of the focus, above it behind)
// for the focal length f in metres (the shot's lens), the f-number N and the focus distance S. fpx is the focal length
// in pixels, read from the camera's field of view, so the blur matches what the shot frames at any window size.
// The blur is gathered at half size in two layers. What is behind the focus spreads only onto things at least as far
// away; what is in front spreads over everything behind it, its edge going soft over what it covers.
//
// Motion blur is the shutter: each pixel is smeared along the path the camera's move gave it while a 180 degree
// shutter is open at 24 frames a second, whatever the real frame rate. A cut, or a change of lens, starts a new path.
// The smear stops at 4% of the picture's width (lens.maxSmear): about 80 degrees a second of pan on a 50 mm lens and
// 165 on a 24 mm, so a faster whip pan is clipped. Each pixel follows only its own path, so the smear of a fast near
// object stops at its own outline: keep fast trucks past near objects short.

const SCOPE = 2.39;      // the films are framed 2.39 to 1 inside the letterbox (src/cinema/cinema.js)
// Samples in the blur disc, more for a wider blur. On the film's softest frame 128 stays within 13 of 255 levels of a
// 1024 sample picture (on 0.3% of it, under the grain); 256 halves that for up to 1.8 ms more a frame at 1920 by 1080.
const TAPS = [64, 128];
const STEPS = 16;        // samples along a motion blur path
const same = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-7);   // two cameras that see alike
const GOLD = 2.399963229728653;   // the golden angle, in radians: each sample turns by it from the last

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// shared: metres from the lens, the blur radius in full size pixels, and a fine per-pixel dither
const COMMON = /* glsl */`
  uniform float uNear; uniform float uFar; uniform float uK; uniform float uFocus; uniform float uMaxCoC;
  float viewZ(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
  float cocAt(float d) { return clamp(uK * (1.0 - uFocus / viewZ(d)), -uMaxCoC, uMaxCoC); }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

const MOTION = /* glsl */`
  ${COMMON}
  uniform sampler2D tColor; uniform sampler2D tDepth;
  uniform mat4 uInvVP; uniform mat4 uPrevVP; uniform float uScale; uniform float uMaxLen; uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    vec4 c0 = texture2D(tColor, vUv);
    float d = texture2D(tDepth, vUv).x;
    // where this pixel's point was on screen a frame ago, from its depth and last frame's camera
    vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 p = uPrevVP * vec4(w.xyz / w.w, 1.0);
    if (p.w <= 1e-4) { gl_FragColor = c0; return; }
    vec2 v = (vUv - (p.xy / p.w * 0.5 + 0.5)) * uScale;
    float len = length(v * uSize);
    if (len < 0.5) { gl_FragColor = c0; return; }
    v *= min(1.0, uMaxLen / len);
    float j = ign(gl_FragCoord.xy);
    vec3 acc = vec3(0.0);
    for (int i = 0; i < ${STEPS}; i++) acc += texture2D(tColor, vUv + v * ((float(i) + j) / ${STEPS}.0 - 0.5)).rgb;
    gl_FragColor = vec4(acc / ${STEPS}.0, c0.a);
  }`;

// full size to half: the blur that reaches furthest of four pixels, and their colour, each weighted by how close its own
// blur is to that one, so a block on a sharp outline does not carry the subject's colour out into the background.
// Second, the share of the block at that blur: a thread one pixel wide in front of the focus then spreads as one pixel
// does, not as four.
const PREFILTER = /* glsl */`
  layout(location = 0) out vec4 oHalf;
  layout(location = 1) out vec4 oShare;
  ${COMMON}
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec2 o = uTexel * 0.5;
    vec2 u0 = vUv - o, u1 = vUv + vec2(o.x, -o.y), u2 = vUv + vec2(-o.x, o.y), u3 = vUv + o;
    vec4 k = vec4(cocAt(texture(tDepth, u0).x), cocAt(texture(tDepth, u1).x), cocAt(texture(tDepth, u2).x), cocAt(texture(tDepth, u3).x));
    float lo = min(min(k.x, k.y), min(k.z, k.w)), hi = max(max(k.x, k.y), max(k.z, k.w)), kept = -lo > hi ? lo : hi;
    vec4 w = 1.0 / (1.0 + abs(k - kept));
    vec3 c = texture(tColor, u0).rgb * w.x + texture(tColor, u1).rgb * w.y + texture(tColor, u2).rgb * w.z + texture(tColor, u3).rgb * w.w;
    // colour is capped well inside half float range; the blur is stored in half size pixels
    oHalf = vec4(min(c / dot(w, vec4(1.0)), vec3(4096.0)), 0.5 * kept);
    oShare = vec4(dot(w, vec4(0.25)));
  }`;

// the largest blur in each 8 by 8 block of the half size picture: x in front of the focus, y behind it
const TILE = /* glsl */`
  uniform sampler2D tHalf; uniform vec2 uHalfSize;
  void main() {
    ivec2 b = ivec2(gl_FragCoord.xy) * 8, top = ivec2(uHalfSize) - 1;
    vec2 m = vec2(0.0);
    for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
      float k = texelFetch(tHalf, min(b + ivec2(x, y), top), 0).a;
      m = max(m, vec2(-k, k));
    }
    gl_FragColor = vec4(m, 0.0, 1.0);
  }`;

// spread those blocks to their neighbours, as far as the largest blur can reach: across, and down (stretched by the squeeze)
const DILATE = /* glsl */`
  uniform sampler2D tTile; uniform vec2 uTileSize; uniform vec2 uReach;
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy), top = ivec2(uTileSize) - 1, reach = ivec2(uReach);
    vec2 m = vec2(0.0);
    for (int y = -12; y <= 12; y++) for (int x = -8; x <= 8; x++) {
      if (abs(x) > reach.x || abs(y) > reach.y) continue;
      m = max(m, texelFetch(tTile, clamp(c + ivec2(x, y), ivec2(0), top), 0).xy);
    }
    gl_FragColor = vec4(m, 0.0, 1.0);
  }`;

// the blur itself, at half size. Back: what is behind the focus, kept apart from anything nearer; for a pixel in front of
// the focus, what it hides, from the samples farther away than it, so its own soft edge can show what is behind.
// Front: what is in front of the focus, premultiplied by how much of this pixel its blur covers.
// The samples are a golden angle spiral, evenly spread over the disc and turned a different way at each pixel.
const GATHER = /* glsl */`
  layout(location = 0) out vec4 oBack;
  layout(location = 1) out vec4 oFront;
  uniform sampler2D tHalf; uniform sampler2D tShare; uniform sampler2D tTile; uniform vec2 uHalfTexel; uniform float uSqueeze;
  varying vec2 vUv;
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec4 c0 = texture(tHalf, vUv);
    float near = texelFetch(tTile, ivec2(gl_FragCoord.xy) / 8, 0).x;
    // the disc only has to reach as far as this pixel's own blur, or the furthest a blur in front of it can spread
    float R = max(near, max(c0.a, 0.0));
    if (R < 0.5) { oBack = c0; oFront = vec4(0.0); return; }
    // about one sample to each half size pixel of the disc, so a small light is not caught by one pixel and missed by the next
    int n = int(clamp(4.0 * R * R, ${TAPS[0]}.0, ${TAPS[1]}.0));
    float a = ign(gl_FragCoord.xy) * 6.2831853;
    vec2 dir = vec2(cos(a), sin(a));
    const mat2 TURN = mat2(${Math.cos(GOLD).toFixed(9)}, ${Math.sin(GOLD).toFixed(9)}, ${(-Math.sin(GOLD)).toFixed(9)}, ${Math.cos(GOLD).toFixed(9)});
    vec3 bs = c0.rgb; float bw = 1.0;
    vec3 hs = vec3(0.0); float hn = 0.0;
    vec3 fs = vec3(0.0); float fw = 0.0, cover = 0.0;
    float share = R * R / float(n);   // the area each sample stands for, over pi
    for (int i = 0; i < ${TAPS[1]}; i++) {
      if (i >= n) break;
      float r = sqrt((float(i) + 0.5) / float(n)) * R;
      vec2 o = dir * r, uv = vUv + vec2(o.x, o.y * uSqueeze) * uHalfTexel;
      dir = TURN * dir;
      vec4 s = textureLod(tHalf, uv, 0.0);
      // behind: a sample reaches here if both are behind the focus, and only as far as the smaller blur
      float wb = clamp(max(min(c0.a, s.a), 0.0) - r + 1.0, 0.0, 1.0);
      bs += s.rgb * wb; bw += wb;
      // hidden: samples farther away than this pixel
      float wh = step(c0.a + 0.5, s.a);
      hs += s.rgb * wh; hn += wh;
      // in front: a sample reaches here if its own blur is wider than the distance, whatever is behind it, spreading
      // its colour over the area of that blur, as much as its block is that near
      float k = -s.a;
      float wf = clamp(k - r + 1.0, 0.0, 1.0) * smoothstep(0.5, 1.5, k) / max(k * k, 1.0) * textureLod(tShare, uv, 0.0).r;
      fs += s.rgb * wf; fw += wf;
      cover += wf * share;
    }
    float alpha = clamp(cover, 0.0, 1.0);
    oBack = c0.a < 0.0 && hn > 0.0 ? vec4(hs / hn, c0.a) : vec4(bs / bw, c0.a);
    oFront = vec4((fw > 0.0 ? fs / fw : vec3(0.0)) * alpha, alpha);
  }`;

// a small tent blur to smooth the sampling; the back layer only mixes with pixels about as far away
const POSTFILTER = /* glsl */`
  layout(location = 0) out vec4 oBack;
  layout(location = 1) out vec4 oFront;
  uniform sampler2D tBack; uniform sampler2D tFront; uniform vec2 uHalfTexel;
  varying vec2 vUv;
  void main() {
    vec4 b0 = texture(tBack, vUv);
    vec3 bs = vec3(0.0); float bw = 0.0; vec4 fs = vec4(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 uv = vUv + vec2(float(x), float(y)) * uHalfTexel;
      float t = (2.0 - abs(float(x))) * (2.0 - abs(float(y)));
      vec4 b = texture(tBack, uv);
      float w = t / (1.0 + abs(b.a - b0.a));
      bs += b.rgb * w; bw += w;
      fs += texture(tFront, uv) * t;
    }
    oBack = vec4(bs / bw, b0.a);
    oFront = fs / 16.0;
  }`;

// back at full size: sharp where in focus, the back layer where behind it, and the front layer laid over both
const COMPOSITE = /* glsl */`
  ${COMMON}
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBack; uniform sampler2D tFront;
  uniform vec2 uTexel; uniform vec2 uHalfSize; uniform float uView;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tColor, vUv);
    float k = cocAt(texture2D(tDepth, vUv).x);
    // a pixel shows its own blur behind the focus unless a neighbour is sharp, so a sharp outline keeps its smoothing.
    // A neighbour in front of the focus makes this pixel part of that soft edge: its depth is one sample of the pixel,
    // and the rest of the pixel's colour may already be the near thing, which the front layer brings back blurred.
    float cl = cocAt(texture2D(tDepth, vUv - vec2(uTexel.x, 0.0)).x), cr = cocAt(texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).x);
    float cd = cocAt(texture2D(tDepth, vUv - vec2(0.0, uTexel.y)).x), cu = cocAt(texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).x);
    float kx = min(abs(cl), abs(cr)), ky = min(abs(cd), abs(cu)), nf = min(min(cl, cr), min(cd, cu));
    float af = smoothstep(1.0, 2.0, min(k, min(kx, ky)));
    // the back layer, upsampled from the four nearest half size pixels that are about as far away as this one
    vec2 hp = vUv * uHalfSize - 0.5, f = fract(hp);
    ivec2 b = ivec2(floor(hp)), top = ivec2(uHalfSize) - 1;
    vec4 t00 = texelFetch(tBack, clamp(b, ivec2(0), top), 0), t10 = texelFetch(tBack, clamp(b + ivec2(1, 0), ivec2(0), top), 0);
    vec4 t01 = texelFetch(tBack, clamp(b + ivec2(0, 1), ivec2(0), top), 0), t11 = texelFetch(tBack, clamp(b + ivec2(1, 1), ivec2(0), top), 0);
    vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    w /= 1.0 + abs(vec4(t00.a, t10.a, t01.a, t11.a) - 0.5 * k);
    vec3 back = (t00.rgb * w.x + t10.rgb * w.y + t01.rgb * w.z + t11.rgb * w.w) / max(w.x + w.y + w.z + w.w, 1e-5);
    vec3 B = mix(c.rgb, back, af);
    // inside something in front of the focus, or on its edge, what it hides; then the front layer over everything
    B = mix(B, back, smoothstep(1.0, 3.0, -min(k, nf)));
    vec4 fr = texture2D(tFront, vUv);
    vec3 o = B * (1.0 - fr.a) + fr.rgb;
    if (uView > 0.5) {
      // focus view: the picture in grey, red where in front of the focus, blue where behind, black where sharp
      float g = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)) * 0.25;
      o = vec3(g) + vec3(max(-k, 0.0), 0.0, max(k, 0.0)) / max(uMaxCoC, 1.0);
    }
    gl_FragColor = vec4(o, c.a);
  }`;

const COPY = /* glsl */`uniform sampler2D tColor; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); }`;

const shader = (fragmentShader, uniforms, mrt = false) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, glslVersion: mrt ? THREE.GLSL3 : null,
});
const u = (value) => ({ value });
const lensUniforms = () => ({ uNear: u(0.1), uFar: u(100), uK: u(0), uFocus: u(2), uMaxCoC: u(16) });

export class LensPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.enabled = false;  // post.film switches it on for a film
    this.focus = 2;        // metres to the plane held sharp
    this.fstop = 2.8;      // f-number: smaller is softer in front of and behind the focus; 64 or more is no blur
    this.mm = 0;           // focal length in mm; 0 reads it from the field of view, for a 36 mm wide frame (as cinema.js sets it)
    this.shutter = 180;    // degrees, at 24 frames a second; 0 is no motion blur
    this.squeeze = 1;      // the blur disc's height over its width: 1 round, about 1.5 the oval of an anamorphic lens
    this.maxBlur = 0.0125; // the largest blur radius, as a share of the picture's width
    this.maxSmear = 0.04;  // the longest motion blur smear, as a share of the picture's width
    this.view = 0;        // 1 shows where the focus is instead of the picture (see COMPOSITE)
    this.dt = 0;           // seconds since the last frame, from post.render
    this.size = new THREE.Vector2(1, 1);
    this.quad = new FullScreenQuad();
    this.vp = new THREE.Matrix4(); this.prev = new THREE.Matrix4(); this.proj = new THREE.Matrix4(); this.fresh = true;
    this.rt = null;
    this.mat = {
      motion: shader(MOTION, { ...lensUniforms(), tColor: u(null), tDepth: u(null), uInvVP: u(new THREE.Matrix4()), uPrevVP: u(new THREE.Matrix4()), uScale: u(1), uMaxLen: u(64), uSize: u(new THREE.Vector2()) }),
      pre: shader(PREFILTER, { ...lensUniforms(), tColor: u(null), tDepth: u(null), uTexel: u(new THREE.Vector2()) }, true),
      tile: shader(TILE, { tHalf: u(null), uHalfSize: u(new THREE.Vector2()) }),
      dilate: shader(DILATE, { tTile: u(null), uTileSize: u(new THREE.Vector2()), uReach: u(new THREE.Vector2(1, 1)) }),
      gather: shader(GATHER, { tHalf: u(null), tShare: u(null), tTile: u(null), uHalfTexel: u(new THREE.Vector2()), uSqueeze: u(1) }, true),
      post: shader(POSTFILTER, { tBack: u(null), tFront: u(null), uHalfTexel: u(new THREE.Vector2()) }, true),
      comp: shader(COMPOSITE, { ...lensUniforms(), tColor: u(null), tDepth: u(null), tBack: u(null), tFront: u(null), uTexel: u(new THREE.Vector2()), uHalfSize: u(new THREE.Vector2()), uView: u(0) }),
      copy: shader(COPY, { tColor: u(null) }),
    };
  }

  // a cut: the next frame starts a new motion path
  cut() { this.fresh = true; }

  setSize(w, h) {
    w = Math.max(1, w); h = Math.max(1, h);
    if (w === this.size.x && h === this.size.y) return;
    this.size.set(w, h);
    if (this.rt) { this.free(); this.alloc(); }
  }

  // the working pictures exist only while a film plays (post.film frees them when it ends), so play never pays for them
  alloc() {
    const W = this.size.x, H = this.size.y, hw = Math.ceil(W / 2), hh = Math.ceil(H / 2), tw = Math.ceil(hw / 8), th = Math.ceil(hh / 8);
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    const exact = { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.rt = {
      motion: new THREE.WebGLRenderTarget(W, H, o),
      half: new THREE.WebGLRenderTarget(hw, hh, { ...exact, count: 2 }),   // texel by texel: each sample's colour, blur and share from one block
      tile: new THREE.WebGLRenderTarget(tw, th, exact),
      tile2: new THREE.WebGLRenderTarget(tw, th, exact),
      gather: new THREE.WebGLRenderTarget(hw, hh, { ...o, count: 2 }),
      post: new THREE.WebGLRenderTarget(hw, hh, { ...o, count: 2 }),
    };
  }

  free() { if (this.rt) for (const t of Object.values(this.rt)) t.dispose(); this.rt = null; }

  dispose() { this.free(); for (const m of Object.values(this.mat)) m.dispose(); this.quad.dispose(); }

  // draw once with every program, so the first film does not stall while they compile: depth of field, then motion
  // blur (from a made-up last frame, so the camera has moved), then the plain copy. Everything is put back after,
  // and working pictures made only for this are freed again.
  warm(renderer, writeBuffer, readBuffer) {
    const keep = { fstop: this.fstop, shutter: this.shutter, dt: this.dt, renderToScreen: this.renderToScreen, fresh: this.fresh };
    const prev = this.prev.clone(), proj = this.proj.clone(), made = !this.rt;
    for (const t of [readBuffer, writeBuffer]) { renderer.setRenderTarget(t); renderer.clear(); }   // so there is something to read
    this.renderToScreen = false;
    this.cut(); this.fstop = 2.8; this.render(renderer, writeBuffer, readBuffer);
    this.shutter = 180; this.dt = 1 / 60; this.prev.identity(); this.render(renderer, writeBuffer, readBuffer);
    this.mat.copy.uniforms.tColor.value = readBuffer.texture; this.draw(renderer, this.mat.copy, writeBuffer);
    Object.assign(this, keep); this.prev.copy(prev); this.proj.copy(proj);
    if (made) this.free();
    renderer.setRenderTarget(null);
  }

  draw(renderer, material, target) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.rt) this.alloc();
    this.needsSwap = true;
    const cam = this.camera, depth = readBuffer.depthTexture, out = this.renderToScreen ? null : writeBuffer;
    const W = this.size.x, H = this.size.y, rt = this.rt, m = this.mat;
    let color = readBuffer.texture;

    // the lens, in pixels of this picture
    const vfov = THREE.MathUtils.degToRad(cam.getEffectiveFOV());
    const fpx = (H / 2) / Math.tan(vfov / 2);
    let mm = this.mm;
    if (!(mm > 0)) mm = 18 / (Math.tan(vfov / 2) * Math.min(cam.aspect, SCOPE));
    const f = mm / 1000, S = Math.max(this.focus, f + 0.01, cam.near);
    const maxCoC = Math.max(1, this.maxBlur * W);
    const lens = { uNear: cam.near, uFar: cam.far, uK: (0.5 * fpx * f) / (this.fstop * (S - f)), uFocus: S, uMaxCoC: maxCoC };
    const dof = !!depth && this.fstop > 0 && this.fstop < 64 && Number.isFinite(lens.uK);

    // motion blur: last frame's camera against this one's, over the part of the frame the shutter is open. A new lens
    // (or a new window shape) is a cut: the change of framing is not a move.
    // A camera that stands still smears nothing, so its frames skip the pass.
    if (!this.proj.equals(cam.projectionMatrix)) { this.proj.copy(cam.projectionMatrix); this.fresh = true; }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const moving = !!depth && this.shutter > 0 && !this.fresh && this.dt > 0 && this.dt < 0.25 && !same(this.vp, this.prev);
    if (moving) {
      const mu = m.motion.uniforms;
      mu.tColor.value = color; mu.tDepth.value = depth;
      mu.uInvVP.value.copy(this.vp).invert(); mu.uPrevVP.value.copy(this.prev);
      mu.uScale.value = Math.min(16, this.shutter / 360 / 24 / this.dt);
      mu.uMaxLen.value = this.maxSmear * W; mu.uSize.value.set(W, H);
      this.draw(renderer, m.motion, dof ? rt.motion : out);
      color = rt.motion.texture;
    }
    this.prev.copy(this.vp); this.fresh = false;
    if (!dof) {
      if (moving) return;
      // nothing to draw: the picture stays where it is (no copy, no swap), unless this pass is the one on the screen
      if (!this.renderToScreen) { this.needsSwap = false; return; }
      m.copy.uniforms.tColor.value = color; this.draw(renderer, m.copy, out);
      return;
    }

    const hw = rt.half.width, hh = rt.half.height, tw = rt.tile.width, th = rt.tile.height;
    for (const k of ['pre', 'comp']) for (const [name, v] of Object.entries(lens)) m[k].uniforms[name].value = v;
    m.pre.uniforms.tColor.value = color; m.pre.uniforms.tDepth.value = depth; m.pre.uniforms.uTexel.value.set(1 / W, 1 / H);
    this.draw(renderer, m.pre, rt.half);
    m.tile.uniforms.tHalf.value = rt.half.texture; m.tile.uniforms.uHalfSize.value.set(hw, hh);
    this.draw(renderer, m.tile, rt.tile);
    m.dilate.uniforms.tTile.value = rt.tile.texture; m.dilate.uniforms.uTileSize.value.set(tw, th);
    // tiles of 8 half size pixels; the loops in DILATE reach 8 across and 12 down, enough for a picture 10240 wide
    m.dilate.uniforms.uReach.value.set(Math.min(8, Math.ceil(maxCoC / 2 / 8)), Math.min(12, Math.ceil(maxCoC / 2 * Math.max(1, this.squeeze) / 8)));
    this.draw(renderer, m.dilate, rt.tile2);
    const g = m.gather.uniforms;
    g.tHalf.value = rt.half.textures[0]; g.tShare.value = rt.half.textures[1]; g.tTile.value = rt.tile2.texture;
    g.uHalfTexel.value.set(1 / hw, 1 / hh); g.uSqueeze.value = this.squeeze;
    this.draw(renderer, m.gather, rt.gather);
    const p = m.post.uniforms;
    p.tBack.value = rt.gather.textures[0]; p.tFront.value = rt.gather.textures[1]; p.uHalfTexel.value.set(1 / hw, 1 / hh);
    this.draw(renderer, m.post, rt.post);
    const c = m.comp.uniforms;
    c.tColor.value = color; c.tDepth.value = depth; c.tBack.value = rt.post.textures[0]; c.tFront.value = rt.post.textures[1];
    c.uTexel.value.set(1 / W, 1 / H); c.uHalfSize.value.set(hw, hh); c.uView.value = this.view;
    this.draw(renderer, m.comp, out);
  }
}

// The film's side of the lens: each shot sets the focus, the aperture and the shutter. A shot may carry
//   focus    what is held sharp: a number is metres along the view (the depth of the sharp plane, not the straight-line
//            distance to something off centre); a point [x, y, z] in the room, a Vector3 or an object (its position) is
//            followed as the camera moves. Without it the focus is the shot's look point.
//   to.focus where the focus ends: a pull across the shot, on the same easing as the camera move, paced the way a focus
//            ring turns (evenly in how sharp things get, so a pull from 1 m to 4 m does not rush at its start). Played
//            through post.film.play, a locked-off camera can pull focus with to: { focus } alone; cinema.play on its
//            own still needs to.pos and to.look in every to.
//   fstop    the aperture, 2.8 unless given: 2 is softer, 8 keeps most of the room sharp, 0 or 64 switches the blur off
//   shutter  degrees of motion blur, 180 unless given; 0 switches it off for the shot. A player who asks for reduced
//            motion, in the system settings or the game's own, gets none.
//   squeeze  the blur disc's height over its width, 1 unless given (about 1.5 for the oval of an anamorphic lens)
// A value that is not a number of 0 or more (fstop: 'f/2', say) is reported once in the console, and the shot uses the
// default instead.
// lens (mm) is already part of every shot (src/cinema/cinema.js); the blur grows with it, as a real lens's does, up to
// a radius of 1.25% of the picture's width (lens.maxBlur), so a long lens's far background stops at that softness.
const smooth = (k) => k * k * (3 - 2 * k);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
export function makeFilm(lens) {
  const cam = lens.camera, fwd = new THREE.Vector3(), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const defaults = { fstop: 2.8, shutter: 180, squeeze: 1 };
  const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let last = null, lastLocal = 0, calm = null, current = null;
  // each mistake in a shot is reported once, not every frame and not every film: against the shot as written, which
  // whole() may have copied (source maps a copy back to it)
  const warned = new WeakMap(), source = new WeakMap();
  const warn = (s, field, value, why) => {
    const key = source.get(s) || s;
    let w = warned.get(key); if (!w) warned.set(key, (w = new Set()));
    if (!w.has(field)) { w.add(field); console.warn(`film: ${why}`, value); }
  };
  // a number given in a shot, or the default if the shot leaves it out or gives anything else (a string, true, a list)
  const num = (s, field) => {
    const v = s[field] ?? defaults[field];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
    warn(s, field, v, `${field} is a number of 0 or more, as in ${field}: ${defaults[field]}`);
    return defaults[field];
  };
  // metres along the view to a focus given as a distance, a point [x, y, z], a Vector3 or an object; NaN if none of these
  const depthOf = (f) => {
    if (typeof f === 'number') return f;
    if (!f || typeof f !== 'object') return NaN;
    if (Array.isArray(f)) { if (f.length < 3) return NaN; p.fromArray(f); }
    else if (f.isObject3D) f.getWorldPosition(p);
    else p.set(f.x, f.y, f.z);
    cam.getWorldDirection(fwd);
    return p.sub(cam.position).dot(fwd);
  };
  // a focus that is none of those, or is behind the camera, is reported once (focus and to.focus each), and the shot
  // keeps its look point sharp instead
  const focusOf = (f, s, fallback, field) => {
    const d = depthOf(f);
    if (Number.isFinite(d) && d > 0) return d;
    warn(s, field, f, `${field} is a distance in metres, or a point [x, y, z], Vector3 or object in front of the camera`);
    return fallback;
  };
  // cinema.js moves the camera only between a whole cam and a whole to; a to that only pulls focus holds the camera still
  const whole = (s) => {
    if (!(s && s.cam && s.to && !(s.to.pos && s.to.look))) return s;
    const c = { ...s, to: { ...s.to, pos: s.to.pos || s.cam.pos, look: s.to.look || s.cam.look } };
    source.set(c, s);
    return c;
  };
  const film = {
    defaults,
    begin() { lens.enabled = true; lens.cut(); last = null; lastLocal = 0; },
    end() { lens.enabled = false; lens.free(); last = null; calm = null; },
    // once a frame, after the camera is placed: the cinema's onFrame(local, shot)
    shot(s, local) {
      if (!s || s.card || !s.cam) return;
      if (s !== last || local < lastLocal) { last = s; lens.cut(); }
      lastLocal = local;
      const k = s.to ? smooth(clamp01(local / (s.dur || 1))) : 0;
      const look = s.to && s.to.look ? a.fromArray(s.cam.look).lerp(b.fromArray(s.to.look), k) : a.fromArray(s.cam.look);
      const at = depthOf(look);
      let d = s.focus != null ? focusOf(s.focus, s, at, 'focus') : at;
      // the pull runs in dioptres (1 / metres), the way the blur itself changes
      if (s.to && s.to.focus != null) { const e = focusOf(s.to.focus, s, d, 'to.focus'); d = 1 / (1 / d + (1 / e - 1 / d) * k); }
      lens.focus = Math.max(0.1, d);
      lens.mm = 0;   // the focal length the frame is actually drawn with, from the field of view cinema.js set
      const n = num(s, 'fstop');
      lens.fstop = n > 0 ? Math.max(0.7, n) : 64;
      const reduced = (still && still.matches) || (calm && calm());
      const sh = num(s, 'shutter');
      lens.shutter = reduced || !(sh > 0) ? 0 : Math.min(360, sh);
      const q = num(s, 'squeeze');
      lens.squeeze = q > 0 ? Math.min(2, Math.max(0.5, q)) : 1;
    },
    // cinema.play with the film camera on for the whole film: await post.film.play(cinema, shots, { pose, reduced })
    // reduced, if given, says whether the game's own setting asks for less motion: a function, asked every frame (as
    // main.js passes it), or true or false for the whole film. It is passed on to cinema.play too, as given. A film
    // still playing is skipped first, so its own await returns, and only the film playing now can switch the lens off.
    // An onFrame of the caller's gets each shot as it was written. The list cinema.play gets is a new one (some shots
    // are copied, see whole), with the list's own named fields (scene, actors, setup...) carried over.
    async play(cinema, shots, opts = {}) {
      const { reduced, onFrame } = opts;
      if (cinema.active) cinema.skip();
      const mine = {};
      current = mine;
      film.begin();
      calm = typeof reduced === 'function' ? reduced : typeof reduced === 'boolean' ? () => reduced : null;
      try {
        const list = Object.assign(shots.map(whole), Object.fromEntries(Object.entries(shots).filter(([key]) => String(Number(key) >>> 0) !== key)));
        return await cinema.play(list, { ...opts, onFrame: (local, s) => { if (current === mine) film.shot(s, local); if (onFrame) onFrame(local, source.get(s) || s); } });
      } finally { if (current === mine) { current = null; film.end(); } }
    },
  };
  return film;
}
