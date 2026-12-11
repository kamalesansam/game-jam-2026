"""The pointer for By a Thread: a hollow arrow-head of polished silver, built, lit and rendered here.

  Blender --background --factory-startup --python tools/blender/cursor.py -- <out_dir> [work_dir] [name=value ...]

<out_dir> (public/cursor) gets arrow, arrow-hot and text, each as -32.png and -64.png.
[work_dir] (default assets-src/bake/cursor) gets the 512 px masters and cursor.json: hotspots and measured bounds.
[name=value] changes one entry of P below for one run, for tuning: band=3.3 lean=24 filter=catrom

Every length is in pixels of the 32 px image, with x to the right and y down as in the image. That puts the
tip of the arrow on an exact point of the grid: (tip_x, tip_y) at 32 px is twice that at 64 px, so one CSS
hotspot serves both sizes.

The shape is the owner's reference by measurement (lean, spread, notch), not by its pixels: an arrow-head
outline, extruded, with a narrow chamfer outside and a wide one into the hollow. It lies on a thin dark plate
that shows all round as the rim, an even width with rounded corners, so the hotspot sits one rim from the
silver tip and not out on a spike. The band is a little wider than the reference's large picture, as its own
true-size set is, because at 32 px each tone of the bevel needs about a pixel.

The camera looks straight down, so each flat face mirrors one patch of what is above it. That is how the
light is set: a dome that is a strong light on the upper left and a soft fill elsewhere, and a card overhead.
"""
import bpy, bmesh, json, math, os, struct, sys, zlib
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CANVAS = 32          # the image, in its own pixels
SIZES = (32, 64)     # what ships: 1x and 2x
MASTER = 512         # what is rendered
U = 0.01             # metres per pixel in the scene
DARK = '#14151a'     # --dark in src/style.css: the rim
ACCENT = '#d8392b'   # --accent in src/style.css: the core of arrow-hot

P = dict(
    samples=256, filter='box',
    only='',                     # one name, to render just that cursor: only=text
    # the arrow
    tip_x=2.0, tip_y=2.0,        # the hotspot: the foremost point of the rim, one rim ahead of the silver tip
    lean=30.0,                   # degrees the axis leans to the right of straight down
    length=25.0,                 # the silver, from its tip to the line through its two wing tips
    spread=0.426,                # half the distance between the wing tips, over the length
    notch=0.82,                  # where the notch sits along the axis, over the length
    rim=1.0,                     # dark rim outside the silver
    band=3.1,                    # the silver, edge to hollow
    rim_in=0.25,                 # dark rim inside the hollow
    out_w=0.6, out_deg=28.0,     # outer chamfer: width seen from above, slope
    in_w=0.95, in_deg=38.0,      # inner chamfer: wider and steeper, so it mirrors the low, dim part of the dome
    top=1.5, plate=0.25,         # heights of the silver and of the dark plate
    core_gap=0.25,               # arrow-hot: how far the red core stays from the silver
    # the text bar, rim included: its middle column of pixels is the hotspot
    bar_x=14.0, bar_y=6.0, bar_w=5.0, bar_h=20.0, bar_cham=1.0,
    # the metal and the light
    rough=0.2,
    key_az=120.0,                # where the strong light comes from: 120 degrees round from +x is up and to the left
    dome=4.0,                    # the dome at its brightest, facing the key
    card_az=150.0,               # the sheen along the top runs from this side...
    card_hi=0.82, card_lo=0.26,  # ...at this brightness, down to this on the far side
)


# ---------------------------------------------------------------- geometry
def world(x, y):
    """An image point, in 32 px pixels, as a scene point on the ground plane."""
    return Vector((x - CANVAS / 2, CANVAS / 2 - y))


def ccw(poly):
    """The same polygon, counter-clockwise, still starting at its first point."""
    area = sum(a.x * b.y - b.x * a.y for a, b in zip(poly, poly[1:] + poly[:1]))
    return poly if area > 0 else [poly[0]] + poly[:0:-1]


def corners(poly):
    """For each corner of a counter-clockwise polygon: the point and the inward normals of the edges before and after."""
    for i, p in enumerate(poly):
        e0 = (p - poly[i - 1]).normalized(); e1 = (poly[(i + 1) % len(poly)] - p).normalized()
        yield p, Vector((-e0.y, e0.x)), Vector((-e1.y, e1.x))


def inset(poly, d):
    """Move every edge inward by d. Corners stay sharp."""
    return [p + (n0 + n1) * (d / (1 + n0.dot(n1))) for p, n0, n1 in corners(poly)]


def outset_round(poly, d, steps=6):
    """Move every edge outward by d, turning round each corner that sticks out: an outline of even width."""
    out = []
    for p, n0, n1 in corners(poly):
        if n0.x * n1.y - n0.y * n1.x > 0:
            a0 = math.atan2(-n0.y, -n0.x); sweep = (math.atan2(-n1.y, -n1.x) - a0) % (2 * math.pi)
            out += [p + d * Vector((math.cos(a0 + sweep * k / steps), math.sin(a0 + sweep * k / steps))) for k in range(steps + 1)]
        else:
            out.append(p - (n0 + n1) * (d / (1 + n0.dot(n1))))
    return out


def finish(name, bm, mat):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def loft(name, outline, profile, mat, hollow):
    """The bevelled metal: one outline and a profile of (inset, height) pairs walked from the outside in.
    hollow: the last ring joins back to the first, underneath, and the middle stays open.
    Otherwise both ends are capped, split along the 0-2 diagonal."""
    bm = bmesh.new()
    rings = [[bm.verts.new((q.x * U, q.y * U, z * U)) for q in inset(outline, d)] for d, z in profile]
    n = len(outline)
    for a, b in zip(rings, rings[1:] + (rings[:1] if hollow else [])):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if not hollow:
        for r in (rings[0], rings[-1]):
            bm.faces.new((r[0], r[1], r[2])); bm.faces.new((r[0], r[2], r[3]))
    return finish(name, bm, mat)


def slab(name, outer, holes, height, mat):
    """A flat plate of any outline, with holes, from the ground up to height."""
    loops = [outer] + holes
    pts = [p for loop in loops for p in loop]
    bm = bmesh.new()
    lo = [bm.verts.new((p.x * U, p.y * U, 0)) for p in pts]; hi = [bm.verts.new((p.x * U, p.y * U, height * U)) for p in pts]
    for a, b, c in tessellate_polygon([[p.to_3d() for p in loop] for loop in loops]):
        bm.faces.new((hi[a], hi[b], hi[c])); bm.faces.new((lo[c], lo[b], lo[a]))
    start = 0
    for loop in loops:
        for i in range(len(loop)):
            j, k = start + i, start + (i + 1) % len(loop)
            bm.faces.new((lo[j], lo[k], hi[k], hi[j]))
        start += len(loop)
    return finish(name, bm, mat)


def arrow_outline():
    """The silver's own outline: tip, right wing, notch, left wing."""
    a = math.radians(P['lean']); L = P['length']
    along = Vector((math.sin(a), math.cos(a))); across = Vector((math.cos(a), -math.sin(a)))
    t = Vector((P['tip_x'], P['tip_y'])) + along * P['rim']
    pts = [t, t + along * L + across * L * P['spread'], t + along * L * P['notch'], t + along * L - across * L * P['spread']]
    return ccw([world(p.x, p.y) for p in pts])


def bar_outline():
    x, y, w, h, r = P['bar_x'], P['bar_y'], P['bar_w'], P['bar_h'], P['rim']
    return ccw([world(x + r, y + r), world(x + w - r, y + r), world(x + w - r, y + h - r), world(x + r, y + h - r)])


# ---------------------------------------------------------------- materials and light
def linear(hex_):
    """#rrggbb as the scene-linear colour that the Standard view shows as exactly that hex."""
    v = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


def nodes(datablock):
    nt = datablock.node_tree
    if nt is None:   # before Blender 5 a new material or world has no tree until asked
        datablock.use_nodes = True; nt = datablock.node_tree
    nt.nodes.clear()
    return nt, (lambda kind: nt.nodes.new(kind)), nt.links.new


def silver():
    m = bpy.data.materials.new('silver'); nt, new, link = nodes(m)
    b = new('ShaderNodeBsdfPrincipled'); out = new('ShaderNodeOutputMaterial')
    b.inputs['Base Color'].default_value = (0.95, 0.95, 0.96, 1)
    b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = P['rough']
    link(b.outputs['BSDF'], out.inputs['Surface'])
    return m


def flat(name, hex_):
    """One exact colour, whatever the light does: the rim and the core are graphic, not metal."""
    m = bpy.data.materials.new(name); nt, new, link = nodes(m)
    e = new('ShaderNodeEmission'); out = new('ShaderNodeOutputMaterial')
    e.inputs['Color'].default_value = (*linear(hex_), 1); e.inputs['Strength'].default_value = 1.0
    link(e.outputs['Emission'], out.inputs['Surface'])
    return m


def compass(deg):
    return Vector((math.cos(math.radians(deg)), math.sin(math.radians(deg)), 0))


def ramp(new, link, value, stops):
    """A colour ramp over 0..1 with grey stops [(position, grey)]."""
    r = new('ShaderNodeValToRGB'); els = r.color_ramp.elements
    els[0].position, els[1].position = stops[0][0], stops[-1][0]
    els[0].color = (*[stops[0][1]] * 3, 1); els[1].color = (*[stops[-1][1]] * 3, 1)
    for pos, g in stops[1:-1]:
        els.new(pos).color = (g, g, g, 1)
    link(value, r.inputs['Fac'])
    return r


def socket(sockets, identifier):
    return next(s for s in sockets if s.identifier == identifier)


def dome(scene):
    """The small environment, and all the light there is. Seen from the arrow, the sky above 30 degrees is a
    strong light on the upper left that falls to near black on the lower right: the outer chamfers mirror that
    part, so they go white on the long edges and dark along the notch. Near the horizon the same sky is dim
    all the way round, a soft fill: the steeper inner chamfers mirror that part, so the hollow keeps a dark lip."""
    w = bpy.data.worlds.new('dome'); scene.world = w; nt, new, link = nodes(w)
    tc = new('ShaderNodeTexCoord'); dot = new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = compass(P['key_az'])
    side = new('ShaderNodeMapRange'); side.inputs['From Min'].default_value = -1; side.inputs['From Max'].default_value = 1
    link(tc.outputs['Generated'], dot.inputs[0]); link(dot.outputs['Value'], side.inputs['Value'])
    d = P['dome']   # stops are the brightness wanted; the ramp holds them as fractions of the brightest
    high = ramp(new, link, side.outputs['Result'], [(0.0, 0.04 / d), (0.1, 0.06 / d), (0.33, 0.22 / d), (0.5, 0.76 / d), (0.67, 1.6 / d), (0.9, 1.0), (1.0, 1.0)])
    low = ramp(new, link, side.outputs['Result'], [(0.0, 0.10 / d), (0.33, 0.11 / d), (0.5, 0.14 / d), (0.67, 0.18 / d), (0.9, 0.30 / d), (1.0, 0.30 / d)])
    xyz = new('ShaderNodeSeparateXYZ'); up = new('ShaderNodeMapRange'); up.interpolation_type = 'SMOOTHSTEP'
    up.inputs['From Min'].default_value = 0.30; up.inputs['From Max'].default_value = 0.48   # 17 to 29 degrees above the horizon
    link(tc.outputs['Generated'], xyz.inputs[0]); link(xyz.outputs['Z'], up.inputs['Value'])
    mix = new('ShaderNodeMix'); mix.data_type = 'RGBA'
    link(up.outputs['Result'], socket(mix.inputs, 'Factor_Float'))
    link(low.outputs['Color'], socket(mix.inputs, 'A_Color')); link(high.outputs['Color'], socket(mix.inputs, 'B_Color'))
    bg = new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = d
    out = new('ShaderNodeOutputWorld')
    link(socket(mix.outputs, 'Result_Color'), bg.inputs['Color']); link(bg.outputs['Background'], out.inputs['Surface'])


def card(scene):
    """A lit card over the whole image, unseen by the camera. A flat top face mirrors the point of the card right
    above it, so the card's own gradient becomes the sheen along the arrow: bright at the tip, softer at the wings."""
    m = bpy.data.materials.new('card'); nt, new, link = nodes(m)
    geo = new('ShaderNodeNewGeometry'); dot = new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = compass(P['card_az'])
    mr = new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -9 * U; mr.inputs['From Max'].default_value = 16 * U   # right wing to tip
    mr.inputs['To Min'].default_value = P['card_lo']; mr.inputs['To Max'].default_value = P['card_hi']
    e = new('ShaderNodeEmission'); out = new('ShaderNodeOutputMaterial')
    link(geo.outputs['Position'], dot.inputs[0]); link(dot.outputs['Value'], mr.inputs['Value'])
    link(mr.outputs['Result'], e.inputs['Strength']); link(e.outputs['Emission'], out.inputs['Surface'])
    s = 30 * U; z = 60 * U
    me = bpy.data.meshes.new('card'); me.from_pydata([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], [], [(0, 3, 2, 1)])
    me.materials.append(m)
    ob = bpy.data.objects.new('card', me); scene.collection.objects.link(ob)
    ob.visible_camera = False; ob.visible_shadow = False
    return ob


def camera(scene):
    c = bpy.data.cameras.new('cam'); c.type = 'ORTHO'; c.ortho_scale = CANVAS * U; c.clip_end = 10
    ob = bpy.data.objects.new('cam', c); scene.collection.objects.link(ob)
    ob.location = (0, 0, 2); scene.camera = ob


# ---------------------------------------------------------------- from the render to the files
KERNELS = {
    'box': lambda x: np.where(np.abs(x) <= 0.5, 1.0, 0.0),
    'catrom': lambda x: np.where(np.abs(x) < 1, 1.5 * np.abs(x) ** 3 - 2.5 * x ** 2 + 1,
                                 np.where(np.abs(x) < 2, -0.5 * np.abs(x) ** 3 + 2.5 * x ** 2 - 4 * np.abs(x) + 2, 0.0)),
    'lanczos': lambda x: np.where(np.abs(x) < 3, np.sinc(x) * np.sinc(x / 3), 0.0),
}


def weights(n_in, n_out, kind):
    """Rows of filter weights that take n_in samples to n_out, the kernel stretched to the output pixel."""
    centres_in = (np.arange(n_in) + 0.5) * n_out / n_in
    w = KERNELS[kind](centres_in[None, :] - (np.arange(n_out) + 0.5)[:, None])
    return w / w.sum(axis=1, keepdims=True)


def shrink(img, size, kind):
    """Premultiplied, scene-linear RGBA down to size x size. With 'box' each pixel is the plain average of the
    square of the master it covers: no ringing, and an edge set on the pixel grid stays one pixel sharp."""
    w = weights(img.shape[0], size, kind)
    return np.einsum('yjc,xj->yxc', np.einsum('yi,ijc->yjc', w, img), w)   # rows, then columns


def encode(img):
    """Premultiplied linear RGBA as 8-bit sRGB with straight alpha, top row first."""
    a = np.clip(img[..., 3:4], 0, 1)
    rgb = np.clip(np.divide(img[..., :3], a, out=np.zeros_like(img[..., :3]), where=a > 1e-6), 0, 1)
    rgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055)
    out = np.concatenate([rgb, a], axis=-1)
    out[a[..., 0] <= 0.5 / 255] = 0
    return np.rint(out * 255).astype(np.uint8)


def write_png(path, px):
    h, w, _ = px.shape
    raw = b''.join(b'\x00' + px[y].tobytes() for y in range(h))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def read_exr(path):
    """The render as premultiplied linear RGBA, top row first, clipped the way the Standard view clips."""
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    px = px.reshape(h, w, 4)[::-1].astype(np.float64)
    px[..., 3] = np.clip(px[..., 3], 0, 1)
    px[..., :3] = np.clip(px[..., :3], 0, px[..., 3:4])
    return px


def bounds(px, least):
    """[left, top, right, bottom] of the pixels whose alpha is at least `least`, right and bottom exclusive."""
    ys, xs = np.nonzero(px[..., 3] >= least)
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


# ---------------------------------------------------------------- the run
def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    paths = [a for a in argv if '=' not in a]
    for a in argv:
        if '=' in a:
            k, v = a.split('=', 1)
            if k not in P:
                raise SystemExit(f'cursor.py: no setting called {k}')
            P[k] = v if isinstance(P[k], str) else type(P[k])(float(v))
    if not paths:
        raise SystemExit(__doc__)
    out_dir = os.path.abspath(paths[0])
    work = os.path.abspath(paths[1]) if len(paths) > 1 else os.path.join(ROOT, 'assets-src', 'bake', 'cursor')
    os.makedirs(out_dir, exist_ok=True); os.makedirs(work, exist_ok=True)

    scene = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    metal, dark, red = silver(), flat('rim', DARK), flat('core', ACCENT)
    rim, band, top, plate = P['rim'], P['band'], P['top'], P['plate']
    rise = lambda w, deg: w * math.tan(math.radians(deg))
    arrow = arrow_outline()
    ring = loft('arrow', arrow, [(0, 0), (0, top - rise(P['out_w'], P['out_deg'])), (P['out_w'], top),
                                 (band - P['in_w'], top), (band, top - rise(P['in_w'], P['in_deg'])), (band, 0)], metal, hollow=True)
    edge = outset_round(arrow, rim)
    plate_open = slab('arrow-rim', edge, [inset(arrow, band + P['rim_in'])[::-1]], plate, dark)
    plate_shut = slab('arrow-back', edge, [], plate, dark)
    core = slab('arrow-core', inset(arrow, band + P['core_gap']), [], plate + 0.05, red)
    bar = bar_outline(); bc = P['bar_cham']
    bar_metal = loft('bar', bar, [(0, 0), (0, top - rise(bc, P['out_deg'])), (bc, top)], metal, hollow=False)
    bar_plate = slab('bar-rim', outset_round(bar, rim), [], plate, dark)
    sets = {'arrow': (ring, plate_open), 'arrow-hot': (ring, plate_shut, core), 'text': (bar_metal, bar_plate)}
    hotspots = {'arrow': (P['tip_x'], P['tip_y']), 'arrow-hot': (P['tip_x'], P['tip_y']), 'text': (CANVAS / 2, CANVAS / 2)}

    dome(scene); card(scene); camera(scene)
    r = scene.render
    r.engine = 'CYCLES'; r.resolution_x = r.resolution_y = MASTER; r.resolution_percentage = 100
    r.film_transparent = True
    r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '32'
    c = scene.cycles
    c.device = 'CPU'; c.samples = int(P['samples']); c.use_adaptive_sampling = False; c.use_denoising = False; c.seed = 7
    c.pixel_filter_type = 'BOX'   # each master pixel holds only its own square, so an edge set on the 32 px grid stays on it

    report = {'canvas': CANVAS, 'sizes': list(SIZES), 'settings': P, 'cursors': {}}
    everything = {o for group in sets.values() for o in group}
    for name, group in sets.items():
        if P['only'] and name != P['only']:
            continue
        for o in everything:
            o.hide_render = o not in group
        exr = os.path.join(work, f'{name}.exr')
        r.filepath = exr
        bpy.ops.render.render(write_still=True)
        master = read_exr(exr); os.remove(exr)
        write_png(os.path.join(work, f'{name}-{MASTER}.png'), encode(master))
        hx, hy = hotspots[name]
        if hx != int(hx) or hy != int(hy):
            raise SystemExit(f'cursor.py: the hotspot of {name} ({hx}, {hy}) is not on a whole pixel')
        info = {'hotspot': [int(hx), int(hy)]}
        for size in SIZES:
            px = encode(shrink(master, size, P['filter']))
            write_png(os.path.join(out_dir, f'{name}-{size}.png'), px)
            k = size // CANVAS
            info[str(size)] = {'ink': bounds(px, 1), 'solid': bounds(px, 128), 'alpha_at_hotspot': int(px[int(hy) * k, int(hx) * k, 3])}
            if max(px[0, :, 3].max(), px[-1, :, 3].max(), px[:, 0, 3].max(), px[:, -1, 3].max()) > 0:
                raise SystemExit(f'cursor.py: {name}-{size}.png touches the edge of the image')
        report['cursors'][name] = info
        print(f'CURSOR {name}: hotspot {info["hotspot"]}  ' + '  '.join(f'{s} px: ink {info[str(s)]["ink"]} alpha at hotspot {info[str(s)]["alpha_at_hotspot"]}' for s in SIZES))
    with open(os.path.join(work, 'cursor.json'), 'w') as f:
        json.dump(report, f, indent=2)


main()
