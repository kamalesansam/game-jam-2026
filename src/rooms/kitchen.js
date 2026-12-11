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
