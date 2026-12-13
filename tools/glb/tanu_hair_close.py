#!/usr/bin/env python3
"""Tanu in the game: the hair round her face lies close to her head, so the side views show no hood and no dark gap.

Her hair is a painted shell standing 2 to 4 cm in front of her head, with a window cut in it for the face
(tools/glb/lobby_tanu_window.py). From the front (the lobby's view) that reads as hair framing the face. From the side,
as the game's cameras see her, the shell's front stands out from her cheeks like a hood: its cut edge hangs in the air,
and through the gap shows the inside of the shell and the shaded head under it, a dark slab beside the jaw.

This moves the shell's front back toward her head, straight back (along -z), so from the front every point of it stays
where it was on screen and only its depth changes: near the window the hair comes down to lie GAP over the head's own
surface, and further from the window it keeps more and more of its depth (FADE), so the hair's volume round the sides
and back of the head is as it was. Only the shell moves: the head, the face and every picture stay as they are. The head's own shading under the hair
(COLOR_0, from the window tool) is taken off, as the hair now lies on it. Where
the head is not behind a point (past the cheeks, under the jaw at the neck's sides) the neck or nothing is there, and
the point is moved only as far as something lies behind it.

    python3 tools/glb/tanu_hair_close.py public/characters/tanu.glb [out.glb]

Marks the mesh (extras.tanuHairClose) and does nothing if run again. Needs numpy, scipy.
"""
import json, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lobby_hand_prints import read, view, pieces, bary, box_of

MARK = 'hair close, 1'
GAP = 0.003                  # metres the hair lies over the head next to the window
NEAR, FADE = 0.015, 0.08     # full move within NEAR of the window (front view), none past NEAR + FADE
JAW = (1.455, 1.49)           # the move fades out downward over these heights, above the jaw
HAIR_LOW, MOST = 1.40, 0.03  # nothing lower than this moves (the coat), and no point further than this
S = 1000                     # front view of the head: a millimetre a pixel
X0, X1, Y0, Y1 = -0.14, 0.14, 1.30, 1.76

def main(src, dst):
    b, j, bin0 = read(src)
    mesh = j['meshes'][0]
    if (mesh.get('extras') or {}).get('tanuHairClose') == MARK:
        print('already done'); return
    pr = mesh['primitives'][0]
    Pv = view(b, j, bin0, pr['attributes']['POSITION']); P = np.array(Pv, np.float64)
    C = np.array(view(b, j, bin0, pr['attributes']['COLOR_0']))
    I = np.array(view(b, j, bin0, pr['indices'])).reshape(-1, 3).astype(np.int64)
    lab = pieces(P.astype(np.float32), I)
    # the shell: the piece with the window (alpha under 1); the head: the piece under the mouth
    win = C[:, 3] < 128
    shell = np.bincount(lab[win[I].any(1)]).argmax()
    m = (np.abs(P[:, 0] - 0.006) < 0.01) & (np.abs(P[:, 1] - 1.49) < 0.01) & (P[:, 2] > 0.06)
    head = np.bincount(lab[m[I].any(1)]).argmax()
    assert shell != head
    # the frontmost of everything that is not the shell, from the front: what lies behind the hair
    W, H = int((X1 - X0) * S), int((Y1 - Y0) * S)
    zb = np.full((H, W), -1e9)
    T = P[I]
    for k in np.nonzero(lab != shell)[0]:
        t = T[k]
        if t[:, 0].max() < X0 or t[:, 0].min() > X1 or t[:, 1].max() < Y0 or t[:, 1].min() > Y1: continue
        tc = np.stack([(t[:, 0] - X0) * S - 0.5, (Y1 - t[:, 1]) * S - 0.5], -1)
        xa, xb, ya, yb = box_of(tc, W, H, 1)
        if xa > xb or ya > yb: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
        w0, w1, w2, area = bary(gx, gy, tc)
        if abs(area) < 1e-12: continue
        ok = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        z = w0 * t[0, 2] + w1 * t[1, 2] + w2 * t[2, 2]
        sub = zb[ya:yb + 1, xa:xb + 1]; sub[ok] = np.maximum(sub[ok], z[ok])
    # how near each shell vertex is to the window, across the front view
    sv = np.unique(I[lab == shell])
    wv = sv[win[sv]]
    from scipy.spatial import cKDTree
    d, _ = cKDTree(P[wv, :2]).query(P[sv, :2])
    w = 1 - np.clip((d - NEAR) / FADE, 0, 1); w = w * w * (3 - 2 * w)
    lo = np.clip((P[sv, 1] - JAW[0]) / (JAW[1] - JAW[0]), 0, 1); w *= lo * lo * (3 - 2 * lo)   # by the jaw the hair stays where it hangs
    px = np.clip(((P[sv, 0] - X0) * S).astype(int), 0, W - 1); py = np.clip(((Y1 - P[sv, 1]) * S).astype(int), 0, H - 1)
    behind = zb[py, px]
    inside = (P[sv, 0] > X0) & (P[sv, 0] < X1) & (P[sv, 1] > Y0) & (P[sv, 1] < Y1)
    front = (P[sv, 2] > 0.0) & (P[sv, 1] > HAIR_LOW)   # the face's side of the head, above the coat's collar
    can = inside & front & (behind > -1e8) & (P[sv, 2] > behind + GAP)
    move = np.where(can, np.minimum(P[sv, 2] - (behind + GAP), MOST) * w, 0.0)
    P2 = P.copy(); P2[sv, 2] -= move
    Pv[:] = P2.astype(np.float32)
    # and the head under the hair at its full light again: the window tool shaded it (SHADE) for a shell that stood off
    # it; lying close, the hair no longer throws that shade, and the shaded bits read as a dark band beside the face
    Cv = view(b, j, bin0, pr['attributes']['COLOR_0'])
    vl = np.zeros(len(P), int); vl[I.ravel()] = np.repeat(lab, 3)
    hv = vl == head; Cv[hv, 0] = 255; Cv[hv, 1] = 255; Cv[hv, 2] = 255
    a = j['accessors'][pr['attributes']['POSITION']]
    a['min'] = P2.min(0).astype(np.float32).astype(float).tolist(); a['max'] = P2.max(0).astype(np.float32).astype(float).tolist()
    mesh['extras'] = {**(mesh.get('extras') or {}), 'tanuHairClose': MARK}
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    binlen = struct.unpack('<I', b[bin0 - 8:bin0 - 4])[0]
    body = struct.pack('<I', len(js)) + b'JSON' + js + bytes(b[bin0 - 8:bin0 + binlen])
    open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + len(body)) + body)
    print(f'{int((move > 1e-4).sum())} shell vertices moved back, up to {move.max() * 1000:.1f} mm: {dst}')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
