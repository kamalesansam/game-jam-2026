#!/usr/bin/env python3
"""The lobby's Tanu: her right eye as her sheet draws it.

On her sheet (the HAIRLINE pack, Characters/Sky, the front view) both eyes look straight ahead: each iris sits in the
middle of its eye with white on both sides. On the model the eye on the viewer's right had lost the white on the nose
side (the sheet was enlarged before the model was built from it, and the enlarging closed that corner), so its iris
seemed to sit against the nose, and the two eyes did not look the same way. Measured against the sheet at the sheet's
own sharpness, that corner was the one place on the face that differed by more than a few shades.

What this does, and nothing else: the sheet's own right eye (lids, lashes, iris and both whites) is painted over the
model's, in the colour picture, where the sheet has it.
  - tools/glb/lobby_tanu_sheet_face.png is the sheet's face, cut from the pack's "01 - Front.png" as it is (96 by 96
    pixels: the sheet's head is that small). SHEET_FROM_HEAD lays it on the head, seen from straight ahead; it was
    fitted on the whole face (478 face points, then by the picture itself), so the eye lands where the sheet has it
    between the brow, the nose and the other eye.
  - The eye takes the tone of the skin round it on the model (TONE), so no patch shows, and is drawn a little crisper
    (CRISP), as the rest of her painted face is.
  - Only the head's own triangles that face forward are painted, through their own places in the picture, and the
    margin round each of those places is painted on with them, so no old colour shows at their edges.
  - The picture is a JPEG. Only its 16-pixel blocks under the eye are written again (jpegtran -drop, with the
    picture's own tables); every other block stays bit for bit as it was.
No vertex moves and the bump picture is not touched. The brow, the left eye, the nose, the lips and the jaw are not
touched either: they already are the sheet's.

    python3 tools/glb/lobby_tanu_eye.py public/home/lobby/avatars/tanu.glb

Run it on the file in place, any time after tools/glb/lobby_tanu_hems.mjs. It marks the picture as done (extras on the
image), and does nothing if run again. Needs numpy, scipy, opencv-python-headless, Pillow, and jpegtran from
libjpeg-turbo 2.1 or later on the PATH.
"""
import io, json, os, struct, subprocess, sys, tempfile
import numpy as np, cv2
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = os.path.join(HERE, 'lobby_tanu_sheet_face.png')
MARK = 'right eye from the Sky sheet, 1'
# sheet pixel (x, y; whole numbers are pixel centres) from a point on the head (X, Y, 1) in metres, seen from straight ahead
SHEET_FROM_HEAD = np.array([[452.280184, 0.232608, 41.003575], [-0.595191, -452.366291, 740.007906]])
# the right eye on the sheet: the outline of its opening, in sheet pixels
EYE = np.array([[54.19, 43.37], [54.71, 43.38], [55.92, 43.42], [57.84, 43.67], [60.12, 43.89], [62.39, 43.72], [63.97, 43.16], [65.03, 42.32],
                [65.89, 41.10], [65.43, 40.64], [64.79, 40.13], [63.53, 39.55], [61.50, 39.30], [59.01, 39.60], [56.62, 40.82], [54.98, 42.38]])
GROW, FEATHER = 5.1, 1.3       # millimetres: how far past the opening the sheet's eye is taken (lashes and lids), and how softly it ends
TONE = 18.0                    # millimetres: the eye takes the model's skin tone, averaged over this far round it
CRISP, CRISP_R = 1.2, 1.4      # the sheet's eye is drawn this much crisper, at this radius (millimetres): the model's face was sharpened too
MARGIN = 4                     # picture pixels round each painted place that are painted with it
PX = 4000.0                    # working canvas: pixels per metre

def read(path):
    b = bytearray(open(path, 'rb').read())
    jl = struct.unpack('<I', b[12:16])[0]
    return b, json.loads(bytes(b[20:20 + jl])), 20 + jl + 8

def view(b, j, bin0, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    dt = np.dtype({5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']])
    off = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], n), dtype=dt, buffer=b, offset=off, strides=(bv.get('byteStride') or dt.itemsize * n, dt.itemsize))

def blur(x, s): return cv2.GaussianBlur(x, (0, 0), s)

def bary(px, py, t):
    """weights of the three corners of triangle t (3 by 2) at the points (px, py); they run past 0..1 outside it"""
    (ax, ay), (bx, by), (cx, cy) = t
    area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area
    w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area
    return w0, w1, 1 - w0 - w1, area

def seg_dist(px, py, a, b):
    d = b - a; L = float(d @ d)
    t = np.clip(((px - a[0]) * d[0] + (py - a[1]) * d[1]) / L, 0, 1) if L > 0 else 0 * px
    return np.hypot(px - (a[0] + t * d[0]), py - (a[1] + t * d[1]))

def main(path):
    b, j, bin0 = read(path)
    mesh = next(m for m in j['meshes'] if m.get('name') == 'tanu'); prims = mesh['primitives']; att = prims[0]['attributes']
    mat = j['materials'][prims[0]['material']]
    img_i = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; img = j['images'][img_i]
    if img.get('extras', {}).get('lobbyEye') == MARK:
        print('already done: the picture carries the mark'); return
    P = np.array(view(b, j, bin0, att['POSITION'])); UV = np.array(view(b, j, bin0, att['TEXCOORD_0']))
    I = np.concatenate([np.array(view(b, j, bin0, p['indices'])).reshape(-1, 3) for p in prims]).astype(np.int64)
    bv = j['bufferViews'][img['bufferView']]; o = bin0 + bv.get('byteOffset', 0); jpg = bytes(b[o:o + bv['byteLength']])
    src = Image.open(io.BytesIO(jpg)); assert src.format == 'JPEG' and src.mode == 'RGB', 'the colour picture must be an RGB JPEG'
    tex = np.asarray(src).astype(np.float32); th, tw = tex.shape[:2]                      # RGB

    # the head: the piece of the mesh (vertices split along texture seams joined by position) that owns the tip of the nose
    _, inv = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
    W = inv[I]; nv = inv.max() + 1
    r = np.concatenate([W[:, 0], W[:, 1], W[:, 2]]); c = np.concatenate([W[:, 1], W[:, 2], W[:, 0]])
    _, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(nv, nv)), directed=False)
    piece = lab[inv]
    mid = (np.abs(P[:, 0]) < 0.015) & (P[:, 1] > 1.49) & (P[:, 1] < 1.53)
    head = int(piece[np.where(mid)[0][P[mid, 2].argmax()]])
    T = P[I]; U = UV[I] * np.array([tw, th], np.float32)                                   # triangles in metres, and in picture pixels
    nrm = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-20
    is_head = piece[I[:, 0]] == head

    # ---- a canvas in front of the head, PX pixels a metre, round the eye: the sheet, its eye's mask, and the model as it is
    A = np.vstack([SHEET_FROM_HEAD, [0, 0, 1]]); Ai = np.linalg.inv(A)
    eye_m = (Ai @ np.c_[EYE, np.ones(len(EYE))].T).T[:, :2]                               # the eye's outline on the head, metres
    pad = GROW / 1000 + 3 * TONE / 1000
    x0, x1, y0, y1 = eye_m[:, 0].min() - pad, eye_m[:, 0].max() + pad, eye_m[:, 1].min() - pad, eye_m[:, 1].max() + pad
    cw_, ch_ = int(round((x1 - x0) * PX)), int(round((y1 - y0) * PX))
    to_canvas = np.array([[PX, 0, -x0 * PX - 0.5], [0, -PX, y1 * PX - 0.5], [0, 0, 1]])  # canvas pixel (whole numbers are pixel centres) from (X, Y, 1)
    sheet = cv2.imread(SHEET, cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32)             # RGB
    S = cv2.warpAffine(sheet, (to_canvas @ Ai)[:2], (cw_, ch_), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    hull = cv2.convexHull(np.round((to_canvas @ np.c_[eye_m, np.ones(len(eye_m))].T).T[:, :2]).astype(np.int32))
    m = np.zeros((ch_, cw_), np.uint8); cv2.fillConvexPoly(m, hull, 255)
    g = int(round(GROW / 1000 * PX)); m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * g + 1, 2 * g + 1)))
    wide = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))) > 0       # the eye and a little more: not skin, for the tone
    m = blur(m.astype(np.float32) / 255, FEATHER / 1000 * PX)

    # the model's face on the canvas: the head's forward-facing triangles, nearest first
    sel = is_head & (nrm[:, 2] > 0.15) & (T[..., 0].max(1) > x0) & (T[..., 0].min(1) < x1) & (T[..., 1].max(1) > y0) & (T[..., 1].min(1) < y1)
    model = np.zeros((ch_, cw_, 3), np.float32); zb = np.full((ch_, cw_), -1e9, np.float32)
    C = (T[sel][..., :2] - [x0, y1]) * [PX, -PX] - 0.5                                    # canvas pixels
    for t3, tc, tu in zip(T[sel], C, U[sel]):
        xa, xb = max(0, int(np.floor(tc[:, 0].min()))), min(cw_ - 1, int(np.ceil(tc[:, 0].max())))
        ya, yb = max(0, int(np.floor(tc[:, 1].min()))), min(ch_ - 1, int(np.ceil(tc[:, 1].max())))
        if xa > xb or ya > yb: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
        w0, w1, w2, area = bary(gx, gy, tc)
        if abs(area) < 1e-9: continue
        z = w0 * t3[0, 2] + w1 * t3[1, 2] + w2 * t3[2, 2]
        sub = zb[ya:yb + 1, xa:xb + 1]; ok = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4) & (z > sub)
        if not ok.any(): continue
        u = np.clip((w0 * tu[0, 0] + w1 * tu[1, 0] + w2 * tu[2, 0]).astype(int), 0, tw - 1)
        v = np.clip((w0 * tu[0, 1] + w1 * tu[1, 1] + w2 * tu[2, 1]).astype(int), 0, th - 1)
        sub[ok] = z[ok]; model[ya:yb + 1, xa:xb + 1][ok] = tex[v, u][ok]

    # the sheet's eye in the tone of the model's skin round it: skin in both, the eye itself left out, averaged wide
    def skin(x): return (x[..., 0] - x[..., 2] > 25) & (x @ np.array([0.299, 0.587, 0.114], np.float32) > 70)
    ok = (skin(model) & skin(S) & ~wide & (zb > -1e8)).astype(np.float32)
    s = TONE / 1000 * PX; den = blur(ok, s)
    assert den[m > 0.01].min() > 0.02, 'too little skin round the eye to take its tone from'
    ratio = np.clip(blur(model * ok[..., None], s) / np.maximum(blur(S * ok[..., None], s), 1e-3), 0.75, 1.33)
    S1 = S * ratio
    S1 = S1 + CRISP * (S1 - blur(S1, CRISP_R / 1000 * PX))
    S1 = np.clip(S1, 0, 255)

    # ---- paint: the head's forward-facing, unhidden triangles under the mask, through their places in the picture
    ys, xs = np.nonzero(m > 1 / 255)
    bx0, bx1, by0, by1 = x0 + xs.min() / PX, x0 + (xs.max() + 1) / PX, y1 - (ys.max() + 1) / PX, y1 - ys.min() / PX      # the mask's box, metres
    cen = T.mean(1); cc = (cen[:, :2] - [x0, y1]) * [PX, -PX] - 0.5
    seen = np.zeros(len(T), bool); k = np.nonzero(sel)[0]
    ci, cj = np.clip(np.round(cc[k, 1]).astype(int), 0, ch_ - 1), np.clip(np.round(cc[k, 0]).astype(int), 0, cw_ - 1)
    seen[k] = cen[k, 2] > zb[ci, cj] - 0.002                                               # within 2 mm of the nearest surface
    paint = sel & seen & (T[..., 0].max(1) > bx0) & (T[..., 0].min(1) < bx1) & (T[..., 1].max(1) > by0) & (T[..., 1].min(1) < by1)
    dist = np.full((th, tw), np.inf, np.float32); XY = np.zeros((th, tw, 2), np.float32)
    boxes = []
    for t3, tu in zip(T[paint], U[paint]):
        xa, xb = max(0, int(np.floor(tu[:, 0].min())) - MARGIN), min(tw - 1, int(np.ceil(tu[:, 0].max())) + MARGIN)
        ya, yb = max(0, int(np.floor(tu[:, 1].min())) - MARGIN), min(th - 1, int(np.ceil(tu[:, 1].max())) + MARGIN)
        gx, gy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0, w1, w2, area = bary(gx, gy, tu)
        if abs(area) < 0.05: continue                                                     # a sliver in the picture: nothing to paint
        inside = (w0 >= -1e-5) & (w1 >= -1e-5) & (w2 >= -1e-5)
        d = np.minimum(np.minimum(seg_dist(gx, gy, tu[0], tu[1]), seg_dist(gx, gy, tu[1], tu[2])), seg_dist(gx, gy, tu[2], tu[0]))
        d = np.where(inside, 0, d).astype(np.float32)
        sub = dist[ya:yb + 1, xa:xb + 1]; better = d < sub
        sub[better] = d[better]
        xy = XY[ya:yb + 1, xa:xb + 1]
        xy[..., 0][better] = (w0 * t3[0, 0] + w1 * t3[1, 0] + w2 * t3[2, 0])[better]
        xy[..., 1][better] = (w0 * t3[0, 1] + w1 * t3[1, 1] + w2 * t3[2, 1])[better]
        boxes.append((xa, xb, ya, yb))
    # the margin belongs to a painted place only where no triangle at all lies (any other triangle keeps its own pixels)
    taken = np.zeros((th, tw), bool)
    near = np.zeros(len(T), bool)
    for xa, xb, ya, yb in boxes:
        near |= (U[..., 0].max(1) >= xa) & (U[..., 0].min(1) <= xb + 1) & (U[..., 1].max(1) >= ya) & (U[..., 1].min(1) <= yb + 1)
    for tu in U[near & ~paint]:
        xa, xb = max(0, int(np.floor(tu[:, 0].min()))), min(tw - 1, int(np.ceil(tu[:, 0].max())))
        ya, yb = max(0, int(np.floor(tu[:, 1].min()))), min(th - 1, int(np.ceil(tu[:, 1].max())))
        gx, gy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0, w1, w2, area = bary(gx, gy, tu)
        if abs(area) < 1e-9: continue
        taken[ya:yb + 1, xa:xb + 1] |= (w0 >= -1e-5) & (w1 >= -1e-5) & (w2 >= -1e-5)
    todo = (dist == 0) | ((dist <= MARGIN) & ~taken)
    ty, tx = np.nonzero(todo)
    cx = ((XY[ty, tx, 0] - x0) * PX - 0.5).astype(np.float32)[None]; cy = ((y1 - XY[ty, tx, 1]) * PX - 0.5).astype(np.float32)[None]
    mm = cv2.remap(m, cx, cy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)[0]
    col = cv2.remap(S1, cx, cy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]
    new = tex.copy()
    new[ty, tx] = tex[ty, tx] * (1 - mm[:, None]) + col * mm[:, None]
    new8 = np.clip(np.round(new), 0, 255).astype(np.uint8); old8 = np.asarray(src)
    changed = (new8 != old8).any(2)
    assert changed.any(), 'nothing to paint'

    # ---- the picture again: only the blocks that changed are written (16 by 16 pixels, the picture's own tables)
    assert [tuple(c_[1:3]) for c_ in src.layer] == [(2, 2), (1, 1), (1, 1)], 'the colour picture must be a 4:2:0 JPEG'
    blocks = np.zeros((th // 16, tw // 16), np.uint8)
    cyi, cxi = np.nonzero(changed); blocks[cyi // 16, cxi // 16] = 1
    n, labs = cv2.connectedComponents(blocks, connectivity=8)
    work = tempfile.mkdtemp(prefix='lobby-eye-')
    cur = os.path.join(work, 'in.jpg'); open(cur, 'wb').write(jpg)
    count = 0
    for i in range(1, n):
        byi, bxi = np.nonzero(labs == i)
        X0, X1, Y0, Y1 = bxi.min() * 16, (bxi.max() + 1) * 16, byi.min() * 16, (byi.max() + 1) * 16
        patch = os.path.join(work, f'patch{i}.jpg'); nxt = os.path.join(work, f'out{i}.jpg')
        Image.fromarray(new8[Y0:Y1, X0:X1]).save(patch, 'JPEG', qtables=src.quantization, subsampling=2)
        subprocess.run(['jpegtran', '-copy', 'all', '-optimize', '-drop', f'+{X0}+{Y0}', patch, '-outfile', nxt, cur], check=True)
        cur = nxt; count += (X1 - X0) * (Y1 - Y0) // 256
    out_jpg = open(cur, 'rb').read()
    got = np.asarray(Image.open(io.BytesIO(out_jpg)).convert('RGB'))
    inside = np.zeros((th, tw), bool)
    for i in range(1, n):
        byi, bxi = np.nonzero(labs == i); inside[byi.min() * 16:(byi.max() + 1) * 16, bxi.min() * 16:(bxi.max() + 1) * 16] = True
    grown = cv2.dilate(inside.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0             # a block's colour is smoothed one pixel into its neighbours on reading
    assert np.array_equal(got[~grown], old8[~grown]), 'the picture changed outside the blocks under the eye'
    err = np.abs(got[changed].astype(np.int16) - new8[changed].astype(np.int16))

    # ---- the file again: the same views in the same order, the colour picture's bytes replaced
    img.setdefault('extras', {})['lobbyEye'] = MARK
    order = sorted(range(len(j['bufferViews'])), key=lambda i: j['bufferViews'][i].get('byteOffset', 0))
    out = bytearray()
    for i in order:
        v = j['bufferViews'][i]; o = bin0 + v.get('byteOffset', 0)
        data = out_jpg if i == img['bufferView'] else bytes(b[o:o + v['byteLength']])
        out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(data); out += data
    out += b'\0' * (-len(out) % 4)
    j['buffers'] = [{'byteLength': len(out)}]
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    blob = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print(f'head piece {head}; triangles painted {int(paint.sum())} (of {int(sel.sum())} facing forward round the eye); picture pixels changed {int(changed.sum())} '
          f'({int((dist[changed] > 0).sum())} of them margin); blocks written again {count} of {th * tw // 256} in {n - 1} places; '
          f'the written eye is within {int(err.max())} shades of the sheet\'s (mean {err.mean():.2f}); picture {len(jpg)} to {len(out_jpg)} bytes; file {len(blob)} bytes')

if __name__ == '__main__':
    main(sys.argv[1])
