#!/usr/bin/env python3
"""The lobby's Tanu: her face as her sheet paints it, and her hair in its own colours.

Her model already carries her sheet. The picture on her head is the sheet's face (its eyes, brows, nose, lips and
skin tone, with the sheet's soft studio light painted in), and the hair shell carries the sheet's black-to-auburn
waves. The lobby did not show it:
  - its lamps are set for a dark coat at night, and on skin they are several stops too bright: the face burned out
    to a pale pink mask, and so did the hands;
  - the bump map, which was made from the colour picture, drew hard dark saw-teeth at the brows, nostrils and lips;
  - the key lamp stands high, so the eyes sat in black sockets and the neck under the chin came out as a pale band
    below a black one;
  - the cold key turned the auburn hair purple, and the dark end of the lobby's film curve sank it to a third of the
    sheet's brightness;
  - and the strand groom (158 thousand vertices of straight tubes) lay over the painted waves like wires.

What this does to the file, and nothing else:
  1. Every vertex gets a look, three numbers in the attribute _LOOK (it takes the place of COLOR_1, which nothing
     read): how much of the painting the screen shows as it is painted (1 is the painting's own colours: lobby3d.js
     runs the lobby's film curve backwards for it), how much of the lobby's lamp light the surface still takes (the
     bump map and the gloss go with it), and the brightest the painting may show. src/ui/lobby3d.js reads it (the
     model's own material is left as it was, so any other viewer shows her as before).
       cloth  0, 1, 1                          as it always was
       skin   GLOW, BASE, 1                    the head down to the collar and both hands: the sheet's painting itself
       hair   HAIR_GLOW, HAIR_BASE, HAIR_CAP   the shell's own painting
     The skin's look reaches one ring of triangles into the knit collar, so no painted skin is left to the lamps, and
     from there it fades over the next ring: a soft line under the chin. The hair's look fades out over a centimetre
     or two where the hair lies on the shoulders. On the sides of the shell the painting is smeared (it was drawn
     from the front and the back), so there it shows less (HAIR_SIDE), and nowhere brighter than HAIR_CAP, which
     quiets the pale patches in the smears and leaves the painted waves alone.
  2. COLOR_0: the hair shell gets a little warmth (HAIR), against the lobby's cool grade. The rim of the knit collar
     (it belongs to the body under the coat, another piece) is shaded (RIM): its inside showed beside the neck, and
     a smear of skin paint on it caught the warm lamp as two orange specks. The head keeps the shade the window tool
     gave it.
  3. The strand groom is taken out. The painted, wavy shell is her hair, as on the sheet.
No vertex moves, and both pictures stay byte for byte as they are.

    python3 tools/glb/lobby_tanu_look.py public/home/lobby/avatars/tanu.glb

Run it on the file in place, after tools/glb/lobby_tanu_hems.mjs and tools/glb/lobby_tanu_window.py (the window tool
writes COLOR_0 afresh, so run this again after it). It can be run again. Needs numpy, scipy and opencv-python-headless.
"""
import json, struct, sys
import numpy as np, cv2
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

GLOW = 0.85                    # skin: how much of the painting shows as it is painted (the lamps add a little; measured on the cheek against the sheet)
BASE = 0.08                    # skin: how much of the lobby's lamp light it still takes (1 = as the coat does)
HAIR_GLOW = 1.0                # hair: the painting as it is painted
HAIR_BASE = 0.12               # hair: lamp light it still takes (more turns it purple, and lays a blue sheen on the crown, under the cold key)
HAIR_SIDE = 0.4                # hair: what the sides of the shell keep of HAIR_GLOW (the painting is smeared there)
HAIR_CAP = 0.10                # hair: painting brighter than this (linear light) is a pale smear, and is held to it; the waves' own lights are under it
HAIR = (1.0, 0.96, 0.88)       # COLOR_0 on the hair shell (lobby3d.js multiplies everything by it): warm, against the lobby's cool grade
RIM, RIM_LO, RIM_HI = 0.08, 1.41, 1.435   # COLOR_0 on the rim of the knit collar: this dark from RIM_HI up, fading in from RIM_LO (metres)
COLLAR = 1.47                  # metres: above this the outer piece is hair, whatever its colour
HAIR_FLOOR = 1.25              # below this nothing is hair
RED = 12                       # hair below the collar is auburn: red over blue by at least this (of 255); the coat is grey
CLOTH_TOP, CLOTH_SEED = 1.47, 1.36   # the knit under the chin: dark and grey below CLOTH_TOP, joined to what lies below CLOTH_SEED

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

def image(b, j, bin0, i):
    bv = j['bufferViews'][j['images'][i]['bufferView']]; o = bin0 + bv.get('byteOffset', 0)
    return bytes(b[o:o + bv['byteLength']])

def smooth(val, W, n, times):
    """each joined vertex takes the mean of itself and its neighbours, a few times"""
    for _ in range(times):
        tot = val.copy(); cnt = np.ones(n, np.float32)
        for a_, b_ in ((0, 1), (1, 2), (2, 0)):
            np.add.at(tot, W[:, a_], val[W[:, b_]]); np.add.at(cnt, W[:, a_], 1)
            np.add.at(tot, W[:, b_], val[W[:, a_]]); np.add.at(cnt, W[:, b_], 1)
        val = tot / cnt
    return val

def main(path):
    b, j, bin0 = read(path)
    mi = next(i for i, m in enumerate(j['meshes']) if m.get('name') == 'tanu')
    mesh = j['meshes'][mi]; prims = mesh['primitives']; att = dict(prims[0]['attributes'])
    assert all(p['attributes'] == prims[0]['attributes'] for p in prims), 'the primitives of tanu must share their vertices'
    if 'COLOR_1' in att: att['_LOOK'] = att.pop('COLOR_1')      # the slot nothing read becomes the look
    assert '_LOOK' in att, 'no COLOR_1 or _LOOK slot on the vertices'
    P = np.array(view(b, j, bin0, att['POSITION'])); UV = np.array(view(b, j, bin0, att['TEXCOORD_0'])); Nrm = np.array(view(b, j, bin0, att['NORMAL']))
    col = view(b, j, bin0, att['COLOR_0']); look = view(b, j, bin0, att['_LOOK'])      # both written in place below
    assert col.shape[1] == 4 and col.dtype == np.uint8, 'COLOR_0 must be VEC4 of bytes'
    assert look.shape[1] == 3 and look.dtype == np.dtype('<f4'), '_LOOK must be VEC3 of floats'
    I = np.concatenate([np.array(view(b, j, bin0, p['indices'])).reshape(-1, 3) for p in prims]).astype(np.int64)
    body_mat = next(p['material'] for p in prims if j['materials'][p['material']].get('name') == 'tanu')

    # the pieces of the mesh (vertices split along texture seams are joined by position first), and the colour at each vertex
    _, inv = np.unique(np.round(P / 2e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
    W = inv[I]; nv = inv.max() + 1
    r = np.concatenate([W[:, 0], W[:, 1], W[:, 2]]); c = np.concatenate([W[:, 1], W[:, 2], W[:, 0]])
    _, lab = connected_components(coo_matrix((np.ones(len(r)), (r, c)), shape=(nv, nv)), directed=False)
    piece = lab[inv]
    tex = cv2.imdecode(np.frombuffer(image(b, j, bin0, j['textures'][j['materials'][body_mat]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']), np.uint8), cv2.IMREAD_COLOR)
    th, tw = tex.shape[:2]
    ty, tx = np.clip((UV[:, 1] * th).astype(int), 0, th - 1), np.clip((UV[:, 0] * tw).astype(int), 0, tw - 1)
    bgr = tex[ty, tx]
    lum = bgr.astype(np.float32) @ np.array([0.114, 0.587, 0.299], np.float32)
    red = bgr[:, 2].astype(np.int32) - bgr[:, 0].astype(np.int32)
    lab_ = cv2.cvtColor(bgr[None], cv2.COLOR_BGR2LAB)[0].astype(np.int32)
    skin = (lab_[:, 0] > 95) & (lab_[:, 1] > 132) & (lab_[:, 2] > 140)

    # the head is the piece that owns the tip of the nose; the hands are the other pieces that are mostly skin;
    # the outer piece (coat and hair shell in one) owns the top of the hair
    mid = (np.abs(P[:, 0]) < 0.015) & (P[:, 1] > 1.49) & (P[:, 1] < 1.53)
    head = int(piece[np.where(mid)[0][P[mid, 2].argmax()]])
    hands = [int(k) for k in np.unique(piece) if k != head and (piece == k).sum() > 200 and skin[piece == k].mean() > 0.3]
    outer = int(piece[P[:, 1].argmax()])
    assert outer != head and len(hands) == 2, f'pieces not as expected: head {head}, outer {outer}, hands {hands}'
    # the body under the coat (the knit and the trousers): of the other pieces, the one that reaches highest, to just under the jaw
    under = max((int(k) for k in np.unique(piece) if k not in (head, outer)), key=lambda k: P[piece == k, 1].max())
    assert 1.40 < P[piece == under, 1].max() < 1.50, f'the body under the coat does not end at the collar: piece {under}'

    # the head piece runs on down into the knit collar and the shoulders under the coat: that cloth stays as it was.
    # Cloth is dark and grey, below the jaw, and joined to the bottom of the piece.
    cand = (piece == head) & (red < RED) & (lum < 60) & (P[:, 1] < CLOTH_TOP)
    cw = np.zeros(nv, bool); cw[inv[cand]] = True
    E = np.vstack([W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]]); E = E[cw[E[:, 0]] & cw[E[:, 1]]]
    n_, cl = connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(nv, nv)), directed=False)
    seed = np.zeros(nv, bool); seed[inv[cand & (P[:, 1] < CLOTH_SEED)]] = True
    keep = np.zeros(n_, bool); keep[np.unique(cl[seed])] = True
    cloth = (cw & keep[cl])[inv] & (piece == head)

    # skin: the rest of the head piece and the hands, and every vertex of a triangle that touches them. That one ring
    # of knit takes the skin's look too, so the seam lies on the dark knit and fades over the ring after it.
    sw = np.zeros(nv, bool); sw[inv[((piece == head) & ~cloth) | np.isin(piece, hands)]] = True
    ring = np.zeros(nv, bool); ring[W[sw[W].any(axis=1)].ravel()] = True
    skin_v = ring[inv]

    # the hair: the outer piece above the collar, and below it where the picture is auburn. Smoothed over the surface,
    # so its look has no speckle and fades out over a centimetre or two where the hair lies on the shoulders.
    raw = (piece == outer) & ((P[:, 1] > COLLAR) | ((red >= RED) & (P[:, 1] > HAIR_FLOOR)))
    acc = np.zeros(nv, np.float32); cnt = np.zeros(nv, np.float32)
    np.add.at(acc, inv, raw.astype(np.float32)); np.add.at(cnt, inv, 1)
    hw = smooth(acc / np.maximum(cnt, 1), W, nv, 6)[inv] * (piece == outer)
    hw = np.clip((hw - 0.2) / 0.6, 0, 1); hw = hw * hw * (3 - 2 * hw)
    # which way the shell faces, in the large (the waves averaged out): sideways is where the smears are
    nx = np.zeros(nv, np.float32); np.add.at(nx, inv, np.abs(Nrm[:, 0])); nx = smooth(nx / np.maximum(cnt, 1), W, nv, 4)[inv]
    side = np.clip((nx - 0.55) / 0.35, 0, 1); side = side * side * (3 - 2 * side)
    show = HAIR_GLOW * (1 + (HAIR_SIDE - 1) * side)

    L = np.ones((len(P), 3), np.float32)                                    # cloth is 0, 1, 1
    L[:, 0] = show * hw; L[:, 1] = 1 + (HAIR_BASE - 1) * hw; L[:, 2] = 1 + (HAIR_CAP - 1) * hw
    L[skin_v] = (GLOW, BASE, 1)
    look[:] = L
    not_head = piece != head                          # the head keeps the shade the window tool gave it
    tint = 1 + (np.array(HAIR, np.float32)[None, :] - 1) * hw[:, None]
    rim = np.clip((P[:, 1] - RIM_LO) / (RIM_HI - RIM_LO), 0, 1) * (piece == under); rim = rim * rim * (3 - 2 * rim)
    tint *= (1 + (RIM - 1) * rim)[:, None]
    col[not_head, :3] = np.round(tint[not_head] * 255).astype(np.uint8)

    # ---- the file again: one primitive on the one material, the groom and its data left out
    bm = j['materials'][body_mat]
    bm['alphaMode'] = 'MASK'; bm['alphaCutoff'] = 0.5
    idx = I.reshape(-1); assert idx.max() < 65536
    idx = idx.astype('<u2').tobytes()

    used_acc = set(att.values())
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: used_acc.add(s['inverseBindMatrices'])
    for a in j.get('animations', []):
        for s in a['samplers']: used_acc.update((s['input'], s['output']))
    acc_map = {old: new for new, old in enumerate(sorted(used_acc))}
    used_bv = {j['accessors'][a]['bufferView'] for a in used_acc} | {im['bufferView'] for im in j.get('images', []) if 'bufferView' in im}
    bv_map = {}; out = bytearray(); views = []
    for old in sorted(used_bv):
        bv = dict(j['bufferViews'][old]); o = bin0 + bv.get('byteOffset', 0)
        out += b'\0' * (-len(out) % 4); bv['byteOffset'] = len(out); out += b[o:o + bv['byteLength']]
        bv_map[old] = len(views); views.append(bv)
    out += b'\0' * (-len(out) % 4)
    views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(idx), 'target': 34963}); out += idx
    out += b'\0' * (-len(out) % 4)
    accs = []
    for old in sorted(used_acc):
        a = dict(j['accessors'][old]); a['bufferView'] = bv_map[a['bufferView']]; accs.append(a)
    accs.append({'type': 'SCALAR', 'componentType': 5123, 'count': len(I) * 3, 'bufferView': len(views) - 1, 'byteOffset': 0})
    for im in j.get('images', []):
        if 'bufferView' in im: im['bufferView'] = bv_map[im['bufferView']]
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = acc_map[s['inverseBindMatrices']]
    for a in j.get('animations', []):
        for s in a['samplers']: s['input'] = acc_map[s['input']]; s['output'] = acc_map[s['output']]
    j['materials'] = [bm]
    mesh['primitives'] = [{'attributes': {k: acc_map[v] for k, v in att.items()}, 'mode': 4, 'material': 0, 'indices': len(accs) - 1}]
    # nodes: the ones that carried another mesh (the groom) go, and every reference to a node is renumbered
    gone = {i for i, n in enumerate(j['nodes']) if 'mesh' in n and n['mesh'] != mi and not n.get('children')}
    node_map = {}; nodes = []
    for i, n in enumerate(j['nodes']):
        if i in gone: continue
        node_map[i] = len(nodes); nodes.append(n)
    for n in nodes:
        if 'children' in n:
            n['children'] = [node_map[c_] for c_ in n['children'] if c_ in node_map]
            if not n['children']: del n['children']
        if 'mesh' in n: n['mesh'] = 0
    for s in j.get('scenes', []): s['nodes'] = [node_map[c_] for c_ in s['nodes'] if c_ in node_map]
    for s in j.get('skins', []):
        s['joints'] = [node_map[c_] for c_ in s['joints']]
        if 'skeleton' in s: s['skeleton'] = node_map[s['skeleton']]
    for a in j.get('animations', []):
        for ch in a['channels']:
            if 'node' in ch['target']: ch['target']['node'] = node_map[ch['target']['node']]
    j['nodes'] = nodes; j['meshes'] = [mesh]; j['accessors'] = accs; j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(out)}]

    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    blob = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(path, 'wb').write(blob)
    print(f'head piece {head}, hands {hands}, outer piece {outer}, body under the coat {under} ({int((rim > 0).sum())} vertices of its collar rim shaded); skin vertices {int(skin_v.sum())} ({int((skin_v & cloth).sum())} of them one ring of knit); '
          f'hair vertices {int((hw > 0.5).sum())}, on the sides {int(((side > 0.5) & (hw > 0.5)).sum())}; nodes dropped {len(gone)}; file {len(blob)} bytes')

if __name__ == '__main__':
    main(sys.argv[1])
