// A small chat box for two laptops in one room (owner, 13 Dec: "a small chat area to talk to the partner while playing
// multiplayer"). It rides the room's own channel (src/net/room.js, message type 'chat'), so it needs nothing new on
// Supabase. Every co-op page gets it: src/net/room.js mounts it when a room opens on a level page.
//
// "/" opens the box (owner, 13 Dec); Enter in the box sends, the close button (or Esc) closes it. While it is open the
// mouse is let go so the close button can be clicked, without the pause that letting go of it brings otherwise
// (src/engine/input.js reads window.__chatOpen), and the game hears none of the keys typed into it. New lines show for a few seconds and fade; the last lines of this room are kept for the tab
// (sessionStorage), so the talk carries from the skywalk to the lift to the next floor.
import { player, partnerName, cleanName } from './player.js';

const KEEP = 30, SHOW = 6, FADE_AFTER = 9000, MAX = 140;
const OPEN_KEY = 'Slash';
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX);

let mounted = null;

export function mountChat(room) {
  if (mounted) { mounted.attach(room); return mounted; }
  const store = 'bat.chat.' + room.code;
  let lines = [];
  try { const v = JSON.parse(sessionStorage.getItem(store) || '[]'); if (Array.isArray(v)) lines = v.slice(-KEEP); } catch { /* storage off */ }
  const save = () => { try { sessionStorage.setItem(store, JSON.stringify(lines.slice(-KEEP))); } catch { /* storage off */ } };

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const box = document.createElement('div');
  box.id = 'coop-chat';
  box.setAttribute('aria-live', 'polite');
  box.innerHTML = '<ol class="cc-log"></ol><form class="cc-form" autocomplete="off"><input class="cc-in" type="text" maxlength="' + MAX + '" spellcheck="false" aria-label="Message to your partner" placeholder="Say something to your partner"><span class="cc-hint"><kbd class="play-kbd">Enter</kbd> send</span><button class="cc-x" type="button" aria-label="Close chat" title="Close chat">×</button></form><div class="cc-tip"><kbd class="play-kbd">/</kbd> Chat</div>';
  document.body.append(box);
  const log = box.querySelector('.cc-log'), form = box.querySelector('.cc-form'), input = box.querySelector('.cc-in'), shut = box.querySelector('.cc-x');

  let net = null, open = false, locked = null;
  const who = (from) => (from === 'me' ? (player.name || 'You') : (partnerName() || 'Partner'));
  function draw() {
    log.textContent = '';
    const now = Date.now();
    for (const l of lines.slice(-SHOW)) {
      const li = document.createElement('li');
      li.className = l.from === 'me' ? 'me' : 'them';
      const b = document.createElement('b'); b.textContent = l.name || who(l.from);
      const span = document.createElement('span'); span.textContent = l.text;
      li.append(b, span);
      const age = now - l.at;
      if (!open && age > FADE_AFTER) li.classList.add('old');
      else if (!open) setTimeout(() => li.classList.add('old'), FADE_AFTER - age);
      log.append(li);
    }
  }
  function add(from, text, name) {
    lines.push({ from, text, name, at: Date.now() });
    if (lines.length > KEEP) lines = lines.slice(-KEEP);
    save(); draw();
  }
  function show(on) {
    if (open === on) return;
    open = on;
    box.classList.toggle('open', on);
    window.__chatOpen = on;
    if (on) {
      locked = document.pointerLockElement;   // the mouse is let go so the close button can be clicked
      if (locked) document.exitPointerLock();
      input.value = '';
      input.focus({ preventScroll: true });
    } else {
      input.blur();
      // back to the game as it was: the mouse is taken again (this runs inside the key press or click that closed the box)
      if (locked && !document.pointerLockElement && locked.isConnected) { try { locked.requestPointerLock()?.catch?.(() => {}); } catch { /* the next click on the game takes it */ } }
      locked = null;
    }
    draw();
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = clean(input.value);
    if (text && net) {
      const name = cleanName(player.name) || '';
      net.send('chat', { t: text, n: name });
      add('me', text, name || 'You');
    }
    show(false);
  });
  // keys typed into the box are the box's: the game's own listeners (on window, after this) never hear them.
  // keyup still goes through, so a key held when the box opened is let go in the game too.
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); show(false); }
  });
  shut.addEventListener('mousedown', (e) => e.preventDefault());   // the box keeps its focus until the click lands
  shut.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); show(false); });
  input.addEventListener('blur', () => { if (open) setTimeout(() => { if (open && document.activeElement !== input) show(false); }, 0); });
  window.addEventListener('keydown', (e) => {
    if (e.code !== OPEN_KEY || e.repeat || e.metaKey || e.ctrlKey || e.altKey || open || !net) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return;
    e.preventDefault(); e.stopImmediatePropagation();
    show(true);
  }, true);

  const api = {
    attach(r) {
      net = r;
      r.on('chat', (d) => {
        const text = clean(d && d.t);
        if (!text) return;
        add('them', text, cleanName(d.n) || partnerName() || 'Partner');
        box.classList.remove('ping'); void box.offsetWidth; box.classList.add('ping');
      });
    },
    open: () => show(true), close: () => show(false), lines: () => lines.slice(),
  };
  api.attach(room);
  draw();
  mounted = api;
  window.__chat = api;   // for tests
  return api;
}

const CSS = `
#coop-chat { position: fixed; right: var(--s4, 24px); bottom: max(110px, calc(var(--pu, 1px) * 110)); width: min(calc(var(--pu, 1px) * 340), calc(100vw - 48px));
  z-index: 40; font-family: var(--play-font, var(--font-ui)); font-size: var(--play-t-sm, 14px); color: var(--page, #ece7dd); pointer-events: none;
  display: flex; flex-direction: column; align-items: stretch; gap: 6px; }
#coop-chat .cc-log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
#coop-chat .cc-log li { position: relative; padding: 4px 10px 4px 13px; background: var(--play-strip, rgba(20, 21, 26, 0.84)); line-height: 1.35;
  overflow-wrap: anywhere; transition: opacity 900ms ease; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6); }
#coop-chat .cc-log li::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--accent, #d8392b); opacity: 0.85; }
#coop-chat .cc-log li.me::before { background: var(--page, #ece7dd); opacity: 0.5; }
#coop-chat .cc-log li b { font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; font-size: var(--play-t-xs, 12px); margin-right: 8px; color: var(--play-dim, #bdb8b0); }
#coop-chat .cc-log li.old { opacity: 0; }
#coop-chat.open .cc-log li.old { opacity: 1; }
#coop-chat .cc-form { display: none; pointer-events: auto; align-items: center; gap: 8px; padding: 4px 8px 4px 13px; position: relative;
  background: var(--play-strip, rgba(20, 21, 26, 0.84)); border: 1px solid var(--play-line, rgba(236, 231, 221, 0.6)); }
#coop-chat.open .cc-form { display: flex; }
#coop-chat .cc-in { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: inherit; font: inherit; padding: 4px 0; }
#coop-chat .cc-in::placeholder { color: var(--play-dim, #bdb8b0); }
#coop-chat .cc-hint { color: var(--play-dim, #bdb8b0); font-size: var(--play-t-xs, 12px); white-space: nowrap; }
#coop-chat .cc-hint kbd { margin: 0 3px 0 6px; }
#coop-chat .cc-x { flex: none; width: 26px; height: 26px; margin-left: 2px; padding: 0; display: grid; place-items: center; cursor: pointer;
  background: none; border: 1px solid var(--play-line, rgba(236, 231, 221, 0.6)); color: inherit; font: 400 22px/1 var(--font-ui); }
#coop-chat .cc-x:hover, #coop-chat .cc-x:focus-visible { background: var(--accent, #d8392b); border-color: var(--accent, #d8392b); outline: 0; }
#coop-chat .cc-tip { align-self: flex-end; display: flex; align-items: center; gap: 6px; color: var(--play-dim, #bdb8b0); font-size: var(--play-t-xs, 12px);
  text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.75; }
#coop-chat.open .cc-tip { display: none; }
#coop-chat.ping .cc-tip { animation: cc-ping 700ms ease; }
@keyframes cc-ping { 30% { opacity: 1; color: var(--page, #ece7dd); } }
`;
