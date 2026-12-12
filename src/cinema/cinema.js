import * as THREE from 'three';
import { sound } from '../engine/sound.js';
import { makeDeathCard } from '../ui/deathcard.js';
import { captionPacer } from '../story/captions.js';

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
const SCOPE = 2.39;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (k) => k * k * (3 - 2 * k);
// 100% into 25%: the derivative falls from 1 to 0.25 across the shot, normalised so the range is still covered exactly
const ramp = (u) => (u - 0.375 * u * u) / 0.625;

export function makeCinema({ camera, canvas }) {
  const bars = ['top', 'bottom'].map((side) => {
    const b = document.createElement('div');
    Object.assign(b.style, { position: 'fixed', left: 0, right: 0, [side]: 0, height: '0px', background: '#000', zIndex: 25, pointerEvents: 'none', transition: 'height 300ms cubic-bezier(0.2, 0, 0, 1)' });
    document.body.appendChild(b); return b;
  });
  const card = makeDeathCard();
  // death cards built ahead of time (prepare), by the person's name and the card's seed
  const ready = new Map(), keyOf = (c) => `${c.name || ''}|${c.seed || 7}`;
  const idle = () => new Promise((go) => (window.requestIdleCallback ? requestIdleCallback(() => go(), { timeout: 400 }) : setTimeout(go, 0)));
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
    for (const n of s.sounds || []) sound.play(n);
    if (s.caption !== undefined) pace.want(s.caption);
    if (s.card) {
      const person = ready.get(keyOf(s.card));
      card.show({ person, portrait: !person && s.card.portrait ? s.card.portrait() : null, name: s.card.name || '', line: s.card.line || '', len: s.card.len || 'level', reduced: reduced.matches, seed: s.card.seed || 7 });
      return;
    }
    card.hide();
    if (s.lens) lens(s.lens);
  }
  // skipped: the words go with the picture; played to the end: the last line stays until it has been read
  function finish(skipped = false) {
    card.hide(); letterbox(false);
    if (skipped) pace.stop(); else pace.linger();
    const done = run.done; run = null; done();
  }

  return {
    get active() { return !!run; },
    // play a list of shots; pose(t) puts the world at chain time t. Resolves when the last shot ends (or on skip).
    play(shots, { pose = () => {}, onFrame = () => {} } = {}) {
      return new Promise((done) => {
        run = { shots, pose, onFrame, done, i: 0, local: 0 };
        letterbox(true); begin(0);
      });
    },
    skip() { if (run) finish(true); },
    // Builds the film's death cards now, one per idle moment, so the film does not stop for them when a card cuts in
    // (measured before this: a 0.08 to 0.17 s freeze on that frame, for the portrait render and the points).
    // Call it once the people are posed, a few frames after the loop starts: the portrait is their pose at that moment.
    async prepare(shots) {
      for (const s of shots) {
        if (!s.card) continue;
        await idle();
        if (ready.has(keyOf(s.card))) continue;
        ready.set(keyOf(s.card), card.prepare({ portrait: s.card.portrait ? s.card.portrait() : null, seed: s.card.seed || 7 }));
      }
    },
    // once a frame, real seconds
    tick(dt) {
      if (!run) return;
      const s = run.shots[run.i];
      run.local += dt;
      pace.tick(dt);
      if (s.card) {
        if (!card.tick(dt)) begin(run.i + 1);
        return;
      }
      const u = clamp01(run.local / s.dur);
      if (s.chain) {
        const k = s.ease === 'ramp' && !reduced.matches ? ramp(u) : u;
        const t = s.chain[0] + (s.chain[1] - s.chain[0]) * k;
        run.pose(t, s); if (s.at) s.at(t);
      }
      const m = smooth(u);
      a.fromArray(s.cam.pos); b.fromArray((s.to || s.cam).pos); tmp.lerpVectors(a, b, s.to ? m : 0);
      a.fromArray(s.cam.look); b.fromArray((s.to || s.cam).look); look.lerpVectors(a, b, s.to ? m : 0);
      if (s.shake && !reduced.matches) {
        const w = s.shake, q = run.local * 31;
        tmp.x += Math.sin(q * 1.3) * w; tmp.y += Math.sin(q * 1.7 + 1) * w * 0.7; look.x += Math.sin(q * 0.9 + 2) * w * 0.5;
      }
      camera.position.copy(tmp); camera.lookAt(look);
      run.onFrame(run.local, s);
      if (run.local >= s.dur) begin(run.i + 1);
    },
    resize() { if (run) letterbox(true); },
  };
}
