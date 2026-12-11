"""The span of the glass skywalk, X from -4.6 to 4.6: the glass floor in its steel grid, the bolt, the pebble and
the hairline crack at the west threshold, the two side trusses, the side glazing, the handrails and the lamps
under the top chords.

Built from the owner's reference pack (Maps/00 Glass Skywalk and Props/00 Glass Skywalk). The supplied look
reference wins every disagreement: the top is open between the two top chords, the steel is dark and wet, the
lamps are cold blue-white, the crack by the bolt glows red.

As a module:   import skywalk_structure; data = skywalk_structure.build(ctx)
By itself:     Blender --background --factory-startup --python tools/blender/skywalk_structure.py -- <out.png>
                   [w h samples] [--view name] [--crack 0..1] [--glow 0..1] [--seed n] [--fast] [--studio]
ctx keys read: fast, crack, crack_glow, seed, and optionally lamp_strength, post_light, crack_width.
"""
import bpy, bmesh, math, os, random, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Matrix, Vector, noise
from skywalk_common import PI, SPAN0, SPAN1, Y1, FLOOR, HGT, PEBBLE, Builder, link, mesh_obj, pbr, solid, uv_metres

# ---------------------------------------------------------------- the section. North side: the south side mirrors it
NP = 6                                    # truss panels along the 9.2 m span
PITCH = (SPAN1 - SPAN0) / NP              # 1.533 m
PX = [SPAN0 + k * PITCH for k in range(NP + 1)]   # panel points: floor joints, verticals and truss nodes all sit on these
EPS = 0.0003                              # parts that rest on glass float this far above it, so no two faces share a plane

Y_CAP = Y1                                # outer face of the glazing caps: the edge of the 3.5 m plate
GLZ_T = 0.016                             # side glass, laminated 8 + 8
Y_GLZ = 1.712                             # inner face of the side glass
Y_T0, Y_T1 = 1.50, 1.70                   # truss members, inner and outer face: they carry the glazing
Y_KERB = 1.40                             # inner face of the bottom chord, which stands above the floor as a kerb
KERB = 0.10                               # top of the kerb above the walking surface
CHORD_B0 = -0.22                          # underside of the bottom chord
CHORD_T0, CHORD_T1 = HGT - 0.25, HGT      # top chord: its top is the 3.5 m line
Y_RAIL = 1.445                            # handrail line, on the inner ledge of the kerb
RAIL_Z = 1.097                            # centre of the rail tube: its top is at 1.12 m

GLASS_T, PLY = 0.040, 0.012               # floor glass, three plies laminated; the top ply is the one that cracks
END_STRIP, BITE = 0.17, 0.04              # steel trim at each end of the span, and how far the glass runs under it
JOINT, GAP = 0.07, 0.024                  # joint trim between panes, and the gap between two panes under it
Y_TRIM, Y_PANE, Y_DRAIN = 1.285, 1.303, 1.318   # edge trim starts, pane ends, drain slot starts (it ends at the kerb)
STRIP_TOP = 0.005                         # the end trim stands 5 mm proud of the glass
BEAM_TOP = -(GLASS_T + 0.006)             # top of the steel under the glass: 6 mm of setting rubber between
FRIT_BAND, FRIT_PITCH = 0.055, 0.009      # printed dots round the edge of each pane

BOLT = (PEBBLE[0], PEBBLE[1] - 0.07, STRIP_TOP)    # the bolt stands on the west trim. build() moves it until its plate touches the pebble
LAMP_COLOR = (0.56, 0.78, 1.0)
CRACK_RED = (1.0, 0.045, 0.02)


# ---------------------------------------------------------------- mesh helpers
def _frame(axis, up=(0, 0, 1)):
    """Two unit vectors across an axis: (across, up-ish), and the axis itself."""
    z = Vector(axis).normalized(); u = Vector(up).normalized()
    if abs(z.dot(u)) > 0.99: u = Vector((1, 0, 0))
    x = u.cross(z).normalized()
    return x, z.cross(x).normalized(), z


class B(Builder):
    """skywalk_common.Builder with plates, swept profiles, turned parts and bolts, and one float per vertex
    ('sw_glow') that the emission shaders read."""

    def __init__(self):
        super().__init__()
        self.glow = {}

    def slab(self, outline, offset):
        """A flat plate: an outline of points in order, and the same outline moved by offset."""
        n, k, off = len(self.verts), len(outline), Vector(offset)
        self.verts += [Vector(p) for p in outline] + [Vector(p) + off for p in outline]
        self.faces.append(tuple(n + i for i in range(k)))
        self.faces.append(tuple(n + k + i for i in reversed(range(k))))
        self.faces += [(n + i, n + k + i, n + k + (i + 1) % k, n + (i + 1) % k) for i in range(k)]
        return self

    def sweep(self, prof, p0, p1, up=(0, 0, 1), caps=True, glow=None):
        """A closed profile [(across, up), ...] carried from p0 to p1. glow: one value per profile point."""
        a, b = Vector(p0), Vector(p1)
        x, y, _ = _frame(b - a, up)
        n, k = len(self.verts), len(prof)
        for end in (a, b):
            for i, (u, v) in enumerate(prof):
                if glow: self.glow[len(self.verts)] = glow[i]
                self.verts.append(end + x * u + y * v)
        self.faces += [(n + i, n + (i + 1) % k, n + k + (i + 1) % k, n + k + i) for i in range(k)]
        if caps:
            self.faces.append(tuple(n + i for i in reversed(range(k))))
            self.faces.append(tuple(n + k + i for i in range(k)))
        return self

    def lathe(self, prof, origin, axis=(0, 0, 1), segs=24, phase=0.0, cap0=True, cap1=True):
        """Turn [(radius, height), ...] round an axis through origin. Returns the rings of vertex indices."""
        o = Vector(origin); x, y, z = _frame(axis)
        rings = []
        for r, h in prof:
            if r < 1e-7:
                rings.append([len(self.verts)]); self.verts.append(o + z * h)
            else:
                rings.append(list(range(len(self.verts), len(self.verts) + segs)))
                for s in range(segs):
                    t = phase + 2 * PI * s / segs
                    self.verts.append(o + z * h + (x * math.cos(t) + y * math.sin(t)) * r)
        for A, C in zip(rings, rings[1:]):
            for s in range(segs):
                s2 = (s + 1) % segs
                if len(A) == 1 and len(C) > 1: self.faces.append((A[0], C[s], C[s2]))
                elif len(C) == 1 and len(A) > 1: self.faces.append((A[s], A[s2], C[0]))
                elif len(A) > 1: self.faces.append((A[s], A[s2], C[s2], C[s]))
        if cap0 and len(rings[0]) > 1: self.faces.append(tuple(reversed(rings[0])))
        if cap1 and len(rings[-1]) > 1: self.faces.append(tuple(rings[-1]))
        return rings

    def rod(self, p0, p1, r, segs=16):
        a, b = Vector(p0), Vector(p1)
        self.lathe([(r, 0.0), (r, (b - a).length)], a, b - a, segs)
        return self

    def hexbolt(self, origin, axis, af=0.030, h=None, washer=True):
        """A hex bolt head on a washer, standing on origin along axis. af is the size across the flats."""
        h = h or af * 0.42
        R = af / math.sqrt(3.0)
        wt = af * 0.1 if washer else 0.0
        if washer: self.lathe([(af * 0.62, 0.0), (af * 0.62, wt * 0.7), (af * 0.59, wt)], origin, axis, 16)
        self.lathe([(R, wt), (R, wt + h * 0.8), (R * 0.87, wt + h)], origin, axis, 6, phase=(hash((round(origin[0], 3), round(origin[2], 3))) % 60) * PI / 180)
        return self

    def make(self, name, mat, coll, bevel=0.0, smooth=True, shadow=True):
        if not self.verts: return None
        o = mesh_obj(name, self.verts, self.faces, mat, False, coll=coll)
        _finish(o, bevel, smooth, self.glow)
        o.visible_shadow = shadow
        return o


def _finish(o, bevel=0.0, smooth=True, glow=None):
    """Every shell gets normals that point out (glass refracts wrongly without, and water beads turn into dents),
    smooth shading that keeps hard edges hard, and a real bevel where asked."""
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    if glow:
        vals = [0.0] * len(me.vertices)
        for i, v in glow.items(): vals[i] = v
        me.attributes.new('sw_glow', 'FLOAT', 'POINT').data.foreach_set('value', vals)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        if bevel <= 0: me.set_sharp_from_angle(angle=math.radians(35))
    if bevel > 0:
        m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(40)
        if smooth:
            w = o.modifiers.new('normals', 'WEIGHTED_NORMAL'); w.keep_sharp = False; w.weight = 60
    me.update()


# ---------------------------------------------------------------- shader helpers
def _bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def _from(sock):
    """What feeds an input socket: the linked output, or its own value."""
    return sock.links[0].from_socket if sock.is_linked else sock.default_value


def _plug(nt, v, sock):
    if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, sock)
    elif isinstance(v, (tuple, list)): sock.default_value = tuple(v) if len(v) == 4 or sock.type == 'VECTOR' else (*v, 1.0)
    elif hasattr(v, '__len__'): sock.default_value = tuple(v)
    else: sock.default_value = v


def _m(nt, op, a, b=None, clamp=False):
    n = nt.nodes.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
    _plug(nt, a, n.inputs[0])
    if b is not None: _plug(nt, b, n.inputs[1])
    return n.outputs[0]


def _ss(nt, v, e0, e1, t0=0.0, t1=1.0, kind='SMOOTHSTEP'):
    """v from the range e0..e1 to t0..t1, eased and clamped."""
    n = nt.nodes.new('ShaderNodeMapRange'); n.interpolation_type = kind
    _plug(nt, v, n.inputs['Value'])
    for k, val in (('From Min', e0), ('From Max', e1), ('To Min', t0), ('To Max', t1)): n.inputs[k].default_value = val
    return n.outputs['Result']


def _mix(nt, fac, a, b, kind='RGBA', blend='MIX'):
    n = nt.nodes.new('ShaderNodeMix'); n.data_type = kind
    if kind == 'RGBA': n.blend_type = blend
    _plug(nt, fac, n.inputs['Factor']); _plug(nt, a, n.inputs['A']); _plug(nt, b, n.inputs['B'])
    return n.outputs['Result']


def _xyz(nt, vec):
    n = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(vec, n.inputs[0])
    return n.outputs['X'], n.outputs['Y'], n.outputs['Z']


def _stretch(nt, vec, scale):
    n = nt.nodes.new('ShaderNodeMapping'); n.inputs['Scale'].default_value = scale
    nt.links.new(vec, n.inputs['Vector'])
    return n.outputs['Vector']


def _noise(nt, vec, scale, detail=3.0, rough=0.55, stretch=None):
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    nt.links.new(_stretch(nt, vec, stretch) if stretch else vec, n.inputs['Vector'])
    return n.outputs['Fac']


def _drops(nt, vec, scale, density, lens=False, stretch=None):
    """Standing water as a height field: a bead in some of the cells of a Voronoi pattern, a dome on paint that
    sheds water, a flatter lens on glass. Bigger beads stand taller."""
    v = nt.nodes.new('ShaderNodeTexVoronoi'); v.feature = 'F1'
    v.inputs['Scale'].default_value = scale; v.inputs['Randomness'].default_value = 1.0
    nt.links.new(_stretch(nt, vec, stretch) if stretch else vec, v.inputs['Vector'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(v.outputs['Color'], sep.inputs['Color'])
    r = _ss(nt, sep.outputs['Green'], 0.0, 1.0, 0.17, 0.44, 'LINEAR')
    t = _m(nt, 'DIVIDE', v.outputs['Distance'], r)
    k = _m(nt, 'SUBTRACT', 1.0, _m(nt, 'MULTIPLY', t, t), clamp=True)
    h = _m(nt, 'MULTIPLY', k if lens else _m(nt, 'SQRT', k), _m(nt, 'DIVIDE', r, 0.44))
    return _m(nt, 'MULTIPLY', h, _m(nt, 'GREATER_THAN', sep.outputs['Red'], 1.0 - density))


def _weather(m, fast, wear=0.6, dust=0.6, stain=0.5, beads=1.0, coat=1.0, coat_rough=0.035, bead_h=0.0011):
    """What a texture set cannot know: paint worn through on the edges, dirt packed into the corners, pale runs
    where water dries on the walls, and the rain itself as a clear film with beads standing in it."""
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = _bsdf(m)
    col, rough = _from(b.inputs['Base Color']), _from(b.inputs['Roughness'])
    geo = N.new('ShaderNodeNewGeometry')
    pos = geo.outputs['Position']
    nz = _xyz(nt, geo.outputs['True Normal'])[2]
    up = _ss(nt, nz, 0.55, 0.9)                              # 1 where a face looks up: rain lands and stands
    wall = _ss(nt, _m(nt, 'ABSOLUTE', nz), 0.6, 0.25)        # 1 on walls: rain runs down
    coat_w = coat
    if stain > 0:
        run = _m(nt, 'MULTIPLY', _ss(nt, _noise(nt, pos, 1.0, 5.0, 0.6, stretch=(26, 26, 0.8)), 0.5, 0.74), _m(nt, 'MULTIPLY', wall, stain))
        col = _mix(nt, _m(nt, 'MULTIPLY', run, 0.45), col, (0.2, 0.215, 0.23, 1))
        rough = _mix(nt, run, rough, 0.62, 'FLOAT')
    if dust > 0 and not fast:
        ao = N.new('ShaderNodeAmbientOcclusion'); ao.samples = 3; ao.inputs['Distance'].default_value = 0.045
        d = _m(nt, 'MULTIPLY', _ss(nt, ao.outputs['AO'], 0.85, 0.35), _ss(nt, _noise(nt, pos, 55.0, 3.0), 0.3, 0.65, 0.4 * dust, dust))
        col = _mix(nt, d, col, (0.045, 0.04, 0.034, 1))
        rough = _mix(nt, d, rough, 0.8, 'FLOAT')
        coat_w = _m(nt, 'MULTIPLY', _m(nt, 'SUBTRACT', 1.0, _m(nt, 'MULTIPLY', d, 0.8)), coat)
    if wear > 0 and not fast:
        bev = N.new('ShaderNodeBevel'); bev.samples = 3; bev.inputs['Radius'].default_value = 0.005
        dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
        L.new(bev.outputs['Normal'], dot.inputs[0]); L.new(geo.outputs['True Normal'], dot.inputs[1])
        w = _m(nt, 'MULTIPLY', _ss(nt, dot.outputs['Value'], 0.985, 0.9), _ss(nt, _noise(nt, pos, 85.0, 2.0), 0.4, 0.6, 0.0, wear))
        col = _mix(nt, w, col, (0.42, 0.43, 0.45, 1))
        rough = _mix(nt, w, rough, 0.3, 'FLOAT')
        metal = _from(b.inputs['Metallic'])
        _plug(nt, _m(nt, 'MAXIMUM', metal, w), b.inputs['Metallic'])
    _plug(nt, col, b.inputs['Base Color']); _plug(nt, rough, b.inputs['Roughness'])
    # the rain: a clear film over everything, mirror-smooth where water stands or runs, duller where the steel is only damp
    b.inputs['Coat IOR'].default_value = 1.33
    _plug(nt, coat_w, b.inputs['Coat Weight'])
    damp = _ss(nt, _noise(nt, pos, 1.0, 3.0, 0.5, stretch=(3.5, 3.5, 1.1)), 0.36, 0.62)
    runs = _m(nt, 'MULTIPLY', _ss(nt, _noise(nt, pos, 1.0, 2.0, 0.5, stretch=(75, 75, 1.5)), 0.6, 0.74), wall)
    _plug(nt, _mix(nt, runs, _m(nt, 'ADD', _m(nt, 'MULTIPLY', damp, 0.2), coat_rough), 0.02, 'FLOAT'), b.inputs['Coat Roughness'])
    if beads > 0 and coat > 0:
        on_top = _m(nt, 'MAXIMUM', _m(nt, 'MULTIPLY', _drops(nt, pos, 190.0, 0.36), 0.7), _drops(nt, pos, 68.0, 0.24))
        on_wall = _m(nt, 'MAXIMUM', _drops(nt, pos, 140.0, 0.22, stretch=(1, 1, 0.36)), _m(nt, 'MULTIPLY', runs, 0.45))
        h = _m(nt, 'ADD', _m(nt, 'MULTIPLY', on_top, up), _m(nt, 'MULTIPLY', on_wall, wall))
        bump = N.new('ShaderNodeBump'); bump.inputs['Distance'].default_value = bead_h * beads
        L.new(h, bump.inputs['Height']); L.new(bump.outputs['Normal'], b.inputs['Coat Normal'])
    return m


def _floor_glass():
    """Laminated floor glass: the pack's glass set, made to transmit, with rain standing on the walking face and a
    band of printed dots round the edge of every pane."""
    m = pbr('sw_floor_glass', 'glass', rough_mul=0.3, normal_strength=0.3)
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = _bsdf(m)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['IOR'].default_value = 1.52
    geo = N.new('ShaderNodeNewGeometry'); pos = geo.outputs['Position']
    x, y, _z = _xyz(nt, pos)
    up = _ss(nt, _xyz(nt, geo.outputs['True Normal'])[2], 0.5, 0.9)
    # water on the walking face: sheets where the pane dips, beads everywhere else
    sheet = _ss(nt, _noise(nt, pos, 1.4, 3.0), 0.48, 0.6)
    beads = _m(nt, 'MAXIMUM', _m(nt, 'MULTIPLY', _drops(nt, pos, 230.0, 0.6, lens=True), 0.55), _drops(nt, pos, 80.0, 0.3, lens=True))
    h = _m(nt, 'MULTIPLY', beads, _m(nt, 'SUBTRACT', 1.0, _m(nt, 'MULTIPLY', sheet, 0.85)))
    h = _m(nt, 'ADD', h, _m(nt, 'MULTIPLY', _noise(nt, pos, 9.0, 2.0), _m(nt, 'MULTIPLY', sheet, 0.5)))
    bump = N.new('ShaderNodeBump'); bump.inputs['Distance'].default_value = 0.0008
    L.new(_m(nt, 'MULTIPLY', h, up), bump.inputs['Height'])
    base_n = _from(b.inputs['Normal'])
    if isinstance(base_n, bpy.types.NodeSocket): L.new(base_n, bump.inputs['Normal'])
    L.new(bump.outputs['Normal'], b.inputs['Normal'])
    # distance in from the nearest trim, from where the point is on the grid of panes
    f = _m(nt, 'FRACT', _m(nt, 'DIVIDE', _m(nt, 'SUBTRACT', x, SPAN0), PITCH))
    ex = _m(nt, 'SUBTRACT', _m(nt, 'MULTIPLY', _m(nt, 'MINIMUM', f, _m(nt, 'SUBTRACT', 1.0, f)), PITCH), JOINT / 2)
    ex = _m(nt, 'MINIMUM', ex, _m(nt, 'MINIMUM', _m(nt, 'SUBTRACT', x, SPAN0 + END_STRIP), _m(nt, 'SUBTRACT', SPAN1 - END_STRIP, x)))
    ay = _m(nt, 'ABSOLUTE', y)
    d = _m(nt, 'MINIMUM', ex, _m(nt, 'MINIMUM', _m(nt, 'SUBTRACT', ay, JOINT / 2), _m(nt, 'SUBTRACT', Y_TRIM, ay)))
    band = _m(nt, 'POWER', _ss(nt, d, FRIT_BAND, 0.0, 0.0, 1.0, 'LINEAR'), 0.7)
    px = _m(nt, 'SUBTRACT', _m(nt, 'FRACT', _m(nt, 'DIVIDE', x, FRIT_PITCH)), 0.5)
    py = _m(nt, 'SUBTRACT', _m(nt, 'FRACT', _m(nt, 'DIVIDE', y, FRIT_PITCH)), 0.5)
    r = _m(nt, 'SQRT', _m(nt, 'ADD', _m(nt, 'MULTIPLY', px, px), _m(nt, 'MULTIPLY', py, py)))
    rd = _m(nt, 'MULTIPLY', band, 0.43)
    dot = _m(nt, 'MULTIPLY', _ss(nt, _m(nt, 'SUBTRACT', rd, r), 0.0, 0.07), _m(nt, 'GREATER_THAN', band, 0.02))
    frit = N.new('ShaderNodeBsdfPrincipled')
    frit.inputs['Base Color'].default_value = (0.02, 0.021, 0.023, 1); frit.inputs['Roughness'].default_value = 0.07
    L.new(bump.outputs['Normal'], frit.inputs['Normal'])
    mix = N.new('ShaderNodeMixShader')
    L.new(_m(nt, 'MULTIPLY', dot, up), mix.inputs[0]); L.new(b.outputs['BSDF'], mix.inputs[1]); L.new(frit.outputs['BSDF'], mix.inputs[2])
    L.new(mix.outputs['Shader'], next(n for n in N if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    return m


def _wall_glass(name='sw_side_glass'):
    """Side glazing and rail infill: clear, a touch blue-green, with rain sheeting down it and dirt along the sill.
    Beads and rivulets as geometry belong to the rain; this is only the film."""
    m = pbr(name, 'glass', rough_mul=0.2, normal_strength=0.25)
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = _bsdf(m)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['IOR'].default_value = 1.5
    geo = N.new('ShaderNodeNewGeometry'); pos = geo.outputs['Position']
    film = _noise(nt, pos, 1.0, 4.0, 0.6, stretch=(34, 34, 1.1))
    sill = _ss(nt, _xyz(nt, pos)[2], 0.5, 0.1)
    rough = _from(b.inputs['Roughness'])
    rough = _m(nt, 'ADD', rough, _m(nt, 'ADD', _m(nt, 'MULTIPLY', _ss(nt, film, 0.55, 0.8), 0.015), _m(nt, 'MULTIPLY', sill, 0.07)))
    _plug(nt, rough, b.inputs['Roughness'])
    bump = N.new('ShaderNodeBump'); bump.inputs['Distance'].default_value = 0.00012
    L.new(film, bump.inputs['Height'])
    base_n = _from(b.inputs['Normal'])
    if isinstance(base_n, bpy.types.NodeSocket): L.new(base_n, bump.inputs['Normal'])
    L.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def _glowing(name, mat_id, color, strength, **kw):
    """A pack surface that also gives light: its emission follows the 'sw_glow' value painted on the mesh."""
    m = pbr(name, mat_id, **kw)
    nt = m.node_tree; b = _bsdf(m)
    att = nt.nodes.new('ShaderNodeAttribute'); att.attribute_name = 'sw_glow'
    b.inputs['Emission Color'].default_value = (*color, 1)
    _plug(nt, _m(nt, 'MULTIPLY', att.outputs['Fac'], strength), b.inputs['Emission Strength'])
    return m


def _crack_materials(glow, fast):
    """Inside the glass a crack is an air gap: it mirrors what is under the pane, in patches where the faces have
    parted. Where it reaches the surface the glass is crushed to a frosted thread that catches the lamps.
    The red glow lives in both, strongest at the walking face and near the bolt."""
    m = bpy.data.materials.new('sw_crack'); m.use_nodes = True
    nt = m.node_tree; N, L = nt.nodes, nt.links
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial')
    geo = N.new('ShaderNodeNewGeometry')
    att = N.new('ShaderNodeAttribute'); att.attribute_name = 'sw_glow'
    gl = N.new('ShaderNodeBsdfGlossy'); gl.inputs['Color'].default_value = (0.86, 0.93, 1.0, 1); gl.inputs['Roughness'].default_value = 0.1
    tr = N.new('ShaderNodeBsdfTransparent')
    mix = N.new('ShaderNodeMixShader')
    L.new(_ss(nt, _noise(nt, geo.outputs['Position'], 380.0, 2.0), 0.4, 0.7, 0.12, 0.6), mix.inputs[0])
    L.new(tr.outputs['BSDF'], mix.inputs[1]); L.new(gl.outputs['BSDF'], mix.inputs[2])
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*CRACK_RED, 1)
    L.new(_m(nt, 'MULTIPLY', att.outputs['Fac'], 9.0 * glow), em.inputs['Strength'])
    add = N.new('ShaderNodeAddShader')
    L.new(mix.outputs['Shader'], add.inputs[0]); L.new(em.outputs['Emission'], add.inputs[1])
    L.new(add.outputs['Shader'], out.inputs['Surface'])

    e = bpy.data.materials.new('sw_crack_edge'); e.use_nodes = True
    nt = e.node_tree; b = _bsdf(e)
    b.inputs['Base Color'].default_value = (0.9, 0.96, 1.0, 1); b.inputs['Roughness'].default_value = 0.38
    b.inputs['Transmission Weight'].default_value = 0.7; b.inputs['IOR'].default_value = 1.5
    att = nt.nodes.new('ShaderNodeAttribute'); att.attribute_name = 'sw_glow'
    b.inputs['Emission Color'].default_value = (*CRACK_RED, 1)
    _plug(nt, _m(nt, 'MULTIPLY', att.outputs['Fac'], 120.0 * glow), b.inputs['Emission Strength'])
    return m, e


def _pebble_material():
    """The pack's granite at pebble scale, a pale quartz vein through it, wet."""
    m = pbr('sw_pebble', 'granite', metres=0.085, tint=(1.9, 1.8, 1.66), rough_mul=1.0, coat=0.85, coat_rough=0.07, normal_strength=1.6)
    nt = m.node_tree; b = _bsdf(m)
    tc = nt.nodes.new('ShaderNodeTexCoord'); p = tc.outputs['Object']
    dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    nt.links.new(p, dot.inputs[0]); dot.inputs[1].default_value = (0.55, 0.62, 0.56)
    t = _m(nt, 'ADD', dot.outputs['Value'], _m(nt, 'MULTIPLY', _noise(nt, p, 90.0, 4.0), 0.012))
    vein = _ss(nt, _m(nt, 'ABSOLUTE', _m(nt, 'SUBTRACT', t, 0.0095)), 0.0028, 0.0012)
    vein = _m(nt, 'MULTIPLY', vein, _ss(nt, _noise(nt, p, 160.0, 2.0), 0.25, 0.5, 0.45, 1.0))
    _plug(nt, _mix(nt, vein, _from(b.inputs['Base Color']), (0.72, 0.71, 0.68, 1)), b.inputs['Base Color'])
    b.inputs['Coat IOR'].default_value = 1.33
    return m


def _materials(ctx, fast):
    lamp = float(ctx.get('lamp_strength', 24.0))
    glow = max(0.0, float(ctx.get('crack_glow', 0.5)))
    M = {}
    M['truss'] = _weather(pbr('sw_truss_steel', 'graphite', tint=(0.6, 0.63, 0.68), rough_mul=0.95, grime=dict(amount=0.4, scale=2.2)),
                          fast, wear=0.7, dust=0.7, stain=0.6)
    M['strip'] = _weather(pbr('sw_trim_steel', 'steel', tint=(0.2, 0.21, 0.235), rough_mul=0.9, wet=dict(amount=0.5, scale=3.0)),
                          fast, wear=0.0, dust=0.6, stain=0.0, bead_h=0.0013)                 # the dark brushed steel trim at the thresholds
    M['under'] = pbr('sw_under_steel', 'graphite', tint=(0.5, 0.52, 0.56))                  # under the glass: dry
    M['stainless'] = _weather(pbr('sw_stainless', 'steel', tint=(0.8, 0.82, 0.85)), fast, wear=0.0, dust=0.5, stain=0.3)
    M['bolt'] = _weather(pbr('sw_bolt_steel', 'steel', tint=(0.46, 0.47, 0.5), rough_mul=0.7), fast, wear=0.0, dust=0.6, stain=0.0, bead_h=0.0008)
    M['rubber'] = _weather(pbr('sw_rubber', 'rubber'), fast, wear=0.0, dust=0.4, stain=0.0, coat=0.75, coat_rough=0.06)
    M['housing'] = _weather(pbr('sw_lamp_housing', 'black-plastic'), fast, wear=0.0, dust=0.0, stain=0.0, coat=0.6, beads=0.6)
    M['diffuser'] = _glowing('sw_lamp_diffuser', 'frosted', LAMP_COLOR, lamp)
    M['post_light'] = _glowing('sw_post_light', 'frosted', LAMP_COLOR, float(ctx.get('post_light', 5.0)))
    M['floor_glass'] = _floor_glass()
    M['side_glass'] = _wall_glass()
    M['void'] = solid('sw_void', (0.004, 0.004, 0.005), rough=0.9)
    M['pebble'] = _pebble_material()
    M['crack'], M['crack_edge'] = _crack_materials(glow, fast)
    return M


# ---------------------------------------------------------------- the glass floor
def _floor(M, coll, fast):
    """Twelve laminated panes, six along and two across, on a grid of steel: beams under every joint, a rubber
    and stainless joint trim over it, a steel trim at each threshold, an edge trim and a slot drain along each kerb."""
    g, strip, under, ss, rb, gr, void = B(), B(), B(), B(), B(), B(), B()
    panes = []
    xe0, xe1 = SPAN0 + END_STRIP, SPAN1 - END_STRIP                 # the glass shows between the two end trims
    for i in range(NP):
        xa = xe0 - BITE if i == 0 else PX[i] + GAP / 2
        xb = xe1 + BITE if i == NP - 1 else PX[i + 1] - GAP / 2
        ea = xe0 if i == 0 else PX[i] + JOINT / 2
        eb = xe1 if i == NP - 1 else PX[i + 1] - JOINT / 2
        for s in (-1, 1):
            g.box((xb - xa, Y_PANE - GAP / 2, GLASS_T), ((xa + xb) / 2, s * (Y_PANE + GAP / 2) / 2, FLOOR - GLASS_T / 2))
            panes.append(dict(centre=((ea + eb) / 2, s * (JOINT / 2 + Y_TRIM) / 2, FLOOR), size=(eb - ea, Y_TRIM - JOINT / 2),
                              glass=dict(centre=((xa + xb) / 2, s * (Y_PANE + GAP / 2) / 2, FLOOR), size=(xb - xa, Y_PANE - GAP / 2), thickness=GLASS_T)))
            for cx in (ea + 0.095, eb - 0.095):                      # four round bolt covers to a pane, each on a rubber collar
                for cy in (JOINT / 2 + 0.095, Y_TRIM - 0.095):
                    rb.lathe([(0.033, EPS), (0.033, 0.0022)], (cx, s * cy, 0), segs=24)
                    ss.lathe([(0.0285, 0.0022), (0.0285, 0.0078), (0.0268, 0.0094), (0.0, 0.0096)], (cx, s * cy, 0), segs=24)
    # the steel trim at each threshold, the packer under its outer half, the end beam
    for sx, x0 in ((1, SPAN0), (-1, SPAN1)):
        xin, xg = x0 + sx * END_STRIP, x0 + sx * (END_STRIP - BITE)
        strip.box((END_STRIP, 2 * Y_KERB, STRIP_TOP - EPS), ((x0 + xin) / 2, 0, (STRIP_TOP + EPS) / 2))
        under.box((abs(xg - x0) - 0.003, 2 * Y_KERB, -BEAM_TOP), ((x0 + xg) / 2 - sx * 0.0015, 0, BEAM_TOP / 2))
        under.box((0.20, 2 * Y_KERB, 0.26), (x0 + sx * 0.10, 0, BEAM_TOP - 0.13))
        rb.box((BITE + 0.03, 2 * Y_PANE, 0.0057), (xg + sx * (BITE + 0.03) / 2, 0, BEAM_TOP + 0.00285))
        for j in range(-4, 5):                                      # fixings along the trim: low ringed caps
            y = j * 0.31 + 0.155
            if abs(y - BOLT[1]) < 0.13 or abs(y - PEBBLE[1]) < 0.09 or abs(y) > Y_KERB - 0.1: continue
            ss.lathe([(0.017, STRIP_TOP), (0.017, STRIP_TOP + 0.0012), (0.015, STRIP_TOP + 0.0026), (0.0075, STRIP_TOP + 0.0026),
                      (0.0055, STRIP_TOP + 0.0012), (0.0, STRIP_TOP + 0.0012)], (x0 + sx * END_STRIP / 2, y, 0), segs=20)
    # beams under the joints, with the setting rubber the glass sits on
    for k in range(1, NP):
        under.box((0.10, 2 * 1.25, 0.20), (PX[k], 0, BEAM_TOP - 0.10))
        rb.box((0.10, 2 * 1.25, 0.0057), (PX[k], 0, BEAM_TOP + 0.00285))
    L = SPAN1 - SPAN0
    under.box((L - 0.4, 0.10, 0.16), (0, 0, BEAM_TOP - 0.08))
    rb.box((L - 0.4, 0.10, 0.0057), (0, 0, BEAM_TOP + 0.00285))
    for s in (-1, 1):
        under.box((L - 0.4, Y_DRAIN - 1.25, 0.154), (0, s * (Y_DRAIN + 1.25) / 2, BEAM_TOP - 0.077))    # ledger: carries the pane edge, walls the drain
        rb.box((L - 0.4, Y_PANE - 1.25, 0.0057), (0, s * (Y_PANE + 1.25) / 2, BEAM_TOP + 0.00285))
        # stainless edge trim: a flat leg over the edge of the glass, an upstand down the side of it
        ss.box((xe1 - xe0, Y_DRAIN - Y_TRIM, 0.004 - EPS), (0, s * (Y_DRAIN + Y_TRIM) / 2, (0.004 + EPS) / 2))
        ss.box((xe1 - xe0, Y_DRAIN - Y_PANE - 0.003, -BEAM_TOP), (0, s * (Y_DRAIN + Y_PANE + 0.003) / 2, BEAM_TOP / 2))
        # the slot drain between the trim and the kerb: this is where the rain goes
        void.box((xe1 - xe0, Y_KERB - Y_DRAIN, 0.005), (0, s * (Y_KERB + Y_DRAIN) / 2, -0.09))
        for yb in (Y_DRAIN + 0.0035, Y_KERB - 0.0035):
            gr.box((xe1 - xe0, 0.005, 0.012), (0, s * yb, -0.0055))
        pitch = 0.028 if fast else 0.014
        for j in range(int((xe1 - xe0) / pitch)):
            gr.box((0.006, Y_KERB - Y_DRAIN - 0.012, 0.010), (xe0 + (j + 0.5) * pitch, s * (Y_KERB + Y_DRAIN) / 2, -0.0045))
    # joint trim, after the pack's floor joint sheet: a ribbed rubber strip between two stainless edges
    mm = 0.001
    edge = [(-35, 0.3), (-35, 1.6), (-26, 6.0), (-21, 6.0), (-21, 0.3)]
    ribs = [(-21, 0.3), (-21, 3.4)]
    for i in range(7):
        ribs += [(-21 + 6 * i + 1.2, 5.2), (-21 + 6 * i + 4.8, 5.2), (-21 + 6 * i + 6, 3.4)]
    ribs.append((21, 0.3))
    runs = [((xe0, 0, 0), (xe1, 0, 0))]
    for k in range(1, NP):
        runs += [((PX[k], s * JOINT / 2, 0), (PX[k], s * Y_TRIM, 0)) for s in (-1, 1)]
        ss.box((0.094, 0.094, 0.0078 - EPS), (PX[k], 0, (0.0078 + EPS) / 2))                 # a square cover where two joints cross
        ss.lathe([(0.021, 0.0078), (0.021, 0.0094), (0.0195, 0.0104), (0.0, 0.0106)], (PX[k], 0, 0), segs=20)
    for p0, p1 in runs:
        ss.sweep([(u * mm, v * mm) for u, v in edge], p0, p1)
        ss.sweep([(-u * mm, v * mm) for u, v in reversed(edge)], p0, p1)
        rb.sweep([(u * mm, v * mm) for u, v in ribs], p0, p1)
    glass = g.make('sw_floor_glass', M['floor_glass'], coll, smooth=False, shadow=False)
    strip.make('sw_floor_trim_steel', M['strip'], coll, bevel=0.0012)
    under.make('sw_floor_frame', M['under'], coll, bevel=0.004)
    ss.make('sw_floor_stainless', M['stainless'], coll)
    rb.make('sw_floor_rubber', M['rubber'], coll)
    gr.make('sw_floor_drain', M['stainless'], coll, smooth=False)
    void.make('sw_floor_drain_bed', M['void'], coll, smooth=False)
    return panes, glass


# ---------------------------------------------------------------- the bolt and the pebble
def _bolt(M, coll):
    """The circular bolt cap of the look reference: a socket-head bolt on a round washer on a square clamp plate."""
    x, y, z = BOLT
    pl = B(); pl.box((0.09, 0.09, 0.010), (x, y, z + 0.005))
    pl.make('sw_bolt_plate', M['strip'], coll, bevel=0.0016)
    b = B()
    zw = z + 0.010
    b.lathe([(0.034, 0.0), (0.034, 0.0038), (0.0325, 0.0052), (0.022, 0.0052)], (x, y, zw), segs=32, cap1=False)
    zh = zw + 0.0052
    rings = b.lathe([(0.0235, 0.0), (0.0235, 0.0215), (0.0228, 0.0222), (0.0228, 0.0236), (0.0235, 0.0243), (0.0235, 0.0318), (0.0218, 0.0338)],
                    (x, y, zh), segs=24, cap0=False, cap1=False)
    top, ztop, Rh, deep = rings[-1], zh + 0.0338, 0.0108, 0.013          # hex socket: 18.7 mm across the flats
    hx = [len(b.verts) + i for i in range(6)]
    b.verts += [Vector((x + Rh * math.cos(i * PI / 3), y + Rh * math.sin(i * PI / 3), ztop)) for i in range(6)]
    hb = [len(b.verts) + i for i in range(6)]
    b.verts += [Vector((x + Rh * math.cos(i * PI / 3), y + Rh * math.sin(i * PI / 3), ztop - deep)) for i in range(6)]
    for i in range(6):
        j = (i + 1) % 6
        b.faces.append(tuple(top[(4 * i + k) % 24] for k in range(5)) + (hx[j], hx[i]))
        b.faces.append((hx[i], hx[j], hb[j], hb[i]))
    b.faces.append(tuple(hb))
    b.make('sw_bolt', M['bolt'], coll)
    return (x, y, z + 0.5 * (0.010 + 0.0052 + 0.0338)), zh + 0.0338


def _pebble(M, coll, seed, fast):
    """A small river pebble: a ball of 2562 points pushed about by noise, one flattish face down, sized so its
    middle is exactly at skywalk_common.PEBBLE while it rests on the trim and leans on the bolt plate."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4 if fast else 5, radius=1.0)
    off = Vector((seed * 0.37, 1.7, 4.2))
    rx, ry, rz = 0.031, 0.024, 0.0185
    for v in bm.verts:
        d = v.co.normalized()
        f = 1.0 + 0.2 * noise.noise(d * 1.25 + off) + 0.07 * noise.noise(d * 3.1 + off * 2) + 0.022 * noise.noise(d * 8.0 + off * 3)
        p = Vector((d.x * rx * f, d.y * ry * f, d.z * rz * f))
        if p.z < -0.55 * rz: p.z = -0.55 * rz + (p.z + 0.55 * rz) * 0.3          # the face it lies on
        v.co = Matrix.Rotation(0.5, 3, 'Z') @ p
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)]); hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    mid, k = (lo + hi) / 2, 2 * (PEBBLE[2] - STRIP_TOP) / (hi.z - lo.z)         # as tall as puts its middle at PEBBLE while it rests on the trim
    for v in bm.verts: v.co = (v.co - mid) * k
    low = [v.co.y for v in bm.verts if v.co.z < 0.004 * k / 0.96]                # how far south it reaches at the height of the bolt plate
    me = bpy.data.meshes.new('sw_pebble'); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.materials.append(M['pebble'])
    o = link(bpy.data.objects.new('sw_pebble', me), coll)
    o.location = PEBBLE
    uv_metres(o)
    return tuple(PEBBLE), tuple((hi - lo) * k), PEBBLE[1] + min(low)


# ---------------------------------------------------------------- the hairline crack
def _crack_lines(seed, origin, heading, box):
    """The whole crack as it stands at ctx['crack'] = 1: polylines of (x, y, d). d is how far the crack ran from
    the bolt to reach that point, so a younger crack is simply every point with d under a limit.
    Glass cracks run nearly straight, turn sharply, and fork at the turn: that is how these are drawn."""
    rng = random.Random(seed * 7919 + 13)
    x0, x1, y0, y1 = box
    todo = [(origin, heading, 1.27, 0.0, 0)]
    for ang, ln in ((0.6, 0.55), (-0.52, 0.8), (-1.1, 0.5), (1.3, 0.3), (-1.52, 0.42)):
        todo.append((origin, heading + ang + rng.uniform(-0.08, 0.08), ln * rng.uniform(0.85, 1.1), 0.0, 1))
    lines, STEP = [], 0.008
    while todo:
        (x, y), ang, length, d0, level = todo.pop(0)
        base, pts, d = ang, [(x, y, d0)], 0.0
        run, zig = rng.uniform(0.02, 0.07), rng.choice((-1, 1))
        while d < length:
            ang += rng.gauss(0.0, 0.012)
            run -= STEP
            if run <= 0:                                                                           # a turn, and often a fork off the outside of it
                turn = zig * rng.uniform(0.18, 0.62)
                if level < 3 and length - d > 0.07 and rng.random() < (0.5, 0.4, 0.3)[level]:
                    todo.append(((x, y), ang - turn * rng.uniform(0.8, 1.6), (length - d) * rng.uniform(0.3, 0.75), d0 + d, level + 1))
                ang += turn
                ang += (base - ang) * 0.45                                                         # it keeps its course
                if rng.random() < 0.75: zig = -zig
                run = rng.uniform(0.03, 0.13) * (1.0 + 0.25 * level)
            x += math.cos(ang) * STEP; y += math.sin(ang) * STEP; d += STEP
            if not (x0 < x < x1 and y0 < y < y1):                                                  # a crack stops at the edge of its pane
                pts.append((min(max(x, x0), x1), min(max(y, y0), y1), d0 + d)); break
            pts.append((x, y, d0 + d))
        if len(pts) > 2: lines.append(dict(pts=pts, level=level))
    return lines


def _cut(pts, reach):
    out = []
    for p in pts:
        if p[2] <= reach: out.append(p); continue
        if out:
            q = out[-1]; t = (reach - q[2]) / max(p[2] - q[2], 1e-9)
            if t > 1e-3: out.append((q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t, reach))
        break
    return out


def _crack(M, coll, amount, seed, width, fast):
    """Fine branching cracks in the top ply of the pane by the bolt, running east. Each is a real surface inside the
    glass (the fracture, as deep as the ply) with a crushed thread and a few chips where it breaks the walking face."""
    origin = (SPAN0 + END_STRIP - BITE + 0.004, BOLT[1] + 0.012)
    box = (SPAN0 + END_STRIP - BITE + 0.002, PX[1] - GAP / 2 - 0.002, -Y_PANE + 0.002, -GAP / 2 - 0.002)
    lines = _crack_lines(seed, origin, -0.1, box)
    far = max(p[2] for ln in lines for p in ln['pts'])
    full = [(BOLT[0], BOLT[1], FLOOR)] + [(p[0], p[1], FLOOR) for p in lines[0]['pts'][::5]]
    if amount <= 0.0:
        return full[:1], full, []
    reach = amount * far
    rng = random.Random(seed * 31 + 5)
    rv, rf, rg = [], [], []          # the fracture inside the glass
    sv, sf, sg = [], [], []          # the thread and chips on the walking face
    main = []
    for ln in lines:
        pts = _cut(ln['pts'], reach)
        if len(pts) < 2: continue
        if ln is lines[0]: main = pts
        lv = ln['level']
        tip_d = pts[-1][2]
        deep = PLY * (1.0, 0.85, 0.65, 0.5)[lv]
        half = 0.5 * 0.001 * (1.1, 0.85, 0.6, 0.45)[lv] * width
        ph = rng.uniform(0, 100)
        n0r, n0s = len(rv), len(sv)
        for i, (x, y, d) in enumerate(pts):
            a, c = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
            t = Vector((c[0] - a[0], c[1] - a[1])).normalized()
            nx, ny = -t.y, t.x
            tip = min(1.0, (tip_d - d) / 0.07); tip = tip * tip * (3 - 2 * tip)            # the last 7 cm thin out to nothing
            g = tip * (0.42 + 0.58 * math.exp(-d / 0.45)) * (1.0, 0.9, 0.75, 0.6)[lv]      # the glow: strongest near the bolt
            g *= 0.72 + 0.28 * noise.noise(Vector((d * 31.0, ph, 3.0)))                    # and never even along a crack
            lean = 0.0026 * noise.noise(Vector((d * 9.0, ph, 0.0)))                        # the fracture is never quite upright
            dz = deep * (0.25 + 0.75 * tip)
            rv += [(x, y, -0.0003), (x + nx * lean * 0.15, y + ny * lean * 0.15, -0.0003 - dz * 0.14), (x + nx * lean, y + ny * lean, -0.0003 - dz)]
            rg += [g * 0.6, g * 0.12, g * 0.02]
            w = half * (0.2 + 0.8 * tip) * (0.75 + 0.5 * rng.random())
            sv += [(x + nx * w, y + ny * w, 0.00014), (x - nx * w, y - ny * w, 0.00014)]
            sg += [g, g]
            if i:
                r0, r1 = n0r + 3 * (i - 1), n0r + 3 * i
                rf += [(r0, r1, r1 + 1, r0 + 1), (r0 + 1, r1 + 1, r1 + 2, r0 + 2)]
                s0, s1 = n0s + 2 * (i - 1), n0s + 2 * i
                sf.append((s0, s0 + 1, s1 + 1, s1))
            if tip > 0.9 and rng.random() < (0.02 if fast else 0.06) * (1.5 if lv == 0 else 1.0):   # a chip flaked off beside the crack
                side = rng.choice((-1, 1)); ln_ = rng.uniform(0.002, 0.006) * width; wd = rng.uniform(0.0012, 0.0035) * width
                k = len(sv)
                sv += [(x - t.x * ln_, y - t.y * ln_, 0.00018), (x + t.x * ln_, y + t.y * ln_, 0.00018),
                       (x + t.x * ln_ * 0.3 + nx * wd * side, y + t.y * ln_ * 0.3 + ny * wd * side, 0.00018)]
                sg += [g * 0.5] * 3; sf.append((k, k + 1, k + 2))
    made = []
    for name, v, f, gl, mat in (('sw_crack', rv, rf, rg, M['crack']), ('sw_crack_edge', sv, sf, sg, M['crack_edge'])):
        if not f: continue
        made.append(name)
        o = mesh_obj(name, v, f, mat, True, uv=False, coll=coll)
        o.data.attributes.new('sw_glow', 'FLOAT', 'POINT').data.foreach_set('value', gl)
        o.visible_shadow = False
    path = [(BOLT[0], BOLT[1], FLOOR)] + [(p[0], p[1], FLOOR) for p in main[::5]]
    if main and (main[-1][0], main[-1][1], FLOOR) != path[-1]: path.append((main[-1][0], main[-1][1], FLOOR))
    return path, full, made


# ---------------------------------------------------------------- the side trusses
def _truss(s, M, coll):
    """One Warren truss with verticals, in dark box sections: the first panel falls from the top of the west end
    post, the next rises, and so on, as in the look reference and the cutaway. Gusset plates and bolts at every node."""
    tag = 'N' if s > 0 else 'S'
    ch, web, pl, bo = B(), B(), B(), B()
    L, yc, dy = SPAN1 - SPAN0, s * (Y_T0 + Y_T1) / 2, Y_T1 - Y_T0
    zt, zb = CHORD_T0, KERB
    ch.box((L, dy, CHORD_T1 - CHORD_T0), (0, yc, (CHORD_T0 + CHORD_T1) / 2))
    ch.box((L, Y_T1 - Y_KERB, KERB - CHORD_B0), (0, s * (Y_T1 + Y_KERB) / 2, (KERB + CHORD_B0) / 2))
    for x in (SPAN0 + 0.10, SPAN1 - 0.10): web.box((0.20, dy, zt - zb + 0.02), (x, yc, (zt + zb) / 2))
    for k in range(1, NP): web.box((0.12, dy, zt - zb + 0.02), (PX[k], yc, (zt + zb) / 2))
    yin = s * (Y_T0 - 0.012)                                         # gusset plates stand 12 mm proud of the truss face

    def plate(outline): pl.slab([(x, s * Y_T0, z) for x, z in outline], (0, -s * 0.012, 0))
    def bolt(x, z, af=0.030): bo.hexbolt((x, yin, z), (0, -s, 0), af=af)
    def anchor(x, z0): bo.hexbolt((x, s * 1.45, z0), (0, 0, 1), af=0.036)

    DW, DD = 0.16, 0.185
    for k in range(NP):
        falls = k % 2 == 0                                           # panels 0, 2, 4 fall to the east; 1, 3, 5 rise
        xa = PX[k] + (0.31 if k == 0 else 0.15); xb = PX[k + 1] - (0.31 if k == NP - 1 else 0.15)
        top = Vector((xa if falls else xb, s * (Y_T0 + DD / 2), zt)); bot = Vector((xb if falls else xa, s * (Y_T0 + DD / 2), zb))
        d = (bot - top).normalized(); side = Vector((d.z, 0, -d.x))
        web.beam(top - d * 0.06, bot + d * 0.06, DD, DW)
        for end, sign in ((top, 1), (bot, -1)):                      # two rows of three bolts through the gusset at each end
            for i in range(3):
                for j in (-1, 1):
                    p = end + d * sign * (0.10 + 0.095 * i) + side * (0.042 * j)
                    bolt(p.x, p.z)
    for k in range(NP + 1):
        x = PX[k]
        end = k in (0, NP); e = 1 if k == 0 else -1
        if k % 2 == 0:                                               # a node on the top chord
            if end:
                plate([(x, 3.44), (x + e * 0.58, 3.44), (x + e * 0.60, 2.95), (x + e * 0.42, 2.86), (x, 2.86)])
                for z in (3.39, 3.31):
                    for dx in (0.07, 0.22, 0.37, 0.52): bolt(x + e * dx, z)
                for z in (3.14, 3.02, 2.92): bolt(x + e * 0.10, z)
                plate([(x, zb + 0.012), (x + e * 0.24, zb + 0.012), (x + e * 0.24, 0.42), (x, 0.42)])          # foot of the end post
                for dx, z in ((0.06, 0.2), (0.17, 0.2), (0.06, 0.34), (0.17, 0.34)): bolt(x + e * dx, z)
            else:
                plate([(x - 0.40, 3.44), (x + 0.40, 3.44), (x + 0.42, 2.95), (x + 0.24, 2.86), (x - 0.24, 2.86), (x - 0.42, 2.95)])
                for z in (3.39, 3.31):
                    for dx in (-0.30, -0.15, 0.0, 0.15, 0.30): bolt(x + dx, z)
                for z in (3.10, 2.98): bolt(x, z)
                plate([(x - 0.11, zb + 0.012), (x + 0.11, zb + 0.012), (x + 0.11, 0.40), (x - 0.11, 0.40)])    # foot of the vertical
                for z in (0.22, 0.32): bolt(x, z)
                pl.box((0.30, Y_T0 - Y_KERB - 0.006, 0.012), (x, s * (Y_T0 + Y_KERB + 0.006) / 2, zb + 0.006))
                for dx in (-0.10, 0.10): anchor(x + dx, zb + 0.012)
        else:                                                        # a node on the bottom chord: a shoe on the kerb
            plate([(x - 0.42, 0.40), (x - 0.24, 0.49), (x + 0.24, 0.49), (x + 0.42, 0.40), (x + 0.40, zb + 0.016), (x - 0.40, zb + 0.016)])
            for z in (0.25, 0.37): bolt(x, z)
            pl.box((0.92, Y_T0 - Y_KERB - 0.006, 0.016), (x, s * (Y_T0 + Y_KERB + 0.006) / 2, zb + 0.008))
            for dx in (-0.38, -0.19, 0.0, 0.19, 0.38): anchor(x + dx, zb + 0.016)
            plate([(x - 0.11, 3.10), (x + 0.11, 3.10), (x + 0.11, 3.44), (x - 0.11, 3.44)])                   # head of the vertical
            for dx, z in ((-0.055, 3.39), (0.055, 3.39), (-0.055, 3.31), (0.055, 3.31), (0.0, 3.21), (0.0, 3.14)): bolt(x + dx, z)
    ch.make(f'sw_truss_chords_{tag}', M['truss'], coll, bevel=0.012)
    web.make(f'sw_truss_web_{tag}', M['truss'], coll, bevel=0.009)
    pl.make(f'sw_truss_plates_{tag}', M['truss'], coll, bevel=0.0025)
    bo.make(f'sw_truss_bolts_{tag}', M['truss'], coll)


# ---------------------------------------------------------------- side glazing
def _glazing(s, M, coll):
    """Six floor-to-chord panes a side, fixed to the outer face of the truss: a rubber gasket between steel and
    glass, a charcoal pressure cap over every joint outside. The diagonals pass in front of the glass, clear of it."""
    tag = 'N' if s > 0 else 'S'
    gl, fr, rb = B(), B(), B()
    out = []
    z0, z1 = 0.03, CHORD_T0 + 0.07
    yi, yo = Y_GLZ, Y_GLZ + GLZ_T
    L = SPAN1 - SPAN0
    edges = [SPAN0 + 0.10] + PX[1:NP] + [SPAN1 - 0.10]
    for i in range(NP):
        xa, xb = edges[i] + 0.008, edges[i + 1] - 0.008
        gl.box((xb - xa, GLZ_T, z1 - z0), ((xa + xb) / 2, s * (yi + yo) / 2, (z0 + z1) / 2))
        ca = SPAN0 + 0.20 if i == 0 else PX[i] + 0.06
        cb = SPAN1 - 0.20 if i == NP - 1 else PX[i + 1] - 0.06
        out.append(dict(centre=((xa + xb) / 2, s * yo, (z0 + z1) / 2), size=(xb - xa, z1 - z0), normal=(0.0, float(s), 0.0), thickness=GLZ_T,
                        clear=dict(centre=((ca + cb) / 2, s * yo, (KERB + CHORD_T0) / 2), size=(cb - ca, CHORD_T0 - KERB))))
    for i, x in enumerate(edges):
        last = i in (0, NP)
        w = 0.20 if last else 0.06
        fr.box((w, Y_CAP - yo, z1 - z0 + 0.1), (x, s * (yo + Y_CAP) / 2, (z0 + z1) / 2))                  # pressure cap outside
        rb.box((w + 0.012, 0.004, z1 - z0 + 0.112), (x, s * (yo + 0.002), (z0 + z1) / 2))                 # its gasket: a black line each side
        gw = 0.20 if last else 0.12
        rb.box((gw + 0.02, Y_GLZ - Y_T1, z1 - z0), (x, s * (Y_T1 + Y_GLZ) / 2, (z0 + z1) / 2))            # gasket between steel and glass
    for za, zc, zg in ((z0 - 0.07, z0 + 0.045, (z0, KERB + 0.012)), (z1 - 0.045, z1 + 0.03, (CHORD_T0 - 0.012, z1))):
        fr.box((L, Y_CAP - yo, zc - za), (0, s * (yo + Y_CAP) / 2, (za + zc) / 2))                        # sill and head caps
        rb.box((L, 0.004, zc - za + 0.012), (0, s * (yo + 0.002), (za + zc) / 2))
        rb.box((L, Y_GLZ - Y_T1, zg[1] - zg[0]), (0, s * (Y_T1 + Y_GLZ) / 2, (zg[0] + zg[1]) / 2))
    fr.box((L, Y_GLZ + GLZ_T - Y_T1, 0.07), (0, s * (Y_T1 + yo) / 2, z0 - 0.035))                         # the sill the glass stands on
    fr.box((L, Y_GLZ + GLZ_T - Y_T1, 0.03), (0, s * (Y_T1 + yo) / 2, z1 + 0.015))
    gl.make(f'sw_glazing_{tag}', M['side_glass'], coll, smooth=False, shadow=False)
    fr.make(f'sw_glazing_caps_{tag}', M['truss'], coll, bevel=0.003)
    rb.make(f'sw_glazing_gaskets_{tag}', M['rubber'], coll, smooth=False)
    return out


# ---------------------------------------------------------------- handrails
def _handrail(s, M, coll):
    """After the pack's handrail sheet: dark square posts on stainless shoe plates, a round brushed stainless rail
    on a stem over each post, clear glass infill held by four clamps a pane. Each post carries a slim light on its
    walkway face: the bright upright lines under the rail in the look reference."""
    tag = 'N' if s > 0 else 'S'
    post, ss, gl, led, bo = B(), B(), B(), B(), B()
    y = s * Y_RAIL
    xs = [SPAN0 + 0.10] + [PX[k] + PITCH / 2 for k in range(NP)] + [SPAN1 - 0.10]
    zs, zp = KERB + 0.010, 1.035
    lights = []
    for x in xs:
        ss.box((0.08, 0.08, 0.010), (x, y, KERB + 0.005))
        for ax in (-1, 1):
            for ay in (-1, 1): bo.hexbolt((x + ax * 0.028, y + ay * 0.028, zs), (0, 0, 1), af=0.013, h=0.006)
        post.box((0.05, 0.05, zp - zs), (x, y, (zp + zs) / 2))
        ss.lathe([(0.021, 0.0), (0.021, 0.004), (0.0125, 0.006), (0.0125, RAIL_Z - zp - 0.008)], (x, y, zp), segs=20)   # collar and stem
        yl = y - s * 0.0262
        n = len(led.verts)
        led.box((0.008, 0.0024, 0.62), (x, yl, 0.66))
        led.glow.update({i: 1.0 for i in range(n, n + 8)})
        post.box((0.016, 0.0016, 0.64), (x, y - s * 0.0256, 0.66))                                                      # its bezel
        lights.append(dict(p0=(x, yl - s * 0.0012, 0.35), p1=(x, yl - s * 0.0012, 0.97), dir=(0.0, float(-s), 0.0)))
    ss.rod((SPAN0 + 0.015, y, RAIL_Z), (SPAN1 - 0.015, y, RAIL_Z), 0.0242, 20)
    for x in (xs[2], xs[5]): ss.rod((x - 0.013, y, RAIL_Z), (x + 0.013, y, RAIL_Z), 0.0256, 20)                         # sleeves where lengths of rail join
    for xa, xb in zip(xs, xs[1:]):
        ga, gb = xa + 0.055, xb - 0.055
        gl.box((gb - ga, 0.012, 0.74), ((ga + gb) / 2, y, 0.61))
        for xc, sg in ((xa, 1), (xb, -1)):
            for z in (0.38, 0.84): ss.box((0.044, 0.030, 0.046), (xc + sg * 0.047, y, z))
    post.make(f'sw_rail_posts_{tag}', M['truss'], coll, bevel=0.003)
    ss.make(f'sw_rail_{tag}', M['stainless'], coll)
    bo.make(f'sw_rail_bolts_{tag}', M['stainless'], coll)
    gl.make(f'sw_rail_glass_{tag}', M['side_glass'], coll, smooth=False, shadow=False)
    led.make(f'sw_rail_lights_{tag}', M['post_light'], coll, smooth=False, shadow=False)
    return lights


# ---------------------------------------------------------------- the lamps under the top chords
def _lamps(s, M, coll):
    """After the pack's light strip sheet: a slim black extruded shell with flush end caps and a milky diffuser, one
    1.2 m batten to a panel, hung on the inner lower edge of the top chord and turned 40 degrees towards the walkway."""
    tag = 'N' if s > 0 else 'S'
    hs, df = B(), B()
    out = []
    a = math.radians(40)
    e = Vector((0, -s * math.sin(a), -math.cos(a)))                 # where the light goes
    w = Vector((0, -s * math.cos(a), math.sin(a)))                  # across the face of the lamp
    X = Vector((1, 0, 0))
    LEN, WID, DEP = 1.20, 0.075, 0.046
    shell = [(-WID / 2, 0), (WID / 2, 0), (WID / 2, DEP), (WID / 2 - 0.006, DEP), (WID / 2 - 0.006, DEP - 0.009),
             (-WID / 2 + 0.006, DEP - 0.009), (-WID / 2 + 0.006, DEP), (-WID / 2, DEP)]
    lens, lens_glow = [], []
    for i in range(7):
        t = i / 3 - 1
        lens.append((-0.0315 + i * 0.0105, DEP - 0.007 + 0.0095 * (1 - t * t))); lens_glow.append(0.55 + 0.45 * (1 - t * t))
    lens += [(0.0315, DEP - 0.014), (-0.0315, DEP - 0.014)]; lens_glow += [0.3, 0.3]
    R = Matrix((X, w, e)).transposed()
    yb, zb = s * 1.452, CHORD_T0 + 0.014
    for k in range(NP):
        xc = PX[k] + PITCH / 2
        p0, p1 = Vector((xc - LEN / 2, yb, zb)), Vector((xc + LEN / 2, yb, zb))
        hs.sweep(shell, p0, p1, up=e, caps=False)
        df.sweep(lens, p0 + X * 0.006, p1 - X * 0.006, up=e, glow=lens_glow)
        for p, sx in ((p0, -1), (p1, 1)):
            c = p + X * sx * 0.003 + e * (DEP / 2 + 0.002)
            hs.box((0.010, WID + 0.004, DEP + 0.012), c, R)                                         # end cap
            for v in (-0.013, 0.013): hs.lathe([(0.0032, 0.0), (0.0032, 0.0012)], c + X * sx * 0.005 + e * v, X * sx, segs=10)
        for dx in (-0.42, 0.42):                                                                    # bracket to the chord
            hs.box((0.03, 0.04, 0.03), (xc + dx, s * 1.4815, zb + 0.004))
            hs.box((0.045, 0.017, 0.075), (xc + dx, s * (Y_T0 - 0.0085), CHORD_T0 + 0.055))
        hs.rod((xc - 0.5, s * 1.479, CHORD_T0 + 0.10), (xc - 0.5, s * 1.468, zb + 0.012), 0.005, 10)   # its lead down from the conduit
        c0, c1 = p0 + X * 0.006 + e * (DEP - 0.002), p1 - X * 0.006 + e * (DEP - 0.002)
        out.append(dict(p0=tuple(c0), p1=tuple(c1), dir=tuple(e), length=(c1 - c0).length, width=0.063))
    hs.rod((SPAN0 + 0.02, s * 1.479, CHORD_T0 + 0.10), (SPAN1 - 0.02, s * 1.479, CHORD_T0 + 0.10), 0.008, 12)          # conduit along the chord
    for j in range(13):
        hs.box((0.02, 0.03, 0.03), (SPAN0 + 0.35 + j * 0.708, s * 1.487, CHORD_T0 + 0.10))
    hs.make(f'sw_lamp_housings_{tag}', M['housing'], coll)
    df.make(f'sw_lamp_diffusers_{tag}', M['diffuser'], coll, shadow=False)
    return out


# ---------------------------------------------------------------- everything
def build(ctx=None):
    """Build the span into the current scene and return what the other parts need, in Blender world metres."""
    global BOLT
    ctx = ctx or {}
    t0 = time.time()
    fast = bool(ctx.get('fast', False))
    amount = min(1.0, max(0.0, float(ctx.get('crack', 1.0))))
    seed = int(ctx.get('seed', 11))
    coll = bpy.data.collections.new('skywalk_structure')
    bpy.context.scene.collection.children.link(coll)
    M = _materials(ctx, fast)
    pebble, pebble_size, south = _pebble(M, coll, seed, fast)
    BOLT = (PEBBLE[0], south - 0.045 + 0.0012, STRIP_TOP)        # the pebble is wedged against the north edge of the bolt plate
    panes, _ = _floor(M, coll, fast)
    bolt, bolt_top = _bolt(M, coll)
    path, path_full, crack_objs = _crack(M, coll, amount, seed, float(ctx.get('crack_width', 1.0)), fast)
    lamps, glazing, post_lights = [], [], []
    for s in (1, -1):
        _truss(s, M, coll)
        glazing += _glazing(s, M, coll)
        post_lights += _handrail(s, M, coll)
        lamps += _lamps(s, M, coll)
    print('skywalk_structure: built in %.2f s, %d objects' % (time.time() - t0, len(coll.objects)), flush=True)
    return {
        'lamps': lamps, 'glazing': glazing, 'floor_panes': panes, 'bolt': bolt, 'pebble': pebble, 'crack_path': path,
        # extras, beyond what was asked for
        'crack_path_full': path_full, 'crack_objects': crack_objs, 'post_lights': post_lights, 'bolt_top': (bolt[0], bolt[1], bolt_top),
        'pebble_size': pebble_size, 'collection': coll.name, 'lamp_color': LAMP_COLOR, 'lamp_strength': float(ctx.get('lamp_strength', 24.0)),
        'panel_points': list(PX), 'rail_height': RAIL_Z + 0.0242, 'kerb': dict(y=Y_KERB, top=KERB), 'build_seconds': time.time() - t0,
    }


# ---------------------------------------------------------------- by itself: only this part, neutral light, a camera
VIEWS = {
    # name: (camera position, look-at, vertical field of view, what it is checked against)
    'look':    ((-5.25, -0.75, 0.30), (4.02, 3.0, 0.42), 55.0, 'Maps 00, the supplied look reference: low at the west threshold'),
    'axis':    ((-6.5, 0.0, 1.55), (4.6, 0.0, 1.25), 50.0, 'Maps 05 and 07: down the span from the west landing'),
    'north':   ((-0.55, 0.62, 1.18), (4.2, 1.95, 1.3), 48.0, 'Maps 06: the north wall at a shallow angle'),
    'cutaway': ((0.0, -10.5, 8.6), (0.0, 0.25, 0.7), 40.0, 'Maps 03: the whole span from above, south side lifted off'),
    'elev':    ((0.0, -1.2, 1.7), (0.0, 1.7, 1.7), 0.0, 'Maps 14: north elevation, drawn square on'),
    'bolt':    ((-4.9, -0.58, 0.23), (-4.44, -0.25, 0.012), 30.0, 'Props bolt-cover and pebble: three-quarter'),
    'crack':   ((-4.05, -0.72, 1.55), (-3.9, -0.62, 0.0), 52.0, 'the crack in the first pane, from above'),
    'pane':    ((-1.95, -1.02, 0.62), (-2.98, -0.12, 0.0), 40.0, 'Props floor-pane and skywalk-gasket: three-quarter'),
    'base':    ((-2.25, 0.72, 0.6), (-3.0, 1.52, 0.16), 42.0, 'Maps 06 foreground: the shoe of a diagonal, the kerb, the drain'),
    'node':    ((-2.5, 0.35, 2.35), (-1.62, 1.5, 3.2), 40.0, 'Maps 06 top: a node on the top chord and the lamps'),
    'lamp':    ((-3.25, 0.95, 2.86), (-3.6, 1.46, 3.22), 34.0, 'Props linear-lamp: three-quarter and end cap'),
    'rail':    ((-1.45, 0.42, 1.0), (-2.25, 1.46, 0.66), 42.0, 'Props handrail: three-quarter'),
    'glazing': ((0.2, 0.55, 1.5), (0.0, 1.75, 1.45), 46.0, 'Props glazing-bay: front, with the mullion and its gasket'),
}


def _standin(studio):
    """Only for checking this part alone: something for the glass to show and the wet steel to mirror.
    The real city, sky and rain are skywalk_world.py; the real landings are skywalk_ends.py."""
    import lib
    scene = bpy.context.scene
    world = bpy.data.worlds.new('test'); world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    scene.world = world
    stone = solid('test_stone', (0.045, 0.045, 0.05), rough=0.3)
    ends = B()
    for sx in (-1, 1):
        ends.box((2.4, 3.5, 0.4), (sx * 5.8, 0, -0.2))
    if studio:
        bg.inputs['Color'].default_value = (0.5, 0.5, 0.5, 1); bg.inputs['Strength'].default_value = 0.55
        ends.make('test_landings', solid('test_grey', (0.4, 0.4, 0.4), rough=0.6), None, smooth=False)
        lib.light('test_key', 'AREA', (-6.0, -4.0, 6.0), 9000, (1, 1, 1), target=(-3.0, 0.5, 0.5), shape='RECTANGLE', size=5.0, size_y=5.0)
        return
    bg.inputs['Color'].default_value = (0.012, 0.018, 0.036, 1); bg.inputs['Strength'].default_value = 1.0
    ends.box((0.4, 9.0, 12.0), (-7.2, 0, 2.0)); ends.box((0.4, 9.0, 12.0), (7.2, 0, 2.0))
    ends.make('test_landings', stone, None, smooth=False)
    door = B(); door.quad((6.99, -0.9, 0.0), (6.99, 0.9, 0.0), (6.99, 0.9, 2.3), (6.99, -0.9, 2.3))
    door.make('test_door', lib.emitter('test_door', (1.0, 0.72, 0.42), 0.06), None, smooth=False)
    rng = random.Random(5)
    dark = B(); lit = [B(), B(), B()]
    for side in (-1, 1):
        for k in range(26):
            x = -115 + k * 9 + rng.uniform(-3, 3); dist = rng.uniform(32, 150); wd = rng.uniform(10, 22); dp = rng.uniform(10, 20)
            top, base = rng.uniform(-30, 55), -70.0
            dark.box((wd, dp, top - base), (x, side * (dist + dp / 2), (top + base) / 2))
            fy = side * (dist - 0.05); nx, nz = int(wd / 1.6), int((top - base) / 3.2)
            for ix in range(nx):
                for iz in range(nz):
                    if rng.random() < 0.62: continue
                    cx, cz = x - wd / 2 + (ix + 0.5) * wd / nx, base + (iz + 0.5) * (top - base) / nz
                    rng.choice(lit).quad((cx - 0.55, fy, cz - 0.8), (cx + 0.55, fy, cz - 0.8), (cx + 0.55, fy, cz + 0.8), (cx - 0.55, fy, cz + 0.8))
    for k in range(900):                                             # the street far below: lamps and tail lights
        x, y = rng.uniform(-90, 90), rng.uniform(-28, 28); r = rng.uniform(0.25, 0.7)
        rng.choice(lit).quad((x - r, y - r, -69.9), (x + r, y - r, -69.9), (x + r, y + r, -69.9), (x - r, y + r, -69.9))
    dark.box((400, 400, 1.0), (0, 0, -70.5))
    dark.make('test_city', solid('test_city', (0.02, 0.022, 0.026), rough=0.35), None, smooth=False)
    for b, (c, st) in zip(lit, (((1.0, 0.72, 0.38), 9.0), ((0.55, 0.78, 1.0), 7.0), ((1.0, 0.9, 0.7), 5.0))):
        o = b.make('test_lit', lib.emitter('test_lit', c, st), None, smooth=False, shadow=False)
    lib.light('test_sky', 'AREA', (0.0, 0.0, 9.0), 900, (0.75, 0.85, 1.0), target=(0, 0, 0), shape='RECTANGLE', size=12.0, size_y=5.0)


def main():
    import lib
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = argv[0] if argv and not argv[0].startswith('--') else os.path.join(lib.ROOT, 'assets-src', 'bake', 'skywalk', 'structure', 'check.png')
    w, h, spp = (int(argv[1]), int(argv[2]), int(argv[3])) if len(argv) >= 4 and argv[1].isdigit() else (840, 472, 24)
    opt = lambda k, d: type(d)(argv[argv.index(k) + 1]) if k in argv else d
    view = opt('--view', 'look')
    studio = '--studio' in argv
    scene = lib.reset()
    ctx = dict(fast='--fast' in argv, crack=opt('--crack', 1.0), crack_glow=opt('--glow', 0.5), seed=opt('--seed', 11))
    if '--lamp' in argv: ctx['lamp_strength'] = opt('--lamp', 24.0)
    t0 = time.time()
    data = build(ctx)
    print('BUILD_SECONDS %.2f' % (time.time() - t0), flush=True)
    for k in ('lamps', 'glazing', 'floor_panes'): print('RETURN', k, len(data[k]), data[k][0])
    for k in ('bolt', 'pebble', 'crack_path'): print('RETURN', k, data[k] if k != 'crack_path' else (len(data[k]), data[k][:2], data[k][-1]))
    _standin(studio)
    lib.setup_cycles(scene, w, h, spp, exposure=opt('--exposure', 0.0 if studio else 1.0), look='AgX - Punchy')
    scene.render.image_settings.file_format = 'PNG' if out.lower().endswith('.png') else 'JPEG'
    if '--save' in argv: bpy.ops.wm.save_as_mainfile(filepath=opt('--save', ''))
    views = opt('--views', '').split(',') if '--views' in argv else [view]
    for v in views:                                                  # --views a,b,c renders several in one go: <out>_<view>.png
        pos, look, fov, _ = VIEWS[v]
        for o in scene.objects:                                      # lift the south side off, as the pack's cutaway does
            if o.name.endswith('_S'): o.hide_render = v in ('cutaway', 'elev')
        cam = lib.camera('cam_' + v, pos, look, fov or 40.0, fstop=opt('--fstop', 0.0) or None, focus=None)
        if not fov:
            cam.data.type = 'ORTHO'; cam.data.ortho_scale = 5.6; cam.location = (0.0, -30.0, 1.7)
        t1 = time.time()
        root, ext = os.path.splitext(out)
        lib.render(scene, cam, out if len(views) == 1 else f'{root}_{v}{ext}')
        print('RENDER_SECONDS %s %.1f' % (v, time.time() - t1), flush=True)


if __name__ == '__main__':
    main()
