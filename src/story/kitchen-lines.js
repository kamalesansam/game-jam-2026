// Talking to Grace in the kitchen (kitchen-talk.js), every line spoken and each said more than one way: the lead's
// answers have a few wordings, and Grace answers each a different way every time. The first wording of each is the
// original (teammate t4nu's, voiced with ElevenLabs); the rest are voiced by tools/banter-voice/make.py.
export const OPEN = ['You two again? Kitchen is closed, loves.', 'That cold pipe has been sweating all week. Drip, drip, drip.',
  'Someone left the skillet right on the edge again.', 'Hear that rack creak? Ever since the storm started.'];
// [the lead's wordings, Grace's answers]
export const ANSWERS = [
  [['Grace, run! The pot rack is going to fall on you!', 'Grace, please, get away from that rack, it\'s coming down!'],
    ['Very funny. I have a counter to finish.', 'Oh, stop it. You nearly gave me a heart attack.', 'Pull the other one, love. I\'m busy.']],
  [['Nothing. Sorry, carry on.', 'Sorry, never mind. It\'s nothing.'],
    ['Then stop hovering, I am nearly done.', 'Well, you look like you\'ve seen a ghost.']],
  [['Can you make us a coffee before you go?', 'Any chance of a coffee, Grace?'],
    ['Machine is off for the night, sorry.', 'At this hour? The machine\'s already off, loves.']],
  [['We saw the future. You are in danger.', 'Grace, I know how this sounds, but something terrible is about to happen here.'],
    ['You two have been watching too many films.', 'Is this one of those internet pranks?']],
];
// the one that moves her: a real reason to leave the mat
export const GOOD = [['Grace, the front door is banging open in the wind. Could you check it before the rain gets in?', 'Grace, the front door\'s blown open. The rain is pouring in!'],
  ['Oh, not again. Thanks, love, I will go and shut it.', 'Oh, for heaven\'s sake. Right, I\'m going.']];

// asking her what she has seen (owner, 13 Dec): each question once, and what she says goes in the leads' notebook
// (src/ui/clues.js). Her answers point at the chain without knowing it: the sweating pipe over the power strip, the
// skillet, the steam lever and the breaker, the pot rack over her mat.
export const ASK = [
  ['Seen anything strange in here tonight, Grace?', 'That cold pipe over the counter has been sweating all week. It drips right by the power strip. I keep meaning to unplug it.'],
  ['Has anything in here been playing up?', 'The steam lever on the coffee machine sticks open, and the breaker box by the door trips late if it trips at all.'],
  ['Where do you stand when you close up?', 'On my mat, under the pot rack. It has creaked since the storm started, but that peg has held for years.'],
];

export function allKitchenLines() {
  const out = [];
  for (const [lead, grace] of ASK) { for (const s of ['sam', 'tanu']) out.push({ speaker: s, text: lead, mood: 'calm' }); out.push({ speaker: 'grace', text: grace, mood: 'calm' }); }
  for (const [leads, grace] of [...ANSWERS, GOOD]) {
    for (const t of leads) for (const s of ['sam', 'tanu']) out.push({ speaker: s, text: t, mood: 'urgent' });
    for (const t of grace) out.push({ speaker: 'grace', text: t, mood: 'calm' });
  }
  return out;
}
