// Keyboard and mouse. `down` is held now, `hit` is pressed since the last frame.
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
      if (was && !this.locked && this.onLockLost) this.onLockLost();
    });
    canvas.addEventListener('mousedown', () => { this.dragging = true; });
    // a click on the canvas, or a press held still for a moment, is E: the thing under the pointer is the one E is for
    let press = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.button !== 0) return;
      clearTimeout(press?.timer);
      press = { t: performance.now(), moved: 0, fired: false, timer: 0 };
      press.timer = setTimeout(() => { if (press && !press.fired && press.moved < 8) { press.fired = true; this.pressed.add('KeyE'); } }, 380);
    });
    window.addEventListener('pointermove', (e) => { if (press) press.moved += Math.hypot(e.movementX || 0, e.movementY || 0); });
    window.addEventListener('pointerup', (e) => {
      if (!press || e.button !== 0) return;
      clearTimeout(press.timer);
      if (!press.fired && press.moved < 8 && performance.now() - press.t < 380) this.pressed.add('KeyE');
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
