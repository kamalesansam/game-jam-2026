"""Builds the intro's pictures (public/intro) from the cut-outs and the backdrops.

Inputs, none of them in git (assets-src is ignored):
  CUT   the cut-out stickers as PNGs with alpha: the Gemini sheets (people.py for the leads and the falling things,
        fx.py for the effects on black), the ChatGPT sheets (split.py), the HAIRLINE pack's prop studies with the
        background taken off by rembg (cut_pack.py), and the glass cut from the pane (derive.py)
  MAPS  the HAIRLINE reference pack's Maps folder (environment views)
Run: python3 tools/intro/build.py <CUT> <MAPS>, then python3 tools/intro/stage.py to set the scenes (src/intro/worlds.js)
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

def sticker(name, out=None, max_side=1000, fade_bottom=0.0, dim=1.0, q=86, square=False, grow=1.0, panes=(), trim=0):
    im = Image.open(os.path.join(CUT, name + '.png')).convert('RGBA')
    im = im.crop(im.getbbox())
    if trim:
        # the studio's light grey clings to hair as a pale rim: the cut-out's edge is taken in a pixel
        im.putalpha(im.getchannel('A').filter(ImageFilter.MinFilter(2 * trim + 1)).filter(ImageFilter.GaussianBlur(0.6)))
    for x0, y0, x1, y1 in panes:
        # glass to be flown through: taken out of the picture, so the next world shows in it
        im.paste((0, 0, 0, 0), (round(x0 * im.width), round(y0 * im.height), round(x1 * im.width), round(y1 * im.height)))
    if grow > 1:
        # a figure cut from a sheet that held two is small: enlarged and gently sharpened, so it can stand large in a scene
        im = im.resize((round(im.width * grow), round(im.height * grow)), Image.LANCZOS)
        rgb = im.convert('RGB').filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=2))
        im = Image.merge('RGBA', (*rgb.split(), im.getchannel('A')))
    if square and im.height > im.width:
        # the engine keeps a picture only as large as its width on screen needs; a tall thin one (a pin) would be kept
        # far too small, so it stands in the middle of a square, see-through canvas
        wide = Image.new('RGBA', (im.height, im.height), (0, 0, 0, 0))
        wide.paste(im, ((im.height - im.width) // 2, 0))
        im = wide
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

# the two leads, made with Gemini from the reference sheet (tools/intro/people.py cuts them out), calm and doing something:
# Sam keeping people back and Tanu down on one knee with her phone's torch on the skywalk; the two of them standing, at the end
for n in ('sam-guard', 'tanu-kneel'):
    sticker(n, q=88, grow=1.6, trim=1)
for n in ('sam-stand', 'tanu-stand'):   # tall and thin: on a square canvas, see sticker()
    sticker(n, q=88, grow=1.6, square=True, trim=1)
# and the two of them at work in the three rooms between: Sam carrying the steel jug off the counter and Tanu with the
# strip's plug pulled, in the kitchen; Sam holding the loose rail up and Tanu lighting it with her torch, in the gym;
# Sam bringing the ice bucket and Tanu reading her phone, in the penthouse
sticker('sam-rail', q=88, grow=1.6, trim=1)
for n in ('sam-jug', 'tanu-plug', 'tanu-torch', 'sam-bucket', 'tanu-phone'):
    sticker(n, q=88, grow=1.6, square=True, trim=1)
# the pictures with a way through them: the pane, the lift, a barbell collar, the terrace door
sticker('glass'); sticker('lift')
for n in ('collar', 'clock'):
    sticker(n, max_side=640, q=84)
# the terrace door's two panes (measured on the study): the frame and the bar between them stay
sticker('terrace-door', max_side=640, q=84, panes=((31 / 450, 31 / 508, 213 / 450, 475 / 508), (233 / 450, 30 / 508, 418 / 450, 476 / 508)))
# what is coming down in each room (Gemini), and props: the ChatGPT sheet, then the HAIRLINE pack's studies for each room
for n in ('rack-falling', 'rail-falling', 'lamp-torn',
          'umbrella', 'sign', 'bolts', 'pebble', 'spool', 'tangle',
          # skywalk
          'arch', 'linear-lamp', 'handrail', 'bolt-cover', 'exit-light',
          # kitchen
          'rack', 'espresso-machine', 'toaster', 'copper-pot', 'skillet', 'power-strip', 'iced-glass', 'spice-jar',
          'steel-tray', 'closed-roll', 'steam-pipe', 'island',
          # gym
          'weight-stack', 'treadmill', 'spot-rail', 'platform', 'barbell', 'medicine-ball', 'shaker', 'flask', 'phone',
          'dumbbell-rack', 'speaker',
          # penthouse
          'sofa', 'bar-stool', 'glass-bar', 'sprinkler', 'smoke-sensor', 'winch', 'compact-steamer',
          'notebook', 'steel-coaster', 'roof-bay'):
    sticker(n, max_side=520, q=82)
for n in ('cotter-pin', 'rack-peg', 'bottle'):
    sticker(n, max_side=520, q=82, square=True)
# sparks, steam, breaking glass and water, photographed on black (tools/intro/fx.py), and glass cut from the pane (derive.py)
for n in ('fx-sparks', 'fx-steam', 'fx-glass', 'fx-water'):
    sticker(n, max_side=640, q=80)
for n in ('shard-1', 'shard-2', 'shard-3', 'shard-4', 'shard-6', 'shard-7', 'shard-8'):
    sticker(n, max_side=320, q=84)
backdrop('00 Glass Skywalk/07 - Environment view 4.png', 'skywalk')
backdrop('01 Midnight Kitchen/08 - Environment view 5.png', 'kitchen')
backdrop('02 Midnight Gym/09 - Environment view 6.png', 'gym', dark=0.7)
backdrop('03 Glass Penthouse/10 - Environment view 7.png', 'penthouse')
# the last world: the penthouse's glass roof and the moon over the two leads
backdrop('03 Glass Penthouse/08 - Environment view 5.png', 'dome', dark=0.6, blur=20)
near('03 Glass Penthouse/08 - Environment view 5.png', 'dome-near', feather=0.1, dark=0.92)
