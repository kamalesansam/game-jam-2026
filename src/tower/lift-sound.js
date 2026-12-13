// The lift's own sounds: a floor button, the doors, the car's motor while it moves and the brake as it stops, a relay
// clicking over for each floor it passes, and the ding when it arrives. They are recordings of real lifts
// (public/sfx/lift_*.mp3, CREDITS.md "The lift"), played on a small graph of their own; until a recording has loaded,
// a built sound of the same kind stands in.
const FILES = {
  button: ['lift_button1', 'lift_button2', 'lift_button3'], tick: ['lift_tick'], open: ['lift_open'], shut: ['lift_shut'],
  ding: ['lift_ding'], stop: ['lift_stop'], ride: ['lift_ride'],
};
// how loud each one plays (the files are levelled: a press peaks under a footstep, the doors sit where the skywalk's
// sliding door does, the motor is only just there)
const GAIN = { button: 0.8, tick: 0.55, open: 0.5, shut: 0.55, ding: 0.42, stop: 0.38, ride: 0.42 };
const DOOR_TIME = 1.0;     // the doors take a second to cross (src/tower/lift.js); the shut recording's leaves meet at 1.06 s
const RIDE = [0.1, 6.1];   // the loop inside lift_ride.mp3 (its seam is crossfaded there)

export function makeLiftSound() {
  let ctx = null, out = null, hum = null, vol = 0.6;
  const bufs = {}, last = {};
  try { const v = JSON.parse(localStorage.getItem('bat.settings') || 'null'); if (v) vol = ((v.master ?? 80) / 100) * ((v.effects ?? 80) / 100) * 0.9; } catch { /* default */ }
  window.addEventListener('bat:settings', (e) => { const v = e.detail || {}; vol = ((v.master ?? 80) / 100) * ((v.effects ?? 80) / 100) * 0.9; if (out) out.gain.value = vol; });
  const ready = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination);
      for (const names of Object.values(FILES)) for (const n of names) {
        fetch(`/sfx/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
          .then((buf) => { bufs[n] = buf; }).catch(() => { /* the built sound stands in */ });
      }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx.state !== 'closed';
  };
  // one of the takes of a kind (never the same one twice running, never at quite the same pitch); false if none has loaded
  const rec = (kind, { gain = 1, offset = 0, rate = 1 + (Math.random() - 0.5) * 0.05 } = {}) => {
    const have = FILES[kind].filter((n) => bufs[n]);
    if (!have.length) return false;
    let i = Math.floor(Math.random() * have.length);
    if (have.length > 1 && have[i] === last[kind]) i = (i + 1) % have.length;
    last[kind] = have[i];
    const buf = bufs[have[i]];
    if (offset >= buf.duration - 0.05) return true;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = GAIN[kind] * gain;
    src.connect(g).connect(out); src.start(0, offset);
    return true;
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
    // doors: 'open' or 'shut'. k is how open they are now (0 shut, 1 open), so a recording starts where the leaves
    // already are and the shut one meets them as they meet
    doors(dir = 'open', k = dir === 'open' ? 0 : 1) {
      if (!ready()) return;
      const offset = Math.max(0, (dir === 'open' ? k : 1 - k) * DOOR_TIME);
      if (rec(dir === 'shut' ? 'shut' : 'open', { offset, rate: 1 })) return;
      noise(420, { q: 0.7, attack: 0.15, hold: 0.55, release: 0.2, peak: 0.12 }); tone(92, { to: 60, release: 0.22, peak: 0.42, at: 0.82 }); noise(1500, { q: 2, hold: 0.01, release: 0.06, peak: 0.18, at: 0.82 });
    },
    button() { if (!ready()) return; if (rec('button')) return; tone(880, { release: 0.05, peak: 0.1 }); noise(2600, { q: 3, hold: 0.004, release: 0.03, peak: 0.12 }); },
    tick() { if (!ready()) return; if (rec('tick', { rate: 1.1 + Math.random() * 0.1 })) return; tone(1320, { release: 0.04, peak: 0.05 }); },
    chime() { if (!ready()) return; if (rec('ding', { rate: 1 })) return; tone(784, { release: 1.1, peak: 0.16 }); tone(587, { release: 1.4, peak: 0.14, at: 0.32 }); },
    // the motor: on while the car moves; as it stops, the brake takes the car
    hum(on) {
      if (!ready()) return;
      if (on && !hum) {
        const g = ctx.createGain(), t = ctx.currentTime;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.5);
        g.connect(out);
        if (bufs.lift_ride) {
          const src = ctx.createBufferSource(), lv = ctx.createGain();
          src.buffer = bufs.lift_ride; src.loop = true; src.loopStart = RIDE[0]; src.loopEnd = RIDE[1];
          lv.gain.value = GAIN.ride; src.connect(lv).connect(g); src.start(0, RIDE[0] + Math.random() * (RIDE[1] - RIDE[0] - 0.5));
          hum = { g, stop: (at) => src.stop(at) };
        } else {
          const o = ctx.createOscillator(), o2 = ctx.createOscillator(), lv = ctx.createGain();
          o.type = 'sawtooth'; o.frequency.value = 58; o2.type = 'sine'; o2.frequency.value = 117;
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; lv.gain.value = 0.16;
          o.connect(f); o2.connect(f); f.connect(lv).connect(g); o.start(); o2.start();
          hum = { g, stop: (at) => { o.stop(at); o2.stop(at); } };
        }
      } else if (!on && hum) {
        const h = hum, t = ctx.currentTime; hum = null;
        h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(Math.max(0.0001, h.g.gain.value), t); h.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        h.stop(t + 0.45);
        rec('stop', { rate: 1 });
      }
    },
  };
}
