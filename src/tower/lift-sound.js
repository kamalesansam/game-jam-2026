// The lift's own sounds: doors, the motor's hum while it moves, a tick for each floor it passes and a chime when it
// arrives. Made in the browser like the game's other sounds (src/engine/sound.js), on their own small graph.
export function makeLiftSound() {
  let ctx = null, out = null, hum = null, vol = 0.6;
  try { const v = JSON.parse(localStorage.getItem('bat.settings') || 'null'); if (v) vol = ((v.master ?? 80) / 100) * ((v.effects ?? 80) / 100) * 0.9; } catch { /* default */ }
  window.addEventListener('bat:settings', (e) => { const v = e.detail || {}; vol = ((v.master ?? 80) / 100) * ((v.effects ?? 80) / 100) * 0.9; if (out) out.gain.value = vol; });
  const ready = () => {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false; ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx.state !== 'closed';
  };
  const tone = (freq, { to = null, type = 'sine', attack = 0.004, hold = 0.02, release = 0.3, peak = 0.2, at = 0 } = {}) => {
    const t0 = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + attack + hold + release);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + attack); g.gain.setValueAtTime(peak, t0 + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
    o.connect(g).connect(out); o.start(t0); o.stop(t0 + attack + hold + release + 0.05);
  };
  const noise = (freq, { q = 1, attack = 0.01, hold = 0.1, release = 0.2, peak = 0.2, at = 0, type = 'bandpass' } = {}) => {
    const t0 = ctx.currentTime + at, n = Math.floor(ctx.sampleRate * (attack + hold + release + 0.05));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + attack); g.gain.setValueAtTime(peak, t0 + attack + hold); g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
    src.connect(f).connect(g).connect(out); src.start(t0);
  };
  return {
    unlock() { ready(); },
    // doors: a roll, then the two leaves meet
    doors() { if (!ready()) return; noise(420, { q: 0.7, attack: 0.15, hold: 0.55, release: 0.2, peak: 0.12 }); tone(92, { to: 60, release: 0.22, peak: 0.42, at: 0.82 }); noise(1500, { q: 2, hold: 0.01, release: 0.06, peak: 0.18, at: 0.82 }); },
    button() { if (!ready()) return; tone(880, { release: 0.05, peak: 0.1 }); noise(2600, { q: 3, hold: 0.004, release: 0.03, peak: 0.12 }); },
    tick() { if (!ready()) return; tone(1320, { release: 0.04, peak: 0.05 }); },
    chime() { if (!ready()) return; tone(784, { release: 1.1, peak: 0.16 }); tone(587, { release: 1.4, peak: 0.14, at: 0.32 }); },
    // the motor: on while the car moves
    hum(on) {
      if (!ready()) return;
      if (on && !hum) {
        const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = 58; o2.type = 'sine'; o2.frequency.value = 117;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
        g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.5);
        o.connect(f); o2.connect(f); f.connect(g).connect(out); o.start(); o2.start();
        hum = { o, o2, g };
      } else if (!on && hum) {
        const h = hum; hum = null;
        h.g.gain.cancelScheduledValues(ctx.currentTime); h.g.gain.setValueAtTime(h.g.gain.value, ctx.currentTime); h.g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
        h.o.stop(ctx.currentTime + 0.45); h.o2.stop(ctx.currentTime + 0.45);
      }
    },
  };
}
