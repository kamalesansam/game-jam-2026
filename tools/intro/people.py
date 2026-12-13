"""
people.py: cuts the figures or things out of a Gemini sheet (plain light grey studio background) with rembg.

  python3 tools/intro/people.py pair <sheet.png> <CUT> <left-name> <right-name>
      two figures side by side: the two largest pieces, left then right (sam-fall, tanu-fall)
      (WIRE=x0,y0,x1,y1 before it keeps a thin wire in that box of the sheet: the handle of the ice bucket Sam carries;
       FILL=x0,y0,x1,y1 fills a closed gap the tool cut in a shining thing: the steel jug;
       PALE=name takes out a strip of the studio's grey left inside that figure)
  python3 tools/intro/people.py things <sheet.png> <CUT> <name> <name> ...
      things side by side in equal columns (rack-falling, rail-falling, lamp-torn)

The generator's own mark, bottom right, is never part of a cut-out: it is either outside the pieces kept or wiped.
"""
import os, sys
import numpy as np
from PIL import Image
from rembg import remove, new_session
from scipy import ndimage

mode, sheet, CUT, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
session = new_session('isnet-general-use')
im = Image.open(sheet).convert('RGB')
W, H = im.size

if mode == 'pair':
    a = np.array(remove(im, session=session, post_process_mask=True))
    # WIRE=x0,y0,x1,y1 (pixels of the sheet): a thin wire the cut-out tool loses, such as a bucket's handle. Inside that
    # box, whatever differs from the plain studio background is kept, so the thing still hangs from the hand.
    if os.environ.get('WIRE'):
        x0, y0, x1, y1 = (int(v) for v in os.environ['WIRE'].split(','))
        box = np.array(im).astype(np.float32)[y0:y1, x0:x1]
        plain = ndimage.median_filter(box, size=(17, 17, 1))
        wire = np.clip((np.abs(box - plain).max(axis=2) - 6) * 30, 0, 255).astype(np.uint8)
        more = wire > a[y0:y1, x0:x1, 3]
        a[y0:y1, x0:x1, :3][more] = box.astype(np.uint8)[more]   # the tool blacks out what it drops: its own colour back
        a[y0:y1, x0:x1, 3] = np.maximum(a[y0:y1, x0:x1, 3], wire)
    # FILL=x0,y0,x1,y1: a shining thing the tool cut a hole in (the steel jug). Inside that box, a gap that is closed
    # on every side is filled again from the sheet.
    if os.environ.get('FILL'):
        x0, y0, x1, y1 = (int(v) for v in os.environ['FILL'].split(','))
        solid = a[..., 3] > 40
        gap = (ndimage.binary_fill_holes(solid) & ~solid)[y0:y1, x0:x1]
        a[y0:y1, x0:x1, :3][gap] = np.array(im)[y0:y1, x0:x1][gap]
        a[y0:y1, x0:x1, 3][gap] = 255
    lab, n = ndimage.label(a[..., 3] > 40)
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:2]]
    boxes = ndimage.find_objects(lab)
    keep.sort(key=lambda k: boxes[k - 1][1].start)
    for k, name in zip(keep, names):
        m = lab == k
        # a thing the figure carries by a thin handle (a bucket) can come off as a piece of its own: any piece of
        # some size that stands within the figure's own width and height, or a few pixels off it, belongs to it
        fy, fx = boxes[k - 1]
        for j in range(1, n + 1):
            if j in keep or sizes[j - 1] < 400:
                continue
            by, bx = boxes[j - 1]
            if bx.stop > fx.start - 30 and bx.start < fx.stop + 30 and by.stop > fy.start - 30 and by.start < fy.stop + 30:
                m = m | (lab == j)
        piece = a.copy()
        piece[..., 3] = np.where(m, a[..., 3], 0)
        # PALE=name: a strip of the studio's grey left inside that figure (seen between an arm and a coat). Patches of
        # some size that are as pale and colourless as the background go; small ones (the whites of the eyes) stay.
        if os.environ.get('PALE') == name:
            rgb = piece[..., :3].astype(np.int16)
            pale = (rgb.min(axis=2) > 160) & (rgb.max(axis=2) - rgb.min(axis=2) < 24) & (piece[..., 3] > 0)
            spots, count = ndimage.label(pale)
            areas = ndimage.sum(np.ones_like(spots), spots, range(1, count + 1))
            for j in range(1, count + 1):
                if areas[j - 1] >= 25:
                    piece[..., 3][ndimage.binary_dilation(spots == j, iterations=1)] = 0
        ys, xs = np.where(m)
        Image.fromarray(piece[ys.min():ys.max() + 1, xs.min():xs.max() + 1]).save(f'{CUT}/{name}.png')
        print(name, xs.max() - xs.min() + 1, 'x', ys.max() - ys.min() + 1)
else:
    n = len(names)
    for i, name in enumerate(names):
        x0, x1 = max(0, (i - 0.06) / n), min(1, (i + 1.06) / n)
        a = np.array(remove(im.crop((int(x0 * W), 0, int(x1 * W), H)), session=session, post_process_mask=True))
        if i == n - 1:
            a[int(H * 0.78):, int(a.shape[1] * 0.55):, 3] = 0
        out = Image.fromarray(a)
        out = out.crop(out.getchannel('A').point(lambda p: 255 if p > 30 else 0).getbbox())
        out.save(f'{CUT}/{name}.png')
        print(name, out.size)
