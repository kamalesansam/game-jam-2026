"""Shared measurements, materials and fast mesh helpers for the glass skywalk.

The skywalk is rebuilt from the owner's reference pack (assets-src/reference/Hairline - Blender References,
map "00 Glass Skywalk"). Every part module imports from here so the pieces meet:
    skywalk_structure.py   the span: glass floor, trusses, glazing, handrails, lamps, the bolt and the pebble
    skywalk_ends.py        the two landings, their portals, tower doors and facades
    skywalk_world.py       the city around and below, the sky, the rain
    skywalk.py             the director: command line, lights, fog, cameras, post, render

Blender axes: +X east, +Y north, +Z up, metres. The game uses Y up: game (x, y, z) is Blender (x, -z, y).
Never loop over bpy.ops to make many objects: it is quadratic. Build meshes from vertex lists with the helpers here.
"""
import bpy, json, math, os
from mathutils import Matrix, Vector
from lib import ROOT, link, tiled, solid, emitter  # noqa: F401

PI = math.pi
PACK = os.path.join(ROOT, 'assets-src', 'reference', 'Hairline - Blender References')
MAPS = os.path.join(PACK, 'Maps', '00 Glass Skywalk')
PROPS = os.path.join(PACK, 'Props', '00 Glass Skywalk')
MATS = os.path.join(PACK, 'Materials')

# ---------------------------------------------------------------- the room, from the dimensioned plan and the floor trace (160 px per metre)
LEN, WID, HGT = 14.0, 3.5, 3.5
X0, X1 = -7.0, 7.0              # west and east ends, where the towers are
Y0, Y1 = -1.75, 1.75            # south and north edges of the floor
SPAN0, SPAN1 = -4.6, 4.6        # the glass span. West landing: X0 to SPAN0. East landing: SPAN1 to X1
FLOOR = 0.0                     # top of the walking surface everywhere
PEBBLE = (-4.5, -0.2, 0.02)     # the threshold pebble, from world-coordinates.json: game (-4.5, 0.02, 0.2)


def to_blender(g):
    """A game position (Y up) as a Blender position (Z up)."""
    return (g[0], -g[2], g[1])


# ---------------------------------------------------------------- the pack's 1K materials (diff, arm, nor_gl)
_CATALOG = {m['id']: m for m in json.load(open(os.path.join(MATS, 'materials.json')))}


def pack_tex(mat_id):
    """Paths of a pack material: (diff, nor_gl, arm, tile_metres). arm is R ambient occlusion, G roughness, B metallic."""
    m = _CATALOG[mat_id]
    return os.path.join(PACK, m['diff']), os.path.join(PACK, m['nor_gl']), os.path.join(PACK, m['arm']), m['tile_metres']


def pbr(name, mat_id, metres=None, **kw):
    """A Principled material from a pack texture set. The mesh needs UVs in metres: every helper below makes them.
    kw goes to lib.tiled: tint, rough_mul, coat, coat_rough, normal_strength, wet=dict(amount, scale), grime=dict(amount, scale), metallic."""
    diff, nor, arm, tile = pack_tex(mat_id)
    return tiled(name, diff, nor, arm_path=arm, metres=metres or tile, **kw)


def glass(name, rough=0.0, ior=1.5, color=(1, 1, 1)):
    """Clear architectural glass. Give thin panes real thickness, or shadows and refraction go wrong."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough
    b.inputs['IOR'].default_value = ior
    return m


# ---------------------------------------------------------------- fast geometry: no bpy.ops, UVs in metres
def uv_metres(obj):
    """Box-project UVs in metres by each face's dominant axis. Object scale must be 1."""
    me = obj.data
    uv = me.uv_layers.active or me.uv_layers.new(name='UVMap')
    verts, loops = me.vertices, me.loops
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = verts[loops[li].vertex_index].co
            uv.data[li].uv = (co.y, co.z) if ax == 0 else ((co.x, co.z) if ax == 1 else (co.x, co.y))
    return obj


def mesh_obj(name, verts, faces, mat=None, smooth=False, uv=True, coll=None):
    """One object from vertex and face lists, in world coordinates, with UVs in metres."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if mat is not None: me.materials.append(mat)
    o = link(bpy.data.objects.new(name, me), coll)
    if uv: uv_metres(o)
    return o


_BOX_FACES = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]


def box_verts(size, pos=(0, 0, 0), rot=None):
    """The eight corners of a box of the given size centred on pos, optionally rotated by a Matrix or an Euler tuple."""
    sx, sy, sz = (s / 2 for s in size)
    pts = [Vector(p) for p in ((-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz))]
    if rot is not None:
        R = rot if isinstance(rot, Matrix) else Matrix.LocRotScale(None, __import__('mathutils').Euler(rot), None).to_3x3()
        R = R.to_3x3() if len(R) == 4 else R
        pts = [R @ p for p in pts]
    c = Vector(pos)
    return [p + c for p in pts]


class Builder:
    """Gathers many boxes, beams and quads into one mesh. Use one Builder per material, then call .obj()."""

    def __init__(self):
        self.verts, self.faces = [], []

    def box(self, size, pos=(0, 0, 0), rot=None):
        n = len(self.verts)
        self.verts += box_verts(size, pos, rot)
        self.faces += [tuple(i + n for i in f) for f in _BOX_FACES]
        return self

    def beam(self, p0, p1, width, depth, roll=0.0):
        """A rectangular section from p0 to p1. width is across (horizontal for a level beam), depth is the other side."""
        a, b = Vector(p0), Vector(p1)
        d = b - a
        length = d.length
        if length < 1e-6: return self
        z = d.normalized()
        ref = Vector((0, 0, 1)) if abs(z.z) < 0.99 else Vector((1, 0, 0))
        x = ref.cross(z).normalized(); y = z.cross(x).normalized()
        if roll:
            Rr = Matrix.Rotation(roll, 3, z); x, y = Rr @ x, Rr @ y
        R = Matrix((x, y, z)).transposed()
        return self.box((width, depth, length), (a + b) / 2, R)

    def tube(self, p0, p1, radius, segs=12):
        a, b = Vector(p0), Vector(p1)
        z = (b - a).normalized()
        ref = Vector((0, 0, 1)) if abs(z.z) < 0.99 else Vector((1, 0, 0))
        x = ref.cross(z).normalized(); y = z.cross(x).normalized()
        n = len(self.verts)
        for end in (a, b):
            for k in range(segs):
                t = 2 * PI * k / segs
                self.verts.append(end + (x * math.cos(t) + y * math.sin(t)) * radius)
        for k in range(segs):
            k2 = (k + 1) % segs
            self.faces.append((n + k, n + k2, n + segs + k2, n + segs + k))
        self.faces.append(tuple(n + k for k in reversed(range(segs))))
        self.faces.append(tuple(n + segs + k for k in range(segs)))
        return self

    def quad(self, a, b, c, d):
        n = len(self.verts)
        self.verts += [Vector(a), Vector(b), Vector(c), Vector(d)]
        self.faces.append((n, n + 1, n + 2, n + 3))
        return self

    def obj(self, name, mat=None, smooth=False, bevel=0.0, coll=None):
        o = mesh_obj(name, self.verts, self.faces, mat, smooth, coll=coll)
        if bevel > 0:
            m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'
        return o
