"""Render any exported character GLB on the neutral portrait stage, in a still pose from its idle clip.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/glb_portrait.py -- <file.glb> <out folder> <Name>
Env:  SAMPLES, SHOTS (full,face,front,three), FRAME (idle frame)
"""
import bpy, sys, os
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import portrait
argv = sys.argv[sys.argv.index("--") + 1:]
PATH, OUT, NAME = os.path.abspath(argv[0]), os.path.abspath(argv[1]), argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=PATH)
scene = bpy.context.scene
rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
ad = rig.animation_data or rig.animation_data_create()
for t in ad.nla_tracks:
    t.mute = True
idle = [a for a in bpy.data.actions if a.name.startswith("idle")][0]
ad.action = idle
if hasattr(ad, "action_slot") and idle.slots:
    ad.action_slot = idle.slots[0]
scene.frame_set(int(os.environ.get("FRAME", "60")))
# glTF characters face +Z, which Blender's importer turns into -Y: the portrait stage expects -Y
head = [b for b in rig.pose.bones if b.name.replace("_", " ").endswith("Head")][0]
h = rig.matrix_world @ head.head
pts = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == "MESH" for v in o.data.vertices]
height = max(p.z for p in pts) - min(p.z for p in pts)
portrait.shoot(scene, h, height, OUT, NAME, int(os.environ.get("SAMPLES", "64")), shots=tuple(os.environ.get("SHOTS", "full,face,three").split(",")))
