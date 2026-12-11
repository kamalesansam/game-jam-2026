import * as THREE from 'three';
import { C } from './palette.js';
import { mat, box, cyl, ball, wallPlane, bake } from './build.js';

// The cafe kitchen, mission 1. Metres. +x east, +z south, door on the south wall.
export const ROOM = { w: 9, d: 7, h: 3.4 };

export function makeKitchen() {
  const g = new THREE.Group();
  g.name = 'Cafe kitchen';
  const S = new THREE.Group(); // everything that never moves, baked at the end
  const { w, d, h } = ROOM;
  const steel = mat(C.steel, { metalness: 0.7, roughness: 0.35 });
  const steelDark = mat(C.steelDark, { metalness: 0.6, roughness: 0.45 });
  const iron = mat(C.iron, { roughness: 0.6 });
  const copper = mat(C.copper, { metalness: 0.8, roughness: 0.3 });
  const glow = (c, i = 1) => mat(c, { emissive: c, emissiveIntensity: i });
  const noShadow = (m) => { m.castShadow = false; return m; };

  // floor: checker of two slates
  for (let ix = 0; ix < w; ix++) {
    for (let iz = 0; iz < d; iz++) {
      const m = mat((ix + iz) % 2 ? C.floorA : C.floorB, { roughness: 0.55 });
      noShadow(box(S, 0.98, 0.05, 0.98, m, -w / 2 + 0.5 + ix, -0.025, -d / 2 + 0.5 + iz));
    }
  }
  // walls, drawn from the inside only
  const wall = mat(C.wall, { roughness: 0.9 });
  wallPlane(S, w, h, wall, 0, h / 2, -d / 2, 0);
  wallPlane(S, d, h, wall, -w / 2, h / 2, 0, Math.PI / 2);
  wallPlane(S, d, h, wall, w / 2, h / 2, 0, -Math.PI / 2);
  wallPlane(S, w / 2 - 0.7, h, wall, -w / 4 - 0.35, h / 2, d / 2, Math.PI);
  wallPlane(S, w / 2 - 0.7, h, wall, w / 4 + 0.35, h / 2, d / 2, Math.PI);
  wallPlane(S, 1.4, h - 2.2, wall, 0, 2.2 + (h - 2.2) / 2, d / 2, Math.PI);
  // skirting and a tiled splash band along the north wall
  box(S, w, 0.12, 0.03, mat(C.wallTrim), 0, 0.06, -d / 2 + 0.015);
  box(S, w - 0.2, 0.9, 0.04, mat(0x7f8a96, { roughness: 0.4 }), 0, 1.4, -d / 2 + 0.03);
  // door frame
  box(S, 0.08, 2.2, 0.12, mat(C.wallTrim), -0.74, 1.1, d / 2 - 0.03);
  box(S, 0.08, 2.2, 0.12, mat(C.wallTrim), 0.74, 1.1, d / 2 - 0.03);
  box(S, 1.56, 0.08, 0.12, mat(C.wallTrim), 0, 2.24, d / 2 - 0.03);

  // back alley window with rain streaks, west wall
  noShadow(box(S, 0.04, 1.2, 1.8, mat(C.moon, { emissive: C.moon, emissiveIntensity: 0.9, roughness: 0.2 }), -w / 2 + 0.03, 2.0, -0.6));
  box(S, 0.08, 0.06, 1.9, iron, -w / 2 + 0.05, 2.0, -0.6);
  box(S, 0.08, 1.3, 0.06, iron, -w / 2 + 0.05, 2.0, -0.6);
  box(S, 0.1, 0.06, 2.0, iron, -w / 2 + 0.05, 1.37, -0.6);
  box(S, 0.1, 0.06, 2.0, iron, -w / 2 + 0.05, 2.63, -0.6);
  for (let i = 0; i < 14; i++) {
    noShadow(box(S, 0.01, 0.1 + (i % 4) * 0.06, 0.012, glow(C.glass, 0.8), -w / 2 + 0.07, 1.55 + ((i * 37) % 90) / 100, -1.4 + i * 0.12));
  }

  // north counter run: sink, stove with pot
  const NC = -d / 2 + 0.4;
  box(S, w - 1.2, 0.9, 0.7, steelDark, 0, 0.45, NC);
  box(S, w - 1.2, 0.05, 0.74, steel, 0, 0.925, NC);
  for (let i = 0; i < 6; i++) box(S, 0.02, 0.5, 0.02, steel, -3.2 + i * 1.28, 0.5, NC + 0.36); // drawer pulls
  box(S, 0.9, 0.04, 0.5, iron, -2.6, 0.94, NC);
  cyl(S, 0.02, 0.02, 0.3, steel, -2.6, 1.1, NC - 0.22, 6);
  box(S, 0.02, 0.02, 0.18, steel, -2.6, 1.25, NC - 0.14);
  box(S, 1.2, 0.06, 0.62, iron, 2.2, 0.96, NC);
  for (const dx of [-0.3, 0.3]) cyl(S, 0.13, 0.13, 0.02, steelDark, 2.2 + dx, 1.0, NC, 12);
  cyl(S, 0.17, 0.15, 0.22, steel, 1.9, 1.12, NC, 12);
  box(S, 0.3, 0.02, 0.03, iron, 1.9, 1.2, NC); // pot handles
  noShadow(cyl(S, 0.11, 0.13, 0.02, glow(0x4d8dff, 1.6), 1.9, 1.0, NC, 10));
  // extractor hood over the stove
  box(S, 1.4, 0.3, 0.7, steelDark, 2.2, 2.25, NC);
  box(S, 0.5, 0.85, 0.4, steelDark, 2.2, 2.82, NC - 0.1);
  // shelf with jars, knife rail
  box(S, 2.4, 0.04, 0.25, mat(C.oak), -0.4, 2.05, -d / 2 + 0.15);
  for (let i = 0; i < 7; i++) cyl(S, 0.05, 0.05, 0.14 + (i % 3) * 0.03, mat(i % 2 ? C.marble : C.copper), -1.4 + i * 0.33, 2.15, -d / 2 + 0.15, 8);
  box(S, 1.0, 0.04, 0.02, iron, -1.2, 1.7, -d / 2 + 0.07);
  for (let i = 0; i < 5; i++) box(S, 0.03, 0.22 + i * 0.02, 0.008, steel, -1.55 + i * 0.17, 1.57 - i * 0.01, -d / 2 + 0.08);
  // strip light under the shelf
  noShadow(box(S, 2.2, 0.02, 0.04, glow(0xdfe9ff, 1.2), -0.4, 2.02, -d / 2 + 0.2));

  // marble island in the middle, long axis north-south
  const ISL = { x: 0, z: -0.2, w: 1.5, d: 3.4, top: 0.94 };
  box(S, ISL.w - 0.1, 0.88, ISL.d - 0.1, mat(C.wallTrim), ISL.x, 0.44, ISL.z);
  box(S, ISL.w, 0.06, ISL.d, mat(0x9d988f, { roughness: 0.3 }), ISL.x, 0.91, ISL.z);
  box(S, ISL.w - 0.06, 0.08, ISL.d - 0.06, iron, ISL.x, 0.04, ISL.z); // kick plate

  // the chain's props, south to north along the island. These stay separate: they move.
  const props = {};
  const board = box(S, 0.5, 0.03, 0.32, mat(C.oak), ISL.x - 0.3, ISL.top + 0.04, ISL.z + 1.35);
  board.rotation.z = -0.1;
  props.glass = cyl(g, 0.045, 0.038, 0.17, mat(C.glass, { transparent: true, opacity: 0.55, roughness: 0.1 }), ISL.x - 0.38, ISL.top + 0.15, ISL.z + 1.35, 10);
  props.bead = noShadow(ball(g, 0.012, glow(C.glass, 1.2), ISL.x - 0.335, ISL.top + 0.2, ISL.z + 1.35, 6));
  props.strip = box(g, 0.34, 0.04, 0.07, mat(C.marble), ISL.x + 0.05, ISL.top + 0.02, ISL.z + 1.3);
  noShadow(box(S, 0.02, 0.01, 0.02, glow(C.thread, 1.5), ISL.x + 0.19, ISL.top + 0.045, ISL.z + 1.3));
  props.toaster = box(g, 0.34, 0.22, 0.2, steel, ISL.x + 0.35, ISL.top + 0.11, ISL.z + 0.95);
  box(S, 0.26, 0.01, 0.03, iron, ISL.x + 0.35, ISL.top + 0.225, ISL.z + 0.91);
  box(S, 0.26, 0.01, 0.03, iron, ISL.x + 0.35, ISL.top + 0.225, ISL.z + 0.99);
  props.tray = box(g, 0.46, 0.015, 0.3, steel, ISL.x + 0.3, ISL.top + 0.235, ISL.z + 0.82);
  props.tray.rotation.x = 0.12;
  const oil = noShadow(cyl(S, 0.3, 0.3, 0.004, mat(0xd9b65a, { roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.5 }), ISL.x + 0.1, ISL.top + 0.002, ISL.z + 0.2, 14));
  oil.scale.z = 1.8;
  const skillet = new THREE.Group();
  skillet.position.set(ISL.x + 0.1, ISL.top + 0.03, ISL.z + 0.25);
  cyl(skillet, 0.17, 0.15, 0.05, iron, 0, 0, 0, 12);
  box(skillet, 0.04, 0.02, 0.24, iron, 0, 0.015, 0.25);
  props.skillet = bake(skillet);
  g.add(props.skillet);
  // espresso machine with a brass steam lever at the north end
  box(S, 0.6, 0.42, 0.45, steel, ISL.x, ISL.top + 0.21, ISL.z - 1.35);
  box(S, 0.62, 0.05, 0.47, iron, ISL.x, ISL.top + 0.44, ISL.z - 1.35);
  for (const dx of [-0.15, 0.15]) cyl(S, 0.035, 0.03, 0.07, mat(C.marble), ISL.x + dx, ISL.top + 0.5, ISL.z - 1.35, 8); // cups on top
  props.lever = cyl(g, 0.015, 0.015, 0.2, mat(C.copper, { metalness: 0.9, roughness: 0.25 }), ISL.x + 0.1, ISL.top + 0.3, ISL.z - 1.08, 6);
  props.lever.rotation.x = -0.9;
  ball(S, 0.03, iron, ISL.x + 0.1, ISL.top + 0.24, ISL.z - 1.0, 6);
  cyl(S, 0.012, 0.012, 0.16, steel, ISL.x + 0.22, ISL.top + 0.52, ISL.z - 1.25, 6); // steam wand
  props.jar = cyl(g, 0.035, 0.035, 0.1, mat(C.copper), ISL.x + 0.62, ISL.top + 0.05, ISL.z - 0.4, 8);

  // copper pot-rack over the east aisle, hung from a ceiling beam and held by one wooden peg
  const RACK = { x: 1.55, z: -0.2, y: 2.45 };
  box(S, 0.14, 0.14, d - 0.1, mat(C.wallTrim), RACK.x, h - 0.07, 0);
  const rack = new THREE.Group();
  rack.position.set(RACK.x, RACK.y, RACK.z);
  box(rack, 0.7, 0.05, 2.0, iron, 0, 0, 0);
  for (const dz of [-0.9, 0.9]) cyl(rack, 0.012, 0.012, h - RACK.y - 0.14, iron, 0, (h - RACK.y - 0.14) / 2, dz, 5);
  [[-0.7, 0.16], [-0.35, 0.13], [0, 0.18], [0.35, 0.12], [0.7, 0.15]].forEach(([dz, r], i) => {
    const dx = i % 2 ? 0.2 : -0.2;
    cyl(rack, 0.008, 0.008, 0.16, iron, dx, -0.1, dz, 4);
    cyl(rack, r, r * 0.85, r * 1.1, copper, dx, -0.18 - r * 0.55, dz, 12);
    box(rack, 0.02, 0.02, r * 1.3, iron, dx, -0.2, dz + r * 1.2);
  });
  props.rack = bake(rack);
  g.add(props.rack);
  props.peg = cyl(g, 0.02, 0.02, 0.16, mat(C.oak), RACK.x, h - 0.2, RACK.z + 0.9, 6);
  props.peg.rotation.z = Math.PI / 2;

  // hood lamp over the island
  cyl(S, 0.01, 0.01, 0.9, iron, ISL.x, h - 0.45, ISL.z, 4);
  noShadow(cyl(S, 0.12, 0.42, 0.26, mat(C.copper, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }), ISL.x, h - 1.0, ISL.z, 14));
  noShadow(ball(S, 0.07, glow(C.lamp, 3), ISL.x, h - 1.08, ISL.z, 8));

  // fridge, crates and a mop bucket, so the edges of the room are not empty
  box(S, 0.9, 2.0, 0.75, steel, w / 2 - 0.55, 1.0, -d / 2 + 1.3);
  box(S, 0.03, 0.7, 0.03, iron, w / 2 - 1.02, 1.2, -d / 2 + 1.0);
  box(S, 0.6, 0.4, 0.4, mat(C.oak), -w / 2 + 0.6, 0.2, d / 2 - 0.5);
  box(S, 0.6, 0.4, 0.4, mat(C.oak), -w / 2 + 0.65, 0.6, d / 2 - 0.55).rotation.y = 0.2;
  cyl(S, 0.18, 0.15, 0.3, mat(C.steelDark), w / 2 - 0.5, 0.15, d / 2 - 0.6, 10);
  cyl(S, 0.015, 0.015, 1.3, mat(C.oak), w / 2 - 0.42, 0.75, d / 2 - 0.5, 5).rotation.z = 0.15;
  // wall shelf with stacked plates, east wall
  box(S, 0.3, 0.04, 1.6, mat(C.oak), w / 2 - 0.17, 1.5, 1.4);
  for (let i = 0; i < 4; i++) cyl(S, 0.13, 0.13, 0.08 + (i % 2) * 0.05, mat(C.marble), w / 2 - 0.17, 1.58 + (i % 2) * 0.02, 0.85 + i * 0.36, 10);
  // wall light on the east wall
  box(S, 0.06, 0.2, 0.3, iron, w / 2 - 0.04, 2.55, 0.2);
  noShadow(box(S, 0.05, 0.08, 0.22, glow(C.lamp, 2.5), w / 2 - 0.09, 2.5, 0.2));
  // prep mat under the rack: where the thread ends
  noShadow(box(S, 0.8, 0.012, 2.0, mat(0x3a3033), RACK.x, 0.006, RACK.z));

  g.add(bake(S));

  // lights: one warm key with shadows, three cheap fills
  const lamp = new THREE.SpotLight(C.lamp, 200, 12, 1.15, 0.8, 1.5);
  lamp.position.set(ISL.x, h - 1.08, ISL.z);
  lamp.target.position.set(ISL.x, 0, ISL.z);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  lamp.shadow.camera.near = 0.3;
  lamp.shadow.camera.far = 8;
  g.add(lamp, lamp.target);
  const moon = new THREE.PointLight(C.moon, 55, 10, 1.7);
  moon.position.set(-w / 2 + 0.5, 2.0, -0.6);
  const strip = new THREE.PointLight(0xdfe9ff, 9, 5, 1.8);
  strip.position.set(-0.4, 1.9, -d / 2 + 0.5);
  const stove = new THREE.PointLight(0x4d8dff, 7, 3.5, 2);
  stove.position.set(1.9, 1.25, NC + 0.25);
  const door = new THREE.PointLight(C.lamp, 14, 6, 1.8); // corridor light spilling in
  door.position.set(0, 2.0, d / 2 + 0.9);
  const sconce = new THREE.PointLight(C.lamp, 26, 7, 1.7); // wall light over the east aisle
  sconce.position.set(w / 2 - 0.45, 2.5, 0.2);
  g.add(moon, strip, stove, door, sconce);

  // the thread: small beginning to the place it ends
  g.updateMatrixWorld(true);
  const at = (o) => o.getWorldPosition(new THREE.Vector3());
  const pts = [at(props.bead), at(props.strip), at(props.toaster), at(props.skillet), at(props.lever), at(props.peg),
    new THREE.Vector3(RACK.x, RACK.y - 0.3, RACK.z), new THREE.Vector3(RACK.x, 0.03, RACK.z)];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
  const thread = new THREE.Mesh(new THREE.TubeGeometry(curve, 90, 0.009, 5), new THREE.MeshBasicMaterial({ color: C.thread }));
  thread.name = 'thread';
  g.add(thread);

  return { group: g, props, island: ISL, rack: RACK, thread };
}
