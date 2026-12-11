"""Tanu, step 4: Sky's hair as cards on bone chains that can swing.

Read from Sky's sheet (front, profile and back): a centre parting; loose, full waves; black at the roots turning
mahogany-auburn from about ear level; face-framing pieces at the sides that end near the jaw; the back reaching
just past the top of the shoulders; about 14 cm of volume either side of the face's centre line at cheek height.

Built here:
  - guide strands grown from the scalp: out from the head, then down under gravity, kept outside the skull and
    pulled toward the sheet's outline, with waves that grow toward the tips,
  - hair cards (textured ribbons) laid along clumps of those strands, in two layers, plus a dark scalp cap so no
    skin shows between cards,
  - a strand texture made here (alpha strands, root-to-tip colour from the sheet),
  - bone chains Hair00_0 ... under Bip01 Head, with the cards skinned to them, so the hair can swing: fab_hair_sim.py
    drives them for renders, and src/engine/hairsway.js does the same in the game.

Library use (from fab_tanu.py):  fab_hair.grow(body, rig, out_dir) -> [hair objects]
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix

RNG = np.random.default_rng(7)
# colours from the sheet, linear: roots near black with a warm cast, tips mahogany-auburn
ROOT_RGB = (0.016, 0.011, 0.010)
TIP_RGB = (0.085, 0.022, 0.017)
N_CHAINS = 12          # chains round the head (back and sides), plus two for the face-framing pieces
CHAIN_BONES = 4


def strand_texture(path, w=512, h=1024, n=900):
    """Vertical strands with tapered alpha; v=0 root at the bottom of the image, v=1 tip at the top.
    Colour fades from ROOT_RGB to TIP_RGB from about a third of the way down."""
    img = np.zeros((h, w, 4), np.float32)
    ys = np.linspace(0, 1, h)[:, None]                  # 0 = root
    for _ in range(n):
        x0 = RNG.uniform(0, w)
        width = RNG.uniform(0.6, 1.5)
        wob = RNG.uniform(2, 9)
        ph = RNG.uniform(0, 6.28)
        length = RNG.uniform(0.75, 1.0)
        xs = x0 + wob * np.sin(ys[:, 0] * RNG.uniform(5, 11) + ph)
        cols = np.arange(w)[None, :]
        d = np.abs(cols - xs[:, None])
        a = np.clip(1.0 - d / width, 0, 1)
        taper = np.clip((length - ys) / 0.12, 0, 1)
        a = a * taper * RNG.uniform(0.6, 1.0)
        shade = RNG.uniform(0.75, 1.2)
        img[:, :, 3] = np.maximum(img[:, :, 3], a)
        img[:, :, 0] = np.maximum(img[:, :, 0], a * shade)
    t = np.clip((ys - 0.30) / 0.55, 0, 1) ** 1.1
    base = np.array(ROOT_RGB)[None, None, :] * (1 - t[:, :, None]) + np.array(TIP_RGB)[None, None, :] * t[:, :, None]
    lum = np.clip(img[:, :, 0:1], 0, 1.3)
    rgb = base * (0.55 + 0.45 * lum)
    out = np.concatenate([rgb, img[:, :, 3:4]], axis=2)
    srgb = np.where(out[:, :, :3] <= 0.0031308, out[:, :, :3] * 12.92, 1.055 * np.power(out[:, :, :3], 1 / 2.4) - 0.055)
    out[:, :, :3] = srgb
    im = bpy.data.images.new("tanu_hair_strands", w, h, alpha=True)
    im.pixels.foreach_set(out.astype(np.float32).reshape(-1))        # Blender rows run bottom-up: row 0 is v=0, the root
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()
    im.pack()
    return im


def hair_material(img):
    m = bpy.data.materials.new("tanu_hair")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    b.inputs["Roughness"].default_value = 0.42
    if "Specular IOR Level" in b.inputs:
        b.inputs["Specular IOR Level"].default_value = 0.35
    if "Anisotropic" in b.inputs:
        b.inputs["Anisotropic"].default_value = 0.5
    try:
        m.surface_render_method = "DITHERED"
    except Exception:
        pass
    m.use_backface_culling = False
    return m


class Head:
    """The head's shape in the body's own coordinates: centre, radii, eye height, forward."""

    def __init__(self, body, eyes):
        me = body.data
        co = np.array([v.co[:] for v in me.vertices])
        # eyes are their own object: bring their centre into the body's coordinates
        to_body = body.matrix_world.inverted() @ eyes.matrix_world
        ep = np.array([(to_body @ v.co)[:] for v in eyes.data.vertices])
        self.eye_z = float(ep[:, 2].mean())
        ec = ep.mean(0)
        near = (np.hypot(co[:, 0] - ec[0], co[:, 1] - ec[1] - 0.06) < 0.14) & (co[:, 2] > self.eye_z - 0.005)
        skull = co[near]
        self.pts = skull
        self.top = float(skull[:, 2].max())
        self.c = Vector(((skull[:, 0].min() + skull[:, 0].max()) / 2, (skull[:, 1].min() + skull[:, 1].max()) / 2, self.eye_z + 0.005))
        self.r = Vector(((skull[:, 0].max() - skull[:, 0].min()) / 2, (skull[:, 1].max() - skull[:, 1].min()) / 2, self.top - self.c.z))

    def inside(self, p, pad):
        """How far p lies inside the skull ellipsoid grown by pad (positive inside)."""
        d = (p - self.c)
        q = Vector((d.x / (self.r.x + pad), d.y / (self.r.y + pad), d.z / (self.r.z + pad)))
        return 1.0 - q.length

    def push_out(self, p, pad):
        """Keep a point off the head: outside the skull ellipsoid above the eyes, outside a column round the
        face and neck below them, and never across the face itself."""
        d = p - self.c
        if d.y < -0.02 and abs(d.x) < 0.07 and d.z < 0.045:
            # the face and forehead below the hairline: hair frames them, never falls across them
            p = Vector((self.c.x + math.copysign(0.07, d.x if abs(d.x) > 1e-4 else 1.0), p.y, p.z))
            d = p - self.c
        if d.z >= 0:
            q = Vector((d.x / (self.r.x + pad), d.y / (self.r.y + pad), d.z / (self.r.z + pad)))
            if q.length < 1.0:
                q = q.normalized()
                return self.c + Vector((q.x * (self.r.x + pad), q.y * (self.r.y + pad), q.z * (self.r.z + pad)))
            return p
        rx, ry = self.r.x * 0.92 + pad, self.r.y * 0.92 + pad
        q = math.hypot(d.x / rx, d.y / ry)
        if q < 1.0:
            ang = math.atan2(d.y / ry, d.x / rx)
            p = Vector((self.c.x + rx * math.cos(ang), self.c.y + ry * math.sin(ang), p.z))
            d = p - self.c
        if d.y < -0.02 and abs(d.x) < 0.075:          # the face: hair frames it, never falls across it
            p = Vector((self.c.x + math.copysign(0.075, d.x if abs(d.x) > 1e-4 else 1.0), p.y, p.z))
        return p


def hairline_ok(head, p):
    """True if a skull point is inside Sky's hairline: high on the forehead, above the ears, down to the nape."""
    d = p - head.c
    az = math.atan2(d.x, -d.y)                     # 0 = straight ahead (-Y), +-pi = back
    front = max(0.0, math.cos(az))
    zline = head.eye_z + 0.055 * front + 0.03 * (1 - front) - 0.09 * max(0.0, -math.cos(az))
    if abs(math.sin(az)) > 0.75 and d.z < 0.035 and math.cos(az) > -0.4:
        return False                               # the ears stay clear
    return p.z > zline


def guides(head, n=260):
    """Guide strands: lists of points from the root to the tip."""
    out = []
    tries = 0
    while len(out) < n and tries < n * 40:
        tries += 1
        # a random point on the upper skull
        u = RNG.normal(size=3)
        u[2] = abs(u[2]) * 0.9 + 0.1
        u = Vector(u).normalized()
        root = head.c + Vector((u.x * head.r.x, u.y * head.r.y, u.z * head.r.z))
        if not hairline_ok(head, root):
            continue
        d = root - head.c
        az = math.atan2(d.x, -d.y)
        side = math.copysign(1.0, d.x) if abs(d.x) > 1e-4 else 1.0
        back = max(0.0, -math.cos(az))
        frontish = max(0.0, math.cos(az))
        # where this strand ends: the back reaches past the shoulders, the face pieces end at the jaw
        tip_z = head.eye_z - (0.125 + 0.10 * back - 0.01 * frontish) + RNG.normal(0, 0.012)
        out.append(_grow(head, root, az, side, tip_z, frontish))
    return out


def _grow(head, root, az, side, tip_z, frontish, seg=16):
    """One guide strand: off the scalp along the surface, away from the parting, then down; volume grows
    below the crown and waves grow toward the tips."""
    pts = [root.copy()]
    n = (root - head.c)
    n = Vector((n.x / head.r.x ** 2, n.y / head.r.y ** 2, n.z / head.r.z ** 2)).normalized()
    want = Vector((side * (0.9 + 0.5 * frontish), 0.25 * max(0.0, -math.cos(az)), -1.0))
    tang = (want - n * want.dot(n)).normalized()
    vel = (tang * 0.92 + n * 0.12).normalized()
    length = (root.z - tip_z) * 1.18 + 0.05
    step = length / seg
    ph = RNG.uniform(0, 6.28)
    freq = RNG.uniform(8.0, 11.0)
    p = root.copy()
    for i in range(1, seg + 1):
        t = i / seg
        vel = (vel + Vector((0, 0, -1)) * 0.20).normalized()
        p = p + vel * step
        drop = max(0.0, min(1.0, (head.c.z + 0.04 - p.z) / 0.12))
        pad = 0.007 + 0.026 * drop * drop
        p = head.push_out(p, pad)
        d = p - head.c
        lim = 0.145 + 0.02 * t
        r = math.hypot(d.x, d.y)
        if r > lim:
            k = lim / r
            p = Vector((head.c.x + d.x * k, head.c.y + d.y * k, p.z))
        pts.append(p.copy())
    res = [pts[0]]
    for i in range(1, len(pts)):
        t = i / seg
        q = pts[i]
        tg = (pts[i] - pts[i - 1]).normalized()
        nrm = (q - head.c)
        nrm.z = 0
        nrm = nrm.normalized() if nrm.length > 1e-6 else Vector((0, -1, 0))
        bit = tg.cross(nrm).normalized()
        amp = 0.026 * max(0.0, min(1.0, (t - 0.2) * 2.0))
        w = bit * amp * math.sin(t * freq + ph) + nrm * amp * 0.6 * (0.5 + 0.5 * math.cos(t * freq + ph))
        res.append(head.push_out(q + w, 0.006))
    return res


def cards(head, gs, widths=(0.036, 0.03)):
    """Two layers of ribbons per guide (the second a little out and rotated), UV v along the strand."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    meta = []        # per vertex: (guide index, t along strand)
    vmeta = {}
    for gi_, g in enumerate(gs):
        for layer, w in enumerate(widths):
            u0 = RNG.uniform(0, 0.75)
            off = 0.006 * layer
            prev = None
            for i, p in enumerate(g):
                t = i / (len(g) - 1)
                tang = (g[min(i + 1, len(g) - 1)] - g[max(i - 1, 0)]).normalized()
                out = (p - head.c).normalized()
                side = tang.cross(out).normalized()
                if layer:
                    side = (side + out * 0.5).normalized()
                ww = w * (1.0 - 0.45 * t) * (1.0 + 0.4 * layer)
                a = bm.verts.new(p + out * off - side * ww / 2)
                b = bm.verts.new(p + out * off + side * ww / 2)
                vmeta[a] = vmeta[b] = (gi_, t)
                if prev:
                    f = bm.faces.new((prev[0], prev[1], b, a))
                    for l in f.loops:
                        vt = vmeta[l.vert][1]
                        uu = u0 + (0.25 if l.vert in (b, prev[1]) else 0.0)
                        l[uv].uv = (uu, vt * 0.98 + 0.01)
                prev = (a, b)
    me = bpy.data.meshes.new("tanu_hair")
    bm.verts.index_update()
    order = list(bm.verts)
    meta = [vmeta[v] for v in order]
    bm.to_mesh(me)
    bm.free()
    return me, meta


def scalp_cap(body, head):
    """The scalp under the hair, as a dark shell just off the skin, so no skin shows between the cards."""
    me = body.data
    keep = np.array([hairline_ok(head, Vector(v.co)) and head.inside(Vector(v.co), 0.02) > -0.2 and v.co.z > head.eye_z - 0.11 for v in me.vertices])
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep[v.index] for v in f.verts)], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    for v in bm.verts:
        v.co += v.normal * 0.004
    m = bpy.data.meshes.new("tanu_scalp")
    bm.to_mesh(m)
    bm.free()
    return m


def chains(head, rig, body_mw):
    """Bone chains round the head: N_CHAINS evenly round the back and sides, two at the front corners.
    Returns [(azimuth, [joint points in body coordinates, root first])]."""
    out = []
    azs = list(np.linspace(math.radians(70), math.radians(290), N_CHAINS)) + [math.radians(38), math.radians(-38)]
    for az in azs:
        d = Vector((math.sin(az), -math.cos(az), 0))
        back = max(0.0, -math.cos(az))
        frontish = max(0.0, math.cos(az))
        root = head.c + Vector((d.x * head.r.x * 0.9, d.y * head.r.y * 0.9, head.r.z * 0.35))
        tip_z = head.eye_z - (0.125 + 0.10 * back - 0.01 * frontish)
        js = []
        for j in range(CHAIN_BONES + 1):
            t = j / CHAIN_BONES
            z = root.z + (tip_z - root.z) * t
            rr = 0.11 + 0.035 * t
            js.append(Vector((head.c.x + d.x * rr, head.c.y + d.y * rr * 0.95, z)))
        out.append((az, js))
    return out


def add_bones(rig, body, chs):
    """Hair bones under Bip01 Head, in the armature's rest space."""
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = rig.data.edit_bones
    to_arm = rig.matrix_world.inverted() @ body.matrix_world
    names = []
    for c, (az, js) in enumerate(chs):
        parent = eb["Bip01 Head"]
        row = []
        for j in range(CHAIN_BONES):
            n = f"Hair{c:02d}_{j}"
            e = eb.new(n)
            e.head = to_arm @ js[j]
            e.tail = to_arm @ js[j + 1]
            e.parent = parent
            e.use_connect = j > 0
            e.use_deform = True
            parent = e
            row.append(n)
        names.append(row)
    bpy.ops.object.mode_set(mode="OBJECT")
    return names


def skin_cards(hair, meta, gs, head, chs, names):
    """Each card follows the two chains nearest its root's azimuth, and slides from the head to the chain's tip bones."""
    azs = np.array([a for a, _ in chs])
    groups = {}
    hg = hair.vertex_groups.new(name="Bip01 Head")
    for row in names:
        for n in row:
            groups[n] = hair.vertex_groups.new(name=n)
    groot_az = []
    for g in gs:
        d = g[0] - head.c
        groot_az.append(math.atan2(d.x, -d.y) % (2 * math.pi))
    for vi, (gidx, t) in enumerate(meta):
        a = groot_az[gidx]
        diff = np.abs((azs % (2 * math.pi)) - a)
        diff = np.minimum(diff, 2 * math.pi - diff)
        near = np.argsort(diff)[:2]
        wa = 1.0 / np.maximum(diff[near], 0.05)
        wa = wa / wa.sum()
        root_w = max(0.0, 1.0 - t / 0.12)
        hg.add([vi], root_w, "REPLACE")
        pos = min(t * CHAIN_BONES, CHAIN_BONES - 1e-3)
        j = int(pos)
        f = pos - j
        for ci, w in zip(near, wa):
            for jj, ww in ((j, 1 - f), (min(j + 1, CHAIN_BONES - 1), f)):
                val = (1 - root_w) * w * ww
                if val > 1e-3:
                    g = groups[names[ci][jj]]
                    g.add([vi], val, "ADD")


def grow(body, rig, eyes, out_dir, log=print):
    head = Head(body, eyes)
    log(f"HAIR head centre {tuple(round(x, 3) for x in head.c)}, radii {tuple(round(x, 3) for x in head.r)}, eyes {head.eye_z:.3f}")
    game = bool(os.environ.get("GAME"))
    gs = guides(head, n=150 if game else 260)
    me, meta = cards(head, gs, widths=(0.044,) if game else (0.036, 0.03))
    hair = bpy.data.objects.new("tanu_hair", me)
    bpy.context.scene.collection.objects.link(hair)
    tex = strand_texture(os.path.join(out_dir, "tanu_hair_strands.png"))
    hm = hair_material(tex)
    me.materials.append(hm)
    for p in me.polygons:
        p.use_smooth = True
    cap = bpy.data.objects.new("tanu_scalp", scalp_cap(body, head))
    bpy.context.scene.collection.objects.link(cap)
    cm = bpy.data.materials.new("tanu_scalp")
    cm.use_nodes = True
    cm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*ROOT_RGB, 1)
    cm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
    cap.data.materials.clear()
    cap.data.materials.append(cm)
    chs = chains(head, rig, body.matrix_world)
    names = add_bones(rig, body, chs)
    skin_cards(hair, meta, gs, head, chs, names)
    cap.vertex_groups.new(name="Bip01 Head").add(list(range(len(cap.data.vertices))), 1.0, "REPLACE")
    for o in (hair, cap):
        o.parent = rig
        o.matrix_parent_inverse = body.matrix_parent_inverse.copy()
        o.matrix_basis = body.matrix_basis.copy()
        m = o.modifiers.new("Armature", "ARMATURE")
        m.object = rig
    log(f"HAIR {len(gs)} guide strands, {len(me.polygons)} card faces, {len(cap.data.polygons)} scalp faces, {len(chs)} chains of {CHAIN_BONES} bones")
    return [hair, cap], names
