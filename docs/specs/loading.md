# Loading screen

## Goal
From the first paint until the kitchen and the menu's first view are ready, the player sees one screen in the game's theme that shows real progress. It serves the first impression after deployment: no debug text, and no menu that starts a game that has not loaded.

## Phone, 390 px
At rest, top to bottom, centred on the dark neutral with nothing behind it: the mark, 248 px tall (30svh, held between 144 and 288 px), its four bars and its colon unlit, its red thread drawn still; 32 px under it the percentage, `0%`, 32 px; 12 px under that one line that says what is arriving. Side gutters are at least 16 px.
As loading goes: the bars fill from the bottom with the page colour, left to right, a quarter each. The colon lights at 50%. The number and the line change. Nothing scrolls and nothing can be tapped.
If nothing changes for 8 seconds, a second, smaller line appears under the first. After 45 seconds, or if the game fails, one button appears under the lines. The mark, the number and the first line do not move when these appear.
When loading is done the screen fades out over the menu and leaves the document.

## Laptop, 1280 px
The same single column, centred in the window. The mark is 216 px tall at 1280 x 720 and 248 px at 1512 x 826; the percentage is 40 px. At 1280 x 609 and 1024 x 600 the mark is 180 px and the button still fits under the lines. If the window is shorter than the content, the screen scrolls.

## Content
The mark: the same geometry as `src/ui/emblem.js`, drawn inline. Accessible name: `By a Thread`.

The line, in order of appearance:
- `Loading the game.` (first paint, before the game's code has arrived)
- `Loading the kitchen.` (the game has started, no model counted yet)
- `Loading the kitchen. 12 of 36 models.` (the numbers are the game's own)
- `Building the kitchen.` (every model is in; the room is still being put together)
- The game's own step names, shown as it sends them, with a full stop: today `Waking the people.`, `Setting the chain.`, `Almost there.`
- `Loading the lobby.` (the game is ready; the menu's fonts or pictures are still arriving, or the live lobby has not yet drawn its lead)
- `Ready.`

The second line:
- `Still loading. The files are large and the connection is slow.` (nothing has changed for 8 seconds)
- `This is taking a long time. You can open the menu and wait there.` (45 seconds), with the button `Open the menu`
- `This is taking a long time. Reloading can help if it has stopped.` (45 seconds, and the menu's own code has not arrived), with the button `Reload`

Failure: the first line becomes `The game did not load.` and the button is `Reload`.

For screen readers only: `Loading By a Thread.` at the start, then the percentage and the line at most once every 10%, for example `40 percent. Loading the kitchen. 22 of 36 models.`

## Motion
1. The bars fill. Trigger: progress. `transform: scaleY` from the bottom edge, 400 ms on `--ease-standard`. Reduced motion: a cut to the new height.
2. The colon lights at 50%. Opacity, 400 ms. Reduced motion: a cut.
3. The screen leaves. Trigger: everything is ready and the menu is drawn underneath. The full mark holds for 400 ms, then the screen fades, opacity only, 400 ms on `--ease-standard`. Reduced motion: no hold and a cut.
4. The button: hover `translateY(-1px)`, press `scale(0.98)`, 150 ms.

The red thread never moves. There is no spinner, shimmer, gradient, shadow or blur. The fill is the progress itself, so it has no pause control (WCAG 2.2.2 treats a loading indicator as essential).

## Data and states
Signals, all real. No timer moves the number, and it never goes down.

| Part | Signal | Share |
|---|---|---|
| Menu fonts | `document.fonts.load` for the chosen menu face at 400 and 600, then each FontFace's `status` (the title beside the mark is drawn lettering, not a face) | 3 |
| Lobby pictures | `/home/lobby/lobby.json`, then `lobby-empty-1680` and `lobby-<lead>-1680`, AVIF or JPEG as the browser picks | 4 |
| The game's code | the first sign of `src/main.js` running: text in `#hud-view`, or the first `bat:load` | 8 |
| Models | `n of total models` in `#hud-stats` | 35 |
| The kitchen is built | the first `bat:load` step after the last model | 25 |
| People and the chain | the remaining `bat:load` steps, equal shares | 25 |

`bat:load` is a window event from the game with `detail { done, total, label }`. If it never comes, the model count still moves the number and the rest arrives when `window.__game` exists. The game is ready when `window.__game` exists. The lead comes from `localStorage` key `bat.lead` (default `sam`), the typeface and "less motion" from `bat.settings`; both are read inside try and catch.

- Loading: this whole screen is the loading state (rule 39 exception, below). The unlit bars are the skeleton: the same shape as what fills them.
- Slow network: the mark and text paint from inline markup before any module arrives. After 8 seconds without a change the second line says so, and goes away when the number moves again.
- Too long: after 45 seconds one button opens the menu anyway. The menu already says "Still loading" if the player starts too early.
- Error: an uncaught error, an unhandled rejection or a script that cannot be fetched while loading shows `The game did not load.` and `Reload`. If the game still becomes ready, the screen carries on.
- A ready game is never held by the menu's own fonts and pictures for more than 4 seconds.
- The live lobby: the screen stays up until the lobby has drawn a frame with the lead standing in it, so the home screen never opens on a picture that the lobby then replaces, and the lead never arrives late. The menu passes that promise to `boot({ view })`. It is never waited for longer than 12 seconds; past that the menu opens on the lobby pictures, which show the same view, and the live lobby fades in over them. No WebGL, less motion or a failed load: nothing to wait for.
- Success: 100%, `Ready.`, then the fade.
- `?noboot`: the screen is hidden before first paint and removed; nothing is tracked.
- Empty, offline, no results, permission denied, validation: not applicable. The screen takes no input and sends nothing. Offline at start-up is the error state.

Keys: while the screen is up, key presses do not reach the menu or the game. Enter presses the button when there is one.

Layers, top to bottom: `#cursor` 40, `#boot` 35 (this screen), `#intro` 30, `#home` and `#begin` 20, then `#mission`, `#small`, `#hud` and the canvas.

Measured contrast: page on dark 14.79:1 (number, line). Second line, `color-mix(page 74%, dark)`, on dark 8.45:1. Button label, dark `#14151a` on accent, 3.94:1 (page on accent is 3.75:1), so the label is set at 24 px, where AA asks for 3:1. Focus ring, accent on dark, 3.94:1. Unlit bars, `color-mix(page 14%, dark)`, are decoration; the lit bars are 14.79:1.

## Budget
JS: 3 KB gz (`src/ui/loader.js`). Inline in `index.html`: 2 KB gz of markup, styles and script. Images: none. It adds no request of its own: the fonts and pictures it waits for are the ones the menu uses.

## Acceptance criteria
1. On a throttled connection the mark, `0%` and `Loading the game.` are painted before `src/main.js` has arrived, and the debug HUD text is never visible. (D3, B1)
2. The number only goes up, reaches 100 only when `window.__game` exists, and passes through intermediate values that match the game's own count. (D3, A4)
3. The red thread does not move at any point, and nothing animates except transform and opacity. (A1, C3, D4)
4. After 8 seconds without a change the second line appears; after 45 seconds `Open the menu` appears and opens the menu. (D3)
5. With a model request blocked, `The game did not load.` and a focused `Reload` button appear. (D3, E3)
6. With `?noboot` the screen is never painted and is gone from the document. (F1)
7. When loading is done the menu is on screen, `#boot` is gone from the document, and the console has no error from this screen. (F1, F2)
8. With reduced motion there is no fill transition and no fade. (D2)
9. At 390 x 844 there is no horizontal scroll, gutters are at least 16 px and the button is at least 48 px tall. (B2)
10. Every colour is a token or a `color-mix` of tokens, no text is under 12 px, and the percentage is in the UI face with tabular figures. (A2, A3)

## Out of scope
- Any change to the game's own files. The game team sends `bat:load`; this screen only listens.
- A message for a machine without WebGL. It gets the failure line.
- Loading screens between levels.
- The build setup. `vite build` needs `build.target: 'esnext'` for the game's top-level await; that file is not part of this section.

## Decisions taken
- The game is started by a dynamic `import('/src/main.js')` from `index.html`, not a static script tag. A production build then puts the game in its own file, so this screen and the menu arrive first (a few KB) and can show the game's code arriving. With a static tag the bundler runs the menu's code only after the game's top-level awaits finish, and this screen would sit still for the whole load.
- Shares are fixed by where the time goes on a slow line, measured on the kitchen: models 8.0 MB, the room shell and textures 12.6 MB, people and routing 6.2 MB. A single 7 MB file gives no signal while it arrives, so the number rests at 50% with `Building the kitchen.` and the 8 second line covers it.
- The second line follows what the player sees: it appears when the number and the line have not changed for 8 seconds.
- Only the readiness of the game moves the number to 100. A failed font or picture counts as arrived, so it cannot hold the screen.
- The button label is 24 px so that dark on the accent passes AA as large text. No colour outside the palette was added.
- The screen uses the typeface chosen in Settings, read before first paint. Barlow, the default, is declared inline and preloaded at weight 600, the face of the percentage.

## Owner decisions and exceptions
- 2026-12-12, owner: "make sure to add a loading animation similar to the theme, so after deployment it will load properly". Rule 39 (no full-page loaders) is set aside for this one screen at start-up. If withdrawn: the menu shows at once and each tile that needs the game shows a skeleton until `window.__game` exists.
- 2026-12-12, owner: "i dont want that thread animation, with that red light line on the screen". The mark's red thread is drawn still. Nothing red moves on this screen.
