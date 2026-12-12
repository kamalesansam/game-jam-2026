// prints every line make.py voices, as JSON [{ speaker, text, mood }]: the talk after a vision (banter.js), getting
// people off the skywalk (escort-lines.js) and talking to Grace (kitchen-lines.js)
import { ALL_LINES, VISIONS } from '../../src/story/banter.js';
import { allEscortLines } from '../../src/story/escort-lines.js';
import { allKitchenLines } from '../../src/story/kitchen-lines.js';
import { allMemoryLines } from '../../src/story/memory.js';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../src/story/banter.js', import.meta.url), 'utf8');
const seer = new Set([...src.matchAll(/seer: '([^']+)'/g)].map((m) => m[1]).concat(Object.values(VISIONS).map((v) => v[0])));
const banter = ['sam', 'tanu'].flatMap((speaker) => ALL_LINES.map((text) => ({ speaker, text, mood: seer.has(text) ? 'shaken' : 'urgent' })));
const tag = (src) => (l) => ({ ...l, src });
console.log(JSON.stringify([...banter.map(tag('banter')), ...allEscortLines().map(tag('escort')), ...allKitchenLines().map(tag('kitchen')), ...allMemoryLines().map(tag('memory'))]));
