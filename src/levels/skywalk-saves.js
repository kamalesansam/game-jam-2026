import * as THREE from 'three';
import { sound } from '../engine/sound.js';
import { makeEscortLines } from '../story/escort-lines.js';
import { remember } from '../story/memory.js';

// Getting people off the glass (teammate t4nu's way, src/levels/weigh.js on tx4nu-voice): walk up to someone and press
// E, and they come with you, a step behind. Press E again and everyone with you waits where they are. Take them off the
// span, west into the lift lobby or east through the door, and they are safe. The people are the ones the later levels
// are about (Grace, Joel, Frank, Claire) and the boy who kicked the pebble.
//
// people: [{ a: Actor, name, home(t, out) => where they stand on their own at chain time t }]
// Each has mode 'own' (stands where home() says), 'follow' (behind its leader) or 'wait' (where it was left).
// say(lines): spoken, with the person's answer (src/story/escort-lines.js); lines are [[actor, text, opts?], ...]
export function makeEscort({ people, player, partner, x0, doorX, prompts, tip, say = null }) {
  const tmp = new THREE.Vector3(), p = new THREE.Vector3();
  for (const q of people) { q.mode = 'own'; q.leader = null; q.at = null; }
  const safe = (q) => q.a.pos.x < x0 - 0.45 || q.a.pos.x > doorX + 0.15;
  const followers = (lead) => people.filter((q) => q.mode === 'follow' && q.leader === lead);
  const lines = makeEscortLines();
  const speak = (who, q, [mine, theirs]) => {
    const l = [[who, mine]];
    if (theirs) l.push([q.a, theirs, { name: q.name }]);
    if (say) say(l); else if (who === player) tip(mine);
  };

  // E on a person: they follow `lead` (on the host, the guest's lead is the partner)
  function lead(q, who) {
    if (!q || q.mode === 'follow') return;
    q.mode = 'follow'; q.leader = who; q.at = null;
    speak(who, q, lines.come(q.a.id));   // either lead: their own voice, and the person answers
    remember(q.a.id, { by: who.id, waited: false });   // and they will remember who it was (src/story/memory.js)
    sound.play('send', 0.6);
  }
  // E with people behind you and nobody new in reach: they all stop where they are
  function stay(who) {
    const f = followers(who);
    for (const q of f) { q.mode = 'wait'; q.leader = null; q.at = [q.a.pos.x, q.a.pos.z]; if (!safe(q)) remember(q.a.id, { waited: true }); }   // left out on the glass: they remember that
    if (f.length) speak(who, f[0], lines.wait(f[0].a.id));
  }

  const items = [];
  for (const q of people) {
    items.push({ id: 'p-' + q.a.id, name: q.name, action: 'Come with me', reach: 1.5,
      at: () => p.set(q.a.pos.x, q.a.height + 0.18, q.a.pos.z),
      when: () => q.mode !== 'follow' && !q.dead, use: (who) => lead(q, who || player) });
  }
  // the "wait" prompt sits over whoever is closest behind you
  items.push({ id: 'wait', name: 'Everyone with you', action: 'Wait here', reach: 99,
    at: () => { const f = followers(player)[0]; return f ? p.set(f.a.pos.x, f.a.height + 0.18, f.a.pos.z) : p.set(0, -99, 0); },
    when: () => followers(player).length > 0, use: (who) => stay(who || player) });
  for (const it of items) prompts.add(it);

  // Off the glass to the west there is only the landing before the lobby door, 2.4 m deep and 2.8 m wide. Left where
  // they stopped, five people fill it wall to wall and shut in whoever brought them (and shut out whoever comes next).
  // So there they stand along its two walls, each in a place of their own, and the middle stays clear to walk.
  const WALL = [[-0.75, -1.02], [-0.75, 1.02], [-1.35, 1.02], [-1.35, -1.02], [-1.95, 1.02]];
  const west = (x) => x < x0 - 0.45;
  const trail = new Map();   // per leader: +1 when they last headed east (their line lies to the west), -1 for west
  const wallSpot = (q, out) => { const w = WALL[people.indexOf(q) % WALL.length]; return out.set(x0 + w[0], 0, w[1]); };
  // a step toward (x, z) at a walk; true once they are there
  const walkTo = (q, x, z, pace, dt) => {
    const dx = x - q.a.pos.x, dz = z - q.a.pos.z, dd = Math.hypot(dx, dz);
    if (dd <= 0.05) { q.a.glide(q.a.pos.x, q.a.pos.z, dt); return true; }
    const k = Math.min(dd, pace * dt) / dd; q.a.glide(q.a.pos.x + dx * k, q.a.pos.z + dz * k, dt); return false;
  };

  return {
    people, items, safe,
    reset() { for (const q of people) { q.mode = 'own'; q.leader = null; q.at = null; q.dead = false; } },
    lead, stay,
    // move everyone for one step: followers keep in a line behind their leader, the rest stand
    step(dt, t, alive) {
      for (const lead of [player, partner]) {
        // On the span they walk two abreast behind their leader, along the span. (In single file straight behind, the
        // line swung out through the glass when the leader turned across the span, and through the end walls when the
        // leader stood near one with their back to it.)
        const line = followers(lead).filter(alive);
        const heading = Math.sin(lead.facing); if (Math.abs(heading) > 0.5) trail.set(lead, Math.sign(heading));   // facing across the span: the line stays where it was
        const side = trail.get(lead) || 1, rows = Math.ceil(line.length / 2);
        let near = lead.pos.x - side * 0.85;
        const far = near - side * 0.75 * (rows - 1), wall = side > 0 ? x0 - 2.0 : doorX - 0.6, over = side > 0 ? wall - far : far - wall;
        if (over > 0) near += side * over;   // no room behind: they close up round the leader, never through the wall
        const mid = Math.max(-0.55, Math.min(0.55, lead.pos.z));
        let i = 0;
        for (const q of line) {
          const n = i++;
          // once their leader is off the glass they walk on past them, so nobody at the back of the line is left on it
          const out = lead.pos.x < x0 - 0.45 ? -1 : lead.pos.x > doorX + 0.15 ? 1 : 0;
          if (out < 0) wallSpot(q, tmp);   // west: to their place along the landing's walls
          else if (out) tmp.set(lead.pos.x + out * (0.6 + 0.6 * i), 0, lead.pos.z + 0.45 * ((i % 2) * 2 - 1));
          else tmp.set(near - side * 0.75 * (n >> 1), 0, mid + (line.length === 1 ? 0 : (n & 1) ? 0.42 : -0.42));
          const dx = tmp.x - q.a.pos.x, dz = tmp.z - q.a.pos.z, dd = Math.hypot(dx, dz);
          if (dd > 0.15) { const k = Math.min(dd, (dd > 1.5 ? 3.4 : 2.2) * dt) / dd; q.a.glide(q.a.pos.x + dx * k, q.a.pos.z + dz * k, dt); }
          else { q.a.glide(q.a.pos.x, q.a.pos.z, dt); q.a.face(lead.pos.x, lead.pos.z, dt); }
        }
      }
      for (const q of people) {
        if (!alive(q) || q.mode === 'follow') continue;
        if (q.mode === 'wait') {
          // told to wait on the landing: they step back to the wall and watch the span from there
          if (west(q.at[0])) { wallSpot(q, tmp); if (walkTo(q, tmp.x, tmp.z, 1.6, dt)) q.a.face(x0 + 3, 0, dt); q.at[0] = q.a.pos.x; q.at[1] = q.a.pos.z; }
          else q.a.glide(q.at[0], q.at[1], dt);
          continue;
        }
        q.home(t, tmp); q.a.glide(tmp.x, tmp.z, dt);
      }
    },
    // co-op: the host sends who is doing what (and where, rounded); the guest shows it
    netState() { return people.map((q) => [q.mode === 'follow' ? q.leader.id : q.mode === 'wait' ? 1 : 0, +q.a.pos.x.toFixed(2), +q.a.pos.z.toFixed(2)]); },
    applyNetState(s, byId) {
      if (!s) return;
      s.forEach(([m, x, z], i) => {
        const q = people[i]; if (!q) return;
        // the guest remembers what the host saw happen (src/story/memory.js)
        if (typeof m === 'string' && q.mode !== 'follow') remember(q.a.id, { by: m, waited: false });
        if (m === 1 && q.mode !== 'wait' && !safe(q)) remember(q.a.id, { waited: true });
        if (typeof m === 'string') { q.mode = 'follow'; q.leader = byId(m); } else if (m === 1) { q.mode = 'wait'; q.at = [x, z]; q.leader = null; } else { q.mode = 'own'; q.leader = null; }
        q.net = [x, z];
      });
    },
    // on the guest: people glide to where the host has them
    follow(dt) { for (const q of people) if (q.net && !q.dead) { const [x, z] = q.net; const dx = x - q.a.pos.x, dz = z - q.a.pos.z, dd = Math.hypot(dx, dz); if (dd > 2) q.a.teleport(x, z, q.a.facing); else q.a.glide(q.a.pos.x + dx * Math.min(1, dt * 8), q.a.pos.z + dz * Math.min(1, dt * 8), dt); } },
  };
}
