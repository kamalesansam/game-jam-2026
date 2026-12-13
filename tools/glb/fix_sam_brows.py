#!/usr/bin/env python3
"""Sam's eyebrows, put right in his game model (public/characters/sam.glb).

The model came with two faults on his right brow (the left of a picture of him):
  1. the eyebrow hair (mesh "Facial hair", material sam_brows) sat 13 mm too high, on the forehead, and lay flat;
  2. the skin under where the brow belongs carried a black smear, where his left side has a soft brown brow.
Up close that read as two eyebrows on one eye, both out of place. His left brow is right, and his head is mirror
symmetric (in space about x = 0.008 m, in the skin texture about the row v = 1058.58 of 2048), so this makes the
right side the mirror of the left: the hair is the left brow's hair mirrored, and the smear is painted over with
the left side's skin, mirrored, blended in softly and matched to the tone around it.

Nothing else in the file changes: same meshes, same vertex counts, same texture size, same JPEG tables.
The lobby's frozen copy (public/home/lobby/avatars/sam.glb) has the same faults and is left alone.

    python3 tools/glb/fix_sam_brows.py            # fixes public/characters/sam.glb in place (does nothing twice)
    python3 tools/glb/fix_sam_brows.py in.glb out.glb
"""
import io, json, struct, sys
import numpy as np
from PIL import Image, JpegImagePlugin

MIRROR_X = 0.008          # the head's plane of symmetry, metres, in the model's own space
MIRROR_V = 1058.58        # the same line in the 2048 px skin texture (rows)
CT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def load(path):
    b = open(path, 'rb').read()
    off, chunks = 12, []
    while off < len(b):
        n, _ = struct.unpack('<II', b[off:off + 8]); chunks.append(b[off + 8:off + 8 + n]); off += 8 + n
    return json.loads(chunks[0]), bytearray(chunks[1])


def span(js, i):
    a = js['accessors'][i]; bv = js['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    return a, dt, n, bv.get('byteOffset', 0) + a.get('byteOffset', 0), bv.get('byteStride') or dt.itemsize * n


def read(js, bin_, i):
    a, dt, n, start, stride = span(js, i)
    return np.array([np.frombuffer(bytes(bin_[start + k * stride:start + k * stride + dt.itemsize * n]), dtype=dt) for k in range(a['count'])])


def write(js, bin_, i, arr):
    a, dt, n, start, stride = span(js, i); arr = np.asarray(arr, dtype=dt).reshape(-1, n); assert len(arr) == a['count']
    for k in range(a['count']): bin_[start + k * stride:start + k * stride + dt.itemsize * n] = arr[k].tobytes()


def blur(a, sigma):
    """A plain gaussian blur of a 2D array (edges repeat)."""
    r = max(1, int(sigma * 3)); k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    p = np.pad(a, r, mode='edge')
    p = np.apply_along_axis(lambda m: np.convolve(m, k, mode='valid'), 0, p)
    return np.apply_along_axis(lambda m: np.convolve(m, k, mode='valid'), 1, p)


def fix_hair(js, bin_):
    mesh = next(m for m in js['meshes'] if m['name'] == 'Facial hair'); pr = mesh['primitives'][0]
    P = read(js, bin_, pr['attributes']['POSITION']).astype(np.float64); N = read(js, bin_, pr['attributes']['NORMAL']).astype(np.float64)
    I = read(js, bin_, pr['indices']).reshape(-1, 3).astype(np.int64)
    half = len(P) // 2   # his right brow is stored first, his left brow second, stroke for stroke the same mesh
    assert len(P) % 2 == 0 and P[:half, 0].max() < MIRROR_X < P[half:, 0].min(), 'the two brows are not where this tool expects them'
    if abs(P[:half, 1].mean() - P[half:, 1].mean()) < 0.002:
        return False   # already level with each other: done before
    assert np.array_equal(I[:len(I) // 2], I[len(I) // 2:] - half), 'the two brows are not the same mesh twice'
    P[:half] = P[half:] * [-1, 1, 1] + [2 * MIRROR_X, 0, 0]
    N[:half] = N[half:] * [-1, 1, 1]
    I[:len(I) // 2] = I[:len(I) // 2][:, [0, 2, 1]]   # a mirrored triangle faces the other way: turn it back
    write(js, bin_, pr['attributes']['POSITION'], P); write(js, bin_, pr['attributes']['NORMAL'], N); write(js, bin_, pr['indices'], I.reshape(-1, 1))
    a = js['accessors'][pr['attributes']['POSITION']]; P32 = P.astype(np.float32)
    a['min'] = [float(x) for x in P32.min(0)]; a['max'] = [float(x) for x in P32.max(0)]
    return True


def fix_skin(js, bin_):
    """Returns the new JPEG bytes for the head's skin texture, or None if there is nothing to paint over."""
    idx = next(i for i, im in enumerate(js['images']) if im.get('name') == 'sam-skin'); bv = js['bufferViews'][js['images'][idx]['bufferView']]
    data = bytes(bin_[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
    src = Image.open(io.BytesIO(data)); assert src.size == (2048, 2048)
    tables, sampling = src.quantization, JpegImagePlugin.get_sampling(src)
    img = np.asarray(src.convert('RGB')).astype(np.float64)
    # the window over his right brow (rows = across the face, columns = up the face), and the same window mirrored
    y0, y1, x0, x1 = 1080, 1240, 1640, 1725
    rows = np.arange(y0, y1); mrows = np.rint(2 * MIRROR_V - rows).astype(int)
    here = img[y0:y1, x0:x1]; there = img[mrows, x0:x1]
    lum = lambda a: a @ [0.299, 0.587, 0.114]
    darker = lum(there) - lum(here)                      # how much darker this side is than his left side, mirrored
    core = blur((darker > 14).astype(np.float64), 1.2) > 0.25
    if core.sum() < 200:
        return None                                      # no smear left: done before
    # grow the smear's shape a little and soften its edge; nothing past the window's rim
    alpha = np.clip(blur(blur(core.astype(np.float64), 5.0) > 0.03, 3.0) * 1.15, 0, 1)
    yy, xx = np.mgrid[0:y1 - y0, 0:x1 - x0]
    rim = np.minimum.reduce([yy, xx, (y1 - y0 - 1) - yy, (x1 - x0 - 1) - xx]) / 8.0
    alpha *= np.clip(rim, 0, 1)
    # match the mirrored skin to the tone around the smear on this side (a soft, large-scale difference only)
    clean = (alpha < 0.02).astype(np.float64); w = blur(clean, 14.0) + 1e-6
    patch = np.empty_like(here)
    for c in range(3):
        patch[..., c] = there[..., c] + blur((here[..., c] - there[..., c]) * clean, 14.0) / w
    out = img.copy(); out[y0:y1, x0:x1] = here * (1 - alpha[..., None]) + patch * alpha[..., None]
    buf = io.BytesIO()
    Image.fromarray(np.clip(np.rint(out), 0, 255).astype(np.uint8)).save(buf, 'JPEG', qtables=tables, subsampling=sampling, optimize=True)
    return idx, buf.getvalue()


def pack(js, bin_, swap):
    """The file again, with some buffer views' bytes replaced ({view index: bytes})."""
    order = sorted(range(len(js['bufferViews'])), key=lambda i: js['bufferViews'][i].get('byteOffset', 0))
    out = bytearray()
    for i in order:
        bv = js['bufferViews'][i]; o = bv.get('byteOffset', 0)
        data = swap.get(i, bytes(bin_[o:o + bv['byteLength']]))
        out += b'\0' * (-len(out) % 4)
        bv['byteOffset'] = len(out); bv['byteLength'] = len(data); out += data
    out += b'\0' * (-len(out) % 4)
    js['buffers'][0]['byteLength'] = len(out)
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    return b'glTF' + struct.pack('<II', 2, 12 + 8 + len(j) + 8 + len(out)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + bytes(out)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'public/characters/sam.glb'
    dst = sys.argv[2] if len(sys.argv) > 2 else src
    js, bin_ = load(src)
    hair = fix_hair(js, bin_)
    skin = fix_skin(js, bin_)
    if not hair and not skin:
        print('nothing to do:', src, 'already has both brows in place'); return
    swap = {}
    if skin: swap[js['images'][skin[0]]['bufferView']] = skin[1]
    open(dst, 'wb').write(pack(js, bin_, swap))
    print('wrote', dst, '| right brow hair mirrored from the left:', hair, '| smear painted over:', bool(skin))


if __name__ == '__main__':
    main()
