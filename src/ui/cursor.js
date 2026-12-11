// The menu cursor: a small ring, with a short red thread trailing behind it like a loose end.
// Drawn on its own canvas over the menu only. With less motion on, the thread is off and the ring stays.
export function makeCursor(host, reduced) {
  const cv = document.createElement('canvas');
  cv.id = 'cursor'; cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  const ctx = cv.getContext('2d');
  const N = 18, pts = [];
  let x = -100, y = -100, raf = 0, live = false, dpr = 1, press = 0;
  const fit = () => { dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
  fit(); window.addEventListener('resize', fit);
  window.addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; });
  window.addEventListener('pointerdown', () => { press = 1; });
  // touch screens and keyboard users keep the system pointer: hide the drawn one
  const fine = window.matchMedia('(pointer: fine)');

  function frame() {
    raf = requestAnimationFrame(frame);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!fine.matches) return;
    // a jump (the pointer entering the window, a teleport) restarts the thread instead of drawing a long line
    if (pts.length && Math.hypot(pts[0][0] - x, pts[0][1] - y) > 160) pts.length = 0;
    pts.unshift([x, y]); if (pts.length > N) pts.pop();
    if (!reduced()) {
      // each point eases toward the one ahead, so the thread swings and settles
      for (let i = 1; i < pts.length; i++) {
        pts[i][0] += (pts[i - 1][0] - pts[i][0]) * 0.35;
        pts[i][1] += (pts[i - 1][1] - pts[i][1]) * 0.35 + 0.6; // a little weight: it hangs
      }
      ctx.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        ctx.strokeStyle = `rgba(216, 57, 43, ${(1 - i / pts.length) * 0.95})`;
        ctx.lineWidth = 1.6 * (1 - i / pts.length) + 0.4;
        ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
      }
    }
    press *= 0.85;
    const r = 7 - press * 2;
    ctx.strokeStyle = '#ece7dd'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#d8392b'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  return {
    on() { if (live) return; live = true; cv.hidden = false; if (!fine.matches) host.style.cursor = 'auto'; frame(); },
    off() { live = false; cv.hidden = true; cancelAnimationFrame(raf); },
  };
}
