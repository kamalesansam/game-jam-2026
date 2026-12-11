"""Build the cafe kitchen in Blender and render it. Follows the eight steps: model, base colour, texture,
shading, lighting, fog, rain, post. Usage:
   Blender --background --factory-startup --python tools/blender/kitchen.py -- <out.jpg> [width height samples] [--save file.blend]
"""
import bpy, bmesh, math, os, subprocess, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa
from parts import cabinet_island, canopy_hood, steel_panels, flame_ring, work_table

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'kitchen-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 else (960, 540, 48)
SAVE = argv[argv.index('--save') + 1] if '--save' in argv else None

scene = reset()
W, D, H = 10.0, 8.0, 3.6
PI = math.pi
SKILLET_RZ = 2.3
WARM = (1.0, 0.42, 0.13)
COOL = (0.30, 0.48, 1.0)
AC = os.path.join(SRC, 'ambientcg')
# The street outside is a photograph: Poly Haven's "hansaplatz" panorama (CC0), a city street at night.
# Blender shows it through the window and in reflections; tools/backdrop.py cuts the game's backdrop picture from it.
STREET = dict(hdri=os.path.join(SRC, 'polyhaven', 'hdris', 'hansaplatz_4k.hdr'), yaw=26.0, dist=14.0, fov=120.0,
              size=(2560, 1035), exposure=-0.3, horizon=1.7)

# ---------------------------------------------------------------- materials (steps 2 to 4)
M_FLOOR = tiled('floor', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=2.0, tint=(0.22, 0.24, 0.27), rough_mul=0.75, metallic=0.0, coat=0.25, wet=dict(amount=0.6, scale=0.8))
M_WALL = tiled('wall', tex_ph('long_white_tiles', 'diff'), tex_ph('long_white_tiles', 'nor'), arm_path=tex_ph('long_white_tiles', 'arm'),
               metres=1.4, tint=(0.16, 0.21, 0.24), rough_mul=0.7, metallic=0.0, coat=0.35, coat_rough=0.12, grime=dict(amount=0.7, scale=2.2))
M_MARBLE = tiled('marble', os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_Color.jpg'), os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_NormalGL.jpg'),
                 rough_path=os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_Roughness.jpg'), metres=1.5, tint=(0.75, 0.76, 0.8),
                 rough_mul=0.5, coat=1.0, coat_rough=0.04, normal_strength=0.3)
M_STEEL = steel('steel', (0.60, 0.62, 0.64), rough=0.22, smudge=0.22)
M_STEEL_DARK = steel('steel_dark', (0.20, 0.21, 0.23), rough=0.3, smudge=0.25)
M_FILTER = steel('filter_steel', (0.32, 0.33, 0.35), rough=0.38, smudge=0.2)
M_BLACK = solid('black_paint', (0.012, 0.013, 0.016), rough=0.32, coat=0.4)
M_CABINET = solid('cabinet_black', (0.016, 0.017, 0.02), rough=0.42, coat=0.25)
M_WOOD = solid('wood', (0.075, 0.042, 0.022), rough=0.75)
M_CEIL = solid('ceiling', (0.02, 0.021, 0.024), rough=0.9)
M_BULB = emitter('bulb', WARM, 180.0)
M_RUBBER = solid('rubber', (0.012, 0.012, 0.013), rough=0.82)
M_RED = solid('red_grip', (0.42, 0.02, 0.015), rough=0.45, coat=0.3)
M_SPOT = emitter('downlight', (1.0, 0.86, 0.7), 40.0)
M_FLAME = emitter('gas_flame', (0.12, 0.35, 1.0), 30.0)
M_LED_RED = emitter('led_red', (1.0, 0.05, 0.03), 25.0)
M_TUBE = emitter('tube_light', (0.72, 0.86, 1.0), 14.0)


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


M_GLASS = glass_mat('glass')
M_WATER = glass_mat('water', ior=1.33, color=(0.92, 0.97, 1.0))
M_PANE = glass_mat('window_pane', drops=True)

# ---------------------------------------------------------------- the room shell (step 1)
WIN = dict(x=-2.7, z=1.95, w=3.6, h=1.9)
plane('floor', (W, D), (0, 0, 0), mat=M_FLOOR)
plane('ceiling', (W, D), (0, 0, H), rot=(PI, 0, 0), mat=M_CEIL)
plane('wall_s', (W, H), (0, -D / 2, H / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
plane('wall_e', (D, H), (W / 2, 0, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)
plane('wall_w', (D, H), (-W / 2, 0, H / 2), rot=(PI / 2, 0, PI / 2), mat=M_WALL)
x0, x1 = WIN['x'] - WIN['w'] / 2, WIN['x'] + WIN['w'] / 2
z0, z1 = WIN['z'] - WIN['h'] / 2, WIN['z'] + WIN['h'] / 2
for name, sx, sz, cx, cz in [('wall_n_l', x0 + W / 2, H, (x0 - W / 2) / 2, H / 2), ('wall_n_r', W / 2 - x1, H, (x1 + W / 2) / 2, H / 2),
                              ('wall_n_b', WIN['w'], z0, WIN['x'], z0 / 2), ('wall_n_t', WIN['w'], H - z1, WIN['x'], (H + z1) / 2)]:
    plane(name, (sx, sz), (cx, D / 2, cz), rot=(PI / 2, 0, 0), mat=M_WALL)
box('skirting_n', (W, 0.03, 0.12), (0, D / 2 - 0.015, 0.06), M_BLACK, bevel=0.004)
box('skirting_s', (W, 0.03, 0.12), (0, -D / 2 + 0.015, 0.06), M_BLACK, bevel=0.004)
box('skirting_w', (0.03, D, 0.12), (-W / 2 + 0.015, 0, 0.06), M_BLACK, bevel=0.004)
# window: reveal, frame, mullions, sill, wet pane
for i in range(5):
    box(f'mullion_{i}', (0.06, 0.12, WIN['h'] + 0.06), (x0 + WIN['w'] / 4 * i, D / 2 + 0.02, WIN['z']), M_BLACK, bevel=0.006)
for j, dz in enumerate((-WIN['h'] / 2, 0.1, WIN['h'] / 2)):
    box(f'transom_{j}', (WIN['w'] + 0.06, 0.12, 0.06), (WIN['x'], D / 2 + 0.02, WIN['z'] + dz), M_BLACK, bevel=0.006)
box('sill', (WIN['w'] + 0.2, 0.24, 0.05), (WIN['x'], D / 2 - 0.08, z0 - 0.03), M_STEEL_DARK, bevel=0.006)
pane = box('pane', (WIN['w'], 0.008, WIN['h']), (WIN['x'], D / 2 + 0.05, WIN['z']), M_PANE)
pane.visible_shadow = False   # glass must not block the light coming in
# service door in the south wall: frame, leaf with a porthole, kick and push plates
DOOR = dict(x=3.2, w=0.95, h=2.1)
box('door_frame_l', (0.07, 0.14, DOOR['h'] + 0.07), (DOOR['x'] - DOOR['w'] / 2 - 0.035, -D / 2 + 0.05, (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('door_frame_r', (0.07, 0.14, DOOR['h'] + 0.07), (DOOR['x'] + DOOR['w'] / 2 + 0.035, -D / 2 + 0.05, (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('door_frame_t', (DOOR['w'] + 0.14, 0.14, 0.07), (DOOR['x'], -D / 2 + 0.05, DOOR['h'] + 0.035), M_BLACK, bevel=0.005)
box('door_leaf', (DOOR['w'] - 0.01, 0.045, DOOR['h'] - 0.01), (DOOR['x'], -D / 2 + 0.05, DOOR['h'] / 2), M_STEEL_DARK, bevel=0.003)
box('door_kick', (DOOR['w'] - 0.08, 0.004, 0.3), (DOOR['x'], -D / 2 + 0.075, 0.19), M_STEEL, bevel=0.001)
box('door_push', (0.14, 0.004, 0.4), (DOOR['x'] - DOOR['w'] / 2 + 0.14, -D / 2 + 0.075, 1.15), M_STEEL, bevel=0.001)
bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.018, location=(DOOR['x'], -D / 2 + 0.078, 1.55), rotation=(PI / 2, 0, 0), major_segments=32, minor_segments=10)
bpy.context.active_object.name = 'door_porthole_ring'; bpy.context.active_object.data.materials.append(M_STEEL); bpy.ops.object.shade_smooth(); SHELL.append(bpy.context.active_object)
cylinder('door_porthole', 0.165, 0.01, (DOOR['x'], -D / 2 + 0.076, 1.55), emitter('corridor_glow', (1.0, 0.72, 0.45), 1.6), rot=(PI / 2, 0, 0), verts=32)
box('exit_sign', (0.34, 0.04, 0.16), (DOOR['x'], -D / 2 + 0.03, DOOR['h'] + 0.28), emitter('exit_sign', (0.05, 1.0, 0.25), 6.0), bevel=0.004)
# the breaker box by the door, with a hand switch on its side: one of the two things the players can cut
BRK = dict(x=DOOR['x'] - 1.25, z=1.2, h=0.55)
place('breaker_box', 'power_box_01', (BRK['x'], -D / 2 + 0.02, BRK['z']), rz=0, height=BRK['h'], solid=False)
BRK_PIVOT = (BRK['x'] + 0.285, -D / 2 + 0.2, BRK['z'] + 0.2)
box('breaker_plate', (0.012, 0.12, 0.2), (BRK['x'] + 0.262, -D / 2 + 0.2, BRK['z'] + 0.24), M_STEEL_DARK, bevel=0.003)
cylinder('breaker_conduit', 0.014, H - BRK['z'] - BRK['h'], (BRK['x'] + 0.1, -D / 2 + 0.03, (H + BRK['z'] + BRK['h']) / 2), M_STEEL_DARK, verts=10)
_arm = box('breaker_arm', (0.016, 0.022, 0.2), (BRK_PIVOT[0], BRK_PIVOT[1], BRK_PIVOT[2] + 0.1), M_STEEL, bevel=0.003)
_grip = cylinder('breaker_grip', 0.019, 0.1, (BRK_PIVOT[0] + 0.045, BRK_PIVOT[1], BRK_PIVOT[2] + 0.2), M_RED, rot=(0, PI / 2, 0), verts=16)
_hub = cylinder('breaker_hub', 0.024, 0.03, BRK_PIVOT, M_STEEL_DARK, rot=(0, PI / 2, 0), verts=16)
loose([_arm, _grip, _hub], 'breaker_handle', origin=BRK_PIVOT)

# ---------------------------------------------------------------- island: real cabinet fronts under black marble
ISL = dict(x=0.2, y=-0.7, w=4.0, d=1.3, top=0.92)
T = ISL['top']
cabinet_island('island', (ISL['x'], ISL['y']), (ISL['w'], ISL['d']), T, M_BLACK, M_CABINET, M_STEEL, M_MARBLE, bays=5)

place('board', 'wooden_cutting_board', (ISL['x'] - 1.35, ISL['y'] - 0.22, T), rz=0.12, width=0.62)
# the glass of iced water, with the bead that starts the chain
gx, gy, gz = ISL['x'] - 1.47, ISL['y'] - 0.2, T + 0.035
cup = cylinder('tumbler', 0.04, 0.15, (gx, gy, gz + 0.075), M_GLASS, verts=48)
bm = bmesh.new(); bm.from_mesh(cup.data)
top = max(bm.faces, key=lambda f: f.calc_center_median().z)
bmesh.ops.delete(bm, geom=[top], context='FACES'); bm.to_mesh(cup.data); bm.free()
sol = cup.modifiers.new('wall', 'SOLIDIFY'); sol.thickness = 0.003; sol.offset = -1
cup.visible_shadow = False
cylinder('water', 0.0365, 0.10, (gx, gy, gz + 0.056), M_WATER, verts=48).visible_shadow = False
for k, (dx, dy, dz, r) in enumerate([(0.008, 0.004, 0.1, 0.4), (-0.012, -0.006, 0.094, 1.1)]):
    box(f'ice_{k}', (0.024, 0.024, 0.024), (gx + dx, gy + dy, gz + dz), M_GLASS, bevel=0.005, rot=(r, r * 0.7, r * 1.3))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.005, location=(gx + 0.041, gy - 0.004, gz + 0.105))
bpy.context.active_object.name = 'bead'; bpy.context.active_object.data.materials.append(M_WATER); bpy.ops.object.shade_smooth()

strip = place('power_strip', 'power_strip', (ISL['x'] - 0.62, ISL['y'] - 0.28, T), rz=PI / 2 + 0.25, depth=0.6)
place('toaster', 'toaster', (ISL['x'] - 0.15, ISL['y'] + 0.05, T), rz=-0.35, longest=0.34)
TRAY = (ISL['x'] - 0.15, ISL['y'] + 0.05, T + 0.238)
tray = loose(box('tray', (0.44, 0.3, 0.02), TRAY, M_STEEL, bevel=0.006, rot=(0, 0, -0.35)))
SKILLET = (ISL['x'] + 0.45, ISL['y'] + 0.3, T)
skillet = place('skillet', 'skillet', SKILLET, rz=SKILLET_RZ, longest=0.5)
place('coffee_machine', 'coffee_machine', (ISL['x'] + 1.5, ISL['y'] + 0.02, T), rz=-PI / 2, depth=0.78)
# the steam lever on the machine's front corner: it hangs to just above the counter, where a sliding pan can hit it
LEVER_PIVOT = (ISL['x'] + 1.085, ISL['y'] + 0.5, T + 0.3)
LEVER_LEN, LEVER_REST = 0.25, -0.42                       # metres, and the rest angle about Y (knob toward the west)
_knob_at = (LEVER_PIVOT[0] + math.sin(LEVER_REST) * LEVER_LEN, LEVER_PIVOT[1], LEVER_PIVOT[2] - math.cos(LEVER_REST) * LEVER_LEN)
_rod = cylinder('lever_rod', 0.007, LEVER_LEN, ((LEVER_PIVOT[0] + _knob_at[0]) / 2, LEVER_PIVOT[1], (LEVER_PIVOT[2] + _knob_at[2]) / 2), M_STEEL, rot=(0, -LEVER_REST, 0), verts=12)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.026, location=_knob_at, segments=20, ring_count=12)
_knob = bpy.context.active_object; _knob.name = 'lever_knob'; _knob.data.materials.append(M_BLACK); bpy.ops.object.shade_smooth()
_boss = cylinder('lever_boss', 0.02, 0.05, (LEVER_PIVOT[0] + 0.01, LEVER_PIVOT[1], LEVER_PIVOT[2]), M_STEEL, rot=(0, PI / 2, 0), verts=16)
lever = loose([_rod, _knob], 'lever', origin=LEVER_PIVOT)
STEAM = (LEVER_PIVOT[0] - 0.03, LEVER_PIVOT[1] + 0.07, T + 0.16)
place('metal_jug', 'metal_jug', (ISL['x'] + 0.98, ISL['y'] - 0.36, T), rz=0.6, height=0.2)
place('spoon', 'wooden_spoon', (ISL['x'] - 0.95, ISL['y'] + 0.3, T + 0.02), rz=1.1, longest=0.28)

# ---------------------------------------------------------------- pot rack and its lamp
# The whole rack hangs from one wooden peg under the beam: four cables run from its corners to a ring on the peg.
# It sits over the south half of the island, above the mat where Grace stands to wipe the counter.
RACK = dict(x=ISL['x'] + 0.5, y=ISL['y'] - 0.2, z=2.38)
PEG = (RACK['x'], RACK['y'], H - 0.31)
RING = (RACK['x'], RACK['y'], H - 0.36)
box('beam', (0.22, D - 0.4, 0.26), (RACK['x'], 0, H - 0.13), M_WOOD, bevel=0.01)
for sx in (-1, 1):   # two iron straps under the beam carry the peg
    box(f'peg_strap_{sx}', (0.012, 0.05, 0.09), (PEG[0] + sx * 0.075, PEG[1], H - 0.3), M_STEEL_DARK, bevel=0.002)
peg = loose(cylinder('peg', 0.019, 0.26, PEG, M_WOOD, rot=(0, PI / 2, 0), verts=14))
place('pot_rack', 'pot_rack', (RACK['x'], RACK['y'], RACK['z'] + 0.42), width=1.9, hang=True)
bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.007, location=RING, rotation=(0, PI / 2, 0), major_segments=24, minor_segments=8)
_ring = bpy.context.active_object; _ring.name = 'rack_ring'; _ring.data.materials.append(M_STEEL_DARK); bpy.ops.object.shade_smooth()
_cables = [_ring]
for dx in (-0.78, 0.78):
    for dy in (-0.22, 0.22):
        a0 = Vector((RING[0], RING[1], RING[2] - 0.045)); b0 = Vector((RACK['x'] + dx, RACK['y'] + dy, RACK['z'] + 0.4))
        d = b0 - a0
        c = cylinder('cable', 0.005, d.length, tuple((a0 + b0) / 2), M_STEEL_DARK, verts=8)
        c.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        _cables.append(c)
bridle = loose(_cables, 'bridle', origin=RING)
for name, (dx, dy, rz, w) in {'pan_a': (-0.55, -0.24, 0.3, 0.52), 'pan_b': (0.5, 0.26, 2.1, 0.44)}.items():
    p = place(name, 'brass_pan_01', (RACK['x'] + dx, RACK['y'] + dy, RACK['z'] - 0.36), depth=w)
    p.rotation_euler = (PI / 2, 0, rz)
pendant = place('pendant', 'hanging_industrial_lamp', (RACK['x'], RACK['y'], RACK['z'] + 0.62), height=0.95, hang=True)
for o in pendant.children_recursive:
    o.visible_shadow = False   # the lamp's own glass and cage must not swallow its light
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.04, location=(RACK['x'], RACK['y'], RACK['z'] - 0.24))
bulb = bpy.context.active_object; bulb.name = 'bulb'; bulb.data.materials.append(M_BULB); bulb.visible_shadow = False
# the rubber mat on the south side of the island, under the rack
MAT = (RACK['x'], ISL['y'] - ISL['d'] / 2 - 0.4, 0)
box('mat', (1.15, 0.62, 0.014), (MAT[0], MAT[1], 0.007), M_RUBBER, bevel=0.004)

# ---------------------------------------------------------------- north wall: sink, fridge, steel shelving, pot rack
place('wall_sink', 'metal_sink', (-0.42, D / 2 - 0.2, 0.62), width=0.5)
place('fridge', 'fridge', (0.75, D / 2 - 0.42, 0), height=1.95)
place('steel_shelving', 'steel_shelving', (2.3, D / 2 - 0.36, 0), height=2.0)
place('pot_shelves', 'worn_metal_rack', (3.78, D / 2 - 0.4, 0), height=1.95)
place('pot_a', 'brass_pot_01', (3.65, D / 2 - 0.42, 1.08), rz=0.4, height=0.3)
place('pot_b', 'brass_pot_02', (3.9, D / 2 - 0.42, 0.62), rz=1.0, width=0.38)
place('copper_set', 'copper_pots', (3.78, D / 2 - 0.42, 1.52), rz=0.2, width=0.8)
# under the window: a steel work table with the kettle, bottles and a plant
work_table('window_table', (WIN['x'] - 0.1, D / 2 - 0.42), 2.6, 0.7, M_STEEL, top=0.9, axis='x', wall_side=1)
TT = 0.9
place('plant', 'potted_plant_02', (WIN['x'] + 0.85, D / 2 - 0.36, TT), rz=0.5, height=0.62)
place('wine', 'wine_bottles_01', (WIN['x'] + 0.1, D / 2 - 0.3, TT), rz=0.1, width=0.6)
place('kettle', 'vintage_electric_kettle', (WIN['x'] - 0.55, D / 2 - 0.36, TT), rz=2.4, height=0.26)
place('tea_set', 'tea_set_01', (WIN['x'] - 1.0, D / 2 - 0.5, TT), rz=0.2, width=0.6)
place('tube_fixture', 'mounted_fluorescent_lights', (2.3, D / 2 - 0.12, 2.75), width=1.2, only='lights_a')

# ---------------------------------------------------------------- west wall shelves
place('shelves', 'steel_frame_shelves_03', (-W / 2 + 0.42, -0.2, 0), rz=PI / 2, width=2.3)
place('jug', 'jug_01', (-W / 2 + 0.42, 0.4, 1.2), rz=1.2, height=0.22)
place('goblets', 'brass_goblets', (-W / 2 + 0.42, -0.5, 1.2), rz=1.6, width=0.42)
place('bowl', 'wooden_bowl_01', (-W / 2 + 0.42, -0.1, 0.68), width=0.3)
place('crate', 'plastic_crate_01', (-W / 2 + 0.5, -2.2, 0), rz=0.3, width=0.34)
place('carton', 'cardboard_box_01', (-W / 2 + 0.55, -2.9, 0), rz=-0.2, width=0.42)
place('sconce', 'industrial_wall_sconce', (-W / 2 + 0.05, -0.2, 2.25), rz=PI / 2, height=0.36)

# ---------------------------------------------------------------- east wall: a real cooking line under a canopy hood
XE = W / 2
steel_panels('splash', XE, -2.6, 3.0, 0.0, 2.05, M_STEEL)
place('range', 'range', (XE - 0.53, 2.05, 0), rz=-PI / 2, width=0.93)
place('flat_grill', 'flat_grill', (XE - 0.5, 1.0, 0), rz=-PI / 2, width=1.0)
place('range_b', 'range', (XE - 0.53, -0.02, 0), rz=-PI / 2, width=0.93)
work_table('line_table', (XE - 0.42, -1.55), 1.9, 0.72, M_STEEL, top=0.9, axis='y', wall_side=1)
place('microwave', 'vintage_microwave', (XE - 0.42, -1.95, 0.9), rz=-PI / 2, width=0.55)
place('cart', 'CoffeeCart_01', (-W / 2 + 0.55, 2.6, 0), rz=PI / 2, width=1.15)
place('enamel_pot', 'pot_enamel_01', (XE - 0.6, 0.2, 0.93), rz=0.3, width=0.3)
place('stock_pot', 'brass_pot_01', (XE - 0.6, 2.28, 0.93), rz=1.2, height=0.26)
hood_lights = canopy_hood('hood', XE, -0.45, 2.6, 2.02, M_STEEL, M_BLACK, M_FILTER, M_SPOT, depth=1.02, height=0.62, lights=3)
place('clock', 'wall_clock', (XE - 0.03, -3.0, 2.75), rz=-PI / 2, width=0.34)
place('extinguisher', 'korean_fire_extinguisher_01', (XE - 0.35, -3.3, 0), rz=-0.6, height=0.62)
place('stool', 'metal_stool_01', (ISL['x'] - 2.4, ISL['y'] + 0.4, 0), rz=0.4, height=0.78)
# standby lights: a red switch on the power strip and one on the coffee machine
box('strip_switch', (0.014, 0.022, 0.008), (ISL['x'] - 0.47, ISL['y'] - 0.325, T + 0.047), M_LED_RED, bevel=0.002, rot=(0, 0, 0.25))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.006, location=(ISL['x'] + 1.14, ISL['y'] - 0.2, T + 0.3))
bpy.context.active_object.name = 'coffee_led'; bpy.context.active_object.data.materials.append(M_LED_RED)

# ---------------------------------------------------------------- lighting (step 5): one warm key, cool from the window, small practicals
light('key', 'SPOT', (RACK['x'], RACK['y'], RACK['z'] - 0.3), 2400, WARM, target=(RACK['x'], RACK['y'], 0),
      spot_size=math.radians(112), spot_blend=0.9, shadow_soft_size=0.05)
light('rack_glow', 'POINT', (RACK['x'], RACK['y'], RACK['z'] - 0.12), 90, WARM, shadow_soft_size=0.08)
wf = light('window_fill', 'AREA', (WIN['x'], D / 2 + 0.7, WIN['z'] + 0.2), 520, COOL, target=(WIN['x'] + 0.9, 0, 0.7), shape='RECTANGLE', size=3.2, size_y=1.6)
wf.visible_camera = False; wf.visible_glossy = False; wf.visible_transmission = False
light('moon', 'SPOT', (WIN['x'] - 0.6, D / 2 + 3.2, 4.4), 11000, (0.34, 0.5, 1.0), target=(WIN['x'] + 1.6, -1.4, 0.2),
      spot_size=math.radians(32), spot_blend=0.35, shadow_soft_size=0.12)
light('street_lamp', 'POINT', (-0.8, 6.45, 2.9), 220, WARM, shadow_soft_size=0.1)
light('sconce_light', 'POINT', (-W / 2 + 0.35, -0.2, 2.1), 12, WARM, shadow_soft_size=0.05)
for j, (hx, hy, hz) in enumerate(hood_lights):
    light(f'hood_light_{j}', 'SPOT', (hx, hy, hz - 0.02), 110, (1.0, 0.84, 0.66), target=(hx + 0.25, hy, 0), spot_size=math.radians(100), spot_blend=0.85, shadow_soft_size=0.04)
light('tube_light', 'AREA', (2.3, D / 2 - 0.2, 2.7), 55, (0.7, 0.85, 1.0), target=(2.3, D / 2 - 1.2, 0.8), shape='RECTANGLE', size=1.1, size_y=0.12)
light('door_light', 'POINT', (DOOR['x'], -D / 2 + 0.35, 1.55), 6, (1.0, 0.7, 0.45), shadow_soft_size=0.15)
light('exit_light', 'POINT', (DOOR['x'], -D / 2 + 0.25, DOOR['h'] + 0.28), 3, (0.05, 1.0, 0.25), shadow_soft_size=0.1)
world = bpy.data.worlds.new('night'); world.use_nodes = True
wt = world.node_tree
bg = next(n for n in wt.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.012, 0.02, 0.045, 1); bg.inputs['Strength'].default_value = 1.0
scene.world = world
if os.path.exists(STREET['hdri']):
    # The camera, mirrors and glass see the photograph. Diffuse light still comes from the dim blue above,
    # so the baked light in the room does not pick up noise from a thousand small lamps.
    wout = next(n for n in wt.nodes if n.type == 'OUTPUT_WORLD')
    tc = wt.nodes.new('ShaderNodeTexCoord'); mp = wt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(STREET['yaw']))
    env = wt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(STREET['hdri'])
    street = wt.nodes.new('ShaderNodeBackground'); street.inputs['Strength'].default_value = 0.55
    lp = wt.nodes.new('ShaderNodeLightPath')
    m1 = wt.nodes.new('ShaderNodeMath'); m1.operation = 'MAXIMUM'
    m2 = wt.nodes.new('ShaderNodeMath'); m2.operation = 'MAXIMUM'
    mixw = wt.nodes.new('ShaderNodeMixShader')
    wt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); wt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    wt.links.new(env.outputs['Color'], street.inputs['Color'])
    wt.links.new(lp.outputs['Is Camera Ray'], m1.inputs[0]); wt.links.new(lp.outputs['Is Glossy Ray'], m1.inputs[1])
    wt.links.new(m1.outputs['Value'], m2.inputs[0]); wt.links.new(lp.outputs['Is Transmission Ray'], m2.inputs[1])
    wt.links.new(m2.outputs['Value'], mixw.inputs['Fac'])
    wt.links.new(bg.outputs['Background'], mixw.inputs[1]); wt.links.new(street.outputs['Background'], mixw.inputs[2])
    wt.links.new(mixw.outputs['Shader'], wout.inputs['Surface'])
else:
    print('MISSING STREET PANORAMA', STREET['hdri'], '(python3 tools/fetch_polyhaven.py hdris 4k hansaplatz)')

# ---------------------------------------------------------------- fog (step 6)
fog('fog', (-W / 2 + 0.01, -D / 2 + 0.01, 0.01), (W / 2 - 0.01, D / 2 - 0.01, H - 0.01), density=0.012, anisotropy=0.55)

# ---------------------------------------------------------------- rain (step 7): streaks in the alley
import random
random.seed(7)
rain_mat = glass_mat('rain', ior=1.33)
bpy.ops.mesh.primitive_cylinder_add(radius=0.0035, depth=0.42, vertices=6, location=(0, 0, -50))
drop = bpy.context.active_object; drop.name = 'raindrop'; drop.data.materials.append(rain_mat)
rain = bpy.data.collections.new('rain'); scene.collection.children.link(rain)
for i in range(900):
    o = bpy.data.objects.new(f'r{i}', drop.data)
    o.location = (random.uniform(-6, 4), random.uniform(D / 2 + 0.3, D / 2 + 4.6), random.uniform(-0.3, 5.2))
    o.rotation_euler = (random.uniform(-0.04, 0.04), random.uniform(0.02, 0.1), 0)
    o.visible_shadow = False
    rain.objects.link(o)

# ---------------------------------------------------------------- cameras and render (step 8 happens in the game)
CAMS = {
    'hero': camera('cam_hero', (-3.55, -3.5, 1.38), (0.9, 0.9, 1.5), 40, fstop=2.8, focus=(ISL['x'] - 0.6, ISL['y'], 1.0)),
    'wide': camera('cam_wide', (-4.2, -3.6, 2.2), (0.6, 0.6, 1.0), 50),
    'line': camera('cam_line', (1.0, -2.9, 1.55), (3.6, 0.9, 1.25), 40),
    'sink': camera('cam_sink', (1.6, -1.9, 1.6), (-1.6, 3.2, 1.2), 42),
    'door': camera('cam_door', (-2.6, 2.4, 1.6), (2.4, -3.0, 1.2), 46),
    'top': camera('cam_top', (-0.6, -2.2, 3.3), (1.2, 0.9, 0.6), 62),
    'window': camera('cam_window', (-2.2, 0.5, 1.7), (-2.7, 6.0, 2.0), 60),
    'chain': camera('cam_chain', (ISL['x'] + 0.2, ISL['y'] - 2.3, 2.1), (ISL['x'] + 0.5, ISL['y'] + 0.1, 1.0), 55),
    'lever': camera('cam_lever', (LEVER_PIVOT[0] - 0.9, LEVER_PIVOT[1] + 0.75, T + 0.55), (LEVER_PIVOT[0], LEVER_PIVOT[1], T + 0.2), 40),
    'breaker': camera('cam_breaker', (BRK['x'] + 0.9, -D / 2 + 1.6, 1.6), (BRK['x'] + 0.15, -D / 2, 1.5), 45),
    'peg': camera('cam_peg', (RACK['x'] - 1.6, RACK['y'] - 1.6, 2.0), (RACK['x'], RACK['y'], 3.0), 45),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.35, look='AgX - Punchy')
if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)

def write_json(out, backdrop, parts=None):
    g = to_game
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], window=dict(center=g((WIN['x'], D / 2, WIN['z'])), width=WIN['w'], height=WIN['h']), backdrop=backdrop,
        island=dict(x=ISL['x'], z=-ISL['y'], w=ISL['w'], d=ISL['d'], top=ISL['top']), rack=dict(pos=g((RACK['x'], RACK['y'], RACK['z']))),
        glass=g((gx, gy, gz)), bead=g((gx + 0.041, gy - 0.004, gz + 0.105)),
        door=dict(pos=g((DOOR['x'], -D / 2, 0)), width=DOOR['w']),
        parts=parts if parts is not None else [o.name for o in LOOSE],
        spots=dict(   # named places the mission script uses
            start_a=g((DOOR['x'] - 0.5, -D / 2 + 1.1, 0)), start_b=g((DOOR['x'] + 0.5, -D / 2 + 1.5, 0)),
            mat=g(MAT), peg=g(PEG), ring=g(RING),
            lever=g(_knob_at), lever_pivot=g(LEVER_PIVOT), lever_stand=g((LEVER_PIVOT[0] - 0.02, ISL['y'] + ISL['d'] / 2 + 0.42, 0)), steam=g(STEAM),
            breaker=g((BRK_PIVOT[0] + 0.045, BRK_PIVOT[1], BRK_PIVOT[2] + 0.2)), breaker_pivot=g(BRK_PIVOT),
            breaker_stand=g((BRK['x'] + 0.25, -D / 2 + 0.95, 0)), breaker_box=g((BRK['x'], -D / 2 + 0.25, BRK['z'] + BRK['h'] / 2)),
            strip=g((ISL['x'] - 0.62, ISL['y'] - 0.28, T + 0.03)), toaster=g((ISL['x'] - 0.15, ISL['y'] + 0.05, T + 0.12)),
            tray=g(TRAY), skillet=g((SKILLET[0], SKILLET[1], T + 0.03)), board=g((ISL['x'] - 1.35, ISL['y'] - 0.22, T + 0.03)),
            hood=g((XE - 0.5, 1.05, 2.3)), beam_south=g((RACK['x'], -D / 2 + 0.3, H - 0.27)), beam_north=g((RACK['x'], D / 2 - 0.3, H - 0.27)))))


BD_W = 2 * STREET['dist'] * math.tan(math.radians(STREET['fov']) / 2)
BACKDROP = dict(center=to_game((WIN['x'], D / 2 + 0.12 + STREET['dist'], STREET['horizon'])), width=round(BD_W, 3),
                height=round(BD_W * STREET['size'][1] / STREET['size'][0], 3))


def cut_backdrop(out):
    """The game's picture of the street, cut from the same panorama by tools/backdrop.py (plain Python with OpenCV)."""
    cmd = ['python3', os.path.join(ROOT, 'tools', 'backdrop.py'), STREET['hdri'], os.path.join(out, 'backdrop.jpg'), '--yaw', str(STREET['yaw']),
           '--fov', str(STREET['fov']), '--size', '%dx%d' % STREET['size'], '--exposure', str(STREET['exposure'])]
    print('RUN', ' '.join(cmd))
    r = subprocess.run(cmd, capture_output=True, text=True)
    print(r.stdout.strip() or r.stderr.strip())


if '--json-only' in argv:
    write_json(os.path.join(ROOT, 'public', 'rooms', 'kitchen'), BACKDROP)
    sys.exit(0)
if '--backdrop-only' in argv:
    cut_backdrop(os.path.join(ROOT, 'public', 'rooms', 'kitchen'))
    sys.exit(0)

if '--export' in argv:
    # ------------------------------------------------------------ everything the live game needs
    out = os.path.join(ROOT, 'public', 'rooms', 'kitchen')
    work = os.path.join(SRC, 'bake', 'kitchen')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    fog_obj = bpy.data.objects['fog']
    # 1. the view through the window, as a picture (no rain: the game animates that)
    pane.hide_render = True; rain.hide_render = True
    for o in rain.objects: o.hide_render = True
    cut_backdrop(out)
    backdrop = BACKDROP
    # 2. the room seen from the middle, all the way round, for reflections
    fog_obj.hide_render = False
    # small bright things (bare bulb, sign, LEDs) would tint every flat steel face that looks their way, so the
    # reflection picture is taken without them. They still glow in the game as their own meshes.
    GLOW = ('bulb', 'downlight', 'gas_flame', 'led_red', 'tube_light', 'corridor_glow', 'exit_sign')
    glowing = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    for o in glowing: o.hide_render = True
    for n in ('exit_light', 'door_light'): bpy.data.objects[n].hide_render = True
    render_env(scene, (ISL['x'], ISL['y'] - 1.1, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=64)
    for o in glowing: o.hide_render = False
    for n in ('exit_light', 'door_light'): bpy.data.objects[n].hide_render = False
    if '--env-only' in argv:
        sys.exit(0)
    # 3. bake light and roughness into the walls, floor and counters
    fog_obj.hide_render = True
    pane.hide_render = False
    # things that move in the game must not leave their shadow baked where they started
    for o in [skillet, *skillet.children_recursive, *LOOSE]:
        o.hide_render = True
    groups = {
        'floor': dict(mats=[M_FLOOR], size=(2048, 2048), normal=tex_ph('granite_tile', 'nor'), metres=2.0),
        'walls': dict(mats=[M_WALL], size=(2048, 2048), normal=tex_ph('long_white_tiles', 'nor'), metres=1.4),
        'marble': dict(mats=[M_MARBLE], size=(1024, 1024), normal=os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_NormalGL.jpg'), metres=1.5, strength=0.3),
        'dark': dict(mats=[M_BLACK, M_CABINET, M_WOOD, M_CEIL, M_RUBBER], size=(2048, 2048)),
    }
    exported = []
    for gname, g in groups.items():
        obj = join_group('shell_' + gname, g['mats'])
        if obj is None: continue
        lit, rough, k = bake_group(obj, g['size'], work, samples=96)
        set_material(obj, baked_material('baked_' + gname, lit, rough, k, g.get('normal'), g.get('metres', 1.0), g.get('strength', 1.0)))
        exported.append(obj)
    metal = join_group('shell_metal', [M_STEEL, M_STEEL_DARK, M_FILTER])
    if metal:
        # keep the two steels as plain metals: their look comes from reflections, which the game draws live
        for i, m in enumerate(list(metal.data.materials)):
            dark = 'dark' in m.name
            metal.data.materials[i] = solid('x_' + m.name, (0.2, 0.21, 0.23) if dark else (0.6, 0.62, 0.64), rough=0.36 if dark else 0.26, metallic=1.0)
        exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in ('bulb', 'downlight', 'gas_flame', 'led_red', 'tube_light', 'corridor_glow', 'exit_sign') and not o.name.startswith('lit_window')]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    for o in LOOSE: o.hide_render = False
    parts = export_parts(os.path.join(out, 'parts.glb'), {
        'steel': ((0.6, 0.62, 0.64), 0.26, 1.0), 'steel_dark': ((0.2, 0.21, 0.23), 0.36, 1.0), 'wood': ((0.075, 0.042, 0.022), 0.75, 0.0),
        'black_paint': ((0.012, 0.013, 0.016), 0.32, 0.0), 'red_grip': ((0.42, 0.02, 0.015), 0.45, 0.0)})
    write_json(out, backdrop, parts)
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
