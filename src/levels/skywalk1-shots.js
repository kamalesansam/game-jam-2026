// The skywalk opening, cut the way a Final Destination premonition is cut, with our own shots, our own people and our
// own chain. The grammar it follows (the beat sheet's skywalk section has the reasons):
//   1. One witness anchors it: you, at the door, your back to the tube. Your face comes back between links with the tube
//      behind you, so the audience sees what you do not.
//   2. Geography first: the door, the tube, who walks where, before anything moves.
//   3. Every cause is planted before it pays off: the courier's boot, the pebble out of its tread, the pebble at rest
//      against the pane edge, and each person under the part that will kill them.
//   4. The trigger is small and seen big: the pebble's pop, its chip in the glass and the bolt's shear, in close inserts
//      run slow (speed 0.4). Every later link gets a close insert of its own too: the strip's clips, the brace pin, the
//      handrail tearing out of its post, the rib's bolts and the bearing. The two that land inside a victim's slow-down
//      (the cable's short, the brace bursting the wall bay) are framed into that victim's shot instead.
//   5. Cause cuts straight to effect: each insert ends on the moment that sets off the next link, and the next shot opens
//      on that link moving.
//   6. A victim and what kills them share one frame, face on; the card cuts in before contact.
//   7. Rhythm: a calm of longer shots, then cuts that shorten as the chain speeds up, then a held beat before the end.
// And the jam's rule on gore: once a card has cut in, that person is never seen falling or lying. Every later shot is
// framed to keep them out (checked against every body in a 60 fps export of the film).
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
  // a look point L metres out from pos, on the line that puts `at` (an eye) ndcY of the way up the frame on an mm lens
  const toward = (pos, at, mm, ndcY, L) => {
    const v = at.map((x, i) => x - pos[i]), n = Math.hypot(...v);
    const pitch = Math.asin(v[1] / n) - Math.atan(ndcY * Math.tan(Math.atan(10.125 / mm))), yaw = Math.atan2(v[2], v[0]);
    return [pos[0] + L * Math.cos(pitch) * Math.cos(yaw), pos[1] + L * Math.sin(pitch), pos[2] + L * Math.cos(pitch) * Math.sin(yaw)];
  };
  // who is who: the strip falls on the cleaner, the south brace on the courier, the rail on the office worker, the
  // north rib on the technician. Each walks east at its own pace until the bolt goes, then turns to look back at it.
  const [CLEANER, COURIER, OFFICE, TECH] = [0, 1, 2, 3];
  const xs = (i, t) => s[i].x + s[i].v * Math.min(t, T.bolt);
  const claire = four[3];
  const claireX = (t) => Math.max(-9.2, claire.x + 0.42 * Math.min(t, T.bolt + 0.3 + claire.delay));
  // You stand at the door facing it, your partner beside you. A camera that watches you stands between you and the
  // door, off your shoulder, and sees the whole tube behind you.
  // These shots were framed on Sam leading with Tanu beside him, on the eyes below. Each shot of the two follows the
  // eyes it was framed on: they are read once, as the two stand at their spots, and the camera moves by any difference,
  // so the framing holds with Tanu leading, or after the rigs or their walks change height.
  const X0 = doorX - 0.09;
  const EYES = { player: [doorX - 0.418, 1.641, -0.683], partner: [doorX - 0.489, 1.607, 0.498] };
  const EYE = { sam: [0.09, 0.065], tanu: [0.1, 0.11] };   // eyes ahead of and above the head bone, measured on frames
  const ZERO = [0, 0, 0];
  const lead = { bone: {}, off: {}, t: -Infinity, from: 0 };
  const follow = (who, t) => {
    if (lead.t === -Infinity || t < lead.t - 0.5) { lead.off = {}; lead.from = t; }   // the film starts (again)
    lead.t = t;
    if (lead.off[who]) return lead.off[who];
    // on the film's first frame the two still wear the pose they had before it (13 cm off): read them from the next
    if (t <= lead.from) return ZERO;
    const a = k[who], m = a?.look?.model;
    if (m && !lead.bone[who]) m.traverse((o) => { if (!lead.bone[who] && o.isBone && /(^|[^a-z])head$/i.test(o.name)) lead.bone[who] = o; });
    const b = lead.bone[who]; if (!b) return ZERO;
    b.updateWorldMatrix(true, false);
    const e = b.matrixWorld.elements, [fw, up] = EYE[a.id] || [0.09, 0.08], f = a.facing || 0, r = EYES[who];
    const o = [e[12] + fw * Math.sin(f) - r[0], e[13] + up - r[1], e[14] + fw * Math.cos(f) - r[2]];
    if (Math.hypot(o[0], o[2]) > 0.3 || Math.abs(o[1]) > 0.25) return ZERO;   // not at the spot yet: look again next frame
    const c = (v, lo, hi) => Math.max(lo, Math.min(hi, v));   // never more than 2 cm nearer the end wall behind the camera
    return (lead.off[who] = [c(o[0], -0.05, 0.02), c(o[1], -0.15, 0.15), c(o[2], -0.04, 0.04)]);
  };
  const on = (who, t, pos, look, mm, a) => {
    const o = follow(who, t), at = (p) => p.map((v, i) => v + o[i]);
    return cam(t, at(pos), at(look), mm, a);
  };
  const you = (t, mm, look, a = 0.003, y = 1.64) => on('player', t, [X0, y, -1.14], look, mm, a);
  const mate = (t, mm, look, a = 0.003, y = 1.56) => on('partner', t, [X0, y, 1.12], look, mm, a);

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
    // 14. The drop jerks the lamp strip: its three clips pop one after another, sparking, and the tube drops off its
    // hooks. 45 mm, close enough that the hooks read against the lit tube.
    { to: 2.82, cam: (t) => cam(t, [-3.2, 2.5, -0.8], [-3.85, 3.28, -1.42], 45, 0.006) },
    // 15. The cleaner, turned back toward the bang: her face, and above her the strip swinging loose and down at her.
    // Its cable shorts and the power dies. Slows into her card.
    { to: 2.95, cam: (t) => cam(t, [-4.3, 1.12, -0.08], [-3.45, 2.12, -1.15], 22, 0.012), slow: s[CLEANER] },
    // 16. In the emergency light, the south brace's pin works out of its socket against the glass. Slowed.
    { to: 3.45, speed: 0.4, cam: (t) => cam(t, [-1.95, 2.85, 1.1], [-2.3, 3.19, 1.57], 45, 0.006) },
    // 17. The courier, face on, looking back at the bolt; the brace comes away off the south wall over his shoulder and
    // bursts the wall bay beside him. Slows into his card.
    { to: 3.65, cam: (t) => cam(t, [-3.4, 1.3, 0.25], [-2.25, 2.0, 1.0], 24, 0.014), slow: s[COURIER] },
    // 18. You, turned toward the bang behind you, from beside your partner: your face, and by the door the lock lamp
    // gone red, its glow on the frame. The power cut has locked you in. The tube is out of frame, so no one dead is seen.
    { to: 4.6, cam: (t) => on('player', t, [doorX - 0.705, 1.58, -0.02], [doorX - 0.405, 1.53, -0.72], 30, 0.006) },
    // 19. The handrail: inside the south rail, looking back at the burst bay. The run there tears out of its post in
    // sparks and whips in. Slowed. It ends as the office worker's slow-down must begin, so her card still cuts in first.
    { to: 4.88, speed: 0.4, cam: (t) => cam(t, [-1.0, 1.4, 1.0], [-2.3, 1.0, 1.44], 40, 0.006) },
    // 20. From the burst bay, east along the south rail: it tears out of its posts one after another, racing at the
    // office worker, who is looking back this way. Slows into her card.
    { to: 5.0, cam: (t) => cam(t, [-1.45, 1.42, 0.45], [0.96, 1.35, 1.1], 28, 0.014), slow: s[OFFICE] },
    // 21. Your partner, beside you, hearing it come: close, the tube behind her, the cleaner kept out of frame.
    { to: 5.75, cam: (t) => mate(t, 45, [doorX - 1.043, 1.607, -0.034], 0.006, 1.5) },
    // 22. With the south side gone, the tube twists onto the north rib: its splice bolts shear, one, two, three. Slowed.
    { to: 6.2, speed: 0.4, cam: (t) => cam(t, [1.5, 2.5, -0.8], [2.3, 3.18, -1.55], 40, 0.006) },
    // 23. The technician, face on, looking back; the rib folds down off the north wall onto him. Slows into his card.
    { to: 6.45, cam: (t) => cam(t, [1.12, 1.35, -0.45], [2.3, 2.0, -1.15], 22, 0.014), slow: s[TECH] },
    // 24. The held beat: your face, close, and the quiet before the last of it.
    { to: 7.3, cam: (t) => you(t, 50, [doorX - 0.62, 1.66, -0.72], 0.004, 1.5) },
    // 25. The span lets go: low on the east landing by the north wall, along the joint. Its west end has come off its
    // seat, and it swings down on its east bearing, the floor grinding on the landing's edge plate in sparks.
    { to: 8.1, cam: (t) => cam(t, [5.05, 0.32, -1.3], [4.6, -0.02, 0.45], 32, 0.014) },
    // 26. Your partner, turned toward the last bang, from beside you: her face. Their card.
    { to: T.you, cam: (t) => on('partner', t, [doorX - 0.345, 1.56, -0.32], [doorX - 0.55, 1.5, 0.4], 40, 0.01), cardFor: 'partner' },
    // 27. You, alone now, through the glass of the locked door, from 3 m back in the lobby. The camera pushes in and
    // the lens closes from 100 to 150 mm: from you at the door with the dark tube behind you, to your face. Your
    // partner, already gone, is outside this frame. Your card, then white. The level rides its fill light on the
    // camera and hangs its key between the camera and the look point, and either one on the lobby side lights the door
    // glass milky. So the camera stays 3 m back, and the look point sits 11 m down the tube, which puts the key inside
    // the tube, off the glass.
    { to: T.end, cam: (t) => {
      const u = ease(t, 8.7, 9.5), p = [doorX + 3.45 - 0.4 * u, 1.62, -0.6], mm = 100 + 50 * u;
      return on('player', t, p, toward(p, EYES.player, mm, 0.33, 11), mm, 0.01);
    }, cardFor: 'player' },
  ];
}
