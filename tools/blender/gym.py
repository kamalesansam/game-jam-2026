"""Build the ninth-floor gym (mission 2, Joel) in Blender and render it. Same eight steps as the kitchen: model, base colour,
texture, shading, lighting, fog, rain, post. Usage:
   Blender --background --factory-startup --python tools/blender/gym.py -- <out.jpg> [width height samples] [--cam a,b] [--export]

The chain, west to east: the lift (south-west), the cable stack and its cotter pin (west wall), the medicine ball, the treadmill
and its stop cord (north-west, at the glass), the flask, the ring-light and its plug (north-east), the breaker (east wall), and the
track light rail over the lifting platform where Joel trains. The two cuts, the stop cord and the plug, are ten metres apart.
"""
import bpy, math, os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'gym-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 and argv[1].isdigit() else (960, 540, 48)

# gym models (web id -> raw file in assets-src/sketchfab); mirrored in lib.SKETCHFAB and tools/build-models.mjs
SKETCHFAB.update({
    'treadmill': 'treadmill_machine.glb', 'lat_pulldown': 'gym_lat_pulldown.glb', 'weight_room_set': 'weight_room_set_1.glb',
    'dumbbell_rack': 'dumbell_rack.glb', 'flat_bench': 'flat_bench.glb', 'ring_light': 'ring_light.glb',
    'track_spot': '218247_fuoco_lightstar.glb', 'exit_light': 'low-poly_exit_light_ceiling_sign_light.glb',
    'barbell': 'olympic_barbell_and_weights.glb', 'medicine_ball': 'basket_bullet_10_lb.glb',
    'night_skyline': 'low_poly_night_city_building_skyline.glb',
})

# The reference gym is black steel and black rubber. Several free models come in white paint, gold plates or an orange ball, so
# they are re-toned once here (greyscale, darkened) into *_dark.glb sources that both Blender and the game build from.
RETINT = {   # web id: (raw file, darkening factor, material names to leave alone)
    'lat_pulldown': ('gym_lat_pulldown.glb', 0.09, ()),
    'weight_room_set': ('weight_room_set_1.glb', 0.08, ()),
    'dumbbell_rack': ('dumbell_rack.glb', 0.12, ('Metal',)),
    'flat_bench': ('flat_bench.glb', 0.12, ('barbell',)),
    'barbell': ('olympic_barbell_and_weights.glb', 0.07, ()),
    'medicine_ball': ('basket_bullet_10_lb.glb', 0.16, ()),
    'track_spot': ('218247_fuoco_lightstar.glb', 0.05, ('Chrom', 'Glass')),
    'ring_light': ('ring_light.glb', 1.0, ('Mat',)),
}
EMIT = {'ring_light': ('Mat.1_1', (1.0, 0.94, 0.86), 8.0)}   # the LED ring is on: it is part of the chain


NAMED = {   # material name contains -> (linear colour, metallic, roughness)
    'chrome': ((0.32, 0.33, 0.35), 1.0, 0.22), 'black': ((0.014, 0.014, 0.016), 0.35, 0.42), 'seat': ((0.012, 0.011, 0.011), 0.0, 0.55),
    'white_m': ((0.035, 0.036, 0.04), 0.6, 0.35),
}


def retint_all():
    import numpy as np
    for mid, (raw, k, keep) in RETINT.items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=sf(raw))
        done = set()
        for m in bpy.data.materials:
            if not m.use_nodes or any(x.lower() in m.name.lower() for x in keep):
                continue
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if b is None:
                continue
            named = next((v for key, v in NAMED.items() if key in m.name.lower()), None)
            if named and not b.inputs['Base Color'].is_linked:   # flat-coloured parts named for what they are
                col, metal, rough = named
                b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal
                b.inputs['Roughness'].default_value = rough
                continue
            sock = b.inputs['Base Color']
            if sock.is_linked:
                src = sock.links[0].from_node
                img = getattr(src, 'image', None)
                if img is not None and img.name not in done:
                    px = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(px)
                    px = px.reshape(-1, 4)
                    lum = (0.2126 * px[:, 0] + 0.7152 * px[:, 1] + 0.0722 * px[:, 2]) * k * 4.0
                    px[:, 0] = px[:, 1] = px[:, 2] = np.clip(lum, 0, 1) ** 1.0
                    img.pixels.foreach_set(px.ravel()); img.update(); img.pack()
                    done.add(img.name)
            else:
                c = sock.default_value
                lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
                sock.default_value = (lum * k, lum * k, lum * k * 1.08, 1)
            b.inputs['Roughness'].default_value = min(b.inputs['Roughness'].default_value, 0.55)
        if mid in EMIT:
            mname, col, strength = EMIT[mid]
            b = next(n for n in bpy.data.materials[mname].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = strength
        out = sf(raw.replace('.glb', '_dark.glb'))
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
        print('RETINTED', mid, out)


if '--retint' in argv:
    retint_all()
    sys.exit(0)
for mid, (raw, k, keep) in RETINT.items():
    SKETCHFAB[mid] = raw.replace('.glb', '_dark.glb')

scene = reset()
W, D, H = 10.0, 8.0, 3.6
PI = math.pi
WARM = (1.0, 0.62, 0.32)
COOL = (0.30, 0.48, 1.0)
NEON = (0.05, 0.38, 1.0)
RED = (1.0, 0.04, 0.03)

# ---------------------------------------------------------------- materials (steps 2 to 4)
M_FLOOR = tiled('floor', tex_ph('rubber_tiles', 'diff'), tex_ph('rubber_tiles', 'nor'), arm_path=tex_ph('rubber_tiles', 'arm'),
                metres=1.0, tint=(0.26, 0.27, 0.29), rough_mul=0.8, metallic=0.0, coat=0.35, coat_rough=0.08, wet=dict(amount=0.65, scale=0.7))
M_WALL = tiled('wall', tex_ph('concrete_wall_008', 'diff'), tex_ph('concrete_wall_008', 'nor'), arm_path=tex_ph('concrete_wall_008', 'arm'),
               metres=2.4, tint=(0.2, 0.21, 0.23), rough_mul=0.9, metallic=0.0, grime=dict(amount=0.6, scale=1.8))
M_PLATFORM = tiled('platform', tex_ph('rubber_tiles', 'diff'), tex_ph('rubber_tiles', 'nor'), arm_path=tex_ph('rubber_tiles', 'arm'),
                   metres=0.5, tint=(0.1, 0.1, 0.105), rough_mul=0.75, metallic=0.0, coat=0.3, coat_rough=0.1)
M_STEEL = steel('steel', (0.55, 0.57, 0.6), rough=0.24, smudge=0.22)
M_STEEL_DARK = steel('steel_dark', (0.12, 0.125, 0.14), rough=0.3, smudge=0.2)
M_BLACK = solid('black_paint', (0.012, 0.013, 0.016), rough=0.35, coat=0.4)
M_CEIL = solid('ceiling', (0.016, 0.017, 0.02), rough=0.9)
M_NEON = emitter('neon_blue', NEON, 22.0)
M_LED_RED = emitter('led_red', RED, 25.0)
M_CALL = emitter('lift_call', (1.0, 0.55, 0.2), 6.0)


def glass_mat(name, rough=0.0, ior=1.5, color=(1, 1, 1), drops=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough
    b.inputs['IOR'].default_value = ior
    if drops:   # rain: beads and runs on the pane
        tc = nt.nodes.new('ShaderNodeTexCoord')
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 55.0
        ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[1].position = 0.22
        ramp.color_ramp.elements[0].color = (1, 1, 1, 1); ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
        nt.links.new(tc.outputs['Object'], v.inputs['Vector']); nt.links.new(v.outputs['Distance'], ramp.inputs['Fac'])
        mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (38, 38, 1.6)
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.0; n.inputs['Detail'].default_value = 3
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], n.inputs['Vector'])
        r2 = nt.nodes.new('ShaderNodeValToRGB'); r2.color_ramp.elements[0].position = 0.6; r2.color_ramp.elements[1].position = 0.72
        nt.links.new(n.outputs['Fac'], r2.inputs['Fac'])
        add = nt.nodes.new('ShaderNodeMath'); add.operation = 'MAXIMUM'
        nt.links.new(ramp.outputs['Color'], add.inputs[0]); nt.links.new(r2.outputs['Color'], add.inputs[1])
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.5; bump.inputs['Distance'].default_value = 0.002
        nt.links.new(add.outputs['Value'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


M_PANE = glass_mat('window_pane', drops=True)

# ---------------------------------------------------------------- the room shell (step 1)
# north: a floor-to-ceiling glass wall in five bays, nine floors up
GL = dict(z0=0.12, z1=H - 0.22, bays=5)
plane('floor', (W, D), (0, 0, 0), mat=M_FLOOR)
plane('ceiling', (W, D), (0, 0, H), rot=(PI, 0, 0), mat=M_CEIL)
plane('wall_s', (W, H), (0, -D / 2, H / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
plane('wall_e', (D, H), (W / 2, 0, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)
plane('wall_w', (D, H), (-W / 2, 0, H / 2), rot=(PI / 2, 0, PI / 2), mat=M_WALL)
plane('wall_n_head', (W, H - GL['z1']), (0, D / 2 + 0.06, (H + GL['z1']) / 2), rot=(PI / 2, 0, 0), mat=M_WALL)
box('curb_n', (W, 0.3, GL['z0']), (0, D / 2 - 0.05, GL['z0'] / 2), M_BLACK, bevel=0.004)
bay = W / GL['bays']
for i in range(GL['bays'] + 1):
    box(f'mullion_{i}', (0.09, 0.16, GL['z1'] - GL['z0'] + 0.04), (-W / 2 + bay * i, D / 2 + 0.03, (GL['z0'] + GL['z1']) / 2), M_STEEL_DARK, bevel=0.008)
for j, z in enumerate((GL['z0'], 1.05, GL['z1'])):
    box(f'transom_{j}', (W, 0.14, 0.07), (0, D / 2 + 0.03, z), M_STEEL_DARK, bevel=0.008)
pane = box('pane', (W, 0.01, GL['z1'] - GL['z0']), (0, D / 2 + 0.08, (GL['z0'] + GL['z1']) / 2), M_PANE)
pane.visible_shadow = False   # glass must not block the light coming in
# skirting on the solid walls
box('skirting_s', (W, 0.03, 0.1), (0, -D / 2 + 0.015, 0.05), M_BLACK, bevel=0.004)
box('skirting_w', (0.03, D, 0.1), (-W / 2 + 0.015, 0, 0.05), M_BLACK, bevel=0.004)
box('skirting_e', (0.03, D, 0.1), (W / 2 - 0.015, 0, 0.05), M_BLACK, bevel=0.004)

# south wall, west: the lift. The cafe's tray rolls out of it and starts the chain.
LIFT = dict(x=-3.2, w=1.1, h=2.15)
LX, LW = LIFT['x'], LIFT['w']
box('lift_surround', (LW + 0.36, 0.06, LIFT['h'] + 0.2), (LX, -D / 2 + 0.03, (LIFT['h'] + 0.2) / 2), M_STEEL, bevel=0.004)
for k, dx in enumerate((-LW / 4, LW / 4)):
    box(f'lift_door_{k}', (LW / 2 - 0.006, 0.03, LIFT['h']), (LX + dx, -D / 2 + 0.075, LIFT['h'] / 2), M_STEEL, bevel=0.002)
box('lift_sill', (LW + 0.1, 0.12, 0.012), (LX, -D / 2 + 0.1, 0.006), M_STEEL_DARK, bevel=0.002)
box('lift_panel', (0.12, 0.02, 0.3), (LX + LW / 2 + 0.38, -D / 2 + 0.01, 1.15), M_STEEL, bevel=0.003)
for k, dz in enumerate((0.05, -0.05)):
    cylinder(f'lift_button_{k}', 0.018, 0.008, (LX + LW / 2 + 0.38, -D / 2 + 0.024, 1.15 + dz), M_CALL, rot=(PI / 2, 0, 0), verts=20)
box('lift_floor_sign', (0.34, 0.01, 0.12), (LX, -D / 2 + 0.06, LIFT['h'] + 0.32), emitter('lift_number', (1.0, 0.5, 0.15), 3.0), bevel=0.002)

# south wall, east: the stair door, the way out, under a red exit light
DOOR = dict(x=3.4, w=0.95, h=2.1)
box('door_frame_l', (0.07, 0.14, DOOR['h'] + 0.07), (DOOR['x'] - DOOR['w'] / 2 - 0.035, -D / 2 + 0.05, (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('door_frame_r', (0.07, 0.14, DOOR['h'] + 0.07), (DOOR['x'] + DOOR['w'] / 2 + 0.035, -D / 2 + 0.05, (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('door_frame_t', (DOOR['w'] + 0.14, 0.14, 0.07), (DOOR['x'], -D / 2 + 0.05, DOOR['h'] + 0.035), M_BLACK, bevel=0.005)
box('door_leaf', (DOOR['w'] - 0.01, 0.045, DOOR['h'] - 0.01), (DOOR['x'], -D / 2 + 0.05, DOOR['h'] / 2), M_STEEL_DARK, bevel=0.003)
box('door_bar', (DOOR['w'] - 0.2, 0.05, 0.05), (DOOR['x'], -D / 2 + 0.1, 1.02), M_STEEL, bevel=0.01)
place('exit_light', 'exit_light', (DOOR['x'], -D / 2 + 0.06, DOOR['h'] + 0.1), rz=PI / 2, depth=0.42, solid=False)

# ---------------------------------------------------------------- the city below (backdrop only, never in the live game)
place('skyline', 'night_skyline', (0, D / 2 + 60, -34), width=150, live=False)

# ---------------------------------------------------------------- west: the cable stack with its cotter pin, and the medicine ball
STACK = (-W / 2 + 0.75, -0.6)
place('lat_pulldown', 'lat_pulldown', (STACK[0], STACK[1], 0), rz=-PI / 2, height=2.3)
place('medicine_ball', 'medicine_ball', (STACK[0] + 1.0, STACK[1] + 0.85, 0), rz=0.4, height=0.33)
place('bench_press', 'flat_bench', (-0.5, -2.55, 0), rz=0, height=1.6)

# north-west, at the glass: the treadmill facing the city, the flask on its console
TREAD = (-2.6, D / 2 - 1.35)
place('treadmill', 'treadmill', (TREAD[0], TREAD[1], 0), rz=-PI / 2, height=1.45)
place('flask', 'modified_thermos', (TREAD[0] + 0.3, TREAD[1] + 0.72, 1.08), rz=0.6, height=0.26)

# centre: the lifting platform and the barbell, under the light rail. Joel trains here.
PLAT = dict(x=1.0, y=0.6, w=3.0, d=2.4)
box('platform', (PLAT['w'], PLAT['d'], 0.04), (PLAT['x'], PLAT['y'], 0.02), M_PLATFORM, bevel=0.006)
collider('platform', (PLAT['x'], PLAT['y']), (PLAT['w'], PLAT['d']), 0.04)
place('barbell', 'barbell', (PLAT['x'], PLAT['y'] + 0.1, 0.04), rz=0, width=2.2)
place('power_rack', 'weight_room_set', (2.9, -2.2, 0), rz=PI, height=2.2)

# north-east, at the glass: the ring-light on its tripod, plugged into the floor box by the east wall
RING = (3.7, D / 2 - 1.25)
place('ring_light', 'ring_light', (RING[0], RING[1], 0), rz=0.96, height=1.85)   # the lit ring faces the room
PLUG = (W / 2 - 0.08, RING[1] - 0.2, 0.32)
box('socket_plate', (0.012, 0.09, 0.14), PLUG, M_STEEL, bevel=0.002)

# east wall: dumbbells and the breaker
place('dumbbell_rack', 'dumbbell_rack', (W / 2 - 0.4, -0.2, 0), rz=PI / 2, width=1.5)
BREAKER = (W / 2 - 0.02, -1.7, 1.45)
place('breaker_box', 'power_box_01', (BREAKER[0] - 0.2, BREAKER[1], 1.2), rz=PI / 2, height=0.55, solid=False)
place('boombox', 'boombox', (W / 2 - 0.4, -0.2, 0.68), rz=-PI / 2 - 0.2, width=0.45, solid=False)
place('fire_alarm', 'fire_alarm', (W / 2 - 0.02, -3.0, 1.5), rz=PI / 2, height=0.14, solid=False)
place('clock', 'wall_clock', (-W / 2 + 0.03, 1.8, 2.7), rz=PI / 2, width=0.34, solid=False)
place('camera_cctv', 'security_camera_01', (W / 2 - 0.25, -D / 2 + 0.25, H - 0.1), rz=2.4, longest=0.35, hang=True, solid=False)

# ---------------------------------------------------------------- ceiling: ducts, the light rail and the neon
place('duct', 'modular_airduct_rectangular_01', (-1.0, -2.4, H - 0.75), rz=0, width=7.5, solid=False)
# the light rail: three real track sections end to end, 1.08 m each, every one with its spot. This is what falls.
TRACK = 1.076
RAIL = dict(y=PLAT['y'], z=H - 0.005, x0=PLAT['x'] - 1.5 * TRACK, x1=PLAT['x'] + 1.5 * TRACK)
SPOTS = [RAIL['x0'] + TRACK * (i + 0.5) for i in range(3)]
for i, sx in enumerate(SPOTS):
    place(f'track_spot_{i}', 'track_spot', (sx, RAIL['y'], RAIL['z']), rz=0, width=TRACK, hang=True, solid=False)
# neon: two runs along the ceiling towards the glass, one down the north-east corner
box('neon_run_a', (0.04, D - 1.2, 0.03), (-1.6, 0.6, H - 0.03), M_NEON)
box('neon_run_b', (0.04, D - 1.2, 0.03), (4.2, 0.6, H - 0.03), M_NEON)
box('neon_corner', (0.03, 0.03, H - 0.4), (W / 2 - 0.04, D / 2 - 0.4, H / 2), M_NEON)
# treadmill standby light
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.008, location=(TREAD[0] + 0.0, TREAD[1] + 0.66, 1.33))
bpy.context.active_object.name = 'tread_led'; bpy.context.active_object.data.materials.append(M_LED_RED)

# ---------------------------------------------------------------- lighting (step 5): warm spots on the rail, the cool city, blue neon
for i, sx in enumerate(SPOTS):
    light(f'rail_spot_{i}', 'SPOT', (sx, RAIL['y'], RAIL['z'] - 0.25), 2600, WARM, target=(sx + 0.25 * (i - 1), RAIL['y'] - 0.3, 0),
          spot_size=math.radians(36), spot_blend=0.45, shadow_soft_size=0.03)
wf = light('window_fill', 'AREA', (0, D / 2 + 0.8, 1.8), 600, COOL, target=(0, 0, 0.6), shape='RECTANGLE', size=W, size_y=3.0)
wf.visible_camera = False; wf.visible_glossy = False; wf.visible_transmission = False
for k, x in enumerate((-1.6, 4.2)):
    nl = light(f'neon_glow_{k}', 'AREA', (x, 0.6, H - 0.06), 80, NEON, target=(x, 0.6, 0), shape='RECTANGLE', size=0.08, size_y=D - 1.2)
    nl.visible_camera = False
nc = light('neon_corner_glow', 'AREA', (W / 2 - 0.08, D / 2 - 0.4, H / 2), 60, NEON, target=(0, D / 2 - 0.4, H / 2), shape='RECTANGLE', size=0.06, size_y=H - 0.4)
nc.visible_camera = False
rl = light('ring_glow', 'AREA', (RING[0] - 0.12, RING[1] - 0.08, 1.62), 40, (1.0, 0.94, 0.86), target=(0, 0.5, 1.2), shape='DISK', size=0.45)
rl.visible_camera = False
light('exit_glow', 'POINT', (DOOR['x'], -D / 2 + 0.35, DOOR['h'] + 0.1), 14, RED, shadow_soft_size=0.1)
light('tread_glow', 'POINT', (TREAD[0], TREAD[1] + 0.6, 1.36), 1.5, RED, shadow_soft_size=0.05)
light('lift_glow', 'POINT', (LX, -D / 2 + 0.4, LIFT['h'] + 0.3), 4, (1.0, 0.55, 0.2), shadow_soft_size=0.1)
world = bpy.data.worlds.new('night'); world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.008, 0.014, 0.035, 1); bg.inputs['Strength'].default_value = 1.0
scene.world = world

# ---------------------------------------------------------------- fog (step 6)
fog('fog', (-W / 2 + 0.01, -D / 2 + 0.01, 0.01), (W / 2 - 0.01, D / 2 - 0.01, H - 0.01), density=0.009, anisotropy=0.6, color=(0.92, 0.9, 0.88))

# ---------------------------------------------------------------- rain (step 7): streaks falling past the glass
random.seed(9)
rain_mat = glass_mat('rain', ior=1.33)
bpy.ops.mesh.primitive_cylinder_add(radius=0.004, depth=0.5, vertices=6, location=(0, 0, -50))
drop = bpy.context.active_object; drop.name = 'raindrop'; drop.data.materials.append(rain_mat)
rain = bpy.data.collections.new('rain'); scene.collection.children.link(rain)
for i in range(1200):
    o = bpy.data.objects.new(f'r{i}', drop.data)
    o.location = (random.uniform(-6, 6), random.uniform(D / 2 + 0.4, D / 2 + 5.0), random.uniform(-1.5, 4.5))
    o.rotation_euler = (random.uniform(-0.04, 0.04), random.uniform(0.02, 0.1), 0)
    o.visible_shadow = False
    rain.objects.link(o)

# ---------------------------------------------------------------- cameras
CAMS = {
    'hero': camera('cam_hero', (4.4, -1.1, 1.6), (-2.6, 2.6, 1.0), 46),
    'wide': camera('cam_wide', (-4.4, -3.6, 2.3), (1.5, 2.0, 0.9), 54),
    'glass': camera('cam_glass', (0.5, -1.5, 1.5), (0.3, 6.0, 1.4), 58),
    'west': camera('cam_west', (1.5, 1.0, 1.6), (-4.6, -0.6, 1.1), 50),
    'east': camera('cam_east', (-1.0, 0.0, 1.6), (4.8, 1.0, 1.0), 50),
    'door': camera('cam_door', (-1.0, 3.2, 1.6), (3.4, -4.0, 1.2), 52),
    'lift': camera('cam_lift', (0.5, 1.5, 1.6), (-3.2, -4.0, 1.1), 50),
    'rail': camera('cam_rail', (-1.8, -1.8, 0.6), (1.0, 0.6, 3.2), 56),
    'tread': camera('cam_tread', (-1.0, 1.2, 1.7), (-2.6, 2.9, 0.8), 45),
    'ring': camera('cam_ring', (2.0, 1.0, 1.5), (4.6, 2.5, 0.8), 50),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.4, look='AgX - Punchy')

GLOW = ('neon_blue', 'led_red', 'lift_call', 'lift_number')


def spots():
    return dict(
        start_a=to_game((DOOR['x'] - 0.5, -D / 2 + 1.1, 0)), start_b=to_game((DOOR['x'] + 0.4, -D / 2 + 1.5, 0)),
        lift=to_game((LX, -D / 2 + 0.3, 0)), pin=to_game((STACK[0] + 0.25, STACK[1], 0.9)),
        stack_stand=to_game((STACK[0] + 1.1, STACK[1] - 0.4, 0)), ball=to_game((STACK[0] + 1.0, STACK[1] + 0.85, 0.165)),
        stop_cord=to_game((TREAD[0], TREAD[1] + 0.62, 1.15)), stop_cord_stand=to_game((TREAD[0], TREAD[1] - 0.9, 0)),
        flask=to_game((TREAD[0] + 0.3, TREAD[1] + 0.72, 1.08)), ring_light=to_game((RING[0], RING[1], 1.6)),
        plug=to_game(PLUG), plug_stand=to_game((PLUG[0] - 0.7, PLUG[1], 0)),
        breaker=to_game(BREAKER), breaker_stand=to_game((BREAKER[0] - 0.75, BREAKER[1], 0)),
        rail=to_game(((RAIL['x0'] + RAIL['x1']) / 2, RAIL['y'], RAIL['z'])), joel=to_game((PLAT['x'] + 0.2, PLAT['y'] - 0.5, 0.04)))


# Live effects the game adds on top of the bake (src/rooms/fx.js reads these), tuned so the live room matches this render.
FX = {"rain": {"lamp": "rail_spot_1", "ledge": False, "depth": 6, "spill": [0.35, 0.5, 1.0], "haze": 0.35, "hazeGlow": 1.4, "hazeTint": [0.02, 0.035, 0.06]}, "wetFloor": {"strength": 1.25}, "beams": [{"light": "rail_spot_0", "intensity": 0.1, "spread": 0.55, "pool": 0.16}, {"light": "rail_spot_1", "intensity": 0.1, "spread": 0.55, "pool": 0.16}, {"light": "rail_spot_2", "intensity": 0.1, "spread": 0.55, "pool": 0.16}], "shadow": "rail_spot_1", "bakeGain": {"floor": 2.2, "walls": 0.55, "dark": 1.4}, "exposure": 1.0, "fog": {"color": [0.012, 0.016, 0.026], "density": 0.035}, "envIntensity": 0.9, "lights": {"window_fill": 0.25, "neon_glow_0": 0.5, "neon_glow_1": 0.5, "rail_spot_0": 0.45, "rail_spot_1": 0.45, "rail_spot_2": 0.45}}


def write_json(out, backdrop):
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], window=dict(center=to_game((0, D / 2, (GL['z0'] + GL['z1']) / 2)), width=W, height=GL['z1'] - GL['z0']), backdrop=backdrop,
        door=dict(pos=to_game((DOOR['x'], -D / 2, 0)), width=DOOR['w']), lift=dict(pos=to_game((LX, -D / 2, 0)), width=LW),
        platform=dict(x=PLAT['x'], z=-PLAT['y'], w=PLAT['w'], d=PLAT['d']),
        rail=dict(a=to_game((RAIL['x0'], RAIL['y'], RAIL['z'])), b=to_game((RAIL['x1'], RAIL['y'], RAIL['z'])), spots=[f'track_spot_{i}' for i in range(3)]),
        spots=spots(), fx=FX))


BD_DIST, BD_FOV = 6.0, 110.0
BD_W = 2 * BD_DIST * math.tan(math.radians(BD_FOV) / 2)
BD_Z = 1.6
BACKDROP = dict(center=to_game((0, D / 2 + 0.12 + BD_DIST, BD_Z)), width=round(BD_W, 3), height=round(BD_W * 1024 / 2048, 3))

if '--json-only' in argv:
    write_json(os.path.join(ROOT, 'public', 'rooms', 'gym'), BACKDROP)
    sys.exit(0)

if '--export' in argv:
    out = os.path.join(ROOT, 'public', 'rooms', 'gym')
    work = os.path.join(SRC, 'bake', 'gym')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    fog_obj = bpy.data.objects['fog']
    # 1. the city through the glass, as a picture (no rain: the game animates that)
    pane.hide_render = True; rain.hide_render = True
    for o in rain.objects: o.hide_render = True
    bcam = camera('cam_backdrop_tmp', (0, D / 2 + 0.12, BD_Z), (0, D / 2 + 5, BD_Z), 70)
    bcam.data.sensor_fit = 'HORIZONTAL'; bcam.data.angle_x = math.radians(BD_FOV)
    scene.render.resolution_x, scene.render.resolution_y = 2048, 1024
    scene.cycles.samples = 64
    fog_obj.hide_render = True
    render(scene, bcam, os.path.join(out, 'backdrop.jpg'))
    bpy.data.objects.remove(bcam, do_unlink=True)
    # 2. the room seen from the middle, for reflections. Small bright things are left out (they tint every steel face).
    fog_obj.hide_render = False
    glowing = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    for o in glowing: o.hide_render = True
    for n in ('exit_glow', 'tread_glow', 'lift_glow'): bpy.data.objects[n].hide_render = True
    render_env(scene, (PLAT['x'], PLAT['y'] - 1.4, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=64)
    for o in glowing: o.hide_render = False
    for n in ('exit_glow', 'tread_glow', 'lift_glow'): bpy.data.objects[n].hide_render = False
    # 3. bake light and roughness into the floor, walls and dark fittings
    fog_obj.hide_render = True
    pane.hide_render = False
    groups = {
        'floor': dict(mats=[M_FLOOR, M_PLATFORM], size=(2048, 2048), normal=tex_ph('rubber_tiles', 'nor'), metres=1.0),
        'walls': dict(mats=[M_WALL], size=(2048, 2048), normal=tex_ph('concrete_wall_008', 'nor'), metres=2.4),
        'dark': dict(mats=[M_BLACK, M_CEIL], size=(1024, 1024)),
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
            metal.data.materials[i] = solid('x_' + m.name, (0.12, 0.125, 0.14) if dark else (0.55, 0.57, 0.6), rough=0.34 if dark else 0.26, metallic=1.0)
        exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    write_json(out, BACKDROP)
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
