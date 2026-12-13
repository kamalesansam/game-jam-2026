// What the two leads say to each other the moment a vision lets go of one of them. The one who saw it comes out of it
// shaken ("Oh my god... I just saw something."), the other asks, the one who saw it says what they saw, and the other
// says where to look. Every level's visions and hints end with it: the skywalk premonition (level 1), the kitchen's
// (level 2), each of the tower's visions and the hints of levels 3 to 5, keyed '<level>:<vision>'.
//
// afterVision(talk, { seer, partner, key }) queues the exchange on a talk from makeTalk (talk.js), so the words are the
// same lobby-style bubbles as every other line, and each line plays its voice from public/voices/<sam|tanu>/<key>.mp3.
// Both leads have every line in their own voice (tools/banter-voice/make.py), so either can be the one who saw it.
// In co-op both screens run the same exchange: pass the host's lead as seer on both, so the same person is shaken on
// each screen. The openers are picked by how many visions this page has shown, not at random, so the two screens agree.
//
// Each line also asks for a face: window event 'bat:react' { actor, expression, secs } (src/engine/react.js eases the
// face into it and back to calm), and for a front shot of whoever says it: window event 'bat:talkcam' (the camera comes
// round in front of the speaker, src/cinema/talk-cam.js). Nothing listens on a page without them, and nothing breaks.

// the first vision of a level, then every one after it
const OPEN = { seer: 'Oh my god... I just saw something.', partner: 'What? What did you see?' };
const AGAIN = [
  { seer: 'No, no, no. It is happening again.', partner: 'Okay, breathe. What was it this time?' },
  { seer: 'Oh my god, I saw it again!', partner: 'Again? Tell me. What did you see?' },
];

// [what the one who saw it says they saw, where the other says to look]
export const VISIONS = {
  // level 1: the whole death, the skywalk coming down
  'skywalk:premo': ['That kid\'s pebble cracks the glass. The bolt snaps, the span tilts, and everyone on it slides off.',
    'Then we get them off the glass, now. Start with the people nearest the crack.'],
  // level 2: the kitchen
  'kitchen:premo': ['A drip off the cold pipe. Sparks by the counter. And the pot rack, straining right over Grace.',
    'Then it starts with that drip. Look under the pipe, and at what is plugged in below it.'],
  // the tower: Grace's round, one vision at a time, each showing more (src/tower-main.js visionShots)
  'tower:bead': ['A drop of water, swelling on a pipe. And a clock. Eleven fourteen.',
    'Somewhere with pipes. A kitchen, maybe. We check every floor.'],
  'tower:hum': ['Sparks. At a grey box, low on a wall.', 'A grey box... a power strip? Look for one sitting near water.'],
  'tower:steam': ['Steam, blasting out against copper.', 'Copper pots. That is a kitchen. The cafe, floor fifteen.'],
  'tower:copper': ['Copper pans, swinging on a rack. Something is giving way.', 'A pot rack. Get to the cafe kitchen, and see who works under it.'],
  'tower:strip': ['The drop! It lands right on a live power strip.', 'Then switch that strip off, or catch the drip before it falls.'],
  'tower:room': ['It is Grace. In the kitchen, at her counter. She is the one!', 'Then we go to Grace. Get her away from that counter, now.'],
  // level 3: the gym, Joel
  'gym:collar': ['A spring collar, lying on the floor by a bench.', 'A collar belongs on the end of a bar. Find the bar it fell off.'],
  'gym:plates': ['Plates on a bar with no collar. They were creeping out.', 'Someone is benching with a bare sleeve. Find that bar.'],
  'gym:arms': ['The safety arms on a rack, right down in the lowest hole.', 'Then nothing catches the bar if it drops. Raise those arms.'],
  'gym:phone': ['A phone on the floor, lighting up beside someone\'s head.', 'Whoever is under that bar will turn to look. Move the phone.'],
  'gym:room': ['It is Joel. Benching in the rack, all alone.', 'Then talk Joel off that bench. Now.'],
  // level 4: the car park, Frank
  'carpark:flask': ['A steel flask, rolling down concrete steps.', 'Concrete steps... the car park. Let\'s go down.'],
  'carpark:trolley': ['A trolley at the bottom of the ramp, one wheel turned.', 'Wheel that trolley away from the ramp.'],
  'carpark:valve': ['Water, sheeting across the floor from a red valve.', 'Find the red valve. Look where the water runs.'],
  'carpark:chock': ['A wheel chock, skating out from under a van.', 'Check the van\'s tyre. Kick that chock back in square.'],
  'carpark:arm': ['The barrier arm, snapping straight up.', 'The barrier has a manual lock by the booth. Throw it.'],
  'carpark:sign': ['A steel PARK sign, swinging on one bracket.', 'Look up. Find the sign that is hanging loose.'],
  'carpark:room': ['It is Frank. In his booth, writing his log.', 'Then get Frank out of that booth.'],
  // level 5: the studio, Claire
  'studio:coaster': ['A cork coaster, hanging half off the edge of the bar.', 'Check the bar. Take that coaster off before it falls.'],
  'studio:panel': ['A floor panel by the bar, lighting up.', 'Something is live under the floor by the bar. Look there.'],
  'studio:blinds': ['Five blinds, running down the glass.', 'The blinds. Pull the last one\'s stop cord.'],
  'studio:steam': ['Boiling water, pouring over an ice bucket.', 'The boiling tap. Shut its lever off.'],
  'studio:hook': ['A chain hoist hook with no latch, jumping on its eye.', 'What is under that hoist? Look up, then down.'],
  'studio:room': ['It is Claire. At the low table, right under the hoist.', 'Then talk Claire away from that table.'],
  // level 6: the west landing, the two of them, where the span was
  'landing:cap': ['A bolt cap. Loose on the floor, right by the lift doors.', 'Something that small... find it. Pick it up before anything moves it.'],
  'landing:drain': ['The drain along the edge. Everything the rain brings goes down it.', 'Then nothing can block that drain. Check what is lying near it.'],
  'landing:feed': ['A cable from the arch. Torn, and the bare end is lying on the drain.', 'It is still live. Find the breaker panel and kill that feed.'],
  'landing:sign': ['The wet floor sign. Sliding, with nothing holding it down.', 'If that floor floods, nothing will grip. Keep away from the edge.'],
  'landing:stub': ['What is left of the handrail. It hangs low, and the sleeve is off the joint.', 'Slide that sleeve back home before anyone puts weight on it.'],
  'landing:room': ['It is us. Both of us. Right here, at the edge.', 'Then this time we save each other. Stay with me.'],
};

// every line a lead can say here, for the voice maker (tools/banter-voice/make.py reads them with node)
export const ALL_LINES = [OPEN.seer, OPEN.partner, ...AGAIN.flatMap((a) => [a.seer, a.partner]), ...Object.values(VISIONS).flat()];

import { alone, isAbsent } from '../engine/alone.js';

const shown = new Map();   // level -> visions this page has shown
let exchanges = 0;

const react = (actor, expression, secs) => window.dispatchEvent(new CustomEvent('bat:react', { detail: { actor, expression, secs } }));

// The exchange after a vision. key: '<level>:<vision>' (an unknown key still gets the shaken opener and the question).
// pin: the words go to the bottom of the screen as subtitles instead of over heads (the tower, where the lead can walk
// into another floor's scene mid-sentence, or is the camera in the lift). Returns false when there is nobody to say it.
export function afterVision(talk, { seer, partner, key, pin = false }) {
  if (!talk || !seer || !partner) return false;
  // solo, one lead (src/engine/alone.js): your lead saw it, and tells you what it was and where to look
  if (alone() && isAbsent(seer)) [seer, partner] = [partner, seer];
  const solo1 = alone() && isAbsent(partner);
  const level = String(key).split(':')[0], n = shown.get(level) || 0;
  shown.set(level, n + 1);
  const o = n === 0 ? OPEN : AGAIN[(n - 1) % AGAIN.length], v = VISIONS[key];
  // a speaker talk.js cannot place on screen is said as a subtitle: same name, same voice, no bubble over a head
  const sub = (a) => (pin ? { id: a.id, root: { visible: false, position: a.root.position } } : a);
  const S = sub(seer), P = sub(partner);
  // Each line asks for a face, and for the camera to come round in front of whoever says it, so their reaction is seen
  // (owner, 13 Dec; src/cinema/talk-cam.js does it on pages that made one): every line after the premonition, the first
  // three after a hint, the last one (where to look) back in the game. ex tells one exchange from the next.
  const ex = (exchanges += 1), every = /:premo$/.test(String(key));
  const line = (actor0, text, expression, i) => { const actor = solo1 ? seer : actor0; return [actor === seer ? S : P, text, { on: (secs) => {
    react(actor, expression, secs);
    window.dispatchEvent(new CustomEvent('bat:talkcam', { detail: { actor, other: actor === seer ? partner : seer, text, talk, secs, front: every || i < 3, ex } }));
  } }]; };
  const lines = solo1 ? [line(seer, o.seer, 'gasp', 0)] : [line(seer, o.seer, 'gasp', 0), line(partner, o.partner, 'fear', 1)];
  if (v) lines.push(line(seer, v[0], 'fear', 2), line(partner, v[1], 'calm', 3));
  talk.say(lines, { interrupt: true });
  return true;
}
// a new run of a level starts its openers from the top ("Oh my god... I just saw something.")
export function resetVisions(level) { if (level) shown.delete(level); else shown.clear(); }
