# By a Thread: the whole project in one file

Game Jam Hyderabad 2026. Written 11 Dec 2026 at 21:30 IST (16:00 UTC), about 6.5 hours into the 48-hour jam.
Times below are in IST. Where this file and the repository disagree about built work, the repository wins. Where they disagree about a decision of Sam's, this file records what Sam said in the project chat.

Contents

1. Overview
2. The jam and its rules
3. Sam's standing rules
4. Decision history
5. The game as decided (story, missions, controls, failure, helpers)
6. Technology and look
7. What is built
8. In progress right now
9. Waiting on Sam
10. Still to build
11. Risks
12. How to run, test and rebuild
13. Where everything lives

---

## 1. Overview

| | |
|---|---|
| Game | **By a Thread**, a browser game, solo or two-player co-op |
| Jam | Game Jam Hyderabad 2026, 48 hours, started about 15:00 IST on 11 Dec 2026, so it ends about 15:00 IST on 13 Dec 2026 |
| Theme | Small Beginnings: something small sets something bigger in motion, and it must be central to the gameplay |
| Pitch | At 11:11 PM on a glass skywalk between two office towers, Sam and Tanu see the skywalk fail in a premonition and stop four strangers crossing. The danger does not stop: a thread of small causes runs through the tower to each of the four in turn. The seer sees the thread, the partner walks the room, and together they cut it twice in the same second. Last, they cut their own, and take out the pebble that started it all. |
| Platform | Web, runs in a browser, so judges can open it with a link. Tested in Chrome. |
| Repository | Public, https://github.com/kamalesansam/game-jam-2026 (renamed after ideation, which was allowed) |
| Folder on Sam's Mac | `/Users/apple/Downloads/Game Jam` |
| Package name | `by-a-thread`, version 0.1.0 |

## 2. The jam and its rules

From Sam's rules PDF, the parts that shape the game:

- **Theme** must be central to gameplay. Here the theme is the mechanic: a 1 mm bead of water, a 2 mm cotter pin, a coaster 1 mm over an edge, and a pebble under a bolt each start a chain.
- **Rule 9:** games must be suitable for a general public showcase. No excessive gore, no unauthorised use of personal information. The game never shows contact, a fall or a body.
- **Rule 6:** content made with AI must be disclosed. The disclosure lives in `CREDITS.md` and is updated as the game grows.
- **Rules 5 and 6:** every outside resource is credited (`CREDITS.md`).
- **Internet:** any internet need must be declared. Co-op needs internet; solo does not.
- **Scoring:** creativity is 25% of the score. The rules also say a small, well-executed game can beat an ambitious unfinished one.
- **Disqualification:** plagiarism. See risk 1 in section 11.

## 3. Sam's standing rules

These hold for every thread and every build.

**Working**
- Every update is its own commit or a merged pull request.
- Show every build to Sam the moment it is built. Run reviews in parallel; never make Sam wait.
- Test in Chrome (Claude in Chrome). Close Chrome tabs as soon as the work in them is done.
- Mac approval prompts do not reach Sam. Give Sam the Terminal command to run instead.
- Never type passwords.
- Keep the Mac awake (`caffeinate -dims`). Sleep once took every session offline.

**Look**
- Ultra realistic, real-life scenes, never cartoon. Sam: "make it look ultra realistic, not a cartoon, real life scenes".
- Never show Sam hand-built primitive art, flat mock-ups, store thumbnails or T-poses.
- Real models only, free only, from Fab, Sketchfab, Poly Haven, Mixamo and Rocketbox. Sam approved adding free models to their Fab library.
- Every model goes through Blender with real textures, following the 8-step reel workflow: model, base colour, texture, shading, lighting, fog, rain, post.
- Rain must be photoreal.
- Raw Mixamo FBX files stay out of git (`assets-src/` is ignored).

**Game**
- Do not reinvent movement or physics: Rapier's character controller and Mixamo clips.
- The game must be genuinely hard. Sam: "ensure that it's actually hard and not a small kid can just sit in one sitting and win eveyrthing".
- Keep an edge-case list for every mission and test against it.
- Smooth performance with a polygon budget (section 6).

## 4. Decision history

In order, all on 11 Dec 2026.

| When (IST) | Decision |
|---|---|
| Afternoon | Ideas shortlist written: Wobble, Sneeze, Seed stroke, One small lie. Superseded. |
| 16:39 | Sam chose a chain-reaction game in the spirit of disaster-chain thrillers. One-page design "Knock-on" written (`docs/superpowers/specs/2026-12-11-chain-reaction-game-design.md`). Superseded. |
| Evening | Sam replaced Knock-on with Sam's own story PDF, "The Design" (Arjun, Sam and Tanu, a train premonition). Reviewed in `2026-12-11-the-design-story-review.md`. The review flagged how close it sits to the Final Destination films (plagiarism risk). Sam accepted a mercy ending. Superseded. |
| Evening | An alternative story, "Small Hours" (a moth, a one-minute loop), was written. Not chosen. |
| 17:22 to 18:00 | **Final story: "By a Thread"**, a rescue game (`2026-12-11-by-a-thread-story.md`, version 3). |
| Same session | No Arjun. Leads are Sam and Tanu, and they never die. |
| Same session | The four saved people are invented, with western names: Grace, Joel, Frank, Claire. All work in one tower. |
| Same session | Five missions in five places. The opening and the finale share the skywalk landing, so four new rooms plus the landing. |
| Same session | Co-op is two laptops joined by a room code. Internet is fine because it is a deployed web app. Solo is also supported. |
| Same session | Failure, in Sam's words: "roll back to the previous checkpoiint and restart mission or losing them twice hardens the mission for the main player". |
| Same session | Helpers: arrows and "GO HERE" prompts in the opening, the seer's markers show as arrows on the partner's screen, game arrows only after a failed try. Nothing is shown on impact. |
| Same session | The city is unnamed. The opening is at 11:11 PM. |
| 19:53 | Sam approved a free Supabase project "by-a-thread" for room codes and a public deploy to Sam's Vercel: "supabase and vercel approved". Not set up yet. |
| Evening | Engines compared: Unreal ruled out (no web export). Unity 6.7 trialled: its WebGL build of the kitchen was 125 MB, took 19 minutes to build and hung in Chrome. Babylon.js and Unity 6 Web also compared. |
| 20:02 | **Engine locked: three.js with Blender**, a hybrid. Rooms are baked in Cycles; Blender renders are used for backdrops and cinematics. Rapier for physics, Mixamo clips for animation. Sam: "try combining both". |
| 20:02 | The game opens on an **intro video**, a Blender-rendered skywalk premonition, instead of a static vision. Sam: "have an intro video". |
| 20:02 | Tanu's name kept. Sam: "keep it". |
| Evening | Skywalk failure is a **glass crack by a bolt and a pebble**, following Sam's reference image (not the steel-cable option the review suggested). |
| Evening | Look set by Sam's four reference images: a rain-lit penthouse with a glass dome, hoist and red 11:11 clock; a rainy neon gym; a copper kitchen; a cyber-noir skybridge with a red crack. So: rainy night noir, wet reflective floors, blue, red and copper accents. |
| Evening | Logo candidates A (serif with a red thread) and B (condensed, the thread as the bar of the T). Sam asked for more variations. Open. |

## 5. The game as decided

Full source: `docs/superpowers/specs/2026-12-11-by-a-thread-story.md`. Mission 1 detail: `docs/specs/mission-1-kitchen.md`.

### Story in seven lines

1. 11:10:51 PM. Sam and Tanu stand on the landing of a skywalk between two towers over a wet street. Four strangers are about to cross.
2. The premonition: a gust, a crack running from a bolt, and the skywalk goes with the four on it. It cuts out on the snap.
3. It is 11:10:51 PM again. Nine seconds, one small thing to do.
4. You stop them. At 11:11:00 the skywalk shears away, empty.
5. The seer now sees a thread: a line of light from the next small thing that will go wrong to the next person, in the order they would have fallen.
6. You follow it room by room and cut it four times. The fifth time it comes for you.
7. When you are safe the thread leads back to the landing, and you take the pebble out from under the bolt.

### Cast

| Order | Person | Who | Where |
|---|---|---|---|
| 1 | Grace | Runs the ground-floor cafe, closing up | Cafe kitchen |
| 2 | Joel | Night trainer | Gym, 9th floor |
| 3 | Frank | Security guard on his round | Basement car park |
| 4 | Claire | Architect working late | Glass-roofed studio, top floor |
| 5 | Sam and Tanu | The leads, playable, never die | Skywalk landing |

### Missions

| # | Where | Seer | Small beginning | The two cuts |
|---|---|---|---|---|
| 0 | Skywalk landing | Both | A pebble under a bolt | Nine seconds: one player drags the "closed" stand across the entrance, the other calls the lift so its chime turns the four around |
| 1 | Cafe kitchen (Grace) | Sam | A bead of condensation | The steam lever, and the breaker switch by the door |
| 2 | Gym (Joel) | Tanu | The cafe's steel tray knocks a 2 mm cotter pin | The treadmill stop cord, and the ring light's plug |
| 3 | Basement car park (Frank) | Sam | The gym flask lands on a ramp | The wheel chock, and the barrier's manual lock |
| 4 | Glass-roofed studio (Claire) | Tanu | A coaster 1 mm over an edge | The blind cord, and the boiling tap. Claire notices and moves, so the windows are shorter. |
| 5 | Skywalk landing (you) | Each sees the other's | The coaster, blown onto the landing | Each cuts the link their partner describes, plus one link for each person lost |
| 6 | Skywalk landing | Nobody | The pebble | One lifts the bolt cover, the other takes the pebble out |

Between missions: the thread leaves through a wall or ceiling, both walk to the lift and press E, a three-second lift shot, the doors open on the next floor and the seer role swaps.

### How one mission plays

| Phase | Length | Seer | Partner |
|---|---|---|---|
| Card and premonition | 5 s (2.4 s premonition) | Watches it | Walks in, opens the map |
| Read | 40 s | Holds thread sight, finds the two knots, drops markers | Goes where sent |
| Live chain | 6 to 10 s | Stands at one knot, presses E in its window | Stands at the other knot, presses E in its window |
| Result | Instant | Saved, or a freeze before contact and cut to black | Same |

Rules: two knots, at opposite ends of the room, both cut within 1.0 s of each other, each in a window of about 0.7 s, standing within 0.9 m and facing it. An early press burns that knot. While holding thread sight the seer cannot touch anything. Chains are scripted and identical on every attempt and on both laptops.

### Failure

- The chain freezes with clear air between the object and the person, then black. No contact, no fall, no body.
- First miss: both press R, back to the start of the Read phase.
- Second miss: the person is lost ("The thread reached Joel.") and the finale gets one more link to cover.
- The finale has unlimited rewinds, so the game can always be finished.

### Solo and co-op

- **Solo:** pick Sam or Tanu. You see every premonition. The other lead is a companion: mark a knot with Q and they walk there and cut 0.2 s after you. No internet.
- **Co-op:** one laptop hosts and gets a four-letter room code, the other types it. The laptops share only the mission start time, positions a few times a second, and each E press with its time. If one drops: "WAITING FOR PARTNER", then after ten seconds "Continue solo".

### Controls

| Action | Key |
|---|---|
| Walk | W A S D |
| Look | Mouse |
| Touch or cut | E, or left click |
| Thread sight (seer) or map (partner) | Hold Shift, or Tab to toggle |
| Drop a marker | Q |
| Retry vote | R, both players |
| Pause | Esc or P |
| Skip the card on a retry | Space or Enter |

### On-screen helpers

Go-here arrows and "GO HERE, QUICK" in the opening; key prompts at usable objects; a large room clock that turns red in the last five seconds; the seer's marker as an arrow with distance and a "STAND HERE" ring on the partner's screen; one-time tips in mission 1; a glow on a knot only when you already stand beside it; game arrows to both knots only after one failed try. Helpers fade: the opening is fully guided, mission 1 has tips, from mission 2 the only guide is the seer.

## 6. Technology and look

| Part | Choice |
|---|---|
| Rendering | three.js 0.171, ACES tone mapping, bloom and grade post pass (`src/engine/post.js`) |
| Physics and movement | Rapier (`@dimforge/rapier3d-compat` 0.21), character controller, fixed 1/60 s steps so a chain takes the same time on every machine |
| Camera | Third person, over the shoulder (`src/engine/follow.js`), clamped and kept inside walls |
| Rooms | Built from code in Blender (`tools/blender/*.py`), lit and baked in Cycles, exported as GLB, loaded in the game with live people, rain and wet floor on top |
| Backdrops | Cut from real night-street HDRI panoramas (`tools/backdrop.py`) |
| Rain | Made in Blender (`tools/blender/rain.py`): beads on glass, running drops, motion-blurred falling streaks, splashes, mist |
| Characters | Real rigged people (Rocketbox, Sketchfab scans, Renderpeople, Fab), clips from Rocketbox and Mixamo, exported through Blender |
| Models | 67 optimised models in `public/models/` (51 in the first pipeline commit, more added since), simplified and compressed with glTF Transform (`tools/build-models.mjs`) |
| Dev and build | Vite 6, dev server on port 5173 |
| Co-op (planned) | Supabase room codes, Vercel hosting |
| Music (planned) | ACE-Step 1.5, run locally |

**Budget per room** (the project's own, it replaces the web-page budget in Sam's global design rules): 350,000 triangles and 300 draw calls in one view, 60 fps at 1280 x 720 on a 2020 laptop with integrated graphics; room download under 6 MB, all models under 16 MB, characters under 3 MB each, JS under 1.2 MB before compression. Below 40 fps for 3 s, mirror puddles and shadows switch off.

**Small screens:** the game needs a keyboard and mouse. Under 900 px wide it shows "By a Thread needs a keyboard and a mouse. Open it on a laptop." Menus still lay out at 390 px.

**Tools installed on the Mac:** Awesome GameDev Agent Skills plugin; Claude-Code-Game-Studios in `~/Downloads`; Blender with Blender MCP; ACE-Step 1.5 music generator in `~/Downloads/ACE-Step-1.5` (runs at 127.0.0.1:7860 with `uv run acestep`); Unity Hub, Unity 6.7 LTS, the WebGL module and MCP for Unity (test project `~/Downloads/UnityTrial`, now unused); 13 libraries in `~/Downloads/gamedev-libs`. Chrome is signed in to Fab, Sketchfab and Mixamo.

## 7. What is built

Everything here is committed on `main` and pushed, unless marked otherwise.

### Design documents

| File | What |
|---|---|
| `docs/superpowers/specs/2026-12-11-by-a-thread-story.md` | The final story, missions, co-op, helpers, failure rules, risks. Its header still says "Nothing is built yet"; that line is out of date. |
| `docs/specs/mission-1-kitchen.md` | Mission 1 spec: every string, the chain timeline, difficulty table, budget, 41 edge cases, acceptance criteria |
| `docs/specs/mission-1-kitchen.review.md` | Round 1 edge-case results |
| `docs/superpowers/specs/2026-12-11-chain-reaction-game-design.md` | Knock-on, superseded |
| `docs/superpowers/specs/2026-12-11-the-design-story-review.md` | Review of "The Design", superseded; its rule 9 and controls notes still apply |
| `CREDITS.md` | Every outside model, texture, HDRI, library and character with licence, plus the AI disclosure table |

### Kitchen (mission 1 room)

- Built in Blender from code with real models, baked, and loaded in the live game (commits 5b4bb7c, e4dd635, 15c52a0, fd96425).
- Hand-built fittings replaced by real models and real shapes (fd96425).
- A real Poly Haven night street (hansaplatz) outside the window (504d64b).
- Photoreal rain made in Blender: drops on the glass, running drops, falling rain with motion blur, mist, splashes (adc91d0).
- Wet floor and light beams (`src/engine/wetfloor.js`, `src/engine/beams.js`).

### Movement and people

- Walking with Rapier's character controller and a third-person camera (504d64b).
- Stand-in character `public/characters/temp.glb`, Rocketbox Male_Adult_17 (MIT), with idle, walk, jog and reach clips. The reach clip is keyed by hand in `tools/blender/export_character.py` (24b2116).
- Only people are drawn into the live shadow map, for speed (71f874c).

### Mission 1, playable start to finish (d6f4ee8, 19b4644)

- The scripted chain: bead, power strip, then two strands (toaster tray, skillet, steam lever; and the wall circuit, breaker, hood fan), either freeing the peg and the pot rack.
- Thread sight, two knots, the miss and rewind, the solo companion, pause, all result lines.
- Edge-case run: 33 checks, 0 failed (`tests/mission1-edge-cases.js`, results in `docs/specs/mission-1-kitchen.review.md`).
- Changes found while building: a cut holds the lead for 0.6 s so one person cannot run between the knots; a cut holds for 1.0 s, then the knot ties again; Grace stands south of the island under the rack, the steam lever is north of the coffee machine, the breaker by the door; result lines in sentence case.

### Gym (mission 2 room)

- Built in Blender and baked for the game (c6997c1). Loads in game. Screenshots `docs/specs/screenshots/gym-live-*.jpg`.

### Avatars and NPC looks

- Round 1, Rocketbox options for Sam and Tanu in the rainy-night look (13667dd).
- Round 2: Eric, a 3D scan (CC BY), and Riya from Fab (2c7e1a2). Alina (CC BY) added as Tanu option 6 (587769c).
- Sam options 1 to 5 (5 is Eric). Tanu options 1 to 6 (5 is Riya, 6 is Alina).
- NPC options rendered for Frank, Joel, Grace and Claire, sources credited (94da5ff). Frank: Security Guard by Q.SARDOR. Grace, Joel, Claire: Renderpeople scans.
- Sheets: `docs/specs/screenshots/avatars-*.jpg`, `npc-options-01.jpg`.

### Asset pipeline

- `tools/fetch_polyhaven.py` downloads Poly Haven assets; `tools/build-models.mjs` shrinks models into `public/models/`; `tools/inspect-models.mjs` reports their size; `tools/backdrop.py` cuts window views from panoramas; `tools/blender/lib.py`, `parts.py` and the per-room scripts build rooms; `characters*.py`, `charlook.py` and `export_character.py` handle people.
- Raw downloads live in `assets-src/` (ignored by git): ambientcg, fab, polyhaven, rocketbox, sketchfab, blender, bake.

## 8. In progress right now

These are being worked on in other threads at the time of writing. Uncommitted files in the folder belong to them; do not commit them from here.

| Work | State |
|---|---|
| Glass-roofed studio (mission 4 room) | Rendered in Blender (`docs/specs/screenshots/studio-blender_*.jpg`), being baked. `tools/blender/studio.py` and `public/rooms/studio/` are not committed yet; `tools/build-models.mjs` has uncommitted changes. |
| Gym look | Darker in the game than in the Blender render. Needs rain, wet floor and light beams per room. |
| Rain, wet floor and beams per room | Next after the gym: make them work for the gym and the studio, not only the kitchen. |
| Basement car park (mission 3 room) | Starting next. There is no reference image for it yet. |
| Skywalk landing and home screen | Being rebuilt: the temporary scenes were lost when the Mac slept. |
| Intro video with the home-screen thread | Being rebuilt for the same reason. |
| Front end and menus | A worktree `.worktrees/frontend` on branch `frontend/menus` exists. It has no commits beyond `main` yet. |

## 9. Waiting on Sam

1. **Avatar numbers:** which option for Sam (1 to 5) and which for Tanu (1 to 6). The NPC picks follow after.
2. **Logo:** pick one after the new variations of A (serif, red thread) and B (condensed, thread as the T bar).
3. **Close the leftover Chrome tabs** from before the restart. Sessions cannot reach tabs opened before it.
4. **Keep the Mac awake** during the jam:

```bash
caffeinate -dims
```

5. **Two open story questions** from section 12 of the story doc. The glass crack is settled by Sam's reference image. Still open: keep the intro's image of the four falling (silhouettes, cut to white on the snap), or let the seer see only the thread on the landing. Until Sam says otherwise, the intro follows the story doc: silhouettes only, cut to white, no fall shown.
6. **Mission 3 look:** a reference image for the basement car park, if Sam has one. Without one it follows the rainy-night noir look of the others.
7. **Consent for real names:** Sam and Tanu are real people's names. Rule 9 bans unauthorised use of personal information, so both need to agree to appear.

## 10. Still to build

In the order that keeps a finished game possible if time runs short (story doc section 7: build solo and mission 1 first, then the room code, then rooms in mission order; the story can end after any save by sending the thread to the landing).

**Gameplay**
- Missions 2 to 5: chains, knots, timelines, spec and edge-case list for each, like mission 1.
- Mission 0, the nine-second opening on the landing.
- The lift between floors (three-second shot, E to call, seer swap).
- The finale on the skywalk landing (two chains, one link per lost person, unlimited rewinds) and the pebble ending.
- Grace's wiping action; NPC routines for Joel, Frank and Claire (Claire reacts and moves).
- Real Sam and Tanu models once Sam picks, replacing `temp.glb`; NPC models.
- Avatar selection screen.

**Rooms**
- Car park, studio bake, skywalk landing in the game.
- Rain, wet floor and beams per room; gym brightness matched to its render.

**Front end**
- Intro video (Blender-rendered premonition).
- Home screen and menus: Continue, New game, Play together, Missions, Settings, How to play, Credits.
- Logo, cursor and effects.
- Pause menu: Paused, Resume, Restart mission, Leave.

**Sound**
- Sound effects for every link and cut, rain, room tone.
- Music made with ACE-Step.

**Online and deploy**
- Supabase project "by-a-thread" and room-code co-op (host, join, sync start time, positions and presses, disconnect handling).
- Vercel deploy of the public site.
- Offline solo fallback, so the game works with no internet at the venue.

**Quality**
- Performance pass: mission 1 runs about 41 fps with a character because of shadow cost; target 60.
- Full edge-case list for every mission. For mission 1 still untested: Q markers by hand (8, 9), doorway start (17), a model between camera and lead (23), resize mid-mission (39), WebGL context lost (40), a model failing to load (41), and the two-player cases (36 to 38).
- An independent review of mission 1 (so far only the builder's own run). Known gaps: no sound, no wipe action, a pale floor mat, a loose thread path.

**Submission**
- Credits and licences complete in `CREDITS.md` (music, voices and writing once they exist).
- AI-use disclosure (rule 6) and internet disclosure (co-op needs internet, solo does not).
- Decide whether character GLBs go in the public repository or only in the deploy (licence terms, especially the Fab Standard License for Riya).
- A real README: how to play, controls, credits link.
- Jury presentation: name the inspiration first, then show what is different (section 11).

## 11. Risks

1. **Closeness to the Final Destination films** (plagiarism is a disqualifier, creativity is 25%). A vision of a public disaster, people stopped from crossing, the danger coming for them in order. What makes it its own work: nobody dies if you play well and nobody is shown dying if you do not; there is no figure of Death and no rules explained by a stranger, your own cut starts the next chain; the sight shows causes, not deaths; you end it by undoing the first small thing; and the team names the inspiration first in the presentation. The 2025 film also opens on a glass floor failing high up, which the glass crack echoes.
2. **Rule 9.** The opening is the only place anyone is in danger on screen, and only as silhouettes, cut to white. Every failure freezes before contact.
3. **Scope.** Five missions, two walking leads, a companion, online co-op and an intro video in 48 hours is the largest version so far. Mitigation: finish solo and mission 1 first, build in mission order, and let the story end after any save.
4. **Venue wifi.** Co-op needs internet. Solo must work offline, and the room code must be tested on the venue network early.
5. **Performance.** 41 fps in mission 1 with one character, before Joel, Frank or Claire. The shadow pass is the cost.
6. **The Mac sleeping or restarting.** It already took every session offline once and lost the landing and intro scenes. Keep `caffeinate` running and commit often.
7. **Licences.** Fab Standard License models in a public repository; CC BY models need credit in the game's Credits screen as well as `CREDITS.md`.

## 12. How to run, test and rebuild

Install and run, from the project folder:

```bash
cd "/Users/apple/Downloads/Game Jam"
```

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173 in Chrome.

Page options: `?debug` draws the collision shapes, `?stats` shows the triangle and draw-call counter, `?view=` picks a camera view.

Production build and preview:

```bash
npm run build
```

```bash
npm run preview
```

Mission 1 edge-case test: open the game, then paste this into the Chrome console.

```js
eval(await (await fetch('/tests/mission1-edge-cases.js')).text())
```

Rebuild a room or the rain in Blender (headless), for example:

```bash
Blender --background --factory-startup --python tools/blender/rain.py
```

Shrink models after adding new ones to `assets-src/`:

```bash
node tools/build-models.mjs
```

Music generator:

```bash
cd ~/Downloads/ACE-Step-1.5 && uv run acestep
```

It serves at http://127.0.0.1:7860.

## 13. Where everything lives

```
Game Jam/
  PROJECT.md          this file
  README.md           one-line README, to be written properly
  CREDITS.md          credits, licences, AI disclosure
  index.html          the game page
  src/
    main.js           loads the kitchen, post pass, budget counter, views
    play.js           walking a room as a lead, fixed 1/60 s steps
    engine/           actor, assets, beams, follow camera, input, people, physics, post, rain, room, wet floor
    missions/         kitchen1.js (mission 1), hud.js
    rooms/            kitchen.js
  public/
    models/           67 optimised models (GLB) in git
    rooms/            kitchen, gym, studio (baked shells, backdrops, env maps, rain textures)
    characters/       temp.glb stand-in, characters.json
    hdri/             night HDRIs
    textures/         tile and marble textures
  tools/              asset pipeline and Blender scripts
  tests/              mission1-edge-cases.js
  docs/
    superpowers/specs story, design and review documents
    specs/            mission specs, review logs, screenshots
    assets/           picks-kitchen.jpg
  assets-src/         raw downloads, not in git
```
