import { makeTalk } from './talk.js';
import { afterVision } from './banter.js';
import { OPEN, ANSWERS, GOOD, ASK } from './kitchen-lines.js';
import { notebook } from '../ui/clues.js';
import { sawTalk, inHunt } from '../hunt/hunt.js';
import { recall, memoryOf, remember, GRACE_AGAIN } from './memory.js';

// What people say in the kitchen (level 2), and talking to Grace. The lines and voices are teammate t4nu's (branch
// tx4nu-voice, src/missions/kitchen1.js); t4nu's mini missions there (sugar cubes, carrying, coins, talking Grace off her
// mat) are not part of this game. Talking to Grace is for listening: what she mutters while she closes up points at the
// chain. One answer moves her: a real reason to go and check the front door (GRACE.good), which takes her off the
// mat before the rack comes down (kitchen-saves.js). You can talk to her while you plan (the 40 seconds before the chain).
const LINES = {
  go: (p, q) => [[q, 'Go!']],
  saved: (p, q, g) => [[g, 'Huh. Quiet night for once.'], [p, 'Close one.'], [q, 'Next time, we catch it sooner.'], [p, 'One drop. Something that small started all of it.']],
  miss: (p, q) => [[q, 'Too late. The thread got through.'], [p, 'Again. This time we stop it small.']],
};
// the lines and their other wordings: kitchen-lines.js
const GRACE = { open: OPEN, answers: ANSWERS, good: GOOD };
const NEAR = 1.6, AWAY = 2.4, FACING = Math.PI / 3;
const KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];

export function makeKitchenTalk({ camera, hud, player, partner, grace, banter = true, seerIsMe = () => true, onGood = () => {} }) {
  const talk = makeTalk(camera);
  talk.show(false);
  const box = document.createElement('div'); box.id = 'choice'; box.hidden = true;
  document.body.appendChild(box);
  const st = { chat: null, n: 0, said: [], was: 'off', asked: new Set() };
  // each answer is said a different way each time, and so is what Grace says back
  const turn = new Map();
  const pick = (list) => { const i = turn.get(list) || 0; turn.set(list, i + 1); return list[i % list.length]; };
  const head = [0, 0, 0];
  const dist = () => Math.hypot(grace.pos.x - player.pos.x, grace.pos.z - player.pos.z);
  const facing = () => {
    let d = Math.atan2(grace.pos.x - player.pos.x, grace.pos.z - player.pos.z) - player.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) <= FACING;
  };
  const near = () => dist() <= NEAR && facing();

  function open() {
    // the first time, she remembers the skywalk if the leads met her there (memory.js); then her usual lines
    const line = (st.n === 0 && recall('grace')) || GRACE.open[st.n % GRACE.open.length]; st.n += 1;
    // three of the four answers, in a new order each time
    // two of the wrong answers and the one that moves her, in a new order each time
    // and the questions not asked yet (up to two, in order), before the rest: four answers in all
    // in the hunt the lead can tell her the vision, and she says where it could be (src/hunt/hunt.js)
    let saw = null;
    if (inHunt()) { try { saw = sawTalk('grace'); } catch { saw = null; } }
    const seen = saw && !st.asked.has(saw.say) ? [[[saw.say], [saw.reply], 'ask', saw.say]] : [];
    const asks = ASK.filter((a) => !st.asked.has(a)).slice(0, seen.length ? 1 : 2).map((a) => [[a[0]], [a[1]], 'ask']);
    const options = [...seen, ...asks, ...[...GRACE.answers.slice().sort(() => Math.random() - 0.5).slice(0, Math.max(1, 3 - seen.length - asks.length)), GRACE.good].sort(() => Math.random() - 0.5)];
    st.chat = { options };
    talk.say([[grace, line, { secs: 30 }]], { interrupt: true });
    st.chat.words = options.map(([mine]) => pick(mine));
    box.replaceChildren(...st.chat.words.map((text, i) => {
      const p = document.createElement('p'), k = document.createElement('kbd');
      k.textContent = String(i + 1); p.append(k, text); return p;
    }));
    box.hidden = false;
  }
  // E again ends the talk: her line goes with the answers. Walking apart (either of you) only puts the answers away;
  // she finishes what she is saying, so a hint is never cut off halfway (see step).
  function close(quiet = true) { if (!st.chat) return; st.chat = null; box.hidden = true; if (quiet) talk.stop(); }
  function answer(i) {
    const o = st.chat && st.chat.options[i], mine = st.chat && st.chat.words[i];
    if (!o) return;
    close(false);
    if (o[2] === 'ask') {   // a question: she answers, and it goes in the notebook
      const a = ASK.find((x) => x[0] === mine);
      if (a) st.asked.add(a);
      if (o[3]) st.asked.add(o[3]);   // the vision, told once
      talk.say([[player, mine], [grace, o[1][0], { secs: Math.min(9, 1.6 + o[1][0].length * 0.06) }]], { interrupt: true });   // longer than a passing line: it is read
      notebook.add('Grace, the cafe kitchen', o[1][0]);
      return;
    }
    // warned again after the bridge, she half believes them (memory.js)
    const again = memoryOf('grace')?.by && (o === GRACE.answers[0] ? GRACE_AGAIN.run : o === GRACE.answers[3] ? GRACE_AGAIN.future : null);
    talk.say([[player, mine], [grace, again || pick(o[1])]], { interrupt: true });
    remember('grace', { told: { ...(memoryOf('grace')?.told || {}), [GRACE.answers.indexOf(o) >= 0 ? 'a' + GRACE.answers.indexOf(o) : 'door']: player.id } });
    if (o === GRACE.good) onGood();
  }

  return {
    talk, st,
    get open() { return !!st.chat; },
    start() { talk.show(true); close(); st.n = 0; },
    stop() { close(); talk.show(false); hud.unlabel('grace'); },
    pause(on) { talk.pause(on); },
    // a phase of the level begins
    enter(phase) {
      const prev = st.was; st.was = phase;
      close(false); hud.unlabel('grace');
      if (phase === 'card' || phase === 'read') talk.stop();
      // out of the premonition and its title card: the lead who saw it is shaken and tells the other (banter.js). In co-op
      // the host's lead saw it, on both screens. Not in the tower, which has its own visions, nor after a miss.
      if (phase === 'read' && (prev === 'card' || prev === 'wait') && banter) {
        const me = seerIsMe();
        afterVision(talk, { seer: me ? player : partner, partner: me ? partner : player, key: 'kitchen:premo' });
      }
      if (phase === 'live') talk.say(LINES.go(player, partner), { interrupt: true });
      if (phase === 'saved') talk.say(LINES.saved(player, partner, grace), { interrupt: true });
      if (phase === 'miss') talk.say(LINES.miss(player, partner), { interrupt: true });
    },
    // one fixed step while the level runs; true when the key was used here (E talks, 1 to 3 answer)
    step(input, phase) {
      if (phase !== 'read') return false;
      if (st.chat) {
        for (const [i, code] of KEYS.entries()) if (input.hit(code)) { answer(i); return true; }
        if (dist() > AWAY) { close(false); talk.settle(); }
      }
      if (input.hit('KeyE') && near()) { if (st.chat) close(); else open(); return true; }
      return false;
    },
    // once a frame: bubbles follow the people; a label over Grace when she is close enough to talk to
    frame(dt, phase, paused) {
      if (!paused) talk.tick(dt);
      if (phase === 'read' && !paused && !st.chat && !talk.busy && near()) {
        head[0] = grace.pos.x; head[1] = grace.height + 0.12; head[2] = grace.pos.z;
      }   // the prompt over her is the level's (src/ui/prompt.js)
      hud.unlabel('grace');
    },
  };
}
