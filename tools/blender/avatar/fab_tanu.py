"""Tanu, the whole build after fab_base.py: skin and face, outfit, hair, still pose, look-dev render.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/fab_tanu.py -- <build folder> <out folder>
Env:  SAMPLES, SHOTS=full,face, KEY, LOOK, NORENDER=1, STILL=<extra copy of the posed still>, FRAME (idle frame)
Writes <build>/tanu.blend (rest pose, clips attached, for export) and <build>/tanu_still.blend (posed).
"""
import bpy, sys, os
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
PACK = os.path.join(ROOT, "assets-src", "reference", "Hairline - Blender References")
SHEET = os.path.join(PACK, "Characters", "Sky", "01 - Front.png")
import fab_look
import fab_outfit
import fab_hair

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "tanu_base.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["tanu_rig"]
body = bpy.data.objects["tanu_body"]
eyes = bpy.data.objects["tanu_eye"]
for n in ("tanu_teeth", "tanu_tongue"):          # the mouth stays closed: nobody sees these
    if n in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)

fab_look.dress_skin(body, eyes, SHEET)

outfit = fab_outfit.dress(body, rig, PACK)
hair, hair_bones = fab_hair.grow(body, rig, eyes, BUILD)

# drop what nothing uses any more (the Fab file's original skin shaders hold dozens of 4K maps), and keep the
# remaining maps at 2K so a render fits the shared GPU
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
for im in bpy.data.images:
    cap = 2048 if (im.name.startswith("tanu_face") or "Head_Normal" in im.name) else 1024
    if im.size[0] > cap and im.name != "Render Result":
        im.scale(cap, cap)
print("TANU images in use:", len(bpy.data.images))

GAME = bool(os.environ.get("GAME"))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu_game.blend" if GAME else "tanu.blend"), copy=True)
if GAME:
    print("TANU game build saved")
    sys.exit(0)

# still: the idle clip at one frame, held as a plain pose
idle = bpy.data.actions["idle"]
rig.animation_data_create()
rig.animation_data.action = idle
if hasattr(rig.animation_data, "action_slot") and idle.slots:
    rig.animation_data.action_slot = idle.slots[0]
scene.frame_set(int(os.environ.get("FRAME", "60")))
basis = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
rig.animation_data_clear()
for pb in rig.pose.bones:
    pb.matrix_basis = basis[pb.name]
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg)
rig.location.z -= min((ev.matrix_world @ v.co).z for v in ev.data.vertices)
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu_still.blend"), copy=True)

if not os.environ.get("NORENDER"):
    from charlook import stage
    head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
    fwd, left, up = Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))
    shots = tuple(os.environ.get("SHOTS", "full,face").split(","))
    stage(scene, Vector((0, 0, 0)), fwd, left, head + up * 0.08 + fwd * 0.03, 1.72, OUT, "Tanu", int(os.environ.get("SAMPLES", "64")),
          shots=shots, key=float(os.environ.get("KEY", "0.3")), exposure=float(os.environ.get("EXPOSURE", "0")), look=os.environ.get("LOOK", "AgX - Punchy"))
