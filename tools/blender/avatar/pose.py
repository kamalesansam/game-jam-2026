"""A relaxed, natural standing pose for the still of one avatar.

Entry point:  still_pose(rig, body, character_id)

What it does, in order:
  1. clears any clip from the armature and starts from the rest pose,
  2. measures the body it was given: where each shoe's sole is, how long the legs are,
  3. puts the pelvis over the supporting leg (contrapposto: hip up on that side, shoulders the other way),
  4. solves each leg as a two-bone chain so both soles lie flat on z=0, then checks the real, deformed shoe
     against the floor and corrects until neither heel floats nor sinks,
  5. brings the arms down next to the body and opens them only as far as the body's own surface needs, so
     the sleeve neither cuts into the chest, the coat or the thigh nor hangs away from them,
  6. turns the head to the character's own left by an exact, measured angle.

The pose is held as plain bone transforms on the armature (the armature object itself is not moved), with
no animation data left. The character stands over the origin, facing -Y, character's left is +X.

Each character has its own attitude in ATTITUDES. All angles are degrees; all lengths are metres.

Also here:  relax_shoulder_weights(body)   a skin-weight pass for the shoulder and armpit, called from
build.py straight after automatic weights and before the body is returned to the rest pose.
"""
import bpy, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
FWD = Vector((0, -1, 0))               # the character faces -Y
SIGN = {"L": 1.0, "R": -1.0}           # the character's left is +X
OTHER = {"L": "R", "R": "L"}

# ---------------------------------------------------------------------------------------------- attitudes
# support      the leg that carries the weight
# stance       distance between the two ankles
# free_fwd     how far the free foot stands ahead of the supporting foot
# toe_out      (supporting foot, free foot) turn-out from straight ahead
# hip_shift    0 keeps the pelvis midway between the feet, 1 puts it right over the supporting ankle
# hip_tilt     supporting hip up
# hip_yaw      pelvis turn about the vertical, positive toward the character's left
# knee         bend left in the supporting knee (the free knee follows from the foot placement)
# lean         pelvis pitch, positive forward
# chest_*      what the chest does on top of the pelvis: tilt is the shoulder line dropping on the
#              supporting side, yaw is positive to the left, slouch rounds the upper back forward
# head_*       world angles of the head: yaw to the character's left, tilt toward the left shoulder, nod down
# arms         per arm: swing (upper arm forward of vertical), elbow (bend), wrist_in, pronate (palm turned
#              to the back), out (smallest opening of the upper arm from vertical), out_f (same for the
#              forearm), squash (how far the sleeve may press into the body, which then gives way),
#              squash_hand (the same for the hand), shrug (collar bone up), roll (shoulder forward)
ATTITUDES = {
    # laid-back young man in a hoodie: easy weight on the right leg, left knee loose and foot turned out,
    # a little slouch, chin slightly up, arms heavy
    "sam": dict(
        support="R", stance=0.25, free_fwd=0.075, toe_out=(9, 24), hip_shift=0.62, hip_tilt=5.0, hip_yaw=6.0,
        knee=3.0, lean=-2.0, chest_tilt=3.5, chest_yaw=-9.0, slouch=5.0,
        head_yaw=18.0, head_tilt=-2.5, head_nod=-2.0,
        arms={"L": dict(swing=-3, elbow=17, wrist_in=6, pronate=22, out=4, out_f=2, squash=0.03, squash_hand=0.008, shrug=-2, roll=4),
              "R": dict(swing=-7, elbow=10, wrist_in=4, pronate=16, out=4, out_f=2, squash=0.03, squash_hand=0.008, shrug=-4, roll=4)},
    ),
    # guarded woman in a trench coat: narrow stance, weight back on the left leg, shoulders held, chin down,
    # arms kept close and a little behind the hip line
    "sky": dict(
        support="L", stance=0.17, free_fwd=0.05, toe_out=(6, 14), hip_shift=0.55, hip_tilt=3.0, hip_yaw=-4.0,
        knee=2.0, lean=0.5, chest_tilt=2.0, chest_yaw=5.0, slouch=1.0,
        head_yaw=17.0, head_tilt=1.5, head_nod=4.0,
        arms={"L": dict(swing=3, elbow=18, wrist_in=4, pronate=14, out=3, out_f=1, squash=0.05, squash_hand=0.035, shrug=2, roll=2),
              "R": dict(swing=5, elbow=22, wrist_in=5, pronate=18, out=3, out_f=1, squash=0.05, squash_hand=0.035, shrug=2, roll=3)},
    ),
    # warm cafe kitchen worker in an apron: upright and open, soft weight on the right leg, head tipped
    # toward whoever she is looking at, forearms a little forward as if about to take an order
    "grace": dict(
        support="R", stance=0.19, free_fwd=0.04, toe_out=(10, 16), hip_shift=0.5, hip_tilt=3.0, hip_yaw=3.0,
        knee=2.5, lean=0.0, chest_tilt=2.0, chest_yaw=-4.0, slouch=0.5,
        head_yaw=16.0, head_tilt=4.0, head_nod=1.0,
        arms={"L": dict(swing=-1, elbow=22, wrist_in=7, pronate=24, out=3, out_f=1, squash=0.03, squash_hand=0.008, shrug=-2, roll=1),
              "R": dict(swing=-4, elbow=14, wrist_in=5, pronate=18, out=3, out_f=1, squash=0.03, squash_hand=0.008, shrug=-3, roll=1)},
    ),
}


# ---------------------------------------------------------------------------------------------- the tool
class Poser:
    """Bone moves in world space, and read-outs of the deformed body, for one rig and its skinned mesh."""

    def __init__(self, rig, body):
        self.rig, self.body = rig, body
        me = body.data
        self.nv = len(me.vertices)
        names = [g.name for g in body.vertex_groups]
        self.gidx = {n: i for i, n in enumerate(names)}
        Wt = np.zeros((self.nv, len(names)), np.float32)
        for v in me.vertices:
            for g in v.groups:
                Wt[v.index, g.group] = g.weight
        tot = Wt.sum(axis=1, keepdims=True)
        self.Wt = Wt / np.maximum(tot, 1e-9)
        me.calc_loop_triangles()
        self.tris = np.array([t.vertices[:] for t in me.loop_triangles], np.int64)
        # triangle normals must point out of the body for the inside test: check by signed volume
        co = np.array([v.co[:] for v in me.vertices], np.float64)
        a, b, c = co[self.tris[:, 0]], co[self.tris[:, 1]], co[self.tris[:, 2]]
        if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() < 0:
            self.tris = self.tris[:, ::-1].copy()

    # ---- bones
    def update(self):
        bpy.context.view_layer.update()

    def pb(self, n):
        return self.rig.pose.bones[n]

    def head(self, n):
        return self.rig.matrix_world @ self.pb(n).head

    def world(self, n):
        return self.rig.matrix_world @ self.pb(n).matrix

    def rest_world(self, n):
        return self.rig.matrix_world @ self.rig.data.bones[n].matrix_local

    def reset(self, *names):
        for n in names:
            self.pb(n).matrix_basis = Matrix.Identity(4)
        self.update()

    def set_world(self, n, M):
        self.pb(n).matrix = self.rig.matrix_world.inverted() @ M
        self.update()

    def rotate(self, n, q):
        """Rotate a bone about its own head by a world-space rotation."""
        h = self.head(n)
        self.set_world(n, Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ self.world(n))

    def turn(self, n, deg, axis):
        if abs(deg) > 1e-6:
            self.rotate(n, Quaternion(axis, math.radians(deg)))

    def aim(self, n, child, d):
        """Swing a bone, by the shortest rotation, so the line to its child joint points along d."""
        self.rotate(n, (self.head(child) - self.head(n)).rotation_difference(Vector(d)))

    def twist(self, n, child, deg):
        """Roll a bone about its own length."""
        self.turn(n, deg, (self.head(child) - self.head(n)).normalized())

    def move(self, n, delta):
        self.set_world(n, Matrix.Translation(Vector(delta)) @ self.world(n))

    def set_rotation(self, n, q_target):
        """Give a bone an exact world orientation (a unit quaternion), keeping its head where it is."""
        cur = self.world(n).to_quaternion()
        self.rotate(n, q_target @ cur.inverted())

    def delta(self, n):
        """World rotation that takes the bone from its rest orientation to where it is now."""
        return self.world(n).to_quaternion() @ self.rest_world(n).to_quaternion().inverted()

    # ---- skin
    def w(self, *names):
        out = np.zeros(self.nv, np.float32)
        for n in names:
            if n in self.gidx:
                out += self.Wt[:, self.gidx[n]]
        return out

    def arm_w(self, side):
        return self.w(f"Bip01 {side} UpperArm", f"Bip01 {side} Forearm", f"Bip01 {side} Hand")

    def leg_w(self, side):
        return self.w(f"Bip01 {side} Thigh", f"Bip01 {side} Calf", f"Bip01 {side} Foot", f"Bip01 {side} Toe0")

    def shoe_w(self, side):
        return self.w(f"Bip01 {side} Foot", f"Bip01 {side} Toe0")

    def deformed(self, normals=False):
        """World positions (and normals) of the body's vertices as the armature leaves them right now."""
        self.update()
        ev = self.body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        co = np.empty(self.nv * 3, np.float32)
        ev.data.vertices.foreach_get("co", co)
        M = np.array(ev.matrix_world, np.float64)
        P = co.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3]
        if not normals:
            return P
        no = np.empty(self.nv * 3, np.float32)
        ev.data.vertices.foreach_get("normal", no)
        Nn = no.reshape(-1, 3).astype(np.float64) @ np.linalg.inv(M[:3, :3])
        Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
        return P, Nn

    def crossings(self, P, vert_mask=None):
        """Count places where the deformed body passes through itself.

        Returns the number of pairs of triangles that cut each other without sharing a corner. With
        vert_mask, only pairs with at least one triangle touching those vertices are counted. This looks at
        the surface as it really is, whatever the skin weights are, so it is the last word on whether an
        arm cuts into the chest or a leg into the other leg.
        """
        tris = self.tris
        if vert_mask is None:
            part = rest = tris
        else:
            part = tris[vert_mask[tris].any(axis=1)]
            if not len(part):
                return 0
            lo, hi = P[part.reshape(-1)].min(axis=0) - 0.02, P[part.reshape(-1)].max(axis=0) + 0.02
            near = ((P >= lo) & (P <= hi)).all(axis=1)
            rest = tris[near[tris].any(axis=1)]
        verts = [Vector(p) for p in P]
        t_part = BVHTree.FromPolygons(verts, part.tolist(), all_triangles=True, epsilon=0.0)
        t_rest = t_part if vert_mask is None else BVHTree.FromPolygons(verts, rest.tolist(), all_triangles=True, epsilon=0.0)
        seen = set()
        for i, j in t_part.overlap(t_rest):
            a, b = part[i], rest[j]
            if a[0] in b or a[1] in b or a[2] in b:
                continue
            ka, kb = tuple(sorted(a.tolist())), tuple(sorted(b.tolist()))
            seen.add((ka, kb) if ka < kb else (kb, ka))
        return len(seen)


# ---------------------------------------------------------------------------------------------- feet
def measure_sole(P, side, rest_P, rest_N):
    """Find the flat of one shoe's sole on the rest-pose body.

    Returns the sole's vertices, its downward normal and its distance below the ankle joint, all taken in the
    rest pose. The rest-pose shoe is not level (the body was skinned in the sheet's stance), so the plane is
    found by fitting, starting from straight down.
    """
    shoe = np.where(P.shoe_w(side) > 0.8)[0]
    ankle = np.array(P.head(f"Bip01 {side} Foot"))
    n = np.array([0.0, 0.0, -1.0])
    sel = shoe
    for _ in range(6):
        facing = shoe[rest_N[shoe] @ n > 0.8]
        if len(facing) < 12:
            facing = shoe
        depth = rest_P[facing] @ n
        sel = facing[depth > depth.max() - 0.010]
        c = rest_P[sel].mean(axis=0)
        _, _, vt = np.linalg.svd(rest_P[sel] - c)
        nn = vt[2] if vt[2] @ n > 0 else -vt[2]
        if len(sel) < 8 or nn @ n < 0.8:       # too few points to trust a fit: keep what we have
            break
        n = nn
    drop = float(((rest_P[sel] - ankle) @ n).max())
    return dict(idx=sel, normal=Vector(n), drop=drop, shoe=shoe)


def foot_rotation(P, side, sole, toe_out, fix=None):
    """World orientation of the foot bone that lays the sole flat and points the toe toe_out degrees outward."""
    foot, toe = f"Bip01 {side} Foot", f"Bip01 {side} Toe0"
    q_flat = sole["normal"].rotation_difference(-Z)
    rest_ankle = P.rest_world(foot).to_translation()
    rest_toe = P.rest_world(toe).to_translation()
    f0 = q_flat @ (rest_toe - rest_ankle)
    now = math.atan2(f0.x, -f0.y)                       # heading from straight ahead toward +X
    q_yaw = Quaternion(Z, SIGN[side] * math.radians(toe_out) - now)
    q = q_yaw @ q_flat @ P.rest_world(foot).to_quaternion()
    return (fix @ q) if fix is not None else q


def pose_leg(P, side, ankle, toe_out, q_foot):
    """Two-bone solve: hip stays, ankle goes to its target, knee points the way the foot points."""
    th, ca, fo, toe = (f"Bip01 {side} {n}" for n in ("Thigh", "Calf", "Foot", "Toe0"))
    P.reset(th, ca, fo, toe)
    hip = P.head(th)
    L1, L2 = (P.head(ca) - hip).length, (P.head(fo) - P.head(ca)).length
    yaw = SIGN[side] * math.radians(toe_out) * 0.7      # most of the turn-out comes from the hip
    P.turn(th, math.degrees(yaw), Z)
    to = Vector(ankle) - hip
    d = min(to.length, (L1 + L2) * 0.9997)
    to_n = to.normalized()
    pole = Quaternion(Z, yaw) @ FWD
    perp = (pole - to_n * pole.dot(to_n)).normalized()
    c = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)
    knee = hip + to_n * (L1 * c) + perp * (L1 * math.sqrt(max(0.0, 1 - c * c)))
    P.aim(th, ca, knee - hip)
    P.aim(ca, fo, Vector(ankle) - P.head(ca))
    P.set_rotation(fo, q_foot)
    bend = math.degrees((P.head(ca) - P.head(th)).angle(P.head(fo) - P.head(ca)))
    return bend, to.length - (L1 + L2)


def plant_feet(P, soles, targets, toe_outs):
    """Solve both legs, then measure the real shoes against the floor and correct until they sit on it."""
    state = {}
    for side in "LR":
        state[side] = dict(ankle=Vector((targets[side].x, targets[side].y, soles[side]["drop"])), fix=Quaternion())
    report = {}
    for it in range(6):
        for side in "LR":
            st = state[side]
            st["bend"], st["over"] = pose_leg(P, side, st["ankle"], toe_outs[side], foot_rotation(P, side, soles[side], toe_outs[side], st["fix"]))
        Pw = P.deformed()
        worst = 0.0
        for side in "LR":
            st, sole = state[side], soles[side]
            pts = Pw[sole["idx"]]
            c = pts.mean(axis=0)
            _, _, vt = np.linalg.svd(pts - c)
            n = Vector(vt[2] if vt[2][2] < 0 else -vt[2])
            tilt = math.degrees(n.angle(-Z))
            low = float(Pw[sole["shoe"]][:, 2].min())
            # heel and toe ends of the sole, along the way the foot points
            f = P.head(f"Bip01 {side} Toe0") - P.head(f"Bip01 {side} Foot")
            f.z = 0
            along = (pts - c) @ np.array(f.normalized())
            heel, toe = float(pts[along < np.percentile(along, 25)][:, 2].min()), float(pts[along > np.percentile(along, 75)][:, 2].min())
            report[side] = dict(tilt=tilt, low=low, heel=heel, toe=toe, bend=st["bend"], over=st["over"])
            worst = max(worst, abs(low), abs(heel), abs(toe))
            if tilt > 0.02:
                st["fix"] = n.rotation_difference(-Z) @ st["fix"]
            st["ankle"].z -= low
        if worst < 0.0004:
            break
    return report


# ---------------------------------------------------------------------------------------------- arms
def chest_axes(P, side):
    """Horizontal 'outward for this arm' and 'forward' as the chest now faces."""
    f = P.delta("Bip01 Spine2") @ FWD
    f.z = 0
    f.normalize()
    out = Vector((-f.y, f.x, 0)) * SIGN[side]          # FWD (0,-1,0) gives +X for the left arm
    return out, f


def pose_arm(P, side, out_u, out_f, a):
    """Upper arm out_u degrees open from vertical, forearm out_f, with this attitude's swing, bend and turn."""
    ua, fa, ha, fi = (f"Bip01 {side} {n}" for n in ("UpperArm", "Forearm", "Hand", "Finger2"))
    P.reset(ua, fa, ha)
    out, fwd = chest_axes(P, side)

    def direction(opening, forward):
        return (-Z + out * math.tan(math.radians(opening)) + fwd * math.tan(math.radians(forward))).normalized()

    P.aim(ua, fa, direction(out_u, a["swing"]))
    P.aim(fa, ha, direction(out_f, a["swing"] + a["elbow"]))
    P.aim(ha, fi, direction(out_f - a["wrist_in"], a["swing"] + a["elbow"] + 4))
    # palm a little to the back, as a hanging hand turns: half at the elbow, half at the wrist
    P.twist(fa, ha, SIGN[side] * a["pronate"] * 0.5)
    P.twist(ha, fi, SIGN[side] * a["pronate"] * 0.5)


def arm_parts(P, side):
    """Triangles of the sleeve (upper arm, forearm) and of the hand, and the vertices that count as body."""
    S, other = P.arm_w(side), P.arm_w(OTHER[side])
    solid = (S[P.tris] >= 0.6).all(axis=1)
    hand = solid & (P.w(f"Bip01 {side} Hand")[P.tris] >= 0.5).all(axis=1)
    upper = solid & (P.w(f"Bip01 {side} UpperArm")[P.tris] >= 0.5).all(axis=1)
    return dict(sleeve=P.tris[solid & ~hand], upper=P.tris[upper], hand=P.tris[hand], body=(S < 0.6) & (other < 0.4))


def arm_contact(P, Pw, tris, body, out, margin=0.003):
    """How far each body vertex must move inward so the given piece of arm no longer sinks into it.

    Looks sideways only (along out, the horizontal direction away from the body on this arm's side): a body
    vertex that has arm surface on its inner side is either inside the sleeve or has the sleeve buried
    beneath it, and has to go as far in as the sleeve's inner wall, plus a little air. Returns one distance
    per vertex of the mesh, zero where nothing touches.
    """
    need = np.zeros(P.nv)
    if not len(tris):
        return need
    out = Vector(out)
    tree = BVHTree.FromPolygons([Vector(p) for p in Pw], tris.tolist(), all_triangles=True)
    av = np.unique(tris)
    lo, hi = Pw[av].min(axis=0) - 0.01, Pw[av].max(axis=0) + 0.01
    for i in np.where(body & ((Pw >= lo) & (Pw <= hi)).all(axis=1))[0]:
        p = Vector(Pw[i])
        far, start = 0.0, p
        for _ in range(6):                         # walk inward through every wall of the arm on the way
            loc, _n, _i, dist = tree.ray_cast(start, -out, 0.3)
            if loc is None:
                break
            far = (loc - p).length
            start = loc - out * 1e-4
        if far > 0:
            need[i] = far + margin
            continue
        loc, _n, _i, dist = tree.ray_cast(p, out, margin)
        if loc is not None:                        # clear of the arm but closer than the air we want
            need[i] = margin - dist
    return need


def settle_arm(P, side, a):
    """Close the arm onto the body until it rests there.

    'Rests' is measured on the surface itself: the sleeve may press into the body by at most a["squash"]
    (cloth on cloth gives that much) and the hand by at most a["squash_hand"]; press_body() later moves the
    body out of the way by exactly that much, so nothing ends up cutting through anything. The upper arm is
    settled first with the forearm held clear, then forearm and hand; a few wider upper-arm angles are
    tried as well, because a slightly more open upper arm often lets the forearm hang straighter.
    """
    parts = arm_parts(P, side)
    out, _ = chest_axes(P, side)
    tries = [0]

    def rests(out_u, out_f, upper_only=False):
        tries[0] += 1
        pose_arm(P, side, out_u, out_f, a)
        Pw = P.deformed()
        if upper_only:
            return arm_contact(P, Pw, parts["upper"], parts["body"], out).max() <= a["squash"]
        return (arm_contact(P, Pw, parts["sleeve"], parts["body"], out).max() <= a["squash"]
                and arm_contact(P, Pw, parts["hand"], parts["body"], out).max() <= a["squash_hand"])

    def first(values, test):
        for v in values:
            if test(float(v)):
                return float(v)
        return float(values[-1])

    step, top = 1.0, 40.0
    u0 = first(np.arange(a["out"], top, step), lambda u: rests(u, u + 14, upper_only=True))
    best = None
    for du in (0.0, 2.0, 4.0, 6.0, 8.0):
        u = u0 + du
        f = first(np.arange(a["out_f"], top, step), lambda f: rests(u, f))
        cost = u + f + 0.6 * max(0.0, f - u) + 0.3 * max(0.0, u - f - 4.0)
        if best is None or cost < best[0] - 1e-6:
            best = (cost, u, f)
    _, u, f = best
    pose_arm(P, side, u, f, a)
    return dict(out_u=u, out_f=f, tries=tries[0])


KEY = "still_contact"


def press_body(P):
    """Let the body give way where the arms rest on it, the way a hoodie gives under a sleeve.

    Body vertices the posed arms have sunk into are moved inward, out of the sleeve, with a soft falloff
    around the contact patch. The result is stored as a shape key (KEY, value 1) on the body, so the pose
    stays on the armature and the correction can be switched off. Returns the deepest move in metres.
    """
    body, rig = P.body, P.rig
    Pw = P.deformed()
    disp = np.zeros((P.nv, 3))
    edges = np.array([e.vertices[:] for e in body.data.edges], np.int64)
    mean_edge = float(np.linalg.norm(Pw[edges[:, 0]] - Pw[edges[:, 1]], axis=1).mean())
    spread = int(np.clip((0.035 / mean_edge) ** 2, 4, 60))      # falloff of about 3.5 cm whatever the mesh density
    deg = np.zeros(P.nv)
    np.add.at(deg, edges[:, 0], 1)
    np.add.at(deg, edges[:, 1], 1)
    deg = np.maximum(deg, 1)
    for _ in range(4):
        moved = False
        for side in "LR":
            parts = arm_parts(P, side)
            out, _f = chest_axes(P, side)
            now = Pw + disp
            need = np.maximum(arm_contact(P, now, parts["sleeve"], parts["body"], out), arm_contact(P, now, parts["hand"], parts["body"], out))
            if need.max() <= 1e-5:
                continue
            moved = True
            soft = need.copy()
            for _k in range(spread):
                acc = np.zeros(P.nv)
                np.add.at(acc, edges[:, 0], soft[edges[:, 1]])
                np.add.at(acc, edges[:, 1], soft[edges[:, 0]])
                soft = np.maximum(need, 0.5 * soft + 0.5 * acc / deg)
                soft[~parts["body"]] = 0.0
            disp -= np.outer(soft, np.array(out))
        if not moved:
            break
    depth = float(np.linalg.norm(disp, axis=1).max())
    if depth < 1e-5:
        return 0.0
    # world move -> move of the rest-pose vertex, through each vertex's own blend of bone transforms
    names = [g.name for g in body.vertex_groups]
    A = np.zeros((P.nv, 3, 3))
    for gi, n in enumerate(names):
        if n not in rig.pose.bones or not P.Wt[:, gi].any():
            continue
        M = np.array(rig.pose.bones[n].matrix @ rig.data.bones[n].matrix_local.inverted())[:3, :3]
        A += P.Wt[:, gi][:, None, None] * M
    Rw = np.array(rig.matrix_world)[:3, :3]
    hit = np.where(np.linalg.norm(disp, axis=1) > 1e-6)[0]
    if body.data.shape_keys is None:
        body.shape_key_add(name="Basis")
    kb = body.shape_key_add(name=KEY)
    kb.value = 1.0
    for i in hit:
        d_rest = np.linalg.solve(Rw @ A[i], disp[i])
        kb.data[i].co = Vector(body.data.vertices[i].co) + Vector(d_rest)
    err = float(np.abs(P.deformed() - (Pw + disp)).max())
    if err > 0.0005:
        print(f"POSE warning: contact shape key lands {err * 1000:.2f} mm off its target")
    return depth


# ---------------------------------------------------------------------------------------------- head
def set_head(P, yaw, tilt, nod):
    """Head to exact world angles; a third of the way comes from the neck. Shoulders are left alone."""
    clav = {n: P.world(n).copy() for n in ("Bip01 L Clavicle", "Bip01 R Clavicle")}
    q_t = Quaternion(Z, math.radians(yaw)) @ Quaternion(Y, math.radians(tilt)) @ Quaternion(X, math.radians(nod))
    need = q_t @ P.delta("Bip01 Head").inverted()
    P.rotate("Bip01 Neck", Quaternion().slerp(need, 0.35))
    for n, M in clav.items():          # the collar bones hang off the neck in this skeleton: put them back
        P.set_world(n, Matrix.Translation(P.head(n) - M.to_translation()) @ M)
    P.set_rotation("Bip01 Head", q_t @ P.rest_world("Bip01 Head").to_quaternion())
    face = P.delta("Bip01 Head") @ FWD
    return math.degrees(math.atan2(face.x, -face.y))


# ---------------------------------------------------------------------------------------------- entry
def still_pose(rig, body, character_id):
    """Pose rig (and so body) as a relaxed standing figure. Returns a dict of measured facts about the result."""
    a = ATTITUDES.get(character_id, ATTITUDES["sam"])
    if body.data.shape_keys is not None:           # posing again: drop the last pose's contact correction
        body.shape_key_clear()
    rig.animation_data_clear()
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    P = Poser(rig, body)
    P.update()
    sup, free = a["support"], OTHER[a["support"]]
    s_sup = SIGN[sup]

    # --- the body as built: soles, leg lengths, where the ankles sit under the pelvis
    rest_P, rest_N = P.deformed(normals=True)
    cut0 = {"arm L": P.crossings(rest_P, P.arm_w("L") > 0.3), "arm R": P.crossings(rest_P, P.arm_w("R") > 0.3),
            "legs": P.crossings(rest_P, (P.leg_w("L") + P.leg_w("R")) > 0.3), "whole body": P.crossings(rest_P)}
    soles = {side: measure_sole(P, side, rest_P, rest_N) for side in "LR"}
    pelvis0 = P.head("Bip01 Pelvis")
    ankle_y = 0.5 * (P.head("Bip01 L Foot").y + P.head("Bip01 R Foot").y) - pelvis0.y

    # --- pelvis: turn, tip the supporting hip up, lean
    P.turn("Bip01 Pelvis", a["hip_yaw"], Z)
    P.turn("Bip01 Pelvis", -s_sup * a["hip_tilt"], Y)
    P.turn("Bip01 Pelvis", a["lean"], X)

    # --- feet on the floor around the origin, pelvis shifted toward the supporting one
    half = a["stance"] / 2
    targets = {sup: Vector((s_sup * half, ankle_y + a["free_fwd"] / 2, 0)), free: Vector((-s_sup * half, ankle_y - a["free_fwd"] / 2, 0))}
    toe_outs = {sup: a["toe_out"][0], free: a["toe_out"][1]}
    px = s_sup * half * a["hip_shift"]
    hip = P.head(f"Bip01 {sup} Thigh")
    P.move("Bip01 Pelvis", Vector((px - P.head("Bip01 Pelvis").x, -P.head("Bip01 Pelvis").y, 0)))
    # height: the supporting leg almost straight
    th, ca, fo = (f"Bip01 {sup} {n}" for n in ("Thigh", "Calf", "Foot"))
    L1, L2 = (P.head(ca) - P.head(th)).length, (P.head(fo) - P.head(ca)).length
    k = math.radians(a["knee"])
    reach = math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * math.cos(k))
    hip = P.head(th)
    flat = Vector((targets[sup].x - hip.x, targets[sup].y - hip.y)).length
    want_z = soles[sup]["drop"] + math.sqrt(max(reach * reach - flat * flat, 0.01))
    P.move("Bip01 Pelvis", Vector((0, 0, want_z - hip.z)))

    # --- chest over the hips: shoulder line drops on the supporting side, chest turns back the other way
    P.turn("Bip01 Spine1", s_sup * (a["hip_tilt"] + a["chest_tilt"]) * 0.5, Y)
    P.turn("Bip01 Spine2", s_sup * (a["hip_tilt"] + a["chest_tilt"]) * 0.5, Y)
    P.turn("Bip01 Spine1", a["chest_yaw"] * 0.4, Z)
    P.turn("Bip01 Spine2", a["chest_yaw"] * 0.6, Z)
    P.turn("Bip01 Spine1", -a["lean"] * 0.5 + a["slouch"] * 0.3, X)
    P.turn("Bip01 Spine2", a["slouch"] * 0.7, X)

    # --- legs
    feet = plant_feet(P, soles, targets, toe_outs)

    # --- head, then shoulders, then arms
    yaw = set_head(P, a["head_yaw"], a["head_tilt"], a["head_nod"])
    arms = {}
    for side in "LR":
        arm = a["arms"][side]
        cl = f"Bip01 {side} Clavicle"
        P.turn(cl, -SIGN[side] * arm["shrug"], Y)       # shoulder up (positive) or dropped (negative)
        P.turn(cl, SIGN[side] * arm["roll"], Z)         # shoulder rolled forward
        arms[side] = settle_arm(P, side, arm)
    pressed = press_body(P)

    # --- report
    Pw = P.deformed()
    cut = {"arm L": P.crossings(Pw, P.arm_w("L") > 0.3), "arm R": P.crossings(Pw, P.arm_w("R") > 0.3),
           "legs": P.crossings(Pw, (P.leg_w("L") + P.leg_w("R")) > 0.3), "whole body": P.crossings(Pw)}
    print(f"POSE {character_id} surface passing through itself, triangle pairs: " + ", ".join(f"{k} {v} (sheet pose {cut0[k]})" for k, v in cut.items()))
    out = dict(feet=feet, arms=arms, head_yaw=yaw, crossings=cut, pressed=pressed, lowest=float(Pw[:, 2].min()), pelvis=tuple(P.head("Bip01 Pelvis")))
    for side in "LR":
        f, r = feet[side], arms[side]
        print(f"POSE {character_id} foot {side}: sole tilt {f['tilt']:.2f} deg, lowest {f['low'] * 1000:+.1f} mm, heel {f['heel'] * 1000:+.1f} mm, toe {f['toe'] * 1000:+.1f} mm, knee bend {f['bend']:.1f} deg, reach {f['over'] * 1000:+.1f} mm")
        print(f"POSE {character_id} arm {side}: upper arm {r['out_u']:.1f} deg open from vertical, forearm {r['out_f']:.1f} deg ({r['tries']} trial poses)")
    print(f"POSE {character_id} body gives way under the arms by at most {pressed * 1000:.1f} mm (shape key '{KEY}')")
    print(f"POSE {character_id} head yaw {yaw:.1f} deg to the character's left, lowest point of the body {out['lowest'] * 1000:+.1f} mm, pelvis at {tuple(round(v, 3) for v in out['pelvis'])}")
    return out
