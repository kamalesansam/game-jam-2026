import * as THREE from 'three';
import { sound } from '../engine/sound.js';
import { makeDeathCard } from '../ui/deathcard.js';
import { captionPacer } from '../story/captions.js';
import { death } from '../story/death.js';

// Engine cinematics: a premonition is a list of shots played on the live scene, so any new avatar or room file is in
// the film the moment it lands. Design: docs/superpowers/specs/2026-12-12-levels-deaths-and-chains.md, sections 4.2 and 7.
//
// A shot is { dur, cam, to?, lens, chain?, ease?, shake?, sounds?, at?, card? }:
//   dur     seconds on screen
//   cam     { pos, look } where the camera starts; to: { pos, look } where it ends (a straight move across the shot)
//   lens    focal length in mm on a 36 mm wide sensor, framed 2.39:1 inside the letterbox
//   chain   [t0, t1]: the chain clock across the shot. Slow motion is a chain range shorter than dur.
//   ease    'ramp' slows into the end of the shot (100% down to about 25%); default plays the range evenly
//   shake   metres of handheld shake
//   sounds  names for engine/sound.js, played as the shot starts; at(t) is called every frame with the chain time
//   card    { name, line, portrait, len }: shows the red death card instead of a camera shot
//   caption a line under the picture (src/story/captions.js, teammate t4nu's); it stays up until a shot gives a new
//           one ('' clears it), and every line stays long enough to be read
//   voice   a line Death whispers as the shot starts, in its own voice (src/story/death.js); the captions are the narration
//
// The shot grammar (docs/cinema/shot-grammar.md) adds:
//   speed   [[u, k], ...]: a speed ramp. u is real progress through the shot (0 to 1), k is progress through the chain
//           range. A steep part plays faster than life, a flat part is slow motion; [[0,0],[0.25,0.9],[1,1]] runs the
//           first 90% of the range at real speed or faster, then nearly freezes on the impact for the rest of the shot.
//   zoom    mm at the end of the shot: the lens zooms from lens to zoom across it (zoomIn: true makes the zoom accelerate)
//   move    how the camera travels from cam to to: 'smooth' (default), 'linear', 'in' (accelerates), 'out' (decelerates)
//   roll    [from, to] degrees of camera roll across the shot
//   orbit   { around: [x,y,z], radius, height, from, to }: the camera circles the point (degrees, 0 = +z), looking at it
//   flash   seconds of a white flash frame at the cut in (the impact punctuation)
//   start   called as the shot starts (to bring someone into the frame for it)
//   warp    { eye: () => Vector3 }: the vision ends. The last vision frame is held and pulled straight back into the
//           seer's eye with a radial motion blur and a glitch, never a turn, while the camera flies out of it (needs
//           the post chain's warp, given to makeCinema as post). No roll on a warp shot.
//   warpIn  { eye: () => Vector3, dur }: the vision begins (owner, 13 Dec: the same radial blur whenever a lead gets a
//           vision; the zoom out is after it, never before). The shot before it is the real world, the lead's face
//           rushing at the lens; its last frame is held and swells on into their eye with the same radial blur and
//           glitch, for dur seconds of real time, while this shot (the vision) opens out of the eye. The eye is where
//           it was in that last real frame.
const SCOPE = 2.39;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (k) => k * k * (3 - 2 * k);
// 100% into 25%: the derivative falls from 1 to 0.25 across the shot, normalised so the range is still covered exactly
const ramp = (u) => (u - 0.375 * u * u) / 0.625;
// a piecewise linear curve through [[u, k], ...]
const curve = (pts, u) => {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (u <= pts[i][0]) { const [a, ka] = pts[i - 1], [b, kb] = pts[i]; return ka + (kb - ka) * (b > a ? (u - a) / (b - a) : 1); }
  return pts[pts.length - 1][1];
};
const moves = { smooth, linear: (k) => k, in: (k) => k * k * k, out: (k) => 1 - (1 - k) ** 3 };

export function makeCinema({ camera, canvas, post = null }) {
  const bars = ['top', 'bottom'].map((side) => {
    const b = document.createElement('div');
    Object.assign(b.style, { position: 'fixed', left: 0, right: 0, [side]: 0, height: '0px', background: '#000', zIndex: 25, pointerEvents: 'none', transition: 'height 300ms cubic-bezier(0.2, 0, 0, 1)' });
    document.body.appendChild(b); return b;
  });
  const flashEl = document.createElement('div');
  Object.assign(flashEl.style, { position: 'fixed', inset: 0, background: '#f4f8ff', zIndex: 24, pointerEvents: 'none', opacity: 0 });
  document.body.appendChild(flashEl);
  const eyeV = new THREE.Vector3();
  const card = makeDeathCard();
  const pace = captionPacer();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tmp = new THREE.Vector3(), look = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  let run = null;

  function letterbox(on) {
    const h = on ? Math.max(0, (window.innerHeight - window.innerWidth / SCOPE) / 2) : 0;
    for (const bar of bars) bar.style.height = `${h}px`;
    canvas.style.filter = on ? 'saturate(0.78) contrast(1.06)' : '';
  }
  // the lens: a focal length on a 36 mm wide sensor, for the 2.39 frame inside the bars
  function lens(mm) {
    const hfov = 2 * Math.atan(18 / mm), frameAspect = Math.min(camera.aspect, SCOPE);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / frameAspect));
    camera.updateProjectionMatrix();
  }

  function begin(i) {
    const s = run.shots[i]; run.i = i; run.local = 0;
    if (!s) return finish();
    // the way in: where the lead's eye is in the last real frame, read before this shot moves anything
    // (it runs on its own real-time clock, over as many of the vision's first cuts as it takes)
    if (s.warpIn && post && post.warp && !reduced.matches) { camera.updateMatrixWorld(); eyeV.copy(s.warpIn.eye()).project(camera); run.into = { at: [eyeV.x * 0.5 + 0.5, eyeV.y * 0.5 + 0.5], t: 0, dur: s.warpIn.dur || 0.7 }; }
    for (const n of s.sounds || []) sound.play(n);
    if (s.caption !== undefined) pace.want(s.caption);
    if (s.voice) death.say(s.voice);
    // no white frame while the way in plays: the warp is the cut
    run.flashOk = !!s.flash && !run.into;
    if (!run.flashOk) flashEl.style.opacity = 0;
    if (s.start) s.start();
    if (s.card) {
      card.show({ portrait: s.card.portrait ? s.card.portrait() : null, name: s.card.name || '', line: s.card.line || '', len: s.card.len || 'level', reduced: reduced.matches, seed: s.card.seed || 7 });
      return;
    }
    card.hide();
    if (s.lens) lens(s.lens);
    if (post && post.warp) {
      if (s.warp || (s.warpIn && run.into)) post.warp.hold();
      else if (run.into) { /* the way in still holds the real world's last frame */ }
      else if (run.shots[i + 1] && (run.shots[i + 1].warp || run.shots[i + 1].warpIn)) post.warp.arm();
      else post.warp.off();
    }
  }
  // skipped: the words go with the picture; played to the end: the last line stays until it has been read
  function finish(skipped = false) {
    card.hide(); letterbox(false); flashEl.style.opacity = 0;
    if (post && post.warp) post.warp.off();
    if (skipped) { pace.stop(); death.stop(); } else pace.linger();
    const done = run.done; run = null; done();
  }

  return {
    get active() { return !!run; },
    // play a list of shots; pose(t) puts the world at chain time t. Resolves when the last shot ends (or on skip).
    play(shots, { pose = () => {}, onFrame = () => {} } = {}) {
      return new Promise((done) => {
        death.stop(0.1);   // a film played again starts clean
        run = { shots, pose, onFrame, done, i: 0, local: 0 };
        letterbox(true); begin(0);
      });
    },
    skip() { if (run) finish(true); },
    // once a frame, real seconds
    tick(dt) {
      if (!run) return;
      const s = run.shots[run.i];
      run.local += dt;
      pace.tick(dt, !!s.warp);   // the way out is the real world again: the vision's line is out of sight under it
      if (s.card) {
        if (!card.tick(dt)) begin(run.i + 1);
        return;
      }
      const u = clamp01(run.local / s.dur);
      if (s.chain) {
        const k = s.speed && !reduced.matches ? curve(s.speed, u) : s.ease === 'ramp' && !reduced.matches ? ramp(u) : u;
        const t = s.chain[0] + (s.chain[1] - s.chain[0]) * k;
        run.pose(t, s); if (s.at) s.at(t);
      }
      const m = (moves[s.move] || smooth)(u);
      if (s.orbit) {
        const o = s.orbit, ang = THREE.MathUtils.degToRad(o.from + (o.to - o.from) * m);
        look.fromArray(o.around); tmp.set(look.x + Math.sin(ang) * o.radius, look.y + (o.height || 0), look.z + Math.cos(ang) * o.radius);
      } else {
        a.fromArray(s.cam.pos); b.fromArray((s.to || s.cam).pos); tmp.lerpVectors(a, b, s.to ? m : 0);
        a.fromArray(s.cam.look); b.fromArray((s.to || s.cam).look); look.lerpVectors(a, b, s.to ? m : 0);
      }
      if (s.zoom && s.lens) { const z = s.zoomIn ? u * u : smooth(u); lens(s.lens + (s.zoom - s.lens) * z); }
      if (s.flash && run.flashOk) flashEl.style.opacity = reduced.matches ? 0 : Math.max(0, 1 - run.local / s.flash) ** 2 * 0.9;
      if (s.shake && !reduced.matches) {
        const w = s.shake, q = run.local * 31;
        tmp.x += Math.sin(q * 1.3) * w; tmp.y += Math.sin(q * 1.7 + 1) * w * 0.7; look.x += Math.sin(q * 0.9 + 2) * w * 0.5;
      }
      camera.position.copy(tmp); camera.lookAt(look);
      if (s.roll) camera.rotateZ(THREE.MathUtils.degToRad(s.roll[0] + (s.roll[1] - s.roll[0]) * m));
      if (s.warp && post && post.warp) {
        camera.updateMatrixWorld(); eyeV.copy(s.warp.eye()).project(camera);
        post.warp.set(u, eyeV.x * 0.5 + 0.5, eyeV.y * 0.5 + 0.5, reduced.matches ? 0 : 1, run.local);
      }
      if (run.into && post && post.warp) {
        // the camera flies on into the lead's eye: the real world's last frame swells round it and the vision's first
        // cuts open out of the eye; then the real world is gone and the vision plays on its own
        const w = run.into; w.t += dt;
        const k = w.t / w.dur;
        if (k < 1) post.warp.set(k, w.at[0], w.at[1], 1, w.t, true);
        else {
          run.into = null;
          const next = run.shots[run.i + 1];
          if (next && (next.warp || next.warpIn)) post.warp.arm(); else post.warp.off();
        }
      }
      run.onFrame(run.local, s);
      if (run.local >= s.dur) begin(run.i + 1);
    },
    resize() { if (run) letterbox(true); },
  };
}
