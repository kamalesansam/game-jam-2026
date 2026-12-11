"""Skirt-like garments for loft.py: a coat skirt, an apron, anything that hangs from the waist and ends in a hem
above the legs.

loft.py on its own treats every image row as one solid slice, so a skirt and the legs inside it become a block
with a lumpy underside. This module finds the skirt on the sheets and builds it the way it is made:

  - the skirt is a thin shell with a smooth outline (a fitted curve per edge, no row-by-row steps) that ends in
    one flat hem,
  - the hips and legs continue inside it as their own solid, with a gap to the shell from the crotch down,
  - if the front sheet shows the skirt worn open (two lighter panels with darker legs between them, as on a
    trench coat), the shell is left open between the panel edges it finds there.

Nothing here is specific to one character. A sheet without a skirt (trousers that simply split at the crotch)
returns None from find_skirt and loft.py carries on as before.

Used by loft.py (system python: numpy, scipy, PIL). The numbers the Blender steps need are written to
<id>.json under "skirt" by Skirt.meta(); skin.py reads them back.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SHELL_VOX = 3.4        # thickness of the cloth, in voxels (about 12 mm on a 1.7 m figure)
GAP_VOX = 2.6          # smallest gap kept between the shell and the legs inside it
P_SHELL = 2.6          # superellipse exponent of the skirt, the same as the torso above it
RECESS_ROWS = 12       # rows over which the body sinks below an open coat's panels, from the waist down
BAND = 2.0             # the shell's field runs from 0 to 1 over this many voxels, so slanted cloth has no steps
SINK_VOX = 2.0         # at its top the shell starts this far under the body's surface and rises out of it


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def robust_poly(z, v, deg, iters=8, k=1.5):
    """Least squares polynomial that ignores outliers (a hand in front of the skirt, a ribbon behind it)."""
    z, v = np.asarray(z, float), np.asarray(v, float)
    w = np.ones_like(v)
    c = np.polyfit(z, v, deg)
    for _ in range(iters):
        r = v - np.polyval(c, z)
        s = max(1.4826 * np.median(np.abs(r)), 0.4)
        w = 1.0 / np.maximum(1.0, np.abs(r) / (k * s))
        c = np.polyfit(z, v, deg, w=w)
    return c


def otsu(v):
    h, e = np.histogram(v, bins=64)
    h = h.astype(float)
    mids = 0.5 * (e[:-1] + e[1:])
    w0 = np.cumsum(h)
    w1 = w0[-1] - w0
    m0 = np.cumsum(h * mids) / np.maximum(w0, 1)
    m1 = (np.sum(h * mids) - np.cumsum(h * mids)) / np.maximum(w1, 1)
    k = int(np.argmax(w0 * w1 * (m0 - m1) ** 2))
    return mids[k], m0[k], m1[k]


class Skirt:
    """One skirt, in loft.py's voxel grid: rows count down from the top of the head, columns as in the masks."""

    def owns(self, z):
        """Rows where this module draws the body instead of loft.py's row-by-row slices."""
        return self.z_w <= z < self.z_clean

    # ------------------------------------------------------------------ the body inside the skirt
    def leg(self, z, sgn):
        """Inner edge, outer edge, front and back of one leg at row z (columns of the front and side masks)."""
        s = np.clip((z - self.z_c) / max(1, self.z_clean - self.z_c), 0, 1)
        inner_end = np.polyval(self.leg_inner[sgn], self.z_clean)
        inner = self.cx + (inner_end - self.cx) * s - sgn * 1.5 * (1 - s)      # the legs overlap a little at the crotch
        line = float(np.polyval(self.leg_outer[sgn], z))
        outer = line
        if self.open:
            # an open coat shows the whole leg between its panels: the leg ends just inside the panel edge
            edge = self.er[min(z, self.z_h)] if sgn > 0 else self.el[min(z, self.z_h)]
            near, lim = edge - sgn * 3.0, edge - sgn * 0.5
            outer = min(max(outer, near), lim) if sgn > 0 else max(min(outer, near), lim)
            back = smoothstep((z - (self.z_h - 8)) / max(1.0, self.z_clean - self.z_h + 8))   # under the hem: the traced leg again
            outer = outer + (line - outer) * back
        return inner, outer, float(np.polyval(self.leg_y0, z)), float(np.polyval(self.leg_y1, z))

    def pelvis(self, z):
        """Left, right, front, back of the hips at row z: the skirt's inside at the waist, the legs' outside at the crotch."""
        s = np.clip((z - self.z_w) / max(1, self.z_c - self.z_w), 0, 1)
        rec = SHELL_VOX * smoothstep((z - self.z_w) / RECESS_ROWS) if self.open else SHELL_VOX * smoothstep((z - self.z_w) / (3 * RECESS_ROWS))
        _, ol, y0l, y1l = self.leg(self.z_c, -1)
        _, orr, _, _ = self.leg(self.z_c, 1)
        e = s ** 1.5                                   # hips stay wide below the waist, then draw in to the legs
        left = max(self.xl[z] + rec, self.xl[z] + rec + (ol - self.xl[z] - rec) * e)
        right = min(self.xr[z] - rec, self.xr[z] - rec + (orr - self.xr[z] + rec) * e)
        front = max(self.y0[z] + rec, self.y0[z] + rec + (y0l - self.y0[z] - rec) * e)
        back = min(self.y1[z] - rec, self.y1[z] - rec + (y1l - self.y1[z] + rec) * e)
        return left, right, front, back

    def draw_inner(self, z, blob):
        """Draw the hips or the two legs for row z with loft.py's blob(z, mid, w, yc, d, p)."""
        if z < self.z_c:
            l, r, f, b = self.pelvis(z)
            s = np.clip((z - self.z_w) / max(1, self.z_c - self.z_w), 0, 1)
            blob(z, 0.5 * (l + r), r - l, 0.5 * (f + b), b - f, P_SHELL + (2.0 - P_SHELL) * s)
        else:
            for sgn in (-1, 1):
                i, o, f, b = self.leg(z, sgn)
                blob(z, 0.5 * (i + o), abs(o - i), 0.5 * (f + b), b - f, 2.0)

    # ------------------------------------------------------------------ the shell
    def shell_field(self, shape, xo, yo, zoff):
        """A field the size of loft.py's, 1 inside the cloth and 0.5 on its surface. Not blurred: it is exact."""
        out = np.zeros(shape, np.float32)
        X, Y = shape[2], shape[1]
        gx = (np.arange(X) - xo)[None, :].astype(np.float32)
        gy = (np.arange(Y) - yo)[:, None].astype(np.float32)
        p = P_SHELL
        for z in range(self.z_top, self.z_h + 3):
            A, B = 0.5 * (self.xr[z] - self.xl[z]), 0.5 * (self.y1[z] - self.y0[z])
            xc, yc = 0.5 * (self.xr[z] + self.xl[z]), 0.5 * (self.y1[z] + self.y0[z])
            u, v = np.abs(gx - xc) / A, np.abs(gy - yc) / B
            rp = u ** p + v ** p
            r = rp ** (1.0 / p)
            with np.errstate(divide="ignore", invalid="ignore"):
                # distance in from the outer surface, first order: (1 - r) / |grad r|
                g = r ** (1 - p) * np.sqrt((u ** (p - 1) / A) ** 2 + (v ** (p - 1) / B) ** 2)
                sd = np.where(g > 1e-6, (1.0 - r) / g, 1e3)
            sd = sd - SINK_VOX * (1 - smoothstep((z - self.z_w) / 10.0))     # the top of the shell lies inside the body
            s = np.minimum(sd, SHELL_VOX - sd)
            s = np.minimum(s, (self.z_h - z) + 0.5)            # the hem: one flat cut
            s = np.minimum(s, (z - self.z_top) + 0.5)
            if self.open:
                gap = np.maximum(self.el[z] - gx, gx - self.er[z])       # > 0 on the panels, < 0 in the opening
                s = np.where(gy < yc, np.minimum(s, gap), s)
            out[z + zoff] = np.clip(s / BAND + 0.5, 0.0, 1.0)
        return out

    # ------------------------------------------------------------------ numbers for the Blender steps
    def meta(self, cy, N, vox):
        """Everything skin.py needs, in metres in the body's own axes (x across, y depth with the front at -y, z up)."""
        rows = list(range(self.z_top, self.z_clean + 1))
        mx = lambda a: [round(float((a[z] - self.cx) * vox), 5) for z in rows]
        my = lambda a: [round(float((a[z] - cy) * vox), 5) for z in rows]
        legs = {}
        for sgn in (-1, 1):
            vals = [self.leg(z, sgn) if z >= self.z_c else self.leg(self.z_c, sgn) for z in rows]
            legs["l" if sgn > 0 else "r"] = {
                "inner": [round(float((v[0] - self.cx) * vox), 5) for v in vals],
                "outer": [round(float((v[1] - self.cx) * vox), 5) for v in vals],
                "front": [round(float((v[2] - cy) * vox), 5) for v in vals],
                "back": [round(float((v[3] - cy) * vox), 5) for v in vals]}
        m = {"open": bool(self.open), "thickness": SHELL_VOX * vox, "p": P_SHELL,
             "z_waist": (N - self.z_w) * vox, "z_hem": (N - self.z_h - 0.5) * vox, "z_crotch": (N - self.z_c) * vox,
             "z_top": (N - self.z_top) * vox, "z_clean": (N - self.z_clean) * vox,
             "z": [round(float((N - z) * vox), 5) for z in rows],
             "xl": mx(self.xl), "xr": mx(self.xr), "y0": my(self.y0), "y1": my(self.y1), "legs": legs,
             "rows": {"waist": int(self.z_w), "hem": int(self.z_h), "crotch": int(self.z_c), "clean": int(self.z_clean)}}
        if self.open:
            m["el"], m["er"] = mx(self.el), mx(self.er)
        return m


def find_skirt(front, frontm, side, cx, N, vox, runs, is_arm_run, front_rgb=None, crotch_row=None, log=print):
    """Look for a skirt on the sheets. Returns a Skirt, or None when the figure has none.

    front, frontm, side: the masks loft.py made (N rows; frontm is the smoothed front). front_rgb: the front
    sheet resampled to the same grid as `front`, used only to see whether the skirt is worn open.
    crotch_row: the row where the legs part inside the skirt (loft.py passes the stand-in skeleton's hip height).
    """
    cen = []                                   # per row: the runs that are body, not arms
    for z in range(N):
        hgt = (N - z) / N
        cen.append([(a, b) for a, b in runs(frontm[z]) if b - a >= 3 and not is_arm_run(a, b, hgt)])
    single = lambda z: len(cen[z]) == 1 and cen[z][0][0] <= cx <= cen[z][0][1]
    lo = lambda z: min(a for a, b in cen[z])
    hi = lambda z: max(b for a, b in cen[z])
    filled = lambda z: sum(b - a for a, b in cen[z])
    depth = lambda z: (np.where(side[z])[0][-1] + 1 - np.where(side[z])[0][0]) if side[z].any() else 0

    # 1. where the body stops being one piece: either a crotch (no skirt) or a hem with legs under it
    z_s = None
    for z in range(int(N * 0.48), int(N * 0.82)):
        if cen[z] and not single(z) and not any(single(q) for q in range(z, min(N, z + 9)) if cen[q]):
            z_s = z
            break
    if z_s is None or not all(single(q) for q in range(z_s - 16, z_s - 3)):
        log("SKIRT none: the body does not part into legs below a single piece")
        return None
    above, below = range(z_s - 16, z_s - 3), [q for q in range(z_s + 12, z_s + 31) if len(cen[q]) >= 2]
    if len(below) < 8:
        log("SKIRT none: no clear pair of legs under the split")
        return None
    w_a, w_b = np.median([hi(q) - lo(q) for q in above]), np.median([hi(q) - lo(q) for q in below])
    d_a, d_b = np.median([depth(q) for q in above]), np.median([depth(q) for q in below])
    f_a, f_b = np.median([filled(q) for q in above]), np.median([filled(q) for q in below])
    ratio = (w_b / w_a) * (d_b / d_a)
    log(f"SKIRT test: split at row {z_s} (height {(N - z_s) / N:.3f}), width {w_a:.0f} -> {w_b:.0f}, depth {d_a:.0f} -> {d_b:.0f}, ratio {ratio:.2f}")
    if ratio > 0.85:
        log("SKIRT none: the legs are as wide and deep as what is above them, this is a crotch, not a hem")
        return None

    sk = Skirt()
    sk.cx = float(cx)
    # 2. the hem: where the outline has lost half of what the skirt adds to the legs
    z_h = z_s
    for z in range(z_s - 10, z_s + 30):
        if cen[z] and filled(z) < 0.5 * (f_a + f_b):
            z_h = z
            break
    # the first rows under the hem that are cleanly two legs, with a leg's depth
    z_clean = None
    for z in range(z_h, z_h + 40):
        ok = all(len(cen[q]) == 2 and cen[q][0][1] < cx < cen[q][1][0] and depth(q) < 1.15 * d_b for q in range(z, z + 6))
        if ok:
            z_clean = z + 2
            break
    if z_clean is None:
        log("SKIRT none: the legs under the hem never settle into two clean outlines")
        return None
    # 3. the waist: the narrowest row of the trunk above the hips
    rng = [z for z in range(int(N * 0.30), int(N * 0.44)) if single(z)]
    wid = ndi.gaussian_filter1d(np.array([hi(z) - lo(z) for z in rng], float), 2.0)
    z_w = rng[int(np.argmin(wid))]
    z_c = int(crotch_row) if crotch_row else int(N * 0.51)
    z_c = int(np.clip(z_c, z_w + 12, z_h - 12))
    sk.z_w, sk.z_h, sk.z_c, sk.z_clean, sk.z_top = z_w, z_h, z_c, z_clean, z_w - 2

    # 4. the outline: one smooth curve per edge from the waist to the hem, in place of the row-by-row trace
    fit_end = min(z_s, z_h) - 4
    zz = np.array([z for z in range(z_w, fit_end) if single(z)])
    y0s = np.array([np.where(r)[0][0] if r.any() else 0 for r in side], float)
    y1s = np.array([np.where(r)[0][-1] + 1 if r.any() else 0 for r in side], float)
    raw = {"xl": np.array([lo(z) if cen[z] else 0 for z in range(N)], float), "xr": np.array([hi(z) if cen[z] else 0 for z in range(N)], float),
           "y0": y0s, "y1": y1s}
    allz = np.arange(N)
    blend = smoothstep((allz - z_w) / 16.0)
    for k, v in raw.items():
        # a gentle A-line: one parabola from the waist to the hem. Kept when the traced edge really is that
        # simple (a coat skirt); when it is not (hips and a bow behind an apron) the edge itself is followed,
        # smoothed over rows and carried to the hem along its last clean stretch.
        fit = np.polyval(robust_poly(zz - z_w, v[zz], 2), allz - z_w)
        med = ndi.median_filter(v, 9)
        med[:z_w] = med[z_w]                           # above the waist the trace may include the arms: not the skirt's business
        tail = np.arange(max(z_w, fit_end - 24), fit_end)
        ext = med.copy()
        ext[fit_end:] = np.polyval(robust_poly(tail, med[tail], 1), np.arange(fit_end, N))
        follow = ndi.gaussian_filter1d(ext, 7.0)
        miss = np.percentile(np.abs(fit - follow)[z_w:z_h + 1], 90)
        use = fit if miss <= 2.0 else follow
        sm = ndi.gaussian_filter1d(med, 3.0)
        setattr(sk, k, sm * (1 - blend) + use * blend)
        log(f"SKIRT outline {k}: waist {v[z_w]:.0f} hem {use[z_h]:.1f}, parabola off the traced edge by {miss:.1f} vox, using the {'parabola' if miss <= 2.0 else 'smoothed edge'}")

    # 5. the legs under the hem, as straight lines, carried up inside the skirt
    lz = np.array([z for z in range(z_clean + 1, min(N - 20, z_clean + 42)) if len(cen[z]) == 2])
    sk.leg_inner, sk.leg_outer = {}, {}
    for sgn, idx in ((-1, 0), (1, 1)):
        a = np.array([cen[z][idx][0] for z in lz], float)
        b = np.array([cen[z][idx][1] for z in lz], float)
        sk.leg_inner[sgn] = robust_poly(lz, b if sgn < 0 else a, 1)
        sk.leg_outer[sgn] = robust_poly(lz, a if sgn < 0 else b, 1)
    sk.leg_y0 = robust_poly(lz, y0s[lz], 1)
    sk.leg_y1 = robust_poly(lz, y1s[lz], 1)

    # 6. worn open? two lighter panels at the sides of the front sheet, darker cloth (the legs) between them
    sk.open, sk.el, sk.er = False, None, None
    if front_rgb is not None:
        lum = ndi.gaussian_filter(front_rgb.astype(np.float32).mean(axis=2), 0.8)
        rows = [z for z in range(z_w + int(0.3 * (z_h - z_w)), fit_end) if single(z)]
        vals = np.concatenate([lum[z, int(sk.xl[z]) + 2:int(sk.xr[z]) - 2] for z in rows])
        thr, m_dark, m_light = otsu(vals)
        found = []
        for z in rows:
            a, b = int(round(sk.xl[z])) + 1, int(round(sk.xr[z])) - 1
            row = lum[z, a:b] > thr
            wl = int(np.argmin(row)) if not row.all() else len(row)
            wr = int(np.argmin(row[::-1])) if not row.all() else len(row)
            mid = row[wl:len(row) - wr]
            if wl >= 3 and wr >= 3 and len(mid) >= 0.25 * len(row) and mid.mean() < 0.2:
                found.append((z, a + wl, b - wr))
        log(f"SKIRT front: light {m_light:.0f} dark {m_dark:.0f}, {len(found)} of {len(rows)} rows show two panels with darker cloth between")
        if len(found) >= 0.7 * len(rows) and (m_light - m_dark) > 0.2 * m_light:
            f = np.array(found, float)
            cl, cr = robust_poly(f[:, 0], f[:, 1], 1), robust_poly(f[:, 0], f[:, 2], 1)
            sk.open = True
            sk.el, sk.er = np.polyval(cl, allz), np.polyval(cr, allz)
            log(f"SKIRT open front: panel edges at the waist {sk.el[z_w] - cx:.1f} / {sk.er[z_w] - cx:.1f} vox from the centre, at the hem {sk.el[z_h] - cx:.1f} / {sk.er[z_h] - cx:.1f}")

    # 7. room for the legs: the shell stands clear of them by its own thickness and a gap, all the way round.
    # Where the traced outline is tighter than that (an apron lying on the trousers), the shell is moved out,
    # the legs stay where the sheet has them.
    need = SHELL_VOX + GAP_VOX
    grow = {k: np.zeros(N) for k in ("xl", "xr", "y0", "y1")}
    for z in range(z_c, min(N, z_h + 4)):
        s = smoothstep((z - z_c) / 20.0)
        for sgn in (-1, 1):
            _, o, f, b = sk.leg(z, sgn)
            if sgn < 0:
                grow["xl"][z] = max(grow["xl"][z], sk.xl[z] - (o - need * s))
            else:
                grow["xr"][z] = max(grow["xr"][z], (o + need * s) - sk.xr[z])
            grow["y0"][z] = max(grow["y0"][z], sk.y0[z] - (f - need * s))
            grow["y1"][z] = max(grow["y1"][z], (b + need * s) - sk.y1[z])
    for k, g in grow.items():
        if g.max() > 0:
            g[z_h + 4:] = g[z_h + 3]
            g = ndi.gaussian_filter1d(ndi.maximum_filter1d(g, 11), 4.0)
            setattr(sk, k, getattr(sk, k) + (g if k in ("xr", "y1") else -g))
            log(f"SKIRT room: {k} moved out by up to {g[z_c:z_h + 1].max():.1f} vox to clear the legs")
    log(f"SKIRT found: waist row {z_w}, crotch {z_c}, hem {z_h}, clean legs from {z_clean}; {'open front' if sk.open else 'closed'}; "
        f"hem {(N - z_h) * vox:.3f} m, width at hem {(sk.xr[z_h] - sk.xl[z_h]) * vox:.3f} m, depth {(sk.y1[z_h] - sk.y0[z_h]) * vox:.3f} m")
    return sk


def resample_like_mask(im, top, bot, N):
    """The sheet cropped to the figure's height and resized the way loft.py's rescale() resizes its mask."""
    crop = im[top:bot + 1]
    s = N / crop.shape[0]
    w = max(1, int(round(crop.shape[1] * s)))
    return np.asarray(Image.fromarray(crop.astype(np.uint8)).resize((w, N), Image.BILINEAR))
