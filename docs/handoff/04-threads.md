# 4. The work streams ("threads")

The old Claude project ran one **coordinator** (talks to Sam in the project chat, starts threads, keeps notes) and a **thread** per piece of work. Each thread was a Claude session with its own branch or folder. This is what each one owned, did, was doing at 12:20 to 12:24 UTC on 12 Dec, and would do next.

In a new account you will probably run fewer, bigger sessions. Keep the **ownership split** anyway so two sessions never edit the same files: Sam got confused and annoyed when two threads worked "on the same thing".

## Active threads at handoff

### A. "Build By a Thread game" (the build thread)
- **Owns:** the engine (`src/engine/*`), level 2 the kitchen (`src/missions/kitchen1*.js`, `src/rooms/kitchen.js`, `tools/blender/kitchen.py`), `main.js`, `play.js`, performance, physics shared code, interaction for the tower hunt.
- **Done:** scaffold; asset pipeline and ~100 models; kitchen built in Blender with real models (several rebuilds; final to the HAIRLINE references, look locked); photoreal rain integration; mission 1 (now level 2) playable with 41-case spec and 33 automated checks; Rapier then **Jolt** physics and Recast navigation; kitchen chain on Jolt rigid bodies; shove-able crates/stools/bins; natural movement (`actor.js` gaits, staggered steps, lean), feet IK (`feet.js`); ozz-animation; film camera DOF and motion blur (`lens.js`); `warmScene` warm-up; audio on first click; kitchen chain and textures prepared behind the loader; measured character download/GPU cost; checked the 11 rebuilt walk files for the avatar thread.
- **Doing:** heavy Jolt for every loose kitchen object (19 things, 33 pieces, knock sounds, shattering glass). Pushed as draft **PR 17** (`claude/kitchen-heavy-jolt`): `src/engine/loose.js`, `physics.js`, `sound.js`, `src/play.js`, `src/rooms/kitchen.js`, new `src/engine/shatter.js`. Was fixing bins, extinguisher and east-shelf pots that shift while settling.
- **Next:** shared ragdolls (skywalk will use them); interaction E use/take, F inspect, G drop/throw (hold to throw), C crouch, Tab notes, H recall hint; kitchen's new saves (pull plug, move strip, cup under the drip); videos to Sam.
- **Waiting on Sam:** yes/no to shrinking character textures.

### B. "Build the skywalk escape level" (skywalk thread)
- **Owns:** level 1: `src/levels/skywalk1*.js`, `src/rooms/skywalk.js`, `src/skywalk-main.js`, `tools/blender/skywalk*.py`, `public/rooms/skywalk/`, `tests/level1-skywalk-edge-cases.js`. Worktree `.worktrees/skywalk`, branch `claude/project-thread-i29xit`.
- **Done (merged):** PRs 4, 5, 7, 8, 10, 11: level 1 playable, Jolt collapse, visible cause for every link, sparks, amber light, strangers' own models, door glass fix, film fixes, lock lamp glow.
- **Done (draft PR 15, pushed 12:36 UTC):** see 03-status.md "Level 1". All 39 checks pass with t4nu's new leads.
- **Doing:** hot-streak sparks; real tower facades with lit floors (the title screen's wide view showed black boxes); verifying PR 9's close shots with the smaller pebble.
- **Next:** merge those, re-shoot stills, independent review, open the PR; then ragdolls and interactables once the build thread ships them; a harder escape.

### C. "Design the tower hunt and hints" (design thread)
- **Owns:** game design docs (`docs/superpowers/specs/`), the premonition engine and films (`src/cinema/*`, `src/ui/deathcard.js`, `skywalk1-shots.js` content), storyboards. Branch `claude/project-thread-x079bl`.
- **Done:** levels doc drafts 1 to 6 (every death, every link, chain boards on the rooms); death card (approved); previz storyboards; FD research; premonition engine with shot lists (PR 3 merged); Grace's premonition film; gym/car park/studio premonition previews; the 27-shot FD-style opening recut (**draft PR 9, waiting for Sam**); beat sheet artifact https://claude.ai/artifact/43HegnXdqUXg4exRnuvrBQ (old account only); the **tower hunt short plan** (copied into `10-tower-hunt-design.md`; original Claude Doc https://claude.ai/artifact/M8aYw7odug7oWaEtQ8gw4e, old account only).
- **Sam's answers it built on:** Grace first; floors 3, 15, 21, 29 (24 = skywalk landing); order fixed Grace, Joel, Frank, Claire.
- **Doing:** the full design + build spec for Grace's round (every move in the kitchen and what it does to the chain; minute by minute; hint shot by shot; keys; teaching lines). Not yet in the repo.
- **Next:** independent review of the spec; hand parts to the build thread; prebuild the death card portrait (remove the 0.08 s freeze); make Grace's hint film (fragments only); turn her full chain film into the replay on failure.

### D. "Show avatar options for Sam and Tanu" (avatar thread)
- **Owns:** all characters: `public/characters/*`, `tools/blender/avatar/*`, walks, `assets-src/walks/`.
- **Done:** many rounds of options (Rocketbox, scans, Fab); Tanu on Fab models (several passes, eye film, 56 face shapes, hair cards, swinging hair); Renderpeople Sam/Grace/Joel/Claire, Rocketbox Frank and strangers with props; source-size textures; glow fix; Mixamo walks, soles, creases, slow stroll; rebuilt walks for 11 people and steadier hair (draft PR 16, `claude/walks-from-capture`); renders of the leads walking (`leads-walk-film-render.mp4`, `leads-walk-game-renderer.mp4`).
- **Doing (started 12:24 UTC):** Sam's question "what is wrong with each of their posture??": both leads walk in a deep crouch in the game renderer (knees bent, hips back and low, torso pitched, hands cupped at the hips). Likely a retarget fault between Mixamo and t4nu's Bip01-style rig (rest pose or hip height) or hip translation scale, plus a baked hand pose. Measuring knees/hips/back against the source capture, then fixing.
- **Next:** independent check of the 11 rebuilt files, then replace them in the game and push; render the other people walking/jogging (~90 min); check the game on main loads everyone.

### E. "Merge Tanu's voice, captions and characters" (merge thread)
- **Owns:** bringing in teammate t4nu's work (GitHub `tx4nu`).
- **Done:** read every t4nu commit; **PR 12 merged**: leads are t4nu's full-detail Sam and Sky on our walks; PR 13 (lighter pair) closed because Sam kept full detail; pulled main into Sam's checkout with a git bundle (the Mac's shell has no GitHub access; commits there need `-c user.name/-c user.email`).
- **Doing:** merging voices (ElevenLabs mp3s in `public/voices`, `tools/voices.mjs`, `voice-lines.json`), speech bubbles (`talk.js`), captions (`captions.js`) and conversations into the skywalk, the kitchen and the films; renaming t4nu's "vision" to "premonition" (or "hint" inside levels). **Skip** t4nu's mini missions (sugar-cube flick, minigames, coins, weigh, push) and t4nu's levels 3 to 5.
- **Next:** show Sam the voices and captions running; open the PR.

### F. "Design home screen and avatars" (home thread)
- **Owns:** `src/ui/*`, `index.html` loader, `public/home/`, `public/cursor/`, the live lobby.
- **Done:** logo variations and the mark; menus rebuilt to Sam's reference layout; responsive fixes; cursor; loader; live lobby with avatar; Start/hover bugs; full screen; simpler home (picture only on Continue). Ran as a Remote Control session on Sam's Mac, which went **offline at 12:03 UTC**. Marked done.
- **Doing at handoff (12:36 UTC):** Sam disliked the lobby's bloom; the lobby is switching back to the Blender-rendered background with smaller tiles.
- **Next:** a Credits screen for submission.

## Finished or parked threads

| Thread | Outcome |
|---|---|
| "Install game dev tools from reels" | Installed Awesome GameDev Agent Skills plugin (79 skills), cloned Claude-Code-Game-Studios to `~/Downloads`, Blender MCP, ACE-Step 1.5, 13 libs in `~/Downloads/gamedev-libs`, Unity 6.7 + WebGL + MCP for Unity (test project `~/Downloads/UnityTrial`). Unity WebGL kitchen: 125 MB, 19 min build, hung in Chrome, so Unity was dropped. Resolved. |
| "Write a stronger game story" | Wrote "Small Hours" alternative (not chosen) and the ropeway idea (withdrawn). Sam kept own story, By a Thread. Resolved. |
| "Make the rain photoreal" | Rain made in Blender (`tools/blender/rain.py`, commit adc91d0). Resolved. |
| "Build the gym and car park rooms" | Gym (c6997c1) and car park (dfbb7ba) built and baked. Parked by Sam's one-mission rule. Resolved. |
| "Build the top-floor studio room" | Studio built and baked (e21cfb0). Parked. Resolved. |
| "Write full project status file" | `PROJECT.md` (11 Dec, 16:00 UTC), draft PR 1, still open, now out of date (copy in `reference/`). |
| "Write the project handoff zip" | This pack. |
