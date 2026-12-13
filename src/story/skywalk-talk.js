import { makeTalk } from './talk.js';
import { captionTrack } from './captions.js';
import { deathTrack } from './death.js';
import { afterVision } from './banter.js';
import { forgetSkywalk } from './memory.js';

// What the leads say on the skywalk (level 1), and the captions under its opening premonition. Lines, voices and
// captions are teammate t4nu's (branch tx4nu-voice, src/levels/skywalk1.js and skywalk1-shots.js), fitted to this
// film: the captions are timed on the chain clock, not on shots, so they stay with the picture when the shots are recut.
// They stay up over the death cards (a freeze frame keeps its subtitle), which is what gives every line time to be read.
// Two voice lines were cut to their first or last sentence to match this level: on this span the strangers are not
// saved, so "Then we get everyone off the glass." and "All of us." are left out. The level starts with the danger two
// seconds away, so the only line then is the one that helps: send your partner to the door button.
// b: the boy's beats on the chain clock (src/levels/skywalk1.js): his dribble starts, he goes through the tower door,
// the stone comes down on the glass, and your eyes go in (the vision). Without them, the old walk-on.
const opening = (T, b) => [
  ...(b ? [
    // the real world: no Premonition tag over these
    [-99, '11:10 PM. Floor 24. A boy kicks a pebble round the lift lobby.', ''],
    [b.door - 1.2, 'He takes it out onto the glass skywalk.', ''],
    [-0.7, 'One hard kick. It comes down on the glass.', ''],
    [T.crack, 'A hairline crack. Nobody sees it but you.', ''],
  ] : [
    [-99, '11:10 PM. The glass skywalk, 24 floors up.'],
    [-2.4, 'A boy runs out of the lift lobby, kicking a pebble along.'],
    [-0.7, 'One hard kick. It hits the glass by the floor bolt.'],
    [0.0, 'The pane settles onto it. Ping. A hairline crack.'],
  ]),
  // the vision: every line names its own tag, so a line that makes room for Death cannot leave the tag off
  ...[
    [T.bolt, 'The bolt shears. The light strip swings down.'],
    [T.power, 'The power cuts. The east door locks.'],
    [T.brace, 'A cross brace springs loose.'],
    [T.rail - 0.6, 'You two are trapped at the door.'],
    [T.rail, 'The handrail tears out of its posts.'],
    [T.rib, 'The roof rib splice gives.'],
    [T.bearing, 'Then the bearing. The floor tilts. Everything slides.'],
    [T.partner, 'Your partner.'],
    [T.you, 'And you. All of it from one pebble.'],
  ].map((row) => (b ? [...row, 'Premonition'] : row)),
];
// What Death whispers over the opening, in its own voice (death.js): the villain, sure of itself. The captions above stay
// the narration. Few lines, short, at the moments the film gives them room. With the boy's opening, Death speaks only
// once the vision has begun: the lobby, the run and the crack are the real world.
const deathLines = (T, b) => [
  [b ? b.vision : -99, 'Ten past eleven. I am already here.'],
  [b ? b.vision + 0.1 : -2.4, 'One pebble. That is all I ever need.'],
  [T.rail - 0.6, 'No one leaves.'],
  [T.partner - 0.3, 'Your partner first.'],
  [T.you, 'Then you.'],
];
const LINES = {
  live: (p, q) => [[q, 'Send me to the door button.']],
  sent: (p) => [[p, 'Go!']],
  won: (p, q) => [[q, 'We made it.'], [p, 'Because we saw the pebble first.']],
};

export function makeSkywalkTalk({ camera, st, T, player, partner, seerIsMe = () => true, boy = null }) {
  const talk = makeTalk(camera);
  talk.show(false);
  const track = captionTrack(opening(T, boy)), deathSays = deathTrack(deathLines(T, boy));
  let film = false, spoke = false, sent = false, held = false, was = 'off';
  return {
    talk,
    lines: opening(T, boy),
    start() { talk.show(true); spoke = false; },
    stop() { if (film) { track.stop(); deathSays.stop(); } film = false; talk.show(false); },
    // a phase of the level begins (after the level has set it up)
    enter(phase) {
      const prev = was; was = phase;
      if (film && phase !== 'premo') { film = false; track.stop(); deathSays.stop(phase === 'title' ? 1.2 : 0.25); }
      if (phase === 'premo') { talk.stop(); film = true; track.start(st.t); deathSays.start(st.t); }
      if (phase === 'title') talk.stop();
      // back at the crack after the premonition: the lead who saw it comes out of it shaken and tells the other (banter.js).
      // In co-op the host's lead is the one who saw it, on both screens. A run sent back to the crack by a death does not.
      if (phase === 'before' && ['premo', 'title', 'wait'].includes(prev)) {
        const me = seerIsMe();
        forgetSkywalk();   // a new night: nobody has met the leads yet (memory.js)
        afterVision(talk, { seer: me ? player : partner, partner: me ? partner : player, key: 'skywalk:premo' });
      }
      if (phase === 'live') {
        talk.stop(); sent = false;
        if (!spoke) { spoke = true; talk.say(LINES.live(player, partner)); }
      }
      if (phase === 'won') talk.say(LINES.won(player, partner), { interrupt: true });
    },
    // once a frame, real seconds
    frame(dt) {
      // the vision is over (the white flash, or the way out through the lead's eyes): its line is out of sight, so the
      // word "Premonition" never sits on the real world
      if (film) { track.tick(st.t, dt, (st.whiteT !== null && st.whiteT !== undefined) || st.wake != null); deathSays.tick(st.t); }
      // sending your partner to the door button, the first time in a run: "Go!"
      if (st.phase === 'live' && st.sent && !sent) { sent = true; talk.say(LINES.sent(player), { next: true }); }
      // a paused level holds the line where it is, voice and all
      if (!!st.paused !== held) { held = !!st.paused; talk.pause(held); }
      if (!held) talk.tick(dt);
    },
  };
}
