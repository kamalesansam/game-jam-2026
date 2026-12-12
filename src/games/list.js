// Every game on the picker (games.html). One line each: add a game by adding an entry.
// id: also the key in localStorage 'bat.worlds.won'. href: the page that plays it. thumb: a drawing in thumbs.js.
// tag: what kind of game it is. pitch: one sentence, the small thing and the big thing it sets off.
export const GAMES = [
  { id: 'domino', name: 'Domino city', tag: 'Physics puzzle', href: '/chain.html?w=domino', thumb: 'domino', pitch: 'A domino the size of a matchbox has to bring down a billboard.' },
  { id: 'flood', name: 'Leak to flood', tag: 'Physics puzzle', href: '/chain.html?w=flood', thumb: 'flood', pitch: 'One cork, one trickle, and a turbine that powers the block.' },
  { id: 'fuse', name: 'Spark and fuse', tag: 'Timing puzzle', href: '/chain.html?w=fuse', thumb: 'fuse', pitch: 'One match lights the whole fireworks show, in the right order.' },
  { id: 'duel', name: 'Deflect duel', tag: 'Action', href: '/duel.html', thumb: 'duel', pitch: 'Every hit makes the ball faster. Miss once and you are out.' },
  { id: 'ragdoll', name: 'Ragdoll lab', tag: 'Physics sandbox', href: '/lab.html', thumb: 'ragdoll', pitch: 'One steel ball decides where the test dummy lands.' },
  { id: 'story', name: 'Story', tag: 'Mystery', href: '/', thumb: 'story', pitch: 'The kitchen and the skywalk: stop the small thing before it becomes a disaster.', story: true },
];
