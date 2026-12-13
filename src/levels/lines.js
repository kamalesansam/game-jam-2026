// Every spoken line of a floor level in one list, for the voice tools (tools/banter-voice/make.py reads LINES).
// Any line in a level file may be one string or a list of variants: the level says them in turn (see `turn` below),
// and each variant gets its own file at /voices/<speaker>/<voiceKey(text)>.mp3.
// The hint lines (`hints[].say`) are left out: with src/story/banter.js in the build the leads' talk after a vision
// comes from there.
export const variants = (x) => (Array.isArray(x) ? x.flatMap(variants) : x ? [x] : []);

// one of a line's variants, the next one each time it is asked for
const turns = new Map();
export function turn(x) {
  if (!Array.isArray(x)) return x;
  const n = turns.get(x) || 0; turns.set(x, n + 1);
  return x[n % x.length];
}

export function linesOf(cfg) {
  const out = [], leads = ['sam', 'tanu'], duo = cfg.who?.id === 'partner', who = duo ? null : cfg.who?.id;   // in the finale the one in danger is the other lead
  const add = (speakers, x, mood) => { for (const text of variants(x)) for (const speaker of speakers) out.push({ speaker, text, mood, level: cfg.id }); };
  const K = cfg.talk;
  if (K && who) {
    add([who], K.open, 'calm');
    add(leads, K.good[0], 'calm'); add([who], K.good[1], 'calm');
    for (const [say, reply] of K.bad) { add(leads, say, 'scared'); add([who], reply, 'calm'); }
    for (const [say, reply] of K.ask || []) { add(leads, say, 'calm'); add([who], reply, 'calm'); }
  }
  for (const s of cfg.saves || []) add(leads, s.say, 'shaken');
  if (who || duo) for (const l of Object.values(cfg.text?.after || {})) add(duo ? leads : [who], l, duo ? 'shaken' : 'calm');
  return out;
}
