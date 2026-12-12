"""Shift a skin texture to a warm brown tone while keeping its detail (pores, freckles, lips, brows).

Works in linear light: every pixel is scaled per channel by target/mean, where mean is the texture's own
average skin colour (bright pixels only, so brows and lashes don't skew it).

python3 -I tools/avatar/skin_tone.py in.png out.png R G B     (target average skin colour, sRGB 0-255)
"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
target = np.array([float(x) for x in sys.argv[3:6]])[::-1] / 255.0  # BGR
img = cv2.imread(src, cv2.IMREAD_UNCHANGED)
alpha = img[..., 3:] if img.shape[2] == 4 else None
bgr = img[..., :3].astype(np.float32) / 255.0
lin = np.where(bgr <= 0.04045, bgr / 12.92, ((bgr + 0.055) / 1.055) ** 2.4)
lum = lin.mean(axis=2)
skin = lum > np.percentile(lum, 40)
mean = lin[skin].mean(axis=0)
tl = np.where(target <= 0.04045, target / 12.92, ((target + 0.055) / 1.055) ** 2.4)
out = np.clip(lin * (tl / mean), 0, 1)
srgb = np.where(out <= 0.0031308, out * 12.92, 1.055 * out ** (1 / 2.4) - 0.055)
res = (srgb * 255 + 0.5).astype(np.uint8)
if alpha is not None:
    res = np.concatenate([res, alpha], axis=2)
cv2.imwrite(dst, res)
print(dst, 'mean was', (mean ** (1 / 2.4) * 255).round()[::-1])
