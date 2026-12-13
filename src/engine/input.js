import '../ui/access.js';   // the player's own keys arrive here already turned into the keys below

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
      if (was && !this.locked && this.onLockLost && !window.__chatOpen) this.onLockLost();   // the co-op chat box lets the mouse go on purpose (src/net/chat.js)
    });
    canvas.addEventListener('mousedown', (e) => { this.dragging = true; if (this.enabled && this.locked && e.button === 0) this.pressed.add('Mouse0'); });   // a click with the mouse captured: throw what you hold
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.dragging) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // (the browser may say no: asked too soon after Esc, or with no click yet. The next click asks again, so the refusal is not an error)
  lock() { if (!this.locked && this.canvas.requestPointerLock) { try { this.canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* older browsers throw instead */ } } }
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
