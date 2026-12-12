// The skywalk opening's shot list: where the camera is, shot by shot, while the collapse plays with nobody moving.
// This file can be replaced wholesale to recut the opening; the level only reads what makeShots returns.
//
// Each shot: { to, cam(t) => { pos: [x,y,z], look: [x,y,z], fov }, slow?, cardFor? }
//   to       chain time (s) the shot holds until. Shots play in order; the next starts when this one's `to` is passed.
//   cam(t)   the camera for chain time t (world metres: +x east, +y up, north is -z). fov in degrees.
//   slow     a stranger (kit.strangers[i]): the shot waits for that death, slows into it and cuts to the card.
//            It moves on at to + 1.5 s if the death has not come.
//   cardFor  'partner' or 'player': the shot slows and cuts to that lead's card 0.3 s before `to`. Keep a 'partner' shot
//            followed by a 'player' shot at the end: after the player's card the film whites out to the title.
//   from     on the first shot only: the chain time the opening starts at (default -0.6). The bolt goes at 0, so
//            from: -6 gives six calm seconds of everyone walking on before anything fails.
//
// The kit: T (chain times: crack, bolt, strip, stripLet, power, brace, rail, railEnd, rib, bearing, partner, you, end),
// d (room data: bolt, button, door, posts, span...), doorX, strangers[0..3] (strip, brace, rail, rib), four, player,
// partner, span01(t, a, b) (0..1 ramp), railFront(t) (x the tearing handrail has reached), crackX() (how far the crack
// has run), strangerX(s) (where a stranger stands when the bolt goes), P(x, y, z).
// From outside: window.__game.level.setShots(makeShots) swaps them live.
export function makeShots(k) {
  const { T, d, doorX, strangers, span01, railFront, crackX, strangerX: wsx, P } = k;
  return [
    { to: T.crack, cam: (t) => ({ pos: P(d.bolt[0] + 0.55, 0.16, d.bolt[2] + 0.5), look: P(d.bolt[0], 0.02, d.bolt[2]), fov: 30 }) },
    { to: T.bolt, cam: (t) => { const x = crackX(); return { pos: P(x + 0.7 - 0.25 * span01(t, T.crack, T.bolt), 0.22, 0.85), look: P(x - 0.1, 0.0, 0.25), fov: 34 }; } },
    { to: T.strip, cam: (t) => ({ pos: P(-4.9 + 0.4 * span01(t, T.bolt, T.strip), 2.55, 1.12), look: P(0.5, 0.8, -0.3), fov: 50 }) },   // high, over the four, as the span drops
    { to: T.power, cam: (t) => ({ pos: P(wsx(strangers[0]) + 3.0 - 0.3 * span01(t, T.bolt, T.power), 1.1, 0.25), look: P(wsx(strangers[0]) - 0.3, 2.0 - 0.5 * span01(t, T.stripLet, T.power + 0.3), -1.1), fov: 52 }), slow: strangers[0] },
    { to: T.brace, cam: (t) => ({ pos: P(5.2, 1.6, 0.9), look: P(doorX, 1.2, -0.2), fov: 44 }) },
    { to: T.rail, cam: (t) => ({ pos: P(wsx(strangers[1]) + 1.9, 1.5, -0.9), look: P(wsx(strangers[1]) - 0.2, 1.4, 0.8), fov: 42 }), slow: strangers[1] },
    { to: T.railEnd + 0.2, cam: (t) => { const f = railFront(t); return { pos: P(f + 1.2, 1.35, -0.75), look: P(f - 1.4, 1.05, 1.1), fov: 48 }; }, slow: strangers[2] },
    { to: T.bearing, cam: (t) => ({ pos: P(3.9, 1.7, 0.9), look: P(2.2, 1.3, -1.0), fov: 44 }), slow: strangers[3] },
    { to: T.partner, cam: (t) => ({ pos: P(-2 + 2 * span01(t, T.bearing, T.partner), 2.6, 18), look: P(0.5, 0.2, 0), fov: 34 }) },
    { to: T.you, cam: () => ({ pos: P(doorX - 1.1, 1.55, 0.9), look: P(doorX - 0.1, 1.3, -0.7), fov: 40 }), cardFor: 'partner' },
    { to: T.end, cam: () => ({ pos: P(doorX - 1.3, 1.6, -0.2), look: P(doorX - 0.1, 1.35, 0.6), fov: 38 }), cardFor: 'player' },
  ];
}
