"""Bleed each UV island's edge colour out into the black padding around it (edge padding).

The HAIRLINE Tanu atlas packs its islands on pure black. Where an island edge is sampled (and at every mip level),
that black bleeds in, which drew a dark jagged line round her face against the hair. Spreading the edge colours
outward a few pixels removes it everywhere.

python3 tools/avatar/pad_islands.py in.jpg out.jpg [pixels]
"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
grow = int(sys.argv[3]) if len(sys.argv) > 3 else 24
img = cv2.imread(src, cv2.IMREAD_COLOR).astype(np.float32)
filled = (img.sum(axis=2) > 12).astype(np.float32)
# shrink the islands by a pixel first: JPEG leaves a dark fringe right at the edge
filled = cv2.erode(filled, np.ones((3, 3), np.uint8))
out = img * filled[..., None]
k = np.ones((3, 3), np.float32)
for _ in range(grow):
    s = cv2.filter2D(out, -1, k, borderType=cv2.BORDER_CONSTANT)
    c = cv2.filter2D(filled, -1, k, borderType=cv2.BORDER_CONSTANT)
    new = (filled == 0) & (c > 0)
    out[new] = s[new] / c[new][:, None]
    filled[new] = 1
res = np.where(filled[..., None] > 0, out, img)
cv2.imwrite(dst, np.clip(res, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])
print(dst)
