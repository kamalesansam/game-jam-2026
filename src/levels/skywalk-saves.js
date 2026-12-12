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

  return {
    people, items, safe,
    reset() { for (const q of people) { q.mode = 'own'; q.leader = null; q.at = null; q.dead = false; } },
    lead, stay,
    // move everyone for one step: followers keep in a line behind their leader, the rest stand
    step(dt, t, alive) {
      for (const lead of [player, partner]) {
        let i = 0;
        for (const q of followers(lead)) {
          if (!alive(q)) continue;
          const back = 0.85 + 0.7 * i++;
          // once their leader is off the glass they walk on past them, so nobody at the back of the line is left on it
          const out = lead.pos.x < x0 - 0.45 ? -1 : lead.pos.x > doorX + 0.15 ? 1 : 0;
          if (out) tmp.set(lead.pos.x + out * (0.6 + 0.6 * i), 0, lead.pos.z + 0.45 * ((i % 2) * 2 - 1));
          else tmp.set(lead.pos.x - Math.sin(lead.facing) * back, 0, lead.pos.z - Math.cos(lead.facing) * back);
          const dx = tmp.x - q.a.pos.x, dz = tmp.z - q.a.pos.z, dd = Math.hypot(dx, dz);
          if (dd > 0.15) { const k = Math.min(dd, (dd > 1.5 ? 3.4 : 2.2) * dt) / dd; q.a.glide(q.a.pos.x + dx * k, q.a.pos.z + dz * k, dt); }
          else { q.a.glide(q.a.pos.x, q.a.pos.z, dt); q.a.face(lead.pos.x, lead.pos.z, dt); }
        }
      }
      for (const q of people) {
        if (!alive(q) || q.mode === 'follow') continue;
        if (q.mode === 'wait') { q.a.glide(q.at[0], q.at[1], dt); continue; }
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
