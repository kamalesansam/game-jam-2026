import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Every page the game links to is its own entry, so `vite build` (and the Vercel deploy) ships them all.
// Top-level await is used by the level loaders, so the target has to allow it.
export default defineConfig({
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        skywalk: resolve(import.meta.dirname, 'skywalk.html'),
        room: resolve(import.meta.dirname, 'room.html'),
        premo: resolve(import.meta.dirname, 'premo.html'),
        premoRoom: resolve(import.meta.dirname, 'premo-room.html'),
        tower: resolve(import.meta.dirname, 'tower.html'),
        lift: resolve(import.meta.dirname, 'lift.html'),
        ending: resolve(import.meta.dirname, 'ending.html'),
      },
    },
  },
});
