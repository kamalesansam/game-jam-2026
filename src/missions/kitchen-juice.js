import { juice } from '../engine/juice.js';

// The kitchen's game feel that the sound cues alone cannot give (src/engine/juice.js has the rest): the heartbeat as
// the reading time runs out and through the chain, a beat of warm light when the strip is made safe before the drop,
// and the slow fall of the rack when nothing stopped it. It only watches the mission; the mission does not know it
// is there.
//   const feel = kitchenJuice(mission); each frame: feel();
export function kitchenJuice(mission) {
  let was = null, slow = false, fixed = false;
  return () => {
    const st = mission.st, T = mission.T, ph = st.phase, t = st.t;
    if (ph !== was) {
      if (slow) { juice.slowmo(null); slow = false; }
      if (ph === 'read' || ph === 'off') juice.reset();
      was = ph;
    }
    if (st.paused || st.menu) return;
    // what you did before the drop has made the strip safe: the night's first win
    const safe = !!(st.fix && st.fix.off);
    if (safe && !fixed && ph === 'read') juice.level(3, { k: 1, glow: 'warm' });
    fixed = safe;
    // the last ten seconds before the drop falls: the heart starts to be heard
    if (ph === 'read' && T.read - t < 10) juice.danger(0.5 * (1 - (T.read - t) / 10));
    if (ph === 'live') {
      juice.danger(st.fix.off ? 0.4 : 0.6 + 0.4 * Math.min(1, t / T.peg));
      // the peg has gone and the rack is on its way down: the half second it takes is given three times as long,
      // whether it lands on her (a miss) or on the mat she was sent away from
      if (!st.fix.off && !slow && t >= T.peg + 0.05) { slow = true; juice.slowmo({ scale: 0.32, in: 0.06, hold: 6, out: 0.2 }); }
    }
  };
}
