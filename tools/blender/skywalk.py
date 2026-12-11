"""The glass skywalk, rebuilt from the owner's reference pack (map "00 Glass Skywalk"). The director: it assembles the parts,
lights them, adds the haze and the rain, places the cameras and renders one frame.

  Blender --background --factory-startup --python tools/blender/skywalk.py -- <out.png> [w h samples] [options]

  --cam hero|lobby|span|wide   hero: the look reference's own view, low at the west threshold. lobby: the home screen's 21:9 backdrop.
  --fast                       thinner rain and lighter geometry, for previews
  --lead <file.blend>          append the posed lead (collection LEAD, Empty LEAD_ROOT at the origin, facing -Y) and stand it on the lobby mark
  --lead-yaw <deg>             turn the lead about its feet, on top of facing the camera
  --json <file>                write where the lead and the camera land on screen (fractions of the frame, y from the top)
  --crack <0..1>               how far the hairline crack has run from the bolt (default 1, as in the look reference)
  --exposure <stops>           film exposure (default 0)
  --no-rain                    skip the rain (faster look-dev)
  --save <file.blend>          also save the assembled scene

Parts: skywalk_structure.py (the span), skywalk_ends.py (the landings and towers), skywalk_world.py (city, sky, rain).
Measurements shared by all: skywalk_common.py. The look targets: assets-src/bake/skywalk/brief/look-brief.md.
"""
import bpy, json, math, os, sys, time
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
import skywalk_structure as structure  # noqa: E402
import skywalk_ends as ends  # noqa: E402
import skywalk_world as world  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(lib.ROOT, 'assets-src', 'bake', 'skywalk', 'director', 'skywalk.png')
nums = [int(a) for a in argv[1:4] if a.isdigit()]
RW, RH, SPP = nums if len(nums) == 3 else (1280, 720, 64)
CAM = opt('--cam', 'hero')
FAST = '--fast' in argv
LEAD = opt('--lead')
T0 = time.time()

# ---------------------------------------------------------------- assemble (step 1 to 4 live in the parts)
scene = lib.reset()
ctx = dict(fast=FAST, crack=float(opt('--crack', 1.0)), crack_glow=float(opt('--crack-glow', 0.5)), seed=11)
info = {}
s_out = structure.build(ctx)
e_out = ends.build(ctx)
w_out = world.build(ctx)
info.update(glazing=s_out['glazing'], floor_panes=s_out['floor_panes'], lamps=s_out['lamps'], floor_areas=e_out['floor_areas'])
print('TIMING parts %.1f' % (time.time() - T0), flush=True)

# ---------------------------------------------------------------- the lead, on the lobby mark (before the rain, so drops stay off them)
LEAD_POS = Vector((-1.0, -0.6, 0.0))
LOBBY_CAM = Vector((-5.0, 0.3, 0.95))    # in the west portal, 4.1 m from the lead, so the span recedes behind them
LOBBY_FOV = 40.0
lead_objs = []
if LEAD and os.path.exists(LEAD):
    before = set(bpy.data.objects)
    if LEAD.endswith('.blend'):
        bpy.ops.wm.append(directory=LEAD + '/Collection/', filename='LEAD')
    else:
        bpy.ops.import_scene.gltf(filepath=LEAD)
    lead_objs = [o for o in bpy.data.objects if o not in before]
    anchor = lib.link(bpy.data.objects.new('AVATAR_ANCHOR', None))
    to_cam = math.atan2(LOBBY_CAM.y - LEAD_POS.y, LOBBY_CAM.x - LEAD_POS.x)
    anchor.location = LEAD_POS
    anchor.rotation_euler = (0, 0, to_cam + math.pi / 2 + math.radians(float(opt('--lead-yaw', 0.0))))   # local -Y faces the camera
    for o in lead_objs:
        if o.parent is None:
            o.parent = anchor

# ---------------------------------------------------------------- rain (step 7)
frame = 1
if '--no-rain' not in argv:
    r = world.rain(ctx, info)
    frame = int(r.get('frame', 1))
    if r.get('step'):
        for f in range(1, frame + 1):
            scene.frame_set(f)
    scene.frame_set(frame)
print('TIMING rain %.1f' % (time.time() - T0), flush=True)

# ---------------------------------------------------------------- lighting (step 5): cold lamps overhead, warm tower doors, the city as ambient
COOL = tuple(s_out.get('lamp_color', (0.62, 0.82, 1.0)))
LAMP_W = float(opt('--lamp-w', 6.0))      # watts per metre of tube
END_K = float(opt('--end-k', 0.2))       # scale on the landing and door fixtures
for i, l in enumerate(s_out['lamps']):
    p0, p1 = Vector(l['p0']), Vector(l['p1'])
    d = Vector(l.get('dir', (0, 0, -1))).normalized()
    length = (p1 - p0).length
    o = lib.light(f'lamp_{i}', 'AREA', (p0 + p1) / 2 + d * 0.03, LAMP_W * length, COOL, target=(p0 + p1) / 2 + d, shape='RECTANGLE', size=0.06, size_y=length)
    axis = (p1 - p0).normalized()
    o.rotation_euler = d.to_track_quat('-Z', 'Y' if abs(axis.y) > abs(axis.x) else 'X').to_euler()
    o.visible_camera = False
for i, l in enumerate(e_out['lights']):
    n = Vector(l['normal']); p = Vector(l['pos']) + n * 0.03
    if l['kind'] == 'down':
        lib.light(f'end_{i}', 'SPOT', p, 120 * END_K, l['color'], target=p + n, spot_size=math.radians(110), spot_blend=0.6, shadow_soft_size=0.05).visible_camera = False
    elif l['kind'] in ('strip', 'door'):
        a, b = l['size']
        o = lib.light(f'end_{i}', 'AREA', p, 26 * max(a, b) * END_K, l['color'], target=p + n, shape='RECTANGLE', size=min(a, b), size_y=max(a, b))
        if abs(n.z) > 0.9: o.rotation_euler = (0, 0, math.pi / 2)
        o.visible_camera = False
if lead_objs:
    # the person is lit by the lamp row above and in front of them; this stands for its spill on the face, linked to nothing else
    key = lib.light('lead_key', 'AREA', LEAD_POS + Vector((-1.6, 0.3, 2.6)), 230, COOL, target=LEAD_POS + Vector((0, 0, 1.55)), shape="RECTANGLE", size=1.2, size_y=0.3)
    key.visible_camera = False
    rim = lib.light('lead_rim', 'AREA', LEAD_POS + Vector((2.2, 0.6, 1.9)), 90, (1.0, 0.55, 0.25), target=LEAD_POS + Vector((0, 0, 1.3)), shape='RECTANGLE', size=0.6, size_y=1.2)
    rim.visible_camera = False

# ---------------------------------------------------------------- haze (step 6): thin inside so the lamps and rain read, the world part hazes the city
lib.fog('haze_in', (-7.0, -1.75, 0.0), (7.0, 1.75, 3.5), density=float(opt('--fog', 0.003)), anisotropy=0.6, color=(0.82, 0.9, 1.0))

# ---------------------------------------------------------------- cameras
def lobby_camera():
    """Level, 40 degrees tall, 21:9, with the lead's feet at 0.88 of the frame height and its centre at 0.76 across."""
    to_lead = (LEAD_POS - LOBBY_CAM); to_lead.z = 0
    yaw_lead = math.atan2(to_lead.y, to_lead.x)
    half_w = math.tan(math.radians(LOBBY_FOV / 2)) * 21 / 9
    yaw = yaw_lead + math.atan((0.76 - 0.5) * 2 * half_w)     # turn left so the lead sits right of centre
    look = LOBBY_CAM + Vector((math.cos(yaw), math.sin(yaw), 0)) * 10
    return lib.camera('cam_lobby', tuple(LOBBY_CAM), tuple(look), LOBBY_FOV, fstop=2.8, focus=tuple(LEAD_POS + Vector((0, 0, 1.6))))


CAMS = {
    # the look reference's view: low, just onto the glass past the west portal, the bolt and pebble close in front
    'hero': lambda: lib.camera('cam_hero', (-4.56, -0.95, 0.27), (4.0, 3.2, 0.05), 52, fstop=16, focus=(-2.8, 0.4, 0.18)),
    'lobby': lobby_camera,
    'span': lambda: lib.camera('cam_span', (-1.6, -0.55, 1.25), (4.6, 0.15, 1.6), 52, fstop=4, focus=(6.5, 0, 1.5)),
    'wide': lambda: lib.camera('cam_wide', (0.0, -24.0, 3.0), (0.0, 0.0, 0.8), 58),
}
cam = CAMS[CAM]()
if CAM == 'lobby':
    RW, RH = (RW, round(RW * 9 / 21)) if RH * 21 / 9 != RW else (RW, RH)

# ---------------------------------------------------------------- render (step 8: the film look; glow and grain come from the denoised Cycles frame and AgX)
lib.setup_cycles(scene, RW, RH, SPP, exposure=float(opt('--exposure', 0.0)), look='AgX - Punchy')
scene.render.use_motion_blur = True
if '--cpu' in argv:   # heavy leads (large textures) can run the GPU out of memory
    scene.cycles.device = 'CPU'
try:   # the night is blue: balance white for a warmer light than daylight, so the cool sources read cold and the warm ones stay small
    scene.view_settings.use_white_balance = True
    scene.view_settings.white_balance_temperature = float(opt('--wb', 5000))
except Exception as e:
    print('white balance not set:', e)
scene.render.motion_blur_shutter = 0.5
scene.render.image_settings.file_format = 'PNG' if OUT.lower().endswith('.png') else 'JPEG'
scene.camera = cam
if opt('--json') and lead_objs:
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in lead_objs:
        if o.type == 'MESH':
            e = o.evaluated_get(dg); me = e.to_mesh(); step = max(1, len(me.vertices) // 3000)
            pts += [e.matrix_world @ me.vertices[i].co for i in range(0, len(me.vertices), step)]; e.to_mesh_clear()
    uv = [world_to_camera_view(scene, cam, p) for p in pts]
    xs, ys = [u.x for u in uv], [1 - u.y for u in uv]
    data = dict(frame=[RW, RH], camera=dict(pos=list(cam.location), rot_deg=[math.degrees(a) for a in cam.rotation_euler], fov_y_deg=LOBBY_FOV if CAM == 'lobby' else None),
                lead=dict(box=[round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4)], x=round((min(xs) + max(xs)) / 2, 4),
                          head=round(min(ys), 4), feet=round(max(ys), 4), height_m=round(max(p.z for p in pts) - min(p.z for p in pts), 3)))
    json.dump(data, open(opt('--json'), 'w'), indent=1)
    print('MEASURE', json.dumps(data['lead']), flush=True)
if opt('--save'):
    bpy.ops.wm.save_as_mainfile(filepath=opt('--save'))
print('TIMING before render %.1f' % (time.time() - T0), flush=True)
lib.render(scene, cam, OUT)
print('TIMING done %.1f' % (time.time() - T0), flush=True)
