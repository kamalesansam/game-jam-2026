import * as THREE from 'three';
// From teammate t4nu (branch tx4nu-dev, src/levels/look.js): how her level 3 to 5 spaces are lit over the bake.

// How levels 3 to 5 look, on top of the room's bake.
//
// Contact shadows: a baked room draws its floor from the bake alone, so no live light can darken it and the
// people would seem to hover. Each person gets a soft dark pool under each foot and a wide faint one under the
// hips, laid on the floor and fading as the bone lifts off it, the way a real contact shadow does.

let disc = null;
function discTexture() {
  if (disc) return disc;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,0.75)'); g.addColorStop(0.7, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  disc = new THREE.CanvasTexture(c); disc.colorSpace = THREE.SRGBColorSpace;
  return disc;
}

function pool(size, strength) {
  const m = new THREE.MeshBasicMaterial({ map: discTexture(), color: 0xffffff, transparent: true, depthWrite: false, fog: false, opacity: strength,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), m);
  p.rotation.x = -Math.PI / 2; p.renderOrder = 2; p.userData.strength = strength;
  return p;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function contactShadows(actors, scene, { floorY = 0.04, strength = 1 } = {}) {
  const group = new THREE.Group(); group.name = 'contact-shadows'; scene.add(group);
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const rigs = [];
  for (const a of actors) {
    const bones = {};
    a.root.traverse((o) => { const m = /Bip01_(L_Foot|R_Foot|L_Toe0|R_Toe0|Pelvis)$/.exec(o.name); if (m) bones[m[1]] = o; });
    if (!bones.Pelvis || !bones.L_Foot || !bones.R_Foot) continue;
    const parts = {
      body: pool([0.95, 0.95], 0.42 * strength),
      L: pool([0.2, 0.34], 0.7 * strength),
      R: pool([0.2, 0.34], 0.7 * strength),
    };
    group.add(parts.body, parts.L, parts.R);
    rigs.push({ a, bones, parts });
  }
  // a foot shadow lies along the foot, heel to toe
  function foot(p, ankle, toe) {
    ankle.getWorldPosition(v);
    const h = v.y - floorY;
    if (toe) { toe.getWorldPosition(w); p.position.set((v.x + w.x) / 2, floorY + 0.004, (v.z + w.z) / 2); p.rotation.z = Math.atan2(v.x - w.x, v.z - w.z); }
    else p.position.set(v.x, floorY + 0.004, v.z);
    p.material.opacity = p.userData.strength * clamp01(1 - (h - 0.1) / 0.3);
  }
  return {
    group,
    update() {
      for (const { a, bones, parts } of rigs) {
        let shown = a.root.visible;
        for (let o = a.root.parent; shown && o; o = o.parent) shown = o.visible;
        parts.body.visible = parts.L.visible = parts.R.visible = shown;
        if (!shown) continue;
        foot(parts.L, bones.L_Foot, bones.L_Toe0);
        foot(parts.R, bones.R_Foot, bones.R_Toe0);
        bones.Pelvis.getWorldPosition(v);
        const h = v.y - floorY;
        parts.body.position.set(v.x, floorY + 0.003, v.z);
        parts.body.material.opacity = parts.body.userData.strength * clamp01(1.3 - h / 1.4);
      }
    },
  };
}

// A film crew's two lights on whoever the camera is looking at: a warm key from beside and above the camera,
// and a cool rim from behind them that draws their outline off the dark room. The baked walls and floor
// ignore live lights, so only the people and the loose things pick these up. The aim glides from person to
// person, so a cut or a turn never snaps the light.
export function faceLight({ scene, camera, actors, key = 14, rim = 22, keyColor = 0xffe0c0, rimColor = 0x9cc4ff }) {
  const k = new THREE.SpotLight(keyColor, key, 9, 0.45, 1, 1.5);
  const r = new THREE.SpotLight(rimColor, rim, 7, 0.4, 1, 1.5);
  scene.add(k, k.target, r, r.target);
  const heads = [];
  for (const a of actors) { let h = null; a.root.traverse((o) => { if (!h && /Bip01_Head$/.test(o.name)) h = o; }); if (h) heads.push({ a, h }); }
  const focus = new THREE.Vector3(), p = new THREE.Vector3(), fwd = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3();
  let first = true;
  return {
    key: k, rim: r,
    update(dt) {
      camera.getWorldDirection(fwd);
      let best = null, bestScore = -1;
      for (const { a, h } of heads) {
        if (!a.root.visible) continue;
        h.getWorldPosition(p);
        const dist = p.distanceTo(camera.position);
        if (dist > 10) continue;
        const along = d.copy(p).sub(camera.position).normalize().dot(fwd);
        const score = along - dist * 0.02;
        if (along > 0.75 && score > bestScore) { bestScore = score; best = p.clone(); }
      }
      if (!best) { if (!heads.length) return; heads[0].h.getWorldPosition(p); best = p.clone(); }
      if (first) { focus.copy(best); first = false; } else focus.lerp(best, 1 - Math.exp(-dt * 5));
      d.copy(focus).sub(camera.position).setY(0);
      if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
      d.normalize(); side.set(-d.z, 0, d.x);
      k.position.copy(camera.position).addScaledVector(side, 1.4); k.position.y += 1.2;
      k.target.position.copy(focus); k.target.position.y -= 0.4;
      r.position.copy(focus).addScaledVector(d, 2.2).addScaledVector(side, -0.8); r.position.y += 1.3;
      r.target.position.copy(focus); r.target.position.y -= 0.5;
    },
  };
}

// The grade and exposure a level asks for, over the room's ("look" in the level file). Room lights too faint to
// see are switched off, since every live light costs a little on every lit pixel.
export function applyLook({ renderer, scene, post, room }, look = {}) {
  renderer.toneMappingExposure *= look.exposure ?? 1.3;
  if (scene.fog && scene.fog.density) scene.fog.density *= look.fog ?? 0.45;
  const u = post.grade.uniforms;
  u.uBlack.value = look.black ?? 0.004; u.uSat.value = look.saturation ?? 1.1; u.uVignette.value = look.vignette ?? 0.42; u.uCool.value = look.cool ?? 0.4;
  // bloom is one setting for the whole game (BLOOM in src/engine/post.js): a level does not set its own
  for (const l of Object.values(room.lights || {})) if (l.isLight && !l.castShadow && l.intensity < (look.minLight ?? 0.12)) l.visible = false;
}
