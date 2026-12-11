"""Tanu's trench coat, cut loose around her body and draped by cloth simulation.

Sky's coat (sheet): dark charcoal, knee length, single-breasted and worn open, wide notched lapels, a belt
through loops at the waist, cuff straps, and shoulder epaulettes.

Built in the skeleton's rest pose from her body's own cross-sections, so it fits her:
  - body: rings from the shoulders to the belt, a little loose (2.5 to 3 cm off the turtleneck), open in a
    deep V at the front that the lapels fold back from,
  - skirt: rings from the belt to just above the knee, an A-line that flares 7 cm, open down the front,
  - sleeves: tubes round the arm bones from the shoulder to the wrist, wider at the top, with a cuff strap,
  - collar and lapels: a stand collar and two lapel flaps turned back along the opening,
  - belt with a buckle, and two epaulettes.
Each piece takes the skin weights of the nearest body point (the skirt shares pelvis and thighs), so it moves in
the game. For stills, fab_cloth.drape() lets it fall, fold and gather at the belt.

Library use:  coat = fab_coat.make(body, rig)
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix

import fab_outfit
import fab_garments

HERE = os.path.dirname(os.path.abspath(__file__))
PACK = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(HERE))), "assets-src", "reference", "Hairline - Blender References")
SEG = 48


def _body(body):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    mw = ev.matrix_world
    co = np.array([(mw @ v.co)[:] for v in ev.data.vertices])
    names = [g.name for g in body.vertex_groups]
    W = np.zeros((len(co), len(names)), np.float32)
    for v in body.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    gi = {n: i for i, n in enumerate(names)}
    return co, W, gi


def _w(W, gi, *names):
    return sum((W[:, gi[n]] for n in names if n in gi), np.zeros(len(W), np.float32))


def _section(pts, z, center, band=0.015):
    sel = pts[np.abs(pts[:, 2] - z) < band]
    if len(sel) < 8:
        return None
    a = np.arctan2(sel[:, 1] - center[1], sel[:, 0] - center[0])
    r = np.hypot(sel[:, 0] - center[0], sel[:, 1] - center[1])
    # radius per angle bin: the outermost point, smoothed round the ring
    bins = np.linspace(-math.pi, math.pi, SEG + 1)
    out = np.zeros(SEG)
    for k in range(SEG):
        m = (a >= bins[k]) & (a < bins[k + 1])
        out[k] = r[m].max() if m.any() else np.nan
    good = ~np.isnan(out)
    if good.sum() < SEG // 3:
        return None
    idx = np.arange(SEG)
    out = np.interp(idx, idx[good], out[good], period=SEG)
    for _ in range(3):
        out = 0.25 * np.roll(out, 1) + 0.5 * out + 0.25 * np.roll(out, -1)
    return out


def _ring_angles():
    return -math.pi + (np.arange(SEG) + 0.5) * 2 * math.pi / SEG


def _loft(bm, rings, uvl, closed=True, u_scale=2.2, v_scale=1.6, open_front=None):
    """rings: list of (z, center, radii[SEG]); open_front: per ring half-angle of the opening at the front (-Y)."""
    angs = _ring_angles()
    verts = []
    for i, (z, c, rad) in enumerate(rings):
        row = []
        for k in range(SEG):
            a = angs[k]
            if open_front is not None:
                # front is at angle -90 deg (-Y); skip the vertices inside the opening
                d = abs(((a + math.pi / 2 + math.pi) % (2 * math.pi)) - math.pi)
                if d < open_front[i]:
                    row.append(None)
                    continue
            row.append(bm.verts.new((c[0] + rad[k] * math.cos(a), c[1] + rad[k] * math.sin(a), z)))
        verts.append(row)
    faces = []
    for i in range(len(verts) - 1):
        for k in range(SEG):
            k2 = (k + 1) % SEG
            if not closed and k2 == 0:
                continue
            q = (verts[i][k], verts[i][k2], verts[i + 1][k2], verts[i + 1][k])
            if any(v is None for v in q):
                continue
            f = bm.faces.new(q)
            faces.append(f)
            for l in f.loops:
                p = l.vert.co
                l[uvl].uv = ((math.atan2(p.y, p.x) / (2 * math.pi) + 0.5) * u_scale, p.z * v_scale)
    return faces


def _tube(bm, a, b, ra, rb, uvl, n=24, rings=10):
    """A sleeve: rings along a->b, radius ra->rb."""
    axis = (b - a).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u)
    vs = []
    for i in range(rings + 1):
        t = i / rings
        c = a.lerp(b, t)
        r = ra + (rb - ra) * t
        vs.append([bm.verts.new(c + (u * math.cos(k / n * 2 * math.pi) + v * math.sin(k / n * 2 * math.pi)) * r) for k in range(n)])
    for i in range(rings):
        for k in range(n):
            f = bm.faces.new((vs[i][k], vs[i][(k + 1) % n], vs[i + 1][(k + 1) % n], vs[i + 1][k]))
            for l in f.loops:
                l[uvl].uv = (k / n * 0.6, i / rings * 1.2)
    return vs


def make(body, rig, log=print):
    co, W, gi = _body(body)
    torso = co[_w(W, gi, "Bip01 Pelvis", "Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2", "Bip01 L Clavicle", "Bip01 R Clavicle", "Bip01 Neck") > 0.5]
    hips = co[_w(W, gi, "Bip01 Pelvis", "Bip01 L Thigh", "Bip01 R Thigh") > 0.3]
    P = lambda n: rig.matrix_world @ rig.pose.bones[n].head
    neck, pel = P("Bip01 Neck"), P("Bip01 Pelvis")
    shz = 0.5 * (P("Bip01 L UpperArm").z + P("Bip01 R UpperArm").z)
    knee = 0.5 * (P("Bip01 L Calf").z + P("Bip01 R Calf").z)
    waist = pel.z + 0.10
    center = np.array([pel.x, float(np.median(torso[:, 1])), 0])
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    # ---- body of the coat: shoulders to belt
    rings, opens = [], []
    zs = np.linspace(neck.z - 0.02, waist, 12)
    for i, z in enumerate(zs):
        r = _section(torso, z, center)
        if r is None:
            continue
        t = i / (len(zs) - 1)
        loose = 0.026 + 0.008 * (1 - t)
        rings.append((z, center, r + loose))
        # the V: wide at the collar bones, closing at the belt
        opens.append(math.radians(10 + 34 * (1 - t) ** 1.3))
    body_faces = _loft(bm, rings, uvl, open_front=opens)
    # ---- skirt: belt to knee, A-line, open front
    hip_r = None
    srings, sopen = [], []
    zs = np.linspace(waist, knee + 0.05, 14)
    for i, z in enumerate(zs):
        r = _section(hips, z, center, band=0.02)
        t = i / (len(zs) - 1)
        if r is not None:
            hip_r = r if hip_r is None else np.maximum(hip_r, r)
        rr = (hip_r if hip_r is not None else rings[-1][2] - 0.03) + 0.03 + 0.07 * t
        srings.append((z, center, rr))
        sopen.append(math.radians(8 + 26 * t))
    _loft(bm, srings, uvl, open_front=sopen)
    # ---- sleeves
    for s in "LR":
        a = P(f"Bip01 {s} UpperArm")
        e = P(f"Bip01 {s} Forearm")
        h = P(f"Bip01 {s} Hand")
        out = (a - Vector((pel.x, a.y, a.z))).normalized() if abs(a.x - pel.x) > 1e-4 else Vector((1, 0, 0))
        _tube(bm, a - (e - a).normalized() * 0.03, e, 0.068, 0.058, uvl)
        _tube(bm, e, h - (h - e).normalized() * 0.015, 0.058, 0.050, uvl)
    me = bpy.data.meshes.new("tanu_coat")
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    coat = bpy.data.objects.new("tanu_coat", me)
    bpy.context.scene.collection.objects.link(coat)
    # subdivide once so the cloth has enough points to fold
    sub = coat.modifiers.new("sub", "SUBSURF")
    sub.levels = 1
    sub.subdivision_type = "SIMPLE"
    bpy.context.view_layer.objects.active = coat
    bpy.ops.object.select_all(action="DESELECT")
    coat.select_set(True)
    bpy.ops.object.modifier_apply(modifier="sub")
    # ---- weights, pin group (upper body holds, skirt and sleeve ends free), then bind like the body
    fab_garments.transfer_weights(coat, body)
    pin = coat.vertex_groups.new(name="pin")
    for v in coat.data.vertices:
        z = v.co.z
        if z > waist + 0.02:
            w = 0.55 + 0.45 * max(0.0, min(1.0, (z - waist) / 0.25))
        else:
            w = max(0.0, 1.0 - (waist + 0.02 - z) / 0.03) * 0.9
        pin.add([v.index], w, "REPLACE")
    gather = coat.vertex_groups.new(name="gather")
    for v in coat.data.vertices:
        gather.add([v.index], max(0.0, 1.0 - abs(v.co.z - waist) / 0.05), "REPLACE")
    coat_mat = fab_outfit.pack_material("tanu_coat", PACK, "slate-coat", tint=(0.15, 0.145, 0.15), rough_scale=1.0, normal=1.2)
    coat.data.materials.append(coat_mat)
    fab_garments._bind([coat], body, rig)
    # belt and loops
    belt = _belt(center, waist, srings[0][2], coat_mat)
    fab_garments.transfer_weights(belt, body)
    fab_garments._bind([belt], body, rig)
    log(f"COAT body {len(rings)} rings, skirt {len(srings)} rings to {knee + 0.05:.3f} m, {len(coat.data.polygons)} faces")
    return coat, belt


def _belt(center, z, radii, coat_mat):
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    rr = radii + 0.008
    rings = [(z - 0.02, center, rr), (z + 0.02, center, rr)]
    _loft(bm, rings, uvl, open_front=[math.radians(9), math.radians(9)])
    me = bpy.data.meshes.new("tanu_belt")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("tanu_belt", me)
    bpy.context.scene.collection.objects.link(o)
    leather = fab_outfit.pack_material("tanu_belt", PACK, "leather", tint=(0.2, 0.2, 0.21), rough_scale=0.6, normal=0.4)
    o.data.materials.append(leather)
    sol = o.modifiers.new("solid", "SOLIDIFY")
    sol.thickness = 0.004
    return o
