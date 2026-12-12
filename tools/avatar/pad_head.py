"""Fill the black padding round Tanu's head and face islands with their own edge colour, so no black bleeds in.

The HAIRLINE Tanu atlas packs its islands on pure black, and her face is one small island (about 280 px of the
4096 atlas). The lobby sees her face from a few metres, so it is drawn from the small mip levels, where that black
bleeds in from all round: a black line along the jaw, saw-tooth brows, black specks at the nostrils and the corner of
the mouth. This spreads each head island's edge colour outward until the gap to the next island is closed, for the
head and neck islands only (the triangles above HEAD_Y), so nothing else in the atlas changes.

python3 tools/avatar/pad_head.py colour.jpg tris.json out.jpg [normal.jpg normal_out.jpg]
  tris.json: flat [u0 v0 u1 v1 u2 v2, ...] of the head triangles (glTF UVs, 0,0 = top left)
  normal.jpg: the detail normal map; inside the filled gaps it is set flat, so the seams catch no false relief
"""
import sys, json
import cv2
import numpy as np

src, tris, dst = sys.argv[1], sys.argv[2], sys.argv[3]
img = cv2.imread(src, cv2.IMREAD_COLOR).astype(np.float32)
H, W = img.shape[:2]
uv = np.array(json.load(open(tris)), np.float32).reshape(-1, 3, 2)
pts = np.round(uv * [W, H] * 4).astype(np.int32)          # 2 bits of sub-pixel precision
mask = np.zeros((H, W), np.uint8)
for t in pts:                                             # one at a time: fillPoly on a list fills even-odd
    cv2.fillConvexPoly(mask, t, 1, lineType=cv2.LINE_8, shift=2)
# the islands as painted reach a few pixels past their triangles (the bake's margin): take every painted island that
# the head triangles land on, whole
nd = (img.sum(axis=2) > 18).astype(np.uint8)
n, lab = cv2.connectedComponents(nd, connectivity=8)
area = np.bincount(lab.ravel(), minlength=n)
hit = np.bincount(lab.ravel(), weights=mask.ravel().astype(np.float64), minlength=n)
head = np.zeros(n, bool)
head[1:] = hit[1:] > 0.3 * area[1:]
blob = head[lab].astype(np.uint8)
# what counts as a gap: the black between islands (large dark areas; a dark pupil painted inside the face is small
# and stays), and the one-pixel dark JPEG fringe along every island edge
dark = (1 - nd).astype(np.uint8)
m, dl = cv2.connectedComponents(dark, connectivity=8)
gap = (np.bincount(dl.ravel(), minlength=m) > 400)[dl] & (dark > 0)
fringe = blob.astype(bool) & ~(cv2.erode(blob, np.ones((3, 3), np.uint8)) > 0)
own = (blob.astype(bool) & ~fringe).astype(np.uint8)
# where the fill may go: the gaps and fringe within 64 px of a head island (64 px is 1 px at the 64 px mip)
reach = cv2.dilate(own, np.ones((3, 3), np.uint8), iterations=64)
empty = (reach > 0) & (gap | fringe)
# each gap is closed from both sides: the head island's colour spreads from its edge and the neighbouring island's
# colour from its own (the turtleneck's collar sits right under the jaw), meeting halfway. Out past 64 px from the head
# the atlas keeps its black, so the rest of her is untouched.
# on the head islands the painted edge itself is dark (the bake ran its margin from a dark fringe), and the triangles
# reach right into it: so the head islands are re-padded from two pixels inside their triangles, the rest from their
# painted edge
core = cv2.erode(mask, np.ones((3, 3), np.uint8), iterations=2) > 0
headown = blob.astype(bool) & core & (nd > 0)
otherown = (nd > 0) & ~blob.astype(bool) & (cv2.erode(nd, np.ones((3, 3), np.uint8)) > 0)
own = (headown | otherown).astype(np.uint8)
empty = (reach > 0) & (gap | (blob.astype(bool) & ~core)) & (own == 0)
filled = own.astype(np.float32)
out = img * filled[..., None]
k = np.ones((3, 3), np.float32)
grew = np.zeros((H, W), bool)
for _ in range(64):
    s = cv2.filter2D(out, -1, k, borderType=cv2.BORDER_CONSTANT)
    c = cv2.filter2D(filled, -1, k, borderType=cv2.BORDER_CONSTANT)
    new = empty & (filled == 0) & (c > 0)
    if not new.any():
        break
    out[new] = s[new] / c[new][:, None]
    filled[new] = 1
    grew |= new
res = img.copy()
res[grew] = out[grew]
cv2.imwrite(dst, np.clip(res, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 95])
print(dst, 'filled', int(grew.sum()), 'px round', int(own.sum()), 'px of head islands')
if len(sys.argv) > 5:
    n = cv2.imread(sys.argv[4], cv2.IMREAD_COLOR)
    g = cv2.resize(grew.astype(np.uint8), (n.shape[1], n.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    n[g] = (255, 128, 128)          # BGR of a flat normal (0.5, 0.5, 1)
    cv2.imwrite(sys.argv[5], n, [cv2.IMWRITE_JPEG_QUALITY, 92])
    print(sys.argv[5])
