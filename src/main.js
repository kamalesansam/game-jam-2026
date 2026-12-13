// The game script of index.html. One level at a time: a page builds only the level it plays, and leaving a level opens
// a fresh page, so the browser frees everything the level had. The skywalk is its own page (skywalk.html); the kitchen
// is built only on /?level=2, which the skywalk's end and the menu open (src/kitchen-main.js); levels 3 to 6 are built
// on /?level=3 to 6 (src/floor-main.js). The plain menu page
// builds no level at all: the live lobby (src/ui/lobby3d.js) is all it draws.
// Checks and tools that open the kitchen directly (?noboot, ?nofilm, ?view=, ?stats) still get it.
const q = new URLSearchParams(location.search);
import('./ui/ui-sounds.js');   // the menu's ticks and presses (16 KB of recordings, after the page is up): nothing waits for it
if (['3', '4', '5', '6'].includes(q.get('level'))) await import('./floor-main.js');   // the gym, the car park, the studio, the west landing
else if (q.get('level') === '2' || ['noboot', 'nofilm', 'view', 'stats'].some((k) => q.has(k))) await import('./kitchen-main.js');
else {
  // what the loading screen and the menu wait for (src/ui/loader.js, src/ui/menu.js): starting the kitchen opens its page
  window.__game = { menu: true, walk: () => location.assign('/?level=2') };
}
