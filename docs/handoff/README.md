# By a Thread: handoff pack

Written 12 Dec 2026, 12:30 UTC (18:00 IST), **updated 14:05 UTC (19:35 IST)**, about 27 hours into the 48-hour Game Jam Hyderabad 2026.
The jam ends about **15:00 IST on 13 Dec 2026** (09:30 UTC), so roughly 21 hours were left when this was written.

This pack is for a new Claude account (or a new person) taking over the project from the Claude project "Game Jam".
Everything the old project knew is written down here. Nothing in it needs access to the old Claude project.

## Read in this order

| # | File | What it gives you |
|---|---|---|
| 1 | [01-overview-and-quick-start.md](01-overview-and-quick-start.md) | What the game is, the jam, the team, and how to get it running in 5 minutes |
| 2 | [03-status.md](03-status.md) | What is built and working, level by level and feature by feature, and what is not |
| 3 | [04-threads.md](04-threads.md) | Each of the old project's work streams ("threads"): done, in progress, next |
| 4 | [05-decisions-and-rules.md](05-decisions-and-rules.md) | Sam's standing rules and every decision, in order. **Read before changing anything.** |
| 5 | [06-open-questions.md](06-open-questions.md) | What is waiting on Sam, and known problems |
| 6 | [07-prs-branches-local-state.md](07-prs-branches-local-state.md) | Every PR and branch, and what exists only on Sam's Mac |
| 7 | [02-architecture-and-file-map.md](02-architecture-and-file-map.md) | How the code is laid out, file by file |
| 8 | [08-assets-and-licences.md](08-assets-and-licences.md) | Where models come from, licences, AI disclosure |
| 9 | [09-run-test-build.md](09-run-test-build.md) | Commands: run, test, rebuild rooms, deploy |
| 10 | [10-tower-hunt-design.md](10-tower-hunt-design.md) | The newest game design (12 Dec), copied from a Claude Doc that only the old account can open |
| 11 | [11-history.md](11-history.md) | How the project got here, from idea to now |
| 12 | [12-handoff-prompt.md](12-handoff-prompt.md) | **A prompt to paste into the new Claude** to pick up the work |

The zip also has `reference/`: copies of the repo's design docs, the old PROJECT.md (11 Dec, out of date but detailed), and the old project's memory notes.

## Latest changes (12:30 to 14:05 UTC)

- **Merged to main:** PR 18 (t4nu's voices, speech bubbles, Grace's talk, premonition captions: `src/story/`, `public/voices/`), PR 19 (walks from motion capture, steadier hair, **Sam and Tanu now walk upright**; replaced PR 16). Home layout **locked** (658aa8e: one menu column on the left with the start card and a plain list, the lead on the right; live lobby back on, `?still` shows the Blender pictures). Lobby avatars **frozen for the lobby only** (dd186bd, `public/home/lobby/avatars/`); the game's avatars keep improving. Lobby glow cut, lead centred (8e4ef64). Smaller tiles and the Blender render as the lobby background (5bd54c3).
- **Draft PRs now:** 15 (skywalk: real sparks, tower exteriors, fixes), 17 (kitchen Jolt objects **and ragdolls**, 934a709), 9 (27-shot opening **plus the death-card freeze fix**, 0b9f71f, and t4nu's captions merged in), 2 (stale). PR 1 closed.
- **Sam's new answers:** said **"push"** to PR 13's lighter hair for the leads (reverses the earlier decline; not yet pushed at 14:05). Approved **level-at-a-time loading** (in progress). 1024 px textures **still unanswered**. An **Electron desktop app** was proposed, not approved.

## The five things to know first

1. **The game** is a third-person browser game in three.js. Level 1 (the skywalk escape) and level 2 (the cafe kitchen, Grace) are playable. Levels 3 to 6 have rooms built but no gameplay.
2. **The repo** is https://github.com/kamalesansam/game-jam-2026 (public). Sam's working copy is `/Users/apple/Downloads/Game Jam` on Sam's Mac, served by `npm run dev` on http://localhost:5173. Sam tests there, so **after any merge to `main`, pull `main` into that folder**, or Sam won't see the change.
3. **Sam's look rule is absolute:** ultra realistic, real-life scenes, never cartoon, never primitive boxes, never flat mock-ups. Show Sam every build the moment it exists (screenshot or video).
4. **Work in flight at handoff time** (see 04-threads.md): level-at-a-time loading, interaction keys and the kitchen's new saves, skywalk review and falling bags, the posture fix for the other 11 people, the lighter lead hair, draft 3 of the tower-hunt spec for Grace's round.
5. **In-flight code is in draft PRs 15 (skywalk), 17 (kitchen Jolt objects and ragdolls) and 9 (opening recut and death-card fix).** The 3.8 GB `assets-src/` raw downloads and the HAIRLINE reference pack exist only on Sam's Mac. See 07-prs-branches-local-state.md before deleting or resetting anything there.

## What I could not verify

- I read the repo, all PRs and branches, the old project's notes, the latest status of every thread and Sam's Mac's git state. I did **not** run the game myself for this pack. "Works" below means the owning thread reported it working and tested it.
- The in-progress work of each thread is described from their last status update (about 13:55 UTC). Their in-flight code is in draft PRs 9, 15 and 17; anything they change after that and do not push is lost to a new account.
- The "tower hunt" design's build spec (Grace's round in full detail) was still being written; only the short plan exists (file 10).
- Teammate t4nu's branch `tx4nu-voice` was read from its commit list only, not run.

The zip version of this pack (in the old project's files as `handoff/by-a-thread-handoff.zip`) also has a `reference/` folder with copies of the repo's specs, `CREDITS.md`, `characters.json`, the outdated 11 Dec `PROJECT.md` and a few key pictures. In the repo those live at their own paths; the old coordinator's notes are in `docs/handoff/old-project-notes/`.
