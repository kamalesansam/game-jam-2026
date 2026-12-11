// Optimise raw third-party models into small web-ready GLBs under public/models.
// Raw files live in assets-src/ (not committed). Run: node tools/build-models.mjs [name ...]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bin = join(root, 'node_modules', '.bin', 'gltf-transform');
const out = join(root, 'public', 'models');
mkdirSync(out, { recursive: true });

const ph = (id) => join(root, 'assets-src', 'polyhaven', 'models', id, `${id}_1k.gltf`);
const sf = (file) => join(root, 'assets-src', 'sketchfab', file);

// [output name, source, max texture size, simplify ratio (1 = keep all), keep named nodes apart]
const MODELS = [
  // Sketchfab, CC BY 4.0
  ['toaster', sf('toaster.glb'), 1024, 1],
  ['power_strip', sf('power_strip_extension_lead.glb'), 1024, 1],
  ['skillet', sf('vintage_cast_iron_skillet_frying_pan.glb'), 1024, 0.5],
  ['coffee_machine', sf('commercial_coffee_machine.glb'), 1024, 0.45],
  ['pot_rack', sf('hanging_pot_rack.glb'), 1024, 0.45],
  ['copper_pots', sf('3ddecember_2021_-_copper_pots_and_pans.glb'), 1024, 0.4],
  ['fridge', sf('french_door_refrigerator_-_stainless.glb'), 1024, 1],
  ['utensils', sf('kitchen_utensils.glb'), 1024, 1, true],
  ['range', sf('commercial_electric_range.glb'), 1024, 1],
  ['flat_grill', sf('old_flat_top_grill__commercial_burger_griddle.glb'), 1024, 0.7],
  ['metal_sink', sf('filthy_metal_sink_-_4096px2.glb'), 1024, 0.6],
  ['steel_shelving', sf('stainless_steel_shelving_restaurant_equipment.glb'), 1024, 1],
  ['kitchen_set', sf('restaurant_kitchen_set_-_part_1.glb'), 1024, 0.6, true],
  // Poly Haven, CC0
  ...['wooden_cutting_board', 'brass_pan_01', 'brass_pot_01', 'brass_pot_02', 'steel_frame_shelves_03', 'worn_metal_rack']
    .map((id) => [id, ph(id), 1024, 1]),
  ['hanging_industrial_lamp', ph('hanging_industrial_lamp'), 1024, 0.6],
  ...['CoffeeCart_01', 'industrial_storage_cart'].map((id) => [id, ph(id), 1024, 0.5]),
  ['modular_urban_apartments_facade', ph('modular_urban_apartments_facade'), 1024, 0.08],
  ...['utility_box_01', 'wall_clock', 'fire_alarm', 'croissant', 'WetFloorSign_01', 'CashRegister_01'].map((id) => [id, ph(id), 512, 1]),
  ...['metal_jug', 'jug_01', 'wooden_spoon', 'vintage_microwave', 'metal_stool_01', 'bar_chair_round_01', 'wooden_bowl_01']
    .map((id) => [id, ph(id), 512, 0.5]),
  ...['pot_enamel_01', 'vintage_electric_kettle', 'industrial_wall_sconce', 'korean_fire_extinguisher_01', 'brass_goblets',
    'caged_hanging_light', 'power_box_01', 'wine_bottles_01', 'tea_set_01', 'plastic_crate_01', 'exterior_aircon_unit',
    'cardboard_box_01'].map((id) => [id, ph(id), 512, 0.35]),
  ...['potted_plant_02', 'street_lamp_01'].map((id) => [id, ph(id), 512, 0.25]),
  ...['metal_trash_can', 'modular_airduct_rectangular_01', 'modular_industrial_pipes_01', 'mounted_fluorescent_lights']
    .map((id) => [id, ph(id), 512, 0.5, true]),
  // Gym (mission 2). Sketchfab, CC BY 4.0, darkened by tools/blender/gym.py --retint
  ['treadmill', sf('treadmill_machine.glb'), 1024, 0.5],
  ['lat_pulldown', sf('gym_lat_pulldown_dark.glb'), 1024, 0.5],
  ['weight_room_set', sf('weight_room_set_1_dark.glb'), 1024, 0.5],
  ['dumbbell_rack', sf('dumbell_rack_dark.glb'), 1024, 0.08],
  ['flat_bench', sf('flat_bench_dark.glb'), 1024, 0.5],
  ['ring_light', sf('ring_light_dark.glb'), 1024, 0.6],
  ['track_spot', sf('218247_fuoco_lightstar_dark.glb'), 512, 0.6],
  ['exit_light', sf('low-poly_exit_light_ceiling_sign_light.glb'), 512, 1],
  ['barbell', sf('olympic_barbell_and_weights_dark.glb'), 1024, 0.4],
  ['medicine_ball', sf('basket_bullet_10_lb_dark.glb'), 512, 0.05],
  // Gym, Poly Haven CC0
  ...['modified_thermos', 'boombox', 'security_camera_01'].map((id) => [id, ph(id), 512, 0.6]),
  // Top-floor studio (mission 4). Sketchfab, CC BY 4.0; arc lamp and sprinkler cut to the parts the room uses
  ['boiling_tap', sf('boiling_water_tap.glb'), 512, 0.6],
  ['roller_blind', sf('blind_curtain.glb'), 512, 0.6],
  ['ice_bucket', sf('ice_bucket.glb'), 512, 0.5],
  ['chain_hoist', sf('chain_hoist_lite.glb'), 512, 0.05],
  ['arc_lamp', sf('arc_floor_lamp_clean.glb'), 512, 0.5],
  ['sprinkler', sf('sprinkler_head.glb'), 256, 0.5],
  ['leather_sofa', sf('black_leather_sofa.glb'), 512, 0.1],
  ['cork_coaster', sf('cork_coaster.glb'), 256, 0.5],
  // Studio, Poly Haven CC0
  ...['modern_coffee_table_02', 'office_notepads', 'mid_century_lounge_chair', 'pachira_aquatica_01', 'potted_plant_04',
    'metal_office_desk', 'desk_lamp_arm_01', 'modern_wooden_cabinet', 'horse_statue_01', 'industrial_pipe_lamp',
    'ceramic_vase_03'].map((id) => [id, ph(id), 1024, id === 'pachira_aquatica_01' ? 0.15 : 0.4]),
  // Car park (mission 3). Sketchfab, CC BY 4.0. sprinkler_pipe is one length cut out of Poly Haven's modular_pipes by tools/blender/carpark.py --extract
  ['delivery_van', sf('european_delivery_van.glb'), 1024, 1, true],
  ['boom_barrier', sf('automatic_boom_barriers.glb'), 512, 1],
  ['wheel_chock', sf('wheel_chock.glb'), 512, 1],
  ['shopping_trolley', sf('shopping_trolley.glb'), 512, 0.4],
  ['parking_booth', sf('securityparking_booth_-_game_asset.glb'), 1024, 1],
  ['sprinkler_pipe', sf('sprinkler_pipe.glb'), 256, 1],
  ['park_sign', sf('parking_sign.glb'), 512, 1],
  // Car park, Poly Haven CC0
  ...['covered_car', 'concrete_road_barrier', 'old_tyre', 'security_light', 'industrial_wall_lamp', 'Barrel_01', 'metal_tool_chest']
    .map((id) => [id, ph(id), 512, 0.4]),
];

const only = process.argv.slice(2);
let total = 0;
for (const [name, src, size, ratio, apart] of MODELS) {
  if (only.length && !only.includes(name)) continue;
  const dst = join(out, `${name}.glb`);
  if (!existsSync(src)) { console.log(`skip   ${name} (no source yet)`); continue; }
  if (existsSync(dst) && !only.length && !process.env.FORCE) { total += statSync(dst).size; continue; }
  const args = ['optimize', src, dst, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(size),
    '--join', 'true', '--join-named', apart ? 'false' : 'true', '--join-meshes', apart ? 'false' : 'true', '--palette', 'false', '--instance', 'false'];
  if (ratio < 1) args.push('--simplify', 'true', '--simplify-ratio', String(ratio), '--simplify-error', '0.002');
  else args.push('--simplify', 'false');
  try {
    execFileSync(bin, args, { stdio: 'pipe' });
    const kb = statSync(dst).size / 1024;
    total += kb * 1024;
    console.log(`built  ${name.padEnd(34)} ${kb.toFixed(0).padStart(6)} KB`);
  } catch (e) {
    console.log(`FAILED ${name}: ${String(e.stderr || e.message).split('\n').slice(-3).join(' ')}`);
  }
}
console.log(`public/models total ${(total / 1e6).toFixed(1)} MB`);
