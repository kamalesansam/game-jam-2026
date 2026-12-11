"""Tanu, step 3: Sky's outfit on the Fab body, built in the skeleton's rest pose.

From Sky's sheet: a black ribbed turtleneck, slim dark trousers, black ankle boots, and over them a belted,
knee-length slate trench coat worn open, with the legs showing between its front panels.

- Turtleneck, trousers and boots are the body's own surface, re-dressed: faces in each region take the cloth
  material, are pushed out a few millimetres and smoothed, so close-fitting clothes can never cut through skin.
- The coat is its own mesh: a shell over the torso and arms, a collar, a belt, and an A-line skirt from the belt
  to the knee, open at the front. It is skinned to the same bones (the skirt shares its weight between the
  pelvis and both thighs, so it sways without tearing).
- Materials come from the HAIRLINE pack (slate-coat, black-knit, charcoal-twill, leather), tiled by their
  stated repeat size.

Library use (from fab_tanu.py):  fab_outfit.dress(body, rig, pack_dir) -> [coat object]
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector

def _mix_sock(node, kind, name):
    """The colour socket of a Mix node set to RGBA (its float and vector sockets share the same names)."""
    socks = node.inputs if kind == "in" else node.outputs
    return [x for x in socks if x.name == name and x.type == "RGBA"][0]



def _weights(obj):
    names = [g.name for g in obj.vertex_groups]
    W = np.zeros((len(obj.data.vertices), len(names)), np.float32)
    for v in obj.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    return W, {n: i for i, n in enumerate(names)}


def _w(W, gi, *names):
    out = np.zeros(len(W), np.float32)
    for n in names:
        if n in gi:
            out += W[:, gi[n]]
    return out


def pack_material(name, pack, mid, tile_m=None, tint=(1, 1, 1), rough_scale=1.0, sheen=0.0, normal=0.7):
    """Principled material from one of the pack's diff/arm/nor_gl sets, repeated every tile_m metres (via UV scale)."""
    import json
    cat = {m["id"]: m for m in json.load(open(os.path.join(pack, "Materials", "materials.json")))}
    c = cat[mid]
    tile_m = tile_m or c["tile_metres"]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    N, L = nt.nodes.new, nt.links.new
    uv = N("ShaderNodeTexCoord")
    mp = N("ShaderNodeMapping")
    s = 1.0 / tile_m * 0.55            # body UV tiles span roughly half a metre to a metre of surface
    mp.inputs["Scale"].default_value = (s, s, s)
    L(uv.outputs["UV"], mp.inputs[0])

    def tex(key, noncolor):
        t = N("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(pack, c[key]), check_existing=True)
        if noncolor:
            t.image.colorspace_settings.name = "Non-Color"
        L(mp.outputs[0], t.inputs[0])
        return t

    d = tex("diff", False)
    if tint != (1, 1, 1):
        mx = N("ShaderNodeMix")
        mx.data_type = "RGBA"
        mx.blend_type = "MULTIPLY"
        mx.inputs["Factor"].default_value = 1.0
        L(d.outputs["Color"], _mix_sock(mx, "in", "A"))
        _mix_sock(mx, "in", "B").default_value = (*tint, 1)
        L(_mix_sock(mx, "out", "Result"), b.inputs["Base Color"])
    else:
        L(d.outputs["Color"], b.inputs["Base Color"])
    a = tex("arm", True)
    sp = N("ShaderNodeSeparateColor")
    L(a.outputs["Color"], sp.inputs[0])
    if rough_scale != 1.0:
        r = N("ShaderNodeMath")
        r.operation = "MULTIPLY"
        r.inputs[1].default_value = rough_scale
        L(sp.outputs["Green"], r.inputs[0])
        L(r.outputs[0], b.inputs["Roughness"])
    else:
        L(sp.outputs["Green"], b.inputs["Roughness"])
    L(sp.outputs["Blue"], b.inputs["Metallic"])
    n = tex("nor_gl", True)
    nm = N("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = normal
    L(n.outputs["Color"], nm.inputs["Color"])
    L(nm.outputs["Normal"], b.inputs["Normal"])
    if sheen and "Sheen Weight" in b.inputs:
        b.inputs["Sheen Weight"].default_value = sheen
    return m


def _laplace(co, edges, mask, iters, lam=0.5):
    """Smooth only the masked vertices (their neighbours stay put)."""
    nv = len(co)
    deg = np.zeros(nv)
    np.add.at(deg, edges[:, 0], 1)
    np.add.at(deg, edges[:, 1], 1)
    deg = np.maximum(deg, 1)
    for _ in range(iters):
        acc = np.zeros_like(co)
        np.add.at(acc, edges[:, 0], co[edges[:, 1]])
        np.add.at(acc, edges[:, 1], co[edges[:, 0]])
        avg = acc / deg[:, None]
        co = np.where(mask[:, None], co + lam * (avg - co), co)
    return co


def _boot_hull(co, mask, edges, pad=0.004):
    """Wrap each foot in the convex hull of its own points: a closed, smooth shoe instead of toes."""
    from mathutils.bvhtree import BVHTree
    co = co.copy()
    idx = np.where(mask)[0]
    if not len(idx):
        return co
    cx = float(np.median(co[:, 0]))
    for side in (idx[co[idx, 0] > cx], idx[co[idx, 0] <= cx]):
        if len(side) < 8:
            continue
        bm = bmesh.new()
        for p in co[side]:
            bm.verts.new(p)
        res = bmesh.ops.convex_hull(bm, input=bm.verts)
        loose = {g for g in res["geom_interior"] + res["geom_unused"] if isinstance(g, bmesh.types.BMVert)}
        bmesh.ops.delete(bm, geom=list(loose), context="VERTS")
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        tree = BVHTree.FromBMesh(bm)
        for i in side:
            loc, n, _, _ = tree.find_nearest(Vector(co[i]))
            if loc is not None:
                co[i] = np.array(loc + n * pad)
        bm.free()
    # the hull's flat facets read as hard-edged: relax them a little, without letting the toes come back
    return _laplace(co, edges, mask, iters=4, lam=0.4)


def redress_body(body, pack, log=print, parts=("top", "trousers", "boots")):
    """Turtleneck, trousers and boots on the body's own surface (only the parts listed)."""
    me = body.data
    W, gi = _weights(body)
    co = np.array([v.co[:] for v in me.vertices])
    nrm = np.array([v.normal[:] for v in me.vertices])
    z = co[:, 2]
    head = _w(W, gi, "Bip01 Head")
    neck_z = float(np.median(co[_w(W, gi, "Bip01 Neck") > 0.5][:, 2])) if (_w(W, gi, "Bip01 Neck") > 0.5).any() else 1.45
    chin_z = neck_z + 0.045                      # the roll of the turtleneck reaches up under the jaw
    hands = _w(W, gi, "Bip01 L Hand", "Bip01 R Hand", *[f"Bip01 {s} Finger{i}{j}" for s in "LR" for i in range(5) for j in ("", "1", "2")])
    feet = _w(W, gi, "Bip01 L Foot", "Bip01 R Foot", "Bip01 L Toe0", "Bip01 R Toe0")
    legs = _w(W, gi, "Bip01 L Thigh", "Bip01 R Thigh", "Bip01 L Calf", "Bip01 R Calf")
    pelvis = _w(W, gi, "Bip01 Pelvis")
    ankle_z = float(np.percentile(co[feet > 0.5][:, 2], 95)) if (feet > 0.5).any() else 0.10
    boot_top = max(ankle_z + 0.07, 0.15)          # ankle boots: a hand's width above the ankle bone
    waist_z = float(np.percentile(co[pelvis > 0.4][:, 2], 85)) if (pelvis > 0.4).any() else 0.95

    region = np.full(len(co), -1)
    region[(z < boot_top) & (hands < 0.3)] = 2                                   # boots
    region[(region < 0) & (z < waist_z) & (hands < 0.3)] = 1                   # trousers
    region[(region < 0) & (hands < 0.5) & ((head < 0.5) | (z < chin_z))] = 0   # turtleneck: torso, arms, neck
    for name, r in (("top", 0), ("trousers", 1), ("boots", 2)):
        if name not in parts:
            region[region == r] = -1
    mats = [pack_material("tanu_turtleneck", pack, "black-knit", tint=(0.55, 0.55, 0.58), rough_scale=1.1),
            pack_material("tanu_trousers", pack, "charcoal-twill", tint=(0.45, 0.45, 0.48)),
            pack_material("tanu_boots", pack, "leather", tint=(0.35, 0.35, 0.37), rough_scale=0.6, normal=0.4)]
    base = len(me.materials)
    for m in mats:
        me.materials.append(m)
    keep_skin = {i for i, m in enumerate(me.materials) if m and m.name in ("Eyelash",)}
    for p in me.polygons:
        if p.material_index in keep_skin:
            continue
        r = region[list(p.vertices)]
        if (r >= 0).all():
            p.material_index = base + int(np.bincount(r).argmax())
    # push each region out and smooth away the anatomy under it
    off = np.where(region == 0, 0.004, np.where(region == 1, 0.006, np.where(region == 2, 0.008, 0.0)))
    flare = np.clip((0.40 - z) / 0.30, 0, 1) * 0.012 * (region == 1)            # trousers widen a little toward the ankle
    edges = np.array([e.vertices[:] for e in me.edges])
    co2 = co + nrm * (off + flare)[:, None]
    co2 = _laplace(co2, edges, region >= 0, iters=6, lam=0.45)
    co2 = _boot_hull(co2, region == 2, edges)                                   # boots: no toes, a closed shoe shape
    me.vertices.foreach_set("co", co2.reshape(-1))
    me.update()
    log(f"OUTFIT body re-dressed: turtleneck {int((region == 0).sum())} vertices, trousers {int((region == 1).sum())}, "
        f"boots {int((region == 2).sum())}; waist {waist_z:.3f} m, boot top {boot_top:.3f} m")
    return dict(waist_z=waist_z, neck_z=neck_z, ankle_z=ankle_z)


def coat_shell(body, rig, pack, info, log=print):
    """Upper coat: the torso and arms of the body, pushed out and smoothed, open in a V at the front."""
    me = body.data
    W, gi = _weights(body)
    co = np.array([v.co[:] for v in me.vertices])
    z = co[:, 2]
    torso = _w(W, gi, "Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2", "Bip01 L Clavicle", "Bip01 R Clavicle", "Bip01 Neck")
    arms = _w(W, gi, "Bip01 L UpperArm", "Bip01 R UpperArm", "Bip01 L Forearm", "Bip01 R Forearm")
    hands = _w(W, gi, "Bip01 L Hand", "Bip01 R Hand")
    waist, neck = info["waist_z"], info["neck_z"]
    keep = ((torso + arms) > 0.5) & (hands < 0.2) & (z > waist - 0.02) & (z < neck - 0.01)
    # the V of the open front: from the belt (closed) to the collar bones
    tc = co[torso > 0.5]
    cx0, cy0 = float(np.median(tc[:, 0])), float(np.median(tc[:, 1]))
    vfront = (co[:, 1] < cy0 - 0.02) & (np.abs(co[:, 0] - cx0) < np.clip((z - (waist + 0.10)) / 0.30, 0, 1) * 0.085) & (torso > 0.5)
    keep &= ~vfront
    new = bpy.data.meshes.new("tanu_coat")
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep[v.index] for v in f.verts)], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(new)
    bm.free()
    coat = bpy.data.objects.new("tanu_coat", new)
    bpy.context.scene.collection.objects.link(coat)
    for g in body.vertex_groups:
        coat.vertex_groups.new(name=g.name)
    # (bmesh keeps the deform layer, so the weights came across with the vertices)
    c = np.array([v.co[:] for v in new.vertices])
    n = np.array([v.normal[:] for v in new.vertices])
    cz = c[:, 2]
    off = 0.016 + 0.006 * np.clip((cz - (neck - 0.25)) / 0.2, 0, 1)            # a little fuller at the shoulders
    c = c + n * off[:, None]
    e = np.array([ed.vertices[:] for ed in new.edges])
    c = _laplace(c, e, np.ones(len(c), bool), iters=30, lam=0.5)
    new.vertices.foreach_set("co", c.reshape(-1))
    new.update()
    log(f"OUTFIT coat shell {len(new.polygons)} faces")
    return coat


def _ring_section(body_co, z, band, center):
    """Half-widths of the body around height z (x and y, from the centre), over a thin band."""
    sel = np.abs(body_co[:, 2] - z) < band
    pts = body_co[sel]
    if len(pts) < 10:
        return 0.15, 0.11
    rx = np.percentile(np.abs(pts[:, 0] - center[0]), 98)
    ry0 = center[1] - np.percentile(pts[:, 1], 2)
    ry1 = np.percentile(pts[:, 1], 98) - center[1]
    return float(rx), float(max(ry0, ry1))


def coat_skirt(body, rig, info, seg=56, rows=16, log=print):
    """A-line skirt from the belt to the knee, open at the front, as rings around the hips and thighs."""
    me = body.data
    W, gi = _weights(body)
    co = np.array([v.co[:] for v in me.vertices])
    legs_hips = (_w(W, gi, "Bip01 Pelvis", "Bip01 L Thigh", "Bip01 R Thigh", "Bip01 L Calf", "Bip01 R Calf") > 0.3)
    lc = co[legs_hips]
    center = Vector((float(np.median(lc[:, 0])), float(np.median(lc[:, 1])), 0))
    z_top = info["waist_z"] - 0.01
    knee = rig.matrix_world @ rig.pose.bones["Bip01 L Calf"].head
    z_hem = knee.z - 0.02
    bm = bmesh.new()
    ring_verts = []
    hip_rx, hip_ry = 0.0, 0.0
    for r in range(rows + 1):
        t = r / rows
        z = z_top + (z_hem - z_top) * t
        rx, ry = _ring_section(lc, z, 0.02, center)
        hip_rx, hip_ry = max(hip_rx, rx), max(hip_ry, ry)
        # never narrower than the hips above (cloth falls straight from them), plus air and an A-line flare
        rx = max(rx, hip_rx) + 0.022 + 0.05 * t
        ry = max(ry, hip_ry) + 0.022 + 0.03 * t
        gap = math.radians(6 + 30 * t)                     # half-angle of the front opening, widening downward
        ring = []
        for k in range(seg + 1):
            a = -math.pi / 2 + gap + (2 * math.pi - 2 * gap) * k / seg      # starts just right of front centre
            x = center.x + rx * math.cos(a)
            y = center.y + ry * math.sin(a)
            # the hem rises a touch at the front panels' inner edges, as a worn coat does
            ring.append(bm.verts.new((x, y, z)))
        ring_verts.append(ring)
    for r in range(rows):
        for k in range(seg):
            bm.faces.new((ring_verts[r][k], ring_verts[r][k + 1], ring_verts[r + 1][k + 1], ring_verts[r + 1][k]))
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for l in f.loops:
            p = l.vert.co
            ang = math.atan2(p.y - center.y, p.x - center.x)
            l[uv].uv = (ang / (2 * math.pi) * 2.2, (p.z - z_hem) * 1.6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me2 = bpy.data.meshes.new("tanu_coat_skirt")
    bm.to_mesh(me2)
    bm.free()
    sk = bpy.data.objects.new("tanu_coat_skirt", me2)
    bpy.context.scene.collection.objects.link(sk)
    # weights: the pelvis carries the top; lower down each side shares with its thigh
    for n in ("Bip01 Pelvis", "Bip01 L Thigh", "Bip01 R Thigh"):
        sk.vertex_groups.new(name=n)
    for v in me2.vertices:
        t = (z_top - v.co.z) / (z_top - z_hem)
        share = 0.38 * max(0.0, min(1.0, t)) ** 1.3
        side = max(0.0, min(1.0, 0.5 + 0.5 * (v.co.x - center.x) / 0.12))
        sk.vertex_groups["Bip01 Pelvis"].add([v.index], 1.0 - share, "REPLACE")
        if share > 0:
            sk.vertex_groups["Bip01 L Thigh"].add([v.index], share * side, "REPLACE")
            sk.vertex_groups["Bip01 R Thigh"].add([v.index], share * (1 - side), "REPLACE")
    log(f"OUTFIT coat skirt {len(me2.polygons)} faces, belt {z_top:.3f} m to hem {z_hem:.3f} m")
    return sk, center, z_top


def belt_and_collar(body, info, center, z_belt, log=print):
    """A leather belt band over the seam, and a turned-down collar round the neck."""
    me = body.data
    W, gi = _weights(body)
    co = np.array([v.co[:] for v in me.vertices])
    core = _w(W, gi, "Bip01 Pelvis", "Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2", "Bip01 Neck", "Bip01 L Thigh", "Bip01 R Thigh") > 0.4
    co = co[core]                     # never the arms, which hang beside the waist in the rest pose
    objs = []

    def band(name, z0, z1, pad, flare=0.0, seg=48, open_front=0.0):
        zm = 0.5 * (z0 + z1)
        near = co[np.abs(co[:, 2] - zm) < 0.02]
        c0 = center if name != "tanu_collar" else Vector((float(np.median(near[:, 0])), float(np.median(near[:, 1])), 0))
        rx, ry = _ring_section(co, zm, 0.015, c0)
        bm = bmesh.new()
        rings = []
        for zi, z in enumerate((z0, z1)):
            ring = []
            p = pad + (flare if zi == 1 else 0.0)
            for k in range(seg + 1):
                a = -math.pi / 2 + open_front + (2 * math.pi - 2 * open_front) * k / seg
                ring.append(bm.verts.new((c0.x + (rx + p) * math.cos(a), c0.y + (ry + p) * math.sin(a), z)))
            rings.append(ring)
        for k in range(seg):
            bm.faces.new((rings[0][k], rings[0][k + 1], rings[1][k + 1], rings[1][k]))
        uv = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for l in f.loops:
                l[uv].uv = (math.atan2(l.vert.co.y - c0.y, l.vert.co.x - c0.x) * 0.6, l.vert.co.z * 3)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m = bpy.data.meshes.new(name)
        bm.to_mesh(m)
        bm.free()
        o = bpy.data.objects.new(name, m)
        bpy.context.scene.collection.objects.link(o)
        objs.append(o)
        return o

    belt = band("tanu_belt", z_belt - 0.02, z_belt + 0.02, 0.030)
    nz = info["neck_z"]
    collar = band("tanu_collar", nz - 0.045, nz + 0.005, 0.024, flare=0.012, open_front=math.radians(55))
    log("OUTFIT belt and collar added")
    return belt, collar


def dress(body, rig, pack, log=print):
    info = redress_body(body, pack, log=log)
    coat = coat_shell(body, rig, pack, info, log=log)
    skirt, center, z_belt = coat_skirt(body, rig, info, log=log)
    belt, collar = belt_and_collar(body, info, center, z_belt, log=log)
    coat_mat = pack_material("tanu_coat", pack, "slate-coat", tint=(0.16, 0.15, 0.15), rough_scale=0.95)
    leather = pack_material("tanu_belt", pack, "leather", tint=(0.3, 0.3, 0.32), rough_scale=0.55, normal=0.4)
    for o, m in ((coat, coat_mat), (skirt, coat_mat), (collar, coat_mat), (belt, leather)):
        o.data.materials.clear()
        o.data.materials.append(m)
    # skin the new pieces: the shell kept the body's weights; belt and collar follow pelvis and neck
    for o, bone in ((belt, "Bip01 Pelvis"), (collar, "Bip01 Spine2")):
        g = o.vertex_groups.new(name=bone)
        g.add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
    for o in (coat, skirt, belt, collar):
        # every piece was built in the body's own coordinates: give it the body's place under the rig
        o.parent = rig
        o.matrix_parent_inverse = body.matrix_parent_inverse.copy()
        o.matrix_basis = body.matrix_basis.copy()
        m = o.modifiers.new("Armature", "ARMATURE")
        m.object = rig
        for p in o.data.polygons:
            p.use_smooth = True
    return [coat, skirt, belt, collar]
