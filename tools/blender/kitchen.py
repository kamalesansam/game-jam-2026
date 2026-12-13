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
from parts import cabinet_island, canopy_hood, steel_panels, work_table, espresso_urn, reach_in

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'kitchen-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 else (960, 540, 48)
SAVE = argv[argv.index('--save') + 1] if '--save' in argv else None

scene = reset()
W, D, H = 10.0, 8.0, 4.0
PI = math.pi
WARM = (1.0, 0.5, 0.18)
COOL = (0.30, 0.48, 1.0)
REF = os.path.join(SRC, 'reference', 'Hairline - Blender References', 'Materials')
pk = lambda mid, kind: os.path.join(REF, mid, '%s_%s_1k.jpg' % (mid, kind))
# The street outside is a photograph: Poly Haven's "hansaplatz" panorama (CC0), a city street at night.
# The view out of the window in Sam's reference is a dark back street in blue rain light: Poly Haven's
# "cobblestone_street_night" panorama (CC0), graded deep blue.
STREET = dict(hdri=os.path.join(SRC, 'polyhaven', 'hdris', 'cobblestone_street_night_2k.hdr'), yaw=300.0, dist=12.0, fov=110.0,
              size=(2400, 1100), exposure=-1.6, horizon=1.7, grade=(0.42, 0.62, 1.35), wet=0.25, strength=0.22)

# ---------------------------------------------------------------- materials (steps 2 to 4), from the pack where it has them
M_FLOOR = tiled('floor', tex_ph('granite_tile', 'diff'), tex_ph('granite_tile', 'nor'), arm_path=tex_ph('granite_tile', 'arm'),
                metres=1.0, tint=(0.07, 0.068, 0.066), rough_mul=0.45, metallic=0.0, coat=0.8, coat_rough=0.03, wet=dict(amount=0.75, scale=0.7))
M_WALL = tiled('wall', tex_ph('long_white_tiles', 'diff'), tex_ph('long_white_tiles', 'nor'), arm_path=tex_ph('long_white_tiles', 'arm'),
               metres=1.4, tint=(0.05, 0.052, 0.056), rough_mul=0.6, metallic=0.0, coat=0.4, coat_rough=0.12, grime=dict(amount=0.8, scale=2.0))
M_BRICK = tiled('brick', tex_ph('red_brick_03', 'diff'), tex_ph('red_brick_03', 'nor'), arm_path=tex_ph('red_brick_03', 'arm'),
                metres=1.3, tint=(0.42, 0.36, 0.34), rough_mul=0.9, metallic=0.0, grime=dict(amount=0.6, scale=2.4))
M_MARBLE = tiled('marble', pk('marble', 'diff'), pk('marble', 'nor_gl'), arm_path=pk('marble', 'arm'), metres=1.2, tint=(0.75, 0.74, 0.72),
                 rough_mul=0.35, metallic=0.0, coat=1.0, coat_rough=0.02, normal_strength=0.4)
M_STEEL = steel('steel', (0.60, 0.62, 0.64), rough=0.22, smudge=0.22)
M_STEEL_DARK = steel('steel_dark', (0.20, 0.21, 0.23), rough=0.3, smudge=0.25)
M_BRONZE = steel('bronze_steel', (0.09, 0.085, 0.08), rough=0.32, smudge=0.3)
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
WIN = dict(x=-1.5, z=2.3, w=4.0, h=2.6)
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
for nm, sz_, pos in [('skirting_n', (W, 0.03, 0.12), (0, D / 2 - 0.015, 0.06)), ('skirting_s', (W, 0.03, 0.12), (0, -D / 2 + 0.015, 0.06)),
                     ('skirting_w', (0.03, D, 0.12), (-W / 2 + 0.015, 0, 0.06)), ('skirting_e', (0.03, D, 0.12), (W / 2 - 0.015, 0, 0.06))]:
    box(nm, sz_, pos, M_BLACK, bevel=0.004)
# concrete beams under the ceiling, and a steel duct along the east side
for i, bx in enumerate((-3.0, 0.0, 3.0)):
    box(f'ceiling_beam_{i}', (0.3, D, 0.32), (bx, 0, H - 0.16), M_CEIL, bevel=0.01)
# window: tall panes in a black steel frame, a deep sill, blue louvred shutters folded back at each side
NM = 4
for i in range(NM + 1):
    box(f'mullion_{i}', (0.05, 0.12, WIN['h'] + 0.06), (x0 + WIN['w'] / NM * i, D / 2 + 0.02, WIN['z']), M_BLACK, bevel=0.006)
for j, dz in enumerate((-WIN['h'] / 2, WIN['h'] / 2)):
    box(f'transom_{j}', (WIN['w'] + 0.06, 0.12, 0.05), (WIN['x'], D / 2 + 0.02, WIN['z'] + dz), M_BLACK, bevel=0.006)
box('sill', (WIN['w'] + 0.2, 0.24, 0.05), (WIN['x'], D / 2 - 0.08, z0 - 0.03), M_STEEL_DARK, bevel=0.006)
pane = box('pane', (WIN['w'], 0.008, WIN['h']), (WIN['x'], D / 2 + 0.05, WIN['z']), M_PANE)
pane.visible_shadow = False   # glass must not block the light coming in
# alley door in the south wall: frame, steel leaf with a small wired-glass panel, push bar and kick plate
DOOR = dict(x=3.2, w=0.95, h=2.1)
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
BRK = dict(x=DOOR['x'] - 1.25, z=1.2, h=0.55)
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

# ---------------------------------------------------------------- island: dark steel cabinets under wet black marble, long axis east to west
ISL = dict(x=0.2, y=-0.3, w=4.6, d=1.5, top=0.92)    # w: along X, d: along Y
T = ISL['top']
cabinet_island('island', (ISL['x'], ISL['y']), (ISL['w'], ISL['d']), T, M_STEEL_DARK, M_BRONZE, M_STEEL, M_MARBLE, bays=7)
XW0 = ISL['x'] - ISL['w'] / 2          # west end of the island, nearest the camera
YS = ISL['y'] - ISL['d'] / 2           # south edge (the side the camera sees)

place('board', 'wooden_cutting_board', (XW0 + 0.6, YS + 0.42, T), rz=0.06, width=0.66)
# the glass of iced water on the board, with the bead that starts the chain
gx, gy, gz = XW0 + 0.66, YS + 0.47, T + 0.035
cup = cylinder('tumbler', 0.04, 0.15, (gx, gy, gz + 0.075), M_GLASS, verts=48)
bm = bmesh.new(); bm.from_mesh(cup.data)
top = max(bm.faces, key=lambda f: f.calc_center_median().z)
bmesh.ops.delete(bm, geom=[top], context='FACES'); bm.to_mesh(cup.data); bm.free()
sol = cup.modifiers.new('wall', 'SOLIDIFY'); sol.thickness = 0.003; sol.offset = -1
cup.visible_shadow = False
cylinder('water', 0.0365, 0.10, (gx, gy, gz + 0.056), M_WATER, verts=48).visible_shadow = False
for k, (dx, dy, dz, r) in enumerate([(0.008, 0.004, 0.1, 0.4), (-0.012, -0.006, 0.094, 1.1)]):
    box(f'ice_{k}', (0.024, 0.024, 0.024), (gx + dx, gy + dy, gz + dz), M_GLASS, bevel=0.005, rot=(r, r * 0.7, r * 1.3))
GLASS_BEAD = (gx + 0.041, gy - 0.004, gz + 0.105)

STRIP = (XW0 + 1.25, YS + 0.6, T)
place('power_strip', 'power_strip', STRIP, rz=PI / 2 + 0.05, depth=0.6)
TOASTER = (XW0 + 1.6, YS + 0.95, T)
# a wide four-slot steel toaster, as in the reference: rounded steel body, black base and slots, a lever on the side
TB = (0.42, 0.24, 0.23)
box('toaster_body', TB, (TOASTER[0], TOASTER[1], T + 0.018 + TB[2] / 2), M_STEEL, bevel=0.035)
box('toaster_base', (TB[0] + 0.02, TB[1] + 0.02, 0.02), (TOASTER[0], TOASTER[1], T + 0.01), M_BLACK, bevel=0.006)
for i, dx in enumerate((-0.1, 0.1)):
    for j, dy in enumerate((-0.045, 0.045)):
        box(f'toaster_slot_{i}{j}', (0.15, 0.022, 0.01), (TOASTER[0] + dx, TOASTER[1] + dy, T + 0.018 + TB[2] + 0.001), M_BLACK, bevel=0.003)
box('toaster_lever', (0.03, 0.05, 0.022), (TOASTER[0] + TB[0] / 2 + 0.012, TOASTER[1], T + 0.16), M_BLACK, bevel=0.006)
cylinder('toaster_knob', 0.016, 0.02, (TOASTER[0] - 0.12, TOASTER[1] - TB[1] / 2 - 0.008, T + 0.08), M_BLACK, rot=(PI / 2, 0, 0), verts=16)
TRAY = (TOASTER[0], TOASTER[1], T + 0.018 + TB[2] + 0.012)
tray = loose(box('tray', (0.4, 0.27, 0.022), TRAY, M_STEEL, bevel=0.006, rot=(0, 0, 0.05)))
SKILLET = (XW0 + 2.45, YS + 0.4, T)
skillet = place('skillet', 'skillet', SKILLET, rz=PI, longest=0.55)
MACHINE = (XW0 + 3.55, YS + 0.52, T)   # near the south edge, so its steam lever can be reached from the aisle
espresso_urn('espresso', MACHINE, M_COPPER, M_BRASS, M_STEEL, M_BLACK, facing=-0.4, height=0.66)
place('metal_jug', 'metal_jug', (MACHINE[0] + 0.45, MACHINE[1] + 0.1, T), rz=0.6, height=0.17)
place('spoon', 'wooden_spoon', (XW0 + 2.0, YS + 0.3, T + 0.02), rz=0.3, longest=0.28)
# the steam lever on the machine's south side: a brass arm with a dark knob, hanging toward the aisle
LEVER_PIVOT = (MACHINE[0] - 0.02, MACHINE[1] - 0.14, T + 0.3)
LEVER_LEN, LEVER_REST = 0.25, 0.42
_knob_at = (LEVER_PIVOT[0], LEVER_PIVOT[1] - math.sin(LEVER_REST) * LEVER_LEN, LEVER_PIVOT[2] - math.cos(LEVER_REST) * LEVER_LEN)
_rod = cylinder('lever_rod', 0.008, LEVER_LEN, (LEVER_PIVOT[0], (LEVER_PIVOT[1] + _knob_at[1]) / 2, (LEVER_PIVOT[2] + _knob_at[2]) / 2), M_BRASS, rot=(-LEVER_REST, 0, 0), verts=12)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.028, location=_knob_at, segments=20, ring_count=12)
_knob = bpy.context.active_object; _knob.name = 'lever_knob'; _knob.scale = (1, 1, 1.5); _knob.rotation_euler = (-LEVER_REST, 0, 0)
_knob.data.materials.append(M_BLACK); bpy.ops.object.shade_smooth()
cylinder('lever_rose', 0.045, 0.012, (LEVER_PIVOT[0], LEVER_PIVOT[1] + 0.02, LEVER_PIVOT[2]), M_COPPER, rot=(PI / 2, 0, 0), verts=24)
cylinder('lever_boss', 0.02, 0.04, (LEVER_PIVOT[0], LEVER_PIVOT[1], LEVER_PIVOT[2]), M_BRASS, rot=(PI / 2, 0, 0), verts=16)
lever = loose([_rod, _knob], 'lever', origin=LEVER_PIVOT)
STEAM = (MACHINE[0] + 0.05, MACHINE[1] - 0.05, T + 0.5)
# ---------------------------------------------------------------- the cold water pipe (the first link): it crosses the room under
# the ceiling, above the island, in the same brushed steel as the rest of the kitchen. A bead of condensation forms on its
# underside right over the power strip, and drops straight into it.
PIPE = dict(y=STRIP[1] - 0.02, z=3.42, r=0.055)   # 110 mm, above the rack and its chains (2.6 m would run through them)
cylinder('cold_pipe', PIPE['r'], W - 0.02, (0, PIPE['y'], PIPE['z']), M_STEEL_DARK, rot=(0, PI / 2, 0), verts=32)
for i in range(8):   # stainless bands every 1.2 m, each with two screws
    px = -4.2 + 1.2 * i
    cylinder(f'cold_pipe_band_{i}', PIPE['r'] + 0.004, 0.035, (px, PIPE['y'], PIPE['z']), M_STEEL, rot=(0, PI / 2, 0), verts=32)
    for sz in (-1, 1):
        cylinder(f'cold_pipe_screw_{i}_{sz}', 0.006, 0.01, (px, PIPE['y'] - PIPE['r'] - 0.006, PIPE['z'] + sz * 0.02), M_STEEL, rot=(PI / 2, 0, 0), verts=10)
for i, px in enumerate((-3.6, -1.5, 0.9, 3.7)):   # hangers: a clamp round the pipe on a rod up to the ceiling
    bpy.ops.mesh.primitive_torus_add(major_radius=PIPE['r'] + 0.006, minor_radius=0.006, location=(px, PIPE['y'], PIPE['z']), rotation=(0, PI / 2, 0), major_segments=24, minor_segments=8)
    _c = bpy.context.active_object; _c.name = f'cold_pipe_clamp_{i}'; _c.data.materials.append(M_STEEL_DARK); bpy.ops.object.shade_smooth()
    if 'UVMap' not in _c.data.uv_layers: _c.data.uv_layers.new(name='UVMap')
    SHELL.append(_c)
    cylinder(f'cold_pipe_rod_{i}', 0.006, H - PIPE['z'] - PIPE['r'], (px, PIPE['y'], (H + PIPE['z'] + PIPE['r']) / 2), M_STEEL_DARK, verts=8)
_vx = STRIP[0] - 1.1   # a gate valve, so it reads as a water line
cylinder('cold_pipe_valve', 0.05, 0.12, (_vx, PIPE['y'], PIPE['z']), M_STEEL_DARK, rot=(0, PI / 2, 0), verts=24)
cylinder('cold_pipe_stem', 0.008, 0.09, (_vx, PIPE['y'], PIPE['z'] - 0.09), M_STEEL, verts=10)
bpy.ops.mesh.primitive_torus_add(major_radius=0.05, minor_radius=0.008, location=(_vx, PIPE['y'], PIPE['z'] - 0.14), major_segments=24, minor_segments=8)
_w = bpy.context.active_object; _w.name = 'cold_pipe_wheel'; _w.data.materials.append(M_COPPER); bpy.ops.object.shade_smooth()
if 'UVMap' not in _w.data.uv_layers: _w.data.uv_layers.new(name='UVMap')
SHELL.append(_w)
BEAD = (STRIP[0], PIPE['y'], PIPE['z'] - PIPE['r'] - 0.006)   # hangs from the pipe's underside, right over the strip
for i, (bx, br) in enumerate([(-3.1, 0.004), (-2.2, 0.005), (-1.6, 0.0035), (-0.3, 0.0045), (0.6, 0.004), (1.7, 0.005), (2.6, 0.0035), (3.9, 0.0045)]):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=br, location=(bx, PIPE['y'] + 0.01, PIPE['z'] - PIPE['r'] - br * 0.6))   # condensation on its underside
    _b = bpy.context.active_object; _b.name = f'pipe_bead_{i}'; _b.data.materials.append(M_WATER); bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.006, location=BEAD)
bpy.context.active_object.name = 'bead'; bpy.context.active_object.data.materials.append(M_WATER); bpy.ops.object.shade_smooth()
box('strip_switch', (0.014, 0.022, 0.008), (STRIP[0] - 0.02, STRIP[1] - 0.22, T + 0.047), M_LED_RED, bevel=0.002)

# ---------------------------------------------------------------- the copper pot rack, on chains from a timber post, over the island
# The whole rack hangs from one wooden peg under the post: four chains run from its corners to a ring on the peg.
RACK = dict(x=ISL['x'] - 0.15, y=ISL['y'] + 0.05, z=2.55)
PEG = (RACK['x'], RACK['y'], 3.3)
RING = (RACK['x'], RACK['y'], 3.25)
box('post', (0.24, 0.24, H - 3.37), (RACK['x'], RACK['y'], (H + 3.37) / 2), M_WOOD, bevel=0.01)
for sy_ in (-1, 1):
    box(f'peg_strap_{sy_}', (0.05, 0.012, 0.12), (PEG[0], PEG[1] + sy_ * 0.085, 3.33), M_STEEL_DARK, bevel=0.002)
peg = loose(cylinder('peg', 0.02, 0.28, PEG, M_WOOD, rot=(PI / 2, 0, 0), verts=14))
rack = place('pot_rack', 'pot_rack', (RACK['x'], RACK['y'], RACK['z'] + 0.42), rz=0, width=2.1, hang=True)
look(rack, tint=COPPER, metal=1.0, rough=0.3)
bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.007, location=RING, rotation=(PI / 2, 0, 0), major_segments=24, minor_segments=8)
_ring = bpy.context.active_object; _ring.name = 'rack_ring'; _ring.data.materials.append(M_STEEL_DARK); bpy.ops.object.shade_smooth()
_cables = [_ring]
for dx in (-0.85, 0.85):
    for dy in (-0.25, 0.25):
        a0 = Vector((RING[0], RING[1], RING[2] - 0.045)); b0 = Vector((RACK['x'] + dx, RACK['y'] + dy, RACK['z'] + 0.4))
        d = b0 - a0
        c = cylinder('cable', 0.006, d.length, tuple((a0 + b0) / 2), M_STEEL_DARK, verts=8)
        c.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        _cables.append(c)
bridle = loose(_cables, 'bridle', origin=RING)
# copper pans along both long sides of the rack, at different drops, as in the reference
for name, (dx, dy, rz, w, drop) in {'pan_a': (-0.75, -0.26, 1.6, 0.5, 0.0), 'pan_b': (-0.15, -0.26, 1.5, 0.46, 0.04), 'pan_c': (0.45, -0.26, 1.7, 0.42, -0.02),
                                    'pan_d': (0.8, -0.26, 1.55, 0.5, 0.05), 'pan_e': (-0.5, 0.26, 1.6, 0.36, 0.12), 'pan_f': (0.1, 0.26, 1.5, 0.4, 0.1),
                                    'pan_g': (0.65, 0.26, 1.65, 0.38, 0.14)}.items():
    p = place(name, 'brass_pan_01', (RACK['x'] + dx, RACK['y'] + dy, RACK['z'] - 0.38 + drop), depth=w)
    p.rotation_euler = (PI / 2, 0, rz)
    look(p, tint=(1.0, 0.6, 0.4))
pendant = place('pendant', 'hanging_industrial_lamp', (RACK['x'], RACK['y'], RACK['z'] + 0.5), height=0.7, hang=True)
for o in pendant.children_recursive:
    o.visible_shadow = False   # the lamp's own glass and cage must not swallow its light
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.04, location=(RACK['x'], RACK['y'], RACK['z'] - 0.12))
bulb = bpy.context.active_object; bulb.name = 'bulb'; bulb.data.materials.append(M_BULB); bulb.visible_shadow = False
MAT = (RACK['x'] + 0.3, ISL['y'] + ISL['d'] / 2 + 0.42, 0)   # where Grace stands to wipe the counter: north side, under the rack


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


# ---------------------------------------------------------------- north wall: the rain window with a steel counter under it, then a sink run
XE, XW = W / 2, -W / 2
work_table('window_table', (WIN['x'], D / 2 - 0.4), WIN['w'] + 0.3, 0.7, M_STEEL, top=0.9, axis='x', wall_side=1)
TT = 0.9
place('plant', 'potted_plant_02', (WIN['x'] - 1.75, D / 2 - 0.38, TT), rz=0.5, height=0.62)
place('wine', 'wine_bottles_01', (WIN['x'] - 0.6, D / 2 - 0.32, TT), rz=0.1, width=0.5)
plates('plates_n', WIN['x'] - 2.0, D / 2 - 0.55, TT, n=14, r=0.13)
place('stock_pot_n', 'brass_pot_01', (WIN['x'] - 1.3, D / 2 - 0.4, TT), rz=1.2, height=0.3)
place('kettle', 'vintage_electric_kettle', (WIN['x'] + 0.9, D / 2 - 0.36, TT), rz=2.4, height=0.24)
place('tea_set', 'tea_set_01', (WIN['x'] + 1.5, D / 2 - 0.5, TT), rz=0.2, width=0.5)
work_table('sink_table', (4.15, D / 2 - 0.4), 1.5, 0.7, M_STEEL, top=0.9, axis='x', wall_side=1)
place('wall_sink', 'metal_sink', (3.8, D / 2 - 0.2, 0.62), width=0.5)
place('pots_n', 'copper_pots', (4.5, D / 2 - 0.4, 0.92), rz=0.1, width=0.5)
# west wall: tall steel shelving with pots and plates, a dish counter (behind the camera)
place('shelves', 'steel_frame_shelves_03', (XW + 0.4, 2.6, 0), rz=PI / 2, width=1.8)
place('pot_a', 'brass_pot_01', (XW + 0.4, 2.9, 1.25), rz=0.4, height=0.3)
place('copper_set', 'copper_pots', (XW + 0.4, 2.3, 0.68), rz=PI / 2, width=0.8)
work_table('dish_table', (XW + 0.42, -1.2), 3.6, 0.72, M_STEEL, top=0.9, axis='y', wall_side=-1)
wall_shelf('dish_shelf_a', XW, -2.9, 0.5, 1.5)
for i, yy in enumerate((-2.6, -2.1, -1.4, -0.6, 0.1)):
    plates(f'plates_a{i}', XW + 0.16, yy, 1.515, n=6 + (i * 5) % 7)
place('crate', 'plastic_crate_01', (XW + 0.45, -3.5, 0), rz=0.3, width=0.34)

# ---------------------------------------------------------------- east wall: tall steel cabinets, then the cooking line under a long hood
# tall steel reach-in cabinets at the back centre of the picture: built facing -X at the origin, then turned to face south
_n0 = len(SHELL)
reach_in('reach_in', 0.0, -1.2, 1.2, M_STEEL, M_STEEL, M_STEEL_DARK, depth=0.8, height=2.2, doors=3)
for o in SHELL[_n0:]:
    o.location = (-o.location.y + 2.05, o.location.x + D / 2, o.location.z); o.rotation_euler.z += PI / 2
lib.COLLIDERS[:] = [c for c in lib.COLLIDERS if c['name'] != 'reach_in']
collider('reach_in', (2.05, D / 2 - 0.4), (2.4, 0.8), 2.2)
steel_panels('splash', XE, -3.2, 1.3, 0.0, 2.15, M_STEEL_DARK)
place('range', 'range', (XE - 0.53, 0.65, 0), rz=-PI / 2, width=0.93)
place('flat_grill', 'flat_grill', (XE - 0.5, -0.35, 0), rz=-PI / 2, width=1.0)
place('range_b', 'range', (XE - 0.53, -1.35, 0), rz=-PI / 2, width=0.93)
work_table('line_table', (XE - 0.42, -2.55), 1.3, 0.72, M_STEEL, top=0.9, axis='y', wall_side=1)
place('enamel_pot', 'pot_enamel_01', (XE - 0.6, -1.2, 0.93), rz=0.3, width=0.3)
place('stock_pot', 'brass_pot_01', (XE - 0.6, 0.85, 0.93), rz=1.2, height=0.3)
place('stock_pot_b', 'brass_pot_02', (XE - 0.55, 0.45, 0.93), rz=0.4, width=0.34)
hood_lights = canopy_hood('hood', XE, -3.0, 1.25, 2.15, M_STEEL, M_BLACK, M_FILTER, M_SPOT, depth=1.15, height=0.75, lights=3)
box('hood_duct_top', (0.5, 0.6, H - 3.6), (XE - 0.32, -0.9, (H + 3.6) / 2), M_STEEL, bevel=0.004)
wall_shelf('line_shelf', XE, -3.0, -1.8, 1.55, side=-1)
wall_shelf('line_shelf_b', XE, -3.0, -1.8, 1.95, side=-1)
place('pots_e', 'copper_pots', (XE - 0.18, -2.4, 1.57), rz=-PI / 2, width=0.8)
place('trash', 'metal_trash_can', (XE - 0.35, -3.45, 0), height=0.7)
place('extinguisher', 'korean_fire_extinguisher_01', (XE - 0.3, 3.85, 0), rz=-0.6, height=0.62)

# ---------------------------------------------------------------- south wall: door, a rack of stock, crates
place('pot_shelves', 'worn_metal_rack', (-3.6, -D / 2 + 0.42, 0), height=1.95)
place('carton', 'cardboard_box_01', (-2.6, -D / 2 + 0.4, 0), rz=-0.2, width=0.42)
place('stool', 'metal_stool_01', (-1.2, -D / 2 + 0.6, 0), rz=0.4, height=0.78)

# ---------------------------------------------------------------- lighting (step 5): one warm lamp in the copper rack is the key; the
# room around it falls to black. Cool rain light comes in from the window; the hood has a dim warm glow over the range.
light('key', 'SPOT', (RACK['x'], RACK['y'], RACK['z'] - 0.16), 2600, WARM, target=(RACK['x'] + 0.1, RACK['y'] - 0.2, 0),
      spot_size=math.radians(100), spot_blend=0.85, shadow_soft_size=0.04)
light('rack_glow', 'POINT', (RACK['x'], RACK['y'], RACK['z'] + 0.05), 140, WARM, shadow_soft_size=0.06)
wf = light('window_fill', 'AREA', (WIN['x'], D / 2 + 0.7, WIN['z'] + 0.2), 220, COOL, target=(WIN['x'] + 0.8, 0.5, 0.7), shape='RECTANGLE', size=4.4, size_y=2.4)
wf.visible_camera = False; wf.visible_glossy = False; wf.visible_transmission = False
light('moon', 'SPOT', (WIN['x'] - 1.0, D / 2 + 3.2, 4.8), 5200, (0.3, 0.46, 1.0), target=(WIN['x'] + 1.2, 0.2, 0.9),
      spot_size=math.radians(42), spot_blend=0.4, shadow_soft_size=0.15)
light('street_lamp', 'POINT', (WIN['x'] - 1.2, D / 2 + 3.0, 3.0), 160, WARM, shadow_soft_size=0.1)
for j, (hx, hy, hz) in enumerate(hood_lights):
    light(f'hood_light_{j}', 'SPOT', (hx, hy, hz - 0.02), 70, (1.0, 0.74, 0.5), target=(hx + 0.25, hy, 0), spot_size=math.radians(100), spot_blend=0.85, shadow_soft_size=0.04)
light('door_light', 'POINT', (DOOR['x'], -D / 2 + 0.35, 2.3), 8, WARM, shadow_soft_size=0.06)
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
    street = wt.nodes.new('ShaderNodeBackground'); street.inputs['Strength'].default_value = STREET['strength']
    tint = wt.nodes.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.inputs['Factor'].default_value = 1.0
    tint.inputs['B'].default_value = (*STREET['grade'], 1)
    lp = wt.nodes.new('ShaderNodeLightPath')
    m1 = wt.nodes.new('ShaderNodeMath'); m1.operation = 'MAXIMUM'
    m2 = wt.nodes.new('ShaderNodeMath'); m2.operation = 'MAXIMUM'
    mixw = wt.nodes.new('ShaderNodeMixShader')
    wt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); wt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    wt.links.new(env.outputs['Color'], tint.inputs['A']); wt.links.new(tint.outputs['Result'], street.inputs['Color'])
    wt.links.new(lp.outputs['Is Camera Ray'], m1.inputs[0]); wt.links.new(lp.outputs['Is Glossy Ray'], m1.inputs[1])
    wt.links.new(m1.outputs['Value'], m2.inputs[0]); wt.links.new(lp.outputs['Is Transmission Ray'], m2.inputs[1])
    wt.links.new(m2.outputs['Value'], mixw.inputs['Fac'])
    wt.links.new(bg.outputs['Background'], mixw.inputs[1]); wt.links.new(street.outputs['Background'], mixw.inputs[2])
    wt.links.new(mixw.outputs['Shader'], wout.inputs['Surface'])
else:
    print('MISSING STREET PANORAMA', STREET['hdri'], '(python3 tools/fetch_polyhaven.py hdris 4k hansaplatz)')


# ---------------------------------------------------------------- fog (step 6)
fog('fog', (-W / 2 + 0.01, -D / 2 + 0.01, 0.01), (W / 2 - 0.01, D / 2 - 0.01, H - 0.01), density=0.006, anisotropy=0.75)

# ---------------------------------------------------------------- rain (step 7): streaks outside the window
import random
random.seed(7)
rain_mat = glass_mat('rain', ior=1.33)
bpy.ops.mesh.primitive_cylinder_add(radius=0.0035, depth=0.42, vertices=6, location=(0, 0, -50))
drop = bpy.context.active_object; drop.name = 'raindrop'; drop.data.materials.append(rain_mat)
rain = bpy.data.collections.new('rain'); scene.collection.children.link(rain)
for i in range(900):
    o = bpy.data.objects.new(f'r{i}', drop.data)
    o.location = (random.uniform(WIN['x'] - 3, WIN['x'] + 3), random.uniform(D / 2 + 0.3, D / 2 + 4.6), random.uniform(-0.3, 5.2))
    o.rotation_euler = (random.uniform(-0.04, 0.04), random.uniform(0.02, 0.1), 0)
    o.visible_shadow = False
    rain.objects.link(o)

# ---------------------------------------------------------------- cameras and render (step 8 happens in the game)
CAMS = {
    'hero': camera('cam_hero', (XW0 + 0.1, YS - 0.95, 1.5), (2.2, 4.0, 0.95), 50, fstop=4.0, focus=(gx, gy, gz + 0.08)),
    'glass': camera('cam_glass', (gx - 0.6, gy - 0.7, 1.3), (gx, gy, T + 0.05), 40),
    'wide': camera('cam_wide', (-4.4, -3.5, 2.6), (1.0, 1.0, 1.0), 64),
    'line': camera('cam_line', (0.5, -2.6, 1.6), (XE, 0.0, 1.3), 54),
    'window': camera('cam_window', (WIN['x'] + 0.5, -1.5, 1.6), (WIN['x'], D / 2, 2.0), 60),
    'door': camera('cam_door', (0.0, 1.5, 1.6), (DOOR['x'], -D / 2, 1.3), 52),
    'top': camera('cam_top', (0.02, -0.02, 3.95), (0.0, 0.0, 0.0), 100),
    'chain': camera('cam_chain', (ISL['x'], YS - 1.6, 1.9), (ISL['x'] + 0.3, ISL['y'], 1.0), 62),
    'lever': camera('cam_lever', (LEVER_PIVOT[0] - 0.6, LEVER_PIVOT[1] - 0.9, T + 0.55), (LEVER_PIVOT[0], LEVER_PIVOT[1], T + 0.2), 40),
    'breaker': camera('cam_breaker', (BRK['x'] + 0.9, -D / 2 + 1.6, 1.6), (BRK['x'] + 0.15, -D / 2, 1.5), 45),
    'peg': camera('cam_peg', (RACK['x'] - 1.6, RACK['y'] - 1.6, 2.0), (RACK['x'], RACK['y'], 3.0), 50),
    'pipe': camera('cam_pipe', (XW0 + 0.1, YS - 1.4, 1.55), (1.6, 4.0, 3.0), 60),
    'cutaway': camera('cam_cutaway', (-4.6, -3.7, 3.7), (0.8, 0.8, 0.8), 74),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.75, look='AgX - Punchy')
if SAVE:
    bpy.ops.wm.save_as_mainfile(filepath=SAVE)


def write_json(out, backdrop, parts=None):
    g = to_game
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H, D], window=dict(center=g((WIN['x'], D / 2, WIN['z'])), width=WIN['w'], height=WIN['h']), backdrop=backdrop,
        island=dict(x=ISL['x'], z=-ISL['y'], w=ISL['w'], d=ISL['d'], top=ISL['top']), rack=dict(pos=g((RACK['x'], RACK['y'], RACK['z']))),
        glass=g((gx, gy, gz)), bead=g(BEAD), drip=dict(start=g(BEAD), pipe=dict(y=PIPE['z'], z=-PIPE['y'], r=PIPE['r'])),
        door=dict(pos=g((DOOR['x'], -D / 2, 0)), width=DOOR['w']),
        parts=parts if parts is not None else [o.name for o in LOOSE],
        # live lamps for people and props; every other lamp is only in the baked light
        live=['key', 'rack_glow', 'window_fill', 'hood_light_0', 'hood_light_2'],
        bakeGain=dict(floor=1.3, walls=1.4, marble=0.55, dark=1.4), steelEnv=1.3,
        shellLook={'x_bronze_steel': dict(color=[0.05, 0.047, 0.044], env=0.35), 'baked_marble': dict(env=0.15)},
        # how the room sits on screen: exposure, fog, reflections and the grade (src/rooms/kitchen.js, src/main.js, src/engine/post.js)
        look=dict(exposure=1.25, env=0.9, fog=dict(color=[0.03, 0.024, 0.02], density=0.035), floorMirror=1.5, floorDry=0.45, topMirror=0.5, beadTile=0.32,
                  post=dict(black=0.0, vignette=0.45, saturation=1.05, cool=0.6)),
        fall=[0.32, 0, 0],   # the rack tips north, towards the mat (radians about game x, y, z at the freeze)
        lever_swing=['x', 0.85], breaker_swing=['x', -1.9],
        spots=dict(   # named places the mission script uses
            start_a=g((DOOR['x'] - 0.5, -D / 2 + 1.1, 0)), start_b=g((DOOR['x'] + 0.5, -D / 2 + 1.5, 0)),
            mat=g(MAT), peg=g(PEG), ring=g(RING),
            lever=g(_knob_at), lever_pivot=g(LEVER_PIVOT), lever_stand=g((LEVER_PIVOT[0], YS - 0.42, 0)), steam=g(STEAM),
            breaker=g((BRK_PIVOT[0] + 0.045, BRK_PIVOT[1], BRK_PIVOT[2] + 0.2)), breaker_pivot=g(BRK_PIVOT),
            breaker_stand=g((BRK['x'] + 0.25, -D / 2 + 0.95, 0)), breaker_box=g((BRK['x'], -D / 2 + 0.25, BRK['z'] + BRK['h'] / 2)),
            strip=g((STRIP[0], STRIP[1], T + 0.03)), toaster=g((TOASTER[0], TOASTER[1], T + 0.12)),
            tray=g(TRAY), skillet=g((SKILLET[0], SKILLET[1], T + 0.03)), board=g((XW0 + 0.6, YS + 0.42, T + 0.03)),
            skillet_end=g((LEVER_PIVOT[0] - 0.24, YS + 0.36, T)),
            # Grace's round, the four corners of the lane round the island. It starts and ends on the mat's side (north), so
            # every leg runs along a side of the island and none cuts across it
            round=[g(p) for p in [(XW0 - 0.6, YS + ISL['d'] + 0.6, 0), (XW0 - 0.6, YS - 0.6, 0), (XW0 + ISL['w'] + 0.6, YS - 0.6, 0), (XW0 + ISL['w'] + 0.6, YS + ISL['d'] + 0.6, 0)]])))


BD_W = 2 * STREET['dist'] * math.tan(math.radians(STREET['fov']) / 2)
BACKDROP = dict(center=to_game((WIN['x'], D / 2 + 0.12 + STREET['dist'], STREET['horizon'])), width=round(BD_W, 3),
                height=round(BD_W * STREET['size'][1] / STREET['size'][0], 3))


def cut_backdrop(out):
    """The game's picture of the street, cut from the same panorama by tools/backdrop.py (plain Python with OpenCV)."""
    cmd = ['python3', os.path.join(ROOT, 'tools', 'backdrop.py'), STREET['hdri'], os.path.join(out, 'backdrop.jpg'), '--yaw', str(STREET['yaw']),
           '--fov', str(STREET['fov']), '--size', '%dx%d' % STREET['size'], '--exposure', str(STREET['exposure']), '--grade', ','.join(str(v) for v in STREET['grade']), '--wet', str(STREET['wet'])]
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
    render_env(scene, (ISL['x'], YS - 1.0, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=64)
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
        'floor': dict(mats=[M_FLOOR], size=(2048, 2048), normal=tex_ph('granite_tile', 'nor'), metres=1.0),
        'walls': dict(mats=[M_WALL], size=(2048, 2048), normal=tex_ph('long_white_tiles', 'nor'), metres=1.4),
        'marble': dict(mats=[M_MARBLE], size=(2048, 1024), normal=pk('marble', 'nor_gl'), metres=1.2, strength=0.4),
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
    if '--no-pipe' in argv:   # for a before and after
        for o in bpy.data.objects:
            if o.name.startswith(('cold_pipe', 'pipe_bead')): o.hide_render = True
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))
