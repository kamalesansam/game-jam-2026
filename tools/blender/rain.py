"""Make the rain textures the game uses, in Blender. Usage:
   Blender --background --factory-startup --python tools/blender/rain.py -- [beads] [runs] [streaks] [splash]
With no names it makes all four. Writes to public/rooms/kitchen/:
   rain_beads.png    still beads on the glass, 0.4 m square tile. RGB is the surface normal, A is water cover.
   rain_runs.png     drops running down the glass, 32 frames of a 0.25 x 0.5 m tile, 8 across and 4 down.
                     RGB is the normal, A is water cover. Loops after the last frame.
   rain_streaks.png  eight falling drops, motion-blurred over 1/50 s and back-lit in Cycles, 64 x 512 each.
   rain_splash.png   one drop hitting a wet ledge, 8 frames of 128 x 128, rendered in Cycles.
Normal maps come from real geometry (spherical caps and metaballs that merge like water), drawn with
an emission shader that writes the normal straight out, so the game refracts light through true drop shapes.
"""
import bpy, math, os, random, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import ROOT, reset  # noqa

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
WANT = set(argv) or {'beads', 'runs', 'streaks', 'splash'}
OUT = os.path.join(ROOT, 'public', 'rooms', 'kitchen')
WORK = os.path.join(ROOT, 'assets-src', 'bake', 'rain')
os.makedirs(OUT, exist_ok=True); os.makedirs(WORK, exist_ok=True)
TAU = math.tau


# ---------------------------------------------------------------- shared
def normal_material():
    """Emission that writes the world normal as colour, 0..1. With the Raw view this lands in the PNG unchanged."""
    m = bpy.data.materials.new('normal_out'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY_ADD'
    mul.inputs[1].default_value = (0.5, 0.5, 0.5); mul.inputs[2].default_value = (0.5, 0.5, 0.5)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 1.0
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(geo.outputs['Normal'], mul.inputs[0]); nt.links.new(mul.outputs['Vector'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return m


def ortho_top(scene, w_m, h_m, px_w, px_h, cx=0.0, cy=0.0):
    cam_data = bpy.data.cameras.new('top'); cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(w_m, h_m); cam_data.sensor_fit = 'AUTO'
    cam = bpy.data.objects.new('top', cam_data); scene.collection.objects.link(cam)
    cam.location = (cx, cy, 1.0); cam.rotation_euler = (0, 0, 0)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = px_w, px_h
    scene.render.resolution_percentage = 100
    return cam


def normal_render_setup(scene):
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Raw'
    scene.view_settings.look = 'None'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    try:
        scene.eevee.taa_render_samples = 16
    except AttributeError:
        pass
    scene.render.filter_size = 1.2
    w = bpy.data.worlds.new('none'); scene.world = w


def render_to(scene, path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def atlas(frames, cols, out_path, normalize=False):
    """Lay rendered frames out left to right, top to bottom, in one PNG. normalize stretches the alpha so its peak is 1."""
    imgs = [bpy.data.images.load(f) for f in frames]
    fw, fh = imgs[0].size
    rows = math.ceil(len(imgs) / cols)
    W, H = fw * cols, fh * rows
    big = [0.0] * (W * H * 4)
    for i, im in enumerate(imgs):
        px = list(im.pixels)
        c, r = i % cols, i // cols
        x0 = c * fw; y0 = (rows - 1 - r) * fh   # Blender pixels start bottom left
        for y in range(fh):
            src = y * fw * 4; dst = ((y0 + y) * W + x0) * 4
            big[dst:dst + fw * 4] = px[src:src + fw * 4]
    if normalize:   # a falling drop covers a few pixels for a fiftieth of a second, so its smear is faint: keep the shape, lift the level
        peak = max(big[3::4]) or 1.0
        big[3::4] = [min(a / peak, 1.0) for a in big[3::4]]
    out = bpy.data.images.new('atlas', W, H, alpha=True)
    out.colorspace_settings.name = 'Non-Color'
    out.pixels = big
    out.filepath_raw = out_path; out.file_format = 'PNG'
    out.save()
    for im in imgs: bpy.data.images.remove(im)
    print('wrote', out_path, W, H)


def _sphere(u, v):
    """A unit UV sphere as plain lists, so thousands of copies build in one from_pydata call."""
    verts = [(0, 0, 1)]
    for i in range(1, v):
        th = math.pi * i / v
        for j in range(u):
            ph = TAU * j / u
            verts.append((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)))
    verts.append((0, 0, -1))
    faces = [(0, 1 + (j + 1) % u, 1 + j) for j in range(u)]
    for i in range(v - 2):
        r0, r1 = 1 + i * u, 1 + (i + 1) * u
        faces += [(r0 + j, r0 + (j + 1) % u, r1 + (j + 1) % u, r1 + j) for j in range(u)]
    last = len(verts) - 1; r0 = 1 + (v - 2) * u
    faces += [(r0 + j, r0 + (j + 1) % u, last) for j in range(u)]
    return verts, faces


def cap_mesh(name, beads, mat):
    """Many sessile drops in one mesh: oblate spheres, flatter and sagging lower the bigger they are."""
    big, small = _sphere(24, 12), _sphere(12, 6)
    V, F = [], []
    for (x, y, r) in beads:
        sv, sf = big if r > 0.0012 else small
        flat = 0.55 - min(r / 0.006, 1.0) * 0.25
        base = len(V)
        for (vx, vy, vz) in sv:
            sag = (1.0 - vz) * 0.12 * min(r / 0.004, 1.0)   # gravity pulls the bottom of a big bead down a little
            V.append((x + vx * r, y + vy * r * 1.08 - sag * r, vz * r * flat))
        F += [tuple(base + k for k in f) for f in sf]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def wrap_copies(x, y, r, w, h):
    """A bead near a tile edge is drawn again on the far side, so the tile repeats without seams."""
    out = [(x, y)]
    for dx in (-w, 0, w):
        for dy in (-h, 0, h):
            if dx == 0 and dy == 0: continue
            nx, ny = x + dx, y + dy
            if -w / 2 - r < nx < w / 2 + r and -h / 2 - r < ny < h / 2 + r:
                out.append((nx, ny))
    return out


# ---------------------------------------------------------------- 1. still beads
def make_beads():
    scene = reset(); normal_render_setup(scene)
    mat = normal_material()
    T = 0.4
    random.seed(11)
    beads = []
    # sizes follow rain on glass: very many mist specks, fewer small beads, a few big ones; no two overlap
    taken = []
    CELL = 0.01
    grid = {}   # cell -> beads, so each test only looks at its neighbours
    def free(x, y, r):
        gx, gy = int(math.floor(x / CELL)), int(math.floor(y / CELL))
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for (ox, oy, orr) in grid.get((gx + i, gy + j), ()):
                    if (ox - x) ** 2 + (oy - y) ** 2 < (orr + r + 0.0003) ** 2: return False
        return True
    def add(x, y, r):
        for cx, cy in wrap_copies(x, y, r, T, T):
            grid.setdefault((int(math.floor(cx / CELL)), int(math.floor(cy / CELL))), []).append((cx, cy, r))
    for count, rmin, rmax in [(70, 0.0022, 0.0042), (700, 0.0009, 0.0021), (5200, 0.00022, 0.0008)]:
        n = 0; tries = 0
        while n < count and tries < count * 30:
            tries += 1
            r = rmin + (rmax - rmin) * random.random() ** 2
            x, y = random.uniform(-T / 2, T / 2), random.uniform(-T / 2, T / 2)
            # check against the copies too, so wrapped beads never overlap
            if all(free(cx, cy, r) for cx, cy in wrap_copies(x, y, r, T, T)):
                taken.append((x, y, r)); add(x, y, r); n += 1
                for cx, cy in wrap_copies(x, y, r, T, T): beads.append((cx, cy, r))
    cap_mesh('beads', beads, mat)
    ortho_top(scene, T, T, 1024, 1024)
    render_to(scene, os.path.join(OUT, 'rain_beads.png'))
    print('beads', len(taken))


# ---------------------------------------------------------------- 2. running drops (metaballs, so the trail and the drop merge)
def make_runs():
    scene = reset(); normal_render_setup(scene)
    mat = normal_material()
    TW, TH = 0.25, 0.5
    FR = 32
    random.seed(5)
    mb = bpy.data.metaballs.new('runs')
    MS = 100.0   # Blender's metaball grid stops at 5 mm, so the drops are built 100 times larger and the object shrunk back
    mb.resolution = 0.12; mb.render_resolution = 0.05; mb.threshold = 0.6
    mb.materials.append(mat)
    ob = bpy.data.objects.new('runs', mb); scene.collection.objects.link(ob); ob.scale = (1 / MS,) * 3
    # each drop follows a fixed wobbling path, so its trail lies where it went. It stalls and lurches:
    # the phase is t + a*sin, which keeps moving forward but bunches up, the way a drop sticks then lets go.
    drops = []
    for i in range(7):
        drops.append(dict(
            x0=random.uniform(-TW / 2, TW / 2), y0=random.uniform(0, TH), r=random.uniform(0.0028, 0.0045),
            laps=random.choice([1, 1, 2]), a=random.uniform(0.45, 0.85), ph=random.random(),
            wob=[(random.uniform(-0.006, 0.006), random.uniform(6, 30), random.uniform(0, TAU)) for _ in range(3)],
            beads=[random.random() for _ in range(int(random.uniform(6, 14)))]))

    def path_x(d, y):
        return d['x0'] + sum(a * math.sin(f * y + p) for a, f, p in d['wob'])

    def head(d, t):    # distance travelled down the tile, in tile heights, at loop time t in 0..1
        u = t + d['ph']
        return d['laps'] * (u + d['a'] * math.sin(TAU * u) / TAU)

    frames = []
    cam = ortho_top(scene, TW, TH, 256, 512)
    for f in range(FR):
        t = f / FR
        for el in list(mb.elements): mb.elements.remove(el)
        def ball(x, y, r, flat=0.45):
            for cx, cy in wrap_copies(x, y, r * 2.5, TW, TH):
                e = mb.elements.new(); e.type = 'ELLIPSOID'; e.co = (cx * MS, cy * MS, 0.0)
                e.radius = r * 2.0 * MS; e.size_x = 1.0; e.size_y = 1.1; e.size_z = flat
        for d in drops:
            h = head(d, t)
            yh = TH / 2 - (h % 1.0) * TH                     # head position, wrapped into the tile
            ball(path_x(d, yh), yh, d['r'], 0.5)             # the drop itself
            # the trail: a thin wet line above the head, drying out the further back it is
            n = 110
            for k in range(1, n):
                back = k / n * 0.34                            # up to a third of the tile of trail, close enough to merge
                y = yh + back * TH
                y = (y + TH / 2) % TH - TH / 2
                w = d['r'] * (0.5 - 0.36 * back / 0.34)
                ball(path_x(d, y), y, w, 0.3)
            # beads left behind on the path, which shrink away before the drop comes round again
            for s in d['beads']:
                age = (h - s) % 1.0 / d['laps']              # how long ago the head passed this bead, as a share of the loop
                if age > 0.75: continue
                y = TH / 2 - (s % 1.0) * TH
                r = d['r'] * 0.38 * (1 - age / 0.75) ** 0.5 * (0.6 + 0.4 * ((s * 97) % 1))
                if r > 0.0004: ball(path_x(d, y) + (s * 13 % 1 - 0.5) * 0.002, y, r, 0.5)
        p = os.path.join(WORK, f'run_{f:02d}.png'); frames.append(p)
        render_to(scene, p)
    atlas(frames, 8, os.path.join(OUT, 'rain_runs.png'))


# ---------------------------------------------------------------- 3. falling drops, motion-blurred, in Cycles
def cycles(scene, w, h, spp):
    scene.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        scene.cycles.device = 'GPU'
    except Exception:
        pass
    scene.cycles.samples = spp; scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
    scene.cycles.max_bounces = 16; scene.cycles.transmission_bounces = 16; scene.cycles.glossy_bounces = 8
    w = bpy.data.worlds.new('night'); w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.02, 0.03, 0.06, 1); bg.inputs['Strength'].default_value = 1.0
    scene.world = w


def water(name='water'):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Transmission Weight'].default_value = 1.0; b.inputs['Roughness'].default_value = 0.0
    b.inputs['IOR'].default_value = 1.333; b.inputs['Base Color'].default_value = (1, 1, 1, 1)
    return m


def area(name, loc, rot, size, energy, color):
    d = bpy.data.lights.new(name, 'AREA'); d.size = size; d.energy = energy; d.color = color
    o = bpy.data.objects.new(name, d); o.location = loc; o.rotation_euler = rot
    bpy.context.scene.collection.objects.link(o)
    return o


def make_streaks():
    scene = reset(); cycles(scene, 64, 512, 128)
    W = water()
    # back light (the street lamps), a cool fill from the sky, and the warm kitchen from the front
    area('back', (0, 0.0, -1.5), (math.pi, 0, 0), 2.0, 900, (1.0, 0.78, 0.5))
    area('sky', (0.8, 0.6, 0.6), (math.radians(-40), math.radians(50), 0), 1.0, 150, (0.45, 0.6, 1.0))
    area('room', (-0.6, -0.4, 1.0), (math.radians(20), math.radians(-30), 0), 1.0, 60, (1.0, 0.55, 0.25))
    # dark backdrop card behind, so the refracted light inside the drop has something to bend
    cam_data = bpy.data.cameras.new('c'); cam_data.type = 'ORTHO'; cam_data.ortho_scale = 0.24
    cam = bpy.data.objects.new('c', cam_data); scene.collection.objects.link(cam)
    cam.location = (0, 0, 1.0); scene.camera = cam
    scene.render.use_motion_blur = True; scene.render.motion_blur_shutter = 1.0
    scene.render.motion_blur_position = 'START'   # the exposure opens as the drop enters, so it smears end to end
    scene.render.fps = 50
    random.seed(3)
    frames = []
    for i in range(8):
        for o in [o for o in bpy.data.objects if o.name.startswith('drop')]: bpy.data.objects.remove(o)
        r = random.uniform(0.0011, 0.0024)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r)
        o = bpy.context.active_object; o.name = 'drop'; o.data.materials.append(W)
        bpy.ops.object.shade_smooth()
        o.scale = (1.0, 1.0 - 0.18 * (r / 0.0024), 1.0)    # big drops flatten as they fall
        v = 7.0 + 2.5 * (r / 0.0024)                       # terminal speed, m/s
        drift = random.uniform(-0.15, 0.15)
        # one 1/50 s exposure, straight down the frame
        o.location = (0, 0.09, 0); o.keyframe_insert('location', frame=1)
        o.location = (drift * 0.02, 0.09 - v / 50.0, 0); o.keyframe_insert('location', frame=2)
        for fc in o.animation_data.action.fcurves if hasattr(o.animation_data.action, 'fcurves') else []:
            for k in fc.keyframe_points: k.interpolation = 'LINEAR'
        scene.frame_set(1)
        p = os.path.join(WORK, f'streak_{i}.png'); frames.append(p)
        render_to(scene, p)
    atlas(frames, 8, os.path.join(OUT, 'rain_streaks.png'), normalize=True)


# ---------------------------------------------------------------- 4. a drop landing on a wet ledge
def make_splash():
    scene = reset(); cycles(scene, 128, 128, 96)
    W = water()
    area('back', (0, -0.3, 0.12), (math.radians(-75), 0, 0), 0.4, 60, (1.0, 0.75, 0.45))
    area('sky', (0.2, 0.2, 0.4), (math.radians(-30), math.radians(30), 0), 0.6, 20, (0.45, 0.6, 1.0))
    cam_data = bpy.data.cameras.new('c'); cam_data.type = 'ORTHO'; cam_data.ortho_scale = 0.05
    cam = bpy.data.objects.new('c', cam_data); scene.collection.objects.link(cam)
    cam.location = (0, 0.4, 0.012); cam.rotation_euler = (math.radians(90), 0, math.radians(180))
    scene.camera = cam
    MS = 100.0   # see make_runs
    mb = bpy.data.metaballs.new('splash'); mb.render_resolution = 0.025; mb.resolution = 0.06; mb.threshold = 0.6
    mb.materials.append(W)
    ob = bpy.data.objects.new('splash', mb); scene.collection.objects.link(ob); ob.scale = (1 / MS,) * 3
    def el(co, radius, kind='BALL'):
        e = mb.elements.new(); e.type = kind; e.co = tuple(c * MS for c in co); e.radius = radius * MS
        return e
    random.seed(9)
    jets = [(TAU * k / 14 + random.uniform(-0.15, 0.15), random.uniform(0.35, 0.6), random.uniform(0.7, 1.2)) for k in range(14)]
    frames = []
    for f in range(8):
        t = (f + 0.5) / 8 * 0.06    # 60 ms, the whole life of a splash
        for old in list(mb.elements): mb.elements.remove(old)
        # the crown: a ring rising and spreading, thinning as it goes
        ring_r = 0.002 + 0.09 * t ** 0.6
        ring_h = max(0.0, 0.006 * math.sin(math.pi * min(t / 0.045, 1)))
        for k in range(72):
            a = TAU * k / 72
            e = el((ring_r * math.cos(a), ring_r * math.sin(a), ring_h * 0.5), 0.0021 * (1 - t / 0.07), 'ELLIPSOID'); e.size_z = 1.8 * (1 - t / 0.08); e.size_x = e.size_y = 0.6
        # droplets flung off the rim on ballistic paths
        for a, up, sp in jets:
            vx, vz = sp * 0.6, up * 1.3
            px = (ring_r + vx * t * 0.3); pz = ring_h + vz * t - 4.9 * t * t
            if pz < 0: continue
            el((px * math.cos(a), px * math.sin(a), pz), 0.0012 * (1 - t / 0.09))
        # the dimple in the water film where it landed
        e = el((0, 0, -0.001), 0.004 * (1 - t / 0.06) + 0.0005, 'ELLIPSOID'); e.size_z = 0.3
        p = os.path.join(WORK, f'splash_{f}.png'); frames.append(p)
        render_to(scene, p)
    atlas(frames, 8, os.path.join(OUT, 'rain_splash.png'))


for name, fn in [('beads', make_beads), ('runs', make_runs), ('streaks', make_streaks), ('splash', make_splash)]:
    if name in WANT:
        fn()
