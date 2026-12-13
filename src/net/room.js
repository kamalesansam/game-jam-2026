// Two laptops in one room, joined by a four-letter code. Spec: docs/superpowers/specs/2026-12-11-by-a-thread-story.md,
// section 7. Because every chain is scripted, the laptops share only a little: where each lead stands a few times a
// second, each press of E with its moment on the chain clock, and (from the host) the level's phase and clock.
//
// The messages go over a Supabase Realtime channel (Sam's choice, 11 Dec): no tables, no server of our own. With no
// Supabase project set (src/net/config.js), or with ?local in the address, a BroadcastChannel stands in: two tabs of
// the same browser on one laptop can then play together, which is how the co-op is tested.
import { SUPABASE } from './config.js';
import { player, setPartnerName } from './player.js';
import { mountChat } from './chat.js';

const GONE_AFTER = 3.5;   // seconds without a word from the partner before they count as gone

export const supabaseReady = () => !!(SUPABASE.url && SUPABASE.key);

// role: 'host' or 'guest'. Returns { send(type, data), on(type, fn), onPartner(fn), here, close() }.
// onPartner(fn) is called with true when the partner arrives and false when they leave.
// A level page gets the small chat box (src/net/chat.js); the menu's waiting screen passes { chat: false }.
export async function openRoom(code, role, { chat = true } = {}) {
  const local = !supabaseReady() || new URLSearchParams(location.search).has('local');
  const handlers = new Map(), partnerFns = new Set();
  const room = {
    code, role, local, here: false, lastHeard: 0, partner: null,
    on(type, fn) { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type).add(fn); return () => handlers.get(type).delete(fn); },
    onPartner(fn) { partnerFns.add(fn); return () => partnerFns.delete(fn); },
    send() {}, close() {},
  };
  const me = role, other = role === 'host' ? 'guest' : 'host';
  const setHere = (on, info) => {
    if (on) room.lastHeard = performance.now();
    // a hello from a different page than the last one: they reloaded so fast that they were never seen to go (the
    // goodbye of a closing page is often lost). Say they left and came back, so nobody plays on against what the
    // old page last sent.
    const fresh = on && room.here && info && room.partner && info.sid && room.partner.sid && info.sid !== room.partner.sid;
    if (info) { room.partner = info; setPartnerName(info.name); }   // their nickname, for the words on screen
    if (fresh) { for (const fn of partnerFns) fn(false); for (const fn of partnerFns) fn(true); return; }
    if (room.here === on) return;
    room.here = on;
    for (const fn of partnerFns) fn(on);
  };
  const deliver = (msg) => {
    if (!msg || msg.from !== other) return;
    setHere(true, msg.type === 'hi' ? msg.data : null);
    const fns = handlers.get(msg.type);
    // a message this game did not write, or one that lost its data on the way, must not take the level down: a
    // listener that cannot read it is skipped, and the others still hear it
    if (fns) for (const fn of fns) { try { fn(msg.data); } catch (err) { console.warn('room: could not read a', msg.type, 'message', err); } }
  };
  // a hello every second: it says I am still here, and who I am playing
  let hello = { sid: Math.random().toString(36).slice(2, 10), name: player.name };   // sid: this page, so a reload can be told from the page before it. name: the player's nickname
  room.hello = (info) => { hello = { ...hello, ...info, name: player.name }; room.send('hi', hello); };
  const beat = setInterval(() => {
    room.send('hi', hello);
    if (room.here && performance.now() - room.lastHeard > GONE_AFTER * 1000) setHere(false);
  }, 1000);

  if (local) {
    const ch = new BroadcastChannel('bat-room-' + code);
    ch.onmessage = (e) => deliver(e.data);
    room.send = (type, data) => ch.postMessage({ from: me, type, data });
    room.close = () => { clearInterval(beat); room.send('bye'); ch.close(); };
  } else {
    const { createClient } = await import('@supabase/supabase-js');
    const client = createClient(SUPABASE.url, SUPABASE.key, { realtime: { params: { eventsPerSecond: 30 } }, auth: { persistSession: false } });
    const ch = client.channel('bat-room-' + code, { config: { broadcast: { self: false, ack: false } } });
    ch.on('broadcast', { event: 'm' }, ({ payload }) => deliver(payload));
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 10000);
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') { clearTimeout(t); resolve(); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(t); reject(new Error(status)); }
      });
    });
    room.send = (type, data) => { ch.send({ type: 'broadcast', event: 'm', payload: { from: me, type, data } }); };
    room.close = () => { clearInterval(beat); try { room.send('bye'); } catch { /* gone already */ } client.removeChannel(ch); };
  }
  room.on('bye', () => setHere(false));
  window.addEventListener('pagehide', () => room.close(), { once: true });
  room.send('hi', hello);
  if (chat) { try { mountChat(room); } catch (err) { console.warn('room: no chat box', err); } }
  return room;
}

// The room this page was opened for: /?level=2&room=ABCD&as=host (or as=guest). Null when playing solo.
export function roomFromAddress() {
  const q = new URLSearchParams(location.search);
  const code = (q.get('room') || '').toUpperCase(), role = q.get('as');
  if (!/^[A-Z]{4}$/.test(code) || !['host', 'guest'].includes(role)) return null;
  return { code, role };
}
