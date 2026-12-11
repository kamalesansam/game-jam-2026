import * as THREE from 'three';
import { C } from './palette.js';
import { mat, box, cyl, ball, capsule, bake } from './build.js';

// Faceless low-poly people. Each one must read from its outline alone.
const CAST = {
  sam:    { name: 'Sam',    role: 'Lead',           height: 1.80, build: 1.05, skin: C.skin1, top: 0x4a5163, legs: 0x23262e, hair: 0x15130f },
  tanu:   { name: 'Tanu',   role: 'Lead',           height: 1.66, build: 0.90, skin: C.skin4, top: 0x8f342c, legs: 0x2a2c35, hair: 0x120f0d },
  grace:  { name: 'Grace',  role: 'Cafe owner',     height: 1.64, build: 1.00, skin: C.skin3, top: 0x66756a, legs: 0x33353d, hair: 0x7a5232 },
  joel:   { name: 'Joel',   role: 'Trainer',        height: 1.88, build: 1.25, skin: C.skin2, top: 0x2f5b73, legs: 0x1e2026, hair: 0x0e0d0c },
  frank:  { name: 'Frank',  role: 'Security guard', height: 1.78, build: 1.15, skin: C.skin3, top: 0x2f3850, legs: 0x20242f, hair: 0x9a9a9a },
  claire: { name: 'Claire', role: 'Architect',      height: 1.72, build: 0.92, skin: C.skin3, top: 0xc9c1b1, legs: 0x383a43, hair: 0xb07a30 },
};
export const CAST_ORDER = ['sam', 'tanu', 'grace', 'joel', 'frank', 'claire'];
export const castInfo = (id) => CAST[id];

export function makeCharacter(id) {
  const c = CAST[id];
  const root = new THREE.Group();
  root.name = c.name;
  const b = c.build;
  const skin = mat(c.skin);
  const top = mat(c.top);
  const legs = mat(c.legs);
  const hair = mat(c.hair);
  const iron = mat(C.iron);
  const g = new THREE.Group(); // torso, head and everything fixed to them
  const pivot = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); return p; };
  const legL = pivot(-0.1 * b, 0.86), legR = pivot(0.1 * b, 0.86);
  const armL = pivot(-0.275 * b, 1.37), armR = pivot(0.275 * b, 1.37);
  const sleeve = id === 'joel' ? skin : top;
  for (const L of [legL, legR]) {
    capsule(L, 0.085 * b, 0.6, legs, 0, -0.43, 0);
    box(L, 0.13 * b, 0.07, 0.27, iron, 0, -0.825, 0.04);
  }
  for (const A of [armL, armR]) {
    capsule(A, 0.062 * b, 0.46, sleeve, 0, -0.29, 0);
    ball(A, 0.066, skin, 0, -0.6, 0, 6);
  }
  const torso = cyl(g, 0.21 * b, 0.17 * b, 0.6, top, 0, 1.12, 0, 8);
  torso.scale.z = 0.62;
  box(g, 0.3 * b, 0.12, 0.2, legs, 0, 0.83, 0); // hips
  cyl(g, 0.055, 0.065, 0.1, skin, 0, 1.46, 0, 6);
  const head = ball(g, 0.15, skin, 0, 1.64, 0, 10);
  head.scale.y = 1.08;

  const extras = {
    sam() {
      // hoodie with the hood down, headphones round the neck
      const hood = ball(g, 0.14, top, 0, 1.45, -0.1, 8); hood.scale.set(1.15, 0.7, 0.9);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 5, 12, Math.PI), iron);
      band.position.set(0, 1.47, 0.0); band.rotation.x = -Math.PI / 2; band.castShadow = true; g.add(band);
      for (const dx of [-0.115, 0.115]) cyl(g, 0.05, 0.05, 0.045, mat(C.thread), dx, 1.47, 0.03, 8).rotation.z = Math.PI / 2;
      const cap = ball(g, 0.158, hair, 0, 1.7, -0.015, 8); cap.scale.set(1, 0.72, 1.02);
      box(g, 0.24 * b, 0.14, 0.03, mat(0x3c4252), 0, 0.98, 0.125);
    },
    tanu() {
      // long coat, ponytail, shoulder bag
      const coat = cyl(g, 0.175 * b, 0.25 * b, 0.6, top, 0, 0.6, 0, 8); coat.scale.z = 0.7;
      const cap = ball(g, 0.158, hair, 0, 1.69, -0.02, 8); cap.scale.set(1, 0.82, 1.05);
      const tail = capsule(g, 0.045, 0.28, hair, 0, 1.5, -0.17); tail.rotation.x = 0.35;
      box(g, 0.03, 0.52, 0.03, mat(C.oak), 0.07, 1.2, 0.125).rotation.z = 0.5;
      box(g, 0.2, 0.16, 0.07, mat(C.oak), 0.25, 0.94, 0.07);
    },
    grace() {
      // apron and a bun
      box(g, 0.3 * b, 0.64, 0.02, mat(C.marble), 0, 0.98, 0.122);
      box(g, 0.36 * b, 0.035, 0.03, mat(C.marble), 0, 1.03, 0.118);
      box(g, 0.1, 0.12, 0.02, mat(0x8c8273), 0, 0.9, 0.135);
      const cap = ball(g, 0.158, hair, 0, 1.69, -0.025, 8); cap.scale.set(1, 0.82, 1.05);
      ball(g, 0.075, hair, 0, 1.84, -0.08, 6);
    },
    joel() {
      // broad shoulders, red cap, towel
      box(g, 0.56 * b, 0.1, 0.22, top, 0, 1.38, 0);
      const cap = ball(g, 0.158, mat(C.thread), 0, 1.71, 0, 8); cap.scale.set(1, 0.6, 1);
      box(g, 0.18, 0.018, 0.15, mat(C.thread), 0, 1.7, 0.17);
      box(g, 0.1, 0.34, 0.03, mat(C.marble), 0.2, 1.25, 0.1);
    },
    frank() {
      // peaked cap, belt, torch, badge
      cyl(g, 0.165, 0.158, 0.08, iron, 0, 1.78, 0, 10);
      box(g, 0.2, 0.018, 0.13, iron, 0, 1.745, 0.16);
      box(g, 0.37 * b, 0.05, 0.25, iron, 0, 0.86, 0);
      cyl(g, 0.03, 0.03, 0.22, mat(C.steel), 0.2 * b, 0.76, 0.03, 6);
      box(g, 0.06, 0.1, 0.03, iron, -0.12, 1.3, 0.125);
      box(g, 0.055, 0.055, 0.012, mat(C.lamp, { emissive: C.lamp, emissiveIntensity: 0.8 }), 0.11, 1.3, 0.13);
      const cap = ball(g, 0.155, hair, 0, 1.64, -0.035, 8); cap.scale.set(1, 1, 1);
    },
    claire() {
      // blazer, bob, glasses, drawing tube
      box(g, 0.44 * b, 0.08, 0.2, top, 0, 1.38, 0);
      const bob = ball(g, 0.17, hair, 0, 1.66, -0.025, 8); bob.scale.set(1.05, 1, 1);
      box(g, 0.24, 0.035, 0.02, iron, 0, 1.66, 0.148);
      cyl(g, 0.045, 0.045, 0.7, iron, -0.16, 1.2, -0.15, 8).rotation.z = 0.5;
      box(g, 0.03, 0.52, 0.03, iron, 0.02, 1.2, 0.125).rotation.z = -0.55;
    },
  };
  extras[id]();

  const parts = { body: bake(g), legL: bake(legL), legR: bake(legR), armL: bake(armL), armR: bake(armR) };
  for (const p of Object.values(parts)) root.add(p);
  parts.armL.rotation.z = -0.07;
  parts.armR.rotation.z = 0.07;
  root.scale.setScalar(c.height / 1.82);
  root.userData = { id, ...parts, phase: Math.random() * 6, walk: 0 };
  return root;
}

// Idle sway, plus a walk swing scaled by userData.walk (0 standing, 1 walking).
export function animateCharacter(root, t) {
  const u = root.userData;
  const idle = Math.sin(t * 1.6 + u.phase) * 0.05;
  const step = Math.sin(t * 9) * 0.55 * u.walk;
  u.armL.rotation.x = idle + step;
  u.armR.rotation.x = -idle - step;
  u.legL.rotation.x = -step;
  u.legR.rotation.x = step;
  u.body.position.y = Math.abs(Math.sin(t * 9)) * 0.02 * u.walk;
}
