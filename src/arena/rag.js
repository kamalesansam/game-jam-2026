// Ragdoll lab physics, in the plane (x along the bench, y up). Plain JS, no three.js, so it runs the same in a test.
// Particles move by Verlet steps; the dummy is particles held together by sticks, which is what makes it floppy.
// Static parts are line segments. The seesaw is one rigid plank on a pivot with its own spin.
export const G = 9.81;

export function makeWorld(cfg) {
  const W = { cfg, parts: [], sticks: [], segs: [], h: 1 / 240, t: 0, events: [], plank: null, ball: null, dummy: null, held: true, fired: false, launched: false };
  for (const s of cfg.segs) W.segs.push({ ax: s[0], ay: s[1], bx: s[2], by: s[3], e: s[4] ?? 0.25, fr: s[5] ?? 0.4, kind: s[6] || 'hard', only: s[7] || null });

  // the plank: a pivot, a half length, an angle (radians, + is anticlockwise), stops at both ends
  const sw = cfg.seesaw;
  W.plank = { px: sw.pivot[0], py: sw.pivot[1], Ll: sw.left, L: sw.right, a: sw.start, w: 0, lo: sw.lo, hi: sw.hi, I: sw.inertia ?? 8, th: 0.05 };

  const part = (x, y, r, m, kind) => { const p = { x, y, px: x, py: y, r, im: 1 / m, kind, slow: 0 }; W.parts.push(p); return p; };
  // the steel ball, waiting at the top of the ramp
  W.ball = part(0, 0, cfg.ball?.r ?? 0.16, cfg.ball?.m ?? 20, 'ball');
  W.ball.on = false;
  // the dummy: eleven points, set later by seat()
  const D = {};
  for (const [k, r] of [['head', 0.13], ['chest', 0.11], ['pelvis', 0.12], ['elbowL', 0.06], ['handL', 0.06], ['elbowR', 0.06], ['handR', 0.06], ['kneeL', 0.07], ['footL', 0.07], ['kneeR', 0.07], ['footR', 0.07]]) D[k] = part(0, 0, r, k === 'chest' || k === 'pelvis' ? 1.2 : 0.5, 'dummy');
  W.dummy = D;
  const stick = (a, b, len, min = false) => W.sticks.push({ a: D[a], b: D[b], len, min });
  stick('head', 'chest', 0.26); stick('chest', 'pelvis', 0.44); stick('head', 'pelvis', 0.69);
  stick('chest', 'elbowL', 0.27); stick('elbowL', 'handL', 0.26); stick('chest', 'elbowR', 0.27); stick('elbowR', 'handR', 0.26);
  stick('pelvis', 'kneeL', 0.42); stick('kneeL', 'footL', 0.42); stick('pelvis', 'kneeR', 0.42); stick('kneeR', 'footR', 0.42);
  // soft limits: a foot never folds back into the hip, a hand never into the chest
  stick('footL', 'pelvis', 0.3, true); stick('footR', 'pelvis', 0.3, true); stick('handL', 'chest', 0.2, true); stick('handR', 'chest', 0.2, true);
  stick('head', 'kneeL', 0.45, true); stick('head', 'kneeR', 0.45, true);
  seat(W);
  return W;
}

// the seated pose, in the plank's frame: u along the plank from the pivot, v up from its top face
const SEAT = { pelvis: [0, 0.13], chest: [0.06, 0.57], head: [0.06, 0.83], elbowL: [-0.12, 0.42], handL: [-0.28, 0.52], elbowR: [-0.1, 0.4], handR: [-0.26, 0.48], kneeL: [-0.4, 0.22], footL: [-0.46, -0.2], kneeR: [-0.38, 0.2], footR: [-0.44, -0.22] };
export function plankEnds(P) { const c = Math.cos(P.a), s = Math.sin(P.a); return [P.px - c * P.Ll, P.py - s * P.Ll, P.px + c * P.L, P.py + s * P.L]; }
function seatPose(W) {
  const P = W.plank, c = Math.cos(P.a), s = Math.sin(P.a), u0 = -(P.Ll - 0.16);   // the dummy sits on the very end of the long left arm, legs over the edge
  const out = {};
  for (const [k, [u, v]] of Object.entries(SEAT)) { const uu = u0 + u, vv = v + P.th; out[k] = [P.px + c * uu - s * vv, P.py + s * uu + c * vv]; }
  return out;
}
export function seat(W) {
  const pose = seatPose(W);
  for (const [k, [x, y]] of Object.entries(pose)) { const p = W.dummy[k]; p.x = p.px = x; p.y = p.py = y; }
}
// the ball at a fraction f (0 bottom .. 1 top) of the ramp
export function placeBall(W, f) {
  const R = W.cfg.ramp, b = W.ball;
  const x = R[0] + (R[2] - R[0]) * f, y = R[1] + (R[3] - R[1]) * f;
  const nx = -(R[3] - R[1]), ny = R[2] - R[0], l = Math.hypot(nx, ny);
  const sx = ny > 0 ? nx / l : -nx / l, sy = Math.abs(ny / l);
  b.x = b.px = x + sx * (b.r + 0.02); b.y = b.py = y + sy * (b.r + 0.02);
}
export function release(W) { W.ball.on = true; W.fired = true; W.t = 0; }

function collideSeg(W, p, s, h) {
  const dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy;
  let u = ((p.x - s.ax) * dx + (p.y - s.ay) * dy) / L2; u = Math.max(0, Math.min(1, u));
  const cx = s.ax + dx * u, cy = s.ay + dy * u;
  let nx = p.x - cx, ny = p.y - cy; const d = Math.hypot(nx, ny);
  if (d >= p.r || d < 1e-9) return false;
  nx /= d; ny /= d;
  const vx = (p.x - p.px) / h, vy = (p.y - p.py) / h;
  p.x = cx + nx * p.r; p.y = cy + ny * p.r;
  const vn = vx * nx + vy * ny;
  if (vn < 0) {
    const tx = vx - vn * nx, ty = vy - vn * ny;
    const e = vn < -0.6 ? s.e : 0, keep = 1 - s.fr * (p.kind === 'ball' ? 0.05 : 1) * Math.min(1, 12 * h);
    const nvx = tx * keep - vn * e * nx, nvy = ty * keep - vn * e * ny;
    p.px = p.x - nvx * h; p.py = p.y - nvy * h;
    if (vn < -1.2) W.events.push({ type: 'hit', kind: s.kind, who: p.kind, speed: -vn, x: cx, y: cy });
  }
  return true;
}
function collidePlank(W, p, h) {
  const P = W.plank, [ax, ay, bx, by] = plankEnds(P);
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let u = ((p.x - ax) * dx + (p.y - ay) * dy) / L2; u = Math.max(0, Math.min(1, u));
  const cx = ax + dx * u, cy = ay + dy * u;
  let nx = p.x - cx, ny = p.y - cy; const d = Math.hypot(nx, ny), R = p.r + P.th;
  if (d >= R || d < 1e-9) return;
  nx /= d; ny /= d;
  const vx = (p.x - p.px) / h, vy = (p.y - p.py) / h;
  p.x = cx + nx * R; p.y = cy + ny * R;
  const rx = cx - P.px, ry = cy - P.py;
  const vpx = -P.w * ry, vpy = P.w * rx;   // the plank's own speed at the contact
  const vn = (vx - vpx) * nx + (vy - vpy) * ny;
  if (vn >= 0) return;
  // the plank is driven, not pushed: the first hit of the ball sets how fast it swings (the ball's speed times the
  // lever's gain); after that it moves on its own and things bounce off it
  const e = 0.25;
  const nvx = vx - (1 + e) * vn * nx, nvy = vy - (1 + e) * vn * ny;
  p.px = p.x - nvx * h; p.py = p.y - nvy * h;
  if (p.kind === 'ball' && !W.kicked && cx > P.px) { W.kicked = true; W.impact = -vn; P.w = -W.cfg.seesaw.gain * -vn / P.Ll; }
  if (-vn > 1.2) W.events.push({ type: 'hit', kind: 'plank', who: p.kind, speed: -vn, x: cx, y: cy });
}

export function step(W, secs) {
  const h = W.h, n = Math.max(1, Math.round(secs / h)), cfg = W.cfg, P = W.plank;
  for (let k = 0; k < n; k++) {
    W.t += h;
    // the plank turns; while the dummy sits on it, the dummy turns with it and adds to its weight
    const wBefore = P.w;
    let stopped = false;
    P.a += P.w * h;
    if (P.a > P.hi) { P.a = P.hi; if (P.w > 0) P.w = 0; }
    if (P.a < P.lo) { P.a = P.lo; if (P.w < 0) { W.events.push({ type: 'stop', speed: -P.w }); stopped = true; P.w = 0; } }
    if (W.held) {
      // a held dummy rides the plank; it lets go when the plank slams into its stop, flung at the plank's last speed
      const pose = seatPose(W);
      const going = wBefore;
      for (const [key, [x, y]] of Object.entries(pose)) { const p = W.dummy[key]; p.x = x; p.y = y; const rx = x - P.px, ry = y - P.py; p.px = x + going * ry * h; p.py = y - going * rx * h; }
      if (stopped && wBefore < -0.5) {
        W.held = false; W.launched = true; W.launchT = W.t; W.launchW = wBefore;
        // thrown as one: every part leaves with the seat's speed, the flop comes after
        const pe = W.dummy.pelvis, rx = pe.x - P.px, ry = pe.y - P.py, vx = -wBefore * ry, vy = wBefore * rx;
        for (const p of Object.values(W.dummy)) { p.px = p.x - vx * h; p.py = p.y - vy * h; }
      }
    }
    // move every free particle
    for (const p of W.parts) {
      if (p.kind === 'ball' && !p.on) continue;
      if (p.kind === 'dummy' && W.held) continue;
      let ax = 0, ay = -G;
      // the fan: a column of air that pushes whatever is in it
      if (cfg.fan && p.kind === 'dummy') { const f = cfg.fan; if (p.x > f.x0 && p.x < f.x1 && p.y > f.y0 && p.y < f.y1) { ax += f.fx; ay += f.fy; } }
      const damp = p.foam ? 0.9 : 0.9995;
      const vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp;
      p.px = p.x; p.py = p.y; p.x += vx + ax * h * h; p.y += vy + ay * h * h;
    }
    // sticks, a few passes
    if (!W.held) for (let it = 0; it < 6; it++) for (const s of W.sticks) {
      const a = s.a, b = s.b; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
      if (s.min && d >= s.len) continue;
      const diff = (d - s.len) / d / (a.im + b.im);
      a.x += dx * diff * a.im; a.y += dy * diff * a.im; b.x -= dx * diff * b.im; b.y -= dy * diff * b.im;
    }
    // collisions
    const pit = cfg.pit;
    for (const p of W.parts) {
      if (p.kind === 'ball' && !p.on) continue;
      if (p.kind === 'dummy' && W.held) continue;
      for (const s of W.segs) if (!s.only || s.only === p.kind) collideSeg(W, p, s, h);
      if (p.kind === 'ball' || (!W.held && W.t - W.launchT > 0.2)) {
        collidePlank(W, p, h);
      }
      // the foam pit: soft cubes that swallow speed
      const inFoam = pit && p.x > pit.x0 && p.x < pit.x1 && p.y < pit.top + 0.05;
      if (inFoam && !p.foam && p.kind === 'dummy') W.events.push({ type: 'foam', x: p.x, y: p.y, speed: Math.hypot(p.x - p.px, p.y - p.py) / h });
      p.foam = inFoam;
      if (pit && inFoam && p.y < pit.floor + p.r) { p.y = pit.floor + p.r; if (p.py < p.y) p.py = p.y; }
    }
  }
}

// how the run is going: 'flying', 'in' (resting in the pit), 'missed' (resting elsewhere, or gone)
export function verdict(W) {
  if (!W.launched) return W.fired && W.t > 6 ? 'stalled' : 'waiting';
  const D = W.dummy, h = W.h, pit = W.cfg.pit;
  let fast = 0; for (const p of Object.values(D)) fast = Math.max(fast, Math.hypot(p.x - p.px, p.y - p.py) / h);
  const pe = D.pelvis;
  if (pe.y < -3 || pe.x < -40 || pe.x > 60) return 'missed';
  const inPit = pe.x > pit.x0 && pe.x < pit.x1 && pe.y < pit.top + 0.3;
  W.rest = fast < 0.6 ? (W.rest || 0) + 1 : 0;
  if (inPit && W.rest > 40) return 'in';
  if (W.rest > 120 || W.t - W.launchT > 9) return inPit ? 'in' : 'missed';
  return 'flying';
}
