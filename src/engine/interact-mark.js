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
//
// A click reaches further than the key: it works wherever the thing's badge shows. A badge that shows but is not lit
// (too far for E) draws a small mouse in place of the letter, so the player sees that a click works from there.
// far: () => bool narrows that for one badge (a thing that also has to be aimed at, say): while it says no, the badge
// keeps its dim letter and a click passes it by. makeMarks(scene, camera, { click: false }) turns the mouse off.
// The chapter asks which badge a click was on and does the thing's job itself:
//   if (input.hit('KeyE')) { const id = input.hit('Mouse') ? marks.aimed(input.aim) : null; ... }
//   marks.aimed(aim)   the clickable badge nearest that point of the screen (src/engine/input.js `aim`), or null
//   marks.isLit(id)    whether that badge is lit (in E's reach) right now
//   marks.where(id, out)   where the badge floats, in the world

// the cap with the letter E on it, or (mouse = true) with a small mouse whose left button is lit
function badgeTexture(mouse = false) {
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
  if (mouse) {
    // the body of the mouse, the line under its two buttons, the line between them, and the left button filled in
    const mw = S * 0.25, mh = S * 0.36, mx = S / 2 - mw / 2, my = S / 2 - mh / 2, mr = mw / 2, split = my + mh * 0.42;
    const body = () => { g.beginPath(); g.moveTo(mx, my + mr); g.arc(mx + mr, my + mr, mr, Math.PI, 0); g.lineTo(mx + mw, my + mh - mr); g.arc(mx + mr, my + mh - mr, mr, 0, Math.PI); g.closePath(); };
    g.save(); body(); g.clip(); g.fillRect(mx, my, mw / 2, split - my); g.restore();
    g.lineWidth = S * 0.03; g.strokeStyle = '#fff4e2'; body(); g.stroke();
    g.beginPath(); g.moveTo(mx, split); g.lineTo(mx + mw, split); g.moveTo(S / 2, my); g.lineTo(S / 2, split); g.stroke();
  } else {
    g.font = `700 ${Math.round(S * 0.38)}px Archivo, "Segoe UI", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('E', S / 2, S / 2 + S * 0.02);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const VIEW = Math.cos(35 * Math.PI / 180);   // the badge shows only within 35 degrees of where the camera looks
const AIM = 0.44;   // with the mouse free, how far from a badge a click may land and still be on it: this much of half the screen's height
const FULL = 4.5, GROW = 2.2;   // further than FULL metres from the camera a badge grows with the distance (up to GROW times), so it keeps its size on screen and its sign can still be read

export function makeMarks(scene, camera, { click = true } = {}) {
  const tex = badgeTexture(), texMouse = click ? badgeTexture(true) : null;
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
    add(id, { at, lift = 0.3, reach = 1.2, range = 1.6, near = null, far = null, when = () => true, size = 0.17 } = {}) {
      api.remove(id);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0, fog: false, toneMapped: false });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 999; sprite.scale.setScalar(size); sprite.visible = false; sprite.frustumCulled = false;
      scene.add(sprite);
      list.set(id, { id, at, lift, reach, range, near, far, when, size, sprite, k: 0, lit: 0, click: false });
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
    isLit(id) { const m = list.get(id); return !!m && m.k > 0.5 && m.lit > 0.5; },
    where(id, out = new THREE.Vector3()) { const m = list.get(id); return m ? where(m, out) : null; },
    // the badge a click at `aim` is on: the clickable one nearest that point of the screen, or null.
    // aim is { x, y } from -1 to 1 across and up the screen. With the mouse captured it is 0, 0, the crosshair, and
    // the nearest badge wins however far from the middle it is: the camera sits behind the lead, so a thing at the
    // lead's feet is well below the crosshair. With the mouse free the click has to land near the badge (tol, in half
    // screen heights, so a wide window and a narrow one behave the same).
    aimed(aim = { x: 0, y: 0 }, tol = aim.x === 0 && aim.y === 0 ? Infinity : AIM) {
      if (!camera) return null;
      let best = null, bd = tol;
      for (const m of list.values()) {
        if (m.k <= 0.5 || !m.sprite.visible || !m.click) continue;
        to.copy(m.sprite.position).project(camera);
        if (to.z > 1 || to.z < -1) continue;   // behind the camera
        const d = Math.hypot((to.x - aim.x) * camera.aspect, to.y - aim.y);
        if (d < bd) { bd = d; best = m; }
      }
      return best ? best.id : null;
    },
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
        if (!use && m.k < 0.01) { m.sprite.visible = false; m.lit = 0; m.click = false; continue; }
        const inReach = use && (m.near ? !!m.near() : (playerPos ? Math.hypot(p.x - playerPos.x, p.z - playerPos.z) < m.reach : false));
        m.lit += ((inReach ? 1 : 0) - m.lit) * Math.min(1, dt * 8);
        const bob = Math.sin(time * 2.4 + m.size * 40) * 0.012 + m.lit * Math.sin(time * 6) * 0.006;
        m.sprite.position.set(p.x, p.y + bob, p.z);
        const away = camera ? Math.min(GROW, Math.max(1, camera.position.distanceTo(p) / FULL)) : 1;
        m.sprite.scale.setScalar(m.size * (1 + 0.3 * m.lit) * away);
        m.sprite.material.opacity = shown * m.k * (0.6 + 0.4 * m.lit);
        // a click works here: the badge shows, and its own far() test (if it has one) agrees
        m.click = false;
        if (use && click) { try { m.click = m.far ? !!m.far() : true; } catch { m.click = false; } }
        if (texMouse) { const face = m.click && m.lit <= 0.5 ? texMouse : tex; if (m.sprite.material.map !== face) m.sprite.material.map = face; }
        m.sprite.visible = m.sprite.material.opacity > 0.01;
      }
    },
    clear() { for (const id of [...list.keys()]) api.remove(id); },
    dispose() { api.clear(); tex.dispose(); if (texMouse) texMouse.dispose(); },
  };
  return api;
}
