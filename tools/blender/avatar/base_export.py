"""Write a character built by rp_body.py or cc_body.py as a game GLB in public/characters/<id>.glb.

Same contract as every character: Y up, facing +Z, feet at the origin, metres, clips idle, walk, jog and reach
on their own NLA tracks, textures at their source size (Sam, 2026-12-12).

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/base_export.py -- <build folder> <id> [out dir]
Env:  SRC_BLEND (default <id>_base.blend), TEX (max texture size, default 0 = source size)
"""
import bpy, sys, os
argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, CID = os.path.abspath(argv[0]), argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
OUTDIR = os.path.abspath(argv[2]) if len(argv) > 2 else os.path.join(ROOT, "public", "characters")
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, os.environ.get("SRC_BLEND", f"{CID}_base.blend")))
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
cap = int(os.environ.get("TEX", "0"))
for im in bpy.data.images:
    if not im.has_data and im.packed_file:
        im.pixels[0]                     # packed glTF images load on first touch
    if cap and im.has_data and im.size[0] > cap and im.name != "Render Result":
        im.scale(cap, cap * im.size[1] // im.size[0])
    if im.has_data and not im.packed_file:
        try:
            im.pack()
        except Exception:
            pass
ad = rig.animation_data or rig.animation_data_create()
ad.action = None
for t in list(ad.nla_tracks):
    ad.nla_tracks.remove(t)
for pb in rig.pose.bones:
    pb.matrix_basis.identity()
for name in ("idle", "walk", "jog", "reach"):
    act = bpy.data.actions[name]
    tr = ad.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    st.name = name
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
for o in bpy.data.objects:
    o.select_set(o == rig or o in meshes)
os.makedirs(OUTDIR, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUTDIR, CID + ".glb"), export_format="GLB", use_selection=True, export_yup=True,
                          export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
                          export_image_format="AUTO", export_apply=False)
print("EXPORTED", CID, "tris", sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes))
