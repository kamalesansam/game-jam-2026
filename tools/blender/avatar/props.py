"""Worn props as real geometry (Blender half; sheet_props.py is the plain python half used by loft.py).

Entry point for build.py:   add_props(character_id, rig, body, meta) -> list of new objects
Entry point for export.py:  export_ready(rig, out_id)                -> list of prop objects, game materials on

For Sam this builds the black over-ear headphones he wears round his neck on the sheet: two cups (ear
cushion, hard shell, outer cap with the glowing ring), the two forks that hold them, the sliders and the
band behind the neck. Where they go was measured on the sheets by sheet_props.py and stored in
<id>.json under props.headphones.place (metres, sheet pose), and loft.py already cut their seat into
the body, so nothing has to be pushed about here.

The headphones are one mesh object, <id>_headphones, a child of the rig with an Armature modifier. Every
vertex carries the same bone weights, so the hard parts never bend: they ride the collar as one piece.
For any other character add_props does nothing and returns an empty list.

Call add_props while the body still stands in the sheet's pose on the fitted rig (right after build.py
prints UNPOSE). Env: PROP_DETAIL=game|still overrides the level of detail, which otherwise follows TRIS
(game is about 1,500 triangles, still about 9,000 for close renders); PROP_GLOW scales the ring's light.
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
PACK = os.path.join(ROOT, "assets-src", "reference", "Hairline - Blender References", "Materials")
TAG = "avatar_prop"                      # custom property that marks a prop object

# material slots of the headphones, and the pack surface each one uses (id, metres per repeat)
SLOTS = ["plastic", "cushion", "ring", "grille"]
SURFACE = {"plastic": ("black-plastic", 0.16), "cushion": ("leather", 0.15), "grille": ("mesh", 0.10), "ring": (None, 0.1)}
# plain values for the game (no textures): base colour (linear), roughness
GAME = {"plastic": ((0.020, 0.021, 0.024), 0.40), "cushion": ((0.020, 0.019, 0.019), 0.62)}
RING_GLOW_STILL = 14.0                   # emission strength in the look-dev renders
RING_GLOW_GAME = 4.0                     # emissive strength written to the GLB


def add_props(character_id, rig, body, meta):
    """Build and skin the props this character wears. Returns the new objects (empty for most characters)."""
    hp = (meta.get("props") or {}).get("headphones")
    if character_id != "sam" or not hp or "place" not in hp:
        return []
    detail = os.environ.get("PROP_DETAIL") or ("still" if int(os.environ.get("TRIS", "22000")) >= 40000 else "game")
    ob = build_headphones(character_id + "_headphones", hp["place"], detail)
    ob[TAG] = "headphones"
    weights = choose_weights(ob, rig, body)
    bind(ob, rig, weights)
    print("PROPS", character_id, "headphones", detail, len(ob.data.polygons), "triangles, bound to", {k: round(v, 3) for k, v in weights.items()})
    return [ob]


# ------------------------------------------------------------------ small mesh builders
def _srgb_to_linear(c):
    return tuple(((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)


def lathe(bm, uvl, origin, axis, u, profile, segs):
    """Revolve a profile round an axis. profile: (radius, distance along the axis, material of the span that
    ends at this point). A radius of 0 closes the shape on the axis."""
    v = axis.cross(u).normalized()
    rmax = max(p[0] for p in profile)
    run = [0.0]
    for i in range(1, len(profile)):
        run.append(run[-1] + math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))
    rings = []
    for r, a, _ in profile:
        if r < 1e-6:
            rings.append([bm.verts.new(origin + axis * a)])
        else:
            rings.append([bm.verts.new(origin + axis * a + (u * math.cos(t) + v * math.sin(t)) * r)
                          for t in (2 * math.pi * j / segs for j in range(segs))])
    for i in range(1, len(profile)):
        A, B, mat = rings[i - 1], rings[i], profile[i][2]
        tile = SURFACE[mat][1]
        for j in range(segs):
            k = (j + 1) % segs
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                vs, uv = [A[0], B[j], B[k]], [((j + 0.5) / segs, run[i - 1]), (j / segs, run[i]), ((j + 1) / segs, run[i])]
            elif len(B) == 1:
                vs, uv = [A[j], B[0], A[k]], [(j / segs, run[i - 1]), ((j + 0.5) / segs, run[i]), ((j + 1) / segs, run[i - 1])]
            else:
                vs = [A[j], B[j], B[k], A[k]]
                uv = [(j / segs, run[i - 1]), (j / segs, run[i]), ((j + 1) / segs, run[i]), ((j + 1) / segs, run[i - 1])]
            f = bm.faces.new(vs)
            f.material_index = SLOTS.index(mat)
            for loop, (a_, b_) in zip(f.loops, uv):
                loop[uvl].uv = (a_ * 2 * math.pi * rmax / tile, b_ / tile)


def sweep(bm, uvl, pts, wdirs, tdirs, section, mats, scales=None):
    """Carry a closed cross section along a path and cap both ends. section: (across, through) pairs going
    round; mats: the material of each side of the section; wdirs and tdirs: the section's two axes at
    each path point; scales: optional (across, through) factors per path point, for chamfered ends."""
    n, m = len(pts), len(section)
    per = [0.0]
    for q in range(1, m + 1):
        a, b = section[q - 1], section[q % m]
        per.append(per[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    along = [0.0]
    for i in range(1, n):
        along.append(along[-1] + (pts[i] - pts[i - 1]).length)
    rings = []
    for i in range(n):
        sw, st = scales[i] if scales else (1.0, 1.0)
        rings.append([bm.verts.new(pts[i] + wdirs[i] * (w * sw) + tdirs[i] * (t * st)) for w, t in section])
    for i in range(1, n):
        for q in range(m):
            k = (q + 1) % m
            f = bm.faces.new([rings[i - 1][q], rings[i][q], rings[i][k], rings[i - 1][k]])
            f.material_index = SLOTS.index(mats[q])
            tile = SURFACE[mats[q]][1]
            for loop, (a_, b_) in zip(f.loops, [(along[i - 1], per[q]), (along[i], per[q]), (along[i], per[q + 1]), (along[i - 1], per[q + 1])]):
                loop[uvl].uv = (a_ / tile, b_ / tile)
    for ring in (rings[0], rings[-1]):
        f = bm.faces.new(ring)
        f.material_index = SLOTS.index(mats[0])
        tile = SURFACE[mats[0]][1]
        for loop, (w, t) in zip(f.loops, section):
            loop[uvl].uv = (w / tile, t / tile)


def rounded_rect(w, t, r, steps):
    """Cross section of a strip: w across, t through, corners of radius r cut into `steps` pieces.
    Goes round from the inner face (through < 0) to the outer face. Returns points and, per side, whether
    that side belongs to the inner face."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, -t / 2 + r, -90), (w / 2 - r, t / 2 - r, 0), (-w / 2 + r, t / 2 - r, 90), (-w / 2 + r, -t / 2 + r, 180)):
        for s in range(steps + 1):
            a = math.radians(a0 + 90 * s / steps)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


# ------------------------------------------------------------------ the headphones
def cup_profile(D, detail):
    """Outline of one cup from the middle of the ear side round to the middle of the outer cap.
    Distances along the axis start at the cushion's contact face."""
    pr, pi, pt, sr, T, ro, ri = D["pad_r"], D["pad_in"], D["pad_t"], D["shell_r"], D["depth"], D["ring_out"], D["ring_in"]
    mid = 0.5 * (pi + pr)
    g = "grille" if detail == "still" else "plastic"
    full = [
        (0.0, 0.62 * pt, g, 1), (pi - 0.002, 0.62 * pt, g, 1),                      # cloth over the driver, sunk in the cushion
        (pi, 0.50 * pt, "cushion", 1), (pi + 0.0012, 0.22 * pt, "cushion", 0), (pi + 0.0045, 0.06 * pt, "cushion", 1),
        (mid - 0.003, 0.0, "cushion", 1), (mid + 0.004, 0.0, "cushion", 1),          # the face that rests on the wearer
        (pr - 0.0045, 0.07 * pt, "cushion", 0), (pr - 0.0012, 0.24 * pt, "cushion", 1), (pr, 0.50 * pt, "cushion", 1),
        (pr - 0.0012, 0.76 * pt, "cushion", 0), (pr - 0.0045, 0.94 * pt, "cushion", 1), (sr + 0.0006, pt, "cushion", 1),
        (sr + 0.0006, pt + 0.0012, "plastic", 0), (sr - 0.0016, pt + 0.0022, "plastic", 0), (sr - 0.0016, pt + 0.0040, "plastic", 0),
        (sr, pt + 0.0054, "plastic", 1), (sr, T - 0.0080, "plastic", 1),             # the shell's wall
        (sr - 0.0009, T - 0.0048, "plastic", 0), (sr - 0.0034, T - 0.0020, "plastic", 1), (sr - 0.0068, T - 0.0005, "plastic", 0),
        (ro + 0.0009, T, "plastic", 1),                                              # flat rim of the cap
        (ro, T - 0.0006, "plastic", 1), (ri, T - 0.0006, "ring", 1), (ri - 0.0008, T, "plastic", 0),
        (0.6 * ri, T - 0.0007, "plastic", 1), (0.0032, T - 0.0011, "plastic", 0), (0.0032, T - 0.0022, "plastic", 0),
        (0.0, T - 0.0022, "plastic", 1),
    ]
    return [(r, a, m) for r, a, m, keep in full if keep or detail == "still"]


def build_headphones(name, P, detail):
    D = P["dims"]
    hi = detail == "still"
    segs = 48 if hi else 16
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    V = lambda a: Vector(a)

    B = P["band"]
    Np = V(B["normal"])
    path = [V(p) for p in B["path"]]
    step = 1 if hi else 6                      # 96 pieces along the band for stills, 16 for the game
    bpts = path[::step]
    if bpts[-1] != path[-1]:
        bpts.append(path[-1])

    def frames(pts):
        tds = []
        for i in range(len(pts)):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            tds.append(t.cross(Np).normalized())                 # outward, away from the neck
        return [Np] * len(pts), tds

    # band: a flat strip, outer face slightly chamfered
    w, t = D["band_w"], D["band_t"]
    if hi:
        sec = rounded_rect(w, t, 0.0024, 3)
    else:
        c = 0.002
        sec = [(-w / 2, -t / 2), (w / 2, -t / 2), (w / 2, t / 2 - c), (w / 2 - c, t / 2), (-w / 2 + c, t / 2), (-w / 2, t / 2 - c)]
    wd, td = frames(bpts)
    sweep(bm, uvl, bpts, wd, td, sec, ["plastic"] * len(sec))
    # padding under the band where it lies on the neck (stills only: it is hidden in play)
    if hi:
        a, b = int(len(path) * 0.24), int(len(path) * 0.76) + 1
        ppts = path[a:b]
        wd, td = frames(ppts)
        ppts = [p - d * (t / 2 + 0.0022) for p, d in zip(ppts, td)]
        psec = rounded_rect(w - 0.003, 0.0062, 0.0028, 3)
        n = len(ppts)
        sc = [(min(1.0, 0.55 + 0.45 * min(i, n - 1 - i) / 3.0),) * 2 for i in range(n)]
        sweep(bm, uvl, ppts, wd, td, psec, ["cushion"] * len(psec), sc)

    for side in ("L", "R"):
        c = P["cups"][side]
        A, F, piv, U = V(c["axis"]), V(c["face"]), V(c["pivot"]), V(c["up"])
        # cup: cushion, shell, cap and ring in one revolved outline
        lathe(bm, uvl, F, A, U, cup_profile(D, detail), segs)
        # fork: an arc round the shell from pivot to pivot, in the cup's own plane
        Vd = A.cross(U).normalized()
        n = 25 if hi else 9
        angs = [math.radians(-86 + 172 * i / (n - 1)) for i in range(n)]
        rad = [U * math.cos(a) + Vd * math.sin(a) for a in angs]
        ypts = [piv + r * D["yoke_r"] for r in rad]
        ysec = rounded_rect(D["yoke_w"], D["yoke_t"], 0.0013, 2) if hi else [(-D["yoke_w"] / 2, -D["yoke_t"] / 2), (D["yoke_w"] / 2, -D["yoke_t"] / 2), (D["yoke_w"] / 2, D["yoke_t"] / 2), (-D["yoke_w"] / 2, D["yoke_t"] / 2)]
        sweep(bm, uvl, ypts, [A] * n, rad, ysec, ["plastic"] * len(ysec))
        if hi:
            # pivot bosses where the fork meets the shell
            for r in (rad[0], rad[-1]):
                o = piv + r * (D["shell_r"] - 0.0015)
                h = D["yoke_r"] + D["yoke_t"] / 2 + 0.0012 - (D["shell_r"] - 0.0015)
                lathe(bm, uvl, o, r, A, [(0.0, 0.0, "plastic"), (0.0042, 0.0, "plastic"), (0.0042, h - 0.0008, "plastic"), (0.0034, h, "plastic"), (0.0, h, "plastic")], 16)
        # slider: the block at the end of the band that carries the fork
        ends = path if side == "L" else path[::-1]
        ln, k = 0.0, 1
        while ln < D["slider_len"] and k < len(ends) - 1:
            ln += (ends[k] - ends[k - 1]).length
            k += 1
        seg = ends[:k]
        t0 = (seg[0] - seg[1]).normalized()
        spts = [seg[0] + t0 * 0.006, seg[0] + t0 * 0.004] + (seg[::2] if hi else [seg[0], seg[-1]])
        spts += [spts[-1] + (seg[-1] - seg[-2]).normalized() * 0.002]
        wd, td = frames(spts if side == "L" else spts[::-1])
        if side == "R":
            td = td[::-1]
        ssec = rounded_rect(D["slider_w"], D["slider_t"], 0.003, 3 if hi else 1)
        sc = [(0.88, 0.7)] + [(1.0, 1.0)] * (len(spts) - 2) + [(0.9, 0.75)]
        sweep(bm, uvl, spts, wd, td, ssec, ["plastic"] * len(ssec), sc)
        # status light on the slider's outer face, as on the side sheets
        mid_i = len(spts) // 2
        o, tt = spts[mid_i], (spts[mid_i + 1] - spts[mid_i - 1]).normalized()
        outd = td[mid_i]
        lp = [o - tt * 0.0035 + outd * (D["slider_t"] / 2 - 0.0003), o + tt * 0.0035 + outd * (D["slider_t"] / 2 - 0.0003)]
        lsec = [(-0.0045, -0.0006), (0.0045, -0.0006), (0.0045, 0.0006), (-0.0045, 0.0006)]
        sweep(bm, uvl, lp, [Np, Np], [outd, outd], lsec, ["ring"] * 4)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    limit = math.radians(38 if hi else 44)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > limit:
            e.smooth = False
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    glow = float(os.environ.get("PROP_GLOW", "1.0"))
    for s in SLOTS:
        me.materials.append(look_material(s, P, glow))
    me.update()
    return ob


# ------------------------------------------------------------------ materials
def look_material(slot, P, glow=1.0):
    """Look-dev material for one slot: the pack's 1K sets for the black plastic, the cushion and the
    driver cloth, and an emitter in the ring's measured colour."""
    m = bpy.data.materials.new("hp_" + slot)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    m["hp_slot"] = slot
    if slot == "ring":
        col = _srgb_to_linear(ring_colour(P))
        b.inputs["Base Color"].default_value = (0.01, 0.02, 0.02, 1)
        b.inputs["Roughness"].default_value = 0.3
        b.inputs["Emission Color"].default_value = (*col, 1)
        b.inputs["Emission Strength"].default_value = RING_GLOW_STILL * glow
        return m
    pid, _ = SURFACE[slot]
    N, L = nt.nodes.new, nt.links.new
    uv = N("ShaderNodeTexCoord")

    def tex(kind, colour):
        n = N("ShaderNodeTexImage")
        p = os.path.join(PACK, pid, f"{pid}_{kind}_1k.jpg")
        if os.path.exists(p):
            n.image = bpy.data.images.load(p, check_existing=True)
            if not colour:
                n.image.colorspace_settings.name = "Non-Color"
        L(uv.outputs["UV"], n.inputs["Vector"])
        return n

    diff, arm, nor = tex("diff", True), tex("arm", False), tex("nor_gl", False)
    # the pack's blacks are charcoal; the sheet's headphones are a deeper black, so the colour is pulled down a little
    mul = N("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = {"plastic": (0.62, 0.62, 0.64), "cushion": (0.55, 0.55, 0.55), "grille": (0.5, 0.5, 0.5)}[slot]
    L(diff.outputs["Color"], mul.inputs[0])
    L(mul.outputs[0], b.inputs["Base Color"])
    sep = N("ShaderNodeSeparateColor")
    L(arm.outputs["Color"], sep.inputs[0])
    L(sep.outputs[1], b.inputs["Roughness"])
    if slot == "grille":
        b.inputs["Metallic"].default_value = 0.0
    nm = N("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = {"plastic": 0.5, "cushion": 0.9, "grille": 1.0}[slot]
    L(nor.outputs["Color"], nm.inputs["Color"])
    L(nm.outputs["Normal"], b.inputs["Normal"])
    return m


def ring_colour(P):
    """The ring's light, sRGB. The sheet shows a pale ice cyan (its core is washed out by its own glow);
    the hue is kept from the measurement and the colour is deepened so it still reads as cyan after the
    stage's view transform."""
    import colorsys
    r, g, b = P.get("led_srgb", (0.74, 0.98, 1.0))
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    return colorsys.hsv_to_rgb(h, min(1.0, s * float(os.environ.get("PROP_RING_SAT", "2.4"))), 1.0)


def game_material(slot, P):
    m = bpy.data.materials.new("headphone_" + slot)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    if slot == "ring":
        col = _srgb_to_linear(ring_colour(P))
        b.inputs["Base Color"].default_value = (0.01, 0.02, 0.02, 1)
        b.inputs["Roughness"].default_value = 0.3
        b.inputs["Emission Color"].default_value = (*col, 1)
        b.inputs["Emission Strength"].default_value = RING_GLOW_GAME
    else:
        col, rough = GAME[slot]
        b.inputs["Base Color"].default_value = (*col, 1)
        b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    return m


# ------------------------------------------------------------------ skinning
def _world_points(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    co = np.empty(len(ev.data.vertices) * 3, np.float64)
    ev.data.vertices.foreach_get("co", co)
    co = np.c_[co.reshape(-1, 3), np.ones(len(co) // 3)]
    return (np.array(ev.matrix_world) @ co.T).T[:, :3]


def _bone_matrices(rig, names):
    """Per bone: the matrix that carries a rest position to its posed position, in armature space."""
    return {n: np.array(rig.pose.bones[n].matrix @ rig.data.bones[n].matrix_local.inverted()) for n in names if n in rig.pose.bones}


def choose_weights(ob, rig, body):
    """One set of bone weights for the whole prop. Candidates are the average skin weights of the body
    where the prop touches it, and the single bones the collar hangs from. Each is tried against every
    clip: the body's contact points are skinned with their own weights and with the candidate, and the
    candidate that drifts least from the cloth it rests on wins."""
    from mathutils.kdtree import KDTree
    bw = _world_points(body)
    pw = np.array([v.co[:] for v in ob.data.vertices])            # the prop is still in world space
    kd = KDTree(len(bw))
    for i, p in enumerate(bw):
        kd.insert(p, i)
    kd.balance()
    near = set()
    for p in pw[::3]:
        for _, i, _ in kd.find_range(p, 0.012):
            near.add(i)
    near = sorted(near)
    names = [g.name for g in body.vertex_groups]
    if not near:
        return {"Bip01 Spine2": 1.0}
    Wc = np.zeros((len(near), len(names)))
    for r, i in enumerate(near):
        for g in body.data.vertices[i].groups:
            Wc[r, g.group] = g.weight
    Wc /= np.maximum(Wc.sum(axis=1, keepdims=True), 1e-9)
    avg = Wc.mean(axis=0)
    top = np.argsort(avg)[-4:]
    contact = {names[i]: float(avg[i]) for i in top if avg[i] > 0.02}
    tot = sum(contact.values())
    contact = {k: v / tot for k, v in contact.items()}
    cands = {"contact average": contact, "Bip01 Spine2": {"Bip01 Spine2": 1.0}, "Bip01 Neck": {"Bip01 Neck": 1.0},
             "Spine2 and Neck": {"Bip01 Spine2": 0.5, "Bip01 Neck": 0.5}}
    cands = {k: w for k, w in cands.items() if all(n in names and n in rig.pose.bones for n in w)}
    rest = np.array([body.data.vertices[i].co[:] + (1.0,) for i in near])
    # try every clip
    ad = rig.animation_data_create()
    keep_action = ad.action
    keep_frame = bpy.context.scene.frame_current
    keep_pose = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
    drift = {k: [] for k in cands}
    for act in bpy.data.actions:
        if act.name not in ("idle", "walk", "jog", "reach"):
            continue
        ad.action = act
        if hasattr(ad, "action_slot") and getattr(act, "slots", None):
            ad.action_slot = act.slots[0]
        f0, f1 = act.frame_range
        for f in np.linspace(f0, f1, 9):
            bpy.context.scene.frame_set(int(round(f)))
            bpy.context.view_layer.update()
            Mb = _bone_matrices(rig, names)
            stack = np.stack([Mb.get(n, np.eye(4)) for n in names])              # bones x 4 x 4
            body_pos = np.einsum("vb,bij,vj->vi", Wc, stack, rest)[:, :3]
            for k, w in cands.items():
                M = sum(Mb[n] * v for n, v in w.items())
                drift[k].append(np.linalg.norm((M @ rest.T).T[:, :3] - body_pos, axis=1))
    ad.action = keep_action
    for pb in rig.pose.bones:
        pb.matrix_basis = keep_pose[pb.name]
    bpy.context.scene.frame_set(keep_frame)
    bpy.context.view_layer.update()
    scale = rig.matrix_world.to_scale().x
    best, best_v = "contact average", None
    for k in cands:
        if not drift[k]:
            continue
        d = np.concatenate(drift[k]) * scale
        print("PROPS weights", k.ljust(16), {n: round(v, 2) for n, v in cands[k].items()}, "drift from the cloth over all clips: mean", round(float(d.mean()) * 1000, 2), "mm, worst", round(float(d.max()) * 1000, 2), "mm")
        if best_v is None or d.mean() < best_v - 1e-5:
            best, best_v = k, float(d.mean())
    print("PROPS weights chosen:", best, "from", len(near), "contact points")
    return cands[best]


def bind(ob, rig, weights):
    """Skin the prop to the rig with one weight set for every vertex, and move its vertices from the
    sheet's pose back to the rig's rest pose (the same inverse skinning build.py does for the body)."""
    Mb = _bone_matrices(rig, list(weights))
    M = sum(Mb[n] * w for n, w in weights.items())
    me = ob.data
    co = np.array([v.co[:] + (1.0,) for v in me.vertices])
    to_rest = np.linalg.inv(M) @ np.array(rig.matrix_world.inverted()) @ np.array(ob.matrix_world)
    rest = (to_rest @ co.T).T
    me.vertices.foreach_set("co", rest[:, :3].reshape(-1))
    me.update()
    ob.parent = rig
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = Matrix.Identity(4)
    idx = list(range(len(me.vertices)))
    for n, w in weights.items():
        ob.vertex_groups.new(name=n).add(idx, w, "REPLACE")
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    bpy.context.view_layer.update()
    back = _world_points(ob)
    err = float(np.abs(back - (np.array(Matrix.Identity(4)) @ co.T).T[:, :3]).max())
    print("PROPS bind: max error back in the sheet pose", round(err, 6), "m")


# ------------------------------------------------------------------ for the other scripts
def find(rig):
    """Prop objects that hang on this rig."""
    return [o for o in bpy.data.objects if o.type == "MESH" and o.get(TAG) and o.parent == rig]


def export_ready(rig, out_id):
    """For export.py: rename the props after the game id and swap their look-dev materials for plain game
    ones (no textures; the ring keeps its emission). Returns the prop objects so they can be selected."""
    obs = find(rig)
    for ob in obs:
        kind = ob[TAG]
        ob.name = ob.data.name = f"{out_id}_{kind}"
        me = ob.data
        slots = [m.get("hp_slot") if m else None for m in me.materials]
        P = {}
        ring = next((m for m in me.materials if m and m.get("hp_slot") == "ring"), None)
        made = {}
        # the driver cloth becomes plain plastic in the game
        target = [("plastic" if s == "grille" else s) for s in slots]
        order = [s for s in ("plastic", "cushion", "ring") if s in target]
        remap = [order.index(t) for t in target]
        idx = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get("material_index", idx)
        idx = np.array(remap, np.int32)[idx]
        for s in order:
            gm = game_material(s, P)
            if s == "ring" and ring is not None:
                b0 = ring.node_tree.nodes["Principled BSDF"]
                gm.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = b0.inputs["Emission Color"].default_value[:]
            made[s] = gm
        me.materials.clear()
        for s in order:
            me.materials.append(made[s])
        me.polygons.foreach_set("material_index", idx)
        me.update()
        print("PROPS export", ob.name, len(me.polygons), "triangles, materials", order)
    return obs
