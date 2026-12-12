// Writes the voice files from by-a-thread-voices.json (made by voices.html) into public/.
//   node tools/unpack-voices.mjs <path to by-a-thread-voices.json>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const src = process.argv[2];
if (!src) { console.error('Give the path to by-a-thread-voices.json.'); process.exit(1); }
const files = JSON.parse(readFileSync(src, 'utf8'));
for (const [path, data] of Object.entries(files)) {
  if (!/^voices\/[a-z]+\/[a-z0-9-]+\.mp3$/.test(path)) { console.error('skipped', path); continue; }
  const out = fileURLToPath(new URL(`../public/${path}`, import.meta.url));
  mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, Buffer.from(data, 'base64'));
}
console.log(`${Object.keys(files).length} voice files written to public/voices.`);
