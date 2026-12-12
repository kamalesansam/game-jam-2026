"""Put clips into a character's GLB and leave everything else alone: meshes, skin, materials and textures keep their bytes.

Clips come from tools/blender/avatar/gait_dump.py: for every bone and frame, its turn from rest in world space and its
joint position. Each glTF node's local rotation is rebuilt here from the GLB's own rest pose, so Blender's bone axes
never reach the file. A clip with the same name is replaced (its old data is dropped from the binary); other clips stay.
The new clip animates the same nodes and the same paths as the clip it replaces (or every joint, for a new clip).

Run:  python3 tools/glb/set_clips.py <character.glb> <clips.json> [out.glb]   (out defaults to overwriting the GLB)
Import the GLB into Blender with guess_original_bind_pose=False when dumping, so Blender's rest is the file's rest.
"""
import json, struct, sys
import numpy as np

GLB, JSON_T, BIN_T = 0x46546C67, 0x4E4F534A, 0x004E4942
C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)   # Blender world -> glTF world (Z up -> Y up)


def read_glb(path):
    b = open(path, "rb").read()
    magic, _, length = struct.unpack("<III", b[:12])
    assert magic == GLB, path
    off, chunks = 12, []
    while off < length:
        n, t = struct.unpack("<II", b[off:off + 8]); chunks.append((t, b[off + 8:off + 8 + n])); off += 8 + n
    j = json.loads(next(c for t, c in chunks if t == JSON_T).decode("utf-8"))
    return j, bytes(next((c for t, c in chunks if t == BIN_T), b""))


def write_glb(path, j, binc):
    js = json.dumps(j, separators=(",", ":")).encode("utf-8")
    js += b" " * (-len(js) % 4)
    binc += b"\0" * (-len(binc) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", GLB, 2, 12 + 8 + len(js) + 8 + len(binc)))
        f.write(struct.pack("<II", len(js), JSON_T)); f.write(js)
        f.write(struct.pack("<II", len(binc), BIN_T)); f.write(binc)


def qmat(x, y, z, w):
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def matq(R):   # rotation matrix -> (x, y, z, w)
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1) * 2; w = s / 4; x = (R[2, 1] - R[1, 2]) / s; y = (R[0, 2] - R[2, 0]) / s; z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; w = (R[2, 1] - R[1, 2]) / s; x = s / 4; y = (R[0, 1] + R[1, 0]) / s; z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; w = (R[0, 2] - R[2, 0]) / s; x = (R[0, 1] + R[1, 0]) / s; y = s / 4; z = (R[1, 2] + R[2, 1]) / s
    else:
        s = np.sqrt(1 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; w = (R[1, 0] - R[0, 1]) / s; x = (R[0, 2] + R[2, 0]) / s; y = (R[1, 2] + R[2, 1]) / s; z = s / 4
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)


def local_matrix(n):
    if "matrix" in n:
        return np.array(n["matrix"], float).reshape(4, 4).T
    M = np.eye(4)
    S = np.diag(n.get("scale", [1, 1, 1]))
    M[:3, :3] = qmat(*n.get("rotation", [0, 0, 0, 1])) @ S
    M[:3, 3] = n.get("translation", [0, 0, 0])
    return M


def split(M):   # 4x4 -> translation, rotation matrix, scale
    s = np.linalg.norm(M[:3, :3], axis=0)
    R = M[:3, :3] / s
    if np.linalg.det(R) < 0: R[:, 0] *= -1; s[0] *= -1
    return M[:3, 3].copy(), R, s


def accessor_users(j, skip_anims):
    """accessor index -> True if something other than the skipped animations reads it"""
    used = set()
    for m in j.get("meshes", []):
        for p in m.get("primitives", []):
            used.update(p.get("attributes", {}).values())
            if "indices" in p: used.add(p["indices"])
            for t in p.get("targets", []): used.update(t.values())
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s: used.add(s["inverseBindMatrices"])
    for i, a in enumerate(j.get("animations", [])):
        if i in skip_anims: continue
        for s in a["samplers"]: used.update((s["input"], s["output"]))
    def walk(o, key=None):   # accessor references inside extensions (instancing and the like)
        if isinstance(o, dict):
            for k, v in o.items():
                if k == "extensions": walk_ext(v)
                else: walk(v, k)
        elif isinstance(o, list):
            for v in o: walk(v, key)
    def walk_ext(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k in ("attributes",) and isinstance(v, dict): used.update(x for x in v.values() if isinstance(x, int))
                else: walk_ext(v)
        elif isinstance(o, list):
            for v in o: walk_ext(v)
    walk({k: v for k, v in j.items() if k not in ("accessors", "animations", "bufferViews")})
    return used


def remap_bufferviews(o, bv_map):
    if isinstance(o, dict):
        for k, v in list(o.items()):
            if k == "bufferView" and isinstance(v, int): o[k] = bv_map[v]
            else: remap_bufferviews(v, bv_map)
    elif isinstance(o, list):
        for v in o: remap_bufferviews(v, bv_map)


def drop_animations(j, binc, names):
    """Remove the named animations and the binary data only they used. Returns the new binary."""
    anims = j.get("animations", [])
    skip = {i for i, a in enumerate(anims) if a.get("name") in names}
    if not skip: return binc
    used = accessor_users(j, skip)
    dead_acc = set()
    for i in skip:
        for s in anims[i]["samplers"]:
            for a in (s["input"], s["output"]):
                if a not in used: dead_acc.add(a)
    accs = j["accessors"]
    # buffer views still read by a live accessor, an image or anything else
    live_bv = set()
    for i, a in enumerate(accs):
        if i in dead_acc: continue
        if "bufferView" in a: live_bv.add(a["bufferView"])
        sp = a.get("sparse")
        if sp: live_bv.update((sp["indices"]["bufferView"], sp["values"]["bufferView"]))
    def collect(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k == "bufferView" and isinstance(v, int): live_bv.add(v)
                else: collect(v)
        elif isinstance(o, list):
            for v in o: collect(v)
    collect({k: v for k, v in j.items() if k not in ("accessors", "bufferViews", "animations")})
    # rebuild the binary from the live views, in their old order
    out, bv_map, views = bytearray(), {}, []
    for i, bv in enumerate(j["bufferViews"]):
        if i not in live_bv: continue
        out += b"\0" * (-len(out) % 16)
        o0, n = bv.get("byteOffset", 0), bv["byteLength"]
        nb = dict(bv); nb["byteOffset"] = len(out); out += binc[o0:o0 + n]
        bv_map[i] = len(views); views.append(nb)
    j["bufferViews"] = views
    acc_map, new_accs = {}, []
    for i, a in enumerate(accs):
        if i in dead_acc: continue
        acc_map[i] = len(new_accs); new_accs.append(a)
    j["accessors"] = new_accs
    remap_bufferviews(j["accessors"], bv_map)
    remap_bufferviews({k: v for k, v in j.items() if k not in ("accessors", "bufferViews")}, bv_map)
    for m in j.get("meshes", []):
        for p in m.get("primitives", []):
            p["attributes"] = {k: acc_map[v] for k, v in p["attributes"].items()}
            if "indices" in p: p["indices"] = acc_map[p["indices"]]
            if "targets" in p: p["targets"] = [{k: acc_map[v] for k, v in t.items()} for t in p["targets"]]
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s: s["inverseBindMatrices"] = acc_map[s["inverseBindMatrices"]]
    keep = [a for i, a in enumerate(anims) if i not in skip]
    for a in keep:
        for s in a["samplers"]: s["input"], s["output"] = acc_map[s["input"]], acc_map[s["output"]]
    j["animations"] = keep
    j["buffers"][0]["byteLength"] = len(out)
    return bytes(out)


def build(j, clip, name, template):
    """Return (animation dict, list of (accessor dict, bytes)) for one dumped clip."""
    nodes = j["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []): parent[c] = i
    by_name = {}
    for i, n in enumerate(nodes):
        by_name.setdefault(n.get("name"), i)
    rest_local = [local_matrix(n) for n in nodes]
    rest_world = [None] * len(nodes)
    def rw(i):
        if rest_world[i] is None:
            rest_world[i] = (rw(parent[i]) @ rest_local[i]) if i in parent else rest_local[i]
        return rest_world[i]
    for i in range(len(nodes)): rw(i)
    bones = clip["bones"]
    # which nodes and paths to write: those the old clip had, else every skin joint
    targets = {}
    if template:
        for ch in template["channels"]:
            t = ch["target"]
            if "node" in t: targets.setdefault(t["node"], set()).add(t["path"])
    else:
        for s in j.get("skins", []):
            for jt in s["joints"]: targets[jt] = {"translation", "rotation", "scale"}
    driven = {by_name[b] for b in bones if b in by_name}
    roots = {i for i in driven if parent.get(i) not in driven}
    for i in roots:   # the top joint carries the body's travel, rise and fall, even where the old clip held it still
        targets.setdefault(i, set()).update({"translation", "rotation"})
    n = clip["n"]; fps = clip["fps"]
    order = []
    seen = set()
    def visit(i):
        if i in seen: return
        if i in parent: visit(parent[i])
        seen.add(i); order.append(i)
    for i in set(targets) | driven: visit(i)
    out = {i: {"t": [], "r": [], "s": []} for i in targets}
    drift = 0.0
    for k in range(n):
        world = {}
        def W(i):
            if i in world: return world[i]
            if i not in seen: return rest_world[i]
            P = W(parent[i]) if i in parent else np.eye(4)
            if i in driven:
                b = bones[nodes[i]["name"]]
                w, x, y, z = b["q"][k]
                D = C @ qmat(x, y, z, w) @ C.T
                _, Rr, sr = split(rest_world[i])
                M = np.eye(4); M[:3, :3] = D @ Rr * sr
                if i in roots: M[:3, 3] = C @ np.array(b["p"][k])
                else: M[:3, 3] = (P @ rest_local[i])[:3, 3]
            else:
                M = P @ rest_local[i]
            world[i] = M; return M
        for i in order: W(i)
        for i in targets:
            P = W(parent[i]) if i in parent else np.eye(4)
            L = np.linalg.inv(P) @ W(i)
            t, R, s = split(L)
            q = matq(R)
            if out[i]["r"] and np.dot(out[i]["r"][-1], q) < 0: q = -q
            out[i]["t"].append(t); out[i]["r"].append(q); out[i]["s"].append(s)
            if i in driven and i not in roots:   # a driven joint should sit where its bone length puts it
                b = bones[nodes[i]["name"]]
                drift = max(drift, float(np.linalg.norm(W(i)[:3, 3] - C @ np.array(b["p"][k]))))
    times = np.arange(n, dtype=np.float32) / fps
    ends = np.array([times[0], times[-1]], dtype=np.float32)
    blobs = [({"componentType": 5126, "count": n, "type": "SCALAR", "min": [float(times[0])], "max": [float(times[-1])]}, times.astype("<f4").tobytes()),
             ({"componentType": 5126, "count": 2, "type": "SCALAR", "min": [float(ends[0])], "max": [float(ends[-1])]}, ends.astype("<f4").tobytes())]
    anim = {"name": name, "channels": [], "samplers": []}
    for i, paths in targets.items():
        for path, key, typ in (("translation", "t", "VEC3"), ("rotation", "r", "VEC4"), ("scale", "s", "VEC3")):
            if path not in paths: continue
            data = np.array(out[i][key], dtype=np.float32)
            still = np.ptp(data, axis=0).max() < 1e-6   # a joint that does not move gets two keys, not one a frame
            if still: data = data[[0, 0]]
            blobs.append(({"componentType": 5126, "count": len(data), "type": typ}, data.astype("<f4").tobytes()))
            anim["samplers"].append({"input": 1 if still else 0, "output": len(blobs) - 1, "interpolation": "LINEAR"})
            anim["channels"].append({"sampler": len(anim["samplers"]) - 1, "target": {"node": i, "path": path}})
    return anim, blobs, drift


def main():
    src, clips_path = sys.argv[1], sys.argv[2]
    dst = sys.argv[3] if len(sys.argv) > 3 else src
    j, binc = read_glb(src)
    clips = json.load(open(clips_path))["clips"]
    old = {a.get("name"): a for a in j.get("animations", [])}
    made = []
    for name, clip in clips.items():
        made.append((name,) + build(j, clip, name, old.get(name)))
    binc = drop_animations(j, binc, set(clips))
    binc = bytearray(binc)
    for name, anim, blobs, drift in made:
        base = len(j["accessors"])
        for acc, data in blobs:
            binc += b"\0" * (-len(binc) % 16)
            j["bufferViews"].append({"buffer": 0, "byteOffset": len(binc), "byteLength": len(data)})
            binc += data
            acc = dict(acc); acc["bufferView"] = len(j["bufferViews"]) - 1
            j["accessors"].append(acc)
        for sm in anim["samplers"]:
            sm["input"] += base; sm["output"] += base
        j.setdefault("animations", []).append(anim)
        print(f"{name}: {len(anim['channels'])} channels, {clip_len(anim, j)} frames, joint drift {drift * 1000:.2f} mm")
    info = json.load(open(clips_path)).get("info")
    if info:   # each clip's true speed and step length ride along in the scene's extras (three.js: gltf.scene.userData.gait)
        g = j["scenes"][j.get("scene", 0)].setdefault("extras", {}).setdefault("gait", {})
        for k, v in info.items():
            if k in clips and "speed" in v: g[k] = {"speed": v["speed"], "stride": v["stride"], "duration": v["duration"]}
    j["buffers"][0]["byteLength"] = len(binc)
    write_glb(dst, j, bytes(binc))


def clip_len(anim, j):
    return max((j["accessors"][sm["input"]]["count"] for sm in anim["samplers"]), default=0)


if __name__ == "__main__":
    main()
