// The save moment: what the screen does when somebody is saved. One beat, the same on every level
// (docs/superpowers/specs/2026-12-12-ending-and-save-moments-design.md, part 1):
//   0.0  the miss: the world drops to a fifth of its speed, the music falls away, one heartbeat
//   0.0  to 1.6  what would have been: a close, low shot of the thing that did not kill them
//   1.6  to 2.5  they turn: a whip to the person, a gasp, then a breath out; the world comes back to speed
//   2.5  the thread card (threadcard.js): the word SAVED
//   then the room comes back with the reward over it (praise.js) and the tally of six faces (tally.js)
// A level makes one with makeSaveBeat({ play, camera }), calls run() when the save lands, and multiplies its own
// clock by step(dt) on every fixed step while beat.active. Space or Enter skips to the tally.
import { sound } from '../engine/sound.js';
import { music } from '../engine/music.js';
import { makeThreadCard, preloadPortraits } from './threadcard.js';
import { makeTally, mark } from './tally.js';
import { makePraise } from './praise.js';
import { personal } from '../net/player.js';   // "You saved Grace" reads "Riya saved Grace" for a player who gave a name

const SLOW = 0.2, MISS = 1.6, TURN = 0.9, WHIP = 0.28;
const ease = (k) => k * k * (3 - 2 * k), clamp = (x) => Math.min(1, Math.max(0, x));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

export function makeSaveBeat({ play, camera }) {
  preloadPortraits();
  const card = makeThreadCard(), tally = makeTally(), praise = makePraise();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cur = null;

  // a shot of the person: in front of them and a little to the side the camera is already on, close, at their eye line
  function faceShot(actor, turnTo) {
    const p = actor.pos, h = actor.height || 1.7, f = turnTo ? Math.atan2(turnTo[0] - p.x, turnTo[1] - p.z) : actor.facing || 0;
    const side = Math.sign(Math.sin(Math.atan2(camera.position.x - p.x, camera.position.z - p.z) - f)) || 1, a = f + side * 0.55;
    return { pos: [p.x + Math.sin(a) * 1.35, h * 0.95, p.z + Math.cos(a) * 1.35], look: [p.x, h * 0.93, p.z] };
  }
  function finish() {
    const c = cur; if (!c) return; cur = null;
    card.hide(); music.duck('save', false);
    play.cinema = c.before.cinema; camera.fov = c.before.fov; camera.updateProjectionMatrix();
    // the reward (src/ui/praise.js): "YOU SAVED / GRACE" in light, with the faces under it
    const m = /^(.+ saved)\s+(.+)$/i.exec(c.line || '');
    praise.show({ ...(c.praise || (m ? { kicker: m[1], hero: m[2] } : { kicker: '', hero: c.line || c.name })), end: c.after });
    tally.show(c.id, praise.secs + 0.5);
    if (c.done) c.done();
  }

  return {
    card, tally, praise,
    get active() { return !!cur; },
    // id: who (their portrait and their place in the tally); actor: the person in the room (may be null);
    // miss: { pos, look } the shot of what would have killed them (null: straight to the person);
    // turnTo: [x, z] what they turn to look at once it has missed them (the level leaves the actor alone while beat.active);
    // praise: { kicker, hero } for the reward that follows the card (default: read from a "You saved X" line);
    // done(): the card has gone and the reward is up (it stays praise.secs); after(): the reward has gone too.
    run({ id, actor = null, name, time = '', line = '', miss = null, turnTo = null, praise: words = null, done = null, after = null }) {
      if (cur) finish();
      mark(id, time);
      line = personal(line); if (words) words = { ...words, kicker: personal(words.kicker) };
      cur = { id, actor, name, time, line, miss, turnTo, praise: words, done, after, t: 0, stage: 'miss', before: { cinema: play.cinema, fov: camera.fov }, face: null, carded: false };
      music.duck('save', true); sound.play('heartbeat');
      if (reduced.matches || !miss) cur.t = MISS;   // no slow shot: straight to the person, then the card
      else { play.cinema = miss; camera.fov = 36; camera.updateProjectionMatrix(); }
    },
    // the level moved on by itself (a restart, the host's word): drop the beat without its result
    stop() {
      const c = cur; cur = null;
      if (c) { card.hide(); music.duck('save', false); play.cinema = c.before.cinema; camera.fov = c.before.fov; camera.updateProjectionMatrix(); }
      praise.hide(true); tally.hide();
    },
    // call on every fixed step with the real dt: returns how fast the level's own clock should run (1 when idle)
    step(dt) {
      const c = cur; if (!c) return 1;
      const t0 = c.t; c.t += dt;
      if (c.t > 0.4 && (play.input.hit('Space') || play.input.hit('Enter'))) { finish(); return 1; }
      if (t0 < 0.8 && c.t >= 0.8) sound.play('heartbeat');
      if (c.actor && c.turnTo && c.t > MISS - 0.5 && c.t < MISS + TURN + 1) c.actor.face(c.turnTo[0], c.turnTo[1], dt);
      if (c.t < MISS) return SLOW;
      if (c.t < MISS + TURN) {
        if (!c.face) {
          c.face = c.actor ? faceShot(c.actor, c.turnTo) : (c.miss || play.cinema);
          c.from = c.miss || c.face;
          if (c.actor) window.dispatchEvent(new CustomEvent('bat:react', { detail: { actor: c.actor, expression: 'gasp', secs: 0.9 } }));
        }
        const k = ease(clamp((c.t - MISS) / WHIP));
        if (c.face) play.cinema = { pos: mix(c.from.pos, c.face.pos, k), look: mix(c.from.look, c.face.look, k) };
        camera.fov = 36 + 4 * k; camera.updateProjectionMatrix();
        return SLOW + (1 - SLOW) * ease(clamp((c.t - MISS) / TURN));
      }
      if (!c.carded) {
        c.carded = true;
        if (c.actor) window.dispatchEvent(new CustomEvent('bat:react', { detail: { actor: c.actor, expression: 'calm', secs: 2.5 } }));
        card.show({ id: c.id, name: c.name, line: c.line, reduced: reduced.matches, seed: c.id.length * 13 + 5 });
      }
      if (!card.tick(dt)) finish();
      return 1;
    },
  };
}
