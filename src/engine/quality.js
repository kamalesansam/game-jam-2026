// Picture quality, one rule for every level. The player picks Auto, High, Medium or Low in Settings; Auto starts
// on High and steps down by itself when the laptop cannot keep up (three seconds under 40 frames a second while
// playing), so a slow machine gets a smooth game without anyone opening a menu.
//
// const quality = makeQuality({ renderer, resize, onLow });   // resize() must use quality.dpr(); onLow() drops extras
// each frame: quality.frame(dt, playing)
// High: the level as built. Medium: fewer pixels. Low: fewer still, no live shadows, onLow().
const TIERS = ['high', 'medium', 'low'];
const SCALE = { high: 1, medium: 0.8, low: 0.65 };
export function makeQuality({ renderer, resize, onLow = () => {} }) {
  let want = 'auto', tier = 'high', lowDone = false, frames = 0, acc = 0, slow = 0, warm = 0;
  function set(t) {
    if (!TIERS.includes(t)) t = 'high';
    const changed = t !== tier; tier = t;
    if (tier === 'low' && !lowDone) { lowDone = true; renderer.shadowMap.enabled = false; onLow(); }
    if (changed) { resize(); window.dispatchEvent(new CustomEvent('bat:quality', { detail: { tier, auto: want === 'auto' } })); }
  }
  const q = {
    get tier() { return tier; },
    dpr: (cap = 1.25) => Math.max(0.7, Math.min(window.devicePixelRatio || 1, cap) * SCALE[tier]),
    // the Picture setting: a named tier holds; auto keeps whatever it has stepped down to
    use(v) { want = TIERS.includes(v) ? v : 'auto'; if (want !== 'auto') set(want); },
    frame(dt, playing) {
      warm += dt; if (warm < 2.5 || want !== 'auto' || tier === 'low') return;
      frames += 1; acc += dt;
      if (acc < 0.5) return;
      slow = frames / acc < 40 && playing && !document.hidden && document.hasFocus() ? slow + acc : 0;
      frames = 0; acc = 0;
      if (slow > 3) { slow = 0; warm = 1; set(TIERS[TIERS.indexOf(tier) + 1]); }   // one step, then time to settle before the next
    },
  };
  window.__quality = q;
  return q;
}
