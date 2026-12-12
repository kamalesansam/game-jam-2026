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
