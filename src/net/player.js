// The player: a nickname (asked once on New game, with a Skip) and, with it, a six-character save code. Named players
// have their progress and their save times kept online (Supabase project "by-a-thread", supabase/players.sql), so a
// save can follow them to another laptop by its code, and the Levels screen can list the fastest saves.
//
// Everything still lives in localStorage first ('bat.saved', 'bat.people', 'bat.progress', 'bat.lead'): the game reads
// only that, so it plays the same offline and for a player who skipped the name. This file copies it online when it
// can, and keeps what could not be sent ('bat.outbox') for the next page. Nothing personal is kept: a name, the levels
// beaten and the times.
import { SUPABASE } from './config.js';

const KEY = 'bat.player', OUT = 'bat.outbox', NAME_MAX = 12;

// One clean start for the jury demo (owner, 13 Dec): the first time a browser opens this build, every save made before
// it is cleared once, so the home screen offers only New game. After that it never runs again, so Continue comes back
// as soon as anyone plays. Settings (sound, keys, subtitles) are kept.
const PROGRESS = ['bat.saved', 'bat.people', 'bat.progress', 'bat.memory', 'bat.best', 'bat.player', 'bat.outbox', 'bat.hunt', 'bat.asked'];
// Settings > Reset game: the whole game back to a first visit on this browser (settings and keys stay). Online saves
// are not touched: a named player can still bring theirs back with their code.
export function resetGame() {
  try { for (const k of PROGRESS) localStorage.removeItem(k); } catch { /* storage off */ }
  try { for (const k of ['intro:seen', 'bat.aboutNote']) sessionStorage.removeItem(k); } catch { /* storage off */ }
  try { window.name = window.name.replace(/\s*intro:seen\b/g, ''); } catch { /* nothing */ }
}
try {
  if (localStorage.getItem('bat.reset') !== '2026-12-13') { resetGame(); localStorage.setItem('bat.reset', '2026-12-13'); }
} catch { /* storage off: nothing was kept anyway */ }
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no I, O, 0 or 1: a code is read out and typed by hand
const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage off: this visit only */ } };
const drop = (k) => { try { localStorage.removeItem(k); } catch { /* nothing kept */ } };

// what a name may hold: letters of any script, digits, spaces and . _ ' -, twelve at most
export const cleanName = (s) => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const okCode = (c) => /^[A-HJ-NP-Z2-9]{6}$/.test(c || '');
export const showCode = (c) => (okCode(c) ? `${c.slice(0, 3)} ${c.slice(3)}` : '');
function newCode() {
  const r = new Uint32Array(6);
  try { crypto.getRandomValues(r); } catch { for (let i = 0; i < 6; i += 1) r[i] = Math.floor(Math.random() * 2 ** 32); }
  return Array.from(r, (n) => LETTERS[n % LETTERS.length]).join('');
}

let me = (() => { const v = get(KEY, null); return v && typeof v === 'object' && cleanName(v.name) && okCode(v.code) ? { name: cleanName(v.name), code: v.code } : null; })();

const online = () => !!(SUPABASE.url && SUPABASE.key) && !new URLSearchParams(location.search).has('local');
async function rpc(fn, args, { keepalive = false } = {}) {
  if (!online()) throw new Error('offline');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`${SUPABASE.url}/rest/v1/rpc/${fn}`, { method: 'POST', keepalive, signal: ctl.signal,
      headers: { apikey: SUPABASE.key, Authorization: `Bearer ${SUPABASE.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!r.ok) throw Object.assign(new Error(`${fn}: ${r.status}`), { status: r.status });
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  } finally { clearTimeout(t); }
}

// ---- the copy online. Each call is queued first and taken off the queue once the server has it.
const profile = () => ({ p_code: me.code, p_name: me.name, p_lead: get('bat.lead', 'sam') === 'tanu' ? 'tanu' : 'sam',
  p_saved: (Array.isArray(get('bat.saved', [])) ? get('bat.saved', []) : []).slice(0, 12), p_people: get('bat.people', {}) || {}, p_progress: Math.min(6, Math.max(1, Number(get('bat.progress', {})?.mission) || 1)) });
let flushing = null;
function flush() {
  if (flushing || !online()) return flushing || Promise.resolve();
  flushing = (async () => {
    for (;;) {
      const q = get(OUT, []); const job = Array.isArray(q) ? q[0] : null;
      if (!job) break;
      // a job is [fn, args]. The profile is always sent as it is now, not as it was when it was queued.
      const args = job[0] === 'bat_save' ? (me && me.code === job[1]?.p_code ? profile() : null) : job[1];
      try { if (args) await rpc(job[0], args, { keepalive: true }); }
      catch (e) { if (!(e.status >= 400 && e.status < 500)) break; }   // offline or the server is down: keep it for later. A refused job is dropped.
      const now = get(OUT, []); set(OUT, Array.isArray(now) ? now.slice(1) : []);
    }
  })().finally(() => { flushing = null; });
  return flushing;
}
function queue(fn, args) {
  const q = get(OUT, []); const list = Array.isArray(q) ? q : [];
  if (fn === 'bat_save' && list.some((j) => j[0] === 'bat_save' && j[1]?.p_code === args.p_code)) { flush(); return; }
  set(OUT, [...list, [fn, args]].slice(-40)); flush();
}

// ---- the level clock: from the first time the level takes the mouse to the save, tries and all
let clockAt = null, lastRun = 0;
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement && clockAt == null) clockAt = performance.now(); });
const coopPage = () => /^[A-Za-z]{4}$/.test(new URLSearchParams(location.search).get('room') || '');
// a level says somebody was saved: window event 'bat:beaten' { id, secs? } (src/ui/access.js beaten(), the skywalk)
window.addEventListener('bat:beaten', (e) => {
  const id = Number(e.detail?.id), now = performance.now();
  if (!me || !(id >= 1 && id <= 6) || now - lastRun < 4000) return;
  lastRun = now;
  const secs = Number.isFinite(e.detail?.secs) ? e.detail.secs : (now - (clockAt ?? 0)) / 1000;
  clockAt = null;   // a replay on the same page is timed afresh
  const timed = secs >= 5 && secs < 7200;   // anything else is not a played save (a test jump, a page left open overnight)
  const best = get('bat.best', {}) || {};
  if (timed && !(best[id] <= secs)) set('bat.best', { ...best, [id]: Math.round(secs * 10) / 10 });
  // the level writes the save into localStorage in this same moment: send the profile once it has
  setTimeout(() => { if (!me) return; queue('bat_save', profile()); if (timed) queue('bat_run', { p_code: me.code, p_level: id, p_secs: Math.round(secs * 10) / 10, p_coop: coopPage() }); }, 50);
});

const fresh = () => { for (const k of ['bat.saved', 'bat.people', 'bat.progress', 'bat.memory', 'bat.best']) drop(k); };
const changed = () => window.dispatchEvent(new CustomEvent('bat:player', { detail: me ? { ...me } : null }));

export const player = {
  NAME_MAX,
  get name() { return me?.name || ''; },
  get code() { return me?.code || ''; },
  get online() { return online(); },
  get best() { return get('bat.best', {}) || {}; },
  // New game with a name. The same name carries on; the first name on this laptop keeps what was played so far;
  // a different name is somebody new, who starts the night from the beginning with a code of their own.
  enter(name) {
    const n = cleanName(name); if (!n) return false;
    if (me && me.name.toLowerCase() === n.toLowerCase()) me = { ...me, name: n };
    else { if (me) fresh(); me = { name: n, code: newCode() }; }
    set(KEY, me); queue('bat_save', profile()); changed(); return true;
  },
  // the same player, spelled differently (Settings)
  rename(name) { const n = cleanName(name); if (!n) return false; if (!me) return player.enter(n); me = { ...me, name: n }; set(KEY, me); queue('bat_save', profile()); changed(); return true; },
  // play on without a name: this laptop forgets who was playing (their save stays online under their code).
  // startOver: somebody else sat down, so the progress on this laptop goes too
  forget(startOver = false) { if (startOver && me) fresh(); me = null; drop(KEY); changed(); },
  sync() { if (me) queue('bat_save', profile()); else flush(); },
  // bring a save to this laptop by its code. Resolves to { name, saved } or throws 'none' (no such code) / 'offline'.
  async load(code) {
    const c = cleanCode(code); if (!okCode(c)) throw new Error('none');
    let row; try { row = await rpc('bat_load', { p_code: c }); } catch { throw new Error('offline'); }
    if (!row || !cleanName(row.name)) throw new Error('none');
    me = { name: cleanName(row.name), code: c }; set(KEY, me);
    set('bat.saved', Array.isArray(row.saved) ? row.saved.filter((v) => typeof v === 'number' || v === 'end').slice(0, 12) : []);
    set('bat.people', row.people && typeof row.people === 'object' ? row.people : {});
    set('bat.progress', { mission: Math.min(6, Math.max(1, Number(row.progress) || 1)) });
    set('bat.lead', row.lead === 'tanu' ? 'tanu' : 'sam'); drop('bat.memory');
    changed(); return { name: me.name, saved: get('bat.saved', []) };
  },
  // the fastest saves of a level: [{ name, secs, coop }]. Kept for a minute, so moving along the rows does not ask again.
  board(level) {
    const hit = boards.get(level);
    if (hit && performance.now() - hit.at < 60000) return hit.rows;
    const rows = rpc('bat_board', { p_level: level, p_limit: 5 }).then((r) => (Array.isArray(r) ? r.map((x) => ({ name: cleanName(x.name), secs: Number(x.secs), coop: !!x.coop })).filter((x) => x.name && x.secs > 0) : []));
    rows.catch(() => boards.delete(level));
    boards.set(level, { at: performance.now(), rows }); return rows;
  },
};
const boards = new Map();
// 71.4 reads "1:11.4"
export const clockText = (secs) => { const s = Math.max(0, Number(secs) || 0), m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };

// ---- the partner in a co-op room (src/net/room.js sets it when their hello arrives)
let partner = '';
export const partnerName = () => partner;
export function setPartnerName(n) { partner = cleanName(n); }
// "Riya" alone, "Riya and Arjun" together; '' when nobody gave a name
export const names = () => (me ? (coopPage() && partner ? `${me.name} & ${partner}` : me.name) : '');
// the words over a save, with the player's name in place of "You": "You saved Grace" reads "Riya saved Grace".
// Only what is written on the screen: nobody in the game says the name out loud (the voices are recorded).
export function personal(text) {
  const n = names(); if (!n || typeof text !== 'string') return text;
  if (/^You both\b/i.test(text)) return n.includes(' & ') ? text.replace(/^You both\b/i, n) : text;   // both names, or it stays "You both"
  return text.replace(/^You (saved|made it)\b/i, `${n} $1`);
}
// in a co-op room, "your partner" on the screen is the partner's own name
export function partnerText(text) {
  if (!partner || typeof text !== 'string' || !coopPage()) return text;
  return text.replace(/\b[Yy]our partner\b/g, partner);
}

window.addEventListener('online', () => flush());
flush();
