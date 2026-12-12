"""Set the metal factor of a GLB's materials without re-encoding anything else (textures stay byte for byte).

The Rocketbox FBX files import with Metallic 1 (Blender reads the FBX reflection factor as metalness), and the glTF
exporter leaves a factor of 1 out because it is the default, so three.js drew Frank, the strangers and the crowd as
metal: dark where they should be lit, and shining like chrome under a bright light. This writes metallicFactor 0 on
every material that has no metal texture and whose name matches the pattern (Rocketbox material names by default).

Run:  python3 tools/glb/set_metal.py public/characters/frank.glb [more.glb ...]
Env:  PATTERN (regular expression for material names, default ^[mf]\\d{3}_), METAL (default 0)
"""
import json, os, re, struct, sys

PATTERN = re.compile(os.environ.get("PATTERN", r"^[mf]\d{3}_"))
METAL = float(os.environ.get("METAL", "0"))


def patch(path):
    b = open(path, "rb").read()
    magic, version, _ = struct.unpack("<III", b[:12])
    assert magic == 0x46546C67, path + " is not a GLB"
    jlen, jtype = struct.unpack("<II", b[12:20])
    assert jtype == 0x4E4F534A
    j = json.loads(b[20:20 + jlen])
    rest = b[20 + jlen:]                      # the BIN chunk, untouched
    changed = []
    for m in j.get("materials", []):
        p = m.setdefault("pbrMetallicRoughness", {})
        if "metallicRoughnessTexture" in p or not PATTERN.search(m.get("name", "")):
            continue
        if p.get("metallicFactor", 1.0) != METAL:
            p["metallicFactor"] = METAL
            changed.append(m.get("name"))
    if not changed:
        print("SET_METAL", os.path.basename(path), "nothing to change")
        return
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", magic, version, 12 + 8 + len(js) + len(rest)) + struct.pack("<II", len(js), 0x4E4F534A) + js + rest
    open(path, "wb").write(out)
    print("SET_METAL", os.path.basename(path), "metal", METAL, "on", changed)


for p in sys.argv[1:]:
    patch(p)
