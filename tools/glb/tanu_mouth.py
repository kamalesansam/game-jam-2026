#!/usr/bin/env python3
"""Tanu in the game: a mouth that can open, with nothing about her face at rest changed.

Her head is one skin with her sheet's face painted on it: the lips are a painting over a single surface, so the face
pushes (src/engine/face.js) could only tear it, and her mouth was held shut. This gives that skin a real mouth, the way
the other characters have one, without moving a single vertex of it:
  - The skin is cut along the painted line where her lips meet (LINE: the dark line's middle, read off a front view of
    the painting), from one corner to the other, stopping just short of each corner so the lips stay joined there.
    The cut splits the triangles it crosses exactly in their own planes, with every value (place, normal, paint, colour,
    look) taken at that point along their edges, so at rest the surface and its painting are where they were. The
    vertices on the cut are doubled: the upper lip keeps one, the lower lip takes the other (moved up by the smallest
    step a float can take, so the two lips are two edges to face.js, which joins vertices by their place).
  - Behind the lips: a lining runs back from each lip's edge (so a parted lip has a thickness, not a paper edge), a deep
    pouch (the inside of the mouth, which face.js shades darker the deeper it lies), and a row of upper and lower teeth.
    All of it lies behind the skin, inside the head, where nothing sees it while the lips are shut.
  - New pieces take their colour from the painting itself (teeth: the white of her eye; the inside: her lip's red),
    and the head bone's skinning of the nearest lip vertex.

    python3 tools/glb/tanu_mouth.py public/characters/tanu.glb [out.glb]

Marks the mesh (meshes[0].extras.tanuMouth) and does nothing if run again. Needs numpy.
"""
import json, struct, sys
import numpy as np

MARK = 'mouth cut, 1'
# the painted line where the lips meet: (x, y) in the character's space, metres, right corner to left corner
LINE = [(-0.0175, 1.4849), (-0.0140, 1.4843), (-0.0100, 1.4847), (-0.0060, 1.4853), (-0.0030, 1.4850), (0.0000, 1.4843),
        (0.0040, 1.4840), (0.0080, 1.4842), (0.0120, 1.4841), (0.0160, 1.4842), (0.0200, 1.4843), (0.0230, 1.4836),
        (0.0260, 1.4822), (0.0285, 1.4817)]
CUT_X = (-0.0150, 0.0262)      # the cut runs between these: past them the lips stay joined (the painted corners)
ZMIN = 0.04                    # the face's front surface only (the back of the head is far behind this)
LINING = 0.004                 # metres the lips' edges run back into the head
POUCH_BACK, POUCH_DEPTH = 0.008, 0.022   # the inside: this far behind the skin at its rim, and this much deeper in the middle
POUCH_HALF = (0.024, 0.020)    # its half width and half height round the middle of the line
TEETH_BACK, TEETH_H, TEETH_W = 0.0035, 0.0075, (-0.0115, 0.0235)   # teeth: behind the skin, how tall each row, across
UV_TEETH = (0.80615, 0.08665)  # the painting's white of her eye

def glb(path):
    b = bytearray(open(path, 'rb').read())
    jl = struct.unpack('<I', b[12:16])[0]
    return b, json.loads(bytes(b[20:20 + jl])), 20 + jl + 8

def line_y(x):
    xs, ys = np.array([p[0] for p in LINE]), np.array([p[1] for p in LINE])
    return np.interp(x, xs, ys)

def main(src, dst):
    b, j, bin0 = glb(src)
    mesh = j['meshes'][0]
    if (mesh.get('extras') or {}).get('tanuMouth') == MARK:
        print('already done'); return
    pr = mesh['primitives'][0]
    acc = j['accessors']; names = list(pr['attributes'])
    bvi = acc[pr['attributes']['POSITION']]['bufferView']; bv = j['bufferViews'][bvi]
    stride = bv['byteStride']; n = acc[pr['attributes']['POSITION']]['count']
    assert all(acc[pr['attributes'][k]]['bufferView'] == bvi for k in names)
    raw = np.frombuffer(bytes(b[bin0 + bv.get('byteOffset', 0): bin0 + bv.get('byteOffset', 0) + stride * n]), np.uint8).reshape(n, stride)
    CT = {5126: '<f4', 5121: 'u1', 5123: '<u2'}; NN = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    layout = {}
    for k in names:
        a = acc[pr['attributes'][k]]; dt = np.dtype(CT[a['componentType']]); w = NN[a['type']]; off = a.get('byteOffset', 0)
        layout[k] = (off, dt, w)
    A = {k: raw[:, off:off + dt.itemsize * w].copy().view(dt).reshape(n, w).astype(np.float64) for k, (off, dt, w) in layout.items()}
    ia = acc[pr['indices']]; ibv = j['bufferViews'][ia['bufferView']]
    I = np.frombuffer(bytes(b[bin0 + ibv.get('byteOffset', 0) + ia.get('byteOffset', 0):][:ia['count'] * 2]), '<u2').reshape(-1, 3).astype(np.int64)

    P = A['POSITION']
    new = {k: [] for k in names}   # attributes of the vertices added

    def add(vals):
        for k in names: new[k].append(vals[k])
        return n + len(new['POSITION']) - 1

    def mix_skin(i0, i1, t):
        """joints and weights at t along i0..i1: both vertices' weights, by joint, the four largest kept"""
        acc_w = {}
        for i, f in ((i0, 1 - t), (i1, t)):
            for jt, wt in zip(A['JOINTS_0'][i], A['WEIGHTS_0'][i]):
                if wt > 0: acc_w[int(jt)] = acc_w.get(int(jt), 0) + wt * f
        top = sorted(acc_w.items(), key=lambda q: -q[1])[:4]
        tot = sum(w for _, w in top)
        jts = [q[0] for q in top] + [0] * (4 - len(top)); wts = [q[1] / tot for q in top] + [0] * (4 - len(top))
        return np.array(jts, float), np.array(wts, float)

    def lerp_vertex(i0, i1, t):
        v = {k: A[k][i0] * (1 - t) + A[k][i1] * t for k in names}
        v['JOINTS_0'], v['WEIGHTS_0'] = mix_skin(i0, i1, t)
        return v

    # ---- the cut
    g = P[:, 1] - line_y(P[:, 0])
    g = np.where(np.abs(g) < 1e-7, 1e-7, g)          # no vertex lies on the line itself: it goes to the upper side
    T = P[I]
    near = (T[:, :, 2].min(1) > ZMIN) & (T[:, :, 0].max(1) > CUT_X[0] - 0.006) & (T[:, :, 0].min(1) < CUT_X[1] + 0.006) & \
           (np.abs(T[:, :, 1] - 1.484).max(1) < 0.012)
    edge_pt = {}    # (i, j) sorted -> new vertex at the crossing, or None when the crossing is past a corner
    def crossing(i0, i1):
        key = (min(i0, i1), max(i0, i1))
        if key in edge_pt: return edge_pt[key]
        a, c = key
        lo, hi = 0.0, 1.0                     # the line is bent: halve the edge until it is found
        for _ in range(48):
            t = 0.5 * (lo + hi); p = P[a] * (1 - t) + P[c] * t
            if np.sign(p[1] - line_y(p[0])) == np.sign(g[a]): lo = t
            else: hi = t
        t = 0.5 * (lo + hi)
        p = P[a] * (1 - t) + P[c] * t
        edge_pt[key] = add(lerp_vertex(a, c, t)) if CUT_X[0] <= p[0] <= CUT_X[1] else None
        return edge_pt[key]

    out_tris, lower_tris, segs = [], [], []
    keep = np.ones(len(I), bool)
    for k in np.nonzero(near)[0]:
        tri = I[k]; s = g[tri] > 0
        if s.all() or (~s).all(): continue
        lone = [q for q in range(3) if (s.sum() == 1) == s[q]][0]          # the corner alone on its side
        a, bq, cq = tri[lone], tri[(lone + 1) % 3], tri[(lone + 2) % 3]
        pab, pac = crossing(a, bq), crossing(a, cq)
        if pab is None and pac is None: continue
        keep[k] = False
        if pab is not None and pac is not None:
            t1, t2, t3 = (a, pab, pac), (pab, bq, cq), (pab, cq, pac)
            segs.append((pab, pac))
            lone_up = g[a] > 0
            out_tris.append(t1); out_tris += [t2, t3]
            if lone_up: lower_tris += [len(out_tris) - 2, len(out_tris) - 1]
            else: lower_tris.append(len(out_tris) - 3)
        else:          # the corner's end: split in two through the crossing, nothing cut
            if pab is not None: out_tris += [(a, pab, cq), (pab, bq, cq)]
            else: out_tris += [(a, bq, pac), (pac, bq, cq)]
    # every crossing must be split by both its triangles, or the surface would crack
    used = {}
    for t in out_tris:
        for v in t:
            if v >= n: used[v] = used.get(v, 0) + 1
    # a seam in the painting doubles a vertex: the cut's points are joined by their place
    place = {}
    for v in {q for sg in segs for q in sg}:
        place.setdefault(tuple(np.round(new['POSITION'][v - n], 9)), []).append(v)
    rep = {v: vs[0] for vs in place.values() for v in vs}
    deg = {}
    for p0, p1 in segs:
        deg[rep[p0]] = deg.get(rep[p0], 0) + 1; deg[rep[p1]] = deg.get(rep[p1], 0) + 1
    ends = [v for v, d in deg.items() if d == 1]
    assert len(ends) == 2, f'the cut should have two ends, has {len(ends)}'
    ends = [v for v in rep if rep[v] in ends]
    # the lower lip's copies
    copy = {}
    for v in rep:
        if v in ends: continue
        vals = {k: new[k][v - n].copy() for k in names}
        vals['POSITION'] = vals['POSITION'].copy()
        y32 = np.float32(vals['POSITION'][1]); vals['POSITION'][1] = float(np.nextafter(y32, np.float32(9)))
        copy[v] = add(vals)
    for ti in lower_tris:
        out_tris[ti] = tuple(copy.get(v, v) for v in out_tris[ti])

    # the cut, in order from one end to the other
    adj = {}
    for p0, p1 in segs: p0, p1 = rep[p0], rep[p1]; adj.setdefault(p0, []).append(p1); adj.setdefault(p1, []).append(p0)
    chain = [min({rep[v] for v in ends}, key=lambda v: new['POSITION'][v - n][0])]
    while len(chain) < len(deg):
        nxt = [q for q in adj[chain[-1]] if q not in chain]; chain.append(nxt[0])
    NP = lambda v: (new['POSITION'][v - n] if v >= n else P[v])
    mid_v = chain[len(chain) // 2]
    def mk(p, nrm, uv, col, look, skin_from):
        v = {k: new[k][skin_from - n].copy() if skin_from >= n else A[k][skin_from].copy() for k in names}
        v['POSITION'] = np.array(p, float); v['NORMAL'] = np.array(nrm, float) / np.linalg.norm(nrm)
        v['TEXCOORD_0'] = np.array(uv, float); v['COLOR_0'] = np.array(col, float); v['_LOOK'] = np.array(look, float)
        return add(v)

    tris_new = []
    uv_lip = new['TEXCOORD_0'][mid_v - n].copy()
    # ---- the lips' linings: from each lip's edge straight back into the head
    for upper in (True, False):
        row_a = [v if (upper or v not in copy) else copy[v] for v in chain]
        row_b = []
        for q, v in enumerate(chain):
            taper = min(1.0, 3 * min(q, len(chain) - 1 - q) / len(chain))   # shallow toward the corners, where the skin turns back
            p = NP(v); d = np.array([0, 0, -LINING * (0.25 + 0.75 * taper)])
            row_b.append(mk(p + d, [0, -1 if upper else 1, 0.2], uv_lip, [200, 150, 150, 255], [0.85, 0.08, 1.0], v))
        # the edge itself needs its own vertices (the skin's normal and paint): new ones at the very same places
        row_e = [mk(NP(v) - np.array([0, 0, 0.0004]), [0, -1 if upper else 1, 0.4], uv_lip, [230, 200, 200, 255], [0.85, 0.08, 1.0], v) for v in row_a]
        for q in range(len(chain) - 1):
            tris_new += [(row_e[q], row_e[q + 1], row_b[q + 1]), (row_e[q], row_b[q + 1], row_b[q])]

    # ---- the inside: a deep pouch behind the lips
    cx = 0.5 * (CUT_X[0] + CUT_X[1]); cy = float(line_y(cx))
    zfront = skin_front(P, I)
    R, C = 14, 24
    grid = np.zeros((R + 1, C), int)
    for r in range(R + 1):
        rr = r / R
        for c in range(C):
            a = 2 * np.pi * c / C
            x = cx + POUCH_HALF[0] * rr * np.cos(a); y = cy + POUCH_HALF[1] * rr * np.sin(a)
            z = zfront(x, y) - POUCH_BACK - POUCH_DEPTH * (1 - rr * rr)
            grid[r, c] = mk([x, y, z], [0, 0, 1], uv_lip, [120, 70, 70, 255], [0.85, 0.08, 1.0], chain[len(chain) // 2])
    for r in range(R):
        for c in range(C):
            c2 = (c + 1) % C
            tris_new += [(grid[r, c], grid[r + 1, c], grid[r + 1, c2]), (grid[r, c], grid[r + 1, c2], grid[r, c2])]

    # ---- teeth: an upper and a lower row, following the lips' curve, behind them
    nx = 16
    for upper in (True, False):
        cols = []
        for q in range(nx + 1):
            x = TEETH_W[0] + (TEETH_W[1] - TEETH_W[0]) * q / nx
            yl = float(line_y(x)); edge = yl - 0.0010 if upper else yl - 0.0013   # the lower row stands lower, behind the lip
            far = edge + TEETH_H if upper else edge - TEETH_H
            zf = min(zfront(x, yl), zfront(x, (edge + far) / 2)) - TEETH_BACK - (0 if upper else 0.0015)
            curve = 1 - ((x - cx) / (0.5 * (TEETH_W[1] - TEETH_W[0]))) ** 2       # the row bends back toward its ends
            z = zf - 0.004 * (1 - curve)
            gap = 0.82 if q % 2 == 0 and 0 < q < nx else 1.0                        # a soft line between two teeth
            shade = (205 if upper else 170) * gap
            cols.append((mk([x, edge, z], [0, 0, 1], UV_TEETH, [shade, shade, shade * 0.97, 255], [0.85, 0.08, 1.0], mid_v),
                         mk([x, far, z - 0.001], [0, 0, 1], UV_TEETH, [shade * 0.8, shade * 0.8, shade * 0.77, 255], [0.85, 0.08, 1.0], mid_v)))
        for q in range(nx):
            (e0, f0), (e1, f1) = cols[q], cols[q + 1]
            tris_new += [(e0, e1, f1), (e0, f1, f0)] if upper else [(e0, f1, e1), (e0, f0, f1)]

    # ---- write
    allI = np.concatenate([I[keep], np.array(out_tris, np.int64).reshape(-1, 3), np.array(tris_new, np.int64).reshape(-1, 3)])
    m = len(new['POSITION']); total = n + m
    assert total < 65536
    for k in names: A[k] = np.concatenate([A[k], np.array(new[k], float).reshape(m, -1)])
    rows = np.zeros((total, stride), np.uint8)
    rows[:n] = raw
    for k, (off, dt, w) in layout.items():
        vals = A[k][n:]
        if dt.kind == 'u': vals = np.clip(np.round(vals), 0, np.iinfo(dt).max)
        rows[n:, off:off + dt.itemsize * w] = vals.astype(dt).view(np.uint8).reshape(m, -1)
    blobs = []
    for i, v in enumerate(j['bufferViews']):
        o = bin0 + v.get('byteOffset', 0); data = bytes(b[o:o + v['byteLength']])
        if i == bvi: data = rows.tobytes()
        if i == ia['bufferView']: data = allI.astype('<u2').tobytes()
        blobs.append(data)
    out = bytearray();
    for i, data in enumerate(blobs):
        while len(out) % 4: out.append(0)
        j['bufferViews'][i]['byteOffset'] = len(out); j['bufferViews'][i]['byteLength'] = len(data); out += data
    while len(out) % 4: out.append(0)
    j['buffers'][0]['byteLength'] = len(out)
    for k in names: acc[pr['attributes'][k]]['count'] = total
    pa = acc[pr['attributes']['POSITION']]
    pos32 = A['POSITION'].astype(np.float32)
    pa['min'] = pos32.min(0).astype(float).tolist(); pa['max'] = pos32.max(0).astype(float).tolist()
    ia['count'] = int(allI.size); ia.pop('byteOffset', None)
    if 'max' in ia: ia['max'] = [int(allI.max())]
    if 'min' in ia: ia['min'] = [int(allI.min())]
    mesh['extras'] = {**(mesh.get('extras') or {}), 'tanuMouth': MARK}
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    body = struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(out)) + b'BIN\0' + bytes(out)
    open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + len(body)) + body)
    print(f'cut {len(chain)} points ({len(copy)} doubled), {m} vertices and {len(out_tris) + len(tris_new) - (~keep).sum()} triangles added: {dst}')

def skin_front(P, I):
    """the frontmost skin's depth at (x, y), from the face's triangles round the mouth"""
    T = P[I]
    sel = (T[:, :, 2].min(1) > ZMIN) & (np.abs(T[:, :, 0] - 0.006).max(1) < 0.05) & (np.abs(T[:, :, 1] - 1.484).max(1) < 0.04)
    T = T[sel]
    def f(x, y):
        best = -1e9
        for t in T:
            if t[:, 0].min() > x or t[:, 0].max() < x or t[:, 1].min() > y or t[:, 1].max() < y: continue
            a, b2, c = t[:, :2]
            d = (b2[1] - c[1]) * (a[0] - c[0]) + (c[0] - b2[0]) * (a[1] - c[1])
            if abs(d) < 1e-14: continue
            u = ((b2[1] - c[1]) * (x - c[0]) + (c[0] - b2[0]) * (y - c[1])) / d; w = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
            if u < -1e-6 or w < -1e-6 or u + w > 1 + 1e-6: continue
            best = max(best, u * t[0, 2] + w * t[1, 2] + (1 - u - w) * t[2, 2])
        return best if best > -1e8 else 0.06
    return f

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
