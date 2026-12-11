"""Tanu's skin, built the way Character Creator builds skin: a base tone, the model's own detail maps on top.

The Fab body ships no colour map (its "Diffuse" files are flat 128 px grey), but it does ship the 4K detail maps a
Character Creator skin is made of: a base-colour blend map (pores, veins, redness round the eyes, nose, ears and
lips), normal, roughness, micro-normal and subsurface maps. Here the colour is composed per texel of the head's
own UV tile from:
  - a base tone (Sky's warm tan, from her sheet, set by hand rather than sampled, so the sheet's studio light
    does not come with it),
  - the blend map's variation laid over it (it is centred on mid grey, so it shades the tone up and down),
  - eyebrows drawn as strands along an arch over each eye, in the head's own 3D space,
  - a soft dark line along each upper lid, and Sky's berry lip colour.
Nothing is projected from the sheet, so no photo smear can appear.

Library use:  fab_skin.dress_skin(body, eyes, tex_dir)  -> replaces the skin materials on body
"""
import bpy, os, math
import numpy as np
from mathutils import Vector

TONE = (150, 96, 72)          # sRGB, Sky's warm tan
BROW = (38, 27, 24)             # sRGB, dark brown-black
LIPS = (108, 46, 46)            # sRGB, berry
RNG = np.random.default_rng(11)


def lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def raster_tile(obj, mat_prefix, size, tile_u0):
    """For every texel of one UV tile: the 3D point (object space) and normal it shows, or nan."""
    me = obj.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    mi = [i for i, m in enumerate(me.materials) if m and m.name.startswith(mat_prefix)]
    co = np.array([v.co[:] for v in me.vertices])
    no = np.array([v.normal[:] for v in me.vertices])
    P = np.full((size, size, 3), np.nan, np.float32)
    Nn = np.zeros((size, size, 3), np.float32)
    for tri in me.loop_triangles:
        if tri.material_index not in mi:
            continue
        uvs = np.array([uv[l].uv[:] for l in tri.loops]) - np.array([tile_u0, 0])
        xy = uvs * size
        vs = list(tri.vertices)
        x0, y0 = np.floor(xy.min(0)).astype(int)
        x1, y1 = np.ceil(xy.max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = xy
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-12:
            continue
        w0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / den
        w1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / den
        w2 = 1 - w0 - w1
        inside = (w0 >= -0.01) & (w1 >= -0.01) & (w2 >= -0.01)
        if not inside.any():
            continue
        p = w0[..., None] * co[vs[0]] + w1[..., None] * co[vs[1]] + w2[..., None] * co[vs[2]]
        n = w0[..., None] * no[vs[0]] + w1[..., None] * no[vs[1]] + w2[..., None] * no[vs[2]]
        yy, xx = np.nonzero(inside)
        P[y0 + yy, x0 + xx] = p[yy, xx]
        Nn[y0 + yy, x0 + xx] = n[yy, xx]
    return P, Nn


def _img(path, size=None, gray=False):
    im = bpy.data.images.load(path, check_existing=True)
    if size and im.size[0] != size:
        im = im.copy()
        im.scale(size, size)
    a = np.asarray(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)
    return a[..., 0] if gray else a[..., :3]


def _blur(a, ry, rx):
    """Box blur, ry rows by rx columns each way (Blender's Python has no scipy)."""
    out = a.copy()
    for axis, r in ((0, ry), (1, rx)):
        if r <= 0:
            continue
        c = np.cumsum(np.pad(out, [(r + 1, r) if i == axis else (0, 0) for i in range(2)], mode="edge"), axis=axis)
        sl_hi = [slice(None)] * 2
        sl_lo = [slice(None)] * 2
        sl_hi[axis] = slice(2 * r + 1, None)
        sl_lo[axis] = slice(0, -(2 * r + 1))
        out = (c[tuple(sl_hi)] - c[tuple(sl_lo)]) / (2 * r + 1)
    return out


def brow_band(P, Nn, eL, eR):
    """A soft band over each eye covering where any brow could be (1 cm to 3.5 cm above the eye's centre)."""
    m = np.zeros(P.shape[:2], np.float32)
    ok = ~np.isnan(P[..., 0])
    x, z = P[..., 0], P[..., 2]
    for e, side in ((eL, 1.0), (eR, -1.0)):
        u = (x - (e[0] - side * 0.020)) * side / 0.054
        inside = (u > -0.1) & (u < 1.1) & (z > e[2] + 0.008) & (z < e[2] + 0.036)
        soft = np.clip(1 - np.maximum(np.abs(u - 0.5) - 0.5, 0) / 0.1, 0, 1)
        m = np.maximum(m, np.where(ok & inside & (Nn[..., 1] < -0.1), soft, 0))
    return _blur(m, 3, 3)


def brows(P, Nn, eL, eR):
    """Strand-textured eyebrow mask (0..1) for each texel's 3D point. Character's left is +X; front is -Y."""
    mask = np.zeros(P.shape[:2], np.float32)
    ok = ~np.isnan(P[..., 0]) & (Nn[..., 1] < -0.15)
    x, z = P[..., 0], P[..., 2]
    for e, side in ((eL, 1.0), (eR, -1.0)):
        # u runs from the inner end (near the nose) to the tail
        u = (x - (e[0] - side * 0.016)) * side / 0.046
        zc = e[2] + 0.0155 + 0.004 * np.sin(np.clip(u, 0, 1) * math.pi * 0.8) - 0.004 * np.clip(u - 0.75, 0, 1) / 0.25
        thick = 0.0085 * (1.0 - 0.4 * np.clip(u, 0, 1)) + 0.0025
        d = np.abs(z - zc)
        m = np.clip(1.0 - d / thick, 0, 1) ** 0.7
        m *= np.clip(u * 6, 0, 1) * np.clip((1.05 - u) * 8, 0, 1)
        mask = np.maximum(mask, np.where(ok, m, 0))
    # strands: streaks along the brow, broken up
    h, w = mask.shape
    noise = RNG.random((h // 2, w // 2)).astype(np.float32)
    streak = _blur(noise, 1, 7)
    streak = np.kron(streak, np.ones((2, 2)))[:h, :w]
    streak = (streak - streak.min()) / (np.ptp(streak) + 1e-6)
    return np.clip(mask * (0.55 + 0.9 * streak), 0, 1)


def liner(P, Nn, eL, eR):
    """A soft dark band hugging each upper lid."""
    m = np.zeros(P.shape[:2], np.float32)
    ok = ~np.isnan(P[..., 0]) & (Nn[..., 1] < -0.2)
    x, z = P[..., 0], P[..., 2]
    for e in (eL, eR):
        dx = (x - e[0]) / 0.016
        lid = e[2] + 0.0052 * np.sqrt(np.clip(1 - dx ** 2, 0, 1)) + 0.0012 * dx * np.sign(e[0])
        band = np.clip(1 - np.abs(z - lid) / 0.0022, 0, 1) * (np.abs(dx) < 1.15)
        # Sky's wing: past the outer corner the line lifts and thins over about 8 mm
        outer = (x - e[0]) * np.sign(e[0]) / 0.016            # >1 beyond the outer corner
        wz = e[2] + 0.0035 + 0.0055 * np.clip(outer - 0.95, 0, 0.6) / 0.6
        wing = np.clip(1 - np.abs(z - wz) / (0.0018 * np.clip(1.6 - outer, 0.2, 1)), 0, 1) * (outer > 0.85) * (outer < 1.55)
        m = np.maximum(m, np.where(ok, np.maximum(band, wing), 0))
    return m


DONOR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))),
                     "assets-src", "sketchfab", "people", "alina_tex")


def donor(part, size):
    """A photographed Character Creator skin tile (Alina Ip by Jungle Jim, CC BY) in the same UV layout, upright,
    resized, linear RGB; None if it is not on disk."""
    p = os.path.join(DONOR, f"Std_{part}__BaseColor.png")
    if not os.path.exists(p):
        return None
    im = bpy.data.images.load(p, check_existing=True)
    im = im.copy()
    im.scale(size, size)
    a = np.asarray(im.pixels[:], np.float32).reshape(size, size, 4)[..., :3]
    a = a[::-1]                                  # the glTF export stored it upside down against this body's UVs
    return lin(a * 255.0)


def face_texture(body, eyes, tex_dir, size=2048, log=print):
    head_dir = os.path.join(tex_dir, "Std_Skin_Head")
    to_body = body.matrix_world.inverted() @ eyes.matrix_world
    ep = np.array([(to_body @ v.co)[:] for v in eyes.data.vertices])
    eL, eR = ep[ep[:, 0] > ep[:, 0].mean()].mean(0), ep[ep[:, 0] <= ep[:, 0].mean()].mean(0)
    P, Nn = raster_tile(body, "Skin_Head", size, 0.0) if any(m and m.name.startswith("Skin_Head") for m in body.data.materials) else raster_tile(body, "tanu_skin_head", size, 0.0)
    bcb = _img(os.path.join(head_dir, "Std_Skin_Head_BCBMap.jpg"), size)
    # the blend map is centred on mid grey: divide by its own level so it shades the tone up and down
    level = np.median(bcb.reshape(-1, 3), axis=0)
    detail = bcb / np.maximum(level, 1e-3)
    detail = 1.0 + (detail - 1.0) * 0.9
    tone = lin(TONE)
    base = donor("Skin_Head", size)
    if base is not None:
        # real photographed skin, shifted to Sky's tone, with the Fab model's own pore and vein detail on top
        ref = np.median(base[size // 3:2 * size // 3, size // 3:2 * size // 3].reshape(-1, 3), axis=0)
        base = base * (tone / np.maximum(ref, 1e-4))[None, None, :]
        # the donor's own brows and lash line sit where this head has no brow: clear a band over each eye to plain
        # skin (the forehead's colour just above it) before Sky's brows are drawn
        band = brow_band(P, Nn, eL, eR)
        above = (~np.isnan(P[..., 2])) & (P[..., 2] > 0.5 * (eL[2] + eR[2]) + 0.04) & (P[..., 2] < 0.5 * (eL[2] + eR[2]) + 0.07) & (band < 0.05) & (Nn[..., 1] < -0.3)
        fore = np.median(base[above].reshape(-1, 3), axis=0) if above.any() else tone
        base = base * (1 - band[..., None]) + fore[None, None, :] * band[..., None]
        col = base * (1.0 + (detail - 1.0) * 0.35)
    else:
        col = tone[None, None, :] * detail
    # lips: where the blend map is reddest, take Sky's berry colour, keeping the map's shading
    red = np.clip((bcb[..., 0] - bcb[..., 1]) * 6.0, 0, 1)
    # only the mouth: an ellipse round the lips in 3D, about 6.5 cm below the eyes and in front
    ez = 0.5 * (eL[2] + eR[2])
    ex = 0.5 * (eL[0] + eR[0])
    mz = ez - 0.066
    ell = ((P[..., 0] - ex) / 0.030) ** 2 + ((P[..., 2] - mz) / 0.016) ** 2
    near_mouth = np.where(np.isnan(ell), 0.0, np.clip((1.3 - ell) / 0.4, 0, 1)) * (Nn[..., 1] < -0.3)
    lipm = np.clip(np.maximum(red, 0.65) * near_mouth, 0, 1)
    col = col * (1 - lipm[..., None] * 0.75) + lin(LIPS)[None, None, :] * detail * lipm[..., None] * 0.75
    b = brows(P, Nn, eL, eR)
    col = col * (1 - b[..., None]) + lin(BROW)[None, None, :] * b[..., None]
    l = liner(P, Nn, eL, eR) * 0.8
    col = col * (1 - l[..., None]) + lin(BROW)[None, None, :] * 0.5 * l[..., None]
    out = np.concatenate([to_srgb(col), np.ones((size, size, 1))], axis=2).astype(np.float32)
    im = bpy.data.images.new("tanu_face_skin", size, size, alpha=False)
    im.pixels.foreach_set(out.reshape(-1))
    im.pack()
    log(f"SKIN face texture {size}px: blend-map level {np.round(level, 3)}, brow texels {int((b > 0.3).sum())}, lip texels {int((lipm > 0.5).sum())}")
    return im


def tone_image(name, tex_dir, part, size=1024):
    """Body, arm and leg tiles: the donor's photographed skin shifted to the tone, or the tone with that tile's
    micro-normal mask as a faint variation."""
    tone = lin(TONE)
    base = donor(f"Skin_{part}", size)
    if base is not None:
        ref = np.median(base.reshape(-1, 3), axis=0)
        col = base * (tone / np.maximum(ref, 1e-4))[None, None, :]
        out = np.concatenate([to_srgb(col), np.ones((size, size, 1))], axis=2).astype(np.float32)
        im = bpy.data.images.new(name, size, size, alpha=False)
        im.pixels.foreach_set(out.reshape(-1))
        im.pack()
        return im
    p = os.path.join(tex_dir, f"Std_Skin_{part}", f"Std_Skin_{part}_MicroNMask.jpg")
    var = 1.0
    if os.path.exists(p):
        g = _img(p, size, gray=True)
        var = 1.0 + (g - np.median(g))[..., None] * 0.25
    col = tone[None, None, :] * (np.ones((size, size, 1)) * var)
    out = np.concatenate([to_srgb(col), np.ones((size, size, 1))], axis=2).astype(np.float32)
    im = bpy.data.images.new(name, size, size, alpha=False)
    im.pixels.foreach_set(out.reshape(-1))
    im.pack()
    return im


def skin_material(name, base_img, normal_img, rough_path, sss=0.08):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    N, L = nt.nodes.new, nt.links.new
    t = N("ShaderNodeTexImage")
    t.image = base_img
    L(t.outputs["Color"], b.inputs["Base Color"])
    if normal_img is not None:
        n = N("ShaderNodeTexImage")
        n.image = normal_img
        n.image.colorspace_settings.name = "Non-Color"
        nm = N("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 1.0
        L(n.outputs["Color"], nm.inputs["Color"])
        L(nm.outputs["Normal"], b.inputs["Normal"])
    if rough_path and os.path.exists(rough_path):
        r = N("ShaderNodeTexImage")
        r.image = bpy.data.images.load(rough_path, check_existing=True)
        r.image.colorspace_settings.name = "Non-Color"
        mr = N("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.38, 0.72
        L(r.outputs["Color"], mr.inputs["Value"])
        L(mr.outputs[0], b.inputs["Roughness"])
    else:
        b.inputs["Roughness"].default_value = 0.5
    if "Subsurface Weight" in b.inputs:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (1.0, 0.4, 0.22)
        b.inputs["Subsurface Scale"].default_value = 0.012
    if "Specular IOR Level" in b.inputs:
        b.inputs["Specular IOR Level"].default_value = 0.42
    return m


def _image(prefix):
    for im in bpy.data.images:
        if im.name.startswith(prefix):
            return im
    return None


def brown_eyes(eyes):
    """Sky's eyes are dark brown: use the donor's brown iris textures in the eye shader, else tint toward brown."""
    for side in ("L", "R"):
        p = os.path.join(DONOR, f"Std_Eye_{side}__BaseColor.png")
        if os.path.exists(p):
            src = bpy.data.images.load(p, check_existing=True)
            for im in list(bpy.data.images):
                if im.name.startswith(f"Std_Eye_{side}_Diffuse") or im.name.startswith(f"Std_Cornea_{side}_Diffuse"):
                    im.user_remap(src)
    if os.path.exists(os.path.join(DONOR, "Std_Eye_L__BaseColor.png")):
        return
    for m in eyes.data.materials:
        if not m or not m.use_nodes or not m.name.startswith("Eye_"):
            continue
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.type == "TEX_IMAGE" and n.image and "Diffuse" in n.image.name and "Cornea" not in n.image.name or (n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("Std_Cornea") and "Diffuse" in n.image.name):
                for l in list(n.outputs["Color"].links):
                    hs = nt.nodes.new("ShaderNodeHueSaturation")
                    hs.inputs["Hue"].default_value = 0.08
                    hs.inputs["Saturation"].default_value = 0.55
                    hs.inputs["Value"].default_value = 0.45
                    nt.links.new(n.outputs["Color"], hs.inputs["Color"])
                    nt.links.new(hs.outputs["Color"], l.to_socket)


def dress_skin(body, eyes, tex_dir, log=print):
    face = face_texture(body, eyes, tex_dir, log=log)
    new = {
        "Skin_Head": skin_material("tanu_skin_head", face, _image("Std_Skin_Head_Normal"), os.path.join(tex_dir, "Std_Skin_Head", "Std_Skin_Head_roughness.jpg")),
        "Skin_Body": skin_material("tanu_skin_body", tone_image("tanu_tone_body", tex_dir, "Body"), _image("Std_Skin_Body_Normal"), os.path.join(tex_dir, "Std_Skin_Body", "Std_Skin_Body_roughness.jpg")),
        "Skin_Arm": skin_material("tanu_skin_arm", tone_image("tanu_tone_arm", tex_dir, "Arm"), _image("Std_Skin_Arm_Normal"), os.path.join(tex_dir, "Std_Skin_Arm", "Std_Skin_Arm_roughness.jpg")),
        "Skin_Leg": skin_material("tanu_skin_leg", tone_image("tanu_tone_leg", tex_dir, "Leg"), _image("Std_Skin_Leg_Normal"), os.path.join(tex_dir, "Std_Skin_Leg", "Std_Skin_Leg_roughness.jpg")),
    }
    for i, m in enumerate(body.data.materials):
        if m and m.name in new:
            body.data.materials[i] = new[m.name]
        elif m and m.name == "Nails":
            nm = bpy.data.materials.new("tanu_nails")
            nm.use_nodes = True
            nm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.012, 0.010, 0.011, 1)
            nm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.2
            body.data.materials[i] = nm
    brown_eyes(eyes)
    log("SKIN materials:", [m.name for m in body.data.materials if m])
