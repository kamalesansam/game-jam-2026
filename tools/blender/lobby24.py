"""Build the lift lobby of floor 24, the room behind the skywalk's east tower door, and render it. Usage:
   Blender --background --factory-startup --python tools/blender/lobby24.py -- <out.jpg> [width height samples] [--cam a,b] [--export]

Level 1 ends in the east doorway. From there the leads walk on: a limestone lobby, two lifts in its far wall, the call
plate and the floor's number between them, a bench, the planter by the door. The north lift is the one that comes: its
two landing leaves leave the baked shell as moving parts, and the game stands the tower's own car (tools/blender/lift.py)
right behind them, so the doorway opens on the real car.

The skywalk already draws a lobby there, but only as something seen through the door from the span: coarse light, slabs
for lift doors. This room is built just inside that one (every wall a few centimetres in from the old wall, the ceiling
under the old ceiling, the lift wall 2 m nearer so the car and its shaft fit in front of the old back wall), so it hides
it completely and nothing of the skywalk's own files changes.

Axes as in every room (Blender +X east, +Y north, +Z up). The room's own origin is the middle of its floor; in the
skywalk it stands at ORIGIN (the skywalk's metres), which room.json carries as "at".
"""
import bpy, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa
from mathutils import Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'lobby24-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 and argv[1].isdigit() else (960, 540, 48)

scene = reset()
PI = math.pi
# the old lobby runs from x 7.25 to 12.65, y -2.6 to 2.6, 3.0 high (skywalk_ends.py, "the lift lobby seen through the door")
ORIGIN = (8.935, 0.0, 0.0)       # the middle of this room's floor, in the skywalk's metres
HX, HY, H = 1.665, 2.56, 2.86    # half depth (east-west), half width (north-south), height
TW, TH = 2.0, 2.45               # the tower door's opening in the west wall, as the skywalk cut it
DW, DH = 1.1, 2.15               # a lift doorway, the same as the car's and every lift door in the tower
LIFTS = (('a', 1.35), ('b', -1.35))   # the lift that comes (north), and the one that never does
WARM = (1.0, 0.8, 0.6)
AMBER = (1.0, 0.5, 0.16)
T = 0.02                         # how thick the walls are built

# ---------------------------------------------------------------- materials
M_FLOOR = tiled('floor', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=1.2, tint=(0.46, 0.46, 0.48), rough_mul=0.5, metallic=0.0, coat=0.5, coat_rough=0.08)
M_STONE = tiled('stone', tex_ph('marble_01', 'diff'), tex_ph('marble_01', 'nor'), arm_path=tex_ph('marble_01', 'arm'),
                metres=2.3, tint=(1.0, 0.97, 0.93), rough_mul=0.85, metallic=0.0)
M_WOOD = tiled('wood', tex_ph('dark_wood', 'diff'), tex_ph('dark_wood', 'nor'), arm_path=tex_ph('dark_wood', 'arm'),
               metres=1.3, tint=(0.62, 0.52, 0.44), rough_mul=0.75, metallic=0.0, coat=0.3, coat_rough=0.2)
M_BRONZE = steel('bronze', (0.2, 0.15, 0.1), rough=0.3, smudge=0.2)
M_STEEL_DARK = steel('steel_dark', (0.12, 0.125, 0.14), rough=0.3, smudge=0.2)
M_PLATE = steel('steel_plate', (0.62, 0.63, 0.65), rough=0.2, smudge=0.15)
M_DOOR = steel('steel_door', (0.5, 0.52, 0.55), rough=0.26, smudge=0.25)
M_RING = steel('ring', (0.6, 0.61, 0.63), rough=0.2, smudge=0.1, brushed=False)
M_CEIL = solid('ceiling', (0.035, 0.035, 0.038), rough=0.85)
M_BLACK = solid('black_paint', (0.012, 0.012, 0.014), rough=0.5)
M_POT = solid('planter', (0.05, 0.046, 0.042), rough=0.55)
M_GLASS = solid('display_glass', (0.004, 0.004, 0.005), rough=0.1, coat=1.0)
M_CAP = solid('btn_cap', (0.8, 0.76, 0.68), rough=0.4)          # ivory plastic, lit from behind in the game
M_LIGHT = emitter('lobby_light', WARM, 24.0)
M_SPOT = emitter('lobby_spot', WARM, 60.0)
M_AMBER = emitter('lobby_amber', AMBER, 5.0)

# ---------------------------------------------------------------- floor and ceiling
plane('floor', (2 * HX, 2 * HY), (0, 0, 0.004), mat=M_FLOOR)
box('threshold', (0.05, TW, 0.006), (-HX - 0.005, 0, 0.004), M_STEEL_DARK, bevel=0.001)
box('ceiling', (2 * HX + 0.04, 2 * HY + 0.04, 0.02), (0, 0, H + 0.01), M_CEIL)
# a line of light across the ceiling, and a slot along the lift wall that washes it from above
box('line_light', (0.05, 3.2, 0.006), (-0.3, 0, H - 0.003), M_LIGHT)
for k, sx in enumerate((-1, 1)):
    box(f'line_trim_{k}', (0.012, 3.24, 0.014), (-0.3 + sx * 0.031, 0, H - 0.007), M_STEEL_DARK)
box('wash_light', (0.06, 2 * HY - 0.5, 0.006), (HX - 0.13, 0, H - 0.003), M_LIGHT)
box('wash_pelmet', (0.012, 2 * HY, 0.07), (HX - 0.21, 0, H - 0.035), M_CEIL)
for k, (x, y) in enumerate(((-1.0, -1.7), (0.35, -1.7), (-1.0, 1.7))):          # three small downlights: the bench, the planter
    cylinder(f'down_{k}', 0.04, 0.006, (x, y, H - 0.003), M_SPOT, verts=24)
    cylinder(f'down_ring_{k}', 0.052, 0.01, (x, y, H - 0.006), M_STEEL_DARK, verts=24)

# ---------------------------------------------------------------- walls: limestone, a dark steel skirting
SK = 0.1
def wall_x(name, x, y0, y1, z0=0.0, z1=H, face=1):
    """A piece of a wall that faces along x (the west and east walls): from y0 to y1. face: +1 looks west, -1 east."""
    box(name, (T, y1 - y0, z1 - z0), (x + face * T / 2, (y0 + y1) / 2, (z0 + z1) / 2), M_STONE)
    if z0 == 0.0:
        box(name + '_skirt', (0.012, y1 - y0, SK), (x - face * 0.006, (y0 + y1) / 2, SK / 2), M_STEEL_DARK, bevel=0.001)

for name, sy in (('n', 1), ('s', -1)):
    box(f'wall_{name}', (2 * HX, T, H), (0, sy * (HY + T / 2), H / 2), M_STONE)
    box(f'skirt_{name}', (2 * HX, 0.012, SK), (0, sy * (HY - 0.006), SK / 2), M_STEEL_DARK, bevel=0.001)
# west: the tower door's opening, dressed in bronze on this side
wall_x('wall_w_s', -HX, -HY, -TW / 2, face=-1)
wall_x('wall_w_n', -HX, TW / 2, HY, face=-1)
wall_x('wall_w_top', -HX, -TW / 2, TW / 2, z0=TH, face=-1)
for k, sy in enumerate((-1, 1)):
    box(f'arch_jamb_{k}', (0.05, 0.06, TH), (-HX - 0.005, sy * (TW / 2 + 0.03), TH / 2), M_BRONZE, bevel=0.0015)
box('arch_head', (0.05, TW + 0.12, 0.06), (-HX - 0.005, 0, TH + 0.03), M_BRONZE, bevel=0.0015)
# east: two lifts. Each has a bronze frame 10 cm wide round a 1.1 by 2.15 m doorway
FW = 0.1                          # the frame's width
edges = [-HY] + [v for _, y in sorted(LIFTS, key=lambda l: l[1]) for v in (y - DW / 2 - FW, y + DW / 2 + FW)] + [HY]
for k in range(0, len(edges), 2):
    wall_x(f'wall_e_{k // 2}', HX, edges[k], edges[k + 1])
doors = []
for name, y in LIFTS:
    wall_x(f'wall_e_over_{name}', HX, y - DW / 2 - FW, y + DW / 2 + FW, z0=DH + 0.12)
    for k, sy in enumerate((-1, 1)):
        box(f'frame_{name}_{k}', (0.135, FW, DH), (HX + 0.0525, y + sy * (DW / 2 + FW / 2), DH / 2), M_BRONZE, bevel=0.0015)
    box(f'frame_{name}_head', (0.135, DW + 2 * FW, 0.12), (HX + 0.0525, y, DH + 0.06), M_BRONZE, bevel=0.0015)
    box(f'sill_{name}', (0.095, DW, 0.008), (HX + 0.0475, y, 0.006), M_STEEL_DARK, bevel=0.001)
    for side, sy in (('n', 1), ('s', -1)):
        leaf = box(f'ldoor_{name}_{side}', (0.03, DW / 2 - 0.002, DH), (HX + 0.055, y + sy * DW / 4, DH / 2), M_DOOR, bevel=0.0015)
        if name == 'a': doors.append(loose(leaf, f'ldoor_{side}'))
    # the floor it stands at, in amber on black glass over the doorway
    box(f'ind_glass_{name}', (0.006, 0.3, 0.1), (HX - 0.003, y, DH + 0.3), M_GLASS, bevel=0.001)
    box(f'ind_frame_{name}', (0.004, 0.33, 0.13), (HX - 0.002, y, DH + 0.3), M_STEEL_DARK, bevel=0.001)

# things on the east wall face -X: local +X runs south (the reader's right), local +Y is up
FACE_E = Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

def text(name, body, size, pos, mat, depth=0.0003, weight=0.022):
    c = bpy.data.curves.new(name, 'FONT')
    c.body = body; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = depth; c.resolution_u = 8
    c.offset = size * weight
    o = link(bpy.data.objects.new(name, c))
    m = FACE_E.copy(); m.translation = pos
    o.matrix_world = m
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object
    o.data.materials.append(mat)
    SHELL.append(o)
    return o

text('ind_a', '24', 0.075, (HX - 0.0068, LIFTS[0][1], DH + 0.3), M_AMBER)
text('ind_b', '9', 0.075, (HX - 0.0068, LIFTS[1][1], DH + 0.3), M_AMBER)
# between the lifts: the floor's number in bronze, its name under it, and the call plate at hand height
text('sign_24', '24', 0.36, (HX - 0.005, 0, 1.86), M_BRONZE, depth=0.005, weight=0.0)
text('sign_name', 'SKYWALK', 0.075, (HX - 0.003, 0, 1.55), M_BRONZE, depth=0.003, weight=0.01)
CALL = (HX - 0.003, 0.0, 1.12)
box('call_plate', (0.006, 0.1, 0.24), CALL, M_PLATE, bevel=0.0012)
for i, dz in enumerate((0.045, -0.045)):
    cylinder(f'call_ring_{i}', 0.0215, 0.005, (HX - 0.0085, 0, CALL[2] + dz), M_RING, rot=(0, PI / 2, 0), verts=40)
    cap = cylinder(f'call_cap_{i}', 0.0165, 0.011, (HX - 0.0115, 0, CALL[2] + dz), M_CAP, rot=(0, PI / 2, 0), verts=40)
    for f in cap.data.polygons: f.use_smooth = len(f.vertices) == 4
    if i == 1: loose(cap, 'call_btn')        # the one that lights when the lift is called

# ---------------------------------------------------------------- a bench under the south wall, the planter by the tower door
BX, BY = -0.25, -HY + 0.26
box('bench_seat', (1.5, 0.42, 0.05), (BX, BY, 0.435), M_WOOD, bevel=0.004)
for k, sx in enumerate((-1, 1)):
    box(f'bench_leg_{k}', (0.04, 0.36, 0.41), (BX + sx * 0.62, BY, 0.205), M_BLACK, bevel=0.002)
box('bench_rail', (1.2, 0.03, 0.03), (BX, BY, 0.12), M_BLACK, bevel=0.002)
collider('bench', (BX, BY), (1.5, 0.46), 0.46)
# the skywalk's planter stands at (8.0, 1.95) with its leaves: this pot is built round its box
PX, PY = 8.0 - ORIGIN[0], 1.95
box('planter', (0.54, 0.54, 0.64), (PX, PY, 0.32), M_POT, bevel=0.004)
collider('planter', (PX, PY), (0.58, 0.58), 0.9)

# ---------------------------------------------------------------- light
key = light('lobby_key', 'AREA', (-0.4, 0, H - 0.08), 90, WARM, shape='RECTANGLE', size=1.8, size_y=3.0)

# ---------------------------------------------------------------- cameras
CAMS = {
    'hero': camera('cam_hero', (-HX + 0.25, -0.25, 1.6), (HX, 0.5, 1.25), 62),          # in from the tower door: both lifts
    'back': camera('cam_back', (HX - 0.3, 1.2, 1.6), (-HX, -0.6, 1.2), 66),             # from the lifts, back at the door
    'lift': camera('cam_lift', (-0.2, 0.2, 1.5), (HX, 0.75, 1.3), 46),                  # the lift that comes, the number, the plate
    'bench': camera('cam_bench', (0.9, 1.6, 1.5), (-0.6, -HY, 0.7), 60),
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


setup(scene, RW, RH, SPP, exposure=0.0)
world = bpy.data.worlds.new('dark'); scene.world = world
world.use_nodes = True
bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None)
if bg: bg.inputs['Color'].default_value = (0, 0, 0, 1)

GLOW = ('lobby_light', 'lobby_spot', 'lobby_amber')
LOOKS = {'steel_door': ((0.5, 0.52, 0.55), 0.26, 1.0), 'btn_cap': ((0.8, 0.76, 0.68), 0.4, 0.0)}


def write_json(out, parts):
    a = LIFTS[0][1]
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[2 * HX, H, 2 * HY], at=to_game(ORIGIN), parts=parts, live=['lobby_key'],
        # the tower door's opening in the west wall, and the lift that comes: its doorway, where to stand to call it,
        # and where the tower's car stands behind it (the car's own origin, turned so its doors face west)
        door=dict(pos=to_game((-HX, 0, 0)), width=TW, height=TH),
        lift=dict(pos=to_game((HX, a, 0)), width=DW, height=DH, leaves=['ldoor_n', 'ldoor_s'], travel=DW / 2,
                  call=to_game(CALL), button='call_btn', stand=to_game((HX - 1.0, a, 0)), partner=to_game((HX - 1.3, a - 0.75, 0)),
                  car=dict(pos=to_game((HX + 1.05, a, 0)), rotY=round(PI / 2, 5))),
        spots=dict(start_a=to_game((-HX + 0.9, 0.3, 0)), start_b=to_game((-HX + 0.8, -0.5, 0))),
        steps='stone',
        bakeGain=dict(floor=0.75, walls=0.6, dark=0.8, wood=0.6), steelEnv=0.9))


if '--export' in argv:
    out = os.path.join(ROOT, 'public', 'rooms', 'lobby24')
    work = os.path.join(SRC, 'bake', 'lobby24')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    # 1. the lobby seen from its middle, for reflections on the steel, the bronze and the people in it
    render_env(scene, (0, 0, 1.45), os.path.join(out, 'env.hdr'), width=1024, samples=64)
    # 2. bake light and roughness into the floor, the stone, the wood and the dark fittings
    groups = {
        'floor': dict(mats=[M_FLOOR], size=(2048, 2048), samples=72, normal=tex_ph('granite_tile', 'nor'), metres=1.2),
        'walls': dict(mats=[M_STONE], size=(2048, 2048), normal=tex_ph('marble_01', 'nor'), metres=2.3),
        'wood': dict(mats=[M_WOOD], size=(512, 512), normal=tex_ph('dark_wood', 'nor'), metres=1.3),
        'dark': dict(mats=[M_BLACK, M_CEIL, M_GLASS, M_POT], size=(1024, 1024)),
    }
    exported = []
    for gname, g in groups.items():
        obj = join_group('shell_' + gname, g['mats'])
        if obj is None: continue
        lit, rough, k = bake_group(obj, g['size'], work, samples=g.get('samples', 96))
        set_material(obj, baked_material('baked_' + gname, lit, rough, k, g.get('normal'), g.get('metres', 1.0), g.get('strength', 1.0)))
        exported.append(obj)
    metal = join_group('shell_metal', [M_BRONZE, M_STEEL_DARK, M_PLATE, M_DOOR, M_RING, M_CAP])
    plain = {'bronze': ((0.2, 0.15, 0.1), 0.32, 1.0), 'steel_dark': ((0.12, 0.125, 0.14), 0.34, 1.0), 'steel_plate': ((0.62, 0.63, 0.65), 0.22, 1.0),
             'steel_door': ((0.5, 0.52, 0.55), 0.26, 1.0), 'ring': ((0.6, 0.61, 0.63), 0.24, 1.0), 'btn_cap': ((0.8, 0.76, 0.68), 0.4, 0.0)}
    for i, m in enumerate(list(metal.data.materials)):
        col, rough, met = plain[m.name]
        metal.data.materials[i] = solid(('x_' if met else 'p_') + m.name, col, rough=rough, metallic=met)
    exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    parts = export_parts(os.path.join(out, 'parts.glb'), LOOKS)
    write_json(out, parts)
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
