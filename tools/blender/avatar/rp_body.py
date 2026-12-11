"""Carry a Renderpeople scan (glTF from Sketchfab, CC BY) onto the game skeleton, keeping its own face and skin.

Renderpeople rigs name their bones like "rp_<person>_<take>_upperarm_l_024". This script is cc_body.py with
those names: the body's weights are renamed to the Rocketbox bones (face bones to the head), the stand-in
skeleton is posed onto the scan's joints, the mesh is returned to the skeleton's rest pose and the rest joints
moved onto the scan's own, so the clips idle, walk, jog and reach play on it.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/rp_body.py -- <scan.glb> <build folder> <id>
Env:  HEIGHT (metres; default: the scan's own height)
Writes <build>/<id>_base.blend: armature "<id>_rig" with the clips, the mesh "<id>_body" parented to it.
"""
import bpy, sys, os, re, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ARGS = sys.argv[sys.argv.index("--") + 1:]
SRC = os.path.abspath(ARGS[0])
CID = ARGS[2]
BUILD = os.path.abspath(ARGS[1])
HEIGHT = float(os.environ["HEIGHT"]) if os.environ.get("HEIGHT") else None
KEEP = None          # every skinned mesh of the scan

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scene = bpy.context.scene
src_rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
if src_rig.animation_data:
    src_rig.animation_data.action = None
for pb in src_rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
BONE_FIX = Matrix.Identity(4)



def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


# ---------------------------------------------------------------- 1. the body as it stands, in world space
dg = bpy.context.evaluated_depsgraph_get()
parts = []
KEEP = [o.name for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
for name in KEEP:
    o = bpy.data.objects[name]
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    me.transform(o.matrix_world)
    n = bpy.data.objects.new(f"{CID}_body" if not parts else f"{CID}_part{len(parts)}", me)
    scene.collection.objects.link(n)
    for g in o.vertex_groups:          # new_from_object keeps the weights but not the group names
        n.vertex_groups.new(name=g.name)
    parts.append(n)
joints = {b.name: (src_rig.matrix_world @ BONE_FIX @ b.head_local).copy() for b in src_rig.data.bones}
tails = {b.name: (src_rig.matrix_world @ BONE_FIX @ b.tail_local).copy() for b in src_rig.data.bones}
zmin = min((v.co.z for p in parts for v in p.data.vertices))
zmax = max((v.co.z for v in bpy.data.objects[f"{CID}_body"].data.vertices))
k = (HEIGHT / (zmax - zmin)) if HEIGHT else 1.0
S = Matrix.Translation((0, 0, 0)) @ Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -zmin))
for p in parts:
    p.data.transform(S)
for d in (joints, tails):
    for n in d:
        d[n] = S @ d[n]
print("BASE scaled by", round(k, 4), "height", round((zmax - zmin) * k, 3), "m")

# remove everything else from the file
for o in list(bpy.data.objects):
    if o not in parts:
        bpy.data.objects.remove(o, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
for p in parts:
    if p.name not in scene.collection.objects:
        scene.collection.objects.link(p)

# ---------------------------------------------------------------- 2. Renderpeople bones -> Rocketbox bones
FING = {"thumb": 0, "index": 1, "middle": 2, "ring": 3, "pinky": 4}


def base_name(name):
    """'rp_manuel_animated_001_dancing_upperarm_l_024' or 'upperarm_l_024' -> 'upperarm_l'"""
    m = re.match(r"rp_[a-z]+_[a-z]+_\d+_[a-z]+_(.+)$", name)
    n = m.group(1) if m else name
    return re.sub(r"_\d+$", "", n)


PLAIN = {"root": "Bip01 Pelvis", "hip": "Bip01 Pelvis", "pelvis": "Bip01 Pelvis", "spine_01": "Bip01 Spine", "spine_02": "Bip01 Spine1",
         "spine_03": "Bip01 Spine2", "neck": "Bip01 Neck", "neck_01": "Bip01 Neck", "head": "Bip01 Head"}


def target(name):
    n = base_name(name)
    if n in PLAIN:
        return PLAIN[n]
    m = re.match(r"(thumb|index|middle|ring|pinky)_0(\d)_([lr])$", n)
    if m:
        fi, j, sd = FING[m.group(1)], int(m.group(2)) - 1, m.group(3).upper()
        return f"Bip01 {sd} " + ("Finger%d" % fi if j == 0 else "Finger%d%d" % (fi, j))
    m = re.match(r"([a-z_]+?)_([lr])$", n)
    if m:
        part, sd = m.group(1), m.group(2).upper()
        table = {"shoulder": "Clavicle", "clavicle": "Clavicle", "upperarm": "UpperArm", "upperarm_twist": "UpperArm",
                 "lowerarm": "Forearm", "lowerarm_twist": "Forearm", "hand": "Hand", "thigh": "Thigh", "thigh_twist": "Thigh",
                 "upperleg": "Thigh", "upperleg_twist": "Thigh", "lowerleg_twist": "Calf", "calf": "Calf", "calf_twist": "Calf", "lowerleg": "Calf", "foot": "Foot", "ball": "Toe0", "toe": "Toe0", "toes": "Toe0"}
        if part in table:
            return f"Bip01 {sd} " + table[part]
        if part.startswith(("eye", "mouth", "brow", "lid", "cheek", "lip")):
            return "Bip01 Head"
    if n.startswith(("jaw", "eye", "mouth", "head")):
        return "Bip01 Head"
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
rig.name = f"{CID}_rig"
if rig.animation_data:
    rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
# the stand-in's neck sits at 1.545 m; scale the whole skeleton by her neck height first
s = [v for k, v in joints.items() if base_name(k) in ("neck", "neck_01")][0].z / 1.521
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


J = {base_name(k): v for k, v in joints.items()}


def j(*names):
    for n in names:
        if n in J:
            return J[n]
    raise KeyError(names)


JOINT = {"Bip01 Pelvis": j("hip", "pelvis"), "Bip01 Spine": j("spine_01"), "Bip01 Spine1": j("spine_02"),
         "Bip01 Spine2": j("spine_03"), "Bip01 Neck": j("neck", "neck_01"), "Bip01 Head": j("head")}
for sd, s_ in (("L", "l"), ("R", "r")):
    JOINT.update({f"Bip01 {sd} Clavicle": j(f"shoulder_{s_}", f"clavicle_{s_}"), f"Bip01 {sd} UpperArm": j(f"upperarm_{s_}"),
                  f"Bip01 {sd} Forearm": j(f"lowerarm_{s_}"), f"Bip01 {sd} Hand": j(f"hand_{s_}"),
                  f"Bip01 {sd} Thigh": j(f"thigh_{s_}", f"upperleg_{s_}"), f"Bip01 {sd} Calf": j(f"calf_{s_}", f"lowerleg_{s_}"),
                  f"Bip01 {sd} Foot": j(f"foot_{s_}"), f"Bip01 {sd} Toe0": j(f"ball_{s_}", f"toe_{s_}", f"toes_{s_}")})
    for fn, fi in FING.items():
        for jj in range(3):
            try:
                JOINT[f"Bip01 {sd} Finger{fi}" + ("" if jj == 0 else str(jj))] = j(f"{fn}_0{jj + 1}_{s_}")
            except KeyError:
                pass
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
pts = [o.evaluated_get(dg).matrix_world @ v.co for o in parts if o.name == f"{CID}_body" for v in o.evaluated_get(dg).data.vertices]
rig.location.z -= min(p.z for p in pts)
rig.location.x -= sum(p.x for p in pts) / len(pts)
rig.location.y -= sum(p.y for p in pts) / len(pts)
rig.animation_data_create()
os.makedirs(BUILD, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, f"{CID}_base.blend"))
print("BASE saved", os.path.join(BUILD, f"{CID}_base.blend"), "tris", sum(len(p.data.polygons) for p in parts))
