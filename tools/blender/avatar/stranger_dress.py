"""The skywalk strangers: props, a brace reaction, the office worker's phone pose, and their look-dev stills.

Takes a stranger exported by tools/blender/export_character.py (Rocketbox person on the stand-in skeleton with
idle, walk, jog and reach) and adds:
  - props that ride on bones: the courier's square insulated delivery bag on his back, the technician's
    toolbag in his right hand, the office worker's phone in her left hand and laptop bag on her right shoulder,
  - a "react" clip for everyone (about 0.7 s: flinch, arms up over the head, knees give),
  - for the office worker a "phone" clip (idle with the left hand held at the ear),
then writes the GLB again and renders a full shot and a face shot on the shared stage.

The cleaner's trolley is a free-standing prop: public/props/cleaning_trolley.glb (made with --trolley).

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/stranger_dress.py -- <id> <render dir>
      tools/blender/avatar/bl.sh --python tools/blender/avatar/stranger_dress.py -- --trolley <render dir>
Env:  SAMPLES, NORENDER=1
"""
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, os.path.dirname(HERE))
PACK = os.path.join(ROOT, "assets-src", "reference", "Hairline - Blender References")
argv = sys.argv[sys.argv.index("--") + 1:]


def mat(name, rgb, rough=0.6, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = 2.0
    return m


def box(name, size, m, bevel=0.01, segs=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, affect="EDGES", profile=0.5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def tube(name, pts, r, m, seg=8):
    """A round handle or strap along a polyline."""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = t.orthogonal().normalized()
        b = t.cross(a)
        rings.append([bm.verts.new(p + (a * math.cos(k / seg * 6.283) + b * math.sin(k / seg * 6.283)) * r) for k in range(seg)])
    for i in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def to_bone(obj, rig, bone, world_matrix):
    """Fix obj to a bone as a skinned mesh (every vertex fully on that bone), placed at world_matrix in the
    rig's rest pose. Skinned rather than bone-parented: the glTF exporter keeps skinned meshes exactly."""
    obj.matrix_world = world_matrix
    bpy.context.view_layer.update()
    obj.data.transform(obj.matrix_world)            # world coordinates in the mesh itself
    obj.matrix_world = Matrix.Identity(4)
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    g = obj.vertex_groups.new(name=bone)
    g.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    m = obj.modifiers.new("Armature", "ARMATURE")
    m.object = rig


def frame_of(rig, bone):
    return rig.matrix_world @ rig.pose.bones[bone].matrix


# ---------------------------------------------------------------- props
def courier_bag(rig):
    """A square insulated delivery backpack, about 40 x 26 x 44 cm, on the upper back."""
    shell = mat("insulated_bag", (0.03, 0.035, 0.03), rough=0.55)
    trim = mat("bag_reflective", (0.35, 0.36, 0.38), rough=0.25, metal=0.3)
    body = box("courier_bag", (0.40, 0.26, 0.44), shell, bevel=0.035, segs=4)
    lid = box("courier_bag_lid", (0.405, 0.265, 0.03), trim, bevel=0.01, segs=2)
    lid.location = (0, 0, 0.16)
    band = box("courier_bag_band", (0.406, 0.266, 0.02), trim, bevel=0.005, segs=1)
    band.location = (0, 0, -0.12)
    strapm = mat("bag_strap", (0.02, 0.02, 0.02), rough=0.7)
    s1 = tube("strap_l", [Vector((0.09, -0.13, 0.17)), Vector((0.1, -0.2, 0.22)), Vector((0.11, -0.33, 0.12)), Vector((0.1, -0.31, -0.12)), Vector((0.08, -0.14, -0.15))], 0.012, strapm)
    s2 = tube("strap_r", [Vector((-0.09, -0.13, 0.17)), Vector((-0.1, -0.2, 0.22)), Vector((-0.11, -0.33, 0.12)), Vector((-0.1, -0.31, -0.12)), Vector((-0.08, -0.14, -0.15))], 0.012, strapm)
    for o in (lid, band):
        o.location = Vector(o.location)
    bag = join([body, lid, band, s1, s2], "courier_bag")
    ch = rig.matrix_world @ rig.pose.bones["Bip01 Spine2"].head
    M = Matrix.Translation(ch + Vector((0, 0.27, -0.02)))
    to_bone(bag, rig, "Bip01 Spine2", M)
    return [bag]


def toolbag(rig):
    """A canvas tool bag with a tube frame handle, held in the right hand."""
    canvas = mat("toolbag_canvas", (0.10, 0.07, 0.035), rough=0.85)
    steel = mat("toolbag_frame", (0.35, 0.35, 0.36), rough=0.35, metal=1.0)
    bag = box("toolbag", (0.42, 0.20, 0.22), canvas, bevel=0.03, segs=3)
    handle = tube("toolbag_handle", [Vector((-0.19, 0, 0.1)), Vector((-0.17, 0, 0.2)), Vector((0.17, 0, 0.2)), Vector((0.19, 0, 0.1))], 0.012, steel)
    tb = join([bag, handle], "toolbag")
    hand = rig.matrix_world @ rig.pose.bones["Bip01 R Hand"].head
    M = Matrix.Translation(hand + Vector((0, 0, -0.23)))
    to_bone(tb, rig, "Bip01 R Hand", M)
    return [tb]


def office_kit(rig):
    """A phone in the left hand and a laptop bag on the right shoulder."""
    glass = mat("phone_glass", (0.01, 0.01, 0.012), rough=0.08, emit=(0.05, 0.07, 0.09))
    phone = box("phone", (0.072, 0.008, 0.15), glass, bevel=0.006, segs=2)
    hand = rig.matrix_world @ rig.pose.bones["Bip01 L Hand"].head
    M = Matrix.Translation(hand + Vector((0.01, -0.03, -0.05)))
    to_bone(phone, rig, "Bip01 L Hand", M)
    nylon = mat("laptop_bag", (0.025, 0.027, 0.032), rough=0.6)
    bag = box("laptop_bag", (0.40, 0.09, 0.30), nylon, bevel=0.02, segs=3)
    sh = rig.matrix_world @ rig.pose.bones["Bip01 R UpperArm"].head
    hip = rig.matrix_world @ rig.pose.bones["Bip01 R Thigh"].head
    strap = tube("laptop_strap", [sh + Vector((0.01, 0.0, 0.06)), sh + Vector((0.04, -0.06, 0.0)), hip + Vector((-0.12, -0.02, 0.12))], 0.008, nylon)
    bag.matrix_world = Matrix.Translation(hip + Vector((-0.16, 0.0, 0.0)))
    bpy.context.view_layer.update()
    for o in (bag, strap):
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
    kit = join([bag, strap], "laptop_bag")
    to_bone(kit, rig, "Bip01 Pelvis", Matrix.Identity(4))
    return [phone, kit]


def trolley():
    """A janitor's cart: a frame on four castors, a grey bin bag hoop, a mop bucket with a wringer, a caddy."""
    yellow = mat("cart_yellow", (0.75, 0.42, 0.02), rough=0.5)
    grey = mat("cart_grey", (0.08, 0.085, 0.09), rough=0.6)
    steel = mat("cart_steel", (0.5, 0.5, 0.52), rough=0.3, metal=1.0)
    bagm = mat("bin_bag", (0.01, 0.01, 0.012), rough=0.25)
    parts = []
    base = box("cart_base", (0.95, 0.45, 0.06), grey, bevel=0.01)
    base.location = (0, 0, 0.14)
    parts.append(base)
    for x in (-0.42, 0.42):
        for y in (-0.18, 0.18):
            c = box("castor", (0.06, 0.06, 0.09), grey, bevel=0.02)
            c.location = (x, y, 0.05)
            parts.append(c)
    shelf = box("cart_shelf", (0.5, 0.42, 0.03), grey, bevel=0.008)
    shelf.location = (0.2, 0, 0.62)
    parts.append(shelf)
    for x in (-0.05, 0.45):
        for y in (-0.19, 0.19):
            parts.append(tube("post", [Vector((x, y, 0.16)), Vector((x, y, 0.95))], 0.012, steel))
    parts.append(tube("push_bar", [Vector((0.45, -0.19, 0.95)), Vector((0.47, -0.19, 1.0)), Vector((0.47, 0.19, 1.0)), Vector((0.45, 0.19, 0.95))], 0.016, steel))
    bucket = box("mop_bucket", (0.36, 0.30, 0.28), yellow, bevel=0.03)
    bucket.location = (-0.27, 0, 0.32)
    parts.append(bucket)
    wringer = box("wringer", (0.18, 0.26, 0.12), grey, bevel=0.02)
    wringer.location = (-0.33, 0, 0.5)
    parts.append(wringer)
    parts.append(tube("mop_handle", [Vector((-0.25, 0.05, 0.4)), Vector((-0.2, 0.08, 1.35))], 0.013, steel))
    hoop = box("bin_bag", (0.34, 0.36, 0.5), bagm, bevel=0.06, segs=4)
    hoop.location = (0.2, 0, 0.9) if False else (0.2, 0, 0.92)
    parts.append(hoop)
    caddy = box("caddy", (0.3, 0.2, 0.14), yellow, bevel=0.02)
    caddy.location = (0.2, 0, 0.71)
    parts.append(caddy)
    bpy.context.view_layer.update()
    for o in parts:
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
    return join(parts, "cleaning_trolley")


# ---------------------------------------------------------------- clips
def key_pose(rig, act_name, frames, base_action, posefn, frame_in_base=1):
    """A new clip: the base action's pose at frame_in_base, then posefn(rig, t) applied per frame."""
    sc = bpy.context.scene
    ad = rig.animation_data
    base = bpy.data.actions[base_action]
    ad.action = base
    if hasattr(ad, "action_slot") and base.slots:
        ad.action_slot = base.slots[0]
    sc.frame_set(frame_in_base)
    start = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
    act = bpy.data.actions.new(act_name)
    ad.action = act
    for f in frames:
        for pb in rig.pose.bones:
            pb.matrix_basis = start[pb.name]
        bpy.context.view_layer.update()
        posefn(rig, f)
        for pb in rig.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.keyframe_insert("rotation_quaternion", frame=f[0])
            if pb.name == "Bip01 Pelvis":
                pb.keyframe_insert("location", frame=f[0])
    ad.action = None
    return act


def turn(rig, name, deg, axis):
    pb = rig.pose.bones[name]
    h = rig.matrix_world @ pb.head
    W = rig.matrix_world @ pb.matrix
    pb.matrix = rig.matrix_world.inverted() @ (Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ W)
    bpy.context.view_layer.update()


def aim(rig, name, child, d):
    pb = rig.pose.bones[name]
    h = rig.matrix_world @ pb.head
    c = rig.matrix_world @ rig.pose.bones[child].head
    q = (c - h).rotation_difference(d.normalized())
    W = rig.matrix_world @ pb.matrix
    pb.matrix = rig.matrix_world.inverted() @ (Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ W)
    bpy.context.view_layer.update()


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def react_pose(rig, f):
    """Flinch: shoulders up, head down and away, forearms up over the head, knees give. Facing -Y."""
    t = f[1]
    e = math.sin(min(1.0, t / 0.45) * math.pi / 2)          # fast in, held
    turn(rig, "Bip01 Spine1", 12 * e, X)
    turn(rig, "Bip01 Spine2", 10 * e, X)
    turn(rig, "Bip01 Head", 18 * e, X)
    turn(rig, "Bip01 Head", 15 * e, Z)
    for s, sg in (("L", 1), ("R", -1)):
        up = Vector((sg * 0.25, -0.55, 0.8)).lerp(Vector((sg * 0.35, 0.0, -1.0)), 1 - e)
        aim(rig, f"Bip01 {s} UpperArm", f"Bip01 {s} Forearm", up)
        fore = Vector((-sg * 0.8, -0.3, 0.35)).lerp(Vector((sg * 0.1, -0.1, -1.0)), 1 - e)
        aim(rig, f"Bip01 {s} Forearm", f"Bip01 {s} Hand", fore)
        turn(rig, f"Bip01 {s} Thigh", -14 * e, X)
        turn(rig, f"Bip01 {s} Calf", 26 * e, X)
    pel = rig.pose.bones["Bip01 Pelvis"]
    pel.location = pel.location + Vector((0, 0, 0)) if False else pel.location
    rig.pose.bones["Bip01 Pelvis"].matrix = Matrix.Translation(Vector((0, 0, -0.07 * e))) @ rig.pose.bones["Bip01 Pelvis"].matrix if False else rig.pose.bones["Bip01 Pelvis"].matrix
    bpy.context.view_layer.update()


def phone_pose(rig, f):
    """Left hand at the left ear, elbow out and down; head tips toward it a little."""
    up = Vector((0.55, 0.1, -0.25))
    aim(rig, "Bip01 L UpperArm", "Bip01 L Forearm", up)
    ear = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head + Vector((0.08, -0.02, 0.08))
    el = rig.matrix_world @ rig.pose.bones["Bip01 L Forearm"].head
    aim(rig, "Bip01 L Forearm", "Bip01 L Hand", ear - el)
    turn(rig, "Bip01 Head", 6, Y)


def main():
    out_dir = os.path.abspath(argv[-1])
    os.makedirs(out_dir, exist_ok=True)
    if argv[0] == "--trolley":
        bpy.ops.wm.read_factory_settings(use_empty=True)
        t = trolley()
        os.makedirs(os.path.join(ROOT, "public", "props"), exist_ok=True)
        bpy.ops.object.select_all(action="DESELECT")
        t.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, "public", "props", "cleaning_trolley.glb"), export_format="GLB", use_selection=True, export_yup=True)
        print("TROLLEY", sum(len(p.vertices) - 2 for p in t.data.polygons), "tris")
        return
    ID = argv[0]
    path = os.path.join(ROOT, "public", "characters", ID + ".glb")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    sc = bpy.context.scene
    rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    ad = rig.animation_data or rig.animation_data_create()
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    ad.action = None
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    props = []
    if "courier" in ID:
        props = courier_bag(rig)
    elif "technician" in ID:
        props = toolbag(rig)
    elif "office" in ID:
        props = office_kit(rig)
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
    fps = sc.render.fps
    frames = [(1 + i, i / fps) for i in range(int(0.7 * fps) + 1)]
    key_pose(rig, "react", frames, "idle", react_pose)
    if "office" in ID:
        key_pose(rig, "phone", [(1, 0.0), (40, 1.6)], "idle", phone_pose)
    # re-export with every clip on its own NLA track
    clips = [a for a in bpy.data.actions if a.name.split(".")[0] in ("idle", "walk", "jog", "reach", "react", "phone")]
    for a in clips:
        tr = ad.nla_tracks.new()
        tr.name = a.name.split(".")[0]
        st = tr.strips.new(tr.name, int(a.frame_range[0]), a)
        st.name = tr.name
    ad.action = None
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in bpy.data.objects:
        o.select_set(o == rig or o in meshes)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_animations=True,
                              export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_image_format="JPEG", export_jpeg_quality=85)
    print("STRANGER", ID, "clips", sorted(t.name for t in ad.nla_tracks), "props", [p.name for p in props])
    if os.environ.get("NORENDER"):
        return
    # still: idle frame (the office worker on the phone), then the stage
    for t in ad.nla_tracks:
        t.mute = True
    still = bpy.data.actions.get("phone") or [a for a in bpy.data.actions if a.name.startswith("idle")][0]
    ad.action = still
    if hasattr(ad, "action_slot") and still.slots:
        ad.action_slot = still.slots[0]
    sc.frame_set(30 if still.name == "phone" else 60)
    bpy.context.view_layer.update()
    from charlook import stage
    head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
    fwd = Vector((0, 1, 0))       # glTF import: the character faces +Y in Blender
    left = Vector((-1, 0, 0))
    stage(sc, Vector((0, 0, 0)), fwd, left, head + Z * 0.08 + fwd * 0.03, 1.75, out_dir, ID, int(os.environ.get("SAMPLES", "64")),
          key=0.3, look="AgX - Punchy")


main()
