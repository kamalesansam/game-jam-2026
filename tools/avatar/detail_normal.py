"""Make a tangent-space detail normal map from a colour atlas, for the HAIRLINE leads, which ship without one.

Light catches the fine relief a colour map already shows (fabric weave, seams, folds, skin around the eyes and lips),
so the faces and clothes read as surfaces instead of paint. Only the fine detail is used (a band-pass of the
brightness), so large shading baked into the colour does not turn into fake bumps.

python3 tools/avatar/detail_normal.py colour.jpg normal.jpg [size] [strength] [x0 y0 x1 y1 ...]
(each box, in pixels of the input, is left flat: a face painted at low resolution only gets blotchy from relief)
"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
strength = float(sys.argv[4]) if len(sys.argv) > 4 else 2.2
img = cv2.imread(src, cv2.IMREAD_COLOR)
img = cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)
lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
k = size / 2048.0
h = cv2.GaussianBlur(lum, (0, 0), 0.8 * k) - cv2.GaussianBlur(lum, (0, 0), 6 * k)   # fine relief only
h = np.clip(h, -0.15, 0.15)
flat = [int(v) for v in sys.argv[5:]]
sx = size / cv2.imread(src, cv2.IMREAD_REDUCED_COLOR_8).shape[1] / 8
for i in range(0, len(flat) - 3, 4):
    x0, y0, x1, y1 = [int(v * sx) for v in flat[i:i + 4]]
    m = np.ones_like(h)
    m[y0:y1, x0:x1] = 0
    m = cv2.GaussianBlur(m, (0, 0), 4)
    h *= m
dx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) * strength
dy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) * strength
n = np.dstack([-dx, dy, np.ones_like(h)])            # glTF: +Y up in texture space (OpenGL convention)
n /= np.linalg.norm(n, axis=2, keepdims=True)
rgb = ((n * 0.5 + 0.5) * 255).astype(np.uint8)
cv2.imwrite(dst, cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])
print(dst, size)
