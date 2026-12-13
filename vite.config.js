import { defineConfig } from 'vite';
import { resolve, basename } from 'node:path';

// next/code.json: for each page, every script and style it can load (its own and the ones it fetches later), with
// their sizes. The ring that loads the next part in the background (src/ui/next-ring.js) fetches these with the
// part's models, so the next page starts from the cache.
function nextParts() {
  return {
    name: 'next-parts',
    apply: 'build',
    generateBundle(_, bundle) {
      const size = (f) => { const o = bundle[f]; return !o ? 0 : o.type === 'chunk' ? Buffer.byteLength(o.code) : (typeof o.source === 'string' ? Buffer.byteLength(o.source) : o.source.byteLength); };
      const out = {};
      for (const c of Object.values(bundle)) {
        if (c.type !== 'chunk' || !c.isEntry || !c.facadeModuleId?.endsWith('.html')) continue;
        const seen = new Set(), files = [];
        const walk = (f) => {
          if (seen.has(f) || !bundle[f]) return;
          seen.add(f); files.push(['/' + f, size(f)]);
          const o = bundle[f];
          if (o.type !== 'chunk') return;
          for (const css of o.viteMetadata?.importedCss || []) walk(css);
          for (const i of [...o.imports, ...o.dynamicImports]) walk(i);
        };
        walk(c.fileName);
        out[basename(c.facadeModuleId)] = files;
      }
      this.emitFile({ type: 'asset', fileName: 'next/code.json', source: JSON.stringify(out) });
    },
  };
}

// Every page the game links to is its own entry, so `vite build` (and the Vercel deploy) ships them all.
// Top-level await is used by the level loaders, so the target has to allow it.
export default defineConfig({
  plugins: [nextParts()],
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
        outro: resolve(import.meta.dirname, 'outro.html'),
      },
    },
  },
});
