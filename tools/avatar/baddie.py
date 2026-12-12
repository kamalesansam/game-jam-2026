"""Red hair highlights for Tanu (Rocketbox Female_Adult_08 textures, 2048 layout), and, only when TANU_MAKEUP=1,
the brown 'baddie' make-up with a warmer skin tone. The make-up is off by default: the team asked for it to be
removed on 12 Dec, so the game's Tanu has her own plain face and skin, with the red highlights in her hair.
python3 -I tools/avatar/baddie.py head.jpg body.jpg hair.png out_head.jpg out_body.jpg out_hair.png [R G B skin]"""
import os, sys, numpy as np, cv2
MAKEUP = os.environ.get('TANU_MAKEUP', '0') == '1'
hd, bd, hr, oh, ob, ohr = sys.argv[1:7]
tone = np.array([float(x) for x in (sys.argv[7:10] or [150, 100, 76])])[::-1] / 255.0
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
blur = lambda m, s: cv2.GaussianBlur(m.astype(np.float32), (0, 0), s)

def skin_mask(im):
    h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32)
    m = ((h[..., 0] < 24) | (h[..., 0] > 170)) & (h[..., 1] > 35) & (h[..., 1] < 170) & (h[..., 2] > 115)
    return blur(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5))), 2)[..., None]

def tone_skin(im, ref_mean=None):
    m = skin_mask(im); L = lin(im / 255.0)
    mean = ref_mean if ref_mean is not None else (L * m).reshape(-1, 3).sum(0) / m.sum()
    out = L * (1 - m) + np.clip(L * (lin(tone) / mean), 0, 1) * m
    return (srgb(out) * 255 + 0.5).astype(np.uint8), mean

def paint(img, mask, color, a):
    k = np.clip(mask * a, 0, 1)[..., None]
    return img * (1 - k) + np.array(color[::-1], np.float32) * k

H = cv2.imread(hd); B = cv2.imread(bd)

def make_up(H, B):
    H, mean = tone_skin(H); B, _ = tone_skin(B, mean)
    f = H.astype(np.float32); Z = lambda: np.zeros(f.shape[:2], np.float32)
    lum = f.mean(2)
    # contour under the cheekbones, bronzer at the temples, highlight down the nose and on the cheekbones
    c = Z()
    for p, q in [((785, 690), (925, 765)), ((1271, 690), (1131, 765))]: cv2.line(c, p, q, 1, 26, cv2.LINE_AA)
    f = paint(f, blur(c, 16), (70, 38, 24), 0.38)
    t = Z(); cv2.circle(t, (760, 470), 60, 1, -1); cv2.circle(t, (1296, 470), 60, 1, -1)
    f = paint(f, blur(t, 30), (95, 52, 30), 0.3)
    hl = Z(); cv2.line(hl, (1028, 470), (1028, 680), 1, 14, cv2.LINE_AA); cv2.ellipse(hl, (870, 650), (50, 18), -15, 0, 360, 1, -1); cv2.ellipse(hl, (1186, 650), (50, 18), 15, 0, 360, 1, -1)
    f = f + blur(hl, 12)[..., None] * 20
    # brows: fuller, defined, dark brown
    br = Z()
    for pts in ([(812, 532), (860, 505), (912, 496), (980, 520), (978, 528), (912, 508), (860, 517), (814, 540)],
                [(1244, 532), (1196, 505), (1144, 496), (1076, 520), (1078, 528), (1144, 508), (1196, 517), (1242, 540)]):
        cv2.fillPoly(br, [np.int32(pts)], 1, cv2.LINE_AA)
    f = paint(f, blur(br, 2.5), (38, 24, 18), 0.75)
    # eyes: brown smoky lid, darker outer corner, black winged liner, brown lower smudge
    for cx, side in [(884, -1), (1165, 1)]:
        lid = Z(); cv2.ellipse(lid, (cx, 572), (80, 40), 0, 180, 360, 1, -1)
        f = paint(f, blur(lid, 9), (92, 52, 32), 0.7)
        oc = Z(); cv2.circle(oc, (cx + side * 62, 566), 26, 1, -1); f = paint(f, blur(oc, 10), (45, 25, 16), 0.65)
        ln = Z(); xi, xo = cx - side * 66, cx + side * 64   # inner and outer corners; the lash line arcs over the eye
        arc = [(xi, 588), (cx - side * 40, 566), (cx, 555), (cx + side * 40, 563), (xo, 583)]
        pts = np.int32(arc + [(xo + side * 44, 556), (xo + side * 6, 574), (cx + side * 40, 556), (cx, 548), (cx - side * 40, 560)])
        cv2.fillPoly(ln, [pts], 1, cv2.LINE_AA); f = paint(f, blur(ln, 1.2), (12, 9, 8), 0.95)
        lo = Z(); cv2.ellipse(lo, (cx + side * 8, 600), (52, 6), 0, 0, 180, 1, -1); f = paint(f, blur(lo, 4), (60, 34, 22), 0.55)
    # lips: brown-nude with a darker liner
    lp = Z(); cv2.fillPoly(lp, [np.int32([(925, 831), (975, 808), (1010, 797), (1027, 803), (1045, 797), (1080, 808), (1128, 831), (1090, 858), (1027, 870), (965, 858)])], 1, cv2.LINE_AA)
    lip = np.clip(blur(lp, 3), 0, 1)
    shade = (lum / max(1, np.median(lum[lip > 0.5])))[..., None] if (lip > 0.5).any() else 1
    f = f * (1 - lip[..., None] * 0.85) + np.array([62, 78, 128], np.float32) * shade * lip[..., None] * 0.85
    edge = np.clip(cv2.dilate((lip > 0.5).astype(np.uint8), np.ones((5, 5))) - cv2.erode((lip > 0.5).astype(np.uint8), np.ones((5, 5))), 0, 1)
    f = paint(f, blur(edge, 1.5), (78, 42, 32), 0.55)
    return np.clip(f, 0, 255).astype(np.uint8), B

if MAKEUP: H, B = make_up(H, B)
Z = lambda: np.zeros(H.shape[:2], np.float32)

# red highlights: the lighter strands of her hair turn copper-red
rng = np.random.default_rng(7)
def red_streaks(img, hair, seed_scale=1.0):
    g = img.astype(np.float32); l = g.mean(2)
    # no patches (the hair cards are scattered over the texture, so a patch shows as a block): every lighter strand
    # takes the colour, everywhere, so the highlights run along the hair
    strand = np.clip((l - blur(l, 7)) / 9 - 0.25, 0, 1)
    k = (strand * hair)[..., None] * 0.85
    red = np.stack([l * 0.25, l * 0.32, l * 1.55 + 18], -1)   # BGR: copper-red at the strand's own lightness
    return np.clip(g * (1 - k) + red * k, 0, 255).astype(np.uint8)
hsvH = cv2.cvtColor(H, cv2.COLOR_BGR2HSV)
hairH = ((hsvH[..., 2] < 120) & (hsvH[..., 2] > 12)).astype(np.float32); hairH[1180:, :250] = 0; hairH[1750:, 250:700] = 0
face = Z(); cv2.ellipse(face, (1028, 650), (300, 340), 0, 0, 360, 1, -1); hairH *= 1 - face
H = red_streaks(H, blur(hairH, 2))
R = cv2.imread(hr, cv2.IMREAD_UNCHANGED)
hairR = (R[..., 3] > 0).astype(np.float32); hairR[1200:2000, 1330:1760] = 0   # lashes stay dark
R[..., :3] = red_streaks(R[..., :3], blur(hairR, 1))
cv2.imwrite(oh, H, [cv2.IMWRITE_JPEG_QUALITY, 92]); cv2.imwrite(ob, B, [cv2.IMWRITE_JPEG_QUALITY, 92]); cv2.imwrite(ohr, R)
print('ok, make-up', 'on' if MAKEUP else 'off')
