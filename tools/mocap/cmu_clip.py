"""Make a person's activity clip (slicing, lifting, a sip of coffee) from a CMU motion capture take, on their own skeleton.

The people on the floors had only idle, walk, jog and reach, so each one stood looping the reach clip slowly: one hand
going up and down. This carries a real capture from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu,
free for any use) onto a character's Rocketbox Biped bones and writes the dump that tools/glb/set_clips.py puts into
the GLB, so a person is really doing their job: a chef slicing, a lifter pressing a bar, a guard sipping a coffee.

How a take is carried over (numpy only, no Blender):
 1. the take is read (ASF skeleton, AMC frames, 120 a second) and each bone's world turn from the capture's T-pose is
    worked out; the stretch asked for is taken, resampled to 30 a second, and turned to face where the person faces;
 2. each Biped bone takes its capture bone's world turn, after one fixed turn that lays the bone as it lies at rest
    onto the capture bone at rest (the Rocketbox rest is an A-pose: this is what lowers the arms 45 degrees);
 3. legs "take": the legs and hips are the capture's, the hips' travel scaled by leg length; legs "idle": the legs and
    hips come from the person's own idle clip (some takes lost a leg's markers, and standing work needs no step), and
    the trunk, arms and head keep the capture's turns against the hips;
 4. half of the hand's twist about the forearm goes into the forearm, as a real forearm turns (there are no twist bones);
 5. fingers close round a handle by the share asked for (grip), the thumb by half as much;
 6. the stretch is made to loop: its last second fades into its first, turn by turn;
 7. the soles stay where the person's rest pose puts them on average, so the clip stands on the same floor as the idle.
Bones the capture has no part for (face, fingers without a grip) follow their parent rigidly.

Run:  python3 tools/mocap/cmu_clip.py <recipe.json> <out clips.json>
Recipe: {"character": "public/characters/grace.glb", "clips": {"slice": {"asf": "assets-src/cmu/80.asf",
         "amc": "assets-src/cmu/80_32.amc", "from": 2.6, "to": 11.6, "legs": "idle", "grip_R": 0.8, "fade": 1.0}}}
Optional per clip: "yaw" (deg, turns the take after it is set to face forward), "lean" (deg, the trunk tipped forward
from the hips, for a lower table), "arms_in" (deg, upper arms brought in toward the body), "speed" (x playback rate).
Then: python3 tools/glb/set_clips.py public/characters/grace.glb <out clips.json>
"""
import json, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "glb"))
from asfamc import read_asf, read_amc, fk          # noqa: E402
from set_clips import read_glb, local_matrix, qmat, matq, C   # noqa: E402

FPS = 30
SRC_FPS = 120

# Biped bone <- capture bone, and the Biped joint the bone points at (for the rest alignment)
MAP = {
    "Bip01 Spine": ("lowerback", "Bip01 Spine1"),
    "Bip01 Spine1": ("upperback", "Bip01 Spine2"),
    "Bip01 Spine2": ("thorax", "Bip01 Neck"),
    "Bip01 Neck": ("lowerneck", "Bip01 Head"),
    "Bip01 Head": ("head", None),
}
for s, c in (("L", "l"), ("R", "r")):
    MAP.update({
        f"Bip01 {s} Clavicle": (f"{c}clavicle", f"Bip01 {s} UpperArm"),
        f"Bip01 {s} UpperArm": (f"{c}humerus", f"Bip01 {s} Forearm"),
        f"Bip01 {s} Forearm": (f"{c}radius", f"Bip01 {s} Hand"),
        f"Bip01 {s} Hand": (f"{c}hand", f"Bip01 {s} Finger2"),
        f"Bip01 {s} Thigh": (f"{c}femur", f"Bip01 {s} Calf"),
        f"Bip01 {s} Calf": (f"{c}tibia", f"Bip01 {s} Foot"),
        f"Bip01 {s} Foot": (f"{c}foot", f"Bip01 {s} Toe0"),
    })
LEGS = [f"Bip01 {s} {b}" for s in "LR" for b in ("Thigh", "Calf", "Foot", "Toe0")]
PELVIS = "Bip01 Pelvis"


def axis_angle(axis, ang):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def arc(u, v):
    """the shortest turn taking direction u onto direction v"""
    u = u / np.linalg.norm(u); v = v / np.linalg.norm(v)
    ax = np.cross(u, v); s = np.linalg.norm(ax); c = float(np.dot(u, v))
    if s < 1e-9: return np.eye(3)
    return axis_angle(ax, np.arctan2(s, c))


def yaw_of(R, fwd):
    """the turn about the vertical that R gives the way forward"""
    f = R @ fwd; f[1] = 0; f /= np.linalg.norm(f)
    return axis_angle([0, 1, 0], np.arctan2(f[0], f[2]) - np.arctan2(fwd[0], fwd[2]))


def qslerp(a, b, t):
    if np.dot(a, b) < 0: b = -b
    d = float(np.clip(np.dot(a, b), -1, 1))
    if d > 0.9995: q = a + (b - a) * t
    else:
        th = np.arccos(d); q = (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)
    return q / np.linalg.norm(q)


class Rig:
    """the character's skeleton at rest, in glTF world (Y up)"""
    def __init__(self, path):
        self.j, self.bin = read_glb(path)
        nodes = self.j["nodes"]
        self.parent = {}
        for i, n in enumerate(nodes):
            for c in n.get("children", []): self.parent[c] = i
        self.idx = {n.get("name"): i for i, n in enumerate(nodes)}
        self.joints = [nodes[i]["name"] for i in self.j["skins"][0]["joints"]]
        self.local = [local_matrix(n) for n in nodes]
        self.world = {}
        for name in self.joints: self.world[name] = self.W(self.idx[name])
        self.pos = {n: self.world[n][:3, 3].copy() for n in self.joints}
        self.par = {n: nodes[self.parent[self.idx[n]]]["name"] for n in self.joints}
        # the joints in parent-first order
        self.order, seen = [], set()
        def visit(n):
            if n in seen: return
            if self.par[n] in self.pos: visit(self.par[n])
            seen.add(n); self.order.append(n)
        for n in self.joints: visit(n)
        f = self.pos["Bip01 L Toe0"] + self.pos["Bip01 R Toe0"] - self.pos["Bip01 L Foot"] - self.pos["Bip01 R Foot"]
        f[1] = 0; self.fwd = f / np.linalg.norm(f)

    def W(self, i):
        return (self.W(self.parent[i]) if i in self.parent else np.eye(4)) @ self.local[i]

    def clip_len(self, name):
        anim = next(a for a in self.j["animations"] if a["name"] == name)
        acc = self.j["accessors"]
        return max(acc[s["input"]]["max"][0] for s in anim["samplers"])

    def clip(self, name, times):
        """world turns from rest and joint positions of the file's own clip at the given times"""
        nodes = self.j["nodes"]
        anim = next(a for a in self.j["animations"] if a["name"] == name)
        acc = self.j["accessors"]; bvs = self.j["bufferViews"]
        def read(ai):
            a = acc[ai]; bv = bvs[a["bufferView"]]
            k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
            o = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            return np.frombuffer(self.bin[o:o + a["count"] * k * 4], dtype="<f4").reshape(a["count"], k)
        ch = {}
        for c in anim["channels"]:
            s = anim["samplers"][c["sampler"]]
            ch[(c["target"]["node"], c["target"]["path"])] = (read(s["input"])[:, 0], read(s["output"]))
        dur = max(v[0][-1] for v in ch.values())
        out = []
        for t in times:
            t = t % dur if dur > 0 else 0
            loc = {}
            for i in range(len(nodes)):
                n = nodes[i]
                T = np.array(n.get("translation", [0, 0, 0]), float); R = n.get("rotation", [0, 0, 0, 1]); S = np.array(n.get("scale", [1, 1, 1]), float)
                for path in ("translation", "rotation", "scale"):
                    if (i, path) not in ch: continue
                    ti, v = ch[(i, path)]
                    if len(ti) == 1 or t <= ti[0]: val = v[0]
                    elif t >= ti[-1]: val = v[-1]
                    else:
                        k = np.searchsorted(ti, t) - 1; u = (t - ti[k]) / (ti[k + 1] - ti[k])
                        val = qslerp(v[k].astype(float), v[k + 1].astype(float), u)[[0, 1, 2, 3]] if path == "rotation" else v[k] * (1 - u) + v[k + 1] * u
                    if path == "translation": T = np.array(val, float)
                    elif path == "rotation": R = list(val)
                    else: S = np.array(val, float)
                M = np.eye(4); M[:3, :3] = qmat(*R) @ np.diag(S); M[:3, 3] = T
                loc[i] = M
            wm = {}
            def Wt(i):
                if i not in wm: wm[i] = (Wt(self.parent[i]) if i in self.parent else np.eye(4)) @ loc[i]
                return wm[i]
            D, P = {}, {}
            for n in self.joints:
                M = Wt(self.idx[n]); R0 = self.world[n]
                Rm = M[:3, :3] / np.linalg.norm(M[:3, :3], axis=0); R0m = R0[:3, :3] / np.linalg.norm(R0[:3, :3], axis=0)
                D[n] = Rm @ R0m.T; P[n] = M[:3, 3].copy()
            out.append((D, P))
        return out


def make(rig, cfg, base):
    bones, hier, _ = read_asf(os.path.join(base, cfg["asf"]))
    res, _ = fk(bones, hier, read_amc(os.path.join(base, cfg["amc"])))
    speed, a, b, fade = cfg.get("speed", 1.0), cfg["from"], cfg["to"], cfg.get("fade", 1.0)
    assert a - fade >= 0 and b * SRC_FPS < len(res) - 1, "the stretch and its fade must lie inside the take"
    L = b - a                                   # take seconds in one loop
    n = int(round(L / speed * FPS))             # output frames; frame n is frame 0 again
    step = L / n                                # take seconds per output frame

    def src(t):
        f = t * SRC_FPS; i = max(0, min(len(res) - 2, int(np.floor(f)))); u = f - i
        (R0, P0), (R1, P1) = res[i], res[i + 1]
        R = {}
        for k in R0:
            q = qslerp(matq(R0[k]), matq(R1[k]), u)
            R[k] = qmat(*q)
        return R, {k: P0[k] * (1 - u) + P1[k] * u for k in P0}

    # face the person's way: the take's mean facing over the stretch, from its hips
    fw = np.zeros(3)
    for t in np.linspace(a, b, 24):
        _, P = src(t)
        l = P["lhipjoint"] - P["rhipjoint"]; l[1] = 0; l /= np.linalg.norm(l)
        fw += np.cross(l, [0, 1, 0])
    fw[1] = 0; fw /= np.linalg.norm(fw)
    yaw = np.arctan2(rig.fwd[0], rig.fwd[2]) - np.arctan2(fw[0], fw[2]) + np.radians(cfg.get("yaw", 0))
    Ry = axis_angle([0, 1, 0], yaw)

    A = {tb: (arc(rig.pos[ch] - rig.pos[tb], bones[sb]["dir"]) if ch else np.eye(3)) for tb, (sb, ch) in MAP.items()}
    leg_src = bones["lfemur"]["len"] + bones["ltibia"]["len"]
    leg_tgt = np.linalg.norm(rig.pos["Bip01 L Calf"] - rig.pos["Bip01 L Thigh"]) + np.linalg.norm(rig.pos["Bip01 L Foot"] - rig.pos["Bip01 L Calf"])
    scale = leg_tgt / leg_src

    idle = None
    if cfg.get("legs", "take") == "idle":       # the person's own idle, a whole number of its cycles over the loop
        d = rig.clip_len("idle"); k = max(1, round((n / FPS) / d))
        idle = rig.clip("idle", [i / n * k * d for i in range(n)])

    side = np.cross(rig.fwd, [0, 1, 0])          # the person's left-to-right... any horizontal axis across them
    Rlean = axis_angle(side, np.radians(abs(cfg.get("lean", 0))))
    if np.dot(Rlean @ np.array([0, 1, 0]), rig.fwd) < 0: Rlean = Rlean.T   # a positive lean tips forward
    if cfg.get("lean", 0) < 0: Rlean = Rlean.T
    arms_in = np.radians(cfg.get("arms_in", 0))

    def pose(t, k):
        """bone turns and hip position for take time t on output frame k (the idle runs on the output's clock)"""
        R, P = src(t)
        Rroot = Ry @ R["root"]
        D = {}
        D[PELVIS] = idle[k][0][PELVIS] if idle else Rroot
        # the capture's hips onto these hips. With the person's own legs, only the hips' heading carries over: a
        # capture's hips often lean or roll a little (where its markers sat), which would tip the whole upper body
        rel = yaw_of(D[PELVIS], rig.fwd) @ yaw_of(Rroot, rig.fwd).T if idle else D[PELVIS] @ Rroot.T
        for tb, (sb, _) in MAP.items():
            if tb in LEGS: D[tb] = idle[k][0][tb] if idle else Ry @ R[sb] @ A[tb]
            else: D[tb] = Rlean @ rel @ Ry @ R[sb] @ A[tb]
        if idle: D["Bip01 L Toe0"], D["Bip01 R Toe0"] = idle[k][0]["Bip01 L Toe0"], idle[k][0]["Bip01 R Toe0"]
        if arms_in:
            for s, sg in (("L", -1), ("R", 1)):
                D[f"Bip01 {s} UpperArm"] = axis_angle(rig.fwd, sg * arms_in) @ D[f"Bip01 {s} UpperArm"]
        hips = idle[k][1][PELVIS].copy() if idle else Ry @ P["root"] * scale
        return D, hips

    # loop: over the last 'fade' seconds each frame blends into the take as it runs up to 'from'
    raw = []
    for k in range(n):
        u = k * step
        D, hips = pose(a + u, k)
        w = (u - (L - fade)) / fade
        if w > 0:
            w = w * w * (3 - 2 * w)
            D2, hips2 = pose(a + u - L, k)
            for bn in D:
                if idle and (bn in LEGS or bn == PELVIS): continue
                D[bn] = qmat(*qslerp(matq(D[bn]), matq(D2[bn]), w))
            if not idle: hips = hips * (1 - w) + hips2 * w
        raw.append((D, hips))
    if not idle:   # the hips travel round the rest pelvis
        m = np.mean([h for _, h in raw], axis=0)
        for i, (D, h) in enumerate(raw): raw[i] = (D, h - [m[0], 0, m[2]] + [rig.pos[PELVIS][0], 0, rig.pos[PELVIS][2]])

    # tone down a part's turn against its parent: shrug (clavicles) and neck (neck and head), as shares of the take's
    def ease_to(D, child, parent, share):
        Q = D[parent].T @ D[child]
        q = matq(Q); ang = 2 * np.arctan2(np.linalg.norm(q[:3]), q[3])
        if ang > 1e-6: Q = axis_angle(q[:3], ang * share)
        else: Q = np.eye(3)
        return D[parent] @ Q
    for D, _ in raw:
        sh, nk = cfg.get("shrug", 1.0), cfg.get("neck", 1.0)
        if sh != 1.0:
            for s in "LR":
                c = f"Bip01 {s} Clavicle"; old = D[c]; D[c] = ease_to(D, c, "Bip01 Spine2", sh)
                # the arm keeps its turn in the world: only the shoulder comes down
        if nk != 1.0:
            hd = D["Bip01 Head"].copy()
            D["Bip01 Neck"] = ease_to(D, "Bip01 Neck", "Bip01 Spine2", nk)
            Qh = hd; D["Bip01 Head"] = ease_to({"Bip01 Neck": D["Bip01 Neck"], "Bip01 Head": hd}, "Bip01 Head", "Bip01 Neck", nk)

    # forearm twist: half the hand's twist about the forearm goes to the forearm
    for D, _ in raw:
        for s in "LR":
            fa, hd = f"Bip01 {s} Forearm", f"Bip01 {s} Hand"
            ax = D[fa] @ (rig.pos[hd] - rig.pos[fa]); ax /= np.linalg.norm(ax)
            q = matq(D[hd] @ D[fa].T)            # (x, y, z, w): the hand's turn on top of the forearm's, in the world
            p = np.dot(q[:3], ax)
            ang = 2 * np.arctan2(p, q[3])
            ang = (ang + np.pi) % (2 * np.pi) - np.pi
            D[fa] = axis_angle(ax, ang * cfg.get("twist", 0.5)) @ D[fa]

    # the hands' frames at rest, for the grip
    hands = {}
    for s in "LR":
        hd = rig.pos[f"Bip01 {s} Hand"]
        f = rig.pos[f"Bip01 {s} Finger2"] - hd; f /= np.linalg.norm(f)
        kx = rig.pos[f"Bip01 {s} Finger1"] - rig.pos[f"Bip01 {s} Finger4"]; kx /= np.linalg.norm(kx)
        nrm = np.cross(f, kx); nrm /= np.linalg.norm(nrm)
        th = rig.pos[f"Bip01 {s} Finger01"] - hd
        if np.dot(th, nrm) < 0: nrm = -nrm   # the palm's side: where the thumb is
        ax = kx if np.dot(np.cross(kx, f), nrm) > 0 else -kx   # a turn about ax takes the fingertips to the palm
        hands[s] = (ax, f, nrm)
    grip = {"L": cfg.get("grip_L", 0.0), "R": cfg.get("grip_R", 0.0)}

    out = []
    for D, hips in raw:
        DD, PP = {}, {}
        for nm in rig.order:
            par = rig.par[nm]
            if nm in D: DD[nm] = D[nm]
            else:
                DD[nm] = DD[par] if par in DD else np.eye(3)
                for s in "LR":
                    if grip[s] and nm.startswith(f"Bip01 {s} Finger"):
                        ax, f, nrm = hands[s]; code = nm.split("Finger")[1]
                        seg = len(code)
                        if code[0] == "0":   # the thumb closes a little way only
                            DD[nm] = DD[par] @ axis_angle(ax, np.radians({1: 15, 2: 25, 3: 20}[seg]) * grip[s])
                        else:
                            DD[nm] = DD[par] @ axis_angle(ax, np.radians({1: 50, 2: 65, 3: 40}[seg]) * grip[s])
            PP[nm] = hips.copy() if nm == PELVIS else ((PP[par] + DD[par] @ (rig.pos[nm] - rig.pos[par])) if par in PP else rig.pos[nm].copy())
        out.append((DD, PP))

    if not idle:   # soles on the rest pose's floor, on average
        soles = [s for s in rig.joints if s.endswith(" Foot") or s.endswith(" Toe0")]
        dy = np.mean([rig.pos[s][1] for s in soles]) - np.mean([P[s][1] for _, P in out for s in soles])
        for _, P in out:
            for nm in P: P[nm][1] += dy
    out.append(out[0])                          # the closing frame: the loop's seam
    bones_out = {nm: {"q": [], "p": []} for nm in rig.joints}
    for DD, PP in out:
        for nm in rig.joints:
            Db = C.T @ DD[nm] @ C; x, y, z, w = matq(Db)
            bones_out[nm]["q"].append([round(float(v), 7) for v in (w, x, y, z)])
            bones_out[nm]["p"].append([round(float(v), 6) for v in C.T @ PP[nm]])
    return {"dur": n / FPS, "n": n + 1, "fps": FPS, "bones": bones_out}


def main():
    recipe, outp = sys.argv[1], sys.argv[2]
    cfg = json.load(open(recipe))
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    base = cfg.get("base", root)
    rig = Rig(os.path.join(root, cfg["character"]))
    clips = {}
    for name, c in cfg["clips"].items():
        clips[name] = make(rig, c, base)
        print(name, clips[name]["n"], "frames", round(clips[name]["dur"], 2), "s")
    json.dump({"basis": "blender-world", "clips": clips}, open(outp, "w"))


if __name__ == "__main__":
    main()
