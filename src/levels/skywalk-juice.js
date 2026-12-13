import { juice } from '../engine/juice.js';

// The skywalk's game feel that the sound cues alone cannot give (src/engine/juice.js has the rest): the heartbeat on
// the cracked glass as the time runs down and through the night itself, a held breath each time the level slows its
// own clock into a death, the door release filling under your finger, and a beat of warm light for every person who
// gets off the glass. It only watches the level; the level does not know it is there.
//   const feel = skywalkJuice(level); each frame: feel();
export function skywalkJuice(level) {
  let was = null, doom = null, slowing = null, doorK = 0, off = false, safe = null;
  const alive = (st, q) => !st.dead[q.a.id] && !q.dead;
  return () => {
    const st = level.st, T = level.T, ph = st.phase, me = level.player, people = level.escort ? level.escort.people : [];
    if (ph !== was) {
      if (ph === 'premo' || ph === 'before' || ph === 'off') juice.reset();
      if (ph === 'before' || ph === 'live' && was !== 'before') { safe = null; off = false; }
      was = ph;
    }
    if (st.paused || st.menu) return;
    if (ph === 'before' && st.before < 15) juice.danger(0.5 * (1 - Math.max(0, st.before) / 15));
    if (ph === 'live' && !st.rewind && !(st.doom && st.doom.card)) juice.danger(0.55 + 0.45 * Math.min(1, Math.max(0, (st.t - level.HELD) / (T.you - level.HELD))));
    if (st.doom && st.doom !== doom && !st.doom.card) juice.tense(0.9);          // someone you could not get off the span
    if (st.slowing && st.slowing !== slowing) juice.tense(0.8);                  // the film slowing into a death
    doom = st.doom; slowing = st.slowing;
    if (ph === 'door') {   // after the fall: the door release again, and the door
      if (st.hold === me.id) juice.hold(st.doorK);
      if (st.doorK > 0 && doorK === 0) juice.level(3, { k: 0.2, glow: 'cold', sound: 'door_slide' });
      if (st.doorK >= 0.7 && doorK < 0.7) juice.level(3, { k: 0.7, glow: 'warm' });
      doorK = st.doorK; return;
    }
    if (ph !== 'before' && ph !== 'live') { doorK = st.doorK || 0; return; }
    // the door release: the key fills under your finger as the leaves part, the door is heard, and open is a beat
    if (st.hold === me.id) juice.hold(st.doorK);
    if (st.doorK > 0 && doorK === 0) juice.level(3, { k: 0.2, glow: 'cold', sound: 'door_slide' });
    if (st.doorK >= 0.7 && doorK < 0.7) juice.level(3, { k: 0.7, glow: 'warm' });
    doorK = st.doorK;
    // everyone who gets off the glass (onto either landing, or through the door) is a beat of warm light, over them
    if (!safe) { safe = new Set(people.filter((q) => level.escort.safe(q))); return; }   // (whoever starts off the glass is not news)
    if (!st.rewind) for (const q of people) {
      if (safe.has(q) || !alive(st, q) || !level.escort.safe(q)) continue;
      safe.add(q); juice.level(3, { k: 0.6, glow: 'warm', at: [q.a.pos.x, (q.a.height || 1.7) * 0.62, q.a.pos.z] });
    }
    // and you
    const out = level.offGlass ? level.offGlass(me) : !!st.through[me.id];
    if (out && !off) { off = true; juice.level(3, { k: 1, glow: 'warm' }); }
    if (!out) off = false;
  };
}
