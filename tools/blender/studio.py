"""Build Claire's top-floor studio (mission 4) in Blender and render it. Same eight steps as the kitchen: model, base
colour, texture, shading, lighting, fog, rain, post. A glass barrel vault over a dark marble floor, a chain hoist hung
from the ridge, the city through floor-to-ceiling glass, a red 11:11 on the wall.
The chain runs from the bar on the west wall (coaster, boiling tap, ice bucket) to the blinds on the east glass,
so the two cuts (the boiling tap and the blind cord) sit at opposite ends of the room.
Usage:
   Blender --background --factory-startup --python tools/blender/studio.py -- <out.jpg> [width height samples] [--cam a,b] [--export]
"""
import bpy, bmesh, math, os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa
import lib
from parts import cabinet_island

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(ROOT, 'docs', 'specs', 'screenshots', 'studio-blender.jpg')
RW, RH, SPP = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 else (960, 540, 48)

# this room's Sketchfab models (CC BY 4.0, credited in CREDITS.md), registered here so the shared table stays untouched
lib.SKETCHFAB.update({
    'boiling_tap': 'boiling_water_tap.glb', 'roller_blind': 'blind_curtain.glb', 'ice_bucket': 'ice_bucket.glb',
    'chain_hoist': 'chain_hoist_1.glb', 'arc_lamp': 'arc_floor_lamp.glb', 'sprinkler': 'fire_alarm_system_sprinkler.glb',
    'leather_sofa': 'black_leather_sofa.glb', 'cork_coaster': 'cork_coaster.glb',
    'osaka': 'osaka_downtown.glb', 'skyline': 'low_poly_night_city_building_skyline.glb',
})

scene = reset()
W, D, H = 11.0, 8.5, 3.8          # floor plan and the height where the vault springs
RISE = 2.1                         # the vault's crown above the springing line
PI = math.pi
WARM = (1.0, 0.5, 0.2)
COOL = (0.32, 0.48, 1.0)
AC = os.path.join(SRC, 'ambientcg')

# ---------------------------------------------------------------- materials
M_FLOOR = tiled('floor', os.path.join(AC, 'Marble023', 'Marble023_1K-JPG_Color.jpg'), os.path.join(AC, 'Marble023', 'Marble023_1K-JPG_NormalGL.jpg'),
                rough_path=os.path.join(AC, 'Marble023', 'Marble023_1K-JPG_Roughness.jpg'), metres=1.2, tint=(0.05, 0.05, 0.055),
                rough_mul=0.25, coat=1.0, coat_rough=0.03, normal_strength=0.2, wet=dict(amount=0.25, scale=0.6))
M_WALL = tiled('wall', tex_ph('concrete_floor_02', 'diff'), tex_ph('concrete_floor_02', 'nor'), arm_path=tex_ph('concrete_floor_02', 'arm'),
               metres=2.5, tint=(0.11, 0.11, 0.12), rough_mul=0.8, grime=dict(amount=0.4, scale=1.5))
M_PANEL = tiled('panel', tex_ph('dark_wood', 'diff'), tex_ph('dark_wood', 'nor'), arm_path=tex_ph('dark_wood', 'arm'),
                metres=1.6, tint=(0.35, 0.3, 0.28), rough_mul=0.6, coat=0.3, coat_rough=0.08)
M_STONE = tiled('stone', tex_ph('marble_01', 'diff'), tex_ph('marble_01', 'nor'), arm_path=tex_ph('marble_01', 'arm'),
                metres=1.4, tint=(0.07, 0.07, 0.075), rough_mul=0.4, coat=1.0, coat_rough=0.04, normal_strength=0.3)
M_FRAME = steel('frame', (0.05, 0.052, 0.056), rough=0.35, smudge=0.15, brushed=False)
M_STEEL = steel('steel', (0.6, 0.62, 0.64), rough=0.2, smudge=0.2)
M_BLACK = solid('black_paint', (0.012, 0.013, 0.016), rough=0.35, coat=0.4)
M_CEIL = solid('ceiling', (0.02, 0.021, 0.024), rough=0.9)
M_LED_RED = emitter('led_red', (1.0, 0.03, 0.02), 30.0)
M_CLOCK = emitter('clock_digits', (1.0, 0.04, 0.02), 40.0)
M_STRIP = emitter('shelf_strip', (1.0, 0.62, 0.3), 12.0)
M_LITWIN = emitter('lit_window', (1.0, 0.7, 0.4), 4.0)
M_LITWIN_C = emitter('lit_window_cool', (0.75, 0.85, 1.0), 3.0)
M_MOON = emitter('moon', (0.85, 0.9, 1.0), 25.0)


def glass_mat(name, rough=0.0, ior=1.5, color=(1, 1, 1), drops=False, scale=55.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough
    b.inputs['IOR'].default_value = ior
    if drops:   # rain: beads and runs on the pane
        tc = nt.nodes.new('ShaderNodeTexCoord')
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = scale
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
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.002
        nt.links.new(add.outputs['Value'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


M_PANE = glass_mat('window_pane', drops=True, scale=90.0)
M_ROOF = glass_mat('roof_glass', drops=True, scale=40.0)
GLASS = []


def pane(name, size, pos, rot):
    o = plane(name, size, pos, rot=rot, mat=M_PANE)
    o.visible_shadow = False
    GLASS.append(o)
    return o


def bar(name, a, b, t, mat=M_FRAME):
    """A square steel section from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    o = box(name, (t, t, d.length), (a + b) / 2, mat, bevel=0.003)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    return o


from mathutils import Vector

# ---------------------------------------------------------------- the room shell
plane('floor', (W, D), (0, 0, 0), mat=M_FLOOR)
# west wall: dark stone behind the bar; south wall: board-marked concrete with the lift door
plane('wall_w', (D, H), (-W / 2, 0, H / 2), rot=(PI / 2, 0, PI / 2), mat=M_STONE)
DOOR = dict(x=3.4, w=1.1, h=2.3)
plane('wall_s_l', (W / 2 + DOOR['x'] - DOOR['w'] / 2, H), ((-W / 2 + DOOR['x'] - DOOR['w'] / 2) / 2, -D / 2, H / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
plane('wall_s_r', (W / 2 - DOOR['x'] - DOOR['w'] / 2, H), ((W / 2 + DOOR['x'] + DOOR['w'] / 2) / 2, -D / 2, H / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
plane('wall_s_t', (DOOR['w'], H - DOOR['h']), (DOOR['x'], -D / 2, (H + DOOR['h']) / 2), rot=(PI / 2, 0, PI), mat=M_WALL)
# east wall: solid for its south 2.6 m (the clock and the lamp), glass beyond
EG = -D / 2 + 2.6
plane('wall_e', (EG + D / 2, H), (W / 2, (EG - D / 2) / 2, H / 2), rot=(PI / 2, 0, -PI / 2), mat=M_WALL)
# the gable ends of the vault over the solid walls are dark steel-framed panels
for name, x in (('beam_w', -W / 2), ('beam_e', W / 2)):
    box(name, (0.24, D, 0.3), (x, 0, H + 0.15), M_FRAME, bevel=0.004)
box('beam_s', (W, 0.3, 0.3), (0, -D / 2, H + 0.15), M_FRAME, bevel=0.004)
box('beam_n', (W, 0.3, 0.3), (0, D / 2, H + 0.15), M_FRAME, bevel=0.004)
box('skirting_w', (0.03, D, 0.1), (-W / 2 + 0.015, 0, 0.05), M_BLACK, bevel=0.003)
box('skirting_s', (W, 0.03, 0.1), (0, -D / 2 + 0.015, 0.05), M_BLACK, bevel=0.003)

# north wall: floor-to-ceiling glass in a steel grid
NM = 10
for i in range(NM + 1):
    x = -W / 2 + W / NM * i
    box(f'mullion_n{i}', (0.07, 0.16, H), (x, D / 2, H / 2), M_FRAME, bevel=0.004)
for j, z in enumerate((0.04, 2.9)):
    box(f'transom_n{j}', (W, 0.16, 0.07), (0, D / 2, z), M_FRAME, bevel=0.004)
pane('pane_n', (W, H), (0, D / 2 + 0.03, H / 2), rot=(PI / 2, 0, 0))
# east glass, with a glass door out to the terrace
EM = 5
for i in range(EM + 1):
    y = EG + (D / 2 - EG) / EM * i
    box(f'mullion_e{i}', (0.16, 0.07, H), (W / 2, y, H / 2), M_FRAME, bevel=0.004)
box('transom_e', (0.16, D / 2 - EG, 0.07), (W / 2, (EG + D / 2) / 2, 2.9), M_FRAME, bevel=0.004)
pane('pane_e', (D / 2 - EG, H), (W / 2 + 0.03, (EG + D / 2) / 2, H / 2), rot=(PI / 2, 0, -PI / 2))

# the glass barrel vault: ribs across the room, purlins along it, wet glass between
RIBS = 7
SEG = 24


def vault_pt(t, y):
    """t from 0 (west springing) to 1 (east springing)."""
    a = PI * t
    return (-W / 2 * math.cos(a), y, H + RISE * math.sin(a))


for i in range(RIBS):
    y = -D / 2 + D / (RIBS - 1) * i
    for k in range(SEG):
        bar(f'rib{i}_{k}', vault_pt(k / SEG, y), vault_pt((k + 1) / SEG, y), 0.09)
for k in (4, 8, 12, 16, 20):
    bar(f'purlin{k}', vault_pt(k / SEG, -D / 2), vault_pt(k / SEG, D / 2), 0.06)
bm = bmesh.new()
for k in range(SEG + 1):
    for y in (-D / 2, D / 2):
        bm.verts.new(vault_pt(k / SEG, y))
bm.verts.ensure_lookup_table()
for k in range(SEG):
    v = bm.verts
    bm.faces.new((v[2 * k], v[2 * k + 2], v[2 * k + 3], v[2 * k + 1]))
me = bpy.data.meshes.new('roof'); bm.to_mesh(me); bm.free()
roof = link(bpy.data.objects.new('roof_glass', me)); roof.data.materials.append(M_ROOF); roof.visible_shadow = False
SHELL.append(roof); GLASS.append(roof)
# the vault's end walls (gables) are glass too
for side, y in (('s', -D / 2), ('n', D / 2)):
    bm = bmesh.new()
    c = bm.verts.new((0, y, H))
    ring = [bm.verts.new(vault_pt(k / SEG, y)) for k in range(SEG + 1)]
    for k in range(SEG):
        bm.faces.new((c, ring[k], ring[k + 1]))
    me = bpy.data.meshes.new('gable_' + side); bm.to_mesh(me); bm.free()
    g = link(bpy.data.objects.new('gable_' + side, me)); g.data.materials.append(M_PANE if side == 'n' else M_ROOF); g.visible_shadow = False
    SHELL.append(g); GLASS.append(g)
# two steel tie rods hold the vault's feet together; the sprinkler line runs along them
for j, y in enumerate((-1.4, 1.4)):
    cylinder(f'tie{j}', 0.022, W, (0, y, H + 0.05), M_FRAME, rot=(0, PI / 2, 0), verts=12)

# lift door in the south wall: steel leaves in a dark frame, with a red LED strip down its edge (the reference's red line)
box('lift_frame', (DOOR['w'] + 0.16, 0.12, DOOR['h'] + 0.08), (DOOR['x'], -D / 2 + 0.04, (DOOR['h'] + 0.08) / 2), M_FRAME, bevel=0.004)
for k, dx in enumerate((-DOOR['w'] / 4, DOOR['w'] / 4)):
    box(f'lift_leaf{k}', (DOOR['w'] / 2 - 0.006, 0.03, DOOR['h']), (DOOR['x'] + dx, -D / 2 + 0.11, DOOR['h'] / 2), M_STEEL, bevel=0.002)
box('led_line', (0.012, 0.012, H - 0.2), (W / 2 - 0.02, -D / 2 + 0.25, H / 2), M_LED_RED)

# ---------------------------------------------------------------- the city outside
random.seed(11)
plane('terrace', (2.4, D), (W / 2 + 1.2, 0, -0.02), mat=M_FLOOR)
plane('terrace_n', (W + 2.4, 2.0), (1.2, D / 2 + 1.0, -0.02), mat=M_FLOOR)
# a real city at night (a photogrammetry scan of Osaka), set far below: this is the top floor
CITY = os.environ.get('CITY', 'skyline')
if CITY == 'skyline':   # a ring of night towers with lit windows, all round the building
    place('city', 'skyline', (0, 0, -170), rz=0.3, width=620, live=False)
else:
    place('city_n', 'osaka', (60, 330, -175), rz=0.0, width=700, live=False)
    place('city_e', 'osaka', (400, -40, -175), rz=PI / 2 + 0.4, width=700, live=False)
# the scan's textures are photographs taken at night, so they are shown as they are: as light, not lit again
for mat in {s.material for o in bpy.data.objects if o.name.startswith('meshNode') or 'Night_Buildings' in o.name
            for s in getattr(o, 'material_slots', []) if s.material}:
    nt = mat.node_tree
    tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
    if tex is None: continue
    for n in [n for n in nt.nodes if n not in (tex,)]: nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 2.4
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(tex.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
bpy.ops.mesh.primitive_uv_sphere_add(radius=14.0, location=(-120, 700, 330), segments=32, ring_count=16)
moon = bpy.context.active_object; moon.name = 'moon'; moon.data.materials.append(M_MOON)

# ---------------------------------------------------------------- the bar on the west wall: where the chain starts
ISL = dict(x=-3.3, y=0.9)
# a bar of real cabinet fronts under a black marble top, built from separate bevelled parts like the cafe's island
TOP = 0.95
cabinet_island('island', (ISL['x'], ISL['y']), (2.8, 1.0), TOP, M_BLACK, M_BLACK, M_STEEL, M_STONE, bays=4)
place('boiling_tap', 'boiling_tap', (ISL['x'] - 1.05, ISL['y'] + 0.25, TOP), rz=PI, height=0.42)
place('ice_bucket', 'ice_bucket', (ISL['x'] - 0.55, ISL['y'] + 0.1, TOP), height=0.24)
COASTER = (ISL['x'] + 0.9, ISL['y'] - 0.47, TOP)   # 1 mm over the south-east edge of the worktop
place('coaster', 'cork_coaster', COASTER, width=0.1)
place('wine', 'wine_bottles_01', (ISL['x'] + 0.2, ISL['y'] + 0.15, TOP), rz=0.3, width=0.45)
for k, dy in enumerate((-0.8, 0.0, 0.8)):
    place(f'stool{k}', 'bar_chair_round_01', (ISL['x'] + dy, ISL['y'] - 0.85, 0), rz=random.uniform(-0.3, 0.3), height=0.8)
# shelving with a warm strip under each shelf on the stone wall, as in the reference
for k, z in enumerate((1.25, 1.75, 2.25)):
    box(f'shelf{k}', (0.3, 2.6, 0.04), (-W / 2 + 0.15, ISL['y'], z), M_FRAME, bevel=0.003)
    box(f'strip{k}', (0.02, 2.5, 0.01), (-W / 2 + 0.26, ISL['y'], z - 0.025), M_STRIP)
place('vase_a', 'ceramic_vase_03', (-W / 2 + 0.16, ISL['y'] - 0.8, 1.27), height=0.3)
place('goblets', 'brass_goblets', (-W / 2 + 0.16, ISL['y'] + 0.3, 1.77), width=0.35)
place('bottles_hi', 'wine_bottles_01', (-W / 2 + 0.16, ISL['y'] + 0.7, 1.27), rz=PI / 2, width=0.45)
# the loose floor panel the coaster drops onto
PANEL = (ISL['x'] + 1.0, ISL['y'] - 1.2)
box('floor_panel', (0.6, 0.6, 0.012), (PANEL[0], PANEL[1], 0.004), M_STONE, bevel=0.002, rot=(0.004, -0.006, 0.02))

# ---------------------------------------------------------------- the living space under the vault
place('sofa', 'leather_sofa', (0.4, -0.6, 0), rz=-PI / 2, depth=2.4)
place('coffee_table', 'modern_coffee_table_02', (0.4, 0.75, 0), width=1.0)
place('books', 'office_notepads', (0.2, 0.7, 0.4), rz=0.4, width=0.3)
arc = place('arc_lamp', 'arc_lamp', (-0.9, -0.2, 0), rz=-0.9, height=1.95, only='ROSE')
bpy.context.view_layer.update()
head = next((o for o in (arc.children_recursive if arc else []) if 'Head' in o.name and o.type == 'MESH'), None)
if head:
    a, b = bounds([head]); LAMP = ((a.x + b.x) / 2, (a.y + b.y) / 2, a.z + 0.02)
else:
    LAMP = (0.25, 0.65, 1.85)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035, location=(LAMP[0], LAMP[1], LAMP[2] + 0.03))
bpy.context.active_object.name = 'lamp_bulb'; bpy.context.active_object.data.materials.append(emitter('bulb', WARM, 60.0))
bpy.context.active_object.visible_shadow = False
place('lounge_chair', 'mid_century_lounge_chair', (2.4, 1.0, 0), rz=-2.3, height=0.85)
place('plant_ne', 'pachira_aquatica_01', (W / 2 - 0.7, D / 2 - 0.7, 0), height=2.0)
place('plant_nw', 'potted_plant_04', (-W / 2 + 0.6, D / 2 - 0.6, 0), height=1.3)
# Claire's drafting desk by the north glass, lamp on
dk = place('desk', 'metal_office_desk', (-1.2, D / 2 - 0.95, 0), rz=PI, height=0.74)
DT = dk['size'][2]
print('DESK SIZE', list(dk['size']))
place('notes', 'office_notepads', (-1.35, D / 2 - 1.0, DT), rz=0.3, width=0.3)
place('desk_lamp', 'desk_lamp_arm_01', (-1.75, D / 2 - 0.8, DT), rz=-0.6, height=0.5)
# the south wall: a low cabinet with the statue, a lamp under the clock
cs = place('cabinet_s', 'modern_wooden_cabinet', (-1.5, -D / 2 + 0.3, 0), width=1.8)
place('statue', 'horse_statue_01', (-1.5, -D / 2 + 0.3, cs['size'][2] if cs else 0.75), rz=0.4, height=0.5)
cab = place('cabinet_e', 'modern_wooden_cabinet', (W / 2 - 0.3, -D / 2 + 1.4, 0), rz=PI / 2, width=1.4)
CT = cab['size'][2] if cab else 0.8
place('table_lamp', 'industrial_pipe_lamp', (W / 2 - 0.3, -D / 2 + 1.1, CT), rz=-PI / 2, height=0.45)
# the red clock: a black acrylic LED panel showing 11:11
CLOCK = (W / 2 - 0.03, -D / 2 + 1.4, 2.05)
box('clock_body', (0.04, 0.9, 0.32), CLOCK, M_BLACK, bevel=0.006)
bpy.ops.object.text_add(location=(CLOCK[0] - 0.022, CLOCK[1], CLOCK[2]), rotation=(PI / 2, 0, -PI / 2))
t = bpy.context.active_object; t.name = 'clock_digits'
t.data.body = '11:11'; t.data.align_x = 'CENTER'; t.data.align_y = 'CENTER'; t.data.size = 0.3
fnt = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'
if os.path.exists(fnt): t.data.font = bpy.data.fonts.load(fnt)
t.data.extrude = 0.002
t.data.materials.append(M_CLOCK)
bpy.ops.object.convert(target='MESH'); SHELL.append(bpy.context.active_object)

# ---------------------------------------------------------------- the east glass: roller blinds, the cord at the far end
BL = []
for k in range(EM):
    y = EG + (D / 2 - EG) / EM * (k + 0.5)
    b = place(f'blind{k}', 'roller_blind', (W / 2 - 0.12, y, 3.35), rz=PI / 2, width=(D / 2 - EG) / EM - 0.06, hang=True)
    BL.append(b)
CORD = (W / 2 - 0.16, D / 2 - 0.16, 1.45)
cylinder('blind_cord', 0.0018, 3.3 - CORD[2], (CORD[0], CORD[1], (3.3 + CORD[2]) / 2), M_BLACK, verts=6)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012, location=CORD, segments=12, ring_count=8)
bpy.context.active_object.name = 'cord_pull'; bpy.context.active_object.scale = (1, 1, 1.6)
bpy.context.active_object.data.materials.append(M_STEEL); SHELL.append(bpy.context.active_object)

# ---------------------------------------------------------------- the vault: chain hoist from the ridge, sprinklers on the ties
HOIST = (0.4, 0.75, H + RISE - 0.08)
place('hoist', 'chain_hoist', HOIST, height=2.6, hang=True)
for j, y in enumerate((-1.4, 1.4)):
    for i, x in enumerate((-3.0, 0.0, 3.0)):
        place(f'sprinkler_{j}{i}', 'sprinkler', (x, y, H + 0.03), height=0.06, hang=True, only='Object_4')

# ---------------------------------------------------------------- lighting: warm lamp light inside, cool moon and city outside
light('arc_key', 'SPOT', LAMP, 1100, WARM, target=(LAMP[0], LAMP[1], 0), spot_size=math.radians(95), spot_blend=0.8, shadow_soft_size=0.08)
light('desk_key', 'SPOT', (-1.65, D / 2 - 0.95, DT + 0.6), 140, WARM, target=(-1.2, D / 2 - 0.9, DT), spot_size=math.radians(80), spot_blend=0.7, shadow_soft_size=0.04)
light('table_lamp_glow', 'POINT', (W / 2 - 0.35, -D / 2 + 1.1, CT + 0.3), 45, WARM, shadow_soft_size=0.06)
light('bar_glow', 'AREA', (-W / 2 + 0.4, ISL['y'], 2.4), 120, (1.0, 0.6, 0.3), target=(-W / 2 + 1.5, ISL['y'], 0.9), shape='RECTANGLE', size=0.3, size_y=2.6)
light('bar_pendant', 'SPOT', (ISL['x'], ISL['y'], 3.2), 500, (1.0, 0.72, 0.45), target=(ISL['x'], ISL['y'], 0), spot_size=math.radians(55), spot_blend=0.6, shadow_soft_size=0.05)
light('clock_glow', 'POINT', (CLOCK[0] - 0.15, CLOCK[1], CLOCK[2]), 6, (1.0, 0.05, 0.03), shadow_soft_size=0.2)
light('red_line', 'AREA', (W / 2 - 0.15, -D / 2 + 0.25, H / 2), 30, (1.0, 0.05, 0.03), target=(W / 2 - 2, -D / 2 + 0.6, 1.0), shape='RECTANGLE', size=0.05, size_y=3.4)
bpy.data.objects['red_line'].data.energy = 12
moonlight = light('moonlight', 'SPOT', (-6, 22, 18), 52000, (0.42, 0.55, 1.0), target=(1.0, -1.0, 0), spot_size=math.radians(24), spot_blend=0.4, shadow_soft_size=0.4)
sky = light('sky_fill', 'AREA', (0, 0, H + RISE + 3), 1500, COOL, target=(0, 0, 0), shape='RECTANGLE', size=W, size_y=D)
sky.visible_camera = False; sky.visible_glossy = False; sky.visible_transmission = False
city = light('city_glow', 'AREA', (2, D / 2 + 6, 1.0), 700, (1.0, 0.62, 0.35), target=(0, 0, 1.0), shape='RECTANGLE', size=14, size_y=4)
city.visible_camera = False; city.visible_glossy = False; city.visible_transmission = False
world = bpy.data.worlds.new('night'); world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.008, 0.013, 0.03, 1); bg.inputs['Strength'].default_value = 1.0
scene.world = world

# ---------------------------------------------------------------- fog with beams, and rain falling past the glass
fog('fog', (-W / 2 + 0.01, -D / 2 + 0.01, 0.01), (W / 2 - 0.01, D / 2 - 0.01, H + RISE - 0.05), density=0.01, anisotropy=0.6)
rain_mat = glass_mat('rain', ior=1.33)
bpy.ops.mesh.primitive_cylinder_add(radius=0.004, depth=0.5, vertices=6, location=(0, 0, -50))
drop = bpy.context.active_object; drop.name = 'raindrop'; drop.data.materials.append(rain_mat)
rain = bpy.data.collections.new('rain'); scene.collection.children.link(rain)
for i in range(1400):
    o = bpy.data.objects.new(f'r{i}', drop.data)
    if i % 3 == 0:
        o.location = (random.uniform(W / 2 + 0.3, W / 2 + 4), random.uniform(-D / 2, D / 2 + 4), random.uniform(-0.3, 7))
    else:
        o.location = (random.uniform(-W / 2 - 1, W / 2 + 4), random.uniform(D / 2 + 0.3, D / 2 + 5), random.uniform(-0.3, 7))
    o.rotation_euler = (random.uniform(-0.04, 0.04), random.uniform(0.02, 0.1), 0)
    o.visible_shadow = False
    rain.objects.link(o)

# ---------------------------------------------------------------- cameras
CAMS = {
    'hero': camera('cam_hero', (-4.4, -3.6, 1.55), (1.6, 2.4, 2.3), 52),
    'wide': camera('cam_wide', (-5.0, -3.9, 2.6), (1.5, 2.2, 1.6), 62),
    'bar': camera('cam_bar', (-0.6, -1.9, 1.5), (-4.3, 1.0, 1.0), 48),
    'blinds': camera('cam_blinds', (0.0, -1.0, 1.6), (W / 2, 2.4, 1.6), 50),
    'door': camera('cam_door', (-2.0, 3.0, 1.6), (4.0, -4.0, 1.4), 58),
    'up': camera('cam_up', (-1.0, -2.0, 1.5), (0.4, 1.2, 5.6), 70),
    'desk': camera('cam_desk', (1.0, 1.4, 1.6), (-1.4, 4.2, 0.9), 50),
}
setup_cycles(scene, RW, RH, SPP, exposure=0.9, look='AgX - Punchy')

if '--export' not in argv:
    which = argv[argv.index('--cam') + 1] if '--cam' in argv else 'hero'
    for name in which.split(','):
        render(scene, CAMS[name], OUT if ',' not in which else OUT.replace('.jpg', f'_{name}.jpg'))

if '--export' in argv:
    # ------------------------------------------------------------ everything the live game needs
    out = os.path.join(ROOT, 'public', 'rooms', 'studio')
    work = os.path.join(SRC, 'bake', 'studio')
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    fog_obj = bpy.data.objects['fog']
    EYE = (0.0, 0.0, 1.6)
    # 1. the city all round, as a 360 degree picture taken from the middle of the room with the room taken away
    outside = {o for o in bpy.data.objects if o.name.startswith(('city', 'moon')) or 'Night_Buildings' in o.name}
    for o in list(outside):
        outside.update(o.children_recursive)
    hidden = [o for o in bpy.data.objects if o.type in ('MESH', 'CURVE', 'FONT') and o not in outside and not o.hide_render]
    for o in hidden: o.hide_render = True
    for o in rain.objects: o.hide_render = True
    render_env(scene, EYE, os.path.join(work, 'city.hdr'), width=4096, samples=32)
    for o in hidden: o.hide_render = False
    sky_img = bpy.data.images.load(os.path.join(work, 'city.hdr'))
    sky_img.file_format = 'JPEG'
    px = np.empty(sky_img.size[0] * sky_img.size[1] * 4, dtype=np.float32); sky_img.pixels.foreach_get(px)
    px = px.reshape(-1, 4); px[:, :3] = lib._srgb(np.clip(px[:, :3] * 1.2, 0, 1)); px[:, 3] = 1
    rows = sky_img.size[1]   # below the horizon the far ground is bare model base: take it down to the night's dark
    low = int(rows * 0.40)
    px.reshape(rows, -1, 4)[:low, :, :3] *= 0.12
    sky_ldr = bpy.data.images.new('city_sky', sky_img.size[0], sky_img.size[1], alpha=False)
    sky_ldr.pixels.foreach_set(px.ravel())
    sky_ldr.filepath_raw = os.path.join(work, 'city_sky.jpg'); sky_ldr.file_format = 'JPEG'; sky_ldr.save()
    # a sphere round the room carrying that picture: u from the compass bearing (north in the middle), v from the height
    R = 55.0   # inside the game camera's far plane (80 m); far enough that the towers keep their distance
    bm = bmesh.new()
    rings, segs = 48, 96
    grid = []
    for i in range(rings + 1):
        el = -PI / 2 + PI * i / rings
        row = []
        for j in range(segs + 1):
            az = -PI / 2 + 2 * PI * j / segs       # bearing from north towards east; render_env puts east (+X) at the image centre
            d = (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
            row.append(bm.verts.new((EYE[0] + R * d[0], EYE[1] + R * d[1], EYE[2] + R * d[2])))
        grid.append(row)
    uvl = bm.loops.layers.uv.new('UVMap')
    for i in range(rings):
        for j in range(segs):
            f = bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
            for l, (ii, jj) in zip(f.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))):
                l[uvl].uv = (jj / segs, ii / rings)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])   # seen from inside
    me = bpy.data.meshes.new('city_sky'); bm.to_mesh(me); bm.free()
    skyobj = link(bpy.data.objects.new('city_sky', me))
    m = bpy.data.materials.new('city_sky'); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = image(os.path.join(work, 'city_sky.jpg'))
    em = nt.nodes.new('ShaderNodeEmission'); o_ = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(tx.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs['Emission'], o_.inputs['Surface'])
    skyobj.data.materials.append(m)
    skyobj.hide_render = True
    if '--sky-check' in argv:   # render the sphere alone from the hero camera, to compare with the real city
        for o in outside: o.hide_render = True
        for o in bpy.data.objects:
            if o.type == 'MESH' and o is not skyobj: o.hide_render = True
        skyobj.hide_render = False
        render(scene, CAMS['blinds'], OUT.replace('.jpg', '_skycheck.jpg'))
        sys.exit(0)
    # 2. reflections: the room from the middle, all round (small bright things out, as in the cafe)
    GLOW = ('bulb', 'led_red', 'clock_digits', 'shelf_strip')
    glowing = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name.split('.')[0] in GLOW]
    for o in glowing: o.hide_render = True
    render_env(scene, (0.4, 0.2, 1.5), os.path.join(out, 'env.hdr'), width=1024, samples=48)
    for o in glowing: o.hide_render = False
    # 3. bake light into the floor, walls, stone and the dark painted parts
    fog_obj.hide_render = True
    for g in GLASS: g.hide_render = False
    groups = {
        'floor': dict(mats=[M_FLOOR], size=(2048, 2048)),
        'walls': dict(mats=[M_WALL, M_PANEL], size=(2048, 2048), normal=tex_ph('concrete_floor_02', 'nor'), metres=2.5),
        'marble': dict(mats=[M_STONE], size=(2048, 2048), normal=tex_ph('marble_01', 'nor'), metres=1.4, strength=0.3),
        'dark': dict(mats=[M_BLACK, M_CEIL], size=(1024, 1024)),
    }
    exported = []
    for gname, g in groups.items():
        obj = join_group('shell_' + gname, g['mats'])
        if obj is None: continue
        lit, rough, k = bake_group(obj, g['size'], work, samples=64)
        set_material(obj, baked_material('baked_' + gname, lit, rough, k, g.get('normal'), g.get('metres', 1.0), g.get('strength', 1.0)))
        exported.append(obj)
    metal = join_group('shell_metal', [M_FRAME, M_STEEL])
    if metal:
        for i, mm in enumerate(list(metal.data.materials)):
            dark = mm.name.startswith('frame')
            metal.data.materials[i] = solid('x_steel_' + ('frame' if dark else 'bright'), (0.05, 0.052, 0.056) if dark else (0.6, 0.62, 0.64),
                                            rough=0.4 if dark else 0.25, metallic=1.0)
        exported.append(metal)
    exported += [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0]
                 and o.data.materials[0].name.split('.')[0] in GLOW]
    # the glass, for the game: a faint dark sheet that only shows the reflections (the rain on it is drawn live)
    gm = bpy.data.materials.new('glass_game'); gm.use_nodes = True
    bs = gm.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.02, 0.025, 0.03, 1); bs.inputs['Roughness'].default_value = 0.06
    bs.inputs['Alpha'].default_value = 0.14
    gm.surface_render_method = 'BLENDED'
    panes = [g for g in GLASS if g.type == 'MESH']
    for g in panes:
        g.data.materials.clear(); g.data.materials.append(gm)
    exported += panes
    skyobj.hide_render = False
    exported.append(skyobj)
    export_glb(os.path.join(out, 'shell.glb'), exported)

    def at(name):
        o = bpy.data.objects.get(name)
        return to_game(o.matrix_world.translation) if o else None
    room_json(os.path.join(out, 'room.json'), extra=dict(
        size=[W, H + RISE, D], vault=dict(spring=H, crown=H + RISE),
        chain=dict(order=['coaster', 'floor_panel', 'blinds', 'ice_bucket', 'boiling_tap', 'sprinklers', 'hoist'],
                   coaster=to_game(COASTER), floor_panel=to_game((PANEL[0], PANEL[1], 0.01)), blind_cord=to_game(CORD),
                   blinds=[at(f'blind{k}') for k in range(EM)], ice_bucket=at('ice_bucket'), boiling_tap=at('boiling_tap'),
                   sprinklers=[at(f'sprinkler_{j}{i}') for j in range(2) for i in range(3)], hoist=to_game(HOIST)),
        cuts=dict(blind_cord=to_game(CORD), boiling_tap=at('boiling_tap')),
        clock=dict(pos=to_game(CLOCK), shows='11:11'),
        fx=dict(wetFloor=dict(strength=1.3), shadow='arc_key', bakeGain=1.2, exposure=0.95, envIntensity=0.9,
                beams=[dict(light='arc_key', intensity=0.35)],
                fog=dict(color=[0.025, 0.035, 0.06], density=0.012)), lift=dict(pos=to_game((DOOR['x'], -D / 2 + 0.3, 0)))))
