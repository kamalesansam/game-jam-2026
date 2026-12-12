/*
  start.js: the plan for the opening, and the one place it is started from.

  The engine (intro.js, from the cinematic-intro skill in kamalesansam/gta-6-intro) is fetched
  only when the gate in index.html has decided the intro is due, so a visitor who has seen
  it, or who asks for less motion, never downloads it or its pictures. On the home page it
  plays when the loading screen has finished, over the menu that is ready underneath: played
  while the game was still arriving, the game's own work froze it for seconds at a time.

  Three scenes, each one moment of a premonition, built round the two leads: Sam on the left,
  Tanu on the right, with the scene's way through between them.
    1. The skywalk. The pane goes and the lamps tear loose; both are thrown back, reaching for
       each other. The way through is the hole in the pane.
    2. The kitchen. The strip on the counter sparks and the pot rack comes down; Tanu is thrown
       back from it and Sam dives across to pull her clear. The way through is the lift's doors.
    3. The gym. The light rail tears loose over the platform; Sam is down on one knee under it
       and Tanu dives in to shove him clear. Then the view is pulled back out, drawn into
       streaks, to the name again.

  The scenes are set out in metres in tools/intro/stage.py, which writes worlds.js: every
  sticker is its real size and stands on the floor or the counter it belongs to. Pictures:
  public/intro, made by tools/intro/build.py. Colours: intro.css. Every option: the top of
  intro.js.
*/
import { worlds } from './worlds.js';

const plan = {
  // the title's typeface is --title-font in src/ui/menu.css: tall, narrow capitals in a light stroke, a little apart
  wordmark: { text: 'BY A THREAD', family: '"Big Shoulders Display", "Barlow", sans-serif', weight: 300, tracking: 0.05 },
  label: 'By a Thread',
  worlds,
  // the way out: a fast pull back, the picture drawn out into streaks round its middle, to the name again
  card: { text: 'BY A THREAD' },
  time: { hold: 0.6, world: 2, rest: 1.1, rush: 0.9, card: 0.8 },
};

const root = document.documentElement;
const play = () =>
  import('./intro.js')
    .then(({ mount }) => mount(plan))
    .catch(() => {
      // The engine did not arrive. Take the cover away at once instead of waiting for it to lift.
      root.dataset.intro = 'done';
    });

if (root.dataset.intro === 'play') {
  play(); // a page that plays it at once (tools/intro/preview.html)
} else if ('introDue' in root.dataset) {
  // The home page: the loading screen says when (src/ui/loader.js, as it leaves). Until then the pictures are
  // fetched quietly behind the game's own files, so the flight never waits for one.
  window.addEventListener('bat:intro', play, { once: true });
  const names = new Set(plan.worlds.flatMap((world) => [world.image, ...world.layers.map((layer) => layer.image)]));
  for (const src of names) {
    const img = new Image();
    img.fetchPriority = 'low';
    img.src = src;
  }
}
