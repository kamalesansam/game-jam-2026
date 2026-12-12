# 7. Pull requests, branches and what is only on Sam's Mac

## Pull requests (all on kamalesansam/game-jam-2026)

| # | State | Branch | Title |
|---|---|---|---|
| 19 | **merged** 12 Dec 13:41 | `claude/walks-posture-179708257315436` | Walk tools from motion capture, steadier hair, Sam and Tanu standing up straight |
| 18 | **merged** 12 Dec 13:29 | `claude/t4nu-voices` | Voices, speech bubbles, Grace's talk and premonition captions from t4nu |
| 17 | **open, draft** | `claude/kitchen-heavy-jolt` | Kitchen: loose things as real Jolt bodies, and ragdolls (934a709) |
| 16 | closed (replaced by 19) | `claude/walks-from-capture` | |
| 15 | **open, draft** | `claude/project-thread-i29xit` | Skywalk: real sparks, towers outside, baked light fixed, a real pebble, crack and bolt shear on Jolt |
| 14 | open, draft | `claude/project-handoff-docs` | This handoff pack |
| 13 | closed; **Sam said "push" at 13:57**, to be redone | `claude/t4nu-leads-light` | Switch the leads to t4nu's lighter Sam and Sky |
| 12 | **merged** 12 Dec 11:58 | `claude/t4nu-leads` | Leads become t4nu's HAIRLINE Sam and Sky, on our walks |
| 11 | merged 12 Dec 10:31 | `claude/project-thread-i29xit` | Fainter maglock lamp glow at the skywalk door |
| 10 | merged 12 Dec 09:39 | `claude/project-thread-i29xit` | Skywalk film fixes: door glass, shake, hidden dead, leads turn to the noise, lock lamp |
| 9 | **open, draft** | `claude/project-thread-x079bl` | Skywalk opening: 27 FD-style shots, plus the death-card freeze fix (0b9f71f) and t4nu's captions merged in |
| 8 | merged 12 Dec 08:44 | `claude/project-thread-i29xit` | Skywalk collapse on Jolt physics, with a visible cause for every link |
| 7 | merged 12 Dec 05:07 | `claude/project-thread-i29xit` | Begin starts the skywalk opening; the waiting view says how to start |
| 6 | closed | `claude/skywalk-shots-fix-1797037253` | Skywalk opening recut (superseded by PR 9) |
| 5 | merged 12 Dec 00:44 | `claude/project-thread-i29xit` | Skywalk opening: the shot list in its own file, swappable |
| 4 | merged 11 Dec 22:45 | `claude/project-thread-i29xit` | Level 1: the skywalk escape |
| 3 | merged 12 Dec 00:48 | `claude/project-thread-x079bl` | Design: every level, every death, every link (+ premonition engine) |
| 2 | open, draft (stale) | `frontend/skywalk-home` | Build the skywalk home scene and six logo variations in Blender |
| 1 | closed | `claude/project-thread-l5at8a` | Add PROJECT.md: the whole project in one file |

Most early work (before PR 3) was committed straight to `main` from Sam's checkout.

## Remote branches

| Branch | vs main | What |
|---|---|---|
| `main` | | 8ca8163 (12 Dec 13:41 UTC) |
| `claude/project-thread-i29xit` | ahead | Skywalk thread's branch, now pushed as draft PR 15 |
| `claude/walks-from-capture`, `claude/walks-posture-*`, `claude/t4nu-voices` | merged / replaced | PRs 16, 19, 18 |
| `claude/kitchen-heavy-jolt` | ahead | Draft PR 17 (kitchen Jolt objects) |
| `claude/project-thread-x079bl` | 9 ahead | PR 9 |
| `claude/project-thread-l5at8a` | 1 ahead, 125 behind | PR 1 |
| `frontend/skywalk-home` | 1 ahead, 133 behind | PR 2 |
| `claude/skywalk-shots-fix-1797037253` | 2 ahead | PR 6, closed |
| `claude/t4nu-leads`, `claude/t4nu-leads-light` | merged / closed | PRs 12 and 13 |
| `tx4nu-dev` | 1 ahead, 28 behind | t4nu: 178ae83 leads become HAIRLINE Sam and Sky, relaxed hands, arm swing (`src/engine/natural.js`) |
| `tx4nu-avatars` | 3 ahead | t4nu: 178ae83, 5d9ca13 (hair shaded as a mass, the source of PR 12), ffdefc1 (lighter leads, declined) |
| `tx4nu-voice` | **33 ahead, 28 behind** | t4nu's big branch: voices (ElevenLabs, `public/voices/<who>/<line>.mp3`, `tools/voices.mjs`, 63 + 171 + 136 lines; chapter III missing 33), speech bubbles (`talk.js`), captions (`captions.js`, held 1.3 s + 0.05 s per character), chapter cards, failure beats (`failure.js`), hints (`hints.js`), kitchen minigames, coins, flick chains, big-push mini mission, levels 3 to 5 as mysteries (gym3/carpark4/studio5) with own mechanics, "vision" = premonition. **Take voices, captions, conversations; skip mini missions** (Sam). When merging t4nu's characters, keep `natural.js` off for files with `userData.gait` (or keep only its wrist/finger part). |

## Only on Sam's Mac (`/Users/apple/Downloads/Game Jam`)

The work that was only on Sam's Mac at 12:30 UTC was pushed at 12:36 (skywalk to PR 15, walks to PR 16 which became merged PR 19, kitchen Jolt to PR 17). The uncommitted `src/levels/skywalk1-shots.js` in Sam's checkout was identical to PR 9. Threads may leave fresh uncommitted work in the checkout at any time; check `git status` before touching it.

Still only on Sam's Mac (not in git by design):

| What | Where |
|---|---|
| Untracked screenshots and videos (`docs/specs/screenshots/*.mp4|jpg`) | working tree (copies also in the old project's files) |
| `assets-src/` 3.8 GB raw downloads, incl. `reference/Hairline - Blender References/`, `walks/`, `t4nu/`, `mixamo/`, `fab/`, `sketchfab/`, `rocketbox/`, `blender/` scenes, `bake/` | ignored by git |
| `Hairline - Blender References/` and `HAIRLINE - Blender reference library.zip` | top of the folder |
| Worktrees `.claude/worktrees/wf_30d0bcd3-e42-1` and `-2` (locked), `.worktrees/skywalk`, `.worktrees/frontend` | old sessions' worktrees |

Other things on Sam's Mac: Blender with Blender MCP, ACE-Step 1.5 (`~/Downloads/ACE-Step-1.5`), Claude-Code-Game-Studios (`~/Downloads`), 13 engine libraries (`~/Downloads/gamedev-libs`), Unity 6.7 + `~/Downloads/UnityTrial` (unused), Chrome signed in to Fab, Sketchfab and Mixamo.

### Pulling main into Sam's checkout (how the old threads did it)
The Mac's sandboxed shell couldn't reach GitHub, so threads wrote a git bundle into `~/Downloads`, ran `git fetch <bundle>` then `git rebase --autostash origin/main`, then deleted the bundle. If you have a normal terminal on the Mac, just:

```bash
cd "/Users/apple/Downloads/Game Jam"
git fetch origin
git rebase --autostash origin/main
```

Don't `git reset --hard` or `git stash drop` there: other work lives in the working tree.
