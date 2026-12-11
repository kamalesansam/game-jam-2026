# The Design: story review

Status: superseded on 11 Dec 2026 by 2026-12-11-by-a-thread-story.md. The rule 9, controls and failure notes still apply.

Reviewed 11 Dec 2026 against Sam's "Master Storyline & Real-Time Gameplay Walkthrough" and the Game Jam Hyderabad 2026 rules. Story only. No tech stack, system design or graphics.

## 1. What I think

It is a strong story and it fits the theme better than my earlier Knock-on pitch. What works:

- The prologue coin. The player's first input is a one-millimetre nudge, and the whole game is its consequence. That is the theme played, not described.
- Three targets that escalate by character, not by number: Arjun trusts routine, Sam is distracted, Tanu knows. Each one changes how the player has to think.
- The 11:11 clock, the ledger voice and the epilogue screw give it a beginning, a rhythm and a closed loop.
- Every chapter has the same five phases, so a judge learns it once.

The three things that most need fixing are in sections 2, 3 and 8: the content rule, how close the frame sits to its film inspiration, and a hole in the motive.

## 2. Rule 9: gore, violence and showcase suitability

The rule, quoted from section 9 of the rules:

> "Games must be suitable for a general public showcase."
> "Hateful or discriminatory content, targeted harassment, sexually explicit material, excessive gore, malicious software and unauthorised use of personal information are prohibited."

The story has no gore, so the "excessive gore" line is met. The line that actually bites is the first one. The player's goal is to cause the deaths of three named people, and that has to stay suitable for a public floor. What keeps it safe, and what to tighten:

| Story beat | Risk | Change |
|---|---|---|
| Freeze "the millisecond the pot-rack enters Arjun's upper silhouette collider" | The frozen frame shows the object in contact with a person | Freeze a beat before contact, with clear air between object and silhouette. Never show contact, a fall or a body. Cut to the stamp. |
| Ticker: "DECCAN EXPRESS SURVIVOR KILLED IN LATE-NIGHT BISTRO ACCIDENT" | The only explicit death wording in the game | Soften to "SURVIVOR OF VIADUCT COLLAPSE IN BISTRO ACCIDENT". The player already knows. |
| Tanu on one knee, looking up, "no panic on her face" | The longest look at a conscious person about to die | Keep it as a silhouette, hold under two seconds, no face detail. |
| Bar-stool "spinning her down to one knee" | Direct physical harm to a person before the finale | She stumbles and catches herself on the stool. Same timing, no injury. |
| Train rides onto the failing viaduct | Implied mass casualty, and rail accidents are a sensitive subject | Keep exactly as written: sound, clock, cut to black. Never show the train fall. |
| "Deccan Express" | This is the name of a real train service | Use an invented name, for example the "Musi Night Express". Real neighbourhood names are fine. |
| Arjun, Sam, Tanu | "unauthorised use of personal information" if these are real teammates | Fine if each person has agreed. Note it in the credits. |
| Crimson freeze lighting | None. It reads as style, not blood | Keep. No red on the floor or on the figure. |

Other rules the story touches: the "[ CREDITS & DISCLOSURE ]" button is a good answer to rules 5 and 6, and section 9 also lists plagiarism, which leads to the next point.

## 3. Distance from the film

Survivors of a transit disaster dying one by one, in the order they escaped, by freak household accidents, announced by a premonition, at the hands of a force called "the design": that is the signature of the film series you named, including its own vocabulary ("death's design", "premonition"). Creativity and innovation is 25% of the score and plagiarism is a disqualification ground.

What is already yours: the player is the force, the one-millimetre rule, the ledger voice, the Hyderabad setting. To widen the gap at no build cost:

- Rename the title. "One Millimetre" or "The Ledger" both carry the theme. "The Design" can stay as the narrator's name if you want it, but not as the title.
- Rename "Premonition Flash" and "Premonition Lens" to "Draft" and "Draft Lens". It also suits a designer better.
- Lean on the ledger and debt idea in the dossier cards, since that is the part no film has.

## 4. The motive hole, and what to add

The story never says why The Design nudged the coin that saved them and then hunts them. "You are not a killer" is also untrue by Chapter I. Two fixes, pick one:

- **A (recommended).** The coin was the mistake. The jammed door held the train for three seconds. Without it, the train clears the joint before it fails. So the player's first click put the train on the bridge and let three people off. The debt is the player's. Prologue close: "One millimetre. Three seconds. A train that should have been across. Three people who should have been aboard. Every small beginning has to end somewhere."
- **B.** The Design is impartial bookkeeping. The coin was the fracture's work, not yours, and you only start at Chapter I. Simpler, but it throws away the best click in the game.

Additions worth their cost:

1. **A mercy ending.** In Chapter III, if the player never touches the coaster and the clock reaches 11:11:00, Tanu breathes out, the screen reads "Ledger forgiven", and the epilogue plays with a different last line. It is one text screen, it turns an edge case into a secret, it gives the jury a talking point, and it softens the rule 9 reading.
2. **One line of doubt per dossier.** Each card ends with a line that makes the player hesitate ("He has not slept since the bridge."). It costs nothing and makes the finale land.
3. **A carried object.** The five-rupee coin appears in every room (on Arjun's till, in Sam's duffel, on Tanu's notebook). It is the thread Tanu recognises at the end.
4. **Fix the times.** 11:08, 11:09, 11:11 skips 11:10 without a reason. Either use 11:09, 11:10, 11:11, or have Tanu's notebook ask the same question.

## 5. How missions should be curated

One new idea per mission, and nothing a judge has to be told twice.

| Mission | Teaches | Target behaviour | Cold Breeze |
|---|---|---|---|
| Prologue | Click the small thing | None | None |
| I Kitchen | Timing a click against a loop | Fixed 14 s patrol, never reacts | Optional rescue |
| II Gym | The target reacts mid-chain | Fixed 16 s routine, one scripted reaction at lights-out | One use required, one spare |
| III Penthouse | The target reacts from the start | Still, then flees | Both required, in order |

Curation rules:

- **One chain, fully legible, but the lens must not solve it.** The lens shows the links. It should not show when to click. Timing is the only puzzle in I and II, so protect it.
- **Same input, same result.** The story says the flask "slightly grazes the tripod" in some runs. Nothing should vary unless the player caused it, or judges will lose to luck.
- **Give each chapter a reason to replay.** A "clean design" rank for zero Cold Breeze charges in I, one in II. Chapter III always needs two.
- **Build order is the cut order.** Finish Prologue and Chapter I to a shippable state first, then III, then II. If time runs out, II is the one to drop: the news ticker moves to Tanu's notebook and the story still closes. The rules say "A small, well-executed game can score higher than an ambitious, unfinished project."
- **Arjun needs a reason not to hear four seconds of sparks, a flying tray and a steam jet.** Sam has headphones. Give Arjun a roaring extractor hood, or better, let the noise be what draws him: the man who checks everything walks over to check.

## 6. When the player fails: how the chain plays out

The story has one outcome, "TARGET ESCAPED, PRESS R". Make failure teach and stay in the fiction:

- **The chain always runs to its end.** The player sees every link even on a miss, so each attempt teaches the room.
- **Four kinds of miss, each named on the banner:**
  - Too early: the hazard lands before the target arrives. "1.4 s EARLY".
  - Too late: the target has passed. "0.6 s LATE".
  - Chain broken: a Cold Breeze knocked a prop out of line and the chain stopped. "CHAIN BROKEN AT LINK 3".
  - Never started (Chapter III only): the clock reached 11:11. This is the mercy ending on first occurrence, then a normal retry.
- **The survivor's reaction matches the miss.** Early: they stop dead and stare at it. Late: they never notice and keep walking, which is the cruellest and funniest one. Broken: they tidy the fallen prop, which fits Arjun perfectly.
- **Failure is not canon.** The Design redrafts. The room visibly runs backward for half a second on retry, with the line "A design is revised, never abandoned." It explains the rewind inside the story.

## 7. Checkpoints and rewind

Attempts are 6 to 10 seconds, so the checkpoint plan is short:

- **Per mission, one checkpoint: the start of Observation.** R returns there with the dossier and draft flash skipped. Charges refill, props reset, the target's loop restarts from zero so timing is learnable.
- **Chapter III gets one more:** after the balcony door locks. Missing the second breeze restarts from the locked door, not from the coaster. Without it, the finale punishes the last half-second with a full replay.
- **Between missions:** a closed ledger stays closed. Chapter select shows which are done, kept for the session.
- **After three misses in a row,** the lens adds a faint ghost of where the target will be when the chain ends. It keeps a jury demo from stalling.
- No free rewind or scrubbing. It would remove the timing, which is the game.

## 8. Keyboard controls

The story's set is WASD, Q/E, mouse look, Shift, left click, right click, R, Space, 1/2/3. Gaps and fixes:

| Action | Story | Recommended |
|---|---|---|
| Move | WASD + Q/E | Keep. Add C to cycle three preset camera spots per room, so a judge never has to fly. |
| Draft lens | Hold Shift | Hold Shift, or Tab to toggle. Five quick Shift presses open Sticky Keys on Windows. |
| Trigger the flaw | Left click | Left click or F. |
| Cold Breeze | Right click | Right click or Space. Laptop trackpads make right click unreliable, and judges will be on laptops. |
| Skip dossier and flash | Space | Space or Enter. No clash, because Space only means breeze during a cascade. |
| Retry | R | Keep. |
| Next ledger | Button | Enter. |
| Pause | None | Esc or P. Esc already releases the mouse in a browser, so it must also pause. |
| Mute | None | M. |
| Chapter jump | 1, 2, 3 | Title screen only. In play, a stray keypress would throw away a run. |

Avoid Ctrl as a modifier, since Ctrl+W closes the tab.

## 9. Edge cases in the story

**Prologue**
- The player does not click the coin. Time is at 0.2x with doors closing. Hold the moment until they click, with a pulse on the coin after four seconds. The prologue cannot be failed.
- The coin falls from Sam's duffel but Sam lunges after an earbuds case. Pick one object. The coin is stronger.

**All chapters**
- Cold Breeze before the flaw is clicked: disabled. Otherwise props move and the chain breaks before it starts.
- Cold Breeze with no charges left: a dry click sound, no slow motion.
- Cold Breeze aimed at the person: no effect. The table says it can "pause/herd the survivor", but "you never use brute force" should mean it only ever moves objects.
- Clicking the flaw twice, or during a cascade: ignored.
- R pressed during the success freeze: ignored, or the player loses the win.
- The target is standing in the hazard zone when the player clicks: this is a guaranteed "late" miss in I and II and should read as one.

**Chapter I**
- The stamp says "4-SYSTEM CASCADE" but five systems are listed, and gravity has no log line. The end screen says 13 of 13. With five, five and four it is 14. Make the counts agree.
- The spice jar pauses Arjun for 1.6 s wherever he is. Used early, it pins him outside the zone. That is fair, but the banner should say "PINNED SHORT".
- Nudging the falling rack 0.6 m: say which way. Away from him must be possible, and counts as a miss.
- After a miss Arjun "backs out of the kitchen". He must not come back while the banner is up.

**Chapter II**
- Sam lunges at T+5.9 s whatever the player does, so the breeze is required, not a rescue. Say so in the dossier clue.
- Lights go out while Sam is at the dumbbell rack, not the platform: undefined. Define it: he freezes for a beat, then heads for the exit. Only the on-platform case can succeed.
- Success time is given as 11:09:59 but the player chooses when to click. Do not show a running clock in I and II.
- Spending both charges before the lunge leaves no way to win. Let the run play out as a miss, not a soft lock.

**Chapter III**
- "Every appliance unplugged", yet the chain uses a smart-home panel, motor blinds, a steamer and a winch. Fix with one line: "She unplugged everything with a plug. The building has none." Replace the steamer with a plumbed instant-boil tap, which cannot be unplugged.
- "She knows you are in the room" but sits under a skylight in a glass flat. Put the sofa by the balcony, away from the skylight, so sitting there is her safest choice and the hallway route is the only one that crosses the centre.
- The clock runs from 11:10:10 to 11:11:00 and the chain takes 8.5 s, so the click must land at 11:10:51 to finish on 11:11:00. That is the prologue's timestamp. Make it deliberate: the coaster trembles at 11:10:51.
- Click earlier than that: the skylight falls before 11:11. Either allow it and lose the clock flip, or have the coaster only come loose at 11:10:51. I recommend the second.
- Breeze 1 fired before she commits to the balcony: she goes straight for the hallway and crosses the centre too soon. A miss, "TOO EARLY".
- Breeze 1 and 2 in the wrong order: the stool blocks nothing and the door is open. A miss.
- A glass door slammed and latched by wind is the nearest the story comes to brute force. Have the breeze flick out the door's rubber stop so it slides shut on its own track.
- She reaches the terrace on the 24th floor in the miss state. Keep her standing well back from the rail.

**Epilogue**
- The "newly reinforced" viaduct days after a collapse is quick. "The diverted night train" covers it.
- The end screen lists "Fastest Chapter Clear" but chains are fixed length. Use "Fewest attempts".

## 10. Where this replaces the earlier Knock-on design

Sam's story wins on each of these:

| Topic | Knock-on | The story |
|---|---|---|
| Tone | Cartoon slapstick, nobody dies | Noir, deaths implied and never shown |
| Structure | Score chase with medals, many chains per scene | Linear story, one authored chain per room |
| Input | Exactly one touch per attempt | One touch plus two Cold Breeze charges |
| Camera | Fixed diorama | Free flight, with a lens |
| Scenes | Kitchen, street corner, building site | Kitchen, gym, penthouse |
| Target | Property and scale | A person on a routine |

The approach question I asked earlier is settled by the story: it is approach 1 (one touch in a living scene) with a story on top. The tone question is settled too, within the rule 9 limits in section 2.

## 11. Decisions for Sam

1. Motive fix A or B (section 4).
2. Title: keep "The Design" or rename (section 3).
3. Add the mercy ending or not (section 4).
4. Are Arjun, Sam and Tanu real people who have agreed (section 2).
