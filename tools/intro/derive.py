"""
derive.py: glass for the skywalk scene, cut out of the pane we already have.

  shard-1..8   pieces of the smashed pane (glass.png), each a jagged polygon of the real cracked glass

Usage: python3 tools/intro/derive.py <CUT>     (the folder of cut-outs that build.py reads)
"""
import math, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageEnhance

CUT = sys.argv[1]


def shards(n=8, seed=11):
    pane = Image.open(f'{CUT}/glass.png').convert('RGBA')
    W, H = pane.size
    alpha = pane.getchannel('A')
    glass = alpha.point(lambda v: 255 if v > 250 else 0)
    bright = ImageEnhance.Brightness(pane.convert('RGB')).enhance(1.3)
    rnd = random.Random(seed)
    made = tries = 0
    while made < n and tries < 6000:
        tries += 1
        cx, cy = rnd.uniform(0.18, 0.82) * W, rnd.uniform(0.1, 0.9) * H
        long_r = rnd.uniform(0.08, 0.2) * W
        lean = rnd.uniform(0, math.pi)
        k = rnd.choice([3, 3, 4, 4, 5])
        squash = rnd.uniform(0.45, 0.75)
        corners = []
        for i in range(k):
            a = lean + (i + rnd.uniform(-0.28, 0.28)) * 2 * math.pi / k
            r = long_r * rnd.uniform(0.55, 1.0)
            corners.append((cx + r * math.cos(a), cy + r * math.sin(a) * squash))
        # a broken edge is never ruled straight: each side gets a chip or two taken out of it
        pts = []
        for i, p in enumerate(corners):
            q = corners[(i + 1) % k]
            pts.append(p)
            side = math.hypot(q[0] - p[0], q[1] - p[1])
            for t in sorted(rnd.uniform(0.2, 0.8) for _ in range(rnd.choice([1, 2]))):
                off = rnd.uniform(-0.045, 0.02) * side
                nx, ny = -(q[1] - p[1]) / side, (q[0] - p[0]) / side
                pts.append((p[0] + (q[0] - p[0]) * t + nx * off, p[1] + (q[1] - p[1]) * t + ny * off))
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        if min(xs) < 0.1 * W or max(xs) > 0.9 * W or min(ys) < 0.05 * H or max(ys) > 0.95 * H:
            continue
        big = Image.new('L', (W * 3, H * 3), 0)
        ImageDraw.Draw(big).polygon([(x * 3, y * 3) for x, y in pts], fill=255)
        mask = big.resize((W, H), Image.LANCZOS)
        hard = mask.point(lambda v: 255 if v > 128 else 0)
        if ImageChops.multiply(hard, glass).histogram()[255] < hard.histogram()[255] * 0.995:
            continue   # it must lie on glass: not in the hole, not on the steel frame
        piece = bright.convert('RGBA')
        # light from above left: the edges facing it shine, the far edges show the thickness of the glass, dark
        lit = Image.new('L', (W, H), 0)
        dark = Image.new('L', (W, H), 0)
        for i, p in enumerate(pts):
            q = pts[(i + 1) % len(pts)]
            nx, ny = (q[1] - p[1]), -(q[0] - p[0])
            face = (nx * -0.6 + ny * -0.8) / (math.hypot(nx, ny) or 1)
            if abs(face) < 0.15:
                continue
            ImageDraw.Draw(lit if face > 0 else dark).line([p, q], fill=int(120 + 135 * abs(face)), width=3 if face > 0 else 4)
        lit = ImageChops.multiply(lit.filter(ImageFilter.GaussianBlur(0.7)), mask)
        dark = ImageChops.multiply(dark.filter(ImageFilter.GaussianBlur(0.9)), mask)
        piece = Image.composite(Image.new('RGBA', (W, H), (10, 22, 34, 255)), piece, dark.point(lambda v: int(v * 0.7)))
        piece = Image.composite(Image.new('RGBA', (W, H), (226, 242, 255, 255)), piece, lit)
        piece.putalpha(mask.point(lambda v: int(v * 0.9)))
        piece = piece.crop(mask.getbbox())
        made += 1
        piece.save(f'{CUT}/shard-{made}.png')
    print('shards', made, 'after', tries, 'tries')


shards()
