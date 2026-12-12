import { defineConfig } from 'vite';

// No hot reload: a save by anyone working on the game must not restart the page someone is playing
// (every reload dropped the player back to the dark loading screen). Press F5 to pick up changes.
// To turn it back on, delete the server block below.
export default defineConfig({
  server: { hmr: false },
});
