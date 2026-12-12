# 2. Architecture and file map

State of `main` at 8901339 (12 Dec 2026, 11:58 UTC), plus notes for what landed up to 8ca8163 (13:41 UTC: PRs 18 and 19, home layout lock).

## How it fits together

- **Rooms are made in Blender, not in three.js.** Each room has a Python script in `tools/blender/` that builds it from real downloaded models, lights it, bakes the light in Cycles and exports a GLB plus `room.json` to `public/rooms/<room>/`. `src/engine/room.js` loads that and lifts the bake to sit with live lights. Never hand-build room geometry in three.js (Sam rejected primitive art).
- **Live effects on top of the bake** (`src/rooms/fx.js`): rain on glass (textures rendered in Blender by `tools/blender/rain.py`), a wet-floor mirror, light beams, all driven by the `fx` block in each `room.json`.
- **People** are rigged GLBs in `public/characters/`, listed in `characters.json`. All share the Rocketbox stand-in skeleton and carry their own clips (idle, walk, stroll, jog, reach, sometimes react/phone). `src/engine/actor.js` drives them (speed ramps, turning, lean, staggered step phase), `feet.js` keeps soles on the floor with two-bone IK, `hairsway.js` swings hair bones, `ozz.js` can sample animation through ozz-animation (WASM) with the three.js mixer as fallback.
- **Physics is Jolt** (`jolt-physics`, browser build) in `src/engine/physics.js`: people are Jolt virtual characters (capsules), loose things are rigid bodies (`loose.js`). Level chains (kitchen, skywalk) are Jolt rigid bodies **simulated once at load** for a given set of cuts and then read back as a pure function of the chain clock, so every run is identical, slow motion is just a slower clock, and the chain can run backwards (rewind).
- **Navigation** is Recast (`nav.js`), for the AI partner walking to a marked spot.
- **Films (premonitions) play on the live scene**, not as video files: `src/cinema/cinema.js` plays a list of shots (lens, framing, camera move, slow motion, letterbox, death card) over the real room and real people, so a new avatar or room shows up in the film at once. `lens.js` adds depth of field and motion blur only while a film plays.
- **Post** (`post.js`): ACES tone mapping, bloom, a film grade with a black toe, vignette, grain.
- **Sound** (`sound.js`): synthesised in the browser with Web Audio (no files). The AudioContext starts on the first click. t4nu's ElevenLabs voice files are on the unmerged `tx4nu-voice` branch.
- **Front end** (`src/ui/`): home screen and menus (`menu.js`), live lobby (`lobby3d.js`, the skywalk in real time with the chosen lead idling in it), loading screen (`loader.js`, real progress), silver arrow cursor rendered in Blender, the By a Thread mark (`emblem.js`: four strokes like 11:11 with one red thread), the red death card (`deathcard.js`).
- **Saving** is `localStorage`: `bat.saved` (array of finished level ids), `bat.lead` (`"sam"` or `"tanu"`), `bat.settings`.
- **Pages:** `index.html` (home + kitchen), `skywalk.html` (level 1, its own page until the menu loads levels by name), `premo.html`, `premo-room.html`, `room.html` (previews). Vite builds all of them.
- **Warm-up:** `src/engine/warm.js` `warmScene(renderer, scene, camera)` uploads every texture and shader behind the loading screen; call it after loading and before `setAnimationLoop` on every page, or people stutter 60 to 300 ms when first seen.

## Budget (the project's own)

350,000 triangles and 300 draw calls in one view; 60 fps at 1280 x 720 on a 2020 laptop with integrated graphics. Below 40 fps for 3 s, mirror puddles and shadows switch off. `?stats` shows the counter. The leads alone are 165k (Sam) and 374k (Tanu) triangles because Sam chose full detail, so the budget is already exceeded when both leads are on screen; measure before adding more.

## File map

### Top level

| Path | What |
|---|---|
| `index.html` | Home screen, menus and the kitchen level. Inline first-paint loading screen. `?noboot` skips the loader (layout checks) |
| `skywalk.html` | Level 1 page |
| `premo.html`, `premo-room.html`, `room.html` | Preview pages (Grace's premonition; gym/carpark/studio premonitions; any room) |
| `package.json` | `npm run dev` (port 5173, strict), `build`, `preview` (4173). Deps: three, jolt-physics, recast-navigation, @recast-navigation/three. Dev: vite, @gltf-transform/cli |
| `CREDITS.md` | Every outside asset with licence, and the AI disclosure. Keep it current |
| `README.md` | One line. Needs a real README before submission |

### `src/`

| File | Lines | What |
|---|---|---|
| `main.js` | 179 | Kitchen page boot: loads the room and people, post pass, budget counter, loading progress, plays the level's premonition film if present |
| `play.js` | 84 | Walking a room as the lead chosen on the home screen; brings the other lead as partner; light things on the floor are shoved aside |
| `skywalk-main.js` | 130 | Level 1 boot, keys (Enter begin, Space/Enter skip film, Esc/P pause, R restart, M menu, Enter after win goes to `/?level=2`) |
| `premo-main.js`, `premo-room-main.js`, `roomview.js` | | Preview page boots |
| `style.css` | | In-level words |
| **engine/** | | |
| `actor.js` | 303 | A person: Jolt capsule + rigged model + clips, natural movement |
| `assets.js` | 115 | Load and place models at real size |
| `beams.js` | 41 | Light beams through haze |
| `feet.js` | 226 | Feet stay on the floor (two-bone IK) |
| `follow.js` | 39 | Over-the-shoulder camera that pulls in at walls |
| `hairsway.js` | 137 | Spring chains on hair bones |
| `input.js` | 47 | Keys and mouse (W A S D or arrows) |
| `lens.js` | 478 | Film camera: DOF and motion blur, only during films |
| `loose.js` | 43 | Knock-about rigid bodies (expanded in draft PR 17) |
| `nav.js` | 38 | Recast navmesh paths |
| `ozz.js`, `ozz/ozz_anim.mjs` | | ozz-animation WASM sampling (built by `tools/ozz/build.sh`) |
| `people.js` | 27 | Reads `characters.json` |
| `physics.js` | 178 | Jolt world, characters, bodies |
| `post.js` | 64 | Grade, vignette, grain |
| `rain.js` | 454 | Rain on glass and in the air |
| `room.js` | 179 | Loads a baked room (Blender watts to candela, bake lift) |
| `sound.js` | 93 | Synth sounds |
| `warm.js` | 38 | GPU warm-up behind the loader |
| `wetfloor.js` | 115 | Wet-floor mirror |
| **levels/** (level 1) | | |
| `skywalk1.js` | 735 | Level 1: opening film, live escape, slow motion, cards, restart, win |
| `skywalk1-physics.js` | 317 | The collapse on Jolt: span hinged at east bearing, strip, braces, 7 handrail runs, pebble, grit, glass |
| `skywalk1-shots.js` | 54 | The opening's shot list, swappable (36 shots on main; PR 9 has the 27-shot FD-style cut) |
| `skywalk1-sparks.js` | 48 | Sparks where steel lets go |
| **missions/** (level 2; the folder name predates "level") | | |
| `kitchen1.js` | 418 | Level 2, the cafe kitchen: card, read, live chain, two knots, miss and rewind, companion |
| `kitchen1-physics.js` | 178 | The kitchen chain on Jolt (tray, skillet, peg, 31 kg pot rack, sprung lever and breaker, swinging pans) |
| `hud.js` | 50 | Clock, key line, one-at-a-time tips, labels, card, result |
| **rooms/** | | |
| `kitchen.js` | 70 | Kitchen room setup (look LOCKED) |
| `skywalk.js` | 146 | Skywalk room setup, city sky picture |
| `fx.js` | 162 | Rain, wet floor, beams from room.json |
| **story/** (PR 18, from t4nu) | | |
| `talk.js`, `story.css` | | Speech bubbles and conversations (E near a person, answers 1-3) |
| `captions.js` | | Captions, held 1.3 s + 0.05 s per character |
| `skywalk-talk.js`, `kitchen-talk.js` | | Lines per level; skywalk captions on the chain clock |
| `voice-lines.json`, `voice-key.js` | | Line list; voice files in `public/voices/{sam,tanu,grace}` (ElevenLabs) |
| **cinema/** | | |
| `cinema.js` | 100 | Shot-list player for premonitions |
| `premo-kitchen.js` | 40 | Grace's premonition shots |
| `premo-rooms.js` | 134 | Gym, car park, studio premonitions (poses props; those levels have no chain code yet) |
| **ui/** | | |
| `menu.js` | 646 | Home, menus, levels list (`LEVELS`), leads, settings, pause, intro |
| `menu.css` | 425 | Layout, scales from 1280 x 720, checked at 10 window sizes |
| `lobby3d.js` | 184 | Live lobby |
| `loader.js`, `loader.css` | | Loading screen |
| `cursor.js`, `cursor.css` | | Silver arrow cursor |
| `deathcard.js` | 247 | Red death card (approved by Sam) |
| `emblem.js` | 51 | The mark |

### `public/` (349 MB on Sam's Mac)

| Path | What |
|---|---|
| `characters/` | 13 GLBs + `characters.json`: sam, tanu (t4nu's HAIRLINE models), grace, joel, claire (Renderpeople scans), frank (Rocketbox), 4 skywalk strangers + 2 crowd (Rocketbox), temp (stand-in). Full-size textures: about 296 MB, about 1.7 GB of GPU memory |
| `rooms/kitchen`, `rooms/skywalk` | Live levels |
| `rooms/gym`, `rooms/carpark`, `rooms/studio` | Built and baked, **parked** (no gameplay) |
| `models/` | ~100 optimised GLBs (made by `tools/build-models.mjs`) |
| `home/` | Lobby pictures, tiles, lead pictures; `home/lobby/avatars/` = the lobby's **frozen** Sam and Tanu (locked) |
| `cursor/`, `fonts/` (Barlow etc.), `hdri/`, `textures/`, `props/` | |

### `tools/`

| Path | What |
|---|---|
| `blender/kitchen.py`, `skywalk*.py`, `gym.py`, `carpark.py`, `studio.py` | Build, light, bake, export each room (`lib.py`, `parts.py` shared) |
| `blender/rain.py` | Rain textures |
| `blender/cursor.py` | The cursor |
| `blender/avatar/*.py` | Character pipeline: fitting bodies to the shared skeleton, skins, garments, hair cards, hair sim, poses, portraits, clip checks, exports (`bl.sh` queue wrapper) |
| `blender/characters*.py`, `charlook.py`, `export_character.py` | Earlier character steps (the `reach` clip is keyed by hand here) |
| `avatar/hairline_leads.mjs` | t4nu's build of the HAIRLINE Sam and Sky leads |
| `avatar/*.py` | Normal detail, sharpen, Sam shave |
| `build-models.mjs`, `inspect-models.mjs` | Shrink models into `public/models/`, report sizes |
| `fetch_polyhaven.py` | Download Poly Haven assets |
| `backdrop.py` | Cut window views from HDRI panoramas |
| `glb/set_metal.py` | Fix metallic export (the "glowing characters" fix) |
| `ozz/build.sh`, `ozz_anim.cc` | Build ozz-animation to WASM (needs Emscripten) |

### `tests/`

| File | How |
|---|---|
| `mission1-edge-cases.js` | 33 kitchen checks. In the game page console: `eval(await (await fetch('/tests/mission1-edge-cases.js')).text())` |
| `level1-skywalk-edge-cases.js` | 39 skywalk checks (count reported by the skywalk thread). Same, inside `skywalk.html` |

### `docs/`

| Path | What |
|---|---|
| `superpowers/specs/2026-12-12-levels-deaths-and-chains.md` | **Main design** (draft 6): six levels, every death, chains, premonitions, death card, opening shot list, what we took from the films |
| `superpowers/specs/2026-12-11-by-a-thread-story.md` | Story version 3 (co-op, controls, failure); partly superseded |
| `superpowers/specs/2026-12-11-the-design-story-review.md`, `...chain-reaction-game-design.md` | Superseded early ideas |
| `superpowers/specs/boards/` | Chain boards per room, storyboards, death card mock and stills |
| `specs/mission-1-kitchen.md` (+ `.review.md`) | Kitchen spec: every string, chain timeline, difficulty, 41 edge cases |
| `specs/loading.md`, `specs/lobby-avatar.md` | Loading screen and lobby specs |
| `specs/screenshots/` | Every picture shown to Sam |

### Not in git (on Sam's Mac only)

| Path | What |
|---|---|
| `assets-src/` (3.8 GB) | Raw downloads: ambientcg, fab, polyhaven, rocketbox, sketchfab, mixamo, blender scenes, bakes, avatar-build, walks, t4nu, reference |
| `Hairline - Blender References/` and `assets-src/reference/Hairline - Blender References/` | Sam's reference pack (from `HAIRLINE - Blender reference library.zip`): character sheets (Joe, Sam, Sky), supporting NPCs, Maps/00 Glass Skywalk, Props, Materials, a Blender guide. The **look** source for everything (story in it is NOT used) |
| `.worktrees/skywalk`, `.worktrees/frontend`, `.claude/worktrees/*` | Git worktrees of other sessions |
| `_charcheck.html`, `_walklab.html` | Scratch pages |
| `node_modules/`, `dist/` | |
