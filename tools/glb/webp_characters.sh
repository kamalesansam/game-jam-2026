#!/usr/bin/env bash
# Shrinks a character GLB's PNG textures to WebP at the same resolution (owner's rule: characters keep source texture size).
# Colour maps: lossy WebP at quality 92. Normal maps: near-lossless WebP (lossy WebP smears normals).
# Leave JPEG-textured files alone: re-encoding a JPEG only loses detail. Usage: tools/glb/webp_characters.sh public/characters/frank.glb
set -euo pipefail
f="$1"; tmp="$(mktemp --suffix .glb)"
npx gltf-transform webp "$f" "$tmp" --quality 92 \
  --slots "{baseColorTexture,emissiveTexture,occlusionTexture,metallicRoughnessTexture,specularTexture,specularColorTexture,sheenColorTexture,transmissionTexture,clearcoatTexture}"
npx gltf-transform webp "$tmp" "$f" --slots "*ormal*" --near-lossless
rm -f "$tmp"
# characters.json carries each file's size ("bytes") for the loading screen: refresh it
node -e 'const fs=require("fs"),p="public/characters/characters.json",d=JSON.parse(fs.readFileSync(p));for(const v of Object.values(d))v.bytes=fs.statSync("public/characters/"+v.file).size;fs.writeFileSync(p,JSON.stringify(d,null,2)+"\n")'
