# Mission 1: the cafe kitchen

Status: spec written 11 Dec 2026, before the mission code. Story source: `docs/superpowers/specs/2026-12-11-by-a-thread-story.md`.

## Goal

Teach the whole game in one room: read a thread, stand two people at its two knots, and cut both in the same second, so Grace never knows anything happened. It serves the jam theme directly: a one-millimetre bead of water is the entire cause.

## What is on screen, 1280 px wide

At rest (Read phase): a third-person view over the shoulder of your lead, standing just inside the service door. Grace walks her closing-up round. The room is the baked kitchen. Top left: the room clock, counting down to the bead. Bottom left: one line saying what the keys do, which fades after ten seconds. Nothing else.

Holding thread sight (seer only): the room dims by half. A red thread runs from the bead on the glass through every link to the pot rack and down to the mat where Grace will stand. The two knots carry a ring and a two-word label. A pulse runs along the thread once every four seconds to show the order.

Live chain: the clock is gone. The bead falls. Each thing moves the next. A knot you are standing beside shows a ring while it can be cut.

Result: saved, a single line of text over the room for three seconds. Lost a try, the room runs backwards for half a second and the Read phase starts again. Lost Grace, black screen and one line.

## Phone, 390 px

Out of scope by the owner's design, and recorded as an exception below. The game needs a keyboard and a mouse. The title and menu pages (another thread) still lay out at 390 px. In play, a screen narrower than 900 px shows one sentence: "By a Thread needs a keyboard and a mouse. Open it on a laptop."

## Content: every string

Mission card (5 seconds, with the premonition):
- "11:08 PM. The cafe kitchen."
- "Grace is closing up. She has done this round a thousand times."

Key line, Read phase, seer: "W A S D to walk. Hold Shift to see the thread. Q marks a spot for your partner. E cuts a knot when it glows."
Key line, Read phase, partner: "W A S D to walk. Hold Shift for the map. Go where your partner sends you. E cuts a knot when it glows."
Key line, solo: "W A S D to walk. Hold Shift to see the thread. Q sends your partner to a knot. E cuts a knot when it glows."

Knot labels in thread sight: "STEAM LEVER" and "BREAKER SWITCH".
Small beginning label: "CONDENSATION. 1 MM".
End label: "POT RACK. 31 KG".

First-time tips, once each:
- "Hold Shift to see the thread." (seer, after 4 seconds without using it)
- "A thread has two strands. Cut both knots in the same second." (first time sight shows the knots)
- "Stand by a knot. Press E when it glows, not before." (when the chain goes live)

Marker, on the partner's screen: "STAND HERE" with the distance in metres.

Result lines:
- Saved: "Grace never looked up." then "CUT WITH 0.31 S TO SPARE" (the real number).
- Miss, late: "0.4 S LATE. THE THREAD HELD."
- Miss, early: "TOO SOON. THE KNOT SLIPPED."
- Miss, one knot only: "ONE STRAND CUT. THE OTHER HELD."
- Miss, nobody at a knot: "NOBODY WAS AT THE KNOTS."
- Rewind prompt after the first miss: "ONE MORE TRY. PRESS R."
- Lost: "The thread reached Grace."
- After a save, leaving: "The thread has not stopped. Follow it."

Pause: "Paused", "Resume", "Restart mission", "Leave".
Small screen: "By a Thread needs a keyboard and a mouse. Open it on a laptop."

## The chain (motion plan)

Times are seconds after the bead lets go. The chain is scripted, so it is the same on every attempt and on both laptops.

| Time | Link | What moves |
|---|---|---|
| 0.00 | Bead | The bead on the glass lets go and runs down the tilted board. |
| 1.20 | Power strip | It lands in the strip. A spark, and the lights dip. From here the thread has two strands. |
| 1.35 | Toaster (strand one) | The carriage fires and throws the steel tray. |
| 2.30 | Skillet | The tray clips the skillet handle. The skillet slides east on a film of oil. |
| 3.60 | Steam lever, knot | The skillet slams the lever open. A steam jet climbs to the wooden peg. |
| 1.50 | Breaker box (strand two) | The surge reaches the box by the door. It hums and throws small sparks. |
| 3.70 | Breaker switch, knot | The stuck breaker lets go. The hood fan jumps to full and the beam shakes. |
| 4.80 | Peg | Softened by steam or walked loose by the shaking, the peg goes. Either strand is enough. |
| 5.35 | Freeze point | The rack is in the air. The game stops here if nobody cut. Nothing touches anyone. |

Knot windows: the steam lever can be cut from 2.90 to 3.60. The breaker switch can be cut from 3.00 to 3.70. Both must be cut, and the two presses must fall within 1.0 s of each other.

What a cut looks like: at the lever, your lead flips the safety catch, and the skillet thuds into a locked lever. At the breaker, your lead throws the switch, the box goes quiet and the fan never surges. The tray, the skillet and a wisp of steam come to rest. The rack never moves.

Reduced motion: camera shake off, the rewind is a cut, sparks and steam are still shown because they carry meaning.

## Difficulty

| Setting | Value | Why |
|---|---|---|
| Read phase | 40 s | Enough to trace the thread once and walk to both knots, not twice. |
| Knot window | 0.70 s each | About three times a fast reaction. Guessing does not work. |
| Overlap of the two windows | 0.60 s | Both presses have to land in the same beat. |
| Early press | Burns that knot for this attempt | Mashing E always fails. |
| Reach | 0.9 m from the knot, facing it within 60 degrees | You have to be in place, not near. |
| Tries | Two. The second miss loses Grace. | Sam's rule. |
| Solo partner | Cuts 0.20 s after you, only if already standing at a marked knot | Solo still needs both people placed in time. |
| Grace | Walks a 14 s loop and blocks the aisle by the door for 3 s of it | The route to the breaker is not always open. |
| Game arrows | Only after the first miss | The first try is unaided. |

Expected first-try save rate for a new player: under one in three. Tune the window, not the rules, if playtests say otherwise.

## Data and states

Phases: `card` (5 s) → `read` (40 s) → `live` (5.35 s) → `saved` or `miss`. `miss` → `read` once, then `lost`.

| State | Design |
|---|---|
| Loading | The title and "Loading the kitchen" with a count of models. Text first, no spinner. |
| Load error | "The kitchen did not load. Check the connection and press R." The R key reloads. |
| Empty | Not applicable: the room always has content. |
| Paused | Esc or P, or the window losing focus. The chain clock stops. In two-player, both pause. |
| Slow device | Below 40 frames a second for 3 s: mirror puddles and shadows switch off, with no message. |
| Small screen | The one sentence above. |
| Validation | Not applicable: there are no forms. |
| Success | The saved lines above, then control returns after 3 s. |

## Budget

Performance, per room: 350,000 triangles in one view, 300 draw calls, 60 frames a second on a 2020 laptop with integrated graphics at 1280 x 720. Download: room under 6 MB, models under 16 MB in total, characters under 3 MB each, JS under 1.2 MB before compression.

This is the project's own budget and replaces the web-page budget in the global rules (critical JS under 60 KB). A 3D game with a physics library cannot meet that.

## Edge cases, each one tested before the mission is called done

Input
1. E pressed before a knot is live: that knot burns, the miss reads "TOO SOON".
2. E pressed with nobody near a knot: nothing happens, no penalty.
3. E held down: counts once, on the press.
4. E pressed twice inside a window: the first counts, the second is ignored.
5. Both knots cut 1.01 s apart: a miss, "ONE STRAND CUT". 0.99 s apart: saved.
6. A knot cut in the last frame of its window: counts.
7. Shift held while pressing E as seer: no cut. Sight and hands never work together.
8. Q with nothing under the crosshair: no marker, a soft click.
9. Q on a second spot: the marker moves. There is only ever one.
10. R during the Read phase: restarts the Read phase clock at 40 s. It does not use a try.
11. R during the live chain: ignored.
12. R during the saved freeze: ignored.
13. Keys held when the phase changes (walking into the card): released cleanly, the lead does not keep walking.

Movement
14. Walking into the island, tables, ranges, shelving and walls: the lead slides along them and never passes through.
15. Walking into Grace: both stop. She says nothing and resumes when the way is clear.
16. Two leads walking into each other: they slide past, never lock.
17. Standing in the doorway when the door shuts for the card: not possible, the lead starts 1 m inside.
18. Running at the edge of the room for 30 s: never leaves the floor, never falls.
19. Standing exactly where the rack would land during the live chain: allowed. The freeze still happens before contact.
20. Standing in Grace's path for the whole Read phase: she waits, the chain clock does not wait, and she is still in the zone at 5.35 s.

Camera
21. Backing into a wall: the camera moves in, never through the wall.
22. Looking straight up or down: clamped to 80 degrees.
23. A model between camera and lead: the camera moves in front of it.
24. Mouse leaves the window or pointer lock is lost: the game pauses.

Phases and clock
25. Tab hidden for 10 s during the live chain: paused, resumes from the same instant.
26. Frame rate drops to 10: the chain still takes 5.35 s of clock time and the windows are the same length.
27. A frame longer than 250 ms: the clock advances by at most 50 ms, so no window is skipped.
28. Second miss: goes to "lost", not back to Read.
29. Save on the second try: counts as saved, with no penalty later.
30. Skipping the card on a retry: Space or Enter, and the premonition does not replay.

Partner, solo
31. No marker placed: the partner stays at the door. Cutting one knot alone is a miss.
32. Marker placed with 2 s left: the partner does not arrive. A miss, "ONE STRAND CUT".
33. Marker placed on something that is not a knot: the partner goes there and cannot cut.
34. Partner's path blocked by Grace: the partner waits, then walks round.
35. Player cuts early and burns the knot: the partner does not cut either.

Two players (tested when the room code exists)
36. One player disconnects in the live chain: pause for both, then the offer to continue solo.
37. Both press R at different times: the rewind starts when the second one presses.
38. Clocks differ by 200 ms: each press is judged on the laptop that made it, against the shared start time.

Rendering
39. Window resized mid-mission: the view and the text re-fit with no stretch.
40. WebGL context lost: "The picture was lost. Press R to reload."
41. A model fails to load: the mission still starts, and the missing model is logged, unless it is a chain link, which is a load error.

## Acceptance criteria

1. A new player with no help text beyond the strings above can say what the two knots are after one Read phase.
2. Cutting both knots inside their windows and within 1.0 s saves Grace on every one of ten tries.
3. Every miss shows the right one of the four miss lines.
4. No frame, in any outcome, shows the rack touching a person.
5. The chain timeline is identical across ten runs, measured to the frame at 60 frames a second.
6. All 41 edge cases above pass, each recorded with its result in `docs/specs/mission-1-kitchen.review.md`.
7. The room holds 60 frames a second at 1280 x 720 within the triangle and draw call budget.
8. No string contains a dash used as punctuation, an emoji or a placeholder.

## Out of scope

Missions 2 to 5, the lift ride, the room code, the title screen, the intro video, music.

## Decisions taken

- **Two strands that fork at the power strip.** The story doc said "two links cut within one second, at opposite ends of the room". For both to be live in the same second they must be on parallel strands, so the surge now travels two ways: through the toaster to the steam lever, and through the wall circuit to the breaker by the door. The two knots are the steam lever and the breaker switch. The power strip stays as the link where the thread splits, and it cannot be cut.
- **Nothing can be touched before its knot is live.** Otherwise the player simply moves the glass during the Read phase.
- **Third-person camera**, because Sam wants to see the leads.
- **Grace does not react to the leads** beyond stopping when blocked. A reacting target is mission 4's new idea.

## Owner decisions and exceptions

- 11 Dec 2026, Sam: "ensure that it's actually hard and not a small kid can just sit in one sitting and win eveyrthing, and set a list of all the edge cases and test it against them, and make sure everythign runs really smooth, and also have a proper poly buget". Covered by the Difficulty, Edge cases and Budget sections.
- 11 Dec 2026, Sam: "roll back to the previous checkpoiint and restart mission or losing them twice hardens the mission for the main player". Two tries, then lost.
- 11 Dec 2026, Sam, on movement: do not reinvent the wheel. Movement and collision use the Rapier physics library's character controller. Animation uses Mixamo clips.
- 11 Dec 2026, Sam: "make it look ultra realistic, not a cartoon, real life scenes". Rooms are built and baked in Blender from real models.
- Exception to the global rule "phone first, 390 px": the game is keyboard and mouse only, by Sam's design (two laptops, WASD). If withdrawn, a touch control scheme would be a new spec.
- Exception to the global JS budget: see Budget.

## Changes after the first build (11 to 12 Dec 2026)

- 12 Dec, Sam: "i dont want that thread animation, with that red light line on the screen, just give one instruction at a time after accomplishment". Thread sight, the red line and the Shift key are removed. The game shows one instruction at a time: send the partner (Q), walk to the other knot, wait for the ring, press E. The "game arrows only after the first miss" rule no longer applies.
- 12 Dec, Sam: use the reference pack for scenes and avatars, look only. The kitchen follows the pack's plan (10 by 8 m, 4 m ceiling), turned a quarter turn so the window is north. Grace stands on the west side of the island under the rack; the steam lever is on the east front corner of the espresso machine; the breaker is by the alley door in the south wall.
- 12 Dec, Sam: use the libraries from his resource list. Movement and collision use Jolt Physics, the partner's route uses Recast Navigation.
- Found while building: a cut holds the lead for 0.6 s; a lone cut ties itself again after 1.0 s; result lines are sentence case.
- Miss lines now read: "Too soon. The knot slipped.", "One strand cut. The other held.", "Nobody was at the knots.", "0.1 s late. The thread held."
- 11 Dec, Sam (relayed): no limit on tries. Every miss restarts the level with R; the "lost" ending is gone. The chain starts from a bead on a cold water pipe (option B) and the card reads 11:14 PM.
