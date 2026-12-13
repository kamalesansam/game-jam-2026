# Game feel ("juice")

One module, `src/engine/juice.js`, gives every level its feel. A page attaches it once; after that most of it happens
with no call at all, because it listens to the sound cues the levels already play, to the player's own steps, and to
the prompt and the HUD on the page.

## Put it on a page

```js
import { juice } from './engine/juice.js';
juice.attach({ camera, post, scene });          // once, after makePost
juice.attach({ play });                         // once the player exists: steps, running and leaning reach the camera
play.update(dt * juice.scale);                  // hit-stop and slow motion reach the world through this
```

It is on the skywalk, the kitchen, levels 3 to 6 (`src/floor-main.js`), the hunt's lift page (`src/lift-main.js`) and
the ending. A page that swaps its player or its scene calls `juice.attach({ play, scene })` again; that costs nothing.
The lift page does that each time it draws another place (the car, the lobby, a vision's film set), and passes
`before: (t) => doorway(t)` so the floor seen through the open doors is drawn with the camera where the picture sees
it. It is not on the old tower page; there the caption strip and the speech bubbles still open and type, because
those live in `src/story`.

## Five levels, by how much the moment matters

`juice.level(n, { k, from, at, glow, sound })`. Each level adds to the ones below it.

| Level | For | What the player gets |
|---|---|---|
| 1 whisper | something noticed: a prompt found, a hint changed | a faint tick. Nothing moves. |
| 2 touch | your own hand: a key on a prompt, an answer picked, Q | a click under the finger, the lens leans in a hair, a ring and sparks of light where you touched |
| 3 beat | it worked: a switch is off, someone comes with you, the door opens, a person is off the glass | a soft knock on the camera, light at the edges of the picture, a ring, the sound of the thing itself |
| 4 hit | something came down near you | shake, a flash, the colours split, grain, dust; from 0.55 up the lights dip and flicker |
| 5 slam | something that kills | level 4 at full, a few frames of freeze, the picture streaks from its middle, the sound goes dull for a second, a low rumble carries on |

`k` (0 to 1) is how hard within the level. `from: [x, y, z]` knocks the camera away from that place. `at` is where the
ring goes: a place in the room or an element. `glow` is `'warm'`, `'cold'` or `'red'`.

## What happens by itself

| When | What |
|---|---|
| a sound cue plays (`sound.play('bolt_shear')`, `collapse`, `tray_crash`, `arc_1`, `cut`, `saved`, `freeze` ...) | the level of feel in the `FEEL` table of `juice.js`. Add a line there for a new cue. |
| a loose thing is knocked (Jolt) | a recording of that material (metal, wood, glass, ceramic), never the same take twice; a hard one is felt in the camera |
| the player walks | each real footfall dips and rolls the camera a little; running opens the lens up to 2.4 degrees; strafing leans half a degree; stopping short and walking into a wall are felt and heard |
| a prompt comes into reach | it wipes in from its accent bar with a tick, and the lens leans in toward it |
| the prompt's key is pressed | the key dips and throws a ring (level 2). If the level answers in the next frames with its `send` or `cut` cue, the recording of the thing itself plays in its place (pick up, set down, switch, cloth) with a level 3 beat. The verbs are the `USE` table, read from the prompt's own words. |
| a key is held (`juice.hold(k)`) | the key cap fills, the lens tightens |
| an answer is picked (1 to 9) | its row flashes where it stood |
| a tip, a label or a list of answers appears | it rises, or its rows come in left to right |
| a card or a result is shown (`hud.card`, `hud.result`) | see "Cards" below |
| slow motion (`juice.slowmo`, `juice.tense`) | film bars close in, the edges streak, a gasp and a slowed whoosh |

## What a level asks for

| Call | What it does |
|---|---|
| `juice.danger(k)` every frame, k 0 to 1 | heartbeat (57 to 133 a minute), the edges of the picture close in and lose a little colour, the clock ticks with the heart and runs hot. Lets go by itself when the calls stop. |
| `juice.level(n, opts)` | one of the five levels above |
| `juice.impact(k)` | the scale under levels 4 and 5 |
| `juice.shake(k)`, `juice.rumble(k, seconds)`, `juice.kick(x, y, z, fov)`, `juice.knock(from, k)` | shake, a low slow sway that holds, a knock along the camera's own axes, a knock away from a place |
| `juice.hitstop(seconds)`, `juice.slowmo({ scale, hold, out })`, `juice.slowmo(null)`, `juice.tense(seconds)` | freeze for a few frames, run slow, end it now, one held breath |
| `juice.hold(k)` every frame while a key is held | the key fills, the lens tightens |
| `juice.flash(k)`, `juice.dip(k, seconds)`, `juice.blur(k)`, `juice.glow(kind, k)`, `juice.muffle(seconds)` | a spark, the lights dipping, the picture streaking, light at its edges, the sound going dull |
| `juice.push({ fov, seconds })` | a slow push of the lens (the title card does this) |
| `juice.ping(at, kind)`, `juice.burst(at)`, `juice.dust(pos, opts)`, `juice.motes(k)` | a ring, sparks of light, a puff of dust, dust shaken from above |

From a file that should not import it:
`window.dispatchEvent(new CustomEvent('bat:juice', { detail: { do: 'level', args: [3, { glow: 'warm' }] } }))`.

Each level keeps a small watcher that only reads the level's state: `src/levels/skywalk-juice.js` (the heartbeat on
the glass, the door release filling under your finger, a beat for every person off the glass),
`src/missions/kitchen-juice.js` (the heartbeat, the beat when the strip is made safe, the slow fall of the rack) and
`src/levels/floor-juice.js` (levels 3 to 6: the heartbeat in the last twenty seconds, a beat for each thing done) and
`src/tower/lift-juice.js` (the lift: a tick when the eye comes to rest on a button, a touch and a ring where a button
is pressed, the doors meeting, the car setting off and settling, a low sway while it rides, a cold note at a wrong
floor, a beat at the right one, the heartbeat in the last twenty seconds before the minute, the rewind when it is too
late). Copy one for a new level.

## Cards

`hud.card(big, small, tone?)` and `hud.result(big, small, dark?, tone?)` are dressed by `src/ui/bigcard.js` in the look
of the reward (`src/ui/praise.js`): a small spaced line between two rules, the big line slamming in letter by letter,
a flare, the red thread drawn under it with a pulse running along it, and the keys in the small line drawn as keys.
The tone is guessed when it is not given:

| Tone | When | Look |
|---|---|---|
| `title` | the big line starts with a time ("11:14 PM. The cafe kitchen.") | film bars, the time between rules, a low hit and a slow push of the lens |
| `fail` | a dark result, or one whose small line says "again" or "try" | red, the line jolts as it lands |
| `plain` | any other result | cream on a soft veil |
| `calm` | "Paused" and other notes | quick and quiet |
| `wait` | "Waiting for your partner", "dropped out" | calm, with the thread's pulse repeating |

`keycaps(el, text)` (same file) draws the keys in any line: after "press" or "hold", a lone capital or a key's name
that starts a sentence ("R plays it again", "Enter for the next level"), and the four of "W A S D to move".

The tower's own cards (`ui.say(big, small, dark, low, tone?)` in `src/tower/ui.js`, `#t-say`) are dressed the same
way, and its tips (`#t-tip`) draw their keys. The tone is guessed there too: "Paused" is `calm`, "Too late" is `fail`,
a card that says "Press Enter" or "dies at" is `title`, anything else `plain`. The heartbeat's tick and heat reach the
lift's clock (`#t-clock`) as they reach a level's (`#m-clock`).

## Captions and Death

The strip under a film (`#premo-cap`, `src/story/captions.js`) holds one thing at a time: the narration, or what Death
is saying aloud (`src/story/death.js`), never both (owner, 13 Dec). Every line arrives the same way: the box opens
from the left, then the words type on (Death's at the speed of the voice, under a "Death" tag).

Death's lines are timed to the picture, so Death speaks close to on time and the narration makes room:

- A narration line that comes due together with a Death line (a shot with both `caption` and `voice`, or the same
  chain time on both tracks) steps aside at once. Death tells that beat.
- A line that is being read gets the rest of its reading time, but Death waits at most 1.2 s for it.
- While Death speaks the narration waits. When the words end the strip is empty for 0.3 s, then the newest line that
  came due goes up. Older ones that waited are not shown.
- A line that has waited for Death longer than its own reading time plus a second is over (the picture has moved on).

So a film's words are one track in practice: wherever Death speaks, write no narration you need read, and leave
Death's line room (its file length minus the 1.7 s echo) before the next narration line.

A line can name its own tag: `captions.show(text, since, tag)`, `pace.want(text, tag)`, and a third value in a
`captionTrack` row, `[time, line, tag]`. `''` shows the line with no tag (level 1's real world, before the vision);
left out, the tag stays as it was. A line that waited for Death goes up under its own tag, not the one before it.

Measured on 13 Dec, in real time, on the line times the film gives (level 1's opening with the boy, 38.9 s): the
four real-world lines show with no tag at 0.1 s, 4.0 s, 10.0 s and 12.2 s. Death waits for the crack line to be
read and speaks at 14.4 s and 18.7 s, then "No one leaves." at 23.3 s. Under the Premonition tag come the roof rib
at 26.6 s and the bearing at 30.7 s; Death at 32.7 s and 35.0 s; "And you. All of it from one pebble." at 37.0 s.
Six vision lines never show: the bolt, the power cut, the cross brace, "You two are trapped", the handrail (on the
edge: it had waited 3.1 s for Death and its limit is 3.08 s) and "Your partner.". The kitchen film shows "11:14 PM.
The cafe kitchen." and then Death's three lines.

## Menu

`src/ui/ui-sounds.js` (loaded by `src/main.js`, nothing waits for it): a tick as the selection moves, a press when
something is chosen. It has its own tiny player, because the menu page does not load the game's sound engine.

## Rules it keeps

- Realistic: a handheld camera in a real building. Full shake is about 2 degrees and 3.6 cm. No cartoon squash, no gore.
- Bloom is not touched (one setting, `BLOOM` in `src/engine/post.js`). The vignette, colour split, flash, streak and
  grain surge live in the grade pass and are zero at rest.
- Every sound is a recording (CREDITS.md, "Game feel" and "The lift"). Where there are several takes, the same one never plays twice
  running, and each plays at a slightly different pitch.
- Reduced motion (the menu setting or the system one): no shake, kicks, step bob, freeze, slow motion or streaks.
  Sound, light and the cards' words stay.

## Testing

- `juice.manual = true`, then `juice.step(dt)` each frame, for frame-by-frame checks (otherwise it runs on real time).
- `window.__juice.state` shows what is on the camera now; `window.__game.feel()` is the level's watcher.
- The key press on a prompt belongs to the level's answer for 8 frames, not for a time, so a slow test still sees it.
- The camera's springs (the kick, the lens, the step's dip and roll) are stepped a 60th of a second at a time at most.
  Stepped whole, a frame longer than about 40 ms (a hitch, a slow laptop, a software-drawn test page) blew them up and
  the picture went black. Keep any new spring inside `springs(dt)`.

## Where it comes from

- Squirrel Eiserloh, "Math for Game Programmers: Juicing Your Cameras With Math" (GDC 2016): shake = trauma squared, smooth noise, mostly rotation. https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing
- Jan Willem Nijman (Vlambeer), "The Art of Screenshake" (2013): camera kick, a few frames of freeze on a hit, bigger sound.
- Martin Jonasson and Petri Purho, "Juice It or Lose It" (2012): easing and sound on everything that moves. https://gdcvault.com/play/1016487/Juice-It-or-Lose
- Steve Swink, "Game Feel" (2008): the response to the player's own input comes first.
- Hit-stop lengths: 0.03 to 0.09 s here; studies put the pleasant range for 3D action at about 0.1 to 0.2 s and practitioners at 0.04 to 0.06 s. https://www.scitepress.org/Papers/2024/124614/124614.pdf
