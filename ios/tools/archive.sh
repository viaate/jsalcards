#!/bin/bash
# archive_picture (tools/tour.sh, the map list): a map that reads its school archive over the network, as the app on a
# phone does, and draws its dots.
#
# Every other map of the tour reads its archive from a file and is refused the network, so none of them could tell that
# no phone had ever drawn one of the archive's dots: the phone's own session says that an answer may come zipped, and the
# site's host cut the piece asked for out of the zipped file (Map/MapEngine.swift). Here the archive comes from a server
# on this Mac that answers in that way (tools/archive-server.mjs), and the engine is set up by the app's own code.
#
# iOS lets an app read plain http from no server, this Mac's own included, unless its Info.plist says so. So the picture is
# taken from a copy of the debug app with that one line added. The app that is built, and the one people get, has none.
#
# What must come of it, on dark-map-archive: the map went idle, the facts count dots of the archive's own, the server was
# asked for pieces of the file as it lies, and the dot in the picture's middle is there (tools/pixels.swift).
# shellcheck disable=SC2154  # APP, OUT, LOGS, UDID and BUNDLE are the tour's.
ARCHIVE_SERVER=""

archive_picture() {
  local name=dark-map-archive copy="$RUNNER_TEMP/archive-app/Snowlight.app" asked="$LOGS/archive-server.txt" i=0 address=""
  local facts="$OUT/words/$name.facts.txt" dots
  if ! command -v node >/dev/null 2>&1; then
    echo "::error::There is no node on this image to serve the school archive with."
    FAILED=1
    return 0
  fi
  rm -rf "$RUNNER_TEMP/archive-app"; mkdir -p "$RUNNER_TEMP/archive-app"
  cp -R "$APP" "$copy"
  plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking": true}' "$copy/Info.plist"
  : > "$asked"
  node "$(dirname "$0")/archive-server.mjs" --log "$asked" > "$LOGS/archive-address.txt" 2>&1 &
  ARCHIVE_SERVER=$!
  while [ -z "$address" ] && [ $i -lt 40 ]; do
    sleep 0.25; i=$((i + 1))
    address=$(grep -m 1 '^http://127\.0\.0\.1:' "$LOGS/archive-address.txt" || true)
  done
  if [ -z "$address" ]; then
    echo "::error::The school archive's server did not start:"; cat "$LOGS/archive-address.txt"
    FAILED=1
  else
    # A new app from the start, with nothing kept from the maps before.
    xcrun simctl uninstall "$UDID" "$BUNDLE"
    xcrun simctl install "$UDID" "$copy"
    DATA=""
    WORDS_OF=dark-map-state
    shoot dark "$name" map diff -tour.camera near -tour.archive "$address"
    WORDS_OF=""
    echo "--- $name.facts.txt"; cat "$facts" 2>/dev/null || true
    echo "--- what the server was asked for"; sort "$asked" | uniq -c
    for want in "map views made: 1" "map: idle"; do
      if ! grep -qxF "$want" "$facts" 2>/dev/null; then
        echo "::error::'$name': the facts do not say '$want'."
        FAILED=1
      fi
    done
    dots=$(sed -n 's/^dots from the archive: \([0-9][0-9]*\)$/\1/p' "$facts" 2>/dev/null | head -1)
    if [ "${dots:-0}" -lt 20 ]; then
      echo "::error::'$name': the map drew ${dots:-no} dots of the school archive, which came over the network; it has 41 round its middle."
      FAILED=1
    fi
    if grep -q ' zipped$' "$asked" || ! grep -q ' plain$' "$asked"; then
      echo "::error::'$name': a piece of the school archive was asked for so that it may come zipped."
      FAILED=1
    fi
  fi
  kill "$ARCHIVE_SERVER" 2>/dev/null || true
  wait "$ARCHIVE_SERVER" 2>/dev/null || true
}
