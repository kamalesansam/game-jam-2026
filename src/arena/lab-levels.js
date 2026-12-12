// The ragdoll lab's tests. Lengths in metres, x along the bench, y up. segs: [ax, ay, bx, by, bounce, friction, kind].
// Each test: a steel ball on a ramp (the player picks how high it starts), a chute that turns it straight down onto the
// short arm of a seesaw, and the dummy sitting on the long arm.

// a chute: the straight ramp, then a bend (quadratic curve) that ends pointing down. Floor and roof, a ball's width apart.
function chute(A, B, K, C, gap = 0.46) {
  const pts = [A, B];
  for (let i = 1; i <= 10; i++) { const t = i / 10, u = 1 - t; pts.push([u * u * B[0] + 2 * u * t * K[0] + t * t * C[0], u * u * B[1] + 2 * u * t * K[1] + t * t * C[1]]); }
  const floor = [], roof = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    floor.push([ax, ay, bx, by, 0.05, 0.05, 'ramp', 'ball']);
  }
  // the roof: the floor line moved out along its normal (up and to the right of the ball's path)
  const off = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); const nx = -dy / l, ny = dx / l, sg = ny > 0 || (Math.abs(ny) < 0.2 && nx * dx < 0) ? 1 : -1; return [pts[i][0] + nx * gap * sg, pts[i][1] + ny * gap * sg]; };
  for (let i = 2; i < pts.length - 1; i++) { const a = off(i), b = off(i + 1); roof.push([a[0], a[1], b[0], b[1], 0.05, 0.05, 'ramp', 'ball']); }
  return { pts, segs: [...floor, ...roof], ramp: [B[0], B[1], A[0], A[1]] };
}
const floor = [-14, 0, 40, 0, 0.15, 0.9, 'floor'];
// the foam pit: a low box; its walls are hard, its inside is soft (rag.js slows anything in it)
const pitBox = (x0, x1, top = 0.6) => [[x0, 0, x0, top, 0.2, 0.6, 'pit'], [x0 - 0.12, top, x0, top, 0.2, 0.6, 'pit'], [x1, 0, x1, top, 0.2, 0.6, 'pit'], [x1, top, x1 + 0.12, top, 0.2, 0.6, 'pit']];
const stand = (x, y) => [[x - 0.35, 0, x, y - 0.06, 0.1, 0.5, 'steel'], [x, y - 0.06, x + 0.35, 0, 0.1, 0.5, 'steel']];

const c1 = chute([7.2, 4.4], [3.6, 2.2], [1.3, 1.7], [1.25, 1.35]);
export const LEVELS = [
  {
    name: 'Test 1', title: 'One ball, one plank',
    say: 'Drag the steel ball up or down the ramp. Higher means faster, and faster means the plank throws harder.',
    chute: c1.pts, ramp: c1.ramp,
    seesaw: { pivot: [0, 0.6], left: 2.5, right: 1.2, start: 0.22, lo: -0.65, hi: 0.22, gain: 2.0 }, hint: 0.62,
    pit: { x0: 5.6, x1: 7.6, top: 0.6, floor: 0.12 },
    segs: [floor, ...stand(0, 0.6), ...c1.segs, ...pitBox(5.6, 7.6)],
  },
  {
    name: 'Test 2', title: 'Over the screen',
    say: 'A screen stands in the way. Too gentle and the dummy hits it; too hard and it sails past the foam.',
    chute: c1.pts, ramp: c1.ramp,
    seesaw: { pivot: [0, 0.6], left: 2.5, right: 1.2, start: 0.22, lo: -0.65, hi: 0.22, gain: 2.3 }, hint: 0.75,
    pit: { x0: 8.4, x1: 10.2, top: 0.6, floor: 0.12 },
    screen: [4.4, 2.1],
    segs: [floor, ...stand(0, 0.6), ...c1.segs, ...pitBox(8.4, 10.2), [4.4, 0, 4.4, 2.1, 0.3, 0.5, 'screen'], [4.4, 2.1, 4.52, 2.1, 0.3, 0.5, 'screen'], [4.52, 2.1, 4.52, 0, 0.3, 0.5, 'screen']],
  },
  {
    name: 'Test 3', title: 'Ride the fan',
    say: 'The plank alone cannot reach the far foam. The fan can carry the dummy, if it arrives at the right height.',
    chute: c1.pts, ramp: c1.ramp,
    seesaw: { pivot: [0, 0.6], left: 2.5, right: 1.2, start: 0.22, lo: -0.65, hi: 0.22, gain: 1.9 }, hint: 0.95,
    pit: { x0: 10.2, x1: 11.9, top: 0.6, floor: 0.12 },
    fan: { x0: 4.2, x1: 7.2, y0: 1.2, y1: 7, fx: 5, fy: 12, at: [5.7, 0] },
    segs: [floor, ...stand(0, 0.6), ...c1.segs, ...pitBox(10.2, 11.9)],
  },
];
