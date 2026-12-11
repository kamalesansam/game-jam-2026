import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { prop, part, surface } from '../engine/assets.js';
import { rainGlass, rainFall } from '../engine/rain.js';

// The cafe kitchen, mission 1. Metres. +x east, +z south. Models: see CREDITS.md.
export const KITCHEN_MODELS = [
  'toaster', 'power_strip', 'skillet', 'coffee_machine', 'pot_rack', 'copper_pots', 'fridge',
  'wooden_cutting_board', 'brass_pan_01', 'brass_pot_01', 'brass_pot_02', 'pot_enamel_01', 'hanging_industrial_lamp',
  'steel_frame_shelves_03', 'worn_metal_rack', 'CoffeeCart_01', 'industrial_storage_cart', 'vintage_electric_kettle',
  'vintage_microwave', 'metal_stool_01', 'industrial_wall_sconce', 'utility_box_01', 'power_box_01', 'metal_jug',
  'wall_clock', 'fire_alarm', 'korean_fire_extinguisher_01', 'croissant', 'wooden_spoon', 'jug_01', 'brass_goblets',
  'wine_bottles_01', 'tea_set_01', 'wooden_bowl_01', 'potted_plant_02', 'metal_trash_can', 'plastic_crate_01',
  'modular_airduct_rectangular_01', 'modular_industrial_pipes_01', 'exterior_aircon_unit', 'cardboard_box_01',
  'mounted_fluorescent_lights', 'caged_hanging_light', 'modular_urban_apartments_facade', 'street_lamp_01',
];

export const ROOM = { w: 10, d: 8, h: 3.6 };
const WARM = 0xffa45c;
const COOL = 0x5b86e6;

export function buildKitchen() {
  const g = new THREE.Group();
  g.name = 'Cafe kitchen';
  const { w, d, h } = ROOM;
  const ticks = [];
  const add = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const mesh = (geo, mat, x, y, z, cast = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
  };

  // ---------- surfaces ----------
  const floorMat = surface('granite_tile', { repeat: [w / 2, d / 2], color: 0x1b1e23, roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.12 });
  floorMat.metalnessMap = null;
  const floor = mesh(new THREE.PlaneGeometry(w, d), floorMat, 0, 0, 0, false);
  floor.rotation.x = -Math.PI / 2;
  floor.geometry.setAttribute('uv2', floor.geometry.attributes.uv);

  const tile = (rx, ry) => { const m = surface('long_white_tiles', { repeat: [rx, ry], color: 0x4d5a63, roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.25 }); m.metalnessMap = null; return m; };
  const wallN = mesh(new THREE.PlaneGeometry(w, h), tile(w / 1.5, h / 1.5), 0, h / 2, -d / 2, false);
  const wallE = mesh(new THREE.PlaneGeometry(d, h), tile(d / 1.5, h / 1.5), w / 2, h / 2, 0, false); wallE.rotation.y = -Math.PI / 2;
  const wallW = mesh(new THREE.PlaneGeometry(d, h), tile(d / 1.5, h / 1.5), -w / 2, h / 2, 0, false); wallW.rotation.y = Math.PI / 2;
  const wallS = mesh(new THREE.PlaneGeometry(w, h), tile(w / 1.5, h / 1.5), 0, h / 2, d / 2, false); wallS.rotation.y = Math.PI;
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.95 });
  const ceil = mesh(new THREE.PlaneGeometry(w, d), ceilMat, 0, h, 0, false); ceil.rotation.x = Math.PI / 2;

  const steel = new THREE.MeshPhysicalMaterial({ color: 0x8e959c, metalness: 1, roughness: 0.32, envMapIntensity: 1.1 });
  const steelDark = new THREE.MeshPhysicalMaterial({ color: 0x4b5057, metalness: 1, roughness: 0.42, envMapIntensity: 1.0 });
  const blackPaint = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.6, metalness: 0.2 });
  const marble = surface('marble_black', { arm: false, repeat: [2.4, 0.9], color: 0xb8bcc4, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.6 });
  const rbox = (sx, sy, sz, r = 0.012) => new RoundedBoxGeometry(sx, sy, sz, 2, r);

  // ---------- window wall (north-west) with the alley outside ----------
  const WIN = { x: -2.7, y: 1.95, w: 3.6, h: 1.9 };
  // cut the wall: cover the opening's surroundings instead of cutting, by putting the window in front of a dark recess
  const recess = mesh(new THREE.PlaneGeometry(WIN.w, WIN.h), new THREE.MeshBasicMaterial({ color: 0x020305 }), WIN.x, WIN.y, -d / 2 + 0.01, false);
  recess.receiveShadow = false;
  const alley = new THREE.Group();
  alley.position.set(WIN.x, 0, -d / 2 - 0.02);
  g.add(alley);
  // the alley is drawn on top of the recess plane through a window-sized portal: real geometry behind the wall plane
  wallN.visible = false;
  const wallPieces = [
    [w / 2 + (WIN.x - WIN.w / 2), h, (-w / 2 + (WIN.x - WIN.w / 2)) / 2, h / 2],                         // left of window
    [w / 2 - (WIN.x + WIN.w / 2), h, (w / 2 + (WIN.x + WIN.w / 2)) / 2, h / 2],                          // right of window
    [WIN.w, WIN.y - WIN.h / 2, WIN.x, (WIN.y - WIN.h / 2) / 2],                                          // below
    [WIN.w, h - (WIN.y + WIN.h / 2), WIN.x, (h + WIN.y + WIN.h / 2) / 2],                                // above
  ];
  for (const [pw, phh, px, py] of wallPieces) mesh(new THREE.PlaneGeometry(pw, phh), tile(pw / 1.5, phh / 1.5), px, py, -d / 2, false);
  recess.visible = false;
  // frame and mullions
  for (let i = 0; i <= 4; i++) mesh(rbox(0.06, WIN.h + 0.06, 0.1), blackPaint, WIN.x - WIN.w / 2 + (WIN.w / 4) * i, WIN.y, -d / 2 + 0.02);
  for (const dy of [-WIN.h / 2, 0.1, WIN.h / 2]) mesh(rbox(WIN.w + 0.06, 0.06, 0.1), blackPaint, WIN.x, WIN.y + dy, -d / 2 + 0.02);
  mesh(rbox(WIN.w + 0.2, 0.05, 0.22), steelDark, WIN.x, WIN.y - WIN.h / 2 - 0.03, -d / 2 + 0.09); // sill
  const glass = rainGlass(WIN.w, WIN.h, { color: 0x9fc0ff, density: 90 });
  glass.position.set(WIN.x, WIN.y, -d / 2 - 0.01);
  g.add(glass); ticks.push(glass.userData.tick);
  // outside: a brick facade across the alley, one lit window, a street lamp, falling rain
  const facade = prop('modular_urban_apartments_facade', { width: 26 });
  facade.position.set(1.5, -2.2, -5.2);
  alley.add(facade);
  facade.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.45).lerp(new THREE.Color(0x1c2a44), 0.35); } });
  const lamp = prop('street_lamp_01', { height: 3.6 });
  lamp.position.set(1.9, -0.4, -2.6);
  alley.add(lamp);
  const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(WARM).multiplyScalar(6) }));
  lampGlow.position.set(1.9, 3.0, -2.45);
  alley.add(lampGlow);
  const alleyLight = new THREE.PointLight(WARM, 2.2, 9, 2);
  alleyLight.position.set(1.9, 2.9, -2.4);
  alley.add(alleyLight);
  const alleyFill = new THREE.PointLight(COOL, 34, 22, 1.5);
  alleyFill.position.set(-2.5, 5, -2.5);
  alley.add(alleyFill);
  for (const [lx, ly] of [[-1.2, 2.4], [0.4, 0.9], [-0.2, 3.9]]) {
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc27a).multiplyScalar(1.3) }));
    lit.position.set(lx, ly, -4.6);
    alley.add(lit);
  }
  const ac = prop('exterior_aircon_unit', { width: 1.8 });
  ac.position.set(-1.2, 0.6, -4.5);
  alley.add(ac);
  const rain = rainFall({ count: 420, box: [8, 6, 3.6] });
  rain.position.set(0, -0.5, -2.2);
  alley.add(rain); ticks.push(rain.userData.tick);
  alley.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });

  // ---------- island ----------
  const ISL = { x: 0.2, z: 0.7, w: 4.0, d: 1.3, top: 0.92 };
  mesh(rbox(ISL.w - 0.12, ISL.top - 0.14, ISL.d - 0.12, 0.01), blackPaint, ISL.x, (ISL.top - 0.14) / 2 + 0.08, ISL.z);
  mesh(rbox(ISL.w - 0.2, 0.08, ISL.d - 0.2, 0.005), steelDark, ISL.x, 0.04, ISL.z);
  mesh(rbox(ISL.w, 0.06, ISL.d, 0.012), marble, ISL.x, ISL.top - 0.03, ISL.z);
  for (let i = 0; i < 5; i++) mesh(rbox(0.3, 0.014, 0.02, 0.005), steel, ISL.x - 1.6 + i * 0.8, 0.62, ISL.z + ISL.d / 2 - 0.05); // drawer pulls
  const T = ISL.top;

  const props = {};
  props.board = add(prop('wooden_cutting_board', { width: 0.62 }), ISL.x - 1.35, T, ISL.z + 0.22, 0.12);
  // the glass of iced water: built here, since it has to hold the bead that starts the chain
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdfeeff, roughness: 0.04, metalness: 0, transmission: 0, transparent: true, opacity: 0.28, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false });
  const tumbler = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.034, 0.15, 24, 1, true), glassMat);
  cup.position.y = 0.075;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 24), glassMat);
  base.position.y = 0.006;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.032, 0.1, 24), new THREE.MeshPhysicalMaterial({ color: 0x9fc4e8, roughness: 0.05, transparent: true, opacity: 0.35, envMapIntensity: 1.6 }));
  water.position.y = 0.06;
  tumbler.add(cup, base, water);
  props.glass = add(tumbler, ISL.x - 1.47, T + 0.035, ISL.z + 0.2);
  props.bead = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfdcff).multiplyScalar(2.5) }));
  props.bead.position.set(ISL.x - 1.43, T + 0.14, ISL.z + 0.215);
  g.add(props.bead);

  props.strip = add(prop('power_strip', { depth: 0.6 }), ISL.x - 0.62, T, ISL.z + 0.28, Math.PI / 2 + 0.25);
  props.toaster = add(prop('toaster', { longest: 0.34 }), ISL.x - 0.15, T, ISL.z - 0.05, -0.35);
  const tray = mesh(rbox(0.44, 0.02, 0.3, 0.008), steel, ISL.x - 0.15, T + 0.235, ISL.z - 0.05);
  tray.rotation.y = -0.35;
  props.tray = tray;
  props.skillet = add(prop('skillet', { longest: 0.5 }), ISL.x + 0.62, T, ISL.z + 0.18, 2.3);
  props.coffee = add(prop('coffee_machine', { width: 0.78 }), ISL.x + 1.45, T, ISL.z - 0.1, Math.PI);
  add(prop('metal_jug', { height: 0.2 }), ISL.x + 0.98, T, ISL.z + 0.36, 0.6);
  add(prop('wooden_spoon', { longest: 0.28 }), ISL.x - 0.95, T + 0.02, ISL.z - 0.3, 1.1);

  // ---------- pot rack over the island, hung from a beam by chains, held by one wooden peg ----------
  const RACK = { x: ISL.x + 0.25, y: 2.38, z: ISL.z - 0.1 };
  const wood = new THREE.MeshStandardMaterial({ color: 0x2e1f14, roughness: 0.85 });
  mesh(rbox(0.22, 0.26, d - 0.4, 0.02), wood, RACK.x, h - 0.13, 0);
  const rack = prop('pot_rack', { width: 1.9, hang: true });
  props.rack = add(rack, RACK.x, RACK.y + 0.42, RACK.z, 0);
  for (const dx of [-0.75, 0.75]) for (const dz of [-0.2, 0.2]) {
    const chain = mesh(new THREE.CylinderGeometry(0.008, 0.008, h - RACK.y - 0.5, 5), steelDark, RACK.x + dx, (h + RACK.y + 0.2) / 2, RACK.z + dz);
    chain.castShadow = false;
  }
  const hangPan = (name, opt, dx, dz, ry, drop) => {
    const o = prop(name, { ...opt, hang: true });
    o.rotation.z = Math.PI / 2;                    // hang it from its handle
    const holder = new THREE.Group(); holder.add(o);
    return add(holder, RACK.x + dx, RACK.y - drop, RACK.z + dz, ry);
  };
  hangPan('brass_pan_01', { depth: 0.52 }, -0.55, 0.24, 0.3, -0.12);
  hangPan('brass_pan_01', { depth: 0.44 }, 0.5, -0.26, 2.1, -0.1);
  props.peg = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 8), wood, RACK.x, h - 0.3, RACK.z);
  props.peg.rotation.z = Math.PI / 2;
  // the lamp inside the rack
  const pendant = prop('hanging_industrial_lamp', { height: 0.95, hang: true });
  add(pendant, RACK.x, RACK.y + 0.62, RACK.z);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(WARM).multiplyScalar(5) }));
  bulb.position.set(RACK.x, RACK.y - 0.22, RACK.z);
  g.add(bulb);
  const key = new THREE.SpotLight(WARM, 110, 9, 0.92, 0.95, 1.7);
  key.position.set(RACK.x, RACK.y - 0.2, RACK.z);
  key.target.position.set(RACK.x, 0, RACK.z);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  key.shadow.camera.near = 0.2; key.shadow.camera.far = 7;
  g.add(key, key.target);
  const glowUp = new THREE.PointLight(WARM, 5, 3.2, 1.8); // warms the copper from inside the rack
  glowUp.position.set(RACK.x, RACK.y - 0.05, RACK.z);
  g.add(glowUp);

  // ---------- north wall, right of the window: fridge, rack of pots, counter ----------
  add(prop('fridge', { height: 1.95 }), 0.6, 0, -d / 2 + 0.42, 0);
  add(prop('worn_metal_rack', { height: 1.95 }), 1.95, 0, -d / 2 + 0.4, 0);
  add(prop('brass_pot_01', { height: 0.3 }), 1.8, 1.08, -d / 2 + 0.42, 0.4);
  add(prop('brass_pot_02', { width: 0.38 }), 2.1, 0.62, -d / 2 + 0.42, 1.0);
  add(prop('copper_pots', { width: 0.8 }), 1.95, 1.52, -d / 2 + 0.42, 0.2);
  // steel counter under the window with a sink
  mesh(rbox(3.7, 0.86, 0.66, 0.01), steelDark, WIN.x, 0.45, -d / 2 + 0.36);
  mesh(rbox(3.74, 0.04, 0.7, 0.008), steel, WIN.x, 0.9, -d / 2 + 0.36);
  mesh(rbox(0.7, 0.02, 0.42, 0.006), blackPaint, WIN.x - 0.9, 0.915, -d / 2 + 0.36);
  const tap = mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 16, Math.PI), steel, WIN.x - 0.9, 1.06, -d / 2 + 0.14);
  tap.rotation.y = Math.PI / 2;
  add(prop('potted_plant_02', { height: 0.62 }), WIN.x + 1.35, 0.92, -d / 2 + 0.34, 0.5);
  add(prop('wine_bottles_01', { width: 0.6 }), WIN.x + 0.35, 0.92, -d / 2 + 0.3, 0.1);
  add(prop('vintage_electric_kettle', { height: 0.26 }), WIN.x - 0.1, 0.92, -d / 2 + 0.34, 2.4);
  add(prop('tea_set_01', { width: 0.7 }), WIN.x - 1.5, 0.92, -d / 2 + 0.52, 0.2);

  // ---------- west wall: open shelves with plates and jugs ----------
  add(prop('steel_frame_shelves_03', { width: 2.3 }), -w / 2 + 0.42, 0, 0.2, Math.PI / 2);
  add(prop('jug_01', { height: 0.22 }), -w / 2 + 0.42, 1.2, -0.4, 1.2);
  add(prop('brass_goblets', { width: 0.42 }), -w / 2 + 0.42, 1.2, 0.5, 1.6);
  add(prop('wooden_bowl_01', { width: 0.3 }), -w / 2 + 0.42, 0.68, 0.1, 0);
  add(prop('plastic_crate_01', { width: 0.34 }), -w / 2 + 0.5, 0, 2.2, 0.3);
  add(prop('cardboard_box_01', { width: 0.42 }), -w / 2 + 0.55, 0, 2.9, -0.2);

  // ---------- east wall: the cooking line under a steel hood ----------
  const LINE = { x: w / 2 - 0.45, z: -0.6, len: 4.4 };
  mesh(rbox(0.8, 0.88, LINE.len, 0.01), steelDark, LINE.x, 0.44, LINE.z);
  mesh(rbox(0.84, 0.04, LINE.len + 0.04, 0.008), steel, LINE.x, 0.9, LINE.z);
  for (let i = 0; i < 4; i++) {
    const bz = LINE.z - 1.2 + i * 0.6;
    mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 20), blackPaint, LINE.x - 0.05, 0.93, bz, false);
    for (let k = 0; k < 2; k++) mesh(rbox(0.3, 0.012, 0.02, 0.004), blackPaint, LINE.x - 0.05, 0.945, bz + (k ? 0.06 : -0.06), false);
    const knob = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 10), blackPaint, LINE.x - 0.41, 0.8, bz, false);
    knob.rotation.z = Math.PI / 2;
  }
  mesh(rbox(0.04, 0.5, 1.6, 0.006), steelDark, LINE.x - 0.4, 0.42, LINE.z + 1.3, false); // oven door
  mesh(rbox(0.03, 0.02, 1.3, 0.008), steel, LINE.x - 0.44, 0.7, LINE.z + 1.3, false);
  add(prop('pot_enamel_01', { width: 0.3 }), LINE.x - 0.05, 0.95, LINE.z - 1.2, 0.3);
  add(prop('brass_pot_01', { height: 0.26 }), LINE.x - 0.05, 0.95, LINE.z, 1.2);
  add(prop('vintage_microwave', { width: 0.55 }), LINE.x, 0.92, LINE.z + 1.75, -Math.PI / 2);
  // hood: a trapezoid with a lit underside
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(-0.55, 0); hoodShape.lineTo(0.45, 0); hoodShape.lineTo(0.45, 0.62); hoodShape.lineTo(0.05, 0.62); hoodShape.lineTo(-0.55, 0.16); hoodShape.closePath();
  const hood = new THREE.Mesh(new THREE.ExtrudeGeometry(hoodShape, { depth: LINE.len - 1.2, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }), steelDark);
  hood.position.set(LINE.x, 1.95, LINE.z - (LINE.len - 1.2) / 2 - 0.5);
  hood.castShadow = true; hood.receiveShadow = true;
  g.add(hood);
  for (let i = 0; i < 9; i++) mesh(rbox(0.5, 0.012, 0.03, 0.004), blackPaint, LINE.x - 0.1, 1.955, LINE.z - 1.8 + i * 0.35, false); // filter slats
  for (const dz of [-1.3, -0.1]) {
    const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a8).multiplyScalar(5) }));
    spot.position.set(LINE.x - 0.25, 1.95, LINE.z + dz);
    g.add(spot);
    const l = new THREE.SpotLight(0xffd0a0, 14, 4, 0.75, 0.8, 1.8);
    l.position.set(LINE.x - 0.25, 1.94, LINE.z + dz);
    l.target.position.set(LINE.x - 0.45, 0, LINE.z + dz);
    g.add(l, l.target);
  }
  add(part('modular_airduct_rectangular_01', /single_01$/, { width: 2.2 }), LINE.x - 0.1, h - 0.52, LINE.z - 0.6, Math.PI / 2);
  add(prop('wall_clock', { width: 0.34 }), w / 2 - 0.03, 2.75, 2.6, -Math.PI / 2);
  add(prop('fire_alarm', { height: 0.16 }), w / 2 - 0.03, 1.5, 2.2, -Math.PI / 2);
  add(prop('korean_fire_extinguisher_01', { height: 0.62 }), w / 2 - 0.35, 0, 2.5, -0.6);
  add(prop('metal_stool_01', { height: 0.78 }), ISL.x + 2.5, 0, ISL.z + 0.3, 0.4);
  add(part('metal_trash_can', /^metal_trash_can$/, { height: 0.8 }), w / 2 - 0.5, 0, 3.3, 0.2);
  add(prop('utility_box_01', { height: 1.0 }), -w / 2 + 0.28, 1.2, -2.6, Math.PI / 2);
  add(prop('industrial_wall_sconce', { height: 0.36 }), -w / 2 + 0.05, 2.25, 0.2, Math.PI / 2);
  const sconce = new THREE.PointLight(WARM, 3.5, 4.5, 1.8);
  sconce.position.set(-w / 2 + 0.35, 2.1, 0.2);
  g.add(sconce);

  // ---------- light from the window, and a low fill ----------
  const moon = new THREE.SpotLight(COOL, 420, 16, 0.5, 0.6, 1.5);
  moon.position.set(WIN.x - 0.6, 4.4, -d / 2 - 3.2);
  moon.target.position.set(WIN.x + 1.6, 0.2, 1.4);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.0008;
  moon.shadow.camera.near = 1; moon.shadow.camera.far = 14;
  g.add(moon, moon.target);
  g.add(new THREE.HemisphereLight(0x33445f, 0x0a0806, 0.35));

  const cameras = {
    hero: { pos: [-3.25, 1.42, 3.25], look: [0.9, 1.3, -0.9], fov: 36 },
    wide: { pos: [-4.2, 2.2, 3.6], look: [0.6, 1.0, -0.6], fov: 50 },
    line: { pos: [1.0, 1.55, 2.9], look: [3.6, 1.25, -0.9], fov: 40 },
  };
  return { group: g, props, cameras, island: ISL, rack: RACK, tick: (t) => ticks.forEach((f) => f(t)) };
}
