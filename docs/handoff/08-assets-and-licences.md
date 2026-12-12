# 8. Assets, licences and the AI disclosure

The full, authoritative list is `CREDITS.md` in the repo (a copy is in `reference/CREDITS.md`). Keep it current with every new asset: the jam rules (5 and 6) require it.

## Where things come from

| Source | Licence | Used for |
|---|---|---|
| Sketchfab | CC BY 4.0 (credit required) | ~38 props: pot rack, copper pans, toaster, power strip, skillet, coffee machine, fridge, range, grill, sink, shelving; gym machines, barbell, ring light; studio tap, blind, hoist, sofa, coaster; car park van, barrier, chock, trolley, booth, sign; city skyline backdrop |
| Renderpeople (via Sketchfab) | CC BY 4.0 | Grace (Claudia Rigged 002), Joel (Nathan Animated 003), Claire (Carla Rigged 001); earlier Sam (Manuel Animated 001) |
| Microsoft Rocketbox | MIT | Stand-in skeleton every character shares, Frank, strangers, crowd, early clips |
| Mixamo | Adobe's free Mixamo terms (use in projects allowed, no redistribution of raw files) | Walk, stroll, jog clips (raw FBX kept out of git) |
| Poly Haven | CC0 | ~60 models, 12 textures, 4 HDRIs (hansaplatz street outside the kitchen) |
| ambientCG | CC0 | Marble textures |
| Fab | Fab Standard License (personal) | Tanu passes 1 to 3 (NoEdge free rigged female; BOXTANK2025 "Modern Female: Cat Girl"). **Current Tanu is t4nu's Sky**, so check which Fab parts, if any, remain in shipped files |
| HAIRLINE reference pack (Sam's) | Team's own | Character sheets (Sam, Sky, NPCs), maps, props, materials. Its NPC sheets were made with OpenAI ImageGen (per the pack) |
| t4nu's HAIRLINE Game Models | Team's own (MakeHuman CC0 head and skin) | Current leads `sam.glb`, `tanu.glb` |
| ElevenLabs (t4nu's branch) | ElevenLabs terms | Character voices, disclosed in t4nu's CREDITS |
| Libraries | three.js MIT, Jolt MIT, Recast MIT/zlib, meshoptimizer MIT, Vite MIT, glTF Transform MIT | |
| Blender | GPL, tool only | Building, baking, rendering |
| Fonts | Barlow (SIL OFL), check `public/fonts/` | Menus |

## Things to sort before submission
- **Fab Standard License files in a public repo**: Fab's licence generally doesn't allow redistributing source files. If any shipped GLB still contains Fab content, either remove it or keep the repo private and ship only the built game. Not verified which files still do.
- **CC BY credits in the game itself**: add a Credits screen listing every CC BY author, not only `CREDITS.md`.
- **AI disclosure** (Rule 6) to update in `CREDITS.md`: code by Claude (Claude Code); design docs co-written with Claude; reference/concept images AI-generated (not in the game); HAIRLINE NPC sheets via OpenAI ImageGen; voices via ElevenLabs (when merged); any music if ACE-Step is used.
- **Internet note**: solo works offline once loaded. Say so in the README.
