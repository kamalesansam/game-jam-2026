import './story.css';
// Captions under a premonition: one line at a time, saying what is happening, in the bottom letterbox bar so they
// never cover the picture. From teammate t4nu's captions (branch tx4nu-voice), where they were called the vision's.
let el = null, current = '';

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
  // tag: the word in the bar's red box ('' for none, as in the real world before a vision); left as it is if not given
  show(text, tag) {
    if (!el) make();
    if (tag !== undefined) { const t = el.querySelector('.tag'); t.textContent = tag; t.hidden = !tag; }
    text = text || '';
    if (text === current) return;
    current = text;
    el.classList.remove('in');
    el.querySelector('p').textContent = text;
    el.hidden = !text;
    if (text) { void el.offsetWidth; el.classList.add('in'); }
  },
  hide() { captions.show(''); },
  // something is over the whole picture (the white flash): the line waits under it, out of sight
  cover(on) { if (!el) make(); el.classList.toggle('covered', !!on); },
};

// how long a line needs on screen to be read, in real seconds
export const readFor = (text) => (text ? Math.min(2.8, 1.0 + text.length * 0.03) : 0);

// Paces lines so each stays up until it has been read. A line that comes in sooner waits; a newer one replaces a line
// still waiting, so the words never fall far behind the picture. A clear ('') waits for the line on screen to be read.
export function captionPacer() {
  let up = 0, waiting = null, waitTag, clear = false, timer = null;
  const put = (text, tag) => { captions.show(text, tag); up = 0; };
  const pacer = {
    want(text, tag) {
      clearTimeout(timer);
      text = text || '';
      if (!text) { clear = true; return; }   // a clear never drops a line still to be read: it comes after it
      clear = false;
      if (!captions.text || up >= readFor(captions.text)) { put(text, tag); waiting = null; } else { waiting = text; waitTag = tag; }
    },
    // real seconds; covered: the line is out of sight, so its reading time does not run
    tick(dt, covered = false) {
      captions.cover(covered);
      if (covered) return;
      up += dt;
      if (up < readFor(captions.text)) return;
      if (waiting !== null) { put(waiting, waitTag); waiting = null; } else if (clear) { clear = false; put(''); }
    },
    // the film is over: the line on screen, and one still waiting, stay only until they have been read
    linger() {
      const rest = waiting, restTag = waitTag; waiting = null; clear = false;
      clearTimeout(timer); captions.cover(false);
      const then = () => {
        if (!rest) { captions.hide(); return; }
        put(rest, restTag); timer = setTimeout(() => captions.hide(), readFor(rest) * 1000);
      };
      const left = Math.max(0, readFor(captions.text) - up);
      if (left > 0) timer = setTimeout(then, left * 1000); else then();
    },
    stop() { clearTimeout(timer); waiting = null; clear = false; up = 0; captions.cover(false); captions.hide(); },
  };
  return pacer;
}

// A caption track for a film run on a chain clock: [chain time, line, tag?] (tag as in captions.show), in order, each wanted as the clock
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
