#!/usr/bin/env python3
"""The lobby's two leads: the hands that were printed on their clothes are painted out.

Each lead's colour picture was painted from the views on their sheet, and in the sheet's side view the arm hangs down
in front of the hip. So the picture carries the arm where the model has none: a whole hand on each side of Sam's
trousers, between the hem of his hoodie and the pocket flap, and on each flank of Tanu's coat the end of her sleeve,
its strap and buckle, the cuff and a hand with dark nails. The layer under her coat carries the same hand. The models
stand with their arms away from the body, so in the lobby those prints show on the hips as hands that belong to nobody.

What this does, and nothing else: the cloth is painted where the print was.
  - Each flank is looked at unrolled (round the body across, height up), one layer of clothing at a time, so the
    print is in one piece however the picture is cut into islands.
  - The print is found by its colour (skin), grown a little to take its dark outline with it. On Tanu's coat the box
    that holds the sleeve end, strap, buckle and cuff is added to it (COAT, measured on the model).
  - The cloth that replaces it takes its tone from the cloth on both sides of the print (and below it on the coat),
    and its grain from the cloth right next to it: on the coat the cloth below the hand, turned over upward, so the
    seam that ran into the hand now runs up to the belt; on Sam's trousers the fine grain of the cloth beside it.
  - It is painted back through each triangle's own place in the colour picture, and the few pixels of spread colour
    round those places are made again from the new colours, so no skin colour is left to leak in at their edges.
  - The bump picture was made from the colour picture (tools/avatar/detail_normal.py), so it carries the hand's
    outline too. Where the colour changed it is made again by the same recipe.
  - Both pictures are JPEGs. Only their 16-pixel blocks under the prints are written again (jpegtran -drop, with each
    picture's own tables); every other block stays bit for bit as it was.
No vertex moves. Above Tanu's belt the upper sleeve that is painted on her coat is left as it is (dark on dark), and
so is the sleeve painted on Sam's hoodie.

    python3 tools/glb/lobby_hand_prints.py public/home/lobby/avatars/sam.glb [folder for before/after pictures]
    python3 tools/glb/lobby_hand_prints.py public/home/lobby/avatars/tanu.glb [folder]

Run it on the file in place; for Tanu any time after tools/glb/lobby_tanu_hems.mjs (the window, look and eye tools
can run before or after). It marks the colour picture as done (extras on the image) and does nothing if run again.
Needs numpy, scipy, opencv-python-headless, Pillow, and jpegtran from libjpeg-turbo 2.1 or later on the PATH.
"""
import io, json, os, struct, subprocess, sys, tempfile
import numpy as np, cv2
from PIL import Image, JpegImagePlugin
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu

MARK = 'hand prints painted out, 1'
# Tanu's coat, each flank (+1: her left, at +x; -1: her right): the box under the belt that holds the printed sleeve end,
# strap, buckle and cuff, as (degrees round the body from the middle of the flank, + toward the front) x (metres up)
COAT = {1: (-33.0, 24.5, 0.793, 1.090), -1: (-26.5, 25.2, 0.795, 1.090)}
LEADS = {
    # S: pixels a metre of the unrolled view; R0: the cylinder it is unrolled on (metres); band: heights looked at; half: half its width round the body (metres)
    # layers (0 is the outermost piece of clothing round the hips): grow, tone, grain, gap and reach are millimetres
    'sam': dict(S=2400, R0=0.18, band=(0.74, 1.02), half=0.20, layers=[
        dict(layer=0, what='trousers', grow=12, clip=(0.807, 9.0), tone=4, grain=1.2, sides=('left', 'right'), guide='left', reach=None)]),
    'tanu': dict(S=2200, R0=0.20, band=(0.56, 1.13), half=0.26, layers=[
        dict(layer=0, what='coat', grow=8, box=COAT, tone=5, grain=None, sides=('left', 'right', 'bottom'), guide='below', reach=170),
        dict(layer=1, what='layer under the coat', grow=8, tone=5, grain=None, sides=('left', 'right', 'bottom'), guide='below', reach=100)]),
}
CLOSE, GAP, FEATHER = 5, 4, 5      # millimetres the skin colour is closed over (gaps between fingers); millimetres between the print and the cloth its grain is taken from; pixels the new cloth fades in over
PAD = 26                           # picture pixels: how far round a changed place the spread colour is made again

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

def image_bytes(b, j, bin0, i):
    bv = j['bufferViews'][j['images'][i]['bufferView']]; o = bin0 + bv.get('byteOffset', 0)
    return bytes(b[o:o + bv['byteLength']])

def blur(x, s): return cv2.GaussianBlur(x, (0, 0), s)
def disc(r): return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))

def bary(px, py, t):
    """weights of the three corners of triangle t (3 by 2) at the points (px, py); they run past 0..1 outside it"""
    (ax, ay), (bx, by), (cx, cy) = t
    area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area
    w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area
    return w0, w1, 1 - w0 - w1, area

def box_of(t, w, h, pad=0):
    return (max(0, int(np.floor(t[:, 0].min())) - pad), min(w - 1, int(np.ceil(t[:, 0].max())) + pad),
            max(0, int(np.floor(t[:, 1].min())) - pad), min(h - 1, int(np.ceil(t[:, 1].max())) + pad))

def skin(rgb):
    r, g, bl = rgb[..., 0].astype(np.float32), rgb[..., 1].astype(np.float32), rgb[..., 2].astype(np.float32)
    return (r - bl > 22) & (0.299 * r + 0.587 * g + 0.114 * bl > 62) & (r > g)

def pieces(P, I):
    """the piece of the mesh each triangle belongs to (vertices split along texture seams are joined by position)"""
    _, inv = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
    W = inv[I]; nv = inv.max() + 1
    r = np.concatenate([W[:, 0], W[:, 1], W[:, 2]]); c = np.concatenate([W[:, 1], W[:, 2], W[:, 0]])
    _, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(nv, nv)), directed=False)
    return lab[inv][I[:, 0]]

# ---- a flank, unrolled

def unroll(T, side, R0):
    """corners round the body: (metres round a cylinder of radius R0, 0 at the middle of the flank, + toward the front; height; distance from the body's axis)"""
    x, y, z = T[..., 0] * side, T[..., 1], T[..., 2]
    th = np.arctan2(z, x)
    return np.stack([th * R0, y, np.hypot(x, z)], -1), th

def corners(T, side, c):
    """the corners in pixels of the flank's view (whole numbers are pixel centres), and their angle round the body"""
    U3, th = unroll(T, side, c['R0'])
    return np.stack([(U3[..., 0] + c['half']) * c['S'] - 0.5, (c['band'][1] - U3[..., 1]) * c['S'] - 0.5], -1), U3[..., 2], th

def flank(T, ids, side, c):
    """the flank as a picture: for each pixel the triangle (its number in ids, -1 for none) and the weights of its corners; the outermost surface wins"""
    C, rad, th = corners(T, side, c); S, half, (y0, y1) = c['S'], c['half'], c['band']
    W, H = int(round(2 * half * S)), int(round((y1 - y0) * S))
    keep = (C[..., 1].max(1) > -40) & (C[..., 1].min(1) < H + 40) & (np.abs(th).max(1) < np.radians(125)) & (C[..., 0].max(1) > -40) & (C[..., 0].min(1) < W + 40)
    tid = np.full((H, W), -1, np.int64); wgt = np.zeros((H, W, 3), np.float32); zb = np.full((H, W), -1e9, np.float32)
    for k in np.nonzero(keep)[0]:
        tc = C[k]; xa, xb, ya, yb = box_of(tc, W, H)
        if xa > xb or ya > yb: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
        w0, w1, w2, area = bary(gx, gy, tc)
        if abs(area) < 1e-9: continue
        z = w0 * rad[k, 0] + w1 * rad[k, 1] + w2 * rad[k, 2]
        sub = zb[ya:yb + 1, xa:xb + 1]; ok = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4) & (z > sub)
        if not ok.any(): continue
        sub[ok] = z[ok]; tid[ya:yb + 1, xa:xb + 1][ok] = ids[k]
        ww = wgt[ya:yb + 1, xa:xb + 1]; ww[..., 0][ok] = w0[ok]; ww[..., 1][ok] = w1[ok]; ww[..., 2][ok] = w2[ok]
    return tid, wgt

def at(img, x, y, edge):
    """img at the points (x, y), whole numbers being pixel centres (any number of points: remap takes at most 32767 across)"""
    n = len(x); k = -n % 4096
    mx = np.pad(x.astype(np.float32), (0, k)).reshape(-1, 4096); my = np.pad(y.astype(np.float32), (0, k)).reshape(-1, 4096)
    out = cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=edge, borderValue=0)
    return out.reshape((-1,) + img.shape[2:])[:n]

def sample(tex, U, tid, wgt):
    """the picture's colour under each pixel of a flank's view"""
    uv = (U[np.maximum(tid, 0)] * wgt[..., None]).sum(2)
    out = cv2.remap(tex, (uv[..., 0] - 0.5).astype(np.float32), (uv[..., 1] - 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    out[tid < 0] = 0
    return out

# ---- the cloth that goes over a print

def lowpass(V, ok, s):
    w = ok.astype(np.float32)
    return blur(V * w[..., None], s) / np.maximum(blur(w, s), 1e-4)[..., None]

def fold(i, lo, hi):
    """the index i folded into lo..hi, turning back at both ends"""
    n = hi - lo; t = np.mod(i - lo, 2 * n)
    return lo + np.where(t > n, 2 * n - t, t)

def smooth_fill(hole, known, values, sides):
    """inside `hole`: the smoothest picture that meets `values` on the `known` pixels beside it, on the given sides only; the other sides are left free"""
    H, W = hole.shape; idx = -np.ones((H, W), np.int64); ys, xs = np.nonzero(hole); n = len(ys); idx[ys, xs] = np.arange(n)
    rows, cols = [], []; diag = np.zeros(n); rhs = np.zeros((n, values.shape[2]))
    for (dy, dx), side in (((1, 0), 'bottom'), ((-1, 0), 'top'), ((0, 1), 'right'), ((0, -1), 'left')):
        y2, x2 = ys + dy, xs + dx; ok = (y2 >= 0) & (y2 < H) & (x2 >= 0) & (x2 < W)
        y2c, x2c = np.clip(y2, 0, H - 1), np.clip(x2, 0, W - 1)
        inh = ok & hole[y2c, x2c]; kn = ok & known[y2c, x2c] & ~inh & (side in sides)
        rows.append(np.nonzero(inh)[0]); cols.append(idx[y2c[inh], x2c[inh]])
        diag += inh + kn; rhs[kn] += values[y2c[kn], x2c[kn]]
    assert (diag > 0).all(), 'a part of the print has no cloth beside it to take its tone from'
    r = np.concatenate(rows); c = np.concatenate(cols)
    A = coo_matrix((np.r_[-np.ones(len(r)), diag], (np.r_[r, np.arange(n)], np.r_[c, np.arange(n)])), shape=(n, n)).tocsc()
    lu = splu(A); out = np.zeros((H, W, values.shape[2]), np.float32)
    out[ys, xs] = np.stack([lu.solve(rhs[:, k]) for k in range(values.shape[2])], 1)
    return out

def cloth(V, valid, hole, tone, grain, sides, guide, gap, reach):
    """V with the hole painted as the cloth round it (all lengths in pixels).
    The tone comes from the hole's rim on `sides`; the grain (on the coat: seams and folds too) from the cloth `guide` ('below' or 'left') of the hole, turned over."""
    H, W = hole.shape; ok = valid & ~hole
    L = lowpass(V, ok, tone)
    T = smooth_fill(hole, ok, L, sides)
    ys, xs = np.nonzero(hole); gy, gx = np.mgrid[0:H, 0:W]
    if guide == 'below':
        lo = ys.max() + 1 + gap; clean = set(np.nonzero(ok[:, xs.min():xs.max() + 1].mean(1) > 0.98)[0].tolist()); hi = lo
        while hi + 1 in clean and (reach is None or hi + 1 - lo < reach): hi += 1
        sy, sx = fold(2 * lo - gy, lo, hi), gx
    else:
        hi = xs.min() - 1 - gap; clean = set(np.nonzero(ok[ys.min():ys.max() + 1].mean(0) > 0.98)[0].tolist()); lo = hi
        while lo - 1 in clean and (reach is None or hi - lo + 1 < reach): lo -= 1
        sy, sx = gy, fold(2 * hi - gx, lo, hi)
    assert lo in clean and hi - lo > 40, 'too little clean cloth beside the print to take the grain from'
    D = (V - (L if grain is None else lowpass(V, ok, grain)))[sy, sx]; D[~ok[sy, sx]] = 0
    d = cv2.distanceTransform(hole.astype(np.uint8), cv2.DIST_L2, 5); a = np.clip(d / FEATHER, 0, 1); a = a * a * (3 - 2 * a)
    return np.clip(T + D, 0, 255), a

# ---- the bump picture's recipe (tools/avatar/detail_normal.py), on a picture in memory, before the rounding

def detail_normal(rgb, size, strength=2.2):
    img = cv2.resize(np.ascontiguousarray(rgb[..., ::-1]), (size, size), interpolation=cv2.INTER_AREA)
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    k = size / 2048.0
    h = np.clip(blur(lum, 0.8 * k) - blur(lum, 6 * k), -0.15, 0.15)
    dx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) * strength; dy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) * strength
    n = np.dstack([-dx, dy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return (n * 0.5 + 0.5) * 255

# ---- a JPEG again, with only its changed blocks written

def rects(m):
    """a mask of blocks as rectangles (x0, y0, x1, y1), ends not included"""
    m = m.copy(); out = []; H, W = m.shape
    for y in range(H):
        x = 0
        while x < W:
            if not m[y, x]: x += 1; continue
            x1 = x
            while x1 + 1 < W and m[y, x1 + 1]: x1 += 1
            y1 = y
            while y1 + 1 < H and m[y1 + 1, x:x1 + 1].all(): y1 += 1
            m[y:y1 + 1, x:x1 + 1] = False; out.append((x, y, x1 + 1, y1 + 1)); x = x1 + 1
    return out

def write_blocks(jpg, new8, work, tag):
    """the JPEG with the blocks where new8 differs from it written again, and nothing else. Returns (bytes, blocks written, places)"""
    src = Image.open(io.BytesIO(jpg)); old8 = np.asarray(src.convert('RGB')); th, tw = old8.shape[:2]
    assert [tuple(c[1:3]) for c in src.layer] == [(2, 2), (1, 1), (1, 1)] and th % 16 == 0 and tw % 16 == 0, 'the picture must be a 4:2:0 JPEG of whole 16-pixel blocks'
    changed = (new8 != old8).any(2)
    blocks = np.zeros((th // 16, tw // 16), np.uint8); cy, cx = np.nonzero(changed); blocks[cy // 16, cx // 16] = 1
    n, labs = cv2.connectedComponents(blocks, connectivity=8)
    run = lambda *a: subprocess.run(['jpegtran', *a], check=True)
    cur = os.path.join(work, f'{tag}-in.jpg'); open(cur, 'wb').write(jpg)
    for i in range(1, n):
        by, bx = np.nonzero(labs == i); X0, X1, Y0, Y1 = bx.min() * 16, (bx.max() + 1) * 16, by.min() * 16, (by.max() + 1) * 16
        # the place's own rectangle is taken out as it is, its changed blocks are dropped into that small picture, and it goes back
        part = os.path.join(work, f'{tag}-part{i}.jpg'); run('-copy', 'none', '-crop', f'{X1 - X0}x{Y1 - Y0}+{X0}+{Y0}', '-outfile', part, cur)
        assert Image.open(part).size == (X1 - X0, Y1 - Y0)
        for q, (rx0, ry0, rx1, ry1) in enumerate(rects(labs[by.min():by.max() + 1, bx.min():bx.max() + 1] == i)):
            patch = os.path.join(work, f'{tag}-patch.jpg'); nxt = os.path.join(work, f'{tag}-part{i}-{q % 2}.jpg')
            Image.fromarray(new8[Y0 + ry0 * 16:Y0 + ry1 * 16, X0 + rx0 * 16:X0 + rx1 * 16]).save(patch, 'JPEG', qtables=src.quantization, subsampling=2)
            run('-copy', 'none', '-drop', f'+{rx0 * 16}+{ry0 * 16}', patch, '-outfile', nxt, part); part = nxt
        nxt = os.path.join(work, f'{tag}-out{i}.jpg'); run('-copy', 'all', '-optimize', '-drop', f'+{X0}+{Y0}', part, '-outfile', nxt, cur)
        os.remove(cur); cur = nxt
    out = open(cur, 'rb').read()
    got = np.asarray(Image.open(io.BytesIO(out)).convert('RGB'))
    written = cv2.resize(blocks, (tw, th), interpolation=cv2.INTER_NEAREST)
    grown = cv2.dilate(written, np.ones((3, 3), np.uint8)) > 0          # a block's colour is smoothed one pixel into its neighbours on reading
    assert np.array_equal(got[~grown], old8[~grown]), 'the picture changed outside the blocks under the prints'
    return out, got, int(blocks.sum()), n - 1

def main(path, views=None):
    b, j, bin0 = read(path)
    name = next((m.get('name') for m in j['meshes'] if m.get('name') in LEADS), None)
    assert name, 'this is not one of the lobby\'s two leads'
    c = LEADS[name]; S, R0, half, (y0, y1) = c['S'], c['R0'], c['half'], c['band']; mm = S / 1000
    mesh = next(m for m in j['meshes'] if m.get('name') == name); prims = mesh['primitives']; att = prims[0]['attributes']
    mat = j['materials'][prims[0]['material']]
    ci = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; ni = j['textures'][mat['normalTexture']['index']]['source']
    cimg, nimg = j['images'][ci], j['images'][ni]
    if cimg.get('extras', {}).get('lobbyHands') == MARK:
        print('already done: the colour picture carries the mark'); return
    P = np.array(view(b, j, bin0, att['POSITION'])); UV = np.array(view(b, j, bin0, att['TEXCOORD_0']))
    I = np.concatenate([np.array(view(b, j, bin0, p['indices'])).reshape(-1, 3) for p in prims]).astype(np.int64)
    cjpg, njpg = image_bytes(b, j, bin0, ci), image_bytes(b, j, bin0, ni)
    src = Image.open(io.BytesIO(cjpg)); assert src.format == 'JPEG' and src.mode == 'RGB', 'the colour picture must be an RGB JPEG'
    old8 = np.asarray(src); tex = old8.astype(np.float32); th, tw = tex.shape[:2]
    T = P[I]; U = UV[I] * np.array([tw, th], np.float32)                                   # triangles in metres, and in picture pixels
    pc = pieces(P, I)

    # the pieces of clothing round the hips, outermost first
    inband = (T[..., 1].min(1) > y0) & (T[..., 1].max(1) < y1) & (np.abs(T[..., 0]).max(1) < 0.30)
    ids, cnt = np.unique(pc[inband], return_counts=True); ids = ids[cnt >= 20]
    order = ids[np.argsort([-np.hypot(T[(pc == p) & inband][..., 0], T[(pc == p) & inband][..., 2]).mean() for p in ids])]
    assert len(order) > max(l['layer'] for l in c['layers']), 'the clothing round the hips is not in the pieces this was written for'

    # ---- each layer, each flank: find the print, paint the cloth over it in the flank's view
    jobs = []
    for l in c['layers']:
        sel = np.nonzero(pc == order[l['layer']])[0]
        for side in (1, -1):
            tid, wgt = flank(T[sel], sel, side, c)
            V = sample(tex, U, tid, wgt); valid = tid >= 0; H, W = valid.shape
            hole = cv2.morphologyEx((skin(V) & valid).astype(np.uint8), cv2.MORPH_CLOSE, disc(int(round(CLOSE * mm))))
            hole = cv2.dilate(hole, disc(int(round(l['grow'] * mm)))) > 0
            gy, gx = np.mgrid[0:H, 0:W]; deg = np.degrees(((gx + 0.5) / S - half) / R0); up = y1 - (gy + 0.5) / S
            if 'clip' in l: hole &= (up >= l['clip'][0]) & (up <= l['clip'][1])
            if 'box' in l:
                a0, a1, lo, hi = l['box'][side]; hole |= (deg >= a0) & (deg <= a1) & (up >= lo) & (up <= hi)
            hole &= valid
            assert hole.any(), f'no print found on the {l["what"]}, side {side}'
            F, a = cloth(V, valid, hole, l['tone'] * mm, l['grain'] * mm if l['grain'] else None, l['sides'], l['guide'], int(GAP * mm), int(l['reach'] * mm) if l['reach'] else None)
            jobs.append(dict(what=l['what'], side=side, tid=tid, wgt=wgt, V=V, F=F, a=a, hole=hole, skin=int((skin(V) & valid).sum())))

    # ---- paint: every triangle seen under a print, through its own place in the picture
    job_of = np.full((th, tw), -1, np.int8); VX = np.zeros((th, tw), np.float32); VY = np.zeros((th, tw), np.float32)
    paint = np.zeros(len(T), bool)
    for ji, job in enumerate(jobs):
        tri = np.unique(job['tid'][job['a'] > 0]); tri = tri[tri >= 0]; paint[tri] = True
        C, _, _ = corners(T[tri], job['side'], c)
        for k, tc in zip(tri, C):
            tu = U[k]; xa, xb, ya, yb = box_of(tu, tw, th)
            gx, gy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
            w0, w1, w2, area = bary(gx, gy, tu)
            if abs(area) < 1e-9: continue
            ins = (w0 >= -1e-5) & (w1 >= -1e-5) & (w2 >= -1e-5)
            job_of[ya:yb + 1, xa:xb + 1][ins] = ji
            VX[ya:yb + 1, xa:xb + 1][ins] = (w0 * tc[0, 0] + w1 * tc[1, 0] + w2 * tc[2, 0])[ins]
            VY[ya:yb + 1, xa:xb + 1][ins] = (w0 * tc[0, 1] + w1 * tc[1, 1] + w2 * tc[2, 1])[ins]
    new = tex.copy()
    for ji, job in enumerate(jobs):
        ty, tx = np.nonzero(job_of == ji)
        a = at(job['a'], VX[ty, tx], VY[ty, tx], cv2.BORDER_CONSTANT)
        col = at(job['F'], VX[ty, tx], VY[ty, tx], cv2.BORDER_REPLICATE)
        new[ty, tx] = tex[ty, tx] * (1 - a[:, None]) + col * a[:, None]
    inner = (np.abs(new - tex) > 0.5).any(2)                                                # the places that changed, inside their triangles
    assert inner.any(), 'nothing to paint'

    # ---- the spread colour round those places (the picture's islands are padded with their edge colours): made again from the new colours
    near = cv2.dilate(inner.astype(np.uint8), np.ones((2 * PAD + 1, 2 * PAD + 1), np.uint8)) > 0
    coarse = cv2.resize(near.astype(np.uint8), (tw // 16, th // 16), interpolation=cv2.INTER_AREA) > 0
    ii = np.pad(coarse.astype(np.int64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    bx0, bx1 = np.clip(np.floor(U[..., 0].min(1) / 16).astype(int), 0, tw // 16 - 1), np.clip(np.floor(U[..., 0].max(1) / 16).astype(int), 0, tw // 16 - 1) + 1
    by0, by1 = np.clip(np.floor(U[..., 1].min(1) / 16).astype(int), 0, th // 16 - 1), np.clip(np.floor(U[..., 1].max(1) / 16).astype(int), 0, th // 16 - 1) + 1
    touch = (ii[by1, bx1] - ii[by0, bx1] - ii[by1, bx0] + ii[by0, bx0]) > 0
    island = np.zeros((th, tw), bool); other = np.zeros((th, tw), bool)                    # inside any triangle; inside a triangle that is not painted
    for k in np.nonzero(touch)[0]:
        tu = U[k]; xa, xb, ya, yb = box_of(tu, tw, th)
        gx, gy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0, w1, w2, area = bary(gx, gy, tu)
        if abs(area) < 1e-9: continue
        ins = (w0 >= -1e-5) & (w1 >= -1e-5) & (w2 >= -1e-5)
        island[ya:yb + 1, xa:xb + 1] |= ins
        if not paint[k]: other[ya:yb + 1, xa:xb + 1] |= ins
    shared = int((inner & other).sum())                                                     # changed pixels that a triangle outside the prints also uses (edges only)
    redo = near & ~island & (old8.astype(np.int32).sum(2) > 12)
    out = new * island[..., None]; filled = island.astype(np.float32); k3 = np.ones((3, 3), np.float32)
    for _ in range(PAD + 8):
        nw = redo & (filled == 0) & (cv2.filter2D(filled, -1, k3, borderType=cv2.BORDER_CONSTANT) > 0)
        if not nw.any(): break
        s = cv2.filter2D(out, -1, k3, borderType=cv2.BORDER_CONSTANT); n = cv2.filter2D(filled, -1, k3, borderType=cv2.BORDER_CONSTANT)
        out[nw] = s[nw] / n[nw][:, None]; filled[nw] = 1
    spread = redo & (filled > 0); new[spread] = out[spread]
    new8 = np.where((inner | spread)[..., None], np.clip(np.round(new), 0, 255), old8).astype(np.uint8)

    # ---- the two pictures again: only the blocks that changed
    work = tempfile.mkdtemp(prefix='lobby-hands-')
    cout, cgot, cblocks, cplaces = write_blocks(cjpg, new8, work, 'colour')
    nsrc = Image.open(io.BytesIO(njpg)); nold = np.asarray(nsrc.convert('RGB')); size = nold.shape[0]
    assert nsrc.format == 'JPEG' and nold.shape[0] == nold.shape[1], 'the bump picture must be a square JPEG'
    Nnew, Nold = detail_normal(cgot, size), detail_normal(old8, size)
    m = cv2.dilate(((np.abs(Nnew - Nold) > 1.0).any(2)).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
    w = np.clip(blur(m, 2.0), 0, 1)[..., None]
    v = (nold + w * (Nnew - nold)) / 255 * 2 - 1; v /= np.linalg.norm(v, axis=2, keepdims=True)
    nnew8 = np.where(w > 0, np.clip(np.round((v * 0.5 + 0.5) * 255), 0, 255), nold).astype(np.uint8)
    nout, ngot, nblocks, nplaces = write_blocks(njpg, nnew8, work, 'bump')

    # ---- check: the flanks again from the written picture: no skin colour is left where a print was; the views are kept for a look
    left = 0
    for job in jobs:
        job['after'] = sample(cgot.astype(np.float32), U, job['tid'], job['wgt'])
        left += int((skin(job['after']) & job['hole']).sum())
        if views:
            os.makedirs(views, exist_ok=True)
            both = np.hstack([job['V'], job['after']])
            cv2.imwrite(os.path.join(views, f'{name}-{job["what"].replace(" ", "-")}-{"left" if job["side"] > 0 else "right"}.png'), cv2.cvtColor(np.clip(both, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR))
    assert left == 0, f'{left} pixels of skin colour are still seen where a print was'
    # ---- the file again: the same views in the same order, the two pictures' bytes replaced
    cimg.setdefault('extras', {})['lobbyHands'] = MARK
    swap = {cimg['bufferView']: cout, nimg['bufferView']: nout}
    order_v = sorted(range(len(j['bufferViews'])), key=lambda i: j['bufferViews'][i].get('byteOffset', 0))
    out_b = bytearray()
    for i in order_v:
        v_ = j['bufferViews'][i]; o = bin0 + v_.get('byteOffset', 0)
        data = swap[i] if i in swap else bytes(b[o:o + v_['byteLength']])
        out_b += b'\0' * (-len(out_b) % 4); v_['byteOffset'] = len(out_b); v_['byteLength'] = len(data); out_b += data
    out_b += b'\0' * (-len(out_b) % 4)
    j['buffers'] = [{'byteLength': len(out_b)}]
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    blob = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out_b)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out_b), 0x004E4942) + bytes(out_b)
    open(path, 'wb').write(blob)
    return (f'{name}: prints painted out on ' + ', '.join(f'the {jb["what"]} ({"left" if jb["side"] > 0 else "right"} flank, {jb["skin"]} skin pixels in its view)' for jb in jobs)
            + f'; triangles painted {int(paint.sum())}; colour pixels changed {int(inner.sum())} inside triangles and {int(spread.sum())} of spread colour round them ({shared} shared with triangles outside the prints); '
              f'colour blocks written again {cblocks} of {th * tw // 256} in {cplaces} places; bump blocks {nblocks} of {size * size // 256} in {nplaces} places; '
              f'colour picture {len(cjpg)} to {len(cout)} bytes, bump picture {len(njpg)} to {len(nout)} bytes; file {len(blob)} bytes')

if __name__ == '__main__':
    done = main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    if done: print(done)
