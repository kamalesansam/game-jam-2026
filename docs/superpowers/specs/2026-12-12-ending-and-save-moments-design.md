# The ending and the save moment

12 Dec 2026. Owner's ask: "Nothing plays after the last save" and "after saving each person there's not much of any sort of attractive response from the screen, just plain."

## What happens today

- **A save** plays a two-note synth tone (`sound.play('saved')`) and shows a text result (`hud.result`, e.g. "Grace never looked up."). The music stays where it was, the camera does nothing, and the person you saved does nothing.
- **A death**, by contrast, gets the red death card (`src/ui/deathcard.js`): hard cut, the face built from red dots, two strokes crossing as an X, the name letter by letter. Losing someone is the best-looking moment in the game; saving them is the plainest. That is the imbalance to fix.
- **After the last level** there is nothing: the level's result text stays up and `R` restarts it.

## Part 1. The save moment (one shared beat, every level)

About 4 seconds, the same shape on every level, so the player learns it once and looks forward to it. Space skips it. In co-op both screens play it (the host sends `saved`, the guest plays the same beat).

| Time | Beat | What you see and hear |
|---|---|---|
| 0.0 | **The miss** | The instant the hazard misses, time drops to 0.2x (the "superslow" from our shot grammar). The music ducks to nothing; one low heartbeat thump. |
| 0.2 to 1.8 | **What would have been** | A cut to a close, low angle on the hazard landing where the person was: the rack on the empty mat, the drop on the dead strip, the flask past the step. Still slow. This is the payoff: the player sees the death they stopped. |
| 1.8 to 2.4 | **They turn** | A whip to the saved person. They turn, see it, gasp, then breathe out (`react(actor, 'gasp')` then `'calm'` from PR 37's face system). Time ramps back to 1x. |
| 2.5 to 7.7 | **The thread card** | The twin of the death card, in warm light instead of red dark: the frame sinks into warm dark (not a cut to black), the person's face builds from warm white dots, a single red thread is drawn across under it and pulls tight. Then the moment the card is for (owner, 13 Dec: "make that the priority moment"): the thread **snaps** and the word **SAVED** slams in on the thread's line, letter by letter, white-hot, with a ring of light, a kick of the whole frame, embers and a glint that runs across it; the two thread ends spring back to sit either side of the word. Under it, one plain line, `You saved Grace`, and nothing else: no clock time, no timings, no statistics (owner, 13 Dec: "remove the time"). Sound: the string snap, a heartbeat, then a warm recorded chord. |
| after, 4.6 s | **The reward** | The room is back, and over its lower third (clear of the faces and speech bubbles in the room) the screen thanks the player (owner, 13 Dec: the plain result line "looks so basic", make it "very animated and attractive to appreciate the player for saving their lives"). `YOU SAVED` in small spaced capitals, then the name slams in letter by letter in white gold with a flare of light and a ring; rays and a warm glow turn slowly behind it, embers rise, a glint keeps crossing the name. Under it the red thread is drawn again, and this time it is a heartbeat: a pulse of light keeps running along it, with one heartbeat sound. After 4.6 s it lifts away and the level's next instruction comes. `src/ui/praise.js`, DOM and CSS only. |
| with it | **The tally** | Under the reward, a row of six small faces along the bottom: Sam, Tanu, Grace, Joel, Frank, Claire. Saved ones lit, ones still ahead dim; the newly saved face pops and rings out, and a thread of light runs through everyone saved so far and reaches the new face. There is no "lost" state: a death always rolls back to the last checkpoint, so the row only ever fills up (owner, 12 Dec 19:37 UTC). The same row is in the ending, so the player always knows who is left. |

**Skywalk strangers** (several people in one level): each one reaching safety gets a small version only: a short name chip at the bottom ("The boy · safe"), a soft chime and the person's exhale. The full beat plays once, when everyone is off.

**How it's built:** one module, `src/ui/savebeat.js`, with one call:

```js
saveBeat({ actor, name, time: '11:14 PM', line, miss: { pos, look }, play, camera, post, coop })
```

It owns the slow-down, the two camera shots, the reaction, the card and the sound, then resolves a promise so the level shows its result. The card reuses the death card's portrait renderer. Wired into the kitchen and the skywalk first; the level 3 to 6 thread calls the same function for Joel, Frank and Claire.

## Part 2. The ending

The spec's beat 15 ("the pebble is still in the threshold... Credits.") is the ending we already agreed. This is how to build it in the time left, without depending on level 6 being finished.

### E1. The pebble (played, about 20 s)

The lift doors open on 24, the west landing, where the span was (the skywalk room, which we already have). Rain, the torn edge, far sirens and blue light from the street. The pebble is still in the threshold, under the bolt cover.

- Prompts: `Bolt cover · E Lift`, then `Pebble · E Take`.
- Co-op: one of you lifts the cover, the other takes the pebble (host authoritative). Solo: you do both.

### E2. Who made it (film, about 25 s)

Behind you, the lift opens again and **everyone** steps out onto the landing: Grace, Joel, Frank and Claire. Nobody can be missing, because a death always rolls the night back and you try again; reaching the ending means all of them were saved. The camera moves slowly past each face, then pulls back out through the gap into the rain: the tower, the street lights, the rain easing.

One line over the pull-out: "Everyone made it." 

### E3. The pebble in your hand (5 s)

A close shot of the pebble in the lead's palm, one raindrop on it. Cut to black. The title: **By a Thread**.

### E4. Credits (about 60 s, skippable)

Over the slow pull-out:
1. The roll-call: the six faces side by side, each with the time they were saved (11:11, 11:14, 11:16...).
2. The team, then the credits and AI disclosure from `CREDITS.md` (one source, so the screen and the file never disagree).
3. Buttons at the end: `Play again` and `Menu`. Reaching the ending stores `end` in `bat.saved`, and the menu then shows an "Ending" entry.

### Never a dead end

The ending is its own page (`/?level=end`). Whichever level is the last one finished in the build gets a `Continue` that goes there, so if level 6 isn't ready by the deadline, Claire's (or Grace's) save leads straight to the ending. The ending shows all six whichever level led to it.

## Order of work and time

1. `savebeat.js` + the thread card + the tally, wired into the kitchen: about 3 h. Screenshot and video for the owner.
2. Skywalk per-person chips and the full beat at "won": about 1 h.
3. Ending page, E1 to E4: about 5 h.
4. Hand the `saveBeat` call to the level 3 to 6 thread.

Jam ends 09:30 UTC 13 Dec (15:00 IST). Steps 1 and 2 are worth doing even if the ending is cut short.
