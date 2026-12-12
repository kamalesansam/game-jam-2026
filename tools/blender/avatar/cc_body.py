"""Tanu (third model): carry the Fab "Modern Female: Cat Girl" (BOXTANK2025, free Personal licence) onto the
game skeleton.

Source: assets-src/fab/catgirl/src/girl18/girl18.Fbx, a Character Creator character with its own 2K skin, eye
and hair textures, a side-parted wavy hair, a leather suit and knee boots. Its own face is kept as it is (Sam:
"keep its own high-res face"). This script, like fab_base.py for the earlier model:
  1. takes the body, eyes, eye occlusion, tear line, suit, boots and hair as they stand, scaled to HEIGHT
     (the choker and the earbuds are left out: Sky wears neither),
  2. renames its Character Creator deform weights to the Rocketbox bones (face bones all go to the head),
  3. poses the stand-in skeleton onto its joints, skins every part to it, returns them to the skeleton's rest
     pose, and moves each rest joint to her own joint, keeping each bone's orientation (so the clips keep
     their meaning and play with her proportions),
  4. saves <build>/tanu3_base.blend: armature "tanu_rig" with the clips, meshes parented to it.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/cc_body.py -- <build folder>
Env:  HEIGHT (metres, default 1.70)
"""
import bpy, sys, os, re, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
SRC = os.path.join(ROOT, "assets-src", "fab", "catgirl", "src", "girl18", "girl18.Fbx")
BUILD = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
HEIGHT = float(os.environ.get("HEIGHT", "1.70"))
KEEP = ["CC_Base_Body", "CC_Base_Eye", "CC_Base_EyeOcclusion", "CC_Base_TearLine", "Cat_Suit", "Female_knee_boots", "Side_part_wavy"]
NAMES = {"CC_Base_Body": "tanu_body", "CC_Base_Eye": "tanu_eye", "CC_Base_EyeOcclusion": "tanu_eyeocclusion", "CC_Base_TearLine": "tanu_tearline",
         "Cat_Suit": "tanu_suit", "Female_knee_boots": "tanu_kneeboots", "Side_part_wavy": "tanu_hair"}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)
scene = bpy.context.scene
src_rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
if src_rig.animation_data:
    src_rig.animation_data.action = None
for pb in src_rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
# In this FBX the bones' rest positions are stored Z-up while the skinned meshes sit Y-up in the armature's
# space (the importer compensates on the mesh objects). Bring the bone positions into the meshes' frame.
BONE_FIX = Matrix.Rotation(math.radians(-90), 4, "X")


def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def xform(me, M):
    """Transform a mesh's vertices and every one of its shape keys by M."""
    M3 = np.array(M)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) @ M3[:3, :3].T + M3[:3, 3]
    me.vertices.foreach_set("co", co.reshape(-1))
    if me.shape_keys:
        for kb in me.shape_keys.key_blocks:
            k = np.empty(len(kb.data) * 3)
            kb.data.foreach_get("co", k)
            k = k.reshape(-1, 3) @ M3[:3, :3].T + M3[:3, 3]
            kb.data.foreach_set("co", k.reshape(-1))
    me.update()


# ---------------------------------------------------------------- 1. the body as it stands, in world space
dg = bpy.context.evaluated_depsgraph_get()
parts = []
for name in KEEP:
    o = bpy.data.objects[name]
    # a plain copy of the mesh keeps its face shapes (the evaluated copy would bake them away); the skeleton is
    # at rest here, so the copy matches what the skinned mesh shows
    me = o.data.copy()
    if me.shape_keys:
        for kb in me.shape_keys.key_blocks:
            kb.value = 0.0
    xform(me, o.matrix_world)
    n = bpy.data.objects.new(NAMES[name], me)
    scene.collection.objects.link(n)
    for g in o.vertex_groups:          # new_from_object keeps the weights but not the group names
        n.vertex_groups.new(name=g.name)
    parts.append(n)
joints = {b.name: (src_rig.matrix_world @ BONE_FIX @ b.head_local).copy() for b in src_rig.data.bones}
tails = {b.name: (src_rig.matrix_world @ BONE_FIX @ b.tail_local).copy() for b in src_rig.data.bones}
print("BASE head joint at", tuple(round(x, 3) for x in joints["CC_Base_Head"]), "hip", tuple(round(x, 3) for x in joints["CC_Base_Hip"]))
zmin = min((v.co.z for p in parts for v in p.data.vertices))
zmax = max((v.co.z for v in bpy.data.objects["tanu_body"].data.vertices))
k = HEIGHT / (zmax - zmin)
S = Matrix.Translation((0, 0, 0)) @ Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -zmin))
for p in parts:
    xform(p.data, S)
for d in (joints, tails):
    for n in d:
        d[n] = S @ d[n]
print("BASE scaled by", round(k, 4), "to", HEIGHT, "m")

# remove everything else from the file
for o in list(bpy.data.objects):
    if o not in parts:
        bpy.data.objects.remove(o, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
for p in parts:
    if p.name not in scene.collection.objects:
        scene.collection.objects.link(p)

# ---------------------------------------------------------------- 2. Character Creator bones -> Rocketbox bones
FING = {"Thumb": 0, "Index": 1, "Mid": 2, "Ring": 3, "Pinky": 4}
CC = {"CC_Base_BoneRoot": "Bip01 Pelvis", "CC_Base_Hip": "Bip01 Pelvis", "CC_Base_Pelvis": "Bip01 Pelvis", "CC_Base_Waist": "Bip01 Spine",
      "CC_Base_Spine01": "Bip01 Spine1", "CC_Base_Spine02": "Bip01 Spine2", "CC_Base_NeckTwist01": "Bip01 Neck", "CC_Base_NeckTwist02": "Bip01 Neck"}


def target(name):
    if name in CC:
        return CC[name]
    m = re.match(r"CC_Base_([LR])_(\w+?)(\d*)$", name)
    if not m:
        return "Bip01 Head" if name.startswith("CC_Base_") else None
    side, part, num = m.group(1), m.group(2), m.group(3)
    S_ = f"Bip01 {side} "
    if part in FING:
        j = int(num or 1) - 1
        return S_ + ("Finger%d" % FING[part] if j == 0 else "Finger%d%d" % (FING[part], j))
    if part in ("Eye",):
        return "Bip01 Head"
    table = {"Clavicle": "Clavicle", "Upperarm": "UpperArm", "UpperarmTwist": "UpperArm", "ElbowShareBone": "Forearm",
             "Forearm": "Forearm", "ForearmTwist": "Forearm", "Hand": "Hand", "Thigh": "Thigh", "ThighTwist": "Thigh",
             "Calf": "Calf", "CalfTwist": "Calf", "KneeShareBone": "Calf", "Foot": "Foot", "ToeBase": "Toe0",
             "ToeBaseShareBone": "Toe0", "BigToe": "Toe0", "IndexToe": "Toe0", "MidToe": "Toe0", "RingToe": "Toe0",
             "PinkyToe": "Toe0", "RibsTwist": "Spine2", "Breast": "Spine2"}
    t = table.get(part)
    if t is None:
        return None
    return ("Bip01 " + t) if t == "Spine2" else S_ + t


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
s = joints["CC_Base_NeckTwist01"].z / 1.521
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
JOINT = {"Bip01 Pelvis": J["CC_Base_Hip"], "Bip01 Spine": J["CC_Base_Waist"], "Bip01 Spine1": J["CC_Base_Spine01"],
         "Bip01 Spine2": J["CC_Base_Spine02"], "Bip01 Neck": J["CC_Base_NeckTwist01"], "Bip01 Head": J["CC_Base_Head"]}
for sd in "LR":
    JOINT.update({f"Bip01 {sd} Clavicle": J[f"CC_Base_{sd}_Clavicle"], f"Bip01 {sd} UpperArm": J[f"CC_Base_{sd}_Upperarm"],
                  f"Bip01 {sd} Forearm": J[f"CC_Base_{sd}_Forearm"], f"Bip01 {sd} Hand": J[f"CC_Base_{sd}_Hand"],
                  f"Bip01 {sd} Thigh": J[f"CC_Base_{sd}_Thigh"], f"Bip01 {sd} Calf": J[f"CC_Base_{sd}_Calf"],
                  f"Bip01 {sd} Foot": J[f"CC_Base_{sd}_Foot"], f"Bip01 {sd} Toe0": J[f"CC_Base_{sd}_ToeBase"]})
    for fn, fi in FING.items():
        for j in range(3):
            JOINT[f"Bip01 {sd} Finger{fi}" + ("" if j == 0 else str(j))] = J[f"CC_Base_{sd}_{fn}{j + 1}"]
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
    mats = []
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
        Minv = np.linalg.inv(M / tot)
        mats.append(Minv)
        rest.append((Minv @ co))
    # back from the rig's space to the mesh's own space
    Pm = np.linalg.inv(np.array(p.matrix_world)) @ np.array(rig.matrix_world)
    me.vertices.foreach_set("co", np.array([(Pm @ r)[:3] for r in rest]).reshape(-1))
    if me.shape_keys:
        # every face shape takes the same per-point correction as the base mesh, so it stays a clean offset
        T = [Pm @ Mi @ inv_rig @ W for Mi in mats]
        for kb in me.shape_keys.key_blocks:
            k = np.empty(len(kb.data) * 3)
            kb.data.foreach_get("co", k)
            k = k.reshape(-1, 3)
            out = np.array([(T[i] @ np.append(k[i], 1.0))[:3] for i in range(len(k))])
            kb.data.foreach_set("co", out.reshape(-1))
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
pts = [o.evaluated_get(dg).matrix_world @ v.co for o in parts if o.name == "tanu_body" for v in o.evaluated_get(dg).data.vertices]
rig.location.z -= min(p.z for p in pts)
rig.location.x -= sum(p.x for p in pts) / len(pts)
rig.location.y -= sum(p.y for p in pts) / len(pts)
rig.animation_data_create()
os.makedirs(BUILD, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu3_base.blend"))
print("BASE saved", os.path.join(BUILD, "tanu3_base.blend"), "tris", sum(len(p.data.polygons) for p in parts))
