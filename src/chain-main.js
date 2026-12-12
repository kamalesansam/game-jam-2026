// The chain-reaction worlds behind the doors of Loom Street: chain.html?w=domino|flood|fuse|snowball (&from=city).
// Each is one puzzle on the theme: one small action sets something big in motion. See src/chain/kit.js.
import { runWorld } from './chain/kit.js';

const WORLDS = {
  domino: () => import('./chain/domino.js'),
  flood: () => import('./chain/flood.js'),
  fuse: () => import('./chain/fuse.js'),
  snowball: () => import('./chain/snowball.js'),
};
const id = new URLSearchParams(location.search).get('w') || 'domino';
(WORLDS[id] || WORLDS.domino)().then((m) => runWorld(m.default));
