# Lobby avatar

## Goal
The player's lead stands in the main lobby (the home screen), inside the skywalk, as a real Blender render.
It serves the first impression: the jury sees who they play before they read a word.

## Phone, 390 px
The game needs a keyboard and a mouse, so `src/main.js` already covers the page with "By a Thread needs a keyboard and a mouse" under 900 px. The lobby must still hold together behind it and at tablet widths.

At rest, top to bottom: the header (lead name, mission count, saved count); the lobby picture fitted to the screen height and slid sideways so the lead is centred, head and chest visible in the top half; the tiles in two columns from about half way down (the banner spans both); the mark at the bottom.
On tap: a tile opens its screen. The picture does not move.

## Laptop, 1280 px
The header and ticker stay as they are. The hub keeps its banner and four tiles in the left two columns. The third column holds one thing: a strip at the top with the lead's name, the role line, and a "Change lead" control. Under the strip the column is empty, because the lead stands there in the picture, feet on the wet floor, with the red 11:11 clock between the tiles and the lead's head. The picture is 21:9. It is fitted to the viewport height and slid sideways so that the lead's x (0.76 of the picture) lands 66% of the way across the third column; the slide is clamped so the picture always covers the viewport. On every other screen the same picture shows blurred and dimmed behind the panels.

## Content
Strings:
- Strip, first line: `Sam` or `Tanu`
- Strip, second line: `Sees the thread in missions 1 and 3` (Sam) or `Sees the thread in missions 2 and 4` (Tanu)
- Strip control: `Change lead` (opens "Who are you")
- Alt text, Sam: `Sam stands in the glass skywalk at night. Rain runs down the windows. A red clock on the far wall reads 11:11.`
- Alt text, Tanu: `Tanu stands in the glass skywalk at night. Rain runs down the windows. A red clock on the far wall reads 11:11.`

Pictures, all rendered by `tools/blender/lobby.py` into `public/home/lobby/`:
- `lobby-sam-2520.avif`, `lobby-sam-2520.jpg`, `lobby-sam-1680.avif`, `lobby-sam-1680.jpg`
- `lobby-tanu-2520.avif`, `lobby-tanu-2520.jpg`, `lobby-tanu-1680.avif`, `lobby-tanu-1680.jpg`
- `lobby-sam-blur.jpg`, `lobby-tanu-blur.jpg` (420 x 180, blurred, for loading and for the screens behind the home screen)
- `lobby.json` (frame size, the lead's x, feet y and head y per lead, the clock's box, camera)

People: Sam is look option 5, the scan "Eric" by 1-3D.com (CC BY 4.0). Tanu is look option 5, "Riya" by giyas3dartist (Fab Standard License). Both stand in until Sam picks the final pair.

## Motion
1. Lead swap. Trigger: the lead changes and the home screen shows. The two pictures crossfade, opacity only, 400 ms on `--ease-standard`. Reduced motion: a cut.
2. Home to another screen and back. The sharp picture crossfades with the blurred one, opacity only, 400 ms. Reduced motion: a cut.
3. The blurred layer keeps the slow drift it already has (transform only, 26 s, alternate). The sharp lobby picture never drifts, so the lead stays planted. Reduced motion: no drift.

Nothing else moves.

## Data and states
Input: `state.lead` (`sam` or `tanu`), kept in `localStorage` under `bat.lead` with an in-memory fallback.
- Loading: the blurred thumbnail shows at once in the same box. The sharp picture fades in when it has decoded. No layout shift. No spinner.
- Error: if the sharp picture fails, the blurred thumbnail stays. If that fails too, the dark neutral shows. The menu works either way.
- Slow network: text and tiles first. The picture follows.
- Empty, offline, no results, permission denied, validation, success: not applicable. The lobby picture takes no input and sends nothing.

## Budget
JS: 2 KB gz. Images: the lobby picture is at most 350 KB at 1680 wide and at most 650 KB at 2520 wide (AVIF). Only the chosen lead's picture loads on first view. The other loads when "Who are you" opens.

## Acceptance criteria
1. On the home screen the chosen lead stands full body with both feet visible on the wet floor, inside the third column, and no tile, strip, header line or key hint covers any part of the lead, at 1280 x 720, 1472 x 828, 1920 x 1080, 1440 x 789, 1366 x 657 and 1280 x 609. (B1, A5)
2. The lead is posed naturally: weight on one leg, arms relaxed, head turned. No T-pose and no A-pose. The lead is lit by the scene and has a real reflection on the wet floor, because the lead is rendered inside the scene and not pasted on. (A5)
3. The red 11:11 clock is fully visible between the tiles and the lead's head at 1280 x 720 and 1920 x 1080. (A5)
4. Choosing Tanu in "Who are you" and going back to the home screen shows Tanu in the lobby, and the header name follows. (F1)
5. Text over the picture passes AA contrast on the home screen and on Settings. (E3)
6. At 390 px there is no horizontal scroll and the lead's head and chest are visible above the tiles. (B2)
7. With less motion on, there is no crossfade and no drift. (D2)
8. `window.__home.show`, `hide`, `pause` and `resume` still work, the mission still starts from the menu, and Resume carries on in one step by calling `window.__game.mission.pause(false)` and `window.__game.play.input.lock()`. (F1)
9. First view loads one lobby picture of at most 650 KB. (C2)

## Out of scope
A live 3D avatar with an idle animation, because the chosen looks have no game rig yet. A moving rain layer. The final lead picks, which the avatar thread owns.

## Decisions taken
- The lead is rendered into the scene, one full frame per lead. A cut-out pasted over a backdrop would lose the contact shadow, the floor reflection and the haze.
- The picture is 21:9 and fitted to height, so a wide, short laptop window never crops the lead's head.
- The home screen picture is sharp and still. Only the blurred copy behind other screens drifts.

## Owner decisions and exceptions
- 2026-12-11, Sam: "place the avatar in the main lobby". This spec.
- 2026-12-11, Sam: "i need very very clean but exactly the same UI like how i attached, generate it exactly the same" and "study the layout, thoroughly". The menus follow the structure of Sam's reference screens. Exception to rule 30: tile names, table heads and small labels are set in capitals as in the reference. If withdrawn, they return to sentence case.
- 2026-12-11, Sam, on the first menu pass: "u need to actually make a logo logo, like a symbol". The mark in `src/ui/emblem.js`.

## Locked (2026-12-12)
- Sam: "both these avaatars that are there rn look good only, dont touch them, justp ush the tiles layout and lock it".
- The live lobby and its two avatars (public/characters/sam.glb and tanu.glb, as shown live) are not to be changed by this thread.
- The home layout is locked: one menu column on the left (the start card, Continue with where you left off or New game, then Levels, Play together, Settings, How to play as plain rows), the lead on the right. Change it only if Sam asks.
- 2026-12-12, Sam: "lock it only for the lobby screen, keep the updated ones for the game". The lobby loads frozen copies in public/home/lobby/avatars/ (sam.glb and tanu.glb from commit 425a681, the versions Sam approved). The game keeps public/characters/, which other threads go on updating.
