"""Character look-dev: pose a Rocketbox person naturally and render them in the game's rainy-night light.

Run:
  Blender --background --factory-startup --python tools/blender/characters.py -- <Avatar_Name> <out_dir> [pose]

Avatars come from assets-src/rocketbox/<Name>/ (Microsoft Rocketbox, MIT).
Writes <out_dir>/<Name>_full.png and <Name>_face.png.
"""
import bpy, sys, os, math, glob
sys.path.insert(0, os.path.dirname(__file__))
from charlook import stage
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1:]
NAME, OUT = argv[0], argv[1]
POSE = argv[2] if len(argv) > 2 else "relaxed"
SAMPLES = int(os.environ.get("SAMPLES", "160"))
SRC = os.path.join(ROOT, "assets-src", "rocketbox", NAME)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- import and fix textures ----------
bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, "Export", NAME + ".fbx"))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
texdir = os.path.join(SRC, "Textures")
for img in bpy.data.images:
    fn = os.path.basename(img.filepath.replace("\\", "/"))
    cand = os.path.join(texdir, fn)
    if os.path.exists(cand):
        img.filepath = cand
        img.reload()

for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        continue
    texs = [n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image]
    for t in texs:
        f = t.image.filepath.lower()
        if "normal" in f or "specular" in f:
            t.image.colorspace_settings.name = "Non-Color"
    spec = next((t for t in texs if "specular" in t.image.filepath.lower()), None)
    # Rocketbox specular maps are glossiness-like: drive roughness from them, skin stays soft.
    for l in list(nt.links):
        if l.to_node == bsdf and l.to_socket.name in ("Specular IOR Level", "Specular", "Roughness"):
            nt.links.remove(l)
    if spec:
        inv = nt.nodes.new("ShaderNodeMapRange")
        inv.inputs[1].default_value, inv.inputs[2].default_value = 0.0, 1.0
        inv.inputs[3].default_value, inv.inputs[4].default_value = 0.78, 0.38
        nt.links.new(spec.outputs["Color"], inv.inputs[0])
        nt.links.new(inv.outputs[0], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.6
    if "head" in m.name.lower():
        # subsurface for skin
        bsdf.inputs["Subsurface Weight"].default_value = 0.12
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
        bsdf.inputs["Subsurface Scale"].default_value = 0.01
    opa = next((t for t in texs if "opacity" in t.image.filepath.lower()), None)
    base = next((t for t in texs if "color" in t.image.filepath.lower() and t is not opa), None)
    if opa is None and "opacity" in m.name.lower():
        # hair cards / lashes: find an opacity map by prefix
        hits = glob.glob(os.path.join(texdir, "*opacity*"))
        if hits:
            opa = nt.nodes.new("ShaderNodeTexImage")
            opa.image = bpy.data.images.load(hits[0])
            opa.image.colorspace_settings.name = "Non-Color"
    if opa:
        nt.links.new(opa.outputs["Color"], bsdf.inputs["Alpha"])
        m.blend_method = "HASHED" if hasattr(m, "blend_method") else None
    elif base and base.image and base.image.depth == 32 and "hair" in m.name.lower():
        nt.links.new(base.outputs["Alpha"], bsdf.inputs["Alpha"])

for o in meshes:
    for p in o.data.polygons:
        p.use_smooth = True

# ---------- pose ----------
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
P = arm.pose.bones
W = arm.matrix_world
Winv3 = W.inverted().to_3x3()


def upd():
    bpy.context.view_layer.update()


def wpos(pb, tail=False):
    return W @ (pb.tail if tail else pb.head)


upd()
head = P["Bip01 Head"]
eyes = (wpos(P["Bip01 LEye"]) + wpos(P["Bip01 REye"])) / 2
fwd = eyes - wpos(head)
fwd.z = 0
fwd.normalize()
up = Vector((0, 0, 1))
left = (wpos(P["Bip01 L UpperArm"]) - wpos(P["Bip01 R UpperArm"]))
left.z = 0
left.normalize()


CHILD = {}
for s_ in ("L", "R"):
    CHILD.update({f"Bip01 {s_} UpperArm": f"Bip01 {s_} Forearm", f"Bip01 {s_} Forearm": f"Bip01 {s_} Hand",
                  f"Bip01 {s_} Hand": f"Bip01 {s_} Finger2", f"Bip01 {s_} Thigh": f"Bip01 {s_} Calf",
                  f"Bip01 {s_} Calf": f"Bip01 {s_} Foot", f"Bip01 {s_} Foot": f"Bip01 {s_} Toe0"})


def aim(name, d_world, roll_deg=0.0):
    """Rotate a pose bone so it points along a world direction, keeping its head in place."""
    upd()
    pb = P[name]
    d = (Winv3 @ d_world).normalized()
    ch = CHILD.get(name)
    cur = ((P[ch].head if ch else pb.tail) - pb.head).normalized()
    q = cur.rotation_difference(d)
    M = pb.matrix.copy()
    loc = M.translation.copy()
    R = q.to_matrix().to_4x4()
    if roll_deg:
        R = Matrix.Rotation(math.radians(roll_deg), 4, d) @ R
    N = R @ M
    N.translation = loc
    pb.matrix = N
    upd()


def dirv(side, out, fw, down):
    s = left if side == "L" else -left
    return (s * out + fwd * fw - up * down).normalized()


def turn(name, deg, axis=None):
    upd()
    pb = P[name]
    ax = (Winv3 @ (axis or up)).normalized()
    M = pb.matrix.copy()
    loc = M.translation.copy()
    N = Matrix.Rotation(math.radians(deg), 4, ax) @ M
    N.translation = loc
    pb.matrix = N
    upd()


def curl(side, amt):
    for f in range(0, 5):
        for seg in ("", "1", "2"):
            n = f"Bip01 {side} Finger{f}{seg}"
            if n in P and f > 0:
                pb = P[n]
                pb.rotation_mode = "XYZ"
                pb.rotation_euler.z += math.radians(amt * (1.0 if seg == "" else 1.3))
    upd()


poses = {
    # out, forward, down for upper arm / forearm / hand per side
    "relaxed": dict(
        L=((0.14, 0.02, 1), (0.06, 0.28, 1), (0.02, 0.18, 1)),
        R=((0.16, -0.02, 1), (0.05, 0.22, 1), (0.0, 0.12, 1)),
        hip_turn=-6, chest_turn=4, head_turn=8, head_tilt=5, knee="L",
    ),
}
pz = poses.get(POSE, poses["relaxed"])
for side in ("L", "R"):
    ua, fa, ha = pz[side]
    aim(f"Bip01 {side} UpperArm", dirv(side, *ua))
    aim(f"Bip01 {side} Forearm", dirv(side, *fa))
    aim(f"Bip01 {side} Hand", dirv(side, *ha))
    curl(side, 14)

# weight shift: relaxed knee, pelvis and chest counter-turn, head toward camera
k = pz["knee"]
aim(f"Bip01 {k} Thigh", (-up + fwd * 0.10 + (left if k == 'L' else -left) * 0.03).normalized())
aim(f"Bip01 {k} Calf", (-up - fwd * 0.04).normalized())
aim(f"Bip01 {k} Foot", (fwd * 0.6 - up * 0.8 + (left if k == 'L' else -left) * 0.25).normalized())
turn("Bip01 Pelvis", pz["hip_turn"])
turn("Bip01 Spine2", pz["chest_turn"])
turn("Bip01 Head", pz["head_turn"])
turn("Bip01 Head", pz["head_tilt"], axis=left)
bpy.ops.object.mode_set(mode="OBJECT")
upd()

# ground the feet
zmin = min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
arm.location.z -= zmin
upd()
height = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
center = Vector((sum((o.matrix_world @ Vector(c)).x for o in meshes for c in o.bound_box) / (8 * len(meshes)),
                 sum((o.matrix_world @ Vector(c)).y for o in meshes for c in o.bound_box) / (8 * len(meshes)), 0))
face = wpos(P["Bip01 Head"]) * 0.5 + eyes * 0.5

stage(scene, center, fwd, left, face, height, OUT, NAME, SAMPLES)
