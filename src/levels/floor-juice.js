import { juice } from '../engine/juice.js';

// The game feel of the gym, the car park, the studio and the west landing that the sound cues alone cannot give (src/engine/juice.js has
// the rest): the heartbeat as the minute comes near, a beat of warm light for each thing done that takes the person out
// of the chain (more for the one that stops it at the root), another when they walk away from where it lands, and the
// heart held high through the minute itself when nothing has saved them. It only watches the level (floor-level.js);
// the level does not know it is there.
//   const feel = floorJuice(level); each frame: feel();
export function floorJuice(level) {
  let was = null, round = -1, done = 0, away = false;
  const count = (cut) => (cut.root ? 1 : 0) + (cut.a ? 1 : 0) + (cut.b ? 1 : 0) + cut.moved.size;
  return () => {
    const st = level.st, ph = st.phase;
    if (ph !== was) {
      if (ph === 'card' || ph === 'hint' || ph === 'off') juice.reset();
      was = ph;
    }
    if (st.n !== round) { round = st.n; done = count(st.cut); away = !!st.cut.away; }   // a new round starts with nothing done
    if (st.paused || st.menu) return;
    if (ph === 'read') {
      // the last twenty seconds before the minute: the heart starts to be heard, and quickens
      if (st.left < 20) juice.danger(0.55 * (1 - Math.max(0, st.left) / 20));
      // something was done that counts: light at the edges, and a ring over the prompt it was done at
      const n = count(st.cut);
      if (n > done) juice.level(3, { k: st.cut.root ? 1 : 0.55, glow: 'warm', at: document.querySelector('#m-prompt:not([hidden])') });
      done = n;
      if (st.cut.away && !away && level.who) juice.level(3, { k: 0.8, glow: 'warm', at: [level.who.pos.x, (level.who.height || 1.7) * 0.62, level.who.pos.z] });
      away = !!st.cut.away;
    }
    // the minute itself: with nothing done the heart is at its hardest; with them saved it only keeps time
    if (ph === 'chain') juice.danger(level.dead() ? 0.9 : 0.35);
  };
}
