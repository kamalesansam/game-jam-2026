#!/bin/sh
# Build ozz-animation for the browser. Needs Emscripten (brew install emscripten) and the ozz-animation source.
# Usage: sh tools/ozz/build.sh            (from the repo root)
#        OZZ=/path/to/ozz-animation sh tools/ozz/build.sh
set -e
OZZ="${OZZ:-$HOME/Downloads/gamedev-libs/ozz-animation}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="$ROOT/src/engine/ozz"
mkdir -p "$OUT"
# the runtime (sampling, blending) and the offline builders (skeleton and animation from raw data); no file tools
SRC=$(find "$OZZ/src/base" "$OZZ/src/animation/runtime" "$OZZ/src/animation/offline" -name '*.cc' | grep -v -e '/tools/' -e '/gltf/' -e '/fbx/')
emcc -O2 -std=c++17 -I"$OZZ/include" -I"$OZZ/src" "$HERE/ozz_anim.cc" $SRC -o "$OUT/ozz_anim.mjs" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web -sSINGLE_FILE=1 -sALLOW_MEMORY_GROWTH=1 \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_ozz_rig_create,_ozz_rig_add_clip,_ozz_rig_pose,_ozz_rig_joint_count \
  -sEXPORTED_RUNTIME_METHODS=HEAPF32,HEAP32
ls -la "$OUT/ozz_anim.mjs"
