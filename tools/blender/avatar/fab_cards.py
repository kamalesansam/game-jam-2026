"""Tanu's hair: real hair cards, styled toward Sky's sheet, on swinging bone chains.

Source cards: the shoulder-length hair of "Alina Ip, realistic Asian woman (Animated)" by Jungle Jim on
Sketchfab (CC BY), a Character Creator hair made for the same base head as the Fab body, with 1K alpha,
colour and roughness maps. Its fringe piece is left out (Sky wears a centre parting with no fringe).

Styled here:
  - fitted to Tanu's head by the head bone and the skull's size,
  - lengthened a little and given Sky's loose waves (a sideways swing that grows toward the tips, varied per card),
  - recoloured: black roots turning mahogany-auburn from about ear level, as on the sheet,
  - skinned to the Hair bone chains from fab_hair (root on the head, the rest along the nearest chains), so
    fab_hair_sim.py and src/engine/hairsway.js swing it.

Library use:  fab_cards.add_hair(body, rig, eyes, build_dir) -> [hair objects]
"""
import bpy, os, math
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
ALINA = os.path.join(ROOT, "assets-src", "sketchfab", "people", "alina_ip_realistic_asian_woman_animated.glb")
ROOT_SRGB = (22, 17, 16)
TIP_SRGB = (92, 36, 29)
TINT_MODE = False
GAIN = 55.0         # the card texture is dark (mean linear luminance about 0.009 where opaque): times GAIN plus 0.35 is about 1


def _lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def import_cards():
    """Alina's hair and skull cap, in world space at her rest pose, plus her head bone's world position."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ALINA)
    new = set(bpy.data.objects) - before
    rig = [o for o in new if o.type == "ARMATURE"][0]
    if rig.animation_data:
        rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    head_bone = [b for b in rig.data.bones if b.name.lower().endswith("head") or "head" in b.name.lower() and "end" not in b.name.lower()]
    hb = sorted(head_bone, key=lambda b: len(b.name))[0]
    head = rig.matrix_world @ hb.head_local
    keep = []
    dg = bpy.context.evaluated_depsgraph_get()
    for o in new:
        if o.type != "MESH":
            continue
        mats = [m.name for m in o.data.materials if m]
        if any(n.startswith("Hair_MAT") or n.startswith("Skullcap") for n in mats) and not any(n.startswith("Hair_Transparency") for n in mats):
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
            me.transform(o.matrix_world)
            n = bpy.data.objects.new("tanu_" + ("scalp" if any(x.startswith("Skullcap") for x in mats) else "hair"), me)
            bpy.context.scene.collection.objects.link(n)
            keep.append(n)
    # the Alina body tells us her skull's size
    skull = None
    for o in new:
        if o.type == "MESH" and any(m and m.name.startswith("Std_Skin_Head") for m in o.data.materials):
            ev = o.evaluated_get(dg)
            pts = np.array([(o.matrix_world @ v.co)[:] for v in ev.data.vertices])
            top = pts[:, 2].max()
            sk = pts[pts[:, 2] > top - 0.12]
            skull = (Vector(((sk[:, 0].min() + sk[:, 0].max()) / 2, (sk[:, 1].min() + sk[:, 1].max()) / 2, top)),
                     Vector(((sk[:, 0].max() - sk[:, 0].min()), (sk[:, 1].max() - sk[:, 1].min()), 0.12)))
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return keep, head, skull


def tanu_skull(body):
    me = body.data
    co = np.array([v.co[:] for v in me.vertices])
    mw = np.array(body.matrix_world)
    w = co @ mw[:3, :3].T + mw[:3, 3]
    top = w[:, 2].max()
    sk = w[(w[:, 2] > top - 0.12) & (np.abs(w[:, 0]) < 0.2)]
    return (Vector(((sk[:, 0].min() + sk[:, 0].max()) / 2, (sk[:, 1].min() + sk[:, 1].max()) / 2, top)),
            Vector(((sk[:, 0].max() - sk[:, 0].min()), (sk[:, 1].max() - sk[:, 1].min()), 0.12)))


def fit(objs, src, dst):
    """Move and scale the cards from Alina's skull onto Tanu's: top to top, per-axis size, a little air."""
    (sc, ss), (dc, ds) = src, dst
    k = Vector((ds.x / ss.x, ds.y / ss.y, (ds.x / ss.x + ds.y / ss.y) / 2)) * 1.02
    M = Matrix.Translation(dc) @ Matrix.Diagonal((k.x, k.y, k.z, 1.0)) @ Matrix.Translation(-sc)
    for o in objs:
        o.data.transform(M)


def wave(hair, center, top, length, amp=0.016, seed=3):
    """Loose waves: each card (connected piece) swings sideways along its length, more toward the tips."""
    import bmesh
    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bm.verts.ensure_lookup_table()
    # connected pieces
    seen = set()
    pieces = []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, comp = [v], []
        seen.add(v.index)
        while stack:
            a = stack.pop()
            comp.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
        pieces.append(comp)
    for comp in pieces:
        ph = rng.uniform(0, 6.28)
        fr = rng.uniform(24, 34)          # radians per metre of drop: a wave every 18 to 26 cm
        a_ = amp * rng.uniform(0.7, 1.3)
        for v in comp:
            drop = max(0.0, top - v.co.z)
            t = min(1.0, drop / max(length, 1e-3))
            d = Vector((v.co.x - center.x, v.co.y - center.y, 0))
            if d.length < 1e-6:
                continue
            out = d.normalized()
            side = Vector((-out.y, out.x, 0))
            s = a_ * max(0.0, t - 0.25) / 0.75
            v.co += side * s * math.sin(drop * fr + ph) + out * s * 0.6 * (0.5 + 0.5 * math.cos(drop * fr + ph))
    bm.to_mesh(hair.data)
    bm.free()


def recolour(hair, top, length):
    """Root-to-tip colour as a vertex attribute, multiplied into the card texture's own shading."""
    me = hair.data
    a = me.color_attributes.new("ombre", "FLOAT_COLOR", "POINT")
    r, t_ = _lin(ROOT_SRGB), _lin(TIP_SRGB)
    for v in me.vertices:
        t = min(1.0, max(0.0, (top - v.co.z) / max(length, 1e-3)))
        k = min(1.0, max(0.0, (t - 0.28) / 0.5)) ** 1.2
        c = r * (1 - k) + t_ * k
        a.data[v.index].color = (*c, 1.0)
    for m in me.materials:
        if not m or not m.use_nodes:
            continue
        nt = m.node_tree
        b = [n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"][0]
        att = nt.nodes.new("ShaderNodeAttribute")
        att.attribute_name = "ombre"
        src = b.inputs["Base Color"].links[0].from_socket if b.inputs["Base Color"].links else None
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        A = [x for x in mix.inputs if x.name == "A" and x.type == "RGBA"][0]
        B = [x for x in mix.inputs if x.name == "B" and x.type == "RGBA"][0]
        R = [x for x in mix.outputs if x.name == "Result" and x.type == "RGBA"][0]
        # the card texture's luminance carries strand detail; the attribute carries Sky's colour
        if TINT_MODE and src:
            # keep the cards' own colour and strand detail; the attribute (normalised to the card's own colour)
            # shifts it from Sky's near-black roots to her mahogany ends
            nt.links.new(src, A)
            nt.links.new(att.outputs["Color"], B)
            nt.links.new(R, b.inputs["Base Color"])
            for l in list(b.inputs["Roughness"].links):
                nt.links.remove(l)
            b.inputs["Roughness"].default_value = 0.55
            for k in ("Specular IOR Level", "Coat Weight", "Sheen Weight"):
                if k in b.inputs:
                    for l in list(b.inputs[k].links):
                        nt.links.remove(l)
                    b.inputs[k].default_value = 0.12 if k == "Specular IOR Level" else 0.0
            continue
        bw = nt.nodes.new("ShaderNodeRGBToBW")
        if src:
            nt.links.new(src, bw.inputs[0])
        gain = nt.nodes.new("ShaderNodeMath")
        gain.operation = "MULTIPLY"
        gain.operation = "MULTIPLY_ADD"          # strand light and dark around 1, from the card's own luminance
        gain.inputs[1].default_value = GAIN
        gain.inputs[2].default_value = 0.35
        nt.links.new(bw.outputs[0], gain.inputs[0])
        nt.links.new(gain.outputs[0], A)
        nt.links.new(att.outputs["Color"], B)
        nt.links.new(R, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.46
        if "Specular IOR Level" in b.inputs:
            b.inputs["Specular IOR Level"].default_value = 0.22
        try:
            m.surface_render_method = "DITHERED"
        except Exception:
            pass


def add_hair(body, rig, eyes, build_dir, log=print):
    import fab_hair
    objs, head, src = import_cards()
    dst = tanu_skull(body)
    fit(objs, src, dst)
    hair = [o for o in objs if o.name.startswith("tanu_hair")][0]
    top = dst[0].z
    zs = np.array([v.co.z for v in hair.data.vertices])
    length = float(top - np.percentile(zs, 1))
    center = Vector((dst[0].x, dst[0].y, 0))
    # Sky's hair rests on the shoulders: lift anything longer up to the shoulder line, compressing the tips
    lim = 0.36
    for v in hair.data.vertices:
        drop = top - v.co.z
        if drop > lim * 0.8:
            v.co.z = top - (lim * 0.8 + (drop - lim * 0.8) * (lim * 0.2) / max(length - lim * 0.8, 1e-3))
    length = lim
    wave(hair, center, top, length, amp=0.06)
    recolour(hair, top, length)
    # bone chains, and weights from each vertex's drop and direction round the head
    head_obj = fab_hair.Head(body, eyes)
    chs = fab_hair.chains(head_obj, rig, body.matrix_world)
    names = fab_hair.add_bones(rig, body, chs)
    to_body = body.matrix_world.inverted()
    azs = np.array([a for a, _ in chs]) % (2 * math.pi)
    groups = {}
    hg = hair.vertex_groups.new(name="Bip01 Head")
    for row in names:
        for n in row:
            groups[n] = hair.vertex_groups.new(name=n)
    for v in hair.data.vertices:
        p = to_body @ v.co
        d = p - head_obj.c
        a = math.atan2(d.x, -d.y) % (2 * math.pi)
        t = min(1.0, max(0.0, (top - v.co.z) / length))
        diff = np.abs(azs - a)
        diff = np.minimum(diff, 2 * math.pi - diff)
        near = np.argsort(diff)[:2]
        wa = 1.0 / np.maximum(diff[near], 0.05)
        wa /= wa.sum()
        root_w = max(0.0, 1.0 - t / 0.30)
        hg.add([v.index], max(root_w, 1e-3), "REPLACE")
        pos = min(t * fab_hair.CHAIN_BONES, fab_hair.CHAIN_BONES - 1e-3)
        j = int(pos)
        f = pos - j
        for ci, w in zip(near, wa):
            for jj, ww in ((j, 1 - f), (min(j + 1, fab_hair.CHAIN_BONES - 1), f)):
                val = (1 - root_w) * w * ww
                if val > 1e-3:
                    groups[names[ci][jj]].add([v.index], val, "ADD")
    out = []
    for o in objs:
        o.data.transform(body.matrix_world.inverted())     # into the body's own coordinates
        if o is not hair:
            o.vertex_groups.new(name="Bip01 Head").add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
        o.parent = rig
        o.matrix_parent_inverse = body.matrix_parent_inverse.copy()
        o.matrix_basis = body.matrix_basis.copy()
        mod = o.modifiers.new("Armature", "ARMATURE")
        mod.object = rig
        out.append(o)
    log(f"CARDS hair {len(hair.data.polygons)} faces fitted (skull scale {dst[1].x / src[1].x:.3f}), length {length:.3f} m, {len(chs)} chains")
    return out
