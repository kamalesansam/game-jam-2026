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
  function toggle() {
    try {
      if (full()) { var x = d.exitFullscreen || d.webkitExitFullscreen; var p = x && x.call(d); if (p && p.catch) p.catch(function () {}); }
      else { var r = de.requestFullscreen || de.webkitRequestFullscreen; var q = r && r.call(de, { navigationUI: 'hide' }); if (q && q.catch) q.catch(function () {}); }
    } catch (err) { /* the browser said no: nothing else changes */ }
  }
  window.__toggleFullscreen = toggle;
  function onKey(e) {
    if (!isF(e) || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || typing()) return;
    e.stopImmediatePropagation();      // F belongs to full screen alone: no level, card or menu acts on it as well
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) toggle();
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('keypress', onKey, true);
})();
