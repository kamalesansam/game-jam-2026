import * as THREE from 'three';

// Level 3. The gym, ninth floor, 11:16 PM. Joel. Chapter III, "The bench".
// The chain: Joel benches alone, earbuds in, no spotter. One spring collar (a 30 g clip) is lying on the floor, so the
// plates on the left of his bar creep out a few millimetres with every rep. On a late rep his phone lights up beside
// his head; he turns to look, the bar dips left, the loose plates slide off, the bar see-saws, and the heavy side comes
// down across his throat. The safety arms are in the lowest hole, where he left them after squats, too low to catch it.
// Small things that stop it:
//   root  clip the collar back on: the plates cannot move
//   a     turn his phone face down: he never looks away, finishes the set and racks the bar
//   b     set the safety arms at the right height (the gym's skill): the bar lands on steel, not on Joel
//   away  talk him off the bench
// Any one of them is enough (rule below).
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;
const V = (a) => new THREE.Vector3().fromArray(a);
const lerp = THREE.MathUtils.lerp;

// The bench station (flat_bench at -0.5, 0, 2.55 carries its own uprights). Heights are bar centres.
const B = {
  x: -0.47, z: 2.24,          // the bar's centre over Joel's chest
  hooks: 0.81, top: 1.16, chest: 0.68, throat: 0.61,   // throat: the bar resting on his neck, not through it
  pad: 0.47,                  // the bench pad's top
  half: 1.1, sleeve: 0.66,    // half the bar's length; where the sleeves start
  pinX: 0.58, pinZ: [1.86, 2.7], holes: Array.from({ length: 18 }, (_, i) => 0.26 + i * 0.04),
  pinOk: [0.6, 0.665],        // where the top of a safety arm has to be: under the rep, over his throat
};
const pinTop = (h) => h + 0.025;
const pinGood = (h) => pinTop(h) >= B.pinOk[0] && pinTop(h) <= B.pinOk[1];
function rebuildRack(room) {
  const prop = room.props.dumbbell_rack; if (!prop || prop.userData.rebuilt) return;
  prop.userData.rebuilt = true;
  prop.traverse((o) => { if (o.isMesh) o.visible = false; });
  const g = new THREE.Group(); g.position.copy(prop.position); g.quaternion.copy(prop.quaternion); prop.parent.add(g);
  const steel = new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0.8, roughness: 0.45 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141517, metalness: 0, roughness: 0.75 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc2c6cc, metalness: 1, roughness: 0.22 });
  const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const W = 1.42, D = 0.42;
  for (const x of [-W / 2, W / 2]) {                       // the two end frames
    box(0.05, 0.92, 0.05, steel, x, 0.46, 0.06);
    box(0.06, 0.04, 0.62, steel, x, 0.02, 0);
    box(0.07, 0.02, 0.07, rubber, x, 0.93, 0.06);
  }
  const tiers = [{ h: 0.36, n: 5, r0: 0.085, r1: 0.066 }, { h: 0.74, n: 6, r0: 0.062, r1: 0.046 }];
  for (const t of tiers) {
    const tier = new THREE.Group(); tier.position.set(0, t.h, 0); tier.rotation.x = -0.24; g.add(tier);
    box(W + 0.05, 0.016, D, steel, 0, 0, 0, tier);         // the tray
    box(W + 0.05, 0.04, 0.025, steel, 0, 0.02, -D / 2, tier); // front lip
    box(W + 0.05, 0.04, 0.025, steel, 0, 0.02, D / 2, tier);  // back lip
    const rs = Array.from({ length: t.n }, (_, i) => t.r0 + (t.r1 - t.r0) * i / (t.n - 1));
    const gap = (W - 0.08 - rs.reduce((a, r) => a + 2 * r, 0)) / (t.n - 1);
    let x = -W / 2 + 0.04;
    for (const r of rs) {
      x += r;
      const L = 0.28 + r * 0.9, w = 0.05 + r * 0.55, y = 0.008 + r * Math.cos(Math.PI / 6) + 0.004;
      const bell = new THREE.Group(); bell.position.set(x, y, 0); tier.add(bell);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, L - 2 * w + 0.02, 14), chrome);
      handle.rotation.x = Math.PI / 2; handle.castShadow = true; bell.add(handle);
      for (const s of [-1, 1]) {
        const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 6), rubber);
        head.rotation.set(Math.PI / 2, 0, 0); head.rotateY(Math.PI / 6); head.position.z = s * (L / 2 - w / 2);
        head.castShadow = head.receiveShadow = true; bell.add(head);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.006, 20), chrome);
        cap.rotation.x = Math.PI / 2; cap.position.z = s * (L / 2 + 0.002); bell.add(cap);
      }
      x += r + gap;
    }
  }
}

export default {
  id: 3, room: 'gym', place: 'the gym', person: 'joel', name: 'Joel', clip: 'idle',
  at: [B.x, B.z + 1.35], face: [B.x, B.z + 3], away: [-2.6, 3.4],
  start: { a: [2.6, 0.0], b: [3.2, -0.35], look: [B.x, B.z] },
  light: { fill: 6.0, reach: 8, ambient: 1.7 },   // the gym is dark: more light rides with the camera
  // the bake left the walls and corners near black, so the room read as a small dark box: lifted, the whole gym shows
  look: { exposure: 1.6, bake: { walls: 2.4, dark: 1.8 } },
  slimKeep: ['bench_press', 'platform', 'barbell'],   // Joel's bench and the floor bar keep their true size
  cardCam: { pos: [1.6, 1.5, 0.6], look: [B.x, 0.7, B.z] },
  card: ['11:16 PM. The gym, ninth floor.', 'Joel is benching alone. Earbuds in, no spotter.'],
  cardLine: 'Level 3, 11:16 PM',
  beds: ['hum'],
  savedFrom: 'You saved Joel from the bar over his throat.',
  read: 300,   // five minutes: no task list, so the player has to look, touch things and work it out
  toys: [
    { id: 'floorbar', prop: 'barbell', verb: 'look at the bar on the floor', kind: 'look', say: [(p, q) => [[q, 'No collars on this one either. Nobody here clips their plates.'], [p, 'Without a collar a plate walks off the sleeve, a little every rep.']], (p) => [[p, 'Plates walk off a bar with no collars.']]] },
    { id: 'rack', prop: 'power_rack', verb: 'look at the power rack', kind: 'look', say: [(p, q) => [[p, 'Safety arms on this rack. If the bar drops, it lands on steel.'], [q, 'The bench has the same holes. Nothing in them.']], (p) => [[p, 'Empty holes on the bench uprights.']]] },
  ],
  // any one small thing is enough here: each one breaks the only chain there is
  rule: (cut) => cut.root || cut.a || cut.b || cut.away,
  text: {
    goal: 'Make the bench safe for Joel. Four things: clip the spring collar (on the floor by the bench) onto the bar, move his phone out of his sight, raise the red safety arms, and talk to Joel. Then press T.',
    panel: 'A 30-gram clip on the floor starts it. Each small thing you do is +20 coins. T lets the night run.',
    rescue: 'Joel walks out of the gym',
    hint: 'Look for the glowing labels: the collar, his phone, the safety arms and Joel.',
    back: 'Snap back. 11:16 PM. It has not happened yet.',
    miss: 'The bar came down on Joel.',
    saved: {
      root: ['Joel finished his set.', 'The collar held the plates. He never knew they could move.'],
      strands: ['Joel finished his set.', 'The bar never reached him.'],
      away: ['Joel was by the door.', 'The bench stayed empty.'],
    },
  },
  // the mystery: no list and no labels. If the player is stuck, these come one at a time (vague, clearer, near)
  clues: [
    { id: 'collar', texts: ['Something small is missing from Joel\'s bar.', 'Look at both ends of the bar. One end has nothing holding its plates on.', 'The spring collar is on the floor by the bench. Pick it up and carry it to the bare end of the bar.'] },
    { id: 'phone', texts: ['What will take his eyes off the bar?', 'Something on the floor by his head is about to light up.', 'Pick up Joel\'s phone and put it out of his sight, or face down.'] },
    { id: 'pins', texts: ['If the bar does come down, what would catch it?', 'The red safety arms on the bench are set far too low.', 'Lift the safety arms until they sit between the white line and the red line.'] },
    { id: 'joel', texts: ['He trusts you. You could just talk to him.', 'His earbuds are in. Get his attention.', 'Talk Joel off the bench.'] },
  ],
  lost: { title: 'Joel never walked out of the gym.', cause: 'A 30-gram spring collar, left on the floor.' },
  tasks: {
    // pick the collar up off the floor and carry it to the bare end of the bar: it clicks on by itself
    collar: { type: 'grab', item: 'collar', kind: 'An object', name: 'Clip the collar back on the bar', short: 'the collar', label: 'Spring collar', what: 'clip the collar onto the bar', todo: 'clip the spring collar onto the bar', at: [B.x - 0.95, 0.03, B.z - 0.05], kills: 'root', sounds: ['locked', 'bang'] },
    // move his phone out of his sight, or drop it face down (throwing it works too)
    phone: { type: 'grab', item: 'phone', kind: 'An object', name: 'Get the phone out of his sight', short: 'the phone', label: 'Joel\'s phone', what: 'move the phone', todo: 'move Joel\'s phone out of his sight', at: [B.x + 1.12, 0.02, 1.6], kills: 'a', sounds: ['tray'] },
    // the safety arms: each E lifts them one hole (from the top they drop back to the bottom)
    pins: { type: 'adjust', kind: 'An object', name: 'Set the safety arms', short: 'the safety arms', label: 'Safety arms', what: 'lift the safety arms one hole', todo: 'raise the red safety arms', at: [B.x + B.pinX, 0.5, B.z + 0.2], stand: [B.x + B.pinX + 0.55, 0, B.z - 0.15], reach: 1.1, kills: 'b', sounds: ['locked'] },
    // he stays on the bench: you tell him what is wrong and he waits while you make it safe
    joel: { type: 'talk', kind: 'A character', name: 'Tell Joel what is wrong', short: 'Joel', label: 'Joel', todo: 'talk to Joel', at: [B.x, 0.95, B.z - 0.45], stand: [B.x + 0.75, 0, B.z + 0.55] },
  },
  talk: {
    open: ['One more set. I am going for a new best.', 'Spotter? Nah, I do this every night.', 'Do not touch the music, it is my zone.', 'If my phone goes, ignore it.'],
    good: ['Joel, your left collar is off the bar. Give us a minute to make it safe.', 'Huh. I did not even see that. Go on then, I will wait.'],
    bad: [['Joel, that bar is going to kill you!', 'It is a hundred kilos, I have done it a hundred times.'], ['Nice form.', 'Thanks. Now let me finish.'], ['Can I work in?', 'After this set.'], ['We saw the future. Get up.', 'You two need sleep.']],
    after: 'Go on, I am waiting. Then I am going for my best.',
  },
  say: {
    intro: (p, q) => [[p, 'Joel, benching alone at this hour. Something in here is going to hurt him tonight.'], [q, 'Something small. It always starts small.'],
      [p, 'Then we look at everything. Touch it, move it, ask him.'], [q, 'Before the clock runs out.']],
    collar: (p, q) => [[q, 'Collar is on. Those plates are not going anywhere.']],
    phone: (p, q) => [[p, 'Phone is face down. Nothing to look at.']],
    pins: (p, q) => [[q, 'Safety arms are set. If the bar drops, it lands on steel.'], [p, 'Two pins in the right holes.']],
    joel: (p, q) => [[q, 'He is waiting for us. Let us make it safe.']],
    saved: {
      root: (p, q, w) => [[w, 'New best! Did you see that?'], [p, 'We saw it.'], [q, 'One little clip. That is all it ever was.']],
      strands: (p, q, w) => [[w, 'That was close. Good thing the arms were up.'], [q, 'Good thing.'], [p, 'The thread is going down. Next floor.']],
      away: (p, q, w) => [[w, 'False alarm, the desk says.'], [p, 'Better safe.'], [q, 'Next time we stop it sooner.']],
    },
    miss: (p, q) => [[q, 'Too late. The bar came down.'], [p, 'Again. Stop it small this time.']],
  },
  nextName: 'the car park',
  next: '/level.html?room=carpark&play',

  make(room, kit) {
    rebuildRack(room);
    const P = room.props;
    // the bench's own barbell is part of its model: hide it, the bar here is built to move
    if (P.bench_press) P.bench_press.traverse((o) => { if (/barbell/i.test(o.name)) o.visible = false; });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9a9fa6, metalness: 1, roughness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1e22, metalness: 0.6, roughness: 0.45 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.8 });
    const cyl = (r, l, m, seg = 24) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg), m); o.rotation.z = Math.PI / 2; o.castShadow = true; return o; };

    // the bar, the plates (2 x 20 kg, 1 x 10 kg a side) and the collars
    const bar = new THREE.Group(); room.group.add(bar);
    bar.add(cyl(0.014, B.sleeve * 2, steel, 12));
    for (const s of [-1, 1]) { const sl = cyl(0.025, B.half - B.sleeve, steel, 16); sl.position.x = s * (B.half + B.sleeve) / 2; bar.add(sl); }
    // real plates: a raised rim, a recessed face with its weight printed round it, a raised hub and a steel insert
    const plateLabel = (kg) => {
      const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
      x.translate(256, 256); x.fillStyle = 'rgba(214,214,206,0.85)'; x.font = 'bold 44px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const [txt, a0] of [[`${kg} KG`, -Math.PI / 2], [`${kg} KG`, Math.PI / 2]]) {
        const chars = [...txt]; const step = 0.15;
        chars.forEach((ch, i) => { x.save(); x.rotate(a0 + (i - (chars.length - 1) / 2) * step); x.translate(0, -186); x.fillText(ch, 0, 0); x.restore(); });
      }
      x.strokeStyle = 'rgba(214,214,206,0.35)'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 232, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.arc(0, 0, 140, 0, Math.PI * 2); x.stroke();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    };
    const labels = { 20: plateLabel(20), 10: plateLabel(10) };
    const plateRubber = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.62, metalness: 0.05 });
    const plateMesh = (r, t, kg) => {
      const h = t / 2, rim = 0.022, dip = 0.006;
      const prof = [[0.026, -h], [0.06, -h], [0.066, -h + dip], [r - rim, -h + dip], [r - rim + 0.008, -h], [r - 0.004, -h], [r, -h + 0.004], [r, h - 0.004], [r - 0.004, h],
        [r - rim + 0.008, h], [r - rim, h - dip], [0.066, h - dip], [0.06, h], [0.026, h], [0.026, -h]].map(([u, v]) => new THREE.Vector2(u, v));
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), plateRubber); body.castShadow = true; body.receiveShadow = true; g.add(body);
      const insert = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, t + 0.004, 24, 1, true), steel); g.add(insert);
      const face = new THREE.MeshStandardMaterial({ map: labels[kg], transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.066, r - rim, 64, 1), face);
        ring.rotation.x = -s * Math.PI / 2; ring.position.y = s * (h - dip + 0.0005); g.add(ring);
      }
      g.rotation.z = Math.PI / 2; return g;
    };
    const plateSet = (side) => { const g = new THREE.Group(); [[0.225, 0.045, 0, 20], [0.225, 0.045, 0.05, 20], [0.165, 0.035, 0.095, 10]].forEach(([r, t, x, kg]) => { const p = plateMesh(r, t, kg); p.position.x = x * side; g.add(p); }); return g; };
    const plates = { L: plateSet(-1), R: plateSet(1) };
    room.group.add(plates.L); bar.add(plates.R); plates.R.position.x = B.sleeve + 0.04;
    const collarGeo = () => { const g = new THREE.Group(); const ring = cyl(0.04, 0.03, steel, 16); g.add(ring); const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.006, 6, 16, Math.PI), steel); handle.rotation.y = Math.PI / 2; g.add(handle); return g; };
    const collarR = collarGeo(); collarR.position.x = B.sleeve + 0.18; bar.add(collarR);
    const collar = collarGeo(); room.group.add(collar);
    const COLLAR_FLOOR = V([B.x - 0.95, 0.03, B.z - 0.05]);
    collar.position.copy(COLLAR_FLOOR); collar.rotation.set(0, 0.6, Math.PI / 2);

    // the phone on the floor by his head
    const phone = new THREE.Group(); room.group.add(phone);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.009, 0.155), dark); phone.add(body);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.142), new THREE.MeshBasicMaterial({ color: 0x0b0d10, fog: false }));
    screen.rotation.x = -Math.PI / 2; screen.position.y = 0.0051; phone.add(screen);
    const glow = new THREE.PointLight(0x9cc8ff, 0, 1.6, 2); glow.position.y = 0.15; phone.add(glow);
    phone.position.fromArray([B.x + 1.12, 0.005, 1.6]); phone.rotation.y = 0.4;

    // the safety arms: two steel arms either side of the bench on uprights with a row of holes
    const arms = [], ARM_LEN = B.pinZ[1] - B.pinZ[0];
    for (const s of [-1, 1]) {
      for (const z of B.pinZ) {
        const up = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), dark); up.position.set(B.x + s * B.pinX, 0.5, z); up.castShadow = true; room.group.add(up);
        for (const h of B.holes) { const dot = new THREE.Mesh(new THREE.CircleGeometry(0.009, 8), rubber); dot.position.set(B.x + s * (B.pinX + 0.0305), h, z); dot.rotation.y = s * Math.PI / 2; room.group.add(dot); }
      }
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, ARM_LEN + 0.1), new THREE.MeshStandardMaterial({ color: 0xb8241c, metalness: 0.5, roughness: 0.4, emissive: new THREE.Color(0, 0, 0) }));
      arm.castShadow = true; arm.position.set(B.x + s * B.pinX, 0, (B.pinZ[0] + B.pinZ[1]) / 2); room.group.add(arm); arms.push(arm);
    }
    // two lines on the uprights while you set them: where his rep goes down to (white) and his throat (red)
    const line = (c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(B.pinX * 2 + 0.12, 0.006, 0.07), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, fog: false })); m.position.set(B.x, 0, B.pinZ[0]); room.group.add(m); return m; };
    const repLine = line(new THREE.Color(1.6, 1.6, 1.6)), throatLine = line(new THREE.Color(2.0, 0.2, 0.15));
    repLine.position.y = B.chest - 0.014; throatLine.position.y = B.throat + 0.014;
    const setPins = (h) => { for (const a of arms) a.position.y = h; };

    // ------------------------------------------------------------ the night, as a pure function of chain time
    const T = { lift: 0, rep0: 0.4, rep: 2.2, phone: 7.0, turn: 7.1, dip: 7.5, slide: 7.65, off: 8.0, tip: 8.05, drop: 8.45, freeze: 9.3 };
    const S = { y: B.hooks, tilt: 0, dz: 0, creep: 0, slide: 0, drop: 0, grab: 0, head: 0, lit: 0, down: false, collar: false, pin: B.holes[0], joel: true };
    const skillPin = { h: B.holes[0] };
    function compute(t, cut) {
      Object.assign(S, { y: B.hooks, tilt: 0, dz: 0, creep: 0, slide: 0, drop: 0, grab: 0, head: 0, lit: 0, down: !!cut.a, collar: !!cut.root, pin: cut.b ? skillPin.h : B.holes[0], joel: !cut.away });
      if (t < 0 || cut.away) return;
      S.y = lerp(B.hooks, B.top, ease(span(t, 0, T.rep0)));
      if (t >= T.rep0) { const n = (t - T.rep0) / T.rep, u = n % 1; S.y = B.top - (B.top - B.chest) * Math.sin(Math.PI * u) ** 2; if (!cut.root) S.creep = 0.012 * Math.min(n, 3.3); }
      if (t < T.phone) return;
      S.lit = cut.a ? 0 : 0.75 + 0.25 * Math.sin(t * 6);
      if (cut.root || cut.a) {   // he finishes the set; with the collar on he glances, the bar wobbles, he steadies it
        if (!cut.a) S.head = 0.5 * Math.sin(Math.PI * span(t, T.turn, T.turn + 1.0)), S.tilt = 0.05 * Math.sin(Math.PI * span(t, T.dip, T.dip + 0.8));
        if (t > T.freeze - 0.9) S.y = lerp(S.y, B.hooks, ease(span(t, T.freeze - 0.9, T.freeze)));
        return;
      }
      S.head = 0.9 * ease(span(t, T.turn, T.turn + 0.3));
      S.y = lerp(B.top, B.chest + 0.02, ease(span(t, T.phone, T.dip)));
      S.tilt = 0.14 * ease(span(t, T.dip, T.slide + 0.15));
      S.slide = ease(span(t, T.slide, T.off));
      S.drop = fall(span(t, T.off, T.off + 0.35));
      if (t > T.tip) {
        const k = span(t, T.tip, T.drop), floor = cut.b ? pinTop(skillPin.h) + 0.016 : B.throat;
        S.tilt = lerp(0.14, cut.b ? -0.12 : -0.34, ease(k));
        S.y = lerp(B.chest + 0.02, floor, fall(k));
        S.dz = (cut.b ? -0.04 : -0.2) * ease(k);
        S.grab = ease(k);                                     // his hands close in on the bar to push it off
        S.head = lerp(0.9, 0.25, ease(k));                    // and his face comes back round from the phone
      }
    }
    const tmp = new THREE.Vector3(), q = new THREE.Quaternion();
    function apply() {
      bar.position.set(B.x, S.y, B.z + S.dz); bar.rotation.set(0, 0, S.tilt); bar.updateMatrixWorld(true);
      // the left plates ride the sleeve, creep out, slide off the end and drop
      const lx = -(B.sleeve + 0.04 + S.creep + S.slide * 0.62);
      tmp.set(lx, 0, 0).applyMatrix4(bar.matrixWorld);
      plates.L.position.copy(tmp); plates.L.quaternion.copy(bar.quaternion);
      if (S.drop > 0) { plates.L.position.y = lerp(tmp.y, 0.23, S.drop); plates.L.position.x -= 0.15 * S.drop; q.setFromAxisAngle(V([0, 0, 1]), -1.2 * S.drop); plates.L.quaternion.premultiply(q); }
      // off the bar the collar and the phone are real things (chain.hands): wherever the player left them
      if (S.collar) { tmp.set(-(B.sleeve + 0.2), 0, 0).applyMatrix4(bar.matrixWorld); collar.position.copy(tmp); collar.quaternion.copy(bar.quaternion); }
      screen.material.color.setRGB(...(S.lit && !S.down ? [0.55 * S.lit + 0.1, 0.75 * S.lit + 0.1, 1.0 * S.lit + 0.15] : [0.03, 0.035, 0.04]));
      glow.intensity = S.down ? 0 : S.lit * 1.4;
      setPins(S.pin);
    }
    function pose(t, cut) { compute(t, cut); apply(); }

    // ------------------------------------------------------------ Joel on the bench (the clips are all standing ones:
    // he is laid on his back and his arms and legs are placed with two-bone IK, in world terms, so any Bip01 rig works)
    const W = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
    function aim(bone, child, target) {
      const bp = bone.getWorldPosition(W()), cp = child.getWorldPosition(W());
      const from = cp.sub(bp).normalize(), to = target.clone().sub(bp).normalize();
      if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
      const r = Q().setFromUnitVectors(from, to), pq = bone.parent.getWorldQuaternion(Q());
      bone.quaternion.premultiply(pq.clone().invert().multiply(r).multiply(pq));
      bone.updateMatrixWorld(true);
    }
    function ik(upper, lower, end, target, pole) {
      const s = upper.getWorldPosition(W()), e = lower.getWorldPosition(W()), h = end.getWorldPosition(W());
      const L1 = s.distanceTo(e), L2 = e.distanceTo(h);
      const d = target.clone().sub(s), dist = THREE.MathUtils.clamp(d.length(), 0.02, (L1 + L2) * 0.998), dir = d.normalize();
      const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), hgt = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
      aim(upper, lower, s.clone().addScaledVector(dir, a).addScaledVector(p, hgt));
      aim(lower, end, s.clone().addScaledVector(dir, dist));
    }
    let bones = null;
    // the grip: the wrist 11 cm under the bar, the hand turned palm-to-feet, the fingers curled round the bar
    const GC = { axis: "z", sign: 1, twist: Math.PI, curl: 1, off: 0.11 };
    const AX = { x: V([1, 0, 0]), y: V([0, 1, 0]), z: V([0, 0, 1]) };
    function gripHand(b, side, grip, down) {
      const f = b.fingers; if (!f[2][0]) return;
      aim(b.hand, f[2][0], grip.clone().addScaledVector(down, -0.05));   // fingers point up, past the bar
      if (GC.twist) { b.hand.rotateOnAxis(AX.x, GC.twist * side); b.hand.updateMatrixWorld(true); }
      const amt = [[0.35, 0.5, 0.4], [1.0, 1.3, 0.9], [1.0, 1.3, 0.9], [1.0, 1.3, 0.9], [1.0, 1.3, 0.9]];
      f.forEach((ch, i) => ch.forEach((bone, j) => { if (bone) { bone.rotateOnAxis(AX[GC.axis], GC.sign * GC.curl * amt[i][j]); bone.updateMatrixWorld(true); } }));
    }
    const lieAt = { y: B.pad + 0.12, z: B.z + 1.32 };
    function layJoel(who) {
      const m = who.look && who.look.model; if (!m) return;
      if (!bones || bones.model !== m) {
        const g = (n) => m.getObjectByName(`Bip01_${n}`) || m.getObjectByName(`Bip01 ${n.replace(/_/g, ' ')}`);
        bones = { model: m, head: g('Head') };
        for (const s of ['L', 'R']) bones[s] = { upper: g(`${s}_UpperArm`), fore: g(`${s}_Forearm`), hand: g(`${s}_Hand`), thigh: g(`${s}_Thigh`), calf: g(`${s}_Calf`), foot: g(`${s}_Foot`), fingers: [0, 1, 2, 3, 4].map((i) => [g(`${s}_Finger${i}`), g(`${s}_Finger${i}1`), g(`${s}_Finger${i}2`)]) };
        bones.ok = !!(bones.L.upper && bones.L.hand && bones.R.thigh && bones.R.foot);
        // the limbs' starting rotations: every frame starts from these, so the grip never builds on last frame's
        // (with no clip playing, the twist and curl below would otherwise pile up and the hands would turn)
        bones.rest = [];
        for (const s of ['L', 'R']) for (const bn of [bones[s].upper, bones[s].fore, bones[s].hand, bones[s].thigh, bones[s].calf, bones[s].foot, ...bones[s].fingers.flat()]) if (bn) bones.rest.push([bn, bn.quaternion.clone()]);
        if (bones.head) bones.rest.push([bones.head, bones.head.quaternion.clone()]);
      }
      for (const [bn, q0] of bones.rest) bn.quaternion.copy(q0);
      const r = who.root;
      r.position.set(B.x, lieAt.y, lieAt.z); r.rotation.order = 'YXZ'; r.rotation.set(-Math.PI / 2, 0, 0);
      r.updateMatrixWorld(true);
      if (!bones.ok) return;
      for (const [s, side] of [['L', 1], ['R', -1]]) {
        const b = bones[s];
        // hands on the bar a shoulder-and-a-half apart; elbows out and down
        const grip = W().set(side * (0.42 - 0.18 * S.grab), 0.03 * S.grab, 0).applyMatrix4(bar.matrixWorld);
        // the wrist sits just under the bar, so the bar lies across his palm and the fingers wrap over it
        const down = W().set(0, -1, 0).transformDirection(bar.matrixWorld);
        ik(b.upper, b.fore, b.hand, grip.clone().addScaledVector(down, GC.off), W().set(side * 0.7, -0.7, 0.1));
        gripHand(b, side, grip, down);
        // feet planted on the floor either side of the bench, knees up
        ik(b.thigh, b.calf, b.foot, W().set(B.x + side * 0.3, 0.09, B.z + 0.95), W().set(side * 0.2, 1, 0.4));
      }
      if (bones.head && S.head) {   // he turns his face toward the phone
        const r2 = Q().setFromAxisAngle(V([0, 0, 1]), -S.head), pq = bones.head.parent.getWorldQuaternion(Q());
        bones.head.quaternion.premultiply(pq.clone().invert().multiply(r2).multiply(pq)); bones.head.updateMatrixWorld(true);
      }
    }

    // ------------------------------------------------------------ the vision and the night
    const CAM = {
      wide: { pos: [1.6, 1.65, 3.6], look: [B.x, 0.6, B.z] },
      joel: { pos: [B.x + 1.2, 1.75, B.z + 1.0], look: [B.x, 0.75, B.z + 0.3] },   // high enough to see over the safety-arm upright
      collar: { pos: [B.x - 1.35, 0.32, B.z + 0.5], look: [B.x - 0.95, 0.04, B.z - 0.05] },
      plates: { pos: [B.x - 1.6, 1.5, B.z + 1.4], look: [B.x - 0.8, 1.0, B.z] },
      arms: { pos: [B.x + 1.35, 0.38, B.z + 0.7], look: [B.x + B.pinX, 0.28, B.z] },
      phone: { pos: [B.x + 0.9, 1.9, B.z + 0.6], look: [B.x + 0.65, 0.2, 1.7] },   // from above his knees: his face, the bar and the phone
      slide: { pos: [B.x - 0.1, 1.6, B.z + 1.6], look: [B.x - 0.9, 0.6, B.z] },
      drop: { pos: [B.x + 1.6, 1.0, B.z + 0.7], look: [B.x, 0.6, B.z - 0.1] },
      wide2: { pos: [B.x + 0.9, 2.3, B.z + 1.2], look: [B.x, 0.5, B.z - 0.2] },   // high, so no upright crosses him
      // the moment itself stays off-screen (general-audience showcase): cut to the plates on the floor, then the phone
      floor: { pos: [B.x - 1.0, 0.35, B.z - 0.9], look: [B.x - 1.5, 0.15, B.z + 0.1] },
      buzz: { pos: [B.x + 1.55, 0.45, 1.35], look: [B.x + 1.12, 0.02, 1.6] },
      pinned: { pos: [B.x + 1.1, 0.85, B.z - 0.2], look: [B.x, 0.6, B.z] },
    };
    // a work light over the bench, so the vision can be read
    const lamp = new THREE.SpotLight(0xffd9b0, 18, 5, 0.75, 0.6, 1.6); lamp.position.set(B.x + 0.3, 2.7, B.z + 0.4); lamp.target.position.set(B.x, 0.4, B.z + 0.3); room.group.add(lamp, lamp.target);
    // and a softer one where the loose plates land, for the cut-away
    const lamp2 = new THREE.SpotLight(0xffd9b0, 10, 4, 0.6, 0.7, 1.6); lamp2.position.set(B.x - 1.5, 2.6, B.z - 0.3); lamp2.target.position.set(B.x - 1.5, 0, B.z); room.group.add(lamp2, lamp2.target);
    const at = V;
    const events = [
      [T.rep0 + 0.1, () => kit.sound.play('tray', 0.25)],
      [T.phone, (cut) => { if (!cut.a) kit.sound.play('switch', 0.5); }],
      [T.slide, (cut) => { if (!cut.root && !cut.a && !cut.away) kit.sound.play('slide'); }],
      [T.off + 0.35, (cut) => { if (!cut.root && !cut.a && !cut.away) { kit.sound.play('crash'); kit.bursts.dust(at([B.x - 1.2, 0.05, B.z]), 90, 1.4); } }],
      [T.drop, (cut) => {
        if (cut.root || cut.a || cut.away) return;
        if (cut.b) { kit.sound.play('locked'); kit.sound.play('bang'); kit.bursts.sparks(at([B.x - B.pinX, pinTop(skillPin.h), B.z]), 70, 2.4); kit.bursts.sparks(at([B.x + B.pinX, pinTop(skillPin.h), B.z]), 70, 2.4); return; }
        kit.sound.play('bang'); kit.sound.play('crash'); kit.bursts.impact(at([B.x + 0.9, 0.05, B.z]), 0.8);
      }],
    ];
    const film = [
      { dur: 1.1, lens: 24, chain: [-0.3, -0.1], cam: CAM.wide, shake: 0.02, sounds: ['surge'], caption: 'A vision. 11:16 PM, the gym on the ninth floor.' },
      { dur: 2.2, lens: 35, chain: [0, T.rep0 + T.rep], cam: CAM.joel, caption: 'Joel, benching alone. Earbuds in. No spotter.' },
      { dur: 1.8, lens: 50, chain: [T.rep0 + T.rep, T.rep0 + T.rep * 1.5], cam: CAM.collar, voice: 'I am patient. I always start small.', caption: 'It starts with a spring collar. A 30-gram clip, on the floor where it fell.' },
      { dur: 2.0, lens: 35, chain: [T.rep0 + T.rep * 1.5, T.phone - 0.1], cam: CAM.plates, caption: 'Without it, the plates on the left creep out a little with every rep.' },
      { dur: 1.6, lens: 35, chain: [T.phone - 0.1, T.phone - 0.1], cam: CAM.arms, caption: 'The safety arms are in the lowest hole, where he left them after squats.' },
      { dur: 1.4, lens: 35, chain: [T.phone - 0.1, T.turn + 0.3], cam: CAM.phone, sounds: ['switch'], caption: 'Rep eight. His phone lights up beside his head. He turns to look.' },
      { dur: 1.3, lens: 28, chain: [T.turn + 0.3, T.off + 0.2], ease: 'ramp', cam: CAM.slide, sounds: ['slide'], caption: 'The bar dips to the left. The loose plates slide off.' },
      { dur: 1.6, lens: 35, chain: [T.off + 0.2, T.drop + 0.1], ease: 'ramp', cam: CAM.floor, shake: 0.02, caption: 'The bar see-saws, and the heavy side comes down on his throat.' },
      { dur: 1.8, lens: 50, chain: [T.drop + 0.1, T.freeze], cam: CAM.buzz, voice: 'No one leaves.', caption: 'Earbuds in, the gym empty. Nobody hears.' },
    ];
    function live(cut) {
      const s = [];
      if (cut.away) {
        s.push({ dur: 2.0, lens: 35, chain: [-0.3, 0], cam: CAM.joel, caption: 'The bench is empty. The bar sits on its hooks.' });
        s.push({ dur: 2.2, lens: 35, chain: [0, 0], cam: { pos: [0.4, 1.6, 0.6], look: [-2.6, 1.4, 3.4] }, caption: 'Joel is by the door, on the phone to the night desk.' });
        return s;
      }
      s.push({ dur: 2.0, lens: 35, chain: [0, T.rep0 + T.rep], cam: CAM.joel, caption: 'Joel starts his set.' });
      s.push({ dur: 1.6, lens: 35, chain: [T.rep0 + T.rep, T.phone - 0.1], cam: CAM.plates, caption: cut.root ? 'The collar holds the plates tight.' : 'The left plates creep out with every rep.' });
      if (cut.root || cut.a) {
        s.push({ dur: 1.8, lens: 35, chain: [T.phone - 0.1, T.dip + 0.8], cam: CAM.phone, caption: cut.a ? 'His phone buzzes, out of his sight. He never looks.' : 'His phone lights up. He turns, the bar wobbles, and he steadies it.' });
        s.push({ dur: 2.4, lens: 35, chain: [T.dip + 0.8, T.freeze], cam: CAM.joel, caption: 'He finishes the set and racks the bar.' });
        return s;
      }
      s.push({ dur: 1.3, lens: 35, chain: [T.phone - 0.1, T.turn + 0.3], cam: CAM.phone, caption: 'His phone lights up. He turns to look.' });
      s.push({ dur: 1.3, lens: 28, chain: [T.turn + 0.3, T.off + 0.2], ease: 'ramp', cam: CAM.slide, caption: 'The bar dips. The loose plates slide off.' });
      s.push({ dur: 1.6, lens: cut.b ? 24 : 35, chain: [T.off + 0.2, T.drop + 0.1], ease: 'ramp', cam: cut.b ? CAM.drop : CAM.floor, shake: 0.015, caption: cut.b ? 'The bar comes down, onto the safety arms.' : 'The bar comes down.' });
      if (cut.b) s.push({ dur: 2.4, lens: 50, chain: [T.drop + 0.1, T.freeze], cam: CAM.pinned, caption: 'It stops a hand\'s width above his throat. Joel slides out from under it.' });
      return s;
    }

    // ------------------------------------------------------------ the gym's skill: set the safety arms
    // W/S moves both arms a hole at a time. E asks Joel for one slow rep: the bar's lowest point shows as a white line.
    // The arms have to sit under that line (or he cannot touch his chest, and pulls them out) and over the red one, his
    // throat (or a falling bar reaches him first).
    const rep = { t: -1, clank: false, seen: false, won: 0 };
    const repY = (k, h) => {   // one slow rep, k 0..1: off the hooks, down, up, back on the hooks
      const low = Math.max(B.chest, pinTop(h) + 0.016);
      if (k < 0.15) return lerp(B.hooks, B.top, ease(k / 0.15));
      if (k < 0.5) return lerp(B.top, low, ease((k - 0.15) / 0.35));
      if (k < 0.85) return lerp(low, B.top, ease((k - 0.5) / 0.35));
      return lerp(B.top, B.hooks, ease((k - 0.85) / 0.15));
    };
    const hole = () => B.holes.indexOf(skillPin.h);
    const pins = {
      reset() { skillPin.h = B.holes[0]; Object.assign(rep, { t: -1, clank: false, seen: false, won: 0 }); repLine.material.opacity = 0; throatLine.material.opacity = 0; S.pin = skillPin.h; S.y = B.hooks; apply(); },
      enter(c) { c.ui.show('The safety arms', 'W/S moves the arms a hole. E: ask Joel for one slow rep. Mouse looks around. Q steps away.'); c.ui.say('The red line is his throat. Ask for a rep to see how low the bar goes. The arms belong in between.'); throatLine.material.opacity = 0.75; if (rep.seen) repLine.material.opacity = 0.75; },
      exit() { repLine.material.opacity = 0; throatLine.material.opacity = 0; for (const a of arms) a.material.emissive.setRGB(0, 0, 0); if (!rep.won) { rep.t = -1; S.y = B.hooks; apply(); } },
      update(dt, c) {
        if (rep.won) { rep.won += dt; return rep.won > 1.6 ? 'won' : null; }
        if (rep.t < 0) {
          const i = hole(), d = (c.input.hit('KeyW') ? 1 : 0) - (c.input.hit('KeyS') ? 1 : 0);
          if (d) { const j = THREE.MathUtils.clamp(i + d, 0, B.holes.length - 1); if (j !== i) { skillPin.h = B.holes[j]; S.pin = skillPin.h; apply(); c.sound.play('switch', 0.4); } }
          if (c.input.hit('KeyE')) { rep.t = 0; rep.clank = false; c.ui.say('"One slow one? Fine."'); c.sound.play('tray', 0.3); }
        } else {
          rep.t += dt / 3.2;
          const k = Math.min(1, rep.t);
          S.y = repY(k, skillPin.h);
          if (!rep.clank && k >= 0.5 && pinTop(skillPin.h) + 0.016 > B.chest) { rep.clank = true; c.sound.play('locked'); c.bursts.sparks(V([B.x - B.pinX, pinTop(skillPin.h), B.z]), 30, 1.4); }
          if (k >= 0.5 && !rep.seen) { rep.seen = true; repLine.material.opacity = 0.75; }
          apply();
          if (k >= 1) {
            rep.t = -1;
            if (rep.clank) c.ui.say('"The bar hits the arms before my chest. I would just pull them out." Too high: lower them (S).');
            else if (!pinGood(skillPin.h)) c.ui.say('A clean rep. But the arms are under the red line: a falling bar would reach his throat first. Raise them (W).');
            else { rep.won = 0.001; c.sound.play('locked'); c.sound.play('switch'); c.ui.big('PINNED'); c.ui.say('Under his rep, over his throat. If the bar falls tonight, it lands on steel.'); }
          }
        }
        const top = pinTop(skillPin.h);
        c.ui.gauges([{ label: `Arms: hole ${hole() + 1} of ${B.holes.length}, ${Math.round(top * 100)} cm`, value: (top - 0.25) / 0.75, mark: (B.chest - 0.25) / 0.75, good: pinGood(skillPin.h) && rep.seen }]);
        for (const a of arms) a.material.emissive.setRGB(...(pinGood(skillPin.h) && rep.seen ? [0.05, 0.35, 0.1] : [0.25, 0.03, 0.02]));
        return null;
      },
      frame() {},
    };

    // every frame, after the people have moved: the room follows what is done, and Joel stays on his back
    function frame(dt, time, c) {
      if (lineFade > 0) { lineFade = Math.max(0, lineFade - dt); repLine.material.opacity = throatLine.material.opacity = 0.85 * Math.min(1, lineFade); }
      if (c.phase === 'read' || c.phase === 'card' || c.phase === 'off') {
        S.collar = !!c.done.collar; S.down = !!c.done.phone; S.joel = true;   // he stays on the bench while you work
        if (!c.skill) S.pin = skillPin.h;
        S.lit = 0; apply();
      }
      if (S.joel && c.who) layJoel(c.who);
    }
    pose(-1, { root: false, a: false, b: false, away: false, moved: new Set() });
    // what you missed: the chain read backwards, one shot per link, the moment itself never shown
    const failure = () => [
      { text: 'The bar came down. Nobody heard: his earbuds were in and the gym was empty.', t: T.drop + 0.1, cam: CAM.floor },
      { text: 'The loose plates slid off the left end, and the bar tipped.', t: T.off, cam: CAM.slide },
      { text: 'On rep eight his phone lit up beside his head. He turned to look.', t: T.turn + 0.3, cam: CAM.phone },
      { text: 'The safety arms were in the lowest hole. Nothing could catch the bar.', t: T.phone - 0.1, cam: CAM.arms },
      { text: 'With no collar on the bar, the plates crept out a little with every rep.', t: T.rep0 + T.rep * 1.5, cam: CAM.collar },
    ];
    // ------------------------------------------------------------ hands on: real things to pick up, carry, throw, shove
    let lineFade = 0;
    const SNAP = V([B.x - (B.sleeve + 0.2), B.hooks, B.z]);
    const hands = {
      items: {
        collar: { o: collar, mass: 0.15, name: 'the spring collar', hold: 0.2, high: 0.95, knock: 'tray' },
        phone: { o: phone, mass: 0.2, name: 'Joel\'s phone', hold: 0.2, high: 0.95, knock: 'tray' },
      },
      // the room says what is stopped: the collar is on the bar, the phone is face down or out of his sight
      judge(h) {
        const c = h.byId.collar, ph = h.byId.phone, out = {};
        // forgiving: from the front of the bench the hand stops 40 cm short of the bar end
        if (!c.pinned && h.centreOf(c).distanceTo(SNAP) < 0.65) { h.pin(c, true); kit.bursts.sparks(SNAP.clone(), 30, 1.2); }
        out.collar = c.pinned;
        const up = tmp.set(0, 1, 0).applyQuaternion(ph.o.quaternion).y;
        out.phone = h.held !== ph && (up < -0.5 || h.centreOf(ph).distanceTo(ph.c0) > 1.3);
        return out;
      },
    };
    const adjust = {
      pins() {
        const i = B.holes.indexOf(skillPin.h), j = (i + 1) % B.holes.length;
        skillPin.h = B.holes[j]; S.pin = skillPin.h; setPins(S.pin);
        kit.sound.play(j === 0 ? 'bang' : 'switch', 0.5);
        lineFade = 2.5;
        return pinGood(skillPin.h);
      },
    };
    return { T, pose: (t, cut) => pose(Math.min(t, T.freeze), cut), film, live, events, skills: { pins }, frame, failure, hands, adjust };
  },
};
