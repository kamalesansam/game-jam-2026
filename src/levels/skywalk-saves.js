import * as THREE from 'three';
import { sound } from '../engine/sound.js';
import { makeEscortLines } from '../story/escort-lines.js';
import { remember } from '../story/memory.js';

// Getting people off the glass (teammate t4nu's way, src/levels/weigh.js on tx4nu-voice): walk up to someone and press
// E, and they come with you, a step behind. Press E again and everyone with you waits where they are. Take them off the
// span, onto the landing at either end (or on through the tower door), and they are safe. The people are the ones the later levels
// are about (Grace, Joel, Frank, Claire) and the boy who kicked the pebble.
//
// people: [{ a: Actor, name, home(t, out) => where they stand on their own at chain time t }]
// Each has mode 'own' (stands where home() says), 'follow' (behind its leader) or 'wait' (where it was left).
// say(lines): spoken, with the person's answer (src/story/escort-lines.js); lines are [[actor, text, opts?], ...]
// x0, x1: the span's ends. off: how far past an end a body's centre must be to be off the glass (the landings are not glass).
export function makeEscort({ people, player, partner, x0, x1 = -x0, off = 0.45, doorX, prompts, tip, say = null }) {
  const tmp = new THREE.Vector3(), p = new THREE.Vector3();
  for (const q of people) { q.mode = 'own'; q.leader = null; q.at = null; }
  const safe = (q) => q.a.pos.x < x0 - off || q.a.pos.x > x1 + off;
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
  // The east landing, before the tower door, is the same size and off the glass too (owner, 13 Dec). Its places keep
  // clear of the door release's corner (north side, by the door), of the lane into the doorway, and of the spot where
  // the partner waits (skywalk1.js PARTNER_OFF).
  const EAST = [[0.65, 1.02], [0.65, -1.02], [1.25, 1.02], [1.25, -1.02], [1.85, 1.02]];
  const east = (x) => x > x1 + 0.45 && x < doorX + 0.15;
  const trail = new Map();   // per leader: +1 when they last headed east (their line lies to the west), -1 for west
  const wallSpot = (q, out) => { const w = WALL[people.indexOf(q) % WALL.length]; return out.set(x0 + w[0], 0, w[1]); };
  const eastSpot = (q, out) => { const w = EAST[people.indexOf(q) % EAST.length]; return out.set(x1 + w[0], 0, w[1]); };
  // Nobody walks through a lead. These people are set down where their step ends (Actor.glide), and a body set down
  // inside a lead shoves the lead out of the way: a line that turned round with its leader walked through her and
  // carried her backwards down the span, into the landing. So they go round her (see step), and no step of theirs
  // ends inside either lead: it stops at arm's length, and never out through the glass or an end wall.
  const KEEP = 0.68, BODY = 0.57, EDGE = 1.1, leads = [player, partner];
  // one step toward (tx, tz) at `pace`
  const stepTo = (q, tx, tz, pace, dt) => {
    const px = q.a.pos.x, pz = q.a.pos.z, dx = tx - px, dz = tz - pz, dd = Math.hypot(dx, dz);
    if (dd < 1e-4) { q.a.glide(px, pz, dt); return; }
    const len = Math.min(dd, pace * dt);
    let x = px + (dx / dd) * len, z = pz + (dz / dd) * len;
    for (const l of leads) {
      let ox = x - l.pos.x, oz = z - l.pos.z, d = Math.hypot(ox, oz);
      if (d >= BODY || d < 1e-3) continue;
      ox *= BODY / d; oz *= BODY / d;
      // met head on, and the lead is not standing where this one is going: they slide round, on the side that has room
      if (Math.hypot(l.pos.x + ox - px, l.pos.z + oz - pz) < len * 0.5 && Math.hypot(tx - l.pos.x, tz - l.pos.z) > BODY + 0.1) {
        let side = pz >= l.pos.z ? 1 : -1; if (Math.abs(l.pos.z + side * BODY) > EDGE) side = -side;
        oz += side * len; d = Math.hypot(ox, oz); ox *= BODY / d; oz *= BODY / d;
      }
      x = Math.max(x0 - 2.12, l.pos.x + ox); z = Math.max(-EDGE, Math.min(EDGE, l.pos.z + oz));
      if (px <= doorX - 0.3 && l.pos.x <= doorX) x = Math.min(x, doorX - 0.3);   // nor through the door's wall
    }
    q.a.glide(x, z, dt);
  };
  // a step toward (x, z) at a walk; true once they are there
  const walkTo = (q, x, z, pace, dt) => {
    if (Math.hypot(x - q.a.pos.x, z - q.a.pos.z) <= 0.05) { q.a.glide(q.a.pos.x, q.a.pos.z, dt); return true; }
    stepTo(q, x, z, pace, dt); return false;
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
        const lz = lead.pos.z, other = lead === player ? partner : player;
        let i = 0;
        for (const q of line) {
          const n = i++;
          let reach = 0.15;   // how close to their place counts as there
          // once their leader is off the glass they walk on past them, so nobody at the back of the line is left on it
          const out = lead.pos.x < x0 - 0.45 ? -1 : lead.pos.x > doorX + 0.15 ? 1 : 0;
          if (out < 0) wallSpot(q, tmp);   // west: to their place along the landing's walls
          else if (!out && east(lead.pos.x)) eastSpot(q, tmp);   // the east landing: the same, along its walls
          else if (out) tmp.set(lead.pos.x + out * (0.6 + 0.6 * i), 0, lead.pos.z + 0.45 * ((i % 2) * 2 - 1));
          else {
            tmp.set(near - side * 0.75 * (n >> 1), 0, mid + (line.length === 1 ? 0 : (n & 1) ? 0.42 : -0.42));
            // Their place is on the far side of their leader (she turned round, or walked up to them): they step to
            // one side first and then go past her, each file on its own side. Or there is no room behind her and their
            // place is beside her or in front (the line closed up at an end wall): they stand apart there, so she can
            // walk out between them. The other lead counts too when they stand in the way of someone crossing.
            const a = q.a.pos.x - lead.pos.x, b = tmp.x - lead.pos.x;
            const cross = a * b < 0, packed = (lead.pos.x - tmp.x) * side < 0.6;
            if (cross || packed) {
              reach = 0.05;   // a lane is only clear of her once they are fully on it
              const way = Math.sign(b) || -side;
              // how far out a file must be to pass on the +z side and on the -z side, and whether the glass leaves room
              const sides = (too) => {
                const hi = too ? Math.max(lz + KEEP, other.pos.z + BODY + 0.05) : lz + KEEP, lo = too ? Math.min(lz - KEEP, other.pos.z - BODY - 0.05) : lz - KEEP;
                return [hi, lo, hi <= EDGE + 0.1, lo >= -EDGE - 0.1];
              };
              let [hi, lo, openP, openM] = sides(cross && (other.pos.x - q.a.pos.x) * way > -0.45 && (tmp.x - other.pos.x) * way > -0.45);
              // the two leads take up the whole width between them: round their own leader at least, out of her way
              if (!openP && !openM) [hi, lo, openP, openM] = sides(false);
              const plus = line.length === 1 ? q.a.pos.z >= lz : !!(n & 1);
              const s = openP && openM ? (plus ? 1 : -1) : openP ? 1 : -1;
              let lane = s > 0 ? Math.min(EDGE, hi) : Math.max(-EDGE, lo), back = 0;
              if (!(openP && openM) && line.length > 1) {
                // Only one side has room (she is along the glass, or the other lead is). The file already on that
                // side keeps wide and the other comes across beside her; if there is no width for two, the one
                // coming across drops back and falls in behind.
                const own = plus === (s > 0), far = lane + s * 0.58, mate = line[n ^ 1];
                if (Math.abs(far) <= EDGE + 0.02) { if (own) lane = Math.max(-EDGE, Math.min(EDGE, far)); }
                else if (!own && mate && Math.abs(mate.a.pos.x - q.a.pos.x) < 0.5) back = 0.62;
              }
              if (cross && Math.abs(a) < 1.15 && Math.abs(q.a.pos.z - lane) > 0.16) tmp.set(q.a.pos.x - way * back, 0, lane); else tmp.z = lane;
            }
          }
          const dd = Math.hypot(tmp.x - q.a.pos.x, tmp.z - q.a.pos.z);
          if (dd > reach) stepTo(q, tmp.x, tmp.z, dd > 1.5 ? 3.4 : 2.2, dt);
          else { q.a.glide(q.a.pos.x, q.a.pos.z, dt); q.a.face(lead.pos.x, lead.pos.z, dt); }
        }
      }
      for (const q of people) {
        if (!alive(q) || q.mode === 'follow') continue;
        if (q.mode === 'wait') {
          // told to wait on the landing: they step back to the wall and watch the span from there
          if (west(q.at[0])) { wallSpot(q, tmp); if (walkTo(q, tmp.x, tmp.z, 1.6, dt)) q.a.face(x0 + 3, 0, dt); q.at[0] = q.a.pos.x; q.at[1] = q.a.pos.z; }
          else if (east(q.at[0])) { eastSpot(q, tmp); if (walkTo(q, tmp.x, tmp.z, 1.6, dt)) q.a.face(x1 - 3, 0, dt); q.at[0] = q.a.pos.x; q.at[1] = q.a.pos.z; }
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
