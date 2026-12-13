import './story.css';
// Captions under a premonition: one line at a time, saying what is happening, in the bottom letterbox bar so they
// never cover the picture. From teammate t4nu's captions (branch tx4nu-voice), where they were called the vision's.
//
// The strip holds one thing at a time (owner, 13 Dec): either the narration (silent, tagged "Premonition") or what
// Death is saying aloud (src/story/death.js, tagged "Death"), never both. Death's lines are timed to the picture, so
// Death speaks close to on time and the narration makes room (captions.yield):
//   - a narration line that came due with Death's line (a shot that has both) steps aside at once, and goes up after;
//   - a line that is being read gets the rest of its reading time, but Death waits no longer than MAX_WAIT for it;
//   - while Death speaks the narration waits, and only the newest line that came due goes up after the words end,
//     once the strip has been empty for a moment (GAP), so the two never read as one line;
//   - a line Death cut short before it could be read comes back after, unless a newer one has come due;
//   - a line that has waited for Death longer than it would have taken to read, and a second more (LATE), is over:
//     the picture has moved on, so it is not shown late.
// Every line arrives the same way: the box opens from the left, then the words type on.
//   current   the narration line that is due        onStrip   the narration line that is drawn (not while Death speaks)
//   dueAt     when the line that is due came due    voice     what Death is saying now, or null
//   wanted    since when Death has been waiting for the strip (0: it is not)        gap   the timer of the empty moment
const TIE = 0.4;        // seconds: a narration line up for less than this came due together with Death's line
const MAX_WAIT = 1.2;   // seconds Death will wait for a line that is being read
const READ = 0.6;       // the share of its reading time after which a line counts as read
const GAP = 0.3;        // seconds the strip stays empty between Death's words and the narration
const LATE = 1.0;       // seconds past its own reading time that a line may still go up after waiting for Death
let el = null, current = '', dueAt = 0, onStrip = '', shownAt = 0, voice = null, wanted = 0, gap = null;
let tagNow;              // the word in the red box for the narration line that is due ('' for none; not given: as it is)

function make() {
  el = document.createElement('div');
  el.id = 'premo-cap';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<span class="tag">Premonition</span><span class="who" hidden>Death</span><p></p>';
  el.hidden = true;
  document.body.appendChild(el);
  return el;
}
// The words of a line, letter by letter, in the element p (kept in their words, so the line breaks where it always
// did); typed over `secs`. The styles do the typing: each letter has --i, its place in the line, and p has --type,
// the seconds a letter takes (story.css: the caption strip and the speech bubbles).
export function typeOn(p, text, secs) {
  const n = text.length;
  p.setAttribute('aria-label', text);
  let i = 0;
  p.replaceChildren(...text.split(' ').flatMap((w, wi) => {
    const word = document.createElement('span'); word.className = 'w'; word.setAttribute('aria-hidden', 'true');
    for (const ch of w) { const l = document.createElement('i'); l.style.setProperty('--i', i++); l.textContent = ch; word.appendChild(l); }
    i++;
    return wi ? [' ', word] : [word];
  }));
  p.style.setProperty('--type', `${(secs / Math.max(1, n)).toFixed(4)}s`);
}
const type = (text, secs) => typeOn(el.querySelector('p'), text, secs);
// put a line in the strip (or clear it): who is 'death' for a spoken line
function draw(text, who = '', secs = 0) {
  if (!el) make();
  const away = el.hidden;
  el.classList.remove('in', 'open');
  el.classList.toggle('death', who === 'death');
  el.querySelector('.who').hidden = who !== 'death';
  if (text) type(text, secs || Math.min(0.9, 0.2 + text.length * 0.016)); else el.querySelector('p').replaceChildren();
  el.hidden = !text;
  if (text) { void el.offsetWidth; el.classList.add('in'); if (away) el.classList.add('open'); }
}

// the strip is the narration's: whatever line is due goes up (or the strip is cleared)
function settle() {
  if (voice || gap !== null || current === onStrip) return;
  onStrip = current; shownAt = performance.now();
  if (current && tagNow !== undefined) { const t = el.querySelector('.tag'); t.textContent = tagNow; t.hidden = !tagNow; }
  draw(current);
}
// a line that came due at `since` (performance.now) and has waited for Death since: is it too late to show it?
export const late = (text, since) => !!text && (performance.now() - since) / 1000 > readFor(text) + LATE;

export const captions = {
  get text() { return current; },
  // Death has the strip (it is speaking, or its words have just ended): the narration waits, its reading time does not run
  get busy() { return !!voice || gap !== null; },
  // the line that is due is not the one on the strip (Death has the strip): a newer line simply takes its place
  get pending() { return current !== onStrip; },
  // text: the line, or '' / null to clear. Repeats of the same line do nothing, so this can be called every frame.
  // since: when the line came due, if that was before now (a line the pacer held back while Death spoke)
  // tag: the word in the bar's red box ('' for none, as in the real world before a vision); left as it is if not given
  show(text, since = 0, tag) {
    if (!el) make();
    text = text || '';
    if (text === current) return;
    current = text; dueAt = since || performance.now(); if (text) tagNow = tag;
    if (voice || gap !== null) return;   // it goes up when Death has finished
    // Death has been waiting for the line before this one to be read. It has been: Death goes first, this line after.
    if (wanted && onStrip) { onStrip = ''; draw(''); return; }
    settle();
  },
  hide() { captions.show(''); },
  // something is over the whole picture (the white flash): the line waits under it, out of sight
  cover(on) { if (!el) make(); el.classList.toggle('covered', !!on); },
  // Death starts a line (text, typed over about as long as the words take), or has finished (null): the strip is
  // Death's while it speaks, and the narration comes back a moment after
  speak(text, secs = 0) {
    if (!el) make();
    clearTimeout(gap); gap = null;
    if (text) { voice = text; wanted = 0; onStrip = ''; draw(text, 'death', secs); return; }
    wanted = 0;
    if (!voice) { settle(); return; }   // Death gave up its turn (the film was skipped): a line that waited for it goes up
    voice = null; onStrip = ''; draw('');
    gap = setTimeout(() => {
      gap = null;
      if (late(current, dueAt)) current = '';   // it waited too long: the picture has moved on
      settle();
    }, GAP * 1000);
  },
  // May Death speak now? Asked by death.js until the answer is yes (see the rules at the top of this file).
  yield() {
    if (voice || !onStrip) return true;
    const now = performance.now(), up = (now - shownAt) / 1000, need = readFor(onStrip);
    if (up >= TIE && up < need && (!wanted || (now - wanted) / 1000 < MAX_WAIT)) { if (!wanted) wanted = now; return false; }
    // the line comes down for Death. If it has been read it does not come back; if it has not, it is still the line due
    if (up >= need * READ && current === onStrip) current = '';
    onStrip = ''; draw('');
    return true;
  },
};

// how long a line needs on screen to be read, in real seconds
export const readFor = (text) => (text ? Math.min(2.8, 1.0 + text.length * 0.03) : 0);

// Paces lines so each stays up until it has been read. A line that comes in sooner waits; a newer one replaces a line
// still waiting, so the words never fall far behind the picture. A clear ('') waits for the line on screen to be read.
export function captionPacer() {
  let up = 0, waiting = null, waitingAt = 0, waitTag, clear = false, timer = null, held = false;
  const put = (text, since = 0, tag) => { captions.show(text, since, tag); up = 0; };
  const pacer = {
    want(text, tag) {
      clearTimeout(timer); timer = null;
      text = text || '';
      if (!text) { clear = true; return; }   // a clear never drops a line still to be read: it comes after it
      clear = false;
      // (a line that never got onto the strip, because Death has it, is not waited for: the newer one takes its place)
      if (!captions.text || captions.pending || up >= readFor(captions.text)) { put(text, 0, tag); waiting = null; } else { waiting = text; waitingAt = performance.now(); waitTag = tag; }
    },
    // real seconds; covered: the line is out of sight, so its reading time does not run
    tick(dt, covered = false) {
      captions.cover(covered);
      if (captions.busy) { held = true; return; }   // Death has the strip: the line's reading time waits
      if (held) {
        // the words are over: whatever goes up now starts its reading time. A line that was waiting here is newer than
        // one Death cut short, so it goes up in its place; one that has waited too long is over (captions.js: LATE)
        held = false; up = 0;
        if (waiting !== null) { const text = waiting; waiting = null; if (!late(text, waitingAt)) put(text, waitingAt, waitTag); }
      }
      if (covered) return;                           // out of sight: its reading time waits
      up += dt;
      if (up < readFor(captions.text)) return;
      if (waiting !== null) { put(waiting, 0, waitTag); waiting = null; } else if (clear) { clear = false; put(''); }
    },
    // the film is over: the line on screen, and one still waiting (for its turn, or for Death to finish), stay only
    // until they have been read. Nothing ticks the pacer after a film, so it ticks itself until the strip is clear.
    linger() {
      clearTimeout(timer); captions.cover(false);
      clear = true;
      let was = performance.now();
      const step = () => {
        const now = performance.now();
        pacer.tick((now - was) / 1000); was = now;
        timer = captions.text || waiting !== null || captions.busy ? setTimeout(step, 80) : null;
      };
      step();
    },
    stop() { clearTimeout(timer); timer = null; waiting = null; clear = false; up = 0; held = false; captions.cover(false); captions.hide(); },
  };
  return pacer;
}

// A caption track for a film run on a chain clock: [chain time, line, tag?] rows, in order, each wanted as the clock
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
      pace.want(lines[k][1], lines[k][2]); next = k + 1;
    },
    // once a frame while the film plays: t the chain time, dt real seconds
    tick(t, dt, covered = false) {
      while (next < lines.length && lines[next][0] <= t) { pace.want(lines[next][1], lines[next][2]); next += 1; }
      pace.tick(dt, covered);
    },
    stop() { pace.stop(); },
  };
}
