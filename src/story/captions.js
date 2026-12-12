import './story.css';
import { voiceKey } from './voice-key.js';
// Captions under a premonition: one line at a time, saying what is happening, in the bottom letterbox bar so they
// never cover the picture. From teammate t4nu's captions (branch tx4nu-voice), where they were called the vision's.
let el = null, current = '';

// The premonition's voice: a quiet narrator reads each caption as it goes up (public/voices/premonition/<key>.mp3,
// made by tools/premonition-voice from the "premonition" lines of voice-lines.json). A line counts as read only once it
// has also been heard, so the words and the voice stay together. Its files end in a room echo (about a second), so a
// line is heard once the voice reaches its tail; the tail rings on under the next line, then fades.
const TAIL = 1.0;
let volume = 0.8, voice = null;
try { const v = JSON.parse(localStorage.getItem('bat.settings') || 'null'); if (v && Number.isFinite(v.master)) volume = v.master / 100; } catch { /* default */ }
window.addEventListener('bat:settings', (e) => { if (e.detail && Number.isFinite(e.detail.master)) volume = e.detail.master / 100; });
function fade(a, secs) {
  if (!a) return;
  const from = a.volume, t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
    a.volume = from * (1 - k);
    if (k < 1 && !a.paused) requestAnimationFrame(step); else a.pause();
  };
  requestAnimationFrame(step);
}
function speak(text) {
  const last = voice; voice = null;
  if (last) fade(last.audio, last.text && heard(last) ? 0.6 : 0.15);   // a tail rings out; a line cut short goes quickly
  if (!text) return;
  const audio = new Audio(`/voices/premonition/${voiceKey(text)}.mp3`);
  audio.volume = Math.min(1, Math.max(0, volume * 0.95));
  voice = { text, audio };
  audio.play().catch(() => { if (voice?.audio === audio) voice = null; });   // no file, or no sound yet: the caption alone
  audio.addEventListener('error', () => { if (voice?.audio === audio) voice = null; });
}
// the voice for this line has been spoken (or there is none, or it cannot play)
function heard(v) {
  const a = v.audio;
  if (a.error || !Number.isFinite(a.duration)) return a.error || a.readyState >= 1 || a.networkState === 3;
  return a.ended || a.currentTime >= a.duration - TAIL;
}

function make() {
  el = document.createElement('div');
  el.id = 'premo-cap';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<span class="tag">Premonition</span><p></p>';
  el.hidden = true;
  document.body.appendChild(el);
  return el;
}

export const captions = {
  get text() { return current; },
  // text: the line, or '' / null to clear. Repeats of the same line do nothing, so this can be called every frame.
  show(text) {
    if (!el) make();
    text = text || '';
    if (text === current) return;
    current = text;
    el.classList.remove('in');
    el.querySelector('p').textContent = text;
    el.hidden = !text;
    if (text) { void el.offsetWidth; el.classList.add('in'); }
    speak(text);
  },
  // the voice of the line on screen is still speaking
  get speaking() { return !!(voice && voice.text === current && !heard(voice)); },
  hide() { captions.show(''); },
  // something is over the whole picture (the white flash): the line waits under it, out of sight
  cover(on) { if (!el) make(); el.classList.toggle('covered', !!on); },
};

// how long a line needs on screen to be read, in real seconds
export const readFor = (text) => (text ? Math.min(2.8, 1.0 + text.length * 0.03) : 0);

// Paces lines so each stays up until it has been read. A line that comes in sooner waits; a newer one replaces a line
// still waiting, so the words never fall far behind the picture. A clear ('') waits for the line on screen to be read.
export function captionPacer() {
  let up = 0, waiting = null, clear = false, timer = null;
  const put = (text) => { captions.show(text); up = 0; };
  const pacer = {
    want(text) {
      clearTimeout(timer);
      text = text || '';
      if (!text) { clear = true; return; }   // a clear never drops a line still to be read: it comes after it
      clear = false;
      if (!captions.text || up >= readFor(captions.text)) { put(text); waiting = null; } else waiting = text;
    },
    // real seconds; covered: the line is out of sight, so its reading time does not run
    tick(dt, covered = false) {
      captions.cover(covered);
      if (covered) return;
      up += dt;
      if (up < readFor(captions.text) || captions.speaking) return;
      if (waiting !== null) { put(waiting); waiting = null; } else if (clear) { clear = false; put(''); }
    },
    // the film is over: the line on screen, and one still waiting, stay only until they have been read
    linger() {
      const rest = waiting; waiting = null; clear = false;
      clearTimeout(timer); captions.cover(false);
      const then = () => {
        if (!rest) { captions.hide(); return; }
        put(rest);
        const gone = () => { if (captions.speaking) timer = setTimeout(gone, 100); else captions.hide(); };
        timer = setTimeout(gone, readFor(rest) * 1000);
      };
      const left = Math.max(0, readFor(captions.text) - up);
      // wait for the reading time, then for the voice to finish its line
      const after = () => { if (captions.speaking) timer = setTimeout(after, 100); else then(); };
      if (left > 0) timer = setTimeout(after, left * 1000); else after();
    },
    stop() { clearTimeout(timer); waiting = null; clear = false; up = 0; captions.cover(false); captions.hide(); },
  };
  return pacer;
}

// A caption track for a film run on a chain clock: [chain time, line] pairs, in order, each wanted as the clock
// crosses its time and paced by captionPacer.
export function captionTrack(lines) {
  const pace = captionPacer();
  let next = 0;
  return {
    // the film starts at chain time t: the line already due (or the first, the title) goes up at once
    start(t) {
      pace.stop();
      let k = 0;
      while (k + 1 < lines.length && lines[k + 1][0] <= t) k += 1;
      pace.want(lines[k][1]); next = k + 1;
    },
    // once a frame while the film plays: t the chain time, dt real seconds
    tick(t, dt, covered = false) {
      while (next < lines.length && lines[next][0] <= t) { pace.want(lines[next][1]); next += 1; }
      pace.tick(dt, covered);
    },
    stop() { pace.stop(); },
  };
}
