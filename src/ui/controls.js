// The controls panel: the keys in plain words, zoom, the music, reset, and skip for 10 coins. A chapter passes its hooks:
// reset() starts the chapter again, canSkip() says whether skipping works right now, and skip() ends the chapter.
// The panel charges the coins only after canSkip() says yes, then calls skip().
// started() says whether the chapter is being played: before that (the "Click to begin" card, the first cards) reset
// and skip are switched off, because a reset there would start the chapter underneath the card.
// visible() says whether the Controls button may show: a chapter hides it while its vision plays.
// The Music row is the player's hold on the score (src/engine/music.js): how loud it is, and a switch that stops it.
import { coins } from '../story/coins.js';
import { music } from '../engine/music.js';
import './controls.css';

const SKIP_COST = 10;
const VOL_STEP = 5;   // an arrow key on the music slider moves it this many points out of 100

export function mountControls(hooks = {}) {
  if (document.getElementById('controls')) return;
  const wrap = document.createElement('div');
  wrap.id = 'controls';
  wrap.innerHTML = `
    <button type="button" class="ctl-open" aria-expanded="false" aria-controls="ctl-panel">Controls</button>
    <section id="ctl-panel" class="ctl-panel" role="dialog" aria-label="Controls" hidden>
      <h2>Controls</h2>
      <dl>
        <dt>Walk</dt><dd>W A S D, or the arrow keys</dd>
        <dt>Jump</dt><dd>Space</dd>
        <dt>Look</dt><dd>Drag with the mouse. Once the mouse is captured, move it.</dd>
        <dt>Zoom</dt><dd>The mouse wheel, or + and &minus;</dd>
        <dt>Interact</dt><dd>E, or click the thing, or hold the mouse on it</dd>
        <dt>Menu</dt><dd>M</dd>
        <dt>Panel</dt><dd>C opens and closes this panel</dd>
      </dl>
      <div class="ctl-row">
        <button type="button" data-act="zoom-in">Zoom in</button>
        <button type="button" data-act="zoom-out">Zoom out</button>
      </div>
      <div class="ctl-row ctl-music">
        <label for="ctl-vol">Music</label>
        <input id="ctl-vol" type="range" min="0" max="100" step="1" aria-label="Music volume">
        <span class="ctl-vol-n" aria-hidden="true"></span>
        <button type="button" data-act="music"></button>
      </div>
      <div class="ctl-row">
        <button type="button" data-act="reset">Reset the chapter</button>
        <button type="button" data-act="skip">Skip for ${SKIP_COST} coins</button>
      </div>
      <p class="ctl-note" aria-live="polite"></p>
      <button type="button" class="ctl-close">Close</button>
    </section>`;
  document.body.append(wrap);

  const openBtn = wrap.querySelector('.ctl-open');
  const panel = wrap.querySelector('.ctl-panel');
  const note = wrap.querySelector('.ctl-note');
  const resetBtn = wrap.querySelector('[data-act="reset"]');
  const skipBtn = wrap.querySelector('[data-act="skip"]');
  let armed = false;   // the reset asks for a second click

  const canSkip = () => (hooks.canSkip ? !!hooks.canSkip() : true);
  // the chapter is being played: not waiting on the "Click to begin" card, and the chapter's own page says it has begun
  const started = () => document.getElementById('begin') === null && (hooks.started ? !!hooks.started() : true);
  function refresh() {
    const have = coins.total, on = started();
    resetBtn.disabled = !on;
    skipBtn.disabled = !on || have < SKIP_COST || !canSkip();
    if (panel.hidden) return;
    note.textContent = !on ? 'Reset and skip work while you are playing the chapter.'
      : have < SKIP_COST ? `Skipping costs ${SKIP_COST} coins. You have ${have}.`
      : canSkip() ? '' : 'Skipping is not open at this point in the chapter.';
  }
  function setOpen(on) {
    panel.hidden = !on;
    openBtn.setAttribute('aria-expanded', String(on));
    armed = false; resetBtn.textContent = 'Reset the chapter'; note.textContent = '';
    // with the mouse captured by the game, the page cannot reach these buttons: open the panel free of the capture
    if (on && document.pointerLockElement) document.exitPointerLock();
    if (on) { refresh(); panel.querySelector('button').focus(); } else openBtn.blur();
  }
  // the zoom keys are the game's own: a + or - key press, as the keyboard sends them
  function zoom(code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code === 'Equal' ? '=' : '-' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  }

  // the music: the score keeps and saves its own volume and switch; this row shows them and changes them, and follows
  // a change made anywhere else (the Settings screen)
  const vol = wrap.querySelector('#ctl-vol'), volN = wrap.querySelector('.ctl-vol-n'), musicBtn = wrap.querySelector('[data-act="music"]');
  function paintMusic() {
    const on = music.enabled(), v = Math.round(music.volume() * 100);
    vol.value = String(v);
    vol.setAttribute('aria-valuetext', on ? `${v} percent` : 'Music is off');
    volN.textContent = on ? `${v}%` : 'Off';
    musicBtn.textContent = on ? 'Stop' : 'Play';
    musicBtn.setAttribute('aria-label', on ? 'Stop the music' : 'Play the music');
    wrap.classList.toggle('music-off', !on);
  }
  // moving the slider while the music is stopped starts it again: nobody sets a volume for silence
  function setMusic(v) { music.setVolume(Math.max(0, Math.min(100, v)) / 100); if (!music.enabled()) music.setEnabled(true); }
  vol.addEventListener('input', () => setMusic(Number(vol.value)));
  // the arrow keys belong to the slider while it has the focus: they must not reach the game (it walks on them and
  // stops the browser moving the slider)
  vol.addEventListener('keydown', (e) => {
    const now = Math.round(music.volume() * 100);
    const to = { ArrowLeft: now - VOL_STEP, ArrowDown: now - VOL_STEP, ArrowRight: now + VOL_STEP, ArrowUp: now + VOL_STEP, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation(); setMusic(to);
  });
  musicBtn.addEventListener('click', () => music.setEnabled(!music.enabled()));
  music.onChange(paintMusic); paintMusic();

  openBtn.addEventListener('click', () => { setOpen(panel.hidden); openBtn.blur(); });
  wrap.querySelector('.ctl-close').addEventListener('click', () => setOpen(false));
  wrap.querySelector('[data-act="zoom-in"]').addEventListener('click', () => zoom('Equal'));
  wrap.querySelector('[data-act="zoom-out"]').addEventListener('click', () => zoom('Minus'));
  resetBtn.addEventListener('click', () => {
    if (!started()) return refresh();
    if (!armed) { armed = true; resetBtn.textContent = 'Click again to reset'; note.textContent = 'This starts the chapter again. Progress in it is lost.'; return; }
    setOpen(false); hooks.reset?.();
  });
  skipBtn.addEventListener('click', () => {
    if (skipBtn.disabled || !started() || !canSkip()) return refresh();
    if (!coins.spend(SKIP_COST, 'Skip')) return refresh();
    setOpen(false); hooks.skip?.();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { e.stopPropagation(); setOpen(false); return; }
    if (e.code === 'KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && document.getElementById('begin') === null && !wrap.hidden) setOpen(panel.hidden);
  }, true);
  coins.on(() => refresh());
  refresh();
  // the button steps aside while the chapter says so (its vision is playing: the skip hint sits in the same corner),
  // under the full-screen card that ends a chapter (src/story/handoff.js: opening the panel there would pause its
  // count) and under the home menu (its own key hints sit in that corner); the buttons follow the chapter starting
  // or ending while the panel is open
  const covered = () => { const home = document.getElementById('home'); return !!document.getElementById('handoff') || (!!home && !home.hidden); };
  setInterval(() => {
    const show = !covered() && (hooks.visible ? !!hooks.visible() : true);
    if (wrap.hidden === show) { if (!show && !panel.hidden) setOpen(false); wrap.hidden = !show; }
    if (!panel.hidden && !armed && resetBtn.disabled === started()) refresh();
  }, 250);
}
