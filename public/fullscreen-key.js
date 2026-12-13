// F switches full screen on and off at every moment of the game: the opening, the loading screen, the judges' note,
// the menus, every level, the lift, films, pause and death cards, co-op. This plain script is the first thing every
// page loads (a <script> in the <head>, before any module), so its window listener in the capture phase runs ahead of
// every other key handler, and no screen that keeps the keys for itself can swallow F. F is never a game key: the
// game does not see it at all (throw is G, see src/levels/hands.js). Typing in a box (names, co-op chat) still types f.
(function () {
  if (window.__fullscreenKey) return;
  window.__fullscreenKey = true;
  var d = document, de = d.documentElement;
  var full = function () { return d.fullscreenElement || d.webkitFullscreenElement || null; };
  var typing = function (t) {
    t = t || d.activeElement;
    if (!t || !t.tagName) return false;
    if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    return t.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(t.type || '');
  };
  var isF = function (e) { return e.code === 'KeyF' || e.key === 'f' || e.key === 'F'; };
  // A busy page (a level arriving) can take seconds to report that full screen changed, so the key keeps its own
  // count: each press flips what the player wants, and one switch at a time is asked for until the screen matches.
  var want = null, busy = false;
  function settle() {
    if (busy || want === null || !!full() === want) { if (!busy) want = null; return; }
    busy = true;
    var p = null;
    try {
      if (want) { var r = de.requestFullscreen || de.webkitRequestFullscreen; p = r && r.call(de, { navigationUI: 'hide' }); }
      else { var x = d.exitFullscreen || d.webkitExitFullscreen; p = x && x.call(d); }
    } catch (err) { p = null; }
    var done = function () { busy = false; setTimeout(settle, 0); };
    var fail = function () { busy = false; want = null; };   // the browser said no: nothing else changes
    if (p && p.then) p.then(done, fail); else fail();
  }
  function toggle() { want = !(want === null ? !!full() : want); settle(); }
  window.__toggleFullscreen = toggle;
  function onKey(e) {
    if (!isF(e) || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || typing()) return;
    e.stopImmediatePropagation();      // F belongs to full screen alone: no level, card or menu acts on it as well
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) toggle();
  }
  // In full screen, Esc belongs to the game (pause menu, back): Chrome's keyboard lock hands a short Esc press to the
  // page instead of leaving full screen. Holding Esc (about 2 s) or pressing F still leaves it. Browsers without
  // keyboard lock (Safari, Firefox) keep their own Esc.
  function lockEsc() {
    var kb = navigator.keyboard;
    if (!kb || !kb.lock) return;
    try {
      if (full()) { var p = kb.lock(['Escape']); if (p && p.catch) p.catch(function () {}); }
      else if (kb.unlock) kb.unlock();
    } catch (err) {}
  }
  d.addEventListener('fullscreenchange', lockEsc);
  d.addEventListener('webkitfullscreenchange', lockEsc);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('keypress', onKey, true);
})();
