import * as THREE from 'three';
import { access } from './access.js';

// One prompt for every level: look at a thing that can save someone, or walk up to it, and a small line sits over it
// with its name, the key and what the key does ("Power strip · E Switch off"). Only things tied to a save are listed.
//
// const prompts = makePrompts(camera);
// prompts.set([{ id, name, action, key = 'E', at: [x, y, z] | () => Vector3, reach = 1.5, when?: () => bool }, ...]);
// each frame: const it = prompts.update(player.pos);   // the thing E would use now (in reach), or null
//
// A thing in reach is picked by where the camera points, then by distance. A thing you point at from further away
// (up to `sight` metres) still shows its name, with "walk closer" in place of the key, so it can be found by looking.
export function makePrompts(camera, { sight = 5, aim = 0.16 } = {}) {
  const el = document.createElement('p');
  el.id = 'm-prompt'; el.hidden = true;
  el.innerHTML = '<span class="p-name"></span><span class="p-key"></span><span class="p-act"></span>';
  (document.getElementById('mission') || document.body).appendChild(el);
  const [nameEl, keyEl, actEl] = el.children;
  let items = [], shown = null, on = true;
  const p = new THREE.Vector3(), fwd = new THREE.Vector3(), to = new THREE.Vector3();
  const where = (it) => (typeof it.at === 'function' ? p.copy(it.at()) : p.fromArray(it.at));

  function draw(it, close) {
    const key = close ? access.show(it.key || 'E') : '', act = close ? it.action : 'walk closer';
    if (shown !== it || el.dataset.close !== String(close) || actEl.textContent !== act) {
      nameEl.textContent = it.name; keyEl.textContent = key; keyEl.hidden = !key; actEl.textContent = act;
      el.dataset.close = String(close); shown = it;
    }
    where(it).project(camera);
    const w = window.innerWidth, h = window.innerHeight;
    el.hidden = p.z > 1;
    el.style.transform = `translate(-50%, -100%) translate(${((p.x + 1) / 2 * w).toFixed(1)}px, ${((1 - p.y) / 2 * h - 10).toFixed(1)}px)`;
  }

  return {
    el,
    set(list) { items = list.slice(); },
    add(it) { items = items.filter((x) => x.id !== it.id).concat(it); },
    remove(id) { items = items.filter((x) => x.id !== id); },
    show(v) { on = v; if (!v) this.hide(); },
    hide() { el.hidden = true; shown = null; },
    // returns the thing in reach that E would use, or null
    update(from) {
      if (!on) return null;
      camera.getWorldDirection(fwd);
      let best = null, bestScore = Infinity, close = false;
      for (const it of items) {
        if (it.when && !it.when()) continue;
        where(it);
        const flat = Math.hypot(p.x - from.x, p.z - from.z);
        to.copy(p).sub(camera.position); const dist = to.length();
        const off = Math.acos(Math.min(1, Math.max(-1, to.dot(fwd) / Math.max(dist, 1e-4))));   // radians off the centre of the view
        const inReach = flat < (it.reach ?? 1.5);
        const pointed = off < aim + 0.08 / Math.max(dist, 0.5) && dist < sight;
        if (!inReach && !pointed) continue;
        // in reach always beats out of reach; then the one nearest the middle of the view, then the nearest
        const score = (inReach ? 0 : 100) + off * 4 + flat * 0.5;
        if (score < bestScore) { bestScore = score; best = it; close = inReach; }
      }
      if (!best) { el.hidden = true; shown = null; return null; }
      draw(best, close);
      return close ? best : null;
    },
  };
}
