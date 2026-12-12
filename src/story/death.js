import { voiceKey } from './voice-key.js';

// Death's voice. In a premonition Death itself speaks, as the villain: a few short lines whispered over the film, while
// the captions under the picture (captions.js) carry the narration in silence. It is a haunted whisper, breath with no
// voice in it. The files are public/voices/death/<key>.mp3, made by tools/premonition-voice from the "death" lines of
// voice-lines.json. Each one breathes in for most of a second before its first word and rings on in a dark room after
// its last, so a new line may start over the last one's echo but never over its words: it waits its turn.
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
  if (a.error || a.ended || now.failed) return true;
  return Number.isFinite(a.duration) && a.currentTime >= a.duration - TAIL;
}
function start(text) {
  const audio = new Audio(`/voices/death/${voiceKey(text)}.mp3`);
  audio.volume = Math.min(1, Math.max(0, volume));
  const item = { text, audio, failed: false };
  now = item; log.push(text); tell(true);
  audio.play().catch(() => { item.failed = true; });   // no file, or no sound yet: the film goes on without the line
}
function pump() {
  clearTimeout(timer); timer = null;
  if (!waiting.length) return;
  if (spoken()) start(waiting.shift());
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
