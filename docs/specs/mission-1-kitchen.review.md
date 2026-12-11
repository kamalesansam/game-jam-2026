# Mission 1 review log

## Round 1, 11 Dec 2026: builder's own edge-case run (not yet an independent review)

Run in Chrome on Sam's Mac with `tests/mission1-edge-cases.js`, which drives the game's fixed-step clock. 33 checks, 0 failed.

| Case | Result | Evidence |
|---|---|---|
| 1 early press | PASS | "Too soon. The knot slipped." |
| 2 E away from knots | PASS | no cut, no penalty |
| 3 E held | PASS | counts once |
| 4 E twice | PASS | second ignored |
| 5 cuts 1.01 s apart | PASS | miss, "One strand cut". 0.77 s apart saves |
| 6 last frame of window | PASS | pressed at 3.583, cut at 3.600 |
| 7 Shift with E | PASS | no cut |
| 10 R in read | PASS | clock back to 40, tries stay 2 |
| 11 R in live | PASS | ignored |
| 12 R in saved | PASS | ignored |
| 13 keys held across phases | PASS | released, lead stands still |
| 14 island and walls | PASS | stopped 0.30 m off the island edge |
| 15 walking into Grace | PASS | stopped 0.58 m from her |
| 16 two leads meet | PASS | 0.60 m apart, no lock |
| 18 30 s at the walls | PASS | stays inside and on the floor |
| 19 standing under the rack | PASS | freeze with the rack at 2.32 m |
| 20 Grace blocked | PASS | at the mat at 5.35 s |
| 21 camera in a corner | PASS | stays inside the room |
| 22 look clamp | PASS | 0.90 to -1.10 rad |
| 24 focus lost | PASS | pauses |
| 25 paused clock | PASS | does not move |
| 26 frame rate | PASS | 320 fixed steps |
| 27 250 ms frame | PASS | clock moves 50 ms |
| 28 second miss | PASS | lost |
| 29 save on second try | PASS | saved |
| 30 skip card | PASS | Space |
| 31 partner not sent | PASS | one strand |
| 32 partner sent late | PASS | does not arrive |
| 33 partner at a non-knot | PASS | cannot cut |
| 34 partner route | PASS | walks round the island, ends 0.11 m from the spot |
| 35 player early | PASS | partner holds |
| AC5 same chain every run | PASS | identical samples |

Not yet tested: 8 and 9 (Q with the crosshair, by hand), 17, 23 (a model between camera and lead), 39 (resize mid-mission), 40 (context lost message, code is in), 41 (a model failing to load). 36 to 38 wait for the two-player room code.

Changes to the spec found while building:
- A cut holds the lead for 0.6 s, so one person cannot run between the knots.
- A cut holds for 1.0 s. If the other strand is not cut by then, the knot ties again and cannot be re-cut on that attempt.
- Grace stands on the south side of the island, under the rack. The steam lever is on the north side of the coffee machine, the breaker by the door.
- Miss and result lines are in sentence case, per the design rules.

Still to do before PASS: independent review, sound, Grace's wiping action, Lighthouse run, frame rate with three people (about 60, target 60 on weaker laptops).

## Round 2, 12 Dec 2026: builder's run after the rebuild (still not an independent review)

New kitchen from the reference pack, Jolt Physics, Recast Navigation, new characters, no thread line. `tests/mission1-edge-cases.js`: 33 checks, 0 failed. Case 7 now checks the instruction order (send, walk, wait) in place of the removed Shift rule. About 100 frames a second on Sam's Mac (M3 Pro) at 1485 x 812 with seven live lights.

Still to do before PASS: independent review, Lighthouse, a play-through by hand with sound, the two-player cases.
