import * as THREE from 'three';

// The E badge: a small key cap that floats over everything the player can use.
// It is always there while its object can be used, dim from afar and bright once the player is within reach,
// so the room says what can be touched without a word on screen. It fades out with the chapter.
//
//   const marks = makeMarks(scene);
//   marks.add('grace', { at: () => grace.pos, lift: 2.05, reach: 1.6, when: () => st.phase === 'read' });
//   marks.update(dt, player.pos);     // once a frame
//   marks.show(false);                // the chapter ends: everything fades
//
// at: a Vector3, an Object3D (its world position) or a function returning a Vector3. lift: metres above that point.
// reach: how near the player must be for the badge to light up, or near: () => bool for a custom test (aiming, say).
// when: () => bool, whether the thing can be used right now. A badge that cannot be used fades away.

function badgeTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  // a soft glow behind the cap, so it reads on dark walls and on bright windows alike
  const glow = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.5);
  glow.addColorStop(0, 'rgba(255,236,200,0.55)'); glow.addColorStop(1, 'rgba(255,236,200,0)');
  g.fillStyle = glow; g.fillRect(0, 0, S, S);
  // the key cap
  const x = S * 0.22, y = S * 0.22, w = S * 0.56, r = S * 0.12;
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + w, r); g.arcTo(x + w, y + w, x, y + w, r); g.arcTo(x, y + w, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = 'rgba(14,14,16,0.88)'; g.fill();
  g.lineWidth = S * 0.035; g.strokeStyle = 'rgba(255,244,226,0.95)'; g.stroke();
  g.fillStyle = '#fff4e2';
  g.font = `700 ${Math.round(S * 0.38)}px Archivo, "Segoe UI", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('E', S / 2, S / 2 + S * 0.02);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeMarks(scene) {
  const tex = badgeTexture();
  const list = new Map();
  const p = new THREE.Vector3();
  let shown = 1, want = 1, time = 0;

  const where = (m, out) => {
    const a = m.at;
    if (typeof a === 'function') out.copy(a()); else if (a && a.isObject3D) a.getWorldPosition(out); else out.copy(a);
    out.y += m.lift;
    return out;
  };

  const api = {
    add(id, { at, lift = 0.3, reach = 1.2, near = null, when = () => true, size = 0.17 } = {}) {
      api.remove(id);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0, fog: false, toneMapped: false });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 999; sprite.scale.setScalar(size); sprite.visible = false; sprite.frustumCulled = false;
      scene.add(sprite);
      list.set(id, { id, at, lift, reach, near, when, size, sprite, k: 0, lit: 0 });
      return api;
    },
    remove(id) {
      const m = list.get(id); if (!m) return;
      scene.remove(m.sprite); m.sprite.material.dispose(); list.delete(id);
    },
    // fade every badge in or out (the chapter starts or ends)
    show(on) { want = on ? 1 : 0; },
    // which badge is lit now (the nearest usable one in reach), or null
    lit() { let best = null; for (const m of list.values()) if (m.k > 0.5 && m.lit > 0.5 && (!best || m.lit > best.lit)) best = m; return best ? best.id : null; },
    update(dt, playerPos) {
      time += dt;
      shown += (want - shown) * Math.min(1, dt * 4);
      for (const m of list.values()) {
        let use = false;
        try { use = !!m.when(); } catch { use = false; }
        m.k += ((use ? 1 : 0) - m.k) * Math.min(1, dt * 6);
        if (!use && m.k < 0.01) { m.sprite.visible = false; m.lit = 0; continue; }
        where(m, p);
        const inReach = use && (m.near ? !!m.near() : (playerPos ? Math.hypot(p.x - playerPos.x, p.z - playerPos.z) < m.reach : false));
        m.lit += ((inReach ? 1 : 0) - m.lit) * Math.min(1, dt * 8);
        const bob = Math.sin(time * 2.4 + m.size * 40) * 0.012 + m.lit * Math.sin(time * 6) * 0.006;
        m.sprite.position.set(p.x, p.y + bob, p.z);
        m.sprite.scale.setScalar(m.size * (1 + 0.3 * m.lit));
        m.sprite.material.opacity = shown * m.k * (0.5 + 0.5 * m.lit);
        m.sprite.visible = m.sprite.material.opacity > 0.01;
      }
    },
    clear() { for (const id of [...list.keys()]) api.remove(id); },
    dispose() { api.clear(); tex.dispose(); },
  };
  return api;
}

// E on a loose thing (a crate, a stool): give it a shove away from the person, the way a foot would
export function shoveNearest(play, actor, reach = 1.0) {
  const items = play.loose && play.loose.items; if (!items || !items.length) return false;
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  let best = null, bd = reach;
  for (const it of items) { play.physics.pose(it.body, p, q); const d = Math.hypot(p.x - actor.pos.x, p.z - actor.pos.z); if (d < bd) { bd = d; best = it; } }
  if (!best) return false;
  play.physics.pose(best.body, p, q);
  const dx = p.x - actor.pos.x, dz = p.z - actor.pos.z, d = Math.hypot(dx, dz) || 1;
  play.physics.release(best.body, [(dx / d) * 2.4, 0.9, (dz / d) * 2.4], [dz / d * 3, 0, -dx / d * 3]);
  return true;
}

// marks for every loose thing in the room, lit when the player is within a shove
export function markLoose(marks, play, when) {
  const items = (play.loose && play.loose.items) || [];
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const it of items) {
    const at = () => { play.physics.pose(it.body, p, q); return p; };
    marks.add('loose-' + it.name, { at, lift: 0.55, reach: 1.0, when, size: 0.14 });
  }
}
