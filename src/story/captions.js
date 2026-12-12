// Captions under the vision: one line per shot, saying what is happening and what small thing started it.
// The line sits in the bottom letterbox bar, so it never covers the picture.
let el = null, current = '';

function make() {
  el = document.createElement('div');
  el.id = 'vision-cap';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<span class="tag">Vision</span><p></p>';
  document.body.appendChild(el);
  return el;
}

export const captions = {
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
  },
  hide() { captions.show(''); },
};
