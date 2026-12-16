import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from '../missions/hud.js';
import { makePrompts } from '../ui/prompt.js';
import { makeChoice } from '../ui/choice.js';
import { makeOrders } from '../ui/orders.js';
import { initNav, makeNav } from '../engine/nav.js';
import { makeTalk } from '../story/talk.js';
import { captions, readFor } from '../story/captions.js';
import { portraitOf } from '../ui/deathcard.js';
import { sound } from '../engine/sound.js';
import { turn } from './lines.js';
import { prop, part } from '../engine/assets.js';
import { music } from '../engine/music.js';
import { access } from '../ui/access.js';
import { makeSaveBeat } from '../ui/savebeat.js';
import { mark } from '../ui/tally.js';
import { openRoom, roomFromAddress } from '../net/room.js';
import { makeBursts } from './bursts.js';
import { FLOORS } from '../tower/floors.js';
import { work } from '../engine/activity.js';
import { hintFilm } from '../cinema/hint-film.js';
import { FLOOR_TIME, sawTalk } from '../hunt/hunt.js';
import { notebook } from '../ui/clues.js';
import { makeHands, handSound } from './hands.js';

// a line that names keys (W A S D, E, R): the same line with the keys the player chose (Settings, Keys)
const keysOf = (text) => String(text).replace(/\b[WASDEQR]\b/g, (k) => access.show(k));

// One level of the night after the kitchen: the gym (Joel), the car park (Frank), the studio (Claire), the west landing.
// The rooms and the chains are teammate t4nu's level spaces (branch tx4nu-dev: gym3.js, carpark4.js, studio5.js), played
// the way the kitchen and the tower hunt are on main:
//
//   1. a hint: one short vision of a small thing in this room, never the death (owner, 12 Dec: only level 1 shows a
//      death before it happens). More hints cut in while the lead has saved nothing, each showing a little more.
//   2. the room, with the clock running down to the minute it happens. Everything that can save the person carries the
//      shared prompt (src/ui/prompt.js): name, key, what the key does. Talking uses the shared answers (src/ui/choice.js).
//   3. the minute comes (or T, once something has been done): the night plays out, with what you did in it.
//      Saved: on to the next level. Not saved: the chain runs whole, in front of you, the red card, and the level
//      starts again. No gore: the film cuts before anything touches anyone.
//
// A level file exports { id, room, floor, who, start, clock, read, card, text, saves, talk, hints, make(room, kit) }.
// make() returns { T, pose(t, cut), live(cut), events, falls(cut) }:
//   cut     { root, a, b, away, moved: Set }: what was done before the minute came
//   live    the shots of the night as it really plays (src/cinema/cinema.js), given what was cut
//   events  [[t, (cut, kit) => {}]]: sparks, dust and sounds fired once as the chain clock passes t
//   falls   whether the thing still comes down
const NONE = () => ({ root: false, a: false, b: false, away: false, moved: new Set() });
// t4nu's sound names, on main's recordings (public/sfx: the owner wants real recordings, never built tones)
const SND = { crash: 'tray_crash', bang: 'brace_hit', spark: 'arc_1', surge: 'arc_2', slide: 'scrape', peg: 'peg_snap', steam: 'pipe_burst', valve: 'pipe_burst',
  glass: 'glass_crack', box: 'rib_hit', pans: 'tray_crash', switch: 'locked', tear: 'metal_tear', groan: 'groan', fall: 'collapse' };
// cues that are a thing knocking down, by what it is made of: 'tray' was strip_land, a recording of glass breaking,
// so a steel flask or a barbell plate landing broke glass
const KNOCKS = { tray: ['metal', 0.7] };
const cue = (n) => { if (KNOCKS[n]) sound.hit(...KNOCKS[n]); else sound.play(SND[n] || n); };
const pad = (n) => String(n).padStart(2, '0');

export async function makeFloorLevel({ cfg, room, play, scene, camera, renderer, cinema, post }) {
  // at least five minutes on every floor's clock (owner, 13 Dec: breathing time to look round, ask and find clues)
  if (cfg.who && cfg.read < FLOOR_TIME) cfg.read = FLOOR_TIME;
  const hintGap = () => 30 + Math.random() * 20;   // seconds between the hints that cut in while nothing is done
  const hud = makeHud(camera);
  const prompts = makePrompts(camera);
  const chat = makeChoice();
  const talk = makeTalk(camera), talkLayer = document.getElementById('talk');
  const bursts = makeBursts(room.group);
  const q = new URLSearchParams(location.search);
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => media.matches || !!st.calm;
  const tmp = new THREE.Vector3();
  // the floor's lift doors (src/tower/floors.js): the leads start a few steps out of them, and they are the way on
  const lift = FLOORS[cfg.floor] && FLOORS[cfg.floor].lift;

  // ------------------------------------------------------------ people
  const player = play.player;
  // these rooms have no steps: nobody steps up onto a bench or a box (Jolt's default lets a character climb 40 cm)
  try { const su = play.physics.update.mWalkStairsStepUp; su.SetY(0.06); play.physics.update.mWalkStairsStepUp = su; } catch { /* older build */ }
  const mk = async (name, at) => {
    const a = new Actor(name, play.physics, at[0], at[1]);
    const p = await loadPerson(name); a.setModel(p.model, p.clips, p.height); a.id = p.id;
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', cfg.start.b);
  // the finale (who.id 'partner'): the one in danger is the other lead, who stands where they stand and is never placed
  const duo = !!cfg.who && cfg.who.id === 'partner';
  const W = duo ? { ...cfg.who, id: partner.id, name: partner.id[0].toUpperCase() + partner.id.slice(1) } : cfg.who;
  const who = duo ? partner : W ? await mk(W.id, W.at) : null;
  if (who && !duo) who.ghost = true;   // set down on their spot, through the furniture they work at
  const faceOf = (at, to) => Math.atan2(to[0] - at[0], to[1] - at[1]);
  // the finale's films show the two leads themselves: for a film they stand on the level's marks (who.marks, Sam's then
  // Tanu's), facing what is coming. The function it returns puts them back where they stood.
  function onMarks() {
    const stood = [player, partner].map((p) => [p, p.pos.x, p.pos.z, p.facing]);
    for (const p of [player, partner]) { const m = W.marks[p.id === 'sam' ? 0 : 1]; p.teleport(m[0], m[1], faceOf(m, W.danger)); p.root.visible = true; }
    return () => { for (const [p, x, z, f] of stood) p.teleport(x, z, f); };
  }
  // the save moment, the same on every level (src/ui/savebeat.js): they turn, the word SAVED, then the reward and the faces
  const beat = makeSaveBeat({ play, camera });
  // faces and screams (src/engine/react.js, the premonition thread's): used only when that file is in the build
  let react = () => {}, afterVision = null;
  for (const load of Object.values(import.meta.glob('../engine/react.js'))) load().then((m) => { react = m.react || react; if (m.readyFace) for (const a of [player, partner, who]) if (a) try { m.readyFace(a); } catch { /* no face */ } }).catch(() => {});
  // what the leads say to each other after a vision (src/story/banter.js, when it is in the build)
  for (const load of Object.values(import.meta.glob('../story/banter.js'))) load().then((m) => { afterVision = m.afterVision || null; }).catch(() => {});
  // what this person remembers of the leads from earlier in the night (src/story/memory.js, when it is in the build)
  let recall = null, againReply = null, met = false;
  for (const load of Object.values(import.meta.glob('../story/memory.js'))) load().then((m) => { recall = m.recall || null; againReply = m.againReply || null; }).catch(() => {});
  // a warning from someone who already got them off the glass tonight is answered differently (memory.js againReply)
  const again = (i, text, reply) => { const kind = i === 0 ? 'warn' : /saw the future|how tonight ends/i.test(text) ? 'future' : null; let r = null; if (kind && againReply) { try { r = againReply(W.id, kind); } catch { r = null; } } return (typeof r === 'string' ? r : r && r.text) || reply; };

  // ------------------------------------------------------------ the chain
  const kit = { room, bursts, scene, camera, reduced, prop, part, who, sound: { play: cue } };
  const chain = cfg.make(room, kit);
  const T = chain.T;
  const st = { phase: 'off', left: cfg.read, t: 0, cut: NONE(), n: 0, paused: false, menu: false, calm: false, carry: {}, set: {}, pressed: {}, done: {}, told: {}, hint: 0, hintIn: 0, cardT: 0, missT: 0, doneT: 0, asked: 0, asked2: new Set(), result: null };
  const dead = (cut) => chain.falls(cut) && !cut.away;
  let fired = -Infinity;
  // the world at chain time t, and whatever that moment sets off (each event once, as the clock passes it)
  function poseAt(t, cut, quiet = false) {
    chain.pose(t, cut);
    if (!quiet) for (const [at, fn] of chain.events) if (at > fired && at <= t) fn(cut, kit);
    fired = quiet ? fired : Math.max(fired, t);
    holdCarried();
  }

  // ------------------------------------------------------------ two laptops (src/net/room.js): the host runs the level
  let coop = null;
  const link = roomFromAddress();
  if (link) {
    try {
      const net = await openRoom(link.code, link.role);
      coop = { ...link, room: net, host: link.role === 'host', remote: null, sentAt: 0 };
      net.hello({ lead: player.id, level: cfg.id });
      net.on('p', (m) => { coop.remote = m; if (!coop.host && m.s) applyHost(m.s); });
      net.on('use', (m) => { if (coop.host && st.phase === 'read') { partner.play('reach', { once: true }); doSave(m.id, 'guest', m.how); } });
      net.on('run', () => { if (coop.host) runNow(); });
      net.on('vision', (m) => { if (!coop.host) vision(m.i); });
      net.on('next', () => { if (!going) { going = true; location.assign(nextPage()); } });
    } catch (err) { console.warn('co-op room could not open, playing solo', err); }
  }
  const together = () => !!coop && coop.room.here;
  const leads = () => !coop || coop.host || !coop.room.here;   // this laptop decides what happens next
  const me = () => (coop && !coop.host ? 'guest' : 'host');
  const nextPage = () => (!cfg.next ? '/' : cfg.hunt ? cfg.next : cfg.last ? cfg.next : cfg.next + '&from=lift' + (coop ? `&room=${coop.code}&as=${coop.role}&lead=${player.id}${q.has('local') ? '&local' : ''}` : ''));   // after the last floor: the ending
  function driveRemote(dt) {
    const m = coop.remote;
    if (!m || partner.busy) { partner.walk(0, 0, dt); return; }
    const dx = m.x - partner.pos.x, dz = m.z - partner.pos.z, d = Math.hypot(dx, dz);
    if (d > 2.5) { partner.teleport(m.x, m.z, m.f); return; }
    if (d > 0.12) partner.walk(dx / d, dz / d, dt, { cap: Math.max(0.3, d * 3.5) });
    else { partner.walk(0, 0, dt); let k = m.f - partner.facing; k = Math.atan2(Math.sin(k), Math.cos(k)); partner.facing += k * Math.min(1, dt * 8); }
  }
  function coopSend() {
    const now = performance.now();
    if (!coop || now - coop.sentAt < 120) return;
    coop.sentAt = now;
    const m = { x: +player.pos.x.toFixed(3), z: +player.pos.z.toFixed(3), f: +player.facing.toFixed(3) };
    if (coop.host) m.s = { n: st.n, ph: st.phase, left: +st.left.toFixed(2), cut: { root: st.cut.root, a: st.cut.a, b: st.cut.b, away: st.cut.away }, moved: [...st.cut.moved], carry: st.carry, set: st.set, hp: hands.snap() };
    coop.room.send('p', m);
  }
  // the guest follows the host's level: its round, its clock and everything saved so far
  function applyHost(h) {
    if (st.phase === 'off') return;
    if (h.n > st.n && st.phase !== 'chain') { newRound(h.n); }
    if (st.phase !== 'read' && st.phase !== 'card') return;
    const was = st.cut.away;
    const before = JSON.stringify([st.cut.root, st.cut.a, st.cut.b, [...st.cut.moved]]);
    st.left = h.left; st.cut = { ...h.cut, moved: new Set(h.moved) }; st.carry = h.carry || {}; st.set = h.set || {};
    hands.apply(h.hp);
    if (before !== JSON.stringify([st.cut.root, st.cut.a, st.cut.b, [...st.cut.moved]])) poseAt(0, st.cut, true);
    if (st.cut.away && !was) sendAway();
    for (const s of cfg.saves) if (s.apply) s.apply(room, !!isDone(s));
    if (h.ph === 'chain') runChain();
    else if (h.ph === 'done' && st.phase === 'read') savedNow();
  }

  // ------------------------------------------------------------ saving them
  const propOf = (s) => room.props[s.prop];
  const rest = new Map();
  for (const s of cfg.saves) if (s.prop && propOf(s)) rest.set(s.id, { p: propOf(s).position.clone(), q: propOf(s).quaternion.clone() });
  const isDone = (s) => (s.kind === 'carry' || s.kind === 'snap' ? st.cut.moved.has(s.prop) : s.kind === 'hold' || s.kind === 'block' ? !!st.done[s.id] : !!st.cut[s.cut]);
  // ---- hands on (src/levels/hands.js): loose things picked up, set down anywhere, thrown, pushed. The saves of kind
  // 'hold' ({ prop, away }: it counts while it is more than `away` metres from where it stood) and 'block' ({ at: [x, z],
  // within, heavy }: anything of `heavy` kg or more lying within `within` metres of that spot) are read from where
  // things really are, every step, so a thing put back undoes its save.
  const hands = makeHands({ play, room, specs: cfg.hands || {}, actorOf: (by) => (by === me() ? player : partner) });
  if (coop && !coop.host) hands.follow();
  const hv = new THREE.Vector3(), hv2 = new THREE.Vector3();
  const snapTo = (s, out) => (typeof s.at === 'function' ? s.at(out) : out.fromArray(s.at));
  function cutsFromSaves() {
    for (const k of ['root', 'a', 'b']) st.cut[k] = cfg.saves.some((s) => s.cut === k && (s.kind === 'press' ? !!st.pressed[s.id] : s.kind === 'carry' || s.kind === 'snap' ? st.cut.moved.has(s.prop) : !!st.done[s.id]));
  }
  function judge() {
    let changed = false;
    for (const s of cfg.saves) {
      let now;
      if (s.kind === 'hold') now = hands.away(s.prop) > (s.away ?? 0.5);
      // a thing that clicks into place (Tanu's collar, tx4nu-dev gym3.js): brought close enough to where it goes, in
      // hand or set down, or put there with E, it snaps on and stays. It is not undone by anything but a new round.
      else if (s.kind === 'snap') { if (st.done[s.id]) continue; const to = snapTo(s, hv2); now = !!to && (st.snapNow === s.id || hands.centre(s.prop, hv).distanceTo(to) < (s.within ?? 0.6)); if (now) hands.pin(s.prop); }
      else if (s.kind === 'block') now = hands.items.some((h) => !h.by && (h.spec.mass ?? 1) >= (s.heavy ?? 4) && h.name !== s.not && (hands.centre(h.name, hv), hv.y < 0.9 && Math.hypot(hv.x - s.at[0], hv.z - s.at[1]) < (s.within ?? 0.5)));
      else continue;
      if (now === !!st.done[s.id]) continue;
      st.done[s.id] = now; changed = true;
      if (s.kind === 'snap') st.cut.moved.add(s.prop);
      if (s.kind === 'hold') { if (now) st.cut.moved.add(s.prop); else st.cut.moved.delete(s.prop); }
      if (s.moves && s.kind === 'block') { if (now) st.cut.moved.add(s.moves); else st.cut.moved.delete(s.moves); }
      if (now && !st.told[s.id]) { st.told[s.id] = true; const h = s.prop && hands.byName[s.prop]; if (h && s.sound === 'tray') sound.hit(h.spec.sound || 'wood', 0.5); else cue(s.sound || 'tray'); said(s); }
    }
    st.snapNow = null;
    if (changed) cutsFromSaves();
  }
  function doHand(name, by, how) {
    // a fault in one thing's hands must never stop the night: logged, and the world steps on
    try { doHandNow(name, by, how); } catch (err) { console.warn('hands:', how, name, err); }
  }
  function doHandNow(name, by, how) {
    if (how === 'grab') { if (hands.grab(name, by) && by === me() && !st.toldHands) { st.toldHands = true; hud.tip(keysOf(hands.byName[name].spec.push ? 'Walk to wheel it. E lets go, G gives it a shove.' : 'E sets it down right where you hold it: the floor, a bench, the bar. G throws it.'), 7); } }
    else if (how === 'drop') hands.drop(by);
    else if (how === 'throw') hands.toss(by);
  }
  function handUse(name, how) {
    if (leads()) doHand(name, me(), how); else coop.room.send('use', { id: 'h:' + name, how });
  }
  const actorOf = (by) => (by === me() ? player : partner);
  // a thing in someone's hands rides in front of their chest; set down, it stays where the level says
  function holdCarried() {
    for (const s of cfg.saves) {
      if (s.kind === 'snap' && st.cut.moved.has(s.prop)) { if (!hands.pinned(s.prop)) hands.pin(s.prop); const o = propOf(s); if (o && s.place) s.place(o); continue; }
      if (s.kind !== 'carry') continue;
      const o = propOf(s), by = st.carry[s.id];
      if (!o) continue;
      if (by) {
        const a = actorOf(by);
        o.position.set(a.pos.x + Math.sin(a.facing) * 0.32, 1.02, a.pos.z + Math.cos(a.facing) * 0.32);
        o.quaternion.copy(rest.get(s.id).q);
      } else if (st.set[s.id] && !(s.place && s.place(o))) { o.position.fromArray(s.to); o.quaternion.copy(rest.get(s.id).q); }   // place(o): the level puts it (a collar on a moving bar)
    }
  }
  // by: 'host' or 'guest'. how: 'take' or 'set' for a thing that is carried.
  function doSave(id, by, how) {
    if (id.startsWith('h:')) { doHand(id.slice(2), by, how); return; }
    if (id === 'who') { if (!st.cut.away) { st.cut.away = true; sendAway(); } return; }
    const s = cfg.saves.find((x) => x.id === id);
    if (!s) return;
    if (s.kind === 'snap') { if (hands.heldBy(by) === s.prop) { st.snapNow = s.id; judge(); } return; }
    if (s.kind === 'carry') {
      if (how === 'set') { if (st.carry[id] === by) { st.carry = { ...st.carry, [id]: null }; st.set = { ...st.set, [id]: true }; if (s.sound) cue(s.sound); else handSound.set((cfg.hands && cfg.hands[s.prop] && cfg.hands[s.prop].sound) || 'metal'); } }
      else if (!st.carry[id] && !st.set[id]) { st.carry = { ...st.carry, [id]: by }; st.cut.moved.add(s.prop); if (s.cut) st.cut[s.cut] = true; said(s, by); }
      return;
    }
    if (st.cut[s.cut]) return;
    st.cut[s.cut] = true; st.pressed[s.id] = true;
    if (s.moves) st.cut.moved.add(s.moves);   // a thing taken out of the chain by name: the level's pose leaves it where it was put
    cue(s.sound || 'locked');
    if (s.apply) s.apply(room, true);
    poseAt(0, st.cut, true);   // what was done shows at once: the level's pose knows every cut
    said(s, by);
  }
  // one line from a lead about what was just done: it tells the player it counted
  function said(s, by) { if (s.say) talk.say([[by === 'partner' ? partner : st.asked++ % 2 ? partner : player, turn(s.say)]], { next: true }); hud.tip(cfg.text.run, 6); }
  function useSave(s, how) {
    player.play('reach', { once: true });
    if (leads()) doSave(s.id, me(), how); else coop.room.send('use', { id: s.id, how });
  }
  const at3 = (a) => () => tmp.fromArray(a);
  function listPrompts() {
    const list = [];
    for (const s of cfg.saves) {
      if (s.kind === 'carry') {
        list.push({ id: s.id, name: s.name, action: s.action, reach: s.reach ?? 1.4, at: () => propOf(s).getWorldPosition(new THREE.Vector3()), when: () => st.phase === 'read' && !st.carry[s.id] && !st.set[s.id], use: () => useSave(s, 'take') });
        list.push({ id: s.id + ':set', name: s.toName, action: s.toAction, reach: s.toReach ?? 1.5, at: at3(s.to), when: () => st.phase === 'read' && st.carry[s.id] === me(), use: () => useSave(s, 'set') });
      } else if (s.kind === 'snap') {   // with the thing in your hands, E at where it goes puts it there
        list.push({ id: s.id + ':snap', name: s.toName, action: s.toAction, reach: s.toReach ?? 1.7, at: () => snapTo(s, new THREE.Vector3()), when: () => st.phase === 'read' && hands.heldBy(me()) === s.prop && !isDone(s), use: () => useSave(s, 'snap') });
      } else if (s.kind === 'hold' || s.kind === 'block') continue;   // read from where things are: their prompts are the things' own (below)
      else list.push({ id: s.id, name: s.name, action: s.action, reach: s.reach ?? 1.4, at: at3(s.at), when: () => st.phase === 'read' && !st.cut[s.cut], use: () => useSave(s) });
    }
    // while something is in your hands, E only sets it down
    const free = () => !hands.heldBy(me());
    for (const it of list) { const w = it.when; it.when = () => free() && (!w || w()); }
    for (const h of hands.items) {
      const n = h.name, sp = h.spec, at = () => hands.centre(n, hv);
      list.push({ id: 'h:' + n, name: sp.name || n, action: sp.push ? 'Take hold of it' : 'Pick up', reach: sp.reach ?? 1.4, at, when: () => st.phase === 'read' && free() && !hands.holder(n) && !hands.pinned(n), use: () => handUse(n, 'grab') });
      list.push({ id: 'h:' + n + ':held', name: sp.name || n, action: sp.push ? 'Let go · G Shove' : 'Set down · G Throw', reach: 3, at, when: () => st.phase === 'read' && hands.heldBy(me()) === n, use: () => handUse(n, 'drop') });
    }
    if (who && cfg.talk) list.push({ id: 'who', name: W.name, action: 'Talk', reach: 1.9, at: () => (W.talkAt ? tmp.fromArray(W.talkAt) : tmp.set(who.pos.x, 1.45, who.pos.z)), when: () => st.phase === 'read' && !st.cut.away && !chat.isOpen, use: openTalk });
    if (lift && cfg.next) list.push({ id: 'lift', name: 'Lift', action: cfg.liftAction || 'Call it', reach: 1.9, at: at3(lift.door), when: () => st.phase === 'done' || (cfg.hunt && st.phase === 'read'), use: goNext });
    prompts.set(list);
  }
  // ---- talking to them: one line from them, three answers, one that moves them (lines: the level file, t4nu's voices)
  function openTalk() {
    const K = cfg.talk;
    // the first hello of the night is what they remember of the leads, if they met before; after that, their usual lines
    let line = null;
    if (!met && recall) { try { const r = recall(W.id); line = typeof r === 'string' ? r : (r && r.text) || null; } catch { line = null; } }
    met = true;
    if (!line) line = turn(K.open[st.asked++ % K.open.length]);
    // the questions not asked yet (up to two, in order) come first; then the wrong answers and the one that moves them
    // in the hunt the lead can tell them the vision, and they guess where in the tower it could be (src/hunt/hunt.js)
    let saw = null;
    if (cfg.hunt) { try { saw = sawTalk(W.id); } catch { saw = null; } }
    const seen = saw && !st.asked2.has(saw.say) ? [{ text: saw.say, reply: saw.reply, ask: true }] : [];
    const asks = (K.ask || []).filter(([text]) => !st.asked2.has(text)).slice(0, seen.length ? 1 : 2).map(([text, reply]) => ({ text, reply, ask: true }));
    const wrong = K.bad.map(([text, reply], i) => { const said = turn(text); return { text: said, reply: again(i, said, turn(reply)) }; }).sort(() => Math.random() - 0.5).slice(0, Math.max(1, 3 - seen.length - asks.length));
    const options = [...seen, ...asks, ...[...wrong, { text: turn(K.good[0]), reply: turn(K.good[1]), good: true }].sort(() => Math.random() - 0.5)];
    talk.say([[who, line, { secs: 30 }]], { interrupt: true });   // the voice; the words are in the answers' panel while it is open
    chat.open({ who: W.name, said: line, options });
    hud.tip('');
  }
  function stepTalk() {
    if (!chat.isOpen) return;
    const far = Math.hypot(who.pos.x - player.pos.x, who.pos.z - player.pos.z) > 2.8;
    if (far) { chat.close(); return; }
    const o = chat.step(play.input);
    if (!o) return;
    if (o.ask) {   // a question: they answer, and what they said goes in the notebook (src/ui/clues.js)
      st.asked2.add(o.text);
      talk.say([[player, o.text], [who, o.reply, { secs: Math.min(9, 1.6 + o.reply.length * 0.06) }]], { interrupt: true });
      notebook.add(`${W.name}, ${cfg.place}`, o.reply);
      return;
    }
    talk.say([[player, o.text], [who, o.reply]], { interrupt: true });
    if (o.good) { if (leads()) doSave('who', me()); else coop.room.send('use', { id: 'who' }); }
  }
  // they leave their spot for somewhere the thing cannot reach, and wait there
  let awayPath = null;
  function sendAway() { awayPath = (W.path || []).concat([W.away]).map((p) => p.slice()); who.busy = false; who.current = null; }
  function stepWho(dt) {
    if (!who || duo) return;
    if (awayPath && awayPath.length) {
      const [x, z] = awayPath[0], dx = x - who.pos.x, dz = z - who.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.15) { awayPath.shift(); if (!awayPath.length) who.walk(0, 0, dt); } else who.walk(dx / d, dz / d, dt, { hurry: false });
    } else if (st.cut.away) { who.walk(0, 0, dt); who.face(player.pos.x, player.pos.z, dt); }
  }
  function placeWho(away) {
    awayPath = null;
    if (!who || duo) return;
    if (away) { who.busy = false; who.current = null; who.teleport(W.away[0], W.away[1], faceOf(W.away, W.at)); return; }
    who.teleport(W.at[0], W.at[1], faceOf(W.at, W.face));
    work(who, W.clip || 'reach', W.pace ?? 0.4);   // at their own job (src/engine/activity.js)
  }

  // ------------------------------------------------------------ your partner, playing alone
  // You never do their part by hand: Q, and you tell them what to do; or, when you keep looking at something that
  // could be undone, they ask "shall I?" and you answer 1 for yes or 2 for no (src/ui/orders.js; owner, 13 Dec).
  const orders = makeOrders();
  const pname = () => (partner.id === 'tanu' ? 'Sky' : 'Sam');
  const pSay = (text) => talk.say([[partner, text]], { next: true });
  const job = { s: null, stage: null, t: 0, best: Infinity, follow: false };
  const gaze = { id: null, t: 0 };
  const offered = new Set();
  const aimDir = new THREE.Vector3(), aimTo = new THREE.Vector3();
  const lower = (x) => x.charAt(0).toLowerCase() + x.slice(1);
  const open3 = (s) => !isDone(s) && !(s.kind === 'carry' && (st.carry[s.id] || st.set[s.id]));
  const whereOf = (s) => (s.kind === 'carry' ? propOf(s).getWorldPosition(aimTo) : aimTo.fromArray(s.at));
  // the thing under your crosshair that could still be undone, within a few steps
  function aimed() {
    camera.getWorldDirection(aimDir);
    let best = null, bestA = 0.2;
    for (const s of cfg.saves) {
      if (s.kind !== 'press' && s.kind !== 'carry') continue;   // a thing to pick up and move (hands.js) is yours, by hand
      if (!open3(s) || (s.kind === 'carry' && !propOf(s))) continue;
      const p = whereOf(s), d = p.distanceTo(camera.position);
      if (d > 7) continue;
      const a = Math.acos(Math.min(1, p.sub(camera.position).normalize().dot(aimDir)));
      if (a < bestA) { bestA = a; best = s; }
    }
    return best;
  }
  // a way round the furniture (Recast, as the kitchen's partner has): to a spot within reach of the thing, the nearest
  let nav = null, navAsked = false;
  if (!coop) routeTo.warm = setTimeout(() => routeTo({ x: 0, z: 0 }, 1), 0);   // built while the opening plays
  function routeTo(p, reach) {
    if (!navAsked) { navAsked = true; initNav().then(() => { try { nav = makeNav(room.data); } catch { nav = null; } }).catch(() => {}); }
    if (!nav) return null;
    const from = [partner.pos.x, partner.pos.z];
    let best = null, len = Infinity;
    for (let r = reach * 0.6; r <= reach * 1.05; r += reach * 0.45) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, to = [p.x + Math.sin(a) * r, p.z + Math.cos(a) * r];
      const path = nav.path(from, to);
      if (!path) continue;
      let l = 0, q = from; for (const w of path) { l += Math.hypot(w[0] - q[0], w[1] - q[1]); q = w; }
      if (l < len) { len = l; best = path; }
    }
    return best;
  }
  function partnerDo(s) {
    orders.close();
    job.s = s; job.stage = 'go'; job.t = 0; job.best = Infinity; job.follow = false; job.path = null; offered.add(s.id);
    pSay(`On it. The ${lower(s.name)}.`);
    sound.play('send');
  }
  function openOrders() {
    if (chat.isOpen || st.phase !== 'read') return;
    const s = aimed();
    orders.menu({ who: 'Tell ' + pname(), said: s ? `You are looking at the ${lower(s.name)}.` : 'What should they do?', options: [
      s && job.s !== s && { text: `${s.action} (${lower(s.name)})`, go: () => partnerDo(s) },
      !job.follow && { text: 'Come with me', go: () => { orders.close(); job.s = null; job.follow = true; pSay('Right behind you.'); } },
      (job.follow || job.s) && { text: 'Wait here', go: () => { orders.close(); job.s = null; job.follow = false; pSay('I will wait here.'); } },
    ] });
  }
  function stepOrders(dt) {
    if (coop || st.phase !== 'read') { if (orders.isOpen) orders.close(); return; }
    if (chat.isOpen) { orders.close(); return; }
    orders.tick(dt);
    if (!orders.step(play.input) && play.input.hit('KeyQ')) { openOrders(); return; }
    // you keep your eyes on something that could be undone: they ask if it is theirs to do
    const s = orders.isOpen || job.s ? null : aimed();
    if (!s || s.id !== gaze.id) { gaze.id = s ? s.id : null; gaze.t = 0; return; }
    gaze.t += dt;
    if (gaze.t > 1.4 && !offered.has(s.id)) {
      offered.add(s.id);
      orders.ask({ who: pname(), said: `The ${lower(s.name)}. Shall I ${lower(s.action)}?`, secs: 8, yes: () => partnerDo(s), no: (late) => { if (!late) pSay('All right. I will leave it.'); } });
    }
  }
  // they walk to it, as a person would, and do it with their own hands
  function stepPartner(dt) {
    const s = job.s;
    if (!s && job.follow) {   // a step behind you, off your shoulder
      const dx = player.pos.x - partner.pos.x, dz = player.pos.z - partner.pos.z, d = Math.hypot(dx, dz);
      if (d > 1.4) partner.walk(dx / d, dz / d, dt, { cap: Math.max(0.4, (d - 1.2) * 2.5) }); else { partner.walk(0, 0, dt); partner.face(player.pos.x, player.pos.z, dt); }
      return;
    }
    if (!s || st.phase !== 'read') { partner.walk(0, 0, dt); return; }
    if (job.stage === 'go' && !open3(s)) { job.s = null; partner.walk(0, 0, dt); return; }   // you got there first
    const p = job.stage === 'set' ? aimTo.fromArray(s.to) : whereOf(s);
    const full = job.stage === 'set' ? s.toReach ?? 1.5 : s.reach ?? 1.4, reach = full * 0.75;
    const dx = p.x - partner.pos.x, dz = p.z - partner.pos.z, d = Math.hypot(dx, dz);
    if (d > reach) {
      if (job.path === null) job.path = routeTo(p, full) || [];   // (none found: straight at it)
      if (job.path.length) {
        const [wx, wz] = job.path[0], ex = wx - partner.pos.x, ez = wz - partner.pos.z, ed = Math.hypot(ex, ez);
        if (ed < 0.15) { job.path.shift(); job.best = Infinity; job.t = 0; return; }
        job.t += dt; if (ed < job.best - 0.05) { job.best = ed; job.t = 0; }
        if (job.t > 2) job.path = [];   // something is in the way after all: go on straight
        else { partner.walk(ex / ed, ez / ed, dt, { cap: job.path.length === 1 ? Math.max(0.4, ed * 2.6) : Infinity }); return; }
      }
      job.t += dt;
      if (d < job.best - 0.05) { job.best = d; job.t = 0; }
      const stuck = job.t > 1.5;
      if (stuck && d >= full * 1.2) { job.s = null; partner.walk(0, 0, dt); pSay(`I cannot get to the ${lower(s.name)}. You take it.`); return; }   // walled off: they say so, never stand there pushing
      if (!stuck) { partner.walk(dx / d, dz / d, dt, { cap: Math.max(0.4, (d - reach) * 2.6 + 0.3) }); return; }
      // as near as the room lets them, and that is near enough to reach it
    }
    partner.walk(0, 0, dt); partner.face(p.x, p.z, 1);
    partner.play('reach', { once: true });
    if (s.kind === 'carry' && job.stage === 'go') { doSave(s.id, 'partner', 'take'); job.stage = 'set'; job.best = Infinity; job.t = 0; job.path = null; return; }
    if (s.kind === 'carry') doSave(s.id, 'partner', 'set'); else doSave(s.id, 'partner');
    job.s = null;
  }

  // ------------------------------------------------------------ films
  let filming = false;
  async function film(shots, opts = {}) {
    filming = true;
    const fov = camera.fov;
    play.active = false; play.input.enabled = false; prompts.hide(); chat.close(); hud.show(false);
    try { await post.film.play(cinema, shots, { ...opts, reduced }); } finally {
      filming = false;
      captions.show('');
      camera.fov = fov; camera.updateProjectionMatrix();
    }
  }
  const backToPlay = () => { hud.show(true); play.active = true; play.input.enabled = !st.menu; play.input.release(); };
  const tag = (text) => { captions.show(''); const el = document.querySelector('#premo-cap .tag'); if (el) { el.textContent = text; el.hidden = !text; } };
  // A hint: one close look at a small thing in this room, cut in wherever the lead stands. Never the death.
  const hints = cfg.hints({ T, room });
  // the small thing a hint shows has to read in a dark room: one soft key from beside the lens, only while the hint runs
  const key = new THREE.SpotLight(0xe8eeff, 0, 7, 0.42, 0.9, 2); key.visible = false; scene.add(key, key.target);
  function lightHint(shot, on) {
    key.visible = on && shot.lit !== 0;
    if (!key.visible) return;
    const at = new THREE.Vector3(...shot.cam.pos), to = new THREE.Vector3(...shot.cam.look), side = new THREE.Vector3().subVectors(to, at).cross(camera.up).normalize();
    key.position.copy(at).addScaledVector(side, -0.45).add(new THREE.Vector3(0, 0.35, 0));
    key.target.position.copy(to);
    key.intensity = shot.lit ?? cfg.light?.hint ?? 26;
  }
  async function vision(i) {
    const shot = hints[i];
    if (!shot || filming || (st.phase !== 'read' && st.phase !== 'hint')) return;
    if (leads() && together()) coop.room.send('vision', { i });
    st.hint = Math.max(st.hint, i + 1);
    const leadsSeen = [player.root.visible, partner.root.visible];
    const stood = who ? [who.pos.x, who.pos.z, who.facing, who.busy] : null;
    let back = null, world = false;
    // the room as one look of the vision needs it: nobody in it but the person, when the look is of them
    const stage = (h) => {
      if (back) { back(); back = null; }
      player.root.visible = partner.root.visible = false;
      if (duo && h.who && W.marks) back = onMarks();   // the finale's last hint is the two of you
      if (who && !duo) { if (h.who) placeWho(false); else who.root.visible = false; }
      if (h.before) h.before(kit);
      lightHint(h, true);
    };
    // and the room as it really is: as the way out of the vision starts, and again when the film is over
    const real = () => {
      if (world) return;
      world = true;
      lightHint(shot, false);
      fired = -Infinity;
      poseAt(0, st.cut, true);
      if (back) { back(); back = null; }
      player.root.visible = leadsSeen[0]; partner.root.visible = leadsSeen[1];
      if (who && !duo) { who.root.visible = true; if (st.cut.away) { who.busy = false; who.current = null; who.teleport(stood[0], stood[1], stood[2]); } else placeWho(false); }
    };
    talk.stop();
    tag('Premonition');
    fired = Infinity;   // a vision makes no sound of its own and breaks nothing
    // whose vision it is: the host's lead, on both screens
    const seer = coop && !coop.host ? partner : player, other = seer === player ? partner : player;
    // cut the way the owner's reference is cut (src/cinema/hint-film.js): what was seen before comes back in bursts, the
    // camera whips onto the new thing, the lens pushes in as time all but stops, and the way out is through the seer's eyes
    const [RW, RH, RD] = room.data.size, boxes = cfg.cameraBoxes || [{ lo: [-(RW / 2 - 0.3), 0.3, -(RD / 2 - 0.3)], hi: [RW / 2 - 0.3, RH - 0.3, RD / 2 - 0.3] }];   // as src/floor-main.js keeps its camera in
    const shots = hintFilm(shot, { n: i, calm: reduced(), earlier: hints.slice(0, i), stage, out: { lead: seer, others: [other, duo ? null : who], enter: real, boxes } });
    await film(shots, { pose: (t) => poseAt(t, NONE(), true) });
    shots.after();
    real();
    st.hintIn = hintGap();
    if (st.phase === 'off') return;
    backToPlay();
    // the lead who saw it says so, and the other one says where to look (src/story/banter.js), or one plain line
    if (afterVision) afterVision(talk, { seer, partner: other, key: `${cfg.banter || cfg.room}:${shot.key}` });
    else if (shot.say) talk.say([[seer, turn(shot.say)]], { interrupt: true });
  }
  // The minute itself: the night as it really runs, with what was done in it
  async function runChain() {
    if (st.phase === 'chain' || st.phase === 'off') return;
    st.phase = 'chain';
    hud.tip('');   // the minute has come: no tip from before it stays over what follows
    if (leads()) { for (const by of ['host', 'guest']) hands.drop(by); judge(); }
    const cut = { ...st.cut, moved: new Set(st.cut.moved) };
    const fatal = dead(cut);
    for (const id of Object.keys(st.carry)) if (st.carry[id]) { st.carry[id] = null; st.set[id] = true; }   // nobody holds a thing through the film
    talk.stop();
    if (duo && W.marks) onMarks(); else player.root.visible = partner.root.visible = false;   // the finale: the film is of the two of you
    if (who) { awayPath = null; placeWho(cut.away); }
    tag(cfg.clockText);
    sound.hush?.('chain', true); music.dread('chain', fatal);
    fired = -Infinity;
    // a shot holds at least as long as its line takes to read, so no line is dropped behind the picture (captions.js)
    const shots = chain.live(cut).map((s) => ({ ...s, dur: s.caption ? Math.max(s.dur, readFor(s.caption) - 0.1) : s.dur }));
    if (fatal) {
      // the last look before it lands: their face (src/engine/react.js), then the cut. Nothing touches anyone on screen.
      const last = shots[shots.length - 1];
      last.onStart = () => { if (who) react(who, 'scream'); };
      if (who) react(who, 'fear');
      shots.push({ caption: '', card: { name: W.name, line: cfg.cardLine, len: 'level', seed: 11 + cfg.id * 4, portrait: () => portraitOf(renderer, who) } });
    }
    let started = null;
    await film(shots, { pose: (t) => poseAt(t, cut), onFrame: (local, s) => { if (s !== started) { started = s; if (s.onStart) s.onStart(); } } });
    sound.hush?.('chain', false); music.dread('chain', false);
    if (who) react(who, 'calm');
    if (st.phase !== 'chain') return;   // stopped or restarted under the film
    player.root.visible = partner.root.visible = true;
    if (fatal) { miss(); return; }
    done(cut);
  }
  // on to the next floor: either lead can call it, and both go
  let going = false;
  function goNext() {
    if (going || !cfg.next || (st.phase !== 'done' && !(cfg.hunt && st.phase === 'read'))) return;
    going = true;
    if (together()) coop.room.send('next');
    setTimeout(() => location.assign(nextPage()), together() ? 250 : 0);
  }
  const runNow = () => { if (st.phase === 'read' && !filming) { if (leads()) runChain(); else coop.room.send('run'); } };

  // ------------------------------------------------------------ rounds
  function newRound(n = st.n + 1) {
    st.n = n; st.left = cfg.read; st.cut = NONE(); st.carry = {}; st.set = {}; st.pressed = {}; st.done = {}; st.told = {}; st.result = null; st.hintIn = hintGap(); st.asked = 0; st.safeT = 0;
    hands.reset();
    fired = -Infinity; bursts.clear();
    for (const s of cfg.saves) { const o = s.prop && propOf(s), r = rest.get(s.id); if (o && r) { o.position.copy(r.p); o.quaternion.copy(r.q); } if (s.apply) s.apply(room, false); }
    poseAt(0, st.cut, true);
    placeWho(false);
    // two laptops: the guest's lead takes the second spot, so the two never start inside each other
    const mine = coop && !coop.host ? cfg.start.b : cfg.start.a, theirs = mine === cfg.start.a ? cfg.start.b : cfg.start.a;
    player.teleport(mine[0], mine[1]); partner.teleport(theirs[0], theirs[1]);
    const look = cfg.start.look || W.at;
    play.follow.yaw = Math.atan2(look[0] - mine[0], look[1] - mine[1]); play.follow.pitch = -0.08;
    player.facing = play.follow.yaw; partner.facing = play.follow.yaw;
    out = null; player.locked = false;
    if (lift && !walkedOut) { walkedOut = true; stepOutOfLift(mine, theirs, look); }
    for (const a of [player, partner, who]) if (a) a.root.visible = true;
    hud.result(null); hud.card(null); hud.tip(''); chat.close(); talk.stop(); beat.stop(); orders.close(); job.s = null; job.follow = false; offered.clear(); gaze.id = null;
    st.phase = 'card'; st.cardT = out ? Math.max(3.6, out.T + 0.3) : 3.6;
    hud.card(cfg.card[0], cfg.card[1]);
    hud.clock(clock());
    music.floor(cfg.floor); sound.bed('rain', true); sound.bed('hum', true);
    backToPlay();
  }
  // The leads arrive on a floor by stepping out of its lift and looking round the room, under the level's title card,
  // before the minute is theirs (owner, 13 Dec: no "click to begin"; "first the player walks out from the lift and
  // looks around"). Only the first round on a page: a retry starts where the round did.
  let out = null, walkedOut = false;
  const smooth = (k) => k * k * (3 - 2 * k);
  const turnBy = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  function stepOutOfLift(mine, theirs, look) {
    const z = lift.face - 0.42, side = Math.sign(mine[0] - theirs[0]) || 1;   // side by side in the doorway, as they stand in the room
    const at = [lift.x + 0.3 * side, z], at2 = [lift.x - 0.3 * side, z];
    const solo = !coop;
    const doorYaw = Math.PI;   // every floor's doors look north (-z) from the south wall (src/tower/floors.js)
    const endYaw = Math.atan2(look[0] - mine[0], look[1] - mine[1]);
    const walk = Math.max(Math.hypot(mine[0] - at[0], mine[1] - at[1]), solo ? Math.hypot(theirs[0] - at2[0], theirs[1] - at2[1]) : 0) / 1.15;
    const T = reduced() ? Math.max(1.4, walk) : Math.max(3.4, walk + 1.4);
    player.teleport(at[0], at[1], doorYaw); if (solo) partner.teleport(at2[0], at2[1], doorYaw);
    play.follow.yaw = doorYaw; play.follow.pitch = -0.05;
    player.locked = true; play.input.release();
    out = { t: 0, T, walk, solo, lookAt: look, path: [[player, at, mine], solo ? [partner, at2, theirs] : null].filter(Boolean),
      // the camera: out of the doors, a look one way, then the other, then on to the room
      keys: reduced() ? [[0, doorYaw], [1, endYaw]] : [[0, doorYaw], [0.3, doorYaw + 0.6], [0.62, doorYaw - 0.6], [1, endYaw]] };
  }
  function stepOut(dt) {
    if (!out) return;
    out.t += dt;
    const k = Math.min(1, out.t / out.T), kw = Math.min(1, out.t / out.walk);
    for (const [a, from, to] of out.path) {
      if (kw < 1) { const e = smooth(kw); a.glide(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e, dt); }
      else { a.walk(0, 0, dt); a.face(out.lookAt[0], out.lookAt[1], dt); }
    }
    let i = 0; while (i < out.keys.length - 2 && k > out.keys[i + 1][0]) i++;
    const [k0, y0] = out.keys[i], [k1, y1] = out.keys[i + 1];
    play.follow.yaw = turnBy(y0, y1, smooth(Math.min(1, Math.max(0, (k - k0) / (k1 - k0)))));
    if (k >= 1) { out = null; player.locked = false; play.input.release(); }
  }
  function miss() {
    st.phase = 'miss'; st.missT = 3.4;
    play.active = true; play.input.enabled = false; play.input.release();   // the world steps again, so the card can time out
    hud.show(true); hud.result(cfg.text.back, cfg.text.miss, true);
    poseAt(0, NONE(), true); bursts.clear();
  }
  // the floor ends where it stands: no minute, no film, straight to the save moment (both laptops)
  function savedNow() {
    if (st.phase !== 'read') return;
    if (leads()) for (const by of ['host', 'guest']) hands.drop(by);
    for (const id of Object.keys(st.carry)) if (st.carry[id]) { st.carry[id] = null; st.set[id] = true; }
    chat.close(); orders.close(); job.s = null; job.follow = false;
    prompts.hide(); hud.tip(''); hud.keys?.('', 0.01);
    done({ ...st.cut, moved: new Set(st.cut.moved) });
  }
  function done(cut) {
    st.phase = 'done';
    if (cfg.onSaved) cfg.onSaved();   // the hunt (src/hunt/hunt.js) knows this person is safe
    const how = cut.root ? 'root' : !chain.falls(cut) ? 'strands' : 'away';
    st.result = how;
    hud.show(true); hud.result(null); hud.clock('');   // the minute has passed: no clock over the save
    st.doneT = Infinity;   // the way on is offered once the reward has gone
    sound.play('saved');
    // the menu opens a level once the one before it is done: it reads the ids in 'bat.saved'
    try { const v = JSON.parse(localStorage.getItem('bat.saved') || '[]'); const got = Array.isArray(v) ? v : []; if (!got.includes(cfg.id)) localStorage.setItem('bat.saved', JSON.stringify([...got, cfg.id])); } catch { /* storage off */ }
    play.active = true; play.input.enabled = true; play.input.release();
    // No result line and no clock (owner, 13 Dec): the person turns to what missed them, the word SAVED, "You saved X",
    // then the reward. What they say about it comes once the card has gone.
    for (const id of ['sam', 'tanu']) mark(id);   // the two of you got off the glass, or you would not be here
    const after = () => { if (who && cfg.text.after) talk.say([[who, turn(cfg.text.after[how] || cfg.text.after.any)]].filter((l) => l[1]), { interrupt: true }); };
    if (!who) { st.doneT = 0.01; return; }
    if (who.busy) { who.busy = false; who.current = null; }   // they stop what they were doing and turn to it
    beat.run({ id: W.id, actor: who, name: W.name, line: duo ? 'You saved each other' : `You saved ${W.name}`, miss: null, turnTo: W.danger || W.face, done: after, after: () => { if (st.phase === 'done') st.doneT = 0.01; } });
  }
  const clock = () => {
    const end = cfg.clock[0] * 3600 + cfg.clock[1] * 60 + cfg.clock[2], t = Math.max(0, Math.round(end - Math.max(0, st.left)));
    const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return `${((h + 11) % 12) + 1}:${pad(m)}:${pad(s)} ${h >= 12 ? 'PM' : 'AM'}`;
  };
  const near = () => st.cut.root || st.cut.a || st.cut.b || st.cut.away || st.cut.moved.size > 0;

  // ------------------------------------------------------------ every step of the world
  function step(dt) {
    if (st.phase === 'off' || st.paused || filming) return;
    if (coop) { if (coop.room.here) driveRemote(dt); else partner.walk(0, 0, dt); } else stepPartner(dt);
    if (!beat.active) stepWho(dt);   // while the save moment plays they stand and look at what missed them
    holdCarried();
    if (st.phase === 'card') { stepOut(dt); st.cardT -= dt; if (st.cardT <= 0) { hud.card(null); st.phase = 'read'; hud.tip(cfg.hunt ? keysOf(lift ? 'Look around. Talk to whoever is here. Call the lift, or press Enter, to go on.' : 'Look around. Talk to whoever is here. Enter for the lift.') : cfg.text.goal, 9); hud.keys(keysOf(cfg.text.keys + (coop ? '' : ' Q tells your partner what to do.')), 14); } }
    if (st.phase === 'miss') { st.missT -= dt; if (st.missT <= 0 && leads()) newRound(); return; }
    if (beat.active) { beat.step(dt); return; }   // the save moment has the screen (Space or Enter skips to the reward)
    if (st.phase === 'done' && st.doneT > 0) { st.doneT -= dt; if (st.doneT <= 0) { hud.result(null); hud.tip(`${cfg.hunt ? (lift ? 'Call the lift, or press Enter. Someone else in the tower is next.' : 'Enter for the lift. Someone else in the tower is next.') : cfg.last ? (lift ? 'Call the lift, or press Enter, to see how the night ends.' : 'Enter to see how the night ends.') : cfg.next ? (lift ? 'Call the lift for the next floor, or press Enter.' : 'Enter for the next floor.') : cfg.text.end || ''} M for the menu.`, 3600); } }
    if (st.phase === 'done') { const it = st.menu ? null : prompts.update(player.pos); if (it && play.input.hit('KeyE')) it.use(); else if (play.input.hit('Enter')) goNext(); return; }
    if (st.phase !== 'read') return;
    try { hands.step(); } catch (err) { console.warn('hands: step', err); }
    if (!st.menu) {
      const it = prompts.update(player.pos);
      stepTalk(); stepOrders(dt);
      if (it && play.input.hit('KeyE')) it.use();
      const mine = hands.heldBy(me());
      if (mine && (play.input.hit('KeyG') || play.input.hit('Mouse0'))) handUse(mine, 'throw');
      if (play.input.hit('KeyT') && near()) runNow();
      if (cfg.hunt && !chat.isOpen && play.input.hit('Enter')) goNext();   // wander on: every floor stays open
    }
    if (!leads()) return;
    judge();
    // saved before the minute comes (owner, 13 Dec 08:30 UTC: "if they find a way to save them before the timer, then
    // finish the level there itself and give the saved message"): once nothing left can kill them, and it has held for
    // a moment (the lead's line about it starts; a thing set down by mistake can be picked up again), the floor is done
    if (!dead(st.cut)) { st.safeT = (st.safeT || 0) + dt; if (st.safeT >= (st.cut.away ? 2.6 : 1.6)) { savedNow(); return; } } else st.safeT = 0;
    st.left -= dt;
    if (st.left <= 0) { st.left = 0; runChain(); return; }
    // while nothing has been done, another hint cuts in at a moment nobody can count on (the clock holds for it)
    if (!near() && st.hint < hints.length && !chat.isOpen) { st.hintIn -= dt; if (st.hintIn <= 0) vision(st.hint); }
  }
  play.hooks.push(step);

  const level = {
    st, T, hud, talk, prompts, chat, player, partner, who, chain, cfg, bursts, hands, orders, partnerDo, job,
    get filming() { return filming; },
    pose: (t, cut = NONE()) => poseAt(t, cut, true),
    // once a frame, with real seconds
    frame(dt) {
      bursts.update(dt);
      talk.tick(dt);
      talkLayer.classList.toggle('answering', chat.isOpen);
      hud.tick(dt, tmp);
      if (st.phase === 'off') return;
      if (st.phase === 'read' || st.phase === 'card') hud.clock(clock());
      coopSend();
      // two laptops: the night carries on with whoever is still here, and says so when the other one drops out or comes back
      if (coop && !filming) {   // a change during a film is said when the film is over
        const here = !!coop.room.here;
        if (coop.met && here !== coop.wasHere) hud.tip(here ? 'Your partner is back.' : 'Your partner dropped out. The night goes on: carry on alone until they are back.', here ? 4 : 8);
        if (here) coop.met = true;   // only after the check: the first time they arrive is not a return
        coop.wasHere = here;
      }
    },
    async start({ film: withFilm = true } = {}) {
      let lead = player.id;
      try { lead = JSON.parse(localStorage.getItem('bat.lead') || 'null') || lead; } catch { /* keep */ }
      if (coop && ['sam', 'tanu'].includes(q.get('lead'))) lead = q.get('lead');
      if (lead !== player.id && lead === partner.id) player.swapLook(partner);
      sound.unlock(); hud.show(true); listPrompts();
      st.phase = 'hint'; st.hint = 0; st.paused = false; st.menu = false; play.frozen = false;
      poseAt(0, NONE(), true);
      for (const a of [player, partner, who]) if (a) a.root.visible = true;
      placeWho(false);
      if (withFilm && leads()) { music.floor(cfg.floor); await vision(0); }
      if (st.phase === 'off') return;
      if (leads()) newRound(st.n + 1); else { newRound(Math.max(1, st.n)); }
      // the minute passed while the leads were still in the lift (src/lift-main.js late): it comes as they walk out
      if (leads() && cfg.hunt && q.has('late')) st.left = 1.5;
    },
    stop() { if (cinema.active) cinema.skip(); beat.stop(); talk.stop(); chat.close(); prompts.hide(); for (const a of [player, partner, who]) if (a) a.root.visible = false; sound.quiet(); music.stop(); st.phase = 'off'; hud.show(false); },
    // co-op: pausing only takes your hands off; the night and your partner carry on
    pause(on, auto) {
      if (st.phase === 'off' || filming) return;
      if (together()) { if (auto || !!st.menu === on) return; st.menu = on; play.input.enabled = !on; play.input.release(); hud.card(on ? 'Paused' : null, on ? keysOf('The night goes on without you. Click to carry on. M for the menu.') : ''); return; }
      if (st.paused === on) return;
      st.paused = on; play.frozen = on;
      hud.card(on ? 'Paused' : null, on ? keysOf('Click to carry on. R starts again. M for the menu.') : '');   // with the mouse free, Esc is the menu's
    },
    restart() { st.paused = false; st.menu = false; play.input.enabled = true; play.frozen = false; hud.card(null); if (leads()) newRound(); },
    // for the checks
    use(id, how) { const s = cfg.saves.find((x) => x.id === id); if (id === 'who') doSave('who', me()); else if (s) useSave(s, how); },
    run: runNow, vision, near, dead: () => dead(st.cut),
  };
  hud.show(false);
  for (const a of [player, partner, who]) if (a) a.root.visible = false;
  return level;
}
