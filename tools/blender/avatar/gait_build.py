"""Make a character's walk and run from motion capture, whole: hips that rise, fall, turn and roll, feet that stay put.

The old export copied each bone's turn but threw away the capture's whole-body motion (the Biped root node "Bip01":
3 to 6 cm of bob, the hips' turn and roll), so everyone walked with locked, level hips. This keeps all of it. Per clip:
 1. the take is sampled frame by frame in its own world, whole-body motion included, and its loop seam is closed;
 2. it is turned to walk along the character's forward and each bone takes the take's world rotation (every character
    here shares the Rocketbox Biped bone frames, checked), the hips' travel and bob scaled by leg length;
 3. a style is layered on, so people do not all walk alike (keys below); the legs keep the capture's turns;
 4. the hips shift a little over the foot that carries the weight (the takes have none);
 5. feet are planted: while a foot carries weight its heel, ball or toe tip stays where it landed and on the floor, and
    no foot goes through the floor (two-bone leg IK; the knee keeps its plane and is never snapped straight); while a
    foot swings, its whole sole clears the floor by CLEAR (the knee bends more), so no toe drags; the log gives the
    share of each cycle a sole point is within 3 mm of the floor moving forward faster than 0.3 m/s ("toe drag");
 6. the cycle is set in place (the game moves the person); its natural speed in metres a second is reported.
The clip is written as an action on the character and dumped for tools/glb/set_clips.py, which swaps it into the GLB.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/gait_build.py -- <recipe.json> <out clips.json>
Recipe: {"character": "public/characters/grace.glb",
         "clips": {"walk": {"src": "assets-src/rocketbox/anims/f_walk_neutral_01.fbx", "style": {...}}, "jog": {...}}}
A take may be a Rocketbox one (Biped bones, copied as they are) or a mixamo.com one (assets-src/mixamo: X Bot bones,
carried over by from_mixamo). A take that holds several step cycles says so: {"src": ..., "cycles": 3, "use": 1} makes
the clip from its second cycle (the game needs one cycle, two steps, per clip).
Style keys, all optional: arm_swing and elbow_swing (x the take's swing), arm_out (deg, arms away from the hips),
elbow (deg, more bend), shrug (deg, shoulders up), lean (deg, chest forward), head (deg, chin down), twist (x the upper
body's counter turn), sway (x the hips' roll and turn), bob (x the rise and fall), surge (x the speed-up and slow-down
inside a step), side (cm, hips over the standing foot), cadence (x steps a second, same stride), pace (metres a
second: sets the cadence so the clip covers this much ground, whatever the person's size), stride (x step
length: a stroll is about stride 0.7 with cadence 0.75), hold (0..1, as hold_R or hold_L: that hand carries something and
keeps a steady turn, the load's long side along the walking line and its top straight up), hold_frame ("hand": the load
hangs from the hand along the fingers, its long side across the knuckles, as tools/glb/set_prop.py places it; otherwise
hold_long, the load's long side at rest, default X, with its top straight up at rest).
A clip of the character's own ({"self": "idle", "style": {...}}) takes hold, hold_frame, arm_out and still (0..1, as
still_R or still_L: that arm keeps the pose it has at the clip's first frame by this much, as an arm that carries
something heavy does when the rest of the body flinches), and relax (0..1, as relax_L or relax_R: the upper arm hangs
under the shoulder, the elbow keeps a soft bend toward the front, the wrist carries on from the forearm, for clips made
on another skeleton whose arms hang swept back with the wrists bent back).
Any clip also takes grip (0..1, as grip_R or grip_L: that hand's fingers close round a handle, this share of the closed
hand in the recipe's jog take, or in "grip_src" when the recipe names one).
Posture keys, for walks and runs (takes from mixamo.com walk with the knees bent 20 to 30 deg the whole way and the back
tipped behind standing, a crouch): upright (0..1: that share of each standing knee's bend above knee_floor is taken out
from mid-stance to heel-off by raising the hips over the standing foot; a walker's knee is near straight there) and
knee_floor (deg, default 5; a run bends more, about 20), trunk (deg: the clip's mean lean, neck over hips, this far
forward of the person's own standing lean; the head and upper arms keep their turn in the world, so the gaze and the
hanging arms stay as captured).
"""
import bpy, sys, os, json, math
from mathutils import Vector, Matrix, Quaternion

sys.path.insert(0, os.path.dirname(__file__))
from gait_dump import dump, use_action  # noqa: E402

FPS = 30
UP = Vector((0, 0, 1))
PEL = "Bip01 Pelvis"
# a planted leg reaches at most this share of its length (thigh plus shin), so its knee keeps about 8 deg of bend, as a
# walker's does at its straightest. It was 0.99, which held every standing knee at 16 deg or more: a crouch
REACH = float(os.environ.get("GAIT_REACH", "0.9975"))
# share of the leg's length over which the leg IK eases out to straight instead of snapping (it starts where REACH ends)
SOFT = float(os.environ.get("GAIT_SOFT", "0.0025"))


def log(*a):
    print("GAIT", *a, flush=True)


def qpow(q, s):
    """the turn q scaled by s (0: none, 1: q, 2: twice as far)"""
    if q.w < 0: q = -q
    ang = 2 * math.acos(max(-1.0, min(1.0, q.w)))
    if ang < 1e-9: return Quaternion()
    return Quaternion(Vector((q.x, q.y, q.z)).normalized(), ang * s)


def qangle(q):
    return math.degrees(2 * math.acos(min(1.0, abs(q.w))))


def qmean(qs):
    """average of nearby turns (plain sums: mathutils leaves the 4th axis out when it normalises a 4D vector)"""
    r = qs[0]; a = [0.0, 0.0, 0.0, 0.0]
    for q in qs:
        c = (q.w, q.x, q.y, q.z)
        sg = 1.0 if c[0] * r.w + c[1] * r.x + c[2] * r.y + c[3] * r.z >= 0 else -1.0
        for i in range(4): a[i] += sg * c[i]
    n = math.sqrt(sum(x * x for x in a))
    return Quaternion([x / n for x in a])


def leg(side):
    return f"Bip01 {side} Thigh", f"Bip01 {side} Calf", f"Bip01 {side} Foot", f"Bip01 {side} Toe0"


def frame(a, b):
    """the turn that takes X to a and Y to b (made square to a)"""
    a = a.normalized(); c = a.cross(b).normalized(); return Matrix((a, c.cross(a), c)).transposed()


def forward(sk):
    """the way the character faces at rest, level"""
    f = sk.rpos["Bip01 L Toe0"] + sk.rpos["Bip01 R Toe0"] - sk.rpos["Bip01 L Foot"] - sk.rpos["Bip01 R Foot"]
    f.z = 0
    return f.normalized()


def hold_axes(sk, side, st):
    """a carried load's long side and its top, at rest in the world"""
    if st.get("hold_frame") == "hand":    # it hangs along the fingers, its long side across the knuckles
        hn = f"Bip01 {side} Hand"
        a = (sk.rpos[f"Bip01 {side} Finger2"] - sk.rpos[hn]).normalized()
        k = sk.rpos[f"Bip01 {side} Finger1"] - sk.rpos[f"Bip01 {side} Finger4"]
        return (k - a * k.dot(a)).normalized(), -a
    return Vector(st.get("hold_long", (1.0, 0.0, 0.0))).normalized(), UP.copy()


def level_hold(sk, hm, side, st, fwd):
    """the hand's turn hm, turned so its load's long side runs along the walking line and its top points straight up"""
    L0, U0 = hold_axes(sk, side, st)
    Qm = hm @ sk.rrot[f"Bip01 {side} Hand"].inverted()
    Lw = Qm @ L0; Uw = Qm @ U0
    Lh = fwd.copy() if Lw.dot(fwd) >= 0 else -fwd     # carried at the side, the long side runs fore and aft
    return ((frame(Lh, UP) @ frame(Lw, Uw).inverted()).to_quaternion() @ hm).normalized()


def below(sk, top):
    """the bone and every bone under it"""
    out = []
    for n in sk.order:
        b = n
        while b and b != top: b = sk.parent[b]
        if b == top: out.append(n)
    return out


def fingers(sk, side):
    return [n for n in sk.order if n.startswith(f"Bip01 {side} Finger")]


def closed_hand(sk, path):
    """each finger's mean turn against its parent in a take (the walks copy a take's turns as they are, so a jog's
    closed hand comes over this way), to curl a hand round a handle"""
    frames, _, _, _ = sample_source(path, sk)
    out = {}
    for side in ("L", "R"):
        out[side] = {}
        for n in fingers(sk, side):
            p = sk.parent[n]
            if n not in frames[0][0] or p not in frames[0][0]: continue
            out[side][n] = qmean([fr[0][p].inverted() @ fr[0][n] for fr in frames]).normalized()
        rest = {n: sk.rrot[sk.parent[n]].inverted() @ sk.rrot[n] for n in out[side]}
        log("closed hand", side, "from", os.path.basename(path), "(deg from this rig's rest): " + ", ".join(
            "%s %.0f" % (n.split()[-1], qangle(rest[n].inverted() @ q)) for n, q in out[side].items()))
    return out


def grip_rel(sk, side, k, closed):
    """the fingers' turns against their parents for a hand closed by share k round a handle"""
    rest = {n: sk.rrot[sk.parent[n]].inverted() @ sk.rrot[n] for n in fingers(sk, side)}
    return {n: rest[n].slerp(closed[side][n], k).normalized() for n in rest if n in closed[side]}


class Skel:
    """the character's skeleton at rest, in world space"""
    def __init__(self, arm):
        self.arm = arm
        self.W = arm.matrix_world.copy()
        self.names = [b.name for b in arm.data.bones]
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones}
        self.rest = {b.name: self.W @ b.matrix_local for b in arm.data.bones}
        self.rrot = {n: m.to_3x3().normalized().to_quaternion() for n, m in self.rest.items()}
        self.rpos = {n: m.translation.copy() for n, m in self.rest.items()}
        self.off = {n: (self.rrot[p].inverted() @ (self.rpos[n] - self.rpos[p])) if (p := self.parent[n]) else Vector()
                    for n in self.names}
        order, seen = [], set()
        def visit(n):
            if n in seen: return
            if self.parent[n]: visit(self.parent[n])
            seen.add(n); order.append(n)
        for n in self.names: visit(n)
        self.order = order

    def fk(self, rot, root_pos):
        pos = {}
        for n in self.order:
            p = self.parent[n]
            pos[n] = root_pos.copy() if p is None else pos[p] + rot[p] @ self.off[n]
        return pos


def sample_source(path, sk=None, cycles=1, use=0):
    """one cycle of an FBX take: per frame, world rotation and position of every bone; plus the frame one cycle on.
    A take that holds several cycles (cycles) gives the one asked for (use, from 0), sampled at its own pace in whole
    frames. A take from mixamo.com (its X Bot skeleton) comes back carried onto this rig's Biped bones (from_mixamo)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
    new = [o for o in bpy.data.objects if o not in before]
    S = next(o for o in new if o.type == "ARMATURE")
    act = S.animation_data.action
    f0, f1 = map(int, act.frame_range)
    L = (f1 - f0) / cycles; start = f0 + use * L; n = max(2, int(round(L)))
    sc = bpy.context.scene
    frames = []
    for i in range(n + 1):
        t = start + i * L / n; f = int(math.floor(t + 1e-6))
        sc.frame_set(f, subframe=max(0.0, t - f))
        O = S.matrix_world.copy()
        rot, pos = {}, {}
        for pb in S.pose.bones:
            M = O @ pb.matrix
            rot[pb.name] = M.to_3x3().normalized().to_quaternion(); pos[pb.name] = M.translation.copy()
        frames.append((rot, pos))
    rest_pos = {b.name: (S.matrix_world @ b.matrix_local).translation.copy() for b in S.data.bones}
    rest_rot = {b.name: (S.matrix_world @ b.matrix_local).to_3x3().normalized().to_quaternion() for b in S.data.bones}
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.actions.remove(act)
    if any(n.startswith(MIX) for n in rest_pos):
        assert sk is not None, "a Mixamo take needs the character's skeleton to be carried onto"
        return from_mixamo(sk, frames[:-1], frames[-1], rest_pos, rest_rot, os.path.basename(path))
    return frames[:-1], frames[-1], rest_pos, rest_rot


MIX = "mixamorig:"
# the trunk's bones take the take's turns from its own rest, laid on this rig's own rest, instead of pointing as the
# X Bot's do: the X Bot stands with its upper back 7 deg behind upright (this rig's people about 1), and copying its
# spine's directions tipped everyone back by as much
TRUNK_OWN = ("Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2", "Bip01 Neck")


def mixamo_joints():
    """Biped joint: the Mixamo joint in its place (a take from mixamo.com on its X Bot skeleton, "Without Skin"). The
    finger tips (Finger02, Finger12, ...) are here only to give the joint before them its direction: they keep this rig's
    own curl"""
    m = {"Bip01 Pelvis": "Hips", "Bip01 Spine": "Spine", "Bip01 Spine1": "Spine1", "Bip01 Spine2": "Spine2",
         "Bip01 Neck": "Neck", "Bip01 Head": "Head"}
    for s, side in (("L", "Left"), ("R", "Right")):
        m.update({f"Bip01 {s} Clavicle": side + "Shoulder", f"Bip01 {s} UpperArm": side + "Arm",
                  f"Bip01 {s} Forearm": side + "ForeArm", f"Bip01 {s} Hand": side + "Hand",
                  f"Bip01 {s} Thigh": side + "UpLeg", f"Bip01 {s} Calf": side + "Leg",
                  f"Bip01 {s} Foot": side + "Foot", f"Bip01 {s} Toe0": side + "ToeBase"})
        for i, f in enumerate(("Thumb", "Index", "Middle", "Ring", "Pinky")):
            for j, sfx in enumerate(("", "1", "2")):
                m[f"Bip01 {s} Finger{i}{sfx}"] = f"{side}Hand{f}{j + 1}"
    return {b: MIX + x for b, x in m.items()}


def is_tip(n):
    """a finger's last joint (Finger02, Finger12, ...)"""
    return "Finger" in n and len(n.split("Finger")[1]) == 2 and n.endswith("2")


def anat_frames(P, hinge):
    """each joint's frame at rest, from where the joints are (P(Biped name)) and the hinge of each elbow and knee: the
    bone's direction, and a second axis that fixes its turn about that direction: the hinge for arm and leg bones, the
    line of the knuckles for the hand and fingers, the palm's normal for the thumb, the hips' left-right line for the
    trunk, straight up for the collarbone. Two skeletons' bones that share these frames point and turn alike."""
    lat = P("Bip01 L Thigh") - P("Bip01 R Thigh"); lat.z = 0; lat.normalize()
    out = {"Bip01 Pelvis": (UP, lat), "Bip01 Head": (UP, lat)}
    trunk = ["Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2", "Bip01 Neck", "Bip01 Head"]
    for a, b in zip(trunk, trunk[1:]): out[a] = (P(b) - P(a), lat)
    for s in "LR":
        c, u, f, h = (f"Bip01 {s} {x}" for x in ("Clavicle", "UpperArm", "Forearm", "Hand"))
        out[c] = (P(u) - P(c), UP)
        out[u] = (P(f) - P(u), hinge[s, "elbow"]); out[f] = (P(h) - P(f), hinge[s, "elbow"])
        hd = P(f"Bip01 {s} Finger2") - P(h); kn = P(f"Bip01 {s} Finger1") - P(f"Bip01 {s} Finger4")
        out[h] = (hd, kn)
        for i in range(5):
            a, b, t = (f"Bip01 {s} Finger{i}{x}" for x in ("", "1", "2"))
            ref = hd.cross(kn) if i == 0 else kn
            out[a] = (P(b) - P(a), ref); out[b] = (P(t) - P(b), ref)
        th, ca, fo, to = leg(s)
        out[th] = (P(ca) - P(th), hinge[s, "knee"]); out[ca] = (P(fo) - P(ca), hinge[s, "knee"])
        fd = P(to) - P(fo); out[fo] = (fd, fd.cross(UP))
        fh = Vector((fd.x, fd.y, 0.0)); out[to] = (fh, fh.cross(UP))
    return out


def hinge_rule(P, F, s, joint):
    """where an elbow or knee hinge points if nothing better is known: an elbow bends the forearm toward the front, a
    knee bends the shin toward the back (F: the way the body faces, level)"""
    if joint == "elbow":
        u = P(f"Bip01 {s} Forearm") - P(f"Bip01 {s} UpperArm"); return u.cross(F).normalized()
    u = P(f"Bip01 {s} Calf") - P(f"Bip01 {s} Thigh"); return u.cross(-F).normalized()


def from_mixamo(sk, frames, last, rest_pos, rest_rot, name):
    """A Mixamo take carried onto this rig's Biped bones, still in the take's own world. Mixamo's X Bot stands in a
    T-pose with straight arms and its bones' axes lie otherwise than Biped's, so turns cannot be copied as they are:
    each bone gets a frame on each skeleton (anat_frames), and turns so its frame points and turns as the Mixamo bone's
    frame does, frame by frame. Elbow and knee hinges: this rig's from its forearm and calf (Biped bends them about
    their Z axis), the take's from how its elbows and knees bend. The trunk's bones (TRUNK_OWN) are the exception: each
    turns from this rig's own rest as the take's bone turns from the X Bot's rest, so the person keeps their own back's
    curve. The hips travel as the take's hips do."""
    J = mixamo_joints()
    PS = lambda n: rest_pos[J[n]]
    FS = PS("Bip01 L Toe0") + PS("Bip01 R Toe0") - PS("Bip01 L Foot") - PS("Bip01 R Foot"); FS.z = 0; FS.normalize()
    Y0 = forward(sk).rotation_difference(FS)      # this rig turned to face as the take's skeleton faces at rest
    PT = lambda n: Y0 @ sk.rpos[n]
    hS, hT = {}, {}
    for s, side in (("L", "Left"), ("R", "Right")):
        for joint, (a, b, c), own in (("elbow", ("Arm", "ForeArm", "Hand"), f"Bip01 {s} Forearm"),
                                      ("knee", ("UpLeg", "Leg", "Foot"), f"Bip01 {s} Calf")):
            a, b, c = (MIX + side + x for x in (a, b, c))
            rS, rT = hinge_rule(PS, FS, s, joint), hinge_rule(PT, FS, s, joint)
            hs = []                       # the take's: each frame's bend, carried back to the rest pose with the upper bone
            for rot, pos in frames:
                u, f = pos[b] - pos[a], pos[c] - pos[b]
                if u.angle(f) < math.radians(12): continue
                hs.append((rot[a] @ rest_rot[a].inverted()).inverted() @ u.cross(f).normalized())
            if hs:
                m = sum(hs, Vector()).normalized()
                spread = max(math.degrees(h.angle(m)) for h in hs)
            if hs and m.angle(rS) < math.radians(35):
                hS[s, joint] = m; how = "bends about an axis %.0f deg from the rule (spread %.0f deg, %d frames)" % (
                    math.degrees(m.angle(rS)), spread, len(hs))
            else:
                hS[s, joint] = rS; how = "takes the rule (%s)" % ("%d bent frames, %.0f deg off" % (
                    len(hs), math.degrees(m.angle(rS))) if hs else "never bends past 12 deg")
            z = Y0 @ sk.rest[own].to_3x3().normalized().col[2]
            z = z if z.dot(rT) >= 0 else -z
            if z.angle(rT) < math.radians(35):
                hT[s, joint] = z; mine = "its Z axis, %.0f deg from the rule" % math.degrees(z.angle(rT))
            else:
                hT[s, joint] = rT; mine = "the rule (its Z axis is %.0f deg off)" % math.degrees(z.angle(rT))
            log(name, "mixamo", s, joint, "take's", how, "| this rig's:", mine)
    fS, fT = anat_frames(PS, hS), anat_frames(PT, hT)
    drive = [n for n in J if n in sk.rrot and not is_tip(n)]
    A, TR = {}, {}
    for n in drive:
        A[n] = (frame(*fT[n]) @ frame(*fS[n]).inverted()).to_quaternion()    # the take's frame onto this rig's
        TR[n] = (Y0 @ sk.rrot[n]).normalized()
    lay = {n: (Quaternion() if n in TRUNK_OWN else A[n].inverted()) for n in drive}
    def conv(fr):
        rot, pos = fr
        r = {n: (rot[J[n]] @ rest_rot[J[n]].inverted() @ lay[n] @ TR[n]).normalized() for n in drive}
        return r, {n: pos[J[n]].copy() for n in J}
    out = [conv(fr) for fr in frames]
    big = sorted(((qangle(A[n]), n) for n in drive), reverse=True)[:4]
    log(name, "mixamo", "%d bones carried over (%d finger tips keep their curl); largest rest differences: %s"
        % (len(drive), sum(1 for n in J if is_tip(n)), ", ".join("%s %.0f deg" % (n.replace("Bip01 ", ""), a) for a, n in big)))
    log(name, "mixamo", "the trunk keeps this rig's own curve: the X Bot's spine bones point %s from this rig's at rest"
        % ", ".join("%s %.1f deg" % (n.replace("Bip01 ", ""), math.degrees(fS[n][0].angle(fT[n][0]))) for n in TRUNK_OWN if n in fS))
    return out, conv(last), {n: PS(n) for n in J}, {n: (lay[n] @ TR[n]).normalized() for n in drive}


def leg_len(rest_pos, side):
    th, ca, fo, _ = leg(side)
    return (rest_pos[ca] - rest_pos[th]).length + (rest_pos[fo] - rest_pos[ca]).length


def rest_mesh_points(arm, bones):
    """vertices of the character's skinned meshes as they stand at rest (world space) that the named bones carry,
    with each one's weight on those bones"""
    out = []
    for o in bpy.data.objects:
        if o.type != "MESH" or not any(m.type == "ARMATURE" for m in o.modifiers): continue
        gi = {g.index: g.name for g in o.vertex_groups if g.name in bones}
        if not gi: continue
        M = o.matrix_world
        for v in o.data.vertices:
            w = {}
            for g in v.groups:
                n = gi.get(g.group)
                if n: w[n] = w.get(n, 0.0) + g.weight
            if sum(w.values()) >= 0.5: out.append((M @ v.co, w))
    return out


def at(pos, rot, pt):
    """where a skinned point is: the blend, by its weights, of where each of its bones carries it"""
    v = Vector()
    for b, o, w in pt: v += (pos[b] + rot[b] @ o) * w
    return v


def soles(sk, pts):
    """the underside of each shoe, from the vertices its foot and toe bones carry: the lowest one in every 1 cm square,
    split by where it lies along the foot into the back (heel and arch), the ball (4 cm behind the toe joint to 2 cm past
    it) and the toes. Each point keeps its skin weights on the two bones, so it moves as the skinned shoe does."""
    out = {}
    for side in ("L", "R"):
        th, ca, fo, to = leg(side)
        a, t = sk.rpos[fo], sk.rpos[to]
        fw = t - a; fw.z = 0; fw.normalize(); lat = fw.cross(UP)
        reach = (t - a).dot(fw)
        cells = {}
        for p, w in pts:
            wf, wt = w.get(fo, 0.0), w.get(to, 0.0)
            if wf + wt < 0.5: continue
            d = p - a
            k = (math.floor(d.dot(fw) * 100), math.floor(d.dot(lat) * 100))
            if k not in cells or p.z < cells[k][0].z: cells[k] = (p, wf / (wf + wt), wt / (wf + wt))
        s0 = min((p - a).dot(fw) for p, _, _ in cells.values())    # the back of the shoe
        s1 = max((p - a).dot(fw) for p, _, _ in cells.values())    # its tip

        def split(b0, b1):
            part = {"back": [], "ball": [], "toes": []}
            for p, wf, wt in cells.values():
                sv = (p - a).dot(fw)
                pt = tuple((b, sk.rrot[b].inverted() @ (p - sk.rpos[b]), w) for b, w in ((fo, wf), (to, wt)) if w > 0.005)
                part["back" if sv < b0 else "ball" if sv < b1 else "toes"].append(pt)
            return part
        # the ball runs from 4 cm behind the toe joint to 2 cm past it, the toes on from there
        part = split(reach - 0.04, reach + 0.02)
        if min(len(v) for v in part.values()) < 3 and s1 - reach <= 0.045:
            # a shoe whose toe joint sits within 4.5 cm of its tip (a pointed boot): its toes are the front 2.5 cm and
            # its ball the 4 cm behind them
            log("shoe", side, "its toe joint is %.1f cm from the tip: toes and ball measured back from the tip" % ((s1 - reach) * 100))
            part = split(s1 - 0.065, s1 - 0.025)
        if min(len(v) for v in part.values()) < 3:
            log("shoe", side, "too few points: back %d, ball %d, toes %d (from %.1f to %.1f cm, toe joint at %.1f cm)"
                % (len(part["back"]), len(part["ball"]), len(part["toes"]), s0 * 100, s1 * 100, reach * 100))
            return None
        out[side] = part
        low = lambda pt: min(at(sk.rpos, sk.rrot, q).z for q in part[pt]) * 100
        log("shoe", side, "%d points from %.1f to %.1f cm along the foot: back %.1f, ball %.1f, toes %.1f cm above the floor at rest"
            % (sum(len(v) for v in part.values()), s0 * 100, max((p - a).dot(fw) for p, _, _ in cells.values()) * 100,
               low("back"), low("ball"), low("toes")))
    return out


def level_feet(sk, so, RR, M, fk_all, travel, name, loop=True, fixed=None):
    """Tip each foot so its shoe stands level where the capture's foot is flat (its heel down and the foot not turning):
    the lowest points of heel and ball at one height. Then the toes, so
    they rest on the floor there too. Both are fixed turns on the bone, the same in every frame. Returns the points to
    plant, taken from the levelled shoe: the back of the heel (first down at a heel strike), its inner and outer edges,
    the ball and its edges, the toe tip; and the two turns per foot, so another clip can take them as they are (fixed)."""
    contacts, turns = {}, {}
    s15, s10 = math.sin(math.radians(15)), math.sin(math.radians(10))
    def solve(f, lo=-50.0, hi=50.0):
        """the angle in degrees where f, falling as the angle grows, crosses zero (the nearer end if it never does)"""
        if f(lo) <= 0: return lo
        if f(hi) >= 0: return hi
        for _ in range(40):
            mid = 0.5 * (lo + hi)
            if f(mid) > 0: lo = mid
            else: hi = mid
        return 0.5 * (lo + hi)
    for side in ("L", "R"):
        th, ca, fo, to = leg(side)
        sh = so[side]
        def rel(pt, Qf, Qt):
            """a shoe point from the ankle, for the foot and toe turned to Qf and Qt"""
            v = Vector()
            for b, o, w in pt: v += (Qf @ o if b == fo else Qf @ sk.off[to] + Qt @ o) * w
            return v
        zmin = lambda grp, Qf, Qt: min(rel(pt, Qf, Qt).z for pt in grp)
        line = lambda m: (lambda d: Vector((d.x, d.y, 0.0)).normalized())(RR[m][fo] @ sk.off[to])
        def heel(Qf, Qt, fd):
            """the heel's point on the floor: the lowest at the back, the rearmost when nearly as low (a flat shoe's heel,
            not its arch; a stiletto's tip)"""
            return min(sh["back"], key=lambda pt: (lambda v: v.z + v.dot(fd) * s15)(rel(pt, Qf, Qt)))
        zheel = lambda Qf, Qt, fd: rel(heel(Qf, Qt, fd), Qf, Qt).z
        pos = fk_all()
        zb = [pos[m][fo].z + zmin(sh["back"], RR[m][fo], RR[m][to]) for m in range(M)]    # smooth, for finding flat frames
        zf = [pos[m][fo].z + zmin(sh["ball"], RR[m][fo], RR[m][to]) for m in range(M)]
        nx = lambda m: (m + 1) % M if loop else min(m + 1, M - 1)
        pv = lambda m: (m - 1) % M if loop else max(m - 1, 0)
        spd = [(pos[nx(m)][fo] + (travel if loop and m == M - 1 else Vector()) - pos[m][fo]).length for m in range(M)]
        still = lambda m: spd[pv(m)] + spd[m] + spd[nx(m)]
        def ang(a, b):
            t = a.rotation_difference(b).angle
            return min(t, 2 * math.pi - t)
        turn = [0.5 * (ang(RR[pv(m)][fo], RR[m][fo]) + ang(RR[m][fo], RR[nx(m)][fo])) for m in range(M)]
        # the flat part of the step: the heel down and the foot not turning. Not the lowest frames alone: a shortened
        # stride swings the legs less but keeps the hips' height, so its heel-off rolls the ball below where the foot
        # stands. Nor the still ankle alone: a jog's foot lands rolling, and is flat for a frame or two mid-stance
        low = [m for m in range(M) if zb[m] < min(zb) + 0.02]
        tmin = min(turn[m] for m in low)
        flat = [m for m in low if turn[m] <= max(math.radians(1.0), 2.0 * tmin)]
        tilt = lambda Q, deg, m: Quaternion(line(m).cross(UP), -math.radians(deg)) @ Q     # toe down by deg
        # the tilt that levels heel and ball, frame by frame through the flat part of the step (at most 30 of them):
        # its middle value, taken at the stillest frame that needs about that much, so one odd frame cannot set it
        some = flat[::max(1, len(flat) // 30)]
        if fixed:    # the turns the person's standing clip found: a clip that never stands quite flat takes them as they are
            C, Ct = fixed[side]; sol = {}
            m0 = min(some, key=still)
        else:
            sol = {m: solve(lambda d, m=m: zmin(sh["ball"], tilt(RR[m][fo], d, m), RR[m][to])
                            - zheel(tilt(RR[m][fo], d, m), RR[m][to], line(m))) for m in some}
            mid = sorted(sol.values())[len(sol) // 2]
            m0 = min(some, key=lambda m: abs(sol[m] - mid) + 20 * still(m))    # 1 cm of ankle travel weighs 0.2 deg
        if os.environ.get("GAIT_LEVEL_DEBUG"):
            for m in range(M):
                d = RR[m][fo] @ sk.off[to]
                log(name, "LV", side, m, "flat" if m in flat else "    ", "back %5.1f ball %5.1f mm" % (zb[m] * 1000, zf[m] * 1000),
                    "ankle %4.1f mm/f turn %4.1f deg/f" % (spd[m] * 1000, math.degrees(turn[m])), "pitch %+5.1f" % math.degrees(math.atan2(d.z, Vector((d.x, d.y, 0)).length)),
                    ("sol %+5.1f" % sol[m]) if m in sol else "", "<- m0" if m == m0 else "")
        if not fixed:
            al = sol[m0]
            Q0 = RR[m0][fo]; C = Q0.inverted() @ tilt(Q0, al, m0)
        for m in range(M): RR[m][fo] = (RR[m][fo] @ C).normalized()
        if not fixed:
            tsol = sorted(solve(lambda d, m=m: zmin(sh["toes"], RR[m][fo], tilt(RR[m][to], d, m))
                                - zmin(sh["ball"], RR[m][fo], tilt(RR[m][to], d, m))) for m in some)
            be = tsol[len(tsol) // 2]
            T0 = RR[m0][to]; Ct = T0.inverted() @ tilt(T0, be, m0)
        for m in range(M): RR[m][to] = (RR[m][to] @ Ct).normalized()
        turns[side] = (C.copy(), Ct.copy())
        Qf, Qt, fd = RR[m0][fo], RR[m0][to], line(m0); ld = fd.cross(UP)
        pick = lambda grp, f: min(grp, key=lambda pt: (lambda v: v.z + f(v))(rel(pt, Qf, Qt)))
        hp = heel(Qf, Qt, fd); hs = rel(hp, Qf, Qt).dot(fd)
        hgrp = [pt for pt in sh["back"] if abs(rel(pt, Qf, Qt).dot(fd) - hs) < 0.04]    # the heel's own edges
        c = {"heel": hp,
             "heel_in": pick(hgrp, lambda v: v.dot(ld) * s10),
             "heel_out": pick(hgrp, lambda v: -v.dot(ld) * s10),
             "ball": pick(sh["ball"], lambda v: 0.0),
             "ball_in": pick(sh["ball"], lambda v: v.dot(ld) * s10),
             "ball_out": pick(sh["ball"], lambda v: -v.dot(ld) * s10),
             "tip": pick(sh["toes"], lambda v: -v.dot(fd) * s15)}
        contacts[side] = c
        h = lambda k: rel(c[k], Qf, Qt).z * 1000
        if fixed:
            log(name, "foot", side, "turned as in the standing clip (its flattest frame %d of %d): ball %+.1f, tip %+.1f mm "
                "from the heel's height" % (m0, len(flat), h("ball") - h("heel"), h("tip") - h("heel")))
        else:
            log(name, "foot", side, "level where it stands flat (frame %d of %d flat): foot tipped %.1f deg %s, toes %.1f "
                "deg %s; ball %+.1f, tip %+.1f mm from the heel's height" % (m0, len(flat), abs(al), "toe down" if al > 0
                else "toe up", abs(be), "down" if be > 0 else "up", h("ball") - h("heel"), h("tip") - h("heel")))
    return contacts, turns


def foot_points(sk):
    """where each foot meets the floor, from the skeleton alone (heel 3 cm behind the ankle, under the toe joint, 7 cm
    on), as offsets on its bone: for a character whose shoes cannot be read from its meshes"""
    out = {}
    for side in ("L", "R"):
        th, ca, fo, to = leg(side)
        a, t = sk.rpos[fo], sk.rpos[to]
        fw = t - a; fw.z = 0; fw.normalize()
        heel = Vector((a.x, a.y, 0.0)) - fw * 0.03
        ball = Vector((t.x, t.y, 0.0))
        tip = ball + fw * 0.07
        off = lambda b, p: sk.rrot[b].inverted() @ (p - sk.rpos[b])
        out[side] = {"heel": ((fo, off(fo, heel), 1.0),), "ball": ((fo, off(fo, ball), 1.0),), "tip": ((to, off(to, tip), 1.0),)}
    return out


def runs(flags):
    """cyclic runs of True: list of (start, length)"""
    M = len(flags)
    if all(flags): return [(0, M)]
    out = []
    for m in range(M):
        if flags[m] and not flags[m - 1]:
            n = 0
            while flags[(m + n) % M] and n < M: n += 1
            out.append((m, n))
    return out


def smooth_step(e0, e1, x):
    if x <= e0: return 0.0
    if x >= e1: return 1.0
    t = (x - e0) / (e1 - e0)
    return t * t * (3 - 2 * t)


def stance_weight(flags, M, rise=(0.1, 0.4), fall=(0.72, 0.92)):
    """per frame, 0..1 for a foot that stands: 0 at heel strike, rising while the knee takes the weight (about half by
    the deepest bend, so the takes' 25 to 30 deg dip comes out near a walker's 15 to 20), 1 from mid-stance to heel-off,
    back to 0 by toe-off; 0 while the foot swings"""
    w = [0.0] * M
    for s0, n in runs(flags):
        if n >= M or n < 3: continue
        for j in range(n):
            s = j / (n - 1)
            w[(s0 + j) % M] = smooth_step(*rise, s) * (1 - smooth_step(*fall, s))
    return w


def build_clip(sk, src_path, style, name, cycles=1, use=0):
    st = dict(style or {})
    frames, last, srest, srest_rot = sample_source(src_path, sk, cycles, use)
    N = len(frames)
    names = [n for n in sk.names if n in frames[0][0]]
    # 1. close the loop seam: the last frame should be the first one stride on
    d = last[1][PEL] - frames[0][1][PEL]
    dh = Vector((d.x, d.y, 0.0))
    seam = {n: last[0][n] @ frames[0][0][n].inverted() for n in names}
    worst = max(names, key=lambda n: qangle(seam[n]))
    log(name, "source", os.path.basename(src_path), "frames", N, "seam worst %.2f deg (%s), hips %.1f mm"
        % (qangle(seam[worst]), worst, (d - dh).length * 1000))
    for f in range(N):
        u = f / N
        rot, pos = frames[f]
        for n in names: rot[n] = (qpow(seam[n], -u) @ rot[n]).normalized()
        pos[PEL] = pos[PEL] - (d - dh) * u
    # 2. along the character's forward, scaled by leg length
    fwd = sk.rpos["Bip01 L Toe0"] + sk.rpos["Bip01 R Toe0"] - sk.rpos["Bip01 L Foot"] - sk.rpos["Bip01 R Foot"]
    fwd.z = 0; fwd.normalize()
    right = fwd.cross(UP).normalized()
    yaw = fwd.to_track_quat("Y", "Z") @ dh.normalized().to_track_quat("Y", "Z").inverted()
    k = (leg_len(sk.rpos, "L") + leg_len(sk.rpos, "R")) / (leg_len(srest, "L") + leg_len(srest, "R"))
    p0 = frames[0][1][PEL].copy(); p0.z = 0
    travel = yaw @ (dh * k)
    rel_rest = {n: (sk.rrot[p].inverted() @ sk.rrot[n]) if (p := sk.parent[n]) else sk.rrot[n] for n in sk.names}
    def full_world(r):
        w = {}
        for n in sk.order:
            p = sk.parent[n]
            w[n] = r[n] if n in r else ((w[p] @ rel_rest[n]) if p else sk.rrot[n])
        return w
    def to_rel(w):
        return {n: (w[p].inverted() @ w[n]) if (p := sk.parent[n]) else w[n] for n in sk.order}
    def to_world(rel):
        w = {}
        for n in sk.order:
            p = sk.parent[n]
            w[n] = (w[p] @ rel[n]) if p else rel[n]
        return w
    W0, P = [], []
    for f in range(N):
        rot, pos = frames[f]
        W0.append(full_world({n: (yaw @ rot[n]).normalized() for n in names}))
        P.append(yaw @ ((pos[PEL] - p0) * k))
    REL = [to_rel(w) for w in W0]
    # 3. style
    def amp(n, s, about=None):
        """scale bone n's motion by s about its average pose (or about the given pose)"""
        if s == 1.0: return
        m = about or qmean([REL[f][n] for f in range(N)])
        for f in range(N): REL[f][n] = m @ qpow(m.inverted() @ REL[f][n], s)
    def straightest(n):
        """the frame's pose of bone n closest to its rest pose (a knee at its straightest)"""
        return min((REL[f][n] for f in range(N)), key=lambda q: qangle(rel_rest[n].inverted() @ q))
    def turn(n, axis, deg):
        """a steady turn of bone n about a world axis, as its parent stands on average"""
        if not deg: return
        p = sk.parent[n]
        Pm = qmean([W0[f][p] for f in range(N)]) if p else Quaternion()
        q = Pm.inverted() @ Quaternion(axis, math.radians(deg)) @ Pm
        for f in range(N): REL[f][n] = q @ REL[f][n]
    sig = st.get("stride", 1.0)    # shorter steps: legs, hips and arms swing less, the body travels less
    src = [sk.fk(W0[f], P[f]) for f in range(N)]
    def mid_step(fo):
        """the take's frame where this foot stands flat: its ankle low and at its stillest"""
        z = [src[f][fo].z for f in range(N)]
        low = [f for f in range(N) if z[f] < min(z) + 0.02]
        sp = [(src[(f + 1) % N][fo] + (yaw @ (dh * k) if f == N - 1 else Vector()) - src[f][fo]).length for f in range(N)]
        return min(low, key=lambda f: sp[f - 1] + sp[f] + sp[(f + 1) % N])
    for side in ("L", "R"):
        th, ca, fo, to = leg(side)
        amp(ca, sig, straightest(ca))    # knees bend less, from their straightest, not their average; feet are below
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        g = lambda key, dflt: st.get(key + "_" + side, st.get(key, dflt))   # arm keys may name one side: arm_swing_R
        amp(f"Bip01 {side} UpperArm", g("arm_swing", 1.0) * sig ** 1.2)
        amp(f"Bip01 {side} Forearm", g("elbow_swing", 1.0))
        turn(f"Bip01 {side} UpperArm", fwd, sgn * g("arm_out", 0.0))
        turn(f"Bip01 {side} UpperArm", right, g("arm_fwd", 0.0))      # + carries the arm forward
        turn(f"Bip01 {side} Forearm", right, g("elbow", 0.0))
        turn(f"Bip01 {side} Clavicle", fwd, sgn * g("shrug", 0.0))
    turn("Bip01 Spine1", right, -0.5 * st.get("lean", 0.0)); turn("Bip01 Spine2", right, -0.5 * st.get("lean", 0.0))
    turn("Bip01 Head", right, -st.get("head", 0.0))
    if "trunk" in st:
        # the back's mean lean (neck over hips), set this far forward of the person's standing lean (a walker leans a
        # few degrees forward of standing). The whole trunk tilts at the pelvis, about the line through the hip joints,
        # so the back keeps its curve and the legs their swing; the head and the upper arms turn back by as much, so the
        # gaze stays level and the arms hang as captured
        def lean_of(p):
            v = p["Bip01 Neck"] - (p["Bip01 L Thigh"] + p["Bip01 R Thigh"]) / 2
            return math.degrees(math.atan2(v.dot(fwd), v.dot(UP)))
        def mean_lean():
            return sum(lean_of(sk.fk(to_world(REL[f]), P[f])) for f in range(N)) / N
        def tilt(d):
            turn(PEL, right, -d)
        stand = lean_of(sk.rpos); want = stand + st["trunk"]
        t0 = mean_lean(); d1 = want - t0; tilt(d1); t1 = mean_lean(); total = d1
        if abs(t1 - t0) > 1e-3 and abs(want - t1) > 0.05:
            d2 = (want - t1) * d1 / (t1 - t0); tilt(d2); total += d2
        turn("Bip01 Head", right, total)
        for sd in ("L", "R"): turn(f"Bip01 {sd} UpperArm", right, total)
        log(name, "back leans %.1f deg forward of standing (the take had %.1f): trunk tilted %.1f deg at the hips, head "
            "and upper arms turned back as much" % (mean_lean() - stand, t0 - stand, total))
    for n in ("Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2"): amp(n, st.get("twist", 1.0))
    amp(PEL, st.get("sway", 1.0) * sig)
    W1 = [to_world(REL[f]) for f in range(N)]
    for side in ("L", "R"):    # a hand that carries something (hold_R: 0..1) keeps its average turn: the load hangs steady
        h = st.get("hold_" + side, 0.0)
        if h:
            hn = f"Bip01 {side} Hand"; p = sk.parent[hn]
            avg = qmean([W1[f][hn] for f in range(N)])
            hm = level_hold(sk, avg, side, st, fwd)
            log(name, "hand", side, "holds its load level: turned %.0f deg from its average" % qangle(hm.inverted() @ avg))
            for f in range(N): REL[f][hn] = W1[f][p].inverted() @ W1[f][hn].slerp(hm, h)
        gk = st.get("grip_" + side, st.get("grip", 0.0))
        if gk:    # the fingers close round the handle
            gr = grip_rel(sk, side, gk, st["_closed"])
            for f in range(N):
                for n, q in gr.items(): REL[f][n] = q.copy()
            log(name, "hand", side, "closes round its handle: %.0f%% of a closed hand" % (gk * 100))
    for side in ("L", "R"):    # the legs keep the capture's turns (scaled for a shorter stride); feet are fixed below
        th = f"Bip01 {side} Thigh"; p = sk.parent[th]
        mt = qmean([W0[f][th] for f in range(N)])
        for f in range(N): REL[f][th] = W1[f][p].inverted() @ (mt @ qpow(mt.inverted() @ W0[f][th], sig))
    R = [to_world(REL[f]) for f in range(N)]
    if sig != 1.0:    # each foot keeps the capture's turn in the world, scaled for the shorter stride about where it
        for side in ("L", "R"):    # stands flat: flat through the stance, less roll from heel to toe
            th, ca, fo, to = leg(side)
            wm = W0[mid_step(fo)][fo]
            for f in range(N): REL[f][fo] = R[f][ca].inverted() @ (wm @ qpow(wm.inverted() @ W0[f][fo], sig))
        R = [to_world(REL[f]) for f in range(N)]
    mean_z = sum(p.z for p in P) / N
    for f in range(N):
        line = travel * (f / N); dev = P[f] - line
        P[f] = (line * sig + fwd * (dev.dot(fwd) * st.get("surge", 1.0) * sig) + right * dev.dot(right)
                + UP * (mean_z + (dev.z - mean_z) * st.get("bob", 1.0) * sig * sig))
    travel = travel * sig
    # cadence: the same stride in more or fewer frames; pace (metres a second) sets it from the stride instead, so one
    # recipe gives the same speed on a tall person and a short one
    cad = st["pace"] * (N / FPS) / max(travel.length, 1e-6) if st.get("pace") else st.get("cadence", 1.0)
    M = max(8, int(round(N / cad)))
    dur = M / FPS
    RR, PP = [], []
    for m in range(M):
        fr = m * N / M; i0 = int(math.floor(fr)); u = fr - i0; i1 = i0 + 1
        a, b = i0 % N, i1 % N
        RR.append({n: R[a][n].slerp(R[b][n], u) for n in sk.order})
        PP.append((P[a] + travel * (i0 // N)).lerp(P[b] + travel * (i1 // N), u))
    v = travel.length / dur
    fk_all = lambda: [sk.fk(RR[m], PP[m]) for m in range(M)]
    so = getattr(sk, "soles", None)
    contacts = level_feet(sk, so, RR, M, fk_all, travel, name)[0] if so else foot_points(sk)
    def cpts(m, side, pos):
        return {kk: at(pos[m], RR[m], pt) for kk, pt in contacts[side].items()}
    pos = fk_all()
    still = max(0.3, 0.22 * v)
    def lowest(side, m):
        """the foot's lowest point this frame, its height and its speed over the ground"""
        a = cpts(m, side, pos); b = cpts((m + 1) % M, side, pos)
        kk = min(a, key=lambda x: a[x].z)
        return kk, a[kk].z, (b[kk] + (travel if m == M - 1 else Vector()) - a[kk]).length * FPS
    # floor: where each foot stands while it holds still (a toe pushing off may dip lower: the legs bend to clear it)
    lows = []
    for side in ("L", "R"):
        zs = sorted(z for _, z, vel in (lowest(side, m) for m in range(M)) if vel < still)
        if not zs: zs = sorted(lowest(side, m)[1] for m in range(M))[:max(1, M // 5)]
        lows.append(zs[len(zs) // 2])
    dz = -sum(lows) / len(lows)
    PP = [p + UP * dz for p in PP]
    pos = fk_all()
    # which frames each foot carries weight: near the floor and nearly still, or very low and slower than half the body
    stance = {}
    for side in ("L", "R"):
        fl = []
        for m in range(M):
            kk, z, vel = lowest(side, m)
            fl.append((z < 0.06 and vel < still) or (z < 0.015 and vel < 0.5 * v))
            if os.environ.get("GAIT_DEBUG"):
                allz = " ".join("%s %.0f" % (k2, v2.z * 1000) for k2, v2 in sorted(cpts(m, side, pos).items()))
                log(name, side, m, kk, "z %.1f mm" % (z * 1000), "speed %.2f" % vel, "#" if fl[-1] else ".", "|", allz)
        for m in range(M):    # no one-frame flickers
            if fl[m - 1] == fl[(m + 1) % M] != fl[m]: fl[m] = fl[m - 1]
        stance[side] = fl
    # 4. hips over the standing foot: one sway a cycle, to the left at the left foot's mid-stance
    side_m = st.get("side", 0.0) / 100.0
    if side_m:
        rl = max(runs(stance["L"]), key=lambda r: r[1], default=(0, 0))
        mid = (rl[0] + rl[1] / 2.0) % M
        PP = [PP[m] - right * (side_m * math.cos(2 * math.pi * (m - mid) / M)) for m in range(M)]
        pos = fk_all()
    # 5. stand up over the standing foot. A walker's knee bends about 15 deg as the heel takes the weight, then
    # straightens to about 5 deg by mid-stance and stays so till the heel lifts: the body vaults over a near-straight
    # leg. Takes from mixamo.com keep it bent 20 to 30 deg all the way, and the body sits low on it. upright takes that
    # share of the bend above knee_floor out of each standing knee, by raising the hips over the foot (one to two
    # centimetres on average for a walk); the knee keeps its bend as the heel lands and again as the heel lifts
    up = st.get("upright", 0.0)
    if up:
        kf = st.get("knee_floor", 5.0)
        rise = [0.0] * M; before = {}
        for side in ("L", "R"):
            th, ca, fo, to = leg(side)
            cp = [cpts(m, side, pos) for m in range(M)]
            corr, _ = plant(cp, stance[side], travel, M)
            l1 = (sk.rpos[ca] - sk.rpos[th]).length; l2 = (sk.rpos[fo] - sk.rpos[ca]).length
            w = stance_weight(stance[side], M); kn = []
            for m in range(M):
                dv = pos[m][th] - (pos[m][fo] + corr[m]); d = dv.length
                knee = math.degrees(math.acos(max(-1.0, min(1.0, (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2)))))
                if stance[side][m]: kn.append(knee)
                if w[m] <= 0 or knee <= kf: continue
                tgt = kf + (knee - kf) * (1 - up * w[m])
                dt = math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * math.cos(math.radians(tgt)))
                h2 = dv.x * dv.x + dv.y * dv.y
                if dt * dt > h2: rise[m] = max(rise[m], math.sqrt(dt * dt - h2) - dv.z)
            before[side] = sum(kn) / max(1, len(kn))
        rise = [sum(rise[(m + j) % M] * c for j, c in zip(range(-2, 3), (1, 2, 3, 2, 1))) / 9.0 for m in range(M)]
        PP = [PP[m] + UP * rise[m] for m in range(M)]
        pos = fk_all()
        log(name, "stands up over the standing foot (upright %.2f, knee floor %.0f deg): hips raised up to %.1f mm, "
            "%.1f mm on average; standing knees were %.1f (L) and %.1f (R) deg on average"
            % (up, kf, max(rise) * 1000, sum(rise) / M * 1000, before["L"], before["R"]))
    # 6. plant the feet. First lower the hips wherever a leg would have to stretch past REACH to reach its foot, so the
    # knees never lock and the feet never fall short (a smooth drop, a few millimetres where it is needed)
    drop = [0.0] * M
    for side in ("L", "R"):
        th, ca, fo, to = leg(side)
        cp = [cpts(m, side, pos) for m in range(M)]
        corr, _ = plant(cp, stance[side], travel, M)
        L = (sk.rpos[ca] - sk.rpos[th]).length + (sk.rpos[fo] - sk.rpos[ca]).length
        for m in range(M):
            g = pos[m][fo] + corr[m]; dvec = pos[m][th] - g; dist = dvec.length
            if dist > REACH * L and dvec.z > 1e-3: drop[m] = max(drop[m], (dist - REACH * L) * dist / dvec.z)
    if max(drop) > 0:
        sm = [max(drop[(m + j) % M] * (1 - abs(j) / 4.0) for j in range(-3, 4)) for m in range(M)]
        drop = [sum(sm[(m + j) % M] for j in (-1, 0, 1)) / 3.0 for m in range(M)]
        PP = [PP[m] - UP * drop[m] for m in range(M)]
        pos = fk_all()
    report = {}
    for side in ("L", "R"):
        th, ca, fo, to = leg(side)
        cp = [cpts(m, side, pos) for m in range(M)]
        corr, keys = plant(cp, stance[side], travel, M)
        # the swinging foot clears the floor: every point of the shoe's underside, not only the planted ones
        sole = [pt for grp in so[side].values() for pt in grp] if so else list(contacts[side].values())
        lift = swing_lift([[at(pos[m], RR[m], pt) for pt in sole] for m in range(M)], corr, stance[side], M)
        corr = [corr[m] + UP * lift[m] for m in range(M)]
        knee0 = [math.degrees((pos[m][ca] - pos[m][th]).angle(pos[m][fo] - pos[m][ca])) for m in range(M)]
        for m in range(M):
            ik_leg(RR[m], pos[m], side, pos[m][fo] + corr[m])
        pos = fk_all()
        if os.environ.get("GAIT_DEBUG"):
            for m in range(M):
                kn = math.degrees((pos[m][ca] - pos[m][th]).angle(pos[m][fo] - pos[m][ca]))
                c = corr[m]
                log(name, "IK", side, m, "fwd %+.0f up %+.0f side %+.0f mm" % (c.dot(fwd) * 1000, c.z * 1000, c.dot(right) * 1000),
                    "knee %.0f -> %.0f" % (knee0[m], kn), "#" if stance[side][m] else ".")
        # check: how far the weight-bearing point still moves during each stance (travelling frame)
        slide = 0.0; under = 0.0
        for s0, n in runs(stance[side]):
            if n == M: continue
            key = None
            for j in range(n):
                m = (s0 + j) % M; w = travel * (1 if s0 + j >= M else 0)
                c = {kk: vv + w for kk, vv in cpts(m, side, pos).items()}
                if keys[m] is None: continue
                if keys[m] != key: anchor, key = c[keys[m]], keys[m]
                slide = max(slide, (c[key] - anchor).length)
        for m in range(M):
            under = max(under, -min(c.z for c in cpts(m, side, pos).values()))
        drag = drag_share([[at(pos[m], RR[m], pt) for pt in sole] for m in range(M)], travel, M, fwd)
        report[side] = (sum(stance[side]) / M, max(c.length for c in corr), slide, under,
                        "".join("#" if x else "." for x in stance[side]), drag, max(lift))
    # 7. in place
    PP = [PP[m] - travel * (m / M) for m in range(M)]
    log(name, "%d frames, %.3f s, natural speed %.2f m/s, stride %.2f m, leg scale %.3f, body lowered %.1f cm, thighs hang from %s"
        % (M, dur, v, travel.length, k, -dz * 100, sk.parent["Bip01 L Thigh"]))
    log(name, "hips lowered for reach: up to %.1f mm" % (max(drop) * 1000))
    for side, (frac, cmax, slide, under, pat, drag, lmax) in report.items():
        log(name, side, "stance %.0f%% %s, correction up to %.0f mm, left-over slide %.1f mm, below floor %.1f mm, "
            "toe drag %.0f%% of the cycle (swing lifted up to %.0f mm)"
            % (frac * 100, pat, cmax * 1000, slide * 1000, under * 1000, drag * 100, lmax * 1000))
    return RR, PP, dur, v, travel.length


CLEAR = float(os.environ.get("GAIT_CLEAR", "0.012"))    # metres: how far a swinging shoe's lowest point clears the floor, eased in after toe-off and out before heel strike


def swing_lift(pts, corr, stance, M, clear=CLEAR, ease=2.0):
    """per frame, how much higher the ankle must go so a swinging shoe clears the floor: every sole point at least clear
    above it, eased in over the first frames after toe-off and out over the last ones before heel strike, and spread a
    frame or two either way inside the swing so the knee bends more smoothly. A toe that drags along the floor as the
    foot swings forward is the commonest tell of a shortened or retargeted step"""
    lift = [0.0] * M
    for s0, n in runs([not s for s in stance]):
        if n >= M: break
        raw = []
        for j in range(n):
            m = (s0 + j) % M
            need = clear * min(1.0, (j + 1) / ease, (n - j) / ease)
            raw.append(max(0.0, need - (min(p.z for p in pts[m]) + corr[m].z)))
        for j in range(n):
            lift[(s0 + j) % M] = max(raw[i] * (1 - abs(i - j) / 3.0) for i in range(max(0, j - 2), min(n, j + 3)))
    return lift


def drag_share(pts, travel, M, fwd):
    """the share of the cycle in which some sole point is within 3 mm of the floor while it moves forward faster than
    0.3 m/s (the build thread's measure of a dragging toe), for points in the travelling frame"""
    n = 0
    for m in range(M):
        a, b = pts[m], pts[(m + 1) % M]
        w = travel if m == M - 1 else Vector()
        hits = [i for i in range(len(a)) if a[i].z < 0.003 and (b[i] + w - a[i]).dot(fwd) * FPS > 0.3]
        if hits:
            n += 1
            if os.environ.get("GAIT_DRAG_DEBUG"):
                i = max(hits, key=lambda i: (b[i] + w - a[i]).dot(fwd))
                log("drag frame %d: %d points, the fastest at z %.1f mm moving forward %.2f m/s, up %.2f m/s"
                    % (m, len(hits), a[i].z * 1000, (b[i] + w - a[i]).dot(fwd) * FPS, (b[i] - a[i]).z * FPS))
    return n / M


def plant(cp, stance, travel, M):
    """per frame, how far to move the ankle so a standing foot holds still on the floor, and no foot dips below it"""
    corr = [Vector() for _ in range(M)]; keys = [None] * M
    if not any(stance) or all(stance): return corr, keys
    start = next(m for m in range(M) if stance[m] and not stance[m - 1])
    prev = Vector(); anchor = None; key = None; since = 99; held = Vector()
    for j in range(M):
        m = (start + j) % M
        w = travel if start + j >= M else Vector()
        cur = {kk: vv + w for kk, vv in cp[m].items()}
        if stance[m]:
            low = min(cur, key=lambda x: cur[x].z)
            if key is None or (low != key and cur[low].z < cur[key].z - 0.004):
                anchor = cur[low] + prev; anchor.z = 0.0; key = low   # hold it where it is now: no jump
            c = anchor - cur[key]
            held = c; since = 0; keys[m] = key
        else:
            key = None; since += 1
            fade = max(0.0, 1 - since / 6.0); fade = fade * fade * (3 - 2 * fade)
            c = held * fade
            lowz = min(vv.z for vv in cur.values()) + c.z
            if lowz < 0: c = c + UP * (-lowz)
        corr[m] = c; prev = c
    return corr, keys


def ik_leg(rot, pos, side, goal, soft=SOFT):
    """two-bone IK: thigh and calf turn so the ankle reaches goal; the knee keeps its plane and eases out near full
    stretch instead of snapping straight; the foot and toe keep their world turn"""
    th, ca, fo, to = leg(side)
    H, K, A = pos[th], pos[ca], pos[fo]
    l1, l2 = (K - H).length, (A - K).length
    L = l1 + l2; s = soft * L
    dvec = goal - H; dist = dvec.length
    if dist > L - s: dist = (L - s) + s * (1 - math.exp(-(dist - (L - s)) / s))
    dist = max(dist, abs(l1 - l2) + 1e-4)
    dn = dvec.normalized()
    A2 = H + dn * dist
    pole = (K - H) - dn * (K - H).dot(dn)
    if pole.length < 1e-6: return
    pole.normalize()
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(l1 * l1 - a * a, 0.0))
    K2 = H + dn * a + pole * h
    q1 = (K - H).rotation_difference(K2 - H)
    foot_w, toe_w = rot[fo].copy(), rot[to].copy()
    rot[th] = (q1 @ rot[th]).normalized()
    q2 = (q1 @ (A - K)).rotation_difference(A2 - K2)
    rot[ca] = (q2 @ q1 @ rot[ca]).normalized()
    rot[fo] = foot_w; rot[to] = toe_w


def sample_self(arm, action):
    """a clip the character already has, frame by frame from its first key: each bone's world turn and place"""
    use_action(arm, action)
    f0, f1 = (int(round(x)) for x in action.frame_range)
    sc = bpy.context.scene; O = arm.matrix_world.copy()
    frames = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        rot, pos = {}, {}
        for pb in arm.pose.bones:
            Mw = O @ pb.matrix
            rot[pb.name] = Mw.to_3x3().normalized().to_quaternion(); pos[pb.name] = Mw.translation.copy()
        frames.append((rot, pos))
    return frames


def plant_clip(sk, arm, action, name, loop, fixed=None, style=None):
    """Keep a clip the character already has (standing, reaching) and stand it on its shoes as the walks do: the feet
    levelled the same way, the body raised or lowered so the soles meet the floor, each standing foot put on the floor
    by its leg, a raised foot kept above it, and the hips lowered a little where a leg could not reach"""
    frames = sample_self(arm, action)
    root = sk.order[0]
    same = lambda a, b: (max(qangle(a[0][n].inverted() @ b[0][n]) for n in sk.names) < 0.02
                         and (a[1][root] - b[1][root]).length < 1e-4)
    if len(frames) > 2 and same(frames[0], frames[1]): frames = frames[1:]          # a first frame held twice
    if loop and len(frames) > 2 and same(frames[-1], frames[0]): frames = frames[:-1]   # the writer closes the loop
    M = len(frames)
    RR = [{n: fr[0][n].copy() for n in sk.order} for fr in frames]
    PP = [fr[1][root].copy() for fr in frames]
    st = dict(style or {}); fwd = forward(sk)
    def turn_under(top, m, d):
        """turn bone top, and everything under it with it, by d in the world on frame m"""
        for n in below(sk, top): RR[m][n] = (d @ RR[m][n]).normalized()
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        g = lambda key, dflt: st.get(key + "_" + side, st.get(key, dflt))
        k = g("still", 0.0)
        if k:       # the arm keeps its first frame's pose against its shoulder (parents first, so each parent is done)
            chain = below(sk, f"Bip01 {side} Clavicle")
            base = {n: RR[0][sk.parent[n]].inverted() @ RR[0][n] for n in chain}
            for m in range(M):
                rel = {n: RR[m][sk.parent[n]].inverted() @ RR[m][n] for n in chain}
                for n in chain: RR[m][n] = (RR[m][sk.parent[n]] @ rel[n].slerp(base[n], k)).normalized()
            log(name, "arm", side, "keeps %.0f%% of its first frame's pose" % (k * 100))
        k = g("relax", 0.0)
        if k:       # a relaxed arm (clips made on another skeleton hang the arms swept back, the wrists bent back):
            # the upper arm hangs under the shoulder, the elbow keeps a soft bend toward the front about its own hinge,
            # and the hand carries on from the forearm with a touch of flex toward the palm
            ua, fa, hn, mid = (f"Bip01 {side} {x}" for x in ("UpperArm", "Forearm", "Hand", "Finger2"))
            z_rest = sk.rest[fa].to_3x3().normalized().col[2]
            worst = 0.0
            for m in range(M):
                pos = sk.fk(RR[m], PP[m])
                f = (RR[m]["Bip01 Spine2"] @ sk.rrot["Bip01 Spine2"].inverted()) @ fwd; f.z = 0; f.normalize()
                d1 = (pos[fa] - pos[ua]).normalized()
                want = (d1 + f * (0.03 - d1.dot(f)) * k).normalized()
                worst = max(worst, math.degrees(d1.angle(want)))
                turn_under(ua, m, d1.rotation_difference(want))
                pos = sk.fk(RR[m], PP[m])
                d1 = (pos[fa] - pos[ua]).normalized(); d2 = (pos[hn] - pos[fa]).normalized()
                tgt = d2.lerp((d1 + f * 0.2).normalized(), 0.85 * k).normalized()
                h = ((RR[m][fa] @ sk.rrot[fa].inverted()) @ z_rest).normalized()
                a_, b_ = (d2 - h * d2.dot(h)).normalized(), (tgt - h * tgt.dot(h)).normalized()
                turn_under(fa, m, Quaternion(h, math.atan2(a_.cross(b_).dot(h), a_.dot(b_))))
                if mid in pos:
                    pos = sk.fk(RR[m], PP[m])
                    d2 = (pos[hn] - pos[fa]).normalized(); d3 = (pos[mid] - pos[hn]).normalized()
                    tgt = d3.lerp((d2 + f * 0.08).normalized(), k).normalized()
                    turn_under(hn, m, d3.rotation_difference(tgt))
            log(name, "arm", side, "relaxed (%.0f%%): hangs under the shoulder (turned up to %.0f deg), soft elbow, straight wrist"
                % (k * 100, worst))
        deg = g("arm_out", 0.0)
        if deg:     # the arm away from the hips, as in the walks (a steady turn as the shoulder stands on average)
            ua = f"Bip01 {side} UpperArm"; p = sk.parent[ua]
            Pm = qmean([RR[m][p] for m in range(M)])
            q = Pm.inverted() @ Quaternion(fwd, math.radians(sgn * deg)) @ Pm
            for m in range(M):
                new = RR[m][p] @ q @ RR[m][p].inverted() @ RR[m][ua]
                turn_under(ua, m, new @ RR[m][ua].inverted())
        h = g("hold", 0.0)
        if h:       # a hand that carries something keeps its load level, as in the walks
            hn = f"Bip01 {side} Hand"
            avg = qmean([RR[m][hn] for m in range(M)])
            hm = level_hold(sk, avg, side, st, fwd)
            log(name, "hand", side, "holds its load level: turned %.0f deg from its average" % qangle(hm.inverted() @ avg))
            for m in range(M): turn_under(hn, m, RR[m][hn].slerp(hm, h) @ RR[m][hn].inverted())
        k = g("grip", 0.0)
        if k:       # the fingers close round the handle (each finger after its parent)
            gr = grip_rel(sk, side, k, st["_closed"])
            for m in range(M):
                for n in fingers(sk, side):
                    if n in gr: RR[m][n] = (RR[m][sk.parent[n]] @ gr[n]).normalized()
            log(name, "hand", side, "closes round its handle: %.0f%% of a closed hand" % (k * 100))
    fk_all = lambda: [sk.fk(RR[m], PP[m]) for m in range(M)]
    so = getattr(sk, "soles", None)
    contacts, turns = level_feet(sk, so, RR, M, fk_all, Vector(), name, loop, fixed) if so else (foot_points(sk), None)
    pos = fk_all()
    def lows(pos):
        return {sd: [min(at(pos[m], RR[m], pt).z for pt in contacts[sd].values()) for m in range(M)]
                for sd in ("L", "R")}
    lo = lows(pos)
    down = {sd: [z < min(lo[sd]) + 0.02 for z in lo[sd]] for sd in lo}
    # the body goes up or down by the standing feet's middle height, the two feet weighed alike (as in the walks):
    # a foot that stands higher than the other is reached down by its leg and the other leg bends to match
    med = {sd: sorted(lo[sd][m] for m in range(M) if down[sd][m]) for sd in lo}
    med = {sd: v[len(v) // 2] for sd, v in med.items()}
    dz = -(med["L"] + med["R"]) / 2
    log(name, "standing feet before: L %.1f, R %.1f cm off the floor" % (med["L"] * 100, med["R"] * 100))
    PP = [p + UP * dz for p in PP]
    pos = fk_all()
    def ease(vals):
        out = []
        for m in range(M):
            js = [(m + j) % M if loop else min(max(m + j, 0), M - 1) for j in range(-3, 4)]
            out.append(sum(vals[j] for j in js) / len(js))
        return out
    def corrections(pos):
        """per side and frame, how far up to move the ankle: a standing foot onto the floor, a raised one not below it"""
        lo = lows(pos); out = {}
        for sd in lo:
            want = ease([(-lo[sd][m] if down[sd][m] else 0.0) for m in range(M)])
            out[sd] = [UP * max(want[m], -lo[sd][m]) for m in range(M)]
        return out
    corr = corrections(pos)
    drop = [0.0] * M
    for sd in ("L", "R"):
        th, ca, fo, to = leg(sd)
        L = (sk.rpos[ca] - sk.rpos[th]).length + (sk.rpos[fo] - sk.rpos[ca]).length
        for m in range(M):
            g = pos[m][fo] + corr[sd][m]; dvec = pos[m][th] - g; dist = dvec.length
            if dist > REACH * L and dvec.z > 1e-3: drop[m] = max(drop[m], (dist - REACH * L) * dist / dvec.z)
    if max(drop) > 0:
        drop = ease(ease([max(drop[(m + j) % M if loop else min(max(m + j, 0), M - 1)] for j in range(-3, 4))
                          for m in range(M)]))
        PP = [PP[m] - UP * drop[m] for m in range(M)]
        pos = fk_all(); corr = corrections(pos)
    for sd in ("L", "R"):
        fo = leg(sd)[2]
        for m in range(M): ik_leg(RR[m], pos[m], sd, pos[m][fo] + corr[sd][m])
        pos = fk_all()
    lo = lows(pos)
    for sd in ("L", "R"):
        st = [lo[sd][m] for m in range(M) if down[sd][m]]
        log(name, sd, "standing %d of %d frames, soles from %.1f to %.1f mm off the floor; lowest anywhere %.1f mm"
            % (len(st), M, min(st) * 1000, max(st) * 1000, min(lo[sd]) * 1000))
    log(name, "%d frames%s, body moved %+.1f cm, hips lowered for reach up to %.1f mm"
        % (M, " (loops)" if loop else "", dz * 100, max(drop) * 1000))
    return RR, PP, (M if loop else M - 1) / FPS, turns


def to_action(sk, RR, PP, name, closed=True):
    """world rotations and the root's place, as pose keys on the character's armature (a looping clip ends on a copy of
    its first frame; a one-shot clip does not)"""
    arm = sk.arm
    act = bpy.data.actions.new(name)
    ad = arm.animation_data or arm.animation_data_create()
    for t in ad.nla_tracks: t.mute = True
    ad.action = act
    Winv = sk.W.inverted()
    bones = arm.data.bones
    lrest = {b.name: b.matrix_local.copy() for b in bones}
    for pb in arm.pose.bones: pb.rotation_mode = "QUATERNION"
    M = len(RR)
    prev = {}
    for m in range(M + 1 if closed else M):
        r = RR[m % M]; pos = sk.fk(r, PP[m % M])
        am = {n: Winv @ (Matrix.Translation(pos[n]) @ r[n].to_matrix().to_4x4() @ Matrix.Diagonal(sk.rest[n].to_scale().to_4d()))
              for n in sk.order}
        for n in sk.order:
            b = bones[n]
            if b.parent: basis = (lrest[b.parent.name].inverted() @ lrest[n]).inverted() @ am[b.parent.name].inverted() @ am[n]
            else: basis = lrest[n].inverted() @ am[n]
            loc, q, _ = basis.decompose()
            if n in prev and prev[n].dot(q) < 0: q = -q
            prev[n] = q
            pb = arm.pose.bones[n]
            pb.location = loc; pb.rotation_quaternion = q; pb.scale = (1, 1, 1)
            pb.keyframe_insert("location", frame=m + 1); pb.keyframe_insert("rotation_quaternion", frame=m + 1)
    if hasattr(ad, "action_slot") and ad.action_slot is None and act.slots: ad.action_slot = act.slots[0]
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for cb in strip.channelbags:
                for fc in cb.fcurves:
                    for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    return act


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    recipe = json.load(open(argv[0])); out = argv[1]
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    path = lambda p: p if os.path.isabs(p) else os.path.join(root, p)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.fps = FPS; sc.render.fps_base = 1
    bpy.ops.import_scene.gltf(filepath=path(recipe["character"]), guess_original_bind_pose=False)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    sk = Skel(arm)
    feet = {b for sd in ("L", "R") for b in leg(sd)[2:]}
    sk.soles = soles(sk, rest_mesh_points(arm, feet))
    if not sk.soles: log("no shoe vertices found: planting points under the skeleton")
    clips, info, stand = {}, {}, None
    own = {a.name: a for a in bpy.data.actions}    # the clips the character came with, before any are made here
    closed = None
    if any(k.startswith("grip") for spec in recipe["clips"].values() for k in (spec.get("style") or {})):
        src = recipe.get("grip_src") or recipe["clips"]["jog"]["src"]
        closed = closed_hand(sk, path(src))
        for spec in recipe["clips"].values():
            if spec.get("style") is not None: spec["style"]["_closed"] = closed
    for name, spec in recipe["clips"].items():
        if "self" in spec:    # a clip it already has, stood on its shoes: {"self": "idle", "loop": true}
            nm = spec["self"]
            act = own.get(nm) or next(a for n, a in own.items() if n.startswith(nm + "_") or n.startswith(nm + "."))
            loop = spec.get("loop", True)
            # the shoe is set where the person stands (idle); their other clips of their own take the same setting
            RR, PP, dur, turns = plant_clip(sk, arm, act, name, loop, None if nm == "idle" else stand, spec.get("style"))
            if nm == "idle": stand = turns
            sc.render.fps = FPS; sc.render.fps_base = 1
            act2 = to_action(sk, RR, PP, name + "_planted", closed=loop)
            clips[name] = dump(arm, act2, FPS, scene_fps=FPS, frames=len(RR) + (1 if loop else 0))
            info[name] = {"duration": round(dur, 4)}
            continue
        RR, PP, dur, v, stride = build_clip(sk, path(spec["src"]), spec.get("style"), name,
                                            spec.get("cycles", 1), spec.get("use", 0))
        sc.render.fps = FPS; sc.render.fps_base = 1
        act = to_action(sk, RR, PP, name + "_gait")
        clips[name] = dump(arm, act, FPS, scene_fps=FPS, frames=len(RR) + 1)
        info[name] = {"speed": round(v, 3), "stride": round(stride, 3), "duration": round(dur, 4)}
    json.dump({"basis": "blender-world", "clips": clips, "info": info}, open(out, "w"))
    log("wrote", out, json.dumps(info))


if __name__ == "__main__":
    main()
