"""Calm Sky's painted hair: inside the hair's UV triangles, squash the grey-white highlight smears and warm the
paint toward her red-brown.
python3 -I tools/avatar/hair_shell.py atlas.jpg uvtris.json out.jpg
"""
import sys, json
import cv2
import numpy as np
src, tris, dst = sys.argv[1:4]
img = cv2.imread(src); h, w = img.shape[:2]
uv = np.array(json.load(open(tris)), np.float32).reshape(-1, 3, 2)
mask = np.zeros((h, w), np.uint8)
cv2.fillPoly(mask, list(np.round(uv * [w, h]).astype(np.int32)), 255)
mask = cv2.erode(mask, np.ones((3, 3), np.uint8))
f = img.astype(np.float32) / 255
lum = f.mean(axis=2, keepdims=True) + 1e-4
# squash the grey-white smears (the paint's highlights) and warm what is left toward red-brown
knee = 0.30
nl = np.where(lum < knee, lum, knee + (lum - knee) * 0.35)
col = f * (nl / lum)
grey = col.mean(axis=2, keepdims=True)
col = grey + (col - grey) * 1.1                      # a little more colour
col = col * np.array([0.85, 0.9, 1.0])              # BGR: toward red
soft = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 1.5)[..., None]
out = (f * (1 - soft) + col.clip(0, 1) * soft)
cv2.imwrite(dst, (out * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 92])
print(dst, int((mask > 0).sum()), 'px')
