/*
  start.js: the plan for the opening, and the one place it is started from.

  The engine (intro.js, from the cinematic-intro skill in kamalesansam/gta-6-intro) is fetched
  only when the gate in index.html has decided the intro is due, so a visitor who has seen
  it, or who asks for less motion, never downloads it or its pictures. On the home page it
  plays when the loading screen has finished, over the menu that is ready underneath: played
  while the game was still arriving, the game's own work froze it for seconds at a time.

  One steady flight through five dense collages of cut-out pictures, each seen first through
  a way through in the middle of the one before, as in the intro it is modelled on:
    1. The skywalk, through the hole in the pane. Sam keeps people back, Tanu reads the floor
       by her phone's torch.
    2. The kitchen, through the lift. Pots off the rack, steam, the strip sparking.
    3. The gym, through the ring of a barbell collar.
    4. The penthouse, through the terrace door, under the clock at 11:11.
    5. Sam and Tanu, standing, as tall as the screen. It rests here, then rewinds through all
       five in under a second, drawn into streaks, to the name again.

  The worlds are set out in tools/intro/stage.py, which writes worlds.js. Pictures:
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
  // quick to the first world, then one steady flight through all five, a rest on the last, and a fast rewind
  time: { each: 0.8, apart: 0.07, light: 0.5, fill: 0.4, hold: 0.25, open: 0.6, world: 1.4, rest: 1.6, rush: 0.9, card: 0.8 },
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
