// When the browser takes the 3D picture away (the graphics card ran out of memory, or its driver restarted), the canvas
// goes blank white and the game's light text cannot be read on it. watchPicture puts a plain dark notice over the page,
// gives the browser a few seconds to bring the picture back (three.js rebuilds its side when it does), and otherwise
// offers a reload: a button, or the R key. One call per page, as soon as the renderer exists:
//   const picture = watchPicture(canvas, renderer.getContext());
//   picture.onLost = () => { ... pause the chapter ... };
import './lost-picture.css';

const WAIT = 4000;   // ms the browser gets to bring the picture back before the reload is offered

export function watchPicture(canvas, gl = null) {
  let box = null, timer = 0;
  const api = { onLost: null, onBack: null, get lost() { return !!box; } };
  const onKey = (e) => {
    if (!box || (e.key !== 'r' && e.key !== 'R') || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation(); location.reload();
  };
  function show() {
    if (box) return;
    box = document.createElement('div');
    box.id = 'lost-picture';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', 'The picture was lost');
    box.innerHTML = `
      <h2>The picture was lost</h2>
      <p class="lp-say">The graphics card dropped the game's picture. Waiting for it to come back.</p>
      <button type="button" hidden>Reload the chapter</button>
      <p class="lp-tip" hidden>Or press R. Closing other tabs that show the game frees graphics memory.</p>`;
    document.body.append(box);
    box.querySelector('button').addEventListener('click', () => location.reload());
    window.addEventListener('keydown', onKey, true);
    if (document.pointerLockElement) document.exitPointerLock();   // the mouse has to be free to reach the button
    timer = setTimeout(() => {
      if (!box) return;
      box.querySelector('.lp-say').textContent = 'It did not come back by itself. Reload to start this chapter again.';
      const b = box.querySelector('button');
      // the keyboard stays off the button: Space and Enter are the game's keys, and one pressed for the game here would
      // reload the page. The mouse reaches the button, and R is the key for it.
      b.hidden = false; box.querySelector('.lp-tip').hidden = false;
    }, WAIT);
  }
  function hide() {
    clearTimeout(timer);
    window.removeEventListener('keydown', onKey, true);
    if (box) { box.remove(); box = null; }
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); show(); try { api.onLost?.(); } catch { /* the chapter is still loading */ } });
  canvas.addEventListener('webglcontextrestored', () => { hide(); try { api.onBack?.(); } catch { /* nothing to refresh yet */ } });
  if (gl && gl.isContextLost()) show();   // lost before this was called (while the chapter loaded)
  return api;
}
