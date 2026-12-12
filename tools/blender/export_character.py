"""Export a Rocketbox person as a game GLB with in-place clips (idle, walk, jog, reach, jump).

Run:
  Blender --background --factory-startup --python tools/blender/export_character.py -- <Avatar_Name> <id> [m|f]

Writes public/characters/<id>.glb (mesh + skeleton + clips) following the contract in src/engine/actor.js:
Y up, facing +Z, feet at the origin, metres, textures at their source size, clips in place.
Each clip keeps the body's own motion from the capture (the rise and fall of the hips, their turn and tilt, the
lean of the whole body); only the travel is taken out, so the person walks on the spot with flat feet.
Clips start at time 0 and end on the pose they started on, so a loop has no held frame at the seam.
Set IDLE_CLIP, WALK_CLIP or JOG_CLIP=<clip name> to choose the clips (defaults: <sex>_idle_neutral_01,
<sex>_walk_neutral_01, <sex>_run_slow_01), and EXTRA_CLIPS=name=clip,name=clip to add more.
Rocketbox avatars and animations: Microsoft Rocketbox, MIT licence.
"""
import bpy, sys, os, math
from mathutils import Vector, Matrix, Quaternion

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:]
NAME, ID = argv[0], argv[1]
SEX = argv[2] if len(argv) > 2 else ("f" if NAME.startswith("Female") else "m")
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


def leg_length(ob):
    """Thigh plus calf, in metres, from the rest pose."""
    W, b = ob.matrix_world, ob.data.bones
    hip, knee, ankle = (W @ b[n].head_local for n in ("Bip01 L Thigh", "Bip01 L Calf", "Bip01 L Foot"))
    return (knee - hip).length + (ankle - knee).length


REST_HIPS = arm.matrix_world @ arm.data.bones["Bip01 Pelvis"].head_local
REST_ANKLE = (arm.matrix_world @ arm.data.bones["Bip01 L Foot"].head_local).z


def import_clip(fname, clip):
    """Retarget a Rocketbox clip by matching world rotations bone by bone, then bake it in place.

    In these files the armature object is the Biped's centre of mass. It carries the travel, and also the body's own
    motion: the rise and fall of the hips with each step, their turn and tilt, and the lean of the whole body.
    Dropping all of it (as this script once did) leaves a person who glides at one height with the legs pedalling
    under a stiff, tipped trunk. So only the travel is taken out: the straight line from the first frame to the last.
    The hips keep the rest of their path, scaled to this avatar's legs and set at the height that puts a planted
    foot flat on the floor, and the object keeps its rotation.
    """
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(ANIMS, fname + ".fbx"))
    new = set(bpy.data.objects) - before
    src = next(o for o in new if o.type == "ARMATURE")
    act = src.animation_data.action
    for o in new:
        if o is not src:
            bpy.data.objects.remove(o, do_unlink=True)
    f0, f1 = map(int, act.frame_range)
    # where the capture's hips and ankles are on every frame
    SP = src.pose.bones
    hips, ankles = [], []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        Ws = src.matrix_world.copy()
        hips.append(Ws @ SP["Bip01 Pelvis"].head)
        ankles += [(Ws @ SP["Bip01 L Foot"].head).z, (Ws @ SP["Bip01 R Foot"].head).z]
    k = leg_length(arm) / leg_length(src)
    planted = min(ankles)                       # the capture's ankle height with the foot flat on its floor
    n = max(1, len(hips) - 1)
    travel = hips[-1] - hips[0]; travel.z = 0
    flat = [h - hips[0] - travel * (i / n) for i, h in enumerate(hips)]   # the path of the hips with the travel out
    mx = sum(p.x for p in flat[:n]) / n; my = sum(p.y for p in flat[:n]) / n
    path = [Vector((REST_HIPS.x + k * (p.x - mx), REST_HIPS.y + k * (p.y - my), REST_ANKLE + k * (h.z - planted)))
            for p, h in zip(flat, hips)]
    fcs, _ = fcurves(act)
    for fc in list(fcs):
        if fc.data_path == "location":
            remove_fc(act, fc)
    for i, f in enumerate(range(f0, f1 + 1)):
        src.location = path[i]
        src.keyframe_insert("location", frame=f)
    fcs, _ = fcurves(act)
    for fc in fcs:
        if fc.data_path == "location":
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    CLIP_INFO[clip] = {"file": fname, "seconds": round((f1 - f0) / scene.render.fps, 4), "stride": round(travel.length * k, 4),
                       "leg_scale": round(k, 4), "hips_rise": round(k * (max(h.z for h in hips) - min(h.z for h in hips)), 4)}
    fcs, _ = fcurves(act)
    for fc in fcs:  # remove travel left on the pelvis so loops stay in place
        if fc.data_path == 'pose.bones["Bip01 Pelvis"].location':
            k_ = fc.keyframe_points
            if len(k_) > 2:
                a_, b_ = k_[0].co.copy(), k_[-1].co.copy()
                if abs(b_[1] - a_[1]) > 5:
                    slope = (b_[1] - a_[1]) / max(b_[0] - a_[0], 1e-6)
                    for p in k_:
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
    ofcs, _ = fcurves(out)
    for fc in ofcs:  # start at frame 0: a clip that starts later is held on its first pose until then, every loop
        for kp in fc.keyframe_points:
            kp.co[0] -= f0; kp.handle_left[0] -= f0; kp.handle_right[0] -= f0
        fc.update()
    out.use_fake_user = True
    arm.animation_data.action = None
    for pb, c in cons:
        pb.constraints.remove(c)
    bpy.data.objects.remove(src, do_unlink=True)
    bpy.data.actions.remove(act)
    return out


CLIP_INFO = {}
clips = {
    "idle": import_clip(os.environ.get("IDLE_CLIP") or f"{SEX}_idle_neutral_01", "idle"),
    "walk": import_clip(os.environ.get("WALK_CLIP") or f"{SEX}_walk_neutral_01", "walk"),
    "jog": import_clip(os.environ.get("JOG_CLIP") or f"{SEX}_run_slow_01", "jog"),
}
for spec in filter(None, os.environ.get("EXTRA_CLIPS", "").split(",")):
    nm, fn = spec.split("=")
    clips[nm] = import_clip(fn, nm)

# reach: from the idle's first frame, lift the right arm forward to chest height and back (0.6 s)
bpy.context.view_layer.objects.active = arm
arm.animation_data_create()
arm.animation_data.action = clips["idle"]
if hasattr(arm.animation_data, "action_slot") and clips["idle"].slots:
    arm.animation_data.action_slot = clips["idle"].slots[0]
scene.frame_set(0)
bpy.ops.object.mode_set(mode="POSE")
P = arm.pose.bones
W = arm.matrix_world
Winv3 = W.inverted().to_3x3()


def upd():
    bpy.context.view_layer.update()


upd()
eyes = (W @ P["Bip01 LEye"].head + W @ P["Bip01 REye"].head) / 2
fwd = eyes - W @ P["Bip01 Head"].head
fwd.z = 0
fwd.normalize()
up = Vector((0, 0, 1))
left = W @ P["Bip01 L UpperArm"].head - W @ P["Bip01 R UpperArm"].head
left.z = 0
left.normalize()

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


key_all(0)
key_all(18)
CHILD = {"Bip01 R UpperArm": "Bip01 R Forearm", "Bip01 R Forearm": "Bip01 R Hand", "Bip01 R Hand": "Bip01 R Finger2"}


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
    P[n].keyframe_insert("rotation_quaternion", frame=8)
    P[n].keyframe_insert("rotation_quaternion", frame=11)
clips["reach"] = reach

# jump: keyed by hand from the idle's first frame. In place: the game lifts the body, the clip only shapes it.
#   0.00 s  standing
#   0.07 s  push off: legs straight, up on the toes, arms still down (they lag behind the body)
#   0.20 to 0.47 s  in the air: one knee drawn up, the other leg trailing, feet hanging, elbows out and bent
#   0.57 s  legs reach down for the floor
#   0.67 s  landing: knees and hips give (the hips drop to keep the feet where they stood), the trunk tips
#           forward, arms out for balance
#   0.90 s  standing again
arm.animation_data.action = None
jump = bpy.data.actions.new("jump")
jump.use_fake_user = True
arm.animation_data.action = jump


def to_base():
    for pb in P:
        pb.rotation_mode = "QUATERNION"
        pb.location, pb.rotation_quaternion = base[pb.name]
    upd()


LEGS = {"Bip01 L Thigh": "Bip01 L Calf", "Bip01 L Calf": "Bip01 L Foot", "Bip01 L Foot": "Bip01 L Toe0",
        "Bip01 R Thigh": "Bip01 R Calf", "Bip01 R Calf": "Bip01 R Foot", "Bip01 R Foot": "Bip01 R Toe0",
        "Bip01 Spine": "Bip01 Spine1", "Bip01 L UpperArm": "Bip01 L Forearm", "Bip01 L Forearm": "Bip01 L Hand"}
CHILD.update(LEGS)
to_base()
BASE_DIR = {n: ((W @ P[c].head) - (W @ P[n].head)).normalized() for n, c in CHILD.items()}
BASE_ANKLES = [(W @ P["Bip01 L Foot"].head).copy(), (W @ P["Bip01 R Foot"].head).copy()]
down = -up


def swing(v, deg):
    """Turn a direction in the body's fore-and-aft plane: a hanging limb goes forward for a positive angle."""
    return Quaternion(left, -math.radians(deg)) @ v


assert swing(down, 20).dot(fwd) > 0.3, "swing turns the wrong way"


def jump_pose(lean=0, thigh=(0, 0), knee=(0, 0), toes=(0, 0), arm_fwd=0, arm_out=0, elbow=0, plant=False):
    to_base()
    if lean:
        aim("Bip01 Spine", swing(BASE_DIR["Bip01 Spine"], -lean))
    for i, s_ in enumerate("LR"):
        t, k_, f = thigh[i], knee[i], toes[i]
        aim(f"Bip01 {s_} Thigh", swing(BASE_DIR[f"Bip01 {s_} Thigh"], t))
        aim(f"Bip01 {s_} Calf", swing(BASE_DIR[f"Bip01 {s_} Calf"], t - k_))
        aim(f"Bip01 {s_} Foot", swing(BASE_DIR[f"Bip01 {s_} Foot"], -f))   # a flat foot stays flat whatever the leg does
        side = left if s_ == "L" else -left
        if arm_fwd or arm_out or elbow:
            d = (swing(down, arm_fwd) * math.cos(math.radians(arm_out)) + side * math.sin(math.radians(arm_out))).normalized()
            aim(f"Bip01 {s_} UpperArm", d)
            aim(f"Bip01 {s_} Forearm", (swing(d, elbow) * 0.94 - side * 0.06).normalized())
    if plant:   # feet back where they stood: the hips come down (and a little back) by what the bent legs gave up
        upd()
        now = [W @ P["Bip01 L Foot"].head, W @ P["Bip01 R Foot"].head]
        off = ((BASE_ANKLES[0] - now[0]) + (BASE_ANKLES[1] - now[1])) / 2
        M = P["Bip01 Pelvis"].matrix.copy()
        M.translation = M.translation + Winv3 @ off
        P["Bip01 Pelvis"].matrix = M
    upd()


jump_pose(); key_all(0)
jump_pose(lean=4, thigh=(-4, -6), knee=(4, 6), toes=(24, 28), arm_fwd=-4, arm_out=9, elbow=22); key_all(2)
jump_pose(lean=6, thigh=(36, 12), knee=(62, 46), toes=(18, 22), arm_fwd=6, arm_out=20, elbow=46); key_all(6)
jump_pose(lean=5, thigh=(48, 16), knee=(82, 64), toes=(20, 26), arm_fwd=10, arm_out=28, elbow=62); key_all(10)
jump_pose(lean=4, thigh=(36, 14), knee=(58, 46), toes=(16, 20), arm_fwd=8, arm_out=32, elbow=58); key_all(14)
jump_pose(lean=6, thigh=(14, 8), knee=(18, 14), toes=(10, 12), arm_fwd=6, arm_out=28, elbow=46); key_all(17)
jump_pose(lean=14, thigh=(34, 30), knee=(66, 60), arm_fwd=12, arm_out=20, elbow=50, plant=True); key_all(20)
jump_pose(lean=6, thigh=(14, 12), knee=(26, 22), arm_fwd=5, arm_out=10, elbow=26, plant=True); key_all(23)
jump_pose(); key_all(27)
bpy.ops.object.mode_set(mode="OBJECT")
clips["jump"] = jump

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

# the true ground covered by one cycle of each travelling clip, in metres for this avatar, written into the file
# (scene extras): the game reads it as userData.stride and sets the step rate from it, so the feet do not slide
scene["stride"] = {name: info["stride"] for name, info in CLIP_INFO.items() if info["stride"] > 0.3}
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
    export_extras=True,
)
print("EXPORTED", ID, "height", round(height, 3), "tris", tris, "fwd", tuple(round(v, 2) for v in fwd))
print("CLIPS", ID, CLIP_INFO)
