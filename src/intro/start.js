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
       five in under a second, drawn into streaks, and comes out through the game's mark.

  The worlds are set out in tools/intro/stage.py, which writes worlds.js. Pictures:
  public/intro, made by tools/intro/build.py. Colours: intro.css. Every option: the top of
  intro.js.
*/
import { worlds } from './worlds.js';
import { title, mark } from './title.js';

const plan = {
  // The name is drawn lettering, not a typeface: tools/intro/title.py makes its pieces (BY A, the letters of
  // THREAD, the rules and the long stroke under them) and the engine traces, fills and opens each one. It is
  // black on a red sheet (intro.css), as in the picture the owner gave for it.
  // The view goes in at the very middle of the name (title.door, inside the R), so the name stays where it is and grows.
  wordmark: { text: 'By a Thread', paths: title.paths, viewBox: title.viewBox, door: title.door },
  through: title.through,
  label: 'By a Thread',
  worlds,
  // The way out is through the game's mark, not the name again: the view pulls back out of one of its four
  // strokes, the picture drawn out into streaks round its middle, and the mark closes and lights.
  // The way out is the game's mark. Once it has closed, a white light passes down it and flares: the strokes turn white,
  // the thread black, and the light dies away to leave it clean, as the logo does in the intro this follows.
  card: { text: 'By a Thread', paths: mark.paths, viewBox: mark.viewBox, through: mark.through, glow: '#ffffff', lit: '#ffffff' },
  // the name stands large, so that its letters are windows worth looking through
  fit: { wide: 0.92, tall: 0.9, high: 0.62 },
  // When it is over the keyboard goes back to whatever held it before (the engine sees to that). If nothing did, it
  // lands on the home screen's first tile, New game or Continue, as on a visit without the opening.
  returnFocus: '#home .tile',
  // The name is drawn very slowly, a piece at a time (the owner asked twice for slower: 6.6 s from the first line
  // to the last); its letters fill, open and are held as windows while the view sets off, slow and even; then one
  // steady flight, a world every 1.6 s as in the intro it follows, a rest on the last, a fast rewind, and the
  // mark standing while its light comes and goes.
  time: { each: 3.6, apart: 0.3, spread: 3.0, light: 1.0, fill: 1.3, hold: 0.5, open: 1.2, dive: 2.6, world: 1.575, rest: 1.6, rush: 0.9, card: 2.4 },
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
