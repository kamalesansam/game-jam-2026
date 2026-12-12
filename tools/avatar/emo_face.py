"""Emo make-up on the Cat Girl head texture (CC layout, 2048): the purple lid shadow becomes black smoky liner with
small wings, a smudged lower lash line, darker brows, and the red lips become a muted berry.
python3 -I tools/avatar/emo_face.py in.png out.png"""
import sys, numpy as np, cv2
src, dst = sys.argv[1], sys.argv[2]
im = cv2.imread(src, cv2.IMREAD_UNCHANGED); a = im[..., 3:] if im.shape[2] == 4 else None
bgr = im[..., :3].astype(np.float32); S = im.shape[0] / 2048
hsv = cv2.cvtColor(im[..., :3], cv2.COLOR_BGR2HSV).astype(np.float32)
purple = ((hsv[..., 0] > 120) & (hsv[..., 0] < 170) & (hsv[..., 1] > 50)).astype(np.float32)
cheek = purple.copy(); cheek[int(600 * S):int(800 * S)] = 0   # stray purple blush on the cheeks -> skin
if cheek.any():
    ck = cv2.dilate(cheek, np.ones((7, 7))).astype(np.uint8)
    bgr = cv2.inpaint(np.clip(bgr, 0, 255).astype(np.uint8), ck, 9, cv2.INPAINT_TELEA).astype(np.float32)
purple[:int(600 * S)] = 0; purple[int(800 * S):] = 0
m = np.zeros(purple.shape, np.float32)
m = np.maximum(m, cv2.GaussianBlur(cv2.dilate(purple, np.ones((5, 5))), (0, 0), 4 * S))
for (ox, oy, d) in [(785, 742, -1), (1262, 742, 1)]:   # wings from the outer corners, out and up
    pts = np.int32(np.array([[ox, oy - 14], [ox + d * 48, oy - 30], [ox, oy + 4]]) * S)
    w = np.zeros_like(m); cv2.fillConvexPoly(w, pts, 1.0, cv2.LINE_AA); m = np.maximum(m, cv2.GaussianBlur(w, (0, 0), 1.5 * S))
for (x0, x1) in [(800, 905), (1140, 1250)]:          # lower lash line smudge
    l = np.zeros_like(m); cv2.line(l, (int(x0 * S), int(754 * S)), (int(x1 * S), int(752 * S)), 1.0, int(6 * S), cv2.LINE_AA)
    m = np.maximum(m, cv2.GaussianBlur(l, (0, 0), 3 * S) * 0.75)
halo = np.clip(cv2.GaussianBlur(cv2.dilate(m, np.ones((int(15 * S), int(15 * S)))), (0, 0), 14 * S) * 1.1, 0, 0.8)     # smoky fall-off
k = np.clip(np.maximum(m * 0.95, halo), 0, 1)[..., None]
ink = np.array([22, 18, 20], np.float32)
bgr = bgr * (1 - k) + ink * k
# brows: darken the hair-like strokes
lum = bgr.mean(2); bl = cv2.GaussianBlur(lum, (0, 0), 6 * S)
brow = np.zeros_like(lum); brow[int(625 * S):int(705 * S), int(720 * S):int(1330 * S)] = 1; brow = cv2.GaussianBlur(brow, (0, 0), 6 * S)
stroke = np.clip((bl - lum) / 12, 0, 1) * brow
bgr = bgr * (1 - 0.6 * stroke[..., None]) + np.array([20, 22, 28], np.float32) * 0.6 * stroke[..., None]
# lips: red -> muted berry, keeping their shading
red = (((hsv[..., 0] < 8) | (hsv[..., 0] > 172)) & (hsv[..., 1] > 110)).astype(np.float32)
red[:int(940 * S)] = 0; red[int(1120 * S):] = 0; red[:, :int(880 * S)] = 0; red[:, int(1170 * S):] = 0
rk = cv2.GaussianBlur(red, (0, 0), 2 * S)[..., None]
lv = bgr.mean(2, keepdims=True) / 140
berry = np.array([62, 48, 112], np.float32) * lv
bgr = bgr * (1 - rk * 0.85) + berry * rk * 0.85
out = np.clip(bgr, 0, 255).astype(np.uint8)
if a is not None: out = np.concatenate([out, a], 2)
cv2.imwrite(dst, out)
