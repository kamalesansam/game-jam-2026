"""Take the chin tuft off the HAIRLINE Sam's face texture (MakeHuman young male skin, CC0).

The tuft is painted into the skin atlas as a dark oval under the lower lip. This finds the pixels in that box that are
clearly darker than the skin around them, paints them over from the skin around them (OpenCV inpaint), then lays the
skin's own fine grain back on so the patch does not read as a smooth spot.

python3 tools/avatar/sam_shave.py in.jpg out.jpg
"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
img = cv2.imread(src, cv2.IMREAD_COLOR)
H, W = img.shape[:2]
s = W / 2048.0
# the chin box on a 2048 atlas (face turned on its side: the chin is to the right of the mouth)
x0, y0, x1, y1 = [int(v * s) for v in (1860, 960, 1990, 1130)]
box = img[y0:y1, x0:x1].astype(np.float32)
lum = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY).astype(np.float32)
around = cv2.medianBlur(cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY), 61).astype(np.float32)
mask = ((around - lum) > 10).astype(np.uint8) * 255
mask = cv2.dilate(mask, np.ones((9, 9), np.uint8))
full = np.zeros((H, W), np.uint8)
full[y0:y1, x0:x1] = mask
out = cv2.inpaint(img, full, 12, cv2.INPAINT_TELEA)
# give back the skin grain: high-pass of a clean patch of cheek just above the box, tiled over the mask
grain_src = img[y0 - (y1 - y0) - 10:y0 - 10, x0:x1].astype(np.float32)
grain = grain_src - cv2.GaussianBlur(grain_src, (0, 0), 3)
soft = cv2.GaussianBlur(full.astype(np.float32) / 255.0, (0, 0), 4)[..., None]
o = out.astype(np.float32)
o[y0:y1, x0:x1] += grain * soft[y0:y1, x0:x1]
out = np.clip(o, 0, 255).astype(np.uint8)
# feather the edge of the inpaint into the original
blend = soft
res = (out.astype(np.float32) * blend + img.astype(np.float32) * (1 - blend)).astype(np.uint8)
cv2.imwrite(dst, res, [cv2.IMWRITE_JPEG_QUALITY, 92])
print('painted out', int(mask.sum() / 255), 'pixels')
