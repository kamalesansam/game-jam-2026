# 1. Overview and quick start

## The game

| | |
|---|---|
| Title | **By a Thread** (package name `by-a-thread`, version 0.1.0) |
| Genre | Third-person, cinematic chain-reaction rescue game in the spirit of the Final Destination films, kept original (plagiarism disqualifies) |
| Platform | Web browser (desktop Chrome first). Judges open a link. Keyboard and mouse. |
| Look | Rainy night noir, ultra realistic: wet reflective floors, blue, red and copper accents, real scanned people. Never cartoon. |
| Engine | three.js 0.171 + Blender (rooms built, lit and baked in Blender from Python scripts) + Jolt Physics + Recast Navigation, bundled with Vite 6 |
| Repo | https://github.com/kamalesansam/game-jam-2026 (public, default branch `main`) |
| Sam's folder | `/Users/apple/Downloads/Game Jam` on Sam's Mac (`Sams-Macciee-3`), the checkout that `npm run dev` serves on port 5173 |

## The jam

- **Game Jam Hyderabad 2026**, 48 hours, from about 15:00 IST on 11 Dec 2026 to about 15:00 IST on 13 Dec 2026.
- **Theme: SMALL BEGINNINGS.** "Something small sets something bigger in motion. It could be a character, an object, an idea or a single action. Make that small beginning central to how your game plays." Here: a 1.6 cm pebble under a bolt brings down a skywalk, a bead of water on a cold pipe kills Grace, and so on.
- **Rules that shape the work** (from Sam's rules PDF):
  - Rule 9: suitable for a public showcase. No excessive gore, no unauthorised personal information. Nothing ever touches anyone on screen; deaths cut away to a red death card.
  - Rule 6: content made with AI must be disclosed (kept in `CREDITS.md`).
  - Rules 5 and 6: every outside resource credited (`CREDITS.md`).
  - Plagiarism disqualifies. Creativity is 25% of the score. A small finished game beats a big unfinished one.

## The team

- **Sam** (GitHub `kamalesansam`): project owner, writes the story, directs everything, approves every look. Works in IST.
- **t4nu / Tanu** (GitHub `tx4nu`): Sam's teammate, also building with Claude sessions in the same repo (branches `tx4nu-*`). Made the current lead models and a voice/caption system. See 04-threads.md and 07.
- "Sam" and "Tanu" are also the names of the two playable leads (real people's names: Rule 9 bans unauthorised personal information, so make sure both have agreed; this was flagged and never formally recorded).

## The story in brief

1. 11:10:51 PM, 24th floor of a city office tower. Everyone still inside after 11 must cross a glass skywalk to the night exit in the east tower.
2. **Opening premonition film** (about 60 s, 27 to 36 shots, FD style): a gust, a pebble under a bolt, a hairline crack, the bolt shears, and link by link the span fails. Four strangers die one by one (light strip, cross brace, handrail, roof rib), then your partner, then you. Each death: slow motion, then a red death card. The four named people (Grace, Joel, Frank, Claire) scramble back to the west landing on their own.
3. Snap back to 11:10:51. **Level 1, the skywalk:** escape alive in nine seconds (hold the door, get through before the handrail).
4. Aftermath. Each stranger's death rhymed with how one of the four will die. Death keeps the order: **Grace, Joel, Frank, Claire**.
5. **The tower hunt (newest design, 12 Dec):** each round opens with a short HINT film of fragments, not the whole chain. You ride the lift between floors 3 (car park, Frank), 15 (cafe kitchen, Grace), 21 (gym, Joel) and 29 (studio, Claire), inspect things, work out who dies first and how, and stop it before the time. A miss plays the full chain as a film, then the round restarts. 24 is the skywalk's west landing, the finale.
6. **Level 6, the west landing:** each lead sees the other's death; break both chains; take the pebble out. Ending under the cafe awning.

Full design: `reference/specs/2026-12-12-levels-deaths-and-chains.md` (levels, every death, shot lists) and `10-tower-hunt-design.md` (newest structure). Where they disagree, file 10 is newer.

## Quick start (on any Mac or PC)

```bash
git clone https://github.com/kamalesansam/game-jam-2026.git
cd game-jam-2026
npm install
npm run dev
```

Open http://localhost:5173 in Chrome. The home screen loads; **New game** starts level 1 (the skywalk). Direct pages:

| URL | What |
|---|---|
| `/` | Home screen, live lobby, menus, then the kitchen (level 2) when you pick it |
| `/?all` | Home screen with every built level unlocked |
| `/?level=2` | Straight to the kitchen |
| `/skywalk.html?play` | Level 1 with its opening film. `?live` skips the film, `?view` orbits the empty skywalk, `?stats` shows frame time |
| `/premo.html` | Grace's premonition film, played live in the kitchen |
| `/premo-room.html?room=gym` (or `carpark`, `studio`) | Preview premonitions on the parked rooms |
| `/room.html?room=gym&view=hero` | Look around any baked room as the game draws it |

Notes: the first load is heavy (about 300 MB of character textures; Sam asked for full-size textures). Expect 10 to 60 s on first load.

## On Sam's Mac specifically

```bash
cd "/Users/apple/Downloads/Game Jam"
npm run dev
```

Keep the Mac awake during the jam (a sleep once took every session offline and lost work):

```bash
caffeinate -dims
```
