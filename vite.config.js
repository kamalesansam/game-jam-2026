import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// No hot reload: a save by anyone working on the game must not restart the page someone is playing
// (every reload dropped the player back to the dark loading screen). Press F5 to pick up changes.
// To turn it back on, delete the server block below.
//
// The build: every page the game opens is its own entry, so `npm run build` ships them all (without this only
// index.html was built). The pages load their rooms with top-level await, so the target has to allow it.
const page = (name) => resolve(import.meta.dirname, name);
export default defineConfig({
  server: { hmr: false },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: page('index.html'),       // the title intro, the lobby and the kitchen (/?level=2)
        skywalk: page('skywalk.html'),
        level: page('level.html'),      // the gym, the car park and the studio
        ending: page('ending.html'),
      },
    },
  },
});
