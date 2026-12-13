import { sound } from './sound.js';

// Footsteps: a recorded shoe on a real floor, played each time one of a walker's feet comes down, and a different
// recording for each kind of floor. The feature and the wood recordings are Tanu's (tx4nu-dev, 7c8de7a); here the
// step comes from the actor's own step cycle (src/engine/actor.js), which already knows the moment each foot lands
// (it is how the gaits are kept in step and the feet kept from sliding), so the sound cannot drift from the feet.
//
// The floor is read from the room the walker is in (the room.json their physics was built from), so no level has
// to say anything: a new room is heard as soon as its floor is listed here, or its room.json says "steps": "<kind>".
//   kitchen, lift   granite tiles          tile
//   studio          dark marble            stone
//   gym             rubber tiles           rubber
//   car park        garage concrete        concrete
//   skywalk         glass in a steel grid  metal on the span, concrete on the landings at either end, stone in the lift lobby
//   anything else                          wood (Tanu's set)
// The recordings are public/sfx/step_<kind><n>.mp3, built by tools/sfx/footsteps.py and credited in CREDITS.md.
export function floorUnder(data, x = 0) {
  if (!data) return 'wood';
  if (data.steps) return data.steps;
  if (data.span) return x > data.span.x0 && x < data.span.x1 ? 'metal' : data.lobby && x > data.lobby.x0 ? data.lobby.steps : 'concrete';
  if (data.vault) return 'stone';
  if (data.platform && data.rail) return 'rubber';
  if (data.ramp || data.barrier) return 'concrete';
  if (data.island || data.plate) return 'tile';
  return 'wood';
}

// Whose steps are heard: the player's own at full level, everyone else's by how far from the player they walk
// (the partner a few steps behind is clear, someone across the room is faint, past about nine metres nothing).
const OWN = 0.4, OTHER = 0.26, REACH = 2.2, FLOOR = 0.012;
let ear = null;   // the player, once seen
export const steps = { count: 0, last: null, on: true };   // count and last are for tests

// actor: who stepped. run (0 to 1): how much of a jog the step was. weight (0 to 1): how firmly the foot came down.
export function footfall(actor, run = 0, weight = 1) {
  if (!steps.on || !actor.name) return;
  if (actor.name === 'player') ear = actor;
  let gain = OWN;
  if (actor !== ear) {
    if (!ear || ear.physics !== actor.physics) return;   // not in the room the player is in
    const d = Math.hypot(actor.pos.x - ear.pos.x, actor.pos.z - ear.pos.z);
    gain = OTHER / (1 + (d / REACH) * (d / REACH));
  }
  gain *= 0.55 + 0.45 * weight;
  if (gain < FLOOR) return;
  const kind = floorUnder(actor.physics && actor.physics.data, actor.pos.x);
  steps.count += 1; steps.last = { who: actor.name, kind, run, gain };
  sound.step(kind, gain * (1 + 0.5 * run), run > 0.5);
  if (steps.onStep) steps.onStep(actor, run, weight, kind);   // the game feel dips the camera with the player's own steps (src/engine/juice.js)
}
