/*
  start.js: the plan for the opening, and the one place it is started from.

  The engine (intro.js, from the cinematic-intro skill in kamalesansam/gta-6-intro) is fetched
  only when the gate in index.html has decided the intro is due, so a visitor who has seen
  it, or who asks for less motion, never downloads it or its pictures. On the home page it
  plays when the loading screen has finished, over the menu that is ready underneath: played
  while the game was still arriving, the game's own work froze it for seconds at a time.

  Three frames, each built round the two leads: Sam on the left, Tanu on the right, in
  mirrored poses, with the frame's way through between them.
    1. The skywalk. They look up as the glass goes. The way through is the hole in the pane.
    2. The kitchen, floor 15. They run for the lift. The way through is its open doors.
    3. The gym. They stand with the scissors, and the thread lies between them.

  Units: 100 is the shorter side of the screen, 0,0 is the middle. depth is how far in front
  of (-) or behind (+) the frame's own plane a picture stands. Pictures: public/intro, made
  by tools/intro/build.py. Colours: intro.css. Every option: the top of intro.js.
*/
const pic = (name) => `/intro/${name}.webp`;

const plan = {
  wordmark: { text: 'By a Thread', family: '"DM Serif Display", Georgia, serif', weight: 400, tracking: -0.01 },
  label: 'By a Thread',
  worlds: [
    {
      // 1. The skywalk
      image: pic('skywalk'),
      layers: [
        // far: the bridge's own arch round the pane, a window bay either side, the lamps overhead
        { image: pic('arch'), x: 0, y: -6, w: 86, depth: 0.62 },
        { image: pic('glazing-bay'), x: -104, y: -4, w: 46, depth: 0.56 },
        { image: pic('facade'), x: 104, y: -4, w: 46, depth: 0.55 },
        { image: pic('linear-lamp'), x: -58, y: -58, w: 60, depth: 0.5, turn: -14 },
        { image: pic('linear-lamp'), x: 58, y: -58, w: 60, depth: 0.49, turn: 14 },
        // middle: the handrails, and what the storm has thrown about
        { image: pic('handrail'), x: -80, y: 30, w: 44, depth: 0.32 },
        { image: pic('handrail'), x: 80, y: 30, w: 44, depth: 0.31, flip: true },
        { image: pic('umbrella'), x: -72, y: -36, w: 30, depth: 0.2, turn: -14 },
        { image: pic('sign'), x: 74, y: 27, w: 15, depth: 0.18, turn: 5 },
        { image: pic('cable'), x: 0, y: -45, w: 26, depth: 0.1 },
        { image: pic('west-threshold'), x: 0, y: 43, w: 46, depth: 0.05 },
        // the pane: its hole is the way through. Placed so the middle of the hole is the middle of the screen
        { image: pic('glass'), x: -2.5, y: 1.9, w: 36, depth: 0 },
        { image: pic('sam-1'), x: -39, y: 5, w: 31, depth: -0.08 },
        { image: pic('tanu-1'), x: 39, y: 5, w: 35, depth: -0.081 },
        // at their feet
        { image: pic('threshold-drain'), x: 0, y: 56, w: 60, depth: -0.1 },
        { image: pic('bolts'), x: -17, y: 47, w: 13, depth: -0.16 },
        { image: pic('pebble'), x: 16, y: 49, w: 9, depth: -0.17 },
        { image: pic('bolt-cover'), x: -36, y: 52, w: 9, depth: -0.2 },
        { image: pic('rock'), x: 34, y: 53, w: 12, depth: -0.21 },
        { image: pic('skywalk-gasket'), x: -64, y: 58, w: 30, depth: -0.24, turn: -6 },
        { image: pic('floor-pane'), x: 66, y: 57, w: 20, depth: -0.25, turn: 8 },
        // nearest: the thread, at the corners
        { image: pic('tangle'), x: -98, y: 60, w: 40, depth: -0.5, turn: 20 },
        { image: pic('tangle'), x: 98, y: 60, w: 40, depth: -0.51, turn: -20, flip: true },
      ],
      // the outline of the hole in the pane, traced from the picture (tools/intro/split.py)
      door: {
        d: 'M10.8 0 L9.8 1.6 L9.1 2.9 L8.4 4.3 L8.7 6.3 L7.7 7.7 L5.9 8.2 L4.7 9.2 L3.2 9.7 L1.8 11.5 L0 12.1 L-2 12.6 L-3.4 10.6 L-5.7 11.3 L-6.2 8.5 L-6.3 6.3 L-8.1 5.9 L-10 5.1 L-10.2 3.3 L-8.8 1.4 L-7.5 0 L-6.8 -1.1 L-8.8 -2.9 L-8.4 -4.3 L-7.7 -5.6 L-8 -8 L-5.8 -8 L-4.8 -9.4 L-3.6 -11.1 L-2 -12.5 L0 -12.3 L1.9 -11.9 L3.5 -10.7 L4.8 -9.3 L6.7 -9.2 L7.5 -7.5 L8 -5.8 L8.3 -4.2 L8.6 -2.8 L10 -1.6Z',
      },
    },
    {
      // 2. The kitchen, floor 15
      image: pic('kitchen'),
      layers: [
        // far: the hood over the lift, the shutter and the alley door, the pot racks
        { image: pic('hood'), x: 0, y: -53, w: 80, depth: 0.6 },
        { image: pic('bistro-shutter'), x: -106, y: -4, w: 44, depth: 0.56 },
        { image: pic('alley-door'), x: 106, y: -2, w: 30, depth: 0.55 },
        { image: pic('rack'), x: -60, y: -40, w: 36, depth: 0.46 },
        { image: pic('rack'), x: 60, y: -40, w: 36, depth: 0.45, flip: true },
        // middle: the machines either side, the pans, and the counter everything stands on
        { image: pic('espresso-machine'), x: -88, y: 33, w: 32, depth: 0.3 },
        { image: pic('toaster'), x: 88, y: 35, w: 26, depth: 0.29 },
        { image: pic('copper-pot'), x: -77, y: -8, w: 15, depth: 0.22, turn: -12 },
        { image: pic('skillet'), x: 77, y: -8, w: 15, depth: 0.21, turn: 14 },
        { image: pic('island'), x: 0, y: 67, w: 150, depth: 0.12 },
        // the lift: its open doors are the way through
        { image: pic('lift'), x: 0, y: 2, w: 44, depth: 0 },
        { image: pic('sam-2'), x: -44, y: 5, w: 40, depth: -0.08 },
        { image: pic('tanu-2'), x: 44, y: 5, w: 39, depth: -0.081 },
        // on the counter: the strip that starts it all, and the small things round it
        { image: pic('power-strip'), x: 0, y: 46, w: 26, depth: -0.14 },
        { image: pic('iced-glass'), x: -25, y: 42, w: 8, depth: -0.16 },
        { image: pic('spice-jar'), x: 25, y: 43, w: 7, depth: -0.17 },
        { image: pic('rack-peg'), x: -37, y: 46, w: 6, depth: -0.18 },
        { image: pic('cutting-board'), x: -56, y: 51, w: 24, depth: -0.2, turn: -6 },
        { image: pic('steel-tray'), x: 56, y: 52, w: 24, depth: -0.21, turn: 6 },
        { image: pic('closed-roll'), x: 84, y: 60, w: 30, depth: -0.24, turn: -5 },
        // nearest: the steam pipes overhead, the lever, the thread
        { image: pic('steam-pipe'), x: -112, y: -56, w: 44, depth: -0.5 },
        { image: pic('steam-pipe'), x: 112, y: -56, w: 44, depth: -0.51, flip: true },
        { image: pic('steam-lever'), x: 106, y: 50, w: 20, depth: -0.52 },
        { image: pic('tangle'), x: -106, y: 58, w: 40, depth: -0.53, turn: 20 },
      ],
      door: { x: 0, y: 7.4, w: 26.5, h: 55.5 },
    },
    {
      // 3. The gym, where the view comes to rest
      image: pic('gym'),
      layers: [
        // the room itself, sharp: hung nearer than the backdrop so it fills the screen where the view comes to rest.
        // Placed so the thread hides the ring light. Its edges are feathered, so it has no border mid-flight.
        { image: pic('gym-near'), x: 12, y: 18, w: 350, depth: 0.6 },
        // far: the spots overhead, the machines either side
        { image: pic('spot-rail'), x: -62, y: -62, w: 50, depth: 0.42 },
        { image: pic('spot-rail'), x: 62, y: -62, w: 50, depth: 0.41, flip: true },
        { image: pic('weight-stack'), x: -113, y: 0, w: 44, depth: 0.36 },
        { image: pic('treadmill'), x: 113, y: 14, w: 44, depth: 0.35 },
        { image: pic('dumbbell-rack'), x: -104, y: 46, w: 40, depth: 0.3 },
        { image: pic('exit-light'), x: 0, y: -50, w: 26, depth: 0.28 },
        // the ring light, a halo behind the thread
        { image: pic('ring-light'), x: 0, y: 37.6, w: 56, depth: 0.16 },
        { image: pic('barbell'), x: 0, y: 47, w: 84, depth: 0.1 },
        { image: pic('platform'), x: 0, y: 53, w: 100, depth: 0.05 },
        // the thread, between the two pairs of scissors
        { image: pic('tangle'), x: 0, y: -3, w: 27, depth: 0 },
        { image: pic('spool'), x: 0, y: 33, w: 13, depth: -0.04 },
        { image: pic('sam-3'), x: -42, y: 12.5, w: 49, depth: -0.08 },
        { image: pic('tanu-3'), x: 42, y: 12.5, w: 47, depth: -0.081 },
        // on the floor between them
        { image: pic('flask'), x: 21, y: 34, w: 4.2, depth: -0.11 },
        { image: pic('medicine-ball'), x: -17, y: 37, w: 11, depth: -0.12 },
        { image: pic('shaker'), x: 15, y: 36, w: 5.5, depth: -0.13 },
        { image: pic('collar'), x: -8, y: 41, w: 6.5, depth: -0.15 },
        { image: pic('cotter-pin'), x: 7, y: 42, w: 2.2, depth: -0.16, turn: 70 },
        { image: pic('phone'), x: 13, y: 42, w: 4.5, depth: -0.17, turn: 80 },
        // nearest: flown past on the way in
        { image: pic('speaker'), x: -70, y: -40, w: 22, depth: -0.5 },
        { image: pic('speed-paddle'), x: 70, y: -40, w: 20, depth: -0.51 },
        { image: pic('scissors'), x: -66, y: 40, w: 14, depth: -0.52, turn: 35 },
        { image: pic('rubber-tile'), x: 70, y: 44, w: 26, depth: -0.53, turn: -12 },
      ],
    },
  ],
  time: { world: 2.2, rest: 2 },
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
