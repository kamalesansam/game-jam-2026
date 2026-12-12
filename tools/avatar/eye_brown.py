"""Turn a green/hazel iris texture brown: coloured pixels get a warm brown hue and a little less brightness.
python3 -I tools/avatar/eye_brown.py in.png out.png
"""
import sys
import cv2
import numpy as np
img = cv2.imread(sys.argv[1], cv2.IMREAD_UNCHANGED)
bgr = img[..., :3]
hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
m = (hsv[..., 1] > 30) & (hsv[..., 0] > 15) & (hsv[..., 0] < 100)
hsv[..., 0][m] = 11
hsv[..., 1][m] = np.clip(hsv[..., 1][m] * 1.25, 0, 255)
hsv[..., 2][m] *= 0.62
out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
if img.shape[2] == 4:
    out = np.concatenate([out, img[..., 3:]], axis=2)
cv2.imwrite(sys.argv[2], out)
print(sys.argv[2], int(m.sum()), 'iris px')
