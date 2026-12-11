import * as THREE from 'three';
import { loadRoom } from '../engine/room.js';
import { rainGlass, rainFall } from '../engine/rain.js';
import { lightCone } from '../engine/beams.js';
import { wetFloor } from '../engine/wetfloor.js';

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

  // rain running down the window, and falling outside it
  const w = data.window;
  const glass = rainGlass(w.width, w.height, { color: 0xa9c4ff, density: 90 });
  glass.position.set(w.center[0], w.center[1], w.center[2] - 0.04);
  group.add(glass);
  ticks.push(glass.userData.tick);
  const rain = rainFall({ count: 380, box: [7, 5.5, 3.2] });
  rain.position.set(w.center[0], -0.6, w.center[2] - 2.0);
  group.add(rain);
  ticks.push(rain.userData.tick);

  // the glass of iced water and the bead that starts the chain
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdfeeff, roughness: 0.04, transparent: true, opacity: 0.25, envMapIntensity: 2.0, side: THREE.DoubleSide, depthWrite: false });
  const tumbler = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 32, 1, true), glassMat);
  cup.position.y = 0.075;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 32), glassMat);
  base.position.y = 0.005;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.0365, 0.0365, 0.1, 32), new THREE.MeshPhysicalMaterial({ color: 0x9fc4e8, roughness: 0.05, transparent: true, opacity: 0.3, envMapIntensity: 1.5 }));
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
  const mirror = wetFloor(room.shellParts.floor, { size: [data.size[0], data.size[2]], strength: 1.6 });
  group.add(mirror);
  room.mirror = mirror;

  room.tick = (t, camera) => { for (const f of ticks) f(t); mirror.userData.tick(camera); bead.scale.setScalar(1 + Math.sin(t * 5) * 0.2); };
  return room;
}
