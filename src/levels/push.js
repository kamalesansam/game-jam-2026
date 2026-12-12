import * as THREE from 'three';
import { sound } from '../engine/sound.js';
import { dotTexture } from './bursts.js';

// The big push. The player flicks one small thing (a collar clip, a bottle cap, a cork). It tips the smallest thing in a
// line of real objects, each about a third bigger than the one before, and the last and heaviest lands where it stops
// the disaster. Small push, big impact: the theme of the jam played as physics. Every piece is a Jolt rigid body.
//
// setup: { pieces: [{ at: [x, z], size: [thick, height, wide], look, mass? }], dir: [dx, dz], floor, launch: [x, y, z],
//          shot: { look, size, mass }, cam: { pos, look }, shots, pitch?, name, onWin?(at) }
// play(setup) resolves { won, hits } when the player wins, runs out of tries, or leaves.

// What each piece looks like. Shapes are drawn to read as the real thing; the collider is always the piece's box.
const MAT = {
  iron: () => new THREE.MeshStandardMaterial({ color: 0x1d1f22, metalness: 0.6, roughness: 0.45 }),
  rubber: () => new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0, roughness: 0.85 }),
  chrome: () => new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.22 }),
  orange: () => new THREE.MeshStandardMaterial({ color: 0xd2521c, roughness: 0.6 }),
  yellow: () => new THREE.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.55 }),
  blue: () => new THREE.MeshStandardMaterial({ color: 0x1f4f8a, roughness: 0.5, metalness: 0.2 }),
  green: () => new THREE.MeshStandardMaterial({ color: 0x1e3b2a, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85 }),
  cork: () => new THREE.MeshStandardMaterial({ color: 0xa27a4f, roughness: 0.95 }),
  red: () => new THREE.MeshStandardMaterial({ color: 0x8e1d1a, roughness: 0.6 }),
};
const BOOKS = [0x6b2a22, 0x23415f, 0x2e4a32, 0x5a4a2a, 0x3b2d4a, 0x7a5a2a, 0x22303a];
function lookMesh(look, t, h, w, i) {
  const g = new THREE.Group();
  const add = (geo, mat, rot) => { const m = new THREE.Mesh(geo, mat); if (rot) m.rotation.set(...rot); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  if (look === 'plate' || look === 'bumper') {   // a weight plate on its edge, face toward the next one
    const mat = look === 'bumper' ? MAT.rubber() : MAT.iron();
    add(new THREE.CylinderGeometry(h / 2, h / 2, t, 40), mat, [0, 0, Math.PI / 2]);
    add(new THREE.CylinderGeometry(h * 0.09, h * 0.09, t * 1.15, 20), MAT.chrome(), [0, 0, Math.PI / 2]);
    add(new THREE.TorusGeometry(h * 0.42, t * 0.18, 8, 40), mat, [0, Math.PI / 2, 0]);
  } else if (look === 'tyre') {
    add(new THREE.TorusGeometry(h * 0.36, h * 0.14, 14, 36), MAT.rubber(), [0, Math.PI / 2, 0]);
  } else if (look === 'barrel') {   // an oil drum on its end
    add(new THREE.CylinderGeometry(w / 2, w / 2, h, 32), MAT.blue());
    for (const y of [-0.28, 0, 0.28]) add(new THREE.TorusGeometry(w / 2, 0.012, 6, 32), MAT.blue(), [Math.PI / 2, 0, 0]).position.y = y * h;
  } else if (look === 'bottle') {
    add(new THREE.CylinderGeometry(w / 2, w / 2, h * 0.7, 20), MAT.green()).position.y = -h * 0.15;
    add(new THREE.CylinderGeometry(w * 0.16, w / 2, h * 0.3, 20), MAT.green()).position.y = h * 0.35;
  } else if (look === 'can' || look === 'cap') {
    add(new THREE.CylinderGeometry(w / 2, w / 2, h, 20), look === 'cap' ? MAT.red() : MAT.chrome());
  } else if (look === 'sign') {   // a folded wet-floor sign
    add(new THREE.BoxGeometry(t, h, w), MAT.yellow());
  } else if (look === 'pack') {   // an empty juice carton on its end
    add(new THREE.BoxGeometry(t, h, w), new THREE.MeshStandardMaterial({ color: 0xb8241c, roughness: 0.5 }));
  } else if (look === 'crate') {
    add(new THREE.BoxGeometry(t, h, w), MAT.orange());
  } else if (look === 'book') {
    add(new THREE.BoxGeometry(t, h, w), new THREE.MeshStandardMaterial({ color: BOOKS[i % BOOKS.length], roughness: 0.7 }));
    const pages = add(new THREE.BoxGeometry(t * 0.86, h * 0.94, w * 0.04), new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: 0.9 }));
    pages.position.z = w * 0.49;
  } else if (look === 'cork') {
    add(new THREE.CylinderGeometry(w / 2, w / 2 * 0.9, h, 16), MAT.cork());
  } else if (look === 'clip') {   // a spring collar clip off a barbell
    add(new THREE.TorusGeometry(h * 0.35, h * 0.1, 8, 20), MAT.chrome(), [0, Math.PI / 2, 0]);
  } else add(new THREE.BoxGeometry(t, h, w), MAT.iron());
  return g;
}

export function makePush({ play, scene, camera, bursts, root = document.body }) {
  const physics = play.physics;
  const ui = document.createElement('div'); ui.id = 'push'; ui.hidden = true;
  ui.innerHTML = '<p class="name"></p><p class="combo"></p><p class="big"></p><div class="power"><i></i></div><p class="how"></p><p class="shots"></p>';
  root.appendChild(ui);
  const $ = (c) => ui.querySelector(c);
  const aimDots = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(28 * 3), 3)),
    new THREE.PointsMaterial({ map: dotTexture(), size: 0.035, color: new THREE.Color(2.4, 2.0, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  aimDots.frustumCulled = false; aimDots.visible = false; scene.add(aimDots);
  const TRAIL = 30, trailPos = new Float32Array(TRAIL * 3);
  const trail = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(trailPos, 3)),
    new THREE.PointsMaterial({ map: dotTexture(), size: 0.025, color: new THREE.Color(3, 2.6, 1.8), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  trail.frustumCulled = false; trail.visible = false; scene.add(trail);

  const tq = new THREE.Quaternion(), tp = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  // a work light over the line while it is played, so the pieces read in a dark room
  const lamp = new THREE.PointLight(0xffe2b8, 0, 5, 1.6); scene.add(lamp);
  const hidden = [];
  const built = new Map();
  let run = null;

  function build(setup) {
    if (built.has(setup)) return built.get(setup);
    const d = new THREE.Vector3(setup.dir[0], 0, setup.dir[1]).normalize();
    const yaw = Math.atan2(-d.z, d.x), q = new THREE.Quaternion().setFromAxisAngle(Y, yaw);   // local x runs along the line
    const pieces = setup.pieces.map((p, i) => {
      const [t, h, w] = p.size;
      const mesh = lookMesh(p.look, t, h, w, i); scene.add(mesh);
      const start = new THREE.Vector3(p.at[0], setup.floor + h / 2 + 0.002, p.at[1]);
      const body = physics.addBody([t / 2, h / 2, w / 2], start.toArray(), [q.x, q.y, q.z, q.w], { mass: p.mass ?? Math.max(0.01, t * h * w * 900), friction: 0.8, restitution: 0.05, damping: 0.02, spin: 0.05 });
      physics.hold(body);
      return { i, mesh, body, start, q: q.clone(), h, hit: false, glow: 0 };
    });
    const sh = setup.shot, s = sh.size;
    const cube = { mesh: lookMesh(sh.look, s, s, s, 0) };
    cube.body = physics.addBody([s / 2, s / 2, s / 2], [0, -40, 0], [0, 0, 0, 1], { mass: sh.mass || 0.05, friction: 0.6, restitution: 0.2 });
    physics.hold(cube.body); scene.add(cube.mesh); cube.mesh.visible = false;
    const b = { pieces, cube, dir: d };
    built.set(setup, b); sync(b);
    return b;
  }
  function sync(b) {
    for (const p of b.pieces) { physics.pose(p.body, tp, tq); p.mesh.position.copy(tp); p.mesh.quaternion.copy(tq); }
    physics.pose(b.cube.body, tp, tq); b.cube.mesh.position.copy(tp); b.cube.mesh.quaternion.copy(tq);
  }
  function resetPieces(b) {
    for (const p of b.pieces) { physics.put(p.body, p.start, p.q); physics.hold(p.body); p.hit = false; }
    physics.put(b.cube.body, new THREE.Vector3(0, -40, 0), new THREE.Quaternion()); physics.hold(b.cube.body); b.cube.mesh.visible = false;
    sync(b);
  }
  const tipOf = (p) => { physics.pose(p.body, tp, tq); up.set(0, 1, 0).applyQuaternion(tq); return 1 - Math.abs(up.y); };
  function velocity() {
    const sp = 0.7 + run.aim.power * 3.4, d = run.b.dir.clone().applyAxisAngle(Y, run.aim.yaw);
    return new THREE.Vector3(d.x * sp * Math.cos(run.aim.pitch), sp * Math.sin(run.aim.pitch), d.z * sp * Math.cos(run.aim.pitch));
  }
  function drawAim() {
    const a = aimDots.geometry.attributes.position, v = velocity(), p0 = new THREE.Vector3().fromArray(run.setup.launch);
    for (let i = 0; i < 28; i++) { const t = i * 0.03; a.setXYZ(i, p0.x + v.x * t, Math.max(run.setup.floor + 0.01, p0.y + v.y * t - 4.9 * t * t), p0.z + v.z * t); }
    a.needsUpdate = true; aimDots.visible = true;
    $('.power i').style.transform = `scaleY(${run.aim.power.toFixed(3)})`;
  }
  function say(bigText, comboText = '') {
    const big = $('.big'); big.textContent = bigText; big.classList.remove('pop'); void big.offsetWidth; if (bigText) big.classList.add('pop');
    if (comboText !== null) $('.combo').textContent = comboText;
  }
  const tries = () => { $('.shots').textContent = `${run.setup.shotName || 'Tries'} left: ${run.shots}`; };
  function aimAgain() {
    resetPieces(run.b); run.phase = 'aim'; run.pulling = false; run.hits = 0; run.landed = false; run.camLook.fromArray(run.setup.cam.look);
    play.cinema = { pos: run.setup.cam.pos, look: run.setup.cam.look }; say('', ''); $('.how').textContent = 'Hold the left mouse button, pull back to set the power, move sideways to aim. Let go to flick.';
  }

  const api = {
    get active() { return !!run; },
    build(setup) { build(setup); },
    reset(setup) { const b = built.get(setup); if (b) resetPieces(b); },
    play(setup) {
      const b = build(setup);
      return new Promise((resolve) => {
        run = { setup, b, phase: 'aim', aim: { yaw: 0, pitch: setup.pitch ?? 0.2, power: 0.35 }, pulling: false, shots: setup.shots || 3, resolve, t: 0, hits: 0, still: 0, camLook: new THREE.Vector3(), slowUntil: 0, shake: 0 };
        ui.hidden = false; $('.name').textContent = setup.name || 'The big push'; tries(); aimAgain();
        const a = b.pieces[0].start, z = b.pieces[b.pieces.length - 1].start;
        lamp.position.set((a.x + z.x) / 2, setup.floor + 1.3, (a.z + z.z) / 2); lamp.intensity = setup.lamp ?? 6;
        for (const o of setup.hide ? setup.hide() : []) if (o.visible) { o.visible = false; hidden.push(o); }
        play.onLook = (dx, dy) => {
          if (!run || run.phase !== 'aim' || !play.input.dragging) return;
          run.pulling = true; run.aim.power = Math.min(1, Math.max(0, run.aim.power + dy * 0.0035)); run.aim.yaw = Math.max(-0.45, Math.min(0.45, run.aim.yaw - dx * 0.0016));
        };
      });
    },
    // once a frame, real seconds
    update(dt, reduced = false) {
      for (const b of built.values()) sync(b);
      if (!run) return;
      const { b, setup } = run;
      if (play.input.hit('KeyQ')) { api.finish(false, true); return; }   // Q walks away from it (Esc is the page's pause)
      if (run.phase === 'aim') {
        drawAim();
        if (run.pulling && !play.input.dragging) {   // let go: flick
          run.pulling = false; run.phase = 'fly'; run.t = 0; run.still = 0; aimDots.visible = false;
          for (const p of b.pieces) physics.release(p.body);
          physics.put(b.cube.body, new THREE.Vector3().fromArray(setup.launch), new THREE.Quaternion());
          physics.release(b.cube.body, velocity().toArray(), [Math.random() * 10, Math.random() * 10, Math.random() * 10]);
          b.cube.mesh.visible = true; trail.visible = true; trailPos.fill(-99);
          run.shots -= 1; tries(); say('', ''); $('.how').textContent = ''; sound.play('send');
        }
        return;
      }
      if (run.phase === 'wait') return;
      run.t += dt * play.timeScale;
      physics.pose(b.cube.body, tp, tq);
      trailPos.copyWithin(3, 0, (TRAIL - 1) * 3); trailPos[0] = tp.x; trailPos[1] = tp.y; trailPos[2] = tp.z; trail.geometry.attributes.position.needsUpdate = true;
      let moving = 0, lead = null, leadSpeed = 0;
      const n = b.pieces.length;
      for (const p of b.pieces) {
        const sp = physics.speed(p.body);
        if (sp > 0.05) moving++;
        if (sp > leadSpeed) { leadSpeed = sp; lead = p; }
        if (!p.hit && sp > 0.15) {   // knocked: the chain grows
          p.hit = true; run.hits++;
          physics.pose(p.body, tp, tq); tp.y += p.h * 0.45;
          const k = p.i / Math.max(1, n - 1);
          bursts.burst(tp, 8 + Math.round(k * 60), 0.5 + k * 2.0, 0xffe0b0, { life: 0.6 });
          bursts.dust(tp, 6 + Math.round(k * 50), 0.3 + k * 0.9);
          sound.play(p.i < 2 ? 'early' : p.i < n - 2 ? 'toaster' : 'tray', 0.35 + k * 0.65);
          run.shake = Math.max(run.shake, 0.003 + k * 0.025);
          $('.combo').textContent = `Chain ×${run.hits}`; $('.combo').style.fontSize = `${26 + run.hits * 6}px`;
          if (p.i === 0 && !reduced) { play.timeScale = 0.3; run.slowUntil = run.t + 0.25; }
        }
      }
      const last = b.pieces[n - 1];
      if (last.hit && !run.landed && tipOf(last) > (setup.tip ?? 0.6)) {   // the last and heaviest lands: the big impact
        run.landed = true; physics.pose(last.body, tp, tq);
        bursts.impact(tp, 1.2); sound.play('crash'); sound.play('bang');
        run.shake = 0.07;
        if (!reduced) { play.timeScale = 0.22; run.slowUntil = run.t + 0.4; }
        say('BIG IMPACT', null);
        if (setup.onLand) setup.onLand(tp.clone());
      }
      if (run.slowUntil && run.t > run.slowUntil) { play.timeScale = 1; run.slowUntil = 0; }
      if (lead && leadSpeed > 0.08) { physics.pose(lead.body, tp, tq); run.camLook.lerp(tp, Math.min(1, dt * 3)); }
      const from = new THREE.Vector3().fromArray(setup.cam.pos).sub(new THREE.Vector3().fromArray(setup.cam.look));
      const pos = run.camLook.clone().add(from.multiplyScalar(0.9));
      if (run.shake > 0 && !reduced) { pos.x += (Math.random() - 0.5) * run.shake; pos.y += (Math.random() - 0.5) * run.shake; run.shake = Math.max(0, run.shake - dt * 0.12); }
      play.cinema = { pos: pos.toArray(), look: run.camLook.toArray() };
      run.still = moving === 0 && physics.speed(b.cube.body) < 0.05 ? run.still + dt : 0;
      if ((run.still > 0.6 && run.t > 0.8) || run.t > 8) {
        play.timeScale = 1; trail.visible = false;
        if (run.landed) return api.finish(true);
        if (run.shots <= 0) return api.finish(false);
        say(run.hits ? 'So close' : 'Missed', `Chain ×${run.hits}. Try again.`); $('.combo').style.fontSize = '';
        run.phase = 'wait'; setTimeout(() => { if (run) aimAgain(); }, 1400);
      }
    },
    finish(won, left = false) {
      const r = run; if (!r) return;
      run = null; play.onLook = null; play.timeScale = 1; aimDots.visible = false; trail.visible = false; play.cinema = null;
      lamp.intensity = 0; for (const o of hidden.splice(0)) o.visible = true;
      if (!won) resetPieces(r.b);
      say(won ? 'BIG IMPACT' : left ? '' : 'Out of tries', won ? `${r.setup.small || 'One small flick'}. Chain ×${r.hits}.` : left ? '' : 'Walk back to it and press E to try again.');
      $('.how').textContent = '';
      setTimeout(() => { if (!run) { ui.hidden = true; $('.combo').style.fontSize = ''; } }, left ? 0 : 2400);
      r.resolve({ won, hits: r.hits, left });
    },
    cancel() { if (run) api.finish(false, true); },
  };
  return api;
}

// Stand pieces in a line from start [x, z] along dir [dx, dz]: each one's gap is set from the one before it, so a
// falling piece reaches the next one about two thirds of the way up. specs: [{ size: [thick, height, wide], look, mass? }]
export function line(start, dir, specs, reach = 0.62) {
  const n = Math.hypot(dir[0], dir[1]), dx = dir[0] / n, dz = dir[1] / n;
  let d = 0;
  return specs.map((p, i) => {
    if (i) { const a = specs[i - 1]; d += a.size[0] / 2 + p.size[0] / 2 + Math.max(0.02, a.size[1] * reach - a.size[0]); }
    return { ...p, at: [start[0] + dx * d, start[1] + dz * d] };
  });
}
