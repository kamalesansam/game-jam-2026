#!/bin/bash
# Build one person's walking clips and their candidate character file, from the repo root:
#   tools/blender/avatar/gait_batch.sh <id> [set]
# Reads tools/blender/avatar/walks/<id>.json (the recipe: source takes and walking style per clip), writes the clips to
# assets-src/walks/<id>.json and the recipe's "character" file with those clips swapped in to assets-src/walks/<id>.glb,
# hangs any carried bag the recipe lists ("props") from the hand (tools/glb/set_prop.py), writes each foot's sole
# points into that file (tools/glb/add_soles.py) for the game's foot placement, then adds the elbow and knee helper
# bones that keep those joints round when they bend (tools/glb/add_shares.py).
# A set names another folder of recipes: "mixamo" reads tools/blender/avatar/walks/mixamo/<id>.json and writes
# assets-src/walks/mixamo/<id>.json and .glb, so a new set of walks can be built and compared beside the current one.
# The log is assets-src/walks/logs/<id>.log (<set>-<id>.log for a set). Blender runs through bl.sh, so at most two
# builds run at once.
cd "$(dirname "$0")/../../.." || exit 1
id="$1"; set="$2"
recipe="tools/blender/avatar/walks/${set:+$set/}$id.json"; out="assets-src/walks/${set:+$set/}$id"
log="assets-src/walks/logs/${set:+$set-}$id.log"; mkdir -p assets-src/walks/logs "$(dirname "$out")"
tools/blender/avatar/bl.sh --python tools/blender/avatar/gait_build.py -- "$recipe" "$out.json" > "$log" 2>&1
base=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["character"])' "$recipe")   # the file the recipe builds on
python3 tools/glb/set_clips.py "$base" "$out.json" "$out.glb" >> "$log" 2>&1
python3 tools/glb/set_prop.py --recipe "$recipe" "$out.glb" >> "$log" 2>&1
python3 tools/glb/add_soles.py "$out.glb" >> "$log" 2>&1
python3 tools/glb/add_shares.py "$out.glb" >> "$log" 2>&1
echo "$id${set:+ ($set)} done: $(grep -c 'GAIT' "$log") gait lines, $(grep -ci 'traceback\|error' "$log") errors"
