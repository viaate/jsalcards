#!/bin/bash
# A person's own picture, cut from a photo of 50 million pixels on a Mac: the kit's one file that cuts it
# (Picture/PictureCutter.swift) is built here as it is, over SnowlightCore, and given photos made on the spot
# (tools/picture-check.swift): one that lies, one held upright, one far too small, a file cut short and one that is no
# photo. What comes back must be the middle square, 256 by 256, the right way up, and the memory it took far less than the
# whole photo opened would take. It needs a Mac: ImageIO is Apple's.
set -euo pipefail
cd "$(dirname "$0")/.."
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
find SnowlightCore/Sources/SnowlightCore -name '*.swift' | sort > "$WORK/core.txt"
swiftc -swift-version 5 -Onone -enable-testing -wmo -parse-as-library -module-name SnowlightCore -emit-module -emit-module-path "$WORK/SnowlightCore.swiftmodule" \
  -emit-library -static -o "$WORK/libSnowlightCore.a" "@$WORK/core.txt"
cp tools/picture-check.swift "$WORK/main.swift"
swiftc -swift-version 5 -Onone -I "$WORK" SnowlightKit/Sources/SnowlightKit/Picture/PictureCutter.swift "$WORK/main.swift" "$WORK/libSnowlightCore.a" -o "$WORK/check"
"$WORK/check" make "$WORK"
"$WORK/check" cut "$WORK"
