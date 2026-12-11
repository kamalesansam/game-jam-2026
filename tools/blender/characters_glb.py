"""Look-dev render for a rigged character that ships as GLB/FBX (Sketchfab downloads).

Run:
  Blender --background --factory-startup --python tools/blender/characters_glb.py -- <file> <out_dir> <name>

Finds upper arm, forearm and hand bones by name (Mixamo, Renderpeople, Unreal-style and similar rigs),
lowers the arms into a relaxed stance, turns the head a little toward camera, then renders the shared stage.
"""
import bpy, sys, os, re, math
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
from charlook import stage

argv = sys.argv[sys.argv.index("--") + 1:]
PATH, OUT, NAME = argv[0], argv[1], argv[2]
SAMPLES = int(os.environ.get("SAMPLES", "160"))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
if PATH.lower().endswith(".fbx"):
    bpy.ops.import_scene.fbx(filepath=PATH)
else:
    bpy.ops.import_scene.gltf(filepath=PATH)

arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
rig = max(arms, key=lambda a: len(a.data.bones))
meshes = [o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
for o in list(bpy.data.objects):
    if o.type == "MESH" and o not in meshes:
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:
    if o.type in ("LIGHT", "CAMERA"):
        bpy.data.objects.remove(o, do_unlink=True)
FRAME = os.environ.get("FRAME")  # use the file's own animation at this frame instead of hand posing
if FRAME is None:
    for a in arms:
        if a.animation_data:
            a.animation_data.action = None

# normalise to real metres when a file comes in centimetres or another unit
bpy.context.view_layer.update()
dg0 = bpy.context.evaluated_depsgraph_get()
zs = [(o.evaluated_get(dg0).matrix_world @ Vector(c)).z for o in meshes for c in o.evaluated_get(dg0).bound_box]
h0 = max(zs) - min(zs)
if not 1.3 < h0 < 2.2:
    k = 1.75 / h0
    for o in bpy.data.objects:
        if o.parent is None:
            o.scale = o.scale * k
            o.location = o.location * k
    bpy.context.view_layer.update()
    print("RESCALED", round(h0, 3), "->", 1.75)

bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
if FRAME is not None:
    scene.frame_set(int(FRAME))
for pb in ([] if FRAME is not None else rig.pose.bones):
    pb.location = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.rotation_euler = (0, 0, 0)
P = rig.pose.bones
names = [b.name for b in P]


def find(*pats, side=None):
    for pat in pats:
        for n in names:
            low = n.lower().replace("mixamorig:", "").replace("mixamorig_", "")
            if side == "l" and not re.search(r"(^left|_l(_|$)|\.l$|^l_| l |left)", low):
                continue
            if side == "r" and not re.search(r"(^right|_r(_|$)|\.r$|^r_| r |right)", low):
                continue
            if re.search(pat, low) and "twist" not in low and "end" not in low:
                return n
    return None


B = {}
for s in ("l", "r"):
    B["ua" + s] = find(r"upperarm|upper_arm|(^|[^e])arm(?!.*fore)", side=s)
    B["fa" + s] = find(r"lowerarm|forearm|lower_arm", side=s)
    B["ha" + s] = find(r"hand(?!.*(thumb|index|middle|ring|pinky))", side=s)
    B["mid" + s] = find(r"middle.?0?1|hand.?middle1|middle1", side=s)
B["head"] = find(r"^head|head(?!.*(end|top))")
B["spine"] = find(r"spine.?0?3|spine2|chest|spine.?0?2|spine1")
B["eyel"] = find(r"eye", side="l")
B["eyer"] = find(r"eye", side="r")
print("BONES", B)

W = rig.matrix_world
Winv3 = W.inverted().to_3x3()


def upd():
    bpy.context.view_layer.update()


def wpos(n):
    return W @ P[n].head


upd()
up = Vector((0, 0, 1))
hp = wpos(B["head"])
if B["eyel"] and B["eyer"]:
    eyes = (wpos(B["eyel"]) + wpos(B["eyer"])) / 2
    fwd = eyes - hp
else:
    fwd = Vector((0, -1, 0))
fwd.z = 0
fwd.normalize()
left = wpos(B["ual"]) - wpos(B["uar"])
left.z = 0
left.normalize()
if abs(fwd.dot(left)) > 0.5 or fwd.length < 0.5:  # eye bones unreliable: forward is left x up
    fwd = left.cross(up).normalized() * -1
if os.environ.get("FLIP"):  # rigs whose eye bones point backwards
    fwd = -fwd


def aim(name, child, d_world):
    upd()
    pb = P[name]
    d = (Winv3 @ d_world).normalized()
    cur = ((P[child].head if child else pb.tail) - pb.head).normalized()
    q = cur.rotation_difference(d)
    # rotate in the bone's own frame so scaled CC/glTF skeletons do not shear
    pb.rotation_mode = "QUATERNION"
    rest = pb.bone.matrix_local.to_quaternion()
    parent_now = (pb.parent.matrix.to_quaternion() @ pb.parent.bone.matrix_local.to_quaternion().inverted()) if pb.parent else rest.copy().identity() if False else None
    cur_arm = pb.matrix.to_quaternion()
    target_arm = q @ cur_arm
    if pb.parent:
        par = pb.parent.matrix.to_quaternion()
        par_rest = pb.parent.bone.matrix_local.to_quaternion()
        rest_rel = par_rest.inverted() @ rest
        pb.rotation_quaternion = rest_rel.inverted() @ par.inverted() @ target_arm
    else:
        pb.rotation_quaternion = rest.inverted() @ target_arm
    upd()


def turn(name, deg, axis):
    upd()
    pb = P[name]
    ax = (Winv3 @ axis).normalized()
    M = pb.matrix.copy(); loc = M.translation.copy()
    N = Matrix.Rotation(math.radians(deg), 4, ax) @ M; N.translation = loc
    pb.matrix = N
    upd()


pose = {"l": ((0.16, 0.03, 1), (0.07, 0.30, 1), (0.03, 0.2, 1)),
        "r": ((0.18, -0.01, 1), (0.06, 0.22, 1), (0.0, 0.12, 1))}
for s, (ua, fa, ha) in ({} if (os.environ.get("NOPOSE") or FRAME is not None) else pose).items():
    side = left if s == "l" else -left
    dv = lambda o, f, d: (side * o + fwd * f - up * d).normalized()
    if B["ua" + s] and B["fa" + s]:
        aim(B["ua" + s], B["fa" + s], dv(*ua))
        aim(B["fa" + s], B["ha" + s], dv(*fa))
        if B["ha" + s]:
            aim(B["ha" + s], B["mid" + s], dv(*ha))
if FRAME is None:
    if B["spine"]:
        turn(B["spine"], 4, up)
    turn(B["head"], 7, up)
    turn(B["head"], 4, left)
bpy.ops.object.mode_set(mode="OBJECT")
upd()

dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in meshes:
    e = o.evaluated_get(dg)
    pts += [e.matrix_world @ Vector(c) for c in e.bound_box]
zmin = min(p.z for p in pts)
for a in arms:
    if a.parent is None:
        a.location.z -= zmin
for o in bpy.data.objects:
    if o.parent is None and o.type not in ("ARMATURE",):
        o.location.z -= zmin
upd()
pts = []
dg = bpy.context.evaluated_depsgraph_get()
for o in meshes:
    e = o.evaluated_get(dg)
    pts += [e.matrix_world @ Vector(c) for c in e.bound_box]
height = max(p.z for p in pts)
center = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts), 0))
face = wpos(B["head"]) + up * 0.08 + fwd * 0.03
stage(scene, center, fwd, left, face, height, OUT, NAME, SAMPLES)
