"""Builds the intro's pictures (public/intro) from the cut-outs and the backdrops.

Inputs, none of them in git (assets-src is ignored):
  CUT   the cut-out stickers as PNGs with alpha (ChatGPT sheets split by tools/intro/split.py,
        and the HAIRLINE pack's prop studies with the background taken off by rembg)
  MAPS  the HAIRLINE reference pack's Maps folder (environment views)
Run: python3 tools/intro/build.py <CUT> <MAPS>   (cut_pack.py makes the pack's cut-outs, split.py the ChatGPT ones)
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter

CUT, MAPS = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'intro')
os.makedirs(OUT, exist_ok=True)

def save(im, name, q=86):
    im.save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
    print(name, im.size, os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'kB')

def sticker(name, out=None, max_side=1000, fade_bottom=0.0, dim=1.0, q=86):
    im = Image.open(os.path.join(CUT, name + '.png')).convert('RGBA')
    im = im.crop(im.getbbox())
    if max(im.size) > max_side:
        s = max_side / max(im.size)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    a = np.array(im).astype(np.float32)
    if fade_bottom:  # a portrait cropped at the thigh: let its foot melt away instead of ending in a straight edge
        h = a.shape[0]; n = int(h * fade_bottom)
        ramp = np.ones(h, np.float32); ramp[h - n:] = np.linspace(1, 0, n) ** 1.5
        a[..., 3] *= ramp[:, None]
    if dim != 1.0:
        a[..., :3] *= dim
    save(Image.fromarray(a.clip(0, 255).astype(np.uint8)), out or name, q=q)

def backdrop(src, out, dark=0.78, edge=0.5, blur=0):
    im = Image.open(os.path.join(MAPS, src)).convert('RGB')
    if blur: im = im.filter(ImageFilter.GaussianBlur(blur))
    a = np.array(im).astype(np.float32)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    d = np.sqrt(((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2) / 1.414
    v = 1 - edge * np.clip((d - 0.25) / 0.75, 0, 1) ** 1.6   # darker toward the edges, lit in the middle
    a *= (dark * v)[..., None]
    save(Image.fromarray(a.clip(0, 255).astype(np.uint8)), out, q=80)

def near(src, out, feather=0.12, dark=0.9):
    """The last frame's room, sharp: the same picture as its backdrop, hung nearer so it fills the screen at rest.
    Its edges melt away, so that mid-flight, when it is still smaller than the screen, it has no visible border."""
    im = Image.open(os.path.join(MAPS, src)).convert('RGB')
    a = np.array(im).astype(np.float32) * dark
    h, w = a.shape[:2]
    fx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * feather), 0, 1)
    fy = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / (h * feather), 0, 1)
    al = (np.outer(fy, fx) ** 1.2) * 255
    save(Image.fromarray(np.dstack([a.clip(0, 255), al]).astype(np.uint8), 'RGBA'), out, q=82)

for n in ('sam-1', 'tanu-1', 'sam-2', 'tanu-2'):
    sticker(n)
for n in ('sam-3', 'tanu-3'):
    sticker(n, fade_bottom=0.16)
sticker('glass'); sticker('lift')
# props: the ChatGPT sheet, then the HAIRLINE pack's studies for each room
for n in ('umbrella', 'sign', 'bolts', 'pebble', 'spool', 'tangle', 'cable', 'scissors',
          # skywalk
          'arch', 'glazing-bay', 'facade', 'linear-lamp', 'handrail', 'floor-pane',
          'threshold-drain', 'west-threshold', 'skywalk-gasket', 'bolt-cover', 'rock',
          # kitchen
          'hood', 'bistro-shutter', 'alley-door', 'rack', 'espresso-machine', 'toaster', 'copper-pot', 'skillet',
          'power-strip', 'iced-glass', 'spice-jar', 'cutting-board', 'steel-tray', 'closed-roll', 'rack-peg',
          'steam-pipe', 'steam-lever', 'island',
          # gym
          'exit-light', 'ring-light', 'weight-stack', 'treadmill', 'spot-rail', 'platform', 'barbell', 'dumbbell-rack',
          'medicine-ball', 'shaker', 'flask', 'collar', 'cotter-pin', 'phone', 'speaker', 'speed-paddle', 'rubber-tile'):
    sticker(n, max_side=520, q=82)
backdrop('00 Glass Skywalk/07 - Environment view 4.png', 'skywalk')
backdrop('01 Midnight Kitchen/08 - Environment view 5.png', 'kitchen')
# far behind gym-near and out of focus, so the room is not seen twice
backdrop('02 Midnight Gym/09 - Environment view 6.png', 'gym', dark=0.6, blur=22)
near('02 Midnight Gym/09 - Environment view 6.png', 'gym-near')
