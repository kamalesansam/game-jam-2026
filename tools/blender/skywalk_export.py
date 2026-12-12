"""The glass skywalk for the game (level 1): the same span, landings and city the lobby renders (skywalk.py and its
parts), turned into what the live game loads from public/rooms/skywalk/.

  Blender --background --factory-startup --python tools/blender/skywalk_export.py -- [--fast] [--only sky|env|bake|json]

Writes:
  sky.jpg      the city, the towers and the street 24 floors down, seen all the way round from mid span (the game's background)
  env.hdr      the tube itself seen from mid span, for reflections on live objects
  shell.glb    the landings and the span, with the light baked in (Sam's steps 1 to 5); metals, glass and lamps stay live
  parts.glb    the pieces the chain moves: a light strip, two diagonals, the handrail in lengths, the east door's leaves, the hold button
  room.json    where everything is, in game axes (Y up), and the chain's anchor points

Game axes: game (x, y, z) is Blender (x, z, -y). West is -x, the east door is at +x.
"""
import bpy, bmesh, json, math, os, sys, time
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from lib import ROOT, SRC, solid, emitter, light, render_env, setup_cycles, bake_group, baked_material, set_material, export_glb, to_game  # noqa: E402
import skywalk_structure as structure  # noqa: E402
import skywalk_ends as ends  # noqa: E402
import skywalk_world as world  # noqa: E402
from skywalk_structure import PX, SPAN0, SPAN1, RAIL_Z  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FAST = '--fast' in argv
ONLY = argv[argv.index('--only') + 1] if '--only' in argv else 'all'
OUT = os.path.join(ROOT, 'public', 'rooms', 'skywalk')
WORK = os.path.join(SRC, 'bake', 'skywalk-level')
os.makedirs(OUT, exist_ok=True); os.makedirs(WORK, exist_ok=True)
T0 = time.time()
log = lambda *a: print('[export %.0fs]' % (time.time() - T0), *a, flush=True)

# ---------------------------------------------------------------- 1. model, base colour, texture, shading: the lobby's own build
scene = lib.reset()
ctx = dict(fast=FAST, crack=1.0, crack_glow=0.5, seed=11)
s_out = structure.build(ctx)
e_out = ends.build(ctx)
w_out = world.build(ctx)
log('built')
OBJ = bpy.data.objects


def islands(bm):
    """Faces grouped by connection through shared vertices."""
    bm.faces.ensure_lookup_table()
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        stack, isl = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); isl.append(g)
            for v in g.verts:
                for h in v.link_faces:
                    if h.index not in seen: seen.add(h.index); stack.append(h)
        out.append(isl)
    return out


def centre(faces):
    c = Vector(); n = 0
    for f in faces:
        c += f.calc_center_median(); n += 1
    return c / max(1, n)


def split(obj, pick, name, cuts=None, caps=None):
    """Move the connected pieces of obj whose centre passes pick(centre) into a new object called name.
    cuts: x positions to slice the mesh at first, so one long piece (a rail) can be taken in lengths.
    caps: x positions where the new piece is open from such a cut: each open end there is closed with a face."""
    if cuts:
        bm = bmesh.new(); bm.from_mesh(obj.data)
        for x in cuts:
            r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0))
            edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
            if edges: bmesh.ops.split_edges(bm, edges=edges)
        bm.to_mesh(obj.data); bm.free()
    bm = bmesh.new(); bm.from_mesh(obj.data)
    take = set()
    for isl in islands(bm):
        if pick(centre(isl)): take.update(f.index for f in isl)
    bm.free()
    if not take:
        log('split: nothing for', name); return None
    me2 = obj.data.copy(); me2.name = name
    for me, keep in ((obj.data, False), (me2, True)):
        b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table()
        bmesh.ops.delete(b, geom=[f for f in b.faces if (f.index in take) != keep], context='FACES')
        b.to_mesh(me); b.free()
    if caps: close_ends(me2, caps)
    o = bpy.data.objects.new(name, me2)
    for c in obj.users_collection: c.objects.link(o)
    o.matrix_world = obj.matrix_world.copy()
    return o


def close_ends(me, xs):
    """Close the open ends a cut left on a length of tube, so where it tore it shows solid steel, not a hollow
    shell you can see through. Each new face looks away from the piece it closes."""
    b = bmesh.new(); b.from_mesh(me)
    rim = [e for e in b.edges if e.is_boundary and all(any(abs(v.co.x - x) < 1e-4 for x in xs) for v in e.verts)]
    if rim:
        made = bmesh.ops.holes_fill(b, edges=rim, sides=0)['faces']
        b.normal_update()
        for f in made:
            x0 = f.calc_center_median().x
            near = [g.calc_center_median().x for e in f.edges for g in e.link_faces if g is not f]
            if near and f.normal.x * (x0 - sum(near) / len(near)) < 0: f.normal_flip()
        log('closed', me.name, len(made), 'ends')
    b.to_mesh(me); b.free()


# ---------------------------------------------------------------- the pieces the chain moves, taken out before anything is baked
PARTS = {}
# Walter's light strip: the westmost lamp on the north chord, housing and diffuser
west_lamp = lambda c: c.x < PX[1] - 0.02
for src, nm in (('sw_lamp_housings_N', 'strip_w'), ('sw_lamp_diffusers_N', 'strip_w_glow')):
    o = split(OBJ[src], west_lamp, nm)
    if o: PARTS[nm] = o
# Marcus's diagonal: the south truss, first panel. Leah's: the north truss, fifth panel. Each with its own bolts
for side, k, nm in (('S', 1, 'brace_s'), ('N', 4, 'brace_n')):
    a, b = PX[k] + 0.08, PX[k + 1] - 0.08
    inside = lambda c, a=a, b=b: a < c.x < b
    o = split(OBJ[f'sw_truss_web_{side}'], inside, nm)
    if o: PARTS[nm] = o
# Rosa's handrail: the south rail tube cut at every post into seven lengths. Only the tube and its joint sleeves tear
# away: the stems, the shoe plates and the clamps that hold the glass stay where they are bolted
POSTS = [SPAN0 + 0.10] + [PX[k] + (PX[1] - PX[0]) / 2 for k in range(len(PX) - 1)] + [SPAN1 - 0.10]
rail = OBJ['sw_rail_S']
for i in range(len(POSTS) - 1):
    a, b = POSTS[i], POSTS[i + 1]
    o = split(rail, lambda c, a=a, b=b: a <= c.x < b and c.z > RAIL_Z - 0.02, f'rail_{i}', cuts=POSTS[1:-1] if i == 0 else None, caps=POSTS[1:-1])
    if o: PARTS[f'rail_{i}'] = o
# the east door: its glass in two leaves that slide apart
door = OBJ['ends_door_glass']
for nm, pick in (('door_n', lambda c: c.x > 0 and c.y > 0), ('door_s', lambda c: c.x > 0 and c.y <= 0)):
    o = split(door, pick, nm)
    if o: PARTS[nm] = o
# the hold button: a brushed steel plate and a mushroom button on the east portal jamb, north side, at hand height
DOOR_E = e_out['doors']['east']
BTN = Vector((DOOR_E['centre'][0] - 0.28, 1.06, 1.08))     # on the jamb face, just west of the door
plate = structure.B(); plate.box((0.10, 0.014, 0.16), (BTN.x, BTN.y + 0.007, BTN.z))
plate_o = plate.make('hold_plate', solid('x_brushed', (0.6, 0.62, 0.64), rough=0.3, metallic=1.0), None, bevel=0.004)
knob = structure.B(); knob.lathe([(0.026, 0.0), (0.026, 0.008), (0.022, 0.016), (0.0, 0.018)], (BTN.x, BTN.y, BTN.z + 0.02), (0, -1, 0), segs=28)
knob_o = knob.make('hold_button', solid('x_button', (0.55, 0.05, 0.03), rough=0.35, metallic=0.0, emission=(1.0, 0.12, 0.05), strength=0.6), None)
for o in (plate_o, knob_o):
    if o: PARTS[o.name] = o
log('parts', sorted(PARTS))

# the crack and the pebble are their own parts too: the crack is revealed over time, the pebble is the first link.
# So is the bolt's head and washer: it shears, and its head flies (its clamp plate stays)
for nm in ('sw_crack', 'sw_crack_edge', 'sw_pebble', 'sw_bolt'):
    if nm in OBJ: PARTS[nm] = OBJ[nm]

# ---------------------------------------------------------------- 5. lighting: the lobby render's own rig
COOL = tuple(s_out.get('lamp_color', (0.62, 0.82, 1.0)))
for i, l in enumerate(s_out['lamps']):
    p0, p1 = Vector(l['p0']), Vector(l['p1'])
    d = Vector(l.get('dir', (0, 0, -1))).normalized()
    length = (p1 - p0).length
    o = light(f'lamp_{i}', 'AREA', (p0 + p1) / 2 + d * 0.03, 6.0 * length, COOL, target=(p0 + p1) / 2 + d, shape='RECTANGLE', size=0.06, size_y=length)
    axis = (p1 - p0).normalized()
    o.rotation_euler = d.to_track_quat('-Z', 'Y' if abs(axis.y) > abs(axis.x) else 'X').to_euler()
    o.visible_camera = False
for i, l in enumerate(e_out['lights']):
    n = Vector(l['normal']); p = Vector(l['pos']) + n * 0.03
    if l['kind'] == 'down':
        light(f'end_{i}', 'SPOT', p, 120 * 0.2, l['color'], target=p + n, spot_size=math.radians(110), spot_blend=0.6, shadow_soft_size=0.05).visible_camera = False
    elif l['kind'] in ('strip', 'door'):
        a, b = l['size']
        o = light(f'end_{i}', 'AREA', p, 26 * max(a, b) * 0.2, l['color'], target=p + n, shape='RECTANGLE', size=min(a, b), size_y=max(a, b))
        if abs(n.z) > 0.9: o.rotation_euler = (0, 0, math.pi / 2)
        o.visible_camera = False
setup_cycles(scene, 1280, 720, 64, exposure=0.0, look='AgX - Punchy')
try:
    scene.view_settings.use_white_balance = True; scene.view_settings.white_balance_temperature = 5000
except Exception:
    pass

# ---------------------------------------------------------------- what is live in the game, and what is only in the background picture
def mats(o): return [m.name for m in o.data.materials if m] if o.type == 'MESH' else []
SPAN_NAMES = [o.name for o in OBJ if o.type == 'MESH' and o.name.startswith('sw_')]
NEAR_ENDS = [o.name for o in OBJ if o.type == 'MESH' and o.name.startswith('ends_') and not o.name.startswith('ends_tower')]
LIVE = set(SPAN_NAMES) | set(NEAR_ENDS) | {o.name for o in PARTS.values()}
GLASS = ('glass',)
GLOW = ('light', 'lamp_diffuser', 'jamb', 'downlight', 'doorlight', 'lobby_light', 'sign', 'corner_strip', 'post_light', 'screen', 'crack')
METAL = ('stainless', 'bolt_steel', 'trim_steel', 'ends_steel', 'brass', 'steel_wet')


def kind(o):
    m = (mats(o) or [''])[0]
    if any(k in m for k in GLASS): return 'glass'
    if any(k in m for k in GLOW): return 'glow'
    if any(k in m for k in METAL): return 'metal'
    return 'bake'


def emission_of(m):
    """The colour and strength a glowing material gives off, read from its nodes."""
    if not m or not m.node_tree: return (1.0, 0.8, 0.6), 4.0
    for n in m.node_tree.nodes:
        if n.type == 'EMISSION':
            c = n.inputs['Color'].default_value; return (c[0], c[1], c[2]), float(n.inputs['Strength'].default_value)
        if n.type == 'BSDF_PRINCIPLED' and n.inputs['Emission Strength'].default_value > 0:
            c = n.inputs['Emission Color'].default_value; return (c[0], c[1], c[2]), float(n.inputs['Emission Strength'].default_value)
    return (1.0, 0.8, 0.6), 4.0


# ---------------------------------------------------------------- the background: everything that is not live, seen from mid span
EYE = (0.0, 0.0, 1.55)
if ONLY in ('all', 'sky'):
    hidden = [o for o in OBJ if o.name in LIVE]
    for o in hidden: o.hide_render = True
    w = 2048 if FAST else 4096
    render_env(scene, EYE, os.path.join(WORK, 'sky.hdr'), width=w, samples=16 if FAST else 48)
    sky = bpy.data.images.load(os.path.join(WORK, 'sky.hdr'))
    scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 90
    sky.save_render(os.path.join(OUT, 'sky.jpg'), scene=scene)   # through the scene's view transform: the same grade as the lobby
    for o in hidden: o.hide_render = False
    log('sky')
if ONLY in ('all', 'env'):
    render_env(scene, (0.0, 0.0, 1.5), os.path.join(OUT, 'env.hdr'), width=1024, samples=16 if FAST else 48)
    log('env')

# ---------------------------------------------------------------- bake the light into what is matte (step 5 kept, for the live game)
exported_shell, part_names = [], []


def join(names, name):
    objs = [OBJ[n] for n in names if n in OBJ]
    if not objs: return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_render = False
        if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    if len(objs) > 1: bpy.ops.object.join()
    j = bpy.context.active_object; j.name = name
    return j


def blank(path):
    """True if a baked map came out black: nothing in it brighter than one step of eight bits."""
    import numpy as np
    img = bpy.data.images.load(path, check_existing=False)
    px = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return float(px.reshape(-1, 4)[:, :3].max()) < 1.0 / 255


def bake_checked(o, size, samples):
    """Bake a group's light and roughness. Cycles on the GPU can run out of memory while other programs hold it; it then
    writes black maps and carries on, and the game ships unlit steel (it did, on 12 December). So a black map is baked
    again on the CPU, and a second black map stops the export."""
    lit, rough, k = bake_group(o, size, WORK, samples=samples)
    if blank(lit) or blank(rough):
        log('black bake, again on the CPU', o.name)
        scene.cycles.device = 'CPU'
        try:
            lit, rough, k = bake_group(o, size, WORK, samples=samples)
        finally:
            scene.cycles.device = 'GPU'
        if blank(lit) or blank(rough):
            raise RuntimeError('baked black twice: ' + o.name)
    return lit, rough, k


if ONLY in ('all', 'bake'):
    # the gravel along the drains is many small stones: thin it before it goes to the browser
    if 'ends_pebbles' in OBJ:
        d = OBJ['ends_pebbles'].modifiers.new('thin', 'DECIMATE'); d.ratio = 0.2
    # parts move, so their shadows must not be baked where they start
    for o in PARTS.values(): o.hide_render = True
    live_now = [n for n in LIVE if n in OBJ and n not in {p.name for p in PARTS.values()}]
    groups = {}
    for n in live_now:
        o = OBJ[n]; k = kind(o)
        where = 'span' if n.startswith('sw_') else 'ends'
        if k == 'bake':
            # the walking surfaces get their own maps; the rest share one per side
            g = f'{where}_floor' if any(t in n for t in ('floor', 'conc', 'granite', 'tactile', 'marble', 'grout', 'gravel', 'pebble', 'kerb', 'core')) else f'{where}_frame'
        else:
            g = f'{where}_{k}'
        groups.setdefault(g, []).append(n)
    log('groups', {k: len(v) for k, v in groups.items()})
    size = 1024 if FAST else 2048
    for g, names in groups.items():
        if g.endswith(('_glass', '_glow', '_metal')): continue
        o = join(names, 'shell_' + g)
        lit, rough, k = bake_checked(o, (size, size), samples=16 if FAST else 96)
        set_material(o, baked_material('baked_' + g, lit, rough, k))
        exported_shell.append(o)
        log('baked', g)
    for g, names in groups.items():
        if g.endswith('_metal'):
            o = join(names, 'shell_' + g)
            for i, m in enumerate(list(o.data.materials)):
                o.data.materials[i] = solid('x_' + (m.name if m else 'steel'), (0.55, 0.56, 0.58) if 'brass' not in (m.name if m else '') else (0.78, 0.57, 0.24), rough=0.28, metallic=1.0)
            exported_shell.append(o)
        if g.endswith('_glass'):
            o = join(names, 'shell_' + g)
            for i, m in enumerate(list(o.data.materials)):
                o.data.materials[i] = solid('glass_' + (m.name if m else 'pane'), (0.9, 0.95, 1.0), rough=0.02)
            exported_shell.append(o)
        if g.endswith('_glow'):
            for n in names:
                o = OBJ[n]
                for i, m in enumerate(list(o.data.materials)):
                    col, st = emission_of(m)
                    o.data.materials[i] = emitter('glow_' + (m.name if m else n), col, min(st, 40.0))
                exported_shell.append(o)
    export_glb(os.path.join(OUT, 'shell.glb'), exported_shell)
    # parts: plain looks; the game lights them live
    LOOK = {'strip_w': ((0.02, 0.021, 0.024), 0.4, 0.3), 'brace_s': ((0.03, 0.032, 0.036), 0.45, 0.6), 'brace_n': ((0.03, 0.032, 0.036), 0.45, 0.6)}
    for nm, o in PARTS.items():
        o.hide_render = False
        m0 = o.data.materials[0] if o.data.materials else None
        if nm.startswith('rail_'):
            new = solid('x_stainless', (0.62, 0.64, 0.66), rough=0.22, metallic=1.0)
        elif nm.startswith('door_'):
            new = solid('glass_door', (0.9, 0.95, 1.0), rough=0.02)
        elif nm in ('strip_w_glow', 'sw_crack', 'sw_crack_edge'):
            col, st = emission_of(m0); new = emitter('glow_' + nm, col, min(st, 40.0))
        elif nm in LOOK:
            col, r, mt = LOOK[nm]; new = solid('x_' + nm, col, rough=r, metallic=mt)
        elif nm == 'sw_bolt':
            new = solid('x_steel_bolt', (0.55, 0.56, 0.58), rough=0.28, metallic=1.0)   # as it drew in the shell's metal
        else:
            continue
        o.data.materials.clear(); o.data.materials.append(new)
    export_glb(os.path.join(OUT, 'parts.glb'), list(PARTS.values()))
    part_names = list(PARTS)
    # meshopt and webp, as the other rooms ship: Blender's export is about seven times larger
    import subprocess
    for f in ('shell', 'parts'):
        p = os.path.join(OUT, f + '.glb'); tmp = p + '.tmp.glb'
        r = subprocess.run(['npx', 'gltf-transform', 'optimize', p, tmp, '--compress', 'meshopt', '--texture-compress', 'webp', '--join', 'false',
                            '--flatten', 'false', '--instance', 'false', '--palette', 'false', '--simplify', 'false'], cwd=ROOT, capture_output=True, text=True)
        if r.returncode == 0: os.replace(tmp, p)
        log('optimised', f, r.stdout.strip().splitlines()[-1:] if r.stdout else r.stderr[-300:])
    log('exported')

# ---------------------------------------------------------------- room.json: the level script's map
if ONLY in ('all', 'bake', 'json'):
    g = to_game
    L0, L1 = e_out['floor_areas'][0], e_out['floor_areas'][1]
    door_x = DOOR_E['centre'][0]
    data = dict(
        anchors=[], cameras={}, colliders=[],
        # the walkable box: from door to door, between the kerbs. The span's own edge is the kerb at 1.40 m either side.
        size=[round(2 * door_x - 0.3, 3), 3.4, 2.8],
        parts=part_names or sorted(PARTS),
        span=dict(x0=SPAN0, x1=SPAN1, pivot=g((SPAN1, 0, -0.22)), names=SPAN_NAMES),
        door=dict(x=door_x - 0.15, width=round(DOOR_E['size'][0], 3), height=round(DOOR_E['size'][1], 3)),
        button=g(BTN), posts=[round(x, 4) for x in POSTS], panels=[round(x, 4) for x in PX],
        pebble=g(s_out['pebble'] if isinstance(s_out['pebble'], (list, tuple)) else structure.PEBBLE),
        bolt=g(s_out['bolt_top']), crack=[g(p) for p in s_out['crack_path'][:64]] if s_out.get('crack_path') else [],
        rail=dict(y=round(s_out['rail_height'], 3), z=round(1.445, 3)),
        strip=dict(p0=g(s_out['lamps'][0]['p0']), p1=g(s_out['lamps'][0]['p1'])),
        landings=dict(west=[g(L0['centre']), L0['size']], east=[g(L1['centre']), L1['size']]),
        lights=[dict(name=f'lamp_{i}', type='POINT', pos=g(((Vector(l['p0']) + Vector(l['p1'])) / 2 + Vector((0, 0, -0.25)))[:]), dir=[0, -1, 0],
                     color=list(COOL), watts=34.0) for i, l in enumerate(s_out['lamps'])]
             + [dict(name='door_warm', type='POINT', pos=g((door_x - 0.6, 0, 2.4)), dir=[0, -1, 0], color=[1.0, 0.55, 0.25], watts=70.0)],
        sky='sky.jpg',
        look=dict(exposure=1.0, env=0.7, fog=dict(color=[0.025, 0.035, 0.05], density=0.02),
                  post=dict(bloom=0.55, bloomRadius=0.6, bloomThreshold=0.85, black=0.0, vignette=0.5, saturation=1.0, cool=0.8)),
    )
    with open(os.path.join(OUT, 'room.json'), 'w') as f:
        json.dump(data, f, indent=1)
    log('room.json')
log('done')
