// Thumbnails for the game picker, drawn in code (no image files): each one shows the small thing and the big thing.
// draw(ctx, w, h, t): t is time in seconds, so a hovered tile can move.
const RED = '#c8231b', SILVER = '#c9ccd3', INK = '#0b0b0d';

function sky(g, w, h, glow = RED) {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#121318'); gr.addColorStop(1, '#050506');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = g.createRadialGradient(w * 0.7, h * 0.35, 0, w * 0.7, h * 0.35, w * 0.6);
  r.addColorStop(0, glow + '55'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  // a far skyline
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let x = 0; x < w; x += 18 + rnd() * 30) {
    const bh = h * (0.2 + rnd() * 0.35), bw = 16 + rnd() * 30;
    g.fillStyle = '#0d0e12'; g.fillRect(x, h * 0.78 - bh, bw, bh);
    for (let y = h * 0.78 - bh + 6; y < h * 0.76; y += 9) for (let xx = x + 4; xx < x + bw - 4; xx += 7) if (rnd() < 0.18) { g.fillStyle = rnd() < 0.7 ? '#ffd9a055' : '#cfe0ff44'; g.fillRect(xx, y, 3, 4); }
  }
  g.fillStyle = '#16171b'; g.fillRect(0, h * 0.78, w, h * 0.22);
}

export const THUMBS = {
  domino(g, w, h, t) {
    sky(g, w, h);
    const base = h * 0.8;
    let x = w * 0.08, hh = h * 0.05;
    const fall = (t * 0.6) % 1.4;
    for (let i = 0; i < 8; i++) {
      const tilt = Math.max(0, Math.min(1.35, (fall * 9 - i) * 0.9));
      g.save(); g.translate(x + hh / 6, base); g.rotate(tilt);
      g.fillStyle = INK; g.fillRect(-hh / 6, -hh, hh / 3, hh);
      g.strokeStyle = RED; g.lineWidth = Math.max(1, hh / 40); g.strokeRect(-hh / 6, -hh, hh / 3, hh);
      g.fillStyle = SILVER; g.fillRect(-hh / 12, -hh / 2, hh / 6, Math.max(1, hh / 60));
      g.restore();
      x += hh * 0.55 + hh / 3; hh *= 1.42;
    }
    // the billboard
    g.save(); g.translate(w * 0.86, base); g.rotate(Math.max(0, Math.min(1.5, (fall * 9 - 8) * 0.6)));
    g.fillStyle = '#1a0506'; g.fillRect(-4, -h * 0.62, 8, h * 0.62); g.fillStyle = '#3a0809'; g.fillRect(-46, -h * 0.66, 70, 34);
    g.strokeStyle = RED; g.lineWidth = 2; g.strokeRect(-46, -h * 0.66, 70, 34); g.restore();
  },
  flood(g, w, h, t) {
    sky(g, w, h, '#2f6ea8');
    g.fillStyle = '#2a1414'; g.fillRect(0, 0, w, h * 0.78);
    for (let y = 0; y < h * 0.78; y += 12) for (let x = (y / 12) % 2 ? -14 : 0; x < w; x += 28) { g.fillStyle = '#3a1c1a'; g.fillRect(x + 1, y + 1, 26, 10); }
    g.strokeStyle = '#b8c8d8aa'; g.lineWidth = 6; g.beginPath(); g.moveTo(w * 0.12, h * 0.15); g.lineTo(w * 0.12, h * 0.45); g.lineTo(w * 0.5, h * 0.45); g.lineTo(w * 0.5, h * 0.55); g.stroke();
    g.fillStyle = '#4b8fc4'; for (let i = 0; i < 6; i++) { const p = ((t * 0.8 + i / 6) % 1); const x = p < 0.5 ? w * 0.12 : w * 0.12 + (p - 0.5) * 2 * w * 0.38; const y = p < 0.5 ? h * 0.15 + p * 2 * h * 0.3 : h * 0.45; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    // the torrent onto the wheel
    const wx = w * 0.78, wy = h * 0.68;
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,180,230,${0.3 + Math.random() * 0.5})`; g.fillRect(wx - 14 + Math.random() * 20, h * 0.1 + Math.random() * (wy - h * 0.1), 3, 6); }
    g.save(); g.translate(wx, wy); g.rotate(-t * 3);
    g.strokeStyle = SILVER; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, h * 0.14, 0, 7); g.stroke();
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillStyle = i % 2 ? RED : SILVER; g.fillRect(h * 0.08, -3, h * 0.07, 6); }
    g.restore();
    g.fillStyle = '#ffd9a0'; for (let i = 0; i < 6; i++) g.fillRect(w * 0.08 + i * w * 0.14, h * 0.05, w * 0.06, h * 0.06);
  },
  fuse(g, w, h, t) {
    sky(g, w, h, '#a02a1a');
    const burst = (x, y, r, col, n) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.fillStyle = col; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 0, 7); g.fill(); } };
    const k = (t * 0.5) % 1;
    burst(w * 0.28, h * 0.3, 20 + k * 40, '#ff4a3a', 28); burst(w * 0.55, h * 0.22, 10 + k * 50, '#ffffff', 32); burst(w * 0.8, h * 0.34, 18 + k * 30, SILVER, 26);
    g.strokeStyle = '#a0784a'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.05, h * 0.9); g.lineTo(w * 0.35, h * 0.9); g.lineTo(w * 0.35, h * 0.82); g.moveTo(w * 0.35, h * 0.9); g.lineTo(w * 0.7, h * 0.9); g.lineTo(w * 0.7, h * 0.82); g.stroke();
    const sx = w * 0.05 + ((t * 0.3) % 1) * w * 0.6;
    g.fillStyle = '#ffb060'; g.beginPath(); g.arc(sx, h * 0.9, 4, 0, 7); g.fill();
    g.fillStyle = '#ffd9a0aa'; g.beginPath(); g.arc(sx, h * 0.9, 9, 0, 7); g.fill();
  },
  duel(g, w, h, t) {
    sky(g, w, h);
    g.strokeStyle = '#ffffff22'; g.lineWidth = 2; g.beginPath(); g.ellipse(w / 2, h * 0.82, w * 0.42, h * 0.1, 0, 0, 7); g.stroke();
    const fig = (x, col) => { g.fillStyle = col; g.fillRect(x - 6, h * 0.55, 12, h * 0.25); g.beginPath(); g.arc(x, h * 0.5, 8, 0, 7); g.fill(); g.strokeStyle = SILVER; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 6, h * 0.62); g.lineTo(x + 26, h * 0.45); g.stroke(); };
    fig(w * 0.2, SILVER); fig(w * 0.78, '#7a7d86');
    const p = (Math.sin(t * 2.2) + 1) / 2, bx = w * 0.25 + p * w * 0.5, by = h * 0.5 - Math.sin(p * Math.PI) * h * 0.18;
    for (let i = 1; i < 8; i++) { g.fillStyle = `rgba(200,35,27,${0.5 - i * 0.06})`; g.beginPath(); g.arc(bx - Math.cos(t * 2.2) * i * 6, by + i, 7 - i * 0.6, 0, 7); g.fill(); }
    g.fillStyle = '#ff5a4a'; g.beginPath(); g.arc(bx, by, 8, 0, 7); g.fill();
  },
  ragdoll(g, w, h, t) {
    sky(g, w, h, '#555a66');
    g.fillStyle = '#d8d2c0'; g.fillRect(w * 0.6, h * 0.72, w * 0.32, h * 0.08);   // the foam pit
    g.strokeStyle = SILVER; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.05, h * 0.3); g.quadraticCurveTo(w * 0.25, h * 0.75, w * 0.42, h * 0.62); g.stroke();
    const p = (t * 0.4) % 1, x = w * 0.42 + p * w * 0.35, y = h * 0.55 - Math.sin(p * Math.PI) * h * 0.35 + p * h * 0.15;
    g.save(); g.translate(x, y); g.rotate(p * 6);
    g.fillStyle = '#e9e3d3'; g.fillRect(-5, -14, 10, 22); g.beginPath(); g.arc(0, -20, 6, 0, 7); g.fill();
    g.fillRect(-16, -12, 11, 4); g.fillRect(5, -10, 12, 4); g.fillRect(-6, 8, 4, 13); g.fillRect(2, 8, 4, 13); g.restore();
    g.fillStyle = '#9aa0aa'; g.beginPath(); g.arc(w * 0.1 + ((t * 0.4) % 1) * w * 0.3, h * 0.34 + ((t * 0.4) % 1) * h * 0.25, 7, 0, 7); g.fill();
  },
  snowball(g, w, h, t) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1322'); gr.addColorStop(1, '#1a2538'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8eef8'; g.beginPath(); g.arc(w * 0.85, h * 0.18, 14, 0, 7); g.fill();
    g.fillStyle = '#1c2638'; g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w * 0.25, h * 0.25); g.lineTo(w * 0.5, h * 0.45); g.lineTo(w * 0.72, h * 0.3); g.lineTo(w, h * 0.5); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = '#dfe7f3'; g.beginPath(); g.moveTo(0, h * 0.35); g.lineTo(w, h * 0.95); g.lineTo(0, h); g.fill();
    const p = (t * 0.25) % 1, x = w * 0.08 + p * w * 0.8, y = h * 0.38 + p * h * 0.5, r = 4 + p * 30;
    for (let i = 0; i < 9; i++) { const tx = w * (0.1 + i * 0.1), ty = h * 0.35 + (tx / w) * h * 0.6; if (tx > x + r) { g.fillStyle = '#163024'; g.beginPath(); g.moveTo(tx, ty - 22); g.lineTo(tx - 8, ty); g.lineTo(tx + 8, ty); g.fill(); } }
    g.fillStyle = '#f4f7fd'; g.beginPath(); g.arc(x, y - r * 0.8, r, 0, 7); g.fill();
    g.strokeStyle = '#c8231b'; g.lineWidth = 2; g.beginPath(); g.arc(x, y - r * 0.8, r, 0.3, 1.2); g.stroke();
    g.fillStyle = '#9fd0ffcc'; g.fillRect(w * 0.82, h * 0.72, w * 0.14, h * 0.16);
  },
  whisper(g, w, h, t) {
    sky(g, w, h, '#6a1a14');
    let s = 3; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const people = Array.from({ length: 22 }, () => [w * (0.06 + rnd() * 0.88), h * (0.6 + rnd() * 0.3)]);
    const k = (t * 0.35) % 1.2;
    for (const [x, y] of people) {
      const d = Math.hypot(x - w * 0.3, y - h * 0.75) / w, lit = d < k * 0.9;
      g.fillStyle = lit ? '#f2f2f5' : '#3a3d46'; g.beginPath(); g.arc(x, y - 16, 5, 0, 7); g.fill(); g.fillRect(x - 4, y - 11, 8, 14);
    }
    g.strokeStyle = '#c8231b'; g.lineWidth = 2; g.globalAlpha = Math.max(0, 1 - k); g.beginPath(); g.arc(w * 0.3, h * 0.72, k * w * 0.8, 0, 7); g.stroke(); g.globalAlpha = 1;
  },
  story(g, w, h, t) {
    g.fillStyle = '#08080a'; g.fillRect(0, 0, w, h);
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.55); r.addColorStop(0, '#2a0606'); r.addColorStop(1, '#08080a'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    // a single red thread
    g.strokeStyle = RED; g.lineWidth = 2.5; g.beginPath();
    for (let x = 0; x <= w; x += 4) { const y = h * 0.55 + Math.sin(x * 0.03 + t) * 10 * Math.sin(x / w * Math.PI); x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.fillStyle = SILVER; g.font = `700 ${Math.round(h * 0.13)}px "Segoe UI", Arial`; g.textAlign = 'center'; g.fillText('BY A THREAD', w / 2, h * 0.38);
  },
};
export function drawThumb(name, ctx, w, h, t = 0) { (THUMBS[name] || THUMBS.story)(ctx, w, h, t); }
