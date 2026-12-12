// The narrator: a soft, slow woman's voice that reads each premonition caption aloud. Its clips are
// public/voices/narrator/<key>.mp3, made offline by tools/tts-offline.py from the "narrator" lines of
// src/story/voice-lines.json. The key is the caption's text, made the way voiceKey() makes it (voice-key.js).
// While a line is read out, the film holds on its shot (cinema.js and skywalk1.js ask narrate.busy), so every caption
// can be heard and read in full. A caption with no clip, or a clip the browser will not play yet (sound waits for a
// click), does not hold the film.
import { voiceKey } from './voice-key.js';

const BEAT = 700;      // milliseconds of quiet after a line, before the film moves on
const VOLUME = 0.95;
// Off: the premonitions carry Death's whispers and the captions as text only. Set ON to read the captions aloud again.
const ON = false;
let line = null;       // the audio of the line being read
let quietUntil = 0;    // performance.now() until which the film still waits, after a line has ended

export const narrate = {
  // read a caption aloud; the film waits for it (see busy)
  say(text) {
    if (!ON || !text) return;
    narrate.stop();
    const audio = new Audio(`/voices/narrator/${voiceKey(text)}.mp3`);
    audio.volume = VOLUME;
    const cur = { audio };
    line = cur;
    audio.onended = () => { if (line === cur) { line = null; quietUntil = performance.now() + BEAT; } };
    audio.onerror = () => { if (line === cur) line = null; };
    audio.play().catch(() => { if (line === cur) line = null; });   // no clip, or sound is blocked: the film goes on
  },
  // true while a line is being read, and for a short beat after it
  get busy() { return ON && (!!line || performance.now() < quietUntil); },
  // the film is skipped or over: nothing more is read
  stop() {
    if (line) { try { line.audio.pause(); } catch { /* already stopped */ } }
    line = null; quietUntil = 0;
  },
};
