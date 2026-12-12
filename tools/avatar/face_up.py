"""Lift Sky's face out of the atlas into its own texture at 4x: smooth upscale, edge-aware skin smoothing,
gentle sharpening of eyes/brows/lips, and the black atlas padding replaced by bled skin.
python3 -I tools/avatar/face_up.py atlas.jpg out.png x0 y0 x1 y1 [scale]
"""
import sys
import cv2
import numpy as np
src, dst = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = [int(v) for v in sys.argv[3:7]]
k = int(sys.argv[7]) if len(sys.argv) > 7 else 4
img = cv2.imread(src)
crop = img[y0:y1, x0:x1].astype(np.float32)
filled = (crop.sum(axis=2) > 18).astype(np.float32)
filled = cv2.erode(filled, np.ones((3, 3), np.uint8))
out = crop * filled[..., None]
kern = np.ones((3, 3), np.float32)
for _ in range(30):  # bleed island colours into the black gaps so no dark rim shows
    s = cv2.filter2D(out, -1, kern, borderType=cv2.BORDER_REPLICATE); c = cv2.filter2D(filled, -1, kern, borderType=cv2.BORDER_REPLICATE)
    new = (filled == 0) & (c > 0); out[new] = s[new] / c[new][:, None]; filled[new] = 1
up = cv2.resize(np.clip(out, 0, 255).astype(np.uint8), None, fx=k, fy=k, interpolation=cv2.INTER_LANCZOS4)
smooth = cv2.bilateralFilter(up, 9, 22, 7)
for _ in range(2):
    smooth = cv2.bilateralFilter(smooth, 9, 18, 7)
blur = cv2.GaussianBlur(smooth, (0, 0), 2.2)
sharp = cv2.addWeighted(smooth, 1.55, blur, -0.55, 0)
cv2.imwrite(dst, sharp, [cv2.IMWRITE_JPEG_QUALITY, 93])
print(dst, sharp.shape)
