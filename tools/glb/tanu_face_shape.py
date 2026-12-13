#!/usr/bin/env python3
"""Tanu in the game: her lower face, chin and neck get the shape her character sheet draws.

Her head (t4nu's HAIRLINE Sky) is a rough block under the painting. Seen from the side her mouth sits a centimetre
behind where the sheet's two side views draw it (lips 2.1 cm behind the tip of the nose on the model, 1.1 cm on the
sheet), the whole lower face is one flat plate, and the turtleneck's roll stands out right under the chin, so from
three-quarters and below the chin looks pressed down onto the collar.

This reshapes the lower face and the neck, moving every point only straight forward or back (along z): from the front
each point of the painting stays exactly where it was, so the face looks as drawn, and only the three-quarter, side and
low views change.
 - The middle line of the face, from under the nose to the chin, comes forward to the sheet's profile (PROFILE, read
   off the side views 02 and 04 of the HAIRLINE Sky pack at 2.322 mm a pixel, set at her model's nose tip): the lips
   about a centimetre, the chin a few millimetres and its bottom more, so the chin ends in a firm edge over the neck
   instead of rounding away into it. Across the face the move fades as a bell (WIDE) about the middle,
   so the mouth's corners come forward less than its middle and the cheeks less still: the mouth and chin round
   forward over the teeth as on a real face, instead of sitting in a flat plate.
 - The front of the neck and the turtleneck's roll go back (NECK, head and body pieces, the front only), so a slim neck
   shows between the chin and the collar as on the sheet.
 - Everything between (under the chin, the jaw's sides, the cheeks under the hair) follows smoothly, a harmonic fill
   over the mesh; the eyes, nose, brows, top and back of the head, the ears and the hair shell stay where they are.
Normals turn with the surface. Pictures, UVs, colours, skinning and the look attribute are untouched.

    python3 tools/glb/tanu_face_shape.py public/characters/tanu.glb [out.glb]

Run it on her model after tanu_hair_sides.py and before tanu_mouth.py (the mouth is cut into the new shape; the
mouth's landmarks in src/engine/face.js, FIX.tanu abs, are at the new depths). Marks the mesh (extras.tanuFaceShape)
and does nothing if run again. Needs numpy, scipy.
"""
import json, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lobby_hand_prints import read, view, pieces

MARK = 'face shape, 1'
XM = 0.0108                                   # the middle of her face, half way between her eyes
S = 2000                                      # her front view: half a millimetre a pixel
BOX = (XM - 0.11, XM + 0.11, 1.36, 1.64)
# the sheet's profile, height and depth (metres), under the nose to under the chin
PROFILE = [(1.5006, 0.0838), (1.4982, 0.0840), (1.4959, 0.0856), (1.4936, 0.0862), (1.4913, 0.0861), (1.4889, 0.0842),
           (1.4866, 0.0817), (1.4843, 0.0808), (1.4820, 0.0806), (1.4797, 0.0813), (1.4773, 0.0795), (1.4750, 0.0760),
           (1.4727, 0.0725), (1.4704, 0.0705), (1.4681, 0.0694), (1.4657, 0.0691), (1.4634, 0.0691), (1.4611, 0.0691),
           (1.4588, 0.0685), (1.4564, 0.0672), (1.4541, 0.0646), (1.4518, 0.0544)]
BAND = (1.4505, 1.4535, 1.498, 1.505)         # the profile counts fully between the middle two heights, fading to
                                              # nothing at the outer two (the neck under the chin, the nose's underside)
WIDE = (0.012, 0.022, 1.456, 1.465)           # metres: the bell across the face (its standard deviation), narrow at
                                              # the chin's bottom (the first, at and under the third height) and wide
                                              # from the fourth height up: the jaw beside the chin is not the chin
NECK = [(1.4475, 0.0), (1.444, 0.003), (1.438, 0.007), (1.43, 0.007), (1.42, 0.0065), (1.41, 0.005), (1.40, 0.0025),
        (1.39, 0.0)]                          # how far back the front of the neck and the turtleneck's roll go
NECK_W = (0.02, 0.05)                         # ... across the neck: fully within the first of the middle, none past the second
FIXED = dict(top=1.515, back=-0.005, side=0.072, low=1.39)   # head points that never move


def zbuffer(P, I, box):
    """front-most depth per pixel, looking down -z"""
    x0, x1, y0, y1 = box; W = int(round((x1 - x0) * S)); H = int(round((y1 - y0) * S))
    zb = np.full((H, W), -np.inf); T = P[I]
    c = (T[:, :, 0].max(1) > x0) & (T[:, :, 0].min(1) < x1) & (T[:, :, 1].max(1) > y0) & (T[:, :, 1].min(1) < y1)
    for k in np.nonzero(c)[0]:
        t = np.stack([(T[k, :, 0] - x0) * S - 0.5, (y1 - T[k, :, 1]) * S - 0.5], -1)
        xa = max(int(np.floor(t[:, 0].min())), 0); xb = min(int(np.ceil(t[:, 0].max())), W - 1)
        ya = max(int(np.floor(t[:, 1].min())), 0); yb = min(int(np.ceil(t[:, 1].max())), H - 1)
        if xa > xb or ya > yb: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
        (ax, ay), (bx, by), (cx, cy) = t
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-12: continue
        w1 = ((gx - ax) * (cy - ay) - (cx - ax) * (gy - ay)) / area
        w2 = ((bx - ax) * (gy - ay) - (gx - ax) * (by - ay)) / area
        w0 = 1 - w1 - w2
        z = w0 * T[k, 0, 2] + w1 * T[k, 1, 2] + w2 * T[k, 2, 2]
        sub = zb[ya:yb + 1, xa:xb + 1]
        ok = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6) & (z > sub)
        sub[ok] = z[ok]
    zb[~np.isfinite(zb)] = np.nan
    return zb


def sample(img, box, x, y):
    """bilinear, nan where any of the four pixels is nan"""
    x0, x1, y0, y1 = box; H, W = img.shape
    u = (np.asarray(x) - x0) * S - 0.5; v = (y1 - np.asarray(y)) * S - 0.5
    i = np.clip(np.floor(u).astype(int), 0, W - 2); j = np.clip(np.floor(v).astype(int), 0, H - 2)
    fu = np.clip(u - i, 0, 1); fv = np.clip(v - j, 0, 1)
    return (img[j, i] * (1 - fu) + img[j, i + 1] * fu) * (1 - fv) + (img[j + 1, i] * (1 - fu) + img[j + 1, i + 1] * fu) * fv


def sstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def middle_move(zt):
    """how far the middle line comes forward, per row of her front view (rows run down from BOX's top)"""
    H, W = zt.shape; c = W // 2
    ys = BOX[3] - (np.arange(H) + 0.5) / S
    mid = np.nanmedian(zt[:, c - 2:c + 3], 1)
    py, pz = np.array(PROFILE)[::-1].T
    move = np.interp(ys, py, pz) - mid
    move[~np.isfinite(move)] = 0
    move = gaussian_filter1d(move, 3)                              # 1.5 mm: the sheet is drawn at 2.3 mm a pixel
    return ys, move * sstep(BAND[0], BAND[1], ys) * (1 - sstep(BAND[2], BAND[3], ys))


def main(src, dst):
    b, j, bin0 = read(src)
    mesh = j['meshes'][0]; ex = mesh.get('extras') or {}
    if ex.get('tanuFaceShape') == MARK:
        print('already done'); return
    if ex.get('tanuMouth'):
        sys.exit('her mouth is already cut: run this on the model before tools/glb/tanu_mouth.py')
    pr = mesh['primitives'][0]
    Pv = view(b, j, bin0, pr['attributes']['POSITION']); P = np.array(Pv, np.float64)
    Nv = view(b, j, bin0, pr['attributes']['NORMAL']); N = np.array(Nv, np.float64)
    I = np.array(view(b, j, bin0, pr['indices'])).reshape(-1, 3).astype(np.int64)
    lab = pieces(P.astype(np.float32), I)
    k = np.argmin(np.linalg.norm(P - [0.007, 1.484, 0.07], axis=1))
    head = lab[np.nonzero((I == k).any(1))[0][0]]
    # the body: what lies in front of the head's lowest neck, under the collar's front
    m = (np.abs(P[:, 0] - XM) < 0.02) & (P[:, 1] > 1.40) & (P[:, 1] < 1.42) & (P[:, 2] > 0.045)
    tl = lab[m[I].any(1)]; tl = tl[tl != head]
    body = np.bincount(tl).argmax()
    tris = (lab == head) | (lab == body)
    # one point per place (texture seams split vertices)
    _, grp = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); grp = grp.ravel()
    G = grp.max() + 1
    Pg = np.zeros((G, 3)); Pg[grp] = P
    Ng = np.zeros((G, 3)); np.add.at(Ng, grp, N); Ng /= np.maximum(np.linalg.norm(Ng, axis=1, keepdims=True), 1e-12)
    isH = np.zeros(G, bool); isH[grp[I[lab == head].ravel()]] = True
    isB = np.zeros(G, bool); isB[grp[I[lab == body].ravel()]] = True
    x, y, z = Pg[:, 0], Pg[:, 1], Pg[:, 2]

    # the face: what her front view shows of the head, from the chin up
    zt = zbuffer(P, I[lab == head], BOX)
    ys, move = middle_move(zt)
    front = isH & (Ng[:, 2] > 0.3) & (z >= sample(zt, BOX, x, y) - 0.0015) & (y >= BAND[0])
    wide = WIDE[0] + (WIDE[1] - WIDE[0]) * sstep(WIDE[2], WIDE[3], y)
    bell = np.exp(-0.5 * ((x - XM) / wide) ** 2)
    delta = np.zeros(G); known = np.zeros(G, bool)
    delta[front] = (np.interp(y, ys[::-1], move[::-1]) * bell)[front]; known[front] = True
    # the neck's front and the turtleneck's roll go back
    ny, nb = zip(*NECK[::-1])
    back = np.interp(y, ny, nb) * (1 - sstep(NECK_W[0], NECK_W[1], np.abs(x - XM))) * sstep(0.0, 0.02, z)
    neck = (isH | isB) & ~known & (y < NECK[0][0]) & (y > NECK[-1][0])
    delta[neck] = -back[neck]; known[neck] = True
    # what never moves: the top, back and sides of the head, the body away from the neck
    still = (isH & ~known & ((y > FIXED['top']) | (z < FIXED['back']) | (np.abs(x - XM) > FIXED['side']) | (y < FIXED['low']))) | (isB & ~known)
    known |= still
    # everything else on the head follows smoothly: a harmonic fill over the mesh
    E = grp[I[lab == head]]
    r = np.concatenate([E[:, 0], E[:, 1], E[:, 2], E[:, 1], E[:, 2], E[:, 0]])
    c = np.concatenate([E[:, 1], E[:, 2], E[:, 0], E[:, 0], E[:, 1], E[:, 2]])
    A = coo_matrix((np.ones(len(r)), (r, c)), shape=(G, G)).tocsr(); A.data[:] = 1
    deg = np.asarray(A.sum(1)).ravel()
    free = isH & ~known
    fi = np.nonzero(free)[0]; ki = np.nonzero(known)[0]
    L = coo_matrix((deg, (np.arange(G), np.arange(G))), shape=(G, G)).tocsr() - A
    delta[fi] = spsolve(L[fi][:, fi].tocsc(), -L[fi][:, ki] @ delta[ki])
    for name, msk in (('face', front), ('neck', neck), ('between', free)):
        if msk.any(): print(f'{name}: {msk.sum()} points, forward up to {delta[msk].max() * 1000:.1f} mm, back up to {-delta[msk].min() * 1000:.1f} mm')

    # new positions; normals turn as the surface turns
    def normals(Q):
        T = Q[I[tris]]; fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        n = np.zeros((G, 3))
        for k in range(3): np.add.at(n, grp[I[tris][:, k]], fn)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    Q = P.copy(); Q[:, 2] += delta[grp]
    n0, n1 = normals(P), normals(Q)
    ax = np.cross(n0, n1); s = np.linalg.norm(ax, axis=1); cth = np.clip((n0 * n1).sum(1), -1, 1)
    vs = np.zeros(len(P), bool); vs[I[tris].ravel()] = True
    g = grp[vs]; k = ax[g] / np.maximum(s[g], 1e-12)[:, None]; th = np.arctan2(s[g], cth[g])[:, None]
    v = N[vs]
    Nn = v * np.cos(th) + np.cross(k, v) * np.sin(th) + k * (k * v).sum(1, keepdims=True) * (1 - np.cos(th))
    N2 = N.copy(); N2[vs] = Nn / np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
    Pv[:, 2] = Q[:, 2].astype(np.float32); Nv[:] = N2.astype(np.float32)
    acc = j['accessors'][pr['attributes']['POSITION']]
    acc['min'] = [float(v) for v in Q.min(0).astype(np.float32)]; acc['max'] = [float(v) for v in Q.max(0).astype(np.float32)]
    mesh.setdefault('extras', {})['tanuFaceShape'] = MARK
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    old = int.from_bytes(b[12:16], 'little')
    out = b[:12] + len(js).to_bytes(4, 'little') + b[16:20] + js + b[20 + old:]
    out[8:12] = len(out).to_bytes(4, 'little')
    open(dst, 'wb').write(out)
    print('moved', int((np.abs(delta[grp[vs]]) > 0.0005).sum()), 'vertices more than half a millimetre; wrote', dst)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
