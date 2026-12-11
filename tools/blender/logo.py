"""Logo variations for By a Thread, each built as a real object on a wet concrete wall at night and rendered in Cycles.
Usage: Blender --background --factory-startup --python tools/blender/logo.py -- <out_dir> <variant|all> [width height samples]
Variants: A_steel B_neon C_glass D_stencil E_cutout F_sewn
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Euler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import *  # noqa

PH = os.path.join(ROOT, 'assets-src', 'skywalk')
FONTS = os.path.join(ROOT, 'assets-src', 'logo-fonts')
argv = sys.argv[sys.argv.index('--') + 1:]
OUT_DIR, WHICH = argv[0], argv[1]
RW, RH, SPP = (int(argv[2]), int(argv[3]), int(argv[4])) if len(argv) >= 5 else (960, 540, 48)
tex = lambda aid, kind: os.path.join(PH, aid, f'{aid}_{kind}.jpg')
PI = math.pi
FRAME = 30
WARM = (1.0, 0.46, 0.16); COOL = (0.32, 0.5, 1.0); RED = (1.0, 0.05, 0.03)
TEXT = 'By a Thread'


def glass_m(name, ior=1.5, rough=0.0, color=(1, 1, 1)):
    m, nt, b = lib._nodes(name)
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough; b.inputs['IOR'].default_value = ior
    return m


def wool(name='thread'):
    """Red cotton thread: deep red with a soft sheen and a twisted-fibre bump."""
    m, nt, b = lib._nodes(name)
    b.inputs['Base Color'].default_value = (0.55, 0.018, 0.012, 1)
    b.inputs['Roughness'].default_value = 0.55
    b.inputs['Sheen Weight'].default_value = 0.8
    b.inputs['Sheen Tint'].default_value = (1.0, 0.25, 0.2, 1)
    b.inputs['Subsurface Weight'].default_value = 0.2
    b.inputs['Subsurface Radius'].default_value = (0.4, 0.05, 0.05)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    w = nt.nodes.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'DIAGONAL'; w.inputs['Scale'].default_value = 400
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.4
    nt.links.new(tc.outputs['Object'], w.inputs['Vector']); nt.links.new(w.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def thread_curve(name, pts, radius=0.0012, mat=None, fray=False):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for p, c in zip(sp.bezier_points, pts):
        p.co = c; p.handle_left_type = p.handle_right_type = 'AUTO'
    cu.bevel_depth = radius; cu.bevel_resolution = 4
    o = link(bpy.data.objects.new(name, cu))
    m = mat or wool()
    cu.materials.append(m)
    if fray:   # the frayed end: three thinner strands splaying out
        end = Vector(pts[-1]); d = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
        for i, (a, l) in enumerate([(0.35, 0.05), (-0.05, 0.065), (-0.4, 0.045)]):
            q = d.copy(); q.rotate(Euler((0, a, 0)))
            mid = end + q * l * 0.5 + Vector((0, 0, random.uniform(-0.004, 0.004)))
            thread_curve(f'{name}_fray{i}', [end, mid, end + q * l], radius * 0.4, m)
    return o


def text_obj(name, body, font, size, loc, extrude=0.0, bevel=0.0, rot=(PI / 2, 0, 0)):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name
    o.data.body = body
    o.data.font = bpy.data.fonts.load(os.path.join(FONTS, font), check_existing=True)
    o.data.size = size; o.data.extrude = extrude; o.data.bevel_depth = bevel; o.data.bevel_resolution = 2
    o.data.align_x = 'CENTER'; o.data.align_y = 'CENTER'
    return o


def fit(o, width):
    bpy.context.view_layer.update()
    w = o.dimensions.x
    if w > 0:
        o.scale = [v * width / w for v in o.scale]


def drop_obj(name, r, flat=1.0, mat=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r)
    for v in bm.verts: v.co.x *= flat
    bm.to_mesh(me); bm.free(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); o.location = (0, 0, -50); o.visible_shadow = False
    return o


def base_scene():
    scene = reset()
    wall = tiled('wall', tex('painted_concrete', 'diff'), tex('painted_concrete', 'nor'), arm_path=tex('painted_concrete', 'arm'),
                 metres=1.4, tint=(0.11, 0.115, 0.125), rough_mul=0.85, metallic=0.0, coat=0.3, coat_rough=0.1, grime=dict(amount=0.9, scale=2.4))
    floor = tiled('floor', tex('concrete_floor_worn_001', 'diff'), tex('concrete_floor_worn_001', 'nor'), arm_path=tex('concrete_floor_worn_001', 'arm'),
                  metres=2.0, tint=(0.14, 0.15, 0.17), rough_mul=0.6, metallic=0.0, coat=0.5, coat_rough=0.04, wet=dict(amount=0.8, scale=0.7))
    plane('wall', (8, 4), (0, 0, 2), rot=(PI / 2, 0, 0), mat=wall)
    plane('floor', (8, 4), (0, -2, 0), mat=floor)
    world = bpy.data.worlds.new('night'); world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.006, 0.009, 0.02, 1)
    scene.world = world
    fog('fog', (-4, -4, 0.01), (4, -0.01, 3.99), density=0.03, anisotropy=0.6, color=(0.85, 0.9, 1.0))
    c = light('cool', 'AREA', (-3.2, -1.8, 2.6), 380, COOL, target=(0, 0, 1.6), shape='RECTANGLE', size=1.5, size_y=0.6)
    c.visible_camera = False
    light('warm', 'SPOT', (2.2, -1.2, 3.6), 900, WARM, target=(0.3, 0, 1.4), spot_size=math.radians(40), spot_blend=0.7, shadow_soft_size=0.04)
    # falling rain: particles from above, motion-blurred
    rain = glass_m('rain', 1.333)
    src = drop_obj('drop_src', 0.0025, 1.0, rain)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -2.0, 4.5))
    em = bpy.context.active_object; em.scale = (6, 3.4, 1); bpy.ops.object.transform_apply(scale=True); em.hide_render = True
    ps = em.modifiers.new('rain', 'PARTICLE_SYSTEM').particle_system; st = ps.settings
    st.count = 5000; st.frame_start = 1; st.frame_end = FRAME + 2; st.lifetime = 40
    st.emit_from = 'FACE'; st.normal_factor = 0; st.object_align_factor = (0.4, 0, -9.5); st.factor_random = 0.4
    st.render_type = 'OBJECT'; st.instance_object = src; st.particle_size = 1.0; st.size_random = 0.5; st.effector_weights.gravity = 0.0
    for f in range(1, FRAME + 1):
        scene.frame_set(f)
    # ripple rings in the puddles
    random.seed(4)
    for k in range(40):
        bpy.ops.mesh.primitive_torus_add(major_radius=random.uniform(0.01, 0.05), minor_radius=0.0012, major_segments=40, minor_segments=5,
                                         location=(random.uniform(-2.5, 2.5), random.uniform(-1.8, -0.2), 0.0006))
        t = bpy.context.active_object; t.scale = (1, 1, 0.2); t.data.materials.append(rain); t.visible_shadow = False
    cam = camera('cam', (0, -3.4, 1.45), (0, 0, 1.55), 30, fstop=2.8, focus=(0, 0, 1.55))
    setup_cycles(scene, RW, RH, SPP, exposure=0.7, look='AgX - Punchy')
    scene.render.use_motion_blur = True; scene.render.motion_blur_shutter = 0.8
    scene.render.image_settings.file_format = 'PNG'
    return scene, cam


# ------------------------------------------------------------------ variants
def v_steel():
    """A: serif letters in dark brushed steel, standing off the wall with a warm halo behind; a real red thread runs through."""
    t = text_obj('word', TEXT, 'DMSerifDisplay-Regular.ttf', 0.5, (0, -0.05, 1.6), extrude=0.012, bevel=0.0015)
    t.data.materials.append(steel('steel_letters', (0.12, 0.12, 0.13), rough=0.25, smudge=0.25)); fit(t, 2.6)
    halo = text_obj('halo', TEXT, 'DMSerifDisplay-Regular.ttf', 0.5, (0, -0.004, 1.6)); fit(halo, 2.6)
    halo.data.materials.append(emitter('halo', (1.0, 0.6, 0.35), 6.0))
    thread_curve('thread', [(-1.9, -0.09, 1.62), (-0.9, -0.08, 1.58), (-0.15, -0.075, 1.6), (0.7, -0.08, 1.63), (1.45, -0.09, 1.6)], 0.0016, fray=True)


def v_neon():
    """B: condensed white neon tubes on a black board; a red neon strand runs over the top and frays."""
    t = text_obj('word', TEXT, 'BebasNeue-Regular.ttf', 0.6, (0, -0.06, 1.6)); fit(t, 2.4)
    t.data.fill_mode = 'NONE'
    bpy.ops.object.convert(target='CURVE')
    t = bpy.context.active_object; t.data.bevel_depth = 0.0045; t.data.bevel_resolution = 3
    t.data.materials.clear(); t.data.materials.append(emitter('neon_white', (0.85, 0.92, 1.0), 14.0))
    box('backing', (2.7, 0.02, 0.9), (0, -0.015, 1.6), solid('backing', (0.01, 0.01, 0.012), rough=0.35, coat=0.4))
    thread_curve('red_neon', [(-1.3, -0.07, 1.96), (-0.4, -0.07, 1.97), (0.5, -0.07, 1.95), (1.25, -0.07, 1.98)], 0.004, emitter('neon_red', RED, 25.0), fray=True)


def v_glass():
    """C: the name frosted into a pane of rain-wet glass with blue city light behind; a red thread taped across."""
    pane = box('pane', (1.6, 0.012, 0.7), (0, -1.6, 1.6), glass_m('pane', rough=0.02)); pane.visible_shadow = False
    t = text_obj('word', TEXT, 'LibreCaslonDisplay-Regular.ttf', 0.5, (0, -1.593, 1.6), extrude=0.0005); fit(t, 1.3)
    t.data.materials.append(solid('frost', (0.92, 0.94, 0.97), rough=0.45))
    # city lights behind the glass, thrown out of focus into bokeh
    for k in range(60):
        col = random.choice([WARM, COOL, COOL, (0.9, 0.85, 0.75), RED])
        bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(0.006, 0.014), location=(random.uniform(-1.8, 1.8), -0.03, random.uniform(1.0, 2.2)))
        bpy.context.active_object.data.materials.append(emitter(f'bk{k}', col, random.uniform(20, 60)))
    cam = bpy.data.objects['cam']; cam.data.dof.aperture_fstop = 1.4; cam.data.dof.focus_distance = 1.8
    water = glass_m('water', 1.333)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -1.6065, 1.6), rotation=(PI / 2, 0, 0))
    sk = bpy.context.active_object; sk.scale = (1.56, 0.66, 1); bpy.ops.object.transform_apply(scale=True)
    inv = bpy.data.materials.new('inv'); inv.use_nodes = True; nt = inv.node_tree
    for n in list(nt.nodes):
        if n.type == 'BSDF_PRINCIPLED': nt.nodes.remove(n)
    nt.links.new(nt.nodes.new('ShaderNodeBsdfTransparent').outputs['BSDF'], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    sk.data.materials.append(inv); sk.visible_shadow = False
    for j, (r, n) in enumerate([(0.0016, 1400), (0.0026, 700), (0.004, 300), (0.006, 110)]):
        src = drop_obj(f'bead{j}', r, 0.45, water); src.rotation_euler = (0, 0, PI / 2)
        ps = sk.modifiers.new(f'b{j}', 'PARTICLE_SYSTEM').particle_system; st = ps.settings
        st.type = 'HAIR'; st.use_advanced_hair = True; st.count = n; st.hair_length = 1; st.emit_from = 'FACE'; st.distribution = 'RAND'
        st.use_rotations = True; st.rotation_mode = 'NOR'; st.render_type = 'OBJECT'; st.instance_object = src
        st.particle_size = 1.0; st.size_random = 0.4; st.use_rotation_instance = True; ps.seed = j
    thread_curve('thread', [(-0.78, -1.612, 1.64), (-0.25, -1.613, 1.6), (0.3, -1.613, 1.62), (0.78, -1.612, 1.57)], 0.0014)


def v_stencil():
    """D: sprayed on the wet concrete in off-white stencil; a real red thread pinned across it with two nails."""
    t = text_obj('word', TEXT, 'AllertaStencil-Regular.ttf', 0.5, (0, -0.002, 1.6)); fit(t, 2.6)
    paint, nt, b = lib._nodes('paint')
    b.inputs['Base Color'].default_value = (0.62, 0.6, 0.55, 1); b.inputs['Roughness'].default_value = 0.8
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60; n.inputs['Detail'].default_value = 8
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.3; ramp.color_ramp.elements[1].position = 0.45
    nt.links.new(n.outputs['Fac'], ramp.inputs['Fac'])
    out = next(x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL')
    mix = nt.nodes.new('ShaderNodeMixShader'); tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    nt.links.new(ramp.outputs['Color'], mix.inputs['Fac']); nt.links.new(tr.outputs['BSDF'], mix.inputs[1]); nt.links.new(b.outputs['BSDF'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    t.data.materials.append(paint)
    for x in (-1.45, 1.45):
        cylinder(f'nail{x}', 0.004, 0.03, (x, -0.015, 1.62), steel('nail', (0.4, 0.4, 0.42)), rot=(PI / 2, 0, 0), verts=12)
    thread_curve('thread', [(-1.45, -0.022, 1.62), (-0.7, -0.03, 1.5), (0, -0.032, 1.47), (0.7, -0.03, 1.5), (1.45, -0.022, 1.62)], 0.0014)


def v_cutout():
    """E: letters cut through a black steel plate, red light leaking through them into the fog."""
    plate = box('plate', (2.9, 0.01, 0.8), (0, -0.25, 1.6), tiled('plate_m', tex('metal_plate_02', 'diff'), tex('metal_plate_02', 'nor'),
                arm_path=tex('metal_plate_02', 'arm'), metres=0.8, tint=(0.1, 0.1, 0.11), rough_mul=0.7))
    t = text_obj('word', TEXT, 'Cormorant.ttf', 0.5, (0, -0.25, 1.6), extrude=0.05); fit(t, 2.5)
    bpy.ops.object.convert(target='MESH'); cut = bpy.context.active_object
    mod = plate.modifiers.new('cut', 'BOOLEAN'); mod.object = cut; mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'; mod.use_hole_tolerant = True
    bpy.context.view_layer.objects.active = plate; bpy.ops.object.modifier_apply(modifier='cut')
    bpy.data.objects.remove(cut)
    light('red_behind', 'AREA', (0, -0.1, 1.6), 25, RED, target=(0, -3, 1.6), shape='RECTANGLE', size=2.6, size_y=0.6)
    thread_curve('thread', [(-1.6, -0.27, 1.58), (-0.5, -0.265, 1.6), (0.5, -0.265, 1.6), (1.55, -0.27, 1.6)], 0.0016, fray=True)


def v_sewn():
    """F: the name sewn: every letter is red thread stitched into a dark felt panel, the loose end hanging."""
    felt, nt, b = lib._nodes('felt')
    b.inputs['Base Color'].default_value = (0.012, 0.012, 0.014, 1); b.inputs['Roughness'].default_value = 1.0; b.inputs['Sheen Weight'].default_value = 0.15
    box('panel', (2.9, 0.02, 0.9), (0, -0.012, 1.6), felt)
    t = text_obj('word', TEXT, 'DMSerifDisplay-Regular.ttf', 0.5, (0, -0.024, 1.6)); fit(t, 2.5)
    t.data.fill_mode = 'NONE'; bpy.ops.object.convert(target='CURVE')
    t = bpy.context.active_object; t.data.bevel_depth = 0.0028; t.data.bevel_resolution = 3
    t.data.materials.clear(); t.data.materials.append(wool())
    thread_curve('tail', [(1.27, -0.026, 1.45), (1.4, -0.06, 1.3), (1.42, -0.09, 1.05), (1.38, -0.11, 0.9)], 0.0018, fray=True)


VARIANTS = dict(A_steel=v_steel, B_neon=v_neon, C_glass=v_glass, D_stencil=v_stencil, E_cutout=v_cutout, F_sewn=v_sewn)
os.makedirs(OUT_DIR, exist_ok=True)
for key, fn in VARIANTS.items():
    if WHICH not in ('all', key):
        continue
    random.seed(7)
    scene, cam = base_scene()
    fn()
    render(scene, cam, os.path.join(OUT_DIR, f'logo-{key}.png'))
