# 3. Status: what works, what doesn't

As of 12 Dec 2026, 14:05 UTC. "On main" = merged and pushed. "Local" = only on Sam's Mac or in a thread's container.

## The game flow, end to end

| # | Part | Status |
|---|---|---|
| 1 | Loading screen | Done, on main. Real progress, themed animation. |
| 2 | Home screen, live lobby, menus | Done, on main. **Layout LOCKED by Sam** (658aa8e): one column on the left (start card, then a plain list), the lead on the right; smaller tiles; Blender render as background; glow cut. Lobby avatars frozen in `public/home/lobby/avatars/` (lobby only). Live skywalk behind the menu with the chosen lead breathing and shifting weight. Only the Continue tile has a picture (Sam's "simpler" ask, 11:03 UTC). Layout checked at 10 window sizes. Silver arrow cursor. Settings (typeface, grade, reduced motion, full screen on F). Pause screen. |
| 3 | Lead pick (Sam or Tanu) | Done. Shown from the HAIRLINE reference sheets. |
| 4 | Opening premonition film (skywalk) | Playable on main as a **36-shot** cut. A **27-shot FD-style recut** is in draft **PR 9** (now also with the death-card freeze fix: 125 ms to 17 ms in the kitchen film, and t4nu's captions), waiting for Sam to merge. Faces, not silhouettes (Sam's choice). |
| 5 | Level 1, the skywalk escape | **Playable on main.** Jolt collapse, sparks, amber emergency light, red death cards, restart on death, 39 edge checks pass. More fixes in draft PR 15 (see 04 and 07). |
| 6 | Aftermath walk, street, lift | **Not built.** |
| 7 | Level 2, the cafe kitchen (Grace) | **Playable on main**, old rules: premonition, read, two knots cut within 1 s, miss and rewind. Look LOCKED. Chain on Jolt. 33 edge checks pass. Being reworked into the tower-hunt round (Grace first). |
| 8 | Levels 3 to 5 (gym/Joel, car park/Frank, studio/Claire) | Rooms built and baked in Blender, previewable at `/room.html?room=...`; premonition previews at `/premo-room.html?room=...`. **No gameplay.** Parked by Sam (16:33 UTC 11 Dec: "only one mission"); the new tower design needs them back as floors 3, 21 and 29. Teammate t4nu built separate versions of levels 3 to 5 with mini-games on `tx4nu-voice`; Sam said skip the mini missions. |
| 9 | Level 6, the west landing (finale) | **Not built.** |
| 10 | Ending and credits screen | **Not built** (a Credits menu entry may exist; check). |
| 11 | Two-laptop co-op with room code | **Not built.** Supabase project "by-a-thread" and Vercel deploy were approved by Sam (11 Dec) but **never set up**. Solo uses an AI partner (Q sends them). |
| 12 | Voices, captions, conversations | **On main (PR 18).** `src/story/` (talk, captions, skywalk-talk, kitchen-talk, voice lines), 35 ElevenLabs voice files in `public/voices/{sam,tanu,grace}`. Skywalk captions run on the chain clock; kitchen film captions say where/who only; talk to Grace with E near her during planning, answers 1-3; her lines hint at the chain. Not brought in: t4nu's levels 3-5, intro/chapter cards, failure.js, hints.js, mini missions. |
| 13 | Music | None. ACE-Step 1.5 is installed on Sam's Mac (`~/Downloads/ACE-Step-1.5`, `uv run acestep`, http://127.0.0.1:7860) but unused. |
| 13b | Loading | **Level-at-a-time loading approved by Sam, in progress**: each level loads only its own room, people and props, and frees the last one. `main.js` builds the kitchen only on `/?level=2`; menu side asked of the home thread. |
| 13c | Desktop app | Electron app (Mac and Windows) **proposed, not approved**. |
| 14 | Deploy | **Not deployed.** Needs a public URL for judges (Vercel approved). Watch total size (characters alone ~300 MB). |

## Level 1, the skywalk (detail)

- Built from the HAIRLINE pack's "00 Glass Skywalk" map in Blender (`tools/blender/skywalk*.py`), 24 floors up, rain, city picture all round.
- The chain: gust, pebble (now 1.6 cm, 3 g, tumbling on Jolt as its own hull, from a shoe), hairline crack (now clear broken glass), bolt shears (head flies off on Jolt), strip, power cut and door lock (lamp turns true red), brace, handrail tears post by post, roof rib, span hinges down. Every link has a visible cause and sparks.
- Play: hold the door button (E) between 2.0 and 3.0 s, both leads through by 5.4 s. Strangers can't be saved. Four named escape behind you.
- Win: marks level 1 done (`bat.saved`), Enter goes to the kitchen.
- **Draft PR 15** (branch `claude/project-thread-i29xit`): also real sparks (streaks cooling white to red, a kind per cause, no light of their own) and tower exteriors seen from outside; 39 checks pass. In progress: courier's bag and office worker's phone coming loose on Jolt at the moment each is hit; independent review. Earlier in the PR: re-baked roof steel and landings (they were black), a guard that stops black bakes shipping, handrail tears with closed ends, bolt head as its own piece, warm-up and prebuilt death-card portraits, true red lock lamp, 1.6 cm Jolt pebble, crack as broken glass, bolt head shearing and glass spall. In progress in that thread: hot-streak sparks, tower facades with lit floors, checking PR 9's close shots with the smaller pebble.
- Waiting on the build thread: shared ragdolls and E/F/G interaction, so people fall as ragdolls and the escape has things to push/grab.

## Level 2, the cafe kitchen (detail)

- Built in Blender from the HAIRLINE "Midnight Kitchen" references with real models. **Look locked by Sam** (20:15 and 20:46 UTC, 11 Dec): match the Blender render, window light down a little, plus the cold pipe. Don't relight.
- The chain (on Jolt): a bead on the cold pipe over the island drips onto the power strip, then two strands (toaster, tray, skillet, steam lever, steam on the peg; and surge, stuck breaker, hood fan), either freeing the peg and the 31 kg pot rack over Grace.
- Current rules (old design): two knots (steam lever catch 2.90 to 3.60 s, breaker 3.00 to 3.70 s) cut within 1 s; a miss freezes in clear air, R rewinds. One instruction at a time on screen (no red guide line).
- Loading: textures, shaders, chain physics and audio prepared behind the loading screen; level-start freeze down from 0.95 s to 0.05 to 0.08 s. One 0.08 s freeze left when the death card draws Grace's portrait.
- **Draft PR 17 (`claude/kitchen-heavy-jolt`), first pass done:** 38 Jolt bodies shaped like their models (lids separate), glass breaks into shards and splashes, cups and pots come apart, walking into the stool shoves it, restart puts everything back; ~0.1 ms a frame at rest; all checks pass. **Ragdolls** (934a709): `actor.fall({ push, kick, tone, world })` drops a person as a 14-body Jolt ragdoll; `teleport()`/`rise(x, z)` stands them up; ~4 ms to build each. Earlier description: every loose thing in the kitchen as a real Jolt object you can knock, push, take and throw (19 things in 33 pieces: 4 wine bottles, tea set pieces, pots and lids...), each with a knock sound; the glass of water shatters into shards (`src/engine/shatter.js`, new). Files touched: `src/engine/loose.js`, `physics.js`, `sound.js`, `src/play.js`, `src/rooms/kitchen.js`.
- **Next:** shared ragdolls; interaction keys (E use/take, F inspect, G drop/throw, C crouch, Tab notes, H recall hint); the new saves (pull the strip's plug, move the strip, cup under the drip); videos for Sam.

## Characters

| Who | File | Source | Status |
|---|---|---|---|
| Sam (lead) | `sam.glb` | t4nu's HAIRLINE Sam (from the Sam sheet), 165k tris, our Mixamo walks | On main. Crouched walk **fixed** (PR 19, 425a681). Sam said "push" to PR 13's lighter hair (165k to 120k tris), pending |
| Tanu (lead) | `tanu.glb` | t4nu's HAIRLINE Sky as Tanu, 374k tris, our walks; no hair bones yet so hair doesn't swing | Same (PR 13 hair: 374k to 170k tris) |
| Grace | `grace.glb` | Renderpeople "Claudia Rigged 002" (CC BY) | On main |
| Joel | `joel.glb` | Renderpeople "Nathan Animated 003" (CC BY) | On main |
| Claire | `claire.glb` | Renderpeople "Carla Rigged 001" (CC BY) | On main |
| Frank | `frank.glb` | Rocketbox Security_Male_01 (MIT) | On main |
| 4 strangers, 2 crowd | `stranger_*.glb`, `crowd_*.glb` | Rocketbox (MIT), with props skinned to bones (courier bag, toolbag, phone, laptop bag, cleaning trolley) | On main |

- Rebuilt walks for the other 11 people (motion-capture based, shoes on the floor, level bags, rounder elbows/knees) are **on main** (PR 19). The posture fix for the other 11 people is rebuilt and measured (knees 14 to 18 degrees at a walk, backs 1 to 7 degrees forward, arms by the sides) and waits for Sam's yes after a before/after video; they replace the game files after one more independent check.
- Sam's rules for characters: ship at **source texture size**, don't touch anything else on them; antialias on; show Sam each character before it goes in.

## Front end checklist

| Item | Status |
|---|---|
| Logo / mark | Done: four strokes + one red thread (11:11), font Barlow. Sam: "ok great" |
| Menus to Sam's reference layout (AC III / Black Flag style, no copied icons) | Done |
| Responsive at Sam's Chrome size | Fixed (10 sizes checked) |
| Cursor ("Silver Cursors 3D" look, own version) | Done |
| Loading animation | Done |
| Avatar live in lobby | Done |
| Start button bug, stuck white hover | Fixed (97c8e81) |
| Intro video | The opening premonition film plays in-engine instead of a pre-rendered video |

## Quality and performance

- Characters: 296 MB of textures to download, ~1.7 GB GPU memory. At 1024 px: whole cast download 262 to 79 MB, GPU ~1.4 GB to 0.26 GB, near-identical in the kitchen (<0.1% pixel difference). **Sam hasn't answered** (merge thread recommended 1024 px). Sam said "push" to PR 13's lighter hair.
- Frame rate: earlier measured ~41 fps in the kitchen with one character (shadows). Not re-measured for this pack.
- Edge checks: kitchen 33 pass in three modes; skywalk 39 pass.
