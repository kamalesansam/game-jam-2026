"""Posture of a walk, frame by frame: knee and hip bends, how far the hips sit below standing and how much they rise and
fall, the back's lean, where the arms hang. Works on a game file (Bip01 rig, GLB, one clip) and on a mixamo.com take
(FBX, X Bot), so a built clip can be checked against its source and against a person's walk.
Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/gait_posture.py -- <out.json> <file.glb>:<clip> | <file.fbx> ...
Each item prints one POSTURE line (the summary) and writes its rows (one a frame) and summary to out.json. Summary keys:
knee_stance_mean_L/R and knee_min_L/R (deg; a frame counts as stance while that ankle is within 2.5 cm of its lowest),
hip_drop_cm (hips below standing, on average, over the ankle), hip_bob_cm (rise and fall of the hips), trunk_mean (deg,
neck over hips, + forward; compare with rest.trunk, the person standing), uarm_mean_L/R (+ upper arm forward),
elbow_mean_L/R. A person walking at 1.5 m/s: knee about 5 deg at heel strike, 15 to 20 as the heel takes the weight,
about 5 at mid-stance; hips rise and fall about 5 cm; the back a few degrees forward of standing.
"""
import bpy, sys, os, json, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, ITEMS = argv[0], argv[1:]
UP = Vector((0, 0, 1))

BIP = dict(hipL="Bip01 L Thigh", hipR="Bip01 R Thigh", kneeL="Bip01 L Calf", kneeR="Bip01 R Calf",
           ankL="Bip01 L Foot", ankR="Bip01 R Foot", toeL="Bip01 L Toe0", toeR="Bip01 R Toe0",
           pel="Bip01 Pelvis", sp0="Bip01 Spine", sp1="Bip01 Spine1", sp2="Bip01 Spine2", neck="Bip01 Neck", head="Bip01 Head",
           shL="Bip01 L UpperArm", shR="Bip01 R UpperArm", elL="Bip01 L Forearm", elR="Bip01 R Forearm",
           wrL="Bip01 L Hand", wrR="Bip01 R Hand", clL="Bip01 L Clavicle", clR="Bip01 R Clavicle")
M = "mixamorig:"
MIXJ = dict(hipL=M + "LeftUpLeg", hipR=M + "RightUpLeg", kneeL=M + "LeftLeg", kneeR=M + "RightLeg",
            ankL=M + "LeftFoot", ankR=M + "RightFoot", toeL=M + "LeftToeBase", toeR=M + "RightToeBase",
            pel=M + "Hips", sp0=M + "Spine", sp1=M + "Spine1", sp2=M + "Spine2", neck=M + "Neck", head=M + "Head",
            shL=M + "LeftArm", shR=M + "RightArm", elL=M + "LeftForeArm", elR=M + "RightForeArm",
            wrL=M + "LeftHand", wrR=M + "RightHand", clL=M + "LeftShoulder", clR=M + "RightShoulder")


def sag(d, F):
    """a bone's angle from straight down, in the plane of walking: + forward"""
    return math.degrees(math.atan2(d.dot(F), -d.dot(UP)))


def pitch(d, F):
    """a bone's angle from straight up, in the plane of walking: + leaning forward"""
    return math.degrees(math.atan2(d.dot(F), d.dot(UP)))


def measure(J, F):
    """J: joint name -> world position"""
    hip = (J["hipL"] + J["hipR"]) / 2
    r = {}
    for s in "LR":
        h, k, a, t = J["hip" + s], J["knee" + s], J["ank" + s], J["toe" + s]
        th, sh = k - h, a - k
        r["knee" + s] = math.degrees(th.angle(sh))
        r["thigh" + s] = sag(th, F)
        r["shin" + s] = sag(sh, F)
        r["reach" + s] = (a - h).length / (th.length + sh.length)     # 1 = a straight leg
        r["ank_z" + s] = a.z
        u, f = J["el" + s] - J["sh" + s], J["wr" + s] - J["el" + s]
        r["uarm" + s] = sag(u, F)                     # + upper arm swung forward
        r["elbow" + s] = math.degrees(u.angle(f))
        r["wr_fwd" + s] = (J["wr" + s] - J["hip" + s]).dot(F)    # wrist ahead of the hip joint, metres
        r["wr_z" + s] = J["wr" + s].z - J["hip" + s].z           # wrist above the hip joint
        r["sh_fwd" + s] = (J["sh" + s] - hip).dot(F)
    r["hip_z"] = hip.z
    r["trunk"] = pitch(J["neck"] - hip, F)          # + back leaning forward
    r["lower_back"] = pitch(J["sp1"] - J["pel"], F)
    r["upper_back"] = pitch(J["neck"] - J["sp1"], F)
    r["head_fwd"] = (J["head"] - hip).dot(F)
    r["neck_fwd"] = (J["neck"] - hip).dot(F)
    return r


def joints_of(arm, names, pose=True):
    W = arm.matrix_world
    if pose:
        return {k: W @ arm.pose.bones[v].head for k, v in names.items() if v in arm.pose.bones}
    return {k: W @ arm.data.bones[v].head_local for k, v in names.items() if v in arm.data.bones}


def summary(rows, rest, F_name):
    out = {}
    n = len(rows)
    for s in "LR":
        z = [r["ank_z" + s] for r in rows]; lo = min(z)
        st = [r for r in rows if r["ank_z" + s] < lo + 0.025]          # this foot down
        sw = [r for r in rows if r["ank_z" + s] >= lo + 0.025]
        out["stance_frames_" + s] = len(st)
        out["knee_stance_mean_" + s] = sum(r["knee" + s] for r in st) / max(1, len(st))
        out["knee_stance_min_" + s] = min((r["knee" + s] for r in st), default=0)
        out["knee_stance_max_" + s] = max((r["knee" + s] for r in st), default=0)
        out["knee_swing_max_" + s] = max((r["knee" + s] for r in sw), default=0)
        out["knee_min_" + s] = min(r["knee" + s] for r in rows)
        out["thigh_range_" + s] = (min(r["thigh" + s] for r in rows), max(r["thigh" + s] for r in rows))
        out["reach_stance_mean_" + s] = sum(r["reach" + s] for r in st) / max(1, len(st))
        out["uarm_range_" + s] = (min(r["uarm" + s] for r in rows), max(r["uarm" + s] for r in rows))
        out["uarm_mean_" + s] = sum(r["uarm" + s] for r in rows) / n
        out["elbow_mean_" + s] = sum(r["elbow" + s] for r in rows) / n
        out["wr_fwd_mean_" + s] = sum(r["wr_fwd" + s] for r in rows) / n
        out["wr_fwd_range_" + s] = (min(r["wr_fwd" + s] for r in rows), max(r["wr_fwd" + s] for r in rows))
        out["wr_z_mean_" + s] = sum(r["wr_z" + s] for r in rows) / n
    hz = [r["hip_z"] for r in rows]
    ank = min(min(r["ank_z" + s] for r in rows) for s in "LR")
    out["hip_above_ankle_mean"] = sum(hz) / n - ank
    out["hip_above_ankle_rest"] = rest["hip_z"] - min(rest["ank_zL"], rest["ank_zR"])
    out["hip_drop_cm"] = (out["hip_above_ankle_rest"] - out["hip_above_ankle_mean"]) * 100
    out["hip_drop_pct_of_leg"] = out["hip_drop_cm"] / 100 / out["hip_above_ankle_rest"] * 100
    out["hip_bob_cm"] = (max(hz) - min(hz)) * 100
    for k in ("trunk", "lower_back", "upper_back", "head_fwd", "neck_fwd"):
        v = [r[k] for r in rows]; out[k + "_mean"] = sum(v) / n; out[k + "_range"] = (min(v), max(v))
    out["rest"] = {k: rest[k] for k in ("kneeL", "kneeR", "trunk", "lower_back", "upper_back", "thighL", "thighR",
                                         "uarmL", "uarmR", "elbowL", "elbowR", "hip_z", "head_fwd")}
    return out


def forward_of(J):
    F = (J["toeL"] + J["toeR"] - J["ankL"] - J["ankR"]); F.z = 0
    return F.normalized()


def run_glb(path, clip):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    ad = arm.animation_data
    for t in ad.nla_tracks: t.mute = True
    restJ = joints_of(arm, BIP, pose=False)
    F = forward_of(restJ)
    rest = measure(restJ, F)
    act = next((a for a in bpy.data.actions if a.name.split(".")[0] == clip or a.name.startswith(clip + "_")), None)
    if act is None:
        return None, None, None
    ad.action = act
    if hasattr(ad, "action_slot") and act.slots: ad.action_slot = act.slots[0]
    f0, f1 = map(int, act.frame_range)
    rows = []
    for f in range(f0, f1):
        sc.frame_set(f)
        rows.append(measure(joints_of(arm, BIP), F))
    lens = {s: ((restJ["knee" + s] - restJ["hip" + s]).length, (restJ["ank" + s] - restJ["knee" + s]).length) for s in "LR"}
    return rows, rest, {"frames": (f0, f1), "thigh_shin": lens, "height_head": restJ["head"].z}


def run_fbx(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    restJ = joints_of(arm, MIXJ, pose=False)
    F = forward_of(restJ)
    rest = measure(restJ, F)
    act = arm.animation_data.action
    f0, f1 = map(int, act.frame_range)
    rows = []
    for f in range(f0, f1):
        sc.frame_set(f)
        rows.append(measure(joints_of(arm, MIXJ), F))
    lens = {s: ((restJ["knee" + s] - restJ["hip" + s]).length, (restJ["ank" + s] - restJ["knee" + s]).length) for s in "LR"}
    return rows, rest, {"frames": (f0, f1), "thigh_shin": lens, "height_head": restJ["head"].z}


res = {}
for it in ITEMS:
    if it.endswith(".fbx"):
        rows, rest, meta = run_fbx(it); key = os.path.basename(it)
    else:
        path, clip = it.rsplit(":", 1)
        rows, rest, meta = run_glb(path, clip); key = os.path.basename(os.path.dirname(path)) + "/" + os.path.basename(path) + ":" + clip
        if rows is None:
            print("NOCLIP", key, "(the file has no clip of that name)", flush=True)
            continue
    s = summary(rows, rest, None)
    res[key] = {"summary": s, "meta": meta, "rows": rows}
    print("POSTURE", key, json.dumps({k: (round(v, 3) if isinstance(v, float) else v) for k, v in s.items() if k != "rest"}), flush=True)
    print("REST", key, json.dumps({k: round(v, 3) for k, v in s["rest"].items()}), json.dumps(meta, default=str), flush=True)
json.dump(res, open(OUT, "w"), default=lambda o: list(o) if hasattr(o, "__iter__") else str(o))
