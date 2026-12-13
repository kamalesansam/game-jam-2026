// Sound captions (Settings > Access): the sounds that carry the story, written on screen as they happen, for a player
// who has the sound low or cannot hear it. src/engine/sound.js calls window.__sfxCap(name) for every cue it is asked
// to play; only the names below are written, so steps, rain, music and menu clicks never are. Off unless the player
// turns it on (html[data-sfxcap="on"], set by src/ui/access.js).
const WORDS = {
  glass_crack: 'Glass cracks', glass_tick_: 'Glass ticks', glass_tick_1: 'Glass ticks', glass_tick_2: 'Glass ticks',
  shatter: 'Glass shatters', crash: 'Crash', bang: 'Bang', impact: 'Heavy impact', impact2: 'Heavy impact',
  collapse: 'Something collapses', metal_tear: 'Metal tears', groan: 'Steel groans', bolt_shear: 'A bolt shears',
  scrape: 'Scraping', peg_snap: 'A peg snaps', thread_snap: 'Thread snaps', brace_hit: 'A brace is hit',
  spark: 'Sparks crackle', arc_1: 'Electric arc', arc_2: 'Electric arc', surge: 'Power surges', strip_land: 'Power strip lands',
  pipe_burst: 'A pipe bursts', steam: 'Steam hisses', valve: 'Valve turns', tray: 'Tray clatters', tray_crash: 'Tray crashes',
  heartbeat: 'Heartbeat', gasp: 'Gasp', gasp_f_1: 'Gasp', gasp_m_1: 'Gasp', gasp_m_2: 'Gasp',
  scream_f_1: 'Scream', scream_f_2: 'Scream', scream_f_3: 'Scream', scream_m_1: 'Scream', scream_m_2: 'Scream',
  gust: 'Wind gusts', kick: 'A kick', door_slide: 'Doors slide', lift_ding: 'Lift arrives', lift_open: 'Lift doors open',
  lift_shut: 'Lift doors close', lift_stop: 'Lift stops', rewind: 'Time rewinds', relief: 'A sigh of relief', saved: 'Saved',
};
const on = () => document.documentElement.dataset.sfxcap === 'on';
let box = null;
const last = new Map();
function ensure() {
  if (box?.isConnected) return box;
  box = document.createElement('div');
  box.id = 'sfx-caps'; box.setAttribute('aria-hidden', 'true');   // seen, not read out: the game's own captions are
  document.body.appendChild(box);
  return box;
}
window.__sfxCap = (name) => {
  if (!on() || !document.body) return;
  const word = WORDS[name];
  if (!word) return;
  const now = performance.now();
  if (now - (last.get(word) || 0) < 900) return;    // a burst of the same sound is one caption
  last.set(word, now);
  const b = ensure();
  const p = document.createElement('p');
  p.textContent = `[ ${word} ]`;
  b.appendChild(p);
  while (b.children.length > 4) b.firstChild.remove();
  setTimeout(() => p.classList.add('going'), 2400);
  setTimeout(() => p.remove(), 3000);
};
