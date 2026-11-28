#!/bin/bash
# The map's checks (M3): the app's map files, made from the site's own, against what the
# site would make now. Run on Linux by iOS core (a failure) and by the iOS words watch (a
# warning until testers hold the app). Each check runs under two odd zones (none reads a
# clock; the zones prove it), and its time is printed, so a check that grows toward the
# watch's five minutes is seen.
#
#   export-style.mjs --check   the two styles and the bundled geography (M3 part 1, step 2),
#                              and both styles checked against the map engine's support
#                              table (the style spec fetched from the npm registry at the
#                              site's lock's integrity); and every snowlight-resource:/ URL
#                              in them names a committed file (from step 2b)
#   export-mask.mjs --check    the native mask archive (M3 part 1, step 2b): the site's kind
#                              on every tile in reach, every stored tile byte for byte, the
#                              header's bounds and zooms, the metadata's keys, the cap
#
# Bash 3.2 too: no associative arrays, no mapfile.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)

failed=0
for zone in America/St_Johns Pacific/Kiritimati; do
  started=$(date +%s)
  if TZ="$zone" node "$HERE/export-style.mjs" --check; then
    echo "The map's styles match the site's ($zone, $(( $(date +%s) - started )) s)."
  else
    echo "::error::The map's styles differ from the site's, or fail the engine's support check ($zone, $(( $(date +%s) - started )) s): see above."
    failed=1
  fi
  started=$(date +%s)
  if TZ="$zone" node "$HERE/export-mask.mjs" --check; then
    echo "The map's mask archive matches the site's mask ($zone, $(( $(date +%s) - started )) s)."
  else
    echo "::error::The map's mask archive differs from the site's mask, or fails its checks ($zone, $(( $(date +%s) - started )) s): see above."
    failed=1
  fi
done
exit "$failed"
