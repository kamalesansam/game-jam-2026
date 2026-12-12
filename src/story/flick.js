import * as THREE from 'three';
import { sound } from '../engine/sound.js';

// Small push, big impact. The player flicks one sugar cube; it tips the smallest thing in a line of kitchen things, and
// each thing is about a third bigger than the one before, so a 3 cm cube ends by bringing down something many times its
// size (domino amplification, the theme of the jam played as physics). Every piece is a Jolt rigid body.
//
// A setup: { pieces: [{ at: [x, z], h, look }], dir: [dx, dz], top, launch: [x, y, z], cam: { pos, look },
//            goal(state) -> bool, shots, ready?() }
// play() resolves { won, hits } when the player wins, runs out of shots, or leaves (Esc pauses the level as usual).
const LOOKS = {
  sugar: { color: '#f4f1ea', label: '' },
  match: { color: '#c8402f', label: 'MATCHES', ink: '#f6e7c8' },
  tea: { color: '#2f6b4f', label: 'TEA', ink: '#f1e6c9' },
  spice: { color: '#b5651d', label: 'CUMIN', ink: '#fff3dd' },
  tin: { color: '#9aa3ad', label: 'BEANS', ink: '#1d2a3a', metal: true },
  cocoa: { color: '#5a3a2a', label: 'COCOA', ink: '#f3d9a6' },
  oats: { color: '#e3c27a', label: 'OATS', ink: '#5a3b12' },
  book: { color: '#244a7a', label: 'RECIPES', ink: '#f0e8d8' },
  cereal: { color: '#d8392b', label: 'CRUNCH', ink: '#fff6d8' },
  tray: { color: '#c9ccd1', label: '', metal: true },
  board: { color: '#9a6a3c', label: '', wood: true },
  block: { color: '#6e4a2c', label: '', wood: true },
};
const labelTex = new Map();
function texFor(look) {
  if (labelTex.has(look)) return labelTex.get(look);
  const L = LOOKS[look] || LOOKS.tea, c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = L.color; g.fillRect(0, 0, 128, 256);
  if (L.wood) { for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(60,35,15,${0.08 + Math.random() * 0.12})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const x = Math.random() * 128; g.moveTo(x, 0); g.bezierCurveTo(x + 8, 80, x - 8, 170, x + 4, 256); g.stroke(); } }
  if (L.label) {
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, 86, 128, 84);
    g.save(); g.translate(64, 128); g.rotate(-Math.PI / 2); g.fillStyle = L.ink; g.font = '700 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(L.label, 0, 0, 220); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; labelTex.set(look, t); return t;
}

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// a pool of particles: sparks (additive, bright) and dust (soft, grey)
function makeBursts(scene, dot) {
  const N = 900, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), live = [];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: dot, size: 0.035, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pts.frustumCulled = false; scene.add(pts);
  const tmp = new THREE.Color();
  return {
    burst(at, n, speed, color, up = 1) {
      for (let i = 0; i < n && live.length < N; i++) {
        const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.1, s = speed * (0.3 + Math.random() * 0.7);
        live.push({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * s * (1 - e * 0.5), vy: s * e * up, vz: Math.sin(a) * s * (1 - e * 0.5), age: 0, life: 0.4 + Math.random() * 0.7, c: tmp.set(color).clone() });
      }
    },
    update(dt) {
      for (const p of live) { p.age += dt; p.vy -= 6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.93 && p.vy < 0) { p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } }
      for (let i = live.length - 1; i >= 0; i--) if (live[i].age > live[i].life) live.splice(i, 1);
      for (let i = 0; i < N; i++) {
        const p = live[i];
        if (!p) { pos[i * 3 + 1] = -99; continue; }
        const k = 1 - p.age / p.life;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        col[i * 3] = p.c.r * k; col[i * 3 + 1] = p.c.g * k; col[i * 3 + 2] = p.c.b * k;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    },
    clear() { live.length = 0; },
  };
}

export function makeFlick({ play, scene, camera, root = document.body }) {
  const physics = play.physics, dot = softDot();
  const bursts = makeBursts(scene, dot);
  const ui = document.createElement('div'); ui.id = 'flick'; ui.hidden = true;
  ui.innerHTML = '<p class="combo"></p><p class="big"></p><div class="power"><i></i></div><p class="shots"></p>';
  root.appendChild(ui);
  const combo = ui.querySelector('.combo'), big = ui.querySelector('.big'), powerBar = ui.querySelector('.power i'), shotsEl = ui.querySelector('.shots');
  // the aim: dots along the path the cube will take
  const aimDots = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3)),
    new THREE.PointsMaterial({ map: dot, size: 0.03, color: new THREE.Color(2.4, 2.0, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  aimDots.frustumCulled = false; aimDots.visible = false; scene.add(aimDots);
  // the cube's trail
  const TRAIL = 30, trailPos = new Float32Array(TRAIL * 3);
  const trail = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(trailPos, 3)),
    new THREE.PointsMaterial({ map: dot, size: 0.02, color: new THREE.Color(3, 2.6, 1.8), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  trail.frustumCulled = false; trail.visible = false; scene.add(trail);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2, 1.2), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  ring.rotation.x = -Math.PI / 2; scene.add(ring);

  const tq = new THREE.Quaternion(), tp = new THREE.Vector3(), up = new THREE.Vector3();
  const built = new Map();   // setup -> { pieces, cube }
  let run = null;

  function build(setup) {
    if (built.has(setup)) return built.get(setup);
    const d = new THREE.Vector3(setup.dir[0], 0, setup.dir[1]).normalize();
    const yaw = Math.atan2(-d.z, d.x), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const pieces = setup.pieces.map((p, i) => {
      const t = Math.max(0.012, p.h * (p.thick || 0.22)), w = p.h * (p.wide || 0.6);
      const mat = new THREE.MeshStandardMaterial({ map: texFor(p.look), roughness: LOOKS[p.look]?.metal ? 0.3 : 0.65, metalness: LOOKS[p.look]?.metal ? 0.8 : 0, emissive: new THREE.Color(0xffb060), emissiveIntensity: 0 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(t, p.h, w), mat);
      mesh.castShadow = true; scene.add(mesh);
      const start = new THREE.Vector3(p.at[0], setup.top + p.h / 2 + 0.001, p.at[1]);
      const density = p.look === 'board' || p.look === 'block' ? 650 : 380;
      const body = physics.addBody([t / 2, p.h / 2, w / 2], start.toArray(), [q.x, q.y, q.z, q.w], { mass: Math.max(0.004, t * p.h * w * density), friction: 0.9, restitution: 0.05, damping: 0.02, spin: 0.05 });
      physics.hold(body);
      return { i, mesh, body, start, q: q.clone(), h: p.h, hit: false, glow: 0 };
    });
    const s = 0.016;
    const cube = { mesh: new THREE.Mesh(new THREE.BoxGeometry(s * 2, s * 2, s * 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, emissive: new THREE.Color(1, 0.9, 0.7), emissiveIntensity: 0.6 })) };
    cube.body = physics.addBody([s, s, s], [0, -40, 0], [0, 0, 0, 1], { mass: 0.02, friction: 0.6, restitution: 0.2 });
    physics.hold(cube.body); scene.add(cube.mesh); cube.mesh.visible = false;
    const b = { pieces, cube, dir: d, axis: new THREE.Vector3(0, 1, 0).cross(d) };
    built.set(setup, b); sync(b);
    return b;
  }
  function sync(b) {
    for (const p of b.pieces) { physics.pose(p.body, tp, tq); p.mesh.position.copy(tp); p.mesh.quaternion.copy(tq); }
    physics.pose(b.cube.body, tp, tq); b.cube.mesh.position.copy(tp); b.cube.mesh.quaternion.copy(tq);
  }
  function resetPieces(b) {
    for (const p of b.pieces) { physics.put(p.body, p.start, p.q); physics.hold(p.body); p.hit = false; p.glow = 0; p.mesh.material.emissiveIntensity = 0; }
    physics.put(b.cube.body, new THREE.Vector3(0, -40, 0), new THREE.Quaternion()); physics.hold(b.cube.body); b.cube.mesh.visible = false;
    sync(b);
  }
  // state the goal tests read: each piece's centre, and how far it has tipped (0 standing, 1 flat)
  function state(b) {
    return b.pieces.map((p) => { physics.pose(p.body, tp, tq); up.set(0, 1, 0).applyQuaternion(tq); return { pos: tp.clone(), tip: 1 - Math.abs(up.y) }; });
  }
  function velocity(aim, setup) {
    const sp = 0.6 + aim.power * 3.2, d = run.b.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), aim.yaw);
    return new THREE.Vector3(d.x * sp * Math.cos(aim.pitch), sp * Math.sin(aim.pitch), d.z * sp * Math.cos(aim.pitch));
  }
  function drawAim() {
    const a = aimDots.geometry.attributes.position, v = velocity(run.aim, run.setup), p0 = new THREE.Vector3().fromArray(run.setup.launch);
    for (let i = 0; i < 24; i++) { const t = i * 0.025; a.setXYZ(i, p0.x + v.x * t, Math.max(run.setup.top + 0.01, p0.y + v.y * t - 4.9 * t * t), p0.z + v.z * t); }
    a.needsUpdate = true; aimDots.visible = true;
    powerBar.style.transform = `scaleY(${run.aim.power.toFixed(3)})`;
  }
  // the camera: the setup's shot, turned and tilted by the mouse and zoomed by the wheel
  function view(look, k = 1) {
    const s0 = run.setup.cam, o = new THREE.Vector3().fromArray(s0.pos).sub(new THREE.Vector3().fromArray(s0.look));
    const r = o.length() * run.orbit.zoom * k, yaw = Math.atan2(o.x, o.z) + run.orbit.yaw, pitch = Math.max(0.05, Math.min(1.35, Math.asin(o.y / o.length()) + run.orbit.pitch));
    return { pos: [look.x + r * Math.cos(pitch) * Math.sin(yaw), look.y + r * Math.sin(pitch), look.z + r * Math.cos(pitch) * Math.cos(yaw)], look: look.toArray() };
  }
  const onWheel = (e) => { if (run) run.orbit.zoom = Math.max(0.45, Math.min(1.8, run.orbit.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); };
  window.addEventListener('wheel', onWheel, { passive: true });
  // the 'try again' pause between shots: kept so a cancel or a new night can stop it before it resets the pieces
  let retry = null;
  const stopRetry = () => { if (retry) { clearTimeout(retry); retry = null; } };
  function say(bigText, comboText = '') {
    big.textContent = bigText; big.classList.remove('pop'); void big.offsetWidth; if (bigText) big.classList.add('pop');
    if (comboText !== null) combo.textContent = comboText;
  }

  const api = {
    get active() { return !!run; },
    // reset a setup's pieces to standing (a new night)
    reset(setup) { stopRetry(); const b = built.get(setup); if (b) resetPieces(b); },
    build(setup) { return build(setup); },
    // show or hide a line (a hidden line is parked under the floor, out of everything's way; reset() stands it up again)
    show(setup, on) {
      const b = build(setup);
      for (const p of b.pieces) { p.mesh.visible = on; if (!on) { physics.put(p.body, new THREE.Vector3(p.start.x, -50 - p.i, p.start.z), p.q); physics.hold(p.body); } }
      if (on) resetPieces(b);
    },
    play(setup) {
      const b = build(setup); resetPieces(b);
      return new Promise((resolve) => {
        run = { setup, b, phase: 'aim', aim: { yaw: 0, pitch: setup.pitch ?? 0.22, power: 0.35 }, pulling: false, shots: setup.shots || 3, resolve, t: 0, hits: 0, still: 0, camLook: new THREE.Vector3().fromArray(setup.cam.look), slowUntil: 0, shake: 0, orbit: { yaw: 0, pitch: 0, zoom: 1 } };
        ui.hidden = false; shotsEl.textContent = `Sugar cubes: ${run.shots}`;
        play.onLook = (dx, dy) => {
          if (!run) return;
          // the mouse alone looks around the line; held down (while aiming) it aims
          if (!play.input.dragging || run.phase !== 'aim') { run.orbit.yaw -= dx * 0.004; run.orbit.pitch = Math.max(-0.5, Math.min(0.7, run.orbit.pitch - dy * 0.003)); return; }
          { run.pulling = true; run.aim.power = Math.min(1, Math.max(0, run.aim.power + dy * 0.0035)); run.aim.yaw = Math.max(-0.5, Math.min(0.5, run.aim.yaw - dx * 0.0018)); }
        };
        play.cinema = view(run.camLook);
        say('', 'Move the mouse to look around. Hold the left button and pull back to aim and set the power, let go to flick. Scroll to zoom.');
      });
    },
    // called once a frame (real seconds) while running
    update(dt, reduced = false) {
      bursts.update(dt * play.timeScale);
      if (ring.material.opacity > 0) { ring.material.opacity = Math.max(0, ring.material.opacity - dt * 1.4); ring.scale.multiplyScalar(1 + dt * 2.5); }
      for (const b of built.values()) sync(b);
      if (!run) return;
      const { b, setup } = run;
      if (run.phase === 'aim') {
        drawAim(); play.cinema = view(run.camLook);
        if ((run.pulling && !play.input.dragging) || run.fireNow) {   // let go: flick
          run.pulling = false; run.fireNow = false; run.phase = 'fly'; run.t = 0; run.still = 0; aimDots.visible = false;
          for (const p of b.pieces) physics.release(p.body);
          const v = velocity(run.aim, setup);
          physics.put(b.cube.body, new THREE.Vector3().fromArray(setup.launch), new THREE.Quaternion());
          physics.release(b.cube.body, v.toArray(), [Math.random() * 8, Math.random() * 8, Math.random() * 8]);
          b.cube.mesh.visible = true; trail.visible = true; trailPos.fill(-99);
          run.shots -= 1; shotsEl.textContent = `Sugar cubes: ${run.shots}`;
          say('', ''); sound.play('send');
        }
        return;
      }
      // flying and falling
      run.t += dt * play.timeScale;
      // the cube's trail
      physics.pose(b.cube.body, tp, tq);
      trailPos.copyWithin(3, 0, (TRAIL - 1) * 3); trailPos[0] = tp.x; trailPos[1] = tp.y; trailPos[2] = tp.z; trail.geometry.attributes.position.needsUpdate = true;
      let moving = 0, lead = null, leadSpeed = 0;
      for (const p of b.pieces) {
        const sp = physics.speed(p.body);
        if (sp > 0.05) moving++;
        if (sp > leadSpeed) { leadSpeed = sp; lead = p; }
        if (!p.hit && sp > 0.06) {   // this one has been knocked: the chain grows
          p.hit = true; run.hits++; p.glow = 1;
          // a knock always tips it forward: the falling piece, not the push, brings down the next one
          // (a kick about its front bottom edge, so it rocks over instead of sliding)
          const w = 1.0 * Math.sqrt(9.81 / p.h), v = (w * p.h) / 2;
          physics.release(p.body, [b.dir.x * v, 0, b.dir.z * v], [b.axis.x * w, 0, b.axis.z * w]);
          physics.pose(p.body, tp, tq); tp.y += p.h * 0.5;
          const k = p.i / (b.pieces.length - 1);
          bursts.burst(tp, 10 + Math.round(k * 70), 0.6 + k * 2.2, k > 0.6 ? 0xffc070 : 0xffe9c0);
          bursts.burst(tp, 6 + Math.round(k * 40), 0.3 + k * 0.8, 0x8a8072, 0.6);
          sound.play(p.i < 3 ? 'early' : p.i < 6 ? 'box' : 'tray', 0.35 + k * 0.65);
          run.shake = Math.max(run.shake, 0.004 + k * 0.03);
          combo.textContent = `${'Chain'} ×${run.hits}`; combo.style.fontSize = `${28 + run.hits * 7}px`;
          if (p.i === 0 && !reduced) { play.timeScale = 0.3; run.slowUntil = run.t + 0.25; }
        }
        if (p.glow > 0) { p.glow = Math.max(0, p.glow - dt * 1.5); p.mesh.material.emissiveIntensity = p.glow * 0.8; }
      }
      // the last piece lands: the big impact
      const last = b.pieces[b.pieces.length - 1];
      if (last.hit && !run.landed && state(b)[last.i].tip > 0.85) {
        run.landed = true; physics.pose(last.body, tp, tq);
        bursts.burst(tp, 160, 3.2, 0xffb050); bursts.burst(tp, 90, 1.4, 0x9a8f80, 0.5);
        ring.position.set(tp.x, setup.top + 0.01, tp.z); ring.scale.setScalar(0.1); ring.material.opacity = 1;
        sound.play('tray'); sound.play('box', 0.9); run.shake = 0.06;
        if (!reduced) { play.timeScale = 0.25; run.slowUntil = run.t + 0.35; }
        say('BIG IMPACT', null);
        if (setup.impact) setup.impact(tp.clone());
      }
      if (run.slowUntil && run.t > run.slowUntil) { play.timeScale = 1; run.slowUntil = 0; }
      // the camera rides along with the fastest piece
      if (lead && leadSpeed > 0.08) { physics.pose(lead.body, tp, tq); run.camLook.lerp(tp, Math.min(1, dt * 3)); }
      const pos = new THREE.Vector3().fromArray(view(run.camLook, 0.85).pos);
      if (run.shake > 0 && !reduced) { pos.x += (Math.random() - 0.5) * run.shake; pos.y += (Math.random() - 0.5) * run.shake; run.shake = Math.max(0, run.shake - dt * 0.12); }
      play.cinema = { pos: pos.toArray(), look: run.camLook.toArray() };
      // settled?
      run.still = moving === 0 && physics.speed(b.cube.body) < 0.05 ? run.still + dt : 0;
      if ((run.still > 0.6 && run.t > 0.8) || run.t > 7) {
        play.timeScale = 1; trail.visible = false;
        if (setup.goal(state(b))) return api.finish(true);
        if (run.shots <= 0) return api.finish(false);
        say(run.hits ? 'So close' : 'Missed', `Chain ×${run.hits}. Try again.`); combo.style.fontSize = '';
        const mine = run; run.phase = 'wait'; stopRetry(); retry = setTimeout(() => { retry = null; if (run !== mine) return; resetPieces(b); run.phase = 'aim'; run.hits = 0; run.landed = false; run.camLook.fromArray(setup.cam.look); play.cinema = view(run.camLook); say('', 'Pull back and let go.'); }, 1400);
      }
    },
    finish(won) {
      stopRetry(); const r = run; if (!r) return;
      run = null; play.onLook = null; play.timeScale = 1; aimDots.visible = false; trail.visible = false;
      say(won ? 'BIG IMPACT' : 'Out of sugar', won ? `One sugar cube. Chain ×${r.hits}.` : 'Come back and try again.');
      setTimeout(() => { if (!run) { ui.hidden = true; combo.style.fontSize = ''; } }, 2200);
      r.resolve({ won, hits: r.hits });
    },
    // for tests: flick now with this aim
    fire(aim = {}) { if (run && run.phase === 'aim') { Object.assign(run.aim, aim); run.fireNow = true; } },
    // leave without finishing (a new night, the level stopping)
    cancel() { stopRetry(); if (run) { const r = run; run = null; play.onLook = null; play.timeScale = 1; aimDots.visible = false; trail.visible = false; ui.hidden = true; r.resolve({ won: false, hits: 0, cancelled: true }); } },
    // the level is going away for good: stop listening to the wheel
    dispose() { api.cancel(); window.removeEventListener('wheel', onWheel); },
  };
  return api;
}
