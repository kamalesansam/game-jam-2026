import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from './hud.js';
import { sound } from '../engine/sound.js';

// Mission 1, the cafe kitchen. Spec: docs/specs/mission-1-kitchen.md.
// The chain is scripted: every pose is a function of the chain clock, so it is the same on every run and can run backwards.
export const T = {
  card: 5, read: 40, strip: 1.2, toaster: 1.35, skillet: 2.3, lever: 3.6, surge: 1.5, breaker: 3.7, peg: 4.8, freeze: 5.35,
  leverOpen: 2.9, breakerOpen: 3.0, together: 1.0, cutHold: 0.6, partnerDelay: 0.2, reach: 0.9, facing: Math.PI / 3,
};
const TEXT = {
  card1: '11:08 PM. The cafe kitchen.', card2: 'Grace is closing up. She has done this round a thousand times.',
  keys: 'W A S D to walk. Hold Shift to see the thread. Q sends your partner to a knot. E cuts a knot when it glows.',
  tipSight: 'Hold Shift to see the thread.', tipKnots: 'A thread has two strands. Cut both knots in the same second.',
  tipLive: 'Stand by a knot. Press E when it glows, not before.',
  saved: 'Grace never looked up.', early: 'Too soon. The knot slipped.', one: 'One strand cut. The other held.',
  nobody: 'Nobody was at the knots.', again: 'One more try. Press R.', lost: 'The thread reached Grace.', lostSmall: 'Press R to start the night again. M goes to the menu.',
  next: 'The thread has not stopped. Follow it. Press M for the menu.', paused: 'Paused', pausedSmall: 'Press Esc to resume. R restarts the mission. M goes to the menu.',
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const V = (a) => new THREE.Vector3().fromArray(a);

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export async function makeKitchenMission({ room, play, scene, camera, renderer, cameras }) {
  const s = room.data.spots, isl = room.data.island;
  const hud = makeHud(camera);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = { get matches() { return media.matches || !!st.calm; } };
  const dot = softDot();

  // ------------------------------------------------------------ people
  const player = play.player;
  const mk = async (name, at, tint) => {
    const a = new Actor(name, play.physics, at[0], at[2]);
    const p = await loadPerson(name, tint); a.setModel(p.model, p.clips);
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk('partner', s.start_b, '#9fb6d8');
  const grace = await mk('grace', s.mat, '#d8a48a');
  grace.ghost = true;

  // ------------------------------------------------------------ things the chain moves
  const P = room.props, parts = room.parts;
  const rest = new Map();
  const keep = (o) => { if (o) rest.set(o, { p: o.position.clone(), q: o.quaternion.clone(), parent: o.parent }); return o; };
  const reset = (o) => { const r = rest.get(o); if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } };
  // the rack and everything that hangs from it move as one, about the ring on the peg
  const rackPivot = new THREE.Group(); rackPivot.position.fromArray(s.ring); room.group.add(rackPivot);
  room.group.updateMatrixWorld(true);
  const key = room.lights.key;
  for (const o of [P.pot_rack, P.pan_a, P.pan_b, P.pendant, parts.bridle, room.bulb, key, key.target, room.lights.rack_glow, room.cone]) if (o) rackPivot.attach(o);
  [P.bead, P.skillet, parts.tray, parts.lever, parts.peg, parts.breaker_handle, rackPivot].forEach(keep);
  const keyPower = key.intensity;

  const pts = (n, size, color, additive) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ map: dot, size, color, transparent: true, depthWrite: false, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }));
    m.frustumCulled = false; room.group.add(m); return m;
  };
  const steam = pts(70, 0.34, 0xcfd6e2, false);
  const sparks = pts(40, 0.05, new THREE.Color(6, 4.2, 2.2), true);
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const flash = new THREE.PointLight(0xaec8ff, 0, 4, 2); room.group.add(flash);
  const steamFrom = V(s.steam), pegAt = V(s.peg), stripAt = V(s.strip), brkAt = V(s.breaker_box), leverAt = V(s.lever), breakerAt = V(s.breaker);
  const beadPath = new THREE.CatmullRomCurve3([V(room.data.bead), V(room.data.glass).add(new THREE.Vector3(0.05, 0.004, 0)), V(s.board).add(new THREE.Vector3(0.1, 0.012, 0.05)), stripAt.clone()]);
  const trayFrom = V(s.tray), skilletFrom = V(s.skillet).setY(isl.top), skilletTo = leverAt.clone().add(new THREE.Vector3(-0.17, 0, 0.02)).setY(isl.top);
  const trayTo = skilletFrom.clone().add(new THREE.Vector3(-0.24, 0.03, 0.06));
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  const turn = (o, axis, angle) => { const r = rest.get(o); o.quaternion.setFromAxisAngle(AX[axis], angle).multiply(r.q); };

  // Every moving thing, posed for chain time t. cut: which knots have been cut, and when.
  function pose(t, cut) {
    const leverCut = cut.lever !== null && cut.lever <= T.lever, breakerCut = cut.breaker !== null && cut.breaker <= T.breaker;
    const falls = !(leverCut && breakerCut);
    // bead
    const kb = span(t, 0, T.strip);
    room.beadBusy = t > 0;
    P.bead.position.copy(beadPath.getPoint(ease(kb))); P.bead.visible = kb < 1; if (t > 0) P.bead.scale.setScalar(1.4);
    // spark at the strip, and the lights dip
    const dip = t > T.strip && t < T.strip + 0.3 ? 0.35 + 0.65 * Math.abs(Math.sin((t - T.strip) * 40)) : 1;
    flash.position.copy(stripAt); flash.intensity = t > T.strip && t < T.strip + 0.18 ? 14 * (1 - span(t, T.strip, T.strip + 0.18)) : 0;
    // tray off the toaster
    const kt = span(t, T.toaster, T.skillet);
    parts.tray.position.lerpVectors(trayFrom, trayTo, kt); parts.tray.position.y += Math.sin(kt * Math.PI) * 0.3;
    turn(parts.tray, 'z', -kt * 2.6);
    // skillet slides to the lever
    const ks = span(t, T.skillet, T.lever);
    P.skillet.position.lerpVectors(skilletFrom, skilletTo, ks * ks); P.skillet.rotation.y = rest.get(P.skillet) ? 0 : 0;
    P.skillet.quaternion.copy(rest.get(P.skillet).q); P.skillet.rotateY(ks * 1.1);
    // lever and steam
    const kl = leverCut ? 0 : ease(span(t, T.lever, T.lever + 0.12));
    turn(parts.lever, 'z', kl * 0.85);
    const steaming = !leverCut && t > T.lever;
    const sa = steam.geometry.attributes.position;
    steam.material.opacity = steaming ? 0.16 * span(t, T.lever, T.lever + 0.3) : 0;
    if (steaming) for (let i = 0; i < sa.count; i++) {
      const u = (rnd(i, 1) + (t - T.lever) * (0.9 + rnd(i, 2) * 0.5)) % 1, reach = Math.min(1, (t - T.lever) / 0.9);
      tmp.lerpVectors(steamFrom, pegAt, u * reach);
      const w = 0.03 + u * 0.16;
      sa.setXYZ(i, tmp.x + (rnd(i, 3) - 0.5) * w, tmp.y + (rnd(i, 4) - 0.5) * w * 0.5, tmp.z + (rnd(i, 5) - 0.5) * w);
    }
    sa.needsUpdate = true;
    // the surge along the wall: sparks at the strip, then at the breaker box until it lets go
    const sp = sparks.geometry.attributes.position;
    const atStrip = t > T.strip && t < T.strip + 0.35, atBox = t > T.surge && t < T.breaker + 0.25 && !(breakerCut && t > cut.breaker);
    sparks.material.opacity = atStrip || atBox ? 1 : 0;
    if (atStrip || atBox) for (let i = 0; i < sp.count; i++) {
      const born = Math.floor(t * 14 + rnd(i, 6) * 3), age = (t * 14 + rnd(i, 6) * 3) - born, src = atStrip ? stripAt : brkAt;
      const live = atStrip || rnd(born, i) > 0.55;
      sp.setXYZ(i, src.x + (rnd(i, born) - 0.5) * 0.5 * age, src.y + (live ? 0.05 + rnd(i, born + 1) * 0.3 * age - age * age * 0.25 : -9), src.z + (atStrip ? (rnd(i, born + 2) - 0.5) * 0.5 : -rnd(i, born + 2) * 0.45) * age);
    }
    sp.needsUpdate = true;
    // breaker handle: thrown by the lead, or slammed by the surge
    const kh = breakerCut ? ease(span(t, cut.breaker, cut.breaker + 0.15)) : 0;
    turn(parts.breaker_handle, 'x', -kh * 1.9);
    // the fan surges, the beam shakes, the peg goes, the rack comes down
    const shaking = !breakerCut && t > T.breaker && t < T.freeze ? 1 : 0;
    const kp = falls ? ease(span(t, T.peg, T.peg + 0.12)) : 0;
    reset(parts.peg); parts.peg.position.x += kp * 0.2 + (shaking ? Math.sin(t * 90) * 0.004 : 0); parts.peg.position.y -= kp * kp * 0.5;
    const tf = Math.max(0, t - (T.peg + 0.24)), drop = falls ? Math.min(0.5 * 9.81 * tf * tf, 0.5) : 0;   // frozen in the air, well above anyone
    reset(rackPivot); rackPivot.position.y -= drop;
    rackPivot.rotation.set(falls ? Math.min(tf * 1.0, 0.32) : 0, 0, shaking && !reduced.matches ? Math.sin(t * 70) * 0.012 : 0);
    if (!falls && t > T.lever) rackPivot.rotation.z = Math.sin(t * 6) * 0.01 * Math.max(0, 1 - (t - T.lever));
    key.intensity = keyPower * dip * (shaking ? 0.8 + 0.2 * Math.sin(t * 50) : 1);
    return { falls, shake: shaking };
  }

  const mat = new THREE.Mesh(new THREE.BoxGeometry(1.17, 0.012, 0.64), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.85, envMapIntensity: 0.2 }));
  mat.position.set(s.mat[0], 0.014, s.mat[2]); mat.renderOrder = 3; room.group.add(mat);

  // sounds fire once, when the chain clock crosses their moment
  const CUES = [[0.02, 'drop'], [T.strip, 'spark'], [T.toaster, 'toaster'], [T.skillet - 0.12, 'tray'], [T.skillet, 'slide'], [T.surge, 'surge']];
  function cues(t0, t1, cut) {
    for (const [at, name] of CUES) if (t0 < at && t1 >= at) sound.play(name);
    const leverCut = cut.lever !== null, breakerCut = cut.breaker !== null;
    if (t0 < T.lever && t1 >= T.lever) { sound.play(leverCut ? 'locked' : 'bang'); if (!leverCut) sound.play('steam'); }
    if (t0 < T.breaker && t1 >= T.breaker && !breakerCut) sound.play('surge');
    if (t0 < T.peg && t1 >= T.peg && !(leverCut && breakerCut)) sound.play('peg');
  }

  // ------------------------------------------------------------ the thread
  const threadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.35, 0.25), fog: false, transparent: true, opacity: 0.9, depthTest: false });
  const up = (v, y) => v.clone().setY(y);
  const one = [V(room.data.bead), V(s.board).add(new THREE.Vector3(0.1, 0.02, 0.05)), stripAt, V(s.toaster), trayTo, skilletTo.clone().setY(isl.top + 0.04), leverAt, steamFrom, pegAt, V(s.ring).add(new THREE.Vector3(0, -0.6, 0)), up(V(s.mat), 1.6)];
  const floorS = new THREE.Vector3(stripAt.x, 0.03, isl.z + isl.d / 2 + 0.05);
  const two = [stripAt, new THREE.Vector3(stripAt.x, isl.top, isl.z + isl.d / 2 + 0.02), floorS, new THREE.Vector3(brkAt.x - 0.3, 0.03, room.data.size[2] / 2 - 0.06), brkAt, breakerAt,
    new THREE.Vector3(brkAt.x + 0.1, room.data.size[1] - 0.08, room.data.size[2] / 2 - 0.06), new THREE.Vector3(pegAt.x, room.data.size[1] - 0.3, room.data.size[2] / 2 - 0.3), pegAt];
  const strands = [one, two].map((p) => {
    const curve = new THREE.CurvePath();   // straight runs: a thread pulled tight from thing to thing
    for (let i = 1; i < p.length; i++) curve.add(new THREE.LineCurve3(p[i - 1], p[i]));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.008, 6), threadMat); mesh.renderOrder = 10; mesh.visible = false; room.group.add(mesh);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 1.2, 0.8), fog: false, depthTest: false }));
    bead.renderOrder = 11; bead.visible = false; room.group.add(bead);
    return { curve, mesh, bead };
  });
  const ring = (at, r = 0.5) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.035, r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.5, 0.3), transparent: true, opacity: 0.9, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(at[0], 0.02, at[2]); m.visible = false; room.group.add(m); return m;
  };
  const knots = {
    lever: { name: 'STEAM LEVER', at: leverAt, stand: s.lever_stand, open: T.leverOpen, close: T.lever, ring: ring(s.lever_stand) },
    breaker: { name: 'BREAKER SWITCH', at: breakerAt, stand: s.breaker_stand, open: T.breakerOpen, close: T.breaker, ring: ring(s.breaker_stand) },
  };
  const marker = ring([0, 0, 0], 0.32);

  // ------------------------------------------------------------ getting about: round the island, never through it
  const pad = 0.4, ix0 = isl.x - isl.w / 2 - pad, ix1 = isl.x + isl.w / 2 + pad, iz0 = isl.z - isl.d / 2 - pad, iz1 = isl.z + isl.d / 2 + pad;
  const corners = [[ix0, iz0], [ix1, iz0], [ix1, iz1], [ix0, iz1]];
  const crosses = (a, b) => {   // does the walk from a to b cut through the island?
    for (let i = 1; i < 12; i++) { const k = i / 12, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; if (x > ix0 + 0.05 && x < ix1 - 0.05 && z > iz0 + 0.05 && z < iz1 - 0.05) return true; }
    return false;
  };
  function route(a, b) {
    if (!crosses(a, b)) return [b];
    let best = null;
    const len = (p) => p.reduce((sum, q, i) => sum + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
    for (const c of corners) {
      if (!crosses(a, c) && !crosses(c, b)) { const p = [a, c, b]; if (!best || len(p) < len(best)) best = p; }
      for (const d of corners) if (c !== d && !crosses(a, c) && !crosses(c, d) && !crosses(d, b)) { const p = [a, c, d, b]; if (!best || len(p) < len(best)) best = p; }
    }
    return best ? best.slice(1) : [b];
  }
  const errand = { path: [], knot: null };
  function send(actor, to, knot = null) { errand.path = route([actor.pos.x, actor.pos.z], [to[0], to[2]]); errand.knot = knot; marker.position.set(to[0], 0.02, to[2]); marker.visible = true; }
  function stepPartner(dt) {
    if (partner.busy) { partner.walk(0, 0, dt); return; }
    const next = errand.path[0];
    if (!next) { partner.walk(0, 0, dt); if (errand.knot) partner.face(knots[errand.knot].at.x, knots[errand.knot].at.z, dt); return; }
    const dx = next[0] - partner.pos.x, dz = next[1] - partner.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.12) { errand.path.shift(); return; }
    partner.walk(dx / d, dz / d, dt);
  }

  // Grace's round: fourteen seconds, ending with four at the mat. The chain starts when she is twelve seconds in.
  const G = [[0, s.mat[0], s.mat[2]], [4, s.mat[0], s.mat[2]], [6.2, ix1 + 0.2, iz1 + 0.3], [8, 3.7, 0.2], [9.2, 3.7, 0.2], [11, 3.3, 2.6], [12, 2.6, 2.7], [14, s.mat[0], s.mat[2]]];
  function gracePos(u, out) {
    u = ((u % 14) + 14) % 14;
    for (let i = 1; i < G.length; i++) if (u <= G[i][0]) { const a = G[i - 1], b = G[i], k = (u - a[0]) / (b[0] - a[0] || 1); out.set(a[1] + (b[1] - a[1]) * k, 0, a[2] + (b[2] - a[2]) * k); return out; }
    return out.set(G[0][1], 0, G[0][2]);
  }
  let graceU = 0, graceWant = 0;
  function stepGrace(dt, live) {
    graceWant += dt;
    gracePos(graceU + 0.25, tmp);
    const blocked = !live && [player, partner].some((a) => Math.hypot(a.pos.x - tmp.x, a.pos.z - tmp.z) < 0.62 && Math.hypot(a.pos.x - grace.pos.x, a.pos.z - grace.pos.z) < 0.9);
    if (!blocked) graceU = Math.min(graceWant, graceU + dt * (graceU < graceWant - 0.05 ? 1.7 : 1));
    if (live) graceU = graceWant;
    gracePos(graceU, tmp);
    grace.glide(tmp.x, tmp.z, dt);
    const u = ((graceU % 14) + 14) % 14;
    const wiping = u < 4 && grace.moving < 0.2;
    if (wiping) {   // at the mat she faces the counter and wipes it down
      grace.face(grace.pos.x, grace.pos.z - 1, dt);
      if (!grace.busy) { grace.busy = true; grace.play('reach', { fade: 0.3 }); if (grace.current) grace.current.timeScale = 0.45; }
    } else if (grace.busy) { if (grace.current) grace.current.timeScale = 1; grace.busy = false; }
  }

  // ------------------------------------------------------------ state
  const st = { phase: 'off', t: 0, tries: 2, cut: { lever: null, breaker: null }, burned: {}, late: null, near: false, usedSight: false, toldKnots: false, sight: false,
    paused: false, arrows: false, result: null, log: [] };
  const exposure = renderer.toneMappingExposure;
  const say = (e) => { st.log.push([+(st.t.toFixed(3)), st.phase, e]); };

  function resetWorld() {
    st.cut = { lever: null, breaker: null }; st.burned = {}; st.late = null; st.near = false; st.result = null; st.slipped = false; st.held = null;
    pose(0, st.cut); room.beadBusy = false; P.bead.visible = true; P.bead.position.fromArray(room.data.bead);
    for (const a of [player, partner, grace]) { a.busy = false; a.locked = false; }
    hud.result(null); hud.card(null);
  }
  function place() {
    player.teleport(s.start_a[0], s.start_a[2], Math.PI); partner.teleport(s.start_b[0], s.start_b[2], Math.PI);
    grace.teleport(s.mat[0], s.mat[2], Math.PI); errand.path = []; errand.knot = null; marker.visible = false;
    play.follow.yaw = Math.PI * 1.12; play.follow.pitch = -0.08;
  }
  function enter(phase) {
    st.phase = phase; st.t = 0; say('enter');
    if (phase === 'card') { resetWorld(); place(); graceU = graceWant = 0; hud.card(TEXT.card1, TEXT.card2); hud.clock(''); play.cinema = cameras.hero; }
    if (phase === 'read') { resetWorld(); place(); graceU = graceWant = 0; play.cinema = null; hud.keys(TEXT.keys); play.input.release(); sound.bed('rain', true); sound.bed('hum', true); }
    if (phase === 'live') { hud.clock(''); hud.tip(TEXT.tipLive, 3); graceU = graceWant = 12; }
    if (phase === 'saved') { sound.play('saved'); const spare = Math.min(T.lever - st.cut.lever, T.breaker - st.cut.breaker); hud.result(TEXT.saved, `Cut with ${spare.toFixed(2)} s to spare.`); }
    if (phase === 'miss') { sound.play('freeze'); st.tries -= 1; hud.result(st.result, st.tries > 0 ? TEXT.again : ''); st.arrows = true; }
    if (phase === 'lost') sound.play('freeze');
    if (phase === 'lost') hud.result(TEXT.lost, TEXT.lostSmall, true);
    if (phase === 'done') { hud.result(null); hud.tip(TEXT.next, 6); }
  }

  function tryCut(actor, id, t) {
    const k = knots[id];
    if (st.cut[id] !== null || st.burned[id] || st.held === id) return false;
    actor.busy = true; actor.locked = true; actor.lockUntil = t + T.cutHold; actor.play('reach', { once: true, fade: 0.08 });
    if (t < k.open) { st.burned[id] = true; say('early ' + id); sound.play('early'); return false; }
    if (t > k.close) { st.late = Math.max(st.late || 0, t - k.close); say('late ' + id); return false; }
    st.cut[id] = t; say('cut ' + id); sound.play('cut'); return true;
  }
  const inReach = (actor, id) => {
    const k = knots[id], dx = k.at.x - actor.pos.x, dz = k.at.z - actor.pos.z;
    if (Math.hypot(dx, dz) > T.reach) return false;
    let d = Math.atan2(dx, dz) - actor.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) <= T.facing;
  };
  const knotFor = (actor) => Object.keys(knots).find((id) => inReach(actor, id));

  function outcome() {
    const both = st.cut.lever !== null && st.cut.breaker !== null;
    if (both && Math.abs(st.cut.lever - st.cut.breaker) <= T.together) return null;
    if (Object.keys(st.burned).length) return TEXT.early;
    if (st.cut.lever !== null || st.cut.breaker !== null || st.slipped) return TEXT.one;
    if (st.late !== null) return `${st.late.toFixed(1)} s late. The thread held.`;
    return st.near ? `${(0.1).toFixed(1)} s late. The thread held.` : TEXT.nobody;
  }

  // one fixed step of the mission
  function step(dt) {
    const input = play.input;
    if (st.phase === 'off' || st.paused) return;
    st.t += dt;
    for (const a of [player, partner]) if (a.locked && st.phase !== 'live') { a.locked = false; a.busy = false; }
    st.sight = input.down('ShiftLeft') || input.down('ShiftRight');
    if (st.phase === 'card') {
      pose(3.0 + (st.t / T.card) * (T.freeze - 3.0), { lever: null, breaker: null });   // the premonition: how it ends if nobody acts
      grace.glide(s.mat[0], s.mat[2], dt); grace.face(s.mat[0], s.mat[2] - 1, dt);
      player.locked = true;
      if (st.t >= T.card || input.hit('Space') || input.hit('Enter')) { player.locked = false; enter('read'); }
      return;
    }
    if (st.phase === 'read') {
      stepGrace(dt, false); stepPartner(dt);
      hud.clock((T.read - st.t).toFixed(1));
      if (st.sight) { st.usedSight = true; if (!st.toldKnots) { st.toldKnots = true; hud.tip(TEXT.tipKnots, 6); } }
      else if (!st.usedSight && st.t > 4 && st.t < 4 + dt * 1.5) hud.tip(TEXT.tipSight, 5);
      if (input.hit('KeyR')) { enter('read'); return; }
      if (input.hit('KeyQ')) command();
      if (st.t >= T.read) enter('live');
      return;
    }
    if (st.phase === 'live') {
      const t = st.t;
      stepGrace(dt, true); stepPartner(dt);
      for (const a of [player, partner]) if (a.locked && t >= a.lockUntil) { a.locked = false; a.busy = false; }
      for (const id of Object.keys(knots)) if (t >= knots[id].open && t <= knots[id].close && (inReach(player, id) || inReach(partner, id))) st.near = true;
      if (input.hit('KeyQ')) command();
      if (input.hit('KeyE') && !st.sight && !player.locked) {
        const id = knotFor(player);
        if (id && tryCut(player, id, t)) st.partnerAt = t + T.partnerDelay;
      }
      if (st.partnerAt && t >= st.partnerAt) {   // the partner follows your lead, if already in place
        st.partnerAt = null;
        const id = knotFor(partner);
        if (id && !Object.keys(st.burned).length) tryCut(partner, id, t);
      }
      // a cut holds for one second. If the other strand is not cut by then, the knot ties itself again.
      for (const [id, other] of [['lever', 'breaker'], ['breaker', 'lever']]) {
        if (st.cut[id] !== null && t - st.cut[id] > T.together && (st.cut[other] === null || st.cut[other] - st.cut[id] > T.together)) { st.cut[id] = null; st.slipped = true; st.held = id; say('slipped ' + id); }
      }
      cues(t - dt, t, st.cut);
      const { falls } = pose(t, st.cut);
      if (t >= T.peg && !falls && st.phase === 'live') { enter('saved'); return; }
      if (t >= T.freeze) { st.result = outcome() || TEXT.one; enter(st.tries > 1 ? 'miss' : 'lost'); if (st.phase === 'lost') st.tries = 0; }
      return;
    }
    if (st.phase === 'saved') { stepGrace(dt, true); stepPartner(dt); pose(T.peg + st.t, st.cut); if (st.t >= 3) enter('done'); return; }
    if (st.phase === 'miss') {
      player.locked = true;
      if (st.rewind) {   // the room runs backwards
        st.rewindT -= dt * (T.freeze / (reduced.matches ? 0.001 : 0.5));
        pose(Math.max(0, st.rewindT), { lever: null, breaker: null });
        if (st.rewindT <= 0) { st.rewind = false; player.locked = false; enter('read'); }
      } else if (input.hit('KeyR')) { st.rewind = true; st.rewindT = T.freeze; hud.result(null); sound.play('rewind'); }
      return;
    }
    if (st.phase === 'lost') { player.locked = true; if (input.hit('KeyR')) { st.tries = 2; st.arrows = false; player.locked = false; enter('card'); } return; }
    if (st.phase === 'done') { stepGrace(dt, true); stepPartner(dt); }
  }
  st.partnerAt = null; st.rewind = false;

  // Q: send the partner to the knot you are looking at, or to the spot on the floor under the crosshair
  function command() {
    camera.getWorldDirection(tmp2);
    let best = null, bestA = 0.3;
    for (const id of Object.keys(knots)) { tmp.copy(knots[id].at).sub(camera.position).normalize(); const a = Math.acos(Math.min(1, tmp.dot(tmp2))); if (a < bestA) { bestA = a; best = id; } }
    if (best) { send(partner, knots[best].stand, best); say('send ' + best); sound.play('send'); return; }
    if (tmp2.y > -0.05) return;
    const k = -camera.position.y / tmp2.y; tmp.copy(camera.position).addScaledVector(tmp2, k);
    const hw = room.data.size[0] / 2 - 0.4, hd = room.data.size[2] / 2 - 0.4;
    if (Math.abs(tmp.x) > hw || Math.abs(tmp.z) > hd) return;
    send(partner, [tmp.x, 0, tmp.z]); say('send floor');
  }

  // once a frame: what only needs to look right
  function frame(dt, time) {
    hud.tick(dt, tmp);
    const read = st.phase === 'read', live = st.phase === 'live';
    const sight = st.sight && (read || live) && !st.paused;
    sound.bed('thread', sight);
    renderer.toneMappingExposure += ((sight ? exposure * 0.5 : exposure) - renderer.toneMappingExposure) * Math.min(1, dt * 10);
    for (const [i, sd] of strands.entries()) {
      sd.mesh.visible = sight; sd.bead.visible = sight;
      if (sight) sd.curve.getPointAt(((time * 0.25) + i * 0.02) % 1, sd.bead.position);
    }
    if (sight) {
      hud.label('small', 'CONDENSATION. 1 MM', room.data.bead); hud.label('end', 'POT RACK. 31 KG', room.data.rack.pos);
      for (const id of Object.keys(knots)) hud.label(id, knots[id].name, knots[id].at.toArray(), 'knot');
    } else { hud.unlabel('small'); hud.unlabel('end'); for (const id of Object.keys(knots)) hud.unlabel(id); }
    for (const id of Object.keys(knots)) {
      const k = knots[id], open = live && st.t >= k.open && st.t <= k.close && st.cut[id] === null && !st.burned[id];
      k.ring.visible = open || sight || (st.arrows && (read || live));
      k.ring.scale.setScalar(open ? 0.75 + 0.1 * Math.sin(time * 30) : 1);
      if (st.arrows && read) hud.label('go_' + id, `GO HERE, QUICK. ${Math.hypot(k.stand[0] - player.pos.x, k.stand[2] - player.pos.z).toFixed(0)} M`, [k.stand[0], 0.4, k.stand[2]]); else hud.unlabel('go_' + id);
    }
    if (marker.visible && (read || live)) hud.label('mark', `STAND HERE. ${Math.hypot(marker.position.x - partner.pos.x, marker.position.z - partner.pos.z).toFixed(0)} M`, [marker.position.x, 0.3, marker.position.z]); else hud.unlabel('mark');
    if (live && st.t > T.breaker && st.cut.breaker === null && !reduced.matches) { camera.position.x += Math.sin(time * 80) * 0.004; camera.position.y += Math.cos(time * 95) * 0.004; }
  }

  const mission = {
    st, T, knots, hud, pose, player, partner, grace, send,
    start() { sound.unlock(); sound.bed('rain', true); sound.bed('hum', true); st.tries = 2; st.arrows = false; st.paused = false; play.frozen = false; hud.show(true); enter('card'); },
    stop() { sound.quiet(); st.phase = 'off'; hud.show(false); resetWorld(); renderer.toneMappingExposure = exposure; for (const sd of strands) { sd.mesh.visible = false; sd.bead.visible = false; } },
    pause(on) { if (st.phase === 'off' || st.paused === on) return; st.paused = on; play.frozen = on; hud.card(on ? TEXT.paused : null, on ? TEXT.pausedSmall : ''); if (!on && st.phase === 'card') hud.card(TEXT.card1, TEXT.card2); },
    restart() { st.paused = false; play.frozen = false; this.start(); },
    step, frame,
    // for tests: jump the clock
    skipTo(phase, t = 0) { enter(phase); st.t = t; },
  };
  hud.show(false);
  play.hooks.push(step);
  return mission;
}
