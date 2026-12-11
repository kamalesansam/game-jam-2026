"""Build the cafe kitchen in Blender and render it. Follows the eight steps: model, base colour, texture,
shading, lighting, fog, rain, post. Usage:
   Blender --background --factory-startup --python tools/blender/kitchen.py -- <out.jpg> [width height samples] [--save file.blend]
"""
import bpy, bmesh, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'kitchen-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 else (960, 540, 48)
SAVE = argv[argv.index('--save') + 1] if '--save' in argv else None

scene = reset()
W, D, H = 10.0, 8.0, 3.6
PI = math.pi
WARM = (1.0, 0.42, 0.13)
COOL = (0.30, 0.48, 1.0)
AC = os.path.join(SRC, 'ambientcg')

# ---------------------------------------------------------------- materials (steps 2 to 4)
M_FLOOR = tiled('floor', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=2.0, tint=(0.22, 0.24, 0.27), rough_mul=0.75, metallic=0.0, coat=0.25, wet=dict(amount=0.6, scale=0.8))
M_WALL = tiled('wall', tex_ph('long_white_tiles', 'diff'), tex_ph('long_white_tiles', 'nor'), arm_path=tex_ph('long_white_tiles', 'arm'),
               metres=1.4, tint=(0.16, 0.21, 0.24), rough_mul=0.7, metallic=0.0, coat=0.35, coat_rough=0.12, grime=dict(amount=0.7, scale=2.2))
M_MARBLE = tiled('marble', os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_Color.jpg'), os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_NormalGL.jpg'),
                 rough_path=os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_Roughness.jpg'), metres=1.5, tint=(0.75, 0.76, 0.8),
                 rough_mul=0.45, coat=1.0, coat_rough=0.03, normal_strength=0.3, wet=dict(amount=0.35, scale=14.0))
M_ALLEY = tiled('alley', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=3.0, tint=(0.12, 0.12, 0.13), rough_mul=0.9, metallic=0.0, wet=dict(amount=0.8, scale=0.5))
M_STEEL = steel('steel', (0.60, 0.62, 0.64), rough=0.22, smudge=0.22)
M_STEEL_DARK = steel('steel_dark', (0.20, 0.21, 0.23), rough=0.3, smudge=0.25)
M_BLACK = solid('black_paint', (0.012, 0.013, 0.016), rough=0.32, coat=0.4)
M_WOOD = solid('wood', (0.075, 0.042, 0.022), rough=0.75)
M_CEIL = solid('ceiling', (0.02, 0.021, 0.024), rough=0.9)
M_BULB = emitter('bulb', WARM, 180.0)
M_LITWIN = emitter('lit_window', (1.0, 0.72, 0.42), 5.0)
M_SPOT = emitter('downlight', (1.0, 0.82, 0.62), 40.0)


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
box('skirting_n', (W, 0.03, 0.12), (0, D / 2 - 0.015, 0.06), M_BLACK)
box('skirting_e', (0.03, D, 0.12), (W / 2 - 0.015, 0, 0.06), M_BLACK)
box('skirting_w', (0.03, D, 0.12), (-W / 2 + 0.015, 0, 0.06), M_BLACK)
# window: frame, mullions, sill, wet pane
for i in range(5):
    box(f'mullion_{i}', (0.06, 0.12, WIN['h'] + 0.06), (x0 + WIN['w'] / 4 * i, D / 2 + 0.02, WIN['z']), M_BLACK, bevel=0.006)
for j, dz in enumerate((-WIN['h'] / 2, 0.1, WIN['h'] / 2)):
    box(f'transom_{j}', (WIN['w'] + 0.06, 0.12, 0.06), (WIN['x'], D / 2 + 0.02, WIN['z'] + dz), M_BLACK, bevel=0.006)
box('sill', (WIN['w'] + 0.2, 0.24, 0.05), (WIN['x'], D / 2 - 0.08, z0 - 0.03), M_STEEL_DARK, bevel=0.006)
pane = box('pane', (WIN['w'], 0.008, WIN['h']), (WIN['x'], D / 2 + 0.05, WIN['z']), M_PANE)
pane.visible_shadow = False   # glass must not block the light coming in

# ---------------------------------------------------------------- the alley outside
plane('alley_ground', (16, 8), (-1.5, D / 2 + 4.0, -0.4), mat=M_ALLEY)
place('facade', 'modular_urban_apartments_facade', (-1.2, 9.3, -2.2), width=26, live=False)
place('street_lamp', 'street_lamp_01', (-0.8, 6.6, -0.4), height=3.6, live=False)
place('aircon', 'exterior_aircon_unit', (-3.9, 8.6, 0.6), width=1.8, live=False)
for i, (lx, lz) in enumerate([(-1.2, 2.4), (0.4, 0.9), (-0.2, 3.9)]):
    plane(f'lit_window_{i}', (0.7, 1.0), (WIN['x'] + lx, 8.6, lz), rot=(PI / 2, 0, 0), mat=M_LITWIN)

# ---------------------------------------------------------------- island
ISL = dict(x=0.2, y=-0.7, w=4.0, d=1.3, top=0.92)
T = ISL['top']
box('island_base', (ISL['w'] - 0.12, ISL['d'] - 0.12, T - 0.14), (ISL['x'], ISL['y'], (T - 0.14) / 2 + 0.08), M_BLACK, bevel=0.006)
box('island_kick', (ISL['w'] - 0.2, ISL['d'] - 0.2, 0.08), (ISL['x'], ISL['y'], 0.04), M_STEEL_DARK)
box('island_top', (ISL['w'], ISL['d'], 0.06), (ISL['x'], ISL['y'], T - 0.03), M_MARBLE, bevel=0.008)
for i in range(5):
    box(f'pull_{i}', (0.3, 0.02, 0.014), (ISL['x'] - 1.6 + i * 0.8, ISL['y'] - ISL['d'] / 2 + 0.05, 0.62), M_STEEL, bevel=0.004)
    box(f'gap_{i}', (0.012, 0.01, T - 0.2), (ISL['x'] - 2.0 + i * 0.8 + 0.4 * (i > -1) - 0.4, ISL['y'] - ISL['d'] / 2 + 0.058, (T - 0.14) / 2 + 0.08), M_STEEL_DARK)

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

place('power_strip', 'power_strip', (ISL['x'] - 0.62, ISL['y'] - 0.28, T), rz=PI / 2 + 0.25, depth=0.6)
place('toaster', 'toaster', (ISL['x'] - 0.15, ISL['y'] + 0.05, T), rz=-0.35, longest=0.34)
box('tray', (0.44, 0.3, 0.02), (ISL['x'] - 0.15, ISL['y'] + 0.05, T + 0.238), M_STEEL, bevel=0.006, rot=(0, 0, -0.35))
place('skillet', 'skillet', (ISL['x'] + 0.62, ISL['y'] - 0.18, T), rz=2.3, longest=0.5)
place('coffee_machine', 'coffee_machine', (ISL['x'] + 1.45, ISL['y'] + 0.1, T), rz=PI, width=0.78)
place('metal_jug', 'metal_jug', (ISL['x'] + 0.98, ISL['y'] - 0.36, T), rz=0.6, height=0.2)
place('spoon', 'wooden_spoon', (ISL['x'] - 0.95, ISL['y'] + 0.3, T + 0.02), rz=1.1, longest=0.28)

# ---------------------------------------------------------------- pot rack and its lamp
RACK = dict(x=ISL['x'] + 0.25, y=ISL['y'] + 0.1, z=2.38)
box('beam', (0.22, D - 0.4, 0.26), (RACK['x'], 0, H - 0.13), M_WOOD, bevel=0.01)
place('pot_rack', 'pot_rack', (RACK['x'], RACK['y'], RACK['z'] + 0.42), width=1.9, hang=True)
for dx in (-0.75, 0.75):
    for dy in (-0.2, 0.2):
        cylinder('chain', 0.008, H - RACK['z'] - 0.5, (RACK['x'] + dx, RACK['y'] + dy, (H + RACK['z'] + 0.2) / 2), M_STEEL_DARK, verts=8)
for name, (dx, dy, rz, w) in {'pan_a': (-0.55, -0.24, 0.3, 0.52), 'pan_b': (0.5, 0.26, 2.1, 0.44)}.items():
    p = place(name, 'brass_pan_01', (RACK['x'] + dx, RACK['y'] + dy, RACK['z'] - 0.36), depth=w)
    p.rotation_euler = (PI / 2, 0, rz)
peg = cylinder('peg', 0.02, 0.24, (RACK['x'], RACK['y'], H - 0.3), M_WOOD, rot=(0, PI / 2, 0), verts=12)
pendant = place('pendant', 'hanging_industrial_lamp', (RACK['x'], RACK['y'], RACK['z'] + 0.62), height=0.95, hang=True)
for o in pendant.children_recursive:
    o.visible_shadow = False   # the lamp's own glass and cage must not swallow its light
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.04, location=(RACK['x'], RACK['y'], RACK['z'] - 0.24))
bpy.context.active_object.name = 'bulb'; bpy.context.active_object.data.materials.append(M_BULB); bpy.context.active_object.visible_shadow = False

# ---------------------------------------------------------------- north wall, right of the window
place('fridge', 'fridge', (0.6, D / 2 - 0.42, 0), height=1.95)
place('pot_shelves', 'worn_metal_rack', (1.95, D / 2 - 0.4, 0), height=1.95)
place('pot_a', 'brass_pot_01', (1.8, D / 2 - 0.42, 1.08), rz=0.4, height=0.3)
place('pot_b', 'brass_pot_02', (2.1, D / 2 - 0.42, 0.62), rz=1.0, width=0.38)
place('copper_set', 'copper_pots', (1.95, D / 2 - 0.42, 1.52), rz=0.2, width=0.8)
box('sink_unit', (3.7, 0.66, 0.86), (WIN['x'], D / 2 - 0.36, 0.45), M_STEEL_DARK, bevel=0.005)
box('sink_top', (3.74, 0.7, 0.04), (WIN['x'], D / 2 - 0.36, 0.9), M_STEEL, bevel=0.005)
box('sink_bowl', (0.7, 0.42, 0.02), (WIN['x'] - 0.9, D / 2 - 0.36, 0.915), M_BLACK)
place('plant', 'potted_plant_02', (WIN['x'] + 1.35, D / 2 - 0.34, 0.92), rz=0.5, height=0.62)
place('wine', 'wine_bottles_01', (WIN['x'] + 0.35, D / 2 - 0.3, 0.92), rz=0.1, width=0.6)
place('kettle', 'vintage_electric_kettle', (WIN['x'] - 0.1, D / 2 - 0.34, 0.92), rz=2.4, height=0.26)
place('tea_set', 'tea_set_01', (WIN['x'] - 1.5, D / 2 - 0.52, 0.92), rz=0.2, width=0.7)

# ---------------------------------------------------------------- west wall shelves
place('shelves', 'steel_frame_shelves_03', (-W / 2 + 0.42, -0.2, 0), rz=PI / 2, width=2.3)
place('jug', 'jug_01', (-W / 2 + 0.42, 0.4, 1.2), rz=1.2, height=0.22)
place('goblets', 'brass_goblets', (-W / 2 + 0.42, -0.5, 1.2), rz=1.6, width=0.42)
place('bowl', 'wooden_bowl_01', (-W / 2 + 0.42, -0.1, 0.68), width=0.3)
place('crate', 'plastic_crate_01', (-W / 2 + 0.5, -2.2, 0), rz=0.3, width=0.34)
place('carton', 'cardboard_box_01', (-W / 2 + 0.55, -2.9, 0), rz=-0.2, width=0.42)
place('sconce', 'industrial_wall_sconce', (-W / 2 + 0.05, -0.2, 2.25), rz=PI / 2, height=0.36)

# ---------------------------------------------------------------- east wall: cooking line and hood
LX, LY, LEN = W / 2 - 0.45, 0.6, 4.4
box('line_base', (0.8, LEN, 0.88), (LX, LY, 0.44), M_STEEL_DARK, bevel=0.005)
box('line_top', (0.84, LEN + 0.04, 0.04), (LX, LY, 0.9), M_STEEL, bevel=0.005)
for i in range(4):
    by = LY + 1.2 - i * 0.6
    cylinder(f'burner_{i}', 0.13, 0.02, (LX - 0.05, by, 0.93), M_BLACK)
    for k in (-0.06, 0.06):
        box(f'grate_{i}_{k}', (0.3, 0.02, 0.012), (LX - 0.05, by + k, 0.945), M_BLACK)
    cylinder(f'knob_{i}', 0.02, 0.03, (LX - 0.41, by, 0.8), M_BLACK, rot=(0, PI / 2, 0), verts=16)
box('oven_door', (0.04, 1.6, 0.5), (LX - 0.4, LY - 1.3, 0.42), M_STEEL_DARK, bevel=0.004)
box('oven_bar', (0.03, 1.3, 0.02), (LX - 0.44, LY - 1.3, 0.7), M_STEEL, bevel=0.006)
place('enamel_pot', 'pot_enamel_01', (LX - 0.05, LY + 1.2, 0.95), rz=0.3, width=0.3)
place('stock_pot', 'brass_pot_01', (LX - 0.05, LY, 0.95), rz=1.2, height=0.26)
place('microwave', 'vintage_microwave', (LX, LY - 1.75, 0.92), rz=-PI / 2, width=0.55)
# hood: a trapezoid profile pushed along the wall
prof = [(-0.55, 0.0), (0.45, 0.0), (0.45, 0.62), (0.05, 0.62), (-0.55, 0.16)]
ya, yb = LY + 2.1, LY - 1.1
verts = [(LX + px, ya, 1.95 + pz) for px, pz in prof] + [(LX + px, yb, 1.95 + pz) for px, pz in prof]
faces = [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)]
hm = bpy.data.meshes.new('hood'); hm.from_pydata(verts, [], faces); hm.update()
hood = link(bpy.data.objects.new('hood', hm)); hood.data.materials.append(M_STEEL_DARK); SHELL.append(hood)
bv = hood.modifiers.new('bevel', 'BEVEL'); bv.width = 0.006; bv.segments = 2
for i in range(9):
    box(f'filter_{i}', (0.5, 0.03, 0.012), (LX - 0.1, ya - 0.2 - i * 0.35, 1.955), M_BLACK)
for j, dy in enumerate((1.3, 0.1)):
    cylinder(f'downlight_{j}', 0.035, 0.01, (LX - 0.25, LY + dy, 1.945), M_SPOT, verts=16)
    light(f'hood_light_{j}', 'SPOT', (LX - 0.25, LY + dy, 1.93), 45, (1.0, 0.8, 0.6), target=(LX - 0.45, LY + dy, 0), spot_size=math.radians(95), spot_blend=0.8, shadow_soft_size=0.03)
place('clock', 'wall_clock', (W / 2 - 0.03, -2.6, 2.75), rz=-PI / 2, width=0.34)
place('extinguisher', 'korean_fire_extinguisher_01', (W / 2 - 0.35, -2.5, 0), rz=-0.6, height=0.62)
place('stool', 'metal_stool_01', (ISL['x'] + 2.5, ISL['y'] - 0.3, 0), rz=0.4, height=0.78)

# ---------------------------------------------------------------- lighting (step 5)
light('key', 'SPOT', (RACK['x'], RACK['y'], RACK['z'] - 0.3), 2600, WARM, target=(RACK['x'], RACK['y'], 0),
      spot_size=math.radians(118), spot_blend=0.85, shadow_soft_size=0.05)
light('rack_glow', 'POINT', (RACK['x'], RACK['y'], RACK['z'] - 0.12), 90, WARM, shadow_soft_size=0.08)
wf = light('window_fill', 'AREA', (WIN['x'], D / 2 + 0.7, WIN['z'] + 0.2), 170, COOL, target=(WIN['x'] + 0.6, 0, 0.9), shape='RECTANGLE', size=3.2, size_y=1.6)
wf.visible_camera = False; wf.visible_glossy = False; wf.visible_transmission = False   # light the room, but never show up as a white panel in the window
light('moon', 'SPOT', (WIN['x'] - 0.6, D / 2 + 3.2, 4.4), 5200, (0.36, 0.52, 1.0), target=(WIN['x'] + 1.6, -1.4, 0.2),
      spot_size=math.radians(30), spot_blend=0.35, shadow_soft_size=0.12)
light('alley_lamp', 'POINT', (-0.8, 6.45, 2.9), 220, WARM, shadow_soft_size=0.1)
sky = light('alley_sky', 'AREA', (-1.5, D / 2 + 3.5, 7.5), 420, (0.25, 0.4, 1.0), target=(-1.5, D / 2 + 4.0, 0), shape='RECTANGLE', size=10, size_y=6)
sky.visible_camera = False; sky.visible_glossy = False; sky.visible_transmission = False
light('sconce_light', 'POINT', (-W / 2 + 0.35, -0.2, 2.1), 12, WARM, shadow_soft_size=0.05)
world = bpy.data.worlds.new('night'); world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.012, 0.02, 0.045, 1); bg.inputs['Strength'].default_value = 1.0
scene.world = world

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
    'window': camera('cam_window', (-2.2, 0.5, 1.7), (-2.7, 6.0, 2.0), 60),
    'alley': camera('cam_alley', (-9.0, 6.0, 6.0), (-1.5, 6.5, 1.0), 60),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.35, look='AgX - Punchy')
if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)

if '--export' in argv:
    # ------------------------------------------------------------ everything the live game needs
    out = os.path.join(ROOT, 'public', 'rooms', 'kitchen')
    work = os.path.join(SRC, 'bake', 'kitchen')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    fog_obj = bpy.data.objects['fog']
    # 1. the view through the window, as a picture (no rain: the game animates that)
    pane.hide_render = True; rain.hide_render = True
    for o in rain.objects: o.hide_render = True
    bd_dist, bd_fov = 4.4, 96.0
    bcam = camera('cam_backdrop_tmp', (WIN['x'], D / 2 + 0.12, WIN['z']), (WIN['x'], D / 2 + 5, WIN['z']), 70)
    bcam.data.sensor_fit = 'HORIZONTAL'; bcam.data.angle_x = math.radians(bd_fov); bcam.data.type = 'PERSP'
    scene.render.resolution_x, scene.render.resolution_y = 1536, 1024
    scene.cycles.samples = 96
    fog_obj.hide_render = True
    render(scene, bcam, os.path.join(out, 'backdrop.jpg'))
    bd_w = 2 * bd_dist * math.tan(math.radians(bd_fov) / 2)
    backdrop = dict(center=to_game((WIN['x'], D / 2 + 0.12 + bd_dist, WIN['z'])), width=round(bd_w, 3), height=round(bd_w * 1024 / 1536, 3))
    bpy.data.objects.remove(bcam, do_unlink=True)
    # 2. the room seen from the middle, all the way round, for reflections
    fog_obj.hide_render = False
    render_env(scene, (ISL['x'], ISL['y'] - 1.1, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=48)
    # 3. bake light and roughness into the walls, floor and counters
    fog_obj.hide_render = True
    pane.hide_render = False
    groups = {
        'floor': dict(mats=[M_FLOOR], size=(2048, 2048), normal=tex_ph('granite_tile', 'nor'), metres=2.0),
        'walls': dict(mats=[M_WALL], size=(2048, 2048), normal=tex_ph('long_white_tiles', 'nor'), metres=1.4),
        'marble': dict(mats=[M_MARBLE], size=(1024, 1024), normal=os.path.join(AC, 'Marble016', 'Marble016_1K-JPG_NormalGL.jpg'), metres=1.5, strength=0.3),
        'dark': dict(mats=[M_BLACK, M_WOOD, M_CEIL], size=(1024, 1024)),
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
        # keep the two steels as plain metals: their look comes from reflections, which the game draws live
        for i, m in enumerate(list(metal.data.materials)):
            dark = 'dark' in m.name
            metal.data.materials[i] = solid('x_' + m.name, (0.2, 0.21, 0.23) if dark else (0.6, 0.62, 0.64), rough=0.36 if dark else 0.26, metallic=1.0)
        exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and (o.name == 'bulb' or o.name.startswith('downlight'))]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], window=dict(center=to_game((WIN['x'], D / 2, WIN['z'])), width=WIN['w'], height=WIN['h']), backdrop=backdrop,
        island=dict(x=ISL['x'], z=-ISL['y'], w=ISL['w'], d=ISL['d'], top=ISL['top']), rack=dict(pos=to_game((RACK['x'], RACK['y'], RACK['z']))),
        glass=to_game((gx, gy, gz)), bead=to_game((gx + 0.041, gy - 0.004, gz + 0.105))))
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    render(scene, CAMS[which], OUT)
