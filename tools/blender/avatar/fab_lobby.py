"""Tanu's posed still for the lobby scene: <build>/tanu_still.blend as one LEAD collection under LEAD_ROOT.

Same hand-off as Sam's: collection LEAD, Empty LEAD_ROOT at the origin, soles on z=0, facing -Y, metres, pose
held on the armature with no animation, images packed, no lights, cameras or floor.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/fab_lobby.py -- <build folder> <out .blend>
"""
import bpy, sys, os
argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, os.environ.get("SRC_BLEND", "tanu_still.blend")))
scene = bpy.context.scene
rig = bpy.data.objects["tanu_rig"]
keep = {rig} | {o for o in bpy.data.objects if o.parent == rig}
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o, do_unlink=True)
coll = bpy.data.collections.new("LEAD")
scene.collection.children.link(coll)
root = bpy.data.objects.new("LEAD_ROOT", None)
coll.objects.link(root)
for o in keep:
    for c in list(o.users_collection):
        c.objects.unlink(o)
    coll.objects.link(o)
mw = rig.matrix_world.copy()
rig.parent = root
rig.matrix_world = mw
if rig.animation_data:
    rig.animation_data.action = None
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
for im in bpy.data.images:
    if im.has_data and not im.packed_file:
        try:
            im.pack()
        except Exception as e:
            print("PACK failed", im.name, e)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("LOBBY saved", OUT)
