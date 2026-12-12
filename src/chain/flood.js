// Leak to flood. The storm has cut the power on Loom Street and the lift in the laundry building is stuck between
// floors with a family inside. The alley's old backup turbine needs water, a lot of it, and all there is is a small
// tank with a cork in it. A trickle fills a cup; the cup tips and pulls the tap of a rain barrel; the barrel fills a
// skip that drops and swings open the roof tank; the roof tank turns the turbine. Each step is bigger than the last.
// The puzzle: route the water with the valve and the flap, and clamp the leaks (two clamps) that matter.
import * as THREE from 'three';

const TANK_FLOW = 0.9, LEAK = 0.35, CUP_DRAIN = 0.3, CUP_CAP = 1, TANK_SECS = 45, WET_FAIL = 2.5;

function brick(kit) {
  return kit.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1b1414'; g.fillRect(0, 0, w, h);
    const bh = 32, bw = 96;
    for (let r = 0; r < h / bh; r++) for (let c = -1; c < w / bw + 1; c++) {
      const x = c * bw + (r % 2) * bw / 2, y = r * bh, v = 40 + Math.random() * 30;
      g.fillStyle = `rgb(${v + 22},${v * 0.55},${v * 0.5})`; g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 3, y + bh - 8, bw - 6, 5);
    }
    // rain streaks down the wall
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(Math.random() * w, Math.random() * h * 0.5, 2 + Math.random() * 3, 60 + Math.random() * 200); }
  }, { repeat: [5, 3] });
}

export default {
  id: 'flood', title: 'Leak to flood', short: 'Leak to flood',
  goal: 'Get the alley turbine turning. All you have is a small tank with a cork in it.',
  story: 'The storm cut the power, and the laundry building\'s lift is stuck between floors with a family inside. The alley\'s old turbine could run the block, if enough water ever reached it.',
  keys: 'Click the cork to pull it. Click the red valve wheel or the steel flap to turn them. Click a rust stain to put a clamp on it (you have two; click again to take one off). Right-drag looks around, wheel zooms. R restarts, M goes back to the games.',
  hints: [
    'Pull the cork early: the water shows you where the pipes leak. You can still turn valves and move clamps while it runs.',
    'Water dripping on the fuse box will short the whole street. That leak has to be clamped.',
    'Set the steel flap before the barrel opens: its water has to reach the hanging skip, not the pavement.',
  ],
  exposure: 1.05,
  build(kit) {
    const { phys, group, camera, controls, sparks, mist, sound } = kit;
    camera.position.set(0.8, 5.4, 18.5); controls.target.set(0.8, 4.8, 0);
    controls.minAzimuthAngle = -0.9; controls.maxAzimuthAngle = 0.9;

    // ---- the alley: wet ground, the brick back wall of the laundry building, dark windows above
    const ground = kit.wetGround(40, 10); group.add(ground);
    phys.box([20, 0.5, 20], null, { pos: [0, -0.5, 0], kind: 'static' });
    phys.box([22, 9, 0.5], null, { pos: [0, 9, -0.5], kind: 'static' });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(44, 18), new THREE.MeshStandardMaterial({ map: brick(kit), roughness: 0.85, metalness: 0 }));
    wall.position.set(0, 9, 0); wall.material.map.repeat.set(9, 3.4); wall.receiveShadow = true; group.add(wall);
    const winMat = (on) => new THREE.MeshStandardMaterial({ color: 0x0a0b0e, emissive: on ? 0xffd9a0 : 0x000000, emissiveIntensity: 0, roughness: 0.7, metalness: 0.1 });
    const windows = [];
    for (let r = 0; r < 2; r++) for (let c = -3; c < 11; c++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.5), winMat(true)); m.position.set(-8.4 + c * 2.4, 10.6 + r * 2.4, 0.02); group.add(m); windows.push(m);
    }
    const hemi = new THREE.HemisphereLight(0x8090b0, 0x0c0c10, 0.3); group.add(hemi);
    const key = new THREE.SpotLight(0xd8e2ff, 240, 40, 0.8, 0.6, 1.5);
    key.position.set(3, 14, 12); key.target.position.set(0, 4, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005;
    group.add(key, key.target);
    const red = new THREE.PointLight(0xff3020, 8, 10, 2); red.position.set(-4.5, 2.6, 1.2); group.add(red);   // the fuse box's warning lamp
    const power = new THREE.PointLight(0xffd9a0, 0, 26, 1.6); power.position.set(0, 9, 5); group.add(power);

    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.85, roughness: 0.35 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1d1f24, metalness: 0.8, roughness: 0.45 });
    const redPaint = new THREE.MeshStandardMaterial({ color: 0xb01d16, metalness: 0.4, roughness: 0.4 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xb8c8d8, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, depthWrite: false });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f7fb0, transparent: true, opacity: 0.75, roughness: 0.05, metalness: 0.1, emissive: 0x0b2a44, emissiveIntensity: 0.6 });
    const clickable = [];
    const Z = 0.45;   // the depth the pipes run at, in front of the wall
    const V = (x, y, z = Z) => new THREE.Vector3(x, y, z);

    // glass pipe between two points, with steel collars at its ends
    function pipe(a, b, r = 0.11) {
      const d = b.clone().sub(a), len = d.length();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16, 1, true), glass);
      m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); group.add(m);
      for (const p of [a, b]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.12, 16), steel); c.position.copy(p); c.quaternion.copy(m.quaternion); group.add(c); }
      for (const t of [0.33, 0.66]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, Z), darkSteel); br.position.copy(a).lerp(b, t); br.position.z = Z / 2; group.add(br); }
      return m;
    }
    // a run of pipe: water beads travel inside it while it carries water
    const runs = [];
    function run(points, active) { for (let i = 0; i < points.length - 1; i++) pipe(points[i], points[i + 1]); const r = { points, active, acc: 0 }; runs.push(r); return r; }
    const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), waterMat, 600); beads.count = 0; beads.frustumCulled = false; group.add(beads);
    const beadList = [];

    // ---- 1. the small tank and its cork
    const tank = new THREE.Group(); tank.position.set(-7.2, 8.2, Z); group.add(tank);
    const tankGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.6, 24, 1, true), glass); tank.add(tankGlass);
    const tankWater = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 1, 24), waterMat); tank.add(tankWater);
    for (const y of [-0.8, 0.8]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.05, 8, 32), steel); ring.rotation.x = Math.PI / 2; ring.position.y = y; tank.add(ring); }
    const tankLegs = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 1.0), darkSteel); tankLegs.position.set(-7.2, 7.3, Z); group.add(tankLegs);
    const corkMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0x9a7450, roughness: 0.9 }));
    corkMesh.rotation.z = Math.PI / 2; corkMesh.position.set(-6.42, 7.75, Z); corkMesh.userData.what = 'cork'; group.add(corkMesh); clickable.push(corkMesh);
    let tankLevel = 1, corkOut = false, cork = null;

    // ---- the pipes. L1 on the drop, L2 above the fuse box, L3 on the drain run (it does not matter)
    const P = {
      out: V(-6.4, 7.75), v1: V(-6.4, 4.5), drainTop: V(-9, 4.5), drain: V(-9, 0.4), toCup: V(-3, 4.5), spout: V(-3, 3.8),
    };
    const v1 = { pos: 'left' };
    const flowAt = { v1: 0, cup: 0, drain: 0 };
    run([P.out, P.v1], () => corkOut && tankLevel > 0);
    run([P.v1, P.drainTop, P.drain], () => flowAt.drain > 0);
    run([P.v1, P.toCup, P.spout], () => flowAt.cup > 0);
    const drainGrate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.8), darkSteel); drainGrate.position.set(-9, 0.02, Z); group.add(drainGrate);

    // the leaks: rust stains on the pipe; two more stains are only rust
    const stainTex = kit.canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(150,70,25,1)'); gr.addColorStop(1, 'rgba(90,40,15,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    const leaks = [];
    function stain(at, leak, dir) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshStandardMaterial({ map: stainTex, color: 0xaa6633, roughness: 0.9, transparent: true }));
      m.position.copy(at); m.scale.set(1, 1, 0.6); m.userData.what = 'stain'; group.add(m); clickable.push(m);
      const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 20), redPaint); clamp.position.copy(at); clamp.visible = false;
      const along = leak?.vertical ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      clamp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), along); group.add(clamp);
      const L = { at, mesh: m, clamp, clamped: false, leak: !!leak, dir, vertical: leak?.vertical, branch: leak?.branch };
      m.userData.leak = L; leaks.push(L);
      return L;
    }
    const L1 = stain(V(-6.4, 6.3), { vertical: true, branch: 'top' }, new THREE.Vector3(0.6, -0.2, 1));
    const L2 = stain(V(-4.5, 4.5), { branch: 'cup' }, new THREE.Vector3(0.1, -1, 0.3));
    const L3 = stain(V(-9, 2.6), { vertical: true, branch: 'drain' }, new THREE.Vector3(-0.5, -0.2, 1));
    stain(V(-7.8, 4.5), null); stain(V(-3, 4.15), null);
    let clampsLeft = 2;

    // the valve: a red wheel; the white bar points the way it is open
    const v1g = new THREE.Group(); v1g.position.copy(P.v1).setZ(Z + 0.18); group.add(v1g);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 10, 28), redPaint); v1g.add(wheel);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.05), redPaint); sp.rotation.z = i * Math.PI / 3; v1g.add(sp); }
    const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: 0xf2f2f5 })); pointer.position.z = 0.08; v1g.add(pointer);
    const v1body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), steel); v1body.position.copy(P.v1); group.add(v1body);
    v1g.traverse((o) => { if (o.isMesh) o.userData.what = 'v1'; }); clickable.push(v1g);
    const setV1 = () => { pointer.position.x = v1.pos === 'left' ? -0.25 : 0.25; };
    setV1();

    // the fuse box under L2: every drop on it is a spark
    const fuse = new THREE.Group(); fuse.position.set(-4.5, 2.2, 0.25); group.add(fuse);
    const fbox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.4), new THREE.MeshStandardMaterial({ color: 0x6c6f76, metalness: 0.6, roughness: 0.5 })); fuse.add(fbox);
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.42), new THREE.MeshBasicMaterial({ map: kit.canvasTex(64, 54, (g) => {
      g.fillStyle = '#e8c21a'; g.beginPath(); g.moveTo(32, 3); g.lineTo(61, 51); g.lineTo(3, 51); g.fill(); g.fillStyle = '#111'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.fillText('!', 32, 46);
    }) , transparent: true })); warn.position.set(0, 0.15, 0.21); fuse.add(warn);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), darkSteel); cable.position.set(-4.5, 0.4, 0.25); group.add(cable);
    let wet = 0;

    // ---- 2. the cup on its pivot, with a cord from its rim to the barrel's tap
    const cupPivot = new THREE.Group(); cupPivot.position.set(-2.75, 2.9, Z); group.add(cupPivot);
    const cupProfile = [[0.001, -0.3], [0.2, -0.3], [0.26, 0.3], [0.24, 0.3], [0.18, -0.26], [0.001, -0.26]].map(([x, y]) => new THREE.Vector2(x, y));
    const cup = new THREE.Mesh(new THREE.LatheGeometry(cupProfile, 24), new THREE.MeshStandardMaterial({ color: 0xc9ccd3, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
    cup.position.set(-0.25, 0.3, 0); cupPivot.add(cup); cup.castShadow = true;
    const cupWater = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 1, 20), waterMat); cupWater.position.set(-0.25, 0, 0); cupPivot.add(cupWater);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), steel); pin.rotation.x = Math.PI / 2; pin.position.set(-2.75, 2.9, Z); group.add(pin);
    const cupArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), steel); cupArm.position.set(0.25, 0.5, 0); cupPivot.add(cupArm);
    let cupFill = 0, cupTip = 0, cupTipping = false;

    // ---- 3. the rain barrel, full from the storm, and its tap
    const barrel = new THREE.Group(); barrel.position.set(0, 5.6, Z + 0.2); group.add(barrel);
    const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.2, 28), new THREE.MeshStandardMaterial({ color: 0x24262c, metalness: 0.5, roughness: 0.55 })); barrel.add(barrelMesh);
    for (const y of [-0.9, 0, 0.9]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.91, 0.04, 8, 32), steel); h.rotation.x = Math.PI / 2; h.position.y = y; barrel.add(h); }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.4), darkSteel); shelf.position.set(0, 4.43, Z + 0.2); group.add(shelf);
    const tap = new THREE.Group(); tap.position.set(0.95, 4.75, Z + 0.2); group.add(tap);
    const tapBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 12), steel); tapBody.rotation.z = Math.PI / 2; tap.add(tapBody);
    const tapLever = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), redPaint); tapLever.position.set(0.12, 0.25, 0); tap.add(tapLever);
    let barrelLevel = 1, barrelOpen = false;
    // the cord: cup rim to tap lever, over a little pulley
    const cordGeo = new THREE.BufferGeometry().setFromPoints([V(0, 0), V(0, 0), V(0, 0)]);
    const cordMat = new THREE.LineBasicMaterial({ color: 0xd8d8de });
    const cord = new THREE.Line(cordGeo, cordMat); group.add(cord);
    const pulley = V(-1.6, 4.9, Z + 0.2);
    const pul = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16), steel); pul.position.copy(pulley); group.add(pul);

    // ---- the flap under the tap: left pours on the pavement (and into the basement), right into the skip's chute
    const flap = new THREE.Group(); flap.position.set(1.4, 3.0, Z + 0.2); group.add(flap);
    const flapPlate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.7), new THREE.MeshStandardMaterial({ color: 0xc9ccd3, metalness: 0.9, roughness: 0.3 })); flap.add(flapPlate);
    flap.traverse((o) => { if (o.isMesh) o.userData.what = 'flap'; }); clickable.push(flap);
    const flapState = { pos: 'left' };
    const setFlap = () => { flap.rotation.z = flapState.pos === 'left' ? 0.45 : -0.45; };
    setFlap();
    const basement = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.8), darkSteel); basement.position.set(0.3, 0.03, 1.4); group.add(basement);

    // ---- 4. the skip, hung on a rope over a pulley; dropping, it swings open the roof tank's gate
    const skip = new THREE.Group(); const skipTop = 2.6; skip.position.set(3.2, skipTop, Z + 0.2); group.add(skip);
    const skipMesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: 0x8a1a14, metalness: 0.5, roughness: 0.5 })); skip.add(skipMesh);
    const skipWater = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1, 0.7), waterMat); skipWater.position.y = -0.35; skip.add(skipWater);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.6), steel); chute.position.set(2.3, 3.4, Z + 0.2); chute.rotation.z = -0.35; group.add(chute);
    const topPulley = V(3.2, 9.0, Z + 0.2);
    const tp = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 20), steel); tp.position.copy(topPulley); group.add(tp);
    let skipFill = 0, skipDrop = 0, skipFalling = false;

    // ---- 5. the roof tank and its gate, over the turbine
    const roof = new THREE.Group(); roof.position.set(6.6, 9.4, Z + 0.4); group.add(roof);
    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 1.6), new THREE.MeshStandardMaterial({ color: 0x2b2e35, metalness: 0.7, roughness: 0.4 })); roof.add(roofMesh);
    for (const x of [-1.2, 1.2]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.2, 0.15), darkSteel); leg.position.set(x, -2.2, 0); roof.add(leg); }
    const gate = new THREE.Group(); gate.position.set(-0.3, -1.1, 0); roof.add(gate);
    const gatePlate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 1.0), redPaint); gatePlate.position.x = 0.5; gate.add(gatePlate);
    let gateOpen = 0, torrent = 0, roofLevel = 1;
    const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0), V(0, 0), V(0, 0)]), cordMat); group.add(rope);

    // ---- 6. the turbine: a paddle wheel on the wall, and the cable up to the building
    const turbine = new THREE.Group(); turbine.position.set(6.6, 1.6, Z + 0.4); group.add(turbine);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.9, 20), steel); hub.rotation.x = Math.PI / 2; turbine.add(hub);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 10, 40), darkSteel); turbine.add(rim);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, pad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.8), i % 2 ? steel : redPaint);
      pad.position.set(Math.cos(a) * 1.0, Math.sin(a) * 1.0, 0); pad.rotation.z = a; turbine.add(pad);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.05), darkSteel); spoke.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0); spoke.rotation.z = a; turbine.add(spoke);
    }
    turbine.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const gen = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.5), new THREE.MeshStandardMaterial({ color: 0x55585f, metalness: 0.7, roughness: 0.4 })); gen.position.set(8.4, 1.0, Z + 0.1); group.add(gen);
    const genLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0x330000 })); genLamp.position.set(8.4, 1.3, Z + 0.37); group.add(genLamp);
    const powerCable = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 8.6, 8), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc070, emissiveIntensity: 0 }));
    powerCable.position.set(8.4, 5.7, Z); group.add(powerCable);
    let omega = 0, powered = 0;

    // ---- water drawn in the open: falls, sprays, splashes
    const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();
    const fall = (at, n, { speed = 0.4, out = new THREE.Vector3(0, -1, 0), spread = 0.15, size = 0.07, life = 1.2 } = {}) => {
      for (let i = 0; i < n; i++) {
        tmpW.copy(out).multiplyScalar(speed).add(tmpV.set((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread));
        mist.emit(at, tmpW, { color: [0.35, 0.6, 0.85], size: size * (0.7 + Math.random() * 0.6), life: life * (0.6 + Math.random() * 0.4), gravity: 1 });
      }
    };
    const splash = (at, n, s = 2) => mist.burst(at, n, { speed: s, color: [0.4, 0.62, 0.85], size: 0.06, life: 0.6, dir: new THREE.Vector3(0, 1, 0.3), spread: 1.2 });

    function failNow(big, small, hint) {
      kit.fail(big, small, hint);
    }
    function shortCircuit() {
      if (!kit.live) return;
      const at = fuse.position.clone().add(V(0, 0.2, 0.3));
      sparks.burst(at, 300, { speed: 7, color: [1, 0.75, 0.35], size: 0.06, life: 1.2 });
      sparks.burst(at, 80, { speed: 3, color: [0.6, 0.8, 1], size: 0.08, life: 0.6 });
      sound.play('surge', 1); sound.play('spark', 1); kit.shake(0.4); kit.slow(0.3, 0.8);
      red.intensity = 0; key.intensity = 60;
      failNow('The fuse box shorted. The whole street went dark.', 'The leak above it dripped on it the whole time.', 'Clamp the leak over the fuse box first: it is the one that matters most.');
    }

    function powerUp() {
      if (powered) return;
      powered = 0.001;
      sound.play('surge', 1); sound.play('switch', 0.9);
      sparks.burst(gen.position.clone().setZ(Z + 0.5), 160, { speed: 5, color: [1, 0.8, 0.45], size: 0.05, life: 1 });
      genLamp.material.color.setRGB(0.3, 3, 0.6);
      kit.look(V(0, 8, 0), 22, 0.8);
      kit.win('The lift is moving again.', 'One cork, and a trickle the size of a pencil. It filled a cup, the cup opened a barrel, the barrel dropped a skip, the skip opened the roof tank, and the roof tank turned the turbine.', 3800);
    }

    function click(o) {
      const what = o.userData.what;
      if (what === 'cork') {
        if (corkOut) return;
        corkOut = true; group.remove(corkMesh);
        const m = corkMesh.clone(); group.add(m);
        cork = phys.cylinder(0.11, 0.1, m, { pos: [-6.3, 7.75, Z], quat: [0, 0, Math.SQRT1_2, Math.SQRT1_2], mass: 0.05, restitution: 0.5, knock: { min: 1.5, sound: 'early', full: 4 } });
        phys.impulse(cork, [0.12, 0.08, 0.08]);
        phys.spinImpulse(cork, [0.002, 0.004, 0]);
        sound.play('toaster', 0.8);
        splash(P.out, 30, 1.5);
        kit.tip('A trickle. Follow it.', 3);
      } else if (what === 'v1') {
        v1.pos = v1.pos === 'left' ? 'right' : 'left'; setV1(); sound.play('valve', 0.7);
        v1g.rotation.z += Math.PI / 2;
      } else if (what === 'flap') {
        if (barrelOpen && barrelLevel < 0.95) return;
        flapState.pos = flapState.pos === 'left' ? 'right' : 'left'; setFlap(); sound.play('locked', 0.7);
      } else if (what === 'stain') {
        const L = o.userData.leak;
        if (L.clamped) { L.clamped = false; L.clamp.visible = false; clampsLeft++; sound.play('locked', 0.5); }
        else if (clampsLeft > 0) { L.clamped = true; L.clamp.visible = true; clampsLeft--; sound.play('locked', 0.8); }
        else kit.tip('Both clamps are on. Click a clamp to take it off.', 3);
      }
    }

    function setLine(line, pts) { const a = line.geometry.attributes.position; pts.forEach((p, i) => a.setXYZ(i, p.x, p.y, p.z)); a.needsUpdate = true; line.geometry.computeBoundingSphere(); }

    let beadT = 0;
    const m4 = new THREE.Matrix4();
    return {
      start() { kit.tip('Something small has to start this. Look at the tank, top left.', 5); },
      down(e) { const hit = kit.pick(e, clickable); if (hit) click(hit.object); },
      test: { click: (w) => click(w === 'cork' ? corkMesh : w === 'v1' ? wheel : w === 'flap' ? flapPlate : w), leaks: { L1, L2, L3 }, get state() { return { tankLevel, cupFill, barrelLevel, skipFill, gateOpen, omega, powered, wet }; } },
      fixed(dt) {
        // the water's path, from the tank down
        let f = corkOut && tankLevel > 0 ? TANK_FLOW : 0;
        if (f) tankLevel = Math.max(0, tankLevel - dt / TANK_SECS);
        const leaking = new Set();
        if (f && !L1.clamped) { f -= LEAK; leaking.add(L1); }
        flowAt.drain = v1.pos === 'left' ? f : 0;
        flowAt.cup = v1.pos === 'right' ? f : 0;
        if (flowAt.drain && !L3.clamped) leaking.add(L3);
        if (flowAt.cup && !L2.clamped) { flowAt.cup -= LEAK; leaking.add(L2); wet += dt; if (wet > WET_FAIL) shortCircuit(); }
        // leaks spray, and the one over the fuse box drips on it
        for (const L of leaking) fall(L.at, 4, { speed: 2.2, out: L.dir.clone().normalize(), spread: 0.6, size: 0.075, life: 0.9 });
        if (leaking.has(L2) && Math.random() < dt * 6) { sparks.burst(fuse.position.clone().add(V(0, 0.66, 0.2)), 10, { speed: 2, color: [1, 0.8, 0.4], size: 0.03, life: 0.4 }); sound.play('spark', 0.4); red.intensity = 8 + Math.random() * 20; }
        if (flowAt.drain) { fall(P.drain, 1, { speed: 0.3 }); if (Math.random() < dt * 3) sound.play('drop', 0.3); }
        // the cup: fills from the spout, drains through its little hole, tips when full
        if (!cupTipping) {
          if (flowAt.cup > 0) { fall(P.spout, 2, { speed: 0.5, spread: 0.05 }); if (Math.random() < dt * 4) sound.play('drop', 0.35); }
          cupFill = Math.max(0, Math.min(CUP_CAP, cupFill + (flowAt.cup - CUP_DRAIN) * dt * 0.7));
          if (cupFill >= CUP_CAP) { cupTipping = true; sound.play('toaster', 0.9); kit.tip('The cup tips. Its cord pulls the barrel tap.', 3); }
        } else if (cupTip < 1.9) {
          cupTip = Math.min(1.9, cupTip + dt * (1 + cupTip * 3));
          if (cupTip > 0.8 && cupFill > 0) { const lip = cup.getWorldPosition(new THREE.Vector3()).add(V(-0.3, 0.2, 0, 0)); fall(lip, 6, { speed: 1, out: new THREE.Vector3(-1, -0.5, 0) }); cupFill = Math.max(0, cupFill - dt * 1.5); }
          if (cupTip > 1.2 && !barrelOpen) { barrelOpen = true; sound.play('peg', 0.9); kit.look(V(1.5, 4, 0), 14, 1.5); }
        }
        // the barrel pours on the flap
        if (barrelOpen && barrelLevel > 0) {
          barrelLevel = Math.max(0, barrelLevel - dt / 3.2);
          fall(V(1.15, 4.7, Z + 0.2), 10, { speed: 1.2, out: new THREE.Vector3(0.3, -1, 0), spread: 0.25, size: 0.09 });
          if (Math.random() < dt * 5) sound.play('drop', 0.6);
          if (flapState.pos === 'right') {
            fall(V(2.0, 2.75, Z + 0.2), 6, { speed: 1.5, out: new THREE.Vector3(1, -0.6, 0), size: 0.08 });
            skipFill = Math.min(1, skipFill + dt / 3.0);
          } else {
            fall(V(0.85, 2.7, Z + 0.2), 8, { speed: 1.5, out: new THREE.Vector3(-0.8, -0.8, 0.4), size: 0.09 });
            splash(V(0.4, 0.05, 1.3), 4, 2.5);
            if (barrelLevel < 0.55 && kit.live) failNow('The barrel emptied onto the pavement.', 'It ran down the basement steps instead of into the skip.', 'Turn the steel flap under the barrel so it tips toward the red skip, before the tap opens.');
          }
        }
        // the skip drops once it is heavy enough, and its rope swings open the roof tank's gate
        if (!skipFalling && skipFill > 0.85) { skipFalling = true; sound.play('slide', 0.9); kit.slow(0.35, 1.2); kit.look(V(4.8, 5, 0), 17, 1.2); }
        if (skipFalling && skipDrop < 1) {
          skipDrop = Math.min(1, skipDrop + dt * (0.6 + skipDrop * 2));
          if (skipDrop >= 1) { sound.play('tray', 1); splash(V(3.2, 0.2, Z + 0.2), 60, 3); kit.shake(0.25); }
        }
        if (skipDrop > 0.4 && gateOpen < 1) { if (gateOpen === 0) sound.play('bang', 0.9); gateOpen = Math.min(1, gateOpen + dt * 3); }
        // the roof tank's torrent
        if (gateOpen > 0.5 && roofLevel > 0) {
          roofLevel = Math.max(0, roofLevel - dt / 6);
          torrent = Math.min(1, torrent + dt * 2);
          fall(V(6.8, 8.2, Z + 0.4), 45, { speed: 2.5, spread: 1.1, size: 0.22, life: 1.4 });
          if (Math.random() < 0.5) sparks.emit(V(6.4 + Math.random() * 0.8, 8.1, Z + 0.4), V(0, -3, 0), { color: [0.25, 0.45, 0.7], size: 0.3, life: 1.2, gravity: 1 });
          if (Math.random() < dt * 10) sound.play('drop', 0.9);
        } else torrent = Math.max(0, torrent - dt);
        // the turbine: driven by the torrent, slowed by its bearings
        omega += (torrent * 4 - omega * 0.35) * dt;
        if (torrent > 0.3) splash(V(6.6 + 0.9, 2.6, Z + 0.4), 5, 3);
        if (omega > 4 && !powered) powerUp();
        // the tank ran dry before anything happened
        if (corkOut && tankLevel <= 0 && !cupTipping && kit.live) {
          failNow('The tank ran dry.', v1.pos === 'left' ? 'The trickle went down the drain the whole time.' : 'Too much leaked out of the pipes before it reached the cup.',
            v1.pos === 'left' ? 'Turn the red valve so the water goes right, toward the cup.' : 'Clamp the leaks on the pipe the water actually uses.');
        }
      },
      update(dt, raw) {
        // pose everything from the state
        tankWater.scale.y = Math.max(0.001, tankLevel * 1.5); tankWater.position.y = -0.78 + tankLevel * 0.75;
        cupWater.scale.y = Math.max(0.001, cupFill * 0.5); cupWater.position.y = 0.06 + cupWater.scale.y / 2;
        cupWater.visible = cupFill > 0.02 && cupTip < 0.6;
        cupPivot.rotation.z = cupTip;
        tapLever.rotation.z = barrelOpen ? -1.1 : 0;
        skip.position.y = skipTop - skipDrop * 2.15;
        skipWater.scale.y = Math.max(0.001, skipFill * 0.7);
        gate.rotation.z = -gateOpen * 1.4;
        turbine.rotation.z -= omega * dt;
        // cord: cup rim to pulley to tap; rope: skip to top pulley to gate
        const rimW = cupArm.getWorldPosition(new THREE.Vector3());
        setLine(cord, [rimW, pulley, tap.position.clone().add(V(0.12, 0.5, 0, 0)).setZ(Z + 0.2)]);
        setLine(rope, [skip.position.clone().add(V(0, 0.4, 0, 0)).setZ(Z + 0.2), topPulley, V(6.3 + Math.cos(-gateOpen * 1.4) * 0.5, 8.3 - Math.sin(gateOpen * 1.4) * 0.5, Z + 0.4)]);
        if (powered) {
          powered = Math.min(1, powered + raw * 0.25);
          powerCable.material.emissiveIntensity = 1.5 + Math.sin(performance.now() * 0.02) * 0.4;
          windows.forEach((w, i) => { const on = powered * windows.length > i ? 1 : 0; w.material.emissiveIntensity += ((on ? 1.3 + (i % 3) * 0.2 : 0) - w.material.emissiveIntensity) * Math.min(1, raw * 4); });
          power.intensity = powered * 60;
        }
        // water beads in the glass pipes, spaced by how much flows
        beadT += dt;
        let n = 0;
        for (const r of runs) {
          const on = r.active();
          if (on) { r.acc += dt * 6; while (r.acc > 1) { r.acc -= 1; beadList.push({ r, s: 0 }); } }
        }
        for (let i = beadList.length - 1; i >= 0; i--) {
          const b = beadList[i]; b.s += dt * 2.2;
          const pts = b.r.points; let s = b.s, k = 0;
          while (k < pts.length - 1 && s > pts[k].distanceTo(pts[k + 1])) { s -= pts[k].distanceTo(pts[k + 1]); k++; }
          if (k >= pts.length - 1 || !b.r.active()) { beadList.splice(i, 1); continue; }
          if (n < 600) { tmpV.copy(pts[k]).lerp(pts[k + 1], s / pts[k].distanceTo(pts[k + 1])); m4.makeTranslation(tmpV.x, tmpV.y, tmpV.z); beads.setMatrixAt(n++, m4); }
        }
        beads.count = n; beads.instanceMatrix.needsUpdate = true;
      },
    };
  },
};
