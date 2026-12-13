// The next part, fetched while this one is on screen. A small ring in a bottom corner fills as it arrives.
//
// Every level is its own page (src/main.js), so the page you leave takes everything it had with it: the browser frees
// its models, its textures and its code, and nothing from a part you have finished stays in memory. What this module
// adds is the other half: while you are in one part, the files of the next one come down quietly into the browser's
// cache (not into memory: each body is read for its size and dropped). When you go on, the next page finds most of
// what it needs already there, and its own loading screen only shows for what had not arrived yet.
//
// What a part needs: public/next/<part>.json (the models, rooms, pictures and voices its page fetched, recorded by
// tools/next/record.cjs) and next/code.json (its scripts and styles, written at build time by the plugin in
// vite.config.js; absent in dev, where the scripts are not bundled).
//
// loadNext('skywalk', { label: 'Level 1' }) starts it. Nothing is fetched twice, and a part already fetched on an
// earlier visit is quick, since the browser only asks whether each file has changed.
import './next-ring.css';

const AT_ONCE = 3;           // files in flight together: enough to fill a slow line, few enough to leave room for the page
const LINGER_MS = 1600;      // the full ring stays this long, then fades

const R = 15, C = 2 * Math.PI * R;
let ring = null;

function makeRing(label) {
  const el = document.createElement('div');
  el.id = 'next-ring';
  el.setAttribute('role', 'progressbar');
  el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100'); el.setAttribute('aria-valuenow', '0');
  el.setAttribute('aria-label', `Loading ${label} in the background`);
  el.title = `Loading ${label}`;
  el.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="track" cx="20" cy="20" r="${R}"/><circle class="arc" cx="20" cy="20" r="${R}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${C.toFixed(2)}"/></svg>`;
  document.body.append(el);
  const arc = el.querySelector('.arc');
  let shown = -1;
  return {
    set(f) {
      const pct = Math.floor(f * 100);
      if (pct === shown) return;
      shown = pct;
      arc.style.strokeDashoffset = (C * (1 - f)).toFixed(2);
      el.setAttribute('aria-valuenow', String(pct));
      el.title = `Loading ${label}: ${pct}%`;
    },
    done() {
      this.set(1);
      el.classList.add('done');
      setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 600); }, LINGER_MS);
    },
    remove() { el.remove(); },
  };
}

async function list(part) {
  const json = async (url) => { try { const r = await fetch(url, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } };
  const [data, code] = await Promise.all([json(`/next/${part}.json`), json('/next/code.json')]);
  const files = new Map();
  for (const [url, bytes] of [...(data?.files || []), ...(code?.[`${part}.html`] || [])]) if (!files.has(url)) files.set(url, bytes > 0 ? bytes : 1);
  return [...files];
}

// fetch one file into the cache, counting its bytes as they arrive; its body is not kept
async function take(url, bytes, add, signal) {
  let got = 0;
  try {
    const res = await fetch(url, { priority: 'low', signal });
    if (!res.ok || !res.body) { add(bytes); return; }
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const n = Math.min(value.byteLength, bytes - got);   // the list's size is the cap: a file that grew never overfills the ring
      if (n > 0) { got += n; add(n); }
    }
  } catch { /* gone or stopped: its page will fetch it */ }
  if (got < bytes) add(bytes - got);   // counted as settled either way, so the ring always finishes
}

/** Fetch the files of `part` in the background, with the ring in the corner. Resolves when all have settled. */
export async function loadNext(part, { label = 'the next part', corner = 'right', raise = false } = {}) {
  if (ring || navigator.connection?.saveData) return;
  const files = await list(part);
  if (!files.length) return;
  const total = files.reduce((t, [, b]) => t + b, 0);
  let have = 0, raf = 0;
  ring = makeRing(label);
  const el = document.getElementById('next-ring');
  el.dataset.corner = corner;
  if (raise) el.dataset.raise = '';
  const draw = () => { raf = 0; ring.set(Math.min(1, have / total)); };
  const add = (n) => { have += n; if (!raf) raf = requestAnimationFrame(draw); };
  const stop = new AbortController();
  addEventListener('pagehide', () => stop.abort(), { once: true });
  window.__next = { part, total, get have() { return have; } };
  const queue = [...files];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (queue.length && !stop.signal.aborted) { const [url, bytes] = queue.shift(); await take(url, bytes, add, stop.signal); }
  }));
  ring.done();
}
