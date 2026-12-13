import { portraitOf } from '../ui/deathcard.js';
import { work } from '../engine/activity.js';

// Level 2's premonition: Grace in the cafe kitchen. About 11 seconds, on the seer's screen as the lift doors close.
// Shot list: design doc section 4.2, storyboard docs/superpowers/specs/boards/storyboard-level2-grace.jpg.
// Chain times come from the kitchen level itself (src/missions/kitchen1.js, T), so the film shows exactly what will happen.
// Captions are teammate t4nu's. The level's premonition is a hint, so they say where and who, never what causes what:
// the chain is for the player to work out. Death whispers three times over it (voice: death.js), and gives nothing away either.
export function kitchenPremonition({ mission, renderer }) {
  const T = mission.T, g = mission.grace;
  const at = (x) => x;   // positions are the built kitchen's, in metres (game axes, Y up)
  // Grace at her mat, facing the counter and wiping it down, whoever starts the film
  if (mission.faceCounter) mission.faceCounter(); else if (g.pos) { g.facing = Math.atan2(0.2 - g.pos.x, 0.3 - g.pos.z); g.root.rotation.y = g.facing; }
  work(g, 'reach', 0.45);   // slicing at the counter (src/engine/activity.js)
  return [
    // 0. the span lands in the street: the whole room jolts
    { caption: '11:14 PM. The cafe kitchen.', dur: 0.6, lens: 24, chain: [0, 0], cam: { pos: at([3.0, 1.7, 3.6]), look: [-0.5, 1.0, -0.5] }, shake: 0.03, sounds: ['bang'] },
    // 1. Grace at the counter, alive and busy. Slow push in.
    { caption: 'Grace is closing up. Nothing is wrong. Not yet.', voice: 'Grace. She does not see me yet.', dur: 1.2, lens: 50, chain: [0, 0.3], cam: { pos: [0.95, 1.6, 0.45], look: [0.35, 1.5, -0.87] }, to: { pos: [0.85, 1.6, 0.35], look: [0.35, 1.5, -0.87] } },
    // 2a. the bead swelling under the cold pipe, close
    { caption: '', dur: 0.8, lens: 50, chain: [0.1, 0.45], cam: { pos: [-0.2, 2.85, 1.4], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.25, 2.88, 1.32], look: [-0.85, 3.3, 0.47] } },
    // 2b. it lets go and falls into the strip, at 40%
    { dur: 1.2, lens: 24, chain: [T.strip - 0.7, T.strip], cam: { pos: [-0.15, 1.12, 1.4], look: [-0.85, 2.0, 0.45] }, to: { pos: [-0.15, 1.1, 1.4], look: [-0.85, 1.4, 0.45] }, sounds: ['drop'] },
    // 3. the spark: one event, two strands. A whip toward the toaster at the end.
    { voice: 'I am patient. I always start small.', dur: 0.8, lens: 35, chain: [T.strip, T.toaster + 0.1], cam: { pos: [0.4, 1.6, 1.6], look: [-0.8, 1.0, 0.45] }, to: { pos: [0.4, 1.6, 1.6], look: [-0.5, 1.05, 0.1] }, sounds: ['spark'] },
    // 4a-c. three tight shots on the strand the seer can see, cut on the motion
    { dur: 0.5, lens: 50, chain: [T.toaster + 0.1, T.skillet - 0.2], cam: { pos: [0.6, 1.5, 1.3], look: [-0.3, 1.1, 0.2] }, sounds: ['toaster'] },
    { dur: 0.55, lens: 50, chain: [T.skillet, T.skillet + 0.8], cam: { pos: [1.0, 1.4, 1.8], look: [0.8, 0.95, 0.7] }, sounds: ['scrape'] },
    { dur: 0.55, lens: 50, chain: [T.lever - 0.3, T.lever + 0.1], cam: { pos: [0.3, 1.6, 1.9], look: [1.45, 1.3, 0.65] }, sounds: ['pipe_burst'] },
    // 5. the other strand, seen only past Grace: the breaker box by the door, humming
    { dur: 1.0, lens: 50, chain: [T.lever, T.breaker + 0.2], cam: { pos: [-0.6, 1.55, -1.9], look: [1.9, 1.4, 3.7] }, sounds: ['surge'] },
    // 6. the held breath: steam on the peg, nothing falls yet
    { dur: 0.8, lens: 35, chain: [T.breaker + 0.3, T.peg - 0.4], cam: { pos: [-2.8, 2.2, 3.2], look: [0.4, 1.4, -0.4] } },
    // 7. the peg goes: the rack and Grace in one frame, low, tilting up, slowing to 25%
    { dur: 1.2, lens: 24, chain: [T.peg - 0.1, T.peg + 0.35], ease: 'ramp', cam: { pos: [-0.4, 0.6, -2.2], look: [0.1, 1.6, 0.1] }, to: { pos: [-0.4, 0.6, -2.2], look: [0.1, 2.4, 0.1] }, sounds: ['peg'] },
    // 8. its shadow crosses her face, at 25%. Cut before contact.
    { dur: 0.45, lens: 50, chain: [T.peg + 0.35, T.peg + 0.45], cam: { pos: [0.8, 1.5, -0.1], look: [0.3, 1.5, -0.9] } },
    // 9. the death card, with her name
    { caption: '', card: { name: 'Grace', line: 'Floor 15, 11:14 PM', len: 'level', seed: 19, portrait: () => portraitOf(renderer, g) } },
    // 10. snap back: beat 1 again, exactly
    { caption: 'It has not happened yet. Small beginnings grow. Stop this one while it is small.', voice: 'It has not happened yet. Stop me, if you can.', dur: 1.0, lens: 50, chain: [0, 0], cam: { pos: [0.95, 1.6, 0.45], look: [0.35, 1.5, -0.87] }, to: { pos: [0.85, 1.6, 0.35], look: [0.35, 1.5, -0.87] }, sounds: ['rewind'] },
  ];
}
