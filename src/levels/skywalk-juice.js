import { juice } from '../engine/juice.js';

// The skywalk's game feel that the sound cues alone cannot give (src/engine/juice.js has the rest): the heartbeat on
// the cracked glass as the time runs down and through the night itself, and a held breath each time the level slows
// its own clock into a death. It only watches the level; the level does not know it is there.
//   const feel = skywalkJuice(level); each frame: feel();
export function skywalkJuice(level) {
  let was = null, doom = null, slowing = null;
  return () => {
    const st = level.st, T = level.T, ph = st.phase;
    if (ph !== was) { if (ph === 'title' || ph === 'before' || ph === 'off') juice.reset(); was = ph; }
    if (st.paused || st.menu) return;
    if (ph === 'before' && st.before < 15) juice.danger(0.5 * (1 - Math.max(0, st.before) / 15));
    if (ph === 'live' && !st.rewind && !(st.doom && st.doom.card)) juice.danger(0.55 + 0.45 * Math.min(1, Math.max(0, (st.t - level.HELD) / (T.you - level.HELD))));
    if (st.doom && st.doom !== doom && !st.doom.card) juice.tense(0.9);          // someone you could not get off the span
    if (st.slowing && st.slowing !== slowing) juice.tense(0.8);                  // the film slowing into a death
    doom = st.doom; slowing = st.slowing;
  };
}
