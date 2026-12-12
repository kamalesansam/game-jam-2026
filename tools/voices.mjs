// Makes the character voice files with ElevenLabs (AI voices: declare this in the jam's AI disclosure).
//   ELEVENLABS_API_KEY=sk_... node tools/voices.mjs          make every line that has no file yet
//   ELEVENLABS_API_KEY=sk_... node tools/voices.mjs --all    make them all again
// Lines come from src/story/voice-lines.json; files go to public/voices/<speaker>/<key>.mp3, which talk.js plays.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { voiceKey } from '../src/story/voice-key.js';

// premade ElevenLabs voices; change the ids here to recast a character
const VOICES = {
  sam: { id: 'TX3LPaxmHKxFdv7VOQHJ', name: 'Liam' },      // young man, warm
  tanu: { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah' },    // young woman, soft
  grace: { id: 'pFZP5JQG7iQjIQuC4Bku', name: 'Lily' },    // older woman, British
};
const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error('Set ELEVENLABS_API_KEY first.'); process.exit(1); }
const all = process.argv.includes('--all');
const lines = JSON.parse(readFileSync(new URL('../src/story/voice-lines.json', import.meta.url)));
let made = 0;
for (const { speaker, text } of lines) {
  const v = VOICES[speaker]; if (!v) continue;
  const dir = new URL(`../public/voices/${speaker}/`, import.meta.url); mkdirSync(dir, { recursive: true });
  const file = new URL(`${voiceKey(text)}.mp3`, dir);
  if (!all && existsSync(file)) continue;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v.id}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } }),
  });
  if (!r.ok) { console.error(speaker, text, r.status, await r.text()); continue; }
  writeFileSync(file, Buffer.from(await r.arrayBuffer())); made++;
  console.log(`${speaker}: ${text}`);
}
console.log(`${made} voice files made.`);
