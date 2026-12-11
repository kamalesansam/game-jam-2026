"""Worn props on the reference sheets (plain python, called from loft.py; props.py is the Blender half).

Sam's sheet shows black over-ear headphones round his neck. props.py models them as real geometry, so
the body must not carry them as well. This module does three things for a character that wears a prop:

  1. measure(): finds the prop on the sheets. The two glowing rings give the cups' position, size,
     facing and colour.
  2. remove_props(): paints the prop out of the sheets and bridges the bump it makes in the side
     outline, so neither the lofted shape nor the projected texture carries a painted copy.
  3. carve_field(): works out where the real prop goes (metres, the sheet's pose: Z up, facing -Y,
     character's left is +X) and cuts a seat for it in the voxel body before it is meshed, so the cups
     and the band rest on the body and not inside it.

Everything measured or decided is written to <id>.json under "props" and read back by props.py.
Characters without a prop pass through untouched.
"""
import math
import numpy as np
from scipy import ndimage as ndi

WEARS = {"sam": "headphones"}


# ------------------------------------------------------------------ sizes of the headphones
def headphone_dims(ring_r):
    """All sizes in metres. Measured on Sam's sheets against the ring (outer radius 12 px = 25 mm) and
    scaled with it: pad 79 mm across (front sheet), shell 66 mm (side sheet), 45 mm deep (front sheet),
    band 26 mm wide (side and back sheets)."""
    k = ring_r / 0.0252
    d = dict(
        ring_out=0.0252, ring_in=0.0222,      # the glowing ring on the outer cap
        pad_r=0.0395, pad_in=0.0185, pad_t=0.021,   # ear cushion: outer radius, hole radius, thickness
        shell_r=0.0345, depth=0.045,          # hard shell radius; cushion face to outer cap
        yoke_r=0.0382, yoke_a=0.031,          # fork that holds the cup: radius, distance from cushion face
        yoke_w=0.008, yoke_t=0.0045,
        band_w=0.026, band_t=0.007,           # band: width (up the neck), thickness (radial)
        band_a=0.0745, band_b=0.066,          # band centre line behind the neck: half width, depth of the arc
        slider_len=0.032, slider_w=0.029, slider_t=0.011,
        nape_dz=0.064,                        # band centre at the nape, above the ring centre (back sheet)
        hinge_deg=42.0,                       # where the band meets the cup, above the rearward horizontal (side sheet)
    )
    return {n: (v * k if n != "hinge_deg" else v) for n, v in d.items()}


# ------------------------------------------------------------------ 1. measure
def cyan(im):
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    return (np.minimum(g, b) - r > 20) & (g + b > 150)


def ring_blobs(im, least=40):
    """Glowing ring pieces on one sheet: (x0, x1, y0, y1, pixel count), biggest first."""
    c = cyan(im)
    lab, n = ndi.label(ndi.binary_dilation(c, iterations=2))
    out = []
    for i in range(1, n + 1):
        m = (lab == i) & c
        if m.sum() < least:
            continue
        ys, xs = np.where(m)
        out.append((int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max()), int(m.sum())))
    return sorted(out, key=lambda t: -t[4])


def measure(raw):
    """Ring positions in sheet pixels, and the ring's colour. None if the sheets show no rings."""
    side = {}
    for k in ("left", "right"):
        bl = ring_blobs(raw[k][0])
        if not bl:
            return None
        x0, x1, y0, y1, _ = bl[0]
        side[k] = dict(cx=0.5 * (x0 + x1), cy=0.5 * (y0 + y1), r=0.25 * (x1 - x0 + 1 + y1 - y0 + 1))
    bl = ring_blobs(raw["front"][0])[:2]
    if len(bl) < 2:
        return None
    bl = sorted(bl)                                   # image left first: that is the character's right cup
    front = [dict(cx=0.5 * (x0 + x1), cy=0.5 * (y0 + y1), rx=0.5 * (x1 - x0 + 1), ry=0.5 * (y1 - y0 + 1)) for x0, x1, y0, y1, _ in bl]
    r = 0.5 * (side["left"]["r"] + side["right"]["r"])
    # how far the outer caps are turned away from the camera: the front sheet shows the rings as ellipses
    # about 0.46 as wide as tall (63 degrees), the side sheets show them as full circles (90 degrees). The
    # three-quarter sheet (0.88) fits about 70, so the front sheet is trusted most.
    ratio = float(np.mean([f["rx"] / r for f in front]))
    toe = 0.7 * math.degrees(math.acos(min(1.0, ratio))) + 0.3 * 90.0
    # colour: the brightest quarter of the ring pixels in the two side sheets, with the black of the cup taken off
    px = np.concatenate([raw[k][0][cyan(raw[k][0])] for k in ("left", "right")])
    px = px[np.argsort(px.sum(axis=1))[-max(4, len(px) // 4):]]
    core = px.mean(axis=0)
    led = np.clip(core - 30.0, 0, 255)
    led = led / led.max()
    return dict(side=side, front=front, ring_r_px=r, toe_deg=toe,
                ring_srgb=[round(float(v) / 255.0, 4) for v in core], led_srgb=[round(float(v), 4) for v in led])


# ------------------------------------------------------------------ 2. take the prop out of the sheets
def _stadium(shape, x0, y0, x1, y1, rx, ry):
    """Mask of an ellipse (rx, ry) swept from (x0, y0) to (x1, y1)."""
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    m = np.zeros(shape, bool)
    for t in np.linspace(0, 1, 24):
        cx, cy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        m |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1.0
    return m


def _front_line(mask, row, front_is_low):
    xs = np.where(mask[row])[0]
    return int(xs[0] if front_is_low else xs[-1])


def remove_props(char_id, raw):
    """raw is loft.py's {view: (image, figure mask, top row, bottom row)}. Returns the cleaned raw and the
    measurements for <id>.json. Does nothing for a character without a prop."""
    if WEARS.get(char_id) != "headphones":
        return raw, {}
    import cv2
    m = measure(raw)
    if m is None:
        print("PROPS", char_id, "no rings found on the sheets, nothing removed")
        return raw, {}
    r = m["ring_r_px"]
    dims = headphone_dims(1.0)                       # only ratios are used here
    k = r / dims["ring_out"]                         # sheet pixels per metre of headphone
    pad, depth = dims["pad_r"] * k, dims["depth"] * k
    th = math.radians(m["toe_deg"])
    out = dict(raw)
    # the band at the nape: the back outline of the left side sheet at the band's height
    lm, lc = raw["left"][1], m["side"]["left"]["cy"]
    rows = range(int(round(lc - (dims["nape_dz"] + 0.006) * k)), int(round(lc - (dims["nape_dz"] - 0.006) * k)) + 1)
    m["nape_back_px"] = float(np.median([_front_line(lm, y, False) for y in rows]))

    # side sheets: the cup is a bump on the front outline. Bridge it with a straight line from the throat
    # above to the chest below, then lay hoodie cloth (mirrored up from just under the cup) over what is left.
    for name, front_is_low in (("left", True), ("right", False)):
        im, mask, top, bot = raw[name]
        im, mask = im.copy(), mask.copy()
        s = m["side"][name]
        rear = 1.0 if front_is_low else -1.0
        r0, r1 = int(math.floor(s["cy"] - pad - 3)), int(math.ceil(s["cy"] + pad + 3))
        a = float(np.median([_front_line(mask, y, front_is_low) for y in range(r0 - 3, r0)]))
        b = float(np.median([_front_line(mask, y, front_is_low) for y in range(r1 + 1, r1 + 4)]))
        for y in range(r0, r1 + 1):
            x = int(round(a + (b - a) * (y - r0 + 1) / (r1 - r0 + 2)))
            if front_is_low:
                mask[y, :x] = False
            else:
                mask[y, x + 1:] = False
        cup = _stadium(mask.shape, s["cx"], s["cy"], s["cx"] + rear * depth * math.cos(th), s["cy"], pad + 2.5, pad + 2.5) & mask
        ys, xs = np.where(cup)
        for x in np.unique(xs):
            col = ys[xs == x]
            yb = int(col.max())
            for y in col:
                src = min(im.shape[0] - 1, 2 * yb + 1 - int(y))
                if mask[src, x] and not cup[src, x]:
                    im[y, x] = im[src, x]
                else:
                    cup[y, x] = False                 # no cloth to mirror here: left for the inpaint below
        rest = _stadium(mask.shape, s["cx"], s["cy"], s["cx"] + rear * depth * math.cos(th), s["cy"], pad + 2.5, pad + 2.5) & mask & ~cup
        if rest.any():
            im = cv2.inpaint(np.clip(im, 0, 255).astype(np.uint8), rest.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA).astype(np.float32)
        out[name] = (im, mask, top, bot)

    # front sheet: both cups sit inside the outline. Fill their footprint from the skin and cloth round it.
    im, mask, top, bot = raw["front"]
    im, mask = im.copy(), mask.copy()
    mid = 0.5 * (m["front"][0]["cx"] + m["front"][1]["cx"])
    foot = np.zeros(mask.shape, bool)
    for f in m["front"]:
        inward = 1.0 if f["cx"] < mid else -1.0
        foot |= _stadium(mask.shape, f["cx"], f["cy"], f["cx"] + inward * depth * math.sin(th), f["cy"], pad * math.cos(th) + 2.5, pad + 2.5)
    mask |= foot                                      # the cups' grey highlights had left pinholes in the outline
    im = cv2.inpaint(np.clip(im, 0, 255).astype(np.uint8), foot.astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA).astype(np.float32)
    out["front"] = (im, mask, top, bot)

    left_cyan = sum(int(cyan(out[kk][0])[out[kk][1]].sum()) for kk in out)
    print("PROPS", char_id, "headphones measured: ring radius", round(r, 2), "px, caps turned", round(m["toe_deg"], 1),
          "degrees from the camera, ring colour", m["ring_srgb"], "| cyan pixels left on the sheets:", left_cyan)
    return out, {"headphones": {"px": m}}


# ------------------------------------------------------------------ 3. where the real thing goes
def _unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def _smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def place_headphones(meta):
    """Turn the pixel measurements into a placement in metres (sheet pose). Uses the same pixel to metre
    mapping as the texture projection in build.py."""
    m = meta["props"]["headphones"]["px"]
    V = meta["views"]

    def zf(view, py):
        return (V[view]["bottom"] + 0.5 - py) / V[view]["px_per_m"]

    xs = [(f["cx"] - V["front"]["centre_px"]) / V["front"]["px_per_m"] for f in m["front"]]
    x = 0.5 * (abs(xs[0]) + abs(xs[1]))
    y = 0.5 * ((m["side"]["left"]["cx"] - V["left"]["centre_px"]) / V["left"]["px_per_m"]
               + (V["right"]["centre_px"] - m["side"]["right"]["cx"]) / V["right"]["px_per_m"])
    z = float(np.mean([zf("left", m["side"]["left"]["cy"]), zf("right", m["side"]["right"]["cy"])] + [zf("front", f["cy"]) for f in m["front"]]))
    ring_r = m["ring_r_px"] / (0.5 * (V["left"]["px_per_m"] + V["right"]["px_per_m"]))
    D = headphone_dims(ring_r)
    th = math.radians(m["toe_deg"])
    # nape: the band's centre line sits half its thickness inside the back outline of the side sheet
    zn = z + D["nape_dz"]
    yn = (m["nape_back_px"] - V["left"]["centre_px"]) / V["left"]["px_per_m"] - 0.5 * D["band_t"]

    cups = {}
    for side, sg in (("L", 1.0), ("R", -1.0)):
        cap = np.array([sg * x, y, z])
        A = np.array([sg * math.sin(th), -math.cos(th), 0.0])          # outward normal of the cap
        face = cap - D["depth"] * A                                    # centre of the cushion face
        piv = face + D["yoke_a"] * A                                   # centre of the fork that holds the cup
        h = math.radians(D["hinge_deg"])
        d = np.array([0.0, math.cos(h), math.sin(h)])
        U = _unit(d - d.dot(A) * A)                                    # across the cup, towards the band
        end = piv + D["yoke_r"] * U                                    # where the band ends on the fork
        cups[side] = dict(cap=cap, axis=A, face=face, pivot=piv, up=U, band_end=end)

    # the band lies in one tilted plane through its two ends and the nape
    SL, SR = cups["L"]["band_end"], cups["R"]["band_end"]
    O = 0.5 * (SL + SR)
    ex = np.array([1.0, 0.0, 0.0])
    es = _unit(np.array([0.0, yn - O[1], zn - O[2]]))
    Np = np.array([0.0, -es[2], es[1]])                                # plane normal: up, leaning forward
    xS = float(SL[0])
    sn = float(np.linalg.norm(np.array([0.0, yn - O[1], zn - O[2]])))
    a, b = D["band_a"], D["band_b"]
    s0 = sn - b
    pts = []
    for s in np.linspace(0, s0, 24, endpoint=False):
        pts.append((xS + (a - xS) * _smooth(s / s0), s))
    for ph in np.linspace(0, math.pi, 97):
        pts.append((a * math.cos(ph), s0 + b * math.sin(ph)))
    for s in np.linspace(s0, 0, 25)[1:]:
        pts.append((-(xS + (a - xS) * _smooth(s / s0)), s))
    pts = np.array(pts)
    # even spacing along the curve
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    L = np.concatenate([[0], np.cumsum(seg)])
    u = np.linspace(0, L[-1], 97)
    pts = np.stack([np.interp(u, L, pts[:, 0]), np.interp(u, L, pts[:, 1])], axis=1)
    path = O[None, :] + pts[:, :1] * ex[None, :] + pts[:, 1:] * es[None, :]

    def L3(v):
        return [round(float(c), 5) for c in v]

    place = dict(
        dims={n: round(float(v), 5) for n, v in D.items()},
        ring_r=round(float(ring_r), 5), toe_deg=round(float(m["toe_deg"]), 2),
        cups={s: {n: L3(v) for n, v in c.items()} for s, c in cups.items()},
        band=dict(origin=L3(O), ex=L3(ex), es=L3(es), normal=L3(Np), x_end=round(xS, 5), s0=round(float(s0), 5),
                  tilt_deg=round(math.degrees(math.atan2(es[2], es[1])), 2), path=[L3(p) for p in path]),
        led_srgb=m["led_srgb"], ring_srgb=m["ring_srgb"],
    )
    return place


SINK_CUP = 0.004      # how far the cushion presses into the cloth
SINK_BAND = 0.002
CLEAR = 0.004         # the voxel smoothing lets the body creep back about this much


def carve_field(char_id, field, meta, xo, yo):
    """Cut the seat of the prop out of loft.py's voxel field (z, y, x), in place, before it is smoothed
    and meshed. Also stores the placement in meta["props"]. Does nothing without a measured prop."""
    hp = meta.get("props", {}).get("headphones")
    if not hp:
        return field
    vox, cx, cy = meta["vox"], meta["front_cx_vox"], meta["side_cy_vox"]
    N = field.shape[0] - 16
    hp["place"] = P = place_headphones(meta)
    D = P["dims"]
    zc = P["cups"]["L"]["cap"][2]
    iz0, iz1 = int(N + 8 - (zc + 0.11) / vox), int(N + 8 - (zc - 0.07) / vox)
    iz0, iz1 = max(0, iz0), min(field.shape[0], iz1)
    zz, yy, xx = np.meshgrid(np.arange(iz0, iz1), np.arange(field.shape[1]), np.arange(field.shape[2]), indexing="ij")
    p = np.stack([(xx - xo - cx) * vox, (yy - yo - cy) * vox, (N + 8 - zz) * vox], axis=-1)
    cut = np.zeros(p.shape[:3], bool)
    # cups: everything in front of the cushion face, out past the cap, within the cushion's radius
    for c in P["cups"].values():
        A, F = np.array(c["axis"]), np.array(c["face"])
        q = p - F
        a = q @ A
        rho = np.linalg.norm(q - a[..., None] * A, axis=-1)
        cut |= (a > SINK_CUP) & (a < D["depth"] + 0.09) & (rho < D["pad_r"] + CLEAR)
    # band: the slab it lies in, from its inner face outwards, so it shows from the side as on the sheet
    B = P["band"]
    O, ex, es, Np = (np.array(B[n]) for n in ("origin", "ex", "es", "normal"))
    q = p - O
    w, x, s = q @ Np, q @ ex, q @ es
    a, b, s0, xS = D["band_a"], D["band_b"], B["s0"], B["x_end"]
    e = 0.5 * D["band_t"] - SINK_BAND
    arm = xS + (a - xS) * _smooth(s / s0) - e
    inside = np.where(s >= s0, (x / (a - e)) ** 2 + ((s - s0) / (b - e)) ** 2 < 1.0, np.abs(x) < arm)
    cut |= (np.abs(w) < 0.5 * D["band_w"] + CLEAR) & (s > -0.012) & (s < s0 + b + 0.05) & (np.abs(x) < a + 0.07) & ~inside
    before = float((field[iz0:iz1] > 0.5).sum())
    field[iz0:iz1][cut] = 0.0
    after = float((field[iz0:iz1] > 0.5).sum())
    print("PROPS", char_id, "seat cut for the headphones:", int(before - after), "voxels,", round((before - after) * vox ** 3 * 1e6, 1), "cm3",
          "| cap centre", P["cups"]["L"]["cap"], "band tilt", B["tilt_deg"], "degrees")
    return field
