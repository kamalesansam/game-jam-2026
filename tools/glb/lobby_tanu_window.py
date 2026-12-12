#!/usr/bin/env python3
"""The lobby's Tanu: a clean edge to the opening in her hair, around the face.

Her model is two pieces at the head: a whole head (face, skull, painted hair), and a shell of hair standing 2 to 4 cm
in front of it, with a window cut in the shell for the face. The window was cut along the shell's triangles, so its
edge is a saw-tooth, and steep little walls run from that edge down toward the face, carrying stray texture (dark and
orange streaks). Seen a little from the side or from below, that is the broken frame around her face.

This opens the shell further, along a smooth, rounded outline, and takes the walls away with it. The outline is the old
window grown by 6 mm, joined with the skin of the head underneath (so the forehead shows up to its own painted
hairline, and the shell's edge lies over painted hair everywhere: hair over hair, not a line across the skin).
Nothing is moved and no texture is touched: the vertices of the shell that fall inside the outline get alpha 0 in
COLOR_0 (it was white everywhere), and the material becomes alphaMode MASK, so the cut runs through the triangles
along the outline and not along their edges. Behind the opening is her own head, which carries the same painting.
The head under the hair is also darkened a little in COLOR_0, as the hair would shade it (see below).

The opening runs on down to just under the chin (Y_LO, Y_HI), so the shell's edge is as smooth beside the jaw as it
is beside the brow. The jaw itself is the head's own painting, and nothing here touches it (the owner drew that
line, 2026-12-12).

    python3 tools/glb/lobby_tanu_window.py public/home/lobby/avatars/tanu.glb [outline.png]

Run it on the file in place, after tools/glb/lobby_tanu_hems.mjs. It can be run again: the alpha is set afresh.
Needs numpy, scipy and opencv-python-headless.
"""
import json, struct, sys
import numpy as np, cv2
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

S = 2000                                   # the front view the outline is drawn in: half a millimetre a pixel
X0, X1, Y0, Y1 = -0.125, 0.125, 1.40, 1.68  # metres, the model's own axes (x across, y up, z out of the face)
GROW = 0.006                               # how far past the old saw-tooth edge the opening goes
SKIN = 0.004                               # and how far past the skin of the head underneath
SMOOTH = 0.004                             # rounds the outline and its corners
Y_LO, Y_HI = 1.430, 1.445                  # just under the chin: there the opening fades back to the old edge
UNDER, SHADE = 0.008, 0.6                  # the head under the hair: how far in the shade deepens, and what it keeps of its light there
REACH = 0.12                               # hair this near, straight out from the skin, shades it
SOFT = 0.005                               # alpha runs 0 to 1 over this much either side of the outline (about a triangle)

def read(path):
    b = bytearray(open(path, 'rb').read())
    jl = struct.unpack('<I', b[12:16])[0]
    return b, json.loads(bytes(b[20:20 + jl])), 20 + jl + 8

def view(b, j, bin0, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = np.dtype({5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']])
    off = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.ndarray((a['count'], n), dtype=dt, buffer=b, offset=off, strides=(bv.get('byteStride') or dt.itemsize * n, dt.itemsize))

def image(b, j, bin0, i):
    bv = j['bufferViews'][j['images'][i]['bufferView']]; o = bin0 + bv.get('byteOffset', 0)
    return bytes(b[o:o + bv['byteLength']])

def paint(T, U, tex, H, Wd):
    """the triangles T (n,3,3) with their uvs U (n,3,2), drawn from the front with the texture, nearest surface on top"""
    img = np.zeros((H, Wd, 3), np.uint8); zb = np.full((H, Wd), -1e9, np.float32)
    th, tw = tex.shape[:2]
    sx = (T[:, :, 0] - X0) * S; sy = (Y1 - T[:, :, 1]) * S; Z = T[:, :, 2]
    for i in range(len(T)):
        ax, ay, bx, by, cx, cy = sx[i, 0], sy[i, 0], sx[i, 1], sy[i, 1], sx[i, 2], sy[i, 2]
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-6: continue
        xa, xb = int(max(0, np.floor(min(ax, bx, cx)))), int(min(Wd - 1, np.ceil(max(ax, bx, cx))))
        ya, yb = int(max(0, np.floor(min(ay, by, cy)))), int(min(H - 1, np.ceil(max(ay, by, cy))))
        if xa > xb or ya > yb: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0 = ((bx - gx) * (cy - gy) - (cx - gx) * (by - gy)) / area; w1 = ((cx - gx) * (ay - gy) - (ax - gx) * (cy - gy)) / area; w2 = 1 - w0 - w1
        z = w0 * Z[i, 0] + w1 * Z[i, 1] + w2 * Z[i, 2]
        sub = zb[ya:yb + 1, xa:xb + 1]
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4) & (z > sub)
        if not m.any(): continue
        u = w0 * U[i, 0, 0] + w1 * U[i, 1, 0] + w2 * U[i, 2, 0]; v = w0 * U[i, 0, 1] + w1 * U[i, 1, 1] + w2 * U[i, 2, 1]
        sub[m] = z[m]
        img[ya:yb + 1, xa:xb + 1][m] = tex[np.clip((v * th).astype(int), 0, th - 1), np.clip((u * tw).astype(int), 0, tw - 1)][m]
    return img

def blocked(O, D, tris, reach):
    """for each ray (origin O, direction D): 1 where it meets one of the triangles within reach, else 0"""
    v0 = tris[:, 0][None]; e1 = (tris[:, 1] - tris[:, 0])[None]; e2 = (tris[:, 2] - tris[:, 0])[None]
    out = np.zeros(len(O), np.float32)
    for s_ in range(0, len(O), 256):
        o = O[s_:s_ + 256, None, :].astype(np.float32); d = D[s_:s_ + 256, None, :].astype(np.float32)
        pv = np.cross(d, e2); det = (e1 * pv).sum(-1)
        ok = np.abs(det) > 1e-12; inv_ = 1.0 / np.where(ok, det, 1)
        tv = o - v0; u = (tv * pv).sum(-1) * inv_
        qv = np.cross(tv, e1); v = (d * qv).sum(-1) * inv_
        dist = (e2 * qv).sum(-1) * inv_
        out[s_:s_ + 256] = (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (dist > 0) & (dist < reach)).any(axis=1)
    return out

def main(path, look=None):
    b, j, bin0 = read(path)
    mesh = next(m for m in j['meshes'] if m.get('name') == 'tanu')
    prims = mesh['primitives']; prim = prims[0]; att = prim['attributes']   # after lobby_tanu_look.py she is two primitives on the same vertices
    P = np.array(view(b, j, bin0, att['POSITION']))
    I = np.concatenate([np.array(view(b, j, bin0, p['indices'])).reshape(-1, 3) for p in prims]).astype(np.int64)
    col = view(b, j, bin0, att['COLOR_0'])           # written in place below
    assert col.shape[1] == 4 and col.dtype == np.uint8, 'COLOR_0 must be VEC4 of bytes'

    # the pieces of the mesh: vertices split along texture seams are joined by position first
    _, inv = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
    W = inv[I]; nv = inv.max() + 1
    r = np.concatenate([W[:, 0], W[:, 1], W[:, 2]]); c = np.concatenate([W[:, 1], W[:, 2], W[:, 0]])
    _, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(nv, nv)), directed=False)
    piece = lab[inv]                                  # per vertex
    # the head is the piece that owns the tip of the nose: the foremost vertex in the middle of the face
    mid = (np.abs(P[:, 0]) < 0.015) & (P[:, 1] > 1.49) & (P[:, 1] < 1.53)
    head = piece[np.where(mid)[0][P[mid, 2].argmax()]]

    # the shell's front, seen from the front: where it covers, and the window in it
    T = P[I]; ctr = T.mean(axis=1)
    front = (piece[I[:, 0]] != head) & (ctr[:, 2] > 0.02) & (ctr[:, 1] > Y0) & (ctr[:, 1] < Y1) & (np.abs(ctr[:, 0]) < X1)
    H, Wd = int((Y1 - Y0) * S), int((X1 - X0) * S)
    cover = np.zeros((H, Wd), np.uint8)
    for t in T[front]:
        cv2.fillConvexPoly(cover, np.stack([(t[:, 0] - X0) * S, (Y1 - t[:, 1]) * S], 1).astype(np.int32), 1)
    _, holes = cv2.connectedComponents((cover == 0).astype(np.uint8))
    window = holes == holes[int((Y1 - 1.53) * S), int((0 - X0) * S)]      # the hole that holds the middle of the face

    # the head underneath, painted, seen from the front: where it is skin
    tex = cv2.imdecode(np.frombuffer(image(b, j, bin0, j['textures'][j['materials'][prim['material']]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']), np.uint8), cv2.IMREAD_COLOR)
    UV = np.array(view(b, j, bin0, att['TEXCOORD_0']))
    face = (piece[I[:, 0]] == head) & (ctr[:, 2] > 0) & (ctr[:, 1] > Y0) & (ctr[:, 1] < Y1) & (np.abs(ctr[:, 0]) < X1)
    lab_ = cv2.cvtColor(paint(T[face], UV[I][face], tex, H, Wd), cv2.COLOR_BGR2LAB).astype(np.int32)
    skin = ((lab_[..., 0] > 95) & (lab_[..., 1] > 132) & (lab_[..., 2] > 140)).astype(np.uint8)
    disc = lambda m: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(2 * m * S) | 1, int(2 * m * S) | 1))
    skin = cv2.morphologyEx(skin, cv2.MORPH_OPEN, disc(0.0015))            # stray specks out
    skin = cv2.morphologyEx(skin, cv2.MORPH_CLOSE, disc(0.012))            # eyes, brows, lips and the strands on the forehead closed over
    _, parts = cv2.connectedComponents(skin)
    skin = ndi.binary_fill_holes(parts == parts[int((Y1 - 1.52) * S), int((0.03 - X0) * S)]).astype(np.uint8)   # the part that holds a cheek

    # the new outline: the window grown, joined with the skin grown, and rounded
    big = cv2.dilate(window.astype(np.uint8), disc(GROW)) | cv2.dilate(skin, disc(SKIN))
    big = cv2.GaussianBlur(big.astype(np.float32), (0, 0), SMOOTH * S) > 0.5
    sd = (ndi.distance_transform_edt(~big) - ndi.distance_transform_edt(big)) / S
    yy = (Y1 - (np.arange(H) + 0.5) / S)[:, None]
    t = np.clip((yy - Y_LO) / (Y_HI - Y_LO), 0, 1); t = t * t * (3 - 2 * t)
    sd = sd + (1 - t) * 0.2                           # below the mouth: closed, the old edge stands

    if look:   # a picture to check the outline by: the head's painting, the old window (orange), its skin (blue), the new outline (green)
        vis = (paint(T[face], UV[I][face], tex, H, Wd) * 0.75).astype(np.uint8)
        for mask, colour in ((window, (0, 160, 255)), (skin, (255, 120, 60)), (sd < 0, (80, 255, 80))):
            cv2.drawContours(vis, cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, colour, 1)
        cv2.imwrite(look, vis)

    sel = (piece != head) & (P[:, 2] > 0.02) & (P[:, 1] > Y0 + 0.02) & (P[:, 1] < Y1 - 0.02) & (np.abs(P[:, 0]) < X1 - 0.01)
    px = np.clip(((P[sel, 0] - X0) * S).astype(int), 0, Wd - 1); py = np.clip(((Y1 - P[sel, 1]) * S).astype(int), 0, H - 1)
    alpha = np.full(len(P), 255, np.uint8)
    alpha[sel] = np.round(np.clip(0.5 + sd[py, px] / (2 * SOFT), 0, 1) * 255).astype(np.uint8)
    col[:, 3] = alpha

    # The lobby draws no cast shadows, so the head under the hair was lit as if the hair were not there: the warm light
    # from behind put orange streaks on the temple, the ear and the side of the cheek, which show through the gap between
    # the face and the hair. Those parts are darkened as the hair would shade them (lobby3d.js applies COLOR_0 to the
    # highlights too). Two measures, the larger wins:
    #   from the front: the part of the head the shell still covers, full light at the shell's edge, darkest UNDER in;
    #   from the side: where a line straight out of the skin runs into the hair within REACH (the sides of the head).
    under = (cover == 1) & (sd > 0)                                          # still covered after the opening
    depth = ndi.distance_transform_edt(under) / S                           # metres in from the shell's edge
    k = np.clip(depth / UNDER, 0, 1); k = k * k * (3 - 2 * k)
    hs = np.where((piece == head) & (P[:, 1] > Y0 + 0.02) & (P[:, 1] < Y1 - 0.02) & (np.abs(P[:, 0]) < X1 - 0.01))[0]
    hx = np.clip(((P[hs, 0] - X0) * S).astype(int), 0, Wd - 1); hy = np.clip(((Y1 - P[hs, 1]) * S).astype(int), 0, H - 1)
    shade = np.zeros(len(P), np.float32)
    shade[hs] = np.where(P[hs, 2] > -0.02, k[hy, hx], 0)
    N = np.array(view(b, j, bin0, att['NORMAL']))
    hair = (piece[I[:, 0]] != head) & (ctr[:, 1] > Y0 - 0.02) & ~(alpha[I] < 128).all(axis=1)   # what is left of the shell
    side = hs[np.abs(P[hs, 0]) > 0.030]                                      # not the middle of the face: nose and eyes keep their light
    hit = blocked(P[side] + N[side] * 0.002, N[side], T[hair], REACH)
    wx = np.clip((np.abs(P[side, 0]) - 0.030) / 0.016, 0, 1)
    ray = np.zeros(len(P), np.float32); ray[side] = hit * wx * wx * (3 - 2 * wx)
    # soften over the surface: each vertex takes the mean of itself and its neighbours, a few times (joined vertices as one)
    acc = np.zeros(nv, np.float32); cnt = np.zeros(nv, np.float32)
    np.maximum.at(acc, inv, ray); val = acc.copy()
    for _ in range(4):
        tot = val.copy(); cnt[:] = 1
        for a_, b_ in ((0, 1), (1, 2), (2, 0)):
            np.add.at(tot, W[:, a_], val[W[:, b_]]); np.add.at(cnt, W[:, a_], 1)
            np.add.at(tot, W[:, b_], val[W[:, a_]]); np.add.at(cnt, W[:, b_], 1)
        val = tot / cnt
    shade = np.maximum(shade, val[inv] * (piece == head))
    tv = np.clip((P[:, 1] - Y_LO) / (Y_HI - Y_LO), 0, 1); tv = tv * tv * (3 - 2 * tv)     # and nothing below the chin
    rgb = np.round((1 - (1 - SHADE) * shade * tv) * 255).astype(np.uint8)
    col[:, 0] = col[:, 1] = col[:, 2] = rgb

    for p in prims:
        mat = j['materials'][p['material']]
        mat['alphaMode'] = 'MASK'; mat['alphaCutoff'] = 0.5

    # write: the same binary chunk (only those alpha bytes differ), the json with the material's new mode
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    binc = bytes(b[bin0:])
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binc)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binc), 0x004E4942) + binc
    open(path, 'wb').write(out)
    print(f'head piece {head}; shell vertices in front of the face {int(sel.sum())}; opened (alpha under half) {int((alpha < 128).sum())}; on the edge {int(((alpha > 0) & (alpha < 255)).sum())}; head vertices shaded {int((rgb < 255).sum())}')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
