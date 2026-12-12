import * as THREE from 'three';

// The E badge: a small key cap that floats over everything the player can use.
// It shows only on things that do something when used, and only when the player is close (range, 1.6 m by default)
// and looking its way (within 35 degrees of the view). It is dim until the thing is in reach, then bright.
// It fades out with the chapter.
//
//   const marks = makeMarks(scene, camera);
//   marks.add('grace', { at: () => grace.pos, lift: 2.05, reach: 1.6, when: () => st.phase === 'read' });
//   marks.update(dt, player.pos);     // once a frame
//   marks.show(false);                // the chapter ends: everything fades
//
// at: a Vector3, an Object3D (its world position) or a function returning a Vector3. lift: metres above that point.
// range: how near (metres, on the floor) before it shows at all. reach: how near for it to light up, or
// near: () => bool for a custom test (aiming, say).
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

const VIEW = Math.cos(35 * Math.PI / 180);   // the badge shows only within 35 degrees of where the camera looks

export function makeMarks(scene, camera) {
  const tex = badgeTexture();
  const list = new Map();
  const p = new THREE.Vector3(), view = new THREE.Vector3(), to = new THREE.Vector3();
  let shown = 1, want = 1, time = 0;

  const where = (m, out) => {
    const a = m.at;
    if (typeof a === 'function') out.copy(a()); else if (a && a.isObject3D) a.getWorldPosition(out); else out.copy(a);
    out.y += m.lift;
    return out;
  };

  const api = {
    add(id, { at, lift = 0.3, reach = 1.2, range = 1.6, near = null, when = () => true, size = 0.17 } = {}) {
      api.remove(id);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0, fog: false, toneMapped: false });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 999; sprite.scale.setScalar(size); sprite.visible = false; sprite.frustumCulled = false;
      scene.add(sprite);
      list.set(id, { id, at, lift, reach, range, near, when, size, sprite, k: 0, lit: 0 });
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
      if (camera) camera.getWorldDirection(view);
      for (const m of list.values()) {
        let use = false;
        try { use = !!m.when(); } catch { use = false; }
        where(m, p);
        // close enough, and in front of the camera
        if (use && playerPos && Math.hypot(p.x - playerPos.x, p.z - playerPos.z) > m.range) use = false;
        if (use && camera && to.copy(p).sub(camera.position).normalize().dot(view) < VIEW) use = false;
        m.k += ((use ? 1 : 0) - m.k) * Math.min(1, dt * 8);
        if (!use && m.k < 0.01) { m.sprite.visible = false; m.lit = 0; continue; }
        const inReach = use && (m.near ? !!m.near() : (playerPos ? Math.hypot(p.x - playerPos.x, p.z - playerPos.z) < m.reach : false));
        m.lit += ((inReach ? 1 : 0) - m.lit) * Math.min(1, dt * 8);
        const bob = Math.sin(time * 2.4 + m.size * 40) * 0.012 + m.lit * Math.sin(time * 6) * 0.006;
        m.sprite.position.set(p.x, p.y + bob, p.z);
        m.sprite.scale.setScalar(m.size * (1 + 0.3 * m.lit));
        m.sprite.material.opacity = shown * m.k * (0.6 + 0.4 * m.lit);
        m.sprite.visible = m.sprite.material.opacity > 0.01;
      }
    },
    clear() { for (const id of [...list.keys()]) api.remove(id); },
    dispose() { api.clear(); tex.dispose(); },
  };
  return api;
}
