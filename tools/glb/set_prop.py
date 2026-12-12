"""Hang a carried thing from a hand the way a hand really hangs: a laptop bag or a toolbag held by its handles.

The props in the stranger files were placed in the pose the models are stored in (arms 45 degrees out) and hung
straight down from there, so once the arm hangs at the side the load sticks out at 45 degrees. This places the prop in
the hand's own frame instead: it hangs along the fingers, its long side runs across the knuckles, its handle lies in
the hook the fingers make when the hand closes, and it is skinned wholly to the hand. tools/blender/avatar/gait_build.py
(style hold_frame "hand", grip) then keeps it level in every clip and closes the fingers round it. Nothing else in the
file changes.

Where the hook is: measured on the office worker's hand closed to 0.8 of the jog capture's closed hand (grip 0.8 in
the recipe, from f_run_slow_01), in lengths of the middle finger's first bone (4.3 cm on her): the handle's middle sits
level with the middle knuckle, 0.85 of that length towards the palm and 0.12 towards the little finger, where the
first and second bones of the index, middle and ring fingers meet round it. A thicker bar sits higher in the hook.

Shapes:
  laptop_bag  a slim laptop bag, 38 x 28 x 7.5 cm, with a front pocket on the outer face and two handles gathered
              in the hand, made here (it replaces the shoulder bag that was skinned to the hips),
  toolbag     the prop already in the file, moved: its handle bar is found as the top of the mesh.

Run:  python3 tools/glb/set_prop.py <character.glb> <prop node> <shape> [R|L] [out.glb]
      python3 tools/glb/set_prop.py --recipe <walks recipe.json> <character.glb>   (its "props": [{"node", "shape", "hand"}])
"""
import json, math, struct, sys
import numpy as np

from set_clips import read_glb, write_glb, accessor_users, remap_bufferviews
from add_soles import accessor, world_rest

# the handle's middle in the closed hand, per shape: (past the knuckles, towards the palm, towards the little finger),
# in lengths of the middle finger's first bone
HOOK = {"laptop_bag": (0.03, 0.85, 0.12),    # two 6 mm handles
        "toolbag": (-0.14, 0.82, 0.12)}      # a 12 mm bar


# ---------------------------------------------------------------- shapes, in the prop's own frame (metres, glTF axes):
# the grip at the origin, the load below it (-Y), its long side along X, its thickness along Z (+Z: the palm's side)
def rounded_box(size, r, centre, seg=4):
    """a box with every edge rounded to radius r: (positions, normals, triangles)"""
    h = np.asarray(size, float) / 2
    c = np.asarray(centre, float)
    t = np.sin(np.linspace(0, np.pi / 2, seg + 1))
    def coords(hk):
        edge = (hk - r) + r * t
        return np.unique(np.round(np.r_[-edge[::-1], edge], 9))
    P, N, T = [], [], []
    for axis in range(3):
        u, v = [k for k in range(3) if k != axis]
        for sgn in (-1.0, 1.0):
            cu, cv = coords(h[u]), coords(h[v])
            base = len(P)
            for a in cu:
                for b in cv:
                    p = np.zeros(3); p[axis] = sgn * h[axis]; p[u] = a; p[v] = b
                    q = np.clip(p, -(h - r), h - r)
                    d = p - q; d /= np.linalg.norm(d)
                    P.append(c + q + r * d); N.append(d)
            nv = len(cv)
            for i in range(len(cu) - 1):
                for k in range(nv - 1):
                    a0 = base + i * nv + k; a1 = a0 + 1; b0 = a0 + nv; b1 = b0 + 1
                    for tri in ((a0, b0, b1), (a0, b1, a1)):
                        x, y, z = (P[j] for j in tri)
                        n = np.cross(y - x, z - x)
                        if np.linalg.norm(n) < 1e-14: continue
                        T.append(tri if n @ (N[tri[0]] + N[tri[1]] + N[tri[2]]) > 0 else tri[::-1])
    return np.array(P), np.array(N), np.array(T)


def tube(pts, r, seg=8):
    """a round handle along a polyline: (positions, normals, triangles)"""
    pts = [np.asarray(p, float) for p in pts]
    P, N, T = [], [], []
    prev = None
    for i, p in enumerate(pts):
        t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]; t /= np.linalg.norm(t)
        a = prev - t * (prev @ t) if prev is not None else np.cross(t, [0.0, 0.0, 1.0] if abs(t[2]) < 0.9 else [1.0, 0.0, 0.0])
        a /= np.linalg.norm(a); b = np.cross(t, a); prev = a
        for k in range(seg):
            n = a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)
            P.append(p + r * n); N.append(n)
    for i in range(len(pts) - 1):
        for k in range(seg):
            a0 = i * seg + k; a1 = i * seg + (k + 1) % seg; b0 = a0 + seg; b1 = a1 + seg
            T += [(a0, a1, b1), (a0, b1, b0)]
    P, N, T = np.array(P), np.array(N), np.array(T)
    # keep the winding facing out
    flip = sum(np.cross(P[b] - P[a], P[c] - P[a]) @ N[a] < 0 for a, b, c in T[:seg])
    return P, N, (T[:, ::-1] if flip > seg / 2 else T)


def merge(parts):
    P, N, T, off = [], [], [], 0
    for p, n, t in parts:
        P.append(p); N.append(n); T.append(t + off); off += len(p)
    return np.concatenate(P), np.concatenate(N), np.concatenate(T)


def laptop_bag():
    top = -0.085                                       # the bag's top, 8.5 cm under the grip
    W, H, D = 0.38, 0.28, 0.075
    parts = [rounded_box((W, H, D), 0.02, (0, top - H / 2, 0)),
             rounded_box((0.30, 0.17, 0.024), 0.01, (0, top - H / 2 - 0.035, -(D / 2 + 0.012 - 0.004)))]   # pocket, outside
    for z0 in (0.026, -0.026):                         # a handle on each face, the two gathered in the hand
        xs = (-0.085, -0.08, -0.06, -0.03, 0.0, 0.03, 0.06, 0.08, 0.085)
        ys = (top - 0.003, -0.06, -0.022, -0.004, 0.0, -0.004, -0.022, -0.06, top - 0.003)
        zs = (1.0, 0.9, 0.55, 0.25, 0.2, 0.25, 0.55, 0.9, 1.0)
        parts.append(tube([(x, y, z0 * k) for x, y, k in zip(xs, ys, zs)], 0.006))
    return [merge(parts)]


# ---------------------------------------------------------------- the file
def hand_frame(j, side, hook=(0.03, 0.85, 0.12)):
    """the grip point and the turn from the prop's frame to the file's bind pose, read off the hand and fingers"""
    W = world_rest(j)
    by = {n.get("name"): i for i, n in enumerate(j["nodes"])}
    P = lambda n: W[by[f"Bip01 {side} {n}"]][:3, 3]
    wrist, mid, idx, pinky, thumb = P("Hand"), P("Finger2"), P("Finger1"), P("Finger4"), P("Finger0")
    L = np.linalg.norm(P("Finger21") - mid)            # the middle finger's first bone
    a = mid - wrist; a /= np.linalg.norm(a)            # along the fingers
    k = idx - pinky; k -= a * (k @ a); k /= np.linalg.norm(k)
    up = -a
    thick = np.cross(k, up)
    t = thumb - wrist; t -= a * (t @ a)
    if t @ thick < 0: k, thick = -k, -thick            # +Z of the prop: the palm's side (the thumb sits on it)
    R = np.stack([k, up, thick], 1)
    little = pinky - idx; little -= a * (little @ a); little /= np.linalg.norm(little)
    grip = mid + L * (a * hook[0] + thick * hook[1] + little * hook[2])
    return grip, R


def pack(binc, j, arr, ctype, atype, target=None, minmax=False):
    """append an accessor (and its own buffer view) for arr; returns (binary, index)"""
    dt = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[ctype]
    data = np.ascontiguousarray(arr, dtype=dt).tobytes()
    binc = bytearray(binc); binc += b"\0" * (-len(binc) % 16)
    bv = {"buffer": 0, "byteOffset": len(binc), "byteLength": len(data)}
    if target: bv["target"] = target
    binc += data
    j["bufferViews"].append(bv)
    acc = {"bufferView": len(j["bufferViews"]) - 1, "componentType": ctype, "count": int(len(arr)), "type": atype}
    if minmax:
        acc["min"] = [float(x) for x in np.min(arr, 0)]; acc["max"] = [float(x) for x in np.max(arr, 0)]
    j["accessors"].append(acc)
    return bytes(binc), len(j["accessors"]) - 1


def drop_unused(j, binc, old):
    """remove the accessors in old that nothing reads any more, and the binary only they held"""
    used = accessor_users(j, set())
    accs = j["accessors"]
    dead = {i for i in old if i not in used}
    if not dead: return binc
    live_bv = set()
    for i, a in enumerate(accs):
        if i in dead: continue
        if "bufferView" in a: live_bv.add(a["bufferView"])
        sp = a.get("sparse")
        if sp: live_bv.update((sp["indices"]["bufferView"], sp["values"]["bufferView"]))
    def collect(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k == "bufferView" and isinstance(v, int): live_bv.add(v)
                else: collect(v)
        elif isinstance(o, list):
            for v in o: collect(v)
    collect({k: v for k, v in j.items() if k not in ("accessors", "bufferViews")})
    out, bv_map, views = bytearray(), {}, []
    for i, bv in enumerate(j["bufferViews"]):
        if i not in live_bv: continue
        out += b"\0" * (-len(out) % 16)
        o0, n = bv.get("byteOffset", 0), bv["byteLength"]
        nb = dict(bv); nb["byteOffset"] = len(out); out += binc[o0:o0 + n]
        bv_map[i] = len(views); views.append(nb)
    j["bufferViews"] = views
    acc_map, new = {}, []
    for i, a in enumerate(accs):
        if i in dead: continue
        acc_map[i] = len(new); new.append(a)
    j["accessors"] = new
    remap_bufferviews(j["accessors"], bv_map)
    remap_bufferviews({k: v for k, v in j.items() if k not in ("accessors", "bufferViews")}, bv_map)
    for m in j.get("meshes", []):
        for p in m.get("primitives", []):
            p["attributes"] = {k: acc_map[v] for k, v in p["attributes"].items()}
            if "indices" in p: p["indices"] = acc_map[p["indices"]]
            if "targets" in p: p["targets"] = [{k: acc_map[v] for k, v in t.items()} for t in p["targets"]]
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s: s["inverseBindMatrices"] = acc_map[s["inverseBindMatrices"]]
    for a in j.get("animations", []):
        for s in a["samplers"]: s["input"], s["output"] = acc_map[s["input"]], acc_map[s["output"]]
    j["buffers"][0]["byteLength"] = len(out)
    return bytes(out)


def set_prop(j, binc, node_name, shape, side="R"):
    nodes = j["nodes"]
    node = next(n for n in nodes if n.get("name") == node_name)
    mesh = j["meshes"][node["mesh"]]
    skin = j["skins"][node.get("skin", 0)]
    hand = next(i for i, n in enumerate(nodes) if n.get("name") == f"Bip01 {side} Hand")
    jh = skin["joints"].index(hand)
    grip, R = hand_frame(j, side, HOOK[shape])
    prims = mesh["primitives"]
    if shape == "toolbag":    # the prop as it is, its handle bar (the top of the mesh) taken as the grip
        geo = []
        for p in prims:
            pos = accessor(j, binc, p["attributes"]["POSITION"]); nrm = accessor(j, binc, p["attributes"]["NORMAL"])
            tri = (accessor(j, binc, p["indices"]).astype(np.int64) if "indices" in p else np.arange(len(pos))).reshape(-1, 3)
            geo.append([pos, nrm, tri])
        allp = np.concatenate([g[0] for g in geo])
        ytop = allp[:, 1].max(); bar = allp[allp[:, 1] > ytop - 0.03]
        old_grip = np.array([bar[:, 0].mean(), ytop - 0.012, bar[:, 2].mean()])
        for g in geo: g[0] = g[0] - old_grip         # the toolbag was modelled with its long side on X and its top up
    elif shape == "laptop_bag":
        geo = laptop_bag()
        prims = prims[:1]
    else:
        raise SystemExit("unknown shape " + shape)
    jt = j["accessors"][prims[0]["attributes"]["JOINTS_0"]]["componentType"]
    old = {a for p in mesh["primitives"] for a in list(p["attributes"].values()) + ([p["indices"]] if "indices" in p else [])}
    same = shape == "toolbag"     # the same vertices in the same order: their UVs and colours still hold
    for p, (pos, nrm, tri) in zip(prims, geo):
        P = pos @ R.T + grip
        N = nrm @ R.T; N /= np.linalg.norm(N, axis=1, keepdims=True)
        n = len(P)
        joints = np.zeros((n, 4)); joints[:, 0] = jh
        weights = np.zeros((n, 4)); weights[:, 0] = 1.0
        binc, a_pos = pack(binc, j, P, 5126, "VEC3", 34962, minmax=True)
        binc, a_nrm = pack(binc, j, N, 5126, "VEC3", 34962)
        binc, a_jnt = pack(binc, j, joints, jt, "VEC4", 34962)
        binc, a_wgt = pack(binc, j, weights, 5126, "VEC4", 34962)
        binc, a_idx = pack(binc, j, tri.reshape(-1), 5125 if n > 65535 else 5123, "SCALAR", 34963)
        keep = {k: v for k, v in p["attributes"].items() if k not in ("POSITION", "NORMAL", "JOINTS_0", "WEIGHTS_0", "JOINTS_1", "WEIGHTS_1", "TANGENT") and (same or not k.startswith(("TEXCOORD", "COLOR")))}
        p["attributes"] = dict(keep, POSITION=a_pos, NORMAL=a_nrm, JOINTS_0=a_jnt, WEIGHTS_0=a_wgt)
        p["indices"] = a_idx
        p.pop("targets", None)
    mesh["primitives"] = prims
    binc = drop_unused(j, binc, old)
    span = np.concatenate([g[0] for g in geo])
    print("  %s on the %s hand: %d vertices, %.0f x %.0f x %.0f cm, its handle in the hook of the closed fingers"
          % (node_name, side, len(span), *(np.ptp(span, 0) * 100)))
    return binc


def main():
    a = sys.argv[1:]
    if a[0] == "--recipe":
        props = json.load(open(a[1])).get("props", [])
        if not props: return
        src = dst = a[2]
        j, binc = read_glb(src)
        for pr in props: binc = set_prop(j, binc, pr["node"], pr["shape"], pr.get("hand", "R"))
    else:
        src, node, shape = a[0], a[1], a[2]
        side = a[3] if len(a) > 3 and a[3] in ("L", "R") else "R"
        dst = a[4] if len(a) > 4 else (a[3] if len(a) > 3 and a[3] not in ("L", "R") else src)
        j, binc = read_glb(src)
        binc = set_prop(j, binc, node, shape, side)
    write_glb(dst, j, binc)
    print("props written to", dst)


if __name__ == "__main__":
    main()
