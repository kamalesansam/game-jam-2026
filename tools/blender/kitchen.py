"""Build the cafe kitchen in Blender and render it, following the eight steps: model, base colour, texture,
shading, lighting, fog, rain, post. The room follows Sam's reference pack (assets-src/reference, "01 Midnight Kitchen"):
its dimensioned plan, cutaway, wall elevations, prop sheets and materials.

The pack's plan has the window wall on the west. Here the room is turned a quarter turn so the window wall is north,
which is where the game's rain expects it. Pack (x, z) in metres maps to Blender (x, y) = (-z, -x):
cooking line on the east wall, dish storage on the west wall, alley door in the south wall, island long axis north to south.

Usage:
   Blender --background --factory-startup --python tools/blender/kitchen.py -- <out.jpg> [width height samples] [--cam a,b] [--export]
"""
import bpy, bmesh, math, os, subprocess, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa
import lib
from parts import cabinet_island, canopy_hood, steel_panels, work_table

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'kitchen-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 else (960, 540, 48)
SAVE = argv[argv.index('--save') + 1] if '--save' in argv else None

scene = reset()
W, D, H = 8.0, 10.0, 4.0
PI = math.pi
WARM = (1.0, 0.5, 0.18)
COOL = (0.30, 0.48, 1.0)
REF = os.path.join(SRC, 'reference', 'Hairline - Blender References', 'Materials')
pk = lambda mid, kind: os.path.join(REF, mid, '%s_%s_1k.jpg' % (mid, kind))
# The street outside is a photograph: Poly Haven's "hansaplatz" panorama (CC0), a city street at night.
STREET = dict(hdri=os.path.join(SRC, 'polyhaven', 'hdris', 'hansaplatz_4k.hdr'), yaw=26.0, dist=14.0, fov=120.0,
              size=(2560, 1035), exposure=-0.3, horizon=1.7)

# ---------------------------------------------------------------- materials (steps 2 to 4), from the pack where it has them
M_FLOOR = tiled('floor', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=2.0, tint=(0.2, 0.2, 0.22), rough_mul=0.7, metallic=0.0, coat=0.3, wet=dict(amount=0.6, scale=0.8))
M_WALL = tiled('wall', pk('concrete', 'diff'), pk('concrete', 'nor_gl'), arm_path=pk('concrete', 'arm'),
               metres=1.6, tint=(0.2, 0.2, 0.215), rough_mul=0.85, metallic=0.0, coat=0.12, coat_rough=0.3, grime=dict(amount=0.75, scale=2.0))
M_BRICK = tiled('brick', tex_ph('red_brick_03', 'diff'), tex_ph('red_brick_03', 'nor'), arm_path=tex_ph('red_brick_03', 'arm'),
                metres=1.3, tint=(0.42, 0.36, 0.34), rough_mul=0.9, metallic=0.0, grime=dict(amount=0.6, scale=2.4))
M_MARBLE = tiled('marble', pk('marble', 'diff'), pk('marble', 'nor_gl'), arm_path=pk('marble', 'arm'), metres=1.5, tint=(1.6, 1.45, 1.3),
                 rough_mul=0.8, metallic=0.0, coat=1.0, coat_rough=0.04, normal_strength=0.4)
M_STEEL = steel('steel', (0.60, 0.62, 0.64), rough=0.22, smudge=0.22)
M_STEEL_DARK = steel('steel_dark', (0.20, 0.21, 0.23), rough=0.3, smudge=0.25)
M_BRONZE = steel('bronze_steel', (0.12, 0.105, 0.09), rough=0.34, smudge=0.25)
M_FILTER = steel('filter_steel', (0.32, 0.33, 0.35), rough=0.38, smudge=0.2)
M_BRASS = steel('brass', (0.78, 0.57, 0.24), rough=0.25, smudge=0.15)
M_COPPER = steel('copper', (0.82, 0.42, 0.24), rough=0.28, smudge=0.2)
M_BLACK = solid('black_paint', (0.012, 0.013, 0.016), rough=0.32, coat=0.4)
M_DOOR = solid('door_paint', (0.035, 0.045, 0.06), rough=0.45, coat=0.2)
M_SHUTTER = solid('shutter_paint', (0.03, 0.06, 0.1), rough=0.5, coat=0.15)
M_WOOD = solid('wood', (0.16, 0.085, 0.035), rough=0.6)
M_CEIL = solid('ceiling', (0.022, 0.022, 0.025), rough=0.9)
M_CERAMIC = solid('ceramic', (0.62, 0.6, 0.55), rough=0.22, coat=0.6)
M_BULB = emitter('bulb', WARM, 180.0)
M_SPOT = emitter('downlight', (1.0, 0.82, 0.6), 40.0)
M_LED_RED = emitter('led_red', (1.0, 0.05, 0.03), 25.0)
M_STRIP = emitter('tube_light', (1.0, 0.72, 0.42), 9.0)
M_PANEL = emitter('corridor_glow', (0.55, 0.7, 1.0), 1.2)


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
WIN = dict(x=0.0, z=2.05, w=4.8, h=2.1)
plane('floor', (W, D), (0, 0, 0), mat=M_FLOOR)
plane('ceiling', (W, D), (0, 0, H), rot=(PI, 0, 0), mat=M_CEIL)
plane('wall_s', (W, H), (0, -D / 2, H / 2), rot=(PI / 2, 0, PI), mat=M_BRICK)   # brick on the door wall and the window wall, as in the pack
plane('wall_e', (D, H), (W / 2, 0, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)
plane('wall_w', (D, H), (-W / 2, 0, H / 2), rot=(PI / 2, 0, PI / 2), mat=M_WALL)
x0, x1 = WIN['x'] - WIN['w'] / 2, WIN['x'] + WIN['w'] / 2
z0, z1 = WIN['z'] - WIN['h'] / 2, WIN['z'] + WIN['h'] / 2
for name, sx, sz, cx, cz in [('wall_n_l', x0 + W / 2, H, (x0 - W / 2) / 2, H / 2), ('wall_n_r', W / 2 - x1, H, (x1 + W / 2) / 2, H / 2),
                              ('wall_n_b', WIN['w'], z0, WIN['x'], z0 / 2), ('wall_n_t', WIN['w'], H - z1, WIN['x'], (H + z1) / 2)]:
    plane(name, (sx, sz), (cx, D / 2, cz), rot=(PI / 2, 0, 0), mat=M_BRICK)
for nm, sz_, pos in [('skirting_n', (W, 0.03, 0.12), (0, D / 2 - 0.015, 0.06)), ('skirting_s', (W, 0.03, 0.12), (0, -D / 2 + 0.015, 0.06)),
                     ('skirting_w', (0.03, D, 0.12), (-W / 2 + 0.015, 0, 0.06)), ('skirting_e', (0.03, D, 0.12), (W / 2 - 0.015, 0, 0.06))]:
    box(nm, sz_, pos, M_BLACK, bevel=0.004)
# concrete beams under the ceiling, and a steel duct along the east side
for i, by in enumerate((-3.3, 0.0, 3.3)):
    box(f'ceiling_beam_{i}', (W, 0.3, 0.32), (0, by, H - 0.16), M_CEIL, bevel=0.01)
# window: tall panes in a black steel frame, a deep sill, blue louvred shutters folded back at each side
NM = 8
for i in range(NM + 1):
    box(f'mullion_{i}', (0.05, 0.12, WIN['h'] + 0.06), (x0 + WIN['w'] / NM * i, D / 2 + 0.02, WIN['z']), M_BLACK, bevel=0.006)
for j, dz in enumerate((-WIN['h'] / 2, 0.35, WIN['h'] / 2)):
    box(f'transom_{j}', (WIN['w'] + 0.06, 0.12, 0.05), (WIN['x'], D / 2 + 0.02, WIN['z'] + dz), M_BLACK, bevel=0.006)
box('sill', (WIN['w'] + 0.2, 0.24, 0.05), (WIN['x'], D / 2 - 0.08, z0 - 0.03), M_STEEL_DARK, bevel=0.006)
pane = box('pane', (WIN['w'], 0.008, WIN['h']), (WIN['x'], D / 2 + 0.05, WIN['z']), M_PANE)
pane.visible_shadow = False   # glass must not block the light coming in
for side in (-1, 1):
    sx_ = WIN['x'] + side * (WIN['w'] / 2 + 0.42)
    box(f'shutter_frame_{side}', (0.7, 0.05, WIN['h'] + 0.1), (sx_, D / 2 - 0.03, WIN['z']), M_SHUTTER, bevel=0.004)
    for k in range(22):
        box(f'shutter_slat_{side}_{k}', (0.58, 0.018, 0.07), (sx_, D / 2 - 0.062, z0 + 0.1 + k * (WIN['h'] - 0.1) / 22), M_SHUTTER, bevel=0.003, rot=(0.6, 0, 0))
# alley door in the south wall: frame, steel leaf with a small wired-glass panel, push bar and kick plate
DOOR = dict(x=2.4, w=0.95, h=2.1)
box('door_frame_l', (0.07, 0.14, DOOR['h'] + 0.07), (DOOR['x'] - DOOR['w'] / 2 - 0.035, -D / 2 + 0.05, (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('door_frame_r', (0.07, 0.14, DOOR['h'] + 0.07), (DOOR['x'] + DOOR['w'] / 2 + 0.035, -D / 2 + 0.05, (DOOR['h'] + 0.07) / 2), M_BLACK, bevel=0.005)
box('door_frame_t', (DOOR['w'] + 0.14, 0.14, 0.07), (DOOR['x'], -D / 2 + 0.05, DOOR['h'] + 0.035), M_BLACK, bevel=0.005)
box('door_leaf', (DOOR['w'] - 0.01, 0.045, DOOR['h'] - 0.01), (DOOR['x'], -D / 2 + 0.05, DOOR['h'] / 2), M_DOOR, bevel=0.003)
box('door_kick', (DOOR['w'] - 0.08, 0.004, 0.3), (DOOR['x'], -D / 2 + 0.075, 0.19), M_STEEL_DARK, bevel=0.001)
box('door_bar', (DOOR['w'] - 0.16, 0.035, 0.05), (DOOR['x'], -D / 2 + 0.11, 1.05), M_STEEL, bevel=0.012)
for sx_ in (-1, 1):
    box(f'door_bar_end_{sx_}', (0.05, 0.06, 0.09), (DOOR['x'] + sx_ * (DOOR['w'] / 2 - 0.1), -D / 2 + 0.09, 1.05), M_STEEL_DARK, bevel=0.006)
box('door_glass_frame', (0.3, 0.012, 0.4), (DOOR['x'], -D / 2 + 0.076, 1.62), M_BLACK, bevel=0.003)
box('door_glass', (0.24, 0.006, 0.34), (DOOR['x'], -D / 2 + 0.083, 1.62), M_PANEL)
# the breaker box by the door, with a hand switch on its side: one of the two things the players can cut
BRK = dict(x=DOOR['x'] - 1.35, z=1.2, h=0.55)
place('breaker_box', 'power_box_01', (BRK['x'], -D / 2 + 0.02, BRK['z']), rz=0, height=BRK['h'], solid=False)
BRK_PIVOT = (BRK['x'] + 0.285, -D / 2 + 0.2, BRK['z'] + 0.2)
box('breaker_plate', (0.012, 0.12, 0.2), (BRK['x'] + 0.262, -D / 2 + 0.2, BRK['z'] + 0.24), M_STEEL_DARK, bevel=0.003)
cylinder('breaker_conduit', 0.014, H - BRK['z'] - BRK['h'], (BRK['x'] + 0.1, -D / 2 + 0.03, (H + BRK['z'] + BRK['h']) / 2), M_STEEL_DARK, verts=10)
_arm = box('breaker_arm', (0.016, 0.022, 0.2), (BRK_PIVOT[0], BRK_PIVOT[1], BRK_PIVOT[2] + 0.1), M_STEEL, bevel=0.003)
_grip = cylinder('breaker_grip', 0.019, 0.1, (BRK_PIVOT[0] + 0.045, BRK_PIVOT[1], BRK_PIVOT[2] + 0.2), M_BLACK, rot=(0, PI / 2, 0), verts=16)
_hub = cylinder('breaker_hub', 0.024, 0.03, BRK_PIVOT, M_STEEL_DARK, rot=(0, PI / 2, 0), verts=16)
loose([_arm, _grip, _hub], 'breaker_handle', origin=BRK_PIVOT)


def look(pivot, tint=None, metal=None, rough=None, hue=None):
    """Recolour an imported model (the pack shows a copper rack and a copper espresso machine) and note it for the game."""
    if pivot is None: return
    for o in pivot.children_recursive:
        if o.type != 'MESH': continue
        for m in o.data.materials:
            if m is None or not m.use_nodes or m.get('looked'): continue
            m['looked'] = True
            nt = m.node_tree; b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if b is None: continue
            src = b.inputs['Base Color'].links[0].from_socket if b.inputs['Base Color'].links else None
            if hue is not None and src is not None:
                hs = nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Hue'].default_value = hue[0]; hs.inputs['Saturation'].default_value = hue[1]; hs.inputs['Value'].default_value = hue[2]
                nt.links.new(src, hs.inputs['Color']); nt.links.new(hs.outputs['Color'], b.inputs['Base Color']); src = hs.outputs['Color']
            if tint is not None:
                if src is not None:
                    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
                    nt.links.new(src, mx.inputs['A']); mx.inputs['B'].default_value = (*tint, 1); nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
                else:
                    c = b.inputs['Base Color'].default_value; b.inputs['Base Color'].default_value = (c[0] * tint[0], c[1] * tint[1], c[2] * tint[2], 1)
            if metal is not None:
                for l in list(b.inputs['Metallic'].links): nt.links.remove(l)
                b.inputs['Metallic'].default_value = metal
            if rough is not None:
                for l in list(b.inputs['Roughness'].links): nt.links.remove(l)
                b.inputs['Roughness'].default_value = rough
    for a in ANCHORS:
        if a['obj'] == pivot:
            a['extra'] = {k: v for k, v in dict(tint=tint, metal=metal, rough=rough, hue=hue).items() if v is not None}


COPPER = (1.0, 0.5, 0.28)

# ---------------------------------------------------------------- island: steel cabinets under dark marble, long axis north to south
ISL = dict(x=0.0, y=0.0, w=1.9, d=4.5, top=0.92)
T = ISL['top']
n0 = len(SHELL)
cabinet_island('island', (0, 0), (ISL['d'], ISL['w']), T, M_STEEL_DARK, M_BRONZE, M_STEEL, M_MARBLE, bays=6)
for o in SHELL[n0:]:   # built along X, then turned to run along Y
    o.location = (-o.location.y, o.location.x, o.location.z); o.rotation_euler = (o.rotation_euler.x, o.rotation_euler.y, o.rotation_euler.z + PI / 2)
lib.COLLIDERS[:] = [c for c in lib.COLLIDERS if c['name'] != 'island']
collider('island', (0, 0), (ISL['w'] + 0.04, ISL['d'] + 0.04), T)
# a warm strip under the worktop's overhang, as in the pack's island sheet
for sx_ in (-1, 1):
    box(f'island_glow_{sx_}', (0.008, ISL['d'] - 0.3, 0.012), (sx_ * (ISL['w'] / 2 - 0.004), 0, T - 0.045), M_STRIP)

place('board', 'wooden_cutting_board', (0.1, 1.38, T), rz=PI / 2 + 0.12, width=0.62)
# the glass of iced water, with the bead that starts the chain (pack anchor 01)
gx, gy, gz = 0.0, 1.4, T + 0.035
cup = cylinder('tumbler', 0.04, 0.15, (gx, gy, gz + 0.075), M_GLASS, verts=48)
bm = bmesh.new(); bm.from_mesh(cup.data)
top = max(bm.faces, key=lambda f: f.calc_center_median().z)
bmesh.ops.delete(bm, geom=[top], context='FACES'); bm.to_mesh(cup.data); bm.free()
sol = cup.modifiers.new('wall', 'SOLIDIFY'); sol.thickness = 0.003; sol.offset = -1
cup.visible_shadow = False
cylinder('water', 0.0365, 0.10, (gx, gy, gz + 0.056), M_WATER, verts=48).visible_shadow = False
for k, (dx, dy, dz, r) in enumerate([(0.008, 0.004, 0.1, 0.4), (-0.012, -0.006, 0.094, 1.1)]):
    box(f'ice_{k}', (0.024, 0.024, 0.024), (gx + dx, gy + dy, gz + dz), M_GLASS, bevel=0.005, rot=(r, r * 0.7, r * 1.3))
BEAD = (gx - 0.004, gy - 0.041, gz + 0.105)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.005, location=BEAD)
bpy.context.active_object.name = 'bead'; bpy.context.active_object.data.materials.append(M_WATER); bpy.ops.object.shade_smooth()

STRIP = (-0.45, 0.8, T)          # pack anchor 02
place('power_strip', 'power_strip', STRIP, rz=0.25, depth=0.6)
TOASTER = (0.12, 0.42, T)
place('toaster', 'toaster', TOASTER, rz=-0.35 - PI / 2, longest=0.34)
TRAY = (TOASTER[0], TOASTER[1], T + 0.238)
tray = loose(box('tray', (0.44, 0.3, 0.02), TRAY, M_STEEL, bevel=0.006, rot=(0, 0, -0.35 - PI / 2)))
SKILLET = (0.0, -0.1, T)         # pack anchor 03
skillet = place('skillet', 'skillet', SKILLET, rz=2.3 - PI / 2, longest=0.5)
MACHINE = (0.28, -1.5, T)        # pack anchor 04, moved 0.28 m east so its lever can be reached from the aisle
machine = place('coffee_machine', 'coffee_machine', MACHINE, rz=-PI, depth=0.52)
look(machine, hue=(0.545, 1.0, 0.75))   # the model's red body turned to the pack's copper
place('metal_jug', 'metal_jug', (-0.35, -1.0, T), rz=0.6, height=0.2)
place('spoon', 'wooden_spoon', (-0.5, 0.2, T + 0.02), rz=0.3, longest=0.28)
# the steam lever on the machine's front corner: a brass arm with a dark knob, hanging to just above the counter
LEVER_PIVOT = (MACHINE[0] + 0.36, MACHINE[1] + 0.29, T + 0.3)
LEVER_LEN, LEVER_REST = 0.25, 0.42
_knob_at = (LEVER_PIVOT[0], LEVER_PIVOT[1] + math.sin(LEVER_REST) * LEVER_LEN, LEVER_PIVOT[2] - math.cos(LEVER_REST) * LEVER_LEN)
_rod = cylinder('lever_rod', 0.008, LEVER_LEN, (LEVER_PIVOT[0], (LEVER_PIVOT[1] + _knob_at[1]) / 2, (LEVER_PIVOT[2] + _knob_at[2]) / 2), M_BRASS, rot=(LEVER_REST, 0, 0), verts=12)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=_knob_at, segments=20, ring_count=12)
_knob = bpy.context.active_object; _knob.name = 'lever_knob'; _knob.scale = (1, 1, 1.5); _knob.rotation_euler = (LEVER_REST, 0, 0)
_knob.data.materials.append(M_BLACK); bpy.ops.object.shade_smooth()
cylinder('lever_rose', 0.045, 0.012, (LEVER_PIVOT[0], LEVER_PIVOT[1] - 0.02, LEVER_PIVOT[2]), M_COPPER, rot=(PI / 2, 0, 0), verts=24)
cylinder('lever_boss', 0.02, 0.04, (LEVER_PIVOT[0], LEVER_PIVOT[1], LEVER_PIVOT[2]), M_BRASS, rot=(PI / 2, 0, 0), verts=16)
lever = loose([_rod, _knob], 'lever', origin=LEVER_PIVOT)
STEAM = (LEVER_PIVOT[0] - 0.08, LEVER_PIVOT[1] + 0.03, T + 0.16)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.006, location=(MACHINE[0] - 0.2, MACHINE[1] + 0.262, T + 0.3))
bpy.context.active_object.name = 'coffee_led'; bpy.context.active_object.data.materials.append(M_LED_RED)

# ---------------------------------------------------------------- the copper pot rack on its timber post (pack anchor 05)
# The whole rack hangs from one wooden peg under the post: four cables run from its corners to a ring on the peg.
RACK = dict(x=-0.45, y=-1.55, z=2.38)
PEG = (RACK['x'], RACK['y'], 3.2)
RING = (RACK['x'], RACK['y'], 3.15)
box('post', (0.2, 0.2, H - 3.27), (RACK['x'], RACK['y'], (H + 3.27) / 2), M_WOOD, bevel=0.008)
for sx_ in (-1, 1):
    box(f'peg_strap_{sx_}', (0.012, 0.05, 0.12), (PEG[0] + sx_ * 0.075, PEG[1], 3.23), M_STEEL_DARK, bevel=0.002)
peg = loose(cylinder('peg', 0.019, 0.26, PEG, M_WOOD, rot=(0, PI / 2, 0), verts=14))
rack = place('pot_rack', 'pot_rack', (RACK['x'], RACK['y'], RACK['z'] + 0.42), rz=PI / 2, width=1.9, hang=True)
look(rack, tint=COPPER, metal=1.0, rough=0.32)
bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.007, location=RING, rotation=(0, PI / 2, 0), major_segments=24, minor_segments=8)
_ring = bpy.context.active_object; _ring.name = 'rack_ring'; _ring.data.materials.append(M_STEEL_DARK); bpy.ops.object.shade_smooth()
_cables = [_ring]
for dx in (-0.22, 0.22):
    for dy in (-0.78, 0.78):
        a0 = Vector((RING[0], RING[1], RING[2] - 0.045)); b0 = Vector((RACK['x'] + dx, RACK['y'] + dy, RACK['z'] + 0.4))
        d = b0 - a0
        c = cylinder('cable', 0.005, d.length, tuple((a0 + b0) / 2), M_STEEL_DARK, verts=8)
        c.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        _cables.append(c)
bridle = loose(_cables, 'bridle', origin=RING)
for name, (dx, dy, rz, w) in {'pan_a': (-0.24, 0.55, 0.3, 0.52), 'pan_b': (0.26, -0.5, 2.1, 0.44), 'pan_c': (0.24, 0.2, 1.2, 0.4), 'pan_d': (-0.26, -0.3, 2.6, 0.46),
                               'pan_e': (0.25, 0.72, 0.7, 0.36), 'pan_f': (-0.25, -0.75, 1.9, 0.5), 'pan_g': (-0.26, 0.12, 2.9, 0.38), 'pan_h': (0.26, -0.15, 0.1, 0.48)}.items():
    p = place(name, 'brass_pan_01', (RACK['x'] + dx, RACK['y'] + dy, RACK['z'] - 0.36), depth=w)
    p.rotation_euler = (PI / 2, 0, rz)
    look(p, tint=(1.0, 0.62, 0.42))
pendant = place('pendant', 'hanging_industrial_lamp', (RACK['x'], RACK['y'], RACK['z'] + 0.62), height=0.95, hang=True)
for o in pendant.children_recursive:
    o.visible_shadow = False   # the lamp's own glass and cage must not swallow its light
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.04, location=(RACK['x'], RACK['y'], RACK['z'] - 0.24))
bulb = bpy.context.active_object; bulb.name = 'bulb'; bulb.data.materials.append(M_BULB); bulb.visible_shadow = False
MAT = (-ISL['w'] / 2 - 0.4, RACK['y'], 0)     # where Grace stands to wipe the counter, under the rack


def plates(name, x, y, z, n=8, r=0.125):
    for i in range(n):
        cylinder(f'{name}_{i}', r, 0.007, (x, y, z + 0.006 + i * 0.011), M_CERAMIC, verts=28)


def wall_shelf(name, x_wall, y0, y1, z, depth=0.3, side=1):
    """A long steel shelf on brackets, on the west (side=1) or east (side=-1) wall."""
    xc = x_wall + side * depth / 2
    box(name, (depth, y1 - y0, 0.03), (xc, (y0 + y1) / 2, z), M_STEEL, bevel=0.006)
    box(f'{name}_lip', (0.012, y1 - y0, 0.05), (x_wall + side * depth, (y0 + y1) / 2, z + 0.02), M_STEEL, bevel=0.003)
    n = max(2, round((y1 - y0) / 1.1))
    for i in range(n + 1):
        yb = y0 + 0.08 + (y1 - y0 - 0.16) * i / n
        box(f'{name}_bracket{i}', (depth - 0.04, 0.012, 0.16), (xc, yb, z - 0.09), M_STEEL_DARK, bevel=0.002)


# ---------------------------------------------------------------- north wall: steel counter under the window, shelving at the corners
work_table('window_table', (0.0, D / 2 - 0.42), 4.6, 0.7, M_STEEL, top=0.9, axis='x', wall_side=1)
TT = 0.9
place('plant', 'potted_plant_02', (-1.7, D / 2 - 0.36, TT), rz=0.5, height=0.62)
place('wine', 'wine_bottles_01', (-0.8, D / 2 - 0.3, TT), rz=0.1, width=0.6)
place('kettle', 'vintage_electric_kettle', (1.5, D / 2 - 0.36, TT), rz=2.4, height=0.26)
place('tea_set', 'tea_set_01', (0.7, D / 2 - 0.5, TT), rz=0.2, width=0.6)
plates('plates_n', 1.95, D / 2 - 0.4, TT, n=10)
place('shelves', 'steel_frame_shelves_03', (-3.15, D / 2 - 0.45, 0), rz=0, width=1.5)
place('pot_a', 'brass_pot_01', (-3.3, D / 2 - 0.45, 1.25), rz=0.4, height=0.3)
place('copper_set', 'copper_pots', (-3.1, D / 2 - 0.45, 0.68), rz=0.2, width=0.8)
place('steel_shelving', 'steel_shelving', (3.2, D / 2 - 0.38, 0), height=2.0)

# ---------------------------------------------------------------- west wall: dish storage (steel counter, two long shelves of plates, warm strip)
XW = -W / 2
work_table('dish_table', (XW + 0.42, 0.0), 6.4, 0.72, M_STEEL, top=0.9, axis='y', wall_side=-1)
steel_panels('dish_splash', XW, -3.2, 3.2, 0.95, 2.3, M_STEEL_DARK, facing=1)
wall_shelf('dish_shelf_a', XW, -3.1, 3.1, 1.45)
wall_shelf('dish_shelf_b', XW, -3.1, 3.1, 1.95)
for i, yy in enumerate((-2.7, -2.2, -1.7, -0.6, -0.1, 0.9, 1.4, 1.9, 2.7)):
    plates(f'plates_a{i}', XW + 0.16, yy, 1.465, n=6 + (i * 5) % 7, r=0.125 if i % 3 else 0.1)
for i, yy in enumerate((-2.5, -1.4, -0.9, 0.3, 1.1, 2.3)):
    plates(f'plates_b{i}', XW + 0.16, yy, 1.965, n=5 + (i * 3) % 6, r=0.11 if i % 2 else 0.14)
box('dish_strip', (0.02, 6.0, 0.012), (XW + 0.05, 0, 1.43), M_STRIP)
place('goblets', 'brass_goblets', (XW + 0.2, 0.55, 1.965), rz=1.6, width=0.42)
place('jug', 'jug_01', (XW + 0.2, -1.95, 1.965), rz=1.2, height=0.22)
place('bowl', 'wooden_bowl_01', (XW + 0.45, -1.2, 0.9), width=0.3)
place('pot_b', 'brass_pot_02', (XW + 0.45, 1.6, 0.9), rz=1.0, width=0.38)
plates('plates_t', XW + 0.42, 0.4, 0.9, n=12, r=0.14)
plates('plates_t2', XW + 0.42, -0.3, 0.9, n=7, r=0.12)
place('copper_set_b', 'copper_pots', (XW + 0.3, 2.55, 0.9), rz=PI / 2, width=0.8)
place('pot_c', 'brass_pot_01', (XW + 0.2, -0.75, 1.465), rz=0.7, height=0.22)
place('enamel_b', 'pot_enamel_01', (XW + 0.2, 2.25, 1.465), rz=2.0, width=0.26)
place('crate', 'plastic_crate_01', (XW + 0.45, -4.1, 0), rz=0.3, width=0.34)
place('carton', 'cardboard_box_01', (XW + 0.5, -4.55, 0), rz=-0.2, width=0.42)
place('stool', 'metal_stool_01', (-1.9, 3.3, 0), rz=0.4, height=0.78)

# ---------------------------------------------------------------- east wall: the cooking line under a canopy hood
XE = W / 2
steel_panels('splash', XE, -3.3, 3.3, 0.0, 2.15, M_STEEL)
place('fridge', 'fridge', (XE - 0.42, 3.75, 0), rz=-PI / 2, height=1.95)
place('range', 'range', (XE - 0.53, 2.0, 0), rz=-PI / 2, width=0.93)
place('flat_grill', 'flat_grill', (XE - 0.5, 0.95, 0), rz=-PI / 2, width=1.0)
place('range_b', 'range', (XE - 0.53, -0.07, 0), rz=-PI / 2, width=0.93)
work_table('line_table', (XE - 0.42, -1.75), 2.2, 0.72, M_STEEL, top=0.9, axis='y', wall_side=1)
place('microwave', 'vintage_microwave', (XE - 0.42, -2.3, 0.9), rz=-PI / 2, width=0.55)
place('enamel_pot', 'pot_enamel_01', (XE - 0.6, 0.15, 0.93), rz=0.3, width=0.3)
place('stock_pot', 'brass_pot_01', (XE - 0.6, 2.23, 0.93), rz=1.2, height=0.26)
plates('plates_e', XE - 0.45, -1.3, 0.9, n=7)
hood_lights = canopy_hood('hood', XE, -0.6, 2.6, 2.05, M_STEEL, M_BLACK, M_FILTER, M_SPOT, depth=1.05, height=0.66, lights=3)
box('hood_duct_top', (0.5, 0.6, H - 3.6), (XE - 0.32, 1.0, (H + 3.6) / 2), M_STEEL, bevel=0.004)
place('clock', 'wall_clock', (XE - 0.03, -2.6, 2.75), rz=-PI / 2, width=0.34)
place('extinguisher', 'korean_fire_extinguisher_01', (XE - 0.3, -4.2, 0), rz=-0.6, height=0.62)

# ---------------------------------------------------------------- south wall: door, wall shelves with bottles, a low steel counter
work_table('south_table', (-1.6, -D / 2 + 0.4), 2.6, 0.66, M_STEEL, top=0.9, axis='x', wall_side=-1)
place('pot_shelves', 'worn_metal_rack', (-3.3, -D / 2 + 0.42, 0), height=1.95)
place('wine_b', 'wine_bottles_01', (-1.2, -D / 2 + 0.3, 0.9), rz=0.2, width=0.6)
place('cart', 'CoffeeCart_01', (0.0, -D / 2 + 0.5, 0), rz=PI, width=1.05)
plates('plates_s', -2.3, -D / 2 + 0.4, 0.9, n=9)
# standby light on the power strip
box('strip_switch', (0.022, 0.014, 0.008), (STRIP[0] + 0.02, STRIP[1] + 0.2, T + 0.047), M_LED_RED, bevel=0.002, rot=(0, 0, 0.25))

# ---------------------------------------------------------------- lighting (step 5): warm lamp over the island, warm practicals round the room, cool rain light from the window
light('key', 'SPOT', (RACK['x'], RACK['y'], RACK['z'] - 0.3), 3000, WARM, target=(RACK['x'] + 0.2, RACK['y'] + 0.5, 0),
      spot_size=math.radians(118), spot_blend=0.9, shadow_soft_size=0.05)
light('rack_glow', 'POINT', (RACK['x'], RACK['y'], RACK['z'] - 0.12), 170, WARM, shadow_soft_size=0.08)
PENDANTS = [(-2.35, 2.3), (-2.35, -2.6), (2.1, 3.3), (2.0, -3.4), (0.1, 2.9)]
for i, (px, py) in enumerate(PENDANTS):
    pl_ = place(f'pendant_{i}', 'hanging_industrial_lamp', (px, py, H - 0.02), height=1.0, hang=True)
    if pl_:
        for o in pl_.children_recursive: o.visible_shadow = False
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, location=(px, py, H - 0.9))
    b_ = bpy.context.active_object; b_.name = f'bulb_p{i}'; b_.data.materials.append(M_BULB); b_.visible_shadow = False
    light(f'pendant_light_{i}', 'SPOT', (px, py, H - 0.98), 680, WARM, target=(px, py, 0), spot_size=math.radians(125), spot_blend=0.9, shadow_soft_size=0.05)
wf = light('window_fill', 'AREA', (WIN['x'], D / 2 + 0.7, WIN['z'] + 0.2), 400, COOL, target=(WIN['x'] + 0.4, 1.0, 0.7), shape='RECTANGLE', size=4.4, size_y=1.8)
wf.visible_camera = False; wf.visible_glossy = False; wf.visible_transmission = False
light('moon', 'SPOT', (WIN['x'] - 1.4, D / 2 + 3.2, 4.6), 6000, (0.34, 0.5, 1.0), target=(WIN['x'] + 0.6, 1.2, 0.2),
      spot_size=math.radians(40), spot_blend=0.35, shadow_soft_size=0.12)
light('street_lamp', 'POINT', (1.6, D / 2 + 2.4, 3.0), 220, WARM, shadow_soft_size=0.1)
for j, (hx, hy, hz) in enumerate(hood_lights):
    light(f'hood_light_{j}', 'SPOT', (hx, hy, hz - 0.02), 170, (1.0, 0.8, 0.58), target=(hx + 0.25, hy, 0), spot_size=math.radians(100), spot_blend=0.85, shadow_soft_size=0.04)
light('dish_strip_light', 'AREA', (XW + 0.2, 0, 1.4), 150, (1.0, 0.72, 0.42), target=(XW + 0.5, 0, 0.9), shape='RECTANGLE', size=0.1, size_y=6.0)
sc = place('sconce', 'industrial_wall_sconce', (DOOR['x'] - 0.75, -D / 2 + 0.05, 2.35), rz=PI, height=0.36)
light('door_light', 'POINT', (DOOR['x'] - 0.75, -D / 2 + 0.35, 2.3), 55, WARM, shadow_soft_size=0.06)
place('sconce_n', 'industrial_wall_sconce', (-3.0, D / 2 - 0.05, 2.9), rz=0, height=0.36)
light('sconce_light', 'POINT', (-3.0, D / 2 - 0.35, 2.85), 70, WARM, shadow_soft_size=0.06)
# warm bulkhead lamps round the walls: the pack's room glows from every side
for i, (wx, wy, wrz) in enumerate([(3.0, D / 2 - 0.05, 0), (XW + 0.05, 3.6, PI / 2), (XW + 0.05, -3.9, PI / 2), (-2.6, -D / 2 + 0.05, PI), (XE - 0.05, -3.6, -PI / 2)]):
    place(f'sconce_{i}', 'industrial_wall_sconce', (wx, wy, 2.95), rz=wrz, height=0.36)
    ox, oy = (0, -0.3) if abs(wy) > D / 2 - 0.2 and wy > 0 else (0, 0.3) if abs(wy) > D / 2 - 0.2 else ((0.3, 0) if wx < 0 else (-0.3, 0))
    light(f'wall_light_{i}', 'POINT', (wx + ox, wy + oy, 2.88), 75, WARM, shadow_soft_size=0.06)
for sx_ in (-1, 1):
    light(f'island_glow_light_{sx_}', 'AREA', (sx_ * (ISL['w'] / 2 + 0.02), 0, T - 0.06), 22, (1.0, 0.7, 0.4), target=(sx_ * (ISL['w'] / 2 + 0.3), 0, 0), shape='RECTANGLE', size=0.04, size_y=ISL['d'] - 0.4)
world = bpy.data.worlds.new('night'); world.use_nodes = True
wt = world.node_tree
bg = next(n for n in wt.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.02, 0.03, 0.06, 1); bg.inputs['Strength'].default_value = 1.0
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
fog('fog', (-W / 2 + 0.01, -D / 2 + 0.01, 0.01), (W / 2 - 0.01, D / 2 - 0.01, H - 0.01), density=0.0045, anisotropy=0.6)

# ---------------------------------------------------------------- rain (step 7): streaks outside the window
import random
random.seed(7)
rain_mat = glass_mat('rain', ior=1.33)
bpy.ops.mesh.primitive_cylinder_add(radius=0.0035, depth=0.42, vertices=6, location=(0, 0, -50))
drop = bpy.context.active_object; drop.name = 'raindrop'; drop.data.materials.append(rain_mat)
rain = bpy.data.collections.new('rain'); scene.collection.children.link(rain)
for i in range(900):
    o = bpy.data.objects.new(f'r{i}', drop.data)
    o.location = (random.uniform(-4.5, 4.5), random.uniform(D / 2 + 0.3, D / 2 + 4.6), random.uniform(-0.3, 5.2))
    o.rotation_euler = (random.uniform(-0.04, 0.04), random.uniform(0.02, 0.1), 0)
    o.visible_shadow = False
    rain.objects.link(o)

# ---------------------------------------------------------------- cameras and render (step 8 happens in the game)
CAMS = {
    'hero': camera('cam_hero', (-2.55, 2.75, 1.42), (1.5, -0.9, 1.38), 55, fstop=2.8, focus=(0.0, 0.8, 1.0)),
    'glass': camera('cam_glass', (-0.7, 2.1, 1.35), (0.05, 1.38, 1.0), 40),
    'wide': camera('cam_wide', (-3.3, -4.4, 2.5), (0.6, 0.6, 1.0), 62),
    'line': camera('cam_line', (-1.6, -0.8, 1.6), (4.0, 0.6, 1.3), 50),
    'window': camera('cam_window', (0.3, 0.6, 1.7), (0.0, 6.0, 1.9), 62),
    'dish': camera('cam_dish', (1.6, 0.3, 1.6), (-4.0, 0.0, 1.3), 58),
    'door': camera('cam_door', (-1.2, -0.6, 1.6), (2.0, -5.0, 1.3), 52),
    'top': camera('cam_top', (0.02, -0.4, 3.95), (0.0, 0.0, 0.0), 100),
    'chain': camera('cam_chain', (1.9, 0.4, 2.0), (0.0, -0.4, 1.0), 62),
    'lever': camera('cam_lever', (LEVER_PIVOT[0] + 0.75, LEVER_PIVOT[1] + 0.9, T + 0.55), (LEVER_PIVOT[0], LEVER_PIVOT[1], T + 0.2), 40),
    'breaker': camera('cam_breaker', (BRK['x'] + 0.9, -D / 2 + 1.6, 1.6), (BRK['x'] + 0.15, -D / 2, 1.5), 45),
    'peg': camera('cam_peg', (RACK['x'] - 1.6, RACK['y'] + 1.6, 2.0), (RACK['x'], RACK['y'], 3.0), 50),
    'cutaway': camera('cam_cutaway', (-0.2, -4.6, 3.6), (0.0, 0.6, 1.0), 78),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.3, look='AgX - Punchy')
if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)


def write_json(out, backdrop, parts=None):
    g = to_game
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], window=dict(center=g((WIN['x'], D / 2, WIN['z'])), width=WIN['w'], height=WIN['h']), backdrop=backdrop,
        island=dict(x=ISL['x'], z=-ISL['y'], w=ISL['w'], d=ISL['d'], top=ISL['top']), rack=dict(pos=g((RACK['x'], RACK['y'], RACK['z']))),
        glass=g((gx, gy, gz)), bead=g(BEAD),
        door=dict(pos=g((DOOR['x'], -D / 2, 0)), width=DOOR['w']),
        parts=parts if parts is not None else [o.name for o in LOOSE],
        # live lamps for people and props; every other lamp is only in the baked light
        live=['key', 'window_fill'] + [f'pendant_light_{i}' for i in range(len(PENDANTS))],
        bakeGain=dict(floor=1.0, walls=0.75, brick=0.8, marble=0.1, dark=0.8), steelEnv=0.3,
        shellLook={'x_bronze_steel': dict(color=[0.05, 0.044, 0.038], env=0.2), 'baked_marble': dict(env=0.6)},
        fall=[0, 0, 0.32],   # the rack tips west, towards the mat (radians about game x, y, z at the freeze)
        lever_swing=['x', -0.85], breaker_swing=['x', -1.9],
        spots=dict(   # named places the mission script uses
            start_a=g((DOOR['x'] - 0.5, -D / 2 + 1.1, 0)), start_b=g((DOOR['x'] + 0.5, -D / 2 + 1.5, 0)),
            mat=g(MAT), peg=g(PEG), ring=g(RING),
            lever=g(_knob_at), lever_pivot=g(LEVER_PIVOT), lever_stand=g((ISL['w'] / 2 + 0.42, LEVER_PIVOT[1] + 0.05, 0)), steam=g(STEAM),
            breaker=g((BRK_PIVOT[0] + 0.045, BRK_PIVOT[1], BRK_PIVOT[2] + 0.2)), breaker_pivot=g(BRK_PIVOT),
            breaker_stand=g((BRK['x'] + 0.25, -D / 2 + 0.95, 0)), breaker_box=g((BRK['x'], -D / 2 + 0.25, BRK['z'] + BRK['h'] / 2)),
            strip=g((STRIP[0], STRIP[1], T + 0.03)), toaster=g((TOASTER[0], TOASTER[1], T + 0.12)),
            tray=g(TRAY), skillet=g((SKILLET[0], SKILLET[1], T + 0.03)), board=g((0.1, 1.38, T + 0.03)),
            skillet_end=g((LEVER_PIVOT[0] - 0.05, _knob_at[1] + 0.17, T)),
            round=[g(p) for p in [(-1.37, 2.67, 0), (1.37, 2.67, 0), (1.37, -2.67, 0), (-1.37, -2.67, 0)]])))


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
    # small bright things (bare bulbs, LEDs) would tint every flat steel face that looks their way, so the
    # reflection picture is taken without them. They still glow in the game as their own meshes.
    GLOW = ('bulb', 'downlight', 'led_red', 'tube_light', 'corridor_glow')
    glowing = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    for o in glowing: o.hide_render = True
    render_env(scene, (ISL['w'] / 2 + 1.0, 0.5, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=64)
    for o in glowing: o.hide_render = False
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
        'walls': dict(mats=[M_WALL], size=(2048, 2048), normal=pk('concrete', 'nor_gl'), metres=1.6),
        'marble': dict(mats=[M_MARBLE], size=(1024, 1024), normal=pk('marble', 'nor_gl'), metres=1.5, strength=0.4),
        'brick': dict(mats=[M_BRICK], size=(2048, 2048), normal=tex_ph('red_brick_03', 'nor'), metres=1.3),
        'dark': dict(mats=[M_BLACK, M_DOOR, M_SHUTTER, M_WOOD, M_CEIL, M_CERAMIC], size=(2048, 2048)),
    }
    exported = []
    for gname, g in groups.items():
        obj = join_group('shell_' + gname, g['mats'])
        if obj is None: continue
        lit, rough, k = bake_group(obj, g['size'], work, samples=96)
        set_material(obj, baked_material('baked_' + gname, lit, rough, k, g.get('normal'), g.get('metres', 1.0), g.get('strength', 1.0)))
        exported.append(obj)
    METALS = {'steel': ((0.6, 0.62, 0.64), 0.26), 'steel_dark': ((0.2, 0.21, 0.23), 0.36), 'filter_steel': ((0.32, 0.33, 0.35), 0.38),
              'bronze_steel': ((0.12, 0.105, 0.09), 0.36), 'brass': ((0.78, 0.57, 0.24), 0.28), 'copper': ((0.82, 0.42, 0.24), 0.3)}
    metal = join_group('shell_metal', [M_STEEL, M_STEEL_DARK, M_FILTER, M_BRONZE, M_BRASS, M_COPPER])
    if metal:
        # metals stay plain: their look comes from reflections, which the game draws live
        for i, m in enumerate(list(metal.data.materials)):
            col, rgh = METALS.get(m.name, ((0.5, 0.5, 0.5), 0.3))
            metal.data.materials[i] = solid('x_' + m.name, col, rough=rgh, metallic=1.0)
        exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name in GLOW]
    export_glb(os.path.join(out, 'shell.glb'), exported)
    for o in LOOSE: o.hide_render = False
    parts = export_parts(os.path.join(out, 'parts.glb'), {
        'steel': ((0.6, 0.62, 0.64), 0.26, 1.0), 'steel_dark': ((0.2, 0.21, 0.23), 0.36, 1.0), 'wood': ((0.16, 0.085, 0.035), 0.6, 0.0),
        'black_paint': ((0.012, 0.013, 0.016), 0.32, 0.0), 'brass': ((0.78, 0.57, 0.24), 0.28, 1.0), 'copper': ((0.82, 0.42, 0.24), 0.3, 1.0)})
    write_json(out, backdrop, parts)
else:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
