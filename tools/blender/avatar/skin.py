"""Skin weights for skirt-like garments (Blender side). Used by build.py right after bone heat.

Bone heat gives each half of a skirt to the thigh under it: the cloth then moves like a pair of trousers, the two
halves shear apart down the middle when the legs scissor, and the hem follows the knees. A skirt hangs from the
hips. refine_skirt_weights() rewrites the weights of the skirt's cloth only:

  - the cloth hangs from the bone that carries the hip joints (Bip01 Spine on the stand-in skeleton),
  - each thigh takes a share that grows smoothly from nothing above the hip joint, and is split between left
    and right by a wide smooth ramp across the body, so there is no line where one leg lets go,
  - the share is only as large as it has to be for the leg not to come through: a roomy coat sways a little,
    an apron lying on the trousers follows the legs closely,
  - the calves, the feet and the arms get none of it, so the hem stays in one piece.

The hips and legs inside the skirt keep their bone heat weights.
"""
import math
import bpy
import numpy as np

T_MIN = 0.35                       # the least a thigh moves the cloth beside it: enough to sway
T_MAX = 0.95
SWING_FWD, SWING_BACK = 31.0, 24.0  # largest thigh swing in the walk and jog clips, degrees (measured on temp.glb)
SAFETY = 0.015                     # metres of air kept between a swung leg and the cloth


def _smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def skirt_coords(sk, co):
    """For points in the sheet pose (metres, body axes): depth under the skirt's outer surface, and where they sit on it."""
    z = np.asarray(sk["z"])[::-1]
    row = lambda key: np.interp(co[:, 2], z, np.asarray(key)[::-1])
    xl, xr, y0, y1 = row(sk["xl"]), row(sk["xr"]), row(sk["y0"]), row(sk["y1"])
    A, B, xc, yc = 0.5 * (xr - xl), 0.5 * (y1 - y0), 0.5 * (xr + xl), 0.5 * (y1 + y0)
    p = sk["p"]
    u, v = np.abs(co[:, 0] - xc) / A, np.abs(co[:, 1] - yc) / B
    r = (u ** p + v ** p) ** (1.0 / p)
    with np.errstate(divide="ignore", invalid="ignore"):
        g = r ** (1 - p) * np.sqrt((u ** (p - 1) / A) ** 2 + (v ** (p - 1) / B) ** 2)
        sd = np.where(g > 1e-6, (1.0 - r) / g, 1.0)
    out = {"sd": sd, "u": (co[:, 0] - xc) / A, "v": (co[:, 1] - yc) / B, "y0": y0, "y1": y1, "row": row}
    if sk.get("open"):
        out["in_opening"] = (co[:, 0] > row(sk["el"]) + 0.004) & (co[:, 0] < row(sk["er"]) - 0.004) & (co[:, 1] < yc)
    else:
        out["in_opening"] = np.zeros(len(co), bool)
    return out


def skirt_cloth(sk, co):
    """0..1 per point: 1 on the skirt's cloth, 0 on the body inside it and everywhere else."""
    c = skirt_coords(sk, co)
    th = sk["thickness"]
    t = (sk["z_waist"] - co[:, 2]) / (sk["z_waist"] - sk["z_hem"])
    s = (1.0 - _smooth((c["sd"] - 1.3 * th) / (0.9 * th))) * _smooth(t / 0.2)
    s[(co[:, 2] < sk["z_hem"] - 0.012) | (t < 0) | c["in_opening"]] = 0.0
    return s, c


def _near_arm(rig, co, radius):
    """True for points within radius of a forearm, hand or finger bone (rig in the sheet pose)."""
    hit = np.zeros(len(co), bool)
    for pb in rig.pose.bones:
        if not any(k in pb.name for k in ("Forearm", "Hand", "Finger")):
            continue
        h = np.array((rig.matrix_world @ pb.head)[:])
        t = np.array((rig.matrix_world @ pb.tail)[:])
        if "Hand" in pb.name and pb.children:
            t = np.array((rig.matrix_world @ pb.children[0].head)[:]) * 1.6 - h * 0.6
        d = t - h
        u = np.clip(((co - h) @ d) / max(float(d @ d), 1e-9), 0, 1)
        hit |= np.linalg.norm(co - (h + u[:, None] * d), axis=1) < radius
    return hit


def refine_skirt_weights(body, rig, sk, base="Bip01 Spine", thighs=("Bip01 L Thigh", "Bip01 R Thigh"), log=print):
    """Rewrite the skin weights of the skirt's cloth. Call with the body still in the sheet pose.

    body: the mesh, already weighted by bone heat. rig: the armature it is bound to in that pose (its thigh bones
    give the hip height). sk: meta["skirt"] from loft.py. Character's left is +X.
    """
    me = body.data
    mw = body.matrix_world
    co = np.array([(mw @ v.co)[:] for v in me.vertices])
    cloth, c = skirt_cloth(sk, co)
    # the hands hang beside the skirt in the sheet's pose: anything close to an arm bone is arm, not cloth
    near_arm = _near_arm(rig, co, 0.075)
    cloth[near_arm] = 0.0
    idx = np.where(cloth > 1e-3)[0]
    if not len(idx):
        log("SKIRT weights: no cloth found")
        return 0
    zj = (rig.matrix_world @ rig.pose.bones[thighs[0]].head).z
    z = co[:, 2]
    # how much of the thigh's swing the cloth in front of and behind the legs has to take, per height
    legs = sk["legs"]
    lf = 0.5 * (c["row"](legs["l"]["front"]) + c["row"](legs["r"]["front"]))
    lb = 0.5 * (c["row"](legs["l"]["back"]) + c["row"](legs["r"]["back"]))
    th = sk["thickness"]
    drop = np.maximum(zj - z, 0.03)
    need_f = 1.0 - ((lf - (c["y0"] + th)) - SAFETY) / (drop * math.sin(math.radians(SWING_FWD)))
    need_b = 1.0 - (((c["y1"] - th) - lb) - SAFETY) / (drop * math.sin(math.radians(SWING_BACK)))
    t_f = np.full(len(z), T_MIN) if sk.get("open") else np.clip(need_f, T_MIN, T_MAX)
    t_b = np.clip(need_b, T_MIN, T_MAX)
    frontness = _smooth(0.5 - 0.5 * c["v"])
    T = (t_b + (t_f - t_b) * frontness) * _smooth((zj + 0.05 - z) / 0.15)
    left = _smooth(0.5 + 0.5 * c["u"] / 0.6)

    names = [g.name for g in body.vertex_groups]
    for n in (base,) + tuple(thighs):
        if n not in names:
            body.vertex_groups.new(name=n)
            names.append(n)
    gi = {n: names.index(n) for n in names}
    W = np.zeros((len(me.vertices), len(names)), np.float32)
    for v in me.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    target = np.zeros_like(W)
    target[:, gi[base]] = 1.0 - T
    target[:, gi[thighs[0]]] = T * left
    target[:, gi[thighs[1]]] = T * (1.0 - left)
    # bone heat lets a nearby hand claim the side of the skirt: cloth never follows the arms
    arm_cols = [gi[n] for n in names if any(k in n for k in ("UpperArm", "Forearm", "Hand", "Finger"))]
    if arm_cols:
        sub = W[idx]
        sub[:, arm_cols] = 0.0
        tot = sub.sum(axis=1, keepdims=True)
        sub = np.where(tot > 1e-6, sub / np.maximum(tot, 1e-6), target[idx])
        W[idx] = sub
    W[idx] = W[idx] * (1.0 - cloth[idx, None]) + target[idx] * cloth[idx, None]
    # at most four bones a vertex, as the game needs
    sub = W[idx]
    order = np.argsort(-sub, axis=1)
    keep = np.zeros_like(sub, bool)
    np.put_along_axis(keep, order[:, :4], True, axis=1)
    sub = np.where(keep & (sub > 1e-4), sub, 0.0)
    sub /= sub.sum(axis=1, keepdims=True)
    groups = list(body.vertex_groups)
    for row, i in zip(sub, idx):
        i = int(i)
        for k, g in enumerate(groups):
            if row[k] > 0:
                g.add([i], float(row[k]), "REPLACE")
            else:
                g.remove([i])
    full = cloth > 0.99
    log(f"SKIRT weights: {len(idx)} cloth vertices ({int(full.sum())} fully), hip joint at {zj:.3f} m, thigh share at the hem "
        f"front {float(np.median(t_f[full & (z < sk['z_hem'] + 0.05)])) if full.any() else 0:.2f} back {float(np.median(t_b[full & (z < sk['z_hem'] + 0.05)])) if full.any() else 0:.2f}")
    return len(idx)


def fill_missing_weights(body, rig, log=print, k=3, power=4.0):
    """Weight every vertex that bone heat left empty, from its distance to the deforming bones.

    Bone heat gives up on bodies whose surfaces nest (legs inside a closed apron), leaving whole regions without
    weights. Here each empty vertex takes its k nearest deforming bone segments, weighted by 1/d^power. Limb
    bones on the other side of the body are skipped, so a leg never follows the opposite thigh.
    Call with the body and rig in the same (sheet) pose, before the skirt weights.
    """
    me = body.data
    mw = body.matrix_world
    empty = [v.index for v in me.vertices if not any(g.weight > 1e-4 for g in v.groups)]
    if not empty:
        return 0
    bones = [b for b in rig.data.bones if b.use_deform]
    segs = []
    for b in bones:
        pb = rig.pose.bones[b.name]
        h = np.array((rig.matrix_world @ pb.head)[:])
        t = np.array((rig.matrix_world @ pb.tail)[:])
        side = 1 if " L " in b.name else (-1 if " R " in b.name else 0)
        segs.append((b.name, h, t, side))
    co = np.array([(mw @ me.vertices[i].co)[:] for i in empty])
    D = np.full((len(empty), len(segs)), np.inf)
    for j, (n, h, t, side) in enumerate(segs):
        d = t - h
        L2 = max(float(d @ d), 1e-9)
        u = np.clip(((co - h) @ d) / L2, 0, 1)
        dist = np.linalg.norm(co - (h + u[:, None] * d), axis=1)
        if side:
            dist = np.where(co[:, 0] * side < -0.02, np.inf, dist)
        if any(k in n for k in ("UpperArm", "Forearm", "Hand", "Finger")):
            dist = np.where(dist > 0.11, np.inf, dist)      # cloth beside a hanging hand stays off the arm
        D[:, j] = dist
    order = np.argsort(D, axis=1)[:, :k]
    D = np.where(np.isinf(D), 1e3, D)
    names = [g.name for g in body.vertex_groups]
    for row, i in zip(range(len(empty)), empty):
        js = order[row]
        w = 1.0 / np.maximum(D[row, js], 0.004) ** power
        w /= w.sum()
        for j, wj in zip(js, w):
            n = segs[j][0]
            if n not in names:
                body.vertex_groups.new(name=n)
                names.append(n)
            body.vertex_groups[n].add([i], float(wj), "REPLACE")
    log(f"SKIN filled {len(empty)} vertices bone heat left empty, from bone distance")
    return len(empty)


def strip_far_arm_weights(body, rig, max_d=0.11, log=print):
    """Take arm weights off vertices that are not on the arm.

    Bone heat lets a hand that hangs beside a coat or apron claim the cloth next to it, so the cloth would swing
    with the hand. Any vertex farther than max_d from every bone of an arm loses that arm's weights; what is
    left is renormalised, and a vertex left with nothing is refilled by fill_missing_weights(). Call in the
    sheet pose, right after bone heat.
    """
    me = body.data
    mw = body.matrix_world
    co = np.array([(mw @ v.co)[:] for v in me.vertices])
    names = [g.name for g in body.vertex_groups]
    stripped = 0
    for side in ("L", "R"):
        chain = [pb for pb in rig.pose.bones if pb.name.startswith(f"Bip01 {side} ") and any(k in pb.name for k in ("UpperArm", "Forearm", "Hand", "Finger"))]
        dmin = np.full(len(co), np.inf)
        for pb in chain:
            h = np.array((rig.matrix_world @ pb.head)[:])
            t = np.array((rig.matrix_world @ pb.tail)[:])
            d = t - h
            u = np.clip(((co - h) @ d) / max(float(d @ d), 1e-9), 0, 1)
            dmin = np.minimum(dmin, np.linalg.norm(co - (h + u[:, None] * d), axis=1))
        far = np.where(dmin > max_d)[0]
        arm_groups = [body.vertex_groups[pb.name] for pb in chain if pb.name in names]
        for g in arm_groups:
            gi = g.index
            hits = [int(i) for i in far if any(x.group == gi for x in me.vertices[int(i)].groups)]
            if hits:
                g.remove(hits)
                stripped += len(hits)
    if stripped:
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        fill_missing_weights(body, rig, log=log)
    log(f"SKIN removed {stripped} arm weights from vertices off the arm")
    return stripped
