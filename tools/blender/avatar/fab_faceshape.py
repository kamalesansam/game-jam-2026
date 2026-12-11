"""Give the Fab head a real face shape, point for point through the shared Character Creator UV layout.

The Fab body's head is a smooth, young base face. "Alina Ip, realistic Asian woman" (Jungle Jim, Sketchfab,
CC BY) is a Character Creator head made from a real person, in the same head UV layout. For every vertex of the
Fab head, the point of Alina's head at the same UV gives a target position; after both heads are lined up on
their eyes, the Fab head moves toward that shape by AMOUNT, fading out toward the neck and the back of the skull
so the head still joins the Fab body cleanly. Eyes, lashes and the rest of the body keep their own geometry.

Library use (from fab_base.py, with the meshes in world space):  fab_faceshape.apply(parts, amount)
"""
import bpy, os, math
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ALINA = os.path.join(ROOT, "assets-src", "sketchfab", "people", "alina_ip_realistic_asian_woman_animated.glb")


def _uv_tris(me, mat_name, flip_v=False):
    """Triangles of one material as (uv[3], xyz[3]) arrays."""
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    mi = [i for i, m in enumerate(me.materials) if m and m.name.startswith(mat_name)]
    T_uv, T_p = [], []
    for t in me.loop_triangles:
        if t.material_index not in mi:
            continue
        u = np.array([uv[l].uv[:] for l in t.loops])
        if flip_v:
            u[:, 1] = 1.0 - u[:, 1]
        T_uv.append(u)
        T_p.append(np.array([me.vertices[v].co[:] for v in t.vertices]))
    return np.array(T_uv), np.array(T_p)


def _alina_head():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ALINA)
    new = set(bpy.data.objects) - before
    rig = [o for o in new if o.type == "ARMATURE"]
    for r in rig:
        if r.animation_data:
            r.animation_data.action = None
        for pb in r.pose.bones:
            pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    head = None
    eyes = []
    for o in new:
        if o.type != "MESH":
            continue
        names = [m.name for m in o.data.materials if m]
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
        me.transform(o.matrix_world)
        if any(n.startswith("Std_Skin_Head") for n in names):
            head = me
        if any(n.startswith("Std_Eye_") or n.startswith("Std_Cornea") for n in names):
            eyes.append(np.array([v.co[:] for v in me.vertices]))
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    ep = np.concatenate(eyes) if eyes else None
    return head, ep


def _lookup(T_uv, T_p, q):
    """Position on the triangle mesh at UV point q (nearest triangle by barycentric containment)."""
    a, b, c = T_uv[:, 0], T_uv[:, 1], T_uv[:, 2]
    v0, v1, v2 = b - a, c - a, q[None, :] - a
    d00 = (v0 * v0).sum(1); d01 = (v0 * v1).sum(1); d11 = (v1 * v1).sum(1)
    d20 = (v2 * v0).sum(1); d21 = (v2 * v1).sum(1)
    den = d00 * d11 - d01 * d01
    den = np.where(np.abs(den) < 1e-14, 1e-14, den)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    u = 1 - v - w
    outside = np.maximum(0, -u) + np.maximum(0, -v) + np.maximum(0, -w)
    i = int(np.argmin(outside))
    if outside[i] > 0.02:
        return None
    return u[i] * T_p[i, 0] + v[i] * T_p[i, 1] + w[i] * T_p[i, 2]


def apply(parts, amount=0.85, log=print):
    body = [p for p in parts if p.name == "tanu_body"][0]
    eyes = [p for p in parts if p.name == "tanu_eye"][0]
    ahead, aeyes = _alina_head()
    if ahead is None or aeyes is None:
        log("FACESHAPE no donor head found")
        return
    # flip: the donor's glTF UVs are stored upside down against this body's (see fab_skin.donor)
    A_uv, A_p = _uv_tris(ahead, "Std_Skin_Head", flip_v=True)
    me = body.data
    uv = me.uv_layers.active.data
    hmi = [i for i, m in enumerate(me.materials) if m and m.name.startswith("Skin_Head")]
    vuv = {}
    for p in me.polygons:
        if p.material_index in hmi:
            for li, vi in zip(p.loop_indices, p.vertices):
                vuv[vi] = np.array(uv[li].uv[:])
    # line up the two heads on their eye centres and eye spacing
    fe = np.array([v.co[:] for v in eyes.data.vertices])
    fL, fR = fe[fe[:, 0] > fe[:, 0].mean()].mean(0), fe[fe[:, 0] <= fe[:, 0].mean()].mean(0)
    aL, aR = aeyes[aeyes[:, 0] > aeyes[:, 0].mean()].mean(0), aeyes[aeyes[:, 0] <= aeyes[:, 0].mean()].mean(0)
    s = np.linalg.norm(fL - fR) / max(np.linalg.norm(aL - aR), 1e-6)
    fc, ac = (fL + fR) / 2, (aL + aR) / 2
    co = np.array([v.co[:] for v in me.vertices])
    moved = 0
    new = co.copy()
    for vi, q in vuv.items():
        t = _lookup(A_uv, A_p, q)
        if t is None:
            continue
        target = fc + (t - ac) * s
        p = co[vi]
        # full effect on the face, fading on the back of the skull and down the neck
        front = np.clip((fc[1] + 0.06 - p[1]) / 0.06, 0, 1)
        neck = np.clip((p[2] - (fc[2] - 0.13)) / 0.05, 0, 1)
        w = amount * front * neck
        new[vi] = p + (target - p) * w
        moved += 1
    me.vertices.foreach_set("co", new.reshape(-1))
    me.update()
    log(f"FACESHAPE {moved} head vertices moved toward the donor face (scale {s:.3f}, amount {amount})")
