"""Shared look-dev stage for characters: wet floor, tiled wall, fog, copper key, blue rim, red spill, two shots."""
import bpy, os, math
from mathutils import Vector


def stage(scene, center, fwd, left, face, height, OUT, NAME, SAMPLES, shots=("full", "face"), key=1.0, exposure=0.0, look=None):
    up = Vector((0, 0, 1))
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
    light("SPOT", L(0.7, 1.0, 3.0), face - up * 0.2, 1700 * key, (1.0, 0.6, 0.3), size=0.1, spot=42)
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
    try:
        scene.view_settings.look = look or "None"
    except TypeError:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = exposure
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
    if "full" in shots:
        shoot("full", 50, 4.3, center + up * height * 0.52, 24, 1.15, 4.0, (900, 1350))
    if "face" in shots:
        shoot("face", 85, 1.25, face, 22, face.z + 0.02, 2.2, (900, 1100))
    print("DONE", NAME)
