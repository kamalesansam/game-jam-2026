"""Write each foot's sole into a character's GLB, so the game can keep the real sole out of the floor.

Reads the GLB's skin at bind pose and takes every vertex that the foot and toe bones carry on their own (at least 98%
of its weight). Of those it keeps the ones that can be the shoe's lowest point however the foot is turned: pitched up to
90 degrees either way and rolled up to 45. That is the outside of the sole, the heel's edge and tip, and the toe cap.
The toes bend on their own, so the points the toe bone mostly carries are searched apart from the foot's. Writes them
into the scene's extras as "soles" (three.js: gltf.scene.userData.soles):

  {"version": 1,
   "L": {"thigh": "Bip01_L_Thigh", "shin": "Bip01_L_Calf", "foot": "Bip01_L_Foot", "toe": "Bip01_L_Toe0",
         "points": [[w, fx, fy, fz, tx, ty, tz], ...]},
   "R": {... the same for the right leg ...}}

Bone names are as three.js gives them (GLTFLoader turns spaces into underscores). Each point is one vertex: (fx, fy, fz)
in the foot bone's own space at bind pose, (tx, ty, tz) in the toe bone's, and w the foot's share of its weight (the toe
carries the rest). Wherever the bones are now, the point is at
    world = w * (foot.matrixWorld x (fx, fy, fz)) + (1 - w) * (toe.matrixWorld x (tx, ty, tz))
which is three.js's own skinning for that vertex (GLTFLoader binds skins with an identity bind matrix). The numbers are
in the bones' own units (the rig's scale in the file is part of matrixWorld). Nothing else in the file changes.

Run:  python3 tools/glb/add_soles.py <character.glb> [out.glb]    (out defaults to overwriting the GLB)
"""
import math, sys
import numpy as np

from set_clips import read_glb, write_glb, local_matrix

SIZES = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
LEG = {"thigh": "Bip01 {} Thigh", "shin": "Bip01 {} Calf", "foot": "Bip01 {} Foot", "toe": "Bip01 {} Toe0"}
UP = np.array([0.0, 1.0, 0.0])


def three_name(n):
    """the name three.js's GLTFLoader gives a node (PropertyBinding.sanitizeNodeName)"""
    return "".join("_" if c.isspace() else c for c in n if c not in "[].:/")


def accessor(j, binc, i):
    a = j["accessors"][i]
    bv = j["bufferViews"][a["bufferView"]]
    dt = np.dtype(TYPES[a["componentType"]]); k = SIZES[a["type"]]; n = a["count"]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride") or dt.itemsize * k
    raw = np.frombuffer(binc, dtype=np.uint8, count=stride * (n - 1) + dt.itemsize * k, offset=start)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(n, dt.itemsize * k), strides=(stride, 1))
    out = np.ascontiguousarray(rows).view(dt).reshape(n, k).astype(np.float64)
    if a.get("normalized") and dt.kind in "ui":
        out /= float(np.iinfo(dt).max)
    return out


def world_rest(j):
    """every node's world matrix at rest, from the scene's roots down"""
    nodes = j["nodes"]; W = {}
    def down(i, P):
        W[i] = P @ local_matrix(nodes[i])
        for c in nodes[i].get("children", []): down(c, W[i])
    for r in j["scenes"][j.get("scene", 0)]["nodes"]: down(r, np.eye(4))
    return W


def foot_vertices(j, binc, jf, jt, share):
    """bind-pose positions and the foot's share (foot / (foot + toe)) of every vertex the two bones carry on their own"""
    P_all, w_all = [], []
    for n in j["nodes"]:
        if "skin" not in n or "mesh" not in n: continue
        for prim in j["meshes"][n["mesh"]]["primitives"]:
            at = prim["attributes"]
            if "JOINTS_0" not in at: continue
            P = accessor(j, binc, at["POSITION"])
            Jx = np.concatenate([accessor(j, binc, at[k]).astype(int) for k in ("JOINTS_0", "JOINTS_1") if k in at], 1)
            Wx = np.concatenate([accessor(j, binc, at[k]) for k in ("WEIGHTS_0", "WEIGHTS_1") if k in at], 1)
            wf = (Wx * (Jx == jf)).sum(1); wt = (Wx * (Jx == jt)).sum(1); tot = Wx.sum(1)
            keep = (wf + wt) >= share * np.maximum(tot, 1e-9)
            P_all.append(P[keep]); w_all.append(wf[keep] / (wf[keep] + wt[keep]))
    return np.concatenate(P_all), np.concatenate(w_all)


def soles(j, binc, share=0.98, step=3):
    nodes = j["nodes"]; skin = j["skins"][0]; joints = skin["joints"]
    ibm = accessor(j, binc, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)   # column-major in the file
    W = world_rest(j)
    by_name = {n.get("name"): i for i, n in enumerate(nodes)}
    out = {"version": 1}
    for side in ("L", "R"):
        names = {k: v.format(side) for k, v in LEG.items()}
        for v in names.values():
            assert v in by_name, "%s has no bone %r" % (side, v)
        jf, jt = joints.index(by_name[names["foot"]]), joints.index(by_name[names["toe"]])
        P, w = foot_vertices(j, binc, jf, jt, share)
        H = np.c_[P, np.ones(len(P))]
        F = (ibm[jf] @ H.T).T[:, :3]; T = (ibm[jt] @ H.T).T[:, :3]
        # the search runs in the rest pose: each part where its own bone puts it, the ankle as the origin
        Wf, Wt = W[joints[jf]], W[joints[jt]]
        G = np.where(w[:, None] >= 0.5, (Wf[:3, :3] @ F.T).T + Wf[:3, 3], (Wt[:3, :3] @ T.T).T + Wt[:3, 3]) - Wf[:3, 3]
        d = Wt[:3, 3] - Wf[:3, 3]; d[1] = 0; d /= np.linalg.norm(d)
        lat = np.cross(UP, d)
        ups = []
        for pitch in np.radians(np.arange(-90, 91, step)):
            for roll in np.radians(np.arange(-45, 46, step)):
                u = math.cos(pitch) * math.cos(roll) * UP + math.sin(pitch) * d + math.cos(pitch) * math.sin(roll) * lat
                ups.append(u / np.linalg.norm(u))
        U = np.array(ups)
        pick = set()
        for part in (w >= 0.5, w < 0.5):
            idx = np.nonzero(part)[0]
            if len(idx): pick.update(idx[np.argmin(G[idx] @ U.T, axis=0)].tolist())
        pick = sorted(pick, key=lambda i: (G[i] @ d, G[i] @ lat))
        out[side] = {k: three_name(v) for k, v in names.items()}
        out[side]["points"] = [[round(float(w[i]), 4)] + [round(float(x), 4) for x in (*F[i], *T[i])] for i in pick]
        # a check that needs no viewer: at rest, every point must sit where the skin puts it
        g = G[pick]; along = g @ d
        print("  %s: %d vertices on the foot and toes, %d of them can touch the floor (%d on the toes); they run %.1f cm"
              " from heel to toe, %.1f cm wide; the ankle is %.1f cm above the lowest of them at rest"
              % (side, len(P), len(pick), int((w[pick] < 0.5).sum()), (along.max() - along.min()) * 100,
                 (np.ptp(g @ lat)) * 100, -g[:, 1].min() * 100))
    return out


def main():
    src = sys.argv[1]; dst = sys.argv[2] if len(sys.argv) > 2 else src
    j, binc = read_glb(src)
    data = soles(j, binc)
    sc = j["scenes"][j.get("scene", 0)]
    sc.setdefault("extras", {})["soles"] = data
    write_glb(dst, j, binc)
    print("soles written to", dst, "(%d + %d points)" % (len(data["L"]["points"]), len(data["R"]["points"])))


if __name__ == "__main__":
    main()
