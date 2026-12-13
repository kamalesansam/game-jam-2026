// Records what a part's page fetches, for the ring that loads it in the background (src/ui/next-ring.js).
// Writes public/next/<part>.json: every file the page asked for outside /assets (models, rooms, pictures, voices),
// with its size as it arrives (after the line's compression is undone). The scripts are listed at build time instead
// (next/code.json, vite.config.js), since their names change with every build.
//
// Run after changing what a level loads:  npm run build && npx vite preview --port 4173 &  node tools/next/record.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const PARTS = [
  ['skywalk', '/skywalk.html?play'],   // level 1: the home lobby loads it
  ['lift', '/lift.html?from=24'],      // the lift after the skywalk: level 1 loads it
];
const BASE = process.env.BASE || 'http://localhost:4173';

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [part, url] of PARTS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(BASE + url);
    await page.waitForFunction(() => window.__game, null, { timeout: 600000 });
    await page.waitForTimeout(8000);   // what a level fetches just after it starts (voices, sounds)
    const seen = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => [new URL(e.name).pathname, e.decodedBodySize]));
    const files = [...new Map(seen.filter(([p, b]) => b > 0 && !p.startsWith('/assets/') && !p.startsWith('/src/') && !p.startsWith('/next/') && !p.startsWith('/@'))).entries()]
      .sort((a, b) => b[1] - a[1]);   // largest first: the ring moves steadily, and the slow files are on their way soonest
    const out = path.join(__dirname, '../../public/next', `${part}.json`);
    fs.writeFileSync(out, JSON.stringify({ part, page: url, recorded: new Date().toISOString().slice(0, 10), files }, null, 0).replace(/\],\[/g, '],\n['));
    console.log(part, files.length, 'files', (files.reduce((t, f) => t + f[1], 0) / 1e6).toFixed(1), 'MB');
    await page.close();
  }
  await browser.close();
})();
