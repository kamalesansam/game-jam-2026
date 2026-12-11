"""A neutral-to-cool character stage for judging detail: soft key, fill, two rims, a dark seamless backdrop.

Unlike charlook.stage (the rainy-night look, warm key and red spill), this light shows skin, cloth and hair as
they are, so a character can be judged before it goes into a scene.

shoot(scene, head, height, out_dir, name, samples, shots=("full", "face", "three"))
  full: 50 mm whole figure; face: 85 mm head and shoulders; three: 85 mm three-quarter from the other side.
"""
import bpy, os, math
from mathutils import Vector


def _light(scene, kind, loc, target, energy, color, size):
    ld = bpy.data.lights.new("pl", kind)
    ld.energy = energy
    ld.color = color
    if kind == "AREA":
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = size, size * 1.4
    ob = bpy.data.objects.new("pl", ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


def shoot(scene, head, height, out_dir, name, samples=96, shots=("full", "face", "three"), exposure=0.0):
    os.makedirs(out_dir, exist_ok=True)
    # backdrop: a dark grey floor and wall
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    floor = bpy.context.active_object
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 3.0, 5), rotation=(math.pi / 2, 0, 0))
    wall = bpy.context.active_object
    bg = bpy.data.materials.new("backdrop")
    bg.use_nodes = True
    b = bg.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.045, 0.048, 0.055, 1)
    b.inputs["Roughness"].default_value = 0.85
    for o in (floor, wall):
        o.data.materials.append(bg)
    w = bpy.data.worlds.new("w")
    scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.02, 0.022, 0.026, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.4
    c = Vector((head.x, head.y, 0))
    up = Vector((0, 0, 1))
    _light(scene, "AREA", c + Vector((1.6, -2.2, 2.3)), head - up * 0.25, 300, (0.92, 0.96, 1.0), 1.6)     # key, cool white
    _light(scene, "AREA", c + Vector((-2.4, -1.8, 1.3)), head - up * 0.6, 120, (0.85, 0.9, 1.0), 2.4)     # fill
    _light(scene, "AREA", c + Vector((-1.2, 1.8, 2.4)), head, 360, (0.75, 0.85, 1.0), 0.8)               # rim, cool
    _light(scene, "AREA", c + Vector((1.4, 1.6, 1.6)), head - up * 0.3, 180, (1.0, 0.95, 0.9), 0.8)       # second rim
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception:
        pass
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = exposure
    cd = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cd.dof.use_dof = True

    def one(tag, lens, dist, look, yaw, h, fstop, res):
        cd.lens = lens
        d = Vector((math.sin(math.radians(yaw)), -math.cos(math.radians(yaw)), 0))
        cam.location = Vector((look.x, look.y, 0)) + d * dist + up * h
        cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()
        cd.dof.focus_distance = (look - cam.location).length
        cd.dof.aperture_fstop = fstop
        scene.render.resolution_x, scene.render.resolution_y = res
        scene.render.filepath = os.path.join(out_dir, f"{name}_{tag}.png")
        try:
            bpy.ops.render.render(write_still=True)
        except RuntimeError as e:
            # the GPU is shared with other jobs: when it is full, render this shot on the CPU instead
            print("GPU render failed, using the CPU:", str(e)[:80])
            scene.cycles.device = "CPU"
            bpy.ops.render.render(write_still=True)

    face = head + up * 0.07
    if "full" in shots:
        one("full", 50, 4.6, Vector((head.x, head.y, height * 0.52)), 18, 1.2, 5.6, (1000, 1500))
    if "face" in shots:
        one("face", 85, 1.05, face, 14, face.z + 0.03, 2.8, (1000, 1250))
    if "front" in shots:
        one("front", 85, 1.0, face, 0, face.z, 4.0, (1000, 1250))
    if "three" in shots:
        one("three", 85, 1.15, face, -38, face.z + 0.04, 2.8, (1000, 1250))
    print("DONE", name)
