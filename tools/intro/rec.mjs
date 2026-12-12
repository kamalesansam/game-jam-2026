// usage: node rec.mjs URL outdir fps maxSeconds [w h]
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url, out, fps, maxS, W = 960, H = 540] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', protocolTimeout: 600000, args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--mute-audio'] });
const p = await b.newPage(); await p.setViewport({ width: +W, height: +H });
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(url, { timeout: 300000 });
await p.waitForFunction('window.__premo', { timeout: 300000, polling: 500 });
console.log('loaded');
await p.evaluate(() => { window.__premo.renderer.setAnimationLoop(null); window.__premo.run(); });
const dt = 1 / +fps, n = Math.round(+maxS * +fps);
for (let i = 0; i < n; i++) {
  const r = await p.evaluate((dt) => { const P = window.__premo; P.step(dt); return { url: P.renderer.domElement.toDataURL('image/jpeg', 0.9), active: P.cinema.active }; }, dt);
  fs.writeFileSync(`${out}/f${String(i).padStart(4, '0')}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
  if (i % 24 === 0) console.log(i, r.active);
  if (!r.active && i > 10) break;
}
await b.close();
