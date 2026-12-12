// The page behind voices.html: reads every line in src/story/voice-lines.json with ElevenLabs
// and saves public/voices/<speaker>/<key>.mp3 through Chrome's folder picker. Same voices as tools/voices.mjs.
import lines from '../src/story/voice-lines.json';
import { voiceKey } from '../src/story/voice-key.js';

const VOICES = { sam: 'TX3LPaxmHKxFdv7VOQHJ', tanu: 'EXAVITQu4vr4xnSDxMaL', grace: 'pFZP5JQG7iQjIQuC4Bku' };
const $ = (id) => document.getElementById(id);
const log = (s) => { $('log').textContent += s + '\n'; $('log').scrollTop = 1e9; };
let pub = null;

$('pick').onclick = async () => {
  try {
    pub = await window.showDirectoryPicker({ id: 'bat-public', mode: 'readwrite' });
    if (pub.name !== 'public') log(`Note: you picked "${pub.name}". It should be the folder called public inside game-jam-2026.`);
    $('folder').textContent = `✓ ${pub.name}`;
    $('go').disabled = false;
  } catch (e) { log('No folder chosen.'); }
};

async function exists(dir, name) { try { await dir.getFileHandle(name); return true; } catch { return false; } }

$('go').onclick = async () => {
  const key = $('key').value.trim();
  if (!key) { log('Paste your API key first.'); return; }
  $('go').disabled = true;
  const root = await pub.getDirectoryHandle('voices', { create: true });
  const todo = lines.filter((l) => VOICES[l.speaker]);
  let done = 0, made = 0, failed = 0;
  for (const { speaker, text } of todo) {
    const dir = await root.getDirectoryHandle(speaker, { create: true });
    const name = `${voiceKey(text)}.mp3`;
    if (!(await exists(dir, name))) {
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICES[speaker]}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } }),
      }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
      if (!r.ok) {
        failed++;
        const why = (await r.text()).slice(0, 200);
        log(`✗ ${speaker}: ${text}\n   ${r.status} ${why}`);
        if (r.status === 401 || r.status === 403) { log('ElevenLabs refused the key. Check it has Text to Speech access.'); break; }
        if (r.status === 429 || /quota/i.test(why)) { log('Out of ElevenLabs credits or too many requests. Stopping.'); break; }
      } else {
        const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await w.write(await r.arrayBuffer()); await w.close(); made++;
        log(`✓ ${speaker}: ${text}`);
      }
    }
    done++; $('bar').firstElementChild.style.width = `${(100 * done) / todo.length}%`;
  }
  log(`\nDone. ${made} made, ${todo.length - made - failed} already there, ${failed} failed.`);
  document.title = failed ? 'Voices: some failed' : 'Voices: done';
  $('go').disabled = false;
};
