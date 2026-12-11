"""Helpers for building By a Thread rooms in Blender from code. Run headless:
   Blender --background --factory-startup --python tools/blender/<room>.py -- [args]
Blender axes: +X east, +Y north, +Z up. The game (three.js) uses +X east, +Y up, +Z south,
so a game point (x, y, z) is the Blender point (x, -z, y).
"""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'assets-src')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def ph(aid, res='1k'):
    return os.path.join(SRC, 'polyhaven', 'models', aid, f'{aid}_{res}.gltf')


def sf(name):
    return os.path.join(SRC, 'sketchfab', name)


def tex_ph(aid, kind):
    return os.path.join(SRC, 'polyhaven', 'textures', aid, f'{aid}_{kind}.jpg')


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def bounds(objs):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != 'MESH':
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mn = Vector((min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)))
            mx = Vector((max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)))
    return mn, mx


def place(name, path, pos, rz=0.0, width=None, height=None, depth=None, longest=None, hang=False, scale=None, only=None):
    """Import a model, put its origin at the bottom centre of its bounds (top centre if hang),
    scale it to a real size in metres and place it. width = X, depth = Y, height = Z of the model as imported.
    only: keep just the objects whose name matches this substring."""
    objs = import_gltf(path)
    if only:
        keep = [o for o in objs if only in o.name]
        keepset = set(keep)
        for o in keep:  # keep ancestors too
            p = o.parent
            while p is not None:
                keepset.add(p); p = p.parent
        for o in objs:
            if o not in keepset:
                bpy.data.objects.remove(o, do_unlink=True)
        objs = [o for o in objs if o in keepset]
    objset = set(objs)
    roots = [o for o in objs if o.parent is None or o.parent not in objset]
    mn, mx = bounds(objs)
    size = mx - mn
    s = scale or 1.0
    if width: s = width / size.x
    elif height: s = height / size.z
    elif depth: s = depth / size.y
    elif longest: s = longest / max(size.x, size.y, size.z)
    pivot = link(bpy.data.objects.new(name, None))
    off = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mx.z if hang else mn.z))
    for r in roots:
        r.location = r.location - off
        r.parent = pivot
    pivot.scale = (s, s, s)
    pivot.rotation_euler = (0, 0, rz)
    pivot.location = pos
    pivot['size'] = [size.x * s, size.y * s, size.z * s]
    return pivot


# ---------------------------------------------------------------- geometry
def box(name, size, pos, mat=None, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'
    if mat: o.data.materials.append(mat)
    # box-projected UVs in metres, so textures keep their real scale on any size
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=1.0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return o


def plane(name, size, pos, rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_plane_add(size=1, location=pos, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    uv = o.data.uv_layers.active.data
    for l in uv:  # UVs in metres
        l.uv = (l.uv[0] * size[0], l.uv[1] * size[1])
    if mat: o.data.materials.append(mat)
    return o


def cylinder(name, r, h, pos, mat=None, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=pos, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    if mat: o.data.materials.append(mat)
    return o


# ---------------------------------------------------------------- materials
def _nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    return m, nt, bsdf


def image(path, non_color=False):
    im = bpy.data.images.load(path, check_existing=True)
    if non_color:
        im.colorspace_settings.name = 'Non-Color'
    return im


def solid(name, color, rough=0.5, metallic=0.0, coat=0.0, emission=None, strength=0.0):
    m, nt, b = _nodes(name)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Coat Weight'].default_value = coat
    if emission:
        b.inputs['Emission Color'].default_value = (*emission, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


def emitter(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs['Emission'], o.inputs['Surface'])
    return m


def tiled(name, color_path, normal_path, arm_path=None, rough_path=None, metres=1.0, tint=(1, 1, 1), rough_mul=1.0,
          coat=0.0, coat_rough=0.05, normal_strength=1.0, wet=None, grime=None, metallic=None):
    """A tiling PBR surface. metres: world size of one texture repeat. UVs must be in metres.
    wet: dict(amount, scale) adds puddles: mirror-smooth dark patches chosen by noise.
    grime: dict(amount, scale) adds dirt that runs down vertical surfaces."""
    m, nt, b = _nodes(name)
    N, L = nt.nodes, nt.links
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / metres, 1 / metres, 1)
    L.new(tc.outputs['UV'], mp.inputs['Vector'])

    def tex(path, nc):
        t = N.new('ShaderNodeTexImage'); t.image = image(path, nc); L.new(mp.outputs['Vector'], t.inputs['Vector']); return t

    col = tex(color_path, False)
    mul = N.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    L.new(col.outputs['Color'], mul.inputs['A']); mul.inputs['B'].default_value = (*tint, 1)
    color_out = mul.outputs['Result']

    if arm_path:
        arm = tex(arm_path, True)
        sep = N.new('ShaderNodeSeparateColor'); L.new(arm.outputs['Color'], sep.inputs['Color'])
        rough_src = sep.outputs['Green']
        if metallic is None:
            L.new(sep.outputs['Blue'], b.inputs['Metallic'])
    else:
        rt = tex(rough_path, True); rough_src = rt.outputs['Color']
    if metallic is not None:
        b.inputs['Metallic'].default_value = metallic
    rm = N.new('ShaderNodeMath'); rm.operation = 'MULTIPLY'; rm.inputs[1].default_value = rough_mul; rm.use_clamp = True
    L.new(rough_src, rm.inputs[0])
    rough_out = rm.outputs['Value']

    nm = N.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = normal_strength
    nt_img = tex(normal_path, True); L.new(nt_img.outputs['Color'], nm.inputs['Color'])
    normal_strength_socket = nm.inputs['Strength']

    if grime:
        g = N.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = grime.get('scale', 3.0); g.inputs['Detail'].default_value = 6
        gm = N.new('ShaderNodeMapping'); gm.inputs['Scale'].default_value = (1, 1, 0.12)   # stretched down the wall
        L.new(tc.outputs['Object'], gm.inputs['Vector']); L.new(gm.outputs['Vector'], g.inputs['Vector'])
        ramp = N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.42; ramp.color_ramp.elements[1].position = 0.75
        L.new(g.outputs['Fac'], ramp.inputs['Fac'])
        amt = N.new('ShaderNodeMath'); amt.operation = 'MULTIPLY'; amt.inputs[1].default_value = grime.get('amount', 0.6)
        L.new(ramp.outputs['Color'], amt.inputs[0])
        dark = N.new('ShaderNodeMix'); dark.data_type = 'RGBA'; dark.blend_type = 'MIX'
        L.new(amt.outputs['Value'], dark.inputs['Factor']); L.new(color_out, dark.inputs['A']); dark.inputs['B'].default_value = (0.02, 0.018, 0.015, 1)
        color_out = dark.outputs['Result']
        gr = N.new('ShaderNodeMix'); gr.data_type = 'FLOAT'
        L.new(amt.outputs['Value'], gr.inputs['Factor']); L.new(rough_out, gr.inputs['A']); gr.inputs['B'].default_value = 0.85
        rough_out = gr.outputs['Result']

    if wet:
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = wet.get('scale', 0.9); n.inputs['Detail'].default_value = 5; n.inputs['Roughness'].default_value = 0.6
        L.new(tc.outputs['Object'], n.inputs['Vector'])
        ramp = N.new('ShaderNodeValToRGB')
        a = wet.get('amount', 0.5)
        ramp.color_ramp.elements[0].position = 0.62 - a * 0.3; ramp.color_ramp.elements[1].position = 0.7 - a * 0.3
        L.new(n.outputs['Fac'], ramp.inputs['Fac'])
        mask = ramp.outputs['Color']
        wr = N.new('ShaderNodeMix'); wr.data_type = 'FLOAT'
        L.new(mask, wr.inputs['Factor']); L.new(rough_out, wr.inputs['A']); wr.inputs['B'].default_value = 0.015
        rough_out = wr.outputs['Result']
        wc = N.new('ShaderNodeMix'); wc.data_type = 'RGBA'; wc.blend_type = 'MULTIPLY'
        L.new(mask, wc.inputs['Factor']); L.new(color_out, wc.inputs['A']); wc.inputs['B'].default_value = (0.35, 0.36, 0.4, 1)
        color_out = wc.outputs['Result']
        ns = N.new('ShaderNodeMix'); ns.data_type = 'FLOAT'     # puddles are flat
        L.new(mask, ns.inputs['Factor']); ns.inputs['A'].default_value = normal_strength; ns.inputs['B'].default_value = 0.0
        L.new(ns.outputs['Result'], normal_strength_socket)

    L.new(color_out, b.inputs['Base Color'])
    L.new(rough_out, b.inputs['Roughness'])
    L.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = coat_rough
    return m


def steel(name, color=(0.56, 0.58, 0.6), rough=0.3, smudge=0.25, brushed=True):
    """Stainless steel with fingerprints and a brushed grain."""
    m, nt, b = _nodes(name)
    N, L = nt.nodes, nt.links
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = 1.0
    tc = N.new('ShaderNodeTexCoord')
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 4.0; n.inputs['Detail'].default_value = 8
    L.new(tc.outputs['Object'], n.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = rough; mr.inputs['To Max'].default_value = rough + smudge
    L.new(n.outputs['Fac'], mr.inputs['Value']); L.new(mr.outputs['Result'], b.inputs['Roughness'])
    if brushed:
        g = N.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = 60.0
        gm = N.new('ShaderNodeMapping'); gm.inputs['Scale'].default_value = (1, 40, 40)
        L.new(tc.outputs['Object'], gm.inputs['Vector']); L.new(gm.outputs['Vector'], g.inputs['Vector'])
        bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.04
        L.new(g.outputs['Fac'], bump.inputs['Height']); L.new(bump.outputs['Normal'], b.inputs['Normal'])
        b.inputs['Anisotropic'].default_value = 0.5
    return m


# ---------------------------------------------------------------- lights, camera, render
def light(name, kind, pos, energy, color=(1, 1, 1), target=None, **kw):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    for k, v in kw.items():
        setattr(d, k, v)
    o = link(bpy.data.objects.new(name, d))
    o.location = pos
    if target is not None:
        aim(o, target)
    return o


def aim(obj, target):
    direction = Vector(target) - Vector(obj.location)
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def camera(name, pos, look, fov_y_deg, fstop=None, focus=None):
    d = bpy.data.cameras.new(name)
    d.sensor_fit = 'VERTICAL'
    d.angle_y = math.radians(fov_y_deg)
    d.clip_start = 0.05; d.clip_end = 200
    o = link(bpy.data.objects.new(name, d))
    o.location = pos
    aim(o, look)
    if fstop:
        d.dof.use_dof = True
        d.dof.aperture_fstop = fstop
        d.dof.focus_distance = (Vector(focus or look) - Vector(pos)).length
    return o


def fog(name, mn, mx, density=0.02, anisotropy=0.35, color=(0.8, 0.86, 1.0)):
    size = [mx[i] - mn[i] for i in range(3)]
    pos = [(mx[i] + mn[i]) / 2 for i in range(3)]
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    o = bpy.context.active_object
    o.name = name; o.scale = size
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    v = nt.nodes.new('ShaderNodeVolumeScatter')
    v.inputs['Density'].default_value = density; v.inputs['Anisotropy'].default_value = anisotropy; v.inputs['Color'].default_value = (*color, 1)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(v.outputs['Volume'], out.inputs['Volume'])
    o.data.materials.append(m)
    o.visible_shadow = False
    return o


def setup_cycles(scene, width=1280, height=720, samples=96, exposure=0.0, look=None):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    c = scene.cycles
    c.device = 'GPU'
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02
    c.use_denoising = True
    c.max_bounces = 14; c.diffuse_bounces = 3; c.glossy_bounces = 5; c.transmission_bounces = 14; c.volume_bounces = 0
    c.caustics_reflective = False; c.caustics_refractive = False
    c.sample_clamp_indirect = 8.0
    scene.render.resolution_x = width; scene.render.resolution_y = height; scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 92
    scene.view_settings.exposure = exposure
    if look:
        for name in (look, look.replace('AgX - ', '')):
            try:
                scene.view_settings.look = name; break
            except Exception as e:
                print('look not set:', name, e)


def render(scene, cam, path):
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('RENDERED', path)
