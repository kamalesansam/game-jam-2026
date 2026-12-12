# Game feel ("juice")

One module, `src/engine/juice.js`, gives every level its feel. A page attaches it once; after that most of it happens
with no call at all, because it listens to the sound cues the levels already play.

## Put it on a page (three lines)

```js
import { juice } from './engine/juice.js';
juice.attach({ camera, post, scene });          // once, after makePost
play.update(dt * juice.scale);                  // hit-stop and slow motion reach the world through this
```

The tower moves between floors: call `juice.attach({ scene })` again with the floor's scene.

## What happens by itself

| When | What |
|---|---|
| a sound cue plays (`sound.play('bolt_shear')`, `collapse`, `tray_crash`, `glass_crack`, `arc_1`, `freeze` ...) | the camera shakes by how heavy it is; the heaviest also freeze the world for a few frames, add a low recorded hit and shake dust loose from above; sparks light the room for a frame; a death splits the lens colours for a moment. The table is `FEEL` in `juice.js`: add a line for a new cue. |
| the prompt finds a new thing | it wipes in from its accent bar, with a soft click |
| the prompt's key is pressed | the key cap dips, with a click |
| a tip, a card or a result changes | it rises and settles into place |

## What a level asks for

| Call | What it does |
|---|---|
| `juice.danger(k)` every frame, k 0 to 1 | heartbeat (57 to 133 a minute), the edges of the picture close in and lose a little colour, the clock ticks with the heart. Lets go by itself when the calls stop. |
| `juice.impact(k)` | something heavy landed: shake, freeze, low hit, dust |
| `juice.shake(k)` / `juice.kick(x, y, z, fov)` | add shake / knock the camera along its own axes |
| `juice.hitstop(seconds)` | the world stops for a few frames |
| `juice.slowmo({ scale, hold, out })`, `juice.slowmo(null)` | the world runs slow, then eases back / ends now |
| `juice.tense(seconds)` | a held breath (slowed whoosh, one heartbeat) for a level that slows its own clock |
| `juice.dust([x, y, z], { n, spread })` | a puff of dust where something came down |
| `juice.flash(k)` | a spark lit the room |

From a file that should not import it: `window.dispatchEvent(new CustomEvent('bat:juice', { detail: { do: 'impact', k: 0.6 } }))`.

Levels 1 and 2 keep their own watchers in `src/levels/skywalk-juice.js` and `src/missions/kitchen-juice.js` (the
heartbeat on the clock, the slow fall of the kitchen rack). Copy one for a new level.

## Rules it keeps

- Realistic: a handheld camera in a real building. Full shake is 1.3 degrees and 3 cm. No cartoon squash, no gore.
- Bloom is not touched (one setting, `BLOOM` in `src/engine/post.js`). The vignette, colour split and flash live in the grade pass and are zero at rest.
- Every sound is a recording (see CREDITS.md, "Game feel").
- Reduced motion (the menu setting or the system one): no shake, kicks, freeze or slow motion. Sound and a steady vignette stay.

## Where it comes from

- Squirrel Eiserloh, "Math for Game Programmers: Juicing Your Cameras With Math" (GDC 2016): shake = trauma squared, smooth noise, mostly rotation. https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing
- Jan Willem Nijman (Vlambeer), "The Art of Screenshake" (2013): camera kick, a few frames of freeze on a hit, bigger sound.
- Martin Jonasson and Petri Purho, "Juice It or Lose It" (2012): easing and sound on everything that moves. https://gdcvault.com/play/1016487/Juice-It-or-Lose
- Hit-stop lengths: 0.03 to 0.09 s here; studies put the pleasant range for 3D action at about 0.1 to 0.2 s and practitioners at 0.04 to 0.06 s. https://www.scitepress.org/Papers/2024/124614/124614.pdf
