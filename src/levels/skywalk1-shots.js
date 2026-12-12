// The skywalk opening's shot list: the 36-shot film (design doc section 7.1, storyboard
// docs/superpowers/specs/boards/storyboard-opening.jpg), cut to the chain clock the level plays.
// The level only reads what makeShots returns; contract in the previous header:
//   { to, cam(t) => { pos, look, fov }, slow?, cardFor? }, chain time in seconds from 11:10:51, +x east, +y up, north -z.
// Lenses are given in mm (36 mm wide sensor) and turned into a vertical field of view for a 16:9 screen.
const fov = (mm) => (2 * Math.atan(Math.tan(Math.atan(18 / mm)) / (16 / 9)) * 180) / Math.PI;

export function makeShots(k) {
  const { T, d, doorX, strangers, span01, railFront, crackX, strangerX: wsx, P, kidAt, POP } = k;
  const kv = (t) => (kidAt ? kidAt(t) : [d.bolt[0] - 1, 0, 0]);
  const s = strangers, ease = (t, a, b) => { const u = span01(t, a, b); return u * u * (3 - 2 * u); };
  return [
    // 2. inside, the line walking east: long lens from the east door, everyone stacked. Slow pull back. Calm: nothing can fail yet.
    { from: -6, to: -4.6, cam: (t) => ({ pos: P(doorX - 0.6 + 0.3 * span01(t, -6, -4.6), 1.6, 0.25), look: P(-3.0, 1.45, 0), fov: fov(85) }) },
    // 3. the east door, its lock light green
    { to: -3.6, cam: () => ({ pos: P(doorX - 0.35, 1.55, 0.55), look: P(doorX - 4.0, 1.5, -0.1), fov: fov(50) }) },
    // 4. plants: the light strip's clips overhead, a slow drift
    { to: -2.4, cam: (t) => ({ pos: P(wsx(s[0]) + 0.9 - 0.2 * span01(t, -3.6, -2.4), 2.2, 0.6), look: P(wsx(s[0]), 3.3, 1.3), fov: fov(85) }) },
    // 5. low on the threshold, looking back into the lobby: a boy runs out at us with a pebble at his feet, tapping it on
    { to: (POP ?? -0.7) + 0.08, cam: (t) => { const v = kv(t); return { pos: P(d.bolt[0] + 1.4, 0.42, d.bolt[2] - 0.95), look: P(v[0] - 0.2, 0.3, v[2]), fov: fov(35) }; } },
    // 6. macro: his last kick drives it into the glass joint by the floor bolt, hard. Ping.
    { to: 0.0, cam: () => ({ pos: P(d.bolt[0] + 0.38, 0.1, d.bolt[2] + 0.32), look: P(d.bolt[0] + 0.05, 0.02, d.bolt[2]), fov: fov(85) }), speed: 0.4 },
    // 7. the pane edge settles onto it. The first hairline.
    { to: T.crack, cam: () => ({ pos: P(d.bolt[0] + 0.32, 0.09, d.bolt[2] + 0.3), look: P(d.bolt[0], 0.02, d.bolt[2]), fov: fov(100) }) },
    // 8. floor level, looking west: the hairline creeps under the four's feet while they walk on. Slow push.
    { to: T.bolt - 0.25, cam: (t) => { const x = crackX(); return { pos: P(x + 1.6 - 0.4 * span01(t, T.crack, T.bolt), 0.18, -0.8), look: P(x - 0.6, 0.35, -0.05), fov: fov(50) }; } },   // from the south side: the boy is on the north side, looking down
    // 9. Claire on the threshold looks down
    { to: T.bolt, cam: () => ({ pos: P(d.bolt[0] + 1.1, 1.6, 0.9), look: P(d.bolt[0] - 0.4, 1.45, 0.2), fov: fov(50) }) },
    // 10-11. the bolt shears; handheld from the west landing as the four scramble back toward camera
    { to: T.strip, cam: (t) => ({ pos: P(d.bolt[0] - 1.2 + 0.6 * ease(t, T.bolt, T.strip), 1.35, -0.4), look: P(d.bolt[0] + 2.5, 1.2, 0.2), fov: fov(35) }) },
    // 12-13. stranger 1 turning toward the bang, the strip swinging down above him. Slows into the card.
    { to: T.power, cam: (t) => ({ pos: P(wsx(s[0]) + 2.2, 1.55, 0.55), look: P(wsx(s[0]), 1.7 + 0.4 * (1 - span01(t, T.strip, T.power)), -0.2), fov: fov(50) }), slow: s[0] },
    // 15. blackout: the east door's lock light snaps from green to red
    { to: T.brace, cam: () => ({ pos: P(doorX - 0.35, 1.55, -0.5), look: P(doorX - 3.5, 1.45, 0.2), fov: fov(35) }) },
    // 16-17. low and wide: the brace springs across at chest height toward stranger 2
    { to: T.rail - 0.6, cam: (t) => ({ pos: P(wsx(s[1]) + 1.6, 0.7, 0.6), look: P(wsx(s[1]) - 0.3, 1.5, -0.5), fov: fov(24) }), slow: s[1] },
    // 19-20. you two at the east door, pushing it: locked
    { to: T.rail, cam: () => ({ pos: P(doorX - 0.3, 1.6, 0.6), look: P(doorX - 2.6, 1.5, -0.1), fov: fov(50) }) },
    // 22-23. long lens, compressed down the handrail as it rips out of its posts toward camera
    { to: T.railEnd + 0.2, cam: (t) => { const f = railFront(t); return { pos: P(f + 3.2, 1.15, -1.2), look: P(f - 2.0, 1.05, -1.2), fov: fov(135) }; }, slow: s[2] },
    // 21. held breath: the whole span, dark, wind through the open bay. Nothing moves.
    { to: T.rib - 1.0, cam: () => ({ pos: P(-4.4, 2.9, 1.3), look: P(4.0, 0.7, -0.6), fov: fov(18) }) },
    // 25-26. straight up at the rib splice, then her face
    { to: T.rib - 0.6, cam: (t) => ({ pos: P(wsx(s[3]) - 0.2, 1.6, 0.0), look: P(wsx(s[3]), 3.4, -0.1), fov: fov(85) }) },
    { to: T.bearing, cam: () => ({ pos: P(wsx(s[3]) + 1.3, 1.55, 0.6), look: P(wsx(s[3]), 1.6, -0.1), fov: fov(50) }), slow: s[3] },
    // 28. floor level, looking west, as the floor tilts and everything loose slides past
    { to: T.bearing + 0.5, cam: () => ({ pos: P(doorX - 2.6, 0.55, 0.3), look: P(-4.0, 0.5, 0), fov: fov(24) }) },
    // 29. across the dark span: the four on the west landing, watching. Long lens.
    { to: T.partner, cam: () => ({ pos: P(doorX - 2.2, 1.55, 0.6), look: P(-5.6, 1.5, 0), fov: fov(135) }) },
    // 30. your partner reaching for you; their card
    { to: T.you, cam: () => ({ pos: P(doorX - 1.1, 1.55, 0.9), look: P(doorX - 0.1, 1.3, -0.7), fov: fov(50) }), cardFor: 'partner' },
    // 32. through your eyes: their hand, the red lock light rising away. Your card.
    { to: T.end, cam: () => ({ pos: P(doorX - 1.3, 1.6, -0.2), look: P(doorX - 0.1, 1.35, 0.6), fov: fov(35) }), cardFor: 'player' },
  ];
}
