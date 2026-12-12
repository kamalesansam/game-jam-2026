// Talking to someone in a level: they say one line, you pick an answer with 1, 2 or 3. Only the right words move them.
// const chat = makeChoice();
// chat.open({ who: 'Grace', said: '...', options: [{ text, reply, good }] });
// each frame while chat.isOpen: const picked = chat.step(input);   // the option picked, or null; Escape/E/walking away closes
export function makeChoice() {
  const el = document.createElement('div');
  el.id = 'm-choice'; el.hidden = true;
  el.innerHTML = '<p class="c-said"><span class="c-who"></span> <span class="c-line"></span></p><ol></ol>';
  (document.getElementById('mission') || document.body).appendChild(el);
  const who = el.querySelector('.c-who'), line = el.querySelector('.c-line'), list = el.querySelector('ol');
  let cur = null;
  const KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
  return {
    get isOpen() { return !!cur; },
    get current() { return cur; },
    open(c) {
      cur = c; who.textContent = c.who + ':'; line.textContent = c.said;
      list.replaceChildren(...c.options.map((o, i) => { const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = `${i + 1}`; li.append(b, o.text); return li; }));
      el.hidden = false;
    },
    close() { cur = null; el.hidden = true; },
    step(input) {
      if (!cur) return null;
      for (let i = 0; i < cur.options.length; i++) if (input.hit(KEYS[i]) || input.hit('Numpad' + (i + 1))) { const o = cur.options[i]; this.close(); return o; }
      if (input.hit('Escape')) this.close();
      return null;
    },
  };
}
