"""Check an exported character: import the GLB, list its clips, render one frame of each.

Run:  Blender --background --factory-startup --python tools/blender/avatar/check_clips.py -- <file.glb> <out folder>
"""
import bpy, sys, os, math
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
PATH, OUT = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=PATH)
sc = bpy.context.scene
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
print("ACTIONS", [(a.name, round(a.frame_range[1])) for a in bpy.data.actions])
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.8, 0.85, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.2
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); sc.collection.objects.link(cam); sc.camera = cam
cd.lens = 50; cam.location = (2.2, -3.6, 1.1); cam.rotation_euler = (Vector((0, 0, 0.9)) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.engine = "CYCLES"; sc.cycles.samples = 12; sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 360, 600
name = os.path.basename(PATH)[:-4]
for clip, fr in (("idle", 0.3), ("walk", 0.25), ("walk", 0.75), ("jog", 0.3), ("reach", 0.6)):
    act = bpy.data.actions[[a.name for a in bpy.data.actions if a.name.startswith(clip)][0]]
    rig.animation_data.action = act
    if hasattr(rig.animation_data, "action_slot") and act.slots:
        rig.animation_data.action_slot = act.slots[0]
    for t in rig.animation_data.nla_tracks: t.mute = True
    f = act.frame_range[0] + (act.frame_range[1] - act.frame_range[0]) * fr
    sc.frame_set(int(f))
    sc.render.filepath = os.path.join(OUT, f"{name}_{clip}_{int(fr*100)}.png")
    bpy.ops.render.render(write_still=True)
