// The skywalk opening's shot list, recut after a frame-by-frame review against how the films stage a premonition.
// The rules this cut keeps:
//   - every death is seen coming: the piece is in frame and moving at the person, face on, before the card cuts in;
//   - faces, not backs: the camera sits where each person is looking (the strangers turn to the bolt at T.bolt);
//   - nothing is static once the chain starts: handheld drift, pushes and tracks, growing with the damage;
//   - the calm opening holds longer and moves slowly; the cuts shorten as the chain speeds up;
//   - the camera never sits inside a person, a lamp or a wall.
// The level only reads what makeShots returns; contract:
//   { from?, to, cam(t) => { pos, look, fov }, slow?, cardFor? }, chain time in seconds from 11:10:51, +x east, +y up, north -z.
// Lenses are given in mm (36 mm wide sensor) and turned into a vertical field of view for a 16:9 screen.
const fov = (mm) => (2 * Math.atan(Math.tan(Math.atan(18 / mm)) / (16 / 9)) * 180) / Math.PI;

export function makeShots(k) {
  const { T, d, doorX, strangers, four, span01, railFront, crackX, strangerX: wsx, P } = k;
  const s = strangers;
  const ease = (t, a, b) => { const u = span01(t, a, b); return u * u * (3 - 2 * u); };
  // a camera operator's hands: slow drift at rest, more as the span takes hits. Three detuned sines per axis.
  const hand = (t, a) => [
    a * (Math.sin(t * 1.9) + 0.45 * Math.sin(t * 4.7 + 1.3)),
    a * 0.6 * (Math.sin(t * 2.6 + 2.1) + 0.4 * Math.sin(t * 6.1)),
    a * 0.8 * (Math.sin(t * 1.4 + 4.2) + 0.3 * Math.sin(t * 5.3 + 0.7)),
  ];
  const cam = (t, pos, look, mm, a = 0) => {
    if (!a) return { pos, look, fov: fov(mm) };
    const h = hand(t, a), g = hand(t + 3.1, a * 0.5);
    return { pos: P(pos[0] + h[0], pos[1] + h[1], pos[2] + h[2]), look: P(look[0] + g[0], look[1] + g[1], look[2] + g[2]), fov: fov(mm) };
  };
  // where the leading walker is in the calm walk-on (Grace leads the four east at 0.42 m/s until the bolt)
  const lead = four.reduce((a, b) => (b.x > a.x ? b : a));
  const leadX = (t) => lead.x + 0.42 * Math.min(t, T.bolt + 0.3);
  const sx = (i) => wsx(s[i]);
  const xs = (i, t) => s[i].x + s[i].v * Math.min(t, T.bolt);   // a stranger's x at time t: walking east until the bolt

  return [
    // CALM. 1. In the lobby, behind its glass doors: the four walk toward camera, faces lit by the lobby lamps, and the
    // camera pans with them as they come. 28 mm at eye level.
    { from: -6, to: -4.4, cam: (t) => { const u = span01(t, -6, -4.4); return cam(t, [-7.25, 1.55, -1.0 + 0.1 * u], [-9.0 + 0.6 * u, 1.55, 0.25], 28, 0.006); } },
    // 2. Mid-span, walking backward ahead of the two eastmost strangers at their pace, 32 mm: the nearer one's face
    // under the lamps, the other behind, the lobby doors at the far end.
    { to: -1.4, cam: (t) => { const x = xs(3, t); return cam(t, [x + 1.9, 1.6, 0.1], [x - 0.5, 1.55, 0.0], 32, 0.006); } },
    // 3. Low by the bolt cover, feet passing it east; a slow push in to the cover.
    { to: 0.0, cam: (t) => cam(t, [d.bolt[0] + 1.3 - 0.5 * ease(t, -1.4, 0), 0.32, d.bolt[2] + 0.75], [d.bolt[0], 0.08, d.bolt[2]], 35, 0.004) },
    // CHAIN. 4. Macro: the pebble lands by the bolt. Ping. Locked off, the one still frame.
    { to: T.crack, cam: () => cam(0, [d.bolt[0] + 0.42, 0.14, d.bolt[2] + 0.36], [d.bolt[0], 0.03, d.bolt[2]], 85) },
    // 5. Floor level looking west: the hairline creeps toward camera under the walkers' feet. Slow push with it.
    { to: T.bolt - 0.3, cam: (t) => { const x = crackX(); return cam(t, [x + 1.9 - 0.5 * span01(t, T.crack, T.bolt), 0.2, 0.05], [x - 0.8, 0.45, 0.15], 35, 0.004); } },
    // 6. The four at the threshold, face on, 85 mm: the floor gives a jolt and they look down.
    { to: T.bolt + 0.3, cam: (t) => cam(t, [-2.4, 1.6, 0.15], [-5.4, 1.5, -0.05], 85, t > T.bolt ? 0.025 : 0.004) },
    // 7. Stranger 1 has turned to look back at the bolt: his face, and above him the strip swings loose and down at him.
    // From by the bolt, low, 21 mm, so the strip's whole arc is in frame. Slows into the card.
    { to: T.power, cam: (t) => cam(t, [d.bolt[0] + 0.2, 1.05, -0.2], [sx(0) + 0.1, 1.9, -1.15], 24, 0.012), slow: s[0] },
    // 8. Stranger 2, face on, looking west at the bolt; the cross brace springs in off the south wall over his
    // shoulder at chest height. 35 mm, close, the key light on his face. Slows into the card.
    { to: T.rail - 0.5, cam: (t) => cam(t, [sx(1) - 1.1, 1.45, -0.2], [sx(1), 1.65, 0.62], 35, 0.014), slow: s[1] },
    // 9. You at the locked door, side on from the north wall, 28 mm: your face in profile against the door.
    { to: T.rail, cam: (t) => cam(t, [doorX - 0.4, 1.6, -1.2], [doorX - 0.6 + 0.2 * span01(t, T.rail - 0.5, T.rail), 1.5, 0.6], 28, 0.012) },
    // 10. 35 mm from west of him: stranger 3 face on, the handrail tearing out of its posts run by run and whipping in
    // across the tube toward him. Slows into the card.
    { to: T.railEnd + 0.2, cam: (t) => cam(t, [sx(2) - 1.2, 1.45, 0.3], [sx(2), 1.65, 0.86], 35, 0.008), slow: s[2] },
    // 11. Straight up past stranger 4 at the roof rib's splice as it lets go.
    { to: T.rib + 0.05, cam: (t) => cam(t, [sx(3) - 0.9, 1.0, 0.15], [sx(3) + 0.2, 3.2, -0.9], 21, 0.01) },
    // 12. His face, looking west; the rib comes down off the north wall over him. 35 mm, framed loose above the head
    // so the rib is in shot before it lands. Slows into the card.
    { to: T.bearing, cam: (t) => cam(t, [sx(3) - 1.3, 1.45, -0.2], [sx(3), 1.8, -0.7], 35, 0.016), slow: s[3] },
    // 13. The bearing goes: low on the east landing looking west, the span tilting away and everything loose sliding.
    { to: T.bearing + 0.6, cam: (t) => cam(t, [doorX - 1.6, 0.7, 0.9], [-4.0, 1.3, -0.2], 24, 0.03) },
    // 14. Hung where the span was, by the south glass: the floor dropping away under the camera, the city through it.
    { to: T.partner, cam: (t) => cam(t, [3.5, 1.4, 1.1], [-2.0, 0.6, -1.0], 24, 0.02) },
    // 15. Your partner, three-quarter face on from beside the door, you behind at the red lock light. Their card.
    { to: T.you, cam: (t) => cam(t, [doorX - 0.105, 1.6, 1.15], [doorX - 0.705, 1.5, -0.1], 28, 0.02), cardFor: 'partner' },
    // 16. Your face from the north wall, the place where your partner stood empty behind you. Your card.
    { to: T.end, cam: (t) => cam(t, [doorX - 0.2, 1.55, -1.22], [doorX - 0.6, 1.5, 0.4], 24, 0.03), cardFor: 'player' },
  ];
}
