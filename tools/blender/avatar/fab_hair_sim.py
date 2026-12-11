"""Tanu's hair in motion: spring chains on the Hair bones, and a short clip of them swinging.

The same model runs in the game (src/engine/hairsway.js): every Hair chain is a row of points hanging from the
head. Each frame a point keeps its momentum (damped), falls under gravity, is pulled back toward where the rest
pose would put it relative to the head (stiffness grows toward the root), keeps its distance to the point above,
and is pushed out of the head and shoulders. The bones are then aimed along the simulated points.

Run (renders a clip):
  tools/blender/avatar/bl.sh --python tools/blender/avatar/fab_hair_sim.py -- <build folder> <out folder>
Env:  CLIPS=walk:2,jog:3 (clip:loops), FPS=24, RES=720x900, ENGINE=EEVEE|CYCLES, SAMPLES
Writes <out>/tanu_hair_<n>.png frames and <out>/tanu_hair.mp4 (if ffmpeg is on the PATH).
"""
import bpy, sys, os, math, re, subprocess
from mathutils import Vector, Matrix

# tuning shared with hairsway.js
GRAVITY = 9.8
DAMPING = 0.90          # velocity kept per step
STIFF_ROOT, STIFF_TIP = 0.30, 0.035   # pull toward the rest shape, per step
SUBSTEPS = 2


class Chains:
    def __init__(self, rig):
        self.rig = rig
        rows = {}
        for b in rig.data.bones:
            m = re.match(r"Hair(\d+)_(\d+)$", b.name)
            if m:
                rows.setdefault(int(m.group(1)), []).append((int(m.group(2)), b.name))
        self.rows = [[n for _, n in sorted(r)] for _, r in sorted(rows.items())]
        head = rig.data.bones["Bip01 Head"]
        H = rig.matrix_world @ head.matrix_local
        Hi = H.inverted()
        # rest joints (heads of every bone, then the last tail), in the head bone's rest frame
        self.rest = []
        for row in self.rows:
            pts = [rig.matrix_world @ rig.data.bones[n].head_local for n in row]
            pts.append(rig.matrix_world @ rig.data.bones[row[-1]].tail_local)
            self.rest.append([Hi @ p for p in pts])
        self.len = [[((H @ r[i + 1]) - (H @ r[i])).length for i in range(len(r) - 1)] for r in self.rest]   # metres, not head units
        self.x = None
        self.xp = None

    def head_world(self):
        pb = self.rig.pose.bones["Bip01 Head"]
        return self.rig.matrix_world @ pb.matrix

    def reset(self):
        H = self.head_world()
        self.x = [[H @ p for p in r] for r in self.rest]
        self.xp = [[p.copy() for p in r] for r in self.x]

    def step(self, dt, colliders):
        H = self.head_world()
        hc = H.to_translation()
        for c, r in enumerate(self.rest):
            x, xp = self.x[c], self.xp[c]
            n = len(r)
            x[0] = H @ r[0]
            xp[0] = x[0].copy()
            for i in range(1, n):
                t = i / (n - 1)
                k = STIFF_ROOT + (STIFF_TIP - STIFF_ROOT) * t
                target = H @ r[i]
                v = (x[i] - xp[i]) * DAMPING
                xp[i] = x[i].copy()
                x[i] = x[i] + v + Vector((0, 0, -GRAVITY)) * dt * dt + (target - x[i]) * k
            for _ in range(3):
                for i in range(1, n):
                    d = x[i] - x[i - 1]
                    L = self.len[c][i - 1]
                    if d.length > 1e-9:
                        x[i] = x[i - 1] + d * (L / d.length)
                    for (cc, rad) in colliders:
                        e = x[i] - cc
                        if e.length < rad:
                            x[i] = cc + e.normalized() * rad

    def apply(self):
        rig = self.rig
        for c, row in enumerate(self.rows):
            for i, n in enumerate(row):
                pb = rig.pose.bones[n]
                pb.matrix_basis = Matrix.Identity(4)
            bpy.context.view_layer.update()
            for i, n in enumerate(row):
                pb = rig.pose.bones[n]
                M = rig.matrix_world @ pb.matrix
                h = M.to_translation()
                cur = (rig.matrix_world @ pb.tail) - h
                want = self.x[c][i + 1] - self.x[c][i]
                q = cur.rotation_difference(want)
                W = Matrix.Translation(self.x[c][i]) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ M
                pb.matrix = rig.matrix_world.inverted() @ W
                bpy.context.view_layer.update()


def colliders(rig):
    """Head and shoulders as spheres, in world space, from the current pose."""
    mw = rig.matrix_world
    P = lambda n: mw @ rig.pose.bones[n].head
    head = P("Bip01 Head")
    neck = P("Bip01 Neck")
    s = rig.scale.x / 0.01 if rig.scale.x < 0.1 else 1.0
    return [(head + (head - neck).normalized() * 0.07, 0.115),
            (P("Bip01 L UpperArm") + Vector((0, 0, 0.02)), 0.075),
            (P("Bip01 R UpperArm") + Vector((0, 0, 0.02)), 0.075),
            (P("Bip01 Spine2") + Vector((0, 0.02, 0.06)), 0.13)]


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:]
    BUILD, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
    os.makedirs(OUT, exist_ok=True)
    HERE = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, os.path.dirname(HERE))
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "tanu.blend"))
    scene = bpy.context.scene
    rig = bpy.data.objects["tanu_rig"]
    body = bpy.data.objects["tanu_body"]
    from charlook import stage
    fwd, left, up = Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))
    head0 = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
    stage(scene, Vector((0, 0, 0)), fwd, left, head0, 1.72, OUT, "unused", 16, shots=(), key=0.3, look="AgX - Punchy")
    cam = scene.camera
    cam.data.lens = 50
    cam.data.dof.use_dof = False
    look = Vector((0, 0, 1.25))
    d = Vector((math.sin(math.radians(35)), -math.cos(math.radians(35)), 0))
    cam.location = look + d * 3.1 + Vector((0, 0, 0.15))
    cam.rotation_euler = (look - cam.location).to_track_quat("-Z", "Y").to_euler()
    w, h = (int(v) for v in os.environ.get("RES", "720x900").split("x"))
    scene.render.resolution_x, scene.render.resolution_y = w, h
    eng = os.environ.get("ENGINE", "EEVEE")
    scene.render.engine = "BLENDER_EEVEE" if eng == "EEVEE" else "CYCLES"
    if eng != "EEVEE":
        scene.cycles.samples = int(os.environ.get("SAMPLES", "24"))
    fps = int(os.environ.get("FPS", "24"))
    ch = Chains(rig)
    rig.animation_data_create()
    plan = [(c.split(":")[0], int(c.split(":")[1])) for c in os.environ.get("CLIPS", "walk:2,jog:3").split(",")]
    n = 0
    first = True
    for clip, loops in plan:
        act = bpy.data.actions[clip]
        rig.animation_data.action = act
        if hasattr(rig.animation_data, "action_slot") and act.slots:
            rig.animation_data.action_slot = act.slots[0]
        f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
        for _ in range(loops):
            for f in range(f0, f1):
                scene.frame_set(f)
                if first:
                    ch.reset()
                    first = False
                    for _w in range(60):                 # let the hair settle before the first frame
                        ch.step(1 / (fps * SUBSTEPS), colliders(rig))
                for _s in range(SUBSTEPS):
                    ch.step(1 / (fps * SUBSTEPS), colliders(rig))
                ch.apply()
                scene.render.filepath = os.path.join(OUT, f"tanu_hair_{n:04d}.png")
                bpy.ops.render.render(write_still=True)
                n += 1
    print("SIM rendered", n, "frames")
    mp4 = os.path.join(OUT, "tanu_hair.mp4")
    try:
        subprocess.run(["/opt/homebrew/bin/ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(OUT, "tanu_hair_%04d.png"),
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", mp4], check=True)
        print("SIM clip", mp4)
    except Exception as e:
        print("SIM no ffmpeg clip:", e)
