import * as THREE from 'three';
import { Actor } from '../engine/actor.js';
import { loadPerson } from '../engine/people.js';
import { makeHud } from '../missions/hud.js';
import { hints } from '../story/hints.js';
import { failure } from '../story/failure.js';
import { handOff } from '../story/handoff.js';
import { sound } from '../engine/sound.js';
import { coins } from '../story/coins.js';
import { makeTalk } from '../story/talk.js';
import { captions } from '../story/captions.js';
import { portraitOf } from '../ui/deathcard.js';
import { makeBursts } from './bursts.js';
import { makeMarks } from '../engine/interact-mark.js';
import { makeGrab } from './grab.js';
import '../story/story.css';
import './levels.css';

// One level of the night after the kitchen: the gym, the car park, the studio. Each is the same shape, and each level
// file (gym3.js, carpark4.js, studio5.js) fills it in:
//   1. the vision: the seer sees the whole chain, with captions saying what each link is
//   2. the card: the time and the place
//   3. the planning time: walk the room and do the small things that break the chain (+20 coins each).
//      An object to carry, an action at a switch, a word to the person, and the level's own skill: a small thing
//      done well that sets off something big (a swing built from small pushes, a lever, a rolling coaster steered).
//   4. the night plays out in real time, with what you did in it. Saved: +50 coins, on to the next level.
//      Not saved: the slow motion and the red card, then back to the planning time.
//
// A level file exports { id, room, person, name, start, card, tasks, talk, say, text, make(room, kit) }.
// make() returns { T, pose(t, cut), film, live(cut), events, skills }:
//   cut      { root, a, b, away, moved: Set of carried props }: what the player broke before the night ran
//   film     the vision's shots (src/cinema/cinema.js), posed with nothing cut
//   live     the shots of the night as it really plays, given what was cut
//   events   [[t, (cut, kit) => {}]]: sparks, dust and sounds fired once when the chain clock passes t
//   skills   { taskId: { enter(ctx), update(dt, ctx) -> 'won' | 'quit' | null, exit(ctx), reset(), frame?(dt, time, on), walk? } }
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const KEYS = 'W A S D to move. Mouse to look. E or a left click picks up, uses and talks: a click also works from a few steps away. Holding something, E sets it down and a click throws it. Do every task, then T lets the night run.';

// Pacing: every shot stays up long enough to read its caption at an easy pace, plus a beat, and nothing is rushed.
const readTime = (text) => (text ? 1.3 + 0.05 * text.length : 0);   // the same rule as the skywalk and the kitchen
const pace = (shots) => shots.map((s) => (s.card ? s : { ...s, dur: Math.max(s.dur * 1.5, readTime(s.caption)) }));
export async function makeChainLevel({ cfg, room, play, scene, camera, renderer, cinema }) {
  const hud = makeHud(camera);
  // Speech bubbles (shared talk.js) follow a speaker's feet and vanish when that speaker is behind the camera or hidden.
  // In these rooms the partner waits at the door and Joel lies on a bench, so most lines were never seen.
  // Every speaker gets a stand-in for the bubbles: it sits over the speaker's real head while that is in frame,
  // and at a fixed place on the screen when it is not. No line is lost, and each bubble still carries the name.
  const bubbles = makeTalk(camera);
  const standIns = new Map(), headAt = new THREE.Vector3(), headNdc = new THREE.Vector3();
  const standIn = (a) => {
    let s = standIns.get(a);
    if (!s) { s = { id: a.id, root: new THREE.Object3D(), height: -0.28, of: a, head: null }; standIns.set(a, s); }
    return s;
  };
  const placeStandIns = () => {
    for (const s of standIns.values()) {
      const a = s.of;
      if (s.head === null) { s.head = false; a.root.traverse((o) => { if (!s.head && o.isBone && /head$/i.test(o.name)) s.head = o; }); }
      if (s.head) { s.head.getWorldPosition(headAt); headAt.y += 0.34; } else { headAt.copy(a.root.position); headAt.y += (a.height || 1.75) + 0.28; }
      headNdc.copy(headAt).project(camera);
      const seen = a.root.visible && headNdc.z < 1 && Math.abs(headNdc.x) < 0.9 && headNdc.y < 0.92 && headNdc.y > -0.5;
      if (!seen) headAt.set(a === player ? -0.45 : a === partner ? 0.45 : 0, a === who ? 0.5 : 0.12, 0.5).unproject(camera);
      s.root.position.copy(headAt);   // talk.js adds height + 0.28 to this; the stand-in's height is -0.28, so nothing is added
    }
  };
  const talk = {
    get busy() { return bubbles.busy; },
    say(lines, o) { bubbles.say(lines.map(([a, text, opt]) => [a && standIn(a), text, opt]), o); },
    stop() { bubbles.stop(); },
    show(on) { bubbles.show(on); },
    tick(dt) { placeStandIns(); bubbles.tick(dt); },
  };
  const bursts = makeBursts(room.group);
  // the level's own small-thing-big-effect game (a skill), with its box of words and gauges, bottom left
  const skillBox = document.createElement('div'); skillBox.id = 'skill'; skillBox.hidden = true;
  skillBox.innerHTML = '<p class="name"></p><p class="say"></p><div class="gauges"></div><p class="keys"></p><p class="big"></p>';
  document.body.appendChild(skillBox);
  const ui = {
    show(name, keys) { skillBox.hidden = false; skillBox.querySelector('.name').textContent = name; skillBox.querySelector('.keys').textContent = keys || ''; },
    say(text) { skillBox.querySelector('.say').textContent = text; },
    // gauges: [{ label, value 0..1, mark 0..1, good }]
    gauges(list) {
      const box = skillBox.querySelector('.gauges');
      if (box.children.length !== list.length) box.replaceChildren(...list.map(() => { const d = document.createElement('div'); d.className = 'gauge'; d.innerHTML = '<span></span><i><b></b><em></em></i>'; return d; }));
      list.forEach((g, i) => { const d = box.children[i]; d.querySelector('span').textContent = g.label; d.querySelector('b').style.transform = `scaleX(${Math.max(0, Math.min(1, g.value)).toFixed(3)})`; d.querySelector('em').style.left = `${(g.mark * 100).toFixed(1)}%`; d.classList.toggle('good', !!g.good); });
    },
    big(text) { const b = skillBox.querySelector('.big'); b.textContent = text; b.classList.remove('pop'); void b.offsetWidth; if (text) b.classList.add('pop'); },
    hide() { skillBox.hidden = true; skillBox.querySelector('.gauges').replaceChildren(); ui.big(''); },
  };
  let slowUntil = 0;
  const slow = (seconds, scale = 0.25) => { if (reduced()) return; play.timeScale = scale; slowUntil = performance.now() + seconds * 1000; };
  // the skill is a fixed point in the room, so it never takes the camera: the mouse still looks around while you play it
  const skillCtx = () => ({ input: play.input, player, partner, who, play, ui, slow, bursts, sound, hud, camera, reduced: reduced() });
  const tmp = new THREE.Vector3();
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => media.matches || !!st.calm;

  // ------------------------------------------------------------ people
  const player = play.player;
  // these rooms have no steps: a person must never step up onto a bench, a box or a thing someone set down (Jolt's
  // default lets a character climb 40 cm, which stood the partner on the gym bench, floating)
  try { const su = play.physics.update.mWalkStairsStepUp; su.SetY(0.06); play.physics.update.mWalkStairsStepUp = su; } catch { /* older build */ }
  const mk = async (name, at) => {
    const a = new Actor(name, play.physics, at[0], at[1]);
    const p = await loadPerson(name); a.setModel(p.model, p.clips, p.height); a.id = p.id;
    scene.add(a.root); play.actors.push(a); return a;
  };
  const partner = await mk(player.id === 'tanu' ? 'sam' : 'tanu', cfg.start.b);
  const who = await mk(cfg.person, cfg.at);
  who.ghost = true;   // the person is set down on their spot, through the furniture they work at
  const faceAt = Math.atan2(cfg.face[0] - cfg.at[0], cfg.face[1] - cfg.at[1]);

  // ------------------------------------------------------------ the chain
  const kit = { room, bursts, sound, reduced, scene, camera };
  const chain = cfg.make(room, kit);
  const NONE = { root: false, a: false, b: false, away: false, moved: new Set() };
  // the things you can get your hands on (src/levels/grab.js): real bodies, carried, set down, thrown, shoved
  const hands = chain.hands ? makeGrab({ physics: play.physics, player, follow: play.follow, camera }) : null;
  if (hands) for (const [id, spec] of Object.entries(chain.hands.items)) if (spec.o) hands.add(id, spec.o, spec);
  // A left click in the room does what E does, and from further away (see click() below). The shared input
  // (src/engine/input.js) reports a click as E with hit('Mouse') and input.aim; until it does, this listener stands in.
  const CENTRE = { x: 0, y: 0 };
  let sharedMouse = false;   // the shared input has reported a click: this listener steps aside for good
  let ownPress = null;       // a press this listener took, until the E the older shared input sends for it has gone by
  addEventListener('mousedown', (e) => {
    if (e.button !== 0 || sharedMouse || play.input.aim !== undefined || !play.active || st.phase !== 'read' || st.paused) return;
    const cv = renderer.domElement, locked = document.pointerLockElement === cv;
    if (!locked && e.target !== cv) return;   // a click on a button or a card is not a click in the room
    const r = cv.getBoundingClientRect();
    st.click = locked ? CENTRE : { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 };
    ownPress = { up: false };
  });
  addEventListener('mouseup', (e) => { if (e.button === 0 && ownPress) ownPress.up = true; });

  // ------------------------------------------------------------ the room answers back: things to touch
  // cfg.toys: [{ id, prop | at, verb, kind: nudge | lift | spin | switch | look, say: [(p, q, w) => lines, ...],
  //   sound, by, turn, light: { color, on }, act(kit, toy) }]. Each one moves, lights or speaks a little; some are
  // clues and some are only part of the room. say[i] is the line for the i-th touch (the last one repeats).
  const toys = (cfg.toys || []).map((d) => {
    const o = d.prop ? room.props[d.prop] : d.object ? d.object(room) : null;
    let at = d.at;
    if (!at && o) { const b = new THREE.Box3().setFromObject(o); const c = b.getCenter(new THREE.Vector3()); at = [c.x, Math.min(b.max.y, 1.3), c.z]; }
    if (!at) return null;
    const toy = { ...d, o, at, n: 0, on: false, anim: null, rest: o ? { p: o.position.clone(), q: o.quaternion.clone() } : null };
    if (d.light) { toy.lamp = new THREE.PointLight(d.light.color ?? 0xfff1d6, d.light.on ?? 1.2, d.light.reach ?? 3, 2); toy.lamp.position.fromArray(d.light.at || at); toy.lamp.userData.on = toy.lamp.intensity; toy.lamp.intensity = 0; room.group.add(toy.lamp); }   // always in the scene, dark when off: adding a light mid-game recompiles every shader
    return toy;
  }).filter(Boolean);
  const nearToy = () => toys.filter((t) => flat(player.pos, t.at) < (t.reach || 1.35)).sort((x, y) => flat(player.pos, x.at) - flat(player.pos, y.at))[0];
  // E is offered only for what is useful, in reach, and in front of the camera (the same rule as the kitchen's badges)
  const viewDir = new THREE.Vector3();
  const facing = (at) => {
    camera.getWorldDirection(viewDir);
    const dx = at[0] - player.pos.x, dz = at[2] - player.pos.z, l = Math.hypot(dx, dz) || 1;
    return (viewDir.x * dx + viewDir.z * dz) / (Math.hypot(viewDir.x, viewDir.z) || 1) / l > Math.cos(55 * Math.PI / 180) || l < 0.5;
  };
  const marks = makeMarks(scene, camera);
  // This level's own copy of every badge's rule, so that E, a click and the badge always agree: a badge that is lit
  // can be used with E, and a badge that shows at all can be used with a click (user, 13 Dec: a lit E did nothing
  // while the camera looked straight down, because E asked the heading and the badge asked the view).
  const badge = new Map(), bp = new THREE.Vector3(), bTo = new THREE.Vector3(), bNdc = new THREE.Vector3();
  const VIEW = Math.cos(35 * Math.PI / 180);   // the same cone as src/engine/interact-mark.js
  const mark = (id, o) => { badge.set(id, { lift: 0.3, reach: 1.2, range: 1.6, when: () => true, ...o }); marks.add(id, o); };
  const badgeAt = (m, out) => { const a = m.at; if (typeof a === 'function') out.copy(a()); else if (a && a.isObject3D) a.getWorldPosition(out); else out.copy(a); out.y += m.lift; return out; };
  // 0: not showing, 1: showing (a click works), 2: lit (E works too)
  const badgeState = (id) => {
    const m = badge.get(id); if (!m) return 0;
    try { if (!m.when()) return 0; } catch { return 0; }
    badgeAt(m, bp);
    const d = Math.hypot(bp.x - player.pos.x, bp.z - player.pos.z);
    if (d > m.range) return 0;
    camera.getWorldDirection(viewDir);
    if (bTo.copy(bp).sub(camera.position).normalize().dot(viewDir) < VIEW) return 0;
    return (m.near ? !!m.near() : d < m.reach) ? 2 : 1;
  };
  // in front of the lead as the camera stands, or under a lit badge
  const canUse = (at, id) => facing(at) || badgeState(id) === 2;
  const away = new THREE.Vector3();
  function touch(t) {
    player.face(t.at[0], t.at[2], 1); player.play('reach', { once: true }); player.locked = true; player.lockUntil = st.t + 0.5;
    const kind = t.kind || 'look';
    if (t.o && (kind === 'nudge' || kind === 'lift' || kind === 'spin')) {
      away.set(t.at[0] - player.pos.x, 0, t.at[2] - player.pos.z).normalize();
      t.anim = { kind, k: 0, from: t.o.position.clone(), q: t.o.quaternion.clone(), dir: away.clone() };
    }
    if (kind === 'switch') { t.on = !t.on; if (t.lamp) t.lamp.intensity = t.on ? t.lamp.userData.on : 0; }
    sound.play(t.sound || (kind === 'switch' ? 'switch' : kind === 'lift' ? 'box' : kind === 'look' ? 'toaster' : 'slide'), t.gain ?? 0.5);
    if (t.act) t.act(kit, t);
    const lines = t.say && t.say[Math.min(t.n, t.say.length - 1)];
    t.n += 1; say('toy ' + t.id);
    if (lines) talk.say(lines(player, partner, who), { interrupt: true });
  }
  function stepToys(dt) {
    for (const t of toys) {
      const a = t.anim; if (!a) continue;
      a.k += dt; const o = t.o;
      if (a.kind === 'nudge') { const u = Math.min(1, a.k / 0.35), e = 1 - (1 - u) ** 3; o.position.copy(a.from).addScaledVector(a.dir, (t.by ?? 0.07) * e); o.quaternion.copy(a.q); o.rotateY((t.turn ?? 0.1) * e); if (u >= 1) t.anim = null; }
      else if (a.kind === 'lift') { const u = Math.min(1, a.k / 1.6); o.position.copy(a.from); o.position.y += (t.by ?? 0.16) * Math.sin(Math.PI * u); o.quaternion.copy(a.q); o.rotateY(0.25 * Math.sin(Math.PI * u)); if (u >= 1) t.anim = null; }
      else if (a.kind === 'spin') { const u = Math.min(1, a.k / 0.6), e = 1 - (1 - u) ** 3; o.quaternion.copy(a.q); o.rotateY((t.turn ?? Math.PI / 2) * e); if (u >= 1) t.anim = null; }
    }
  }
  function resetToys() { for (const t of toys) { t.anim = null; t.on = false; if (t.lamp) t.lamp.intensity = 0; if (t.o && t.rest) { t.o.position.copy(t.rest.p); t.o.quaternion.copy(t.rest.q); } if (t.reset) t.reset(kit, t); } }
  let lastT = -1, lastCut = null;
  function poseAt(t, cut) {
    // events fire once as the clock passes them going forward (a cut between shots that jumps back re-arms them)
    if (cut !== lastCut) { lastCut = cut; lastT = t - 0.001; }
    if (t < lastT) lastT = t - 0.001;
    for (const [at, fn] of chain.events || []) if (lastT < at && t >= at && t - lastT < 0.75) fn(cut, kit);
    lastT = t;
    chain.pose(t, cut);
  }

  // ------------------------------------------------------------ the small things
  const tasks = Object.entries(cfg.tasks).map(([id, t]) => ({ id, ...t }));
  const rest = new Map();
  for (const t of tasks) if (t.type === 'carry') { const o = room.props[t.prop]; if (o) rest.set(o, { p: o.position.clone(), q: o.quaternion.clone() }); t.o = o; }
  const ghostOf = (o, at) => {
    const g = o.clone(true);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.2, 0.6), transparent: true, opacity: 0.3, depthWrite: false, fog: false });
    g.traverse((x) => { if (x.isMesh) { x.material = m; x.castShadow = false; } });
    g.position.fromArray(at); g.visible = false; g.userData.mat = m; o.parent.add(g); return g;
  };
  for (const t of tasks) if (t.type === 'carry' && t.o) t.ghost = ghostOf(t.o, t.to);
  const ring = (r = 0.45) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.035, r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.3), transparent: true, opacity: 0.8, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; room.group.add(m); return m;
  };
  for (const t of tasks) { t.ring = ring(); const s = t.stand || t.at || cfg.at; t.ring.position.set(s[0], 0.02, s[2] ?? s[1]); }
  // the E badges: on each fix while it is still to do, on where a carried thing goes, on Joel/Frank/Claire, and on the
  // few things in the room worth a look (the clue toys). Nothing else in the room gets one.
  const reading = () => st.phase === 'read' && !st.skill && !st.chat;
  const FAR = 1.8;   // metres past E's reach that a badge still shows, and a click still works
  const NO = () => false;   // far: NO on a badge a click does not act on (where to set a held thing down): it never draws the small mouse
  for (const t of tasks) {
    // reach: how near for E (the badge is lit). range: how near for the badge to show at all, which is how far a click works
    const reach = t.reach || (t.type === 'talk' ? 1.7 : 1.25), range = reach + FAR;
    if (t.type === 'carry' && t.o) {
      mark(t.id, { at: t.o, lift: 0.35, reach: 1.1, range: 1.8, far: NO, when: () => reading() && !st.done[t.id] && !st.carry });
      mark(t.id + '-to', { at: new THREE.Vector3().fromArray(t.to), lift: 0.45, reach: 0.8, range: 2.5, far: NO, when: () => reading() && st.carry === t.id });
    } else if (t.type === 'talk') {
      mark(t.id, { at: t.at ? new THREE.Vector3().fromArray(t.at) : () => who.pos, lift: t.at ? 0.3 : (who.height || 1.75) + 0.25, reach, range, when: () => reading() && !st.done[t.id] });
    } else if (t.type === 'grab') {
      // a thing you pick up has its badge on the thing itself (below), wherever it has got to: never on the floor spot
      // where it began. Where it has to be put (t.put) gets one only while you hold it, and E there sets it down.
      const it = hands && hands.byId[t.item], put = t.put && new THREE.Vector3().fromArray(t.put);
      if (it && put) mark(t.id + '-put', { at: put, lift: 0.45, range: 4, far: NO, when: () => reading() && !st.done[t.id] && hands.held === it,
        near: () => { const c = hands.centreOf(it, bNdc); return Math.hypot(c.x - put.x, c.z - put.z) < (t.putReach || 0.8); } });
    } else if (t.at) {
      mark(t.id, { at: new THREE.Vector3().fromArray(t.at), lift: 0.25, reach, range, when: () => reading() && !st.done[t.id] });
    }
  }
  if (hands) for (const it of hands.items) {
    // a thing with a task of its own, or one a task needs (items.<id>.for: the block the lever stands on)
    const spec = chain.hands.items[it.id] || {};
    const t = tasks.find((x) => x.item === it.id || x.id === it.id) || (spec.for && tasks.find((x) => x.id === spec.for));
    const cAt = new THREE.Vector3();   // the middle of the thing, the point E measures to (not the model's own origin)
    if (t) mark('hand-' + it.id, { at: () => hands.centreOf(it, cAt), lift: 0.3, reach: 1.25, range: 1.25 + FAR, when: () => reading() && !st.done[t.id] && !it.pinned && hands.held !== it && !(spec.placed && spec.placed(hands)) });
  }
  for (const toy of toys) mark('toy-' + toy.id, { at: new THREE.Vector3().fromArray(toy.at), lift: 0.2, reach: toy.reach || 1.35, range: (toy.reach || 1.35) + 0.6, size: 0.14, when: () => reading() && toy.n === 0 });

  // the list, top right under the coins
  const panel = document.createElement('div'); panel.id = 'beginnings'; panel.hidden = true;
  panel.innerHTML = `<h3>Small beginnings</h3><ul></ul><p>${cfg.text.panel}</p>`;
  document.body.appendChild(panel);
  const chatBox = document.createElement('div'); chatBox.id = 'choice'; chatBox.hidden = true; document.body.appendChild(chatBox);
  function drawPanel() {
    const row = (kind, name, done, coinsText) => {
      const li = document.createElement('li'); li.className = done ? 'done' : '';
      const k = document.createElement('em'); k.textContent = kind; li.append(k, name);
      const sm = document.createElement('small'); sm.textContent = coinsText; li.append(sm); return li;
    };
    panel.querySelector('ul').replaceChildren(...tasks.map((t) => row(t.kind, t.name, st.done[t.id], '+20')), row('The rescue', cfg.text.rescue, st.saved, '+50'));
  }

  // ------------------------------------------------------------ state
  const st = { skill: null, phase: 'off', t: 0, read: cfg.read || 300, done: {}, paid: {}, carry: null, chat: null, said: null, paused: false, saved: false, savedPaid: false, intro: false, cut: NONE, talkI: 0, awayPath: null, calm: false, log: [] };
  const say = (e) => st.log.push([+st.t.toFixed(2), st.phase, e]);
  const flat = (a, b) => Math.hypot(a.x - b[0], a.z - b[2]);
  const spotOf = (t) => (t.type === 'talk' && !t.stand ? [who.pos.x, 0, who.pos.z] : t.stand || t.at);
  // in E's reach: by the spot to stand on, or by the thing itself (where its badge lights up)
  const near = (t) => { const r = t.reach || (t.type === 'talk' ? 1.7 : 1.25); return flat(player.pos, spotOf(t)) < r || (!!t.at && flat(player.pos, t.at) < r); };
  const nearTask = () => tasks.filter((t) => (!st.done[t.id] || t.type === 'talk') && t.type !== 'carry' && t.type !== 'grab' && near(t)).sort((x, y) => flat(player.pos, spotOf(x)) - flat(player.pos, spotOf(y)))[0]
    || tasks.find((t) => t.type === 'carry' && !st.done[t.id] && st.carry !== t.id && t.o && Math.hypot(t.o.position.x - player.pos.x, t.o.position.z - player.pos.z) < 1.1);

  function cutNow() {
    const cut = { root: false, a: false, b: false, away: false, moved: new Set() };
    for (const t of tasks) if (st.done[t.id]) { if (t.kills) cut[t.kills] = true; if (t.type === 'carry') cut.moved.add(t.prop); if (t.type === 'grab') cut.moved.add(t.item); }
    return cut;
  }
  // a chapter is finished only when every one of its tasks is done (user, 12 Dec): T is refused until then
  const left = () => tasks.filter((t) => !st.done[t.id]);
  const todoOf = (t) => t.todo || t.what || t.short || t.id;
  const isSaved = (cut) => (cfg.rule ? cfg.rule(cut) : cut.root || (cut.a && cut.b) || cut.away);

  function resetWorld() {
    st.done = {}; st.carry = null; closeChat(); st.saved = false; st.awayPath = null; st.cut = NONE; resetToys();
    for (const [o, r] of rest) { o.position.copy(r.p); o.quaternion.copy(r.q); }
    endSkill(); for (const s of Object.values(chain.skills || {})) s.reset();
    bursts.clear(); lastT = -1; chain.pose(-1, NONE);
    if (play.loose) play.loose.reset();
    if (hands) hands.reset();
    for (const a of [player, partner, who]) { a.busy = false; a.locked = false; }
    hud.result(null); hud.card(null); drawPanel();
  }
  const clearFloor = (x, z, m = 0.35) => !(room.data.colliders || []).some((c) => {
    if (!c.half || !c.pos) return false;
    const r = c.rotY || 0, dx = x - c.pos[0], dz = z - c.pos[2];
    const lx = dx * Math.cos(r) - dz * Math.sin(r), lz = dx * Math.sin(r) + dz * Math.cos(r);
    return Math.abs(lx) < c.half[0] + m && Math.abs(lz) < c.half[2] + m && c.pos[1] + c.half[1] > 0.06;
  });
  const besideOf = (x, z, f) => [x + Math.sin(f) * 0.35 - Math.cos(f) * 1.0, z + Math.cos(f) * 0.35 + Math.sin(f) * 1.0];
  function place() {
    const look = cfg.start.look;
    player.teleport(cfg.start.a[0], cfg.start.a[1], Math.atan2(look[0] - cfg.start.a[0], look[1] - cfg.start.a[1]));
    const fa = Math.atan2(look[0] - cfg.start.a[0], look[1] - cfg.start.a[1]);
    // the partner stands beside you, on whichever side is clear floor (never on top of a collider: they would float)
    const spots = [besideOf(cfg.start.a[0], cfg.start.a[1], fa), besideOf(cfg.start.a[0], cfg.start.a[1], fa + Math.PI), cfg.start.b];
    const [pbx, pbz] = spots.find(([x, z]) => clearFloor(x, z)) || cfg.start.b;
    partner.teleport(pbx, pbz, fa);
    who.teleport(cfg.at[0], cfg.at[1], faceAt); who.busy = true; who.play(cfg.clip || 'reach'); if (who.current) who.current.timeScale = 0.45;
    play.follow.yaw = Math.atan2(look[0] - cfg.start.a[0], look[1] - cfg.start.a[1]); play.follow.pitch = -0.08;
  }

  // the vision: the chain with nothing cut, then the person's red card, then back to the start of it
  const card = () => ({ card: { name: cfg.name, line: cfg.cardLine, len: 'level', seed: cfg.id * 7, portrait: () => portrait() } });
  function portrait() {
    const f = who.facing; who.facing = 0; who.root.rotation.y = 0; who.root.updateMatrixWorld(true);
    const img = portraitOf(renderer, who); who.facing = f; who.root.rotation.y = f; return img;
  }
  async function vision() {
    st.phase = 'film'; panel.hidden = true; hud.show(false); talk.show(false);
    place(); player.root.visible = partner.root.visible = false; lastT = -1;
    sound.unlock(); await sound.ready(); if (cfg.beds) for (const b of cfg.beds) sound.bed(b, true);
    try { renderer.compile(scene, camera); } catch { /* best effort: avoids a hitch on the first wide shot */ }
    await cinema.play(pace([...chain.film, card(), { ...chain.film[1], sounds: ['rewind'], chain: [0, 0], caption: cfg.text.back, voice: 'It has not happened yet. Stop me, if you can.' }]), { pose: (t) => poseAt(t, NONE) });
    chain.pose(-1, NONE); bursts.clear();
    player.root.visible = partner.root.visible = true;
    enter('card');
  }

  function enter(phase) {
    st.phase = phase; st.t = 0; st.said = null; st.nag = 0; say('enter'); hud.tip('', 0.01);
    if (phase === 'card') { resetWorld(); place(); hud.show(true); hud.card(cfg.card[0], cfg.card[1]); hud.clock(''); play.cinema = { pos: cfg.cardCam.pos, look: cfg.cardCam.look }; }
    if (phase === 'read') {
      play.follow.dist = 3.4; play.follow.height = 1.65; camera.fov = 62; camera.updateProjectionMatrix();   // less zoomed in
      play.cinema = null; play.input.release(); talk.show(true); coins.show(true); armHints();
      if (!st.intro) { st.intro = true; hud.keys(KEYS, 12); talk.say(cfg.say.intro(player, partner, who), { interrupt: true }); }
    }
    if (phase === 'live') runNight();
    if (phase === 'saved') {
      winShot();
      sound.play('saved');
      const worth = 50, pay = !st.savedPaid, plus = pay ? ` +${worth} coins.` : '';
      const how = st.cut.root ? 'root' : (cfg.rule ? st.cut.a || st.cut.b : st.cut.a && st.cut.b) ? 'strands' : 'away';
      // straight to the hand-off: you made it, and which level is next
      // the same full-screen card every level uses (src/story/handoff.js); the last floor keeps its own closing line
      if (cfg.next) st.handOff = handOff({ next: { n: cfg.id + 1, name: cfg.nextName }, saved: st.skipped ? 'Chapter skipped.' : `${cfg.savedFrom || cfg.text.saved[how][0]}${plus}`, isPaused: () => st.paused, go: () => { st.handOff = null; if (st.phase === 'saved') enter('done'); } });
      else hud.result('You made it.', `${st.skipped ? 'Chapter skipped.' : cfg.text.saved[how][0]} That was the last floor.${plus}`);
      if (pay) { st.savedPaid = true; coins.add(worth, `${cfg.name} saved`); }
      st.saved = true; drawPanel();
      try { const v = JSON.parse(localStorage.getItem('bat.saved') || '[]'); const list = Array.isArray(v) ? v : []; if (!list.includes(cfg.id)) localStorage.setItem('bat.saved', JSON.stringify([...list, cfg.id])); } catch { /* no storage */ }
    }
    if (phase === 'miss' && st.unfinished) {
      const l = left(); chain.pose(-1, NONE); bursts.clear();
      hud.result(`${cfg.name} got through tonight. Only just.`, `You left ${l.length === 1 ? 'one thing' : `${l.length} things`} undone: ${l.map(todoOf).join(', ')}. Press R to go back and do them all.`);
    } else if (phase === 'miss') { chain.pose(-1, NONE); bursts.clear(); who.root.visible = false;   // behind the card: the empty place they never came back to
      hud.result(cfg.lost ? cfg.lost.title : cfg.text.miss, 'Press R to go back before it happened. Everything you did is undone.'); talk.say(cfg.say.miss(player, partner, who), { interrupt: true }); }
    if (phase === 'done') { hud.result(null); st.doneT = 0; hud.tip('', 0.01); }
  }

  // the win moment: a still shot on the person who was saved, the two leads either side of them, the camera clear of
  // everyone and of the walls (it tries a few angles round the person and keeps the one with the most room)
  function winShot() {
    const W = who.pos;
    // aim at the person's upper body, wherever it is (Joel lies on a bench)
    let hb = null; who.root.traverse((o) => { if (!hb && /Bip01_Spine2$|Bip01_Neck$/.test(o.name)) hb = o; });
    const head = hb ? hb.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(W.x, W.y + 1.2, W.z);
    // the baked walls have no colliders: the room's own box is the limit, then the furniture's boxes
    const [sxR, , szR] = room.data.size || [10, 3, 8], hx = sxR / 2 - 0.45, hz = szR / 2 - 0.45;
    const roomTo = (a) => { const dx = Math.sin(a), dz = Math.cos(a); let t = 9; if (dx) t = Math.min(t, ((dx > 0 ? hx : -hx) - head.x) / dx); if (dz) t = Math.min(t, ((dz > 0 ? hz : -hz) - head.z) / dz); return t; };
    const base = Math.atan2(player.pos.x - W.x, player.pos.z - W.z);
    let best = null;
    for (const da of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
      const a = base + da;
      let d = Math.min(2.6, roomTo(a));
      // step in until the camera stands on clear floor
      while (d > 1.6 && !clearFloor(head.x + Math.sin(a) * d, head.z + Math.cos(a) * d, 0.3)) d -= 0.2;
      if (!clearFloor(head.x + Math.sin(a) * d, head.z + Math.cos(a) * d, 0.3)) continue;
      if (!best || d > best.d + 0.3) best = { a, d };
    }
    if (!best) best = { a: base, d: 2.4 };
    const d = best.d;
    const cam = [head.x + Math.sin(best.a) * d, Math.max(1.35, head.y + 0.35 + 0.1 * d), head.z + Math.cos(best.a) * d];
    // the leads stand either side of the person, a step back from the camera, when that floor is clear
    const sx = Math.cos(best.a), sz = -Math.sin(best.a);
    for (const [a, k] of [[player, 1], [partner, -1]]) {
      const x = W.x + sx * 1.1 * k - Math.sin(best.a) * 0.35, z = W.z + sz * 1.1 * k - Math.cos(best.a) * 0.35;   // a step behind the person, so they never block them
      if (clearFloor(x, z, 0.25)) { a.teleport(x, z, Math.atan2(W.x - x, W.z - z)); a.root.visible = true; } else a.root.visible = false;
    }
    play.cinema = { pos: cam, look: [head.x, head.y - 0.1, head.z] };
    camera.fov = 50; camera.updateProjectionMatrix();   // a film shot before this may have left a long lens on
  }

  async function runNight() {
    if (st.carry) dropCarry();
    closeChat(); endSkill();
    st.cut = cutNow(); const cut = st.cut;
    panel.hidden = true; hud.card(null); hud.clock(''); hud.clearLabels(); hints.clear(); for (const t of tasks) { t.ring.visible = false; if (t.ghost) t.ghost.visible = false; }
    talk.show(false); lastT = -1; bursts.clear();
    if (cut.away) who.teleport(cfg.away[0], cfg.away[1], Math.atan2(cfg.away[0] - cfg.at[0], cfg.away[1] - cfg.at[1]) + Math.PI);
    const shots = chain.live(cut);
    const dies = !isSaved(cut);
    st.unfinished = !dies && left().length > 0;   // the clock ran out with things left: they lived, but the chapter is not done
    say('night ' + JSON.stringify({ ...cut, moved: [...cut.moved] }));
    await cinema.play(pace(shots), { pose: (t) => poseAt(t, cut) });
    if (st.phase !== 'live') return;
    if (dies) { await lostTrace(cut); if (st.phase !== 'live') return; }
    // a win goes straight to the hand-off card: the vision was shown before the level, never again after it
    talk.show(true);
    enter(dies || st.unfinished ? 'miss' : 'saved');
  }

  // ------------------------------------------------------------ the mystery: no list, no labels; hints only when stuck
  function armHints() {
    hints.arm('level' + cfg.id, (cfg.clues || []).filter((c) => !st.done[c.id]).map((c) => {
      const t = tasks.find((x) => x.id === c.id);
      const at = c.at || (t && t.type === 'talk' ? [who.pos.x, (who.height || 1.75) + 0.1, who.pos.z] : t && t.type === 'carry' && t.o ? [t.o.position.x, t.o.position.y + 0.3, t.o.position.z] : t && t.at);
      return { id: c.id, at, texts: c.texts };
    }));
  }
  // after a miss: a short card of what got through, read backwards (no replay of the night: the vision came before)
  async function lostTrace(cut) {
    const steps = chain.failure ? chain.failure(cut) : [];
    // what the player did stop goes first, so the trace reads: you saved this much, and this is what got through
    const kept = tasks.filter((t) => st.done[t.id]).map((t) => (t.short || t.what || t.id).replace(/\.$/, ''));
    if (kept.length && steps.length) steps.unshift({ ...steps[0], text: `You did stop some of it: ${kept.join(', ')}. It was not enough.` });
    talk.show(false); hud.tip('', 0.01);
    await failure.show({
      title: cfg.lost ? cfg.lost.title : cfg.text.miss,
      cause: cfg.lost ? cfg.lost.cause : '',
      steps: steps.map((x) => ({ text: x.text })),
      sound: 'freeze',
    });
    play.cinema = null;
  }

  // ------------------------------------------------------------ doing the small things
  const holdAt = new THREE.Vector3();
  function stepCarry() {
    if (!st.carry) return;
    const t = tasks.find((x) => x.id === st.carry);
    holdAt.set(player.pos.x + Math.sin(player.facing) * 0.42, 1.0, player.pos.z + Math.cos(player.facing) * 0.42);
    t.o.position.lerp(holdAt, 0.35); t.o.rotation.y = player.facing;
  }
  function dropCarry() {
    const t = tasks.find((x) => x.id === st.carry); st.carry = null;
    const r = rest.get(t.o); if (r) t.o.quaternion.copy(r.q);
    t.o.position.y = t.dropY ?? 0; sound.play('early'); say('drop');
  }
  function done(t) {
    st.done[t.id] = true; drawPanel(); say('done ' + t.id); st.said = null;
    hints.solve(t.id); hints.progress();
    if (!st.paid[t.id]) { st.paid[t.id] = true; coins.add(20, t.short); }
    if (t.onDone) t.onDone(kit);
    const lines = cfg.say[t.id]; if (lines) talk.say(lines(player, partner, who), { interrupt: false });
  }
  function interact() {
    if (st.phase !== 'read' || st.chat || st.skill) return;
    if (st.carry) {
      const t = tasks.find((x) => x.id === st.carry);
      if (Math.hypot(t.o.position.x - t.to[0], t.o.position.z - t.to[2]) < 0.8) {
        st.carry = null; t.o.position.fromArray(t.to); const r = rest.get(t.o); if (r) t.o.quaternion.copy(r.q);
        sound.play(t.sound || 'toaster', 0.7); done(t);
      } else dropCarry();
      return;
    }
    if (hands && hands.held) { const it = hands.drop(); say('drop ' + it.id); return; }
    const n = pickNear();
    if (!n) return;
    if (n.it) { hands.grab(n.it); st.grabAt = performance.now(); say('grab ' + n.it.id); return; }
    if (n.toy) { touch(n.toy); return; }
    useTask(n.t);
  }
  // what E would act on from where the lead stands: { it } a thing to pick up, { toy } or { t } a task; or null
  function pickNear() {
    let t = nearTask(), toy = nearToy();
    if (t && !canUse(t.type === 'carry' && t.o ? [t.o.position.x, 0, t.o.position.z] : t.type === 'talk' && !t.at ? [who.pos.x, 0, who.pos.z] : t.at || spotOf(t), t.id)) t = null;   // face the thing itself, not the spot to stand on
    if (toy && !canUse(toy.at, 'toy-' + toy.id)) toy = null;
    const it = hands && !hands.held && hands.near((at, x) => canUse(at, 'hand-' + x.id));
    if (it) {
      const c = hands.centreOf(it), d = Math.hypot(c.x - player.pos.x, c.z - player.pos.z);
      if ((!t || d < flat(player.pos, spotOf(t))) && (!toy || d < flat(player.pos, toy.at))) return { it };
    }
    if (toy && (!t || st.done[t.id])) return { toy };
    return t && t.type !== 'grab' ? { t } : null;
  }
  // the badge a click points at: of those showing, the one nearest the click on screen (the middle of the screen while
  // the mouse is captured). With a free cursor the click has to land within a quarter of the screen's height of it.
  function aimed(aim) {
    let best = null, bd = aim.x || aim.y ? 0.5 : Infinity;
    for (const id of badge.keys()) {
      if (badge.get(id).far === NO || !badgeState(id)) continue;
      bNdc.copy(bp).project(camera);
      const d = Math.hypot((bNdc.x - aim.x) * camera.aspect, bNdc.y - aim.y);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }
  // a click: what E does, when E has something in reach; otherwise the thing whose badge the click points at, from
  // where the lead stands. While something is in the hands a click throws it (E sets it down).
  function click(aim) {
    if (st.phase !== 'read' || st.chat || st.skill) return;
    if (hands && hands.held) { if (performance.now() - (st.grabAt ?? -1e9) > 350) { const it = hands.throw(); if (it) say('throw ' + it.id); } return; }   // not the second half of a double click
    if (st.carry || pickNear()) { interact(); return; }
    const id = aimed(aim); if (!id) return;
    say('click ' + id);
    if (id.startsWith('hand-')) { const it = hands.byId[id.slice(5)]; if (it) { const c = hands.centreOf(it, bp); player.face(c.x, c.z, 1); hands.grab(it); st.grabAt = performance.now(); say('grab ' + it.id); } return; }
    if (id.startsWith('toy-')) { const toy = toys.find((x) => 'toy-' + x.id === id); if (toy) touch(toy); return; }
    const t = tasks.find((x) => x.id === id); if (t) useTask(t);
  }
  function useTask(t) {
    if (t.type === 'adjust') {   // a thing with settings (safety arms, a lever): each E moves it one notch
      player.face(t.at[0], t.at[2], 1); player.play('reach', { once: true }); player.locked = true; player.lockUntil = st.t + 0.35;
      const r = chain.adjust[t.id](kit), good = r === true || !!(r && r.good); say('adjust ' + t.id + ' ' + good);
      if (r && r.line) talk.say([[partner, r.line]], { interrupt: true });   // what the thing did, said out loud
      if (good && !st.done[t.id]) done(t); else if (!good && st.done[t.id]) { st.done[t.id] = false; hints.progress(); }
      return;
    }
    if (t.type === 'grab') return;
    if (t.type === 'talk') { const a = t.at || [who.pos.x, 0, who.pos.z]; player.face(a[0], a[2], 1); }
    if (t.type === 'carry') { st.carry = t.id; player.play('reach', { once: true }); sound.play(t.sound || 'toaster', 0.4); say('pick ' + t.id); return; }
    if (t.type === 'press') {
      player.face(t.at[0], t.at[2], 1); player.play('reach', { once: true }); player.locked = true; player.lockUntil = st.t + 0.6;
      for (const s of t.sounds || ['switch']) sound.play(s);
      done(t); return;
    }
    if (t.type === 'talk') { openChat(); return; }
    if (t.type === 'skill') {
      const sk = chain.skills[t.id];
      st.skill = { t, sk }; say('skill ' + t.id);
      player.face(t.at[0], t.at[2], 1); if (!sk.walk) player.locked = true;
      play.follow.yaw = Math.atan2(t.at[0] - player.pos.x, t.at[2] - player.pos.z); play.follow.pitch = -0.05;   // turn to it; the mouse is free from here
      talk.stop(); hud.tip('', 0.01);
      sk.enter(skillCtx());
    }
  }
  function endSkill(won) {
    if (!st.skill) return;
    const { t, sk } = st.skill; st.skill = null;
    sk.exit(skillCtx()); ui.hide(); player.locked = false; play.timeScale = 1; st.said = null;
    if (won && st.phase === 'read') done(t);
  }
  function openChat() {
    const T = cfg.talk;
    const tt = tasks.find((t) => t.type === 'talk');
    if (tt && st.done[tt.id]) { talk.say([[who, T.after]], { interrupt: true }); return; }
    const open = T.open[st.talkI % T.open.length]; st.talkI += 1;
    const bad = T.bad.slice().sort(() => Math.random() - 0.5).slice(0, 2);
    const options = [[...T.good, true], ...bad.map((b) => [...b, false])].sort(() => Math.random() - 0.5);
    st.chat = { options, far: Math.max(2.6, Math.hypot(player.pos.x - who.pos.x, player.pos.z - who.pos.z) + 0.8) };   // a click can open it from further off than E
    talk.say([[who, open, { secs: 30 }]], { interrupt: true });
    chatBox.replaceChildren(...options.map(([line], i) => { const p = document.createElement('p'); const k = document.createElement('kbd'); k.textContent = String(i + 1); p.append(k, line); return p; }));
    chatBox.hidden = false; player.locked = true; sound.play('send');
    who.busy = false; who.current = null;
  }
  function closeChat() { if (!st.chat) return; st.chat = null; chatBox.hidden = true; player.locked = false; if (!st.done.away) { who.busy = true; who.play(cfg.clip || 'reach'); if (who.current) who.current.timeScale = 0.45; } }
  function answer(i) {
    const o = st.chat && st.chat.options[i];
    if (!o) return;
    const [line, reply, good] = o;
    closeChat();
    talk.say([[player, line], [who, reply]], { interrupt: true });
    if (good) { const tt = tasks.find((t) => t.type === 'talk'); if (tt.kills === 'away') { st.awayPath = cfg.away.slice(); who.busy = false; who.current = null; } done(tt); }
  }

  // the partner keeps near you, a step behind
  function stepPartner(dt) {
    // the partner stays put and watches: following the player put them in the way (user, 12 Dec)
    partner.walk(0, 0, dt); partner.face(player.pos.x, player.pos.z, dt); return;
    // eslint-disable-next-line no-unreachable
    // beside the player and a little ahead, out of the follow camera's line (behind, it filled the middle of the screen)
    const [bx, bz] = besideOf(player.pos.x, player.pos.z, player.facing);
    const dx = bx - partner.pos.x, dz = bz - partner.pos.z, d = Math.hypot(dx, dz);
    if (d > 1.0) partner.walk(dx / d, dz / d, dt, { cap: Math.max(0.4, d * 1.6) }); else { partner.walk(0, 0, dt); partner.face(player.pos.x, player.pos.z, dt); }
  }
  function stepWho(dt) {
    if (st.chat) { who.glide(who.pos.x, who.pos.z, dt); who.face(player.pos.x, player.pos.z, dt); return; }
    if (st.awayPath) {
      const dx = st.awayPath[0] - who.pos.x, dz = st.awayPath[1] - who.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.05) { who.glide(who.pos.x, who.pos.z, dt); return; }
      const k = Math.min(1, (1.1 * dt) / d); who.glide(who.pos.x + dx * k, who.pos.z + dz * k, dt);
      return;
    }
    who.glide(cfg.at[0], cfg.at[1], dt); who.facing = faceAt;
  }

  // ------------------------------------------------------------ the fixed step
  function step(dt) {
    if (st.phase === 'off' || st.phase === 'film' || st.paused) return;
    const input = play.input;
    st.t += dt;
    if (player.locked && player.lockUntil && st.t >= player.lockUntil && !st.chat && !st.skill) { player.locked = false; player.lockUntil = 0; }
    if (st.phase === 'card') {
      player.locked = true;
      if (st.t >= 2.8 || input.hit('Space') || input.hit('Enter')) { player.locked = false; hud.card(null); enter('read'); }
      return;
    }
    if (st.phase === 'read') {
      stepWho(dt); if (!st.skill || st.skill.sk.walk) stepPartner(dt); else partner.walk(0, 0, dt);
      if (!st.skill && !st.chat) hints.update(dt, camera);
      if (!st.skill && !st.chat) st.read -= dt;
      hud.clock(st.skill ? '' : Math.max(0, st.read).toFixed(1));
      if (st.skill) {
        const r = st.skill.sk.update(dt, skillCtx());
        if (r === 'won') endSkill(true);
        else if (input.hit('KeyQ') || r === 'quit') endSkill(false);
        return;
      }
      // a click comes as E with hit('Mouse') from the shared input, or from this file's own listener (st.click)
      const viaMouse = input.hit('KeyE') && input.hit('Mouse');
      if (viaMouse) sharedMouse = true;
      const aim = viaMouse ? input.aim || CENTRE : st.click;
      st.click = null;
      // The shared input before 13 Dec had no hit('Mouse'): it sent one plain E for a press, as the button was let go
      // or after it was held still. When this file's own listener has taken that press, that E is the same click.
      let plainE = input.hit('KeyE') && !viaMouse;
      if (ownPress && plainE) { plainE = false; ownPress = null; } else if (ownPress && ownPress.up) ownPress = null;
      if (aim) click(aim); else if (plainE) interact();
      if (st.chat) { for (const [i, code] of ['Digit1', 'Digit2', 'Digit3'].entries()) if (input.hit(code)) answer(i); if (st.chat && Math.hypot(player.pos.x - who.pos.x, player.pos.z - who.pos.z) > st.chat.far) closeChat(); }
      stepCarry(); stepToys(dt);
      if (hands) {
        hands.step(dt);
        // where things are now decides what is stopped: the level reads the room, nothing is ticked off by a button
        const now = chain.hands.judge ? chain.hands.judge(hands, kit) : {};
        for (const [id, on] of Object.entries(now)) {
          const t = tasks.find((x) => x.id === id); if (!t) continue;
          if (on && !st.done[id]) { done(t); for (const s of t.sounds || []) sound.play(s); }
          else if (!on && st.done[id]) { st.done[id] = false; say('undone ' + id); }
        }
      }
      // only T: Enter closes cards elsewhere, and used to set the night off by accident
      if (input.hit('KeyT') && left().length) { st.nag = st.t + 6; st.said = null; sound.play('locked', 0.3); say('not yet ' + left().length); }
      else if (st.read <= 0 || input.hit('KeyT')) { if (hands && hands.held) hands.drop(); enter('live'); }
      return;
    }
    if (st.phase === 'live') return;
    if (st.phase === 'saved') { stepWho(dt); stepPartner(dt); if (!st.handOff && (st.t >= 2.6 || play.input.hit('Enter') || play.input.hit('Space'))) enter('done'); return; }
    if (st.phase === 'miss') { player.locked = true; if (input.hit('KeyR')) { player.locked = false; level.again(); } return; }
    if (st.phase === 'done') { stepWho(dt); stepPartner(dt); st.doneT = (st.doneT || 0) + dt; if (st.doneT >= 0.2 && level.onDone) { const go = level.onDone; level.onDone = null; go(); } }   // on by itself, as Enter does
  }

  // what to tell the player now: one instruction at a time
  function guide() {
    if (st.skill) return '';
    if (st.chat) return `Press 1, 2 or 3 to answer ${cfg.name}.`;
    if (st.nag && st.t < st.nag && left().length) return `Not yet. Still to do: ${left().map(todoOf).join(', ')}.`;
    if (st.carry) { const t = tasks.find((x) => x.id === st.carry); return `Carrying the ${t.what}. Press E to set it down.`; }
    if (hands && hands.held) { const n = chain.hands.items[hands.held.id].name || 'it'; return `Holding ${n}. E sets it down, click throws it.`; }
    if (!left().length) return 'Everything is done. Press T to let the night run.';
    const n = pickNear();
    if (n && n.it) return `Press E or click to pick up ${chain.hands.items[n.it.id].name || 'it'}.`;
    if (n && n.toy) return `Press E or click: ${n.toy.verb}.`;
    if (n) { const t = n.t; return t.type === 'carry' ? `Press E to pick up the ${t.what}.` : t.type === 'talk' ? `Press E or click to talk to ${cfg.name}.` : `Press E or click: ${t.what}.`; }
    // nothing in E's reach: what a click would do from here, if a badge is showing
    const id = aimed(CENTRE);
    if (id && id.startsWith('hand-')) return `Click to pick up ${chain.hands.items[id.slice(5)].name || 'it'} from here.`;
    if (id && id.startsWith('toy-')) { const toy = toys.find((x) => 'toy-' + x.id === id); if (toy) return `Click: ${toy.verb}.`; }
    if (id) { const t = tasks.find((x) => x.id === id); if (t) return t.type === 'talk' ? `Click to talk to ${cfg.name} from here.` : `Click: ${t.what}.`; }
    const l = left();
    if (!l.length) return 'Everything is done. Press T to let the night run.';
    if (l.length < tasks.length) return `Still to do: ${l.map(todoOf).join(', ')}.`;
    return cfg.text.goal || '';
  }

  const tmpEye = new THREE.Vector3(), tmpF = new THREE.Vector3();
  function frame(dt, time) {
    hud.tick(dt, tmp);
    marks.show(st.phase === 'read' && !st.skill && !st.chat && !st.paused); marks.update(dt, player.pos);
    bursts.update(dt * (cinema.active ? 1 : play.timeScale));
    if (slowUntil && performance.now() > slowUntil) { slowUntil = 0; play.timeScale = 1; }
    for (const sk of Object.values(chain.skills || {})) if (sk.frame) sk.frame(dt, time, st.skill && st.skill.sk === sk);
    if (chain.frame) chain.frame(dt, time, { phase: st.phase, done: st.done, who, skill: !!st.skill });
    // a lead standing right on the camera fills the screen: hide them while they are that close
    if (st.phase !== 'film' && st.phase !== 'off') {
      camera.getWorldDirection(tmpF);
      const dp = camera.position.distanceTo(tmpEye.set(player.pos.x, player.pos.y + 1.0, player.pos.z));
      for (const a of [player, partner]) {
        const d = camera.position.distanceTo(tmpEye.set(a.pos.x, a.pos.y + 1.0, a.pos.z));
        let vis = d > (cinema.active ? 1.0 : 1.05);   // closer than this the head fills the screen (the camera pulls in by walls)
        // the partner never stands between you and what you are looking at
        if (vis && a === partner && !cinema.active) {
          if (st.skill && !st.skill.sk.walk) vis = false;
          else if (d < dp + 0.4 && tmpEye.sub(camera.position).normalize().dot(tmpF) > 0.9) vis = false;
        }
        a.root.visible = vis;
      }
    }
    if (!st.paused) talk.tick(dt);
    if (cinema.active) return;
    const read = st.phase === 'read';
    for (const t of tasks) {
      const on = read && !st.done[t.id] && !st.skill;
      if (t.ghost) t.ghost.visible = false;
      const at = t.type === 'carry' && t.o ? [t.o.position.x, t.o.position.y + 0.35, t.o.position.z] : t.type === 'talk' && !t.at ? [who.pos.x, (who.height || 1.75) + 0.15, who.pos.z] : [t.at[0], t.at[1] + 0.3, t.at[2]];
      void at; void on; hud.unlabel('task-' + t.id); t.ring.visible = false;
      if (t.type === 'talk') t.ring.position.set(who.pos.x, 0.02, who.pos.z);
      t.ring.scale.setScalar(1 + 0.06 * Math.sin(time * 5));
    }
    const g = read ? guide() : null;
    if (g !== null && g !== st.said) { st.said = g; hud.tip(g, 1e9); }
  }

  const level = {
    st, chain, tasks, toys, touch, hud, talk, player, partner, who, cfg, poseAt, interact, answer,
    click, aimed, badgeState, pickNear, hands,   // for tests: a click at { x, y } on screen, and what the badges say
    get busy() { return cinema.active; },
    async start({ film = true } = {}) {
      for (const a of [player, partner, who]) a.root.visible = true;
      st.paused = false; play.frozen = false; st.intro = false; st.read = cfg.read || 300; coins.show(true);
      if (cfg.beds) for (const b of cfg.beds) sound.bed(b, true);
      if (film) await vision(); else enter('card');
    },
    // after a miss: the room as it was, the planning time again (the vision is not shown twice)
    again() { who.root.visible = true; resetWorld(); place(); st.read = cfg.read || 300; st.intro = true; captions.hide(); hud.result(null); enter('read'); },
    skip() { if (cinema.active) cinema.skip(); },
    // a bought skip (the controls panel's "Skip for 10 coins"): the chapter ends as won and hands over to the next one,
    // without the +50 for a rescue, so a skip can never earn coins. Not during a film (the vision or the night).
    canSkipChapter() { return !cinema.active && (st.phase === 'card' || st.phase === 'read' || st.phase === 'miss'); },
    skipChapter() {
      if (!level.canSkipChapter()) return false;
      if (st.carry) dropCarry();
      closeChat(); endSkill();
      st.paused = false; play.frozen = false; st.savedPaid = true; st.skipped = true; st.cut = NONE; who.root.visible = true;
      panel.hidden = true; hud.result(null); hud.card(null); hud.clock(''); hud.clearLabels(); hints.clear(); talk.show(false);
      for (const t of tasks) { t.ring.visible = false; if (t.ghost) t.ghost.visible = false; }
      enter('saved'); return true;
    },
    stop() { endSkill(); hud.clearLabels(); hints.clear(); closeChat(); talk.show(false); coins.show(false); panel.hidden = true; st.phase = 'off'; hud.show(false); sound.quiet(); },
    pause(on) {
      if (st.phase === 'off' || st.phase === 'film' || st.phase === 'live' || st.paused === on) return;
      st.paused = on; play.frozen = on; hud.card(on ? 'Paused' : null, on ? 'Click to carry on. R starts this level again. M goes to the menu.' : '');
      if (!on && st.phase === 'card') hud.card(cfg.card[0], cfg.card[1]);
    },
    restart() { who.root.visible = true; st.paused = false; play.frozen = false; resetWorld(); place(); st.read = cfg.read || 300; enter('read'); },
    step, frame,
    skipTo(phase) { if (phase === 'live') { enter('read'); enter('live'); } else enter(phase); },
    doAll(ids) { for (const id of ids) { const t = tasks.find((x) => x.id === id); if (t && !st.done[id]) { if (t.type === 'carry' && t.o) t.o.position.fromArray(t.to); if (t.type === 'talk' && t.kills === 'away') st.awayPath = cfg.away.slice(); done(t); } } },
  };
  hud.show(false);
  for (const a of [player, partner, who]) a.root.visible = false;
  chain.pose(-1, NONE);
  play.hooks.push(step);
  void clamp01;
  return level;
}
