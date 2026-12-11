"""Fit real garment models onto a skinned character and skin them to its skeleton.

Garments (all free on Sketchfab, CC BY, credited in CREDITS.md), in assets-src/sketchfab/garments/:
  trench_3d.glb ("Trench 3D" by Ellebecool), women_turtleneck.glb ("Women Turtleneck" by Juan Ledezma),
  white_ankle_boots.glb ("White Ankle Boots" by hiirusama).

How a garment is fitted (body and skeleton in the skeleton's rest pose):
  1. load and stand it up (Y-up files come in lying down or upside down: the longest axis becomes height, and
     the end with the sleeves goes to the top), then scale and place it from body landmarks,
  2. pose the skeleton's arms along the garment's sleeves, so body and garment share a pose,
  3. copy skin weights from the nearest point of the posed body onto the garment,
  4. return the garment to the skeleton's rest pose through those weights (the same inverse skinning the body
     went through), then push any point that sits inside the body back out by a little air,
  5. parent it to the skeleton with an Armature modifier, like the body.

Library use:  objs = fab_garments.wear(body, rig, kind)  kind in {"trench", "turtleneck", "boots"}
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
GAR = os.path.join(ROOT, "assets-src", "sketchfab", "garments")
FILES = {"trench": "trench_3d.glb", "turtleneck": "women_turtleneck.glb", "boots": "white_ankle_boots.glb"}


def _import(kind):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GAR, FILES[kind]))
    new = set(bpy.data.objects) - before
    meshes = [o for o in new if o.type == "MESH"]
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in meshes:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
        me.transform(o.matrix_world)
        n = bpy.data.objects.new(f"tanu_{kind}_{len(out)}", me)
        bpy.context.scene.collection.objects.link(n)
        out.append(n)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in out:
        o.select_set(True)
    bpy.context.view_layer.objects.active = out[0]
    if len(out) > 1:
        bpy.ops.object.join()
    g = out[0]
    g.name = f"tanu_{kind}"
    return g


def _pts(o):
    return np.array([v.co[:] for v in o.data.vertices])


def _body_world(body):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    mw = ev.matrix_world
    return np.array([(mw @ v.co)[:] for v in ev.data.vertices])


def stand_up(g, kind):
    """Longest axis to Z. For tops and coats the sleeve end (wider at mid-height of the extremes) goes up;
    for boots the sole (largest footprint) goes down and the toe forward (-Y)."""
    P = _pts(g)
    ext = P.max(0) - P.min(0)
    up = int(np.argmax(ext)) if kind != "boots" else int(np.argmax(ext))
    R = Matrix.Identity(4)
    if up == 1:
        R = Matrix.Rotation(math.radians(90), 4, "X")
    elif up == 0:
        R = Matrix.Rotation(math.radians(-90), 4, "Y")
    g.data.transform(R)
    P = _pts(g)
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    if kind in ("trench", "turtleneck"):
        # the shoulder end is the wide one: compare the width of the top and bottom fifths
        top = P[P[:, 2] > z1 - 0.2 * (z1 - z0)]
        bot = P[P[:, 2] < z0 + 0.2 * (z1 - z0)]
        if np.ptp(bot[:, 0]) > np.ptp(top[:, 0]) * 1.15 and kind == "trench":
            g.data.transform(Matrix.Rotation(math.pi, 4, "Y"))
    elif kind == "boots":
        bot = P[P[:, 2] < z0 + 0.1 * (z1 - z0)]
        top = P[P[:, 2] > z1 - 0.1 * (z1 - z0)]
        if len(top) > len(bot) * 1.5:
            g.data.transform(Matrix.Rotation(math.pi, 4, "Y"))
    return g


def landmarks(body, rig):
    B = _body_world(body)
    P = lambda n: rig.matrix_world @ rig.pose.bones[n].head
    lm = {
        "neck": P("Bip01 Neck"), "head": P("Bip01 Head"), "pelvis": P("Bip01 Pelvis"),
        "sh_l": P("Bip01 L UpperArm"), "sh_r": P("Bip01 R UpperArm"),
        "knee_l": P("Bip01 L Calf"), "knee_r": P("Bip01 R Calf"),
        "ankle_l": P("Bip01 L Foot"), "ankle_r": P("Bip01 R Foot"),
        "toe_l": P("Bip01 L Toe0"), "toe_r": P("Bip01 R Toe0"),
    }
    z = B[:, 2]
    chest = B[np.abs(z - (lm["sh_l"].z - 0.12)) < 0.02]
    chest = chest[np.abs(chest[:, 0] - lm["pelvis"].x) < 0.2]
    lm["chest_w"] = float(np.ptp(chest[:, 0])) if len(chest) else 0.32
    lm["chest_d"] = float(np.ptp(chest[:, 1])) if len(chest) else 0.22
    lm["chest_y"] = float(np.median(chest[:, 1])) if len(chest) else lm["pelvis"].y
    return lm


def place(g, kind, lm):
    P = _pts(g)
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    c = (P.min(0) + P.max(0)) / 2
    if kind == "trench":
        # by length: collar a little up the neck, hem just over the knee (Sky's coat)
        target = (lm["neck"].z + 0.06) - (0.5 * (lm["knee_l"].z + lm["knee_r"].z) - 0.04)
        s = target / max(z1 - z0, 1e-6)
        M = Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-c[0], -c[1], -z1)))
        g.data.transform(M)
        face_front(g)
        P = _pts(g)
        c2 = (P.min(0) + P.max(0)) / 2
        g.data.transform(Matrix.Translation(Vector((lm["pelvis"].x - c2[0], lm["chest_y"] + 0.01 - c2[1], lm["neck"].z + 0.06))))
        return s
    elif kind == "turtleneck":
        band = P[(P[:, 2] < z1 - 0.3 * (z1 - z0)) & (P[:, 2] > z1 - 0.45 * (z1 - z0))]
        bc = np.median(band[:, 0])
        torso = band[np.abs(band[:, 0] - bc) < np.percentile(np.abs(band[:, 0] - bc), 60)]
        tw = max(np.ptp(torso[:, 0]), 1e-6)
        s = 1.0                               # made for a body of her size: only placed
        top_z = lm["head"].z + float(os.environ.get("TN_TOP", "0.02"))   # the roll of the neck sits under the jaw
        M = Matrix.Translation(Vector((lm["pelvis"].x, lm["chest_y"], top_z))) @ Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-bc, -c[1], -z1)))
    else:
        g.data.transform(Matrix.Identity(4))
        return 1.0
    g.data.transform(M)
    return s


def face_front(g):
    """Turn a coat about Z so its open front (the widest empty sector round the body below the chest) faces -Y."""
    P = _pts(g)
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    c = (P.min(0) + P.max(0)) / 2
    band = P[(P[:, 2] > z0 + 0.25 * (z1 - z0)) & (P[:, 2] < z0 + 0.55 * (z1 - z0))]
    ang = np.degrees(np.arctan2(band[:, 1] - c[1], band[:, 0] - c[0])) % 360
    hist, _ = np.histogram(ang, bins=72, range=(0, 360))
    empty = hist < max(1, 0.15 * np.median(hist))
    # longest run of empty bins (wrapping)
    best, run, start, best_start = 0, 0, 0, 0
    for i in range(144):
        if empty[i % 72]:
            if run == 0:
                start = i
            run += 1
            if run > best:
                best, best_start = run, start
        else:
            run = 0
    gap = ((best_start + best / 2) * 5.0) % 360
    rot = math.radians(-90 - gap)
    g.data.transform(Matrix.Translation(Vector(c)) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Translation(Vector(-c)))
    print(f"GARMENT front gap at {gap:.0f} deg ({best * 5} deg wide), turned {math.degrees(rot):.0f} deg")


def sleeve_dirs(g, lm):
    """Direction of each sleeve, from the shoulder to the far end of the garment on that side."""
    P = _pts(g)
    out = {}
    for side, key, sg in (("L", "sh_l", 1), ("R", "sh_r", -1)):
        sh = np.array(lm[key][:])
        far = P[(P[:, 0] - sh[0]) * sg > 0.05]
        if len(far) < 20:
            continue
        d = far - sh
        tip = far[np.argmax(np.linalg.norm(d[:, [0, 2]], axis=1))]
        out[side] = Vector(tip - sh).normalized()
    return out


def _aim(rig, name, child, d):
    pb = rig.pose.bones[name]
    h = rig.matrix_world @ pb.head
    c = rig.matrix_world @ rig.pose.bones[child].head
    q = (c - h).rotation_difference(d.normalized())
    W = rig.matrix_world @ pb.matrix
    pb.matrix = rig.matrix_world.inverted() @ (Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ W)
    bpy.context.view_layer.update()


def transfer_weights(g, body, max_bones=4):
    """Each garment point takes the weights of the nearest point of the (posed) body surface."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    mw = ev.matrix_world
    bco = np.array([(mw @ v.co)[:] for v in ev.data.vertices])
    names = [vg.name for vg in body.vertex_groups]
    W = np.zeros((len(body.data.vertices), len(names)), np.float32)
    for v in body.data.vertices:
        for gr in v.groups:
            W[v.index, gr.group] = gr.weight
    from mathutils.kdtree import KDTree
    kd = KDTree(len(bco))
    for i, p in enumerate(bco):
        kd.insert(p, i)
    kd.balance()
    for n in names:
        if n not in g.vertex_groups:
            g.vertex_groups.new(name=n)
    gmw = g.matrix_world
    for v in g.data.vertices:
        p = gmw @ v.co
        hits = kd.find_n(p, 6)
        w = np.zeros(len(names))
        tot = 0.0
        for (_, i, d) in hits:
            k = 1.0 / max(d, 1e-4) ** 2
            w += W[i] * k
            tot += k
        w /= max(tot, 1e-9)
        top = np.argsort(-w)[:max_bones]
        s = w[top].sum()
        for j in top:
            if w[j] > 1e-3:
                g.vertex_groups[names[j]].add([v.index], float(w[j] / s), "REPLACE")


def unpose_to_rest(g, rig):
    """Undo the current pose on the garment's points through its own weights (inverse skinning)."""
    names = [vg.name for vg in g.vertex_groups]
    Mb = {pb.name: np.array(pb.matrix @ rig.data.bones[pb.name].matrix_local.inverted()) for pb in rig.pose.bones}
    inv_rig = np.array(rig.matrix_world.inverted())
    gm = np.array(g.matrix_world)
    out = []
    for v in g.data.vertices:
        M = np.zeros((4, 4))
        tot = 0.0
        for gr in v.groups:
            n = names[gr.group]
            if n in Mb and gr.weight > 0:
                M += Mb[n] * gr.weight
                tot += gr.weight
        if tot < 1e-6:
            M, tot = np.eye(4), 1.0
        co = inv_rig @ gm @ np.array(tuple(v.co) + (1.0,))
        r = np.linalg.inv(M / tot) @ co
        out.append((np.linalg.inv(gm) @ np.array(rig.matrix_world) @ r)[:3])
    g.data.vertices.foreach_set("co", np.array(out).reshape(-1))
    g.data.update()


def push_out(g, body, gap=0.004):
    """Points of the garment that sit inside the body (rest pose) move out along the body's surface normal."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    mw = ev.matrix_world
    verts = [mw @ v.co for v in ev.data.vertices]
    tree = BVHTree.FromPolygons(verts, [p.vertices[:] for p in ev.data.polygons])
    gm = g.matrix_world
    gi = gm.inverted()
    moved = 0
    for v in g.data.vertices:
        p = gm @ v.co
        loc, n, _, d = tree.find_nearest(p)
        if loc is None:
            continue
        inside = (p - loc).dot(n) < gap
        if inside and d < 0.06:
            v.co = gi @ (loc + n * gap)
            moved += 1
    g.data.update()
    return moved


def fit_boots(body, rig, lm):
    """One boot model, scaled to the foot, placed on each foot (the second mirrored)."""
    g = _import("boots")             # already upright (Z up, toe along Y): no stand_up
    P = _pts(g)
    length = np.ptp(P[:, 1])
    foot_len = (lm["toe_l"] - lm["ankle_l"]).length + 0.11
    s = foot_len / max(length, 1e-6)
    g.data.transform(Matrix.Scale(s, 4))
    P = _pts(g)
    # toe forward (-Y): the toe end is the lower, longer end of the sole
    sole = P[P[:, 2] < P[:, 2].min() + 0.02]
    heel_y = sole[:, 1].max() if np.median(sole[:, 1]) < np.median(P[:, 1]) else sole[:, 1].min()
    if np.median(sole[:, 1]) > np.median(P[:, 1]):
        g.data.transform(Matrix.Rotation(math.pi, 4, "Z"))
        P = _pts(g)
    boots = []
    for side, a, t in (("L", lm["ankle_l"], lm["toe_l"]), ("R", lm["ankle_r"], lm["toe_r"])):
        b = g.copy()
        b.data = g.data.copy()
        bpy.context.scene.collection.objects.link(b)
        b.name = f"tanu_boot_{side}"
        P = _pts(b)
        cx, cy = (P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2
        heading = math.atan2(t.x - a.x, -(t.y - a.y))
        M = Matrix.Translation(Vector((a.x + (t.x - a.x) * 0.35, a.y + (t.y - a.y) * 0.35, -P[:, 2].min()))) @ Matrix.Rotation(-heading, 4, "Z") @ Matrix.Translation(Vector((-cx, -cy, 0)))
        if side == "R":
            M = M @ Matrix.Scale(-1, 4, Vector((1, 0, 0)))
        b.data.transform(M)
        if side == "R":
            b.data.flip_normals()
        boots.append(b)
    bpy.data.objects.remove(g, do_unlink=True)
    return boots


def wear(body, rig, kind, log=print):
    lm = landmarks(body, rig)
    if kind == "boots":
        objs = fit_boots(body, rig, lm)
        for b in objs:
            transfer_weights(b, body)
            push_out(b, body, 0.003)
        _bind(objs, body, rig)
        log(f"GARMENT boots placed on both feet ({sum(len(b.data.polygons) for b in objs)} faces)")
        return objs
    g = _import(kind)
    if kind == "trench":                 # the turtleneck file is already upright (its sleeves make it widest in X)
        stand_up(g, kind)
    s = place(g, kind, lm)
    # share a pose: arms along the sleeves
    dirs = sleeve_dirs(g, lm)
    for side, d in dirs.items():
        _aim(rig, f"Bip01 {side} UpperArm", f"Bip01 {side} Forearm", d)
        _aim(rig, f"Bip01 {side} Forearm", f"Bip01 {side} Hand", d)
    transfer_weights(g, body)
    unpose_to_rest(g, rig)
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    moved = push_out(g, body, 0.004 if kind == "turtleneck" else 0.010)
    _bind([g], body, rig)
    log(f"GARMENT {kind}: scale {s:.4f}, sleeves {[(k, tuple(round(x, 2) for x in v)) for k, v in dirs.items()]}, "
        f"{len(g.data.polygons)} faces, {moved} points pushed out of the body")
    return [g]


def _bind(objs, body, rig):
    for o in objs:
        o.data.transform(body.matrix_world.inverted())
        o.parent = rig
        o.matrix_parent_inverse = body.matrix_parent_inverse.copy()
        o.matrix_basis = body.matrix_basis.copy()
        m = o.modifiers.new("Armature", "ARMATURE")
        m.object = rig
        for p in o.data.polygons:
            p.use_smooth = True
