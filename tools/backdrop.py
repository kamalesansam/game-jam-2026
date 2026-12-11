"""Cut the view outside a room's window from a photographed 360 degree panorama (an HDRI).
The game shows the result on a flat plane behind the window, so this makes a flat, perspective picture.

Usage:
  python3 tools/backdrop.py <panorama.hdr> <out.jpg> [--yaw 54] [--fov 120] [--size 3072x1242] [--exposure 2.0] [--pitch 0]

  --yaw       which way the window looks into the panorama, in degrees
  --fov       how wide the picture is, in degrees (it is centred on the window)
  --exposure  stops of exposure added before the tone curve
Needs numpy and opencv (pip install numpy opencv-python).
"""
import argparse, math, os, sys
import numpy as np
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2


def cut(pano, yaw_deg, fov_deg, w, h, pitch_deg=0.0):
    """Perspective view of an equirectangular picture. x is right, y is out of the window, z is up (Blender axes)."""
    H, W = pano.shape[:2]
    half = math.tan(math.radians(fov_deg) / 2)
    xs = (np.arange(w) + 0.5) / w * 2 - 1
    zs = 1 - (np.arange(h) + 0.5) / h * 2
    X, Z = np.meshgrid(xs * half, zs * half * h / w)
    Y = np.ones_like(X)
    if pitch_deg:
        p = math.radians(pitch_deg)
        Y, Z = Y * math.cos(p) - Z * math.sin(p), Y * math.sin(p) + Z * math.cos(p)
    t = math.radians(yaw_deg)                       # the same turn Blender's Mapping node makes about Z
    xr = X * math.cos(t) - Y * math.sin(t)
    yr = X * math.sin(t) + Y * math.cos(t)
    u = np.arctan2(yr, -xr) / (2 * math.pi) + 0.5   # Blender's equirectangular convention
    v = np.arctan2(Z, np.hypot(xr, yr)) / math.pi + 0.5
    wide = np.concatenate([pano, pano[:, :8]], axis=1)   # so the seam at the back interpolates
    mx = (u % 1.0) * W - 0.5
    my = (1 - v) * H - 0.5
    mx = np.where(mx < 0, mx + W, mx).astype(np.float32)
    return cv2.remap(wide, mx, my.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def tone(img, stops):
    """Night street to screen: lift the exposure, roll the lamps off softly, keep the blacks black."""
    x = img * (2.0 ** stops)
    x = x / (1 + x * 0.6)          # shoulder: lamps stay coloured instead of clipping to white
    x = np.clip(x, 0, None)
    x = np.where(x < 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-6), 1 / 2.4) - 0.055)
    return np.clip(x, 0, 1)


def split_tone(img, shadows=(0.72, 0.88, 1.18), mid=0.35):
    """Cool the shadows and leave the lamps warm: the blue and copper of a wet night. img is linear, blue first."""
    lum = img[:, :, 0] * 0.11 + img[:, :, 1] * 0.59 + img[:, :, 2] * 0.3
    k = np.clip(lum / mid, 0, 1)[:, :, None] ** 0.7
    cool = np.array([shadows[2], shadows[1], shadows[0]], dtype=np.float32)
    return img * (cool * (1 - k) + k)


def wet_ground(img, horizon=0.5, strength=0.55, darken=0.6):
    """Rain on stone: the paving goes dark and every lamp above the horizon leaves a long streak below it.
    A flat wet street mirrors the scene about the horizon, so the streaks are the upper half, flipped and smeared.
    Streaks are kept off anything already bright (shop windows, lit walls), which is not paving."""
    h, w = img.shape[:2]
    h0 = int(h * horizon)
    n = h - h0
    top = img[max(0, h0 - n):h0][::-1]                         # the rows above the horizon, nearest first
    if top.shape[0] < n:
        top = np.concatenate([top, np.zeros((n - top.shape[0], w, 3), np.float32)], axis=0)
    lamps = np.minimum(top, 6.0)                                # very hot pixels would smear into slabs
    streak = cv2.GaussianBlur(lamps, (0, 0), sigmaX=max(1.0, w / 900), sigmaY=h / 22)
    streak = cv2.GaussianBlur(streak, (0, 0), sigmaX=max(1.0, w / 500), sigmaY=h / 60)
    y = np.linspace(0, 1, n, dtype=np.float32)[:, None, None]  # 0 at the horizon, 1 at the bottom edge
    start = np.clip((y - 0.04) / 0.14, 0, 1) ** 1.5             # paving starts a little under the horizon, softly
    fresnel = strength * (1.0 - 0.75 * y)                       # a wet street mirrors most at a grazing angle
    below = img[h0:]
    lum = below[:, :, 0:1] * 0.11 + below[:, :, 1:2] * 0.59 + below[:, :, 2:3] * 0.3
    paving = 1.0 - np.clip((lum - 0.35) / 0.9, 0, 1)            # bright things are not wet stone
    paving = cv2.GaussianBlur(paving, (0, 0), sigmaX=3, sigmaY=3)[:, :, None]
    k = start * paving
    out = img.copy()
    out[h0:] = below * (1.0 - (1.0 - darken) * k) + streak * fresnel * k
    return out


def fade(img, left=0.07, right=0.07, bottom=0.16, top=0.0):
    """Fade the edges to black, so the picture ends in darkness instead of a hard edge."""
    h, w = img.shape[:2]
    ramp = lambda n, f, rev=False: (np.clip(np.arange(n) / max(1, n * f), 0, 1) ** 1.5 if f > 0 else np.ones(n))
    mx = ramp(w, left) * ramp(w, right)[::-1]
    my = ramp(h, top) * ramp(h, bottom)[::-1]
    return img * mx[None, :, None] * my[:, None, None]


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('pano'); ap.add_argument('out')
    ap.add_argument('--yaw', type=float, default=0.0)
    ap.add_argument('--pitch', type=float, default=0.0)
    ap.add_argument('--fov', type=float, default=120.0)
    ap.add_argument('--size', default='3072x1242')
    ap.add_argument('--exposure', type=float, default=2.0)
    ap.add_argument('--grade', default='1,1,1', help='tint for the whole picture, r,g,b')
    ap.add_argument('--nofade', action='store_true')
    ap.add_argument('--wet', type=float, default=0.55, help='how strongly the street mirrors the lamps, 0 for a dry street')
    ap.add_argument('--warm', action='store_true', help='keep the photograph\'s own colour, without the cool shadows')
    a = ap.parse_args()
    w, h = (int(n) for n in a.size.split('x'))
    pano = cv2.imread(a.pano, cv2.IMREAD_UNCHANGED)
    if pano is None:
        sys.exit('could not read ' + a.pano)
    pano = pano[:, :, :3].astype(np.float32)
    view = cut(pano, a.yaw, a.fov, w, h, a.pitch)
    r, g, b = (float(n) for n in a.grade.split(','))
    view = view * np.array([b, g, r], dtype=np.float32)   # opencv keeps blue first
    if a.wet > 0:
        view = wet_ground(view, strength=a.wet)
    if not a.warm:
        view = split_tone(view)
    out = tone(view, a.exposure)
    if not a.nofade:
        out = fade(out)
    cv2.imwrite(a.out, (out * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
    print('WROTE', a.out, w, 'x', h, round(os.path.getsize(a.out) / 1e3), 'KB')
