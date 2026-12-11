"""Tanu, step 1: carry the Fab base woman onto the game skeleton.

Source: assets-src/fab/noedge-female/src/blender file.blend ("Free Rigged Female 3D Character Game Animation
Ready" by NoEdge on Fab, Personal licence). It is a Character Creator body on a Rigify rig. The game plays the
stand-in's Rocketbox clips (idle, walk, jog, reach), so this script:
  1. takes the body, eyes, eye occlusion, tear line, teeth and tongue as they stand, scaled to HEIGHT,
  2. renames their Rigify deform weights to the Rocketbox bones (face bones all go to the head),
  3. poses the stand-in skeleton onto the body's joints and skins the body to it,
  4. returns the body to the skeleton's rest pose (so the clips keep their meaning), then moves each joint of
     the rest skeleton to where the body's own joint now is, keeping every bone's orientation, so the clips
     play with her proportions,
  5. saves <build>/tanu_base.blend: armature "tanu_rig" with the clips, meshes parented to it.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/fab_base.py -- <build folder>
Env:  HEIGHT (metres, default 1.70)
"""
import bpy, sys, os, re, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
SRC = os.path.join(ROOT, "assets-src", "fab", "noedge-female", "src", "blender file.blend")
BUILD = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
HEIGHT = float(os.environ.get("HEIGHT", "1.70"))
KEEP = ["Body", "Eye", "EyeOcclusion", "TearLine", "Teeth", "Tongue"]

bpy.ops.wm.open_mainfile(filepath=SRC)
scene = bpy.context.scene
src_rig = bpy.data.objects["blender file_Rigify"]


def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


# ---------------------------------------------------------------- 0. Sky's features, from the model's own face controls
# Read off Sky's sheet: level, slightly lowered brows; narrow, intent eyes; fuller lips set firm; sharper cheeks and
# a defined chin. These are the Fab body's own Character Creator face shapes, mixed in before anything else.
SKY_FACE = {          # small on purpose: the face's shape comes from fab_faceshape; these only set her look
    "Brow_Drop_L": 0.35, "Brow_Drop_R": 0.35, "Brow_Compress_L": 0.15, "Brow_Compress_R": 0.15,
    "Eye_Squint_L": 0.3, "Eye_Squint_R": 0.3, "Eyelash_Upper_Down_L": 0.2, "Eyelash_Upper_Down_R": 0.2,
    "Mouth_Roll_Out_Upper_L": 0.35, "Mouth_Roll_Out_Upper_R": 0.35, "Mouth_Roll_Out_Lower_L": 0.4, "Mouth_Roll_Out_Lower_R": 0.4,
    "Mouth_Press_L": 0.1, "Mouth_Press_R": 0.1, "Mouth_Frown_L": 0.12, "Mouth_Frown_R": 0.12,
}
if os.environ.get("NOSKYFACE"):
    SKY_FACE = {}
for name in KEEP:
    o = bpy.data.objects[name]
    keys = o.data.shape_keys.key_blocks if o.data.shape_keys else {}
    if o.data.shape_keys and o.data.shape_keys.animation_data:
        o.data.shape_keys.animation_data_clear()      # the Rigify face rig drives these; we set them directly
    for k, v in SKY_FACE.items():
        if k in keys:
            keys[k].value = v
print("BASE face shapes set:", len(SKY_FACE))

# ---------------------------------------------------------------- 1. the body as it stands, in world space
dg = bpy.context.evaluated_depsgraph_get()
parts = []
for name in KEEP:
    o = bpy.data.objects[name]
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    me.transform(o.matrix_world)
    n = bpy.data.objects.new("tanu_" + name.lower(), me)
    scene.collection.objects.link(n)
    for g in o.vertex_groups:          # new_from_object keeps the weights but not the group names
        n.vertex_groups.new(name=g.name)
    parts.append(n)
joints = {b.name: (src_rig.matrix_world @ b.head_local).copy() for b in src_rig.data.bones if b.name.startswith("DEF-")}
tails = {b.name: (src_rig.matrix_world @ b.tail_local).copy() for b in src_rig.data.bones if b.name.startswith("DEF-")}
zmin = min((v.co.z for p in parts for v in p.data.vertices))
zmax = max((v.co.z for v in bpy.data.objects["tanu_body"].data.vertices))
k = HEIGHT / (zmax - zmin)
S = Matrix.Translation((0, 0, 0)) @ Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -zmin))
for p in parts:
    p.data.transform(S)
for d in (joints, tails):
    for n in d:
        d[n] = S @ d[n]
print("BASE scaled by", round(k, 4), "to", HEIGHT, "m")

# a real face shape, point for point through the shared head UV layout (see fab_faceshape.py)
sys.path.insert(0, HERE)
import fab_faceshape
fab_faceshape.apply(parts, float(os.environ.get("FACESHAPE", "0.85")))

# remove everything else from the file
for o in list(bpy.data.objects):
    if o not in parts:
        bpy.data.objects.remove(o, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
for p in parts:
    if p.name not in scene.collection.objects:
        scene.collection.objects.link(p)

# ---------------------------------------------------------------- 2. Rigify deform bones -> Rocketbox bones
FACE = re.compile(r"(DEF-(brow|cheek|chin|ear|forehead|jaw|lid|lip|nose|temple|tongue|teeth|eye|nose)|CC_|MCH-|ORG-)")
FING = {"thumb": 0, "f_index": 1, "f_middle": 2, "f_ring": 3, "f_pinky": 4}


def target(name):
    if FACE.match(name):
        return "Bip01 Head"
    m = re.match(r"DEF-([a-z_]+?)(?:\.(\d+))?(?:\.(L|R))?(?:\.(\d+))?$", name)
    if not m:
        return None
    part, idx, side, sub = m.group(1), m.group(2), m.group(3), m.group(4)
    S_ = f"Bip01 {side} " if side else ""
    if part == "spine":
        return {None: "Bip01 Pelvis", "001": "Bip01 Spine", "002": "Bip01 Spine1", "003": "Bip01 Spine2",
                "004": "Bip01 Neck", "005": "Bip01 Neck", "006": "Bip01 Head"}[idx]
    if part == "pelvis":
        return "Bip01 Pelvis"
    if part in ("breast", "breast_twist"):
        return "Bip01 Spine2"
    if part == "shoulder":
        return S_ + "Clavicle"
    if part == "upper_arm" or part == "elbow_share":
        return S_ + "UpperArm" if part == "upper_arm" else S_ + "Forearm"
    if part == "forearm":
        return S_ + "Forearm"
    if part in ("hand", "palm"):
        return S_ + "Hand"
    if part in FING:
        j = int(idx) - 1 if idx else 0
        return S_ + ("Finger%d" % FING[part] if j == 0 else "Finger%d%d" % (FING[part], j))
    if part in ("thigh",):
        return S_ + "Thigh"
    if part in ("knee_share", "shin"):
        return S_ + "Calf"
    if part == "foot":
        return S_ + "Foot"
    if part.startswith("toe"):
        return S_ + "Toe0"
    return None


unmapped = set()
for p in parts:
    names = [g.name for g in p.vertex_groups]
    acc = {}
    for v in p.data.vertices:
        for g in v.groups:
            if g.weight < 1e-4:
                continue
            t = target(names[g.group])
            if t is None:
                unmapped.add(names[g.group])
                continue
            acc.setdefault(t, {})
            acc[t][v.index] = acc[t].get(v.index, 0.0) + g.weight
    p.vertex_groups.clear()
    for t, d in acc.items():
        g = p.vertex_groups.new(name=t)
        for i, w in d.items():
            g.add([i], min(w, 1.0), "REPLACE")
    activate(p)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
print("BASE unmapped groups:", sorted(unmapped))

# ---------------------------------------------------------------- 3. the stand-in skeleton, posed onto her joints
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "characters", "temp.glb"))
for o in set(bpy.data.objects) - before:
    if o.type == "MESH":
        bpy.data.objects.remove(o, do_unlink=True)
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
rig.name = "tanu_rig"
if rig.animation_data:
    rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
# the stand-in's neck sits at 1.545 m; scale the whole skeleton by her neck height first
s = joints["DEF-spine.004"].z / 1.521
rig.scale = rig.scale * s
rig.location = Vector((0, 0, rig.location.z * s))
bpy.context.view_layer.update()


def wpos(n):
    return rig.matrix_world @ rig.pose.bones[n].head


def aim(name, child, d):
    pb = rig.pose.bones[name]
    h, c = wpos(name), wpos(child)
    q = (c - h).rotation_difference(d)
    Wm = rig.matrix_world @ pb.matrix
    pb.matrix = rig.matrix_world.inverted() @ (Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ Wm)
    bpy.context.view_layer.update()


J = joints
# her joint for each Rocketbox joint
JOINT = {"Bip01 Pelvis": J["DEF-spine"], "Bip01 Spine": J["DEF-spine.001"], "Bip01 Spine1": J["DEF-spine.002"],
         "Bip01 Spine2": J["DEF-spine.003"], "Bip01 Neck": J["DEF-spine.004"], "Bip01 Head": J["DEF-spine.006"]}
for sd in "LR":
    JOINT.update({f"Bip01 {sd} Clavicle": J[f"DEF-shoulder.{sd}"], f"Bip01 {sd} UpperArm": J[f"DEF-upper_arm.{sd}"],
                  f"Bip01 {sd} Forearm": J[f"DEF-forearm.{sd}"], f"Bip01 {sd} Hand": J[f"DEF-hand.{sd}"],
                  f"Bip01 {sd} Thigh": J[f"DEF-thigh.{sd}"], f"Bip01 {sd} Calf": J[f"DEF-shin.{sd}"],
                  f"Bip01 {sd} Foot": J[f"DEF-foot.{sd}"], f"Bip01 {sd} Toe0": J[f"DEF-toe.{sd}"]})
    for fn, fi in FING.items():
        for j in range(3):
            JOINT[f"Bip01 {sd} Finger{fi}" + ("" if j == 0 else str(j))] = J[f"DEF-{fn}.0{j + 1}.{sd}"]
CHAIN = [("Bip01 Spine", "Bip01 Spine1"), ("Bip01 Spine1", "Bip01 Spine2"), ("Bip01 Spine2", "Bip01 Neck"), ("Bip01 Neck", "Bip01 Head")]
for sd in "LR":
    CHAIN += [(f"Bip01 {sd} Clavicle", f"Bip01 {sd} UpperArm"), (f"Bip01 {sd} UpperArm", f"Bip01 {sd} Forearm"),
              (f"Bip01 {sd} Forearm", f"Bip01 {sd} Hand"), (f"Bip01 {sd} Hand", f"Bip01 {sd} Finger2"),
              (f"Bip01 {sd} Thigh", f"Bip01 {sd} Calf"), (f"Bip01 {sd} Calf", f"Bip01 {sd} Foot"), (f"Bip01 {sd} Foot", f"Bip01 {sd} Toe0")]
    for fi in range(5):
        CHAIN += [(f"Bip01 {sd} Finger{fi}", f"Bip01 {sd} Finger{fi}1"), (f"Bip01 {sd} Finger{fi}1", f"Bip01 {sd} Finger{fi}2")]
for a, b in CHAIN:
    if a in JOINT and b in JOINT:
        aim(a, b, JOINT[b] - JOINT[a])
err = max((wpos(n) - JOINT[n]).length for n in ("Bip01 L Hand", "Bip01 R Foot", "Bip01 Head"))
print("BASE skeleton posed onto her joints, largest joint gap", round(err, 3), "m (closed in step 4)")

# ---------------------------------------------------------------- 4. skin, return to rest, move the rest joints
for p in parts:
    p.parent = rig
    p.matrix_parent_inverse = rig.matrix_world.inverted()
    m = p.modifiers.new("Armature", "ARMATURE")
    m.object = rig
bpy.context.view_layer.update()
inv_rig = np.array(rig.matrix_world.inverted())
Mb = {pb.name: np.array(pb.matrix @ rig.data.bones[pb.name].matrix_local.inverted()) for pb in rig.pose.bones}
for p in parts:
    me = p.data
    names = [g.name for g in p.vertex_groups]
    W = np.array(p.matrix_world)
    rest = []
    for v in me.vertices:
        M = np.zeros((4, 4))
        tot = 0.0
        for g in v.groups:
            if names[g.group] in Mb and g.weight > 0:
                M += Mb[names[g.group]] * g.weight
                tot += g.weight
        if tot < 1e-6:
            M, tot = Mb["Bip01 Head"], 1.0
        co = inv_rig @ W @ np.array(tuple(v.co) + (1.0,))
        rest.append((np.linalg.inv(M / tot) @ co))
    # back from the rig's space to the mesh's own space
    Pm = np.linalg.inv(np.array(p.matrix_world)) @ np.array(rig.matrix_world)
    me.vertices.foreach_set("co", np.array([(Pm @ r)[:3] for r in rest]).reshape(-1))
    me.update()
# her joints in the rest frame: each joint rides with its own bone
rest_joint = {}
for n, wj in JOINT.items():
    co = inv_rig @ np.array(tuple(wj) + (1.0,))
    rest_joint[n] = Vector((np.linalg.inv(Mb[n]) @ co)[:3])
for pb in rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
activate(rig)
bpy.ops.object.mode_set(mode="EDIT")
eb = rig.data.edit_bones
for e in eb:
    e.use_connect = False
moved = 0
for n, rj in rest_joint.items():
    if n in eb:
        e = eb[n]
        d = rj - e.head
        e.head += d
        e.tail += d
        moved += 1
bpy.ops.object.mode_set(mode="OBJECT")
print("BASE moved", moved, "rest joints onto her proportions")

# feet on the floor, centred
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
pts = [o.evaluated_get(dg).matrix_world @ v.co for o in parts for v in o.evaluated_get(dg).data.vertices]
rig.location.z -= min(p.z for p in pts)
rig.location.x -= sum(p.x for p in pts) / len(pts)
rig.location.y -= sum(p.y for p in pts) / len(pts)
rig.animation_data_create()
os.makedirs(BUILD, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu_base.blend"))
print("BASE saved", os.path.join(BUILD, "tanu_base.blend"), "tris", sum(len(p.data.polygons) for p in parts))
