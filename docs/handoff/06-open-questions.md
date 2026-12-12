# 6. Open questions and known problems

## Waiting on Sam

| # | Question | Context / recommendation |
|---|---|---|
| 1 | Merge **draft PR 9** (27-shot FD-style skywalk opening)? | Design thread's recut. Main still has the 36-shot cut. Check the pebble close shots with the new 1.6 cm pebble first (skywalk thread was doing that). |
| 2 | Shrink character textures? | Today ~296 MB download, ~1.7 GB GPU. A tested export takes Frank from 27.9 MB to 0.6 MB. Sam's rule is "source size", and Sam kept the full-detail leads, so **only with Sam's explicit yes**. Matters for the deployed judge build. |
| 3 | The leads' crouched walk | Sam asked what is wrong (12:23 UTC). Answer Sam per character with what was wrong, then fix in the game. |
| 4 | Approve the full Grace-round spec when the design thread finishes it | Short plan is in file 10. |
| 5 | Deploy | Supabase and Vercel were approved on 11 Dec but never set up. Co-op (room code) is unbuilt; with ~21 h left, recommend solo-only for the jam and say so to Sam. |
| 6 | Names consent | Sam and Tanu are real people's names (Rule 9). Make sure both agreed. |
| 7 | What to say about AI use | Voices are ElevenLabs (t4nu); HAIRLINE NPC sheets were made with OpenAI ImageGen per the pack; code by Claude. `CREDITS.md` must list all of it before submission. |
| 8 | Clean-up of unused downloads | Sam asked on 11 Dec 22:37 to delete unused downloaded assets (list first, keep the rooms for levels 3 to 6). Not confirmed done. Ask before deleting anything in `assets-src/`. |
| 9 | Open PRs 1 and 2 | PR 1 (old PROJECT.md) and PR 2 (skywalk home scene and six logo variations in Blender) are stale drafts. Close or merge on Sam's word. |

## Known problems

- **Leads walk crouched** in the game renderer (avatar thread was on it).
- **Tanu's hair doesn't swing** (t4nu's Sky has no hair bones yet).
- **Budget:** both leads together are ~540k triangles, over the 350k-per-view budget; frame rate not re-measured since.
- **First-appearance stutter** 60 to 300 ms when `warmScene` isn't called on a page; the kitchen and (locally) the skywalk now call it; check the premo pages.
- **Death card freeze** ~0.08 s when it draws Grace's portrait (prebuild the portrait; skywalk already does locally).
- **Skywalk title/lobby wide view** shows black boxes for the towers (towers only exist in the background picture); fix in progress locally (facades with lit floors).
- **Black bakes**: a GPU out-of-memory during a Blender bake once wrote black maps silently; the skywalk thread added a guard locally. Watch any other room re-bake.
- **Level times disagree**: `src/ui/menu.js` `LEVELS` lists the kitchen at 11:20 PM, gym 11:31, car park 11:42, studio 11:53, landing 12:04 AM; the design doc uses 11:14, 11:16...; the tower plan says Grace dies at 11:14. Pick one set (the tower plan's) when building the hunt.
- **Floors disagree**: the levels doc (draft 6) puts the cafe on the ground floor, gym on 9, car park in the basement, studio on top; the newer tower plan (Sam's answer) is 3 car park, 15 cafe, 21 gym, 29 studio, 24 landing. **The tower plan wins.**
- **Story doc v3** (`2026-12-11-by-a-thread-story.md`) still describes thread sight, knots and two-laptop co-op; much of it is superseded by the levels doc and the tower plan.
- `README.md` is one line. Needs how to play, controls, credits link, internet note.
- No music. No credits screen confirmed.
- The `.worktrees/frontend` and `.worktrees/skywalk` worktrees are marked prunable on Sam's Mac (their folders may be gone); `.worktrees/skywalk` holds the 11 unpushed skywalk commits on branch `claude/project-thread-i29xit` in the main repo's refs, so **push that branch before pruning anything**.
