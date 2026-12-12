"""Export a Rocketbox person as a game GLB with in-place clips (idle, walk, jog, reach).

Run:
  Blender --background --factory-startup --python tools/blender/export_character.py -- <Avatar_Name> <id> [m|f]

Writes public/characters/<id>.glb (mesh + skeleton + clips) following the contract in src/engine/actor.js:
Y up, facing +Z, feet at the origin, metres, textures at their source size, clips in place.
Rocketbox avatars and animations: Microsoft Rocketbox, MIT licence.
"""
import bpy, sys, os, math
from mathutils import Vector, Matrix, Quaternion

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:]
NAME, ID = argv[0], argv[1]
SEX = argv[2] if len(argv) > 2 else ("f" if NAME.startswith("Female") else "m")
KICK = "kick" in argv[3:]   # also make a "kick" clip (the kid on the skywalk)
SRC = os.path.join(ROOT, "assets-src", "rocketbox", NAME)
ANIMS = os.path.join(ROOT, "assets-src", "rocketbox", "anims")
OUT = os.path.join(ROOT, "public", "characters")
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, "Export", NAME + ".fbx"))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
# the children's rigs are named Bip02: the clips and the game look for Bip01 (renaming a bone renames its vertex group)
for b in arm.data.bones:
    if b.name.startswith("Bip02"):
        b.name = "Bip01" + b.name[5:]
for o in list(bpy.data.objects):
    if o.type == "EMPTY":
        bpy.data.objects.remove(o, do_unlink=True)

# textures: relink, at their source size (Sam, 2026-12-12)
texdir = os.path.join(SRC, "Textures")
for img in list(bpy.data.images):
    fn = os.path.basename(img.filepath.replace("\\", "/"))
    cand = os.path.join(texdir, fn)
    if os.path.exists(cand):
        img.filepath = cand
        img.reload()
        img.pack()
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    for t in [n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image]:
        f = t.image.filepath.lower()
        if "normal" in f or "specular" in f:
            t.image.colorspace_settings.name = "Non-Color"
        if "specular" in f and bsdf:  # glTF has no specular map slot that three reads; drop it
            for l in list(nt.links):
                if l.from_node == t:
                    nt.links.remove(l)
            nt.nodes.remove(t)
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.62
        # the FBX importer reads Rocketbox's reflection factor as Metallic 1, which three.js draws as chrome: people are not metal
        for l in list(bsdf.inputs["Metallic"].links):
            nt.links.remove(l)
        bsdf.inputs["Metallic"].default_value = 0.0
        if "opacity" in m.name.lower():
            m.blend_method = "CLIP" if hasattr(m, "blend_method") else None


def fcurves(act):
    if hasattr(act, "layers") and len(act.layers):
        out = []
        for st in act.layers[0].strips:
            for cb in st.channelbags:
                out += list(cb.fcurves)
        return out, act.layers[0].strips[0].channelbags
    return list(act.fcurves), None


def remove_fc(act, fc):
    fcs, bags = fcurves(act)
    if bags is not None:
        for cb in bags:
            if fc in list(cb.fcurves):
                cb.fcurves.remove(fc)
                return
    else:
        act.fcurves.remove(fc)


def import_clip(fname, clip):
    """Retarget a Rocketbox clip by matching world rotations bone by bone, then bake it in place."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(ANIMS, fname + ".fbx"))
    new = set(bpy.data.objects) - before
    src = next(o for o in new if o.type == "ARMATURE")
    act = src.animation_data.action
    for o in new:
        if o is not src:
            bpy.data.objects.remove(o, do_unlink=True)
    fcs, _ = fcurves(act)
    for fc in list(fcs):
        if not fc.data_path.startswith("pose."):
            remove_fc(act, fc)  # object-level motion is the extracted root motion
    src.matrix_world = arm.matrix_world.copy()
    fcs, _ = fcurves(act)
    for fc in fcs:  # remove travel left on the pelvis so loops stay in place
        if fc.data_path == 'pose.bones["Bip01 Pelvis"].location':
            k = fc.keyframe_points
            if len(k) > 2:
                a_, b_ = k[0].co.copy(), k[-1].co.copy()
                if abs(b_[1] - a_[1]) > 5:
                    slope = (b_[1] - a_[1]) / max(b_[0] - a_[0], 1e-6)
                    for p in k:
                        d = slope * (p.co[0] - a_[0])
                        p.co[1] -= d; p.handle_left[1] -= d; p.handle_right[1] -= d
    f0, f1 = map(int, act.frame_range)
    bpy.context.view_layer.update()
    cons = []
    for pb in arm.pose.bones:
        if pb.name in src.pose.bones:
            c = pb.constraints.new("COPY_ROTATION"); c.target = src; c.subtarget = pb.name
            cons.append((pb, c))
            if pb.name == "Bip01 Pelvis":
                c2 = pb.constraints.new("COPY_LOCATION"); c2.target = src; c2.subtarget = pb.name
                cons.append((pb, c2))
    arm.animation_data_create()
    arm.animation_data.action = None
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.selected_objects:
        o.select_set(False)
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.nla.bake(frame_start=f0, frame_end=f1, only_selected=False, visual_keying=True,
                     clear_constraints=False, use_current_action=False, bake_types={"POSE"})
    bpy.ops.object.mode_set(mode="OBJECT")
    out = arm.animation_data.action
    out.name = clip
    out.use_fake_user = True
    arm.animation_data.action = None
    for pb, c in cons:
        pb.constraints.remove(c)
    bpy.data.objects.remove(src, do_unlink=True)
    bpy.data.actions.remove(act)
    return out


clips = {
    "idle": import_clip(f"{SEX}_idle_neutral_01", "idle"),
    "walk": import_clip(f"{SEX}_walk_neutral_01", "walk"),
    "jog": import_clip(f"{SEX}_run_slow_01", "jog"),
}

# reach: from the idle's first frame, lift the right arm forward to chest height and back (0.6 s)
bpy.context.view_layer.objects.active = arm
arm.animation_data_create()
arm.animation_data.action = clips["idle"]
if hasattr(arm.animation_data, "action_slot") and clips["idle"].slots:
    arm.animation_data.action_slot = clips["idle"].slots[0]
scene.frame_set(1)
bpy.ops.object.mode_set(mode="POSE")
P = arm.pose.bones
W = arm.matrix_world
Winv3 = W.inverted().to_3x3()


def upd():
    bpy.context.view_layer.update()


upd()
up = Vector((0, 0, 1))
left = W @ P["Bip01 L UpperArm"].head - W @ P["Bip01 R UpperArm"].head
left.z = 0
left.normalize()
if "Bip01 LEye" in P:
    eyes = (W @ P["Bip01 LEye"].head + W @ P["Bip01 REye"].head) / 2
    fwd = eyes - W @ P["Bip01 Head"].head
else:   # the children have no eye bones: forward is across the shoulders
    fwd = left.cross(up)
fwd.z = 0
fwd.normalize()

base = {pb.name: (pb.location.copy(), pb.rotation_quaternion.copy()) for pb in P}
arm.animation_data.action = None
reach = bpy.data.actions.new("reach")
reach.use_fake_user = True
arm.animation_data.action = reach
for pb in P:
    pb.rotation_mode = "QUATERNION"
    pb.location, pb.rotation_quaternion = base[pb.name]


def key_all(frame):
    for pb in P:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if pb.name == "Bip01 Pelvis":
            pb.keyframe_insert("location", frame=frame)


key_all(1)
key_all(19)
CHILD = {"Bip01 R UpperArm": "Bip01 R Forearm", "Bip01 R Forearm": "Bip01 R Hand", "Bip01 R Hand": "Bip01 R Finger2",
         "Bip01 R Thigh": "Bip01 R Calf", "Bip01 R Calf": "Bip01 R Foot", "Bip01 L UpperArm": "Bip01 L Forearm"}


def aim(name, d_world):
    upd()
    pb = P[name]
    d = (Winv3 @ d_world).normalized()
    cur = (P[CHILD[name]].head - pb.head).normalized()
    q = cur.rotation_difference(d)
    M = pb.matrix.copy(); loc = M.translation.copy()
    N = q.to_matrix().to_4x4() @ M; N.translation = loc
    pb.matrix = N
    upd()


aim("Bip01 R UpperArm", (fwd * 0.85 - left * 0.25 - up * 0.25).normalized())
aim("Bip01 R Forearm", (fwd * 1.0 - left * 0.05 - up * 0.05).normalized())
aim("Bip01 R Hand", (fwd * 1.0 - up * 0.1).normalized())
for n in ("Bip01 R UpperArm", "Bip01 R Forearm", "Bip01 R Hand"):
    P[n].keyframe_insert("rotation_quaternion", frame=9)
    P[n].keyframe_insert("rotation_quaternion", frame=12)
clips["reach"] = reach

# kick (0.75 s): the right leg draws back, swings through the ball of the foot, and follows through; arms counter
if KICK:
    kick = bpy.data.actions.new("kick")
    kick.use_fake_user = True
    arm.animation_data.action = kick
    for pb in P:
        pb.location, pb.rotation_quaternion = base[pb.name]
    key_all(1)
    LEG = ("Bip01 R Thigh", "Bip01 R Calf")
    def legkey(f):
        for n in LEG + ("Bip01 L UpperArm",):
            P[n].keyframe_insert("rotation_quaternion", frame=f)
    aim("Bip01 R Thigh", (-fwd * 0.35 - up).normalized()); aim("Bip01 R Calf", (-fwd * 1.0 - up * 0.55).normalized())
    aim("Bip01 L UpperArm", (fwd * 0.45 + left * 0.25 - up).normalized()); legkey(7)
    for pb in P:
        if pb.name in LEG + ("Bip01 L UpperArm",):
            pb.rotation_quaternion = base[pb.name][1]
    aim("Bip01 R Thigh", (fwd * 0.75 - up).normalized()); aim("Bip01 R Calf", (fwd * 0.85 - up * 0.7).normalized())
    aim("Bip01 L UpperArm", (-fwd * 0.3 + left * 0.35 - up).normalized()); legkey(11)
    for pb in P:
        if pb.name in LEG + ("Bip01 L UpperArm",):
            pb.rotation_quaternion = base[pb.name][1]
    aim("Bip01 R Thigh", (fwd * 0.55 - up).normalized()); aim("Bip01 R Calf", (fwd * 0.2 - up).normalized()); legkey(15)
    key_all(23)
    clips["kick"] = kick
bpy.ops.object.mode_set(mode="OBJECT")

# orientation: face -Y in Blender (which is +Z in glTF), feet at origin
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0)
upd()
R = Matrix.Rotation(-math.pi / 2 - math.atan2(fwd.y, fwd.x), 4, "Z")  # turn fwd onto -Y
arm.matrix_world = R @ arm.matrix_world
upd()
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
zmin = min(p.z for p in pts)
cx = sum(p.x for p in pts) / len(pts); cy = sum(p.y for p in pts) / len(pts)
arm.location -= Vector((cx, cy, zmin))
upd()
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
height = max(p.z for p in pts) - min(p.z for p in pts)

# NLA tracks, one per clip, so the exporter writes each as a named animation
ad = arm.animation_data
ad.action = None
for name, act in clips.items():
    tr = ad.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    st.name = name
    tr.mute = False

tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, ID + ".glb"),
    export_format="GLB",
    export_yup=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_image_format="AUTO",
    export_apply=False,
)
print("EXPORTED", ID, "height", round(height, 3), "tris", tris, "fwd", tuple(round(v, 2) for v in fwd))
