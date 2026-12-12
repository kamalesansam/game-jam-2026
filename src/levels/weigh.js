import * as THREE from 'three';
import { sound } from '../engine/sound.js';
import { coins } from '../story/coins.js';

// Weight on the glass: the skywalk's small beginning, played before the pebble falls.
// The pebble will land beside the floor bolt. Whether the pane there settles onto it depends on the weight standing
// on that pane. A stress map glows in the glass under everyone's feet, and a gauge reads the load on the bolt pane.
// Walk up to a stranger and press E: they follow you. Press E again: they wait where you are. A click on a stranger's
// badge asks them from a few steps away (the pebble has to be looked at, for the key and a click alike). Your own weight counts
// too, so walking up to the bolt makes it worse before it gets better. Under LIMIT when the pebble falls: the glass
// holds and the chain never starts. Over it: the night runs as before, and you have to get off the glass.
export const LIMIT = 80;          // percent: under this, the pane does not settle onto the pebble
const SIGMA = 1.0;                 // metres: how far a person's weight spreads to the bolt pane
const SCALE = 0.95;                // kg of weighted load that reads as one percent
const PEOPLE = 8;

// where the strangers stand while the pebble is still up there, and what they weigh
const SPOTS = {
  stranger_strip: { at: [-4.28, 0.12], kg: 92, name: 'Meera', hi: 'Me? I was only looking at the view.', go: 'Fine, lead the way.', stay: 'Here? All right.' },
  stranger_brace: { at: [-3.55, 0.62], kg: 74, name: 'Ravi', hi: 'Is something wrong with the floor?', go: 'Okay, okay. I am coming.', stay: 'Waiting.' },
  stranger_rail: { at: [-1.1, 0.8], kg: 80, name: 'Joseph', hi: 'You work here?', go: 'Sure, why not.', stay: 'Fine by me.' },
  stranger_rib: { at: [1.7, -0.7], kg: 66, name: 'Ana', hi: 'Sorry, am I in the way?', go: 'Lead on.', stay: 'I will stay here.' },
};
const LEAD_KG = 68;

const VERT = `varying vec2 vXZ; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vXZ = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `
uniform vec3 people[${PEOPLE}]; uniform vec2 bolt; uniform float load; uniform float time; uniform float held; uniform vec2 halfSize;
varying vec2 vXZ;
vec3 ramp(float k) {   // cold glass to white heat
  k = clamp(k, 0.0, 1.5);
  vec3 c = mix(vec3(0.05, 0.45, 0.9), vec3(0.1, 0.9, 0.8), smoothstep(0.0, 0.35, k));
  c = mix(c, vec3(1.0, 0.85, 0.2), smoothstep(0.35, 0.7, k));
  c = mix(c, vec3(1.0, 0.25, 0.08), smoothstep(0.7, 1.0, k));
  return mix(c, vec3(1.0, 0.95, 0.9), smoothstep(1.0, 1.5, k));
}
void main() {
  vec2 p = vXZ;
  // each person's footprint, by weight
  float feet = 0.0;
  for (int i = 0; i < ${PEOPLE}; i++) { vec2 d = p - people[i].xy; feet += people[i].z * exp(-dot(d, d) / 0.09); }
  // the strain around the bolt: rings that run outwards, faster and hotter as the load grows
  float db = length(p - bolt), l = load / 100.0;
  float field = l * exp(-db * db / 2.2);
  float rings = (0.5 + 0.5 * sin(db * 18.0 - time * (3.0 + l * 6.0))) * field;
  // the panes: thin bright seams every 1.15 m, lit by the strain near them
  vec2 g = abs(fract((p + vec2(4.6, 1.15)) / vec2(1.15, 1.15)) - 0.5);
  float seam = smoothstep(0.47, 0.5, max(g.x, g.y)) * (0.15 + field * 1.2);
  float k = feet * 0.55 + field * 0.9 + rings * 0.35;
  vec3 col = ramp(k) * (feet * 0.8 + field * 0.9 + rings * 0.6) + ramp(l) * seam;
  // the bolt pane itself: a hard outline that pulses with the load
  vec2 bp = abs(p - bolt);
  float box = smoothstep(0.03, 0.0, abs(max(bp.x / 0.62, bp.y / 0.62) - 1.0)) * (0.6 + 0.4 * sin(time * (2.0 + l * 8.0)));
  col += ramp(l) * box * 1.6;
  // held: a cool wave across the glass
  col = mix(col, vec3(0.3, 0.9, 1.0) * (0.4 + 0.6 * smoothstep(0.08, 0.0, abs(db - held * 9.0))), held > 0.0 ? 0.65 : 0.0);
  // fade at the walkway's edges
  float edge = smoothstep(halfSize.x, halfSize.x - 0.3, abs(p.x)) * smoothstep(halfSize.y, halfSize.y - 0.25, abs(p.y));
  gl_FragColor = vec4(col * edge, 1.0);
}`;

// pebbleAimed: () => bool, whether the player is looking at the pebble in the roof seam (E then lets it fall)
// canDrop: () => bool, whether the door is wedged yet: until it is, a drop is refused and the player is told why
// clicked(input): the id of the badge a mouse click landed on when that thing is out of E's reach ('w-' + a stranger's id), else null
export function makeWeigh({ scene, d, hud, talk, player, partner, strangers, play, pebbleAimed = () => false, canDrop = () => true, clicked = () => null }) {
  const x0 = d.span.x0, x1 = d.span.x1, bolt = new THREE.Vector2(d.bolt[0], d.bolt[2]);
  const half = new THREE.Vector2((x1 - x0) / 2, 1.15);
  const uniforms = {
    people: { value: Array.from({ length: PEOPLE }, () => new THREE.Vector3(0, 99, 0)) }, bolt: { value: bolt }, load: { value: 0 },
    time: { value: 0 }, held: { value: 0 }, halfSize: { value: half },
  };
  const map = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 2.3, 1, 1),
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  map.rotation.x = -Math.PI / 2; map.position.set((x0 + x1) / 2, d.bolt[1] + 0.012, 0); map.renderOrder = 5; map.visible = false; scene.add(map);
  // sparks off the bolt when the load is over the limit
  const N = 160, sp = new Float32Array(N * 3), sv = [];
  const sparks = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3)),
    new THREE.PointsMaterial({ size: 0.025, color: new THREE.Color(3, 1.8, 0.7), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  sparks.frustumCulled = false; sparks.visible = false; scene.add(sparks);
  for (let i = 0; i < N; i++) sv.push({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), life: 0 });
  // the gauge
  const ui = document.createElement('div'); ui.id = 'weigh'; ui.hidden = true;
  ui.innerHTML = '<h3>Weight on the glass</h3><div class="bar"><i></i><b></b></div><p class="read"></p><p class="how"></p>';
  document.body.appendChild(ui);
  const barI = ui.querySelector('.bar i'), read = ui.querySelector('.read'), how = ui.querySelector('.how');
  ui.querySelector('.bar b').style.left = `${(LIMIT / 160) * 100}%`;

  const people = () => [player, partner, ...strangers.map((s) => s.a)];
  const kg = (a) => (SPOTS[a.id] ? SPOTS[a.id].kg : LEAD_KG);
  const st = { on: false, t: 0, follow: null, load: 0, paid: false, under: false, end: null, heldT: 0 };
  function loadNow() {
    let sum = 0;
    for (const a of people()) { const dx = a.pos.x - bolt.x, dz = a.pos.z - bolt.y; if (a.pos.x < x0 - 0.05) continue; sum += kg(a) * Math.exp(-(dx * dx + dz * dz) / (SIGMA * SIGMA)); }
    return sum / SCALE;
  }
  const near = () => {
    let best = null, bd = 1.3;
    for (const s of strangers) { const a = s.a, dd = Math.hypot(a.pos.x - player.pos.x, a.pos.z - player.pos.z); if (dd < bd) { bd = dd; best = a; } }
    return best;
  };
  const say = (lines) => talk.say(lines, { interrupt: true });
  const spot = (a) => SPOTS[a.id];

  const api = {
    LIMIT, SPOTS,
    get load() { return st.load; },
    get active() { return st.on; },
    get following() { return st.follow; },
    get ended() { return !!st.end; },
    nearest: () => near(),
    // place everyone and show the map; the pebble is still up in the roof seam
    start() {
      st.on = true; st.t = 0; st.follow = null; st.end = null; st.heldT = 0; st.under = false; uniforms.held.value = 0;
      for (const s of strangers) { const o = SPOTS[s.a.id]; s.a.teleport(o.at[0], o.at[1], -Math.PI / 2); s.a.locked = false; s.a.busy = false; s.a.face(o.at[0] - 1, o.at[1], 1); }
      map.visible = true; ui.hidden = false; st.load = loadNow();
      say([[player, 'The pebble lands right by the bolt. Look at the glass there.'], [partner, 'Too much weight on that one pane. Get Meera off it, and do not stand on it yourself.']]);
      how.textContent = 'W A S D to move. E asks a stranger to follow, or to wait. A click asks them from a few steps away. Look up at the pebble and press E to let it fall.';
    },
    // one fixed step; returns 'held' or 'falls' when the pebble comes down
    step(dt, input) {
      if (!st.on || st.end) return st.end;
      st.t += dt;
      // E: one key for everything. Someone following waits; the pebble, looked at, falls; a stranger in reach follows.
      let drop = input.hit('Enter');
      if (input.hit('KeyE')) {
        // a click on a stranger's badge from a few steps away asks that one; otherwise it is whoever stands in E's reach
        const far = st.follow ? null : clicked(input);
        const asked = far ? strangers.find((s) => 'w-' + s.a.id === far) : null;
        if (!st.follow && !asked && pebbleAimed()) drop = true;
        else if (st.follow) { const a = st.follow; st.follow = null; a.locked = false; say([[player, 'Wait here, please.'], [a, spot(a).stay, { name: spot(a).name }]]); sound.play('send'); }
        else { const a = asked ? asked.a : near(); if (a) { if (asked) player.face(a.pos.x, a.pos.z, 1); st.follow = a; say([[player, 'Could you come with me? Just a few steps.'], [a, spot(a).hi, { name: spot(a).name }], [a, spot(a).go, { name: spot(a).name }]]); sound.play('send'); } }
      }
      // the one following keeps a step behind you
      if (st.follow) {
        const a = st.follow, bx = player.pos.x - Math.sin(player.facing) * 0.85, bz = player.pos.z - Math.cos(player.facing) * 0.85;
        const dd = Math.hypot(bx - a.pos.x, bz - a.pos.z);
        if (dd > 0.2) { const k = Math.min(dd, 2.2 * dt) / dd; a.glide(a.pos.x + (bx - a.pos.x) * k, a.pos.z + (bz - a.pos.z) * k, dt); } else a.face(player.pos.x, player.pos.z, dt);
      }
      for (const s of strangers) if (s.a !== st.follow) { s.a.glide(s.a.pos.x, s.a.pos.z, dt); }
      partner.glide(partner.pos.x, partner.pos.z, dt); partner.face(player.pos.x, player.pos.z, dt);
      st.load = loadNow();
      const under = st.load < LIMIT;
      if (under && !st.paid && !st.follow) { st.paid = true; coins.add(20, 'one small step'); say([[partner, 'Look at the glass. It is cooling down.']]); }
      st.under = under;
      // the pebble falls only by the player's hand (E at it, or Enter), and only once the door is wedged: no clock drops it
      if (drop && !canDrop()) { drop = false; hud.keys('Jam the wedge in the door first. Then let the pebble fall.', 4); }
      if (drop) {
        st.end = st.load < LIMIT ? 'held' : 'falls';
        if (st.follow) { st.follow.locked = false; st.follow = null; }
      }
      return st.end;
    },
    // once a frame: the map, the gauge and sparks
    frame(dt, time) {
      if (!map.visible) return;
      uniforms.time.value = time;
      const list = people();
      for (let i = 0; i < PEOPLE; i++) {
        const a = list[i];
        if (a && a.root.visible && st.on) uniforms.people.value[i].set(a.pos.x, a.pos.z, kg(a) / 80); else uniforms.people.value[i].set(0, 99, 0);
      }
      uniforms.load.value += (st.load - uniforms.load.value) * Math.min(1, dt * 4);
      if (st.end === 'held') { st.heldT += dt; uniforms.held.value = st.heldT; uniforms.load.value *= 0.96; }
      const l = st.load, over = l >= LIMIT;
      barI.style.width = `${Math.min(100, (l / 160) * 100)}%`;
      ui.classList.toggle('over', over); ui.classList.toggle('danger', l >= 100);
      read.textContent = st.end === 'held' ? 'The glass held.' : `Bolt pane: ${Math.round(l)}%  ${over ? '(too heavy)' : '(safe)'}`;
      if (st.on && !st.end) {
        for (const s of strangers) { const o = SPOTS[s.a.id]; hud.label('w-' + s.a.id, `${o.name}  ${o.kg} kg`, [s.a.pos.x, 2.0, s.a.pos.z], ''); }
      } else for (const s of strangers) hud.unlabel('w-' + s.a.id);
      // sparks when it is over the limit
      sparks.visible = st.on;
      const rate = st.on && !st.end && l >= 100 ? (l - 100) * 0.6 : 0;
      for (let i = 0, n = 0; i < N; i++) {
        const s = sv[i];
        if (s.life <= 0 && n < rate * dt + Math.random()) { if (rate > 0) { s.p.set(bolt.x + (Math.random() - 0.5) * 0.3, d.bolt[1] + 0.02, bolt.y + (Math.random() - 0.5) * 0.3); s.v.set((Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6); s.life = 0.3 + Math.random() * 0.4; n++; } }
        if (s.life > 0) { s.life -= dt; s.v.y -= 6 * dt; s.p.addScaledVector(s.v, dt); }
        sp[i * 3] = s.p.x; sp[i * 3 + 1] = s.life > 0 ? s.p.y : -9; sp[i * 3 + 2] = s.p.z;
      }
      sparks.geometry.attributes.position.needsUpdate = true;
    },
    stop(keepMap = false) {
      st.on = false; st.follow = null; ui.hidden = true; for (const s of strangers) hud.unlabel('w-' + s.a.id);
      if (!keepMap) map.visible = false;
      sparks.visible = false;
    },
  };
  return api;
}
