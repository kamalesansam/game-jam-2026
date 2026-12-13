// The skywalk opening's shot list. It opens on the boy and his pebble, in the real world (shots 1 to 10), and the
// premonition starts on your eyes (flash: true marks that cut: the way in through them, src/levels/skywalk1.js into()). After that, the 36-shot film (design doc section 7.1, storyboard
// docs/superpowers/specs/boards/storyboard-opening.jpg), cut to the chain clock the level plays.
// The level only reads what makeShots returns; contract in the previous header:
//   { to, cam(t) => { pos, look, fov }, slow?, cardFor? }, chain time in seconds from 11:10:51, +x east, +y up, north -z.
// Lenses are given in mm (36 mm wide sensor) and turned into a vertical field of view for a 16:9 screen.
// The vision is cut to docs/cinema/shot-grammar.md (the owner's reference): holds creep in on a slowly longer lens,
// bursts run a little faster than life (speed: 1.3) with the frame knocked over and coming level (cam returns roll, in
// degrees), the two hardest cuts get a white frame (flash: seconds), and what kills comes at its real speed until the
// level freezes it an instant before it lands and goes in on the face (slow: the stranger; src/levels/skywalk1.js aim).
const fov = (mm) => (2 * Math.atan(Math.tan(Math.atan(18 / mm)) / (16 / 9)) * 180) / Math.PI;

export function makeShots(k) {
  const { T, d, doorX, strangers, span01, railFront, crackX, strangerX: wsx, P, kidAt, POP, boy, eyes, facing, CHIP } = k;
  const kv = (t) => (kidAt ? kidAt(t) : [d.bolt[0] - 1, 0, 0]);
  const s = strangers, ease = (t, a, b) => { const u = span01(t, a, b); return u * u * (3 - 2 * u); };
  const pop = POP ?? -0.7;
  // The boy first (owner, 12 Dec): the story starts with him, in the real world, and only the crack starts the vision.
  const opening = boy ? (() => {
    const L = boy.lobby, at = (L.x0 + L.x1) / 2, kick = kv(pop), hit = boy.hit;
    const eyeCam = (t, from, to) => {   // in front of your face, pushing in to your eyes as you stare down the span
      const e = eyes(), f = facing(), fx = Math.sin(f), fz = Math.cos(f), u = ease(t, from, to), dist = 1.1 - 0.45 * u;
      return { pos: P(e[0] + fx * dist - fz * 0.18 * (1 - u), e[1] - 0.03, e[2] + fz * dist + fx * 0.18 * (1 - u)), look: P(e[0], e[1] - 0.02, e[2]), fov: fov(50 + 20 * u) };
    };
    return [
      // 1. floor 24, the lift lobby, 11:10 at night. Wide and low from by the glass doors: a boy dribbling a pebble round
      //    the lobby on his own, the lifts behind him. The camera only turns to keep him.
      //    From the corner by the lifts, so the glass doors to the skywalk are behind him.
      { from: boy.from + 1.4, to: boy.from + 3.4, cam: (t) => { const v = kv(t); return { pos: P(L.x1 - 0.25, 1.25, -2.2), look: P(v[0] * 0.7 + (at - 0.4) * 0.3, 0.7, v[2] * 0.7 + 0.3), fov: fov(24) }; } },
      // 2. down at the floor from the bench end: the stone skitters and hops on the granite, his trainers after it
      { to: boy.from + 5.5, cam: (t) => { const p = boy.peb(t), v = kv(t); return { pos: P(L.x0 + 0.3, 0.3, 1.8), look: P((p[0] + v[0]) / 2, 0.16, (p[2] + v[2]) / 2), fov: fov(50) }; } },
      // 3. from behind him as he turns for the glass doors; they slide open onto the skywalk
      { to: boy.door - 0.35, cam: (t) => { const v = kv(t); return { pos: P(L.x1 - 0.3, 1.2, 0.25), look: P(Math.min(v[0], doorX + 1.2) - 0.4, 0.85, v[2] * 0.5), fov: fov(35) }; } },
      // 4. on the skywalk, looking back at the doors: he bursts out with it at his feet, between the two of you
      { to: boy.door + 1.0, cam: (t) => { const v = kv(t); return { pos: P(doorX - 3.4, 0.75, 1.0), look: P(Math.max(v[0], doorX - 2.2), 0.7, v[2] * 0.4), fov: fov(35) }; } },
      // 5. running ahead of him down the glass, from above head height so it rides over the people walking toward him
      { to: pop - 0.55, cam: (t) => { const v = kv(t); return { pos: P(v[0] - 2.6, 2.25, v[2] + 0.35), look: P(v[0], 0.55, v[2]), fov: fov(35) }; } },
      // 6. side on, from the north rail: the last kick. He comes in, plants and drives through it; the stone lifts off
      //    the glass. Slowed; the camera turns with him.
      { to: pop + 0.12, cam: (t) => { const v = kv(t); return { pos: P(kick[0] - 0.3, 0.5, -1.15), look: P(Math.min(v[0], kick[0] + 0.6) - 0.35, 0.45, kick[2]), fov: fov(24) }; }, speed: 0.5 },
      // 7. low at the bolt, looking back the way it came: it drops out of the air onto the glass, hard. Ping.
      { to: hit + 0.25, cam: () => ({ pos: P(CHIP[0] - 0.42, 0.13, CHIP[2] - 0.5), look: P(CHIP[0] + 0.25, 0.04, CHIP[2] + 0.12), fov: fov(50) }), speed: 0.4 },
      // 8. the pane edge settles onto the stone. The first hairline, running away from it along the glass.
      //    From a crouch, a metre off: close enough to see it start, far enough that it is a hairline.
      { to: T.crack + 0.2, cam: (t) => ({ pos: P(CHIP[0] + 1.05 - 0.1 * span01(t, 0, T.crack + 0.2), 0.85, CHIP[2] + 0.55), look: P(CHIP[0] + 0.2, 0.0, CHIP[2] + 0.02), fov: fov(50) }) },
      // 9. nobody sees it: from the west end, down the span, the strangers walk on, the boy looks about for his stone
      { to: 0.95, cam: () => ({ pos: P(d.bolt[0] - 1.1, 1.25, -0.95), look: P(2.0, 0.9, 0.35), fov: fov(35) }) },
      // 10. except you. Your face, your eyes on the floor by the bolt; the camera goes in to them. Then the vision.
      { to: 1.45, cam: (t) => eyeCam(t, 0.95, 1.45), speed: 0.6 },
    ];
  })() : [
    // (no dribble: the old walk-on)
    { from: -6, to: -4.6, cam: (t) => ({ pos: P(doorX - 0.6 + 0.3 * span01(t, -6, -4.6), 1.6, 0.25), look: P(-3.0, 1.45, 0), fov: fov(85) }) },
    { to: 0.0, cam: () => ({ pos: P(d.bolt[0] + 0.38, 0.1, d.bolt[2] + 0.32), look: P(d.bolt[0] + 0.05, 0.02, d.bolt[2]), fov: fov(85) }), speed: 0.4 },
    { to: T.crack, cam: () => ({ pos: P(d.bolt[0] + 0.32, 0.09, d.bolt[2] + 0.3), look: P(d.bolt[0], 0.02, d.bolt[2]), fov: fov(100) }) },
  ];
  return [
    ...opening,
    // the vision. 11. floor level, looking west: the hairline creeps under the four's feet while they walk on. Slow push.
    { to: T.bolt - 0.25, flash: !!boy, cam: (t) => { const x = crackX(), u = span01(t, T.crack, T.bolt); return { pos: P(x + 1.6 - 0.4 * u, 0.18, -0.8), look: P(x - 0.6, 0.35, -0.05), fov: fov(50 + 16 * u) }; } },   // from the south side: the boy is on the north side, looking down
    // 9. Claire on the threshold looks down
    { to: T.bolt, cam: () => ({ pos: P(d.bolt[0] + 1.1, 1.6, 0.9), look: P(d.bolt[0] - 0.4, 1.45, 0.2), fov: fov(50) }) },
    // 10-11. the bolt shears: a white frame, then handheld from the west landing as the four scramble back toward camera,
    //        the frame knocked over by the bang and coming level
    { to: T.strip, flash: 0.1, cam: (t) => { const u = ease(t, T.bolt, T.strip); return { pos: P(d.bolt[0] - 1.2 + 0.6 * u, 1.35, -0.4), look: P(d.bolt[0] + 2.5, 1.2, 0.2), fov: fov(35), roll: 7 * (1 - u) }; } },
    // 12-13. stranger 1 turning toward the bang, the strip swinging down above him. Slows into the card.
    { to: T.power, cam: (t) => ({ pos: P(wsx(s[0]) + 2.2, 1.55, 0.55), look: P(wsx(s[0]), 1.7 + 0.4 * (1 - span01(t, T.strip, T.power)), -0.2), fov: fov(50) }), slow: s[0] },
    // 15. blackout: the east door's lock light snaps from green to red
    //     A burst: faster than life, the frame tipped the other way.
    { to: T.brace, speed: 1.3, cam: (t) => ({ pos: P(doorX - 0.35, 1.55, -0.5), look: P(doorX - 3.5, 1.45, 0.2), fov: fov(35), roll: -6 * (1 - ease(t, T.power, T.brace)) }) },
    // 16-17. low and wide: the brace springs across at chest height toward stranger 2
    { to: T.rail - 0.6, cam: (t) => ({ pos: P(wsx(s[1]) + 1.6, 0.7, 0.6), look: P(wsx(s[1]) - 0.3, 1.5, -0.5), fov: fov(24) }), slow: s[1] },
    // 19-20. you two at the east door, pushing it: locked
    //        A burst: faster than life, the lens jabbing in.
    { to: T.rail, speed: 1.3, cam: (t) => { const u = ease(t, T.rail - 0.6, T.rail); return { pos: P(doorX - 0.3, 1.6, 0.6), look: P(doorX - 2.6, 1.5, -0.1), fov: fov(50 + 20 * u), roll: 4 * (1 - u) }; } },
    // 22-23. long lens, compressed down the handrail as it rips out of its posts toward camera
    { to: T.railEnd + 0.2, cam: (t) => { const f = railFront(t); return { pos: P(f + 3.2, 1.15, -1.2), look: P(f - 2.0, 1.05, -1.2), fov: fov(135) }; }, slow: s[2] },
    // 21. held breath: the whole span, dark, wind through the open bay. Nothing moves.
    //     The lens creeps in.
    { to: T.rib - 1.0, cam: (t) => ({ pos: P(-4.4, 2.9, 1.3), look: P(4.0, 0.7, -0.6), fov: fov(18 + 4 * span01(t, T.railEnd + 0.2, T.rib - 1.0)) }) },
    // 25-26. straight up at the rib splice, then her face
    { to: T.rib - 0.6, cam: (t) => ({ pos: P(wsx(s[3]) - 0.2, 1.6, 0.0), look: P(wsx(s[3]), 3.4, -0.1), fov: fov(85 + 25 * span01(t, T.rib - 1.0, T.rib - 0.6)) }) },
    { to: T.bearing, cam: () => ({ pos: P(wsx(s[3]) + 1.3, 1.55, 0.6), look: P(wsx(s[3]), 1.6, -0.1), fov: fov(50) }), slow: s[3] },
    // 28. floor level, looking west, as the floor tilts and everything loose slides past
    //     A white frame on the cut, and the frame goes over with the floor.
    { to: T.bearing + 0.5, flash: 0.1, cam: (t) => ({ pos: P(doorX - 2.6, 0.55, 0.3), look: P(-4.0, 0.5, 0), fov: fov(24), roll: 9 * ease(t, T.bearing, T.bearing + 0.5) }) },
    // 29. across the dark span: the four on the west landing, watching. Long lens.
    { to: T.partner, cam: (t) => ({ pos: P(doorX - 2.2, 1.55, 0.6), look: P(-5.6, 1.5, 0), fov: fov(135 + 35 * span01(t, T.bearing + 0.5, T.partner)) }) },
    // 30. your partner reaching for you; their card
    { to: T.you, cam: () => ({ pos: P(doorX - 1.1, 1.55, 0.9), look: P(doorX - 0.1, 1.3, -0.7), fov: fov(50) }), cardFor: 'partner' },
    // 32. through your eyes: their hand, the red lock light rising away. Your card.
    { to: T.end, cam: () => ({ pos: P(doorX - 1.3, 1.6, -0.2), look: P(doorX - 0.1, 1.35, 0.6), fov: fov(35) }), cardFor: 'player' },
  ];
}
