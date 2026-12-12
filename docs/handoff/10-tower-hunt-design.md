# 10. The tower: hints, floors, and the full chain when you fail

Copied on 12 Dec 2026 from the design thread's Claude Doc (https://claude.ai/artifact/M8aYw7odug7oWaEtQ8gw4e, rev 15), which only the old account can open. This is the **newest** game structure. Sam's answers after it: **Grace's round first (B)**, **floors 3, 15, 21, 29** with 24 for the skywalk landing, **order fixed: Grace, Joel, Frank, Claire**. The full build spec for Grace's round was still being written when the project was handed off.

---

After the skywalk, the game becomes a hunt through one tower. Each round opens with a hint: a few seconds of fragments, never the whole chain. You ride the lift, visit the floors, spot what is off, work out who dies first, and stop it before their time. If you miss, the full chain plays as the film of how they died, and the round starts again.

## How the films do it

The films never hand the survivors the whole picture. They work it out from an order, a few signs and what they notice, and they are often late.

- **Death keeps an order.** In the first film, Alex works out that the survivors die in the order they would have died in the crash (Final Destination).
- **A save skips you.** When Alex saves Carter, death moves on to the next person in line.
- **Clues sit in plain sight.** In the third film, Wendy finds clues to each death in the photos she took that night.
- **The hints are flashes.** In the fourth film, Nick's later visions are quick flashes of objects tied to the next death; the survivors chase those signs and often arrive too late.

Detective games add three rules worth keeping. Return of the Obra Dinn confirms answers only three at a time, so guessing does not pay. In Outer Wilds, only what you learned survives a restart. Hitman's levels tell you who someone is through their own space.

## A round, start to end

A save moves death on to the next person. A miss plays the whole chain, and you go again with what you learned.

1. **The hint.** In the lift, the doors close and the hint plays: about 8 seconds of close fragments, a sound, a colour, a time. No face, no room, no order. It ends on the red card with a figure that never becomes a face, the X, and the time of death.
2. **One line.** "Someone in this tower dies at 11:14. Find them." The clock runs from here.
3. **The lift.** You pick a floor on the panel. The plate beside it says what is on each floor. Every ride costs time.
4. **The floors.** On each floor, one of the four is going about their night. You look at things, open them, pick them up. Some things are off. Some of what is off is harmless.
5. **A match.** When something you inspect was in the hint, that fragment flashes back for a moment. Nothing else confirms you are right.
6. **The save.** You work out whose floor it is and what will start it, then stop it.
7. **Saved.** Their one line ("Grace never looked up."), and death skips to the next person: the next hint plays where you stand.
8. **Not saved.** Wherever you are, their full chain plays as a film, from the first small thing to the red card with their name. Then the round restarts in the lift. The world resets; what you learned stays with you.

## The lift and the floors

The lift is the only way between floors. Its panel has a button for each floor, and a brass plate beside it names what is there. Above the doors, a small screen shows the floor and the time. You press a button by looking at it, the doors close, and the ride takes 8 to 15 seconds by distance. Each landing has its number on the wall and a call button to bring the lift back.

| Floor | Place | Who, doing what | What is off | Looks off, but is harmless |
|---|---|---|---|---|
| 3 | Car park deck | Frank, writing up his log at the booth counter, back to the aisle | A trolley at the top of the ramp with one wheel turned; the van's front wheel chock not square, its handbrake on one click; the barrier's manual lock left off; the PARK sign hanging from the sprinkler main | A drum leaking oil; a tube light flickering |
| 15 | Cafe kitchen | Grace, closing up | A bead swelling on the cold pipe right over the power strip; the steam lever's safety catch hanging open; the breaker box by the door humming; fresh wood dust under the pot rack's peg | A dripping tap; a knife at the counter's edge; a fridge light that flickers |
| 21 | Gym | Joel, bent to the bar on the platform, music up | The weight stack's cotter pin half out; the treadmill left running at walking pace; his steel flask on its console with the cap off; the ring light lit and plugged in by the exit; dust under the light rail's fixings | A frayed skipping rope; a mirror loose on one screw |
| 24 | The skywalk's west landing | Nobody yet. Locked until the end | | |
| 29 | Studio | Claire, bent over her notes at the low table under the hoist | A steel coaster just over the bar's edge; the boiling tap's lever left open with the water off; the hoist's top hook with no safety latch | A wobbly tripod; a stack of glasses by the sink |

Each floor's real faults are the first links of that person's chain, as the levels design already has them. Only one chain is due this round, but the others are already there to find.

## Who goes first

The opening sets the order, as the crash does in the first film. Death keeps the order in which the strangers died on the skywalk, and each stranger's death rhymes with how one of the four will die:

| On the skywalk | In the tower |
|---|---|
| 1. The lamp strip swings down off its clips | Grace: the pot rack swings down off its peg |
| 2. The cross brace springs loose | Joel: the light rail's worn fixings walk out |
| 3. The handrail tears out of its posts and swings across | Frank: the barrier arm flies up, and the PARK sign swings off its hook |
| 4. The roof rib comes down off its last bolt | Claire: the hoist jumps off its hook in the roof |

Each hint opens with a half-second echo of the stranger whose turn it is. A player who sees the rhyme can go straight to the right floor. A player who does not has to find it floor by floor, against the clock.

## Grace's hint

About 8 seconds: six fragments, each half a second to a second, cut hard with two black frames between them, and out of the chain's order. Every fragment is a tight close-up with its own sound, so it shows what but never where.

| On screen | What it really is | What else in the tower it looks like |
|---|---|---|
| The lamp strip's clip popping, from the opening | Whose turn it is: the first stranger, so the first rhyme | Nothing. It is the order clue |
| A low hum and a light flickering | The breaker box by the cafe door | The treadmill's motor on 21 |
| A bead of water swelling on brushed steel | The cold pipe over the island | The sprinkler main dripping on 3 |
| A clock face at 11:14 | The cafe's wall clock, the only round brass clock in the tower | The gym shows red digits; the booth has a flip clock |
| A hiss and a white plume against brass | The urn's steam | The boiling tap on 29 |
| A copper glint swinging, with a creak | The pot rack | The studio's copper pendant lamps |

Then the red card: red dots gather into a figure that never becomes a face, the X cuts across it, and one line: "11:14 PM".

## Saving and failing

There are three ways to save someone, from easiest to hardest:

1. **Stop the cause before it starts.** In the kitchen: pull the power strip's plug, move the strip, or set a cup under the bead. At 11:14 the bead lands in the cup with a small sound, and Grace never knows.
2. **Break both strands once it starts.** The steam lever's catch and the breaker switch, within a second of each other, as the kitchen works today.
3. **Pull them clear at the last moment.** A short window just before contact. Too early and Grace shrugs you off.

If you miss, the death plays out wherever you are. If you are in the room, you see it happen live up to the cut. Then the full chain plays as a film: the bead, the spark, the toaster, the tray, the skillet, the lever, the steam on the peg, the rack, Grace, each cause in its own close-up, as the opening does it. Then the red card with her name, and the round restarts. It shows you exactly what you missed, so the next try is about getting there in time. After the first viewing you can skip it.

## What makes it hard

- One instruction at a time, each the first time a control is needed and only after the last one is done. None of them names a person, a place or a thing. No markers, no glow, no arrows.
- A real clock: about two and a half minutes in the first round, less in each round after.
- The fragments come out of order, and each one matches more than one floor.
- Every floor has things that look wrong and are not.
- Every ride, every look and every wrong fix costs time.
- Recalling the hint replays it in your head while the world keeps moving.
- People do not take warnings. Grace says she is nearly done and carries on.
- A fix on someone else's floor only holds until their turn: by then, death has set its pieces again. What you learned about their floor is what carries over.

## What you can do with your hands

| Key | What it does |
|---|---|
| E | Use what you look at: a switch, a lever, a plug, a tap, a drawer, a door, a lift button. Take a small thing. Talk to someone |
| F | Inspect: the thing fills the view; drag to turn it, scroll to look closer |
| G | Drop what you hold; hold G to throw it |
| C | Crouch, to see under counters and machines |
| Q | Send your partner to what you are looking at, as now |
| Tab | Your notes: the hint's fragments as stills along the top, and below them everything you have inspected, floor by floor |
| H | Recall the hint |

The loose things on every floor, such as cups, pans, bottles, weights and cones, are real physics bodies. They can be knocked, pushed and thrown. Nothing you throw can start a death early.

## Building it

Option B chosen: **Grace's round first**, playable end to end soon, with Joel, Frank and Claire on their floors as suspects (their people, their faults and the decoys). Their own rounds follow one by one.

Who builds what (old ownership):
- The build side builds the lift, the floors, the controls, the notes page and the kitchen's new interactions, from the design thread's spec.
- The design side makes the hint films, and turns the full chain films into the replays you see when someone dies. Grace's full chain film is nearly done, and it becomes her replay.
- What people say when you talk to them comes from t4nu's voice and caption work.
- The skywalk opening stays as it is.

## Implementation notes added for the handoff
- Floors 3, 21 and 29 reuse the parked car park, gym and studio rooms (`public/rooms/carpark|gym|studio`). The kitchen (15) is the live level 2. The lift and landings are not built.
- `src/ui/menu.js` `LEVELS` still lists six levels with old times and floors; it needs to follow this structure.
- t4nu's `tx4nu-voice` branch has a `hints.js` and levels 3 to 5 "as mysteries" that overlap this idea; read them before building, take what fits, skip the mini missions.
