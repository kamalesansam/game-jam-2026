import { voiceKey } from './voice-key.js';
import { captions } from './captions.js';

// Death's voice. In a premonition Death itself speaks, as the villain: a few short lines whispered over the film. The
// strip under the picture (captions.js) carries the narration in silence between them, and Death's own words while it
// speaks: one or the other, never both (owner, 13 Dec). It is a haunted whisper, breath with no
// voice in it. The files are public/voices/death/<key>.mp3, made by tools/premonition-voice from the "death" lines of
// voice-lines.json. Each one starts on its first word and rings on in a dark room after its last, so a new line may
// start over the last one's echo but never over its words: it waits its turn.
// stop (the film was skipped, or is over) fades it out.
const TAIL = 1.7;   // seconds of echo at the end of a file, with no words in them (tools/premonition-voice/make.py: PAD)
let volume = 0.8;
try { const v = JSON.parse(localStorage.getItem('bat.settings') || 'null'); if (v && Number.isFinite(v.master)) volume = v.master / 100; } catch { /* default */ }
if (typeof window !== 'undefined') window.addEventListener('bat:settings', (e) => { if (e.detail && Number.isFinite(e.detail.master)) volume = e.detail.master / 100; });

let now = null, waiting = [], timer = null, watch = null, aloud = false;
// The music makes room for the whisper: 'bat:death' goes out on window, detail { speaking }, as Death's words start
// and as they end (src/engine/music.js turns the drone down between the two).
function tell(on) {
  if (on === aloud) return;
  aloud = on;
  if (!on) captions.speak(null);   // the strip under the film goes back to the narration
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bat:death', { detail: { speaking: on } }));
  clearInterval(watch); watch = null;
  if (on) watch = setInterval(() => { if (spoken() && !waiting.length) tell(false); }, 100);
}
const log = [];   // every line started, for the edge checks

function fade(a, secs) {
  const from = a.volume, t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
    a.volume = from * (1 - k);
    if (k < 1 && !a.paused) requestAnimationFrame(step); else a.pause();
  };
  requestAnimationFrame(step);
}
// the words of the line being spoken are over (or it has no file, or cannot play)
function spoken() {
  if (!now) return true;
  const a = now.audio;
  if (a.ended) return true;
  // no file, or no sound yet: the line is still read on the strip, for about as long as it would have taken to say
  if (a.error || now.failed) return performance.now() - now.at > guess(now.text) * 1000;
  return Number.isFinite(a.duration) && a.currentTime >= a.duration - TAIL;
}
// How long the words of a line take, before its file has said so: about 15 letters a second, as the whisper goes.
const guess = (text) => 0.5 + text.length / 15;
function start(text) {
  const audio = new Audio(`/voices/death/${voiceKey(text)}.mp3`);
  audio.volume = Math.min(1, Math.max(0, volume));
  const item = { text, audio, failed: false, at: performance.now() };
  now = item; log.push(text); tell(true);
  // what Death says is on the strip while it says it, typed at the speed of the words; the narration waits (captions.js)
  captions.speak(text, guess(text) * 0.8);
  audio.play().catch(() => { item.failed = true; });   // no file, or no sound yet: the film goes on without the line
}
function pump() {
  clearTimeout(timer); timer = null;
  if (!waiting.length) return;
  // One voice at a time: a line waits for the words of the one before it, then follows straight on. A line that finds
  // the narration on the strip asks it to make room (captions.yield): at once if the two came due together, otherwise
  // after the rest of that line's reading time, and never more than a moment (captions.js has the rules).
  if (spoken() && captions.yield()) start(waiting.shift());
  if (waiting.length) timer = setTimeout(pump, 80);
}

export const death = {
  log,
  // speak a line; it waits for the words of the one before it
  say(text) { if (!text) return; waiting.push(text); pump(); },
  // the film is over or was skipped: nothing more is said, and what is being said fades out
  stop(secs = 0.25) {
    clearTimeout(timer); timer = null; waiting = [];
    if (now && !now.audio.paused) fade(now.audio, secs);
    now = null; tell(false);
    captions.speak(null);   // a line Death was still waiting to say gives its turn on the strip back
  },
  get speaking() { return !spoken() || waiting.length > 0; },
};

// Death's lines for a film run on a chain clock: [chain time, line] pairs, in order, each said as the clock crosses it.
export function deathTrack(lines) {
  let next = 0;
  return {
    // the film starts at chain time t: lines already past are not said late, except the first when the film opens on it
    start(t) {
      death.stop(0.1); next = 0;
      while (next < lines.length && lines[next][0] <= t) next += 1;
      if (next > 0 && next < 2) death.say(lines[0][1]);
    },
    tick(t) { while (next < lines.length && lines[next][0] <= t) { death.say(lines[next][1]); next += 1; } },
    stop(secs) { death.stop(secs); },
  };
}
