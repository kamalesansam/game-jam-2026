"""Tanu's outfit as garments: close-fitting pieces on the body, and a trench coat that is draped by cloth simulation.

- Turtleneck, trousers and ankle boots: the body's own surface re-dressed (fab_outfit.redress_body), so they can
  never cut through skin; the trousers are cut straight and a little loose below the knee.
- Coat: one garment mesh (shoulders and sleeves, an A-line skirt from the belt to the knee open at the front,
  a turned collar) and a leather belt. It follows the skeleton, and for stills it is draped: the skeleton
  moves from its rest pose into the still pose over 24 frames while Blender's cloth solver lets the coat
  fall, fold and settle on the body (pinned at the shoulders and collar, free below the belt).

Library use:
  coat = fab_cloth.dress(body, rig)                  # in the rest pose, before the still pose
  fab_cloth.drape(scene, rig, body, coat, pose)      # pose: {bone: matrix_basis} of the still; ends on the draped frame
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix

import fab_outfit

HERE = os.path.dirname(os.path.abspath(__file__))
PACK = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(HERE))), "assets-src", "reference", "Hairline - Blender References")


def dress(body, rig, log=print):
    info = fab_outfit.redress_body(body, PACK, log=log)
    shell = fab_outfit.coat_shell(body, rig, PACK, info, log=log)
    skirt, center, z_belt = fab_outfit.coat_skirt(body, rig, info, log=log)
    belt, collar = fab_outfit.belt_and_collar(body, info, center, z_belt, log=log)
    coat_mat = fab_outfit.pack_material("tanu_coat", PACK, "slate-coat", tint=(0.20, 0.19, 0.19), rough_scale=0.95, normal=1.0)
    leather = fab_outfit.pack_material("tanu_belt", PACK, "leather", tint=(0.3, 0.3, 0.32), rough_scale=0.55, normal=0.4)
    # one coat garment: shell + skirt + collar; the pin group holds the shoulders and collar to the skeleton
    for o in (skirt, collar):
        for n in [g.name for g in shell.vertex_groups]:
            if n not in o.vertex_groups:
                o.vertex_groups.new(name=n)
    pin = {}
    for o, w in ((shell, None), (skirt, 0.0), (collar, 1.0)):
        g = o.vertex_groups.new(name="pin")
        if w is None:
            for v in o.data.vertices:
                # the upper body holds; the shell's lowest band (at the belt) is half free so the skirt can hang
                h = max(0.0, min(1.0, (v.co.z - z_belt) / 0.10))
                g.add([v.index], 0.6 + 0.4 * h, "REPLACE")
        else:
            for v in o.data.vertices:
                top = max(0.0, min(1.0, (v.co.z - (z_belt - 0.03)) / 0.03))
                g.add([v.index], max(w, top), "REPLACE")
    # the skirt's own bone weights stay (pelvis and thighs); the collar follows the upper spine
    collar.vertex_groups["Bip01 Spine2"].add(list(range(len(collar.data.vertices))), 1.0, "REPLACE")
    for o in (shell, skirt, collar):
        o.data.materials.clear()
        o.data.materials.append(coat_mat)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (shell, skirt, collar):
        o.select_set(True)
    bpy.context.view_layer.objects.active = shell
    bpy.ops.object.join()
    coat = shell
    coat.name = "tanu_coat"
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    belt.data.materials.clear()
    belt.data.materials.append(leather)
    belt.vertex_groups.new(name="Bip01 Pelvis").add(list(range(len(belt.data.vertices))), 1.0, "REPLACE")
    for o in (coat, belt):
        o.parent = rig
        o.matrix_parent_inverse = body.matrix_parent_inverse.copy()
        o.matrix_basis = body.matrix_basis.copy()
        if not any(m.type == "ARMATURE" for m in o.modifiers):
            m = o.modifiers.new("Armature", "ARMATURE")
            m.object = rig
        for p in o.data.polygons:
            p.use_smooth = True
    log(f"CLOTH coat garment {len(coat.data.polygons)} faces")
    return coat, belt


def drape(scene, rig, body, coat, pose, frames=40, log=print):
    """Cloth-simulate the coat while the skeleton goes from rest into the still pose; leaves the scene on the
    last frame with the draped coat showing."""
    # the body is what the coat lands on
    col = body.modifiers.new("Collision", "COLLISION")
    body.collision.thickness_outer = 0.006
    body.collision.cloth_friction = 6.0
    cl = coat.modifiers.new("Cloth", "CLOTH")
    s = cl.settings
    s.quality = 8
    s.mass = 0.45                    # heavy cotton gabardine
    s.tension_stiffness = 40
    s.compression_stiffness = 40
    s.shear_stiffness = 20
    s.bending_stiffness = 6
    s.air_damping = 1.5
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 1.0
    if "gather" in coat.vertex_groups:
        s.vertex_group_shrink = "gather"     # the belt pulls the cloth in at the waist
        s.shrink_min = 0.22
    cc = cl.collision_settings
    cc.distance_min = 0.006
    cc.use_self_collision = True
    cc.self_distance_min = 0.004
    cl.point_cache.frame_start = 1
    cl.point_cache.frame_end = frames
    sol = coat.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.004
    sol.offset = 1.0
    # skeleton: rest at frame 1, still pose from frame 24 on
    ad = rig.animation_data or rig.animation_data_create()
    ad.action = None
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.matrix_basis = Matrix.Identity(4)
        pb.keyframe_insert("rotation_quaternion", frame=1)
        pb.keyframe_insert("location", frame=1)
    for pb in rig.pose.bones:
        pb.matrix_basis = pose.get(pb.name, Matrix.Identity(4))
        pb.keyframe_insert("rotation_quaternion", frame=24)
        pb.keyframe_insert("location", frame=24)
    loc0 = rig.location.copy()
    scene.frame_start, scene.frame_end = 1, frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    log(f"CLOTH draped over {frames} frames")
