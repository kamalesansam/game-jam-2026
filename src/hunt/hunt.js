// The hunt (owner, 13 Dec: "there's no level at all, all of these floors are one level"). After the skywalk the tower is
// one night: a hint vision in the lift shows a little of what is coming for the next person to die, never who or where,
// the player picks the floor, and the right floor is that person's save. Saved, back in the lift, the next vision, until
// everyone is safe. The order is the night's own: whoever dies first is next.
//
// What the hunt knows lives in localStorage, so it outlives each page (one page per floor, see src/main.js):
//   { saved: [floor ids], seen: { floor: hints seen }, tries: { floor: wrong floors tried },
//     clues: [{ who, text }] what the people of the tower told the leads when asked (src/ui/clues.js) }
// The lift page (src/lift-main.js) reads and writes it; a floor's page only marks its person saved.

// whoever dies first, first: the floor, its page's level, the person and the minute (each level file's own clock)
export const ORDER = [
  { floor: 15, level: 2, who: 'grace', name: 'Grace', at: [23, 14, 0] },
  { floor: 21, level: 3, who: 'joel', name: 'Joel', at: [23, 16, 0] },
  { floor: 3, level: 4, who: 'frank', name: 'Frank', at: [23, 18, 0] },
  { floor: 29, level: 5, who: 'claire', name: 'Claire', at: [23, 20, 0] },
];
// seconds on the lift's clock from the vision to the minute it happens. At least five minutes (owner, 13 Dec: keep the
// clocks, but give the player breathing time to walk the floors, talk to people and collect clues)
export const LEAD_TIME = 120;   // owner, 13 Dec 08:30 UTC: "a little less, like around 2 minutes"
export const FLOOR_TIME = 120;   // the least any floor's own clock gives, once the leads step out on it

const KEY = 'bat.hunt';
const blank = () => ({ saved: [], seen: {}, tries: {}, told: false, clues: [] });
export function load() {
  try { return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY) || 'null') || {}) }; } catch { return blank(); }
}
export function store(h) { try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* private window: the hunt lives on this page only */ } }
// a new night: the skywalk was just survived
export function reset() { const h = blank(); store(h); return h; }
// the next person whose minute is coming, or null once everyone is safe
export const next = (h = load()) => ORDER.find((o) => !h.saved.includes(o.floor)) || null;
export const byFloor = (floor) => ORDER.find((o) => o.floor === floor) || null;
export function markSaved(floor) {
  const h = load();
  if (!h.saved.includes(floor)) h.saved.push(floor);
  store(h);
  return h;
}

// is this page part of the hunt (it came from the hunt's lift)?
export const inHunt = (q = new URLSearchParams(location.search)) => q.has('hunt');
// the lift, with the leads in it, at `from`. Two laptops carry their room along.
export function liftPage(from, q = new URLSearchParams(location.search)) {
  const to = new URLSearchParams({ from: String(from) });
  for (const k of ['room', 'as', 'lead', 'local']) if (q.has(k)) to.set(k, q.get(k));
  return '/lift.html?' + to;
}
// a floor's page, as the hunt opens it
export function floorPage(o, extra = new URLSearchParams()) {
  const to = new URLSearchParams({ level: String(o.level), from: 'lift', hunt: '1' });
  for (const [k, v] of extra) to.set(k, v);
  return '/?' + to;
}

// a clue: what someone said when the leads asked them, kept for the night (the notebook, src/ui/clues.js). True if new.
export function addClue(who, text) {
  const h = load();
  if (!Array.isArray(h.clues)) h.clues = [];
  if (h.clues.some((c) => c.text === text)) return false;
  h.clues.push({ who, text });
  store(h);
  return true;
}
export const clues = () => { const c = load().clues; return Array.isArray(c) ? c : []; };

// Telling people the vision (owner, 13 Dec): nothing on screen says who dies first or where. The lead can tell anyone
// they talk to what they saw, and that person guesses where in the tower it could be, from what they know of it. Only
// a guess, never sure (owner, 13 Dec: they might suggest, but never say it confidently), the person it is about too. What the lead says is the first look of the next person's vision.
const SAW = {
  15: { say: 'I saw a drop of water swelling on a cold pipe, right over a power strip. And a clock. Eleven fourteen.',
    them: 'A sweating pipe over a power strip? I am not sure. A kitchen, maybe? The cafe on fifteen might have something like that.',
    own: 'A sweating pipe? Hm. Ours does drip a bit, near the strip. But that could be anywhere, love.' },
  21: { say: 'I saw a pin sliding out of something heavy. And a clock. Eleven sixteen.',
    them: 'A pin out of something heavy? No idea. Weights, maybe? I think there is a gym somewhere up on twenty-one.',
    own: 'A pin? Hm. One of these machines has a loose one, I think. Could be anything, though.' },
  3: { say: 'I saw a steel flask by a stair door, at the top of a ramp. And a clock. Eleven eighteen.',
    them: 'A ramp and a stair door? Not sure. The car park down in the basement has ramps, maybe?',
    own: 'A flask by a stair door? Hm. People leave all sorts by the doors down here. Maybe.' },
  29: { say: 'I saw a coaster a hair over the edge of a bar. And a clock. Eleven twenty.',
    them: 'A bar? I do not know. I think the studio up at the top has one. Twenty-nine, maybe?',
    own: 'A coaster on the edge of a bar? Hm. There is a bar up here, but I really could not say.' },
};
// what the lead says about the vision, and what `who` (a person's id) answers; null before any vision this night
export function sawTalk(who, h = load()) {
  const up = next(h);
  if (!up || !SAW[up.floor] || !(h.told || (h.seen || {})[up.floor])) return null;
  const s = SAW[up.floor];
  return { say: s.say, reply: up.who === who ? s.own : s.them };
}
