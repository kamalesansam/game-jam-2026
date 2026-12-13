"""
The game's title, drawn as lettering, and the game's mark, both as outlines for the opening.

  python3 tools/intro/title.py <folder with Cinzel_900.ttf and Cinzel_700.ttf> [out folder for stills]

Writes src/intro/title.js (the pieces of the title and of the mark, as SVG path data, which
src/intro/start.js hands to the engine), src/ui/wordmark.js (the chosen letters on one line, for
the home screen) and, with an out folder, stills of both title drawings.

The letters start from Cinzel (Natanael Gama, SIL Open Font License 1.1, from Google Fonts:
the Black and Bold weights saved as Cinzel_900.ttf and Cinzel_700.ttf). Everything done to
them is drawn here: they are narrowed, their corners drawn out into thorns, and set as a
drawn name.

  title_b   the one in the opening (the owner's choice): BY A small over THREAD, letters with
            a barb on each upright, and one long stroke from the D round under the name.
  title_a   the other drawing, kept for comparison. One line. The first and last letters
            stand larger and each sends a blade down and away; a needle runs through the T
            with a four-pointed star above and below; a thread rings the name.
  mark      the mark from src/ui/emblem.js (four strokes as 11:11, a thread woven through).
"""
import json, math, os, sys

sys.path.insert(0, os.path.dirname(__file__))
from lettering import *
from lettering import _quad

FONTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp/letter/fonts'
BLACK = os.path.join(FONTS, 'Cinzel_900.ttf')
BOLD = os.path.join(FONTS, 'Cinzel_700.ttf')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CAP = 700  # the height of a capital, in the typeface's units


# ---------------------------------------------------------------------------------------------
# The first drawing.

def title_a(space=150, settle=True):
    cond, track = 0.66, 78

    def letter(ch, s, x, base):
        g, adv = glyph(BLACK, ch)
        g = place(g, cond * s, s)
        # a thorn that points along the line is kept short, so neighbours touch and do not cross
        g = thorn(g, length=lambda p, d, ang: 96 * s * (0.56 + 0.5 * abs(d[1])), base=84 * s, sharp=85)
        return place(g, dx=x, dy=base), adv * cond * s

    spec = [('B', 1.28, -60), ('Y', 1, 0), (' ', 0, 0), ('A', 1, 0), (' ', 0, 0), ('T', 1.16, -30),
            ('H', 1, 0), ('R', 1, 0), ('E', 1, 0), ('A', 1, 0), ('D', 1.2, -120)]
    x = 0
    row = []
    gaps = []
    for ch, s, base in spec:
        if ch == ' ':
            gaps.append(x - track / 2 + space / 2)
            x += space
            continue
        g, w = letter(ch, s, x, base)
        row.append([ch, g, x, w, base])
        x += w + track
    width = x - track

    # the needle through the T's stem, a four-pointed star above and one below
    T = next(r for r in row if r[0] == 'T')
    tx = T[2] + T[3] / 2
    top, bottom = 1330, -520
    needle = blade([(tx, top), (tx, 980), (tx, 700), (tx, 0), (tx, -280), (tx, bottom)], [0, 9, 20, 20, 9, 0], n=6)
    stars = unary_union([star4(tx, 1010, 78, waist=0.2, tall=2.3), star4(tx, -300, 52, waist=0.2, tall=2.3)])

    # the first letter's foot drawn out down to the left, the last one's down to the right
    bx, bb = row[0][2], row[0][4]
    row[0][1] = unary_union([row[0][1], blade([(bx + 170, bb + 40), (bx + 10, bb + 30), (bx - 200, bb - 30), (bx - 430, bb - 170), (bx - 640, bb - 360)], [80, 96, 64, 26, 0], n=16)])
    dx, db = row[-1][2] + row[-1][3], row[-1][4]
    row[-1][1] = unary_union([row[-1][1], blade([(dx - 210, db + 40), (dx - 40, db + 30), (dx + 170, db - 30), (dx + 400, db - 170), (dx + 610, db - 360)], [80, 96, 64, 26, 0], n=16)])

    # the thread: one tilted ring round the name, seen only at its two ends, under the first
    # letters and over the last, and gone to nothing where it would cross the name
    cx, cy = width / 2, 350
    a, b = width * 0.56, 430
    tilt = math.radians(4.2)

    def ring(t0, t1, heavy):
        pts, ws = [], []
        for i in range(13):
            u = i / 12
            t = math.radians(t0 + (t1 - t0) * u)
            px, py = a * math.cos(t), b * math.sin(t)
            pts.append((cx + px * math.cos(tilt) - py * math.sin(tilt), cy + px * math.sin(tilt) + py * math.cos(tilt)))
            ws.append(heavy * math.sin(math.pi * u) ** 1.6)
        return blade(pts, ws, n=12)

    # a small star stands between the words
    points = unary_union([star4(gx, 330, 58, waist=0.22, tall=1.5) for gx in gaps])
    pieces = [r[1] for r in row] + [unary_union([needle, stars]), points, ring(266, 146, 52), ring(86, -34, 52)]
    names = [r[0] for r in row] + ['needle', 'points', 'thread-left', 'thread-right']
    if settle:
        # both gaps between the words are left of the T: they are opened until the needle stands in the middle
        minx, _, maxx, _ = unary_union(pieces).bounds
        return title_a(space + ((maxx - tx) - (tx - minx)) / 2, settle=False)
    return pieces, names, tx


# ---------------------------------------------------------------------------------------------
# The second drawing.

def title_b(line=False):
    """BY A over THREAD. With line=True: the same letters set on one line, for the small title on the home screen."""
    cond = 0.60

    def stems(g, cap, s):
        """The upright strokes of a letter: stretches of ink that stand at the same place on three level lines."""
        def cut(y):
            line = LineString([(-5000, y), (9000, y)]).intersection(g)
            segs = [line] if line.geom_type == 'LineString' else list(getattr(line, 'geoms', []))
            return sorted((sg.bounds[0], sg.bounds[2]) for sg in segs if sg.length > 1)
        lo, mid, hi = cut(cap * 0.30), cut(cap * 0.36), cut(cap * 0.42)
        same = lambda l, r, rows: any(abs(l - l2) < 4 * s and abs(r - r2) < 4 * s for l2, r2 in rows)
        return [(l, r) for l, r in mid if same(l, r, lo) and same(l, r, hi)]

    def barb(l, r, y, s):
        w, h = 46 * s, 44 * s
        def side(x, sign):
            tip, up, down, c = (x + sign * w, y), (x, y + h), (x, y - h), (x + sign * w * 0.12, y)
            return Polygon([up] + _quad(up, c, tip, 8) + _quad(tip, c, down, 8) + [(x - sign * 6 * s, y - h), (x - sign * 6 * s, y + h)]).buffer(0)
        return unary_union([side(l, -1), side(r, 1)])

    def letter(ch, s, x, base):
        g, adv = glyph(BOLD, ch)
        g = place(g, cond * s, s)
        st = stems(g, CAP * s, s) if ch in 'BTHREDY' else []
        if ch in 'BRED':
            st = st[:1]
        # hairlines up and down, short thorns along the line
        g = thorn(g, length=lambda p, d, ang: s * (40 + 120 * max(0.0, (abs(d[1]) - 0.8) / 0.2) ** 2), base=44 * s, sharp=85, bend=0.2)
        for l, r in st:
            g = unary_union([g, barb(l, r, CAP * s * 0.36, s)])
        return place(g, dx=x, dy=base), adv * cond * s

    def row(text, s, track, first=None):
        out, x = [], 0
        for n, ch in enumerate(text):
            if ch == ' ':
                x += 190 * s
                continue
            sc, base = first if (first and n == 0) else (s, 0)
            g, w = letter(ch, sc, x, base)
            out.append([ch, g, x, w])
            x += w + track
        return out, x - track

    if line:
        # one line, no flourishes: at the size of a footer they would be specks. The T keeps a little of its height.
        by, bw = row('BY A', 1.0, 96)
        word, _ = row('THREAD', 1.0, 96, first=(1.16, -32))
        return unary_union([g for _, g, _x, _w in by] + [place(g, dx=bw + 300) for _, g, _x, _w in word])

    main, xe = row('THREAD', 1.0, 74, first=(1.34, -70))
    tw = main[0][3]
    small, sw = row('BY A', 0.5, 70)
    mid = (tw + 60 + xe) / 2
    sx, sy = mid - sw / 2, 840
    small = [place(g, dx=sx, dy=sy) for _, g, _x, _w in small]
    rule = lambda a, b, y, w: blade([(a, y), ((a + b) / 2, y), (b, y)], [0, w, 0], n=10)
    rules = unary_union([rule(tw + 70, sx - 70, sy + 175, 9), rule(sx + sw + 70, xe + 40, sy + 175, 9)])
    under = unary_union([rule(tw + 120, xe - 260, -92, 11), rule(tw + 320, xe - 420, -128, 6)])
    swash = blade([(xe - 250, 36), (xe - 40, 4), (xe + 150, -80), (xe + 210, -230), (xe + 40, -350), (xe - 520, -372), (mid, -300), (520, -236), (150, -280), (-110, -392), (-280, -372), (-322, -270), (-240, -214), (-176, -262)],
                  [22, 36, 30, 16, 20, 30, 22, 14, 20, 24, 16, 10, 5, 0], n=14)
    swash2 = blade([(xe + 60, -210), (xe - 60, -318), (xe - 520, -412), (mid, -340), (500, -276), (200, -318)], [0, 7, 9, 8, 6, 0], n=14)
    ttop = CAP * 1.34 - 70
    hook = blade([(70, ttop - 24), (-90, ttop + 16), (-250, ttop - 50), (-300, ttop - 200), (-210, ttop - 300), (-120, ttop - 250), (-150, ttop - 190)], [12, 24, 22, 14, 9, 5, 0], n=14)
    foot = blade([(120, -52), (-60, -64), (-230, -20), (-340, 120), (-372, 330)], [16, 26, 18, 9, 0], n=14)
    spike = blade([(tw * 0.5, ttop - 10), (tw * 0.5, ttop + 150), (tw * 0.5, ttop + 330)], [16, 9, 0], n=8)
    letters = [g for _, g, _x, _w in main]
    letters[0] = unary_union([letters[0], hook, foot, spike])
    letters[-1] = unary_union([letters[-1], swash])
    return small + [rules] + letters + [unary_union([under, swash2])], ['B', 'Y', 'A', 'rules', 'T', 'H', 'R', 'E', 'A', 'D', 'under']


# ---------------------------------------------------------------------------------------------
# The mark (src/ui/emblem.js), ten times its own units so the engine can study it finely. y runs down.

def mark():
    from shapely.geometry import box
    k = 10
    bars = [box(x * k, 9 * k, (x + 6.4) * k, 55 * k) for x in (10.5, 21.5, 36, 47)]
    dots = [box(30.15 * k, y * k, (30.15 + 3.6) * k, (y + 3.6) * k) for y in (21.5, 38.9)]
    curve = [(3, 28)]
    for c1, c2, end in (((9, 28), (12.5, 39.5), (19.2, 39.5)), ((27, 39.5), (37, 24.5), (44.7, 24.5)), ((51, 24.5), (55, 29), (63, 28))):
        p0 = curve[-1]
        for i in range(1, 25):
            t = i / 24
            u = 1 - t
            curve.append(tuple(u ** 3 * p0[n] + 3 * u * u * t * c1[n] + 3 * u * t * t * c2[n] + t ** 3 * end[n] for n in (0, 1)))
    thread = LineString([(x * k, y * k) for x, y in curve]).buffer(1.7 * k, resolution=6)
    # drawn in this order the thread passes behind strokes one and three and in front of two and four
    return [bars[1], bars[3], dots[0], dots[1], thread, bars[0], bars[2]], ['bar-2', 'bar-4', 'dot', 'dot', 'thread', 'bar-1', 'bar-3']


# ---------------------------------------------------------------------------------------------

def export():
    # the drawing the owner chose (12 Dec): the second, BY A over THREAD
    pieces, names = title_b()
    minx, miny, maxx, maxy = unary_union(pieces).bounds
    pad = 30
    # The view goes in at the very middle of the picture, so the name never slides as it grows (the owner, 12 Dec:
    # "lock it in the center and zoom in"). That middle must be well inside the opening of one letter, and the middle of
    # the ink falls in the R of THREAD but close to its slanting side. So the picture is given a little more room on the
    # left: its middle then stands 85 units further into the R (the name sits a fiftieth of its width to the right).
    through = names.index('R')
    mid = Point((minx + maxx) / 2 - 85, (miny + maxy) / 2)
    reach = pieces[through].convex_hull.exterior.distance(mid)
    assert pieces[through].convex_hull.contains(mid) and reach > 150, 'the middle of the title is no longer well inside the R (%d)' % reach
    half = max(mid.x - minx, maxx - mid.x) + pad
    box_t = [0, 0, round(half * 2), round(maxy - miny + pad * 2)]
    paths_t = [svg_path(place(p.simplify(0.8), dx=half - mid.x), flip_h=maxy + pad) for p in pieces]

    m, mnames = mark()
    # the mark stands at about a fifth of the screen's height: its picture is given that much room round it
    side = 1360
    box_m = [round(330 - side / 2), round(320 - side / 2), side, side]
    paths_m = [svg_path(p.simplify(0.3), prec=1) for p in m]

    out = os.path.join(ROOT, 'src', 'intro', 'title.js')
    with open(out, 'w') as f:
        f.write('// Written by tools/intro/title.py. Do not edit by hand: change the drawing there and run it again.\n')
        f.write('// The title as drawn lettering, and the game\'s mark, each as the pieces the opening traces and opens.\n\n')
        f.write('export const title = {\n  viewBox: %s,\n  // %s\n  paths: [\n' % (json.dumps(box_t), ', '.join(names)))
        for d in paths_t:
            f.write("    '%s',\n" % d)
        f.write('  ],\n  through: %d, // the R of THREAD\n  door: %s, // the middle of the picture, which is inside that R\n};\n\n' % (through, json.dumps([box_t[2] / 2, box_t[3] / 2])))
        f.write('export const mark = {\n  viewBox: %s,\n  // %s\n  paths: [\n' % (json.dumps(box_m), ', '.join(mnames)))
        for d, n in zip(paths_m, mnames):
            # the sheet is red, so the thread is drawn in the page's cream, not the accent red it has on the menu.
            # When the mark lights (start.js gives the card a glow) the strokes turn pale and the thread turns black.
            f.write("    { d: '%s'%s },\n" % (d, ", fill: '#ece7dd', lit: '#000000'" if n == 'thread' else ''))
        f.write('  ],\n  through: %d, // the third stroke\n};\n' % mnames.index('bar-3'))
    print('wrote', out, os.path.getsize(out), 'bytes;', len(paths_t), 'title pieces,', len(paths_m), 'mark pieces; title box', box_t)

    # the same letters on one line, for the home screen's footer (src/ui/emblem.js draws it)
    line = title_b(line=True)
    lx0, ly0, lx1, ly1 = line.bounds
    out = os.path.join(ROOT, 'src', 'ui', 'wordmark.js')
    with open(out, 'w') as f:
        f.write('// Written by tools/intro/title.py. Do not edit by hand: change the drawing there and run it again.\n')
        f.write('// The name in the game\'s own lettering, on one line: the letters of the opening\'s title without its flourishes.\n\n')
        f.write("export const WORDMARK = {\n  box: %s,\n  d: '%s',\n};\n" % (json.dumps([round(lx1 - lx0), round(ly1 - ly0)]), svg_path(place(line.simplify(2.0), dx=-lx0), flip_h=ly1)))
    print('wrote', out, os.path.getsize(out), 'bytes')

    if len(sys.argv) > 2:
        folder = sys.argv[2]
        os.makedirs(folder, exist_ok=True)
        for name, shapes, size in (('title-a', title_a()[0], (2400, 760)), ('title-b', pieces, (2000, 1100))):
            x0, y0, x1, y1 = unary_union(shapes).bounds
            mx, my = (x1 - x0) * 0.07, (y1 - y0) * 0.16
            draw(shapes, size, (x0 - mx, y0 - my, x1 + mx, y1 + my), fg='#ffffff', bg='#000000').save(os.path.join(folder, name + '.png'))
            draw(shapes, size, (x0 - mx, y0 - my, x1 + mx, y1 + my), fg='#000000', bg='#8a0303').save(os.path.join(folder, name + '-on-red.png'))
        print('stills in', folder)


if __name__ == '__main__':
    export()
