# Credits and disclosure

This file lists every outside resource in the game, as the jam rules ask (rules 5 and 6).
Raw downloads are kept out of the repository in `assets-src/`. The files in `public/` are our optimised copies:
meshes simplified and compressed, textures resized and converted.

## 3D models from Sketchfab (CC BY 4.0, credit required)

Licence: https://creativecommons.org/licenses/by/4.0/

| Model | Author | Source | Used as |
|---|---|---|---|
| Hanging Pot Rack | marcusys | https://sketchfab.com/3d-models/hanging-pot-rack-d5dd65f6e88442dca5b49229f724f6c0 | `pot_rack` |
| 3DDecember 2021 - Copper Pots and Pans | Jack Kelly | https://sketchfab.com/3d-models/3ddecember-2021-copper-pots-and-pans-851f78fc9a994cd5a1c392ce28c9e414 | `copper_pots` |
| Toaster | Artem P | https://sketchfab.com/3d-models/toaster-0dd620043178479db6752ab103b1e04e | `toaster` |
| Power strip extension lead | Sousinho | https://sketchfab.com/3d-models/power-strip-extension-lead-2180b1f7b55b433285cbe08181a9e88a | `power_strip` |
| Vintage Cast Iron Skillet (Frying Pan) | Saksham Tale | https://sketchfab.com/3d-models/vintage-cast-iron-skillet-frying-pan-68b611b836ac4a77a2b5e0a54a10b8aa | `skillet` |
| Commercial Coffee Machine | M.Reslan | https://sketchfab.com/3d-models/commercial-coffee-machine-bab05bc7805d4b0dbc2cdcbb48441956 | `coffee_machine` |
| French Door Refrigerator - Stainless | Smokahontas | https://sketchfab.com/3d-models/french-door-refrigerator-stainless-ebe62ed6dd9b446a9c9b7d7d6a8086e7 | `fridge` |
| Kitchen Utensils | Nicolai Kilstrup | https://sketchfab.com/3d-models/kitchen-utensils-4373130bc33c442eb5ed4a0bca818eaf | `utensils` |
| Commercial Electric Range | Syrus_Michaels | https://sketchfab.com/3d-models/commercial-electric-range-20b3415e5d4e475799a65399d10f7e6f | `range` |
| Old Flat Top Grill – Commercial Burger Griddle | #YouKatta | https://sketchfab.com/3d-models/old-flat-top-grill-commercial-burger-griddle-950244e7f5944f72a45b602746519f91 | `flat_grill` |
| Filthy Metal Sink - 4096px² | Mark Peters | https://sketchfab.com/3d-models/filthy-metal-sink-4096px2-dcd2b91f54014e95bd488e12f0d54d61 | `metal_sink` |
| Stainless Steel Shelving Restaurant Equipment | jimbogies | https://sketchfab.com/3d-models/stainless-steel-shelving-restaurant-equipment-01addf6c21304a26a9634cbf725230ef | `steel_shelving` |

## 3D models, textures and HDRIs from Poly Haven (CC0, public domain)

https://polyhaven.com , licence https://polyhaven.com/license

Models: brass_pan_01, brass_pot_01, brass_pot_02, pot_enamel_01, wooden_cutting_board, CoffeeCart_01, vintage_electric_kettle,
vintage_microwave, steel_frame_shelves_01, steel_frame_shelves_03, worn_metal_rack, industrial_storage_cart, metal_stool_01,
hanging_industrial_lamp, caged_hanging_light, industrial_wall_sconce, mounted_fluorescent_lights, utility_box_01, power_box_01,
modular_airduct_rectangular_01, wine_bottles_01, tea_set_01, metal_jug, wooden_bowl_01, potted_plant_02, metal_trash_can,
plastic_crate_01, wall_clock, fire_alarm, korean_fire_extinguisher_01, CashRegister_01, croissant, wooden_spoon,
modular_industrial_pipes_01, exterior_aircon_unit, bar_chair_round_01, WetFloorSign_01, cardboard_box_01, jug_01, brass_goblets,
modular_urban_apartments_facade, modular_factory_facade, street_lamp_01.

Textures: granite_tile, long_white_tiles, metal_plate_02, rubber_tiles.

HDRIs: warm_restaurant_night, shanghai_bund, hansaplatz.

The street seen through the kitchen window is cut from the panorama hansaplatz (a city street at night).

## Textures from ambientCG (CC0, public domain)

https://ambientcg.com , licence https://docs.ambientcg.com/license/

Marble016, Marble023.

## Code libraries

| Library | Licence | Use |
|---|---|---|
| three.js | MIT | Rendering in the browser |
| Rapier (@dimforge/rapier3d-compat) | Apache 2.0 | Physics and the character controller |
| Vite | MIT | Dev server and build |
| glTF Transform | MIT | Shrinking models for the web (build step only) |
| Blender | GPL (tool only, not shipped) | Building, texturing and rendering the rooms |

## AI disclosure

Tools used: Claude (Anthropic), through Claude Code.

| Part of the game | AI involvement |
|---|---|
| Story and mission design | Sam wrote the storyline and directed every change. Claude reviewed it, proposed edits and wrote up the design documents. |
| Code (game, asset pipeline, Blender scene scripts) | Written by Claude under Sam's direction. |
| Reference images for the look of each room | Supplied by Sam as AI-generated concept images. They are references only and are not in the game. |
| 3D models and textures | Not AI-generated. They are the third-party assets credited above. |
| Scene layout, lighting and materials | Written as Blender and three.js code by Claude under Sam's direction. |

This table is updated as the game grows. Music, voices and writing will be added here when they exist.

## Characters and animation

| Asset | Author | Licence | Source | Used as |
|---|---|---|---|---|
| Rocketbox avatars (Male_Adult_17 and look-dev options) and in-place clips (idle_neutral_01, walk_neutral_01, run_slow_01) | Microsoft | MIT | https://github.com/microsoft/Microsoft-Rocketbox | `public/characters/temp.glb` stand-in; option renders |
| Riya-Realistic girl (look-dev option) | giyas3dartist | Fab Standard License | https://www.fab.com/listings/40fcda7b-ca5b-4d0a-a8d1-eef4d79867e7 | option render only |
| Scanned rigged man Eric (look-dev option) | 1-3D.com | CC BY 4.0 | https://sketchfab.com/3d-models/scanned-rigged-man-eric-d9ee4f1001af42c0a071a390ba187287 | option render only |
| Just man (look-dev option) | vrimen | CC BY 4.0 | https://sketchfab.com/3d-models/just-man-e77a26778dc14b3c8f4838fe6a827dc3 | option render only |

The `reach` clip is keyed by hand in `tools/blender/export_character.py`.
