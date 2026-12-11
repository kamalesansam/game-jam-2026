"""Build the basement car park (mission 3, Frank) in Blender and render it. Same eight steps as the kitchen and the gym.
Usage:
   Blender --background --factory-startup --python tools/blender/carpark.py -- <out.jpg> [width height samples] [--cam a,b] [--export]

The chain, west to east: the gym flask comes out of the stair door onto the ramp and rolls down it, into the shopping trolley
at the ramp foot; the trolley runs along the aisle into the wheel chock at the van's front wheel; the van, its handbrake off,
rolls east down the aisle into the barrier arm; the arm kicks up into the sprinkler pipe; the pipe drops the overhead sign
on Frank by his booth. The two cuts, the wheel chock and the barrier's manual lock at the booth, are eleven metres apart.
"""
import bpy, math, os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'carpark-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 and argv[1].isdigit() else (960, 540, 48)

# car park models (web id -> raw file in assets-src/sketchfab); mirrored in tools/build-models.mjs
SKETCHFAB.update({
    'delivery_van': 'european_delivery_van.glb', 'boom_barrier': 'automatic_boom_barriers.glb', 'wheel_chock': 'wheel_chock.glb',
    'shopping_trolley': 'shopping_trolley.glb', 'parking_booth': 'securityparking_booth_-_game_asset.glb',
    'sprinkler': 'sprinkler_head.glb', 'sprinkler_pipe': 'sprinkler_pipe.glb', 'park_sign': 'parking_sign.glb',
})

# Two parts are cut out of bigger packs once, so the game loads only what it shows: one straight length from Poly Haven's
# modular pipes, and the sprinkler head from a sprinkler and alarm set.
EXTRACT = {'sprinkler_pipe.glb': (ph('modular_pipes'), 'pipe_thin_200cm_metal'),
           'sprinkler_head.glb': (sf('fire_alarm_system_sprinkler.glb'), 'Object_4')}
if '--extract' in argv:
    for outname, (src, keep) in EXTRACT.items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        objs = import_gltf(src)
        for o in objs:
            if o.type == 'MESH' and o.name != keep:
                bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.export_scene.gltf(filepath=sf(outname), export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
        print('EXTRACTED', outname)
    sys.exit(0)

scene = reset()
W, D, H = 22.0, 13.0, 2.8
PI = math.pi
SODIUM = (1.0, 0.55, 0.22)
TUBE = (0.72, 0.86, 1.0)
RED = (1.0, 0.04, 0.03)
AISLE = 2.6           # half width of the driving aisle, centred on y = 0
RAMP = dict(len=14.0, rise=2.6)
RAMP['ang'] = math.atan(RAMP['rise'] / RAMP['len'])
RX0 = -W / 2                      # the ramp starts at the west wall and climbs west
RX1 = RX0 - RAMP['len']           # the ramp mouth, at street level

# ---------------------------------------------------------------- materials (steps 2 to 4)
M_FLOOR = tiled('floor', tex_ph('garage_floor', 'diff'), tex_ph('garage_floor', 'nor'), arm_path=tex_ph('garage_floor', 'arm'),
                metres=3.0, tint=(0.3, 0.31, 0.33), rough_mul=0.9, metallic=0.0, coat=0.2, coat_rough=0.12, wet=dict(amount=0.55, scale=0.35))
M_RAMP = tiled('ramp', tex_ph('asphalt_02', 'diff'), tex_ph('asphalt_02', 'nor'), arm_path=tex_ph('asphalt_02', 'arm'),
               metres=2.5, tint=(0.4, 0.4, 0.42), rough_mul=0.85, metallic=0.0, coat=0.4, coat_rough=0.06, wet=dict(amount=0.8, scale=0.5))
M_WALL = tiled('wall', tex_ph('concrete_wall_006', 'diff'), tex_ph('concrete_wall_006', 'nor'), arm_path=tex_ph('concrete_wall_006', 'arm'),
               metres=2.5, tint=(0.38, 0.39, 0.41), rough_mul=0.95, metallic=0.0, grime=dict(amount=0.7, scale=1.4))
M_CEIL = tiled('ceiling', tex_ph('ribbed_concrete_wall', 'diff'), tex_ph('ribbed_concrete_wall', 'nor'), arm_path=tex_ph('ribbed_concrete_wall', 'arm'),
               metres=2.0, tint=(0.22, 0.22, 0.23), rough_mul=1.0, metallic=0.0)
M_COLUMN = tiled('column', tex_ph('concrete_wall_006', 'diff'), tex_ph('concrete_wall_006', 'nor'), arm_path=tex_ph('concrete_wall_006', 'arm'),
                 metres=1.6, tint=(0.45, 0.46, 0.48), rough_mul=0.95, metallic=0.0, grime=dict(amount=0.8, scale=2.2))
M_PAINT = solid('line_paint', (0.55, 0.55, 0.52), rough=0.6)
M_PAINT_Y = solid('line_paint_yellow', (0.6, 0.42, 0.05), rough=0.6)
M_BAND = solid('column_band', (0.5, 0.33, 0.04), rough=0.55)   # the yellow safety band round each column foot
M_BLACK = solid('black_paint', (0.012, 0.013, 0.016), rough=0.45, coat=0.2)
M_STEEL = steel('steel', (0.5, 0.52, 0.55), rough=0.3, smudge=0.3)
M_STEEL_DARK = steel('steel_dark', (0.1, 0.105, 0.12), rough=0.35, smudge=0.25)
M_EXIT = emitter('exit_green', (0.1, 1.0, 0.35), 6.0)
M_LED_RED = emitter('led_red', RED, 25.0)
M_CALL = emitter('lift_call', (1.0, 0.55, 0.2), 6.0)

# ---------------------------------------------------------------- the shell (step 1)
plane('floor', (W, D), (0, 0, 0), mat=M_FLOOR)
plane('ceiling', (W, D), (0, 0, H), rot=(PI, 0, 0), mat=M_CEIL)
plane('wall_s', (W, H), (0, -D / 2, H / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
plane('wall_n', (W, H), (0, D / 2, H / 2), rot=(PI / 2, 0, 0), mat=M_WALL)
# west and east walls, each with the aisle running through: west up the ramp, east out to the exit lane
side = (D / 2 - AISLE) / 2
for k, sy in enumerate((-1, 1)):
    yc = sy * (AISLE + side)
    plane(f'wall_w_{k}', (side * 2, H), (-W / 2, yc, H / 2), rot=(PI / 2, 0, PI / 2), mat=M_WALL)
    plane(f'wall_e_{k}', (side * 2, H), (W / 2, yc, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)

# the ramp: a wet tunnel climbing west to the street, rain blowing in at the top
rl = RAMP['len'] / math.cos(RAMP['ang'])
rc = ((RX0 + RX1) / 2, 0, RAMP['rise'] / 2)
plane('ramp', (rl, AISLE * 2), rc, rot=(0, RAMP['ang'], 0), mat=M_RAMP)
plane('ramp_ceiling', (rl, AISLE * 2), (rc[0], 0, rc[2] + H), rot=(PI, RAMP['ang'], 0), mat=M_CEIL)
for k, sy in enumerate((-1, 1)):
    w = bpy.data.meshes.new(f'ramp_wall_{k}')   # a parallelogram: the wall follows the slope
    y = sy * AISLE
    vs = [(RX0, y, 0), (RX1, y, RAMP['rise']), (RX1, y, RAMP['rise'] + H), (RX0, y, H)]
    w.from_pydata(vs, [], [(0, 1, 2, 3) if sy > 0 else (3, 2, 1, 0)])
    o = link(bpy.data.objects.new(f'ramp_wall_{k}', w)); o.data.materials.append(M_WALL); SHELL.append(o)
    bpy.context.view_layer.objects.active = o
    uv = o.data.uv_layers.new(); [setattr(uv.data[i], 'uv', ((v[0] - RX0) / 2.5 if i < 4 else 0, v[2] / 2.5)) for i, v in enumerate(vs)]
# the street at the top of the ramp, and the far side of the road (seen only in the backdrop picture)
plane('street', (14, 30), (RX1 - 7, 0, RAMP['rise']), mat=M_RAMP)
place('facade_far', 'modular_urban_apartments_facade', (RX1 - 13, 0, RAMP['rise']), rz=-PI / 2, width=26, live=False, solid=False)
place('street_lamp', 'street_lamp_01', (RX1 - 2.0, -AISLE - 1.2, RAMP['rise']), rz=PI / 2, height=4.6, live=False, solid=False)

# the east exit lane: a short dark tunnel that turns away out of sight
EX = 5.0
plane('exit_floor', (EX, AISLE * 2), (W / 2 + EX / 2, 0, 0), mat=M_FLOOR)
plane('exit_ceiling', (EX, AISLE * 2), (W / 2 + EX / 2, 0, H), rot=(PI, 0, 0), mat=M_CEIL)
plane('exit_wall_s', (EX, H), (W / 2 + EX / 2, -AISLE, H / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
plane('exit_end', (AISLE * 2, H), (W / 2 + EX, 0, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)

# columns between the bays and the aisle, each with a worn yellow band at the foot
COLS = [(x, sy * (AISLE + 0.35)) for x in (-7.0, -1.0, 5.0) for sy in (-1, 1)]
for i, (cx, cy) in enumerate(COLS):
    box(f'column_{i}', (0.55, 0.55, H), (cx, cy, H / 2), M_COLUMN, bevel=0.02)
    box(f'column_band_{i}', (0.57, 0.57, 0.9), (cx, cy, 0.45), M_BAND, bevel=0.02)
    collider(f'column_{i}', (cx, cy), (0.55, 0.55), H)
# bay lines, both rows, and the yellow stop line before the barrier
for row, sy in enumerate((-1, 1)):
    for k in range(9):
        x = -10.0 + k * 2.5
        plane(f'bay_line_{row}_{k}', (0.1, 4.8), (x, sy * (AISLE + 2.4), 0.003), mat=M_PAINT)
plane('aisle_edge_n', (W - 1, 0.1), (0, AISLE, 0.003), mat=M_PAINT_Y)
plane('aisle_edge_s', (W - 1, 0.1), (0, -AISLE, 0.003), mat=M_PAINT_Y)
BARRIER_X = 7.4
plane('stop_line', (0.3, AISLE * 2), (BARRIER_X - 0.8, 0, 0.003), mat=M_PAINT)

# ---------------------------------------------------------------- the lift (south wall): the players arrive here
LIFT = dict(x=-1.0, w=1.1, h=2.15)
LX, LW = LIFT['x'], LIFT['w']
box('lift_surround', (LW + 0.36, 0.06, LIFT['h'] + 0.2), (LX, -D / 2 + 0.03, (LIFT['h'] + 0.2) / 2), M_STEEL, bevel=0.004)
for k, dx in enumerate((-LW / 4, LW / 4)):
    box(f'lift_door_{k}', (LW / 2 - 0.006, 0.03, LIFT['h']), (LX + dx, -D / 2 + 0.075, LIFT['h'] / 2), M_STEEL, bevel=0.002)
box('lift_panel', (0.12, 0.02, 0.3), (LX + LW / 2 + 0.38, -D / 2 + 0.01, 1.15), M_STEEL, bevel=0.003)
for k, dz in enumerate((0.05, -0.05)):
    cylinder(f'lift_button_{k}', 0.018, 0.008, (LX + LW / 2 + 0.38, -D / 2 + 0.024, 1.15 + dz), M_CALL, rot=(PI / 2, 0, 0), verts=20)
box('lift_floor_sign', (0.34, 0.01, 0.12), (LX, -D / 2 + 0.06, LIFT['h'] + 0.32), emitter('lift_number', (1.0, 0.5, 0.15), 3.0), bevel=0.002)

# ---------------------------------------------------------------- the stair door, half way up the ramp's north wall
STAIR_X = RX0 - 5.0
STAIR_Z = RAMP['rise'] * (RX0 - STAIR_X) / RAMP['len']
DOOR = dict(w=0.95, h=2.1)
box('stair_frame', (DOOR['w'] + 0.14, 0.12, DOOR['h'] + 0.07), (STAIR_X, AISLE - 0.04, STAIR_Z + (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('stair_door', (DOOR['w'] - 0.01, 0.05, DOOR['h'] - 0.01), (STAIR_X, AISLE - 0.08, STAIR_Z + DOOR['h'] / 2), M_STEEL_DARK, bevel=0.003)
box('stair_bar', (DOOR['w'] - 0.2, 0.05, 0.05), (STAIR_X, AISLE - 0.13, STAIR_Z + 1.02), M_STEEL, bevel=0.01)
box('stair_exit_sign', (0.36, 0.04, 0.14), (STAIR_X, AISLE - 0.05, STAIR_Z + DOOR['h'] + 0.22), M_EXIT, bevel=0.004)

# ---------------------------------------------------------------- the chain
# the trolley left at the ramp foot
TROLLEY = (RX0 + 1.6, -0.9)
place('trolley', 'shopping_trolley', (TROLLEY[0], TROLLEY[1], 0), rz=0.5, height=1.0)
# the van, parked facing east along the north edge of the aisle, its front wheel held by the chock
VAN = (-3.2, 1.25)
place('van', 'delivery_van', (VAN[0], VAN[1], 0), rz=PI / 2, width=1.95)
CHOCK = (VAN[0] + 1.68, VAN[1] - 0.58)
place('wheel_chock', 'wheel_chock', (CHOCK[0], CHOCK[1], 0), rz=-PI / 2, width=0.55, solid=False)
# the barrier across the aisle, its housing on the south side, and the booth beside it
place('barrier', 'boom_barrier', (BARRIER_X, -AISLE - 0.45, 0), rz=PI, height=1.25)
BOOTH = (BARRIER_X + 1.6, -AISLE - 1.6)
place('booth', 'parking_booth', (BOOTH[0], BOOTH[1], 0), rz=0, height=2.4)
LOCK = (BARRIER_X + 0.0, -AISLE - 0.75, 1.0)
# the sprinkler main along the aisle ceiling, and the overhead sign that hangs from it by the booth
SIGN = (BARRIER_X + 1.8, -0.6, H - 0.25)
for i in range(9):   # the main: nine two-metre lengths end to end along the aisle
    place(f'sprinkler_main_{i}', 'sprinkler_pipe', (-8.0 + 2.0 * i, 0.0, H - 0.1), rz=0, width=2.0, hang=True, solid=False)
for i, sx in enumerate((-6.0, -2.0, 2.0, BARRIER_X + 0.4)):
    place(f'sprinkler_{i}', 'sprinkler', (sx, 0.0, H - 0.02), rz=0, height=0.12, hang=True, solid=False, only=None)
place('park_sign', 'park_sign', SIGN, rz=PI / 2, height=1.1, hang=True, solid=False)

# ---------------------------------------------------------------- parked cars and the rest
for i, (x, sy, rz) in enumerate(((-8.75, -1, 0.02), (-6.25, -1, -0.03), (1.25, -1, 0.01), (3.75, 1, PI + 0.03), (6.25, 1, PI - 0.02), (-8.75, 1, PI))):
    place(f'car_{i}', 'covered_car', (x, sy * (AISLE + 2.45), 0), rz=rz, width=1.8)
place('road_barrier', 'concrete_road_barrier', (RX0 + 0.9, AISLE - 0.4, 0), rz=PI / 2 + 0.1, width=1.5)
place('tyre', 'old_tyre', (-4.6, -D / 2 + 0.25, 0.0), rz=0.0, width=0.6, solid=False)
place('barrel', 'Barrel_01', (-3.8, -D / 2 + 0.35, 0), rz=0.6, height=0.88)
place('tool_chest', 'metal_tool_chest', (BOOTH[0] + 1.4, -D / 2 + 0.3, 0), rz=0, width=0.68)
place('wet_sign', 'WetFloorSign_01', (-6.0, -1.6, 0), rz=1.2, height=0.63, solid=False)
for i, (cx, cy) in enumerate(COLS[::2]):
    place(f'extinguisher_{i}', 'korean_fire_extinguisher_01', (cx, cy + 0.38, 0.0), rz=0, height=0.62, solid=False)
place('cctv', 'security_camera_01', (BARRIER_X - 1.0, -AISLE - 0.2, H - 0.05), rz=-2.4, longest=0.35, hang=True, solid=False)
place('booth_lamp', 'industrial_wall_lamp', (BOOTH[0] - 0.9, -D / 2 + 0.07, 2.25), rz=0, height=0.4, solid=False)

# ---------------------------------------------------------------- lights (step 5): cool tubes over the aisle, sodium on the columns
TUBES = [-9.0, -5.0, -1.0, 3.0, 7.0]
for i, tx in enumerate(TUBES):
    place(f'tube_{i}', 'mounted_fluorescent_lights', (tx, 0.0, H), rz=PI / 2, width=0.65, hang=True, solid=False)
    dim = 0.25 if i == 1 else 1.0   # one tube is failing
    tl = light(f'tube_glow_{i}', 'AREA', (tx, 0.0, H - 0.06), 180 * dim, TUBE, target=(tx, 0.0, 0), shape='RECTANGLE', size=0.3, size_y=0.9)
    tl.visible_camera = False
for i, (cx, cy) in enumerate(COLS):
    if i % 2 == 0:
        continue
    place(f'sodium_{i}', 'security_light', (cx, cy - 0.3, 2.35), rz=PI, height=0.4, solid=False)
    light(f'sodium_glow_{i}', 'SPOT', (cx, cy - 0.5, 2.3), 700, SODIUM, target=(cx, cy - 2.6, 0), spot_size=math.radians(95), spot_blend=0.7, shadow_soft_size=0.05)
# the ramp: one sodium lamp half way up, and the street light spilling down from the mouth
light('ramp_sodium', 'SPOT', (RX0 - 7, 0, RAMP['rise'] / 2 + H - 0.3), 900, SODIUM, target=(RX0 - 6, 0, 0), spot_size=math.radians(100), spot_blend=0.8)
ss = light('street_spill', 'AREA', (RX1 + 0.5, 0, RAMP['rise'] + 2.4), 600, (0.55, 0.68, 1.0), target=(RX0, 0, 0), shape='RECTANGLE', size=AISLE * 2, size_y=2.0)
ss.visible_camera = False; ss.visible_glossy = False
light('booth_glow', 'POINT', (BOOTH[0], BOOTH[1], 2.0), 40, SODIUM, shadow_soft_size=0.2)
light('booth_lamp_glow', 'POINT', (BOOTH[0] - 0.9, -D / 2 + 0.3, 2.1), 25, SODIUM, shadow_soft_size=0.1)
light('exit_glow', 'POINT', (STAIR_X, AISLE - 0.4, STAIR_Z + DOOR['h'] + 0.2), 6, (0.1, 1.0, 0.35), shadow_soft_size=0.1)
light('lift_glow', 'POINT', (LX, -D / 2 + 0.4, LIFT['h'] + 0.3), 4, (1.0, 0.55, 0.2), shadow_soft_size=0.1)
light('barrier_led', 'POINT', (BARRIER_X, -AISLE - 0.4, 1.3), 6, RED, shadow_soft_size=0.05)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.025, location=(BARRIER_X, -AISLE - 0.3, 1.32))
bpy.context.active_object.name = 'barrier_lamp'; bpy.context.active_object.data.materials.append(M_LED_RED)
world = bpy.data.worlds.new('night'); world.use_nodes = True
nt = world.node_tree
bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(os.path.join(SRC, 'polyhaven', 'hdris', 'modern_buildings_night_2k.hdr'))
nt.links.new(env.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.5
scene.world = world

# ---------------------------------------------------------------- fog (step 6)
fog('fog', (RX1, -D / 2 + 0.01, 0.01), (W / 2 + EX, D / 2 - 0.01, H + RAMP['rise']), density=0.014, anisotropy=0.5, color=(0.9, 0.9, 0.92))

# ---------------------------------------------------------------- rain (step 7): blowing in at the ramp mouth
random.seed(11)
rain_mat = bpy.data.materials.new('rain'); rain_mat.use_nodes = True
rb = next(n for n in rain_mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
rb.inputs['Transmission Weight'].default_value = 1.0; rb.inputs['Roughness'].default_value = 0.0; rb.inputs['IOR'].default_value = 1.33
bpy.ops.mesh.primitive_cylinder_add(radius=0.004, depth=0.5, vertices=6, location=(0, 0, -50))
drop = bpy.context.active_object; drop.name = 'raindrop'; drop.data.materials.append(rain_mat)
rain = bpy.data.collections.new('rain'); scene.collection.children.link(rain)
for i in range(900):
    o = bpy.data.objects.new(f'r{i}', drop.data)
    x = random.uniform(RX1 - 6, RX1 + 3.5)   # most of it outside, a little blown in under the lip
    o.location = (x, random.uniform(-AISLE - 2, AISLE + 2), random.uniform(RAMP['rise'], RAMP['rise'] + 6))
    o.rotation_euler = (random.uniform(-0.05, 0.05), -0.35 + random.uniform(-0.08, 0.08), 0)
    o.visible_shadow = False
    rain.objects.link(o)

# ---------------------------------------------------------------- cameras
CAMS = {
    'hero': camera('cam_hero', (9.5, 1.6, 1.7), (-6.0, -0.6, 1.0), 48),
    'ramp': camera('cam_ramp', (-6.0, -1.4, 1.5), (RX1, 0.3, RAMP['rise'] + 1.0), 52),
    'van': camera('cam_van', (2.2, -1.8, 1.4), (-3.5, 1.0, 0.8), 52),
    'chock': camera('cam_chock', (CHOCK[0] + 1.6, CHOCK[1] - 1.6, 0.9), (CHOCK[0], CHOCK[1] + 0.3, 0.15), 46),
    'booth': camera('cam_booth', (2.5, 1.8, 1.7), (BOOTH[0], BOOTH[1], 1.3), 50),
    'lift': camera('cam_lift', (2.0, 2.0, 1.6), (LX, -D / 2, 1.1), 54),
    'wide': camera('cam_wide', (-9.5, 5.4, 2.3), (4.0, -3.0, 0.6), 58),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.0, look='AgX - Punchy')

GLOW = ('exit_green', 'led_red', 'lift_call', 'lift_number')


def spots():
    return dict(
        start_a=to_game((LX - 0.6, -D / 2 + 1.2, 0)), start_b=to_game((LX + 0.6, -D / 2 + 1.5, 0)),
        lift=to_game((LX, -D / 2 + 0.3, 0)), stair_door=to_game((STAIR_X, AISLE - 0.3, STAIR_Z)),
        flask=to_game((STAIR_X, AISLE - 0.5, STAIR_Z + 0.05)), trolley=to_game((TROLLEY[0], TROLLEY[1], 0)),
        chock=to_game((CHOCK[0], CHOCK[1], 0.1)), chock_stand=to_game((CHOCK[0] + 0.3, CHOCK[1] - 0.9, 0)),
        van=to_game((VAN[0], VAN[1], 0)), barrier=to_game((BARRIER_X, -AISLE - 0.45, 1.1)),
        lock=to_game(LOCK), lock_stand=to_game((LOCK[0] + 0.6, LOCK[1] - 0.6, 0)),
        sprinkler=to_game((BARRIER_X + 0.4, 0.0, H - 0.1)), sign=to_game(SIGN), frank=to_game((SIGN[0], SIGN[1] - 0.2, 0)))


def write_json(out, backdrop):
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], backdrop=backdrop,
        ramp=dict(foot=to_game((RX0, 0, 0)), mouth=to_game((RX1, 0, RAMP['rise'])), width=AISLE * 2),
        lift=dict(pos=to_game((LX, -D / 2, 0)), width=LW), aisle=dict(z=0, width=AISLE * 2),
        barrier=dict(pivot=to_game((BARRIER_X, -AISLE - 0.45, 1.05)), length=AISLE * 2), spots=spots()))


# the street seen up the ramp, rendered from the mouth looking west
BD_DIST, BD_FOV = 8.0, 100.0
BD_W = 2 * BD_DIST * math.tan(math.radians(BD_FOV) / 2)
BD_Z = RAMP['rise'] + 1.6
BACKDROP = dict(center=to_game((RX1 - BD_DIST, 0, BD_Z)), width=round(BD_W, 3), height=round(BD_W * 1024 / 2048, 3), facing='east')

if '--json-only' in argv:
    write_json(os.path.join(ROOT, 'public', 'rooms', 'carpark'), BACKDROP)
    sys.exit(0)

if '--export' in argv:
    out = os.path.join(ROOT, 'public', 'rooms', 'carpark')
    work = os.path.join(SRC, 'bake', 'carpark')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    fog_obj = bpy.data.objects['fog']
    # 1. the street up the ramp, as a picture (no rain: the game animates that)
    rain.hide_render = True
    for o in rain.objects: o.hide_render = True
    bcam = camera('cam_backdrop_tmp', (RX1, 0, BD_Z), (RX1 - 5, 0, BD_Z), 70)
    bcam.data.sensor_fit = 'HORIZONTAL'; bcam.data.angle_x = math.radians(BD_FOV)
    scene.render.resolution_x, scene.render.resolution_y = 2048, 1024
    scene.cycles.samples = 64
    fog_obj.hide_render = True
    render(scene, bcam, os.path.join(out, 'backdrop.jpg'))
    bpy.data.objects.remove(bcam, do_unlink=True)
    # 2. the room seen from the middle of the aisle, for reflections
    fog_obj.hide_render = False
    glowing = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    for o in glowing: o.hide_render = True
    render_env(scene, (0.0, 0.0, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=64)
    for o in glowing: o.hide_render = False
    # 3. bake light and roughness into the floor, ramp, walls, ceiling and columns
    fog_obj.hide_render = True
    groups = {
        'floor': dict(mats=[M_FLOOR, M_PAINT, M_PAINT_Y], size=(2048, 2048), normal=tex_ph('garage_floor', 'nor'), metres=3.0),
        'ramp': dict(mats=[M_RAMP], size=(1024, 1024), normal=tex_ph('asphalt_02', 'nor'), metres=2.5),
        'walls': dict(mats=[M_WALL], size=(2048, 2048), normal=tex_ph('concrete_wall_006', 'nor'), metres=2.5),
        'ceiling': dict(mats=[M_CEIL], size=(1024, 1024), normal=tex_ph('ribbed_concrete_wall', 'nor'), metres=2.0),
        'columns': dict(mats=[M_COLUMN, M_BAND], size=(1024, 1024)),
        'dark': dict(mats=[M_BLACK], size=(512, 512)),
    }
    exported = []
    for gname, g in groups.items():
        obj = join_group('shell_' + gname, g['mats'])
        if obj is None: continue
        lit, rough, k = bake_group(obj, g['size'], work, samples=96)
        set_material(obj, baked_material('baked_' + gname, lit, rough, k, g.get('normal'), g.get('metres', 1.0), g.get('strength', 1.0)))
        exported.append(obj)
    metal = join_group('shell_metal', [M_STEEL, M_STEEL_DARK])
    if metal:
        for i, m in enumerate(list(metal.data.materials)):
            dark = 'dark' in m.name
            metal.data.materials[i] = solid('x_' + m.name, (0.1, 0.105, 0.12) if dark else (0.5, 0.52, 0.55), rough=0.36 if dark else 0.3, metallic=1.0)
        exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    write_json(out, BACKDROP)
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
