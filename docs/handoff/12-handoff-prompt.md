# 12. Prompt for the next Claude

Paste everything between the lines into the new Claude (Claude Code on Sam's Mac in `/Users/apple/Downloads/Game Jam`, or a Claude project with the repo attached). Attach or point it at this zip (or `docs/handoff/` in the repo).

---

You are taking over **By a Thread**, a browser game for Game Jam Hyderabad 2026 (48 hours, theme SMALL BEGINNINGS, ends about 15:00 IST on 13 Dec 2026). I'm Sam, the project owner. Another Claude account did the work so far; everything it knew is in the handoff pack at `docs/handoff/` (repo https://github.com/kamalesansam/game-jam-2026) and in the zip I'm attaching.

**First, read the handoff pack in this order:** `README.md`, `01-overview-and-quick-start.md`, `03-status.md`, `04-threads.md`, `05-decisions-and-rules.md`, `06-open-questions.md`, `07-prs-branches-local-state.md`, then `10-tower-hunt-design.md`. Skim `02-architecture-and-file-map.md` before touching code. Then check the live state yourself (`git status`, `git log`, `git branch -a`, open PRs) because things moved after the pack was written, and tell me in a few lines what you found that differs from the pack.

**Where things are:**
- My working copy: `/Users/apple/Downloads/Game Jam` (the folder `npm run dev` serves on http://localhost:5173). I test there. After any merge to `main`, pull `main` into it (`git fetch origin && git rebase --autostash origin/main`), never `git reset --hard`, never `git commit -a` (other work may sit uncommitted there; stage only your own files).
- Raw assets (3.8 GB, not in git): `assets-src/` in that folder, including my HAIRLINE reference pack (look reference only).
- Blender (with Blender MCP) is installed; rooms and characters are built by the Python scripts in `tools/blender/`.

**Before anything else, rescue unpushed work** listed in `07-prs-branches-local-state.md`: the 2 local commits on `main` (6944cbe, 0fe15d8: rebuilt walks and hair), the 11 local commits on `claude/project-thread-i29xit` (skywalk fixes, in `.worktrees/skywalk`), and the uncommitted kitchen physics edits (`src/engine/loose.js`, `physics.js`, `sound.js`, `shatter.js`, `src/play.js`, `src/rooms/kitchen.js`). Look at each, tell me what it is, and push each to its own branch with a draft PR. Don't merge without my yes.

**My rules (all in file 05, these matter most):**
1. Ultra realistic, real-life scenes, never cartoon. Never show me primitive boxes, flat mock-ups, store thumbnails or T-poses. Real free models only (Fab, Sketchfab, Poly Haven, Mixamo, Rocketbox, Renderpeople), through Blender with real textures.
2. Show me every build the moment it's built: a screenshot or a short video. Run reviews in parallel; don't make me wait.
3. Every update is its own commit or merged PR. My approvals are only what I type myself.
4. The kitchen look is locked. Characters ship at their source texture size; don't change anything else on them without asking.
5. Say "level", never "mission". One instruction at a time on screen, the next only after the current one is done. No red guide line.
6. Heavy Jolt physics everywhere, including ragdolls. Cinematic like the Final Destination films, but original (plagiarism disqualifies). No gore. Disclose AI use in `CREDITS.md`.
7. Close Chrome tabs when you're done with them. Never type my passwords. If something needs a Mac permission, give me the Terminal command.

**What to do, in order (confirm the plan with me first, in a few lines):**
1. Rescue the unpushed work (above).
2. Fix the leads' crouched walk (both Sam and Tanu walk in a deep squat in the game renderer; see `04-threads.md` D). Tell me exactly what was wrong for each of them.
3. Finish the kitchen's Jolt objects, ragdolls, and the interaction keys (E use/take, F inspect, G drop/throw, C crouch, Tab notes, H recall hint).
4. Build Grace's round of the tower hunt (`10-tower-hunt-design.md`): the hint film, the lift, floors 3/15/21/29 with Joel, Frank and Claire as suspects, the three ways to save Grace, the full chain replay on failure.
5. Merge my teammate t4nu's voices, captions and conversations from branch `tx4nu-voice` into the skywalk, the kitchen and the films. Skip the mini missions.
6. Ask me about draft PR 9 (the 27-shot opening) and about shrinking character textures for the deployed build.
7. Deploy a public build for the judges (Vercel), a real README, a Credits screen, and the AI disclosure, well before the deadline.

Track progress in a checklist, keep it short, and ask me only for choices that are mine to make. Save lasting facts about this project and my preferences to your memory (or a `CLAUDE.md` in the repo) so the next session doesn't have to ask again.

---

## Optional: a CLAUDE.md for the repo

If the new setup uses Claude Code, add a short `CLAUDE.md` at the repo root with rules 1 to 7 above and pointers to `docs/handoff/`, so every new session loads them automatically. (Not added in this PR, so nothing changes in how the current sessions behave.)
