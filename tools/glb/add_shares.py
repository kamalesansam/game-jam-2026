"""Keep elbows and knees round when they bend: a helper bone at each joint that turns half as far as the bone below
it, and a wider hand-over of the skin from one bone to the next.

Skinning as three.js (and every game engine) does it averages each vertex between the bones that carry it. Round a
bend that average lies inside the limb, so a bent elbow or knee loses about a fifth of its thickness and folds along
one line. The scanned bodies (Sam, Grace, Joel, Claire) hand their skin over from one bone to the next in 4 to 5 cm,
which turns the fold into a crease. Two standard fixes, both made here:
  - where a body hands over in less than 8 cm, the hand-over is spread to about 10 cm: the lower bone's share of
    each vertex is smoothed across the joint, over the mesh, until it goes from 10% to 90% over that length of the
    limb (kept only if it widens the band by a centimetre or more). A second surface lying on the first (the top of
    Tanu's boots on her trousers) takes the share of the surface under it, so the two move together;
  - a helper bone sits at each joint in the lower bone's rest frame, under the same parent, and turns half as far as
    the lower bone. The middle of the band follows it, so there the skin bends at half the angle and keeps its
    distance from the joint (94 to 96% of the thickness at a 90 degree bend, against about 80% without it).
The shoulders are left as they are: every body here already hands its shoulder over in 9 to 15 cm, and the
shoulder's skin shares weights with the chest and back, which a helper there would change.
Every clip gets the helper's tracks: its rotation is the lower bone's, half way from rest (slerp 0.5); its position and
scale are the lower bone's own. The helpers are listed in the scene's extras as "shares" (three.js:
gltf.scene.userData.shares), so code that turns a lower bone itself after the clips, such as leg IK, can turn its
helper after it:

  {"version": 1, "turn": 0.5, "bones": [{"helper": "Bip01_L_Knee_helper", "of": "Bip01_L_Calf"}, ...]}
  helper.quaternion.slerpQuaternions(helperRest, ofBone.quaternion, 0.5)    // helperRest: the helper's quaternion at load

Names are as three.js gives them (spaces become underscores). Nothing else in the file changes: positions, normals,
UVs, materials, textures, morph targets and every other track keep their bytes; only the weights of the vertices near
each joint, the skin's joint list and its inverse bind matrices (one more per helper), and the new tracks are written.

Run:  python3 tools/glb/add_shares.py <character.glb> [out.glb]    (out defaults to overwriting the GLB)
A file that already has the helpers (a character rebuilt from the game's file, whose clips were swapped) gets only
their tracks written again, for the clips it has now; its weights are left alone.
"""
import sys
import numpy as np

from set_clips import read_glb, write_glb
from add_soles import accessor, three_name
from set_prop import pack, drop_unused

TURN = 0.5
# helper name; the bones above the joint; the bone below it; the next bone down the limb (gives the limb's direction);
# the zone where the hand-over is widened: half its length along the limb and its radius, in metres (wide enough for a
# loose sleeve or trouser leg); the hand-over band to reach, in cm
JOINTS = [
    ("Elbow", ["{s} UpperArm"], "{s} Forearm", "{s} Hand", 0.09, 0.20, 10.0),
    ("Knee", ["{s} Thigh"], "{s} Calf", "{s} Foot", 0.10, 0.20, 10.0),
]
LAYER_GAP = 0.03    # a surface within this of the main one round a joint lies on it, and takes its shares


def slerp(q0, Q, t):
    """rows of Q (x, y, z, w) turned from q0 towards them by t, on the short way round"""
    Q = Q / np.linalg.norm(Q, axis=1, keepdims=True)
    d = Q @ q0
    Q = np.where(d[:, None] < 0, -Q, Q); d = np.abs(d)
    th = np.arccos(np.clip(d, -1.0, 1.0)); s = np.sin(th)
    small = s < 1e-6
    a = np.where(small, 1 - t, np.sin((1 - t) * th) / np.where(small, 1, s))
    b = np.where(small, t, np.sin(t * th) / np.where(small, 1, s))
    R = a[:, None] * q0[None] + b[:, None] * Q
    return R / np.linalg.norm(R, axis=1, keepdims=True)


class Skin:
    """every skinned vertex of the file in one set, with the weights as one column per joint"""

    def __init__(self, j, binc):
        assert len(j.get("skins", [])) == 1, "one skin expected"
        self.j = j
        sk = j["skins"][0]
        self.joints = list(sk["joints"])
        self.col = {j["nodes"][k]["name"]: c for c, k in enumerate(self.joints)}
        ibm = accessor(j, binc, sk["inverseBindMatrices"])
        self.ibm_rows = ibm
        self.jpos = np.array([np.linalg.inv(r.reshape(4, 4).T)[:3, 3] for r in ibm])
        self.prims, seen = [], set()
        for n in j["nodes"]:
            if "mesh" not in n or "skin" not in n or n["mesh"] in seen: continue
            seen.add(n["mesh"])
            for p in j["meshes"][n["mesh"]]["primitives"]:
                if "JOINTS_0" in p["attributes"]: self.prims.append(p)
        Ps, J4s, W4s, Is, self.span, off = [], [], [], [], [], 0
        for p in self.prims:
            at = p["attributes"]
            P = accessor(j, binc, at["POSITION"])
            Ps.append(P); J4s.append(accessor(j, binc, at["JOINTS_0"]).astype(int)); W4s.append(accessor(j, binc, at["WEIGHTS_0"]))
            I = accessor(j, binc, p["indices"]).astype(int).reshape(-1, 3) if "indices" in p else np.arange(len(P)).reshape(-1, 3)
            Is.append(I + off); self.span.append((off, off + len(P))); off += len(P)
        self.P = np.vstack(Ps); self.J4 = np.vstack(J4s); self.W4 = np.vstack(W4s); self.I = np.vstack(Is)
        self.W = np.zeros((len(self.P), len(self.joints)))
        for k in range(4):
            np.add.at(self.W, (np.arange(len(self.P)), self.J4[:, k]), self.W4[:, k])
        self.W0 = self.W.copy()
        # coincident vertices (UV seams, material borders) count as one for smoothing
        key = np.round(self.P / 1e-5).astype(np.int64)
        _, self.uid = np.unique(key, axis=0, return_inverse=True)
        self.uid = self.uid.reshape(-1)
        E = np.vstack([self.I[:, [0, 1]], self.I[:, [1, 2]], self.I[:, [2, 0]]])
        E = self.uid[E]; E = E[E[:, 0] != E[:, 1]]
        self.E = np.unique(np.sort(E, axis=1), axis=0)
        self.nu = self.uid.max() + 1
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        G = coo_matrix((np.ones(len(self.E)), (self.E[:, 0], self.E[:, 1])), shape=(self.nu, self.nu))
        self.surface = connected_components(G, directed=False)[1][self.uid]

    @staticmethod
    def share(W, ia, ib):
        """the bones' joint weight and the lower bone's share x = w_b / (w_a + w_b) of each vertex"""
        sAB = W[:, ia].sum(1) + W[:, ib]
        return sAB, np.where(sAB > 1e-6, W[:, ib] / np.maximum(sAB, 1e-6), 0)

    @staticmethod
    def band_of(x, sAB, zone, sv):
        """length along the limb (cm) over which the share x goes from 10% to 90%"""
        m = zone & (sAB > 0.9) & (x > 0.1) & (x < 0.9)
        return float(np.percentile(sv[m], 95) - np.percentile(sv[m], 5)) * 100 if m.sum() > 5 else None

    def band(self, W, ia, ib, zone, sv):
        sAB, x = self.share(W, ia, ib)
        return self.band_of(x, sAB, zone, sv)

    def smoothing(self, W, ia, ib, zone, alpha=0.5, passes=120):
        """Laplacian-smooth the share x over the zone, one pass at a time: yields (passes, x)"""
        sAB, x0 = self.share(W, ia, ib)
        ok = zone & (sAB > 0.98)
        x = np.zeros(self.nu); cnt = np.zeros(self.nu)
        np.add.at(x, self.uid, x0); np.add.at(cnt, self.uid, 1); x /= np.maximum(cnt, 1)
        inside = np.zeros(self.nu); np.add.at(inside, self.uid, ok.astype(float)); okU = inside >= cnt
        E = self.E[okU[self.E[:, 0]] | okU[self.E[:, 1]]]
        deg = np.zeros(self.nu); np.add.at(deg, E[:, 0], 1); np.add.at(deg, E[:, 1], 1)
        for k in range(1, passes + 1):
            s = np.zeros(self.nu); np.add.at(s, E[:, 0], x[E[:, 1]]); np.add.at(s, E[:, 1], x[E[:, 0]])
            x = np.where(okU, x + alpha * (s / np.maximum(deg, 1) - x), x)
            yield k, np.where(ok, x[self.uid], x0)

    def with_share(self, W, ia, ib, x, zone):
        """the weights with the lower bone's share set to x round the joint; the bones above keep their proportions
        of what is left"""
        W = W.copy()
        sAB, _ = self.share(W, ia, ib)
        ok = zone & (sAB > 0.98)
        pa = W[:, ia]; ps = pa.sum(1, keepdims=True)
        frac = np.where(ps > 1e-6, pa / np.maximum(ps, 1e-6), 1.0 / len(ia))
        W[ok, ib] = x[ok] * sAB[ok]
        W[np.ix_(ok, ia)] = ((1 - x[ok]) * sAB[ok])[:, None] * frac[ok]
        return W

    def follow(self, W, ia, ib, zone):
        """a surface lying on the main one round the joint (within LAYER_GAP) takes the main one's share at the
        nearest points, so a boot top or a patch moves with the cloth under it; returns the weights and the count"""
        from scipy.spatial import cKDTree
        sv, n = np.unique(self.surface[zone], return_counts=True)
        main = zone & (self.surface == sv[np.argmax(n)])
        other = zone & ~main
        if not other.any():
            return W, 0
        d, i = cKDTree(self.P[main]).query(self.P[other], k=4)
        near = d[:, 0] < LAYER_GAP
        if not near.any():
            return W, 0
        W = W.copy()
        sAB = W[:, ia].sum(1) + W[:, ib]
        x = np.where(sAB > 1e-6, W[:, ib] / np.maximum(sAB, 1e-6), 0)
        w = 1 / np.maximum(d, 1e-4); xo = (x[main][i] * w).sum(1) / w.sum(1)
        idx = np.flatnonzero(other)[near]
        pa = W[idx][:, ia]; ps = pa.sum(1, keepdims=True)
        frac = np.where(ps > 1e-6, pa / np.maximum(ps, 1e-6), 1.0 / len(ia))
        W[idx, ib] = xo[near] * sAB[idx]
        W[np.ix_(idx, ia)] = ((1 - xo[near]) * sAB[idx])[:, None] * frac
        return W, len(idx)

    @staticmethod
    def split(W, ia, ib):
        """re-split the hand-over above -> below as a tent above -> helper -> below: the helper carries the middle of
        the band (all of it where the two bones shared a vertex equally). Made wherever the two carry a vertex between
        them, so the skin just outside the widened zone moves with the skin inside it. Returns the new weights and the
        helper's"""
        W = W.copy()
        pa = W[:, ia]; ps = pa.sum(1); sAB = ps + W[:, ib]
        sel = sAB > 0.9
        x = np.where(sAB > 1e-6, W[:, ib] / np.maximum(sAB, 1e-6), 0)
        frac = np.where(ps[:, None] > 1e-6, pa / np.maximum(ps, 1e-6)[:, None], 1.0 / len(ia))
        h = np.zeros(len(W))
        h[sel] = sAB[sel] * (1 - np.abs(2 * x[sel] - 1))
        W[np.ix_(sel, ia)] = (sAB[sel] * np.maximum(0, 1 - 2 * x[sel]))[:, None] * frac[sel]
        W[sel, ib] = sAB[sel] * np.maximum(0, 2 * x[sel] - 1)
        return W, h


def tracks(j, binc, helpers):
    """write every clip's tracks for the helper bones, [(helper node, lower bone node)], in place of any they had:
    the rotation is the lower bone's, turned from the helper's rest by TURN; position and scale are the lower bone's
    own. Returns the binary and the accessors that may no longer be read."""
    nodes = j["nodes"]; hs = {hi for hi, _ in helpers}; old = set()
    for an in j.get("animations", []):
        keep = [c for c in an["channels"] if c["target"].get("node") not in hs]
        if len(keep) < len(an["channels"]):
            old |= {an["samplers"][c["sampler"]]["output"] for c in an["channels"] if c["target"].get("node") in hs}
            used = sorted({c["sampler"] for c in keep})
            remap = {o: k for k, o in enumerate(used)}
            an["samplers"] = [an["samplers"][o] for o in used]
            for c in keep: c["sampler"] = remap[c["sampler"]]
            an["channels"] = keep
        ch = {(c["target"]["node"], c["target"]["path"]): c["sampler"] for c in an["channels"]}
        for hi, hb in helpers:
            q0 = np.array(nodes[hi].get("rotation", [0, 0, 0, 1]), float)
            for path in ("rotation", "translation", "scale"):
                if (hb, path) not in ch: continue
                smp = an["samplers"][ch[(hb, path)]]
                interp = smp.get("interpolation", "LINEAR"); out = smp["output"]
                if path == "rotation":
                    assert interp != "CUBICSPLINE", "cubic-spline rotation tracks are not handled"
                    binc, out = pack(binc, j, slerp(q0, accessor(j, binc, smp["output"]), TURN), 5126, "VEC4")
                an["samplers"].append({"input": smp["input"], "output": out, "interpolation": interp})
                an["channels"].append({"sampler": len(an["samplers"]) - 1, "target": {"node": hi, "path": path}})
    return binc, old


def add_shares(j, binc):
    nodes = j["nodes"]
    names = [n.get("name", "") for n in nodes]
    by = {n: i for i, n in enumerate(names)}
    have = [i for i, n in enumerate(names) if n.endswith(" helper")]
    if have:
        lower = {"Bip01 %s %s helper" % (s, nm): "Bip01 " + below.format(s=s) for nm, _, below, *_ in JOINTS for s in "LR"}
        odd = [names[i] for i in have if lower.get(names[i]) not in by]
        if odd:
            raise SystemExit("helper bones this tool does not know: " + ", ".join(odd))
        binc, old = tracks(j, binc, [(i, by[lower[names[i]]]) for i in have])
        print("  the file already has its %d helper bones: their tracks written again for every clip" % len(have))
        return drop_unused(j, binc, old)
    S = Skin(j, binc)
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    W, helpers = S.W.copy(), []
    for name, above, below, after, L, R, band in JOINTS:
        for s in "LR":
            A = [a for a in ("Bip01 " + x.format(s=s) for x in above) if a in S.col]
            b, nx = "Bip01 " + below.format(s=s), "Bip01 " + after.format(s=s)
            if not A or b not in S.col or nx not in S.col:
                print("  %s %s: bones missing, skipped" % (s, name)); continue
            ia, ib = [S.col[a] for a in A], S.col[b]
            c = S.jpos[ib]; d = S.jpos[S.col[nx]] - c; d /= np.linalg.norm(d)
            rel = S.P - c; sv = rel @ d; radial = np.linalg.norm(rel - sv[:, None] * d, axis=1)
            sAB = W[:, ia].sum(1) + W[:, ib]
            zone = (np.abs(sv) < L) & (radial < R) & (sAB > 0.9)
            if zone.sum() < 20:
                print("  %s %s: only %d vertices round the joint, skipped" % (s, name, zone.sum())); continue
            b0 = S.band(W, ia, ib, zone, sv); Ws, it, b1 = W, 0, b0
            if b0 is not None and b0 < 0.8 * band:      # a hand-over of 8 cm or more is left to the helper alone
                sAB_, _ = S.share(W, ia, ib)
                best = (abs(b0 - band), 0, None, b0)
                for k, x in S.smoothing(W, ia, ib, zone):
                    bk = S.band_of(x, sAB_, zone, sv) or 0
                    if abs(bk - band) < best[0]: best = (abs(bk - band), k, x, bk)
                    if bk >= band: break
                if best[2] is not None and best[3] - b0 >= 1.0:
                    _, it, x, b1 = best
                    Ws = S.with_share(W, ia, ib, x, zone)
            Ws, nf = S.follow(Ws, ia, ib, zone)
            W, h = S.split(Ws, ia, ib)
            outside = (h > 0.01) & ~zone
            W = np.hstack([W, h[:, None]])
            hb = by[b]; hp = parent[hb]
            nb = nodes[hb]
            assert "matrix" not in nb, b + " is stored as a matrix"
            hn = {"name": "Bip01 %s %s helper" % (s, name)}
            for k in ("translation", "rotation", "scale"):
                if k in nb: hn[k] = list(nb[k])
            nodes.append(hn); hi = len(nodes) - 1
            nodes[hp].setdefault("children", []).append(hi)
            helpers.append((hi, hb, ib))
            fmt = lambda v: "%.1f" % v if v is not None else "?"
            print("  %s %s: %d vertices round the joint; hand-over %s -> %s cm (%d smoothing passes)%s; helper under %s carries up to %.0f%%, and %d vertices outside the zone"
                  % (s, name, zone.sum(), fmt(b0), fmt(b1), it,
                     "; %d vertices of a second surface follow the one under them" % nf if nf else "",
                     names[hp], 100 * h.max(), outside.sum()))
    if not helpers:
        return binc
    sk = j["skins"][0]
    old = {sk["inverseBindMatrices"]}
    # the four biggest shares of each vertex that changed; the others keep their exact bytes
    W0 = np.hstack([S.W0, np.zeros((len(W), len(helpers)))])
    changed = np.abs(W - W0).max(1) > 1e-7
    top = np.argsort(-W, axis=1, kind="stable")[:, :4]
    w4 = np.take_along_axis(W, top, 1); w4[w4 < 1e-6] = 0
    lost = W.sum(1) - w4.sum(1)
    w4 /= w4.sum(1, keepdims=True)
    j4 = np.where(w4 > 0, top, 0)
    print("  %d vertices re-weighted; at most %.1f%% of a vertex's weight dropped to keep 4 bones a vertex"
          % (changed.sum(), 100 * (lost[changed].max() if changed.any() else 0)))
    joints = sk["joints"] + [hi for hi, _, _ in helpers]
    for p, (a, z) in zip(S.prims, S.span):
        if not changed[a:z].any(): continue
        J = S.J4[a:z].copy(); Wt = S.W4[a:z].copy(); m = changed[a:z]
        J[m] = j4[a:z][m]; Wt[m] = w4[a:z][m]
        at = p["attributes"]; old |= {at["JOINTS_0"], at["WEIGHTS_0"]}
        jt = j["accessors"][at["JOINTS_0"]]["componentType"]
        if jt == 5121 and len(joints) > 255: jt = 5123
        binc, at["JOINTS_0"] = pack(binc, j, J, jt, "VEC4", 34962)
        binc, at["WEIGHTS_0"] = pack(binc, j, Wt, 5126, "VEC4", 34962)
    ibm = np.vstack([S.ibm_rows] + [S.ibm_rows[ib][None] for _, _, ib in helpers])
    binc, sk["inverseBindMatrices"] = pack(binc, j, ibm, 5126, "MAT4")
    sk["joints"] = joints
    # the tracks: every clip that turns the lower bone turns its helper half as far
    binc, more = tracks(j, binc, [(hi, hb) for hi, hb, _ in helpers]); old |= more
    sc = j["scenes"][j.get("scene", 0)]
    sc.setdefault("extras", {})["shares"] = {"version": 1, "turn": TURN, "bones": [
        {"helper": three_name(nodes[hi]["name"]), "of": three_name(nodes[hb]["name"])} for hi, hb, _ in helpers]}
    return drop_unused(j, binc, old)


def main():
    src = sys.argv[1]; dst = sys.argv[2] if len(sys.argv) > 2 else src
    j, binc = read_glb(src)
    binc = add_shares(j, binc)
    write_glb(dst, j, binc)
    print("helpers written to", dst)


if __name__ == "__main__":
    main()
