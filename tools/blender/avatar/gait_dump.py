"""Dump clips as world-space joint rotations and positions, for tools/glb/set_clips.py to write into a character's GLB.

The rotation of each bone is stored as the turn from its rest pose, in world space, so the file is free of Blender's
bone-axis conventions: set_clips.py rebuilds each glTF node's local rotation from it and the GLB's own rest pose.
As a module: dump(arm, action, fps) -> dict. As a script, it dumps clips already in a GLB (used to test the round trip):

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/gait_dump.py -- <character.glb> <out.json> walk,jog [fps]
"""
import bpy, sys, json


def use_action(arm, action):
    ad = arm.animation_data or arm.animation_data_create()
    for t in ad.nla_tracks:
        t.mute = True
    ad.action = action
    if hasattr(ad, "action_slot") and getattr(action, "slots", None):
        ad.action_slot = action.slots[0]


def dump(arm, action, fps=30, scene_fps=None, frames=None):
    """Sample an action at fps from its first frame. frames: how many samples (default: its whole length, both ends)."""
    sc = bpy.context.scene
    scene_fps = scene_fps or sc.render.fps / sc.render.fps_base
    use_action(arm, action)
    f0, f1 = action.frame_range
    dur = (f1 - f0) / scene_fps
    n = frames or int(round(dur * fps)) + 1
    W = arm.matrix_world
    rest = {pb.name: (W @ pb.bone.matrix_local) for pb in arm.pose.bones}
    out = {"dur": dur, "n": n, "fps": fps, "bones": {pb.name: {"q": [], "p": []} for pb in arm.pose.bones}}
    for k in range(n):
        f = f0 + k / fps * scene_fps
        sc.frame_set(int(f), subframe=f - int(f))
        for pb in arm.pose.bones:
            M = W @ pb.matrix
            R = rest[pb.name]
            d = (M.to_3x3().normalized() @ R.to_3x3().normalized().inverted()).to_quaternion()
            b = out["bones"][pb.name]
            b["q"].append([round(v, 7) for v in (d.w, d.x, d.y, d.z)])
            b["p"].append([round(v, 6) for v in M.translation])
    return out


if __name__ == "__main__" and "--" in sys.argv:
    argv = sys.argv[sys.argv.index("--") + 1:]
    path, out, names = argv[0], argv[1], argv[2].split(",")
    fps = int(argv[3]) if len(argv) > 3 else 30
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path, guess_original_bind_pose=False)
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    clips = {}
    for name in names:
        act = next((a for a in bpy.data.actions if a.name == name or a.name.startswith(name + "_") or a.name.split(".")[0] == name), None)
        if act is None:
            print("NO ACTION", name, [a.name for a in bpy.data.actions]); continue
        clips[name] = dump(arm, act, fps)
        print("DUMPED", name, act.name, clips[name]["n"], round(clips[name]["dur"], 4))
    json.dump({"basis": "blender-world", "clips": clips}, open(out, "w"))
