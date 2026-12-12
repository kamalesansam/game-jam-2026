// The page behind voices.html: reads every line in src/story/voice-lines.json with ElevenLabs and downloads them all
// as one file, by-a-thread-voices.json ({ "voices/<speaker>/<key>.mp3": base64 }). tools/unpack-voices.mjs writes them
// into public/. Same voices as tools/voices.mjs.
import lines from '../src/story/voice-lines.json';
import { voiceKey } from '../src/story/voice-key.js';

const VOICES = { sam: 'TX3LPaxmHKxFdv7VOQHJ', tanu: 'EXAVITQu4vr4xnSDxMaL', grace: 'pFZP5JQG7iQjIQuC4Bku',
  // the skywalk strangers: Meera, Ravi, Joseph, Ana
  stranger_strip: 'XrExE9yKIg1WjnnlVkGX', stranger_brace: 'nPczCjzI2devNBz1zQrb', stranger_rail: 'onwK4e9ZLuTAKqWW03F9', stranger_rib: 'XB0fDUnXU5powFXDhCwa',
  // levels 3 to 5: Joel in the gym, Frank in the car park, Claire in the studio
  joel: 'iP95p4xoKVk53GoZ742B', frank: 'pqHfZKP75CvOlQylNhV4', claire: 'Xb7hH8MSUJpSbSDYk0k2' };
const $ = (id) => document.getElementById(id);
const log = (s) => { $('log').textContent += s + '\n'; $('log').scrollTop = 1e9; };
// is this line already in the game? (public/ is served at the root)
const exists = (path) => fetch(`/${path}`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok && /audio/.test(r.headers.get('content-type') || '')).catch(() => false);
const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

$('go').onclick = async () => {
  const key = $('key').value.trim();
  if (!key) { log('Paste your API key first.'); return; }
  $('go').disabled = true;
  const todo = lines.filter((l) => VOICES[l.speaker]), out = {};
  let done = 0, made = 0, failed = 0;
  for (const { speaker, text } of todo) {
    const path = `voices/${speaker}/${voiceKey(text)}.mp3`;
    if (!out[path] && !(await exists(path))) {   // lines already in the game are skipped, so a rerun only records new ones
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
      } else { out[path] = b64(await r.arrayBuffer()); made++; log(`✓ ${speaker}: ${text}`); }
    }
    done++; $('bar').firstElementChild.style.width = `${(100 * done) / todo.length}%`;
  }
  if (made) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
    a.download = 'by-a-thread-voices.json'; document.body.append(a); a.click();
  }
  log(`\nDone. ${made} new, ${failed} failed.${made ? ' Saved as by-a-thread-voices.json in your Downloads folder.' : ''}`);
  window.__voicesDone = { made, failed };
  document.title = failed ? 'Voices: some failed' : 'Voices: done';
  $('go').disabled = false;
};
