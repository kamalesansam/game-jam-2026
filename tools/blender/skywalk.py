"""The skywalk at 11:11 PM, for the home screen. Built in the eight steps: model, base colour, texture,
shading, lighting, fog, rain, post. Usage:
   Blender --background --factory-startup --python skywalk.py -- <out.png> [width height samples] [--lead path.fbx] [--cam home]
Blender axes: +X along the skywalk, +Y towards the far glass wall, +Z up.
"""
import bpy, bmesh, math, os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import *  # noqa
from mathutils import Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
PH = os.path.join(ROOT, 'assets-src', 'skywalk')   # fetched by tools/fetch_skywalk.py
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'skywalk-blender.png')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 and argv[1].isdigit() else (1280, 720, 64)
LEAD = argv[argv.index('--lead') + 1] if '--lead' in argv else None
CAM = argv[argv.index('--cam') + 1] if '--cam' in argv else 'home'
FRAME = 60

lib.ph = lambda aid, res='1k': os.path.join(PH, aid, f'{aid}_{res}.gltf')
lib.model_path = lambda mid: lib.ph(mid)
tex = lambda aid, kind: os.path.join(PH, aid, f'{aid}_{kind}.jpg')

scene = reset()
scene.frame_set(FRAME)
PI = math.pi
L_, W, H = 18.0, 3.4, 3.1          # length along X, width along Y, height
WARM = (1.0, 0.46, 0.16)
COOL = (0.32, 0.5, 1.0)
RED = (1.0, 0.05, 0.03)

# ---------------------------------------------------------------- materials (steps 2 to 4)
M_FLOOR = tiled('floor', tex('concrete_floor_worn_001', 'diff'), tex('concrete_floor_worn_001', 'nor'), arm_path=tex('concrete_floor_worn_001', 'arm'),
                metres=2.2, tint=(0.16, 0.17, 0.19), rough_mul=0.6, metallic=0.0, coat=0.5, coat_rough=0.04, wet=dict(amount=0.75, scale=0.55))
M_CEIL = tiled('ceiling', tex('painted_concrete', 'diff'), tex('painted_concrete', 'nor'), arm_path=tex('painted_concrete', 'arm'),
               metres=2.0, tint=(0.05, 0.05, 0.055), rough_mul=1.0, metallic=0.0, grime=dict(amount=0.8, scale=2.0))
M_WALL = tiled('end_wall', tex('painted_concrete', 'diff'), tex('painted_concrete', 'nor'), arm_path=tex('painted_concrete', 'arm'),
               metres=1.6, tint=(0.09, 0.095, 0.1), rough_mul=0.9, metallic=0.0, grime=dict(amount=0.9, scale=2.6))
M_FRAME = steel('frame', (0.05, 0.052, 0.058), rough=0.28, smudge=0.3, brushed=False)
M_STEEL = steel('steel', (0.5, 0.52, 0.55), rough=0.22, smudge=0.25)
M_PLATE = tiled('plate', tex('metal_plate_02', 'diff'), tex('metal_plate_02', 'nor'), arm_path=tex('metal_plate_02', 'arm'),
                metres=1.2, tint=(0.25, 0.26, 0.28), rough_mul=0.8)
M_BLACK = solid('black', (0.01, 0.011, 0.013), rough=0.4, coat=0.3)


def glass(name, rough=0.0, ior=1.5, color=(1, 1, 1)):
    m, nt, b = lib._nodes(name)
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough
    b.inputs['IOR'].default_value = ior
    return m


def pane_glass(name):
    """Glass with a film of water: faint smears and a grime band at the bottom, where rain dries."""
    m, nt, b = lib._nodes(name)
    N, Lk = nt.nodes, nt.links
    b.inputs['Base Color'].default_value = (0.92, 0.95, 0.97, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['IOR'].default_value = 1.5
    tc = N.new('ShaderNodeTexCoord')
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3.0; n.inputs['Detail'].default_value = 10
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 0.25)
    Lk.new(tc.outputs['Object'], mp.inputs['Vector']); Lk.new(mp.outputs['Vector'], n.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.35; mr.inputs['From Max'].default_value = 0.75
    mr.inputs['To Min'].default_value = 0.0; mr.inputs['To Max'].default_value = 0.09
    Lk.new(n.outputs['Fac'], mr.inputs['Value']); Lk.new(mr.outputs['Result'], b.inputs['Roughness'])
    return m


M_PANE = pane_glass('pane')
M_WATER = glass('water', ior=1.333, color=(0.96, 0.98, 1.0))
M_RAIN = glass('rain', ior=1.333, color=(0.9, 0.95, 1.0))

# ---------------------------------------------------------------- the skywalk (step 1)
x0, x1 = -L_ / 2, L_ / 2
plane('floor', (L_, W), (0, 0, 0), mat=M_FLOOR)
plane('ceiling', (L_, W), (0, 0, H), rot=(PI, 0, 0), mat=M_CEIL)
plane('end_wall', (W, H), (x1, 0, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)
plane('start_wall', (W, H), (x0, 0, H / 2), rot=(PI / 2, 0, PI / 2), mat=M_WALL)
# a doorway in the end wall, dark beyond: the other tower
box('door_frame', (0.06, 1.3, 2.2), (x1 - 0.03, -0.6, 1.1), M_FRAME, bevel=0.004)
box('door_void', (0.02, 1.18, 2.12), (x1 - 0.07, -0.6, 1.06), M_BLACK)
# steel frame: posts every 1.8 m on both sides, a sill and a head beam, ceiling ribs
POSTS = [x0 + 0.9 + i * 1.8 for i in range(10)]
for side in (-1, 1):
    y = side * W / 2
    for i, px in enumerate(POSTS):
        box(f'post_{side}_{i}', (0.09, 0.14, H), (px, y, H / 2), M_FRAME, bevel=0.008)
    box(f'sill_{side}', (L_, 0.2, 0.14), (0, y - side * 0.03, 0.07), M_FRAME, bevel=0.006)
    box(f'head_{side}', (L_, 0.2, 0.22), (0, y - side * 0.03, H - 0.11), M_FRAME, bevel=0.006)
    box(f'transom_{side}', (L_, 0.06, 0.05), (0, y, 1.05), M_FRAME, bevel=0.004)
    # glass between posts, a little outside the frame line
    for i in range(len(POSTS) - 1):
        cx = (POSTS[i] + POSTS[i + 1]) / 2
        p = box(f'pane_{side}_{i}', (1.7, 0.012, H - 0.36), (cx, y + side * 0.04, H / 2), M_PANE)
        p.visible_shadow = False
for i, px in enumerate(POSTS):
    box(f'rib_{i}', (0.12, W, 0.16), (px, 0, H - 0.08), M_FRAME, bevel=0.006)
# a strip of plate down the middle of the floor: the deck
box('deck_l', (L_, 0.04, 0.012), (0, -0.62, 0.006), M_STEEL, bevel=0.002)
box('deck_r', (L_, 0.04, 0.012), (0, 0.62, 0.006), M_STEEL, bevel=0.002)

# props: a wall sconce, a bin, a wet-floor sign
place('sconce', 'industrial_wall_sconce', (POSTS[3] + 0.06, -W / 2 + 0.1, 2.25), rz=0.0, height=0.36)
place('bin', 'metal_trash_can', (x1 - 0.5, 1.15, 0), rz=0.6, height=0.8)
place('sign', 'WetFloorSign_01', (POSTS[7] - 0.2, 1.1, 0), rz=-0.9, height=0.62)

# ---------------------------------------------------------------- the 11:11 clock above the far door
box('clock_case', (0.08, 1.15, 0.42), (x1 - 0.05, 0.75, 2.45), M_BLACK, bevel=0.01)
font_path = os.path.join(PH, 'DSEG7Classic-Bold.ttf')
bpy.ops.object.text_add(location=(x1 - 0.095, 0.75 + 0.48, 2.31), rotation=(PI / 2, 0, -PI / 2))
clock = bpy.context.active_object; clock.name = 'clock_digits'
clock.data.body = '11:11'
clock.data.space_character = 1.15
if os.path.exists(font_path):
    clock.data.font = bpy.data.fonts.load(font_path)
clock.data.size = 0.3
clock.data.materials.append(emitter('led', RED, 60.0))
glass_front = box('clock_glass', (0.006, 1.08, 0.36), (x1 - 0.1, 0.75, 2.45), glass('clock_glass', rough=0.15, color=(0.6, 0.6, 0.6)))
glass_front.visible_shadow = False

# ---------------------------------------------------------------- the city outside, both sides
random.seed(11)
M_LIT = [emitter(f'lit_{i}', c, s) for i, (c, s) in enumerate([((1.0, 0.72, 0.42), 6.0), ((0.75, 0.85, 1.0), 4.0), ((1.0, 0.85, 0.65), 3.0)])]
M_NEON = [emitter('neon_red', (1.0, 0.08, 0.05), 25.0), emitter('neon_blue', (0.2, 0.45, 1.0), 20.0), emitter('neon_copper', (1.0, 0.45, 0.15), 18.0)]
for side in (1, -1):
    for k in range(14):
        fx = -90 + k * 14 + random.uniform(-4, 4)
        dist = random.uniform(38, 160)
        h = random.uniform(60, 140)
        top = random.uniform(-2, 45)
        mid = random.choice(['modular_urban_apartments_facade', 'modular_factory_facade'])
        f = place(f'tower_{side}_{k}', mid, (fx, side * dist, top - h), rz=(0 if side > 0 else PI), height=h, live=False)
        # lit windows in a grid on the face of each tower
        for r in range(140):
            if random.random() < 0.45:
                continue
            wx = fx + random.uniform(-6, 6)
            wz = top - random.uniform(0, 70)
            plane(f'win_{side}_{k}_{r}', (random.uniform(0.9, 1.6), random.uniform(1.1, 1.8)), (wx, side * (dist - 1.0), wz),
                  rot=(PI / 2, 0, 0 if side > 0 else PI), mat=random.choice(M_LIT))
    for s in range(4):
        plane(f'sign_{side}_{s}', (random.uniform(3, 7), random.uniform(0.8, 1.6)), (random.uniform(-40, 40), side * random.uniform(30, 60), random.uniform(-18, 10)),
              rot=(PI / 2, 0, 0 if side > 0 else PI), mat=random.choice(M_NEON))
# the street far below, wet
plane('street', (200, 200), (0, 0, -42), mat=tiled('street', tex('concrete_floor_worn_001', 'diff'), tex('concrete_floor_worn_001', 'nor'),
      arm_path=tex('concrete_floor_worn_001', 'arm'), metres=6, tint=(0.05, 0.05, 0.06), rough_mul=0.5, wet=dict(amount=0.9, scale=0.05)))
for i in range(14):
    light(f'street_{i}', 'POINT', (random.uniform(-60, 60), random.choice((-1, 1)) * random.uniform(6, 14), -38), 4000,
          random.choice([WARM, (1.0, 0.6, 0.3)]), shadow_soft_size=0.4)

world = bpy.data.worlds.new('night'); world.use_nodes = True
nt = world.node_tree
bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
hdr = os.path.join(PH, 'shanghai_bund_2k.hdr')
if os.path.exists(hdr):
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(hdr)
    mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(200))
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    hue = nt.nodes.new('ShaderNodeHueSaturation'); hue.inputs['Saturation'].default_value = 0.55; hue.inputs['Value'].default_value = 0.6
    nt.links.new(env.outputs['Color'], hue.inputs['Color']); nt.links.new(hue.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.35
else:
    bg.inputs['Color'].default_value = (0.01, 0.015, 0.035, 1)
scene.world = world

# ---------------------------------------------------------------- the lead (stand-in until the characters thread lands)
LEAD_POS = (0.4, 0.15, 0.0)


def pose_rocketbox(arm):
    """Arms down, weight on one leg, head turned a little: a person waiting, not a T-pose."""
    pb = arm.pose.bones
    def rot(name, x=0, y=0, z=0):
        b = pb.get(name)
        if b is None: return
        b.rotation_mode = 'XYZ'
        b.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))
    return pb, rot


if LEAD and os.path.exists(LEAD):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=LEAD, use_image_search=True)
    objs = [o for o in bpy.data.objects if o not in before]
    tex_dir = os.path.join(os.path.dirname(os.path.dirname(LEAD)), 'Textures')
    for im in bpy.data.images:   # Rocketbox files point at the artist's own disk: relink by file name
        cand = os.path.join(tex_dir, os.path.basename(im.filepath))
        if os.path.exists(cand):
            im.filepath = cand
            if 'normal' in cand or 'specular' in cand: im.colorspace_settings.name = 'Non-Color'
    arm = next((o for o in objs if o.type == 'ARMATURE'), None)
    root = arm or objs[0]
    mn, mx = bounds(objs)
    s = 1.78 / (mx.z - mn.z) if mx.z > mn.z else 1.0
    root.scale = [v * s for v in root.scale]
    bpy.context.view_layer.update()
    mn, mx = bounds(objs)
    root.location.x += LEAD_POS[0] - (mn.x + mx.x) / 2
    root.location.y += LEAD_POS[1] - (mn.y + mx.y) / 2
    root.location.z += -mn.z
    root.rotation_euler.z += math.radians(-120)
    if arm and os.environ.get('POSE_JSON'):
        import json
        for name, r in json.loads(open(os.environ['POSE_JSON']).read()).items():
            b = arm.pose.bones.get(name)
            if b:
                b.rotation_mode = 'XYZ'; b.rotation_euler = [math.radians(v) for v in r]
    for o in objs:
        if o.type == 'MESH':
            for slot in o.material_slots:
                m = slot.material
                if m and m.use_nodes:
                    bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                    if bsdf:
                        bsdf.inputs['Specular IOR Level'].default_value = 0.35
                        bsdf.inputs['Roughness'].default_value = 0.6
                        bsdf.inputs['Subsurface Weight'].default_value = 0.08 if 'head' in m.name.lower() else 0.0

# ---------------------------------------------------------------- lighting (step 5): one warm, one cool, the red clock, the rest dark
light('sconce_light', 'POINT', (POSTS[3] + 0.06, -W / 2 + 0.3, 2.12), 55, WARM, shadow_soft_size=0.05)
light('sconce_pool', 'SPOT', (POSTS[3] + 0.06, -W / 2 + 0.3, 2.2), 260, WARM, target=(POSTS[3] + 0.4, -0.3, 0),
      spot_size=math.radians(100), spot_blend=0.9, shadow_soft_size=0.05)
moon = light('city_rim', 'AREA', (LEAD_POS[0] - 1.6, W / 2 + 2.5, 3.4), 2200, COOL, target=(LEAD_POS[0], LEAD_POS[1], 1.3),
             shape='RECTANGLE', size=4.0, size_y=2.0)
moon.visible_camera = False; moon.visible_glossy = False; moon.visible_transmission = False
light('clock_glow', 'AREA', (x1 - 0.3, 0.75, 2.2), 45, RED, target=(LEAD_POS[0], LEAD_POS[1], 1.5), shape='RECTANGLE', size=0.8, size_y=0.3)
light('red_rim', 'SPOT', (x1 - 1.5, 1.0, 2.0), 90, RED, target=(LEAD_POS[0], LEAD_POS[1], 1.45), spot_size=math.radians(22), spot_blend=0.6, shadow_soft_size=0.1)

# ---------------------------------------------------------------- fog (step 6): a thin haze inside, a heavy wet mist outside
fog('fog_in', (x0 + 0.01, -W / 2 + 0.02, 0.01), (x1 - 0.01, W / 2 - 0.02, H - 0.01), density=0.007, anisotropy=0.65, color=(0.85, 0.9, 1.0))
fog('fog_out', (-70, W / 2 + 0.2, -40), (70, 75, 40), density=0.005, anisotropy=0.5, color=(0.7, 0.8, 1.0))
fog('fog_out_b', (-70, -75, -40), (70, -W / 2 - 0.2, 40), density=0.005, anisotropy=0.5, color=(0.7, 0.8, 1.0))

# ---------------------------------------------------------------- rain (step 7)
rain_coll = bpy.data.collections.new('rain'); scene.collection.children.link(rain_coll)


def drop_mesh(name, r, flat, stretch=1.0, segs=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=segs // 2 + 2, radius=r)
    for v in bm.verts:
        v.co.y *= flat           # flattened against the glass (glass normal is Y)
        if v.co.z < 0: v.co.z *= stretch   # beads sag: heavier at the bottom
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(M_WATER)
    return me


BEADS = [drop_mesh(f'bead_{i}', r, 0.45, s) for i, (r, s) in enumerate([(0.0022, 1.0), (0.0035, 1.15), (0.0052, 1.3), (0.0075, 1.55)])]


def rivulet_mesh(name, length):
    """A run of water down the glass: a thin wandering tube that ends in a heavy bead."""
    pts = []
    x = 0.0
    n = int(length / 0.012)
    for i in range(n):
        x += random.uniform(-0.0025, 0.0025)
        pts.append((x, 0, -i * 0.012))
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts): p.co = (*c, 1)
    for i, p in enumerate(sp.points): p.radius = 0.6 + 0.4 * (i / len(pts))
    cu.bevel_depth = 0.0012; cu.bevel_resolution = 2
    ob = bpy.data.objects.new(name, cu); rain_coll.objects.link(ob)
    ob.scale = (1, 0.5, 1)
    cu.materials.append(M_WATER)
    end = bpy.data.objects.new(name + '_end', BEADS[2]); rain_coll.objects.link(end)
    end.location = (x, 0, pts[-1][2]); end.parent = ob
    return ob


def particles(obj, name, inst, count, size, rand=0.4, seed=0):
    """Scatter copies of a mesh over an object's faces, as instances: fast to build, cheap to render."""
    ps = obj.modifiers.new(name, 'PARTICLE_SYSTEM').particle_system
    st = ps.settings
    st.type = 'HAIR'; st.use_advanced_hair = True; st.count = count; st.hair_length = 1.0
    st.emit_from = 'FACE'; st.distribution = 'RAND'; st.use_rotations = True; st.rotation_mode = 'NOR'
    st.render_type = 'OBJECT'; st.instance_object = inst; st.particle_size = size; st.size_random = rand
    st.use_rotation_instance = True
    ps.seed = seed
    return ps


def holder(name, me):
    o = bpy.data.objects.new(name, me); rain_coll.objects.link(o); o.location = (0, 0, -100)
    return o


BEAD_OBJS = [holder(f'bead_src_{i}', m) for i, m in enumerate(BEADS)]
for o in BEAD_OBJS:
    o.rotation_euler = (0, 0, PI / 2)   # the flattened axis follows the pane normal
    o.visible_shadow = False
M_NONE = bpy.data.materials.new('invisible'); M_NONE.use_nodes = True
_nt = M_NONE.node_tree
for _n in list(_nt.nodes):
    if _n.type == 'BSDF_PRINCIPLED': _nt.nodes.remove(_n)
_nt.links.new(_nt.nodes.new('ShaderNodeBsdfTransparent').outputs['BSDF'], next(n for n in _nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])


def wet_pane(side, i, cx):
    """Beads and runs on the outside of one pane: an invisible skin on the glass carries the beads as particles,
    twice as dense in the bottom band where water gathers."""
    y = side * (W / 2 + 0.04) + side * 0.0065
    zb, zt = 0.18, H - 0.18
    near = abs(cx - 0.5) < 5
    for band, (z0_, z1_, dens) in enumerate([(zb, 0.9, 1.6), (0.9, zt, 1.0)]):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(cx, y, (z0_ + z1_) / 2), rotation=(PI / 2 * side, 0, 0))
        sk = bpy.context.active_object; sk.name = f'skin_{side}_{i}_{band}'
        sk.scale = (1.68, z1_ - z0_, 1); bpy.ops.object.transform_apply(scale=True)
        sk.data.materials.append(M_NONE); sk.visible_shadow = False
        base = (4200 if near else 1800) if side > 0 else 600
        for j, (src, w) in enumerate(zip(BEAD_OBJS, [0.5, 0.3, 0.14, 0.06])):
            particles(sk, f'beads{j}', src, int(base * dens * w * (z1_ - z0_) / 2.6), 1.0, 0.45, seed=i * 31 + band * 7 + j)
    for k in range(16 if side > 0 else 4):
        r = rivulet_mesh(f'run{side}_{i}_{k}', random.uniform(0.25, 1.1))
        r.location = (cx + random.uniform(-0.8, 0.8), y, random.uniform(1.2, zt))
        r.visible_shadow = False


for side in (1, -1):
    for i in range(len(POSTS) - 1):
        cx = (POSTS[i] + POSTS[i + 1]) / 2
        if side < 0 and abs(cx - LEAD_POS[0]) > 6: continue
        wet_pane(side, i, cx)

# falling rain outside: a particle emitter above each side; real drops, motion-blurred by the shutter
drop = bpy.data.meshes.new('raindrop')
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=0.0035); bm.to_mesh(drop); bm.free()
drop.materials.append(M_RAIN)
drop_obj = holder('raindrop_src', drop); drop_obj.visible_shadow = False
for side in (1, -1):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, side * (W / 2 + 4.8), 9.0))
    em = bpy.context.active_object; em.name = f'rain_emitter_{side}'; em.scale = (26, 9, 1); bpy.ops.object.transform_apply(scale=True)
    em.hide_render = True
    ps = em.modifiers.new('rain', 'PARTICLE_SYSTEM').particle_system; st = ps.settings
    st.count = 60000 if side > 0 else 20000; st.frame_start = 1; st.frame_end = FRAME + 2; st.lifetime = 60
    st.emit_from = 'FACE'; st.normal_factor = 0; st.object_align_factor = (0.6, 0, -9.5); st.factor_random = 0.4
    st.render_type = 'OBJECT'; st.instance_object = drop_obj; st.particle_size = 1.0; st.size_random = 0.5
    st.effector_weights.gravity = 0.0
    ps.seed = 5 + side
for f in range(1, FRAME + 1):
    scene.frame_set(f)

# water inside: a few puddle splashes by the leaking frame, rings in the puddles
for k in range(60):
    o = bpy.data.objects.new(f'splash_{k}', BEADS[0]); rain_coll.objects.link(o)
    o.location = (random.uniform(-2.5, 3.5), random.uniform(0.9, 1.6), random.uniform(0.002, 0.05))
    o.scale = (1.0, 2.2, 1.0)


def ripple(name, pos, r):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=r * 0.045, major_segments=48, minor_segments=6, location=pos)
    o = bpy.context.active_object; o.name = name
    o.scale = (1, 1, 0.18)
    o.data.materials.append(M_WATER); bpy.ops.object.shade_smooth()
    o.visible_shadow = False
    return o


for k in range(14):
    cx, cy = random.uniform(-3, 4), random.uniform(0.6, 1.55)
    for j in range(random.randint(1, 3)):
        ripple(f'ring_{k}_{j}', (cx, cy, 0.0005), 0.02 + j * 0.035 + random.uniform(0, 0.02))

# ---------------------------------------------------------------- camera, motion blur, render (step 8 in the compositor and in the game)
CAMS = {
    'home': camera('cam_home', (-3.3, -1.25, 1.5), (2.2, 1.05, 1.32), 38, fstop=2.0, focus=(LEAD_POS[0], LEAD_POS[1], 1.5)),
    'wide': camera('cam_wide', (-7.5, -1.2, 1.7), (4, 0.6, 1.2), 50),
    'glass': camera('cam_glass', (0.0, 0.9, 1.5), (0.4, 3.0, 1.4), 30, fstop=2.8, focus=(0.4, W / 2 + 0.05, 1.45)),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.6, look='AgX - Punchy')
scene.cycles.volume_bounces = 1
scene.render.use_motion_blur = True
scene.render.motion_blur_shutter = 1.0
scene.render.image_settings.file_format = 'PNG'
if '--save' in argv:
    bpy.ops.wm.save_as_mainfile(filepath=argv[argv.index('--save') + 1])
render(scene, CAMS[CAM], OUT)
