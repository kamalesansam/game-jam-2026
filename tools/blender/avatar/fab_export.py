"""Tanu, last step: the game GLB from <build>/tanu_game.blend (fab_tanu.py run with GAME=1).

Keeps the contract of the other characters: Y up, facing +Z, feet at the origin, metres, clips idle, walk,
jog and reach inside the file. The body is reduced to fit the triangle budget, the eye wet layers are dropped,
and every texture is capped at 1024. The Hair bones go out with the skeleton; src/engine/hairsway.js swings them.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/fab_export.py -- <build folder> [out dir]
Env:  BODY_TRIS (default 11000)
"""
import bpy, sys, os

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD = os.path.abspath(argv[0])
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
OUTDIR = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.join(ROOT, "public", "characters")
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, os.environ.get("SRC_BLEND", "tanu_game.blend")))
rig = bpy.data.objects["tanu_rig"]
for n in ("tanu_eyeocclusion", "tanu_tearline"):
    if n in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
# every mesh is reduced to its share of the game budget (hair cards keep theirs: decimating cards tears them)
SHARE = {"tanu_body": int(os.environ.get("BODY_TRIS", "11000")), "tanu_turtleneck": 3000, "tanu_suit": 3000, "tanu_kneeboots": 1600}
for name, tgt in SHARE.items():
    o = bpy.data.objects.get(name)
    if o is None or name == "tanu_body":
        continue
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tgt:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        d = o.modifiers.new("dec", "DECIMATE")
        d.ratio = tgt / n
        bpy.ops.object.modifier_move_to_index(modifier="dec", index=0)
        bpy.ops.object.modifier_apply(modifier="dec")
body = bpy.data.objects["tanu_body"]
target = SHARE["tanu_body"]
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.context.view_layer.objects.active = body
m = body.modifiers.new("dec", "DECIMATE")
m.ratio = min(1.0, target / tris)
m.use_collapse_triangulate = True
bpy.ops.object.modifier_move_to_index(modifier="dec", index=0)
bpy.ops.object.modifier_apply(modifier="dec")
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
for im in bpy.data.images:
    # the face and the hair carry detail; tiling cloth, eyes and normal maps read fine at 512
    cap = 1024 if (im.name.startswith("tanu_face") or im.name.startswith("tanu_hair")) else 512
    if im.size[0] > cap and im.name != "Render Result":
        im.scale(cap, cap * im.size[1] // im.size[0])
    if not im.packed_file and im.has_data:
        try:
            im.pack()
        except Exception:
            pass
for mat in bpy.data.materials:
    if mat.name == "tanu_hair":
        try:
            mat.blend_method = "HASHED"
        except Exception:
            pass
# clips on NLA tracks, rest pose underneath
ad = rig.animation_data or rig.animation_data_create()
ad.action = None
for pb in rig.pose.bones:
    pb.matrix_basis.identity()
for name in ("idle", "walk", "jog", "reach"):
    act = bpy.data.actions[name]
    tr = ad.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    st.name = name
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
total = 0
for o in meshes:
    total += sum(len(p.vertices) - 2 for p in o.data.polygons)
for o in bpy.data.objects:
    o.select_set(o == rig or o in meshes)
os.makedirs(OUTDIR, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUTDIR, "tanu.glb"), export_format="GLB", use_selection=True, export_yup=True,
    export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
    export_image_format="JPEG", export_jpeg_quality=82, export_apply=False)
print("EXPORTED tanu tris", total, "meshes", [o.name for o in meshes])
