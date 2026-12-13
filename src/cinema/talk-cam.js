import * as THREE from 'three';
import { eyePoint } from '../engine/face.js';

// Front shots while the leads talk (owner, 13 Dec: "sometimes when they talk, the camera should be facing their front,
// so their reactions are visible", "like right after the lead sees a vision or a hint, and especially after the
// premonition"). The exchange after every vision (src/story/banter.js afterVision) asks for one on each line it wants
// seen, with the window event 'bat:talkcam' { actor, other, text, talk, secs, front, ex }. A page that made a talk cam
// answers by drawing that line from in front of the one speaking: face and shoulders, a little to one side, the lens
// creeping in while they talk. The next line cuts to whoever says it (shot, reverse shot); a line with front false, or
// the end of the talk, cuts back to the game.
//
// Only the drawn picture changes: post.render is wrapped, the camera is moved for the draw and put straight back, so
// walking, aiming and the game's own camera all go on from where the player left them. Nothing cuts in while the player
// is moving or looking about, and any key, click or mouse look cuts straight back to the game for the rest of that
// exchange. While a front shot is up the speech bubbles sit at the bottom as subtitles (src/story/talk.js reads on).

export const talkCam = { on: false };

const UP = new THREE.Vector3(0, 1, 0);
const NEAR = 1.15;    // metres from their eyes: a medium close up
const MIN = 0.6;      // the nearest a front shot stands (a close up, in a lift car)
const TALL = 0.6;     // metres of them, top to bottom, in the frame: head and shoulders (0.45 at the nearest)
const CREEP = 0.12;   // metres the camera eases in over a line
const STILL = 0.7;    // seconds without a key, click or mouse look before a front shot may cut in
const DRIFT = 0.6;    // metres the speaker may walk off from where the shot found them before it lets them go
// which way round from their face the camera tries first: a little to one side reads better than dead on
const TURNS = [0.38, -0.38, 0, 0.75, -0.75, 1.1, -1.1];
// Tanu is only ever framed from straight in front up close (owner, 13 Dec: "make sure only the front view of tanu is
// visible"): no room dead ahead of her face means no front shot, the game's own camera stays
const FRONT_ONLY = new Set(['tanu']);
// The way from their eyes to the lens must be clear with a little room round it, not just along one thin line: the
// floors draw every column, car and cabinet a little inside its real shape for walking (floor-main.js), so a line that
// grazes a column's edge would see straight through the column. Rays from beside the eyes (metres to their right,
// metres up) find it.
const LINES = [[0, 0], [0.16, 0], [-0.16, 0], [0, 0.12], [0, -0.14]];

// How far from p along d before leaving the boxes p is in (Infinity with no boxes); the same rule as hint-film.js.
function out(p, d, boxes) {
  let t = Infinity;
  for (const b of boxes || []) {
    if (b.past !== undefined && p.x <= b.past) continue;
    if (p.x < b.lo[0] || p.x > b.hi[0] || p.y < b.lo[1] || p.y > b.hi[1] || p.z < b.lo[2] || p.z > b.hi[2]) continue;
    ['x', 'y', 'z'].forEach((k, i) => { if (Math.abs(d[k]) > 1e-6) t = Math.min(t, ((d[k] > 0 ? b.hi[i] : b.lo[i]) - p[k]) / d[k]); });
  }
  return Math.max(0, t);
}

// camera: the page's camera. post: from makePost (its render is wrapped). allow(): may a front shot show now (no film,
// no pause, the player's own view). boxes: the camera's room, an array or a function giving one (the lift car's has no
// wall on its door side for physics rays to find). light(cam, at, side): the page's lights that ride with its camera
// go round with the shot (cam where it stands, at the face, side a level unit vector to its right); it may return a
// function that puts them back after the frame is drawn. people(): everyone on the page (actors with a root), kept out
// of the way between the lens and the face as the other lead is. air: boxes ({ lo, hi }) where the physics has a wall
// that only stops people (the landing's edge on level 6, open to the drop): the lens may stand past them.
export function makeTalkCam({ camera, post, allow = () => true, boxes = null, light = null, people = null, air = null }) {
  let shot = null, cutEx = null, lastInput = -1e9;
  const held = new Set();
  const now = () => performance.now() / 1000;
  // while a front shot is up, what is pinned to the game's own view (the aim dot, the prompt, the labels on things)
  // steps aside: src/story/story.css body.talkcam
  const mark = (on) => { talkCam.on = on; document.body.classList.toggle('talkcam', on); };
  const end = () => { shot = null; mark(false); };
  // the player did something: back to the game, and no more front shots in this exchange
  const touched = () => { lastInput = now(); if (shot) { cutEx = shot.ex; end(); } };
  addEventListener('keydown', (e) => { if (!e.repeat) held.add(e.code); touched(); });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  addEventListener('mousedown', touched);
  addEventListener('wheel', touched, { passive: true });
  addEventListener('touchstart', touched, { passive: true });
  addEventListener('mousemove', (e) => { if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 2) touched(); });
  const busy = () => held.size > 0 || now() - lastInput < STILL;

  const eye = new THREE.Vector3(), f = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion(), o = new THREE.Vector3();
  const lat = new THREE.Vector3(), from = new THREE.Vector3(), at = new THREE.Vector3();
  const inAir = (p) => air.some((b) => p.x > b.lo[0] - 0.02 && p.x < b.hi[0] + 0.02 && p.y > b.lo[1] - 0.02 && p.y < b.hi[1] + 0.02 && p.z > b.lo[2] - 0.02 && p.z < b.hi[2] + 0.02);
  // the distance along a physics ray to the first wall that is really there (through any wall of air), or null
  const wall = (physics, p, d, max) => {
    let past = 0;
    for (let n = 0; n < 4 && past < max; n++) {
      at.copy(p).addScaledVector(d, past);
      const hit = physics.ray(at, d, max - past);
      if (hit == null) return null;
      at.addScaledVector(d, hit);
      if (!air || !air.length || !inAir(at)) return past + hit;
      past += hit + 0.15;
    }
    return null;
  };
  const heads = new WeakMap();
  const headOf = (root) => { if (!heads.has(root)) heads.set(root, root.getObjectByName('Bip01_Head') || root.getObjectByName('Bip01 Head') || null); return heads.get(root); };
  // where to stand in front of them: { dir, d } or null when there is no room for a front shot here
  function place(actor, other) {
    const root = actor.root;
    root.updateMatrixWorld(true);
    eye.copy(eyePoint(root, actor.id));
    // which way the face looks, from the head to the eyes as the body is drawn (in the lift the lead is the camera
    // and the body's own facing can be left behind); the body's facing only if there is no head to ask
    const h = headOf(root);
    if (h) { h.getWorldPosition(o); f.copy(eye).sub(o); f.y = 0; }
    if (!h || f.lengthSq() < 0.0004) { f.set(0, 0, 1).applyQuaternion(root.getWorldQuaternion(q)); f.y = 0; }
    if (f.lengthSq() < 1e-6) return null;
    f.normalize();
    const room = typeof boxes === 'function' ? boxes() : boxes;
    // how far the camera can stand from their eyes along dir: walls (physics rays), the room's boxes, the other lead
    const reach = () => {
      let free = Math.min(NEAR + 0.35, out(eye, dir, room));
      if (actor.physics && actor.physics.ray) {
        lat.set(-dir.z, 0, dir.x);
        for (const [r, u] of LINES) {
          from.copy(eye).addScaledVector(lat, r); from.y += u;
          // a ray from beside the eyes that starts inside a wall they stand against meets it at once: it says nothing
          try { const hit = wall(actor.physics, from, dir, free); if (hit != null && (hit > 0.03 || (r === 0 && u === 0))) free = Math.min(free, hit); } catch { /* no room to ask */ }
        }
      }
      // the other lead, and anyone else about, stays out of the shot's way (physics rays never see people)
      const by = people ? people() || [] : [];
      for (const p of other ? [other, ...by] : by) {
        if (!p || !p.root || p === actor || p.root === actor.root || (p !== other && !p.root.visible)) continue;
        p.root.getWorldPosition(o);
        const dx = o.x - eye.x, dz = o.z - eye.z, along = dx * dir.x + dz * dir.z, off = Math.abs(dz * dir.x - dx * dir.z);
        if (along > 0.05 && off < 0.45) free = Math.min(free, along - 0.35);
      }
      return Math.min(NEAR, free - 0.25);
    };
    let best = null;
    for (const turn of FRONT_ONLY.has(actor.id) ? [0] : TURNS) {
      dir.copy(f).applyAxisAngle(UP, turn);
      const d = reach();
      if (d >= NEAR - 0.01) return { dir: dir.clone(), d, at: eye.clone(), yaw: null };
      if (d >= MIN && (!best || d > best.d + 0.05)) best = { dir: dir.clone(), d, at: eye.clone(), yaw: null };
    }
    // The lead the camera is (first person, in the lift car) faces the buttons, a wall's breadth away. Nobody sees
    // their body, so for the shot it turns to where the car has room, and is turned back after each frame.
    if (!best && !root.visible) {
      const offset = Math.atan2(f.x, f.z) - root.rotation.y;   // where the face points against the body's own turn
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        dir.set(Math.sin(a), 0, Math.cos(a));
        const d = reach();
        if (d >= MIN && (!best || d > best.d + 0.05)) best = { dir: dir.clone(), d, at: eye.clone(), yaw: a - offset };
      }
    }
    return best;
  }

  addEventListener('bat:talkcam', (e) => {
    const m = e.detail || {};
    if (!m.front || !m.actor || !m.actor.root || m.ex === cutEx || busy() || !allow()) { end(); return; }
    let spot = null;
    try { spot = place(m.actor, m.other); } catch { spot = null; }
    if (!spot) { end(); return; }
    shot = { ...spot, actor: m.actor, text: m.text, talk: m.talk, secs: Math.max(1.5, m.secs || 3), ex: m.ex, t0: now() };
    mark(true);
  });

  const keepPos = new THREE.Vector3(), keepQ = new THREE.Quaternion(), look = new THREE.Vector3(), side = new THREE.Vector3();
  const base = post.render;
  post.render = function (...args) {
    const s = shot;
    if (!s) return base.apply(this, args);
    // the line is over, the talk stopped, a film or a pause took the screen, or they walked off: back to the game
    if ((s.talk && s.talk.line !== s.text) || !allow()) { end(); return base.apply(this, args); }
    const root = s.actor.root, shown = root.visible, yaw = root.rotation.y;
    // the lead whose eyes the camera was (the lift car) is seen from the front, turned to where the shot has room
    root.visible = true;
    if (s.yaw != null) { root.rotation.y = s.yaw; root.updateMatrixWorld(true); }
    const back = () => { root.visible = shown; if (s.yaw != null) { root.rotation.y = yaw; root.updateMatrixWorld(true); } };
    let e;
    try { e = eyePoint(root, s.actor.id); } catch { back(); end(); return base.apply(this, args); }
    if (e.distanceTo(s.at) > DRIFT) { back(); end(); return base.apply(this, args); }
    const u = Math.min(1, (now() - s.t0) / s.secs), k = u * u * (3 - 2 * u), d = s.d - CREEP * k;
    const tall = TALL - 0.15 * THREE.MathUtils.clamp((1.0 - d) / 0.4, 0, 1);
    keepPos.copy(camera.position); keepQ.copy(camera.quaternion);
    const fov = camera.fov;
    camera.position.copy(e).addScaledVector(s.dir, d); camera.position.y -= 0.04;
    look.copy(e); look.y -= 0.08;
    camera.lookAt(look);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tall / 2 / d));
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    let undo = null;
    if (light) { side.set(-s.dir.z, 0, s.dir.x); try { undo = light(camera.position, look, side); } catch { undo = null; } }
    try { return base.apply(this, args); } finally {
      if (typeof undo === 'function') undo();
      back();
      camera.position.copy(keepPos); camera.quaternion.copy(keepQ); camera.fov = fov;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    }
  };
  return { get on() { return !!shot; }, end };
}
