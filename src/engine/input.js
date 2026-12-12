// Keyboard and mouse. `down` is held now, `hit` is pressed since the last frame.
// A click on the game is E. On the frame it lands, hit('KeyE') and hit('Mouse') are both true (a real E key leaves
// 'Mouse' false), and `aim` says where on the screen it was: x and y from -1 to 1, left to right and bottom to top,
// and 0, 0 (the crosshair) while the mouse is captured. A chapter uses that to let a click reach further than the key.
// With the mouse captured the press itself is E, at once and however the camera is turning at the time.
// The click that captures the mouse (the first one, and the one that carries on after a pause or the controls panel)
// is not E: it only takes the mouse; nor is any click made while the game is paused (`gate`, set by src/play.js).
// Where the browser will not capture the mouse at all, every click is E: there a drag looks around, so only a press
// that stays still counts.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.dx = 0; this.dy = 0;
    this.locked = false;
    this.onLockLost = null;
    this.enabled = false;
    this.dragging = false;
    this.aim = { x: 0, y: 0 };
    this.noLock = false;   // the browser refused to capture the mouse
    this.gate = null;      // () => false while a click must not count as E (the game is paused)
    document.addEventListener('pointerlockerror', () => { this.noLock = true; });
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();   // the page must not scroll
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.noLock = false;   // the browser captures the mouse after all
      if (was && !this.locked && this.onLockLost) this.onLockLost();
    });
    canvas.addEventListener('mousedown', () => { this.dragging = true; });
    // a click on the canvas, or a press held still for a moment, is E: the thing under the pointer is the one E is for
    let press = null;
    const mouseE = (at) => {
      const free = at && !this.locked;   // captured: the click is at the crosshair
      this.aim.x = free ? at.x : 0; this.aim.y = free ? at.y : 0;
      this.pressed.add('KeyE'); this.pressed.add('Mouse');
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.button !== 0) return;
      clearTimeout(press?.timer); press = null;
      if (this.gate && !this.gate()) return;   // paused: this click only carries the game on
      if (this.locked) { mouseE(null); return; }   // captured: the press is E at once
      if (!this.noLock) return;   // this click takes the mouse; it is not E
      const r = canvas.getBoundingClientRect();
      press = { moved: 0, fired: false, timer: 0, x: r.width ? ((e.clientX - r.left) / r.width) * 2 - 1 : 0, y: r.height ? 1 - ((e.clientY - r.top) / r.height) * 2 : 0 };
      press.timer = setTimeout(() => { if (press && !press.fired && press.moved < 8) { press.fired = true; mouseE(press); } }, 380);
    });
    window.addEventListener('pointermove', (e) => { if (press) press.moved += Math.hypot(e.movementX || 0, e.movementY || 0); });
    window.addEventListener('pointerup', (e) => {
      if (!press || e.button !== 0) return;
      clearTimeout(press.timer);
      if (!press.fired && press.moved < 8) mouseE(press);   // a click, or a still press that ended before its timer
      press = null;
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.dragging) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  lock() { if (!this.locked && this.canvas.requestPointerLock) this.canvas.requestPointerLock(); }
  unlock() { if (this.locked) document.exitPointerLock(); }
  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  axis() {   // x: right, z: forward
    // W A S D or the arrow keys
    const x = (this.down('KeyD') || this.down('ArrowRight') ? 1 : 0) - (this.down('KeyA') || this.down('ArrowLeft') ? 1 : 0);
    const z = (this.down('KeyW') || this.down('ArrowUp') ? 1 : 0) - (this.down('KeyS') || this.down('ArrowDown') ? 1 : 0);
    const n = Math.hypot(x, z) || 1;
    return { x: x / n, z: z / n, any: x !== 0 || z !== 0 };
  }
  look() { const d = { dx: this.dx, dy: this.dy }; this.dx = 0; this.dy = 0; return d; }
  endFrame() { this.pressed.clear(); }
  release() { this.keys.clear(); this.pressed.clear(); this.dx = 0; this.dy = 0; }
}
