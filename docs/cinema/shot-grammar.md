# Shot grammar for the premonitions

How the premonitions and hint visions are cut and shot. Taken from a frame-by-frame study of a reference title
sequence the owner chose (89 s, 42 shots; every frame measured at 12 per second for motion, brightness and whether the
middle of the frame moves more than the edges, which marks a push-in or zoom). We borrow its technique only: none of its
shots, objects, look or content.

## What the measurements show

| | Reference |
| --- | --- |
| Shots | 42 in 89 s, 2.1 s average |
| Hold shots | 2 to 9 s, frame-to-frame motion 3 to 12 (out of 255) |
| Burst shots | 0.25 to 1.0 s, motion 25 to 76: three to eight times the holds |
| Pattern | almost every hold is followed by a burst, and every burst lands in a hold |
| Zoom/push | in 70% of holds the middle of the frame moves 2 to 8 times more than the edges: a slow push-in or zoom on the subject |
| Flash frames | 1 to 2 frames of near white on the hardest cuts (about every 15 s) |
| Darkness | a 1 to 2 s near-black, near-still frame before the biggest event |

## Premonition or hint

Only level 1 has a full premonition: the whole accident, deaths and all, cut to the rules below. Every later level
opens on a **hint**: the same grammar, but only the small things that will start it, in the order they go wrong, and
it stops on the thing to watch before anyone is hurt. No kill shot, no freeze on a face, no death card. A death is
only ever seen in play, when the save fails (owner, 12 Dec). Rules 2, 3 and 10 are for level 1's premonition and for
deaths in play; a hint uses the rest.

## The rules

1. **Object first.** The thing that kills is introduced before the person, alone in frame, small or far, drifting
   slowly. The audience learns to fear the object.
2. **Real speed for the kill.** The killing object travels at its true speed (free fall, a spring, a swing): 0.2 to 0.4 s
   of screen time, often toward the lens or across it. Never slowed on the way in.
3. **Snap to near-freeze at the instant before contact.** The chain clock drops from 100% to 3 to 5% in one frame and
   holds 1 to 1.5 s. The camera keeps moving through the freeze (a slow push-in or orbit), so the frame lives while time
   stops. We cut before contact: no gore, no wound, ever.
4. **Bursts between holds.** Chains of cause play in short cuts of 0.3 to 0.45 s at 100 to 130% speed, each cut on the
   motion, with a few degrees of roll turning the frame. Never two holds in a row, never more than three bursts in a row.
5. **Slow-motion has a shape.** Inside one shot, speed ramps: real speed, then a fast ease into slow motion
   (`speed: [[0,0],[0.33,0.86],[0.45,0.95],[1,1]]` = 86% of the action in the first third, the rest held).
6. **Push in on holds, pull out to reveal.** Holds creep in (a zoom of +10 to +35 mm, or a dolly) toward the subject.
   A pull-out is used only to reveal what something is attached to, or at the end, out of the seer's eye.
7. **Breathe before the big one.** A wide, dark, nearly still shot of about 1 s right before the kill. The sound drops.
8. **Punctuate the hardest cuts** with a white flash of 2 to 3 frames (`flash: 0.08`), at most three per film.
9. **End inside the seer.** The last frame of the vision is held and pulled straight back into the lead's eye with a
   radial motion blur and a glitch: the picture streaks along the rays from the eye, bands of it slide sideways, the
   colours part, a little static. Nothing turns: no spin in the picture and no roll on the camera (owner, 12 Dec).
   Under it the camera flies back out of that eye and ends on the lead's face (`warp`, about 1.1 s).
10. **Faces react, if the rig allows.** In the freeze, the victim's face is the subject: eyes wide, brows up, mouth
    opening to scream. When the person almost escapes (the last-moment turn), a short gasp, not a full scream.

## Engine fields (src/cinema/cinema.js)

`speed` (time ramp), `zoom` and `zoomIn` (lens ramp), `move` (camera ease), `roll`, `orbit`, `flash`, `start` and
`warp`. The warp itself is a pass in src/engine/post.js that only runs during the last shot of a film.
