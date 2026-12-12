// Spark and fuse. The Loom Street lights night: the fireworks crew went home sick and left the rack wired on the
// roof, with a card that says the order: red, white, silver, then the big one. One match lights the whole show,
// if the fuses carry the flame in the right order, and nowhere near the gas canister the roofers left behind.
// A fuse burns at the same speed everywhere, so the longer way round arrives later. Click a fuse to cut it,
// click a gap to join it with a spare length (two spares), then strike the match.
import * as THREE from 'three';

const SPEED = 1.5;          // metres of fuse a second
const PIECE = 0.12;         // the fuse is drawn as short pieces that blacken as the flame passes
const ORDER = ['red', 'white', 'silver', 'finale'];
const COLORS = { red: [1, 0.12, 0.08], white: [1, 1, 1], silver: [0.72, 0.78, 0.9], finale: [1, 0.25, 0.15] };
const NAMES = { red: 'Red', white: 'White', silver: 'Silver', finale: 'The big one' };

// the rack, on a grid in metres: x across, z toward the camera
const NODES = {
  M: [-7, 0], A: [-5, 0], G: [-5, 3], W: [-4, -2], B: [-2, 0], R: [-2, -2], C: [1, 0], S: [1, -2], D: [4, 0], F: [4, -2],
};
const ROCKET = { R: 'red', W: 'white', S: 'silver', F: 'finale' };
// fuses: [from, to, 'fuse' | 'gap']
const LINKS = [
  ['M', 'A', 'fuse'], ['A', 'G', 'fuse'], ['A', 'W', 'fuse'], ['A', 'B', 'fuse'], ['B', 'R', 'fuse'],
  ['R', 'W', 'gap'], ['B', 'C', 'fuse'], ['C', 'S', 'fuse'], ['C', 'D', 'fuse'], ['D', 'F', 'fuse'], ['B', 'G', 'gap'],
];

export default {
  id: 'fuse', title: 'Spark and fuse', short: 'Spark and fuse',
  goal: 'One match lights the whole show: red, white, silver, then the big one. Keep the flame away from the gas.',
  story: 'Loom Street\'s lights night. The fireworks crew went home and left the rack wired on the roof, with one match and a card: red, white, silver, then the big one.',
  keys: 'Click a fuse to cut it (click again to mend it). Click a dashed gap to join it with a spare length; you have two. Click the matchbox or press Space to strike. Right-drag looks around, wheel zooms. R restarts, M goes back to the games.',
  hints: [
    'Cut the fuse that runs to the gas canister before you strike.',
    'A fuse burns at the same speed everywhere. White is wired too close to the match: cut that short way and give it a longer one.',
    'A rocket\'s fuse carries on past it. Joining the gap from red to white makes white wait for red.',
  ],
  fog: 0.012,
  build(kit) {
    const { group, camera, controls, sparks, mist, sound } = kit;
    camera.position.set(-1, 10, 10.5); controls.target.set(-1, 0, -0.6);
    controls.maxDistance = 70;

    // ---- the roof: wet asphalt, a parapet, the city all round
    const ground = kit.wetGround(36, 8); group.add(ground);
    kit.phys.box([18, 0.5, 18], null, { pos: [0, -0.5, 0], kind: 'static' });
    if (!kit.state.sky) kit.state.sky = kit.skyline(kit.scene, { radius: 40, count: 30, seed: 11 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x3a3b40, roughness: 0.8 });
    for (const [x, z, w, d] of [[0, -6, 20, 0.4], [0, 6, 20, 0.4], [-10, 0, 0.4, 12], [10, 0, 0.4, 12]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), stone); p.position.set(x, 0.45, z); p.receiveShadow = p.castShadow = true; group.add(p);
    }
    const hemi = new THREE.HemisphereLight(0x8090b0, 0x0c0c10, 0.4); group.add(hemi);
    const key = new THREE.SpotLight(0xdfe6ff, 200, 40, 0.8, 0.6, 1.5);
    key.position.set(-4, 14, 8); key.target.position.set(-1, 0, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005;
    group.add(key, key.target);
    const flash = new THREE.PointLight(0xffffff, 0, 120, 1.2); flash.position.set(0, 25, -6); group.add(flash);   // made once: a light added mid-game recompiles every shader
    const flameLight = new THREE.PointLight(0xff9040, 0, 5, 2); flameLight.position.set(-7, 0.3, 0); group.add(flameLight);

    // ---- the order card, pinned by the matchbox
    const card = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ roughness: 0.9, map: kit.canvasTex(320, 200, (g, w, h) => {
      g.fillStyle = '#e8e4da'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#16171b'; g.font = '700 26px "Segoe UI", Arial'; g.fillText('ORDER', 20, 40);
      g.font = '600 22px "Segoe UI", Arial';
      ['1  Red', '2  White', '3  Silver', '4  The big one'].forEach((t, i) => g.fillText(t, 24, 76 + i * 30));
      g.fillStyle = '#c8231b'; g.fillRect(20, 50, 90, 3);
    }) }));
    card.rotation.x = -Math.PI / 2; card.position.set(-8, 0.02, 1.6); group.add(card);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.32), [0, 1, 2, 3, 4, 5].map((i) => new THREE.MeshStandardMaterial({ color: i === 2 ? 0xc8231b : 0x1d1e22, roughness: 0.6 })));
    box.position.set(-7.6, 0.08, 0.3); box.userData.what = 'match'; group.add(box);

    // ---- rockets on their launch tubes, and the gas canister
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x24262b, metalness: 0.7, roughness: 0.4 });
    const rockets = {};
    for (const [n, kind] of Object.entries(ROCKET)) {
      const [x, z] = NODES[n], big = kind === 'finale';
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(big ? 0.28 : 0.18, big ? 0.32 : 0.2, big ? 1.1 : 0.8, 16), tubeMat);
      tube.position.set(x, big ? 0.55 : 0.4, z - 0.45); tube.castShadow = true; group.add(tube);
      const r = new THREE.Group();
      const c = COLORS[kind];
      const bodyM = new THREE.MeshStandardMaterial({ color: new THREE.Color(...c).multiplyScalar(kind === 'white' ? 0.8 : 0.7), metalness: kind === 'silver' ? 0.9 : 0.2, roughness: 0.35 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(big ? 0.16 : 0.1, big ? 0.16 : 0.1, big ? 0.9 : 0.6, 12), bodyM); r.add(body);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(big ? 0.16 : 0.1, big ? 0.35 : 0.22, 12), bodyM); nose.position.y = big ? 0.62 : 0.41; r.add(nose);
      r.position.set(x, (big ? 1.1 : 0.8) + 0.2, z - 0.45); group.add(r);
      rockets[n] = { kind, mesh: r, lit: -1, flying: false, vel: new THREE.Vector3(), t: 0, burst: false, big };
    }
    const gasM = new THREE.MeshStandardMaterial({ color: 0xa01812, metalness: 0.5, roughness: 0.35 });
    const gas = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20), gasM); gas.position.set(NODES.G[0], 0.45, NODES.G[1] + 0.5); gas.castShadow = true; group.add(gas);
    const gasTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10), tubeMat); gasTop.position.set(NODES.G[0], 1.0, NODES.G[1] + 0.5); group.add(gasTop);
    const gasLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ transparent: true, map: kit.canvasTex(64, 48, (g) => { g.fillStyle = '#e8c21a'; g.fillRect(0, 0, 64, 48); g.fillStyle = '#111'; g.font = 'bold 18px Arial'; g.fillText('GAS', 14, 31); }) }));
    gasLabel.position.set(NODES.G[0], 0.5, NODES.G[1] + 0.81); group.add(gasLabel);

    // ---- the fuses: pieces in one instanced mesh, each one blackens as it burns
    const segs = LINKS.map(([a, b, kind]) => {
      const pa = new THREE.Vector3(NODES[a][0], 0.05, NODES[a][1]), pb = new THREE.Vector3(NODES[b][0], 0.05, NODES[b][1]);
      return { a, b, pa, pb, len: pa.distanceTo(pb), kind, cut: false, joined: false, burnt: [], first: 0 };
    });
    let total = 0;
    for (const s of segs) { s.first = total; s.n = Math.max(2, Math.round(s.len / PIECE)); total += s.n; s.burnt = new Array(s.n).fill(false); }
    const fuseGeo = new THREE.CylinderGeometry(0.035, 0.035, PIECE * 1.02, 6); fuseGeo.rotateZ(Math.PI / 2);
    const pieces = new THREE.InstancedMesh(fuseGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), total);
    pieces.castShadow = true; group.add(pieces);
    const FRESH = new THREE.Color(0.62, 0.46, 0.28), BURNT = new THREE.Color(0.05, 0.05, 0.05), GHOST = new THREE.Color(0.9, 0.9, 0.95);
    const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), pp = new THREE.Vector3();
    function drawSeg(s) {
      const dir = s.pb.clone().sub(s.pa).normalize();
      qq.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      for (let i = 0; i < s.n; i++) {
        const mid = i === Math.floor(s.n / 2) || i === Math.floor(s.n / 2) - 1;
        const show = s.kind === 'fuse' ? !(s.cut && mid) : (s.joined || i % 3 === 0);
        const wob = Math.sin(i * 1.7 + s.first) * 0.012;
        pp.copy(s.pa).lerp(s.pb, (i + 0.5) / s.n); pp.x += wob * dir.z; pp.z -= wob * dir.x;
        sc.setScalar(show ? 1 : 0.0001); if (s.kind === 'gap' && !s.joined) sc.set(0.5, 0.6, 0.6);
        m4.compose(pp, qq, sc); pieces.setMatrixAt(s.first + i, m4);
        pieces.setColorAt(s.first + i, s.burnt[i] ? BURNT : s.kind === 'gap' && !s.joined ? GHOST : FRESH);
      }
      if (s.tag) s.tag.visible = s.cut;
      pieces.instanceMatrix.needsUpdate = true; pieces.instanceColor.needsUpdate = true;
    }
    // a cut shows as two blackened stubs and a red tag between them
    const tagMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.15, 0.1) });
    for (const sg of segs) {
      sg.tag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.26), tagMat);
      sg.tag.position.copy(sg.pa).lerp(sg.pb, 0.5).setY(0.06); sg.tag.rotation.y = -Math.atan2(sg.pb.z - sg.pa.z, sg.pb.x - sg.pa.x); sg.tag.visible = false; group.add(sg.tag);
    }
    segs.forEach(drawSeg);
    // invisible fat boxes to click a fuse by
    const hitboxes = segs.map((s) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.len * 0.8, 0.25, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.copy(s.pa).lerp(s.pb, 0.5); m.rotation.y = -Math.atan2(s.pb.z - s.pa.z, s.pb.x - s.pa.x); m.userData.seg = s; group.add(m);
      return m;
    });
    // little steel pegs at the junctions
    for (const [n, [x, z]] of Object.entries(NODES)) { if (ROCKET[n] || n === 'G') continue; const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10), tubeMat); peg.position.set(x, 0.06, z); group.add(peg); }
    let spares = 2;

    // ---- the flame: fronts running along fuses
    let fronts = [], struck = false, t = 0, launched = [], over = false;
    const litNodes = new Set();
    function lightNode(n, from) {
      if (litNodes.has(n)) return;
      litNodes.add(n);
      if (ROCKET[n]) { const r = rockets[n]; r.lit = t; sparks.burst(new THREE.Vector3(NODES[n][0], 0.4, NODES[n][1] - 0.3), 40, { speed: 2, color: [1, 0.7, 0.3], size: 0.05, life: 0.6 }); }
      if (n === 'G') { gasBoom(); return; }
      for (const s of segs) {
        if (s === from) continue;
        if (s.kind === 'gap' && !s.joined) continue;
        if (s.a === n) fronts.push({ s, fwd: true, d: 0 });
        else if (s.b === n) fronts.push({ s, fwd: false, d: 0 });
      }
    }
    function strike() {
      if (struck || !kit.live) return;
      struck = true; sound.play('cut', 0.9);
      const at = new THREE.Vector3(NODES.M[0], 0.15, NODES.M[1]);
      sparks.burst(at, 60, { speed: 2.5, color: [1, 0.6, 0.2], size: 0.05, life: 0.7 });
      lightNode('M', null);
      kit.look(new THREE.Vector3(-3, 0, -0.5), 11, 1);
    }
    let boomed = false;
    function gasBoom() {
      if (boomed) return;
      boomed = over = true;
      const at = gas.position.clone();
      gas.visible = gasTop.visible = gasLabel.visible = false;
      sparks.burst(at, 500, { speed: 10, color: [1, 0.5, 0.15], size: 0.14, life: 1.4, gravity: 0.3 });
      sparks.burst(at, 200, { speed: 5, color: [1, 0.85, 0.5], size: 0.22, life: 0.7, gravity: -0.2 });
      mist.burst(at, 200, { speed: 3, color: [0.1, 0.1, 0.11], size: 1.2, life: 3, gravity: -0.15, grow: 3, dir: new THREE.Vector3(0, 1, 0), spread: 1.2 });
      flash.position.copy(at).setY(3); flash.color.setRGB(1, 0.6, 0.3); flash.intensity = 900;
      sound.play('bang', 1); sound.play('crash', 0.7); kit.shake(0.9); kit.slow(0.3, 1);
      fronts = [];
      kit.fail('The flame found the gas canister.', 'Nobody was hurt this time: the roof was empty. The show never happened.', 'Cut the fuse that runs to the gas canister before you strike the match.');
    }
    function launch(n) {
      const r = rockets[n];
      if (r.flying) return;
      r.flying = true; r.t = 0;
      r.vel.set((Math.random() - 0.5) * 1.5, r.big ? 14 : 13, -2 - Math.random() * 2);
      sound.play('steam', 0.8);
      sparks.burst(r.mesh.position.clone(), 60, { speed: 3, color: [1, 0.7, 0.35], size: 0.08, life: 0.5, dir: new THREE.Vector3(0, -1, 0), spread: 0.8 });
      mist.burst(r.mesh.position.clone().setY(0.3), 30, { speed: 1.2, color: [0.2, 0.2, 0.22], size: 0.6, life: 2, gravity: -0.1, grow: 2 });
      launched.push(r.kind);
      const want = ORDER[launched.length - 1];
      if (r.kind !== want && !over) {
        over = true;
        const early = r.kind, should = want;
        kit.later(() => kit.fail(`${NAMES[early]} went up before ${NAMES[should].toLowerCase()}.`, 'The crowd on Loom Street got the show in the wrong order.',
          early === 'white' ? 'White is wired too close to the match. Cut its short fuse and give it a longer way round, through red.'
            : 'A fuse burns at the same speed everywhere: the longer way round arrives later. Trace each rocket\'s way back to the match.'), 1600);
      }
      if (r.kind === 'red' && !over) kit.look(new THREE.Vector3(0, 12, -7), 30, 0.9);
      if (r.big && !over) kit.look(new THREE.Vector3(2, 14, -7), 34, 0.8);
    }
    function burst(r) {
      r.burst = true; r.mesh.visible = false;
      const at = r.mesh.position.clone(), c = COLORS[r.kind];
      const n = r.big ? 3 : 1;
      for (let k = 0; k < n; k++) {
        const p = at.clone().add(new THREE.Vector3((k - 1) * 5, k * 1.5, 0));
        const go = () => {
          sparks.burst(p, r.big ? 650 : 480, { speed: r.big ? 13 : 10, color: k === 1 ? [1, 0.9, 0.8] : c, size: r.big ? 1.4 : 1.1, life: 2.6, gravity: 0.12, jitter: 0.25 });
          sparks.burst(p, 160, { speed: r.big ? 6 : 4.5, color: [1, 0.85, 0.6], size: 0.8, life: 1.6, gravity: 0.2 });
          sparks.burst(p, 120, { speed: 4, color: [1, 1, 1], size: 0.5, life: 0.5, gravity: 0 });
          flash.position.copy(p); flash.color.setRGB(...c); flash.intensity = r.big ? 1300 : 900;
          sound.play('bang', r.big ? 1 : 0.8);
          kit.shake(r.big ? 0.35 : 0.15);
        };
        if (k === 0) go(); else kit.later(go, k * 260);
      }
      if (r.big && !over) {
        kit.slow(0.4, 1.8);
        // the crackle: a ring of white sparks hanging after the big one
        kit.later(() => { for (let i = 0; i < 8; i++) sparks.burst(at.clone().add(new THREE.Vector3(Math.cos(i) * 6, Math.sin(i * 2) * 2 + 2, Math.sin(i) * 3)), 60, { speed: 2, color: [1, 0.95, 0.85], size: 0.35, life: 1, gravity: 0.2 }); sound.play('bang', 0.4); }, 900);
        kit.win('The whole street looked up.', 'One match, and red, white, silver and the big one went up in order, thirty metres of fuse from a flame the size of a fingernail.', 3600);
      }
    }

    return {
      start() { kit.tip('Trace the fuses from the match before you strike it.', 5); },
      down(e) {
        const hit = kit.pick(e, [box, ...hitboxes]);
        if (!hit) return;
        if (hit.object === box) { strike(); return; }
        const s = hit.object.userData.seg;
        if (s.burnt.some(Boolean)) { kit.tip('That fuse has already burnt.', 2); return; }
        if (s.kind === 'fuse') { s.cut = !s.cut; sound.play('cut', 0.6); }
        else if (s.joined) { s.joined = false; spares++; sound.play('early', 0.5); }
        else if (spares > 0) { s.joined = true; spares--; sound.play('early', 0.7); }
        else { kit.tip('No spare fuse left. Click a joined gap to take its piece back.', 3); return; }
        drawSeg(s);
      },
      key(e) { if (e.code === 'Space') strike(); },
      test: { segs, rockets, strike, cut: (a, b) => { const s = segs.find((x) => x.a === a && x.b === b); s.cut = true; drawSeg(s); }, join: (a, b) => { const s = segs.find((x) => x.a === a && x.b === b); s.joined = true; drawSeg(s); }, get launched() { return launched; } },
      fixed(dt) {
        if (!struck) return;
        t += dt;
        // the flame fronts creep along, piece by piece; a cut stops one, a burnt piece ahead stops it too
        const next = [];
        for (const f of fronts) {
          const s = f.s;
          f.d += SPEED * dt;
          const k = Math.min(s.n - 1, Math.floor((f.d / s.len) * s.n));
          let stopped = false;
          for (let j = f.last ?? -1; j <= k; j++) {
            if (j < 0) continue;
            const i = f.fwd ? j : s.n - 1 - j;
            const mid = i === Math.floor(s.n / 2) || i === Math.floor(s.n / 2) - 1;
            if ((s.cut && mid) || (s.burnt[i] && j > (f.last ?? -1))) { stopped = true; break; }
            s.burnt[i] = true;
          }
          f.last = k;
          drawSeg(s);
          const pos = f.fwd ? s.pa.clone().lerp(s.pb, Math.min(1, f.d / s.len)) : s.pb.clone().lerp(s.pa, Math.min(1, f.d / s.len));
          f.pos = pos;
          if (stopped) { mist.burst(pos.clone().setY(0.1), 6, { speed: 0.3, color: [0.25, 0.25, 0.27], size: 0.25, life: 1.2, gravity: -0.2, grow: 2 }); continue; }
          if (f.d >= s.len) { lightNode(f.fwd ? s.b : s.a, s); continue; }
          next.push(f);
        }
        fronts = next;
        // fizz at every front
        for (const f of fronts) {
          if (!f.pos) continue;
          sparks.emit(f.pos.clone().setY(0.1), new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2), { color: [1, 0.6 + Math.random() * 0.3, 0.25], size: 0.05, life: 0.4 });
          if (Math.random() < 0.3) mist.emit(f.pos.clone().setY(0.15), new THREE.Vector3(0, 0.4, 0), { color: [0.3, 0.3, 0.32], size: 0.2, life: 1.2, gravity: -0.05, grow: 2 });
        }
        if (fronts[0]?.pos) { flameLight.position.copy(fronts[0].pos).setY(0.3); flameLight.intensity = 3 + Math.random() * 2; } else flameLight.intensity = 0;
        // rockets go 0.4 s after their fuse reaches them
        for (const [n, r] of Object.entries(rockets)) {
          if (r.lit >= 0 && !r.flying && t - r.lit > 0.4) launch(n);
          if (r.flying && !r.burst) {
            r.t += dt;
            r.vel.y -= 9.8 * 0.35 * dt;
            r.mesh.position.addScaledVector(r.vel, dt);
            r.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), r.vel.clone().normalize());
            sparks.emit(r.mesh.position.clone(), r.vel.clone().multiplyScalar(-0.15).add(new THREE.Vector3((Math.random() - 0.5), 0, (Math.random() - 0.5))), { color: [1, 0.65, 0.3], size: 0.18, life: 0.7, gravity: 0.3 });
            if (r.t > (r.big ? 1.6 : 1.4)) burst(r);
          }
        }
        // nothing left burning and the show is not done
        if (!fronts.length && kit.live && !over) {
          const missing = ORDER.find((k) => !launched.includes(k));
          const flying = Object.values(rockets).some((r) => r.flying && !r.burst);
          if (missing && !flying && Object.values(rockets).every((r) => r.lit < 0 || r.flying)) {
            over = true;
            kit.fail(`${NAMES[missing]} never went up.`, 'The flame stopped before it reached it.', 'Every rocket needs an unbroken fuse back to the match. A dashed gap only carries the flame once you join it.');
          }
        }
      },
      update(dt, raw) {
        flash.intensity *= Math.exp(-raw * 3.5);
      },
    };
  },
};
