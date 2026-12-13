#!/usr/bin/env python3
"""Tanu in the game: the sides of her hair are painted with her own waves, from the back of her head.

Her hair is a painted shell (the strand groom is gone, as in the lobby: tools/glb/lobby_tanu_look.py). Its painting was
drawn from her sheet's front and back views, so on the sides of the head, from just behind the face to just before the
back, it is smeared: long streaks run round the head, with pale grey-pink patches in them. The lobby looks at her from
the front and never sees them. The game does (from behind, beside her, close up), and there they read as pale blotches
on the hair.

What this does to the file, and nothing else: on the outer piece (the coat and the hair shell in one), where the look
says it is hair (_LOOK, from the look tool), the colour picture is painted again.
  - The head is looked at unrolled (round the head across, height up), the outermost surface winning, so the hair is in
    one piece however the picture is cut into islands.
  - Pale specks (bright and grey, where the waves' own lights are bright and auburn) are filled in from round them,
    except in front, where the hair frames the face as the sheet paints it.
  - The smeared sides, from FRONT to BACK degrees round from the face on each side, take the waves painted further round
    toward the back of the head (SHIFT degrees on), at the same height: the same dark roots and auburn ends, moved round,
    not mirrored. They fade in from the hair that frames the face and out into the back's own waves, and out over the
    crown (TOP).
  - It is painted back through each triangle's own place in the colour picture, and the spread colour round those places
    is made again from the new colours. The bump picture is made again there by its own recipe
    (tools/avatar/detail_normal.py). Both pictures are JPEGs, and only their 16-pixel blocks that changed are written
    (jpegtran, each picture's own tables), as in tools/glb/lobby_hand_prints.py, whose parts this uses.
No vertex moves; the face, the hair that frames it, the back of the hair and the coat stay as they are:
  - round the face's window in the shell (COLOR_0 alpha under 1: the window tool's smooth opening) the shell carries the
    sheet's cheeks and temples, and bits of it show at the window's edge, so it keeps its painting for WINDOW_RINGS[0]
    rings of triangles and takes the new one in over WINDOW_RINGS[1] more;
  - every 16-pixel block of either picture that holds a texel of the face's own piece is not written at all, so the face
    reads bit for bit what it read before (a block written again shifts every pixel in it a little).

    python3 tools/glb/tanu_hair_sides.py public/characters/tanu.glb [folder for before/after views]

Run it on the game's copy after the lobby tools (the game's file is the lobby's, public/home/lobby/avatars/tanu.glb,
with this on top; the lobby's own copy is left without it). It marks the colour picture and does nothing if run again.
Needs numpy, scipy, opencv-python-headless, Pillow, and jpegtran from libjpeg-turbo 2.1 or later on the PATH.
"""
import io, json, os, struct, sys, tempfile
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lobby_hand_prints import read, view, image_bytes, blur, bary, box_of, pieces, at, detail_normal, write_blocks, PAD

MARK = 'hair sides painted, 1'
S, R0, Y0, Y1 = 2000, 0.11, 1.22, 1.72     # the unrolled view: pixels a metre (round a cylinder of radius R0; the shell's own paint is about 1,330 texels a metre), and its heights
FRONT, BACK = 48, 134                      # degrees round from the face, each side: the smeared band
FRONT_FEATHER, BACK_FEATHER = 14, 10       # degrees: the new waves fade in over these, into the hair that frames the face and into the back's own waves
SHIFT = 92                                 # degrees: the waves are taken this much further round, toward the back
TOP, TOP_FEATHER = 1.64, 0.03              # metres: over the crown the copy fades out (an unrolled view is poor where the shell lies flat)
PALE_LUM, PALE_SAT, PALE_FRONT = 0.05, 0.33, 34   # a pale speck: brighter than this (linear light) and greyer than this (HSV saturation); none is looked for nearer the face than PALE_FRONT degrees
HAIR = 0.5                                 # a vertex is hair where its look's cap (_LOOK z: 1 cloth, 0.1 hair) is under this
GUARD = 4                                  # texels: the spread colour of any island that is not painted is left alone this far out
WINDOW_RINGS = 2, 3                        # the face's window in the shell (COLOR_0 alpha under 1, tools/glb/lobby_tanu_window.py): left as painted this many rings of
                                           # triangles round it, then faded in over that many more (a ring is about 7 mm)

def unrolled(T, ids, cx, cz):
    """the head unrolled, a full turn: for each pixel the triangle (its number in ids, -1 for none) and its corners' weights; the outermost surface wins"""
    Wd, Hd = int(round(2 * np.pi * R0 * S)), int(round((Y1 - Y0) * S))
    ang = np.arctan2(T[..., 0] - cx, T[..., 2] - cz); rad = np.hypot(T[..., 0] - cx, T[..., 2] - cz)
    tid = np.full((Hd, Wd), -1, np.int64); wgt = np.zeros((Hd, Wd, 3), np.float32); zb = np.full((Hd, Wd), -1e9, np.float32)
    for k in range(len(T)):
        a = ang[k].copy()
        if a.max() - a.min() > np.pi: a[a < 0] += 2 * np.pi            # a triangle across the back: drawn at both ends of the view
        for shift in (0.0, -2 * np.pi):
            tc = np.stack([(a + shift + np.pi) * R0 * S - 0.5, (Y1 - T[k, :, 1]) * S - 0.5], -1)
            xa, xb, ya, yb = box_of(tc, Wd, Hd)
            if xa > xb or ya > yb or tc[:, 0].max() < 0: continue
            gx, gy = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
            w0, w1, w2, area = bary(gx, gy, tc)
            if abs(area) < 1e-9: continue
            z = w0 * rad[k, 0] + w1 * rad[k, 1] + w2 * rad[k, 2]
            sub = zb[ya:yb + 1, xa:xb + 1]; ok = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4) & (z > sub)
            if not ok.any(): continue
            sub[ok] = z[ok]; tid[ya:yb + 1, xa:xb + 1][ok] = ids[k]
            ww = wgt[ya:yb + 1, xa:xb + 1]; ww[..., 0][ok] = w0[ok]; ww[..., 1][ok] = w1[ok]; ww[..., 2][ok] = w2[ok]
    return tid, wgt

def smoothstep(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)

def pale(rgb, hair, deg, up):
    """bright grey specks on the hair, away from the face"""
    rgb8 = np.clip(rgb, 0, 255).astype(np.uint8)
    lum = ((rgb8.astype(np.float32) / 255) ** 2.2) @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    sat = cv2.cvtColor(rgb8, cv2.COLOR_RGB2HSV)[..., 1].astype(np.float32) / 255
    return (lum > PALE_LUM) & (sat < PALE_SAT) & (hair > 0.5) & (np.abs(deg) > PALE_FRONT) & (up < TOP)

def main(path, views=None):
    b, j, bin0 = read(path)
    mesh = next((m for m in j['meshes'] if m.get('name') == 'tanu'), None)
    assert mesh, 'this is not Tanu\'s model'
    prims = mesh['primitives']; att = prims[0]['attributes']
    assert '_LOOK' in att, 'her look is not on the model yet: run tools/glb/lobby_tanu_look.py first'
    mat = j['materials'][prims[0]['material']]
    ci = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; ni = j['textures'][mat['normalTexture']['index']]['source']
    cimg, nimg = j['images'][ci], j['images'][ni]
    if cimg.get('extras', {}).get('hairSides') == MARK:
        print('already done: the colour picture carries the mark'); return
    P = np.array(view(b, j, bin0, att['POSITION'])); UV = np.array(view(b, j, bin0, att['TEXCOORD_0'])); L = np.array(view(b, j, bin0, att['_LOOK']))
    I = np.concatenate([np.array(view(b, j, bin0, p['indices'])).reshape(-1, 3) for p in prims]).astype(np.int64)
    cjpg, njpg = image_bytes(b, j, bin0, ci), image_bytes(b, j, bin0, ni)
    src = Image.open(io.BytesIO(cjpg)); assert src.format == 'JPEG' and src.mode == 'RGB', 'the colour picture must be an RGB JPEG'
    old8 = np.asarray(src); tex = old8.astype(np.float32); th, tw = tex.shape[:2]
    T = P[I]; U = UV[I] * np.array([tw, th], np.float32)
    pc = pieces(P, I); outer = pc[np.argmax(T[..., 1].max(1))]
    hv = np.clip((1 - L[:, 2]) / 0.9, 0, 1)                                                  # hair weight a vertex, from the look's cap
    # the face's window in the shell, and a few rings of triangles round it, keep their painting: near the window the
    # shell carries the sheet's cheeks and temples, and bits of it show at the window's edge
    alpha = np.array(view(b, j, bin0, att['COLOR_0']))[:, 3].astype(np.float32) / (255.0 if j['accessors'][att['COLOR_0']]['componentType'] == 5121 else 1.0)
    _, inv = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel(); Wl = inv[I]
    ring = np.full(inv.max() + 1, 99, np.int32); ring[inv[alpha < 0.999]] = 0
    for r in range(1, sum(WINDOW_RINGS) + 1):
        hit = (ring[Wl] == r - 1).any(1); grow = np.unique(Wl[hit].ravel()); ring[grow] = np.minimum(ring[grow], r)
    win = np.clip((ring[inv] - WINDOW_RINGS[0]) / WINDOW_RINGS[1], 0, 1).astype(np.float32)
    hv_paint = hv * win
    sel = np.nonzero((pc == outer) & (T[..., 1].max(1) > Y0) & (T[..., 1].min(1) < Y1))[0]
    hverts = np.unique(I[sel][hv[I[sel]].min(1) > 0.5]); hp = P[hverts]; hp = hp[hp[:, 1] > 1.45]
    cx, cz = float(hp[:, 0].mean()), float(hp[:, 2].mean())                                  # the head's axis: the middle of the hair above the ears

    # ---- the head unrolled: its painting, how much of each pixel is hair, and where each pixel lies
    tid, wgt = unrolled(T[sel], sel, cx, cz); valid = tid >= 0; Hd, Wd = valid.shape
    t_ = np.maximum(tid, 0)
    uv = (U[t_] * wgt[..., None]).sum(2)
    V = cv2.remap(tex, (uv[..., 0] - 0.5).astype(np.float32), (uv[..., 1] - 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    V[~valid] = 0
    hair = (hv[I[t_]] * wgt).sum(2) * valid
    gy, gx = np.mgrid[0:Hd, 0:Wd]; deg = (gx + 0.5) / Wd * 360 - 180; up = Y1 - (gy + 0.5) / S

    # ---- pale specks filled in from round them
    speck = pale(V, hair, deg, up)
    speck = cv2.dilate(speck.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    C = cv2.inpaint(np.clip(V, 0, 255).astype(np.uint8), speck.astype(np.uint8), 6, cv2.INPAINT_TELEA).astype(np.float32)
    a_c = np.clip(blur(speck.astype(np.float32), 1.5) * 2, 0, 1) * (hair > 0.5)

    # ---- the sides: the waves further round, toward the back, at the same height
    s = np.abs(deg)
    w_side = np.minimum(smoothstep((s - (FRONT - FRONT_FEATHER)) / FRONT_FEATHER), smoothstep(((BACK + BACK_FEATHER) - s) / BACK_FEATHER))
    w_side *= smoothstep(((TOP + TOP_FEATHER) - up) / TOP_FEATHER)
    from_deg = np.sign(deg) * (s + SHIFT)
    mx = (((from_deg + 180) % 360) / 360 * Wd - 0.5).astype(np.float32); my = gy.astype(np.float32)
    Csrc = cv2.remap(C, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    hsrc = cv2.remap(hair.astype(np.float32), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    a_s = w_side * smoothstep((hsrc - 0.5) / 0.4)
    assert (a_s > 0.5).sum() > 0.2 * (hair > 0.5).sum(), 'the sides of the hair are not where this was written for'

    # ---- paint: every triangle of the shell in the band, through its own place in the picture
    A_c = np.zeros((th, tw), np.float32); A_s = np.zeros((th, tw), np.float32); LX = np.zeros((th, tw), np.float32); LY = np.zeros((th, tw), np.float32)
    paint = np.zeros(len(T), bool)
    ang = np.degrees(np.arctan2(T[..., 0] - cx, T[..., 2] - cz))
    for k in sel:
        h3 = hv_paint[I[k]]
        if h3.max() < 0.05: continue
        a = ang[k].copy()
        if a.max() - a.min() > 180: a[a < 0] += 360
        px = (a + 180) / 360 * Wd - 0.5; py = (Y1 - T[k, :, 1]) * S - 0.5                    # the corners in the unrolled view
        tu = U[k]; xa, xb, ya, yb = box_of(tu, tw, th)
        gxx, gyy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0, w1, w2, area = bary(gxx, gyy, tu)
        if abs(area) < 1e-9: continue
        ins = (w0 >= -1e-5) & (w1 >= -1e-5) & (w2 >= -1e-5)
        if not ins.any(): continue
        qx = (w0 * px[0] + w1 * px[1] + w2 * px[2])[ins]; qy = (w0 * py[0] + w1 * py[1] + w2 * py[2])[ins]
        qx = np.mod(qx + 0.5, Wd) - 0.5
        hh = (w0 * h3[0] + w1 * h3[1] + w2 * h3[2])[ins]
        ac = at(a_c, qx, qy, cv2.BORDER_WRAP) * hh; as_ = at(a_s, qx, qy, cv2.BORDER_WRAP) * hh
        if max(ac.max(), as_.max()) < 1e-3: continue
        paint[k] = True
        sub = (slice(ya, yb + 1), slice(xa, xb + 1))
        A_c[sub][ins] = np.maximum(A_c[sub][ins], ac); A_s[sub][ins] = np.maximum(A_s[sub][ins], as_)
        LX[sub][ins] = qx; LY[sub][ins] = qy
    ty, tx = np.nonzero((A_c > 0) | (A_s > 0))
    new = tex.copy()
    col_c = at(C, LX[ty, tx], LY[ty, tx], cv2.BORDER_WRAP); col_s = at(Csrc, LX[ty, tx], LY[ty, tx], cv2.BORDER_WRAP)
    step = tex[ty, tx] * (1 - A_c[ty, tx, None]) + col_c * A_c[ty, tx, None]
    new[ty, tx] = step * (1 - A_s[ty, tx, None]) + col_s * A_s[ty, tx, None]
    inner = (np.abs(new - tex) > 0.5).any(2)
    assert inner.any(), 'nothing to paint'

    # ---- the spread colour round those places (the picture's islands are padded with their edge colours): made again from the new colours
    near = cv2.dilate(inner.astype(np.uint8), np.ones((2 * PAD + 1, 2 * PAD + 1), np.uint8)) > 0
    coarse = cv2.resize(near.astype(np.uint8), (tw // 16, th // 16), interpolation=cv2.INTER_AREA) > 0
    ii = np.pad(coarse.astype(np.int64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    bx0, bx1 = np.clip(np.floor(U[..., 0].min(1) / 16).astype(int), 0, tw // 16 - 1), np.clip(np.floor(U[..., 0].max(1) / 16).astype(int), 0, tw // 16 - 1) + 1
    by0, by1 = np.clip(np.floor(U[..., 1].min(1) / 16).astype(int), 0, th // 16 - 1), np.clip(np.floor(U[..., 1].max(1) / 16).astype(int), 0, th // 16 - 1) + 1
    touch = (ii[by1, bx1] - ii[by0, bx1] - ii[by1, bx0] + ii[by0, bx0]) > 0
    island = np.zeros((th, tw), bool); other = np.zeros((th, tw), bool); mine = np.zeros((th, tw), bool)
    for k in np.nonzero(touch)[0]:
        tu = U[k]; xa, xb, ya, yb = box_of(tu, tw, th)
        gxx, gyy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0, w1, w2, area = bary(gxx, gyy, tu)
        if abs(area) < 1e-9: continue
        ins = (w0 >= -1e-5) & (w1 >= -1e-5) & (w2 >= -1e-5)
        island[ya:yb + 1, xa:xb + 1] |= ins
        if paint[k]: mine[ya:yb + 1, xa:xb + 1] |= ins
        else: other[ya:yb + 1, xa:xb + 1] |= ins
    shared = int((inner & other).sum())
    # only the spread that belongs to the painted places: nearer to them than to any other island, and never within GUARD
    # texels of one (its own spread is what its edges and its smaller mip levels read: the face's among them)
    d_other = cv2.distanceTransform((~other).astype(np.uint8), cv2.DIST_L2, 3); d_mine = cv2.distanceTransform((~mine).astype(np.uint8), cv2.DIST_L2, 3)
    redo = near & ~island & (old8.astype(np.int32).sum(2) > 12) & (d_mine < d_other) & (d_other > GUARD)
    out = new * island[..., None]; filled = island.astype(np.float32); k3 = np.ones((3, 3), np.float32)
    for _ in range(PAD + 8):
        nw = redo & (filled == 0) & (cv2.filter2D(filled, -1, k3, borderType=cv2.BORDER_CONSTANT) > 0)
        if not nw.any(): break
        s_ = cv2.filter2D(out, -1, k3, borderType=cv2.BORDER_CONSTANT); n_ = cv2.filter2D(filled, -1, k3, borderType=cv2.BORDER_CONSTANT)
        out[nw] = s_[nw] / n_[nw][:, None]; filled[nw] = 1
    spread = redo & (filled > 0); new[spread] = out[spread]
    new8 = np.where((inner | spread)[..., None], np.clip(np.round(new), 0, 255), old8).astype(np.uint8)
    # the face's own blocks of the picture are not written at all (a block written again shifts every pixel in it a little):
    # every 16-pixel block that holds a texel of the head piece, or one next to it, keeps its old bytes
    mid = (np.abs(P[:, 0]) < 0.015) & (P[:, 1] > 1.49) & (P[:, 1] < 1.53)
    head = pc[np.nonzero((I == np.where(mid)[0][P[mid, 2].argmax()]).any(1))[0][0]]
    assert head != outer, 'the face is not a piece of its own'
    face_px = np.zeros((th, tw), bool)
    for k in np.nonzero(pc == head)[0]:
        tu = U[k]; xa, xb, ya, yb = box_of(tu, tw, th, 2)
        gxx, gyy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0, w1, w2, area = bary(gxx, gyy, tu)
        if abs(area) < 1e-9: continue
        face_px[ya:yb + 1, xa:xb + 1] |= (w0 >= -0.05) & (w1 >= -0.05) & (w2 >= -0.05)
    face_px = cv2.dilate(face_px.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    fb = cv2.resize(face_px.astype(np.uint8), (tw // 16, th // 16), interpolation=cv2.INTER_AREA) > 0
    fb |= cv2.resize(face_px.astype(np.float32), (tw // 16, th // 16), interpolation=cv2.INTER_AREA) > 0
    face_blocks = cv2.resize(fb.astype(np.uint8), (tw, th), interpolation=cv2.INTER_NEAREST) > 0
    kept = int(((inner | spread) & face_blocks).sum())
    new8[face_blocks] = old8[face_blocks]

    # ---- the two pictures again: only the blocks that changed
    work = tempfile.mkdtemp(prefix='tanu-hair-')
    cout, cgot, cblocks, cplaces = write_blocks(cjpg, new8, work, 'colour')
    nsrc = Image.open(io.BytesIO(njpg)); nold = np.asarray(nsrc.convert('RGB')); size = nold.shape[0]
    assert nsrc.format == 'JPEG' and nold.shape[0] == nold.shape[1], 'the bump picture must be a square JPEG'
    Nnew, Nold = detail_normal(cgot, size), detail_normal(old8, size)
    m = cv2.dilate(((np.abs(Nnew - Nold) > 1.0).any(2)).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
    w = np.clip(blur(m, 2.0), 0, 1)[..., None]
    v = (nold + w * (Nnew - nold)) / 255 * 2 - 1; v /= np.linalg.norm(v, axis=2, keepdims=True)
    nnew8 = np.where(w > 0, np.clip(np.round((v * 0.5 + 0.5) * 255), 0, 255), nold).astype(np.uint8)
    nface = cv2.resize(face_blocks.astype(np.uint8), (size, size), interpolation=cv2.INTER_AREA) > 0
    nfb = cv2.resize(nface.astype(np.float32), (size // 16, size // 16), interpolation=cv2.INTER_AREA) > 0
    nnew8[cv2.resize(nfb.astype(np.uint8), (size, size), interpolation=cv2.INTER_NEAREST) > 0] = nold[cv2.resize(nfb.astype(np.uint8), (size, size), interpolation=cv2.INTER_NEAREST) > 0]
    nout, ngot, nblocks, nplaces = write_blocks(njpg, nnew8, work, 'bump')

    # ---- check: the head unrolled again from the written picture: the pale specks on the hair are gone
    uv2 = (U[t_] * wgt[..., None]).sum(2)
    V2 = cv2.remap(cgot.astype(np.float32), (uv2[..., 0] - 0.5).astype(np.float32), (uv2[..., 1] - 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    V2[~valid] = 0
    before, after = int(pale(V, hair, deg, up).sum()), int(pale(V2, hair, deg, up).sum())
    face = (np.abs(deg) < FRONT - FRONT_FEATHER) | (up > TOP + TOP_FEATHER)
    moved = float(np.abs(V2 - V)[face & valid].max())
    assert after < 0.1 * before, f'pale specks left on the hair: {after} of {before}'
    if views:
        os.makedirs(views, exist_ok=True)
        both = np.vstack([V, V2]); cv2.imwrite(os.path.join(views, 'tanu-hair-unrolled.png'), cv2.cvtColor(np.clip(both, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR))
    # ---- the file again: the same views in the same order, the two pictures' bytes replaced
    cimg.setdefault('extras', {})['hairSides'] = MARK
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
    return (f'head axis at x {cx:.4f}, z {cz:.4f}; pale specks on the hair {before} to {after} pixels of the unrolled view; '
            f'triangles painted {int(paint.sum())}; colour pixels changed {int(inner.sum())} inside triangles and {int(spread.sum())} of spread colour round them ({shared} shared with triangles not painted); '
            f'largest change in front of the face and over the crown {moved:.1f} of 255; {kept} changed pixels put back in the face\'s blocks; '
            f'colour blocks written again {cblocks} of {th * tw // 256} in {cplaces} places; bump blocks {nblocks} of {size * size // 256} in {nplaces} places; '
            f'colour picture {len(cjpg)} to {len(cout)} bytes, bump picture {len(njpg)} to {len(nout)} bytes; file {len(blob)} bytes')

if __name__ == '__main__':
    done = main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    if done: print(done)
