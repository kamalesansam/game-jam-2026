import * as THREE from 'three';

// The premonitions of levels 3 to 5 (gym, car park, studio), on the rooms already built. Those levels have no chain
// code yet, so each premonition poses the room's own props here, link by link, as the design doc's level chains say
// (section 6). When a level gets its own chain, its premonition switches to that level's pose(t) as the kitchen's does.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const fall = (k) => k * k;

// remember where each prop rests, so any time t can be posed from scratch (the film can jump and run backwards)
function rig(room, names) {
  const rest = {};
  for (const n of names) { const o = room.props[n]; if (o) rest[n] = { p: o.position.clone(), q: o.quaternion.clone() }; }
  const reset = (n) => { const o = room.props[n], r = rest[n]; if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } return o; };
  return { rest, reset };
}
const tilt = (o, axis, angle) => { if (o) o.rotateOnWorldAxis(axis, angle); };
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

export const ROOMS = {
  // ------------------------------------------------------------------ level 3, the gym: Joel under the light rail
  gym: {
    person: 'joel', at: [1.2, -0.1], face: [1.0, -0.7], time: 'Level 3, 11:16 PM', clip: 'reach',
    make(room) {
      const R = rig(room, ['medicine_ball', 'flask', 'ring_light', 'treadmill', 'track_spot_0', 'track_spot_1', 'track_spot_2', 'lat_pulldown']);
      const reds = Object.values(room.lights);
      const base = reds.map((l) => l.color.clone());
      const T = { pin: 0, stack: 0.6, ball: 0.7, tread: 1.6, flask: 2.2, tripod: 5.0, plug: 5.8, breaker: 5.9, rail: 6.9, freeze: 7.4 };
      function pose(t) {
        const shake = t > T.stack && t < T.stack + 0.4 ? Math.sin(t * 90) * 0.01 : 0;
        const lp = R.reset('lat_pulldown'); if (lp) lp.position.x += shake;
        const ball = R.reset('medicine_ball');
        if (ball) { const k = ease(span(t, T.ball, T.tread)); ball.position.lerpVectors(R.rest.medicine_ball.p, new THREE.Vector3(-2.6, 0, -1.8), k); }
        const tr = R.reset('treadmill'); if (tr && t > T.tread) { tr.position.x += Math.sin(t * 45) * 0.012; tr.position.z += Math.max(0, Math.sin(t * 13)) * 0.01; }
        const fl = R.reset('flask');
        if (fl && t > T.flask) {
          const drop = span(t, T.flask, T.flask + 0.35), roll = span(t, T.flask + 0.35, T.tripod + 0.6);
          fl.position.y = R.rest.flask.p.y * (1 - fall(drop)) + 0.04 * fall(drop);
          fl.position.x = R.rest.flask.p.x + 6.4 * roll; fl.position.z = -3.35;
          tilt(fl, Z, Math.PI / 2); tilt(fl, X, roll * 30);
        }
        const ring = R.reset('ring_light'); if (ring) tilt(ring, X, -1.35 * fall(span(t, T.tripod, T.plug)));
        const red = t > T.breaker;
        reds.forEach((l, i) => l.color.copy(red ? new THREE.Color(1, 0.06, 0.04) : base[i]));
        for (let i = 0; i < 3; i++) {
          const sp = R.reset('track_spot_' + i); if (!sp) continue;
          const k = fall(span(t, T.rail, T.freeze)), w = (2 - i) / 2;   // the west end lets go first
          sp.position.y -= 1.7 * k * (0.4 + 0.6 * w); tilt(sp, Z, 0.5 * k * w);
          if (t > T.breaker && t < T.rail) sp.position.x += Math.sin(t * 70) * 0.006;
        }
      }
      return { T, pose, shots: [
        { dur: 0.7, lens: 24, chain: [-0.2, 0.1], cam: { pos: [-3.0, 1.6, 3.6], look: [0.6, 1.2, -1.2] }, shake: 0.02, sounds: ['surge'] },
        { dur: 1.2, lens: 50, chain: [0.1, 0.3], cam: { pos: [1.9, 1.6, -1.6], look: [1.2, 1.45, -0.1] }, to: { pos: [1.8, 1.6, -1.45], look: [1.2, 1.45, -0.1] } },
        { dur: 1.0, lens: 85, chain: [-0.1, T.stack + 0.1], ease: 'ramp', cam: { pos: [-3.2, 1.0, 0.9], look: [-4.0, 0.9, 0.6] }, sounds: ['drop', 'bang'] },
        { dur: 0.8, lens: 35, chain: [T.ball, T.tread + 0.2], cam: { pos: [-1.4, 0.6, -0.4], look: [-2.8, 0.3, -1.6] }, sounds: ['slide'] },
        { dur: 0.6, lens: 50, chain: [T.tread + 0.3, T.flask + 0.4], cam: { pos: [-1.2, 1.3, -2.0], look: [-2.4, 1.0, -3.2] }, sounds: ['tray'] },
        { dur: 1.0, lens: 135, chain: [T.flask + 0.6, T.tripod], cam: { pos: [4.6, 0.25, -3.2], look: [-2.0, 0.1, -3.35] }, sounds: ['slide'] },
        { dur: 0.8, lens: 50, chain: [T.tripod, T.plug], cam: { pos: [2.4, 1.3, -1.6], look: [3.7, 1.0, -2.75] }, sounds: ['spark'] },
        { dur: 0.7, lens: 24, chain: [T.breaker - 0.1, T.rail - 0.3], cam: { pos: [-3.5, 2.6, 3.3], look: [1.0, 1.5, -1.0] }, sounds: ['surge'] },
        { dur: 1.2, lens: 24, chain: [T.rail - 0.1, T.rail + 0.35], ease: 'ramp', cam: { pos: [2.0, 0.6, 0.8], look: [1.0, 2.6, -0.6] }, to: { pos: [2.0, 0.6, 0.8], look: [1.0, 3.3, -0.6] }, sounds: ['peg'] },
        { dur: 0.45, lens: 50, chain: [T.rail + 0.35, T.rail + 0.45], cam: { pos: [1.5, 1.6, -1.25], look: [1.2, 1.5, -0.1] } },
      ] };
    },
  },
  // ------------------------------------------------------------------ level 4, the car park: Frank at the booth
  carpark: {
    person: 'frank', at: [9.2, 0.8], face: [9.0, 4.2], time: 'Level 4, 11:18 PM', clip: 'reach',
    make(room) {
      const R = rig(room, ['trolley', 'van', 'wheel_chock', 'park_sign', 'barrier']);
      const T = { flask: 0, trolley: 2.4, valve: 3.6, chock: 5.0, van: 5.2, barrier: 5.6, arm: 5.8, hanger: 7.6, sign: 7.8, freeze: 8.3 };
      const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 16), new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 1, roughness: 0.3 }));
      room.group.add(flask);
      function pose(t) {
        const k = span(t, T.flask, T.trolley);
        flask.position.set(-16 + 5 * k, 0.04 + 0.95 * (1 - k) * (1 - k), -2.1 + 2.0 * k); flask.rotation.set(0, 0, Math.PI / 2); flask.rotateX(k * 40);
        const tr = R.reset('trolley');
        if (tr && t > T.trolley) {
          const a = span(t, T.trolley, T.valve), b = span(t, T.valve, T.barrier);
          if (t < T.valve) tr.position.lerpVectors(R.rest.trolley.p, new THREE.Vector3(-7.3, 0, 2.3), ease(a));
          else tr.position.lerpVectors(new THREE.Vector3(-7.3, 0, 2.3), new THREE.Vector3(6.9, 0, 2.6), b);
        }
        const ch = R.reset('wheel_chock'); if (ch && t > T.chock - 0.4) ch.position.x += 0.6 * ease(span(t, T.chock - 0.4, T.chock));
        const van = R.reset('van'); if (van && t > T.van) van.position.x += 7.5 * fall(span(t, T.van, T.hanger + 0.6)) ;
        const bar = R.reset('barrier'); if (bar && t > T.barrier) bar.position.y += Math.sin(t * 60) * 0.01 * (1 - span(t, T.barrier, T.arm + 0.4));
        const sg = R.reset('park_sign');
        if (sg && t > T.sign) { const f = fall(span(t, T.sign, T.freeze)); sg.position.y -= 1.0 * f; tilt(sg, X, 0.9 * f); }
      }
      return { T, pose, shots: [
        { dur: 0.7, lens: 24, chain: [-0.3, 0.0], cam: { pos: [6.0, 1.7, -2.4], look: [-6.0, 1.0, 1.0] }, shake: 0.02, sounds: ['bang'] },
        { dur: 1.2, lens: 50, chain: [0, 0.3], cam: { pos: [8.7, 1.6, 2.3], look: [9.2, 1.55, 0.8] }, to: { pos: [8.75, 1.6, 2.2], look: [9.2, 1.55, 0.8] } },
        { dur: 1.4, lens: 35, chain: [T.flask, T.trolley], cam: { pos: [-12.0, 0.4, -1.0], look: [-15.0, 0.6, -1.6] }, to: { pos: [-11.5, 0.4, -0.6], look: [-11.5, 0.2, 0.4] }, sounds: ['drop'] },
        { dur: 0.8, lens: 50, chain: [T.trolley, T.valve + 0.2], cam: { pos: [-5.6, 1.0, 1.4], look: [-7.2, 0.6, 2.4] }, sounds: ['slide', 'spark'] },
        { dur: 0.7, lens: 85, chain: [T.chock - 0.5, T.chock + 0.1], cam: { pos: [-0.6, 0.35, 0.3], look: [-1.52, 0.1, -0.67] } },
        { dur: 1.0, lens: 24, chain: [T.van, T.van + 1.4], cam: { pos: [3.0, 1.0, -2.4], look: [-3.0, 1.0, -1.25] }, sounds: ['slide'] },
        { dur: 0.7, lens: 50, chain: [T.barrier - 0.3, T.arm + 0.2], cam: { pos: [5.4, 1.2, 1.2], look: [7.4, 1.0, 3.0] }, sounds: ['bang'] },
        { dur: 0.9, lens: 85, chain: [T.arm + 0.5, T.hanger], cam: { pos: [2.0, 1.5, 1.8], look: [9.0, 1.8, 0.6] } },
        { dur: 1.2, lens: 24, chain: [T.sign - 0.1, T.sign + 0.35], ease: 'ramp', cam: { pos: [8.4, 0.6, -0.6], look: [9.2, 1.9, 0.6] }, sounds: ['peg'] },
        { dur: 0.45, lens: 50, chain: [T.sign + 0.35, T.sign + 0.45], cam: { pos: [8.8, 1.6, 2.0], look: [9.2, 1.6, 0.8] } },
      ] };
    },
  },
  // ------------------------------------------------------------------ level 5, the studio: Claire under the hoist
  studio: {
    person: 'claire', at: [0.4, -0.15], face: [0.4, -0.75], time: 'Level 5, 11:20 PM', clip: 'reach',
    make(room) {
      const R = rig(room, ['coaster', 'ice_bucket', 'hoist', 'blind0', 'blind1', 'blind2', 'blind3', 'blind4']);
      const T = { coaster: 0, panel: 1.1, blinds: 1.2, tap: 1.6, bucket: 2.0, cord: 3.4, sensor: 3.9, vent: 4.0, hoist: 4.2, freeze: 4.8 };
      function pose(t) {
        const c = R.reset('coaster');
        if (c && t > T.coaster) { const k = span(t, T.coaster, T.panel); c.position.set(-2.4 + 0.1 * k, 0.95 * (1 - fall(k)) + 0.01, -0.43 + 0.73 * k); tilt(c, X, k * 6); }
        for (let i = 0; i < 5; i++) { const b = R.reset('blind' + i); if (b && t > T.blinds) b.position.y -= 1.6 * ease(span(t, T.blinds, T.cord)); }
        const bk = R.reset('ice_bucket'); if (bk && t > T.bucket) bk.position.y += Math.sin(t * 50) * 0.004;
        const h = R.reset('hoist');
        if (h) {
          if (t > T.vent && t < T.hoist) h.position.x += Math.sin(t * 80) * 0.01;
          if (t > T.hoist) { const f = fall(span(t, T.hoist, T.freeze)); h.position.y -= 2.0 * f; tilt(h, X, 0.3 * f); }
        }
      }
      return { T, pose, shots: [
        { dur: 0.7, lens: 24, chain: [-0.3, 0], cam: { pos: [-4.4, 1.55, 3.6], look: [0.6, 1.8, -1.6] }, shake: 0.015, sounds: ['bang'] },
        { dur: 1.2, lens: 50, chain: [0, 0.2], cam: { pos: [0.4, 1.55, -2.0], look: [0.4, 1.3, -0.15] }, to: { pos: [0.4, 1.55, -1.9], look: [0.4, 1.3, -0.15] } },
        { dur: 1.2, lens: 85, chain: [T.coaster, T.panel], ease: 'ramp', cam: { pos: [-1.7, 1.05, 0.2], look: [-2.35, 0.7, -0.2] }, sounds: ['drop'] },
        { dur: 1.0, lens: 35, chain: [T.blinds, T.blinds + 1.2], cam: { pos: [0.0, 1.6, 1.0], look: [5.0, 1.8, -1.6] }, sounds: ['slide'] },
        { dur: 0.7, lens: 50, chain: [T.tap, T.bucket + 0.4], cam: { pos: [-2.6, 1.5, 0.3], look: [-4.1, 1.1, -1.05] }, sounds: ['steam'] },
        { dur: 0.7, lens: 50, chain: [T.cord - 0.4, T.cord], cam: { pos: [3.8, 1.5, -2.6], look: [5.3, 1.45, -4.1] } },
        { dur: 0.8, lens: 35, chain: [T.sensor - 0.2, T.vent + 0.1], cam: { pos: [-1.0, 1.5, 2.0], look: [0.2, 4.5, -0.9] }, sounds: ['surge'] },
        { dur: 1.2, lens: 24, chain: [T.hoist - 0.1, T.hoist + 0.4], ease: 'ramp', cam: { pos: [-0.6, 0.6, -2.2], look: [0.4, 2.6, -0.5] }, to: { pos: [-0.6, 0.6, -2.2], look: [0.4, 3.6, -0.6] }, sounds: ['peg'] },
        { dur: 0.45, lens: 50, chain: [T.hoist + 0.4, T.hoist + 0.5], cam: { pos: [0.5, 1.5, -1.3], look: [0.4, 1.45, -0.15] } },
      ] };
    },
  },
};
