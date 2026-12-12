// A 2.39:1 letterbox: two black bars, top and bottom, that slide in for the cinematic moments (the vision, the chapter
// card, the win and miss cards). A DOM overlay only: nothing in the 3D view or the HUD changes.
//   letterbox.hold(reason, layer)  bars in while any reason holds them. layer 'game' sits over the picture and under
//                                  the HUD and the captions; 'card' sits over the chapter card; 'screen' over the
//                                  failure fade, under its words
//   letterbox.release(reason)      that reason no longer needs them
const SCOPE = 2.39;
const LAYER = { game: 'auto', card: '61', screen: '69' };
const RANK = { game: 0, card: 1, screen: 2 };
let bars = null;
const holds = new Map();

function make() {
  if (bars) return bars;
  bars = ['top', 'bottom'].map((side) => {
    const b = document.createElement('div');
    b.className = 'letterbox';
    Object.assign(b.style, { position: 'fixed', left: '0', right: '0', [side]: '0', height: '0px', background: '#000', pointerEvents: 'none',
      transition: 'height 420ms cubic-bezier(0.2, 0, 0, 1)' });
    // in the page before the HUD, so the HUD and the captions still draw over the bars on the 'game' layer
    const hud = document.getElementById('mission');
    if (hud && hud.parentNode) hud.parentNode.insertBefore(b, hud); else document.body.append(b);
    return b;
  });
  window.addEventListener('resize', draw);
  return bars;
}
function draw() {
  if (!bars) return;
  let top = null;
  for (const l of holds.values()) if (top === null || RANK[l] > RANK[top]) top = l;
  const h = top === null ? 0 : Math.max(0, (window.innerHeight - window.innerWidth / SCOPE) / 2);
  for (const b of bars) { b.style.height = `${Math.round(h)}px`; if (top !== null) b.style.zIndex = LAYER[top]; }
}
export const letterbox = {
  hold(reason, layer = 'game') { make(); holds.set(reason, LAYER[layer] ? layer : 'game'); draw(); },
  release(reason) { if (holds.delete(reason)) draw(); },
  set(reason, on, layer) { if (on) this.hold(reason, layer); else this.release(reason); },
};
