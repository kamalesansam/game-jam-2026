"""
people.py: cuts the figures or things out of a Gemini sheet (plain light grey studio background) with rembg.

  python3 tools/intro/people.py pair <sheet.png> <CUT> <left-name> <right-name>
      two figures side by side: the two largest pieces, left then right (sam-fall, tanu-fall)
  python3 tools/intro/people.py things <sheet.png> <CUT> <name> <name> ...
      things side by side in equal columns (rack-falling, rail-falling, lamp-torn)

The generator's own mark, bottom right, is never part of a cut-out: it is either outside the pieces kept or wiped.
"""
import sys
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
    lab, n = ndimage.label(a[..., 3] > 40)
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:2]]
    boxes = ndimage.find_objects(lab)
    keep.sort(key=lambda k: boxes[k - 1][1].start)
    for k, name in zip(keep, names):
        m = lab == k
        piece = a.copy()
        piece[..., 3] = np.where(m, a[..., 3], 0)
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
