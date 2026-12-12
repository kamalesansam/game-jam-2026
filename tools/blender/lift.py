"""Build the tower's lift car (the tower hunt, src/tower-main.js) in Blender and render it. Usage:
   Blender --background --factory-startup --python tools/blender/lift.py -- <out.jpg> [width height samples] [--cam a,b] [--export]

The car is seen from the inside only: wood panels between steel trims, a bronze mirror on the back wall, a handrail, a lit
ceiling, and by the doors a steel plate with five floor buttons and a small display. The doors, the buttons, the engraved
labels and the two displays leave the baked shell as moving parts (parts.glb): the game slides the doors, lights the rings
and draws the floor number on the displays.

Axes as in every room: the doors are in the north wall (Blender +Y, the game's -Z), because every lift door in the tower is
in a south wall and you walk south to step in.
"""
import bpy, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa
from mathutils import Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'lift-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 and argv[1].isdigit() else (960, 540, 48)

scene = reset()
W, D, H = 2.0, 1.7, 2.5          # inside: width (east-west), depth (north-south), height
DW, DH = 1.1, 2.15               # the door opening, the same as every lift door in the tower
PI = math.pi
WARM = (1.0, 0.86, 0.68)

# ---------------------------------------------------------------- materials
M_FLOOR = tiled('floor', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=0.9, tint=(0.34, 0.34, 0.36), rough_mul=0.6, metallic=0.0, coat=0.35, coat_rough=0.12)
M_WOOD = tiled('wood', tex_ph('dark_wood', 'diff'), tex_ph('dark_wood', 'nor'), arm_path=tex_ph('dark_wood', 'arm'),
               metres=1.3, tint=(0.62, 0.52, 0.44), rough_mul=0.75, metallic=0.0, coat=0.35, coat_rough=0.18)
M_STEEL = steel('steel', (0.55, 0.57, 0.6), rough=0.24, smudge=0.22)
M_STEEL_DARK = steel('steel_dark', (0.12, 0.125, 0.14), rough=0.3, smudge=0.2)
M_PLATE = steel('steel_plate', (0.62, 0.63, 0.65), rough=0.2, smudge=0.15)
M_DOOR = steel('steel_door', (0.5, 0.52, 0.55), rough=0.26, smudge=0.25)
M_MIRROR = solid('mirror', (0.36, 0.27, 0.19), rough=0.05, metallic=1.0)
M_BLACK = solid('black_paint', (0.012, 0.012, 0.014), rough=0.45)
M_CEIL = solid('ceiling', (0.035, 0.035, 0.038), rough=0.8)
M_GLASS = solid('display_glass', (0.004, 0.004, 0.005), rough=0.1, coat=1.0)
M_LIGHT = emitter('lift_light', WARM, 9.0)
M_CAP = solid('btn_cap', (0.8, 0.76, 0.68), rough=0.4)          # ivory plastic, lit from behind in the game
M_RING = steel('ring', (0.6, 0.61, 0.63), rough=0.2, smudge=0.1, brushed=False)
M_INK = solid('ink', (0.01, 0.01, 0.012), rough=0.6)
M_SCREEN = solid('display', (0.0, 0.0, 0.0), rough=0.3)

# ---------------------------------------------------------------- floor and ceiling
plane('floor', (W, D), (0, 0, 0), mat=M_FLOOR)
box('sill', (DW + 0.08, 0.14, 0.008), (0, D / 2 + 0.03, 0.004), M_STEEL_DARK, bevel=0.001)
box('ceiling', (W + 0.04, D + 0.04, 0.02), (0, 0, H + 0.01), M_CEIL)
LP = dict(w=1.25, d=0.85)
box('light_panel', (LP['w'], LP['d'], 0.012), (0, -0.05, H - 0.02), M_LIGHT)
for k, (sx, sy, px, py) in enumerate(((LP['w'] + 0.06, 0.03, 0, -0.05 - LP['d'] / 2 - 0.015), (LP['w'] + 0.06, 0.03, 0, -0.05 + LP['d'] / 2 + 0.015),
                                      (0.03, LP['d'], -LP['w'] / 2 - 0.015, -0.05), (0.03, LP['d'], LP['w'] / 2 + 0.015, -0.05))):
    box(f'light_frame_{k}', (sx, sy, 0.03), (px, py, H - 0.02), M_STEEL_DARK, bevel=0.002)

# ---------------------------------------------------------------- walls: a dark backing, and panels standing 14 mm off it
T = 0.014
box('back_backing', (W + 0.04, 0.02, H), (0, -D / 2 - 0.01, H / 2), M_BLACK)
box('west_backing', (0.02, D + 0.04, H), (-W / 2 - 0.01, 0, H / 2), M_BLACK)
box('east_backing', (0.02, D + 0.04, H), (W / 2 + 0.01, 0, H / 2), M_BLACK)
RET = (W - DW) / 2               # the wall each side of the doors
for k, sx in enumerate((-1, 1)):
    box(f'front_backing_{k}', (RET, 0.02, H), (sx * (DW / 2 + RET / 2), D / 2 + 0.01, H / 2), M_BLACK)
box('front_backing_top', (DW, 0.02, H - DH), (0, D / 2 + 0.01, (H + DH) / 2), M_BLACK)

KICK, TOP = 0.14, 2.32           # kick plate height; where the panels stop under the light slot
GAP = 0.012
# side walls: three wood panels each
PW = (D - 2 * GAP - 0.02) / 3
for side, sx in (('w', -1), ('e', 1)):
    x = sx * (W / 2 - T / 2)
    box(f'kick_{side}', (T, D, KICK), (x, 0, KICK / 2), M_STEEL_DARK, bevel=0.001)
    for i in range(3):
        y = -D / 2 + 0.01 + PW / 2 + i * (PW + GAP)
        box(f'panel_{side}_{i}', (T, PW, TOP - KICK - GAP), (x, y, (TOP + KICK + GAP) / 2), M_WOOD, bevel=0.0015)
    # a slot of light along the top of the wall, and a steel band over it
    box(f'cove_{side}', (0.008, D - 0.06, 0.022), (sx * (W / 2 - 0.004), 0, TOP + 0.03), M_LIGHT)
    box(f'band_{side}', (T, D, H - TOP - 0.055), (x, 0, (H + TOP + 0.055) / 2), M_STEEL, bevel=0.001)
# back wall: wood below the rail, a bronze mirror above it
BW = (W - 2 * GAP - 0.02) / 3
MIRROR_Z0 = 1.08
yb = -D / 2 + T / 2
box('kick_b', (W, T, KICK), (0, yb, KICK / 2), M_STEEL_DARK, bevel=0.001)
for i in range(3):
    x = -W / 2 + 0.01 + BW / 2 + i * (BW + GAP)
    box(f'panel_b_{i}', (BW, T, MIRROR_Z0 - KICK - 2 * GAP), (x, yb, (MIRROR_Z0 + KICK) / 2), M_WOOD, bevel=0.0015)
box('mirror', (W - 0.02, 0.008, TOP - MIRROR_Z0), (0, -D / 2 + 0.004, (TOP + MIRROR_Z0) / 2), M_MIRROR)
box('mirror_trim_0', (W - 0.02, 0.016, 0.012), (0, -D / 2 + 0.008, MIRROR_Z0 - 0.006), M_STEEL, bevel=0.001)
box('band_b', (W, T, H - TOP), (0, yb, (H + TOP) / 2), M_STEEL, bevel=0.001)
# front wall: steel each side of the doors and over them
yf = D / 2 - T / 2
for k, sx in enumerate((-1, 1)):
    box(f'return_{k}', (RET - 0.004, T, H), (sx * (DW / 2 + RET / 2 + 0.002), yf, H / 2), M_STEEL, bevel=0.001)
    box(f'jamb_{k}', (0.03, 0.09, DH), (sx * (DW / 2 + 0.015), D / 2 + 0.03, DH / 2), M_STEEL_DARK, bevel=0.001)
box('transom', (DW + 0.008, T, H - DH), (0, yf, (H + DH) / 2), M_STEEL, bevel=0.001)
box('head', (DW + 0.06, 0.09, 0.03), (0, D / 2 + 0.03, DH + 0.015), M_STEEL_DARK, bevel=0.001)

# handrails: a steel tube on three walls, on short posts
RAIL_Z, RAIL_R, OFF = 0.94, 0.019, 0.07
def rail(name, a, b):
    ax, ay = a; bx, by = b
    length = math.hypot(bx - ax, by - ay)
    cylinder(name, RAIL_R, length, ((ax + bx) / 2, (ay + by) / 2, RAIL_Z), M_STEEL, rot=(PI / 2, 0, math.atan2(by - ay, bx - ax) + PI / 2), verts=20)
def post(name, pos, axis):
    cylinder(name, 0.009, OFF, pos, M_STEEL_DARK, rot=(0, PI / 2, 0) if axis == 'x' else (PI / 2, 0, 0), verts=12)
rail('rail_b', (-W / 2 + 0.25, -D / 2 + OFF), (W / 2 - 0.25, -D / 2 + OFF))
rail('rail_w', (-W / 2 + OFF, -D / 2 + 0.3), (-W / 2 + OFF, D / 2 - 0.3))
rail('rail_e', (W / 2 - OFF, -D / 2 + 0.3), (W / 2 - OFF, D / 2 - 0.72))
for i, x in enumerate((-0.6, 0.0, 0.6)): post(f'post_b_{i}', (x, -D / 2 + OFF / 2, RAIL_Z), 'y')
for i, y in enumerate((-0.45, 0.45)): post(f'post_w_{i}', (-W / 2 + OFF / 2, y, RAIL_Z), 'x')
for i, y in enumerate((-0.45, 0.05)): post(f'post_e_{i}', (W / 2 - OFF / 2, y, RAIL_Z), 'x')

# ---------------------------------------------------------------- the doors: two leaves that part in the middle
doors = []
for name, sx in (('door_w', -1), ('door_e', 1)):
    leaf = box(name, (DW / 2 - 0.002, 0.03, DH), (sx * DW / 4, D / 2 + 0.035, DH / 2), M_DOOR, bevel=0.0015)
    doors.append(loose(leaf, name))

# ---------------------------------------------------------------- the button plate, on the east wall by the doors
PY, PZ = D / 2 - 0.36, 1.27                    # its centre: 36 cm from the front wall, at hand height
XF = W / 2 - T - 0.006                          # the face of the plate
box('plate', (0.006, 0.23, 0.68), (XF + 0.003, PY, PZ), M_PLATE, bevel=0.0012)
box('plate_display_glass', (0.004, 0.16, 0.072), (XF - 0.002, PY, PZ + 0.265), M_GLASS, bevel=0.0008)
cylinder('plate_key', 0.011, 0.006, (XF - 0.003, PY, PZ - 0.295), M_STEEL_DARK, rot=(0, PI / 2, 0), verts=20)
box('plate_key_slot', (0.002, 0.003, 0.011), (XF - 0.0062, PY, PZ - 0.295), M_BLACK)

# things on the east wall face -X: local +X runs south (the reader's right), local +Y is up
FACE_E = Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# things on the front wall face -Y: local +X runs east, local +Y is up
FACE_N = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

def text(name, body, size, pos, face, align='CENTER', mat=M_INK):
    c = bpy.data.curves.new(name, 'FONT')
    c.body = body; c.size = size; c.align_x = align; c.align_y = 'CENTER'; c.extrude = 0.0003; c.resolution_u = 6
    c.offset = size * 0.022          # a little heavier than the regular cut, as engraved letters are
    c.space_character = 1.08 if align == 'LEFT' else 1.0
    o = link(bpy.data.objects.new(name, c))
    m = face.copy(); m.translation = pos
    o.matrix_world = m
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object
    o.data.materials.append(mat)
    return o

def screen(name, size, pos, face):
    bpy.ops.mesh.primitive_plane_add(size=1)     # its UVs run 0 to 1: the game draws the floor number on it
    o = bpy.context.active_object
    o.name = name
    m = face.copy(); m.translation = pos
    o.matrix_world = m @ Matrix.Diagonal((size[0], size[1], 1, 1))
    o.data.materials.append(M_SCREEN)
    return o

STOPS = (('29', 'STUDIO'), ('24', 'SKYWALK'), ('21', 'GYM'), ('15', 'CAFE'), ('B1', 'CAR PARK'))
BY = PY + 0.068                                  # the buttons sit on the door side of the plate
labels = []
BUTTONS = {}
for i, (num, label) in enumerate(STOPS):
    z = PZ + 0.165 - i * 0.092
    ring = cylinder(f'ring_{num}', 0.0245, 0.005, (XF - 0.0025, BY, z), M_RING, rot=(0, PI / 2, 0), verts=40)
    cap = cylinder(f'cap_{num}', 0.019, 0.011, (XF - 0.0055, BY, z), M_CAP, rot=(0, PI / 2, 0), verts=40)
    for f in cap.data.polygons: f.use_smooth = len(f.vertices) == 4      # a flat face, a round side
    for f in ring.data.polygons: f.use_smooth = len(f.vertices) == 4
    digit = text(f'digit_{num}', num, 0.0195, (XF - 0.0111, BY, z), FACE_E)
    loose([cap, ring, digit], f'btn_{num}', origin=(XF, BY, z))
    BUTTONS[num] = to_game((XF - 0.011, BY, z))
    labels.append(text(f'label_{num}', label, 0.0125, (XF - 0.0003, BY - 0.04, z), FACE_E, align='LEFT'))
labels.append(text('label_floor', 'FLOOR', 0.0085, (XF - 0.0003, PY + 0.09, PZ + 0.315), FACE_E, align='LEFT'))
loose(labels, 'panel_labels')
loose(screen('display_panel', (0.135, 0.052), (XF - 0.0042, PY, PZ + 0.265), FACE_E), 'display_panel')
# over the doors
box('door_display_glass', (0.4, 0.006, 0.12), (0, D / 2 - T - 0.003, DH + 0.17), M_GLASS, bevel=0.001)
loose(screen('display_door', (0.34, 0.085), (0, D / 2 - T - 0.0065, DH + 0.17), FACE_N), 'display_door')

# ---------------------------------------------------------------- light
key = light('ceiling_key', 'AREA', (0, -0.05, H - 0.06), 22, WARM, shape='RECTANGLE', size=1.0, size_y=0.7)

# ---------------------------------------------------------------- cameras
CAMS = {
    'hero': camera('cam_hero', (-0.72, -0.5, 1.55), (0.95, 0.62, 1.22), 62),       # from the back corner: the plate and the doors
    'back': camera('cam_back', (0.15, 0.62, 1.55), (-0.3, -0.85, 1.2), 68),        # from the doors: the mirror and the rail
    'plate': camera('cam_plate', (0.42, 0.3, 1.36), (W / 2, PY, PZ + 0.02), 40),    # the buttons, as you stand to press one
    'up': camera('cam_up', (-0.5, 0.45, 1.2), (0.3, -0.2, 2.5), 70),
}


def setup(scene, width, height, samples, exposure=0.0):
    """Cycles on whatever this machine has: a GPU where there is one, the processor otherwise."""
    scene.render.engine = 'CYCLES'
    c = scene.cycles
    c.device = 'CPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('METAL', 'OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices: d.use = d.type == kind
                    c.device = 'GPU'
                    break
            except Exception:
                continue
    except Exception as e:
        print('cycles preferences not available:', e)
    c.samples = samples
    c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02
    try: c.use_denoising = True
    except Exception: pass
    c.max_bounces = 10; c.diffuse_bounces = 4; c.glossy_bounces = 6; c.transmission_bounces = 4; c.volume_bounces = 0
    c.caustics_reflective = False; c.caustics_refractive = False
    c.sample_clamp_indirect = 8.0
    scene.render.resolution_x = width; scene.render.resolution_y = height; scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 92
    scene.view_settings.exposure = exposure
    for name in ('AgX - Punchy', 'Punchy'):
        try:
            scene.view_settings.look = name; break
        except Exception:
            pass


setup(scene, RW, RH, SPP, exposure=0.6)
world = bpy.data.worlds.new('dark'); scene.world = world
world.use_nodes = True
bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None)
if bg: bg.inputs['Color'].default_value = (0, 0, 0, 1)

GLOW = ('lift_light',)
LOOKS = {'steel_door': ((0.5, 0.52, 0.55), 0.26, 1.0), 'btn_cap': ((0.8, 0.76, 0.68), 0.4, 0.0), 'ring': ((0.6, 0.61, 0.63), 0.24, 1.0),
         'ink': ((0.012, 0.012, 0.014), 0.6, 0.0), 'display': ((0, 0, 0), 0.3, 0.0)}


def write_json(out, parts):
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], parts=parts, live=['ceiling_key'],
        door=dict(pos=to_game((0, D / 2, 0)), width=DW, height=DH, leaves=['door_w', 'door_e'], travel=DW / 2),
        plate=dict(pos=to_game((XF, PY, PZ)), buttons=BUTTONS, stand=to_game((XF - 0.75, PY - 0.05, 0))),
        displays=dict(panel='display_panel', door='display_door'),
        spots=dict(start_a=to_game((0.1, 0.25, 0)), start_b=to_game((-0.62, -0.5, 0)), enter=to_game((0, D / 2 - 0.42, 0))),
        bakeGain=dict(floor=0.75, walls=0.55, dark=0.8), steelEnv=1.0,   # the wood sits as dark in the game as in the render
        fx=dict(exposure=0.9, envIntensity=0.9, rain=False, wetFloor=False, fog=dict(color=[0.02, 0.018, 0.016], density=0.02))))


if '--export' in argv:
    out = os.path.join(ROOT, 'public', 'rooms', 'lift')
    work = os.path.join(SRC, 'bake', 'lift')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    # 1. the car seen from its middle, for reflections on the steel, the mirror and the people in it
    render_env(scene, (0, 0, 1.45), os.path.join(out, 'env.hdr'), width=1024, samples=64)
    # 2. bake light and roughness into the floor, the wood and the dark fittings
    groups = {
        'floor': dict(mats=[M_FLOOR], size=(1024, 1024), normal=tex_ph('granite_tile', 'nor'), metres=0.9),
        'walls': dict(mats=[M_WOOD], size=(2048, 2048), normal=tex_ph('dark_wood', 'nor'), metres=1.3),
        'dark': dict(mats=[M_BLACK, M_CEIL, M_GLASS], size=(1024, 1024)),
    }
    exported = []
    for gname, g in groups.items():
        obj = join_group('shell_' + gname, g['mats'])
        if obj is None: continue
        lit, rough, k = bake_group(obj, g['size'], work, samples=96)
        set_material(obj, baked_material('baked_' + gname, lit, rough, k, g.get('normal'), g.get('metres', 1.0), g.get('strength', 1.0)))
        exported.append(obj)
    metal = join_group('shell_metal', [M_STEEL, M_STEEL_DARK, M_PLATE])
    plain = {'steel': ((0.55, 0.57, 0.6), 0.26), 'steel_dark': ((0.12, 0.125, 0.14), 0.34), 'steel_plate': ((0.62, 0.63, 0.65), 0.22)}
    for i, m in enumerate(list(metal.data.materials)):
        col, rough = plain[m.name]
        metal.data.materials[i] = solid('x_' + m.name, col, rough=rough, metallic=1.0)
    exported.append(metal)
    mirror = bpy.data.objects['mirror']
    mirror.data.materials[0] = solid('mirror_bronze', (0.36, 0.27, 0.19), rough=0.05, metallic=1.0)   # not an x_ metal: the game keeps it smooth
    bpy.ops.object.select_all(action='DESELECT'); mirror.select_set(True); bpy.context.view_layer.objects.active = mirror
    bpy.ops.object.convert(target='MESH')
    exported.append(mirror)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    parts = export_parts(os.path.join(out, 'parts.glb'), LOOKS)
    write_json(out, parts)
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
