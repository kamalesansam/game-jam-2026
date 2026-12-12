# Face texture for tools/avatar/tanu_photo_face.mjs. Args: dump in.json base.jpg ref.png out.json out.jpg
# Model landmarks are in front-ortho render px (900 px over 2*S metres, centred on info hx, hy).
import sys, json, numpy as np, cv2
cr = lambda a, b: a[0] * b[1] - a[1] * b[0]
dump, inp, base, ref, outj, outi = sys.argv[1:7]
D = json.load(open(dump)); I = json.load(open(inp)); info = D['info']
P = np.array(D['dump'], np.float64).reshape(-1, 3)
mx = 450 + (P[:, 0] - info['hx']) / info['S'] * 450; my = 450 - (P[:, 1] - info['hy']) / info['S'] * 450
tri = np.array(I['idx']).reshape(-1, 3); uv = np.array(I['uv']).reshape(-1, 2)
B = cv2.imread(base); R = cv2.imread(ref); H, W = R.shape[:2]
# warm her pale painted skin (hands, neck) toward the photo's cheek colour, in linear light, skin hues only
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
hsv = cv2.cvtColor(B, cv2.COLOR_BGR2HSV).astype(np.float32)
sk = ((hsv[..., 0] < 14) | (hsv[..., 0] > 172)) & (hsv[..., 1] > 40) & (hsv[..., 1] < 170) & (hsv[..., 2] > 110)
skm = cv2.GaussianBlur(sk.astype(np.float32), (0, 0), 2)[..., None]
Bl = lin(B / 255.0); tgt = lin(R[600:700, 380:760].reshape(-1, 3).mean(0) / 255.0); mean = Bl[sk].mean(0)
B = (srgb(Bl * (1 - skm) + np.clip(Bl * (tgt / mean), 0, 1) * skm) * 255 + 0.5).astype(np.uint8)
cv2.imwrite(outi.replace('.jpg', '_base.jpg'), B, [cv2.IMWRITE_JPEG_QUALITY, 92])
# landmarks: left eye, right eye, mouth centre (model render px -> photo px)
M = np.float32([[400, 585], [595, 590], [485, 765]]); Pp = np.float32([[440, 530], [705, 535], [560, 815]])
A = cv2.getAffineTransform(M, Pp)
px = A[0, 0] * mx + A[0, 1] * my + A[0, 2]; py = A[1, 0] * mx + A[1, 1] * my + A[1, 2]
# face oval in model px
cx, cy, ax, ay = 487, 665, 178, 205
ell = ((mx - cx) / ax) ** 2 + ((my - cy) / ay) ** 2
e1, e2 = P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]
nz = np.cross(e1, e2)[:, 2] / (np.linalg.norm(np.cross(e1, e2), axis=1) + 1e-12)
sel = np.where((ell[tri].max(1) < 1) & (nz > 0.15) & (P[tri][:, :, 2].min(1) > info.get('hz', 0)))[0]
# canvas = photo bbox of the selected vertices
vs = np.unique(tri[sel]); x0, x1 = px[vs].min() - 8, px[vs].max() + 8; y0, y1 = py[vs].min() - 8, py[vs].max() + 8
N = 1024; sx, sy = N / (x1 - x0), N / (y1 - y0)
C = np.array([[sx, 0, -x0 * sx], [0, sy, -y0 * sy]], np.float32)
photo = cv2.warpAffine(R, C, (N, N), flags=cv2.INTER_AREA if sx < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
# her own texture, triangle by triangle, into canvas space
own = np.zeros((N, N, 3), np.uint8); got = np.zeros((N, N), np.uint8); bh, bw = B.shape[:2]
for t in sel:
    s = np.float32([[uv[v, 0] * bw, uv[v, 1] * bh] for v in tri[t]])
    dpt = np.float32([[(px[v] - x0) * sx, (py[v] - y0) * sy] for v in tri[t]])
    if abs(cr(dpt[1] - dpt[0], dpt[2] - dpt[0])) < 0.5 or abs(cr(s[1] - s[0], s[2] - s[0])) < 1e-3: continue
    T = cv2.getAffineTransform(s, dpt); w = cv2.warpAffine(B, T, (N, N), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    m = np.zeros((N, N), np.uint8); cv2.fillConvexPoly(m, np.int32(np.round(dpt)), 1, lineType=cv2.LINE_8); m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    own[m > 0] = w[m > 0]; got |= m
own = cv2.inpaint(own, (1 - got).astype(np.uint8), 3, cv2.INPAINT_TELEA)
# feathered oval mask: model oval shrunk, mapped into canvas
mk = np.zeros((900, 900), np.float32); FS = float(sys.argv[7]) if len(sys.argv) > 7 else 0.82
cv2.ellipse(mk, (cx, cy + 5), (int(ax * FS), int(ay * FS)), 0, 0, 360, 1, -1)
mk = cv2.GaussianBlur(mk, (0, 0), 14)
A3 = np.vstack([A, [0, 0, 1]]); C3 = np.vstack([C, [0, 0, 1]]); MC = (C3 @ A3)[:2]
mask = cv2.warpAffine(mk, MC.astype(np.float32), (N, N))[..., None]
# match the photo's overall tone a touch toward her texture at the edge band only via the mask
out = (photo * mask + own * (1 - mask)).astype(np.uint8)
cv2.imwrite(outi, out, [cv2.IMWRITE_JPEG_QUALITY, 92])
uvs = {}
for v in vs: uvs[int(v)] = [float((px[v] - x0) * sx / N), float((py[v] - y0) * sy / N)]
json.dump({'tris': sel.tolist(), 'uv': uvs}, open(outj, 'w'))
print('selected', len(sel), 'tris', len(vs), 'verts; photo box', int(x0), int(y0), int(x1), int(y1))
