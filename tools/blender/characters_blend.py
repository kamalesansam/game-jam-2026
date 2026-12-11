"""Look-dev render for a character that ships as a .blend (Fab downloads).

Run:
  Blender --background --factory-startup <file.blend> --python tools/blender/characters_blend.py -- <rig> <out_dir> <name> <frame|thumbs> [action]

Keeps only the meshes parented to <rig>, poses it from [action] (default "Poses") at <frame>,
then renders the shared stage from charlook.py. "thumbs" renders quick front views of every frame.
"""
import bpy, sys, os
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from charlook import stage

argv = sys.argv[sys.argv.index("--") + 1:]
RIG, OUT, NAME, FRAME = argv[0], argv[1], argv[2], argv[3]
ACTION = argv[4] if len(argv) > 4 else "Poses"
SAMPLES = int(os.environ.get("SAMPLES", "160"))
scene = bpy.context.scene
rig = bpy.data.objects[RIG]

keep = {rig} | {o for o in bpy.data.objects if o.parent == rig}
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o, do_unlink=True)
rig.hide_render = True
meshes = [o for o in keep if o.type == "MESH" and not o.hide_render]

if ACTION in bpy.data.actions:
    rig.animation_data_create()
    rig.animation_data.action = bpy.data.actions[ACTION]


def frame_geo():
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in meshes:
        e = o.evaluated_get(dg)
        pts += [e.matrix_world @ Vector(c) for c in e.bound_box]
    return pts


def head_pos():
    pb = rig.pose.bones
    for n in ("head.x", "head", "CC_Base_Head", "Head"):
        if n in pb:
            return rig.matrix_world @ pb[n].head
    return None


if FRAME == "thumbs":
    act = rig.animation_data.action
    a, b = map(int, act.frame_range)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = 240, 400
    cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd)
    scene.collection.objects.link(cam); scene.camera = cam
    cd.lens = 50
    cam.location = (0, -5.2, 1.0)
    cam.rotation_euler = (1.5708, 0, 0)
    os.makedirs(OUT, exist_ok=True)
    for f in range(a, b + 1):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(OUT, f"{NAME}_t{f:03d}.png")
        bpy.ops.render.render(write_still=True)
    sys.exit(0)

scene.frame_set(int(FRAME))
P = rig.pose.bones
if "c_arm_fk.l" in P:  # Auto-Rig Pro: switch arms to FK and pose them relaxed
    from mathutils import Matrix
    import math
    for s_ in ("l", "r"):
        P[f"c_hand_ik.{s_}"]["ik_fk_switch"] = 1.0
    if rig.animation_data:
        rig.animation_data.action = None
    W = rig.matrix_world
    Winv3 = W.inverted().to_3x3()
    up = Vector((0, 0, 1)); fw = Vector((0, -1, 0)); lf = Vector((1, 0, 0))

    def upd():
        bpy.context.view_layer.update()

    def aim(name, child, d_world):
        upd()
        pb = P[name]
        d = (Winv3 @ d_world).normalized()
        cur = (P[child].head - pb.head).normalized() if child else (pb.tail - pb.head).normalized()
        q = cur.rotation_difference(d)
        M = pb.matrix.copy(); loc = M.translation.copy()
        N = q.to_matrix().to_4x4() @ M; N.translation = loc
        pb.matrix = N
        upd()

    def turn(name, deg, axis):
        upd()
        pb = P[name]
        ax = (Winv3 @ axis).normalized()
        M = pb.matrix.copy(); loc = M.translation.copy()
        N = Matrix.Rotation(math.radians(deg), 4, ax) @ M; N.translation = loc
        pb.matrix = N
        upd()

    arms = {"l": ((0.22, 0.03, 1), (0.10, 0.30, 1), (0.04, 0.2, 1)),
            "r": ((0.24, -0.01, 1), (0.08, 0.22, 1), (-0.02, 0.12, 1))}
    for s_, (ua, fa, ha) in arms.items():
        side = lf if s_ == "l" else -lf
        dv = lambda o, f_, d_: (side * o + fw * f_ - up * d_).normalized()
        aim(f"c_arm_fk.{s_}", f"c_forearm_fk.{s_}", dv(*ua))
        aim(f"c_forearm_fk.{s_}", f"c_hand_fk.{s_}", dv(*fa))
        aim(f"c_hand_fk.{s_}", None, dv(*ha))
    # weight shift and a look toward camera
    P["c_foot_ik.l"].location.y += 0.0
    turn("c_spine_03.x", 4, up)
    turn("c_head.x", 7, up)
    turn("c_head.x", 4, lf)
pts = frame_geo()
zmin = min(p.z for p in pts)
rig.location.z -= zmin
pts = frame_geo()
height = max(p.z for p in pts)
center = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts), 0))
fwd = Vector((0, -1, 0))   # Fab/CC rigs face -Y
left = Vector((1, 0, 0))   # the character's left is +X when facing -Y
face = head_pos() + Vector((0, -0.02, 0.07))
for o in meshes:
    for m in o.data.materials:
        if m and hasattr(m, "blend_method") and "hair" in m.name.lower():
            m.blend_method = "HASHED"
stage(scene, center, fwd, left, face, height, OUT, NAME, SAMPLES)
print("DONE", NAME)
