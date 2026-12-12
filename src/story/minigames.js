import { sound } from '../engine/sound.js';

// Small-beginning minigames. Each one is a little physics toy played on a 2D canvas over the paused room:
//   board  wire the electric board: drag three live, swinging wires (verlet ropes) to their own terminals
//   drip   catch the first drops off the cold pipe with a mug (spring physics, drops bounce off the rim), then tighten the joint
//   valve  spin the steam valve to bleed pressure: keep a sprung needle in the green until the machine settles
// runMinigame(kind) resolves { won } when the game ends; Esc gives up.
const W = 760, H = 480;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// ------------------------------------------------------------------ sparks, shared by every game
function makeSparks() {
  const list = [];
  return {
    burst(x, y, n = 14, speed = 260, color = '255,210,120') {
      for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.3, 1) * speed; list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3, life: rand(0.25, 0.6), age: 0, color }); }
    },
    update(dt) {
      for (const p of list) { p.age += dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].age > list[i].life) list.splice(i, 1);
    },
    draw(g) {
      for (const p of list) {
        const k = 1 - p.age / p.life;
        g.strokeStyle = `rgba(${p.color},${k})`; g.lineWidth = 2;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02); g.stroke();
      }
    },
  };
}

function panelBg(g, top = '#1d2026', bottom = '#121418') {
  const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, top); grd.addColorStop(1, bottom);
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
}
function screw(g, x, y) {
  g.fillStyle = '#5a5f68'; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill();
  g.strokeStyle = '#2b2e33'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 4, y - 1); g.lineTo(x + 4, y + 1); g.stroke();
}

// ------------------------------------------------------------------ 1. the electric board
function boardGame() {
  const COLORS = [['Red', '#e0483a'], ['Yellow', '#e8c547'], ['Blue', '#4a8fe0']];
  const L = 38, FLOOR = H - 26;
  const termY = [140, 250, 360].sort(() => Math.random() - 0.5);
  const wires = COLORS.map(([name, color], i) => {
    // different lengths, so the loose ends lie apart on the floor of the box
    const ax = 140 + i * 60, ay = 58, n = 16 + i;
    const pts = Array.from({ length: n }, (_, k) => ({ x: ax + k * 14, y: Math.min(FLOOR, ay + k * L), px: ax + k * 14, py: Math.min(FLOOR, ay + k * L) }));
    return { name, color, ax, ay, pts, n, term: { x: 610, y: termY[i] }, done: false, buzz: rand(0, 1) };
  });
  const sparks = makeSparks();
  let held = null, shake = 0, penalty = 0, hover = null;
  const g0 = 1400;

  function stepRope(w, dt) {
    const N = w.n;
    for (let k = 1; k < N; k++) {
      const p = w.pts[k], vx = (p.x - p.px) * 0.985, vy = (p.y - p.py) * 0.985;
      p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + g0 * dt * dt;
    }
    const end = w.pts[N - 1];
    for (let it = 0; it < 14; it++) {
      w.pts[0].x = w.ax; w.pts[0].y = w.ay;
      if (w.done) { end.x = w.term.x; end.y = w.term.y; } else if (held === w) { end.x = game.pointer.x; end.y = game.pointer.y; }
      for (let k = 0; k < N - 1; k++) {
        const a = w.pts[k], b = w.pts[k + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, diff = (d - L) / d;
        const wa = k === 0 ? 0 : 0.5, wb = (k + 1 === N - 1 && (held === w || w.done)) ? 0 : 0.5;
        const s = wa + wb || 1;
        a.x += dx * diff * (wa / s); a.y += dy * diff * (wa / s); b.x -= dx * diff * (wb / s); b.y -= dy * diff * (wb / s);
      }
      for (const p of w.pts) { if (p.y > FLOOR) { p.y = FLOOR; p.px += (p.x - p.px) * 0.3; } p.x = clamp(p.x, 10, W - 10); }
    }
  }

  const game = {
    title: 'Wire the electric board',
    how: 'The surge starts here. Drag each live wire to the terminal of its own colour. The wrong one shocks you.',
    limit: 30, pointer: { x: 0, y: 0 },
    get done() { return wires.every((w) => w.done) ? 'won' : null; },
    progress() { return wires.filter((w) => w.done).length / wires.length; },
    status() { return `${wires.filter((w) => w.done).length} of 3 wires`; },
    penalty() { const p = penalty; penalty = 0; return p; },
    down(x, y) {
      let best = null, bd = 40;
      for (const w of wires) if (!w.done) { const e = w.pts[w.n - 1], d = Math.hypot(e.x - x, e.y - y); if (d < bd) { bd = d; best = w; } }
      held = best;
    },
    up() {
      if (!held) return;
      const w = held, e = w.pts[w.n - 1]; held = null;
      e.x = game.pointer.x; e.y = game.pointer.y;   // the plug is where you let go, even on a quick flick
      for (const o of wires) {
        if (Math.hypot(o.term.x - e.x, o.term.y - e.y) > 34) continue;
        if (o === w && !o.done) { w.done = true; sparks.burst(o.term.x, o.term.y, 10, 160, '160,220,255'); sound.play('cut'); }
        else { sparks.burst(e.x, e.y, 30, 380); shake = 0.35; penalty += 2; sound.play('spark'); game.flash = `Zap! The ${w.name.toLowerCase()} wire goes to the ${w.name.toLowerCase()} terminal.`; }
        return;
      }
    },
    update(dt) {
      hover = null;
      for (const w of wires) {
        stepRope(w, dt);
        const e = w.pts[w.n - 1];
        if (!w.done && held !== w && Math.hypot(e.x - game.pointer.x, e.y - game.pointer.y) < 40) hover = w;
        w.buzz -= dt;
        if (!w.done && w.buzz <= 0) { w.buzz = rand(0.25, 0.9); sparks.burst(e.x, e.y, 5, 150); }
      }
      sparks.update(dt); shake = Math.max(0, shake - dt);
    },
    draw(g, reduced) {
      g.save();
      if (shake > 0 && !reduced) g.translate(rand(-6, 6) * shake * 3, rand(-6, 6) * shake * 3);
      panelBg(g, '#2a2e35', '#16181c');
      // the board: hatch, labels, terminals
      g.fillStyle = '#20242a'; g.fillRect(40, 30, W - 80, H - 60);
      g.strokeStyle = '#3a3f48'; g.lineWidth = 2; g.strokeRect(40, 30, W - 80, H - 60);
      for (const [x, y] of [[52, 42], [W - 52, 42], [52, H - 42], [W - 52, H - 42]]) screw(g, x, y);
      g.fillStyle = '#e8c547'; g.font = '600 13px system-ui, sans-serif'; g.fillText('DANGER  230 V', W - 190, 60);
      g.fillStyle = '#9aa1ab'; g.fillText('BREAKER 4 · KITCHEN', 300, 60);
      for (const w of wires) {
        const t = w.term;
        g.fillStyle = '#0d0f12'; g.beginPath(); g.arc(t.x, t.y, 24, 0, TAU); g.fill();
        g.strokeStyle = w.color; g.lineWidth = 4; g.beginPath(); g.arc(t.x, t.y, 24, 0, TAU); g.stroke();
        g.fillStyle = w.done ? w.color : '#3a3f48'; g.beginPath(); g.arc(t.x, t.y, 9, 0, TAU); g.fill();
        g.fillStyle = '#ece7dd'; g.fillText(w.name.toUpperCase(), t.x + 34, t.y + 5);
        // the harness the wires come out of
        g.fillStyle = '#3a3f48'; g.fillRect(w.ax - 14, w.ay - 16, 28, 18);
      }
      // the wires
      for (const w of wires) {
        g.strokeStyle = '#0b0c0e'; g.lineWidth = 10; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); w.pts.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
        g.strokeStyle = w.color; g.lineWidth = 7;
        g.beginPath(); w.pts.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
      }
      for (const w of wires) {   // the plugs, over every wire, so each loose end is easy to grab
        const e = w.pts[w.n - 1];
        g.fillStyle = w.color; g.beginPath(); g.arc(e.x, e.y, 11, 0, TAU); g.fill();
        g.fillStyle = '#c9ccd1'; g.beginPath(); g.arc(e.x, e.y, 5, 0, TAU); g.fill();
        if (hover === w || held === w) { g.strokeStyle = 'rgba(236,231,221,0.9)'; g.lineWidth = 2; g.beginPath(); g.arc(e.x, e.y, 18, 0, TAU); g.stroke(); }
      }
      sparks.draw(g);
      g.restore();
    },
    cursor() { return held ? 'grabbing' : hover ? 'grab' : 'default'; },
  };
  return game;
}

// ------------------------------------------------------------------ 2. the drip
function dripGame() {
  const PIPE_Y = 74, RIM = H - 140, FLOOR = H - 40, NEED = 6, MISSES = 3;
  const joints = [220, 380, 540];
  const STRIP = { x0: 300, x1: 470 };
  const sparks = makeSparks();
  const drops = [], splashes = [];
  const mug = { x: W / 2, vx: 0, fill: 0 };
  let caught = 0, missed = 0, spawn = 0.6, stage = 1, turned = 0, lastA = null, grabbing = false, wob = 0;
  const NUT = { x: W / 2, y: 250, r: 58 };

  function splash(x, y, n = 8) { for (let i = 0; i < n; i++) splashes.push({ x, y, vx: rand(-120, 120), vy: rand(-240, -80), age: 0, life: rand(0.3, 0.5) }); }

  const game = {
    title: 'Catch the first drop',
    how: 'This is where it all starts: one cold drop. Move the mug with the mouse and catch 6 drops before they reach the power strip.',
    limit: 40, pointer: { x: W / 2, y: H / 2 },
    get done() { if (missed >= MISSES) return 'lost'; return stage === 3 ? 'won' : null; },
    progress() { return stage === 1 ? (caught / NEED) * 0.6 : 0.6 + 0.4 * Math.min(1, turned / (2 * TAU)); },
    status() { return stage === 1 ? `${caught} of ${NEED} caught · ${MISSES - missed} misses left` : 'Tighten the joint: drag round the nut, clockwise'; },
    loseText: 'A drop hit the power strip. The spark got away.',
    penalty() { return 0; },
    down(x, y) { if (stage === 2 && Math.hypot(x - NUT.x, y - NUT.y) < NUT.r * 2.2) { grabbing = true; lastA = Math.atan2(y - NUT.y, x - NUT.x); } },
    up() { grabbing = false; lastA = null; },
    update(dt) {
      sparks.update(dt);
      for (const s of splashes) { s.age += dt; s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
      for (let i = splashes.length - 1; i >= 0; i--) if (splashes[i].age > splashes[i].life) splashes.splice(i, 1);
      if (stage === 2) {
        if (grabbing) {
          const a = Math.atan2(game.pointer.y - NUT.y, game.pointer.x - NUT.x);
          if (lastA !== null) { let d = a - lastA; d = Math.atan2(Math.sin(d), Math.cos(d)); if (d > 0) turned += d; else turned += d * 0.25; }
          lastA = a; turned = Math.max(0, turned);
        }
        if (turned >= 2 * TAU) { stage = 3; sound.play('saved'); }
        return;
      }
      // the mug: a spring pulls it toward the pointer, so it lags and sways
      const k = 260, c = 22;
      mug.vx += ((clamp(game.pointer.x, 60, W - 60) - mug.x) * k - mug.vx * c) * dt; mug.x += mug.vx * dt;
      wob += dt;
      spawn -= dt;
      const live = drops.filter((d) => !d.gone).length;
      if (spawn <= 0 && live < 2) {
        spawn = Math.max(0.55, 1.15 - caught * 0.1);
        drops.push({ x: joints[Math.floor(Math.random() * joints.length)], y: PIPE_Y + 10, vx: 0, vy: 0, r: 2, grow: rand(0.45, 0.85), gone: false, bounced: false });
      }
      for (const d of drops) {
        if (d.gone) continue;
        if (d.grow > 0) { d.grow -= dt; d.r = Math.min(9, d.r + dt * 12); if (d.grow <= 0) { d.vx = rand(-40, 40); sound.play('drop'); } continue; }
        const py = d.y;
        d.vy += 1100 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
        if (py < RIM && d.y >= RIM && d.vy > 0) {
          const dx = d.x - mug.x;
          if (Math.abs(dx) < 34) { d.gone = true; caught += 1; mug.fill = Math.min(1, mug.fill + 1 / NEED); splash(d.x, RIM, 5); sound.play('drop'); }
          else if (Math.abs(dx) < 48 && !d.bounced) { d.bounced = true; d.y = RIM; d.vy = -d.vy * 0.45; d.vx = Math.sign(dx) * 170 + mug.vx * 0.3; sound.play('drop'); }
        }
        if (d.y >= FLOOR) {
          d.gone = true; missed += 1;
          if (d.x > STRIP.x0 && d.x < STRIP.x1) { sparks.burst(d.x, FLOOR - 6, 24, 320); sound.play('spark'); } else { splash(d.x, FLOOR, 10); sound.play('drop'); }
        }
      }
      if (caught >= NEED) { stage = 2; drops.length = 0; sound.play('cut'); }
    },
    draw(g) {
      panelBg(g, '#1a2230', '#0f1218');
      // tiled wall
      g.strokeStyle = 'rgba(255,255,255,0.04)'; g.lineWidth = 1;
      for (let x = 0; x < W; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let y = 0; y < H; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      // the cold pipe, sweating
      g.fillStyle = '#8b98a8'; g.fillRect(0, PIPE_Y - 16, W, 32);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, PIPE_Y - 12, W, 5);
      for (const x of joints) { g.fillStyle = '#6c7887'; g.fillRect(x - 18, PIPE_Y - 22, 36, 44); }
      // counter, floor and the power strip
      g.fillStyle = '#2a2a2e'; g.fillRect(0, FLOOR, W, H - FLOOR);
      g.fillStyle = '#e7e3da'; g.fillRect(STRIP.x0, FLOOR - 12, STRIP.x1 - STRIP.x0, 14);
      for (let x = STRIP.x0 + 18; x < STRIP.x1 - 10; x += 34) { g.fillStyle = '#3a3a3a'; g.fillRect(x, FLOOR - 9, 10, 7); }
      g.fillStyle = '#d8392b'; g.beginPath(); g.arc(STRIP.x1 - 10, FLOOR - 5, 3, 0, TAU); g.fill();
      if (stage === 1) {
        for (const d of drops) {
          if (d.gone) continue;
          g.fillStyle = 'rgba(190,225,255,0.9)';
          g.beginPath(); g.ellipse(d.x, d.y, d.r * 0.8, d.r * (d.grow > 0 ? 1 : 1.25), 0, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(d.x - d.r * 0.25, d.y - d.r * 0.3, d.r * 0.25, 0, TAU); g.fill();
        }
        // the mug, leaning with its speed
        g.save(); g.translate(mug.x, RIM); g.rotate(clamp(mug.vx * 0.0006, -0.18, 0.18));
        g.fillStyle = '#ece7dd'; g.fillRect(-40, 0, 80, 92);
        g.fillStyle = 'rgba(120,180,230,0.8)'; g.fillRect(-36, 88 - 84 * mug.fill, 72, 84 * mug.fill);
        g.strokeStyle = '#ece7dd'; g.lineWidth = 9; g.beginPath(); g.arc(46, 44, 18, -Math.PI / 2, Math.PI / 2); g.stroke();
        g.fillStyle = '#d8392b'; g.fillRect(-40, 30, 80, 8);
        g.restore();
      } else {
        // tighten the joint
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, W, H);
        g.save(); g.translate(NUT.x, NUT.y); g.rotate(turned);
        g.fillStyle = '#9aa6b5'; g.beginPath();
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.lineTo(Math.cos(a) * NUT.r, Math.sin(a) * NUT.r); }
        g.closePath(); g.fill();
        g.fillStyle = '#4c5562'; g.beginPath(); g.arc(0, 0, NUT.r * 0.45, 0, TAU); g.fill();
        g.fillStyle = '#c6ced8'; g.fillRect(NUT.r * 0.6, -14, NUT.r * 1.8, 28);
        g.restore();
        g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 8; g.beginPath(); g.arc(NUT.x, NUT.y, NUT.r * 2.4, 0, TAU); g.stroke();
        g.strokeStyle = '#8fd18b'; g.beginPath(); g.arc(NUT.x, NUT.y, NUT.r * 2.4, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, turned / (2 * TAU))); g.stroke();
        g.fillStyle = '#ece7dd'; g.font = '600 16px system-ui, sans-serif'; g.textAlign = 'center';
        g.fillText('Hold the mouse and drag round the nut, clockwise. Two turns.', W / 2, H - 70); g.textAlign = 'left';
      }
      g.fillStyle = 'rgba(190,225,255,0.9)';
      for (const s of splashes) { g.beginPath(); g.arc(s.x, s.y, 2.2, 0, TAU); g.fill(); }
      sparks.draw(g);
    },
    cursor() { return stage === 2 ? (grabbing ? 'grabbing' : 'grab') : 'none'; },
  };
  return game;
}

// ------------------------------------------------------------------ 3. the steam valve
function valveGame() {
  const GAUGE = { x: 230, y: 260, r: 140 }, WHEEL = { x: 550, y: 260, r: 112 };
  const A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;     // the dial runs from bottom left, over the top, to bottom right
  const GREEN = [0.35, 0.6], NEED = 5;
  const sparks = makeSparks();
  let p = 0.3, needle = 0.3, nv = 0, wheel = 0, w = 0, held = false, lastA = null, green = 0, surge = 2, kick = 0, puff = [];
  const game = {
    title: 'Bleed the steam valve',
    how: 'Pressure builds behind the lever. Spin the wheel to let steam out and keep the needle in the green for 5 seconds.',
    limit: 30, pointer: { x: 0, y: 0 },
    get done() { if (needle >= 1) return 'lost'; return green >= NEED ? 'won' : null; },
    loseText: 'The needle hit the top. The lever banged open.',
    progress() { return green / NEED; },
    status() { return `In the green ${green.toFixed(1)} of ${NEED} s`; },
    penalty() { return 0; },
    down(x, y) { if (Math.hypot(x - WHEEL.x, y - WHEEL.y) < WHEEL.r * 1.3) { held = true; lastA = Math.atan2(y - WHEEL.y, x - WHEEL.x); } },
    up() { held = false; lastA = null; },
    update(dt) {
      // the wheel: dragged, it follows the pointer; let go, it spins on and slows
      if (held) {
        const a = Math.atan2(game.pointer.y - WHEEL.y, game.pointer.x - WHEEL.x);
        let d = a - lastA; d = Math.atan2(Math.sin(d), Math.cos(d)); lastA = a;
        wheel += d; w = w * 0.6 + (d / Math.max(dt, 1e-3)) * 0.4;
      } else { w *= Math.exp(-1.6 * dt); wheel += w * dt; }
      // pressure: a steady climb, sudden surges, and whatever the valve lets out
      surge -= dt;
      if (surge <= 0) { surge = rand(1.8, 3.2); kick = rand(0.14, 0.22); sound.play('steam'); }
      const k = Math.min(kick, dt * 0.5); kick -= k;
      p += 0.08 * dt + k - Math.min(Math.abs(w), 14) * 0.04 * dt;
      p = clamp(p, 0, 1.2);
      // the needle is sprung, so it overshoots and settles
      nv += ((p - needle) * 90 - nv * 10) * dt; needle += nv * dt;
      if (needle < 0) { needle = 0; nv = 0; }
      if (needle >= GREEN[0] && needle <= GREEN[1]) green += dt;
      if (Math.abs(w) > 2) puff.push({ x: WHEEL.x + rand(-20, 20), y: WHEEL.y - WHEEL.r - 10, vy: -rand(60, 120), age: 0, life: 0.9 });
      if (needle > 0.8 && Math.random() < 0.4) sparks.burst(GAUGE.x, GAUGE.y - GAUGE.r, 2, 120, '230,235,245');
      for (const s of puff) { s.age += dt; s.y += s.vy * dt; s.x += rand(-20, 20) * dt; }
      puff = puff.filter((s) => s.age < s.life);
      sparks.update(dt);
    },
    draw(g) {
      panelBg(g, '#2b2520', '#151210');
      // the machine's steel front
      g.fillStyle = '#3b3f45'; g.fillRect(40, 60, W - 80, H - 100);
      g.strokeStyle = '#555b63'; g.lineWidth = 2; g.strokeRect(40, 60, W - 80, H - 100);
      // the gauge
      g.fillStyle = '#ece7dd'; g.beginPath(); g.arc(GAUGE.x, GAUGE.y, GAUGE.r, 0, TAU); g.fill();
      g.lineWidth = 16;
      const arc = (a, b, c) => { g.strokeStyle = c; g.beginPath(); g.arc(GAUGE.x, GAUGE.y, GAUGE.r - 22, A0 + SWEEP * a, A0 + SWEEP * b); g.stroke(); };
      arc(0, GREEN[0], '#c9c4b9'); arc(GREEN[0], GREEN[1], '#4caf50'); arc(GREEN[1], 0.85, '#e0a83a'); arc(0.85, 1, '#d8392b');
      g.fillStyle = '#14151a'; g.font = '700 14px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('STEAM', GAUGE.x, GAUGE.y + 52); g.textAlign = 'left';
      const na = A0 + SWEEP * clamp(needle, 0, 1.02);
      g.strokeStyle = '#d8392b'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(GAUGE.x, GAUGE.y); g.lineTo(GAUGE.x + Math.cos(na) * (GAUGE.r - 30), GAUGE.y + Math.sin(na) * (GAUGE.r - 30)); g.stroke();
      g.fillStyle = '#14151a'; g.beginPath(); g.arc(GAUGE.x, GAUGE.y, 10, 0, TAU); g.fill();
      // the wheel
      g.save(); g.translate(WHEEL.x, WHEEL.y); g.rotate(wheel);
      g.strokeStyle = '#c23b2f'; g.lineWidth = 18; g.beginPath(); g.arc(0, 0, WHEEL.r, 0, TAU); g.stroke();
      g.lineWidth = 10; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r); g.stroke(); }
      g.fillStyle = '#8c2a21'; g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill();
      g.restore();
      for (const s of puff) { g.fillStyle = `rgba(230,232,238,${0.35 * (1 - s.age / s.life)})`; g.beginPath(); g.arc(s.x, s.y, 10 + s.age * 30, 0, TAU); g.fill(); }
      sparks.draw(g);
      g.fillStyle = '#ece7dd'; g.font = '600 15px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText(held ? 'Spin it!' : 'Grab the wheel and spin', WHEEL.x, H - 52); g.textAlign = 'left';
    },
    cursor() { return held ? 'grabbing' : Math.hypot(game.pointer.x - WHEEL.x, game.pointer.y - WHEEL.y) < WHEEL.r * 1.3 ? 'grab' : 'default'; },
  };
  return game;
}

const GAMES = { board: boardGame, drip: dripGame, valve: valveGame };

// ------------------------------------------------------------------ the overlay that runs a game
let open = false;
export const minigameOpen = () => open;

export function runMinigame(kind, { reward = 20, reduced = false } = {}) {
  const game = GAMES[kind]();
  open = true;
  const root = document.createElement('div');
  root.id = 'mini';
  root.innerHTML = `
    <div class="panel" role="dialog" aria-label="${game.title}">
      <header><span class="kicker">Small beginning</span><h2></h2><p class="how"></p></header>
      <div class="screen"><canvas width="${W}" height="${H}"></canvas><p class="flash" aria-live="assertive"></p><div class="end" hidden><p class="big"></p><p class="small"></p></div></div>
      <footer><div class="bar"><i></i></div><span class="status"></span><span class="time"></span><span class="reward"><i class="coin"></i>+${reward}</span><span class="quit"><kbd>Esc</kbd> Leave</span></footer>
    </div>`;
  root.querySelector('h2').textContent = game.title;
  root.querySelector('.how').textContent = game.how;
  document.body.appendChild(root);
  const canvas = root.querySelector('canvas'), g = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr; g.scale(dpr, dpr);
  const bar = root.querySelector('.bar i'), status = root.querySelector('.status'), time = root.querySelector('.time'), flash = root.querySelector('.flash');
  const endBox = root.querySelector('.end');

  const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  const move = (e) => { const p = toLocal(e); game.pointer.x = p.x; game.pointer.y = p.y; };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerdown', (e) => { move(e); canvas.setPointerCapture(e.pointerId); game.down(game.pointer.x, game.pointer.y); });
  canvas.addEventListener('pointerup', (e) => { move(e); game.up(); });

  return new Promise((resolve) => {
    let left = game.limit, last = performance.now(), ended = null, endT = 0, flashT = 0, raf = 0;
    const onKey = (e) => {
      if (e.key === 'f' || e.key === 'F') return;   // full screen still works
      e.stopImmediatePropagation(); e.preventDefault();
      if (e.key === 'Escape' && !ended) finish('quit');
    };
    window.addEventListener('keydown', onKey, true);
    function finish(how) {
      ended = how; endT = 0;
      endBox.hidden = false;
      endBox.querySelector('.big').textContent = how === 'won' ? 'Fixed.' : how === 'quit' ? 'Left it for now.' : 'It got away.';
      endBox.querySelector('.small').textContent = how === 'won' ? `+${reward} coins. One small beginning stopped.` : how === 'quit' ? 'Come back to it before the clock runs out.' : (game.loseText || 'Out of time.') + ' Try again.';
      endBox.dataset.how = how;
      sound.play(how === 'won' ? 'saved' : 'early');
    }
    function close() {
      cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey, true);
      root.classList.add('out'); setTimeout(() => root.remove(), 220);
      open = false; resolve({ won: ended === 'won', how: ended });
    }
    function frame(now) {
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
      if (!ended) {
        game.update(dt);
        left -= dt + game.penalty();
        if (game.flash) { flash.textContent = game.flash; game.flash = null; flashT = 1.6; }
        const d = game.done;
        if (d) finish(d); else if (left <= 0) { left = 0; finish('lost'); }
      } else { endT += dt; if (endT > (ended === 'quit' ? 0.5 : 1.6)) { close(); return; } }
      flashT -= dt; if (flashT <= 0) flash.textContent = '';
      g.clearRect(0, 0, W, H); game.draw(g, reduced);
      canvas.style.cursor = ended ? 'default' : game.cursor();
      bar.style.transform = `scaleX(${clamp(game.progress(), 0, 1)})`;
      status.textContent = game.status();
      time.textContent = `${Math.max(0, left).toFixed(1)} s`;
      time.classList.toggle('low', left < 6);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  });
}
