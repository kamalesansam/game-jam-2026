import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [out, fps, maxS] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', protocolTimeout: 600000, args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--mute-audio'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto('http://localhost:5200/skywalk.html?noboot', { timeout: 300000 });
await p.waitForFunction('window.__game && window.__game.level', { timeout: 300000, polling: 500 });
console.log('loaded');
await p.evaluate(() => { const G = window.__game; G.renderer.setAnimationLoop(null); G.controls.enabled = false; G.play.start(); G.room.group.traverse((m) => { if (m.isMesh) m.castShadow = false; }); G.level.start({ skipFilm: false }); window.__T = 0; });
const dt = 1 / +fps, n = Math.round(+maxS * +fps);
for (let i = 0; i < n; i++) {
  const r = await p.evaluate((dt) => { const G = window.__game; window.__T += dt; const t = window.__T; G.room.tick(t, G.camera); G.play.update(dt * G.level.timeScale); G.level.frame(dt, t); G.post.render(t); return { url: G.renderer.domElement.toDataURL('image/jpeg', 0.9), phase: G.level.st.phase }; }, dt);
  fs.writeFileSync(`${out}/f${String(i).padStart(4, '0')}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
  if (i % 24 === 0) console.log(i, r.phase);
  if (r.phase !== 'premo' && i > 10) break;
}
await b.close();
