import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from './hud.js';
import { sound } from '../engine/sound.js';
import { music } from '../engine/music.js';
import { initNav, makeNav } from '../engine/nav.js';
import { makeChainPhysics } from './kitchen1-physics.js';
import { makeKitchenTalk } from '../story/kitchen-talk.js';
import { makeKitchenSaves } from './kitchen-saves.js';
import { makePrompts } from '../ui/prompt.js';
import { makeOrders } from '../ui/orders.js';
import { openRoom, roomFromAddress } from '../net/room.js';
import { makeSaveBeat } from '../ui/savebeat.js';
import { mark } from '../ui/tally.js';
import { work } from '../engine/activity.js';
import { react, readyFace } from '../engine/react.js';

// Mission 1, the cafe kitchen. Spec: docs/specs/mission-1-kitchen.md.
// The chain is real physics (kitchen1-physics.js), simulated from its first frame for each set of cuts, so every pose
// is still a function of the chain clock: the same on every run, and it can run backwards.
export const T = {
  // read: the seconds before 11:14. About two minutes (owner, 13 Dec 08:30 UTC: "a little less, like around 2
  // minutes"), and 12 more than a whole number of her 14-second rounds, so she is where the night needs her when it comes
  card: 2.5, read: 124, strip: 1.2, toaster: 1.35, skillet: 2.3, lever: 3.6, surge: 1.5, breaker: 3.7, peg: 4.8, freeze: 5.35,
  leverOpen: 2.9, breakerOpen: 3.0, together: 1.0, cutHold: 0.6, partnerDelay: 0.2, reach: 0.9, facing: Math.PI / 3,
};
const TEXT = {
  card1: '11:14 PM. The cafe kitchen.', card2: 'Grace is closing up. She has done this round a thousand times.',
  // one instruction at a time; the next appears when the last is done
  stepSend: 'Press Q to tell your partner which one to take: the breaker box or the steam lever.',
  stepWalk: (where) => `Now walk to the ${where} and face it.`,
  stepWait: 'Stay here. T lets 11:14 come. When the ring pulses, press E.', stepNow: 'Press E when the ring pulses.', stepCut: 'Cut. Hold still.',
  dead: 'The drop fell on a dead strip.', early: 'Too soon. The knot slipped.', one: 'One strand cut. The other held.',
  nobody: 'Nobody was at the knots.', again: 'Press R to try again.', lost: 'The thread reached Grace.', lostSmall: 'Press R to start the night again. M goes to the menu.',
  rootTip: 'The drop has nowhere to go now. T lets 11:14 come.',
  next: 'The thread has not stopped. Press Enter to follow it. M for the menu.', paused: 'Paused', pausedSmall: 'Click to carry on. Press Esc for the menu.',
  // two laptops
  wait: 'Waiting for your partner.', waitSmall: 'They are still loading the kitchen.', gone: 'Your partner dropped out.', goneSmall: 'Waiting for them to come back.',
  goneSolo: 'Waiting for them to come back. Press C to carry on alone.', theyPaused: 'Your partner paused. The night goes on.', coopPausedSmall: 'The night goes on without you. Click to carry on. Press M for the menu.',
  notIn: 'They are not in yet. Press C to carry on alone.', wentSolo: 'Your partner carried on alone.', wentSoloSmall: 'Press C to play alone too.',
  coopSplit: 'Split up. One of you takes the steam lever on the coffee machine, the other the breaker box by the door.',
  coopGo: (theirs, mine) => `Your partner is at the ${theirs}. Walk to the ${mine} and face it.`,
  coopWait: 'Stay here. When the ring pulses, both of you press E.', coopNow: 'Press E now. Your partner has to cut within a second of you.',
};
// the seconds left before the minute: minutes and seconds while there are minutes, tenths at the very end
const clockOf = (left) => (left >= 60 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : left.toFixed(1));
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

// tower: the kitchen as floor 15 of the tower hunt (src/tower-main.js). The round's own clock says when the bead lets
// go (tower.left(): seconds until then), nothing on screen names a knot or tells the player what to do, a miss is the
// tower's to handle (it plays the chain as a film and starts the round again), and the strip can be made safe first.
export async function makeKitchenMission({ room, play, scene, camera, renderer, cameras, tower = null }) {
  const s = room.data.spots, isl = room.data.island;
  const hud = makeHud(camera);
  const beat = makeSaveBeat({ play, camera });   // what the screen does when Grace is saved (src/ui/savebeat.js)
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = { get matches() { return media.matches || !!st.calm; } };
  const dot = softDot();

  // ------------------------------------------------------------ people
  const player = play.player;
  const mk = async (name, at, tint) => {
    const a = new Actor(name, play.physics, at[0], at[2]);
    const p = await loadPerson(name, tint); a.setModel(p.model, p.clips, p.height); a.id = p.id;
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', s.start_b);
  const grace = await mk('grace', s.mat);
  grace.ghost = true;
  // Faces (src/engine/react.js). When the rack lets go over her mat Grace sees it come, and screams as it lands; the
  // two of you can only watch. Everyone is back at rest when the room is.
  for (const a of [grace, player, partner]) readyFace(a);
  let dread = '';
  function feel(now) {   // '', 'fear' or 'scream'
    if (now === dread) return;
    dread = now;
    react(grace, now || 'calm', now ? {} : { seconds: 0.3 });
    for (const a of [player, partner]) react(a, now ? 'fear' : 'calm', { voice: false, seconds: now ? 0.2 : 0.3 });
  }
  const dreadAt = (t, falls) => {
    const under = falls && Math.hypot(grace.pos.x - s.mat[0], grace.pos.z - s.mat[2]) < 1.5;   // not if she was talked off her mat
    feel(under && t >= T.peg + 0.25 ? 'scream' : under && t >= T.peg ? 'fear' : '');
  };
  // what people say, and talking to Grace while you plan (teammate t4nu's voices and lines: src/story)
  const story = makeKitchenTalk({ camera, hud, player, partner, grace, banter: !tower, seerIsMe: () => leads(), onGood: () => (leads() ? saves.sendGrace() : coop.room.send('use', { id: 'grace' })) });

  // ------------------------------------------------------------ two laptops (src/net/room.js)
  // The host runs the level: its phase, its clock, every cut. The guest walks its own lead, sends each press of E with
  // its moment on the chain clock, and plays the same scripted chain from the host's clock. Each sees the other as the
  // partner. If either drops out, both wait; after ten seconds the one left can carry on alone with the companion.
  let coop = null;
  const link = roomFromAddress();
  if (link) {
    try {
      const room = await openRoom(link.code, link.role);
      coop = { ...link, room, host: link.role === 'host', solo: false, remote: null, keys: new Set(), goneAt: 0, sentAt: 0, met: false };
      room.hello({ lead: player.id, level: 2 });
      room.on('p', (m) => { if (!m) return; coop.remote = m; if (!coop.host && m.s && coop.up) applyHost(m.s); });   // up: the level below is built (a host that loaded first is already sending)
      // gone: what they last sent is not where they are when they come back. met: they have been in this room at all
      room.onPartner((on) => { if (on) coop.met = true; else coop.remote = null; });
      room.on('key', (k) => coop.keys.add(k));
      room.on('cut', (m) => { if (coop.host && !coop.solo && st.phase === 'live') { partner.play('reach', { once: true }); tryCut(partner, m.id, Math.min(m.t, st.t)); } });
      room.on('reach', () => partner.play('reach', { once: true }));
      // a save the guest made (kitchen-saves.js): the host does it, as the guest's lead, and its snapshot carries the result
      room.on('use', (m) => {
        if (!coop.host || coop.solo || st.phase !== 'read') return;
        if (m.id === 'grace') { saves.sendGrace(); return; }
        const it = saves.saves.find((x) => x.id === m.id);
        if (it && (!it.when || it.when(partner))) it.use(partner);
      });
      window.addEventListener('keydown', (e) => { if ((e.key === 'c' || e.key === 'C') && coop && !coop.solo && coop.goneAt && (coop.room.partner?.solo || performance.now() - coop.goneAt > 10000)) goSolo(); });
    } catch (err) { console.warn('co-op room could not open, playing solo', err); }
  }
  const together = () => !!coop && !coop.solo;
  const leads = () => !together() || coop.host;   // this laptop decides what happens next
  // a key press here, or (on the host) the same key pressed on the guest's laptop
  const hit = (code) => play.input.hit(code) || (together() && coop.host && coop.keys.delete(code));
  function goSolo() { coop.solo = true; coop.goneAt = 0; if (st.menu) { st.menu = false; play.input.enabled = true; st.paused = true; } errand.path = []; errand.knot = null; play.frozen = !!st.paused; hud.card(st.paused ? TEXT.paused : null, st.paused ? TEXT.pausedSmall : ''); say('solo');
    coop.room.hello({ solo: 1 });   // if they come back, their screen says so; it does not wait for a night that is no longer shared
    if (st.phase === 'wait') { player.locked = false; enter('card'); }   // alone from the waiting screen: the level starts, it does not wait for nobody
  }
  // the partner on the other laptop: walk to where they stand, as a person would, never slide through the room
  function driveRemote(dt) {
    const m = coop.remote;
    if (!m || partner.busy) { partner.walk(0, 0, dt); return; }
    const dx = m.x - partner.pos.x, dz = m.z - partner.pos.z, d = Math.hypot(dx, dz);
    if (d > 2.5) { partner.teleport(m.x, m.z, m.f); return; }
    if (d > 0.12) partner.walk(dx / d, dz / d, dt, { cap: Math.max(0.3, d * 3.5) });
    else { partner.walk(0, 0, dt); let k = m.f - partner.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); partner.facing += k * Math.min(1, dt * 8); }
  }
  // the guest follows the host's level: its phase, clock and cuts
  function applyHost(h) {
    if (st.phase === 'off' || coop.solo) return;
    const before = { ...st.cut }, burned = { ...st.burned };
    if (h.ph !== st.phase) { st.cut = { ...h.cut }; st.result = h.result; enter(h.ph); st.t = h.t; }
    else if (Math.abs(h.t - st.t) > 0.25) st.t = h.t; else st.t += (h.t - st.t) * 0.3;
    st.cut = { ...h.cut }; st.burned = { ...h.burned }; st.held = h.held; st.slipped = h.slipped; st.late = h.late; st.near = h.near; st.result = h.result;
    st.rewind = h.rw; st.rewindT = h.rwT;
    if (h.ph === st.phase && Math.abs(graceU - h.gU) > 0.3) { graceU = h.gU; graceWant = h.gW; }
    saves.applyNetState(h.sv); st.graceSaved = !!h.gS;
    if (h.ph === 'live') {
      for (const id of Object.keys(st.cut)) if (before[id] === null && st.cut[id] !== null) sound.play('cut');
      for (const id of Object.keys(st.burned)) if (!burned[id]) sound.play('early');
    }
  }
  function coopSend() {
    const now = performance.now();
    if (!together() || now - coop.sentAt < 120) return;   // about eight a second each: Supabase's free tier allows 100 messages a second for the whole project
    coop.sentAt = now;
    const m = { x: +player.pos.x.toFixed(3), z: +player.pos.z.toFixed(3), f: +player.facing.toFixed(3), ph: st.phase, paused: !!(st.paused || st.menu) };
    if (coop.host) m.s = { ph: st.phase, t: st.t, cut: st.cut, burned: st.burned, held: st.held, slipped: !!st.slipped, late: st.late, near: st.near, result: st.result, rw: !!st.rewind, rwT: st.rewindT || 0, gU: graceU, gW: graceWant, sv: saves.netState(), gS: st.graceSaved ? 1 : 0 };
    coop.room.send('p', m);
  }
  // the partner dropped out: both laptops wait. A pause is only the pauser's own (see pause)
  function coopHold() {
    if (!together() || st.phase === 'off') return;
    const left = !!coop.room.partner?.solo;   // they pressed C while this side was away: there is nobody to play with
    const gone = !coop.room.here || left;
    if (gone && !coop.goneAt) coop.goneAt = performance.now();
    if (!gone) coop.goneAt = 0;
    // back in the room (a reload) but their kitchen is still loading, or the film is on: the night waits, as at the start
    const loading = !gone && st.phase !== 'wait' && (!coop.remote || coop.remote.ph === 'off');
    if (st.paused || st.menu) return;
    if (gone || loading) {
      play.frozen = true;
      const late = gone && performance.now() - coop.goneAt > 10000;
      if (left) hud.card(TEXT.wentSolo, TEXT.wentSoloSmall);
      else if (gone && coop.met) hud.card(TEXT.gone, late ? TEXT.goneSolo : TEXT.goneSmall);
      else hud.card(TEXT.wait, late ? TEXT.notIn : TEXT.waitSmall);   // never seen in this room: still loading, not "dropped out"
      coop.holding = true;
    } else if (coop.holding) {
      coop.holding = false; play.frozen = false;
      hud.card(st.phase === 'card' ? TEXT.card1 : st.phase === 'wait' ? TEXT.wait : null, st.phase === 'card' ? TEXT.card2 : st.phase === 'wait' ? TEXT.waitSmall : '');
    }
  }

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
  // every path is worked out from the places the room names, so the chain follows the room wherever its things stand
  const glassAt = V(room.data.glass), toStrip = stripAt.clone().sub(glassAt).setY(0).normalize();
  // the bead: either it runs off the glass to the strip, or (as built now) it hangs from the cold pipe and drops straight in
  const drip = room.data.drip;
  const beadPath = drip
    ? new THREE.LineCurve3(V(drip.start), stripAt.clone().setY(isl.top + 0.035))
    : new THREE.CatmullRomCurve3([V(room.data.bead), glassAt.clone().addScaledVector(toStrip, 0.05).setY(glassAt.y + 0.004),
      glassAt.clone().lerp(stripAt, 0.4).setY(isl.top + 0.04), stripAt.clone()]);
  // a falling drop: it swells on the pipe, lets go, and falls under gravity to land at T.strip
  const fallTime = drip ? Math.sqrt(2 * (drip.start[1] - isl.top) / 9.81) : 0;
  const beadAt = (t) => {
    if (!drip) return ease(span(t, 0, T.strip));
    const t0 = T.strip - fallTime;
    if (t < t0) return 0;
    const f = Math.min(t - t0, fallTime);
    return (0.5 * 9.81 * f * f) / (drip.start[1] - isl.top);
  };
  const trayFrom = V(s.tray), skilletFrom = V(s.skillet).setY(isl.top);
  const skilletTo = (s.skillet_end ? V(s.skillet_end) : leverAt.clone().add(new THREE.Vector3(-0.17, 0, 0.02))).setY(isl.top);
  const trayTo = skilletFrom.clone().addScaledVector(trayFrom.clone().sub(skilletFrom).setY(0).normalize(), 0.25).setY(isl.top + 0.03);
  const leverSwing = room.data.lever_swing || ['z', 0.85], breakerSwing = room.data.breaker_swing || ['x', -1.9], fall = room.data.fall || [0.32, 0, 0];
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  const chain = makeChainPhysics({ room, T, P, parts, rackPivot, fall, leverSwing, breakerSwing, skilletTo, trayTo });
  const turn = (o, axis, angle) => { const r = rest.get(o); o.quaternion.setFromAxisAngle(AX[axis], angle).multiply(r.q); };

  // Every moving thing, posed for chain time t. cut: which knots have been cut, and when.
  function pose(t, cut) {
    const leverCut = cut.lever !== null && cut.lever <= T.lever, breakerCut = cut.breaker !== null && cut.breaker <= T.breaker;
    const falls = !(leverCut && breakerCut);
    // bead
    const kb = span(t, 0, T.strip);
    room.beadBusy = t > 0;
    P.bead.position.copy(beadPath.getPoint(Math.min(1, beadAt(t)))); P.bead.visible = kb < 1;
    if (t > 0) P.bead.scale.set(1.4, drip && t > T.strip - fallTime ? 2.2 : 1.4 + (drip ? span(t, 0, T.strip - fallTime) * 0.6 : 0), 1.4);
    // spark at the strip, and the lights dip
    const dip = t > T.strip && t < T.strip + 0.3 ? 0.35 + 0.65 * Math.abs(Math.sin((t - T.strip) * 40)) : 1;
    // a spark, not a floodlight: for a moment it catches the side of the toaster and the marble round the strip, and
    // nothing blooms but the spark itself (it stood at 14 on the strip's surface and washed the whole island out)
    flash.position.copy(stripAt).y += 0.06; flash.intensity = t > T.strip && t < T.strip + 0.18 ? 0.25 * (1 - span(t, T.strip, T.strip + 0.18)) : 0;
    // tray, skillet, peg, rack and pans: Jolt rigid bodies and sprung hinges
    const ph = chain.pose(t, cut);
    // lever and steam
    turn(parts.lever, leverSwing[0], ph.lever);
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
    turn(parts.breaker_handle, breakerSwing[0], ph.breaker);
    // the fan surges, the beam shakes, the peg goes, the rack comes down
    const shaking = !breakerCut && t > T.breaker && t < T.freeze ? 1 : 0;
    // the beam hums while the surge runs: a fine shiver over whatever the physics did
    if (shaking && !reduced.matches) { parts.peg.position.x += Math.sin(t * 90) * 0.004; if (!(falls && t > T.peg + 0.24)) rackPivot.rotateOnAxis(fall[0] ? AX.z : AX.x, Math.sin(t * 70) * 0.012); }
    if (!falls && t > T.lever) rackPivot.rotateOnAxis(fall[0] ? AX.z : AX.x, Math.sin(t * 6) * 0.01 * Math.max(0, 1 - (t - T.lever)));
    key.intensity = keyPower * dip * (shaking ? 0.8 + 0.2 * Math.sin(t * 50) : 1);
    return { falls, shake: shaking };
  }

  const mat = new THREE.Mesh(new THREE.BoxGeometry(isl.d > isl.w ? 0.64 : 1.17, 0.012, isl.d > isl.w ? 1.17 : 0.64), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.85, envMapIntensity: 0.2 }));
  mat.position.set(s.mat[0], 0.014, s.mat[2]); mat.renderOrder = 3; room.group.add(mat);

  // sounds fire once, when the chain clock crosses their moment
  const CUES = [[0.02, 'drop'], [T.strip, 'arc_2'], [T.toaster, 'toaster'], [T.skillet - 0.12, 'tray_crash'], [T.skillet, 'scrape'], [T.surge, 'surge']];
  function cues(t0, t1, cut) {
    for (const [at, name] of CUES) if (t0 < at && t1 >= at) sound.play(name);
    const leverCut = cut.lever !== null, breakerCut = cut.breaker !== null;
    if (t0 < T.lever && t1 >= T.lever) sound.play(leverCut ? 'locked' : 'pipe_burst');
    if (t0 < T.breaker && t1 >= T.breaker && !breakerCut) sound.play('surge');
    if (t0 < T.peg && t1 >= T.peg && !(leverCut && breakerCut)) sound.play('peg_snap');
  }

  // ------------------------------------------------------------ rings on the floor: where to stand
  const ring = (at, r = 0.5) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.035, r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.3), transparent: true, opacity: 0.8, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(at[0], 0.02, at[2]); m.visible = false; room.group.add(m); return m;
  };
  const knots = {
    lever: { name: 'Steam lever', where: 'steam lever on the coffee machine', at: leverAt, stand: s.lever_stand, open: T.leverOpen, close: T.lever, ring: ring(s.lever_stand) },
    breaker: { name: 'Breaker switch', where: 'breaker box by the door', at: breakerAt, stand: s.breaker_stand, open: T.breakerOpen, close: T.breaker, ring: ring(s.breaker_stand) },
  };
  const marker = ring([0, 0, 0], 0.32);

  // ------------------------------------------------------------ getting about: round the island, never through it
  const pad = 0.4, ix0 = isl.x - isl.w / 2 - pad, ix1 = isl.x + isl.w / 2 + pad, iz0 = isl.z - isl.d / 2 - pad, iz1 = isl.z + isl.d / 2 + pad;
  const corners = [[ix0, iz0], [ix1, iz0], [ix1, iz1], [ix0, iz1]];
  const crosses = (a, b) => {   // does the walk from a to b cut through the island?
    for (let i = 1; i < 12; i++) { const k = i / 12, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; if (x > ix0 + 0.05 && x < ix1 - 0.05 && z > iz0 + 0.05 && z < iz1 - 0.05) return true; }
    return false;
  };
  await initNav();
  const nav = makeNav(room.data);
  function route(a, b) {
    const found = nav && nav.path(a, b);   // Recast finds the way; the corner rule below is only a fallback
    if (found) return found;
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
    if (d < 0.1) { errand.path.shift(); return; }
    // ease up on the way into the last spot, so they stop on it instead of running past
    partner.walk(dx / d, dz / d, dt, { cap: errand.path.length === 1 ? Math.max(0.35, d * 2.4) : Infinity });
  }

  // Grace's round: fourteen seconds, ending with four at the mat. The chain starts when she is twelve seconds in.
  const G = [[0, s.mat[0], s.mat[2]], [4, s.mat[0], s.mat[2]]];
  {   // the walk: ten seconds round the points the room gives, back to the mat
    const stops = [s.mat, ...(s.round || [[ix1 + 0.2, 0, iz1 + 0.3], [3.7, 0, 0.2], [3.3, 0, 2.6], [2.6, 0, 2.7]]).filter((p) => Math.hypot(p[0] - s.mat[0], p[2] - s.mat[2]) > 0.3), s.mat];
    let total = 0; const d = [0];
    for (let i = 1; i < stops.length; i++) { total += Math.hypot(stops[i][0] - stops[i - 1][0], stops[i][2] - stops[i - 1][2]); d.push(total); }
    for (let i = 1; i < stops.length; i++) G.push([4 + 10 * d[i] / total, stops[i][0], stops[i][2]]);
  }
  const counter = () => (isl.d > isl.w ? [isl.x, grace.pos.z] : [grace.pos.x, isl.z]);   // the point on the island she faces
  function gracePos(u, out) {
    u = ((u % 14) + 14) % 14;
    for (let i = 1; i < G.length; i++) if (u <= G[i][0]) { const a = G[i - 1], b = G[i], k = (u - a[0]) / (b[0] - a[0] || 1); out.set(a[1] + (b[1] - a[1]) * k, 0, a[2] + (b[2] - a[2]) * k); return out; }
    return out.set(G[0][1], 0, G[0][2]);
  }
  let graceU = 0, graceWant = 0;
  function stepGrace(dt, live) {
    // in the tower her round keeps the round's time, so she is twelve seconds in when the bead lets go, however long
    // the leads were on other floors
    if (tower && !live && st.phase === 'read') graceWant = 12 - tower.left(); else graceWant += dt;
    if (saves.stepGrace(dt)) return;   // sent to the front door
    gracePos(graceU + 0.25, tmp);
    const blocked = !live && [player, partner].some((a) => Math.hypot(a.pos.x - tmp.x, a.pos.z - tmp.z) < 0.62 && Math.hypot(a.pos.x - grace.pos.x, a.pos.z - grace.pos.z) < 0.9);
    if (!blocked) graceU = Math.min(graceWant, graceU + dt * (graceU < graceWant - 0.05 ? 1.7 : 1));
    if (live) graceU = graceWant;
    gracePos(graceU, tmp);
    grace.glide(tmp.x, tmp.z, dt);
    const u = ((graceU % 14) + 14) % 14;
    const wiping = u < 4 && grace.moving < 0.2;
    if (wiping) {   // at the mat she faces the counter and wipes it down
      grace.face(counter()[0], counter()[1], dt);
      if (!grace.busy) work(grace, 'reach', 0.45);   // slicing at the counter (src/engine/activity.js)
    } else if (grace.busy) grace.busy = false;
  }

  // ------------------------------------------------------------ state
  const st = { phase: 'off', t: 0, tries: 2, cut: { lever: null, breaker: null }, burned: {}, late: null, near: false, said: null,
    paused: false, arrows: false, result: null, log: [], fix: { off: false }, fixed: {} };
  if (coop) coop.up = true;
  // the saves you can make before the drop falls (kitchen-saves.js), each with a prompt over it (src/ui/prompt.js)
  const saves = makeKitchenSaves({ room, camera, hud, player, partner, grace, st, stripAt, route });
  const prompts = makePrompts(camera);
  prompts.set([...saves.saves, { id: 'grace', name: 'Grace', action: 'Talk', reach: 1.6, at: () => tmp2.set(grace.pos.x, grace.height + 0.15, grace.pos.z),
    when: () => st.phase === 'read' && !story.open && !saves.graceAway, use: () => {} }]);
  // Where the room's loose things are rigid bodies (kitchen physics: play.loose), the jug is one, and each step puts
  // it back where its body is. So its body goes where a save puts the jug: out of the way while it is carried,
  // under the drip once it is set down, and back to rest, free again, when the night starts over.
  const jugIt = play.loose && play.loose.items.find((it) => it.name === 'metal_jug' && it.view === it.o);
  const parked = new THREE.Vector3();
  function jugFollows() {
    if (!jugIt) return;
    const S = saves.S, ph = play.physics;
    if (S.carrying || S.jug) {
      if (!jugIt.kept) { jugIt.kept = true; ph.hold(jugIt.body); }
      if (S.jug) { saves.hold(); ph.put(jugIt.body, P.metal_jug.position, P.metal_jug.quaternion); }
      else ph.put(jugIt.body, parked.copy(jugIt.rest.p).setY(-20), jugIt.rest.q);
    } else if (jugIt.kept) { jugIt.kept = false; ph.release(jugIt.body); ph.put(jugIt.body, jugIt.rest.p, jugIt.rest.q); ph.sleep(jugIt.body); }
  }
  const exposure = renderer.toneMappingExposure;
  const say = (e) => { st.log.push([+(st.t.toFixed(3)), st.phase, e]); };

  function resetWorld() {
    saves.reset(); st.fixed = {}; st.graceSaved = false;
    st.cut = { lever: null, breaker: null }; st.burned = {}; st.late = null; st.near = false; st.result = null; st.slipped = false; st.held = null;
    st.fix = { off: false, how: '' };
    pose(0, st.cut); room.beadBusy = false; P.bead.visible = true; P.bead.position.fromArray(room.data.bead);
    if (play.loose) play.loose.reset();   // the crate and stool you knocked over stand where they were
    for (const a of [player, partner, grace]) { a.busy = false; a.locked = false; }
    dread = ''; for (const a of [grace, player, partner]) react(a, 'calm', { seconds: 0.3 });   // whatever a film left on them too
    hud.result(null); hud.card(null);
  }
  function place() {
    const [mine, theirs] = coop && !coop.host ? [s.start_b, s.start_a] : [s.start_a, s.start_b];
    player.teleport(mine[0], mine[2], Math.PI); partner.teleport(theirs[0], theirs[2], Math.PI);
    grace.teleport(s.mat[0], s.mat[2], Math.PI); errand.path = []; errand.knot = null; marker.visible = false; orders.close(); asked.clear(); askIn = 3;
    play.follow.yaw = Math.atan2(isl.x - mine[0], isl.z - mine[2]); play.follow.pitch = -0.08;
  }
  function enter(phase) {
    if (phase !== 'saved' && (beat.active || phase !== 'done')) beat.stop();   // (into 'done' the reward lifts away by itself)
    st.phase = phase; st.t = 0; say('enter'); st.said = null; hud.tip('', 0.01);
    music.dread('chain', phase === 'live' || phase === 'miss' || phase === 'lost');   // the chain is running, or it won
    if (phase === 'wait') { resetWorld(); place(); graceU = graceWant = 0; hud.card(TEXT.wait, TEXT.waitSmall); hud.clock(''); play.cinema = cameras.hero; }
    if (phase === 'card') { resetWorld(); place(); graceU = graceWant = 0; hud.card(TEXT.card1, TEXT.card2); hud.clock(''); play.cinema = cameras.hero; }
    if (phase === 'read') { resetWorld(); place(); graceU = graceWant = 0; play.cinema = null; play.input.release(); sound.bed('rain', true); sound.bed('hum', true); }
    if (phase === 'live') {
      hud.clock(''); graceU = graceWant = 12; prompts.hide();
      if (saves.S.carrying) saves.dropJug();   // a jug still in your hand when the drop falls is a jug that caught nothing
      if (saves.skilletOut) { st.cut.lever = 0; st.fixed.lever = true; }   // nothing can knock the lever now
    }
    if (phase === 'saved') {
      // the save moment: slow on what did not kill her, Grace turns, her thread card (SAVED), then the room is back
      // with the reward over it: "YOU SAVED / GRACE" in light and the faces (owner, 13 Dec: no timings, no clock,
      // just "You saved Grace", and make it a moment that thanks the player)
      // what would have been: the strip the drop landed on, or the rack over the mat where she stands every night
      const miss = st.fix.off ? { pos: [s.strip[0] - 0.75, s.strip[1] + 0.32, s.strip[2] + 0.8], look: [s.strip[0], s.strip[1] + 0.02, s.strip[2]] }
        : { pos: [s.mat[0] + 1.5, 0.45, s.mat[2] - 0.9], look: [s.mat[0] - 0.1, st.graceSaved ? 0.5 : 2.3, s.mat[2] + 0.1] };
      st.doneAt = Infinity;
      for (const id of ['sam', 'tanu']) mark(id, '11:11 PM');   // the two of you got off the glass, or you would not be here
      grace.busy = false;   // she stops what she is doing and turns to it
      beat.run({ id: 'grace', actor: grace, name: 'Grace', time: '11:14 PM', line: 'You saved Grace', miss, turnTo: st.fix.off ? [s.strip[0], s.strip[2]] : st.graceSaved ? [s.mat[0], s.mat[2]] : [s.peg[0], s.peg[2]], done: () => { st.doneAt = st.t + beat.praise.secs; } });   // the reward ("YOU SAVED / GRACE", src/ui/praise.js) is the result line now
    }
    if (phase === 'miss') { sound.play('freeze'); if (!tower) hud.result(st.result, TEXT.again); }   // the tower says nothing here: it shows what happened
    if (phase === 'lost') sound.play('freeze');
    if (phase === 'lost') hud.result(TEXT.lost, TEXT.lostSmall, true);
    if (phase === 'done') { hud.result(null); if (!tower) hud.tip(TEXT.next, 6); }
    story.enter(phase === 'saved' && st.graceSaved ? 'savedLoud' : phase);
    if (tower && phase === 'live') story.talk.stop();   // nobody was sent anywhere: the clock ran out, so nobody says "Go!"
  }

  function tryCut(actor, id, t) {
    const k = knots[id];
    if (st.cut[id] !== null || st.burned[id] || st.held === id) return false;
    actor.busy = true; actor.locked = true; actor.lockUntil = t + T.cutHold; actor.play('reach', { once: true });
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
    if (together()) driveRemote(dt);
    if (st.phase === 'wait') {
      player.locked = true;
      // the host starts the level once the guest's kitchen is up too; the guest waits for the host's word
      if (coop.host && coop.room.here && coop.remote && coop.remote.ph && coop.remote.ph !== 'off') { player.locked = false; enter('card'); }
      return;
    }
    for (const a of [player, partner]) if (a.locked && st.phase !== 'live') { a.locked = false; a.busy = false; }
    if (st.phase === 'card') {
      pose(0, { lever: null, breaker: null });   // just the title card: the premonition is now the film before it
      grace.glide(s.mat[0], s.mat[2], dt); grace.face(counter()[0], counter()[1], dt);
      player.locked = true;
      if (leads() && (st.t >= T.card || input.hit('Space') || input.hit('Enter'))) { player.locked = false; enter('read'); }
      else if (!leads() && st.t >= T.card) player.locked = false;
      return;
    }
    if (st.phase === 'read') {
      stepGrace(dt, false); if (!together()) stepPartner(dt);
      if (tower) st.t = T.read - tower.left();   // the round's clock, not the level's forty seconds
      else hud.clock(clockOf(T.read - st.t));
      // T: ready, let 11:14 come. The clock jumps to the next moment Grace is where the night finds her (her round is
      // 14 seconds, and the minute is 12 seconds into one), so the last few seconds still count down on screen
      if (!tower && leads() && hit('KeyT') && T.read - st.t > 3) { let rem = (((12 - st.t) % 14) + 14) % 14; if (rem < 3) rem += 14; st.t = Math.max(st.t, T.read - rem); }
      if (leads() && !tower && hit('KeyR')) { enter('read'); return; }
      if (!leads() && input.hit('KeyR')) coop.room.send('key', 'KeyR');
      stepOrders(dt, input);
      const idle = !!tower && tower.held();   // the tower has a panel open, or the leads are not on this floor: E is not for the room
      st.prompt = story.open || idle ? null : prompts.update(player.pos);
      // E does what the prompt on screen says: it talks to Grace only when the prompt is hers (or the talk is open)
      const hers = story.open || (st.prompt && st.prompt.id === 'grace');
      // her prompt is up but you stand side-on to her: turn, so E opens the talk the prompt promised (it wants you facing her)
      if (hers && !story.open && input.hit('KeyE')) player.face(grace.pos.x, grace.pos.z);
      if (!idle && !(hers && story.step(input, st.phase)) && input.hit('KeyE') && !player.locked && st.prompt) useSave(st.prompt);
      // saved before 11:14 (owner, 13 Dec 08:30 UTC: "if they find a way to save them before the timer, then finish the
      // level there itself and give the saved message"): the strip is off, the jug is under the drip, or Grace has been
      // talked off her mat. A moment for the line about it, then her save moment, with no minute played.
      if (leads() && (st.fix.off || saves.graceAway)) {
        st.safeT = (st.safeT || 0) + dt;
        if (st.safeT >= (st.fix.off ? 1.6 : 2.6)) { st.safeT = 0; st.graceSaved = !st.fix.off; orders.close(); enter('saved'); return; }
      } else st.safeT = 0;
      if (leads() && st.t >= T.read) enter('live');
      return;
    }
    if (st.phase === 'live' && st.fix.off) {   // the strip is off or the jug is under the pipe: the drop falls, and that is all
      const t = st.t, nothing = { lever: null, breaker: null };
      stepGrace(dt, true); if (!together()) stepPartner(dt);   // on two laptops the partner is the other player's to move
      if (t - dt < 0.02 && t >= 0.02) sound.play('drop');
      pose(Math.min(t, T.strip - 0.001), nothing); saves.hold();
      if (t >= T.strip || (st.fix.how === 'jug' && P.bead.position.y < saves.jugTop())) P.bead.visible = false;
      if (leads() && t >= T.strip + 1.6) enter('saved');
      return;
    }
    if (st.phase === 'live') {
      const t = st.t;
      stepGrace(dt, true); if (!together()) stepPartner(dt);
      for (const a of [player, partner]) if (a.locked && t >= a.lockUntil) { a.locked = false; a.busy = false; }
      for (const id of Object.keys(knots)) if (t >= knots[id].open && t <= knots[id].close && (inReach(player, id) || inReach(partner, id))) st.near = true;
      stepOrders(dt, input);
      if (input.hit('KeyE') && !player.locked) {
        const id = knotFor(player);
        if (id && together()) coop.room.send('reach');
        if (id && !leads()) {   // the guest's press is judged at its own moment on the chain clock, by the host
          player.busy = true; player.locked = true; player.lockUntil = t + T.cutHold; player.play('reach', { once: true });
          coop.room.send('cut', { id, t });
        } else if (id && tryCut(player, id, t) && !together()) st.partnerAt = t + T.partnerDelay;
      }
      if (!leads()) { cues(t - dt, t, st.cut); dreadAt(t, pose(t, st.cut).falls); return; }
      if (st.partnerAt && t >= st.partnerAt) {   // the partner follows your lead, if already in place
        st.partnerAt = null;
        const id = knotFor(partner);
        if (id && !Object.keys(st.burned).length) tryCut(partner, id, t);
      }
      // a cut holds for one second. If the other strand is not cut by then, the knot ties itself again.
      for (const [id, other] of [['lever', 'breaker'], ['breaker', 'lever']]) {
        if (st.fixed[id] || st.fixed[other]) continue;   // a strand taken out before the night is out for good
        if (st.cut[id] !== null && t - st.cut[id] > T.together && (st.cut[other] === null || st.cut[other] - st.cut[id] > T.together)) { st.cut[id] = null; st.slipped = true; st.held = id; say('slipped ' + id); }
      }
      cues(t - dt, t, st.cut);
      const { falls } = pose(t, st.cut); saves.hold(); dreadAt(t, falls);
      if (t >= T.peg && !falls && st.phase === 'live') { enter('saved'); return; }
      if (t >= T.peg + 0.4 && falls && saves.graceAway && Math.hypot(grace.pos.x - s.mat[0], grace.pos.z - s.mat[2]) > 1.5) { st.graceSaved = true; enter('saved'); return; }
      if (t >= T.freeze) { st.result = outcome() || TEXT.one; enter('miss'); }   // every miss restarts the level: there is no limit on tries
      return;
    }
    if (st.phase === 'saved') {
      st.t += dt * (beat.step(dt) - 1);   // the save moment runs the room slow, then lets it back up to speed
      // while it plays she stands and looks at what missed her; then she is back on her round, and waits for anyone in
      // her way as she does before the chain (walked on regardless, she pushed a lead standing at the lever round the island)
      if (!beat.active) stepGrace(dt, false);
      if (!together()) stepPartner(dt);
      if (st.fix.off) pose(T.strip - 0.001, { lever: null, breaker: null }); else pose((st.graceSaved ? T.peg + 0.4 : T.peg) + st.t, st.cut);
      saves.hold(); if (leads() && !beat.active && st.t >= st.doneAt) enter('done'); return;
    }
    if (st.phase === 'miss') {
      player.locked = true;
      if (tower) return;   // the tower shows what happened and starts the round again
      if (st.rewind) {   // the room runs backwards
        feel('');
        if (!st.rewound) { st.rewound = true; hud.result(null); if (!leads()) sound.play('rewind'); }
        st.rewindT -= dt * (T.freeze / (reduced.matches ? 0.001 : 0.5));
        pose(Math.max(0, st.rewindT), { lever: null, breaker: null });
        if (leads() && st.rewindT <= 0) { st.rewind = false; st.rewound = false; player.locked = false; enter('read'); }
      } else if (leads() && hit('KeyR')) { st.rewind = true; st.rewound = true; st.rewindT = T.freeze; hud.result(null); sound.play('rewind'); }
      else if (!leads() && input.hit('KeyR')) coop.room.send('key', 'KeyR');
      return;
    }
    if (st.phase === 'lost') { player.locked = true; if (input.hit('KeyR')) { st.tries = 2; st.arrows = false; player.locked = false; enter('card'); } return; }
    if (st.phase === 'done') { stepGrace(dt, false); if (!together()) stepPartner(dt); }
  }
  st.partnerAt = null; st.rewind = false;

  // E on a save: done here, or on two laptops asked of the host, which does it as this player's lead
  function useSave(it) {
    if (it.id === 'grace') return;   // Grace only goes for the right words (the talk's onGood), never for a bare E
    if (leads()) it.use(player);
    else { coop.room.send('use', { id: it.id }); player.play('reach', { once: true }); }
  }

  // Playing alone, your partner is never yours to move by hand: Q, and you tell them which knot is theirs; or they ask
  // you first and you answer 1 for yes or 2 for no (src/ui/orders.js; owner, 13 Dec).
  const orders = makeOrders();
  const pname = partner.id === 'tanu' ? 'Sky' : 'Sam';
  const pSay = (text) => story.talk.say([[partner, text]], { next: true });
  const asked = new Set();
  let askIn = 3;
  function order(id) {
    orders.close();
    if (id === 'here') { const to = [player.pos.x + Math.sin(player.facing + 2.2) * 0.8, 0, player.pos.z + Math.cos(player.facing + 2.2) * 0.8]; send(partner, to); pSay('Coming.'); say('order here'); }
    else { send(partner, knots[id].stand, id); pSay(id === 'breaker' ? 'I have the breaker. Say when.' : 'I have the steam lever. Say when.'); say('order ' + id); }
    sound.play('send', 0.5);
  }
  function openOrders() {
    if (story.open) return;
    const on = errand.knot;
    orders.menu({ who: 'Tell ' + pname, said: 'Which one is theirs?', options: [
      on !== 'breaker' && { text: 'Take the breaker box by the door', go: () => order('breaker') },
      on !== 'lever' && { text: 'Take the steam lever on the coffee machine', go: () => order('lever') },
      { text: 'Come over here', go: () => order('here') },
    ] });
  }
  function partnerAsks(dt) {
    if (together() || tower || story.open || orders.isOpen || errand.knot || saves.skilletOut || st.fix.off) return;
    if ((askIn -= dt) > 0) return;
    if (asked.has('knot')) return;
    asked.add('knot'); askIn = 4;
    const mine = knotFor(player);   // you are already at one: they offer the other
    const id = mine === 'breaker' ? 'lever' : 'breaker', other = id === 'breaker' ? 'lever' : 'breaker';
    orders.ask({ who: pname, said: `Shall I take the ${knots[id].where}? You take the ${knots[other].where}.`, secs: 10,
      yes: () => order(id), no: (late) => { if (!late) order(other); } });
  }
  function stepOrders(dt, input) {
    if (together()) return;
    if (story.open) { orders.close(); return; }
    orders.tick(dt); partnerAsks(dt);
    if (!orders.step(input) && input.hit('KeyQ')) openOrders();
  }

  // What to tell the player now. One instruction at a time: the next one appears when this one is done.
  function guide(live) {
    if (together()) {   // two laptops: nobody sends anybody, you split up and cut together
      if (coop.remote?.paused && coop.remote.ph !== 'off') return { text: TEXT.theyPaused, mine: null };
      const id = knotFor(player);
      if (id && live && st.cut[id] !== null) return { text: TEXT.stepCut, mine: id };
      // "press E now" only once the ring pulses: said from the first second of the night it had people cut three seconds early
      if (id) return { text: live && st.t >= knots[id].open ? TEXT.coopNow : TEXT.coopWait, mine: id };
      const theirs = knotFor(partner);
      if (theirs) { const mine = theirs === 'lever' ? 'breaker' : 'lever'; return { text: TEXT.coopGo(knots[theirs].where, knots[mine].where), mine }; }
      return { text: TEXT.coopSplit, mine: 'both' };
    }
    // the skillet is back from the edge, so the lever cannot go: the one knot left is the breaker, and it is yours to cut
    // (the partner only cuts after you do, and the lever is no longer a cut: sent to the breaker they stood by as it blew)
    if (saves.skilletOut) {
      const mine = 'breaker';
      if (live && st.cut[mine] !== null) return { text: TEXT.stepCut, mine };
      if (!inReach(player, mine)) return { text: TEXT.stepWalk(knots[mine].where), mine };
      return { text: live ? TEXT.stepNow : TEXT.stepWait, mine };
    }
    const sent = errand.knot;
    if (!sent) return { text: TEXT.stepSend, mine: null };
    const mine = sent === 'breaker' ? 'lever' : 'breaker';
    if (live && st.cut[mine] !== null) return { text: TEXT.stepCut, mine };
    if (!inReach(player, mine)) return { text: TEXT.stepWalk(knots[mine].where), mine };
    return { text: live ? TEXT.stepNow : TEXT.stepWait, mine };
  }

  // once a frame: what only needs to look right
  function frame(dt, time) {
    coopSend(); coopHold();
    hud.tick(dt, tmp);
    story.frame(dt, st.phase, st.paused);
    const read = st.phase === 'read', live = st.phase === 'live';
    saves.frame(dt); jugFollows();
    st.prompt = read && !story.open && !(tower && tower.held()) ? prompts.update(player.pos) : (prompts.hide(), null);
    const g = !tower && (read || live) ? (st.fix.off ? { text: TEXT.rootTip, mine: null } : guide(live)) : null;   // the tower tells the lead nothing
    if (g && g.text !== st.said) { st.said = g.text; hud.tip(g.text, 1e9); sound.play('send'); }
    for (const id of Object.keys(knots)) {
      const k = knots[id], open = live && st.t >= k.open && st.t <= k.close && st.cut[id] === null && !st.burned[id];
      if (!tower && (read || live)) hud.label(id, k.name, k.at.toArray(), 'knot'); else hud.unlabel(id);
      k.ring.visible = !!g && (g.mine === id || g.mine === 'both' || open);
      k.ring.scale.setScalar(open ? 0.75 + 0.1 * Math.sin(time * 30) : 1);
    }
    marker.visible = false;
    if (live && st.t > T.breaker && st.cut.breaker === null && !reduced.matches) { camera.position.x += Math.sin(time * 80) * 0.004; camera.position.y += Math.cos(time * 95) * 0.004; }
  }

  const mission = {
    beat,
    st, T, knots, hud, pose, player, partner, grace, send, order, orders, chain, story, prompts, kitchenSaves: saves, get coop() { return coop; },
    // the saves before the drop, for the tower's round: [{ id, name, action, key, reach, at(), when(), use() }]
    get saves() { return saves.saves; },
    // make the strip safe before the bead falls (the tower's first way to save Grace): how says what was done
    fix(how) { if (st.phase !== 'read' || st.fix.off) return false; st.fix = { off: true, how }; say('fix ' + how); return true; },
    unfix() { st.fix = { off: false }; },
    // the leads step out of the lift again (the tower: they left this floor and came back). Grace and the room stay as they are.
    arrive() {
      player.teleport(s.start_a[0], s.start_a[2], Math.PI); partner.teleport(s.start_b[0], s.start_b[2], Math.PI);
      errand.path = []; errand.knot = null; marker.visible = false; player.locked = false;
      if (tower && st.phase === 'read' && !saves.graceAway) { graceU = graceWant = 12 - tower.left(); gracePos(graceU, tmp); grace.teleport(tmp.x, tmp.z); }   // where her round has taken her meanwhile
      play.follow.yaw = Math.atan2(isl.x - s.start_a[0], isl.z - s.start_a[2]); play.follow.pitch = -0.08;
    },
    start() {
      // the lead picked on the home screen plays; the other one is the partner
      let lead = player.id;
      try { lead = JSON.parse(localStorage.getItem('bat.lead') || 'null') || lead; } catch { /* keep */ }
      if (coop && ['sam', 'tanu'].includes(new URLSearchParams(location.search).get('lead'))) lead = new URLSearchParams(location.search).get('lead');   // co-op: the lead the room gave you
      if (lead !== player.id && lead === partner.id) player.swapLook(partner);
      for (const a of [player, partner, grace]) a.root.visible = true; sound.unlock(); sound.bed('rain', true); sound.bed('hum', true); music.play('kitchen'); st.tries = 2; st.arrows = false; st.paused = false; play.frozen = false; hud.show(true); story.start(); enter(together() ? 'wait' : 'card'); },
    stop() { story.stop(); for (const k of Object.values(knots)) k.ring.visible = false; marker.visible = false; hud.clearLabels(); for (const a of [player, partner, grace]) a.root.visible = false; sound.quiet(); music.stop(); st.phase = 'off'; hud.show(false); resetWorld(); renderer.toneMappingExposure = exposure; },
    // co-op: pausing only takes your hands off; the night and your partner carry on. Losing focus (auto) never pauses it
    pause(on, auto) {
      if (together()) {
        if (auto || st.phase === 'off' || !!st.menu === on) return;
        st.menu = on; play.input.enabled = !on; play.input.release();
        hud.card(on ? TEXT.paused : null, on ? TEXT.coopPausedSmall : '');
        if (!on && st.phase === 'wait') hud.card(TEXT.wait, TEXT.waitSmall);
        return;
      }
      if (st.phase === 'off' || st.paused === on) return; st.paused = on; play.frozen = on; story.pause(on); hud.card(on ? TEXT.paused : null, on ? TEXT.pausedSmall : ''); if (!on && st.phase === 'card') hud.card(TEXT.card1, TEXT.card2); },
    restart() { st.paused = false; st.menu = false; play.input.enabled = true; play.frozen = false; story.pause(false); this.start(); },
    step, frame,
    // for tests: jump the clock
    skipTo(phase, t = 0) { enter(phase); st.t = t; },
  };
  hud.show(false);
  for (const a of [player, partner, grace]) a.root.visible = false;   // nobody stands in the room until a mission starts
  // the chain with nothing cut (what the film shows, and every run until a cut) is worked out now, behind the loading
  // screen: finding the skillet's push and simulating the chain took half a second on the frame the level started
  chain.framesFor({ lever: null, breaker: null });
  chain.framesFor({ lever: 0, breaker: null });   // the skillet pushed back: the lever never goes
  play.hooks.push(step);
  return mission;
}
