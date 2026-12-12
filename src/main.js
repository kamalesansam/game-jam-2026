// The game script of index.html. The plain menu page builds no level, so it opens at once: the live lobby is all it draws.
// The kitchen is built only on /?level=2 (src/kitchen-main.js), where the menu and the skywalk's end send the player.
// Checks and tools that open the kitchen directly (?noboot, ?nofilm, ?view=, ?stats) still get it.
const q = new URLSearchParams(location.search);
if (q.get('level') === '2' || ['noboot', 'nofilm', 'view', 'stats'].some((k) => q.has(k))) await import('./kitchen-main.js');
// what the loading screen and the menu wait for (src/ui/loader.js, src/ui/menu.js): starting the kitchen opens its page
else window.__game = { menu: true, walk: () => location.assign('/?level=2') };
