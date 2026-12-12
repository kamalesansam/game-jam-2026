// node rec2.mjs URL out "a-b,c-d" : fixed 24 fps inside the windows (saved), 6 fps outside (not saved)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url, out, win] = process.argv.slice(2);
const W = win.split(',').map((s) => s.split('-').map(Number));
const end = Math.max(...W.map((w) => w[1]));
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', protocolTimeout: 600000, args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--mute-audio'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(url, { timeout: 300000 });
await p.waitForFunction('window.__premo', { timeout: 300000, polling: 500 });
await p.evaluate(() => { window.__premo.renderer.setAnimationLoop(null); window.__premo.run(); });
let t = 0, k = 0;
while (t < end) {
  const inWin = W.some(([a, z]) => t + 1e-6 >= a && t < z);
  const dt = inWin ? 1 / 24 : 1 / 6;
  const r = await p.evaluate((dt, grab) => { const P = window.__premo; P.step(dt); return grab ? P.renderer.domElement.toDataURL('image/jpeg', 0.92) : null; }, dt, inWin);
  if (r) { fs.writeFileSync(`${out}/t${t.toFixed(3).padStart(7, '0')}.jpg`, Buffer.from(r.split(',')[1], 'base64')); k++; }
  t += dt;
}
console.log('done', k);
await b.close();
