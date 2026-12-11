"""The two ends of the glass skywalk: the landings, their concrete portals and tower doors, and the towers they belong to.

Built from the owner's reference pack, map "00 Glass Skywalk":
    the look reference (the far concrete wall, its recessed doorway, warm light, the glass tower above it),
    views 04, 08, 09, 10, and the prop sheets arch, east-landing, facade, threshold-drain, tower-door, west-threshold.

    build(ctx) -> dict      called once by the director (skywalk.py). ctx: fast, crack, crack_glow, seed (all optional).

Run alone to check the part:
    Blender --background --factory-startup --python skywalk_ends.py -- <out.png> [w h samples] [--view name] [--fast] [--people] [--fog]
    views: span, hero, inside, exterior, door, threshold, facade, down

Each end is described once in landing coordinates (u, y, z): u runs from the portal face into the tower, so the west end
is the east end mirrored. Blender axes: +X east, +Y north, +Z up, metres.
"""
import bpy, bmesh, json, math, os, random, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector
import lib
from lib import link, solid
from skywalk_common import PI, SPAN0, SPAN1, X1, Y0, Y1, FLOOR, HGT, Builder, box_verts, mesh_obj, pbr

# ---------------------------------------------------------------- measurements (metres)
LAND = X1 - SPAN1            # 2.4: depth of a landing, portal face to end wall
HALF = Y1                    # 1.75: half the floor width
WALL_T = 0.45                # the portal wall, measured along the span
OPEN_W, OPEN_H = 2.9, 2.65   # the clear opening of the portal (the "arch")
CLEAR_W, CLEAR_H = OPEN_W, OPEN_H
ROOM_H = 2.80                # landing ceiling, 0.15 above the lintel
END_T = 0.25                 # the end wall the door sits in
BLOCK_D = LAND + END_T       # the concrete block runs this far back from the portal face
BH = 2.75                    # half width of the concrete block: 1.0 m of concrete outside each truss
BLOCK_TOP, BLOCK_BOT = 3.6, -1.5
DOOR_W, DOOR_H = 2.0, 2.45   # the recess in the end wall, filled by the door frame
PLATE, JOINT = 0.02, 0.016   # cast panels stand 20 mm proud of 16 mm joints
MOD, FTF, VIS = 1.375, 3.9, 3.0          # curtain wall: pane module, floor to floor, height of the vision glass
ROOM_D = 6.3                 # how far the rooms behind the glass go back
SETBACK = 12.0               # the tower shaft stands this far behind the podium face
WARM = (1.0, 0.52, 0.21)     # the warm fixtures: jamb strips, downlights, door light


# ---------------------------------------------------------------- mesh helpers: outward normals, no bpy.ops
_OUT = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


class MB(Builder):
    """Builder with outward-facing boxes, round parts that shade smooth, sheared boxes and welded cast panels."""

    def __init__(self):
        super().__init__()
        self.smooth = []

    def _pad(self):
        self.smooth += [False] * (len(self.faces) - len(self.smooth))

    def box(self, size, pos=(0, 0, 0), rot=None):
        n = len(self.verts)
        self.verts += box_verts(size, pos, rot)
        self.faces += [tuple(i + n for i in f) for f in _OUT]
        return self

    def span(self, x, y, z):
        """A box from three (min, max) ranges."""
        return self.box((abs(x[1] - x[0]), abs(y[1] - y[0]), abs(z[1] - z[0])), ((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2))

    def hexa(self, x, y, zb, zt):
        """A box whose bottom and top heights depend on x: zb(x), zt(x). For ramps."""
        x0, x1 = min(x), max(x); y0, y1 = min(y), max(y)
        n = len(self.verts)
        self.verts += [Vector(p) for p in ((x0, y0, zb(x0)), (x1, y0, zb(x1)), (x1, y1, zb(x1)), (x0, y1, zb(x0)),
                                           (x0, y0, zt(x0)), (x1, y0, zt(x1)), (x1, y1, zt(x1)), (x0, y1, zt(x0)))]
        self.faces += [tuple(i + n for i in f) for f in _OUT]
        return self

    @staticmethod
    def _basis(p0, p1):
        a, b = Vector(p0), Vector(p1)
        z = (b - a).normalized()
        ref = Vector((0, 0, 1)) if abs(z.z) < 0.99 else Vector((1, 0, 0))
        x = ref.cross(z).normalized()
        return a, b, x, z.cross(x)

    def cyl(self, p0, p1, r, segs=16, r1=None, caps=(True, True)):
        """A cylinder, or a cone when r1 is given. The caps have their own vertices, so the side shades smooth."""
        self._pad()
        a, b, x, y = self._basis(p0, p1)
        r1 = r if r1 is None else r1
        d = [x * math.cos(2 * PI * k / segs) + y * math.sin(2 * PI * k / segs) for k in range(segs)]
        n = len(self.verts)
        self.verts += [a + v * r for v in d] + [b + v * r1 for v in d]
        for k in range(segs):
            k2 = (k + 1) % segs
            self.faces.append((n + k, n + k2, n + segs + k2, n + segs + k)); self.smooth.append(True)
        if caps[0]:
            m = len(self.verts); self.verts += [a + v * r for v in d]
            self.faces.append(tuple(m + k for k in reversed(range(segs)))); self.smooth.append(False)
        if caps[1]:
            m = len(self.verts); self.verts += [b + v * r1 for v in d]
            self.faces.append(tuple(m + k for k in range(segs))); self.smooth.append(False)
        return self

    def ring(self, p0, p1, ro, ri, segs=24):
        """A flat ring (a washer or a trim ring) from p0 to p1."""
        self._pad()
        a, b, x, y = self._basis(p0, p1)
        d = [x * math.cos(2 * PI * k / segs) + y * math.sin(2 * PI * k / segs) for k in range(segs)]
        n = len(self.verts); s = segs
        for end, r in ((a, ro), (b, ro), (a, ri), (b, ri), (a, ro), (a, ri), (b, ro), (b, ri)):
            self.verts += [end + v * r for v in d]
        for k in range(s):
            k2 = (k + 1) % s
            self.faces.append((n + k, n + k2, n + s + k2, n + s + k)); self.smooth.append(True)                       # outside
            self.faces.append((n + 2 * s + k2, n + 2 * s + k, n + 3 * s + k, n + 3 * s + k2)); self.smooth.append(True)  # inside
            self.faces.append((n + 4 * s + k, n + 5 * s + k, n + 5 * s + k2, n + 4 * s + k2)); self.smooth.append(False)  # start cap
            self.faces.append((n + 6 * s + k, n + 6 * s + k2, n + 7 * s + k2, n + 7 * s + k)); self.smooth.append(False)  # end cap
        return self

    def plate(self, O, ea, eb, en, ar, br, t=PLATE, gap=JOINT, holes=(), r=0.013):
        """One cast concrete panel: a welded slab standing t proud of the wall behind it, with real tie holes.
        O is a point on the wall behind; ea and eb span the face and en points out of it. ar, br: (min, max) along ea, eb."""
        a0, a1 = ar[0] + gap / 2, ar[1] - gap / 2
        b0, b1 = br[0] + gap / 2, br[1] - gap / 2
        O, ea, eb, en = Vector(O), Vector(ea), Vector(eb), Vector(en)
        flip = ea.cross(eb).dot(en) < 0
        s = 0.05
        hs = [h for h in holes if a0 + s + 0.03 < h[0] < a1 - s - 0.03 and b0 + s + 0.03 < h[1] < b1 - s - 0.03]
        A = sorted(set([a0, a1] + [h[0] + k for h in hs for k in (-s, s)]))
        Bc = sorted(set([b0, b1] + [h[1] + k for h in hs for k in (-s, s)]))
        A = [v for i, v in enumerate(A) if i == 0 or v - A[i - 1] > 1e-5]
        Bc = [v for i, v in enumerate(Bc) if i == 0 or v - Bc[i - 1] > 1e-5]
        na, nb = len(A), len(Bc)
        V = self.verts
        P = lambda a, b, n: O + ea * a + eb * b + en * n
        base = len(V)
        for j in range(nb):
            for i in range(na):
                V.append(P(A[i], Bc[j], t))
        g = lambda i, j: base + j * na + i
        faces = []
        for j in range(nb - 1):
            for i in range(na - 1):
                ca, cb = (A[i] + A[i + 1]) / 2, (Bc[j] + Bc[j + 1]) / 2
                hole = abs(A[i + 1] - A[i] - 2 * s) < 1e-4 and abs(Bc[j + 1] - Bc[j] - 2 * s) < 1e-4 and any(abs(ca - h[0]) < 1e-4 and abs(cb - h[1]) < 1e-4 for h in hs)
                if not hole:
                    faces.append((g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)))
                    continue
                k0 = len(V)
                for n in (t, 0.0):
                    for q in range(12):
                        ang = math.radians(15 + 30 * q)
                        V.append(P(ca + r * math.cos(ang), cb + r * math.sin(ang), n))
                K = [g(i + 1, j + 1), g(i, j + 1), g(i, j), g(i + 1, j)]      # the cell's corners, at 45, 135, 225, 315 degrees
                for c in range(4):
                    Ka, Kb = K[c], K[(c + 1) % 4]
                    q = [k0 + (1 + 3 * c + m) % 12 for m in range(4)]
                    faces += [(Ka, Kb, q[2], q[1]), (Ka, q[1], q[0]), (Kb, q[3], q[2])]
                for q in range(12):
                    q2 = (q + 1) % 12
                    faces.append((k0 + q, k0 + q2, k0 + 12 + q2, k0 + 12 + q))
        low = {}

        def bot(i, j):
            if (i, j) not in low:
                low[(i, j)] = len(V); V.append(P(A[i], Bc[j], 0.0))
            return low[(i, j)]

        for i in range(na - 1):
            faces.append((bot(i, 0), bot(i + 1, 0), g(i + 1, 0), g(i, 0)))
            faces.append((bot(i + 1, nb - 1), bot(i, nb - 1), g(i, nb - 1), g(i + 1, nb - 1)))
        for j in range(nb - 1):
            faces.append((bot(na - 1, j), bot(na - 1, j + 1), g(na - 1, j + 1), g(na - 1, j)))
            faces.append((bot(0, j + 1), bot(0, j), g(0, j), g(0, j + 1)))
        self.faces += [tuple(reversed(f)) for f in faces] if flip else faces
        return self

    def panels(self, O, ea, eb, en, As, Bs, holes=True, skip=None, t=PLATE):
        """A wall face as a grid of cast panels. As, Bs: joint positions along ea and eb."""
        for i in range(len(As) - 1):
            for j in range(len(Bs) - 1):
                ar, br = (As[i], As[i + 1]), (Bs[j], Bs[j + 1])
                if skip and skip((ar[0] + ar[1]) / 2, (br[0] + br[1]) / 2):
                    continue
                self.plate(O, ea, eb, en, ar, br, t, holes=ties(ar, br) if holes else ())
        return self

    def obj(self, name, mat=None, smooth=False, bevel=0.0, coll=None, uv=True):
        if not self.faces:
            return None
        self._pad()
        o = mesh_obj(name, self.verts, self.faces, mat, False, uv=False, coll=coll)
        if uv:
            mesh_uv_box(o)
        if smooth or any(self.smooth):
            o.data.polygons.foreach_set('use_smooth', [True] * len(self.faces) if smooth else self.smooth)
        if bevel > 0:
            m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(40)
        return o


def ties(ar, br):
    """Where the formwork ties went through a cast panel: a regular grid of cone holes."""
    A, B = ar[1] - ar[0], br[1] - br[0]
    if A < 0.5 or B < 0.5:
        return []
    ca = [ar[0] + 0.17, ar[1] - 0.17] if A >= 0.7 else [(ar[0] + ar[1]) / 2]
    if A > 1.6: ca.insert(1, (ar[0] + ar[1]) / 2)
    cb = [br[0] + 0.22, br[1] - 0.22] if B >= 0.8 else [(br[0] + br[1]) / 2]
    if B > 1.7: cb.insert(1, (br[0] + br[1]) / 2)
    return [(a, b) for a in ca for b in cb]


def np_mesh(name, verts, quads=None, tris=None, mat=None, coll=None, smooth=False):
    """A mesh straight from arrays: verts (n, 3), quads (m, 4), tris (k, 3)."""
    me = bpy.data.meshes.new(name)
    verts = np.asarray(verts, dtype=np.float32)
    nq = 0 if quads is None else len(quads)
    nt = 0 if tris is None else len(tris)
    loops = np.concatenate([np.asarray(quads, dtype=np.int32).ravel() if nq else np.zeros(0, np.int32),
                            np.asarray(tris, dtype=np.int32).ravel() if nt else np.zeros(0, np.int32)])
    starts = np.concatenate([np.arange(nq, dtype=np.int32) * 4, nq * 4 + np.arange(nt, dtype=np.int32) * 3])
    me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.ravel())
    me.loops.add(len(loops)); me.polygons.add(nq + nt)
    me.polygons.foreach_set('loop_start', starts)
    me.loops.foreach_set('vertex_index', loops)
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.full(nq + nt, bool(smooth), dtype=bool))    # a mesh made this way is smooth unless told
    if mat is not None:
        me.materials.append(mat)
    return link(bpy.data.objects.new(name, me), coll)


class NB:
    """Axis-aligned boxes by the thousand, gathered as arrays and made into one mesh in one go."""
    _S = np.array([(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)], dtype=np.float32) * 0.5
    _F = np.array(_OUT, dtype=np.int32)
    _AX = np.repeat(np.array([2, 2, 1, 0, 1, 0], dtype=np.int32), 4)      # the axis each face looks along, per corner

    def __init__(self):
        self.c, self.s, self.r = [], [], []

    def box(self, lo, hi, tilt=(0.0, 0.0, 0.0)):
        self.c.append(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2))
        self.s.append((abs(hi[0] - lo[0]), abs(hi[1] - lo[1]), abs(hi[2] - lo[2])))
        self.r.append(tilt)
        return self

    def obj(self, name, mat=None, uv=False, bevel=0.0, coll=None):
        if not self.c:
            return None
        c = np.array(self.c, dtype=np.float32); s = np.array(self.s, dtype=np.float32); r = np.array(self.r, dtype=np.float32)
        local = NB._S[None, :, :] * s[:, None, :]
        if r.any():
            local = local + np.cross(r[:, None, :], local)          # a small tilt, first order
        v = (local + c[:, None, :]).reshape(-1, 3)
        n = len(c)
        quads = (NB._F[None, :, :] + (np.arange(n, dtype=np.int32) * 8)[:, None, None]).reshape(-1, 4)
        o = np_mesh(name, v, quads, mat=mat, coll=coll)
        if uv:                                                      # box-projected, in metres
            co = v[quads.ravel()]
            ax = np.tile(NB._AX, n)
            uvs = np.empty((len(co), 2), dtype=np.float32)
            uvs[:, 0] = np.where(ax == 0, co[:, 1], co[:, 0])
            uvs[:, 1] = np.where(ax == 2, co[:, 1], co[:, 2])
            layer = o.data.uv_layers.new(name='UVMap')
            layer.data.foreach_set('uv', uvs.ravel())
        if bevel > 0:
            m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'
        return o


class LQ:
    """Loose quads that carry their own colour (the light a room's walls give off). One mesh, one colour attribute."""

    def __init__(self):
        self.v, self.c = [], []

    def quad(self, pts, cols):
        self.v += pts
        self.c += cols if len(cols) == 4 else [cols[0]] * 4
        return self

    def obj(self, name, mat=None, coll=None):
        if not self.v:
            return None
        v = np.array(self.v, dtype=np.float32)
        o = np_mesh(name, v, np.arange(len(v), dtype=np.int32).reshape(-1, 4), mat=mat, coll=coll)
        rgba = np.ones((len(v), 4), dtype=np.float32); rgba[:, :3] = np.array(self.c, dtype=np.float32)
        attr = o.data.color_attributes.new('lit', 'FLOAT_COLOR', 'POINT')
        attr.data.foreach_set('color', rgba.ravel())
        return o


# ---------------------------------------------------------------- materials: the pack's sets, plus what a texture cannot give
def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def weather(m, island=0.0, ao=0.0, streaks=0.0, edges=0.0, drops=0.0, cracks=0.0, dirt=(0.03, 0.026, 0.022)):
    """Adds to a pack material: a tone of its own for every cast panel or paver (island), dirt where surfaces meet (ao),
    water that has run down the face (streaks), paler worn arrises (edges) and standing beads of rain (drops)."""
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = bsdf(m)
    col = b.inputs['Base Color'].links[0].from_socket
    rough = b.inputs['Roughness'].links[0].from_socket
    geo = N.new('ShaderNodeNewGeometry'); tc = N.new('ShaderNodeTexCoord')

    def mixc(fac, a, colour, blend='MIX'):
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = blend
        if isinstance(fac, float): x.inputs['Factor'].default_value = fac
        else: L.new(fac, x.inputs['Factor'])
        L.new(a, x.inputs['A'])
        if isinstance(colour, tuple): x.inputs['B'].default_value = (*colour, 1)
        else: L.new(colour, x.inputs['B'])
        return x.outputs['Result']

    def mixf(fac, a, value):
        x = N.new('ShaderNodeMix'); x.data_type = 'FLOAT'
        L.new(fac, x.inputs['Factor']); L.new(a, x.inputs['A']); x.inputs['B'].default_value = value
        return x.outputs['Result']

    def math_(op, a, bv=None, clamp=False):
        x = N.new('ShaderNodeMath'); x.operation = op; x.use_clamp = clamp
        for sock, v in ((x.inputs[0], a), (x.inputs[1], bv)):
            if v is None: continue
            if isinstance(v, (int, float)): sock.default_value = v
            else: L.new(v, sock)
        return x.outputs['Value']

    def ramp(src, lo, hi):
        x = N.new('ShaderNodeValToRGB'); x.color_ramp.elements[0].position = lo; x.color_ramp.elements[1].position = hi
        L.new(src, x.inputs['Fac'])
        return x.outputs['Color']

    if island:
        mr = N.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 1.0 - island; mr.inputs['To Max'].default_value = 1.0 + island * 0.4
        L.new(geo.outputs['Random Per Island'], mr.inputs['Value'])
        col = mixc(1.0, col, mr.outputs['Result'], 'MULTIPLY')
    if streaks:
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (6.5, 6.5, 0.4)
        L.new(tc.outputs['Object'], mp.inputs['Vector'])
        n1 = N.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 1.0; n1.inputs['Detail'].default_value = 5
        L.new(mp.outputs['Vector'], n1.inputs['Vector'])
        n2 = N.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 0.45; n2.inputs['Detail'].default_value = 2
        L.new(tc.outputs['Object'], n2.inputs['Vector'])
        mask = math_('MULTIPLY', math_('MULTIPLY', ramp(n1.outputs['Fac'], 0.5, 0.68), ramp(n2.outputs['Fac'], 0.38, 0.62)), streaks, clamp=True)
        col = mixc(mask, col, (0.5, 0.52, 0.56), 'MULTIPLY')
        rough = mixf(mask, rough, 0.1)
        mp2 = N.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (9.0, 9.0, 0.3); mp2.inputs['Location'].default_value = (3.7, 1.9, 0.0)
        L.new(tc.outputs['Object'], mp2.inputs['Vector'])
        n3 = N.new('ShaderNodeTexNoise'); n3.inputs['Scale'].default_value = 1.0; n3.inputs['Detail'].default_value = 4
        L.new(mp2.outputs['Vector'], n3.inputs['Vector'])
        pale = math_('MULTIPLY', math_('MULTIPLY', ramp(n3.outputs['Fac'], 0.56, 0.7), ramp(n2.outputs['Fac'], 0.62, 0.4)), streaks * 0.45, clamp=True)
        col = mixc(pale, col, (0.42, 0.42, 0.40))
    if ao:
        a = N.new('ShaderNodeAmbientOcclusion'); a.samples = 3; a.inputs['Distance'].default_value = 0.14
        fac = math_('MULTIPLY', math_('SUBTRACT', 1.0, a.outputs['AO']), ao * 1.6, clamp=True)
        col = mixc(fac, col, dirt)
        rough = mixf(fac, rough, 0.9)
    if edges:
        fac = math_('MULTIPLY', ramp(geo.outputs['Pointiness'], 0.53, 0.62), edges, clamp=True)
        col = mixc(fac, col, (0.5, 0.5, 0.48))
        rough = mixf(fac, rough, 0.8)
    if cracks:                                  # hairline shrinkage cracks: the edges of warped cells, kept only in patches
        wn = N.new('ShaderNodeTexNoise'); wn.inputs['Scale'].default_value = 1.7; wn.inputs['Detail'].default_value = 3
        L.new(tc.outputs['Object'], wn.inputs['Vector'])
        warp = N.new('ShaderNodeVectorMath'); warp.operation = 'SCALE'; warp.inputs['Scale'].default_value = 0.55
        L.new(wn.outputs['Color'], warp.inputs[0])
        add = N.new('ShaderNodeVectorMath'); add.operation = 'ADD'
        L.new(tc.outputs['Object'], add.inputs[0]); L.new(warp.outputs['Vector'], add.inputs[1])
        cv = N.new('ShaderNodeTexVoronoi'); cv.feature = 'DISTANCE_TO_EDGE'; cv.inputs['Scale'].default_value = 0.9
        L.new(add.outputs['Vector'], cv.inputs['Vector'])
        line = math_('SUBTRACT', 1.0, ramp(cv.outputs['Distance'], 0.0, 0.0035))
        gn = N.new('ShaderNodeTexNoise'); gn.inputs['Scale'].default_value = 0.8; gn.inputs['Detail'].default_value = 1
        L.new(tc.outputs['Object'], gn.inputs['Vector'])
        fac = math_('MULTIPLY', math_('MULTIPLY', line, ramp(gn.outputs['Fac'], 0.5, 0.6)), cracks, clamp=True)
        col = mixc(fac, col, (0.012, 0.011, 0.01))
        rough = mixf(fac, rough, 0.95)
    if drops:
        vor = N.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 150.0
        L.new(tc.outputs['Object'], vor.inputs['Vector'])
        sep = N.new('ShaderNodeSeparateColor'); L.new(vor.outputs['Color'], sep.inputs['Color'])
        rad = N.new('ShaderNodeMapRange'); rad.inputs['To Min'].default_value = 0.14; rad.inputs['To Max'].default_value = 0.42
        L.new(sep.outputs['Red'], rad.inputs['Value'])
        q = math_('DIVIDE', vor.outputs['Distance'], rad.outputs['Result'])
        dome = math_('SUBTRACT', 1.0, math_('MULTIPLY', q, q), clamp=True)
        bead = math_('MULTIPLY', dome, math_('GREATER_THAN', sep.outputs['Green'], 1.0 - drops))
        bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 1.0; bump.inputs['Distance'].default_value = 0.0012
        L.new(bead, bump.inputs['Height'])
        if b.inputs['Normal'].links:
            L.new(b.inputs['Normal'].links[0].from_socket, bump.inputs['Normal'])
        L.new(bump.outputs['Normal'], b.inputs['Normal'])
        rough = mixf(math_('MULTIPLY', bead, 6.0, clamp=True), rough, 0.02)
    L.new(col, b.inputs['Base Color'])
    L.new(rough, b.inputs['Roughness'])
    return m


def lamp(name, color, strength):
    """A frosted diffuser that glows: the strips, downlights and door light."""
    m = pbr(name, 'frosted', tint=(0.9, 0.9, 0.88))
    b = bsdf(m)
    b.inputs['Emission Color'].default_value = (*color, 1)
    b.inputs['Emission Strength'].default_value = strength
    return m


def attr_light(name, strength, checker=0.0, sampled=False):
    """Emission whose colour is painted on the mesh (attribute 'lit'): the walls, floors and lamps of the lit rooms."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N, L = nt.nodes, nt.links
    for n in list(N): N.remove(n)
    a = N.new('ShaderNodeAttribute'); a.attribute_type = 'GEOMETRY'; a.attribute_name = 'lit'
    src = a.outputs['Color']
    if checker:
        tc = N.new('ShaderNodeTexCoord')
        ck = N.new('ShaderNodeTexChecker'); ck.inputs['Scale'].default_value = 1 / 0.6
        ck.inputs['Color1'].default_value = (1, 1, 1, 1); ck.inputs['Color2'].default_value = (1 - checker,) * 3 + (1,)
        L.new(tc.outputs['Object'], ck.inputs['Vector'])
        mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
        L.new(src, mx.inputs['A']); L.new(ck.outputs['Color'], mx.inputs['B'])
        src = mx.outputs['Result']
    e = N.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = strength
    L.new(src, e.inputs['Color'])
    o = N.new('ShaderNodeOutputMaterial'); L.new(e.outputs['Emission'], o.inputs['Surface'])
    if not sampled:      # behind glass a shadow ray never reaches them: do not spend light samples on them
        try: m.cycles.emission_sampling = 'NONE'
        except Exception: pass
    return m


def facade_glass(name, tint=(0.78, 0.86, 0.90), streak=0.07):
    """Curtain-wall glass with rain running down it: clear, with faint vertical smears."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = bsdf(m)
    b.inputs['Base Color'].default_value = (*tint, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['IOR'].default_value = 1.52
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (5.0, 5.0, 0.22)
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.0; n.inputs['Detail'].default_value = 6
    L.new(tc.outputs['Object'], mp.inputs['Vector']); L.new(mp.outputs['Vector'], n.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.45; mr.inputs['From Max'].default_value = 0.8
    mr.inputs['To Min'].default_value = 0.0; mr.inputs['To Max'].default_value = streak
    L.new(n.outputs['Fac'], mr.inputs['Value']); L.new(mr.outputs['Result'], b.inputs['Roughness'])
    return m


def pebble_mat(name):
    """River pebbles: the pack's gravel as the stone's grain, each pebble its own grey, white or tan, all of them wet."""
    m = pbr(name, 'gravel', metres=0.05, rough_mul=0.75, coat=0.3, coat_rough=0.1)
    nt = m.node_tree; N, L = nt.nodes, nt.links
    b = bsdf(m)
    geo = N.new('ShaderNodeNewGeometry')
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'CONSTANT'
    stops = [(0.0, (0.10, 0.105, 0.115)), (0.15, (0.26, 0.255, 0.24)), (0.29, (0.045, 0.048, 0.055)), (0.43, (0.46, 0.45, 0.42)), (0.53, (0.15, 0.125, 0.095)),
             (0.66, (0.19, 0.195, 0.205)), (0.79, (0.07, 0.065, 0.06)), (0.91, (0.33, 0.27, 0.19))]
    e = r.color_ramp.elements
    e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1)
    e[1].position, e[1].color = stops[1][0], (*stops[1][1], 1)
    for pos, c in stops[2:]:
        k = e.new(pos); k.color = (*c, 1)
    L.new(geo.outputs['Random Per Island'], r.inputs['Fac'])
    tc = N.new('ShaderNodeTexCoord')
    n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 130.0; n.inputs['Detail'].default_value = 4
    L.new(tc.outputs['Object'], n.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0.6; mr.inputs['To Max'].default_value = 1.2
    L.new(n.outputs['Fac'], mr.inputs['Value'])
    grain = N.new('ShaderNodeMix'); grain.data_type = 'RGBA'; grain.blend_type = 'MULTIPLY'; grain.inputs['Factor'].default_value = 1.0
    L.new(r.outputs['Color'], grain.inputs['A']); L.new(mr.outputs['Result'], grain.inputs['B'])
    L.new(grain.outputs['Result'], b.inputs['Base Color'])      # the stone's own colour; the pack's set gives the grain through its normals
    return m


def materials(ctx):
    k = float(ctx.get('warm', 1.0))        # scales every warm fixture at once
    M = {}
    # concrete the rain reaches: darker, streaked, a wet film. Concrete under cover: paler and matt.
    M['conc_wet'] = weather(pbr('ends_concrete_wet', 'concrete', tint=(0.47, 0.49, 0.53), rough_mul=0.72, coat=0.3, coat_rough=0.14,
                                grime=dict(amount=0.5, scale=2.4)), island=0.14, ao=0.8, streaks=0.9, edges=0.3, cracks=0.7)
    M['conc_dry'] = weather(pbr('ends_concrete_dry', 'concrete', tint=(0.70, 0.69, 0.66), rough_mul=0.95,
                                grime=dict(amount=0.22, scale=1.8)), island=0.10, ao=0.9, edges=0.25, cracks=0.5)
    M['conc_far'] = weather(pbr('ends_concrete_far', 'concrete', tint=(0.44, 0.46, 0.50), rough_mul=0.75, coat=0.25, coat_rough=0.15,
                                grime=dict(amount=0.6, scale=1.1)), island=0.08, streaks=0.6)
    M['roof'] = pbr('ends_roof', 'concrete', tint=(0.34, 0.36, 0.40), rough_mul=0.6, coat=0.5, coat_rough=0.06, wet=dict(amount=0.6, scale=0.5))
    M['granite'] = weather(pbr('ends_granite', 'granite', tint=(0.82, 0.84, 0.88), rough_mul=0.5, coat=0.75, coat_rough=0.035,
                               wet=dict(amount=0.5, scale=1.6)), island=0.07, ao=0.7, drops=0.45)
    M['grout'] = solid('ends_grout', (0.02, 0.02, 0.021), rough=0.9)
    M['steel_wet'] = weather(pbr('ends_steel_wet', 'steel', tint=(0.46, 0.48, 0.51), rough_mul=0.95, coat=0.5, coat_rough=0.05), ao=0.5, drops=0.5)
    M['steel'] = weather(pbr('ends_steel', 'steel', rough_mul=1.0), ao=0.4)
    M['graphite'] = weather(pbr('ends_graphite', 'graphite', tint=(0.55, 0.56, 0.58), coat=0.25, coat_rough=0.12), ao=0.5, edges=0.2)
    M['graphite_far'] = pbr('ends_graphite_far', 'graphite', tint=(0.6, 0.61, 0.64), coat=0.3, coat_rough=0.1)
    M['spandrel'] = pbr('ends_spandrel', 'graphite', tint=(0.8, 0.82, 0.86), rough_mul=1.1, coat=0.45, coat_rough=0.08)
    M['rubber'] = pbr('ends_rubber', 'rubber', coat=0.3, coat_rough=0.1)
    M['plastic'] = pbr('ends_drain_body', 'black-plastic')
    M['brass'] = weather(pbr('ends_brass', 'brass', rough_mul=1.0), ao=0.5)
    M['marble'] = pbr('ends_marble', 'marble', rough_mul=0.8)
    M['stone'] = weather(pbr('ends_lobby_wall', 'concrete', tint=(0.95, 0.9, 0.82), rough_mul=0.9), island=0.05, ao=0.6)
    M['pebble'] = pebble_mat('ends_pebbles')
    M['gravel_bed'] = pbr('ends_gravel_bed', 'gravel', tint=(0.5, 0.5, 0.5), rough_mul=0.9)
    M['door_glass'] = facade_glass('ends_door_glass', tint=(0.93, 0.96, 0.96), streak=0.02)
    M['glass'] = facade_glass('ends_facade_glass')
    M['dark'] = solid('ends_dark', (0.012, 0.013, 0.016), rough=0.9)
    M['furn'] = solid('ends_furniture', (0.07, 0.065, 0.06), rough=0.65)
    M['leaf'] = solid('ends_leaf', (0.02, 0.06, 0.025), rough=0.45, coat=0.3)
    # the fixtures that glow
    M['strip'] = lamp('ends_jamb_strip', WARM, 6.0 * k)
    M['down'] = lamp('ends_downlight', WARM, 16.0 * k)
    M['doorlight'] = lamp('ends_door_light', WARM, 8.0 * k)
    M['corner'] = lamp('ends_corner_strip', WARM, 8.0 * k)
    M['sign'] = lamp('ends_sign', (1.0, 0.74, 0.46), 1.6 * k)
    M['lobby'] = lamp('ends_lobby_light', (1.0, 0.62, 0.32), 3.0 * k)
    M['room'] = attr_light('ends_room', 1.5 * float(ctx.get('rooms', 1.0)), checker=0.1)
    M['room_strip'] = attr_light('ends_room_lamp', 13.0 * float(ctx.get('rooms', 1.0)))
    M['screen'] = attr_light('ends_screen', 2.2)
    return M


# ---------------------------------------------------------------- one end, in landing coordinates
class End:
    """u runs from the portal face into the tower; y and z are the world's. The west end is the east end mirrored."""

    def __init__(self, name, sx):
        self.name, self.sx = name, sx

    def x(self, u):
        return self.sx * (SPAN1 + u)

    def p(self, u, y, z):
        return (self.x(u), y, z)

    def box(self, b, u, y, z):
        return b.span((self.x(u[0]), self.x(u[1])), y, z)

    def n(self, du):
        """A unit vector along u (du = 1 points into the tower, -1 back at the span)."""
        return (self.sx * du, 0.0, 0.0)


def landing(e, B, M, out, ctx):
    sx = e.sx
    cw = OPEN_W / 2
    wet, dry = B['conc_wet'], B['conc_dry']
    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    U = (sx, 0, 0)

    # ---- the concrete behind the cast panels (its faces are the bottoms of the joints)
    cw_, cd_ = B['core_wet'], B['core_dry']
    e.box(cw_, (PLATE, BLOCK_D), (-BH + PLATE, BH - PLATE), (BLOCK_BOT + PLATE, -0.10))                 # the slab under the floor
    e.box(cw_, (PLATE, BLOCK_D), (-BH + PLATE, BH - PLATE), (ROOM_H + PLATE, BLOCK_TOP - PLATE))        # the slab over the ceiling
    e.box(cw_, (PLATE, WALL_T - PLATE), (-cw - PLATE, cw + PLATE), (OPEN_H + PLATE, ROOM_H + 0.1))      # the lintel
    for sy in (1, -1):
        e.box(cw_, (PLATE, BLOCK_D), (sy * (HALF + PLATE), sy * (BH - PLATE)), (-0.2, BLOCK_TOP - PLATE))  # side wall
        e.box(cw_, (PLATE, WALL_T - PLATE), (sy * (cw + PLATE), sy * (HALF + 0.05)), (-0.2, ROOM_H + 0.1))  # portal pier
        e.box(cd_, (LAND + PLATE, BLOCK_D), (sy * DOOR_W / 2, sy * (HALF + 0.05)), (-0.2, ROOM_H + 0.1))    # end wall beside the door
    e.box(cd_, (LAND + PLATE, BLOCK_D), (-DOOR_W / 2, DOOR_W / 2), (DOOR_H, ROOM_H + 0.1))              # end wall over the door

    # ---- cast panels. Outside, where the rain reaches: the portal face, the block's sides, top and underside
    zs = [BLOCK_BOT, -0.75, 0.0, 0.9, 1.8, OPEN_H, BLOCK_TOP]
    wet.panels(e.p(PLATE, 0, 0), Y, Z, e.n(-1), [-BH, -cw, -0.5, 0.5, cw, BH], zs, skip=lambda a, b: abs(a) < cw and 0 < b < OPEN_H)
    for sy in (1, -1):
        wet.panels((sx * SPAN1, sy * (BH - PLATE), 0), U, Z, (0, sy, 0), [0, BLOCK_D / 2, BLOCK_D], zs)
    wet.panels((sx * SPAN1, 0, BLOCK_TOP - PLATE), U, Y, (0, 0, 1), [0, BLOCK_D / 2, BLOCK_D], [-BH, -BH / 3, BH / 3, BH], holes=False)
    wet.panels((sx * SPAN1, 0, BLOCK_BOT + PLATE), U, Y, (0, 0, -1), [0, BLOCK_D / 2, BLOCK_D], [-BH, -BH / 3, BH / 3, BH], holes=False)
    # ---- under cover: the landing's side walls, the inner faces of the piers and lintel, the ceiling, the end wall
    um = (WALL_T + LAND) / 2
    for sy in (1, -1):
        dry.panels((sx * SPAN1, sy * (HALF + PLATE), 0), U, Z, (0, -sy, 0), [WALL_T, um, LAND], [0.0, ROOM_H / 2, ROOM_H])
        dry.plate(e.p(WALL_T - PLATE, 0, 0), Y, Z, e.n(1), (min(sy * cw, sy * HALF), max(sy * cw, sy * HALF)), (0.0, OPEN_H))
        dry.plate(e.p(WALL_T - PLATE, 0, 0), Y, Z, e.n(1), (min(0, sy * HALF), max(0, sy * HALF)), (OPEN_H, ROOM_H))
    dry.panels((sx * SPAN1, 0, ROOM_H + PLATE), U, Y, (0, 0, -1), [WALL_T, um, LAND], [-HALF, 0.0, HALF], holes=False)
    O9 = e.p(LAND + PLATE, 0, 0)
    dw = DOOR_W / 2
    dry.panels(O9, Y, Z, e.n(-1), [dw, HALF], [0.0, DOOR_H / 2, DOOR_H])                                 # north of the door
    dry.panels(O9, Y, Z, e.n(-1), [-1.555, -dw], [0.0, DOOR_H / 2, DOOR_H])                              # south of the door
    dry.panels(O9, Y, Z, e.n(-1), [-HALF, -1.645], [0.0, DOOR_H / 2, DOOR_H], holes=False)               # beyond the corner strip
    dry.panels(O9, Y, Z, e.n(-1), [-HALF, -dw, 0.0, dw, HALF], [DOOR_H, ROOM_H], holes=False)            # over the door

    # ---- the "arch": the concrete portal itself. Cast reveals, a dark steel angle on the outer arris (view 04),
    #      and a warm strip let into each jamb in a graphite channel (the arch sheet's light, in the look reference's colour)
    g, st, rnd = B['graphite'], B['steel'], B['steel_round']
    for sy in (1, -1):
        Oj = (sx * SPAN1, sy * (cw + PLATE), 0)
        for ar in ((0.035, 0.178), (0.272, WALL_T)):
            for br in ((0.0, 1.325), (1.325, OPEN_H)):
                wet.plate(Oj, U, Z, (0, -sy, 0), ar, br, gap=0.004)
        e.box(g, (0.176, 0.274), (sy * (cw + 0.012), sy * (cw + PLATE)), (0.0, OPEN_H))                 # the channel
        e.box(g, (0.198, 0.252), (sy * (cw + 0.004), sy * (cw + 0.012)), (0.0, 0.153))
        e.box(g, (0.198, 0.252), (sy * (cw + 0.004), sy * (cw + 0.012)), (2.447, OPEN_H))
        e.box(B['strip'], (0.198, 0.252), (sy * (cw + 0.004), sy * (cw + 0.012)), (0.153, 2.447))
        out['lights'].append(dict(kind='strip', name=f'{e.name}_jamb_{"n" if sy > 0 else "s"}', pos=e.p(0.225, sy * (cw + 0.004), 1.3),
                                  size=(0.054, 2.294), normal=(0.0, -float(sy), 0.0), color=WARM, material='ends_jamb_strip'))
        for z0, z1 in ((0.0, 1.324), (1.326, OPEN_H)):                    # the angle, in two lengths, with cap screws
            e.box(g, (0.0, 0.035), (sy * (cw - 0.004), sy * (cw + PLATE)), (z0, z1))
            for z in (z0 + 0.07, z1 - 0.07):
                rnd.cyl(e.p(0.0175, sy * (cw - 0.004), z), e.p(0.0175, sy * (cw - 0.0075), z), 0.006, 10)
    wet.plate((sx * SPAN1, 0, OPEN_H + PLATE), U, Y, (0, 0, -1), (0.035, WALL_T), (-cw, 0.0), gap=0.004)
    wet.plate((sx * SPAN1, 0, OPEN_H + PLATE), U, Y, (0, 0, -1), (0.035, WALL_T), (0.0, cw), gap=0.004)
    for ya, yb in ((-cw - PLATE, -0.001), (0.001, cw + PLATE)):
        e.box(g, (0.0, 0.035), (ya, yb), (OPEN_H - 0.004, OPEN_H + PLATE))
        for y in (ya + 0.09, yb - 0.09):
            rnd.cyl(e.p(0.0175, y, OPEN_H - 0.004), e.p(0.0175, y, OPEN_H - 0.0075), 0.006, 10)

    # ---- the threshold, from the glass inwards: gasket, ramped steel plate, slot drain, gravel margin
    sw, swr = B['steel_wet'], B['steel_wet_round']
    yw = cw - 0.001                                                        # everything here runs between the reveals
    e.box(B['rubber'], (0.0, 0.018), (-yw, yw), (-0.03, -0.0015))
    slope = lambda u: -0.010 * (u - 0.018) / 0.172                         # 10 mm down from the glass to the drain, as on the sheet
    zt = lambda x: slope(abs(x) - SPAN1)
    for ya, yb in ((-yw, -0.0008), (0.0008, yw)):
        sw.hexa((e.x(0.0185), e.x(0.19)), (ya, yb), lambda x: zt(x) - 0.008, zt)
    e.box(B['plastic'], (0.0185, 0.19), (-yw, yw), (-0.09, -0.019))        # the packer under the plate
    for i in range(10):                                                    # bolt caps along the plate
        y = -1.3 + i * 2.6 / 9
        z = slope(0.104)
        swr.cyl(e.p(0.104, y, z - 0.002), e.p(0.104, y, z + 0.0022), 0.014, 18)
        swr.cyl(e.p(0.104, y, z + 0.0022), e.p(0.104, y, z + 0.0032), 0.014, 18, r1=0.0115, caps=(False, True))
    # the slot drain: a black channel with a stainless grate of cross bars
    pl = B['plastic']
    e.box(pl, (0.192, 0.196), (-yw, yw), (-0.085, -0.0015)); e.box(pl, (0.294, 0.298), (-yw, yw), (-0.085, -0.0015))
    e.box(pl, (0.192, 0.298), (-yw, yw), (-0.089, -0.085))
    sec = 2 * yw / 3
    for k in range(3):
        ya, yb = -yw + k * sec + 0.001, -yw + (k + 1) * sec - 0.001
        e.box(sw, (0.197, 0.207), (ya, yb), (-0.009, -0.002)); e.box(sw, (0.283, 0.293), (ya, yb), (-0.009, -0.002))
        nbar = int((yb - ya) / 0.02)
        for j in range(nbar + 1):
            y = ya + j * (yb - ya - 0.012) / nbar
            e.box(B['grate'], (0.207, 0.283), (y, y + 0.012), (-0.008, -0.002))
    # the gravel margin: stainless edge trims, a bed, and the pebbles themselves (built later, all at once)
    e.box(sw, (0.299, 0.302), (-yw, yw), (-0.045, -0.001)); e.box(sw, (WALL_T - 0.001, WALL_T + 0.002), (-yw, yw), (-0.045, -0.001))
    e.box(B['gravel_bed'], (0.302, WALL_T - 0.001), (-yw, yw), (-0.06, -0.03))
    out['_gravel'].append((e, 0.306, WALL_T - 0.005, -yw + 0.004, yw - 0.004, -0.03))

    # ---- the paving: honed granite slabs, a grooved strip at the threshold, grout, a capped kerb along each wall
    pv = B['granite']
    u0 = WALL_T + 0.002
    e.box(B['grout'], (u0, LAND), (-HALF, HALF), (-0.10, -0.006))
    rows = [(u0 + 0.30, (u0 + 0.30 + LAND) / 2), ((u0 + 0.30 + LAND) / 2, LAND)]
    for c in range(4):
        ya, yb = -HALF + c * 0.875 + 0.002, -HALF + (c + 1) * 0.875 - 0.002
        for ua, ub in rows:
            e.box(pv, (ua + 0.002, ub - 0.002), (ya, yb), (-0.03, 0.0))
        e.box(B['tactile'], (u0 + 0.002, u0 + 0.298), (ya, yb), (-0.03, -0.004))
        for r in range(10):
            ua = u0 + 0.006 + r * 0.0292
            e.box(B['tactile'], (ua, ua + 0.021), (ya, yb), (-0.006, 0.0))
    out['floor_areas'].append(dict(name=e.name, centre=e.p((u0 + LAND) / 2, 0.0, FLOOR), size=(LAND - u0, 2 * HALF)))
    for sy in (1, -1):
        ya, yb = sy * (HALF - 0.10), sy * HALF
        e.box(B['kerb'], (WALL_T + 0.03, LAND - 0.03), (ya, yb), (0.0, 0.14))
        mid = (WALL_T + LAND) / 2
        for ua, ub in ((WALL_T + 0.03, mid - 0.001), (mid + 0.001, LAND - 0.03)):
            e.box(st, (ua, ub), (sy * (HALF - 0.108), yb), (0.14, 0.152))
        for ua, ub in ((WALL_T + 0.022, WALL_T + 0.03), (LAND - 0.03, LAND - 0.022)):
            e.box(st, (ua, ub), (sy * (HALF - 0.114), yb), (0.0, 0.158))
            uo = ua if ua < 1 else ub
            for z in (0.045, 0.115):
                rnd.cyl(e.p(uo, sy * (HALF - 0.055), z), e.p(uo + (-0.003 if ua < 1 else 0.003), sy * (HALF - 0.055), z), 0.006, 10)

    # ---- lights in the soffit: two round downlights near the portal (view 04)
    for sy in (1, -1):
        c = e.p(0.94, sy * 0.875, ROOM_H)
        rnd.ring(c, (c[0], c[1], c[2] - 0.006), 0.085, 0.064, 28)
        B['down'].cyl((c[0], c[1], c[2] + 0.001), (c[0], c[1], c[2] - 0.0035), 0.064, 28)
        out['lights'].append(dict(kind='down', name=f'{e.name}_down_{"n" if sy > 0 else "s"}', pos=(c[0], c[1], c[2] - 0.004),
                                  size=(0.128, 0.128), normal=(0.0, 0.0, -1.0), color=WARM, material='ends_downlight'))

    # ---- a call plate on the north wall of the landing (view 04) and a lit sign on the south pier (look reference)
    yN = HALF
    e.box(st, (0.93, 1.07), (yN - 0.009, yN), (1.22, 1.44))
    e.box(B['dark'], (0.972, 1.028), (yN - 0.0105, yN - 0.009), (1.385, 1.415))           # camera window
    e.box(B['sign'], (0.965, 1.035), (yN - 0.0105, yN - 0.009), (1.345, 1.353))           # the lit bar
    for i in range(5):
        e.box(B['dark'], (0.965, 1.035), (yN - 0.0102, yN - 0.009), (1.262 + i * 0.012, 1.267 + i * 0.012))   # speaker slots
    rnd.cyl(e.p(1.0, yN - 0.009, 1.243), e.p(1.0, yN - 0.013, 1.243), 0.011, 16)           # the button
    ys = -(HALF - 0.15)
    e.box(g, (-0.008, 0.0), (ys - 0.11, ys + 0.11), (1.38, 1.52))
    e.box(B['sign'], (-0.0095, -0.008), (ys - 0.085, ys + 0.085), (1.425, 1.475))
    for dy in (-0.098, 0.098):
        for z in (1.392, 1.508):
            rnd.cyl(e.p(-0.008, ys + dy, z), e.p(-0.0095, ys + dy, z), 0.004, 8)

    # ---- the tower door (the sheet): a graphite frame, two glazed leaves, long steel pulls, a brass sill
    uf = LAND + 0.13                                                       # the frame stands at the back of the recess
    for sy in (1, -1):
        e.box(g, (uf, uf + 0.10), (sy * (dw - 0.07), sy * dw), (0.0, DOOR_H))                          # frame jamb
        ya, yb = sy * 0.003, sy * (dw - 0.074)                                                         # one leaf
        la, lb = uf + 0.025, uf + 0.075
        e.box(g, (la, lb), (ya, sy * 0.073), (0.012, DOOR_H - 0.075))                                  # meeting stile
        e.box(g, (la, lb), (sy * (dw - 0.144), yb), (0.012, DOOR_H - 0.075))                           # hinge stile
        e.box(g, (la, lb), (sy * 0.073, sy * (dw - 0.144)), (DOOR_H - 0.145, DOOR_H - 0.075))          # top rail
        e.box(g, (la, lb), (sy * 0.073, sy * (dw - 0.144)), (0.012, 0.13))                             # bottom rail
        e.box(B['door_glass'], (uf + 0.043, uf + 0.057), (sy * 0.062, sy * (dw - 0.133)), (0.12, DOOR_H - 0.135))
        for (p, q, r_, s_) in ((sy * 0.073, sy * 0.079, 0.13, DOOR_H - 0.145), (sy * (dw - 0.150), sy * (dw - 0.144), 0.13, DOOR_H - 0.145)):
            e.box(B['rubber'], (uf + 0.036, uf + 0.064), (p, q), (r_, s_))                             # glazing gaskets
        e.box(B['rubber'], (uf + 0.036, uf + 0.064), (sy * 0.079, sy * (dw - 0.150)), (0.13, 0.136))
        e.box(B['rubber'], (uf + 0.036, uf + 0.064), (sy * 0.079, sy * (dw - 0.150)), (DOOR_H - 0.151, DOOR_H - 0.145))
        yp = sy * 0.045                                                    # the pull, on the meeting stile
        rnd.cyl(e.p(la - 0.062, yp, 0.52), e.p(la - 0.062, yp, 1.92), 0.016, 18)
        for z in (0.74, 1.70):
            rnd.cyl(e.p(la, yp, z), e.p(la - 0.062, yp, z), 0.009, 12, caps=(False, False))
            rnd.cyl(e.p(la, yp, z), e.p(la - 0.004, yp, z), 0.022, 18)
    e.box(g, (uf, uf + 0.10), (-dw + 0.07, dw - 0.07), (DOOR_H - 0.07, DOOR_H))                         # frame head
    e.box(B['brass'], (LAND, BLOCK_D), (-dw, dw), (-0.10, 0.006))                                       # the sill, filling the recess floor
    out['doors'][e.name] = dict(centre=e.p(uf + 0.025, 0.0, (DOOR_H - 0.07) / 2), size=(DOOR_W - 0.14, DOOR_H - 0.07),
                                faces=e.n(-1), recess=dict(width=DOOR_W, height=DOOR_H, depth=uf - LAND))
    # a warm line of light over the door, in the head of the recess
    e.box(g, (LAND + 0.03, LAND + 0.095), (-0.95, 0.95), (DOOR_H - 0.012, DOOR_H))
    e.box(B['doorlight'], (LAND + 0.04, LAND + 0.085), (-0.93, 0.93), (DOOR_H - 0.016, DOOR_H - 0.011))
    out['lights'].append(dict(kind='door', name=f'{e.name}_door_line', pos=e.p(LAND + 0.0625, 0.0, DOOR_H - 0.016), size=(1.86, 0.045),
                              normal=(0.0, 0.0, -1.0), color=WARM, material='ends_door_light'))
    # the bright upright strip at the south corner of the door wall (look reference, view 10)
    e.box(g, (LAND + 0.010, LAND + PLATE), (-1.645, -1.555), (0.0, DOOR_H))
    e.box(g, (LAND + 0.002, LAND + 0.010), (-1.645, -1.555), (0.0, 0.2)); e.box(g, (LAND + 0.002, LAND + 0.010), (-1.645, -1.555), (1.95, DOOR_H))
    e.box(B['corner'], (LAND + 0.004, LAND + 0.010), (-1.627, -1.573), (0.203, 1.947))
    out['lights'].append(dict(kind='strip', name=f'{e.name}_door_corner', pos=e.p(LAND + 0.004, -1.6, 1.075), size=(0.054, 1.744),
                              normal=e.n(-1), color=WARM, material='ends_corner_strip'))

    # ---- the lift lobby seen through the door: marble floor, stone walls, a washed back wall, two lift doors, a plant
    L0, L1, LW, LH = BLOCK_D, BLOCK_D + 5.4, 2.6, 3.0
    e.box(B['marble'], (L0, L1), (-LW, LW), (-0.06, 0.0))
    e.box(B['dark'], (L0, L1 + 0.2), (-LW - 0.14, LW + 0.14), (LH, LH + 0.15))                          # ceiling
    for sy in (1, -1):
        e.box(B['stone'], (L0, L1), (sy * LW, sy * (LW + 0.14)), (0.0, LH))
        ya = sy * 1.35
        e.box(st, (L1 - 0.03, L1), (ya - 0.5, ya - 0.002), (0.0, 2.15)); e.box(st, (L1 - 0.03, L1), (ya + 0.002, ya + 0.5), (0.0, 2.15))
        e.box(g, (L1 - 0.05, L1), (ya - 0.58, ya - 0.5), (0.0, 2.23)); e.box(g, (L1 - 0.05, L1), (ya + 0.5, ya + 0.58), (0.0, 2.23))
        e.box(g, (L1 - 0.05, L1), (ya - 0.58, ya + 0.58), (2.15, 2.23))
    for c in range(4):                                                     # the back wall, in stone panels
        ya, yb = -LW + c * LW / 2, -LW + (c + 1) * LW / 2
        for za, zb in ((0.0, 1.5), (1.5, LH)):
            e.box(B['stone'], (L1, L1 + 0.2), (ya + 0.004, yb - 0.004), (za + 0.004, zb - 0.004))
    e.box(st, (L1 - 0.012, L1), (-0.07, 0.07), (1.0, 1.25))                                             # call buttons
    e.box(B['lobby'], (L1 - 0.06, L1 - 0.02), (-0.06, 0.06), (1.55, 2.05))                              # a sconce between the lifts
    e.box(g, (L1 - 0.02, L1), (-0.09, 0.09), (1.5, 2.1))
    e.box(g, (L1 - 0.32, L1 - 0.24), (-LW, LW), (LH - 0.12, LH))                                        # pelmet hiding the wash light
    e.box(B['lobby'], (L1 - 0.2, L1 - 0.1), (-LW + 0.2, LW - 0.2), (LH - 0.03, LH - 0.012))
    e.box(B['lobby'], (L0 + 1.9, L0 + 1.96), (-1.3, 1.3), (LH - 0.008, LH))                             # a line in the ceiling
    out['lights'].append(dict(kind='room', name=f'{e.name}_lobby', pos=e.p(uf + 0.05, 0.0, 1.2), size=(DOOR_W - 0.3, DOOR_H - 0.3),
                              normal=e.n(-1), color=(1.0, 0.66, 0.36), material='ends_lobby_light'))
    pc = e.p(L0 + 0.75, 1.95, 0.0)                                         # the planter beside the door, as on the door sheet
    g.span((pc[0] - 0.22, pc[0] + 0.22), (pc[1] - 0.22, pc[1] + 0.22), (0.0, 0.62))
    rr = random.Random(5 + (1 if sx > 0 else 0))
    for i in range(16):
        az = rr.uniform(0, 2 * PI); lean = rr.uniform(0.08, 0.5); ln = rr.uniform(0.55, 1.0); wd = rr.uniform(0.05, 0.085)
        d = Vector((math.cos(az), math.sin(az), 0)); side = Vector((-d.y, d.x, 0))
        base = Vector((pc[0], pc[1], 0.62)) + d * rr.uniform(0, 0.12)
        pts = [base]
        for s in range(1, 4):
            t = s / 3
            pts.append(base + d * (ln * lean * t * t * 1.4) + Vector((0, 0, ln * t * (1 - 0.25 * lean * t))))
        for s in range(3):
            w0, w1 = wd * (1 - s / 3.2), wd * (1 - (s + 1) / 3.2)
            B['leaf'].quad(pts[s] - side * w0 / 2, pts[s] + side * w0 / 2, pts[s + 1] + side * w1 / 2, pts[s + 1] - side * w1 / 2)

    # ---- where people stand in front of the door, as in the look reference: three abreast, facing the span
    out['stand'][e.name] = dict(points=[e.p(1.55, y, FLOOR) for y in (0.78, 0.0, -0.78)], facing=e.n(-1))


def pebbles(jobs, mat, coll, fast, seed):
    """Every pebble of both gravel margins as one mesh: flattened river stones, each a little different."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1 if fast else 2, radius=1.0)
    bm.verts.ensure_lookup_table()
    base = np.array([v.co[:] for v in bm.verts], dtype=np.float32)
    tris = np.array([[v.index for v in f.verts] for f in bm.faces], dtype=np.int32)
    bm.free()
    rng = np.random.default_rng(seed + 11)
    V, T, off = [], [], 0
    for e, u0, u1, y0, y1, zbed in jobs:
        step = 0.027
        us = np.arange(u0 + 0.012, u1 - 0.008, step); ys = np.arange(y0 + 0.012, y1 - 0.008, step)
        uu, yy = np.meshgrid(us, ys)
        uu = uu.ravel(); yy = yy.ravel()
        n1 = len(uu)
        n2 = n1 // 4                                                        # a sparse second course on top
        uu = np.concatenate([uu, rng.uniform(u0 + 0.02, u1 - 0.02, n2)]); yy = np.concatenate([yy, rng.uniform(y0 + 0.02, y1 - 0.02, n2)])
        n = len(uu)
        uu = uu + rng.uniform(-0.008, 0.008, n); yy = yy + rng.uniform(-0.008, 0.008, n)
        a = rng.uniform(0.011, 0.019, n); b = a * rng.uniform(0.62, 0.95, n); c = a * rng.uniform(0.42, 0.68, n)
        zc = zbed + c * 0.9 + rng.uniform(0, 0.004, n)
        zc[n1:] += 0.011
        zc = np.minimum(zc, 0.004 - c)
        az = rng.uniform(0, 2 * PI, n); ca, sa = np.cos(az), np.sin(az)
        lump = 1.0 + rng.uniform(-0.1, 0.1, (n, len(base)))                 # no two stones the same shape
        px = base[None, :, 0] * a[:, None] * lump; py = base[None, :, 1] * b[:, None] * lump; pz = base[None, :, 2] * c[:, None] * lump
        tilt = rng.uniform(-0.3, 0.3, n)
        pz = pz + px * tilt[:, None]
        lx = px * ca[:, None] - py * sa[:, None]; ly = px * sa[:, None] + py * ca[:, None]
        wx = e.sx * (SPAN1 + uu[:, None] + lx)
        v = np.stack([wx, yy[:, None] + ly, zc[:, None] + pz], axis=-1).reshape(-1, 3)
        t = (tris[None, :, :] + (np.arange(n, dtype=np.int32) * len(base))[:, None, None]).reshape(-1, 3)
        if e.sx < 0:
            t = t[:, ::-1]                                                  # mirrored: keep the normals outward
        V.append(v); T.append(t + off); off += len(v)
    V = np.concatenate(V); T = np.concatenate(T)
    o = np_mesh('ends_pebbles', V, tris=T, mat=mat, coll=coll, smooth=True)
    o.data.uv_layers.new(name='UVMap').data.foreach_set('uv', V[T.ravel()][:, :2].ravel())     # a plain top projection is enough at this size
    return o


def mesh_uv_box(o):
    """Box-projected UVs in metres for any mesh, done with arrays."""
    me = o.data
    nl = len(me.loops)
    vi = np.empty(nl, dtype=np.int32); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[vi]
    nrm = np.empty(len(me.polygons) * 3, dtype=np.float32); me.polygons.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3)
    tot = np.empty(len(me.polygons), dtype=np.int32); me.polygons.foreach_get('loop_total', tot)
    ax = np.repeat(np.argmax(np.abs(nrm), axis=1), tot)
    uv = np.empty((nl, 2), dtype=np.float32)
    uv[:, 0] = np.where(ax == 0, co[:, 1], co[:, 0]); uv[:, 1] = np.where(ax == 2, co[:, 1], co[:, 2])
    (me.uv_layers.active or me.uv_layers.new(name='UVMap')).data.foreach_set('uv', uv.ravel())


# ---------------------------------------------------------------- the towers: curtain wall with rooms behind
TINTS = [(1.0, 0.60, 0.30)] * 5 + [(1.0, 0.70, 0.42)] * 4 + [(1.0, 0.82, 0.62)] * 3 + [(0.80, 0.90, 1.0)]


def facade(G, out, O, eh, en, width, floors, rng, skip=None, fast=False, lit=1.0, quiet=None):
    """A curtain wall on a vertical plane, with rooms behind it, some lit.
    O: a point on the glass plane where the first bay starts, at z = 0. eh: the horizontal direction h runs in. en: the outward normal.
    floors: finished floor levels, FTF apart. skip(h0, h1, zf) is true for bays that are not built (the landing block stands there)."""
    W = lambda h, d, z: (O[0] + eh[0] * h - en[0] * d, O[1] + eh[1] * h - en[1] * d, z)

    def bx(b, h, d, z, tilt=(0.0, 0.0, 0.0)):
        b.box(W(h[0], d[0], z[0]), W(h[1], d[1], z[1]), tilt)

    nbay = int(width / MOD + 1e-6)
    if nbay <= 0 or not floors:
        return
    floors = sorted(floors)
    nf = len(floors)
    blocked = [[bool(skip and skip(i * MOD, (i + 1) * MOD, zf)) for i in range(nbay)] for zf in floors]
    for i in range(nbay + 1):                                               # mullions: every second one is a main post
        h = i * MOD
        main = i % 2 == 0
        w = 0.085 if main else 0.055
        run = None
        for f, zf in enumerate(floors):
            need = not ((blocked[f][i - 1] if i > 0 else True) and (blocked[f][i] if i < nbay else True))
            if need and run is None:
                run = zf
            if run is not None and (not need or f == nf - 1):
                bx(G['mull'], (h - w / 2, h + w / 2), (-0.05 if main else -0.032, 0.15), (run, zf + FTF if need else zf))
                run = None
    for f, zf in enumerate(floors):                                         # transoms at the sill and the head of the vision glass
        i = 0
        while i < nbay:
            if blocked[f][i]:
                i += 1; continue
            j = i
            while j < nbay and not blocked[f][j]: j += 1
            for z in (zf + 0.02, zf + VIS) + ((zf + FTF + 0.02,) if f == nf - 1 else ()):
                bx(G['mull'], (i * MOD - 0.03, j * MOD + 0.03), (-0.034, 0.12), (z - 0.03, z + 0.03))
            i = j
    near = Vector((0.0, 0.0, 1.5))
    far_detail = 30.0 if fast else 58.0
    for f, zf in enumerate(floors):
        share = rng.choice((0.06, 0.15, 0.3, 0.45, 0.62)) * lit             # each floor has its own share of lit rooms
        i = 0
        while i < nbay:
            if blocked[f][i]:
                i += 1; continue
            want = rng.choice((2, 2, 3, 3, 4, 5))
            nb = 1
            while nb < want and i + nb < nbay and not blocked[f][i + nb]: nb += 1
            h0, h1 = i * MOD, (i + nb) * MOD
            for k in range(nb):
                ha, hb = (i + k) * MOD + 0.02, (i + k + 1) * MOD - 0.02
                t = rng.uniform(-0.0022, 0.0022), rng.uniform(-0.0016, 0.0016)   # no two panes lie quite in one plane
                bx(G['pane'], (ha, hb), (0.0, 0.028), (zf + 0.04, zf + VIS - 0.02), (eh[0] * t[1], eh[1] * t[1], t[0]))
                bx(G['span'], (ha, hb), (0.0, 0.022), (zf + VIS + 0.02, zf + FTF))
            bx(G['dark'], (h1 - 0.06, h1 + 0.06), (0.16, ROOM_D), (zf, zf + VIS))                        # the partition to the next room
            if i % 4 == 0:
                bx(G['furn'], (h0 + 0.2, h0 + 0.7), (0.9, 1.4), (zf, zf + VIS))                          # a structural column
            i += nb
            mid = Vector(W((h0 + h1) / 2, 0.0, zf + 1.5))
            dist = (mid - near).length
            is_lit = rng.random() < share and not (quiet and quiet(h0, h1, zf))
            room(G, out, W, bx, rng, h0 + 0.07, h1 - 0.07, zf, is_lit, dist < far_detail, en, dist)


def room(G, out, W, bx, rng, h0, h1, zf, lit, detail, en, dist):
    """What stands in one room behind the glass. Lit rooms give their light from the surfaces themselves."""
    D = ROOM_D - rng.uniform(0.0, 1.4)
    z0, zc = zf + 0.012, zf + 2.94
    furn = lambda h, d, z: bx(G['furn'], h, d, (zf + z[0], zf + z[1]))
    wide = h1 - h0
    kind = rng.choice(('desks', 'desks', 'desks', 'meeting', 'lounge'))
    T = rng.choice(TINTS)
    Bv = rng.uniform(0.55, 1.25)
    if lit:
        c = lambda k, t=T: (t[0] * Bv * k, t[1] * Bv * k, t[2] * Bv * k)
        carpet = (T[0] * 0.5, T[1] * 0.58, T[2] * 0.75)
        Q = G['lit'].quad
        wl, wh = rng.uniform(.16, .26), rng.uniform(.5, .75)
        Q([W(h0, D, z0), W(h1, D, z0), W(h1, D, zc), W(h0, D, zc)], [c(wl), c(wl), c(wh), c(wh)])                                     # back wall
        Q([W(h0, .16, z0), W(h1, .16, z0), W(h1, D, z0), W(h0, D, z0)], [c(.09, carpet), c(.09, carpet), c(.17, carpet), c(.17, carpet)])   # carpet
        Q([W(h0, .16, zc), W(h1, .16, zc), W(h1, D, zc), W(h0, D, zc)], [c(.3), c(.3), c(.42), c(.42)])                               # ceiling
        for hh in (h0, h1):
            Q([W(hh, .16, z0), W(hh, D, z0), W(hh, D, zc), W(hh, .16, zc)], [c(wl * .8), c(wl), c(wh * .85), c(wh * .7)])             # side walls
        S = G['strip'].quad
        zl = zc - 0.006
        lay = rng.choice('AABC')
        if lay == 'A':                                                      # rows of linear lamps along the facade
            for d in (1.25, 3.0, 4.75):
                if d > D - 0.4: break
                h = h0 + 0.35
                while h + 1.2 < h1 - 0.2:
                    S([W(h, d, zl), W(h + 1.2, d, zl), W(h + 1.2, d + 0.11, zl), W(h, d + 0.11, zl)], [T])
                    h += 1.5
        elif lay == 'B':                                                    # continuous lines running back from the glass
            h = h0 + MOD / 2
            while h < h1 - 0.3:
                S([W(h, 0.7, zl), W(h + 0.07, 0.7, zl), W(h + 0.07, D - 0.5, zl), W(h, D - 0.5, zl)], [T])
                h += MOD
        else:                                                               # square panels in a grid
            h = h0 + 0.6
            while h + 0.6 < h1 - 0.3:
                d = 1.0
                while d + 0.6 < D - 0.4:
                    S([W(h, d, zl), W(h + 0.6, d, zl), W(h + 0.6, d + 0.6, zl), W(h, d + 0.6, zl)], [T])
                    d += 1.8
                h += 1.8
        if dist < 42.0:
            out['lights'].append(dict(kind='room', pos=W((h0 + h1) / 2, 0.0, zf + VIS / 2), size=(round(wide, 3), VIS), normal=tuple(en),
                                      color=tuple(round(v * min(Bv, 1.0), 3) for v in T), distance=round(dist, 1), material='ends_room'))
    glow = (not lit) and rng.random() < 0.14                                # someone left a screen on
    if not detail or not (lit or glow):
        return
    screen = lambda pts, k: G['screen'].quad(pts, [(0.55 * k, 0.75 * k, 1.0 * k)])

    def desk(hc, d0, away):
        """A desk 1.2 m wide. away: the sitter has their back to the glass, so the screen shows from outside."""
        furn((hc - .6, hc + .6), (d0, d0 + .7), (.71, .74)); furn((hc - .6, hc - .57), (d0, d0 + .7), (0, .71)); furn((hc + .57, hc + .6), (d0, d0 + .7), (0, .71))
        md = d0 + (.52 if away else .16)
        furn((hc - .27, hc + .27), (md, md + .025), (.86, 1.2)); furn((hc - .04, hc + .04), (md, md + .03), (.74, .88))
        if away and rng.random() < 0.7:
            k = rng.uniform(0.5, 1.2)
            screen([W(hc - .25, md - .004, zf + .88), W(hc + .25, md - .004, zf + .88), W(hc + .25, md - .004, zf + 1.18), W(hc - .25, md - .004, zf + 1.18)], k)
        cd = d0 - .62 if away else d0 + .86                                 # the chair
        furn((hc - .24, hc + .24), (cd, cd + .48), (.40, .47)); furn((hc - .03, hc + .03), (cd + .2, cd + .28), (.04, .40))
        bd = cd if away else cd + .43
        furn((hc - .23, hc + .23), (bd, bd + .05), (.47, .98))

    def person(hc, dc):
        furn((hc - .17, hc - .03), (dc - .09, dc + .09), (0, .86)); furn((hc + .03, hc + .17), (dc - .09, dc + .09), (0, .86))
        furn((hc - .21, hc + .21), (dc - .12, dc + .12), (.86, 1.47)); furn((hc - .28, hc - .21), (dc - .07, dc + .07), (.88, 1.44))
        furn((hc + .21, hc + .28), (dc - .07, dc + .07), (.88, 1.44)); furn((hc - .09, hc + .09), (dc - .1, dc + .1), (1.5, 1.74))

    if glow:
        hc = rng.uniform(h0 + 0.8, max(h0 + 0.81, h1 - 0.8))
        desk(hc, rng.uniform(1.4, 2.6), True)
        return
    if kind == 'desks':
        away = rng.random() < 0.5
        for d0 in (1.3 if away else 0.75, 3.3):
            if d0 + 1.5 > D: break
            h = h0 + 0.85
            while h + 0.65 < h1:
                if rng.random() < 0.85: desk(h, d0, away)
                h += 1.45
        for _ in range(rng.randint(0, 2)):                                   # cabinets on the back wall
            w = rng.uniform(0.8, 1.6); h = rng.uniform(h0 + 0.1, max(h0 + 0.11, h1 - w - 0.1))
            furn((h, h + w), (D - 0.46, D - 0.02), (0, rng.choice((1.1, 1.3, 2.0))))
    elif kind == 'meeting':
        Lt = min(3.4, wide - 1.6); hc = (h0 + h1) / 2
        if Lt > 1.2:
            furn((hc - Lt / 2, hc + Lt / 2), (2.1, 3.3), (.70, .74)); furn((hc - Lt / 2 + .3, hc + Lt / 2 - .3), (2.55, 2.85), (0, .70))
            h = hc - Lt / 2 + 0.35
            while h < hc + Lt / 2 - 0.2:
                for cd, bd in ((1.5, 1.5), (3.45, 3.88)):
                    furn((h - .22, h + .22), (cd, cd + .48), (.40, .47)); furn((h - .21, h + .21), (bd, bd + .05), (.47, .95))
                h += 0.68
        if rng.random() < 0.6:
            k = rng.uniform(0.6, 1.4)
            screen([W(hc - .8, D - .04, zf + .95), W(hc + .8, D - .04, zf + .95), W(hc + .8, D - .04, zf + 1.85), W(hc - .8, D - .04, zf + 1.85)], k)
    else:
        hc = rng.uniform(h0 + 1.2, max(h0 + 1.21, h1 - 1.2))
        furn((hc - .9, hc + .9), (3.2, 4.0), (.0, .42)); furn((hc - .9, hc + .9), (3.9, 4.05), (.42, .82))       # a sofa
        furn((hc - .45, hc + .45), (2.2, 2.8), (.0, .36))
    if rng.random() < 0.16:
        for _ in range(rng.randint(1, 2)):
            person(rng.uniform(h0 + 0.4, max(h0 + 0.41, h1 - 0.4)), rng.uniform(0.45, min(3.0, D - 0.5)))


def tower(e, G, B, M, out, ctx, rng):
    """The building one landing belongs to: a podium whose face the concrete block projects from, and a shaft set back above it."""
    sx = e.sx
    fast = bool(ctx.get('fast', False))
    north = float(ctx.get('tower_north', 5.0)); south = float(ctx.get('tower_south', -80.0))
    ground = float(ctx.get('ground_z', -62.0)); crown = float(ctx.get('tower_top', 110.0))
    deep = float(ctx.get('tower_depth', 30.0))
    xp = e.x(BLOCK_D)                       # the podium's glass plane
    setback = max(0.0, float(ctx.get('setback', SETBACK)))
    xt = e.x(BLOCK_D + setback)             # the shaft's glass plane
    xe = e.x(BLOCK_D + setback + deep)      # the back of the building
    pod_top = BLOCK_TOP
    pier = north - (BH + MOD)               # the concrete corner pier takes what the module leaves: 0.875 m
    pod_floors = [0.0 - FTF * k for k in range(int((0.0 - ground) / FTF) + 1)]
    sh_floors = [FTF + FTF * k for k in range(int((crown - FTF) / FTF))]
    conc = G['conc']
    lit = float(ctx.get('lit', 1.0))

    def far(lo, hi):
        conc.box(lo, hi)

    # ---- podium, the face towards the span: glass from the north pier to the south end, the block standing in the middle of it
    hole = lambda h0, h1, zf: zf == 0.0 and (north - pier - h1) < BH - 0.01 and (north - pier - h0) > -BH + 0.01
    calm = float(ctx.get('dark_beside_door', 11.0))       # rooms this close to the landing, on its own floor, stay unlit
    quiet = lambda h0, h1, zf: zf == 0.0 and (north - pier - h0) > -calm and (north - pier - h1) < calm
    facade(G, out, (xp, north - pier, 0.0), (0, -1, 0), (-sx, 0, 0), (north - pier) - south, pod_floors, rng, skip=hole, fast=fast, lit=lit, quiet=quiet)
    # its top storey ends in a concrete parapet rather than a spandrel: a band from the head of the glass up
    far((xp - sx * 0.07, north - 0.01, VIS + 0.03), (xp + sx * 0.3, BH + 0.01, pod_top + 0.35))
    y = -BH                                                                  # the block covers its own width
    while y > south + 0.1:
        y2 = max(y - 2 * MOD, south)
        far((xp - sx * 0.07, y - 0.01, VIS + 0.03), (xp + sx * 0.3, y2 + 0.01, pod_top + 0.35))
        y = y2
    for zf in pod_floors:                                                    # the north-west corner pier, storey by storey
        far((xp - sx * 0.07, north + 0.07, zf + 0.012), (xp + sx * 0.85, north - pier, zf + (pod_top + 0.35 if zf == 0.0 else FTF) - 0.012))
    # ---- podium, north face: a concrete flank first, then glass
    flank = 6 * MOD
    for zf in pod_floors:
        ztop = zf + (pod_top + 0.35 if zf == 0.0 else FTF)
        for k in range(3):
            xa, xb = xp + sx * (0.85 + k * (flank - 0.85) / 3), xp + sx * (0.85 + (k + 1) * (flank - 0.85) / 3)
            far((xa + sx * 0.01, north + 0.07, zf + 0.012), (xb - sx * 0.01, north - 0.3, ztop - 0.012))
    facade(G, out, (xp + sx * flank, north, 0.0), (sx, 0, 0), (0, 1, 0), abs(xe - xp) - flank, pod_floors, rng, fast=fast, lit=lit)
    # ---- the roof terrace between the podium edge and the shaft
    if setback > 0.4:
        B['roof'].span((xp + sx * 0.3, xt), (south, north - 0.3), (pod_top - 0.3, pod_top))
    B['roof'].span((xp, xp + sx * 0.3), (-BH, BH), (pod_top - 0.3, pod_top - 0.001))            # closed behind the block
    far((xp + sx * 0.3, north - 0.3, VIS + 0.03), (xe, north + 0.07, pod_top + 0.35))            # north parapet
    # ---- the shaft: west (or east) face and north face
    far((xt - sx * 0.07, north + 0.07, pod_top), (xt + sx * 0.3, south, FTF - 0.012))            # its plinth on the terrace
    facade(G, out, (xt, north - pier, 0.0), (0, -1, 0), (-sx, 0, 0), (north - pier) - south, sh_floors, rng, fast=fast, lit=lit)
    for zf in sh_floors:
        far((xt - sx * 0.07, north + 0.07, zf + 0.012), (xt + sx * 0.85, north - pier, zf + FTF - 0.012))
        for k in range(3):
            xa, xb = xt + sx * (0.85 + k * (flank - 0.85) / 3), xt + sx * (0.85 + (k + 1) * (flank - 0.85) / 3)
            far((xa + sx * 0.01, north + 0.07, zf + 0.012), (xb - sx * 0.01, north - 0.3, zf + FTF - 0.012))
    facade(G, out, (xt + sx * flank, north, 0.0), (sx, 0, 0), (0, 1, 0), abs(xe - xt) - flank, sh_floors, rng, fast=fast, lit=lit)
    # ---- what closes the rooms: floor slabs, the walls behind them, the sides nobody sees
    dk = G['dark']
    ztop = sh_floors[-1] + FTF
    for zf in pod_floors:
        dk.box((xp + sx * 0.16, south, zf - 0.42), (xe, north - 0.16, zf - 0.03))
    for zf in sh_floors:
        dk.box((xt + sx * 0.16, south, zf - 0.42), (xe, north - 0.16, zf - 0.03))
    dk.box((xt + sx * 0.16, south, ztop - 0.42), (xe, north - 0.16, ztop))
    zb = pod_floors[-1] - 0.5
    dk.box((xp + sx * ROOM_D, south, zb), (xp + sx * (ROOM_D + 0.2), -2.76, pod_top - 0.3))
    dk.box((xp + sx * ROOM_D, 2.76, zb), (xp + sx * (ROOM_D + 0.2), north - 0.16, pod_top - 0.3))
    dk.box((xp + sx * ROOM_D, -2.76, zb), (xp + sx * (ROOM_D + 0.2), 2.76, -0.5))
    dk.box((xp + sx * (flank + 0.1), north - ROOM_D - 0.2, zb), (xe, north - ROOM_D, pod_top - 0.3))
    dk.box((xt + sx * ROOM_D, south, pod_top), (xt + sx * (ROOM_D + 0.2), north - 0.16, ztop))
    dk.box((xt + sx * (flank + 0.1), north - ROOM_D - 0.2, pod_top), (xe, north - ROOM_D, ztop))
    dk.box((xp, south - 0.2, zb), (xe, south, pod_top)); dk.box((xt, south - 0.2, pod_top), (xe, south, ztop))      # south ends
    dk.box((xe, south - 0.2, zb), (xe + sx * 0.2, north, ztop))                                                     # the back
    out['towers'].append(dict(name=e.name, podium=dict(min=(min(xp, xe), south, ground), max=(max(xp, xe), north, pod_top + 0.35)),
                              shaft=dict(min=(min(xt, xe), south, pod_top), max=(max(xt, xe), north, ztop)),
                              block=dict(min=(min(e.x(0), xp), -BH, BLOCK_BOT), max=(max(e.x(0), xp), BH, BLOCK_TOP))))


# ---------------------------------------------------------------- build
def build(ctx=None):
    """Builds both ends. Returns plain data for the director and the other parts: see the module's last lines for the shape."""
    ctx = ctx or {}
    fast = bool(ctx.get('fast', False)); seed = int(ctx.get('seed', 0))
    coll = bpy.data.collections.new('skywalk_ends')
    bpy.context.scene.collection.children.link(coll)
    M = materials(ctx)
    B = {k: MB() for k in ('conc_wet', 'conc_dry', 'core_wet', 'core_dry', 'graphite', 'steel', 'steel_round', 'steel_wet', 'steel_wet_round', 'grate',
                           'rubber', 'plastic', 'gravel_bed', 'granite', 'tactile', 'grout', 'kerb', 'brass', 'marble', 'stone', 'door_glass', 'dark',
                           'leaf', 'roof', 'strip', 'down', 'doorlight', 'corner', 'sign', 'lobby')}
    G = dict(mull=NB(), pane=NB(), span=NB(), dark=NB(), furn=NB(), conc=NB(), lit=LQ(), strip=LQ(), screen=LQ())
    out = dict(lights=[], doors={}, floor_areas=[], stand={}, towers=[], _gravel=[],
               portal=dict(west_x=SPAN0, east_x=SPAN1, clear_width=CLEAR_W, clear_height=CLEAR_H, wall=WALL_T, top=BLOCK_TOP, half_width=BH))
    for name, sx in (('west', -1), ('east', 1)):
        e = End(name, sx)
        landing(e, B, M, out, ctx)
        tower(e, G, B, M, out, ctx, random.Random(seed * 7919 + (17 if sx > 0 else 5)))

    # one object per material. Bevels where an arris would otherwise be a knife edge.
    spec = [('conc_wet', 'conc_wet', 0.004), ('conc_dry', 'conc_dry', 0.004), ('core_wet', 'conc_wet', 0), ('core_dry', 'conc_dry', 0.003),
            ('graphite', 'graphite', 0.0015), ('steel', 'steel', 0.001), ('steel_round', 'steel', 0), ('steel_wet', 'steel_wet', 0.0008),
            ('steel_wet_round', 'steel_wet', 0), ('grate', 'steel_wet', 0.0008), ('rubber', 'rubber', 0.001), ('plastic', 'plastic', 0.001),
            ('gravel_bed', 'gravel_bed', 0), ('granite', 'granite', 0.002), ('tactile', 'granite', 0.0012), ('grout', 'grout', 0),
            ('kerb', 'conc_dry', 0.004), ('brass', 'brass', 0.001), ('marble', 'marble', 0), ('stone', 'stone', 0.003),
            ('door_glass', 'door_glass', 0), ('dark', 'dark', 0), ('leaf', 'leaf', 0), ('roof', 'roof', 0),
            ('strip', 'strip', 0), ('down', 'down', 0), ('doorlight', 'doorlight', 0), ('corner', 'corner', 0), ('sign', 'sign', 0), ('lobby', 'lobby', 0)]
    for key, mat, bevel in spec:
        B[key].obj('ends_' + key, M[mat], bevel=bevel, coll=coll)
    pebbles(out.pop('_gravel'), M['pebble'], coll, fast, seed)
    G['mull'].obj('ends_tower_frame', M['graphite_far'], uv=True, coll=coll)
    G['span'].obj('ends_tower_spandrel', M['spandrel'], uv=True, coll=coll)
    G['conc'].obj('ends_tower_concrete', M['conc_far'], uv=True, bevel=0.012, coll=coll)
    G['pane'].obj('ends_tower_glass', M['glass'], coll=coll)
    G['dark'].obj('ends_tower_dark', M['dark'], coll=coll)
    G['furn'].obj('ends_tower_furniture', M['furn'], coll=coll)
    G['lit'].obj('ends_tower_rooms', M['room'], coll=coll)
    G['strip'].obj('ends_tower_lamps', M['room_strip'], coll=coll)
    G['screen'].obj('ends_tower_screens', M['screen'], coll=coll)

    rooms = sorted((l for l in out['lights'] if l['kind'] == 'room' and 'distance' in l), key=lambda l: l['distance'])
    out['lights'] = [l for l in out['lights'] if not (l['kind'] == 'room' and 'distance' in l)] + rooms[:int(ctx.get('room_lights', 24))]
    out['lit_rooms'] = len(rooms)
    out['emitters'] = {m.name: round(bsdf(m).inputs['Emission Strength'].default_value, 3) for m in (M['strip'], M['down'], M['doorlight'], M['corner'], M['sign'], M['lobby'])}
    out['emitters'].update({'ends_room': 1.5, 'ends_room_lamp': 13.0, 'ends_screen': 2.2})
    out['collection'] = coll.name
    return out


# ---------------------------------------------------------------- run alone: a neutral light, a camera, a render
VIEWS = {   # name: (position, look at, vertical field of view in degrees)
    'span': ((-1.6, -0.55, 1.25), (4.6, 0.15, 2.0), 52),            # the look reference's subject: the east door from the span
    'hero': ((-4.9, -0.7, 0.4), (-1.42, 2.9, 0.1), 86),             # the look reference's own camera, as near as it can be solved
    'inside': ((-6.93, 0.0, 1.5), (4.6, 0.0, 1.25), 74),            # view 04: from inside the west landing, across to the east tower
    'exterior': ((0.0, -24.0, 3.0), (0.0, 0.0, 0.8), 58),           # view 08: from between the towers, the open city behind
    'door': ((5.15, -0.75, 1.45), (7.2, 0.05, 1.22), 58),           # the tower-door sheet
    'threshold': ((-5.75, -0.95, 0.5), (-4.75, -0.15, -0.02), 48),  # the west-threshold and threshold-drain sheets
    'facade': ((0.5, -9.5, 1.3), (7.25, -7.5, 1.2), 55),            # the facade sheet: the podium wall beside the landing
    'down': ((3.4, -0.4, 1.6), (6.6, -2.6, -9.0), 70),              # through where the glass floor will be, down the podium wall
    'block': ((-1.5, 6.5, 4.5), (5.6, 0.5, 1.2), 50),               # the concrete block from outside, above the north truss
}


def _test_scene(scene, ret, argv):
    w = bpy.data.worlds.new('test'); w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.014, 0.02, 0.036, 1); bg.inputs['Strength'].default_value = 1.0
    scene.world = w
    lib.light('test_sky', 'AREA', (0, 6, 30), 5200, (0.55, 0.68, 1.0), target=(0, 0, 0), size=40, shape='SQUARE')
    lib.light('test_fill', 'AREA', (0, -2, 6), 260, (0.7, 0.8, 1.0), target=(0, 0, 0), size=9, shape='SQUARE')
    # a stand-in for the span's glass floor, so the ends have something to reflect in. Not part of build().
    m = solid('test_deck', (0.01, 0.012, 0.016), rough=0.06, coat=1.0)
    if '--nodeck' not in argv and VIEW != 'down':
        o = MB().span((SPAN0, SPAN1), (-HALF, HALF), (-0.05, 0.0)).obj('test_deck', m)
    if '--nolamps' not in argv:       # the director adds real lights at the fixtures; these stand in for them
        for i, l in enumerate(ret['lights']):
            n = Vector(l['normal']); p = Vector(l['pos']) + n * 0.03
            if l['kind'] == 'down':
                lib.light('test_l%d' % i, 'SPOT', p, 140, l['color'], target=p + n, spot_size=math.radians(110), spot_blend=0.6, shadow_soft_size=0.05)
            elif l['kind'] in ('strip', 'door'):
                a, b = l['size']
                o = lib.light('test_l%d' % i, 'AREA', p, 22 * max(a, b), l['color'], target=p + n, shape='RECTANGLE', size=min(a, b), size_y=max(a, b))
                if abs(n.z) > 0.9: o.rotation_euler = (0, 0, math.pi / 2)       # the door line runs along Y
    if '--people' in argv:
        p = MB(); pm = solid('test_people', (0.012, 0.012, 0.014), rough=0.7)
        for x, y, z in ret['stand']['east']['points']:
            p.span((x - 0.13, x + 0.13), (y - 0.24, y + 0.24), (0, 1.5)); p.cyl((x, y, 1.5), (x, y, 1.82), 0.12, 12)
        p.obj('test_people', pm)
    if '--fog' in argv:
        lib.fog('test_fog', (-60, -90, -70), (60, 40, 120), density=0.012, anisotropy=0.5)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    OUT = argv[0] if argv and not argv[0].startswith('--') else os.path.join(lib.ROOT, 'assets-src', 'bake', 'skywalk', 'ends', 'ends.png')
    nums = [int(a) for a in argv[1:4] if a.isdigit()]
    RW, RH, SPP = nums if len(nums) == 3 else (840, 472, 24)
    VIEW = argv[argv.index('--view') + 1] if '--view' in argv else 'span'
    scene = lib.reset()
    t0 = time.time()
    ret = build(dict(fast='--fast' in argv, seed=int(argv[argv.index('--seed') + 1]) if '--seed' in argv else 3))
    dt = time.time() - t0
    print('BUILD_SECONDS %.2f' % dt)
    print('OBJECTS', len(bpy.data.objects), 'VERTS', sum(len(o.data.vertices) for o in bpy.data.objects if o.type == 'MESH'))
    print('RETURN ' + json.dumps({k: v for k, v in ret.items() if k != 'lights'}, default=str))
    print('LIGHTS ' + json.dumps(ret['lights'][:9], default=str) + ' ... %d in all, %d lit rooms' % (len(ret['lights']), ret['lit_rooms']))
    if '--nobuild' not in argv and '--norender' not in argv:
        _test_scene(scene, ret, argv)
        lib.setup_cycles(scene, RW, RH, SPP, exposure=float(argv[argv.index('--exposure') + 1]) if '--exposure' in argv else 0.0)
        if OUT.lower().endswith('.png'):
            scene.render.image_settings.file_format = 'PNG'
        views = VIEW.split(',')
        for v in views:                                                     # several views: <out>_<view>.png each
            pos, look, fov = VIEWS[v]
            cam = lib.camera('cam_' + v, pos, look, fov)
            path = OUT if len(views) == 1 else '%s_%s%s' % (os.path.splitext(OUT)[0], v, os.path.splitext(OUT)[1])
            t1 = time.time()
            lib.render(scene, cam, path)
            print('RENDER_SECONDS %s %.1f' % (v, time.time() - t1))
