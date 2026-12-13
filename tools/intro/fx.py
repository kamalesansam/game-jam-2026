"""
fx.py: turns a sheet of effects photographed on black (sparks, steam, breaking glass, a splash of water)
into stickers. On black, how bright a pixel is says how much of it is there, so brightness becomes its
alpha and the colour is brought back up to what it was before the black dimmed it.

Usage: python3 tools/intro/fx.py <sheet.png> <CUT>     (a 2 x 2 sheet: sparks, steam / glass, water)
"""
import sys
import numpy as np
from PIL import Image

sheet, CUT = sys.argv[1], sys.argv[2]
im = np.array(Image.open(sheet).convert('RGB')).astype(np.float32)
H, W = im.shape[:2]
# the generator's own mark, bottom right: not ours to keep
im[int(H * 0.78):int(H * 0.9), int(W * 0.88):int(W * 0.955)] = 0
cells = {
    'fx-sparks': (0, 0, 0.5, 0.5, 14, 150),
    'fx-steam': (0.5, 0, 1, 0.5, 10, 200),
    'fx-glass': (0, 0.5, 0.5, 1, 16, 170),
    'fx-water': (0.5, 0.5, 1, 1, 16, 170),
}
for name, (x0, y0, x1, y1, lo, hi) in cells.items():
    c = im[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)]
    v = c.max(axis=2)
    a = np.clip((v - lo) / (hi - lo), 0, 1)
    rgb = np.clip(c / np.maximum(a[..., None], 0.08), 0, 255)   # undo the dimming by the black behind
    # nothing may end at the cell's own edge: fade the last few per cent
    h, w = a.shape
    fy = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / (h * 0.06), 0, 1)
    fx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * 0.06), 0, 1)
    a = a * np.outer(fy, fx)
    out = Image.fromarray(np.dstack([rgb, a * 255]).astype(np.uint8), 'RGBA')
    out = out.crop(out.getchannel('A').point(lambda p: 255 if p > 12 else 0).getbbox())
    out.save(f'{CUT}/{name}.png')
    print(name, out.size)
