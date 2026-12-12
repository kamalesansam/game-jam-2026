// Domino city. A loose billboard leans over the bus stop on Loom Street; the next gust brings it down on whoever is
// waiting. Bring it down now, while the street is empty, with a domino the size of a matchbox: each piece can knock
// over one about one and a half times its size, if it can reach it. Three pieces are missing from the line; choose them
// from the crate, set them on the line (wheel turns a held piece), then tip the first, smallest one.
import * as THREE from 'three';

const H0 = 0.3, GROW = 1.42, N = 8;            // the first piece is 30 cm; each is 1.42x the last
const LINE_Z = 0, X0 = -5;
const MISSING = [2, 5, 7];
const TRAY = [0.605, 1.73, 3.47, 1.4, 2.9];   // three right sizes and two that look close
const BB_MASS = 25000;                        // the billboard: steel, heavier than the biggest piece
const MAX_RATIO = 1.62;                       // the biggest step up a falling piece can push over

function pipTexture(kit) {
  return kit.canvasTex(128, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#16171b'); gr.addColorStop(1, '#0b0b0d');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9ccd3'; g.fillRect(14, h / 2 - 2, w - 28, 4);
    const pip = (x, y) => { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); };
    for (const [x, y] of [[32, 34], [96, 94], [64, 64], [32, 162], [96, 162], [32, 222], [96, 222]]) pip(x, y);
    g.strokeStyle = '#c8231b'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  });
}
function billboardTexture(kit) {
  return kit.canvasTex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1a0506'); gr.addColorStop(1, '#3a0809');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4f4f6'; g.font = '700 68px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center';
    g.fillText('LOOM STREET', w / 2, 120);
    g.fillStyle = '#c9ccd3'; g.font = '600 30px "Segoe UI", Arial, sans-serif'; g.fillText('OPEN ALL NIGHT', w / 2, 175);
    g.strokeStyle = '#c8231b'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
  });
}

export default {
  id: 'domino', title: 'Domino city', short: 'Domino city',
  goal: 'Bring the loose billboard down onto the empty road, with the smallest domino.',
  story: 'The billboard over the bus stop has one bolt left. At eight tomorrow, the queue stands under it. Bring it down tonight, the small way.',
  keys: 'Click a piece in the crate to pick it up. Click the line to set it down; wheel turns it. Click a set piece to lift it again. Space or a click on the smallest piece tips it. Right-drag looks around, wheel zooms. R restarts, M goes back to the games.',
  hints: [
    'A falling piece only knocks over the next one if it can reach it: no further away than its own height.',
    'A piece can push over one about one and a half times its own size, no bigger.',
    'Check each gap from both sides: the new piece has to fall far enough and be strong enough for the one after it.',
  ],
  build(kit) {
    const { phys, group, camera, controls, sparks, mist, sound } = kit;
    camera.position.set(-8.5, 4.6, 10.5); controls.target.set(1.2, 1.4, 0.8);

    // ---- the street
    const ground = kit.wetGround(60, 12); group.add(ground);
    phys.box([30, 0.5, 30], null, { pos: [0, -0.5, 0], kind: 'static', friction: 0.8 });
    if (!kit.state.sky) kit.state.sky = kit.skyline(kit.scene, { radius: 34 });
    const curb = new THREE.Mesh(new THREE.BoxGeometry(40, 0.18, 0.4), new THREE.MeshStandardMaterial({ color: 0x55585f, roughness: 0.7 }));
    curb.position.set(0, 0.09, -4); curb.receiveShadow = true; group.add(curb);
    // a white guide line on the road: the line the pieces stand on
    const line = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.06), new THREE.MeshBasicMaterial({ color: 0x9da0a8, transparent: true, opacity: 0.45 }));
    line.rotation.x = -Math.PI / 2; line.position.set(X0 + 7.5, 0.005, LINE_Z); group.add(line);

    // light: a cold street lamp from above, a warm sodium spill, a red rim from the billboard
    const hemi = new THREE.HemisphereLight(0x8090b0, 0x101014, 0.35); group.add(hemi);
    const key = new THREE.SpotLight(0xdfe6ff, 260, 40, 0.75, 0.5, 1.6);
    key.position.set(-2, 13, 6); key.target.position.set(2, 0, 0); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; group.add(key, key.target);
    const sodium = new THREE.PointLight(0xffa04a, 40, 18, 2); sodium.position.set(-8, 5, -5); group.add(sodium);
    const red = new THREE.PointLight(0xff2a1a, 30, 14, 2); red.position.set(12, 4, 2); group.add(red);
    // the lamp post itself
    const postMat = new THREE.MeshStandardMaterial({ color: 0x202226, metalness: 0.8, roughness: 0.35 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 12), postMat); lamp.position.set(-8, 3.5, -5); group.add(lamp);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, 1.2) })); bulb.position.set(-8, 6.9, -4.6); group.add(bulb);

    // ---- the bus stop behind the billboard: glass, a bench, a timetable
    const stop = new THREE.Group(); stop.position.set(10, 0, -3.2); group.add(stop);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0, transmission: 0 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.3, 0.04), glassMat); back.position.set(0, 1.25, -0.6); stop.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.5), postMat); roof.position.set(0, 2.45, 0); stop.add(roof);
    for (const x of [-1.8, 1.8]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.45, 0.08), postMat); p.position.set(x, 1.22, -0.6); stop.add(p); }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.4), postMat); bench.position.set(0, 0.5, -0.3); stop.add(bench);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.7) })); sign.position.set(1.5, 1.4, -0.57); stop.add(sign);
    phys.box([1.9, 1.25, 0.75], null, { pos: [10, 1.25, -3.2], kind: 'static' });

    // ---- the pieces
    const tex = pipTexture(kit);
    const side = new THREE.MeshStandardMaterial({ color: 0x0d0d10, roughness: 0.25, metalness: 0.3 });
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, metalness: 0.2, emissive: 0xc8231b, emissiveIntensity: 0 });
    const dims = (h) => [h / 6, h, h / 2];   // thickness along the line, height, width
    function pieceMesh(h, ghost = false) {
      const [t, , w] = dims(h);
      // the broad faces (+-x, across the line) carry the pips; the edges are black lacquer
      const m = new THREE.Mesh(new THREE.BoxGeometry(t, h, w), ghost
        ? new THREE.MeshBasicMaterial({ color: 0xe9e9ee, transparent: true, opacity: 0.35, depthWrite: false })
        : [face, face, side, side, side, side]);
      if (!ghost) { m.castShadow = true; m.receiveShadow = true; }
      return m;
    }
    const pieces = [];   // standing on the line: {h, mesh, body, mine, index, hit, assisted}
    function addPiece(h, x, yaw = 0, mine = false) {
      const mesh = pieceMesh(h); group.add(mesh);
      const [t, , w] = dims(h);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const body = phys.box([t / 2, h / 2, w / 2], mesh, { pos: [x, h / 2, LINE_Z], quat: [q.x, q.y, q.z, q.w], mass: 40 * h * h * h + 0.05, friction: 0.7, restitution: 0.02,
        spin: 0.2, knock: { min: 0.5, sound: h < 0.5 ? 'early' : h < 1.6 ? 'box' : 'tray', full: 3 + h, on: (b, dv) => { if (dv > 1.5) dust(p, dv); } } });
      const p = { h, mesh, body, mine, x, yaw, hit: false, assisted: false, fallen: false };
      pieces.push(p);
      return p;
    }
    // ideal places, from the sizes: gap = 0.55 h + thickness
    const xs = [], hs = [];
    { let x = X0; for (let i = 0; i < N; i++) { const h = H0 * GROW ** i; hs.push(h); xs.push(x); x += 0.55 * h + h / 6; } }
    for (let i = 0; i < N; i++) if (!MISSING.includes(i)) addPiece(hs[i], xs[i]);

    // ---- the billboard: a lit panel on two legs, one body, standing at the end of the line
    const BB = { h: 5.2, w: 4.4, t: 0.3 };
    const bbX = xs[N - 1] + 0.55 * hs[N - 1] + hs[N - 1] / 6 + 0.25;
    const bb = new THREE.Group(); group.add(bb);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(BB.t, 2.4, BB.w), [postMat, postMat, postMat, postMat, postMat, postMat]);
    panel.position.y = BB.h / 2 - 1.2; bb.add(panel);
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(BB.w - 0.2, 2.2), new THREE.MeshStandardMaterial({ map: billboardTexture(kit), emissive: 0xffffff, emissiveMap: billboardTexture(kit), emissiveIntensity: 1.6 }));
    lit.rotation.y = -Math.PI / 2; lit.position.set(-BB.t / 2 - 0.01, BB.h / 2 - 1.2, 0); bb.add(lit);
    for (const z of [-1.4, 1.4]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, BB.h - 2.4, 0.16), postMat); leg.position.set(0, -BB.h / 2 + (BB.h - 2.4) / 2, z); bb.add(leg); }
    bb.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const bbBody = phys.box([BB.t / 2, BB.h / 2, BB.w / 2], bb, { pos: [bbX, BB.h / 2, LINE_Z], mass: BB_MASS, friction: 0.8, spin: 0.2,
      knock: { min: 1.2, sound: 'crash', full: 6 } });
    const bbState = { hit: false, down: false };

    // ---- the pallet of spare pieces, in front of the line: each lies flat, face up
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(8, 0.14, 4), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.6, metalness: 0.5 }));
    pallet.position.set(0, 0.07, 4.6); pallet.receiveShadow = true; group.add(pallet);
    const spares = [];
    { let x = -3.6; TRAY.forEach((h, i) => {
      const m = pieceMesh(h); const w = h / 2;
      m.rotation.set(0, Math.PI / 2, Math.PI / 2);   // flat on its back, its length running away from the camera
      m.position.set(x + w / 2, 0.14 + h / 12, 4.6); x += w + 0.45;
      m.userData.spare = { h, i }; group.add(m); spares.push(m);
    }); }

    // ---- reach rings: while holding a piece, each standing piece shows how far it can fall
    const rings = new THREE.Group(); group.add(rings); rings.visible = false;
    function drawRings() {
      rings.clear();
      for (const p of pieces) {
        const r = new THREE.Mesh(new THREE.RingGeometry(p.h * 0.97, p.h, 64, 1, -0.5, 1), new THREE.MeshBasicMaterial({ color: 0xc8231b, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
        r.rotation.x = -Math.PI / 2; r.position.set(p.x, 0.01, LINE_Z); rings.add(r);
      }
    }

    // ---- input
    let held = null, ghost = null, tipped = false, lastMove = 0;
    const startPiece = pieces.find((p) => p.h === hs[0]);
    function hold(h, fromSpare) {
      held = { h, spare: fromSpare, yaw: 0 };
      ghost = pieceMesh(h, true); group.add(ghost);
      if (fromSpare) fromSpare.visible = false;
      rings.visible = true; drawRings();
      kit.tip('Click the line to set it down. Wheel turns it.', 3);
    }
    function drop() {
      if (!held) return;
      const x = ghost.position.x, t = held.h / 6;
      const clash = pieces.some((p) => Math.abs(p.x - x) < (p.h / 6 + t) / 2 + Math.max(p.h, held.h) / 4 * Math.abs(Math.sin(held.yaw)) + 0.03)
        || Math.abs(bbX - x) < BB.t / 2 + t / 2 + 0.05;
      if (ghost.visible && clash) { kit.tip('No room there: it would stand inside another piece.', 2); return; }
      if (ghost.visible && Math.abs(ghost.position.z - LINE_Z) < 1.5) {
        const p = addPiece(held.h, ghost.position.x, held.yaw, true);
        p.spare = held.spare;
        sound.play(held.h < 0.8 ? 'early' : 'box', 0.6);
      } else if (held.spare) held.spare.visible = true;
      group.remove(ghost); ghost = null; held = null; rings.visible = false;
    }
    function tip() {
      if (tipped || !kit.live) return;
      if (held) { drop(); if (held) { if (held.spare) held.spare.visible = true; group.remove(ghost); ghost = null; held = null; rings.visible = false; } }
      tipped = true; lastMove = 0;
      phys.impulse(startPiece.body, [0.9 * 40 * H0 ** 3, 0, 0], [startPiece.x, H0 * 0.95, LINE_Z]);
      startPiece.hit = true; sound.play('early', 0.8);
      sparks.burst(new THREE.Vector3(startPiece.x - 0.05, H0, 0), 20, { speed: 1.5, color: [1, 0.3, 0.2], size: 0.04, life: 0.5 });
      kit.look(new THREE.Vector3(startPiece.x + 1, 0.6, 0), 6, 1.5);
      kit.slow(0.5, 0.6);
    }
    function dust(p, dv) {
      const at = phys.getPos(p.body); at.y = 0.05;
      mist.burst(at, Math.min(40, 6 + p.h * 10), { speed: 0.6 + dv * 0.3, color: [0.16, 0.16, 0.18], size: 0.25 + p.h * 0.15, life: 1.6, gravity: 0.05, grow: 2, dir: new THREE.Vector3(0, 0.6, 0), spread: 1.8 });
    }
    function landed() {
      if (bbState.down) return;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(bb.quaternion);
      if (up.y > 0.25) return;
      bbState.down = true;
      const at = bb.position.clone(); at.y = 0.2;
      kit.shake(0.8);
      mist.burst(at, 220, { speed: 5, color: [0.18, 0.18, 0.2], size: 0.9, life: 2.4, gravity: 0.02, grow: 3, dir: new THREE.Vector3(0, 0.25, 0), spread: 2.5 });
      sparks.burst(at.clone().add(new THREE.Vector3(1.5, 0.3, 0)), 260, { speed: 9, color: [1, 0.55, 0.25], size: 0.07, life: 1.3 });
      sparks.burst(at.clone().add(new THREE.Vector3(1.5, 0.3, 0)), 80, { speed: 5, color: [1, 0.15, 0.1], size: 0.1, life: 1.0 });
      sound.play('glass', 0.9);
      lit.material.emissiveIntensity = 0.15;   // the lights die as it lands
      red.intensity = 0;
      kit.win('The billboard is down, on an empty street.', 'Tomorrow it would have come down on the queue at the bus stop. A domino the size of a matchbox brought it down tonight instead.', 2400);
    }

    // the hit: a piece starts to lean when the one before it touches it. Pushes stay physical; this only makes up the
    // energy a 1.4x step loses in a simulation, and only if the piece can reach and the step up is not too big.
    function lean(p) { const up = new THREE.Vector3(0, 1, 0).applyQuaternion(p.mesh.quaternion); return Math.acos(Math.min(1, up.y)); }
    function chainCheck() {
      const order = [...pieces].sort((a, b) => a.x - b.x);
      for (let i = 0; i < order.length; i++) {
        const a = order[i], b = order[i + 1] || null;
        if (lean(a) > 0.08) a.hit = true;
        if (lean(a) > 1.2) a.fallen = true;
        if (!a.hit) continue;
        // what the leaning piece touches: its top reaches out to x + h sin(lean)
        const reach = a.x + a.h * Math.sin(Math.min(lean(a), Math.PI / 2)) + a.h / 12;
        const next = b ? b : { x: bbX, h: BB.h, billboard: true };
        const nextX = next.x - (next.billboard ? BB.t / 2 : next.h / 12);
        if (reach < nextX || a.assisted) continue;
        a.assisted = true;
        const ratio = next.h / a.h;
        const yawOff = Math.abs(Math.sin(((next.yaw || 0) - (a.yaw || 0))));
        const contact = new THREE.Vector3(nextX, Math.min(a.h, next.h) * 0.9, LINE_Z);
        sparks.burst(contact, 12 + a.h * 30, { speed: 2 + a.h, color: [1, 0.35, 0.2], size: 0.03 + a.h * 0.02, life: 0.6, dir: new THREE.Vector3(-1, 0.4, 0), spread: 1 });
        if (ratio > MAX_RATIO || yawOff > 0.6) { a.blocked = ratio > MAX_RATIO ? 'heavy' : 'crooked'; continue; }
        const body = next.billboard ? bbBody : next.body;
        const mass = next.billboard ? BB_MASS : 40 * next.h ** 3 + 0.05;
        phys.impulse(body, [mass * (next.billboard ? 1.1 : 0.9), 0, 0], [nextX, next.h * 0.92, LINE_Z]);
        if (next.billboard) {
          bbState.hit = true;
          kit.slow(0.22, 1.6); kit.look(new THREE.Vector3(bbX + 2, 2, 0), 13, 1.2);
          sound.play('bang', 0.9);
          sparks.burst(contact, 120, { speed: 7, color: [1, 0.6, 0.3], size: 0.06, life: 1.1 });
        } else {
          next.hit = true;
          if (next.h > 1.5) kit.look(new THREE.Vector3(next.x + next.h * 0.4, next.h * 0.4, 0), 4 + next.h * 2.2, 1.2);
        }
      }
    }

    return {
      start() { kit.tip('Three pieces are missing. Pick them from the crate in front.', 5); },
      down(e) {
        if (tipped) return;
        if (held) { drop(); return; }
        const hit = kit.pick(e, [...spares.filter((s) => s.visible), ...pieces.map((p) => p.mesh)]);
        if (!hit) return;
        let o = hit.object; while (o && !o.userData.spare && !pieces.some((p) => p.mesh === o)) o = o.parent;
        if (!o) return;
        if (o.userData.spare) { hold(o.userData.spare.h, o); return; }
        const p = pieces.find((x) => x.mesh === o);
        if (p === startPiece) { tip(); return; }
        if (p.mine) { phys.remove(p.body); group.remove(p.mesh); pieces.splice(pieces.indexOf(p), 1); hold(p.h, p.spare); }
        else kit.tip('That piece is fixed to the line.', 2);
      },
      move(e) {
        if (!held || !ghost) return;
        const at = kit.onPlane(e, 0);
        if (!at) { ghost.visible = false; return; }
        ghost.visible = true;
        const x = THREE.MathUtils.clamp(at.x, X0 + 0.2, bbX - 0.6);
        ghost.position.set(x, held.h / 2, LINE_Z); ghost.rotation.y = held.yaw;
      },
      wheel(e) {
        if (!held) return false;
        held.yaw += Math.sign(e.deltaY) * Math.PI / 12; if (ghost) ghost.rotation.y = held.yaw; return true;
      },
      key(e) { if (e.code === 'Space') tip(); },
      // test hooks: place a spare of size h at x, tip the first piece
      test: { place(h, x, yaw = 0) { const sp = spares.find((m) => m.visible && Math.abs(m.userData.spare.h - h) < 0.01); if (sp) sp.visible = false; return addPiece(h, x, yaw, true); }, tip, xs, hs, pieces, bbX, bbState },
      fixed() {
        if (!tipped) return;
        chainCheck();
        landed();
        // is anything still moving?
        let moving = false;
        for (const p of pieces) if (phys.getVel(p.body).length() > 0.05) moving = true;
        if (phys.getVel(bbBody).length() > 0.05) moving = true;
        lastMove = moving ? 0 : lastMove + 1 / 60;
        if (lastMove > 1.5 && !bbState.down && kit.live) {
          const order = [...pieces].sort((a, b) => a.x - b.x);
          const stop = order.findIndex((p) => !p.hit);
          const last = stop > 0 ? order[stop - 1] : order[order.length - 1];
          const n = stop < 0 ? order.length : stop;
          let why = last.blocked === 'heavy' ? 'The next piece was too heavy for it: more than one and a half times its size.'
            : last.blocked === 'crooked' ? 'The next piece stood crooked, so the push went sideways.'
              : 'It fell short: the next piece stood further away than it could reach.';
          if (stop < 0 && !bbState.down) why = 'The last piece could not reach the billboard, or it was too small to push it.';
          const hint = last.blocked === 'heavy' ? 'A piece can push over one about one and a half times its own size, no bigger. Check the gap from both sides.'
            : last.blocked === 'crooked' ? 'Turn the piece with the wheel so it faces along the line.'
              : 'A falling piece only reaches as far as its own height. Move the next one closer, or use a taller piece.';
          kit.fail(`The chain stopped after piece ${n}.`, why, hint);
        }
      },
      update() {
        if (bbState.hit && !bbState.down) {   // the billboard's light flickers as it goes
          lit.material.emissiveIntensity = 1.2 + Math.random() * 0.8;
        }
      },
    };
  },
};
