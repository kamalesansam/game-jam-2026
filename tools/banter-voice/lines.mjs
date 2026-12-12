// prints the banter lines as JSON [{ text, shaken }] for make.py: shaken = said by the one who saw the vision
import { VISIONS } from '../../src/story/banter.js';
import * as b from '../../src/story/banter.js';
const src = (await import('node:fs')).readFileSync(new URL('../../src/story/banter.js', import.meta.url), 'utf8');
const seer = new Set([...src.matchAll(/seer: '([^']+)'/g)].map((m) => m[1]).concat(Object.values(VISIONS).map((v) => v[0])));
console.log(JSON.stringify(b.ALL_LINES.map((text) => ({ text, shaken: seer.has(text) }))));
