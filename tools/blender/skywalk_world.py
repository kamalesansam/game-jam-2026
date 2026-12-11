"""The world around the glass skywalk, and the rain.

    build(ctx)        the city on both sides and far below, the storm sky (scene.world) and the haze
    rain(ctx, info)   everything wet: falling drops, beads and runs on the glazing, water on the floor

Rebuilt from the owner's reference pack (map "00 Glass Skywalk"): the supplied look reference for the skyline,
the window colours, the cyan signs, the sky and the rain; views 03, 06 and 08 for the street under the span.
The director (skywalk.py) calls build once, then rain once the bridge exists. Run alone for checks:

    Blender --background --factory-startup --python tools/blender/skywalk_world.py -- <out.png> [w h samples]
            [--view look|side|down|street|glass|floor|sky] [--fast] [--no-rain] [--no-city] [--fog 0.012]

Blender axes: +X east along the bridge, +Y north, +Z up, metres. The walking surface is z = 0.
Everything here is merged meshes built with numpy, or instances made by geometry nodes: no bpy.ops loops.
"""
import bpy, bmesh, math, os, sys, time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from lib import link, ROOT, solid
from skywalk_common import pbr, glass, Builder, X0, X1, Y0, Y1, SPAN0, SPAN1, HGT, FLOOR

PI = math.pi
STREET_Z = -34.0        # the avenue under the span: the deck is 34 m above the road (about the ninth floor)
ROAD_HALF = 5.0         # the avenue's carriageway is 10 m wide; footpaths run from 5 m to the tower faces at 7 m
TOWER_FACE = 7.0        # |x| of the two end towers: nothing of the city is built inside their blocks
FLY_Z = STREET_Z + 10.0  # deck of the flyover north of the bridge

# street grid: (centre, half width) of the roads, and the blocks between them
NS_STREETS = [(0.0, 7.0), (71.0, 9.0), (150.0, 8.0), (230.0, 8.0), (310.0, 8.0)]
EW_STREETS = [(33.0, 9.0), (111.0, 8.0), (190.0, 8.0), (270.0, 8.0), (350.0, 8.0)]
BLOCK_X = [(7.0, 62.0), (80.0, 142.0), (158.0, 222.0), (238.0, 302.0), (318.0, 382.0)]
BLOCK_Y = [(-24.0, 24.0), (42.0, 103.0), (119.0, 182.0), (198.0, 262.0), (278.0, 342.0), (358.0, 420.0)]

# window light, linear RGB: sodium amber, warm white, neutral, cool fluorescent. Offices keep one colour per floor.
WIN_COLS = np.array([(1.0, 0.43, 0.09), (1.0, 0.60, 0.20), (1.0, 0.80, 0.48), (0.60, 0.82, 1.0)], np.float32)
CYAN, BLUE, TEAL = (0.04, 0.78, 1.0), (0.08, 0.30, 1.0), (0.04, 1.0, 0.72)
LAMP_WARM = (1.0, 0.66, 0.32)
STYLES = {
    #            bay   floor  mullion spandrel glassy tint  share lit      run of lit bays  whole floor lit / dark   colour weights
    'glass':    dict(bay=1.5, floor=3.9, mull=0.035, spand=0.26, glassy=1.0, tint=0.55, frac=(0.10, 0.45), run=(4, 12), full=0.06, dark=0.30, pal=(0.08, 0.27, 0.33, 0.32)),
    'concrete': dict(bay=3.0, floor=3.6, mull=0.19, spand=0.36, glassy=0.0, tint=1.00, frac=(0.10, 0.42), run=(2, 6), full=0.04, dark=0.25, pal=(0.20, 0.42, 0.25, 0.13)),
    'flats':    dict(bay=3.2, floor=3.0, mull=0.27, spand=0.42, glassy=0.0, tint=0.85, frac=(0.24, 0.55), run=(1, 1), full=0.0, dark=0.02, pal=(0.44, 0.40, 0.10, 0.06)),
    'hotel':    dict(bay=3.4, floor=3.2, mull=0.22, spand=0.36, glassy=0.3, tint=0.75, frac=(0.40, 0.68), run=(1, 2), full=0.03, dark=0.02, pal=(0.50, 0.44, 0.06, 0.0)),
    'plain':    dict(bay=3.0, floor=3.6, mull=0.6, spand=0.34, glassy=0.0, tint=0.8, frac=(0, 0), run=(1, 1), full=0, dark=1, pal=(1, 0, 0, 0)),
}
STYLE_NAMES = ['glass', 'concrete', 'flats', 'hotel']


# ================================================================ helpers
def _coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


class G:
    """Terse node graphs. g.n(kind, props, Input_Name=value or socket) makes a node; 'i3' names an input by index."""

    def __init__(self, tree):
        self.t = tree

    def set(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, sock)
        elif isinstance(v, bpy.types.Node): self.t.links.new(v.outputs[0], sock)
        else: sock.default_value = v

    def n(self, kind, props=None, **inputs):
        node = self.t.nodes.new(kind)
        for k, v in (props or {}).items(): setattr(node, k, v)
        for k, v in inputs.items():
            key = int(k[1:]) if (k[0] == 'i' and k[1:].isdigit()) else k.replace('_', ' ')
            self.set(node.inputs[key], v)
        return node

    def math(self, op, a, b=None, c=None, clamp=False):
        node = self.t.nodes.new('ShaderNodeMath'); node.operation = op; node.use_clamp = clamp
        for i, v in enumerate((a, b, c)):
            if v is not None: self.set(node.inputs[i], v)
        return node.outputs[0]

    def mix(self, fac, a, b):
        node = self.t.nodes.new('ShaderNodeMix'); node.data_type = 'RGBA'
        self.set(node.inputs[0], fac); self.set(node.inputs[6], a); self.set(node.inputs[7], b)
        return node.outputs[2]

    def mixf(self, fac, a, b):
        node = self.t.nodes.new('ShaderNodeMix'); node.data_type = 'FLOAT'
        self.set(node.inputs[0], fac); self.set(node.inputs[2], a); self.set(node.inputs[3], b)
        return node.outputs[0]

    def scale(self, vec, s):
        node = self.t.nodes.new('ShaderNodeVectorMath'); node.operation = 'SCALE'
        self.set(node.inputs[0], vec); self.set(node.inputs[3], s)
        return node.outputs[0]


def _mesh(name, verts, faces=None, nper=4, mats=None, smooth=False, uvs=None, corner_cols=None, point_cols=None,
          mat_index=None, coll=None, edges=False):
    """One object from numpy arrays. faces None: every nper consecutive vertices are a face. Otherwise an (F, n) index array.
    uvs: {layer: (loops, 2)}. corner_cols: {attribute: (loops, 4)}. point_cols: {attribute: (verts, 4)}."""
    verts = np.ascontiguousarray(verts, np.float32).reshape(-1, 3)
    nv = len(verts)
    if faces is None:
        nf = nv // nper; idx = np.arange(nf * nper, dtype=np.int32)
    else:
        faces = np.ascontiguousarray(faces, np.int32); nf, nper = faces.shape; idx = faces.reshape(-1)
    me = bpy.data.meshes.new(name)
    me.vertices.add(nv); me.loops.add(nf * nper); me.polygons.add(nf)
    me.vertices.foreach_set('co', verts.reshape(-1))
    me.loops.foreach_set('vertex_index', idx)
    me.polygons.foreach_set('loop_start', np.arange(0, nf * nper, nper, dtype=np.int32))
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(nf, bool))
    if mat_index is not None: me.polygons.foreach_set('material_index', np.ascontiguousarray(mat_index, np.int32))
    for lname, uv in (uvs or {}).items():
        me.uv_layers.new(name=lname).data.foreach_set('uv', np.ascontiguousarray(uv, np.float32).reshape(-1))
    for aname, col in (corner_cols or {}).items():
        me.color_attributes.new(aname, 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.ascontiguousarray(col, np.float32).reshape(-1))
    for aname, col in (point_cols or {}).items():
        me.color_attributes.new(aname, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.ascontiguousarray(col, np.float32).reshape(-1))
    me.update(calc_edges=edges)
    for m in (mats or []): me.materials.append(m)
    return link(bpy.data.objects.new(name, me), coll)


def _quiet(o, shadow=False):
    """An object that lights nothing by bouncing: seen by the camera, in reflections and through glass only."""
    o.visible_shadow = shadow; o.visible_diffuse = False; o.visible_volume_scatter = False
    return o


def _box_quads(x0, x1, y0, y1, z0, z1, bottom=False):
    """The faces of one box as (n, 4, 3), normals outward."""
    c = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    q = [[(*c[k], z0), (*c[(k + 1) % 4], z0), (*c[(k + 1) % 4], z1), (*c[k], z1)] for k in range(4)]
    q.append([(*c[0], z1), (*c[1], z1), (*c[2], z1), (*c[3], z1)])
    if bottom: q.append([(*c[3], z0), (*c[2], z0), (*c[1], z0), (*c[0], z0)])
    return np.array(q, np.float32)


def _boxes(cx, cy, w, d, rot, z0, z1):
    """n rotated boxes at once. Returns the side quads (n, 4, 4, 3), the roofs (n, 4, 3), and for each side its
    start corner (n, 4, 2), unit tangent (n, 4, 2), outward normal (n, 4, 2) and length (n, 4)."""
    c, s = np.cos(rot)[:, None], np.sin(rot)[:, None]
    lx = np.stack([-w, w, w, -w], 1) / 2; ly = np.stack([-d, -d, d, d], 1) / 2
    X = cx[:, None] + lx * c - ly * s; Y = cy[:, None] + lx * s + ly * c
    Xn, Yn = np.roll(X, -1, 1), np.roll(Y, -1, 1)
    n = len(cx)
    zz0 = np.broadcast_to(z0[:, None], (n, 4)); zz1 = np.broadcast_to(z1[:, None], (n, 4))
    side = np.empty((n, 4, 4, 3), np.float32)
    side[:, :, 0] = np.stack([X, Y, zz0], -1); side[:, :, 1] = np.stack([Xn, Yn, zz0], -1)
    side[:, :, 2] = np.stack([Xn, Yn, zz1], -1); side[:, :, 3] = np.stack([X, Y, zz1], -1)
    roof = np.stack([X, Y, zz1], -1).astype(np.float32)
    L = np.hypot(Xn - X, Yn - Y)
    T = np.stack([(Xn - X) / L, (Yn - Y) / L], -1)
    Nn = np.stack([T[..., 1], -T[..., 0]], -1)
    return side, roof, np.stack([X, Y], -1), T, Nn, L


_ICO = {}


def _ico(sub):
    """A unit icosphere as (verts, triangles)."""
    if sub not in _ICO:
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        bm.verts.ensure_lookup_table()
        v = np.array([p.co[:] for p in bm.verts], np.float32)
        f = np.array([[p.index for p in face.verts] for face in bm.faces], np.int32)
        bm.free(); _ICO[sub] = (v, f)
    return _ICO[sub]


def _new_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    return m, nt, G(nt), nt.nodes.new('ShaderNodeOutputMaterial')


def _emit_mat(name, attr, strength, shade_uv=False, additive=False):
    """Light that comes straight from a colour attribute. It is never sampled as a lamp (thousands of windows would only
    add noise): it shows to the camera, in reflections and through glass."""
    m, nt, g, out = _new_mat(name)
    col = g.n('ShaderNodeAttribute', dict(attribute_name=attr)).outputs['Color']
    if shade_uv:    # a window is brightest under its ceiling lights and dim at desk height
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = g.n('ShaderNodeSeparateXYZ', Vector=tc.outputs['UV'])
        ramp = g.n('ShaderNodeMapRange', dict(interpolation_type='SMOOTHSTEP'), Value=sep.outputs['Y'], From_Min=0.2, From_Max=0.92, To_Min=0.5, To_Max=1.3)
        col = g.scale(col, ramp.outputs['Result'])
    e = g.n('ShaderNodeEmission', Color=col, Strength=strength)
    if additive:    # a pool of light on a road: adds to whatever is under it
        add = g.n('ShaderNodeAddShader', i0=e.outputs[0], i1=g.n('ShaderNodeBsdfTransparent').outputs[0])
        nt.links.new(add.outputs[0], out.inputs['Surface'])
    else:
        nt.links.new(e.outputs[0], out.inputs['Surface'])
    m.cycles.emission_sampling = 'NONE'
    return m


def _glow_mat(name, color, strength):
    m, nt, g, out = _new_mat(name)
    e = g.n('ShaderNodeEmission', Color=(*color, 1), Strength=strength)
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    m.cycles.emission_sampling = 'NONE'
    return m


def _window_mat(strength):
    """A lit window is not a flat card: curtains drawn part of the way, a glazing bar, the ceiling brighter than the desks,
    and the blotches of whatever stands in the room. 'Col' gives the colour of the lamps, its alpha a number per window."""
    m, nt, g, out = _new_mat('world_window_light')
    a = g.n('ShaderNodeAttribute', dict(attribute_name='Col'))
    col, rnd = a.outputs['Color'], a.outputs['Alpha']
    sep = g.n('ShaderNodeSeparateXYZ', Vector=nt.nodes.new('ShaderNodeTexCoord').outputs['UV'])
    u, v = sep.outputs['X'], sep.outputs['Y']
    r1 = g.math('FRACT', g.math('MULTIPLY', rnd, 7.13)); r2 = g.math('FRACT', g.math('MULTIPLY', rnd, 13.7)); r3 = g.math('FRACT', g.math('MULTIPLY', rnd, 29.3))
    cl = g.math('MULTIPLY', g.math('MULTIPLY', r1, 0.6), g.math('GREATER_THAN', r2, 0.45))
    cr = g.math('MULTIPLY', g.math('MULTIPLY', r3, 0.6), g.math('GREATER_THAN', r1, 0.5))
    drawn = g.math('MAXIMUM', g.math('LESS_THAN', u, cl), g.math('GREATER_THAN', u, g.math('SUBTRACT', 1.0, cr)))
    grad = g.n('ShaderNodeMapRange', dict(interpolation_type='SMOOTHSTEP'), Value=v, From_Min=0.12, From_Max=0.95, To_Min=0.42, To_Max=1.3).outputs['Result']
    pos = g.n('ShaderNodeCombineXYZ', X=g.math('MULTIPLY_ADD', rnd, 61.0, u), Y=g.math('MULTIPLY_ADD', rnd, 17.0, v))
    blot = g.n('ShaderNodeMapRange', Value=g.n('ShaderNodeTexNoise', Vector=pos.outputs[0], Scale=3.2, Detail=2.0).outputs[0], From_Min=0.3, From_Max=0.7, To_Min=0.5, To_Max=1.25).outputs['Result']
    bright = g.mixf(drawn, g.math('MULTIPLY', grad, blot), 0.3)
    bar = g.math('MAXIMUM', g.math('LESS_THAN', g.math('ABSOLUTE', g.math('SUBTRACT', u, 0.5)), 0.022), g.math('LESS_THAN', g.math('ABSOLUTE', g.math('SUBTRACT', v, 0.66)), 0.025))
    bright = g.math('MULTIPLY', bright, g.math('SUBTRACT', 1.0, g.math('MULTIPLY', bar, 0.85)))
    warm = g.n('ShaderNodeMix', dict(data_type='RGBA', blend_type='MULTIPLY'), i0=drawn, i6=col, i7=(1.0, 0.7, 0.42, 1)).outputs[2]
    e = g.n('ShaderNodeEmission', Color=g.scale(warm, bright), Strength=strength)
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    m.cycles.emission_sampling = 'NONE'
    return m


# ================================================================ the sky and the haze
def _sky(ctx):
    """A storm sky with no picture behind it, so no seam: cloud structure from noise laid on a flat deck overhead,
    lit from below by the city, brighter and warmer towards the horizon. No stars."""
    w = bpy.data.worlds.new('world_storm_sky')
    w.use_nodes = True
    nt = w.node_tree; g = G(nt)
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    d = g.n('ShaderNodeVectorMath', dict(operation='NORMALIZE'), i0=tc.outputs['Generated'])
    sep = g.n('ShaderNodeSeparateXYZ', Vector=d.outputs[0])
    z = sep.outputs['Z']
    den = g.math('MAXIMUM', g.math('ADD', z, 0.09), 0.03)                       # the deck: features crowd together near the horizon
    p = g.n('ShaderNodeCombineXYZ', X=g.math('DIVIDE', sep.outputs['X'], den), Y=g.math('DIVIDE', sep.outputs['Y'], den), Z=float(ctx.get('seed', 11)) * 0.37)
    big = g.n('ShaderNodeTexNoise', Vector=p.outputs[0], Scale=0.85, Detail=9.0, Roughness=0.62, Distortion=0.25)
    fine = g.n('ShaderNodeTexNoise', Vector=p.outputs[0], Scale=3.4, Detail=7.0, Roughness=0.66, Distortion=0.15)
    both = g.math('ADD', g.math('MULTIPLY', big.outputs[0], 0.62), g.math('MULTIPLY', fine.outputs[0], 0.38))
    cloud = g.n('ShaderNodeMapRange', Value=both, From_Min=0.30, From_Max=0.74).outputs['Result']
    cloud = g.math('POWER', cloud, 1.5)
    up = g.n('ShaderNodeMapRange', dict(interpolation_type='SMOOTHSTEP'), Value=z, From_Min=0.0, From_Max=0.22).outputs['Result']
    cloud = g.mixf(up, 0.5, cloud)                                              # structure fades out into the haze low down
    hz = g.math('POWER', g.math('SUBTRACT', 1.0, g.math('MAXIMUM', z, 0.0)), 4.0)      # 1 at the horizon, 0 overhead
    gap = (0.0024, 0.0040, 0.0100, 1)                                           # between the clouds: night, deep blue
    lit = g.mix(hz, (0.0300, 0.0420, 0.0780, 1), (0.0480, 0.0540, 0.0780, 1))   # cloud bellies: blue grey overhead, warmer low down
    col = g.mix(cloud, gap, lit)
    col = g.scale(col, g.math('ADD', 1.0, g.math('MULTIPLY', hz, 1.1)))
    below = g.math('LESS_THAN', z, 0.0)
    col = g.mix(below, col, (0.024, 0.032, 0.056, 1))                            # under the horizon: the colour the haze ends in
    nt.links.new(col, bg.inputs['Color'])
    bg.inputs['Strength'].default_value = float(ctx.get('sky', 1.0))
    bpy.context.scene.world = w
    return w


HAZE_LAYERS = [(STREET_Z - 3.0, -22.0, 1.9, (0.046, 0.044, 0.060)), (-22.0, 2.0, 1.35, (0.034, 0.040, 0.066)),
               (2.0, 45.0, 1.0, (0.028, 0.037, 0.066)), (45.0, 110.0, 0.55, (0.024, 0.033, 0.062)), (110.0, 260.0, 0.18, (0.020, 0.028, 0.056))]
HAZE_SIGMA = 0.0021     # per metre, in the layer at bridge height: a tower 300 m away keeps half its contrast


def _haze(ctx, coll):
    """Rain-thick air that swallows the far towers. Each layer is a homogeneous volume that absorbs and glows the colour
    of city-lit mist, so it costs nothing to sample and adds no noise. Denser and warmer near the street."""
    k = float(ctx.get('haze', 1.0))
    out = []
    for i, (z0, z1, dens, glow) in enumerate(HAZE_LAYERS):
        m, nt, g, o = _new_mat(f'world_haze_{i}')
        sigma = HAZE_SIGMA * dens * k
        ab = g.n('ShaderNodeVolumeAbsorption', Color=(0, 0, 0, 1), Density=sigma)
        em = g.n('ShaderNodeEmission', Color=(*glow, 1), Strength=sigma)       # far enough in, the view becomes exactly 'glow'
        add = g.n('ShaderNodeAddShader', i0=ab.outputs[0], i1=em.outputs[0])
        nt.links.new(add.outputs[0], o.inputs['Volume'])
        q = _box_quads(-1700, 1700, -1700, 1700, z0, z1, bottom=True)
        ob = _mesh(f'world_haze_{i}', q.reshape(-1, 3), mats=[m], coll=coll, edges=True)
        ob.visible_shadow = False; ob.display_type = 'BOUNDS'
        out.append(dict(object=ob.name, material=m.name, z=(z0, z1), sigma=sigma, glow=glow))
    return out


# ================================================================ materials of the city
def _facade_mat(gain):
    """Every facade in the city: the pack's cast concrete for the frame, and a grid of dark glass cut into it by the
    'grid' UV layer (one unit is one bay across and one floor up). 'style' carries mullion, spandrel, tint and glassiness."""
    m = pbr('world_facade', 'concrete', metres=4.0, tint=(0.50, 0.52, 0.57), rough_mul=0.9, grime=dict(amount=0.55, scale=0.35))
    nt = m.node_tree; g = G(nt)
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    col_src = b.inputs['Base Color'].links[0].from_socket
    rough_src = b.inputs['Roughness'].links[0].from_socket
    st = g.n('ShaderNodeAttribute', dict(attribute_name='style'))
    ss = g.n('ShaderNodeSeparateColor', Color=st.outputs['Color'])
    sep = g.n('ShaderNodeSeparateXYZ', Vector=g.n('ShaderNodeUVMap', dict(uv_map='grid')).outputs['UV'])
    fu = g.math('FRACT', sep.outputs['X']); fv = g.math('FRACT', sep.outputs['Y'])
    in_u = g.math('GREATER_THAN', g.math('MINIMUM', fu, g.math('SUBTRACT', 1.0, fu)), ss.outputs['Red'])
    in_v = g.math('MULTIPLY', g.math('GREATER_THAN', fv, ss.outputs['Green']), g.math('LESS_THAN', fv, 0.94))
    win = g.math('MULTIPLY', in_u, in_v)
    frame = g.scale(col_src, ss.outputs['Blue'])
    nt.links.new(g.mix(win, frame, (0.010, 0.012, 0.018, 1)), b.inputs['Base Color'])
    nt.links.new(g.mixf(win, g.mixf(st.outputs['Alpha'], rough_src, 0.2), 0.05), b.inputs['Roughness'])
    # the street lights wash the bottom storeys: warm at the kerb, gone by the sixth floor
    pz = g.n('ShaderNodeSeparateXYZ', Vector=nt.nodes.new('ShaderNodeNewGeometry').outputs['Position']).outputs['Z']
    wash = g.math('EXPONENT', g.math('MULTIPLY', g.math('SUBTRACT', pz, STREET_Z), -1.0 / 7.0))
    b.inputs['Emission Color'].default_value = (*LAMP_WARM, 1)
    nt.links.new(g.math('MULTIPLY', g.math('MULTIPLY', wash, 0.022 * gain), g.math('SUBTRACT', 1.0, win)), b.inputs['Emission Strength'])
    b.inputs['Coat Weight'].default_value = 0.25; b.inputs['Coat Roughness'].default_value = 0.08
    return m


def _leaf_mat():
    m = bpy.data.materials.new('world_leaves'); m.use_nodes = True
    nt = m.node_tree; g = G(nt)
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n1 = g.n('ShaderNodeTexNoise', Vector=tc.outputs['Object'], Scale=0.7, Detail=5.0)
    nt.links.new(g.mix(n1.outputs[0], (0.008, 0.022, 0.007, 1), (0.050, 0.095, 0.022, 1)), b.inputs['Base Color'])
    n2 = g.n('ShaderNodeTexNoise', Vector=tc.outputs['Object'], Scale=5.5, Detail=4.0, Roughness=0.7)
    bump = g.n('ShaderNodeBump', Strength=0.9, Distance=0.35, Height=n2.outputs[0])
    nt.links.new(bump.outputs[0], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = 0.38; b.inputs['Coat Weight'].default_value = 0.35; b.inputs['Sheen Weight'].default_value = 0.3
    return m


def _lit_rows(rng, nf, nb, frac, run, p_full, p_dark):
    """Which windows are lit: runs along each floor, a few floors lit end to end, many floors dark. (floors, bays) bool."""
    k = max(1, int(run))
    r = rng.random((nf, nb + k - 1), dtype=np.float32)
    if k > 1:
        cs = np.cumsum(r, axis=1, dtype=np.float32)
        r = cs[:, k - 1:] - np.concatenate([np.zeros((nf, 1), np.float32), cs[:, :-k]], axis=1)
    f = np.clip(frac * rng.lognormal(0.0, 0.6, nf), 0.0, 0.95)
    kth = np.clip(((1.0 - f) * nb).astype(np.int64), 0, nb - 1)
    thr = np.take_along_axis(np.sort(r, axis=1), kth[:, None], axis=1)
    lit = r > thr
    u = rng.random(nf)
    lit[u < p_full] = True
    lit[u > 1.0 - p_dark] = False
    return lit


def fly_y(x):
    """Centre line of the flyover north of the bridge."""
    return 158.0 + 22.0 * np.sin((np.asarray(x, dtype=np.float64) + 30.0) / 140.0)


def _blocks():
    out = []
    for sx in (1, -1):
        for a, b in BLOCK_X:
            x0, x1 = (a, b) if sx > 0 else (-b, -a)
            for c, d in BLOCK_Y:
                for sy in ((1,) if c < 0 else (1, -1)):
                    y0, y1 = (c, d) if sy > 0 else (-d, -c)
                    out.append((x0, x1, y0, y1, a == BLOCK_X[0][0] and c < 0))
    return out


# ================================================================ the city
def _city(ctx, rng, coll, gain):
    fast = bool(ctx.get('fast', False))
    boxes = []       # cx, cy, w, d, rot, z0, z1, style, grid base z, has windows, building
    bld = []         # per building
    beacons = []     # x, y, z, size
    parks = []       # x0, x1, y0, y1
    heroes = [(210.0, 150.0), (-240.0, 120.0), (190.0, -160.0), (-215.0, -135.0), (120.0, 215.0), (-110.0, -230.0)]

    def add_building(cx, cy, w, d, ztop, style=None, rot=0.0, far=False):
        H = ztop - STREET_Z
        if style is None:
            style = str(rng.choice(STYLE_NAMES, p=(0.36, 0.22, 0.30, 0.12) if H > 30 else (0.12, 0.33, 0.45, 0.10)))
        S = STYLES[style]; bid = len(bld)
        bld.append(dict(style=style, frac=rng.uniform(*S['frac']), run=int(rng.integers(S['run'][0], S['run'][1] + 1)),
                        tint=S['tint'] * rng.uniform(0.55, 1.1), cx=cx, cy=cy, top=ztop, far=far,
                        bay=S['bay'] * rng.uniform(0.92, 1.1), floor=S['floor'] * rng.uniform(0.95, 1.06)))
        cr, sr = math.cos(rot), math.sin(rot)
        z0 = STREET_Z; sx, sy, sw, sd = cx, cy, w, d
        if not far and H > 40 and max(w, d) > 30:                                 # a slim tower standing on a podium
            sw = min(w, rng.uniform(20, 34)); sd = min(d, rng.uniform(20, 34))
            if min(w - sw, d - sd) > -1 and max(w - sw, d - sd) > 8:
                ph = rng.uniform(7, 15)
                boxes.append((cx, cy, w, d, rot, z0, z0 + ph, style, z0, 1, bid))
                z0 += ph
            sx = cx + rng.uniform(-0.8, 0.8) * (w - sw) / 2; sy = cy + rng.uniform(-0.8, 0.8) * (d - sd) / 2
        zs = ztop; tw, td = sw, sd; shaft = len(boxes)
        if H > 55 and rng.random() < 0.45:                                       # a setback crown
            zs = ztop - H * rng.uniform(0.08, 0.2); ins = rng.uniform(2, 5)
            tw, td = sw - 2 * ins, sd - 2 * ins
            boxes.append((sx, sy, sw, sd, rot, z0, zs, style, z0, 1, bid))
            boxes.append((sx, sy, tw, td, rot, zs, ztop, style, z0, 1, bid))
        else:
            boxes.append((sx, sy, sw, sd, rot, z0, ztop, style, z0, 1, bid))
        top = ztop
        if H > 16:                                                               # plant room on the roof
            mw, md, mh = tw * rng.uniform(0.3, 0.6), td * rng.uniform(0.3, 0.6), rng.uniform(2.2, 5.0)
            ox, oy = rng.uniform(-0.3, 0.3) * (tw - mw), rng.uniform(-0.3, 0.3) * (td - md)
            px, py = sx + ox * cr - oy * sr, sy + ox * sr + oy * cr
            boxes.append((px, py, mw, md, rot, ztop, ztop + mh, 'plain', ztop, 0, bid)); top = ztop + mh
            if H > 62 and rng.random() < 0.4:                                    # a mast
                h2 = rng.uniform(8, 22)
                boxes.append((px, py, 0.6, 0.6, rot, top, top + h2, 'plain', top, 0, bid))
                beacons.append((px, py, top + h2 + 0.3, 0.55))
            if ztop > 2.0:                                                       # aircraft warning lights on what stands above the bridge
                for qx, qy in ((1, 1), (-1, -1), (1, -1), (-1, 1))[:(1 if far else int(rng.choice([2, 2, 4])))]:
                    ax, ay = qx * mw / 2, qy * md / 2
                    beacons.append((px + ax * cr - ay * sr, py + ax * sr + ay * cr, top + 0.35, 0.5))
        elif ztop > 2.0:
            beacons.append((sx, sy, top + 0.35, 0.5))
        bld[bid]['shaft'] = shaft
        return bid

    def top_for(cx, cy):
        d = math.hypot(cx, cy); r = rng.random()
        for hx, hy in heroes:
            if math.hypot(cx - hx, cy - hy) < 30: return d * math.tan(math.radians(rng.uniform(7.0, 9.0)))
        if d < 78: return STREET_Z + rng.uniform(7, 17)
        if d < 150:
            if r < 0.68: return STREET_Z + rng.uniform(8, 22)
            if r < 0.94: return STREET_Z + rng.uniform(22, 33)
            return d * math.tan(math.radians(rng.uniform(3.5, 7.5)))
        if r < 0.26: return STREET_Z + rng.uniform(12, 34)
        return max(STREET_Z + 20.0, d * math.tan(math.radians(rng.triangular(-1.5, 2.4, 7.0))))

    blocks = _blocks()
    for bx0, bx1, by0, by1, reserved in blocks:
        if reserved:
            if ctx.get('tower_bases', True):      # the two end towers belong to skywalk_ends: this is only their base, set back so theirs covers it
                sgn = 1 if bx0 > 0 else -1
                bid = add_building(sgn * (TOWER_FACE + 0.45 + 27.0), 0.0, 54.0, 47.0, -14.0, style='concrete')
            continue
        w, d = bx1 - bx0, by1 - by0
        nx = int(rng.choice([1, 2, 2, 3])); ny = int(rng.choice([1, 2, 2, 3])) if d > 55 else int(rng.choice([1, 2]))
        xs = np.concatenate([[bx0], bx0 + w * (np.arange(1, nx) / nx + rng.uniform(-0.07, 0.07, nx - 1)), [bx1]])
        ys = np.concatenate([[by0], by0 + d * (np.arange(1, ny) / ny + rng.uniform(-0.07, 0.07, ny - 1)), [by1]])
        for i in range(nx):
            for j in range(ny):
                lx0, lx1, ly0, ly1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
                cx, cy = (lx0 + lx1) / 2, (ly0 + ly1) / 2
                yf = fly_y(np.linspace(lx0, lx1, 5))
                if ((yf > ly0 - 11) & (yf < ly1 + 11)).any() or rng.random() < 0.08:
                    parks.append((lx0 + 1, lx1 - 1, ly0 + 1, ly1 - 1)); continue
                gap = rng.uniform(1.0, 3.2)
                add_building(cx, cy, (lx1 - lx0) - 2 * gap, (ly1 - ly0) - 2 * gap, top_for(cx, cy))
    # beyond the grid: towers out to the horizon, and the low roofs between them
    for i in range(150 if fast else 430):
        d = math.sqrt(rng.uniform(430.0 ** 2, 1150.0 ** 2)); az = rng.uniform(0, 2 * PI)
        e = rng.triangular(0.0, 1.4, 5.2)
        add_building(d * math.cos(az), d * math.sin(az), rng.uniform(20, 40), rng.uniform(20, 40), d * math.tan(math.radians(e)),
                     rot=rng.uniform(0, PI / 2), far=True)
    for i in range(160 if fast else 520):
        d = math.sqrt(rng.uniform(430.0 ** 2, 1000.0 ** 2)); az = rng.uniform(0, 2 * PI)
        add_building(d * math.cos(az), d * math.sin(az), rng.uniform(18, 60), rng.uniform(18, 60), STREET_Z + rng.uniform(9, 34),
                     rot=rng.uniform(0, PI / 2), far=True)

    # ---- geometry: every facade and roof in one mesh
    A = np.array([b[:7] for b in boxes], np.float64)
    side, roof, O, T, Nn, L = _boxes(A[:, 0], A[:, 1], A[:, 2], A[:, 3], A[:, 4], A[:, 5], A[:, 6])
    nbx = len(boxes)
    bay = np.array([bld[b[10]]['bay'] for b in boxes]); flr = np.array([bld[b[10]]['floor'] for b in boxes])
    zb = np.array([b[8] for b in boxes])
    nbay = np.maximum(1, np.rint(L / bay[:, None]))                               # (n, 4) bays on each side
    bw = L / nbay
    uv_m = np.empty((nbx, 4, 4, 2), np.float32); uv_g = np.empty((nbx, 4, 4, 2), np.float32)
    uv_m[:, :, 0] = np.stack([np.zeros_like(L), np.broadcast_to(A[:, 5:6], L.shape)], -1); uv_m[:, :, 1] = np.stack([L, np.broadcast_to(A[:, 5:6], L.shape)], -1)
    uv_m[:, :, 2] = np.stack([L, np.broadcast_to(A[:, 6:7], L.shape)], -1); uv_m[:, :, 3] = np.stack([np.zeros_like(L), np.broadcast_to(A[:, 6:7], L.shape)], -1)
    g0 = ((A[:, 5] - zb) / flr)[:, None] * np.ones_like(L); g1 = ((A[:, 6] - zb) / flr)[:, None] * np.ones_like(L)
    uv_g[:, :, 0] = np.stack([np.zeros_like(L), g0], -1); uv_g[:, :, 1] = np.stack([nbay, g0], -1)
    uv_g[:, :, 2] = np.stack([nbay, g1], -1); uv_g[:, :, 3] = np.stack([np.zeros_like(L), g1], -1)
    style = np.array([(STYLES[b[7]]['mull'], STYLES[b[7]]['spand'], bld[b[10]]['tint'], STYLES[b[7]]['glassy']) for b in boxes], np.float32)
    col = np.broadcast_to(style[:, None, None, :], (nbx, 4, 4, 4))
    verts = np.concatenate([side.reshape(-1, 3), roof.reshape(-1, 3)])
    uvm = np.concatenate([uv_m.reshape(-1, 2), roof.reshape(-1, 3)[:, :2]])
    uvg = np.concatenate([uv_g.reshape(-1, 2), np.zeros((nbx * 4, 2), np.float32)])
    cols = np.concatenate([col.reshape(-1, 4), np.zeros((nbx * 4, 4), np.float32)])
    mi = np.concatenate([np.zeros(nbx * 4, np.int32), np.ones(nbx, np.int32)])
    m_roof = pbr('world_roof', 'concrete', metres=3.0, tint=(0.20, 0.21, 0.23), rough_mul=0.8, coat=0.2, wet=dict(amount=0.55, scale=0.12))
    city = _mesh('world_city', verts, mats=[_facade_mat(gain), m_roof], uvs={'UVMap': uvm, 'grid': uvg}, corner_cols={'style': cols},
                 mat_index=mi, coll=coll)

    # ---- lit windows: one quad each, a hand's width proud of the wall
    WV, WC = [], []
    signs = []
    for bi, b in enumerate(boxes):
        if not b[9]: continue
        B = bld[b[10]]; S = STYLES[B['style']]
        z0, z1 = b[5], b[6]; fh = B['floor']
        i0 = int(math.ceil((z0 - b[8]) / fh - 1e-6)); nf = int((z1 - b[8]) / fh) - i0
        if nf < 1: continue
        dist = math.hypot(b[0], b[1])
        for k in range(4):
            ox, oy = O[bi, k]; tx, ty = T[bi, k]; nx_, ny_ = Nn[bi, k]; Lk = L[bi, k]
            mx, my = ox + tx * Lk / 2, oy + ty * Lk / 2
            facing = -(nx_ * mx + ny_ * my) / max(1.0, math.hypot(mx, my))      # 1: this side looks straight at the bridge
            if dist > 130 and facing < 0.08: continue
            nb = int(nbay[bi, k]); w_ = bw[bi, k]
            lit = _lit_rows(rng, nf, nb, B['frac'], B['run'], S['full'], S['dark'])
            if i0 == 0 and b[8] == STREET_Z and not B['far']:
                lit[0] = rng.random(nb) < 0.55                                  # shop fronts
            fl, bj = np.nonzero(lit)
            if len(fl) == 0: continue
            if B['run'] > 1: cls = rng.choice(4, size=nf, p=S['pal'])[fl]       # offices: one colour of tube per floor
            else: cls = rng.choice(4, size=len(fl), p=S['pal'])
            bright = np.clip(rng.lognormal(0.0, 0.38, len(fl)) * rng.lognormal(0.0, 0.2, nf)[fl], 0.25, 3.0).astype(np.float32)
            u0 = (bj + S['mull']) * w_; u1 = (bj + 1 - S['mull']) * w_
            v0 = b[8] + (fl + i0 + S['spand']) * fh; v1 = b[8] + (fl + i0 + 0.94) * fh
            bx_, by_ = ox + nx_ * 0.07, oy + ny_ * 0.07
            q = np.empty((len(fl), 4, 3), np.float32)
            q[:, 0, 0] = bx_ + tx * u0; q[:, 0, 1] = by_ + ty * u0; q[:, 0, 2] = v0
            q[:, 1, 0] = bx_ + tx * u1; q[:, 1, 1] = by_ + ty * u1; q[:, 1, 2] = v0
            q[:, 2, 0] = bx_ + tx * u1; q[:, 2, 1] = by_ + ty * u1; q[:, 2, 2] = v1
            q[:, 3, 0] = bx_ + tx * u0; q[:, 3, 1] = by_ + ty * u0; q[:, 3, 2] = v1
            WV.append(q); WC.append(WIN_COLS[cls] * bright[:, None])
            if bi == B['shaft'] and not B['far'] and 110 < dist < 460 and facing > 0.55 and z1 > -6 and (z1 - z0) > 30 and abs(my) > 70:
                signs.append((bi, k, facing))
    wv = np.concatenate(WV); wc = np.concatenate(WC)
    nwin = len(wv)
    wcol = np.empty((nwin, 4, 4), np.float32); wcol[:, :, :3] = wc[:, None, :]; wcol[:, :, 3] = rng.random(nwin, dtype=np.float32)[:, None]
    wuv = np.broadcast_to(np.array([(0, 0), (1, 0), (1, 1), (0, 1)], np.float32), (nwin, 4, 2))
    win = _mesh('world_windows', wv.reshape(-1, 3), mats=[_window_mat(1.55 * gain)],
                uvs={'UVMap': wuv}, corner_cols={'Col': wcol}, coll=coll)
    _quiet(win)

    # ---- the accents of the look reference: tall cyan and blue signs, a lit stair core or two, roof signs, red beacons
    SV, SC = [], []

    def face_quad(bi, k, u0, u1, v0, v1, off, color):
        ox, oy = O[bi, k]; tx, ty = T[bi, k]; nx_, ny_ = Nn[bi, k]
        px, py = ox + nx_ * off, oy + ny_ * off
        SV.append(np.array([[(px + tx * u0, py + ty * u0, v0), (px + tx * u1, py + ty * u1, v0), (px + tx * u1, py + ty * u1, v1), (px + tx * u0, py + ty * u0, v1)]], np.float32))
        SC.append(np.array([color], np.float32))

    rng.shuffle(signs)
    north = [s for s in signs if O[s[0], s[1]][1] > 0]; south = [s for s in signs if O[s[0], s[1]][1] < 0]
    n_sign = 0
    for group in (north, south):
        for (bi, k, facing) in group[:7]:
            z0, z1 = boxes[bi][5], boxes[bi][6]; Lk = L[bi, k]
            kind = rng.random()
            col = np.array((CYAN, CYAN, CYAN, BLUE, TEAL)[int(rng.integers(0, 5))]) * rng.uniform(0.8, 1.2)
            if kind < 0.6:      # a vertical sign: stacked panels on a corner or down the middle of the wall
                sw = rng.uniform(1.6, 3.2); u = Lk * float(rng.choice([0.06, 0.5, 0.94])) - sw / 2
                u = min(max(u, 0.3), Lk - sw - 0.3)
                top = z1 - rng.uniform(2, 7); bot = max(z0 + 6, top - rng.uniform(22, 48)); ph = rng.uniform(2.6, 5.0); z = bot
                while z + ph < top:
                    face_quad(bi, k, u, u + sw, z, z + ph * 0.86, 0.5, col * rng.uniform(0.75, 1.1)); z += ph
            else:               # a lit stair core: one bay of every floor, cold light
                fh = bld[boxes[bi][10]]['floor']; w_ = bw[bi, k]; j = int(rng.integers(0, max(1, int(nbay[bi, k]))))
                for f in range(int((z1 - z0) / fh)):
                    if rng.random() < 0.9:
                        face_quad(bi, k, (j + 0.1) * w_, (j + 0.9) * w_, z0 + (f + 0.2) * fh, z0 + (f + 0.95) * fh, 0.09, col * 0.55 * rng.uniform(0.7, 1.1))
            n_sign += 1
    tall = [(bi, k, f) for (bi, k, f) in signs if boxes[bi][6] > 4.0]
    for (bi, k, facing) in tall[:(6 if fast else 14)]:   # a name on the parapet: too far to read, bright enough to place the tower
        z1 = boxes[bi][6]; Lk = L[bi, k]; sw = min(Lk * 0.5, rng.uniform(4, 9)); sh = rng.uniform(1.3, 2.4)
        u = rng.uniform(0.6, max(0.7, Lk - sw - 0.6))
        col = np.array(((1.0, 0.96, 0.9), (1.0, 0.05, 0.03), (0.25, 0.5, 1.0), CYAN)[int(rng.integers(0, 4))]) * rng.uniform(0.5, 0.9)
        face_quad(bi, k, u, u + sw, z1 - sh - 0.5, z1 - 0.5, 0.3, col)
    if SV:
        sv = np.concatenate(SV); sc = np.concatenate(SC)
        scol = np.ones((len(sv), 4, 4), np.float32); scol[:, :, :3] = sc[:, None, :]
        _quiet(_mesh('world_signs', sv.reshape(-1, 3), mats=[_emit_mat('world_sign_light', 'Col', 15.0 * gain)], corner_cols={'Col': scol}, coll=coll))
    bq = np.concatenate([_box_quads(x - s / 2, x + s / 2, y - s / 2, y + s / 2, z - s / 2, z + s / 2, bottom=True) for x, y, z, s in beacons])
    _quiet(_mesh('world_beacons', bq.reshape(-1, 3), mats=[_glow_mat('world_beacon_light', (1.0, 0.02, 0.012), 22.0 * gain)], coll=coll))
    return dict(blocks=blocks, parks=parks, boxes=len(boxes), buildings=len(bld), windows=nwin, signs=n_sign, beacons=len(beacons))


# ================================================================ the street level
def _car_template():
    """A saloon in boxes: body, glasshouse, tyres. +Y is forward, the origin is on the road under its middle.
    Returns (quads, part) where part is 0 paint, 1 glass, 2 tyre, and the head and tail lamp quads."""
    body = _box_quads(-0.875, 0.875, -2.15, 2.15, 0.24, 0.82, bottom=True)
    b0 = [(-0.80, -1.45), (0.80, -1.45), (0.80, 0.75), (-0.80, 0.75)]; b1 = [(-0.66, -1.05), (0.66, -1.05), (0.66, 0.30), (-0.66, 0.30)]
    cab = [[(*b0[k], 0.82), (*b0[(k + 1) % 4], 0.82), (*b1[(k + 1) % 4], 1.34), (*b1[k], 1.34)] for k in range(4)]
    top = [[(*b1[0], 1.34), (*b1[1], 1.34), (*b1[2], 1.34), (*b1[3], 1.34)]]
    wheels = [_box_quads(sx * 0.80 - 0.12, sx * 0.80 + 0.12, sy * 1.35 - 0.33, sy * 1.35 + 0.33, 0.0, 0.66) for sx in (-1, 1) for sy in (-1, 1)]
    quads = np.concatenate([body, np.array(cab, np.float32), np.array(top, np.float32)] + wheels)
    part = np.concatenate([np.zeros(len(body), np.int32), np.ones(4, np.int32), np.zeros(1, np.int32), np.full(20, 2, np.int32)])
    head = np.array([[(x0, 2.16, 0.56), (x0 + 0.36, 2.16, 0.56), (x0 + 0.36, 2.16, 0.72), (x0, 2.16, 0.72)] for x0 in (-0.82, 0.46)], np.float32)[:, ::-1]
    tail = np.array([[(x0, -2.16, 0.64), (x0 + 0.34, -2.16, 0.64), (x0 + 0.34, -2.16, 0.78), (x0, -2.16, 0.78)] for x0 in (-0.82, 0.48)], np.float32)
    return quads, part, head, tail


def _place(quads, x, y, z, ang):
    """Copies of a template (q, 4, 3) at n places, turned about Z: (n, q, 4, 3)."""
    c, s = np.cos(ang)[:, None, None], np.sin(ang)[:, None, None]
    out = np.empty((len(x), *quads.shape), np.float32)
    out[..., 0] = quads[None, ..., 0] * c - quads[None, ..., 1] * s + x[:, None, None]
    out[..., 1] = quads[None, ..., 0] * s + quads[None, ..., 1] * c + y[:, None, None]
    out[..., 2] = quads[None, ..., 2] + z[:, None, None]
    return out


def _fans(cx, cy, cz, ax, ay, ang, color, segs=14):
    """Soft pools of light: discs whose colour fades from the middle to nothing at the rim. ax, ay: half axes; ang: turn about Z.
    Returns (verts (n, v, 3), tris (n, t, 3), colours (n, v, 4))."""
    n = len(cx)
    t = np.linspace(0, 2 * PI, segs, endpoint=False)
    ring = np.stack([np.cos(t), np.sin(t)], -1)
    loc = np.concatenate([np.zeros((1, 2)), ring * 0.42, ring])                  # centre, inner ring, rim
    lx = loc[None, :, 0] * ax[:, None]; ly = loc[None, :, 1] * ay[:, None]
    c, s = np.cos(ang)[:, None], np.sin(ang)[:, None]
    v = np.empty((n, len(loc), 3), np.float32)
    v[..., 0] = cx[:, None] + lx * c - ly * s; v[..., 1] = cy[:, None] + lx * s + ly * c; v[..., 2] = cz[:, None]
    fall = np.concatenate([[1.0], np.full(segs, 0.42), np.zeros(segs)]).astype(np.float32)
    col = np.ones((n, len(loc), 4), np.float32); col[..., :3] = color[:, None, :] * fall[None, :, None]
    k = np.arange(segs); k2 = (k + 1) % segs
    tris = np.concatenate([np.stack([np.zeros(segs, np.int64), 1 + k, 1 + k2], -1), np.stack([1 + k, 1 + segs + k, 1 + segs + k2], -1),
                           np.stack([1 + k, 1 + segs + k2, 1 + k2], -1)]).astype(np.int32)
    tr = tris[None] + (np.arange(n, dtype=np.int32) * len(loc))[:, None, None]
    return v, tr, col


def _strip(pts_l, pts_r, z_l, z_r):
    """Quads between two polylines (n, 2), wound so the normal is up when 'l' is to the left of travel."""
    def col(p, z): return np.concatenate([p, np.full((len(p), 1), z)], 1)
    return np.stack([col(pts_r[:-1], z_r), col(pts_r[1:], z_r), col(pts_l[1:], z_l), col(pts_l[:-1], z_l)], 1).astype(np.float32)


def _auto_uv(verts):
    """UVs in metres for loose quads (n * 4, 3): level faces take (x, y), walls take (run, z)."""
    q = np.asarray(verts, np.float32).reshape(-1, 4, 3)
    level = (np.ptp(q[:, :, 2], axis=1) < 1e-4)[:, None, None]
    return np.where(level, q[:, :, :2], np.stack([q[:, :, 0] + q[:, :, 1], q[:, :, 2]], -1)).reshape(-1, 2)


def _streets(ctx, rng, coll, plan, gain):
    fast = bool(ctx.get('fast', False))
    blocks, parks = plan['blocks'], plan['parks']
    m_road = pbr('world_road', 'concrete', metres=2.5, tint=(0.105, 0.11, 0.12), rough_mul=0.5, coat=0.55, coat_rough=0.07, wet=dict(amount=0.75, scale=0.22))
    m_pave = pbr('world_paving', 'granite', tint=(0.55, 0.55, 0.58), rough_mul=0.7, coat=0.3, wet=dict(amount=0.5, scale=0.6))
    m_conc = pbr('world_deck', 'concrete', tint=(0.42, 0.42, 0.45), rough_mul=0.8, coat=0.3, grime=dict(amount=0.6, scale=1.2), wet=dict(amount=0.5, scale=0.3))
    m_paint = solid('world_road_paint', (0.60, 0.60, 0.55), rough=0.35, coat=0.5)
    m_pole = pbr('world_pole', 'graphite', coat=0.3)
    m_bark = solid('world_bark', (0.035, 0.028, 0.022), rough=0.8)
    m_leaf = _leaf_mat()
    paints = [solid(f'world_car_{i}', c, rough=0.28, metallic=mt, coat=1.0) for i, (c, mt) in enumerate(
        [((0.012, 0.012, 0.014), 0.0), ((0.10, 0.10, 0.11), 0.6), ((0.42, 0.43, 0.45), 0.8), ((0.55, 0.55, 0.53), 0.0), ((0.22, 0.012, 0.012), 0.3), ((0.015, 0.03, 0.10), 0.4)])]
    m_cglass = solid('world_car_glass', (0.01, 0.012, 0.015), rough=0.03, coat=1.0)
    m_tyre = solid('world_tyre', (0.012, 0.012, 0.012), rough=0.75)
    lamps = []      # x, y, base z, pole height, arm angle, arm length, real light
    cars = []       # x, y, z, heading, real light
    trees = []      # x, y, base z, height, crown radius, detail
    names = []

    # ---- ground: one wet sheet of road, and a raised slab of paving under every block (the kerbs)
    gq = np.array([[(-1700, -1700, STREET_Z), (1700, -1700, STREET_Z), (1700, 1700, STREET_Z), (-1700, 1700, STREET_Z)]], np.float32)
    names.append(_mesh('world_road', gq.reshape(-1, 3), mats=[m_road], uvs={'UVMap': gq.reshape(-1, 3)[:, :2]}, coll=coll).name)
    sl = []
    for x0, x1, y0, y1, _ in blocks:
        ax0 = math.copysign(ROAD_HALF, x0) if abs(x0) == TOWER_FACE else x0 - 2.0
        ax1 = math.copysign(ROAD_HALF, x1) if abs(x1) == TOWER_FACE else x1 + 2.0
        sl.append(_box_quads(min(ax0, ax1), max(ax0, ax1), y0 - 2.0, y1 + 2.0, STREET_Z - 0.05, STREET_Z + 0.15))
    sl = np.concatenate(sl).reshape(-1, 3)
    slab = _mesh('world_paving', sl, mats=[m_pave], uvs={'UVMap': _auto_uv(sl)}, coll=coll)
    names.append(slab.name)

    # ---- paint: the avenue's lanes, zebra crossings and stop lines; a dashed centre line on every other street
    PQ = []
    zp = STREET_Z + 0.012
    cross = sorted([(s * c - hw, s * c + hw) for c, hw in EW_STREETS for s in (1, -1)])
    segs = []; a = -420.0
    for c0, c1 in cross:
        segs.append((a, c0)); a = c1
    segs.append((a, 420.0))

    def rects(x0, x1, y0, y1):
        x0, x1, y0, y1 = (np.atleast_1d(np.asarray(v, np.float32)) for v in (x0, x1, y0, y1))
        n = max(len(x0), len(x1), len(y0), len(y1))
        x0, x1, y0, y1 = (np.broadcast_to(v, (n,)) for v in (x0, x1, y0, y1))
        z = np.full(n, zp, np.float32)
        PQ.append(np.stack([np.stack([x0, y0, z], -1), np.stack([x1, y0, z], -1), np.stack([x1, y1, z], -1), np.stack([x0, y1, z], -1)], 1))

    for y0, y1 in segs:
        for xc in (-0.16, 0.16): rects(xc - 0.055, xc + 0.055, y0 + 5.5, y1 - 5.5)              # double centre line
        for xc in (-4.72, 4.72): rects(xc - 0.05, xc + 0.05, y0 + 5.5, y1 - 5.5)                # edge lines
        d = np.arange(y0 + 6.0, y1 - 9.0, 7.5)
        for xc in (-2.5, 2.5): rects(xc - 0.055, xc + 0.055, d, d + 3.0)                         # lane dashes
        zx = np.arange(-4.5, 4.5, 1.0)
        for yz in (y0 + 1.2, y1 - 4.2):
            if yz > -421 and yz < 417: rects(zx, zx + 0.5, yz, yz + 3.0)                         # zebra
        for ys in (y0 + 4.9, y1 - 5.3): rects(-4.8, 4.8, ys, ys + 0.4)                           # stop lines
    for c, hw in EW_STREETS:
        for s in (1, -1):
            d = np.arange(-400.0, 400.0, 9.0)
            d = d[np.min(np.abs(np.abs(d[:, None]) - np.array([cc for cc, _ in NS_STREETS])[None, :]), 1) > 12]
            rects(d, d + 3.0, s * c - 0.06, s * c + 0.06)
    for c, hw in NS_STREETS[1:]:
        for s in (1, -1):
            d = np.arange(-410.0, 410.0, 9.0)
            d = d[np.min(np.abs(np.abs(d[:, None]) - np.array([cc for cc, _ in EW_STREETS])[None, :]), 1) > 12]
            rects(s * c - 0.06, s * c + 0.06, d, d + 3.0)
    pq = np.concatenate(PQ).reshape(-1, 3)
    names.append(_mesh('world_road_paint', pq, mats=[m_paint], uvs={'UVMap': _auto_uv(pq)}, coll=coll).name)

    def in_cross(y, pad=3.0):
        return any(c0 - pad < y < c1 + pad for c0, c1 in cross)

    # ---- the avenue under the span: lamps both sides, a tree every few metres, two lanes each way (India keeps left)
    for i, y in enumerate(np.arange(-408.0, 409.0, 24.0)):
        if in_cross(y, 1.0): continue
        s = 1 if i % 2 else -1
        lamps.append((s * 5.7, y, STREET_Z + 0.15, 9.5, PI if s > 0 else 0.0, 2.1, abs(y) < 100))
    for s in (1, -1):
        y = -412.0 + rng.uniform(0, 5)
        while y < 412:
            if not in_cross(y, 2.0) and all(abs(y - l[1]) > 2.5 or l[0] * s < 0 for l in lamps):
                trees.append((s * 6.1 + rng.uniform(-0.15, 0.15), y, STREET_Z + 0.15, rng.uniform(6.4, 9.0), rng.uniform(1.9, 2.7), 2 if abs(y) < 140 else 1))
            y += rng.uniform(7.0, 10.5)
    for lane, head in ((-3.75, PI / 2), (-1.25, PI / 2), (1.25, -PI / 2), (3.75, -PI / 2)):
        y = -415.0 + rng.uniform(0, 30)
        while y < 415:
            cars.append((lane + rng.uniform(-0.15, 0.15), y, STREET_Z, head, abs(y) < 80))
            y += rng.uniform(6.0, 8.0) if (in_cross(y + head / (PI / 2) * 14.0, 6.0) and not in_cross(y, 0.0) and rng.random() < 0.7) else rng.uniform(14.0, 70.0)   # a short queue at each light
    # ---- every other street: a lamp every 34 m, trees along the kerb, thin traffic
    for c, hw in NS_STREETS[1:]:
        for s in (1, -1):
            xc = s * c
            for y in np.arange(-400.0, 401.0, 34.0) + rng.uniform(0, 20):
                lamps.append((xc + (hw - 1.3), y, STREET_Z + 0.15, 9.0, PI, 2.4, False))
            for side in (1, -1):
                for y in np.arange(-405.0, 405.0, 13.0):
                    if rng.random() < 0.55 and not in_cross(y, 1.0): trees.append((xc + side * (hw - 0.9), y + rng.uniform(-3, 3), STREET_Z + 0.15, rng.uniform(5.5, 8.5), rng.uniform(1.7, 2.6), 1))
            for lane, head in ((-2.0, PI / 2), (2.0, -PI / 2)):
                y = -400.0 + rng.uniform(0, 80)
                while y < 400:
                    cars.append((xc + lane, y, STREET_Z, head, False)); y += rng.uniform(18.0, 120.0)
    for c, hw in EW_STREETS:
        for s in (1, -1):
            yc = s * c
            for x in np.arange(-380.0, 381.0, 34.0) + rng.uniform(0, 20):
                if abs(x) < 9: continue
                lamps.append((x, yc + (hw - 1.3), STREET_Z + 0.15, 9.0, -PI / 2, 2.4, False))
            for side in (1, -1):
                for x in np.arange(-385.0, 385.0, 13.0):
                    if rng.random() < 0.5 and min(abs(abs(x) - cc) for cc, _ in NS_STREETS) > 11: trees.append((x + rng.uniform(-3, 3), yc + side * (hw - 0.9), STREET_Z + 0.15, rng.uniform(5.5, 8.5), rng.uniform(1.7, 2.6), 1))
            for lane, head in ((-2.0, PI), (2.0, 0.0)):                              # westbound on the north side
                x = -380.0 + rng.uniform(0, 80)
                while x < 380:
                    cars.append((x, yc - lane, STREET_Z, head, False)); x += rng.uniform(18.0, 120.0)
    # ---- small parks and yards: dark planting with a path lamp or two
    for x0, x1, y0, y1 in parks:
        n = int((x1 - x0) * (y1 - y0) / 55.0)
        for _ in range(n):
            x, y = rng.uniform(x0 + 2, x1 - 2), rng.uniform(y0 + 2, y1 - 2)
            if abs(y - float(fly_y(x))) < 9.5 and y > 0: continue
            trees.append((x, y, STREET_Z + 0.15, rng.uniform(5.0, 10.0), rng.uniform(1.8, 3.4), 1))
        for _ in range(max(1, n // 14)):
            lamps.append((rng.uniform(x0 + 3, x1 - 3), rng.uniform(y0 + 3, y1 - 3), STREET_Z + 0.15, 4.5, rng.uniform(0, 6.28), 0.5, False))

    # ---- the flyover north of the bridge: a deck on piers that swings across the grid, lit and carrying traffic
    FQ = []
    fx = np.arange(-436.0, 437.0, 6.0); fy = fly_y(fx)
    P = np.stack([fx, fy], -1); tg = np.gradient(P, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True)
    nr = np.stack([-tg[:, 1], tg[:, 0]], -1)
    Lf, Rf = P + nr * 6.6, P - nr * 6.6
    FQ.append(_strip(Lf, Rf, FLY_Z, FLY_Z))                                         # deck top
    FQ.append(_strip(Rf, Lf, FLY_Z - 1.3, FLY_Z - 1.3))                             # soffit
    for E, sgn in ((Lf, 1), (Rf, -1)):
        o = E + nr * 0.02 * sgn; i_ = E - nr * 0.28 * sgn
        if sgn > 0:
            FQ.append(_strip_v(o, FLY_Z - 1.3, FLY_Z + 0.95, outward=True)); FQ.append(_strip_v(i_, FLY_Z, FLY_Z + 0.95, outward=False)); FQ.append(_strip(o, i_, FLY_Z + 0.95, FLY_Z + 0.95))
        else:
            FQ.append(_strip_v(o, FLY_Z - 1.3, FLY_Z + 0.95, outward=False)); FQ.append(_strip_v(i_, FLY_Z, FLY_Z + 0.95, outward=True)); FQ.append(_strip(i_, o, FLY_Z + 0.95, FLY_Z + 0.95))
    pier = np.arange(3, len(fx) - 3, 6)
    ang = np.arctan2(tg[pier, 1], tg[pier, 0])
    ps, _, _, _, _, _ = _boxes(P[pier, 0], P[pier, 1], np.full(len(pier), 1.6), np.full(len(pier), 3.4), ang, np.full(len(pier), STREET_Z), np.full(len(pier), FLY_Z - 1.3))
    FQ.append(ps.reshape(-1, 4, 3))
    fq = np.concatenate(FQ).reshape(-1, 3)
    names.append(_mesh('world_flyover', fq, mats=[m_conc], uvs={'UVMap': _auto_uv(fq)}, coll=coll).name)
    for i in range(2, len(fx) - 2, 5):
        s = 1 if (i // 5) % 2 else -1
        base = P[i] + nr[i] * 6.3 * s
        lamps.append((base[0], base[1], FLY_Z + 0.95, 7.0, math.atan2(-nr[i, 1] * s, -nr[i, 0] * s), 2.2, False))
    for off, dirn in ((4.7, 1), (1.7, 1), (-1.7, -1), (-4.7, -1)):                  # eastbound on the north side
        i = rng.uniform(0, 8)
        while i < len(fx) - 1:
            k = int(i); f = i - k
            p = P[k] * (1 - f) + P[k + 1] * f + nr[k] * off
            cars.append((p[0], p[1], FLY_Z, math.atan2(tg[k, 1], tg[k, 0]) + (0 if dirn > 0 else PI), False))
            i += rng.uniform(2.0, 11.0)

    # ---- build: lamps
    LA = np.array(lamps, np.float64)
    if fast: LA = LA[(np.hypot(LA[:, 0], LA[:, 1]) < 330) | (LA[:, 6] > 0)]
    near = np.hypot(LA[:, 0], LA[:, 1]) < 300
    bx = Builder()
    lens_q = []; pool_c = []; pool_col = []
    lamp_lights = []
    for (x, y, zb_, h, a, arm, real), nearby in zip(LA, near):
        hx, hy = x + math.cos(a) * arm, y + math.sin(a) * arm
        if nearby:
            bx.box((0.16, 0.16, h), (x, y, zb_ + h / 2))
            bx.beam((x, y, zb_ + h - 0.1), (hx, hy, zb_ + h - 0.02), 0.09, 0.09)
            bx.box((0.78, 0.36, 0.11), (hx, hy, zb_ + h - 0.02), rot=(0, 0, a))
        lz = zb_ + h - 0.105
        q = _box_quads(-0.3, 0.3, -0.13, 0.13, -0.035, 0.0, bottom=True)
        lens_q.append(_place(q, np.array([hx]), np.array([hy]), np.array([lz]), np.array([a]))[0])
        ground = FLY_Z if zb_ > FLY_Z else STREET_Z
        if real:
            d = bpy.data.lights.new('world_lamp', 'SPOT'); d.energy = 2600.0 * gain; d.color = LAMP_WARM
            d.spot_size = math.radians(150); d.spot_blend = 0.55; d.shadow_soft_size = 0.12
            o = link(bpy.data.objects.new(f'world_lamp_{len(lamp_lights)}', d), coll); o.location = (hx, hy, lz - 0.06)
            lamp_lights.append(o.name)
        else:
            pool_c.append((hx, hy, ground + 0.03, 9.0 if h > 6 else 5.0, 9.0 if h > 6 else 5.0, 0.0)); pool_col.append(np.array(LAMP_WARM) * 0.085)
    names.append(bx.obj('world_lamp_posts', m_pole, coll=coll).name)
    _quiet(_mesh('world_lamp_lenses', np.concatenate(lens_q).reshape(-1, 3), mats=[_glow_mat('world_lamp_light', LAMP_WARM, 34.0 * gain)], coll=coll))

    # ---- build: cars
    CA = np.array(cars, np.float64)
    if fast: CA = CA[(np.hypot(CA[:, 0], CA[:, 1]) < 300) | (CA[:, 4] > 0)]
    tq, part, head, tail = _car_template()
    n = len(CA)
    ang = (CA[:, 3] - PI / 2).astype(np.float32)
    cq = _place(tq, CA[:, 0], CA[:, 1], CA[:, 2], ang)
    paint = rng.choice(len(paints), size=n, p=(0.22, 0.2, 0.2, 0.24, 0.07, 0.07))
    mi = np.where(part[None, :] == 0, paint[:, None], len(paints) - 1 + part[None, :]).astype(np.int32)
    names.append(_mesh('world_cars', cq.reshape(-1, 3), mats=paints + [m_cglass, m_tyre], mat_index=np.repeat(mi.reshape(-1), 1), coll=coll).name)
    hq = _place(head, CA[:, 0], CA[:, 1], CA[:, 2], ang); tl = _place(tail, CA[:, 0], CA[:, 1], CA[:, 2], ang)
    _quiet(_mesh('world_headlamps', hq.reshape(-1, 3), mats=[_glow_mat('world_head_light', (1.0, 0.93, 0.80), 55.0 * gain)], coll=coll))
    _quiet(_mesh('world_tail_lamps', tl.reshape(-1, 3), mats=[_glow_mat('world_tail_light', (1.0, 0.03, 0.01), 16.0 * gain)], coll=coll))
    car_lights = []
    for (x, y, z, hd, real) in CA:
        fx_, fy_ = math.cos(hd), math.sin(hd)
        if real:
            d = bpy.data.lights.new('world_headlight', 'SPOT'); d.energy = 5200.0 * gain; d.color = (1.0, 0.92, 0.78)
            d.spot_size = math.radians(62); d.spot_blend = 0.6; d.shadow_soft_size = 0.08
            o = link(bpy.data.objects.new(f'world_headlight_{len(car_lights)}', d), coll); o.location = (x + fx_ * 2.25, y + fy_ * 2.25, z + 0.66)
            lib.aim(o, (x + fx_ * 14.0, y + fy_ * 14.0, z - 0.6)); car_lights.append(o.name)
        else:
            pool_c.append((x + fx_ * 8.0, y + fy_ * 8.0, z + 0.03, 6.5, 2.3, hd)); pool_col.append(np.array((1.0, 0.93, 0.80)) * 0.16)
            pool_c.append((x - fx_ * 3.2, y - fy_ * 3.2, z + 0.03, 1.6, 1.4, hd)); pool_col.append(np.array((1.0, 0.04, 0.01)) * 0.05)
    PC = np.array(pool_c, np.float64)
    v, tr, col = _fans(PC[:, 0], PC[:, 1], PC[:, 2], PC[:, 3], PC[:, 4], PC[:, 5], np.array(pool_col, np.float32))
    pools = _mesh('world_light_pools', v.reshape(-1, 3), tr.reshape(-1, 3), mats=[_emit_mat('world_pool_light', 'Col', 1.0 * gain, additive=True)],
                  point_cols={'Col': col.reshape(-1, 4)}, coll=coll)
    _quiet(pools)

    # ---- build: trees
    TR = np.array(trees, np.float64)
    if fast: TR = TR[np.hypot(TR[:, 0], TR[:, 1]) < 320]
    for det, sub, nb in ((2, 2, 7), (1, 1, 5)):
        t = TR[TR[:, 5] == det]
        if not len(t): continue
        iv, itri = _ico(sub); V = len(iv); nt_ = len(t)
        r = t[:, 4]
        cc = t[:, :3] + np.stack([np.zeros(nt_), np.zeros(nt_), t[:, 3] - 0.85 * r], -1)
        off = rng.normal(0, 1, (nt_, nb, 3)) * np.array([0.55, 0.55, 0.3]) * r[:, None, None]; off[:, 0] = 0
        rad = r[:, None] * rng.uniform(0.42, 0.68, (nt_, nb)); rad[:, 0] = r * 0.74
        lump = rng.uniform(0.8, 1.22, (nt_, nb, V, 1))
        vv = cc[:, None, None, :] + off[:, :, None, :] + iv[None, None] * (rad[:, :, None, None] * lump) * np.array([1, 1, 0.82])
        ff = itri[None, None] + (np.arange(nt_ * nb, dtype=np.int32) * V).reshape(nt_, nb, 1, 1)
        names.append(_mesh(f'world_trees_{det}', vv.reshape(-1, 3), ff.reshape(-1, 3), mats=[m_leaf], smooth=True, coll=coll).name)
    a5 = np.linspace(0, 2 * PI, 5, endpoint=False)
    ring = np.stack([np.cos(a5), np.sin(a5)], -1) * 0.16
    tb = np.concatenate([TR[:, None, :2] + ring[None], np.broadcast_to(TR[:, None, 2:3], (len(TR), 5, 1))], -1)
    tt = np.concatenate([TR[:, None, :2] + ring[None] * 0.7, np.broadcast_to((TR[:, 2] + TR[:, 3] - TR[:, 4])[:, None, None], (len(TR), 5, 1))], -1)
    k = np.arange(5); k2 = (k + 1) % 5
    tq_ = np.stack([tb[:, k], tb[:, k2], tt[:, k2], tt[:, k]], 2)
    names.append(_mesh('world_tree_trunks', tq_.reshape(-1, 3), mats=[m_bark], coll=coll).name)
    return dict(lamps=len(LA), cars=n, trees=len(TR), lamp_lights=lamp_lights, car_lights=car_lights, objects=names)


def _strip_v(pts, z0, z1, outward=True):
    """A vertical wall along a polyline (n, 2)."""
    a = np.concatenate([pts[:-1], np.full((len(pts) - 1, 1), z0)], 1); b = np.concatenate([pts[1:], np.full((len(pts) - 1, 1), z0)], 1)
    c = np.concatenate([pts[1:], np.full((len(pts) - 1, 1), z1)], 1); d = np.concatenate([pts[:-1], np.full((len(pts) - 1, 1), z1)], 1)
    q = np.stack([a, b, c, d], 1).astype(np.float32)
    return q if not outward else q[:, ::-1]


def build(ctx=None):
    """The city and the sky. Returns plain data for the director (see the return statement)."""
    ctx = ctx or {}
    t0 = time.time()
    rng = np.random.default_rng(int(ctx.get('seed', 11)))
    gain = float(ctx.get('city_gain', 1.0))
    coll = _coll('world')
    sky = _sky(ctx)
    haze = _haze(ctx, coll)
    plan = _city(ctx, rng, coll, gain)
    st = _streets(ctx, rng, coll, plan, gain)
    info = dict(
        street_z=STREET_Z, flyover_z=FLY_Z, avenue=dict(axis='Y', road_half=ROAD_HALF, footpath_to=TOWER_FACE, traffic='keeps left'),
        world=sky.name, haze=haze, collection='world',
        lights=st['lamp_lights'] + st['car_lights'],
        reserved='Nothing is built for |x| between 7 and 62 with |y| under 24 (the two end towers) except a set-back base up to z = -14 '
                 '(objects are part of world_city; pass tower_bases=False to leave it out).',
        counts=dict(buildings=plan['buildings'], boxes=plan['boxes'], windows=plan['windows'], signs=plan['signs'], beacons=plan['beacons'],
                    lamps=st['lamps'], cars=st['cars'], trees=st['trees']),
        seconds=round(time.time() - t0, 2))
    print('WORLD built in %.2f s' % (time.time() - t0), info['counts'], flush=True)
    return info


# ================================================================ the rain: shapes
RAIN_WIND = (0.03, -0.085)      # metres a drop drifts east and north for each metre it falls: a light wind out of the north
RAIN_TOP = 6.2                  # drops are followed from here down; above it nothing lights them


def _lathe(prof, seg):
    """Turn a profile [(r, z), ...] about Z. Walk the profile from the outside in (or up the outside and down the inside)
    and the normals face out of the water. Returns verts (P, seg, 3) and quads ((P - 1) * seg, 4)."""
    prof = np.asarray(prof, np.float32); P = len(prof)
    phi = np.linspace(0, 2 * PI, seg, endpoint=False)
    v = np.empty((P, seg, 3), np.float32)
    v[..., 0] = prof[:, None, 0] * np.cos(phi)[None]; v[..., 1] = prof[:, None, 0] * np.sin(phi)[None]; v[..., 2] = prof[:, None, 1]
    p = np.arange(P - 1)[:, None]; k = np.arange(seg)[None]; k2 = (k + 1) % seg
    q = np.stack([p * seg + k, p * seg + k2, (p + 1) * seg + k2, (p + 1) * seg + k], -1).reshape(-1, 4).astype(np.int32)
    return v, q


def _tris(q):
    return np.concatenate([q[:, (0, 1, 2)], q[:, (0, 2, 3)]])


def _dome(seg, rings, theta=55.0, wobble=0.0, sag=0.0, tail=0.0, seed=0):
    """A bead: an open cap of water on a surface at z = 0, radius 1, with the contact angle theta. The rim is the first ring.
    wobble: uneven outline. sag: the bulge slides towards -y (down a pane). tail: drawn out towards +y, a running drop."""
    r = np.random.default_rng(seed)
    th = math.radians(theta); R = 1.0 / math.sin(th)
    rho = np.cos(np.linspace(0, PI / 2, rings + 1))
    v, q = _lathe(np.stack([rho, np.sqrt(R * R - rho * rho) - R * math.cos(th)], -1), seg)
    if wobble:
        phi = np.linspace(0, 2 * PI, seg, endpoint=False)
        out = 1 + wobble * (r.uniform(0.4, 1) * np.cos(2 * phi + r.uniform(0, 6.3)) + 0.6 * r.uniform(0.3, 1) * np.cos(3 * phi + r.uniform(0, 6.3)))
        v[..., :2] *= out[None, :, None]
    top = v[..., 2].max()
    if tail:
        up = np.clip(v[..., 1], 0, None)
        v[..., 0] *= 1 - 0.62 * (up / (up.max() + 1e-6)) ** 0.8
        v[..., 1] += tail * up ** 1.4
        v[..., 2] *= 1 - 0.55 * (up / (up.max() + 1e-6))
    if sag:
        v[..., 2] *= 1 - 0.38 * sag * np.clip(v[..., 1], -1, 1)
        v[..., 1] -= 0.3 * sag * (v[..., 2] / top)
    return v.reshape(-1, 3), _tris(q)


def _puddle(seed, seg=48, rings=18):
    """A small sheet of standing water, radius about 1 and depth 1 (scale it), with rings spreading from where drops just fell."""
    r = np.random.default_rng(seed)
    rho = np.cos(np.linspace(0, PI / 2, rings + 1)) ** 0.75
    v, q = _lathe(np.stack([rho, (1 - rho ** 6) ** 0.55], -1), seg)
    phi = np.linspace(0, 2 * PI, seg, endpoint=False)
    out = np.ones(seg)
    for m in range(2, 6): out += r.uniform(0.0, 0.26) / m ** 0.6 * np.cos(m * phi + r.uniform(0, 6.3))
    v[..., :2] *= (out / out.max())[None, :, None]
    edge = np.clip((1 - rho) / 0.25, 0, 1)[:, None]
    for _ in range(int(r.integers(1, 4))):
        c = r.uniform(-0.45, 0.45, 2); lam = r.uniform(0.07, 0.11); r0 = r.uniform(0.08, 0.3)
        d = np.hypot(v[..., 0] - c[0], v[..., 1] - c[1])
        for j in range(3):
            t = (d - (r0 + j * lam * 1.9)) / lam
            v[..., 2] += 0.26 / (1 + 0.6 * j) * np.cos(PI * t) * np.exp(-t * t * 2.2) * edge
    return v.reshape(-1, 3), _tris(q)


def _rings(n, seg=44):
    """Ripple rings on a wet film: n low crests, the outer one of radius 1, height 1 (scale it)."""
    V, F, off = [], [], 0
    for j in range(n):
        rad = 1.0 - 0.36 * j; hw = 0.07; amp = 1.0 - 0.3 * j
        prof = [(rad + hw, 0.0), (rad + hw * 0.5, 0.7 * amp), (rad, amp), (rad - hw * 0.5, 0.7 * amp), (rad - hw, 0.0)]
        v, q = _lathe(prof, seg)
        V.append(v.reshape(-1, 3)); F.append(_tris(q) + off); off += v.shape[0] * v.shape[1]
    return np.concatenate(V), np.concatenate(F)


def _crown(stage, seed):
    """A drop hitting a wet floor, frozen. Crater radius 1 (about 6 mm). 0: the crown going up, 1: the crown at full height
    throwing beads off its points, 2: the crown gone, a jet standing in the middle with a bead leaving its tip."""
    r = np.random.default_rng(seed)
    V, F, off = [], [], 0

    def add(v, f):
        nonlocal off
        V.append(v.reshape(-1, 3)); F.append(f + off); off += v.reshape(-1, 3).shape[0]

    iv, itri = _ico(1)
    if stage < 2:
        nf = int(r.integers(9, 14)); seg = nf * 4
        h = 0.55 if stage == 0 else 1.0; lean = 0.75 if stage == 0 else 1.0
        prof = np.array([(0.60, 0.0), (0.80, 0.30), (0.96, 0.66), (1.05, 0.93), (1.07, 1.0), (1.01, 0.93), (0.90, 0.60), (0.72, 0.22), (0.50, 0.04), (0.0, 0.07)], np.float32)
        prof[:, 1] *= h; prof[:5, 0] = 0.6 + (prof[:5, 0] - 0.6) * lean; prof[5:8, 0] = 0.6 + (prof[5:8, 0] - 0.6) * lean
        v, q = _lathe(prof, seg)
        phi = np.linspace(0, 2 * PI, seg, endpoint=False); ph = r.uniform(0, 6.3)
        finger = np.clip(np.cos(nf * phi + ph), 0, None) ** 3
        wgt = np.clip((prof[:, 1] / h - 0.5) / 0.5, 0, 1)[:, None]
        v[..., 2] *= 1 + (0.6 if stage else 0.35) * wgt * finger[None]
        v[..., :2] *= (1 + 0.10 * wgt * finger[None])[..., None]
        add(v, _tris(q))
        for i in range(nf):
            if r.random() < (0.85 if stage else 0.5):
                a = (2 * PI * i - ph) / nf; rr = r.uniform(1.18, 1.6); zz = h * r.uniform(1.25, 2.1); s = r.uniform(0.055, 0.11)
                add(iv * s + np.array([rr * math.cos(a), rr * math.sin(a), zz], np.float32), itri)
    else:
        prof = [(1.9, 0.0), (1.66, 0.13), (1.45, 0.2), (1.24, 0.12), (1.0, 0.02), (0.34, 0.0), (0.19, 0.42), (0.12, 1.05), (0.105, 1.55), (0.0, 1.74)]
        v, q = _lathe(prof, 28); add(v, _tris(q))
        add(iv * 0.15 + np.array([0.02, 0.0, 2.2], np.float32), itri)
        for i in range(4):
            a = r.uniform(0, 6.3); add(iv * r.uniform(0.04, 0.07) + np.array([1.5 * math.cos(a), 1.5 * math.sin(a), r.uniform(0.3, 0.9)], np.float32), itri)
    return np.concatenate(V), np.concatenate(F)


def _proto(name, verts, tris, mat):
    """A shape to be instanced. It is never linked into the scene: geometry nodes pull it in."""
    me = bpy.data.meshes.new(name)
    verts = np.ascontiguousarray(verts, np.float32); tris = np.ascontiguousarray(tris, np.int32)
    me.vertices.add(len(verts)); me.loops.add(tris.size); me.polygons.add(len(tris))
    me.vertices.foreach_set('co', verts.reshape(-1)); me.loops.foreach_set('vertex_index', tris.reshape(-1))
    me.polygons.foreach_set('loop_start', np.arange(0, tris.size, 3, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(tris), bool))
    me.update(calc_edges=True); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.visible_shadow = False
    return ob


def _instancer(name, proto, pts, scl, rot=None, coll=None, fall=None):
    """Copies of proto at pts (n, 3), made by geometry nodes so a million of them cost nothing to build.
    scl: (n,) or (n, 3). rot: (n, 4) quaternions (w, x, y, z).
    fall: dict(path (n, 3), rate (n,), ph0 (n,), mrg (n,)) makes them fall. Each copy runs down its own line from its point
    (the top) along 'path', 'rate' lines a second, then starts again. Scene time drives it, so every sub-frame of the
    shutter sees it further down and Cycles blurs it into a streak. It waits out of sight for 'mrg' at each end so that a
    copy never jumps back to the top while the shutter is open."""
    n = len(pts)
    me = bpy.data.meshes.new(name); me.vertices.add(n)
    me.vertices.foreach_set('co', np.ascontiguousarray(pts, np.float32).reshape(-1))
    scl = np.asarray(scl, np.float32)
    if scl.ndim == 1: scl = np.repeat(scl[:, None], 3, 1)
    me.attributes.new('scl', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.ascontiguousarray(scl).reshape(-1))
    if rot is not None:
        me.attributes.new('rot', 'QUATERNION', 'POINT').data.foreach_set('value', np.ascontiguousarray(rot, np.float32).reshape(-1))
    if fall:
        me.attributes.new('path', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.ascontiguousarray(fall['path'], np.float32).reshape(-1))
        for key in ('rate', 'ph0', 'mrg'):
            me.attributes.new(key, 'FLOAT', 'POINT').data.foreach_set('value', np.ascontiguousarray(fall[key], np.float32))
    me.update()
    ob = link(bpy.data.objects.new(name, me), coll)
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    ng.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    g = G(ng)
    gi = ng.nodes.new('NodeGroupInput'); go = ng.nodes.new('NodeGroupOutput')

    def attr(key, kind):
        return g.n('GeometryNodeInputNamedAttribute', dict(data_type=kind), Name=key).outputs['Attribute']

    geo = gi.outputs[0]; scale = attr('scl', 'FLOAT_VECTOR')
    if fall:
        t = ng.nodes.new('GeometryNodeInputSceneTime').outputs['Seconds']
        mrg = attr('mrg', 'FLOAT')
        cyc = g.math('ADD', g.math('MULTIPLY', mrg, 3.0), 1.0)
        u = g.math('ADD', attr('ph0', 'FLOAT'), g.math('MULTIPLY', attr('rate', 'FLOAT'), t))
        q = g.math('MULTIPLY', g.math('FRACT', g.math('DIVIDE', u, cyc)), cyc)
        f = g.math('SUBTRACT', q, mrg, clamp=True)
        geo = g.n('GeometryNodeSetPosition', Geometry=geo, Offset=g.scale(attr('path', 'FLOAT_VECTOR'), f)).outputs[0]
        vis = g.math('MULTIPLY', g.math('GREATER_THAN', q, mrg), g.math('LESS_THAN', q, g.math('ADD', mrg, 1.0)))
        scale = g.scale(scale, vis)
    oi = g.n('GeometryNodeObjectInfo', As_Instance=True); oi.inputs['Object'].default_value = proto
    ip = g.n('GeometryNodeInstanceOnPoints', Points=geo, Instance=oi.outputs['Geometry'], Scale=scale)
    if rot is not None: ng.links.new(attr('rot', 'QUATERNION'), ip.inputs['Rotation'])
    ng.links.new(ip.outputs[0], go.inputs[0])
    ob.modifiers.new('instances', 'NODES').node_group = ng
    ob.visible_shadow = False; ob.visible_diffuse = False; ob.visible_volume_scatter = False
    return ob


def _qmul(a, b):
    """Quaternion products, (w, x, y, z), rows of a times rows of b."""
    w1, x1, y1, z1 = a[..., 0], a[..., 1], a[..., 2], a[..., 3]; w2, x2, y2, z2 = b[..., 0], b[..., 1], b[..., 2], b[..., 3]
    return np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                     w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], -1).astype(np.float32)


def _spin(angle):
    """Turns about the local Z (the surface normal)."""
    q = np.zeros((len(angle), 4), np.float32); q[:, 0] = np.cos(angle / 2); q[:, 3] = np.sin(angle / 2)
    return q


# ================================================================ the rain: finding the real surfaces
def _volume_only(m):
    nt = m.node_tree
    if nt is None: return False
    out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
    return out is not None and (not out.inputs['Surface'].is_linked) and out.inputs['Volume'].is_linked


def _is_solid(ob, skip):
    """Something rain can land on: not fog, not the world or the rain itself, not a person."""
    if ob.hide_render or ob.display_type in {'BOUNDS', 'WIRE'}: return False
    if ob.name.startswith(('world_', 'rain_')) or any(s and s.lower() in ob.name.lower() for s in skip): return False
    if ob.find_armature() is not None: return False
    p = ob.parent
    while p is not None:
        if p.type == 'ARMATURE' or any(s and s.lower() in p.name.lower() for s in skip): return False
        p = p.parent
    mats = [s.material for s in ob.material_slots if s.material]
    return not (mats and all(_volume_only(m) for m in mats))


def _surface_bvh(lo, hi, skip=()):
    """One ray-cast tree of everything solid around the bridge, so that water lies on what was really built."""
    dg = bpy.context.evaluated_depsgraph_get()
    lo = np.array(lo, np.float32); hi = np.array(hi, np.float32)
    V, T, n, known = [], [], 0, {}
    for inst in dg.object_instances:
        ob = inst.object
        if ob.type != 'MESH': continue
        key = ob.original.name
        if key not in known: known[key] = _is_solid(ob.original, skip)
        if not known[key]: continue
        M = np.array(inst.matrix_world, np.float32)
        bb = np.array([c[:] for c in ob.bound_box], np.float32) @ M[:3, :3].T + M[:3, 3]
        if (bb.max(0) < lo).any() or (bb.min(0) > hi).any(): continue
        me = ob.data
        nv = len(me.vertices)
        if nv == 0 or len(me.polygons) == 0: continue
        co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', tri); tri = tri.reshape(-1, 3)
        tc = co[tri]
        keep = (tc.max(1) >= lo).all(1) & (tc.min(1) <= hi).all(1)
        if not keep.any(): continue
        V.append(co); T.append(tri[keep] + n); n += nv
    if not V: return None, 0
    T = np.concatenate(T)
    return BVHTree.FromPolygons(np.concatenate(V).tolist(), T.tolist(), all_triangles=True), len(T)


def _cast_grid(bvh, x0, x1, y0, y1, cell, z_from, z_to):
    """Drop a ray down every cell. Returns the cell centres, the height hit (nan: nothing) and the upward part of the normal there."""
    xs = np.arange(x0 + cell / 2, x1, cell); ys = np.arange(y0 + cell / 2, y1, cell)
    H = np.full((len(xs), len(ys)), np.nan, np.float32); NZ = np.zeros((len(xs), len(ys)), np.float32)
    if bvh is None: return xs, ys, H, NZ
    down = Vector((0.0, 0.0, -1.0)); dist = z_from - z_to; rc = bvh.ray_cast
    for i, x in enumerate(xs.tolist()):
        Hi, Ni = H[i], NZ[i]
        for j, y in enumerate(ys.tolist()):
            loc, nor, _, _ = rc((x, y, z_from), down, dist)
            if loc is not None: Hi[j] = loc[2]; Ni[j] = nor[2]
    return xs, ys, H, NZ


def _level(H, NZ, tol=0.0015):
    """Where a bead can sit (level, and of a piece with its neighbours along one direction at least), and where a puddle can (both)."""
    ok = np.isfinite(H) & (np.abs(NZ) > 0.96)
    with np.errstate(invalid='ignore'):
        dx = np.abs(np.diff(H, axis=0)) < tol; dy = np.abs(np.diff(H, axis=1)) < tol
    fx = np.zeros_like(ok); fx[1:-1] = dx[:-1] & dx[1:]
    fy = np.zeros_like(ok); fy[:, 1:-1] = dy[:, :-1] & dy[:, 1:]
    return ok & (fx | fy), ok & fx & fy


def _item(it, keys, idx):
    if isinstance(it, dict):
        for k in keys:
            if k in it: return it[k]
        return None
    return it[idx] if len(it) > idx else None


def _stub_info():
    """What the other parts will tell us, from the fixed measurements alone: used until they exist."""
    n = 6; pw = (SPAN1 - SPAN0) / n
    xs = [SPAN0 + pw * (i + 0.5) for i in range(n)]
    return dict(
        glazing=[dict(centre=(x, s * Y1, 1.7), size=(pw - 0.06, 3.0), normal=(0.0, float(s), 0.0)) for s in (1, -1) for x in xs],
        floor_panes=[dict(centre=(x, s * 0.875, -0.02), size=(pw - 0.06, 1.69)) for s in (1, -1) for x in xs],
        floor_areas=[dict(centre=((X0 + SPAN0) / 2, 0.0, 0.0), size=(SPAN0 - X0, Y1 - Y0)), dict(centre=((X1 + SPAN1) / 2, 0.0, 0.0), size=(X1 - SPAN1, Y1 - Y0))],
        lamps=[dict(p0=(x - 0.7, s * 1.55, 3.3), p1=(x + 0.7, s * 1.55, 3.3), dir=(0.0, -0.35 * s, -1.0)) for s in (1, -1) for x in xs])


# ================================================================ the rain: on the glazing
def _wet_pane(rng, w, h, dens, n_trails):
    """Water on one face of one pane, in pane coordinates: u across, v up, the origin at the middle.
    Beads of four sizes, denser low on the glass; runs of water that have swept a clean lane through the beads and broken
    up behind themselves; a heavy drop at the foot of each run. Returns dict(class: (u, v, r, stretch)) and the run strips."""
    cell = 0.0025
    nu, nv = int(w / cell) + 1, int(h / cell) + 1
    taken = np.zeros((nu + 8, nv + 8), bool)                         # 4 cells of margin all round

    def cells(u, v):
        return np.clip(((u + w / 2) / cell).astype(np.int64) + 4, 0, nu + 7), np.clip(((v + h / 2) / cell).astype(np.int64) + 4, 0, nv + 7)

    def stamp(u, v, rad):
        iu, iv = cells(u, v); K = max(1, int(math.ceil(rad / cell)))
        for a in range(-K, K + 1):
            for b in range(-K, K + 1):
                taken[np.clip(iu + a, 0, nu + 7), np.clip(iv + b, 0, nv + 7)] = True

    strips, out = [], {}
    hu, hv, hr, gu, gv, gr, gs = [], [], [], [], [], [], []
    for _ in range(n_trails):
        uh = rng.uniform(-w / 2 + 0.02, w / 2 - 0.02)
        vh = -h / 2 + 0.012 + h * 0.8 * rng.random() ** 1.7          # most runs are well down the glass by now
        length = min(float(rng.lognormal(math.log(0.55), 0.65)), h / 2 - 0.012 - vh)
        if length < 0.05: continue
        m = int(length / 0.005); s = np.arange(m) * 0.005
        wander = sum(a * (np.sin(s / lam + ph) - math.sin(ph)) for a, lam, ph in
                     ((rng.uniform(0.0006, 0.003), rng.uniform(0.03, 0.09), rng.uniform(0, 6.3)), (rng.uniform(0.001, 0.006), rng.uniform(0.12, 0.4), rng.uniform(0, 6.3))))
        u = np.clip(uh + wander + np.cumsum(rng.normal(0, 0.00012, m)), -w / 2 + 0.004, w / 2 - 0.004); v = vh + s
        r_head = rng.uniform(0.0024, 0.0042)
        w0 = r_head * rng.uniform(0.42, 0.7)
        wd = w0 * (0.5 + 0.5 * np.exp(-s / 0.2)) * (1 + 0.22 * np.sin(s * rng.uniform(300, 900) + rng.uniform(0, 6.3)))
        g = 0.5 + 0.3 * np.sin(s / rng.uniform(0.012, 0.03) + rng.uniform(0, 6.3)) + 0.2 * np.sin(s / rng.uniform(0.05, 0.11) + rng.uniform(0, 6.3))
        broken = g < 0.12 + 0.62 * (s / max(length, 1e-6)) ** 1.1    # behind the drop the film beads up and parts
        broken[:6] = False
        edges = np.flatnonzero(np.diff(np.concatenate([[True], broken, [True]]).astype(np.int8)))
        for a, b in zip(edges[::2], edges[1::2]):
            if b - a >= 3:
                t = np.arange(b - a); taper = np.clip(np.minimum(t, (b - a - 1) - t) / 2.5, 0.12, 1.0)
                strips.append((u[a:b], v[a:b], wd[a:b] * taper))
        pick = broken & (rng.random(m) < 0.3)
        gu.append(u[pick]); gv.append(v[pick]); gr.append(rng.uniform(0.25, 0.6, int(pick.sum())) * w0 + 0.0003); gs.append(rng.uniform(1.2, 2.1, int(pick.sum())))
        hu.append(uh); hv.append(vh); hr.append(r_head)
        lane = max(1, int(math.ceil((r_head * 1.5 + 0.001) / cell)))
        iu, iv = cells(u, v)
        for a in range(-lane, lane + 1):
            for b in (0, 1): taken[np.clip(iu + a, 0, nu + 7), np.clip(iv + b, 0, nv + 7)] = True
    out['head'] = (np.array(hu), np.array(hv), np.array(hr), np.ones(len(hu)))
    if hu: stamp(np.array(hu), np.array(hv), 0.006)
    out['run'] = (np.concatenate(gu), np.concatenate(gv), np.concatenate(gr), np.concatenate(gs)) if gu else (np.zeros(0),) * 4
    area = w * h
    # heavy beads that have not let go yet
    n = rng.poisson(26 * area); u = rng.uniform(-w / 2 + 0.01, w / 2 - 0.01, n); v = rng.uniform(-h / 2 + 0.01, h / 2 - 0.01, n)
    iu, iv = cells(u, v); keep = ~taken[iu, iv]
    u, v = u[keep], v[keep]; r = rng.uniform(0.003, 0.0047, len(u))
    out['big'] = (u, v, r, rng.uniform(1.0, 1.25, len(u))); stamp(u, v, 0.0065)
    # middling beads, one to a cell of a loose grid so they never overlap
    gsz = 0.036
    gx, gy = np.meshgrid(np.arange(-w / 2 + gsz / 2, w / 2 - gsz / 2, gsz), np.arange(-h / 2 + gsz / 2, h / 2 - gsz / 2, gsz), indexing='ij')
    sel = rng.random(gx.shape) < np.clip(0.42 + 0.5 * (0.5 - gy / h), 0.2, 0.95)
    u = gx[sel] + rng.uniform(-0.4, 0.4, int(sel.sum())) * gsz; v = gy[sel] + rng.uniform(-0.4, 0.4, int(sel.sum())) * gsz
    iu, iv = cells(u, v); keep = ~taken[iu, iv]
    u, v = u[keep], v[keep]; r = rng.uniform(0.0017, 0.003, len(u))
    out['mid'] = (u, v, r, rng.uniform(1.0, 1.15, len(u))); stamp(u, v, 0.0038)
    # the small ones: most of the water by count. Thickest at the foot of the pane, where it gathers on the gasket
    n = rng.poisson(dens * area)
    t = np.linspace(0, 1, 400); pdf = 0.5 + 1.4 * (1 - t) ** 1.8 + 2.2 * np.exp(-t / 0.03)
    cdf = np.cumsum(pdf); cdf /= cdf[-1]
    v = (np.interp(rng.random(n), cdf, t) - 0.5) * (h - 0.012); u = rng.uniform(-w / 2 + 0.004, w / 2 - 0.004, n)
    iu, iv = cells(u, v); keep = ~taken[iu, iv]
    u, v = u[keep], v[keep]
    r = np.clip(rng.lognormal(math.log(0.00092), 0.5, len(u)), 0.0004, 0.002)
    small = r >= 0.001
    out['tiny'] = (u[~small], v[~small], r[~small], np.ones(int((~small).sum())))
    out['small'] = (u[small], v[small], r[small], rng.uniform(1.0, 1.1, int(small.sum())))
    return out, strips


def _pane_faces(bvh, c, n, w, h, thick):
    """How far the outer and the inner face of a pane are from its centre plane, measured on the glass that was built."""
    res = []
    up = Vector((0.0, 0.0, 1.0)); side = up.cross(n).normalized()
    for sgn in (1, -1):
        best = sgn * thick / 2
        if bvh is not None:
            hits = []
            for fu, fv in ((-0.3, 0.33), (0.3, 0.33), (0.0, 0.22), (-0.25, -0.3), (0.25, -0.3), (0.12, 0.41), (-0.12, -0.4), (0.38, 0.1), (-0.38, -0.12)):
                o = c + side * (fu * w) + up * (fv * h) + n * (0.25 * sgn)
                loc, _, _, _ = bvh.ray_cast(o, -n * sgn, 0.5)
                if loc is not None: hits.append(round((loc - c).dot(n), 4))
            hits = [x for x in hits if abs(x) < 0.08]
            if hits:
                vals, counts = np.unique(hits, return_counts=True); best = float(vals[np.argmax(counts)])
        res.append(best)
    if res[0] - res[1] < 0.002: res = [thick / 2, -thick / 2] if bvh is None else [res[0], res[0] - max(thick, 0.004)] if res[0] > res[1] - 1e-6 else res
    return res


def _glazing_water(ctx, rng, bvh, panes, coll, k, water, P):
    acc = {key: [[], [], []] for key in ('tiny', 'small', 'mid', 'big', 'head', 'run')}      # points, scales, rotations
    SV, SF, soff = [], [], 0
    up = np.array((0.0, 0.0, 1.0))
    cross = np.array([(-0.5, 0.0), (-0.33, 0.72), (0.0, 1.0), (0.33, 0.72), (0.5, 0.0)], np.float32)   # a run in section: a low arch
    for it in panes:
        c = Vector(_item(it, ('centre', 'center', 'c', 'pos'), 0)); size = _item(it, ('size',), 1); n = Vector(_item(it, ('normal', 'n', 'out'), 2)).normalized()
        w, h = float(size[0]), float(size[1]); thick = float(size[2]) if len(size) > 2 else 0.02
        f_out, f_in = _pane_faces(bvh, c, n, w, h, thick)
        for nf, off, dens, runs in ((n, f_out, 9000.0, 11.0), (-n, f_in, 5200.0, 5.0)):
            nfa = np.array(nf); side = np.cross(up, nfa)
            origin = np.array(c) + np.array(n) * off + nfa * -0.00006          # the rim sinks a hair into the glass: no gap, no bright seam
            beads, strips = _wet_pane(rng, w - 0.03, h - 0.03, dens * k, int(rng.poisson(runs * w * min(1.0, 0.4 + 0.6 * k))))
            qf = np.array(Matrix((side, up, nfa)).transposed().to_quaternion(), np.float32)
            for key, (u, v, r, st) in beads.items():
                m = len(u)
                if m == 0: continue
                pts = origin[None] + side[None] * u[:, None] + up[None] * v[:, None]
                if key in ('tiny', 'small'):
                    ang = rng.uniform(0, 2 * PI, m); sc = np.stack([r, r * st, r * rng.uniform(0.85, 1.1, m)], -1)
                else:
                    ang = rng.normal(0, 0.12, m); sc = np.stack([r, r * st, r * rng.uniform(0.9, 1.1, m)], -1)
                acc[key][0].append(pts); acc[key][1].append(sc); acc[key][2].append(_qmul(qf[None], _spin(ang)))
            for (u, v, wd) in strips:
                m = len(u)
                ring = (origin[None, None] + side[None, None] * (u[:, None, None] + cross[None, :, 0:1] * wd[:, None, None]) + up[None, None] * v[:, None, None]
                        + nfa[None, None] * (cross[None, :, 1:2] * wd[:, None, None] * 0.42))
                SV.append(ring.reshape(-1, 3))
                i = np.arange(m - 1)[:, None] * 5 + np.arange(4)[None]
                SF.append((np.stack([i, i + 1, i + 6, i + 5], -1).reshape(-1, 4) + soff)); soff += m * 5
    names, counts = [], {}
    shapes = dict(tiny=P['bead0'], small=P['bead1'], mid=P['bead2'], big=P['bead3'], head=P['tear'], run=P['bead1'])
    for key, (pts, sc, rot) in acc.items():
        if not pts: continue
        ob = _instancer('rain_glass_' + key, shapes[key], np.concatenate(pts), np.concatenate(sc), np.concatenate(rot), coll)
        names.append(ob.name); counts['glass_' + key] = len(ob.data.vertices)
    if SV:
        ob = _mesh('rain_glass_runs', np.concatenate(SV), np.concatenate(SF), mats=[water], smooth=True, coll=coll, edges=True)
        ob.visible_shadow = False; ob.visible_diffuse = False
        names.append(ob.name); counts['glass_run_quads'] = len(ob.data.polygons)
    return names, counts


# ================================================================ the rain: on the floor and on top of the steel
def _floor_water(ctx, rng, bvh, info, coll, k, water, P):
    fast = bool(ctx.get('fast', False))
    cell = 0.04 if fast else 0.025
    regions = [(SPAN0, SPAN1, Y0 - 0.3, Y1 + 0.3, 1.0, None)]                       # the span, and the bottom chords beside it
    for it in info.get('floor_areas') or []:                                     # the landings: wet near the open span, dry by the doors
        c = _item(it, ('centre', 'center', 'c', 'pos'), 0); size = _item(it, ('size',), 1)
        x0, x1 = c[0] - size[0] / 2, c[0] + size[0] / 2
        edge = SPAN0 if c[0] < 0 else SPAN1
        x0, x1 = (max(x0, edge - 1.9), min(x1, edge)) if c[0] < 0 else (max(x0, edge), min(x1, edge + 1.9))
        if x1 - x0 > 0.1: regions.append((x0, x1, c[1] - size[1] / 2, c[1] + size[1] / 2, 0.75, edge))
    acc = {key: [[], [], []] for key in ('tiny', 'small', 'mid', 'big', 'pud0', 'pud1', 'pud2', 'ring1', 'ring2', 'crown0', 'crown1', 'crown2')}
    area_total = 0.0

    def put(key, x, y, z, sc, ang=None):
        if len(x) == 0: return
        acc[key][0].append(np.stack([x, y, z], -1)); acc[key][1].append(sc)
        acc[key][2].append(_spin(rng.uniform(0, 2 * PI, len(x)) if ang is None else ang))

    def scatter(xs, ys, H, ok, flat, dens_k, edge, tops=False):
        nonlocal area_total
        x0, y0 = xs[0] - cell / 2, ys[0] - cell / 2
        nxc, nyc = len(xs), len(ys)
        area = ok.sum() * cell * cell; area_total += area
        if area <= 0: return
        w_, d_ = nxc * cell, nyc * cell
        # how wet: patchy over a couple of metres, and on a landing it dries out away from the open span
        coarse = rng.uniform(0.35, 1.0, (max(2, int(w_ / 0.7)) + 2, max(2, int(d_ / 0.7)) + 2))

        def wet(x, y):
            fx = (x - x0) / w_ * (coarse.shape[0] - 1.001); fy = (y - y0) / d_ * (coarse.shape[1] - 1.001)
            ix = fx.astype(np.int64); iy = fy.astype(np.int64); tx = fx - ix; ty = fy - iy
            v = (coarse[ix, iy] * (1 - tx) * (1 - ty) + coarse[ix + 1, iy] * tx * (1 - ty) + coarse[ix, iy + 1] * (1 - tx) * ty + coarse[ix + 1, iy + 1] * tx * ty)
            if edge is not None: v = v * np.clip(1 - np.abs(x - edge) / 1.7, 0, 1) ** 1.4
            return v

        def pick(n, mask):
            x = rng.uniform(x0, x0 + w_, n); y = rng.uniform(y0, y0 + d_, n)
            ix = np.clip(((x - x0) / cell).astype(np.int64), 0, nxc - 1); iy = np.clip(((y - y0) / cell).astype(np.int64), 0, nyc - 1)
            keep = mask[ix, iy] & (rng.random(n) < wet(x, y))
            return x[keep], y[keep], H[ix[keep], iy[keep]] - 0.00005

        res = 0.0025; taken = np.zeros((int(w_ / res) + 2, int(d_ / res) + 2), bool)

        def free(x, y):
            return ~taken[np.clip(((x - x0) / res).astype(np.int64), 0, taken.shape[0] - 1), np.clip(((y - y0) / res).astype(np.int64), 0, taken.shape[1] - 1)]

        def stamp(x, y, rad):
            for xi, yi, ri in zip(((x - x0) / res).astype(np.int64), ((y - y0) / res).astype(np.int64), np.ceil(np.broadcast_to(rad, x.shape) / res).astype(np.int64)):
                taken[max(0, xi - ri):xi + ri + 1, max(0, yi - ri):yi + ri + 1] = True

        box = w_ * d_
        if not tops:
            x, y, z = pick(int(rng.poisson(3.2 * box * dens_k)), flat)           # small puddles, each with its rings
            r = np.clip(rng.lognormal(math.log(0.045), 0.45, len(x)), 0.02, 0.11)
            good = np.ones(len(x), bool)                                         # a puddle needs level ground under all of it
            for ax, ay in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ix = np.clip(((x + ax * r - x0) / cell).astype(np.int64), 0, nxc - 1); iy = np.clip(((y + ay * r - y0) / cell).astype(np.int64), 0, nyc - 1)
                good &= flat[ix, iy] & (np.abs(H[ix, iy] + 0.00005 - z) < 0.0012)
            x, y, z, r = x[good], y[good], z[good], r[good]
            keep = np.ones(len(x), bool)
            for i in range(len(x)):                                              # and room to itself
                if keep[i]: keep[i + 1:] &= np.hypot(x[i + 1:] - x[i], y[i + 1:] - y[i]) > (r[i + 1:] + r[i]) * 0.9
            x, y, z, r = x[keep], y[keep], z[keep], r[keep]
            kind = rng.integers(0, 3, len(x))
            for j in range(3):
                s = kind == j
                put(f'pud{j}', x[s], y[s], z[s], np.stack([r[s], r[s], rng.uniform(0.0013, 0.0024, int(s.sum()))], -1))
            stamp(x, y, r * 1.05)
            x, y, z = pick(int(rng.poisson(9.0 * box * dens_k)), flat)           # rings where a drop has just gone into the film
            s = free(x, y); x, y, z = x[s], y[s], z[s]
            two = rng.random(len(x)) < 0.5; r = rng.uniform(0.012, 0.05, len(x))
            for key, s in (('ring1', ~two), ('ring2', two)):
                put(key, x[s], y[s], z[s], np.stack([r[s], r[s], rng.uniform(0.00022, 0.00048, int(s.sum()))], -1))
        x, y, z = pick(int(rng.poisson(130.0 * box * dens_k)), ok)                # drops landing this instant
        st = rng.choice(3, size=len(x), p=(0.3, 0.42, 0.28)); sc = rng.uniform(0.0034, 0.0078, len(x))
        for j in range(3):
            s = st == j
            put(f'crown{j}', x[s], y[s], z[s], np.repeat(sc[s][:, None], 3, 1))
        x, y, z = pick(int(rng.poisson(60.0 * box * dens_k)), ok)                 # big beads
        s = free(x, y); x, y, z = x[s], y[s], z[s]; r = rng.uniform(0.0036, 0.0058, len(x))
        put('big', x, y, z, np.stack([r, r * rng.uniform(0.85, 1.2, len(x)), r * 0.8], -1)); stamp(x, y, r * 1.3)
        x, y, z = pick(int(rng.poisson(560.0 * box * dens_k)), ok)
        s = free(x, y); x, y, z = x[s], y[s], z[s]; r = rng.uniform(0.0021, 0.0036, len(x))
        put('mid', x, y, z, np.stack([r, r * rng.uniform(0.9, 1.15, len(x)), r * 0.9], -1)); stamp(x, y, r * 1.2)
        x, y, z = pick(int(rng.poisson(9500.0 * box * dens_k)), ok)
        s = free(x, y); x, y, z = x[s], y[s], z[s]
        r = np.clip(rng.lognormal(math.log(0.00105), 0.5, len(x)), 0.00045, 0.0021)
        sm = r >= 0.0011
        put('tiny', x[~sm], y[~sm], z[~sm], np.repeat(r[~sm][:, None], 3, 1))
        put('small', x[sm], y[sm], z[sm], np.stack([r[sm], r[sm] * rng.uniform(0.9, 1.12, int(sm.sum())), r[sm]], -1))

    rays = 0
    for (x0, x1, y0, y1, dk, edge) in regions:
        xs, ys, H, NZ = _cast_grid(bvh, x0, x1, y0, y1, cell, 0.9, -0.3)
        rays += H.size
        if bvh is None or not np.isfinite(H).any():                             # nothing built yet: lie on the walking surface
            H[:] = FLOOR; NZ[:] = 1.0
            if edge is None: H[:, (np.abs(ys) > Y1)] = np.nan
        ok, flat = _level(H, NZ)
        scatter(xs, ys, H, ok, flat, dk * k, edge)
    if bvh is not None:                                                         # the tops of the steel: chords, braces, rails, lamps
        xs, ys, H, NZ = _cast_grid(bvh, SPAN0, SPAN1, Y0 - 0.45, Y1 + 0.45, cell, 6.0, 0.9)
        rays += H.size
        ok, flat = _level(H, NZ)
        if ok.any(): scatter(xs, ys, H, ok, flat, 0.8 * k, None, tops=True)
    names, counts = [], {}
    shapes = dict(tiny=P['fbead0'], small=P['fbead1'], mid=P['fbead2'], big=P['fbead3'], pud0=P['pud0'], pud1=P['pud1'], pud2=P['pud2'],
                  ring1=P['ring1'], ring2=P['ring2'], crown0=P['crown0'], crown1=P['crown1'], crown2=P['crown2'])
    for key, (pts, sc, rot) in acc.items():
        if not pts: continue
        ob = _instancer('rain_floor_' + key, shapes[key], np.concatenate(pts), np.concatenate(sc), np.concatenate(rot), coll)
        names.append(ob.name); counts['floor_' + key] = len(ob.data.vertices)
    counts['surface_rays'] = rays
    return names, counts


# ================================================================ the rain: falling
def _drop_mat(scatter):
    """A falling drop. Mostly a lens of water. A share of it scatters light the way the blur of a real drop does (it spins,
    wobbles and is smaller than a pixel), so a streak is bright where a lamp reaches it and black where none does."""
    m, nt, g, out = _new_mat('rain_drop')
    gl = g.n('ShaderNodeBsdfGlass', Color=(1, 1, 1, 1), Roughness=0.0, IOR=1.333)
    tr = g.n('ShaderNodeBsdfTranslucent', Color=(0.86, 0.93, 1.0, 1))
    df = g.n('ShaderNodeBsdfDiffuse', Color=(0.86, 0.93, 1.0, 1))
    sc = g.n('ShaderNodeMixShader', i0=0.5, i1=tr.outputs[0], i2=df.outputs[0])
    mx = g.n('ShaderNodeMixShader', i0=float(scatter), i1=gl.outputs[0], i2=sc.outputs[0])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])
    return m


def _falling(ctx, rng, info, coll, k, fps):
    wx, wy = ctx.get('wind', RAIN_WIND)
    half = 0.5 * float(ctx.get('shutter', 1.0)) / fps                           # half the longest shutter we promise to survive, seconds
    size_k = float(ctx.get('drop_scale', 1.5))
    lamps = []
    for it in info.get('lamps') or []:
        p0 = _item(it, ('p0', 'a', 'start'), 0); p1 = _item(it, ('p1', 'b', 'end'), 1)
        if p0 is not None and p1 is not None: lamps.append((p0, p1))

    def lit(bx, by, zb):
        """More drops where a lamp will show them: the weight of a path by how near it passes to a lamp."""
        wgt = np.ones(len(bx))
        best = np.full(len(bx), 1e9)
        for p0, p1 in lamps:
            zl = (p0[2] + p1[2]) / 2
            x = bx - wx * (zl - zb); y = by - wy * (zl - zb)
            ax, ay, ex, ey = p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]
            t = np.clip(((x - ax) * ex + (y - ay) * ey) / max(ex * ex + ey * ey, 1e-9), 0, 1)
            best = np.minimum(best, np.hypot(x - (ax + t * ex), y - (ay + t * ey)))
        return wgt + 1.8 * np.exp(-(best / 1.4) ** 2) if lamps else wgt

    def choose(n, w):
        if len(w) <= n: return np.arange(len(w))
        return rng.choice(len(w), size=n, replace=False, p=w / w.sum())

    tops, paths = [], []
    # inside the truss: paths that end on the floor, and that came in over the top of the glass, not through it
    n_in = int(230000 * k); c = n_in * 3
    bx = rng.uniform(SPAN0 + 0.25, SPAN1 - 0.06, c); by = rng.uniform(Y0 + 0.05, Y1 - 0.05, c)
    ok = (np.abs(by - wy * 3.3) < Y1 - 0.08)
    bx, by = bx[ok], by[ok]
    sel = choose(n_in, lit(bx, by, FLOOR)); bx, by = bx[sel], by[sel]
    hgt = RAIN_TOP - FLOOR
    paths.append(np.stack([np.full(len(bx), wx * hgt), np.full(len(bx), wy * hgt), np.full(len(bx), -hgt)], -1))
    tops.append(np.stack([bx - wx * hgt, by - wy * hgt, np.full(len(bx), RAIN_TOP)], -1))
    # outside, both sides: thick by the glass where the lamps reach, thinning out over ten metres. They fall on past the deck
    n_out = int(270000 * k); c = n_out * 3
    zb = -6.0; hgt = RAIN_TOP - zb
    bx = rng.uniform(X0 + 0.15, X1 - 0.15, c)
    by = (Y1 + 0.1 + 9.6 * rng.random(c) ** 1.7) * rng.choice((-1.0, 1.0), c)
    y_lo = by - wy * (-0.3 - zb); y_hi = by - wy * (3.6 - zb)
    ok = (np.abs(y_lo) > Y1 + 0.1) & (np.abs(y_hi) > Y1 + 0.1) & (y_lo * by > 0) & (y_hi * by > 0)
    ok &= ~((np.abs(bx - wx * (1.5 - zb)) > SPAN1 - 0.05) & (np.abs(by - wy * (1.5 - zb)) < 3.3))    # not through the landings' walls
    bx, by = bx[ok], by[ok]
    sel = choose(n_out, lit(bx, by, zb)); bx, by = bx[sel], by[sel]
    paths.append(np.stack([np.full(len(bx), wx * hgt), np.full(len(bx), wy * hgt), np.full(len(bx), -hgt)], -1))
    tops.append(np.stack([bx - wx * hgt, by - wy * hgt, np.full(len(bx), RAIN_TOP)], -1))
    top = np.concatenate(tops); path = np.concatenate(paths); n = len(top)
    slant = rng.normal(0, 0.012, (n, 2))                                         # no two drops fall quite parallel
    path[:, :2] += slant * (-path[:, 2:3]); top[:, :2] -= slant * (-path[:, 2:3])
    dia = np.clip(1.0 + rng.exponential(0.75, n), 1.0, 5.2)                       # millimetres: many small drops, a few big ones
    speed = 9.65 - 10.3 * np.exp(-0.6 * dia)                                     # terminal speed in m/s (Atlas, 1973)
    rate = speed / np.linalg.norm(path, axis=1)
    mrg = rate * half * 1.05 + 1e-4
    fall = dict(path=path, rate=rate, mrg=mrg, ph0=rng.uniform(0, 1, n) * (1 + 3 * mrg))
    iv, itri = _ico(2)
    proto = _proto('rain_drop_shape', iv, itri, _drop_mat(ctx.get('drop_scatter', 0.45)))
    ob = _instancer('rain_falling', proto, top, dia * 0.0005 * size_k, None, coll, fall=fall)
    ob.visible_glossy = False
    return ob.name, n, n_in


def keep_clear(points, radius=0.6):
    """Take away the falling drops whose line passes within 'radius' of any of these points: call it with the camera
    positions, or a drop a hand's width from the lens smears across the whole frame. Returns how many went."""
    ob = bpy.data.objects.get('rain_falling')
    if ob is None or not len(points): return 0
    me = ob.data; n = len(me.vertices)
    top = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', top); top = top.reshape(-1, 3)
    path = np.empty(n * 3, np.float32); me.attributes['path'].data.foreach_get('vector', path); path = path.reshape(-1, 3)
    scl = np.empty(n * 3, np.float32); me.attributes['scl'].data.foreach_get('vector', scl); scl = scl.reshape(-1, 3)
    ln = np.linalg.norm(path, axis=1, keepdims=True); d = path / ln
    hit = np.zeros(n, bool)
    for p in points:
        rel = np.asarray(p, np.float32)[None] - top
        t = np.clip((rel * d).sum(1), 0, ln[:, 0])
        hit |= np.linalg.norm(rel - d * t[:, None], axis=1) < radius
    scl[hit] = 0.0
    me.attributes['scl'].data.foreach_set('vector', scl.reshape(-1)); me.update()
    return int(hit.sum())


def rain(ctx=None, info=None):
    """Everything wet. Call it after the bridge is built (and before the people are put in): water is laid on the surfaces
    that are really there. info: glazing, floor_panes, floor_areas, lamps (see the module's _stub_info for the shapes).
    Returns {'frame', 'step'} and a little more for the director."""
    ctx = ctx or {}
    t0 = time.time()
    scene = bpy.context.scene
    fast = bool(ctx.get('fast', False))
    k = (0.3 if fast else 1.0) * float(ctx.get('rain_amount', 1.0))
    rng = np.random.default_rng(int(ctx.get('seed', 11)) + 101)
    coll = _coll('rain')
    stub = _stub_info(); info = dict(info or {})
    for key in ('glazing', 'floor_panes', 'floor_areas', 'lamps'):
        if not info.get(key): info[key] = stub[key]
    bpy.context.view_layer.update()
    bvh, ntri = _surface_bvh((X0 - 0.6, Y0 - 1.2, -0.6), (X1 + 0.6, Y1 + 1.2, 6.5), tuple(ctx.get('rain_skip', ())))
    t1 = time.time()
    water = glass('rain_water', 0.0, 1.333, (0.97, 0.985, 1.0))
    P = dict(
        bead0=_proto('rain_bead0', *_dome(8, 2, 58), water), bead1=_proto('rain_bead1', *_dome(10, 3, 56, wobble=0.07, seed=1), water),
        bead2=_proto('rain_bead2', *_dome(14, 4, 52, wobble=0.09, sag=0.3, seed=2), water), bead3=_proto('rain_bead3', *_dome(18, 5, 50, wobble=0.08, sag=0.55, seed=3), water),
        tear=_proto('rain_tear', *_dome(18, 6, 52, wobble=0.04, sag=0.35, tail=0.9, seed=4), water),
        fbead0=_proto('rain_fbead0', *_dome(8, 2, 64), water), fbead1=_proto('rain_fbead1', *_dome(10, 3, 62, wobble=0.08, seed=5), water),
        fbead2=_proto('rain_fbead2', *_dome(14, 4, 56, wobble=0.14, seed=6), water), fbead3=_proto('rain_fbead3', *_dome(20, 5, 46, wobble=0.2, seed=7), water),
        pud0=_proto('rain_pud0', *_puddle(1), water), pud1=_proto('rain_pud1', *_puddle(2), water), pud2=_proto('rain_pud2', *_puddle(3), water),
        ring1=_proto('rain_ring1', *_rings(1), water), ring2=_proto('rain_ring2', *_rings(2), water),
        crown0=_proto('rain_crown0', *_crown(0, 1), water), crown1=_proto('rain_crown1', *_crown(1, 2), water), crown2=_proto('rain_crown2', *_crown(2, 3), water))
    names, counts = [], {}
    if ctx.get('rain_glass', True):
        nm, ct = _glazing_water(ctx, rng, bvh, info['glazing'], coll, k, water, P); names += nm; counts.update(ct)
    t2 = time.time()
    if ctx.get('rain_floor', True):
        nm, ct = _floor_water(ctx, rng, bvh, info, coll, k, water, P); names += nm; counts.update(ct)
    t3 = time.time()
    if ctx.get('rain_falling', True):
        fps = scene.render.fps / scene.render.fps_base
        nm, n, n_in = _falling(ctx, rng, info, coll, k, fps); names.append(nm); counts['falling'] = n; counts['falling_inside'] = n_in
        if ctx.get('rain_clear'): counts['cleared_near_cameras'] = keep_clear(ctx['rain_clear'], float(ctx.get('rain_clear_radius', 0.6)))
    out = dict(frame=scene.frame_current, step=False, objects=names, counts=counts, collection='rain', surface_triangles=ntri,
               shutter_max=float(ctx.get('shutter', 1.0)), seconds=round(time.time() - t0, 2),
               timing=dict(surfaces=round(t1 - t0, 2), glazing=round(t2 - t1, 2), floor=round(t3 - t2, 2), falling=round(time.time() - t3, 2)))
    print('RAIN built in %.2f s' % (time.time() - t0), out['timing'], counts, flush=True)
    return out


# ================================================================ checks: a plain stand-in for the bridge, some views
def _standin():
    """A dark frame, a glass floor, two glass walls and two rows of lamps: enough for the rain to cross, wet and be lit by.
    Returns the info the real parts will give."""
    steel = pbr('standin_steel', 'graphite', coat=0.4)
    pane = glass('standin_glass', 0.0, 1.5, (0.94, 0.97, 0.98))
    stone = pbr('standin_granite', 'granite', tint=(0.5, 0.5, 0.52), rough_mul=0.6, coat=0.4, wet=dict(amount=0.6, scale=1.5))
    conc = pbr('standin_concrete', 'concrete', tint=(0.6, 0.6, 0.62), grime=dict(amount=0.5, scale=2.0))
    lamp = lib.emitter('standin_lamp', (0.62, 0.82, 1.0), 30.0)
    door = lib.emitter('standin_door', (1.0, 0.66, 0.34), 60.0)
    info = _stub_info()
    b = Builder(); gl = Builder(); st = Builder(); cc = Builder(); lm = Builder(); dr = Builder()
    n = 6; pw = (SPAN1 - SPAN0) / n
    for it in info['floor_panes']:
        c, s = it['centre'], it['size']; gl.box((s[0], s[1], 0.04), (c[0], c[1], -0.02))
    for i in range(n + 1):
        b.box((0.06, Y1 - Y0, 0.12), (SPAN0 + i * pw, 0, -0.058))                # floor beams, caps a hair above the glass
    b.box((SPAN1 - SPAN0, 0.06, 0.12), (0, 0, -0.058))
    for s in (1, -1):
        b.box((SPAN1 - SPAN0, 0.2, 0.3), (0, s * (Y1 + 0.1), -0.03))             # bottom chord
        b.box((SPAN1 - SPAN0, 0.2, 0.25), (0, s * (Y1 + 0.1), HGT - 0.125))       # top chord
        for it in info['glazing']:
            c, sz, nrm = it['centre'], it['size'], it['normal']
            if nrm[1] * s > 0: gl.box((sz[0], 0.024, sz[1]), c)
        for i in range(n + 1):
            b.box((0.06, 0.1, HGT - 0.2), (SPAN0 + i * pw, s * Y1, HGT / 2 - 0.1))
        for i in range(n):                                                      # a Warren truss outside the glass
            xa, xb = SPAN0 + i * pw, SPAN0 + (i + 1) * pw
            za, zb_ = (0.1, HGT - 0.25) if i % 2 == 0 else (HGT - 0.25, 0.1)
            b.beam((xa, s * (Y1 + 0.12), za), (xb, s * (Y1 + 0.12), zb_), 0.12, 0.16)
        b.tube((SPAN0, s * (Y1 - 0.14), 1.05), (SPAN1, s * (Y1 - 0.14), 1.05), 0.024)   # handrail
        for it in info['lamps']:
            if it['p0'][1] * s > 0:
                lm.box((it['p1'][0] - it['p0'][0], 0.05, 0.03), ((it['p0'][0] + it['p1'][0]) / 2, it['p0'][1], it['p0'][2]))
                b.box((it['p1'][0] - it['p0'][0] + 0.06, 0.08, 0.04), ((it['p0'][0] + it['p1'][0]) / 2, it['p0'][1], it['p0'][2] + 0.035))
    for i in range(n + 1):
        b.box((0.1, Y1 - Y0 + 0.4, 0.14), (SPAN0 + i * pw, 0, HGT - 0.07))       # cross members overhead: the top is open between them
    for s in (-1, 1):                                                            # the landings: paving, walls, a roof, a lit doorway
        xm = s * (SPAN1 + X1) / 2; ln = X1 - SPAN1
        st.box((ln, Y1 - Y0, 0.3), (xm, 0, -0.15))
        for sy in (1, -1): cc.box((ln, 0.35, 4.2), (xm, sy * (Y1 + 0.175), 1.8))
        cc.box((ln, Y1 - Y0 + 0.7, 0.4), (xm, 0, 3.9)); cc.box((0.3, Y1 - Y0 + 0.7, 4.2), (s * (X1 + 0.15), 0, 1.8))
        for sy in (-0.5, 0.5): dr.box((0.14, 0.14, 0.02), (s * (X1 - 0.5), sy, 3.69))
    objs = [b.obj('standin_frame', steel, bevel=0.004), gl.obj('standin_glass', pane), st.obj('standin_paving', stone, bevel=0.003),
            cc.obj('standin_portal', conc), lm.obj('standin_lamps', lamp), dr.obj('standin_doors', door)]
    objs[1].visible_shadow = False
    return info


def _args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = argv[0] if argv and not argv[0].startswith('--') else os.path.join(ROOT, 'assets-src', 'bake', 'skywalk', 'world', 'check.png')
    nums = [int(a) for a in argv[1:4] if a.isdigit()]
    w, h, spp = nums if len(nums) == 3 else (840, 472, 24)

    def opt(name, default=None, cast=str):
        return cast(argv[argv.index(name) + 1]) if name in argv else default
    return argv, out, w, h, spp, opt


VIEWS = {
    # name: (camera, look at, vertical field of view, f-stop, focus point)
    'look': ((-5.3, -0.45, 0.30), (3.84, 3.62, 0.36), 50, None, None),         # the owner's look reference: low by the west threshold, looking east-north-east
    'side': ((-1.8, 0.3, 1.55), (9.0, 14.0, -1.2), 46, None, None),           # view 06: through the north glazing, the city and the streets
    'down': ((0.3, 0.2, 1.65), (2.0, 4.5, -34.0), 50, None, None),            # views 03 and 09: the avenue through the glass floor
    'street': ((-0.5, -46.0, 9.0), (0.0, 0.0, -6.0), 46, None, None),         # view 08: across the avenue at the bridge
    'north': ((0.0, 0.0, 1.6), (0.0, 100.0, 4.0), 60, None, None),            # the skyline square on
    'sky': ((0.0, -0.6, 1.2), (2.5, 2.5, 6.5), 60, None, None),
    'up': ((0.0, 0.0, 1.6), (60.0, 80.0, 60.0), 70, None, None),                # the sky alone
    'bead': ((0.05, -0.3, 0.16), (0.42, 0.22, 0.0), 30, 5.6, (0.3, 0.05, 0.0)),      # a hand's breadth above the floor
    'pane': ((0.55, 1.42, 1.02), (0.75, 1.75, 0.96), 34, 5.6, (0.72, 1.74, 0.97)),  # nose to the glass               # view 07: up through the open top, rain crossing the lamps
    'glass': ((0.4, 0.95, 1.45), (0.75, 1.75, 1.38), 32, 2.8, (0.75, 1.74, 1.38)),   # the glazing detail sheet: beads and runs, the city soft behind
    'floor': ((-1.6, -0.5, 0.42), (0.6, 0.35, 0.0), 36, 4.0, (0.2, 0.2, 0.0)),        # the floor near a lamp's reflection: beads, puddles, crowns
    'lobby': ((-7.2, 0.6, 1.128), (2.64, 2.37, 1.128), 24, 3.2, (0.0, 0.07, 1.6)),    # the home screen camera of the old skywalk, for scale
}

if __name__ == '__main__':
    argv, OUT, RW, RH, SPP, opt = _args()
    T0 = time.time()
    scene = lib.reset()
    ctx = dict(fast='--fast' in argv, seed=opt('--seed', 11, int), crack=0.0, crack_glow=0.0, rain_clear=[VIEWS[opt('--view', 'look')][0]])
    for key in ('rain_amount', 'drop_scale', 'drop_scatter', 'haze', 'sky', 'city_gain', 'shutter'):
        if opt('--' + key) is not None: ctx[key] = opt('--' + key, cast=float)
    winfo = build(ctx) if '--no-city' not in argv else None
    TB = time.time() - T0
    info = _standin() if '--no-bridge' not in argv else None
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = opt('--shutter-used', 0.5, float)
    scene.frame_set(opt('--frame', 37, int))
    TR = 0.0
    if '--no-rain' not in argv:
        t = time.time(); rinfo = rain(ctx, info); TR = time.time() - t
        scene.frame_set(rinfo['frame'])
    print('BUILD_SECONDS world %.2f rain %.2f' % (TB, TR), flush=True)
    fogd = opt('--fog', 0.004, float)
    if fogd > 0 and info:      # the director's job: a fine mist in and around the truss, so the lamps have something to light
        lib.fog('standin_mist', (X0 - 0.5, Y0 - 6.0, -2.0), (X1 + 0.5, Y1 + 6.0, 7.0), density=fogd, anisotropy=0.6, color=(0.82, 0.9, 1.0))
    name = opt('--view', 'look')
    pos, look, fov, fstop, focus = VIEWS[name]
    cam = lib.camera('cam_' + name, pos, look, fov, fstop=fstop, focus=focus)
    cam.data.clip_end = 4000
    lib.setup_cycles(scene, RW, RH, SPP, exposure=opt('--exposure', 0.6, float), look='AgX - Punchy')
    scene.cycles.volume_bounces = 1
    scene.render.image_settings.file_format = 'PNG'
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    if '--save' in argv: bpy.ops.wm.save_as_mainfile(filepath=opt('--save'))
    lib.render(scene, cam, OUT)
    print('TOTAL_SECONDS', round(time.time() - T0, 2), flush=True)
