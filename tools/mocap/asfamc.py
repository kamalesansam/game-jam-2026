"""CMU ASF/AMC reader: per frame, each bone's world rotation (from the all-zero rest) and joint positions, metres, Y up."""
import numpy as np, re

def rot(axis, a):
    c, s = np.cos(a), np.sin(a)
    if axis == 'x': return np.array([[1,0,0],[0,c,-s],[0,s,c]])
    if axis == 'y': return np.array([[c,0,s],[0,1,0],[-s,0,c]])
    return np.array([[c,-s,0],[s,c,0],[0,0,1]])

def euler(vals, order):   # order like 'XYZ': X applied first
    M = np.eye(3)
    for v, ax in zip(vals, order.lower()): M = rot(ax, np.radians(v)) @ M
    return M

SCALE = (1.0 / 0.45) * 2.54 / 100

def read_asf(path):
    txt = open(path).read()
    bones = {}
    for blk in re.findall(r'begin(.*?)end', txt.split(':bonedata')[1].split(':hierarchy')[0], re.S):
        d = {}
        for line in blk.strip().splitlines():
            p = line.split()
            if not p: continue
            d[p[0]] = p[1:]
        name = d['name'][0]
        ax = d['axis']
        bones[name] = dict(dir=np.array(list(map(float, d['direction']))), len=float(d['length'][0]) * SCALE,
                           C=euler(list(map(float, ax[:3])), ax[3]), dof=[x.lower() for x in d.get('dof', [])])
    hier = {}
    for line in txt.split(':hierarchy')[1].split('begin')[1].split('end')[0].strip().splitlines():
        p = line.split()
        for c in p[1:]: hier[c] = p[0]
    rootax = re.search(r':root.*?axis\s+(\w+)', txt, re.S).group(1)
    return bones, hier, rootax

def read_amc(path):
    frames, cur = [], None
    for line in open(path):
        line = line.strip()
        if not line or line[0] in '#:': continue
        if line.isdigit(): cur = {}; frames.append(cur); continue
        p = line.split(); cur[p[0]] = list(map(float, p[1:]))
    return frames

def fk(bones, hier, frames):
    order = ['root']
    def kids(n): return [c for c, p in hier.items() if p == n]
    i = 0
    while i < len(order): order += kids(order[i]); i += 1
    out = []
    for f in frames:
        R, P = {}, {}
        r = f['root']
        R['root'] = euler(r[3:6], 'XYZ'); P['root'] = np.array(r[:3]) * SCALE
        for n in order[1:]:
            b = bones[n]; par = hier[n]
            vals = dict(zip(b['dof'], f.get(n, [])))
            L = euler([vals.get('rx', 0), vals.get('ry', 0), vals.get('rz', 0)], 'XYZ')
            R[n] = R[par] @ b['C'] @ L @ b['C'].T
            P[n] = P[par] + R[n] @ (b['dir'] * b['len'])   # the bone's END
        out.append((R, P))
    return out, order
