"""Last step: write a built avatar as a game character.

Opens <build>/<id>.blend from build.py (body skinned to the stand-in skeleton, clips attached), swaps the
look-dev shader for one the game can read (baked base colour at 1024, plain roughness), puts each clip on
its own NLA track and exports public/characters/<out id>.glb: Y up, facing +Z, feet at the origin, metres.

Run:  Blender --background --factory-startup --python tools/blender/avatar/export.py -- <build folder> <id> <out id>
Env:  OUTDIR writes the GLB somewhere other than public/characters (for trials).
"""
import bpy, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, ID, OUTID = os.path.abspath(argv[0]), argv[1], argv[2]
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, ID + ".blend"))
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
body = [o for o in bpy.data.objects if o.type == "MESH"][0]
body.name = OUTID
rig.name = OUTID + "_rig"

base = bpy.data.images.get(ID + "_base")
base.scale(1024, 1024)
base.pack()
mat = body.data.materials[0]
nt = mat.node_tree
b = nt.nodes["Principled BSDF"]
for inp in ("Roughness", "Normal"):
    for l in list(b.inputs[inp].links):
        nt.links.remove(l)
b.inputs["Roughness"].default_value = 0.8
b.inputs["Metallic"].default_value = 0.0
if "Subsurface Weight" in b.inputs:
    b.inputs["Subsurface Weight"].default_value = 0.0

ad = rig.animation_data
ad.action = None
for pb in rig.pose.bones:
    pb.matrix_basis.identity()
for name in ("idle", "walk", "jog", "reach"):
    act = bpy.data.actions.get(name)
    tr = ad.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    st.name = name
bpy.context.view_layer.update()
pts = [body.matrix_world @ v.co for v in body.data.vertices]
height = max(p.z for p in pts) - min(p.z for p in pts)
tris = len(body.data.polygons)
for o in bpy.data.objects:
    o.select_set(o in (rig, body))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(os.environ.get("OUTDIR") or os.path.join(ROOT, "public", "characters"), OUTID + ".glb"),
    export_format="GLB", use_selection=True, export_yup=True, export_animations=True,
    export_animation_mode="NLA_TRACKS", export_force_sampling=True,
    export_image_format="JPEG", export_jpeg_quality=88, export_apply=False,
)
print("EXPORTED", OUTID, "height", round(height, 3), "tris", tris)
