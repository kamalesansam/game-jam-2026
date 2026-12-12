// The skywalk opening, cut the way a Final Destination premonition is cut, with our own shots, our own people and our
// own chain. The grammar it follows (the beat sheet's skywalk section has the reasons):
//   1. One witness anchors it: you, at the door, your back to the tube. Your face comes back between links with the tube
//      behind you, so the audience sees what you do not.
//   2. Geography first: the door, the tube, who walks where, before anything moves.
//   3. Every cause is planted before it pays off: the courier's boot, the pebble out of its tread, the pebble at rest
//      against the pane edge, and each person under the part that will kill them.
//   4. The trigger is small and seen big: the pebble's pop, its chip in the glass and the bolt's shear, in close inserts
//      run slow (speed 0.4).
//   5. Cause cuts straight to effect: each insert ends on the moment that sets off the next link, and the next shot opens
//      on that link moving.
//   6. A victim and what kills them share one frame, face on; the card cuts in before contact.
//   7. Rhythm: a calm of longer shots, then cuts that shorten as the chain speeds up, then a held beat before the end.
// The level only reads what makeShots returns; contract:
//   { from?, to, cam(t) => { pos, look, fov }, slow?, cardFor?, speed? }, chain time in seconds from 11:10:51,
//   +x east (the door), +y up, north -z. `speed` runs the chain clock slower for that shot, ramped in and out.
// Lenses are given in mm (36 mm wide sensor) and turned into a vertical field of view for a 16:9 screen.
const fov = (mm) => (2 * Math.atan(Math.tan(Math.atan(18 / mm)) / (16 / 9)) * 180) / Math.PI;

export function makeShots(k) {
  const { T, d, doorX, strangers: s, four, span01, crackX, P } = k;
  const ease = (t, a, b) => { const u = span01(t, a, b); return u * u * (3 - 2 * u); };
  const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
  // a camera operator's hands: slow drift at rest, more as the span takes hits. Three detuned sines per axis.
  const hand = (t, a) => [
    a * (Math.sin(t * 1.9) + 0.45 * Math.sin(t * 4.7 + 1.3)),
    a * 0.6 * (Math.sin(t * 2.6 + 2.1) + 0.4 * Math.sin(t * 6.1)),
    a * 0.8 * (Math.sin(t * 1.4 + 4.2) + 0.3 * Math.sin(t * 5.3 + 0.7)),
  ];
  const cam = (t, pos, look, mm, a = 0) => {
    if (!a) return { pos: P(...pos), look: P(...look), fov: fov(mm) };
    const h = hand(t, a), g = hand(t + 3.1, a * 0.5);
    return { pos: P(pos[0] + h[0], pos[1] + h[1], pos[2] + h[2]), look: P(look[0] + g[0], look[1] + g[1], look[2] + g[2]), fov: fov(mm) };
  };
  // who is who: the strip falls on the cleaner, the south brace on the courier, the rail on the office worker, the
  // north rib on the technician. Each walks east at its own pace until the bolt goes, then turns to look back at it.
  const [CLEANER, COURIER, OFFICE, TECH] = [0, 1, 2, 3];
  const xs = (i, t) => s[i].x + s[i].v * Math.min(t, T.bolt);
  const claire = four[3];
  const claireX = (t) => Math.max(-9.2, claire.x + 0.42 * Math.min(t, T.bolt + 0.3 + claire.delay));
  // You stand at the door facing it, your partner beside you. A camera that watches you stands between you and the
  // door, off your shoulder, and sees the whole tube behind you.
  const X0 = doorX - 0.09;
  const you = (t, mm, look, a = 0.003, y = 1.64) => cam(t, [X0, y, -1.14], look, mm, a);
  const mate = (t, mm, look, a = 0.003, y = 1.56) => cam(t, [X0, y, 1.12], look, mm, a);

  return [
    // ------------------------------------------------------------------ CALM: the place, the witness, the pebble
    // 1. You, at the door, the tube behind you: everyone walking toward you down its length, the lobby at the far end.
    // 24 mm, so your face and the whole span share the frame. A slow drift round you.
    { from: -9.0, to: -8.2, cam: (t) => you(t, 24, [doorX - 1.95, 1.56, -0.42 + 0.06 * span01(t, -9, -8.2)]) },
    // 2. The courier off the street, face on, walking backward ahead of him; the camera sinks and tilts from his face to
    // his boots as he steps off the landing onto the span.
    { to: -7.35, cam: (t) => {
      const x = xs(COURIER, t), u = ease(t, -8.05, -7.45);
      return cam(t, [x + 1.6 - 0.3 * u, 1.45 - 1.05 * u, 0.3], [x, 1.55 - 1.43 * u, 0.62 - 0.05 * u], 32, 0.004);
    } },
    // 3. From above, down through the glass floor to the street 24 floors below: the boot comes down by the bolt
    // fitting and the pebble squeezes out from under its tread and skitters across the glass to the pane edge.
    // Slowed, so the pebble can be followed. Locked off.
    { to: -6.6, speed: 0.4, cam: () => cam(0, [-4.38, 0.5, -0.08], [-4.465, 0.02, 0.4], 40) },
    // 4. The pebble at rest against the pane edge beside the bolt cover, the courier's feet walking on. 85 mm, still.
    { to: -5.75, cam: () => cam(0, [-4.25, 0.08, -0.05], [-4.43, 0.02, 0.27], 85) },

    // ------------------------------------------------------------------ PLANTS: each person under their part
    // 5. The office worker, phone in hand, walking toward camera along the south rail.
    { to: -4.7, cam: (t) => cam(t, [0.6 - 0.15 * span01(t, -5.75, -4.7), 1.45, 0.4], [-1.3, 1.5, 1.0], 35, 0.003) },
    // 6. You again, closer: nothing has happened yet.
    { to: -3.7, cam: (t) => you(t, 40, [doorX - 1.7, 1.6, -0.08]) },
    // 7. From the east end: the technician walking toward camera, the north rib over his shoulder.
    { to: -2.6, cam: (t) => cam(t, [2.6, 1.45, -0.05], [0.8, 1.85 + 0.1 * span01(t, -3.7, -2.6), -0.9], 32, 0.003) },
    // 8. The cleaner steps onto the span toward camera; the camera tilts up off her face to the lamp strip she is
    // walking in under.
    { to: -1.5, cam: (t) => {
      const u = ease(t, -2.45, -1.65);
      return cam(t, [-3.05, 1.3, -0.5], mix([xs(CLEANER, t), 1.55, -1.02], [-3.95, 3.25, -1.42], u), 28, 0.003);
    } },

    // ------------------------------------------------------------------ TRIGGER: the gust, the chip, the crack, the bolt
    // 9. The gust: the whole tube from the east end, lamps swaying, everyone walking on. The camera sways with the span.
    { to: -0.25, cam: (t) => {
      const g = ease(t, -1.5, -0.6), sw = 0.02 * g * Math.sin((t + 1.5) * 4.2);
      return cam(t, [4.3, 2.25 + sw * 0.4, 1.0 + sw], [-3.5, 1.3, -0.35 + sw * 2], 24, 0.004 + 0.004 * g);
    } },
    // 10. The span rocks a centimetre and the pane edge bites the pebble: a star chip in the glass. Slowed.
    { to: 0.6, speed: 0.4, cam: (t) => cam(t, [-4.15, 0.35, 0.55], [-4.43, 0, 0.26], 38, 0.0015) },
    // 11. Floor level looking west: the hairline runs from the chip toward camera under the walkers' feet. Push with it.
    { to: 1.4, cam: (t) => { const x = crackX(); return cam(t, [x + 1.9 - 0.4 * span01(t, 0.6, 1.4), 0.2, 0.05], [x - 0.8, 0.3, 0.15], 35, 0.004); } },
    // 12. Claire hears it tick under her and looks down. 85 mm, face on.
    { to: 1.95, cam: (t) => cam(t, [-3.05, 1.5, 0.25], [claireX(t), 1.45, 0.6], 85, 0.003) },
    // 13. The crack reaches the fitting: the bolt shears in a burst of sparks and the span drops five centimetres onto
    // its seat. Slowed. The four's legs behind, at the threshold.
    { to: 2.45, speed: 0.4, cam: (t) => cam(t, [-4.0, 0.35, 0.75], [-4.5, 0.05, 0.27], 32, t > T.bolt ? 0.012 : 0.002) },

    // ------------------------------------------------------------------ CHAIN: each link cut straight into the next
    // 14. The drop jerks the lamp strip: its three clips pop one after another, sparking.
    { to: 2.82, cam: (t) => cam(t, [-3.2, 2.5, -0.8], [-3.85, 3.28, -1.42], 24, 0.01) },
    // 15. The cleaner, turned back toward the bang: her face, and above her the strip swinging loose and down at her.
    // Its cable shorts and the power dies. Slows into her card.
    { to: 2.95, cam: (t) => cam(t, [-4.3, 1.12, -0.08], [-3.45, 2.12, -1.15], 22, 0.012), slow: s[CLEANER] },
    // 16. In the emergency light, the south brace's pin works out of its socket against the glass. Slowed.
    { to: 3.45, speed: 0.4, cam: (t) => cam(t, [-1.95, 2.85, 1.1], [-2.3, 3.19, 1.57], 45, 0.006) },
    // 17. The courier, face on, looking back at the bolt; the brace comes away off the south wall over his shoulder and
    // bursts the wall bay beside him. Slows into his card.
    { to: 3.65, cam: (t) => cam(t, [-3.4, 1.3, 0.25], [-2.25, 2.0, 1.0], 24, 0.014), slow: s[COURIER] },
    // 18. You, in the emergency light; behind you the tube is coming apart.
    { to: 4.6, cam: (t) => you(t, 32, [doorX - 1.68, 1.7, -0.05], 0.006, 1.5) },
    // 19. From the burst bay, east along the south rail: it tears out of its posts one after another, racing at the
    // office worker, who is looking back this way. Slows into her card.
    { to: 5.0, cam: (t) => cam(t, [-1.45, 1.42, 0.45], [0.96, 1.35, 1.1], 28, 0.014), slow: s[OFFICE] },
    // 20. Your partner, beside you, hearing it come.
    { to: 5.75, cam: (t) => mate(t, 32, [doorX - 1.49, 1.68, -0.22], 0.006, 1.5) },
    // 21. With the south side gone, the tube twists onto the north rib: its splice bolts shear, one, two, three. Slowed.
    { to: 6.2, speed: 0.4, cam: (t) => cam(t, [1.5, 2.5, -0.8], [2.3, 3.18, -1.55], 28, 0.008) },
    // 22. The technician, face on, looking back; the rib folds down off the north wall onto him. Slows into his card.
    { to: 6.45, cam: (t) => cam(t, [1.12, 1.35, -0.45], [2.3, 2.0, -1.15], 22, 0.014), slow: s[TECH] },
    // 23. The held beat: your face, close, and the quiet before the last of it.
    { to: 7.3, cam: (t) => you(t, 50, [doorX - 0.62, 1.66, -0.72], 0.004, 1.5) },
    // 24. The span lets go: low on the east landing by the north wall, along the joint. Its west end has come off its
    // seat, and it swings down on its east bearing, the floor grinding on the landing's edge plate in sparks.
    { to: 8.1, cam: (t) => cam(t, [5.05, 0.32, -1.3], [4.6, -0.02, 0.45], 32, 0.014) },
    // 25. Your partner. Their card.
    { to: T.you, cam: (t) => mate(t, 40, [doorX - 1.49, 1.6, -0.22], 0.012, 1.48), cardFor: 'partner' },
    // 26. You. Your card, then white.
    { to: T.end, cam: (t) => you(t, 40, [doorX - 1.68, 1.64, 0.06], 0.014, 1.5), cardFor: 'player' },
  ];
}
