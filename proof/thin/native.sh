# The app's painter on the Mac's own graphics (native/Sources/native/main.swift says why). Run by run.sh after the pictures.
set +e
N=proof/thin/native; KIT=ios/SnowlightKit/Sources/SnowlightKit; MADE="$RUNNER_TEMP/native"
mkdir -p "$MADE" "$OUT_DIR/native"
cp $KIT/Map/GlowPainter.swift $KIT/Map/MapNames.swift $KIT/Net/DeviceClock.swift $N/Sources/native/
{ echo "import Foundation"; echo "import SnowlightCore"; sed -n '/^enum TestLights {/,/^}/p' $KIT/Tour/TourSights.swift; } > $N/Sources/native/TestLights.swift
curl -sSf --retry 3 -o "$MADE/files.json" https://snowlightmap.com/data/files.json
curl -sSf --retry 3 -o "$MADE/points.bin" "https://snowlightmap.com/data/$(jq -r '.files["schools/points.bin"]' "$MADE/files.json")"
perl -e 'alarm shift; exec @ARGV or die' 900 swift build -c release --package-path $N --scratch-path "$MADE/build" > "$OUT_DIR/logs/native-build.txt" 2>&1 || { echo "NOT BUILT: native"; grep error: "$OUT_DIR/logs/native-build.txt" | sort -u | head -20; exit 0; }
for word in first second last; do "$MADE/build/release/native" programs $KIT/Map/Glow $word; done 2>&1 | tee "$OUT_DIR/native/programs.txt"
perl -e 'alarm shift; exec @ARGV or die' 900 "$MADE/build/release/native" "$MADE/files.json" "$MADE/points.bin" $KIT/Map/Glow "$OUT_DIR/real" "$OUT_DIR/native" proof/thin/lights 2>&1 | tee "$OUT_DIR/native/said.txt"
