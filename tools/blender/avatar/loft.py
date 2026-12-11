"""Step 1 (model): turn a reference turnaround into a solid body.

Reads the front and side sheets of one character, traces their silhouettes, and lofts a volume whose
front outline matches the front sheet and whose depth matches the side sheet. Writes <out>/<id>.obj
(metres, Z up, facing -Y) and <out>/<id>.json with the numbers the Blender steps need to line the
sheets up on the mesh again.

Run:  python3 tools/blender/avatar/loft.py <character sheet folder> <out folder> <id> <height in metres>
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
from skimage import measure
import skirt as skirtlib          # [coat] skirt-like garments: shell, hem, legs inside

SRC, OUT, ID, H = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4])
N = 460                      # rows of voxels over the figure's height
VOX = H / N
VIEWS = {"front": "01 - Front.png", "left": "02 - Facing left.png", "back": "03 - Back.png", "right": "04 - Facing right.png"}


def load(name):
    im = np.asarray(Image.open(os.path.join(SRC, name)).convert("RGB")).astype(np.float32)
    bg = np.median(np.concatenate([im[:8].reshape(-1, 3), im[-8:].reshape(-1, 3)]), axis=0)
    # BGTHR: how different from the backdrop a pixel must be to count as figure (lower it for cloth close to the
    # backdrop's grey, as on Claire's blazer); local texture also counts, since the backdrop is flat
    thr = float(os.environ.get("BGTHR", "26"))
    diff = np.abs(im - bg).max(axis=2)
    tex = ndi.generic_filter(im.mean(axis=2), np.std, size=5) if os.environ.get("BGTHR") else 0
    mask = (diff > thr) | (tex > 2.5)
    if os.environ.get("BGTHR"):
        mask = ndi.binary_closing(mask, iterations=3)
        mask = ndi.binary_fill_holes(mask)
    mask = ndi.binary_opening(mask, iterations=1)
    lab, n = ndi.label(mask)
    if n > 1:
        sizes = ndi.sum(mask, lab, range(1, n + 1))
        mask = lab == (1 + int(np.argmax(sizes)))
    mask = ndi.binary_fill_holes(mask) if name != VIEWS["front"] and name != VIEWS["back"] else mask
    rows = np.where(mask.any(axis=1))[0]
    return im, mask, int(rows[0]), int(rows[-1])


def rescale(mask, top, bot):
    """Crop to the figure's height and resample so one row is one voxel."""
    crop = mask[top:bot + 1]
    s = N / crop.shape[0]
    w = max(1, int(round(crop.shape[1] * s)))
    out = np.asarray(Image.fromarray((crop * 255).astype(np.uint8)).resize((w, N), Image.BILINEAR)) > 127
    return out, s


def runs(row):
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


meta = {"id": ID, "height": H, "views": {}}
raw = {k: load(v) for k, v in VIEWS.items()}
# >>> props (headphones): measure a worn prop on the sheets, then take it out of the paint and the outline
import sheet_props
raw, meta["props"] = sheet_props.remove_props(ID, raw)
# <<< props
M = {}
for k, (im, mask, top, bot) in raw.items():
    M[k], s = rescale(mask, top, bot)
    meta["views"][k] = {"file": VIEWS[k], "top": top, "bottom": bot, "px_per_m": (bot - top + 1) / H, "width": im.shape[1], "height": im.shape[0]}

front, side = M["front"], M["left"]
# centre column of the front view: middle of the neck, the narrowest rows near the top fifth
widths = front.sum(axis=1)
neck = int(np.argmin(np.where((np.arange(N) > N * 0.10) & (np.arange(N) < N * 0.22), widths, 1e9)))
r = runs(front[neck])
cx = 0.5 * (r[0][0] + r[-1][1])
# centre of the side view: middle of the torso's depth
tors = side[int(N * 0.25):int(N * 0.45)]
cols = np.where(tors.any(axis=0))[0]
cy = 0.5 * (cols[0] + cols[-1])
meta["front_cx_vox"], meta["side_cy_vox"], meta["vox"] = float(cx), float(cy), VOX
for k in ("front", "back", "left", "right"):
    im, mask, top, bot = raw[k]
    s = N / (bot - top + 1)
    if k == "front":
        c = cx / s
    elif k == "left":
        c = cy / s
    else:
        # line the other views up by the centre of their own torso rows
        mm = mask[top + int((bot - top) * 0.25):top + int((bot - top) * 0.45)]
        cc = np.where(mm.any(axis=0))[0]
        if k == "back":
            rr = runs(mask[top + int(neck / s)])
            c = 0.5 * (rr[0][0] + rr[-1][1])
        else:
            c = 0.5 * (cc[0] + cc[-1])
    meta["views"][k]["centre_px"] = float(c)

# volume: x across, y depth (front is -y), z up
X = int(front.shape[1] + 24)
Y = int(side.shape[1] + 24)
xo, yo = 12, 12
field = np.zeros((N + 16, Y, X), np.float32)       # z, y, x
xs = np.arange(X)[None, :] - xo
ys = np.arange(Y)[:, None] - yo
# depth of the figure at each height, from the side view, smoothed so single rows don't leave ridges
has = side.any(axis=1)
y0s = np.array([np.where(r)[0][0] if r.any() else 0 for r in side], np.float32)
y1s = np.array([np.where(r)[0][-1] + 1 if r.any() else 0 for r in side], np.float32)
y0f = ndi.gaussian_filter1d(ndi.median_filter(y0s, 9), 2.5)
y1f = ndi.gaussian_filter1d(ndi.median_filter(y1s, 9), 2.5)
# the face keeps its profile: the base head uses a heavily smoothed front line, the nose and brow ride on top
y0base = ndi.gaussian_filter1d(ndi.median_filter(y0s, 25), 6)
frontm = ndi.gaussian_filter(front.astype(np.float32), 1.2) > 0.5
arm_cy = cy


def is_arm_run(a, b, hgt):
    inner = min(abs(a - cx), abs(b - cx))
    return (not (a <= cx <= b)) and hgt > 0.38 and inner * VOX > 0.12


# where each arm leaves the body, and how wide the torso is there
T = {}
for sgn in (-1, 1):
    for z in range(int(N * 0.12), int(N * 0.6)):
        rs = runs(frontm[z])
        arms = [(a, b) for a, b in rs if is_arm_run(a, b, (N - z) / N) and (0.5 * (a + b) - cx) * sgn > 0]
        cen = [(a, b) for a, b in rs if a <= cx <= b]
        if arms and cen:
            ws = []
            for zz in range(z, min(N, z + 8)):
                cc = [(a, b) for a, b in runs(frontm[zz]) if a <= cx <= b]
                if cc:
                    ws.append((cc[0][1] - cx) if sgn > 0 else (cx - cc[0][0]))
            T[sgn] = (z, float(np.median(ws)) * 1.04)
            break
meta["armpit_rows"] = {str(k): v[0] for k, v in T.items()}


def blob(z, mid, w, yc, d, p):
    v = 1.0 - (np.abs((xs - mid) / (w / 2)) ** p + np.abs((ys - yc) / (d / 2)) ** p)
    field[z + 8] = np.maximum(field[z + 8], np.clip(v * 4, -1, 1) * 0.5 + 0.5)


neck_row = neck
# [coat] a skirt (coat skirt, apron) is found once, then built as a shell with the hips and legs inside it.
# NOSKIRT=1 switches this off and gives the old solid block.
SK = None if os.environ.get("NOSKIRT") else skirtlib.find_skirt(
    front, frontm, side, cx, N, VOX, runs, is_arm_run,
    front_rgb=skirtlib.resample_like_mask(raw["front"][0], raw["front"][2], raw["front"][3], N),
    crotch_row=N - 0.5625 * (N - neck))             # 0.5625: hip joint over neck height on the stand-in skeleton
if SK is not None and not SK.open and not os.environ.get("CLOSEDSKIRT"):
    # a closed skirt (Grace's apron) nests the legs inside a shell, and bone heat then gives up on the whole
    # body; the plain loft already reads well for those, so only open coats get the shell
    print("SKIRT closed: using the plain loft (set CLOSEDSKIRT=1 to build the shell anyway)")
    SK = None
for z in range(N):
    hgt = (N - z) / N
    if not has[z]:
        continue
    y0, y1 = y0f[z], y1f[z]
    head = z < neck_row
    if head:
        y0 = y0base[z]
    if SK and SK.owns(z):                           # [coat] hips and legs under a skirt come from skirt.py
        SK.draw_inner(z, blob)
    for a, b in runs(frontm[z]):
        if b - a < 2:
            continue
        w = b - a
        mid = 0.5 * (a + b)
        central = a <= cx <= b
        if is_arm_run(a, b, hgt):
            blob(z, mid, w, arm_cy, min(w * 0.72, 0.13 / VOX), 2.0)
            continue
        if SK and SK.owns(z):                       # [coat] only the arms are traced row by row here
            continue
        d, yc = y1 - y0, 0.5 * (y0 + y1)
        if central and not head:
            # above the armpit the arm is fused to the body in the outline: split it off so the
            # shoulder gets an arm's depth, not the chest's
            lo, hi = a, b
            for sgn in (-1, 1):
                if sgn in T and z < T[sgn][0] + 2:
                    t = T[sgn][1]
                    if sgn > 0 and b - cx > t + 3:
                        hi = cx + t
                        ww = 2 * (b - hi)
                        blob(z, hi, ww, arm_cy, min(max(ww * 0.4, 0.085 / VOX), 0.13 / VOX), 2.0)
                    if sgn < 0 and cx - a > t + 3:
                        lo = cx - t
                        ww = 2 * (lo - a)
                        blob(z, lo, ww, arm_cy, min(max(ww * 0.4, 0.085 / VOX), 0.13 / VOX), 2.0)
            blob(z, 0.5 * (lo + hi), hi - lo, yc, d, 2.6 if 0.45 < hgt < 0.84 else 2.0)
        else:
            blob(z, mid, w, yc, d, 2.0)
    if head and y0base[z] - y0s[z] > 1.0 and frontm[z].any():
        # nose, brow, lips: a narrow ridge down the middle that follows the real profile
        pro = y0base[z] - y0s[z]
        blob(z, cx, 0.05 / VOX, y0base[z] + 3 - pro * 0.45, pro * 0.9 + 6, 2.0)

# >>> props (headphones): cut the seat for the real prop, and store where it goes in the json
sheet_props.carve_field(ID, field, meta, xo, yo)
# <<< props
field = ndi.gaussian_filter(field, sigma=(2.4, 1.3, 1.3))
if SK:                                              # [coat] the skirt's cloth, added after the blur so its hem stays crisp
    field = np.maximum(field, SK.shell_field(field.shape, xo, yo, 8))
    meta["skirt"] = SK.meta(cy, N, VOX)
verts, faces, _, _ = measure.marching_cubes(field, level=0.5)
# to metres: z index -> height, flip so row 0 is the top
vz = (N + 8 - verts[:, 0]) * VOX
vy = (verts[:, 1] - yo - cy) * VOX          # side image: right is the back, so +y is back
vx = (verts[:, 2] - xo - cx) * VOX
os.makedirs(OUT, exist_ok=True)
# limb centre lines from the front view, in metres, for fitting the skeleton
limbs = {"arm_l": [], "arm_r": [], "leg_l": [], "leg_r": []}
for z in range(N):
    hgt = (N - z) / N
    for a, b in runs(front[z]):
        if b - a < 2 or a <= cx <= b:
            continue
        inner = min(abs(a - cx), abs(b - cx))
        kind = "arm" if (hgt > 0.38 and inner * VOX > 0.12) else "leg"
        mid = 0.5 * (a + b)
        limbs[kind + ("_l" if mid > cx else "_r")].append([round((mid - cx) * VOX, 4), round(hgt * H, 4), round((b - a) * VOX, 4)])
meta["limbs"] = limbs
meta["neck_z"] = (N - neck) / N * H
# sheets with the grey backdrop replaced by the nearest figure colour, so projection never picks up grey
for k, (im, mask, top, bot) in raw.items():
    core = ndi.binary_erosion(mask, iterations=2)
    idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
    filled = Image.fromarray(im[idx[0], idx[1]].astype(np.uint8))
    # the sheets are small: double them and sharpen, so the projected texture holds an edge
    big = filled.resize((filled.width * 2, filled.height * 2), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2.2, percent=90, threshold=2))
    big.save(os.path.join(OUT, f"{ID}_{k}.png"))
with open(os.path.join(OUT, ID + ".obj"), "w") as f:
    for x, y, z in zip(vx, vy, vz):
        f.write(f"v {x:.5f} {y:.5f} {z:.5f}\n")
    for a, b, c in faces + 1:
        f.write(f"f {a} {c} {b}\n")
json.dump(meta, open(os.path.join(OUT, ID + ".json"), "w"), indent=1)
print("LOFT", ID, len(verts), "verts", len(faces), "tris", "x", vx.min().round(3), vx.max().round(3), "y", vy.min().round(3), vy.max().round(3), "z", vz.min().round(3), vz.max().round(3))
