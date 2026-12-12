# 6. Open questions and known problems

## Waiting on Sam

| # | Question | Context / recommendation |
|---|---|---|
| 1 | Merge **draft PR 9** (27-shot FD-style skywalk opening)? | Design thread's recut. Main still has the 36-shot cut. Check the pebble close shots with the new 1.6 cm pebble first (skywalk thread was doing that). |
| 2 | Shrink character textures to 1024 px? | Comparison shown to Sam 13:44 (download 262 to 79 MB, GPU ~1.4 GB to 0.26 GB, <0.1% visible difference). **Unanswered.** Only with Sam's explicit yes. |
| 2b | Push PR 13's lighter hair | Sam said "push" at 13:57. Do it (rebuild on top of PR 19's upright walks) and show Sam. |
| 2c | Electron desktop app | Proposed, not approved. |
| 2d | Posture fix for the other 11 people | Video coming; goes in on Sam's yes. |
| 2e | Design thread's two questions | Adding to the locked kitchen for Grace's round; what ships first if time runs short. |
| 4 | Approve the full Grace-round spec when the design thread finishes it | Short plan is in file 10. |
| 5 | Deploy | Supabase and Vercel were approved on 11 Dec but never set up. Co-op (room code) is unbuilt; with under 20 h left, recommend solo-only for the jam and say so to Sam. |
| 6 | Names consent | Sam and Tanu are real people's names (Rule 9). Make sure both agreed. |
| 7 | What to say about AI use | Voices are ElevenLabs (t4nu); HAIRLINE NPC sheets were made with OpenAI ImageGen per the pack; code by Claude. `CREDITS.md` must list all of it before submission. |
| 8 | Clean-up of unused downloads | Sam asked on 11 Dec 22:37 to delete unused downloaded assets (list first, keep the rooms for levels 3 to 6). Not confirmed done. Ask before deleting anything in `assets-src/`. |
| 9 | Open PR 2 | PR 2 (skywalk home scene and six logo variations in Blender) is a stale draft. PR 1 is closed. |

## Known problems

- **Tanu's hair doesn't swing** (t4nu's Sky has no hair bones yet).
- **Budget:** both leads together are ~540k triangles, over the 350k-per-view budget; frame rate not re-measured since.
- **First-appearance stutter** 60 to 300 ms when `warmScene` isn't called on a page; the kitchen and (locally) the skywalk now call it; check the premo pages.
- **Death card freeze**: fixed in PR 9 (0b9f71f), not on main until PR 9 merges.
- **Skywalk title/lobby wide view** shows black boxes for the towers (towers only exist in the background picture); fix in progress locally (facades with lit floors).
- **Black bakes**: a GPU out-of-memory during a Blender bake once wrote black maps silently; the skywalk thread added a guard locally. Watch any other room re-bake.
- **Level times disagree**: `src/ui/menu.js` `LEVELS` lists the kitchen at 11:20 PM, gym 11:31, car park 11:42, studio 11:53, landing 12:04 AM; the design doc uses 11:14, 11:16...; the tower plan says Grace dies at 11:14. Pick one set (the tower plan's) when building the hunt.
- **Floors disagree**: the levels doc (draft 6) puts the cafe on the ground floor, gym on 9, car park in the basement, studio on top; the newer tower plan (Sam's answer) is 3 car park, 15 cafe, 21 gym, 29 studio, 24 landing. **The tower plan wins.**
- **Story doc v3** (`2026-12-11-by-a-thread-story.md`) still describes thread sight, knots and two-laptop co-op; much of it is superseded by the levels doc and the tower plan.
- `README.md` is one line. Needs how to play, controls, credits link, internet note.
- No music. No credits screen confirmed.
- Draft PRs 9, 15 and 17 hold the in-flight opening, skywalk and kitchen work; review and merge them with Sam before building on top.
