// What is said on the skywalk when a lead gets someone off the glass (skywalk-saves.js), all of it spoken. The lead never
// says the same thing twice running: every pool is walked in turn, and the people answer in their own voices, scared,
// each in their own way. Files: public/voices/<speaker>/<voiceKey(text)>.mp3, made by tools/banter-voice/make.py.
//
// Lines with {name} are said with the person's name in them (a file for each name).

export const PEOPLE = ['grace', 'joel', 'frank', 'claire', 'kid'];
export const NAMES = { grace: 'Grace', joel: 'Joel', frank: 'Frank', claire: 'Claire', kid: 'The boy' };

// a lead, bringing someone with them
export const COME = [
  '{name}! Come with me, the glass is cracking!',
  'Please, come with me. This whole thing is going to fall.',
  '{name}, move! Off the bridge, now!',
  'Don\'t ask, just follow me. Quickly!',
  'Come on, come on, this way! Stay right behind me.',
];
// to the boy: softer
export const COME_KID = [
  'Hey, buddy, give me your hand. We\'re going back inside.',
  'It\'s okay, it\'s okay. Come here, hold on to me.',
  'Hey, little man, stay with me, alright? Let\'s go.',
];
// a lead, leaving the people with them where they stand
export const WAIT = [
  'Wait here. Don\'t move.',
  'Stay right here, I\'ll come back for you.',
  'Okay, stop here. You\'re safe here for now.',
  'Hold on here. Don\'t go back out on the glass.',
];
// what each person says back: [when asked to come, when told to wait]
export const REPLY = {
  grace: [['What? Oh god... okay, I\'m coming!', 'Is it the storm? Alright, alright, go!', 'Lord help us. Lead the way, love.'],
    ['Don\'t be long, love.', 'Here? Alright... hurry back.']],
  joel: [['Wait, what\'s happening? Okay, okay, I\'m coming!', 'What? Alright, go, go, I\'m right behind you!', 'Is the floor moving? Oh no. Go!'],
    ['Here? Okay. Hurry, man.', 'Don\'t leave me here too long!']],
  frank: [['Bloody hell... right, lead the way.', 'What\'s going on? Alright, I\'m with you!', 'My knees aren\'t what they were, but go, I\'m coming!'],
    ['I\'m not going anywhere. Go.', 'Right. Be quick about it.']],
  claire: [['Oh my god. Okay, don\'t let go of me!', 'What do you mean it\'s falling? Fine, go, go!', 'I heard it crack. I heard it. Okay, I\'m coming!'],
    ['Please come back for me.', 'Okay. Okay. I\'ll stay right here.']],
  kid: [['I\'m sorry! I didn\'t mean to kick it!', 'Is it breaking? I\'m scared...', 'Okay... don\'t let go, please.'],
    ['Don\'t leave me!', 'Okay... I\'ll wait. Come back, okay?']],
};

const fill = (text, id) => text.replace('{name}', NAMES[id] || '');
// every line as it is spoken, with who says it and how hard the fear is pushed (make.py: shaken lines get the most)
export function allEscortLines() {
  const out = [];
  for (const lead of ['sam', 'tanu']) {
    for (const t of COME) for (const id of t.includes('{name}') ? PEOPLE.filter((p) => p !== 'kid') : [null]) out.push({ speaker: lead, text: fill(t, id), mood: 'urgent' });
    for (const t of [...COME_KID, ...WAIT]) out.push({ speaker: lead, text: t, mood: 'urgent' });
  }
  for (const id of PEOPLE) for (const t of REPLY[id].flat()) out.push({ speaker: id, text: t, mood: 'scared' });
  return out;
}

// Picks the next lines in turn. Counters per pool, so two screens that make the same calls say the same thing.
export function makeEscortLines() {
  const n = new Map();
  const next = (k, list) => { const i = n.get(k) || 0; n.set(k, i + 1); return list[i % list.length]; };
  return {
    // [lead's line, person's reply]
    come(id) {
      const lead = id === 'kid' ? next('kid', COME_KID) : fill(next('come', COME), id);
      return [lead, REPLY[id] ? next('c-' + id, REPLY[id][0]) : null];
    },
    wait(id) { return [next('wait', WAIT), REPLY[id] ? next('w-' + id, REPLY[id][1]) : null]; },
  };
}
