// What people remember. Everything is the same night: the skywalk at 11:10, then each of them a few minutes later on
// their own floor. So when the leads meet Grace, Joel, Frank, Claire or the boy again, they remember who pulled them off
// the glass, who left them waiting there, and what they were told, and they say so (lines below, all spoken).
//
// Kept in localStorage 'bat.memory' so it carries from one level's page to the next: { <person>: { by, waited, saved, told } }
//   by      'sam' | 'tanu': the lead who brought them off the glass (the last one who asked them to come)
//   waited  true: a lead left them standing on the skywalk ("Wait here")
//   told    what a lead said to them later (the kitchen: Grace's answers), keyed by kind
// The skywalk starts the night again, so playing it clears what it wrote.
//
// Levels 3 to 6: recall(id) gives the line a person greets the leads with, or null if they never met; say it before
// their usual opening line. againReply(id, 'warn' | 'future') is their answer to being warned again, or null.
// remember(id, patch) records anything new.

const KEY = 'bat.memory';
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const write = (m) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage off: they forget */ } };

export function memoryOf(id) { return read()[id] || null; }
export function remember(id, patch) { const m = read(); m[id] = { ...(m[id] || {}), ...patch }; write(m); }
export function forgetSkywalk() { write({}); }

const LEAD = { sam: 'Sam', tanu: 'Tanu' };
// [brought off the glass by a lead (with that lead's name), left waiting, both]
export const RECALL = {
  grace: {
    by: ['{lead}, love! You pulled me off that bridge not ten minutes ago. Please tell me nothing else is falling.',
      'You two again. I am still shaking from that skywalk. What is it now?'],
    waited: ['You left me standing out on that glass. Now you want to talk?'],
  },
  joel: {
    by: ['{lead}! You got me off that bridge. I owe you one, man. What are you doing down here?',
      'Hey, it is you two. I keep hearing that glass crack in my head.'],
    waited: ['You told me to wait out on that bridge and just left me there!'],
  },
  frank: {
    by: ['{lead}. You are the one who dragged me off that skywalk. Something else wrong, is it?',
      'You two. First the bridge, now my car park. Go on, what is it?'],
    waited: ['You had me waiting on that bridge like a lemon. What now?'],
  },
  claire: {
    by: ['{lead}? Oh thank god. You got me off that glass. I still cannot stop shaking.',
      'It is you two. If you are here, something is wrong again, isn\'t it?'],
    waited: ['You left me out there on the glass. I thought you weren\'t coming back.'],
  },
  kid: {
    by: ['{lead}! You held my hand on the bridge. I didn\'t mean to kick the stone, I promise.'],
    waited: ['You said to wait. I waited, like you said.'],
  },
};
// Warned again later in the night, after the bridge, they half believe the leads: the reply to the blunt warning
// ('warn': "X, the Y is going to fall on you!") and to "We saw the future." ('future'), in place of the usual brush-off.
export const AGAIN = {
  grace: { warn: 'First the bridge, now my rack? Alright... alright. Just let me finish this.',
    future: 'After that bridge? Alright, you have my attention. But this counter will not wipe itself.' },
  joel: { warn: 'After that bridge? Okay, you\'re freaking me out. Just let me finish this set.',
    future: 'You said something was wrong on the bridge too, and then it cracked. Okay. I\'m listening.' },
  frank: { warn: 'First the bridge, now this? Right. Let me finish my log and I\'ll look.',
    future: 'You saved my neck once tonight. Go on, I\'m listening, but make it quick.' },
  claire: { warn: 'Not again. Not after the glass. Okay... just let me finish this.',
    future: 'You knew about the bridge before it happened. How did you know?' },
};
export const GRACE_AGAIN = { run: AGAIN.grace.warn, future: AGAIN.grace.future };
// the reply when a person who met the leads on the skywalk is warned again; null when they never met (use the usual one)
export function againReply(id, kind) { return memoryOf(id)?.by ? AGAIN[id]?.[kind] || null : null; }

const fill = (t, lead) => t.replace('{lead}', LEAD[lead] || '');
const turns = new Map();
// the line a person greets the leads with, from what they remember; null when they never met on the skywalk
export function recall(id) {
  const m = memoryOf(id), r = RECALL[id];
  if (!m || !r) return null;
  const pool = m.waited && !m.saved ? r.waited : r.by;
  const i = turns.get(id) || 0; turns.set(id, i + 1);
  return fill(pool[i % pool.length], m.by);
}

// every remembered line, for the voice maker (tools/banter-voice/lines.mjs)
export function allMemoryLines() {
  const out = [];
  for (const [id, r] of Object.entries(RECALL)) for (const t of [...r.by, ...r.waited]) {
    for (const lead of t.includes('{lead}') ? ['sam', 'tanu'] : [null]) out.push({ speaker: id, text: fill(t, lead), mood: 'scared' });
  }
  for (const [id, a] of Object.entries(AGAIN)) for (const t of Object.values(a)) out.push({ speaker: id, text: t, mood: 'scared' });
  return out;
}
