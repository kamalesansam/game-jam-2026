"""Steps 2 to 8 for one avatar: base colour, texture, shading, skeleton, then the look-dev render.

Takes the body that loft.py traced from the reference sheets and:
  - projects the four sheet views onto it (each point takes the views that can actually see it) and bakes
    that into one base colour texture,
  - adds fine cloth relief from the pack's material library and builds the shader,
  - fits the stand-in skeleton to the body, skins it, and returns the body to the skeleton's rest pose so the
    existing idle, walk, jog and reach clips play on it unchanged,
  - poses it from the idle clip and renders it on the shared rainy-night stage,
  - saves <build>/<id>.blend for the export step.

Run:
  Blender --background --factory-startup --python tools/blender/avatar/build.py -- <build folder> <id> <out folder> [name]
Env: SAMPLES (render samples), TRIS (triangle budget), NORENDER=1 to skip the stage render, SHOTS=full,face,\n     KEY (strength of the copper key light), STILL=<path> for an extra copy of the posed character, FRAME (idle frame).
"""
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from charlook import stage

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, ID, OUT = os.path.abspath(argv[0]), argv[1], os.path.abspath(argv[2])
NAME = argv[3] if len(argv) > 3 else ID
SAMPLES = int(os.environ.get("SAMPLES", "96"))
TRIS = int(os.environ.get("TRIS", "22000"))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
PACK = os.path.join(ROOT, "assets-src", "reference", "Hairline - Blender References")
meta = json.load(open(os.path.join(BUILD, ID + ".json")))
H = meta["height"]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU not set", e)


def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


# ---------------------------------------------------------------- 1. model
bpy.ops.wm.obj_import(filepath=os.path.join(BUILD, ID + ".obj"), forward_axis="Y", up_axis="Z")
body = bpy.context.selected_objects[0]
body.name = ID
activate(body)
tri0 = len(body.data.polygons)
dec = body.modifiers.new("dec", "DECIMATE")
dec.ratio = TRIS / tri0
bpy.ops.object.modifier_apply(modifier="dec")
sm = body.modifiers.new("sm", "SMOOTH")
sm.factor, sm.iterations = 0.5, 2
bpy.ops.object.modifier_apply(modifier="sm")
bpy.ops.object.shade_smooth()
me = body.data
bb = [Vector(c) for c in body.bound_box]
print("MODEL", ID, len(me.vertices), "verts", len(me.polygons), "tris", "z", round(min(c.z for c in bb), 3), round(max(c.z for c in bb), 3))

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003)
bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- 2. base colour: project the sheets
# per vertex: which of the four views sees it, weighted by how squarely it faces that view
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
bvh = BVHTree.FromObject(body, dg)
DIRS = {"front": Vector((0, -1, 0)), "back": Vector((0, 1, 0)), "left": Vector((1, 0, 0)), "right": Vector((-1, 0, 0))}
ORDER = ["front", "back", "left", "right"]
nv = len(me.vertices)
W = np.zeros((nv, 4), np.float32)
for i, v in enumerate(me.vertices):
    n = v.normal
    for k, name in enumerate(ORDER):
        d = DIRS[name]
        f = n.dot(d)
        if f <= 0.05:
            continue
        hit = bvh.ray_cast(v.co + n * 0.006 + d * 0.004, d)
        if hit[0] is None:
            # front and back sheets carry the detail; the profiles only fill what truly faces sideways.
            # On the head the front view wins wherever it can see, so the face is never a blend of two views.
            if k < 2:
                W[i, k] = (f ** 1.2) * (8.0 if (k == 0 and v.co.z > meta["neck_z"] - 0.02) else 3.0)
            else:
                W[i, k] = f ** 5
# soften the seams: average each vertex with its neighbours a few times
edges = np.array([e.vertices[:] for e in me.edges])
for _ in range(3):
    acc = W.copy()
    cnt = np.ones(nv, np.float32)
    np.add.at(acc, edges[:, 0], W[edges[:, 1]])
    np.add.at(acc, edges[:, 1], W[edges[:, 0]])
    np.add.at(cnt, edges[:, 0], 1)
    np.add.at(cnt, edges[:, 1], 1)
    W = acc / cnt[:, None]
# points no view sees (inside of an arm, between the legs): fall back to front or back by facing
for i, v in enumerate(me.vertices):
    if W[i].sum() < 1e-4:
        W[i, 0 if v.normal.y <= 0 else 1] = 1.0
W /= W.sum(axis=1, keepdims=True)
attr = me.color_attributes.new("proj", "FLOAT_COLOR", "POINT")
attr.data.foreach_set("color", W.reshape(-1))

mat = bpy.data.materials.new(ID + "_proj")
mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
N = nt.nodes.new
L = nt.links.new
tc = N("ShaderNodeTexCoord")
sep = N("ShaderNodeSeparateXYZ")
L(tc.outputs["Object"], sep.inputs[0])
att = N("ShaderNodeAttribute")
att.attribute_name = "proj"
wsep = N("ShaderNodeSeparateColor")
L(att.outputs["Color"], wsep.inputs[0])
wsock = {"front": wsep.outputs[0], "back": wsep.outputs[1], "left": wsep.outputs[2], "right": att.outputs["Alpha"]}


def madd(sock, a, b):
    n = N("ShaderNodeMath")
    n.operation = "MULTIPLY_ADD"
    L(sock, n.inputs[0])
    n.inputs[1].default_value, n.inputs[2].default_value = a, b
    return n.outputs[0]


total = None
for name in ORDER:
    V = meta["views"][name]
    ppm, w, h, c = V["px_per_m"], V["width"], V["height"], V["centre_px"]
    axis = sep.outputs["X"] if name in ("front", "back") else sep.outputs["Y"]
    sign = 1 if name in ("front", "left") else -1
    u = madd(axis, sign * ppm / w, c / w)
    vv = madd(sep.outputs["Z"], ppm / h, 1 - (V["bottom"] + 0.5) / h)
    comb = N("ShaderNodeCombineXYZ")
    L(u, comb.inputs[0])
    L(vv, comb.inputs[1])
    img = N("ShaderNodeTexImage")
    img.image = bpy.data.images.load(os.path.join(BUILD, f"{ID}_{name}.png"))
    img.extension = "EXTEND"
    img.interpolation = "Cubic"
    L(comb.outputs[0], img.inputs[0])
    sc = N("ShaderNodeVectorMath")
    sc.operation = "SCALE"
    L(img.outputs["Color"], sc.inputs[0])
    L(wsock[name], sc.inputs["Scale"])
    if total is None:
        total = sc.outputs[0]
    else:
        ad = N("ShaderNodeVectorMath")
        L(total, ad.inputs[0])
        L(sc.outputs[0], ad.inputs[1])
        total = ad.outputs[0]
em = N("ShaderNodeEmission")
L(total, em.inputs["Color"])
out = N("ShaderNodeOutputMaterial")
L(em.outputs[0], out.inputs["Surface"])
TEX = 2048
base = bpy.data.images.new(ID + "_base", TEX, TEX, alpha=False)
bake_node = N("ShaderNodeTexImage")
bake_node.image = base
nt.nodes.active = bake_node
me.materials.append(mat)
activate(body)
scene.cycles.samples = 4
scene.cycles.bake_type = "EMIT"
scene.render.bake.margin = 12
bpy.ops.object.bake(type="EMIT")
base.filepath_raw = os.path.join(BUILD, ID + "_base.png")
base.file_format = "PNG"
base.save()
print("BAKED", base.filepath_raw)

# ---------------------------------------------------------------- 3-4. texture and shading
skin = bpy.data.materials.new(ID)
skin.use_nodes = True
nt = skin.node_tree
N, L = nt.nodes.new, nt.links.new
b = nt.nodes["Principled BSDF"]
col = N("ShaderNodeTexImage")
col.image = base
L(col.outputs["Color"], b.inputs["Base Color"])
# roughness from value: light skin and pale cloth a little smoother than black cloth and hair
bw = N("ShaderNodeRGBToBW")
L(col.outputs["Color"], bw.inputs[0])
rr = N("ShaderNodeMapRange")
rr.inputs["From Min"].default_value, rr.inputs["From Max"].default_value = 0.02, 0.5
rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = 0.92, 0.5
L(bw.outputs[0], rr.inputs["Value"])
L(rr.outputs[0], b.inputs["Roughness"])
# fine weave from the pack's cloth normal map, tiled over the UVs, then folds from the painted shading
uv = N("ShaderNodeTexCoord")
mp = N("ShaderNodeMapping")
mp.inputs["Scale"].default_value = (38, 38, 38)
L(uv.outputs["UV"], mp.inputs[0])
weave = N("ShaderNodeTexImage")
wp = os.path.join(PACK, "Materials", "black-knit", "black-knit_nor_gl_1k.jpg")
if os.path.exists(wp):
    weave.image = bpy.data.images.load(wp)
    weave.image.colorspace_settings.name = "Non-Color"
L(mp.outputs[0], weave.inputs[0])
nm = N("ShaderNodeNormalMap")
nm.inputs["Strength"].default_value = 0.35
L(weave.outputs["Color"], nm.inputs["Color"])
bump = N("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.22
bump.inputs["Distance"].default_value = 0.006
L(bw.outputs[0], bump.inputs["Height"])
L(nm.outputs[0], bump.inputs["Normal"])
L(bump.outputs[0], b.inputs["Normal"])
if "Subsurface Weight" in b.inputs:
    b.inputs["Subsurface Weight"].default_value = 0.03
me.materials.clear()
me.materials.append(skin)

# ---------------------------------------------------------------- 5. skeleton from the stand-in
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "characters", "temp.glb"))
for o in set(bpy.data.objects) - before:
    if o.type == "MESH":
        bpy.data.objects.remove(o, do_unlink=True)
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
if rig.animation_data:
    rig.animation_data.action = None
RIG_NECK = 1.545          # height of the stand-in's neck at its narrowest, metres
s = meta["neck_z"] / RIG_NECK
base_scale, base_loc = rig.scale.copy(), rig.location.copy()
rig.scale = base_scale * s
rig.location = Vector((base_loc.x * s, base_loc.y * s - 0.03 * s, base_loc.z * s))
bpy.context.view_layer.update()


def wpos(n):
    return rig.matrix_world @ rig.pose.bones[n].head


def aim(name, child, d):
    pb = rig.pose.bones[name]
    h, c = wpos(name), wpos(child)
    q = (c - h).rotation_difference(d)
    Wm = rig.matrix_world @ pb.matrix
    Wn = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ Wm
    pb.matrix = rig.matrix_world.inverted() @ Wn
    bpy.context.view_layer.update()


def limb_point(key, zlo, zhi, xmin):
    pts = [p for p in meta["limbs"][key] if abs(p[0]) > xmin and zlo <= p[1] <= zhi]
    if not pts:
        return None
    return Vector((sum(p[0] for p in pts) / len(pts), 0, sum(p[1] for p in pts) / len(pts)))


for side, key in (("L", "l"), ("R", "r")):
    arm = [p for p in meta["limbs"]["arm_" + key] if abs(p[0]) > 0.19 and p[1] > 0.36 * H]
    if arm:
        zmin = min(p[1] for p in arm)
        wrist = limb_point("arm_" + key, zmin + 0.10, zmin + 0.24, 0.19)
        if wrist is not None:
            for bn, ch in ((f"Bip01 {side} UpperArm", f"Bip01 {side} Forearm"), (f"Bip01 {side} Forearm", f"Bip01 {side} Hand"), (f"Bip01 {side} Hand", f"Bip01 {side} Finger2")):
                aim(bn, ch, wrist - wpos(f"Bip01 {side} UpperArm"))
    ankle = limb_point("leg_" + key, 0.06 * H, 0.13 * H, 0.0)
    if ankle is not None:
        ankle.y = wpos(f"Bip01 {side} Foot").y
        d = ankle - wpos(f"Bip01 {side} Thigh")
        aim(f"Bip01 {side} Thigh", f"Bip01 {side} Calf", d)
        aim(f"Bip01 {side} Calf", f"Bip01 {side} Foot", d)
print("RIG scale", round(s, 3), "hands", [tuple(round(v, 2) for v in wpos(f"Bip01 {x} Hand")) for x in "LR"], "feet", [tuple(round(v, 2) for v in wpos(f"Bip01 {x} Foot")) for x in "LR"])

# a copy whose rest pose is the fitted pose and whose bones run joint to joint, only to compute weights
rig2 = rig.copy()
rig2.data = rig.data.copy()
scene.collection.objects.link(rig2)
activate(rig2)
bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.armature_apply(selected=False)
bpy.ops.object.mode_set(mode="EDIT")
eb = rig2.data.edit_bones
MAIN = {"Bip01 Pelvis": "Bip01 Spine", "Bip01 Spine": "Bip01 Spine1", "Bip01 Spine1": "Bip01 Spine2", "Bip01 Spine2": "Bip01 Neck", "Bip01 Neck": "Bip01 Head"}
for sd in "LR":
    MAIN.update({f"Bip01 {sd} Clavicle": f"Bip01 {sd} UpperArm", f"Bip01 {sd} UpperArm": f"Bip01 {sd} Forearm", f"Bip01 {sd} Forearm": f"Bip01 {sd} Hand",
                 f"Bip01 {sd} Thigh": f"Bip01 {sd} Calf", f"Bip01 {sd} Calf": f"Bip01 {sd} Foot", f"Bip01 {sd} Foot": f"Bip01 {sd} Toe0"})
unit = 1.0 / rig2.scale.x          # one metre in the skeleton's own units
for e in eb:
    e.use_connect = False
for e in eb:
    if e.name in MAIN:
        e.tail = eb[MAIN[e.name]].head.copy()
    elif e.name == "Bip01 Head":
        e.tail = e.head + Vector((0, 0, 0.2 * unit))
    elif e.name.endswith(" Hand"):
        e.tail = e.head + (eb[e.name.replace("Hand", "Finger2")].head - e.head).normalized() * 0.17 * unit
    elif e.name.endswith(" Toe0"):
        e.tail = e.head + Vector((0, -0.09 * unit, 0))
    keep = e.name in MAIN or e.name == "Bip01 Head" or e.name.endswith(" Hand") or e.name.endswith(" Toe0")
    e.use_deform = keep
bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
rig2.select_set(True)
bpy.context.view_layer.objects.active = rig2
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
activate(body)
bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
weighted = sum(1 for v in me.vertices if v.groups)
print("SKIN", weighted, "of", nv, "vertices weighted")

# return the body to the real skeleton's rest pose: undo the fitted pose per vertex (inverse skinning)
names = [g.name for g in body.vertex_groups]
Mb = {}
for n in names:
    if n in rig.pose.bones:
        Mb[n] = np.array(rig.pose.bones[n].matrix @ rig.data.bones[n].matrix_local.inverted())
inv_rig = np.array(rig.matrix_world.inverted())
world = np.array(body.matrix_world)
co = np.array([v.co[:] + (1.0,) for v in me.vertices])
co_arm = (inv_rig @ world @ co.T).T
rest = np.zeros_like(co_arm)
for i, v in enumerate(me.vertices):
    M = np.zeros((4, 4))
    tot = 0.0
    for g in v.groups:
        n = names[g.group]
        if n in Mb and g.weight > 0:
            M += Mb[n] * g.weight
            tot += g.weight
    if tot < 1e-6:
        M, tot = Mb["Bip01 Spine1"], 1.0
        body.vertex_groups["Bip01 Spine1"].add([i], 1.0, "REPLACE")
    rest[i] = np.linalg.inv(M / tot) @ co_arm[i]
wm = body.matrix_world.copy()
body.parent = rig
body.matrix_parent_inverse = Matrix.Identity(4)
body.matrix_basis = Matrix.Identity(4)
me.vertices.foreach_set("co", rest[:, :3].reshape(-1))
me.update()
for m in body.modifiers:
    if m.type == "ARMATURE":
        m.object = rig
bpy.data.objects.remove(rig2, do_unlink=True)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
dv = np.array([(ev.matrix_world @ v.co)[:] for v in ev.data.vertices])
err = np.abs(dv - (world @ co.T).T[:, :3]).max()
print("UNPOSE max error back in the sheet pose", round(float(err), 5), "m")

# rest, then the idle clip
for pb in rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
idle = bpy.data.actions.get("idle")
rig.animation_data_create()
rig.animation_data.action = idle
if hasattr(rig.animation_data, "action_slot") and idle.slots:
    rig.animation_data.action_slot = idle.slots[0]
scene.frame_set(int(os.environ.get("FRAME", "60")))
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(BUILD, ID + ".blend")))

# ---------------------------------------------------------------- still pose: weight on one leg, head turned
def turn(name, deg, axis):
    pb = rig.pose.bones[name]
    h = rig.matrix_world @ pb.head
    Wm = rig.matrix_world @ pb.matrix
    Wn = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ Wm
    pb.matrix = rig.matrix_world.inverted() @ Wn
    bpy.context.view_layer.update()


# hold the idle frame as a plain pose, with no clip attached
basis = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
rig.animation_data_clear()
for pb in rig.pose.bones:
    pb.matrix_basis = basis[pb.name]
bpy.context.view_layer.update()
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
turn("Bip01 Pelvis", 4, Y)            # hip drops on the free (left) side
turn("Bip01 Pelvis", -5, Z)
turn("Bip01 Spine1", -5, Y)           # shoulders level again
turn("Bip01 Spine2", 6, Z)
turn("Bip01 L Thigh", 9, X)           # free leg: knee forward, shin back
turn("Bip01 L Thigh", 4, Y)
turn("Bip01 L Calf", -15, X)
turn("Bip01 Neck", 6, Z)
turn("Bip01 Head", 12, Z)             # head 18 degrees to the character's own left
turn("Bip01 Head", 3, X)
# feet back on the floor
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
zmin = min((ev.matrix_world @ v.co).z for v in ev.data.vertices)
xs_ = [(ev.matrix_world @ v.co) for v in ev.data.vertices]
rig.location.z -= zmin
pel = rig.matrix_world @ rig.pose.bones["Bip01 Pelvis"].head
rig.location.x -= pel.x
rig.location.y -= pel.y
bpy.context.view_layer.update()

# the posed character is always kept as <build>/<id>_still.blend (collection LEAD, Empty LEAD_ROOT), which
# shoot.py can re-light without a rebuild; STILL writes a second copy wherever another scene wants it
STILL = os.environ.get("STILL")
if True:
    coll = bpy.data.collections.new("LEAD")
    scene.collection.children.link(coll)
    root = bpy.data.objects.new("LEAD_ROOT", None)
    coll.objects.link(root)
    for o in (rig, body):
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
    rig.parent = root
    for o in list(bpy.data.objects):
        if o not in (rig, body, root):
            bpy.data.objects.remove(o, do_unlink=True)
    for im in bpy.data.images:
        if im.source == "FILE" and im.users and not im.packed_file:
            try:
                im.pack()
            except Exception as e:
                print("PACK failed", im.name, e)
    for path in [os.path.join(BUILD, ID + "_still.blend")] + ([STILL] if STILL else []):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=path, copy=True)
        print("STILL", path)

# ---------------------------------------------------------------- light, fog, post: the shared stage
if not os.environ.get("NORENDER"):
    head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
    center = Vector((0, 0, 0))
    fwd, left, up = Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))
    face = head + up * 0.08 + fwd * 0.03
    os.makedirs(OUT, exist_ok=True)
    shots = tuple(os.environ.get("SHOTS", "full,face").split(","))
    stage(scene, center, fwd, left, face, H, OUT, NAME, SAMPLES, shots=shots, key=float(os.environ.get("KEY", "0.3")),
          exposure=float(os.environ.get("EXPOSURE", "0")), look=os.environ.get("LOOK", "AgX - Punchy"))
