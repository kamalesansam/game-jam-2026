import * as THREE from 'three';
import { eyePoint } from '../engine/face.js';
import { portraitOf } from '../ui/deathcard.js';
import { react } from '../engine/react.js';
import { wayIn } from './hint-film.js';

// Level 2's hint vision: Grace in the cafe kitchen, cut to the shot grammar (docs/cinema/shot-grammar.md).
// Only level 1 has a full premonition. Every later level opens on a hint: the small things that will start it, shown
// in the order they go wrong, and it stops before anyone is hurt (owner, 12 Dec). A death is only ever seen in play,
// if the save fails. Chain times come from the kitchen level itself (src/missions/kitchen1.js, T), so the hint shows
// exactly what will happen. The rhythm: long slow looks at small things, short bursts at full speed.
// It ends inside the seer: the last frame streaks straight back into their eye and breaks up (a radial motion blur
// with a glitch, never a turn) while the camera flies out of that eye. Captions are teammate t4nu's; they say where
// and who, never what causes what. Death whispers over it (src/story/death.js).

// where a person's eyes are (src/engine/face.js knows whose eye bones sit off their face)
export const eyesOf = (actor) => eyePoint(actor.root, actor.id);

function build({ mission, seer = null }) {
  const T = mission.T, g = mission.grace;
  // Grace at her mat, facing the counter and wiping it down, whoever starts the film
  if (mission.faceCounter) mission.faceCounter(); else if (g.pos) { g.facing = Math.atan2(0.2 - g.pos.x, 0.3 - g.pos.z); g.root.rotation.y = g.facing; }
  g.busy = true; g.play('reach'); if (g.current) g.current.timeScale = 0.45;
  react(g, 'calm', { seconds: 0.02 });   // the film starts before anything is wrong, whatever her face was doing
  // the seer, for the way out of the vision: whoever is given, else the player, at the kitchen door looking in
  const lead = seer || mission.player;
  const door = [2.7, 0, 2.9];
  const eye = () => (lead ? eyesOf(lead) : new THREE.Vector3(door[0], 1.62, door[2]));
  // the eye shot: an extreme close up on the lead's eyes, flying back out along their look toward Grace
  const way = { pos: [0, 0, 0], look: [0, 0, 0] }, wayTo = { pos: [0, 0, 0], look: [0, 0, 0] };
  const bringLead = () => {
    if (lead) {
      lead.root.visible = true;
      if (lead.teleport) lead.teleport(door[0], door[2], Math.atan2(0.35 - door[0], -0.87 - door[2]));
      if (lead.play) lead.play('idle');
      react(lead, 'gasp', { voice: false });   // they come out of it with a start (src/engine/react.js)
    }
    const e = eye(), fwd = new THREE.Vector3(0.35 - door[0], 0, -0.87 - door[2]).normalize();
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    way.pos = e.clone().addScaledVector(fwd, 0.1).toArray(); way.look = e.toArray();
    wayTo.pos = e.clone().addScaledVector(fwd, 0.85).addScaledVector(side, 0.12).add(new THREE.Vector3(0, 0.02, 0)).toArray(); wayTo.look = e.clone().add(new THREE.Vector3(0, -0.03, 0)).toArray();
  };
  const opening = [
    // 0. the span lands in the street: the room jolts. White frame on the cut.
    { caption: '11:14 PM. The cafe kitchen.', dur: 0.55, lens: 24, chain: [0, 0], flash: 0.12, cam: { pos: [3.0, 1.7, 3.6], look: [-0.5, 1.0, -0.5] }, shake: 0.035, sounds: ['bang'] },
    // 1. Grace, alive and busy. A slow creeping zoom: the calm that cannot last.
    { caption: 'Grace is closing up. Nothing is wrong. Not yet.', voice: 'Grace. She does not see me yet.', dur: 1.9, lens: 40, zoom: 62, chain: [0, 0.35], move: 'linear', cam: { pos: [1.05, 1.6, 0.55], look: [0.35, 1.5, -0.87] }, to: { pos: [0.92, 1.6, 0.4], look: [0.35, 1.5, -0.87] } },
    // 2. object first: the bead swelling under the cold pipe, macro, drifting closer at 40%
    { caption: '', dur: 1.2, lens: 85, zoom: 100, chain: [0.1, 0.6], move: 'linear', cam: { pos: [-0.3, 2.9, 1.5], look: [-0.85, 3.3, 0.47] }, to: { pos: [-0.36, 2.93, 1.38], look: [-0.85, 3.3, 0.47] } },
    // 3. it lets go and falls at the speed it really falls, then the picture all but stops as it hits the strip
    { dur: 1.3, lens: 50, zoom: 70, chain: [T.strip - 0.4, T.strip - 0.015], speed: [[0, 0], [0.3, 0.9], [1, 1]], cam: { pos: [-0.1, 1.3, 1.6], look: [-0.85, 1.9, 0.45] }, to: { pos: [-0.15, 1.25, 1.5], look: [-0.85, 1.0, 0.45] }, move: 'out', sounds: ['drop'] },
    // 4. the burst: one event, three strands, faster than life, each cut on the motion with a turn of the frame
    { voice: 'I am patient. I always start small.', dur: 0.32, lens: 28, flash: 0.07, chain: [T.strip, T.toaster + 0.3], cam: { pos: [0.5, 1.55, 1.5], look: [-0.8, 1.0, 0.45] }, to: { pos: [0.4, 1.5, 1.3], look: [-0.5, 1.05, 0.1] }, roll: [6, -4], sounds: ['spark'] },
    { dur: 0.42, lens: 35, chain: [T.skillet - 0.1, T.skillet + 0.55], cam: { pos: [1.1, 1.35, 1.9], look: [0.6, 0.95, 0.65] }, to: { pos: [1.2, 1.3, 1.6], look: [1.0, 0.95, 0.7] }, roll: [-5, 3], sounds: ['scrape'] },
    { dur: 0.4, lens: 50, chain: [T.lever - 0.25, T.lever + 0.2], cam: { pos: [0.3, 1.6, 1.95], look: [1.45, 1.3, 0.65] }, roll: [0, -9], sounds: ['pipe_burst'] },
    // 5. the other strand, past Grace: the breaker box humming. Slow push.
    { dur: 0.8, lens: 50, zoom: 65, chain: [T.lever + 0.2, T.breaker + 0.15], cam: { pos: [-0.6, 1.55, -1.9], look: [1.9, 1.4, 3.7] }, to: { pos: [-0.5, 1.55, -1.7], look: [1.9, 1.4, 3.7] }, sounds: ['surge'] },
    // 6. the held breath: wide and dark, almost still. Nothing falls yet.
    { dur: 1.1, lens: 24, zoom: 27, chain: [T.breaker + 0.2, T.peg - 0.35], move: 'linear', cam: { pos: [-2.8, 2.2, 3.2], look: [0.4, 1.4, -0.4] }, to: { pos: [-2.7, 2.15, 3.05], look: [0.4, 1.4, -0.4] } },
  ];
  return { T, g, lead, eye, bringLead, way, wayTo, opening };
}

// The hint: how level 2 opens. It stops on the thing to watch and nobody is hurt.
export function kitchenHint(opts) {
  const { T, lead, eye, bringLead, way, wayTo, opening } = build(opts);
  const shots = [
    ...opening,
    // 7. object first again: the peg that holds the rack over her mat, close, straining, slower and slower.
    //    It does not let go: the hint stops here, on the thing to watch.
    { dur: 1.2, lens: 85, zoom: 105, chain: [T.peg - 0.3, T.peg - 0.02], speed: [[0, 0], [0.55, 0.8], [1, 1]], cam: { pos: [0.5, 2.95, 0.9], look: [0.05, 3.3, 0.25] }, to: { pos: [0.45, 2.97, 0.8], look: [0.05, 3.3, 0.25] }, sounds: ['peg'] },
    // 8. the way out: the frame streaks straight into the seer's eye and breaks up, while the camera flies back out of it
    { dur: 1.1, lens: 35, chain: [T.peg - 0.02, T.peg - 0.02], start: bringLead, warp: { eye }, cam: way, to: wayTo, move: 'out', sounds: ['rewind'] },
    // 9. back: Grace alive, exactly as the hint began
    { start: () => { if (lead) react(lead, 'calm', { seconds: 1.2 }); }, caption: 'It has not happened yet. Small beginnings grow. Stop this one while it is small.', voice: 'It has not happened yet. Stop me, if you can.', dur: 1.0, lens: 50, chain: [0, 0], cam: { pos: [0.95, 1.6, 0.45], look: [0.35, 1.5, -0.87] }, to: { pos: [0.85, 1.6, 0.35], look: [0.35, 1.5, -0.87] } },
  ];
  // the way in (owner, 13 Dec): the lead at the door, the camera rushing at their eyes, and that frame pulled into them
  // with the same radial blur and glitch as the way out, while the kitchen streams in around it (src/cinema/hint-film.js)
  if (lead && !(opts.mission && opts.mission.st && opts.mission.st.calm)) {
    const w = wayIn({ lead, enter: () => { bringLead(); } });
    shots[0] = w.into(shots[0]); shots.unshift(w.shot);
    const end = shots[shots.length - 1], s0 = end.start;
    end.start = () => { w.after(); if (s0) s0(); };
  }
  return shots;
}

// The death, for play only: what is shown when the save failed and nobody was there to see it (the tower's fail film).
// The same opening, then the rack at the speed it really falls, the instant before it lands held at 4%, and her card.
// It is real, not a vision, so there is no way out through anyone's eyes. No contact is ever shown.
export function kitchenDeath(opts) {
  const { T, g, opening } = build(opts);
  return [
    ...opening,
    // 7. object first again: the peg, close, straining, slower and slower, then it snaps at full speed
    { dur: 0.9, lens: 85, chain: [T.peg - 0.3, T.peg + 0.05], speed: [[0, 0], [0.75, 0.55], [1, 1]], cam: { pos: [0.5, 2.95, 0.9], look: [0.05, 3.3, 0.25] }, to: { pos: [0.45, 2.97, 0.8], look: [0.05, 3.3, 0.25] }, sounds: ['peg'] },
    // 8. the kill at real speed: low behind Grace's shoulder, the rack coming down at the lens
    { dur: 0.32, lens: 24, chain: [T.peg + 0.05, T.peg + 0.33], start: () => react(g, 'scream'), cam: { pos: [0.75, 1.15, -1.45], look: [0.1, 2.7, 0.0] }, to: { pos: [0.7, 1.1, -1.5], look: [0.2, 2.2, -0.2] }, move: 'in', shake: 0.01 },
    // 9. the instant before it lands, held at 4%: push into her face as the shadow covers it. Cut before contact.
    { dur: 1.4, lens: 50, zoom: 85, zoomIn: true, flash: 0.08, chain: [T.peg + 0.33, T.peg + 0.385], cam: { pos: [0.85, 1.55, -0.15], look: [0.33, 1.52, -0.9] }, to: { pos: [0.72, 1.55, -0.33], look: [0.33, 1.52, -0.9] }, move: 'linear', sounds: ['freeze'] },
    // 10. the death card, with her name
    { caption: '', card: { name: 'Grace', line: 'Floor 15, 11:14 PM', len: 'level', seed: 19, portrait: () => portraitOf(opts.renderer, g) } },
  ];
}

// The name the tower knows (src/tower-main.js drops the last shot and plays the rest when the save failed): the death,
// then Grace alive again.
export function kitchenPremonition(opts) {
  return [
    ...kitchenDeath(opts),
    { start: () => react(opts.mission.grace, 'calm', { seconds: 0.02 }), caption: 'It has not happened yet. Small beginnings grow. Stop this one while it is small.', voice: 'It has not happened yet. Stop me, if you can.', dur: 1.0, lens: 50, chain: [0, 0], cam: { pos: [0.95, 1.6, 0.45], look: [0.35, 1.5, -0.87] }, to: { pos: [0.85, 1.6, 0.35], look: [0.35, 1.5, -0.87] } },
  ];
}
