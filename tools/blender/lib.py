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


# web model id -> raw source file. Mirrors tools/build-models.mjs, so Blender and the game place the same models.
SKETCHFAB = {
    'toaster': 'toaster.glb', 'power_strip': 'power_strip_extension_lead.glb', 'skillet': 'vintage_cast_iron_skillet_frying_pan.glb',
    'coffee_machine': 'commercial_coffee_machine.glb', 'pot_rack': 'hanging_pot_rack.glb',
    'copper_pots': '3ddecember_2021_-_copper_pots_and_pans.glb', 'fridge': 'french_door_refrigerator_-_stainless.glb',
    'utensils': 'kitchen_utensils.glb',
    'range': 'commercial_electric_range.glb', 'gas_range': 'thor_kitchen_professional_style_gas_range.glb',
    'flat_grill': 'old_flat_top_grill__commercial_burger_griddle.glb', 'work_table': 'stainless_steel_commercial_work_table.glb',
    'metal_sink': 'filthy_metal_sink_-_4096px2.glb', 'steel_shelving': 'stainless_steel_shelving_restaurant_equipment.glb',
    'kitchen_set': 'restaurant_kitchen_set_-_part_1.glb',
}


def model_path(mid):
    return sf(SKETCHFAB[mid]) if mid in SKETCHFAB else ph(mid)


ANCHORS = []   # every placed model, for the game
COLLIDERS = [] # boxes people cannot walk through, for the game's physics
SHELL = []     # every object built here from code (walls, counters...), for baking and export
LOOSE = []     # small parts that move in the game (a lever, a tray): exported one by one, never baked into the shell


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


def place(name, mid, pos, rz=0.0, width=None, height=None, depth=None, longest=None, hang=False, scale=None, only=None, live=True, solid=None):
    """Import a model, put its origin at the bottom centre of its bounds (top centre if hang),
    scale it to a real size in metres and place it. width = X, depth = Y, height = Z of the model as imported.
    only: keep just the objects whose name matches this substring."""
    if not os.path.exists(model_path(mid)):
        print('MISSING MODEL', mid); return None
    objs = import_gltf(model_path(mid))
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
    if live:
        ANCHORS.append(dict(name=name, model=mid, hang=hang, obj=pivot))
        if solid is None:   # anything sizeable that stands on the floor blocks the way
            solid = (not hang) and pos[2] < 0.06 and size.z * s > 0.35 and max(size.x, size.y) * s > 0.3
        if solid:
            collider(name, (pos[0], pos[1]), (size.x * s, size.y * s), size.z * s, rz)
    return pivot


def collider(name, centre, size, height, rz=0.0, z0=0.0):
    """A box the game's physics will treat as solid. centre and size are (x, y) on the floor, in Blender axes."""
    COLLIDERS.append(dict(name=name, pos=[round(centre[0], 4), round(z0 + height / 2, 4), round(-centre[1], 4)],
                          half=[round(size[0] / 2, 4), round(height / 2, 4), round(size[1] / 2, 4)], rotY=round(rz, 5)))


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
    SHELL.append(o)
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
    SHELL.append(o)
    return o


def cylinder(name, r, h, pos, mat=None, rot=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=pos, rotation=rot, vertices=verts)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    if mat: o.data.materials.append(mat)
    SHELL.append(o)
    return o


def loose(objs, name=None, origin=None):
    """Turn one or more code-built objects into a single moving part. It leaves the baked shell, keeps its own
    pivot (origin, in Blender axes; defaults to the first object's origin) and is exported by export_parts."""
    objs = [objs] if not isinstance(objs, (list, tuple)) else list(objs)
    for o in objs:
        if o in SHELL: SHELL.remove(o)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.convert(target='MESH')            # applies bevels
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    j = bpy.context.active_object
    if name: j.name = name
    if origin is not None:
        bpy.context.scene.cursor.location = origin
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    LOOSE.append(j)
    return j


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


# ---------------------------------------------------------------- baking and export for the game
import json
import numpy as np


def to_game(v):
    """Blender (x, y, z) -> game (x, z, -y)."""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def quat_to_game(q):
    """Blender quaternion (w, x, y, z) -> three.js (x, y, z, w) in game axes."""
    return [round(q.x, 5), round(q.z, 5), round(-q.y, 5), round(q.w, 5)]


def _alive(o):
    try:
        return o.name in bpy.context.scene.objects
    except ReferenceError:
        return False


def join_group(name, mats):
    """Join every code-built object that uses one of these materials into a single mesh."""
    names = {m.name for m in mats}
    objs = [o for o in SHELL if _alive(o) and o.type == 'MESH' and o.data.materials and o.data.materials[0].name in names]
    if not objs:
        return None
    for o in objs:
        if 'UVMap' not in o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.convert(target='MESH')            # applies bevels and other modifiers
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    j = bpy.context.active_object
    j.name = name
    return j


def bake_uv(obj):
    """A second, non-overlapping UV layer to bake into. The first layer stays in charge of the tiling textures."""
    uvs = obj.data.uv_layers
    uvs['UVMap'].active_render = True
    layer = uvs.get('bake') or uvs.new(name='bake')
    uvs.active = layer
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True); bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.012, area_weight=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')


def _bake_pass(obj, img, kind):
    for m in obj.data.materials:
        nt = m.node_tree
        node = nt.nodes.get('__bake') or nt.nodes.new('ShaderNodeTexImage')
        node.name = '__bake'
        node.image = img
        for n in nt.nodes: n.select = False
        node.select = True
        nt.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True); bpy.context.view_layer.objects.active = obj
    if kind == 'DIFFUSE':
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'}, margin=12, use_clear=True)
    else:
        bpy.ops.object.bake(type=kind, margin=12, use_clear=True)


def _srgb(x):
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1 / 2.4) - 0.055)


def bake_group(obj, size, out_dir, samples=96):
    """Bake the diffuse light (colour x direct x indirect) and the roughness of obj. Returns paths and the light scale."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    w, h = size
    bake_uv(obj)
    lit = bpy.data.images.new(obj.name + '_lit_f', w, h, alpha=False, float_buffer=True)
    _bake_pass(obj, lit, 'DIFFUSE')
    px = np.empty(w * h * 4, dtype=np.float32); lit.pixels.foreach_get(px)
    rgb = px.reshape(-1, 4)[:, :3]
    k = float(max(1.0, np.percentile(rgb, 99.7)))
    enc = _srgb(np.clip(rgb / k, 0, 1))
    out = bpy.data.images.new(obj.name + '_lit', w, h, alpha=False)
    buf = np.ones((w * h, 4), dtype=np.float32); buf[:, :3] = enc
    out.pixels.foreach_set(buf.ravel())
    lit_path = os.path.join(out_dir, obj.name + '_lit.png')
    out.filepath_raw = lit_path; out.file_format = 'PNG'; out.save()
    rough = bpy.data.images.new(obj.name + '_rough', w, h, alpha=False)
    rough.colorspace_settings.name = 'Non-Color'
    _bake_pass(obj, rough, 'ROUGHNESS')
    rough_path = os.path.join(out_dir, obj.name + '_rough.png')
    rough.filepath_raw = rough_path; rough.file_format = 'PNG'; rough.save()
    print('BAKED', obj.name, size, 'scale', round(k, 3))
    return lit_path, rough_path, k


def baked_material(name, lit_path, rough_path, k, normal_path=None, metres=1.0, normal_strength=1.0):
    """What the game draws: baked light as emission, baked roughness, and optionally the crisp tiling normal map."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Metallic'].default_value = 0.0
    uv = N.new('ShaderNodeUVMap'); uv.uv_map = 'bake'
    e = N.new('ShaderNodeTexImage'); e.image = image(lit_path)
    r = N.new('ShaderNodeTexImage'); r.image = image(rough_path, True)
    L.new(uv.outputs['UV'], e.inputs['Vector']); L.new(uv.outputs['UV'], r.inputs['Vector'])
    L.new(e.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = k
    L.new(r.outputs['Color'], b.inputs['Roughness'])
    if normal_path:
        uv0 = N.new('ShaderNodeUVMap'); uv0.uv_map = 'UVMap'
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / metres, 1 / metres, 1)
        nimg = N.new('ShaderNodeTexImage'); nimg.image = image(normal_path, True)
        nm = N.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; nm.inputs['Strength'].default_value = normal_strength
        L.new(uv0.outputs['UV'], mp.inputs['Vector']); L.new(mp.outputs['Vector'], nimg.inputs['Vector'])
        L.new(nimg.outputs['Color'], nm.inputs['Color']); L.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def set_material(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.material_index = 0


def export_glb(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_texcoords=True, export_materials='EXPORT', export_image_format='WEBP', export_image_quality=88,
                              export_cameras=False, export_lights=False, export_animations=False, export_extras=True)
    print('EXPORTED', path, round(os.path.getsize(path) / 1e6, 2), 'MB')


def export_parts(path, looks):
    """Write the moving parts as one GLB, each part its own node with its own pivot.
    looks: material name -> (colour, roughness, metallic), the plain look the game starts from."""
    parts = [o for o in LOOSE if _alive(o)]
    if not parts:
        return []
    made = {}
    for o in parts:
        for i, m in enumerate(list(o.data.materials)):
            if m is None or m.name.startswith('x_'):
                continue
            if m.name not in made:
                col, rough, metal = looks.get(m.name, ((0.3, 0.3, 0.3), 0.5, 0.0))
                made[m.name] = solid('x_' + m.name, col, rough=rough, metallic=metal)
            o.data.materials[i] = made[m.name]
    export_glb(path, parts)
    return [o.name for o in parts]


def room_json(path, extra=None):
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    anchors = []
    for a in ANCHORS:
        o = a['obj']
        if not _alive(o):
            continue
        q = o.matrix_world.to_quaternion()
        anchors.append(dict(name=a['name'], model=a['model'], hang=a['hang'], pos=to_game(o.matrix_world.translation),
                            quat=quat_to_game(q), scale=round(o.scale[0], 6), **a.get('extra', {})))
    lights = []
    for o in scene.objects:
        if o.type != 'LIGHT':
            continue
        d = o.data
        fwd = o.matrix_world.to_quaternion() @ Vector((0, 0, -1))
        item = dict(name=o.name, type=d.type, pos=to_game(o.matrix_world.translation), dir=to_game(fwd), color=[round(c, 4) for c in d.color], watts=d.energy)
        if d.type == 'SPOT':
            item.update(angle=round(d.spot_size / 2, 4), blend=round(d.spot_blend, 3))
        if d.type == 'AREA':
            item.update(size=[d.size, d.size_y])
        lights.append(item)
    cams = {}
    for o in scene.objects:
        if o.type == 'CAMERA' and o.data.type == 'PERSP':
            fwd = o.matrix_world.to_quaternion() @ Vector((0, 0, -1))
            cams[o.name.replace('cam_', '')] = dict(pos=to_game(o.matrix_world.translation), dir=to_game(fwd), fov=round(math.degrees(o.data.angle_y), 3))
    data = dict(anchors=anchors, lights=lights, cameras=cams, colliders=COLLIDERS)
    data.update(extra or {})
    with open(path, 'w') as f:
        json.dump(data, f, indent=1)
    print('WROTE', path, len(anchors), 'anchors', len(lights), 'lights')


def render_env(scene, pos, path, width=1024, samples=64):
    """A 360 degree picture of the room from one point, for reflections and ambient light on live objects."""
    d = bpy.data.cameras.new('env'); d.type = 'PANO'; d.panorama_type = 'EQUIRECTANGULAR'
    o = link(bpy.data.objects.new('env_cam', d)); o.location = pos
    o.rotation_euler = (math.pi / 2, 0, -math.pi / 2)   # upright; the game's -Z (north) lands at the image centre
    old = (scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.render.image_settings.file_format, scene.camera)
    scene.render.resolution_x = width; scene.render.resolution_y = width // 2; scene.cycles.samples = samples
    scene.render.image_settings.file_format = 'HDR'
    scene.camera = o; scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.render.image_settings.file_format, scene.camera = old
    bpy.data.objects.remove(o, do_unlink=True)
    print('ENV', path)
