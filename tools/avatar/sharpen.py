"""Sharpen part of a texture: an unsharp mask plus a little local contrast, inside a box (or the whole picture).
Brings the eyes, brows and lips of the HAIRLINE faces forward without changing their colours.

python3 tools/avatar/sharpen.py in.jpg out.jpg [x0 y0 x1 y1] [amount] [contrast]   (box in pixels of the input;
contrast is the local-contrast clip limit, 0 for none)
"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
img = cv2.imread(src, cv2.IMREAD_COLOR)
H, W = img.shape[:2]
box = [int(v) for v in sys.argv[3:7]] if len(sys.argv) >= 7 else [0, 0, W, H]
amount = float(sys.argv[7]) if len(sys.argv) >= 8 else 0.8
clip = float(sys.argv[8]) if len(sys.argv) >= 9 else 1.6
x0, y0, x1, y1 = box
part = img[y0:y1, x0:x1]
lab = cv2.cvtColor(part, cv2.COLOR_BGR2LAB)
l = lab[:, :, 0]
if clip > 0:
    l = cv2.createCLAHE(clipLimit=clip, tileGridSize=(4, 4)).apply(l)
lf = l.astype(np.float32)
blur = cv2.GaussianBlur(lf, (0, 0), max(1.0, (x1 - x0) / 400))
lf = np.clip(lf + amount * (lf - blur), 0, 255)
lab[:, :, 0] = lf.astype(np.uint8)
out = img.copy()
new = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
# feather the box edge so no seam shows
m = np.zeros((y1 - y0, x1 - x0), np.float32)
e = max(4, (x1 - x0) // 20)
m[e:-e, e:-e] = 1
m = cv2.GaussianBlur(m, (0, 0), e / 2)[..., None]
out[y0:y1, x0:x1] = (new * m + part * (1 - m)).astype(np.uint8)
cv2.imwrite(dst, out, [cv2.IMWRITE_JPEG_QUALITY, 93])
print(dst)
