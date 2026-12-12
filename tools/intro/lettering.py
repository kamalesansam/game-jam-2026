"""
Lettering helpers for the title (tools/intro/title.py).

A letter is taken from an open-licence typeface as an outline, then worked on as a shape:
its sharp corners are drawn out into thorns, strokes of changing width are added to it
(blades, flourishes, rings), and the result is written out as SVG path data.
Shapes are shapely geometry, y up, in the typeface's own units (1000 to the em).

Needs: pip install fonttools shapely pillow
"""
import math
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely.geometry import Polygon, MultiPolygon, LineString, Point
from shapely.ops import unary_union
from shapely import affinity
from PIL import Image, ImageDraw

def _quad(p0, p1, p2, n=10):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(1, n+1)]]
def _cubic(p0, p1, p2, p3, n=14):
    out = []
    for i in range(1, n+1):
        t = i/n; a = (1-t)**3; b = 3*(1-t)**2*t; c = 3*(1-t)*t*t; d = t**3
        out.append((a*p0[0]+b*p1[0]+c*p2[0]+d*p3[0], a*p0[1]+b*p1[1]+c*p2[1]+d*p3[1]))
    return out

_fonts = {}
def font(path):
    if path not in _fonts: _fonts[path] = TTFont(path)
    return _fonts[path]

def glyph(path, ch):
    """(shape, advance) of one character."""
    f = font(path); gs = f.getGlyphSet(); name = f.getBestCmap()[ord(ch)]
    pen = DecomposingRecordingPen(gs); gs[name].draw(pen)
    contours = []; cur = []
    for op, args in pen.value:
        if op == 'moveTo': cur = [args[0]]
        elif op == 'lineTo': cur.append(args[0])
        elif op == 'qCurveTo':
            pts = list(args); p0 = cur[-1]
            # TrueType: implied on-curve points between consecutive off-curve points
            offs = pts[:-1]; end = pts[-1]
            if end is None:  # closed contour of only off-curve points (rare)
                end = offs[-1]
            for i, o in enumerate(offs):
                nxt = end if i == len(offs)-1 else ((o[0]+offs[i+1][0])/2, (o[1]+offs[i+1][1])/2)
                cur += _quad(p0, o, nxt); p0 = nxt
            if not offs: cur.append(end)
        elif op == 'curveTo': cur += _cubic(cur[-1], *args)
        elif op in ('closePath', 'endPath'):
            if len(cur) > 2: contours.append(cur)
            cur = []
    def area(c): return sum(c[i][0]*c[(i+1) % len(c)][1] - c[(i+1) % len(c)][0]*c[i][1] for i in range(len(c)))/2
    # TrueType: ink runs clockwise, counters anticlockwise; pieces of ink may overlap (non-zero winding)
    ink = unary_union([Polygon(c).buffer(0) for c in contours if area(c) < 0])
    holes = [Polygon(c).buffer(0) for c in contours if area(c) > 0]
    shape = ink.difference(unary_union(holes)) if holes else ink
    return shape, f['hmtx'][name][0]

def polys(shape):
    if shape.is_empty: return []
    if isinstance(shape, Polygon): return [shape]
    return [g for g in getattr(shape, 'geoms', []) if isinstance(g, Polygon)]

def _walk(pts, i, step, dist):
    """The point `dist` along the ring from vertex i, going `step` (+1/-1)."""
    n = len(pts); left = dist; a = pts[i]; j = i
    for _ in range(n):
        j = (j + step) % n; b = pts[j]; d = math.dist(a, b)
        if d >= left and d > 0: t = left/d; return (a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t)
        left -= d; a = b
    return a

def corners(poly, sharp=80, reach=18):
    """Sharp outward corners of a polygon's outer ring: (point, outward unit vector, angle in degrees)."""
    out = []
    ring = list(poly.exterior.coords)[:-1]
    if poly.exterior.is_ccw is False: ring = ring[::-1]  # make it anticlockwise
    n = len(ring)
    for i, p in enumerate(ring):
        a = _walk(ring, i, -1, reach); b = _walk(ring, i, 1, reach)
        v1 = (a[0]-p[0], a[1]-p[1]); v2 = (b[0]-p[0], b[1]-p[1])
        l1 = math.hypot(*v1); l2 = math.hypot(*v2)
        if l1 < 1e-6 or l2 < 1e-6: continue
        cosang = max(-1, min(1, (v1[0]*v2[0]+v1[1]*v2[1])/(l1*l2)))
        ang = math.degrees(math.acos(cosang))
        cross = v1[0]*v2[1]-v1[1]*v2[0]
        if ang < sharp and cross < 0:  # convex on an anticlockwise ring: interior on the left
            bis = (-(v1[0]/l1+v2[0]/l2), -(v1[1]/l1+v2[1]/l2)); bl = math.hypot(*bis)
            if bl > 1e-6: out.append((p, (bis[0]/bl, bis[1]/bl), ang, i, ring))
    # keep the sharpest of any cluster of near neighbours
    keep = []
    for c in sorted(out, key=lambda c: c[2]):
        if all(math.dist(c[0], k[0]) > reach*0.9 for k in keep): keep.append(c)
    return keep

def thorn(shape, length=60, base=34, sharp=80, pick=None, bend=0.28):
    """Draw every sharp outward corner out into a thorn whose sides curve in, as a pen leaves the paper."""
    adds = []
    for poly in polys(shape):
        for (p, d, ang, i, ring) in corners(poly, sharp):
            L = length(p, d, ang) if callable(length) else length
            if pick and not pick(p, d, ang): continue
            if L <= 0: continue
            a = _walk(ring, i, -1, base); b = _walk(ring, i, 1, base)
            tip = (p[0]+d[0]*L, p[1]+d[1]*L); c = (p[0]+d[0]*L*bend, p[1]+d[1]*L*bend)
            side = [a] + _quad(a, c, tip, 10) + _quad(tip, c, b, 10) + [p]
            adds.append(Polygon(side).buffer(0)); adds.append(Polygon([a, p, b, c]).buffer(0))
    return unary_union([shape] + adds).buffer(0)

def blade(points, widths, n=40):
    """A stroke of changing width along a smooth curve through `points` (Catmull-Rom); widths at each point."""
    def cr(p0, p1, p2, p3, t):
        t2 = t*t; t3 = t2*t
        return tuple(0.5*((2*p1[k]) + (-p0[k]+p2[k])*t + (2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2 + (-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3) for k in (0, 1))
    P = [points[0]] + list(points) + [points[-1]]; Wd = [widths[0]] + list(widths) + [widths[-1]]
    mid = []; wid = []
    for s in range(1, len(P)-2):
        for i in range(n):
            t = i/n; mid.append(cr(P[s-1], P[s], P[s+1], P[s+2], t)); wid.append(Wd[s] + (Wd[s+1]-Wd[s])*(3*t*t-2*t**3))
    mid.append(points[-1]); wid.append(widths[-1])
    left = []; right = []
    for i, (x, y) in enumerate(mid):
        a = mid[max(0, i-1)]; b = mid[min(len(mid)-1, i+1)]
        dx, dy = b[0]-a[0], b[1]-a[1]; l = math.hypot(dx, dy) or 1
        nx, ny = -dy/l, dx/l; w = wid[i]/2
        left.append((x+nx*w, y+ny*w)); right.append((x-nx*w, y-ny*w))
    return Polygon(left + right[::-1]).buffer(0)

def star4(cx, cy, r, waist=0.16, tall=1.0):
    """A four-pointed star with drawn-in sides."""
    pts = []
    for k in range(4):
        a = math.pi/2*k; rr = r*(tall if k % 2 == 1 else 1)
        tip = (cx+math.cos(a)*rr, cy+math.sin(a)*rr)
        a2 = a+math.pi/4; inner = (cx+math.cos(a2)*r*waist, cy+math.sin(a2)*r*waist)
        pts += [tip, inner]
    # curve the sides in
    out = []
    for i in range(0, 8, 2):
        tip, inner, nxt = pts[i], pts[i+1], pts[(i+2) % 8]
        out.append(tip); out += _quad(tip, ((cx*1.4+inner[0]*0.6)/2, (cy*1.4+inner[1]*0.6)/2), inner, 8)[:-1]
        out.append(inner); out += _quad(inner, ((cx*1.4+inner[0]*0.6)/2, (cy*1.4+inner[1]*0.6)/2), nxt, 8)[:-1]
    return Polygon(out).buffer(0)

def place(shape, sx=1, sy=None, dx=0, dy=0, origin=(0, 0)):
    return affinity.translate(affinity.scale(shape, sx, sy if sy is not None else sx, origin=origin), dx, dy)

def draw(shapes, size, box, fg='#ece7dd', bg='#14151a', ss=3, colours=None):
    """Render shapes (y up) into an image; box = (minx, miny, maxx, maxy) in shape units."""
    W, H = size; im = Image.new('RGB', (W*ss, H*ss), bg); d = ImageDraw.Draw(im)
    minx, miny, maxx, maxy = box; s = min(W*ss/(maxx-minx), H*ss/(maxy-miny))
    ox = (W*ss - (maxx-minx)*s)/2; oy = (H*ss - (maxy-miny)*s)/2
    T = lambda p: (ox+(p[0]-minx)*s, oy+(maxy-p[1])*s)
    for n, shape in enumerate(shapes):
        col = colours[n] if colours else fg
        for poly in polys(shape):
            d.polygon([T(p) for p in poly.exterior.coords], fill=col)
            for hole in poly.interiors: d.polygon([T(p) for p in hole.coords], fill=bg)
    return im.resize((W, H), Image.LANCZOS)

def svg_path(shape, flip_h=None, prec=0):
    """SVG path data. With flip_h the shape is y up and is turned over (y' = flip_h - y)."""
    out = []
    for poly in polys(shape):
        for ring in [poly.exterior] + list(poly.interiors):
            pts = list(ring.coords)[:-1]
            out.append('M' + 'L'.join(f'{round(x, prec):g} {round((flip_h - y) if flip_h is not None else y, prec):g}' for x, y in pts) + 'Z')
    return ''.join(out)
