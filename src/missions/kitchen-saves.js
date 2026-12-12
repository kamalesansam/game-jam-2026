import * as THREE from 'three';
import { sound } from '../engine/sound.js';

// Level 2's saves you can make in the forty seconds before the drop falls. Each one is a real thing in the room, and
// each one stops a death; nothing here is done for its own sake.
//   jug      carry the steel jug and stand it on the strip under the pipe: the drop lands in the jug   (stops the chain)
//   strip    switch the power strip off at its rocker: the drop lands on a dead strip, no spark           (stops the chain)
//   skillet  push the skillet back from the edge: the tray has nothing to shove into the steam lever        (one strand)
//   grace    the right words send Grace to check the front door: the rack comes down on an empty mat       (saves Grace)
// The two knots (steam lever, breaker) stay as they were. The tower hunt uses the same list (mission.saves).
//
// A save that stops the chain sets st.fix = { off: true, how } (the same flag the tower's round reads).
export function makeKitchenSaves({ room, camera, hud, player, partner, grace, st, stripAt, route }) {
  const P = room.props, isl = room.data.island;
  const tmp = new THREE.Vector3(), box = new THREE.Box3();
  const restOf = new Map();
  const keep = (o) => { if (o) restOf.set(o, { p: o.position.clone(), q: o.quaternion.clone() }); };
  [P.metal_jug, P.skillet, P.power_strip].forEach(keep);

  // the strip's rocker light, if the room has one: dark once it is switched off
  const lamps = [];
  room.group.traverse((o) => { if (o.isMesh && /strip_(switch|led|lamp)/i.test(o.name)) lamps.push({ o, m: o.material, dark: null }); });
  const lampsOn = (on) => { for (const l of lamps) { if (!l.dark) { l.dark = l.m.clone(); if (l.dark.emissive) l.dark.emissive.setHex(0); l.dark.emissiveIntensity = 0; } l.o.material = on ? l.m : l.dark; } };

  // the player's right hand, for carrying the jug
  // co-op: whoever pressed E does it (on the host, the guest's lead is `partner`), so the jug goes in that person's hand
  let hand = null, carrier = player;
  const findHand = (who) => { carrier = who || player; hand = null; carrier.look?.model.traverse((o) => { if (!hand && o.isBone && /(right.?hand|r_hand)$/i.test(o.name)) hand = o; }); };
  const byId = (id) => [player, partner].find((a) => a && a.id === id) || player;

  // where the jug stands to catch the drop: on the strip, its mouth under the pipe
  const jugTo = new THREE.Vector3(room.data.drip ? room.data.drip.start[0] : stripAt.x, 0, room.data.drip ? room.data.drip.start[2] : stripAt.z);
  let jugLift = 0.05, jugTop = 0.2;
  if (P.metal_jug) {
    box.setFromObject(P.metal_jug); jugLift = P.metal_jug.getWorldPosition(tmp).y - box.min.y; jugTop = box.max.y - box.min.y;
  }
  const door = room.data.door ? room.data.door.pos : [3.2, 0, 4];
  const doorWait = [door[0] - 0.35, 0, door[2] - 0.55];

  const S = { carrying: false, jug: false, strip: false, skillet: false, grace: false, gracePath: [] };
  const put = (o, x, y, z) => { o.parent.updateMatrixWorld(true); o.position.copy(o.parent.worldToLocal(tmp.set(x, y, z))); };

  const reading = () => st.phase === 'read';
  const nearJugSpot = () => Math.hypot(player.pos.x - jugTo.x, player.pos.z - jugTo.z) < 1.5;
  // two laptops: only the lead holding the jug can set it down, and only their hands are full (who = the lead asking;
  // left out, it is this screen's own)
  const holds = (who) => S.carrying && (who || player) === carrier;
  const saves = [
    { id: 'jug', name: 'Steel jug', action: 'Pick up', reach: 1.2, at: () => P.metal_jug.getWorldPosition(tmp).setY(isl.top + 0.25),
      when: () => reading() && P.metal_jug && !S.carrying && !S.jug, use: (who) => { S.carrying = true; findHand(who); sound.play('send'); } },
    { id: 'jug_set', name: 'Under the drip', action: 'Set the jug down', reach: 1.5, at: () => tmp.set(jugTo.x, isl.top + 0.3, jugTo.z),
      when: (who) => reading() && holds(who), use: (who) => { if (!who || who === carrier) setJug(); } },
    { id: 'strip', name: 'Power strip', action: 'Switch off', reach: 1.3, at: () => tmp.set(stripAt.x, isl.top + 0.12, stripAt.z),
      when: (who) => reading() && !S.strip && !holds(who), use: () => { S.strip = true; lampsOn(false); sound.play('cut'); fix('strip'); } },
    { id: 'skillet', name: 'Skillet', action: 'Push back from the edge', reach: 1.25, at: () => P.skillet.getWorldPosition(tmp).setY(isl.top + 0.15),
      when: (who) => reading() && P.skillet && !S.skillet && !holds(who), use: (who) => moveSkillet(who) },
  ];
  function fix(how) { if (!st.fix || !st.fix.off) st.fix = { off: true, how }; }
  function setJug() {
    S.carrying = false; S.jug = true;
    put(P.metal_jug, jugTo.x, isl.top + 0.035 + jugLift, jugTo.z); P.metal_jug.quaternion.copy(restOf.get(P.metal_jug).q);
    sound.play('cut'); fix('jug');
  }
  // the skillet goes back the way it would slide, onto the middle of the island
  const skilletFrom = room.data.spots.skillet, skilletIn = [skilletFrom[0] + 0.05, skilletFrom[2] + (isl.z - skilletFrom[2]) * 0.9];
  function moveSkillet(who = player) {
    S.skillet = true; who.play('reach', { once: true }); sound.play('scrape', 0.5);
    S.skilletAnim = 0;
  }
  // Grace: the right answer sends her to the front door, where she stays
  function graceAway() {
    if (S.grace) return;
    S.grace = true; S.gracePath = route([grace.pos.x, grace.pos.z], [doorWait[0], doorWait[2]]);
  }

  return {
    S, saves,
    // is a save on this list keeping the skillet off the lever?
    get skilletOut() { return S.skillet; },
    get graceAway() { return S.grace; },
    sendGrace: graceAway,
    // the jug alone goes back to rest (a jug still in a hand when the drop falls caught nothing); other saves stay made
    dropJug() {
      const r = P.metal_jug && restOf.get(P.metal_jug);
      if (r) { P.metal_jug.position.copy(r.p); P.metal_jug.quaternion.copy(r.q); }
      S.carrying = false;
    },
    reset() {
      for (const [o, r] of restOf) { o.position.copy(r.p); o.quaternion.copy(r.q); }
      Object.assign(S, { carrying: false, jug: false, strip: false, skillet: false, grace: false, gracePath: [], skilletAnim: null });
      lampsOn(true); st.fix = { off: false };
    },
    // Grace on her way to the door (true while this moves her instead of her round)
    stepGrace(dt) {
      if (!S.grace) return false;
      grace.busy = false;
      const next = S.gracePath[0];
      if (!next) { grace.glide(grace.pos.x, grace.pos.z, dt); grace.face(door[0], door[2] + 2, dt); return true; }
      const dx = next[0] - grace.pos.x, dz = next[1] - grace.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { S.gracePath.shift(); return true; }
      const k = Math.min(1, (1.15 * dt) / d); grace.glide(grace.pos.x + dx * k, grace.pos.z + dz * k, dt);
      return true;
    },
    // once a frame: the jug in the hand, the skillet sliding back
    frame(dt) {
      if (S.carrying && P.metal_jug) {
        if (hand) { hand.getWorldPosition(tmp); put(P.metal_jug, tmp.x, tmp.y - jugTop * 0.55, tmp.z); }
        else { put(P.metal_jug, carrier.pos.x + Math.sin(carrier.facing) * 0.35, 0.95, carrier.pos.z + Math.cos(carrier.facing) * 0.35); }
      }
      if (S.skilletAnim !== null && S.skilletAnim !== undefined && P.skillet) {
        S.skilletAnim = Math.min(1, S.skilletAnim + dt / 0.5);
        const e = 1 - (1 - S.skilletAnim) ** 3, r = restOf.get(P.skillet);
        P.skillet.parent.updateMatrixWorld(true);
        const from = P.skillet.parent.localToWorld(r.p.clone());
        put(P.skillet, from.x + (skilletIn[0] - skilletFrom[0]) * e, from.y, from.z + (skilletIn[1] - skilletFrom[2]) * e);
        if (S.skilletAnim >= 1) S.skilletAnim = null;
      }
    },
    // keep the moved skillet where it was put, over whatever the chain's physics posed
    hold() {
      if (S.skillet && S.skilletAnim === null && P.skillet) {
        const r = restOf.get(P.skillet); P.skillet.parent.updateMatrixWorld(true);
        const from = P.skillet.parent.localToWorld(r.p.clone());
        put(P.skillet, from.x + skilletIn[0] - skilletFrom[0], from.y, from.z + skilletIn[1] - skilletFrom[2]); P.skillet.quaternion.copy(r.q);
      }
      if (S.jug && P.metal_jug) { put(P.metal_jug, jugTo.x, isl.top + 0.035 + jugLift, jugTo.z); }
    },
    jugTop: () => isl.top + 0.035 + jugTop,
    // co-op: the host sends this in its snapshot; the guest applies it (small: it goes eight times a second)
    netState() { return [S.carrying ? carrier.id : 0, +S.jug, +S.strip, +S.skillet, +S.grace, st.fix.off ? st.fix.how : 0]; },
    applyNetState(n) {
      if (!n) return;
      const [c, j, sp, sk, g, fx] = n;
      if (c && !S.carrying) { S.carrying = true; findHand(byId(c)); }
      if (!c && S.carrying && !j) S.carrying = false;
      if (j && !S.jug) setJug();
      if (sp && !S.strip) { S.strip = true; lampsOn(false); sound.play('cut'); }
      if (sk && !S.skillet) moveSkillet(partner);
      if (g && !S.grace) graceAway();
      st.fix = fx ? { off: true, how: fx } : { off: false };
    },
  };
}
