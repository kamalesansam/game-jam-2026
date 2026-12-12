import * as THREE from 'three';
import { loadRoom } from '../engine/room.js';
import { addRain } from '../engine/rain.js';
import { lightCone } from '../engine/beams.js';
import { wetFloor, wetTop } from '../engine/wetfloor.js';

// The cafe kitchen, mission 1. Built, textured and lit in Blender (tools/blender/kitchen.py), loaded here.
export async function buildKitchen(renderer, onProgress) {
  const room = await loadRoom('kitchen', renderer, onProgress);
  const { group, data, lights } = room;
  const ticks = [];

  // the warm lamp in the pot rack is the one light that throws live shadows
  const key = lights.key;
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  key.shadow.camera.near = 0.2;
  key.shadow.camera.far = 7;

  // rain: beads and runs on the window, drops falling outside, mist, splashes on the ledge (textures from tools/blender/rain.py)
  const rain = addRain(room, '/rooms/kitchen');
  group.add(...rain.parts);
  ticks.push(rain.tick);

  // the glass of iced water and the bead that starts the chain
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xf2f8ff, roughness: 0.02, transmission: 1, thickness: 0.004, ior: 1.5, clearcoat: 1, envMapIntensity: 4.0, specularIntensity: 1.4, side: THREE.DoubleSide });
  const tumbler = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.038, 0.16, 32, 1, true), glassMat);
  cup.position.y = 0.08;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 32), glassMat);
  base.position.y = 0.005;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.0365, 0.0365, 0.1, 32), new THREE.MeshPhysicalMaterial({ color: 0xcfe2f5, roughness: 0.03, transmission: 1, thickness: 0.07, ior: 1.33, envMapIntensity: 3.0 }));
  water.position.y = 0.056;
  tumbler.add(cup, base, water);
  tumbler.position.fromArray(data.glass);
  group.add(tumbler);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.005, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfdcff).multiplyScalar(2.5) }));
  bead.position.fromArray(data.bead);
  group.add(bead);
  room.props.glass = tumbler;
  room.props.bead = bead;

  // Everything loose in the kitchen is a Jolt rigid body that can be knocked, pushed, taken and thrown
  // (src/engine/loose.js): its mass in kg, how it slides and bounces, what it sounds like when it hits something, and
  // how its model comes apart (the tea set into its pot, bowl, cups and saucers; the pots from their lids; the bottles
  // and the two bins one by one). The power strip and the skillet stay where the chain needs them, and the fire
  // extinguisher stays put: it is placed through the sink table's undershelf and legs.
  room.loose = {
    board: { mass: 1.4, friction: 0.5, sound: 'wood' },
    spoon: { mass: 0.06, friction: 0.5, sound: 'wood' },
    metal_jug: { mass: 0.9, friction: 0.35, sound: 'metal' },
    glass: { mass: 0.32, friction: 0.4, restitution: 0.1, sound: 'glass', glass: { breakAt: 2.2, material: glassMat } },
    plant: { mass: 2.6, friction: 0.7, sound: 'ceramic' },
    wine: { mass: 5.2, split: 'nodes', friction: 0.45, sound: 'glass' },
    stock_pot_n: { mass: 3.2, split: 'parts', friction: 0.4, sound: 'metal' },
    kettle: { mass: 1.2, friction: 0.45, sound: 'metal' },
    tea_set: { mass: 1.8, split: 'parts', attach: 0.45, friction: 0.5, sound: 'ceramic' },   // the pot's lid stays on
    pots_n: { mass: 6, split: 'parts', attach: 0.15, friction: 0.4, sound: 'metal' },
    pots_e: { mass: 6, split: 'parts', attach: 0.15, friction: 0.4, sound: 'metal' },
    stock_pot: { mass: 3.2, split: 'parts', friction: 0.4, sound: 'metal' },
    stock_pot_b: { mass: 2.4, friction: 0.4, sound: 'metal' },
    enamel_pot: { mass: 2.2, split: 'parts', attach: 0.2, friction: 0.45, sound: 'metal' },
    crate: { mass: 1.5, sound: 'plastic' },
    carton: { mass: 4, sound: 'card' },
    stool: { mass: 4.5, friction: 0.5, sound: 'metal' },
    trash: { mass: 14, split: 'parts', attach: 0.5, near: 0.01, sound: 'metal', rest: 'settle' },   // one bin is placed partly in the wall
  };
  // What they land on, where the room's blocks are not the real shape: a range is a cooktop and a back riser (one
  // block as tall as the riser held the pots in the air), and the steel shelves on the walls are real shelves.
  const range = (z) => [{ name: 'range', half: [0.465, 0.465, 0.504], pos: [4.47, 0.465, z] }, { name: 'range', half: [0.035, 0.2635, 0.504], pos: [4.9, 1.1935, z] }];
  room.solids = {
    swap: { range: range(-0.65), range_b: range(1.35) },
    extra: [
      { name: 'line_shelf', half: [0.15, 0.015, 0.6], pos: [4.85, 1.55, 2.4] },
      { name: 'line_shelf_b', half: [0.15, 0.015, 0.6], pos: [4.85, 1.95, 2.4] },
      { name: 'dish_shelf_a', half: [0.15, 0.015, 1.7], pos: [-4.85, 1.5, 1.2] },
    ],
  };

  // the lamp's beam through the haze
  const cone = lightCone({ color: 0xff9a4d, height: key.position.y - 0.9, radius: 2.1, intensity: 0.55 });
  cone.position.copy(key.position);
  group.add(cone);
  ticks.push(cone.userData.tick);

  // puddles that mirror the room
  group.updateMatrixWorld(true);
  const look = data.look || {};   // how this room should sit on screen, written by tools/blender/kitchen.py
  const mirror = wetFloor(room.shellParts.floor, { size: [data.size[0], data.size[2]], strength: look.floorMirror ?? 1.6, dry: look.floorDry ?? 0.12 });
  group.add(mirror);
  room.mirror = mirror;
  // the island's marble: wet, polished, a true mirror at a low angle, with beads of water that catch the lamp
  const isl = data.island;
  const beads = new THREE.TextureLoader().load('/rooms/kitchen/rain_beads.png');
  const top = wetTop({ center: [isl.x, isl.top, isl.z], size: [isl.w + 0.04, isl.d + 0.04], beads, lamp: key.position, lampColor: key.color, strength: look.topMirror ?? 1.0, tile: look.beadTile ?? 0.4 });
  group.add(top);
  room.topMirror = top;
  room.look = look;
  room.cone = cone;
  room.bulb = room.shell.getObjectByName('bulb');

  const lampAt = new THREE.Vector3();
  room.tick = (t, camera) => { for (const f of ticks) f(t); mirror.userData.tick(camera); top.userData.tick(camera); key.getWorldPosition(lampAt); top.material.uniforms.uLamp.value.copy(lampAt); if (!room.beadBusy) bead.scale.setScalar(1 + Math.sin(t * 5) * 0.2); };
  return room;
}
