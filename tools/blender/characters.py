"""Character look-dev: pose a Rocketbox person naturally and render them in the game's rainy-night light.

Run:
  Blender --background --factory-startup --python tools/blender/characters.py -- <Avatar_Name> <out_dir> [pose]

Avatars come from assets-src/rocketbox/<Name>/ (Microsoft Rocketbox, MIT).
Writes <out_dir>/<Name>_full.png and <Name>_face.png.
"""
import bpy, sys, os, math, glob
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

# ---------- set: wet floor, dark tiled wall, fog ----------
def mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes["Principled BSDF"]

floor_m, nt, b = mat("wet_floor")
b.inputs["Base Color"].default_value = (0.018, 0.018, 0.02, 1)
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 1.6
noise.inputs["Detail"].default_value = 6
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.46, 0.56
ramp.color_ramp.elements[0].color = (0.02, 0.02, 0.02, 1)
ramp.color_ramp.elements[1].color = (0.42, 0.42, 0.42, 1)
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], b.inputs["Roughness"])
bump = nt.nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = 0.08
n2 = nt.nodes.new("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 40
nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
bpy.ops.mesh.primitive_plane_add(size=30, location=(center.x, center.y, 0))
bpy.context.object.data.materials.append(floor_m)

wall_m, nt, b = mat("tile_wall")
brick = nt.nodes.new("ShaderNodeTexBrick")
brick.inputs["Scale"].default_value = 22
brick.inputs["Color1"].default_value = (0.05, 0.055, 0.055, 1)
brick.inputs["Color2"].default_value = (0.04, 0.045, 0.045, 1)
brick.inputs["Mortar"].default_value = (0.012, 0.012, 0.012, 1)
brick.inputs["Mortar Size"].default_value = 0.006
brick.offset = 0.0
coord = nt.nodes.new("ShaderNodeTexCoord")
mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, 3.2, 1)
nt.links.new(coord.outputs["Object"], mp.inputs["Vector"])
nt.links.new(mp.outputs["Vector"], brick.inputs["Vector"])
nt.links.new(brick.outputs["Color"], b.inputs["Base Color"])
b.inputs["Roughness"].default_value = 0.18
wb = nt.nodes.new("ShaderNodeBump"); wb.inputs["Strength"].default_value = 0.3
nt.links.new(brick.outputs["Fac"], wb.inputs["Height"])
nt.links.new(wb.outputs["Normal"], b.inputs["Normal"])

back = center - fwd * 2.6
bpy.ops.mesh.primitive_plane_add(size=14, location=(back.x, back.y, 3))
w = bpy.context.object
w.rotation_euler = Vector((0, 0, 1)).rotation_difference(fwd).to_euler()
w.data.materials.append(wall_m)

# fog volume
bpy.ops.mesh.primitive_cube_add(size=1, location=(center.x, center.y, 3))
fog = bpy.context.object
fog.scale = (14, 14, 6)
fm = bpy.data.materials.new("fog"); fm.use_nodes = True
fn = fm.node_tree.nodes
fn.remove(fn["Principled BSDF"])
vs = fn.new("ShaderNodeVolumePrincipled")
vs.inputs["Density"].default_value = 0.012
vs.inputs["Anisotropy"].default_value = 0.45
fm.node_tree.links.new(vs.outputs["Volume"], fn["Material Output"].inputs["Volume"])
fog.data.materials.append(fm)
fog.visible_shadow = False

# world: near-black blue night
world = bpy.data.worlds.new("night"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.004, 0.006, 0.012, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0


def light(kind, loc, target, energy, color, size=0.3, spot=None):
    ld = bpy.data.lights.new(kind + "L", kind)
    ld.energy = energy
    ld.color = color
    if kind == "AREA":
        ld.size = size
    if kind == "SPOT":
        ld.spot_size = math.radians(spot or 50); ld.spot_blend = 0.6; ld.shadow_soft_size = size
    ob = bpy.data.objects.new(kind, ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    d = (target - Vector(loc)).normalized()
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return ob


L = lambda a, b, c: center + left * a + fwd * b + up * c
# warm copper pendant key, above and to camera-left, slightly in front
light("SPOT", L(0.7, 1.0, 3.0), face - up * 0.2, 1700, (1.0, 0.6, 0.3), size=0.1, spot=42)
# cold blue window rim from behind right
light("AREA", L(-1.3, -1.0, 2.2), face, 200, (0.38, 0.56, 1.0), size=0.9)
# red sign spill from behind left, low
light("AREA", L(1.8, -1.8, 1.0), center + up * 1.0, 160, (1.0, 0.12, 0.08), size=0.8)
# faint fill bounce from the floor puddle, cool
light("AREA", L(-0.6, 2.4, 0.3), face, 18, (0.55, 0.65, 1.0), size=2.0)

# ---------- render ----------
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"; prefs.get_devices()
    for d in prefs.devices: d.use = True
    scene.cycles.device = "GPU"
except Exception:
    pass
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.volume_step_rate = 4
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Punchy" if "AgX - Punchy" in [i.name for i in []] else "None"
scene.view_settings.exposure = 0.0
scene.render.film_transparent = False

cam_d = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_d)
scene.collection.objects.link(cam); scene.camera = cam
cam_d.dof.use_dof = True


def shoot(tag, lens, dist, look_at, yaw_deg, cam_h, fstop, res):
    cam_d.lens = lens
    d = (fwd * math.cos(math.radians(yaw_deg)) + left * math.sin(math.radians(yaw_deg))).normalized()
    cam.location = Vector((look_at.x, look_at.y, 0)) + d * dist + up * cam_h
    cam.rotation_euler = (look_at - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam_d.dof.focus_distance = (look_at - cam.location).length
    cam_d.dof.aperture_fstop = fstop
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT, f"{NAME}_{tag}.png")
    bpy.ops.render.render(write_still=True)


os.makedirs(OUT, exist_ok=True)
shoot("full", 50, 4.3, center + up * height * 0.52, 24, 1.15, 4.0, (900, 1350))
shoot("face", 85, 1.25, face, 22, face.z + 0.02, 2.2, (900, 1100))
print("DONE", NAME)
