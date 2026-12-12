"""Render people walking or jogging together on the shared night stage (tools/blender/charlook.py: wet floor, tiled
wall, fog, copper key, blue rim, red spill) with Cycles, from their game files as they are, so the walks can be judged
in a realistic light before they go in the game. Each person plays a clip of the file (walk, stroll or jog) and travels
at one speed for the group; each clip plays at the rate that keeps its feet on the ground at that speed (as the game's
Actor does), with its step cycle started at a different point per person. The camera stands ahead of the group to one
side and pans to follow it.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/walk_render.py -- <out folder> <gait> <file.glb>[@side,ahead] ...
      side and ahead (metres) place a person across and along the walking line; the default spreads them a metre apart.
Env:  SECONDS (2.5), SPEED (m/s; default the group's mean, a walk kept to 1.3..1.55), SAMPLES (48), RES (1280x720),
      FROM, TO (frames, to split a shot between two jobs), LENS (35), CAM (camera distance from the line, 3.4), EXPOSURE (0.6), FILL (60 W),
      AHEAD (camera ahead of the line's middle, 5.0), PREVIEW=1 (one frame at the middle, for framing),
      MODE (three: from ahead and to one side, panning; side: square to the line, travelling with the group),
      FSTOP (4), SHUTTER (0.3 of a frame), WALL_ROUGH (0.55)
Frames go to <out folder>/NNNN.jpg.
"""
import bpy, sys, os, json, math, struct
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from charlook import stage  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, GAIT, PEOPLE = os.path.abspath(argv[0]), argv[1], argv[2:]
FPS = 30
SECONDS = float(os.environ.get("SECONDS", "2.5"))
N = int(round(SECONDS * FPS))
UP = Vector((0, 0, 1))


def gait_info(path):
    """the clip speeds the file carries in its scene extras (tools/glb/set_clips.py)"""
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    return j["scenes"][j.get("scene", 0)].get("extras", {}).get("gait", {})


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS

people = []
for i, arg in enumerate(PEOPLE):
    path, _, place = arg.partition("@")
    path = os.path.abspath(path)
    side, ahead = (float(x) for x in place.split(",")) if place else ((i - (len(PEOPLE) - 1) / 2.0) * 0.95, 0.3 * (-1) ** i)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    ad = arm.animation_data or arm.animation_data_create()
    act = None
    for t in ad.nla_tracks:
        for s in t.strips:
            if t.name == GAIT or (s.action and s.action.name.split(".")[0] == GAIT): act = act or s.action
    if act is None:
        act = next((a for a in bpy.data.actions if a.name.split(".")[0] == GAIT and a.users), None)
    assert act, f"{path} has no {GAIT} clip"
    info = gait_info(path).get(GAIT, {})
    speed = info.get("speed") or 1.4
    meshes = [o for o in new if o.type == "MESH"]
    height = max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
    people.append(dict(path=path, arm=arm, ad=ad, act=act, speed=speed, side=side, ahead=ahead, height=height,
                       name=os.path.splitext(os.path.basename(path))[0]))
    print("PERSON", os.path.basename(path), GAIT, "%.2f m/s" % speed, "height %.2f" % height, flush=True)

speeds = [p["speed"] for p in people]
V = float(os.environ.get("SPEED", "0")) or sum(speeds) / len(speeds)
if GAIT == "walk" and not os.environ.get("SPEED"): V = min(1.55, max(1.3, V))
print("GROUP", GAIT, "%.2f m/s" % V, "%d frames" % N, flush=True)

# the walking line: along +X through the origin; the camera stands on the -Y side, ahead of the group
d = Vector((1, 0, 0)); across = Vector((0, 1, 0))
center = Vector((0, 0, 0))
start = center - d * (V * SECONDS / 2)
for k, p in enumerate(people):
    arm, ad, act = p["arm"], p["ad"], p["act"]
    for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
    ad.action = None
    mover = bpy.data.objects.new("mover_" + p["name"], None)
    scene.collection.objects.link(mover)
    arm.parent = mover
    mover.rotation_euler = (0, 0, math.atan2(d.y, d.x) + math.pi / 2)    # the file's people face -Y in Blender
    p0 = start + across * p["side"] + d * p["ahead"]
    for f, pos in ((1, p0), (N + 1, p0 + d * V * SECONDS)):
        mover.location = pos
        mover.keyframe_insert("location", frame=f)
    for fc in getattr(mover.animation_data.action, "fcurves", []):
        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    try:    # Blender 5: an action's curves live in its layers
        for layer in mover.animation_data.action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    except AttributeError:
        pass
    # the clip, repeated, at the rate that matches its feet to the group's speed, from a different point of its cycle
    f0, f1 = act.frame_range
    L = f1 - f0
    scale = p["speed"] / V
    phase = (0.37 * k) % 1.0
    tr = ad.nla_tracks.new(); tr.name = GAIT
    strip = tr.strips.new(p["name"], int(round(1 - phase * L * scale)), act)
    if hasattr(strip, "action_slot") and getattr(act, "slots", None):
        strip.action_slot = act.slots[0]
    strip.extrapolation = "HOLD"
    strip.repeat = math.ceil((N + 2 + L * scale) / (L * scale)) + 1
    strip.scale = scale
    print("CLIP", p["name"], "%d frames a cycle, played x%.2f, starts %.0f%% into its cycle" % (L, 1 / scale, phase * 100), flush=True)

height = max(p["height"] for p in people)
face = center + UP * (height - 0.12)
SAMPLES = int(os.environ.get("SAMPLES", "48"))
# the shared stage around the line's middle, turned to face the camera's side
stage(scene, center, -across, UP.cross(-across), face, height, OUT, "walk", SAMPLES,
      shots=(), key=1.0, exposure=float(os.environ.get("EXPOSURE", "0.6")), look=os.environ.get("LOOK", "AgX - Punchy"))


wall = bpy.data.materials.get("tile_wall")
if wall:    # the stage's polished tiles mirror every light as a sharp panel when a group walks along them: dull them
    wall.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = float(os.environ.get("WALL_ROUGH", "0.55"))
for ob in scene.objects:    # a walking group needs a longer set than one person standing: the wall's end and the fog's edge
    # would show as a step in the dark at the side of the picture (the wall grows in its own mesh, so its tiles keep their size)
    if ob.type == "MESH" and wall and wall.name in [m.name for m in ob.data.materials if m]:
        for v in ob.data.vertices: v.co *= 3.0
    elif ob.type == "MESH" and ob.name.startswith("Cube") and ob.active_material and ob.active_material.name.startswith("fog"):
        ob.scale = (ob.scale.x * 3.0, ob.scale.y * 3.0, ob.scale.z)


def spot(loc, target, energy, color, size=0.1, cone=48):
    ld = bpy.data.lights.new("pendant", "SPOT")
    ld.energy = energy; ld.color = color; ld.spot_size = math.radians(cone); ld.spot_blend = 0.6
    ld.shadow_soft_size = size
    ob = bpy.data.objects.new("pendant", ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (target - Vector(loc)).normalized().to_track_quat("-Z", "Y").to_euler()


# pendants along the line, so the group walks from pool to pool of warm light
for x in (-2.6, 2.6):
    spot(center + d * x + across * 0.4 + UP * 3.1, center + d * x + UP * 1.2, 1100, (1.0, 0.6, 0.3))

# a soft fill from the camera's side, low and wide, so faces and clothes read in the dark
fl = bpy.data.lights.new("fill", "AREA"); fl.energy = float(os.environ.get("FILL", "60")); fl.size = 3.0
fl.color = (0.85, 0.85, 0.95)
fo = bpy.data.objects.new("fill", fl); scene.collection.objects.link(fo)
fo.location = center + d * 4.0 - across * 4.0 + UP * 2.0
fo.rotation_euler = (center + UP * 1.2 - fo.location).normalized().to_track_quat("-Z", "Y").to_euler()
for ob in scene.objects:    # lights light the scene; none shows as a glowing panel in the picture
    if ob.type != "LIGHT": continue
    ob.visible_camera = False
    ld = ob.data   # the wide soft fills and the red spill would mirror as bright squares in the glossy wall and wet floor
    if ld.type == "AREA" and (ld.size >= 1.5 or ld.color[0] > 3 * ld.color[2]): ob.visible_glossy = False
    # a square panel light lights the fog right in front of it, which reads as a glowing square in the air;
    # only the pendant spots light the fog, as cones
    if ld.type == "AREA": ob.visible_volume_scatter = False

# the camera: ahead of the line's middle on the -Y side, eye height, panning with the group
cam = scene.camera
MODE = os.environ.get("MODE", "three")
cam.data.lens = float(os.environ.get("LENS", "35" if MODE == "three" else "40"))
if MODE == "three":
    cam.location = center + d * float(os.environ.get("AHEAD", "5.0")) - across * float(os.environ.get("CAM", "3.4")) + UP * 1.45
target = bpy.data.objects.new("target", None)
scene.collection.objects.link(target)
mid_side = sum(p["side"] for p in people) / len(people)
mid_ahead = sum(p["ahead"] for p in people) / len(people)
for f, pos in ((1, start), (N + 1, start + d * V * SECONDS)):
    target.location = pos + across * mid_side + d * mid_ahead + UP * (height * (0.55 if MODE == "three" else 0.5))
    target.keyframe_insert("location", frame=f)
try:
    for layer in target.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
except AttributeError:
    for fc in target.animation_data.action.fcurves:
        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
if MODE == "side":    # square to the line, travelling with the group, a little below eye height
    for f, pos in ((1, start), (N + 1, start + d * V * SECONDS)):
        cam.location = pos + d * mid_ahead - across * float(os.environ.get("CAM", "6.0")) + UP * 1.0
        cam.keyframe_insert("location", frame=f)
    try:
        for layer in cam.animation_data.action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    except AttributeError:
        for fc in cam.animation_data.action.fcurves:
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
c = cam.constraints.new("TRACK_TO"); c.target = target; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
cam.data.dof.use_dof = True
cam.data.dof.focus_object = target
cam.data.dof.aperture_fstop = float(os.environ.get("FSTOP", "4"))

w, h = (int(x) for x in os.environ.get("RES", "1280x720").split("x"))
scene.render.resolution_x, scene.render.resolution_y = w, h
scene.render.resolution_percentage = 100
scene.render.use_motion_blur = True
scene.render.motion_blur_shutter = float(os.environ.get("SHUTTER", "0.3"))
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.03
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 92
os.makedirs(OUT, exist_ok=True)
scene.render.filepath = os.path.join(OUT, "")
if os.environ.get("PREVIEW"):
    scene.frame_start = scene.frame_end = N // 2
else:
    scene.frame_start = int(os.environ.get("FROM", "1"))
    scene.frame_end = int(os.environ.get("TO", str(N)))
bpy.ops.render.render(animation=True)
print("DONE", OUT, scene.frame_start, scene.frame_end, flush=True)
