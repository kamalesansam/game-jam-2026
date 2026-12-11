"""Re-light a built avatar without rebuilding it.

Opens <build>/<id>_still.blend (the posed character build.py saves) and renders it on the shared
rainy-night stage.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/shoot.py -- <build folder> <id> <out folder> [name]
Env:  SAMPLES, SHOTS=full,face, KEY (strength of the copper key light, default 0.3), EXPOSURE (stops), LOOK (an AgX look name, for example AgX - Punchy)
"""
import bpy, sys, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from charlook import stage

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, ID, OUT = os.path.abspath(argv[0]), argv[1], os.path.abspath(argv[2])
NAME = argv[3] if len(argv) > 3 else ID
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, ID + "_still.blend"))
scene = bpy.context.scene
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
pts = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == "MESH" for v in o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices]
height = max(p.z for p in pts)
head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
fwd, left, up = Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))
shots = tuple(os.environ.get("SHOTS", "full,face").split(","))
stage(scene, Vector((0, 0, 0)), fwd, left, head + up * 0.08 + fwd * 0.03, height, OUT, NAME, int(os.environ.get("SAMPLES", "64")),
      shots=shots, key=float(os.environ.get("KEY", "0.3")), exposure=float(os.environ.get("EXPOSURE", "0")), look=os.environ.get("LOOK", "AgX - Punchy"))
