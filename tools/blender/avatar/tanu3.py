"""Tanu, third model: the Fab "Cat Girl" body, face and hair kept as they are, dressed toward Sky's sheet.

Starts from <build>/tanu3_base.blend (cc_body.py). Where the model already matches Sky it stays:
her own face and skin, her side-parted wavy hair, the black leather suit's trousers and belt.
Where it doesn't:
  - top: the open leather top becomes Sky's black turtleneck (the fitted turtleneck garment over it),
  - boots: the leopard knee boots become black heeled ankle boots (the fitted boot garment),
  - hair colour: her brown becomes Sky's black roots fading to mahogany ends, keeping the cards' own detail,
  - hair motion: the cards are re-weighted onto Hair bone chains so hairsway.js and the render sim swing them.

Run:  tools/blender/avatar/bl.sh --python tools/blender/avatar/tanu3.py -- <build folder> <out folder>
Env:  SAMPLES, SHOTS (portrait shots: full,face,front,three), FRAME, NORENDER=1
Writes <build>/tanu3.blend (rest pose, clips) and <build>/tanu3_still.blend (posed).
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import fab_garments, fab_outfit, fab_hair, fab_cards

argv = sys.argv[sys.argv.index("--") + 1:]
BUILD, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
PACK = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(HERE))), "assets-src", "reference", "Hairline - Blender References")
bpy.ops.wm.open_mainfile(filepath=os.path.join(BUILD, "tanu3_base.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["tanu_rig"]
body = bpy.data.objects["tanu_body"]
eyes = bpy.data.objects["tanu_eye"]
suit = bpy.data.objects["tanu_suit"]
hair = bpy.data.objects["tanu_hair"]


def drop_faces(obj, test):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if test(f)], context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


# ---- boots: the model has no shins under its knee boots, so its own boots stay, in black leather
kb = bpy.data.objects["tanu_kneeboots"]
blk = fab_outfit.pack_material("tanu_boots", PACK, "leather", tint=(0.12, 0.12, 0.13), rough_scale=0.45, normal=0.5)
kb.data.materials.clear()
kb.data.materials.append(blk)
boots = [kb]
# ---- top: the turtleneck over the suit's open front
os.environ.setdefault("TN_TOP", "-0.045")
tn = fab_garments.wear(body, rig, "turtleneck")[0]
knit = fab_outfit.pack_material("tanu_turtleneck", PACK, "black-knit", tint=(0.42, 0.42, 0.45), rough_scale=1.1, normal=0.9)
tn.data.materials.clear()
tn.data.materials.append(knit)
# hair that falls inside the turtleneck's roll comes out over it
tw = np.array([(tn.matrix_world @ v.co)[:] for v in tn.data.vertices])
collar_top = float(tw[:, 2].max())
neck_c = Vector(tuple(tw[tw[:, 2] > collar_top - 0.04].mean(0)))
neck_r = float(np.median(np.hypot(tw[tw[:, 2] > collar_top - 0.04][:, 0] - neck_c.x, tw[tw[:, 2] > collar_top - 0.04][:, 1] - neck_c.y)))
hm, hmi = hair.matrix_world, hair.matrix_world.inverted()
pushed = 0
for v in hair.data.vertices:
    p = hm @ v.co
    if p.z < collar_top + 0.005:
        d = Vector((p.x - neck_c.x, p.y - neck_c.y, 0))
        r = neck_r + 0.012 + max(0.0, collar_top - p.z) * 0.15
        if d.length < r:
            d = d.normalized() if d.length > 1e-6 else Vector((0, 1, 0))
            p = Vector((neck_c.x + d.x * r, neck_c.y + d.y * r, p.z))
            v.co = hmi @ p
            pushed += 1
print(f"TANU3 {pushed} hair points brought out over the collar")
# skin and suit under the turtleneck and the boots never show: remove them so nothing pokes through
names = [g.name for g in body.vertex_groups]
UP = ("Bip01 Spine1", "Bip01 Spine2", "Bip01 L UpperArm", "Bip01 R UpperArm", "Bip01 L Forearm", "Bip01 R Forearm", "Bip01 L Clavicle", "Bip01 R Clavicle")
FOOT = ("Bip01 L Foot", "Bip01 R Foot", "Bip01 L Toe0", "Bip01 R Toe0")


def covered(obj):
    nm = [g.name for g in obj.vertex_groups]
    mw = obj.matrix_world
    out = set()
    for v in obj.data.vertices:
        w = {nm[g.group]: g.weight for g in v.groups}
        if sum(w.get(n, 0) for n in UP) > 0.6 or sum(w.get(n, 0) for n in FOOT) > 0.5:
            out.add(v.index)
    return out


for o in (body, suit):
    cov = covered(o)
    keep_mats = {i for i, m in enumerate(o.data.materials) if m and ("Head" in m.name or "Eyelash" in m.name or "Nails" in m.name)}
    drop_faces(o, lambda f, cov=cov, km=keep_mats: f.material_index not in km and all(v.index in cov for v in f.verts))
up_mi = [i for i, m in enumerate(suit.data.materials) if m and "upper" in m.name.lower()]
drop_faces(suit, lambda f: f.material_index in up_mi)          # the leather top goes; trousers and belt stay
waist = (rig.matrix_world @ rig.pose.bones["Bip01 Spine1"].head).z
drop_faces(suit, lambda f: min((suit.matrix_world @ v.co).z for v in f.verts) > waist + 0.05)   # and any collar left over

# ---- hair: Sky's colour, and Hair bone chains
zs = np.array([(hair.matrix_world @ v.co).z for v in hair.data.vertices])
top, bottom = float(zs.max()), float(np.percentile(zs, 1))
fab_cards.ROOT_SRGB = (20, 15, 14)
fab_cards.TIP_SRGB = (92, 36, 29)
# the cards' own texture carries the strand detail: set the gain from its brightness where it is opaque
for im in bpy.data.images:
    if im.name.startswith("Hair_Transparency_Diffuse"):
        px = np.asarray(im.pixels[:], np.float32).reshape(-1, 4)
        lin = np.where(px[:, :3] <= 0.04045, px[:, :3] / 12.92, ((px[:, :3] + 0.055) / 1.055) ** 2.4)
        lum = float((lin @ np.array([0.2126, 0.7152, 0.0722]))[px[:, 3] > 0.5].mean()) if (px[:, 3] > 0.5).any() else float((lin @ np.array([0.2126, 0.7152, 0.0722])).mean())
        fab_cards.GAIN = 0.65 / max(lum, 1e-3)
        print(f"TANU3 hair texture luminance {lum:.3f}, gain {fab_cards.GAIN:.1f}")
fab_cards.TINT_MODE = True
# in tint mode the attribute multiplies the cards' own colour, so it holds desired colour / the cards' mean colour
card = None
for im in bpy.data.images:
    if im.name.startswith("Hair_Transparency_Diffuse"):
        px = np.asarray(im.pixels[:], np.float32).reshape(-1, 4)
        lin_px = np.where(px[:, :3] <= 0.04045, px[:, :3] / 12.92, ((px[:, :3] + 0.055) / 1.055) ** 2.4)
        card = lin_px[px[:, 3] > 0.5].mean(0) if (px[:, 3] > 0.5).any() else lin_px.mean(0)


def _ratio_srgb(want_srgb):
    want = fab_cards._lin(want_srgb)
    r = np.clip(want / np.maximum(card, 1e-3), 0, 1)
    return tuple(int(round(x)) for x in (np.where(r <= 0.0031308, r * 12.92, 1.055 * r ** (1 / 2.4) - 0.055) * 255))


if card is not None:
    fab_cards.ROOT_SRGB = _ratio_srgb((40, 30, 27))
    fab_cards.TIP_SRGB = _ratio_srgb((96, 38, 30))
    print("TANU3 card colour", np.round(card, 3), "tints", fab_cards.ROOT_SRGB, fab_cards.TIP_SRGB)
# recolour() measures heights in the object's own space: give it those
lz = np.array([v.co.z for v in hair.data.vertices])
fab_cards.recolour(hair, float(lz.max()), float(lz.max() - np.percentile(lz, 1)))
head_obj = fab_hair.Head(body, eyes)
chs = fab_hair.chains(head_obj, rig, body.matrix_world)
chain_names = fab_hair.add_bones(rig, body, chs)
azs = np.array([a for a, _ in chs]) % (2 * math.pi)
for g in list(hair.vertex_groups):
    hair.vertex_groups.remove(g)
hg = hair.vertex_groups.new(name="Bip01 Head")
groups = {n: hair.vertex_groups.new(name=n) for row in chain_names for n in row}
ltop, llen = float(lz.max()), float(lz.max() - np.percentile(lz, 1))
for v in hair.data.vertices:
    d = Vector(v.co) - head_obj.c
    a = math.atan2(d.x, -d.y) % (2 * math.pi)
    t = min(1.0, max(0.0, (ltop - v.co.z) / llen))
    diff = np.abs(azs - a)
    diff = np.minimum(diff, 2 * math.pi - diff)
    near = np.argsort(diff)[:2]
    wa = 1.0 / np.maximum(diff[near], 0.05)
    wa /= wa.sum()
    root_w = max(0.0, 1.0 - t / 0.30)
    hg.add([v.index], max(root_w, 1e-3), "REPLACE")
    pos = min(t * fab_hair.CHAIN_BONES, fab_hair.CHAIN_BONES - 1e-3)
    j, f = int(pos), pos - int(pos)
    for ci, w in zip(near, wa):
        for jj, ww in ((j, 1 - f), (min(j + 1, fab_hair.CHAIN_BONES - 1), f)):
            val = (1 - root_w) * w * ww
            if val > 1e-3:
                groups[chain_names[ci][jj]].add([v.index], val, "ADD")
print(f"TANU3 dressed: ankle boots, turtleneck, suit trousers; hair recoloured on {len(chs)} chains")

bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu3.blend"), copy=True)

# ---- still: one idle frame held as a plain pose
idle = bpy.data.actions["idle"]
rig.animation_data_create()
rig.animation_data.action = idle
if hasattr(rig.animation_data, "action_slot") and idle.slots:
    rig.animation_data.action_slot = idle.slots[0]
scene.frame_set(int(os.environ.get("FRAME", "60")))
basis = {pb.name: pb.matrix_basis.copy() for pb in rig.pose.bones}
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.matrix_basis = basis[pb.name]
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "tanu3_still.blend"), copy=True)
if not os.environ.get("NORENDER"):
    import portrait
    head = rig.matrix_world @ rig.pose.bones["Bip01 Head"].head
    portrait.shoot(scene, head, 1.70, OUT, "Tanu", int(os.environ.get("SAMPLES", "96")),
                   shots=tuple(os.environ.get("SHOTS", "full,face,three").split(",")))
