# 7. Pull requests, branches and what is only on Sam's Mac

## Pull requests (all on kamalesansam/game-jam-2026)

| # | State | Branch | Title |
|---|---|---|---|
| 13 | closed (Sam declined) | `claude/t4nu-leads-light` | Switch the leads to t4nu's lighter Sam and Sky |
| 12 | **merged** 12 Dec 11:58 | `claude/t4nu-leads` | Leads become t4nu's HAIRLINE Sam and Sky, on our walks |
| 11 | merged 12 Dec 10:31 | `claude/project-thread-i29xit` | Fainter maglock lamp glow at the skywalk door |
| 10 | merged 12 Dec 09:39 | `claude/project-thread-i29xit` | Skywalk film fixes: door glass, shake, hidden dead, leads turn to the noise, lock lamp |
| 9 | **open, draft** | `claude/project-thread-x079bl` | Skywalk opening: cut like a Final Destination premonition, 27 shots on the physics build (6 commits ahead of main, 6 behind) |
| 8 | merged 12 Dec 08:44 | `claude/project-thread-i29xit` | Skywalk collapse on Jolt physics, with a visible cause for every link |
| 7 | merged 12 Dec 05:07 | `claude/project-thread-i29xit` | Begin starts the skywalk opening; the waiting view says how to start |
| 6 | closed | `claude/skywalk-shots-fix-1797037253` | Skywalk opening recut (superseded by PR 9) |
| 5 | merged 12 Dec 00:44 | `claude/project-thread-i29xit` | Skywalk opening: the shot list in its own file, swappable |
| 4 | merged 11 Dec 22:45 | `claude/project-thread-i29xit` | Level 1: the skywalk escape |
| 3 | merged 12 Dec 00:48 | `claude/project-thread-x079bl` | Design: every level, every death, every link (+ premonition engine) |
| 2 | open, draft (stale) | `frontend/skywalk-home` | Build the skywalk home scene and six logo variations in Blender |
| 1 | open, draft (stale) | `claude/project-thread-l5at8a` | Add PROJECT.md: the whole project in one file |
| this | draft | `claude/project-handoff-docs` | This handoff pack under `docs/handoff/` |

Most early work (before PR 3) was committed straight to `main` from Sam's checkout.

## Remote branches

| Branch | vs main | What |
|---|---|---|
| `main` | | 8901339, 153 commits |
| `claude/project-thread-i29xit` | 0 ahead on GitHub | Skywalk thread's branch. **11 more commits exist only on Sam's Mac** (see below) |
| `claude/project-thread-x079bl` | 6 ahead | PR 9 |
| `claude/project-thread-l5at8a` | 1 ahead, 125 behind | PR 1 |
| `frontend/skywalk-home` | 1 ahead, 133 behind | PR 2 |
| `claude/skywalk-shots-fix-1797037253` | 2 ahead | PR 6, closed |
| `claude/t4nu-leads`, `claude/t4nu-leads-light` | merged / closed | PRs 12 and 13 |
| `tx4nu-dev` | 1 ahead, 28 behind | t4nu: 178ae83 leads become HAIRLINE Sam and Sky, relaxed hands, arm swing (`src/engine/natural.js`) |
| `tx4nu-avatars` | 3 ahead | t4nu: 178ae83, 5d9ca13 (hair shaded as a mass, the source of PR 12), ffdefc1 (lighter leads, declined) |
| `tx4nu-voice` | **33 ahead, 28 behind** | t4nu's big branch: voices (ElevenLabs, `public/voices/<who>/<line>.mp3`, `tools/voices.mjs`, 63 + 171 + 136 lines; chapter III missing 33), speech bubbles (`talk.js`), captions (`captions.js`, held 1.3 s + 0.05 s per character), chapter cards, failure beats (`failure.js`), hints (`hints.js`), kitchen minigames, coins, flick chains, big-push mini mission, levels 3 to 5 as mysteries (gym3/carpark4/studio5) with own mechanics, "vision" = premonition. **Take voices, captions, conversations; skip mini missions** (Sam). When merging t4nu's characters, keep `natural.js` off for files with `userData.gait` (or keep only its wrist/finger part). |

## Only on Sam's Mac (`/Users/apple/Downloads/Game Jam`), checked 12:30 UTC

**Push or hand these over before anything else, or they are lost to a new account.**

| What | Where | Owner |
|---|---|---|
| 2 unpushed commits on `main`: 6944cbe "Rebuild people's walks from motion capture, with shoes on the floor, level bags and round elbows and knees"; 0fe15d8 "Let hair hang at a steady pace and stay on the scalp at a jog" | `main` (ahead of origin by 2) | Avatar thread (waiting on a final check before pushing) |
| 11 unpushed commits on `claude/project-thread-i29xit` (re-bakes, black-bake guard, handrail, bolt head, warm-up and portraits, red lock lamp, Jolt pebble, crack as glass, bolt shear and spall, merges) | worktree `.worktrees/skywalk` | Skywalk thread |
| Uncommitted edits: `src/engine/loose.js`, `physics.js`, `sound.js`, `src/levels/skywalk1-shots.js`, `src/play.js`, `src/rooms/kitchen.js`; new `src/engine/shatter.js` | working tree | Build thread (kitchen Jolt objects); `skywalk1-shots.js` is the design/skywalk thread's |
| Untracked screenshots and videos (`docs/specs/screenshots/*.mp4|jpg`: walks, bags, skywalk, feet, kitchen film camera) | working tree | Various; copies are also in the old project's files |
| `assets-src/` 3.8 GB raw downloads, incl. `reference/Hairline - Blender References/`, `walks/`, `t4nu/`, `mixamo/`, `fab/`, `sketchfab/`, `rocketbox/`, `blender/` scenes, `bake/` | ignored by git | All |
| `Hairline - Blender References/` (unpacked reference pack, also at `assets-src/reference/`) and the zip `HAIRLINE - Blender reference library.zip` | top of the folder | Sam |
| Worktrees `.claude/worktrees/wf_30d0bcd3-e42-1` and `-2` (locked, at 860acaa) | | Old review agents; safe to leave |
| Local branch `frontend/menus` (at e4dd635, old) | | Home thread, superseded |

Other things on Sam's Mac: Blender with Blender MCP, ACE-Step 1.5 (`~/Downloads/ACE-Step-1.5`), Claude-Code-Game-Studios (`~/Downloads`), 13 engine libraries (`~/Downloads/gamedev-libs`), Unity 6.7 + `~/Downloads/UnityTrial` (unused), Chrome signed in to Fab, Sketchfab and Mixamo.

### Pulling main into Sam's checkout (how the old threads did it)
The Mac's sandboxed shell couldn't reach GitHub, so threads wrote a git bundle into `~/Downloads`, ran `git fetch <bundle>` then `git rebase --autostash origin/main`, then deleted the bundle. If you have a normal terminal on the Mac, just:

```bash
cd "/Users/apple/Downloads/Game Jam"
git fetch origin
git rebase --autostash origin/main
```

Don't `git reset --hard` or `git stash drop` there: other work lives in the working tree.
