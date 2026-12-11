"""Tanu, step 2: skin and face from Sky's sheet over the Fab body's own detail maps.

The free Fab body ships real 4K normal and roughness maps, but its colour maps are 128 px placeholders. Here the
face colour comes from Sky's front sheet, projected straight on and lined up by the eyes, then baked into the
head's own UV tile; the rest of the skin takes the tone measured on her cheek. Materials are plain Principled
BSDF so they survive the glTF export.

Library use (from fab_tanu.py):  fab_look.dress_skin(body, eyes, sheet_png)
"""
import bpy, bmesh
import numpy as np

def _mix_sock(node, kind, name):
    """The colour socket of a Mix node set to RGBA (its float and vector sockets share the same names)."""
    socks = node.inputs if kind == "in" else node.outputs
    return [x for x in socks if x.name == name and x.type == "RGBA"][0]


# Sky's front sheet: centres of her eyes (character's right eye, then left eye), and a cheek pixel for the tone
SKY_EYES = ((266.25, 176.9), (296.25, 176.9))
SKIN_PX = (282, 196)
# the part of the sheet that is face (brows to chin, cheek to cheek), as an ellipse in sheet pixels: centre, radii.
# Outside it the sheet shows hair falling over the cheeks and the turtleneck, so the skin tone is used there.
FACE_ELLIPSE = ((281.0, 192.0), (21.0, 33.0))


def _srgb_to_lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _sheet_px(img, xy):
    """Mean sRGB colour of a 5x5 patch of an image, (x, y) in image pixels from the top left."""
    W, H = img.size
    px = np.asarray(img.pixels[:]).reshape(H, W, 4)
    x, y = xy
    patch = px[H - 1 - y - 2:H - 1 - y + 3, x - 2:x + 3, :3]
    return patch.reshape(-1, 3).mean(0)


def _image(prefix):
    for im in bpy.data.images:
        if im.name.startswith(prefix):
            return im
    return None


def _select_only(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def project_face(body, eyes_obj, sheet_path, size=2048, log=print):
    """Bake the sheet's face onto the head tile (UV 0..1) of body, with the rest posed exactly as now."""
    scene = bpy.context.scene
    mw = eyes_obj.matrix_world
    pts = np.array([(mw @ v.co)[:] for v in eyes_obj.data.vertices])
    eL, eR = pts[pts[:, 0] > 0].mean(0), pts[pts[:, 0] < 0].mean(0)
    sheet = bpy.data.images.load(sheet_path, check_existing=True)
    W, H = sheet.size
    (uR, vR), (uL, vL) = SKY_EYES
    ppm = (uL - uR) / (eL[0] - eR[0])
    u0 = 0.5 * (uL + uR) - ppm * 0.5 * (eL[0] + eR[0])
    zc, vc = 0.5 * (eL[2] + eR[2]), 0.5 * (vL + vR)
    raw = _sheet_px(sheet, SKIN_PX)
    raw = raw.mean() + (raw - raw.mean()) * 0.85          # the sheet's warm studio light, toned down a little
    skin = _srgb_to_lin(raw)
    log(f"LOOK face projection {ppm:.1f} sheet px per metre, eyes at z {zc:.3f}, skin {np.round(skin, 3)}")

    # a world-space copy of the head tile only, so the bake touches nothing else
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    me.transform(body.matrix_world)
    head = bpy.data.objects.new("face_bake", me)
    scene.collection.objects.link(head)
    hmi = [i for i, m in enumerate(me.materials) if m and m.name.startswith("Skin_Head")][0]
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != hmi], context="FACES")
    bm.to_mesh(me)
    bm.free()
    me.materials.clear()
    m = bpy.data.materials.new("face_proj")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    tc = N("ShaderNodeTexCoord")
    sep = N("ShaderNodeSeparateXYZ")
    L(tc.outputs["Object"], sep.inputs[0])

    def madd(sock, a, b):
        n = N("ShaderNodeMath")
        n.operation = "MULTIPLY_ADD"
        L(sock, n.inputs[0])
        n.inputs[1].default_value, n.inputs[2].default_value = a, b
        return n.outputs[0]

    # sheet u from x; sheet rows run downward while image v runs upward
    u = madd(sep.outputs["X"], ppm / W, u0 / W)
    v = madd(sep.outputs["Z"], ppm / H, 1.0 - (vc + 0.5) / H - zc * ppm / H)
    comb = N("ShaderNodeCombineXYZ")
    L(u, comb.inputs[0])
    L(v, comb.inputs[1])
    sh = N("ShaderNodeTexImage")
    sh.image = sheet
    sh.interpolation = "Cubic"
    sh.extension = "EXTEND"
    L(comb.outputs[0], sh.inputs[0])
    geo = N("ShaderNodeNewGeometry")
    nsep = N("ShaderNodeSeparateXYZ")
    L(geo.outputs["Normal"], nsep.inputs[0])
    facing = N("ShaderNodeMapRange")          # 0 where the surface turns away from the sheet's camera, 1 facing it
    facing.inputs["From Min"].default_value, facing.inputs["From Max"].default_value = -0.30, -0.70
    L(nsep.outputs["Y"], facing.inputs["Value"])
    (ex, ey), (rx, ry) = FACE_ELLIPSE
    # ellipse test in sheet pixels: ((x-ex)/rx)^2 + ((y-ey)/ry)^2, with x = u*W and y = H*(1-v) - 0.5
    dx = madd(u, W / rx, -ex / rx)
    dy = madd(v, -H / ry, (H - 0.5 - ey) / ry)
    def sq(sock):
        n = N("ShaderNodeMath")
        n.operation = "POWER"
        L(sock, n.inputs[0])
        n.inputs[1].default_value = 2.0
        return n.outputs[0]
    r2 = N("ShaderNodeMath")
    L(sq(dx), r2.inputs[0])
    L(sq(dy), r2.inputs[1])
    inside = N("ShaderNodeMapRange")
    inside.inputs["From Min"].default_value, inside.inputs["From Max"].default_value = 1.0, 0.55
    L(r2.outputs[0], inside.inputs["Value"])
    both = N("ShaderNodeMath")
    both.operation = "MULTIPLY"
    L(inside.outputs[0], both.inputs[0])
    L(facing.outputs[0], both.inputs[1])
    mix = N("ShaderNodeMix")
    mix.data_type = "RGBA"
    L(both.outputs[0], mix.inputs["Factor"])
    _mix_sock(mix, "in", "A").default_value = (*skin, 1)
    L(sh.outputs["Color"], _mix_sock(mix, "in", "B"))
    em = N("ShaderNodeEmission")
    L(_mix_sock(mix, "out", "Result"), em.inputs["Color"])
    out = N("ShaderNodeOutputMaterial")
    L(em.outputs[0], out.inputs["Surface"])
    img = bpy.data.images.new("tanu_face_base", size, size, alpha=False)
    bn = N("ShaderNodeTexImage")
    bn.image = img
    nt.nodes.active = bn
    me.materials.append(m)
    _select_only(head)
    prev = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.bake.margin = 16
    bpy.ops.object.bake(type="EMIT")
    scene.render.engine = prev
    bpy.data.objects.remove(head, do_unlink=True)
    bpy.data.materials.remove(m)
    img.pack()
    return img, tuple(skin)


def skin_material(name, base, normal_img, rough_img, sss=0.06):
    """Principled skin: base is an image or an RGB tuple; the Fab body's own normal and roughness maps on top."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    N, L = nt.nodes.new, nt.links.new
    if isinstance(base, bpy.types.Image):
        t = N("ShaderNodeTexImage")
        t.image = base
        L(t.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*base, 1)
    if normal_img is not None:
        t = N("ShaderNodeTexImage")
        t.image = normal_img
        t.image.colorspace_settings.name = "Non-Color"
        nm = N("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.8
        L(t.outputs["Color"], nm.inputs["Color"])
        L(nm.outputs["Normal"], b.inputs["Normal"])
    if rough_img is not None:
        t = N("ShaderNodeTexImage")
        t.image = rough_img
        t.image.colorspace_settings.name = "Non-Color"
        mr = N("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.42, 0.78
        L(t.outputs["Color"], mr.inputs["Value"])
        L(mr.outputs[0], b.inputs["Roughness"])
    else:
        b.inputs["Roughness"].default_value = 0.55
    if "Subsurface Weight" in b.inputs:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.9, 0.35, 0.2)
        b.inputs["Subsurface Scale"].default_value = 0.01
    return m


def dress_skin(body, eyes_obj, sheet_path, log=print):
    """Replace the Fab skin materials on body with sheet-coloured ones. Keeps slot order (UV tiles)."""
    face, skin = project_face(body, eyes_obj, sheet_path, log=log)
    darker = tuple(c * 0.92 for c in skin)
    new = {
        "Skin_Head": skin_material("tanu_skin_head", face, _image("Std_Skin_Head_Normal"), _image("Std_Skin_Head_roughness")),
        "Skin_Body": skin_material("tanu_skin_body", skin, _image("Std_Skin_Body_Normal"), _image("Std_Skin_Body_roughness")),
        "Skin_Arm": skin_material("tanu_skin_arm", skin, _image("Std_Skin_Arm_Normal"), _image("Std_Skin_Arm_roughness")),
        "Skin_Leg": skin_material("tanu_skin_leg", darker, _image("Std_Skin_Leg_Normal"), _image("Std_Skin_Leg_roughness")),
        "Nails": skin_material("tanu_nails", (0.012, 0.010, 0.011), _image("Std_Nails_Normal"), None, sss=0.0),
    }
    for i, m in enumerate(body.data.materials):
        if m and m.name in new:
            body.data.materials[i] = new[m.name]
    log("LOOK skin materials:", [m.name for m in body.data.materials if m])
    return skin
