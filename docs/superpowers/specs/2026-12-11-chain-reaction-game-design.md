# Chain reaction game: one-page design

Working title: **Knock-on**. Status: superseded on 11 Dec 2026 by Sam's own storyline. See 2026-12-11-the-design-story-review.md, section 10.

## Intent

Jam theme: "Small beginnings. Something small sets something bigger in motion."
Sam's direction (11 Dec 2026): a game where one tiny thing triggers an escalating chain of freak accidents, in the spirit of disaster-chain thrillers.
This is an original concept. It uses no film names, characters, scenes or likenesses.

## The game in one line

You are Fate. You get one tiny touch per attempt. Everything after that is the chain.

## Core loop (about 20 seconds per attempt)

1. **Read the scene.** A fixed-camera diorama plays on a short loop: people on routines, props that each do one clear thing (a ladder tips, a hose sprays, a dog bolts, a cable sparks).
2. **Touch once.** Pick one small object and the moment to nudge it. That is your only input.
3. **Watch.** Hands off. Each object that gets hit sets off the next one. The camera pulls back as the chain grows.
4. **Score.** Score = number of links x (size of the biggest thing moved / size of the thing you touched). Starting with a loose screw and ending with a crane beats starting with a wheelbarrow and ending with the same crane.
5. **Retry instantly.** One key or tap restarts in under a second. The same touch at the same moment always gives the same result, so players learn the scene and hunt for a better start.

Each scene has three medals: reach the big finish, take the whole scene, and do it from the smallest object in the scene.

## Why it fits the theme

The small beginning is the only thing the player does, and the score directly rewards making it smaller.

## Why it should be hard to put down

Short runs, instant restart, visible near misses ("the paint tin stopped a hand's width from the lever"), and many valid chains per scene so there is always a better one to find.

## Scope for 48 hours

- 3 scenes, each bigger than the last: a kitchen, a street corner, a building site. A fourth (fairground) only if time allows.
- About 12 to 15 reactive props per scene, 4 to 5 routine characters.
- Title screen, scene select with medals, results screen, sound and music.
- Mouse or touch only. One input.

## Goals, non-goals, anti-goals

- Goals: readable in 10 seconds by a judge, playable in a browser, complete and polished over large.
- Non-goals: story, dialogue, a level editor, online leaderboards.
- Anti-goals: random outcomes the player cannot learn from; gore; anything that copies a film.

## Approaches considered

1. **One touch in a living scene (recommended).** As above. Least interface to build, fastest restart, strongest fit to the theme.
2. **Set up, then trigger.** Place and tilt objects first, then release one marble. More creative freedom, but it needs a placement editor and plays like the many existing contraption builders.
3. **Break the chain.** You see the accident as a vision, time rewinds, and you remove one small link to save someone. Fate then reroutes through a longer chain. Closest to the source of inspiration, but every chain is hand-authored and rerouting triples the content.

## How it gets built (my calls, engine not chosen yet)

- **Scripted reactions, not free physics.** Each prop has a trigger area and one authored reaction. This keeps results repeatable and tunable in a weekend. Physics is only for debris and dressing.
- **Fixed camera diorama**, 2D side view or low-poly 3D depending on the engine decision.
- **Tone: cartoon slapstick.** People dive clear, get soaked or get a pie in the face. Nobody dies on screen. One unlucky recurring character ties the scenes together. This keeps it judge-friendly and far from any film.

## Known close games (from my own knowledge, not a fresh search)

- Death Coming (2017): you trigger accidents in dioramas, but with many clicks and a kill count. Ours is one touch and scores the size ratio.
- The Incredible Machine and Crazy Machines: contraption builders. Approach 2 would sit close to these.

## Open decisions for Sam

1. Which approach: 1, 2 or 3.
2. Tone: slapstick with no deaths (my call) or dark comedy where the accidents are fatal.
3. Engine: being assessed separately.

## Left to the builder

Prop list per scene, exact scoring numbers, art style, audio.
