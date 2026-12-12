# 9. Run, test, rebuild, deploy

## Run

```bash
npm install
npm run dev          # http://localhost:5173 (strict port)
```

Useful URL flags: `?all` (unlock all built levels), `?level=2`, `?noboot` (no loader), `?stats` (frame time, triangles, draw calls), `?debug` (collision shapes), `?view=` (camera views). `skywalk.html?play|live|view|stats`. Previews: `premo.html`, `premo-room.html?room=gym|carpark|studio`, `room.html?room=<room>&view=hero`.

Keys in play (current build): W A S D or arrows to walk, mouse to look, E to use/hold (door button on the skywalk, knots in the kitchen), Q to send the partner, R to rewind/restart, Esc or P to pause, M menu (skywalk), Space/Enter to skip a film, F full screen. Planned (tower hunt): F inspect, G drop/throw, C crouch, Tab notes, H recall hint (F full screen will need another key).

## Test

Open the page, then paste in Chrome's console:

```js
// kitchen (on / or /?level=2): 33 checks
eval(await (await fetch('/tests/mission1-edge-cases.js')).text())
// skywalk (on /skywalk.html): 39 checks
eval(await (await fetch('/tests/level1-skywalk-edge-cases.js')).text())
```

Both drive the fixed-step clock directly, so results don't depend on frame rate. The old threads also ran: a film smoke test, a layout check of every menu at 10 window sizes, frame-by-frame still checks of the films, and independent reviews by a second agent before merging.

## Build and preview

```bash
npm run build        # to dist/
npm run preview      # http://localhost:4173
```

## Rebuild rooms and assets (needs Blender on the Mac)

```bash
Blender --background --factory-startup --python tools/blender/kitchen.py -- --export
Blender --background --factory-startup --python tools/blender/rain.py
node tools/build-models.mjs        # shrink new models from assets-src/ into public/models/
node tools/inspect-models.mjs      # sizes
python3 tools/fetch_polyhaven.py   # download Poly Haven assets
```

Check each script's header for its exact arguments (the skywalk uses `skywalk_export.py`; avatars use `tools/blender/avatar/bl.sh`). Raw sources must be in `assets-src/` (only on Sam's Mac).

## Deploy (not done yet)

Approved by Sam on 11 Dec: a public deploy to Sam's Vercel account (and a Supabase project "by-a-thread" for room codes, which isn't needed unless co-op is built). Vite static build:

```bash
npm run build
npx vercel deploy --prod   # Sam must be signed in to Vercel; Sam runs this or links the repo in the Vercel dashboard
```

Mind the size: characters ~300 MB. Vercel's per-file and total limits may bite; consider Git LFS-free hosting of `public/characters` or the texture shrink (only with Sam's yes).
