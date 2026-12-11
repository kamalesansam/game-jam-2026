"""Tanu, second approach: the Fab body with its own detail maps, modelled clothes, real hair cards.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/tanu_v2.py -- <build folder> <out folder>
Env:  SAMPLES, SHOTS=full,face,three, STAGE=portrait|noir, FRAME (idle frame for the still)
"""
import bpy, sys, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
TEX = os.path.join(ROOT, "assets-src", "fab", "noedge-female", "textures", "textures", "maya file", "maya file", "Base_Body")
import fab_skin

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "tanu_base.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["tanu_rig"]
body = bpy.data.objects["tanu_body"]
eyes = bpy.data.objects["tanu_eye"]
for n in ("tanu_teeth", "tanu_tongue"):
    if n in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
fab_skin.dress_skin(body, eyes, TEX)
STEPS = os.environ.get("STEPS", "skin").split(",")
coat = None
if "outfit" in STEPS:
    import fab_cloth
    coat, belt = fab_cloth.dress(body, rig)
if "garments" in STEPS:
    # real garment models for the turtleneck and the boots, trousers on the body, a cut-and-draped coat
    import fab_garments, fab_coat, fab_outfit
    info = fab_outfit.redress_body(body, fab_coat.PACK, parts=("trousers",))
    coat, belt = fab_coat.make(body, rig)          # cut from the body's shape before the covered skin goes
    tn = fab_garments.wear(body, rig, "turtleneck")
    boots = fab_garments.wear(body, rig, "boots")
    knit = fab_outfit.pack_material("tanu_turtleneck", fab_coat.PACK, "black-knit", tint=(0.5, 0.5, 0.53), rough_scale=1.1, normal=0.8)
    suede = fab_outfit.pack_material("tanu_boots", fab_coat.PACK, "leather", tint=(0.16, 0.16, 0.17), rough_scale=0.55, normal=0.5)
    for o, m in [(tn[0], knit)] + [(b, suede) for b in boots]:
        o.data.materials.clear()
        o.data.materials.append(m)
        if not o.data.uv_layers:
            o.data.uv_layers.new()
    # skin under the turtleneck and the boots never shows: remove it so it can't poke through
    import bmesh
    names = [g.name for g in body.vertex_groups]
    covered = set()
    for v in body.data.vertices:
        w = {names[g.group]: g.weight for g in v.groups}
        up = sum(w.get(n, 0) for n in ("Bip01 Spine1", "Bip01 Spine2", "Bip01 L UpperArm", "Bip01 R UpperArm", "Bip01 L Forearm", "Bip01 R Forearm", "Bip01 L Clavicle", "Bip01 R Clavicle"))
        foot = sum(w.get(n, 0) for n in ("Bip01 L Foot", "Bip01 R Foot", "Bip01 L Toe0", "Bip01 R Toe0"))
        if up > 0.6 or foot > 0.6:
            covered.add(v.index)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.index in covered for v in f.verts)], context="FACES")
    bm.to_mesh(body.data)
    bm.free()
if "hair" in STEPS:
    import fab_cards
    fab_cards.add_hair(body, rig, eyes, BUILD)
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
for im in bpy.data.images:
    cap = 2048 if (im.name.startswith("tanu_face") or "Head_Normal" in im.name) else 1024
    if im.size[0] > cap and im.name != "Render Result":
        im.scale(cap, cap)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu2.blend"), copy=True)
idle = bpy.data.actions["idle"]
rig.animation_data_create()
rig.animation_data.action = idle
if hasattr(rig.animation_data, "action_slot") and idle.slots:
    rig.animation_data.action_slot = idle.slots[0]
scene.frame_set(int(os.environ.get("FRAME", "60")))
if coat is not None and not os.environ.get("NODRAPE"):
    pose = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
    rig.animation_data.action = None
    import fab_cloth
    fab_cloth.drape(scene, rig, body, coat, pose)
head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
shots = tuple(os.environ.get("SHOTS", "full,face,three").split(","))
if os.environ.get("STAGE", "portrait") == "portrait":
    import portrait
    portrait.shoot(scene, head, 1.72, OUT, "Tanu", int(os.environ.get("SAMPLES", "96")), shots=shots)
else:
    from charlook import stage
    stage(scene, Vector((0, 0, 0)), Vector((0, -1, 0)), Vector((1, 0, 0)), head + Vector((0, -0.03, 0.08)), 1.72, OUT, "Tanu",
          int(os.environ.get("SAMPLES", "96")), shots=shots, key=0.3, look="AgX - Punchy")
