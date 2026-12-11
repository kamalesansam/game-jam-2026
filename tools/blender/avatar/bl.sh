#!/bin/bash
# Run Blender in the background, at most two jobs at a time across everyone who uses this wrapper,
# so parallel work does not starve the shared Mac. Usage: bl.sh [file.blend] --python script.py -- args
LOCKS="/Users/apple/Downloads/Game Jam/assets-src/.bl-locks"
mkdir -p "$LOCKS"
SLOT=""
while [ -z "$SLOT" ]; do
  for i in 1 2; do
    L="$LOCKS/slot$i"
    if mkdir "$L" 2>/dev/null; then echo $$ > "$L/pid"; SLOT="$L"; break; fi
    if [ -f "$L/pid" ] && ! kill -0 "$(cat "$L/pid" 2>/dev/null)" 2>/dev/null; then rm -rf "$L"; fi
  done
  [ -z "$SLOT" ] && sleep 3
done
trap 'rm -rf "$SLOT"' EXIT
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup "$@"
